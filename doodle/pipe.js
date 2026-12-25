/* Doodle - auto-solver: the way to a star that no single line under the ball gives (straight up, round the inside of a shell, out of a heap of crates, up with a lift).
   The ball gets a pipe: a line on two pins on each side of its way where it could leave it (below it nearly everywhere, above it where the way is steep or bends down); presses drive it through.
   Every line is an ordinary drawing that stays where it is: the ball is only ever moved by gravity, by what it touches and by the presses.
   Crates in the way are pushed aside first: filled shapes, each wider than the one before, are drawn into them and rubbed out again. Where the crates have gone is seen then, and the way and its lines are worked out anew.
   A ball that lies still goes to one side only when it is pressed: for the other one it gets a slope under it or a bend behind it. Where it is wedged in, a shove comes first.
   Where a platform goes up and down across the way, the ball waits for it, rides on it and gets off at the right height.
   The ways come from route.js. What is drawn is tried out in a copy of the world: the page gets exactly what was seen here. */
(function () {
'use strict';
var DP = window.DP, S = DP.S, R = DP.BALL_R;
var DS = 6, LIFT = 5, HUG = 33;                       // px between two points of a way; how far the middle of a line stays off solid things; a floor that is closer than this below the way carries the ball itself

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function round(p) { return p.map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; }); }
function dirAt(p, i, w) { var a = p[Math.max(0, i - w)], b = p[Math.min(p.length - 1, i + w)], l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
function resample(p, step) {
  var out = [p[0].slice()], acc = 0, i;
  for (i = 1; i < p.length; i++) { var a = p[i - 1], b = p[i], l = dist(a, b), t = step - acc; if (l < 1e-9) continue; for (; t <= l; t += step) out.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]); acc = l - (t - step); }
  var e = p[p.length - 1]; if (out.length < 2 || dist(e, out[out.length - 1]) > step * 0.4) out.push(e.slice()); else out[out.length - 1] = e.slice();
  return out;
}

/* what is tried, one after the other. clear: px the way keeps from everything solid at least (it keeps more where there is room), all: lines on both sides everywhere, not only where the ball could leave the way, tight: a gap that is hardly wider than the ball (over a stack of crates below a ceiling) */
var TRIES = [{ clear: 26, cost: 0 }, { clear: 17, cost: 40 }, { clear: 26, all: true, cost: 70 }, { clear: 17, all: true, cost: 110 }, { clear: 13, tight: true, cost: 60 }];
var LATE = 3000;                                      // ms after which failed tries get a second look
var WIDE = 26, COMFY = 42, SLACK = [3, 1.5, 0.5];      // room between ball and line: what is wanted, and less where it is narrow
/* what gives way. way: 0 nothing, 1 crates close to the ball, 2 all crates, 3 turning bars, too, 4 whatever moves about, but not platforms that go up and down (it is somewhere else when the ball comes past); lines: what they may be drawn through (0 nothing, 1 crates close to the ball, 2 all crates); lane: the crates are pushed aside first */
var KINDS = [{ way: 0, lines: 0, cost: 0 }, { way: 1, lines: 0, cost: 80 }, { way: 1, lines: 1, cost: 120 }, { way: 2, lines: 0, cost: 260 }, { way: 2, lines: 2, cost: 320 }, { way: 3, lines: 2, cost: 560 }, { way: 4, lines: 0, cost: 300 }, { way: 2, lines: 2, cost: 60, lane: true }], BARS = 5, MOVING = 6, LANES = 7;
/* how a way begins: px to the side and up. Most need a run-up, because a ball that lies still is pushed to the side; one in the air may also roll down a bit first.
   third number: straight up out of a narrow place, round an arc of this radius at most */
var RUNUP = [[0, 0], [46, 0], [70, -8], [96, -30], [60, -50], [40, 14], [0, -40, 56], [0, -30, 38]], WINDY = [[150, 0], [200, 0], [250, 0]];        // against the wind it takes a long run-up on the ground

/* ---- the way ---- */
function smooth(f, p) {                               // corners rounded off as far as there is room
  var q = resample(p, 8), n, i;
  for (i = 1; i < q.length - 1; i++) for (n = 0; n < 10 && f.at(q[i][0], q[i][1]) < WIDE; n++) { var x = q[i][0], y = q[i][1], gx = f.at(x + 3, y) - f.at(x - 3, y), gy = f.at(x, y + 3) - f.at(x, y - 3), l = Math.hypot(gx, gy); if (l < 0.1) break; q[i] = [x + gx / l, y + gy / l]; }
  var room = q.map(function (c) { return Math.min(f.at(c[0], c[1]), WIDE + 3); });
  for (n = 0; n < 60; n++) for (i = 1; i < q.length - 1; i++) {
    var a = (q[i - 1][0] + 2 * q[i][0] + q[i + 1][0]) / 4, b = (q[i - 1][1] + 2 * q[i][1] + q[i + 1][1]) / 4, r = f.at(a, b);
    if (r >= room[i]) { q[i] = [a, b]; room[i] = Math.min(r, WIDE + 3); }
  }
  return resample(q, DS);
}

/* the thin ends of a line reach 20 px further than it was drawn: cut back until there is room for them, and until they do not stand in the way P */
function tip(sc, a, b, P, more) {                    // is there room for the thin end at a? b: the next point of the line
  var d = dist(a, b) || 1, ux = (a[0] - b[0]) / d, uy = (a[1] - b[1]) / d; if (sc.solid(a[0] + ux * 17, a[1] + uy * 17, 20) < 0.8) return false;
  return !P || [8, 14, 20].every(function (e) { var x = a[0] + ux * e, y = a[1] + uy * e; return !P.some(function (p) { return Math.abs(p[0] - x) < 18 && Math.hypot(p[0] - x, p[1] - y) < R + more - e * 0.07; }); });
}
function trim(sc, l, P) {
  l = l.slice(); while (l.length > 1 && !tip(sc, l[0], l[1], P, 2)) l.shift(); while (l.length > 1 && !tip(sc, l[l.length - 1], l[l.length - 2], P, 2)) l.pop();
  // Only the corners of a line are drawn: there an end may point somewhere else. And once on its way the ball is not always in the middle of it: with too little room it gets jammed between such an end and the line on the other side
  for (var k = 0, far = P && P.slice(8), a, b, q; P && k < 12 && l.length > 3; k++) {
    q = DP.trackKit.corners(sc, l); a = tip(sc, q[0], q[1], far, 3.5); b = tip(sc, q[q.length - 1], q[q.length - 2], far, 3.5); if (a && b) break; l = l.slice(a ? 0 : 1, b ? l.length : -1);
  }
  return l;
}

/* ---- the lines ---- for a way P (points every DS px) -> [[points]] */
function pull(lv, x, y) {                             // what pulls at the ball there, m/s2
  var ax = 0, ay = 10; lv.jets.some(function (z) { if (x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1) { ay -= 11; return true; } });
  lv.boosts.forEach(function (z) { if (x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1) { ax += z.ax; ay += z.ay; } }); return [ax, ay];
}
function walls(sc, lv, P, set, free, ramp) {            // free: for so many px after its beginning nothing is drawn beside the way (the ball rolls off a slope there, higher than the way), only outside a turn
                                                      // ramp: { h, n, back }: the way begins with n points round an arc to the side h, and the line below it reaches back under the ball
  var n = P.length, i, lines = [], d0 = dirAt(P, 0, 2), bend = 0, out = 0, under = null; while (bend * DS < free) { var d1 = dirAt(P, Math.min(n - 1, bend), 2); out = d0[0] * d1[1] - d0[1] * d1[0]; if (Math.abs(out) > 0.4) break; bend++; }
  var D = P.map(function (_, i) { return dirAt(P, i, 2); }), F = P.map(function (p, i) {
    var i0 = Math.max(0, i - 3), i1 = Math.min(n - 1, i + 3), a = dirAt(P, i0, 1), b = dirAt(P, i1, 1), turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / (i1 - i0) / DS * S, g = pull(lv, p[0], p[1]), d = D[i], gn = -g[0] * d[1] + g[1] * d[0];
    return [gn, gn - 80 * turn];                      // how strongly the ball is pushed to its right side: lying still, and at 9 m/s
  });
  function tooNear(q, off) { for (var k = 0; k < n; k++) { var dx = P[k][0] - q[0], dy = P[k][1] - q[1]; if (dx * dx + dy * dy < (off - 1.2) * (off - 1.2)) return true; } return false; }       // would it stand in the way somewhere else?
  [1, -1].forEach(function (sd) {                     // 1: the line to the right of the way (seen in its direction), -1: to the left
    var need = [], hug = [], run = [], run0 = out * sd < -0.4 ? Math.min(free, bend * DS) : free;
    for (i = 0; i < n; i++) need[i] = (set.all || Math.max(F[i][0] * sd, F[i][1] * sd) > -3) && !(run0 && i * DS < run0);
    var wide = need.map(function (_, i) { for (var k = Math.max(0, i - 5); k <= Math.min(n - 1, i + 5); k++) if (need[k]) return true; return false; });
    function flush() {
      var a = 0, b = run.length; if (!b) return;
      while (a < b && hug[run[a].i] && (a + 1 >= b || hug[run[a + 1].i]) && (a + 2 >= b || hug[run[a + 2].i])) a++;       // of a stretch along the floor only the last bit, where the way leaves it
      while (b > a && hug[run[b - 1].i] && (b - 2 < a || hug[run[b - 2].i])) b--;
      var l = run.slice(a, b).map(function (q) { return q.p; }), first = run[a]; run = []; if (l.length < 3) return;
      if (sd * D[first.i][0] > 0.3 && hug[first.i] && !(run0 && first.i * DS < run0 + 26)) {                                      // it begins flat on the ground
        var sx = D[first.i][0] > 0 ? 1 : -1, p = l[0], q = [p[0] - sx * 12, 0], r = [p[0] - sx * 24, 0]; q[1] = sc.floor(q[0], p[1] - 24) - LIFT; r[1] = sc.floor(r[0], p[1] - 30) - LIFT;
        if (Math.abs(q[1] - p[1]) < 14 && Math.abs(r[1] - q[1]) < 14 && sc.solid(q[0], q[1], 9) >= LIFT - 0.7 && sc.solid(r[0], r[1], 9) >= LIFT - 0.7) l = [r, q].concat(l);
      }
      if (ramp && first.i === 0 && sd === ramp.h) { l = trim(sc, ramp.back.concat(l), ramp.lean ? null : P.slice(3)); if (l.length > 4 && l[0][0] === ramp.back[0][0]) under = l; return; }
      l = trim(sc, l, P);
      if (l.length > 2 && DP.pathLen(l) >= 30) lines.push(l);
    }
    for (i = 0; i < n; i++) {
      for (var q, off, si = 0; si < SLACK.length; si++) { off = R + 3 + SLACK[si]; q = [P[i][0] - sd * D[i][1] * off, P[i][1] + sd * D[i][0] * off]; if (sc.solid(q[0], q[1], 9) >= LIFT) break; } hug[i] = !(ramp && i < ramp.n) && sd * D[i][0] > 0.35 && sc.floor(P[i][0], P[i][1]) - P[i][1] < HUG;
      if (!wide[i] || run0 && i * DS < run0 - 12 || sc.solid(q[0], q[1], 9) < LIFT) { flush(); continue; }
      if (tooNear(q, off)) { if (run.length && dist(run[run.length - 1].p, q) > 34) flush(); continue; }
      run.push({ i: i, p: q });
    }
    flush();
  });
  if (ramp) { if (!under) return null; lines.push(under); }
  return lines;
}
/* a line as it can be drawn: one whose ends come close to each other would be taken for a closed shape and filled, so it is drawn in two pieces, and the gap between them is too narrow for the ball. first: the piece at its beginning goes last */
function parted(l, first) {
  var g = DP.makeGeom(l); if (!g) return []; if (g.kind === 'line') return [l]; var len = DP.pathLen(l), a = [], b = [], s = 0; if (len < 160) return [];
  l = resample(l, 12); l.forEach(function (q, i) { if (i) s += dist(l[i - 1], q); if (s < len / 2 - 21) a.push(q); else if (s > len / 2 + 21) b.push(q); });
  a = parted(round(a), false); b = parted(round(b), false); return first ? b.concat(a) : a.concat(b);
}
/* ---- how the ball gets going ---- each gives one line or null: no room */
function cup(sc, P) {                                 // something behind the ball that stops it: an arc round its back
  var off = R + 3 + SLACK[1], d = dirAt(P, 0, 2), a0 = Math.atan2(d[0], -d[1]), l = [], best = [], i;                 // a0: direction of its right side
  for (i = 0; i <= 10; i++) { var a = a0 + Math.PI * i / 10, q = [P[0][0] + Math.cos(a) * off, P[0][1] + Math.sin(a) * off]; if (sc.solid(q[0], q[1], 9) >= LIFT) l.push(q); else { if (l.length > best.length) best = l; l = []; } }
  if (l.length > best.length) best = l; return best.length > 3 ? best : null;
}
function wedge(sc, b, h, fl) {                        // a slope pushed under a ball that lies still: it rolls off to the side h. A filled shape that stands on the ground: a line would be pressed flat by the ball, pins or not, and a flatter wedge right through the ground
  function g(x) { return sc.floor(x, b[1] - 4) - 2.5; }
  for (var back = 24; back >= 8; back -= 8) {
    var xa = b[0] + h * 32, xc = b[0] - h * back, a = [xa, g(xa)], e = [xc, g(xc)], c = [xc, a[1] - (32 + back) * 0.5]; if (Math.abs(a[1] - fl) > 12 || e[1] - c[1] < 16) continue;
    if ([c, [xc, (c[1] + e[1]) / 2], [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], e, a].every(function (q) { return sc.solid(q[0], q[1], 9) >= 2; }) && sc.solid((a[0] + e[0]) / 2, (a[1] + e[1]) / 2, 9) > 0.5) return [a, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], c, e, a.slice()];
  }
  return null;
}

