// Cube - short solutions of the axis cube with four layers.  Its pieces are those of a 4x4x4, but all of them are different (the four centres of a face differ in shape), so colours do not tell the solved state, and the solved
// cube may stand in six of the 24 ways.  The same goes for the dodecahedron with the cuts x, y, z = -0.4, 0, 0.4 (qjdodeca, n = 3): twelve ways, quarter turns only.  Three steps: 1. planes that stand at an odd multiple of 45 degrees are turned back;  2. the kernel of the 4x4x4 solver (solver4-kern.js, super_) finds ways that bring home corners and
// wings and every centre to its face, with few centres out of order inside the faces;  3. the insertion engine (insert-core.js) completes all these ways at once with short words that move nothing but centres, put in where
// most turns cancel, and the shortest one is taken.  The plan is replayed on the real engine before it is returned.
// Plain script for a worker or node, no DOM.  Needs heli-core.js, heli-solve-star-core.js, solver4-kern.js, solver4-core.js, plan-short.js, insert-kern.js, insert-core.js.  Global: RBAX.
//   const A = RBAX.create(o) (o: shape, n: the puzzle, without them the axis cube; js, quick, as in solver4-core.js; A.rest() then makes the parts of the tables that were left for later);  A.solve({ R, T, ang }, { ms }) -> { plan: [{ p, a }], sigs, turns, ms } | { pass: true } (not on the lattice) | { error };   A.more(ms) -> a shorter one, or null (one round of about ms milliseconds)
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), V = [3, 1, -1, -3], N = 72, Q = Math.PI / 2;
  // places as in the kernel of the 4x4x4: 24 corner stickers (corner * 3 + axis), 24 wings, 24 centres
  const PL = []; for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) PL.push([c & 4 ? -3 : 3, c & 2 ? -3 : 3, c & 1 ? -3 : 3, a]);
  for (let k = 2; k >= 1; k--) for (const x of V) for (const y of V) for (const z of V) if ((x * x === 9) + (y * y === 9) + (z * z === 9) === k) PL.push([x, y, z, 9]);
  const IDX = new Map(PL.map((p, i) => [p.join(), i])), ap = (M, v) => [0, 1, 2].map((i) => M[3 * i] * v[0] + M[3 * i + 1] * v[1] + M[3 * i + 2] * v[2]);
  const at = (M, p) => { const q = ap(M, p).map((x) => Math.round(x)); if (p[3] === 9) q.push(9); else q.push(ap(M, [0, 1, 2].map((i) => +(i === p[3]))).findIndex((x) => Math.abs(x) > 0.5)); return IDX.get(q.join()); };          // the place that p goes to
  const quarter = (a, k) => { let M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; const b = (a + 1) % 3, c = (a + 2) % 3; for (let i = 0; i < k; i++) { const W = M.slice(); for (let j = 0; j < 3; j++) { W[3 * b + j] = -M[3 * c + j]; W[3 * c + j] = M[3 * b + j]; } M = W; } return M.map((x) => x + 0); };
  const mul = (A, B) => { const C = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j] + 0); return C; };
  const ROT = [[1, 0, 0, 0, 1, 0, 0, 0, 1]]; for (const M of ROT) for (let a = 0; a < 3; a++) { const W = mul(quarter(a, 1), M), k = W.join(); if (!ROT.some((x) => x.join() === k)) ROT.push(W); }
  const MV = []; for (let l = 0; l < 12; l++) for (let t = 1; t < 4; t++) { const M = quarter(l >> 2, t); MV.push({ l: l, perm: Int32Array.from(PL, (p, i) => (p[l >> 2] === V[l & 3] ? at(M, p) : i)) }); } for (const m of MV) m.key = Array.from(m.perm).join();
  const ID = PL.map((_, i) => i), GOAL = ROT.map((M) => { const g = new Array(N); PL.forEach((p, i) => { g[at(M, p)] = i; }); return g; }), side = (p) => { const a = p.findIndex((v) => v * v === 9); return a * 2 + (p[a] < 0 ? 1 : 0); };
  // words of the 4x4x4 that move nothing but 3 to 8 centres, one of every class of the 48 symmetries.  A sign = one turn: layer * 3 + quarter turns - 1.  The first 86 (4 to 8 turns): found by joining all halves of up to
  // 4 turns; the last 22 (9 to 12 turns): 3-cycles that these do not give, so that the library has every one of the 4048 3-cycles and there is an end at every place of every plan (a plan of half turns alone has no other)
  const WORDS = 'f3h5 g3g5 h3f5 g4g4 3f5uhw 09gb2v 3g56g8 3g57g7 3g58g6 1aja1g g4gj4j fw3uh5 38v65v 48v64v 3f3h4 3f4h3 3g3g4 3g4g3 3h3f4 3shsf5 3thrf5 w3f5hu w3g5gu 3rhtf5 v6f8hv 03f5h2 03h5f2 04f4h2 04h4f2 05f3h2 05h3f2 07f7h2 07h7f2 08f6h2 08h6f2 0frht2 0fshs2 0fthr2 0fuhw2 0fvhv2 0gsgs2 0gtgr2 0gugw2 0htfr2 13f5h1 13h5f1 14f4h1 16f8h1 16h8f1 1frht1 1fshs1 1fthr1 1fuhw1 1gsgs1 3h5fufwh 5f4h3t4r 3hrgtf5g 1f1s1h1s 1g1r1g1t 0f3h2f5h 0h3f2h5f 0f4h2f4h 0h4f2h4f 0f6h2f8h 0h6f2h8f 0f7h2f7h 0h7f2h7f 1f3h1f5h 1f4h1f4h 1f6h1f8h 1f7h1f7h bw9ibu9k 0f2j0h2j bw9jbu9j 0f2k0h2i bw9kbu9i 0g2j0g2j 0g2k0g2i bu9jbw9j bu9kbw9i 3c5g3e5g 3c5h3e5f 3d5h3d5f 3d5i3d5k 3d5k3d5i 3e5j3c5j i0h3f2h5fk r4r0t4r2s k0h3f2h5fi f0f4h2f4g t0f4h2f4hr g9h4fbh4h i1i8k1i6j i0f6h2f8hk f1f3h1f5g g1f3h1f5f bibv9kbva v1f4h1f4hv gufphwfpf 1f2j0h2j2 bjbh9jbfa aw9jbu9j9 1g2j0g2j2 9v9kbv9ia u3d5h3d5fw t3d5i3d5kr fv1f4h1f4hvh h1f2j0h2j2f'.split(' ').map((w) => w.split('').map((c) => parseInt(c, 36)));
  const turn = (s, m) => { const o = new Array(N), q = MV[m].perm; for (let i = 0; i < N; i++) o[q[i]] = s[i]; return o; };

  function create(o) {
    const H = root.HELI, X = root.HSTAR, t0 = now(), SH = o && o.shape || 'cubeaxis', SN = o && o.n || 4, S0 = H.create(SN, SH), cfg = S0.cfg, lat = (a) => Math.abs(a / Q - Math.round(a / Q)) < 1e-6;
    // the lattice cell of every piece (by the layers that it lies in), the piece of every place
    const cell = S0.pieces.map(() => [0, 0, 0]); cfg.planes.forEach((pl, p) => H.members(S0, p).forEach((i) => { cell[i][p >> 2] = 2 * (p & 3) - 3; }));
    const pieceAt = new Map(cell.map((c, i) => [c.join(), i])), PC = PL.map((p) => pieceAt.get(p.slice(0, 3).join())); if (PC.some((x) => x === undefined)) throw new Error('cells');
    const read = (R) => {          // rotations of the pieces -> content of the places, null when a piece is off the lattice
      const s = new Array(N).fill(-1); for (let i = 0; i < N; i++) { const M = R[PC[i]]; if (M.some((x) => Math.abs(x - Math.round(x)) > 1e-3)) return null; const j = at(M, PL[i]); if (j === undefined || s[j] >= 0) return null; s[j] = i; } return s;
    };
    // the turns of the engine: plane and direction of every layer, from the engine itself; the ways the solved cube may stand
    const layer = new Array(12); cfg.planes.forEach((pl, p) => { const S = H.create(SN, SH); if (!H.apply(S, { p: p, a: Q, trust: true })) return; const k = (read(S.pieces.map((x) => x.R)) || []).join(); for (const t of [1, 3]) for (let l = 0; l < 12; l++) if (turn(ID, l * 3 + t - 1).join() === k) layer[l] = { p: p, s: t === 1 ? 1 : -1 }; }); for (let l = 0; l < 12; l++) if (!layer[l]) throw new Error('layers');
    const ok = ROT.map((M) => { const S = H.create(SN, SH); S.pieces.forEach((pc, i) => { pc.R = M.slice(); H._refresh(S, i); }); return H.isSolved(S); });
    const SP = root.RBShort.prep({ d: N, moves: MV, piece: PL.map((p, i) => (i < 24 ? (i / 3 | 0) : i - 16)), col: ID }), SYM = []; for (const M of ROT) for (const f of [1, -1]) { const W = M.map((x) => x * f), sp = PL.map((p) => at(W, p)), mp = MV.map((m) => { const q = new Array(N); for (let i = 0; i < N; i++) q[sp[i]] = sp[m.perm[i]]; const k = q.join(); return MV.findIndex((x) => x.key === k); }); SYM.push({ mp: mp, sp: sp }); }
    const lib = root.RBIns.library(SP, WORDS, Object.assign({ syms: SYM, alt: 4, slack: 2 }, o && o.js ? { js: true } : {})), K = root.RB4.create(o), VIEW = SYM.filter((_, i) => i % 2 === 0); let cur = null;

    // the planes at odd multiples of 45 degrees go back to a multiple of 90, in an order the engine allows
    function level(S) {
      const out = [], go = () => { const bad = S.ang.map((a, p) => (lat(a) ? -1 : p)).filter((p) => p >= 0); if (!bad.length) return true; for (const p of bad) for (const d of Math.abs(Math.sin(S.ang[p] - Q / 2)) < 0.1 ? [-Q / 2, Q / 2] : [Q / 2, -Q / 2]) { if (!H.apply(S, { p: p, a: d })) continue; out.push({ p: p, a: d }); if (go()) return true; out.pop(); H.apply(S, { p: p, a: -d }); } return false; };
      return go() ? out : null;
    }
    // ways that bring everything but the order of the centres home: [{ path, goal }], the state seen from the side v (a symmetry of the lattice)
    function ways(s, v, ms) {
      const e = K.e, x = new Uint8Array(N), back = []; for (let i = 0; i < N; i++) x[v.sp[i]] = v.sp[s[i]]; v.mp.forEach((t, m) => { back[t] = m; }); const buf = () => new Uint8Array(e.memory.buffer);
      buf().set(x.map((c, i) => (i < 48 ? c : side(PL[c]))), e.mem(0)); buf().set(x.slice(48).map((c) => c - 48), e.mem(6)); const raw = []; let n = e.super_(ms, 4, 40); const get = (p, l) => { raw.push(Array.from(buf().subarray(p, p + l), (m) => back[m])); };
      if (n > 0) for (let i = 0, p = e.mem(7); i < n; i++, p += 64) get(p + 2, buf()[p]); else { n = e.solve(300); if (n >= 0) get(e.mem(1), n); }          // (none in this time: a plain solution, on which many centres stand in each other's places)
      return raw.map((mv) => dressed(s, mv.map((m) => [m / 3 | 0, m % 3 + 1]))).filter((w) => w);
    }
    function dressed(s, mv) {
      let z = s; for (const [b, t] of mv) z = turn(z, b * 3 + t - 1); const like = (g) => { for (let i = 0; i < 48; i++) if (g[i] !== z[i]) return false; return true; }, g0 = GOAL.findIndex(like); if (g0 < 0) return null;
      const out = root.RB4.dress(mv, (r) => { const W = [0, 0, 0, 0, 0, 0, 0, 0, 0]; r.forEach((f, i) => { W[3 * (f >> 1) + i] = f & 1 ? -1 : 1; }); const k = mul(W, ROT[g0]).join(); return ok[ROT.findIndex((x) => x.join() === k)]; });          // (the + side of the axis i has gone to the face r[i])
      z = s; const path = out.map(([b, t]) => b * 3 + t - 1); for (const m of path) z = turn(z, m); const g = GOAL.findIndex(like); return g >= 0 && ok[g] ? { path: path, goal: GOAL[g] } : null;
    }
    // path -> engine turns behind the turns of level(), replayed on the engine: signature of the state before every turn; loops are cut out
    function plan(st, pre, path) {
      const S = X.loadState(SH, SN, st), out = [], sigs = [], seen = new Map(); let forced = 0;
      const put = (m) => { const s = X.poseSig(S); if (!H.apply(S, m)) return false; if (seen.has(s)) { const k = seen.get(s); for (let i = k; i < sigs.length; i++) seen.delete(sigs[i]); out.length = sigs.length = k; } seen.set(s, out.length); sigs.push(s); out.push(m); return true; };
      for (const m of pre) if (!put(m)) return null;
      for (const m of path) { const l = layer[m / 3 | 0], t = m % 3 + 1, a = (t === 3 ? -1 : t) * l.s * Q; if (put({ p: l.p, a: a })) continue; if (t === 2 && put({ p: l.p, a: Q })) { if (!put({ p: l.p, a: Q })) { put({ p: l.p, a: Q, trust: true }); forced++; } continue; } if (!put({ p: l.p, a: a, trust: true })) return null; forced++; }          // (a turn that would part the pieces: a half turn in two steps, else without the test, as in heli-solve-axis.js)
      return H.isSolved(S) ? { plan: out, sigs: sigs, forced: forced } : null;
    }
    // one round: ways of the state seen from another side, completed; the shortest plan so far is kept in cur.best.  The narrow beam without a time limit always comes to an end (about 10 ms)
    function round(ms) {
      const c = cur, t = now(), w = ways(c.s, VIEW[(c.round++ * 7) % VIEW.length], ms * 0.7), end = (beam, same, ms) => root.RBIns.finish(SP, lib, Uint8Array.from(c.s), w, { ms: ms, maxWrong: 24, beam: beam, same: same, limit: c.best ? c.best.turns - c.pre.length : undefined }); if (!w.length) return false;
      const f = end(16, 4, Math.max(300, ms - (now() - t))) || (c.best ? null : end(2, 1, 1e9)), p = f && plan(c.st, c.pre, f.path); if (!p) return false; const n = c.pre.length + f.path.length; if (c.best && n >= c.best.turns) return false; c.best = { plan: p.plan, sigs: p.sigs, turns: n, forced: p.forced }; return true;
    }
    return {
      ms: now() - t0, wasm: K.wasm, bytes: () => K.e.memory.buffer.byteLength, K: K, rest: K.rest,
      solve: (st, q) => {
        const t = now(), ms = q && q.ms || 1500, S = X.loadState(SH, SN, st), pre = level(S); if (!pre) return { pass: true }; const s = read(S.pieces.map((p) => p.R)); if (!s) return { pass: true };
        cur = { st: st, pre: pre, s: s, round: 0, best: null }; for (let i = 0; i < 2 && !cur.best && now() - t < 1.6 * ms; i++) round(ms); return cur.best ? Object.assign({ ms: now() - t }, cur.best) : { error: 'no end' };
      },
      more: (ms) => (cur && cur.best && round(ms) ? cur.best : null),
    };
  }
  root.RBAX = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
