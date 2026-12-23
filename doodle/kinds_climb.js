/* Doodle - kinds of maps that go up or down: stairs, towers, sloping floors, below the start.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* up a flight of steps. With more stars there is more to climb: a second flight and a gallery above the first one, a cellar below, rooms in the pyramid, a surprise in every broken step */
DP.kind({ id: 'stairs', fam: 'up', min: 4, build: function (g) {
  var v = g.variant(['up', ['afloat', 6], ['pyramid', 8], ['broken', 12]]), N = g.n, late = g.level > 15, n = 3 + Math.round(2.4 * g.d), rise = g.lerp(44, 84) * g.rr(0.95, 1.06), tread = g.lerp(140, 105), low = g.rr(650, 710), x = g.rr(290, 360), pts = g.entry(low, 270), i, y = low, a, b, c, m, top = low - n * rise, how;
  how = v === 'up' ? (N < 3 ? 'plain' : g.last === false ? 'cellar' : g.pick(['cellar', 'gallery'])) : v === 'broken' ? (N < 2 ? 'plain' : 'broken') : v === 'afloat' ? (N < 2 && !late ? 'row' : 'afloat') : N < 2 && !late ? 'heap' : 'pyramid';
  if (how === 'plain') {
    for (i = 0; i < n; i++) { a = x + i * tread; pts.push([a, y], [a + 2, y - rise]); y -= rise; }
    pts.pop(); pts.pop(); b = x + (n - 1) * tread; g.ground(pts.concat(g.ledge(b, y + rise, y)));
    for (i = 0; i < n; i++) g.feature('wall', x + i * tread, i + 1 < n ? x + (i + 1) * tread : W, { top: low - (i + 1) * rise, y0: low - i * rise });
    if (v === 'broken') { a = x + g.int(1, n - 2) * tread; g.pit(a, a + tread); }
    if (N > 1) for (i = 0; i < n - 1; i++) g.spot(x + (i + 0.5) * tread, low - (i + 1) * rise - 24);
    g.goal();
    g.twist('spikes', function () { if (v === 'broken') return false; var c = x + (g.int(1, n - 1) - 0.5) * tread; g.spike(c - tread * 0.28, c + tread * 0.28); });
    g.twist('blade', function () { return g.blade(b - 30, top - 85); }); g.twist('patrol', function () { return g.guard(g.flat[0], g.flat[1]); });
    g.twist('sill', function () { g.sill(b + 12, top, g.lerp(34, 56)); }); g.twist('crates', function () { g.crates(b + 14, 1, 3); });
  } else if (how === 'gallery') {                   // up to a landing, back over it on a second flight, along a gallery
    rise = g.rr(62, 74); tread = g.rr(104, 122); for (i = 0; i < 3; i++) { pts.push([x + i * tread, y], [x + i * tread + 2, y - rise]); y -= rise; } g.ground(pts.concat([[W, y]]));
    for (i = 0; i < 3; i++) g.feature('wall', x + i * tread, i < 2 ? x + (i + 1) * tread : W, { top: low - (i + 1) * rise, y0: low - i * rise });
    a = g.rr(1066, 1090); b = g.rr(112, 130); top = y - g.rr(98, 112);
    for (i = 0; i < 3; i++) g.block(a - (i + 1) * b, top - i * rise, a - i * b, top - i * rise + (i ? rise + 20 : 20));
    c = a - 3 * b; top -= 3 * rise; var end = c - g.rr(250, 420), hut = g.chance(0.6); g.block(end, top, c, top + 20); g.block(c - 16, top + 20, c, top + 2 * rise - 40 + 20 - rise + 20);
    g.block(end, top - (hut ? 96 : 34), end + 16, top); if (hut) g.block(end, top - 112, end + 130, top - 96);
    g.spot(x + 0.5 * tread, low - rise - 24); g.spot(x + 2 * tread + 60, y - 24); g.spot((a + W) / 2 + 8, y - 24); g.spot(a - 1.5 * b, top + 2 * rise - 24); g.star(end + 54, top - 24, hut ? 'nook' : 'stand');
    g.twist('blade', function () { return g.blade(end + 90, (top + low) / 2, 80); }); g.twist('patrol', function () { return g.guard(x + 2 * tread + 130, a - 40, y); }); g.twist('crates', function () { g.crates(c - 60, 1, 2, top); });
  } else if (how === 'cellar') {                    // stairs, a stage, more stairs; the way into the cellar below is on the far side
    m = g.int(2, 4); rise = g.rr(170, 240) / m; tread = g.rr(260, 330) / m; x = g.rr(285, 330); g.ground(pts.concat([[W, low]])); for (i = 0; i < m; i++) g.wall(x + i * tread, x + (i + 1) * tread, low - (i + 1) * rise);
    a = x + m * tread; y = low - m * rise; g.spot(x + tread / 2, low - rise - 24); b = a + g.rr(105, 150); n = g.int(2, 3); rise = g.rr(54, 78); tread = g.rr(90, 112); c = b + n * tread; g.block(a, y, c, y + 24); for (i = 0; i < n; i++) g.block(b + i * tread, y - (i + 1) * rise, b + (i + 1) * tread, y);
    i = a + (c - a) * g.rr(0.5, 0.62); if (N > 3) g.wall(i - 25, i + 25, low - g.rr(44, 64)); top = y - n * rise;
    g.spot(a + 45, y - 24); g.star(c - tread / 2, top - 24); if (N > 3) g.spot(i, g.boxes[g.boxes.length - 1].cy - g.boxes[g.boxes.length - 1].hh - 24); g.star(a + 42, low - 24, 'nook');
    g.twist('blade', function () { return g.blade(b - 20, y - 150, 60); }); g.twist('crates', function () { g.crates(c + 12, 1, 3); }); g.twist('hole', function () { if (c > 1010) return false; g.pit(c + 20, c + 130); }); g.twist('sill', function () { g.sill(c - 9, low, 44); });
  } else if (how === 'row') {                       // planks in the air instead of steps
    var len = g.lerp(130, 92), dx = Math.min(200, 760 / n), s; x = 270;
    g.ground(pts.concat([[x, low], [W, low]])); g.pit(x, W);
    for (i = 1; i <= n; i++) s = g.slab(x + 30 + (i - 0.4) * dx, low - i * rise + g.rr(-10, 10), i === n ? 170 : len, 0);
    g.star(s.cx + g.rr(-10, 50), s.cy - 33);
    g.twist('blade', function () { return g.blade(s.cx - 150, top - 50); });
  } else if (how === 'afloat') {                    // the planks lead up in a row or turn back above themselves; some of them are special
    m = Math.min(N + 2, 7); var row = m < 6 && (g.last === false || g.chance(0.4)), early = !row && m < 7 && g.chance(0.5), start = early ? 420 : 270, way = row ? [0, 1, 2, 3, 4] : early ? [0, 1, 2, 1, 0, -1] : [0, 1, 2, 3, 2, 1, 0], step = row ? 790 / m : 240, l0 = g.lerp(130, 96), made = {};
    if (g.last === false && !row) { m = Math.min(m, 5); row = true; way = [0, 1, 2, 3, 4]; step = 790 / m; start = 270; }
    rise = Math.min(g.rr(62, 80), (low - 170) / m); g.ground(pts.concat([[start, low], [W, low]])); g.pit(start, W);
    for (i = 0; i < m; i++) {
      a = start + (row ? step * 0.6 : 120) + way[i] * step + g.rr(-12, 12); y = low - 20 - (i + 1) * rise + g.rr(-6, 6); c = i === m - 1; b = c || !row && way[i] === Math.max.apply(null, way);         // b: free above it
      how = i && (b || row && i % 2) ? g.pick(['hut', 'pad', 'glide', 'plain'].filter(function (q) { return !made[q] && !(c && q === 'pad'); })) : 'plain'; if (how !== 'plain') made[how] = true;
      var put = function (yy, why, o, xx) { g[c ? 'star' : 'spot'](xx || a, yy, why, o); }, side = row || way[i] > way[Math.max(0, i - 1)] ? 1 : -1;
      if (how === 'hut') { g.block(a - 66, y, a + 66, y + 16); g.block(side > 0 ? a + 50 : a - 66, y - 96, side > 0 ? a + 66 : a - 50, y); g.block(a - 66, y - 112, a + 66, y - 96); put(y - 24, 'nook', { like: 1.5 }, a + side * 14); }
      else if (how === 'pad') { g.pad(a, y, 110); put(y - g.rr(115, 145), 'bounce', { like: 1.5 }); }
      else if (how === 'glide') { g.mover(a, y, 48, 40, 0, g.lerp(0.7, 1.1), g.rr(0, 6)); put(y - 36, 'glide', { like: 1.3 }); }
      else { g.slab(a, y, c ? 150 : l0, 0); put(y - 33); }
    }
    g.twist('blade', function () { var s1 = g.stars[0]; return g.blade(s1.x + (s1.x < 700 ? 150 : -150), s1.y - 110, 60); });
  } else if (how === 'heap') {                      // up one side and down the other
    n = Math.min(4, n); tread = 74; a = g.rr(400, 470); b = a + (2 * n - 1) * tread; top = low - n * rise; g.ground(pts.concat([[W, low]]));
    for (i = 0; i < n; i++) g.block(a + i * tread, low - (i + 1) * rise, b - i * tread, low - i * rise + (i ? 0 : 10));
    g.feature('wall', a, b, { top: top });
    g.star(g.rr(Math.min(1120, b + 90), 1150)); g.twist('spikes', function () { if (b > 1000) return false; g.spike(b + 6, b + g.lerp(40, 70)); });
  } else if (how === 'pyramid') {                   // with a treasure room at its foot and one half way up
    n = g.int(4, 5); rise = g.rr(76, 86); tread = n > 4 ? g.rr(62, 68) : g.rr(68, 84); c = g.rr(90, 124) + 2 * (n - 1) * tread; a = Math.min(g.rr(390, 480), 1070 - c); b = a + c; top = low - n * rise; g.ground(pts.concat([[W, low]])); g.feature('wall', a, b, { top: top });
    var both = N > 2, r0 = N !== 2 || g.chance(0.5), r1 = both || !r0, e1 = a + 2 * tread + g.rr(110, 150), e0 = Math.max(e1 + 20, b - g.rr(200, 270));       // rooms: r0 in the lowest layer, open to the right up to e0; r1 in the second, open to the left up to e1
    for (i = 0; i < n; i++) g.block(i === 1 && r1 ? e1 : a + i * tread, low - (i + 1) * rise, i === 0 && r0 ? e0 : b - i * tread, low - i * rise + (i ? 0 : 10));
    if (r0) g.sill(b - 9, low, 40); if (r1) g.sill(a + tread + 9, low - rise, 40); g.spot(a + tread / 2, low - rise - 24); if (r1) g[N < 2 ? 'star' : 'spot'](e1 - 40, low - rise - 24, 'nook', { like: 1.5 }); if (N > 1) g.star((a + b) / 2, top - 24); g.spot(b - 1.5 * tread, low - 2 * rise - 24); if (r0) g.star(e0 + 40, low - 24, 'nook');
    if (N > 3) g.spot(Math.min(1150, b + 90)); g.places.forEach(function (s, k) { if (r0 && s.why === 'nook' && s.x === e0 + 40) s.rank = 9; });
    g.twist('blade', function () { return g.blade(a + tread, top - 10, 60); }); g.twist('patrol', function () { return g.guard(b + 4, W - 10); }); g.twist('crates', function () { g.crates(a - 36, 1, 3); });
  } else {                                          // some steps are broken: a deep shaft, a trampoline, an updraft; a spring on another one
    c = N < 3 ? 5 : 6; tread = (W - x) / (c + 0.6); rise = g.rr(44, 62); var down = N > 2 && g.chance(0.5) ? g.int(3, 4) : 9, odd = g.pick([1, 1, 2]), kinds = [], hs = [low], jobs = ['shaft', 'bounce', 'jet', 'spring'], add = [];
    for (i = 0; i < c; i++) { y += i >= down ? rise : -rise; hs.push(y); kinds.push(i >= odd && (i - odd) % 2 === 0 && i < c - 1 ? jobs.splice(g.int(0, jobs.length - 1), 1)[0] : 'step'); }
    for (i = 0; i < c; i++) {
      a = x + i * tread; b = i === c - 1 ? W : a + tread; y = hs[i + 1]; how = kinds[i]; if (how === 'shaft') y = Math.min(740, Math.max(hs[i], hs[Math.min(c, i + 2)]) + g.rr(110, 150));
      pts.push([a, i && kinds[i - 1] === 'shaft' ? pts[pts.length - 1][1] : i ? hs[i] : low], [a + 2, y]); if (i < c - 1) pts.push([b, y]); add.push([a, b, y, how]);
    }
    g.ground(pts.concat([[W, y]]).filter(function (p, k, l) { return !k || p[0] !== l[k - 1][0]; }));
    add.forEach(function (q, k) {
      var m0 = (q[0] + q[1]) / 2; if (q[3] === 'bounce' || q[3] === 'jet') g.pit(q[0], q[1], q[3]); else if (k && q[3] !== 'shaft') g.feature('wall', q[0], q[1], { top: q[2], y0: hs[k] });
      if (k === c - 1) g.star(g.rr(q[0] + 70, W - 60)); else if (q[3] === 'spring') { g.spring(m0, q[2]); g.spot(m0, q[2] - g.rr(205, 245), 'spring', { like: 1.5 }); } else if (q[3] === 'step') g.spot(m0, q[2] - 24, 'stand', { like: k ? 0.8 : 0.4 });
      else if (q[3] === 'shaft') g.spot(m0, q[2] - 24, 'stand', { like: 1.5 }); else { y = Math.max(g.gy(q[0]), g.gy(q[1])); g.spot(m0, y - (q[3] === 'jet' ? 85 : g.rr(70, 110)), q[3] === 'jet' ? 'updraft' : 'bounce', { like: 1.5 }); }
    });
    g.twist('crates', function () { g.crates(x + (c - 1) * tread + 12, 1, 2); }); g.twist('blade', function () { return g.blade(x + 1.5 * tread, g.rr(200, 300)); });
  }
  g.ball(g.from);
} });

