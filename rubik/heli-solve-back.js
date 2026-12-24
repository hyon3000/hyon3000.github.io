// A long way back from a jumbled state to the lattice is made short (heli-solve-ways.js: shapes, table near the lattice); and the last reserve: the turns that have been made are such a way (HWAYS.trail).
// Only the SHAPE counts, as in heli-solve-ways.js: which places are taken, and between which stops every plane stands.  Of every state on the way all shapes within two turns are listed; where the lists of two states meet there
// is a shortcut of at most four turns.  One pass finds the shortest combination of all shortcuts and takes one of several equally short ones by lot: the detours without a gain open new shortcuts for the next pass.  A way of
// 100 turns gets as short as 15 to 40 within some dozen passes.  Limited by the work, not by the time.
//   HWAYS.shorten(B, T, x, way, { work, enough, sure, legal }) -> { best: turns, in: [{ m: turns up to a shape of the table T, d: turns from there on }, ...], ways: [{ m: turns to the lattice, y: the state there }, ...] },
//     shortest first, or null; x = state { v, u, g }, way = turns [plane, stop from, stop to] from x to the lattice.  sure: only exactly equal states are joined (every piece counts), so every way ends where `way` ends;
//     legal(y, turn) -> may the engine make this turn (contact rule)
(function (root) {
  'use strict';
  const W = root.HWAYS, H = root.HELI; if (!W) return;
  const TAU = 2 * Math.PI, norm = (a) => { a %= TAU; if (a > Math.PI + 1e-9) a -= TAU; if (a <= -Math.PI + 1e-9) a += TAU; return a; }, mix = (x) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return x ^ (x >>> 16); };
  // turns as one number, plane * 256 + angle (index into B.dl): the same whatever stop the plane stands at.  to[plane, stop, angle] = the stop after the turn, inv[angle] = the angle back
  function codes(B) {
    if (B.code) return B.code; const { np, ns, nd } = B, to = new Int16Array(np * ns * nd).fill(-1), inv = new Int16Array(nd); for (let p = 0; p < np; p++) for (let s = 0; s < B.stops[p].length; s++) for (let t = 0; t < B.stops[p].length; t++) to[(p * ns + s) * nd + B.di[(p * ns + s) * ns + t]] = t;
    for (let d = 0; d < nd; d++) inv[d] = B.dl.findIndex((a) => Math.abs(norm(a + B.dl[d])) < 1e-6); return (B.code = { to: to, inv: inv });
  }
  const code = (B, [p, s, t]) => p * 256 + B.di[(p * B.ns + s) * B.ns + t], undo = (B, c) => (c & ~255) | codes(B).inv[c & 255];
  function turn(B, y, c) {          // the state after a turn; null: a piece blocks the plane
    const p = c >> 8, t = codes(B).to[(p * B.ns + y.g[p]) * B.nd + (c & 255)], w = p >> 5, b = p & 31; if (t < 0) return null; for (let i = 0; i < B.N; i++) if (B.cut[y.v[i] * B.nw + w] >> b & 1) return null; return W.step(B, y, [p, y.g[p], t]);
  }
  const home = (B, y) => { for (let i = 0; i < B.N; i++) if (!B.lat[y.v[i]]) return false; return true; }, same = (a, b) => { for (let i = 0; i < a.u.length; i++) if (a.u[i] !== b.u[i]) return false; for (let i = 0; i < a.g.length; i++) if (a.g[i] !== b.g[i]) return false; return true; };
  function sum(B, l, g, k, h) { let a = 0, b = 0; for (let i = 0; i < B.N; i++) { const z = l[i] * 2048 + k * i; a = (a + mix(z + 1000003)) | 0; b = (b + mix(z + 7000009)) | 0; } for (let p = 0; p < B.np; p++) { a = (a + B.Z1[p * B.ns + g[p]]) | 0; b = (b + B.Z2[p * B.ns + g[p]]) | 0; } h[0] = a; h[1] = b; return h; }
  const name = (B, y) => sum(B, y.u, y.g, 1, [0, 0]).join();          // the name of a state (every piece counts)
  // the shapes within two turns of a state: { n, a, b: hash sums, c1, c2: the turns (-1: none), n1: the first n1 are at most one turn away }.  Kept for the next passes (most states stay on the way).  sure: the sums tell every piece apart
  function tube(B, y, C) {
    const N = B.N, np = B.np, ns = B.ns, h = [0, 0], id = sum(B, C.sure ? y.u : y.v, y.g, C.sure ? 1 : 0, h).join(), old = C.map.get(id); if (old) return old;
    let cap = 4096, n = 0, a = new Int32Array(cap), b = new Int32Array(cap), c1 = new Int32Array(cap), c2 = new Int32Array(cap); const M = C.M1, L = C.M2, v = C.v, u = C.u, g = C.g, K = codes(B);
    const put = (x, z, i, j) => { if (n === 65535) return; if (n === cap) { cap *= 2; const w = (o) => { const r = new Int32Array(cap); r.set(o); return r; }; a = w(a); b = w(b); c1 = w(c1); c2 = w(c2); } a[n] = x; b[n] = z; c1[n] = i; c2[n++] = j; };
    const each = (M, h0, h1, not, c) => { for (let p = 0; p < np; p++) { const k = M.n[p]; if (k <= 0 || p === not) continue; const s = g[p], l = B.stops[p].length, o = p * N; for (let t = 0; t < l; t++) {          // every turn of every plane that is free: the sums change by the pieces that it moves
      if (t === s) continue; const d = B.di[(p * ns + s) * ns + t]; let x = (h0 + B.Z1[p * ns + t] - B.Z1[p * ns + s]) | 0, z = (h1 + B.Z2[p * ns + t] - B.Z2[p * ns + s]) | 0;
      if (C.sure) for (let i = 0; i < k; i++) { const j = M.l[o + i], e = u[j] * 2048 + j, f = W.carry(B, u[j], p, d) * 2048 + j; x = (x + mix(f + 1000003) - mix(e + 1000003)) | 0; z = (z + mix(f + 7000009) - mix(e + 7000009)) | 0; } else for (let i = 0; i < k; i++) { const e = v[M.l[o + i]], f = W.next(B, e, p, d); x = (x + B.z1[f] - B.z1[e]) | 0; z = (z + B.z2[f] - B.z2[e]) | 0; }
      if (c < 0) put(x, z, p * 256 + d, -1); else put(x, z, c, p * 256 + d); } C.work += k * (l - 1); } };
    v.set(y.v); u.set(y.u); g.set(y.g); W.scan(B, v, 0, M); if (!C.sure) W.sums(B, v, g, h); put(h[0], h[1], -1, -1); each(M, h[0], h[1], -1, -1); const n1 = n; C.work += 2 * N;
    for (let e = 1; e < n1; e++) { const p = c1[e] >> 8, d = c1[e] & 255, k = M.n[p], o = p * N; for (let i = 0; i < k; i++) { const j = M.l[o + i]; v[j] = W.next(B, y.v[j], p, d); if (C.sure) u[j] = W.carry(B, y.u[j], p, d); } g[p] = K.to[(p * ns + y.g[p]) * B.nd + d]; W.scan(B, v, 0, L); C.work += 2 * N; each(L, a[e], b[e], p, c1[e]); for (let i = 0; i < k; i++) { const j = M.l[o + i]; v[j] = y.v[j]; u[j] = y.u[j]; } g[p] = y.g[p]; }
    const T = { n: n, n1: n1, a: a.slice(0, n), b: b.slice(0, n), c1: c1.slice(0, n), c2: c2.slice(0, n) }; C.size += n; if (C.size > 4e6) { C.map.clear(); C.size = n; } C.map.set(id, T); return T;
  }
  // One pass.  R = { y: states, c: turns between them } -> the new way, not longer (one of the shortest); null: it could not be made.  C = what is kept from pass to pass
  function pass(B, R, C, legal) {
    const K = R.c.length, nodes = [], ts = []; let all = 0; for (let j = 0; j <= K; j++) { ts.push(tube(B, R.y[j], C)); all += ts[j].n; }
    let lg = 12; while (1 << lg < 2 * all + 2) lg++; if (!C.t || C.t.length < 4 << lg) C.t = new Int32Array(4 << lg); const Q = C.t, mask = (Q.length >> 2) - 1; Q.fill(0);          // shape -> its two sums, node + 1 and the place in the list of this node (16 bits each), turns up to it
    const find = (a, b) => { let s = (a ^ (a >>> 15)) & mask; while (Q[4 * s + 2] && (Q[4 * s] !== a || Q[4 * s + 1] !== b)) s = (s + 1) & mask; return 4 * s; };
    const go = (y, m) => { for (const c of m) { if (legal && !legal(y, c)) return null; y = turn(B, y, c); if (!y) return null; } return y; };
    const add = (y, d, up, m, j) => {          // the state y, reached with d turns: it is entered at every shape around it
      const T = B.own && !C.sure && !same(y, R.y[j]) ? tube(B, y, C) : ts[j]; nodes.push({ y: y, d: d, up: up, m: m, T: T }); const e = nodes.length; C.work += T.n; for (let i = 0; i < T.n; i++) {
        const a = T.a[i], b = T.b[i], c = d + (i ? i < T.n1 ? 1 : 2 : 0), s = find(a, b); if (Q[s + 2] && (Q[s + 3] < c || (Q[s + 3] === c && C.lot() < 0.5))) continue; Q[s] = a; Q[s + 1] = b; Q[s + 2] = e << 16 | i; Q[s + 3] = c; } return nodes[e - 1]; };
    let A = add(R.y[0], 0, null, [], 0), E = A;          // A: the shortest way to this shape, E: to exactly this state of the old way (always possible)
    for (let j = 1; j <= K; j++) {
      const T = ts[j], no = new Set(); let got = null, m = null, up = null, d = 0; C.work += T.n; for (let n = 0; n < 12 && !got; n++) {
        let k = -1, q = 0, z = 1; d = A.d + 1; if (no.has(-1)) d = E.d + 1; for (let i = 0; i < T.n; i++) { const s = find(T.a[i], T.b[i]); if (!Q[s + 2]) continue; const c = Q[s + 3] + (i ? i < T.n1 ? 1 : 2 : 0); if (c > d || (c === d && C.lot() * ++z >= 1) || no.has(i)) continue; if (c < d) { d = c; z = 1; } k = i; q = s; }
        if (k < 0) { if (no.has(-1)) break; up = A; m = [R.c[j - 1]]; } else { up = nodes[(Q[q + 2] >>> 16) - 1]; const u = up.T, i = Q[q + 2] & 65535; m = []; if (u.c1[i] >= 0) m.push(u.c1[i]); if (u.c2[i] >= 0) m.push(u.c2[i]); if (T.c2[k] >= 0) m.push(undo(B, T.c2[k])); if (T.c1[k] >= 0) m.push(undo(B, T.c1[k])); } got = go(up.y, m); if (!got) { no.add(k); C.stuck++; }
      }
      const old = E; if (!got) { E = A = add(R.y[j], old.d + 1, old, [R.c[j - 1]], j); continue; }          // (every other way is blocked: the old one up to here)
      A = add(got, d, up, m, j); E = same(got, R.y[j]) ? A : { y: R.y[j], d: old.d + 1, up: old, m: [R.c[j - 1]], T: ts[j] };
    }
    const l = []; for (let q = A; q; q = q.up) l.unshift(...q.m); return line(B, R.y[0], l, C.all);
  }
  // turns -> { y, c }: the turns of one plane that follow each other are added up; ends with the first state on the lattice (all: goes on to the end)
  function line(B, x, l, all) {
    const c = [], K = codes(B), g = Array.from(x.g), at = (p, s, z) => K.to[(p * B.ns + s) * B.nd + z]; for (const q of l) { const p = q >> 8, t = at(p, g[p], q & 255), z = c[c.length - 1]; if (z !== undefined && z >> 8 === p) { c.pop(); const s = at(p, g[p], K.inv[z & 255]); if (s !== t) c.push(p * 256 + B.di[(p * B.ns + s) * B.ns + t]); } else c.push(q); g[p] = t; }
    const y = [x]; for (let i = 0; i < c.length; i++) { if (!all && home(B, y[i])) { c.length = i; break; } const z = turn(B, y[i], c[i]); if (!z) return null; y.push(z); } return { y: y, c: c };
  }
  const plain = (B, R) => R.c.map((c, i) => [c >> 8, R.y[i].g[c >> 8], R.y[i + 1].g[c >> 8]]);
  function shorten(B, T, x, way, o) {
    let s = 12345; const C = { sure: !!o.sure, all: !!o.all, map: new Map(), size: 0, work: 0, stuck: 0, M1: W.scanner(B), M2: W.scanner(B), v: new Int32Array(B.N), u: new Int32Array(B.N), g: new Uint8Array(B.np), lot: () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return ((s >>> 8) & 0xffff) / 65536; } }, t0 = Date.now();
    let R = line(B, x, way.map((m) => code(B, m)), o.all), idle = 0, i = 0; if (!R) return null; const found = new Map(), note = (R) => { const y = R.y[R.c.length], k = name(B, y), e = found.get(k); if (!e || e.c.length > R.c.length) found.set(k, R); }; note(R);
    for (; i < (o.passes || 200) && idle < (o.idle || 25) && C.work < (o.work || 1e9) && R.c.length > 1; i++) { const S = pass(B, R, C, o.legal); if (!S || S.c.length > R.c.length || (o.legal && !S.c.every((c, j) => o.legal(S.y[j], c)))) { idle++; continue; } idle = S.c.length < R.c.length ? 0 : idle + 1; R = S; note(R); if (o.log) console.log('pass', i, 'turns', R.c.length, 'work', C.work, 'lists', C.map.size, C.size, 'stuck', C.stuck, 'ends', found.size, 'ms', Date.now() - t0); }
    const best = R.c.length, h = [0, 0], ways = [...found.values()].sort((a, b) => a.c.length - b.c.length).slice(0, o.enough || 50), cut = (R, m) => { for (let i = 0; i < m.length; i++) { W.sums(B, R.y[i].v, R.y[i].g, h); const d = W.look(T, h[0], h[1]); if (d) return { m: m.slice(0, i), d: d - 1 }; } return { m: m, d: 0 }; };
    const l = ways.map((R) => ({ m: plain(B, R), y: R.y[R.c.length], R: R })), into = T ? l.map((e) => cut(e.R, e.m)).sort((a, b) => a.m.length + a.d - b.m.length - b.d) : null; return { best: into ? into[0].m.length + into[0].d : best, in: into, ways: l, passes: i, work: C.work, stuck: C.stuck };
  }
  // ---- the turns that have been made
  // hist = the turns since the puzzle was new, oldest first, as [plane, angle] -> { way: the turns that lead back from x, [plane, stop from, stop to], lat: so many of them lead to the first lattice state, y: the states on the way }; null: they do not lead to the lattice
  function trail(B, x, hist) {
    const l = []; for (let i = hist.length - 1; i >= 0; i--) { const [p, a] = hist[i], d = B.dl.findIndex((z) => Math.abs(norm(z + a)) < 1e-5); if (d < 0 || !(p < B.np)) return null; l.push(p * 256 + d); }
    const R = line(B, x, l, true); if (!R) return null; const lat = R.y.findIndex((y) => home(B, y)); return lat < 0 ? null : { way: plain(B, R), lat: lat, y: R.y };
  }
  // the turns `pre` ({ p, a }) from x: those that take back a turn that was really made, in the same state, are marked `trust`: the engine makes them without a test (functional cuboids refuse some of them)
  function marked(B, x, t, pre) {
    const was = new Set(t.way.map((m, i) => name(B, t.y[i]) + ':' + code(B, m))); let y = x; return pre.map((m) => { const s = y && y.g[m.p], z = y ? B.stops[m.p].findIndex((q) => Math.abs(norm(q - B.stops[m.p][s] - m.a)) < 1e-6) : -1; if (z < 0) { y = null; return m; } const c = code(B, [m.p, s, z]), k = was.has(name(B, y) + ':' + c); y = turn(B, y, c); return k ? { p: m.p, a: m.a, trust: true } : m; });
  }
  // The contact rule for shorten(): legal(y, turn).  Functional cuboids: the engine's own test (one state is carried from question to question, only the pieces that stand elsewhere are moved), other puzzles: the test of heli-solve-ways.js.
  // Every answer is kept; the turns of the way t = trail() are allowed
  function rule(B, t) {
    const ff = B.S.cfg.bond === 'ff', was = new Map(), l = new Uint16Array(B.N); if (!ff && !B.loose) return null; t.way.forEach((m, i) => was.set(name(B, t.y[i]) + ':' + code(B, m), true));
    const S = ff && root.HSTAR.loadState(B.model.shape, B.model.n, { R: B.S.pieces.map((p) => p.R), T: B.S.pieces.map((p) => p.T), ang: B.S.ang }), at = new Int32Array(B.N).fill(-1);
    return (y, c) => {
      const k = name(B, y) + ':' + c, p = c >> 8; let r = was.get(k); if (r !== undefined) return r;
      if (ff) { for (let i = 0; i < B.N; i++) if (at[i] !== y.u[i]) { const pc = S.pieces[B.tok[i]]; at[i] = y.u[i]; pc.R = B.mt.R[y.u[i]].slice(); pc.T = B.mt.T[y.u[i]].slice(); H._refresh(S, B.tok[i]); } for (let q = 0; q < B.np; q++) S.ang[q] = B.stops[q][y.g[q]]; S._fc = null; r = !!H.members(S, p) && !H.splits(S, p, B.dl[c & 255]); }
      else { let n = 0; for (let i = 0; i < B.N; i++) if (B.ins[y.v[i] * B.nw + (p >> 5)] >> (p & 31) & 1) l[n++] = i; r = !n || !B.loose(y.v, 0, l, n, p, c & 255, 0); }
      was.set(k, r); return r;
    };
  }
  // ---- the last reserve
  // The state alone has no answer.  once(shape, n, state, options) = the solver without these turns (o.hist).  1. Functional cuboids, where a hand-made state may have no
  // legal turn at all: the last turns are taken back one by one and the solver is asked (after one, two and four turns; a state that has no way back at all, which it knows at once, does not count).  2. The way back to the lattice that
  // the turns leave, made short, and the solver at its end; when this is longer than all the turns, the rest of them is taken back as well.  3. The same with this way as it is, a little further back each time (no tables; no answer for
  // the lattice state).  4. All turns are taken back.  -> { plan, sigs, how: 'back' | 'all', k: so many of the turns are taken back, pre: turns up to the state that has an answer }
  function reserve(once, shape, n, st, o, miss) {
    const X = root.HSTAR, S = X.loadState(shape, n, st), md = X.buildModel(shape, n), h = o.hist, ff = S.cfg.bond === 'ff', q = Object.assign({}, o, { hist: null, find: { free: 3000, width: 1000, rounds: 60, most: 30 } }), pre = [], now = (S) => ({ R: S.pieces.map((p) => p.R.slice()), T: S.pieces.map((p) => p.T.slice()), ang: S.ang.slice() });
    const t0 = Date.now(), done = (l, how, k, way) => { for (const a of [X.mergeMoves(l), l]) { const r = X.replay(shape, n, st, a); if (r.plan) return Object.assign(r, { how: how, k: k, pre: way, ms: Date.now() - t0 }); } return null; }, undone = () => { const m = h[h.length - 1 - pre.length], z = { p: m[0], a: norm(-m[1]), trust: true }; pre.push(z); return H.apply(S, z); };
    const tick = () => { if (o.busy) o.busy(); }, ask = (S, l, k) => { never = false; tick(); try { const r = once(shape, n, now(S), q); never = r.best === -1; return r.plan ? done(l.concat(r.plan), 'back', k, l.length) : null; } catch (e) { return null; } }; let y = null, never = false;          // (never: it is proven that no turns lead back from this state)
    const fair = (y) => y.plan.length <= h.length;          // (an answer longer than all the turns that have been made is none)
    if (ff) for (let next = 1, tries = 0; tries < 3 && pre.length < h.length;) { if (!undone()) return miss; if (H.isSolved(S)) return done(pre, 'all', pre.length, pre.length) || miss; if (pre.length < next) continue; if ((y = ask(S, pre, pre.length)) && fair(y)) return y; if (!never) { tries++; next = 2 * pre.length; } }
    const B = W.book(md), x = B.no ? null : W.read(B, X.loadState(shape, n, st)), t = x && trail(B, x, h), go = (w, how) => {
      const E = X.loadState(shape, n, st), l = marked(B, x, t, w); for (const m of l) if (!H.apply(E, m)) return null; if (how === 'all') return done(l, how, h.length, l.length); const y = ask(E, l, t.lat); return !y || fair(y) ? y : done(l.concat(W.word(B, t.way.slice(t.lat)).map((m) => Object.assign(m, { trust: true }))), 'all', h.length, l.length) || y; };
    const cut = (to, all) => { tick(); const R = shorten(B, null, x, t.way.slice(0, to), { sure: true, all: all, work: 6e7, legal: rule(B, t) }); return R ? R.ways.slice(0, 3).map((e) => W.word(B, e.m)) : []; };
    if (t) for (const w of cut(t.lat)) if ((y = go(w))) return y;
    for (let tries = 0; pre.length < h.length && tries < 3;) { if (!undone()) return miss; if (H.isSolved(S)) break; if (X.onLattice(S, md)) { tries++; if ((y = ask(S, pre, pre.length)) && fair(y)) return y; } }
    if (t) for (const w of cut(t.way.length, true)) if ((y = go(w, 'all'))) return y;
    while (pre.length < h.length) if (!undone()) return miss; return done(pre, 'all', h.length, h.length) || miss;
  }
  Object.assign(W, { shorten: shorten, trail: trail, marked: marked, reserve: reserve });
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
