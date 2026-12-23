// Solver for chop (the cube of two layers that turns about its edges: shape cube, n = 2): the fewest turns there are, for jumbled states too.  Hook of phase-worker.js (recipe { hook: 'chop', files, macro, ms }), needs
// heli-core.js and heli-solve-chop-kern.js (the kernel, built from wasm-src/chop.c).
// The 24 pieces are congruent and have one sticker each, so a state is one pose (a rotation of the first piece) per piece.  A pose knows on which side of every plane the piece lies (0 = the plane cuts it: no piece may
// be cut by a plane that turns) and where a turn takes it; the poses 0 .. 23 are the places of the cube shape.
//  1. From a jumbled state every way back to the cube shape is followed, up to a few turns more than the shortest one takes.
//  2. All states of cube shape found so are solved together for a total of E turns, E + 1, ...: first with half turns alone, then once more for anything shorter with the macros (words through jumbled positions, from cube
//     shape to cube shape, that are shorter than every word of half turns with the same effect).  Solved = one colour on every face, in any arrangement, as the game counts it.
(function (root) {
  'use strict';
  const PI = Math.PI, NP = 6, N = 24, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], app = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[3] * p[0] + M[4] * p[1] + M[5] * p[2], M[6] * p[0] + M[7] * p[1] + M[8] * p[2]];
  const mul = (A, B) => { const R = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return R; };
  const rot = (n, a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c, x = n[0], y = n[1], z = n[2]; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
  const norm = (a) => { a = ((a % (2 * PI)) + 2 * PI) % (2 * PI); return a > PI + 1e-9 ? a - 2 * PI : a; };

  // ---- the poses: side[pose][plane] = 1 / -1 / 0, turn[pose][plane * NA + angle] = pose after the turn (made when asked for)
  function machine(H) {
    const S = H.create(2, 'cube'), axis = S.cfg.planes.map((p) => p.axis), st = S.cfg.planes[0].stops, V = S.pieces[0].home.find((f) => f.tag >= 0).v, ang = [];
    st.forEach((a) => st.forEach((b) => { const d = norm(a - b); if (Math.abs(d) > 1e-7 && !ang.some((x) => Math.abs(x - d) < 1e-6)) ang.push(Math.abs(d - PI) < 1e-6 ? PI : d); })); ang.sort((a, b) => (b === PI) - (a === PI) || Math.abs(a) - Math.abs(b) || b - a);          // (the half turn first)
    const NA = ang.length, TM = axis.map((n) => ang.map((a) => rot(n, a))), R = [], side = [], turn = [], ids = new Map();
    const idOf = (M) => {
      let k = ''; for (let q = 0; q < 6; q++) k += Math.round(M[q] * 911.3) + ','; const i = ids.get(k); if (i !== undefined) return i;
      for (let j = 0; j < R.length; j++) { let d = 0; for (let q = 0; q < 9; q++) d += Math.abs(R[j][q] - M[q]); if (d < 1e-3) { ids.set(k, j); return j; } }          // (a key next to a rounding edge)
      ids.set(k, R.length); R.push(M); side.push(axis.map((n) => { let lo = 0, hi = 0; for (const v of V) { const s = dot(n, app(M, v)); if (s > 1e-4) hi = 1; else if (s < -1e-4) lo = 1; } return hi && lo ? 0 : hi ? 1 : -1; })); turn.push(new Int32Array(NP * NA).fill(-1)); return R.length - 1;
    };
    idOf([1, 0, 0, 0, 1, 0, 0, 0, 1]); const G = [rot([1, 0, 0], PI / 2), rot([0, 1, 0], PI / 2)]; for (let i = 0; i < R.length; i++) for (const g of G) idOf(mul(g, R[i]).map((x) => Math.round(x)));          // the 24 rotations of the cube
    if (R.length !== N) throw new Error('chop: poses');
    const mid = (v) => [0, 1, 2].map((k) => (v[0][k] + v[1][k] + v[2][k]) / 3), c0 = mid(V), place = (c) => { for (let i = 0; i < N; i++) { const q = app(R[i], c0); if (Math.abs(q[0] - c[0]) + Math.abs(q[1] - c[1]) + Math.abs(q[2] - c[2]) < 1e-3) return i; } return -1; };
    const home = S.pieces.map((p) => place(mid(p.home.find((f) => f.tag >= 0).v))), tag = S.pieces.map((p) => p.home.find((f) => f.tag >= 0).tag);
    const free = (s, p) => { for (let i = 0; i < N; i++) if (side[s[i]][p] === 0) return false; return true; };
    const move = (s, p, a) => { const o = new Uint16Array(N), k = p * NA + a; for (let i = 0; i < N; i++) { const q = s[i]; if (side[q][p] < 0) { o[i] = q; continue; } let t = turn[q][k]; if (t < 0) t = turn[q][k] = idOf(mul(TM[p][a], R[q])); o[i] = t; } return o; };
    const cube = (s) => { for (let i = 0; i < N; i++) if (s[i] >= N) return false; return true; };
    // the 48 symmetries as slot -> slot (slot = pose of the cube shape): the first piece is its own mirror image, so a mirror image of a place is a place again
    const sym = []; for (const m of [1, -1]) for (let g = 0; g < N; g++) sym.push(R.slice(0, N).map((M) => place(app(R[g], app(M, c0)).map((x) => x * m))));
    return { ang: ang, NA: NA, free: free, move: move, cube: cube, sym: sym, tag: tag, home: home, start: Uint16Array.from({ length: N }, (_, i) => i), read: (st) => Uint16Array.from(st.R, (M, i) => idOf(mul(M, R[home[i]]))), count: () => R.length };
  }
  const key = (s) => String.fromCharCode.apply(null, s);

  // ---- the macros up to D turns: a jumbling turn, half turns of the planes that are free then, and back to the cube shape; kept when nothing shorter does the same.  [{ w: [[plane, angle], ...], first, last: planes the words
  // for it can start / end with (bits), perm: slot -> slot }], shortest first
  function macros(M, D) {
    const found = new Map(), rec = (s, w, prev) => {
      for (let p = 0; p < NP; p++) {
        if (p === prev || !M.free(s, p)) continue; for (let a = 0; a < M.NA; a++) {
          const t = M.move(s, p, a); if (M.cube(t)) { if (!w.length) continue; const k = key(t), n = w.length + 1, o = found.get(k); if (!o || o.w.length > n) found.set(k, { w: w.concat([[p, a]]), first: 1 << w[0][0], last: 1 << p, perm: Array.from(t) }); else if (o.w.length === n) { o.first |= 1 << w[0][0]; o.last |= 1 << p; } } else if (w.length + 2 <= D && (a === 0 || !w.length)) rec(t, w.concat([[p, a]]), p);
        }
      }
    };
    rec(M.start, [], -1); const have = new Set([key(M.start)]), gen = []; for (let p = 0; p < NP; p++) gen.push({ c: 1, perm: Array.from(M.move(M.start, p, 0)) });
    const lev = [[Array.from(M.start)]], out = []; for (let d = 1; d <= D; d++) {
      lev[d] = []; const add = (q) => { const k = key(q); if (!have.has(k)) { have.add(k); lev[d].push(q); return true; } return false; };
      for (const g of gen) if (g.c <= d) for (const q of lev[d - g.c]) add(q.map((x) => g.perm[x])); found.forEach((f) => { if (f.w.length === d && add(f.perm)) { out.push(f); gen.push({ c: d, perm: f.perm }); } });
    }
    return out;
  }
  // the automaton of the normal words of the half turns: a word is allowed when every part of up to D turns is the first and shortest word of its element (Aho-Corasick over the shortest forbidden words)
  function automaton(M, D) {
    const g = []; for (let p = 0; p < NP; p++) g.push(Array.from(M.move(M.start, p, 0))); const have = new Set([key(M.start)]), bad = [], trie = [{ n: [], w: '' }], ok = new Set(['']); let lev = [['', Array.from(M.start)]];
    for (let d = 1; d <= D; d++) { const nx = []; for (const e of lev) for (let p = 0; p < NP; p++) { const w = e[0] + p; if (!ok.has(w.slice(1))) continue; const q = e[1].map((x) => g[p][x]), k = key(q); if (have.has(k)) bad.push(w); else { have.add(k); ok.add(w); nx.push([w, q]); } } lev = nx; }
    for (const w of bad) { let t = trie[0]; for (const c of w) { if (!t.n[c]) { t.n[c] = { n: [], w: t.w + c }; trie.push(t.n[c]); } t = t.n[c]; } t.end = true; }
    const go = (w) => { for (let i = 0; i <= w.length; i++) { let t = trie[0]; for (let k = i; t && k < w.length; k++) t = t.n[w[k]]; if (t) return t; } return trie[0]; }, st = trie.filter((t) => !t.end), ix = new Map(st.map((t, i) => [t, i])), out = [];
    for (const t of st) for (let p = 0; p < NP; p++) { const u = go(t.w + p); out.push(u.end ? 65535 : ix.get(u)); } return { n: st.length, t: Uint16Array.from(out), words: bad.length };
  }

  function kernel(js) {
    const src = root.CHOPK; let e = null; if (!js && typeof WebAssembly !== 'undefined') { try { const b = typeof atob === 'function' ? atob(src.wasm) : Buffer.from(src.wasm, 'base64').toString('binary'), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); e = new WebAssembly.Instance(new WebAssembly.Module(u), {}).exports; } catch (x) { e = null; } }
    const wasm = !!e; if (!e) e = src.js(); return { e: e, wasm: wasm, u8: (n) => new Uint8Array(e.memory.buffer, e.input(), n), u16: (n) => new Uint16Array(e.memory.buffer, e.input(), n), u32: (n) => new Uint32Array(e.memory.buffer, e.input(), n) };
  }
  function solver(H, o) {
    o = o || {}; const M = machine(H), D = o.macro === undefined ? 5 : o.macro, mac = D ? macros(M, D) : [], K = kernel(o.js), e = K.e, T = {};
    function build() {
      const t0 = now(), b = []; for (let p = 0; p < NP; p++) b.push.apply(b, M.move(M.start, p, 0)); M.sym.forEach((s) => b.push.apply(b, s)); const col = new Array(N); M.home.forEach((h, i) => { col[h] = M.tag[i]; }); b.push.apply(b, col);
      b.push(mac.length & 255, mac.length >> 8); mac.forEach((m) => { b.push(m.w.length, m.first, m.last); b.push.apply(b, m.perm); }); K.u8(b.length).set(b); if (!e.setup()) throw new Error('chop: setup'); T.setup = Math.round(now() - t0);
      const A = automaton(M, o.auto || 6); e.words(A.n); K.u16(A.t.length).set(A.t); if (e.learn() !== 60) throw new Error('chop: automaton'); T.auto = Math.round(now() - t0) - T.setup; T.words = A.words; if (!e.begin()) throw new Error('chop: out of memory'); while (e.step(265)); T.build = Math.round(now() - t0); return T;
    }
    // every state of cube shape that is reached from s without passing another one: [{ s, g: turns, w: way, last: plane }]
    function ways(s, longer, most) {
      if (M.cube(s)) return [{ s: s, g: 0, w: [], last: -1 }]; const out = [], seen = new Set([key(s)]); let lev = [{ s: s, w: [], last: -1 }], end = 99;
      for (let g = 1; g <= end && lev.length && g < 30; g++) { const nx = []; for (const x of lev) for (let p = 0; p < NP; p++) { if (p === x.last || !M.free(x.s, p)) continue; for (let a = 0; a < M.NA; a++) { const t = M.move(x.s, p, a), k = key(t); if (seen.has(k)) continue; seen.add(k); const y = { s: t, g: g, w: x.w.concat([[p, a]]), last: p }; if (M.cube(t)) { out.push(y); if (end === 99) end = g + longer; } else if (nx.length < most) nx.push(y); } } lev = nx; } return out;
    }
    // -> { plan: [{ p, a }, ...], len } | null
    function solve(state, q) {
      q = q || {}; const t0 = now(), s0 = state.R ? M.read(state) : state, W = ways(s0, q.longer === undefined ? 3 : q.longer, 4000), col = M.tag, L = [], info = { ways: W.length, tway: 0, nodes: 0 }; if (!W.length) return null;
      for (const x of W) { const c = new Uint32Array(6); for (let i = 0; i < N; i++) c[col[i]] |= 1 << x.s[i]; K.u32(6).set(c); x.c = c; x.h = x.g + e.value(); L.push(x); } L.sort((a, b) => a.h - b.h); info.tway = now() - t0; let best = null, stop = false, sl = 0, soft = (q.ms || 1500) * 0.6;          // (no answer after this time: the bound is taken for a turn better than it is, later two turns)
      const pass = (E, use) => {
        for (const x of L) {
          if (x.h > E) break; const rem = E - x.g; if (!rem) return { x: x, path: [] };          // (bound 0: solved)
          K.u32(6).set(x.c); if (x.ord) { new Uint8Array(e.memory.buffer, e.order(), x.ord.length).set(x.ord); e.ordered(x.ord.length); } else e.choose(q.looks || 14);
          e.start(rem, x.last < 0 ? 0 : 1 << x.last, use, sl); let r; for (;;) { r = e.run(20000); if (r !== 2) break; const t = now() - t0; if (t > (best ? q.ms || 1500 : q.max || 20000)) { stop = true; break; } if (!best && t > soft && sl < 2) { sl++; soft *= 2.5; e.start(rem, x.last < 0 ? 0 : 1 << x.last, use, sl); } } info.nodes += e.count();
          if (r === 1) return { x: x, path: Array.from(new Uint16Array(e.memory.buffer, e.way_(), e.length())) }; x.ord = new Uint8Array(e.memory.buffer, e.order(), q.looks || 14).slice(); if (stop) return null;
        } return null;
      };
      for (let E = L[0].h; !best && !stop && E < 60; E++) { best = pass(E, 0); if (best) best.len = E; } info.t1 = now() - t0; info.n1 = info.nodes; info.slack = sl; if (!best) return null; info.len0 = best.len;
      const sure = !sl; sl = 0; if (mac.length) for (let E = L[0].h; E < best.len && !stop; E++) { const b = pass(E, mac.length); if (b) { best = b; best.len = E; break; } }
      const plan = best.x.w.slice(); best.path.forEach((k) => { if (k < NP) plan.push([k, 0]); else plan.push.apply(plan, mac[k - NP].w); }); info.ms = now() - t0; info.len = best.len; info.optimal = !stop && sure;
      return { plan: plan.map((m) => ({ p: m[0], a: M.ang[m[1]] })), len: best.len, info: info };
    }
    return { M: M, mac: mac, K: K, T: T, build: build, ways: ways, solve: solve };
  }
  root.CHOP = { solver: solver, machine: machine, macros: macros, automaton: automaton };
  // hook of phase-worker.js: plan(state, q) -> [{ p, a }, ...] or null; q = { ms, limit }: only a plan of less than `limit` turns is wanted
  if (root.RBPH) root.RBPH.hooks.chop = (P, S, r) => {
    const C = solver(root.HELI, r), h = { K: C.K, bytes: () => C.K.e.memory.buffer.byteLength, build: () => C.build(), last: null, plan: (state, q) => { const a = C.solve(state, Object.assign({}, r, q)); h.last = a && a.info; return a && !(q && q.limit <= a.len) ? a.plan : null; } }; return h;
  };
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
