// Web Worker of the solver for cubes with 6 to 8 layers (solver6-core.js); speaks the language of phase-worker.js, page side: phase-page.js (table OWN).
// {cmd:'init', key} -> {cmd:'ready', key, ms, bytes, wasm}   {cmd:'solve', id, key, col:[6 n n colours], ahead} -> {cmd:'solved', id, key, moves:[[band, +-1], ...], ms, info, better?}   anything wrong -> {cmd:'error', key, error}
// ahead = the player only looks at the puzzle, nobody waits: after the answer it goes on for some seconds and sends a shorter plan as a second message with better: true
// from the pages that read a cube from pieces (heli-solve-box.js): {cmd:'init', key} without `engine` -> {cmd:'init', ms ...};  {cmd:'solvefl', id, fl:[6 n n colours in the net order U R F D L B]} -> {cmd:'solvefl', id, plan, ms | error} (error 'no cube': these colours are none; anything else: given up)
importScripts('cube3-core.js', 'solver6-kern.js', 'solver6-core.js');
var S6 = null, KEY = null, job = 0;
function ready(key) {          // cube6, x:cube:8, x:cubepenrose:6 ...
  if (S6 && KEY === key) return; var n = +/(\d+)$/.exec(key)[1]; RB6.files(n).forEach(function (w) { if (!(self.RB6W || {})[w]) importScripts('solver6-w' + w + '.js'); }); RBC3.init({ slices: false }); S6 = RB6.create(n); KEY = key;
}
self.onmessage = function (ev) {
  var m = ev.data, me = ++job, fl = m.cmd === 'solvefl';
  try {
    ready(m.key); if (m.cmd === 'init') { self.postMessage({ cmd: m.engine ? 'ready' : 'init', key: m.key, ms: S6.ms, bytes: S6.e.memory.buffer.byteLength, wasm: S6.wasm }); return; }
    var col = m.col; if (fl) { var net = RB6.net(S6.n); col = new Uint8Array(net.length); for (var q = 0; q < net.length; q++) col[net[q]] = m.fl[q]; }
    var o = { fixed: /penrose/.test(m.key || ''), sure: fl && S6.n < 8 }, r = S6.solve(col, o); if (r.error) { self.postMessage({ cmd: fl ? m.cmd : 'error', id: m.id, key: m.key, error: r.error }); return; }
    if (fl) { self.postMessage({ cmd: m.cmd, id: m.id, plan: r.plan, ms: r.ms }); return; }
    self.postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: r.plan, ms: r.ms, info: r.info });
    if (m.ahead && r.turns > 20) setTimeout(function () {          // (a message that has come in the meantime goes first)
      if (me !== job) return; var b = S6.solve(col, { wide: 3, fixed: o.fixed }); if (b.plan && b.turns < r.turns) self.postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: b.plan, ms: b.ms, info: b.info, better: true });
    }, 30);
  } catch (e) { self.postMessage({ cmd: fl ? m.cmd : 'error', id: m.id, key: m.key, error: String(e && e.message || e) }); }
};
