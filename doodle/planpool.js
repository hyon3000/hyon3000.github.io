/* Doodle - worker pool for the auto-solver. The planner's decisions stay in the page (planner.js, same order, same tie-breaking); only its
   jobs (DP.jobs: independent physics runs, pure functions of level + snapshot + arguments) are computed here ahead of time.
   This one file is both the page side (DP.makePool) and the worker. Anything that goes wrong -> the planner just simulates in the page. */
(function () {
'use strict';
if (typeof window === 'undefined') {                      // ---- worker
  self.window = self;
  var lv = null;
  self.onmessage = function (e) {
    var m = e.data, DP = self.DP;
    try {
      if (m.files) { m.files.forEach(function (f) { try { importScripts(f); } catch (err) {} }); if (!self.DP.jobs) throw new Error('no planner'); self.postMessage({ ready: true }); return; }      // a file the page did without is no problem here either
      if (!lv || lv.checksum !== m.lv.checksum) lv = DP.genLevel(m.lv.seed, m.lv.level, m.lv.made || undefined);      // made: a map made to order (tests)
      if (lv.checksum !== m.lv.checksum) throw new Error('level mismatch');
      var before = DP.planCtl.steps, r = DP.runSync(DP.jobs[m.name](lv, m.snap, m.args)); if (r) r.simSteps = DP.planCtl.steps - before;
      self.postMessage({ id: m.id, result: r });
    } catch (err) { self.postMessage({ error: String(err) }); }
  };
  return;
}
var SRC = document.currentScript && document.currentScript.src, FILES = [].map.call(document.scripts, function (s) { return s.src; }).filter(function (s) { return s && s !== SRC; }),      // the scripts before this one: a worker loads the same
   LONG_JOB = 500, JOB_LIMIT = 60000;     // JOB_LIMIT: ms of waiting for one result; a job takes a few seconds at worst, so this only catches a hung worker
window.DP.makePool = function () {
  var n = Math.min(8, (navigator.hardwareConcurrency || 1) - 1);
  if (!window.Worker || !SRC || !(n >= 2)) return null;
  var workers = [], dead = false, level = null, cache = new Map(), snapIds = new WeakMap(), nextSnap = 1, nextId = 1, wanted = null, spec = [], specAt = 0, why = '';
  function fail(reason) { why = why || String(reason); dead = true; workers.forEach(function (w) { w.w.terminate(); }); workers = []; cache.clear(); spec = []; wanted = null; }
  function spawn() {
    var w = { w: new Worker(SRC), ready: false, job: null };
    w.w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); fail('worker error: ' + (e && e.message)); };
    w.w.onmessage = function (e) {
      var m = e.data;
      if (m.error) { fail(m.error); return; }
      if (m.ready) w.ready = true;
      else if (w.job && m.id === w.job.id) { w.job.done = true; w.job.result = m.result; w.job.msg = null; w.job = null; }
      pump(); if (pool.onresult) pool.onresult();
    };
    w.w.postMessage({ files: FILES }); workers.push(w);
  }
  function fill() { try { while (!dead && workers.length < n) spawn(); } catch (e) { fail(e); } }
  function jobFor(S, name, args) {
    var sid = snapIds.get(S); if (!sid) snapIds.set(S, sid = nextSnap++);
    var k = sid + '|' + name + '|' + JSON.stringify(args), j = cache.get(k);
    if (!j) cache.set(k, j = { id: nextId++, msg: { snap: S, name: name, args: args }, sent: 0, done: false, result: null });
    return j;
  }
  function nextJob() {                              // what the planner is waiting for first, then the candidates it is expected to ask for, in its order
    if (wanted && !wanted.sent) return wanted;
    while (specAt < spec.length) { var q = spec[specAt++](), j = jobFor(q.S, q.name, q.args); if (!j.sent) return j; }
    return null;
  }
  function pump() {
    if (dead) return;
    try {
      for (var i = 0; i < workers.length; i++) {
        var w = workers[i]; if (!w.ready || w.job) continue;
        var j = nextJob(); if (!j) return;
        w.w.postMessage(Object.assign({ id: j.id, lv: level }, j.msg));
        j.sent = Date.now(); w.job = j;
      }
    } catch (e) { fail(e); }
  }
  var pool = {
    onresult: null,                                   // called after every message from a worker: the page looks at the result at once, not only at the next frame
    begin: function (lv) {                            // a new search on this level
      pool.cancel();
      if (dead) return null;
      level = { seed: lv.seed, level: lv.level, kind: lv.kind, made: lv.made, checksum: lv.checksum };
      fill(); return dead ? null : pool;
    },
    cancel: function () {                             // drop the search: queued work is forgotten. A busy worker finishes its job for nothing (mostly some 50 ms; a new worker takes ten times as long to start), only one that is at it for long is replaced
      var had = workers.length; cache.clear(); spec = []; specAt = 0; wanted = null;
      workers = workers.filter(function (w) { if (!w.job || Date.now() - w.job.sent < LONG_JOB) return true; w.w.terminate(); return false; }); if (had) fill();
    },
    hint: function (thunks) { if (dead) return; spec = thunks; specAt = 0; pump(); },      // each thunk -> { S, name, args }
    want: function (S, name, args) {                  // -> job (poll with waiting()), or null when the caller should simulate itself
      if (dead) return null;
      try {
        var j = jobFor(S, name, args);
        if (!j.sent) { if (!workers.some(function (w) { return w.ready; })) return null; wanted = j; pump(); }
        return j;
      } catch (e) { fail(e); return null; }
    },
    waiting: function (j) {
      if (j.done || dead) return false;
      if (!j.sent && wanted !== j) { wanted = j; j.since = 0; pump(); }                   // another search had its turn in between
      if (!j.since) j.since = Date.now();             // timed from the first wait, not from sending: a finished result may still sit in the message queue
      else if (Date.now() - j.since > JOB_LIMIT) { fail('no answer'); return false; }
      return true;
    },
    stats: function () { return { dead: dead, why: why, workers: workers.length, ready: workers.filter(function (w) { return w.ready; }).length, busy: workers.filter(function (w) { return w.job; }).length }; }
  };
  return pool;
};
})();
