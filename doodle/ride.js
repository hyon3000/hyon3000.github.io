/* Doodle - auto-solver, the usual way to a star: one drawn line on two pins, the ground as it is, and presses on the ball.
   DP.ride plans the way to the NEXT star from wherever the ball is. It looks for ways through the free space on which the ball never has to go back (a "leg": to the right or to the left,
   up, level or down), bends each one into a smooth curve and draws a line under it where the ground does not carry the ball. Behind a steep drop it may put a wall that stops the ball,
   and where no way is good it tries short bent lines that throw the ball. Every idea is thought through first (guess: a bead on a wire, flights: exact arithmetic for the ball in the air);
   the ones that should work come first, and then the ball runs in a copy of the world.
   Presses are given inside that run, when the ball is too slow for what lies ahead. Where a way turns round, the next leg is planned from the ball's state at that point.
   All tries wait in one list, the most natural one first (few and short lines, few presses, no turns); the first good one ends the search. */
(function () {
'use strict';
var DP = window.DP, R = DP.BALL_R;
var OFF = R + 3.4, LIFT = 4.6, CLEAR = OFF + LIFT;   // from the ball's centre to the middle of the line it rolls on; how far that line stays off solid things (one that touches them is pushed off its pins)
var DS = 8;                                         // distance between two points of a curve

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function resample(p) {
  var out = [p[0].slice()], acc = 0, i;
  for (i = 1; i < p.length; i++) {
    var a = p[i - 1], b = p[i], l = dist(a, b), t = DS - acc; if (l < 1e-9) continue;
    for (; t <= l; t += DS) out.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]);
    acc = l - (t - DS);
  }
  var e = p[p.length - 1]; if (out.length < 2 || dist(e, out[out.length - 1]) > DS * 0.4) out.push(e.slice()); else out[out.length - 1] = e.slice();
  return out;
}
function along(p, s) { for (var i = 1; i < p.length; i++) { var l = dist(p[i - 1], p[i]); if (s <= l) { var f = s / (l || 1); return [Math.round((p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f) * 100) / 100, Math.round((p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f) * 100) / 100]; } s -= l; } return p[p.length - 1].slice(); }        // the point s px along a line
function dirAt(p, i, w) { var a = p[Math.max(0, i - w)], b = p[Math.min(p.length - 1, i + w)], l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
function under(p, i, sg) { var d = dirAt(p, i, 1); return [p[i][0] - sg * d[1] * OFF, p[i][1] + sg * d[0] * OFF]; }       // the point of the line that carries the ball at p[i], going to the side sg

/* ---- the scene ---- what is solid now, where the ball can roll; the same for all tries for one star */
var last = null;
/* A platform that moves slantwise sweeps a narrow band only. For ways and lines it stands there as a row of small boxes: the one box round its whole way would shut places it never comes to -> the level with such platforms */
var sweptOf = null, sweptLv = null;
function swept(lv) {
  if (sweptOf === lv) return sweptLv; sweptOf = lv; sweptLv = lv; var list = [], slant = false;
  (lv.movers || []).forEach(function (m) {
    var n = Math.max(1, Math.round(Math.min(Math.abs(m.ax), Math.abs(m.ay)) / 6)); if (n > 1) slant = true;
    for (var i = 0; i < n; i++) { var t = (2 * i + 1) / n - 1; list.push(n > 1 ? Object.assign({}, m, { cx: m.cx + m.ax * t, cy: m.cy + m.ay * t, ax: m.ax / n, ay: m.ay / n }) : m); }
  });
  if (slant) { sweptLv = Object.create(lv); sweptLv.movers = list; } return sweptLv;
}
function scene(lv, snap, bare) {                    // bare: crates and dominoes do not count (a line may be drawn right through them: they are light and give way); bare(p): only those do not count
  var key = snap.next + JSON.stringify(snap.props.map(function (p) { return [Math.round(p.x), Math.round(p.y), Math.round(p.a * 50)]; })) + (snap.gates ? JSON.stringify(snap.gates) : '');
  if (!bare && last && last.lv === lv && last.key === key) return last;
  var sim = new DP.Sim(lv, snap), out = function (p) { return p.kind !== 'seesaw' && (typeof bare === 'function' ? bare(p) : !!bare); }; sim.props = sim.props.filter(function (p) { return !out(p); });
  var F = DP.free(swept(lv), { sim: sim, soft: [], throughPortals: true }), boxes = [], edges = [], COL = 50, REACH = 60, wide = lv.w || DP.W, sc;
  // the outline of the ground: [ax, ay, bx, by, is it the surface, lower side of the rock below it], sorted into columns; rock that ends somewhere has a lower side and ends, too
  function rim(a, b, surface, low) { var e = [a[0], a[1], b[0], b[1], surface, low]; for (var k = Math.max(0, Math.floor((Math.min(a[0], b[0]) - REACH) / COL)); k <= Math.floor((Math.max(a[0], b[0]) + REACH) / COL); k++) (edges[k] = edges[k] || []).push(e); }
  lv.chains.forEach(function (c) {
    var p = c.pts, i, n = p.length - 1; for (i = 0; i < n; i++) rim(p[i], p[i + 1], true, c.bottom == null ? Infinity : c.bottom); if (c.bottom == null) return;
    var l = [p[0][0], c.bottom], r = [p[n][0], c.bottom]; rim(l, r); if (Math.min(l[0], r[0]) > 1) rim(l[0] < r[0] ? p[0] : p[n], l[0] < r[0] ? l : r); if (Math.max(l[0], r[0]) < wide - 1) rim(l[0] < r[0] ? p[n] : p[0], l[0] < r[0] ? r : l);
  });
  function box(cx, cy, hw, hh, a, moves) { boxes.push({ x: cx, y: cy, hw: hw, hh: hh, c: Math.cos(a || 0), s: Math.sin(a || 0), r: Math.hypot(hw, hh), moves: moves }); }
  lv.boxes.concat(lv.springs || []).forEach(function (b) { box(b.cx, b.cy, b.hw, b.hh, b.a); });
  (lv.gates || []).forEach(function (g, i) { if (!(sim.gates && sim.gates[i].open)) box(g.cx, g.cy, g.hw, g.hh); });
  (swept(lv).movers || []).forEach(function (m) { box(m.cx, m.cy, m.hw + Math.abs(m.ax), m.hh + Math.abs(m.ay), 0, true); });
  sim.props.forEach(function (p) { var q = p.body.getPosition(); box(q.x * DP.S, q.y * DP.S, p.hw, p.hh, p.body.getAngle(), true); });
  function buried(x, y) {                           // really inside the ground (or the spikes)? The grid is too coarse for that: beside a steep wall it is wrong by up to a cell
    var list = edges[Math.floor(x / COL)] || [], i, e; for (i = 0; i < list.length; i++) { e = list[i]; if (e[4] && y < e[5] && x >= Math.min(e[0], e[2]) && x <= Math.max(e[0], e[2]) && (e[0] === e[2] ? y >= Math.max(e[1], e[3]) : y >= e[1] + (e[3] - e[1]) * (x - e[0]) / (e[2] - e[0]))) return true; }
    return lv.spikes.some(function (s) { return x > s.x0 - 4 && x < s.x1 + 4 && y > s.top - 4 && y < s.y + 4; });
  }
  function solid(x, y, lim) {                       // exact distance to the nearest thing a drawn line must not touch, at most lim (<= REACH); negative inside
    if (!isFinite(y)) return -1; var d = Math.min(lim, x, wide - x), near = F.at(x, y), i, q; if (near < -2 && buried(x, y)) return near; if (near > lim + 8) return d;
    var list = edges[Math.floor(x / COL)] || [];
    for (i = 0; i < list.length; i++) { var e = list[i]; if (x < Math.max(e[0], e[2]) + d && x > Math.min(e[0], e[2]) - d && y < Math.max(e[1], e[3]) + d && y > Math.min(e[1], e[3]) - d) { var ex = e[2] - e[0], ey = e[3] - e[1], l2 = ex * ex + ey * ey, t = l2 < 1e-9 ? 0 : clamp(((x - e[0]) * ex + (y - e[1]) * ey) / l2, 0, 1); ex = x - e[0] - t * ex; ey = y - e[1] - t * ey; q = Math.sqrt(ex * ex + ey * ey); if (q < d) d = q; } }
    for (i = 0; i < boxes.length; i++) {
      var b = boxes[i], dx = x - b.x, dy = y - b.y; if (dx * dx + dy * dy > (b.r + d) * (b.r + d)) continue;
      var u = Math.abs(dx * b.c + dy * b.s) - b.hw, v = Math.abs(dy * b.c - dx * b.s) - b.hh; q = u <= 0 && v <= 0 ? Math.max(u, v) : Math.hypot(Math.max(u, 0), Math.max(v, 0)); if (q < d) d = q;
    }
    for (i = 0; i < lv.rotors.length; i++) { var o = lv.rotors[i]; q = Math.hypot(x - o.cx, y - o.cy) - o.r - 5; if (q < d) d = q; }
    return d;
  }
  function moving(x, y) {                           // distance to the nearest thing that moves or can be moved (a pin there would join a line to it instead of holding it)
    var d = 1e9; boxes.forEach(function (b) { if (!b.moves) return; var dx = x - b.x, dy = y - b.y, u = Math.abs(dx * b.c + dy * b.s) - b.hw, v = Math.abs(dy * b.c - dx * b.s) - b.hh; d = Math.min(d, u <= 0 && v <= 0 ? Math.max(u, v) : Math.hypot(Math.max(u, 0), Math.max(v, 0))); });
    lv.rotors.forEach(function (o) { d = Math.min(d, Math.hypot(x - o.cx, y - o.cy) - o.r); }); return d;
  }
  function floor(x, y) {                            // height of the nearest ground, fixed block or shut door below (x, y) that the ball can roll on, or Infinity
    var best = Infinity, i, list = edges[Math.floor(x / COL)] || [];
    function edge(ax, ay, bx, by) { if (ax > bx) { edge(bx, by, ax, ay); return; } if (x < ax || x > bx || bx - ax < 1 || Math.abs(by - ay) > 1.2 * (bx - ax)) return; var f = ay + (by - ay) * (x - ax) / (bx - ax); if (f >= y && f < best) best = f; }
    for (i = 0; i < list.length; i++) if (list[i][4]) edge(list[i][0], list[i][1], list[i][2], list[i][3]);
    lv.boxes.forEach(function (b) { if (Math.abs(x - b.cx) > b.hw + b.hh) return; var c = Math.cos(b.a), s = Math.sin(b.a); edge(b.cx - b.hw * c + b.hh * s, b.cy - b.hw * s - b.hh * c, b.cx + b.hw * c + b.hh * s, b.cy + b.hw * s - b.hh * c); });
    (lv.gates || []).forEach(function (g, i) { if (!(sim.gates && sim.gates[i].open)) edge(g.cx - g.hw, g.cy - g.hh, g.cx + g.hw, g.cy - g.hh); });        // a trapdoor that is shut
    return best;
  }
  var fly = null, star = lv.stars[lv.order[snap.next]], known = {}, later = lv.stars.filter(function (z, i) { return z !== star && !snap.got[i]; });
  sc = { lv: lv, key: key, star: star, later: later, portals: lv.portals, F: F, solid: solid, moving: moving, floor: floor, fly: function (ball, most) { fly = fly || flights(sc, lv, [star.x, star.y]); return fly(ball, most); },
    flyish: function (b) { var k = Math.round(b.x / 4) + ',' + Math.round(b.y / 4) + ',' + Math.round(b.vx * 4) + ',' + Math.round(b.vy * 4) + ',' + Math.round(b.wait / 4); if (known[k] === undefined) known[k] = sc.fly(b, 300); return known[k]; } };       // for a guess the flight from nearly the same state will do
  if (!bare) last = sc; return sc;
}

/* ---- which way ---- shortest ways to a point over the grid; every way is a row of legs. o.hug: price of a way close above the ground (1 = as in the air), o.comfy: distance that is kept if possible, o.turn, o.up: price of a turn and of a px of climbing */
function ways(sc, to, o) {
  var C = sc.F.C, X0 = sc.F.x0, Y0 = sc.F.y0, NX = sc.F.nx, NY = sc.F.ny, N = NX * NY, d = sc.F.d, hug = new Uint8Array(N), g = new Float64Array(2 * N).fill(Infinity), prev = new Int32Array(2 * N).fill(-1), done = new Uint8Array(2 * N), mouth = new Uint8Array(N), heap = new DP.Heap(), ports = [], i, j, k, q;
  for (i = 0; i < NX; i++) for (j = 0; j < NY; j++) { var f = sc.floor(X0 + i * C, Y0 + j * C); if (f === Infinity) break; while (Y0 + j * C < f - 32) j++; for (; j < NY && Y0 + j * C <= f - 10; j++) hug[j * NX + i] = 1; }
  function cell(p) { return clamp(Math.round((p[1] - Y0) / C), 0, NY - 1) * NX + clamp(Math.round((p[0] - X0) / C), 0, NX - 1); }
  function mid(q) { return [X0 + (q % NX) * C, Y0 + ((q / NX) | 0) * C]; }
  function push(n, v, p) { g[n] = v; prev[n] = p; heap.push(n, v); }
  function open(q) { return d[q] >= CLEAR || (d[q] >= R - 6 && dist(mid(q), to) < 40); }
  function price(q) { return (1 + (d[q] < o.comfy ? (o.comfy - d[q]) / o.comfy * 1.2 : 0)) * (hug[q] ? o.hug : 1) * (mouth[q] || 1); }
  sc.portals.forEach(function (p) {
    [[p.a, p.b], [p.b, p.a]].forEach(function (e) { ports.push({ at: [e[0].x, e[0].y], from: cell([e[0].x, e[0].y]), to: 2 * cell([e[1].x + e[1].nx * 30, e[1].y]) + (e[1].nx > 0 ? 0 : 1) }); });
    [p.a, p.b].forEach(function (e) { for (var q = cell([e.x, e.y]), a = -3; a <= 3; a++) for (var b = -3; b <= 3; b++) if (d[q + a + b * NX]) mouth[q + a + b * NX] = 4; });
  });
  k = cell(to); push(2 * k, 0, -1); push(2 * k + 1, 0, -1);         // node: 2 * cell + side of the leg (0: to the right, 1: to the left)
  function go(count) {                              // so many steps of the search; only as far as somebody asks
   while (heap.items.length && count--) {
    var n = heap.pop(); if (done[n]) continue; done[n] = 1; q = n >> 1;
    var sg = n & 1 ? -1 : 1, v = g[n];
    if (v + o.turn < g[n ^ 1] && d[q] >= 40) push(n ^ 1, v + o.turn, n);
    ports.forEach(function (p) { if (p.to === n) [2 * p.from, 2 * p.from + 1].forEach(function (m) { if (v + 60 < g[m]) push(m, v + 60, n); }); });
    for (var a = 0; a <= 1; a++) for (var b = -1; b <= 1; b++) {
      if (!a && !b) continue; i = q % NX - a * sg; j = ((q / NX) | 0) - b; if (i < 1 || j < 1 || i >= NX - 1 || j >= NY) continue;       // the cell before this one
      k = j * NX + i; if (!open(k)) continue;
      var w = v + C * (a && b ? 1.4142 : 1) * price(k) * (a ? 1 : 1.3) + (b < 0 ? o.up * C : 0), m = 2 * k + (n & 1); if (w < g[m] - 1e-3) push(m, w, n);
    }
   }
  }
  function cost(a, b) { var l = dist(a, b), n = Math.max(1, Math.ceil(l / 7)), c = 0; for (var s = 0; s < n; s++) { var q = cell([a[0] + (b[0] - a[0]) * (s + 0.5) / n, a[1] + (b[1] - a[1]) * (s + 0.5) / n]); if (!open(q)) return Infinity; c += price(q) * l / n; } return c + Math.max(0, a[1] - b[1]) * o.up; }
  return function (from, first) {                   // the best way from a point that starts to the side `first` -> its legs [{ sg, pts, len, air: length that needs a line, up: climb, port: does it end in a portal }] or null
    var c = cell(from), n = -1, bv, legs = [], cur, guard = 0;
    for (;;) { bv = Infinity; near(); if (!heap.items.length || heap.keys[0] >= bv) break; go(300); }       // until nothing better can come
    function near() { for (var a = -4; a <= 4; a++) for (var b = -4; b <= 4; b++) { var ii = c % NX + a, jj = ((c / NX) | 0) + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY || a * first < 0) continue; var m = 2 * (jj * NX + ii) + (first > 0 ? 0 : 1), v = g[m] + 1.5 * C * Math.hypot(a, b); if (v < bv) { bv = v; n = m; } } }
    if (n < 0) return null;
    cur = { sg: first, raw: [from.slice()], air: 0, up: 0 };
    while (guard++ < 9999) {
      var p = prev[n], at = mid(n >> 1), q = cur.raw[cur.raw.length - 1]; cur.raw.push(at); if (!hug[n >> 1]) cur.air += dist(at, q); cur.up += Math.max(0, q[1] - at[1]);
      if (p < 0) break;
      var port = ports.filter(function (e) { return e.from === (n >> 1) && e.to === p; })[0];
      if (port) { cur.raw[cur.raw.length - 1] = port.at; cur.port = true; legs.push(cur); cur = { sg: p & 1 ? -1 : 1, raw: [], air: 0, up: 0 }; n = p; cur.raw.push(mid(n >> 1)); if (prev[n] < 0) break; p = prev[n]; }
      if ((p >> 1) === (n >> 1)) { legs.push(cur); cur = { sg: -cur.sg, raw: [at], air: 0, up: 0 }; p = prev[p] < 0 ? p : prev[p]; }
      n = p;
    }
    cur.raw[cur.raw.length - 1] = to.slice(); if (cur.raw.length < 2) cur.raw.unshift(mid(n >> 1)); legs.push(cur);
    while (legs.length > 1 && !legs[0].port && DP.pathLen(legs[0].raw) < 40) { legs.shift(); legs[0].raw.unshift(from.slice()); }
    return legs.map(function (l) {              // pull the staircase tight where that is not dearer
      var r = l.raw, acc = [0], out = [r[0]], s = 0, e; for (e = 1; e < r.length; e++) { var one = cost(r[e - 1], r[e]); acc.push(acc[e - 1] + (one < Infinity ? one : 2 * dist(r[e], r[e - 1]))); }
      while (s < r.length - 1) { for (e = r.length - 1; e > s + 1; e--) if ((r[e][0] - r[s][0]) * l.sg >= 0 && cost(r[s], r[e]) <= (acc[e] - acc[s]) * 1.01 + 1) break; out.push(r[e]); s = e; }
      return { sg: l.sg, pts: out, len: DP.pathLen(out), air: l.air, up: l.up, port: !!l.port };
    });
  };
}

