/* Doodle - kinds of maps in the open: hills, ravines, a ridge, a rope.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* the classic: down a hill, then one thing in the way; with more stars what stands there grows: two pits and an island, a yard between two blocks, a cliff with a cave, a rolling landscape */
DP.kind({ id: 'hill', fam: 'cross', min: 1, build: function (g) {
  var v = g.variant(['pit', 'wall', 'step', ['knoll', 4]]), top = g.rr(230, 400), low = g.rr(570, 680), x = g.rr(150, 290), xe = x + Math.min(420, (low - top) * g.rr(1, 1.7)), pts = [[0, top - g.rr(10, 40)], [x, top], [xe, low, 's']], h, a, b, n = g.n;
  if (n > 1 || g.level > 15) return more();
  if (v === 'pit') {
    b = g.lerp(145, 330) * g.rr(0.95, 1.1); a = g.rr(xe + 50, 1070 - b); b += a;
    g.ground(pts.concat([[W, low]])); g.pit(a, b); g.star(g.rr(b + 60, 1150));
    g.twist('spikes', function () { if (g.stars[0].x < b + 130) return false; g.spike(b + 12, b + g.lerp(50, 80)); });
    g.twist('lid', function () { return g.lid(a - 40, b + 40, low - g.lerp(110, 84)); });
    g.twist('blade', function () { return g.blade((a + b) / 2, low - 70); }); g.twist('patrol', function () { return g.guard(b + 4, g.stars[0].x - 45); });
  } else if (v === 'wall') {
    h = g.lerp(42, 175) * g.rr(0.95, 1.1); a = g.rr(xe + h * 1.2 + 30, 990); b = a + g.rr(44, 90);
    g.ground(pts.concat([[W, low]])); g.wall(a, b, low - h); g.star(g.rr(b + 70, 1150));
    g.twist('spikes', function () { if (g.stars[0].x < b + 130) return false; g.spike(b + 10, b + g.lerp(50, 80)); });
    g.twist('lid', function () { return g.lid(a - 50, b + 50, low - h - g.lerp(90, 66)); }); g.twist('patrol', function () { return g.guard(b + 4, g.stars[0].x - 45); });
  } else if (v === 'step') {
    h = g.lerp(42, 190) * g.rr(0.95, 1.1); a = g.rr(xe + h * 1.2 + 30, 1000);
    g.ground(pts.concat(g.ledge(a, low, low - h))); g.cliff(a, low - h); g.goal();
    g.twist('spikes', function () { g.spike(a - g.lerp(50, 90), a - 6); });
    g.twist('patrol', function () { return g.guard(g.flat[0], g.flat[1]); }); g.twist('crates', function () { g.crates(a + 20, 1, 3); });
  } else {
    h = g.lerp(10, 170) * g.rr(0.9, 1.1); a = Math.min(1060, xe + g.rr(180, 320));
    b = g.lerp(12, 80); g.ground(pts.concat([[a - 2, top - h + b, 's'], [a, top - h], [W, top - h]])); g.star(g.rr(a + 20, 1150));
  }
  g.ball(g.rr(50, 90)); g.twist('ice', function () { g.ice(x, xe); });

  function more() {
    var high = n > 4 || n > 3 && v !== 'pit' && v !== 'wall' || n > 2 && g.chance(0.3), k = n - (high ? 1 : 0), w, w2, c, d, y, y2, r, i;         // high: one thing hangs in the air beside the hill; k: stars that are left for the way down there
    top = g.rr(250, 380); low = g.rr(600, 690); x = g.rr(110, 180); xe = x + Math.min(320, (low - top) * g.rr(0.75, 1.1)); pts = v === 'knoll' || high ? [[0, top - g.rr(20, 40)], [62, top + 8, 's'], [x, top, 's'], [xe, low, 's']] : [[0, top - g.rr(10, 30)], [x, top], [xe, low, 's']];      // it lies in a hollow on top of the hill, where rolling down would be wrong
    if (v === 'pit') {                              // an island between two pits, something in each of them
      d = k > 2 || g.chance(0.5); w = d ? g.rr(150, 200) : g.lerp(170, 300); a = xe + g.rr(20, 60); b = a + w; y = low + (d ? g.rr(-110, 40) : 0); c = b + (d ? g.rr(96, 150) : 0); w2 = d ? g.rr(150, 200) : 0; y2 = d ? low - g.rr(0, 150) : low - g.rr(90, 180);
      g.ground(pts.concat(d ? [[a, low], [b, y], [c, y], [c + w2, y2], [W, y2]] : [[a, low], [b, y2], [W, y2]])); start();
      r = d ? [0, 1, 2, 3] : [0, 3]; while (r.length > k) r.splice(k > 2 ? g.pick([0, 2]) : g.int(0, r.length - 2), 1);
      hole(a, b, r.indexOf(0) >= 0); if (d) { if (r.indexOf(1) >= 0) post(b, c, y); hole(c, c + w2, r.indexOf(2) >= 0); } beyond((d ? c + w2 : b) + 14, y2);
    } else if (v === 'wall') {                      // on a block, in the yard between two of them, on the other one, behind it
      a = xe + g.rr(70, 130); w = g.rr(60, 100); h = (n < 3 ? g.lerp(110, 190) : g.lerp(70, 150)) * g.rr(0.9, 1.1); d = k > 2; b = a + w + g.rr(130, 180); w2 = g.rr(60, 110); h = [h, h * g.rr(0.7, 1.7)]; if (!d) b = a - w2;
      g.ground(pts.concat([[W, low]])); start(); g.wall(a, a + w, low - h[0]); if (d) g.wall(b, b + w2, low - h[1]);
      r = d ? [0, 1, 2, 3] : [0, 3]; if (r.length > k) r.splice(g.int(0, 2), 1);
      if (r.indexOf(0) >= 0) nest(a, a + w, low - h[0]); if (r.indexOf(1) >= 0) g.spot((a + w + b) / 2, low - 24); if (r.indexOf(2) >= 0) nest(b, b + w2, low - h[1]); beyond((d ? b + w2 : a + w) + 60, low);
      g.twist('lid', function () { return d && g.lid(a + w - 10, b + 10, low - Math.max(h[0], h[1]) - 90); });
    } else if (v === 'step') {                      // a cliff: the cave at its foot, a shelf half way up, the top
      h = Math.max(k > 2 ? 250 : 200, g.lerp(140, 300) * g.rr(0.9, 1.1)); if (low - h < 230) h = low - 230; a = xe + g.rr(280, 340); y = low - h;
      for (i = 0; i < 9; i++) { c = g.ledge(a, low, y); if (k < 4 || g.flat[1] - g.flat[0] > 150) break; } g.ground(pts.concat(c)); start(); g.cliff(a, y); c = g.rr(98, 110); w = g.rr(120, 160); i = a - w - 24;
      r = g.pick(['sill', 'pit', 'spikes']); if (r === 'sill') g.sill(i - 56, low, g.rr(44, 70)); else if (r === 'pit') g.pit(xe + 10, i); else g.spike(i - g.rr(80, 110), i);                 // the ball does not roll into the cave by itself
      if (k > 1 || g.chance(0.5)) { g.block(a - w, low - c - 16, a + 4, low - c); g.spot(a - 40, low - 24, 'nook'); } else g.spot(a - g.rr(40, 90), low - 24, 'stand');
      if (k > 2) { i = (low - c - 16 + y) / 2 + 10; g.block(a - 74, i, a + 4, i + 16); g.block(a - 74, i - 16, a - 63, i + 4); g.spot(a - 34, i - 24); }
      if (k > 3) nest(g.flat[0] + 30, Math.min(g.flat[1], g.flat[0] + 110), y); g.goal();
    } else {                                        // hills and hollows
      d = k > 2; w = d ? Math.min(g.rr(168, 186), (1125 - xe) / (k > 3 ? 4 : 3)) : g.rr(180, 230); a = xe + w; y = n < 3 || g.chance(0.5) ? top - g.rr(-10, 60) : low - g.rr(90, 210); b = a + w; y2 = low - g.rr(-20, 60); c = b + w; h = low - g.rr(110, 280); r = g.pick(['spring', 'hollow', 'roof', 'pit']);
      pts = pts.concat([[a - 34, y, 's'], [a, y + 9, 's'], [a + 34, y, 's'], [b - 46, y2, 's'], [b, y2 + (r === 'spring' || r === 'pit' ? 0 : 8), 's'], [b + 46, y2, 's']], d ? [[c - 34, h, 's'], [c, h + 9, 's'], [c + 34, h, 's']].concat(k > 3 ? [[Math.min(c + w, 1140), Math.min(700, h + 130), 's'], [W, Math.min(700, h + 130) - 40, 's']] : [[W, h]]) : [[c - 20, h, 's'], [W, h]]);
      g.ground(pts); start(); g.spot(a, y - 15);
      if (r === 'spring') { g.spring(b, y2); g.spot(b, y2 - g.rr(200, 240), 'spring'); } else if (r === 'pit') { g.pit(b - 40, b + 40); g.slab(b, y2 - g.rr(60, 100), 100, 0); g.spot(b, g.boxes[g.boxes.length - 1].cy - 33); }
      else { if (r === 'roof') g.slab(b, y2 - 134, 110, g.rr(-0.14, 0.14)); g.spot(b, y2 - 16); }
      if (d) g.spot(c, h - 15); if (k > 3) g.spot(Math.min(c + w, 1140)); if (!d && k > 1 && g.chance(0.3)) g.spot(c + 60, h - 24);
      g.twist('blade', function () { return g.blade((a + b) / 2, (y + y2) / 2 - 90, 60); });
    }
    g.twist('ice', function () { g.ice(x, xe); });
    function start() { g.ball(v === 'knoll' || high ? 62 : g.rr(50, 80)); if (high && !g.piece(x + 110, 70, x + 380, Math.min(top + 30, 330), { not: ['glider', 'chute', 'curl'] })) g.spot(x + 230, 150); }
    function hole(l, r2, star) {                    // a pit with a trampoline, wind from below, or a plank over it
      var how = g.pick(['bounce', 'jet', 'plank']), rim = Math.min(g.gy(l), g.gy(r2)), m = (l + r2) / 2; if (!star) how = l === a ? '' : g.pick(['', 'jet']); g.pit(l, r2, how === 'plank' ? undefined : how); if (!star) return;
      if (how === 'bounce') g.spot(m, Math.max(g.gy(l), g.gy(r2)) - g.rr(30, 100), how); else if (how === 'jet') g.spot(m, Math.max(g.gy(l), g.gy(r2)) - g.rr(60, 100), 'updraft'); else { rim -= g.rr(30, 100); g.slab(m, rim, Math.min(90, r2 - l - 80), 0); g.spot(m, rim - 33); }
    }
    function nest(l, r2, t) { if (r2 - l > 84 && g.chance(0.5)) { g.block(l, t - 24, l + 13, t + 4); g.block(r2 - 13, t - 24, r2, t + 4); } g.spot((l + r2) / 2, t - 24); }
    function post(l, r2, t) { if (g.chance(0.5)) return nest(l, r2, t); var e = t - g.rr(40, 90), m = (l + r2) / 2; g.block(m - 22, e, m + 22, t + 6); g.spot(m, e - 24); }
    function beyond(l, t) {                         // the last star, behind everything
      if (g.level > 8 && g.chance(0.75) && g.piece(l, Math.max(60, t - 285), Math.min(W - 10, l + 330), t, { floor: true, not: ['kicker'] })) return;
      var r2 = Math.min(W - 24, l + 200); nest(Math.max(l, r2 - 110), r2, t); g.places[g.places.length - 1].must = true;
    }
  }
} });

