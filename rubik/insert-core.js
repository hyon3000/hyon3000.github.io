// Cube - insertion engine: completes plans that leave a few pieces unsolved and makes complete plans shorter, by putting short words that move few pieces in at the best places of the plan.  The same interface as
// library / finish / improve of plan-short.js; the work is done by insert.c (insert-kern.js: WebAssembly, or the same code as plain JavaScript).  Plain script for a worker, the page or node, no DOM.  Global: RBIns.
// Needs plan-short.js (RBShort.prep / merge / play / wrongOf) and insert-kern.js.
//   lib = RBIns.library(P, words, o)       P = RBShort.prep(model); words = lists of model moves (one per symmetry class is enough).  o.syms = [{ mp, sp }] (RBPH.symmetries, with the identity), o.inverse (default
//                                          true), o.alt (most words for one permutation, 4), o.slack (2: none longer than the first one for its permutation + slack), o.maxPieces (8), o.maxLen (255), o.weights (per place;
//                                          default 1 each, so that the number of wrong pieces counts), o.js (the plain JavaScript kernel even where WebAssembly works), o.filter (percent, puzzles of at most 128 places:
//                                          words are looked at only when at least this part of the places they touch is wrong; several times faster for few wrong pieces).  Every library has its own kernel and memory.
//   RBIns.finish(P, lib, c0, starts, o)    starts = [{ path, goal? }] (goal: colouring, default P.col; several goals and many starts at once): completes them.  Beam over the (weighted) number of wrong pieces: o.beam
//                                          plans extended for every number (12), at most o.same (3) of them with the same end; o.maxWrong (24), o.limit (only shorter plans), o.ms (1500), o.index (up to this number of wrong pieces the words are found through the index of steps,
//                                          above it every word is looked at; default always the index), o.pareto (a plan is not extended when one with fewer wrong pieces is at most this much longer; default off),
//                                          o.stop (the beam ends at this number of wrong pieces and returns all plans that leave at most that many wrong: [{ path, goal, w }], shortest first).
//                                          Returns { path, goal } or null
//   RBIns.steps(P, lib, c0, starts, o)     the same as a generator that stops every few milliseconds, so that a worker can answer in between
//   RBIns.improve(P, lib, c0, path, o)     takes stretches out of a complete plan (the o.per (12) longest whose loss leaves k pieces wrong, for every k <= o.maxWrong (8)) and closes the holes again more cheaply, as long
//                                          as that helps and time is left; o.ms, o.beam (8), o.same, o.fails (2), o.neutral (a plan of the same length counts as a change), o.goal.  Returns { path, log, rounds }
//   RBIns.kinds(P)                         kind of every place (places whose pieces can go to each other's places), e.g. for o.weights
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  let MOD = null;
  function kernel(js) {
    const src = root.RBINK; let e = null;
    if (!js && typeof WebAssembly !== 'undefined') { try { if (!MOD) { const bin = typeof atob === 'function' ? atob(src.wasm) : Buffer.from(src.wasm, 'base64').toString('binary'), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); MOD = new WebAssembly.Module(u); } e = new WebAssembly.Instance(MOD, {}).exports; } catch (x) { e = null; } }
    const wasm = !!e; if (!e) e = src.js();
    const K = { e: e, wasm: wasm, chunk: wasm ? 4e6 : 6e5, u8: (p, n) => new Uint8Array(e.memory.buffer, p, n), u32: (p, n) => new Uint32Array(e.memory.buffer, p, n) };
    K.put = (a, T) => { const p = e.alloc(a.length * T.BYTES_PER_ELEMENT + 16); if (!p) throw new Error('RBIns: out of memory'); new T(e.memory.buffer, p, a.length).set(a); return p; };
    return K;
  }
  function kinds(P) {
    if (P.kinds) return P.kinds; const d = P.d, f = Int32Array.from({ length: d }, (_, i) => i), top = (x) => { while (f[x] !== x) x = f[x] = f[f[x]]; return x; }, join = (a, b) => { a = top(a); b = top(b); if (a !== b) f[a] = b; };
    P.perm.forEach((p) => { for (let x = 0; x < d; x++) join(x, p[x]); }); P.slots.forEach((s) => s.forEach((x) => join(x, s[0])));
    const id = new Map(); return (P.kinds = Uint8Array.from(P.slots, (s) => { const r = top(s[0]); if (!id.has(r)) id.set(r, id.size); return id.get(r); }));
  }
  // class of every slot of a colouring: its colour and the colours of its whole place (pieces that look the same have the same classes)
  function classes(lib, c) {
    const P = lib.P, d = P.d, out = new Uint8Array(d), cm = lib.cmap;
    for (let x = 0; x < d; x++) { const s = P.slots[P.plc[x]], a = []; for (let i = 0; i < s.length; i++) a.push(c[s[i]]); a.sort((u, v) => u - v); const k = c[x] + ':' + a.join(','); let v = cm.get(k); if (v === undefined) { if (cm.size >= lib.nc) return null; cm.set(k, (v = cm.size)); } out[x] = v; }
    return out;
  }
  function library(P, words, o) {
    o = o || {}; const t0 = now(), K = kernel(o.js), e = K.e, d = P.d, n = P.n, nl = P.nl;
    const perm = new Uint16Array(n * d); P.perm.forEach((p, m) => perm.set(p, m * d)); const comm = Uint8Array.from(P.comm); for (let a = 0; a < nl; a++) comm[a * nl + a] = 0;
    const po = new Uint16Array(P.np + 1), pf = new Uint16Array(d); let k = 0; P.slots.forEach((s, q) => { po[q] = k; s.forEach((x) => { pf[k++] = x; }); }); po[P.np] = k;
    const kind = kinds(P), wt = new Uint8Array(P.np).fill(1); if (o.weights) for (let q = 0; q < P.np; q++) wt[q] = o.weights[q];
    const lib = { P: P, k: K, cmap: new Map(), nc: 0 }; lib.nc = 1e9; const cls = classes(lib, P.col); lib.nc = Math.min(256, lib.cmap.size + 32); if (lib.cmap.size > 256) throw new Error('RBIns: too many kinds of pieces');
    const ok = e.ins_model(d, P.np, n, nl, lib.nc, K.put(perm, Uint16Array), K.put(P.lay, Uint8Array), K.put(P.mul, Int16Array), K.put(comm, Uint8Array), K.put(po, Uint16Array), K.put(pf, Uint16Array), K.put(kind, Uint8Array), (lib.pw = K.put(wt, Uint8Array)), K.put(cls, Uint8Array));
    if (!ok) throw new Error('RBIns: model too big');
    const maxLen = Math.min(255, o.maxLen || 255), ws = words.filter((w) => w.length && w.length <= maxLen).sort((a, b) => a.length - b.length); let tot = 0; for (const w of ws) tot += w.length;
    const bmo = new Uint8Array(tot), bms = new Uint32Array(ws.length + 1); let j = 0; ws.forEach((w, i) => { bms[i] = j; for (const m of w) bmo[j++] = m; }); bms[ws.length] = j;
    const sy = o.syms && o.syms.length ? o.syms : [null], ns = sy.length, mp = new Uint8Array(ns * n), sp = new Uint16Array(ns * d);
    sy.forEach((s, i) => { for (let m = 0; m < n; m++) mp[i * n + m] = s ? s.mp[m] : m; for (let x = 0; x < d; x++) sp[i * d + x] = s && s.sp ? s.sp[x] : x; });
    e.ins_filter(o.filter || 0); const nw = e.ins_words(ws.length, K.put(bmo, Uint8Array), K.put(bms, Uint32Array), ns, K.put(mp, Uint8Array), K.put(sp, Uint16Array), o.inverse === false ? 0 : 1, o.alt || 4, o.slack === undefined ? 2 : o.slack, o.maxPieces || 8, maxLen);
    if (nw < 0) throw new Error('RBIns: out of memory');
    lib.n = nw; lib.perms = e.ins_nperm(); lib.mark = e.mark(); lib.ms = now() - t0; lib.bytes = e.memory.buffer.byteLength; lib.wasm = K.wasm; return lib;
  }
  // kernel ready for one search: start plans of at most ML turns, the goals
  function setup(lib, c0, goals, B, same, W, ML, arena) {
    const K = lib.k, e = K.e, d = lib.P.d; e.release(lib.mark); if (!e.ins_setup(B, same, W, ML, goals.length, arena)) throw new Error('RBIns: out of memory');
    const a = classes(lib, c0); if (!a) return null; K.u8(e.ins_c0(), d).set(a); for (let g = 0; g < goals.length; g++) { const b = classes(lib, goals[g]); if (!b) return null; K.u8(e.ins_goal(g), d).set(b); }
    const pp = e.alloc(ML + 64); if (!pp) throw new Error('RBIns: out of memory'); return pp;
  }
  function* runG(lib, t1) { const e = lib.k.e; e.ins_go(); while (e.ins_run(lib.k.chunk)) { if (now() > t1) return false; yield; } return true; }
  const drive = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, run = (lib, t1) => drive(runG(lib, t1));
  // the best plan of the kernel, checked on the colours
  function result(lib, c0, goals) { const P = lib.P, K = lib.k, e = K.e, n = e.ins_best(); if (n < 0) return null; const path = Array.from(K.u8(e.ins_path(), n)), goal = goals[e.ins_bgoal()]; return RBShort.wrongOf(P, RBShort.play(P, c0, path), goal) ? null : { path: path, goal: goal }; }
  function* finishG(P, lib, c0, starts, o) {
    o = o || {}; const K = lib.k, e = K.e, t1 = now() + (o.ms === undefined ? 1500 : o.ms), B = o.beam || 12, same = o.same || 3, W = o.maxWrong || 24, limit = o.limit || 1e9;
    const goals = [], gi = new Map(), gs = new Map(), sg = starts.map((s) => { const g = s.goal || P.col; let i = gi.get(g); if (i === undefined) { const k = Array.prototype.join.call(g); i = gs.get(k); if (i === undefined) { i = goals.length; gs.set(k, i); goals.push(g); } gi.set(g, i); } return i; });
    let maxL = 0, sum = 0; for (const s of starts) { maxL = Math.max(maxL, s.path.length); sum += s.path.length; } const ML = Math.min(16000, Math.max(maxL, Math.min(limit, maxL + 400)) + 64);
    const pp = setup(lib, c0, goals, B, same, W, ML, sum + (B * (W + 1) + 16) * ML + 65536); if (!pp) return null; e.ins_index(o.index === undefined ? 1 << 30 : o.index); e.ins_few(o.few === undefined ? 1 << 30 : o.few); e.ins_pareto(o.pareto === undefined ? -1 : o.pareto); e.ins_begin(Math.min(limit, 1e9));
    starts.forEach((s, i) => { if (s.path.length > ML) return; K.u8(pp, s.path.length).set(s.path); e.ins_start(pp, s.path.length, sg[i]); });
    if (o.stop) {          // the plans that leave at most o.stop pieces wrong, best first (up to o.beam of every number)
      e.ins_stop(o.stop); yield* runG(lib, t1); e.ins_stop(0); const out = [], pb = e.alloc(ML + 64); if (e.ins_best() >= 0) out.push({ path: Array.from(K.u8(e.ins_path(), e.ins_best())), goal: goals[e.ins_bgoal()], w: 0 });
      for (let w = 1; w <= o.stop; w++) for (let k = 0; k < Math.min(B, e.ins_bucket(w, 0)); k++) { const n = e.ins_cand(w, k, pb); if (n >= 0) out.push({ path: Array.from(K.u8(pb, n)), goal: goals[e.ins_cgoal(w, k)], w: w }); }
      return out.sort((a, b) => a.path.length - b.path.length);
    }
    yield* runG(lib, t1); const r = result(lib, c0, goals); if (r) { r.expanded = e.ins_exp(); r.looks = e.ins_looks(); } return r;
  }
  const finish = (P, lib, c0, starts, o) => drive(finishG(P, lib, c0, starts, o));
  // plans that leave some pieces wrong are completed in rounds (generator, stops now and then): one look at a plan finds the words that bring pieces home, a beam over sets of these words puts several in at once (o.factors: factors for the number of plans kept in
  // the rounds; o.around: with so many wrong pieces or fewer also words between a turn and its inverse, o.around2: also between two turns and their inverses)
  function* roundsG(P, lib, c0, starts, o) {
    const K = lib.k, e = K.e, R0 = o.plans || 4, fac = o.factors || [1], F = o.rest, q = o.part || 0.7, goals = [], gi = new Map(), seen = new Set(); let maxL = 0; const gn = (g) => { const k = Array.prototype.join.call(g); if (!gi.has(k)) { gi.set(k, goals.length); goals.push(g); } return gi.get(k); };
    let cur = starts.map((s) => { maxL = Math.max(maxL, s.path.length); return { path: s.path, g: gn(s.goal || P.col), w: s.w || 1e3 }; }), best = null; const ML = maxL + 400, pp = setup(lib, c0, goals, 1, 1, 1, ML, 65536); if (!pp || !e.ins_csetup(o.most || 8000, o.sets || 32)) return null; const out = e.alloc(ML + 400); if (!out) return null;
    for (let r = 0; r < 60 && cur.length; r++) {
      let lw = -1, ld = 0; const R = R0 * fac[Math.min(r, fac.length - 1)], top = [], limit = () => Math.min(o.limit || Infinity, best ? best.path.length : Infinity), worst = () => (top.length < R ? Infinity : top[top.length - 1].score);
      for (const p of cur) {
        K.u8(pp, p.path.length).set(p.path); e.ins_around(p.w <= (o.around2 || 0) ? 2 : p.w <= (o.around || 0) ? 1 : 0); const n = e.ins_scan(pp, p.path.length, p.g, o.worth || 5, Math.max(-24, lw === p.w || lw === p.w + 1 ? ld - 2 : -24)); if (n < 0) continue; for (let i = 0, t = now(); i <= n; i++) { e.ins_place(i); if (now() - t > 10) { yield; t = now(); if (o.ms && t > o.until) return best; } } ld = e.ins_worth(); lw = p.w; e.ins_combo(o.slack || 0); const w0 = e.ins_cw(); let hi = Math.floor(w0 * q); for (let w = 0; ; w++) if (w > w0) { hi = -1; break; } else if (e.ins_ccount(w)) { hi = Math.max(hi, w); break; }
        for (let w = 0; w <= hi; w++) for (let k = 0, m = Math.min(e.ins_ccount(w), w ? o.per || 3 : 6); k < m; k++) {
          const l = e.ins_cl(w, k), sc = l + F(w); if (l >= limit() + 4 || (w && sc >= worst())) continue; const h = e.ins_ch(w, k) + '/' + p.g; if (w && seen.has(h + '/' + l)) continue; const len = e.ins_cget(w, k, out); if (len >= limit()) continue; const path = Array.from(K.u8(out, len));
          if (!w) { if (!RBShort.wrongOf(P, RBShort.play(P, c0, path), goals[p.g])) best = { path: path, goal: goals[p.g], rounds: r + 1 }; continue; }
          const score = len + F(w), old = top.findIndex((x) => x.h === h); if (old >= 0) { if (top[old].path.length <= len) continue; top.splice(old, 1); } top.push({ path: path, g: p.g, w: w, score: score, h: h }); top.sort((a, b) => a.score - b.score); if (top.length > R) top.pop();
        }
        if (o.ms && now() > o.until) return best; yield;
      }
      cur = top.filter((x) => x.path.length + (o.least ? o.least(x.w) : 0) < limit()); cur.forEach((x) => seen.add(x.h + '/' + x.path.length));
    }
    return best;
  }
  function improve(P, lib, c0, path, o) {
    o = o || {}; const K = lib.k, e = K.e, t1 = now() + (o.ms === undefined ? 1500 : o.ms), maxW = o.maxWrong || 8, per = o.per || 12, B = o.beam || 8, same = o.same || 3;
    let cur = RBShort.merge(P, path), rounds = 0, fail = 0; const goal = o.goal || RBShort.play(P, c0, cur), log = [cur.length], ML = Math.min(16000, cur.length + 64), nh0 = per * (maxW + 1);
    const pp = setup(lib, c0, [goal], B, same, maxW, ML, (nh0 + B * (maxW + 1) + 16) * ML + 65536); if (!pp) return { path: cur, log: log, rounds: 0 }; const ho = e.alloc(nh0 * 8 + 64); e.ins_index(o.index === undefined ? 1 << 30 : o.index); e.ins_few(o.few === undefined ? 1 << 30 : o.few); e.ins_pareto(o.pareto === undefined ? -1 : o.pareto);
    while (now() < t1) {
      rounds++; const L = cur.length; K.u8(pp, L).set(cur); const nh = e.ins_holes(pp, L, 0, maxW, per, ho, nh0, rounds * 7919 + 13), hv = Array.from(K.u32(ho, nh * 2));
      e.ins_begin(L + (o.neutral ? 1 : 0)); for (let h = 0; h < nh; h++) { const st = cur.slice(0, hv[2 * h]).concat(cur.slice(hv[2 * h + 1])); K.u8(pp, st.length).set(st); e.ins_start(pp, st.length, 0); }
      run(lib, t1); const r = result(lib, c0, [goal]);
      if (r && r.path.length < L) { cur = r.path; log.push(cur.length); fail = 0; continue; }
      if (r) cur = r.path; if (++fail >= (o.fails || 2)) break;
    }
    return { path: cur, log: log, rounds: rounds };
  }
  root.RBIns = { library: library, finish: finish, steps: finishG, rounds: roundsG, improve: improve, kinds: kinds };
})(typeof window !== 'undefined' ? window : globalThis);