function away(solid, p) { var gx = solid(p[0] + 2, p[1], 40) - solid(p[0] - 2, p[1], 40), gy = solid(p[0], p[1] + 2, 40) - solid(p[0], p[1] - 2, 40), l = Math.hypot(gx, gy); return l > 0.1 ? [gx / l, gy / l] : [0, 0]; }       // the direction that leads away from solid things

/* ---- a leg as a smooth curve for the ball's centre ---- tan: direction to leave in (or null), reach: how long that takes, round: how wide the corners are cut */
function curve(solid, leg) {
  var p = resample(leg.pts), n = p.length, w = Math.round(leg.round / DS), sg = leg.sg, i, it, worst; if (n < 4) return p;
  for (it = 0; it < 2; it++) {
    var sx = [0], sy = [0]; for (i = 0; i < n; i++) { sx.push(sx[i] + p[i][0]); sy.push(sy[i] + p[i][1]); }
    p = p.map(function (_, k) { var h = Math.min(w, k, n - 1 - k), c = 2 * h + 1; return [(sx[k + h + 1] - sx[k - h]) / c, (sy[k + h + 1] - sy[k - h]) / c]; });
  }
  if (leg.tan) {
    var m = clamp(Math.round(Math.min(leg.reach / DS, n * 0.7)), 2, n - 1), a = p[0], e = p[m], te = dirAt(p, m, 2), l = dist(a, e), h = [];
    for (i = 0; i <= m; i++) { var t = i / m, u = 1 - t, k1 = t * u * u * l, k2 = -t * t * u * l, k3 = t * t * (3 - 2 * t); h.push([a[0] * (1 - k3) + k1 * leg.tan[0] + k3 * e[0] + k2 * te[0], a[1] * (1 - k3) + k1 * leg.tan[1] + k3 * e[1] + k2 * te[1]]); }
    p = resample(h.concat(p.slice(m + 1))); n = p.length;
  }
  function lack(i) { var q = under(p, i, sg); return clamp(LIFT + 0.6 - solid(q[0], q[1], 12), 0, 9); }
  var s0 = leg.ground ? 9 : lack(0), s1 = lack(n - 1);
  function need(i, full) { return full - Math.max(0, s0 - i * 1.6, s1 - (n - 1 - i) * 1.6); }       // less room is enough where the ball lies on the ground at one of the ends
  function push(c, at, want) {
    var d = solid(at[0], at[1], want + 1); if (d >= want) return; worst = Math.max(worst, want - d);
    var g = away(solid, at); c[0] += g[0] * (want - d + 0.5); c[1] += g[1] * (want - d + 0.5);
  }
  for (it = 0; it < 40; it++) {                     // push the ball and the line under it off everything that is too close; keep the curve smooth and going one way
    worst = 0;
    for (i = 1; i < n; i++) if ((p[i][0] - p[i - 1][0]) * sg < 0) p[i][0] = p[i - 1][0];
    for (i = 1; i < n - 1; i++) { push(p[i], p[i], need(i, R + 2)); push(p[i], under(p, i, sg), need(i, LIFT + 0.6)); }
    if (worst < 0.4) break;
    for (i = 2; i < n - 1; i++) { p[i][0] = p[i][0] * 0.5 + (p[i - 1][0] + p[i + 1][0]) * 0.25; p[i][1] = p[i][1] * 0.5 + (p[i - 1][1] + p[i + 1][1]) * 0.25; }
  }
  for (it = 0; it < 12; it++) for (i = 2; i < n - 2; i++) {           // smoother wherever there is room for it
    var old = p[i], q; p[i] = [(p[i - 1][0] + p[i + 1][0]) / 2, (p[i - 1][1] + p[i + 1][1]) / 2]; q = under(p, i, sg);
    if (solid(p[i][0], p[i][1], 20) < need(i, R + 1.5) || solid(q[0], q[1], 12) < need(i, LIFT + 0.5)) p[i] = old;
  }
  return resample(p);
}

