/* Doodle - kinds of maps with guards, blades, wind, dominoes and crates.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* spiked blocks walk up and down in front of the goal; between their ways there are places where the ball is safe */
DP.kind({ id: 'guard', min: 13, build: function (g) {
  var v = g.variant(g.n < 2 ? ['cave', ['island', 18]] : ['cave', ['island', 18], ['steps', 16]]), n = g.n, big = g.level > 15, low = big ? g.rr(640, 690) : g.rr(600, 680), fast = g.lerp(0.9, 1.6), end = g.last, edge = end ? W : 1060, x, y, i, k;
  function walk(x0, x1, yf) { var amp = (x1 - x0) / 2 - 24; g.patrol((x0 + x1) / 2, amp, Math.min(fast, 180 / amp), g.rr(0, 6.28), yf); }                      // up and down the whole way from x0 to x1 on y = yf (left out: the ground)
  function ledge(a, x0, x1, top, first) { g.way(a, top - 24, first || 0, 'stand', function () { g.block(x0, top, x1, top + 18, 'slab'); }); }                          // a place on a ledge that is only built when a star comes there
  function post(a, hw, up, yf, first, maybe) { function make() { g.block(a - hw, yf - up, a + hw, yf + 4); } if (!maybe) make(); g.way(a, yf - up - 24, first || 0, 'stand', maybe && make); }       // a place on a block, `up` px high; maybe: only built for a star
  if (v === 'cave' && !big) {
    x = g.rr(480, 640); var hc = g.lerp(170, 118); g.enter(x - 90, low, g.rr(160, 250)); y = low - hc - g.rr(150, 260); g.block(x, y, W, low - hc, 'ceil'); g.block(1176, low - hc, W, low + 10);
    post(g.rr(x + 80, 1100), 30, g.rr(30, 60), y, 0, true); walk(x + 26, 994); g.way(1130, null, -2);
  } else if (v === 'cave') {                        // one gallery through the rock, or two: in below, up through the shaft at the end, back, and over the top. A step in the middle of each one is a shelter
    var two = g.chance(n < 3 ? 0.4 : 0.65), h = g.lerp(150, 126), T = 34, y2 = low - h - T, xe = two || end ? edge - 24 : edge, shaft = two ? xe - 112 : xe, mid, roof = two ? y2 - h - g.rr(40, 80) : low - h - g.rr(165, 230);       // y2: floor of the upper gallery; shaft: where it begins
    x = !end ? g.rr(360, 420) : two ? g.rr(370, 440) : g.rr(400, 500); mid = g.rr(x + 220, xe - 290); y = g.rr(130, 190);
    g.enter(x - 160, low, Math.min(y, (x - 160) * 0.9)); post(x - 88, 28, g.rr(50, 90), low, 0.3);
    if (!two) post(g.rr(x + 60, mid - 60), 30, g.rr(40, 80), roof, 0, true);
    walk(x + 10, mid - 56); g.block(mid - 40, low - 36, mid + 40, low + 4); g.way(mid, low - 60, 0); walk(mid + 56, xe - 130);
    if (!two) {                                     // an alcove over the step
      g.block(x, roof, mid - 62, low - h, 'ceil'); g.block(mid - 62, roof, mid + 62, low - h - 118, 'ceil'); g.block(mid + 62, roof, xe, low - h, 'ceil'); if (end) g.block(xe, roof, W, low + 10, 'ceil');
      g.way(mid, low - h - 78, n < 2 && g.chance(0.5) ? -3 : 0, 'nook'); g.way(xe - 50, null, -1);
    } else {
      var m2 = g.rr(x + 150, shaft - 330); g.way(xe - 50, null, 0); g.block(xe, y2 - h, xe + 24, low + 10, 'ceil');
      g.block(x - 40, y2, shaft, y2 + T, 'ceil'); g.block(x + 50, roof, xe + 24, y2 - h, 'ceil'); g.way(shaft - 50, y2 - 24, 0.3); walk(m2 + 58, shaft - 125, y2); post(m2, 40, 26, y2, -0.6);
      post(g.rr(x + 100, x + 260), 30, g.rr(40, 80), roof, 0.2, true); post(g.rr(xe - 180, xe - 40), 40, g.rr(16, 60), roof, 0, true);
    }
  } else if (v === 'island') {                      // on the islands between the pits; a bridge leads back over them, and has its own guard
    var x0 = end ? g.rr(190, 240) : g.rr(180, 205), gap = g.lerp(105, end ? 150 : 125), more = big && (n > 2 || g.chance(0.5)), over = n > 2 && end && g.chance(0.6), rest = !more || !over, isl = rest ? (end ? g.rr(320, 350) : g.rr(300, 320)) : g.rr(240, 270), a = x0 + gap, b = a + isl, flip = g.chance(0.5), y0 = low - g.rr(100, 160), far = low - g.lerp(0, 120), wp = g.rr(70, 90), yp = low - g.rr(0, 90), x1 = b + gap + (more ? wp + gap : 0);
    g.ground([[0, y0], [x0, y0], [a, low], [b, low], [x1, far], [1200, far]]); g.pit(x0, a); g.pit(b, x1); g.ball(g.rr(60, x0 - 70));
    if (rest) walk(flip ? a + 122 : a + 8, flip ? b - 8 : b - 122); else walk(a + 8, b - 8);
    k = g.rr(26, 50); i = (a + b) / 2 + (rest ? (flip ? 57 : -57) : 0); if (rest && flip) post(a + 54, 28, k, low, 0); ledge(i, i - g.rr(45, 65), i + g.rr(45, 65), low - g.rr(140, 180), 0); if (rest && !flip) post(b - 54, 28, k, low, 0);
    if (more) { x = b + gap + wp / 2; g.block(x - wp / 2, yp, x + wp / 2, DEEP); g.way(x, yp - 24, 0.2); }
    if (over) {
      var xl = g.rr(300, 400), xr = g.rr(800, 880); y = g.rr(210, 270); g.way(g.rr(x1 + 60, 1140), null, 0.5); ledge(1150, 1090, W, far - g.rr(170, 220), 0.2);
      g.block(xl, y, xr, y + 24); post(xr - 40, 26, g.rr(24, 44), y, 0); walk(xl + 105, xr - 105, y); post(xl + 40, 26, g.rr(24, 44), y, -2);
    } else { ledge(edge - 40, edge - 95, edge, far - g.rr(170, 220), 0.4); g.way(g.rr(Math.min(x1 + 70, edge - 60), edge - 50), null, -1); }
    g.twist('gust', function () { return !more && g.gust(b + 10, Math.min(low, far) - 150, x1 - 10, Math.min(low, far) - 10); });
  } else {                                          // up a hillside with a guard on each step and a hollow under the next one
    var K = n < 4 ? g.int(2, 3) : 3, D = 100, r = K < 3 ? g.rr(135, 165) : g.rr(130, 142), X0 = end ? g.rr(330, 370) : g.rr(270, 300), step = K < 3 ? g.rr(330, 390) : end ? g.rr(270, 285) : g.rr(262, 270), pts = []; low = g.rr(680, 705);
    for (k = 0; k < K; k++) { x = X0 + step * k + D; pts.push([x, low - r * k], [x + 2, low - r * (k + 1)]); }
    g.enter(190, low, g.rr(90, 150), pts);
    for (k = 0; k < K; k++) {
      x = X0 + step * k; y = low - r * k; g.block(x, y - r, x + D + 10, y - r + 26); g.way(x + 58, y - 24, k ? 0 : 0.3, 'nook');
      if (k < K - 1) { post(x + 38, 24, g.rr(36, 60), y - r, 0.1, g.chance(0.5)); walk(x + 92, x + step - 10, y - r); }
    }
    y = low - r * K; x += D; if (edge - x > 330) { walk(x + 40, edge - 130, y); post(x - 62, 24, g.rr(36, 60), y, 0.2, true); } post(edge - 50, 32, g.rr(20, 70), y, -2);
    g.twist('ice', function () { g.ice(X0 + D + 2, X0 + step + D); });
  }
} });

