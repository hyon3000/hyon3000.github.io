/* Doodle - auto-solver planner (Help > Cheat > Solve Automatically / Give a Hint).
   It tries out drawings and presses in COPIES of the physics world (DP.Sim restored from a snapshot, same planck.js code, no rendering) and returns a plan:
   what to draw, pin, erase, cut and press, and at which step. The page then does exactly that, like a player.
   First the cheap ideas for the whole course (a plank over a pit, a ramp up a wall ...). When they do not reach every star, one star at a time from wherever the ball is:
   ride.js (a track to the star and presses on the ball), then pipe.js (lines on both sides of the way and presses that drive the ball through, platforms to ride on, lanes through crates).
   The search is a generator, so that the page can run it in slices and never freezes.

   Plan events: { t: steps after the snapshot, type: 'stroke' (raw) | 'pin' (x, y) | 'cut' | 'press' | 'erase' (id of the stroke) | 'unpin' (x, y) | 'unrope' (i: which rope) |
   'swipe' (p, q: a short drag of the eraser that cuts a drawn rope; never over a drawing or a pin, which it would take along) }.
   Events of one step happen in list order, before that step is simulated. Before the start (world not running) everything at t = 0 is drawn first, then the run starts. */
(function () {
'use strict';
var DP = window.DP, ctl = { deadline: Infinity, turn: Infinity, steps: 0, errors: [], limit: Infinity };         // deadline: when the current slice ends; turn: when it is the turn of another way of searching; steps: simulated steps so far, by their price (a budget that does not depend on the machine); errors: what went wrong in a job; limit: at how many steps the job that runs now is given up
function now() { return (window.performance || Date).now(); }
function late() { return now() > Math.min(ctl.deadline, ctl.turn); }

function line(x0, y0, x1, y1) {
  var n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 5)), pts = [];
  for (var i = 0; i <= n; i++) pts.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
  return pts;
}
function poly(c) { var pts = [c[0].slice()]; for (var i = 1; i < c.length; i++) pts = pts.concat(line(c[i - 1][0], c[i - 1][1], c[i][0], c[i][1]).slice(1)); return pts; }
function box(cx, by, s) { var h = s / 2; return poly([[cx - h, by - s], [cx + h, by - s], [cx + h, by], [cx - h, by], [cx - h, by - s]]); }      // closed square standing on y = by
function dur(raw) { return Math.max(30, Math.min(80, Math.round(DP.pathLen(raw) / 5))); }

/* ---- jobs: independent physics runs, pure functions of (level, snapshot, arguments). The page computes them in workers when it can (planpool.js). ---- */
var jobs = {};
function tick(sim) { sim.step(); ctl.steps += price(sim); if (ctl.steps > ctl.limit) throw new Error('too dear'); }
/* what the last step cost, in steps of a world without drawings. What makes a step dear are the extra looks of the physics engine at things that would pass through each other within the step (a loose plank
   that rocks on the ground, a line that is pressed against it): after each of them every contact is worked out again. The engine counts them per contact.
   A drawn rope costs a third of a step per link. */