/* the star is far above the ball. With more stars the tower gets rooms, branches, neighbours, a moat; the cliff becomes a gorge */
DP.kind({ id: 'tower', fam: 'up', min: 5, build: function (g) {
  var v = g.variant(['cliff', 'block', ['perch', 7], ['moat', 9], ['twin', 12], ['lip', 14]]), N = g.n, late = g.level > 15, low = g.rr(650, 710), h = g.lerp(140, 430) * g.rr(0.85, 1.08), x = g.rr(580, 860), pts = g.entry(low, 270), w = g.lerp(130, 84), top = low - h, e = x, how = 'plain', i, a, b, c, y, t, k;
  if (v === 'cliff' && N > 2) how = 'gorge'; if (v === 'block' && (late || N > 1)) how = 'house'; if (v === 'perch' && (late || N > 1)) how = 'tree'; if (v === 'moat' && N > 1) how = 'castle'; if (v === 'twin' && N > 2) how = 'street'; if (v === 'lip' && N > 2) how = 'caps';
  function shelf(x0, x1, yy) { g.block(Math.min(x0, x1), yy, Math.max(x0, x1), yy + 18, 'slab'); }
  function battlements(x0, x1, yy) { g.block(x0, yy - 18, x0 + 16, yy); g.block(x1 - 16, yy - 18, x1, yy); }
  if (how === 'plain' && late) { h = Math.max(h, 290); top = low - h; }
  function stone(x0, x1) { var s = g.rr(Math.min(x0, x1 - 20), x1), t0 = g.gy(s) - g.rr(44, 120); g.wall(s - 24, s + 24, t0); g.spot(s, t0 - 24); }          // a block with a star, past the tower
  if (how === 'gorge') {                            // down into it and up the other side
    a = g.rr(230, 300); b = a + g.rr(490, 580); t = low - g.rr(270, 370); top = g.rr(170, 270); low = g.rr(680, 720); g.ground([[0, t - 12], [a, t], [a + 2, low], [b, low], [b + 2, top], [W, top]]); g.from = g.rr(50, 90); g.feature('wall', b, W, { top: top });
    y = t + g.rr(110, 150); w = g.rr(90, 116); shelf(a, a + w, y); c = (a + b) / 2 + g.rr(-10, 10); i = g.rr(20, 32); k = low - g.rr(110, 250); if (N > 3 || g.chance(0.5)) { g.wall(c - i, c + i, k); } else c = 0;
    g.spot(a + w * 0.55, y - 24); g.spot(c ? (a + c) / 2 + 10 : (a + b) / 2, low - 24); if (c) g.spot(c, k - 24);
    y = low - g.rr(140, 190); w = g.rr(90, 116); shelf(b - w, b + 4, y); g.spot(b - w * 0.55, y - 24); if (y - top > 260) { y -= g.rr(140, 165); w = g.rr(84, 110); shelf(b - w, b + 4, y); g.spot(b - w * 0.55, y - 24); }
    g.star(g.rr(b + 60, 1140), top - 24); g.sill(a - 9, t, 24);
    g.twist('blade', function () { return g.blade(c || (a + b) / 2, k - 150, 80); }); g.twist('patrol', function () { return g.guard((c || a + 60) + 40, b - 10, low); }); g.twist('crates', function () { g.crates(b + 12, 1, 3); }); return g.ball(g.from);
  }
  if (how === 'house') {                            // rooms that open to the left and to the right, a roof with battlements
    k = N < 3 ? g.int(2, 3) : g.int(3, 4); var fh = g.rr(118, 130), tw = g.rr(196, 240), side = g.int(0, 1), left = [], right = []; a = g.rr(440, 640); b = a + tw; top = low - k * fh; e = a; g.ground(pts.concat([[W, low]])); g.feature('wall', a, b, { top: top });
    for (i = 0; i < k; i++) {
      y = low - i * fh; t = (i + side) % 2; g.block(a, y - fh, b, y - fh + 16); g.block(t ? a : b - 18, y - fh + 16, t ? a + 18 : b, y + (i ? 0 : 10)); (t ? right : left).push([t ? a + 58 : b - 58, y - 24]);
      g.sill(t ? b - 9 : a + 9, y, i ? 18 : 24);
    }
    battlements(a, b, top); left.forEach(function (p, j) { if (N > 1 || right.length === 0 && j === left.length - 1) g.spot(p[0], p[1], 'nook', { like: 1.4 }); }); if (N > 1) g.star((a + b) / 2, top - 24);
    right.reverse().forEach(function (p, j) { g[N < 2 && !j ? 'star' : 'spot'](p[0], p[1], 'nook', { like: 1.4 }); }); if (N > 2) stone(b + 160, 1140);
    g.twist('patrol', function () { var q = g.boxes[g.boxes.length - 1]; return g.guard(b + 10, (N > 2 ? q.cx - q.hw : W) - 10); });
  } else if (how === 'tree') {                      // branches on both sides: up on the left, down on the right
    a = g.rr(560, 660); y = low; top = low - g.rr(420, 500); w = g.rr(13, 19); g.ground([[0, low], [W, low]]); g.from = a - g.rr(300, 400); g.wall(a - w, a + w, top); e = a; k = g.rr(130, 190); shelf(a - k / 2, a + k / 2, top - 4);
    [[-1, N > 3 ? 2 : 1], [1, N > 2 ? 2 : 1]].forEach(function (s) {
      var list = [], sp = (low - top - 10) / (s[1] + 1), j, l, yy; for (j = 0; j < s[1]; j++) { yy = low - sp * (j + 1) + g.rr(-22, 22) * (s[1] > 1 ? 1 : 2) + 6; l = g.rr(120, 200) * (j ? 0.85 : 1); shelf(a + s[0] * w, a + s[0] * (w + l), yy); if (g.chance(0.5)) g.sill(a + s[0] * (w + l - 7), yy, 22); list.push([a + s[0] * (w + l * 0.58), yy - 24]); }
      if (s[0] > 0) list.reverse(); list.forEach(function (p) { g.spot(p[0], p[1]); }); if (s[0] < 0) g.star(a, top - 28);
    });
    if (N > 3) stone(a + 250, a + 350); g.twist('spikes', function () { g.spike(a + w + 6, a + w + g.rr(90, 150)); }); g.twist('patrol', function () { return g.guard(a - 190, a - w - 4); });
  } else if (how === 'castle') {                    // it stands in a ravine, with a balcony, a gate room and stones in the water
    x = g.rr(620, 710); w = g.rr(96, 114); a = x - w; b = x + w; top = g.rr(230, 330); c = b + g.rr(210, 270); y = low + g.rr(-60, 30); g.ground(pts.concat([[290, low], [c, y], [W, y]])); g.pit(290, c); k = g.rr(500, 570); t = k - g.rr(100, 114);
    g.block(a, top, b, t); g.block(a, t, a + 20, k); g.block(a, k, b, DEEP); g.sill(b - 9, k, 20); battlements(a, b, top); e = a; i = top + g.rr(110, Math.max(120, t - top - 10)); h = g.rr(80, 104); shelf(a - h, a + 2, i); g.sill(a - h + 7, i, 18);
    y = g.rr(600, 700); h = (290 + a) / 2 + g.rr(-10, 10); g.block(h - 25, y, h + 25, DEEP); if (N > 2) g.spot(h, y - 24); g.spot(a - 50, i - 24); g.star(x, top - 24); g.spot(a + 60, k - 24, 'nook', { like: 1.5 });
    if (N > 3) { y = g.rr(600, 700); h = (b + c) / 2; g.block(h - 23, y, h + 23, DEEP); g.spot(h, y - 24); } if (N > 2) g.star(g.rr(c + 60, 1150));
  } else if (how === 'street') {                    // roofs and the gaps between them
    k = N > 3 || g.chance(0.5) ? 3 : 2; x = g.rr(320, 370); g.ground(pts.concat([[W, low]])); t = g.int(0, 1);
    for (i = 0; i < k; i++) {
      w = g.rr(76, 124); y = low - (i % 2 === t ? g.rr(330, 460) : g.rr(150, 270)); g.wall(x, x + w, y); if (w > 100) battlements(x, x + w, y); if (i === k - 1) g.star(x + w / 2, y - 24); else g.spot(x + w / 2, y - 24);
      e = x; top = y; x += w; if (i < k - 1) { a = g.rr(112, 150); g.spot(x + a / 2, low - 24); x += a; }
    }
    if (N > 3) stone(x + 130, 1140); g.twist('spikes', function () { g.spike(x + 8, x + g.lerp(50, 80)); });
  } else if (how === 'caps') {                      // everything has an overhang
    a = g.rr(430, 490); w = g.rr(14, 22); h = g.rr(110, 140); t = low - g.rr(180, 230); x = g.rr(840, 890); top = low - g.rr(350, 440); g.ground(pts.concat(g.ledge(x, low, top))); g.cliff(x, top); g.wall(a - w, a + w, t + 10); g.block(a - h, t, a + h, t + 22); battlements(a - h, a + h, t);
    g.spot(a, t - 24); g.spot(a + w + 40, low - 24); k = N > 3 ? 2 : 1; g.spot(x - 40, low - 24, 'stand', { like: 0.8 }); for (i = 1; i <= k; i++) { y = low + (top - low) * i / (k + 1); w = 84 + i * 14; shelf(x - w, x + 4, y); g.spot(x - w + 36, y - 24); }
    e = x - g.rr(120, 150); g.block(e, top, x + 4, top + 22); g.goal();
  } else if (v === 'cliff' || v === 'lip') {
    if (N > 1) { h = Math.max(h, 280); top = low - h; } g.ground(pts.concat(g.ledge(x, low, top))); g.cliff(x, top);
    if (v === 'lip') { e = x - g.lerp(60, 130); g.block(e, top, x + 4, top + 22); }
    if (N > 1) { y = low - h * g.rr(0.42, 0.54); shelf(x - 110, x + 4, y); g.star(x - 64, y - 24); } g.goal();
  } else if (v === 'block') { g.ground(pts.concat([[W, low]])); g.wall(x - w / 2, x + w / 2, top); g.star(x, top - 24); e = x - w / 2; }
  else if (v === 'moat') {                          // it stands in a ravine
    x = g.rr(600, 760); e = x - w / 2; g.ground(pts.concat([[330, low], [W, low + g.rr(-60, 40)]])); g.pit(330, g.rr(x + 140, 1100)); g.block(e, top, x + w / 2, DEEP); g.star(x, top - 24);
  } else if (v === 'perch') {                       // floating right above the ball
    g.ground([[0, low], [W, low]]); x = g.rr(330, 800); w = g.lerp(130, 250); e = x - w / 2; g.slab(x, top, w, 0); g.star(x, top - 33); g.from = x + g.rr(-60, 60);
  } else {                                          // two of them: the second star needs a new idea
    x = g.rr(420, 500); var x2 = x + g.rr(260, 420), h2 = h * g.rr(0.45, 0.75); g.ground(pts.concat([[W, low]])); g.wall(x - w / 2, x + w / 2, low - h2); g.wall(x2 - w / 2, x2 + w / 2, top); if (N > 1) g.star(x, low - h2 - 24); g.star(x2, top - 24); e = x2 - w / 2;
  }
  g.ball(g.from);
  if (how === 'plain' || how === 'caps') {
    g.twist('spikes', function () { if (v !== 'cliff' && v !== 'block') return false; g.spike(e - g.lerp(60, 130), e - 6); });
    g.twist('patrol', function () { return v === 'cliff' || v === 'lip' ? g.guard(g.flat[0], g.flat[1]) : v === 'block' ? g.guard(330, e - 6) : false; });
    g.twist('crates', function () { if (v !== 'cliff' && v !== 'lip') return false; g.crates(x + 14, 1, 3); });
    g.twist('hole', function () { if (v !== 'cliff' && v !== 'lip' && v !== 'block') return false; var q = g.rr(330, 400); if (q + 130 > e - 60) return false; g.pit(q, q + g.lerp(90, 150)); });
    g.twist('lid', function () { var s = g.stars[g.stars.length - 1]; return g.lid(s.x - 90, s.x + 90, s.y - g.lerp(96, 64)); });
  }
  g.twist('blade', function () { return g.blade(e - 60, top - 40, 60); });
} });

