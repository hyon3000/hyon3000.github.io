/* Doodle - kinds of maps with doors, trapdoors, trampolines and portals.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* doors and buttons that want a weight: a wall with a hall on each side, perhaps with an attic over the start that opens only from behind; a house with rooms on top of each other; shafts with a door at the bottom, at the top, at the bottom ... */
DP.kind({ id: 'door', min: 7, build: function (g) {
  var v = g.variant(['wall', ['house', 10], ['lock', 14]]), n = g.n, big = g.level > 15, low = g.rr(630, 690), up = g.lerp(170, 280), end = g.last, xd = end ? g.rr(470, 640) : g.rr(430, 540), h = g.lerp(110, 86), edge = end ? W : 1060, i, y;                  // end: nothing follows this scene, the map ends at its right edge
  function enter(x, u, rest) { g.enter(x, low, Math.min(u, x * 0.9), rest); }
  function shelf(x0, x1, top) { g.block(x0, top, x1, top + 18, 'slab'); return top; }
  function gate(x, yf, bx, by) { g.door(x - 9, yf - h, x + 9, yf, bx, by); }                          // a door that stands on y = yf
  function ledge(x, x0, x1, top, first) { g.way(x, top - 24, first || 0, 'stand', function () { shelf(x0, x1, top); }); }                                            // a place on a ledge, and on a low block of height k: both are only built when a star comes there
  function post(x, k, first) { var yf = g.gy(x); k = Math.max(0, k); g.way(x, yf - k - 24, first || 0, 'stand', function () { if (k) g.block(x - 32, yf - k, x + 32, yf + 4); }); }
  if (v === 'wall') {                               // the button on a shelf behind the wall
    var xb = xd + g.rr(110, 170), attic = big && end && g.chance(0.6), ya = g.rr(205, 235), wide = big && g.chance(0.5), p = xd + g.rr(100, 150), pe = p + (wide ? g.rr(280, 330) : g.lerp(90, 220)), hole = wide || g.d > 0.4, far = hole && big ? low + g.rr(-80, 20) : low;
    enter(xd - g.rr(135, 185), attic ? Math.min(up, low - ya - 95) : up, hole ? [[p, low], [pe, far]] : null); if (hole) g.pit(p, pe);
    g.block(xd - 14, 0, xd + 14, attic ? ya - h : low - h); gate(xd, low, xb, shelf(xb - 55, xb + 55, low - 251));
    if (!big) { if (n > 1) g.spot(xd + 52); g.star(g.rr(1000, 1140)); }
    else {
      ledge(xd - 75, xd - g.rr(120, 150), xd - 14, low - h - g.rr(60, 120)); g.way(xd + 52, null, 0.2);
      if (wide) { y = low - g.rr(20, 90); g.block((p + pe) / 2 - 34, y, (p + pe) / 2 + 34, DEEP); g.way((p + pe) / 2, y - 24, -0.2); }
      post(g.rr(Math.max(pe + 50, edge - 130), edge - 50), g.rr(-20, 40), 0.1);
      y = far - g.rr(175, 205); if (attic) { shelf(edge - g.rr(180, 200), edge, y); g.way(edge - 35, y - 24, 0); } else ledge(edge - 60, edge - g.rr(120, 200), edge, y, g.pick([-1, 0]));
      i = g.rr(xb + 160, edge - 190); ledge(i, i - g.rr(45, 65), i + g.rr(45, 65), g.rr(attic ? 300 : 190, 330), attic ? 0.3 : -0.5);
      if (attic) {
        var x0 = g.first ? 0 : 90, xs = x0 + g.rr(70, 120), hs = g.rr(30, 70); if (x0) g.block(x0 - 24, 0, x0, ya + 22);
        g.block(xd - 14, ya, xd + 14, low - h); g.block(x0, ya, xd - 14, ya + 22); gate(xd, ya, edge - 132, y); g.block(x0, ya - hs, xs, ya); shelf(xd + 14, xd + 110, ya);
        g.way(xd + 66, ya - 24, 0); if (xd - 110 > xs + 170) g.way(g.rr(xs + 170, xd - 110), ya - 24, 0.4); g.way((x0 + xs) / 2 + 6, ya - hs - 24, -2);
      }
    }
    g.twist('blade', function () { return wide ? false : g.blade(hole ? (p + pe) / 2 : 900, low - (hole ? 120 : 70), 60); }); g.twist('patrol', function () { return big ? false : g.guard(xd + 20, g.stars[0].x - 45); }); g.twist('spikes', function () { g.spike(xd - 120, xd - 50); });
    g.twist('gust', function () { return hole && !wide && g.gust(p, low - 210, pe, low - 20); });
  } else if (v === 'house') {                       // up through the storeys, the stairwell at the other end each time, or down through them when the door at the top is the nearer one. u: px from the front door
    var f = !big ? 1 : n < 3 ? g.int(1, 2) : n < 4 ? g.int(1, 3) : g.int(2, 3), inner = big && g.chance(0.6) || n > 3, back = end && g.d > 0.45 && g.chance(0.5), shut = f === 2 && end && g.chance(0.5), down = f > 1 && (f === 2 ? !shut : back), before = back || shut || end && f < 3 && g.chance(0.6), len = f > 1 ? (end ? g.rr(430, 540) : g.rr(400, 470)) : inner ? g.rr(340, 430) : g.rr(250, 330), x0 = end ? (f > 1 ? g.rr(390, 470) : g.rr(400, 560)) : g.rr(360, 400), x1 = x0 + len, T = big ? 20 : 26, s = big ? Math.max(h + 34, g.rr(134, 146)) : h + T, roof = low - s * f, top = low - s * (f - 1);
    var X = function (u) { return back ? x1 - u : x0 + u; }, box = function (a, b, y0, y1, look) { g.block(Math.min(X(a), X(b)), y0, Math.max(X(a), X(b)), y1, look); }, buttons = [[X(len * 0.38), roof], [X(len * 0.12), roof], [X(len + 60), low]];       // on the roof, one behind the house
    var door = function (u, yf) { var k = buttons.shift(); gate(X(u), yf, k[0], k[1]); }, room = function (u, yf, first) { g.way(X(u), yf - 24, first || 0, 'nook'); };
    var side = function (u, holes) { var y0 = roof; holes.forEach(function (q) { box(u - 12, u + 12, y0, q - h); y0 = q; }); if (y0 < low) box(u - 12, u + 12, y0, low + 10); };        // an outer wall with doorways that stand on the heights `holes`, from the top down
    var porch = function () { var yp = f === 2 ? top : low - h - g.rr(24, 44), wp = g.rr(95, 115), make = function () { box(-wp, -12, yp, yp + 18); }; if (f === 2) make(); g.way(X(-58), yp - 24, 0, 'stand', f === 2 ? null : make); };
    var chimney = function () { var u = len * g.rr(0.72, 0.84), hc = g.rr(34, 70), make = function () { box(u - 26, u + 26, roof - hc, roof); }; if (g.chance(0.5)) make(), make = null; g.way(X(u), roof - hc - 24, 0, 'stand', make); };
    enter(x0 - g.rr(150, 190), up);
    side(0, f === 2 && !shut ? [top, low] : [low]); side(len, f === 3 ? [top] : []); door(0, low); if (f > 1 && !shut) door(f === 3 ? len : 0, top);          // shut: no door at the top
    for (i = 1; i <= f; i++) { y = low - s * i; if (i === f) box(-12, len + 12, y, y + T, 'ceil'); else if (i % 2) box(12, len - 104, y, y + T, 'ceil'); else box(104, len - 12, y, y + T, 'ceil'); }
    if (before && !back) porch(); if (before) { chimney(); if (f < 3) post(back ? g.rr(X(-160), 1150) : g.rr(X(len) + 90, edge - 50), g.rr(20, 80), 0.3); } if ((back || !before) && !(down && f > 2)) porch();                  // roof and yard first, or on the way out
    if (f === 1) {
      if (inner) { i = len * g.rr(0.46, 0.54); box(i - 9, i + 9, roof + T, low - h); door(i, low); room(i - 65, low, 0.3); }
      if (big) room(len - 60, low, -2); else g.way(X(len - 60), low - 24, -2);
      if (!before) { chimney(); post(g.rr(X(len) + 90, edge - 50), g.rr(20, 80), 0.3); }
    } else {
      var inside = [[len - 54, low], [len - 170, low - s], [76, low - s]]; if (f > 2) inside.push([170, top], [len - 56, top]); if (down) inside.reverse();
      function balcony() { if (f > 2) g.way(X(len + 78), top - 24, 0.1); } if (down) balcony();
      inside.forEach(function (q, k) { room(q[0], q[1], k === inside.length - 1 ? -2 : k % 2 ? 0.3 : 0.1); }); if (!down) balcony(); else if (f > 2) porch();
      if (f > 2) { box(len / 2 - 9, len / 2 + 9, top + T, low - s - h); door(len / 2, low - s); box(len + 12, len + 115, top, top + 18); }
      if (!before) { chimney(); if (f < 3) post(edge - 50, g.rr(20, 80), 0.3); }
    }
    g.twist('blade', function () { return big ? false : g.blade(x0 - 40, roof - 40, 60); }); g.twist('spikes', function () { return back && n < 2 ? false : void g.spike(x0 - 130, x0 - 60); });
  } else {                                          // shaft by shaft, up in one, down in the next. A high door has a landing in front of it
    var m = n > 3 && end ? g.int(2, 3) : 2, step = !end ? g.rr(283, 300) : m < 3 ? g.rr(290, 340) : g.rr(283, 300), q = !end ? g.rr(360, 400) : m < 3 ? g.rr(390, 450) : g.rr(285, 315), hi = big ? g.int(0, 1) : 0, xl = 0, x, yh;       // xl: left end of the shaft
    enter(q - g.rr(95, 130), m < 3 ? Math.min(up, 240) : g.rr(120, 190));
    if (big && g.first) ledge(50, 0, g.rr(95, 120), g.rr(190, 260), 0.4);
    for (i = 0; i < m; i++, hi = 1 - hi, xl = x + 14) {
      x = q + step * i; yh = hi ? g.rr(290, 350) : low;
      if (hi) { if (i) post(x - 65, g.rr(-50, 60)); g.way(x - 66, yh - 24, 0); shelf(x - 110, x - 14, yh); g.block(x - 14, yh, x + 14, low + 10); gate(x, yh, x + 54, shelf(x + 14, x + 94, low - g.rr(125, 160))); }
      else { if (big) ledge(x - 66, x - 110, x - 14, low - h - g.rr(100, 150)); if (i) post(xl + 60, g.rr(-50, 60)); gate(x, low, x + 54, shelf(x + 14, x + 94, g.rr(170, 220))); }
      g.block(x - 14, 0, x + 14, yh - h);
    }
    if (hi) {                                       // the last shaft is entered from below
      if (big) { post(edge - 50, g.rr(-50, 60)); ledge(xl + 55, xl, xl + 105, low - g.rr(180, 220)); ledge(edge - 60, edge - 115, edge, g.rr(230, 290), -2); } else g.way(1140, null, -2);
    } else {
      ledge(edge - 60, edge - 110, edge, g.rr(290, 350), g.pick([-2, 0]));
      x = g.rr(xl + 160, xl + 190); y = low - g.rr(110, 190); g.block(x - 30, y, x + 30, low + 4); g.way(x, y - 24, 0); post(edge - 50, g.rr(-60, 60), -1);
    }
    g.twist('spikes', function () { g.spike(q + 105, q + 155); });
  }
} });

