// Web Worker of the puzzles that are a 3x3x3 inside (cube3-core.js): cube, penrose, pandora (game.html), axis and mixup cube (heli.html), and of the mirror and mixup cube with four layers as long as only
// half turns and a few others separate them from the solved cube (cube-half-core.js; other states go on to heli-solve-box.js: result { pass: true }).  It speaks the language of phase-worker.js, so phase-page.js is its page side:
// init { key, engine: 'd' | 'h', shape, n }  ->  ready;   solve { id, key, col | state: { R, T, ang }, ahead? }  ->  solved { id, key, moves: [[band, +-1], ...] | result: { plan, sigs } | { error } }
// ahead = the player only looks at the puzzle, nobody waits: after the answer the search goes on for some seconds, in short steps (so a message never waits long); every shorter plan is sent as well, solved { better: true }
// Without a key it passes on the calls of the core: { cmd: 'init', slices, centres } -> { cmd: 'init', ms };   { cmd: 'solve', id, s: facelets | list: [{ s, g, tw }, ...], opts } -> { cmd: 'solve', id, i, moves, len, ms }
self.window = self;
importScripts('cube3-core.js');
const MS = 600, AHEAD = 4000, STEP = 150;
let cur = null, job = 0;
// a puzzle: first(message) -> what the page gets;   more(ms) -> something better, null (not in this time) or false (there is nothing to look for any more); more(0) forgets the search, it holds memory
function core(opts, starts, tell) {
  let q, l; return { first: (m) => { q = m; l = starts(m); return tell(q, l, RBC3.best(l, Object.assign({ ms: MS, more: !!m.ahead }, opts))); }, more: (ms) => { const b = RBC3.more(ms); return b && tell(q, l, b); } };
}
const PUZZLE = {
  d(m) {
    importScripts('engine.js', 'puzzles.js'); const P = RBPuzzles.get(m.key); RBC3.init({ slices: true });
    return core(RBC3.optsOf(P), (q) => [{ s: P.facelets(q.col), g: 0 }], (q, l, r) => ({ moves: r && RBC3.steps(r.moves) }));
  },
  h(m) {
    importScripts('heli-core.js', 'heli-solve-star-core.js', 'cube3-heli.js'); if (m.n > 3) return PUZZLE.half(m);
    if (m.shape === 'cubemix') { importScripts('cube3-mix.js'); RBMIX.init(); } const F = RBC3H.form(m.shape); RBC3.init(F.opts);
    return core(F.opts, (q) => F.starts(q.state), (q, l, r) => ({ result: r ? F.plan(q.state, l, r) : { error: 'no answer' } }));
  },
  half(m) {
    importScripts('cube-half-core.js'); const A = RBHALF.create(m.shape, m.n);
    return { first: (q) => ({ result: A.solve(q.state) }), more: (ms) => { const r = ms ? A.more() : false; return r && { result: r }; } };
  },
};
onmessage = function (ev) {
  const m = ev.data, me = ++job, t0 = performance.now(), send = (x) => postMessage(Object.assign({ key: m.key, id: m.id, ms: Math.round(performance.now() - t0) }, x));
  try {
    if (!m.key) { if (m.cmd === 'init') send({ cmd: 'init', ms: RBC3.init(m) }); else send(Object.assign({ cmd: 'solve', moves: null }, RBC3.best(m.list || [{ s: m.s, g: 0 }], m.opts))); return; }
    if (m.cmd === 'init') { cur = Object.assign(PUZZLE[m.engine](m), { key: m.key }); send({ cmd: 'ready' }); return; }
    if (m.cmd !== 'solve' || !cur || cur.key !== m.key) return;
    const a = cur.first(m), end = performance.now() + AHEAD; send(Object.assign({ cmd: 'solved' }, a));
    if (m.ahead && (a.moves || a.result && a.result.plan)) setTimeout(function on() {
      if (me !== job) return; const b = cur.more(STEP); if (b) send(Object.assign({ cmd: 'solved', better: true }, b));
      if (b !== false && performance.now() < end) setTimeout(on, 0); else cur.more(0);
    }, 30);
  } catch (e) { send({ cmd: m.key ? 'error' : m.cmd, error: String(e && e.message || e) }); }
};
