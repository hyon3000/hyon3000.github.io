// Cube - the 3x3x3 solver of all pages (global RBC3): short solutions, counted in turns of single layers (any angle = 1; with opts.slices a turn of a middle layer is 1 as well).  Runs in a page, in a worker, in node.
//   RBC3.init({slices, centres}) builds the tables of one metric (once; solve and best do it when needed) -> ms;   centres: those for the orientation of the centres too
//   RBC3.parse(str54)          facelets (faces U R F D L B, the letters of the centres anywhere) -> state, or null when it is no state of the cube
//   RBC3.solve(state, opts)    -> {moves: [[b, t], ...], len, ms} or null;   opts: {slices: false, ms: 400 (time budget), max: only answers shorter than this,
//                              home: true = the centres have to come home too (or the list of the rotations, 9 numbers each, in which the cube may end), same: a number per face U R F D L B = faces with
//                              equal numbers have the same colour (any state that looks solved will do), hidden: [states] = the same for any puzzle: the group of the elements that cannot be seen,
//                              centres: [6 masks] = the turn of the centre pieces counts, see below}
//   RBC3.best(list, opts)      list = [{s: state | str54, g: turns already spent, tw: turns of the centres}, ...] -> {i, moves, len, ms}: the smallest g + len over all starts
//   RBC3.more(ms)              after a call with opts.more: true: that search goes on for ms -> a better answer, null = none in this time, false = nothing more to find (or another search has begun);  more(0) forgets it
//   RBC3.pose(cells, rots)     pieces with their home cells and the rotations they have made -> {s, tw} for the list;   optsOf(P), steps(moves): for the puzzles of game.html
//   b = band of the engine's 3x3x3 (axis * 3 + k: axis 0 x, 1 y, 2 z; k 0 = the positive side, 1 = the middle, 2 = the negative side), t = 1, 2, 3 engine steps of d = +1.
//   Centres that show how they are turned: tw = [6 numbers] in the order U R F D L B of the centre PIECES: the rotation of the piece = C * (tw quarter turns about its axis, positive about the positive axis x, y, z), C = the
//   rotation that takes the centres from their homes to where they stand.  centres[f]: bit k = k quarter turns may be left at the end (1: upright, 5: upright or half turned, 15: it cannot be seen).
// How it works.  Two phases (Kociemba, Thistlethwaite): H = <U, D, R2, L2, F2, B2>.  A solution is q h p with h in H and q, p any turns: p X q is in H <=> the coset H p, moved by the state X, is the coset H q^-1.  So a
// pair (q, p) is found by running over the cosets H p near H (small lists) and looking up whether X moves them near H again: the run of H turns may sit anywhere in the solution, not only at its end.  That gives as many
// solutions with a short first phase as an ordinary search finds with a first phase two turns longer.  Done for the three axes, by increasing |q| + |p|; h comes from a search with exact tables for corners and edges.
// The turns of the centres are six sums mod 4 along a word (a turn of a middle layer counts for both outer layers, the other way): h' = p^-1 X q needs even sums on the four side faces, the rest is one more coordinate of h.
(function (root) {
  'use strict';
  const now = typeof performance !== 'undefined' ? () => performance.now() : Date.now;
  // ---------------------------------------------------------------- geometry: a facelet = [cell, normal]; corner facelets 3c + o (o = 0 the y normal, then clockwise), edge facelets 2e + o (o = 0 the y normal, in the middle layer the z normal)
  const CV = [], EV = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]], CF = [], EF = [];
  for (let c = 0; c < 8; c++) CV.push([c & 1 ? -1 : 1, c & 2 ? -1 : 1, c & 4 ? -1 : 1]);
  const nrm = (v, a) => { const n = [0, 0, 0]; n[a] = v[a]; return n; };
  CV.forEach((v) => { const p = v[0] * v[1] * v[2] > 0; [1, p ? 0 : 2, p ? 2 : 0].forEach((a) => CF.push([v, nrm(v, a)])); });
  EV.forEach((v) => { const a = v[1] ? 1 : 2, b = v[1] ? (v[0] ? 0 : 2) : 0; EF.push([v, nrm(v, a)], [v, nrm(v, b)]); });
  const fk = (f) => f[0].join() + '|' + f[1].join(), CI = new Map(CF.map((f, i) => [fk(f), i])), EI = new Map(EF.map((f, i) => [fk(f), i]));
  const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2] + 0, M[3] * v[0] + M[4] * v[1] + M[5] * v[2] + 0, M[6] * v[0] + M[7] * v[1] + M[8] * v[2] + 0];
  const mm = (A, B) => { const R = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j] + 0); return R; };
  const det = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
  const tr = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
  const mats = [];          // the 48 symmetries of the cube, the identity first
  [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].forEach((p) => { for (let s = 0; s < 8; s++) { const M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < 3; i++) M[i * 3 + p[i]] = s >> i & 1 ? -1 : 1; mats.push(M); } });
  const ROTS = mats.filter((M) => det(M) > 0), RI = new Map(ROTS.map((M, i) => [M.join(), i])), RMUL = ROTS.map((A) => Uint8Array.from(ROTS.map((B) => RI.get(mm(A, B).join())))), RINV = ROTS.map((A) => RI.get(tr(A).join()));          // the 24 rotations
  function rotM(ax, t) { const c = [1, 0, -1, 0][t & 3], s = [0, 1, 0, -1][t & 3], a = (ax + 1) % 3, b = (ax + 2) % 3, M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; M[ax * 4] = 1; M[a * 4] = c; M[a * 3 + b] = -s; M[b * 3 + a] = s; M[b * 4] = c; return M; }          // t quarter turns about the axis, counterclockwise seen from its positive end (engine d = +1)
  function sym(M) { const c = CF.map((f) => CI.get(fk([mv(M, f[0]), mv(M, f[1])]))), e = EF.map((f) => EI.get(fk([mv(M, f[0]), mv(M, f[1])]))), S = { M: M, c: c, e: e, ic: [], ie: [] }; c.forEach((x, i) => { S.ic[x] = i; }); e.forEach((x, i) => { S.ie[x] = i; }); return S; }
  // ---------------------------------------------------------------- elements of the cube group {cp, co, ep, eo}: the piece at a place and its twist; the product a b = first a, then b
  const ident = () => ({ cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
  function fromF(c, e) { const g = ident(); for (let i = 0; i < 8; i++) { g.cp[i] = c[3 * i] / 3 | 0; g.co[i] = (3 - c[3 * i] % 3) % 3; } for (let i = 0; i < 12; i++) { g.ep[i] = e[2 * i] >> 1; g.eo[i] = e[2 * i] & 1; } return g; }
  const mul = (a, b) => ({ cp: b.cp.map((x) => a.cp[x]), co: b.cp.map((x, i) => (a.co[x] + b.co[i]) % 3), ep: b.ep.map((x) => a.ep[x]), eo: b.ep.map((x, i) => a.eo[x] ^ b.eo[i]) });
  const inv = (a) => { const r = ident(); a.cp.forEach((x, i) => { r.cp[x] = i; r.co[x] = (3 - a.co[i]) % 3; }); a.ep.forEach((x, i) => { r.ep[x] = i; r.eo[x] = a.eo[i]; }); return r; };
  const cfl = (g, S, i) => { const f = S.c[3 * i], q = f / 3 | 0; return S.ic[3 * g.cp[q] + (f % 3 + 3 - g.co[q]) % 3]; }, efl = (g, S, i) => { const f = S.e[2 * i], q = f >> 1; return S.ie[2 * g.ep[q] + ((f & 1) ^ g.eo[q])]; };
  function conj(g, S) { const r = ident(); for (let i = 0; i < 8; i++) { const x = cfl(g, S, i); r.cp[i] = x / 3 | 0; r.co[i] = (3 - x % 3) % 3; } for (let i = 0; i < 12; i++) { const x = efl(g, S, i); r.ep[i] = x >> 1; r.eo[i] = x & 1; } return r; }          // S^-1 g S: the state seen through a symmetry
  function looks(g, S, h) { for (let i = 0; i < 8; i++) if (cfl(g, S, i) !== 3 * h.cp[i] + (3 - h.co[i]) % 3) return false; for (let i = 0; i < 12; i++) if (efl(g, S, i) !== 2 * h.ep[i] + h.eo[i]) return false; return true; }          // S^-1 g S = h ?
  function turn(ax, k, t) {          // the centres stay: the middle layer = both outer layers the other way
    if (k === 1) return mul(turn(ax, 0, 4 - t), turn(ax, 2, 4 - t));
    const m = sym(rotM(ax, t)), s = k ? -1 : 1; return fromF(CF.map((f, i) => (f[0][ax] === s ? m.ic[i] : i)), EF.map((f, i) => (f[0][ax] === s ? m.ie[i] : i)));
  }
  const GEN = []; for (let ax = 0; ax < 3; ax++) for (let k = 0; k < 3; k++) for (let t = 1; t < 4; t++) GEN.push({ ax: ax, k: k, t: t, g: turn(ax, k, t), r: k === 1 ? RI.get(rotM(ax, t).join()) : 0 });          // generator number (ax * 3 + k) * 3 + t - 1; r: the rotation it gives the centres (0 = none)
  // the turns of the centres: six sums mod 4 in the hex digits x+ x- y+ y- z+ z- (from below); TWF: digit of the face U R F D L B
  const N3 = 0x333333, TWG = GEN.map((q) => (q.k === 1 ? 0x11 * (4 - q.t) : q.k ? q.t << 4 : q.t) << 8 * q.ax), tneg = (v) => 0x444444 - v & N3, TWF = [2, 0, 4, 3, 1, 5];
  const zOf = (v) => v >> 8 & 3 | v >> 10 & 12 | v << 3 & 16 | v & 32 | v >> 11 & 64 | v >> 14 & 128;          // inside H: y+, y- (0-3), half turns of x+ x- z+ z-
  const ALLR = (1 << 24) - 1;          // every rotation
  const twSeen = (v, M) => { let r = 0; for (let j = 0; j < 3; j++) { const a = M[j] ? 0 : M[3 + j] ? 1 : 2; r |= (v >> 8 * a & 0xFF) << 8 * j; } return r; };          // M^-1 v M for a cyclic change of the axes
  const RID = 0, ginv = (m) => m - m % 3 + 2 - m % 3;
  const genMap = (S) => GEN.map((q) => { const e = [0, 0, 0]; e[q.ax] = 1; const v = mv(S.M, e), a = v[0] ? 0 : v[1] ? 1 : 2; return (a * 3 + (v[a] > 0 ? q.k : 2 - q.k)) * 3 + (v[a] * det(S.M) > 0 ? q.t : 4 - q.t) - 1; });          // the generator S m S^-1
  const HS = mats.filter((M) => M[4]).map(sym), NS = 16;          // the 16 symmetries of H (they keep the y axis)
  const AXS = [0, 1, 2].map((i) => { let M = mats[0]; for (let j = 0; j < i; j++) M = mm([0, 0, 1, 1, 0, 0, 0, 1, 0], M); return sym(M); }), AXG = AXS.map(genMap);          // the three axes
  // ---------------------------------------------------------------- coordinates of a coset H g: the twist of the corners (3^7), the flip of the edges (2^11), the places of the four middle-layer edges (495)
  const SLM = [], SLI = new Int16Array(4096).fill(-1); for (let m = 0; m < 4096; m++) { let n = 0; for (let i = 0; i < 12; i++) n += m >> i & 1; if (n === 4) { SLI[m] = SLM.length; SLM.push(m); } }
  const S0 = SLI[0xF00], FW = new Uint16Array(2048), P3 = [1, 3, 9, 27, 81, 243, 729, 0], TS = new Uint8Array(2187);          // FW: the flip with the 12th bit; TS: the twist of the 8th corner
  for (let f = 0; f < 2048; f++) { let p = 0; for (let i = 0; i < 11; i++) p ^= f >> i & 1; FW[f] = f | p << 11; }
  for (let t = 0; t < 2187; t++) { let s = 0; for (let x = t; x; x = x / 3 | 0) s += x % 3; TS[t] = (15 - s) % 3; }
  // the coordinates of a X from those of a: one small table each (a move or a whole state)
  function mapT(X, T, o) {
    let h7 = 0, n = 1; const h = []; for (let i = 0; i < 8; i++) h[X.cp[i]] = [0, 1, 2].map((d) => (d + X.co[i]) % 3 * P3[i]);
    T[o] = 0; for (let j = 0; j < 7; j++) { T[o] += h[j][0]; } for (let j = 0; j < 7; j++) { for (let d = 1; d < 3; d++) for (let i = 0; i < n; i++) T[o + d * n + i] = T[o + i] + h[j][d] - h[j][0]; n *= 3; }
    h7 = h[7]; for (let t = 0; t < 2187; t++) T[o + t] += h7[TS[t]];
  }
  const LO = new Uint16Array(64), HI = new Uint16Array(64);
  function halves(X) { for (let x = 0; x < 64; x++) { let a = 0, b = 0; for (let i = 0; i < 12; i++) { const p = X.ep[i]; if (p < 6) { if (x >> p & 1) a |= 1 << i; } else if (x >> p - 6 & 1) b |= 1 << i; } LO[x] = a; HI[x] = b; } }
  function mapFS(X, F, fo, S, so) { halves(X); let e = 0; for (let i = 0; i < 11; i++) e |= X.eo[i] << i; for (let f = 0; f < 2048; f++) { const w = FW[f]; F[fo + f] = (LO[w & 63] | HI[w >> 6]) & 2047 ^ e; } for (let s = 0; s < 495; s++) { const w = SLM[s]; S[so + s] = SLI[LO[w & 63] | HI[w >> 6]]; } }
  const twistOf = (g) => { let r = 0; for (let i = 6; i >= 0; i--) r = r * 3 + g.co[i]; return r; }, flipOf = (g) => { let r = 0; for (let i = 10; i >= 0; i--) r = r * 2 + g.eo[i]; return r; }, sliceOf = (g) => { let m = 0; for (let i = 0; i < 12; i++) if (g.ep[i] >= 8) m |= 1 << i; return SLI[m]; };
  // ranks of permutations of 8 (two halves) and of 4
  const R1 = new Uint16Array(4096), R2 = new Uint8Array(4096), U1 = [], U2 = [];
  (function () {
    (function rec(a) { if (a.length === 4) { U2.push(a.slice()); return; } for (let i = 0; i < 4; i++) if (a.indexOf(i) < 0) rec(a.concat(i)); })([]);
    for (let m = 0; m < 256; m++) { const l = []; for (let i = 0; i < 8; i++) if (m >> i & 1) l.push(i); if (l.length === 4) U2.forEach((p, pi) => { const a = p.map((x) => l[x]), w = a[0] | a[1] << 3 | a[2] << 6 | a[3] << 9; R1[w] = U1.length; U1.push(a); R2[w] = pi; }); }
  })();
  const rank8 = (a) => R1[a[0] | a[1] << 3 | a[2] << 6 | a[3] << 9] * 24 + R2[a[4] | a[5] << 3 | a[6] << 6 | a[7] << 9], rank4 = (a) => R2[a[8] - 8 | (a[9] - 8) << 3 | (a[10] - 8) << 6 | (a[11] - 8) << 9];
  function unrank8(r) { const a = U1[r / 24 | 0].slice(), rest = []; for (let i = 0; i < 8; i++) if (a.indexOf(i) < 0) rest.push(i); U2[r % 24].forEach((x) => a.push(rest[x])); return a; }

  // ---------------------------------------------------------------- tables for both metrics: the flip + place coordinate (1,013,760) in 64,430 classes under the 16 symmetries of H
  const NFS = 495 << 11; let TC = null, CLS = null, REP = null, STAB = null, SSL = null, SXM = null, SPF = null, SINV = null, SMUL = null;
  const fsConj = (si, fs) => { const s = si * 495 + (fs >> 11); return SSL[s] << 11 | (SPF[si << 12 | FW[fs & 2047]] ^ SXM[s]) & 2047; };
  function base() {
    if (CLS) return;
    const id = new Map(HS.map((S, i) => [S.M.join(), i])); SINV = HS.map((S) => id.get(tr(S.M).join())); SMUL = new Uint8Array(256); HS.forEach((A, i) => HS.forEach((B, j) => { SMUL[i * 16 + j] = id.get(mm(A.M, B.M).join()); }));
    TC = new Uint16Array(NS * 2187); SPF = new Uint16Array(NS << 12); SSL = new Uint16Array(NS * 495); SXM = new Uint16Array(NS * 495);
    HS.forEach((S, si) => {
      const sg = det(S.M) < 0 ? 2 : 1, o = si * 2187; let n = 1;
      const h = []; for (let i = 0; i < 8; i++) h[S.c[3 * i] / 3 | 0] = P3[i];
      for (let j = 0; j < 7; j++) { for (let d = 1; d < 3; d++) for (let i = 0; i < n; i++) TC[o + d * n + i] = TC[o + i] + d * sg % 3 * h[j]; n *= 3; }
      for (let t = 0; t < 2187; t++) TC[o + t] += TS[t] * sg % 3 * h[7];
      for (let f = 0; f < 4096; f++) { let r = 0; for (let i = 11; i >= 0; i--) r = r * 2 + (f >> (S.e[2 * i] >> 1) & 1); SPF[si << 12 | f] = r; }
      const sw = S.M[2] !== 0 || S.M[6] !== 0;          // x and z change places: so do the reference facelets of the middle layer
      for (let s = 0; s < 495; s++) { const m = SPF[si << 12 | SLM[s]]; SSL[si * 495 + s] = SLI[m]; SXM[si * 495 + s] = sw ? 0xF00 ^ m : 0; }
    });
    const C = new Uint32Array(NFS), R = []; STAB = new Map();
    for (let fs = 0; fs < NFS; fs++) {
      if (C[fs]) continue; const c = R.length; let st = null; R.push(fs);
      for (let si = NS - 1; si >= 0; si--) { const r = fsConj(si, fs); if (r === fs && si) (st = st || []).push(si); C[r] = c << 8 | SINV[si] << 4 | 15; }          // entry: class, symmetry that brings the coordinate to the first one of its class, (distance)
      if (st) STAB.set(c, st);
    }
    REP = Uint32Array.from(R); CLS = C;
  }

  // ---------------------------------------------------------------- the tables of one metric
  // late: splits |p| + |q| that cost much for what they find are searched this many levels later (measured)
  // HT: distance to H of the cosets up to DH turns (hash table over class and twist), BM: one bit per (class, twist): distance <= DH + 1; FA, FB: small sieves in front of the two (hashed bits, they stay in the cache);  LS: the cosets themselves up to KL turns, grouped by flip + places
  const Qs = [null, null], CFG = [{ DH: 6, HB: 18, FA: 21, FB: 23, KL: 6, late: { '2+5': 1, '3+4': 2, '2+6': 1, '3+5': 2, '4+4': 2, '3+6': 1, '4+5': 1, '5+5': 1 } }, { DH: 6, HB: 20, FA: 22, FB: 24, KL: 5, late: { '3+4': 2, '3+5': 1, '4+4': 2, '4+5': 1 } }];
  function tables(slices, centres) {
    const qi = slices ? 1 : 0; if (Qs[qi]) { if (centres) centreTables(Qs[qi]); return Qs[qi]; }
    const t0 = now(), cf = CFG[qi]; base();
    const gens = []; for (let m = 0; m < 27; m++) if (slices || GEN[m].k !== 1) gens.push(m);
    const M = gens.length, NC = REP.length, Q = { slices: slices, M: M, gens: gens, D: cf.DH + 1, KL: cf.KL, late: cf.late, t: {} }, T0 = new Uint16Array(2187), FM = new Uint16Array(M << 11), SM = new Uint16Array(M * 495), TM = Q.TM = new Uint16Array(2187 * M);
    gens.forEach((m, i) => { mapT(GEN[m].g, T0, 0); for (let t = 0; t < 2187; t++) TM[t * M + i] = T0[t]; mapFS(GEN[m].g, FM, i << 11, SM, i * 495); });
    const CM = Q.CM = new Uint32Array(NC * M); for (let c = 0, p = 0; c < NC; c++) { const s = REP[c] >> 11, f = REP[c] & 2047; for (let i = 0; i < M; i++) CM[p++] = CLS[SM[i * 495 + s] << 11 | FM[i << 11 | f]]; }
    const C0 = Q.C0 = CLS[S0 << 11] >>> 8, fd = new Uint8Array(NC).fill(15); let cur = [C0]; fd[C0] = 0;
    for (let d = 1; cur.length; d++) { const nx = []; for (const c of cur) for (let i = c * M, e = i + M; i < e; i++) { const c2 = CM[i] >>> 8; if (fd[c2] === 15) { fd[c2] = d; nx.push(c2); } } cur = nx; }
    const INF = Q.INF = CLS.slice(); for (let i = 0; i < NFS; i++) INF[i] = INF[i] & ~15 | fd[INF[i] >>> 8]; for (let i = 0; i < CM.length; i++) CM[i] = CM[i] & ~15 | fd[CM[i] >>> 8];
    Q.t.cls = now() - t0;
    const HB = Q.HB = 32 - cf.HB, HM = Q.HM = (1 << cf.HB) - 1, HT = Q.HT = new Uint32Array(1 << cf.HB);
    const put = (k, d) => { let h = Math.imul(k, 0x9E3779B1) >>> HB; for (;;) { const e = HT[h]; if (!e) break; if (e >>> 4 === k) return false; h = h + 1 & HM; } HT[h] = (k * 16 + d + 1) >>> 0; return true; };
    let lv = Uint32Array.of(C0 * 2187), n = 1; put(lv[0], 0); const levels = [lv], BM = Q.BM = new Uint32Array(Math.ceil(NC * 2187 / 32) + 1);
    for (let d = 1; d <= cf.DH; d++) {
      const nx = new Uint32Array(Math.min(n * M, 4e6)); let nn = 0;
      for (let i = 0; i < n; i++) {
        const k = lv[i], c = k / 2187 | 0, t = (k - c * 2187) * M, cb = c * M;
        for (let m = 0; m < M; m++) { const q = CM[cb + m], c2 = q >>> 8, t2 = TC[(q >> 4 & 15) * 2187 + TM[t + m]], k2 = c2 * 2187 + t2; if (!put(k2, d)) continue; nx[nn++] = k2; const st = STAB.get(c2); if (st) for (const si of st) put(c2 * 2187 + TC[si * 2187 + t2], d); }
      }
      lv = nx.slice(0, nn); n = nn; levels.push(lv);
    }
    for (let h = 0; h <= HM; h++) { const e = HT[h]; if (e) { const k = e >>> 4; BM[k >>> 5] |= 1 << (k & 31); } }
    for (let i = 0; i < n; i++) {          // the last level only as bits
      const k = lv[i], c = k / 2187 | 0, t = (k - c * 2187) * M, cb = c * M;
      for (let m = 0; m < M; m++) { const q = CM[cb + m], c2 = q >>> 8, t2 = TC[(q >> 4 & 15) * 2187 + TM[t + m]], k2 = c2 * 2187 + t2; BM[k2 >>> 5] |= 1 << (k2 & 31); }
    }
    STAB.forEach((st, c) => { const b = c * 2187; for (let t = 0; t < 2187; t++) if (BM[b + t >>> 5] >>> (b + t & 31) & 1) for (const si of st) { const k = b + TC[si * 2187 + t]; BM[k >>> 5] |= 1 << (k & 31); } });
    const FA = Q.FA = new Uint32Array(1 << cf.FA - 5), FB = Q.FB = new Uint32Array(1 << cf.FB - 5), fa = Q.fa = 32 - cf.FA, fb = Q.fb = 32 - cf.FB;
    for (let h = 0; h <= HM; h++) { const e = HT[h]; if (e) { const x = Math.imul(e >>> 4, 0x9E3779B1) >>> fa; FA[x >>> 5] |= 1 << (x & 31); } }
    for (let i = 0; i < BM.length; i++) for (let w = BM[i]; w; w &= w - 1) { const x = Math.imul(i * 32 + 31 - Math.clz32(w & -w), 0x9E3779B1) >>> fb; FB[x >>> 5] |= 1 << (x & 31); }
    Q.t.bfs = now() - t0;
    Q.LS = []; const cnt = new Uint32Array(NFS);
    for (let d = 0; d <= cf.KL; d++) {
      const L = levels[d], A = new Uint32Array(L.length * NS), B = new Uint16Array(L.length * NS); let n = 0, ng = 0;
      for (let i = 0; i < L.length; i++) {
        const k = L[i], c = k / 2187 | 0, t = k - c * 2187, st = STAB.has(c), n0 = n;
        for (let si = 0; si < NS; si++) { const f2 = fsConj(si, REP[c]), t2 = TC[si * 2187 + t]; if (st) { let dup = false; for (let j = n0; j < n; j++) if (A[j] === f2 && B[j] === t2) dup = true; if (dup) continue; } A[n] = f2; B[n++] = t2; if (cnt[f2]++ === 0) ng++; }
      }
      const gF = new Uint32Array(ng), gS = new Uint32Array(ng + 1), T = new Uint16Array(n); let g = 0, s = 0;
      for (let fs = 0; fs < NFS; fs++) { const c = cnt[fs]; if (c) { gF[g] = fs; gS[g++] = s; cnt[fs] = s; s += c; } } gS[g] = s;
      for (let i = 0; i < n; i++) T[cnt[A[i]]++] = B[i];
      for (let i = 0; i < n; i++) cnt[A[i]] = 0;
      Q.LS.push({ gF: gF, gS: gS, T: T });
    }
    Q.t.lists = now() - t0;
    // phase 2 (inside H): places of the corners x of the middle-layer edges, places of the outer edges x of the middle-layer edges
    const isH = Q.isH = gens.map((m) => { const g = GEN[m].g; return twistOf(g) === 0 && flipOf(g) === 0 && sliceOf(g) === S0; }), hi = Q.hi = []; isH.forEach((x, i) => { if (x) hi.push(i); });
    const P = Q.P = hi.length, CPM = Q.CPM = new Uint16Array(40320 * P), EPM = Q.EPM = new Uint16Array(40320 * P), SPM = Q.SPM = new Uint8Array(24 * P), hg = hi.map((i) => GEN[gens[i]].g), b = new Array(8);
    for (let r = 0; r < 40320; r++) { const a = unrank8(r); for (let i = 0; i < P; i++) { const g = hg[i]; for (let j = 0; j < 8; j++) b[j] = a[g.cp[j]]; CPM[r * P + i] = rank8(b); for (let j = 0; j < 8; j++) b[j] = a[g.ep[j]]; EPM[r * P + i] = rank8(b); } }
    for (let r = 0; r < 24; r++) { const a = [0, 1, 2, 3, 4, 5, 6, 7].concat(U2[r].map((x) => x + 8)); for (let i = 0; i < P; i++) SPM[r * P + i] = rank4(hg[i].ep.map((x) => a[x])); }
    const bfs = (MV) => {
      const N = 40320 * 24, D = new Uint8Array(N).fill(99), q = new Uint32Array(N); let h = 0, t = 1; D[0] = 0;
      while (h < t) { const x = q[h++], c = x / 24 | 0, s = (x - c * 24) * P, d = D[x] + 1, cb = c * P; for (let i = 0; i < P; i++) { const y = MV[cb + i] * 24 + SPM[s + i]; if (D[y] === 99) { D[y] = d; q[t++] = y; } } }
      return D;
    };
    Q.DC = bfs(CPM); Q.DE = bfs(EPM); Q.DCm = new Uint8Array(40320); for (let c = 0; c < 40320; c++) { let v = 99; for (let s = 0; s < 24; s++) v = Math.min(v, Q.DC[c * 24 + s]); Q.DCm[c] = v; }
    // which generator may follow which (index M: at the start): the two outer layers of an axis in one order only, and no pair that is one turn of the middle layer
    const G = gens.map((m) => GEN[m]), follow = (p, m) => p === M || G[p].ax !== G[m].ax || (G[p].k === 0 && G[m].k === 2 && !(slices && G[p].t === G[m].t));
    Q.AL = new Int32Array(M + 1); Q.EN = new Int32Array(M + 1); Q.N2 = [];          // AL: bits of the generators that may follow; EN: of those that may be the last one before H (no turn of H can be moved past it)
    for (let p = 0; p <= M; p++) for (let m = 0; m < M; m++) if (follow(p, m)) { Q.AL[p] |= 1 << m; if (!isH[m] && (p === M || G[p].ax !== G[m].ax || !isH[p])) Q.EN[p] |= 1 << m; }
    for (let p = 0; p <= P; p++) Q.N2.push(Uint8Array.from(hi.map((m, i) => i).filter((i) => follow(p === P ? M : hi[p], hi[i]))));
    Q.AC = new Int32Array(NS * (M + 1)); Q.EC = new Int32Array(NS * (M + 1));          // AL and EN in the frames of the symmetries
    Q.MS = new Uint8Array(NS * M); HS.forEach((S, si) => { const g = genMap(S); gens.forEach((m, i) => { const x = Q.MS[si * M + i] = gens.indexOf(g[m]); for (let p = 0; p <= M; p++) { if (Q.AL[p] >>> x & 1) Q.AC[si * (M + 1) + p] |= 1 << i; if (Q.EN[p] >>> x & 1) Q.EC[si * (M + 1) + p] |= 1 << i; } }); });          // the generator m of the frame of a symmetry in the plain frame
    Q.gc = new Uint8Array(M * 8); Q.ge = new Uint8Array(M * 12); gens.forEach((m, i) => { Q.gc.set(GEN[m].g.cp, i * 8); Q.ge.set(GEN[m].g.ep, i * 12); });
    Q.gt = Int32Array.from(gens.map((m) => TWG[m])); if (centres) centreTables(Q);
    Q.S = searcher(Q); Q.ms = now() - t0; return (Qs[qi] = Q);
  }
  // the turns of the centres inside H (z = zOf, 256 values): ZM = after a turn of H, DZ = the turns that places of the corners x z take at least (searched until half of the 5,160,960 states are known, the others: one more)
  function centreTables(Q) {
    if (Q.DZ) return; const P = Q.P, CPM = Q.CPM, N = 40320 * 256, ZM = new Uint8Array(256 * P), D = new Uint8Array(N).fill(99), q = new Uint32Array(N >> 1), gt = Q.hi.map((i) => Q.gt[i]);
    for (let z = 0; z < 256; z++) { const v = (z & 3) << 8 | (z & 12) << 10 | (z & 16) >> 3 | z & 32 | (z & 64) << 11 | (z & 128) << 14; for (let i = 0; i < P; i++) ZM[z * P + i] = zOf(v + gt[i] & N3); }
    let h = 0, t = 1, d = 0; D[0] = 0;
    for (; t < N / 4 && h < t; d++) for (const e = t; h < e;) { const x = q[h++], cb = (x >>> 8) * P, zb = (x & 255) * P; for (let i = 0; i < P; i++) { const y = CPM[cb + i] << 8 | ZM[zb + i]; if (D[y] === 99) { D[y] = d + 1; q[t++] = y; } } }
    for (let i = 0; i < N; i++) if (D[i] === 99) D[i] = d + 1;
    Q.ZM = ZM; Q.DZ = D;
  }

  // ---------------------------------------------------------------- the search
  const MAXW = 4096, MAXL = 24;          // words per side of one pair, turns of a word
  function searcher(Q) {
    const M = Q.M, D = Q.D, CM = Q.CM, TM = Q.TM, INF = Q.INF, HT = Q.HT, HB = Q.HB, HM = Q.HM, BM = Q.BM, AC = Q.AC, EC = Q.EC, FA = Q.FA, FB = Q.FB, fa = Q.fa, fb = Q.fb, MS = Q.MS, gc = Q.gc, ge = Q.ge, C0 = Q.C0, LS = Q.LS, KL = Q.KL;
    const stat = { dp: 0, probes: 0, pairs: 0, words: 0, combos: 0, p2: 0, nodes: 0, lev: [], sol: [] };
    const side = () => ({ n: 0, len: 0, mv: new Uint8Array(MAXW * MAXL), cp: new Uint8Array(MAXW * 8), ep: new Uint8Array(MAXW * 12), tw: new Int32Array(MAXW) }), WA = side(), WB = side();
    const seq = new Uint8Array(MAXL), PC = new Uint8Array((MAXL + 1) * 8), PE = new Uint8Array((MAXL + 1) * 12), PT = new Int32Array(MAXL + 1), gt = Q.gt; let vd = 0, out = null; for (let i = 0; i < 8; i++) PC[i] = i; for (let i = 0; i < 12; i++) PE[i] = i;
    // all words of exactly n turns that bring the coset to H and end with a turn that is not in H; the walk runs in the frames of the class representatives (one line of CM per node), MS translates the turns back
    function words(W, fs, t, n) { const q = INF[fs], si = q >> 4 & 15; out = W; W.n = 0; W.len = n; vd = 0; if (n) dfs(q >>> 8, TC[si * 2187 + t], si, 0, n - 1, M); else emit(0); return W.n; }
    function dfs(c, t, sy, i, r, prev) {
      const cb = c * M, tb = t * M, sb = sy * M;
      for (let w = (r ? AC : EC)[sy * (M + 1) + prev]; w; w &= w - 1) {
        const m = 31 - Math.clz32(w & -w), q = CM[cb + m]; if ((q & 15) > r) continue;
        const s2 = q >> 4 & 15, c2 = q >>> 8, t2 = TC[s2 * 2187 + TM[tb + m]];
        if (r <= D) {
          if (r === 0) { if (c2 !== C0 || t2 !== 0) continue; seq[i] = MS[sb + m]; if (vd > i) vd = i; emit(i + 1); continue; }
          const k = c2 * 2187 + t2, h = Math.imul(k, 0x9E3779B1); stat.dp++;
          if (r === D) { const x = h >>> fb; if (!(FB[x >>> 5] >>> (x & 31) & 1) || !(BM[k >>> 5] >>> (k & 31) & 1)) continue; }
          else { const x = h >>> fa; if (!(FA[x >>> 5] >>> (x & 31) & 1) || near(k, h >>> HB) > r) continue; }
        }
        const g = seq[i] = MS[sb + m]; if (vd > i) vd = i; dfs(c2, t2, SMUL[sy * 16 + s2], i + 1, r - 1, g);
      }
    }
    function near(k, h) { for (;;) { const e = HT[h]; if (!e) return 99; if (e >>> 4 === k) return (e & 15) - 1; h = h + 1 & HM; } }          // the distance from the hash table
    function emit(n) {          // keeps the word with what it does to the places of the pieces (the products of its beginnings are kept from word to word)
      if (out.n >= MAXW) return;
      for (; vd < n; vd++) { const g = seq[vd], a = vd * 8, b = vd * 12, x = g * 8, y = g * 12; for (let i = 0; i < 8; i++) PC[a + 8 + i] = PC[a + gc[x + i]]; for (let i = 0; i < 12; i++) PE[b + 12 + i] = PE[b + ge[y + i]]; PT[vd + 1] = PT[vd] + gt[g] & N3; }
      const w = out.n++, a = n * 8, b = n * 12, x = w * 8, y = w * 12, z = w * MAXL; for (let i = 0; i < 8; i++) out.cp[x + i] = PC[a + i]; for (let i = 0; i < 12; i++) out.ep[y + i] = PE[b + i]; for (let i = 0; i < n; i++) out.mv[z + i] = seq[i]; out.tw[w] = PT[n];
    }
    // phase 2: exactly n turns of H from (corners c, outer edges e, middle-layer edges s, turns of the centres z when they count: cen); leaf() says whether the word will do
    const DC = Q.DC, DE = Q.DE, DCm = Q.DCm, CPM = Q.CPM, EPM = Q.EPM, SPM = Q.SPM, P = Q.P, N2 = Q.N2, sq2 = new Uint8Array(MAXL); let cen = false, DZ = null, ZM = null, NL = 0;          // NL: longer runs in H are not searched (one of them would take longer than all others together)
    function ph2(c, e, s, z, i, left, prev) {
      if (left === 0) return c === 0 && e === 0 && s === 0 && z === 0 && leaf(i);
      const l = N2[prev], r = left - 1, cb = c * P, eb = e * P, sb = s * P; stat.nodes++;
      for (let x = 0; x < l.length; x++) { const m = l[x], s2 = SPM[sb + m], c2 = CPM[cb + m]; if (DC[c2 * 24 + s2] > r) continue; const e2 = EPM[eb + m]; if (DE[e2 * 24 + s2] > r) continue; let z2 = 0; if (cen) { z2 = ZM[z * P + m]; if (DZ[c2 << 8 | z2] > r) continue; } sq2[i] = m; if (ph2(c2, e2, s2, z2, i + 1, r, m)) return true; }
      return false;
    }
    let best = 0, sol = null, end = 0, over = false, tick = 0, pool = null, cur = null;          // cur: {i: start, ax, inv, X, ...} what is searched now
    const Ac = new Uint8Array(8), Ae = new Uint8Array(12), Yc = new Uint8Array(8), Ye = new Uint8Array(12), ri = new Uint8Array(12);
    const wordOf = (W, w) => Array.from(W.mv.subarray(w * MAXL, w * MAXL + W.len));
    // a finished word of sq2[0 .. n) between q and p.  When only some end rotations are good (fin), fit() gives the turns it takes with the right rotation; then the search goes on for others (true = nothing better can come)
    let lf = null, fin = ALLR, gs = null;
    function leaf(n) {
      const h = Array.from(sq2.subarray(0, n)), tot = lf.spent + n; if (fin === ALLR) { best = tot; sol = { v: lf.v, q: lf.q, h: h, p: lf.p }; return true; }
      const w = whole(Q, lf.v, lf.q, h, lf.p), st = gs[lf.v.i], c = st.g + fit(w, st.X.o || 0, fin, null); if (c < best) { best = c; sol = { v: lf.v, q: lf.q, h: h, p: lf.p }; } return best <= tot;
    }
    let atD = 0, atG = 0, atA = 0, atB = 0;          // where the time was over: list, coset, words of the two sides; the next step goes on there
    // all products r^-1 X q of the words of the two sides (they are in H): how far is each from solved?
    function combine(v, spent) {
      const X = v.X, na = WA.n, nb = WB.n, bc = WB.cp, be = WB.ep, a0 = atA; let b = atB, nn = stat.nodes; atA = atB = 0; stat.pairs++;
      for (let a = a0; a < na; a++, b = 0) {
        for (let i = 0; i < 8; i++) ri[WA.cp[a * 8 + i]] = i; for (let i = 0; i < 8; i++) Ac[i] = ri[X.cp[i]]; let eok = false; const ta = v.tw + tneg(WA.tw[a]) & N3;
        for (; b < nb; b++) {
          const L = best - 1 - spent; if (L < 0) return; if (((++stat.combos & 4095) === 0 || stat.nodes - nn > 20000) && (nn = stat.nodes, now() > end)) { over = true; atA = a; atB = b; return; }
          let z = 0; if (cen) { z = ta + WB.tw[b] & N3; if (z & 0x110011) continue; z = zOf(z); }          // (the four side faces: even)
          const o = b * 8, c = R1[Ac[bc[o]] | Ac[bc[o + 1]] << 3 | Ac[bc[o + 2]] << 6 | Ac[bc[o + 3]] << 9] * 24 + R2[Ac[bc[o + 4]] | Ac[bc[o + 5]] << 3 | Ac[bc[o + 6]] << 6 | Ac[bc[o + 7]] << 9]; if (DCm[c] > L) continue;
          if (!eok) { eok = true; for (let i = 0; i < 12; i++) ri[WA.ep[a * 12 + i]] = i; for (let i = 0; i < 12; i++) Ae[i] = ri[X.ep[i]]; }
          const u = b * 12, s = R2[Ae[be[u + 8]] - 8 | Ae[be[u + 9]] - 8 << 3 | Ae[be[u + 10]] - 8 << 6 | Ae[be[u + 11]] - 8 << 9], dc = DC[c * 24 + s]; if (dc > L) continue;
          const e = R1[Ae[be[u]] | Ae[be[u + 1]] << 3 | Ae[be[u + 2]] << 6 | Ae[be[u + 3]] << 9] * 24 + R2[Ae[be[u + 4]] | Ae[be[u + 5]] << 3 | Ae[be[u + 6]] << 6 | Ae[be[u + 7]] << 9], de = DE[e * 24 + s]; if (de > L) continue;
          let lb = dc > de ? dc : de; if (cen) { const dz = DZ[c << 8 | z]; if (dz > L) continue; if (dz > lb) lb = dz; } stat.p2++;
          if (pool) { pool.push({ v: v, c: c, e: e, s: s, z: z, n: lb, spent: spent, q: wordOf(WB, b), p: wordOf(WA, a) }); continue; }
          lf = { v: v, q: wordOf(WB, b), p: wordOf(WA, a), spent: spent }; for (let n = lb; n < best - spent && n <= NL; n++) if (ph2(c, e, s, z, 0, n, P)) break;
        }
      }
    }
    // one split: |p| = k (the cosets of the lists), |q| = j
    function scan(v, k, j, spent) {
      const XT = v.T, XF = v.F, XS = v.S, K = v.K; let g = atG; const d0 = atD; atD = atG = 0;
      for (let d = d0; d <= k; d++, g = 0) {
        const L = LS[d], gF = L.gF, gS = L.gS, T = L.T, ng = gF.length;
        for (; g < ng; g++) {
          if ((++tick & 1023) === 0 && now() > end) { over = true; atD = d; atG = g; return; }
          const fs = gF[g], fs2 = XS[fs >> 11] << 11 | XF[fs & 2047], q = INF[fs2]; if ((q & 15) > j) continue;
          const kb = (q >>> 8) * 2187, sb = (q >> 4 & 15) * 2187;
          for (let y = gS[g], y1 = gS[g + 1]; y < y1; y++) {
            const t = T[y]; if (K && !first(K, fs, t)) continue;
            const t2 = XT[t], k2 = kb + TC[sb + t2], h = Math.imul(k2, 0x9E3779B1); stat.probes++;
            if (j < D) { const x = h >>> fa; if (!(FA[x >>> 5] >>> (x & 31) & 1) || near(k2, h >>> HB) > j) continue; }
            else if (j === D) { const x = h >>> fb; if (!(FB[x >>> 5] >>> (x & 31) & 1) || !(BM[k2 >>> 5] >>> (k2 & 31) & 1)) continue; }
            if (j > D) tick |= 1023;          // (a long walk: look at the clock after every one)
            if (!words(WB, fs2, t2, j)) continue; if (!words(WA, fs, t, k)) continue;
            combine(v, spent); if (over) { atD = d; atG = g; return; } if (best - 1 < spent) return;
          }
        }
      }
    }
    // the state seen along the three axes, and its inverse; a symmetric state gives the same view twice, and views that a symmetry of H leaves alone (v.K) need only one coset of every orbit
    function variants(X0, i) {
      const l = [], I = inv(X0);
      for (let iv = 0; iv < 2; iv++) for (let ax = 0; ax < 3; ax++) {
        const X = conj(iv ? I : X0, AXS[ax]), tw = cen ? twSeen(iv ? tneg(X0.tw) : X0.tw, AXS[ax].M) : 0; if (fin === ALLR && l.some((v) => v.tw === tw && looks(X, AXS[0], v.X))) continue;
        const v = { i: i, ax: ax, inv: iv, X: X, tw: tw, T: new Uint16Array(2187), F: new Uint16Array(2048), S: new Uint16Array(495), K: null }; mapT(X, v.T, 0); mapFS(X, v.F, 0, v.S, 0);
        if (!tw && fin === ALLR) for (let si = 0; si < NS; si++) if (HS[si].M !== mats[0] && looks(X, HS[si], X)) (v.K = v.K || []).push(si); l.push(v);
      }
      return l;
    }
    function first(K, fs, t) { for (const si of K) { const f2 = fsConj(si, fs); if (f2 < fs || (f2 === fs && TC[si * 2187 + t] < t)) return false; } return true; }
    // the splits [|p|, |q|] of level n, the most useful ones first
    const SP = []; function splits(n) { if (!SP[n]) { const l = []; for (const k of [1, 2, 0, 3, 4, 5, 6]) for (let d = Math.max(0, n - 2); d <= n; d++) if (k <= KL && 2 * k <= d && d + (Q.late[k + '+' + (d - k)] || 0) === n) l.push([k, d - k]); SP[n] = l; } return SP[n]; }
    // the starts [{X, g}] by increasing number of turns outside phase 2; as long as nothing is known the pairs are collected and finished by increasing total, so the first answer is already a short one
    // a generator: every step gives the best solution so far when its time is over (next(ms): the time of the next step, it goes on where the last one stopped), the last one when nothing better can be found
    function* run(starts, ms, max, ends, centres, top) {          // ends: bits of the rotations in which the cube may end
      const t0 = now(), gm = Math.min.apply(null, starts.map((s) => s.g)), vs = starts.map(() => null), d0 = Q.slices ? 7 : 8, nodes = (lev) => (pool.length > 3000 ? Infinity : 3e4 * Math.pow(3, lev - gm - d0));
      cen = centres; NL = cen ? 13 : 12; DZ = Q.DZ; ZM = Q.ZM; fin = ends; gs = starts; end = t0 + ms; best = max; sol = null; over = false; tick = 0; atD = atG = atA = atB = 0; pool = []; for (const k in stat) stat[k] = Array.isArray(stat[k]) ? [] : 0;
      for (let lev = gm; lev < best && !(lev > top); lev++) {
        const tl = now(), p0 = stat.probes, c0 = stat.combos, dp0 = stat.dp;
        for (let r = 0; r < 12; r++) for (let i = 0; i < starts.length; i++) {
          const g = starts[i].g, sp = lev >= g && splits(lev - g)[r]; if (!sp || g + sp[0] + sp[1] >= best) continue;
          const vv = vs[i] || (vs[i] = variants(starts[i].X, i));          // (57 kB a start)
          for (let x = 0; x < vv.length; x++) if (!(vv[x].inv && sp[0] === sp[1])) while (g + sp[0] + sp[1] < best) {
            scan(vv[x], sp[0], sp[1], g + sp[0] + sp[1]); if (!over) break; over = false; if (pool) drain(nodes(lev));
            end = sol || max < 99 ? now() + (yield sol) : now() + 50;          // (no answer yet: go on until there is one)
          }
        }
        if (pool) drain(nodes(lev));
        stat.lev.push([lev, now() - tl, stat.probes - p0, stat.combos - c0, best, stat.dp - dp0]);
      }
      if (pool && !sol) drain(Infinity); pool = null;
      return sol;
    }
    function drain(nd) {          // at most nd nodes
      const l = pool, n0 = stat.nodes; let N = 99; for (const c of l) N = Math.min(N, c.spent + c.n);
      for (; l.length && N < best; N++) for (const c of l) if (c.spent + c.n === N && c.n <= NL) {
        if (sol ? now() > end : stat.nodes - n0 > nd) { if (sol) pool = null; return; }
        lf = c; if (ph2(c.c, c.e, c.s, c.z, 0, c.n, P) && fin === ALLR) { pool = null; return; } c.n++; if (N >= best) break;
      }
      if (sol) pool = null;
    }
    return { run: run, stat: stat };
  }

  // ---------------------------------------------------------------- interface
  const isId = (X) => X.cp.every((x, i) => x === i && !X.co[i]) && X.ep.every((x, i) => x === i && !X.eo[i]);
  const FACEN = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] }, FR = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], FD = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];          // right / down on the faces U R F D L B
  const add = (a, b, c) => [a[0] + b[0] + c[0] + 0, a[1] + b[1] + c[1] + 0, a[2] + b[2] + c[2] + 0], sc = (a, s) => [a[0] * s + 0, a[1] * s + 0, a[2] * s + 0];
  const FLT = []; 'URFDLB'.split('').forEach((nm, fi) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FLT.push([add(FACEN[nm], sc(FR[fi], c - 1), sc(FD[fi], r - 1)), FACEN[nm]]); });          // the 54 facelets of the string
  function legal(X) {
    const seen = (p) => p.slice().sort((a, b) => a - b).every((x, i) => x === i), par = (p) => { let r = 0; for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) if (p[j] > p[i]) r ^= 1; return r; };
    return seen(X.cp) && seen(X.ep) && X.co.reduce((a, b) => a + b, 0) % 3 === 0 && X.eo.reduce((a, b) => a + b, 0) % 2 === 0 && par(X.cp) === par(X.ep);
  }
  function parse(str) {
    if (typeof str !== 'string' || str.length !== 54) return null;
    // where the centres are: O = the rotation that brings the home faces to where their colours stand
    const O = [0, 0, 0, 0, 0, 0, 0, 0, 0], at = {}; for (let f = 0; f < 6; f++) { const h = FACEN[str[f * 9 + 4]]; if (!h) return null; at[str[f * 9 + 4]] = FLT[f * 9 + 4][1]; }
    if (Object.keys(at).length !== 6) return null;
    ['R', 'U', 'F'].forEach((n, j) => { for (let i = 0; i < 3; i++) O[i * 3 + j] = at[n][i]; }); const o = RI.get(O.map((x) => x + 0).join()); if (o === undefined || ['L', 'D', 'B'].some((n) => mv(O, FACEN[n]).join() !== at[n].join())) return null;
    const c = new Array(24), e = new Array(24), I = tr(O), cl = [], el = [];
    for (let i = 0; i < 54; i++) { const p = FLT[i], h = FACEN[str[i]]; if (!h) return null; const f = [mv(I, p[0]), mv(I, p[1])], z = f[0].filter((x) => x).length; if (z === 3) cl[CI.get(fk(f))] = h; else if (z === 2) el[EI.get(fk(f))] = h; }
    for (let i = 0; i < 8; i++) { const h = [cl[3 * i], cl[3 * i + 1], cl[3 * i + 2]], v = add(h[0], h[1], h[2]); if (v.some((x) => Math.abs(x) !== 1)) return null; for (let q = 0; q < 3; q++) c[3 * i + q] = CI.get(fk([v, h[q]])); if (c[3 * i + 1] !== (c[3 * i] / 3 | 0) * 3 + (c[3 * i] + 1) % 3) return null; }
    for (let i = 0; i < 12; i++) { const h = [el[2 * i], el[2 * i + 1]], v = add(h[0], h[1], [0, 0, 0]); if (v.filter((x) => Math.abs(x) === 1).length !== 2) return null; for (let q = 0; q < 2; q++) e[2 * i + q] = EI.get(fk([v, h[q]])); }
    const X = fromF(c, e); if (!legal(X)) return null; X.o = o; return X;
  }
  // The pieces of a 3x3x3 by their home cells (vectors of -1, 0, 1; corners, edges and centres in any order) and the rotations they have made (9 numbers, by rows) -> { s, tw } for best(), null when a place is empty
  function pose(cells, rots) {
    const R = rots.map((M) => M.map((x) => Math.round(x) + 0)), at = {}, L = 'URFDLB'; cells.forEach((c, i) => { at[mv(R[i], c).join()] = i; });
    const s = FLT.map((f) => { const i = at[f[0].join()], h = i === undefined ? '' : mv(tr(R[i]), f[1]).join(); return L.split('').find((n) => FACEN[n].join() === h) || '?'; }).join(''); if (s.indexOf('?') >= 0) return null;
    const cen = L.split('').map((n) => R[cells.findIndex((c) => c.join() === FACEN[n].join())]), C = tr([].concat(mv(cen[1], FACEN.R), mv(cen[0], FACEN.U), mv(cen[2], FACEN.F)));          // C: where the homes of x, y, z stand
    return { s: s, tw: cen.map((M, f) => { const D = mm(tr(C), M).join(), a = FACEN[L[f]].findIndex((x) => x); return [0, 1, 2, 3].findIndex((t) => rotM(a, t).map((x) => x + 0).join() === D); }) };
  }
  // a word of generators in the frame of the centres -> turns of the bands in space (every turn of a middle layer carries the centres along)
  function bands(w, o) {
    const r = []; w.forEach((m) => { const q = GEN[m], O = ROTS[o], a = [0, 1, 2].findIndex((i) => O[i * 3 + q.ax]), s = O[a * 3 + q.ax], b = a * 3 + (s > 0 ? q.k : 2 - q.k), t = s > 0 ? q.t : 4 - q.t; if (q.k === 1) o = RMUL[o][q.r]; const l = r[r.length - 1]; if (l && l[0] === b) { l[1] = (l[1] + t) % 4; if (!l[1]) r.pop(); } else r.push([b, t]); });
    return r;
  }
  // the elements that cannot be seen when faces with equal numbers in f (U R F D L B) have the same colour: pieces of the same colours change places, an edge or corner with equal colours is turned in its place
  const TW = {};
  function twins(f) {
    const k = f.join(); if (TW[k]) return TW[k]; const col = (n) => f['URFDLB'.split('').findIndex((c) => FACEN[c].join() === n.join())], res = [];
    const fits = (F, m) => { const l = []; for (let i = 0; i < F.length; i += m) { const c = []; for (let j = 0; j < F.length; j += m) for (let o = 0; o < m; o++) { let ok = true; for (let q = 0; q < m; q++) if (col(F[i + q][1]) !== col(F[j + (q + o) % m][1])) ok = false; if (ok) c.push(j + o); } l.push(c); } return l; };          // [place] -> facelets of the pieces that may show at its first facelet
    const all = (l, m) => { const r = []; (function rec(i, a, u) { if (i === l.length) { r.push(a.slice()); return; } for (const x of l[i]) { const p = x / m | 0; if (u >> p & 1) continue; a.push(x); rec(i + 1, a, u | 1 << p); a.pop(); } })(0, [], 0); return r; };
    const cs = all(fits(CF, 3), 3), es = all(fits(EF, 2), 2);
    for (const c of cs) for (const e of es) { const g = ident(); c.forEach((x, i) => { g.cp[i] = x / 3 | 0; g.co[i] = (3 - x % 3) % 3; }); e.forEach((x, i) => { g.ep[i] = x >> 1; g.eo[i] = x & 1; }); if (legal(g)) res.push(g); }
    return (TW[k] = res);
  }
  // the word q h p^-1 of a solution (numbers in the lists of Q) in the frame of its start
  function whole(Q, v, q, h, p) { let w = q.map((m) => Q.gens[m]).concat(h.map((m) => Q.gens[Q.hi[m]]), p.map((m) => ginv(Q.gens[m])).reverse()); if (v.inv) w = w.reverse().map(ginv); return w.map((m) => AXG[v.ax][m]); }
  // The turns about one axis that follow each other leave the outer layers turned by u and d against the centres.  The same is reached with the middle layer turned by any c and the outer ones by u + c, d + c, only the
  // rotation of the whole cube is another one.  So the cheapest way to end in one of the rotations `fin` is a shortest path over the runs of the word x the 24 rotations.  Returns the turns; res: receives the word
  const RC = [0, 1, 2].map((ax) => [0, 1, 2, 3].map((t) => RI.get(rotM(ax, t).join())));
  function fit(w, o, fin, res) {
    const R = []; w.forEach((m) => { const q = GEN[m]; let l = R[R.length - 1]; if (!l || l.ax !== q.ax) R.push((l = { ax: q.ax, u: 0, d: 0 })); if (q.k !== 2) l.u += q.k ? 4 - q.t : q.t; if (q.k !== 0) l.d += q.k === 1 ? 4 - q.t : q.t; }); if (w.length < 6) [0, 1, 2, 0, 1].forEach((ax) => R.push({ ax: ax, u: 0, d: 0 }));          // (a short word: also turns of the whole cube, three turns each)
    let D = new Uint8Array(24).fill(99); D[o] = 0; const from = [];
    for (const r of R) { const E = new Uint8Array(24).fill(99), F = new Uint8Array(24); for (let c = 0; c < 4; c++) { const k = (r.u + c & 3 ? 1 : 0) + (r.d + c & 3 ? 1 : 0) + (c ? 1 : 0), t = RC[r.ax][c]; for (let n = 0; n < 24; n++) if (D[n] + k < E[RMUL[n][t]]) { E[RMUL[n][t]] = D[n] + k; F[RMUL[n][t]] = c; } } D = E; from.push(F); }
    let b = 99, e = 0; for (let n = 0; n < 24; n++) if (fin >>> n & 1 && D[n] < b) { b = D[n]; e = n; }
    if (res) { const x = []; for (let i = R.length - 1; i >= 0; i--) { const r = R[i], c = from[i][e]; [c, r.d + c & 3, r.u + c & 3].forEach((t, j) => { if (t) x.push((r.ax * 3 + [1, 2, 0][j]) * 3 + t - 1); }); e = RMUL[e][RC[r.ax][4 - c & 3]]; } x.reverse().forEach((m) => res.push(m)); }
    return b;
  }
  let more = null; const MOST = 600;          // starts of one search
  function toH(Q, X) {          // the turns from a state to H, the least of the three axes and of its inverse (8: at least 8)
    let b = 8; const I = inv(X); for (const Y of [X, I]) for (const S of AXS) {
      let t = 0, f = 0, m = 0; for (let i = 6; i >= 0; i--) t = t * 3 + (3 - cfl(Y, S, i) % 3) % 3; for (let i = 11; i >= 0; i--) { const x = efl(Y, S, i); if (i < 11) f = f * 2 + (x & 1); if (x >> 1 > 7) m |= 1 << i; }
      const q = Q.INF[SLI[m] << 11 | f]; if ((q & 15) >= b) continue; const k = (q >>> 8) * 2187 + TC[(q >> 4 & 15) * 2187 + t]; if (!(Q.BM[k >>> 5] >>> (k & 31) & 1)) continue; let h = Math.imul(k, 0x9E3779B1) >>> Q.HB, d = 7; for (let e; (e = Q.HT[h]); h = h + 1 & Q.HM) if (e >>> 4 === k) { d = (e & 15) - 1; break; } if (d < b) b = d;
    }
    return b;
  }
  function best(list, opts) {
    opts = opts || {}; more = null; const t0 = now(), cen = !!opts.centres, Q = tables(!!opts.slices, cen), eq = opts.hidden || (opts.same ? twins(opts.same) : null), H = opts.home, fin = !H ? ALLR : H === true ? 1 << RID : H.reduce((w, M) => w | 1 << RI.get(M.map((x) => Math.round(x) + 0).join()), 0); let st = [];
    list.forEach((x, i) => {
      const s = typeof x.s === 'string' ? parse(x.s) : x.s; if (!s) return;
      const tl = cen ? twLeft(s, x.tw || [0, 0, 0, 0, 0, 0], opts.centres) : [0]; (eq || [0]).forEach((g) => { let X = s; if (g) { X = mul(g, s); X.o = s.o; } if (cen) tl.forEach((tw) => st.push({ X: Object.assign({}, X, { tw: tw }), g: x.g || 0, i: i })); else st.push({ X: X, g: x.g || 0, i: i }); });
    });
    if (!st.length) return null;
    if (st.length > MOST) st.forEach((s) => { s.d = s.g + toH(Q, s.X); }); st.sort((a, b) => (a.d - b.d) || a.g - b.g); if (st.length > MOST) st = st.slice(0, MOST);          // (more starts than that cannot be searched in the time: those nearest to H)
    const max = opts.max || 99, z = st.find((s) => isId(s.X) && fin >>> (s.X.o || 0) & 1 && !(cen && s.X.tw)); let r = null;
    if (z && z.g < max) r = { i: z.i, moves: [], len: 0 };
    const it = z && z.g === st[0].g ? null : Q.S.run(st, opts.ms || 400, z ? Math.min(max, z.g) : max, fin, cen); let s = null;
    const step = (ms) => {          // searches (on) for some time -> the answer when it is better than the last one
      const q = it.next(ms), v = q.value; if (q.done) more = null; if (!v || v === s) return null; s = v;
      const x = st[s.v.i], o = x.X.o || 0; let w = whole(Q, s.v, s.q, s.h, s.p); if (fin !== ALLR) { const y = []; fit(w, o, fin, y); w = y; } const mv = bands(w, o); return { i: x.i, moves: mv, len: mv.length, ms: now() - t0 };
    };
    more = it ? step : null; r = it && step() || r; if (!opts.more) more = null; if (r) r.ms = now() - t0; return r;
  }
  // the turns of the centres that have to be taken away: one packed number for every allowed remainder of the right parity (a quarter turn of a face swaps the corners oddly)
  function twLeft(X, tw, masks) {
    let l = [0]; tw.forEach((t, f) => { const r = []; for (let k = 0; k < 4; k++) if (masks[f] >> k & 1) l.forEach((v) => r.push(v | (t + 4 - k & 3) << 4 * TWF[f])); l = r; });
    let odd = 0; for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) if (X.cp[j] > X.cp[i]) odd ^= 1; return l.filter((v) => { let p = odd; for (let i = 0; i < 24; i += 4) p ^= v >> i & 1; return !p; });
  }
  // the discrete puzzles with the turns of the 3x3x3 (game.html): the options for best(), and turns -> single steps of the engine [[band, +-1], ...]
  const optsOf = (P) => ({ slices: true, home: !!P.twins, same: P.twins }), steps = (moves) => [].concat(...moves.map((q) => (q[1] === 3 ? [[q[0], -1]] : new Array(q[1]).fill([q[0], 1]))));
  function solve(s, opts) { const r = best([{ s: s, g: 0, tw: opts && opts.tw }], opts); if (r) delete r.i; return r; }
  root.RBC3 = { init: (o) => { const t = now(); tables(!!(o && o.slices), !!(o && o.centres)); return now() - t; }, parse: parse, pose: pose, solve: solve, best: best, more: (ms) => { if (!ms) more = null; return more ? more(ms) : false; }, optsOf: optsOf, steps: steps, _: { GEN: GEN, mul: mul, inv: inv, ident: ident, tables: tables, isId: isId, RID: RID, ROTS: ROTS, twins: twins, CFG: CFG, bands: bands, fit: fit, whole: whole } };
})(typeof window !== 'undefined' ? window : globalThis);
