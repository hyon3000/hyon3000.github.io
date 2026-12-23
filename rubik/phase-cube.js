// Cube - chains of groups for n x n x n cubes of which only some layers turn (shared and fused cubes, heli-solve-block.js), made in the worker when the puzzle is opened, for every size and every set of free layers.
// Needs phase-core.js.  RBPH.hooks.cube(P) -> the fields of a recipe: { ph, keep, share, giveup, alt }.  P.model = { n, F: { f: the free layers of every axis }, d, col, piece, moves: [{ perm, a: axis, k: layer (-1 = all free layers of
// the axis together), q: quarter turns }] }
// A ring = the layers of all axes at one distance from the middle.  The groups: first the outer layers of two axes make half turns only, then those of the last axis, then ring by ring and axis by axis the inner ones;
// what is left makes half turns only.  When that group is small enough it is solved in one search, else the rings are frozen from the inside, until only the outer layers turn.
(function () {
  'use strict';
  const LIM = 65535, BIG = 1.8e7, ALL = 6e7, FLOOR = 2e6, MOST = 24, UNION = 2;          // most arrangements of a labelling; entries of one table, of all tables together, at least for a phase; tables of a phase
  const group = (l, f) => { const o = {}; l.forEach((x) => { const k = f(x); (o[k] = o[k] || []).push(x); }); return Object.values(o); };
  const digits = (s) => Math.log10(s.n / s.g), kin = (s) => s.kin;
  // Orders that are better than the general one below, by the number of rings (o = with a middle layer that turns, + = with a middle that stands still): the state of every ring (from outside to inside) per axis after
  // each step, 2 every turn, 1 half turns only, 0 none.  Found by the sizes of all groups of this kind: no step has more than 11.5 digits
  const CHAINS = { '2+': ['22/22/11', '22/12/11', '21/12/11', '21/11/11', '11/11/11', '11/10/10', '10/10/10', '00/00/00'],
    '3o': ['222/122/111', '212/122/111', '212/112/111', '211/111/111', '111/111/111', '110/110/110', '100/100/110', '100/100/100', '000/000/000'],
    '3': ['122/122/222', '122/122/122', '112/122/122', '112/112/122', '112/112/112', '111/112/112', '111/111/112', '111/111/111', '111/111/011', '111/011/011', '011/011/011', '011/011/001', '010/010/001', '000/000/000'] };
  RBPH.hooks.cube = function (P) {
    const M = P.model, n = M.n, d = M.d, K = RBPH.kernel(), mvs = M.moves.map((_, i) => i), ring = (k) => Math.abs(2 * k - n + 1), rings = [...new Set([].concat(...M.F.f.map((l) => l.map(ring))))].sort((a, b) => b - a);
    const on = M.moves.map((m) => (m.k < 0 ? M.F.f[m.a] : [m.k]).map((k) => m.a + '/' + k)), axes = [0, 1, 2].filter((a) => M.F.f[a].length).sort((a, b) => M.F.f[a].length - M.F.f[b].length || a - b), two = axes.slice(0, -1), last = axes.slice(-1);
    const orbits = (mv, tie) => { const up = Array.from({ length: d }, (_, i) => i), f = (x) => { while (up[x] !== x) x = up[x]; return x; }, join = (x, y) => { const a = f(x), b = f(y); up[Math.max(a, b)] = Math.min(a, b); }; mv.forEach((m) => M.moves[m].perm.forEach((y, x) => join(x, y))); (tie || []).forEach((l) => l.forEach((x) => join(l[0], x))); return up.map((_, i) => f(i)); };
    const all = orbits(mvs), pieces = group(M.piece.map((_, i) => i), (i) => M.piece[i]), sig = (p) => p.map((i) => all[i] + ':' + M.col[i]).sort().join(), look = {}; pieces.forEach((p) => { look[sig(p)] = (look[sig(p)] || 0) + 1; });          // look: how many pieces look like this one
    // state of a group: axis/layer -> 2 every turn, 1 half turns only, 0 none.  go = the next step of a chain: f(axis, ring, layer) = the new state, never more than now; set = the rings r of the axes ax get v
    let st, steps; const may = (s) => mvs.filter((i) => { const r = Math.min(...on[i].map((x) => s[x])); return r === 2 || (r === 1 && M.moves[i].q === 2); });
    const go = (f) => { const to = {}; let ch = false; for (const x in st) { const [a, k] = x.split('/').map(Number); to[x] = st[x] && Math.min(st[x], f(a, ring(k), k)); ch = ch || to[x] !== st[x]; } if (ch) { steps.push({ mv: may(st), end: may(to) }); st = to; } }, set = (ax, r, v) => go((a, q) => (ax.includes(a) && r.includes(q) ? v : 2));

    // one phase: its labellings { l, n: arrangements, g: how many of them the next group can make }: sets of places, single places, colours
    function phase(mv, end, next) {
      const mk = K.e.mark(), q = RBPH.phaseOf(K, P, mv, end), extra = [], A = orbits(mv, pieces), Af = orbits(mv), B = orbits(end), cand = [], zero = mv.map((m, i) => (end.includes(m) ? i : -1)).filter((i) => i >= 0), nm = mv.length;
      const size = (l, max) => { const c = q.coord(l, max || LIM); return c === null ? null : { l: l, c: c, n: q.co[c].n, kin: A[l.findIndex((x) => x >= 0)] }; }, lab = (list) => { const l = new Array(d).fill(-1); list.forEach(([i, x]) => { l[i] = x; }); return l; };
      // how many arrangements the next group makes; s.R = its turns on them (numbered as they are found)
      const goals = (s) => { const T = s.T = K.e.coord_t(q.p, s.c), t = K.u16(T, s.n * nm), ix = new Int32Array(s.n), l = [0], R = []; ix[0] = 1; for (let i = 0; i < l.length; i++) for (const m of zero) { const y = t[l[i] * nm + m]; if (!ix[y]) { ix[y] = l.length + 1; l.push(y); } R.push(ix[y] - 1); } s.R = R; return l.length; };
      // of the pairs of arrangements of a and b, the part that turns really make together: 1, or less when they are tied (equal parities, an edge that travels as one block ...).  Large pairs only up to 5000: what travels as one block is found soon
      const part = (x, y, nx, ny, w) => { const seen = new Uint8Array(nx * ny), l = [0]; seen[0] = 1; for (let i = 0; i < l.length; i++) { if (l.length * 2 > nx * ny || l.length > 5000 && nx * ny > 1e5) return 1; const b = l[i] % ny, a = (l[i] - b) / ny; for (let m = 0; m < w; m++) { const c = x(a, m) * ny + y(b, m); if (!seen[c]) { seen[c] = 1; l.push(c); } } } return l.length / nx / ny; };
      const ways = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; };
      const cut = (list, name, of) => { for (let m = 1; m <= list.length; m++) { const h = Math.ceil(list.length / m), out = []; if (of && ways(of, h) > LIM) continue; for (let i = 0; i < list.length; i += h) { const s = size(lab(list.slice(i, i + h).flat())); if (!s) { out.length = 0; break; } s.name = name; s.list = list.slice(i, i + h); out.push(s); } if (out.length) { cand.push(...out); if (m > 1 && of) for (const top of [LIM, 25000]) { let k = h; while (k < list.length && ways(of, k + 1) <= top) k++; const s = k > h && size(lab(list.slice(0, k).flat())); if (s) { s.name = name; extra.push(s); } } return out; } } return []; };          // (too many arrangements: in 2, 3, ... parts)
      group(pieces.filter((p) => look[sig(p)] === 1), (p) => A[p[0]]).forEach((o, k) => {
        const name = o[0].length + '-' + k + '.', X = group(o.flat(), (i) => Af[i]);
        if (end.length) X.forEach((x) => group(x, (i) => B[i]).sort((a, b) => b.length - a.length).slice(1).forEach((y) => cut(y.map((i) => [[i, 0]]), name + 's', x.length === o.length ? x.length : 0)));          // what falls into several orbits of the next group (places, but also the ways a piece can be turned)
        if (o.length <= 8 || !end.length) cut(o.map((p, j) => p.map((i) => [i, j])), name + 'p');
        if (!end.length && o[0].length > 1 && X[0].length > o.length) cut(o.map((p) => [[p.find((i) => X[0].includes(i)), 0]]), name + 't');
      });
      const same = group(pieces.filter((p) => look[sig(p)] > 1), sig); same.forEach((c, k) => { const at = new Set(c.map((p) => A[p[0]])); if (pieces.filter((p) => at.has(A[p[0]])).length > c.length) cut([c.map((p) => [p[0], 0])], 'c' + all[c[0][0]] + '.' + k); });          // equal pieces: one label for all of them, wherever they are
      // colours that share places: one label for some of them together says most when they fill whole orbits of the next group (the centres of two opposite sides, say).  The best sets of colours by an estimate
      if (end.length) group(same.filter((c) => new Set(c.map((p) => A[p[0]])).size === 1), (c) => A[c[0][0]]).forEach((cs, k) => {
        const N = pieces.filter((p) => A[p[0]] === A[cs[0][0][0]]), many = {}, l = []; N.forEach((p) => { many[B[p[0]]] = (many[B[p[0]]] || 0) + 1; }); if (cs.length < 2 || cs.length > 6) return;
        for (let m = 1; m < 1 << cs.length; m++) { const u = [].concat(...cs.filter((_, i) => m >> i & 1)), h = {}; if (u === cs[0] || !(m & (m - 1)) || u.length > N.length / 2 + 0.5) continue; const n = ways(N.length, u.length); if (n > LIM) continue; u.forEach((p) => { h[B[p[0]]] = (h[B[p[0]]] || 0) + 1; }); l.push({ u: u, n: n, w: Object.keys(h).reduce((a, o) => a - Math.log10(ways(many[o], h[o])), Math.log10(n)) }); }
        l.sort((a, b) => b.w - a.w).slice(0, UNION).forEach((x) => { if (x.w > 0.5) cut([x.u.map((p) => [p[0], 0])], 'u' + k).forEach((s) => { s.union = true; }); });
      });
      // without those that say nothing (idle: finished, but what the others may do depends on it) and those that another one of the same pieces tells as well
      const seen = {}, good = [], idle = [], old = new Set(cand.map((s) => s.l.join())); (next ? next.good.concat(next.idle) : []).forEach((s) => { if (old.has(s.l.join())) return; const x = size(s.l); if (x) { x.name = s.name + "'"; x.list = []; cand.push(x); } });          // what the next phase looks at has to be right at its start: its labellings count here too
      for (const s of cand) { const key = s.l.join(); if (seen[key]) continue; seen[key] = 1; s.g = goals(s); if (s.n > s.g) good.push(s); else if (s.n > 1 && s.n <= 600) idle.push(s); }
      const pair = (a, b) => { const ix = {}; let k = 0; return a.map((x, i) => { if (x < 0 && b[i] < 0) return -1; const v = (x + 1) * 100 + b[i] + 1; return ix[v] === undefined ? (ix[v] = k++) : ix[v]; }); }, told = (a, b) => { if (kin(a) !== kin(b)) return false; const s = size(pair(a.l, b.l), Math.max(a.n, 2)); return s !== null && s.n === a.n; };
      extra.forEach((s) => { s.g = goals(s); }); const thick = good.concat(extra).filter((s, i, l) => s.n > s.g && !l.slice(0, i).some((o) => o.n === s.n && o.g === s.g && told(o, s)));
      good.sort((a, b) => b.n / b.g - a.n / a.g || b.n - a.n); for (let i = 0; i < good.length; i++) for (let j = good.length - 1; j > i; j--) if (told(good[i], good[j])) good.splice(j, 1);
      for (let i = 0; i < idle.length; i++) if (good.concat(idle.slice(0, i)).some((o) => told(o, idle[i]))) idle.splice(i--, 1); idle.forEach((s) => { s.idle = true; });
      good.forEach((s) => { if (s.list.length > 1 && s.n > 1100) { const h = Math.ceil(s.list.length / 2); s.parts = [s.list.slice(0, h), s.list.slice(h)].map((l) => { const x = size(lab(l.flat())); x.g = goals(x); x.name = s.name; return x; }); } });
      // ties: what two labellings say together is more than what they say alone: [a, b, how much]
      const tie = [], both = good.concat(idle); if (end.length) both.forEach((a, i) => both.slice(i + 1).forEach((b) => {
        if (a.g * b.g > 1e6 || a.g < 2 || b.g < 2) return; const z = zero.length, g = part((x, m) => a.R[x * z + m], (y, m) => b.R[y * z + m], a.g, b.g, z); if (g === 1) return;
        const s = K.u16(a.T, a.n * nm), t = K.u16(b.T, b.n * nm), w = Math.log10((a.n * b.n > 1e6 ? 1 : part((x, m) => s[x * nm + m], (y, m) => t[y * nm + m], a.n, b.n, nm)) / g); if (w > 0.01) tie.push([a, b, w]);
      }));
      both.forEach((s) => { s.R = null; });
      K.e.release(mk); return { mv: mv, end: end, good: good, idle: idle, thick: thick, tie: tie, sum: good.reduce((a, s) => a + digits(s), 0) };
    }

    // the steps from the present group to the solved state; R = the rings that still turn, same = on every axis alike
    const down = (R, same) => {
      const c = same && CHAINS[R.length + (R.includes(0) ? 'o' : '') + (n > 2 * R.length ? '+' : '')]; if (c) { c.forEach((t) => { const l = t.split('/'); go((a, q) => +l[axes.indexOf(a)][R.indexOf(q)]); }); return; }
      set(two, R.slice(0, 1), 1); set(last, R.slice(0, 1), 1); R.slice(1).forEach((r) => axes.forEach((a) => set([a], [r], 1)));
      for (const r of R.slice(1).reverse()) { const end = phase(may(st), []); if (end.sum < 17.5) break; if (!r) set(axes, [0], 0); else { set(two, [r], 0); set(last, [r], 0); } }
      set(axes, R, 0);
    };
    const chain = (f) => { st = {}; steps = []; M.F.f.forEach((l, a) => l.forEach((k) => { st[a + '/' + k] = 2; })); f(); const phases = []; for (let i = steps.length - 1, next = null; i >= 0; i--) phases.unshift(next = phase(steps[i].mv, steps[i].end, next)); return phases; };

    // the tables.  Small labellings are joined, first those that are tied, then all pairs are taken when they fit into the share of the phase; else the tied ones and those that say most, first those of different pieces, a large set by its halves
    const deep = (p) => Math.pow(p.sum / Math.log10(Math.max(2, 0.74 * p.mv.length)), 2);
    const both = (a, b) => { const m = Math.max(...a.l) + 1; return { l: a.l.map((x, i) => (b.l[i] < 0 ? x : b.l[i] + m)), n: a.n * b.n, g: a.g * b.g, name: a.name, kin: a.kin }; }, apart = (a, b) => a.l.every((x, i) => x < 0 || b.l[i] < 0);
    const tied = (p, a, b) => p.tie.reduce((w, t) => w + ((a.of || [a]).includes(t[0]) && (b.of || [b]).includes(t[1]) || (a.of || [a]).includes(t[1]) && (b.of || [b]).includes(t[0]) ? t[2] : 0), 0);
    const join = (p, max) => {
      const l = p.good.concat(p.idle), put = (i, j) => { const s = both(l[i], l[j]); s.idle = l[i].idle && l[j].idle; s.of = (l[i].of || [l[i]]).concat(l[j].of || [l[j]]); l[i] = s; l.splice(j, 1); };
      for (;;) { let b = null; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].n * l[j].n <= max && apart(l[i], l[j])) { const w = tied(p, l[i], l[j]); if (w && (!b || w > b[2])) b = [i, j, w]; } if (!b) break; put(b[0], b[1]); }          // the closest ties first, then the smallest ones
      for (let more = true; more && l.length > 2;) { more = false; l.sort((a, b) => a.n - b.n); for (let i = 0; i < l.length && !more; i++) for (let j = i + 1; j < l.length && !more; j++) if (l[i].n * l[j].n <= max && apart(l[i], l[j])) { put(i, j); more = true; } } return l.sort((a, b) => a.n - b.n);
    };
    const pairs = (p, l) => { const o = []; l.forEach((a, i) => l.slice(i + 1).forEach((b) => { const t = tied(p, a, b), w = (a, b, f) => { if (a.n * b.n <= BIG) o.push({ a: a, b: b, n: a.n * b.n, w: (t ? 100 + t : 0) + f * (digits(a) + digits(b)) * (kin(a) === kin(b) ? 0.6 : 1) }); }; if (a.n * b.n <= BIG) w(a, b, 1); else { (a.parts || []).forEach((x) => w(x, b, 0.8)); (b.parts || []).forEach((x) => w(a, x, 0.8)); } })); return o; };
    // a table that says as much as possible in `cap` entries: labellings of different pieces packed together, those first that say most for their size
    const pack = (p, cap) => {
      const w = (s) => digits(s), l = p.thick.filter((s) => s.n <= cap).sort((a, b) => w(b) / Math.log(b.n) - w(a) / Math.log(a.n)); let best = null;
      for (const s of l) { const t = [s]; let n = s.n, sum = w(s); for (const x of l) if (x !== s && n * x.n <= cap && t.every((y) => apart(x, y))) { t.push(x); n *= x.n; sum += w(x); } if (!best || sum > best.sum) best = { t: t, n: n, sum: sum }; }
      if (!best) return null; const side = [null, null]; for (const s of best.t.sort((a, b) => b.n - a.n)) { const i = !side[0] || side[1] && side[0].n < side[1].n ? 0 : 1, j = side[i] && side[i].n * s.n > LIM ? 1 - i : i; if (side[j] && side[j].n * s.n > LIM) continue; side[j] = side[j] ? both(side[j], s) : s; }
      return { a: side[0], b: side[1], n: side[0].n * (side[1] ? side[1].n : 1), d: best.sum };
    };
    const tables = (p, most) => {
      let left = most, l = null, take = null; const packs = [pack(p, Math.min(BIG, left * 0.45))].filter((t) => t); packs.forEach((t) => { left -= t.n; }); for (const J of [6000, 4000, 3000, 2000, 1300, 800, 500, 300, 150, 60]) { const x = join(p, J), y = pairs(p, x); if (y.length <= MOST && y.reduce((a, q) => a + q.n, 0) <= left) { l = x; take = y; break; } }
      const cov = new Set(), add = (x) => { take.push(x); left -= x.n; cov.add(x.a); cov.add(x.b); }; if (l) take.forEach((x) => { cov.add(x.a); cov.add(x.b); }); else { l = join(p, 600); take = []; const c = pairs(p, l).sort((x, y) => y.w - x.w), fits = (x) => take.length < MOST && x.n <= left; for (const x of c) if (fits(x) && (x.w > 100 || !cov.has(x.a) || !cov.has(x.b))) add(x); for (const x of c) if (fits(x) && !take.includes(x)) add(x); }
      const co = [], id = (s) => { if (!co.includes(s)) co.push(s); return co.indexOf(s); }, used = take.concat(packs).reduce((a, x) => a + x.n, 0), tb = packs.concat(take.sort((x, y) => y.n - x.n)).map((x) => (x.b ? [id(x.a), id(x.b)] : [id(x.a)])); l.forEach((s) => { if (!cov.has(s) && !s.idle && !s.union) tb.push([id(s)]); });          // (a labelling without a table costs only time and memory)
      return { used: used, ph: { mv: p.mv, end: p.end, co: co.map((s) => s.l), tb: tb, work: 2e8 } };
    };
    // the memory: what every phase can use at most; those that need little are served first, the others share the rest
    const recipe = (phases, all) => {
      let room = all, todo = phases.reduce((a, p) => a + deep(p), 0); const ph = []; phases.map((p) => ({ p: p, t: tables(p, all) })).sort((a, b) => a.t.used - b.t.used).forEach((x) => { const share = Math.max(FLOOR, room * deep(x.p) / todo), t = x.t.used <= share ? x.t : tables(x.p, share); room -= t.used; todo -= deep(x.p); ph[phases.indexOf(x.p)] = t.ph; });
      return { ph: ph, keep: ph.map((_, i) => (i === ph.length - 1 ? 1 : 300)), share: ph.map((_, i) => (i === ph.length - 1 ? 2 : 1)) };
    };
    // the way for deep states (many quarter turns): the layers next to those that stand still are frozen one after the other, axis by axis, until only the two outer layers of one side turn on every axis (a block that
    // grows); its steps are small.  Not needed when no more layers than these turn
    const keep = axes.map((a) => [[n - 1, n - 2], [0, 1]].find((p) => p.every((k) => M.F.f[a].includes(k)))), near = (a, k) => Math.min(...Array.from({ length: n }, (_, j) => (M.F.f[a].includes(j) ? n : Math.abs(j - k)))), more = axes.map((a, i) => (keep[i] ? M.F.f[a].filter((k) => !keep[i].includes(k)).sort((x, y) => near(a, x) - near(a, y)) : []));
    const grow = () => {
      for (let j = 0; j < n; j++) axes.forEach((a, i) => {
        const x = more[i][j]; if (x === undefined) return;
        if (i === 2 && j && j === more[i].length - 1) { go((b, _, k) => (b === a && k !== keep[i][1] ? 1 : 2)); go((b) => (b === a ? 1 : 2)); }          // the last layer of a big block in three steps: 16 digits -> 8, 8, 10
        go((b, _, k) => (b === a && k === x ? 0 : 2));
      });
      down([n - 1, n - 3], true);
    };
    const hard = axes.length === 3 && n > 3 && keep.every((x) => x) && more.some((l) => l.length), out = recipe(chain(() => down(rings, axes.length === 3 && axes.every((a) => M.F.f[a].length === M.F.f[axes[0]].length))), hard ? ALL * 0.7 : ALL);
    if (hard) out.giveup = 2400; if (hard && n < 6) { out.giveup = n < 5 ? 1500 : 1100; out.all = 3000; if (n > 4) out.far = 4; out.alt = [Object.assign(recipe(chain(grow), ALL), { early: true })]; }          // (n = 6: the deep chain is too much work for a few seconds)
    return out;
  };
})();