/* turning blades: wait for the right moment, or find a way around. The stars are where one has to stop: between two blades, on a ledge in the shaft ... */
DP.kind({ id: 'blades', min: 15, build: function (g) {
  var v = g.variant(['tunnel', ['shaft', 20], ['towers', 18], ['clock', 24], ['wheel', 28]]), n = g.n, open = !g.last, om = (g.chance(0.5) ? 1 : -1) * g.lerp(1.1, 1.9), k = 0, i, x, y;
  function turn(cx, cy, r) { g.rotor(cx, cy, r, k++ % 2 ? -om : om, true); }
  function shelf(x0, x1, top) { g.block(x0, top, x1, top + 18, 'slab'); }
  function perch(cx, cy) { return function () { g.slab(cx, cy + 31, 66, 0, 7); }; }
  if (v === 'tunnel') {                             // a row of blades under a long block
    var low = g.rr(650, 700), m = n > 1 && g.level > 15 || g.d > 0.6 ? 3 : 2, p = g.rr(216, 230), x1 = g.rr(300, 320), x2 = x1 + p * m, hi = low - 200, roof = hi - g.rr(130, 200), lift = g.chance(0.5) ? -52 : 0;
    var over = n > 3 && g.first && !open && g.chance(0.5), tl = roof + g.rr(-60, 30), tr = roof + g.rr(-60, 30), a, b, deep;
    for (i = 0; i < m; i++) turn(x1 + p * (i + 0.5), low - 68 + (i % 2 ? -52 - lift : lift), 58);
    if (n < 2 || g.level < 16) { g.block(x1, roof, x2, hi, 'ceil'); for (i = 1; i < m; i++) g.way(x1 + p * i, low - 24, g.level > 15 ? 0 : 1, 'blades'); g.way(x2 + g.rr(80, 130), low - 24, g.level > 15 ? 0.6 : 0); }
    else if (over) {                                // the ball starts on a ledge at the height of the roof, the last star is under it
      a = x1 + (x2 - x1) * g.rr(0.28, 0.42); b = a + g.rr(130, 190); deep = Math.min(hi - 26, Math.max(tl, tr) + g.rr(70, 110));
      g.block(x1, tl, a, hi, 'ceil'); g.block(a, deep, b, hi, 'ceil'); g.block(b, tr, x2, hi, 'ceil');
      y = g.rr(tl - 40, tl + 60); g.ground([[0, low], [1200, low]]); shelf(-10, 180, y); g.ball(g.rr(45, 90), y - 15); g.sill(195, low, 34);
      g.way((a + b) / 2, deep - 24, 0); g.way(x2 - g.rr(40, 90), tr - 24, 0.5); g.way(g.rr(x2 + 70, 1150), low - 24, 1.5); for (i = m - 1; i; i--) g.way(x1 + p * i, low - 24, i === 1 ? 0 : 1, 'blades'); g.way(g.rr(60, 120), low - 24, 0);
    } else {                                        // a hole in the roof between two blades: up through it, over the roof and down behind the block, or the other way round
      i = g.int(1, 2); a = x1 + p * i - g.rr(58, 75); b = 2 * (x1 + p * i) - a; g.block(x1, tl, a, hi, 'ceil'); g.block(b, tr, x2, hi, 'ceil');
      g.way((x1 + a) / 2, tl - 24, 0.4); g.way(x1 + p * i, low - 24, 0, 'blades'); g.way((b + x2) / 2, tr - 24, 0.4); y = low - g.rr(150, 260); g.way(x2 + 125, y - 24, 1, 'stand', function () { g.block(x2 + 95, y, x2 + 155, low + 5); }); g.way(x2 + 48, low - 24, 1);
      if (n > 4 || g.chance(0.4)) turn((a + b) / 2, Math.min(tl, tr) - 105, 44);
    }
    if (!over) { g.ground(g.entry(low, x1 - 40).concat([[1200, low]])); g.ball(g.from); g.wall(x1 - 24, x1 - 6, low - g.lerp(38, 56)); }
  } else if (v === 'shaft') {                       // down a shaft from ledge to ledge; behind it up again, past a big blade
    var top = g.rr(140, 180), foot = top + 545, c = g.rr(210, 280), sw = g.rr(235, 260), d = c + sw, e = d + g.rr(56, 90), s = g.int(0, 1), side, cap = top - g.rr(-20, 60);
    g.ground([[0, top], [c, top], [c + 4, foot], [1200, foot]]); g.ball(g.rr(50, c - 90)); g.block(d, cap, e, foot - 105);
    for (i = 0; i < 3; i++) {
      side = (i + s) % 2; if (i < 2) { shelf(side ? c : d - 84, side ? c + 84 : d, top + 155 + 170 * i); g.way(side ? c + 38 : d - 38, top + 131 + 170 * i, i ^ s ? 0 : 0.7); }
      if (i < 2 || g.d > 0.6) turn(side ? d - 72 : c + 72, top + 85 + 170 * i, 46);
    }
    g.way(s ? c + 60 : d - 60, foot - 24, 2);
    if (n > 1) {
      x = e + g.rr(300, 340); y = foot - g.rr(200, 330); turn((e + x) / 2, foot - 270, 74); var y2 = foot - g.rr(330, 400), yt = y;
      g.way((e + x) / 2, foot - 24, 1.2); g.way(e + 42, y2 - 24, 0.4, 'stand', function () { shelf(e, e + 80, y2); }); g.block(x, yt, x + 90, foot + 5); g.way(x + 45, yt - 24, 0);
    } else g.way(e + g.rr(120, 200), foot - 24, 0.4);
  } else if (v === 'towers') {                      // from tower to tower, a blade in the mouth of every gap
    var fl = g.rr(690, 720), gap = 216, wide = 100, t0 = g.rr(230, 370), gaps = n < 3 ? 2 : 3, q = g.rr(150, 170), right = q + gaps * gap + (gaps - 1) * wide, tops = [t0 + g.rr(20, 130), t0 + g.rr(-130, -30)];
    if (g.chance(0.5)) tops.reverse();
    tops[gaps - 1] = t0 + g.rr(-70, 90); g.ground([[0, t0], [q, t0], [q + 4, fl], [right - 4, fl], [right, tops[gaps - 1]], [1200, tops[gaps - 1]]]); g.cliff(right, tops[gaps - 1]); g.ball(g.rr(45, 80));
    for (i = 0; i < gaps; i++) {
      x = q + i * (gap + wide); turn(x + gap / 2, Math.max(i ? tops[i - 1] : t0, tops[i]) + g.rr(20, 50), 48); g.way(x + gap / 2, fl - 24, i === (n < 3 ? 0 : 1) ? 0 : n < 3 ? 1.5 : 0.5);
      if (i < gaps - 1) g.block(x + gap, tops[i], x + gap + wide, fl + 5);
      g.way(x + gap + (i < gaps - 1 ? wide / 2 : 110), tops[i] - 24, i < gaps - 1 ? 0.4 : 1);
    }
  } else {
    var fy = g.rr(705, 730), h0, start = function (h) { g.ground([[0, fy], [1200, fy]]); if (!g.first) g.ball(60); else { shelf(-10, 170, h); g.ball(g.rr(45, 80), h - 15); } };
    if (v === 'clock') {                            // clockwork: pairs of blades one above the other, small perches between them
      var cols = n > 3 ? 4 : n > 1 ? 3 : 2, px = g.rr(222, 262), py = g.rr(232, 246), u = g.int(0, 1), yy = fy - 145 - 1.5 * py; start(yy + py * 0.5 + g.rr(-60, 100)); g.twist('spikes', function () { var sx = 330 + px * (cols - 1) / 2; g.spike(sx - 60, sx + 60); });
      for (i = 0; i < cols; i++) {
        var lowCol = (i + u) % 2; x = 330 + i * px; y = yy + lowCol * py / 2; turn(x, y, 50); turn(x, y + py, 50);
        g.way(x, y + py / 2, i % 2 ? 0 : 0.5, 'blades', perch(x, y + py / 2)); if (lowCol) g.way(x, y - py / 2 - 6, n > 2 ? 1 : 0.3, 'stand', perch(x, y - py / 2 - 6)); else g.way(x, fy - 24, 1.5);
      }
    } else {                                        // the big wheel: a ring of small blades around a big one, perches between them
      var by = g.rr(355, 385), bx = g.rr(585, 620), r5 = 6, sh = g.rr(-0.1, 0.1); start(by + g.rr(-60, 60)); turn(bx, by, 95); g.twist('spikes', function () { g.spike(bx - 130, bx + 130); });
      for (i = 0; i < r5; i++) {                    // clockwise from the lower left to the lower right
        var t = Math.PI * 5 / 6 + sh + i / r5 * 2 * Math.PI, t2 = t + Math.PI / r5; x = bx + 320 * Math.cos(t); y = by + 215 * Math.sin(t);
        g.way(x, y, i === 2 || i === 3 ? 0 : 0.4, 'blades', perch(x, y)); turn(bx + 320 * Math.cos(t2), by + 215 * Math.sin(t2), 42);
      }
    }
  }
} });

