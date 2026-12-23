/* Doodle - kinds of maps with something to get across or out of: pillars, bowls, jumps, peaks.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* a row of thin pillars. From level 16 on no two rows are alike: ledges on their sides, one that is in the way, huts on stilts, others that hang down between them */
DP.kind({ id: 'pillars', fam: 'cross', min: 6, build: function (g) {
  var many = g.level > 15, v = g.variant(many ? ['row', 'high', 'huts', 'teeth'] : ['row', ['high', 8], ['two', 12]]), n = g.d < 0.3 ? 3 : g.int(3, 5), w = g.lerp(84, 54), x0 = g.rr(80, 200), dx = (g.rr(960, 1110) - x0) / n, floor = 730, y = g.rr(340, 520), top = [], i, k, spiky = g.chance(0.5);
  if (many) return rows();
  for (i = 0; i <= n; i++) top.push(i === n ? y - g.lerp(-60, 130) : y + g.rr(-50, 90) + (i ? 60 - 60 * g.d : 0));
  top = top.map(function (t) { return Math.min(t, 620); });
  if (v === 'high') top[g.int(1, n - 1)] = Math.min(top[0], top[n]) - g.lerp(70, 190);                  // one stands in the line of sight
  g.ground([[0, floor], [W, floor]]); if (!spiky) g.pits.push([20, W - 20]);
  top.forEach(function (t, j) { var c = x0 + j * dx; g.block(c - w / 2, t, c + w / 2, DEEP); if (j) g.feature('pit', c - dx + w / 2, c - w / 2, { y0: top[j - 1], y1: t }); if (j && spiky) g.spikes.push({ x0: c - dx + w / 2 + 6, x1: c - w / 2 - 6, top: floor - 18, y: floor }); });
  g.ball(x0, top[0] - 15); if (v === 'two' || g.n > 1) { i = g.int(1, n - 1); g.star(x0 + i * dx, top[i] - 24); } g.star(x0 + n * dx, top[n] - 24);
  k = g.int(0, n - 1); y = Math.min(top[k], top[k + 1]);
  g.twist('blade', function () { return g.blade(x0 + (k + 0.5) * dx, y - 20, dx / 2 - w / 2); });
  g.twist('curtain', function () { if (v === 'high') return false; return g.curtain(x0 + (k + 0.5) * dx, y - 70); });
  g.twist('lid', function () { if (v === 'high') return false; return g.lid(x0 + 60, x0 + n * dx - 60, Math.min.apply(null, top) - g.lerp(130, 100)); });

  function rows() {
    var after = g.first === false, bank = g.last === false || (v !== 'teeth' && g.chance(0.4)) || (v === 'teeth' && g.n > 3), P = [], m, sum = 0, gaps = [], lim, B1 = 1200, low = 735, big = v === 'huts', s, h, d, c, q;
    var shape = g.pick(['up', 'down', 'valley', 'peak', 'free', 'free']), mid = g.rr(400, 460), amp = g.rr(90, 170);
    m = big ? (g.n > 3 ? 3 : 2) : v === 'teeth' ? (g.n > 2 ? 4 : 3) : g.n > 4 ? 5 : g.n > 3 ? g.int(4, 5) : g.int(3, 4); x0 = after ? g.rr(60, 90) : g.rr(80, 130); lim = (bank ? 990 : 1110) - x0 - (big ? 80 : 0);          // m: pillars behind the first one
    for (i = 0; i < m; i++) { gaps.push(big ? g.rr(250, 330) : v === 'teeth' ? g.rr(222, 262) : g.rr(150, 270)); sum += gaps[i]; }
    for (i = 0, c = x0; i <= m; i++) {
      var t = i / m, f = shape === 'up' ? 1 - 2 * t : shape === 'down' ? 2 * t - 1 : shape === 'valley' ? 1 - Math.abs(4 * t - 2) : shape === 'peak' ? Math.abs(4 * t - 2) - 1 : g.rr(-1, 1);
      P.push({ x: c, w: g.rr(50, 80), y: Math.max(big ? 330 : 220, Math.min(620, mid + (big ? 60 : 0) + f * amp + g.rr(-35, 35))) }); if (i < m) c += gaps[i] * Math.min(1, lim / sum);
    }
    if (v === 'high') { k = g.int(1, m - 1); P[k].y = g.rr(130, 190); P[k].tall = true; P.forEach(function (p) { if (!p.tall) p.y = Math.min(620, Math.max(360, p.y + 40)); }); }
    c = P[m]; if (bank) { B1 = Math.min(1120, c.x + (big ? 90 : c.w / 2) + g.rr(95, 150)); s = g.rr(380, 600); }
    q = after ? x0 + 30 : 0; g.ground([[0, after ? P[0].y : low], [Math.max(q, 1), after ? P[0].y : low]].concat(after ? [[q + 2, low]] : [], bank ? [[B1, low], [B1 + 2, s], [W, s]] : [[W, low]]));
    if (!spiky) g.pit(q + (after ? 0 : 20), bank ? B1 : W - 20);
    P.forEach(function (p, j) {
      if (j || !after) g.block(p.x - p.w / 2, p.y, p.x + p.w / 2, DEEP);
      if (!j) return; var o = P[j - 1], a = o.x + o.w / 2, b = p.x - p.w / 2; if (j === 1 && after) a = q + 2;
      g.feature('pit', a, b, { y0: o.y, y1: p.y }); if (spiky) { g.spikes.push({ x0: a + 6, x1: b - 6, top: low - 18, y: low }); if (j === m && b + p.w + 60 < B1) g.spikes.push({ x0: b + p.w + 6, x1: (bank ? B1 : W) - 6, top: low - 18, y: low }); }
    });
    if (after) g.ball(35); else g.ball(x0, P[0].y - 15);
    function ledge(p, d, y, o) { var l = g.rr(62, 80), a = p.x + d * p.w / 2; g.block(Math.min(a - d * 4, a + d * l), y, Math.max(a - d * 4, a + d * l), y + 18); return g.spot(a + d * l * 0.55, y - 24, 'stand', o); }
    var sides = 0, gables = 0, gap = function (j) { return P[j + 1].x - P[j + 1].w / 2 - P[j].x - P[j].w / 2; };
    if (big) P.forEach(function (p, j) {            // a hut on top: one open side, a star inside, one on the roof
      if (!j) return; var l = g.rr(135, 175), e = g.rr(118, 140), a = p.x - l / 2, b = p.x + l / 2; d = j === 1 || g.chance(0.5) ? -1 : 1;                              // d: the side that is open
      g.block(a, p.y - 1, b, p.y + 17); if (j === m && !bank && g.n < 3 && g.chance(0.5)) return last(g.spot(p.x, p.y - 25)); var gable = g.chance(0.5) && gables++ < (g.n < 3 ? 2 : g.n < 5 ? 1 : 0), f = p.y - e;
      if (gable) [-1, 1].forEach(function (u) { var z = l / 2 + 16; g.slab(p.x + u * z / 2, f - 28, Math.hypot(z, 40) + 6, u * Math.atan2(40, z), 8); }); else g.block(a - (d < 0 ? 14 : 0), f - 16, b + (d > 0 ? 14 : 0), f);
      g.block(d < 0 ? b - 16 : a, p.y - e, d < 0 ? b : a + 16, p.y);
      c = g.spot(d < 0 ? b - 16 - g.rr(34, 50) : a + 16 + g.rr(34, 50), p.y - 25, 'nook', { like: 1.4 }); q = gable ? c : g.spot(p.x + g.rr(-25, 25), f - 40);
      if (j === m && !bank) last(g.n === 1 ? c : q);
    });
    else P.forEach(function (p, j) {
      if (!j) return;
      if (p.tall && gap(j - 1) > 140) ledge(p, -1, Math.max(P[j - 1].y - 20, p.y + 150) + g.rr(0, 70), { like: 1.3 });
      c = g.spot(p.x, p.y - 24, 'stand', p.tall ? { like: 2 } : null); if (j === m && !bank) last(c);
      if (p.tall && gap(j) > 140) ledge(p, 1, p.y + g.rr(190, 330), { like: 1.3 });
      else if (v === 'row' && j < m && sides < 2 && gap(j) > 140 && (g.chance(0.5) || g.n > 3)) { sides++; d = g.chance(0.5); ledge(d ? p : P[j + 1], d ? 1 : -1, Math.min(640, Math.max(p.y, P[j + 1].y) + g.rr(60, 130)), { like: 1.3 }); }
      if (v === 'teeth') { h = P[j - 1]; t = (h.x + h.w / 2 + p.x - p.w / 2) / 2; g.block(t - 18, -20, t + 18, g.chance(0.25) ? Math.min(h.y, p.y) - 75 : Math.min(620, Math.max(h.y, p.y) + g.rr(-15, 45)), 'ceil'); }
    });
    if (bank) last(g.spot(g.rr(B1 + 45, Math.max(B1 + 50, Math.min(1150, B1 + 150)))));
    k = g.int(0, m - 1); y = Math.min(P[k].y, P[k + 1].y);
    if (v !== 'teeth') g.twist('blade', function () {
      var bx = (P[k].x + P[k + 1].x) / 2, by = y - g.rr(20, 60), r = Math.min(70, gap(k) / 2 - 12);
      if (r < 40 || g.boxes.some(function (o) { return Math.hypot(Math.max(Math.abs(o.cx - bx) - o.hw, 0), Math.max(Math.abs(o.cy - by) - o.hh, 0)) < r + 8; })) return false; return g.blade(bx, by, r);
    });
    if (v === 'row') { g.twist('curtain', function () { return g.curtain((P[k].x + P[k + 1].x) / 2, y - 70); }); g.twist('lid', function () { return g.lid(P[1].x - 60, P[m - 1].x + 60, Math.min.apply(null, P.map(function (p) { return p.y; })) - g.rr(105, 130)); }); }
  }
  function last(p) { p.must = true; }
} });