/* where the steep way down at the end of a curve begins */
function brink(c) { for (var i = c.length - 1, n = i; i > 0; i--) if (i < n - 3 && c[i][1] - c[i - 1][1] < Math.abs(c[i][0] - c[i - 1][0]) * 0.7) break; return i; }
/* a wall for a ball that goes over an edge too fast: straight up behind the end of the curve; the ball bumps against it and falls down there. -> its points, or null: no room or no steep way down */
function wall(sc, c, sg) {
  var e = c[c.length - 1], i = brink(c), x = e[0] + sg * (OFF + 2), y = e[1], top = c[i][1] - 70, l = []; if (y - c[i][1] < 50) return null;
  while (y > e[1] - 40 && !(sc.solid(x, y + 16, 20) > LIFT)) y -= 6;
  for (; y > top && sc.solid(x, y - 16, 20) > LIFT; y -= 8) l.push([x, y]);
  return y < c[i][1] - 6 && l.length > 5 ? l : null;
}

/* ---- the line to draw under a curve ---- -> its points, null: nothing to draw, or false: no room for it.
   leg.ground: the ball lies on the ground now, leg.line: 'whole' | 'fall' (let the ball drop to the ground first) | 'short' (leave out a steep way down at the end) | 'wall' (the same, with a wall behind it) | 'none' (the ball gets there without a line), leg.hook: height of a bent end behind the ball (0: none) */
function track(sc, c, leg) {
  var n = c.length, sg = leg.sg, i, i0 = 0, i1 = n - 1, line = [], h0 = -1, h1 = n;
  function free(p, m) { return sc.solid(p[0], p[1], 20) >= m; }
  function hugs(k) { return sc.floor(c[k][0], c[k][1]) - c[k][1] < 33; }
  function step(k) { return sc.floor(c[k - 1][0], c[k - 1][1]) - sc.floor(c[k][0], c[k][1]) > 7; }       // a doorstep that a rolling ball does not get over
  if (leg.ground || leg.line === 'fall') for (i = 0; i < n; i++) { if (i && h0 >= 0 && step(i)) break; if (hugs(i)) h0 = i; else if (h0 >= 0 ? i - h0 > 5 : leg.line === 'fall' ? c[i][1] < c[0][1] - 12 : i > 5) break; }
  for (i = n - 1; i > 0; i--) { if (i < n - 1 && h1 < n && step(i + 1)) break; if (hugs(i)) h1 = i; else if (n - 1 - i > 4 || h1 < n) break; }
  if (h0 >= n - 4) return null;
  if (h0 >= 0) i0 = Math.max(0, h0 - 3);
  if (h1 < n && h1 > i0 + 3) i1 = Math.min(n - 1, h1 + 2);
  if (leg.line === 'short') { i = brink(c); if (i > i1) i = i1; if (i1 - i < 7 || i <= i0 + 6) return false; i1 = i; }
  if (leg.line === 'wall') { i1 = Math.min(i1, brink(c)); if (i1 <= i0 + 4) return null; }
  for (i = i0; i <= i1; i++) line.push(under(c, i, sg));
  if (h0 >= 0 || leg.ground) {                      // from the ground: it begins flat on it
    while (line.length > 3 && !free(line[0], LIFT)) line.shift();
    var p = line[0], f = sc.floor(p[0], p[1] - 8), q = [p[0] - sg * 12, 0], r = [p[0] - sg * 24, 0]; q[1] = sc.floor(q[0], p[1] - 24) - LIFT - 0.4; r[1] = sc.floor(r[0], p[1] - 30) - LIFT - 0.4;
    if (f - p[1] < 14 && Math.abs(q[1] - p[1]) < 14 && Math.abs(r[1] - q[1]) < 14 && free(q, LIFT) && free(r, LIFT) && (r[0] - c[0][0]) * sg > R) { p[1] = Math.max(p[1], f - LIFT - 2); line = [r, q].concat(line); }
  } else {                                          // in the air: a little of it behind the ball, bent up into a hook when the ball might run off that way
    var d0 = dirAt(c, 0, 1), an = Math.atan2(-d0[1], -d0[0]), up = -Math.PI / 2, e = line[0], m = Math.ceil((leg.hook || 27) / 9);
    while (an - up > Math.PI) an -= 2 * Math.PI; while (an - up < -Math.PI) an += 2 * Math.PI;
    for (i = 0; i < m; i++) { if (leg.hook) an += clamp(up - an, -0.34, 0.34); e = [e[0] + Math.cos(an) * 9, e[1] + Math.sin(an) * 9]; if (!free(e, LIFT)) break; line.unshift(e); }
  }
  function tip(a, b) { var l = dist(a, b) || 1; return free([a[0] + (a[0] - b[0]) / l * 16, a[1] + (a[1] - b[1]) / l * 16], 0.6); }       // the thin ends of a line reach 20 px further than it was drawn
  while (line.length > 3 && !tip(line[0], line[1])) line.shift();
  while (line.length > 3 && !(free(line[line.length - 1], LIFT) && tip(line[line.length - 1], line[line.length - 2]))) line.pop();
  for (var it = 0; it < 2; it++) line.forEach(function (p) { var d = sc.solid(p[0], p[1], 20); if (d < LIFT && d > LIFT - 4) { var g = away(sc.solid, p); p[0] += g[0] * (LIFT + 0.3 - d); p[1] += g[1] * (LIFT + 0.3 - d); } });
  for (i = 0; i < line.length; i++) if (!isFinite(line[i][1]) || !free(line[i], LIFT - 0.7)) return false;
  var len = DP.pathLen(line); if (line.length < 4 || len < 40) return null;
  return dist(line[0], line[line.length - 1]) >= Math.max(28, 0.2 * len) && line;       // ends too close together: it would become a closed shape
}