/* wind: against the ball, behind it, from above. A low wall or a hut is where one can rest */
DP.kind({ id: 'wind', min: 17, build: function (g) {
  var v = g.variant(['head', ['tail', 22], ['house', 20], ['down', 26]]), n = g.n, open = !g.last, low = g.rr(680, 720), i, x, y;
  function shelf(x0, x1, top) { g.block(x0, top, x1, top + 18, 'slab'); }
  if (v === 'head') {                               // terraces, a headwind over each of them, a star behind the low wall at its edge
    var k = n === 2 ? 4 : Math.max(3, Math.min(4, n + g.int(0, 1))), x0 = g.rr(300, 330), w = (1200 - x0) / Math.max(k, 3.4), st = g.rr(110, 132) + (4 - k) * 14, hut = n > 2 ? g.int(0, k - 2) : -1, pts = g.entry(low, x0 - 60), blow = -g.lerp(6.5, 9);
    for (i = 0; i < k; i++) {
      x = x0 + i * w; y = low - (i + 1) * st; pts.push([x, y + st], [x + 2, y]); g.sill(x + 11, y, 34); g.way(x + 50, y - 24, i === k - 1 ? 0 : 0.5);
      if (i === hut) { shelf(x + w - 120, x + w + 4, y - 86); g.way(x + w - 32, y - 24, 0, 'nook'); }        // a hut: no wind inside
      g.wind(x, y - 150, i === hut ? x + w - 122 : x + w, y, blow, 0);
    }
    pts.push([1200, low - k * st]); g.ground(pts); g.ball(g.from);
    if (n > 3 && !open) { y = low - k * st - g.rr(20, 70); g.way(g.rr(330, 420), y - 24, 1, 'stand', function () { shelf(300, 450, y); }); }        // blown back at the top
  } else if (v === 'tail') {                        // a tailwind along the runway, a wide jump through the star, islands
    var e = g.rr(400, 470), far = e + g.lerp(310, 390), y0 = g.rr(470, 560), y1 = y0 - g.lerp(10, 130), ax = e + (far - e) * g.rr(0.28, 0.36), post = y1 - g.rr(120, 200), sy = post - g.rr(90, 130); x = e + (far - e) * g.rr(0.6, 0.68); y = y0 + g.rr(80, 150);
    g.ground([[0, y0], [e, y0], [far, y1], [1200, y1]]); g.pit(e, far); g.wind(170, y0 - 100, e - 50, y0, g.lerp(9, 12), 0); g.ball(80);
    if (n > 1) g.star(ax, y0 - g.rr(90, 140), 'jump', { from: [e - 20, y0 - 6] });
    g.way(x, y - 24, 0.4, 'stand', function () { g.block(x - 45, y, x + 45, DEEP); }); g.way(g.rr(far + 60, far + 90), y1 - 24, 0.3); g.way(far + 215, post - 24, 0.2, 'stand', function () { g.block(far + 180, post, far + 250, y1 + 5); });
    g.way(far + 20, sy - 24, 1, 'stand', function () { shelf(far - 50, far + 90, sy); });
  } else if (v === 'house') {                       // a draughty house: on every floor the wind blows back to where the ball came from
    var fl = n > 2 ? 3 : 2, h = g.rr(160, 172), hx = g.rr(320, 360), hw = n > 3 ? g.rr(640, 720) : g.rr(520, 640), hr = hx + hw, gapW = 120, t = 16, blow2 = g.lerp(4, 6), right, by, a, b;
    g.ground([[0, low], [1200, low]]); g.ball(g.rr(60, 120)); if (g.first) { g.ground(g.entry(low, hx - 50).concat([[1200, low]])); g.ball(g.from); }
    g.block(hx, low - fl * h - 34, hx + t, low - 105); g.block(hr - t, low - fl * h - 34, hr, low + 5);
    for (i = 0; i < fl; i++) {
      right = i % 2 === 0; by = low - i * h; a = right ? hx + t : hx + t + gapW; b = right ? hr - t - gapW : hr - t;           // this floor's ceiling spans a..b, the opening is at the far end
      shelf(a, b, by - h); x = right ? a + (b - a) * g.rr(0.42, 0.55) : b - (b - a) * g.rr(0.42, 0.55); g.sill(x, by, 36); g.way(x + (right ? 36 : -36), by - 24, 0.2 * i);
      if (n > 3) { y = right ? b - 20 : a + 20; g.way(right ? hr - t - 34 : hx + t + 34, by - 24, 0.8); }
      g.wind(a, by - h + 18, b, by, right ? -blow2 : blow2, 0);
    }
    by = low - fl * h; g.way(fl % 2 ? hx + g.rr(60, 200) : hr - g.rr(60, 200), by - 24, 0.4); if (n > 4) g.way(Math.min(1140, hr + 80), low - 24, 0.8);
  } else {                                          // pillars in a ravine, a downwind in every gap
    var m = Math.max(1, Math.min(3, n - 1 + g.int(0, 1))), edge = g.rr(150, 175), gw = g.rr(130, 144) + (3 - m) * 30, pw = g.rr(80, 94), sky = g.rr(60, 120), top = g.rr(360, 480), end = edge + (m + 1) * gw + m * pw, tops = [top], roof = n > 3 ? g.int(1, m) : -1, down = g.lerp(5, 10);
    for (i = 1; i <= m; i++) tops.push(Math.max(sky + 220, Math.min(600, tops[i - 1] + (g.chance(0.5) ? -1 : 1) * g.rr(60, 150)))); tops.push(top - g.rr(-60, 100));
    g.ground([[0, top], [edge, top], [end, tops[m + 1]], [1200, tops[m + 1]]]); g.pit(edge, end); g.ball(g.rr(50, 90));
    for (i = 0; i <= m; i++) {
      x = edge + i * (gw + pw); y = Math.max(sky + 110, Math.min(tops[i], tops[i + 1]) - g.rr(110, 160)); if (i !== roof) y = 0;
      if (y) { shelf(x + gw / 2 - 36, x + gw / 2 + 36, y); g.way(x + gw / 2, y - 24, 0); }          // a board in the middle of the wind
      g.wind(x + 14, sky, x + gw - 14, y || Math.max(tops[i], tops[i + 1]) + 90, 0, down);
      if (i < m) { g.block(x + gw, tops[i + 1], x + gw + pw, DEEP); g.way(x + gw + pw / 2, tops[i + 1] - 24, 0.3); } else g.way(end + g.rr(70, 110), tops[i + 1] - 24, 0.2);
    }
  }
} });

