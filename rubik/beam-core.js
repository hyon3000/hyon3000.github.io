// Cube - beam search guided by a small learned value function: works for every puzzle that is a permutation group (turn model as in phase-core.js), from the state alone, without phases or big tables.
// Plain script for a worker, the page or node (globalThis.window = globalThis), no DOM.  Needs phase-core.js (model, symmetries, contents) and beam-kern.js (the search itself, built from wasm-src/beam.c).  Global: RBBEAM.
//
//  The net: the input is one 1 per place (= home of a piece): "place l holds content c" (c = home facelet of what sits in the smallest facelet of the place; contents that look the same are one).  One hidden layer of K features,
//  each in all symmetric copies of the puzzle (H = K * number of symmetries units, ReLU); output = for every turn the number of turns still to do after it.  Trained offline (weights: 8 bits each).
//  The search: level by level; all children of the W states of a level are rated by looking at the parents, the best W states that were not met before go on, until the solved state appears.
//
//  Two variants, chosen by the weights file:
//    two: 1 (puzzles whose pieces are all different): x w = solved is the same as v x u = solved, so besides the turns of the state also turns that are made at the very end are tried (= turns of the inverse state); the net looks at both.
//    pairs: [[a, b], ...] (puzzles with equal pieces): the input is "the places i and j hold the same colour" for places of the orbits of the slots a and b; the goal is every state with the same groups of places (colours have no names).
//
//  const S = RBBEAM.solver(model, weights); S.solve([cont, ...], { ms }) -> { path: [move, ...], len, start } or null      (cont: content of every slot, see RBPH.contents; several starts = several goals)
(function (root) {
  'use strict';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), drive = (it) => { let r; do r = it.next(); while (!r.done); return r.value; };

  // places and contents: { nloc, ref: [slot], off: [first input number], X, val: [content -> number in its orbit], V: [contents of a place], act(s) -> Int32Array(X): the inputs carried over by the symmetry s }
  function layout(P) {
    if (P.beamLayout) return P.beamLayout; const PH = root.RBPH, d = P.d; if (!P.places) PH.contents(P, P.col); const pl = P.places;
    // orbits of the slots; contents that look the same: same orbit, same colour, same colours of the whole piece
    const orb = new Int32Array(d).fill(-1); for (let i = 0; i < d; i++) { if (orb[i] >= 0) continue; const q = [i]; orb[i] = i; for (let k = 0; k < q.length; k++) for (const p of P.perm) { const y = p[q[k]]; if (orb[y] < 0) { orb[y] = i; q.push(y); } } }
    const cls = new Array(d), val = new Int32Array(d).fill(-1), nv = {}, ids = {}; pl.forEach((q) => q.h.forEach((c) => { cls[c] = orb[c] + '/' + P.col[c] + '/' + q.h.map((x) => orb[x] + ':' + P.col[x]).sort().join(); }));
    for (let c = 0; c < d; c++) { if (ids[cls[c]] === undefined) { ids[cls[c]] = nv[orb[c]] || 0; nv[orb[c]] = ids[cls[c]] + 1; } val[c] = ids[cls[c]]; }
    const ref = [], at = []; pl.map((q) => q.h.slice().sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]).forEach((h) => { if (h.length === 1 && P.perm.every((p) => p[h[0]] === h[0])) return; h.forEach((x) => { at[x] = ref.length; }); ref.push(h[0]); });
    const V = ref.map((a) => nv[orb[a]]), off = []; let X = 0; V.forEach((v) => { off.push(X); X += v; });
    // co[c + ',' + a] = the way the piece of the content c lies when c sits in slot a: slots of its facelets
    const co = {}; pl.forEach((q) => { for (const t of q.list) for (let i = 0; i < t.length; i++) co[q.h[i] + ',' + t[i]] = [q.h, t]; });
    const some = {}; for (let c = d - 1; c >= 0; c--) some[orb[c] + ',' + val[c]] = c;          // one content of every number
    const act = (s) => { const out = new Int32Array(X), sp = s.sp; for (let l = 0; l < ref.length; l++) for (let v = 0; v < V[l]; v++) { const c = sp[some[orb[ref[l]] + ',' + v]], a = sp[ref[l]], l2 = at[a], w = co[c + ',' + a]; if (!w) throw new Error('RBBEAM: symmetry'); out[off[l] + v] = off[l2] + val[w[0][w[1].indexOf(ref[l2])]]; } return out; };
    return (P.beamLayout = { nloc: ref.length, ref: ref, off: off, V: V, X: X, val: val, orb: orb, at: at, act: act });
  }

  // the same for the inputs "places i < j have the same colour"; a state = places sorted by the colour of what they hold
  function pairLayout(P, types) {
    const L = layout(P), d = P.d, pn = new Uint16Array(d * d).fill(65535), ok = {}, cb = [0], cols = [...new Set(P.col)].sort((a, b) => a - b), begin = {}; types.forEach(([a, b]) => { ok[L.orb[a] + ',' + L.orb[b]] = ok[L.orb[b] + ',' + L.orb[a]] = 1; });
    let X = 0; const pi = [], pj = []; for (let i = 0; i < d; i++) for (let j = i + 1; j < d; j++) if (ok[L.orb[i] + ',' + L.orb[j]]) { pn[i * d + j] = pn[j * d + i] = X++; pi.push(i); pj.push(j); }
    cols.forEach((c, i) => { begin[c] = cb[i]; cb.push(cb[i] + P.col.filter((x) => x === c).length); });
    return { nloc: d, X: X, pn: pn, cb: cb, off: [], act: (s) => Int32Array.from(pi, (i, x) => pn[s.sp[i] * d + s.sp[pj[x]]]), state: (cont) => { const at = Object.assign({}, begin), v = new Uint8Array(d); for (let i = 0; i < d; i++) v[at[P.col[cont[i]]]++] = i; return v; } };
  }

  // the kernel: WebAssembly with SIMD, without it, or plain JavaScript (o.js / o.nosimd: for tests)
  function kernel(o) {
    const k = root.RBBEAMK; o = o || {}; let e = null, kind = 'js'; const bin = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
    if (!o.js && typeof WebAssembly !== 'undefined') for (const n of o.nosimd ? ['wasm'] : ['simd', 'wasm']) { try { e = new WebAssembly.Instance(new WebAssembly.Module(bin(k[n])), {}).exports; kind = n; break; } catch (x) { /* the next one */ } }
    if (!e) e = k.js(); e.reset(); const buf = () => e.memory.buffer, al = (n) => { const p = e.alloc(n); if (!p) throw new Error('RBBEAM: memory'); return p; };
    const put = (T, a) => { const p = al(a.length * T.BYTES_PER_ELEMENT + 16); new T(buf(), p, a.length).set(a); return p; };
    return { e: e, kind: kind, buf: buf, al: al, put: put, set: (T, p, a) => new T(buf(), p, a.length).set(a) };
  }
  // number of a turn model: weights belong to one numbering of slots and turns
  function sign(P) { let h = 5381; const f = (x) => { h = (Math.imul(h, 33) ^ x) >>> 0; }; f(P.d); P.perm.forEach((p, m) => { f(P.lay[m]); p.forEach(f); }); P.col.forEach(f); return h; }
  const bytes = (b) => { const s = atob(b), u = new Int8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  // a subgroup of commuting reflections and half turns (order 8, 4, 2 or 1) and the symmetries in the order of its cosets t V: order[j * |V| + v] = t_j V[v]
  function groups(sy, most) {
    const key = (a) => String.fromCharCode.apply(null, a), id = {}, mul = (a, b) => id[key(Array.from(sy[b].sp, (x) => sy[a].sp[x]))]; sy.forEach((s, i) => { id[key(Array.from(s.sp))] = i; }); const one = sy.findIndex((s) => Array.from(s.sp).every((x, i) => x === i)), inv = sy.map((_, i) => i).filter((i) => i !== one && mul(i, i) === one);
    let V = [one]; const grow = (S, from) => { if (S.length > V.length) V = S; if (S.length >= most || V.length >= most) return; for (let i = from; i < inv.length && V.length < most; i++) { const a = inv[i]; if (S.includes(a) || !S.every((b) => mul(a, b) === mul(b, a))) continue; grow(S.concat(S.map((b) => mul(a, b))), i + 1); } }; grow([one], 0); while (sy.length % V.length) V = V.slice(0, V.length / 2);
    const seen = new Set(), order = []; for (let s = 0; s < sy.length; s++) if (!seen.has(s)) V.forEach((v) => { const q = mul(s, v); seen.add(q); order.push(q); }); if (order.length !== sy.length || order.some((q) => q === undefined)) throw new Error('RBBEAM: symmetries are no group'); return { V: V, order: order };
  }

  // the puzzle of the whole faces: slots of one colour as one piece, only the turns that keep every face together; mv = numbers of these turns in P
  function blocks(P) {
    const cols = [...new Set(P.col)].sort((a, b) => a - b), cls = Array.from(P.col, (c) => cols.indexOf(c)), one = cols.map((c) => P.col.indexOf(c)), map = (p) => { const q = one.map((a) => cls[p[a]]); return cls.every((c, i) => cls[p[i]] === q[c]) ? q : null; };
    const mv = [], perm = []; for (let m = 0; m < P.n; m++) { const q = map(P.perm[m]); if (q) { mv.push(m); perm.push(q); } } const lay = [...new Set(mv.map((m) => P.lay[m]))].sort((a, b) => a - b), at = {}; mv.forEach((m, i) => { at[m] = i; });
    const B = root.RBPH.prep({ d: cols.length, col: cols.map((_, i) => i), piece: cols.map((_, i) => i), xyz: one.map((a) => (P.model && P.model.xyz ? P.model.xyz[a] : [a, 0, 0])), moves: mv.map((m, i) => ({ l: lay.indexOf(P.lay[m]), perm: perm[i] })) });
    B.syms = (P.syms || (P.syms = root.RBPH.symmetries(P, true))).filter((s) => s.cp).map((s) => { const sp = one.map((a) => cls[s.sp[a]]); return { sp: Uint8Array.from(sp), mp: mv.map((m) => at[s.mp[m]]), cp: sp, mirror: s.mirror }; }); return { P: B, mv: mv, cls: cls, one: one };
  }
  // two searches one after the other (weights.next): first all faces one-coloured, then the whole faces to their places with the turns that keep them.  The second search gets all solutions that the first one found, seen from all solved positions
  function chain(P, w, opt) {
    const A = solver(P, Object.assign({}, w, { next: null }), opt), B = blocks(P), S = solver(B.P, w.next, opt), t0 = A.buildMs + S.buildMs;
    function tail(l) {
      const st = [], l0 = l[0].len; l.forEach((r) => { let c = r.start.cont; for (const m of r.path) c = root.RBPH.applyTo(P, c, m); root.RBPH.starts(B.P, B.one.map((a) => B.cls[c[a]]), { goals: true, frames: false }).forEach((s) => { s.at = r.len - l0; s.r = r; st.push(s); }); });
      const b = S.beam(st, Math.max(w.next.W || 2048, 64), 60); if (!b.path) return null; const r = b.start.r; return { path: r.path.concat(b.path.map((m) => B.mv[m])), len: l0 + b.len, start: r.start, first: l0, ways: l.length };
    }
    const solve = (starts, o) => drive(steps(starts, o));
    function* steps(starts, o) {          // (the plan of the first search alone is no answer: nothing is given before the end)
      o = o || {}; const t1 = now(), ms = o.ms || 1500, lim = o.limit || Infinity, it = A.steps(starts, Object.assign({}, o, { ms: ms * 0.9, limit: lim - (w.next.min || 0), all: { n: 40, more: 2 } })); let z; while (!(z = it.next()).done) yield null;
      const r = z.value, q = r && tail(r.all || [r]); return q && q.len < lim ? Object.assign({}, r, q, { all: null, ms: now() - t1 }) : null;
    }
    return { P: P, layout: A.layout, solve: solve, steps: steps, kind: A.kind, buildMs: t0, beam: (st, W, md, until) => { const r = A.beam(st, W, md, until, null, { n: 40, more: 2 }), q = r.path && tail(r.all || [r]); return q ? Object.assign({}, r, q) : r; }, bytes: () => A.bytes() + S.bytes(), speed: A.speed, parts: [A, S], blocks: B };
  }

  function solver(model, w, opt) {
    if (w.v === 2) return root.RBVIEW.solver(model, w, opt);          // the other kind of net (vbeam-core.js)
    if (w.next) return chain(model.perm && model.after ? model : root.RBPH.prep(model), w, opt);
    const P = model.perm && model.after ? model : root.RBPH.prep(model), two = w.two ? 1 : 0, prs = w.pairs ? 1 : 0, L = prs ? pairLayout(P, w.pairs) : layout(P), t0 = now(), o = opt || {}, sy = (P.syms || root.RBPH.symmetries(P, true)).filter((s) => s.cp), ns = sy.length, nm = P.n, d = P.d, K = w.K, KK = (K + 7) & ~7;
    if (w.X !== L.X || w.nm !== nm || (w.sig && w.sig !== sign(P))) throw new Error('RBBEAM: weights of another puzzle'); const k = kernel(o), e = k.e;
    // net: whole numbers; rating = 256 per turn
    const W0 = bytes(w.w), C0 = bytes(w.c), G = groups(sy, o.group || 8), nv = G.V.length, nj = ns / nv, act = G.order.map((s) => L.act(sy[s])), T = new Int8Array(L.X * nv * KK); if (KK > 64 || ns > 128 || nm > 128) throw new Error('RBBEAM: too large');
    // copies in the order of the cosets s = t v (V = small subgroup): input x is y = t^-1 x for a group, copy v adds w[v^-1 y]
    for (let v = 0; v < nv; v++) { const a = L.act(sy[G.V[v]]); for (let y = 0; y < L.X; y++) for (let i = 0; i < K; i++) T[(a[y] * nv + v) * KK + i] = W0[i * L.X + y]; }
    const Cf = new Float64Array((1 + two) * nm * KK), C2 = two && bytes(w.c2); for (let i = 0; i < K; i++) for (let m = 0; m < nm; m++) { const a = C0[i * nm + m] * w.cs[i] * w.ws[i], b = two ? C2[i * nm + m] * w.cs2[i] * w.ws[i] : 0; Cf[m * KK + i] = a + b; if (two) Cf[(nm + m) * KK + i] = a - b; }          // (two: sums and differences, see rate() in beam.c)
    let top = 1e-9; Cf.forEach((x) => { top = Math.max(top, Math.abs(x)); }); let sh = 14 - two; while (sh > 0 && top * 256 * 2 ** sh > 32000) sh--; k.set(Int16Array, e.b_C(), Int16Array.from(Cf, (x) => Math.round(x * 256 * 2 ** sh))); sh += two;
    k.set(Int16Array, e.b_B(), Int16Array.from({ length: KK }, (_, i) => (i < K ? Math.max(-32000, Math.min(32000, Math.round(w.b[i] / w.ws[i]))) : 0))); k.set(Int32Array, e.b_D(), Int32Array.from(w.d, (x) => Math.round((x * 256 + 4096 + 0.5) * 2 ** sh)));          // (4096: ratings below 0 stay in order)
    // inputs seen by every copy
    const IX = new Uint16Array(L.X * nj); for (let j = 0; j < nj; j++) { const a = act[j * nv]; for (let x = 0; x < L.X; x++) IX[a[x] * nj + j] = x; }
    const Z = new Uint32Array(Math.max(L.X, d) * 2); { let r = 88172645; for (let i = 0; i < Z.length; i++) { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; Z[i] = r >>> 0; } }
    // turns: moved places
    const co = {}, some = {}; P.places.forEach((q) => { for (const t of q.list) for (let i = 0; i < t.length; i++) co[q.h[i] + ',' + t[i]] = [q.h, t]; }); if (!prs) for (let c = d - 1; c >= 0; c--) some[L.orb[c] + ',' + L.val[c]] = c;
    const tw = [], at = {}, tab = (l, b) => { const key = l + ',' + b; if (at[key] === undefined) { at[key] = tw.length; for (let v = 0; v < L.V[l]; v++) { const x = co[some[L.orb[L.ref[l]] + ',' + v] + ',' + L.ref[l]]; tw.push(x ? L.val[x[0][x[1].indexOf(b)]] : 0); } } return at[key]; };
    const mb = [0], md = [], ms = [], mt = []; for (let m = 0; m < nm; m++) { if (prs) { mb.push(0); continue; } const inv = P.perm[P.inv[m]]; for (let l = 0; l < L.nloc; l++) { const a = L.ref[l], b = inv[a]; if (b === a) continue; md.push(l); ms.push(L.at[b]); mt.push(tab(L.at[b], b)); } mb.push(md.length); if (mb[m + 1] - mb[m] > 64) throw new Error('RBBEAM: too many moved places'); }
    const u8 = (a) => k.put(Uint8Array, a), aft = [], ban = (P.model && P.model.ban) || []; for (let i = 0; i <= P.nl; i++) for (let j = 0; j < P.nl; j++) aft.push(ban.includes(j) ? 0 : i === P.nl ? 1 : P.after[i * P.nl + j]);          // (model.ban = layers that are never turned, only there to make the set of turns symmetric)
    e.b_init(L.nloc, nm, P.nl, KK, ns, nv, sh, k.put(Int8Array, T), k.put(Uint16Array, IX), k.put(Uint32Array, Z), k.put(Uint16Array, L.off), u8(P.lay), u8(aft), k.put(Uint16Array, mb.concat(md, ms, mt)), u8(tw));
    { let big = 0; for (let i = 0; i < W0.length; i++) big = Math.max(big, Math.abs(W0[i])); e.b_few(big <= 15 ? 4 : big <= 31 ? 2 : 0); }          // (small weights: faster sums, see sumsB in beam.c)
    if (prs) { const pm = []; for (let m = 0; m < nm; m++) for (let i = 0; i < d; i++) pm.push(P.perm[m][i]); for (let i = 0; i < d; i++) pm.push(i); e.b_pairs(k.put(Uint16Array, L.pn), u8(pm), k.put(Uint16Array, L.cb), L.cb.length - 1); }
    if (two) {          // inputs of the inverse state: the piece of content c in slot a -> its home place holds what lies there; contents after a turn at the very end
      const iv = Int32Array.from({ length: L.X }, (_, x) => x), base = {}, ft = []; let nc = 0; L.ref.forEach((a, l) => { const o = L.orb[a]; if (base[o] === undefined) { base[o] = nc; nc += L.V[l]; } for (let v = 0; v < L.V[l]; v++) { const c = some[o + ',' + v], w = co[c + ',' + a], l2 = L.at[c]; if (w) iv[L.off[l] + v] = L.off[l2] + L.val[w[1][w[0].indexOf(L.ref[l2])]]; } });
      for (let m = 0; m < nm; m++) { const row = new Array(nc), p = P.perm[P.inv[m]]; for (const o in base) for (let v = 0; some[o + ',' + v] !== undefined; v++) row[base[o] + v] = L.val[p[some[o + ',' + v]]]; ft.push(...row); }
      const IX2 = new Uint16Array(L.X * nj); for (let x = 0; x < L.X; x++) for (let j = 0; j < nj; j++) IX2[x * nj + j] = IX[iv[x] * nj + j]; e.b_two(k.put(Uint16Array, IX2), u8(ft), u8(L.ref.map((a) => base[L.orb[a]])), u8(P.inv), nc);
    }
    // layers: copies that see all turns of the layer in the same way
    const im = G.order.map((i) => { const s = sy[i], a = []; s.mp.forEach((x, m) => { a[x] = m; }); return a; });
    for (let f = 0; f < P.nl; f++) {
      const all = []; for (let m = 0; m < nm; m++) if (P.lay[m] === f) all.push(m);
      for (let i = 0; i < all.length; i += 4) { const g = all.slice(i, i + 4), by = new Map(); im.forEach((a, s) => { const key = g.map((m) => a[m]).join(); if (!by.has(key)) by.set(key, []); by.get(key).push(s); }); const G = [...by.entries()], n = G[0][1].length, t = []; if (G.some((x) => x[1].length !== n)) throw new Error('RBBEAM: symmetries');
        G.forEach((x) => { x[1].forEach((s) => t.push(s * KK * 2)); x[0].split(',').forEach((m) => t.push(+m * KK * 2)); }); e.b_layer(G.length, n, g.length, k.put(Uint16Array, t), u8(g)); }
    }
    const base = e.mark(), val = prs ? L.state : (cont) => Uint8Array.from(L.ref, (a) => L.val[cont[a]]), goal = val(Uint8Array.from({ length: d }, (_, i) => i)); let speed = o.speed || (k.kind === 'js' ? 0.1 : 0);          // speed: ms per state looked at (measured; plain JavaScript is so slow that the first beam has to be narrow)
    const real = (a) => { const f = a.filter((m) => m >= nm); return f.length ? a.filter((m) => m < nm).concat(f.reverse().map((m) => m - nm)) : a; };          // (two: the turns made at the very end were found from the last one on)
    // one beam.  until: time at which it is given up;  plan(level, looked) -> states to keep from here on (optional).  starts[i].at = level at which this start comes in (default 0; starts in ascending order): `len` counts from level 0.
    // all: { n, more }: the search goes on for `more` levels after the first solution; result .all = up to n solutions { path, len, start }
    const beam = (starts, W, maxd, until, plan, all) => drive(levels(starts, W, maxd, until, plan, all));
    function* levels(starts, W, maxd, until, plan, all) {          // the same with a pause after every level
      e.release(base); const pv = k.al(L.nloc + 16), pg = k.put(Uint8Array, goal), po = k.al(maxd + 16), t1 = now(); let r = 0, lv = 0, si = 0, end = 1e9; if (!e.b_start(W, maxd, pg) || (all && !e.b_collect(all.n))) return { fail: 'memory' };
      const turns = (n) => real(Array.from(new Uint8Array(k.buf(), po, n))), more = () => { for (; si < starts.length && (starts[si].at || 0) <= lv; si++) { k.set(Uint8Array, pv, val(starts[si].cont)); if (e.b_add(pv)) return true; } return false; };
      const late = starts.length && (starts[starts.length - 1].at || 0) > 0, keepRoom = () => { let n = 0; while (si + n < starts.length && starts[si + n].at <= lv + 1) n++; e.b_keep(W - Math.min(n, W >> 1)); };          // (places for the starts of the next level)
      if (more()) return { path: [], len: 0, start: starts[si], ms: 0, looked: 0, levels: 0, W: W }; if (late) keepRoom();
      while (!(r = e.b_step()) || (r === -1 && si < starts.length)) { lv++; if (more()) { const ms = now() - t1; return { path: [], len: lv, start: starts[si], ms: ms, looked: e.b_looked(), levels: lv + 1, W: W }; } if (until && now() > until) { r = -3; break; } if (all && end > maxd && e.b_hits()) end = lv + all.more; if (lv >= end) { r = 1; break; } if (plan) e.b_keep(plan(lv, e.b_looked())); else if (late) keepRoom(); yield null; }
      const ms = now() - t1, looked = e.b_looked(), z = { ms: ms, looked: looked, levels: lv + 1, W: W }; if (looked > 2000) speed = ms / looked;
      if (all) { const n = e.b_hits(), h = Array.from(new Uint32Array(k.buf(), e.b_hit(0), 3 * n)), l = []; for (let i = 0; i < n; i++) { const c = e.b_path(h[3 * i], h[3 * i + 1], po), s = starts[e.b_from()]; l.push({ path: real(Array.from(new Uint8Array(k.buf(), po, c)).concat(h[3 * i + 2])), len: h[3 * i] + 1, start: s }); } if (n) return Object.assign(z, { all: l, path: l[0].path, len: l[0].len, start: l[0].start }); }
      if (r !== 1) return Object.assign(z, { fail: r === -3 ? 'time' : r === -2 ? 'length' : 'empty' });
      const path = turns(e.b_path(0, -1, po)); return Object.assign(z, { path: path, len: lv + 1, start: starts[e.b_from()] });
    }
    // bytes that a beam of width W needs (as allocated in beam.c), and the widest beam that fits into so many bytes
    const need = (W, md) => { let m = 1024; while (m < W * Math.min(md, 100) * 1.25) m *= 2; return base + W * (2 * ns * KK * (1 + two) + 2 * (L.nloc + 14) + 2 * nm * (1 + two) + 5 * (md + 1) + 20) + 4 * m + 16500; };
    const widest = (b, md) => { let a = 32, z = 200000; while (z - a > 8) { const q = (a + z) >> 1; if (need(q, md) <= b) a = q; else z = q; } return a & ~7; };
    // answer in the time o.ms: a narrow beam (o.W0) first, also as a measure of the speed; then one that is as wide as the time left allows (o.bytes = most memory), narrowed on the way when the time runs short.  The shorter plan counts.
    // No answer from the narrow one: wider and wider, at most o.max ms.  o.limit: a plan of so many turns is known, only shorter ones count (null when there is none in the time).  Returns { path, len, start, W, ms, stat } or null
    // steps(starts, o) = the same as a generator: a pause after every level, gives the best plan so far (null: none yet)
    const solve = (starts, o) => drive(steps(starts, o));
    function* steps(starts, o) {
      o = o || {}; const t1 = now(), ms = o.ms || 1500, end = t1 + ms, last = t1 + (o.max || 4 * ms), stat = []; let best = null, lim = o.limit || Infinity, room = o.bytes || 130e6;
      const note = (r) => { stat.push([r.W, r.len === undefined ? r.fail : r.len, Math.round(r.ms)]); if (r.path && r.len < lim) { best = r; lim = r.len; } return !!r.path; };
      const run = function* (...a) { const it = levels(...a); let r; while (!(r = it.next()).done) yield best; return r.value; };
      if (lim === Infinity || !speed) {
        const top = widest(room, o.depth || 200); let W = Math.min(top, o.W0 || (speed ? Math.max(32, Math.min(1024, Math.floor(ms * 0.08 / (speed * 100)))) : 256));          // (speed known from the last answer)
        while (!note(yield* run(starts, W, Math.min(lim - 1, o.depth || 200), last, null, o.all)) && lim === Infinity && now() < last && W < top) W = Math.min(top, W * 4); if (lim === Infinity) return null;
      }
      while (lim > 1 && end - now() > ms * 0.15) {
        const left = end - now(), lv = Math.max(1, lim * (best && best.W < 2000 ? o.gain || 0.8 : 0.97)), w = Math.min(widest(room, lim), Math.floor(left * 0.97 / (speed * lv)) & ~7); if (best && w < best.W * 1.5) break; const t2 = now();
        // width by level: the time that is left, spread over the levels that are left (never under a quarter)
        const r = yield* run(starts, w, lim - 1, end + ms * 0.35, (l, looked) => { const g = Math.max(lv - l, 4), sp = (now() - t2) / looked; return Math.max(w >> 2, Math.min(w, Math.floor((end - now()) / (sp * g)))); }, o.all);
        if (r.fail === 'memory' && room > 8e6) { room /= 2; continue; } if (!note(r)) break;          // (the device does not give so much memory: half of it)
      }
      return best ? Object.assign({}, best, { ms: now() - t1, stat: stat }) : null;
    }
    return { P: P, layout: L, solve: solve, steps: steps, kind: k.kind, buildMs: now() - t0, beam: beam, bytes: () => k.buf().byteLength, need: need, speed: () => speed, kernel: k, val: val };
  }

  root.RBBEAM = { layout: layout, pairLayout: pairLayout, blocks: blocks, sign: sign, kernel: kernel, solver: solver, weights: {}, now: now };
})(typeof window !== 'undefined' ? window : globalThis);
