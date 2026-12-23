// Square-n, every size except the real Square-1: short solutions by beam search.  Global SQBEAM, used by sq1-solve-n.js (in its worker, or in the page).
// The puzzle is two rings of U units (a unit = one sector, or a whole piece when all pieces are equally wide); a step = the top is turned by p, the bottom by q, then the right halves are sliced (1 turn each, no turn = 0).
// Level g of the search holds the best W different states after g turns.  Value of a state = sum over all groups of three neighbours in the two rings (RATE, learned): a slice changes only the groups at the four cuts, so all
// children of a state are valued by four look-ups each without being made.  A ring is only cut where it has a boundary of colours on one side of the cut or on the other: at the end of the search of a large puzzle
// only a few big blocks are left, and all other cuts would crowd out the few useful ones.  All states near the solved one (breadth-first, up to ENDS states) are in a hash table and end the search exactly.  Only the right half is ever sliced (slicing the left one is the same but for a turn of the whole puzzle), so there is one goal.
(function (root) {
  'use strict';
  // states of the end table, bits of its hash table and of the table of states met before, offset of the values, largest width; a state with more than MANY ways to turn both rings is only given the turns of one ring
  const ENDS = 300000, EB = 20, SB = 20, OFF = 16384, WIDE = 80000, MANY = 600;
  // Value of a group of three neighbours: o = a piece of this layer, x = of the other one, then the colour steps (0 same, 1 next one in the right direction, 2, 3) first - second and second - third (or first - third) of pieces
  // of one layer.  Learned by ranking: in many solved beams the state on the way to the solution had to be valued above the others of its level
  const RATE = {}; `ooo00 44 ooo01 37 ooo02 24 ooo03 12 oox0 25 ooo13 -9 ooo11 11 ooo12 -1 oox1 9 ooo22 -29 ooo23 -24 oox2 -13 ooo33 -29 oox3 -14 oxo0 -6 oxo1 -7 oxo2 -11 oxo3 -17 oxx0 24 oxx3 -19 oxx2 -13 oxx1 7 xox0 -9 xox3 -16 xox2 -7 xox1 -6 xxx00 40 xxx03 14 xxx02 19 xxx01 36 xxx13 -4 xxx33 -27 xxx23 -24 xxx22 -20 xxx12 -1 xxx11 7`.split(' ').forEach((x, i, a) => { if (i % 2) RATE[a[i - 1]] = +x; });
  const MODELS = {};
  let seed = 12345; const rnd = () => { seed = Math.imul(seed ^ seed >>> 15, 0x2C1B3C6D) + 0x9E3779B9 | 0; let t = Math.imul(seed ^ seed >>> 12, 0x297A2D39); return t ^ t >>> 15; };

  // the value of the group x y z in layer l; a colour = layer * N + place in the ring of N colours (N = 4: the four sides)
  function group(N, l, x, y, z) {
    const o = [x, y, z].map((c) => Math.floor(c / N)), f = [x, y, z].map((c) => c % N), name = (i, j, k, dir) => { const df = (u, v) => (o[u] !== o[v] ? '' : ((f[v] - f[u]) * dir * (o[u] === l ? 1 : -1) % N + N) % N), same = o[i] === o[j] && o[j] === o[k]; return [i, j, k].map((u) => (o[u] === l ? 'o' : 'x')).join('') + df(i, j) + df(j, k) + (same ? '' : df(i, k)); };
    const p = name(0, 1, 2, 1), q = name(2, 1, 0, -1); return RATE[p] === undefined ? RATE[q] : RATE[p];          // (read backwards it is the same group)
  }
  // solved: labels of the 2 U units of the solved puzzle (equal units = equal labels 0 .. K-1), bond(x, y): the two units are one piece (x directly before y in the solved ring), col: colour of a label for the values,
  // N: number of colours of a layer
  function model(key, U, solved, bond, col, N) {
    if (MODELS[key]) return MODELS[key];
    const K = col.length, h = U / 2, C = 2 * N, C2 = C * C, cutOk = new Uint8Array(K * K).fill(1), F = [0, 1].map(() => new Int16Array(C * C2)), J = [0, 1].map(() => new Int16Array(C2 * C2)); let bonds = false;
    for (let x = 0; x < K; x++) for (let y = 0; y < K; y++) if (bond(x, y)) { cutOk[x * K + y] = cutOk[y * K + x] = 0; bonds = true; }
    const near = (l, x, y) => { const a = Math.floor(x / N), d = ((y - x) * (a === l ? 1 : -1) % N + N) % N; return a !== Math.floor(y / N) ? 12 : d === 1 ? 24 : d ? 0 : 32; }, unit = Math.min(1, OFF / (2 * U * 50));          // (other numbers of colours: pairs only)
    for (let l = 0; l < 2; l++) { for (let i = 0; i < C * C2; i++) { const x = Math.floor(i / C2), y = Math.floor(i / C) % C, z = i % C; F[l][i] = Math.round(unit * (N === 4 ? group(N, l, x, y, z) : near(l, x, y) + near(l, y, z))); } for (let x = 0; x < C2; x++) for (let y = 0; y < C2; y++) J[l][x * C2 + y] = F[l][x * C + Math.floor(y / C)] + F[l][(x % C) * C2 + y]; }
    const R1 = new Int32Array(2 * U * K), R2 = new Int32Array(2 * U * K); for (let i = 0; i < R1.length; i++) { R1[i] = rnd(); R2[i] = rnd(); }
    const M = { U: U, h: h, K: K, C: C, F: F, J: J, col: Uint8Array.from(col), cutOk: cutOk, bonds: bonds, R1: R1, R2: R2, m1: rnd(), m2: rnd(), solved: Uint8Array.from(solved) }; ends(M); return (MODELS[key] = M);
  }
  let h1 = 0, h2 = 0; function hash(M, a, o, m) { const n = 2 * M.U, K = M.K, R1 = M.R1, R2 = M.R2; let x = m ? M.m1 : 0, y = m ? M.m2 : 0; for (let i = 0, k = 0; i < n; i++, k += K) { const c = k + a[o + i]; x ^= R1[c]; y ^= R2[c]; } h1 = x; h2 = y | 1; }
  function legal(M, a, o, p, l) { const U = M.U, h = M.h, K = M.K, q = o + l * U; return M.cutOk[a[q + (p + U - 1) % U] * K + a[q + p]] && M.cutOk[a[q + (p + h - 1) % U] * K + a[q + (p + h) % U]]; }
  function step(M, a, o, b, u, p, q) {          // turn both rings (new unit i = old unit i + p), slice
    const U = M.U, h = M.h; for (let i = 0; i < h; i++) { b[u + i] = a[o + U + (q + h - 1 - i) % U]; b[u + U + i] = a[o + (p + h - 1 - i) % U]; } for (let i = h; i < U; i++) { b[u + i] = a[o + (p + i) % U]; b[u + U + i] = a[o + U + (q + i) % U]; }
  }
  function turnOne(M, a, o, b, u, l, p) { const U = M.U; for (let i = 0; i < U; i++) { b[u + i] = l ? a[o + i] : a[o + (i + p) % U]; b[u + U + i] = l ? a[o + U + (i + p) % U] : a[o + U + i]; } }

  // ---- the end table: states by number of turns to the solved one
  function ends(M) {
    const n = 2 * M.U, st = new Uint8Array(ENDS * n), md = new Uint8Array(ENDS), mask = (1 << EB) - 1, E1 = new Int32Array(1 << EB), E2 = new Int32Array(1 << EB), ED = new Uint8Array(1 << EB), t = new Uint8Array(n); let cnt = 0, full = 0;
    const add = (a, m, last, d) => { hash(M, a, 0, m); let i = h1 & mask; while (E2[i]) { if (E1[i] === h1 && E2[i] === h2) return; i = (i + 1) & mask; } if (cnt >= ENDS) return; E1[i] = h1; E2[i] = h2; ED[i] = d; st.set(a, cnt * n); md[cnt++] = m | last << 1 | d << 3; };
    M.E1 = E1; M.E2 = E2; M.ED = ED; add(M.solved, 0, 3, 0);
    for (let i = 0; i < cnt; i++) {
      const m = md[i] & 1, last = md[i] >> 1 & 3, d = md[i] >> 3, o = i * n; if (cnt >= ENDS) break; full = d;          // last: 0 slice, 1 top, 2 bottom
      if (last === 0 || last === 3) for (let p = 1; p < M.U; p++) { turnOne(M, st, o, t, 0, 0, p); add(t, m, 1, d + 1); } if (last !== 2) for (let p = 1; p < M.U; p++) { turnOne(M, st, o, t, 0, 1, p); add(t, m, 2, d + 1); }
      if (last !== 0 && legal(M, st, o, 0, 0) && legal(M, st, o, 0, 1)) { step(M, st, o, t, 0, 0, 0); add(t, m ^ 1, 0, d + 1); }
    }
    M.full = cnt < ENDS ? 99 : full; M.count = cnt;          // all states with up to `full` turns are in it
  }
  function dist(M) { const mask = (1 << EB) - 1; let i = h1 & mask; while (M.E2[i]) { if (M.E1[i] === h1 && M.E2[i] === h2) return M.ED[i]; i = (i + 1) & mask; } return -1; }
  function descend(M, a, m, out) {          // the moves from a state of the end table to the solved one
    a = a.slice(); const t = new Uint8Array(a.length); hash(M, a, 0, m);
    for (let d = dist(M); d > 0; d--) {
      let ok = false; const tryIt = (mv, m2) => { hash(M, t, 0, m2); if (dist(M) !== d - 1) return false; a.set(t); m = m2; out.push(mv); return true; };
      if (legal(M, a, 0, 0, 0) && legal(M, a, 0, 0, 1)) { step(M, a, 0, t, 0, 0, 0); ok = tryIt([2, 0], m ^ 1); }
      for (let l = 0; l < 2 && !ok; l++) for (let p = 1; p < M.U && !ok; p++) { turnOne(M, a, 0, t, 0, l, p); ok = tryIt([l, p], m); }
      if (!ok) return null;
    }
    return out;
  }

  // ---- one beam; only answers shorter than `best` are wanted.  Its width is set anew for every level, so that all levels take about the same time: the time left until `end` when `best` is known (the beam gets as far as
  // `best`, or as far as usual, just in time), else `pace` ms (more when it takes many levels: then it is stuck with a few big blocks and needs a wider beam).  wide: largest width; pace 0: always this width (tests).
  // level() = one level more, true at the end; then result() = the moves [[0 top | 1 bottom | 2 slice, units], ...] or null
  let S1 = null, S2 = null, HI = null, BUF = null;
  function levels(M, start, m0, best, end, wide, pace) {
    const U = M.U, h = M.h, K = M.K, C = M.C, C2 = C * C, n = 2 * U, F0 = M.F[0], F1 = M.F[1], J0 = M.J[0], J1 = M.J[1], col = M.col, sm = (1 << SB) - 1, bonds = M.bonds; if (!S1) { S1 = new Int32Array(1 << SB); S2 = new Int32Array(1 << SB); HI = new Int32Array(2 * OFF); } S2.fill(0);
    const room = wide = Math.min(wide, Math.floor(3e6 / U)), t9 = Date.now(), usual = 2.5 * U; let W = pace ? 200 : wide, units = 0, kids = 0; if (!BUF || BUF.W < room || BUF.n !== n) BUF = { W: room, n: n, ST: [0, 1, 2, 3].map(() => new Uint8Array(room * n)), MM: [0, 1, 2, 3].map(() => new Uint8Array(room)), MX: [0, 1, 2, 3].map(() => new Int32Array(2 * room)) };
    const ST = BUF.ST, MM = BUF.MM, MX = BUF.MX, CN = [0, 0, 0, 0], PAR = [], PQ = [], t = new Uint8Array(n), b = new Uint8Array(n), row = () => new Int32Array(n), tf = row(), tr = row(), bf = row(), br = row(), vt = row(), vb = row(), t0 = row(), t1 = row(), t2 = row(), t3 = row(), b0 = row(), b1 = row(), b2 = row(), b3 = row(), LT = row(), LB = row(); let g = 0, cut = 0, frac = 0, hit = null, sum = 0;
    ST[0].set(start); MM[0][0] = m0; CN[0] = 1;
    function keep(f, i, p, q) {
      const e = g & 3, c = CN[e]; if (c >= W) return; const o = c * n, m = MM[f & 3][i] ^ 1; step(M, ST[f & 3], i * n, ST[e], o, p, q); hash(M, ST[e], o, m); const s = h1 & sm; if (S1[s] === h1 && S2[s] === h2) return; S1[s] = h1; S2[s] = h2;
      MM[e][c] = m; PAR[g][c] = i; PQ[g][2 * c] = p; PQ[g][2 * c + 1] = q; CN[e] = c + 1; const d = dist(M); if (d >= 0 && g + d < (hit ? hit.len : best)) hit = { len: g + d, g: g, c: c };
    }
    function scan(f, cost, take) {          // the children of level f that cost `cost` turns: first their values are counted, then those above the cut are made
      const e = f & 3, A = ST[e], mx = MX[e], N = CN[e], off = cost === 3 ? 0 : BUF.W;
      for (let i = 0; i < N; i++) {
        if (take && mx[off + i] < cut) continue; const o = i * n; for (let j = 0; j < U; j++) { t[j] = t[j + U] = col[A[o + j]]; b[j] = b[j + U] = col[A[o + U + j]]; }
        for (let j = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0; j < n - 2; j++) {          // sums of the groups: tf / tr = top ring as it is / turned over into the other layer, bf / br = bottom ring
          tf[j] = x0; tr[j] = x1; bf[j] = y0; br[j] = y1; const a = t[j], c = t[j + 1], d = t[j + 2], u = b[j], v = b[j + 1], w = b[j + 2]; x0 += F0[a * C2 + c * C + d]; x1 += F1[d * C2 + c * C + a]; y0 += F1[u * C2 + v * C + w]; y1 += F0[w * C2 + v * C + u]; if (j === n - 3) { tf[n - 2] = x0; bf[n - 2] = y0; }
        }
        for (let j = 0; j < U; j++) {          // a cut at j: value of what stays together, and the two neighbours at each of its ends
          vt[j] = tf[j + U - 2] - tf[j + h] + tr[j + h - 2] - tr[j]; vb[j] = bf[j + U - 2] - bf[j + h] + br[j + h - 2] - br[j];
          t0[j] = (t[j + U - 2] * C + t[j + U - 1]) * C2; t1[j] = (t[j + 1] * C + t[j]) * C2; t2[j] = t[j + h - 1] * C + t[j + h - 2]; t3[j] = t[j + h] * C + t[j + h + 1];
          b0[j] = (b[j + 1] * C + b[j]) * C2; b1[j] = b[j + h - 1] * C + b[j + h - 2]; b2[j] = b[j + h] * C + b[j + h + 1]; b3[j] = (b[j + U - 2] * C + b[j + U - 1]) * C2;
          if (bonds) { if (!legal(M, A, o, j, 0)) vt[j] = -1e6; if (!legal(M, A, o, j, 1)) vb[j] = -1e6; }
        }
        // a ring is cut only where the two units on one side of the cut or on the other are different (index 0 of the lists: the ring is not turned); a double piece is different from its neighbours of the same colour
        let nt = 1, nb = 1; const o2 = o + U; for (let j = 1; j < U; j++) { const k = (j + h - 1) % U, l = (j + h) % U; if (A[o + j - 1] !== A[o + j] || A[o + k] !== A[o + l]) LT[nt++] = j; if (A[o2 + j - 1] !== A[o2 + j] || A[o2 + k] !== A[o2 + l]) LB[nb++] = j; }
        let top = -1e6; const p1 = cost === 1 ? 1 : cost === 3 && (nt - 1) * (nb - 1) > MANY ? 0 : nt; if (!take) kids += !p1 ? 0 : cost === 3 ? (nt - 1) * (nb - 1) : cost === 2 ? nt + nb - 2 : 1;
        for (let x = cost === 3 ? 1 : 0; x < p1; x++) {
          const p = LT[x], a0 = t0[p], a1 = t1[p], a2 = t2[p], a3 = t3[p], w = vt[p], q0 = cost === 3 || (cost === 2 && !x) ? 1 : 0, q1 = cost === 1 || (cost === 2 && x) ? 1 : nb; if (w < -9e5) continue;
          for (let y = q0; y < q1; y++) {
            const q = LB[y], v = w + vb[q] + J0[b0[q] + a3] + J0[a0 + b1[q]] + J1[a1 + b2[q]] + J1[b3[q] + a2]; if (v < -9e5) continue;
            if (take) { if (v > cut || (v === cut && (rnd() >>> 0) < frac)) keep(f, i, p, q); } else { HI[v + OFF]++; if (v > top) top = v; }
          }
        }
        if (!take) mx[off + i] = top;
      }
    }
    function level() {
      if (++g >= best || g > 2 * usual + 20) return true; HI.fill(0); kids = 0; CN[g & 3] = 0; const src = g === 1 ? [[0, 1]] : g === 2 ? [[0, 2]] : [[g - 2, 2], [g - 3, 3]], from = src.reduce((x, y) => x + CN[y[0] & 3], 0);
      for (const x of src) scan(x[0], x[1], false);
      if (pace) {          // (work is counted in children; the sums of a state cost about as much as 10 U children)
        const work = kids + 10 * U * from, now = Date.now(), ms = best < 999 ? 0.95 * (end - now) / Math.max(2, Math.min(best - M.full, Math.max(usual, 1.2 * g)) - g) : pace * (1 + 4 * Math.max(0, g / usual - 1)); units += work;
        W = Math.round(Math.min(wide, 200 + 1.6 * W, Math.max(100, ms * (units + 2e5) / (now - t9 + 2) * from / (2 * work + 1))));
      }
      PAR[g] = new Int32Array(W); PQ[g] = new Uint8Array(2 * W); let c = 0, v = HI.length - 1; while (v > 0 && c + HI[v] <= W) c += HI[v--]; cut = v - OFF; frac = HI[v] ? (W - c) / HI[v] * 4294967296 : 0; for (const x of src) scan(x[0], x[1], true);
      return !!(hit && g >= hit.len - M.full + 1) || Date.now() > end;
    }
    function result() {
      if (!hit) return null; const way = []; for (let k = hit.g, c = hit.c; k > 0;) { const p = PQ[k][2 * c], q = PQ[k][2 * c + 1]; way.push([p, q]); c = PAR[k][c]; k -= 1 + (p ? 1 : 0) + (q ? 1 : 0); }
      let a = start.slice(), m = m0; const out = [], x = new Uint8Array(n); for (const [p, q] of way.reverse()) { if (p) out.push([0, p]); if (q) out.push([1, q]); out.push([2, 0]); step(M, a, 0, x, 0, p, q); a.set(x); m ^= 1; }
      return descend(M, a, m, out);
    }
    return { level: level, result: result, width: () => W };
  }

  // start: labels of the 2 U units, m0: middle layer not square.  Quick beams until there is an answer (up to `most` ms), then beams that take the rest of the time (ms); path: the shortest answer or null
  function solve(M, start, m0, ms, most) {
    start = Uint8Array.from(start); const t0 = Date.now(), stat = []; hash(M, start, 0, m0); if (dist(M) >= 0) return { path: descend(M, start, m0, []), stat: [['table', dist(M)]] };
    let best = null; const pass = (end, pace) => { const t1 = Date.now(), b = levels(M, start, m0, best ? best.length : 999, end, WIDE, pace); while (!b.level()); const r = b.result(); if (r) best = r; stat.push([b.width(), r && r.length, Date.now() - t1]); };
    let pace = 0.05 * ms / M.U; do { pass(t0 + most, pace); pace *= 3; } while (!best && Date.now() - t0 < 0.7 * most); while (best && t0 + ms - Date.now() > 0.25 * ms) pass(t0 + ms, 1); return { path: best, stat: stat };
  }
  // `ms` more in steps of about 40 ms: every call of the function that comes back -> undefined (go on), then a path of less than `len` turns or null.  One wide beam; when only another method had an answer (len very
  // large) several quick ones, because a large puzzle that is stuck with a few big blocks is solved sooner by a fresh start
  function longer(M, start, m0, len, ms) {
    const st = Uint8Array.from(start), end = Date.now() + ms, next = () => levels(M, st, m0, len, end, 2 * WIDE, 0.08 * ms / M.U); let b = next();
    return () => { const t = Date.now(); while (Date.now() - t < 40) if (b.level()) { const r = b.result(); if (r || len < 999 || Date.now() > end) return r; b = next(); } return undefined; };
  }
  root.SQBEAM = { model: model, solve: solve, longer: longer };
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