/* a line that lies flat on the ground (or goes on in the air where the ground ends), then bends upwards: from a on for `run` px, then a bow of radius ro up to the angle A (more than 90 degrees: it throws the ball back) -> { path: of the ball's centre, line, end } or null: no room */
function pipe(sc, a, sg, run, ro, A) {
  var path = [a.slice()], line = [], x, y = a[1], fl, up = 0, i, n;
  for (x = 12; x <= run; x += 12) {
    var X = a[0] + sg * x; fl = sc.floor(X, y - 16) - R - 1; if (fl < y - 14) return null;
    if (fl > y + 8 || line.length) { if (!line.length) { up = LIFT + 3.4; line.push([X - sg * 36, y + R - LIFT + 0.6], [X - sg * 24, y + R - LIFT + 0.6]); y -= up; } if (fl < y + up - 2) return null; line.push([X, y + OFF]); }       // from here on the line carries the ball
    else y = fl;
    if (sc.solid(X, y, 30) < R - 1.5) return null; path.push([X, y]);
  }
  X = a[0] + sg * run; if (!line.length) { line.push([X - sg * 24, sc.floor(X - sg * 24, y - 8) - LIFT - 0.4], [X - sg * 12, sc.floor(X - sg * 12, y - 8) - LIFT - 0.4]); y -= LIFT + 3.4; if (!(Math.abs(line[0][1] - line[1][1]) < 8)) return null; }
  for (n = Math.ceil(ro * A / 8), i = 0; i <= n; i++) { var f = A * i / n, sx = sg * Math.sin(f), c = Math.cos(f), p = [X + ro * sx, y - ro * (1 - c)], q = [X + (ro + OFF) * sx, y + OFF - (ro + OFF) * (1 - c)]; if (sc.solid(p[0], p[1], 30) < R + (i > 3 ? 2 : -3)) return null; path.push(p); line.push(q); }
  q = line[line.length - 1]; line.push([q[0] + sg * Math.cos(A) * 8, q[1] - Math.sin(A) * 8]); q = line[line.length - 1];
  for (i = 0; i < line.length; i++) if (!isFinite(line[i][1]) || sc.solid(line[i][0], line[i][1], 20) < LIFT - 0.8) return null;
  return sc.solid(q[0] + sg * Math.cos(A) * 16, q[1] - Math.sin(A) * 16, 20) < 1 ? null : { path: path, line: line, end: path[path.length - 1] };
}

/* a small bent line behind a ball that lies on the ground: it turns round a ball that a press sends to the wrong side */
function turner(sc, leg) {
  var a = leg.pts[0], sg = leg.sg, f = sc.floor(a[0] - sg * 24, a[1]), p = [], i; if (f - a[1] > 30) return null;
  for (i = 0; i <= 3; i++) p.push([a[0] - sg * (24 + i * 9), sc.floor(a[0] - sg * (24 + i * 9), a[1] - 12) - LIFT - 0.4]);
  for (i = 1; i <= 7; i++) p.push([p[3][0] - sg * 30 * Math.sin(Math.min(i, 5) * 0.3), p[3][1] - 30 * (1 - Math.cos(Math.min(i, 5) * 0.3)) - Math.max(0, i - 5) * 9]);
  for (i = 0; i < p.length; i++) if (!(sc.solid(p[i][0], p[i][1], 20) >= LIFT - 0.7)) return null;
  return p;
}

/* events that take away what is in the way of a line: drawings close to the path of the ball with their pegs, and pins where the line gets its own */
function clear(snap, before, at, path, pins) {
  var ev = [];
  snap.strokes.forEach(function (st) {
    if (before.some(function (e) { return e.type === 'erase' && e.id === st.id; })) return;
    var c = Math.cos(st.a), s = Math.sin(st.a), q = st.geom.loc.map(function (l) { return [st.x + l[0] * c - l[1] * s, st.y + l[0] * s + l[1] * c]; }); if (st.geom.kind === 'poly') q.push(q[0]);
    if (path.some(function (p) { for (var i = 0; i + 1 < q.length; i++) if (DP.distSeg(p[0], p[1], q[i], q[i + 1]) < CLEAR + 4) return true; return false; })) rub(snap, st.id, at, before, ev);
  });
  snap.pins.forEach(function (p) { if (pins.some(function (q) { return dist(q, [p.x, p.y]) < 14; }) && !loose(before, p) && !loose(ev, p)) ev.push({ t: at, type: 'unpin', x: p.x, y: p.y }); });
  return ev;
}
function loose(ev, p) { return ev.some(function (e) { return e.type === 'unpin' && e.x === p.x && e.y === p.y; }); }        // is the pin p taken out by these events?
function rub(snap, id, at, before, ev) {            // adds to ev: one drawing goes, and its pegs (a peg that two drawings share only once)
  snap.pins.forEach(function (p) { if (p.type === 'peg' && p.sids.indexOf(id) >= 0 && !loose(before, p) && !loose(ev, p)) ev.push({ t: at, type: 'unpin', x: p.x, y: p.y }); }); ev.push({ t: at, type: 'erase', id: id });
}

/* ---- free flight ---- When nothing touches the ball, a few lines of arithmetic say exactly where it goes: gravity, updrafts, wind, portals and presses (+3 m/s along its way, every 15 steps at most).
   So thousands of press sequences can be looked through without the physics engine. flights(sc, lv, to) -> fly(ball, most): ball: { x, y (px), vx, vy (m/s), wait: steps until the next press is possible, cd: portal pause };
   -> { presses: [steps from now], steps, cost, risk } to the point `to`, past everything solid and every later star, or null. most: how many sequences to follow */
function flights(sc, lv, to) {
  var F = sc.F, way = F.field(to, { clear: R + 1, comfy: R + 16, near: 40 }), later = lv.stars.filter(function (z) { return (z.x !== to[0] || z.y !== to[1]) && F.at(z.x, z.y) < 0; }), H = lv.h || DP.H, SEC = 1 / 60, seen = new Float64Array(8192), seenN = new Int32Array(8192), round = 0, heap, zones = [], count = 0;
  var b = { x: 0, y: 0, vx: 0, vy: 0, cd: 0 }, winds = lv.jets.length + lv.boosts.length;
  lv.jets.concat(lv.boosts).forEach(function (z) { zones.push([z.x0, z.y0, z.x1, z.y1]); });
  lv.portals.forEach(function (p) { [p.a, p.b].forEach(function (e) { zones.push([e.x - 22, e.y - 22, e.x + 22, e.y + 22]); }); });
  function step() {                                 // as Sim.step does it
    var ax = 0, ay = 10, i, z; if (b.cd > 0) b.cd--;
    if (winds) {
      for (i = 0; i < lv.jets.length; i++) { z = lv.jets[i]; if (b.x > z.x0 && b.x < z.x1 && b.y > z.y0 && b.y < z.y1) { ay -= 11; break; } }
      for (i = 0; i < lv.boosts.length; i++) { z = lv.boosts[i]; if (b.x > z.x0 && b.x < z.x1 && b.y > z.y0 && b.y < z.y1) { ax += z.ax; ay += z.ay; } }
    }
    b.vx += ax * SEC; b.vy += ay * SEC; b.x += b.vx * SEC * 30; b.y += b.vy * SEC * 30;
    var q = b.vx * b.vx + b.vy * b.vy; if (q > 196) { q = 14 / Math.sqrt(q); b.vx *= q; b.vy *= q; }
    if (!b.cd) for (i = 0; i < lv.portals.length; i++) for (var k = 0; k < 2; k++) {
      var e = k ? lv.portals[i].b : lv.portals[i].a, o = k ? lv.portals[i].a : lv.portals[i].b, dx = b.x - e.x, dy = b.y - e.y; if (b.cd || dx * dx + dy * dy >= 484) continue;
      q = Math.sqrt(b.vx * b.vx + b.vy * b.vy); b.x = o.x + o.nx * 30; b.y = o.y + dy; b.vx = o.nx * q; b.vy = o.ny * q; b.cd = 18;
    }
    count++;
  }
  function hope(x, y) { var d = way.to(clamp(x, 0, 1e5), clamp(y, 10, H - 12)); return isFinite(d) ? d / 5 : 400; }
  /* can it still get there? Outside of wind and portals a press only makes the ball faster, so its way always lies between the way without any press and the straight line it moves along now */
  function lost() {
    var dx = to[0] - b.x, dy = to[1] - b.y, m = b.vy / b.vx, w = 32 * Math.sqrt(1 + m * m), t = dx / b.vx; if (dx * dx + dy * dy < 1200) return false;
    if (Math.abs(b.vx) < 0.2) { if (Math.abs(dx) < 60) return false; }
    else if (t > -4 && dy > m * dx - w) { var low = m + t / 3 / b.vx; if (dy < m * dx + t * t / 6 + 32 * Math.sqrt(1 + low * low)) return false; }
    return !zones.some(function (z) {                // but a wind or a portal on its way changes everything
      if (Math.abs(b.vx) < 0.2) return z[0] < b.x + 60 && z[2] > b.x - 60;
      var x = b.vx > 0 ? z[2] : z[0], x0 = b.vx > 0 ? Math.max(z[0], b.x) : Math.min(z[2], b.x); return (x - b.x) * b.vx > 0 && z[3] - b.y > Math.min(m * (x - b.x), m * (x0 - b.x)) - w;
    });
  }
  function past() { return !zones.length && ((b.vy > 0 && b.y > to[1] + 30) || (to[0] - b.x) * b.vx < -30 * Math.abs(b.vx)); }
  function push(up, t, n, wait) {                   // the state b, t steps after the start and right after the n-th press
    if (lost()) return; var h = hope(b.x + b.vx * 5, b.y + b.vy * 5 + 6); if (h >= 400) return;
    var key = ((Math.round(b.x / 18) + 9) * 1024 + Math.round(b.y / 18) + 99) * 1024 + (Math.round(b.vx / 1.6) + 16) * 32 + Math.round(b.vy / 1.6) + 16, q = key % 8191, turns = 0;
    while (seenN[q] >> 5 === round && seen[q] !== key && turns++ < 40) q = (q + 1) & 8191;       // seen before with as few presses (n < 32)?
    if (seenN[q] >> 5 === round && seen[q] === key && (seenN[q] & 31) <= n) return; seen[q] = key; seenN[q] = round * 32 + n;
    heap.push({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, cd: b.cd, up: up, t: t, n: n, wait: wait }, t + n * 10 + 1.3 * h);
  }
  function ending() {                               // b has just reached the goal: 0 = the ball comes to lie somewhere, 1 = it is as good as lost
    for (var i = 0; i < 80; i++) {
      step(); if (b.y > H - 5) return 1 - i / 160; if (later.some(function (z) { return dist([b.x, b.y], [z.x, z.y]) < 32; })) return 1 - i / 100;
      if (F.at(b.x, b.y) < R) return lv.spikes.some(function (z) { return b.x > z.x0 - 30 && b.x < z.x1 + 30 && b.y > z.top - 40 && b.y < z.y + 10; }) ? 1 - i / 160 : 0;
    }
    return 0;
  }
  return function (ball, most) {
    var best = null, tries = 0, c0 = count; round++; heap = new DP.Heap();
    b.x = ball.x; b.y = ball.y; b.vx = ball.vx; b.vy = ball.vy; b.cd = ball.cd || 0; push(null, 0, 0, Math.max(0, ball.wait || 0));
    while (heap.items.length && tries++ < most) {
      if (best && (heap.keys[0] >= best.cost || tries > best.at + 50)) break;
      var n = heap.pop(), i; b.x = n.x; b.y = n.y; b.vx = n.vx; b.vy = n.vy; b.cd = n.cd;
      for (i = 0; i < 130; i++) {
        if (past()) break;
        if (i >= n.wait && (i - n.wait) % 4 === 0 && n.n < 24) {
          var vx = b.vx, vy = b.vy, v = Math.sqrt(vx * vx + vy * vy);
          if (v > 0.5) { var u = Math.min(14, v + 3) / v; b.vx *= u; b.vy *= u; push(n, n.t + i, n.n + 1, 15); b.vx = vx; b.vy = vy; }
        }
        step();
        if (Math.abs(b.x - to[0]) < 28 && dist([b.x, b.y], to) < 28) {
          var t = n.t + i + 1, risk = ending(), cost = t + n.n * 12 + risk * 90;
          if (!best || cost < best.cost) { var pr = [], q = n; for (; q.up; q = q.up) pr.unshift(q.t); best = { presses: pr, steps: t, cost: cost, risk: risk, at: best ? best.at : tries }; }
          break;
        }
        if (b.y > H || (i > 3 && F.at(b.x, b.y) < R + 1)) break;
      }
    }
    DP.planKit.ctl.steps += Math.round((count - c0) / 200);
    return best;
  };
}

