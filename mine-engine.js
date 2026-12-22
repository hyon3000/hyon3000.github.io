/* Generation / solving engine for mine.js.
 *  - solveOneStep(): the hint / auto-solve step (WebAssembly), synchronous, on the calling thread
 *  - generate():     no-guess board generation that never blocks the page for long. It uses the first of these
 *      that works:  1. WebAssembly in workers   2. WebAssembly on the main thread, in time slices
 *                   3. the JavaScript generator of mine.js in workers   4. the same on the main thread, in slices
 * mine.js keeps its JavaScript implementation; solveOneStep() returns undefined when mine.js has to use it.
 * The WebAssembly itself is in mine-wasm.js (built from mine-wasm-src/, see mine-wasm-src/build.sh).
 */
(function (root) {
  "use strict";

  /* ---------- core wrapper (also serialised into the workers: must stay self-contained) ---------- */
  function mineCoreFactory(bytes, random, now) {
    const inst = new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { random: random, now: now } });
    const ex = inst.exports;
    const args = c => [c.w, c.h, c.black, c.maxBlack, c.white, c.maxWhite, c.x, c.y];
    function read(cfg, p) {
      const buf = ex.memory.buffer, o = new Int32Array(buf, p, 10), N = cfg.w * cfg.h;
      const r = { ok: o[0] === 1, maxCells: o[5], mineCells: o[6], annealed: o[7] === 1, pending: o[8], traceLength: o[9], entries: o[4] };
      r.mines = new Int32Array(buf, o[1], N).slice();
      r.trace = new Int32Array(buf, o[2], o[3]).slice();
      return r;
    }
    return {
      exports: ex,
      /* one generateSingleBoard(); cfg = {w,h,black,maxBlack,white,maxWhite,x,y} */
      attempt(cfg) { return read(cfg, ex.attempt(...args(cfg))); },
      /* the same attempt in pieces: call step() until it returns the result instead of null.
       * The instance must not be used for anything else in between. */
      begin(cfg) {
        let started = false;
        return {
          step() {
            const p = started ? ex.attempt_step() : ex.attempt_begin(...args(cfg));
            started = true;
            return p ? read(cfg, p) : null;
          }
        };
      }
    };
  }

  /* random numbers of attempt #index when a job seed is given (also serialised into the workers) */
  function attemptRandom(seed, index) {
    let a = (seed + Math.imul(index, 0x9E3779B1)) | 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const OPEN_REASON = { 1: "seed", 2: "flood-neighbor", 3: "RuleA N==0", 4: "RuleB U==1,N==0", 5: "subset Δ=0",
    6: "GAC domain=={0}", 7: "exist(range=={0})", 101: "bounds min==max==0", 102: "bounds chord N==minSum",
    103: "bounds chord N==maxSum (0)", 104: "bounds (general) ==0" };
  const FIX_REASON = { 1: "RuleB N==U", 2: "RuleB cap", 3: "RuleB U==1 exact", 4: "subset Δ=|S|*cap", 5: "subset single exact",
    6: "bounds exact", 7: "bounds chord N==minSum (fix to min)", 8: "bounds chord N==maxSum (fix to max)",
    9: "bounds (general) exact", 10: "GAC singleton" };
  const ONE_REASON = [null, "RuleA N==0 (true 0)", "RuleB U==1,N==0", "RuleB U==1 exact", "RuleA N==0", "RuleB N==U", "RuleB cap",
    "subset single exact (0)", "subset single exact", "subset Δ=0", "subset Δ=|S|*cap", "bounds (general) ==0",
    "bounds min==max==0", "bounds (general) exact", "bounds exact", "GAC domain=={0}", "GAC singleton"];

  /* int stream written by the core -> the same objects (same key order) the JS solver pushes */
  function decodeTrace(a, W) {
    const out = [];
    const cells = (from, n) => { const c = new Array(n); for (let i = 0; i < n; i++) { const k = a[from + i]; c[i] = [k % W, (k / W) | 0]; } return c; };
    for (let p = 0; p < a.length;) {
      switch (a[p]) {
        case 1: out.push({ kind: "open", x: a[p + 1], y: a[p + 2], reason: OPEN_REASON[a[p + 3]] }); p += 4; break;
        case 2: out.push({ kind: "markMine", x: a[p + 1], y: a[p + 2], reason: `${FIX_REASON[a[p + 3]]} count=${a[p + 4]}` }); p += 5; break;
        case 3: out.push({ kind: "markMine", x: a[p + 1], y: a[p + 2], reason: `exist(range=={${a[p + 3]}})` }); p += 4; break;
        case 4: out.push({ kind: "ruleA", cells: cells(p + 2, a[p + 1]) }); p += 2 + a[p + 1]; break;
        case 5: out.push({ kind: "ruleB", cells: cells(p + 2, a[p + 1]) }); p += 2 + a[p + 1]; break;
        case 6: out.push({ kind: "subset", delta: 0, open: cells(p + 2, a[p + 1]) }); p += 2 + a[p + 1]; break;
        case 7: out.push({ kind: "subset", delta: a[p + 1], force: cells(p + 3, a[p + 2]) }); p += 3 + a[p + 2]; break;
        default: throw new Error("bad trace code " + a[p]);
      }
    }
    return out;
  }

  /* ---------- which attempt wins ----------
   * The JS loop: attempts one after another; the first success starts an "additional" phase with what is left
   * of the time budget, at most maxExtra further successes, best (lowest) quality wins, earliest on a tie.
   * Here attempts run concurrently but are *consumed strictly in index order*, so a quickly finished
   * (typically easy) board never overtakes an earlier attempt that is still running.
   */
  function createSelector(budget, maxExtra, now) {
    const start = now();
    const done = new Map();
    let next = 0, extra = 0, successes = 0;
    const s = {
      best: null, finished: false, firstBoardTime: 0, additionalAttempts: 0, deadline: Infinity, annealed: false,
      get successfulAttempts() { return successes; },
      /* may another attempt be started? */
      wantsMore() { return !s.finished && now() < s.deadline; },
      add(index, result) { done.set(index, result); s.drain(); },
      /* issued = number of attempts handed out so far (lets an idle pool end when the budget runs out) */
      drain(issued) {
        while (!s.finished && done.has(next)) {
          const r = done.get(next); done.delete(next); next++;
          if (r.annealed) s.annealed = true;       // only attempts the sequential loop would have made count
          if (!s.best) {
            if (r.ok) {
              s.best = r; s.firstBoardTime = now() - start;
              if (s.firstBoardTime < budget) s.deadline = now() + (budget - s.firstBoardTime);
              else s.finished = true;
            }
            continue;
          }
          s.additionalAttempts++; extra++;
          if (r.ok) { successes++; if (r.quality < s.best.quality) s.best = r; }
          if (successes >= maxExtra) s.finished = true;
          // the sequential loop would not have started another one after an attempt ending past the deadline
          else if (r.doneAt >= s.deadline) s.finished = true;
        }
        if (!s.finished && s.best && (successes >= maxExtra || (now() >= s.deadline && next >= issued))) s.finished = true;
      }
    };
    return s;
  }

  /* ---------- worker scripts ---------- */
  function wasmWorkerMain() {
    let core = null, rand = Math.random;
    self.onmessage = function (e) {
      const m = e.data;
      try {
        if (m.type === "init") {
          core = mineCoreFactory(m.bytes, () => rand(), () => Date.now());
          self.postMessage({ type: "ready" });
        } else if (m.type === "attempt") {
          rand = m.seed === undefined ? Math.random : attemptRandom(m.seed, m.index);
          const r = core.attempt(m.cfg);
          r.type = "done"; r.job = m.job; r.index = m.index;
          if (!r.ok) { r.mines = null; r.trace = null; }
          self.postMessage(r, r.ok ? [r.mines.buffer, r.trace.buffer] : []);
        }
      } catch (err) {
        self.postMessage({ type: "error", message: String(err && err.message || err) });
      }
    };
  }
  /* here mine.js itself has been evaluated in the worker and left self.mineNopickSearch */
  function jsWorkerMain() {
    const random = Math.random;
    console.log = function () {};
    self.onmessage = function (e) {
      const m = e.data;
      try {
        if (m.type === "init") {
          if (typeof self.mineNopickSearch !== "function") throw new Error("generator not loaded");
          self.postMessage({ type: "ready" });
        } else if (m.type === "attempt") {
          Math.random = m.seed === undefined ? random : attemptRandom(m.seed, m.index);
          const search = self.mineNopickSearch(m.cfg).attempt();
          let r;
          while (!(r = search.step()));
          r.type = "done"; r.job = m.job; r.index = m.index;
          self.postMessage(r);
        }
      } catch (err) {
        self.postMessage({ type: "error", message: String(err && err.message || err) });
      }
    };
  }

  function b64ToBytes(b64) {
    const s = atob(b64), a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }

  const cancelledError = () => { const e = new Error("cancelled"); e.cancelled = true; return e; };

  /* A pool of workers that runs attempts. spec = { script(): source, init: message } */
  function createPool(spec, size) {
    let workers = [], job = null, jobSeq = 0, url = null, broken = false;

    function fail(err) {
      broken = true;
      workers.forEach(w => w.worker.terminate()); workers = [];
      if (job) { const j = job; job = null; j.stop(); j.reject(err); }
    }
    function spawn() {
      if (!url) url = URL.createObjectURL(new Blob([spec.script()], { type: "text/javascript" }));
      const w = { worker: new Worker(url), ready: false, busy: false };
      w.worker.onerror = e => { e.preventDefault && e.preventDefault(); fail(new Error("worker error: " + e.message)); };
      w.worker.onmessage = e => {
        const m = e.data;
        if (m.type === "ready") w.ready = true;
        else if (m.type === "error") return fail(new Error(m.message));
        else if (m.type === "done") {
          w.busy = false;
          if (job && m.job === job.id) {
            job.finishResult(m);
            job.selector.add(m.index, m);
          }
        }
        pump();
      };
      w.worker.postMessage(spec.init);
      workers.push(w);
    }
    function pump() {
      if (!job) return;
      const sel = job.selector;
      sel.drain(job.nextIndex);
      if (sel.finished) return finish();
      for (const w of workers) {
        if (!w.ready || w.busy || !sel.wantsMore()) continue;
        w.busy = true; w.ticket = (w.ticket || 0) + 1;
        w.worker.postMessage({ type: "attempt", job: job.id, index: job.nextIndex++, cfg: job.cfg, seed: job.cfg.seed });
      }
    }
    /* A busy worker is inside one long attempt, so it can only be terminated. Most attempts last milliseconds, and
     * replacing a worker costs more than that, so give them a moment to finish (their result is ignored). */
    const GRACE_MS = 250;
    function dropBusy() {
      for (const w of workers) {
        if (!w.busy) continue;
        const ticket = w.ticket;
        setTimeout(() => {
          const i = workers.indexOf(w);
          if (i < 0 || !w.busy || w.ticket !== ticket) return;
          w.worker.terminate(); workers.splice(i, 1);
          if (job) { try { while (workers.length < size) spawn(); } catch (e) { fail(e); } }
        }, GRACE_MS);
      }
    }
    function finish() {
      const j = job; job = null; j.stop(); dropBusy();
      j.resolve(j.nextIndex);
    }

    return {
      get usable() { return !broken && typeof Worker === "function"; },
      /* resolves with the number of attempts started once `selector` is finished */
      run(cfg, selector, finishResult) {
        return new Promise((resolve, reject) => {
          const timers = [];
          try {
            while (workers.length < size) spawn();
          } catch (e) { fail(e); return reject(e); }
          job = {
            id: ++jobSeq, cfg: cfg, nextIndex: 0, resolve: resolve, reject: reject,
            selector: selector, finishResult: finishResult,
            stop() { timers.forEach(t => clearInterval(t)); }
          };
          const started = Date.now();
          timers.push(setInterval(() => {                 // deadline bookkeeping + start-up watchdog
            if (!workers.some(w => w.ready) && Date.now() - started > 5000) return fail(new Error("workers did not start"));
            pump();
          }, 50));
          pump();
        });
      },
      cancel() {
        if (!job) return;
        const j = job; job = null; j.stop(); dropBusy();
        j.reject(cancelledError());
      },
      warm() { try { while (workers.length < size) spawn(); } catch (e) { fail(e); } },
      destroy() { this.cancel(); workers.forEach(w => w.worker.terminate()); workers = []; }
    };
  }

  /* The same without workers: attempts one after another on this thread, SLICE_MS at a time, so that the page
   * stays responsive and the search can be cancelled between two pieces.
   * startAttempt(index) -> { step(): result, or null while unfinished } */
  const SLICE_MS = 30;
  function createSlicer() {
    let job = null, channel = null;
    function schedule() {
      if (typeof MessageChannel !== "function") return void setTimeout(slice, 0);
      if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = slice; }
      channel.port2.postMessage(0);       // unlike setTimeout(0), not stretched to 4 ms
    }
    function slice() {
      const j = job;
      if (!j) return;
      const sel = j.selector, end = Date.now() + SLICE_MS;
      try {
        do {
          if (!j.current) {
            sel.drain(j.index);
            if (sel.finished) { job = null; return j.resolve(j.index); }
            j.current = j.startAttempt(j.index);
          }
          const r = j.current.step();
          if (r) {
            j.current = null;
            r.index = j.index;
            j.finishResult(r);
            sel.add(j.index++, r);
          }
        } while (Date.now() < end);
      } catch (e) { job = null; return j.reject(e); }
      schedule();
    }
    return {
      run(startAttempt, selector, finishResult) {
        return new Promise((resolve, reject) => {
          const idle = !job;
          job = { startAttempt: startAttempt, selector: selector, finishResult: finishResult,
                  index: 0, current: null, resolve: resolve, reject: reject };
          if (idle) schedule();
        });
      },
      cancel() {
        if (!job) return;
        const j = job; job = null;
        j.reject(cancelledError());
      }
    };
  }

  /* b64: the WebAssembly (may be missing). options.jsSource: source of a function which, evaluated in a worker,
   * defines self.mineNopickSearch. options.jsSearch: that function for this thread. */
  function create(b64, options) {
    options = options || {};
    const size = options.workers || Math.max(1, Math.min(16, (root.navigator && root.navigator.hardwareConcurrency || 4) - 1));
    let bytes = null, mainCore = null;
    try { if (b64 && typeof WebAssembly === "object") bytes = b64ToBytes(b64); }
    catch (e) { console.warn("[mine] WebAssembly data unreadable:", e.message); }

    const wasmPool = bytes && createPool({
      script: () => `"use strict";\n${mineCoreFactory}\n${attemptRandom}\n(${wasmWorkerMain})();`,
      init: { type: "init", bytes: bytes }
    }, size);
    const jsPool = options.jsSource && createPool({
      script: () => `self.window = self;\n(${options.jsSource}).call(self);\n${attemptRandom}\n(${jsWorkerMain})();`,
      init: { type: "init" }
    }, size);
    const slicer = createSlicer();
    let wasmSlicedBroken = false, current = 0;

    function decodeBoard(b, cfg) {
      const mines = [];
      for (let x = 0; x < cfg.w; x++) { const col = new Array(cfg.h); for (let y = 0; y < cfg.h; y++) col[y] = b.mines[y * cfg.w + x]; mines.push(col); }
      return { mines: mines, trace: decodeTrace(b.trace, cfg.w), quality: b.quality };
    }
    const wasmResult = r => { r.quality = r.mineCells > 0 ? r.maxCells / r.mineCells : 0; }; // evaluateBoardQuality (no post-fill yet)

    /* each: usable(cfg), run(cfg, selector, finishResult) -> Promise<attempts started>, board(best, cfg) */
    const inRange = cfg => !cfg || (cfg.w * cfg.h <= 1e6 && Math.max(1, cfg.maxBlack | 0) + Math.max(0, cfg.maxWhite | 0) <= 30);
    const stages = [
      { name: "WebAssembly workers", wasm: true, pool: wasmPool,
        usable: cfg => !!wasmPool && wasmPool.usable && inRange(cfg),
        run: (cfg, sel, done) => wasmPool.run(cfg, sel, r => { wasmResult(r); done(r); }),
        board: decodeBoard },
      { name: "WebAssembly on the main thread", wasm: true,
        usable: cfg => !!bytes && !wasmSlicedBroken && inRange(cfg),
        run(cfg, sel, done) {
          let rand = Math.random, core;
          try { core = mineCoreFactory(bytes, () => rand(), () => Date.now()); }   // own instance: solveOneStep may run in between
          catch (e) { wasmSlicedBroken = true; return Promise.reject(e); }
          return slicer.run(index => {
            const random = cfg.seed === undefined ? Math.random : attemptRandom(cfg.seed, index), a = core.begin(cfg);
            return { step() { rand = random; return a.step(); } };
          }, sel, r => { wasmResult(r); done(r); });
        },
        board: decodeBoard },
      { name: "JavaScript workers", pool: jsPool,
        usable: () => !!jsPool && jsPool.usable,
        run: (cfg, sel, done) => jsPool.run(cfg, sel, done),
        board: b => b.board },
      { name: "JavaScript on the main thread",
        usable: () => !!options.jsSearch,
        run(cfg, sel, done) {
          const search = options.jsSearch(cfg);       // one search: attempts share Math.random, like the plain loop
          return slicer.run(() => search.attempt(), sel, done);
        },
        board: b => b.board }
    ];
    function cancel() { current++; if (wasmPool) wasmPool.cancel(); if (jsPool) jsPool.cancel(); slicer.cancel(); }

    return {
      workers: size,
      /* cfg as for attempt(), plus budget, maxExtra, seed (tests only) */
      generate(cfg) {
        cancel();
        const token = current;
        const from = i => {
          if (token !== current) return Promise.reject(cancelledError());
          while (i < stages.length && !stages[i].usable(cfg)) i++;
          if (i === stages.length) return Promise.reject(new Error("no way to generate"));
          const stage = stages[i];
          const selector = createSelector(cfg.budget, cfg.maxExtra, () => Date.now());
          return stage.run(cfg, selector, r => { r.doneAt = Date.now(); }).then(started => {
            const s = selector, b = s.best;
            return {
              board: stage.board(b, cfg), annealed: s.annealed, pending: b.pending, mode: stage.name,
              firstBoardTime: s.firstBoardTime, additionalAttempts: s.additionalAttempts,
              successfulAttempts: s.successfulAttempts, attemptsStarted: started, winner: b.index
            };
          }, e => {
            if (e && e.cancelled) throw e;
            console.warn(`[mine] ${stage.name} failed:`, e && e.message);
            return from(i + 1);
          });
        };
        return from(0);
      },
      cancel: cancel,
      /* start the workers ahead of time so that the first click does not pay for it */
      warm(cfg) {
        const stage = stages.find(t => t.usable(cfg));
        if (stage && stage.pool) stage.pool.warm();
      },
      destroy() { cancel(); if (wasmPool) wasmPool.destroy(); if (jsPool) jsPool.destroy(); },

      /* near/flags: [x][y] arrays, openedFn(x,y). Returns the step object, null for "no step", undefined if unsupported. */
      solveOneStep(W, H, near, flags, openedFn, capB, capW, numWhite) {
        if (!bytes || !(W > 0 && H > 0 && W * H <= 4e6 && capB >= 0 && capW >= 0 && capB + capW <= 30)) return undefined;
        if (!mainCore) mainCore = mineCoreFactory(bytes, Math.random, Date.now);
        const ex = mainCore.exports, N = W * H, p = ex.one_buffers(W, H);
        const io = new Int32Array(ex.memory.buffer, p, 3 * N);
        for (let x = 0; x < W; x++) {
          const nx = near[x], fx = flags && flags[x];
          for (let y = 0; y < H; y++) {
            const k = y * W + x;
            io[k] = nx[y] | 0;
            io[N + k] = fx ? fx[y] | 0 : 0;
            io[2 * N + k] = openedFn(x, y) ? 1 : 0;
          }
        }
        const q = ex.one_step(capB, capW, numWhite);
        const o = new Int32Array(ex.memory.buffer, q, 5);
        if (o[0] === 0) return null;
        const step = { kind: o[0] === 1 ? "open" : "markMine", x: o[1], y: o[2], reason: ONE_REASON[o[3]] };
        if (o[0] === 2) step.val = o[4];
        return step;
      }
    };
  }

  root.MineEngine = { create: create, coreFactory: mineCoreFactory, decodeTrace: decodeTrace, createSelector: createSelector, b64ToBytes: b64ToBytes };
})(typeof window !== "undefined" ? window : globalThis);
