/* Doodle - auto-solver: lift the ball and carry it to the next star. Works from any state: the ball may lie anywhere, hang on the level's rope, roll or fly.
   How it lifts: a small bowl is drawn around the ball. Erased and drawn again a few px further, once per step, it takes the ball along: the ball is pushed out of the new line, but never
   picks up speed, and the bowl has no time to fall. Only where the ball has to wait, among crates and at the star it is pinned: there it rests until somebody goes on. The bowl is a little narrower at the rim than the
   ball: wind, updrafts and the way down cannot take the ball out of it.
   The way comes from route.js; it is rounded off, driven at an even speed with a gentle start and stop, and stops where a moving thing has to pass first.
   Everything is tried out in a copy of the world, rebuilt from the snapshot, with exactly the events that the plan returns: the page gets what was seen here.
   Events: quick = one of many that follow each other at every step (the page does them at once and keeps them out of the undo list); pen = the first bowl, worth drawing visibly. */
(function () {
'use strict';
var DP = window.DP, S = DP.S, R = DP.BALL_R, STAR_R = DP.STAR_R;
/* The bowl, from its centre. Its corners are far enough apart that makeGeom keeps all of them, and the rim is open by 27 px: less would close it to a solid shape. The rim turns inwards
   because core.js lengthens both ends of a line by a thin wedge: straight up, these would reach 34 px and get caught on ceilings. Farthest point: 26 px. */
var BOWL = [[-13.5, -16.5], [-18.5, -12], [-19, 3], [-10, 17.5], [10, 17.5], [19, 3], [18.5, -12], [13.5, -16.5]];
var NAILS = [[-19, -3], [19, -3], [-10, 17.5], [10, 17.5], [-14.5, 10], [14.5, 10], [0, 17.5], [-18.5, -11], [18.5, -11]];       // where a pin can hold it, best first
var GAP = 3, ACC = 0.22, TURN = 0.3, PUSH = 2;         // px between the points of a way; speed-up and sideways pull in px per step^2; px per step where crates have to be pushed aside

/* what is tried, one after the other. v: px per step, clear: px the way keeps from everything solid, care: px more from what ends the game, m: px that moving things have to stay away,
   rough: drawings near the way go, moving things that do no harm may bump into the bowl, and the bowl is pinned all the time */
var TRIES = [{ v: 4, clear: 26, care: 9, m: 26 }, { v: 3.2, clear: 22, care: 9, m: 22 }, { v: 5, clear: 22, care: 5, m: 20, rough: true }, { v: 5.5, clear: 17, care: 2, m: 17, rough: true }, { v: 3, clear: 17, care: 2, m: 17, rough: true }];

function round(v) { return Math.round(v * 100) / 100; }

/* ---- the way ---- */
function pushOut(f, p, r) {                            // p, moved by at most 10 px to where nothing solid is closer than r: a bowl drawn into the ground would be thrown out of it
  var x = p[0], y = p[1];
  for (var i = 0; i < 10 && f.at(x, y) < r; i++) { var gx = f.at(x + 3, y) - f.at(x - 3, y), gy = f.at(x, y + 3) - f.at(x, y - 3), l = Math.hypot(gx, gy); if (l < 0.1) break; x += gx / l; y += gy / l; }
  return [x, y];
}
function smooth(f, p, clear, all) {                    // points every GAP px along the way, corners rounded off as far as there is room; all: like f, but loose things are solid too
  var q = [p[0]], i, k, n;
  for (i = 1; i < p.length; i++) { var a = p[i - 1], b = p[i], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9)); for (k = 1; k <= m; k++) q.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); }
  q = q.map(function (a, i) { return i < 3 ? pushOut(all, a, 23) : pushOut(f, a, clear + 1.5); });
  for (n = 0; n < 40; n++) for (i = 1; i < q.length - 1; i++) {
    var x = (q[i - 1][0] + 2 * q[i][0] + q[i + 1][0]) / 4, y = (q[i - 1][1] + 2 * q[i][1] + q[i + 1][1]) / 4;
    if (f.at(x, y) >= Math.min(f.at(q[i][0], q[i][1]), clear + 4)) q[i] = [x, y];
  }
  var out = [q[0]], left = GAP;
  for (i = 1; i < q.length; i++) {
    var c = q[i - 1], d = q[i], l = Math.hypot(d[0] - c[0], d[1] - c[1]), at = left;
    for (; at <= l; at += GAP) out.push([c[0] + (d[0] - c[0]) * at / l, c[1] + (d[1] - c[1]) * at / l]);
    left = at - l;
  }
  return out;
}
function crossed(sim, st, pts, start, r) {             // does a drawing come closer than r to the way (closer than `start` on its first 40 px: what the ball lies on may stay)?
  var P = st.loc.map(function (q) { return sim.worldOf(st, q[0], q[1]); }), i, k;
  if (st.kind === 'poly') P.push(P[0]);
  for (i = 0; i < pts.length; i++) for (k = 0; k + 1 < P.length; k++) if (DP.distSeg(pts[i][0], pts[i][1], P[k], P[k + 1]) < (i * GAP < 40 ? start : r)) return true;
  return false;
}
/* -> { pts, f, g: from route.js, away: drawings that have to go } or null. In this order: around everything that is solid or moves; past moving things; through portals.
   others: the drawings. A way around them may be some 200 px longer than one through them; the ones it goes through are erased */
