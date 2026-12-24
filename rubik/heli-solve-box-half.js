// The mirror and the mixup cube from 9 layers on, as the game mixes them: a row of half turns and then at most four other turns.  Those are undone first, the rest is solved with half turns alone: about a quarter of the turns
// of the general way (solver6-core.js).  Runs in heli-solve-kern-worker.js (job 'half' of heli-solve-box.js) or in node, no DOM.  Global: HBOXH.plan(S, tools) -> [{ p, a }, ...] | null (another kind of state: the general way).
// The puzzle is read as a plain n x n x n of which only the colours of the outside count.  Orbits, their classes and the choice of the sides come from heli-solve-fi-half.js (its head explains them): a letter is an axis and a
// |coordinate|, it stands for a half turn of one of two layers.  Here most pieces look alike, so the classes of a centre orbit do not tell whether a letter is still needed an even or an odd number of times - but the edges and
// corners do: their classes fix the parity of every letter.  So every class of a centre orbit is split by that sign.  With it one beam of 300 states finds 9 of 10 states, without it 4 of 10 at the triple width.
(function (root) {
  'use strict';
  const HALF = Math.PI / 2, WIDE = 300, SETS = 400, STALL = 25, MOST = 400;
  // a kind of orbit (K of HFIH): N classes, split where a class does not tell the sign (full: it does; sg: the sign of a class), let[axis][class]
  function split(K) {
    if (K.cut) return K.cut; const sg = new Int8Array(K.C).fill(-1), st = [0]; let full = true; sg[0] = 0; while (st.length) { const c = st.pop(); K.let.forEach((m) => { if (!m) return; const d = m[c]; if (sg[d] < 0) { sg[d] = sg[c] ^ 1; st.push(d); } else if (sg[d] === sg[c]) full = false; }); }
    const N = full ? K.C : 2 * K.C; return (K.cut = { N: N, full: full, sg: sg, let: K.let.map((m) => m && Uint8Array.from({ length: N }, (_, x) => (full ? m[x] : m[x >> 1] * 2 + (x & 1 ^ 1)))) });
  }
  // distance tables of groups of up to four orbits (an axis and a layer fixed, two layers on each of the others); the value of a state is the sum of the cubes of the distances
  function tables(G) {
    const n = G.n, L = G.L, nl = L.length, live = G.O.map((x, i) => i).filter((i) => G.O[i].K.C > 1), no = live.length, at = new Map(live.map((i, k) => [G.O[i].abs.join(), k])), K = live.map((i) => split(G.O[i].K));
    const lets = live.map((i) => [0, 1, 2].filter((a) => G.O[i].abs[a]).map((a) => L.findIndex((x) => x.a === a && x.c === G.O[i].abs[a]))), cs = [], seen = new Set(), raw = []; for (let c = n - 1; c >= 0; c -= 2) cs.push(c);
    for (let a = 0; a < 3; a++) for (const x of cs) cs.forEach((u, i) => cs.slice(i + 1).forEach((u2) => cs.forEach((v, k) => cs.slice(k + 1).forEach((v2) => {
      const l = [[u, v], [u, v2], [u2, v], [u2, v2]].map((q) => { const c = []; c[a] = x; c[(a + 1) % 3] = q[0]; c[(a + 2) % 3] = q[1]; return at.get(c.join()); }).filter((q) => q !== undefined).sort((p, q) => p - q), key = l.join(); if (l.length > 1 && !seen.has(key)) { seen.add(key); raw.push(l); }
    }))));
    const by = new Map(); raw.forEach((s, i) => s.forEach((x) => { if (!by.has(x)) by.set(x, []); by.get(x).push(i); })); let sets = raw.filter((l, i) => !by.get(l[0]).some((j) => j !== i && raw[j].length > l.length && l.every((x) => raw[j].includes(x))));          // (not the ones that are part of another one)
    if (sets.length > SETS) {          // a part of them, every orbit about equally often
      const cov = new Float64Array(no), pick = [], left = sets.map((s, i) => [s, (i * 7919 % 101) * 1e-3]); while (pick.length < SETS) { let b = 0, bv = 1e9; for (let i = 0; i < left.length; i++) { const s = left[i][0]; let v = 0; for (const x of s) v += cov[x]; v = v / s.length - s.length * 0.3 + left[i][1]; if (v < bv) { bv = v; b = i; } } const s = left[b][0]; pick.push(s); s.forEach((x) => cov[x]++); left[b] = left[left.length - 1]; left.pop(); } sets = pick;
    }
    const memo = new Map(), parts = []; let size = 0; const off = sets.map((s) => {
      const T = []; for (let l = 0; l < nl; l++) { const m = s.map((k) => (lets[k].includes(l) ? K[k].let[L[l].a] : null)); if (m.some((x) => x)) T.push([m, L[l].a]); } const key = s.map((k) => G.O[live[k]].K.id).join() + '|' + T.map(([m, a]) => a + m.map((x) => (x ? 1 : 0)).join('')).join(); if (memo.has(key)) return memo.get(key);
      const k = s.length, c = s.map((x) => K[x].N), N = c.reduce((a, b) => a * b, 1), d = new Uint8Array(N).fill(255), q = new Int32Array(N), e = []; let qt = 1; d[0] = 0;
      for (let h = 0; h < qt; h++) { let v = q[h]; const t = d[v] + 1; for (let i = k - 1; i >= 0; i--) { e[i] = v % c[i]; v = (v - e[i]) / c[i]; } for (const [m] of T) { let u = 0; for (let i = 0; i < k; i++) u = u * c[i] + (m[i] ? m[i][e[i]] : e[i]); if (d[u] === 255) { d[u] = t; q[qt++] = u; } } }
      memo.set(key, size); parts.push(Uint16Array.from(d, (x) => (x === 255 ? 9999 : x * x * x))); size += N; return size - N;
    });
    const TT = new Uint16Array(size); { let p = 0; parts.forEach((d) => { TT.set(d, p); p += d.length; }); }
    // per letter: the groups it touches, as places in the digit array (class of orbit i at i, after the letter at no + i, a zero at 2 no) and factors
    const mk = (l) => { const I = [], P = [], X = []; sets.forEach((s, j) => { if (l >= 0 && !s.some((k) => lets[k].includes(l))) return; I.push(j); let f = 1; const p = [], x = []; for (let q = s.length - 1; q >= 0; q--) { p.push(l >= 0 && lets[s[q]].includes(l) ? no + s[q] : s[q]); x.push(f); f *= K[s[q]].N; } while (p.length < 4) { p.push(2 * no); x.push(0); } P.push(...p); X.push(...x); }); return { I: Int32Array.from(I), P: Int32Array.from(P), X: Int32Array.from(X), o: Int32Array.from(I.map((j) => off[j])), ch: live.map((x, k) => k).filter((k) => lets[k].includes(l)) }; };
    return { live: live, K: K, lets: lets, ns: sets.length, TT: TT, all: mk(-1), prog: L.map((_, l) => mk(l)) };
  }
  // states of the orbits -> the split classes, one for every choice of the parities that the edges and corners leave open (odd n: one, even n: four); none: half turns cannot solve it
  function signed(G, s) {
    const M = G.box, nl = G.L.length, c = M.live.map((i) => G.O[i].K.cls[s[i]]), rows = [], piv = [], free = [], out = []; M.K.forEach((K, k) => { if (K.full) rows.push([new Set(M.lets[k]), K.sg[c[k]]]); });
    for (let l = 0; l < nl; l++) { const j = piv.length, r = rows.findIndex((q, i) => i >= j && q[0].has(l)); if (r < 0) { free.push(l); continue; } const t = rows[r]; rows[r] = rows[j]; rows[j] = t; rows.forEach((q, i) => { if (i === j || !q[0].has(l)) return; t[0].forEach((x) => { if (!q[0].delete(x)) q[0].add(x); }); q[1] ^= t[1]; }); piv.push(l); }
    if (rows.slice(piv.length).some((q) => q[1])) return out;
    for (let m = 0; m < 1 << free.length; m++) { const v = new Uint8Array(nl); free.forEach((l, i) => { v[l] = m >> i & 1; }); piv.forEach((l, j) => { let b = rows[j][1]; free.forEach((f) => { if (rows[j][0].has(f)) b ^= v[f]; }); v[l] = b; }); out.push(Uint8Array.from(M.K, (K, k) => (K.full ? c[k] : c[k] * 2 + M.lets[k].reduce((x, l) => x ^ v[l], 0)))); }
    return out;
  }
  // a beam over the letters, all starts [{ s: states of the orbits, k: turns made before }] at once -> { i, turns: [band, ...], len } | null.  most: only answers shorter than this.  Its work does not depend on the clock
  function search(G, starts, most, wide) {
    const M = G.box, L = G.L, nl = L.length, no = M.live.length, ns = M.ns, TT = M.TT, A = M.all, cap = WIDE * (wide || 1), HI = 1 << 19; let sd = 7; const rnd = () => { sd = Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (sd >>> 0) / 4294967296; };
    const Z = [0, 1].map(() => Int32Array.from({ length: no * 48 }, () => (rnd() * 4294967296) | 0)), D = new Int32Array(2 * no + 1), old = new Int32Array(ns), CV = new Int32Array(cap * nl), hs = 1 << Math.ceil(Math.log2(cap * 3)), tab = new Int32Array(hs), h1 = new Int32Array(cap), h2 = new Int32Array(cap), lv = [], ent = []; let S = new Uint8Array(cap * no), S2 = new Uint8Array(cap * no), cnt = 0, best = null, end = 1e9, low = 1e9, lowAt = 0, hits = 0;
    starts.forEach((s, i) => signed(G, s.s).forEach((e) => ent.push({ i: i, e: e, k: s.k }))); if (!ent.length) return null; const level = (d) => lv[d] || (lv[d] = { p: new Int32Array(cap), l: new Uint8Array(cap) });
    const hit = (d, i, l) => { const w = l < 0 ? [] : [l]; while (i >= 0) { const q = lv[d], j = q.p[i]; if (j >= 0) w.unshift(q.l[i]); i = j; d--; } const x = ent[-1 - i], r = root.HFIH.signs(G, starts[x.i].s, w, 12, rnd), len = r ? x.k + w.length + r.cost : 0; if (r && len < (best ? best.len : most)) best = { i: x.i, turns: r.turns, len: len }; };
    for (let d = Math.min(...ent.map((x) => x.k)); d + 1 < (best ? best.len : most) && d < end; d++) {
      const Q = level(d); ent.forEach((x, e) => { if (x.k !== d) return; if (!x.e.some((y) => y)) { hit(d, -1 - e, -1); return; } if (cnt >= cap) return; S.set(x.e, cnt * no); Q.p[cnt] = -1 - e; Q.l[cnt++] = 255; }); if (!cnt) { if (ent.some((x) => x.k > d)) continue; break; }
      for (let i = 0; i < cnt; i++) {          // values of all children (letters of one axis commute: in one order only)
        const b = i * no, la = Q.l[i], e = i * nl; let v = 0; for (let k = 0; k < no; k++) D[k] = S[b + k]; for (let k = 0, j = 0; k < ns; k++, j += 4) { const x = TT[A.o[k] + D[A.P[j]] * A.X[j] + D[A.P[j + 1]] * A.X[j + 1] + D[A.P[j + 2]] * A.X[j + 2] + D[A.P[j + 3]] * A.X[j + 3]]; old[k] = x; v += x; }
        for (let l = 0; l < nl; l++) {
          if (la < 255 && L[l].a === L[la].a && l <= la) { CV[e + l] = -1; continue; } const g = M.prog[l], ch = g.ch, a = L[l].a, I = g.I, P = g.P, X = g.X, of = g.o; for (let k = 0; k < ch.length; k++) D[no + ch[k]] = M.K[ch[k]].let[a][D[ch[k]]]; let x = v;
          for (let k = 0, j = 0; k < I.length; k++, j += 4) x += TT[of[k] + D[P[j]] * X[j] + D[P[j + 1]] * X[j + 1] + D[P[j + 2]] * X[j + 2] + D[P[j + 3]] * X[j + 3]] - old[I[k]]; CV[e + l] = x >= HI ? HI - 1 : x;
        }
      }
      const m = cnt * nl, ord = []; let lm = 1e9; for (let i = 0; i < m; i++) if (CV[i] >= 0) { ord.push(i); if (CV[i] < lm) lm = CV[i]; } if (lm < low) { low = lm; lowAt = d; } else if (!best && d - lowAt > STALL) break; ord.sort((x, y) => CV[x] - CV[y] || x - y);          // (no better value for a long time: the beam is stuck)
      const N = level(d + 1); let c2 = 0; tab.fill(0);
      for (let y = 0; y < ord.length && c2 < cap; y++) {
        const x = ord[y], l = x % nl, i = (x - l) / nl, b = i * no, e = c2 * no; if (!CV[x]) { hits++; hit(d, i, l); if (best && end > d + 3) end = d + 3; continue; } const a = L[l].a, ch = M.prog[l].ch; for (let k = 0; k < no; k++) S2[e + k] = S[b + k]; for (let k = 0; k < ch.length; k++) S2[e + ch[k]] = M.K[ch[k]].let[a][S2[e + ch[k]]];
        let a1 = 0, a2 = 0; for (let k = 0; k < no; k++) { const q = k * 48 + S2[e + k]; a1 ^= Z[0][q]; a2 ^= Z[1][q]; } let h = a1 & (hs - 1); while (tab[h] && (h1[tab[h] - 1] !== a1 || h2[tab[h] - 1] !== a2)) h = (h + 1) & (hs - 1); if (tab[h]) continue; tab[h] = c2 + 1; h1[c2] = a1; h2[c2] = a2; N.p[c2] = i; N.l[c2++] = l;
      }
      const q = S; S = S2; S2 = q; cnt = c2;
    }
    search.no = !best && hits > 0; return best;
  }

  const MD = {};
  function model(S, T) {          // of a size: the pieces of the outside and their orbits.  A mirror cube that is turned as a whole does not look solved (its layers are not equally thick): only the end that stands as at the beginning counts
    const n = S.cfg.n, m = n - 1, key = S.cfg.shape + n, FN = root.HELI.FACES; if (MD[key]) return MD[key]; const S0 = root.HELI.create(n, S.cfg.shape), cells = [], ids = []; S0.pieces.forEach((pc, i) => { const c = T.slotOf(S0, pc).map((x) => 2 * x - m); if (c.some((x) => Math.abs(x) === m)) { cells.push(c); ids.push(i); } });
    const pieces = cells.map((c) => ({ home: FN.map((v, f) => ({ tag: f, v: [c.map((x, a) => x + v[a])], out: c[0] * v[0] + c[1] * v[1] + c[2] * v[2] === m })).filter((f) => f.out) }));
    const G = root.HFIH.prep({ n: n, cells: cells, toF: (v) => v, S: { pieces: pieces, cfg: { faceN: FN, faceD: n } }, good: root.HFI.MATS.filter((r) => r[0] + r[4] + r[8] === 3) }, { sets: 0 }); if (S.cfg.mirror) G.O.forEach((o) => { o.goal = o.goal.map(() => o.goal[0]); }); G.box = tables(G); return (MD[key] = { ids: ids, G: G });
  }
  // tools: functions of heli-solve-box.js { slotOf, cloneS, latticeOk, dejumbleStops }
  function plan(S, T) {
    const H = root.HELI, { G, ids } = model(S, T), n = G.n, X = root.HFIH, MT = root.HFI.MATS, st = [], late = [], seen = new Set(), add = (s, pre, w) => { const k = s.join(); if (!seen.has(k)) { seen.add(k); st.push({ s: s, k: pre.length + w.length, pre: pre, w: w }); } };
    let sd = 7, best = null; const rnd = (k) => { sd = Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (sd >>> 0) % k; }, half = (s, b) => { const a = b / n | 0, x = n - 1 - 2 * (b % n); return s.map((v, o) => { const q = G.O[o]; return q.abs[a] === Math.abs(x) ? q.K.nx[q.slot.findIndex((l) => l[0] === a && l[1] === (x < 0 ? 1 : 0))][v] : v; }); };
    // q: a start, w: the turns after it [[band, quarter turns], ...]; taken when it is shorter than the best one so far and the engine says that the puzzle is solved
    const keep = (q, w) => {
      const out = [], turn = (p, a) => { let j = out.length - 1; while (j >= 0 && (out[j].p / n | 0) === (p / n | 0) && out[j].p !== p) j--; if (j < 0 || out[j].p !== p) { out.push({ p: p, a: a }); return; } const b = H.normAng(out[j].a + a); if (Math.abs(Math.sin(b / 2)) < 1e-6) out.splice(j, 1); else out[j] = { p: p, a: b > Math.PI + 1e-6 ? b - 2 * Math.PI : b }; };          // (two turns of one layer in a row are one)
      q.pre.forEach((x) => turn(x.p, x.a)); w.forEach(([b, k]) => turn((b / n | 0) * n + n - 1 - b % n, [0, HALF, Math.PI, -HALF][k])); if (best && out.length >= best.out.length) return;
      const C = T.cloneS(S); if (out.every((x) => H.apply(C, x)) && H.isSolved(C)) best = { q: q, w: w, out: out };
    }, bands = (r) => r.turns.map((b) => [b, 2]);
    // the ways back to the lattice: first one of them, and when half turns cannot solve what it leaves, all of the same length (inside the pieces pass through each other, so not every end is a state of the cube)
    for (const cap of T.latticeOk(S) ? [0] : [1, 60]) {
      if (best) break; st.length = late.length = 0; for (const pre of cap ? T.dejumbleStops(S, 6000, false, cap) || [] : [[]]) {
        const C = T.cloneS(S); if (!pre.every((q) => H.apply(C, q))) continue; const ps = ids.map((i) => MT.findIndex((r) => r.every((x, k) => Math.abs(x - C.pieces[i].R[k]) < 1e-3))); if (ps.some((x) => x < 0)) continue;
        const s = G.need.every((i, k) => G.goodOf[k * 24 + ps[i]]) ? X.orbitStates(G, G.need.map((i) => ps[i])) : null; if (s) add(s, pre, []); else late.push([pre, ps]);          // (orbitStates asks for pieces with their axes in place)
      }
      for (const [pre, ps] of late.slice(0, 4)) if (!st.length) X.starts(G, ps).forEach((q) => add(q.s, pre, q.w));          // (the quarter turns that stand between it and the half turns)
      // some beams, each from another place: a few half turns are made first (always the same ones, so every computer finds the same plan).  What six of them miss (one state in ten with 11 layers) a wider one often finds
      for (let t = 0, no = 0; st.length && t < (best ? 4 : 12) && no < 3; t++) {
        const L = st.map((q) => { let s = q.s, w = q.w; for (let i = 0, l = -1, b; t && i < 1 + t % 3; i++) { do b = rnd(3 * n); while (b === l); l = b; s = half(s, b); w = w.concat([[b, 2]]); } return { s: s, k: q.pre.length + w.length, q: q, w: w }; }), r = search(G, L, best ? best.out.length : MOST, t > 5 && n < 13 ? 3 : 1); if (r) keep(L[r.i].q, L[r.i].w.concat(bands(r))); else if (!best && search.no) no++;          // (no: the layers fit but no choice of their sides does, three times: no state of the cube)
      }
    }
    // then from places on the way: what is still to come is solved once more
    for (let j = 10; best && j < best.w.length - 10; j += Math.max(6, best.w.length / 10 | 0)) { const q = best.q, w = best.w, u = q.w.length; if (j < u) continue; let s = q.s; for (let i = u; i < j; i++) s = half(s, w[i][0]); const r = search(G, [{ s: s, k: 0 }], w.length - j); if (r) keep(q, w.slice(0, j).concat(bands(r))); }
    return best && best.out;
  }
  root.HBOXH = { plan: plan, model: model, search: search, tables: tables };
})(typeof window !== 'undefined' ? window : globalThis);
