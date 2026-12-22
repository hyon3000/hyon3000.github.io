/* Doodle - worker pool for the auto-solver. The planner's decisions stay in the page (planner.js, same order, same tie-breaking); only its
   rollouts (independent physics runs, pure functions of level + snapshot + events) are computed here ahead of time.
   This one file is both the page side (DP.makePool) and the worker. Anything that goes wrong -> the planner just simulates in the page. */
(function () {
'use strict';
if (typeof window === 'undefined') {                      // ---- worker
  self.window = self;
  importScripts('vendor/planck/planck.min.js', 'core.js', 'planner.js');
  var lv = null, key = '';
  self.onmessage = function (e) {
    var m = e.data;
    try {
      if (key !== m.seed + ':' + m.level) { lv = self.DP.genLevel(m.seed, m.level); key = m.seed + ':' + m.level; }
      if (lv.checksum !== m.checksum) throw new Error('level mismatch');
      self.postMessage({ id: m.id, result: self.DP.rolloutSync(lv, m.snap, m.events, m.maxSteps) });
    } catch (err) { self.postMessage({ error: String(err) }); }
  };
  self.postMessage({ ready: true });
  return;
}
var SRC = document.currentScript && document.currentScript.src, JOB_LIMIT = 60000;     // ms of waiting for one result; a rollout takes a few seconds at worst, so this only catches a hung worker
window.DP.makePool = function () {
  var n = Math.min(8, (navigator.hardwareConcurrency || 1) - 1);
  if (!window.Worker || !SRC || !(n >= 2)) return null;
  var workers = [], dead = false, level = null, cache = new Map(), snapIds = new WeakMap(), nextSnap = 1, nextId = 1, wanted = null, spec = [], specAt = 0;

  var why = '';
  function fail(reason) { why = why || String(reason); dead = true; workers.forEach(function (w) { w.w.terminate(); }); workers = []; cache.clear(); spec = []; wanted = null; }
  function spawn() {
    var w = { w: new Worker(new URL('planpool.js', SRC).href), ready: false, job: null };
    w.w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); fail('worker error: ' + (e && e.message)); };
    w.w.onmessage = function (e) {
      var m = e.data;
      if (m.error) { fail(m.error); return; }
      if (m.ready) w.ready = true;
      else if (w.job && m.id === w.job.id) { w.job.done = true; w.job.result = m.result; w.job.args = null; w.job = null; }
      pump();
    };
    workers.push(w);
  }
  function jobFor(S, events, maxSteps) {
    var sid = snapIds.get(S); if (!sid) snapIds.set(S, sid = nextSnap++);
    var k = sid + '|' + maxSteps + '|' + JSON.stringify(events), j = cache.get(k);
    if (!j) cache.set(k, j = { id: nextId++, args: { snap: S, events: events, maxSteps: maxSteps }, sent: 0, done: false, result: null });
    return j;
  }
  function nextJob() {                              // what the planner is waiting for first, then the candidates it is expected to ask for, in its order
    if (wanted && !wanted.sent) return wanted;
    while (specAt < spec.length) { var q = spec[specAt++](), j = jobFor(q.S, q.events, q.maxSteps); if (!j.sent) return j; }
    return null;
  }
  function pump() {
    if (dead) return;
    try {
      for (var i = 0; i < workers.length; i++) {
        var w = workers[i]; if (!w.ready || w.job) continue;
        var j = nextJob(); if (!j) return;
        w.w.postMessage({ id: j.id, seed: level.seed, level: level.level, checksum: level.checksum, snap: j.args.snap, events: j.args.events, maxSteps: j.args.maxSteps });
        j.sent = Date.now(); w.job = j;
      }
    } catch (e) { fail(e); }
  }
  var pool = {
    begin: function (seed, levelNo, checksum) {       // a new search on this level
      pool.cancel();
      if (dead) return null;
      level = { seed: seed, level: levelNo, checksum: checksum };
      try { while (workers.length < n) spawn(); } catch (e) { fail(e); return null; }
      return pool;
    },
    cancel: function () {                             // drop the search: queued work is forgotten, busy workers are stopped
      cache.clear(); spec = []; specAt = 0; wanted = null;
      workers = workers.filter(function (w) { if (!w.job) return true; w.w.terminate(); return false; });
    },
    hint: function (thunks) { if (dead) return; spec = thunks; specAt = 0; pump(); },
    want: function (S, events, maxSteps) {            // -> job (poll with waiting()), or null when the caller should simulate itself
      if (dead) return null;
      try {
        var j = jobFor(S, events, maxSteps);
        if (!j.sent) { if (!workers.some(function (w) { return w.ready; })) return null; wanted = j; pump(); }
        return j;
      } catch (e) { fail(e); return null; }
    },
    waiting: function (j) {
      if (j.done || dead) return false;
      if (!j.since) j.since = Date.now();             // timed from the first wait, not from sending: a finished result may still sit in the message queue
      else if (Date.now() - j.since > JOB_LIMIT) { fail('no answer'); return false; }
      return true;
    },
    stats: function () { return { dead: dead, why: why, workers: workers.length, ready: workers.filter(function (w) { return w.ready; }).length, busy: workers.filter(function (w) { return w.job; }).length }; }
  };
  return pool;
};
})();