function* findWay(lv, sim, star, set, others) {
  var kit = DP.planKit, from = [sim.bx, sim.by], to = [star.x, star.y], w = null, away = [], moving = ['props', 'movers', 'rotors'], all = DP.free(lv, { sim: sim, soft: ['movers', 'rotors'] });
  function* ask(o, clear) {
    if (kit.now() > kit.ctl.deadline) yield;
    o.sim = sim; o.next = sim.next; o.care = set.care; var f = DP.free(lv, o), g = f.field(to, { from: from, clear: clear || set.clear }), p = g.path(from[0], from[1]);
    return p && { pts: smooth(f, p.jumps ? p.slice(0, p.jumps[0]) : p, clear || set.clear, all), f: f, g: g };
  }
  if (others.length && !set.rough) {
    w = yield* ask({ drawn: others, soft: ['props', 'drawn'] });
    if (w) { away = others.filter(function (st) { return crossed(sim, st, w.pts, 8, R + 4); }); w = yield* ask({ drawn: others.filter(function (st) { return away.indexOf(st) < 0; }) }); }
  }
  if (!w) {
    w = (yield* ask({})) || (set.clear > 22 && (yield* ask({}, 22))) || (yield* ask({ soft: moving })) || (yield* ask({ throughPortals: true })) || (yield* ask({ soft: moving, throughPortals: true }));
    if (w) away = others.filter(function (st) { return crossed(sim, st, w.pts, 24, 24); });
  }
  if (w) w.away = away;
  return w;
}

