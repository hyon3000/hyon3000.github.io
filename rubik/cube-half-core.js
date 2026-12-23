// Cube - the puzzles of the piece engine that are an n x n x n inside (axis, mirror and mixup cube), when only half turns separate them from the solved cube (global RBHALF).  The game mixes these puzzles with half turns and at
// most four other turns at the end, so its own states are few turns away from this small group, for which short solutions are found quickly.  Runs in a worker or in node, no DOM.  Needs heli-core.js.
// A half turn changes only the signs of the coordinates of a piece, so the pieces fall into orbits of (mostly) four places, and each of the six layers that hold two places of an orbit swaps the pieces in them.
// An orbit has at most 24 states; orbits that lie in the same layers are put together (up to 576 states).  For every such part the distance to the solved part is known (breadth first); the search is a beam search that
// keeps the states with the smallest sum of the distances.
(function (root) {
  'use strict';
  const H = root.HELI, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const V4 = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], mulV = (a, b) => V4.findIndex((v) => v.every((x, i) => x === V4[a][i] * V4[b][i]));
  // model of a puzzle: parts, their states and what every half turn does to them.  Layers = planes of the engine: axis * n + layer from the negative side
  function model(shape, n, o) {
    o = o || {}; const S0 = H.create(n, shape), NP = S0.pieces.length, cell = S0.pieces.map(() => [0, 0, 0]); for (let p = 0; p < 3 * n; p++) H.members(S0, p).forEach((i) => { cell[i][Math.floor(p / n)] = 2 * (p % n) - (n - 1); });
    // (the outer cube of the axis cube leaves some cells empty from five layers on: they are places without a piece)
    const at = {}; cell.forEach((c, i) => { at[c.join()] = i; }); for (let i = 0; i < n * n * n; i++) { const c = [i % n, (i / n | 0) % n, i / n / n | 0].map((x) => 2 * x - (n - 1)); if (at[c.join()] === undefined) { at[c.join()] = cell.length; cell.push(c); } }
    // the whole cube turned by V4[r], made by the engine (the mirror cube turns about a point beside its middle)
    const whole = V4.map((v, r) => { const C = H.create(n, shape); if (r) for (let k = 0; k < n; k++) if (!H.apply(C, { p: (r - 1) * n + k, a: Math.PI })) H.apply(C, { p: (r - 1) * n + k, a: Math.PI, trust: true }); return C; });
    // what a piece looks like after a turn: its faces with their colours (the mirror cube has one colour)
    const mono = shape === 'cubemirror', look = cell.map((c, i) => V4.map((v, r) => (i >= NP ? '' : S0.pieces[i].home.map((f) => (mono ? '' : f.tag) + ':' + f.v.map((q) => q.map((x, a) => Math.round((x * v[a] + whole[r].pieces[i].T[a]) * 200) + 0).join()).sort().join(';')).sort().join('|'))));
    const turned = (c, r) => c.map((x, a) => x * V4[r][a] + 0), layers = (c) => c.map((x, a) => a * n + (x + n - 1) / 2);
    // orbits: lists of places
    const orb = [], seen = new Set(); cell.forEach((c, i) => { if (seen.has(i)) return; const l = []; V4.forEach((v, r) => { const j = at[turned(c, r).join()]; if (!l.includes(j)) l.push(j); }); l.forEach((j) => seen.add(j)); orb.push(l); });
    const groups = new Map(); orb.forEach((l) => { const k = cell[l[0]].map(Math.abs).join(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); });
    const parts = []; groups.forEach((g, k) => { const places = [].concat(...g); parts.push(part(places, k)); });
    // a part: places; state = what lies at every place: [piece, turn] each; states that look the same are one
    function part(places, k) {
      const lay = [...new Set([].concat(...places.map((i) => layers(cell[i]))))].sort((a, b) => a - b), key = (s) => s.map(([p, r]) => (p < NP ? look[p][r] : '')).join('#'), step = (s, l) => { const a = Math.floor(l / n), r = a + 1, out = s.slice(); places.forEach((i, x) => { if (layers(cell[i])[a] !== l) return; const j = places.indexOf(at[turned(cell[i], r).join()]); out[j] = [s[x][0], mulV(s[x][1], r)]; }); return out; };
      const id = new Map(), list = [places.map((i) => [i, 0])], dist = [0], next = lay.map(() => []); id.set(key(list[0]), 0);
      for (let h = 0; h < list.length; h++) lay.forEach((l, x) => { const t = step(list[h], l), q = key(t); let j = id.get(q); if (j === undefined) { j = list.length; id.set(q, j); list.push(t); dist.push(dist[h] + 1); } next[x][h] = j; });
      return { k: k, places: places, lay: lay, n: list.length, dist: dist, next: next, id: id, key: key };
    }
    const live = parts.filter((q) => q.n > 1), K = live.length, NL = 3 * n;
    const T = Array.from({ length: NL }, () => []); live.forEach((q, i) => q.lay.forEach((l, x) => { T[l].push({ i: i, nx: Uint16Array.from(q.next[x]) }); }));
    // features: triples of parts (tables of at most o.cap values) that cover all pairs with at least o.share common layers, the best ones first; the value of a state = the sum of one number of every table
    const feats = [], cap = o.cap || 60000, need = new Map(), sh = (i, j) => live[i].lay.filter((l) => live[j].lay.includes(l)).length; for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) { const c = sh(i, j); if (c >= (o.share || 2) && live[i].n * live[j].n <= cap) need.set(i * K + j, c * c); }
    const tri = []; for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) { if (live[i].n * live[j].n > cap) continue; tri.push([i, j]); for (let k = j + 1; k < K; k++) if (live[i].n * live[j].n * live[k].n <= cap) tri.push([i, j, k]); }
    while (need.size) { let b = null, bg = 0; for (const t of tri) { let g = 0; for (let x = 0; x < t.length; x++) for (let y = x + 1; y < t.length; y++) g += need.get(t[x] * K + t[y]) || 0; if (g > bg) { bg = g; b = t; } } if (!b) break; for (let x = 0; x < b.length; x++) for (let y = x + 1; y < b.length; y++) need.delete(b[x] * K + b[y]); feats.push({ p: b, i: b[0], j: b[1], k: b.length > 2 ? b[2] : b[1], m: live[b[1]].n, q: b.length > 2 ? live[b[2]].n : 1, size: b.reduce((a, x) => a * live[x].n, 1), V: null }); }
    feats.forEach((f) => { f.two = f.p.length === 2; });
    // state of the engine -> states of the parts, null: not reachable with half turns.  rot[i] = turn (0-3) of the piece i, null when it is another one; q: the whole cube is seen turned by V4[q]
    function read(cells, rot, q) {
      const inAt = {}; for (let i = 0; i < NP; i++) { if (rot[i] === null) return null; inAt[turned(cells[i], q).join()] = i; }
      const s = new Uint16Array(K); for (let j = 0; j < K; j++) { const w = live[j].places.map((i) => { const p = inAt[cell[i].join()]; return p === undefined ? [NP, 0] : [p, mulV(rot[p], q)]; }); const v = live[j].id.get(live[j].key(w)); if (v === undefined) return null; s[j] = v; }
      return s;
    }
    const goals = [0, 1, 2, 3].filter((r) => H.isSolved(whole[r]));
    return { n: n, shape: shape, NL: NL, K: K, parts: live, T: T, feats: feats, cell: cell, read: read, goals: goals, ball: null };
  }
  // all states at most b half turns from the goal: hash table state -> turns left, first of them
  function ball(M, b, max) {
    const K = M.K, NL = M.NL, n = M.n; let cap = 1 << 16, front = [new Uint16Array(K)], size = 1; const lists = [[front[0], 0, -1]], seen = new Map(); const kk = (s) => String.fromCharCode.apply(null, s); seen.set(kk(front[0]), 0);
    for (let d = 1; d <= b; d++) { const nx = []; for (const f of front) { for (let l = 0; l < NL; l++) { const s = f.slice(); for (const t of M.T[l]) s[t.i] = t.nx[s[t.i]]; const k = kk(s); if (seen.has(k)) continue; seen.set(k, d << 8 | l); nx.push(s); } if (seen.size > max) break; } if (seen.size > max) { nx.forEach((s) => seen.delete(kk(s))); break; } front = nx; M.depth = d; }
    // (a flat table for the search: two 32-bit hashes of the state)
    let HS = 1; while (HS < seen.size * 2.5) HS <<= 1; const h1 = new Int32Array(HS), va = new Int16Array(HS).fill(-1), s = new Uint16Array(K); seen.forEach((v, k) => { for (let i = 0; i < K; i++) s[i] = k.charCodeAt(i); const [a, c] = hash2(s, 0, K); let x = a & (HS - 1); while (va[x] >= 0) x = (x + 1) & (HS - 1); h1[x] = c; va[x] = v; });
    M.ball = { HS: HS, h1: h1, va: va, size: seen.size }; return M.ball;
  }
  function hash2(a, o, K) { let h = 0, g = 0x1234567; for (let j = 0; j < K; j++) { const v = a[o + j]; h = Math.imul(h ^ v, 0x9E3779B1); h ^= h >>> 15; g = Math.imul(g ^ v, 0x85EBCA6B); g ^= g >>> 13; } h ^= h >>> 13; return [h, g | 0]; }
  function look(M, a, o) { const B = M.ball; let h = 0, g = 0x1234567; const K = M.K; for (let j = 0; j < K; j++) { const v = a[o + j]; h = Math.imul(h ^ v, 0x9E3779B1); h ^= h >>> 15; g = Math.imul(g ^ v, 0x85EBCA6B); g ^= g >>> 13; } h ^= h >>> 13; g |= 0; let x = h & (B.HS - 1); while (B.va[x] >= 0) { if (B.h1[x] === g) return B.va[x]; x = (x + 1) & (B.HS - 1); } return -1; }
  // starts [{ s, g }] (g: turns already spent) -> { word: layers, i: number of the start, len } | null.   o.width, o.limit (only shorter ones), o.ms
  function beam(M, starts, o) {
    const W = o.width || 5000, K = M.K, NL = M.NL, n = M.n, t1 = now() + (o.ms || 1e9), gmin = Math.min(...starts.map((s) => s.g)), back = [], HS = 1 << (32 - Math.clz32(W * 4)), hash = new Int32Array(HS), cand = NL * W, P = M.feats, NP = P.length; let lim = o.limit || 200, best = null, stop = 1e9;
    let cur = new Uint16Array(W * K), nxt = new Uint16Array(W * K), cl = new Int8Array(W), nl = new Int8Array(W), count = 0; const vq = new Int32Array(cand), cp = new Int32Array(cand), cm = new Int8Array(cand), srt = new Int32Array(cand), u = new Uint16Array(K);
    const val = () => { let v = 0; for (let k = 0; k < NP; k++) { const p = P[k], a = u[p.i] * p.m + u[p.j]; v += p.V[p.two ? a : a * p.q + u[p.k]]; } return v; };
    // puts the state that lies at the place m of nxt into the hash table, false: it is there already
    const fresh = (m) => { const o1 = m * K; let h = 0; for (let j = 0; j < K; j++) { h = Math.imul(h ^ nxt[o1 + j], 0x9E3779B1); h ^= h >>> 15; } h = (h ^ h >>> 13) & (HS - 1); for (;;) { const y = hash[h]; if (y < 0) { hash[h] = m; return true; } let same = true; for (let j = 0; j < K; j++) if (nxt[y * K + j] !== nxt[o1 + j]) { same = false; break; } if (same) return false; h = (h + 1) & (HS - 1); } };
    for (let d = gmin; d < lim && d <= stop; d++) {          // cur -> nxt = the states of the depth d
      const bp = new Int32Array(W), bm = new Int8Array(W); back[d] = { p: bp, m: bm }; hash.fill(-1); let m = 0;
      starts.forEach((s, i) => { if (s.g !== d || m >= W) return; nxt.set(s.s, m * K); if (!fresh(m)) return; nl[m] = -1; bp[m] = -1 - i; m++; });          // (starts come in at the depth of the turns spent on them)
      let c = 0;          // values of all children first
      for (let x = 0; x < count; x++) { const o0 = x * K, last = cl[x], la = last < 0 ? -1 : last / n | 0; for (let l = 0; l < NL; l++) { if (l <= last && (l / n | 0) === la) continue; for (let j = 0; j < K; j++) u[j] = cur[o0 + j]; const t = M.T[l]; for (let k = 0; k < t.length; k++) { const e = t[k]; u[e.i] = e.nx[u[e.i]]; } vq[c] = val(); cp[c] = x; cm[c] = l; c++; } }
      let hi = -1e9, lo = 1e9; for (let i = 0; i < c; i++) { if (vq[i] > hi) hi = vq[i]; if (vq[i] < lo) lo = vq[i]; } hi = Math.max(0, hi - lo); for (let i = 0; i < c; i++) vq[i] -= lo; const hist = new Int32Array(hi + 2); for (let i = 0; i < c; i++) hist[vq[i] + 1]++; for (let i = 1; i <= hi + 1; i++) hist[i] += hist[i - 1]; for (let i = 0; i < c; i++) srt[hist[vq[i]]++] = i;
      for (let r = 0; r < c && m < W; r++) {          // the best ones become states, each only once
        const i = srt[r], o0 = cp[i] * K, o1 = m * K, t = M.T[cm[i]]; for (let j = 0; j < K; j++) nxt[o1 + j] = cur[o0 + j]; for (let k = 0; k < t.length; k++) nxt[o1 + t[k].i] = t[k].nx[nxt[o1 + t[k].i]];
        if (!fresh(m)) continue; bp[m] = cp[i]; bm[m] = cm[i]; nl[m] = cm[i]; m++;
      }
      let q = cur; cur = nxt; nxt = q; q = cl; cl = nl; nl = q; count = m;
      for (let x = 0; x < count; x++) {
        const v = look(M, cur, x * K); if (v < 0 || d + (v >> 8) >= lim) continue; const word = []; let y = x, e = d, i; for (;; e--) { const p = back[e].p[y]; if (p < 0) { i = -1 - p; break; } word.push(back[e].m[y]); y = p; } word.reverse();
        const s = cur.slice(x * K, x * K + K); for (let z = v; z >> 8; z = look(M, s, 0)) { const l = z & 255; word.push(l); for (const t of M.T[l]) s[t.i] = t.nx[s[t.i]]; } best = { word: word, i: i, len: d + (v >> 8), at: d }; lim = best.len; if (stop > 1e8) stop = d + (o.after === undefined ? 3 : o.after);
      }
      if (now() > t1) break;
    }
    return best;
  }
  // values of the features, learned from random walks away from the goal (the value of a state should be the length of the walk); always the same walks, so always the same tables
  function learn(M, samples, kmax) {
    const K = M.K, NL = M.NL, n = M.n, P = M.feats, NP = P.length, w = P.map((p) => new Float32Array(p.size)), s = new Uint16Array(K), ix = new Int32Array(NP); let x32 = 123456789; const rnd = () => { x32 ^= x32 << 13; x32 ^= x32 >>> 17; x32 ^= x32 << 5; return (x32 >>> 0) / 4294967296; };
    for (let c = 0; c < samples;) {
      const a = (c > samples * 0.7 ? 0.03 : c > samples * 0.4 ? 0.09 : 0.3) / NP; s.fill(0); let last = -1;
      for (let k = 1; k <= kmax; k++) {
        let l; do l = Math.floor(rnd() * NL); while (last >= 0 && l <= last && (l / n | 0) === (last / n | 0)); last = l; const T = M.T[l]; for (let j = 0; j < T.length; j++) s[T[j].i] = T[j].nx[s[T[j].i]];
        let v = 0; for (let j = 0; j < NP; j++) { const p = P[j], b = s[p.i] * p.m + s[p.j], i = p.two ? b : b * p.q + s[p.k]; ix[j] = i; v += w[j][i]; } const u = a * (k - v); for (let j = 0; j < NP; j++) w[j][ix[j]] += u; c++;
      }
    }
    P.forEach((p, j) => { p.V = Int16Array.from(w[j], (v) => Math.round(v * 128)); });
  }

  // ---- states with a few other turns on top: every way to undo them.  A piece that is not turned by half turns only must be in one of the layers that are still to be turned back
  const TAX = [[1, 2], [2, 0], [0, 1]], quarter = (R, a, q) => { const [b, c] = TAX[a], o = R.slice(); for (let i = 0; i < 3; i++) { o[b * 3 + i] = -q * R[c * 3 + i]; o[c * 3 + i] = q * R[b * 3 + i]; } return o; }, diag = (R) => Math.abs(R[0]) + Math.abs(R[4]) + Math.abs(R[8]) > 2.9;
  // cells, rots of all pieces -> [{ w: [[layer, quarter turns 1, -1, 2], ...], cells, rots }, ...]: all ways with d turns after which every piece is turned by half turns only (a half turn can stand between two others)
  function undo(n, cells, rots, d) {
    const NP = cells.length, lay = (c, a) => a * n + (c[a] + n - 1) / 2;
    const cover = (cs, bad, k) => { if (!bad.length) return true; if (!k) return false; for (let a = 0; a < 3; a++) { const l = lay(cs[bad[0]], a); if (cover(cs, bad.filter((i) => lay(cs[i], a) !== l), k - 1)) return true; } return false; };
    const out = [], go = (cs, rs, k, w) => {
      const bad = []; for (let i = 0; i < NP; i++) if (!diag(rs[i])) bad.push(i); if (!bad.length) { if (!k) out.push({ w: w.slice(), cells: cs, rots: rs }); return; } if (!k || !cover(cs, bad, k)) return; const last = w.length ? w[w.length - 1][0] : -1;
      for (let l = 0; l < 3 * n; l++) { const a = l / n | 0; if (l <= last && (last / n | 0) === a) continue; const [b, c] = TAX[a]; for (const q of k > 1 ? [1, -1, 2] : [1, -1]) { const c2 = cs.slice(), r2 = rs.slice(); for (let i = 0; i < NP; i++) if (lay(cs[i], a) === l) { const o = cs[i].slice(); if (q === 2) { o[b] = -o[b]; o[c] = -o[c]; r2[i] = quarter(quarter(rs[i], a, 1), a, 1); } else { o[b] = -q * cs[i][c]; o[c] = q * cs[i][b]; r2[i] = quarter(rs[i], a, q); } c2[i] = o; } w.push([l, q]); go(c2, r2, k - 1, w); w.pop(); } }
    }; go(cells, rots, d, []); return out;
  }
  function create(shape, n) {
    const M = model(shape, n, { cap: 60000 }), HALF = Math.PI / 2; learn(M, 4e6, 18); ball(M, 12, 60000); let cur = null;
    // state { R, T, ang } -> starts for the beam: layers that stand crooked are put straight first (cube3-heli.js), then the quarter turns are undone
    function starts(st) {
      // (as few turns back as possible; when half turns cannot solve what they leave, one more)
      const back = root.RBC3H.straight(shape, n, st).filter((b) => b.S.pieces.every((pc) => root.RBC3H.whole(pc.R))).map((b) => ({ pre: b.pre, g: b.g, cells: root.RBC3H.cellsOf(b.S, n).map((c) => c.map((x) => 2 * x - (n - 1))), rots: b.S.pieces.map((pc) => pc.R.map((x) => Math.round(x))) }));
      for (let g = 0; g <= 5; g++) {
        const l = []; back.forEach((b) => { if (g < b.g) return; undo(n, b.cells, b.rots, g - b.g).forEach((q) => { const rot = q.rots.map((R) => V4.findIndex((v) => v[0] === R[0] && v[1] === R[4])); M.goals.forEach((t) => { const s = M.read(q.cells, rot, t); if (s) l.push({ s: s, g: g, turn: t, pre: b.pre.concat(q.w.map(([p, k]) => ({ p: p, a: k * HALF }))) }); }); }); }); if (l.length) return l.slice(0, 400);
      }
      return [];
    }
    function answer(width, limit) {
      const b = beam(M, cur.starts, { width: width, limit: limit }); if (!b) return null; const s = cur.starts[b.i], r = root.HSTAR.replay(shape, n, cur.st, s.pre.concat(b.word.map((l) => { const a = l / n | 0, k = l % n; return { p: a * n + (V4[s.turn][a] > 0 ? k : n - 1 - k), a: Math.PI }; })));
      if (r.error) { cur.err = r.error; return null; } r.turns = b.len; return r;
    }
    return {
      // { plan, sigs, turns } | { pass: true }: not a state of this kind | { error }
      solve: (st) => { cur = { st: st, starts: starts(st), step: 0 }; if (!cur.starts.length) return { pass: true }; const r = answer(4000); cur.len = r ? r.turns : 0; return r || { pass: true, why: cur.err || 'not found' }; },
      more: () => { if (!cur || !cur.len || cur.step > 1) return false; const r = answer([12000, 40000][cur.step++], cur.len); if (r) cur.len = r.turns; return r; },
      M: M, starts: starts,
    };
  }
  root.RBHALF = { model: model, ball: ball, beam: beam, learn: learn, undo: undo, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
