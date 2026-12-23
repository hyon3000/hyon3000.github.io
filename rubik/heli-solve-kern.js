// Page / worker side of the WASM kernel of the piece engine (wasm-src/pieces.c): the searches of heli-solve-box.js run in it.  dejumble() / bfs() give exactly what the JS functions give, or
// undefined when the kernel cannot be used (no WASM, a puzzle it does not cover, out of memory): the caller then runs the JS function.
(function (root) {
  'use strict';
  let X = null, dead = false, mem = null;
  function make() {
      const bin = atob(root.HKERN_WASM), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const env = { sin: Math.sin, cos: Math.cos, hypot2: (a, b) => Math.hypot(a, b), hypot3: (a, b, c) => Math.hypot(a, b, c), now: () => Date.now() };
      return new WebAssembly.Instance(new WebAssembly.Module(u), { env: env }).exports;
  }
  function instance() {
    if (X || dead) return X;
    try { X = make(); mem = X.memory; } catch (e) { dead = true; }
    return X;
  }
  function supported(cfg) {
    if (cfg.shared || cfg.bond === 'cloud' || cfg.faceN.length > 30) return false;
    return cfg.planes.length > 0 && cfg.planes.every((p) => !p.sph && !p.bx && !p.free);
  }
  // the cut planes per axis (cutsOf of heli-solve-box.js)
  function cutsOf(cfg) {
    const c = [[], [], []];
    cfg.planes.forEach((pl) => { if (pl.ax === undefined || pl.ax > 2) return; [pl.d, pl.hi].forEach((v) => { if (typeof v === 'number' && Math.abs(v) < 8 && !c[pl.ax].some((x) => Math.abs(x - v) < 1e-6)) c[pl.ax].push(v); }); });
    c.forEach((a) => a.sort((x, y) => x - y)); return c;
  }
  const HEAD = new WeakMap();          // the part of the input that depends on the puzzle only
  function header(S) {
    const cfg = S.cfg; let h = HEAD.get(cfg); if (h) return h;
    const ff = cfg.bond === 'ff', box = Array.isArray(cfg.n), cubeLat = !box, o = [];
    o.push(cfg.planes.length, cfg.axes.length, S.pieces.length, cfg.surf ? 1 : 0, ff ? 2 : cfg.bond ? 1 : 0, cfg.mirror ? cfg.mirror.L : 0, cubeLat ? cfg.n : 0, cfg.shape === 'cubeaxis' && cfg.n >= 4 ? 1 : 0, cfg.faceN.length, (cfg.shell ? 1 : 0) + (cfg.shapeOnly ? 2 : 0), cfg.sc || 0);
    cfg.planes.forEach((p) => {
      o.push(p.ax, p.sg === undefined ? 1 : p.sg, p.depth === undefined ? 0 : p.depth, p.hi === undefined ? 0 : 1, p.hi === undefined ? 0 : p.hi, p.logical ? 1 : 0, p.slot || 0, p.square ? 1 : 0);
      const c = p.center || [0, 0, 0]; o.push(p.axis[0], p.axis[1], p.axis[2], c[0], c[1], c[2], p.stops.length); for (const s of p.stops) o.push(s);
    });
    cfg.axes.forEach((a) => o.push(a[0], a[1], a[2]));
    cfg.faceN.forEach((a) => o.push(a[0], a[1], a[2]));
    cfg.faceN.forEach((a, q) => o.push(cfg.faceDs ? cfg.faceDs[q] : cfg.faceD));
    if (ff) o.push(cfg.n[0], cfg.n[1], cfg.n[2]); else cutsOf(cfg).forEach((c) => { o.push(c.length); for (const v of c) o.push(v); });
    for (const pc of S.pieces) { o.push(pc.home.length); for (const f of pc.home) { o.push(f.tag, f.v.length); for (const p of f.v) o.push(p[0], p[1], p[2]); } }
    h = Float64Array.from(o); HEAD.set(cfg, h); return h;
  }
  function load(S) {
    if (!instance() || !supported(S.cfg)) return false;
    loadInto(X, S); return true;
  }
  function loadInto(X, S) {
    const cfg = S.cfg, mem = X.memory, h = header(S), n = S.pieces.length, len = h.length + 15 * n + cfg.planes.length, at = X.input(len);
    const v = new Float64Array(mem.buffer, at, len); v.set(h); let k = h.length;
    for (const pc of S.pieces) for (let i = 0; i < 9; i++) v[k++] = pc.R[i];
    for (const pc of S.pieces) for (let i = 0; i < 3; i++) v[k++] = pc.T[i];
    for (const pc of S.pieces) for (let i = 0; i < 3; i++) v[k++] = pc.lg ? pc.lg[i] : 0;
    for (let p = 0; p < cfg.planes.length; p++) v[k++] = S.ang[p];
    X.load();
  }
  function path(a, k) {          // [length, (plane, angle, trust)...] at a[k]
    const out = []; for (let i = 0; i < a[k]; i++) { const m = { p: a[k + 1 + 3 * i], a: a[k + 2 + 3 * i] }; if (a[k + 3 + 3 * i]) m.trust = true; out.push(m); }
    return out;
  }
  function guard(f) { try { return f(); } catch (e) { X = null; return undefined; } }          // (a trap: out of memory; the next call makes a new instance)
  // dejumbleStops(S, ms, trust, cap): a path or null, with cap an array of paths
  function dejumble(S, ms, trust, cap) {
    return guard(() => {
      if (!load(S)) return undefined;
      const at = X.dejumble(ms || 3000, trust ? 1 : 0, cap || 0), a = new Float64Array(mem.buffer, at);
      if (!cap) return a[0] ? path(a, 1) : null;
      const out = []; let k = 1; for (let i = 0; i < a[0]; i++) { out.push(path(a, k)); k += 1 + 3 * a[k]; }
      return out;
    });
  }
  // meet(S, limit): the shortest plan of a cuboid of few cells through any states, jumbled ones too (two-sided, exact); null = none within limit states
  function meet(S, limit) {
    return guard(() => {
      if (S.cfg.bond !== 'ff' || S.pieces.length > 32 || !load(S)) return undefined;
      const at = X.meet(limit), a = new Float64Array(mem.buffer, at), st = new Int32Array(mem.buffer, X.meetStat(), 3); root.HKERN.last = { states: st[1], shapes: st[2] };
      if (a[0] < 0) return null;
      const out = []; for (let i = 0; i < a[0]; i++) out.push({ p: a[1 + 2 * i], a: a[2 + 2 * i] });
      return out;
    });
  }
  // bfsPlan(S, limit): a path or null
  function bfs(S, limit) {
    return guard(() => {
      if (!load(S)) return undefined;
      const at = X.bfs(limit), a = new Float64Array(mem.buffer, at);
      if (a[0] < 0) return null;
      const out = []; for (let i = 0; i < a[0]; i++) out.push({ p: a[1 + 2 * i], a: a[2 + 2 * i] });
      return out;
    });
  }
  // the breadth-first table of CUBOID.build (heli-solve-cuboid-core.js) in an instance of its own: null when it cannot be built here
  // moves: [{map, aff: [slots], rot, inv}], mul: MUL[a][b], sources: keys (strings of 2n char codes)
  function table(n, moves, mul, sources, cap) {
    if (dead || n > 100) return null;
    try {
      const T = make(), nm = moves.length, at = T.tbInit(n, nm, cap), u8 = () => new Uint8Array(T.memory.buffer);
      moves.forEach((m, k) => { const u = u8(); for (let i = 0; i < n; i++) u[at + k * n + i] = m.map[i]; for (const i of m.aff) u[at + nm * n + k * n + i] = 1; });
      new Int32Array(T.memory.buffer, T.tbRot(), nm).set(moves.map((m) => m.rot)); new Int32Array(T.memory.buffer, T.tbInv(), nm).set(moves.map((m) => m.inv));
      const mm = new Int32Array(T.memory.buffer, T.tbMul(), 576); mul.forEach((r, a) => mm.set(r, a * 24));
      // (aff must start empty: the memory of a new instance is zero)
      const key = T.tbKey(), put = (k) => { const u = u8(); for (let i = 0; i < k.length; i++) u[key + i] = k.charCodeAt(i); };
      for (const k of sources) { put(k); T.tbSource(); }
      const r = T.tbRun(), buf = u8();
      return { depth: r >> 1, complete: !!(r & 1), table: { size: T.tbSize(), get: (k) => { if (k.length !== 2 * n) return undefined; for (let i = 0; i < k.length; i++) buf[key + i] = k.charCodeAt(i); const v = T.tbGet(); return v < 0 ? undefined : v; } } };
    } catch (e) { return null; }
  }
  // ---- bondBroken of heli-core.js ('face' and 'cloud'): true / false as the JS test, or undefined when it cannot be asked here.  One instance per puzzle, the last few are kept.
  const BOND = new Map();
  function session(S) {
    const cfg = S.cfg; let q = BOND.get(cfg);
    if (q !== undefined) return q;
    q = null;
    const n = S.pieces.length;
    if (cfg.bond === 'face' && supported(cfg)) { const T = make(); loadInto(T, S); q = { X: T, at: T.bondState(), n: n }; }
    else if (cfg.bond === 'cloud') {
      const T = make(), first = [0]; for (const pc of S.pieces) first.push(first[first.length - 1] + pc.cloud.length);
      const at = T.cloudInit(n, first[n]); new Int32Array(T.memory.buffer, at, n + 1).set(first);
      let k = T.cloudPoints() / 8; const v = new Float64Array(T.memory.buffer); for (const pc of S.pieces) for (const p of pc.cloud) { v[k++] = p[0]; v[k++] = p[1]; v[k++] = p[2]; }
      q = { X: T, at: T.cloudState(), moved: T.cloudMoved(), n: n };
    }
    if (BOND.size >= 4) BOND.delete(BOND.keys().next().value);
    BOND.set(cfg, q); return q;
  }
  function bond(S, pl, m, a) {
    if (dead) return undefined;
    try {
      const q = session(S); if (!q) return undefined;
      const n = q.n, v = new Float64Array(q.X.memory.buffer, q.at, 12 * n); let k = 0;
      for (const pc of S.pieces) for (let i = 0; i < 9; i++) v[k++] = pc.R[i];
      for (const pc of S.pieces) for (let i = 0; i < 3; i++) v[k++] = pc.T[i];
      if (q.moved !== undefined) {
        const f = new Uint8Array(q.X.memory.buffer, q.moved, n); f.fill(0); for (const i of m) f[i] = 1;
        return !!q.X.cloudBroken(pl.axis[0], pl.axis[1], pl.axis[2], a);
      }
      return !q.X.bondTest(S.cfg.planes.indexOf(pl), a);
    } catch (e) { BOND.set(S.cfg, null); return undefined; }          // (a trap or no memory: this puzzle stays with the JS test)
  }
  root.HKERN = { bond: bond, table: table, dejumble: dejumble, bfs: bfs, meet: meet, load: load, exports: () => X, off: () => { X = null; dead = true; BOND.clear(); } };
})(typeof window !== 'undefined' ? window : self);
