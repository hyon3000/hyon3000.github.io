// Web Worker of the 5x5x5 solver (solver5-core.js); speaks the language of phase-worker.js, page side: phase-page.js (table OWN).
// {cmd:'init', key} -> {cmd:'ready', key, ms, bytes, wasm}   {cmd:'solve', id, key, col:[150 colours], ahead} -> {cmd:'solved', id, key, moves:[[band, +-1], ...], ms, info, better?}   anything wrong -> {cmd:'error', key, error}
// ahead = the player only looks at the puzzle, nobody waits: after the answer it goes on for some seconds and sends a shorter plan as a second message with better: true
// from the pages that read a cube from pieces (heli-solve-box.js): {cmd:'init', key} without `engine` -> {cmd:'init', ms ...};  {cmd:'solvefl', id, fl:[150 colours in the net order U R F D L B]} -> {cmd:'solvefl', id, plan, ms | error}
importScripts('cube3-core.js', 'solver5-kern.js', 'solver5-core.js');
var S5 = null, job = 0, born = 0;
function idle() { if (S5.more()) setTimeout(idle, 0); }          // (deeper tables while nobody asks)
self.onmessage = function (ev) {
  var m = ev.data, me = ++job, fl = m.cmd === 'solvefl';
  try {
    if (!S5) { S5 = RB5.create(); born = performance.now(); setTimeout(idle, 0); } if (m.cmd === 'init') { self.postMessage({ cmd: m.engine ? 'ready' : 'init', key: m.key, ms: S5.ms, bytes: S5.e.memory.buffer.byteLength, wasm: S5.wasm }); return; }
    var col = m.col; if (fl) { col = new Uint8Array(150); for (var q = 0; q < 150; q++) col[RB5.net[q]] = m.fl[q]; }
    // a question that has waited for the tables, right after the page was opened, gets less time (about half a turn longer); penrose: two short searches from different sides are better than a long one (one turn shorter)
    var pen = /penrose/.test(m.key || ''), late = performance.now() - born < 150, o = { ms: late ? 700 : pen ? 550 : 1100, fixed: pen, twin: pen }, r = S5.solve(col, o); if (pen && !late && r.turns > 6) { o.view = 18; var r2 = S5.solve(col, o); if (r2.plan && r2.turns < r.turns) r = r2; } if (r.error) { self.postMessage({ cmd: fl ? m.cmd : 'error', id: m.id, key: m.key, error: r.error }); return; }
    if (fl) { self.postMessage({ cmd: m.cmd, id: m.id, plan: r.plan, ms: r.ms }); return; }
    self.postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: r.plan, ms: r.ms, info: r.info });
    // looking ahead: the same search for the cube seen from other sides, 5 seconds in all; in between a new question goes first
    var best = r.turns, left = pen ? [7, 14, 21, 4, 11, 1, 8, 15, 22, 5] : [7, 14, 21, 4, 11], next = function () {
      if (me !== job || !left.length) return; o.view = left.shift(); o.ms = pen ? 500 : 1000; var b = S5.solve(col, o); if (b.plan && b.turns < best) { best = b.turns; self.postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: b.plan, ms: b.ms, info: b.info, better: true }); } setTimeout(next, 0);
    }; if (m.ahead && best > 6) setTimeout(next, 30);
  } catch (e) { self.postMessage({ cmd: fl ? m.cmd : 'error', id: m.id, key: m.key, error: String(e && e.message || e) }); }
};