/* the ball waits on a trapdoor: first build what should catch it, then put a weight on the button */
DP.kind({ id: 'hatch', min: 12, build: function (g) {
  var v = g.variant(['shelf', ['shaft', 14], ['bridge', 16], ['storeys', 17]]), n = g.n, late = g.level > 15, low = g.rr(690, 725), T = 26, w = 52, y1, xh, x, y, i, k, a, b, end, s;          // w: half the width of a trapdoor
  function floor(x0, x1, y, hx, bx, by) { if (hx - w > x0 + 4) g.block(x0, y, hx - w, y + T); if (x1 > hx + w + 4) g.block(hx + w, y, x1, y + T); g.door(hx - w, y + 2, hx + w, y + 18, bx, by); }                    // a floor with a trapdoor at hx, its button at (bx, by)
  function stone(x, y, h, must) { g.block(x - 31, y - h, x + 31, y + 4); (must ? g.star : g.spot).call(g, x, y - h - 24); }                                                                   // a block with a star on it
  if (v === 'shelf') {                              // spikes below the trapdoor
    y1 = g.rr(270, 340); xh = n > 4 ? g.rr(310, 400) : g.first ? g.rr(230, 400) : g.rr(200, 280); x = xh + w + (n > 2 ? g.rr(165, 215) : g.rr(70, 130)); b = x + g.rr(80, 130); a = late ? Math.max(b + 230, g.rr(860, 960)) : W;
    end = late ? g.ledge(a, low, low - g.lerp(50, 150)) : [[W, low]]; g.ground([[0, y1], [xh - w - 2, y1], [xh - w, low]].concat(end)); if (late) g.cliff(a, low - g.lerp(50, 150));
    floor(xh - w, x, y1, xh, b, null); g.spike(xh - w + 10, xh + g.lerp(100, 160));
    if (xh > 300 && n > 1) stone(xh - g.rr(210, 240), y1, g.rr(24, 60)); if (n > 2) stone(x - 32, y1, g.rr(20, 44));
    y = g.rr(y1 + 160, low - 150); if (n > 1) { g.slab(x + 10, y, 130, 0); g.spot(x + 20, y - 33); } if (n > 3) stone(b + 125, low, g.rr(70, 170)); if (late) g.goal(); else g.star(g.rr(880, 1140));
    g.twist('blade', function () { return g.blade(xh + g.rr(60, 130), (y1 + low) / 2 + 20); }); g.twist('patrol', function () { return late ? g.guard(b + 40, a - 6) : g.guard(b + 40, g.stars[g.stars.length - 1].x - 45); });
  } else if (v === 'shaft') {                       // one trapdoor below the other, a chamber on every landing; its button opens the next one
    k = n < 3 ? 2 : n > 4 ? 3 : g.int(2, 3); b = k === 3 ? g.rr(152, 164) : g.rr(165, 200); low = 725; y1 = low - k * b; a = [g.rr(150, 200), g.rr(150, 200)]; s = g.chance(0.5) ? 1 : -1; xh = a[0] + g.rr(150, 260); x = xh - w - a[0]; end = xh + w + a[1];
    g.ground([[0, y1], [x, y1], [x + 2, low], [W, low]]); if (n > 3) stone(end - 34, y1, g.rr(24, 60));
    floor(x, end + T, y1, xh, xh - s * (w + 44), y1); if (n > 1) g.sill(end + T / 2, low, g.rr(18, 26)); g.block(end, y1 + T, end + T, n > 1 || !g.last ? low - 90 : low + 10);
    for (i = 1; i <= k; i++, s = -s) {
      y = y1 + i * b; if (i === k) s = -1; var q = s < 0 ? x : end;                                     // the last chamber lies on the left: the way out is on the right
      if (i < k) { floor(x, end, y, xh, q - s * 92, y); g.block(s < 0 ? xh + w : x, y - b + T, s < 0 ? end : xh - w, y); }
      if (i === k || n > 1) g.spot(q - s * 34, y - 24, 'nook');
    }
    if (n > 1) stone(Math.min(1130, end + T + g.rr(130, 260)), low, g.rr(60, 200), true); else g.places[g.places.length - 1].must = true;
  } else if (v === 'bridge') {                      // a bridge of trapdoors over a ravine, pillars far below
    k = n < 4 ? 2 : n > 4 ? 3 : g.int(2, 3); y1 = g.rr(230, 330); a = g.rr(110, 190); s = g.rr(60, k > 2 ? 80 : 105); b = a + k * (2 * w + s) + 30; y = y1 + g.rr(120, 190); x = b + g.rr(40, 90);          // a, b: from bank to bank, s: from trapdoor to trapdoor. The buttons lie on the banks, not where the ball rolls over them
    g.ground([[0, y1], [a, y1], [x, y], [W, y]]); g.pit(a, x);
    for (i = 0; i < k; i++) {
      xh = a + 4 + w + i * (2 * w + s); g.block(xh + w, y1, xh + w + s, y1 + 18, 'slab'); g.door(xh - w, y1 + 1, xh + w, y1 + 17, g.first && !i ? a - 50 : x + 50 + 70 * (i - g.first), g.first && !i ? y1 : y);
      end = y1 + (i ? g.rr(170, 280) : g.rr(205, 260)); g.block(xh - 40, end, xh + 40, DEEP); g.sill(xh - 35, end, n > 1 || !g.last ? 16 : 54); g.sill(xh + 35, end, n > 1 || !g.last ? 16 : 54); if (i < k - 1 || n > 1) g.spot(xh, end - 24); else g.star(xh, end - 24);
    }
    if (n > 1) stone(Math.min(1130, x + 90 + 70 * (k - g.first) + g.rr(0, 100)), y, g.rr(50, 150), n < 4); if (n > 3) g.star(xh + w + s - 26, y1 - 24);                  // the last one: back up at the end of the bridge
  } else {                                          // storeys: down through one trapdoor, back along the floor below, down through the other one, out at the bottom
    y1 = g.rr(290, 340); y = (y1 + low) / 2; x = g.rr(60, 110); end = g.rr(840, 950); xh = end - g.rr(115, 220); k = x + g.rr(140, 230); a = (k + xh) / 2;
    g.ground([[0, y1], [x, y1], [x + 2, low], [W, low]]); floor(x, end + T, y1, xh, g.rr(k, a), y1); floor(x, end, y, k, a + g.rr(60, 120), low); g.block(end, y1 + T, end + T, low - 100);
    if (n > 3) stone(xh - g.rr(140, 180), y1, g.rr(30, 80)); stone(a + g.rr(-40, 60), y, g.rr(30, 56)); g.spot(x + 40, y - 24, 'nook'); stone(a - g.rr(30, 80), low, g.rr(30, 60), n < 2); if (n > 1) stone(Math.min(1130, end + T + g.rr(100, 180)), low, g.rr(60, 200), true);
  }
  if (v === 'storeys' && n > 3) g.ball(g.rr(45, 90)); else g.ball(v === 'bridge' ? a + 4 + w : xh, y1 + 2 - 15);
} });