function price(sim) {
  var rope = sim.ropes.length ? sim.ropeSegCount() / 3 : 0; if (!sim.strokes.length) return 1 + rope;
  var extra = 0, n = 0;
  for (var c = sim.world.getContactList(); c; c = c.getNext()) { n++; extra += c.m_toiCount || 0; }
  return 1 + rope + extra * n / 8;
}
/* rollout: { events, maxSteps, until, dear }: dear: price at which to give up; run the events until every star is taken (until 'star': the next one) or nothing happens any more. -> { ok, why, steps, got, bx, by, stars: [step at which each star was taken] } */
jobs.rollout = function* (lv, snap, a) {
  var sim = new DP.Sim(lv, snap), ei = 0, still = 0, s, events = a.events, max = a.maxSteps || 1800, bx = sim.bx, by = sim.by, moved = 0, next = sim.next, stars = [], c0 = ctl.steps;
  function end(why) { return { ok: sim.won || why === 'star', why: why, steps: s, simSteps: ctl.steps - c0, got: sim.next, bx: sim.bx, by: sim.by, stars: stars }; }
  for (s = 0; s < max;) {
    while (ei < events.length && events[ei].t <= s) sim.apply(events[ei++]);
    tick(sim); s++;
    if (sim.next > next) { next = sim.next; stars.push(s); }
    if (sim.won) return end('won'); if (stars.length && a.until === 'star') return end('star'); if (sim.wrong) return end('wrong'); if (sim.dead()) return end('fall');
    if (Math.abs(sim.bx - bx) + Math.abs(sim.by - by) > 6) { bx = sim.bx; by = sim.by; moved = s; }
    if (ei >= events.length && !sim.rope) { if (s - moved > 210) return end('stalled'); var v = sim.ball.getLinearVelocity(); if (Math.abs(v.x) + Math.abs(v.y) < 0.2) { if (++still > 90) return end('stuck'); } else still = 0; }
    if (a.dear && ctl.steps - c0 > a.dear) return end('timeout');
    if ((s & 3) === 0 && now() > ctl.deadline) yield;
  }
  return end('timeout');
};
function* run(pool, lv, snap, name, args) {         // one job: from a worker when there is one, here otherwise
  if (pool) {
    var job = pool.want(snap, name, args);
    if (job) {
      while (pool.waiting(job)) yield;
      if (job.done) { if (now() > ctl.deadline) yield; ctl.steps += job.result && job.result.simSteps || 0; return Object.assign({}, job.result); }        // a copy: callers may add to it
    }
  }
  return yield* jobs[name](lv, snap, args);
}
function hint(pool, list, f) {                      // tell the pool which jobs the loop that follows will ask for, in order; f(x) -> { S, name, args } is only called when a worker is free
  if (pool) pool.hint(list.map(function (x) { return function () { return f(x); }; }));
}
/* ways of searching that take turns: the simple one may go on for long without finding anything while the other one would have an answer at once, and the other way round. The first answer counts.
   list: [{ go: function (over) -> the search, over(): its time is up; turns: ms of its first turn, of its second ...; ms, steps: what it gets altogether }] */
function* inTurn(list) {
  list.forEach(function (q) { q.used = q.price = 0; q.g = q.go(function () { return q.used + now() - q.t0 > q.ms || q.price + ctl.steps - q.s0 > q.steps; }); });
  for (var round = 0; list.length; round++) for (var i = 0; i < list.length; i++) {
    var q = list[i], end, r; q.t0 = now(); q.s0 = ctl.steps; end = list.length > 1 && round < q.turns.length ? q.t0 + q.turns[round] : Infinity;
    for (;;) { ctl.turn = end; r = q.g.next(); ctl.turn = Infinity; if (r.done || now() > end) break; yield; }
    if (r.done && r.value) return r.value; if (r.done) { list.splice(i--, 1); continue; } q.used += now() - q.t0; q.price += ctl.steps - q.s0; if (now() > ctl.deadline) yield;
  }
  return null;
}
function sync(gen) { ctl.deadline = Infinity; var r; do { r = gen.next(); } while (!r.done); return r.value; }