function side(stars, got, x) { var b = null, bd = 1e9; stars.forEach(function (z, i) { var d = Math.abs(z.x - x); if (!got[i] && d < bd) { bd = d; b = z; } }); return b && b.x < x ? -1 : 1; }       // where a press sends a ball that lies still: towards the star that is nearest from left to right

/* core.js keeps only the corners of a drawn line, up to 2.5 px beside where it was drawn: work with these corners and push them off the ground again (a line on pins that lies on it is a heavy load for the physics engine) */
function corners(sc, line) {
  var p = DP.rdp(line, 2.5).map(function (q) { return q.slice(); }), it, i, k, bad = true;
  for (it = 0; it < 6 && bad; it++) for (bad = false, i = 0; i + 1 < p.length; i++) {
    var a = p[i], b = p[i + 1], n = Math.max(1, Math.ceil(dist(a, b) / 7)), most = 0, at = null, u = 0;
    for (k = 0; k <= n; k++) { var q = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], lack = 4 - sc.solid(q[0], q[1], 8); if (lack > most) { most = lack; at = q; u = k / n; } }
    if (!at || most > 6) continue; var g = away(sc.solid, at); bad = true; most += 0.2;
    if (u < 0.75) { a[0] += g[0] * most; a[1] += g[1] * most; } if (u > 0.25) { b[0] += g[0] * most; b[1] += g[1] * most; }
  }
  return p;
}
/* what is drawn for a leg -> { path: of the ball's centre, lines: [[points, place of the first pin, of the second (0..1)]] } or null: no room */
function shape(sc, leg) {
  var c, t, lines = [], r2 = function (p) { return p.map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; }); };
  if (leg.pipe) { t = pipe(sc, leg.pts[0], leg.sg, leg.pipe[0], leg.pipe[1], leg.pipe[2]); if (!t) return null; c = resample(t.path); t = t.line; }
  else { c = curve(sc.solid, leg); if (c.length < 4) return null; t = leg.line === 'none' ? null : track(sc, c, leg); if (t === false) return null; }
  if (t) lines.push([r2(corners(sc, t)), 0.2, 0.8]);
  if (leg.line === 'wall') { var w = wall(sc, c, leg.sg); if (!w) return null; }
  if (leg.back) { var b = turner(sc, leg); if (!b) return null; lines.push([r2(corners(sc, b)), 0.1, 0.75]); }
  if (w) { w = [w[0], w[w.length - 1]]; lines.push([r2(w), 0.2, 0.8]); }
  /* for guess(): held: is there something under the ball at every point, keep: what is left of its speed after a corner of the line that bends up,
     leap: the direction in which a quick ball flies on from a corner that bends down or from an edge, shut: can it not run off backwards */
  var l = t ? lines[0][0] : null, keep = [], leap = [], onLine = c.map(function (p, i) { return !!l && near(l, under(c, i, leg.sg)) < 9; }), held = c.map(function (p, i) { return onLine[i] || sc.floor(p[0], p[1]) - p[1] < R + 9; }), i, k;
  function nearest(p) { var bd = 1e9; c.forEach(function (q, j) { var d = dist(q, p); if (d < bd) { bd = d; k = j; } }); return k; }
  function slope(x, y) { var f = clamp((sc.floor(x, y - 4) - sc.floor(x - leg.sg * 8, y - 4)) / 8, -2, 2) || 0; return [leg.sg / Math.hypot(1, f), f / Math.hypot(1, f)]; }       // the direction of the ground there
  for (i = 0; l && i < l.length; i++) {
    nearest(l[i]); var a = i ? dirAt(l, i - 0.5, 0.5) : leg.ground ? slope(c[0][0], c[0][1]) : k ? dirAt(c, k - 1, 1) : null; if (i === l.length - 1) { leap[k] = a; break; } if (!a) continue;
    var e = dirAt(l, i + 0.5, 0.5), turn = -Math.atan2(a[0] * e[1] - a[1] * e[0], a[0] * e[0] + a[1] * e[1]) * leg.sg; if (turn > 0.08) keep[k] = (keep[k] || 1) * Math.max(0, Math.cos(turn)); if (turn < -0.1 && i) leap[k] = a;
  }
  for (i = 1; i + 1 < c.length; i++) if (held[i] && !held[i + 1] && !onLine[i]) leap[i] = slope(c[i][0], c[i][1]);
  return { path: r2(c), lines: lines, held: held, keep: keep, leap: leap, wall: w, shut: !!leg.back || !!l && (l[0][0] - c[0][0]) * leg.sg < -12 && l[0][1] < c[0][1] + 5 };
}
function near(l, q) { var m = 99; for (var i = 0; i + 1 < l.length; i++) m = Math.min(m, DP.distSeg(q[0], q[1], l[i], l[i + 1])); return m; }
/* speed (squared) that is needed at every point of a path to get up what is still to come. a.v: speed to keep up, less where the path bends down so sharply that the ball would fly off; a.launch: wanted at the end */
function needs(P, a) {
  var n = P.length, need = [], e = a.goal ? 4 : a.launch ? a.launch * a.launch : 9, i, k, low = []; need[n - 1] = e;
  for (i = 0; i < n; i++) { var b = bend(P, i, a.leg.sg); low[i] = b < -0.05 ? Math.max(1.5, -7 / b) : 1e9; }
  for (i = n - 2; i >= 0; i--) { var v2 = a.v * a.v; for (k = i; k < Math.min(n, i + 10); k++) v2 = Math.min(v2, low[k]); e = clamp(Math.max(e + (P[i][1] - P[i + 1][1]) * 0.51, v2), v2, 170); need[i] = e; }
  return need;
}
function bend(P, i, sg) { var i0 = Math.max(0, i - 3), i1 = Math.min(P.length - 1, i + 3), a = dirAt(P, i0, 1), b = dirAt(P, i1, 1); return -(a[0] * b[1] - a[1] * b[0]) * sg / (i1 - i0) / DS * 30; }       // how much a path bends upwards (> 0) or downwards at a point, 1/m
/* a try thought through instead of simulated, some fifty times faster: the ball as a bead on its path, that leaves it where it is too fast for a bend, and flies freely then. ball: x, y, vx, vy where it begins, rest: side to which a press sends a ball that lies still
   -> { ok, why, steps, n: presses, risk } : a good guess, not more */
