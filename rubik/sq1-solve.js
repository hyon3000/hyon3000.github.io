// Square-1 solver (n = 1, 12 sectors, 16 pieces): shortest solutions, a turn of the top, of the bottom and a slice count 1 each.  It knows nothing of the scramble.  Runs as a Web Worker and as a plain script of sq1.html.
// Depth-first search with a growing length and one table: the exact number of turns that two corners and the two edges next to them (c0 e0 c1 e1) need, for every shape, middle layer and parity (46 million places in
// 23 MB, built in the worker up to 16 turns, 15 = more).  The table is looked at from 8 sides (the pieces of a layer renamed by quarter turns: at most 1 more in truth; the puzzle seen from below), states searched before
// are kept in a hash table.  A quick pass drops states whose 8 values are too large in sum (limits learned from shortest solutions) and so finds a good length first; the full search then only has to look below it.
// A state here is a position in which the slice is possible: shape = the four halves (top right, top left, bottom right, bottom left; a half = a row of corners 2 and edges 1 with the sum 6), then corners and edges in
// reading order (sectors 0 .. 11 of the top, then of the bottom).  Only the right half is ever sliced (slicing the left one is the same but for a turn of the whole puzzle).
(function (root) {
  'use strict';
  const P4 = 1680, PR = 56, ROW = PR * PR / 2, HBITS = 20, RMIN = 8, FAR = 28;          // ordered places of 4 and of 2 of 8 pieces, bytes of a row of the table (4 bits a value), size of the hash table, turns left from which it is used, length from which on a state is far away
  // limits for the sum of the 8 values just after a slice, by turns left (the largest sum there is: 120; from 26 turns on none, or a state whose every slice leads to a larger one would never be solved)
  const QUICK = [999, 999, 999, 999, 18, 24, 31, 39, 46, 53, 59, 65, 71, 77, 82, 87, 93, 97, 102, 105, 108, 111, 112, 114, 115];
  let M = null, D = null, HT = null;

  function rank(q, k) { let r = 0; for (let i = 0; i < k; i++) { let c = q[i]; for (let j = 0; j < i; j++) if (q[j] < q[i]) c--; r = r * (8 - i) + c; } return r; }
  function unrank(r, k) { const d = [], q = [], u = []; for (let i = k - 1; i >= 0; i--) { d[i] = r % (8 - i); r = Math.floor(r / (8 - i)); } for (let i = 0; i < k; i++) { let c = d[i], v = 0; for (;; v++) if (!u[v]) { if (!c) break; c--; } u[v] = 1; q.push(v); } return q; }
  function model() {
    if (M) return M;
    const half = [], hid = {}, pos = {}, sh = [], ops = [], oid = {}, sgn = [], num = (w, x) => w.split(x).length - 1, rev = (w) => w.split('').reverse().join('');
    (function add(w, n) { if (!n) { hid[w] = half.length; half.push(w); return; } add(w + '1', n - 1); if (n > 1) add(w + '2', n - 2); })('', 6);
    for (const a of half) for (const b of half) for (const c of half) for (const d of half) if (num(a + b + c + d, '2') === 8) { pos[[a, b, c, d]] = sh.length; sh.push([a, b, c, d]); }
    const op = (p) => { const k = p.join(''); if (oid[k] === undefined) { oid[k] = ops.length; ops.push(p); let q = 0; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (p[j] < p[i]) q ^= 1; sgn.push(q); } return oid[k]; };          // new list[i] = old list[p[i]]
    const id8 = [0, 1, 2, 3, 4, 5, 6, 7], turnOp = (off, len, k) => op(id8.map((i) => (i >= off && i < off + len ? off + (i - off + k) % len : i))), sliceOp = (a, c, b) => op(id8.slice(c, c + b).reverse().concat(id8.slice(a, c), id8.slice(0, a).reverse(), id8.slice(c + b)));
    const cuts = (ring) => { const out = []; let kc = 0, ke = 0, am = 0; for (let i = 0; i < ring.length; i++) { const w = ring.slice(i) + ring.slice(0, i); let t = 0, j = 0; while (t < 6) t += +w[j++]; if (t === 6 && i) out.push([w.slice(0, j), w.slice(j), kc, ke, am]); if (ring[i] === '2') kc++; else ke++; am += +ring[i]; } return out; };
    const NS = sh.length, mv = [], O = new Uint32Array(2 * NS + 1), m = { sh: sh, pos: pos, NS: NS, O: O, SZ: new Uint16Array(NS), SC: new Uint32Array(NS), SE: new Uint32Array(NS), GZ: new Uint16Array(NS), V: new Uint32Array(NS) };          // O: first turn of (layer, shape)
    for (let l = 0; l < 2; l++) for (let s = 0; s < NS; s++) {
      const h = sh[s], c0 = num(h[0] + h[1], '2'), e0 = num(h[0] + h[1], '1'); O[l * NS + s] = mv.length;
      for (const [r, f, kc, ke, am] of cuts(h[2 * l] + h[2 * l + 1])) { const c = turnOp(l ? c0 : 0, l ? 8 - c0 : c0, kc), e = turnOp(l ? e0 : 0, l ? 8 - e0 : e0, ke); mv.push([4 * pos[l ? [h[0], h[1], r, f] : [r, f, h[2], h[3]]] + (sgn[c] ^ sgn[e]), c * P4, e * P4, am]); }
      if (!l) { const c = sliceOp(num(h[0], '2'), c0, num(h[2], '2')), e = sliceOp(num(h[0], '1'), e0, num(h[2], '1')); m.SZ[s] = 4 * pos[[rev(h[2]), h[1], rev(h[0]), h[3]]] + 2 + (sgn[c] ^ sgn[e]); m.SC[s] = c * P4; m.SE[s] = e * P4; m.GZ[s] = 4 * pos[[h[2], h[3], h[0], h[1]]] + (c0 & 1); m.V[s] = (1 + c0) * 4 * P4; }
    }
    O[2 * NS] = mv.length; m.TZ = Uint16Array.from(mv, (x) => x[0]); m.TC = Uint32Array.from(mv, (x) => x[1]); m.TE = Uint32Array.from(mv, (x) => x[2]); m.TA = Uint8Array.from(mv, (x) => x[3]);
    const inv = ops.map((p) => { const q = []; p.forEach((x, i) => { q[x] = i; }); return q; });
    m.M4 = new Uint16Array(ops.length * P4); m.M2 = new Uint16Array(ops.length * PR);          // places of 4 / 2 pieces after an operation
    for (let i = 0; i < P4; i++) { const q = unrank(i, 4); for (let o = 0; o < ops.length; o++) m.M4[o * P4 + i] = rank(q.map((x) => inv[o][x]), 4); }
    for (let i = 0; i < PR; i++) { const q = unrank(i, 2); for (let o = 0; o < ops.length; o++) m.M2[o * PR + i] = rank(q.map((x) => inv[o][x]), 2); }
    m.PC = new Uint16Array(10 * 4 * P4); m.PE = new Uint16Array(10 * 4 * P4);          // places of the four pieces of a layer -> part of the place in the table: view 0 = top pieces, 1 + c = bottom pieces seen from below with c corners in the top; four names each
    for (let i = 0; i < P4; i++) { const q = unrank(i, 4); for (let v = 0; v < 10; v++) for (let j = 0; j < 4; j++) { const at = (d) => rank([q[j], q[(j + 1) & 3]].map((x) => (x - d + 16) % 8), 2), k = (4 * v + j) * P4 + i; m.PC[k] = at(v ? v - 1 : 0) * PR; m.PE[k] = at(v ? 14 - 2 * v : 0); } }
    m.goal = 4 * pos[['2121', '2121', '2121', '2121']]; m.idA = rank([0, 1, 2, 3], 4); m.idB = rank([4, 5, 6, 7], 4); return (M = m);
  }

  // ---- the table, level after level from the solved state: value = turns - 2 (0 = up to 2 turns, 15 = 17 or more)
  function build() {
    if (D) return; const m = model(), NS = m.NS, NZ = 4 * NS, maps = {}, L = new Uint16Array(2 * ROW), W = ROW / 4; let cur = new Uint8Array(NZ), nx = new Uint8Array(NZ); const T = new Uint8Array(NZ * ROW).fill(255), T32 = new Uint32Array(T.buffer);
    const map = (c, e) => { const k = c * 64 + e / P4; if (!maps[k]) { const a = (c / P4) * PR, b = (e / P4) * PR, t = (maps[k] = new Uint16Array(PR * PR)); for (let i = 0; i < PR * PR; i++) t[i] = m.M2[a + (i / PR | 0)] * PR + m.M2[b + i % PR]; } return maps[k]; };
    const slices = Array.from(m.SZ, (z, s) => map(m.SC[s], m.SE[s])), turns = Array.from(m.TZ, (z, k) => map(m.TC[k], m.TE[k]));
    let list = [[m.goal, rank([0, 1], 2) * PR + rank([0, 1], 2)]]; const put = (z, i, out) => { const b = z * ROW + (i >> 1), h = (i & 1) << 2; if ((T[b] >> h & 15) === 15) { T[b] ^= 15 << h; out.push([z, i]); cur[z] = 1; } };
    put(list[0][0], list[0][1], []); for (let d = 0; d < 2; d++) { const out = []; for (const [z, i] of list) { const s = z >> 2; for (let l = 0; l < 2; l++) for (let k = m.O[l * NS + s]; k < m.O[l * NS + s + 1]; k++) put(m.TZ[k] ^ (z & 3), turns[k][i], out); put(m.SZ[s] ^ (z & 3), slices[s][i], out); } list = out; }
    function relax(z, mp, n, x) { const o = z * ROW; let k = 0; for (let i = 0; i < n; i++) { const q = mp[L[i]], b = o + (q >> 1), h = (q & 1) << 2, v = T[b]; if ((v >> h & 15) === 15) { T[b] = v ^ (x << h); k = 1; } } if (k) nx[z] = 1; }
    for (let c = 0; c < 14; c++) {
      const pat = Math.imul(c, 0x11111111), x = 15 ^ (c + 1); nx.fill(0);
      for (let z = 0; z < NZ; z++) {
        if (!cur[z]) continue; let n = 0; const o = z * W, s = z >> 2, f = z & 3;
        for (let i = 0; i < W; i++) { let w = T32[o + i] ^ pat; if (((w - 0x11111111) & ~w & 0x88888888) === 0) continue; for (let q = 0; q < 8; q++, w >>>= 4) if (!(w & 15)) L[n++] = 8 * i + q; }
        if (!n) continue; for (let k = m.O[s]; k < m.O[s + 1]; k++) relax(m.TZ[k] ^ f, turns[k], n, x); for (let k = m.O[NS + s]; k < m.O[NS + s + 1]; k++) relax(m.TZ[k] ^ f, turns[k], n, x); relax(m.SZ[s] ^ f, slices[s], n, x);
      }
      const t = cur; cur = nx; nx = t;
    }
    HT = new Uint32Array(2 << HBITS); D = T;
  }

  // ---- the search: z = 4 * shape + 2 * middle layer + parity, cA cB eA eB = places of the top / bottom corners and edges
  const PK = new Uint8Array(64), PA = new Uint8Array(64), LATE = {}; let np = 0, loose = 0, end = 0, evals = 0;
  function far(z, cA, cB, eA, eB, r, after) {          // true: more than r turns are needed (for sure, or probably by the sum)
    const s = z >> 2, a = z * ROW, b = (M.GZ[s] ^ (z & 3)) * ROW, v = M.V[s], PC = M.PC, PE = M.PE; let k = r > 2 ? r - 2 : 0, i = PC[cA] + PE[eA], q = D[a + (i >> 1)] >> ((i & 1) << 2) & 15, sum = q; evals++; if (q > k) return true;
    i = PC[v + cB] + PE[v + eB]; q = D[b + (i >> 1)] >> ((i & 1) << 2) & 15; if (q > k) return true; sum += q; k = r > 1 ? r - 1 : 0;
    for (let j = P4; j < 4 * P4; j += P4) {
      i = PC[j + cA] + PE[j + eA]; q = D[a + (i >> 1)] >> ((i & 1) << 2) & 15; if (q > k) return true; sum += q;
      i = PC[v + j + cB] + PE[v + j + eB]; q = D[b + (i >> 1)] >> ((i & 1) << 2) & 15; if (q > k) return true; sum += q;
    }
    return after && sum > (r < 26 ? QUICK[Math.min(r, 24)] : 999) + loose;
  }
  const done = (z, cA, cB, eA, eB) => z === M.goal && cA === M.idA && eA === M.idA && cB === M.idB && eB === M.idB;
  function seen(z, cA, cB, eA, eB, r) {          // was this state searched before with r or more turns left?
    const a = cA | cB << 11 | (z & 1023) << 22, b = eA | eB << 11 | z >> 10 << 22; let h = Math.imul(a ^ Math.imul(b, 0x9E3779B1), 0x85EBCA6B); h = (h ^ h >>> 15) & ((1 << HBITS) - 2); let i = 2 * h;
    for (let q = 0; q < 2; q++, i += 2) if (HT[i] === a >>> 0 && (HT[i + 1] & 0x3FFFFFF) === b) { if (HT[i + 1] >>> 26 >= r) return true; HT[i + 1] = b | r << 26; return false; }
    i = 2 * h; if (HT[i + 1] >>> 26 > HT[i + 3] >>> 26) i += 2; HT[i] = a; HT[i + 1] = b | r << 26; return false;
  }
  function cut(z, cA, cB, eA, eB, r) {          // the slice, then r - 1 turns are left
    const s = z >> 2, M4 = M.M4, c = M.SC[s], e = M.SE[s]; z = M.SZ[s] ^ (z & 3); cA = M4[c + cA]; cB = M4[c + cB]; eA = M4[e + eA]; eB = M4[e + eB]; r--;
    if (far(z, cA, cB, eA, eB, r, true)) return false;
    if (r >= RMIN) { if (seen(z, cA, cB, eA, eB, r)) return false; if (r === RMIN && Date.now() > end) throw LATE; }
    PK[np++] = 2; if (r ? dfs(z, cA, cB, eA, eB, r) : done(z, cA, cB, eA, eB)) return true; np--; return false;
  }
  function dfs(z, cA, cB, eA, eB, r) {          // just after a slice, r > 0 turns left: a layer turns
    const s = z >> 2, f = z & 3, NS = M.NS, O = M.O, TZ = M.TZ, TC = M.TC, TE = M.TE, M4 = M.M4;
    for (let l = 1; l >= 0; l--) for (let k = O[l * NS + s], n = O[l * NS + s + 1]; k < n; k++) {
      const y = TZ[k] ^ f, c = TC[k], e = TE[k], a = M4[c + cA], b = M4[c + cB], g = M4[e + eA], h = M4[e + eB]; PK[np] = l; PA[np++] = M.TA[k];
      if (r === 1) { if (done(y, a, b, g, h)) return true; } else if (l || !far(y, a, b, g, h, r - 1, false)) {
        if (cut(y, a, b, g, h, r - 1)) return true;
        if (!l) for (let q = O[NS + (y >> 2)], w = O[NS + (y >> 2) + 1]; q < w; q++) { const c2 = TC[q], e2 = TE[q]; PK[np] = 1; PA[np++] = M.TA[q]; if (r === 2 ? done(TZ[q] ^ (y & 3), M4[c2 + a], M4[c2 + b], M4[e2 + g], M4[e2 + h]) : cut(TZ[q] ^ (y & 3), M4[c2 + a], M4[c2 + b], M4[e2 + g], M4[e2 + h], r - 2)) return true; np--; }
      }
      np--;
    }
    return false;
  }

  // top, bot: 12 piece ids each (origin layer * 8 + home), f0, f1: the flips of the two halves of the middle layer.  -> level(L, short): an answer of L turns or null (short: only its first turns up to a slice, one for every start)
  function view(top, bot, f0, f1) {
    const m = M, over = !!f1, roots = [], ring = (r, a) => r.map((_, j) => r[(j + a) % 12]), seq = (r) => r.filter((x, j) => !j || r[j - 1] !== x), wid = (x) => (x & 1 ? '1' : '2');
    if (over) { const flip = (r) => r.map((_, j) => r[(17 - j) % 12]); [top, bot] = [flip(bot), flip(top)]; }          // the left half of the middle layer is flipped: seen from the other side
    for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {          // every start in which the slice is possible
      const t = ring(top, a), d = ring(bot, b); if (t[11] === t[0] || t[5] === t[6] || d[11] === d[0] || d[5] === d[6]) continue;
      const hs = [t.slice(0, 6), t.slice(6), d.slice(0, 6), d.slice(6)].map((r) => seq(r)), al = [].concat(...hs), at = (w) => { const q = []; al.filter((x) => (x & 1) === w).forEach((x, i) => { q[(x >> 3) * 4 + ((x & 7) >> 1)] = i; }); return q; }, c = at(0), e = at(1);
      let par = 0; [c, e].forEach((q) => { for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (q[j] < q[i]) par ^= 1; });
      roots.push({ a: a, b: b, n: (a ? 1 : 0) + (b ? 1 : 0), z: 4 * m.pos[hs.map((h) => h.map(wid).join(''))] + 2 * (f0 ^ f1) + par, c: [rank(c, 4), rank(c.slice(4), 4)], e: [rank(e, 4), rank(e.slice(4), 4)] });
    }
    const start = (x, L) => { const r = L - x.n; if (r < 0) return false; np = 0; return r ? !far(x.z, x.c[0], x.c[1], x.e[0], x.e[1], r, false) && cut(x.z, x.c[0], x.c[1], x.e[0], x.e[1], r) : done(x.z, x.c[0], x.c[1], x.e[0], x.e[1]); };
    const moves = (x, slice) => { const out = [], add = (l, s) => { if (s) out.push({ t: 'r', l: over ? 1 - l : l, s: over ? (s > 6 ? s - 12 : s) : (s < 6 ? -s : 12 - s) }); }; add(0, x.a); add(1, x.b); if (slice) out.push({ t: 's', h: 0 }); for (let i = 1; i < np; i++) if (PK[i] < 2) add(PK[i], PA[i]); else out.push({ t: 's', h: 0 }); return out; };
    return (L, short) => { if (short) { np = 0; return roots.map((x) => moves(x, true)); } const x = roots.find((y) => start(y, L)); return x ? moves(x, L > x.n) : null; };
  }
  // the turns between two slices as one turn of each layer; two slices with nothing between them are none
  function neat(plan) {
    const g = [[0, 0]]; for (const q of plan) if (q.t === 'r') { const x = g[g.length - 1]; x[q.l] = (x[q.l] + q.s + 12) % 12; } else { const n = g.length, x = g[n - 1]; if (n > 1 && !x[0] && !x[1]) g.pop(); else g.push([0, 0]); }
    const out = []; g.forEach((x, i) => { if (i) out.push({ t: 's', h: 0 }); x.forEach((s, l) => { if (s) out.push({ t: 'r', l: l, s: s > 6 ? s - 12 : s }); }); }); return out;
  }
  // Returns { plan: engine moves, exact: nothing shorter exists } (the search for shorter ones ends after ms)
  function solve(top, bot, f0, f1, ms) {
    build(); const t0 = Date.now(), level = view(top, bot, f0, f1), stat = {}, pass = (more, from, to) => { loose = more; HT.fill(0); for (let L = from; L < to; L++) { const r = level(L); if (r) return r; } return null; };          // the shortest answer below `to` that keeps the limits + more
    evals = 0; end = Infinity; let exact = true, best = pass(0, 0, FAR), slow = !best; stat.q = best ? best.length : 0;
    if (slow) {          // a state far away (one in seven): from here on also the search from the states after every first slice, all of them a turn longer in every round
      const ways = level(0, true).sort((x, y) => x.length - y.length).slice(0, 24).map((w) => { const k = keys(top, bot, f0, f1, w).pop().split('/'), r = k.slice(0, 2).map((x) => x.split(',').map(Number)); return { w: w, level: view(r[0], r[1], k[2] & 1, k[2] >> 1) }; });
      for (let L = 20; !best; L++) { if (L >= FAR) best = pass(0, L, L + 1); if (!best) for (const x of ways) { HT.fill(0); const r = L >= x.w.length && x.level(L - x.w.length); if (r && (!best || r.length + x.w.length < best.length)) best = neat(x.w.concat(r)); } }
    }
    stat.tq = Date.now() - t0; end = t0 + (ms || 2500);
    try { for (const more of slow ? [0, 6, 999] : [6, 999]) best = pass(more, more ? 0 : FAR, best.length) || best; } catch (e) { if (e !== LATE) throw e; exact = false; }
    stat.ms = Date.now() - t0; stat.evals = evals; return { plan: best, exact: exact, stat: stat };
  }
  function key(top, bot, f) { return top.join() + '/' + bot.join() + '/' + f; }
  function keys(top, bot, f0, f1, plan) {          // the keys of the states before every move and after the last (the page finds its place in the plan by them)
    let t = top.slice(), b = bot.slice(), f = f0 | f1 << 1; const out = [key(t, b, f)], rot = (r, s) => r.map((_, j) => r[(j - s + 12) % 12]);
    for (const q of plan) { if (q.t === 'r') { if (q.l) b = rot(b, q.s); else t = rot(t, q.s); } else { const t0 = t.slice(), o = 6 * q.h; for (let i = 0; i < 6; i++) { t[o + i] = b[o + 5 - i]; } for (let i = 0; i < 6; i++) b[o + 5 - i] = t0[o + i]; f ^= 1 << q.h; } out.push(key(t, b, f)); }
    return out;
  }
  root.SQ1SOLVE = { build: build, solve: solve, keys: keys, model: model, table: () => D };

  // ---- worker side
  if (typeof window === 'undefined' && typeof importScripts === 'function') {
    root.onmessage = function (ev) {
      const m = ev.data; try { if (m.cmd === 'init') build(); else { const r = solve(m.top, m.bot, m.f0, m.f1); root.postMessage({ id: m.id, plan: r.plan, keys: keys(m.top, m.bot, m.f0, m.f1, r.plan), stat: r.stat }); } } catch (e) { root.postMessage({ id: m.id, plan: null, error: String(e && e.message || e) }); }
    };
    return;
  }

  // ---- page side: registered with the hook of sq1.js
  if (typeof window !== 'undefined') {
    const PS = { worker: null, failed: false, pending: false, id: 0, plan: null, keys: null, sync: false, asked: '', miss: '', bad: 0 };
    const readState = (S) => { const r = S.layers.map((row) => row.map((o) => (o.up ? 0 : 1) * 8 + o.home)); return { top: r[0], bot: r[1], f0: S.mflip[0], f1: S.mflip[1] }; }, keyOf = (st) => key(st.top, st.bot, st.f0 | st.f1 << 1), index = (st) => (PS.plan ? PS.keys.indexOf(keyOf(st)) : -1);
    const got = (plan, ks, stat) => { PS.pending = false; PS.stat = stat; if (plan) { PS.plan = plan; PS.keys = ks; PS.bad = 0; } else { PS.miss = PS.asked; if (++PS.bad > 2) PS.failed = true; } };          // (no answer: only this state goes back through its history; the third time in a row the solver is given up)
    const sync = () => { PS.worker = null; PS.sync = true; PS.pending = false; };
    function startWorker() {
      if (PS.worker || PS.sync) return; if (new URLSearchParams(location.search).get('noworker')) return sync();
      try { PS.worker = new Worker('sq1-solve.js'); PS.worker.onmessage = (ev) => { const m = ev.data; if (m.id === PS.id) got(m.plan, m.keys, m.stat); }; PS.worker.onerror = sync; PS.worker.postMessage({ cmd: 'init' }); } catch (e) { sync(); }
    }
    function request(st) {
      PS.plan = null; PS.asked = keyOf(st); if (!PS.sync) { PS.pending = true; PS.id++; PS.worker.postMessage({ cmd: 'solve', id: PS.id, top: st.top, bot: st.bot, f0: st.f0, f1: st.f1 }); return; }
      try { const r = solve(st.top, st.bot, st.f0, st.f1, 1000); got(r.plan, keys(st.top, st.bot, st.f0, st.f1, r.plan), r.stat); } catch (e) { got(null); }
    }
    (root.SQSOLVERS = root.SQSOLVERS || []).push({
      ahead: true, match: (n) => n === 1 && !PS.failed, warm: startWorker,
      next: (S) => { if (root.SQ1.isSolved(S)) return null; const st = readState(S); let i = index(st); if (i >= 0 && i < PS.plan.length) return PS.plan[i]; if (PS.miss === keyOf(st)) return undefined; startWorker(); if (PS.pending) return 'wait'; request(st); if (PS.pending) return 'wait'; i = index(st); return i >= 0 && i < PS.plan.length ? PS.plan[i] : undefined; },
      plan: (S) => { const i = index(readState(S)); return i < 0 ? null : PS.plan.slice(i); },
      state: PS,
    });
  }
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