function wide(lv) { return lv.w || DP.W; }
/* ---- simple ideas for the whole course, before the start ---- */
function ideas(f, lv, dir) {                        // drawings that may help with one obstacle; dir: +1 the ball comes from the left, -1 from the right
  var V = [[]], yl = f.y0 != null ? f.y0 : f.y, yr = f.y1 != null ? f.y1 : f.y;
  var gy = function (x) { return lv.gy(Math.max(0, Math.min(wide(lv), x)), Math.min(yl, yr) - 20); };
  if (f.type === 'pit') {
    [[36, 9], [56, 7], [24, 10], [70, 12]].forEach(function (q) { V.push([line(f.x0 - q[0], yl - q[1], f.x1 + q[0], yr - q[1])]); });
    if (f.variant === 'seesaw') { var cx = (f.x0 + f.x1) / 2, w = f.x1 - f.x0; [[4, 44], [4, 64], [4, 84], [3, 64], [3, 90]].forEach(function (q) { V.push([box(cx + dir * w / q[0], yl - 7, q[1])]); }); }
    else V.push(V.shift());                         // an open pit: a plank first, nothing last
  } else if (f.type === 'wall') {
    var xn = dir > 0 ? f.x0 : f.x1, xf = dir > 0 ? f.x1 : f.x0, h = (dir > 0 ? yl : yr) - f.top, hf = (dir > 0 ? yr : yl) - f.top;
    if (h < 8) return V;
    var ends = f.end || f.x0 <= 2 || f.x1 >= wide(lv) - 2;
    [36, 44, 28, 52].forEach(function (a) {
      var run = h / Math.tan(a * Math.PI / 180), xs = xn - dir * (run + 6), up = [[xs, gy(xs) - 5], [xn + dir * 8, f.top - 5]];
      V.push([poly(up)]);
      if (ends || a === 52) return;
      var run2 = Math.min(hf / Math.tan(25 * Math.PI / 180), 60);
      if (hf > 8) V.push([poly(up.concat([[xf - dir * 4, f.top - 5], [xf + dir * run2, gy(xf + dir * run2) - 5]]))]);
      V.push([poly(up.concat([[xf + dir * 6, f.top - 5]]))]);
    });
    V.push(V.shift());
  } else if (f.type === 'spikes') {
    var ym = Math.min(yl, yr);
    [[55, 30], [80, 30], [45, 34], [100, 32]].forEach(function (q) { var a = gy(f.x0 - q[0]) - 4, b = gy(f.x1 + q[0]) - 4, y = ym - q[1]; if (Math.min(a, b) > y - 12) V.push([poly([[f.x0 - q[0], a], [f.x0 - 6, y], [f.x1 + 6, y], [f.x1 + q[0], b]])]); });      // at the bottom of a valley it would only get stuck
    V.push(V.shift());
  }
  return V;
}
/* hill climbing over one idea per obstacle and the time of the rope cut. first: drawings that are there anyway (weights on buttons).
   Few and short runs only: when these ideas work, they do so within the first five (the first one, when there are several stars), and every loose plank lying on the ground makes a run slower
   (work counts the steps by their price: a limit that does not depend on the machine).
   -> a plan for the whole course, or for the first stars of it, or null */
