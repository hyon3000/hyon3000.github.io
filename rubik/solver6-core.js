// Solver of cubes with 6 to 17 layers: short solutions from the colours alone.  This file reads the colours, runs the stages of the kernel (solver6-kern.js, source wasm-src/solver6.c), hands the end to the 3x3x3 solver
// (cube3-core.js) and writes the turns.  Plain script for a worker, the page or node (globalThis.window = globalThis), no DOM.  Global: RB6.
//   RB6.create(n) -> { solve(col, { fixed: the faces have to end with their own colours, wide: times the usual width and time, sure: never give up, free: no time limits }) -> { plan: [[band, d], ...] (steps of a quarter turn, d = +1: +90 degrees about the + axis), turns, ms, info } | { error } }
//   col = 6 n n colours 0-5 in the sticker order of cubeSpec(n) (puzzles.js): faces U R F D L B (the colour of a solved face is its number), sticker face * n * n + i * n + j; bands = axis * n + layer from the + side
//   RB6.tick: is called again and again while a search runs (a sign of life for whoever waits)
//   RB6.net(n)[q] = sticker shown at the place q of the net U R F D L B (row by row), for the pages that read a cube from pieces
// Stages: 1 the centres of one pair of opposite colours go to two opposite faces, 2 the second pair too (then every wing orbit has an even permutation), 3 opposite colours part (inner layers by half turns only; the rows
// of the layers between U and D may stay half a turn off), 4 the wings of every edge come together: these layers turn freely while the side faces only open and close, 5 the 3x3x3 that is left.  Stages 1-4 are beam
// searches over single turns with learned values (solver6-w*.js); every stage hands thousands of ends on to the next one.
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const ORDER = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]], AX = [1, 0, 2, 1, 0, 2], SG = [1, 1, 1, -1, -1, -1];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const NR = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]], ND = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
  // sticker at a place (coordinates n-1, n-3 ... 1-n) on the face f
  function geometry(n) {
    const at = new Map(), key = (f, p) => f + ':' + p.join(); ORDER.forEach((N, f) => { const u = N[1] ? [1, 0, 0] : [0, 1, 0], w = cross(N, u); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) at.set(key(f, [0, 1, 2].map((a) => N[a] * (n - 1) + u[a] * (2 * i - n + 1) + w[a] * (2 * j - n + 1))), f * n * n + i * n + j); });
    return (f, p) => at.get(key(f, p));
  }
  function net(n) { const stk = geometry(n), o = []; ORDER.forEach((N, f) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) o.push(stk(f, [0, 1, 2].map((a) => N[a] * (n - 1) + NR[f][a] * (2 * c - n + 1) + ND[f][a] * (2 * r - n + 1)))); }); return o; }

  // ---------------------------------------------------------------- turns: one group = all turns between two turns about another axis
  const turnRot = (r, a, k) => { const q = [0, 0, 0]; for (let i = 0; i < 3; i++) { let v = r[i]; for (let j = 0; j < k; j++) { const x = v >> 1, s = v & 1; if (x !== a) v = x === (a + 1) % 3 ? ((a + 2) % 3) * 2 + s : ((a + 1) % 3) * 2 + (s ^ 1); } q[i] = v; } return q; };          // (+90 degrees about a: b -> c, c -> -b)
  // [[band, quarter turns 1-3], ...] -> the same with as few turns as possible: a group with all layers turned by r more does the same to a cube that is turned as a whole afterwards (the later turns are renamed).  The best
  // choice of the r is found over all groups, by the way the cube stands after each of them; end(rot) says which ways are allowed at the end: rot = [face now at +x, +y, +z] of the cube that the turns as given leave
  function dress(n, mv, end) {
    const g = []; for (const [b, t] of mv) { const a = b / n | 0, k = b % n; if (!g.length || g[g.length - 1].a !== a) g.push({ a: a, t: new Uint8Array(n) }); const l = g[g.length - 1]; l.t[k] = l.t[k] + t & 3; while (g.length && !g[g.length - 1].t.some((x) => x)) g.pop(); }
    let cur = new Map([['0,2,4', { r: [0, 2, 4], c: 0, p: null, m: null }]]);          // r[axis] = where the + side of the axis is now
    for (const l of g) {
      const nx = new Map(), h = [0, 0, 0, 0]; for (const x of l.t) h[x]++;
      for (const s of cur.values()) { const v = s.r[l.a], a = v >> 1; for (let k = 0; k < 4; k++) { const c = s.c + n - h[(v & 1 ? k : 4 - k) & 3]; if (nx.size > 23 && c > s.c + n) continue; const r = turnRot(s.r, a, k), key = r.join(), o = nx.get(key); if (!o || o.c > c) nx.set(key, { r: r, c: c, p: s, m: [a, v & 1, k, l.t] }); } }
      cur = nx;
    }
    let best = null; for (const s of cur.values()) if ((!best || s.c < best.c) && (!end || end(s.r))) best = s;
    const out = []; for (let s = best; s && s.m; s = s.p) { const [a, neg, k, t] = s.m; for (let i = n - 1; i >= 0; i--) { const x = (neg ? 4 - t[n - 1 - i] : t[i]) + k & 3; if (x) out.push([a * n + i, x]); } } return out.reverse();
  }
  const steps = (mv) => { const o = []; for (const [b, t] of mv) if (t === 3) o.push([b, -1]); else for (let i = 0; i < t; i++) o.push([b, 1]); return o; };

  let MOD = null;          // compiled once for all kernels
  function kernel(js) {
    const K = root.RB6K, imp = { env: { now: () => { if (root.RB6.tick) root.RB6.tick(); return now(); } } }; let e = null, wasm = false;
    if (!js && typeof WebAssembly !== 'undefined') { try { if (!MOD) { const bin = typeof atob === 'function' ? atob(K.wasm) : Buffer.from(K.wasm, 'base64').toString('binary'), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); MOD = new WebAssembly.Module(u); } e = new WebAssembly.Instance(MOD, imp).exports; wasm = true; } catch (x) { e = null; } }
    if (!e) e = K.js(imp); return { e: e, wasm: wasm };
  }
  const SIZES = [5, 6, 7, 8];          // sizes with weights of their own (solver6-w<n>.js; 5: only the pairing, in the file of 8); the others take those of the nearest smaller one of the same parity
  // files of weights for n layers: from 8 on the pairing needs those of the small cubes too (see pairAll); for 9 and more layers they are together in solver6-w9t.js
  const files = (n) => (n >= BIG ? [sizeFor(n), BIG + 't'] : n < 8 ? [sizeFor(n)] : [sizeFor(n)].concat(n & 1 ? [] : [6], n & 1 || n > 9 ? [7] : [])).filter((x, i, a) => a.indexOf(x) === i);
  const fits = (n) => n > 5 && n < 18;          // the sizes with learned values (13 to 17: solver6-w13.js; still larger ones would take too long in a page); the others: solverN-core.js
  const BIG = 9, own = (n) => n === 9, sizeFor = (n) => (n >= 13 ? 13 : n >= BIG ? BIG : SIZES.filter((x) => (x & 1) === (n & 1) && x <= n).pop());
  // settings of n layers between those of the sizes in the table (numbers and lists of numbers; between two sizes: linear in the logarithm of the size and of the number)
  function forSize(n, tab) {
    const k = Object.keys(tab).map(Number).sort((a, b) => a - b), hi = k.find((x) => x >= n) || k[k.length - 1], lo = k.filter((x) => x <= n).pop() || k[0], f = hi > lo ? Math.log(n / lo) / Math.log(hi / lo) : 0, mix = (a, b) => (Array.isArray(a) ? a.map((x, i) => mix(x, b[i])) : Math.round(Math.exp(Math.log(a) * (1 - f) + Math.log(b) * f)));
    const c = {}; Object.keys(tab[lo]).forEach((x) => { c[x] = mix(tab[lo][x], tab[hi][x]); }); c.lev = 4 * (n - 2) * (n - 2) + 40; return c;
  }
  // tables for whole rows (16 of 4 (n - 2) + 1 numbers, the last 8 for the middle layer) of a size that has none: from the nearest sizes that have some, stretched to the length of the row and mixed
  function rowTables(R, n, s) {
    if (R[n]) return R[n][s]; const m = n - 2, L = 4 * m + 1, o = [], K = Object.keys(R).map(Number).sort((a, b) => a - b);
    const at = (k, t, i) => { const z = R[k][s], l = 4 * (k - 2) + 1, x = i * (k - 2) / m, j = Math.min(Math.floor(x), l - 2), f = x - j; return (z[t * l + j] || 0) * (1 - f) + (z[t * l + j + 1] || 0) * f; };
    for (let t = 0; t < (n & 1 ? 16 : 8); t++) { const c = t < 8 ? K : K.filter((k) => k & 1), hi = c.find((k) => k > n) || c[c.length - 1], lo = c.filter((k) => k < n).pop() || c[0], g = hi > lo ? (n - lo) / (hi - lo) : 0; for (let i = 0; i < L; i++) o.push(Math.round(at(lo, t, i) * (1 - g) + (g && at(hi, t, i) * g))); } return o;
  }
  // second rating of stage 2 (late() in solver6.c): 27 tables of 64 x 64 places, in the file only the places in use, one signed byte each (times the step of the table)
  function places(m, f) {
    const odd = m & 1;
    for (let t = 0; t < 27; t++) {
      if (!odd && [1, 5, 7, 9, 11].includes(t)) continue;
      if (t < 2 || (t > 5 && t < 12) || (t > 19 && t < 23)) { const l = t < 2 ? 2 * m : m; for (let i = 0; i <= l; i++) for (let j = 0; j <= l - i; j++) f(t, i, j); }
      else if (t === 2) { for (let i = 0; i < 6; i++) if (odd || !(i & 1)) for (let j = 0; j <= (i < 4 ? m : 2 * m); j++) f(t, i, j); }
      else if (t === 4 || t === 5) { for (let i = 0; i <= m; i++) for (let j = i; j <= 2 * m - i; j++) f(t, i, j); }
      else if (t === 12 || t === 17 || t === 19 || t === 23) { for (let i = t === 12 ? 1 : 0; i <= m; i++) for (let j = i; j <= m; j++) f(t, i, j); }
      else if (t === 13) { for (let i = 1; i <= m; i++) for (let j = 1; j <= m; j++) f(t, i, j); }
      else if (t > 13 && t < 17) { for (let i = 0; i <= (t < 16 ? 2 : 4) * m * m; i++) f(t, i >> 6, i & 63); }
      else if (t === 18 || t > 23) { for (let i = 0; i <= (t === 18 ? m : 2 * m); i++) for (let j = 0; j <= 2 * m; j++) f(t, i, j); }
    }
  }
  const bytes = (b) => { const x = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary'), u = new Int8Array(x.length); for (let i = 0; i < u.length; i++) u[i] = x.charCodeAt(i); return u; };
  // values of the classes: bytes times a unit (b, s; x = larger ones), or units of 1/64 turn as text: l, h = value mod 64 and value >> 6 (+ 45), one character each; d = difference to the first set z (+ 44), one character each, three from 45 on.  Characters 35 to 126 without the backslash
  const chr = (t, i) => { const c = t.charCodeAt(i); return c - (c > 92 ? 36 : 35); };
  function values(w, z) {
    if (w.l) { const u = new Int16Array(w.l.length); for (let i = 0; i < u.length; i++) u[i] = 64 * (chr(w.h, i) - 45) + chr(w.l, i); return u; }
    if (w.d) { const u = values(z); let k = 0; for (let i = 0; i < w.d.length; i++) { const x = chr(w.d, i); u[k++] += x < 89 ? x - 44 : 91 * chr(w.d, ++i) + chr(w.d, ++i) - 4095; } return u; }
    const u = Int16Array.from(bytes(w.b), (x) => x * w.s); (w.x || []).forEach(([i, v]) => { u[i] = v; }); return u;
  }
  function secondOf(R, n) { const o = new Int16Array(27 * 4096), w = R[n], u = bytes(w.b); let k = 0; places(n - 2, (t, i, j) => { o[t << 12 | i << 6 | j] = u[k++] * w.s[t]; }); return o; }
  // a size without tables of its own: from the nearest ones that have some, places stretched with the length of the rows, values with the number of look-ups that share the turns (P: power of the size)
  function secondTables(R, n) {
    if (R[n]) return secondOf(R, n); const m = n - 2, o = new Int16Array(27 * 4096), K = Object.keys(R).map(Number).sort((a, b) => a - b), T = {}, P = [1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 2, 2, 2, 2, 2, 2, 0, 0, 0, 2, 1, 1, 1];
    const near = (c) => { const hi = c.find((k) => k > n) || c[c.length - 1], lo = c.filter((k) => k < n).pop() || c[0]; return [lo, hi, hi > lo ? Math.max(0, Math.min(1, (n - lo) / (hi - lo))) : 0]; }, all = near(K), odd = near(K.filter((k) => k & 1)); all.concat(odd).slice(0).forEach((k) => { if (k > 8 && !T[k]) T[k] = secondOf(R, k); });
    const at = (k, t, i, j) => { const z = T[k], r = (k - 2) / m, g = Math.pow(1 / r, P[t]), b = t << 12; if (t > 13 && t < 17) { const x = Math.min((i << 6 | j) * r * r, 4094), a = Math.floor(x), f = x - a; return g * (z[b + a] * (1 - f) + z[b + a + 1] * f); }
      const y = Math.min(j * r, 62), c = Math.floor(y), f = y - c, q = t === 2 ? i : Math.min(i * r, 62), a = Math.floor(q), e = q - a, v = (p) => z[b | p << 6 | c] * (1 - f) + z[b | p << 6 | c + 1] * f; return g * (e ? v(a) * (1 - e) + v(a + 1) * e : v(a)); };
    places(m, (t, i, j) => { const [lo, hi, g] = [1, 5, 7, 9, 11].includes(t) || (t === 2 && i & 1) ? odd : all; o[t << 12 | i << 6 | j] = Math.round(at(lo, t, i, j) * (1 - g) + (g && at(hi, t, i, j) * g)); }); return o;
  }
  function create(n, o) {
    o = o || {}; const t0 = now(), k = o.use || kernel(o.js), e = k.e, D = o.weights || root.RB6W[sizeFor(n)], P = !o.steps && own(n) ? root.RB6W[BIG + 't'].own[n] : D, odd = n & 1, H = (n - 2) >> 1, m = n - 2, C = Object.assign({}, D.conf, D.conf.size ? forSize(n, D.conf.size) : null), F = n * n;
    if (P !== D) { const c = P.conf; for (const x of ['w', 'extra', 'ends', 'ms']) C[x] = C[x].slice(0, x === 'w' ? 4 : 3).concat(c[x]); C.plev = c.plev; } Object.assign(C, o.conf);
    if (o.use) e.renew(); if (!e.init(n, C.w[3], C.room ? Math.ceil(C.room / C.w[3]) : C.lev, C.w[4], C.proom ? Math.ceil(C.proom / C.w[4]) : C.plev, C.cap, 0)) return null; const mem = (i, l) => new Uint8Array(e.memory.buffer, e.mem(i), l);
    const load = (s, q, w, z) => { const c = e.count(s, q), u = values(w, z); if (u.length !== c) throw new Error('weights ' + s + ' ' + q + ': ' + u.length + ' ' + c); new Int16Array(e.memory.buffer, e.mem(3), c).set(u); e.expand(s, q); }; for (let s = o.steps ? 3 : 0; s < 4; s++) for (let q = 0; q < 4; q++) { const w = (s < 3 ? D : P).t[s][q]; if (!w || (s === 3 && q < 2 && H < 2) || (s < 3 && q && !odd)) continue; load(s, q, w); }
    if (D.rows) for (let s = 0; s < 3; s++) { new Int16Array(e.memory.buffer, e.mem(3), 16 * (4 * m + 1)).fill(0).set(rowTables(D.rows, n, s)); e.rows(s); }
    if (D.low && !o.steps) for (let s = 0; s < 3; s++) if (D.low.t[s] && D.low.below[s]) { D.low.t[s].forEach((w, q) => { if (!q || odd) load(s, q + 4, w, D.t[s][q]); }); new Int16Array(e.memory.buffer, e.mem(3), 16 * (4 * m + 1)).fill(0).set(rowTables(D.low.rows, n, s)); e.rows(s + 3); if (s === 1) D.low.par.forEach((v, i) => e.single(5, i, v)); e.single(6, s, (C.below || D.low.below)[s] * 64); }          // second values: for the states below so many turns
    if (D.second && !o.steps && C.second !== 0) { D.second.t.forEach((w, q) => { if (!q || odd) load(2, q + 2, w); }); new Int16Array(e.memory.buffer, e.mem(3), 27 * 4096).set(secondTables(D.second.rows, n)); e.second(C.second || 48); }
    D.par.forEach((v, i) => e.single(0, i, v)); P.off.forEach((v, i) => e.single(1, i, v)); P.open.forEach((v, i) => e.single(2, i, v)); P.done.forEach((v, i) => e.single(3, i, v));
    if (o.steps) { if (n > 5 && !D.fixed) e.single(1, 4, 2 * D.off[3] - D.off[2]); return { n: n, e: e, conf: C, k: k }; }          // (all rows but the middle one off: only with fixed rows, so it was never learned)
    // places: centre cells [face][u][v] (u, v = inner layers of the axes a+1, a+2), wing slots with their two stickers, corners, facelets of the 3x3x3
    const stk = geometry(n), co = (l) => n - 1 - 2 * l, CELL = [], EDGE = [], WP = new Int8Array(e.memory.buffer.slice(e.mem(4), e.mem(4) + 72)), WF = new Uint8Array(e.memory.buffer.slice(e.mem(5), e.mem(5) + 48));
    for (let f = 0; f < 6; f++) for (let u = 1; u <= m; u++) for (let v = 1; v <= m; v++) { const p = [0, 0, 0], a = AX[f]; p[a] = SG[f] * (n - 1); p[(a + 1) % 3] = co(u); p[(a + 2) % 3] = co(v); CELL.push(stk(f, p)); }
    for (let h = 0; h < H + odd; h++) for (let s = 0; s < 24; s++) { const p = [0, 1, 2].map((i) => { const x = WP[s * 3 + i]; return Math.abs(x) === 5 ? Math.sign(x) * (n - 1) : Math.sign(x) * (h < H ? co(h + 1) : 0) + 0; }); EDGE.push(stk(WF[s * 2], p), stk(WF[s * 2 + 1], p)); }
    // places of the 54 facelets: corners, the first wing (or middle edge) of every edge, one centre cell
    const lay = [], x3 = (v) => (Math.abs(v) === 2 ? Math.sign(v) * (n - 1) : odd ? 0 : null); ORDER.forEach((N, f) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const p = [0, 1, 2].map((a) => N[a] * 2 + NR[f][a] * 2 * (c - 1) + ND[f][a] * 2 * (r - 1)); let q = p.map(x3); if (!odd) { const z = q.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0); if (z.length === 1) q[z[0]] = co(1); else if (z.length === 2) { q[z[0]] = co(1); q[z[1]] = co(1); } } lay.push([f, q]); } });
    // colours of the 3x3x3 that the turns mv (axis * 256 + layer * 4 + t) leave: every place is followed back to where its sticker comes from
    const NM = ORDER.map((v) => v.join()), LET = 'URFDLB';
    function facelets(col, mv, len) {
      let s = ''; for (const [f, p0] of lay) { let x = p0[0], y = p0[1], z = p0[2], v = [ORDER[f][0], ORDER[f][1], ORDER[f][2]]; const p = [x, y, z];
        for (let i = len - 1; i >= 0; i--) { const a = mv[i] >> 8, l = mv[i] >> 2 & 63; if (p[a] !== co(l)) continue; const b = (a + 1) % 3, c = (a + 2) % 3; for (let t = mv[i] & 3; t--;) { const q = p[b]; p[b] = p[c]; p[c] = -q + 0; const w = v[b]; v[b] = v[c]; v[c] = -w + 0; } }
        s += LET[col[stk(NM.indexOf(v.map((q) => q + 0).join()), p.map((q) => q + 0))]]; } return s;
    }
    function cornerParity(col) { const at = [], home = {}; for (let c = 0; c < 8; c++) { const p = [c & 1 ? 1 - n : n - 1, c & 2 ? 1 - n : n - 1, c & 4 ? 1 - n : n - 1], f = [p[0] > 0 ? 1 : 4, p[1] > 0 ? 0 : 3, p[2] > 0 ? 2 : 5]; home[f.slice().sort().join()] = c; at.push(f.map((x) => col[stk(x, p)]).sort().join()); } const q = at.map((k) => home[k]); let odd = 0; for (let i = 0; i < 8; i++) { if (q[i] === undefined || q.indexOf(q[i]) !== i) return -1; for (let j = 0; j < i; j++) if (q[j] > q[i]) odd ^= 1; } return odd; }
    // does every face show its own colour?  -> the test for dress()
    function upright(col, mv) { const f = [0, 1, 2, 3, 4, 5].map((i) => { const a = i % 3, N = [0, 0, 0], p = [co(1), co(1), co(1)]; if (odd) p[0] = p[1] = p[2] = 0; N[a] = i < 3 ? 1 : -1; p[a] = N[a] * (n - 1); const v = N.slice(); for (let j = mv.length - 1; j >= 0; j--) { const [b0, t0] = mv[j], x = b0 / n | 0; if (p[x] !== co(b0 % n)) continue; const b = (x + 1) % 3, c = (x + 2) % 3; for (let t = t0; t--;) { let q = p[b]; p[b] = p[c]; p[c] = -q + 0; q = v[b]; v[b] = v[c]; v[c] = -q + 0; } } const c = col[stk(NM.indexOf(v.map((q) => q + 0).join()), p.map((q) => q + 0))]; return AX[c] * 2 + (SG[c] < 0 ? 1 : 0); });          // f[i]: the colour (axis * 2 + side) on +x +y +z -x -y -z
      return (r) => r[0] === f[0] && r[1] === f[1] && r[2] === f[2]; }
    // more than two wing orbits: the edges come together in steps of two orbits (the last one alone if their number is odd).  Every step runs in the kernel of a small cube: these orbits and, as its middle edges, the edges made
    // so far.  All other rows of the large cube stand together (offset 0) and stay so.  Every state x: places of the wings (24 bytes per orbit), offset of every row, open faces, last step, parity of the corners
    const GRP = [], HELP = {}; if (n > 7 && P === D) for (let h = 0; h < H;) { const r = H - h, k = n < BIG ? Math.min(2, r) : !h && !odd ? 2 : Math.min(3, r), G = []; for (let i = 0; i < k; i++) G.push(h++); GRP.push(G); } const small = (G, i) => 2 * G.length + (odd || i ? 3 : 2);
    // (from 9 layers on one kernel does all steps, made anew when the size changes: every other one would keep 20 MB)
    let one = null; const make = (s, use) => create(s, { js: o.js, use: use, steps: true, weights: n < BIG ? undefined : root.RB6W[BIG + 't'].small[s], conf: Object.assign({ lev: 1, cap: C.cap }, C.pair[s]) }), helper = (s) => (n < BIG ? HELP[s] || (HELP[s] = make(s)) : one && one.n === s ? one : (one = make(s, one && one.k)));
    if (n < BIG) GRP.forEach((G, i) => helper(small(G, i))); else if (GRP.length) helper(small(GRP[0], 0));
    // one search of the pairing in kernel v, whose starts are there already.  V: w[5] width, w[4] the most, plev levels, ends, ms time limit, low the narrowest beam.  Up to 8 layers (big = false) as before.  From 9 layers on the plan is the same on every
    // computer: widths are fixed, the time limit is only a brake (a few times the usual time) that makes a beam narrower, never narrower than V.low, where a step still finds its way.  A step that finds nothing is repeated alone, with other noise and
    // up to four times as wide, always equally often: whether a cube is solved never depends on the clock
    let used = 0; const TRIES = 9; function* search(v, V, q, t, extra, again) {
      const wide = q.wide || 1, big = n >= BIG; let c = 0, z = q.tries && !big ? 1 : 0;
      for (; z < (big ? TRIES : q.tries || now() - t > 8000 ? 2 : 3) && !c; z++) { if (z > 1 && again) again(z); v.limitMs(q.free ? 0 : V.ms * wide * (q.speed || 1) * (z ? 3 : 1)); v.noise(z); const w = Math.min(V.w[5] * wide << Math.min(z, big ? 2 : 3), V.w[4]); v.least(z ? w >> 1 : V.low || 300); c = v.pairs(w, V.plev, extra, V.ends); yield; }
      return [c, z];          // (8 layers: a state that is hard for a narrow beam often stays hard: the second try is twice as wide, the third, on a fast computer, four times; then solve() begins again a few turns away, where three of four succeed at the double width)
    }
    // the starts of the pairing that the centres left, steps (codes of the kernel) made on one of them
    const starts = () => { const Z = e.info(6, 0), nq = e.info(7, 0), at = e.mem(7), b = e.memory.buffer, g = new Uint16Array(b, e.mem(8), nq), src = new Int32Array(b, e.mem(9), nq), L = []; for (let i = 0; i < nq; i++) L.push({ x: new Uint8Array(b.slice(at + i * Z, at + (i + 1) * Z)), g: g[i], src: src[i], st: [] }); return L; };
    const go = (s, st) => { const b = e.memory.buffer, Z = e.info(6, 0), at = e.mem(7); new Uint8Array(b, at, Z).set(s.x); new Uint16Array(b, e.mem(3), st.length).set(st); e.apply(0, st.length); s.x = new Uint8Array(b.slice(at, at + Z)); s.st = s.st.concat(st); };
    // Further tries of a step.  A cube mixed by a few half turns has nearly all edges whole and is still far from the end: turning whole edges about gives new states without end that are all worth the same, they fill the beam, and the way out (some edges broken
    // for a while) is never among the best, however wide and with whatever noise.  Turns of the layers before the centres do not help, the centres take them back.  So from the third try on (the second one only with noise and wider) a step starts from 300 states,
    // each a few random steps of the pairing further on: a row, then again and again a side face open, U or D, closed and a row (4 turns, they count; a side face can only be open while the rows are apart), a little more with every try.  Always the same random
    // numbers: the plan is the same on every computer
    const mixed = (L, rows, z) => { let a = 40503 * z + 1; const rnd = (k) => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) % k; }, M = []; for (let i = 0; i < 9; i++) rnd(2);
      for (let j = 0; j < 300; j++) { const p = L[j % L.length], s = { x: p.x, g: p.g, src: p.src, st: p.st }, W = 24 * (H + odd), apart = () => { for (let r = 1; r < m; r++) if (s.x[W + r] !== s.x[W]) return true; return false; }, turnRow = () => { do go(s, [rows[rnd(rows.length)] * 4 + 1 + rnd(3)]), s.g++; while (!apart()); };
        turnRow(); for (let i = 0; i < Math.min(2 * z, 8); i++) { go(s, [256 + [1, 3, 4, 12, 17, 19, 20, 28][rnd(8)] * 8 + rnd(6)]); s.g += 3; turnRow(); } s.x[W + m + 1] = 255; M.push(s); }
      return M.sort((a, b) => a.g - b.g); };
    function* pairAll(q, t, info) {
      const WZ = 24 * (H + odd), buf = () => e.memory.buffer; let cur = starts();
      for (let i = 0; i < GRP.length; i++) {
        const G = GRP[i], S = helper(small(G, i)), v = S.e, V = S.conf, h = G.length, vo = S.n & 1, vm = 2 * h + vo, vw = 24 * (h + vo), vz = v.info(6, 0), row = (r) => (r < h ? G[r] : r >= vm - h ? m - 1 - G[vm - 1 - r] : -1), mine = new Set(); for (let r = 0; r < vm; r++) mine.add(row(r));
        for (const s of cur) { const c = [0, 0, 0, 0], st = []; for (let r = 0; r < m; r++) if (!mine.has(r)) c[s.x[WZ + r]]++; const b = c.indexOf(Math.max(...c)); for (let r = 0; r < m; r++) if (!mine.has(r) && s.x[WZ + r] !== b) st.push(r * 4 + (b - s.x[WZ + r] & 3)); s.x = s.x.slice(); if (st.length) { go(s, st); s.g += st.length; }
          let z = 0; for (let r = m - 1; r >= 0; r--) if (!mine.has(r)) z = s.x[WZ + r]; for (let r = 0; r < m; r++) s.x[WZ + r] = s.x[WZ + r] - z & 3; s.x[WZ + m + 2] ^= z & 1; }
        cur.sort((a, b) => a.g - b.g); let from, g0; const give = (L) => { from = L; const k = Math.min(L.length, V.cap), A = new Uint8Array(v.memory.buffer, v.mem(7), k * vz), g = new Uint16Array(v.memory.buffer, v.mem(8), k), src = new Int32Array(v.memory.buffer, v.mem(9), k); A.fill(0); g0 = L[0].g;
        for (let j = 0; j < k; j++) { const x = L[j].x, y = A.subarray(j * vz, (j + 1) * vz), put = (a, b) => y.set(x.subarray(24 * a, 24 * a + 24), 24 * b); G.forEach(put); if (vo) put(i ? GRP[0][0] : H, h); for (let r = 0; r < vm; r++) y[vw + r] = row(r) < 0 ? 0 : x[WZ + row(r)]; y[vw + vm + 1] = 255; y[vw + vm + 2] = x[WZ + m + 2]; g[j] = L[j].g - g0; src[j] = j; }
        v.given(k); v.fixRows(1); }; give(cur);
        const [c, z] = yield* search(v, V, q, t, 1, n < BIG ? null : (z) => give(mixed(cur, [...mine].filter((r) => r >= 0), z)));
        if (!c) return { error: 'pairs ' + i + ': ' + v.info(2, 0) };
        const na = v.answers(V.ends), nx = []; for (let j = 0; j < na; j++) { const l = v.codes(j), st = Array.from(new Uint16Array(v.memory.buffer, v.mem(3), l), (a) => (a < 256 ? row(a >> 2) * 4 + (a & 3) : a)), p = from[new Int32Array(v.memory.buffer, v.mem(6), 1)[0]], s = { x: p.x, g: g0 + v.info(0, j), src: p.src, st: p.st }; go(s, st); nx.push(s); }
        cur = nx; info.push([cur[0].g, na, now() - t, z]);
      }
      return { ends: cur.map((s) => { new Uint16Array(buf(), e.mem(3), s.st.length).set(s.st); const l = e.pathOf(s.src, s.st.length); return { g: s.g, mv: new Uint16Array(buf().slice(e.mem(2), e.mem(2) + 2 * l)) }; }) };
    }
    function* run(col, q) {
      const cp = cornerParity(col), t = now(), info = []; if (cp < 0) return null; const B = mem(0, 6 * m * m); CELL.forEach((s, i) => { B[i] = col[s]; }); const W = mem(1, EDGE.length); EDGE.forEach((s, i) => { W[i] = col[s]; }); if (!e.start(cp)) return null;
      const wide = q.wide || 1, lim = (s) => e.limitMs(q.free ? 0 : C.ms[s] * wide * (q.speed || 1));
      // a stage that finds nothing is searched again: up to 8 layers with twice the width, up to three times; from 9 layers on once, with a way to the end from its start on, so that it always arrives (e.arrive, see the kernel)
      for (let s = 0; s < 3; s++) { let c = 0; for (let f = wide; f <= (n < BIG ? 8 : 2) * wide && !c; f *= 2) { const way = n >= BIG && f > wide; if (n >= BIG) e.arrive(way ? 1 : 0); e.prep(s); lim(s); if (n > 7) e.least(n < BIG ? 500 * f / wide : C.w[s] >> 2); c = e.centres(s, Math.min(C.w[s] * (way ? wide : f), C.w[3], C.room ? C.room / (1.3 * m * m * [1.45, 1.2, 2.4][s] + 40) | 0 : C.w[3]), C.lev, C.extra[s], C.ends[s]); used += e.info(8, 0); yield; } if (!c) return { error: 'stage ' + (s + 1), info: info }; info.push([e.info(3, 0), c, now() - t]); e.finish(s); }
      const L = [], M = []; if (GRP.length) { const r = yield* pairAll(q, t, info); if (r.error) return { error: r.error, info: info }; r.ends.forEach((x) => { M.push(x.mv); L.push({ s: facelets(col, x.mv, x.mv.length), g: x.g }); }); return last(col, q, t, info, L, M); }
      let c = 0, k = 0, from = null; if (P !== D) { const cur = starts(), rows = Array.from({ length: m }, (_, r) => r).filter((r) => !(odd && r === H));
        [c, k] = yield* search(e, { w: C.w, plev: C.plev, ends: C.ends[3], ms: C.ms[3], low: C.low }, q, t, C.extra[3], (z) => { from = mixed(cur, rows, z); const Z = e.info(6, 0), b = e.memory.buffer; from.forEach((s, j) => { new Uint8Array(b, e.mem(7) + j * Z, Z).set(s.x); new Uint16Array(b, e.mem(8), 300)[j] = s.g; new Int32Array(b, e.mem(9), 300)[j] = s.src; }); e.given(from.length); }); } else for (; k < (q.tries || 2) && !c; k++) { lim(3); e.noise(k); c = e.pairs(Math.min(C.w[5] * wide, C.w[4]), C.plev, C.extra[3], C.ends[3]); } if (!c) return { error: 'pairs ' + e.info(2, 0), info: info }; const na = e.answers(C.ends[3]); info.push([e.info(0, 0), na, now() - t, k]);
      for (let i = 0; i < na; i++) { let l; if (from) { l = e.codes(i); const b = e.memory.buffer, s = from[new Int32Array(b, e.mem(6), 1)[0]], st = s.st.concat(Array.from(new Uint16Array(b, e.mem(3), l))); new Uint16Array(b, e.mem(3), st.length).set(st); l = e.pathOf(s.src, st.length); } else l = e.path(i); const mv = new Uint16Array(e.memory.buffer.slice(e.mem(2), e.mem(2) + 2 * l)); M.push(mv); const s = facelets(col, mv, l); L.push({ s: s, g: e.info(0, i) }); }
      return last(col, q, t, info, L, M);
    }
    // the 3x3x3 that is left, from all ends of the pairing at once
    function last(col, q, t, info, L, P) {
      if (n >= BIG && L.length > 60) { const o = L.map((x, i) => i).sort((a, b) => L[a].g - L[b].g || a - b).slice(0, 60); P = o.map((i) => P[i]); L = o.map((i) => L[i]); }          // (every start costs that search 57 kB)
      const wide = q.wide || 1, g0 = Math.min(...L.map((x) => x.g)); L.forEach((x) => { x.g -= g0; }); const r = root.RBC3.best(L, { slices: false, ms: (q.ms3 || C.ms3) * wide }); if (!r) return { error: '3x3x3', info: info }; info.push([g0 + L[r.i].g + r.len, r.len, now() - t]);
      const mv = Array.from(P[r.i], (x) => [(x >> 8) * n + (x >> 2 & 63), x & 3]); r.moves.forEach(([b, t3]) => mv.push([(b / 3 | 0) * n + (b % 3 ? n - 1 : 0), t3])); return { mv: mv, info: info };
    }
    // one layer turned by t quarter turns on the colours
    function turned(col, a, l, t) { const o = Uint8Array.from(col), b = (a + 1) % 3, c = (a + 2) % 3, x = co(l), C = []; for (let i = 0; i < n; i++) C.push(co(i));
      ORDER.forEach((N, f) => { if (N[a] && x !== N[a] * (n - 1)) return; for (const y of C) for (const z of C) { let p = [0, 0, 0], v = N; p[a] = x; p[b] = y; p[c] = z; const i = stk(f, p); if (i === undefined) continue; for (let k = 0; k < t; k++) { const r = p.slice(), w = v.slice(); r[b] = -p[c] + 0; r[c] = p[b]; w[b] = -v[c] + 0; w[c] = v[b]; p = r; v = w; } o[stk(NM.indexOf(v.map((q) => q + 0).join()), p)] = col[i]; } }); return o; }
    // a search that finds nothing (cubes mixed by half turns alone: one in five, 8 layers one in two; others hardly ever) begins again a few random quarter turns away, a little further every time, and then it may take
    // longer (a slow computer makes its beams narrower to keep the time, and those lose their way more often).  Without `sure` it is given up after eight times
    // parts: a generator that stops after every call of the kernel (a worker reads its messages there and can leave a search that nobody needs any more);  solve: the same in one go
    function* parts(col, q) {
      const t = now(); q = q || {}; used = 0; let r = yield* run(col, q), tries = 0; if (!r) return { error: 'no cube' }; const errors = [];
      while (r.error && ++tries < (q.sure ? 60 : 9) && (q.sure || (n >= BIG ? used < 4 * C.room : now() - t < 35000))) { errors.push(r.error); const pre = []; let c = col; for (let i = 0; i < 3 + (tries >> 1); i++) { const a = Math.random() * 3 | 0, l = Math.random() * n | 0, k = Math.random() < 0.5 ? 1 : 3; pre.push([a * n + l, k]); c = turned(c, a, l, k); } r = yield* run(c, Object.assign({}, q, { tries: 1, speed: (q.speed || 1) * 3 })); if (r.mv) r.mv = pre.concat(r.mv); }
      if (r.error) return r; const mv = dress(n, r.mv, q.fixed ? upright(col, r.mv) : null); return { plan: steps(mv), turns: mv.length, ms: now() - t, info: r.info, errors: errors };
    }
    const whole = (f) => (col, q) => { const g = f(col, q || {}); let r; do r = g.next(); while (!r.done); return r.value; };
    return { n: n, ms: now() - t0, wasm: k.wasm, e: e, conf: C, run: whole(run), facelets: facelets, solve: whole(parts), parts: parts };
  }
  root.RB6 = { create: create, fits: fits, rowTables: rowTables, places: places, values: values, secondTables: secondTables, sizeFor: sizeFor, files: files, net: net, dress: dress, steps: steps, geometry: geometry };
})(typeof window !== 'undefined' ? window : globalThis);