function guess(sc, lv, a, ball, rest, way, gain) {
  var P = a.path, held = way.held, keep = way.keep, last = -1, leg = a.leg, sg = leg.sg, n = P.length, need = needs(P, a), d = dirAt(P, 0, 1), v = 0, u = 0, t = 0, cd = 0, np = 0, star = sc.star, B = null, stops = 0, i, k, z, looks = 0, deep = -1e9, ax, ay;
  function r(ok, why, more) { return { ok: ok, why: why, steps: t + (more ? more.steps : 0), n: np + (more ? more.presses.length : 0), risk: more ? more.risk : 0 }; }
  function wrong(x, y) { return sc.later.some(function (z) { return Math.abs(z.x - x) < 30 && Math.abs(z.y - y) < 30 && dist([x, y], [z.x, z.y]) < 30; }); }
  function zone(x, y) { ax = 0; ay = 10; for (k = 0; k < lv.jets.length; k++) { z = lv.jets[k]; if (x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1) { ay -= 11; break; } } for (k = 0; k < lv.boosts.length; k++) { z = lv.boosts[k]; if (x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1) { ax += z.ax; ay += z.ay; } } }
  P.forEach(function (q) { deep = Math.max(deep, q[1]); });
  var away = (ball.vx * d[1] - ball.vy * d[0]) * sg;                            // speed away from the line
  if (away > 0.4 || (!leg.ground && Math.hypot(ball.vx, ball.vy) > 0.5)) B = { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy };
  else { v = ball.vx * d[0] + ball.vy * d[1]; if (v < -0.3) { if (!way.shut) return r(false, 'away'); t = Math.round(-v * 12); v = -v * 0.5; } }
  for (; t < 700; t++, cd--) {
    if (B) {                                          // in the air
      if (a.air && looks++ < 5) { B.wait = Math.max(0, cd); var f = sc.flyish(B); if (f) return r(true, 'flight', f); }
      if (u >= n - 2) return r(false, 'missed');
      var m = Math.floor(u), hit = false, was = 9, x = B.x, y = B.y, vx = B.vx, vy = B.vy;
      for (var s = 0; s < 120; s++) {
        zone(x, y); vx += ax / 60; vy += ay / 60; x += vx / 2; y += vy / 2; t++; cd--;
        if (y > deep + 60 && vy > 0) return r(false, 'below'); if (wrong(x, y)) return r(false, 'wrong');
        if (way.wall && y > way.wall[1][1] - 6 && y < way.wall[0][1] + 6 && (x - way.wall[0][0]) * sg > -R) { x = way.wall[0][0] - sg * R; vx *= -0.2; }
        for (var best = 1e9, j = Math.max(0, m - 3); j < Math.min(n, m + 16); j++) { var e = (P[j][0] - x) * (P[j][0] - x) + (P[j][1] - y) * (P[j][1] - y); if (e < best) { best = e; k = j; } }
        m = k; if (!a.goal && Math.abs(x - star.x) < 28 && dist([x, y], [star.x, star.y]) < 28) return r(true, 'star');
        d = dirAt(P, m, 1); var h = ((x - P[m][0]) * d[1] - (y - P[m][1]) * d[0]) * sg, al = (x - P[m][0]) * d[0] + (y - P[m][1]) * d[1];
        if (h <= 0.5 && was > -3 && Math.abs(al) < 12 && s && held[m] && (vx * d[1] - vy * d[0]) * sg < 0) { hit = true; break; } was = h;
      }
      if (!hit) return r(false, 'off');
      B = null; u = m + 0.01; last = Math.max(last, m); v = vx * d[0] + vy * d[1]; if (m >= n - 2 && a.goal) return r(true, 'there'); continue;
    }
    i = Math.min(n - 2, Math.floor(u)); d = dirAt(P, i, 1);
    if (cd <= 0) {
      if (Math.abs(v) < 0.4) { if (stops++ > 6) return r(false, 'stuck'); if (way.shut || rest === sg) { v = rest === sg ? Math.max(0, 2.58 * d[0] * sg - 1.5 * d[1]) * 0.9 : 1; cd = 15; np++; } }
      else if (v > 0 && v * v < need[i] * 0.9) { v = Math.min(14, v + gain); cd = 15; np++; }
    }
    zone(P[i][0], P[i][1]); v += (ax * d[0] + ay * d[1]) / 111;
    var b = bend(P, i, sg), hold = v * v * b + (ay * d[0] - ax * d[1]) * sg;      // what presses the ball onto its path, m/s2
    for (; last < i; ) { last++; if (keep[last] != null && v > 0) v *= keep[last]; if (way.leap[last] && v > 2.2) { d = way.leap[last]; B = { x: P[last][0], y: P[last][1], vx: d[0] * v, vy: d[1] * v }; u = last; break; } }
    if (B) continue;
    u += v / 2 / DS;
    if (!a.goal && Math.abs(P[i][0] - star.x) < 28 && dist(P[i], [star.x, star.y]) < 28) return r(true, 'star');
    if (wrong(P[i][0], P[i][1])) return r(false, 'wrong');
    if (u < 0) { if (!way.shut) return r(false, 'back'); u = 0; v = Math.abs(v) * 0.6; }
    if (u >= n - 1.5 && a.goal) return r(true, 'there');
    if (u >= n - 1.5 || ((hold < -0.5 || !held[i]) && Math.abs(v) > 0.4)) { B = { x: P[i][0], y: P[i][1], vx: d[0] * v, vy: d[1] * v }; if (u >= n - 1.5) u = n - 2; }
  }
  return r(false, 'slow');
}

/* ---- one try ---- job. a.before: events of earlier legs, cut, things rubbed out; a.at: the step at which the line is drawn, a.from: at which the ball is where it begins;
   a.leg: { sg, pts, tan, reach, round, line, hook, ground, back: a bent line behind the ball, too } or null (presses only); a.air: presses in free flight, too;
   a.goal: where the leg ends when that is not the star, a.port: that is a portal; a.v: speed (m/s) to keep up; a.max: steps.
   -> { ok, why, steps, bx, by, vx, vy: the ball at the end, presses: [steps], draw: events of the new line, len, risk: 0..1, snap: state at the end of a leg } */
function* ride(lv, snap, a) {
  var kit = DP.planKit, c0 = kit.ctl.steps, ev = a.before, ei = 0, s = 0, P = null, n = 0, k = 0, need = [], low = -1e9, i, presses = [], draw = [], pins = [], best = 1e9, len = 0, star = lv.stars[lv.order[snap.next]], aim = a.goal || [star.x, star.y], sim = null, v = null;
  function end(ok, why) { return { ok: ok, why: why, steps: s, simSteps: kit.ctl.steps - c0, bx: sim ? sim.bx : 0, by: sim ? sim.by : 0, presses: presses, draw: draw, len: len, risk: 0, vx: v ? v.x : 0, vy: v ? v.y : 0, snap: ok && a.goal ? sim.snapshot() : null }; }
  function add(raw, u, w) { var all = DP.pathLen(raw), on = [u, w].map(function (f) { return along(raw, all * f); }); len += all; pins = pins.concat(on); draw = draw.concat(on.map(function (q) { return { t: a.at, type: 'pin', x: q[0], y: q[1] }; }), { t: a.at, type: 'stroke', raw: raw }); }       // two pins hold it
  if (a.path) {
    P = a.path; n = P.length; var all = P; a.lines.forEach(function (l) { add(l[0], l[1], l[2]); all = all.concat(l[0]); });
    draw = clear(snap, ev, a.at, all, pins).concat(draw); ev = ev.concat(draw); need = needs(P, a); P.forEach(function (q) { low = Math.max(low, q[1]); });
  }
  if (kit.now() > kit.ctl.deadline) yield;
  sim = new DP.Sim(lv, snap);
  var next0 = sim.next, port = sim.lastPort, moved = 0, mx = sim.bx, my = sim.by, sp;
  function touching() { for (var ce = sim.ball.getContactList(); ce; ce = ce.next) if (ce.contact.isTouching()) return true; return false; }
  var air = 0, flight = null, asked = -99, looks = 0, t0 = 0;
  function look(vx, vy, wait) { looks++; asked = s; t0 = s; flight = scene(lv, snap).fly({ x: sim.bx, y: sim.by, vx: vx, vy: vy, wait: wait, cd: sim.portCd }, 1500); return flight; }        // is there a row of presses that takes the ball to the star through the air?
  function rest() { return side(lv.stars, snap.got, sim.bx); }
  function where() { var bd = 1e9, bk = k; for (i = k; i < Math.min(n, k + 14); i++) { var q = Math.hypot(P[i][0] - sim.bx, P[i][1] - sim.by); if (q < bd) { bd = q; bk = i; } } k = bk; return bd; }       // how far the ball is from its path
  function press() {                                // would a player press the ball now?
    if (P) {
      var bd = where();
      if (k < n - 2 && (bd < 26 || (a.leg.line === 'fall' && k * DS < 200))) { if (sp <= 0.5) return a.leg.hook > 0 || a.leg.back || rest() === a.leg.sg; var d = dirAt(P, k, 2); return sp * sp < need[k] * 0.9 && v.x * d[0] + v.y * d[1] > sp * (touching() ? 0.3 : 0.75); }
    }
    if (!a.air) return false;
    if (sp <= 0.5) { if (!touching()) return false; if ((rest() > 0) === (aim[0] > sim.bx) && Math.abs(aim[0] - sim.bx) < 260 && Math.abs(aim[1] - sim.by) < 40) return true; return !P && looks < 4 && !!look(rest() * 2.58, -1.5, 15); }
    return touching() && !P && sp < a.v && (aim[0] - sim.bx) * v.x > 0;
  }
  for (; s < a.max; s++) {
    while (ei < ev.length && ev[ei].t <= s) sim.apply(ev[ei++]);
    v = sim.ball.getLinearVelocity(); sp = Math.hypot(v.x, v.y);
    if (s >= a.from && !sim.rope) {
      var ready = sim.simT - sim.pressT >= 15; air = touching() ? 0 : air + 1;
      if (!air && s > asked + 2) flight = null;
      if (air > 2 && a.air && !flight && looks < 8 && s > asked + 12) { if (!look(v.x, v.y, 15 - (sim.simT - sim.pressT)) && P && k >= n - 8) return end(false, 'missed'); }
      if (flight ? flight.presses.indexOf(s - t0) >= 0 : ready && presses.length < 40 && press()) { sim.press(); presses.push(s); }
    }
    kit.tick(sim);
    if (sim.wrong) return end(false, 'wrong');
    if (sim.next > next0) {
      s++; if (a.goal) return end(false, 'early');
      var r = end(true, 'star'), x = 0; if (!sim.won) { for (; x < 24 && !sim.wrong && !sim.dead(); x++) kit.tick(sim); if (sim.wrong || sim.dead()) r.risk = 1 - x / 24; r.simSteps = kit.ctl.steps - c0; }       // a ball that is about to be lost leaves little choice for the next star
      return r;
    }
    if (sim.lastPort !== port) { port = sim.lastPort; if (a.goal) { s++; return end(a.port, a.port ? 'there' : 'port'); } }
    if (sim.dead()) return end(false, 'fall');
    var ds = Math.hypot(sim.bx - aim[0], sim.by - aim[1]); if (ds < best) best = ds;
    if (a.goal && !a.port && s > a.from && (ds < 20 || (ds < 60 && ds > best + 4))) { s++; return end(true, 'there'); }
    if (Math.abs(sim.bx - mx) + Math.abs(sim.by - my) > 8) { mx = sim.bx; my = sim.by; moved = s; }
    if (s - moved > 70 && s > a.from + 30 && ei >= ev.length) return end(false, 'stuck');
    if (P && !flight && s > a.from && sim.by > low + 60 && v.y > 0) return end(false, 'below');
    if ((s & 3) === 3 && kit.now() > kit.ctl.deadline) yield;
  }
  return end(false, 'timeout');
}