function* simple(lv, snap, opts, over, first) {
  var feats = lv.features, dir = lv.stars[lv.order[snap.next]].x >= snap.ball.x ? 1 : -1, pool = opts.pool, goal = -1, way = null, part = null, runs = 0, work = 0, budget = over;
  var most = 5; over = function () { return runs >= most || work > 25000 || part || budget(); };
  var vars = feats.map(function (f) { return ideas(f, lv, dir); });
  function clone(c) { return { picks: c.picks.slice(), cut: c.cut }; }
  function events(c) {
    var ev = first.slice(); c.picks.forEach(function (vi, fi) { vars[fi][vi].forEach(function (r) { ev.push({ t: 0, type: 'stroke', raw: r }); }); });
    if (c.cut != null) ev.push({ t: c.cut, type: 'cut' });
    return ev;
  }
  function job(c) { var e = events(c); return { S: snap, name: 'rollout', args: { events: e, maxSteps: Math.min(1800, Math.round(3000 / (1 + e.length))), dear: 25000 } }; }
  function score(r) {                               // stars, then how short the way to the next one has become
    if (r.ok) return 1e9;
    if (r.got !== goal) { goal = r.got; var st = lv.stars[lv.order[goal]]; way = DP.free(doorless(lv), { next: goal, soft: ['props', 'movers', 'rotors'] }).field([st.x, st.y]); }
    var w = way.to(r.bx, Math.min(r.by, (lv.h || DP.H) - 20)); return r.got * 5000 - (isFinite(w) ? w : 3000) - (r.why === 'fall' ? 150 : 0);
  }
  function* ev(c) {
    var args = job(c).args, r = yield* run(pool, lv, snap, 'rollout', args), n = r.stars.length; runs++; work += r.simSteps; r.score = score(r);
    if (n && !r.ok && r.why !== 'timeout' && r.steps - r.stars[n - 1] < 40) n--;       // lost right after its last star: that one does not count
    if (n && (!part || n > part.n)) part = { n: n, c: c, steps: r.stars[n - 1] };
    return r;
  }
  function* best(list, floor) {                     // the first that wins, else the best one above floor
    var b = null; hint(pool, list, job);
    for (var i = 0; i < list.length && !over(); i++) { var r = yield* ev(list[i]); if (r.ok) return { c: list[i], r: r }; if (r.score > floor && (!b || r.score > b.r.score)) b = { c: list[i], r: r }; }
    return b;
  }
  function cuts(c) { var a = []; for (var t = 0; t <= 144; t += 24) if (t !== c.cut) { var q = clone(c); q.cut = t; a.push(q); } return a; }
  function done(c, steps, got) { return { ok: true, kind: 'simple', events: events(c).filter(function (e) { return e.t < steps; }), result: { ok: true, steps: steps, got: got } }; }
  function none(k) { return vars[k].reduce(function (a, v, i) { return v.length ? a : i; }, 0); }        // the idea "draw nothing"
  var bare = { picks: feats.map(function (f, k) { return none(k); }), cut: snap.rope ? 0 : null }, cur = { c: bare, r: yield* ev(bare) }, b, c;
  if (!cur.r.ok && !part) { c = { picks: feats.map(function () { return 0; }), cut: bare.cut }; b = { c: c, r: yield* ev(c) }; if (b.r.score > cur.r.score) cur = b; }
  while (!cur.r.ok && !over()) {
    if (cur.c.cut != null) { b = yield* best(cuts(cur.c), cur.r.score + 5); if (b) cur = b; if (cur.r.ok || over()) break; }
    var near = feats.map(function (f, k) { return { k: k, d: Math.max(f.x0 - cur.r.bx, 0, cur.r.bx - f.x1) }; }).sort(function (p, q) { return p.d - q.d; }).slice(0, 3), list = [];
    near.forEach(function (q) { for (var v = 0; v < vars[q.k].length; v++) if (v !== cur.c.picks[q.k]) { var c1 = clone(cur.c); c1.picks[q.k] = v; list.push(c1); } });
    b = yield* best(list, cur.r.score + 5); if (!b) break;
    cur = b;
  }
  if (!cur.r.ok) return part && done(part.c, part.steps, snap.next + part.n);
  for (var k = 0; k < feats.length; k++) if (vars[k][cur.c.picks[k]].length && !budget()) {      // leave out every drawing the ball does not need
    c = clone(cur.c); c.picks[k] = none(k); if (!events(c).length) continue;
    b = yield* ev(c); if (b.ok) cur = { c: c, r: b };
  }
  return done(cur.c, cur.r.steps, cur.r.got);
}

/* ---- doors: a weight on the button of the closed door that shuts off the next star ---- */
function doorless(lv) { return lv.gates && lv.gates.length ? Object.assign({}, lv, { gates: [] }) : lv; }
function keys(lv, snap) {
  if (!lv.gates || !lv.gates.length) return [];
  var sim = new DP.Sim(lv, snap), shut = lv.gates.filter(function (g, i) { return !sim.gates[i].open; }), st = lv.stars[lv.order[snap.next]];
  function way(open) {
    return isFinite(DP.free(Object.assign({}, lv, { gates: shut.filter(function (g) { return open.indexOf(g) < 0; }) }), { next: snap.next, throughPortals: true, soft: ['props', 'movers', 'rotors'] }).field([st.x, st.y], { from: [sim.bx, sim.by] }).to(sim.bx, sim.by));
  }
  if (!shut.length || way([])) return [];
  var one = shut.filter(function (g) { return way([g]); })[0];
  return (one ? [one] : shut).map(function (g) { return { t: 0, type: 'stroke', raw: DP.gateKey(lv, g) }; });
}
function* openDoors(lv, snap, ev) {                 // draw them and wait until the doors are open
  var sim = new DP.Sim(lv, snap), n = function () { return sim.gates.filter(function (g) { return g.open; }).length; }, want = n() + ev.length;
  ev.forEach(function (e) { sim.apply(e); });
  for (var s = 1; s <= 300; s++) { tick(sim); if (sim.dead() || sim.wrong) return null; if (n() >= want) return { ok: true, kind: 'door', events: ev, result: { ok: true, steps: s, got: sim.next } }; if ((s & 3) === 0 && now() > ctl.deadline) yield; }
  return null;
}