/* a pit with a trampoline for a floor, posts between several of them, a flight of springy boards over nothing, or a house around a trampoline shaft */
DP.kind({ id: 'bounce', min: 8, build: function (g) {
  var v = g.variant(['pit', ['boards', 13], ['shaft', 16]]), n = g.n, first = g.first !== false, last = g.last !== false, plain = n === 1 && g.level < 16, x0 = g.rr(170, 260), x1, y0, i, c, y, m, t, up, far, end = !last || g.chance(0.5);                 // end: the last star is the one on the bank
  function plank(cx, cy) { g.slab(cx, cy, g.rr(100, 150), 0); g.spot(cx, cy - 33); }
  function above(cx, cy, high) { g.spot(cx, cy - (high ? g.rr(195, 255) : g.rr(100, 150)), 'bounce', { like: 1.4 }); }          // over a trampoline whose top is at cy
  function goal(cx, cy) {                           // on the bank: a post, a balcony on a post, or just the ground
    var k = g.int(n < 3 ? 1 : 0, 2), hh = g.rr(60, 130); if (k === 1) g.block(cx - 32, cy - hh, cx + 32, cy + 8); if (k === 2) { hh += 70; g.block(cx + 30, cy - hh, cx + 46, cy + 8); g.block(cx - 60, cy - hh - 18, cx + 46, cy - hh); hh += 18; }
    g.spot(cx - (k === 2 ? 14 : 0), cy - (k ? hh : 0) - 24);
  }
  if (v === 'pit' && plain) {
    var low = g.rr(570, 630); y0 = low - g.rr(150, 190); far = y0 - g.lerp(16, 24); x1 = x0 + g.lerp(330, 640) * g.rr(0.92, 1.05);
    g.ground([[0, y0 - 14], [x0, y0], [x0 + 4, low], [x1, low], [x1 + 4, far], [1200, far]]); g.pit(x0 + 4, x1, 'bounce'); g.star(g.rr(x1 + 90, 1140));
    g.twist('blade', function () { return g.blade((x0 + x1) / 2, y0 + 40); }); g.twist('patrol', function () { return g.guard(x1 + 8, g.stars[g.stars.length - 1].x - 45); });
  } else if (v === 'pit') {                         // trampolines on the floor of a pit, posts between them
    m = n < 4 ? 2 : g.int(2, 3); x0 = g.rr(120, 180); x1 = x0 + [0, 0, 640, 820][m] * g.rr(0.95, 1.05); y0 = g.rr(390, 480); y = y0 + g.rr(-80, 60); up = (x1 - x0) / m; i = g.chance(0.5); low = 735; c = [];
    g.ground([[0, y0], [x0, y0], [x0 + 3, low], [x1 - 3, low], [x1, y], [1200, y]]);
    for (var k = 0; k < m; k++) {
      var a = x0 + k * up + (k ? 34 : 3), b = x0 + (k + 1) * up - (k < m - 1 ? 34 : 3); t = low - 7; if (g.chance(0.4)) { t = low - g.rr(40, 80); g.block(a, t + 7, b, low + 8); }
      g.pad((a + b) / 2, t, b - a); above((a + b) / 2 + g.rr(-30, 30), t - 7, (k % 2 === 0) === i);
      if (k < m - 1) { t = g.rr(n < 3 ? 370 : 410, n < 3 ? 450 : 580); g.wall(b, b + 68, t); g.spot(b + 34, t - 24); c.push([b + 34, t]); }
    }
    if (!end) goal(Math.min(1120, x1 + g.rr(100, 170)), y);
    if (n > 3 || g.chance(0.3)) { if (g.chance(0.5) || m < 3) { a = c.length ? c[c.length - 1] : [x0 + 150, y0]; plank(a[0], Math.min(300, a[1] - g.rr(180, 250))); } else plank(x0 + up * 1.5, g.rr(190, 300)); }           // a trapeze
    if (end) goal(Math.min(1120, x1 + g.rr(100, 170)), y);
    g.twist('blade', function () { return g.blade(x0 + up / 2, y0 - 60, 60); });
  } else if (v === 'boards') {
    m = plain ? (g.d > 0.5 ? 3 : 2) : n < 3 ? 2 : n < 5 ? 3 : g.int(3, 4); x0 = plain ? x0 : g.rr(130, 175); var step = m < 4 ? g.lerp(200, 235) : g.rr(196, 206); y0 = m < 4 ? g.rr(230, 290) : g.rr(190, 240); x1 = x0 + step * (m + 0.75); far = plain ? y0 + 200 : y0 + g.rr(150, 330); y = y0 + 190;
    if (plain) { g.ground([[0, y0 - 14], [x0, y0], [x1, far], [1200, far]]); g.pit(x0, x1); } else { g.ground([[0, y0], [x0, y0], [x0 + 4, 765], [x1 - 4, 765], [x1, far], [1200, far]]); g.spike(x0 + 12, x1 - 12, 765); }
    c = []; i = g.chance(0.5);
    for (k = 0; k < m; k++) { t = x0 + step * (k + 0.75); g.pad(t, y, 100); if (!plain) above(t + g.rr(-15, 15), y - 7, (k % 2 === 0) === i); c.push([t, y]); y += plain ? g.rr(50, 80) : g.rr(30, 80) * (k === 1 && m > 2 && g.chance(0.5) ? -1 : 1); }
    if (plain) g.star(g.rr(x1 + 60, 1140)); else if (!end) goal(Math.min(1130, x1 + g.rr(90, 150)), far);
    if (!plain && (n > 3 || g.chance(0.3))) { y = y0 + g.rr(290, 380); if (g.chance(0.5)) { g.block(x0 - 4, y, x0 + 76, y + 20); g.spot(x0 + 38, y - 24, 'stand'); g.places.unshift(g.places.pop()); g.places.forEach(function (p, q) { p.rank = q; }); } else plank((c[m - 1][0] + c[m - 2][0]) / 2, Math.max(120, c[m - 1][1] - g.rr(330, 400))); }
    if (end && !plain) goal(Math.min(1130, x1 + g.rr(90, 150)), far);
  } else {                                          // a house: storeys on both sides of a shaft with a trampoline at the bottom, between two hills or in the open
    m = n < 3 ? 2 : n < 5 ? g.int(2, 3) : 3; var w = g.rr(165, 205), wl = g.rr(210, 300), wr = g.rr(210, 300), xa = Math.max(wl + 90, 600 - w / 2 + g.rr(-120, 60)), xb = xa + w, T = 20, base = 740, hh = g.rr(142, 154), l = base - g.rr(0, 20), r = l - g.rr(50, 90), tl = l - m * hh, tr = r - m * hh;
    if (g.chance(0.5)) { i = l; l = r; r = i; i = tl; tl = tr; tr = i; }
    var hill = !first || g.chance(0.5), rise = !last || g.chance(0.5); far = [];
    g.ground((hill ? [[0, tl], [xa - wl - 18, tl], [xa - wl - 16, l]] : [[0, l]]).concat([[xa, l], [xa + 1, base], [xb - 1, base], [xb, r]], rise ? [[xb + wr + 16, r], [xb + wr + 18, tr], [1200, tr]] : [[1200, r]])); g.pad((xa + xb) / 2, base - 7, w - 4);
    if (!hill) g.block(xa - wl - 18, tl, xa - wl, l + 6); if (!rise) g.block(xb + wr, tr, xb + wr + 18, r + 6);
    above((xa + xb) / 2 + g.rr(-20, 20), base - 14, true);
    for (k = 1; k <= m; k++) {
      g.block(xa - wl - 18, l - k * hh, xa, l - k * hh + T, 'ceil'); g.block(xb, r - k * hh, xb + wr + 18, r - k * hh + T, 'ceil');
      g.spot(xa - wl + g.rr(40, 90), l - (k - 1) * hh - 24, 'nook'); g.spot(xb + wr - g.rr(40, 90), r - (k - 1) * hh - 24, 'nook');
    }
    goal(xb + wr - g.rr(60, 110), tr); y0 = tl; x0 = xa - wl + 70;
  }
  if (n === 1 && !plain) g.pick(g.places.slice(v === 'shaft' ? -1 : 1)).must = true;
  if (v === 'shaft') g.ball(x0 - g.rr(10, 60), y0 - 15);
  else { g.ball(g.rr(45, 90)); g.twist('gust', function () { return g.gust((x0 + x1) / 2 + 40, y0 - 40, (x0 + x1) / 2 + 180, y0 + 140); }); }
} });