/* over a ravine: nothing below. With more stars an archipelago: a gorge with terraces, stones, rafts, or islands going down and a way back underneath */
DP.kind({ id: 'islands', fam: 'cross', min: 1, build: function (g) {
  var v = g.variant(['gap', ['stones', 4], ['raft', 6], ['drop', 8]]), y0 = g.rr(300, 500), x0 = g.rr(200, 320), gap = g.lerp(150, 430) * g.rr(0.95, 1.1), y1 = y0 + g.rr(-20, 110) - 130 * g.d, x1, x2, i, y, n = g.n;
  if (n > 1 || g.level > 15) return many();
  if (v === 'stones') gap = g.lerp(400, 640); if (v === 'raft') gap = g.lerp(330, 600); if (v === 'drop') { gap = g.lerp(260, 440); y1 = y0 + g.rr(110, 210); }
  x1 = Math.min(1030, x0 + gap); x2 = v === 'drop' ? x1 + g.lerp(190, 110) : x1 + g.rr(150, 420); if (x2 > 1090) x2 = W;
  g.ground([[0, y0 - g.rr(20, 60)], [x0, y0], [x1, y1], [W, y1]]); g.pits.push([x0, x1]); if (x2 < W) g.pits.push([x2, W]);
  y = Math.min(y0, y1);
  if (v === 'stones') {                             // narrow stones stand in it
    var px = x0, py = y0, cx;
    for (i = 1; i <= 2; i++) { cx = x0 + (x1 - x0) * i / 3 + g.rr(-20, 20); var ys = y0 + (y1 - y0) * i / 3 + g.rr(-30 - 60 * g.d, 50); y = Math.min(y, ys); g.block(cx - 24, ys, cx + 24, DEEP); g.feature('pit', px, cx - 24, { y0: py, y1: ys }); if (i === 1) g.spot(cx, ys - 24); px = cx + 24; py = ys; }
    g.feature('pit', px, x1, { y0: py, y1: y1 });
  } else g.feature('pit', x0, x1);
  if (v === 'raft') g.slab((x0 + x1) / 2, (y0 + y1) / 2 + g.rr(0, 60), g.rr(130, 180), (g.chance(0.5) ? -1 : 1) * g.lerp(0.08, 0.32));       // a tilted plank floats half way
  g.ball(g.rr(50, 90)); g.star(g.rr(x1 + 60, Math.min(x2, 1170) - 40));
  g.twist('gust', function () { return g.gust(x0 + 14, y - 150, x1 - 14, y - 6); });
  g.twist('lid', function () { if (v === 'raft') return false; return g.lid(x0 - 30, x1 + 30, y - g.lerp(130, 95)); });
  g.twist('patrol', function () { return g.guard(x1 + 4, g.stars[g.stars.length - 1].x - 45); }); g.twist('crates', function () { if (g.stars[g.stars.length - 1].x < x1 + 90) return false; g.crates(x1 + 14, 1, 3); });
  g.twist('curtain', function () { if (v === 'drop' || v === 'raft') return false; return g.curtain((x0 + x1) / 2, Math.min(y0, y1) - 75); });
  g.twist('blade', function () { if (v === 'stones' || v === 'raft') return false; return g.blade((x0 + x1) / 2, (y0 + y1) / 2 - 30); });

  function many() {
    var land = [], sky = [], used = {}, last = null, up = 0, k, m, a, b, c, w, h, x, xa, xb, pat, slot, lip = false, part = g.first === false || g.last === false;          // part: other scenes stand beside this one, so it can be narrower
   
    function isle(l, r, top, high) { land.push([l, r, top, high || 0]); }                                    // a green island from l to r; high: how much its left end is higher
    function rise(springy) {                        // the islands become the ground, everything between them is the ravine; springy: the gap with a trampoline in it
      var pts = [], q = 0; land.sort(function (p, r) { return p[0] - r[0]; }); land.forEach(function (p) { pts.push([p[0], p[2] - p[3]], [p[1], p[2]]); });
      if (land[land.length - 1][1] < W) pts.push([W, land[land.length - 1][2]]); g.ground(pts);
      for (; q < land.length; q++) { if (land[q][1] < W && !(land[q + 1] && land[q + 1][0] - land[q][1] < 4)) g.pit(land[q][1], land[q + 1] ? land[q + 1][0] : W, springy && springy[0] === land[q][1] ? 'bounce' : undefined); }
    }
    function head(l, r, top) { return sky.reduce(function (t, q) { return q[0] < r + 30 && q[1] > l - 30 ? Math.min(t, top - q[2]) : t; }, top); }       // free height above an island
    /* the star of one island: on its flat top, on a post, high above a spring, in a hut, in a nest; every idea once. only: these ideas; wall: on which side a hut has its wall (-1 left, 1 right, left out: any) */
    function crown(l, r, top, must, only, wall) {
      var width = r - l, mid = (l + r) / 2, room = head(l, r, top), can = [], how, h, w, side, x;
      { if (width >= 60) can.push('post'); if (width >= 84 && head(l - 70, r + 70, top) > 300 && g.level > 11) can.push('spring', 'spring'); if (width >= 118 && room > 190 && g.level > 9) can.push('hut', 'hut'); if (width >= 96) can.push('nest'); }
      can = can.filter(function (q) { return !used[q] && !(only && only.indexOf(q) < 0); }); how = can.length && g.chance(0.62) ? g.pick(can) : 'top'; used[how] = true;
      last = [l, r, top, how];
      if (how === 'post') { h = g.rr(46, 96); w = Math.min(width / 2 - 12, g.rr(20, 28)); x = g.rr(l + w + 6, r - w - 6); g.block(x - w, top - h, x + w, top + 6); return place(x, top - h - 24); }
      if (how === 'spring') { g.spring(mid, top); return place(mid, top - g.rr(200, 235), 'spring'); }
      if (how === 'hut') { side = wall ? wall > 0 : g.chance(0.5); h = g.rr(98, 116); g.block(side ? r - 16 : l, top - h, side ? r : l + 16, top + 6); g.block(l - (side ? 10 : 0), top - h - 16, r + (side ? 0 : 10), top - h); return place(side ? r - 52 : l + 52, top - 24, 'nook'); }
      if (how === 'nest') { h = g.rr(24, 34); g.block(l, top - h, l + 14, top + 6); g.block(r - 14, top - h, r, top + 6); return place(mid, top - 24); }
      return place(width > 110 ? g.rr(l + 45, r - 45) : mid, top - 24);
      function place(px, py, why) { return must ? g.star(px, py, why) : g.spot(px, py, why); }
    }
    function shelf(cx, top, len, tilt) {            // a plank in the air; a tilted one has a small board at its lower end, that is where the ball comes to rest
      var s = g.slab(cx, top + 9, len, tilt), e, x; if (!tilt) return g.spot(cx, top - 24);
      e = cx + (tilt > 0 ? 1 : -1) * (len / 2 * Math.cos(tilt) - 7); g.block(e - 7, g.over(s, e, 0) - 24, e + 7, g.over(s, e, 0) + 10, 'slab'); x = e - (tilt > 0 ? 1 : -1) * 34; return g.spot(x, g.over(s, x, 24));
    }
    var look = g.chance(0.5) ? 'wall' : 'slab';

    if (v === 'gap') {                              // a gorge: down its left side, up its right side
      a = n < 3 ? 0 : n < 5 ? 1 : g.int(1, 2); b = n < 4 ? 0 : n < 5 ? 1 : 3 - a; lip = a > 0;
      xa = b ? g.rr(150, 210) : g.rr(210, 300); y0 = a ? g.rr(240, 330) : g.rr(330, 470); y1 = b ? g.rr(230, 330) : y0 + g.rr(-90, 60); m = g.rr(560, 640);
      isle(0, xa, y0, g.rr(6, 14)); x1 = xa;
      for (k = 1; k <= a; k++) { w = g.rr(112, 140); isle(x1 + 2, x1 + w, y0 + (m - y0) * k / a + g.rr(-22, 22)); x1 += w; }
      x2 = x1 + (b ? g.rr(190, 260) : g.rr(290, 340) + 110 * g.d); xb = x2 + b * 128;
      for (k = 0; k < b; k++) isle(x2 + 128 * k + (k ? 2 : 0), x2 + 128 * (k + 1), y1 + (m - y1) * (b - k) / b + g.rr(-22, 22));
      if (b) isle(xb + 2, W, y1); else { w = g.rr(150, 230); isle(xb, xb + w, y1); if (g.chance(0.6)) isle(xb + w + 2, W, y1 + g.pick([-1, 1]) * g.rr(80, 150)); }        // nothing behind it, or a step
      c = (x1 + x2) / 2; w = x2 - x1; y = Math.min(land[a][2], land[a + 1][2]); h = g.pick(['draft', 'plank', 'bounce', 'stone']); rise(h === 'bounce' ? [x1, x2] : null);
      for (k = 1; k <= a; k++) crown(land[k][0], land[k][1], land[k][2], false, k < a ? ['nest', 'post'] : a > 1 ? ['nest', 'post', 'hut'] : null, -1);
      if (h === 'draft') { g.jet(x1 + 8, x2 - 8, y - g.rr(150, 220), DEEP - 30); g.spot(c, y - g.rr(60, 130), 'updraft'); }
      else if (h === 'bounce') g.spot(c, Math.max(land[a][2], land[a + 1][2]) + 112 - g.rr(130, 190), 'bounce');
      else if (h === 'stone') { g.block(c - 32, Math.min(700, y + g.rr(40, 90)), c + 32, DEEP); g.spot(c, g.boxes[g.boxes.length - 1].cy - g.boxes[g.boxes.length - 1].hh - 24); }
      else { g.slab(c, y - g.rr(20, 70), Math.min(140, w - 130), 0); g.spot(c, g.boxes[g.boxes.length - 1].cy - 33); }
      for (k = 0; k < b; k++) crown(land[a + 1 + k][0], land[a + 1 + k][1], land[a + 1 + k][2], false, k ? ['nest', 'post'] : b > 1 ? ['nest', 'post', 'hut'] : null, 1);
      if (b) crown(part ? xb + 10 : Math.max(xb + 10, W - 230), part ? xb + 190 : W - 20, y1, true); else { c = land[land.length - 1]; crown(c[0] + 10, Math.min(c[1] - 10, c[0] + 230), c[2], true); }
    } else if (v === 'drop') {                      // from island to island, each lower than the one before; with five stars either on to the far bank or back below them into the cave under the start
      c = n > 4 && !part && g.chance(0.6); k = n < 4 ? Math.max(2, n) : c ? 3 : n - 1; lip = !c; xa = g.rr(170, 220); y0 = g.rr(170, 240); xb = part || n < 4 ? Math.min(1000, xa + k * g.rr(210, 250)) : g.rr(900, 980); h = c ? 500 : g.rr(560, 640);
      if (c) { g.block(0, y0, xa, g.rr(580, 604)); isle(0, xa + g.rr(0, 40), 706); } else isle(0, xa, y0, g.rr(6, 14));
      slot = (xb - xa) / k; a = [];
      for (i = 0; i < k; i++) { w = Math.min(slot - 76, g.rr(110, 160)) / 2; x = xa + slot * (i + 0.5) + g.rr(-0.5, 0.5) * (slot - 2 * w - 76); a.push([x - w, x + w, y0 + (h - y0) * (i + 1) / k + g.rr(-26, 18)]); if (!c) isle(x - w, x + w, a[i][2]); }
      if (n > 3) isle(xb, W, c ? g.rr(620, 700) : h + g.rr(20, 60)); rise();
      a.forEach(function (q) { if (c) g.block(q[0], q[2], q[1], q[2] + g.rr(26, 44), look); crown(q[0], q[1], q[2], false, ['nest', 'post']); });
      if (n > 3) crown(part ? xb + 20 : Math.max(xb + 30, W - 200), part ? xb + 190 : W - 24, land[land.length - 1][2], !c);
      if (c) { g.star(g.rr(50, xa - 100), 682, 'nook'); g.ball(60, y0 - 15); }
    } else {                                        // stones in the ravine or rafts above it; from the far side back through the air, when nothing follows there
      up = n < 4 || g.last === false ? 0 : n < 5 ? g.int(0, 1) : g.int(1, 2); m = Math.max(1, n - 1 - up); pat = g.pick(['wave', 'vee', 'hat', 'rise']); if (n < 3 && v === 'stones') m = 2;
      xa = g.rr(140, 200); xb = part ? xa + m * g.rr(190, 240) : W - g.rr(130, 210); slot = (xb - xa) / m; y0 = g.rr(400, 480); y1 = g.rr(390, 520); h = g.lerp(50, 105);
      isle(0, xa, y0, g.rr(10, 40)); a = [];
      for (k = 1; k <= up; k++) { x = xb + 40 - (xb - 220) * (k - 0.5) / up; w = g.rr(56, 80); sky.push([x - w, x + w, v === 'raft' ? 330 - 190 * k / up + g.rr(-20, 20) : g.rr(130, 215)]); }
      for (i = 0; i < m; i++) {
        c = m > 1 ? i / (m - 1) : 0.5; y = (y0 + y1) / 2 + (pat === 'wave' ? (i % 2 ? h : -h * 0.6) : pat === 'vee' ? h * 1.7 - Math.abs(c - 0.5) * 3 * h : pat === 'hat' ? Math.abs(c - 0.5) * 3 * h - h * 0.7 : (c - 0.5) * 2 * h) * (up ? 1 : 1.35) + g.rr(-20, 20);
        w = Math.min(slot / 2 - 32, v === 'stones' ? g.rr(28, 66) : g.rr(58, 84)); x = xa + slot * (i + 0.5) + g.rr(-1, 1) * Math.max(0, slot / 2 - w - 34); y = Math.max(up ? 390 : 230, Math.min(660, y)); a.push([x - w, x + w, y]); if (v === 'stones') isle(x - w, x + w, y);
      }
      isle(xb, W, y1); rise();
      a.forEach(function (q, j) {
        if (v === 'stones') return crown(q[0], q[1], q[2]); if (used.glide || g.level < 14 || !j || !g.chance(0.4)) return shelf((q[0] + q[1]) / 2, q[2], q[1] - q[0], g.pick([0, -1, 1]) * g.lerp(0.1, 0.24));
        used.glide = true; w = g.rr(40, 70); g.mover((q[0] + q[1]) / 2, q[2], 52, 0, w, g.rr(0.7, 1.1), g.rr(0, 6)); g.spot((q[0] + q[1]) / 2, q[2] - w - 38, 'glide');              // one raft rises and sinks
      });
      crown(xb + 14, part ? xb + 200 : W - 14, y1, !up, up ? ['nest', 'post', 'hut'] : null);
      sky.forEach(function (q, j) { if (v === 'stones') { g.block(q[0], q[2], q[1], q[2] + g.rr(26, 46), look); crown(q[0], q[1], q[2], j === up - 1, ['nest']); } else shelf((q[0] + q[1]) / 2, q[2], q[1] - q[0], g.pick([0, -1, 1]) * g.lerp(0.1, 0.24)); });
    }
    if (!g.start) g.ball(g.rr(50, 80)); if (lip && g.first !== false) g.block(xa - 12, y0 - 17, xa, y0 + 6);                                      // it does not roll down by itself
    m = g.pits.filter(function (q) { return q[1] < W && q[1] - q[0] > 96; }); if (m.length) m = g.pick(m); else return;                         // twists: in one of the gaps, or on the far bank
    y = Math.min(g.gy(m[0] - 2), g.gy(m[1] + 2)); c = (m[0] + m[1]) / 2; w = m[1] - m[0];
    g.twist('gust', function () { return w > 130 && g.gust(m[0] + 14, y - 150, m[1] - 14, y - 6); });
    g.twist('blade', function () { return g.blade(c, y - g.rr(10, 60), w / 2 - 10); });
    if (g.chance(0.5)) g.twist('curtain', function () { return !head(m[0], m[1], 1) || head(m[0], m[1], y) < y ? false : g.curtain(c, y - g.rr(80, 130)); });
    g.twist('patrol', function () { return last[3] === 'top' && g.guard(xb + 6, g.stars[g.stars.length - 1].x - 45); });
    g.twist('crates', function () { return w < 260 && g.crates(m[1] + 8, 1, g.int(1, 3)); });
  }
} });

