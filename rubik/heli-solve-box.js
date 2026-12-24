// Cube - scramble-independent solvers for the piece-engine puzzles built on a cube lattice: mirror and mixup cube with four and more layers (with three layers: phase-page.js, cube3-worker.js), and more below.
// A solver reads the state of the pieces only (never S.hist) and registers itself in window.HSOLVERS (see extSolver() in heli.js).
(function () {
  'use strict';
  const H = window.HELI; if (!H) return;
  window.HSOLVERS = window.HSOLVERS || [];
  const HALF = Math.PI / 2, LET = 'URFDLB';
  const FR = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], FD = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];          // right / down vector of the faces U R F D L B in the cube.js net
  const FN = H.FACES;          // face normals in the same order U R F D L B
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // ---------------------------------------------------------------- state helpers
  function sigOf(S) { let s = ''; for (const pc of S.pieces) { for (const x of pc.R) s += Math.round(x * 8) + ','; for (const x of pc.T) s += Math.round(x * 64) + ','; s += ';'; } return s; }
  function cloneS(S) {
    const S2 = { cfg: S.cfg, pieces: S.pieces.map((pc) => ({ home: pc.home, samp: pc.samp, cloud: pc.cloud, IF: null, R: pc.R.slice(), T: pc.T.slice(), W: null, lim: null, SW: null, lg: pc.lg ? pc.lg.slice() : undefined })), hist: [], ang: S.ang.slice() };
    for (let i = 0; i < S2.pieces.length; i++) H._refresh(S2, i);
    return S2;
  }
  function restore(S, snap) { snap.forEach((q, i) => { const pc = S.pieces[i]; pc.R = q.R.slice(); pc.T = q.T.slice(); if (q.lg) pc.lg = q.lg.slice(); H._refresh(S, i); }); }
  function snapshot(S) { return S.pieces.map((pc) => ({ R: pc.R.slice(), T: pc.T.slice(), lg: pc.lg ? pc.lg.slice() : undefined })); }
  const isPerm = (R) => R.every((x) => Math.abs(Math.abs(x) - 1) < 1e-4 || Math.abs(x) < 1e-4);
  function homeCentre(pc) { if (!pc._hc) { const c = [0, 0, 0]; let n = 0; pc.home.forEach((f) => f.v.forEach((p) => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; n++; })); pc._hc = c.map((x) => x / n); } return pc._hc; }
  const appM = (R, p) => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
  const nbOf = () => (window.__nb ? window.__nb() : null);          // the notation of the puzzle (heli.js): a text of moves -> plane moves
  function movesOf(alg) {
    const NB = nbOf(); if (!NB) return null;
    return window.RBNotation.resolveAll(NB, alg, true).map((m) => ({ p: m.id, a: m.s !== undefined ? m.s * NB.stepOf(m.id) : NB.angOf(m.id, m.d) * (m.frac || 1) }));
  }

  // ---------------------------------------------------------------- 3x3x3-like puzzles: the facelets of the lattice state
  // slot classification: layer index (0 = negative end) of a coordinate along an axis, from the cut planes
  function cutsOf(cfg) {
    if (cfg._cuts) return cfg._cuts;
    const c = [[], [], []];
    cfg.planes.forEach((pl) => { if (pl.ax === undefined) return; [pl.d, pl.hi].forEach((v) => { if (typeof v === 'number' && Math.abs(v) < 8 && !c[pl.ax].some((x) => Math.abs(x - v) < 1e-6)) c[pl.ax].push(v); }); });
    c.forEach((a) => a.sort((x, y) => x - y)); return (cfg._cuts = c);
  }
  function slotOf(S, pc) {          // [i, j, k] layer indices (0..2) of a piece or null
    const cfg = S.cfg;
    if (cfg.mirror) return pc.lg.map((x) => (x + (cfg.mirror.L - 1)) / 2);
    const cu = cutsOf(cfg), q = appM(pc.R, homeCentre(pc)).map((x, a) => x + pc.T[a]), out = [];
    for (let a = 0; a < 3; a++) { let k = 0; cu[a].forEach((v) => { if (q[a] > v) k++; }); out.push(k); }
    return out;
  }
  function facelets(S) {          // 6 n^2 colour indices in the cube.js net order (colour = the home direction of the piece face that looks that way), or null when some piece is off the lattice
    const n = S.cfg.n, fl = new Array(6 * n * n).fill(-1);
    for (const pc of S.pieces) {
      if (S.cfg.surf && !pc.home.some((f) => f.tag >= 0)) continue;          // (a piece inside: nobody sees how it stands, and it holds up nothing)
      if (!isPerm(pc.R)) return null;
      const sl = slotOf(S, pc); if (sl.some((x) => x < 0 || x > n - 1 || Math.abs(x - Math.round(x)) > 1e-6)) return null;
      for (let d = 0; d < 6; d++) {
        const ax = FN[d].findIndex((x) => Math.abs(x) > 0.5), onEnd = FN[d][ax] > 0 ? n - 1 : 0; if (sl[ax] !== onEnd) continue;
        const R = pc.R, v = FN[d], h = [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];          // R^T v: where the face that looks to v came from
        let q = -1; FN.forEach((w, k) => { if (dot(w, h) > 0.9) q = k; }); if (q < 0) return null;
        const ci = (u) => { const a = u.findIndex((x) => x !== 0); return u[a] > 0 ? sl[a] : n - 1 - sl[a]; };
        fl[d * n * n + ci(FD[d]) * n + ci(FR[d])] = q;
      }
    }
    return fl.every((x) => x >= 0) ? fl : null;
  }
  function faceletString(fl) {
    const centre = {}; for (let d = 0; d < 6; d++) centre[fl[d * 9 + 4]] = LET[d];
    let s = ''; for (let i = 0; i < 54; i++) { const ch = centre[fl[i]]; if (!ch) return null; s += ch; } return s;
  }
  // ---------------------------------------------------------------- n x n x n (n >= 4): solver4-core.js (n = 4), solver5-core.js (n = 5), solver6-core.js (from 6 on, as far as it goes) or the reduction solver of solverN-core.js in a worker, fed with the facelets
  const NW = { worker: null, ready: false, failed: false, id: 0, cb: {}, key: '', fail: null, still: 0 };
  // old: solverN-worker.js, the reserve from 9 layers on: solver6-worker.js refuses the size (RB6.fits), does not start, dies or gives no sign of life for a minute.  What was asked is asked again
  function nwInit(n, old) {
    const key = window.RBPuzzles.customKey('cube', n);
    if (!old && NW.key === key && (NW.worker || NW.failed)) return;
    if (NW.worker) { try { NW.worker.terminate(); } catch (e) {} }
    NW.worker = null; NW.ready = false; NW.failed = false; NW.cb = {}; NW.key = key; NW.fail = n > 8 && !old ? () => { const q = Object.values(NW.cb); nwInit(n, true); if (!NW.failed) q.forEach((f) => nwSolve(NW.lastFl, f)); } : null;
    const fail = () => { if (NW.fail) NW.fail(); else NW.failed = true; }; NW.still = 0;
    try {
      const w = new Worker(n === 4 ? 'solver4-worker.js' : n === 5 ? 'solver5-worker.js' : old ? 'solverN-worker.js' : 'solver6-worker.js'); NW.worker = w;
      w.onmessage = (ev) => { const m = ev.data; if (NW.worker !== w) return; NW.still = 0; if (m.cmd === 'init') NW.ready = !m.error; else if (m.cmd === 'solvefl' && NW.cb[m.id]) { const f = NW.cb[m.id]; delete NW.cb[m.id]; if (m.error) NW.lastErr = m.error; if (m.error && m.error !== 'no cube' && n > 5 && !old) nwOther(NW.lastFl, f); else f(m.error ? null : m.plan); } if (m.error && m.cmd !== 'solvefl') fail(); };
      w.onerror = () => { if (NW.worker === w) fail(); };
      w.postMessage({ cmd: 'init', key: key }); if (NW.fail) nwWatch(w);
    } catch (e) { fail(); }
  }
  function nwWatch(w) { if (NW.worker !== w) return; if (NW.ready && !Object.keys(NW.cb).length) NW.still = 0; else if (++NW.still > 12) { NW.fail(); return; } setTimeout(nwWatch, 5000, w); }          // (counted in steps of five seconds in which the page itself ran; a long search says 'busy')
  // a state that solver6-core.js gives up (rare, from 8 layers on): the reduction solver takes it, in a worker of its own for this one answer
  function nwOther(fl, cb) {
    const key = NW.key, w = new Worker('solverN-worker.js'), done = (plan) => { w.terminate(); if (NW.key === key) cb(plan); };
    w.onmessage = (ev) => { if (ev.data.cmd === 'solvefl') done(ev.data.plan || null); }; w.onerror = () => done(null); w.postMessage({ cmd: 'solvefl', key: key, fl: fl });
  }
  function nwSolve(fl, cb) { NW.lastFl = fl; NW.id++; NW.cb[NW.id] = cb; NW.worker.postMessage({ cmd: 'solvefl', key: NW.key, id: NW.id, fl: fl }); }
  // a band move [b, d] of the discrete cube (axis b div n, layer b mod n counted from the positive end; d = -1 is the clockwise turn seen from the positive face) -> notation
  function bandToken(n, b, d) {
    const ax = Math.floor(b / n), k = b % n, pos = 'RUF'[ax], neg = 'LDB'[ax];
    if (k === n - 1) return neg + (d > 0 ? '' : "'");          // the negative outer face: clockwise seen from there is the positive turn about the axis
    return (k === 0 ? '' : String(k + 1)) + pos + (d < 0 ? '' : "'");
  }
  // is a state of pieces off the lattice (a jumbling turn left a layer between two quarter turns)
  function latticeOk(S) { if (S.cfg.shape === 'cubeaxis' && S.cfg.n >= 4) return S.pieces.every((pc) => isPerm(pc.R)); return facelets(S) !== null; }          // (the axis cube from n = 4 has holes in its facelet grid: every piece turned by a multiple of 90 degrees is on the lattice)

  // the middle centres of an odd cube must be a rotation of the solved colour scheme: a mirrored arrangement (the engine lets pieces without an outer face pass through each other) can be "solved" by
  // relabelling the colours but never reached by turns
  const FV = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  function properCentres(fl, n) {
    if (!(n & 1)) return true;
    const mid = (n * n - 1) / 2, M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let f = 0; f < 6; f++) { const c = fl[f * n * n + mid]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += FV[c][i] * FV[f][j]; }
    const det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    return det > 0;
  }
  // ---------------------------------------------------------------- generic helpers for a plan
  // PL: {plan: [moves], sigs: [sig before each move]} per puzzle page
  const PL = { plan: null, sigs: null, pending: false, failed: false, key: '' };
  function planTake(S) { if (!PL.plan) return undefined; const i = PL.sigs.indexOf(sigOf(S)); return i >= 0 ? i : undefined; }
  function setPlan(S, moves) {
    const C = cloneS(S); PL.plan = []; PL.sigs = [];
    const seen = new Map();
    for (const m of moves) {
      const s = sigOf(C);
      if (seen.has(s)) { const i = seen.get(s); PL.plan.length = i; PL.sigs.length = i; seen.forEach((v, k) => { if (v >= i) seen.delete(k); }); }          // a state met twice: the page finds its place in the plan by the state, so the loop is cut out
      if (!H.apply(C, m)) { PL.plan = null; return false; }
      seen.set(s, PL.plan.length); PL.plan.push(m); PL.sigs.push(s);
    }
    PL.end = sigOf(C); return true;
  }
  // after the last move the state may stand in another orientation than the solved one (the middle layers moved the centres): turn the whole cube until solved
  function orientFix(S) {
    const NB = nbOf(), toks = ['x', "x'", 'y', "y'", 'z', "z'"], acts = toks.map((t) => { try { return movesOf(t); } catch (e) { return null; } }).filter((a) => a && a.length);
    const C = cloneS(S), seen = new Set([sigOf(C)]); let layer = [{ snap: snapshot(C), path: [] }];
    for (let depth = 0; depth < 4 && layer.length; depth++) {
      const next = [];
      for (const st of layer) for (const a of acts) {
        restore(C, st.snap); let ok = true; for (const m of a) if (!H.apply(C, m)) { ok = false; break; } if (!ok) continue;
        const sg = sigOf(C); if (seen.has(sg)) continue; seen.add(sg);
        const path = st.path.concat(a); if (H.isSolved(C)) return path;
        next.push({ snap: snapshot(C), path: path });
      }
      layer = next;
    }
    return null;
  }
  // bring a jumbled state back onto the lattice: turn the layers whose pieces stand at a residual angle back, greedily (a few rounds)
  function dejumble(S) {
    const C = cloneS(S), path = [], np = C.cfg.planes.length, off = (X) => X.pieces.filter((pc) => !isPerm(pc.R)).length;
    for (let round = 0; round < 12 && !latticeOk(C); round++) {
      const base = off(C), snap = snapshot(C); let best = null;
      for (let p = 0; p < np; p++) {
        const m = H.members(C, p); if (!m || !m.length) continue;
        for (const a of [Math.PI / 4, -Math.PI / 4, HALF, -HALF, 3 * Math.PI / 4, -3 * Math.PI / 4]) {
          restore(C, snap); C.hist = []; if (!H.apply(C, { p: p, a: a })) continue;
          const sc = off(C) * 4 + (Math.abs(a) > 1 ? 1 : 0); if (!best || sc < best.sc) best = { p: p, a: a, sc: sc };
        }
      }
      restore(C, snap); if (!best || best.sc >= base * 4) break;
      H.apply(C, { p: best.p, a: best.a }); path.push({ p: best.p, a: best.a });
    }
    return latticeOk(C) ? path : null;
  }
  // The scramble of the game is a number of half turns (every layer angle is 0 or 180 degrees) followed by up to four jumbling turns of layers to other stops.  Undoing exactly those: every layer whose
  // angle is not 0 / 180 degrees goes back to 0 or 180 (through its other stops if it was jumbled twice).  Iterative deepening over the turns of the layers that are off, a refused turn cuts the branch.
  // This also frees layers that were turned a quarter (they block the others although they are on the lattice).
  // the same search in the WASM kernel (heli-solve-kern.js) when it can be used
  function dejumbleStops(S, ms, trust, cap) {
    const K = window.HKERN, r = K ? K.dejumble(S, ms, trust, cap) : undefined;
    return r !== undefined ? r : dejumbleStopsJS(S, ms, trust, cap);
  }
  function dejumbleStopsJS(S, ms, trust, cap) {          // cap: collect up to cap different lattice states (an array of paths) instead of the first path          // trust: the turns skip the contact test (the axis cube from n = 5: it is the slow part and refuses most turns)
    const C = cloneS(S), np = C.cfg.planes.length, t0 = Date.now(), TW = 2 * Math.PI;
    const home = (a) => { const r = ((a % TW) + TW) % TW; return Math.min(r, Math.abs(r - Math.PI), TW - r) < 1e-3; };
    const offs = () => { const r = []; for (let p = 0; p < np; p++) if (!home(C.ang[p])) r.push(p); return r; };
    if (!offs().length) return latticeOk(C) ? (cap ? [[]] : []) : (cap ? [] : null);
    const path = [], results = [], found = new Set();
    const refused = new Set(), blockedChecked = new Set();          // (turns the engine refuses in a state are remembered: the refusal by the contact rule is the slow part)
    let direct = true;          // first only turns to 0 / 180 degrees (a layer jumbled once), then through every stop
    function rec(left) {
      const ofs = offs();
      if (!ofs.length) { if (!latticeOk(C)) return false; if (!cap) return true; const sg = sigOf(C); if (!found.has(sg)) { found.add(sg); results.push(path.slice()); } return results.length >= cap; }
      if (left === 0 || Date.now() - t0 > (ms || 3000)) return false;
      if (ofs.length > left) return false;          // every off layer needs at least one more turn
      const snap = snapshot(C), ang = C.ang.slice(), sg0 = sigOf(C);
      for (const p of ofs) {
        const stops = C.cfg.planes[p].stops.slice().sort((x, y) => (home(y) ? 1 : 0) - (home(x) ? 1 : 0));
        for (const t of stops) {
          if (direct && !home(t)) continue;
          const dl = H.normAng(t - C.ang[p]); if (Math.abs(dl) < 1e-6) continue;
          if (!blockedChecked.has(p + '|' + sg0)) { blockedChecked.add(p + '|' + sg0); if (!H.members(C, p)) refused.add(p + '|' + sg0); }
          if (refused.has(p + '|' + sg0)) continue;          // (a layer that a crossing layer blocks)
          const key = sg0 + '|' + p + '|' + t; if (refused.has(key)) continue;
          C.hist = []; const mv = trust ? { p: p, a: dl, trust: true } : { p: p, a: dl }; if (!H.apply(C, mv)) { refused.add(key); continue; }
          path.push(mv); if (rec(left - 1)) return true; path.pop();
          restore(C, snap); C.ang = ang.slice(); C.hist = [];
        }
      }
      return false;
    }
    for (let d = 1; d <= 4; d++) { if (rec(d)) return cap ? results : path.slice(); if (Date.now() - t0 > (ms || 3000) / 2) break; }
    direct = false; path.length = 0;
    for (let d = 1; d <= 6; d++) { if (rec(d)) return cap ? results : path.slice(); if (Date.now() - t0 > (ms || 3000)) break; }
    return cap ? results : null;
  }
  // best-first search for the lattice (when the layers' angles are all multiples of 90 degrees but pieces still stand turned: 45 degree turns of crossing layers do not cancel): turns of +-45 degrees of
  // any layer, the number of pieces that are not on the lattice is the guide (quarter turns of other layers too: they free or block the crossing layers)
  function dejumbleSearch(S, ms) {
    const t0 = Date.now(), np = S.cfg.planes.length, off = (X) => X.pieces.filter((pc) => !isPerm(pc.R)).length;
    const root = cloneS(S); if (latticeOk(root)) return [];
    const open = [{ X: root, path: [], h: off(root) }], seen = new Set([sigOf(root)]);
    while (open.length && Date.now() - t0 < (ms || 4000)) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].h + 0.2 * open[i].path.length < open[bi].h + 0.2 * open[bi].path.length) bi = i;
      const cur = open.splice(bi, 1)[0];
      for (let p = 0; p < np; p++) for (const a of [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
        const Y = cloneS(cur.X); Y.hist = []; if (!H.apply(Y, { p: p, a: a })) continue;
        const sg = sigOf(Y); if (seen.has(sg)) continue; seen.add(sg);
        const path = cur.path.concat([{ p: p, a: a }]); if (latticeOk(Y)) return path;
        open.push({ X: Y, path: path, h: off(Y) });
      }
    }
    return null;
  }
  // exact version of dejumble for the pieces-on-a-cube-lattice puzzles: every layer whose angle is not a multiple of 90 degrees goes back to one by a +-45 degree turn; the order matters (a turned layer
  // blocks the others), so the orders and directions are searched (depth first, a refused turn cuts the branch); when no order works one extra 45 degree turn of any layer is allowed first (up to 2)
  function dejumbleExact(S) {
    const Q = Math.PI / 2, offAng = (a) => { const r = ((a % Q) + Q) % Q; return Math.min(r, Q - r); };
    const C = cloneS(S), np = C.cfg.planes.length, isOff = (X, p) => offAng(X.ang[p]) > 1e-3;
    const offs = (X) => { const r = []; for (let p = 0; p < np; p++) if (isOff(X, p)) r.push(p); return r; };
    const t0 = Date.now(); let budget = 4000;
    function rec(extra) {
      if (latticeOk(C)) return [];
      if (budget-- < 0 || Date.now() - t0 > 2500) return null;
      const ofs = offs(C), snap = snapshot(C), ang = C.ang.slice();
      const back = () => { restore(C, snap); C.ang = ang.slice(); C.hist = []; };
      const tryMove = (p, a, depthExtra) => {
        C.hist = []; if (!H.apply(C, { p: p, a: a })) { back(); return null; }
        const r = rec(depthExtra); if (r) { r.unshift({ p: p, a: a }); return r; }
        back(); return null;
      };
      for (const p of ofs) for (const a of [Math.PI / 4, -Math.PI / 4]) {
        const t = offAng(C.ang[p] + a); if (t > 1e-3 && offAng(C.ang[p]) <= 1e-3) continue;          // (never turn a layer that is on the lattice here)
        if (offAng(C.ang[p] + a) > 1e-3) continue;          // only turns that put this layer back on the lattice
        const r = tryMove(p, a, extra); if (r) return r;
      }
      if (extra > 0) for (let p = 0; p < np; p++) for (const a of [Math.PI / 4, -Math.PI / 4]) { const r = tryMove(p, a, extra - 1); if (r) return r; }
      return null;
    }
    let r = rec(0); if (!r) { budget = 4000; r = rec(1); }
    return r;
  }

  // ---------------------------------------------------------------- the long searches, off the main thread (heli-solve-kern-worker.js)
  function run(S, job) {
    // the mixup cube with an odd number of layers, five or more: the ways that heli-solve-mixn.js finds (in the worker only), shortest first; every one ends in a state that quarter turns can solve.  (The searches below find none when it finds none)
    if (window.HMIXN && S.cfg.shape === 'cubemix' && S.cfg.n > 4 && S.cfg.n % 2 && (job.kind === 'first' || job.kind === 'all')) { const l = window.HMIXN.ways(S, job.kind === 'all' ? { most: 60, longer: 3 } : {}); return job.kind === 'all' ? l : { stops: l, other: null }; }
    if (job.kind === 'half') {          // 9 to 16 layers: a state of the game (half turns, then at most four other turns) is solved with half turns alone, about a quarter of the turns (heli-solve-box-half.js).  Only in the worker; null: the general way
      try { if (typeof importScripts !== 'function') return null; if (!window.HBOXH) importScripts('heli-solve-fi.js', 'heli-solve-fi-half.js', 'heli-solve-box-half.js'); return window.HBOXH.plan(S, { slotOf: slotOf, cloneS: cloneS, latticeOk: latticeOk, dejumbleStops: dejumbleStops }); } catch (e) { return null; }
    }
    if (job.kind === 'first') {          // the candidates of strategy3
      const c = dejumbleStops(S, 20000, false, 1) || [];
      if (c.length || job.have) return { stops: c, other: null };
      return { stops: c, other: dejumbleStops(S, 20000) || dejumble(S) || dejumbleExact(S) || dejumbleSearch(S, 6000) };
    }
    if (job.kind === 'all') return dejumbleStops(S, 20000, false, 60) || [];
    if (job.kind === 'chain') return dejumbleStops(S, 20000, job.trust) || dejumble(S) || dejumbleExact(S) || dejumbleSearch(S, 6000);
    if (job.kind === 'bfs') return bfsPlan(S, job.limit);
    return null;
  }
  // offload(S, job, cb) calls cb(run(S, job)) later; without a worker (or when it fails) at once, on this thread.  The returned function cancels the job (cb is then never called).
  const OW = { worker: null, failed: false, id: 0, cur: null };
  function owStop() { if (OW.worker) { try { OW.worker.terminate(); } catch (e) {} } OW.worker = null; OW.cur = null; }
  function owStart() {
    const w = new Worker('heli-solve-kern-worker.js'); OW.worker = w;
    const broken = () => { if (OW.worker !== w) return; const c = OW.cur; OW.failed = true; owStop(); if (c) c.local(); };
    w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); broken(); };
    w.onmessage = (ev) => { const m = ev.data, c = OW.cur; if (!c || m.id !== c.id) return; if (m.error !== undefined) { broken(); return; } OW.cur = null; if (c.kind === 'bfs') owStop(); c.done(m.result); };          // (the big search leaves a big memory behind: the worker is dropped)
  }
  const owAsk = (id, S, job) => OW.worker.postMessage({ id: id, n: S.cfg.n, shape: S.cfg.shape, job: job, pieces: S.pieces.map((pc) => ({ R: pc.R, T: pc.T, lg: pc.lg })), ang: S.ang });
  const owWarm = (S) => { if (OW.worker || OW.failed || typeof Worker === 'undefined') return; try { owStart(); owAsk(0, S, { kind: 'half' }); } catch (e) { OW.failed = true; owStop(); } };          // (the worker makes its tables; nobody waits for the answer)
  function offload(S, job, cb) {
    const local = () => { cb(run(S, job)); return () => {}; };
    if (OW.failed || typeof Worker === 'undefined') return local();
    if (OW.cur) { const old = OW.cur; owStop(); old.local(); }          // (two solvers never search at once; should one still do so, the older job is finished here)
    const id = ++OW.id, me = { id: id, local: local, kind: job.kind };
    try {
      if (!OW.worker) owStart();
      me.done = cb; OW.cur = me;
      owAsk(id, S, job);
    } catch (e) { OW.failed = true; owStop(); return local(); }
    return () => { if (OW.cur === me) owStop(); };
  }
  // ---------------------------------------------------------------- strategy 1: reduce to the n x n x n (cubemirror, cubemix)
  const HFROM = 9, HTO = 16, halves = (n) => n >= HFROM && n <= HTO;          // with so many layers a solution with half turns alone is looked for first (job 'half'; larger ones: it seldom finds one, and its tables take long)
  function strategy3(S, G) {
    // the plan is [dejumble moves] + [two-phase solution] + [orientation fix]; it is built piece by piece, so a stale plan is rebuilt
    const i = planTake(S), step = (j) => (S.cfg.n > 8 && PL.plan.length <= 500 ? Object.assign({ dur: 0.08 }, PL.plan[j]) : PL.plan[j]);          // (dur: the auto solve plays a plan of at most 500 steps faster, so that it does not take longer than a long one, which shows several steps per picture)
    if (i !== undefined) { if (i < PL.plan.length) return step(i); }
    if (PL.plan && PL.end === sigOf(S)) { if (H.isSolved(S)) return null; const fx = orientFix(S); if (fx && fx.length) { if (setPlan(S, fx)) return step(0); } PL.plan = null; }
    if (H.isSolved(S)) return null;
    const nn = S.cfg.n; nwInit(nn); if (NW.failed) return undefined; if (!NW.ready && !halves(nn)) return 'wait';          // (the half turns do not need it)
    if (PL.pending) { if (!PL.job || PL.jobSig === sigOf(S)) return 'wait'; PL.job(); PL.job = null; PL.pending = false; }          // (the state changed while the search ran: drop it)
    const sig0 = sigOf(S);
    if (PL.none === sig0) { PL.none = null; return undefined; }
    // The lattice states the dejumbling can end in: the engine lets pieces without an outer face pass through each other (mixup), so not every end state is a state of the cube group (a mirrored
    // centre arrangement ...); the solver says whether a candidate is a cube, and the next one is taken when it is not
    const cands = [], addC = (c) => { if (!cands.some((x) => JSON.stringify(x) === JSON.stringify(c))) cands.push(c); };
    if (latticeOk(S)) addC([]);          // (also a state whose pieces all stand on the lattice may be no cube state: layers that were jumbled twice; the search below gives the other candidates)
    PL.pending = true; PL.jobSig = sig0; PL.job = null;
    const search = (job, then) => {          // then(result) when the state is still the same
      let finished = false;
      const cancel = offload(S, job, (r) => { finished = true; PL.job = null; if (sigOf(S) !== sig0) { PL.pending = false; return; } then(r); });
      if (!finished) PL.job = cancel;
    };
    let ci = 0, moreDone = false;
    const bad = (why) => { PL.pending = false; PL.why = why; PL.none = sig0; };
    const more = () => {          // the first end states were no cubes: all the others the search finds; false: that was done before
      if (moreDone) return false; moreDone = true; const tried = new Set(cands.map((c) => JSON.stringify(c)));
      search({ kind: 'all' }, (all) => { all.forEach((c) => { if (!tried.has(JSON.stringify(c))) cands.push(c); }); launch(); }); return true;
    };
    // the plan: the way to the lattice and the solution (text)
    const handle = (pre, alg) => {
      let mv; try { mv = alg ? movesOf(alg) : []; } catch (e) { bad('notation ' + e); return; }
      take(pre.concat(mv), pre);
    };
    const take = (all, pre) => {
      const D = cloneS(S); let k = 0; for (; k < all.length; k++) if (!H.apply(D, all[k])) { bad('refused ' + JSON.stringify({ at: k, of: all.length, pre: pre.length, p: all[k].p, a: Math.round(all[k].a * 57.3), fail: D.fail || '' })); return; }
      if (!H.isSolved(D)) { const fx = orientFix(D); if (fx) all.push.apply(all, fx); }
      PL.pending = false; if (!all.length) { bad('nothing to do'); return; }          // nothing to do yet not solved: give up instead of asking again for ever
      if (!setPlan(S, all)) bad('setPlan');
    };
    const text = (n, moves) => moves.map((q) => bandToken(n, q[0], q[1])).join(' '), same = () => { if (sigOf(S) === sig0) return true; PL.pending = false; return false; };          // (the state changed meanwhile: ask again at the next call)
    const launch = () => {
      if (!same()) return; if (NW.failed) { bad('no worker'); return; }
      if (ci >= cands.length) { if (!more()) bad('no cube state among ' + cands.length); return; }
      const pre = cands[ci++], C = cloneS(S); pre.forEach((m) => H.apply(C, m));
      const fl = facelets(C); if (!fl || !properCentres(fl, nn)) { launch(); return; }
      nwSolve(fl, (plan) => { if (!plan) { launch(); return; } if (same()) handle(pre, text(nn, plan)); });          // (no plan: not a cube state, the next candidate)
    };
    const general = () => search({ kind: 'first', have: cands.length > 0 }, (r) => {
      r.stops.forEach(addC);
      if (!cands.length && r.other) addC(r.other);
      if (!cands.length) { PL.pending = false; PL.none = sig0; return; }
      launch();
    });
    if (halves(nn)) search({ kind: 'half' }, (mv) => { if (mv) take(mv, []); else general(); }); else general();
    return PL.none === sig0 ? (PL.none = null, undefined) : 'wait';
  }
  window.HSOLVERS.push({
    match: (shape, cfg) => (shape === 'cubemirror' || shape === 'cubemix') && cfg.n >= 4,          // the solver of the n x n x n in a worker on the n x n facelets.  Not the axis cube: its same-coloured centres and wings differ in shape, so the colours alone do not tell the solved state (heli-solve-axis.js)
    ahead: true, warm: (cfg) => { nwInit(cfg.n); if (halves(cfg.n)) owWarm(H.create(cfg.n, cfg.shape)); },          // the worker and its tables while the player looks at the puzzle; a plan found ahead is taken by the state (planTake), so it holds until the first turn
    next: strategy3,
    plan: (S) => { const i = planTake(S); return i !== undefined && PL.plan ? PL.plan.slice(i) : null; },
  });
  // The mirror cube n = 3: every piece reaches far or not in each direction, and that is all one sees: a 3x3x3 with two colours (far = +x, +y, +z when it is solved; the pieces with the same sides are
  // interchangeable), so only about 10^12 states.  The phase solver (phase-page.js, recipe cubemirror:3) finds a shortest solution
  const far = (v) => (v[0] + v[1] + v[2] > 0 ? 1 : 0);
  (window.HPHASE = window.HPHASE || {})['cubemirror:3'] = {
    model: (modelOf) => { const P = window.RBPuzzles.get('cube'), m = modelOf(P); m.col = P.stickers.map((s) => far(P.facets[s.facet].normal)); return m; },
    ask: (S) => {
      const fl = facelets(S), C = cloneS(S), sl = window.RBPuzzles.get('cube').faceletSlot, col = new Array(54); if (!fl) return null; fl.forEach((f, i) => { col[sl[i]] = far(FN[f]); });
      return { col: col, take: (turns) => { const plan = movesOf(turns.map((t) => bandToken(3, t.b, t.d) + (t.n === 2 ? '2' : '')).join(' ')), sigs = []; for (const m of plan) { sigs.push(window.HSTAR.poseSig(C)); if (!H.apply(C, m)) return null; } return H.isSolved(C) ? { plan: plan, sigs: sigs } : null; } };
    },
  };
  // ---------------------------------------------------------------- small puzzles (floppy 1x3x3, boobcube 1x1x2): exact breadth-first search over the whole state space from the present state
  // (Jaap's Puzzle Page: the floppy cube has 192 positions of the 768 states the engine tells apart by piece identity; every state is within 9 moves)
  function bfsPlan(S, limit) {
    const K = window.HKERN, r = K ? K.bfs(S, limit) : undefined;
    return r !== undefined ? r : bfsPlanJS(S, limit);
  }
  function bfsPlanJS(S, limit) {
    const C = cloneS(S), np = C.cfg.planes.length, angs = () => [HALF, -HALF, Math.PI];
    const seen = new Set([sigOf(C)]); let frontier = [{ snap: snapshot(C), path: [] }];
    if (H.isSolved(C)) return [];
    while (frontier.length && seen.size < limit) {
      const next = [];
      for (const st of frontier) for (let p = 0; p < np; p++) for (const a of angs(C.cfg.planes[p])) {
        restore(C, st.snap); C.hist = []; if (!H.apply(C, { p: p, a: a })) continue;
        const sg = sigOf(C); if (seen.has(sg)) continue; seen.add(sg);
        const path = st.path.concat([{ p: p, a: a }]); if (H.isSolved(C)) return path;
        next.push({ snap: snapshot(C), path: path });
      }
      frontier = next;
    }
    return null;
  }
  const SM = { plan: null, sigs: null, failed: false };
  window.HSOLVERS.push({
    match: (shape, cfg) => shape === 'cuboidff' && cfg.planes.length <= 6 && cfg.cells.length <= 9,
    next: (S) => {
      if (H.isSolved(S)) return null;
      if (SM.plan) { const i = SM.sigs.indexOf(sigOf(S)); if (i >= 0 && i < SM.plan.length) return SM.plan[i]; }
      if (SM.failed) return undefined;
      const sig0 = sigOf(S);
      if (SM.job) { if (SM.jobSig === sig0) return 'wait'; SM.job(); SM.job = null; }
      let now;          // set when the search ran on this thread
      const cancel = offload(S, { kind: 'bfs', limit: 200000 }, (pl) => {
        SM.job = null;
        if (sigOf(S) !== sig0) { now = 'wait'; return; }
        if (!pl) { SM.failed = true; now = undefined; return; }
        const C = cloneS(S); SM.sigs = []; SM.plan = pl; pl.forEach((m) => { SM.sigs.push(sigOf(C)); H.apply(C, m); });
        now = pl.length ? pl[0] : null;
      });
      if (now !== undefined || SM.failed) return now;
      SM.job = cancel; SM.jobSig = sig0; return 'wait';
    },
    plan: (S) => { if (!SM.plan) return null; const i = SM.sigs.indexOf(sigOf(S)); return i >= 0 ? SM.plan.slice(i) : null; },
  });
  window.__hbox = { run: run, offload: offload, OW: OW, dejumbleStopsJS: dejumbleStopsJS, bfsPlanJS: bfsPlanJS, cloneS: cloneS, PL3: PL, properCentres: properCentres, NW: NW, bfsPlan: bfsPlan, SM: SM, facelets: facelets, faceletString: faceletString, dejumble: dejumble, dejumbleStops: dejumbleStops, dejumbleExact: dejumbleExact, dejumbleSearch: dejumbleSearch, orientFix: orientFix, cloneS: cloneS, latticeOk: latticeOk, PL: PL, movesOf: movesOf };
})();