/* rooms that only pairs of portals join */
DP.kind({ id: 'portal', min: 10, build: function (g) {
  var v = g.variant(['rooms', ['stairs', 15], ['detour', 20]]), n = g.n, big = g.level > 15, low = g.rr(650, 710), end = g.last, xm = end ? g.rr(480, 700) : g.rr(430, 560), edge = end ? W : 1060, up, x, y, i, k;
  function ledge(a, x0, x1, top, first) { g.way(a, top - 24, first || 0, 'stand', function () { g.block(x0, top, x1, top + 18, 'slab'); }); }                          // a place on a ledge, and on a low block of height k: both are only built when a star comes there
  function post(a, up2, first) { var q = Math.max(0, up2); g.way(a, low - q - 24, first || 0, 'stand', function () { if (q) g.block(a - 32, low - q, a + 32, low + 4); }); }
  if (v === 'rooms') {                              // side by side: out of the wall high up on the other side; from there perhaps back into an attic over the start
    var attic = big && end && g.chance(0.55), ya = g.rr(205, 235), s = g.rr(150, 200), hb = g.lerp(60, 190), t = low - hb; y = low - g.lerp(180, 420) * (big ? g.rr(0.7, 1) : 1);
    up = g.lerp(50, 130) * g.rr(0.85, 1.15); g.enter(xm - g.rr(210, 270), low, g.rr(100, 200)); g.block(xm - 14, 0, xm + 14, low + 10); g.wall(xm - 110, xm - 14, low - up);
    g.portal(xm - 60, low - up - 28, -1, xm + 50, y - 28, 1); g.block(xm + 14, y, xm + s, y + 24);
    x = attic ? g.rr(Math.max(xm + s + 60, 860), 940) : g.rr(Math.max(xm + s + 130, edge - 190), edge - 100); k = low - up - 52 - g.rr(70, 110);
    if (big && (!attic || k > ya + 120)) ledge(xm - 75, xm - g.rr(120, 150), xm - 14, k, 0.2);
    g.way(xm + s - 28, y - 24, 0, 'portal'); if (big) { ledge(edge - 65, edge - g.rr(120, 140), edge, Math.max(g.rr(190, 330), y - 150), attic || n > 1 ? 0 : -3); if (!attic) g.way(xm + 64, null, 0.3); }
    g.wall(x, x + 90, t); g.way(x + 45, t - 24, attic ? 0.2 : -2);
    if (attic) {                                    // the second pair: at the right end, and in the attic
      var a = g.first ? 0 : 90, turn = g.chance(0.5), e = turn ? a + 50 : xm - 50, d = turn ? 1 : -1, xe = turn ? xm - 14 : a, hw = g.rr(38, 55); k = g.rr(30, 70);
      if (a) g.block(a - 24, 0, a, ya + 22); g.block(a, ya, xm - 14, ya + 22); g.portal(edge - 50, low - 28, -1, e, ya - 28, d); post(edge - 150, g.rr(-60, 40), 0.3);
      g.way(e + d * g.rr(90, 120), ya - 24, 0, 'portal'); g.block(xe - (turn ? 2 * hw : 0), ya - k, xe + (turn ? 0 : 2 * hw), ya); g.way(xe - d * hw, ya - k - 24, -2);
    }
    g.twist('spikes', function () { if (attic) return false; if (big) g.spike(xm + 140, xm + 140 + g.lerp(50, 90)); else g.spike(xm + 30, x - 30); }); g.twist('blade', function () { return g.blade((xm + s + x) / 2, t - 50); });
  } else if (v === 'stairs' && !big) {              // upstairs and downstairs
    y = g.rr(360, 420); var wx = g.rr(520, 760), h0 = g.lerp(70, 150);
    g.ground([[0, low - 60], [200, low], [1200, low]]); g.ball(g.rr(230, 400)); g.block(0, y, 1200, y + 28); g.block(wx, y - h0, wx + 40, y);
    g.portal(1130, low - 28, -1, 60, y - 28, 1); g.way(160, y - 24, 0, 'portal'); g.way(g.rr(wx + 160, 1130), y - 24, -2);
    g.twist('spikes', function () { g.spike(700, 700 + g.lerp(60, 140)); }); g.twist('blade', function () { return g.blade(wx + 20, y - h0 - 90); });
  } else if (v === 'stairs') {                      // two or three storeys: at the end of each one the way into the next, which starts on the other side or above it. Something different stands in the middle of each. As a part of a larger map it is a building: in at the bottom left, out at the top right
    var f = n < 2 ? 2 : n < 4 ? g.int(2, 3) : 3, xa = g.first ? 0 : 150, xb = end ? W : 1010, len = xb - xa, same = f < 3 && !end || g.chance(0.5), T = 26, rise = f < 3 ? low - g.rr(360, 420) : g.rr(214, 226), things = ['block', 'gap', 'hood', 'steps'], dir = 1;
    g.ground([[0, low - 60], [200, low], [1200, low]]); g.ball(g.rr(230, 330));
    if (xa) g.block(xa - 14, 0, xa + 14, low - 120); if (xb < W) { y = low - rise * (f - 1); g.block(xb - 14, 0, xb + 14, y - 120); g.block(xb - 14, y, xb + 14, low + 10); }
    for (i = 0; i < f; i++) {
      y = low - rise * i; var X = function (q) { return dir > 0 ? xa + q : xb - q; }, box = function (p, q, yt, yb, look) { g.block(Math.min(X(p), X(q)), yt, Math.max(X(p), X(q)), yb, look); };        // q: px from the end where the ball comes in
      var what = things.splice(g.int(0, things.length - 1), 1)[0], u = len * (i ? g.rr(0.4, 0.56) : g.rr(0.5, 0.6)), w, floor = [[xa, xb]];
      if (i) g.way(X(g.rr(140, 170)), y - 24, 0.2, 'portal');
      if (what === 'block') { w = g.rr(26, 48); k = f < 3 ? g.lerp(70, 150) : g.rr(50, 80); box(u - w, u + w, y - k, y + 4); g.way(X(u), y - k - 24, 0); }
      else if (what === 'steps') { w = g.rr(75, 100); box(u - w, u + w, y - 40, y + 4); box(u - w + 60, u + w, y - 80, y - 40); g.way(X(u + 30), y - 104, 0); }
      else if (what === 'hood') { w = g.rr(110, 135); box(u + w - 16, u + w, y - 96, y + 4); box(u, u + w, y - 112, y - 96, 'ceil'); g.way(X(u + w - 52), y - 24, -0.2, 'nook'); }
      else { w = g.rr(130, 150); if (i) floor = [[xa, X(u) - w], [X(u) + w, xb]]; else g.pit(X(u) - w, X(u) + w); g.block(X(u) - 42, y, X(u) + 42, i ? y + T : DEEP); g.way(X(u), y - 24, 0); }
      if (i) floor.forEach(function (q) { g.block(q[0], y, q[1], y + T); });
      if (i === f - 1) { w = end ? 0 : 60; k = g.rr(24, 60); box(len - w - 90, len - w, y - k, y); g.way(X(len - w - 45), y - k - 24, -2); }
      else {
        k = g.lerp(20, 90); box(len - 105, len - 14, y - k, y + 4); g.way(X(len - 150), y - 24, 0.4); x = X(len - 60); var out = dir; if (!same) dir = -dir;
        g.portal(x, y - k - 28, -out, dir > 0 ? xa + 60 : xb - 60, y - rise - 28, dir);
      }
    }
    g.twist('spikes', function () { g.spike(xa + 420, xa + 420 + g.lerp(60, 110)); }); g.twist('blade', function () { return g.blade((xa + xb) / 2 + g.rr(-200, 200), low - rise * (f - 1) - 120, 60); });
  } else {                                          // three rooms in a row, the goal in the middle one: the long way round
    var a1 = end ? g.rr(330, 400) : g.rr(310, 350), b1 = end ? g.rr(780, 860) : a1 + g.rr(400, 430), r = end ? W : b1 + 300; y = low - (big ? g.lerp(150, 250) : g.lerp(150, 300));
    up = g.lerp(60, 130); g.enter(a1 - 170, low, g.rr(90, 140)); g.block(a1 - 14, 0, a1 + 14, low + 10); g.block(b1 - 14, 0, b1 + 14, low + 10); g.wall(a1 - 100, a1 - 14, low - up);
    g.portal(a1 - 50, low - up - 28, -1, r - 50, y - 28, -1); g.block(r - 180, y, r, y + 24);
    g.portal(b1 + 50, low - 28, 1, b1 - 50, y - 28, -1); g.block(b1 - 180, y, b1 - 14, y + 24);
    ledge(a1 - 70, a1 - 120, a1 - 14, low - up - 52 - g.rr(70, 130), 0.2); g.way(r - 155, y - 24, 0, 'portal'); ledge(b1 + 70, b1 + 14, b1 + 125, y - g.rr(120, 220)); post(r - 50, g.rr(-40, 60), 0.2);
    g.way(b1 - 155, y - 24, 0.2, 'portal'); ledge(a1 + 72, a1 + 14, a1 + 130, y - g.rr(70, 230), n < 2 && big ? -3 : 0); post((a1 + b1) / 2 + g.rr(0, 30), g.rr(50, 90), 0.2); g.way(a1 + g.rr(60, 90), null, -2);
    g.twist('spikes', function () { if (!end || g.has('patrol')) return false; g.spike(b1 + 140, b1 + 195); }); g.twist('patrol', function () { return n > 1 || g.has('spikes') ? false : g.guard(b1 + 90, 1190); });
  }
} });

})();