/* a glass round the place p of a ball on the move: it bumps against its walls and comes to rest. In pieces where something solid is close (that does the same) -> lines, or null: no wall in front of the ball */
function glass(sc, p, vx) {
  var o = R + 5, q = [], run = [], out = [], i, h = vx < 0 ? -1 : 1, front = false;
  for (i = -44; i < 13; i += 7) q.push([p[0] - o, p[1] + i]); q.push([p[0] - o + 7, p[1] + o], [p[0], p[1] + o], [p[0] + o - 7, p[1] + o]); for (i = 12; i > -45; i -= 7) q.push([p[0] + o, p[1] + i]);
  function done() {
    run = trim(sc, run); if (run.length > 1 && DP.pathLen(run) >= 24) { out.push(run); if (run.some(function (a) { return a[0] === p[0] + h * o && a[1] > p[1] - 12; })) front = true; } run = [];
  }
  q.forEach(function (a) { if (sc.solid(a[0], a[1], 9) >= 4) run.push(a); else done(); }); done(); return front ? out : null;
}

/* ---- one try in a copy of the world ---- job. a.events: what is drawn and pressed, a.path: the way, a.wait: step from which on the ball is driven along it, a.calm: how long it may lie still before it is pressed, a.max, and what counts as reached besides the star:
   a.lag: so many steps later than possible the first, the second ... press comes, a.port: a portal, a.lift: lying still on this platform (a.slow: or rolling so slowly), a.edge: coming to the side of the platform a.ghost, a.rest: lying still anywhere (not before a.least steps; with a.off, the platform it was on: or still rolling at the end), a.stray: come to rest somewhere else after a good part of the way, a.roll: rolling to this side (-1, 1) and pushed a.kicks times. a.ghost: a platform that is not there (a first look: when does the ball come past?).
   -> { ok, why, steps, presses, far: how far along the way the ball came, snap: the state there, for the next leg, seen: [[step, height]] of the ball in the range of the platform that is not there } */
function* shoot(lv, snap, a) {
  var kit = DP.planKit, c0 = kit.ctl.steps, sim = new DP.Sim(lv, snap), P = a.path, n = P ? P.length : 0, s = 0, k = 0, i, ei = 0, presses = [], next0 = sim.next, port = sim.lastPort, far = 0, when = a.wait, rest = 0, still = 0, rolled = 0, kicks = a.kicks || 1, v, sp, want = [], seen = [], stray = 0, rope = sim.ropeSegCount() / 3, m = a.lift != null ? lv.movers[a.lift] : a.ghost != null ? lv.movers[a.ghost] : null, goal = a.lift != null || a.edge;
  function end(ok, why) { return { ok: ok, why: why, steps: s, simSteps: kit.ctl.steps - c0, presses: presses, far: far, bx: sim.bx, by: sim.by, got: sim.next, seen: seen, snap: ok && why !== 'star' && why !== 'edge' ? sim.snapshot() : null }; }
  if (n) { want[n - 1] = a.port ? 9 : 5; for (i = n - 2; i >= 0; i--) want[i] = clamp(want[i + 1] + (P[i][1] - P[i + 1][1]) * 0.6, a.fast && i > a.fast[0] - 24 && i <= a.fast[1] ? 64 : 16, 150); }        // speed (squared) that is needed to get up what is still to come, or across a gap without lines
  if (a.ghost != null) sim.movers[a.ghost].body.setActive(false);
  for (; s < a.max; s++) {
    if (kit.ctl.steps - c0 - s * rope > (a.roll ? 5200 : a.brief || 3200) + a.wait * 10 + far * 150) return end(false, 'dear');         // wedged in among crates every step costs a hundred times as much, and nothing comes of it
    while (ei < a.events.length && a.events[ei].t <= s) sim.apply(a.events[ei++]);
    v = sim.ball.getLinearVelocity(); sp = Math.hypot(v.x, v.y); rest = sp <= 0.5 ? rest + 1 : 0;
    if (n && s >= a.wait) {
      for (var bd = 1e9, bk = k, j = Math.max(0, k - 14); j < Math.min(n, k + 18); j++) { var q = Math.hypot(P[j][0] - sim.bx, P[j][1] - sim.by); if (q < bd) { bd = q; bk = j; } } k = bk;
      if (k > far) { far = k; when = s; }
      if (bd > 60 && !(goal && far > n - 12)) { if (!a.stray || far < 40 || far < n * 0.4) return end(false, 'off'); n = 0; stray = s; }
      if (sim.simT - sim.pressT >= 15 + (a.lag ? a.lag[presses.length] || 0 : 0) && presses.length < 120 && !(goal && far > n - 8)) {
        var d = dirAt(P, k, 2), al = v.x * d[0] + v.y * d[1];
        if (rest ? rest > a.calm || s === a.wait && a.calm < 9 : al > 0.4 * sp && al * al < want[k]) { sim.press(); presses.push(s); }
      }
      if (s - when > (a.lift != null && far > n - 12 ? 420 : 170)) { if (!a.stray || far < n - 16 || a.port) return end(false, 'stuck'); n = 0; stray = s; }        // right before the star: something lies there. Go on from here
    }
    if (a.roll && kicks && s >= rolled + 15 && v.x * a.roll > 0.55 && Math.abs(v.y) < 1.5 * Math.abs(v.x)) { sim.press(); presses.push(s); rolled = s; kicks--; }
    kit.tick(sim);
    if (sim.wrong) return end(false, 'wrong'); if (sim.dead()) return end(false, 'fall');
    if (sim.next > next0) { s++; return end(true, 'star'); }
    if (sim.lastPort !== port) { s++; return end(!!a.port, 'port'); }
    if (a.edge && Math.abs(sim.bx - m.cx) < m.hw + Math.abs(m.ax) + 2) { s++; return end(true, 'edge'); }
    if (a.ghost != null && Math.abs(sim.bx - m.cx) < m.hw + Math.abs(m.ax) + R + 2) seen.push([s, Math.round(sim.by)]);
    if (a.lift != null && s > a.wait) {
      var o = sim.movers[a.lift].body, p = o.getPosition(), u = o.getLinearVelocity(); v = sim.ball.getLinearVelocity(); if (sim.by > m.cy + Math.abs(m.ay) + 20 && Math.abs(sim.bx - m.cx) < m.hw + Math.abs(m.ax) + R) return end(false, 'below');
      still = Math.abs(sim.by + R + m.hh - p.y * S) < 2.5 && Math.abs(sim.bx - p.x * S) < m.hw + 6 && Math.hypot(v.x - u.x, v.y - u.y) < (a.slow || 0.12) ? still + 1 : 0; if (still > 9) { s++; return end(true, 'lift'); }
    }
    if (a.open && s + 1 >= a.max) { s++; return end(true, 'open'); }
    if (stray) { v = sim.ball.getLinearVelocity(); still = Math.hypot(v.x, v.y) < 0.12 ? still + 1 : 0; if (still > 9) { s++; return end(true, 'stray'); } if (s > stray + 240) return end(false, 'off'); }
    if (rolled && !kicks && s > rolled + 2) { s++; return end(sim.ball.getLinearVelocity().x * a.roll > 1.8, 'roll'); }
    if (a.rest && ei >= a.events.length && s >= (a.least || 0)) { v = sim.ball.getLinearVelocity(); still = Math.hypot(v.x, v.y) < 0.12 ? still + 1 : 0; if (still > 9) { s++; return end(true, 'rest'); } }
    if ((s & 3) === 3 && kit.now() > kit.ctl.deadline) yield;
  }
  v = sim.ball.getLinearVelocity(); return a.rest && a.off != null && Math.hypot(v.x, v.y) < 4 && Math.abs(v.y) < 0.5 ? end(true, 'late') : end(false, 'timeout');        // late: still rolling
}

