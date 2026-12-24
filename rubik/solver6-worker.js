// Web Worker of the solver for cubes with 6 and more layers (solver6-core.js); speaks the language of phase-worker.js, page side: phase-page.js (table OWN).
// {cmd:'init', key} -> {cmd:'ready', key, ms, bytes, wasm}   {cmd:'solve', id, key, col:[6 n n colours], ahead} -> {cmd:'solved', id, key, moves:[[band, +-1], ...], ms, info, better?}   anything wrong -> {cmd:'error', key, error}
// ahead = the player only looks at the puzzle, nobody waits: after the answer it goes on for some seconds and sends a shorter plan as a second message with better: true (up to 8 layers)
// 9 and more layers: the page itself asks for more, {cmd:'solve', ..., rest: a number, wide: times the usual widths}, the answer has the same rest (onward() in phase-page.js);  a new question ends the search that is running (inParts);  {cmd:'busy', key} every 5 s while a search runs: slow, but alive
// from the pages that read a cube from pieces (heli-solve-box.js): {cmd:'init', key} without `engine` -> {cmd:'init', ms ...};  {cmd:'solvefl', id, fl:[6 n n colours in the net order U R F D L B]} -> {cmd:'solvefl', id, plan, ms | error} (error 'no cube': these colours are none; anything else: given up)
importScripts('cube3-core.js', 'solver6-kern.js', 'solver6-core.js');
var S6 = null, KEY = null, job = 0, beat = 0;
RB6.tick = function () { var t = Date.now(); if (KEY && S6.n > 8 && t - beat > 5000) { beat = t; self.postMessage({ cmd: 'busy', key: KEY }); } };          // (a slow computer is still working: the page goes on waiting)
function ready(key) {          // cube6, x:cube:8, x:cubepenrose:6 ...
  if (S6 && KEY === key) return; var n = +/(\d+)$/.exec(key)[1]; if (!RB6.fits(n)) throw new Error('too many layers'); RB6.files(n).forEach(function (w) { if (!(self.RB6W || {})[w]) importScripts('solver6-w' + w + '.js'); }); RBC3.init({ slices: false }); S6 = RB6.create(n); KEY = key;
}
// the search stops after each of its parts (a fifth to one second), so that the messages are read: a newer question ends it
function inParts(g, me, done) { setTimeout(function () { if (me !== job) return; var r; try { r = g.next(); } catch (e) { r = { done: true, value: { error: String(e && e.message || e) } }; } if (r.done) done(r.value); else inParts(g, me, done); }, 0); }
self.onmessage = function (ev) {
  var m = ev.data, me = ++job, fl = m.cmd === 'solvefl'; beat = Date.now();
  try {
    ready(m.key); if (m.cmd === 'init') { self.postMessage({ cmd: m.engine ? 'ready' : 'init', key: m.key, ms: S6.ms, bytes: S6.e.memory.buffer.byteLength, wasm: S6.wasm }); return; }
    var col = m.col; if (fl) { var net = RB6.net(S6.n); col = new Uint8Array(net.length); for (var q = 0; q < net.length; q++) col[net[q]] = m.fl[q]; }
    var o = { fixed: /penrose/.test(m.key || ''), sure: fl && S6.n < 8 }; if (m.rest) { o.wide = m.wide; o.ms3 = 100; }
    var done = function (r) {
      if (r.error) { self.postMessage({ cmd: fl ? m.cmd : 'error', id: m.id, key: m.key, error: r.error, rest: m.rest }); return; }
      if (fl) { self.postMessage({ cmd: m.cmd, id: m.id, plan: r.plan, ms: r.ms }); return; }
      self.postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: r.plan, ms: r.ms, info: r.info, rest: m.rest });
      if (m.ahead && r.turns > 20 && S6.n < 9) setTimeout(function () {          // (a message that has come in the meantime goes first)
        if (me !== job) return; var b = S6.solve(col, { wide: 3, fixed: o.fixed }); if (b.plan && b.turns < r.turns) self.postMessage({ cmd: 'solved', id: m.id, key: m.key, moves: b.plan, ms: b.ms, info: b.info, better: true });
      }, 30);
    };
    if (S6.n > 8 && !fl) inParts(S6.parts(col, o), me, done); else done(S6.solve(col, o));
  } catch (e) { self.postMessage({ cmd: fl ? m.cmd : 'error', id: m.id, key: m.key, error: String(e && e.message || e), rest: m.rest }); }
};