/* dominoes, each one bigger than the one before it: the last one pushes the ball off the ledge. Or a small row on every step, in front of the star */
DP.kind({ id: 'domino', min: 9, build: function (g) {
  var v = g.variant(['slope', ['drop', 14], ['steps', 18]].concat(g.first ? [['cellar', 22]] : [])), n = g.n, open = !g.last, i, x, y, row = [];
  function shelf(x0, x1, top) { g.block(x0, top, x1, top + 18, 'slab'); }
  function big(x0, top, m) {                        // the big row from x0 on, standing on y = top, the ball behind it. -> right edge of the last one
    var grow = g.rr(1.27, 1.32) - (m - 5) * 0.015, h = 48, w; x = x0; g.ground([[0, top], [W, top]]);
    for (i = 0; i < m; i++, h *= grow) { w = Math.max(10, h * 0.16); row.push({ kind: 'domino', cx: x + w / 2, cy: top - h / 2 - 0.5, hw: w / 2, hh: h / 2, density: 0.15 }); x += w + h * 0.55; }
    w = row[m - 1]; g.dyn = g.dyn.concat(row); g.feature('dominoes', row[0].cx, w.cx + w.hw); g.ball(w.cx + w.hw + 15.5, top - 15); return w.cx + w.hw;
  }
  if (v === 'steps') {                              // a staircase, down or up, on every step a row of dominoes in front of the star; at the bottom the last star is on a post
    var k = Math.max(3, Math.min(4, n)), down = g.chance(0.5), top = down ? g.rr(180, 250) : g.rr(690, 720), st = down ? (g.rr(690, 720) - top) / k : -g.rr(120, 135), x0 = g.rr(130, 160), w = (1100 - x0) / k, pts = [[0, top], [x0, top]], num, hp, ys;
    for (i = 0; i < k; i++) { x = x0 + i * w; y = top + (i + 1) * st; pts.push([x + 3, y], [x + w, y]); }
    pts[pts.length - 1] = [1200, y]; g.ground(pts); g.ball(g.rr(45, 75));
    for (i = 0; i < k; i++) {
      x = x0 + i * w; y = top + (i + 1) * st; num = g.int(3, Math.floor((w - 130) / 36) + 1); g.dominoes(x + w - 84 - (num - 1) * 36, num); if (down && i < k - 1) g.sill(x + w - 9, y, 44);
      if (down && i === k - 1) { hp = y - g.rr(80, 140); g.block(x + w - 66, hp, x + w + 14, y + 5); g.way(x + w - 26, hp - 24, 0); } else g.way(x + w - 44, y - 24, i === k - 1 ? 0 : 0.4);
    }
    if (n > 3 || g.chance(0.4)) {                   // a shelf level with the top
      ys = down ? top + g.rr(20, 60) : y - g.rr(50, 90); x = x0 + w * (down ? 1.5 : k - 1.6); g.way(x, ys - 24, n > 3 ? 0.5 : 0, 'stand', function () { shelf(x - 60, x + 60, ys); }); g.ways.splice(down ? 0 : k - 1, 0, g.ways.pop());
    }
  } else {
    var y2, m = v === 'cellar' ? g.int(6, 7) : g.int(5, n > 2 ? 6 : 7), left = g.rr(30, 80), up = g.rr(330, 400), low = g.rr(660, 710), xe = big(left, up, m) + 25, early = g.level < 16, h2, x2;
    if (v === 'slope') {                            // down a slope and over a pit
      var foot = xe + g.rr(170, 210), p = foot + g.rr(36, 60), q = p + g.lerp(80, 140);
      g.ground([[0, up], [xe, up], [xe + 4, up + 60], [foot, low, 's'], [1200, low]]); if (g.d > 0.4) g.pit(p, q); else q = p;
      if (early) { g.way(p > q - 1 ? xe + 200 : q + 60, low - 24, 1); g.way(g.rr(1080, 1140), low - 24, 0); }
      else {
        y = up + g.rr(-20, 50); g.way(xe + 190, y - 24, 0.4, 'stand', function () { shelf(xe + 145, xe + 235, y); });
        g.way(q + 55, low - 24, 0.5); x = Math.min(q + g.rr(170, 230), 1100); h2 = low - g.rr(130, 200); g.block(x, h2, x + 80, low + 5); g.way(x + 40, h2 - 24, 0);
        x2 = x - g.rr(130, 190); y2 = h2 - g.rr(150, 200); g.way(x2, y2 - 24, 0.4, 'stand', function () { shelf(x2 - 55, x2 + 55, y2); }); if (!open) g.way(Math.min(x + 125, 1165), low - 24, 0.9);
      }
    } else if (v === 'drop') {                      // spikes at the foot of the cliff, a pillar among them
      var s1 = xe + g.lerp(150, 260), pil = n > 1 || g.chance(0.5); g.ground([[0, up], [xe, up], [xe + 6, low], [1200, low]]);
      if (early || !pil) { g.spike(xe + 14, early ? xe + g.lerp(120, 260) : s1); } else { x = (xe + s1) / 2 + 20; h2 = low - g.rr(90, 160); g.spike(xe + 14, x - 42); g.spike(x + 42, s1 + 40); g.block(x - 36, h2, x + 36, low + 5); g.way(x, h2 - 24, 0); }
      if (early) { g.way(xe + 330, low - 24, 1); g.way(g.rr(1040, 1140), low - 24, 0); }
      else {
        g.way(s1 + 130, low - 24, 0.7); x2 = Math.min(s1 + g.rr(230, 270), 1010); y = low - g.rr(120, 190); g.block(x2, y, x2 + 150, low + 5); g.way(x2 + 40, y - 24, pil ? 0.4 : 0);
        y2 = y - g.rr(110, 170); if (n > 2 || g.chance(0.5)) { g.block(x2 + 85, y2, x2 + 150, y + 5); g.way(x2 + 118, y2 - 24, 0.2); } if (n > 4) { h2 = up - g.rr(40, 120); g.way(xe + 200, h2 - 24, 0, 'stand', function () { shelf(xe + 145, xe + 255, h2); }); g.ways.unshift(g.ways.pop()); }
      }
    } else {                                        // the ledge is the roof of a cellar: down, back under the dominoes, out again
      g.ground([[0, low], [1200, low]]); g.block(-10, up, xe, up + 28); g.block(-10, up + 20, 16, low + 5); g.block(xe - 26, up + 20, xe, low - g.rr(100, 120));
      g.way(60, low - 24, 0, 'nook'); x = xe - g.rr(180, 230); y = low - g.rr(70, 100); g.way(x + 45, y - 24, 0.5, 'stand', function () { g.block(x, y, x + 90, low + 5); });
      x2 = xe + g.rr(230, 300); h2 = low - g.rr(140, 210); g.block(x2, h2, x2 + 90, low + 5); g.way(x2 + 45, h2 - 24, 0.2); y2 = h2 - g.rr(120, 200); g.way(x2 + 230, y2 - 24, 0.4, 'stand', function () { shelf(x2 + 175, x2 + 285, y2); }); g.way(Math.min(1150, x2 + 270), low - 24, 0.8);
    }
    g.twist('patrol', function () { return g.guard(xe + 300, 1000); }); if (v !== 'slope') g.twist('blade', function () { return g.blade(xe + 100, (up + low) / 2); });
  }
} });

