// The contact rule of the piece engine (bondBroken in heli-core.js) for the pose tables of heli-solve-ways.js: may this turn be made, or would it leave pieces cut off from the rest?
// The engine measures all pieces again at every turn (some ms).  Two pieces touch or do not touch by their poses alone, so here every pair is measured once and then looked up (some us a turn); the answers are the same.
//   HWAYS.asks(cfg): does the game ever refuse a turn of this puzzle that the planes allow (false: none was found, or it is not played by the piece engine)
//   HWAYS.loose(B) -> f(V, at, l, c, p, d, lo): true when the engine refuses the turn of the plane p by the angle B.dl[d]; V[at + i] = pose of the piece i, l[lo .. lo + c - 1] = the pieces that turn; null: no need to ask
// The rule: contacts inside the turning group and inside the rest are the ones before the turn; contacts between the two are tested at the end of the turn and every 15 degrees on the way; at each of these steps all pieces have to hang together.
// Two pieces hold each other in the clover and curvy forms ('cloud') when three pairs of points of their solids are not more than 0.2 apart, in the forms with flat cuts ('face') when two inner faces lie on each other (on the way: faces in the plane of the turn).
(function (root) {
  'use strict';
  const H = root.HELI, STEP = 15 * Math.PI / 180, mix = (x) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return x ^ (x >>> 16); }, rnd = (x) => Math.round(x * 1e3 + 0.37), spot = (x, y, z) => mix(rnd(x) * 4000037 + mix(rnd(y) * 4000037 + mix(rnd(z)))), more = (a, n, v) => { const y = new a.constructor(n); y.set(a); if (v) y.fill(v, a.length); return y; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // the forms that the piece engine plays, with the largest size in which it refused no turn on random walks (650 to 130000 turns a size): up to there no need to ask, larger ones are asked.  Forms that are not here (octact, icosact, cubepenrose, cubepandora) are played by game.html, which has no such rule
  const FREE = { ccclover: 6, cccurvy: 3, cube: 4, octa: 7, tetra: 7, dodecaet: 3, icosaet: 3, qjdodeca: 5, cubefisher: 6, cubewindmill: 3, cubeaxis: 4, cubefused: 3, cuboidx: 6 }, asks = (cf) => (cf.bond === 'cloud' || cf.bond === 'face') && Math.max(...[].concat(cf.n)) > (FREE[cf.shape] || 1e9);
  // two 32-bit keys -> 1..65535 (0: not known yet): open addressing; emptied when it gets too large
  function store(lg) {
    let m, n, A, C, D; const clear = (k) => { m = k - 1; n = 0; A = new Int32Array(k); C = new Int32Array(k); D = new Uint16Array(k); }, at = (a, b) => { let i = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x45d9f3b); i = (i ^ (i >>> 15)) & m; while (D[i] && (A[i] !== a || C[i] !== b)) i = (i + 1) & m; return i; }, put = (a, b, v) => { const j = at(a, b); if (!D[j]) n++; A[j] = a; C[j] = b; D[j] = v; }; clear(1 << lg);
    return { get: (a, b) => D[at(a, b)], size: () => n, set: (a, b, v) => { if (n * 2 > m) { const a0 = A, c0 = C, d0 = D; if (m < 1 << 23) { clear(2 * (m + 1)); for (let i = 0; i < d0.length; i++) if (d0[i]) put(a0[i], c0[i], d0[i]); } else clear(m + 1); } put(a, b, v); return v; } };
  }
  // ---- what a piece in a pose is made of, and when two of them hold each other.  make(i, R, T) -> { P: its points, k: key, F: faces }; near(a, b): where they are; way(a, b, p, d, M): a turned by the matrices M of the steps, one bit a step
  function clouds(B) {
    function near(a, b, M) {
      const P = a.P, Q = b.P, c = b.c, rb = (b.r + 0.2001) * (b.r + 0.2001); if (M) { const u = H.app(M, a.c), r = a.r + b.r + 0.2001; if ((u[0] - c[0]) * (u[0] - c[0]) + (u[1] - c[1]) * (u[1] - c[1]) + (u[2] - c[2]) * (u[2] - c[2]) > r * r) return false; } let n = 0;
      for (let i = 0; i < P.length; i += 3) {
        let x = P[i], y = P[i + 1], z = P[i + 2]; if (M) { const u = M[0] * x + M[1] * y + M[2] * z, v = M[3] * x + M[4] * y + M[5] * z; z = M[6] * x + M[7] * y + M[8] * z; x = u; y = v; } const u = x - c[0], v = y - c[1], w = z - c[2]; if (u * u + v * v + w * w > rb) continue;
        for (let j = 0; j < Q.length; j += 3) { const u = Q[j] - x, v = Q[j + 1] - y, w = Q[j + 2] - z; if (u * u + v * v + w * w <= 0.2 * 0.2 && ++n === 3) return true; }
      } return false;
    }
    return { gap: 0.2, near: near, way: (a, b, p, d, M) => { let m = 0; for (let s = 0; s < M.length; s++) if (near(a, b, M[s])) m |= 1 << s; return m; }, facing: () => true,
      make(i, R, T) { const c = B.S.pieces[i].cloud, P = new Float64Array(3 * c.length); let a = 0, b = 0; c.forEach((q, k) => { const v = H.app(R, q); for (let j = 0; j < 3; j++) P[3 * k + j] = v[j] + T[j]; const z = spot(P[3 * k], P[3 * k + 1], P[3 * k + 2]); a = (a + z) | 0; b = (b + mix(z ^ 0x5bd1e995)) | 0; }); return { P: P, k: c.length + ':' + a + ':' + b }; } };
  }
  function area(P, Q) {          // of the overlap of two convex polygons, both counter-clockwise
    let out = P; for (let i = 0; i < Q.length && out.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], inp = out, side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); out = []; for (let j = 0; j < inp.length; j++) { const p = inp[j], q = inp[(j + 1) % inp.length], x = side(p), y = side(q); if (x >= 0) out.push(p); if ((x > 0 && y < 0) || (x < 0 && y > 0)) { const t = x / (x - y); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } }
    let A = 0; for (let i = 0; i < out.length; i++) { const p = out[i], q = out[(i + 1) % out.length]; A += p[0] * q[1] - q[0] * p[1]; } return Math.abs(A) / 2;
  }
  function faces(B) {
    const TINY = 1e-6, pl = B.S.cfg.planes, base = (n) => { const u = unit(cross(n, Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])); return [u, cross(n, u)]; }, axes = pl.map((q) => base(q.axis)), C = pl.map((q) => q.center || [0, 0, 0]);
    const flat = (P, u, v) => { const q = P.map((p) => [dot(p, u), dot(p, v)]); let s = 0; for (let i = 0; i < q.length; i++) { const x = q[i], y = q[(i + 1) % q.length]; s += x[0] * y[1] - y[0] * x[1]; } return s < 0 ? q.reverse() : q; };
    const lids = (a, p) => { a.lid = a.lid || []; if (a.lid[p]) return a.lid[p]; const x = pl[p].axis, l = []; for (const f of a.F) { const t = dot(f.n, x); if (Math.abs(Math.abs(t) - 1) <= 1e-6) l.push({ s: dot(f.P[0], x), up: t > 0, q: flat(f.P, axes[p][0], axes[p][1]) }); } return (a.lid[p] = l); }, meet = (f, g) => f.up !== g.up && Math.abs(f.s - g.s) < 1e-4;          // the faces that stay in their plane when p turns
    const hold = (f, g) => { if (Math.abs(dot(f.n, g.n) + 1) > 1e-6 || Math.abs(f.d + g.d) > 1e-4) return false; const [u, v] = base(f.n); return area(flat(f.P, u, v), flat(g.P, u, v)) > TINY; };
    return { gap: 1e-3, near: (a, b) => a.F.some((f) => b.F.some((g) => hold(f, g))),
      way(a, b, p, d, M) {
        let m = 0; const n = M.length - 1, R = M[n], c = C[p], x0 = dot(c, axes[p][0]), y0 = dot(c, axes[p][1]); if (n) for (const f of lids(a, p)) for (const g of lids(b, p)) if (meet(f, g)) for (let s = 0; s < n; s++) { if (m >> s & 1) continue; const t = B.dl[d] * (s + 1) / (n + 1), x = Math.cos(t), y = Math.sin(t); if (area(f.q.map((q) => [x0 + x * (q[0] - x0) - y * (q[1] - y0), y0 + y * (q[0] - x0) + x * (q[1] - y0)]), g.q) > TINY) m |= 1 << s; }
        for (const f of a.F) { const o = H.app(R, f.n); if (!b.F.some((g) => Math.abs(dot(o, g.n) + 1) <= 1e-6)) continue; const P = f.P.map((p) => { const q = H.app(R, [p[0] - c[0], p[1] - c[1], p[2] - c[2]]); return [q[0] + c[0], q[1] + c[1], q[2] + c[2]]; }), t = { n: o, d: dot(o, P[0]), P: P }; if (b.F.some((g) => hold(t, g))) return m | 1 << n; } return m;
      },
      facing: (A, Z, p) => A.some((a) => lids(a, p).some((f) => Z.some((z) => lids(z, p).some((g) => meet(f, g))))),          // (no two faces in the plane of the turn: the engine tests the end of the turn only)
      make(i, R, T) {
        const h = B.S.pieces[i].home, W = h.map((f) => f.v.map((p) => { const q = H.app(R, p); return [q[0] + T[0], q[1] + T[1], q[2] + T[2]]; })), c = [0, 0, 0], F = [], P = []; let n = 0, a = 0, b = 0; for (const w of W) for (const p of w) { n++; for (let j = 0; j < 3; j++) c[j] += p[j]; }
        h.forEach((f, k) => { if (f.tag >= 0) return; const w = W[k]; let o = [0, 0, 0], m = [0, 0, 0], z = 0; w.forEach((a, j) => { const b = w[(j + 1) % w.length]; o = [o[0] + (a[1] - b[1]) * (a[2] + b[2]), o[1] + (a[2] - b[2]) * (a[0] + b[0]), o[2] + (a[0] - b[0]) * (a[1] + b[1])]; m = m.map((x, q) => x + a[q] / w.length); z = (z + spot(a[0], a[1], a[2])) | 0; P.push(a[0], a[1], a[2]); }); o = unit(o); if (dot(o, m.map((x, q) => x - c[q] / n)) < 0) o = o.map((x) => -x); F.push({ n: o, d: dot(o, w[0]), P: w }); z = mix(z); a = (a + z) | 0; b = (b + mix(z ^ 0x5bd1e995)) | 0; }); return { P: Float64Array.from(P), F: F, k: F.length + ':' + a + ':' + b };
      } };
  }
  function loose(B) {
    const cf = B.S.cfg; if (!asks(cf)) return null; const N = B.N, np = B.np, nd = B.nd, geo = cf.bond === 'cloud' ? clouds(B) : faces(B), K = 12;
    const steps = B.dl.map((a) => Math.max(1, Math.ceil(Math.abs(a) / STEP - 1e-9))), rot = [], turnOf = (p, d) => rot[p * nd + d] || (rot[p * nd + d] = Array.from({ length: steps[d] }, (_, s) => H.rotMat(cf.planes[p].axis, B.dl[d] * (s + 1) / steps[d])));          // the turn of the plane p at every step of the angle d
    const mid = cf.planes.map((q) => q.center || [0, 0, 0]), foot = cf.planes.map((q, p) => { if (!q.sph) return mid[p].map((x, j) => x + q.axis[j] * (q.depth - dot(mid[p], q.axis))); const l = Math.hypot(...q.sph.c); return q.sph.c.map((x) => x * (l - q.sph.r1) / l); });          // the point on the axis where the turning group ends towards the middle of the puzzle
    // body = what a piece in a pose is made of; pieces of one form that take the same room are the same body.  Body 0 = all pieces that are not in the tables (the core of the curvy forms, it never turns), body 1 = nothing.  Per body: its middle and size (for the plane p: height
    // and distance from the axis), and what held it before: a neighbour nearer to the middle of the puzzle (par, par2), nearer to the foot of the axis (parT), any neighbour (sib), ways out of its tree (ex)
    let cap = 1024, nb = 0, core = 0, of = new Int32Array(1024), occ = new Int32Array(cap), who = new Int32Array(cap), par = new Int32Array(cap).fill(1), par2 = new Int32Array(cap).fill(1), sib = new Int32Array(cap).fill(1), parT = new Int32Array(cap * np).fill(1), ex = new Int32Array(cap * np * K).fill(1), cen = new Float64Array(cap * 3), rad = new Float64Array(cap), dist = new Float64Array(cap), distT = new Float64Array(cap * np), hi = new Float64Array(cap * np), ro = new Float64Array(cap * np);
    const bod = [], ids = new Map(), still = store(16), way = store(16);
    function addBody(g) {
      let b = ids.get(g.k); if (b !== undefined) return b; b = nb++; ids.set(g.k, b); if (nb > cap) { cap *= 2; occ = more(occ, cap); who = more(who, cap); par = more(par, cap, 1); par2 = more(par2, cap, 1); sib = more(sib, cap, 1); parT = more(parT, cap * np, 1); ex = more(ex, cap * np * K, 1); cen = more(cen, cap * 3); rad = more(rad, cap); dist = more(dist, cap); distT = more(distT, cap * np); hi = more(hi, cap * np); ro = more(ro, cap * np); }
      const P = g.P, n = P.length / 3, c = [0, 0, 0]; for (let k = 0; k < 3 * n; k++) c[k % 3] += P[k] / n; let r = 0; for (let k = 0; k < n; k++) r = Math.max(r, Math.hypot(P[3 * k] - c[0], P[3 * k + 1] - c[1], P[3 * k + 2] - c[2])); g.c = c; g.r = r; bod.push(g); cen.set(c, 3 * b); rad[b] = n ? r + geo.gap / 2 + 1e-4 : -9; dist[b] = Math.hypot(...c);
      for (let p = 0; p < np; p++) { const v = c.map((x, j) => x - mid[p][j]), t = dot(v, cf.planes[p].axis); distT[b * np + p] = Math.hypot(c[0] - foot[p][0], c[1] - foot[p][1], c[2] - foot[p][2]); hi[b * np + p] = t; ro[b * np + p] = Math.sqrt(Math.max(0, dot(v, v) - t * t)); } if (b > 1 && touch(0, b)) par[b] = 0; return b;
    }
    function body(x) { if (x >= of.length) of = more(of, Math.max(2 * of.length, x + 1)); of[x] = addBody(geo.make(B.i[x], B.R[x], B.T[x])) + 1; }
    function touch(a, b) { const x = cen[3 * a] - cen[3 * b], y = cen[3 * a + 1] - cen[3 * b + 1], z = cen[3 * a + 2] - cen[3 * b + 2], r = rad[a] + rad[b]; if (r < 0 || x * x + y * y + z * z > r * r) return false; if (a > b) { const t = a; a = b; b = t; } return (still.get(a, b) || still.set(a, b, geo.near(bod[a], bod[b]) ? 2 : 1)) === 2; }          // do two bodies hold each other where they are
    function along(a, b, p, d) { const i = a * np + p, q = b * np + p, r = rad[a] + rad[b], x = hi[i] - hi[q], y = ro[i] - ro[q]; if (r < 0 || x * x + y * y > r * r) return 0; const k = q * nd + d; return (way.get(a, k) || way.set(a, k, geo.way(bod[a], bod[b], p, d, turnOf(p, d)) + 1)) - 1; }          // at which steps the body a (turning) holds the body b (at rest)
    { const tab = new Set(B.tok), l = []; if (cf.bond === 'cloud') B.S.pieces.forEach((q, i) => { if (!tab.has(i)) { core++; l.push(...geo.make(i, q.R, q.T).P); } }); addBody({ P: Float64Array.from(l), F: [], k: 'core' }); addBody({ P: new Float64Array(0), F: [], k: 'nothing' }); }
    // ---- one question.  up[i]: a piece that holds the piece i, N = the core; occ[b] = st: the body b is there and at rest, st + 1: it turns; who[b]: which piece it is; F: the steps that count
    let st = 0, F = 0; const Bo = new Int32Array(N + 1), up = new Int32Array(N + 1), roots = new Int32Array(N + 1), acc = new Int32Array(N + 1), top = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    function f(V, at, l, c, p, d, lo) {
      if (lo === undefined) lo = 0; for (let i = 0; i < N; i++) { const x = V[at + i]; if (x >= of.length || !of[x]) body(x); } F = (1 << steps[d]) - 1; if (!breaks(V, at, l, c, p, d, lo)) return false; if (steps[d] === 1) return true;
      const A = [], Z = []; for (let i = 0; i < N; i++) (occ[Bo[i]] === st ? Z : A).push(bod[Bo[i]]); if (geo.facing(A, Z, p)) return true; F = 1 << steps[d] - 1; return breaks(V, at, l, c, p, d, lo);
    }
    function breaks(V, at, l, c, p, d, lo) {
      st += 2; for (let i = 0; i < N; i++) { const b = of[V[at + i]] - 1; Bo[i] = b; occ[b] = st; who[b] = i; } for (let k = 0; k < c; k++) occ[Bo[l[lo + k]]] = st + 1; occ[0] = st; who[0] = N; Bo[N] = 0; up[N] = N;
      let z = N, n = 0, m = 0; if (!core) for (let i = 0, e = 1e9; i < N; i++) { const b = Bo[i]; if (occ[b] === st && dist[b] < e) { e = dist[b]; z = i; } }          // (no core: the piece at rest that is nearest to the middle stands for it)
      for (let i = 0; i < N; i++) { const b = Bo[i], s = occ[b]; let q = s === st ? par[b] : parT[b * np + p]; if (occ[q] !== s && s === st) { q = par2[b]; if (occ[q] === s) { par2[b] = par[b]; par[b] = q; } } if (occ[q] === s) up[i] = who[q]; else { up[i] = i; if (i !== z) roots[n++] = i; } } up[z] = N;          // (always towards the middle or the foot: no rings)
      for (let k = 0; k < n; k++) if (!tie(roots[k], p, d)) roots[m++] = roots[k]; return m ? slow(p, d, m) : false;
    }
    const holds = (s, b, y, p, d) => (s === st ? along(y, b, p, d) : along(b, y, p, d)) & F;          // b: a body of the side s, y: one of the other side
    function tie(r, p, d) {          // hangs the tree of the piece r on another one: by what held it before, by a neighbour nearer to the middle or the foot, by any neighbour
      const b = Bo[r], s = occ[b], o = (b * np + p) * K; let q = sib[b], m = 0, t = -1; if (occ[q] === s && top(who[q]) !== r) { up[r] = who[q]; return true; }
      for (let k = 0; k < K; k += 2) { const x = ex[o + k], y = ex[o + k + 1], sx = occ[x]; if (x === 1) break; if (sx < st || occ[y] < st || top(who[x]) !== r) continue; const u = top(who[y]); if (u === r) continue; if (occ[y] === sx) { if (!touch(x, y)) continue; up[r] = u; return true; } if (t >= 0 && u !== t) continue; const w = holds(sx, x, y, p, d); if (w) { t = u; m |= w; if (m === F) { up[r] = t; return true; } } }
      const D = s === st ? dist : distT, j0 = s === st ? 1 : np, j1 = s === st ? 0 : p, e = D[b * j0 + j1]; for (let j = 0; j < N; j++) { const y = Bo[j]; if (occ[y] === s && D[y * j0 + j1] < e && touch(b, y)) { if (s === st) { par2[b] = par[b]; par[b] = y; } else parT[b * np + p] = y; if (top(j) !== r) { up[r] = j; return true; } } }
      for (let j = 0; j < N; j++) { const y = Bo[j]; if (occ[y] === s && y !== b && touch(b, y) && top(j) !== r) { sib[b] = y; up[r] = j; return true; } } return false;
    }
    function learn(r, p, l) { const o = (Bo[r] * np + p) * K, n = Math.min(l.length, K); for (let k = K - 1; k >= n; k--) ex[o + k] = ex[o + k - n]; for (let k = 0; k < n; k++) ex[o + k] = l[k]; }          // a way out of the tree of r: pairs of a body of the tree and one outside, on its own side, or some of the other side that hold it together at every step
    // what is left are trees that nothing holds for sure so far: all their pieces are asked.  A tree that touches nothing at one of the steps is cut off; the ones that hold each other only by turns are put together step by step
    function slow(p, d, n) {
      let go = true; while (go) { go = false; for (let k = 0; k < n; k++) {
        const r = roots[k], l = []; if (top(r) !== r) continue; let all = 0, sure = 0, to = -1;
        for (let q = -1; q < N && to < 0; q++) { const i = q < 0 ? r : q; if (q === r || top(i) !== r) continue; const b = Bo[i], s = occ[b]; for (let j = 0; j <= N; j++) {          // (a tree can have pieces of both sides)
          const y = Bo[j]; if (occ[y] === s) { if (y !== b && touch(b, y) && top(j) !== r) { to = top(j); learn(r, p, [b, y]); break; } continue; } const m = holds(s, b, y, p, d); if (!m) continue; all |= m; const u = top(j);
          if (m === F && u !== r) { to = u; learn(r, p, [b, y]); break; } if (u === N && (m & ~sure)) { sure |= m; l.push(b, y); if (sure === F) { to = N; learn(r, p, l); break; } } } }
        if (to >= 0) { up[r] = to; go = true; } else if (all !== F) return true; else acc[r] = sure;
      } }
      const open = []; for (let k = 0; k < n; k++) if (top(roots[k]) === roots[k]) open.push(roots[k]); if (!open.length) return false; if (open.length === 1) return true; const ed = open.map((r, a) => [a, open.length, acc[r]]);
      for (let i = 0; i < N; i++) { const a = open.indexOf(top(i)); if (a >= 0 && occ[Bo[i]] !== st) for (let j = 0; j < N; j++) { const b = open.indexOf(top(j)); if (b >= 0 && occ[Bo[j]] === st) { const m = along(Bo[i], Bo[j], p, d) & F; if (m) ed.push([a, b, m]); } } }
      for (let s = 0; s < steps[d]; s++) { if (!(F >> s & 1)) continue; const u = Array.from({ length: open.length + 1 }, (_, a) => a), t = (x) => { while (u[x] !== x) x = u[x]; return x; }; let left = open.length; for (const [a, b, m] of ed) if (m >> s & 1) { const x = t(a), y = t(b); if (x !== y) { u[x] = y; left--; } } if (left) return true; } return false;
    }
    f.size = () => ({ bodies: nb, pairs: still.size(), turns: way.size() }); return f;
  }
  root.HWAYS.asks = asks; root.HWAYS.loose = loose;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
