// Cube - insertion annealing: short plans for turning puzzles of any size, from the turn model alone (no tables of states, no files per puzzle).  A plan starts empty; single turns and short words that move few pieces
// are put in and taken out anywhere, energy = turns + price * wrong pieces (see anneal.c, which does the work: anneal-kern.js, WebAssembly or the same code as plain JavaScript).  Plain script for a worker, the page
// or node, no DOM.  Global: RBAN.
//   E = RBAN.engine(model, o)       model = { d, moves: [{ l, perm }], col, piece, xyz } (as in phase-core.js; any number of slots; xyz only makes it faster).  Makes the library of words.  null when the puzzle does not fit (E.why in RBAN.why): more
//                                   than 255 turns, a kind of pieces with more than 256 positions, a kind that no short word moves.  o.js = the plain JavaScript kernel, o.words = most words (about 250000; when there are more, a part of them is taken)
//   E.solve(col, o)                 (or E.start(col, o).step(ms), in portions) col = colouring of the state; o.ms (2500) time, o.goal (default model.col), o.seed.  Returns { path (indices of model.moves), len, ms, first (ms until the first complete plan) } or null
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()); let MOD = null;
  function kernel(js) {
    const src = root.RBANK; let e = null;
    if (!js && typeof WebAssembly !== 'undefined') { try { if (!MOD) { const bin = typeof atob === 'function' ? atob(src.wasm) : Buffer.from(src.wasm, 'base64').toString('binary'), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); MOD = new WebAssembly.Module(u); } e = new WebAssembly.Instance(MOD, {}).exports; } catch (x) { e = null; } }
    const wasm = !!e; if (!e) e = src.js(); const K = { e: e, wasm: wasm, u8: (p, n) => new Uint8Array(e.memory.buffer, p, n), u16: (p, n) => new Uint16Array(e.memory.buffer, p, n) };
    K.put = (a, T) => { const p = e.an_alloc(a.length * T.BYTES_PER_ELEMENT + 16); if (!p) throw new Error('out of memory'); new T(e.memory.buffer, p, a.length).set(a); return p; }; return K;
  }
  // The model by pieces: kinds (orbits of the places); every place gets one index per orientation of its piece, numbered so that a turn maps (place, o) to (place', o + t).  full[i] = all slots of the place in rigid order as
  // seen from that orientation: a piece looks right when all its colours do.  Kinds whose pieces all look alike in every way are left out
  function reduce(m) {
    const d = m.d, perm = m.moves.map((q) => q.perm), nm = perm.length, pc = new Map(), slots = [], plc = new Int32Array(d); for (let s = 0; s < d; s++) { const k = m.piece ? m.piece[s] : s; if (!pc.has(k)) { pc.set(k, slots.length); slots.push([]); } plc[s] = pc.get(k); slots[plc[s]].push(s); }
    for (const p of perm) { const h = new Uint8Array(d); for (let s = 0; s < d; s++) { if (h[p[s]]) return { why: 'a turn that is no permutation' }; h[p[s]] = 1; } }
    const np = slots.length, list = new Array(np).fill(null), kinds = [], full = [], idx = new Int32Array(d).fill(-1);
    for (let q0 = 0; q0 < np; q0++) {
      if (list[q0]) continue; const n = slots[q0].length, todo = [q0], H = new Map(), id = slots[q0].map((_, i) => i), add = (p) => { const k = p.join(); if (H.has(k)) return false; H.set(k, p); return true; }; list[q0] = slots[q0].slice(); add(id); let moved = false;
      for (let h = 0; h < todo.length; h++) for (let v = 0; v < nm; v++) { const p = perm[v], L = list[todo[h]], im = L.map((s) => p[s]), q = plc[im[0]]; if (im[0] !== L[0]) moved = true; if (!list[q]) { list[q] = im; todo.push(q); continue; } const pos = im.map((s) => list[q].indexOf(s)); if (pos.indexOf(-1) >= 0) return { why: 'pieces that change' }; add(pos); }
      if (!moved && H.size === 1) continue; const first = m.col[slots[q0][0]]; if (todo.every((q) => slots[q].every((s) => m.col[s] === first))) continue;
      for (let more = true; more;) { more = false; const a = [...H.values()]; if (a.length > 60) return { why: 'orientations' }; for (const x of a) for (const y of a) if (add(x.map((v) => y[v]))) more = true; }
      const M = H.size, order = (a) => { let o = 0, x = id; do { x = x.map((v) => a[v]); o++; } while (x.some((v, i) => v !== i)); return o; }, gen = [...H.values()].find((a) => order(a) === M); if (!gen) return { why: 'orientations' };
      const rs = id.find((i) => { const s = new Set(); let x = i; for (let o = 0; o < M; o++) { s.add(x); x = gen[x]; } return s.size === M; }); if (rs === undefined) return { why: 'orientations' };
      if (todo.length * M > 256) return { why: 'too many places of one kind' }; todo.sort((a, b) => a - b); const k0 = full.length;
      for (const q of todo) { let cur = id; for (let o = 0; o < M; o++) { const f = id.map((i) => list[q][cur[(rs + i) % n]]); idx[f[0]] = full.length; full.push(f); cur = cur.map((v) => gen[v]); } } kinds.push({ at: k0, n: todo.length * M, M: M });
    }
    const nt = full.length, P = new Uint16Array(nm * nt); for (let v = 0; v < nm; v++) for (let t = 0; t < nt; t++) { const y = idx[perm[v][full[t][0]]]; if (y < 0) return { why: 'orientations' }; P[v * nt + t] = y; }
    for (const k of kinds) if (k.M > 1) for (let v = 0; v < nm; v++) for (let t = k.at; t < k.at + k.n; t += k.M) { const y = P[v * nt + t], b = y - (y - k.at) % k.M; for (let o = 1; o < k.M; o++) if (P[v * nt + t + o] !== b + (y - b + o) % k.M) return { why: 'orientations' }; }
    const kindOf = new Uint8Array(nt); kinds.forEach((k, i) => kindOf.fill(i, k.at, k.at + k.n)); const place = new Map(); for (const k of kinds) for (let t = k.at; t < k.at + k.n; t += k.M) for (const x of full[t]) place.set(x, t); return { nt: nt, kinds: kinds, full: full, perm: P, kindOf: kindOf, idx: idx, place: place };
  }
  // Rotations of the whole puzzle that map slots onto slots and turns onto turns (from m.xyz = place and normal of every slot): the rotation of a turn, applied to all slots, for as many layers as it takes, and everything
  // they generate.  -> [{ sp (slot -> slot), mp (turn -> turn) }], the first one is the identity; only that when there are no places or they do not fit
  function rotations(m) {
    const X = m.xyz, d = m.d, nm = m.moves.length, id = Array.from({ length: d }, (_, i) => i), one = [{ sp: id, mp: m.moves.map((_, i) => i) }]; if (!X || X.length !== d) return one;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.sqrt(dot(a, a)), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const grid = new Map(), cell = (v, q) => (Math.floor(v[0] * 100) + (q & 1)) * 4000003 + (Math.floor(v[1] * 100) + (q >> 1 & 1)) * 2003 + Math.floor(v[2] * 100) + (q >> 2); for (let i = 0; i < d; i++) for (let q = 0; q < 8; q++) { const k = cell(X[i].map((x, j) => (j < 3 ? x - 0.005 : x)), q); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
    const near = (p, n) => { for (const j of grid.get(cell(p, 0)) || []) { const q = X[j]; if (Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 3e-3 && n[0] * q[3] + n[1] * q[4] + n[2] * q[5] > 0.99) return j; } return -1; };
    const h = (p) => { let x = 0; for (let i = 0; i < p.length; i++) x = (Math.imul(x, 1000003) + p[i]) | 0; return x; }, idx = new Map(m.moves.map((q, i) => [h(q.perm), i])), moved = (sp) => { const r = new Array(d), mp = []; for (const q of m.moves) { for (let x = 0; x < d; x++) r[sp[x]] = sp[q.perm[x]]; const t = idx.get(h(r)); if (t === undefined) return null; mp.push(t); } return mp; };
    const gens = [], seen = new Set(), axes = [], all = one, have = new Set([one[0].mp.join()]); for (const q of m.moves) {          // one turn of every layer: its axis from the track of the farthest slot, its angle, then all slots
      if (seen.has(q.l)) continue; seen.add(q.l); if (all.length > 59 || axes.length > 7) break; const p = q.perm; let i = -1, r = 0; for (let s = 0; s < d; s++) if (p[s] !== s) { const v = len(sub(X[p[s]], X[s])); if (v > r + 1e-6) { r = v; i = s; } } if (i < 0) continue;
      const a = X[i], b = X[p[i]], c = X[p[p[i]]]; let ax = cross(sub(b, a), sub(c, b)); if (len(ax) < 1e-6) { ax = [0, 0, 0]; for (let s = 0; s < d; s++) if (p[s] !== s) { const v = [0, 1, 2].map((j) => X[s][j] + X[p[s]][j]); if (len(v) > len(ax) + 1e-6) ax = v; } } const l = len(ax); if (l < 1e-6) continue; ax = ax.map((x) => x / l); if (axes.some((x) => Math.abs(dot(x, ax)) > 0.9999)) continue; axes.push(ax); const f = (v) => sub(v, ax.map((x) => x * dot(v, ax))), u = f(a), w = f(b), C = dot(u, w) / (len(u) * len(w)), S = dot(cross(u, w), ax) / (len(u) * len(w));
      const R = (v) => { const k = dot(ax, v), z = cross(ax, v); return [0, 1, 2].map((j) => v[j] * C + z[j] * S + ax[j] * k * (1 - C)); }, sp = X.map((v) => near(R(v), R(v.slice(3)))); if (sp.indexOf(-1) >= 0 || new Set(sp).size !== d) continue; const mp = moved(sp); if (!mp || have.has(mp.join())) continue; gens.push({ sp: sp, mp: mp });
      for (let i = 0; i < all.length && all.length < 200; i++) for (const g of gens) { const y = all[i].mp.map((x) => g.mp[x]), k = y.join(); if (!have.has(k)) { have.add(k); all.push({ sp: all[i].sp.map((x) => g.sp[x]), mp: y }); } }
    }
    return all;
  }
  // a rotation of the puzzle (slots sp) on the indices of the reduced model, written to si from `at`.  It may carry the slot that stands for a piece to another slot of the piece at the new place (a piece with four stickers that the turns
  // give two orientations only): then the slots of the whole kind are matched in another order, the same one everywhere.  false = no such order
  function onIndex(R, sp, si, at) {
    for (const K of R.kinds) {
      let ord = null; const M = K.M; for (let t = K.at; t < K.at + K.n; t++) {
        const f = R.full[t].map((x) => sp[x]), n = f.length; let r = R.place.get(f[0]); if (r === undefined) return false; let hit = -1;
        if (!ord) { let b = -1; for (let o = 0; o < M; o++) { const w = R.full[r + o]; if (w[0] === f[0]) { b = r + o; break; } } if (b < 0) b = r; ord = f.map((x) => R.full[b].indexOf(x)); if (ord.includes(-1)) return false; hit = b; }
        else for (let o = 0; o < M && hit < 0; o++) { const w = R.full[r + o]; let ok = true; for (let i = 0; i < n && ok; i++) ok = w[ord[i]] === f[i]; if (ok) hit = r + o; }
        if (hit < 0) return false; si[at + t] = hit; } }
    return true;
  }
  // Some turns carry whole sets of places: a quarter turn of a middle layer brings the pieces of two opposite sides to the other two, and no short word takes that back, because words work inside the sets only.  The signs and
  // twists that the kernel counts (an_rest) do not show it, so the search would stand before a layer that is turned as a whole.  Every such yes / no question (is the permutation of the sets odd?) becomes a small piece of its own
  // that is turned over by the turns that change the answer: it looks wrong from the start, and the skeleton of single turns puts it right.  -> [{ t: per turn 0 / 1, st(col): the answer for a state, -1 = a piece is unknown }]
  function hidden(m, R) {
    const nm = m.moves.length, nt = R.nt, F = [], basis = [], key = (t, col) => R.kindOf[t] + ':' + R.full[t].map((s) => col[s]).join(), homes = new Map(); for (let t = 0; t < nt; t++) { const k = key(t, m.col); if (!homes.has(k)) homes.set(k, []); homes.get(k).push(t); }
    const fresh = (t) => { let x = t.slice(); for (const b of basis) if (x[b.at]) x = x.map((v, i) => v ^ b.v[i]); const at = x.indexOf(1); if (at < 0) return false; basis.push({ at: at, v: x }); return true; }, sign = (p) => { const see = new Uint8Array(p.length); let s = 0; for (let i = 0; i < p.length; i++) if (!see[i]) { let l = 0; for (let x = i; !see[x]; x = p[x]) { see[x] = 1; l++; } s ^= (l - 1) & 1; } return s; };
    for (const pass of [0, 1]) for (const K of R.kinds) {          // first what the kernel knows already: the signs of the places and of their orientations
      const n = K.n, at = K.at, mv = (v, i) => R.perm[v * nt + at + i] - at, systems = new Map(), join = (pairs) => {          // the finest sets of places that all turns carry as a whole and that hold these pairs together
        const up = Array.from({ length: n }, (_, i) => i), root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, todo = pairs.slice(); while (todo.length) { const [a, b] = todo.pop(), x = root(a), y = root(b); if (x === y) continue; up[x] = y; for (let v = 0; v < nm; v++) todo.push([mv(v, a), mv(v, b)]); }
        const id = new Map(), l = new Array(n); for (let i = 0; i < n; i++) { const r = root(i); if (!id.has(r)) id.set(r, id.size); l[i] = id.get(r); } return { l: l, k: id.size }; };
      const add = (s) => { const k = s.l.join(); if (s.k > 1 && !systems.has(k)) systems.set(k, s); }; add({ l: Array.from({ length: n }, (_, i) => i), k: n }); add({ l: Array.from({ length: n }, (_, i) => Math.floor(i / K.M)), k: n / K.M }); if (pass && n <= 64) for (let y = 1; y < n; y++) add(join([[0, y]]));
      for (let more = pass > 0, r = 0; more && r < 4; r++) { more = false; const L = [...systems.values()], c = systems.size; if (L.length > 40) break; for (const a of L) for (const b of L) { if (a === b || a.k > 24 || b.k > 24) continue; const pr = [], fa = [], fb = []; for (let i = 0; i < n; i++) { if (fa[a.l[i]] === undefined) fa[a.l[i]] = i; else pr.push([fa[a.l[i]], i]); if (fb[b.l[i]] === undefined) fb[b.l[i]] = i; else pr.push([fb[b.l[i]], i]); } add(join(pr)); } more = systems.size > c; }
      for (const s of systems.values()) {
        const own = s.k < n / K.M || (s.k < n && s.k !== n / K.M); if (own !== pass > 0) continue; const rep = []; for (let i = 0; i < n; i++) if (rep[s.l[i]] === undefined) rep[s.l[i]] = i; const t = Array.from({ length: nm }, (_, v) => sign(rep.map((i) => s.l[mv(v, i)]))); if (!pass) { fresh(t); continue; }
        const bl = new Map(); let ok = true; for (const [k, l] of homes) { const x = l.filter((i) => i >= at && i < at + n).map((i) => s.l[i - at]); if (!x.length) continue; if (x.some((y) => y !== x[0])) { ok = false; break; } bl.set(k, x[0]); } if (!ok || !fresh(t)) continue;          // (pieces that look the same in different sets can change places: then the question does not count)
        F.push({ t: t, st: (col) => { const p = new Array(s.k); for (let i = 0; i < n; i++) { const h = bl.get(key(at + i, col)); if (h === undefined) return -1; p[h] = s.l[i]; } return sign(p); } });
      }
    }
    return F;
  }
  // the model with these pieces, its rotations (a rotation carries the questions along) and the colours of a state in it; null: there are none
  function extend(m, R) {
    const F = hidden(m, R), d = m.d, n = F.length, nm = m.moves.length; if (!n) return null; const top = (a) => a.reduce((x, y) => Math.max(x, y), 0) + 1, c0 = top(m.col), p0 = top(m.piece), two = (b) => F.flatMap((_, i) => (b[i] ? [2 * i + 1, 2 * i] : [2 * i, 2 * i + 1]));
    const model = { d: d + 2 * n, col: Array.from(m.col).concat(two([]).map((x) => c0 + x)), piece: Array.from(m.piece).concat(two([]).map((x) => p0 + (x >> 1))), moves: m.moves.map((q, v) => ({ l: q.l, perm: Array.from(q.perm).concat(two(F.map((f) => f.t[v])).map((x) => d + x)) })) };
    const sym = rotations(m).map((y) => { const sp = Array.from(y.sp); for (const f of F) { const t = new Array(nm); for (let v = 0; v < nm; v++) t[y.mp[v]] = f.t[v]; const k = t.join(''), j = F.findIndex((g) => g.t.join('') === k); if (j < 0) return null; sp.push(d + 2 * j, d + 2 * j + 1); } return { sp: sp, mp: y.mp }; }).filter((y) => y);
    return { model: model, sym: sym, col: m.col, add: (col) => { const b = F.map((f) => f.st(col)); return b.includes(-1) ? null : Array.from(col).concat(two(b).map((x) => c0 + x)); } };
  }
  function engine(m, o) {
    o = o || {}; const t0 = now(), nm = m.moves.length, fail = (w) => { RBAN.why = w; return null; }; if (nm > 255) return fail('too many turns'); let R = reduce(m); if (R.why) return fail(R.why); if (!R.nt) return fail('nothing to solve'); const X = o.hidden === false ? null : extend(m, R); if (X) { m = X.model; R = reduce(m); if (R.why) return fail(R.why); }
    const ls = [...new Set(m.moves.map((q) => q.l))], nl = ls.length, lay = Uint8Array.from(m.moves, (q) => ls.indexOf(q.l)), nt = R.nt, row = (a) => R.perm.subarray(a * nt, a * nt + nt), mul = new Int16Array(nm * nm).fill(-2), comm = new Uint8Array(nl * nl), rep = ls.map((_, l) => lay.indexOf(l)); if (nl > 255) return fail('too many layers');
    const by = ls.map(() => []); for (let v = 0; v < nm; v++) by[lay[v]].push(v);
    for (const g of by) for (const a of g) for (const b of g) { const p = row(a), q = row(b); let r = -2; const eq = (f) => { for (let x = 0; x < nt; x++) if (q[p[x]] !== f(x)) return false; return true; }; if (eq((x) => x)) r = -1; else for (const c of g) { const w = row(c); if (eq((x) => w[x])) { r = c; break; } } mul[a * nm + b] = r; }
    for (let a = 0; a < nl; a++) for (let b = 0; b < nl; b++) { if (a === b) continue; const p = row(rep[a]), q = row(rep[b]); let ok = 1; for (let x = 0; x < nt && ok; x++) if (q[p[x]] !== p[q[x]]) ok = 0; comm[a * nl + b] = ok; }
    // classes: two pieces that look the same are the same
    const cm = new Map(), classes = (col, to, fixed) => { for (let t = 0; t < nt; t++) { const f = R.full[t]; let k = R.kindOf[t] + ''; for (let i = 0; i < f.length; i++) k += ',' + col[f[i]]; let c = cm.get(k); if (c === undefined) { if (fixed) return false; cm.set(k, (c = cm.size)); } to[t] = c; } return true; }, g0 = new Uint16Array(nt); classes(m.col, g0);
    const K = kernel(o.js), e = K.e, nc = cm.size, nk = R.kinds.length;
    if (!e.an_model(nk, K.put(R.kinds.map((k) => k.at).concat(nt), Uint32Array), K.put(R.kinds.map((k) => k.M), Uint32Array), K.put(new Float32Array(nk), Float32Array), nm, nl, K.put(R.perm, Uint16Array), K.put(lay, Uint8Array), K.put(mul, Int16Array), K.put(comm, Uint8Array), nc)) return fail('model');
    const Y = o.sym === false ? [] : X ? X.sym : rotations(m), sm = new Uint8Array(Y.length * nm), si = new Uint16Array(Y.length * nt); let ny = 0; for (const y of Y) if (onIndex(R, y.sp, si, ny * nt)) sm.set(y.mp, ny++ * nm); e.an_sym(ny, K.put(sm, Uint8Array), K.put(si, Uint16Array));
    const nw = e.an_build(o.wide || 24, 1, o.words || 250000); if (nw <= 0) return fail(nw ? 'out of memory' : 'no words'); for (let k = 0; k < nk; k++) if (e.an_pure(k) > 900 && R.kinds[k].n > 2) return fail('no words for the kind ' + R.kinds[k].n / R.kinds[k].M + 'x' + R.kinds[k].M); const mark = e.an_mark();
    const E = { words: nw, pieces: R.kinds.reduce((a, k) => a + k.n / k.M, 0), kinds: R.kinds.map((k, i) => ({ n: k.n / k.M, M: k.M, moves: e.an_pure(i), w: +e.an_weight(i).toFixed(2) })), ms: now() - t0, rotations: ny, wasm: K.wasm, bytes: () => e.memory.buffer.byteLength };
    (o.sched || []).forEach((v, i) => e.an_sched(i, v[0], v[1], v[2]));          // price of a wrong piece and temperature over the time (default in the kernel)
    // E.start(col, o) -> { step(ms) -> undefined (goes on) | result | null (stuck) }: the same search in portions, for a worker that has to look at its messages in between
    E.start = (col, q) => {
      q = q || {}; let used = 0; const ms = q.ms || 2500, ex = q.ex === undefined ? 0.15 : q.ex, goal = X ? X.add(q.goal || X.col) : q.goal || m.col, np = R.kinds.reduce((a, k) => a + k.n / k.M, 0), maxL = q.maxLen || Math.min(6000, 600 + np * 12); e.an_release(mark); if (!e.an_setup(maxL, q.seed || 1)) return null;
      if (X) col = X.add(col); const c = new Uint16Array(nt), g = new Uint16Array(nt); if (!goal || !col || !classes(goal, g, true) || !classes(col, c, true)) return null; K.u16(e.an_goal(), nt).set(g); K.u16(e.an_c0(), nt).set(c); e.an_begin(0, 0);
      let first = -1; const n = K.wasm ? 200 : 40, lim = q.max || ms * 3, soon = q.give ? ms * q.give : lim;          // (the course of the search is in the kernel: an_part)
      const end = () => {          // every answer is played back on the colours
        const len = e.an_best(); if (len < 0) { E.left = R.kinds.map((k, i) => e.an_left(i)); E.odd = e.an_rest(); return null; } const path = Array.from(K.u8(e.an_bpath(), len)); let z = Array.from(col); for (const v of path) { const p = m.moves[v].perm, y = new Array(z.length); for (let s = 0; s < y.length; s++) y[p[s]] = z[s]; z = y; } for (let s = 0; s < z.length; s++) if (z[s] !== goal[s]) return null;
        return { path: path, len: len, ms: used, first: first };
      };
      return { step: (d) => { const t0 = now(), u0 = used; do { if (e.an_best() >= 0 ? used >= Math.min(ms * 1.2, e.an_end()) : used >= soon) return end(); e.an_part(n, used, ms, ex); used = u0 + now() - t0; if (first < 0 && e.an_best() >= 0) first = used; } while (used - u0 < d); return undefined; } };
    };
    // can the turns solve this state at all?  (after ways back from a jumbled shape often not)  The kernel answers from the signs and the sums of twists, without a search
    E.can = (col) => !!E.start(col, { maxLen: 64 }) && e.an_rest() < 255;
    E.solve = (col, q) => { const x = E.start(col, q); if (!x) return null; for (;;) { const r = x.step(1e9); if (r !== undefined) return r; } };
    return E;
  }
  const RBAN = (root.RBAN = { engine: engine, reduce: reduce, rotations: rotations, why: '' });
})(typeof window !== 'undefined' ? window : globalThis);