/* shelves going down, holes cut through them. From level 16 on something holds the ball at the lower end of every shelf: that is where the stars are */
DP.kind({ id: 'zigzag', fam: 'down', min: 4, build: function (g) {
  var many = g.level > 15, after = g.first === false, v = g.variant(['shaft', ['holes', 7], ['roofs', 16]]), low = 700, X0 = after ? g.rr(80, 120) : 0, i, x, s;       // after: the ball comes over the left edge, onto a cliff as high as the first shelf
  function plank(x0, y0, x1, y1) { var a = Math.atan2(y1 - y0, x1 - x0), b = g.slab((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / Math.cos(a), a); return function (q) { return g.over(b, q, 0); }; }
  function how() { return g.pick(['sill', 'cup', 'post']); }
  /* the lower end of a sloping floor (up(x): its height) at x, in direction dir: a sill, a board that rises again, a post to climb, or a shelter with a roof. Offers the place there */
  function hold(up, x, dir, how, o) {
    var c, y = up(x), b = x - dir * (how === 'post' ? g.rr(44, 60) : 18), h = how === 'post' ? g.rr(44, 84) : how === 'hood' ? 96 : g.rr(18, 34);
    if (how === 'cup') { x -= dir * 4; c = x - dir * 58; if (dir > 0) plank(c, up(c) + 10, x, up(x) - 40); else plank(x, up(x) - 40, c, up(c) + 10); c -= dir * 14; return g.spot(c, up(c) - 25, 'stand', o); }
    c = how === 'post' ? (x + b) / 2 : b - dir * g.rr(32, 50); g.block(Math.min(x, b), y - h, Math.max(x, b), y + 6); if (how === 'post') return g.spot(c, y - h - 24, 'stand', o);
    if (how === 'hood') { b = x - dir * 135; g.block(Math.min(x, b), y - h - 14, Math.max(x, b), y - h); }
    return g.spot(c, up(c) - 25, how === 'hood' ? 'nook' : 'stand', o);
  }
  function floor(p0, p1, first, mid) {              // the ground, in the middle a hole, spikes or a spring; its two halves are the last shelf. first: the side where the ball arrives (1 = right)
    var y = low + g.rr(-20, 10), pts = after ? [[0, y0], [X0, y0], [X0 + 2, y]] : [[0, y]], put = [];
    [[X0 + 30, p0 - 26], [p1 + 26, W - 30]].forEach(function (z, k) {
      var c = g.rr(z[0] + 80, z[1] - 80), h = g.rr(50, 110); if (z[1] - z[0] < 170) c = (z[0] + z[1]) / 2;
      if (g.chance(0.6)) { pts.push([c - 72, y], [c, y + g.rr(20, 34), 's'], [c + 72, y, 's']); put[k] = function (o) { return g.spot(c, null, 'stand', o); }; }
      else put[k] = function (o) { g.wall(c - 26, c + 26, y - h); return g.spot(c, y - h - 24, 'stand', o); };
    });
    g.ground(pts.concat([[W, y]])); if (mid === 'spring') g.spring((p0 + p1) / 2, y); else if (mid === 'jet' || g.chance(0.6)) g.pit(p0, p1); else g.spike(p0 + 10, p1 - 10);
    return first > 0 ? put.reverse() : put;
  }
  if (v === 'roofs') {                              // roofs and funnels by turns: down on one side, up again on the other
    var c = X0 / 2 + g.rr(540, 660), rows = g.n > 3 && !after ? 3 : 2, t = g.rr(0.11, 0.16), hw = g.rr(56, 80), y = rows > 2 ? g.rr(140, 160) : g.rr(170, 230), more = rows > 2 ? 0 : 50, R = [], top = !after && g.chance(0.5), roof = top, E0 = X0, E1 = W - (g.last === false ? 90 : 0), y0 = y - 9;
    for (i = 0; i < rows; i++, roof = !roof) {
      var r = { roof: roof, y: y, len: g.rr(270, 340) + 25 * i }; R.push(r); y += roof ? r.len * t + g.rr(95, 108) + more : (Math.max(c - E0, E1 - c) - hw) * t + g.rr(100, 112) + more;
      r.up = r.roof ? [plank(c - r.len, r.y + r.len * t, c, r.y), plank(c, r.y, c + r.len, r.y + r.len * t)] : [plank(E0, r.y, c - hw, r.y + (c - hw - E0) * t), plank(c + hw, r.y + (E1 - c - hw) * t, E1, r.y)];
    }
    x = after ? 40 : top ? c - g.rr(40, 60) : g.rr(50, 100); g.ground([[0, low], [W, low]]);
    var side = function (d) { return function (r, k) {
      var up = r.up[d > 0 ? 1 : 0], first = d < 0 && !k, o = first ? { like: 0.4 } : null;
      if (r.roof) { if (d < 0 && k && g.chance(0.6)) { var h = g.rr(34, 46); g.block(c - 23, r.y - h, c + 23, r.y + 6); g.spot(c, r.y - h - 24); } hold(up, c + d * r.len, d, how(), o); return; }
      var a = function () { if (!first) hold(up, c + d * Math.min(g.rr(380, 420), (d < 0 ? c - E0 : E1 - c) - 110), -d, 'sill'); }, b = function () { hold(up, c + d * hw, -d, how(), o); }; if (d < 0) { a(); b(); } else { b(); a(); }
    }; };
    var put = floor(c - g.rr(90, 130), c + g.rr(90, 130), -1); g.ball(x, after ? null : R[0].up[0](x) - 15.5); R.forEach(side(-1)); put[0](); put[1](); i = g.places.length; R.reverse().forEach(side(1)); if (g.n < 3) g.places.length = i; g.places[g.places.length - 1].must = true;         // one or two stars: only down
    g.twist('blade', function () { var q = R.filter(function (e) { return !e.roof; })[0]; return g.blade(c, q.up[0](c - hw) + 10, hw - 6); });
    return;
  }
  var n = after || g.last === false ? 2 : many ? (g.n > 3 ? g.pick([2, 3, 3]) : g.pick([2, 2, 3])) : g.level < 8 ? 2 : g.pick([2, 3, 3]), a = many ? g.rr(0.035, 0.062) : 0.055, y0 = n === 2 ? 210 : 165, pitch = (low - y0) / n - (n === 2 ? 10 : 4), w = g.lerp(85, 165), hx = X0 / 2 + g.rr(430, 770), end = many ? g.rr(92, 125) : 96, ys = [], holes = [];
  function at(k, x) { return ys[k] + (x - (k % 2 ? W + end : W - end) / 2) * (k % 2 ? -1 : 1) * Math.tan(a); }                                // height of shelf k at x
  g.ground([[0, low - (n % 2 ? 40 : 0)], [W, low - (n % 2 ? 0 : 40)]]);
  for (i = 0; i < n; i++) {
    var dir = i % 2 ? -1 : 1, L0 = X0 + (i % 2 ? end : 0), L1 = i % 2 ? W - (g.last === false ? 12 : 0) : W - end, h0 = hx - w / 2 - (v === 'shaft' ? 0 : -dir * g.rr(60, 180)), h1 = h0 + w; ys.push(y0 + i * pitch); holes.push([h0, h1]);
    if (v === 'shaft' && i === 0 && g.d < 0.5) s = g.slab((L0 + L1) / 2, at(0, (L0 + L1) / 2), (L1 - L0) / Math.cos(a), a);
    else {
      s = g.slab((L0 + h0) / 2, at(i, (L0 + h0) / 2), (h0 - L0) / Math.cos(a), dir * a); g.slab((h1 + L1) / 2, at(i, (h1 + L1) / 2), (L1 - h1) / Math.cos(a), dir * a);
      g.feature('pit', h0, h1, { y0: at(i, h0) - 9, y1: at(i, h1) - 9 });
    }
    if (i === 0 && !after) { h0 = g.rr(50, 110); g.ball(h0, g.over(s, h0, 15)); }
  }
  g.twist('gust', function () {
    var x = g.pick([170, 860]), y = Math.max(at(0, x), at(0, x + 170)) + 14; if (many && g.boxes.some(function (b) { return b.kind === 'wall' && b.cx > x - 30 && b.cx < x + 200 && b.cy > y && b.cy < at(1, x) && b.hh > 30; })) return false;          // not into a shelter or against a post
    return g.gust(x, y, x + 170, Math.min(at(1, x), at(1, x + 170)) - 12, 1);
  });
  if (many) {
    y0 = at(0, X0) - 9; var last = holes[v === 'shaft' ? 0 : n - 1], mid = v === 'shaft' ? g.pick(['', 'spring', 'jet']) : '', ground = floor(last[0] - g.rr(0, 40), last[1] + g.rr(0, 40), n % 2 ? 1 : -1, mid), need = g.n - 2 * n, hood = g.chance(0.6) ? g.int(0, n - 1) : -1;
    if (after) g.ball(40);
    if (mid === 'jet') g.jet(last[0], last[1], at(0, hx) + 40, low + 130);                                            // the wind blows up the shaft
    if (holes[0][0] > X0 + 200) g.sill(holes[0][0] - 12, at(0, holes[0][0] - 12), g.rr(24, 34));                         // the ball does not fall down by itself
    for (i = 0; i < n; i++) (function (k, d) {      // along every shelf: before the hole, behind it, at the end
      var up = function (q) { return at(k, q) - 9 / Math.cos(a); }, A = d > 0 ? [X0, holes[k][0]] : [W, holes[k][1]], B = d > 0 ? [holes[k][1], W - end] : [holes[k][0], X0 + end];
      if (k) { if (Math.abs(A[1] - A[0]) > 380 && need > -2) { need--; hold(up, A[0] + d * g.rr(200, 230), d, 'sill'); } hold(up, A[1], d, how()); if (mid === 'jet' && k === 1) g.spot(hx, at(1, hx) + g.rr(-20, 20), 'updraft', { like: 2 }); }
      if (Math.abs(B[1] - B[0]) > 370 && need > -2) { need--; hold(up, B[0] + d * g.rr(140, 170), d, how()); } hold(up, B[1], d, k === hood ? 'hood' : how(), { like: 1.3 });
    })(i, i % 2 ? -1 : 1);
    ground[0](g.n < 4 ? { like: 0.4 } : null); if (mid === 'spring') g.spot(hx, g.gy(hx) - g.rr(180, 215), 'spring', { like: 2 }); ground[1]().must = true;
    g.twist('blade', function () { if (mid) return false; var k = g.int(0, n - 1); return g.blade((holes[k][0] + holes[k][1]) / 2, at(k, (holes[k][0] + holes[k][1]) / 2), 60); });
  } else {
    i = n % 2 ? -1 : 1; if (v === 'shaft') g.pit(hx - w / 2 - (i < 0 ? 80 : 0), hx + w / 2 + (i < 0 ? 0 : 80)); else if (i < 0) g.spike(330, hx + 60); else g.spike(hx - 60, 870);          // what falls through does not reach the star
    if (g.n > 1) { i = g.rr(260, 330); g.star(i, at(1, i) - 33); }
    g.star(n % 2 ? g.rr(60, 200) : g.rr(1000, 1140));
    g.twist('sill', function () { var x = g.pick([230, 960]); g.sill(x, at(1, x), g.lerp(34, 50)); });
  }
} });

/* the star is behind or below the start: turn round. From level 16 on there is more than one place to look under */
DP.kind({ id: 'under', fam: 'down', min: 6, build: function (g) {
  var many = g.level > 15, after = g.first === false, v = g.variant(['table', 'behind', ['tee', 10], ['sign', 16, 4]]), yt = g.rr(230, 290), low = g.rr(620, 690), xt = g.rr(430, 600), s, w, x, h, i, a, b, y;
  function last(p) { p.must = true; }
  function niche(x0, x1, y0, y1) {                  // a block with a room in it, open to the left: a place inside and one on the roof
    var t = 16, f = y0 + g.rr(140, 170); g.block(x0, y0, x1, y0 + t); g.block(x1 - 18, y0, x1, f + 4); g.block(x0 + g.rr(0, 24), f, x1, y1 + 10); g.feature('wall', x0, x1, { top: y0 });
    g.spot(x1 - 18 - g.rr(38, 62), f - 24, 'nook', { like: 1.5 }); return g.spot((x0 + x1) / 2 + g.rr(-20, 20), y0 - 24);
  }
  if (v === 'table' && many) {                      // rooms under the shelf it starts on, and something to look into on the other side
    var X0 = g.rr(70, 120), two = g.n > 2 || g.chance(0.5), xm = 0, xr = g.rr(880, 950), cave = g.chance(0.5), yr = g.rr(320, 430), step = g.lerp(20, 60), p0, p1; yt = g.rr(190, 235); low = g.rr(650, 695); xt = g.rr(450, 570); if (!two) step = g.rr(80, 190); if (cave) xr += 60;
    g.ground([[0, yt - 16], [X0, yt], [X0 + 2, low - step], [xt * 0.55, low - step], [xt * 0.88, low, 's']].concat(cave ? [[xr, low], [xr + 2, yr]] : [], [[W, cave ? yr : low]])); g.ball(40);
    s = g.slab((X0 - 8 + xt) / 2, yt + 12 + (xt - X0) * 0.02, xt - X0 + 8, 0.04, 12);     if (two) {                                      // a floor in between, a little lower at the back
      xm = xt + g.rr(-110, 90); y = yt + g.rr(195, 215); g.slab((X0 - 8 + xm) / 2, y - (xm - X0) * 0.012, xm - X0 + 8, -0.024); g.spot(X0 + g.rr(40, 75), y - 35, 'nook', { like: 1.4 });
      if (g.n === 1) g.sill(xm - 12, y - 9, 30);
    }
    g.sill(xt - 12, g.over(s, xt - 12, 0), g.rr(20, 32));
    x = g.spot(X0 + g.rr(45, 110)); if (g.n < 3) x.must = true; if (g.n === 1) g.sill(xt * 0.5, low - step, g.rr(36, 60));
    p0 = Math.max(xt, xm) + 80; p1 = xr - (cave ? 150 : 50);
    if (p1 - p0 > 210) { g.pit(p0, p1); x = (p0 + p1) / 2; w = g.rr(56, 76); y = low - g.rr(-10, 110); g.block(x - w / 2, y, x + w / 2, DEEP); g.spot(x, y - 24); }
    else { x = p1 - 60; if (x - p0 > 170) g.spike(p0, x - 75); g.spring(x, low); g.spot(x, low - g.rr(195, 225), 'spring'); }
    if (cave) { a = xr - g.rr(110, 150); y = yr + g.rr(150, 180); g.block(a, yr, xr + 6, yr + 22); g.block(xr - g.rr(84, 110), y, xr + 6, y + 20); g.spot(xr - g.rr(36, 44), y - 24, 'stand', { like: 1.5 }); x = g.spot(g.rr(Math.min(xr + 60, 1090), 1120)); }
    else x = niche(xr, g.rr(1070, 1110), yr, low);
    if (g.n > 1) last(x);
    g.twist('blade', function () { return two ? g.blade(xt * 0.62, yt + 24 + (xm - xt * 0.62 > 60 ? 88 : 110), 52) : g.blade(xt * 0.6, (yt + low - step) / 2 + 20, 60); });
    g.twist('patrol', function () { return g.guard(xt * 0.6, p0 - 20); }); g.twist('crates', function () { if (two || g.n === 1) return false; g.crates(xt * 0.55 - 32, 1, 3); });
  } else if (v === 'table') {                       // under the shelf it starts on
    s = g.slab(xt / 2 - 6, yt, xt + 12, 0.045, 12); w = g.lerp(20, 190); x = g.rr(50, 100);
    g.ground([[0, low - w], [xt * 0.3, low - w], [xt * 0.85, low, 's'], [W, low + 20]]); g.ball(x, g.over(s, x, 15)); g.star(g.rr(50, 110));
    a = g.chance(0.5); b = g.rr(xt + 330, 1100); if (a) g.pit(xt + 110, b); else g.spike(xt + 120, b);
    if (g.n > 1) g.star(Math.max(b + 65, g.rr(1080, 1150)));                       // then over to the other side
    g.twist('gust', function () { return g.gust(xt * 0.4, yt + 50, xt * 0.4 + 200, low - w - 10, 1); }); g.twist('patrol', function () { return g.guard(xt * 0.85, xt + 105); });
    g.twist('blade', function () { return g.blade(xt * 0.55, (yt + low - w) / 2 + 20, 60); });
  } else if (v === 'behind' && many) {              // two high steps with a board sticking out over each: up behind the ball, under the boards, over to the other side
    var xc = g.rr(170, 250), xd = xc + g.rr(340, 410), y1, y2, b1 = g.rr(110, 160), b2 = g.rr(105, 165), q0 = xd + b2 + g.rr(70, 110), q1 = q0 + g.rr(180, 230), pad = g.chance(0.4), bank;
    yt = g.rr(130, 170); y1 = yt + g.rr(165, 215); y2 = Math.min(695, y1 + g.rr(200, 280)); bank = y2 - g.rr(0, 130);
    g.ground([[0, yt], [xc, yt], [xc + 2, y1], [xc + 170, y1], [xd, y1 + 10], [xd + 2, y2], [q0 + 1, y2], [q1 - 1, bank], [W, bank]]); g.ball(after ? 40 : xc + g.rr(225, 275));
    g.block(xc - 6, yt, xc + b1, yt + 20); g.block(xd - 6, y1 + 10, xd + b2, y1 + 30); g.feature('wall', 0, xc, { top: yt, y1: y1 });
    if (!after) { x = g.spot(g.rr(50, xc - 40)); if (g.n === 2) x.must = true; }
    g.spot(xc + g.rr(38, 60), null, 'stand', { like: 1.6 }); if (g.n === 2 || g.chance(0.3)) g.sill(after ? xc + 130 : xc + b1 - 10, after ? y1 : yt, g.rr(30, 50));
    g.sill(xd + b2 - 10, y1 + 10, g.rr(18, 28)); if (after) g.spot(xd + b2 - g.rr(48, 66), y1 - 14);
    x = g.spot(xd + g.rr(38, 60)); if (g.n < 3) x.must = true;
    g.pit(q0, q1, pad ? 'bounce' : null); x = (q0 + q1) / 2;
    if (pad) { g.spot(x, Math.min(Math.min(y2, bank) - 20, Math.max(y2, bank) + 119 - g.rr(170, 240)), 'bounce'); g.sill(q0 - 13, y2, 26); }
    else { w = g.rr(48, 60); y = Math.min(y2, bank) - g.rr(20, 130); g.block(x - w / 2, y, x + w / 2, DEEP); g.spot(x, y - 24); }
    x = g.rr(1090, 1140); if (g.chance(0.5)) { h = g.rr(50, 110); g.wall(x - 26, x + 26, bank - h); x = g.spot(x, bank - h - 24); } else x = g.spot(x); if (g.n > 2) last(x);
    g.twist('blade', function () { return g.blade(xd + b2 + 60, (y1 + y2) / 2, 60); }); g.twist('crates', function () { g.crates(xd - 62, 1, 3); });
  } else if (v === 'behind') {
    x = g.rr(190, 280); h = g.lerp(55, 270); yt = g.rr(120, 160); low = yt + h; w = Math.min(690, low + 200);
    g.ground([[0, yt], [x, yt], [x + 2, low], [x + 190, low + 14], [x + 480, w, 's'], [W, w]]); g.ball(x + g.rr(80, 130)); g.star(g.rr(50, x - 60)); b = g.rr(x + 720, 1140); g.pit(x + 500, b); if (g.n > 1) g.star(Math.min(1168, Math.max(b + 45, g.rr(1080, 1150))));
    g.feature('wall', 0, x, { top: yt, y1: low });
    g.twist('sill', function () { g.sill(x - 12, yt, g.lerp(30, 50)); }); g.twist('crates', function () { if (h < 90) return false; g.crates(x + 12, 1, 2); });
  } else if (v === 'tee' && many) {                 // a tree in a ravine: under its crown on both sides, on the lower branches and on the banks
    var B0, B1, bl = g.rr(430, 580), br = g.rr(430, 580), arm = [g.rr(150, 240), g.rr(150, 240)], tall = g.chance(0.5) ? 0 : 1, put = [[], []]; x = g.rr(520, 680); yt = g.rr(190, 250); B0 = Math.max(110, x - arm[0] - g.rr(110, 180)); B1 = Math.min(1080, x + arm[1] + g.rr(110, 180));
    g.ground([[0, bl], [B0, bl], [B1, br], [W, br]]); g.pit(B0, B1); g.block(x - 20, yt, x + 20, DEEP); g.block(x - arm[0], yt - 24, x + arm[1], yt); g.ball(after ? 40 : x + g.rr(-40, 40), after ? null : yt - 39);
    [-1, 1].forEach(function (d, k) {
      var A = arm[k], l = g.rr(92, 130), y = yt + g.rr(140, 185);
      if (g.chance(0.5)) g.block(Math.min(x + d * A, x + d * (A - 16)), yt - 4, Math.max(x + d * A, x + d * (A - 16)), yt + g.rr(22, 44));                     // the end of the crown hangs down
      g.block(Math.min(x, x + d * (20 + l)), y, Math.max(x, x + d * (20 + l)), y + 20); put[k].push([x + d * (20 + l * 0.5), y - 24, 1.5]); if (g.n === 1 || g.chance(0.4)) g.sill(x + d * (11 + l), y, g.rr(16, 28));
      if (k === tall || g.n > 3) { y += g.rr(145, 175); l = g.rr(110, 190); g.block(Math.min(x, x + d * (20 + l)), y, Math.max(x, x + d * (20 + l)), y + 20); put[k].push([x + d * (l - 20), y - 24]); if (g.n === 1 || g.chance(0.4)) g.sill(x + d * (11 + l), y, g.rr(16, 28)); }
    });
    if (after) put[0].reverse(); else if (g.n > 1) put[0].push([g.rr(Math.max(45, B0 - 180), B0 - 45), bl - 24]);
    i = g.int(0, 1); function branch(k) { put[k].forEach(function (p) { var q = g.spot(p[0], p[1], 'stand', { like: p[2] || 1 }); if (g.n === 2 && k === i && p[2]) last(q); }); }                    // with two stars: one of them under the crown
    branch(0); if (g.n === 1) last(g.places[g.int(0, g.places.length - 1)]); if (after) g.spot(x + g.rr(-60, 60), yt - 48);
    branch(1); a = g.spot(g.rr(B1 + 45, Math.min(1155, B1 + 200))); if (g.n > 1) last(a);
    g.twist('blade', function () { var k = g.int(0, 1); return g.blade(k ? x + arm[1] + 75 : x - arm[0] - 75, yt + g.rr(40, 120), 60); });
  } else if (v === 'tee') {                         // under one arm of a T that stands in a ravine
    var ar = g.lerp(130, 230), ys = yt + g.rr(150, 230), l = g.lerp(130, 85); x = g.rr(520, 680); h = g.rr(430, 560); w = g.rr(430, 560);
    g.ground([[0, h], [130, h], [1050, w], [W, w]]); g.pit(130, 1050);
    g.block(x - 20, yt, x + 20, DEEP); g.block(x - ar, yt - 24, x + ar, yt); g.block(x - 20 - l, ys, x - 20, ys + 20); g.ball(x + g.rr(-40, 40), yt - 39);
    if (g.n > 1) { g.block(x + 20, ys, x + 20 + l, ys + 20); g.star(x + 20 + l * 0.5, ys - 24); } g.star(x - 20 - l * 0.5, ys - 24);
    g.twist('blade', function () { return g.blade(x - ar - 60, (yt + ys) / 2, 60); });
  } else {                                          // a board that hangs from the top edge: the last star is right beside the ball, behind the post, and the way leads all round
    var bot, A0 = g.rr(210, 300), A1 = g.rr(210, 300), l0 = g.rr(100, 180), l1 = g.rr(100, 180), c = g.rr(500, 700), z0, z1, m; yt = g.rr(200, 240); bot = yt + g.rr(210, 260); low = g.rr(650, 700); y = yt + g.rr(135, 160); a = yt + g.rr(135, 160);
    g.ground([[0, low], [W, low]]); g.block(c - 15, -20, c + 15, bot); g.block(c - A0, yt, c + A1, yt + 22); g.block(c - 15 - l0, y, c, y + 18); g.block(c, a, c + 15 + l1, a + 18);
    [c - A0, c + A1 - 14].forEach(function (q) { g.block(q, yt - g.rr(10, 22), q + 14, yt + 4); });                                  // its edges stand up a little
    m = g.rr(180, 250); z0 = c - m; z1 = c + m; h = low - g.rr(30, 90); if (g.chance(0.6)) g.pit(z0, z1); else { g.spike(z0, c - 60); g.spike(c + 60, z1); } g.block(c - 30, h, c + 30, DEEP); g.feature('wall', c - A0, c + A1, { top: yt });
    if (after) { g.ball(40); x = g.spot(c - g.rr(90, A0 - 40), yt - 24); } else g.ball(c - g.rr(60, 120), yt - 15);
    g.spot(c + 5 - l0, y - 24); g.spot(c, h - 24); g.spot(c - 5 + l1, a - 24); x = g.spot(c + g.rr(80, 120), yt - 24); if (g.n < 3 || g.last !== false) last(x);
    if (g.last === false) { a = g.spot(g.rr(Math.max(z1, c + A1) + 60, 1140)); if (g.n > 2) last(a); }
    g.twist('blade', function () { var d = g.chance(0.5) ? -1 : 1; return g.blade(c + d * ((d < 0 ? A0 : A1) + 70), yt + g.rr(40, 160), 60); });
  }
} });

})();