/* ---- what is drawn, as events at step t ---- old drawings of the solver and everything in the way go first. A line that finds no place for its two pins is left out; null: the last one, which the ball starts from, is among them (must) */
function drawing(snap, sc, P, lines, t, must) {
  var tk = DP.trackKit, ev = [], pins = [], ok = true;
  snap.strokes.forEach(function (st) {
    var own = tk.drawn[tk.keyOf(st.geom)], c = Math.cos(st.a), s = Math.sin(st.a), q = st.geom.loc.map(function (l) { return [st.x + l[0] * c - l[1] * s, st.y + l[0] * s + l[1] * c]; }); if (st.geom.kind === 'poly') q.push(q[0]);
    if (own || P.some(function (p) { for (var i = 0; i + 1 < q.length; i++) if (DP.distSeg(p[0], p[1], q[i], q[i + 1]) < R + 14) return true; return false; })) tk.rub(snap, st.id, t, [], ev);
  });
  var rope = []; snap.ropes.forEach(function (r) { r.links.forEach(function (k) { if (k) rope.push([k.x, k.y]); }); });        // a pin on a piece of rope would be a hinge to it instead of being fixed
  function near(l, q) { for (var i = 0; i + 1 < l.length; i++) if (DP.distSeg(q[0], q[1], l[i], l[i + 1]) < 10) return true; return false; }
  function along(p, s) { for (var i = 1; i < p.length; i++) { var l = dist(p[i - 1], p[i]); if (s <= l) { var f = s / (l || 1); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]; } s -= l; } return p[p.length - 1].slice(); }
  lines.forEach(function (l, li) {
    var len = DP.pathLen(l), on = [], full = dist(l[0], l[l.length - 1]) < 1;          // a filled shape stands on the ground: one pin will do
    (full ? [[0.22, 0.27, 0.18, 0.32, 0.14], [0.44, 0.47, 0.41, 0.5, 0.38]] : [[0.2, 0.25, 0.15, 0.3, 0.1, 0.35, 0.05, 0.4, 0.45, 0], [0.8, 0.75, 0.85, 0.7, 0.9, 0.65, 0.95, 0.6, 0.55, 1]]).forEach(function (fs) {
      for (var i = 0; i < fs.length; i++) {           // not beside another pin, not on another line, and not on a crate (that would only join the two)
        var q = round([along(l, len * fs[i])])[0]; if (pins.some(function (p) { return dist(p, q) < 15; }) || rope.some(function (p) { return dist(p, q) < 18; }) || lines.some(function (m, mi) { return mi !== li && near(m, q); }) || sc.solid(q[0], q[1], 9) < (len < 70 ? 1 : 5.5) || len < 70 && sc.moving(q[0], q[1]) < 5.5) continue; on.push(q); pins.push(q); return;
      }
    });
    if (on.length < (full ? 1 : 2)) { pins.splice(pins.length - on.length, on.length); if (must && li === lines.length - 1) ok = false; return; }
    on.forEach(function (q) { snap.pins.forEach(function (p) { if (dist(q, [p.x, p.y]) < 15 && !tk.loose(ev, p)) ev.push({ t: t, type: 'unpin', x: p.x, y: p.y }); }); });
    on.forEach(function (q) { ev.push({ t: t, type: 'pin', x: q[0], y: q[1] }); }); ev.push({ t: t, type: 'stroke', raw: l });
  });
  return ok && pins.length > 1 && pins.length <= 38 ? ev : null;
}

/* ---- a lane through crates ---- they are light: a filled shape drawn into them pushes them aside. First a thin one along the way, then wider ones in its place; where the last one was the ball gets through, or nearly.
   Along the ground the crates are lifted. In pieces, because long bent shapes would cross themselves -> [shapes of the first step, of the second ...], or null: no crate beside the way */
var LANE = 28, GROW = [4, 15, LANE], LIFTS = [8, 22, 60], AT = 4;        // px to each side; thickness along the ground; steps between two of them
function lane(sc, P, props, b) {
  var n = P.length, D = P.map(function (_, i) { return dirAt(P, i, 2); }), first = Math.ceil((R + 5) / DS), runs = [], run = null, i;
  function room(p, nx, ny) { for (var t = LANE; t > 0; t -= 2) if (sc.solid(p[0] + nx * t, p[1] + ny * t, 9) >= 2.5 && Math.hypot(p[0] + nx * t - b[0], p[1] + ny * t - b[1]) > R + 4) { for (var u = t - 6; u > 0; u -= 6) if (sc.solid(p[0] + nx * u, p[1] + ny * u, 9) < 2.5) break; if (u <= 0) return t; } return 0; }
  for (i = first; i < n; i++) {
    var p = P[i], near = dist(p, b) > R + 6 && props.some(function (c) { return Math.abs(c.x - p[0]) < LANE + 20 && Math.hypot(c.x - p[0], c.y - p[1]) < LANE + 19; });
    if (near) { if (!run) runs.push(run = []); run.push(i); if (run.length > 22) run = null; } else run = null;
  }
  // up to the ceiling they need room: crates that are wedged between a line and a ceiling make every step dear from then on. There the ball has to push them along
  function jam(p) {
    var h = 0, t; for (t = LANE; t < 420 && sc.solid(p[0], p[1] - t, 9) > 3; t += 6); if (t >= 420) return false;
    props.forEach(function (c) { if (Math.abs(c.x - p[0]) < 14 && c.y < p[1] + 20 && c.y > p[1] - t) h += 28; }); return h > t - LANE;
  }
  runs = runs.filter(function (r) { return !r.some(function (i, k) { return k % 3 === 0 && sc.floor(P[i][0], P[i][1]) - P[i][1] < 20 && jam(P[i]); }); }); if (!runs.length) return null;
  return GROW.map(function (w, k) {
    var out = [];
    runs.forEach(function (r) {
      var a = [], b = []; if (r.length < 3) return;
      r.forEach(function (i) {
        var p = P[i], d = D[i], nx = -d[1], ny = d[0], x = room(p, nx, ny), y = room(p, -nx, -ny), s = Math.min(x, w), t = Math.min(y, w);        // to its right and to its left
        if (x < 20 && y > x) { s = x; t = Math.min(y, LANE, LIFTS[k] - x); } else if (y < 20 && x > y) { t = y; s = Math.min(x, LANE, LIFTS[k] - y); }
        var u = [p[0] + nx * s, p[1] + ny * s], v = [p[0] - nx * t, p[1] - ny * t];
        if (!a.length || (u[0] - a[a.length - 1][0]) * d[0] + (u[1] - a[a.length - 1][1]) * d[1] > 0.5) a.push(u); if (!b.length || (v[0] - b[b.length - 1][0]) * d[0] + (v[1] - b[b.length - 1][1]) * d[1] > 0.5) b.push(v);
      });
      if (a.length < 2 || b.length < 2) return; var q = round(a.concat(b.reverse())); q.push(q[0].slice()); var g = DP.makeGeom(q); if (g && g.kind === 'poly') out.push(q);
    });
    return out;
  });
}

/* the same way, but down on the ground wherever that is close below it: the crates go up, not the ball */
function grounded(sc, P, props) {                       // props: also deep down below a stack of these crates
  var n = P.length, i, most = props ? 5 : 2.5, off = P.map(function (p) { var f = sc.floor(p[0], p[1] - 4) - R - 0.5 - p[1]; return f < 76 || props && f < 220 && props.some(function (c) { return Math.abs(c.x - p[0]) < 30 && c.y > p[1] - 60 && c.y < p[1] + f + R; }) ? f : 0; });
  for (i = 1; i < n; i++) off[i] = Math.min(off[i], off[i - 1] + most); for (i = n - 2; i >= 0; i--) off[i] = Math.min(off[i], off[i + 1] + most);
  return resample(P.map(function (p, i) { return [p[0], p[1] + Math.max(0, off[i])]; }), DS);
}

/* what takes the ball off the rope: the level's rope is cut; a piece of it that still hangs on the ball (the player has cut it somewhere) is taken off, too, because a pin beside it would be a hinge on the rope -> events */
function untie(snap) {
  var b = snap.ball, ev = []; if (snap.rope) return [{ t: 0, type: 'cut' }];
  snap.ropes.forEach(function (r) {
    var l = r.level && r.links[r.links.length - 1]; if (!l || Math.hypot(l.x - b.x, l.y - b.y) > 16) return;
    var c = Math.cos(l.a), s = Math.sin(l.a), d = (b.x - l.x) * c + (b.y - l.y) * s > 0 ? 3 : -3, x = l.x + c * d, y = l.y + s * d; ev.push({ t: 0, type: 'swipe', p: [x + s * 7, y - c * 7], q: [x - s * 7, y + c * 7] });
  });
  return ev;
}

/* ---- platforms that go up and down ---- */
function height(m, t) { return m.cy + m.ay * Math.sin(m.w * t / 60 + m.ph) - m.hh - R; }        // of a ball that lies on it, at step t of the clock
function period(m) { return Math.ceil(2 * Math.PI / Math.abs(m.w) * 60); }
function upDown(m) { return !m.deadly && Math.abs(m.ay) > 20 && Math.abs(m.ax) < 12; }
function under(lv, snap) {                            // the one the ball lies on, or -1
  for (var i = 0; i < (lv.movers || []).length; i++) { var m = lv.movers[i], s = Math.sin(m.w * snap.simT / 60 + m.ph); if (upDown(m) && Math.abs(snap.ball.x - m.cx - m.ax * s) < m.hw + 6 && Math.abs(snap.ball.y - height(m, snap.simT)) < 4) return i; }
  return -1;
}
/* the steps to wait (0 .. one period) at which good(step) holds: the middle of every such stretch of time, and a bit before and after it; the first ones first */
function moments(m, good) {
  var out = [], T = period(m), from = -1, w, ok; if (T > 1500) return out;
  for (w = 0; w <= T; w += 4) { ok = good(w); if (ok && from < 0) from = w; if (from >= 0 && (!ok || w + 4 > T)) { var mid = (from + w) / 2, q = Math.min(24, (w - from) / 4); out.push(mid); if (q > 3) out.push(mid - q, mid + q); from = -1; } }
  return out.map(function (w) { return Math.round(w); });
}