/* crates: a barricade in front of a building, a storehouse, a ship with its cargo. The star is behind the pile */
DP.kind({ id: 'crates', min: 14, build: function (g) {
  var v = g.variant(['barricade', ['store', 18], ['ship', 20]]), n = g.n, low = g.rr(640, 700), i, x, y;
  function pile(x0, cols, rows, top) { var k = g.dyn.length; g.crates(x0, cols, rows, top); g.dyn.slice(k).forEach(function (c) { c.density = 0.2; }); }        // too heavy for the ball alone
  function plank(x0, x1, top) { g.block(x0, top, x1, top + 18); }
  if (v === 'barricade') {                          // a building with a barricaded passage; above it an open room and the roof
    var rows = Math.round(g.lerp(3.6, 5.4)), cols = Math.round(g.lerp(2.5, 4)), h = rows * 28 + 22, x0 = g.rr(440, 500), c1 = x0 + 30 + cols * 28;
    if (g.level < 16) {
      x = g.rr(520, 660); g.enter(x - 90, low, g.lerp(260, 330)); pile(x, cols, rows); y = low - h - g.rr(140, 240); g.block(x - 40, y, 1200, low - h, 'ceil'); g.way(g.rr(x + 60, 1100), y - 24, 1); g.way(g.rr(1000, 1140), low - 24, 0);
      g.twist('patrol', function () { return g.guard(x + cols * 28 + 50, 955); }); g.twist('spikes', function () { if (g.has('patrol')) return false; g.spike(x + cols * 28 + 80, x + cols * 28 + 150); }); return;
    }
    var x1 = c1 + g.rr(200, 250) + (n > 1 ? 40 : 0), f1 = low - h, room = g.rr(112, 130), f2 = f1 - 20 - room, mid = c1 + (x1 - c1 - (n > 1 ? 70 : 0)) / 2;
    g.enter(x0 - 90, low, g.rr(150, 230)); pile(x0 + 20, cols, rows);
    if (n > 2) { g.block(x0 - 20, f1 - 20, mid - 46, f1); g.block(mid + 46, f1 - 20, x1, f1); } else g.block(x0 - 20, f1 - 20, x1, f1);          // the floor of the room, with a hatch from three stars on
    g.block(x0 + g.rr(30, 80), f2 - 20, x1, f2); g.block(x1 - 20, f2 - 10, x1, f1 - 10);          // the roof, the wall at the far end
    if (n > 1) pile(x1 - 70, 2, rows);
    if (!g.last) g.way(x0 + g.rr(110, 170), f2 - 44, 0.8); g.way(x1 - 54, f1 - 44, n < 3 ? 0 : 0.3, 'nook'); g.way(mid, low - 24, 0); if (n < 3 || g.chance(0.6)) pile(x0 + g.rr(0, 40), 2, n < 3 ? 3 : 2, f1 - 20);
    if (n < 3) g.ways.reverse();                    // two stars: first the passage, then the room
    y = low - g.rr(150, 240); x = x1 + g.rr(150, 200); g.way(x1 + 62, low - 24, n < 3 ? 2 : 0.7); g.way(x + 45, y - 24, n < 3 ? 1 : 0.4, 'stand', function () { g.block(x, y, x + 90, low + 5); }); if (g.last) g.way(x1 - g.rr(50, 120), f2 - 44, 0.8);
  } else if (v === 'store') {                       // shelves on both sides of a high aisle, crates in front, stars at the far ends
    var fl = n > 2 ? 3 : 2, fh = g.rr(160, 172), a0 = g.rr(500, 540), a1 = a0 + g.rr(136, 156), l0 = a0 - g.rr(270, 300), r1 = a1 + g.rr(270, 300), side, prio = g.int(0, 1), list = [];
    g.ground([[0, low], [1200, low]]); g.ball(60); if (g.first) { g.ground(g.entry(low, 260).map(function (p) { return [p[0] * 0.6].concat(p.slice(1)); }).concat([[1200, low]])); g.ball(g.from * 0.6 + 8); }
    g.block(l0, low - fl * fh, l0 + 16, low - fh + 18); g.block(r1 - 16, low - fl * fh, r1, low - fh + 18);
    for (i = 1; i <= fl; i++) for (side = 0; side < 2; side++) {
      y = low - i * fh; plank(side ? a1 : l0, side ? r1 : a0, y); if (i === fl) continue;
      pile(side ? a1 + 8 : a0 - 8 - 56, 2, g.int(2, 3), y); list.push([side ? r1 - 52 : l0 + 52, y - 24, (i + side + prio) % 2 ? 0 : 0.3, 'nook']);
    }
    pile(a0 - g.rr(120, 200), 3, 4); pile(a1 + g.rr(60, 120), 3, 4);        // the passages at the bottom
    list = fl > 2 ? [list[0], list[2], null, list[3], list[1]] : [list[0], null, list[1]];          // up on the left, down on the right
    list.forEach(function (p) { if (p) g.way(p[0], p[1], p[2], p[3]); else g.way(g.chance(0.5) ? l0 + g.rr(60, 200) : r1 - g.rr(60, 200), low - fl * fh - 24, 0.5); });
    g.way(r1 + 70, low - 24, 0.6);
  } else {                                          // a ship between two quays: its holds, the crow's nest, the cabin
    var q0 = g.rr(110, 140), s0 = q0 + g.rr(70, 85), w1 = g.rr(172, 188), w2 = g.rr(172, 188), a = s0 + g.rr(40, 55), b = a + w1, c = b + g.rr(80, 96), d = c + w2, e = d + g.rr(160, 175), D = g.rr(500, 540), B = D + g.rr(140, 160), quay = e + g.rr(70, 85), yq = D - g.rr(-20, 90), m = (b + c) / 2, nest = D - g.rr(270, 330), left = g.int(0, 1);
    y = D - g.rr(-20, 80); g.ground([[0, y], [q0, y], [quay, yq], [1200, yq]]); g.pit(q0, quay); g.ball(g.rr(45, 75));
    g.block(s0, D - 34, a, B + 30); g.block(a - 4, B, b + 4, B + 30); g.block(b, D, c, B + 30); g.block(c - 4, B, d + 4, B + 30); g.block(d, D, e, B + 30);
    pile(left ? a + 4 : b - 4 - 84, 3, g.int(3, 4), B); pile(left ? d - 4 - 84 : c + 4, 3, g.int(3, 4), B);
    g.block(m - 7, nest, m + 7, D + 4); g.block(m - 48, nest - 16, m + 48, nest); g.block(d + 14, D - 128, e, D - 110); g.block(e - 16, D - 116, e, D + 4);        // mast, crow's nest, cabin
    g.way(left ? b - 44 : a + 44, B - 24, 0.2); g.way(m, nest - 40, 0); g.way(left ? c + 44 : d - 44, B - 24, 0.4); g.way(e - 48, D - 24, 0.2, 'nook');
    g.twist('gust', function () { return g.gust(m + 60, nest + 10, d - 10, D - 140); });
    if (n > 2) pile(quay + 40, 2, 3, yq); g.way(Math.min(1165, quay + (n > 2 ? 150 : 80)), yq - 24, 0.6);
  }
} });

})();
