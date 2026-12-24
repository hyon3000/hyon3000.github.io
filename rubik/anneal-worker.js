// Web Worker of phase-page.js for the puzzles without a recipe (custom sizes): insertion annealing (anneal-core.js), made from the turn model alone.  The same language as phase-worker.js:
// init { key, engine: 'd' (discrete engine: model comes along) | 'h' (piece engine: shape, n) }  ->  ready;   solve { id, col | state, ahead? }  ->  solved { id, path (indices of model moves) | result: { plan, sigs } }
// ahead = the player only looks at the puzzle, nobody waits: after the first answer it searches again with more time and sends a shorter plan as a second message, solved { better: true }
self.window = self;
importScripts('anneal-kern.js', 'anneal-core.js');
const MS = 2000, BIG = 1200, MORE = 7000;          // time of the first answer / the same for more than 600 pieces (clover and curvy cubes: MS and a quarter, their plans get much shorter with it) / time of the second search
let cur = null, job = 0;
function init(m) {
  if (cur && cur.key === m.key) return cur; const t0 = performance.now(); let model = m.model;
  if (m.engine === 'h') {
    if (!self.HSTAR) { try { importScripts('heli-solve-kern-wasm.js', 'heli-solve-kern.js'); } catch (e) { /* the JS bond test */ } importScripts('engine.js', 'puzzles.js', 'heli-core.js', 'heli-solve-star-core.js', 'heli-solve-ways.js', 'heli-solve-back.js'); }
    const cf = HELI.config(m.n, m.shape), b0 = cf.bond; cf.bond = false; try { model = HSTAR.permModel(HSTAR.buildModel(m.shape, m.n)); } finally { cf.bond = b0; }
  }
  const E = RBAN.engine(model); if (!E) throw new Error('annealing: ' + RBAN.why); cur = { key: m.key, m: m, model: model, E: E, ms: Math.round(performance.now() - t0) }; return cur;
}
function answer(c, m, ms, seed) {          // -> the fields of the answer, n = its number of turns.  A search that got stuck starts again from other random numbers with more time
  // cuboids: nobody comes after this search, so it goes on, with more and more time, until it has a plan (the page gives up after 60 s)
  const cub = /^cuboid/.test(m.key), small = c.E.kinds.reduce((a, k) => a + k.n, 0) < 100, colours = (pos) => { const col = new Array(c.model.d); pos.forEach((p, q) => { col[p] = c.model.col[q]; }); return col; }, can = (pos) => c.E.can(colours(pos));
  const t0 = performance.now(), one = (col) => { let r = null; for (let t = 0; t < (cub ? 40 : 4) && !r && (!t || performance.now() - t0 < 40000); t++) r = c.E.solve(col, cub ? { ms: (small ? 1600 : ms) * (1 + t / 2), give: 1.2, seed: seed + 7919 * t } : { ms: ms * (1 + t), seed: seed + 7919 * t }); return r; };
  // the state behind a way back from a jumbled shape: can() lets some pass that no turns can solve, so every one is tried once only, and for 12 s in all
  let tries = 0; const far = (col) => (tries++ && performance.now() - t0 > 12000 ? null : c.E.solve(col, { ms: ms, seed: seed })), good = (r) => { if (r) c.last = { len: r.len, ms: Math.round(r.ms), first: Math.round(r.first) }; return r; }; c.last = null;
  if (m.col) { const r = good(one(m.col)); return { path: r && r.path, n: r ? r.len : Infinity }; }
  // the ways back from a jumbled shape often end in states that no turns can solve: those are left out before any search
  const word = { ok: (md, pos) => can(pos), cost: /^cc/.test(c.m.shape) ? 25 : 0.4, orbits: () => c.orbs || (c.orbs = HWAYS.orbits(c.model.moves.map((x) => x.perm), c.model.col, null, can, c.model.piece)), solve: (md, list) => {
    // the shortest ways that the engine accepts.  Clover and curvy cubes: the plans behind equally short ways differ a lot, so there is a short search behind each of seven ways, and the way with the shortest plan gets the rest of the time
    const cc = /^cc/.test(c.m.shape), l = list.map((x, i) => ({ i: i, x: x })).sort((a, b) => a.x.pre.length - b.x.pre.length).filter((e, i, l) => (l.good || 0) < (cc ? 7 : 3) && HWAYS.check(c.m.shape, c.m.n, m.state, e.x.pre) && (l.good = (l.good || 0) + 1));
    if (cc && l.length > 1 && l[0].x.pre.length) {
      let b = null; for (const e of l) { e.r = c.E.solve(colours(e.x.pos), { ms: 0.09 * ms, seed: seed }); if (e.r && (!b || e.x.pre.length + e.r.len < b.x.pre.length + b.r.len)) b = e; }
      if (b) { const r = c.E.solve(colours(b.x.pos), { ms: 0.4 * ms, seed: seed + 1 }); return { i: b.i, word: good(r && r.len < b.r.len ? r : b.r).path }; }
    }
    for (const e of l.slice(0, 3)) { const r = good((e.x.pre.length ? far : one)(colours(e.x.pos))); if (r) return { i: e.i, word: r.path }; } return null; } };
  const res = HSTAR.solve(c.m.shape, c.m.n, m.state, { hist: m.hist, busy: () => postMessage({ cmd: 'busy', key: m.key }), ways: 40, budget: { ms: 20000 }, extra: 0, word: word }); if (res && res.how) c.last = Object.assign({}, c.last, { how: res.how, k: res.k, pre: res.pre }); return { result: res, n: res && res.plan ? res.plan.filter((x, i) => !i || res.plan[i - 1].p !== x.p).length : Infinity };
}
// the second search, in portions, so that a new message is not kept waiting
function better(m, me, n) {
  const t0 = performance.now(), x = cur.E.start(m.col, { ms: MORE, seed: m.id + 1000 }), go = () => { if (me !== job) return; const r = x.step(25); if (r === undefined) { setTimeout(go, 0); return; } if (r && r.len < n) postMessage({ cmd: 'solved', id: m.id, key: m.key, better: true, path: r.path, info: { len: r.len }, ms: Math.round(performance.now() - t0) }); }; if (x) setTimeout(go, 0);
}
// Clover and curvy cubes: the tables for the ways back from a jumbled shape do not depend on the state, but take seconds, with ten and more layers up to a minute.  They are made while the page still shows the scramble: the plan for a
// cube with one jumbling turn needs all of them
function warm(c) {
  if (c !== cur || c.warm) return; c.warm = true; const S = HELI.create(c.m.n, c.m.shape), pl = S.cfg.planes;
  for (let p = pl.length - 1; p >= 0; p--) { const a = pl[p].stops.find((x) => Math.abs(Math.sin(x)) > 1e-6); if (a !== undefined && HELI.apply(S, { p: p, a: a })) { answer(c, { hist: [], state: { R: S.pieces.map((q) => q.R), T: S.pieces.map((q) => q.T), ang: S.ang } }, 100, 1); c.last = null; return; } }
}
onmessage = function (ev) {
  const m = ev.data, me = ++job, send = (x, t0) => { const y = Object.assign({ cmd: 'solved', id: m.id, key: m.key, info: cur.last, ms: Math.round(performance.now() - t0) }, x); delete y.n; postMessage(y); };
  try {
    if (m.cmd === 'init') { const c = init(m); postMessage({ cmd: 'ready', key: m.key, ms: c.ms, bytes: c.E.bytes(), wasm: c.E.wasm }); if (/^cc/.test(m.shape)) setTimeout(() => { try { warm(c); } catch (e) { /* they are made when they are needed */ } }, 0); return; }
    if (m.cmd !== 'solve' || !cur || cur.key !== m.key) return; const t0 = performance.now(), a = answer(cur, m, cur.E.pieces > 600 ? (/^cc/.test(cur.m.shape) ? 1.25 * MS : BIG) : MS, m.id); send(a, t0);
    if (m.ahead && m.col && a.n > 1 && a.n < Infinity) better(m, me, a.n);
  } catch (e) { postMessage({ cmd: 'error', id: m.id, key: m.key, error: String(e && e.message || e) }); }
};
