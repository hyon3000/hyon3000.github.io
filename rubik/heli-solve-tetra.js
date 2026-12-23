// Exact solver of the tetrahedron edge turner with two layers per axis (tetraet:2): the one cut plane of every axis goes through the centre, so every turn is a turn of a block of 2 x 2 x 2 pieces about a cube axis and
// the solid keeps the poses of the 24 cube rotations, whatever its shape looks like.  One piece never turns; the seven others in every order times the way the four corner pieces lie (the twist of a piece with one
// face cannot be seen) are 5040 * 81 = 408240 states: the distance of every one from the solved states is found once, breadth first (about 50 ms, in slices of one frame), and every turn asked for is the next one of a
// shortest solution, looked up from the poses alone (never from the scramble).  Must be loaded before heli-solve-fl.js and heli-solve-star.js.
(function () {
  'use strict';
  const HC = window.HELI; if (!HC) return; window.HSOLVERS = window.HSOLVERS || [];
  const kR = (R) => R.map((x) => Math.round(x)).join(), mul = (A, B) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return r; }, app = (R, v) => [0, 3, 6].map((i) => Math.round(R[i] * v[0] + R[i + 1] * v[1] + R[i + 2] * v[2]));
  let T = null, bad = false;

  // the model, read from the engine: turns (plane, angle, turned places), places, the ways a corner piece can lie in every place
  function model() {
    const S = HC.create(2, 'tetra'), np = S.cfg.planes.length, home = S.pieces.map((pc) => { const c = [0, 0, 0]; pc.W.forEach((w) => w.forEach((v) => v.forEach((x, i) => { c[i] += x; }))); return c.map((x) => Math.sign(Math.round(x * 1e4))); });
    const mv = [], used = new Set(); for (let p = 0; p < np; p++) for (const a of [Math.PI, Math.PI / 2, -Math.PI / 2]) { const Q = HC.create(2, 'tetra'); if (!HC.apply(Q, { p: p, a: a, trust: true })) throw new Error('turn'); const on = Q.pieces.map((pc, i) => i).filter((i) => kR(Q.pieces[i].R) !== '1,0,0,0,1,0,0,0,1'); on.forEach((i) => used.add(i)); mv.push({ p: p, a: a, R: Q.pieces[on[0]].R.map((x) => Math.round(x)), on: on }); }
    const pc = [...used].sort((a, b) => a - b), n = pc.length, place = {}; pc.forEach((i, k) => { place[home[i].join()] = k; }); const corner = pc.map((i, k) => k).filter((k) => S.pieces[pc[k]].home.filter((f) => f.tag >= 0).length === 3), fixed = S.pieces.map((q, i) => i).filter((i) => !used.has(i)); if (n !== 7 || corner.length !== 4 || fixed.length !== 1) throw new Error('model');
    const rot = [], seen = new Set(), add = (R) => { const k = kR(R); if (!seen.has(k)) { seen.add(k); rot.push(R); } }; add([1, 0, 0, 0, 1, 0, 0, 0, 1]); for (let i = 0; i < rot.length; i++) mv.forEach((m) => add(mul(m.R, rot[i])));
    const C = corner.map((k) => { const h = home[pc[k]], c = rot.find((R) => kR(R) !== '1,0,0,0,1,0,0,0,1' && app(R, h).join() === h.join()), tw = {}, at = {}, ref = []; rot.forEach((R) => { const s = place[app(R, h).join()]; if (s === undefined || ref[s]) return; let Q = R; ref[s] = R; for (let t = 0; t < 3; t++) { tw[kR(Q)] = t; Q = mul(Q, c); } }); rot.forEach((R) => { at[kR(R)] = place[app(R, h).join()]; }); return { tw: tw, ref: ref }; });
    mv.forEach((m) => { m.to = pc.map((i, k) => (m.on.includes(i) ? place[app(m.R, home[i]).join()] : k)); m.d = C.map((c) => m.to.map((s, k) => (m.on.includes(pc[k]) ? c.tw[kR(mul(m.R, c.ref[k]))] : 0))); });
    return { home: home, pc: pc, place: place, corner: corner, C: C, mv: mv, rot: rot, fix: home[fixed[0]] };
  }
  const F = [720, 120, 24, 6, 2, 1, 1];
  function rank(q) { let r = 0; for (let i = 0; i < 7; i++) { let c = 0; for (let j = i + 1; j < 7; j++) if (q[j] < q[i]) c++; r += c * F[i]; } return r; }
  function start() {
    const M = model(), nm = M.mv.length, to = new Uint16Array(5040 * nm), tw = new Uint8Array(5040 * nm), add = new Uint8Array(81 * 81), P3 = [1, 3, 9, 27], q = [], n2 = new Array(7);
    for (let a = 0; a < 81; a++) for (let b = 0; b < 81; b++) { let s = 0; for (const p of P3) s += (((a / p | 0) + (b / p | 0)) % 3) * p; add[a * 81 + b] = s; }
    (function all(left) { if (!left.length) { const r = rank(q); M.mv.forEach((m, k) => { let d = 0; for (let i = 0; i < 7; i++) n2[i] = m.to[q[i]]; M.corner.forEach((c, j) => { d += m.d[j][q[c]] * P3[j]; }); to[r * nm + k] = rank(n2); tw[r * nm + k] = d; }); return; } left.forEach((x, i) => { q.push(x); all(left.filter((_, j) => j !== i)); q.pop(); }); })([0, 1, 2, 3, 4, 5, 6]);
    const D = new Uint8Array(5040 * 81).fill(255); T = { M: M, nm: nm, to: to, tw: tw, add: add, D: D, now: [], nx: [], i: 0, lv: 0, n: 0, done: false };
    M.rot.filter((R) => app(R, M.fix).join() === M.fix.join()).forEach((R) => { const x = index(M.home.map(() => R)); D[x] = 0; T.now.push(x); T.n++; });          // solved: the whole solid lies in one of the three ways that leave the fixed piece where it is
  }
  function index(Rs) {          // number of the state with these rotations of the pieces, or -1
    const M = T.M, q = M.pc.map((i) => M.place[app(Rs[i], M.home[i]).join()]); if (q.some((x) => x === undefined)) return -1; let t = 0, b = 1; for (let j = 0; j < 4; j++) { const x = M.C[j].tw[kR(Rs[M.pc[M.corner[j]]])]; if (x === undefined) return -1; t += x * b; b *= 3; } return rank(q) * 81 + t;
  }
  function step(x, k) { const r = x / 81 | 0, i = r * T.nm + k; return T.to[i] * 81 + T.add[(x - r * 81) * 81 + T.tw[i]]; }
  function build(ms) {          // some milliseconds of the breadth-first search; true: the table is complete
    if (!T) start(); const t0 = performance.now(), D = T.D;
    while (!T.done) {
      const a = T.now, l = T.lv + 1; while (T.i < a.length) { const x = a[T.i++]; for (let k = 0; k < T.nm; k++) { const y = step(x, k); if (D[y] === 255) { D[y] = l; T.nx.push(y); T.n++; } } if (!(T.i & 1023) && performance.now() - t0 > ms) return false; }
      if (T.nx.length) { T.now = T.nx; T.nx = []; T.i = 0; T.lv = l; } else { T.done = true; T.now = T.nx = null; }
    }
    return true;
  }
  function way(S) { let x = index(S.pieces.map((p) => p.R)); if (x < 0 || T.D[x] === 255) return null; const out = []; while (T.D[x]) for (let k = 0; k < T.nm; k++) { const y = step(x, k); if (T.D[y] < T.D[x]) { out.push({ p: T.M.mv[k].p, a: T.M.mv[k].a }); x = y; break; } } return out; }
  window.HSOLVERS.push({
    match: (shape, cfg) => !bad && shape === 'tetra' && cfg.n === 2 && cfg.planes.length === 3,
    next: (S) => { if (HC.isSolved(S)) return null; try { if (!build(10)) return 'wait'; const w = way(S); if (w && w.length) return Object.assign({ dur: 0.25 }, w[0]); } catch (e) { /* the general solver takes over */ } bad = true; return 'wait'; },
    plan: (S) => (T && T.done ? way(S) : null),
  });
  window.__htetra = { build: build, get T() { return T; }, way: way };
})();
