// Abstract model of the fisher cube for the size-generic solver (heli-solve-tc-core.js).  The fisher cube is an ordinary n x n x n cube in the frame (y, u, v) (u = (x+z)/sqrt2, v = (x-z)/sqrt2, equal layers
// on every axis, turns of 90 / 180 degrees); a piece is a cell of that grid (cut by the outer cube) with one of 24 poses, and a turn moves the pieces whose CELL lies in the layer.  So the pieces fall into classes (orbits
// of the cells under the 24 rotations); the 24 poses of a class representative are the 24 "slots" of the class and a turn is a fixed permutation of them: slot u = a rotation (position and orientation of the
// representative); piece j of the class sits in slot g * pi_j when its pose is g (pi_j carries the representative's cell to the cell of j).  Classes with trivial stabilizer have one slot per cell (alternating group on
// the 24 slots), classes on a rotation axis (corners, face and edge centres of odd sizes) have blocks of 2, 3 or 4 slots per cell and are handled as special orbits by the core.
(function (root) {
  'use strict';
  const H = root.HELI;
  const R2 = Math.SQRT1_2, PI = Math.PI;
  const B = [0, 1, 0, R2, 0, R2, R2, 0, -R2];          // rows: y, u, v
  const mul = (A, C) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * C[j] + A[i * 3 + 1] * C[3 + j] + A[i * 3 + 2] * C[6 + j]; return r; };
  const tr = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
  const rnd = (A) => A.map((x) => { const v = Math.round(x); return v === 0 ? 0 : v; });
  const key = (A) => A.join(',');
  const MATS = [], MID = {};
  (function () {
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    for (const p of perms) for (let s = 0; s < 8; s++) {
      const M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let r = 0; r < 3; r++) M[r * 3 + p[r]] = (s >> r) & 1 ? -1 : 1;
      const det = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
      if (det === 1) { MID[key(M)] = MATS.length; MATS.push(M); }
    }
  })();
  const apply = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  // quarter turn about axis ax (right handed): e_u -> e_w, e_w -> -e_u with (ax, u, w) cyclic
  function quarter(ax) { const u = (ax + 1) % 3, w = (ax + 2) % 3, Q = [1, 0, 0, 0, 1, 0, 0, 0, 1]; Q[ax * 3 + ax] = 1; Q[u * 3 + u] = 0; Q[w * 3 + w] = 0; Q[u * 3 + w] = -1; Q[w * 3 + u] = 1; return Q; }
  function hashR(S) {          // the poses of all pieces, rounded (the same on the page and in the worker)
    let a = 0x811c9dc5 | 0, b = 0x9747b28c | 0;
    for (const pc of S.pieces) for (let k = 0; k < 9; k++) { const v = Math.round(pc.R[k] * 64); a = Math.imul(a ^ v, 16777619); b = Math.imul(b + v + 7, 40503) ^ (b >>> 15); }
    return 'R' + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
  }
  function build(n) {
    const S = H.create(n, 'cubefisher'), L = n, bnd = []; for (let k = 1; k < L; k++) bnd.push(-1 + 2 * k / L);
    const idx = (x) => { let i = 0; for (let k = 0; k < bnd.length; k++) if (x > bnd[k]) i++; return i; };
    const cen = (c) => [2 * c[0] - (n - 1), 2 * c[1] - (n - 1), 2 * c[2] - (n - 1)];
    const cidx = (v) => [(v[0] + n - 1) / 2, (v[1] + n - 1) / 2, (v[2] + n - 1) / 2];
    const rot = (M, c) => cidx(apply(M, cen(c)));
    const ck = (c) => c[0] + ',' + c[1] + ',' + c[2];
    const tracked = [];
    // pieces that carry no sticker still count when some pose could push them out of the cube (isSolved wants every polygon inside the solid): the rotated polygons are tested for all 24 poses
    const FN = S.cfg.faceN, FD = S.cfg.faceD, Bt0 = tr(B);
    const risky = (pc) => {
      for (const M of MATS) {
        const Rl = mul(Bt0, mul(M, B));
        for (const w of pc.W) for (const p of w) { const q = apply(Rl, p); for (const nn of FN) if (nn[0] * q[0] + nn[1] * q[1] + nn[2] * q[2] > FD + 1e-5) return true; }
      }
      return false;
    };
    S.pieces.forEach((pc, i) => {
      if (!pc.home.some((f) => f.tag >= 0) && !risky(pc)) return;
      let c = [0, 0, 0], cnt = 0; pc.W.forEach((f) => f.forEach((p) => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; cnt++; })); c = c.map((x) => x / cnt);
      const a = apply(B, c); tracked.push({ i: i, cell: [idx(a[0]), idx(a[1]), idx(a[2])] });
    });
    // classes
    const cls = new Map(), classes = [];
    for (const t of tracked) {
      let best = null; for (const M of MATS) { const c = rot(M, t.cell), k = ck(c); if (best === null || k < best.k) best = { k: k, c: c }; }
      let ci = cls.get(best.k); if (ci === undefined) { ci = classes.length; cls.set(best.k, ci); classes.push({ rep: best.c, cellsOf: null }); }
      t.cls = ci;
    }
    const K = classes.length, d = 24 * K;
    for (const t of tracked) {
      const rep = classes[t.cls].rep; t.pi = -1;
      for (let u = 0; u < 24; u++) { const c = rot(MATS[u], rep); if (c[0] === t.cell[0] && c[1] === t.cell[1] && c[2] === t.cell[2]) { t.pi = u; break; } }
      if (t.pi < 0) throw new Error('cell not in its class');
      t.home = t.cls * 24 + t.pi;
    }
    const block = new Int32Array(d); for (let c = 0; c < K; c++) for (let u = 0; u < 24; u++) { const cell = rot(MATS[u], classes[c].rep); block[c * 24 + u] = c * n * n * n + (cell[0] * n + cell[1]) * n + cell[2]; }
    const real = new Uint8Array(d); for (const t of tracked) { if (real[t.home]) throw new Error('two pieces on one slot'); real[t.home] = 1; }
    // generators: layer l of axis ax, quarter turns a = 1 (+90), 2 (180), 3 (-90); gen index = (ax * L + l) * 3 + a - 1
    const perms = [], inv = [], planeOf = [], codeOf = [];
    const Q = [quarter(0), quarter(1), quarter(2)];
    for (let ax = 0; ax < 3; ax++) for (let l = 0; l < L; l++) {
      const Rs = [Q[ax], mul(Q[ax], Q[ax]), mul(Q[ax], mul(Q[ax], Q[ax]))].map(rnd);
      for (let a = 0; a < 3; a++) {
        const pm = new Uint16Array(d);
        for (let c = 0; c < K; c++) for (let u = 0; u < 24; u++) { const cell = rot(MATS[u], classes[c].rep); pm[c * 24 + u] = c * 24 + (cell[ax] === l ? MID[key(rnd(mul(Rs[a], MATS[u])))] : u); }
        perms.push(pm); planeOf.push(ax * L + l); codeOf.push(a + 1);
      }
    }
    for (let k = 0; k < perms.length; k++) { const base = k - (k % 3); inv.push(k % 3 === 0 ? base + 2 : k % 3 === 2 ? base : k); }
    // lab -> abstract
    const Bt = tr(B);
    function posOf(S2) {          // slot of every tracked piece in the state S2 (pos[f] for the real facelets f = home slot, -1 for the others)
      const pos = new Int32Array(d).fill(-1);
      for (const t of tracked) {
        const Rr = mul(B, mul(S2.pieces[t.i].R, Bt)); if (Rr.some((x) => Math.abs(x - Math.round(x)) > 1e-3)) return null;
        const Ra = rnd(Rr);
        const g = MID[key(Ra)]; if (g === undefined) return null;
        const u = MID[key(rnd(mul(Ra, MATS[t.pi])))]; if (u === undefined) return null;
        pos[t.home] = t.cls * 24 + u;
      }
      return pos;
    }
    return { n: n, d: d, K: K, perms: perms, inv: inv, planeOf: planeOf, codeOf: codeOf, real: real, block: block, tracked: tracked, posOf: posOf, hashR: hashR, classes: classes };
  }
  // ---------------------------------------------------------------- short solutions (heli-solve-fi-worker.js), fisher and windmill cube
  // Seen in the frame X = the first tilted axis, Y = the vertical one, Z = the second tilted one (turned round when needed: right-handed) both are ordinary n x n x n cubes whose layers all turn by 90 degrees at any time
  // (nothing ever jams), so a state is the pose of every piece: one of 24 rotations (numbers in MATS).  Bands as in cube3-core.js: axis * n + k, k = 0 the positive side, t = quarter turns about the positive axis.
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function mech(shape, n) {
    const S = H.create(n, shape), ax = S.cfg.axes, z = cross(ax[1], ax[0]), sz = dot(z, ax[2]) > 0 ? 1 : -1, F = ax[1].concat(ax[0], z), Ft = tr(F), mx = [1, 0, 2], sg = [1, 1, sz], cut = [[], [], []];          // engine axis i = sg[i] times axis mx[i] of the frame
    S.cfg.planes.forEach((p) => { if (p.hi !== undefined) cut[p.ax].push(p.hi); });
    const cells = S.pieces.map((pc) => { const c = [0, 0, 0], o = [0, 0, 0]; let m = 0; pc.home.forEach((f) => f.v.forEach((q) => { for (let i = 0; i < 3; i++) c[i] += q[i]; m++; })); for (let i = 0; i < 3; i++) o[mx[i]] = sg[i] * (2 * cut[i].filter((d) => dot(ax[i], c) / m > d).length - n + 1); return o; });          // the cell of every piece, -(n - 1) .. n - 1 in steps of 2
    return {
      n: n, shape: shape, S: S, cells: cells, toF: (v) => apply(F, v), tags: S.pieces.map((pc) => pc.home.map((f) => f.tag).filter((t) => t >= 0)),
      good: MATS.filter((m) => (shape === 'cubefisher' ? m[4] : m[4] > 0)),          // the rotations of the whole puzzle that look solved: about the vertical axis; the fisher cube also turned upside down
      poses: (R) => { const l = []; for (const r of R) { const q = mul(F, mul(r, Ft)), k = MID[key(rnd(q))]; if (k === undefined || q.some((x) => Math.abs(x - Math.round(x)) > 1e-3)) return null; l.push(k); } return l; },          // rotation matrices of the engine -> poses
      turn: (b, t) => { const m = Math.floor(b / n), k = b % n, i = mx.indexOf(m); return { p: i * n + (sg[i] > 0 ? n - 1 - k : k), a: [0, PI / 2, PI, -PI / 2][sg[i] > 0 ? t : (4 - t) % 4] }; },          // a turn of a band -> a turn of the engine
    };
  }
  // n = 3: a 3x3x3 (cube3-core.js) whose four side centres have to stand upright (the turn of the upper and the lower one cannot be seen).  Fisher cube: the four edges of the middle layer look the same when they are flipped
  const NRM = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]], RT = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], DN = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];          // the faces U R F D L B: normal, right, down
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2], back = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];          // M^T v
  function facelets(M, rs) {          // what a 3x3x3 with pieces in these poses would show (the letter of the home side of every facelet)
    const at = {}; let s = ''; M.cells.forEach((c, i) => { at[key(apply(rs[i], c).map((x) => x + 0))] = i; });
    NRM.forEach((v, f) => { for (let r = -1; r < 2; r++) for (let c = -1; c < 2; c++) { const i = at[key(v.map((x, a) => 2 * (x + RT[f][a] * c + DN[f][a] * r) + 0))]; s += 'URFDLB'[NRM.findIndex((w) => same(w, back(rs[i], v)))]; } }); return s;
  }
  function solve3(M, ps, ms) {          // -> [[band, turns], ...]
    const rs = ps.map((k) => MATS[k]), cen = NRM.map((v) => M.cells.findIndex((c) => same(c, v.map((x) => 2 * x)))), C = [0, 1, 2].map((i) => [1, 0, 2].map((f) => apply(rs[cen[f]], NRM[f])[i])).flat();          // C: how the six centres have moved from their home places
    const tw = NRM.map((v, f) => { const a = v.findIndex((x) => x), D = rnd(mul(tr(C), rs[cen[f]])); let q = MATS[MID[key([1, 0, 0, 0, 1, 0, 0, 0, 1])]], t = 0; while (key(q) !== key(D)) { q = rnd(mul(quarter(a), q)); t++; } return t; });          // and how far each of them is turned
    const free = M.shape === 'cubefisher' ? M.cells.map((c, i) => i).filter((i) => { const c = M.cells[i]; return !c[1] && c[0] && c[2]; }) : [], list = [];
    for (let m = 0; m < 1 << free.length; m++) {
      const q = rs.slice(); free.forEach((i, k) => { if (m >> k & 1) { const c = M.cells[i], x = c[0] * c[2] / 4; q[i] = rnd(mul(rs[i], [0, 0, x, 0, -1, 0, x, 0, 0])); } });          // (a half turn about the diagonal through the edge)
      const s = root.RBC3.parse(facelets(M, q)); if (s) list.push({ s: s, g: 0, tw: tw });
    }
    const r = root.RBC3.best(list, { slices: true, centres: [15, 1, 1, 15, 1, 1], home: M.good, ms: ms }); return r && r.moves;
  }
  // n = 2: the exact table of the 2x2x2 (puzzles.js); the solver of the penrose cube ends in one given orientation, so it is asked once for each of the eight good ones
  const cube2 = () => { const P = root.RBPuzzles.get(root.RBPuzzles.customKey('cubepenrose', 2)); P.initSolver(); return P; };
  function solve2(M, ps) {
    const P = cube2(), T = P.initSolver(), rs = ps.map((k) => MATS[k]), at = {}; let best = null; M.cells.forEach((c, i) => { at[key(apply(rs[i], c).map((x) => x + 0))] = i; });
    const seen = P.stickers.map((s) => { const v = P.facets[s.facet].normal; return back(rs[at[key(s.c.map((x) => Math.sign(x)))]], v); });          // which side of the solved puzzle every sticker comes from
    for (const g of M.good) {
      let col = Uint8Array.from(seen.map((v) => { const w = apply(g, v); return P.facets.findIndex((f) => dot(f.normal, w) > 0.9); })), q; const w = [];
      while (w.length < 40 && (q = T.next(col))) { const l = w[w.length - 1], t = q.d > 0 ? 1 : 3; if (l && l[0] === q.b) l[1] = (l[1] + t) % 4; else w.push([q.b, t]); col = P.apply(col, P.moveOf(q.b, q.d)); }
      if (q === null && (!best || w.length < best.length)) best = w;
    }
    return best;
  }
  // ---- the way out for states that are no scramble (mixed by hand): the whole puzzle as a turn model of sides for the solver of puzzles whose pieces are all told apart (anneal-core.js).  A slot is a side of a cell
  // (+-X, +-Y, +-Z of the frame, 6 per cell, the cells of the pieces `need`); a piece shows on its side e what its polygons look like seen along e (tag, height along e, distance from the centre), so pieces that look
  // alike, and turns of a piece that cannot be seen, give the same colours.  -> { model: { d, moves: [{ l, perm }], col, piece }, turns: [band, t] of every move, colours(ps): colouring of a state (poses of all
  // pieces), goals: the colourings of the solved puzzle turned by the rotations M.good }
  const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], side = (v) => SIDES.findIndex((e) => same(e, v));
  function turnModel(M, need) {
    const n = M.n, at = new Map(), cl = need.map((i) => M.cells[i]), ids = new Map([['', 0]]), r3 = (x) => Math.round(1000 * x + 0.3183); cl.forEach((c, k) => at.set(key(c), k));
    for (let j = 0; j < cl.length; j++) for (let a = 0; a < 3; a++) { const c = rnd(apply(quarter(a), cl[j])); if (!at.has(key(c))) { at.set(key(c), cl.length); cl.push(c); } }          // (from 7 layers on the solved shape leaves cells of the grid empty that a quarter turn of a side fills: such cells are slots too, with the colour 0 = empty)
    const d = cl.length * 6, look = need.map((i) => SIDES.map((e) => { const s = M.S.pieces[i].home.map((f) => f.tag + ':' + f.v.map((p) => { const q = M.toF(p); return r3(dot(e, q)) + '/' + r3(dot(q, q)); }).sort().join(' ')).sort().join('|'); if (!ids.has(s)) ids.set(s, ids.size); return ids.get(s); }));
    const col = new Uint16Array(d), piece = new Int32Array(d), moves = [], turns = []; for (let k = 0; k < cl.length; k++) for (let x = 0; x < 6; x++) { col[k * 6 + x] = k < need.length ? look[k][x] : 0; piece[k * 6 + x] = k; }
    for (let b = 0; b < 3 * n; b++) {
      const a = Math.floor(b / n), h = n - 1 - 2 * (b % n); let T = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      for (let t = 1; t < 4; t++) { T = rnd(mul(quarter(a), T)); const perm = new Int32Array(d); for (let k = 0; k < cl.length; k++) { const c = cl[k], inb = c[a] === h, k2 = inb ? at.get(key(rnd(apply(T, c)))) : k; for (let x = 0; x < 6; x++) perm[k * 6 + x] = k2 * 6 + (inb ? side(rnd(apply(T, SIDES[x]))) : x); } moves.push({ l: b, perm: perm }); turns.push([b, t]); }
    }
    const colours = (ps) => { const z = new Uint16Array(d); need.forEach((i, k) => { const R = MATS[ps[i]], k2 = at.get(key(rnd(apply(R, M.cells[i])))); for (let x = 0; x < 6; x++) z[k2 * 6 + x] = look[k][side(rnd(back(R, SIDES[x])))]; }); return z; };          // (the piece with the pose R stands in the cell R c and shows on the side x its own side R^T x)
    const goals = M.good.map((g) => { const z = new Uint16Array(d); cl.forEach((c, k) => { if (k >= need.length) return; const k2 = at.get(key(rnd(apply(g, c)))); for (let x = 0; x < 6; x++) z[k2 * 6 + side(rnd(apply(g, SIDES[x])))] = col[k * 6 + x]; }); return z; });
    return { model: { d: d, moves: moves, col: col, piece: piece }, turns: turns, colours: colours, goals: goals };
  }
  root.HFI = { build: build, hashR: hashR, MATS: MATS, mech: mech, cube2: cube2, solve2: solve2, solve3: solve3, turnModel: turnModel };
})(typeof self !== 'undefined' ? self : globalThis);