/* ---- a tidy board ---- many drawings that lie about make every step of a search expensive, fall on the ball and are in the way.
   all: false: only drawings that nothing holds, and only when there are more than three; true: every drawing and pin. Drawn ropes go in any case: every step costs several times as much with one. What the ball lies on stays, unless that is the ground.
   -> { snap: the state without them, one step later, events: what takes them away (the eraser and the pin tool), last, was: highest id of a drawing without them and before } or null */
var LITTER = 3;
function tidy(lv, snap, all) {
  var least = all ? 0 : LITTER; if (snap.strokes.length <= least && !drawnLinks(snap)) return null;
  var sim = new DP.Sim(lv, snap), out = [], i; tick(sim);
  function carries(b) { for (var ce = b.getContactList(); ce; ce = ce.next) if (ce.other === sim.ball && ce.contact.isTouching() && b.getPosition().y * DP.S > sim.by + 4) return true; return false; }
  function stands(b) { for (var ce = b.getContactList(); ce; ce = ce.next) if (!ce.other.isDynamic() && ce.contact.isTouching()) return true; return false; }
  var firm = (all || drawnLinks(snap) > 0) && DP.trackKit.scene(lv, snap).solid(snap.ball.x, snap.ball.y + DP.BALL_R, 9) < 3;        // it lies on the ground
  function holds(b) { return !firm && carries(b) && !stands(b); }
  sim.ropes.forEach(function (r, i) {                 // the ball hangs on the rope or on something that hangs on it? The last one first, because their numbers change
    if (r.level || r.links.some(function (b) { if (!b) return false; for (var je = b.getJointList(); je; je = je.next) if (r.links.indexOf(je.other) < 0 && je.other.isDynamic() && holds(je.other)) return true; return holds(b); })) return;
    out.unshift({ t: 0, type: 'unrope', i: i });
  });
  if (out.length) { sim = new DP.Sim(lv, snap); out.forEach(function (e) { sim.apply(e); }); tick(sim); }
  var seen = [sim.ball];
  for (i = 0; i < seen.length && !(all && firm); i++) {        // everything that carries the ball: what it touches, what that touches ... and what it is joined to
    for (var ce = seen[i].getContactList(); ce; ce = ce.next) if (ce.contact.isTouching() && ce.other.isDynamic() && seen.indexOf(ce.other) < 0) seen.push(ce.other);
    for (var je = seen[i].getJointList(); je; je = je.next) if (je.other.isDynamic() && seen.indexOf(je.other) < 0) seen.push(je.other);
  }
  var go = sim.strokes.filter(function (st) { return seen.indexOf(st.body) < 0 && (all || !sim.pinned(st)); }).map(function (st) { return st.id; }), is = function (id) { return go.indexOf(id) >= 0; };
  if (go.length <= least) go = [];
  if (!go.length && !out.length) return null;
  if (go.length) snap.pins.forEach(function (p) { if (p.type === 'peg' && !p.lks.length && p.sids.every(is) && (all || p.sids.length)) out.push({ t: 0, type: 'unpin', x: p.x, y: p.y }); });
  go.forEach(function (id) { out.push({ t: 0, type: 'erase', id: id }); });
  sim = new DP.Sim(lv, snap); var was = sim.nextId; out.forEach(function (e) { sim.apply(e); });
  tick(sim); if (sim.wrong || sim.dead() || sim.next !== snap.next) return null; var clean = sim.snapshot(); return { snap: clean, events: out, last: clean.strokes.reduce(function (m, s) { return Math.max(m, s.id); }, 0), was: was - 1 };
}
function jammed(lv, snap) {                            // are crates wedged in between drawings? Then every step costs as much as fifty others, and so does every try
  if (!lv.dyn.length || !snap.strokes.length) return false; var sim = new DP.Sim(lv, snap), c0 = ctl.steps, i; for (i = 0; i < 12; i++) tick(sim); return (ctl.steps - c0) / 12 - drawnLinks(snap) / 3 > 8;
}
/* a plan made for the tidy board as a plan for the real one: checked there, because the two worlds may differ in the last digits. When it comes out differently: tidy up only, then the plan as it is */
function* onBoard(lv, snap, clean, r, attempt) {
  var ev = clean.events.concat(r.events.map(function (e) { return Object.assign({}, e, { t: e.t + 1 }, e.type === 'erase' && e.id > clean.last ? { id: e.id + clean.was - clean.last } : null); }));
  var f = r.result.got > snap.next ? yield* jobs.rollout(lv, snap, { events: ev, until: 'star', maxSteps: r.result.steps + 31 }) : { ok: false };
  if (f.ok) return { ok: true, kind: r.kind, events: ev, result: { ok: true, steps: f.steps, got: f.got } };
  keep(lv, clean.snap, attempt, r); return { ok: true, kind: 'tidy', events: clean.events, result: { ok: true, steps: 1, got: snap.next } };
}

