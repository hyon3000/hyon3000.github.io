// Cube - the fused cube with one block and the shared cubes, for the phase solver (phase-page.js, hook window.HPHASE).  Both are made of n x n x n cubes in which only some layers turn while the rest stands still:
// - fused: seen from the block only the layers that do not cut it turn; a turn of the layers that hold the block is a turn of all the others together, the other way round;
// - shared: a layer turns only when all its cells lie in the same cubes, so every cube is a puzzle of its own with its free layers, and the shared cells stay where they are.
// Every such cube is read as a colouring of its facelets; cubes with the same free layers (after a rotation or a mirror image) use the same tables.  The recipes are made here from the free layers.
(function () {
  'use strict';
  const mul = (A, B) => { const R = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return R; }, ap = (M, v) => [0, 1, 2].map((i) => M[i * 3] * v[0] + M[i * 3 + 1] * v[1] + M[i * 3 + 2] * v[2]);
  const inv = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]], det = (M) => Math.round(M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6])), unit = (a, s) => [0, 1, 2].map((i) => (i === a ? s : 0));
  const dirOf = (v) => { const a = v.findIndex((x) => Math.abs(x) > 0.5); return 2 * a + (v[a] < 0 ? 1 : 0); }, DIR = [0, 1, 2, 3, 4, 5].map((d) => unit(d >> 1, d & 1 ? -1 : 1));
  function quarter(a, q) { const u = (a + 1) % 3, w = (a + 2) % 3, c = [1, 0, -1, 0][q & 3], s = [0, 1, 0, -1][q & 3], M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; M[a * 4] = 1; M[u * 4] = M[w * 4] = c; M[u * 3 + w] = -s; M[w * 3 + u] = s; return M; }          // q quarter turns about the axis a, counterclockwise seen from its positive end
  const SYM = []; [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]].forEach((p) => { for (let s = 0; s < 8; s++) { const M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; p.forEach((x, i) => { M[i * 3 + x] = s >> i & 1 ? -1 : 1; }); SYM.push(M); } });          // rotations and mirror images, the identity first

  // ---- the turn model of an n x n x n cube.  F = { f: the free layers of every axis, t: the axes on which the free layers also turn all together as one turn }; cells: 2 i - n + 1 on every axis
  const slotKey = (c, nv) => [0, 1, 2].map((a) => Math.round(c[a])).join() + '/' + dirOf(nv);
  function model(n, F) {
    const h = n - 1, list = [], cells = [], cid = {}, all = [], at = {}, up = {};
    F.f.forEach((l, a) => { for (const k of l) for (let q = 1; q < 4; q++) list.push({ l: a * n + k, a: a, k: k, q: q, on: [k] }); if (F.t[a]) for (let q = 1; q < 4; q++) list.push({ l: 3 * n + a, a: a, k: -1, q: q, on: l }); });
    const turn = (c, nv, m) => { if (!m.on.includes((c[m.a] + h) / 2)) return { c: c, nv: nv }; const M = quarter(m.a, m.q); return { c: ap(M, c).map(Math.round), nv: ap(M, nv) }; };
    for (let i = 0; i < n * n * n; i++) { const c = [i % n, (i / n | 0) % n, i / n / n | 0].map((x) => 2 * x - h); if (!c.some((x) => Math.abs(x) === h)) continue; cid[c.join()] = cells.length; cells.push(c); DIR.forEach((nv, d) => { if (c[d >> 1] === (d & 1 ? -h : h)) all.push({ c: c, nv: nv, d: d }); }); }
    // cells that always turn together are one piece (the two halves of an edge when only the outer layers turn)
    let cl = cells.map((c) => F.f.map((l, a) => (l.includes((c[a] + h) / 2) ? c[a] : '-')).join()), num = 0; for (;;) { const ix = {}; let k = 0; cl = cl.map((x) => (ix[x] === undefined ? (ix[x] = k++) : ix[x])); if (k === num) break; num = k; cl = cells.map((c, i) => [cl[i]].concat(list.filter((m) => m.q === 1).map((m) => cl[cid[turn(c, c, m).c.join()]])).join()); }
    // a facelet that only meets its own colour is left out
    const root = (x) => { while (up[x] !== x) x = up[x]; return x; }; all.forEach((s) => { s.k = slotKey(s.c, s.nv); up[s.k] = s.k; }); all.forEach((s) => list.forEach((m) => { const t = turn(s.c, s.nv, m), a = root(s.k), b = root(slotKey(t.c, t.nv)); if (a !== b) up[a] = b; }));
    const seen = {}; all.forEach((s) => { const r = root(s.k); (seen[r] = seen[r] || new Set()).add(s.d); }); const slots = all.filter((s) => seen[root(s.k)].size > 1); slots.forEach((s, i) => { at[s.k] = i; });
    let moves = list.map((m) => Object.assign({ perm: slots.map((s) => { const t = turn(s.c, s.nv, m); return at[slotKey(t.c, t.nv)]; }) }, m));
    // places that always show the same colour are one (layers that never part: a cube with a thick middle is the one with a single middle layer): the classes are split until every turn takes a class into one class
    let sh = slots.map((s) => s.d), nc = 0; for (;;) { const ix = {}; let k = 0; sh = sh.map((x) => (ix[x] === undefined ? (ix[x] = k++) : ix[x])); if (k === nc) break; nc = k; sh = slots.map((_, i) => [sh[i]].concat(moves.map((m) => sh[m.perm[i]])).join()); }
    const one = Array.from({ length: nc }, (_, k) => sh.indexOf(k)), S = one.map((i) => slots[i]); for (const k in at) at[k] = sh[at[k]]; moves = moves.map((m) => Object.assign(m, { perm: one.map((i) => sh[m.perm[i]]) }));
    return { n: n, F: F, at: at, d: S.length, moves: moves, col: S.map((s) => s.d), piece: S.map((s) => cl[cid[s.c.join()]]), xyz: S.map((s) => s.c.map((x, a) => (x + s.nv[a]) / n).concat(s.nv)) };
  }

  // ---- the recipes: n = 2, n = 3 and every cube of which only the outer layers turn (it moves like n = 3).  First into the group H of all turns about the axis v and half turns about the others, then to the solved state
  const threeLike = (n, F) => n <= 3 || F.f.every((l) => l.every((k) => k === 0 || k === n - 1)) || F.f.filter((l) => l.length).length === 1, ringsOf = (n, F) => new Set([].concat(...F.f).map((k) => Math.abs(2 * k - n + 1))).size, can = (n, F) => { const r = ringsOf(n, F); return threeLike(n, F) || r < 3 || (r === 3 && n < 7); };          // rings = distances from the middle at which layers turn
  function rule(M) {
    if (!threeLike(M.n, M.F)) return { make: 'cube', files: ['phase-cube.js'], goals: false, ms: 1000, giveup: 2400 };          // free inner layers: the worker makes the chain
    const n = M.n, F = M.F, used = [0, 1, 2].filter((a) => F.f[a].length), all = M.moves.map((_, i) => i), lab = (g) => { const l = new Array(M.d).fill(-1); g(l); return l; }, N = (i, a) => Math.abs(M.xyz[i][3 + a]) > 0.5, base = { goals: false, ms: 800, quit: [150, 4] };
    if (used.length === 1) {          // layers about one axis only: every layer for itself
      const a = used[0], w = (a + 1) % 3, co = []; F.f[a].forEach((k, j) => { if (!(j % 7)) co.push(lab(() => 0)); co[co.length - 1][M.xyz.findIndex((x, i) => N(i, w) && Math.abs(x[a] * n - (2 * k - n + 1)) < 1e-6)] = j % 7; });
      return Object.assign(base, { ph: [{ mv: all, end: [], co: co, tb: co.map((_, i) => [i]), rs: 0 }] });
    }
    const v = [1, 0, 2].reduce((b, a) => (F.f[a].length > F.f[b].length ? a : b)), w = (v + 1) % 3, h = all.filter((i) => M.moves[i].a === v || M.moves[i].q === 2), o = {}; M.piece.forEach((p, i) => { (o[p] = o[p] || []).push(i); });
    const pc = Object.values(o), kind = (p) => new Set(p.map((i) => dirOf(M.xyz[i].slice(3)))).size, along = (p, a) => p.filter((i) => N(i, a)), cs = pc.filter((p) => kind(p) === 3), es = pc.filter((p) => kind(p) === 2), ce = pc.filter((p) => kind(p) === 1), rest = es.filter((p) => along(p, v).length), side = es.filter((p) => !along(p, v).length);
    const put = (l, p, a, x) => along(p, a).forEach((i) => { l[i] = x; }), cen = (l, a, x, up) => ce.forEach((p) => { if (!up || M.xyz[p[0]][3 + a] > 0) put(l, p, a, x); }), slice = (l, x) => side.forEach((p) => p.forEach((i) => { l[i] = x; }));
    if (n === 2) return Object.assign(base, { ph: [{ mv: all, end: [], co: [lab((l) => cs.forEach((p) => put(l, p, v, 0))), lab((l) => cs.forEach((p, k) => p.forEach((i) => { l[i] = k; })))], tb: [[0, 1]], rs: 0, bytes: 1 }] });
    // labellings by name, the empty ones left out; a table names one or two of them
    const phase = (q, co, tb) => { const ix = {}, c = []; for (const k in co) if (co[k].some((x) => x >= 0)) { ix[k] = c.length; c.push(co[k]); } const t = tb.map((p) => p.map((k) => ix[k]).filter((x) => x !== undefined)).filter((p) => p.length); return Object.assign({ co: c, tb: t.filter((p, i) => !t.some((r, j) => j !== i && p.every((x) => r.includes(x)) && (r.length > p.length || j < i))) }, q); };
    const fac = (x) => (x < 2 ? 1 : x * fac(x - 1)), E = es.length, S = side.length, turned = ce.length > 0;
    // first phase: the twist of the corners, the flip of the edges (when middle layers turn: against the centres, which move then) and the edges of the middle layer; as one exact table when it is small enough
    const twist = lab((l) => cs.forEach((p) => put(l, p, v, 0))), one = !turned && Math.pow(2, E - 1) * fac(E) / fac(S) / fac(E - S) < 65000;
    const p0 = one ? phase({ rs: 5, iv: 1 }, { twist: twist, edge: lab((l) => { rest.forEach((p) => put(l, p, v, 0)); side.forEach((p) => put(l, p, w, 1)); }) }, [['twist', 'edge']])
      : phase({ rs: 12, iv: 1 }, { twist: twist, flip: lab((l) => { rest.forEach((p) => put(l, p, v, 0)); side.forEach((p) => put(l, p, w, 0)); cen(l, v, 1); cen(l, w, 2); }), slice: lab((l) => slice(l, 0)), mid: lab((l) => { slice(l, 0); cen(l, v, 1); }) }, [['flip', 'slice'], ['flip', 'twist'], ['mid', 'twist']]);
    // second phase: the places
    const place = lab((l) => cs.forEach((p, k) => put(l, p, v, k))), ex = !turned && fac(cs.length) * fac(E - S) * fac(S) < 5e7 && fac(E - S) * fac(S) < 65000;
    const p1 = ex ? phase({ rs: 0, ex: 1, bytes: 1 }, { place: place, edge: lab((l) => { rest.forEach((p, k) => put(l, p, v, k)); side.forEach((p, k) => put(l, p, w, E - S + k)); }) }, [['place', 'edge']])
      : phase({ rs: 0 }, { place: place, mid: lab((l) => { side.forEach((p, k) => put(l, p, w, k)); cen(l, v, S, true); cen(l, w, S + 1, true); }), edge: lab((l) => rest.forEach((p, k) => put(l, p, v, k))) }, [['place', 'mid'], ['edge', 'mid']]);
    return Object.assign(base, { ph: [Object.assign(p0, { mv: all, end: h }), Object.assign(p1, { mv: h, end: [] })] });
  }

  // ---- the puzzles of the piece engine: { n, sc: size of a cell, list: [{ X: number of the cube, c: its centre, F }], bar: the axis of a puzzle whose layers all turn about one axis (nothing stands still there) }
  function cubesOf(cfg) {
    const n = cfg.n, z = cfg.fz || [];
    if (cfg.shape === 'cubefused') {          // cfg.fz: centre and lengths of every block
      if (z.length !== 6) return null; const lo = [0, 1, 2].map((a) => Math.round(z[a] - z[3 + a] / 2)), hi = lo.map((x, a) => x + Math.round(z[3 + a]) - 1), f = lo.map((x, a) => Array.from({ length: n }, (_, k) => k).filter((k) => k < x || k > hi[a]));
      return { n: n, sc: 2 / n, fused: true, lo: lo, hi: hi, list: f.some((l) => l.length) ? [{ X: 0, c: [0, 0, 0], F: { f: f, t: f.map((l, a) => l.length > 1 && (lo[a] === hi[a] || l.length * 2 === n)) } }] : [] };
    }
    if (!cfg.shared) return null; const sc = cfg.shared.sc, o = [[0, 0, 0]]; for (let q = 0; q + 2 < z.length; q += 3) o.push(o[o.length - 1].map((x, a) => x + Math.round(z[q + a])));
    const list = o.map((p, X) => ({ X: X, c: p.map((x, a) => (x + n / 2 - cfg.shared.mid[a]) * sc), F: { f: [[], [], []], t: [false, false, false] } })), ax = new Set();
    for (const pl of cfg.planes) { if (pl.stops.length !== 4) return null; const q = pl.names[0]; list[q.cube].F.f[q.ax].push(q.k); ax.add(q.ax); }          // (a layer that lies in several cubes counts for the first)
    list.forEach((q) => q.F.f.forEach((l) => l.sort((a, b) => a - b))); return { n: n, sc: sc, list: list.filter((q) => q.F.f.some((l) => l.length)), bar: ax.size === 1 && cfg.planes.length === cfg.shared.slots.size / n / n ? [...ax][0] : undefined };
  }
  const imageF = (V, n, F) => { const f = [[], [], []], t = [false, false, false]; F.f.forEach((l, a) => { const e = ap(V, unit(a, 1)), b = e.findIndex((x) => Math.abs(x) > 0.5); f[b] = l.map((k) => (e[b] > 0 ? k : n - 1 - k)).sort((x, y) => x - y); t[b] = F.t[a]; }); return { f: f, t: t }; };

  function entry(cfg) {
    const Q = cubesOf(cfg), H = window.HELI, parts = [], planes = {}; if (!Q || !Q.list.length || !Q.list.every((q) => can(Q.n, q.F))) return null; const L = Q.n;
    for (const q of Q.list) { for (let i = 0; i < parts.length && !q.V; i++) { const k = JSON.stringify(parts[i].F), V = SYM.find((V) => JSON.stringify(imageF(V, L, q.F)) === k); if (V) { q.V = V; q.p = i; } } if (!q.V) { q.V = SYM[0]; q.p = parts.length; parts.push({ F: q.F }); } }
    cfg.planes.forEach((pl, p) => { if (Q.fused) planes['0/' + pl.ax + '/' + (pl.d < -5 ? 0 : Math.round((pl.d + 1) * L / 2)) + '-' + (pl.hi === undefined ? L - 1 : Math.round((pl.hi + 1) * L / 2) - 1)] = p; else planes[pl.names[0].cube + '/' + pl.ax + '/' + pl.names[0].k + '-' + pl.names[0].k] = p; });
    const mod = (i) => parts[i].M || (parts[i].M = model(L, parts[i].F)), send = (i) => { const m = mod(i); return { model: { d: m.d, col: m.col, piece: m.piece, xyz: m.xyz, n: m.n, F: m.F, moves: m.moves.map((q) => ({ l: q.l, perm: q.perm, a: q.a, k: q.k, q: q.q })) }, recipe: rule(m) }; };
    const blockOf = (S) => (Q.fused ? S.pieces[0] : null), frame = (S, q) => { const b = blockOf(S); return b ? mul(q.V, inv(b.R)) : q.V; };          // the first piece of the fused cube is its block; frame = the way from the page into the model
    // the turns of the engine for the turn t of the model of cube q, seen in the frame V
    function turns(q, V, t) {
      const e = ap(inv(V), unit(t.a, 1)), b = e.findIndex((x) => Math.abs(x) > 0.5), s = e[b] > 0 ? 1 : -1, z = (s * det(V) * t.q + 4) % 4, side = (k) => (s > 0 ? k : L - 1 - k), mv = (lo, hi, z) => { const p = planes[q.X + '/' + b + '/' + lo + '-' + hi]; return p === undefined ? null : { p: p, a: (z & 3) === 3 ? -Math.PI / 2 : (z & 3) * Math.PI / 2 }; };
      if (t.k >= 0) return [mv(side(t.k), side(t.k), z)]; const r = [side(Q.lo[t.a]), side(Q.hi[t.a])].sort((x, y) => x - y), one = mv(r[0], r[1], 4 - z) || (r[0] ? mv(0, r[0] - 1, z) : mv(r[1] + 1, L - 1, z));          // all free layers together: the layers of the block the other way round, or the others as one slab
      return one ? [one] : t.on.map((k) => mv(side(k), side(k), z));
    }
    // the orientation in which the puzzle is to end: as it was made; when nothing stands still, the one in which most layers are already
    function goal(S) {
      if (Q.bar === undefined) return SYM[0]; const a = Q.bar, u = (a + 1) % 3, c = [0, 0, 0, 0];
      cfg.planes.forEach((pl) => { const p = S.pieces.find((p) => { let s = 0, m = 0; p.W.forEach((w) => w.forEach((x) => { s += x[a]; m++; })); return s / m > pl.depth && s / m < pl.hi; }), e = ap(p.R, unit(u, 1)); c[[0, 1, 2, 3].find((z) => e.every((x, i) => Math.abs(x - quarter(a, z)[i * 3 + u]) < 1e-3))]++; });
      return quarter(a, c.indexOf(Math.max.apply(null, c)));
    }
    return {
      model: () => send(0).model, recipe: () => send(0).recipe, rest: () => parts.slice(1).map((_, i) => send(i + 1)),
      ask: (S) => {
        const cols = [], G = goal(S);
        for (const q of Q.list) {
          const m = mod(q.p), V = frame(S, q), col = new Array(m.d).fill(-1);
          for (const p of S.pieces) if (p !== blockOf(S)) p.home.forEach((f, k) => {
            if (f.tag < 0) return; const w = p.W[k], ctr = [0, 1, 2].map((a) => w.reduce((s, x) => s + x[a], 0) / w.length - q.c[a]), nv = ap(V, ap(p.R, H.FACES[f.tag])), c = ap(V, ctr).map((x, a) => x * 2 / Q.sc - nv[a]), j = m.at[slotKey(c, nv)];
            if (j !== undefined) col[j] = dirOf(ap(q.V, ap(G, H.FACES[f.tag])));
          });
          if (col.some((x) => x < 0)) return null; cols.push({ p: q.p, col: col });
        }
        return {
          cols: cols, take: (_, paths) => {
            const R = clone(S), plan = [], sigs = [], seen = new Map();
            for (let i = 0; i < paths.length; i++) for (const k of paths[i]) for (const mv of turns(Q.list[i], frame(R, Q.list[i]), mod(Q.list[i].p).moves[k])) {
              const sg = window.HSTAR.poseSig(R), j = seen.get(sg); if (j !== undefined) { for (let y = j; y < sigs.length; y++) seen.delete(sigs[y]); plan.length = sigs.length = j; }          // (a state met twice: the loop is cut out, the page finds its place by the state)
              seen.set(sg, plan.length); sigs.push(sg); plan.push(mv); if (!mv || !H.apply(R, mv)) return null;
            }
            return H.isSolved(R) ? { plan: plan, sigs: sigs } : null;
          },
        };
      },
    };
  }
  function clone(S) { return Object.assign({}, S, { hist: [], ang: S.ang.slice(), pieces: S.pieces.map((p) => Object.assign({}, p, { R: p.R.slice(), T: p.T.slice(), W: p.W.map((f) => f.map((v) => v.slice())), lim: p.lim.map((x) => x.slice()) })) }); }

  window.HBLOCK = { model: model, rule: rule, entry: entry, cubesOf: cubesOf };
  const reg = window.HPHASE = window.HPHASE || {}; reg.cubefused = reg.cubeshared = entry;
})();
