// Web Worker of the 4x4x4 solver (solver4-core.js).  Page side: phase-page.js (table OWN), whose language it speaks:
//   { cmd: 'init', key, engine } -> { cmd: 'ready', key, ms, bytes, wasm };   { cmd: 'solve', id, key, col: [96 colours], ahead } -> { cmd: 'solved', id, key, moves: [[band, +-1], ...], info: { turns }, ms }
//   ahead = the player only looks at the puzzle, nobody waits: after the answer it goes on for some seconds and sends a shorter plan, if there is one, as a second message with better: true
// and for the mirror cubes, which are read from their pieces (heli-solve-box.js): { cmd: 'init' } -> { cmd: 'init' };   { cmd: 'solvefl', id, fl: [96 colours in the net order U R F D L B] } -> { cmd: 'solvefl', id, plan | error }
importScripts('solver4-kern.js', 'solver4-core.js');
const MS = 1100, MORE = 3000; let S = null, job = 0; const later = () => { if (S.rest()) setTimeout(later, 0); };          // (the parts of the tables that can wait: a question that has come in the meantime goes first)
onmessage = function (ev) {
  const m = ev.data, me = ++job;
  try {
    if (!S) { S = RB4.create({ quick: true }); setTimeout(later, 30); }
    if (m.cmd === 'init') { postMessage({ cmd: m.engine ? 'ready' : 'init', key: m.key, ms: Math.round(S.ms), bytes: S.e.memory.buffer.byteLength, wasm: S.wasm }); return; }
    if (m.cmd === 'solvefl') { const col = new Uint8Array(96); RB4.net.forEach((s, q) => { col[s] = m.fl[q]; }); const r = S.solve(col, { ms: MS }); postMessage({ cmd: m.cmd, id: m.id, plan: r.plan, error: r.error }); return; }
    if (m.cmd !== 'solve') return;
    const send = (r, better) => postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: r.plan, info: { turns: r.turns }, ms: Math.round(r.ms), better: better });
    const r = S.solve(m.col, { ms: MS, fixed: m.key === 'x:cubepenrose:4' }); if (r.error) throw new Error(r.error); send(r);          // (the pairs of faces of the penrose cube: it must stand upright in the end)
    if (m.ahead && r.turns > 8) { const go = S.longer(MORE), next = () => { if (me !== job) return; const b = go(); if (b === undefined) setTimeout(next, 0); else if (b) send(b, true); }; setTimeout(next, 0); }          // (a message that has come in the meantime goes first)
  } catch (e) { postMessage({ cmd: m.cmd === 'solvefl' ? m.cmd : 'error', id: m.id, key: m.key, error: String(e && e.message || e) }); }
};