/* the ball falls onto a ridge: the wrong side is the easy one. With more stars a whole mountain: up one side of it, over the summit, down the other side */
DP.kind({ id: 'fork', fam: 'down', min: 2, build: function (g) {
  var v = g.variant(['ridge', ['ledge', 5], ['roof', 9]]), n = g.n, px = g.rr(520, 660), py = g.rr(400, 470), low = g.rr(630, 690), a = g.lerp(0.05, 0.11), sx1 = px + g.lerp(24, 120), len = g.rr(330, 420), sy = g.rr(215, 265), s, hl, xe;
  hl = v === 'ledge' ? g.lerp(60, 210) : 0;         // ledge: the star stands higher than the foot of the ridge
  var xl = px - g.rr(230, 290), xs = xl - g.rr(60, 110), xr = px + g.rr(200, 250);
  if (n > 1 || g.level > 15 || g.first === false) return mountain();
  g.ground([[0, low - hl], [xs, low - hl], [xs + 2, low], [xl, low], [px, py, 's'], [xr, low, 's'], [W, low]]);
  plank(); g.block(xe - 14, g.over(s, xe, 0) - 70, xe, g.over(s, xe, 0) + 18);        // closed at the back
  if (v === 'roof') tent(px, py - 24);
  xe = Math.min(1090, xr + g.rr(170, 300)); if (g.chance(0.5)) g.pit(xr - 30, xe); else g.spike(xr, xe);
  g.star(g.rr(50, xs - 30));
  g.twist('spikes', function () { g.spike(xl - 40, xl + 10); });
  g.twist('crates', function () { g.crates(xl - 36, 1, 3); }); g.twist('sill', function () { g.sill(px - 14, py + 6, g.lerp(34, 60)); });
  g.twist('blade', function () { return g.blade(px - 120, py - 40, 60); });
  function plank() { s = g.slab(sx1 - len / 2 * Math.cos(a), sy, len, a); xe = sx1 - len * Math.cos(a); g.ball(xe + 60, g.over(s, xe + 60, 15)); }
  function tent(x, y) { g.slab(x - 50, y, 120, -0.5); g.slab(x + 50, y, 120, 0.5); }

  function mountain() {
    /* the places in the order of the way. west: on the left, beyond the foot (in a scene that follows another one: in the first valley), up: a terrace on the way up, top: the summit, east: a cave on the way down, end: on the right, beyond the foot */
    var want = {}, more = n < 3 ? ['top', 'east', 'end'] : ['up', 'top', 'east', 'end'], cut = v === 'ledge', roof = v === 'roof', first = g.first !== false, pts, x, y, wy, ey, wx, ex, uy, dy, wv, ev, flat = [!first || g.chance(0.7), g.chance(0.7)], h1 = g.pick(['pit', 'spikes', 'bounce', 'none']), h2 = g.pick(['pit', 'spikes', 'hill']);
    x = g.rr(first ? 570 : 550, 610); sx1 += x - px; px = x; if (first) want.west = true; else more.push('west', 'top'); if (n > 2 && g.chance(0.6)) want.end = true;
    while (Object.keys(want).length < n) want[g.pick(more)] = true; if (want.west && !first) { if (n === 1) want = { top: true }; else h1 = g.pick(['bounce', 'jet', 'pit']); }
    low = h1 === 'bounce' ? g.rr(635, 660) : g.rr(650, 710); py = first ? roof ? g.rr(445, 485) : g.rr(360, 430) : g.rr(250, 340); if (first && roof) sy = g.rr(190, 215); y = low - py; if (n > 1 && !want.end) h2 = 'none';
    xl = px - g.rr(235, 265); xr = px + g.rr(235, 270); wv = g.rr(105, 140); ev = Math.min(g.rr(105, 175), 1000 - xr); wx = xl - wv; ex = xr + ev;
    wy = low - g.rr(cut ? 90 : 40, cut ? 230 : 150); ey = low - (h2 === 'hill' ? g.rr(170, 240) : g.rr(30, 190)); uy = low - y * g.rr(0.42, 0.56); dy = low - y * g.rr(0.36, 0.5);
    if (!first) wy = low; if (g.last === false && !want.end) ey = low;                              // level where another scene joins on
    if (cut) {                                      // hewn: walls and steps
      pts = [[0, wy], [wx, wy], [wx + 2, low], [xl, low]].concat(want.up ? [[xl + 2, uy], [px - 74, uy]] : [[xl + 90, low], [px - 74, py + 60]], [[px - 72, py], [px + 64, py]],
        want.east ? [[px + 66, dy], [xr - 20, dy], [xr - 18, low]] : [[px + 66, py + 60], [xr - 60, low]], [[ex, low], [ex + 2, ey], [W, ey]]);
    } else {                                        // round slopes
      pts = [[0, wy]].concat(flat[0] ? [] : [[(wx - 60) / 2, wy + 16, 's']], [[wx - 60, wy, 's'], [wx, low, 's'], [xl, low]], want.up ? [[px - 205, uy, 's'], [px - 104, uy]] : [], [[px - 44, py, 's'], [px, py + 9, 's'], [px + 44, py, 's']],
        want.east ? [[px + 104, dy, 's'], [px + 220, dy]] : [], [[xr, low, 's'], [ex, low], [ex + 60, ey, 's']], flat[1] ? [] : [[(ex + 60 + W) / 2, ey + 16, 's']], [[W, ey, 's']]);
    }
    g.ground(pts); if (first) { plank(); g.block(xe - 14, g.over(s, xe, 0) - 70, xe, g.over(s, xe, 0) + 18); }
    if (h1 !== 'spikes' && h1 !== 'none') g.pit(wx + 4, xl - 6, h1 === 'pit' ? undefined : h1); else if (h1 === 'spikes') g.spike(wx + 16, xl - 14);
    if (want.west && !first) { x = (wx + xl) / 2; if (h1 === 'pit') g.slab(x, low - 60, 74, 0); g.spot(x, low - (h1 === 'pit' ? 93 : g.rr(50, 90)), h1 === 'pit' ? 'stand' : h1 === 'jet' ? 'updraft' : h1); }        // over the first valley
    else if (want.west) outer(0, cut ? wx : wx - 60, wy, flat[0] || cut);
    if (want.up) { x = cut ? g.rr(xl + 44, px - 116) : px - 156; if (roof) shed(px - 100, uy, -1); g.spot(x, uy - 24); }
    if (roof && (want.top || want.up || want.east)) { x = g.pick([-1, 1]) * 62; g.block(px + x - 6, py - 84, px + x + 6, py + 26); tent(px, py - 112); } else if (roof) tent(px, py - 24);
    if (want.top) g.spot(px, py - (cut ? 24 : 16), roof ? 'nook' : 'stand');
    if (want.east) { shed(cut ? px + 66 : px + 84, dy, 1); g.spot(cut ? px + 104 : px + 128, dy - 24, cut ? 'nook' : 'stand'); }
    if (h2 === 'pit') g.pit(cut ? xr + 10 : xr + 4, ex - 4); else if (h2 === 'spikes') g.spike(xr + 14, ex - 14);
    if (want.end) outer(cut ? ex + 2 : ex + 60, W, ey, flat[1] || cut);
    if (!first) g.ball(30);
    g.twist('blade', function () { return g.blade(want.up ? px - 60 : px - 130, want.up ? py + 10 : py - 10, 60); }); g.twist('crates', function () { if (!want.up) return false; g.crates(px - 142, 1, 2); });
    g.twist('gust', function () { return h2 !== 'none' && g.gust(xr + 4, low - 210, ex - 4, low - 30); }); g.twist('patrol', function () { return h2 === 'none' && g.guard(xr + 4, ex - 4); });
    function shed(x0, top, dir) { g.slab(x0 + dir * 44, top - 97, 126, dir * 0.32); }                              // a roof that leans out of the mountainside
    function outer(l, r, top, level) {
      if (level && g.level > 8 && r - l > 130 && g.chance(0.75) && g.piece(l + 8, Math.max(60, top - 285), Math.min(r - 8, l + 330), top, { floor: true, not: ['kicker', 'cellar'], only: n < 3 && r < W ? ['hut', 'lockup', 'bell', 'barrel', 'shelves'] : undefined })) return;
      if (level) { x = g.rr(l + 50, r - 50); y = top - g.rr(40, 90); g.block(x - 24, y, x + 24, top + 6); } else { x = r === W ? (l + W) / 2 : r / 2; y = top + 16; }
      if (g.level > 12 && (n < 3 || g.chance(0.4))) g.slab(x + (r === W ? -6 : 6), y - 112, 140, r === W ? -0.22 : 0.22);                       // a small roof, open towards the mountain
      g.star(x, y - 24);
    }
  }
} });