/* out of a hole: a shaft, a round bowl, the crater of a mountain, a shaft with ledges. With more stars the shaft gets galleries, the bowl a pillar and a springboard, the mountain a second crater, and the ledges lead down again on the other side */
DP.kind({ id: 'bowl', fam: 'up', min: 7, build: function (g) {
  var v = g.variant(['shaft', 'round', ['crater', 9], ['ledges', 14]]), n = g.n, first = g.first !== false, last = g.last !== false, low = 720, h = g.lerp(120, 380) * g.rr(0.88, 1.06), y = low - h, has = {}, a = 0, x0, x1;
  function some(k, list) { while (k-- > 0 && list.length) has[list.splice(g.int(0, list.length - 1), 1)[0]] = true; }                             // which of its parts this map has
  function parts(hard, rest) {                      // hard: at least one that nobody gets by pressing alone; floor: the bottom, when the ball comes from outside
    if (!first && (n > 2 || (n > 1 || !last) && g.chance(0.5))) has.floor = true; if (last && n > 1) has.end = true;
    some(Math.min(1, n - Object.keys(has).length), hard); some(n - Object.keys(has).length, hard.concat(rest).filter(function (k) { return !has[k]; }));
  }
  function put(stars, order) { order.forEach(function (k) { if (has[k]) stars[k](); }); }                                                       // their stars, in the order of the way
  function plank(x, top, len) { var l = x - len / 2, r = x + len / 2; g.block(l, top, r, top + 16, 'slab'); g.block(l, top - 11, l + 11, top, 'slab'); g.block(r - 11, top - 11, r, top, 'slab'); g.star(x, top - 24); }
  function pillar(x, top, hw) { g.block(x - hw, top, x + hw, g.gy(x) + 14); g.star(x, top - 24); }
  function thing(xa, xb, yy) { return g.piece(xa, 44, xb, yy, { floor: true, not: ['kicker', 'warp', 'catapult', 'bridge'] }); }                  // something that stands on the land

  function lastX() { return has.end ? g.stars[g.stars.length - 1].x : 1200; }

  function shaft() {                                // up to three galleries: right, left, right
    parts(['one', 'two', 'three', 'over'], first ? ['hole', 'step', 'left'] : ['hole']);
    var gal = [], w = g.rr(215, 250), k = (has.step ? 95 : 0) + (has.left ? 205 : 0) + (has.step || has.left ? 25 : 60), i, xl, xr, yy = low - g.rr(0, 30), side = first ? g.int(0, 1) : 1, top, pts = [], L = [], R = [], lp, rp;
    ['one', 'two', 'three'].forEach(function (q) { if (has[q]) { yy -= g.rr(104, 122); gal.push({ y: yy, w: g.rr(100, 120), left: (gal.length + side) % 2, id: q }); } });
    top = Math.min(y, gal.length ? yy - g.rr(130, 150) : y); gal.forEach(function (q) { w += q.w; (q.left ? L : R).push(q); });
    i = W - k - w - (has.hole ? 285 : 110); if (i < 0) return false; x0 = k + i * g.rr(0.1, 0.9); x1 = x0 + w; xl = L.reduce(function (s, q) { return s + q.w; }, x0); xr = R.reduce(function (s, q) { return s - q.w; }, x1);
    a = (xl + xr) / 2; lp = [[xl + 2, low], [xl, L.length ? L[0].y : top]]; rp = [[xr, low], [xr + 2, R.length ? R[0].y : top]];
    L.forEach(function (q, j) { xl -= q.w; q.x = xl; lp.push([xl + 2, q.y], [xl, L[j + 1] ? L[j + 1].y : top]); }); R.forEach(function (q, j) { q.x = xr; xr += q.w; rp.push([xr, q.y], [xr + 2, R[j + 1] ? R[j + 1].y : top]); });
    yy = top - g.rr(55, 80); pts = (has.step ? [[0, yy], [90, yy], [92, top]] : [[0, top]]).concat(lp.reverse(), rp); yy = top;
    if (has.hole) { i = x1 + g.rr(55, 70); k = i + g.rr(110, 125); yy = Math.min(690, top + g.rr(110, 190)); pts.push([i, top], [i + 2, yy], [k, yy], [k + 2, top + g.rr(-20, 50)]); }
    g.ground(pts.concat([[W, pts[pts.length - 1][1]]])); g.cliff(x1, top); y = top; var c = a, stars = {
      step: function () { g.star(45); }, left: function () { thing(has.step ? 97 : 20, x0 - 20, top); }, over: function () { plank(c + g.rr(-50, 50), top - g.rr(80, 130), g.rr(110, 160)); },
      floor: function () { g.star(c + g.rr(-60, 60)); }, hole: function () { g.star((i + k) / 2); }, end: function () { g.star(g.rr(Math.max(has.hole ? k + 45 : x1 + 100, 1050), 1160)); }
    };
    gal.forEach(function (q) { g.block(q.left ? q.x - 2 : q.x + 14, q.y - 112, q.left ? q.x + q.w - 14 : q.x + q.w + 4, q.y - 94); stars[q.id] = function () { g.star(q.left ? q.x + 38 : q.x + q.w - 36, q.y - 24, 'nook'); }; });
    g.feature('scene', x0 - 40, x1 + 40); if (first) g.ball(c + g.rr(-40, 40)); else g.ball(40);                    // 'scene': this much of the ground belongs to it and is not cut off when scenes are joined
    L = L.map(function (q) { return q.id; }); R = R.map(function (q) { return q.id; }); put(stars, (first ? ['one', 'two', 'three', 'left', 'step'] : L.reverse().concat(['floor'], R)).concat(['over', 'hole', 'end'])); a = 0;
    g.twist('blade', function () { return g.blade(c, low - (low - top) * g.rr(0.35, 0.6), 50); });
    if (!has.hole) { g.twist('spikes', function () { g.spike(x1 + 10, x1 + g.lerp(50, 80)); }); g.twist('patrol', function () { return g.guard(x1 + 14, lastX() - 45); }); }
  }
  function round() {                                // a pillar in it, a springboard on its side, a plank over it
    var w, k, i, c, x, yy; parts(['pillar', 'board', 'wall', 'over', 'tower'], first ? ['step', 'left'] : []);
    w = has.pillar ? g.rr(560, 640) : g.rr(490, 580); k = (has.step ? 95 : 0) + (has.left ? 205 : 0) + 25; i = W - k - w - (has.tower ? 215 : 150); if (i < 0) return false;
    h = Math.max(h, g.rr(330, 400)); y = low - h; x0 = k + i * g.rr(0.1, 0.9); x1 = x0 + w; c = x0 + w / 2; k = y - g.rr(55, 90);
    g.ground((has.step ? [[0, k], [90, k], [92, y]] : [[0, y]]).concat([[x0, y], [c, low, 's'], [x1, y, 's'], [W, y]])); a = has.wall ? g.rr(95, 140) : g.rr(60, 90); g.wall(x1, x1 + (has.wall ? 54 : 38), y - a);
    g.feature('scene', x0 - 40, x1 + 40); if (first) g.ball(c - g.rr(10, 50)); else g.ball(40);
    put({
      floor: function () { g.star(c); }, step: function () { g.star(45); }, left: function () { thing(has.step ? 97 : 20, x0 - 15, y); }, over: function () { plank(x0 + w * g.rr(0.35, 0.6), y - g.rr(90, 150), g.rr(120, 180)); },
      board: function () { yy = y + h * g.rr(0.35, 0.5); for (x = x0; g.gy(x) < yy; x += 4); g.block(x - 20, yy, x + g.rr(80, 100), yy + 18); g.star(x + 50, yy - 24); },
      pillar: function () { pillar(c + w * g.rr(0.16, 0.2), y + h * g.rr(0.05, 0.3), g.rr(25, 31)); }, wall: function () { g.star(x1 + 27, y - a - 24); }, tower: function () { x = g.rr(1100, 1140); pillar(x, y - g.rr(170, 250), 31); },
      end: function () { if (has.tower) g.star(x1 + 100); else g.star(g.rr(Math.max(x1 + 95, 1060), 1160)); }
    }, (first ? ['pillar', 'board', 'left', 'step', 'over'] : ['over', 'board', 'floor', 'pillar']).concat(['wall', 'end', 'tower']));
    g.twist('blade', function () { return has.over ? false : g.blade(c - 40, y + g.rr(-10, 60), 74); }); g.twist('patrol', function () { return has.tower ? false : g.guard(x1 + 60, lastX() - 45); }); g.twist('spikes', function () { if (has.tower || has.end && lastX() < x1 + 190) return false; g.spike(x1 + 62, x1 + 112); });
  }
  function crater() {                               // a mountain with a second, smaller crater on its flank
    var w = g.rr(300, 330), c, c2, xa, y2, x, yy, i, pts, flank; if (n === 2 && first && last) { has.cave = true; some(1, ['over', 'wall', 'rock', 'end']); } else parts(['over', 'cave', 'rock'], first ? ['wall', 'second', 'step', 'left'] : ['wall', 'second', 'step']);
    x0 = g.rr(150, 190); x1 = x0 + w; c = x0 + w / 2; h = g.lerp(150, 220); y = g.rr(220, 270); x = x1 + 40; yy = y;
    pts = [[0, y + 190], [70, y + 190], [x0 - 30, y, 's'], [x0, y], [c - 40, y + h, 's'], [c + 40, y + h], [x1, y, 's'], [x, y]];
    flank = {                                       // what the way down on the right leads over
      terrace: function () { xa = x + g.rr(58, 75); y2 = yy = Math.min(yy + g.rr(130, 165), low - 120); x = xa + g.rr(105, 120); pts.push([xa, yy, 's'], [x, yy]); },
      cone: function () { c2 = x + g.rr(125, 135) + (yy === y ? 25 : 0); yy += yy === y ? g.rr(70, 130) : g.rr(-40, 30); var d = yy + g.rr(80, 100); x = c2 + 85; pts.push([c2 - 85, yy, 's'], [c2 - 70, yy], [c2 - 26, d, 's'], [c2 + 26, d], [c2 + 70, yy, 's'], [x, yy]); }
    };
    if (g.chance(0.5)) { flank.terrace(); if (has.second || g.chance(0.6)) flank.cone(); } else { flank.cone(); if (has.cave || g.chance(0.5)) flank.terrace(); }
    c2 = c2 || x - 20; if (has.step) { i = Math.min(low - 110, yy + g.rr(110, 150)); if (x > 990 || i < yy + 70) return false; pts.push([1005, i, 's'], [1085, i]); } g.ground(pts.concat([[Math.max(1125, x + 90), low, 's'], [W, low]]));
    a = has.wall ? g.rr(85, 105) : g.rr(70, 105); g.wall(x1 - 4, x1 + (has.wall ? 46 : 28), y - a); if (has.cave) g.block(xa - 62, y2 - 112, xa + 64, y2 - 94);
    g.feature('scene', x0 - 60, x1 + 50); if (first) g.ball(c + g.rr(-10, 10)); else g.ball(35);
    put({
      floor: function () { g.star(c); }, left: function () { g.star(36); }, over: function () { plank(c + g.rr(-30, 30), y - g.rr(95, 125), g.rr(110, 150)); }, wall: function () { g.star(x1 + 21, y - a - 24); }, cave: function () { g.star(xa + 24, y2 - 24, 'nook'); },
      second: function () { g.star(c2); }, rock: function () { plank(g.rr(Math.min(x + 25, 1100), 1110), yy - g.rr(120, 190), g.rr(100, 130)); }, step: function () { g.star(1048); }, end: function () { g.star(g.rr(1145, 1165)); }
    }, ['floor', 'left', 'over', 'wall', 'cave', 'second', 'rock', 'step', 'end']);
    g.twist('blade', function () { return has.rock ? false : g.blade(c2 + 10, g.gy(c2 - 78) - g.rr(70, 100), 74); }); g.twist('ice', function () { g.ice(x1 + 40, 1130); }); g.twist('curtain', function () { return has.over ? false : g.curtain(x1 + 20, y - a - g.lerp(110, 84)); });
  }
  function ledges() {                               // up one shaft, later down a second one; when the scene follows another one, only down and out
    var up = first ? n > 3 ? 3 : g.int(2, 3) : 0, down = !first || n > 3, w = g.rr(235, 275), top = down ? g.rr(190, 260) : 735 - g.rr(112, 130) * (up + 1), dy = (735 - top) / (up + 1), t = g.rr(290, 340), y2 = 735 - g.rr(0, 50), y3 = Math.min(y2 - 170, top + g.rr(180, 300)), xr, xs, i, yy, stars = {}, pts;
    if (!first && (n > 1 || !last)) has[g.pick(['down1', 'down2', 'bottom'])] = true; if (last || first && (!down || n < 2)) has.end = true;
    if (up) { some(Math.min(2, n - 1), ['up1', 'up2'].concat(up > 2 ? ['up3'] : [])); some(n - Object.keys(has).length, down ? ['ridge', 'down1', 'down2', 'bottom', 'thing'] : ['left', 'over', 'thing']); } else some(n - Object.keys(has).length, ['down1', 'down2', 'bottom', 'thing'].filter(function (k) { return !has[k]; }));
    x0 = down ? g.rr(95, 130) : g.rr(110, has.thing ? 600 : 780); x1 = up ? x0 + w : x0; xr = up ? x1 + g.rr(95, 130) : g.rr(180, 260); xs = xr + t; yy = top + g.rr(0, 40);
    pts = up ? [[0, yy], [x0, yy], [x0 + 2, 735], [x1, 735], [x1 + 2, top]] : [[0, top]]; g.ground(pts.concat(down ? [[xr, top], [xr + 2, y2], [xs, y2], [xs + 2, y3], [W, y3]] : [[W, top]]));
    if (up) { g.cliff(x1, top); g.ball(x0 + w / 2 + g.rr(-50, 50)); } else { g.feature('scene', xr - 40, xs + 40); g.ball(40); }
    for (i = 1; i <= up; i++) (function (yy, right) { g.block(right ? x1 - w * 0.47 : x0 - 2, yy, right ? x1 + 4 : x0 + w * 0.47, yy + 18); stars['up' + i] = function () { g.star(right ? x1 - w * 0.2 : x0 + w * 0.2, yy - 24); }; })(735 - i * dy, (up - i) % 2);
    if (down) { dy = (y2 - top) / 3; g.block(xr - 2, top + dy, xr + t * 0.42, top + dy + 18); yy = Math.max(top + 2 * dy, y3 + 60); g.block(xs - t * 0.42, yy, xs + 4, yy + 18); }
    stars.left = function () { g.star(x0 > 300 ? g.rr(50, x0 - 160) : 45); }; stars.over = function () { plank(x0 + w / 2 + g.rr(-30, 30), top - g.rr(80, 120), g.rr(110, 150)); }; stars.ridge = function () { g.star((x1 + xr) / 2); };
    stars.down1 = function () { g.star(xr + t * 0.18, top + dy - 24); }; stars.down2 = function () { g.star(xs - t * 0.18, yy - 24); }; stars.bottom = function () { g.star(xr + 45); };
    stars.thing = function () { thing(down ? xs + 40 : x1 + 60, has.end ? 1110 : 1185, down ? y3 : top); }; stars.end = function () { g.star(has.thing || x1 > 900 ? 1160 : g.rr(Math.max((down ? xs : x1) + 110, 1000), 1150)); };
    put(stars, ['up1', 'up2', 'up3', 'left', 'over', 'ridge', 'down1', 'down2', 'bottom', 'thing', 'end']);
    if (!has.thing) { g.twist('patrol', function () { return g.guard((down ? xs : x1) + 14, lastX() - 45); }); g.twist('spikes', function () { var e = down ? xs : x1; if (lastX() < e + 160) return false; g.spike(e + 10, e + 60); }); }
    if (down) g.twist('blade', function () { return g.blade(xr + t * 0.6, y2 - 70, 50); });
  }
  if (n > 1 || g.level > 15) return { shaft: shaft, round: round, crater: crater, ledges: ledges }[v]();

  var c = g.rr(330, 720), w = g.lerp(330, 220), y2 = y + g.rr(-60, 60);                            // the first levels: one star
  if (v === 'round') {
    w = g.rr(440, 520); x0 = c - w / 2; x1 = c + w / 2; a = g.lerp(36, 90); g.ground([[0, y], [x0, y], [c, low, 's'], [x1, y, 's'], [W, y]]); g.wall(x1, x1 + 40, y - a); g.ball(c - g.rr(20, 60)); g.star(g.rr(x1 + 110, 1140));
  } else if (v === 'crater') {                      // on top of a mountain
    c = g.rr(520, 640); w = 350; x0 = c - w / 2; x1 = c + w / 2; h = g.lerp(110, 210); y = g.rr(260, 360);
    g.ground([[0, low], [60, low], [x0 - 40, y, 's'], [x0, y], [c - 40, y + h, 's'], [c + 40, y + h], [x1, y, 's'], [x1 + 40, y], [1130, low, 's'], [W, low]]); g.ball(c + g.rr(-10, 10));
    g.spike(12, 70); g.star(g.rr(1130, 1155)); a = g.lerp(26, 90); g.wall(x1 + 4, x1 + 34, y - a);              // the other side is the wrong one
  } else {
    x0 = c - w / 2; x1 = c + w / 2; g.ground([[0, y2], [x0, y2], [x0 + 2, low], [x1, low], [x1 + 2, y], [W, y]]); g.cliff(x1, y); g.ball(c + g.rr(-50, 50)); g.star(g.rr(x1 + 100, 1140));
    if (v === 'ledges') { g.block(x1 - w * 0.5, y + h * 0.3, x1 + 4, y + h * 0.3 + 20); g.block(x0 - 2, y + h * 0.66, x0 + w * 0.5, y + h * 0.66 + 20); }
    else { g.twist('cover', function () { g.block(x1 - w * 0.55, y - 22, x1 + 4, y); a = 22; }); g.twist('blade', function () { return g.blade(c, y + 70, 56); }); }
    g.twist('spikes', function () { if (g.stars[g.stars.length - 1].x < x1 + 140) return false; g.spike(x1 + 10, x1 + g.lerp(50, 80)); });
  }
  g.twist('dominoes', function () { if (v === 'crater' || g.stars[g.stars.length - 1].x < x1 + 240) return false; g.dominoes(x1 + 60, 4); });
  g.twist('patrol', function () { return v === 'crater' ? false : g.guard(x1 + 44, g.stars[g.stars.length - 1].x - 45); });
} });

