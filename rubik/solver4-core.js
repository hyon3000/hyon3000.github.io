// 4x4x4 solver: short solutions, from the colours alone.  This file reads the colours, starts the kernel and writes the turns; the phases and their tables are in the kernel (solver4-kern.js, source wasm-src/solver4.c).
// Plain script for a worker, the page or node (globalThis.window = globalThis), no DOM.  Global: RB4.
//   const S = RB4.create(); S.solve(col, { ms, fixed }) -> { plan: [[band, d], ...] (steps of a quarter turn, d = +1: +90 degrees about the + axis), turns, ms } | { error };   fixed: the solved cube must stand upright
//   col = 96 colours 0-5 in the sticker order of cubeSpec(4) (puzzles.js): faces U R F D L B (the colour of a solved face is its number), sticker face * 16 + i * 4 + j; bands = axis * 4 + layer from the + side
//   RB4.net[q] = sticker shown at the place q of the net U R F D L B (row by row, 16 a face), for the pages that read a cube from pieces
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const V = [3, 1, -1, -3], ORDER = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]], CODE = [2, 0, 4, 3, 1, 5];          // faces U R F D L B: normals, numbers in the kernel (axis * 2 + (negative side))
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // places of the kernel: corner stickers (corner * 3 + axis), 24 wings, 24 centres
  const PL = []; for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) PL.push([c & 4 ? -3 : 3, c & 2 ? -3 : 3, c & 1 ? -3 : 3]);
  for (let k = 2; k >= 1; k--) for (const x of V) for (const y of V) for (const z of V) if ((x * x === 9) + (y * y === 9) + (z * z === 9) === k) PL.push([x, y, z]);
  // sticker of a cubie position on the face of the axis a
  const STK = {}; ORDER.forEach((n, f) => { const u = n[1] ? [1, 0, 0] : [0, 1, 0], w = cross(n, u); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) STK[[0, 1, 2].map((a) => n[a] * 3 + u[a] * (2 * i - 3) + w[a] * (2 * j - 3)).join() + '|' + (n[0] ? 0 : n[1] ? 1 : 2)] = f * 16 + i * 4 + j; });
  const stk = (p, a) => STK[p.join() + '|' + a], CS = [], WS = [], ES = [], side = (p, a) => a * 2 + (p[a] < 0 ? 1 : 0), HOMEW = {};
  for (let i = 0; i < 24; i++) CS.push(stk(PL[i], i % 3));
  // a wing has two stickers; their order (first, second) goes with the piece through every turn: it depends on which side of the middle the wing sits, so the two wings of an edge show the colours the other way round
  for (let i = 24; i < 48; i++) { const p = PL[i], a = p.findIndex((v) => v * v === 1), b = (a + 1) % 3, c = (a + 2) % 3, o = p[0] * p[1] * p[2] > 0 ? [b, c] : [c, b]; WS.push([stk(p, o[0]), stk(p, o[1])]); HOMEW[side(p, o[0]) * 6 + side(p, o[1])] = i; }
  for (let i = 48; i < 72; i++) ES.push(stk(PL[i], PL[i].findIndex((v) => v * v === 9)));
  // the net: right and down of every face
  const NR = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], ND = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]], net = [];
  ORDER.forEach((n, f) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) net.push(stk([0, 1, 2].map((a) => n[a] * 3 + NR[f][a] * (2 * c - 3) + ND[f][a] * (2 * r - 3)), n[0] ? 0 : n[1] ? 1 : 2)); });

  // colours -> content of the 72 places, null when they are no 4x4x4 (a piece missing or twice, corners twisted)
  function parse(col) {
    const s = new Uint8Array(72), seen = new Uint8Array(72), n = [0, 0, 0, 0, 0, 0]; let tw = 0;
    for (let c = 0; c < 8; c++) {
      const q = [0, 1, 2].map((a) => CODE[col[CS[c * 3 + a]]]); let h = 0, ax = 0; for (const v of q) { ax |= 1 << (v >> 1); h |= (v & 1) << (2 - (v >> 1)); } if (ax !== 7 || seen[h * 3]) return null; seen[h * 3] = 1; q.forEach((v, a) => { s[c * 3 + a] = h * 3 + (v >> 1); });
      const par = (x) => (x ^ x >> 1 ^ x >> 2) & 1, z = q.findIndex((v) => v >> 1 === 2), odd = par(c) ^ par(h); if ((q[(z + 1) % 3] >> 1 === 0) !== !odd) return null;          // (a mirrored corner)
      tw += z === 2 ? 0 : (z === 0) === !par(c) ? 1 : 2;
    }
    if (tw % 3) return null;
    for (let i = 0; i < 24; i++) { const h = HOMEW[CODE[col[WS[i][0]]] * 6 + CODE[col[WS[i][1]]]]; if (h === undefined || seen[h]) return null; seen[h] = 1; s[24 + i] = h; }
    for (let i = 0; i < 24; i++) { const v = CODE[col[ES[i]]]; if (v === undefined || ++n[v] > 4) return null; s[48 + i] = v; }
    return s;
  }

  // turns [[band, quarter turns 1-3], ...] -> the same with as few turns as possible.  Turns about one axis commute: all of them between two turns about another axis make one group (t0 t1 t2 t3), and the same
  // group with all four layers turned by r more does the same to a cube that is turned as a whole afterwards (the later turns are then renamed).  The best choice of the r is found over all groups, by the way the
  // cube stands after each of them; end(rot) says which ways are allowed at the end: rot = [face now at +x, +y, +z] of the cube that the turns as given leave
  const turnRot = (r, a, k) => { const q = [0, 0, 0]; for (let i = 0; i < 3; i++) { let v = r[i]; for (let j = 0; j < k; j++) { const x = v >> 1, s = v & 1; if (x !== a) v = x === (a + 1) % 3 ? ((a + 2) % 3) * 2 + s : ((a + 1) % 3) * 2 + (s ^ 1); } q[i] = v; } return q; };          // (+90 degrees about a: b -> c, c -> -b)
  function dress(mv, end) {
    let g = []; for (const [b, t] of mv) { const a = b >> 2; if (!g.length || g[g.length - 1].a !== a) g.push({ a: a, t: [0, 0, 0, 0] }); const l = g[g.length - 1]; l.t[b & 3] = (l.t[b & 3] + t) & 3; while (g.length && !g[g.length - 1].t.some((x) => x)) g.pop(); }
    if (end) for (const a of [0, 1, 2, 0, 1]) g.push({ a: a, t: [0, 0, 0, 0] });          // (empty groups: room to turn the whole cube in the end, when it must stand upright)
    let cur = new Map([['0,2,4', { r: [0, 2, 4], c: 0, p: null, m: null }]]);          // r[axis] = where the + side of the axis is now
    for (const l of g) {
      const nx = new Map();
      for (const s of cur.values()) { const v = s.r[l.a], a = v >> 1, neg = v & 1, t = neg ? [3, 2, 1, 0].map((k) => (4 - l.t[k]) & 3) : l.t;
        for (let k = 0; k < 4; k++) { const u = t.map((x) => (x + k) & 3), c = s.c + u.filter((x) => x).length, r = turnRot(s.r, a, k), key = r.join(), o = nx.get(key); if (!o || o.c > c) nx.set(key, { r: r, c: c, p: s, m: [a, u] }); } }
      cur = nx;
    }
    let best = null; for (const s of cur.values()) if ((!best || s.c < best.c) && (!end || end(s.r))) best = s;
    const out = []; for (let s = best; s && s.m; s = s.p) for (let k = 3; k >= 0; k--) if (s.m[1][k]) out.push([s.m[0] * 4 + k, s.m[1][k]]); return out.reverse();
  }
  const steps = (mv) => { const o = []; for (const [b, t] of mv) if (t === 3) o.push([b, -1]); else for (let i = 0; i < t; i++) o.push([b, 1]); return o; };

  // turns that solve the colours in any orientation -> the test for dress() that every face ends with its own colour.  Three centres are enough to see how the cube stands
  function upright(col, mv) {
    const at = [0, 2, 4].map((f) => { const p = [1, 1, 1]; p[f >> 1] = 3; return p; }).concat([1, 3, 5].map((f) => { const p = [1, 1, 1]; p[f >> 1] = -3; return p; })), c = {};
    for (let i = 48; i < 72; i++) c[PL[i].join()] = CODE[col[ES[i - 48]]];
    for (const [b, t] of mv) { const a = b >> 2, o = {}; for (const k in c) { let p = k.split(',').map(Number); if (p[a] === V[b & 3]) for (let i = 0; i < t; i++) { const q = p.slice(), x = (a + 1) % 3, y = (a + 2) % 3; q[x] = -p[y]; q[y] = p[x]; p = q; } o[p.join()] = c[k]; } for (const k in o) c[k] = o[k]; }
    const f = at.map((p) => c[p.join()]);          // f[i]: the colour on the face +x +y +z -x -y -z
    return (r) => { for (let i = 0; i < 3; i++) if (r[i] !== f[i]) return false; return true; };          // (the + side of the axis i has gone to the face r[i] and must show the colour of that face)
  }

  function kernel(js) {
    const K = root.RB4K, imp = { env: { now: now } }; let e = null, wasm = false;
    if (!js && typeof WebAssembly !== 'undefined') { try { const bin = typeof atob === 'function' ? atob(K.wasm) : Buffer.from(K.wasm, 'base64').toString('binary'), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); e = new WebAssembly.Instance(new WebAssembly.Module(u), imp).exports; wasm = true; } catch (x) { e = null; } }
    if (!e) e = K.js(imp); return { e: e, wasm: wasm };
  }
  // o.js: use the plain JavaScript twin of the kernel.  o.quick: two fifths of the work on the tables are left for later; the solver can be used at once (its answers are 0.2 turns longer), every call of rest() does one of
  // the five parts and returns how many are left
  function create(o) {
    const t0 = now(), k = kernel(o && o.js), e = k.e; e.start(); if (!(o && o.quick)) while (e.rest()); let cur = null;          // cur: the state that was solved last, its options, the turns of its best answer
    const read = (n) => { const mv = Array.from(new Uint8Array(e.memory.buffer, e.mem(1), n), (m) => [m / 3 | 0, m % 3 + 1]); return dress(mv, cur.fixed ? upright(cur.col, mv) : null); };
    return {
      ms: now() - t0, wasm: k.wasm, e: e, rest: () => e.rest(),
      solve: (col, q) => {
        const t = now(), s = parse(col); if (!s) return { error: 'no 4x4x4' };
        new Uint8Array(e.memory.buffer, e.mem(0), 72).set(s); const n = e.solve(q && q.ms || 1000); if (n < 0) return { error: 'phase ' + -n };
        cur = { col: Array.from(col), fixed: q && q.fixed, turns: 0 }; const mv = read(n); cur.turns = mv.length; return { plan: steps(mv), turns: mv.length, ms: now() - t };
      },
      // more time (ms) for the state that was solved last, in four parts: every call of the function that comes back does one of them; it returns undefined while there are more, then a shorter answer or null
      longer: (ms) => { let p = 0; const c = cur, t = now(); return () => { const n = e.step(p, ms); if (n >= 0 && ++p < 4) return undefined; const mv = n > 0 ? read(n) : null; if (!mv || mv.length >= c.turns) return null; c.turns = mv.length; return { plan: steps(mv), turns: mv.length, ms: now() - t }; }; },
    };
  }
  root.RB4 = { create: create, parse: parse, dress: dress, steps: steps, net: net };
})(typeof window !== 'undefined' ? window : globalThis);