/* the ball hangs on a rope; when it is cut, everything has to be ready. With more stars two of them are on the arc (presses make it swing higher), the others in the scene around it */
DP.kind({ id: 'rope', min: 2, first: true, build: function (g) {
  var v = g.variant(['swing', 'still', ['over', 7], ['both', 11]]), N = g.n, big = N > 2 || g.level > 15, ax = g.rr(420, 600), ay = g.rr(50, 110), len = g.rr(150, 230), low = g.rr(600, 680), ang, x0, x1, x2, y1 = low, h, i, a, b, w, t, pts, under = [], two = N > 4 || N > 3 && g.chance(0.35);
  function arcs(k) {                                // stars on the arc: one to the right a little higher than the ball swings by itself, then one to the left, higher still
    var a = Math.max(ang + Math.max(g.rr(0.22, 0.32), 48 / len), 2 * Math.asin(89 / len) - ang), b = Math.min(1.25, a + g.rr(0.2, 0.34));
    [a, -b].slice(0, k).forEach(function (q) { under.push(ax + len * Math.sin(q)); g.star(ax + len * Math.sin(q), ay + len * Math.cos(q), 'swing'); });
  }
  function open(x, far) { return under.every(function (u) { return Math.abs(u - x) > far; }); }
  function clear(x, lo, hi) {                       // no star straight below one on the arc: the ball would drop onto it. x, or the nearest free place between lo and hi
    for (var d = 0; d < 200; d += 6) for (var s = -1; s < 2; s += 2) { var q = x + s * d; if (q >= lo && q <= hi && open(q, 50)) return q; }
    return x;
  }
  function round(list) {                            // the places around the rope from left to right; after a single star on the arc (to the right) the other way round, so that nobody has to go back
    if (!two && g.last !== false) list.reverse(); if (N === 1 && list.some(function (p) { return p[2]; })) list = list.filter(function (p) { return p[2]; });
    var also = !two ? -1 : list[1][2] ? 1 : g.int(0, 1); list.forEach(function (p, k) { g[k === list.length - 1 || k === also ? 'star' : 'spot'](p[0], p[1], p[2], { like: p[2] ? 1.4 : 1 }); });
  }
  function post(x, y, half) { g.block(x - half, y, x + half, DEEP); return y - 24; }          // stands in the ravine -> height for a star on it
  if (big) { ay = g.rr(44, 84); len = g.rr(185, 235); ang = g.rr(0.28, 0.44); }
  if (v === 'still' && !big) {                      // straight down is the wrong way
    x0 = ax - g.lerp(60, 130); x1 = ax + g.lerp(80, 230); h = g.lerp(0, 150); y1 = low - h;
    g.ground([[0, low], [x1 + 60, low], [x1 + 62, y1], [W, y1]]); if (h > 20) g.cliff(x1 + 60, y1); x2 = x1 + 62;
    if (g.chance(0.5)) g.spike(x0, x1); else g.pit(x0, x1);
    g.rope(ax, ay, len, 0); if (N > 1) { ang = 0; arcs(1); } g.star(g.rr(x1 + 150, 1140));
  } else if (v === 'still') {                       // between two rocks with caves
    x0 = g.rr(300, 380); x1 = x0 + g.rr(440, 520); ax = (x0 + x1) / 2 + g.rr(-20, 20); low = 700; ang = 0; var more = g.int(0, 1); g.ground([[0, low], [W, low]]); g.rope(ax, ay, len, 0);
    if (g.chance(0.5)) g.pit(x0, x1); else g.spike(x0 + 4, x1 - 4); arcs(two ? 2 : N > 1 ? 1 : 0); var caves = [], tl = g.rr(190, 300), tr = g.rr(190, 300), xe = g.last === false ? x1 + g.rr(230, 270) : W;
    [[0, x0, tl, 1], [x1, xe, tr, -1]].forEach(function (s, side) {
      var top = s[2], n = N > 3 ? 1 + (side ^ more) : 1, room = (low - 40 - top) / n, y = top, back = s[3] > 0 ? x0 - g.rr(130, 170) : x1 + g.rr(130, 170), list = [], k, f;
      g.block(s[3] > 0 ? 0 : back, top, s[3] > 0 ? back : xe, low + 10);
      for (k = 0; k < n; k++) { f = top + room * (k + 1) - g.rr(0, room - 165); h = N === 1 ? 112 : g.rr(84, 100); g.block(s[3] > 0 ? back : x1, y, s[3] > 0 ? x0 : back, f - h); y = f; if (N === 1) g.sill(s[3] > 0 ? x0 - 9 : x1 + 9, f, 28); list.push([back + s[3] * 38, f - 24, 'nook']); }
      g.block(s[3] > 0 ? back : x1, y, s[3] > 0 ? x0 : back, low + 10); caves.push(list);
    });
    round([[g.rr(60, x0 - 70), tl - 24]].concat(caves[0], caves[1].reverse(), [[g.rr(x1 + 70, xe - 60), tr - 24]]));
    g.block(ax - g.rr(40, 70), -20, ax + g.rr(40, 70), ay, 'ceil'); g.twist('blade', function () { return g.blade(ax, g.rr(480, 560)); }); g.twist('crates', function () { if (!open(x0 - 36, 75)) return false; g.crates(x0 - 50, 1, 2, tl); }); return;
  } else if (v === 'swing' && !big) {               // let go at the right moment
    x0 = ax - g.lerp(30, 90); x1 = ax + g.lerp(120, 290); y1 = low - g.lerp(20, 190); ang = g.lerp(0.75, 0.6);
    g.ground([[0, low - g.rr(0, 60)], [x0, low], [x1, y1], [W, y1]]); g.pit(x0, x1); if (N > 1) { ang = 0.45; g.rope(ax, ay, len, ang); arcs(1); } else g.rope(ax, ay, len, ang); g.star(g.rr(x1 + 80, 1140));
  } else if (v === 'swing') {                       // over a ravine with terraces on both sides
    ax = g.rr(470, 590); low = g.rr(630, 690); x0 = ax - g.rr(40, 130); x1 = Math.max(x0 + 270, ax + g.rr(160, 260)); w = g.rr(120, 170); h = g.rr(100, 190);
    t = N > 3 ? g.int(2, 3) : N === 2 ? 1 : 2; y1 = low - g.rr(10, 60); pts = [[0, low - h], [w, low - h], [w + 2, low], [x0, low], [x1, y1]]; b = (W - x1) / (t + 0.15); var rise = g.rr(0.8, 1.1) * Math.min(130, (y1 - 210) / Math.max(1, t - 1)), right = [];
    for (i = 0; i < t; i++) { if (i) pts.push([x1 + i * b, y1 - (i - 1) * rise], [x1 + i * b + 2, y1 - i * rise]); right.push([x1 + i * b, y1 - i * rise - 24]); }
    pts.push([W, y1 - (t - 1) * rise]); g.ground(pts); g.pit(x0, x1); g.rope(ax, ay, len, ang); arcs(two ? 2 : N > 1 ? 1 : 0);
    g.spot(w / 2, low - h - 24); g.spot(clear(x0 - g.rr(45, 80), w + 60, x0 - 40), low - 24); i = clear((x0 + x1) / 2 + g.rr(-15, 15), x0 + 105, x1 - 105); a = post(i, Math.min(730, low + g.rr(-60, 50)), g.rr(22, 32)); if (open(i, 45)) g.spot(i, a);
    right.forEach(function (p, k) { p[0] = clear(p[0] + b / 2, p[0] + 40, p[0] + b - 40); if (k === t - 1) g.star(p[0], p[1]); else g.spot(p[0], p[1]); });
  } else if (v === 'over' && !big) {
    h = g.lerp(250, 400); x1 = ax + g.lerp(110, 150); y1 = low - h;
    g.ground([[0, low], [W, low]]); g.wall(x1, x1 + g.rr(36, 70), y1); g.rope(ax, ay, Math.min(260, y1 - ay + g.lerp(30, 110)), g.rr(0.3, 0.6)); if (N > 1) g.star(g.rr(60, ax - 190)); g.star(g.rr(x1 + 130, 1140));
    if (g.d > 0.4) g.spike(ax - 120, x1 - 10);
  } else if (v === 'over') {                        // outside a castle: wall, yard, keep
    ax = g.rr(320, 380); low = g.rr(660, 710); w = g.rr(110, 160); h = g.rr(90, 170); g.ground([[0, low - h], [w, low - h], [w + 2, low], [W, low]]); g.rope(ax, ay, len, ang); arcs(two ? 2 : N > 1 ? 1 : 0);
    x1 = ax + g.rr(170, 215); y1 = low - g.rr(210, 330); a = x1 + g.rr(50, 80); g.wall(x1, a, y1); x2 = a + g.rr(120, 165); b = x2 + g.rr(180, 230); t = low - g.rr(330, 450);
    g.spot(w / 2, low - h - 24); g.spot((x1 + a) / 2, y1 - 24); g.spot((a + x2) / 2, low - 24);
    var f = low - g.rr(0, 1) * Math.max(0, low - t - 190); f = low - f < 40 ? low : f;                                             // floor of the room in the keep, open to the right
    i = g.rr(84, 105); g.wall(x2, x2 + 26, t); g.block(x2 + 26, t, b, f - i); if (f < low) g.wall(x2 + 26, b, f); [x2, b - 16].forEach(function (x) { g.block(x, t - 18, x + 16, t); });
    g.spot((x2 + b) / 2, t - 24); g[N === 1 ? 'star' : 'spot'](x2 + 26 + 38, f - 24, 'nook', { like: 1.4 }); if (N > 1) { i = g.rr(b + 110, 1140); f = low - g.rr(44, 110); g.wall(i - 24, i + 24, f); g.star(i, f - 24); }
    if (N === 1 || g.chance(0.5)) g.spike(ax - 60, x1 - 40);
    g.twist('blade', function () { return g.blade((a + x2) / 2, y1 - 80, 60); }); g.twist('patrol', function () { return N > 1 && g.guard(b + 4, i - 26); });
  } else if (!big) {                                // one star on each side
    ax = g.rr(540, 660); x0 = ax - g.lerp(130, 230); x1 = ax + g.lerp(130, 230); y1 = low - g.rr(30, 160);
    g.ground([[0, low - g.rr(0, 80)], [x0, low], [x1, y1], [W, y1]]); g.pit(x0, x1); g.rope(ax, ay, len, g.lerp(0.75, 0.5)); g.star(g.rr(60, x0 - 90)); g.star(g.rr(x1 + 90, 1140));
  } else {                                          // islands all round
    ax = g.rr(560, 640); x0 = g.rr(120, 170); x1 = W - g.rr(120, 170); y1 = g.rr(500, 620); low = g.rr(500, 620); g.ground([[0, low], [x0, low], [x1, y1], [W, y1]]); g.pit(x0, x1); g.rope(ax, ay, len, ang); arcs(two ? 2 : N > 1 ? 1 : 0);
    var up = [[ax - len - g.rr(140, 200), g.rr(240, 350)], [ax + len + g.rr(140, 200), g.rr(240, 350)]]; up.forEach(function (p) { g.slab(p[0], p[1], g.rr(100, 150), 0); });
    var ring = [[up[0][0], up[0][1] - 33], [x0 / 2 + 5, low - 24]], right = [[(x1 + W) / 2 - 5, y1 - 24], [up[1][0], up[1][1] - 33]]; t = N > 3 ? 2 : 1;
    for (i = 0; i < t; i++) { a = clear(t > 1 ? ax + (i ? 1 : -1) * g.rr(100, 160) : ax + g.rr(-60, 60), t > 1 && i ? ax + 75 : ax - 230, t > 1 && !i ? ax - 75 : ax + 230); ring.push([a, post(a, g.rr(560, 710), g.rr(26, 44))]); }
    if (!two && g.chance(0.6)) { ring.splice(0, 2, ring[1], ring[0]); right.reverse(); } round(ring.concat(right));
    g.twist('blade', function () { return g.blade(ax, g.rr(440, 500)); });
  }
  g.block(ax - g.rr(40, 70), -20, ax + g.rr(40, 70), ay, 'ceil');                                         // the beam it hangs from
  if (big) { if (v === 'swing') { g.twist('blade', function () { return g.blade((x0 + x1) / 2, 470, 70); }); g.twist('crates', function () { if (!open(x0 - 26, 75)) return false; g.crates(x0 - 40, 1, 2); }); g.twist('patrol', function () { return g.guard(w + 4, x0 - 4); }); } return; }
  if (v !== 'still') x2 = x1; g.twist('blade', function () { return g.blade(x1 + 10, y1 - 90); }); if (v === 'over') return;
  g.twist('patrol', function () { return g.guard(x2 + 4, g.stars[g.stars.length - 1].x - 45); }); g.twist('crates', function () { if (g.stars[g.stars.length - 1].x < x2 + 90) return false; g.crates(x2 + 14, 1, 3); });
} });

})();