/* ---- when to be where ---- */
function movingThings(sim, set) {                      // -> list of f(x, y, steps from now): distance to a rotor or a gliding / patrolling block, exact functions of the clock
  var t0 = sim.simT, list = [];
  sim.movers.forEach(function (o) {
    var m = o.m; if (set.rough && !m.deadly) return;
    list.push(function (x, y, t) { var s = Math.sin(m.w * (t0 + t) / 60 + m.ph); return Math.hypot(Math.max(Math.abs(x - m.cx - m.ax * s) - m.hw, 0), Math.max(Math.abs(y - m.cy - m.ay * s) - m.hh, 0)); });
  });
  sim.rotors.forEach(function (o) {
    var r = o.r, a0 = o.body.getAngle(); if (set.rough && !r.deadly) return;
    list.push(function (x, y, t) { var a = a0 + r.omega * t / 60, c = Math.cos(a) * r.r, s = Math.sin(a) * r.r; return DP.distSeg(x, y, [r.cx - c, r.cy - s], [r.cx + c, r.cy + s]) - 5; });
  });
  return list;
}
/* speeds along the way: slow in bends, slow at the end (the star is taken STAR_R + R before it) and at every stop */
function drive(pts, v0, vmax, stops, loose) {          // stops: { point: steps to wait there }, loose: is there something to push aside at a point; -> [position along the way (px) after step 1, 2, ...]
  var n = pts.length, cap = new Float64Array(n).fill(vmax), i, k = 6;
  for (i = k; i < n - k; i++) {
    var ax = pts[i][0] - pts[i - k][0], ay = pts[i][1] - pts[i - k][1], bx = pts[i + k][0] - pts[i][0], by = pts[i + k][1] - pts[i][1], turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    if (turn > 0.02) cap[i] = Math.max(1.2, Math.min(vmax, Math.sqrt(TURN * k * GAP / turn)));
  }
  for (i = Math.max(0, n - 1 - Math.round((STAR_R + R) / GAP)); i < n; i++) cap[i] = Math.min(cap[i], 1.5);
  for (i = 0; i < n; i++) if (loose[i]) cap[i] = Math.min(cap[i], PUSH);
  for (i in stops) cap[i] = 0;
  for (i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] * cap[i + 1] + 2 * ACC * GAP));
  var out = [], s = 0, v = Math.min(v0, cap[0]), end = (n - 1) * GAP, wait = 0, done = {};
  while (s < end - 0.5 && out.length < 3000) {
    if (wait > 0) { wait--; out.push(s); continue; }
    var j = Math.floor(s / GAP), u = s / GAP - j, c = cap[j] * (1 - u) + cap[Math.min(n - 1, j + 1)] * u;
    var stop = -1; for (k = j; k <= j + 1; k++) if (stops[k] && !done[k] && k * GAP - s < 0.6) stop = k;
    if (stop >= 0) { done[stop] = 1; s = stop * GAP; v = 0; wait = stops[stop]; out.push(s); cap[stop] = cap[Math.min(n - 1, stop + 1)]; continue; }
    v = Math.max(0.3, Math.min(v + ACC, c)); s = Math.min(end, s + v); out.push(s);
  }
  return out;
}
function posAt(pts, s) { var j = Math.min(pts.length - 2, Math.floor(s / GAP)), u = s / GAP - j; return pts.length < 2 ? pts[0] : [pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u]; }
function beside(sim, x, y) {                           // is a loose crate or domino so close that the bowl touches it?
  return sim.props.some(function (p) { var q = p.body.getPosition(); return p.kind !== 'seesaw' && Math.hypot(Math.max(Math.abs(q.x * S - x) - p.hw, 0), Math.max(Math.abs(q.y * S - y) - p.hh, 0)) < 24; });
}
function need(d0, t, m) { return Math.min(m, d0 - 1 + 1.2 * t); }       // px that a moving thing has to stay away t steps from now: at the start it may be closer already
/* the ride along the way so that nothing that moves comes near: wait in front of it as long as needed. -> the bowl's position after step 1, 2, ... or null */
function* timing(sim, lv, pts, v0, set) {
  var kit = DP.planKit, things = movingThings(sim, set), stops = {}, loose = pts.map(function (p) { return beside(sim, p[0], p[1]); }), i, k, t, open = pts.map(function (p) { return isOpen(lv, p[0], p[1], set); }), d0 = things.map(function (f) { return f(pts[0][0], pts[0][1], 0); });
  for (var n = 0; n < 400; n++) {
    if (kit.now() > kit.ctl.deadline) yield;
    var run = drive(pts, v0, set.v, stops, loose), hit = -1;
    for (t = 0; t < run.length && hit < 0; t++) {
      var j = Math.round(run[t] / GAP), p = posAt(pts, run[t]), o = posAt(pts, run[Math.max(0, t - 1)]); if (open[j]) continue;       // o: the ball hangs back a little
      for (k = 0; k < things.length; k++) { var far = need(d0[k], t + 1, set.m); if (things[k](p[0], p[1], t + 1) < far || (t && things[k](o[0], o[1], t + 1) < far - 3)) { hit = j; break; } }
    }
    if (hit < 0) return run.map(function (s) { return posAt(pts, s); });
    for (i = hit; i >= 0 && !open[i]; i--);
    if (i < 0) return null;
    stops[i] = (stops[i] || 0) + 5; if (stops[i] > 900) return null;
  }
  return null;
}
function isOpen(lv, x, y, set) {                       // no moving thing ever comes here
  function counts(o) { return o.deadly || !set.rough; }
  return !lv.movers.some(function (o) { return counts(o) && Math.abs(x - o.cx) < o.hw + Math.abs(o.ax) + set.m && Math.abs(y - o.cy) < o.hh + Math.abs(o.ay) + set.m; }) &&
    !lv.rotors.some(function (r) { return counts(r) && Math.hypot(x - r.cx, y - r.cy) < r.r + 5 + set.m; });
}
/* the ball is where moving things pass: the quickest way out to a place that is open, from where the star is near. A search over cells of 10 px and moments of 2 or 3 steps. -> positions as in timing(), or null */
function* dodge(sim, lv, w, from, set) {
  var kit = DP.planKit, N = 41, C = 10, T = set.v > 4.5 ? 2 : 3, mid = N >> 1, things = movingThings(sim, set), d0 = things.map(function (f) { return f(from[0], from[1], 0); }), layers = [], cur = new Int16Array(N * N).fill(-1), best = null, l, a, b, k;
  function X(q) { return from[0] + (q % N - mid) * C; } function Y(q) { return from[1] + (((q / N) | 0) - mid) * C; }
  var solid = new Uint8Array(N * N), open = new Uint8Array(N * N), way = new Float64Array(N * N);
  for (k = 0; k < N * N; k++) { var x = X(k), y = Y(k), d = w.f.at(x, y); solid[k] = x < 20 || x > (lv.w || DP.W) - 20 || y < 15 || d < (Math.hypot(x - from[0], y - from[1]) < 40 ? R - 6 : set.clear) ? 1 : 0; open[k] = isOpen(lv, x, y, set) ? 1 : 0; way[k] = open[k] && !solid[k] ? w.g.to(x, y) : Infinity; }
  cur[mid * N + mid] = 0;
  for (l = 0; l < 100; l++) {
    if (kit.now() > kit.ctl.deadline) yield;
    layers.push(cur);
    for (k = 0; k < N * N; k++) if (cur[k] >= 0 && isFinite(way[k]) && (!best || l * T * set.v + way[k] < best.cost)) best = { cost: l * T * set.v + way[k], l: l, q: k };
    if (best && l * T * set.v > best.cost) break;
    var nxt = new Int16Array(N * N).fill(-1);
    for (k = 0; k < N * N; k++) if (cur[k] >= 0) for (a = -1; a <= 1; a++) for (b = -1; b <= 1; b++) {
      var i = k % N + a, j = ((k / N) | 0) + b, q = j * N + i; if (i < 0 || j < 0 || i >= N || j >= N || solid[q] || (nxt[q] >= 0 && (a || b))) continue;
      if (!open[q] && things.some(function (f, n) { return f((X(k) + X(q)) / 2, (Y(k) + Y(q)) / 2, (l + 0.5) * T) < need(d0[n], (l + 0.5) * T, set.m) || f(X(q), Y(q), (l + 1) * T) < need(d0[n], (l + 1) * T, set.m); })) continue;
      nxt[q] = k;
    }
    cur = nxt;
  }
  if (!best || !best.l) return null;
  var p = [], out = [], n; for (l = best.l, k = best.q; l >= 0; l--) { p.unshift([X(k), Y(k)]); k = layers[l][k]; }
  for (n = 0; n < 6; n++) for (i = 1; i < p.length - 1; i++) p[i] = [(p[i - 1][0] + 2 * p[i][0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * p[i][1] + p[i + 1][1]) / 4];
  for (i = 1; i < p.length; i++) for (n = 1; n <= T; n++) out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * n / T, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * n / T]);
  return out;
}