/* the passages once more from a board without any drawing: the old ones hold the ball at a place it does not get away from, or are in the way */
function* bare(lv, snap, running, opts, over) {
  var clean = tidy(lv, snap, true), r = clean && (yield* DP.pipe(lv, clean.snap, running, opts, over)); if (!r) return null;
  r = yield* onBoard(lv, snap, clean, r, opts.attempt || 0); r.tidied = true; return r;
}

/* ---- plans in parts ---- A way of several legs is worked out from states that were taken down in between. Carried out in one go the ball can come out a hair beside them, and after a long wait that decides. So every leg becomes a plan of its own: the world is
   built anew from the state at its beginning, exactly as in the search. What comes after the first leg is kept here until it is asked for */
var parts = [];
function state(snap) { return JSON.stringify(snap, function (k, v) { return k === 'color' || k === 'seed' || k === 'geom' ? undefined : v; }); }
function keep(lv, snap, attempt, plan) { parts.push({ lv: lv, key: state(snap), attempt: attempt, plan: plan }); if (parts.length > 60) parts.shift(); }
function kept(lv, snap, attempt) {
  var mine = parts.filter(function (q) { return q.lv === lv && q.attempt === attempt; }); if (!mine.length) return null;
  var k = state(snap), p = mine.filter(function (q) { return q.key === k; }).pop(); return p ? p.plan : null;
}

/* ---- the plan ---- */
/* opts: pool, maxMs (default 20000), maxSteps (price of the simulated steps, instead of the time), attempt (how often a plan for this star has failed already), simple / ride / pipe: false to leave a way out.
   -> { ok, events, kind, result: { steps, got }, final: does it reach the last star, ms }. The plan is over after result.steps steps; when it is not final, the page asks again there. */