/* the steps to wait for its turning points in the next period, upper ones first */
function turns(m, t) {
  var out = [], w, a, b; for (w = 3; w <= period(m) + 3; w++) { a = height(m, t + w) - height(m, t + w - 1); b = height(m, t + w + 1) - height(m, t + w); if (a <= 0 && b > 0) out.unshift(w); else if (a >= 0 && b < 0) out.push(w); } return out;
}

/* ---- the plan ---- best first over the places the ball can be brought to (nodes): where it is, where it comes to rest by itself or after a shove, platforms, the other side of portals */
function* pipe(lv, snap, running, opts, over) {
  var kit = DP.planKit, tk = DP.trackKit, pool = opts.pool, star = lv.stars[lv.order[snap.next]], to = [star.x, star.y], todo = [], nodes = [], skip = opts.attempt || 0;
  var lifts = [], others = []; (lv.movers || []).forEach(function (m, i) { if (upDown(m)) lifts.push(i); else others.push(m); });
  var bare = lv; if (others.length) { bare = Object.create(lv); bare.movers = lv.movers.filter(upDown); }        // the level with nothing but those that go up and down
  function roomy(sc) {                                // the same scene, but lines keep more distance from the range of a platform: the ball on it may stick out a little
    if (!lifts.length) return sc;
    return { floor: sc.floor, moving: sc.moving, solid: function (x, y, lim) { var d = sc.solid(x, y, lim); lifts.forEach(function (i) { var m = lv.movers[i], u = Math.abs(x - m.cx) - m.hw - Math.abs(m.ax), v = Math.abs(y - m.cy) - m.hh - Math.abs(m.ay); d = Math.min(d, (u <= 0 && v <= 0 ? Math.max(u, v) : Math.hypot(Math.max(u, 0), Math.max(v, 0))) - 6); }); return d; } };
  }
  function place(snap, t, events, cost, depth) {
    var sim = new DP.Sim(lv, snap), b = [sim.bx, sim.by], v = sim.ball.getLinearVelocity(), on = under(lv, snap), free = {}, sc = tk.scene(lv, snap), scenes = [], held = sc.solid(b[0], b[1] + R, 9) < 3;
    var o = { snap: snap, t: t, events: events, cost: cost, depth: depth, b: b, vx: v.x, sp: Math.hypot(v.x, v.y), on: on, bad: 0, rode: {}, done: {}, tried: {}, floor: held ? b[1] + R : sc.floor(b[0], b[1] - 4), ground: on < 0 && held, rest: tk.side(lv.stars, snap.got, b[0]), full: sc };
    function away(p) { var q = p.body.getPosition(), a = p.body.getAngle(), dx = b[0] - q.x * S, dy = b[1] - q.y * S, c = Math.cos(a), s = Math.sin(a); return p.kind === 'seesaw' ? 1e9 : Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - p.hw), Math.max(0, Math.abs(dy * c - dx * s) - p.hh)); }
    function beside(p) { return away(p) < 60; }
    if (on < 0 && !snap.rope && (o.sp < 0.3 || lv.dyn.length && snap.strokes.length)) { var s1 = new DP.Sim(lv, snap); for (var i = 0, c0 = kit.ctl.steps; i < 24; i++) kit.tick(s1); o.dear = (kit.ctl.steps - c0) / 24; o.lying = o.sp < 0.3 && Math.hypot(s1.bx - b[0], s1.by - b[1]) < 3; } else o.lying = on >= 0 && o.sp < 9;         // it does not only stand still for a moment (at the beginning of a level, at the top of a throw)
    o.heap = sim.props.some(beside);
    o.scene = function (thru) { return scenes[thru] = scenes[thru] || roomy(thru ? tk.scene(lv, snap, thru > 1 || beside) : sc); };
    o.space = function (kind, port) {                 // what the way may lead through, see KINDS
      var w = KINDS[kind].way, k = w + ' ' + port, s = sim; if (!free[k]) { if (w === 1) { s = Object.create(sim); s.props = sim.props.filter(function (p) { return !beside(p); }); } free[k] = DP.free(w === 4 ? bare : tk.swept(lv), { sim: s, next: sim.next, care: 5, soft: [[], [], ['props'], ['props', 'rotors'], []][w], throughPortals: !!port }); free[k].fields = {}; free[k].made = {}; }
      return free[k];
    };
    return o;
  }
  function push(c) { c.same = c.seen = 0; todo.push(c); }
  var air = null; function left(x, y) {               // px from a place to the star, about, over platforms and through crates and portals: what is still to come after a leg
    air = air || DP.free(lv, { sim: new DP.Sim(lv, snap), next: snap.next, care: 5, soft: ['movers', 'props', 'rotors'], throughPortals: true }).field(to, { clear: 17 }); var p = air.path(x, y); return p ? DP.pathLen(p) : dist([x, y], to) + 300;
  }
  /* where the ball hardly gets away from, however it is tried (bad), other places come first.
     A way that is the same as one that failed, up to the place where that one failed, will hardly do better. Looked at again when it is its turn -> true: it has to wait behind others now */
  function known(c) {
    var o = c.node, F = o && o.failed, before = c.same; if (!c.P || !F) return false;
    for (; c.seen < F.length; c.seen++) {
      var f = F[c.seen], n = Math.min(f.far + 8, f.P.length, c.P.length), i = 0; if (f.wait !== (c.wait || 0) || f.lift !== c.lift || (f.start === 'wedge' || f.start === 'turner' || c.start === 'wedge' || c.start === 'turner') && f.start !== c.start) continue;
      while (i < n && Math.abs(f.P[i][0] - c.P[i][0]) < 9 && Math.abs(f.P[i][1] - c.P[i][1]) < 9) i += 3; if (i >= n) c.same += f.all === !!c.set.all && f.thru === c.thru && f.start === c.start ? 150 : 70;
    }
    return c.same > before;
  }
  function rank(c) { return c.cost + c.same + (c.node || c.args[0]).bad * 10; }

  function field(f, goal, clear, from) {              // all the ways to a place (or only what is asked for from one place); several tries ask for the same
    var k = goal + '|' + clear + '|' + (from || ''); return f.fields[k] || (f.fields[k] = f.field(goal, { from: from, clear: clear, comfy: COMFY }));
  }
  /* the way that begins with a run-up to the side h -> { P: points, len, jump: it ends at a portal, ramp }, or null */
  function way(o, f, goal, h, r, ri) {
      var from = o.b, pts = [from], x = from[0] + h * r[0], y = from[1] + r[1], fl = o.full.floor(x, y - 30) - R - 1, n = Math.ceil(r[0] / 6), i; if (o.ground && Math.abs(r[1]) < 10 && Math.abs(fl - y) < 34) y = Math.min(y, fl); if (y > fl) y = fl;
      var ramp = null; if (r[2]) {
        var yb = o.floor - 25, x0 = from[0] + h * 6, head = [[from[0], yb], [x0, yb]], rad = 0, q0; while (rad < r[2] && [14, 30, 48].every(function (e) { q0 = x0 + h * (rad + 21); return q0 > 6 && q0 < (lv.w || DP.W) - 6 && o.full.solid(q0, o.floor - e, 9) >= LIFT; })) rad += 2;
        if (rad < (ri > 6 ? 20 : 42)) return null; for (i = 1; i <= 6; i++) head.push([x0 + h * rad * Math.sin(i * Math.PI / 12), yb - rad * (1 - Math.cos(i * Math.PI / 12))]);
        head = resample(head, DS); if (head.some(function (q) { return f.at(q[0], q[1]) < R - 2; })) return null; x = head[head.length - 1][0]; y = head[head.length - 1][1];
        var fl0 = o.floor - LIFT, lean = h !== o.rest; ramp = { h: h, n: head.length - 2, lean: lean, back: (lean ? [[from[0] - h * 17.5, fl0 - 11.6], [from[0] - h * 16, fl0 - 4.6]] : [[from[0] - h * 20, fl0]]) };
      } else for (i = 1; i <= n; i++) if (f.at(from[0] + (x - from[0]) * i / n, from[1] + (y - from[1]) * i / n) < R - 2) return null;
      if (ri) pts.push([x, y]); var p = goal.g.path(x, y); if (!p) return null; var jump = p.jumps, rest = 0; if (jump) { rest = DP.pathLen(p.slice(jump[0])); p = p.slice(0, jump[0]); }
      pts = pts.concat(p.slice(1)); if (pts.length < 2 || r[2] && pts.length < 3) return null;
      var P = r[2] ? head.slice(0, -3).concat(smooth(f, head.slice(-3).concat(pts.slice(2)))) : smooth(f, pts); if (goal.tail) P = resample(P.concat(goal.tail), DS); if (P.some(function (q) { return q[0] < R || q[0] > (lv.w || DP.W) - R; })) return null;
      return { P: P, len: DP.pathLen(P), left: rest || goal.left || 0, jump: !!jump, ramp: ramp };
  }
  /* where a way leads through the range of something that moves -> [first point, last point, period], or null */
  function crossing(P) {
    var a = -1, b = -1, T = 0; tk.swept(lv).movers.forEach(function (m) { if (upDown(m)) return; P.forEach(function (q, i) { if (Math.abs(q[0] - m.cx) > m.hw + Math.abs(m.ax) + R || Math.abs(q[1] - m.cy) > m.hh + Math.abs(m.ay) + R) return; if (a < 0 || i < a) { a = i; T = period(m); } if (i > b) b = i; }); });
    return a < 0 ? null : [a, b, T];
  }
  /* ways from the ball to a goal: goal.g: field of ways to it, goal.tail: points to add at the end, goal.key: its name */
  function ways(o, f, set, kind, goal, cost) {
    var from = o.b, hollow = o.ground && o.full.solid(from[0] + o.rest * 40, from[1] - 6, 20) < 14, through = KINDS[kind].lane;        // hollow: pressed to the wrong side it comes back by itself
    [o.rest, -o.rest].forEach(function (h) { (o.ground && pull(lv, from[0] + h * 40, from[1])[0] * h < -3 ? RUNUP.concat(WINDY) : RUNUP).forEach(function (r, ri) {
      if (!ri && h !== o.rest || r[1] > 0 && (o.ground || o.on >= 0) || r[2] && !o.ground) return;
      var k = goal.key + '|' + set.clear + '|' + h + '|' + ri, W = f.made[k]; if (W === undefined) W = f.made[k] = way(o, f, goal, h, r, ri); if (!W) return;
      if (through) {
        if (W.low === undefined) { W.low = null; [0, 1].forEach(function (deep) {
          if (W.low || deep && W.ramp) return; var Q = W.ramp ? W.P : grounded(o.scene(2), W.P, deep ? crates(o.snap) : null), L = o.lanes = o.lanes || [], shapes = lane(o.scene(2), Q, crates(o.snap), o.b);
          if (shapes && !L.some(function (q) { return q.every(function (a, i) { return i % 4 || i >= Q.length || dist(a, Q[i]) < 12; }); })) { L.push(Q); W.low = { P: Q, len: DP.pathLen(Q), left: W.left, jump: W.jump, ramp: W.ramp, shapes: shapes }; }
        }); }
        W = W.low; if (!W || W.open) return; W.open = true;         // first the lane alone. The way through it and its lines are worked out when it is seen where the crates have gone
        push({ node: o, idle: true, lane: goal.again, ahead: W.len + W.left, cost: cost + W.len + W.left + ri * 15, args: { events: opening(o, W), open: true, wait: 0, calm: 99, max: AT * W.shapes.length } }); return;
      }
      var over = kind === MOVING && crossing(W.P), waits = over && o.lying && over[2] <= 1500 ? [0, 0.25, 0.5, 0.75] : [0]; if (kind === MOVING && !over) return;
      var P = W.P, ramp = W.ramp, len = W.len, up = P[0][1] - P[Math.min(P.length - 1, 12)][1], d = dirAt(P, 0, 4), hd = Math.abs(d[0]) < 0.3 ? 0 : d[0] > 0 ? 1 : -1, against = hd && (o.lying ? hd !== o.rest : o.vx * hd < -0.5);
      var c = { node: o, P: P, set: set, kind: kind, thru: KINDS[kind].lines, port: W.jump || goal.port, hd: hd, ramp: ramp, ghost: goal.ghost, edge: goal.edge, kindOf: goal.gap ? 'X' : goal.edge != null ? 'B' : '', fast: goal.gap ? [P.length - Math.round((DP.pathLen(goal.tail) + goal.gap) / DS), P.length - Math.round(DP.pathLen(goal.tail) / DS)] : over ? over.slice(0, 2) : null, ahead: W.left }, base = cost + len + W.left + (ri < RUNUP.length ? ri * 15 : 0) + Math.max(0, up - 40) * (o.sp > 2 ? 2 : 8);
      (ramp ? [['ramp', 0]] : against && o.ground ? (r[0] < 46 ? [] : [['wedge', 20]]).concat([['turner', 60], ['cup', 250], ['none', hollow ? 40 : 400]]) : against ? [['cup', 60], ['none', 160]] : [['cup', 0], ['none', 8]]).forEach(function (q) {
        waits.forEach(function (w) { w = Math.round(w * (over ? over[2] : 0)); push(Object.assign({ start: q[0], wait: w, cost: base + q[1] + w / 3 }, c)); });
      });
    }); });
  }
  function opening(o, W) {                            // the shapes one after the other, each in the place of the one before
    var ev = [], id = o.snap.strokes.reduce(function (m, s) { return Math.max(m, s.id); }, 0) + 1, ids = [], t = 0;
    o.snap.strokes.forEach(function (st) { if (tk.drawn[tk.keyOf(st.geom)]) tk.rub(o.snap, st.id, 0, [], ev); });
    function away(at) { ids.forEach(function (i) { ev.push({ t: at, type: 'erase', id: i }); }); ids = []; }
    W.shapes.forEach(function (shapes) { away(t); shapes.forEach(function (q) { ev.push({ t: t, type: 'stroke', raw: q }); ids.push(id++); }); t += AT; }); away(t - 1); return ev;
  }
  /* under a platform that will come down on it (the pit is as deep as the platform is thick), the ball would be pressed into the ground: out of there at once, down a drawn wedge that is gone before the platform is back */
  function flee(o, i, cost) {
    var m = lv.movers[i], low = o.b[1] + R, back = 0, n = 0, id = o.snap.strokes.reduce(function (q, s) { return Math.max(q, s.id); }, 0) + 1, lone = sceneBut(m, o.snap); while (back < 400 && height(m, o.snap.simT + back) + R + 2 * m.hh < low - 60) back++; if (back < 40) return;
    [o.rest, -o.rest].forEach(function (h) {
      var x = o.b[0], fl; for (var d = 0; d < 2 * m.hw + 40; d += 2) { x = o.b[0] + h * d; fl = o.full.floor(x, low - 45); if (fl < low - 4) break; } if (!(fl < low - 4 && fl > low - 40) || Math.abs(o.full.floor(x + h * 30, low - 60) - fl) > 8) return;
      var xa = x - h * 5, xc = o.b[0] - h * 24, up = low - fl, k = clamp((28 - up) / Math.max(1, d), 0.08, 0.5), top = fl - 2.5 - k * Math.abs(xa - xc), y = low - 2.5, ev = drawing(o.snap, lone, [o.b], [round([[xa, y], [xa, fl - 2.5], [xc, top], [xc, y], [xa, y]])], 0, true); if (!ev) return;
      var off = Math.min(back - 5, 110), gone = [{ t: off, type: 'erase', id: id }]; ev.forEach(function (e) { if (e.type === 'pin') gone.push({ t: off, type: 'unpin', x: e.x, y: e.y }); });
      (h === o.rest ? [[4], [4, 19], [4, 19, 34], []] : [[]]).forEach(function (q) { push({ node: o, idle: true, ahead: o.ahead, cost: cost + n++ * 15, args: { events: untie(o.snap).concat(ev, q.map(function (t) { return { t: t, type: 'press' }; }), gone), rest: true, off: i, least: off + 5, wait: 0, calm: 4, max: 500 } }); });
    });
  }
  function sceneBut(m, snap) { var lone = Object.create(lv); lone.movers = lv.movers.filter(function (q) { return q !== m; }); return tk.scene(lone, snap); }        // the scene without this platform
  function open(o) {                                  // everything that can be done from here; the ways are worked out when it is their turn
    var kinds = [0].concat(o.heap ? [1, 2] : [], lv.dyn.length ? [3, 4] : [], lv.dyn.length && o.lying ? [LANES] : [], lv.rotors.length ? [BARS] : [], o.on < 0 && others.length ? [MOVING] : []), ahead = o.space(lv.dyn.length ? 3 : 0, lv.portals.length ? 1 : 0).field(to, { from: o.b, clear: 17 }).path(o.b[0], o.b[1]), i; ahead = ahead ? DP.pathLen(ahead) : left(o.b[0], o.b[1]) + (o.on < 0 ? 300 : 0); o.ahead = ahead;       // px from here to the star, about. 300: a platform on the way
    TRIES.forEach(function (set, si) { kinds.forEach(function (kind) {
      var cost = o.cost + set.cost + KINDS[kind].cost;
      if (set.tight) { if (lv.dyn.length && o.on < 0 && KINDS[kind].way !== 2 && KINDS[kind].way !== 3) push({ more: star1, args: [o, set, kind, cost], cost: cost + dist(o.b, to) }); return; }
      if (o.on >= 0) { push({ more: leave, args: [o, set, kind, cost], cost: cost }); return; }
      push({ more: star1, args: [o, set, kind, cost], cost: cost + dist(o.b, to) });
      if (si < 2 && o.depth < 4) lv.portals.forEach(function (p, pi) { [[p.a, p.b], [p.b, p.a]].forEach(function (e, ei) { var l = left(e[1].x + e[1].nx * 30, e[1].y + e[1].ny * 30); push({ more: enter, args: [o, e[0], pi + ' ' + ei, set, kind, cost + 300, l], cost: cost + 300 + l + dist(o.b, [e[0].x, e[0].y]) }); }); });
      if (o.lying && si % 2 === 0) lifts.forEach(function (i) { if (o.from !== i) push({ more: board, args: [o, i, set, kind, cost], cost: cost + ahead }); push({ more: cross, args: [o, i, set, kind, cost], cost: cost + ahead }); });
    }); });
    if (o.lying && o.on < 0) lifts.forEach(function (i) { var m = lv.movers[i]; if (Math.abs(o.b[0] - m.cx) < m.hw + Math.abs(m.ax) + R && o.b[1] > m.cy + Math.abs(m.ay) - m.hh - R + 4 && o.b[1] < m.cy + Math.abs(m.ay) + m.hh + 6) flee(o, i, o.cost + ahead - 300); });
    if (o.depth > (lifts.length > 1 ? 6 : 3)) return;              // two platforms one after the other take more legs
    if (!o.lying && o.on < 0) stops(o, ahead);
    if (o.on >= 0) { push({ more: hops, args: [o, o.cost + ahead + 200], cost: o.cost + ahead + 200 }); return; }
    var off = untie(o.snap); if (!o.lying || off.length) push({ node: o, idle: true, patient: true, ahead: ahead, cost: o.cost + ahead + (o.lying ? 0 : 200), args: { events: off, rest: true, least: off.length ? 40 : 0, wait: 0, calm: 4, max: 400 } });
    var own = [], jam = o.dear > 8; if ((o.lying || jam) && lv.dyn.length) o.snap.strokes.forEach(function (st) { if (tk.drawn[tk.keyOf(st.geom)]) tk.rub(o.snap, st.id, 0, [], own); });        // his own old lines away: crates that lean on them come to rest
    if (own.length && jam) o.bad = 40; if (own.length) push({ node: o, idle: true, ahead: ahead, cost: o.cost + (jam ? -400 : ahead + 120), args: { events: off.concat(own), rest: true, least: 50, wait: 0, calm: 4, max: 500 } });
    if (o.lying) push({ more: weights, args: [o, o.cost + ahead + (o.heap ? 150 : 400) + o.depth * 200], cost: o.cost + ahead + (o.heap ? 150 : 400) + o.depth * 200 });
    if (o.lying) for (i = 1; i < 5; i++) { for (var e = off.slice(), q = 0; q < i; q++) e.push({ t: q * 15, type: 'press' }); push({ node: o, idle: true, ahead: ahead, cost: o.cost + ahead + 300 + i * 60 + o.depth * 200, args: { events: e, rest: true, wait: 0, calm: 4, max: 400 } }); }
    if (o.heap && o.on < 0) [8, 16, 30, 50].forEach(function (n) { for (var e = off.slice(), q = 0; q < n; q++) e.push({ t: (off.length ? 30 : 0) + q * 15, type: 'press' }); push({ node: o, idle: true, ahead: ahead, cost: o.cost + ahead + 150 + n * 6 + o.depth * 200, args: { events: e, rest: true, wait: 0, calm: 4, max: n * 15 + 400 } }); });        // shoved again and again: the crates give way bit by bit
  }
  function stops(o, ahead) {                          // a ball on the move is caught a bit later on its way
    var sim = new DP.Sim(lv, o.snap), s = 0, r = untie(o.snap); r.forEach(function (e) { sim.apply(e); });
    [0, 12, 30, 60, 100].forEach(function (t, i) {
      for (; s < t; s++) kit.tick(sim); if (sim.dead() || sim.wrong || sim.next > o.snap.next) return; var v = sim.ball.getLinearVelocity(), p = [sim.bx, sim.by]; if (Math.hypot(v.x, v.y) < 0.4 || lifts.some(function (k) { var m = lv.movers[k]; return Math.abs(p[0] - m.cx) < m.hw + Math.abs(m.ax) + R + 8 && p[1] > m.cy - Math.abs(m.ay) - 30 && p[1] < m.cy + Math.abs(m.ay) + 40; })) return;
      var L = glass(o.scene(false), p, v.x), ev = L && L.length ? drawing(o.snap, o.full, [p], L.map(round), t, L.length < 2) : null; if (!ev) return;
      push({ node: o, idle: true, lines: L, ahead: ahead, cost: o.cost + ahead + 250 + i * 20 + Math.max(0, -v.y) * 20, args: { events: r.concat(ev), rest: true, least: r.length ? 40 : 0, wait: 0, calm: 4, max: t + 400 } });
    });
  }
  /* a drawn weight that falls: beside a ball in a heap of crates or against a wall it pushes the ball out to the side a press does not send it to; on the other end of a see-saw it throws the ball up */
  function weights(o, cost) {
    var h = -o.rest, n = 0; function drop(x, y, z, args) { if (o.full.solid(x, y - z / 2, z) < z * 0.7) return; push({ node: o, idle: true, heavy: true, ahead: o.ahead, cost: cost + n++ * 6, args: Object.assign({ events: untie(o.snap).concat([{ t: 0, type: 'stroke', raw: DP.box(x, y, z) }]), wait: 0, calm: 4 }, args) }); }
    lv.seesaws.forEach(function (w, i) {
      var p = o.snap.props[lv.dyn.length + i], c = Math.cos(p.a), s = Math.sin(p.a), u = (o.b[0] - p.x) * c + (o.b[1] - p.y) * s; if (Math.abs(u) > w.hw + 8 || Math.abs((o.b[1] - p.y) * c - (o.b[0] - p.x) * s) > w.hh + R + 6) return;
      [45, 70, 30, 100].forEach(function (z) { [60, 140, 240].forEach(function (up) { var e = -(u < 0 ? -1 : 1) * (w.hw - 12); drop(p.x + e * c, p.y + e * s - w.hh - up, z, { rest: true, least: 30, max: 500 }); }); });
    });
    var w = o.ground && wedge(o.scene(0), o.b, h, o.floor), ev = w && drawing(o.snap, o.full, [o.b], [round(w)], 0, true);
    if (ev) (o.heap ? [3, 5, 8] : [1, 2, 4]).forEach(function (k, ki) { push({ node: o, idle: true, heavy: true, ahead: o.ahead, cost: cost - 60 + ki * 20, args: { events: untie(o.snap).concat(ev), roll: h, kicks: k, wait: 0, calm: 99, max: 260 } }); });       // off a slope and out of the heap (or away from a wall, to have room for a run-up)
    if (w && !o.heap) cost += 600; if (o.ground) [45, 70, 30].forEach(function (z) { [-35, -50, -20, -8].forEach(function (dx) { [50, 90].forEach(function (up) { drop(o.b[0] + dx * h, o.b[1] - up, z, { roll: h, max: 170 }); }); }); });
  }
  function star1(o, set, kind, cost) {
    for (var port = 0; port < (lv.portals.length ? 2 : 1); port++) {
      var f = o.space(kind, port); if (set.tight && isFinite(field(f, to, 17, o.b).to(o.b[0], o.b[1]))) return; var g = field(f, to, set.clear, o.b); if (isFinite(g.to(o.b[0], o.b[1])) || g.path(o.b[0], o.b[1])) { ways(o, f, set, kind, { g: g, key: 'star', again: function (n, s, k, cost) { push({ more: star1, args: [n, s, k, cost], cost: cost + dist(n.b, to) }); } }, cost + port * 100); return; }
    }
  }
  function enter(o, p, name, set, kind, cost, l) {       // into a portal, whatever comes behind it
    var f = o.space(kind, 1), goal = [p.x, p.y], g = field(f, goal, set.clear, o.b); if (isFinite(g.to(o.b[0], o.b[1])) || g.path(o.b[0], o.b[1])) ways(o, f, set, kind, { g: g, key: 'port ' + name, port: true, left: l, again: function (n, s, k, cost) { push({ more: enter, args: [n, p, name, s, k, cost, l], cost: cost + l + dist(n.b, goal) }); } }, cost);
  }
  /* places beside the range of a platform from which a field of ways can be reached: { s: side, x, y, c: length of the way }. They are the middles of cells of the grid (10 px) */
  function beside(m, f, g, clear) {
    var ex = m.hw + Math.abs(m.ax), a = Math.abs(m.ay), top = m.cy - a - m.hh - R, list = [];
    [-1, 1].forEach(function (s) { var x = s * Math.ceil((s * m.cx + ex + clear) / 10) * 10; for (var y = Math.ceil((top - 14) / 10) * 10; y <= top + 2 * a + 2; y += 10) { if (f.at(x, y) < clear - 0.01) continue; var c = g.to(x, y); if (isFinite(c)) list.push({ s: s, x: x, y: y, c: c }); } }); return list;
  }
  function some(list, most, apart) {                  // the best ones that are not too close together
    var used = []; list.sort(function (p, q) { return p.c - q.c; }).forEach(function (e) { if (used.length < most && !used.some(function (u) { return u.s === e.s && Math.abs(u.y - e.y) < apart; })) used.push(e); }); return used;
  }
  function closer(set) { return TRIES[TRIES.indexOf(set) + 1]; }           // the same with less room, for a narrow door on the way
  /* up to a platform: ways to places beside its range, at every height it comes to. The first run finds out when the ball gets there; then it is known how long to wait */
  function board(o, mi, set, kind, cost) {
    var m = lv.movers[mi], f = o.space(kind, 0), list = beside(m, f, field(f, o.b, set.clear), set.clear); if (!list.length && set.clear === WIDE) { board(o, mi, closer(set), kind, cost + 40); return; }
    list.forEach(function (e) { e.c += Math.max(0, o.b[1] - e.y) * 2; });
    some(list, 3, 50).forEach(function (e) {
      ways(o, f, set, kind, { g: field(f, [e.x, e.y], set.clear, o.b), key: 'to ' + mi + ' ' + e.x + ' ' + e.y, tail: [[m.cx + e.s * (m.hw + 2), e.y + 2], [m.cx, e.y + 6]], ghost: mi, edge: true, left: left(m.cx, e.y), again: function (n, s, k, cost) { push({ more: board, args: [n, mi, s, k, cost], cost: cost + n.ahead }); } }, cost + 300 + Math.max(0, e.c - dist(o.b, [e.x, e.y])));
    });
  }
  /* across the range of a platform while it is somewhere else: no line can stand there, so the ball has to fly. It comes out a bit lower */
  function cross(o, mi, set, kind, cost) {
    var m = lv.movers[mi], wide = 2 * (m.hw + set.clear + 1), list = [], port, f, g;
    for (port = 0; port < (lv.portals.length ? 2 : 1) && !list.length; port++) {
      f = o.space(kind, port); g = field(f, to, set.clear); var there = beside(m, f, g, set.clear);
      if (there.length) beside(m, f, field(f, o.b, set.clear), set.clear).forEach(function (e) { there.forEach(function (q) { var d = q.y - e.y; if (q.s !== e.s && d >= 0 && d <= 80 && d % 20 === 0) list.push({ s: e.s, x: e.x, y: e.y, c: e.c + q.c + Math.max(0, o.b[1] - e.y) * 0.5 + Math.abs(d - wide * wide / 6000), out: q }); }); });
    }
    if (!list.length && set.clear === WIDE) { cross(o, mi, closer(set), kind, cost + 40); return; }
    some(list, 4, 30).forEach(function (e) {
      var q = e.out, p = g.path(q.x, q.y), jump = p && p.jumps; if (!p) return; if (jump) p = p.slice(0, jump[0]);
      ways(o, f, set, kind, { g: field(f, [e.x, e.y], set.clear, o.b), key: 'over ' + mi + ' ' + e.x + ' ' + e.y + ' ' + q.y, tail: smooth(f, p), ghost: mi, port: !!jump, gap: wide, again: function (n, s, k, cost) { push({ more: cross, args: [n, mi, s, k, cost], cost: cost + n.ahead }); } }, cost + 200 + Math.max(0, e.c - dist(o.b, [e.x, e.y])));
    });
  }
  /* down from a platform. A press sends the ball the way it moves: straight up while the platform rises, so it can be shot into a pipe that begins above the range. To the side it only goes where the platform turns round */
  function leave(o, set, kind, cost) {
    var m = lv.movers[o.on], ex = m.hw + Math.abs(m.ax), a = Math.abs(m.ay), top = m.cy - a - m.hh - R, t = o.snap.simT, up = [o.b[0], top - 44], f, g, p, jump, port;
    for (port = 0; port < (lv.portals.length ? 2 : 1) && !p; port++) { f = o.space(kind, port); if (f.at(up[0], up[1]) < R) break; g = field(f, to, set.clear, up); p = g.path(up[0], up[1]); }
    if (p) {
      jump = p.jumps; var rest = jump ? DP.pathLen(p.slice(jump[0])) : 0; if (jump) p = p.slice(0, jump[0]); p = smooth(f, [[o.b[0], top + 4]].concat(p));        // round the corner where it turns off
      [0.75, 0.5, 0.3, 0.9].forEach(function (q, qi) {
        var y = top + 2 * a * q; moments(m, function (w) { var h = height(m, t + w); return Math.abs(h - y) < a * 0.1 && height(m, t + w + 1) < h; }).slice(0, 1).forEach(function (w) {
          push({ node: o, P: resample([[o.b[0], height(m, t + w)]].concat(p), DS), set: set, thru: KINDS[kind].lines, port: !!jump, hd: 0, start: 'none', kindOf: 'U', wait: w, ahead: rest, cost: cost + DP.pathLen(p) + rest + w / 3 + qi * 30 });
        });
      });
    }
    for (port = 0, p = null; port < (lv.portals.length ? 2 : 1) && !p; port++) {
      f = o.space(kind, port); g = field(f, to, set.clear);
      some(beside(m, f, g, set.clear).filter(function (e) { return e.s === o.rest; }), 3, 24).forEach(function (e) {
        p = g.path(e.x, e.y); jump = p && p.jumps; var rest = jump ? DP.pathLen(p.slice(jump[0])) : 0, fl = o.full.floor(e.x, e.y), yb = fl - e.y < HUG ? fl - R : e.y; if (!p) return; if (jump) p = p.slice(0, jump[0]);
        var P = resample([[o.b[0], yb]].concat(smooth(f, [[m.cx + e.s * (ex - 8), yb], [e.x, yb]].concat(p))), DS);
        moments(m, function (w) { var h = height(m, t + w); return h > yb - 40 && h < yb + 3 && Math.abs(height(m, t + w + 1) - h) < 0.24; }).forEach(function (w, wi) {
          push({ node: o, P: P, set: set, thru: KINDS[kind].lines, port: !!jump, hd: e.s, start: 'none', kindOf: 'S', wait: w, ahead: rest, cost: cost + e.c + 60 + w / 3 + wi * 20 });
        });
      });
    }
  }
  /* pushed to the side where the platform turns round, the ball rolls across it while it goes down (up) again: it comes off at a height in between. How soon depends on the second press. Where it ends up is seen then */
  function hops(o, cost) {
    var m = lv.movers[o.on], t = o.snap.simT, low = m.cy + Math.abs(m.ay) + 10, rubs = []; o.snap.strokes.forEach(function (st) { if (tk.drawn[tk.keyOf(st.geom)]) tk.rub(o.snap, st.id, 0, [], rubs); });
    if ((o.b[0] - m.cx) * o.rest > 0) {               // to the side a press does not send it to: where the platform turns round at the top the ball runs into a steep line that sends it there, walls on both sides stop it
      var l = bumper(o, m), up = turns(m, t)[0], w0 = l && o.b[1] < l[0][1] + 60 ? turns(m, t).pop() : 0, back = l && drawing(o.snap, l.sc, [o.b], shaft(o, m, -o.rest, low, [], shaft(o, m, o.rest, low, [], [], l[0][1] + 34)).concat([l]), w0, true);
      if (back) { if (up < w0) up += period(m); push({ node: o, idle: true, ahead: o.ahead, cost: cost - 100 + up / 3, args: { events: back, lift: o.on, slow: 0.35, wait: up + 40, calm: 4, max: up + 500 } }); }
    }
    var side = (o.b[0] - m.cx) * o.rest < m.hw - 40 && drawing(o.snap, o.full, [o.b], shaft(o, m, o.rest, low, [], []), 0, false);        // one long wall there: only to the other side of the platform
    turns(m, t).forEach(function (w, wi) {
      if (side) push({ node: o, idle: true, ahead: o.ahead, cost: cost - 150 + wi * 40 + w / 3, args: { events: side.concat([{ t: w, type: 'press' }]), lift: o.on, wait: w + 25, calm: 4, max: w + 240 } });
      stoppers(o, m, height(m, t + w)).forEach(function (l, li) {
        var ev = drawing(o.snap, o.full, [o.b], [l], w, true); if (ev) push({ node: o, idle: true, ahead: o.ahead, cost: cost - 170 + wi * 40 + w / 3 + li * 30, args: { events: ev.concat([{ t: w, type: 'press' }]), rest: true, off: o.on, least: w + 40, wait: 0, calm: 4, max: w + 400 } });
      });
      [0, 15, 20, 26, 34, 45].forEach(function (g, gi) {
        push({ node: o, idle: true, ahead: o.ahead, cost: cost + w / 3 + gi * 12, args: { events: rubs.map(function (e) { return Object.assign({}, e, { t: w }); }).concat([{ t: w, type: 'press' }], g ? [{ t: w + g, type: 'press' }] : []), rest: true, off: o.on, least: w + 40, wait: 0, calm: 4, max: w + 500 } });
      });
    });
  }
  /* a line at 70 degrees above the side of the platform the ball is on: the last bit of the ride up presses the ball against it. It keeps clear of the platform itself -> [two points], .sc: the scene without this platform, or null */
  function bumper(o, m) {
    var s = o.rest, end = m.cy - Math.abs(m.ay) - m.hh, u = [-s * 0.342, -0.94], y, k, x, l;
    for (y = end + 18; y > end - 8; y -= 2) {
      l = [[o.b[0] + s * 16 - u[0] * 8, y - 5.8 - u[1] * 8], [o.b[0] + s * 16 + u[0] * 50, y - 5.8 + u[1] * 50]]; for (k = -26; k <= 50; k += 4) { x = l[0][0] + u[0] * (k + 8); if (Math.abs(x - m.cx) < m.hw + 5 && l[0][1] + u[1] * (k + 8) > end - 5) break; }
      if (k > 50) { l.sc = sceneBut(m, o.snap); return l; }
    }
    return null;
  }
  /* there is ground beside the platform where it turns round: a wall on it stops a ball that is pushed off there. The best one stands right before the range of the next platform: the ball can wait for that one then -> up to two lines */
  function stoppers(o, m, y) {
    var s = o.rest, e = m.cx + s * (m.hw + Math.abs(m.ax)), fl = o.full.floor(e + s * 20, y - 6), at = [e + s * 55, e + s * 95], q; if (!(Math.abs(fl - y - R) < 40)) return [];
    lifts.forEach(function (i) { var k = lv.movers[i], x = k.cx - s * (k.hw + Math.abs(k.ax) + 8); if ((x - e) * s > 2 * R + 6 && (x - e) * s < 150) at.unshift(x); });
    return at.filter(function (x) {
      for (q = 6; q <= 96; q += 10) if (o.full.solid(x, fl - q, 9) < LIFT) return false;
      for (q = 20; q < (x - e) * s; q += 10) if (Math.abs(o.full.floor(e + s * q, fl - 20) - fl) > 8) return false; return true;
    }).slice(0, 2).map(function (x) { return [[x, fl - 23], [x, fl - 78]]; });       // its thin end reaches 20 px further down
  }
  /* a wall beside the range of a platform, from the height `low` up to its upper end (or high), in pieces where something is in the way: what the ball bumps against and comes to rest at while it rides -> list with these lines added */
  function shaft(o, m, side, low, others, list, high) {
    var x = m.cx + side * (m.hw + Math.abs(m.ax) + 8), top = high || m.cy - Math.abs(m.ay) - m.hh - 40, run = [], out = [], y;
    function done() { run = trim(o.full, run); if (run.length > 5) out.push(round([run[0], run[run.length - 1]])); run = []; }
    for (y = low; y >= top; y -= 6) { if (o.full.solid(x, y, 9) >= LIFT && !others.some(function (l) { for (var i = 0; i + 1 < l.length; i++) if (DP.distSeg(x, y, l[i], l[i + 1]) < 12) return true; return false; })) run.push([x, y]); else done(); }
    done(); return list.concat(out.slice(0, 3));
  }

  function close(b) { return (lv.movers || []).filter(function (m) { return Math.abs(b[0] - m.cx) < m.hw + Math.abs(m.ax) + 160 && Math.abs(b[1] - m.cy) < Math.abs(m.ay) + 160; }); }      // what moves near this place
  function crates(snap) { return snap.props.slice(0, lv.dyn.length); }
  function lines(c) {                                 // what is drawn for a candidate -> lines, or null: no room for its beginning
    var o = c.node, sc = o.scene(c.thru), way = c.start !== 'wedge' ? c.P : c.P.map(function (p, i) { return [p[0], p[1] - Math.max(0, 18 - i * DS / 2)]; }), L = walls(sc, lv, way, c.set, c.start === 'wedge' ? 62 : 0, c.ramp), x = null; if (!L) return null;          // the ball lies higher on the wedge
    if (c.start === 'cup') x = cup(sc, c.P);
    else if (c.start === 'wedge') x = wedge(sc, o.b, c.hd, o.floor);
    else if (c.start === 'turner') x = tk.turner(sc, { pts: [o.b], sg: c.hd });
    if (!x && c.start !== 'none' && !c.ramp) return null; var solid = c.start === 'wedge'; if (x && !solid) L.push(x);
    var out = []; L.forEach(function (l, li) { parted(round(l.length > 3 ? tk.corners(sc, l) : l), li === L.length - 1 && !!x && !solid || !!c.ramp && li === L.length - 1).forEach(function (q) { out.push(q); }); }); L = out; if (solid) L.push(round(x));
    return L.length > 18 ? null : L;
  }
  function job(c) {                                   // -> its arguments, or null
    if (c.args) return c.args; var o = c.node, L = c.lines || (c.lines = lines(c)), w = c.wait || 0, ev = L && drawing(o.snap, o.full, c.P, L, w, c.start !== 'none'); if (!ev) return null;
    if (o.snap.rope) ev.push({ t: w, type: 'cut' });
    return c.args = { events: ev, path: round(c.P), lag: c.lag, wait: w, calm: c.start === 'wedge' || c.ramp && c.ramp.lean ? 50 : 4, max: w + 1600, port: c.port, lift: c.lift, edge: c.edge, ghost: c.ghost, fast: c.fast, brief: 1200, stray: c.ghost == null && c.lift == null && o.depth < 4 };
  }
  function* without(c, r) {                           // leave out the lines the ball does not need
    var most = Math.max(14000, 3 * r.simSteps * (snap.ropes.some(function (q) { return !q.level; }) ? 1 : 0));
    for (var i = c.lines.length - 1, n = 0, sum = 0; i >= 0 && n < 14 && sum + r.simSteps < most && !over(); i--, n++) {
      var d = Object.assign({}, c, { args: null, lines: c.lines.filter(function (_, k) { return k !== i; }) }); if (!job(d)) continue;
      var q = yield* kit.run(pool, lv, c.node.snap, 'pipe', d.args); sum += q.simSteps; if (q.ok && q.why === r.why && q.steps < r.steps + 60) { c = d; r = q; }
    }
    return { c: c, r: r };
  }
  function part(leg, r) { return { ok: true, kind: 'pipe', events: leg, result: { ok: true, steps: r.steps, got: r.got } }; }
  function own(events) { events.forEach(function (e) { if (e.type === 'stroke') tk.drawn[tk.keyOf(DP.makeGeom(e.raw))] = 1; }); }

  function played(c, r) {                             // what is drawn and the presses, in the order of time
    return c.args.events.concat(r.presses.map(function (k) { return { t: k, type: 'press' }; })).map(function (e, i) { return [e, i]; }).sort(function (a, b) { return a[0].t - b[0].t || a[1] - b[1]; }).map(function (e) { return e[0]; });
  }
  function joined(o, leg) { return o.events.concat(leg.map(function (e) { return Object.assign({}, e, { t: e.t + o.t }); })); }
  function* finish(c, r, o) {                         // the star is reached: all legs in one plan when that comes out the same, else the first one; the others are kept
    if (c.P) { var best = yield* without(c, r); c = best.c; r = best.r; }
    var leg = played(c, r), events = joined(o, leg), plan = part(leg, r); own(events);
    if (o !== root) { var f = yield* DP.jobs.rollout(lv, snap, { events: events, until: 'star', maxSteps: o.t + r.steps + 5 }); if (f.ok) return { ok: true, kind: 'pipe', events: events, result: { ok: true, steps: f.steps, got: f.got } }; }
    for (; o !== root; o = o.up) { kit.keep(lv, o.snap, opts.attempt || 0, plan); plan = o.plan; } return plan;
  }

  /* A ball that is driven up a narrow place often fails by a hair: with the same lines and presses that come a bit later here and there it gets through. When the search has gone on for long, half of the work goes into that:
     the tries that came some way take turns. One where it makes hardly any difference when the presses come is given up */
  var almost = [], queue = [], work = [0, 0], mine = 0, last = kit.now(), dice = DP.mulberry32((opts.attempt || 0) * 7919 + 1);        // work: steps for new tries, and for those
  function missed(c, r) {
    var q = c.of; if (q) { if (Math.abs(r.far - q.far) > 1) q.moved++; if (Math.abs(r.far - q.far) > 8) q.other++; return; }
    if (c.P && r.far > 5 && r.why !== 'dear') almost.push({ c: c, far: r.far, runs: 0, moved: 0, other: 0, left: c.cost - r.far * DS });
  }
  function again() {                                  // -> a candidate, or undefined
    var live = queue.length ? [] : almost.filter(function (q) { return q.runs < 5 || q.moved && q.runs < 12 || q.moved * 3 > q.runs && q.runs < 40 || q.other * 8 > q.runs; }).sort(function (a, b) { return a.left - b.left; }).slice(0, 30);
    for (var n = 0; n < 8 && live.length; n++) {
      var q = live.reduce(function (a, b) { return b.runs - 4 * b.other < a.runs - 4 * a.other ? b : a; }), lag = [0, 0, 0, 0, 0, 0, 0, 0], k = 1 + Math.floor(dice() * 3), c; q.runs++;
      while (k--) lag[Math.floor(dice() * 8)] = 1 + Math.floor(dice() * 9); c = Object.assign({}, q.c, { of: q, lag: lag, args: null }); if (job(c)) queue.push(c);
    }
    return queue.shift();
  }

  var root = place(snap, 0, [], 0, 0), spare = null; nodes.push(root); open(root);
  while ((todo.length || almost.length) && !over() && !(spare && kit.now() > spare[3] + 2500)) {
    var c = null, now = kit.now(); mine += Math.min(now - last, 250); last = now; if (!todo.length || mine > LATE && work[1] <= work[0]) c = again();
    if (!c && !todo.length) break;
    if (!c) { for (var i = 1, at = 0, low = rank(todo[0]), k; i < todo.length; i++) { k = rank(todo[i]); if (k < low) { low = k; at = i; } } c = todo.splice(at, 1)[0]; }
    var o = c.node; if (kit.late()) yield;
    if (c.more) { c.more.apply(null, c.args); continue; }
    if (c.kindOf === 'B' && o.done[(c.lift != null ? c.lift : c.ghost) + ' ' + (c.P[0][0] < lv.movers[c.lift != null ? c.lift : c.ghost].cx)]) continue;
    if (!c.of && known(c)) { todo.push(c); continue; }
    var args = job(c), key = args && JSON.stringify(args); if (!args || o.tried[key]) continue; o.tried[key] = 1;         // several kinds of ways often lead to the very same drawing
    if (pool) kit.hint(pool, [c].concat(queue, todo.slice().sort(function (a, b) { return rank(a) - rank(b); }).slice(0, 12).filter(function (q) { return !q.more && q.node === o && (q.args || kit.now() < kit.ctl.deadline && job(q)); })), function (q) { return { S: q.node.snap, name: 'pipe', args: q.args }; });
    var r = yield* kit.run(pool, lv, o.snap, 'pipe', args); work[c.of ? 1 : 0] += r.simSteps;
    if (opts.log) opts.log.push({ why: r.why, k: r.far, n: c.P ? c.P.length : 1, cost: Math.round(c.cost), set: c.set, start: c.idle ? (c.heavy ? 'weight ' : c.lines ? 'catch ' : 'idle ') + args.events.length : (c.kindOf || '') + c.start + ' ' + c.hd, wait: args.wait, again: c.of ? c.of.runs + 'x ' + c.of.other : '', depth: o.depth, kind: c.kind, price: r.simSteps, v: r.snap && [Math.round(r.snap.ball.vx), Math.round(r.snap.ball.vy), +(r.snap.ball.w || 0).toFixed(1)], snap: opts.keep && o.snap, events: opts.keep && args.events, presses: opts.keep && r.presses, lines: c.lines || [], path: args.path || [o.b], bx: r.bx, by: r.by, ok: r.ok, steps: r.steps });
    if (!r.ok || r.why === 'stray') {
      missed(c, r);
      if (!(r.far > 14)) o.bad += r.why === 'dear' ? 4 : 1; if (c.P) (o.failed = o.failed || []).push({ P: c.P, far: r.far || 0, wait: c.wait || 0, lift: c.lift, start: c.start, all: !!c.set.all, thru: c.thru });
      if (r.why === 'dear' && args.brief && !c.of) push(Object.assign({}, c, { cost: c.cost + 300, args: Object.assign({}, args, { brief: 0 }) }));         // nine good tries out of ten are cheap: the dear ones get their full time only when nothing better is left
      if (r.why === 'timeout' && c.patient) push(Object.assign({}, c, { patient: false, cost: c.cost + 100, args: Object.assign({}, args, { max: 1300 }) }));        // swinging at the bottom of a hole takes long to come to rest
      if (!r.ok) continue;
      c = Object.assign({}, c, { cost: c.cost - DP.pathLen(c.P.slice(0, r.far)) + 200, ahead: 0 });
    }
    // the ball is through a portal or on a platform now: further tries for the same are hardly worth anything
    if (r.why === 'port') {
      todo.forEach(function (q) { if (q.node === o && q.port) q.cost += 500; }); almost = almost.filter(function (q) { return !q.c.port; }); var clock = close([r.bx, r.by])[0];        // a platform beside the exit: the ball has to come out at the right time
      if (clock && o.lying && !c.timed) [0.25, 0.5, 0.75].forEach(function (q) { var w = Math.round(q * period(clock)); if (w < 600) push(Object.assign({}, c, { timed: true, args: null, wait: (c.wait || 0) + w, cost: c.cost + 60 + w / 3 })); });
    }
    if (c.lift != null) { var bk = c.lift + ' ' + (c.P[0][0] < lv.movers[c.lift].cx), many = o.rode[bk] = (o.rode[bk] || 0) + 1; todo.forEach(function (q) { if (q.node === o && (q.lift === c.lift || q.kindOf === 'B' && q.ghost === c.lift)) q.cost += 500; }); if (many > 3) o.done[bk] = 1; }
    if (c.ghost != null) {                            // a first look without the platform: now it is known when the ball comes past, and so how long it has to wait
      var m = lv.movers[c.ghost], t0 = o.snap.simT, sd = c.P[0][0] < m.cx ? -1 : 1, d = { args: null, ghost: null }, y = r.by, n = r.steps, seen = r.seen, when;
      if (c.edge) {                                   // the platform has to be there. Walls on both sides of it stop the ball
        d.edge = false; d.lift = c.ghost; d.lines = shaft(o, m, sd, y - 48, c.lines, shaft(o, m, -sd, y + 26, c.lines, c.lines));
        when = moments(m, function (w) { var h = height(m, t0 + w + n + 6); return h > y - 3 && h < y + 34; });
      } else when = moments(m, function (w) { return seen.every(function (q) { var h = height(m, t0 + w + q[0]); return h > q[1] - 1 || h < q[1] - 2 * m.hh - 2 * R - 4; }); });        // it has to be below the ball or well above it
      when.forEach(function (w, wi) { push(Object.assign({}, c, d, { wait: w, cost: c.cost + w / 3 + wi * 20 - 200 })); });
      continue;
    }
    if (r.why === 'star' && skip > 0) { skip--; spare = spare || [c, r, o, kit.now()]; continue; }        // that did not work the last time: another one, if there is one soon
    if (r.why === 'star') return yield* finish(c, r, o);
    if (c.P && r.why !== 'stray') { var best = yield* without(c, r); c = best.c; r = best.r; }
    var t = o.t, leg = played(c, r), events = joined(o, leg);
    if (r.why === 'open') {                           // a lane through the crates
      own(events); var n2 = place(r.snap, t + r.steps, events, c.cost - c.ahead + 40, o.depth); n2.from = o.from; n2.up = o; n2.plan = part(leg, r); n2.ahead = c.ahead; nodes.push(n2);
      [TRIES[3], TRIES[2]].forEach(function (s, si) { [0, 1].forEach(function (k) { c.lane(n2, s, k, n2.cost + si * 40 + KINDS[k].cost); }); }); continue;
    }
    // the same place once more? A ball on the move has to have the same speed, too. One that was caught between lines is worse off than a free one
    var b = [r.snap.ball.x, r.snap.ball.y], u = r.snap.ball, near = close(b), moves = Math.hypot(u.vx, u.vy) > 0.3 * S, on = under(lv, r.snap), held = !!(c.idle && c.lines); if (o.depth > (lifts.length > 1 ? 8 : 5) || nodes.some(function (n) { return n.on === on && (held || !n.held) && (on >= 0 ? Math.abs(n.b[0] - b[0]) < 6 : r.why === 'late' ? n.sp > 0.3 && dist(n.b, b) < 60 : dist(n.b, b) < 6 && (moves ? Math.hypot(n.snap.ball.vx - u.vx, n.snap.ball.vy - u.vy) < 0.4 * S && !near.some(function (m) { var q = Math.abs(r.snap.simT - n.snap.simT) / period(m) % 1; return q > 0.12 && q < 0.88; }) : n.lying)); })) continue;
    own(events); var crowd = on < 0 && !moves ? nodes.filter(function (n) { return n.lying && n.on < 0 && Math.abs(n.b[0] - b[0]) < 60 && Math.abs(n.b[1] - b[1]) < 12; }).length : 0;        // places close to each other on the same floor are much the same
    var n1 = place(r.snap, t + r.steps, events, c.cost - (c.ahead || 0) + 100 + Math.min(crowd, 6) * 120, o.depth + (c.idle && !args.events.length ? 0 : 1));        // to wait is no leg
    n1.from = o.on; n1.up = o; n1.held = held; n1.plan = part(leg, r); nodes.push(n1); open(n1);
  }
  return spare ? yield* finish(spare[0], spare[1], spare[2]) : null;
}
DP.jobs = DP.jobs || {}; DP.jobs.pipe = shoot; DP.pipe = pipe;
})();
