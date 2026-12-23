// Web Worker of the fisher and the windmill cube: short solutions (heli-solve-fi.js; n = 3 with cube3-core.js, n = 2 with the table of puzzles.js, n >= 4 with heli-solve-fi-half.js).  It speaks the language of phase-worker.js for the piece engine, so phase-page.js is its page side:
// init { key, shape, n }  ->  ready;   solve { id, key, state: { R, T, ang } }  ->  solved { id, key, result: { plan, sigs } | { pass: true } (not a state for this solver) | { error } }
self.window = self;
importScripts('heli-core.js', 'heli-solve-star-core.js', 'heli-solve-fi.js');
let M = null, G = null, A = null, TM = null, key = '';
// a state that is no scramble (mixed by hand, n = 4, 5): the solver of puzzles whose pieces are all told apart (anneal-core.js, loaded the first time) on the turn model of sides, towards the nearest turned solved
// state (n >= 6: it needs too long for now, the old solver behind this worker takes such states)
function rescue(ps, ms) {
  if (A === null) { importScripts('anneal-kern.js', 'anneal-core.js'); TM = HFI.turnModel(M, G.need); A = RBAN.engine(TM.model) || false; } if (!A) return null;
  const z = TM.colours(ps); let bi = 0, bs = -1; TM.goals.forEach((g, i) => { let s = 0; for (let x = 0; x < g.length; x++) if (g[x] === z[x]) s++; if (s > bs) { bs = s; bi = i; } });
  const r = A.solve(z, { ms: ms, max: ms * 1.5, goal: TM.goals[bi] }); return r && r.path.map((v) => TM.turns[v]);
}
// the turns of bands -> the plan for the page: engine turns and the signature of the state before each one; a state that comes twice ends a loop, which is cut out
function plan(st, moves) {
  const S = HSTAR.loadState(M.shape, M.n, st), out = [], sigs = [], at = new Map();
  for (const q of moves) {
    const s = HSTAR.poseSig(S); if (at.has(s)) { const k = at.get(s); for (let i = k; i < sigs.length; i++) at.delete(sigs[i]); out.length = sigs.length = k; }
    const m = M.turn(q[0], q[1]); at.set(s, out.length); sigs.push(s); out.push(m); if (!HELI.apply(S, m)) return { error: 'refused' };
  }
  return HELI.isSolved(S) ? { plan: out, sigs: sigs } : { error: 'not solved' };
}
onmessage = function (ev) {
  const m = ev.data, t0 = performance.now(), send = (x) => postMessage(Object.assign({ key: m.key, id: m.id, ms: Math.round(performance.now() - t0) }, x));
  try {
    if (m.cmd === 'init') { M = HFI.mech(m.shape, m.n); key = m.key; if (m.n === 2) { importScripts('engine.js', 'puzzles.js'); HFI.cube2(); } else if (m.n > 3) { importScripts('heli-solve-fi-half.js'); G = HFIH.prep(M); } else { importScripts('cube3-core.js'); RBC3.init({ slices: true, centres: true }); } send({ cmd: 'ready' }); return; }
    if (m.cmd !== 'solve' || m.key !== key) return;
    const ps = M.poses(m.state.R), r = ps && (G ? HFIH.solve(G, ps) || (M.n <= 5 ? rescue(ps, 1000) : null) : M.n === 2 ? HFI.solve2(M, ps) : HFI.solve3(M, ps, 800)); send({ cmd: 'solved', result: r ? plan(m.state, r) : G ? { pass: true } : { error: 'no answer' }, info: G && r && HFIH.solve.info });
  } catch (e) { send({ cmd: 'error', error: String(e && e.message || e) }); }
};
