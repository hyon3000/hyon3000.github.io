/* WebAssembly + Web Worker engine for the Spider auto solver.
 * SpiderSolver.create(SP, base64).solve(state, opts, done) gives done() the same object SP.plan(state, opts) returns.
 * Worker + WASM; without a worker, WASM on the page; without WASM (or for a state it cannot take) plain SP.plan.
 * The WebAssembly is in spider-wasm.js (built from spider-wasm-src/); spider-core.js is the reference. */
(function (root) {
  'use strict';

  /* serialised into the worker together with SP.planLoop: must stay self-contained */
  function spiderCore(bytes, planLoop) {
    var ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
    function byte(v) { return v === (v & 255); }
    /* false = state outside what the module can take */
    function load(s, seed) {
      var cols = s.cols, total = s.stock.length, c, i, p = 24;
      if (cols.length !== 10 || s.found !== (s.found | 0)) return false;
      for (c = 0; c < 10; c++) total += cols[c].length;
      if (total > 104) return false;
      var io = new Int32Array(ex.memory.buffer, ex.io(), 128);
      io[0] = s.suits > 1 ? 1 : 0; io[1] = s.found; io[2] = s.stock.length;
      for (c = 0; c < 10; c++) {
        if (!byte(s.down[c])) return false;
        io[4 + 2 * c] = s.down[c]; io[5 + 2 * c] = cols[c].length;
        for (i = 0; i < cols[c].length; i++) { if (!byte(cols[c][i])) return false; io[p++] = cols[c][i]; }
      }
      for (i = 0; i < s.stock.length; i++) { if (!byte(s.stock[i])) return false; io[p++] = s.stock[i]; }
      ex.load(seed >>> 0);
      return true;
    }
    return {
      plan: function (s, opts) {
        opts = opts || {};
        var maxSteps = opts.maxSteps || 900;
        if (!(maxSteps <= 3000)) return null;
        var seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 4294967296);
        if (!load(s, seed)) return null;
        return planLoop(opts, function (r) {
          var p = ex.run(r, Math.ceil(maxSteps)), o = new Int32Array(ex.memory.buffer, p, 4), n = o[3];
          return {
            won: o[0] === 1, found: o[1], down: o[2], length: n,
            acts: function () {
              var a = new Int32Array(ex.memory.buffer, ex.acts(), 3 * n), out = [], i;
              for (i = 0; i < 3 * n; i += 3) out.push(a[i] < 0 ? { type: 'deal' } : { type: 'move', c: a[i], idx: a[i + 1], t: a[i + 2] });
              return out;
            }
          };
        });
      }
    };
  }

  function workerMain() {
    var core = null;
    self.onmessage = function (e) {
      var m = e.data;
      try {
        if (m.bytes) { core = spiderCore(m.bytes, planLoop); self.postMessage({ ready: true }); }
        else self.postMessage({ id: m.id, plan: core.plan(m.state, m.opts) });
      } catch (err) { self.postMessage({ error: String(err && err.message || err) }); }
    };
  }

  function b64ToBytes(b64) {
    var s = atob(b64), a = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }

  function create(SP, b64) {
    var bytes = null, local = null, worker = null, url = null, noWorker = false, ready = false, job = null, seq = 0, timer = 0;
    try { if (b64 && typeof WebAssembly === 'object') { bytes = b64ToBytes(b64); local = spiderCore(bytes, SP.planLoop); } } catch (e) { local = null; }

    /* opts with the random seed fixed, so that a retry on another path plays the same games */
    function sync(state, opts) {
      var p = null;
      if (local) try { p = local.plan(state, opts); } catch (e) { local = null; }
      return p || SP.plan(state, opts);
    }
    function stop() {
      clearTimeout(timer);
      if (worker) { worker.terminate(); worker = null; }
      ready = false;
    }
    /* the worker cannot be used: stay on the page from now on, and finish the pending job here */
    function giveUp() {
      var j = job; job = null; noWorker = true; stop();
      if (j) j.done(sync(j.state, j.opts));
    }
    function spawn() {
      if (!url) url = URL.createObjectURL(new Blob(['"use strict";\n' + spiderCore + '\n' + SP.planLoop + '\n(' + workerMain + ')();'], { type: 'text/javascript' }));
      var w = new Worker(url);
      w.onerror = function (e) { if (e.preventDefault) e.preventDefault(); if (w === worker) giveUp(); };
      w.onmessage = function (e) {
        if (w !== worker) return;
        var m = e.data;
        if (m.ready) { ready = true; return; }
        if (m.error || !job || m.id !== job.id) { if (m.error) giveUp(); return; }
        var j = job; job = null; clearTimeout(timer);
        j.done(m.plan || SP.plan(j.state, j.opts));
      };
      worker = w;
      w.postMessage({ bytes: bytes });
    }

    return {
      get mode() { return !local ? 'js' : noWorker || typeof Worker !== 'function' ? 'wasm' : 'worker'; },
      get busy() { return !!job; },
      /* done(plan) may be called before solve() returns (fallback paths). A new call drops the previous one. */
      solve: function (state, opts, done) {
        this.cancel();
        var o = {}, k;
        for (k in opts) o[k] = opts[k];
        if (o.seed == null) o.seed = Math.floor(Math.random() * 4294967296);
        if (this.mode === 'worker') {
          job = { id: ++seq, state: state, opts: o, done: done };
          try {
            if (!worker) spawn();
            worker.postMessage({ id: job.id, state: state, opts: o });
            /* a worker that never starts or never answers (setTimeout wraps around for huge values) */
            timer = setTimeout(function () { if (!ready) giveUp(); else timer = setTimeout(giveUp, 30000); }, Math.min(o.ms || 4000, 60000) + 4000);
            return;
          } catch (e) { job = null; noWorker = true; stop(); }
        }
        done(sync(state, o));
      },
      /* drop the pending job; a busy worker can only be terminated */
      cancel: function () {
        if (!job) return;
        job = null; stop();
      }
    };
  }

  root.SpiderSolver = { create: create, core: spiderCore, b64ToBytes: b64ToBytes };
})(typeof window !== 'undefined' ? window : globalThis);
