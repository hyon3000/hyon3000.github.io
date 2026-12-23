// Cube - the mixup cube with 3 layers (global RBMIX): the ways that lead from any state to one of the ordinary 3x3x3, which cube3-core.js then solves.  Runs in cube3-worker.js or in node.
// The middle layers turn by 45 degrees as well, so centres and edges change places: 18 places (6 of centres, 12 of edges) for 18 pieces, each of which can stand in 4 ways (spin).  Nothing ever blocks as long as the outer
// layers stand straight.  The state is one of the 3x3x3 when the centres are on places of centres, arranged as in a turned cube, and every edge lies along its place (`crossed` = across it).
// Two more bits decide whether it is a cube that can be solved: every turn by 45 degrees changes the parity of all places against that of the corners, and the spins of the edges must add up to a multiple of 4.
// Seen like this (centres up to their colours' 24 rotations x the 12 bits `crossed` x the 2 parities) there are 9 * 10^9 states; those up to 5 turns from the goal, about 500000, are in a hash table.  A search forwards
// meets it and lists every way with n turns, n + 1, ... until there are enough.  The solver of the 3x3x3 gets them all and takes the one with the shortest whole solution.
//   RBMIX.init() -> ms        RBMIX.ways(roots, max, ms) -> [{ i, w: [[band, eighths of a turn], ...], rots }, ...]   roots = [{ rots: rotation matrices (9 numbers) of the pieces, g: turns already made }, ...]
//   RBMIX.cells: the home cell of every piece in rots (8 corners, 6 centres, 12 edges);   bands as in cube3-core.js: axis * 3 + k, k = 0 the positive side, 1 the middle, 2 the negative side
(function (root) {
  'use strict';
  const now = typeof performance !== 'undefined' ? () => performance.now() : Date.now, FAR = 5;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  const mul = (A, B) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return r; };
  const rot = (ax, e) => { const a = e * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), u = (ax + 1) % 3, w = (ax + 2) % 3, M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; M[ax * 4] = 1; M[u * 4] = c; M[w * 4] = c; M[u * 3 + w] = -s; M[w * 3 + u] = s; return M; };
  // the places: 0-5 centres (U R F D L B), 6-17 edges; the frame of a place: r = outwards, t = along the edge (centres: along an axis), u = r x t
  const PL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]], CO = []; for (let a = 0; a < 3; a++) for (const s of [1, -1]) for (const t of [1, -1]) { const v = [0, 0, 0]; v[(a + 1) % 3] = s; v[(a + 2) % 3] = t; PL.push(v); }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) CO.push([x, y, z]);
  const FR = PL.map((v, i) => { const l = Math.sqrt(dot(v, v)), r = v.map((x) => x / l), t = [0, 0, 0]; t[i < 6 ? (v.findIndex((x) => x) + 1) % 3 : v.indexOf(0)] = 1; return { r: r, t: t, u: [r[1] * t[2] - r[2] * t[1], r[2] * t[0] - r[0] * t[2], r[0] * t[1] - r[1] * t[0]] }; });
  function stand(R, h) {          // rotation R of the piece from place h -> place * 4 + spin, -1: it stands on no place
    const r = app(R, FR[h].r), t = app(R, FR[h].t), s = FR.findIndex((f) => dot(f.r, r) > 0.999); if (s < 0) return -1; const c = dot(t, FR[s].t), q = dot(t, FR[s].u); if (Math.abs(Math.abs(c) + Math.abs(q) - 1) > 1e-3) return -1; return s * 4 + (c > 0.5 ? 0 : q > 0.5 ? 1 : c < -0.5 ? 2 : 3);
  }
  const poseOf = (h, s, k) => { const f = FR[h], g = FR[s], c = [1, 0, -1, 0][k], q = [0, 1, 0, -1][k], T = [0, 1, 2].map((i) => c * g.t[i] + q * g.u[i]), U = [0, 1, 2].map((i) => c * g.u[i] - q * g.t[i]), M = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(Math.round(g.r[i] * f.r[j] + T[i] * f.t[j] + U[i] * f.u[j]) + 0); return M; };          // and back (for states of the 3x3x3)
  // the 39 turns: outer layers by quarters, middle layers by eighths
  const MV = []; for (let ax = 0; ax < 3; ax++) for (let k = 0; k < 3; k++) for (let e = 1; e < 8; e++) if (k === 1 || !(e & 1)) { const R = rot(ax, e), inn = (v) => (k === 0 ? v[ax] > 0 : k === 2 ? v[ax] < 0 : !v[ax]); MV.push({ ax: ax, k: k, b: ax * 3 + k, e: e, R: R.map((x) => (e & 1 ? x : Math.round(x) + 0)), to: PL.map((v, s) => (inn(v) ? stand(R, s) : s * 4)), inn: inn }); }
  const NM = MV.length, TO = new Uint8Array(NM * 18), PM = [0, 1, 2].map(() => new Uint32Array(NM * 64)), FL = new Uint32Array(NM), SA = new Uint8Array(NM), ODD = new Uint32Array(NM);          // place -> place | change of the spin << 5; the bits `crossed` move (three groups of 6) and change; the sum of the changes; turns by 45 degrees
  MV.forEach((m, i) => { m.to.forEach((x, s) => { TO[i * 18 + s] = x >> 2 | (x & 3) << 5; SA[i] += x & 3; if (x & 1) FL[i] |= 1 << (x >> 2); for (let v = 0; v < 64; v++) if (v >> s % 6 & 1) PM[s / 6 | 0][i * 64 + v] |= 1 << (x >> 2); }); ODD[i] = (m.e & 1) << 20; });
  const NEXT = MV.map((p) => MV.map((m, i) => i).filter((i) => MV[i].ax !== p.ax || MV[i].k > p.k)); NEXT.push(MV.map((m, i) => i));          // turns about one axis in one order only
  // a state: p = the places of the 6 centres, 5 bits each; w = crossed (18 bits), sum of the spins of the edges (bits 18, 19), parity of the places (bit 20)
  // its number: set of the places of the centres (18564) x arrangement of the colours up to rotations (30) x crossed (12 bits); the hash table has the distances for the four pairs of parities, 4 bits each
  const BIN = new Uint32Array(19 * 7), AR = new Uint8Array(46656).fill(99), PEXT = new Uint16Array(1 << 18), FREE = new Uint8Array(512);
  const srt = new Uint8Array(6), who = new Uint8Array(6); let HK = null, HD = null, HB = 0, HM = 0;
  function number(p, w) {
    let n = 0, c = 0; for (; n < 6; n++) { const x = p >>> n * 5 & 31; c |= 1 << x; let i = n; for (; i > 0 && srt[i - 1] > x; i--) { srt[i] = srt[i - 1]; who[i] = who[i - 1]; } srt[i] = x; who[i] = n; }
    const lo = c & 511; return ((BIN[srt[0] * 7 + 1] + BIN[srt[1] * 7 + 2] + BIN[srt[2] * 7 + 3] + BIN[srt[3] * 7 + 4] + BIN[srt[4] * 7 + 5] + BIN[srt[5] * 7 + 6]) * 30 + AR[((((who[0] * 6 + who[1]) * 6 + who[2]) * 6 + who[3]) * 6 + who[4]) * 6 + who[5]]) * 4096 + (PEXT[lo << 9 | w & 511] | PEXT[c >> 9 << 9 | w >> 9 & 511] << FREE[lo]);
  }
  const pair = (w) => (w >> 19 & 1 | w >> 19 & 2) << 2;
  function dist(n, w) { for (let h = Math.imul(n, 0x9E3779B1) >>> HB; ; h = h + 1 & HM) { if (!HD[h]) return 9; if (HK[h] === n) { const d = HD[h] >> pair(w) & 15; return d ? d - 1 : 9; } } }          // 9: more than FAR
  function put(n, w, d) { for (let h = Math.imul(n, 0x9E3779B1) >>> HB; ; h = h + 1 & HM) { if (!HD[h]) HK[h] = n; if (HK[h] !== n) continue; const q = pair(w); if (HD[h] >> q & 15) return false; HD[h] |= d + 1 << q; return true; } }
  let np = 0, nw = 0;
  function turn(p, w, m) {          // -> np, nw
    const a = m * 18, b = m * 64, x0 = TO[a + (p & 31)], x1 = TO[a + (p >>> 5 & 31)], x2 = TO[a + (p >>> 10 & 31)], x3 = TO[a + (p >>> 15 & 31)], x4 = TO[a + (p >>> 20 & 31)], x5 = TO[a + (p >>> 25 & 31)];
    const q0 = x0 & 31, q1 = x1 & 31, q2 = x2 & 31, q3 = x3 & 31, q4 = x4 & 31, q5 = x5 & 31, k = (w >> 18) + SA[m] - (x0 >> 5) - (x1 >> 5) - (x2 >> 5) - (x3 >> 5) - (x4 >> 5) - (x5 >> 5) & 3;
    np = q0 | q1 << 5 | q2 << 10 | q3 << 15 | q4 << 20 | q5 << 25; nw = ((PM[0][b + (w & 63)] | PM[1][b + (w >> 6 & 63)] | PM[2][b + (w >> 12 & 63)]) ^ FL[m]) & ~(1 << q0 | 1 << q1 | 1 << q2 | 1 << q3 | 1 << q4 | 1 << q5) | k << 18 | (w ^ ODD[m]) & 1 << 20;
  }
  function init() {
    if (HK) return 0; const t0 = now();
    for (let n = 0; n < 19; n++) for (let k = 0; k < 7; k++) BIN[n * 7 + k] = k === 0 ? 1 : n === 0 ? 0 : BIN[(n - 1) * 7 + k - 1] + BIN[(n - 1) * 7 + k];
    for (let c = 0; c < 512; c++) { let f = 0; for (let s = 0; s < 9; s++) if (!(c >> s & 1)) f++; FREE[c] = f; for (let w = 0; w < 512; w++) { let r = 0, q = 0; for (let s = 0; s < 9; s++) if (!(c >> s & 1)) r |= (w >> s & 1) << q++; PEXT[c << 9 | w] = r; } }
    // the 24 rotations as permutations of the colours; two orders of the colours are the same arrangement when one of them makes one of the other
    const g = [0, 1, 2].map((ax) => { const R = rot(ax, 2); return PL.slice(0, 6).map((v) => PL.findIndex((w, i) => i < 6 && dot(app(R, v), w) > 0.9)); }), G = [[0, 1, 2, 3, 4, 5]], seen = new Set([G[0].join()]); for (let i = 0; i < G.length; i++) g.forEach((q) => { const r = G[i].map((x) => q[x]); if (!seen.has(r.join())) { seen.add(r.join()); G.push(r); } });
    let na = 0; (function rec(l) { if (l.length === 6) { const c = (o) => o.reduce((a, x) => a * 6 + x, 0); if (AR[c(l)] === 99) { G.forEach((r) => { AR[c(l.map((x) => r[x]))] = na; }); na++; } return; } for (let x = 0; x < 6; x++) if (l.indexOf(x) < 0) rec(l.concat(x)); })([]);
    HB = 12; HM = (1 << 32 - HB) - 1; HK = new Uint32Array(HM + 1); HD = new Uint16Array(HM + 1); let P = new Uint32Array([[0, 1, 2, 3, 4, 5].reduce((a, x) => a | x << 5 * x, 0)]), W = new Uint32Array(1); put(number(P[0], 0), 0, 0);
    for (let d = 1; d <= FAR; d++) { const Q = new Uint32Array(d < FAR ? P.length * NM : 0), V = new Uint32Array(Q.length); let n = 0; for (let i = 0; i < P.length; i++) for (let m = 0; m < NM; m++) { turn(P[i], W[i], m); if (put(number(np, nw), nw, d) && d < FAR) { Q[n] = np; V[n++] = nw; } } P = Q.slice(0, n); W = V.slice(0, n); }
    return now() - t0;
  }
  // roots (g: turns already made) -> the ways to states of the 3x3x3, by increasing number of turns in all, at most max; ms: when at least one is known the search ends after this time
  function ways(roots, max, ms) {
    init(); const end = now() + ms, out = [], word = new Uint8Array(48); let R = null, ri = 0, over = false, tick = 0;
    const st = roots.map((r) => { const at = r.rots.slice(8).map((M, h) => stand(M, h)); if (at.indexOf(-1) >= 0) return null; let p = 0, w = 0; for (let c = 0; c < 6; c++) p |= (at[c] >> 2) << 5 * c; let k = 0; for (let e = 6; e < 18; e++) { k += at[e] & 3; if (at[e] & 1) w |= 1 << (at[e] >> 2); }
      const co = r.rots.slice(0, 8).map((M, j) => app(M, CO[j]).map(Math.round).join()), all = at.map((x) => x >> 2), odd = (l) => l.reduce((a, x, i) => a + l.slice(0, i).filter((y) => y > x).length, 0); return { p: p >>> 0, w: w | (k & 3) << 18 | (odd(all) + odd(co.map((c) => CO.findIndex((v) => v.join() === c))) & 1) << 20, at: at, r: r }; });
    if (!st.some((x) => x)) return null;
    function found(n) {          // the whole state after the way: corners by their rotations, centres and edges by place and spin
      const w = Array.from(word.subarray(0, n)), at = R.at.slice(), co = R.r.rots.slice(0, 8);
      for (const i of w) { const m = MV[i]; for (let j = 0; j < 18; j++) { const x = m.to[at[j] >> 2]; at[j] = x & ~3 | x + at[j] & 3; } if (m.k !== 1) for (let j = 0; j < 8; j++) if (m.inn(app(co[j], CO[j]))) co[j] = mul(m.R, co[j]); }
      out.push({ i: ri, w: w.map((i) => [MV[i].b, MV[i].e]), rots: co.concat(at.map((x, h) => poseOf(h, x >> 2, h < 6 ? 0 : x & 3))) });
    }
    function dfs(p, w, n, left, prev) {
      const l = NEXT[prev], r = left - 1;
      for (let i = 0; i < l.length; i++) {
        const m = l[i]; if (r === 0 && !(MV[m].e & 1)) continue; turn(p, w, m); const q = np, v = nw; if (r <= FAR && dist(number(q, v), v) > r) continue;          // (the last turn is one by 45 degrees: before any other it was a 3x3x3 already)
        word[n] = m; if (r === 0) found(n + 1); else dfs(q, v, n + 1, r, m); if (out.length >= max || (++tick & 1023) === 0 && out.length && now() > end) over = true; if (over) return;
      }
    }
    for (let len = Math.min.apply(null, roots.map((r) => r.g)); !over && len < 40; len++) {
      for (ri = 0; ri < st.length && !over; ri++) { R = st[ri]; const n = R ? len - R.r.g : -1; if (n < 0) continue; if (n === 0) { if (dist(number(R.p, R.w), R.w) === 0) found(0); } else dfs(R.p, R.w, 0, n, NM); }
    }
    return out;
  }
  root.RBMIX = { init: init, ways: ways, cells: CO.concat(PL), _: { MV: MV, stand: stand, rot: rot, mul: mul, count: () => { const c = []; HD.forEach((x) => { for (; x; x >>= 4) if (x & 15) c[(x & 15) - 1] = (c[(x & 15) - 1] || 0) + 1; }); return c; } } };
})(typeof window !== 'undefined' ? window : globalThis);
