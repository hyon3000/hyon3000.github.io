// Ways back from a jumbled state of the piece engine to the lattice (the states that whole lattice turns make), for heli-solve-star-core.js.  Global HWAYS.
// The engine needs a few ms for one turn of a puzzle with curved pieces (every point is turned and the contacts of the pieces are tested), so a search with it sees only a handful of ways.  Here every piece is looked at once in
// every pose (rotation, shift) it takes: is it on the lattice, on which side of every plane is it (or does the plane cut it), where does every turn take it.  A state is then a list of pose numbers and a turn is a few look-ups.
// The engine itself only has to test the ways that are used (check).
//   HWAYS.find(S, model, { ms, most, longer, ok, legal, strict }) -> [{ pre: [{ p, a }, ...], pos }, ...], shortest first: different lattice states with the fewest turns that lead there; null: this puzzle has planes of another kind
//   HWAYS.check(shape, n, st, pre) -> can the engine make these turns, one after the other
(function (root) {
  'use strict';
  const H = root.HELI, BOOKS = {}, TAU = 2 * Math.PI, norm = (a) => { a %= TAU; if (a > Math.PI + 1e-9) a -= TAU; if (a <= -Math.PI + 1e-9) a += TAU; return a; };
  // The searches are limited by the work they do, not by the time: a slow or busy computer has to find the same ways as a fast one.  WK counts the pieces that are looked at (with an allowance for what goes along with each look: +20 a
  // round), clk() = about the ms that this takes on a fast computer; only a search that is still going on after WALL ms of real time is broken off
  const RATE = 400000, NEW = 0.03 * RATE, LEGAL = 0.5 * RATE, WALL = 30000; let WK = 0, wall = 0, OKC = 0, HOMEC = 0; const clk = () => (Date.now() > wall ? Infinity : WK / RATE);
  const cen = (W) => { let x = 0, y = 0, z = 0, c = 0; for (const f of W) for (const v of f) { x += v[0]; y += v[1]; z += v[2]; c++; } return Math.round(x / c * 500) * 4194304 + Math.round(y / c * 500) * 2048 + Math.round(z / c * 500); };          // (centre of a piece: a quick first test)
  // the poses of one puzzle: n = number of poses, piece[id], R[id], T[id], lat[id], side[id] (one entry per plane: 0 = stays, 1 = turns, 2 = cut), next[id] (plane, stop, stop -> pose; -1 = not asked yet)
  function book(S, model) {
    const key = model.shape + ':' + model.n; if (BOOKS[key]) return BOOKS[key]; const pl = S.cfg.planes; if (pl.some((p) => p.logical || p.bx || p.free || !p.stops)) return (BOOKS[key] = { no: true });
    const np = pl.length, stops = pl.map((p) => { const a = []; [0].concat(p.stops).forEach((t) => { if (!a.some((x) => Math.abs(norm(x - t)) < 1e-6)) a.push(t); }); return a; }), ns = Math.max(...stops.map((a) => a.length)), home = new Set(); H.create(model.n, model.shape).pieces.forEach((pc) => { const k = cen(pc.W); for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) home.add(k + x * 4194304 + y * 2048 + z); });
    return (BOOKS[key] = { np: np, ns: ns, stops: stops, home: home, ids: S.pieces.map(() => new Map()), piece: [], R: [], T: [], lat: [], side: [], next: [], slot: [], fl: S.pieces.map((_, i) => { const l = []; model.fl.forEach((f, j) => { if (f.i === i) l.push([j, f.k]); }); return l; }), rot: {}, S: Object.assign(Object.create(Object.getPrototypeOf(S)), S, { pieces: [null] }), model: model });
  }
  function poseId(B, S, i, R, T) {
    let k = ''; for (let j = 0; j < 9; j++) k += Math.round(R[j] * 2000) + ','; for (let j = 0; j < 3; j++) k += Math.round(T[j] * 2000) + ','; const m = B.ids[i]; let id = m.get(k); if (id !== undefined) return id;
    // seen for the first time: the engine's own tests on this piece alone
    WK += NEW;
    const pc = Object.assign({}, S.pieces[i], { R: R, T: T }), one = B.S; one.pieces[0] = pc; H._refresh(one, 0); id = B.piece.length; m.set(k, id); B.piece.push(i); B.R.push(R); B.T.push(T);
    B.lat.push(B.home.has(cen(pc.W)) && pc.W.every((w) => B.model.allKeys.has(root.HSTAR.keyOfPoly(w))) ? 1 : 0); const sd = new Uint8Array(B.np); for (let p = 0; p < B.np; p++) { const l = H.members(one, p); sd[p] = l === null ? 2 : l.length; } B.side.push(sd); B.next.push(new Int32Array(B.np * B.ns * B.ns).fill(-1)); return id;
  }
  function turned(B, S, id, p, s, t) {          // the pose after the turn of the plane p from its stop s to its stop t
    const nx = B.next[id], j = (p * B.ns + s) * B.ns + t; if (nx[j] >= 0) return nx[j]; const pl = S.cfg.planes[p], rk = (p * B.ns + s) * B.ns + t; let M = B.rot[rk]; if (!M) M = B.rot[rk] = H.rotMat(pl.axis, norm(B.stops[p][t] - B.stops[p][s]));
    const R = B.R[id], T = B.T[id], C = pl.center || [0, 0, 0], ap = (q) => [M[0] * q[0] + M[1] * q[1] + M[2] * q[2], M[3] * q[0] + M[4] * q[1] + M[5] * q[2], M[6] * q[0] + M[7] * q[1] + M[8] * q[2]], R2 = new Array(9);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) R2[a * 3 + b] = M[a * 3] * R[b] + M[a * 3 + 1] * R[3 + b] + M[a * 3 + 2] * R[6 + b]; const t1 = ap(T), c1 = ap(C); return (nx[j] = poseId(B, S, B.piece[id], R2, [t1[0] + C[0] - c1[0], t1[1] + C[1] - c1[1], t1[2] + C[2] - c1[2]]));
  }
  // where the stickers of a piece lie in a pose: [sticker, slot, sticker, slot, ...], null: not on the lattice (looked up once for every pose, as HSTAR.posOf does it for the whole puzzle)
  function slotsOf(B, S, model, id) {
    let a = B.slot[id]; if (a !== undefined) return a; const i = B.piece[id], one = B.S; one.pieces[0] = Object.assign({}, S.pieces[i], { R: B.R[id], T: B.T[id] }); H._refresh(one, 0);
    a = []; for (const [f, k] of B.fl[i]) { const q = model.slotOf.get(root.HSTAR.keyOfPoly(one.pieces[0].W[k])); if (q === undefined) { a = null; break; } a.push(f, q); } return (B.slot[id] = a);
  }
  const home = (model) => { const S = H.create(model.n, model.shape); return { R: S.pieces.map((p) => p.R), T: S.pieces.map((p) => p.T), ang: S.ang.slice() }; };
  // Loops: short words that leave the lattice of the solved puzzle and come back to it with a change that the lattice turns alone cannot make: stickers have gone from one orbit to another, or the class is another one.
  // [{ w: turns, to: slot -> slot, x: [slot, slot after, ...] of the stickers that change the orbit }], shortest first.  Searched once, with the first plane as the first one that turns; the rotations of the body give the others
  function loops(B, S, model, Q) {
    if (B.loops) return B.loops; const N = S.pieces.length, np = B.np, d = model.d, H0 = H.create(model.n, model.shape), t0 = clk(), ids = [new Int32Array(N)], ang = new Uint8Array(np), w = [], got = new Set(), out = [], pl = S.cfg.planes; let over = false, cnt = 0;
    for (let i = 0; i < N; i++) ids[0][i] = poseId(B, S, i, H0.pieces[i].R.slice(), H0.pieces[i].T.slice()); for (let p = 0; p < np; p++) { const k = B.stops[p].findIndex((t) => Math.abs(norm(t)) < 1e-6); if (k < 0) return (B.loops = []); ang[p] = k; }
    const G = []; for (const q of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (let b = 0; b < 8; b++) {          // the rotations that take planes to planes and slots to slots
      const g = new Array(9).fill(0); q.forEach((c, r) => { g[r * 3 + c] = b >> r & 1 ? -1 : 1; }); if (g[0] * (g[4] * g[8] - g[5] * g[7]) - g[1] * (g[3] * g[8] - g[5] * g[6]) + g[2] * (g[3] * g[7] - g[4] * g[6]) < 0) continue;
      const ap = (v) => [0, 3, 6].map((r) => g[r] * v[0] + g[r + 1] * v[1] + g[r + 2] * v[2]), eq = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6), to = pl.map((a) => { const n = ap(a.axis); return pl.findIndex((c) => eq(c.axis, n) && Math.abs(c.depth - a.depth) < 1e-6 && Math.abs((c.hi === undefined ? 99 : c.hi) - (a.hi === undefined ? 99 : a.hi)) < 1e-6 && (!a.sph || (c.sph && eq(c.sph.c, ap(a.sph.c)) && Math.abs(c.sph.r1 - a.sph.r1) < 1e-6))); }); if (to.includes(-1)) continue;
      const sl = model.fl.map((f) => model.slotOf.get(root.HSTAR.keyOfPoly(H0.pieces[f.i].W[f.k].map(ap)))); if (!sl.includes(undefined)) G.push({ p: to, s: sl });
    }
    const first = []; for (let p = 0; p < np; p++) if (!G.some((g) => first.some((q) => g.p[q] === p))) first.push(p);
    const add = (word, to) => { const x = []; for (let q = 0; q < d; q++) if (Q.orb[to[q]] !== Q.orb[q]) x.push(q, to[q]); const k = x.length ? x.join() : 'c' + to.join(); if (got.has(k)) return; got.add(k); if (!x.length) { WK += HOMEC; if (Q.home(to)) return; } out.push({ w: word, to: to, x: x }); };
    const take = (v) => { const to = new Int16Array(d); for (let i = 0; i < N; i++) { const a = slotsOf(B, S, model, v[i]); if (!a) return; for (let j = 0; j < a.length; j += 2) to[a[j]] = a[j + 1]; } for (const g of G.length ? G : [null]) { if (!g) { add(w.slice(), to); continue; } const y = new Int16Array(d); for (let q = 0; q < d; q++) y[g.s[q]] = g.s[to[q]]; add(w.map((m) => ({ p: g.p[m.p], a: m.a })), y); } };
    const rec = (e, left, prev) => {
      const v = ids[e], u = ids[e + 1] || (ids[e + 1] = new Int32Array(N)), off = []; for (let i = 0; i < N; i++) if (!B.lat[v[i]]) off.push(i); if (e && !off.length) { if (!left) take(v); return; } if (!left) return; WK += N + 20; if ((++cnt & 63) === 0 && clk() - t0 > 1200) { over = true; return; }
      for (const p of e ? pl.keys() : first) { if (over) return; if (p === prev) continue; let no = false; if (left === 1) for (const i of off) if (B.side[v[i]][p] !== 1) { no = true; break; } for (let i = 0; i < N && !no; i++) if (B.side[v[i]][p] === 2) no = true; WK += N + 20; if (no) continue;
        const s = ang[p], L = B.stops[p].length; for (let t = 0; t < L && !over; t++) { if (t === s) continue; let bad = false; WK += N + 20; if (left === 1) for (const i of off) if (!B.lat[turned(B, S, v[i], p, s, t)]) { bad = true; break; } if (bad) continue; for (let i = 0; i < N; i++) u[i] = B.side[v[i]][p] === 1 ? turned(B, S, v[i], p, s, t) : v[i]; ang[p] = t; w.push({ p: p, a: norm(B.stops[p][t] - B.stops[p][s]) }); rec(e + 1, left - 1, p); w.pop(); ang[p] = s; } }
    };
    for (let l = 2; l <= 6 && !over && !(l > 5 && out.length); l++) rec(0, l, -1); out.nodes = cnt; out.ms = clk() - t0; out.turns = G.length; if (clk() < Infinity) B.loops = out; return out;
  }
  // What mend() has to know of a puzzle (option `orbits` of find): the orbits of the slots under the lattice turns `perms` and the colours that each of them holds when it is solved: turns that jumble carry stickers from one orbit
  // to another.  maps: the solved states that count, each as a list colour -> colour of `col` at its places (none: only the puzzle as it was new); home(pos): can the lattice turns solve the state with sticker q in slot pos[q]
  function orbits(perms, col, maps, home) {
    const d = col.length, o = Array.from({ length: d }, (_, i) => i), f = (x) => { while (o[x] !== x) x = o[x] = o[o[x]]; return x; }; perms.forEach((p) => { for (let i = 0; i < d; i++) { const a = f(i), b = f(p[i]); if (a !== b) o[a] = b; } });
    const no = new Map(), orb = o.map((_, i) => { const r = f(i); if (!no.has(r)) no.set(r, no.size); return no.get(r); }), nc = Math.max(...col) + 1;
    const want = (maps || [Array.from({ length: nc }, (_, i) => i)]).map((cp) => { const w = new Int16Array(no.size * nc), back = []; cp.forEach((x, i) => { back[x] = i; }); for (let i = 0; i < d; i++) w[orb[i] * nc + back[col[i]]]++; return w; });
    return { orb: orb, col: Array.from(col), nc: nc, want: want, home: home };          // want: [colours that every orbit has to hold, one list for every solved state that counts]
  }
  // Lattice states that the lattice turns cannot solve (ref: [{ pre, pos }]): up to two lattice turns and a loop, again and again, until every orbit holds its own colours and the class is right.  Q: see orbits; got(way) -> 0: not used, 1: taken, 2: enough
  function mend(B, S, model, ref, Q, end, got) {
    const LP = loops(B, S, model, Q), d = model.d, nc = Q.nc, mv = model.moves; if (!LP.length) return; const legal = (l) => (l.ok === undefined ? (l.ok = check(model.shape, model.n, home(model), l.w)) : l.ok);          // (the bond rule: tested once for every loop that is used)
    const at = (pos) => { const c = new Uint8Array(d); for (let q = 0; q < d; q++) c[pos[q]] = Q.col[q]; return c; }, count = (c) => { const h = new Int16Array(Q.want[0].length); for (let i = 0; i < d; i++) h[Q.orb[i] * nc + c[i]]++; return h; }, wrong = (h, w) => { let s = 0; for (let i = 0; i < h.length; i++) if (h[i] > w[i]) s += h[i] - w[i]; return s; };
    const sets = [[]]; for (let a = 0; a < mv.length; a++) sets.push([a]); for (let a = 0; a < mv.length; a++) for (let b = 0; b < mv.length; b++) if (mv[a].p !== mv[b].p) sets.push([a, b]);
    let lay = ref.map((e) => { const h = count(at(e.pos)); let g = 0, m = 1e9; Q.want.forEach((w, i) => { const x = wrong(h, w); if (x < m) { m = x; g = i; } }); return { pre: e.pre, pos: e.pos, g: g, bad: m, n: e.pre.length }; }).sort((a, b) => a.bad - b.bad || a.n - b.n).slice(0, 8), done = false; const seen = new Set();
    const near = sets.slice(0, 1 + mv.length), sum = LP.reduce((a, l) => a + 2 * l.x.length + 4, 0); let ways = 0; for (let k = 0; k < 8 && lay.length && !done; k++) {
      const nx = []; for (const e of lay) {
        const c0 = at(e.pos), h = count(c0), w = Q.want[e.g]; for (const st of e.bad ? sets : near) {          // (the orbits are right, the class is not: any loop that keeps the orbits right)
          WK += 1.6 * (sum + d * st.length); if (clk() > end) { done = true; break; } let c = c0; for (const m of st) { const y = new Uint8Array(d), pm = mv[m].perm; for (let i = 0; i < d; i++) y[pm[i]] = c[i]; c = y; }
          for (const l of LP) { if (l.ok === false) continue; let s = e.bad; for (let j = 0; j < l.x.length; j += 2) { const q = c[l.x[j]], a = Q.orb[l.x[j]] * nc + q, b = Q.orb[l.x[j + 1]] * nc + q; if (h[a] > w[a]) s--; h[a]--; if (h[b] >= w[b]) s++; h[b]++; } for (let j = 0; j < l.x.length; j += 2) { const q = c[l.x[j]]; h[Q.orb[l.x[j]] * nc + q]++; h[Q.orb[l.x[j + 1]] * nc + q]--; } if (e.bad ? s < e.bad : !s) nx.push({ e: e, st: st, l: l, bad: s, n: e.n + st.length + l.w.length }); }
        } if (done) break;
      }
      nx.sort((a, b) => a.bad - b.bad || a.n - b.n); const next = [], step = Math.max(1, Math.floor(nx.length / 12)), stop = Math.min(end + 300, clk() + 700); let i = 0;
      const go = (y) => { let pos = y.e.pos; for (const m of y.st) pos = pos.map((q) => mv[m].perm[q]); return { from: y.e, st: y.st, l: y.l, pos: pos.map((q) => y.l.to[q]), g: y.e.g, bad: y.bad, n: y.n }; };
      for (; i < nx.length && !nx[i].bad; i++) {          // the class is tested on many of them, the bond rule only on the loops of those that are right
        if ((i & 63) === 0 && clk() > stop) break; WK += HOMEC; const z = go(nx[i]), key = z.pos.join(); if (seen.has(key)) continue; seen.add(key); if (!Q.home(z.pos)) continue; const pre = [], ls = []; for (let x = z; x.from; x = x.from) { pre.unshift(...x.st.map((m) => ({ p: mv[m].p, a: mv[m].a })), ...x.l.w); ls.push(x.l); if (!x.from.from) pre.unshift(...x.from.pre); }
        if (ls.every(legal)) { const r = got({ pre: pre, pos: z.pos }); if (r) ways++; if (r > 1) return; }
      }
      if (ways) return; for (let q = 0; q < nx.length && next.length < 12; q += step) if (!nx[0].bad || nx[q].bad === nx[0].bad) next.push(go(nx[q])); lay = next;
    }
  }
  function find(S, model, o) {
    const B = book(S, model); if (B.no) return null; const np = B.np, ns = B.ns, N = S.pieces.length, t0 = Date.now(), ms = o.ms || 300, most = o.most || 200, longer = o.longer === undefined ? 1 : o.longer, out = [], at = new Map(), MAX = o.depth || 7;
    const ids = Array.from({ length: 18 }, () => new Int32Array(N)), LS = B.stops.map((l, p) => l.map((t) => model.latStops[p].some((x) => Math.abs(norm(x - t)) < 1e-6))), ang = new Uint8Array(np), path = []; for (let p = 0; p < np; p++) { const k = B.stops[p].findIndex((t) => Math.abs(norm(t - S.ang[p])) < 1e-5); if (k < 0) return null; ang[p] = k; }
    for (let i = 0; i < N; i++) ids[0][i] = poseId(B, S, i, S.pieces[i].R.slice(), S.pieces[i].T.slice());
    const key = ids[0].join() + '|' + ang.join() + '|' + longer + '|' + most; if (B.last && B.last.key === key) return B.last.out.slice();          // (the second, longer search for the same state)
    let best = 99, over = false, cnt = 0, seen = null, only = 0, from = 0, strict = !!o.strict; const slow = o.slow || 1500, ref = []; WK = 0; wall = t0 + WALL; OKC = (o.cost || 0.1) * RATE; HOMEC = (o.cost || 0.008) * RATE; const lat = B.lat, side = B.side;          // (ms, slow, all: work, see clk(); slow: for the exact search when it finds nothing; ref: lattice states that o.ok refuses)
    const sig = (v) => { let a = 17, b = 91; for (let i = 0; i < N; i++) { a = Math.imul(a ^ v[i], 16777619); a ^= a >>> 13; b = Math.imul(b + v[i], 2246822519); b ^= b >>> 15; } for (let p = 0; p < np; p++) { a = Math.imul(a ^ ang[p], 16777619); b = Math.imul(b + ang[p] + 7, 2246822519); } return (a >>> 0) * 1048576 + ((b >>> 0) & 1048575); };
    const slots = (id) => slotsOf(B, S, model, id);
    const offer = (v, d) => {
      const pos = new Int16Array(model.d); for (let i = 0; i < N; i++) { const a = slots(v[i]); if (!a) return; for (let j = 0; j < a.length; j += 2) pos[a[j]] = a[j + 1]; }
      const k = pos.join(); if (at.get(k) <= d) return; if (o.legal && strict) { WK += LEGAL * d; if (!o.legal(path)) return; } WK += OKC; if (o.ok && !o.ok(model, pos)) { at.set(k, -1); if (ref.length < 60) ref.push({ pre: path.map((q) => ({ p: q.p, a: q.a })), pos: pos }); return; } at.set(k, d); out.push({ pre: path.map((q) => ({ p: q.p, a: q.a })), pos: pos }); if (d < best) best = d;
    };
    // every way of exactly `left` more turns that does not touch the lattice before
    function dfs(d, left, prev) {
      const v = ids[d], u = ids[d + 1], off = []; for (let i = 0; i < N; i++) if (!lat[v[i]]) off.push(i); if (!off.length) { if (left === 0 || d === 0) offer(v, d); return; } if (left === 0) return; WK += N + 20;
      if ((++cnt & 15) === 0) { const t = clk() - from; if (t > ms && (out.length || only === 1 || t > slow || (ref.length && t > 700))) { over = true; return; } }
      if (left > 1) { const k = sig(v), z = seen[left] || (seen[left] = new Set()); if (z.has(k)) return; z.add(k); }          // (a set for every number of turns left: the signature fills all bits of a number)
      if (only) { let j = 0; for (let p = 0; p < np; p++) if (!LS[p][ang[p]]) j++; if (j > left) return; }
      // every piece off the lattice has to be moved by one of the turns that are left, and the first of them finds it where it is now: so the layers of these turns, taken as they are now, cover all pieces off the lattice.
      // by[k] = the planes that turn the piece off[k]; cover(on, j) = can j more layers cover the pieces that are not marked in `on` (tried with the layers of the first one that is missing)
      const by = left > 1 && left < 6 ? off.map((i) => { const l = []; for (let q = 0; q < np; q++) if (side[v[i]][q] === 1) l.push(q); return l; }) : null; if (by) WK += off.length * np >> 1;
      const cover = (on, j) => { let k = 0; while (k < off.length && on[k]) k++; if (k === off.length) return true; if (!j) return false; for (const q of by[k]) if (cover(on.map((x, h) => x || by[h].includes(q)), j - 1)) return true; return false; };
      for (let p = 0; p < np && !over; p++) {
        if (p === prev || (only && LS[p][ang[p]])) continue; if (left === 1) { let ok = true; for (const i of off) if (side[v[i]][p] !== 1) { ok = false; break; } if (!ok) continue; }          // the last turn has to move every piece that is off the lattice
        let cut = false; WK += N + 20; for (let i = 0; i < N; i++) if (side[v[i]][p] === 2) { cut = true; break; } if (cut || (by && !cover(by.map((l) => l.includes(p)), left - 1))) continue;
        const s = ang[p], L = B.stops[p].length; for (let t = 0; t < L && !over; t++) {
          if (t === s || (only === 1 && !LS[p][t])) continue; WK += N + 20; if (left === 1) { let ok = true; for (const i of off) if (!lat[turned(B, S, v[i], p, s, t)]) { ok = false; break; } if (!ok) continue; }
          for (let i = 0; i < N; i++) u[i] = side[v[i]][p] === 1 ? turned(B, S, v[i], p, s, t) : v[i]; ang[p] = t; path.push({ p: p, a: norm(B.stops[p][t] - B.stops[p][s]) }); dfs(d + 1, left - 1, p); path.pop(); ang[p] = s; if (out.length >= most) over = true;
        }
      }
    }
    // Nothing within a few turns (a player has made many turns in a row): the ways back are longer.  A beam search that brings more and more pieces back to the lattice.  Two states are the same for it when the same pieces are off
    // the lattice in the same poses and the same planes stand between lattice stops: which piece sits where on the lattice does not matter.  The last few pieces off are usually left over from a turn that was made between
    // another one and its way back, and no single turn brings them nearer: so the best states are also followed by triples `turn, turn of another plane, first plane back`
    function deep(width, triples, lim) {
      const t1 = clk(), late = () => clk() - t1 > lim, all = new Set(), a0 = Uint8Array.from(B.stops.map((l, p) => l.findIndex((t) => Math.abs(norm(t - S.ang[p])) < 1e-5)));
      const mem = (v, p) => { WK += 1.5 * N + 30; const l = []; for (let i = 0; i < N; i++) { const q = side[v[i]][p]; if (q === 2) return null; if (q === 1) l.push(i); } return l; }, off = (v) => { let c = 0; for (let i = 0; i < N; i++) if (!lat[v[i]]) c++; return c; };
      const same = (v, g) => { let a = 17, b = 91; for (let i = 0; i < N; i++) if (!lat[v[i]]) { a = Math.imul(a ^ v[i], 16777619); a ^= a >>> 13; b = Math.imul(b + v[i], 2246822519); b ^= b >>> 15; } for (let p = 0; p < np; p++) if (!LS[p][g[p]]) { a = Math.imul(a ^ (p * 64 + g[p] + 1), 16777619); b = Math.imul(b + p * 64 + g[p] + 7, 2246822519); } return (a >>> 0) * 1048576 + ((b >>> 0) & 1048575); };
      const move = (e, l, p, t) => { const v = e.v.slice(), g = e.g.slice(), s = g[p]; for (const i of l) v[i] = turned(B, S, v[i], p, s, t); g[p] = t; return { v: v, g: g, up: e, p: p, a: norm(B.stops[p][t] - B.stops[p][s]), h: 0, d: e.d + 1, x: 0 }; };
      const put = (e) => { const w = []; for (let x = e; x.up; x = x.up) w.unshift({ p: x.p, a: x.a }); path.length = 0; w.forEach((m) => path.push(m)); for (let p = 0; p < np; p++) ang[p] = e.g[p]; offer(e.v, w.length); path.length = 0; };
      const keep = (e, to) => { WK += 7 * N + 30; e.h = off(e.v); if (!e.h) { put(e); return; } const k = same(e.v, e.g); if (all.has(k)) return; all.add(k); to.push(e); };          // (on the lattice all states have the same key: every one is offered)
      let front = [{ v: ids[0].slice(), g: a0, up: null, p: -1, a: 0, h: off(ids[0]), d: 0, x: 0 }], pool = [];
      for (let r = 1; r <= 40 && front.length && !out.length && !(o.orbits && ref.length > 7) && !late(); r++) {
        const nx = []; for (const e of front) { if (late()) break; for (let p = 0; p < np; p++) { if (p === e.p) continue; const l = mem(e.v, p); if (l) for (let t = 0; t < B.stops[p].length; t++) if (t !== e.g[p]) keep(move(e, l, p, t), nx); } }
        // the triples from the best states of all rounds that have not had them yet
        nx.sort((x, y) => x.h - y.h || x.d - y.d); pool = pool.concat(nx.slice(0, 60)).sort((x, y) => x.h - y.h || x.d - y.d); const T = r < 4 ? [] : pool.splice(0, triples); if (pool.length > 5000) pool.length = 5000;
        for (const e of T) {
          const v = e.v, w = v.slice(), bad = []; for (let i = 0; i < N; i++) if (!lat[v[i]]) bad.push(i);
          for (let p = 0; p < np && !late() && !out.length; p++) {
            const l = mem(v, p); if (!l) continue; const s = e.g[p], inP = new Uint8Array(N); for (const i of l) inP[i] = 1; for (let t = 0; t < B.stops[p].length; t++) {
              if (t === s) continue; for (const i of l) w[i] = turned(B, S, v[i], p, s, t); for (let q = 0; q < np; q++) {
                if (q === p) continue; const m = mem(w, q); if (!m || !m.some((i) => inP[i]) || !bad.some((i) => inP[i] || side[w[i]][q] === 1)) continue; const gq = e.g[q]; for (let u = 0; u < B.stops[q].length; u++) {
                  if (u === gq) continue; WK += 1.5 * (N + m.length) + 30; let c = 0, ok = true; const nw = m.map((i) => turned(B, S, w[i], q, gq, u)), z = w.slice(); m.forEach((i, x) => { z[i] = nw[x]; });
                  for (let i = 0; i < N && ok; i++) { const y = side[z[i]][p]; if (y === 2) ok = false; else if (!lat[y === 1 ? turned(B, S, z[i], p, t, s) : z[i]] && ++c >= e.h) ok = false; }
                  if (ok) keep(move(move(move(e, l, p, t), m, q, u), mem(z, p), p, s), nx);
                }
              }
              for (const i of l) w[i] = v[i];
            }
          }
        }
        nx.sort((x, y) => x.h - y.h || x.d - y.d); front = nx.slice(0, width); if (o.log) console.log('round', r, 'states', nx.length, 'fewest pieces off', nx.length ? nx[0].h : '-', 'poses', B.piece.length, clk() - t1, 'ms');
      }
    }
    // `only` 1: only the planes that stand between lattice stops, each straight to one (a player who has turned a dozen planes once each); 2: these planes, to any stop
    const few = (md) => { let j = 0; for (let p = 0; p < np; p++) if (!LS[p][ang[p]]) j++; if (!j) return; only = md; strict = true; over = false; from = clk(); for (let l = j; l < Math.min(j + 1 + md, 16) && l <= best + longer && !over; l++) { seen = []; dfs(0, l, -1); } only = 0; strict = !!o.strict; };
    const can = !!o.orbits, all = o.all || 8000, repair = () => { if (!out.length && ref.length && can) mend(B, S, model, ref.splice(0), o.orbits(), Math.min(all, clk() + 2000), (e) => { WK += LEGAL * e.pre.length; if (!o.ok(model, e.pos) || (o.legal && !o.legal(e.pre))) return 0; out.push(e); return out.length >= 12 ? 2 : 1; }); };
    few(1); over = false; from = clk(); for (let l = 0; l <= MAX && l <= best + longer && !over; l++) { seen = []; dfs(0, l, -1); if (l === 0 && out.length) break; }          // every way of few turns
    // nothing yet.  When every lattice state that was found is one that the lattice turns cannot solve: mend it with loops.  Then the long ways, in beams of several widths
    repair(); if (!out.length) { few(2); repair(); } strict = true; for (const [w, t] of [[150, 4], [600, 12], [2000, 30], [400, 8], [1200, 20], [5000, 60]]) { if (out.length || clk() > all) break; over = false; deep(w, t, all - clk()); repair(); }
    if (best < 99) for (let i = out.length; i--;) if (out[i].pre.length > best + longer) out.splice(i, 1);
    out.sort((a, b) => a.pre.length - b.pre.length); out.ms = Date.now() - t0; out.work = Math.round(WK / RATE); out.nodes = cnt; out.poses = B.piece.length; B.last = { key: key, out: out }; return out.slice();
  }
  function check(shape, n, st, pre) { const S = root.HSTAR.loadState(shape, n, st); for (const m of pre) if (!H.apply(S, { p: m.p, a: m.a })) return false; return true; }
  root.HWAYS = { find: find, check: check, orbits: orbits, books: BOOKS };
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
