// 5x5x5 solver: short solutions, from the colours alone.  This file reads the colours, starts the kernel, solves the 3x3x3 that is left (cube3-core.js) and writes the turns; the phases of the reduction and their
// tables are in the kernel (solver5-kern.js, source wasm-src/solver5.c).  Plain script for a worker, the page or node (globalThis.window = globalThis), no DOM.  Global: RB5.
//   const S = RB5.create(); S.more() = a slice of 10-20 ms of work on deeper tables (true: call it again when there is time);  S.solve(col, { ms, fixed }) -> { plan: [[band, d], ...] (steps of a quarter turn, d = +1: +90 degrees about the + axis), turns, ms } | { error }   (fixed: every face has to end with its own colour, not only with one colour)
//   col = 150 colours 0-5 in the sticker order of cubeSpec(5) (puzzles.js): faces U R F D L B (the colour of a solved face is its number), sticker face * 25 + i * 5 + j; bands = axis * 5 + layer from the + side
//   RB5.net[q] = sticker shown at the place q of the net U R F D L B (row by row, 25 a face), for the pages that read a cube from pieces
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  // ---------------------------------------------------------------- geometry.  A place = the middle of a sticker: one coordinate +-5 (the face), the others -4 -2 0 2 4.  Five kinds of 24 places each (face * 4 + quarter turns
  // about the face): x centres, + centres, wings, middle edges, corners; then the 6 fixed centres = 126 places.  A wing is known by the one of its two stickers that lies on such a place
  const F = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]], AX = [1, 0, 2, 1, 0, 2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const UV = F.map((N) => { const u = N[1] ? [1, 0, 0] : [0, 1, 0]; return [u, cross(N, u)]; }), spot = (f, a, b) => [0, 1, 2].map((i) => F[f][i] * 5 + UV[f][0][i] * a + UV[f][1][i] * b);
  const PL = [], AT = {}, STK = {}; [[2, 2], [2, 0], [4, 2], [4, 0], [4, 4]].forEach((o) => { for (let f = 0; f < 6; f++) { let a = o[0], b = o[1]; for (let r = 0; r < 4; r++) { PL.push(spot(f, a, b)); const t = a; a = -b; b = t; } } }); for (let f = 0; f < 6; f++) PL.push(spot(f, 0, 0));
  PL.forEach((p, i) => { AT[p.join()] = i; }); for (let f = 0; f < 6; f++) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) STK[spot(f, 2 * i - 4, 2 * j - 4).join()] = f * 25 + i * 5 + j;
  const rot = (p, a, t) => { const q = p.slice(), b = (a + 1) % 3, c = (a + 2) % 3; for (let i = 0; i < t; i++) { const x = q[b]; q[b] = -q[c]; q[c] = x; } return q; }, layer = (x) => (4 - Math.max(-4, Math.min(4, x))) / 2, NS = 126;
  const other = (p, k) => { const a = p.findIndex((x) => Math.abs(x) === 5), q = p.slice(); q[a] = Math.sign(p[a]) * 4; q[k] = Math.sign(p[k]) * 5; return q; };          // the sticker of the same piece on the face of the axis k
  const mul = (p, q) => p.map((x) => q[x]), inv = (p) => { const r = []; p.forEach((x, i) => { r[x] = i; }); return r; };
  // ---- what the kernel wants to know: the 45 turns (axis * 15 + layer * 3 + quarter turns - 1) and the 24 ways to turn the whole cube as permutations of the places, and how they go together
  function geometry() {
    const SP = [], RA = [0, 1, 2].map((a) => PL.map((p) => AT[rot(p, a, 1).join()])), ROT = [], id = PL.map((_, i) => i);
    for (let a = 0; a < 3; a++) for (let k = 0; k < 5; k++) for (let t = 1; t < 4; t++) SP.push(PL.map((p, i) => (layer(p[a]) === k ? AT[rot(p, a, t).join()] : i)));
    const at = {}, todo = [id]; while (todo.length) { const p = todo.shift(), k = p.join(); if (k in at) continue; at[k] = ROT.length; ROT.push(p); RA.forEach((r) => todo.push(mul(p, r))); }
    const mv = {}; SP.forEach((p, m) => { mv[p.join()] = m; }); const RMV = ROT.map((r) => SP.map((p) => mv[mul(mul(inv(r), p), r).join()])), RMU = ROT.map((p) => ROT.map((q) => at[mul(p, q).join()])), RIV = ROT.map((p) => at[inv(p).join()]);
    const AXI = ROT.map((p) => [1, 0, 2].map((f) => AX[p[120 + f] - 120])), PART = [], PID = [], ids = {}; for (let i = 0; i < 24; i++) PART.push(AT[other(PL[72 + i], PL[72 + i].findIndex((x) => Math.abs(x) === 4)).join()] - 72); for (let i = 0; i < 24; i++) { const k = [i >> 2, PART[i] >> 2].sort().join(); if (!(k in ids)) ids[k] = Object.keys(ids).length; PID.push(ids[k]); }
    return { SP: SP, ROT: ROT, RMV: RMV, RIV: RIV, bytes: Uint8Array.from([].concat(...SP, ...ROT, ...RMV, ...RMU, RIV, ...AXI, PART, PID)) };
  }
  const GEO = geometry(), stk = (p) => STK[p.join()];
  // the net: right and down of every face; the 54 places of the 3x3x3 in the order of cube3-core.js
  const NR = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], ND = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]], net = [], N3 = [], cell = (f, x, y) => [0, 1, 2].map((i) => F[f][i] * 5 + NR[f][i] * x + ND[f][i] * y);
  for (let f = 0; f < 6; f++) { for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) net.push(stk(cell(f, 2 * c - 4, 2 * r - 4))); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) N3.push(AT[cell(f, 4 * c - 4, 4 * r - 4).join()]); }
  // stickers of a place: [its own, the other stickers of the piece]; home place of a wing / middle edge by its two colours, of a corner sticker by its colour and those of the others
  const OWN = PL.map(stk), ESEC = PL.map((p, i) => (i < 48 || i >= 96 ? -1 : stk(other(p, p.findIndex((x) => Math.abs(x) === 4))))), HOME = {}, CSEC = PL.map((p, i) => (i < 96 || i >= 120 ? null : [0, 1, 2].filter((a) => Math.abs(p[a]) === 4).map((a) => stk(other(p, a)))));
  for (let i = 0; i < 24; i++) { HOME['w' + (i >> 2) + (ESEC[48 + i] / 25 | 0)] = i; HOME['m' + (i >> 2) + (ESEC[72 + i] / 25 | 0)] = i; HOME['c' + (i >> 2) + CSEC[96 + i].map((s) => s / 25 | 0).sort().join('')] = i; }
  // colours -> contents of the 126 places, null when they are no 5x5x5 (a piece missing or twice; the corners, middle edges and fixed centres must be a 3x3x3)
  function parse(col) {
    const s = new Uint8Array(NS), seen = {}, n = new Uint8Array(12); for (let i = 0; i < 48; i++) { const c = col[OWN[i]]; if (!(c < 6) || ++n[(i < 24 ? 0 : 6) + c] > 4) return null; s[i] = c; } for (let i = 120; i < 126; i++) s[i] = col[OWN[i]];
    for (let i = 48; i < 120; i++) { const c = col[OWN[i]], k = i < 72 ? 'w' + c + col[ESEC[i]] : i < 96 ? 'm' + c + col[ESEC[i]] : 'c' + c + CSEC[i].map((x) => col[x]).sort().join(''), h = HOME[k]; if (h === undefined || seen[k]) return null; seen[k] = 1; s[i] = h; }
    return root.RBC3.parse(small(s)) ? s : null;
  }
  const small = (s) => N3.map((i) => 'URFDLB'[i < 120 ? s[i] >> 2 : s[i]]).join('');

  // turns [[band, quarter turns 1-3], ...] -> the same with as few turns as possible.  Turns about one axis commute: all of them between two turns about another axis make one group, and the same group with all five
  // layers turned by r more does the same to a cube that is turned as a whole afterwards (the later turns are then renamed).  The best choice of the r is found over all groups, by the way the cube stands after each
  // of them; end(rot) says which ways are allowed at the end: rot = [face now at +x, +y, +z] of the cube that the turns as given leave
  const turnRot = (r, a, k) => { const q = [0, 0, 0]; for (let i = 0; i < 3; i++) { let v = r[i]; for (let j = 0; j < k; j++) { const x = v >> 1, s = v & 1; if (x !== a) v = x === (a + 1) % 3 ? ((a + 2) % 3) * 2 + s : ((a + 1) % 3) * 2 + (s ^ 1); } q[i] = v; } return q; };          // (+90 degrees about a: b -> c, c -> -b)
  function dress(mv, n, end) {
    const g = []; for (const [b, t] of mv) { const a = b / n | 0; if (!g.length || g[g.length - 1].a !== a) g.push({ a: a, t: new Array(n).fill(0) }); const l = g[g.length - 1]; l.t[b % n] = (l.t[b % n] + t) & 3; while (g.length && !g[g.length - 1].t.some((x) => x)) g.pop(); }
    if (end) for (const a of [0, 1, 2, 0, 1]) g.push({ a: a, t: new Array(n).fill(0) });          // (a short plan has too few groups to turn the cube upright: empty ones, two of them reach every way to stand)
    let cur = new Map([['0,2,4', { r: [0, 2, 4], c: 0, p: null, m: null }]]);          // r[axis] = where the + side of the axis is now
    for (const l of g) {
      const nx = new Map();
      for (const s of cur.values()) { const v = s.r[l.a], a = v >> 1, neg = v & 1, t = neg ? l.t.map((_, k) => (4 - l.t[n - 1 - k]) & 3) : l.t;
        for (let k = 0; k < 4; k++) { const u = t.map((x) => (x + k) & 3), c = s.c + u.filter((x) => x).length, r = turnRot(s.r, a, k), key = r.join(), o = nx.get(key); if (!o || o.c > c) nx.set(key, { r: r, c: c, p: s, m: [a, u] }); } }
      cur = nx;
    }
    let best = null; for (const s of cur.values()) if ((!best || s.c < best.c) && (!end || end(s.r))) best = s;
    const out = []; for (let s = best; s && s.m; s = s.p) for (let k = n - 1; k >= 0; k--) if (s.m[1][k]) out.push([s.m[0] * n + k, s.m[1][k]]); return out.reverse();
  }
  const steps = (mv) => { const o = []; for (const [b, t] of mv) if (t === 3) o.push([b, -1]); else for (let i = 0; i < t; i++) o.push([b, 1]); return o; };

  // the test for dress() that every face ends with its own colour (penrose: only one way to stand counts as solved): s = contents of the places, mv = turns (numbers of the kernel).  The six fixed centres tell how the cube stands
  const CODE = [2, 0, 4, 3, 1, 5];          // faces U R F D L B as sides: axis * 2 + (1 = negative)
  function upright(s, mv) { let c = Array.from(s.subarray(120, 126)); for (const m of mv) { const d = []; c.forEach((x, f) => { d[GEO.SP[m][120 + f] - 120] = x; }); c = d; } return (r) => [1, 0, 2].every((f, i) => CODE[c[f]] === r[i]); }          // (the + side of the axis i has gone to the side r[i] and must show the colour of that side)

  // the shortest way for a state that is at most 6 turns from the end: all states up to 3 turns away from both sides, met by two hash numbers of 32 bits (about 0.1 s, only asked when the phases found a short way
  // too).  Labels = colours (a wing: both of them); without `same` every colour is named by the face where its middle centre is now, so that a solved cube is the same however it stands
  function near(s, max, same) {
    const id = same || [0, 1, 2, 3, 4, 5], lab = (x) => Uint8Array.from(x, (v, i) => (i < 48 || i >= 120 ? id[v] : i < 72 ? id[v >> 2] * 6 + id[ESEC[48 + v] / 25 | 0] : id[v >> 2])), CAP = 90000, SZ = 1 << 18, Z = new Int32Array(NS * 72), T = new Int32Array(SZ), H = new Int32Array(CAP * 2);
    let z = 1, h1 = 0, h2 = 0; for (let i = 0; i < Z.length; i++) { z ^= z << 13; z ^= z >>> 17; z ^= z << 5; Z[i] = Math.imul(z, 0x9E3779B1); } const L = new Uint8Array(36), child = new Uint8Array(NS);
    const hash = (x) => {
      for (let c = 0; c < 6; c++) L[c] = c; if (!same) for (let f = 0; f < 6; f++) L[x[120 + f]] = f; const W = []; for (let c = 0; c < 36; c++) W.push(L[c / 6 | 0] * 6 + L[c % 6]); h1 = h2 = 0;
      for (let i = 0; i < NS; i++) { const k = (i * 36 + (i < 48 || i >= 72 ? L[x[i]] : W[x[i]])) * 2; h1 ^= Z[k]; h2 ^= Z[k + 1]; }
    };
    const find = () => { let p = (h1 ^ h1 >>> 15) & SZ - 1; while (T[p] && (H[T[p] * 2] !== h1 || H[T[p] * 2 + 1] !== h2)) p = p + 1 & SZ - 1; return p; };
    // breadth-first from one side; visit(number, depth) -> go on from there?
    const side = (x, visit) => {
      const par = new Int32Array(CAP), mv = new Uint8Array(CAP), st = [null, x]; let n = 2, a = 1, b = 2; hash(x); visit(1, 0);
      for (let d = 1; d < 4; d++) { for (let i = a; i < b; i++) for (let m = 0, l = i > 1 ? mv[i] : -1; m < 45; m++) { if (l >= 0 && (m / 15 | 0) === (l / 15 | 0) && (m / 3 | 0) <= (l / 3 | 0)) continue; const y = st[i], q = GEO.SP[m]; for (let j = 0; j < NS; j++) child[q[j]] = y[j]; hash(child); if (!visit(n, d)) continue; par[n] = i; mv[n] = m; if (d < 3) st[n] = child.slice(); n++; } a = b; b = n; }
      return (i) => { const o = []; for (; i > 1; i = par[i]) o.push(mv[i]); return o; };          // the turns that lead there, last one first
    };
    const dep = new Uint8Array(CAP), goal = side(lab(PL.map((_, i) => (i < 48 ? i % 24 >> 2 : i % 24))), (n, d) => { const p = find(); if (T[p]) return false; T[p] = n; H[n * 2] = h1; H[n * 2 + 1] = h2; dep[n] = d; return true; });
    let best = max, hit = null; const from = side(lab(s), (n, d) => { const e = T[find()]; if (e && d + dep[e] < best) { best = d + dep[e]; hit = [n, e]; } return true; });
    return hit ? from(hit[0]).reverse().concat(goal(hit[1]).map((m) => m - m % 3 * 2 + 2)) : null;
  }

  const TWIN = [0, 0, 1, 1, 2, 2];          // penrose: the faces U and R, F and D, L and B have the same colour
  function kernel(js) {
    const K = root.RB5K, imp = { env: { clock_ms: now } }; let e = null, wasm = false;
    if (!js && typeof WebAssembly !== 'undefined') { try { const bin = typeof atob === 'function' ? atob(K.wasm) : Buffer.from(K.wasm, 'base64').toString('binary'), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); e = new WebAssembly.Instance(new WebAssembly.Module(u), imp).exports; wasm = true; } catch (x) { e = null; } }
    if (!e) e = K.js(imp); return { e: e, wasm: wasm };
  }
  // o.js: use the plain JavaScript twin of the kernel
  function create(o) {
    const t0 = now(), k = kernel(o && o.js), e = k.e, C3 = root.RBC3, mem = (p, n) => new Uint8Array(e.memory.buffer, p, n); mem(e.geometry(), GEO.bytes.length).set(GEO.bytes); e.start(); C3.init({ slices: false });
    // q: { ms, fixed, view: number of one of the 24 ways to stand (the search sees the cube turned like that: another one of many equally good answers) }
    function solve(col, q) {
      const t = now(), s = parse(col), ms = q && q.ms || 1100, S = new Uint8Array(NS), tw = !!(q && q.twin); if (!s) return { error: 'no 5x5x5' };
      let v = q && q.view || 0, n = 0, m = ms * 0.75, k = 0; for (; k < 24 && n <= 0; k++) { if (k) { v = (v + 7) % 24; m = m * 1.3 + 100; } s.forEach((x, i) => { S[GEO.ROT[v][i]] = x; }); mem(e.input(), NS).set(S); e.twin(tw ? 1 : 0); n = e.run(m, k); }          // (nothing found, that is rare: once more from another side, with twice the limit)
      if (n <= 0) return { error: 'phase ' + -n }; const t1 = now(), home = GEO.RMV[GEO.RIV[v]];
      const L = [], eq = tw ? C3._.twins(TWIN) : null, nv = eq ? Math.max(1, (q.vary || 200) / n | 0) : 0; for (let i = 0; i < n; i++) { const r = mem(e.result(i), 400), x = C3.parse(small(r.subarray(3, 3 + NS))); L.push({ s: x, g: r[0], i: i }); for (let k = 1; k < nv; k++) L.push({ s: Object.assign(C3._.mul(eq[(i * 131 + k * 37) % eq.length], x), { o: x.o }), g: r[0], i: i }); }          // (three colours: the same cube with other names for the middle edges)
      const b = C3.best(L, { slices: false, ms: Math.max(ms * 0.2, ms - (t1 - t)) }); if (!b) return { error: '3x3x3' };
      const r = mem(e.result(L[b.i].i), 400), back = GEO.RMV[GEO.RIV[r[1]]]; let mv = Array.from(r.subarray(3 + NS, 3 + NS + r[2])); for (const [bb, tt] of b.moves) mv.push(back[(bb / 3 | 0) * 15 + (bb % 3) * 6 + tt - 1]); mv = mv.map((m) => home[m]);
      let out = dress(mv.map((m) => [m / 3 | 0, m % 3 + 1]), 5, q && q.fixed ? upright(s, mv) : null); if (out.length > 1 && out.length <= 45) { const w = near(s, out.length, tw ? TWIN : null); if (w) out = w.map((m) => [m / 3 | 0, m % 3 + 1]); } return { plan: steps(out), turns: out.length, ms: now() - t, info: { n: n, g: r[0], len: b.len, ms1: t1 - t, tries: k } };
    }
    return { ms: now() - t0, wasm: k.wasm, e: e, solve: solve, more: () => !!e.more() };
  }
  root.RB5 = { create: create, parse: parse, dress: dress, steps: steps, net: net };
})(typeof window !== 'undefined' ? window : globalThis);