/* ---- one try ---- */
function* tryOnce(lv, snap, set) {
  var kit = DP.planKit, sim = new DP.Sim(lv, snap), star = lv.stars[lv.order[sim.next]], next = sim.next, ev = [], t = 0, bowl = null, old = false, pins = [], px = 0, py = 0;
  function act(e) { e.t = t; ev.push(e); return sim.apply(e); }
  function pegsOf(st) { return sim.pins.filter(function (p) { return p.type === 'peg' && p.sts.length === 1 && p.sts[0] === st; }); }
  function threads() {                                 // the ropes that the player has drawn, one drawing for every piece that hangs together
    var out = []; sim.ropes.forEach(function (rec) { if (rec.level) return; var P = null; rec.links.forEach(function (b, k) { if (!b) { P = null; return; } var e = sim.linkEnds(b); if (!P) { P = [e[0]]; out.push({ kind: 'line', loc: P, body: sim.groundBody, rec: rec, from: k }); } P.push(e[1]); }); });
    return out;
  }
  function open(th, pts) {                             // cut a rope where the way leads through it. The player's eraser takes drawings (11 px) and pins (13 px) on its path along: only where there is none of them
    var best = null, bd = 36; if (th.rec.cuts > 1) return;       // twice at most: what is left of it is pushed aside
    for (var k = 0; k + 1 < th.loc.length; k++) {
      if (!th.rec.links[th.from + k]) continue;
      var a = th.loc[k], b = th.loc[k + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (a[1] - b[1]) / l * 8, ny = (b[0] - a[0]) / l * 8, d = 1e9;
      pts.forEach(function (p) { d = Math.min(d, Math.hypot(p[0] - mx, p[1] - my)); });
      if (d < bd && [-1, -0.5, 0, 0.5, 1].every(function (u) { return !sim.nearestPin(mx + nx * u, my + ny * u, 14) && !sim.strokesAt(mx + nx * u, my + ny * u, 12).length; })) { bd = d; best = { type: 'swipe', p: [round(mx - nx), round(my - ny)], q: [round(mx + nx), round(my + ny)], quick: true }; }
    }
    if (best) { act(best); th.rec.cuts = (th.rec.cuts || 0) + 1; }
  }
  function away(st) { pegsOf(st).forEach(function (p) { act({ type: 'unpin', x: p.x, y: p.y, quick: true }); }); act({ type: 'erase', id: st.id, quick: true }); }
  function holds(x, y) {                               // would a pin here be a peg that holds nothing but the bowl?
    return !sim.strokesAt(x, y).length && !sim.ropeLinksAt(x, y, 10).length && !sim.platformsAt(x, y).length && !sim.pins.some(function (p) { var q = sim.pinPos(p); return Math.hypot(q[0] - x, q[1] - y) < 14; });
  }
  function put(x, y, pin) {                            // the bowl around (x, y) instead of where it is now
    if (bowl) { pins.forEach(function (p) { act({ type: 'unpin', x: p[0], y: p[1], quick: true }); }); act({ type: 'erase', id: bowl.id, quick: true }); }
    x = round(x); y = round(y); px = x; py = y; pins = [];
    for (var i = 0; pin && i < NAILS.length && pins.length < 2; i++) {
      var a = [round(x + NAILS[i][0]), round(y + NAILS[i][1])]; if (pins.length && Math.hypot(a[0] - pins[0][0], a[1] - pins[0][1]) < 20) continue;
      if (holds(a[0], a[1])) pins.push(a);
    }
    pins.forEach(function (p) { act({ type: 'pin', x: p[0], y: p[1], quick: true }); });
    var raw = BOWL.map(function (q) { return [round(x + q[0]), round(y + q[1])]; });
    bowl = act(bowl || old ? { type: 'stroke', raw: raw, quick: true } : { type: 'stroke', raw: kit.poly(raw), quick: true, pen: true });
  }
  function room() {                                    // make sure that one more drawing and two more pins are possible
    while (sim.strokes.length >= DP.MAXBODIES || sim.pins.length > 38) {
      var idle = sim.pins.filter(function (p) { return p.type === 'peg' && !p.sts.length && !p.lk.length; })[0];
      if (idle && sim.pins.length > 38) { act({ type: 'unpin', x: idle.x, y: idle.y, quick: true }); continue; }
      var st = sim.strokes.filter(function (q) { return q !== bowl; }).sort(function (a, b) { var p = a.body.getPosition(), q = b.body.getPosition(); return Math.abs(q.x * S - sim.bx) - Math.abs(p.x * S - sim.bx); })[0];
      if (!st) return; away(st);
    }
  }
  sim.pins.slice().forEach(function (p) { if (p.lk.some(function (q) { return q.rec.level; })) act({ type: 'unpin', x: p.x, y: p.y, quick: true }); });       // the end of the level's rope still hangs on the ball: nothing may hold it
  sim.strokes.slice().forEach(function (st) {          // a bowl from before
    var g = st.geom, w = 0; g.loc.forEach(function (q) { w = Math.max(w, Math.abs(q[0]), Math.abs(q[1])); });
    var p = st.body.getPosition(); if (w < 32 && Math.hypot(p.x * S - sim.bx, p.y * S - sim.by) < 22) { old = true; away(st); }
  });
  var bv = sim.ball.getLinearVelocity(), vx = bv.x * S / 60, vy = bv.y * S / 60;       // px per step
  for (var leg = 0; leg < 9; leg++) {                  // more than one: after a portal, out of the way of a moving thing, or when the ball got out of the bowl
    var w = yield* findWay(lv, sim, star, set, sim.strokes.filter(function (st) { return st !== bowl; }).concat(threads())); if (!w) return { ok: false, why: 'no way' };
    w.away.forEach(function (st) { if (st.rec) open(st, w.pts); else away(st); }); if (!leg) room();
    if (kit.now() > kit.ctl.deadline) yield;
    var pts = w.pts, a = pts[0], b = pts[Math.min(6, pts.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    var v0 = Math.max(0, Math.min(set.v, vx * ux + vy * uy)), out = false, run = yield* timing(sim, lv, pts, v0, set);
    if (!run) { run = yield* dodge(sim, lv, w, [sim.bx, sim.by], set); out = true; v0 = 0; if (!run) return { ok: false, why: 'no moment' }; }
    vx -= v0 * ux; vy -= v0 * uy;                      // the part of the speed that does not go along the way runs out softly: + (vx, vy) * t * exp(-t / tau)
    for (var tau = 7; tau > 0.5; tau -= 1.5) { var e = tau / Math.E; if (w.f.at(a[0] + vx * e, a[1] + vy * e) >= Math.min(R + 4, w.f.at(a[0], a[1])) && a[1] + vy * e < (lv.h || DP.H) + 40) break; }
    var lx = sim.bx, ly = sim.by, end = false, last = run[run.length - 1];
    for (var i = 0; i < run.length + (out ? 0 : 40); i++) {
      var p = run[i] || last, k = tau > 0.5 ? (i + 1) * Math.exp(-(i + 1) / tau) : 0, x = p[0] + vx * k, y = p[1] + vy * k, ox = px, oy = py;
      var still = bowl && Math.hypot(x - px, y - py) < 0.05;       // waiting: pinned, and not drawn again
      if (!still || pins.length < 2) put(x, y, still || set.rough || Math.hypot(sim.bx - star.x, sim.by - star.y) < STAR_R + R + 8 || beside(sim, x, y));
      if (sim.rope) act({ type: 'cut' });
      kit.tick(sim); t++;
      if (kit.now() > kit.ctl.deadline) yield;
      if (sim.wrong) return { ok: false, why: 'wrong' };
      if (sim.next > next) return { ok: true, kind: 'carry', events: ev, result: { ok: true, steps: t, got: sim.next } };
      if (sim.dead()) return { ok: false, why: 'dead' };
      if (Math.hypot(sim.bx - lx, sim.by - ly) > 26 || Math.hypot(sim.bx - x, sim.by - y) > 24) { end = true; break; }
      lx = sim.bx; ly = sim.by;
    }
    if (!end && !out) return { ok: false, why: 'short' };
    if (end) { bv = sim.ball.getLinearVelocity(); vx = bv.x * S / 60; vy = bv.y * S / 60; } else { vx = x - ox; vy = y - oy; }
  }
  return { ok: false, why: 'lost' };
}

/* the ball to the next star, from any state: see "a way to the star" in planner.js. attempt: how often a plan for this star has failed already; it starts with another way of doing it then */
function* carry(lv, snap, running, opts, over) {
  var n = opts.attempt || 0;
  for (var i = 0; i < TRIES.length; i++) {
    var r = yield* tryOnce(lv, snap, TRIES[(i + n) % TRIES.length]); if (r.ok) return r;
    DP.planKit.ctl.why.push(r.why);
    if (over()) return null;
  }
  return null;
}
DP.carry = carry;
})();
