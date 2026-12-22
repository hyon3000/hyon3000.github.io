// Box Push: the solver and the level generator off the main thread (Blob workers built from core.js, so file:// works too).
// Whenever a worker cannot be used the same core functions run here instead; the results are the same.
(function (root) {
  'use strict';
  var B = root.BoxPush, url = null, broken = false, solveW = null, solveJob = null, pool = [], levelTimer = 0, levelNo = 0, seq = 0;

  function workerMain() {
    var B = self.BoxPush;
    self.onmessage = function (e) {
      var m = e.data;
      if (m.type === 'init') { if (m.b64) B.initWasm(m.b64); }
      else if (m.type === 'solve') self.postMessage({ id: m.id, sol: B.solve(m.L, m.boxes, m.player, m.limit) });
      else if (m.type === 'candidate') self.postMessage({ id: m.id, a: m.a, L: B.candidate(m.lv, m.variant, m.is3d, m.a) });
    };
  }
  function usable() { return !broken && typeof Worker === 'function'; }
  function spawn() {
    if (!url) url = URL.createObjectURL(new Blob([B.source + '\n(' + workerMain + ')();'], { type: 'text/javascript' }));
    var w = new Worker(url);
    w.postMessage({ type: 'init', b64: root.BOXPUSH_WASM_B64 });
    return w;
  }

  /* ---------- solve: one at a time, cb(solution or null) always asynchronous ---------- */
  function cancelSolve() {
    if (!solveJob) return;
    clearTimeout(solveJob.timer); solveJob = null;
    if (solveW) { solveW.terminate(); solveW = null; }          // a running search can only be stopped this way
  }
  function solve(L, boxes, player, limit, cb) {
    cancelSolve();
    var job = solveJob = { id: ++seq, timer: 0 };
    function done(sol) { if (solveJob !== job) return; clearTimeout(job.timer); solveJob = null; cb(sol); }
    function here() { job.timer = setTimeout(function () { done(B.solve(L, boxes, player, limit)); }, 30); }     // (30 ms: let "Solving..." paint)
    function giveUp() { if (solveJob !== job) return; broken = true; clearTimeout(job.timer); if (solveW) { solveW.terminate(); solveW = null; } here(); }
    if (!usable()) return here();
    try {
      if (!solveW) solveW = spawn();
      solveW.onmessage = function (e) { if (e.data.id === job.id) done(e.data.sol); };
      solveW.onerror = function (e) { e.preventDefault(); giveUp(); };
      solveW.postMessage({ type: 'solve', id: job.id, L: L, boxes: boxes, player: player, limit: limit });
      job.timer = setTimeout(giveUp, limit + 5000);
    } catch (e) { giveUp(); }
  }

  /* ---------- level: the candidates are spread over workers but judged in order, so the result is that of B.level ---------- */
  function dropPool() { clearTimeout(levelTimer); pool.forEach(function (w) { w.terminate(); }); pool = []; }
  function level(lv, variant, is3d, cb) {
    var mine = ++levelNo, pick = B.picker(lv, variant, is3d), a = 0, t0 = Date.now(), results = [], next;
    dropPool();
    function finish() { dropPool(); cb(pick.level()); }
    function here() {                                                        // the rest on this thread
      while (a < B.TRIES) if (pick.add(B.candidate(lv, variant, is3d, a++))) break;
      finish();
    }
    // the first 40 ms run here: easy levels are ready at once, without starting any worker
    while (a < B.TRIES && Date.now() - t0 < 40) if (pick.add(B.candidate(lv, variant, is3d, a++))) return finish();
    if (a >= B.TRIES || !usable()) return here();
    var first = a;                                                           // candidates below this have been judged
    next = a;
    function giveUp() { if (mine !== levelNo) return; broken = true; dropPool(); a = first; here(); }
    function watch() { clearTimeout(levelTimer); levelTimer = setTimeout(giveUp, 15000); }
    function hand(w) { if (next < B.TRIES) w.postMessage({ type: 'candidate', id: mine, lv: lv, variant: variant, is3d: is3d, a: next++ }); }
    function receive(e) {
      var m = e.data; if (mine !== levelNo || m.id !== mine) return;
      results[m.a] = m.L; watch();
      while (results[first] !== undefined) if (pick.add(results[first++])) return finish();
      if (first >= B.TRIES) return finish();
      hand(e.target);
    }
    try {
      var n = Math.max(1, Math.min(8, (root.navigator.hardwareConcurrency || 4) - 1));
      while (pool.length < n) { var w = spawn(); pool.push(w); w.onmessage = receive; w.onerror = function (e) { e.preventDefault(); giveUp(); }; hand(w); }
      watch();
    } catch (e) { giveUp(); }
  }

  root.BoxPushEngine = { solve: solve, cancelSolve: cancelSolve, level: level };
})(window);