/* a run-up on ice, then a jump over a gap. The first star hangs where a ball comes past: a slow one or (more often) one that was pressed on the way down. ring: pillars in the gap; kick: a hill to land on */
DP.kind({ id: 'ski', fam: 'cross', min: 8, build: function (g) {
  var v = g.variant(['flat', 'kick', ['ring', 12]]), n = g.n, yt = g.rr(140, 220), yb = g.rr(540, 640), xb = g.rr(400, 500), xk = xb + g.rr(70, 120), yk = v === 'flat' ? yb : yb - g.rr(26, 44), gap = v === 'flat' ? g.lerp(220, 420) : g.lerp(390, 500), yl = yk - g.lerp(-10, 110), xl = Math.min(1060, xk + gap);
  function some(k, list) { while (k-- > 0 && list.length) has[list.splice(g.int(0, list.length - 1), 1)[0]] = true; }                             // which of its parts this map has
  function plank(x, top, len) { var l = x - len / 2, r = x + len / 2; g.block(l, top, r, top + 16, 'slab'); g.block(l, top - 11, l + 11, top, 'slab'); g.block(r - 11, top - 11, r, top, 'slab'); g.star(x, top - 24); }
  var has = {}, other = g.chance(0.5), drop, up, vx, fast, i, x, y, x2, low, pts, posts, slow;                    // slow: how far a ball has fallen that nobody pressed, where the ledge on the other side begins
  if (n > 1 || g.level > 15) {
    drop = v === 'kick' ? g.rr(240, 290) : g.rr(240, 350); yt = g.rr(130, 210); yb = yt + drop; xb = 80 + drop * g.rr(1.02, 1.12); up = v === 'flat' ? 0 : v === 'kick' ? g.rr(0.4, 0.58) : g.rr(0.15, 0.35); x = v === 'flat' ? g.rr(50, 80) : 108; xk = xb + x; yk = yb - Math.tan(up) * x / 2;
    pts = [[0, yt], [80, yt + 6], [xb, yb, 's']]; for (i = 1; i < 6; i++) pts.push([xb + x * i / 5, yb - Math.tan(up) * x * i * i / 50]);
    other = v === 'kick' ? other ? 'lift' : 'bottom' : other ? 'post2' : 'thing'; if (n > 1 || g.last === false) has.arc = true; if (v === 'ring' && n > 2) has.post = true;
    if (g.last !== false) some(n > Object.keys(has).length ? 1 : 0, { flat: ['high', 'thing'], kick: ['high', 'post'], ring: n > 2 ? ['high', 'far', 'end', other] : ['high', 'post'] }[v]);                      // one on the other side, that nobody gets by pressing alone
    some(n - Object.keys(has).length, ['under', 'high'].concat({ flat: ['thing', 'far', 'end'], kick: ['post', other], ring: ['post', 'far', 'end', other] }[v]).filter(function (k) { return !has[k]; }));
    if (Object.keys(has).length > n) return false; posts = has.post2 ? 2 : v === 'ring' ? 1 : 0;
    fast = g.chance(0.65); vx = (fast ? 12.3 - 4.4 * up : 6.4 + drop / 80 - 2.6 * up) * Math.cos(0.9 * up);                          // speed at the end of the ramp in m/s, measured
    gap = v === 'ring' ? posts * g.rr(170, 190) + g.rr(200, 230) : v === 'kick' ? g.rr(300, 345) : has.under && has.far ? g.rr(390, 420) : g.rr(320, 400); xl = xk + gap; slow = (gap - 90) * (gap - 90) / (6 * Math.pow(6.4 + drop / 80, 2)) - 15; yl = v === 'kick' ? yk + g.rr(0, 40) : yk - g.rr(-10, 90); if (has.far && !posts) yl = Math.min(yl, yk + slow - g.rr(110, 130)); low = v === 'kick' ? 715 : yl; x2 = 1200;
    if (v === 'kick') { x2 = xl + g.rr(230, 260); pts.push([xl, yl], [xl + 60, yl + 6], [xl + 165, low, 's'], [x2, low], [x2 + 90, low - g.rr(70, 150), 's'], [Math.max(W, x2 + 90), 0]); pts[pts.length - 1][1] = pts[pts.length - 2][1]; }
    else pts.push([xl, yl], [W, yl]);
    g.ground(pts); g.feature('scene', 40, xk); g.pit(xk, xl); g.ice(70, xk); g.ball(g.rr(40, 60));                   // 'scene': the run-up is not cut off when scenes are joined
    if (has.arc) { x = fast ? Math.min(g.rr(210, 280), has.far ? gap - 190 : 280) : has.under ? 180 : g.rr(130, 190); if (posts) x = g.rr(90, 110); g.star(xk + x, yk - 15 - Math.tan(0.9 * up) * x + x * x / (6 * vx * vx), 'jump', { from: [xk - 6, yk + 2] }); }
    if (has.under) { y = yk + (posts ? g.rr(145, 170) : g.rr(110, 150)); g.block(xk - 4, y, xk + 92, y + 24); g.star(xk + 58, y - 24); }
    if (v === 'ring') for (i = 1; i <= posts; i++) { x = xk + (gap - 30) * i / (posts + 1) + 50; y = Math.min(yk, yl) - g.rr(40, 80) - (i === posts ? g.lerp(40, 130) : 0); g.block(x - 27, y, x + 27, DEEP); if (i === 1 ? has.post : has.post2) g.star(x, y - 24); }
    if (has.far) { y = posts ? yl + g.rr(110, 150) : yk + slow - g.rr(45, 55); g.block(xl - 92, y, xl + 4, y + 24); g.star(xl - 50, y - 24); }
    if (has.high) plank(has.thing || has.lift ? xl - g.rr(50, 140) : v === 'kick' ? g.rr(xl - 60, xl + 120) : g.rr(xl - 100, Math.max(xl, 1100)), Math.max(110, Math.min(yl, yk) - g.rr(200, 290)), g.rr(110, 160));
    if (v === 'kick') {
      if (has.bottom) g.star((xl + 165 + x2) / 2);
      if (has.lift) { x = (x2 - xl) / 2 - 20; y = yl - g.rr(140, 190); g.mover((xl + x2) / 2 + 40, y, 48, x, 0, g.lerp(0.7, 1.05), g.rr(0, 6.28)); g.star((xl + x2) / 2 + 40 + g.pick([-0.8, 0, 0.8]) * x, y - 40, 'glide'); }
      if (has.post) { y = low - g.rr(310, 390); g.block(1129, y, 1183, Math.max(g.gy(1129), g.gy(1183)) + 10); g.star(1156, y - 24); }
    } else if (has.thing && !g.piece(xl + 60, 50, has.end ? 1085 : 1190, yl, { floor: true, not: ['kicker', 'warp', 'catapult'] })) return false;
    if (has.end) g.star(1160);
    g.twist('gust', function () { return posts ? false : g.gust(xk + 120, yk - 230, xl - 20, yk - 40); }); g.twist('curtain', function () { return posts ? false : g.curtain(xl - g.rr(0, 60), Math.min(yk, yl) - g.lerp(150, 110)); });
    g.twist('spikes', function () { if (has.thing || v === 'kick') return false; g.spike(xl + 10, xl + 60); }); g.twist('patrol', function () { return has.thing || v === 'kick' ? false : g.guard(xl + 4, has.end ? 1115 : 1190); });
    return;
  }
  g.ground([[0, yt], [80, yt + 6], [xb, yb, 's'], [xk, yk], [xl, yl], [W, yl]]); g.pit(xk, xl); g.ice(70, xk); g.ball(g.rr(40, 70));
  if (v === 'ring') { x = (xk + xl) / 2; y = Math.min(yk, yl) - g.lerp(60, 170); g.block(x - 20, y, x + 20, DEEP); }
  g.star(g.rr(Math.min(1130, xl + 60), 1150));
  g.twist('gust', function () { if (v === 'ring') return false; return g.gust(xk + 20, yk - 210, xl - 20, yk - 20); });
  g.twist('curtain', function () { if (v === 'ring') return false; return g.curtain((xk + xl) / 2, Math.min(yk, yl) - g.lerp(130, 90)); });
  g.twist('blade', function () { if (v === 'ring') return false; return g.blade((xk + xl) / 2, Math.min(yk, yl) - 80); });
  g.twist('spikes', function () { if (g.stars[g.stars.length - 1].x < xl + 100) return false; g.spike(xl + 8, xl + 50); });
  g.twist('patrol', function () { return g.guard(xl + 4, g.stars[g.stars.length - 1].x - 45); });
} });

