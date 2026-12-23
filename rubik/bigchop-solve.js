// Cube - solver of the big chop (piece engine, shape dodecaet, n = 2: 120 loose stickers, 15 half turns through the middle) in two stages.  1. Beam search with a learned rating (beam-core.js, recipe.net = file of the weights) that need
// not solve anything: every state of it is worth its level + the turns that the second stage needs for so many wrong stickers, and the best ones go on.  2. The insertion engine (insert-core.js): short words that move few stickers go
// in at the best places of the plan, several at once.  Without weights (or when the beam brings nothing) the insertion starts from nothing, with big words first.  Only the colours count: which colour ends on which face is chosen
// by the state (recipe.arrange === false: only the arrangement of the new puzzle, without the beam).  Hook 'bigchop' of the phase solver (phase-worker.js), recipe in phase-recipes.js.  WORDS holds one word per class (letters
// a .. o = moves of the model; the recipe of the other solid with these 15 cuts, shape icosaet, gives in `turns` the letter of its move for each of them); the copies by the 120 symmetries and by inversion are made at opening.
(function (root) {
  'use strict';
  const WORDS = 'a ifaf lbkblc hjagajeh cnhnhnhc fenenenf omfmfmfo aekfdfka ngmdmgcn clijilhc ldfkekflajejag ncndnekecekend jnomfmfmfohlhn jejdagajejdaga afamdodmafamdodm agajhehjagajhehj aebfbiaieaiaibfb akacgchdakadhcgc aedagajejdejejag adafkekfadafkekf agdagajejdgjejag aeamaiamoaeamaiamo aeahfifhoaeahfifho afifofhfoafifofhfo aeadlkldoaeadlkldo aianobcbnaianbcbon anaibfbinanaibfbin aianbcbonaianobcbn abmbnbcbnbmbanbcbn aegemgajngeaenjagm acnclcoclacnclcocl afabkfbijabafjibfk afakbkocoafaocokbk agaiojojiagaijojoi ajailoloiajaiololi akaihjihjakajhijhi afahoaeahafahaeaoh afahaeaohafahoaeah afabhaeahbafahaeah aoadjejagadaogajej acncibfbiacncibfbi afabnafanafabnafan anlnibfbianlnibfbi ameiaibfbemafbiaib adagadjejagadjejda anamfbfmnanamfbfmn aglagoeoglgaoeogag aegkendnegeandneke aoaedaldlaeaoldlad aeaiamaioaeaiamaio aeaoiamaiaeaoiamai aoaekfdfkaoakfdfke acecibfbiacecibfbi ahihgoeogahihgoeog aoaeiamaiaoaeiamai aeodjejagadoegajej afebfbiaiefaiaibfb abafcenecfabacenec ananibfbiananibfbi aololalalaololalal ahihjajajahihjajaj acncoclcoacncoclco afijaibkfifakbiajf acamfbfmcacamfbfmc abmbhfmanmbabnamfh aegnjagmegeamgajne abmnamfhbmbahfmanb afhbfmamfhfamamfbf acjcafiaficjcifaif afabomimiobafaoimimo afabombabobafaobabmo abmboljlnobmbaonljlo afabojljhobafaohjljo abmboininobmbaoninio afabohjljobafaojljho abafoabmbofabaobmbao abafobmbaofabaoabmbo abmbnklkcnbmbancklkn abmbnkcklnbmbanlkckn afabnifafnbafanfafin aeaonhgdgnoaeangdghn aeaongeaenoaeaneaegn abafnfafinfabanifafn aegemjojomegeamojojm afablfafilbafalifafl aeaoledkdloaealdkdel aegeldknklegealknkdl aeaoldkdeloaealedkdl afifnononofifaononon afablifaflbafalfafil afabkmimikbafakimimk abafkjgegkfabakgegjk afiflcdcmlfifalmcdcl abafkbkocofabaocokbk afabjnkdkjbafajkdknj abafjnhlhnfabanhlhnj abmbjnhlhnbmbanhlhnj afifjdedkjfifajkdedj afabhnjnhlbafalhnjnh aegehmimihegeahimimh abafhmimihfabahimimh aoaehgeaeheaoaheaegh abafhfafihfabahifafh afifgklkcgfifagcklkg alklgagoeolklaoeogag ahfhgagoeohfhaoeogag aegecjljhcegeachjljc aoaefjhihfeaoafhihjf aknkdladalknkaladald abafnifafnfabanfafin aoaebgdghbeaoabhgdgb aeaobkblcloaealclbkb aoaebiaibfeaoafbiaib aeaobhgdgboaeabgdghb aifhbfmamfhfiafmamfb anlnbfbiainlnaiaibfb aoaebhgdgbeaoabgdghb anfnbfbiainfnaiaibfb afaebfbiaieafaiaibfb alalablblblalablblba afifaofhfofifaofhfoa afahbfmamfhafafmamfb adodbfbiaidodaiaibfb aeaebfbiaieaeaiaibfb abmbahbmbhbmbahbmbha adadbkblcldadalclbkb aoalelaoaelaoaeaoale afanbafanbnafabnafab abafakfbijfabajibfka afabahbfmnbafanmfbha afabajibfkbafakfbija aefebfbiaiefeaiaibfb alflgagoeolflaoeogag abmbanckcnbmbanckcna acecbfbiaicecaiaibfb abnbegjegjbnbajgejge abafanmfbhfabahbfmna acncenenencncanenene adidgagoeodidaoeogag ahghfbfmamhghamamfbf ahohfbfmamhohamamfbf acanokbkonacanokbkon agajnenenjagajnenenj akanfieifnakanfieifn abaicghgciabaicghgci abaidmgcgiabaigcgmdi acabobnbobacabobnbob abaigcgmdiabaidmgcgi abebaoahaoabebaoahao abcbacieiceabcbaecieic abkbadnekenabkbanekend abcbaekfdfkabcbakfdfke aclcaekfdfkaclcakfdfke acbcabhehbeacbcaebhehb acjcadfkekfacjcafkekfd acfcafbiaibacfcabiaibf agajejnhlhnejaganhlhnj agajeilhlijejagajilhli';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  // the symmetries of the puzzle from the places of the stickers.  A turn is a half turn of one half; the model turns the half without the sticker in slot x0, so the image of a turn under a symmetry may be the other half:
  // that is the same turn and a half turn of the whole puzzle, which is carried on to the turns after it.  image(w, s) = the word w seen through symmetry s, written with the moves of the model
  function geometry(P) {
    const d = P.d, n = P.n, perm = P.perm, unit = (v) => { const l = Math.sqrt(dot(v, v)); return [v[0] / l, v[1] / l, v[2] / l]; }, c = P.model.xyz.map((x) => unit(x)), E = 1e-3, S = [], g = (i, j) => dot(c[i], c[j]);
    const a = [0]; for (let i = 1; i < d && a.length < 3; i++) if (a.length === 1 ? Math.abs(g(0, i)) < 0.9 : Math.abs(dot(cross(c[a[0]], c[a[1]]), c[i])) > 0.3) a.push(i);
    const D = dot(cross(c[a[0]], c[a[1]]), c[a[2]]), iv = [cross(c[a[1]], c[a[2]]), cross(c[a[2]], c[a[0]]), cross(c[a[0]], c[a[1]])].map((v) => v.map((x) => x / D)), find = (w) => { let b = -1, m = 1 - E; for (let i = 0; i < d; i++) { const x = dot(w, c[i]); if (x > m) { m = x; b = i; } } return b; };
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) {
      if (Math.abs(g(i, j) - g(a[0], a[1])) > E) continue;
      for (let k = 0; k < d; k++) {
        if (Math.abs(g(i, k) - g(a[0], a[2])) > E || Math.abs(g(j, k) - g(a[1], a[2])) > E) continue;
        const M = [0, 1, 2].map((r) => [0, 1, 2].map((s) => c[i][r] * iv[0][s] + c[j][r] * iv[1][s] + c[k][r] * iv[2][s])), s = new Uint8Array(d), seen = new Uint8Array(d); let ok = true;
        for (let q = 0; q < d && ok; q++) { const t = find([dot(M[0], c[q]), dot(M[1], c[q]), dot(M[2], c[q])]); if (t < 0 || seen[t]) ok = false; else { seen[t] = 1; s[q] = t; } } if (ok) S.push(s);
      }
    }
    const id = new Map(S.map((s, i) => [s.join(), i])), ns = S.length, mv = perm.map((p) => { const r = []; for (let i = 0; i < d; i++) if (p[i] !== i) r.push(i); return r; }), mk = mv.map((r) => { const u = new Uint8Array(d); r.forEach((i) => { u[i] = 1; }); return u; }), e0 = S.findIndex((s) => s.every((x, i) => x === i));
    const MP = new Uint8Array(ns * n), MH = new Uint8Array(ns * n);          // turn m seen through symmetry s: MP = the turn, MH = 1: its other half
    for (let s = 0; s < ns; s++) for (let m = 0; m < n; m++) for (let q = 0; q < n; q++) { let k = 0; for (const i of mv[m]) k += mk[q][S[s][i]]; if (k === mv[m].length || k === 0) { MP[s * n + m] = q; MH[s * n + m] = k ? 0 : 1; break; } }
    const T = mv.map((v, m) => { const r = S[S.findIndex((s) => v.every((i) => s[i] === perm[m][i]))]; return Uint8Array.from(S, (s) => id.get(Array.from(s, (x) => r[x]).join())); });          // T[m][s] = first s, then the half turn of the whole puzzle about the axis of m
    const image = (w, s) => { let f = e0; return w.map((m) => { const q = MP[s * n + m], o = MP[f * n + q]; if (MH[f * n + q] ^ MH[s * n + m]) f = T[o][f]; return o; }); };
    const other = (m) => { const r = S.find((s) => mv[m].every((i) => s[i] === perm[m][i])); return Array.from({ length: d }, (_, i) => (perm[m][i] === i ? r[i] : i)); };          // the same turn made by the other half (the same up to a turn of the whole puzzle)
    return { ns: ns, image: image, other: other };
  }
  const support = (P, w) => { let c = 0; for (let i = 0; i < P.d; i++) { let x = i; for (const m of w) x = P.perm[m][x]; if (x !== i) c++; } return c; };
  // the words; the libraries are made when a search needs them: 0 = big words and an eighth of the small ones, 1 = the small ones
  function make(model, o) {
    const t0 = now(), P = RBShort.prep(model); P.model = model; const G = geometry(P), big = [], small = [], seen = new Set(), libs = [], js = o && o.js;
    for (const s of WORDS.split(' ')) { const w = Array.from(s, (c) => o && o.turns ? o.turns.charCodeAt(c.charCodeAt(0) - 97) - 97 : c.charCodeAt(0) - 97), k = support(P, w); for (let i = 0; i < G.ns; i++) { const v = G.image(w, i), key = v.join(); if (seen.has(key)) continue; seen.add(key); if (support(P, v) !== k) continue; (k > 12 ? big : small).push(v); } }          // (an image that turns the sticker in x0 away moves nearly everything)
    const X = { P: P, x0: 0, wasm: true, lib: (i) => { if (!libs[i]) { libs[i] = RBIns.library(P, i ? small : big.concat(small.filter((w, j) => j % 8 === 0 || w.length > 18 && support(P, w) < 6)), { alt: 1, maxPieces: 60, js: js, filter: i ? 50 : 0 }); X.wasm = libs[i].wasm; } return libs[i]; } };
    X.bytes = () => libs.reduce((a, l) => a + l.bytes, 0) + (X.net ? X.net.S.bytes() : 0); for (let i = 0; i < P.d; i++) if (P.perm.every((p) => p[i] === i)) X.x0 = i;
    if (o && o.net && o.arrange !== false && root.RBBEAM) { const w = RBBEAM.weights[o.key]; if (w) { const nl = Math.max(...model.moves.map((m) => m.l)) + 1, Q = RBPH.prep(Object.assign({}, model, { moves: model.moves.concat(model.moves.map((_, m) => ({ l: nl + m, perm: G.other(m) }))), ban: model.moves.map((_, m) => nl + m) })), S = RBBEAM.solver(Q, w, { js: js }), cols = [...new Set(Q.col)].sort((a, b) => a - b), cb = [0]; cols.forEach((c, i) => cb.push(cb[i] + Q.col.filter((x) => x === c).length)); X.net = { S: S, base: S.kernel.e.mark(), cb: cb, nc: cols.length, face: Uint8Array.from(Q.col, (c) => cols.indexOf(c)), goal: S.val(Uint8Array.from({ length: P.d }, (_, i) => i)), nm: model.moves.length, us: 0.05 };
      let rs = 1234567; const rnd = (m) => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) % m; }, walk = (n) => { let c = Uint8Array.from({ length: P.d }, (_, i) => i), last = -1; for (let i = 0; i < n; i++) { let m; do m = rnd(model.moves.length); while (m === last); last = m; const q = model.moves[m].perm, t = new Uint8Array(P.d); for (let j = 0; j < P.d; j++) t[j] = c[q[j]]; c = t; } return c; };
      X.net.near = Array.from({ length: 41 }, () => rate(X, [walk(44)])).sort((a, b) => a - b)[20]; } }
    X.lib(1); if (!X.net) X.lib(0); X.ms = now() - t0; return X;
  }
  // the best arrangements of the colours for a state: goal colourings that agree with it in many places (hill climbing over exchanges of two colours, from 400 starts; the sticker in x0 never moves, so its colour stays on its face)
  function goalsOf(X, c0, k) {
    const P = X.P, d = P.d, nc = Math.max(...P.col) + 1, cnt = Array.from({ length: nc }, () => new Array(nc).fill(0)), out = new Map(), a0 = c0[X.x0], f0 = P.col[X.x0]; for (let i = 0; i < d; i++) cnt[c0[i]][P.col[i]]++; let rs = 2463534242; const rnd = (m) => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) % m; };
    for (let r = 0; r < 400; r++) {
      const p = Array.from({ length: nc }, (_, i) => i); for (let i = nc - 1; i > 0; i--) { const j = rnd(i + 1), t = p[i]; p[i] = p[j]; p[j] = t; } { const j = p.indexOf(f0); p[j] = p[a0]; p[a0] = f0; }
      for (let go = true; go;) { go = false; for (let a = 0; a < nc; a++) for (let b = a + 1; b < nc; b++) if (a !== a0 && b !== a0 && cnt[a][p[b]] + cnt[b][p[a]] > cnt[a][p[a]] + cnt[b][p[b]]) { const t = p[a]; p[a] = p[b]; p[b] = t; go = true; } }
      out.set(p.join(), [p.reduce((q, f, a) => q + cnt[a][f], 0), p]);
    }
    return [...out.values()].sort((a, b) => b[0] - a[0]).slice(0, k).map(([, p]) => { const inv = []; p.forEach((f, a) => { inv[f] = a; }); return Uint8Array.from(P.col, (f) => inv[f]); });
  }
  // turns that the insertion needs for so many wrong stickers (measured), and the bounds in between
  const NEED = [[0, 0], [3, 18], [6, 35], [14, 85], [18, 107], [27, 150], [32, 172], [42, 208], [46, 223], [53, 250], [60, 274], [65, 292], [71, 317], [80, 353], [105, 400], [121, 410]], need = (w) => { for (let i = 1; i < NEED.length; i++) if (w <= NEED[i][0]) { const [a, b] = NEED[i - 1], [c, d] = NEED[i]; return b + (w - a) * (d - b) / (c - a); } return NEED[NEED.length - 1][1]; };
  // settings of the searches, wider and wider: wide, net = states a level of the beam in the first 36 levels of a state that the net calls near (a scramble of the game, 22 .. 27 turns, is solved there) and everywhere else; ins = the
  // insertion without the net [beam, stop at so many wrong stickers]; then the rounds of the insertion (RBIns.rounds): plans kept (times `factors` in the first rounds), sets of words for every number of wrong stickers, part of the wrong
  // stickers that a set may leave, plans taken for every number, words in the list, starts; around = also words between a turn and its inverse, from so many wrong stickers on, around2 = between two turns and their inverses.
  // A slower computer takes SMALL or TINY for the rounds of the first answer.  Measured (processor time, middling core): a scramble of the game 26 turns in 0.4 s, a random state about 293 turns in 1 s (SMALL 301 in 0.5 s)
  const SMALL = { plans: 2, sets: 16, per: 2, most: 8000 }, TINY = { plans: 1, sets: 16, per: 2, most: 8000 }, NEAR = 36, SET = [[640, 176, 2, 3, [1], 32, 3, 3, 0, 16000], [4096, 320, 2, 3, [2, 4], 32, 3, 3, 8, 16000], [4096, 512, 3, 6, [2, 2], 48, 4, 6, 8, 16000], [4096, 900, 4, 10, [2], 64, 4, 10, 10, 24000]].map(([wide, net, ins, plans, factors, sets, per, starts, around2, most]) => ({ wide: wide, net: net, ins: [ins, 60], plans: plans, factors: factors, sets: sets, part: 0.5, per: per, starts: starts, around: 121, around2: around2, most: most }));
  const wrong = (a, b) => { let w = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) w++; return w; };
  // first stage: the beam with the learned rating, `most` levels at most; it ends when the last 12 levels brought nothing better.  l = starts { cont, col, at } (the ways back from jumbled layers lead to several states, `at` = turns that
  // they need more than the shortest way: such a start comes in at that level).  -> the best states { path, w, s: number of the start } by level + need(w), the starts themselves among them; one with w = 0 alone when the beam solves the
  // puzzle.  wide, net = states a level in the first 36 levels and behind them.  ms: the beam gets as narrow as it must be to end in about this time (first 36 levels: 256 at least)
  function* beam(X, l, wide, net, ms, keep) {
    const N = X.net, k = N.S.kernel, e = k.e, d = X.P.d, nc = N.nc, most = 130, t0 = now(), M = new Uint8Array(nc * nc), T = Array.from({ length: d + 1 }, (_, w) => need(w)), best = [], W = Math.max(wide, net) + l.length;
    const count = (v, o) => { let a = 0, b = 0; M.fill(0); for (let c = 0; c < nc; c++) for (let j = N.cb[c]; j < N.cb[c + 1]; j++) M[c * nc + N.face[v[o + j]]]++; for (let c = 0; c < nc; c++) { let x = 0, y = 0; for (let f = 0; f < nc; f++) { const p = M[c * nc + f], q = M[f * nc + c]; if (p > x) x = p; if (q > y) y = q; } a += x; b += y; } return d - Math.min(a, b); };
    e.release(N.base); const pv = k.al(d + 16), pg = k.put(Uint8Array, N.goal), po = k.al(most + 16), way = (n, i) => ({ path: Array.from(new Uint8Array(k.buf(), po, e.b_path(n, i, po))), s: e.b_from() }); if (!e.b_start(W, most, pg)) return [];
    let low = 1e9, at = 0, t1 = t0, si = 0;
    for (let n = 0; n <= most; n++) {
      if (n) { const r = e.b_step(); if (r === 1) return [Object.assign(way(0, -1), { w: 0 })]; if (r && si >= l.length) break; }
      for (; si < l.length && l[si].at <= n; si++) { k.set(Uint8Array, pv, N.S.val(l[si].cont)); if (e.b_add(pv)) return [{ path: [], s: si, w: 0 }]; }
      const c = e.b_n(), v = new Uint8Array(k.buf(), e.b_v(), c * d); for (let i = 0; i < c; i++) { const w = count(v, i * d), t = n + T[w]; if (t < low) { low = t; at = n; } if (best.length < keep || t < best[best.length - 1].t) { best.push({ t: t, n: n, i: i, w: w }); best.sort((a, b) => a.t - b.t); if (best.length > keep) best.pop(); } }
      const near = n < NEAR && wide > net, us = (now() - t0) / Math.max(1, e.b_looked()); if (n > 8) N.us = us; if (n >= NEAR && n > at + 12) break;
      e.b_keep(Math.min(near ? wide : net, ms && n > 2 ? Math.max(near ? 256 : 64, Math.floor((ms - now() + t0) / (us * (near ? Math.max(8, 28 - n) : Math.max(75, at + 12) - n + 1)))) : 1e9)); if (now() - t1 > 10) { yield; t1 = now(); }
    }
    best.forEach((b) => { Object.assign(b, way(b.n, b.i)); }); return best;
  }
  // the net's rating of the start (the smallest of all turns and starts): scrambles of the game lie below the middle of walks of 44 turns, random states above
  function rate(X, conts) {
    const N = X.net, k = N.S.kernel, e = k.e, nm = N.nm; let low = 1e9; for (const c of conts) { e.release(N.base); const pv = k.al(X.P.d + 16), pg = k.put(Uint8Array, N.goal); if (!e.b_start(4, 4, pg)) return 1e9; k.set(Uint8Array, pv, N.S.val(c)); if (e.b_add(pv)) return 0; const a = new Uint16Array(k.buf(), e.b_q(), nm); for (let i = 0; i < nm; i++) if (a[i] < low) low = a[i]; } return low;
  }
  // one setting as a generator (it stops every few milliseconds) -> { p: plan, s: number of the start, len: turns with the longer way back of this start } or null
  function* once(X, l, k, lim, o) {
    const P = X.P, q = SET[k], t0 = now(), left = () => o.ms + 300 - now() + t0, done = (s, path, goal) => { const p = RBShort.loops(P, l[s].col, path), len = p.length + l[s].at; return len < lim && !RBShort.wrongOf(P, RBShort.play(P, l[s].col, p), goal) ? { p: p, s: s, len: len } : null; }; let st = [], s = 0;
    if (X.net && !o.alone) {
      const near = k < 2 && rate(X, l.map((x) => x.cont)) < X.net.near, seen = new Set(), b = yield* beam(X, l, near ? q.wide : q.net, q.net, o.ms, 24); if (!b.length) return null;
      s = b[0].s; for (const x of b) { if (x.s !== s) continue; const c = Uint8Array.from(RBShort.play(P, l[s].col, x.path)), key = c.join(); if (seen.has(key)) continue; seen.add(key); goalsOf(X, c, 2).forEach((g) => st.push({ path: x.path, goal: g, w: wrong(c, g) })); if (st[0].w === 0) return done(s, st[0].path, st[0].goal); }
    } else st = (yield* RBIns.steps(P, X.lib(0), l[0].col, (o.goals === false ? [P.col] : goalsOf(X, l[0].col, 12)).map((g) => ({ path: [], goal: g })), { ms: 1e9, maxWrong: P.np, beam: q.ins[0], same: 1, stop: q.ins[1] })) || [];
    st.sort((a, b) => a.path.length + need(a.w) - b.path.length - need(b.w)); const f = yield* RBIns.rounds(P, X.lib(1), l[s].col, st.slice(0, k || !X.net || X.net.us * 22000 < left() ? q.starts : 2), Object.assign({ rest: need, limit: lim === Infinity ? undefined : lim - l[s].at }, q, k || !X.net || X.net.us * 22000 < left() ? {} : X.net.us * 8000 < left() ? SMALL : TINY)); return f ? done(s, f.path, f.goal) : null;
  }
  const drive = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
  // starts -> { p: plan (model moves) that solves it, s, len } or null.  The searches end by themselves, so that a slow computer gets an answer as well, only later; when the way through the net brings nothing the insertion works alone.
  // A fast computer uses the rest of o.ms for the next setting
  function solve(X, l, o) {
    const t0 = now(), log = X.last = { steps: [] }, ms = (o && o.ms) || 1000; let best = null;
    for (let k = 0; k < SET.length; k++) { let t1 = now(), p = drive(once(X, l, k, best ? best.len : Infinity, { goals: o && o.goals, ms: k ? 0 : ms * 0.9 })); if (!p && !best && X.net) p = drive(once(X, l, k, Infinity, { goals: o && o.goals, alone: true })); const t2 = now(); log.steps.push([k, p ? p.len : -1, Math.round(t2 - t1)]); if (p) best = p; if (best && (best.len <= NEAR || t2 - t0 + 5 * (t2 - t1) > ms)) break; }
    if (best) { log.len = best.len; log.ms = Math.round(now() - t0); log.k = log.steps.length; } return best;
  }
  root.RBCHOP = { make: make, solve: solve, geometry: geometry, beam: beam, rate: rate, SET: SET };
  if (root.RBPH) root.RBPH.hooks.bigchop = function (P, S, r) {
    // (several starts: the ways back from jumbled layers; the one with the fewest turns spent)
    let X = null; const list = (starts) => { const l = starts.map((s) => ({ cont: s.cont, col: Uint8Array.from(s.cont, (x) => P.model.col[x]), at: s.g || 0, s: s })).sort((a, b) => a.at - b.at), g = l.length ? l[0].at : 0; l.forEach((s) => { s.at -= g; }); return l; };
    const h = { K: { wasm: true }, bytes: () => (X ? X.bytes() : 0),
      build: () => { if (X) return; if (r.net && typeof importScripts === 'function') { if (!root.RBBEAM) importScripts('beam-kern.js', 'beam-core.js'); if (!RBBEAM.weights[r.key]) importScripts(r.net); } X = make(P.model, r); h.K.wasm = X.wasm; },
      solve: function (starts, o) { h.build(); if (!starts.length || (o && o.limit)) return null; const l = list(starts), b = solve(X, l, { goals: r.arrange, ms: o && o.ms }); return b ? { word: b.p, i: l[b.s].s.src, last: X.last } : null; },
      // the second search, while the player only looks: wider and wider, in small steps
      steps: function* (starts, q) {
        const t0 = now(), l = list(starts); let lim = q.limit || Infinity; X.last = X.last || {}; if (lim <= NEAR) return;
        for (let k = X.last.k || 1; k < SET.length; k++) { const g = once(X, l, k, lim, { goals: r.arrange }); let y; while (!(y = g.next()).done) { if (now() - t0 > q.ms) return; yield; } if (y.value) { lim = y.value.len; yield { start: l[y.value.s].s, word: y.value.p, len: lim, last: { len: lim, k: k, ms: Math.round(now() - t0) } }; if (lim <= NEAR) return; } }
      } }; return h;
  };
})(typeof window !== 'undefined' ? window : globalThis);
