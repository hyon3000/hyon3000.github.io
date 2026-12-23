// Short solutions of the fisher cube from 4 layers on.  A scramble is a row of half turns and then a few quarter turns, so the quarter turns are undone first (every sequence of the fewest that leaves only half turns),
// the rest is solved with half turns alone.  Frame, poses and bands: heli-solve-fi.js (mech).
//
// The half-turn group.  Under half turns a piece only changes the signs of its coordinates: the cells (+-a, +-b, +-c) form an orbit, and an orbit has at most 96 arrangements.  The layers +a and -a of an axis do the same up
// to an element of an abelian group: leaving the signs out, a turn is a letter (axis, |coordinate|), an orbit has at most 24 classes, and the search has half as many turns to choose from.  A word of letters that solves all
// classes becomes a word of half turns by the choice of the signs, and that is a linear system over Z2: a changed sign adds a fixed vector to the end state (it depends only on the class at that time).  When no choice of
// signs is right, pairs of turns (both layers of a letter, 2 turns) or turns of a middle layer (1 turn) are put in, they add vectors of the same kind; the cheapest set is looked for by elimination in random order.
(function (root) {
  'use strict';
  const H = root.HELI, F = root.HFI, MATS = F.MATS, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const V4 = [0, 1, 2, 3].map((g) => [1, 1, 1].map((x, a) => (g && a !== g - 1 ? -1 : 1))), pid = (M) => MATS.findIndex((m) => m.every((x, i) => x === M[i])), V4ID = V4.map((e) => pid([e[0], 0, 0, 0, e[1], 0, 0, 0, e[2]]));          // the half turns of the whole puzzle about X, Y, Z (0 = none) and their poses
  const mul = (A, C) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * C[j] + A[i * 3 + 1] * C[3 + j] + A[i * 3 + 2] * C[6 + j] + 0; return r; };
  const QT = [[1, 0, 0, 0, 0, -1, 0, 1, 0], [0, 0, 1, 0, 1, 0, -1, 0, 0], [0, -1, 0, 1, 0, 0, 0, 0, 1]], TURN = QT.map((q) => { const l = [MATS.map((_, i) => i)]; for (let t = 1; t < 4; t++) l.push(l[t - 1].map((i) => pid(mul(q, MATS[i])))); return l; });          // TURN[axis][quarter turns][pose]
  const CLS = MATS.map((m) => [0, 1, 2].map((r) => [0, 1, 2].find((c) => m[r * 3 + c])).join('')), STILL = CLS.map((c) => c === '012');          // the poses that only turn axes over

  // ---------------------------------------------------------------- one kind of orbit: classes, letters and the abelian rest
  // slots: the layers through the orbit [axis, side], nx[slot][state], state 0 = solved
  function kindOf(N, slots, nx) {
    const up = Int32Array.from({ length: N }, (_, i) => i), find = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, join = (a, b) => { a = find(a); b = find(b); if (a === b) return false; up[Math.max(a, b)] = Math.min(a, b); return true; };
    const ax = [0, 1, 2].map((a) => slots.map((s, m) => (s[0] === a ? m : -1)).filter((m) => m >= 0)), both = ax.map((l) => (s) => (l.length === 2 ? nx[l[0]][nx[l[1]][s]] : nx[l[0]][s]));          // both layers of a letter (or the middle layer) turned
    for (let ch = true; ch;) { ch = false; for (let s = 0; s < N; s++) { for (const d of both) ch = join(s, d(s)) || ch; const r = find(s); for (const t of nx) ch = join(t[s], t[r]) || ch; } }
    const id = new Map(), cls = new Uint8Array(N), rep = []; for (let s = 0; s < N; s++) { const r = find(s); if (!id.has(r)) { id.set(r, id.size); rep.push(s); } cls[s] = id.get(r); }
    const word = [[]]; for (let l = [0]; l.length;) { const r = []; for (const s of l) nx.forEach((t, m) => { if (!word[t[s]]) { word[t[s]] = word[s].concat(m); r.push(t[s]); } }); l = r; }
    const run = (w, s) => { for (const m of w) s = nx[m][s]; return s; }, back = (w, s) => { for (let i = w.length - 1; i >= 0; i--) s = nx[w[i]][s]; return s; };
    const off = new Int16Array(N).fill(-1); let k = 0; off[0] = 0; for (let z = 0; z < N; z++) if (!cls[z] && off[z] < 0) { for (let y = 0; y < N; y++) if (off[y] >= 0 && off[y] < 1 << k) off[run(word[z], y)] = off[y] | 1 << k; k++; }          // the states of class 0 as vectors
    return { N: N, C: rep.length, k: k, cls: cls, off: off, nx: nx, ax: ax, let: ax.map((l) => (l.length === 2 ? Uint8Array.from(rep, (s) => cls[nx[l[0]][s]]) : null)), add: ax.map((l, a) => Uint8Array.from(rep, (s) => off[back(word[s], both[a](s))])) };          // add[axis][class]: what `both` adds to the end state
  }
  // ---------------------------------------------------------------- the model of a size: orbits, letters, tables
  // settings by size: exponent of the distances in the value, groups of orbits with a table, beam width, time of the search (ms); late: no answer after so much work = none (the page hands the state on)
  const SET = (n) => ({ tries: 12, max: 250, grow: 3, most: 1e5, stall: n <= 8 ? 30 : 25, pw: n <= 6 ? 2.5 : 3, sets: 160, ms: 1000, width: n <= 6 ? 1000 : n === 7 ? 600 : n === 8 ? 400 : 300, late: n <= 5 ? 2200 : n <= 8 ? 3000 : 2000 });
  const RATE = 2e5, WALL = 20000; let WK = 0;          // `late` counts work, not time, so that a slow computer finds what a fast one finds: table lookups, RATE of them are 1 ms on a fast one; but never longer than WALL ms
  function prep(M, o) {
    const n = M.n, m = n >> 1, S = M.S, FN = S.cfg.faceN.map(M.toF), FD = S.cfg.faceD + 1e-5, byAbs = new Map(), O = [], kinds = new Map(), need = [], L = []; let bits = 0;
    for (let a = 0; a < 3; a++) for (let j = 0; j < m; j++) L.push({ a: a, c: n - 1 - 2 * j, b: [a * n + j, a * n + n - 1 - j] });          // letters: axis, |coordinate|, its two bands
    M.cells.forEach((c, i) => { const k = c.map(Math.abs).join(); if (!byAbs.has(k)) byAbs.set(k, []); byAbs.get(k).push(i); });
    byAbs.forEach((ids, k) => {
      const abs = k.split(',').map(Number), polys = ids.map((i) => S.pieces[i].home.map((f) => ({ tag: f.tag, v: f.v.map(M.toF) }))), seen = polys.some((P) => P.some((f) => f.tag >= 0)), out = (e) => polys.some((P) => P.some((f) => f.v.some((p) => { const q = e(p); return FN.some((v) => dot(v, q) > FD); })));
      if (!seen && !MATS.some((R) => out((p) => [dot(R.slice(0, 3), p), dot(R.slice(3, 6), p), dot(R.slice(6, 9), p)]))) return;          // inside, and no pose sticks out
      ids.forEach((i) => need.push(i)); if (!seen && !V4.some((e) => out((p) => [p[0] * e[0], p[1] * e[1], p[2] * e[2]]))) return;
      const look = new Map(), sig = polys.map((P) => V4.map((e) => { const s = P.filter((f) => f.tag >= 0 || !seen).map((f) => f.tag + ':' + [0, 1, 2].map((a) => Math.round(f.v.reduce((t, p) => t + p[a], 0) * e[a] / f.v.length * 1000 + 0.3183))).sort().join('|'); if (!look.has(s)) look.set(s, look.size); return look.get(s); }));          // what a piece looks like after each of the four turns: pieces that look alike may change places
      const pos = ids.map((i) => V4.map((e) => M.cells[i].reduce((s, c, a) => s | (c * e[a] < 0 ? 1 << a : 0), 0))), code = (es) => { const o = [,,,,,,,,]; es.forEach((e, q) => { o[pos[q][e]] = sig[q][e]; }); return o.join(); };
      const slots = [], st = new Map(), list = [], add = (es) => { const c = code(es); if (!st.has(c)) { st.set(c, list.length); list.push(es); } return st.get(c); }; abs.forEach((c, a) => { slots.push([a, 0]); if (c) slots.push([a, 1]); });
      const nx = slots.map(() => []); add(ids.map(() => 0)); for (let j = 0; j < list.length; j++) slots.forEach((s, x) => nx[x].push(add(list[j].map((e, q) => (!abs[s[0]] || (pos[q][e] >> s[0] & 1) === s[1] ? e ^ (s[0] + 1) : e))))); if (list.length < 2) return;
      const kk = slots.join(';') + '|' + nx.join(';'); if (!kinds.has(kk)) kinds.set(kk, Object.assign(kindOf(list.length, slots, nx.map((l) => Uint8Array.from(l))), { id: kinds.size })); const K = kinds.get(kk);
      O.push({ abs: abs, ids: ids, K: K, bit: bits, state: (es) => st.get(code(es)), let: L.map((l) => (abs[l.a] === l.c ? K.let[l.a] : null)), add: L.map((l) => (abs[l.a] === l.c ? K.add[l.a] : null)), mid: [0, 1, 2].map((a) => (n % 2 && !abs[a] ? K.add[a] : null)), slot: slots, goal: [0, 1, 2, 3].map((g) => st.get(code(ids.map(() => g)))) }); bits += K.k;
    });
    const G = { n: n, M: M, L: L, O: O, bits: bits, W: (bits + 31) >> 5, need: need, cells: need.map((i) => M.cells[i]) };
    G.bandOf = new Uint8Array(need.length * 72); G.goodOf = new Uint8Array(need.length * 24);          // per piece and pose: its layers on the three axes, whether its axes are in place (the centres above and below look the same however they are turned)
    need.forEach((ci, k) => { const c = M.cells[ci], top = !c[0] && !c[2]; MATS.forEach((m, p) => { G.goodOf[k * 24 + p] = STILL[p] || (top && m[4] !== 0) ? 1 : 0; for (let a = 0; a < 3; a++) G.bandOf[(k * 24 + p) * 3 + a] = a * n + (n - 1 - (m[a * 3] * c[0] + m[a * 3 + 1] * c[1] + m[a * 3 + 2] * c[2])) / 2; }); }); G.o = Object.assign(SET(n), o); Object.assign(G, tables(G, G.o.pw, G.o.sets)); return G;
  }
  // distance tables of groups of up to four orbits: an axis and a layer fixed, two layers on each of the other two axes.  The value of a state is the sum of the squares of the distances
  function tables(G, pw, MAX) {
    const O = G.O, nl = G.L.length, at = new Map(), cs = [], raw = [], seen = new Set(); O.forEach((x, i) => { if (x.K.C > 1) at.set(x.abs.join(), i); }); for (let c = G.n - 1; c >= 0; c -= 2) cs.push(c);
    for (let a = 0; a < 3; a++) for (const x of cs) cs.forEach((u, i) => cs.slice(i + 1).forEach((u2) => cs.forEach((v, k) => cs.slice(k + 1).forEach((v2) => {
      const l = [[u, v], [u, v2], [u2, v], [u2, v2]].map((q) => { const c = []; c[a] = x; c[(a + 1) % 3] = q[0]; c[(a + 2) % 3] = q[1]; return at.get(c.join()); }).filter((q) => q !== undefined).sort((p, q) => p - q), key = l.join(); if (l.length > 1 && !seen.has(key)) { seen.add(key); raw.push(l); }
    }))));
    let sets = raw.filter((l) => !raw.some((s) => s.length > l.length && l.every((x) => s.includes(x))));          // (not the ones that are part of another one)
    if (sets.length > MAX) {          // large sizes: a part of them, every orbit about equally often
      const cov = new Float64Array(O.length), pick = []; let left = sets.map((s, i) => s); while (pick.length < MAX) { let b = 0, bv = 1e9; left.forEach((s, i) => { let v = 0; for (const x of s) v += cov[x]; v = v / s.length - s.length * 0.3 + (i * 7919 % 101) * 1e-3; if (v < bv) { bv = v; b = i; } }); const s = left[b]; pick.push(s); s.forEach((x) => cov[x]++); left.splice(b, 1); } sets = pick;
    }
    const memo = new Map(), parts = []; let size = 0; const off = sets.map((s) => {
      const T = []; for (let l = 0; l < nl; l++) if (s.some((i) => O[i].let[l])) T.push(s.map((i) => O[i].let[l])); const key = s.map((i) => O[i].K.id).join() + '|' + T.map((t) => t.map((x) => (x ? 1 : 0)).join('')).join() + '|' + G.L.filter((_, l) => s.some((i) => O[i].let[l])).map((l) => l.a).join(''); if (memo.has(key)) return memo.get(key);
      const c = s.map((i) => O[i].K.C), k = c.length, N = c.reduce((a, b) => a * b, 1), d = new Uint8Array(N).fill(255), q = new Int32Array(N), e = new Array(k); let qt = 1; d[0] = 0;
      for (let qh = 0; qh < qt; qh++) { let v = q[qh]; const t = d[v] + 1; for (let i = k - 1; i >= 0; i--) { e[i] = v % c[i]; v = (v - e[i]) / c[i]; } for (const m of T) { let u = 0; for (let i = 0; i < k; i++) u = u * c[i] + (m[i] ? m[i][e[i]] : e[i]); if (d[u] === 255) { d[u] = t; q[qt++] = u; } } }
      memo.set(key, size); parts.push(Uint16Array.from(d, (x) => (x === 255 ? 9999 : Math.round(Math.pow(x, pw))))); size += N; return size - N;
    });
    const TT = new Uint16Array(size); { let o = 0; parts.forEach((d) => { TT.set(d, o); o += d.length; }); }
    // per letter: the sets it touches, as places in the digit array (class of orbit i at i, after the letter at no + i, a zero at 2 no) and factors
    const no = O.length, mk = (l) => { const I = [], P = [], X = []; sets.forEach((s, j) => { if (l >= 0 && !s.some((i) => O[i].let[l])) return; I.push(j); let f = 1; const p = [], x = []; for (let q = s.length - 1; q >= 0; q--) { p.push(l >= 0 && O[s[q]].let[l] ? no + s[q] : s[q]); x.push(f); f *= O[s[q]].K.C; } while (p.length < 4) { p.push(2 * no); x.push(0); } P.push(...p); X.push(...x); }); return { I: Int32Array.from(I), P: Int32Array.from(P), X: Int32Array.from(X), o: Int32Array.from(I.map((j) => off[j])), ch: l < 0 ? [] : O.map((x, i) => i).filter((i) => O[i].let[l]) }; };
    return { sets: sets, TT: TT, all: mk(-1), prog: G.L.map((_, l) => mk(l)), bytes: size * 2 };
  }

  // ---------------------------------------------------------------- the quarter turns
  // one round of iterative deepening: every way of exactly L turns (quarter turns, half turns between them) after which every piece has its axes in place and every orbit can be solved with half turns alone, at most
  // 48 -> [{ w: [[band, t], ...], ps, s: states of the orbits }, ...], or null when the time is up.  Lower bound: pieces with an axis out of place that share no layer with each other (until a piece is turned it stays
  // where it is, so each of them needs a turn of its own).  A half turn never comes last (it would not change whether the orbits can be solved)
  function quarters(G, ps0, L, end) {
    const n = G.n, N = G.need.length, nb = 3 * n, BD = G.bandOf, GD = G.goodOf, used = new Uint8Array(nb), buf = [], w = [], out = []; let nodes = 0, stop = false;
    const low = (ps) => { used.fill(0); let k = 0; for (let i = 0; i < N; i++) { const j = i * 24 + ps[i]; if (GD[j]) continue; const x = BD[3 * j], y = BD[3 * j + 1], z = BD[3 * j + 2]; if (used[x] | used[y] | used[z]) continue; used[x] = used[y] = used[z] = 1; k++; } return k; };
    (function rec(ps, d, last) {
      if (++nodes % 256 === 0 && performance.now() > end) stop = true; if (stop || d + low(ps) > L) return;
      if (d === L) { const s = orbitStates(G, ps); if (s) { out.push({ w: w.slice(), ps: Int8Array.from(ps), s: s }); if (out.length >= 48) stop = true; } return; }
      const q = buf[d] || (buf[d] = new Int8Array(N)), ts = d + 1 < L ? [1, 3, 2] : [1, 3];
      for (let b = 0; b < nb; b++) {
        const a = (b / n) | 0; if (b === last || (last >= 0 && a === ((last / n) | 0) && b < last)) continue;          // (turns of one axis commute: in the order of the bands)
        for (const t of ts) { const T = TURN[a][t]; let k = 0; q.set(ps); for (let i = 0; i < N; i++) if (BD[(i * 24 + ps[i]) * 3 + a] === b) { q[i] = T[ps[i]]; k++; } if (!k) break; w.push([b, t]); rec(q, d + 1, b); w.pop(); if (stop) return; }
      }
    })(Int8Array.from(ps0), 0, -1);
    return stop && out.length < 48 ? null : out;
  }
  // poses of the pieces G.need -> the states of the orbits, or null: some orbit is not in the half-turn group
  function orbitStates(G, ps) { const e = new Int8Array(G.M.cells.length); G.need.forEach((i, k) => { const x = V4ID.indexOf(ps[k]); e[i] = x >= 0 ? x : MATS[ps[k]][4] > 0 ? 0 : 1; }); const s = G.O.map((x) => x.state(x.ids.map((i) => e[i]))); return s.every((x) => x !== undefined) ? s : null; }

  // the quick way first: every shortest sequence (at most max turns) of quarter turns after which no piece has an axis exchanged, only layers that bring more pieces home than they take away (that is how a scramble
  // ends): [{ w: [[band, t], ...], ps: poses }, ...]; ps: poses of the pieces G.need.  halves: half turns may stand between them (the scrambler turns a layer once more when it meets it again)
  function quick(G, ps0, max, halves) {
    const n = G.n, N = G.need.length, C = G.cells, co = new Int32Array(24 * 9); MATS.forEach((m, i) => co.set(m, i * 9)); const out = [], cap = new Int32Array(3 * n); let limit = max;
    const free = C.map((c) => !c[0] && !c[2]), good = (i, p) => STILL[p] || (free[i] && MATS[p][4] !== 0);          // (the centres above and below look the same however they are turned)
    C.forEach((c) => { for (let a = 0; a < 3; a++) cap[a * n + (n - 1 - c[a]) / 2]++; }); const most = Math.max(...cap);
    const gains = (ps) => { const gain = new Int32Array(3 * n); for (let i = 0; i < N; i++) { const p = ps[i], g = good(i, p) ? 1 : 0, c = C[i]; for (let a = 0; a < 3; a++) { const d = (good(i, TURN[a][1][p]) ? 1 : 0) - g; if (d) gain[a * n + (n - 1 - co[p * 9 + a * 3] * c[0] - co[p * 9 + a * 3 + 1] * c[1] - co[p * 9 + a * 3 + 2] * c[2]) / 2] += d; } } return gain; };
    (function rec(ps, w) {
      let bad = 0; for (let i = 0; i < N; i++) if (!good(i, ps[i])) bad++; if (!bad) { if (w.length < limit) { limit = w.length; out.length = 0; } out.push({ w: w, ps: ps }); return; } if (bad > (limit - w.length) * most) return;
      const last = w.length ? w[w.length - 1][0] : -1, l = [], gain = gains(ps); for (let b = 0; b < 3 * n; b++) if (gain[b] > 0 && (last < 0 || Math.floor(b / n) !== Math.floor(last / n) || b > last)) l.push(b); l.sort((x, y) => gain[y] - gain[x]);
      for (const b of l) for (const t of [1, 3]) rec(turnAll(G, ps, b, t), w.concat([[b, t]]));
      if (halves && bad <= (limit - w.length - 1) * most) for (const b of l) rec(turnAll(G, ps, b, 2), w.concat([[b, 2]]));
    })(ps0, []);
    return out;
  }
  function turnAll(G, ps, b, t) { const n = G.n, a = Math.floor(b / n), x = n - 1 - 2 * (b % n), T = TURN[a][t]; return ps.map((p, i) => { const c = G.cells[i], m = MATS[p]; return m[a * 3] * c[0] + m[a * 3 + 1] * c[1] + m[a * 3 + 2] * c[2] === x ? T[p] : p; }); }

  // ---------------------------------------------------------------- the signs
  // s0: states of the orbits, w: letters that solve all classes -> { cost, turns: [band, ...] } (cost: turns that had to be put in), or null
  function signs(G, s0, w, tries, rnd) {
    const O = G.O, no = O.length, W = G.W, st = Uint8Array.from(s0), at = [], nw = w.length;
    for (let i = 0; i <= nw; i++) { at.push(Uint8Array.from(st, (s, o) => O[o].K.cls[s])); if (i < nw) { const l = w[i], a = G.L[l].a; for (let o = 0; o < no; o++) if (O[o].let[l]) st[o] = O[o].K.nx[O[o].K.ax[a][0]][st[o]]; } }          // (every letter with its + layer)
    const vec = (f) => { const v = new Uint32Array(W + 1); for (let o = 0; o < no; o++) { const x = f(O[o], o), b = O[o].bit; if (x) { v[b >> 5] |= x << (b & 31); if ((b & 31) > 30) v[(b >> 5) + 1] |= x >>> 1; } } return v; }, col = [], what = [], put = (v, x) => { col.push(v); what.push(x); };
    w.forEach((l, i) => put(vec((q, o) => (q.add[l] ? q.add[l][at[i][o]] : 0)), { c: 0, i: i })); for (const g of [1, 2]) put(vec((q) => q.K.off[q.goal[g]]), { c: 0, i: -1 });          // free: the signs, and two half turns of the whole puzzle
    const free = col.length, seen = new Set(), extra = (v, x) => { const k = v.join(); if (seen.has(k) || !v.some((y) => y)) return; seen.add(k); put(v, x); };
    if (G.n % 2) for (let a = 0; a < 3; a++) for (let i = 0; i <= nw; i++) extra(vec((q, o) => (q.mid[a] ? q.mid[a][at[i][o]] : 0)), { c: 1, i: i, b: [a * G.n + (G.n >> 1)] }); G.L.forEach((q0, l) => { for (let i = 0; i <= nw; i++) extra(vec((q, o) => (q.add[l] ? q.add[l][at[i][o]] : 0)), { c: 2, i: i, b: q0.b }); });
    // elimination: basis rows with the set of columns they are made of; the free columns come first, then the others in random order
    const nc = (col.length + 31) >> 5, tg = vec((q, o) => q.K.off[st[o]]); let best = null; const base = { p: [], r: [], q: [] };
    const red = (B, v, c) => { for (let i = 0; i < B.p.length; i++) { const p = B.p[i]; if (v[p >> 5] >>> (p & 31) & 1) { const r = B.r[i], q = B.q[i]; for (let k = 0; k < W; k++) v[k] ^= r[k]; for (let k = 0; k < nc; k++) c[k] ^= q[k]; } } for (let k = 0; k < W; k++) if (v[k]) return k * 32 + 31 - Math.clz32(v[k]); return -1; };
    const ins = (B, j) => { const v = col[j].slice(), c = new Uint32Array(nc); c[j >> 5] |= 1 << (j & 31); const p = red(B, v, c); if (p >= 0) { B.p.push(p); B.r.push(v); B.q.push(c); } return p; };
    for (let j = 0; j < free; j++) ins(base, j);
    const v0 = tg.slice(), c0 = new Uint32Array(nc), done = red(base, v0, c0) < 0;
    for (let t = 0; t < (done ? 1 : tries); t++) {
      let v = v0, c = c0; if (!done) { const B = { p: base.p.slice(), r: base.r.slice(), q: base.q.slice() }, o = []; for (let j = free; j < col.length; j++) o.push([what[j].c * 2 + rnd() * (t % 3 + 1), j]); o.sort((x, y) => x[0] - y[0]); v = v0.slice(); c = c0.slice(); for (let i = 0; i < o.length && red(B, v, c) >= 0; i++) ins(B, o[i][1]); if (red(B, v, c) >= 0) return null; }
      let cost = 0; for (let j = free; j < col.length; j++) if (c[j >> 5] >>> (j & 31) & 1) cost += what[j].c; if (!best || cost < best.cost) best = { cost: cost, c: c }; if (!cost) break;
    }
    const turns = [], more = Array.from({ length: nw + 1 }, () => []), on = (j) => best.c[j >> 5] >>> (j & 31) & 1; for (let j = free; j < col.length; j++) if (on(j)) more[what[j].i].push(...what[j].b); for (let i = 0; i <= nw; i++) { turns.push(...more[i]); if (i < nw) turns.push(G.L[w[i]].b[on(i)]); } return { cost: best.cost, turns: turns };
  }

  // ---------------------------------------------------------------- the search: a beam over the letter words of all starts at once
  // starts [{ s: states of the orbits, k: turns made before }] -> { i, turns: [band, ...], len }; ms: time to use, late: work after which it gives up without an answer (with a bound, that is a better answer than the known one: also after ms), wall: the longest time for that
  const HI = 1 << 19;          // (larger values are not told apart)
  function search(G, starts, o) {
    const now = () => performance.now(), t0 = now(), O = G.O, no = O.length, nl = G.L.length, TT = G.TT, A = G.all, ns = G.sets.length, w0 = WK, per = ns + G.prog.reduce((a, g) => a + g.ch.length + g.I.length, 0); let sd = 7; const rnd = () => { sd = Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (sd >>> 0) / 4294967296; };
    const Z = O.map((x) => [0, 1].map(() => Int32Array.from({ length: x.K.C }, () => (rnd() * 4294967296) | 0))), cap = o.width; let S = new Uint8Array(cap * no), S2 = new Uint8Array(cap * no), V = new Int32Array(cap), V2 = new Int32Array(cap), cnt = 0; const D = new Int32Array(2 * no + 1), old = new Int32Array(ns), CV = new Int32Array((cap + 64) * nl), hist = new Int32Array(HI + 1);
    const lv = [], kmin = Math.min(...starts.map((s) => s.k)); let best = null, hits = 0, nos = 0, low = 1e9, lowAt = 0, W = cap; const lim = () => (best ? best.len : o.bound || 1e9); const hs = 1 << Math.ceil(Math.log2(cap * 3)), tab = new Int32Array(hs), h1 = new Int32Array(cap), h2 = new Int32Array(cap);
    const value = (b) => { let v = 0; for (let k = 0; k < no; k++) D[k] = S[b + k]; for (let k = 0; k < ns; k++) { const j = k * 4, x = TT[A.o[k] + D[A.P[j]] * A.X[j] + D[A.P[j + 1]] * A.X[j + 1] + D[A.P[j + 2]] * A.X[j + 2] + D[A.P[j + 3]] * A.X[j + 3]]; old[k] = x; v += x; } return v; };
    const word = (d, i) => { const w = []; for (; lv[d].p[i] >= 0; d--) { w.unshift(lv[d].l[i]); i = lv[d].p[i]; } return { w: w, e: -1 - lv[d].p[i] }; };
    const hit = (d, i, l) => { const q = i < 0 ? { w: [], e: -1 - i } : word(d, i); if (l >= 0) q.w.push(l); const st = starts[q.e]; if (st.k + q.w.length >= lim()) return; hits++; const r = signs(G, st.s, q.w, o.tries, rnd), len = r ? st.k + q.w.length + r.cost : 0; if (!r) nos++; if (r && len < lim()) best = { i: q.e, turns: r.turns, len: len, letters: q.w.length, at: now() - t0 }; };
    for (let d = kmin; d < o.max; d++) {
      // the starts that join at this level
      let L = lv[d]; if (!L) L = lv[d] = { p: new Int32Array(cap), l: new Uint8Array(cap) }; const keys = new Set();
      starts.forEach((s, e) => { if (s.k !== d) return; const c = O.map((x, i) => x.K.cls[s.s[i]]); if (c.every((x) => !x)) { hit(d, -1 - e, -1); return; } const k = c.join(); if (keys.has(k)) return; keys.add(k); const i = cnt < cap ? cnt++ : cap - 1; S.set(c, i * no); L.p[i] = -1 - e; L.l[i] = 255; });
      if (d + 1 >= lim()) break; const t = now() - t0; if (best || o.bound ? t > o.ms : (WK - w0) / RATE > o.late || t > (o.wall || WALL)) break; WK += cnt * per;
      // values of all children
      for (let i = 0; i < cnt; i++) {
        const b = i * no, v = value(b), la = L.l[i], e = i * nl; for (let l = 0; l < nl; l++) {
          if (l === la) { CV[e + l] = -1; continue; } const g = G.prog[l], ch = g.ch, I = g.I, P = g.P, X = g.X, of = g.o; for (let k = 0; k < ch.length; k++) { const q = ch[k]; D[no + q] = O[q].let[l][D[q]]; } let x = v;
          for (let k = 0, j = 0; k < I.length; k++, j += 4) x += TT[of[k] + D[P[j]] * X[j] + D[P[j + 1]] * X[j + 1] + D[P[j + 2]] * X[j + 2] + D[P[j + 3]] * X[j + 3]] - old[I[k]]; CV[e + l] = x >= HI ? HI - 1 : x;
        }
      }
      // the best ones in order of their values
      const m = cnt * nl; hist.fill(0); let lm = 1e9; for (let i = 0; i < m; i++) if (CV[i] >= 0) { hist[CV[i] + 1]++; if (CV[i] < lm) lm = CV[i]; } if (lm < low) { low = lm; lowAt = d; } else if (!best && d - lowAt > o.stall) break; for (let i = 1; i <= HI; i++) hist[i] += hist[i - 1]; const ord = new Int32Array(hist[HI]); for (let i = 0; i < m; i++) if (CV[i] >= 0) ord[hist[CV[i]]++] = i;          // (stall: no better value for a long time, the beam is stuck)
      const N = lv[d + 1] = { p: new Int32Array(cap), l: new Uint8Array(cap) }; let c2 = 0; tab.fill(0);
      for (let y = 0; y < ord.length && c2 < W; y++) {
        const x = ord[y], l = x % nl, i = (x - l) / nl, b = i * no, e = c2 * no; if (!CV[x]) { hit(d, i, l); continue; } let a1 = 0, a2 = 0; for (let k = 0; k < no; k++) { const f = O[k].let[l], q = f ? f[S[b + k]] : S[b + k]; S2[e + k] = q; a1 ^= Z[k][0][q]; a2 ^= Z[k][1][q]; }
        let h = a1 & (hs - 1); while (tab[h] && (h1[tab[h] - 1] !== a1 || h2[tab[h] - 1] !== a2)) h = (h + 1) & (hs - 1); if (tab[h]) continue; tab[h] = c2 + 1; h1[c2] = a1; h2[c2] = a2; N.p[c2] = i; N.l[c2++] = l;
      }
      const q = S; S = S2; S2 = q; cnt = c2; if (!cnt) break;
    }
    search.why = { hits: hits, nos: nos, low: low, ms: Math.round(now() - t0) }; if (best) best.info = { hits: hits, ms: Math.round(now() - t0), at: Math.round(best.at), letters: best.letters }; return best;
  }

  // poses of all pieces -> the starts of the search: what is left when the quarter turns are undone, [{ s: states of the orbits, k: turns made, w: these turns, v: the view }, ...]; none: no way of at most o.max turns
  // found in o.ms (mixed by hand).  Views: the puzzle as it stands, and seen after a quarter turn about the vertical axis (its half turns are free in `signs`)
  function starts(G, ps, o) {
    o = Object.assign({ max: 8, ms: 500 }, o); const M = G.M, end = performance.now() + o.ms, out = [];
    const views = M.good.filter((g) => g[4] > 0 && (g[0] > 0 || g[2] > 0)).map((g) => { const t = [g[0], g[3], g[6], g[1], g[4], g[7], g[2], g[5], g[8]]; return { t: t, map: MATS.map((r) => pid(mul(t, r))) }; }), vps = views.map((v) => G.need.map((i) => v.map[ps[i]]));
    for (let h = 0, lim = 4; h < 2 && !out.length; h++) vps.forEach((p, f) => { const l = quick(G, p, lim, h > 0); if (l.length) lim = l[0].w.length; l.forEach((q) => { const s = orbitStates(G, q.ps); if (s) out.push({ s: s, k: q.w.length, w: q.w, v: views[f].t }); }); });
    for (let L = 0; L <= o.max && !out.length; L++) for (let f = 0; f < views.length; f++) { const l = quarters(G, vps[f], L, end); if (!l) return out; l.forEach((q) => out.push({ s: q.s, k: L, w: q.w, v: views[f].t })); }          // (then the complete search, while the time lasts)
    starts.L = out.length ? out[0].k : -1; return out;
  }
  // poses of all pieces -> [[band, quarter turns], ...] or null: not a scramble (too many quarter turns), or no answer in time
  function solve(G, ps, o) {
    o = Object.assign({}, G.o, o); const t0 = performance.now(), w0 = WK, used = () => (WK - w0) / RATE, st = starts(G, ps), t1 = performance.now() - t0; if (!st.length) return null;
    let r = null, w = o.width, pass = 0; for (;;) {          // a beam of the given width first; while the time lasts, beams `grow` times as wide that only take shorter answers
      const ts = performance.now(), x = search(G, st, Object.assign({}, o, { width: w, ms: o.ms - (ts - t0), late: o.late - used(), wall: WALL - (ts - t0), bound: r ? r.len : 0 })), te = performance.now(); pass++; if (x) r = x;
      const g = r ? o.grow : 2; if (w * g > o.most || (r ? (te - t0) + (te - ts) * g * 1.2 > o.ms : used() > o.late - 300 || te - t0 > WALL)) { if (!r) return null; break; } w *= g;          // (a beam that got stuck is tried again, twice as wide, as long as there is time; the search itself stops at `late`)
    }
    const q = st[r.i], n = G.n, out = []; for (const [b, x] of q.w.concat(r.turns.map((b) => [b, 2]))) {
      const a = Math.floor(b / n), i = [0, 1, 2].find((k) => q.v[a * 3 + k]), up = q.v[a * 3 + i] > 0, m = [i * n + (up ? b % n : n - 1 - b % n), up ? x : 4 - x];          // (a band of the view -> the band of the puzzle)
      let j = out.length - 1; while (j >= 0 && Math.floor(out[j][0] / n) === i && out[j][0] !== m[0]) j--; if (j >= 0 && out[j][0] === m[0]) { out[j][1] = (out[j][1] + m[1]) % 4; if (!out[j][1]) out.splice(j, 1); } else out.push(m);          // (two turns of one layer in a row are one)
    }
    solve.info = Object.assign({ starts: st.length, find: Math.round(t1), quarter: q.k, half: r.turns.length, width: w, pass: pass }, r.info); return out;
  }
  root.HFIH = { prep: prep, starts: starts, solve: solve, quarters: quarters, orbitStates: orbitStates, search: search, signs: signs };
})(typeof window !== 'undefined' ? window : globalThis);