/* what the ball does when nobody helps: job. a.before, a.at: as above; -> { path: [{ t, x, y, vx, vy (m/s) }] every 6 steps, star: the step at which it takes the star by itself, or 0 } */
function* drift(lv, snap, a) {
  var kit = DP.planKit, c0 = kit.ctl.steps, sim = new DP.Sim(lv, snap), ei = 0, s, out = [], next0 = sim.next, star = 0;
  for (s = 0; s <= a.at + 90; s++) {
    while (ei < a.before.length && a.before[ei].t <= s) sim.apply(a.before[ei++]);
    if (s >= a.at && (s - a.at) % 6 === 0) { var v = sim.ball.getLinearVelocity(); out.push({ t: s - a.at, x: sim.bx, y: sim.by, vx: v.x, vy: v.y }); }
    kit.tick(sim); if (sim.next > next0) star = s + 1 - a.at; if (sim.wrong || sim.dead() || star) break;
    if ((s & 3) === 3 && kit.now() > kit.ctl.deadline) yield;
  }
  return { path: out, star: star, simSteps: kit.ctl.steps - c0 };
}

/* ---- the plan for one star ---- */
var STYLES = [{ hug: 0.45, comfy: 30, turn: 300, up: 0.3 }, { hug: 1, comfy: 44, turn: 300, up: 0.3 }, { hug: 0.45, comfy: 30, turn: 120, up: 3 }], drawn = {};        // drawn: the lines this file has drawn; they are rubbed out when the next one is drawn
function keyOf(geom) { return geom.ox.toFixed(2) + ',' + geom.oy.toFixed(2) + ',' + geom.loc.length; }
function* plan(lv, snap, running, opts, over) {
  var kit = DP.planKit, pool = opts.pool, star = lv.stars[lv.order[snap.next]], sc = scene(lv, snap), field = [], todo = [], nodes = [], good = null, tried = 0, hope = 34, others = {}, skip = opts.attempt || 0;
  for (var f = 0; f < STYLES.length; f++) { if (kit.late()) yield; field.push(ways(sc, [star.x, star.y], STYLES[f])); }
  snap.strokes.forEach(function (s) { others[s.id] = !drawn[keyOf(s.geom)]; });
  function rank(c) { return c.cost + c.way.fails * 0.15; }
  function* expand(node) {                          // every sensible ride from here: from the place where the ball is now, and from places it will come to by itself
    var sn = node.snap, before = node.events.slice(), seen = {}, i;
    var gone = []; sn.strokes.forEach(function (s) { if (!others[s.id]) rub(sn, s.id, node.t, [], gone); }); before = before.concat(gone);
    if (sn.rope) before.push({ t: node.t, type: 'cut' });
    var path = (yield* kit.run(pool, lv, snap, 'drift', { before: before, at: node.t })).path, at = [0], moving = Math.hypot(path[0].vx, path[0].vy) > 1;
    if (moving || sn.rope) { [2, 4, 7, 11].forEach(function (k) { if (k < path.length) at.push(k); }); for (i = 1; i < path.length; i++) if ((path[i].x - star.x - 24 * (path[i].vx > 0 ? 1 : -1)) * (path[0].x - star.x - 24 * (path[i].vx > 0 ? 1 : -1)) <= 0) { if (at.indexOf(i) < 0) at.push(i); break; } }
    for (i = 0; i < path.length; i++) if (sc.solid(path[i].x, path[i].y, 30) < R + 2.5) { later(ramps, [node, before, path[i]], 2 + path[i].t / 400); if (i < path.length - 1 && Math.hypot(path[i].vx, path[i].vy) > 1) later(ramps, [node, before, path[path.length - 1]], 2.1 + path[path.length - 1].t / 400); break; }
    for (i = 0; i < at.length; i++) { var p = path[at[i]], least = i ? 1.1 + dist([p.x, p.y], [star.x, star.y]) / 900 + Math.max(0, p.y - star.y) / 280 + p.t / 400 : 0; if (i) later(all, [node, before, p, i, seen], least); else yield* all(node, before, p, 0, seen); }
    function later(f, args, least) { todo.push({ more: f, args: args, way: { fails: 0 }, cost: node.cost + least }); }       // worked out when nothing cheaper is left
  }
  function* all(node, before, p, ki, seen) {
    for (var fi = 0; fi < field.length; fi++) { if (kit.late()) yield; from(node, before, p, ki, fi, seen); }
  }
  /* a short bent line that throws the ball to the star: only those from whose end a flight to it is possible */
  function* ramps(node, before, p) {
    var a = [p.x, p.y], sp = Math.hypot(p.vx, p.vy), marks = {}, found = 0; if (sc.solid(a[0], a[1], 30) > R + 2.5) return;
    for (var ri = 0; ri < 5 && found < 8; ri++) for (var sg = 1; sg >= -1; sg -= 2) {
      var back = sp > 1 ? p.vx * sg < 0 : side(lv.stars, snap.got, a[0]) !== sg, run = [40, 90, 150, 220, 300][ri];
      for (var th = 0; th < 7; th++) for (var ro = 80, hit = false; ro <= 130 && !hit; ro += 50) {
        if (kit.late()) yield;
        var A = [70, 50, 88, 104, 34, 120, 136][th] * Math.PI / 180, q = pipe(sc, a, sg, run, ro, A), v = 12, fl = null, slow; if (!q) continue;
        function shot(v) { return sc.fly({ x: q.end[0], y: q.end[1], vx: sg * Math.cos(A) * v, vy: -Math.sin(A) * v, wait: 5 }, 500); }
        fl = shot(12); if (!fl) continue; if (slow = shot(7)) { fl = slow; v = 7; } else if (slow = shot(9.5)) { fl = slow; v = 9.5; }
        hit = true; found++; var m = sg + ' ' + th;
        todo.push({ kind: 'throw', from: p, node: node, way: marks[m] = marks[m] || { fails: 0 }, own: back ? 2 : 1, cost: node.cost + (back ? 2 : 1) + (run + ro * 2) / 1200 + fl.presses.length * 0.12 + v / 20 + p.t / 400 + fl.steps / 400 + fl.risk, args: { before: before, at: node.t + p.t, from: node.t + p.t, max: node.t + p.t + 500, v: 4, launch: v, air: true, goal: null, port: false,
          leg: { sg: sg, pts: [a, q.end], pipe: [run, ro, A], line: 'whole', hook: 0, ground: true, back: back } } });
      }
    }
  }
  function from(node, before, p, ki, fi, seen) {
    var a = [p.x, p.y], sp = Math.hypot(p.vx, p.vy), dir = sp > 1 ? [p.vx / sp, p.vy / sp] : null, ground = sc.solid(a[0], a[1], 60) < R + 2.5, level = Math.abs(sc.floor(a[0] + 10, a[1] - 20) - sc.floor(a[0] - 10, a[1] - 20)) < 1;
    [1, -1].forEach(function (first) {
      var w = field[fi](a, first), key = w && w.map(function (l) { return l.sg + l.pts.map(function (q) { return Math.round(q[0] / 12) + ',' + Math.round(q[1] / 12); }).join(' '); }).join('/'); if (!w || seen[key] || w.length > (ki ? 3 : 6) - node.depth) return; seen[key] = 1;
      var leg = w[0], sg = leg.sg, back = ground && !dir && level && side(lv.stars, snap.got, a[0]) !== sg, end = w.length === 1, mark = { fails: 0 }, rest = 0, later = 0, tans = [null];
      w.forEach(function (l, i) { if (i === 1) later = -rest; rest += l.len / 1200 + l.up / 280 + l.air / 600 + (i ? 1.4 : 0); });
      later = w.length > 1 ? later + rest : 0;
      // directions to leave in: as the way goes (null); a moving ball: as it moves, or straight down when that is the wrong side; one that lies on the ground: along the ground (a steep line right beside it only stops it)
      if (dir) { if (dir[0] * sg > 0.05) tans.push(dir); if (dir[0] * sg <= 0.5) tans.push([0.1 * sg, 0.995]); if (ki) tans.shift(); }
      else if (ground) { var fy = sc.floor(a[0] + sg * 10, a[1] - 20) - sc.floor(a[0], a[1]), fl = Math.hypot(10, fy); if (dirAt(leg.pts, 0, 1)[1] < -0.55) tans = []; if (fl < 20) tans.push([sg * 10 / fl, fy / fl]); }
      function add(tan, line, round, reach, extra) {
        var d0 = tan || dirAt(leg.pts, 0, 1), hook = !ground && ((dir && dir[0] * sg < 0.2) || d0[1] < -0.1) ? clamp(30 + sp * 6, 45, 90) : 0, own = back ? 2 : 1;
        todo.push({ kind: 'track', later: later, from: p, node: node, way: mark, own: own, cost: node.cost + own + rest + p.t / 400 + (ki ? 0.1 : 0) + extra, args: { before: before, at: node.t + p.t, from: node.t + p.t, max: node.t + p.t + 700, v: 4, air: end && line !== 'wall', goal: end ? null : leg.pts[leg.pts.length - 1], port: leg.port,
          leg: { sg: sg, pts: leg.pts, tan: tan, reach: reach, round: round, line: line, hook: hook, ground: ground, back: back } } });
      }
      tans.forEach(function (tan, ti) {
        [40, 90].forEach(function (round, ri) { [70, 140, 260].forEach(function (reach, di) {
          if (!tan && di || di === 2 && (!ground || dir) || ki && ri) return;
          var x = ti * 0.02 + ri * 0.03 + (di === 2 && !tans[1] ? -1 : di) * 0.02;
          add(tan, 'whole', round, reach, x); if (ki) return;
          if (!ground && fi !== 1) add(tan, 'fall', round, reach, x - 0.02);
          if (end) { add(tan, 'short', round, reach, x - 0.02); if (!di && !ri) add(tan, 'wall', round, reach, x + 0.1); }
        }); });
        if (!ti && !ki && leg.up <= 30 && (ground || fi !== 1)) add(tan, 'none', 40, 70, -0.8 - leg.air / 600);
      });
    });
  }
  function known(r) { var b = [r.bx, r.by, r.vx * 8, r.vy * 8], k = nodes.some(function (n) { return dist(n, b) + dist(n.slice(2), b.slice(2)) < 14; }); if (!k) nodes.push(b); return k; }
  function job(c) { prepare(c); return { S: snap, name: 'ride', args: c.args }; }
  function prepare(c) {                              // work out what is drawn, and whether it can succeed at all. -> false: no room for it
    if (c.gone || !c.args.leg || c.args.path) return !c.gone;
    var q = shape(sc, c.args.leg); if (!q) { c.gone = true; return false; }
    c.args.path = q.path; c.args.lines = q.lines; var x = null, bad, len = 0;
    [4, 2.5, 6].forEach(function (v) {               // how fast? the speed that works also when a press gives a little more or less than expected
      if (x && (!bad || c.args.launch)) return; c.args.v = v; var g = [2.1, 2.7].map(function (gain) { return guess(sc, lv, c.args, c.from, side(lv.stars, snap.got, c.from.x), q, gain); }), n = (g[0].ok ? 0 : 1) + (g[1].ok ? 0 : 1);
      if (!x || n < bad) { bad = n; x = g[0].ok ? g[0] : g[1]; x.v = v; x.bad = n; }
    }); c.args.v = x.v; c.args.guess = x; q.lines.forEach(function (l) { len += DP.pathLen(l[0]); });
    if (bad === 2) { var k = x.why + Math.round(x.steps / 8) + c.args.leg.line + c.args.leg.sg; bad += c.node.dull[k] = (c.node.dull[k] || 0) + 1; }        // one of many that fail in the same way
    c.next = c.node.cost + (len ? c.own : 0.2) + len / 600 + x.n * 0.25 + (x.steps + c.args.from - c.node.t) / 400 + x.risk * 1.5 + (c.later || 0) + (bad < 2 ? bad * 0.6 : 1.5 + bad);
    return true;
  }
  // nothing to draw: let it go, or presses only. First where the ball comes past a place by itself from which a flight to the star is possible
  var root = { snap: snap, t: 0, events: [], cost: 0, depth: 0, dull: {} }, cuts = snap.rope ? [0, 30, 60, 90] : [0];
  for (var ci = 0; ci < cuts.length; ci++) {
    var ev0 = snap.rope ? [{ t: cuts[ci], type: 'cut' }] : [], dr = yield* kit.run(pool, lv, snap, 'drift', { before: ev0, at: cuts[ci] }), sure = dr.star ? { steps: dr.star, presses: [], risk: 0 } : null;
    for (var pi = 0; pi < dr.path.length && !sure; pi++) { var pp = dr.path[pi]; if (sc.solid(pp.x, pp.y, 30) < R + 3) continue; if (kit.late()) yield; sure = sc.fly({ x: pp.x, y: pp.y, vx: pp.vx, vy: pp.vy, wait: 1 }, 400); if (sure) sure.steps += pp.t; }
    todo.push({ kind: 'press', node: root, way: { fails: 0 }, own: 0.1, cost: 0.1 + cuts[ci] / 400 + (sure ? sure.presses.length * 0.25 + sure.steps / 400 + sure.risk * 1.5 : 2.4), args: { before: ev0, at: 0, from: 0, max: 700, v: 5, air: true, goal: null, path: null, guess: { ok: !!sure, why: 'press', steps: sure ? sure.steps : 0 } } });
  }
  yield* expand(root);
  while (todo.length && !over()) {
    todo.sort(function (p, q) { return rank(p) - rank(q); });
    var c = todo.shift(); if (c.more) { if (good && good.cost < rank(c)) break; yield* c.more.apply(null, c.args); continue; }
    if (kit.late()) yield;        // many candidates may turn out to have no room, one after the other
    if (!prepare(c)) continue; if (c.next != null) { c.cost = c.next; c.next = null; todo.push(c); continue; }
    if (good && (tried > good.first + 6 || good.cost - 0.1 < rank(c) + Math.min(good.cost - good.prior, 1.2) * 0.8)) break;
    if (pool) kit.hint(pool, [c].concat(todo.slice(0, 14).filter(function (q) { return !q.more && (q.args.path || !q.args.leg || kit.now() < kit.ctl.deadline) && prepare(q); })), job);
    tried++; if (!good && hope <= 0) break; var r = yield* kit.run(pool, lv, snap, 'ride', c.args);
    hope -= r.simSteps ? 1 : 0.4;
    if (!r.ok) { var e = Math.round(r.bx / 4) + ',' + Math.round(r.by / 4) + r.why; c.way.fails += c.way[e] ? 4 : 1; c.way[e] = 1; continue; }
    var events = c.args.before.concat(r.draw, r.presses.map(function (t) { return { t: t, type: 'press' }; })), cost = c.node.cost + (c.args.leg && !r.len ? 0.2 : c.own) + r.len / 600 + r.presses.length * 0.25 + (r.steps - c.node.t) / 400 + r.risk * 1.5;
    if (c.args.goal) { c.way.fails += 8; if (!known(r)) { hope += 10; yield* expand({ snap: r.snap, t: r.steps, events: events, cost: cost, depth: c.node.depth + 1, dull: {} }); } }
    else if (skip > 0) { skip--; c.way.fails += 4; }       // that did not work the last time
    else if (!good || cost < good.cost) good = { first: good ? good.first : tried, cost: cost, prior: c.cost, kind: c.kind, steps: r.steps, events: events };
  }
  if (!good) return null;
  // the winner once more in one go, exactly as the page will do it
  var ev = good.events.map(function (e, i) { return [e, i]; }).sort(function (p, q) { return p[0].t - q[0].t || p[1] - q[1]; }).map(function (e) { return e[0]; });
  f = yield* DP.jobs.rollout(lv, snap, { events: ev, until: 'star', maxSteps: good.steps + 5 });
  if (!f.ok) return null;
  ev.forEach(function (e) { if (e.type === 'stroke') drawn[keyOf(DP.makeGeom(e.raw))] = 1; });
  return { ok: true, kind: good.kind, events: ev, result: { ok: true, steps: f.steps, got: f.got } };
}
DP.jobs = DP.jobs || {}; DP.jobs.ride = ride; DP.jobs.drift = drift;
DP.ride = plan;
DP.trackKit = { scene: scene, swept: swept, corners: corners, side: side, rub: rub, loose: loose, turner: turner, drawn: drawn, keyOf: keyOf };
})();
