// QJ dodecahedron (shape qjdodeca, n = 2): the cuts x, y, z = +-0.4 are those of a 3x3x3 and no quarter turn is ever refused, so every state is one of the 3x3x3 on which the turn of the centre pieces shows.  The
// 3x3x3 core solves it (cube3-core.js in cube3-worker.js: a turn of a middle layer counts 1, all six centres upright at the end); the whole may end in the 12 rotations that keep the dodecahedron in its place.
(function () {
  'use strict';
  const H = window.HELI, X = window.HSTAR; if (!H || !X) return;
  const Q = { worker: null, off: false, pending: false, id: 0, plan: null, sigs: null, t0: 0 }, MS = 500;          // MS: time of the search (0.2 s give the same 11 turns for the game's scrambles; quarter turns at random: 20.9 after 0.15 s, 20.2 after 0.5 s, 20.0 after 1.5 s)
  const mv = (M, v) => [0, 1, 2].map((r) => Math.round(M[3 * r] * v[0] + M[3 * r + 1] * v[1] + M[3 * r + 2] * v[2]) + 0), inv = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]], unit = (a) => [0, 1, 2].map((i) => (i === a ? 1 : 0));
  const FACE = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]], AX = [1, 0, 2, 1, 0, 2];          // U R F D L B, x to the right, y up, z to the front
  const NET = [(c, r) => [c, 1, r], (c, r) => [1, -r, -c], (c, r) => [c, -r, 1], (c, r) => [c, -1, -r], (c, r) => [-1, -r, c], (c, r) => [-c, -r, -1]];          // the place in column c, row r (-1 .. 1) of a face
  const ENDS = []; [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach((p) => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].forEach((s) => { const M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < 3; i++) M[3 * i + p[i]] = s[i]; ENDS.push(M); }));
  let HOME = null;          // the home cell (-1, 0, 1 on every axis) of every piece
  function cells(S) {
    return HOME || (HOME = S.pieces.map((pc) => { const c = [0, 0, 0]; let n = 0; pc.home.forEach((f) => f.v.forEach((p) => { n++; for (let i = 0; i < 3; i++) c[i] += p[i]; })); return c.map((x) => (x / n > 0.2 ? 1 : x / n < -0.2 ? -1 : 0)); }));
  }
  function read(S) {          // the facelets of the 3x3x3 (a letter = the home side of the piece that looks that way) and the quarter turns of the six centres
    const cl = cells(S), at = {}; let s = ''; S.pieces.forEach((pc, i) => { at[mv(pc.R, cl[i]).join()] = pc; });
    for (let f = 0; f < 6; f++) for (let r = -1; r < 2; r++) for (let c = -1; c < 2; c++) { const h = mv(inv(at[NET[f](c, r).map((x) => x + 0).join()].R), FACE[f]).join(); s += 'URFDLB'[FACE.findIndex((n) => n.join() === h)]; }
    const R = FACE.map((n) => S.pieces[cl.findIndex((c) => c.join() === n.join())].R), y = mv(R[0], FACE[0]), x = mv(R[1], FACE[1]), CT = [x[0], x[1], x[2], y[0], y[1], y[2], x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];          // CT: brings the centres back to their homes
    return { s: s, g: 0, tw: R.map((M, f) => { const a = AX[f], v = mv(CT, mv(M, unit((a + 1) % 3))); return v[(a + 1) % 3] ? 1 - v[(a + 1) % 3] : v[(a + 2) % 3] > 0 ? 1 : 3; }) };
  }
  function take(S0, m) {          // the bands and quarter turns of the core -> turns of the engine, replayed (a state that comes twice: what lies between is cut out)
    if (!m.moves) return false; const S = X.loadState(S0.cfg.shape, S0.cfg.n, { R: S0.pieces.map((p) => p.R), T: S0.pieces.map((p) => p.T), ang: S0.ang }), plan = [], sigs = [];
    for (const [b, t] of m.moves) { const sg = X.poseSig(S), k = sigs.indexOf(sg), q = { p: 3 * (b / 3 | 0) + 2 - b % 3, a: [0, 1, 2, -1][t] * Math.PI / 2 }; if (k >= 0) { plan.length = k; sigs.length = k; } if (!H.apply(S, q)) return false; plan.push(q); sigs.push(sg); }
    if (!H.isSolved(S)) return false; Q.plan = plan; Q.sigs = sigs; return true;
  }
  function start() {
    if (Q.worker || Q.off) return;
    try {
      const w = Q.worker = new Worker('cube3-worker.js'); w.onerror = () => { Q.off = true; Q.pending = false; };
      w.onmessage = (ev) => { const m = ev.data; if (m.error) { Q.off = true; Q.pending = false; return; } if (m.cmd !== 'solve' || m.id !== Q.id) return; Q.pending = false; Q.ms = m.ms; if (!take(Q.S, m)) Q.off = true; };
      w.postMessage({ cmd: 'init', slices: true, centres: true });
    } catch (e) { Q.off = true; }
  }
  const find = (S) => (Q.plan ? Q.sigs.indexOf(X.poseSig(S)) : -1);
  (window.HSOLVERS = window.HSOLVERS || []).push({
    ahead: true, match: (shape, cfg) => shape === 'qjdodeca' && cfg.n === 2 && !Q.off,          // (off: no worker; the next solver of the list takes over)
    warm: start,
    next: (S) => {
      if (H.isSolved(S)) return null; const i = find(S); if (i >= 0) return Object.assign({ dur: 0.25 }, Q.plan[i]);
      start(); if (Q.off) return 'wait'; if (Q.pending) { if (performance.now() - Q.t0 > 60000) Q.off = true; return 'wait'; }
      Q.plan = null; Q.S = { cfg: S.cfg, pieces: S.pieces.map((p) => ({ R: p.R.slice(), T: p.T.slice() })), ang: S.ang.slice() }; Q.pending = true; Q.t0 = performance.now(); Q.id++;
      Q.worker.postMessage({ cmd: 'solve', id: Q.id, list: [read(S)], opts: { slices: true, centres: [1, 1, 1, 1, 1, 1], home: ENDS, ms: MS } }); return 'wait';
    },
    plan: (S) => { const i = find(S); return i >= 0 ? Q.plan.slice(i) : null; },
  });
  window.__hqj = Q;
})();