/* from peak to peak, spikes between them. two: a valley with a needle of rock; valley: humps between the spikes; three: a third peak. Terraces, a cave and a plank on the way */
DP.kind({ id: 'peaks', fam: 'cross', min: 9, build: function (g) {
  var v = g.variant(['two', ['valley', 10], ['three', 14]]), n = g.n, first = g.first !== false, low = g.rr(650, 710), y0 = g.rr(300, 450), x0 = g.rr(110, 220), y1 = y0 + g.lerp(70, -90), xv, x1, m, hm, has = {}, pts, xa, xb, y, i, x, a, b, y2, spikes = [], top = g.chance(0.6) ? 'peak' : 'end';
  function some(k, list) { while (k-- > 0 && list.length) has[list.splice(g.int(0, list.length - 1), 1)[0]] = true; }                             // which of its parts this map has
  function plank(px, top, len) { var l = px - len / 2, r = px + len / 2; g.block(l, top, r, top + 16, 'slab'); g.block(l, top - 11, l + 11, top, 'slab'); g.block(r - 11, top - 11, r, top, 'slab'); g.star(px, top - 24); }
  function valley(from, to, parts) {                // spikes from one side to the other, with gaps for what stands between them
    var at = from; parts.sort(function (p, q) { return p[0] - q[0]; }).concat([[to, to]]).forEach(function (p) { if (p[0] - at > 24) spikes.push([at, p[0]]); at = p[1]; });
  }
  if (n > 1 || g.level > 15) {
    m = { two: 'needle', valley: 'hump', three: 'mid' }[v]; if (v === 'three') x0 = Math.min(x0, g.rr(120, 160));
    if (g.last !== false) has[top] = true; if (n > 2 || g.chance(0.5)) some(n > Object.keys(has).length ? 1 : 0, [m]);                      // on the other side, and in the middle
    some(n - Object.keys(has).length, [m, 'over', 'cave', { two: 'shelf', valley: 'shelf', three: 'needle' }[v], v === 'valley' ? 'hump2' : top].concat(first && x0 > 165 ? ['left'] : []).filter(function (k) { return !has[k]; }));
    y0 = g.rr(270, 400); y1 = g.rr(170, 290); y2 = y1 + g.rr(150, 200); low = g.rr(670, 715); m = x0 + (has.cave ? 190 : 0) + 350 + (has.shelf ? 220 : 150); x1 = Math.max(m, g.rr(800, 1010)); pts = [[0, y0 + g.rr(100, 150)], [40, 0], [x0, y0, 's']]; pts[1][1] = pts[0][1]; xa = x0;
    if (has.cave) { xa = x0 + 75; y = y0 + g.rr(125, 160); pts.push([x0 + 80, y, 's'], [x0 + 190, y]); g.block(x0 + 24, y - 114, x0 + 150, y - 96); a = [x0 + 112, y - 24]; xa = x0 + 190; }
    if (v === 'three') {
      x = x1 = g.rr(1000, 1045); m = xa + 230 + Math.max(40, Math.min(g.rr(50, 120), x - xa - 610)); hm = g.rr(260, 420); pts.push([xa + 110, low, 's'], [m - 120, low], [m, hm, 's'], [m + 120, low, 's'], [x - 140, low], [x, y1, 's'], [1140, y1 + g.rr(50, 80), 's'], [W, 0]);
      valley(xa + 104, m - 114, []); b = (m + x - 20) / 2; valley(m + 114, x - 134, has.needle ? [[b - 30, b + 30]] : []);
    } else {
      xb = x1 - (has.shelf ? 220 : 150); pts.push([xa + 120, low, 's']); 
      if (v === 'valley') { m = has.hump2 ? xa + 120 + (xb - xa - 120) * 0.3 : (xa + 120 + xb) / 2; b = xa + 120 + (xb - xa - 120) * 0.72; hm = g.lerp(70, 130); i = low - hm - g.rr(40, 100); pts.push([m - 50, low], [m - 26, low - hm, 's'], [m + 26, low - hm], [m + 50, low, 's']); if (has.hump2) pts.push([b - 50, low], [b - 26, i, 's'], [b + 26, i], [b + 50, low, 's']); valley(xa + 114, xb + 4, [[m - 50, m + 50]].concat(has.hump2 ? [[b - 50, b + 50]] : [])); }
      else { m = (xa + 120 + xb) / 2 + g.rr(-40, 40); valley(xa + 114, xb + 4, has.needle ? [[m - 30, m + 30]] : []); }
      pts.push([xb, low]); if (has.shelf) pts.push([x1 - 150, y2 + 20, 's'], [x1 - 60, y2 + 20]); pts.push([x1, y1, 's'], [1130, y1 + g.rr(120, 220), 's'], [W, 0]);
    }
    pts[pts.length - 1][1] = pts[pts.length - 2][1];
    g.ground(pts); g.feature('scene', x0 - 50, x0 + 50); g.ball(x0 + 14); spikes.forEach(function (s) { g.spike(s[0], s[1]); });
    if (has.left) g.star(36); if (a) g.star(a[0], a[1], 'nook');
    if (v === 'two' && has.needle) { y = low - g.rr(170, 300); g.block(m - 27, y, m + 27, low + 10); g.star(m, y - 24); }
    if (v === 'valley') { if (has.hump) g.star(m); if (has.hump2) g.star(b); } if (v === 'three') { if (has.mid) g.star(m); if (has.needle) { y = low - g.rr(150, 260); g.block(b - 27, y, b + 27, low + 10); g.star(b, y - 24); } }
    if (has.over) plank(v === 'three' ? (m + x1) / 2 : m + g.rr(-60, 60), Math.min(y0, y1) - g.rr(-30, 40), g.rr(110, 160)); if (has.shelf) g.star(x1 - 108);
    if (has.peak) g.star(x1); if (has.end) g.star(1164);
    g.twist('blade', function () { return v === 'three' ? g.blade((x0 + m) / 2, y0 + 40) : g.blade((xa + m) / 2 + 20, low - g.rr(230, 300)); }); g.twist('ice', function () { g.ice(x0 + 30, 1000); }); g.twist('curtain', function () { return g.curtain(v === 'three' ? (m + x1) / 2 : (m + x1) / 2 - 40, Math.min(y0, y1) + g.rr(20, 80)); });
    return;
  }
  if (v === 'three') {
    x1 = g.rr(560, 640); xv = (x0 + 30 + x1) / 2; m = (x1 + 1050) / 2; hm = y1 + g.rr(-30, 60);
    g.ground([[0, y0 + 70], [x0, y0, 's'], [xv - 40, low, 's'], [xv + 40, low], [x1, hm, 's'], [m - 40, low, 's'], [m + 40, low], [1050, y1, 's'], [W, y1 + 60, 's']]); g.spike(xv - 44, xv + 44); g.spike(m - 44, m + 44);
    g.star(1050); y1 = hm;
  } else {
    x1 = g.rr(860, 1040); xv = (x0 + x1) / 2; m = v === 'valley' ? g.lerp(170, 130) : g.lerp(60, 150); hm = g.lerp(40, 130);
    g.ground([[0, y0 + 60], [x0, y0, 's'], [xv - m, low, 's']].concat(v === 'two' ? [] : [[xv - 50, low], [xv - 24, low - hm, 's'], [xv + 24, low - hm], [xv + 50, low, 's']], [[xv + m, low], [x1, y1, 's'], [W, y1 + 80, 's']]));
    if (v === 'two') { g.spike(xv - m, xv + m); g.star(x1); } else { g.spike(xv - m, xv - 52); g.spike(xv + 52, xv + m); g.star(xv); }         // valley: the star stands on a hump between the spikes
  }
  g.ball(x0 + 16);
  g.twist('blade', function () { return g.blade(v === 'valley' ? xv - 130 : xv, v === 'valley' ? low - hm - 110 : (y0 + y1) / 2 - 20); });
  g.twist('ice', function () { g.ice(x0 + 30, 1000); }); g.twist('curtain', function () { if (v === 'three') return false; return g.curtain(xv + (v === 'valley' ? -90 : 0), Math.max(y0, y1) + 20); });
} });

})();
