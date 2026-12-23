// Web Worker of the axis cube with four layers.  It speaks the language of phase-worker.js for the piece engine, so phase-page.js is its page side (table OWN):
// init { key } -> ready;   solve { id, key, state: { R, T, ang }, ahead, at } -> solved { id, key, result: { plan, sigs, turns }, info, ms } | error { id } (no end found: the next solver takes this game)
// States of the kind that the game makes (half turns, a few other turns at the end) are answered by cube-half-core.js (small tables, made at the start), every other state by axis4-core.js: its tables have 100 MB and take about
// a second, so they are made only when a state needs them and given back as soon as the first solver has an answer again (the next game)
// ahead = the player only looks at the puzzle, nobody waits: after the answer some more rounds are made and every shorter plan is sent as another message with better: true
self.window = self;
importScripts('heli-core.js', 'heli-solve-star-core.js', 'cube3-heli.js', 'cube-half-core.js', 'solver4-kern.js', 'solver4-core.js', 'plan-short.js', 'insert-kern.js', 'insert-core.js', 'axis4-core.js');
const MS = 1800, ROUNDS = 3; let A = null, B = null, job = 0; const now = () => performance.now(), half = () => B || (B = RBHALF.create('cubeaxis', 4)), any = () => A || (A = RBAX.create({ quick: true }));
onmessage = function (ev) {
  const m = ev.data, me = ++job, t = now(), send = (r, better) => postMessage({ cmd: 'solved', id: m.id, key: m.key, result: r, info: { turns: r.turns }, ms: Math.round(now() - t), better: better });
  try {
    if (m.cmd === 'init') { half(); postMessage({ cmd: 'ready', key: m.key, ms: Math.round(now() - t) }); return; } if (m.cmd !== 'solve') return;
    let X = half(), r = X.solve(m.state); if (r.plan) A = null; else { X = any(); r = X.solve(m.state, { ms: Math.max(1000, MS - (m.at ? Date.now() - m.at : 0)) }); } if (r.error) throw new Error(r.error); send(r);          // (at = when it was asked: a question that has waited for tables gets less time)
    let k = m.ahead && r.plan && r.turns > 6 ? ROUNDS : 0; const next = () => { if (me !== job) return; if (X === A && A.rest()) { setTimeout(next, 0); return; } if (!k--) return; try { const b = X.more(1000); if (b) send(b, true); else if (b === false) k = 0; } catch (e) { k = 0; } setTimeout(next, 0); }; setTimeout(next, 0);          // (a message that has come in the meantime is answered first; the further rounds end then)
  } catch (e) { postMessage({ cmd: 'error', id: m.id, key: m.key, error: String(e && e.message || e) }); }
};