function* plan(lv, snap, running, opts) {
  opts = opts || {}; var attempt = opts.attempt || 0, r = kept(lv, snap, attempt); if (r) return Object.assign({}, r, { ms: 0, steps: 0, final: r.result.got >= lv.stars.length });
  var t0 = now(), s0 = ctl.steps, maxMs = opts.maxSteps ? Infinity : opts.maxMs || 20000, maxSteps = opts.maxSteps || Infinity, first = keys(lv, snap), clean = null;
  ctl.limit = Infinity;               // a search that was dropped may have left a limit
  function share(part, most) { var t1 = now(), s1 = ctl.steps; return function () { return now() - t1 > maxMs * part || ctl.steps - s1 > maxSteps * (most || part); }; }      // of the budget, counted from now: whatever was spent before, every way gets its chance
  if (opts.simple !== false && !(attempt > 1) && lv.order.length < 3 && !snap.strokes.length) r = yield* simple(lv, snap, opts, share(0.12, 0.5), first);
  if (!r && first.length) r = yield* openDoors(lv, snap, first);
  if (!r) {
    clean = tidy(lv, snap, attempt > 0 || jammed(lv, snap));
    var sn = clean ? clean.snap : snap;
    var others = sn.strokes.some(function (q) { return !DP.trackKit.drawn[DP.trackKit.keyOf(q.geom)]; }), both = [], again = opts.pipe !== false && DP.pipe && !others && !attempt && snap.strokes.length;        // drawings of the player are still there: once more without them
    if (opts.ride !== false && DP.ride) both.push({ go: function (over) { return DP.ride(lv, sn, running, opts, over); }, turns: [1000, 600], ms: maxMs * 0.2, steps: maxSteps * 0.2 });
    if (opts.pipe !== false && DP.pipe) both.push({ go: function (over) { return DP.pipe(lv, sn, running, opts, over); }, turns: [1200, 2500], ms: maxMs * (others ? 0.5 : again ? 0.5 : 0.8), steps: maxSteps * (others ? 0.5 : again ? 0.5 : 0.8) });
    if (again) both.push({ go: function (over) { return bare(lv, snap, running, opts, over); }, turns: [1200, 2500], ms: maxMs * 0.3, steps: maxSteps * 0.3 });
    r = yield* inTurn(both);
    if (!r && others && opts.pipe !== false && DP.pipe) { clean = tidy(lv, snap, true); if (clean) r = yield* DP.pipe(lv, clean.snap, running, opts, share(0.3)); }
    if (r && clean && !r.tidied) r = yield* onBoard(lv, snap, clean, r, attempt);
  }
  r = r || { ok: false, events: [] }; r.ms = now() - t0; r.steps = ctl.steps - s0; r.final = r.ok && r.result.got >= lv.stars.length;
  return r;
}
function planSync(lv, snap, running, opts) { if (opts && opts.pool) throw new Error('planSync cannot wait for workers'); return sync(plan(lv, snap, running, opts)); }

/* A job that throws (a drawing with impossible coordinates can upset the physics engine) counts as a try that failed: neither the search nor the page's workers may stop because of it.
   The same for a try that gets too dear (a ball wedged between a line and the ground can make every step cost 200 times as much): most cost 200 to 2000. Always at the same step, so a worker gives the same answer as the page */
var DEAR = { ride: 10000, drift: 4000, pipe: 60000 };
function drawnLinks(snap) { var n = 0; snap.ropes.forEach(function (r) { if (!r.level) r.links.forEach(function (b) { if (b) n++; }); }); return n; }
function guarded(job, name) {
  return function* (lv, snap, a) {
    var links = drawnLinks(snap);
    ctl.limit = DEAR[name] ? ctl.steps + DEAR[name] + links * 250 : Infinity;
    try { return yield* job(lv, snap, a); } catch (e) {
      var dear = ctl.steps > ctl.limit; if (!dear) ctl.errors.push(String(e && e.stack || e));
      return { ok: false, why: dear ? 'dear' : 'error', steps: 0, simSteps: DEAR[name] || 0, got: snap.next, bx: snap.ball.x, by: snap.ball.y, vx: 0, vy: 0, stars: [], presses: [], draw: [], path: [{ t: 0, x: snap.ball.x, y: snap.ball.y, vx: snap.ball.vx / DP.S, vy: snap.ball.vy / DP.S }] };
    } finally { ctl.limit = Infinity; }
  };
}
Object.assign(jobs, DP.jobs); Object.keys(jobs).forEach(function (k) { jobs[k] = guarded(jobs[k], k); });
DP.jobs = jobs; DP.planKit = { ctl: ctl, keep: keep, now: now, late: late, tick: tick, run: run, hint: hint, line: line, poly: poly, box: box };
DP.plan = plan; DP.planSync = planSync; DP.planCtl = ctl; DP.planDur = dur; DP.runSync = sync; DP.line = line; DP.box = box; DP.ideas = ideas;
})();
