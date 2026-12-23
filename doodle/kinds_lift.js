/* Doodle - kinds of maps where something lifts or carries the ball: springs, updrafts, ferries, scales, lifts.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* springs throw the ball 270 px up */
DP.kind({ id: 'spring', min: 3, build: function (g) {
  var v = g.variant(['cliff', ['pillars', 9], ['pedestal', 11], ['floors', 16]]), n = g.n, more = n > 1 || g.level > 15, on = g.last === false, low = g.rr(650, 700), x0 = g.rr(170, 280), i, px, py, y;       // on: another scene follows on the right
  function above(cx, top, o) { return g.spot(cx + g.rr(-12, 12), top - g.rr(205, 262), 'spring', o); }                                                      // a star that the spring on y = top throws the ball to
  function isle(cx, top, w) { if (g.chance(0.5)) g.slab(cx, top + 9, w); else g.block(cx - w / 2, top, cx + w / 2, top + g.rr(26, 46)); g.spot(cx + g.rr(-0.25, 0.25) * w, top - 24); }        // a piece of floor in the air with a star
  if (v === 'cliff' && !more) {                     // the ball hops up and down at the foot of the cliff and has to get over its edge
    var shelf = low - g.rr(110, 190), xs = x0 + g.lerp(190, 420) * g.rr(0.85, 1.1), xc = xs + g.rr(38, 60), h = g.lerp(165, 225) * g.rr(0.94, 1.04);
    g.ground([[0, shelf - 24], [x0, shelf], [x0 + 6, low], [xc, low], [xc + 6, low - h], [1200, low - h]]); g.cliff(xc, low - h);
    g.spring(xs, low); if (g.level > 7 && xs - x0 > 230) g.spike(x0 + 50, xs - 90);
    g.ball(g.rr(45, 70)); g.star(g.rr(xc + 130, 1140));
    g.twist('lid', function () { return g.has('gust') || g.has('blade') ? false : g.lid(xc - 70, xc + 170, low - h - g.lerp(110, 80)); }); g.twist('blade', function () { return g.has('lid') ? false : g.blade(xc + 70, low - h - 90, 60); }); g.twist('gust', function () { return g.has('lid') ? false : g.gust(xc + 20, low - h - 150, xc + 130, low - h - 6); });
  } else if (v === 'cliff') {                       // a cliff in one or two steps, a spring at the foot of each
    var two = n > 3 || g.chance(0.4), h1 = g.rr(170, 225), h2 = g.rr(165, 215), c1, c2, p1, p2; low = g.rr(690, 725); shelf = low - g.rr(110, 180); x0 = two ? g.rr(150, 200) : g.rr(180, 260);
    xs = x0 + (two ? g.rr(170, 230) : g.rr(200, 330)); c1 = xs + g.rr(40, 56); c2 = two ? c1 + g.rr(290, 350) : 1200; p1 = low - h1; p2 = p1 - h2;
    g.ground([[0, shelf - 24], [x0, shelf], [x0 + 6, low], [c1, low], [c1 + 6, p1]].concat(two ? [[c2, p1], [c2 + 6, p2], [1200, p2]] : [[1200, p1]])); g.cliff(c1, p1); if (two) g.cliff(c2, p2);
    g.ball(g.rr(45, 70)); g.spring(xs, low); if (n > 4 || (n > 1 && g.chance(0.3))) g.spot(x0 + g.rr(34, 50)); else if (xs - x0 > 190) g.spike(x0 + 50, xs - 84);
    if (n > 1) above(xs, low);
    if (two) {
      if (n > 1) { g.spot(g.rr(c1 + 90, c2 - 150)); above(c2 - 48, p1); } g.spring(c2 - 48, p1);
      if (n > 3 && g.chance(0.6)) { px = g.rr(c2 + 130, c2 + 170); py = g.rr(90, 130); g.wall(px - 34, px + 34, p2 - py); g.star(px, p2 - py - 24); if (px < 960) g.spot(g.rr(px + 120, 1150)); } else g.star(g.rr(c2 + 130, 1145));
    } else {
      px = g.rr(c1 + 270, c1 + 380); py = g.rr(80, 170); if (n > 1) g.spot(g.rr(c1 + 90, px - 130)); if (g.chance(0.5)) { g.wall(px - 35, px + 35, p1 - py); g.star(px, p1 - py - 24); } else { g.spring(px, p1); g.star(px + g.rr(-12, 12), p1 - g.rr(205, 262), 'spring'); }
      if (n > 2) g.spot(g.rr(px + 120, Math.min(px + 260, 1150)));
    }
    g.twist('blade', function () { return g.blade(c1 + 70, p1 - 95, 60); }); g.twist('gust', function () { return g.gust(c1 + 20, p1 - 150, c1 + 130, p1 - 6); }); g.twist('patrol', function () { return g.guard(c1 + 20, two ? c2 - 100 : px - 60); });
  } else if (v === 'pillars') {                     // springs on pillars over nothing; with more stars taller pillars to rest on stand between them
    var k = !more ? (g.d > 0.45 ? 2 : 1) : n < 2 ? 2 : n < 4 ? 3 : n < 5 ? g.int(3, 4) : 4, step = more ? (k > 3 ? g.rr(152, 168) : g.rr(160, 195)) : 0, rise = g.chance(0.6) ? g.rr(20, 62) : -g.rr(15, 45), y0 = !more ? g.rr(470, 540) : rise > 0 ? g.rr(530, 600) : g.rr(400, 470), x1, y1; if (more) x0 = g.rr(140, 200);
    x1 = more ? x0 + step * (k + 1) : x0 + 230 * k + g.lerp(150, 260); y1 = y0 - (more ? rise * k + g.rr(-20, 60) : g.lerp(10, 90));
    g.ground([[0, y0 - (more ? 84 : 130)], [more ? 70 : 90, y0 - (more ? 84 : 120)], [x0, y0, 's'], [x1 - 1, y0], [x1, y1], [1200, y1]]); g.pit(x0, x1); g.ball(more ? 45 : 60);
    for (i = 1; i <= k; i++) {
      px = x0 + (x1 - x0) * i / (k + 1) + g.rr(-1, 1) * (more ? 8 : 20); y = y0 - (more ? rise * i : 0);
      if (!more || i % 2) { py = y + g.rr(40, 90) - (more ? 0 : (i - 1) * 50); g.block(px - 38, py, px + 38, 830); g.spring(px, py); if (n > 1) above(px, py); }
      else { py = y - g.rr(20, 90); g.block(px - g.rr(26, 34), py, px + g.rr(26, 34), 830); if (n > 1) g.spot(px, py - 24); }
    }
    if (more && x1 < 900 && g.chance(0.6)) { px = g.rr(x1 + 160, 1090); py = g.rr(110, 200); if (n > 1) g.spot(x1 + g.rr(45, 60)); g.wall(px - 36, px + 36, y1 - py); g.star(px, y1 - py - 24); } else g.star(g.rr(x1 + 90, 1140));
    g.twist('gust', function () { return g.gust(x1 - 130, y1 - 170, x1 - 20, y1 + 40); }); g.twist('blade', function () { return g.blade(x1 - 20, y1 - 100, 60); }); if (!more) g.twist('patrol', function () { return g.guard(x1 + 4, g.stars[g.stars.length - 1].x - 45); });
  } else if (v === 'pedestal') {                    // a spring on a pedestal, the star far above it; more stars lie behind it and on the balconies on the right
    var top = low - (more ? g.rr(100, 150) : g.lerp(90, 170)), xp = more ? g.rr(480, 580) : g.rr(480, 760); if (more) x0 = g.rr(160, 220);
    g.ground([[0, top - 70], [x0, top - 50], [x0 + 6, low], [1200, low]]); g.wall(xp - 48, xp + 48, top); g.spring(xp, top); g.ball(g.rr(45, 70));
    if (n > 2 && g.chance(0.3)) g.spot(g.rr(x0 + 60, xp - 130)); else if (g.d > 0.3) g.spike(x0 + 50, x0 + 50 + (xp - x0 - 150) * g.rr(0.5, 0.9));
    if (n < 2 && more && g.chance(0.65)) { px = xp + g.rr(150, 230); py = top - g.rr(190, 245); g.block(px - 60, py, px + 60, py + g.rr(24, 44)); g.star(px + g.rr(-30, 30), py - 24); if (g.chance(0.5)) g.sill(px - 51, py, g.rr(24, 40)); }
    else g.star(xp + (n > 1 ? g.rr(-15, 15) : g.rr(15, 60)), top - g.lerp(200, 262), 'spring');
    if (n > 1) {
      var bx = g.rr(890, 980), by = low - g.rr(195, 235);
      if (n > 3 && g.chance(0.6)) isle(xp - g.rr(220, 260), top - g.rr(205, 245), g.rr(110, 160));
      if (n > 2) g.spot(g.rr(xp + 100, bx - 190)); g.spring(bx - 56, low); if (n > 2) above(bx - 56, low, { like: 0.7 });
      g.block(bx, by, bx + g.rr(130, 170), by + g.rr(26, 50)); g.spot(bx + g.rr(70, 100), by - 24);
      if (n > 3 || g.chance(0.5)) { px = g.rr(xp + 190, bx - 60); isle(px, by - g.rr(150, 190), g.rr(110, 150)); }
      if (n > 4) isle(Math.min(px + g.rr(200, 240), 1090), by - g.rr(210, 260), g.rr(110, 150));
    }
    g.twist('blade', function () { return n < 2 ? false : g.blade(bx - 20, by - 90, 60); });
  } else {                                          // storeys with a hatch in every floor and a spring below it, right and left by turns; the way out is on top on the right
    var fl = n > 3 ? 3 : 2, s = g.rr(205, 222), dir = fl === 3 ? 1 : -1, left = g.first === false ? g.rr(150, 180) : 0, right = on ? g.rr(1080, 1120) : 1200, hx, a, b, last = left + 150; y = low = g.rr(705, 730);
    g.ground([[0, low - 60], [g.rr(80, 110), low - 60], [g.rr(150, 180), low, 's'], [1200, low]]); g.ball(g.rr(40, 60));
    for (i = 1; i <= fl; i++) {
      hx = dir > 0 ? right - g.rr(200, 250) : i === 1 ? g.rr(460, 560) : left + g.rr(195, 250); a = Math.min(last, hx) + 100; b = Math.max(last, hx) - 100;
      if (b - a > 40) {
        px = g.rr(a + (dir > 0 ? 40 : 0), b - (dir > 0 ? 0 : 40)); var what = g.int(0, 2);
        if (what === 0) { py = g.rr(45, 75); g.block(px - 28, y - py, px + 28, y + 4); if (n > 1) g.spot(px, y - py - 24); }
        else if (what === 1) { g.sill(px - 70, y, g.rr(20, 34)); g.sill(px + 70, y, g.rr(20, 34)); if (n > 1) g.spot(px, y - 24); }
        else { py = g.rr(66, 80); g.block(px - g.rr(70, 100), y - py - 22, px + g.rr(70, 100), y - py); if (n > 1) g.spot(px, y - py - 46); }          // a bench: the ball rolls through below it
      }
      g.spring(hx, y);
      if (i === fl) { g.star(hx + g.rr(-10, 10), y - g.rr(190, 215), 'spring'); break; }
      y -= s; a = hx - g.rr(54, 66); b = hx + g.rr(54, 66); g.block(left, y, a, y + 22); g.block(b, y, right, y + 22);
      if (n > 1) { g.spot(hx, y - g.rr(30, 50), 'spring', { like: 0.8 }); g.spot(dir > 0 ? Math.min(b + 100, right - 40) : Math.max(a - 100, left + 40), y - 24); } last = hx; dir = -dir;
    }
    g.twist('crates', function () { g.crates(hx < 600 ? hx + 90 : hx - 118, 1, 2, y); });
  }
} });

/* an updraft carries the ball up a shaft; at the top it has to get off */
DP.kind({ id: 'draft', fam: 'up', min: 5, build: function (g) {
  var v = g.variant(['chimney', ['window', 12], ['geysers', 16]]), n = g.n, more = n > 1 || g.level > 15, low = g.rr(670, 710), wd = g.rr(100, 130), xa = g.rr(400, 560), xb = xa + 30 + wd, hole = g.lerp(105, 80), up = g.rr(90, 190), i, top, x, y;
  function last() { return g.stars[g.stars.length - 1]; }
  if (v === 'chimney' && !more) {                   // at the foot of a cliff
    top = g.lerp(440, 270) * g.rr(0.92, 1.05);
    g.enter(g.rr(280, 340), low, up, [[xb, low], [xb + 6, top]]); g.cliff(xb, top);
    g.block(xa, top - g.rr(0, 60), xa + 30, low - hole); g.jet(xa + 30, xb + 3, top - 50, low); g.star(g.rr(xb + 180, 1140));
    g.twist('blade', function () { return g.blade(xb + 90, top - 95); }); g.twist('gust', function () { return g.gust(xb + 20, top - 140, xb + 130, top - 6); }); g.twist('patrol', function () { return g.guard(xb + 40, last().x - 45); });
  } else if (v === 'chimney') {                     // chimneys that lead up to the next height: the second one stands in a hollow behind the first hill, or on the hill there is a free column of air beside a high ledge
    var two = n > 4 || (n > 1 && g.chance(0.55)), t1 = low - g.rr(210, 290), t2 = t1 - g.rr(130, 190), xm, l2 = Math.min(low, t1 + g.rr(150, 230)); wd = g.rr(100, 122); up = g.rr(90, 150);
    xa = two ? g.rr(300, 350) : g.rr(360, 460); xb = xa + 30 + wd; xm = xb + g.rr(200, 250); var a2 = xm + g.rr(98, 112), b2 = a2 + 30 + wd;
    g.enter(two ? g.rr(210, 250) : g.rr(250, 320), low, up, [[xb, low], [xb + 6, t1]].concat(two ? [[xm, t1], [xm + 6, l2], [b2, l2], [b2 + 6, t2]] : [])); g.cliff(xb, t1); if (two) g.cliff(b2, t2);
    g.block(xa, t1 - g.rr(0, 50), xa + 30, low - hole); g.jet(xa + 30, xb + 3, t1 - 50, low); if (n > 1) g.spot(xa + 30 + wd / 2, t1 + g.rr(10, 70), 'updraft');
    if (two) {
      if (n < 3 && g.chance(0.7)) g.spike((xb + xm) / 2 - g.rr(26, 40), (xb + xm) / 2 + g.rr(26, 40)); else if (g.chance(0.4)) { y = g.rr(50, 90); x = (xb + xm) / 2 + g.rr(-20, 30); g.wall(x - 34, x + 34, t1 - y); g.spot(x, t1 - y - 24); } else g.spot(g.rr(xb + 100, xm - 50));
      g.spot(xm + 52); g.block(a2, t2 - g.rr(0, 50), a2 + 30, l2 - hole); g.jet(a2 + 30, b2 + 3, t2 - 50, l2); g.spot(a2 + 30 + wd / 2, t2 + g.rr(10, 70), 'updraft'); x = b2 + g.rr(80, 100);
      if (n < 4 && g.chance(0.7)) { g.wall(x, x + 20, t2 - 84); g.block(x, t2 - 106, x + g.rr(100, 120), t2 - 84, 'ceil'); g.star(x + 64, t2 - 24); }         // a hut at the top, open on the far side
      else g.star(g.rr(b2 + 130, 1145));
    } else {
      x = g.rr(xb + 210, xb + 270); y = t1 - g.rr(170, 230); if (n < 4 && g.chance(0.6)) g.spike(xb + 70, x - g.rr(50, 70)); else if (n > 1) g.spot(g.rr(xb + 100, x - 70)); g.jet(x, x + 96, y - 20, t1); if (n > 1) g.spot(x + 48, y + 6, 'updraft'); top = x + g.rr(270, 340); g.block(x + 140, y + 30, top, y + 54);
      if (g.chance(n < 4 ? 0.75 : 0.4)) { g.block(x + 140, y - 72, x + 162, y + 30); g.block(x + 140, y - 94, top - g.rr(0, 50), y - 72, 'ceil'); }        // a hut on the ledge, open on the far side
      g.star(x + 215, y + 6);
      if (n > 3 || g.chance(0.3)) g.spot(g.rr(x + 180, x + 280));
    }
    g.twist('blade', function () { return g.blade(xb + 75, t1 - 95, 60); }); g.twist('gust', function () { return g.gust(xb + 20, t1 - 140, xb + 120, t1 - 6); }); g.twist('patrol', function () { return two ? g.guard(b2 + 30, 1190) : g.guard(xb + 30, x - 20); });
  } else if (v === 'window' && !more) {             // free-standing, with a window half way up: the star's room is behind it
    t2 = g.rr(120, 170); var yw = g.lerp(430, 330) * g.rr(0.95, 1.05), wh = g.lerp(105, 85), xr = xb + 30, len = g.lerp(230, 330);
    g.enter(Math.min(xa - 90, g.rr(280, 340)), low, up);
    g.block(xa, t2, xa + 30, low - hole); g.block(xb, t2, xr, yw - wh); g.block(xb, yw, xr, low + 10); g.jet(xa + 30, xb, t2 - 10, low);
    g.block(xr, yw, xr + len, yw + 24); g.block(xr, yw - wh - 24, xr + len, yw - wh, 'ceil'); g.block(xr + len, yw - wh - 24, xr + len + 24, yw + 24);
    g.star(xr + len - g.rr(50, 90), yw - 30);
    g.twist('spikes', function () { g.spike(xa - 80, xa - 20); });
  } else if (v === 'window') {                      // a tall shaft with rooms on both sides, one above the other; then over the roof and down on the far side
    var rooms = n < 2 ? g.int(2, 3) : n < 3 ? 2 : g.int(n > 4 ? 3 : 2, 4), side = g.chance(0.5) ? 1 : -1, storey = g.rr(103, 108), cut = { '1': [], '-1': [] }, end = 0, roof = 0, first = low - g.rr(160, 185); wh = g.rr(86, 94);
    xa = g.rr(430, 500); wd = g.rr(112, 130); xb = xa + 30 + wd; xr = xb + 30; up = g.rr(60, 130); g.enter(g.rr(240, 300), low, up); if (n > 1) g.spot(xa + 30 + wd / 2, first + g.rr(20, 40), 'updraft');
    for (i = 0; i < rooms; i++, side = -side) {
      y = first - i * storey; len = g.rr(170, side > 0 ? 310 : 270); var e = side > 0 ? xr + len : xa - len, open = g.chance(0.4), a = Math.min(e, side > 0 ? xr : xa), b = Math.max(e, side > 0 ? xr : xa);
      cut[side].push(y); g.block(a, y, b, y + 24); g.block(open && side < 0 ? a + len * 0.4 : a, y - wh - 24, open && side > 0 ? xr + len * 0.6 : b, y - wh, 'ceil');
      if (open) g.block(e - (side > 0 ? 12 : 0), y - g.rr(16, 26), e + (side > 0 ? 0 : 12), y); else g.block(side > 0 ? e : e - 22, y - wh - 24, side > 0 ? e + 22 : e, y + 24);
      if (i === rooms - 1) g.star(e - side * g.rr(44, 70), y - 24); else if (n > 1) g.spot(e - side * g.rr(44, 70), y - 24);
      if (side > 0) { end = Math.max(end, e + 22); roof = y - wh - 24; }
    }
    t2 = y - wh - g.rr(24, 34);
    [[xa, -1, low - hole], [xb, 1, low + 10]].forEach(function (q) { var bot = q[2]; cut[q[1]].forEach(function (yy) { g.block(q[0], yy, q[0] + 30, bot); bot = yy - wh; }); g.block(q[0], t2, q[0] + 30, bot); });
    g.jet(xa + 30, xb, t2 - 10, low);
    if (n > 2) {                                    // the way back to the ground
      if (roof) g.spot(xr + g.rr(80, 110), roof - 24, 'stand', { like: 0.7 });
      if (end < 980 && g.chance(0.5)) { x = g.rr(Math.max(end + 90, 1000), 1090); y = g.rr(330, 520); g.wall(x - 32, x + 32, y); g.spot(x, y - 24); }
      g.spot(g.rr(xr + 70, Math.max(end, xr + 200) - 40));
    }
    g.twist('spikes', function () { g.spike(xa - 80, xa - 20); });
  } else {                                          // columns of air rise out of a ravine, pillars of different heights between them
    var k = n < 4 ? g.int(2, 3) : n < 5 ? 3 : g.int(3, 4), pw = g.rr(66, 84), w = k === 4 ? g.rr(110, 122) : k === 3 ? g.rr(125, 155) : g.rr(150, 180), x0 = g.rr(150, 240), t = [g.rr(560, 640)], x1;
    for (i = 1; i <= k; i++) { y = t[i - 1] - (g.chance(i === 1 ? 1 : 0.72) ? 1 : -1) * g.rr(50, 130); t.push(Math.max(200, Math.min(620, y))); }
    x1 = x0 + k * w + (k - 1) * pw; g.ground([[0, t[0] - 70], [70, t[0] - 60], [x0, t[0], 's'], [x1 - 1, t[0]], [x1, t[k]], [1200, t[k]]]); g.pit(x0, x1); g.ball(45);
    for (i = 1, x = x0; i <= k; i++, x += w + pw) {
      y = Math.min(t[i - 1], t[i]); g.jet(x, x + w, y - 135, 830); if (n > 1) g.spot(x + w / 2, y - g.rr(116, 122), 'updraft');
      if (i < k) { g.block(x + w, t[i], x + w + pw, 830); if (n > 1) g.spot(x + w + pw / 2, t[i] - 24); }
    }
    if (x1 < 850 && g.chance(0.6)) { x = g.rr(x1 + 150, x1 + 230); y = t[k] - g.rr(80, 160); if (n > 2) g.spot(x1 + g.rr(45, 60)); g.wall(x - 34, x + 34, y); g.star(x, y - 24); } else g.star(g.rr(x1 + 90, Math.min(x1 + 260, 1150)));
    g.twist('gust', function () { return g.gust(x1 + 10, t[k] - 130, x1 + 90, t[k] - 6); }); g.twist('blade', function () { return g.blade(x0 + w + pw / 2, t[1] - 110, 50); });
  }
} });

/* a gliding platform is the only way across: over a ravine with an island in it, there on one deck and back on another, up a mountain, or down a canyon from terrace to terrace */
DP.kind({ id: 'ferry', fam: 'cross', min: 4, build: function (g) {
  var v = g.variant(['level', ['up', 10], ['down', 13]]), n = g.n, first = g.first !== false, last = g.last !== false, x0 = g.rr(170, 280), x1 = Math.min(1010, x0 + g.lerp(360, 640) * g.rr(0.92, 1.05)), hw = g.lerp(82, 56), w = g.lerp(0.7, 1.15), ph = g.rr(0, 6.28), deep = 745, y0, y1, c, s, i, xb, keep = [];
  function ferry(xa, xb, ya, yb, like) {            // between the edges xa and xb, from height ya to yb; like: with a place for a star over its way, that often (0: none), not above another one or what is in `keep`
    var a = (xb - xa) / 2 - hw - 16, m = (xa + xb) / 2, up = yb == null ? 0 : (yb - ya) / 2, x = m + a * 0.8, k, q, d, bd = -1; ph += 2.1;
    if (!up) for (k = 0; k < 6; k++) { q = m + a * g.rr(-0.75, 0.75); d = Math.min.apply(null, keep.map(function (o) { return Math.abs(o - q); }).concat(110)); if (d > bd) { bd = d; x = q; } }
    if (like) keep.push(x);
    g.mover(m, ya + 10 + up, hw, a, up, Math.min(w, 185 / a) * g.rr(0.9, 1.1), ph); if (like) g.spot(x, ya - 21 + Math.min(0, 2 * up), 'glide', { like: like });
  }
  function hut(c, y, open, above) {                 // a shelter: a back wall and a roof, 116 wide; open 1: towards the right. A star in it, one on the roof (that one first when the ball comes from above)
    var h = g.rr(114, 130); open = open || (g.chance(0.5) ? 1 : -1); g.block(c - open * 50 - 8, y - h, c - open * 50 + 8, y + 6); g.block(c - 64, y - h - 18, c + 64, y - h, 'ceil');
    var two = n > 2 || g.chance(0.3); if (two && above) g.spot(c + open * 38, y - h - 42); g.spot(c - open * 8, y - 24, 'nook', { like: 1.3 }); if (two && !above) g.spot(c + open * 38, y - h - 42);
  }
  function house(c, y, open, above) { if (g.chance(n > 2 ? 0.75 : 0.4)) return hut(c, y, open, above); var h = g.chance(0.6) ? g.rr(50, 120) : 0; if (h) g.block(c - 30, y - h, c + 30, y + 8); g.spot(c, y - h - 24); }          // a hut, a post or nothing
  function below(xa, xb) { if (spiky) g.spike(xa + 12, xb - 12, deep); else g.pit(xa + 7, xb - 7); }
  var spiky = v === 'down' || g.chance(0.6);
  if (n === 1 && g.level < 16) {
    y0 = v === 'up' ? g.rr(560, 620) : v === 'down' ? g.rr(270, 330) : g.rr(380, 540); y1 = v === 'up' ? y0 - g.lerp(170, 330) : v === 'down' ? y0 + g.rr(220, 270) : y0 + g.rr(-20, 60);
    g.ground([[0, y0], [x0, y0], [x0 + 6, deep], [x1 - 6, deep], [x1, y1], [1200, y1]]); g.spike(x0 + 12, x1 - 12, deep);
    if (v === 'level') g.mover((x0 + x1) / 2, Math.min(y0, y1) + 10, hw, (x1 - x0) / 2 - hw - 16, 0, w, ph);
    else if (v === 'up') g.mover((x0 + x1) / 2, (y0 + y1) / 2 + 10, hw, (x1 - x0) / 2 - hw - 16, (y1 - y0) / 2, w, ph);                            // a cable car to the high bank
    else {                                          // two platforms, one below the other
      var a = (x1 - x0) / 4 + 12 - hw / 2;
      g.mover(x0 + 16 + hw + a, y0 + 12, hw, a, 0, w, ph); g.mover(x1 - 16 - hw - a, (y0 + y1) / 2 + 20, hw, a, 0, w * 0.87, ph + 2);
    }
    g.ball(g.rr(60, x0 - 60)); g.star(g.rr(x1 + 80, 1140));
    g.twist('blade', function () { return g.blade((x0 + x1) / 2, (y0 + y1) / 2 - 110); }); g.twist('patrol', function () { return g.guard(x1 + 4, g.stars[0].x - 45); });
  } else if (v === 'level') {
    var back = first && last && g.chance([0, 0, 0, 0.3, 0.6, 0.7][n]), xi, wi = g.rr(40, 65), yi, two = back || n > 2 || g.chance(0.5);
    hw = Math.min(hw, 60); x0 = g.rr(130, 200); x1 = back ? g.rr(890, 910) : x0 + (two ? g.rr(680, 760) : g.rr(420, 560)); y0 = back ? g.rr(560, 640) : g.rr(340, 580); y1 = y0 + (back ? g.rr(-50, 50) : g.rr(-90, 90)); xi = (x0 + x1) / 2 + g.rr(-50, 50); yi = back ? Math.min(y0, y1) + g.rr(-60, 50) : (y0 + y1) / 2 + g.rr(-110, 80);
    g.ground([[0, y0], [x0, y0], [x0 + 6, deep], [x1 - 6, deep], [x1, y1], [1200, y1]]);
    if (two) {                                      // an island: a pillar, or a slab on a thinner one; sometimes with a gatehouse on it
      var gate = !back && g.chance(n > 3 ? 0.75 : 0.3); if (gate) yi = Math.max(yi, 370);
      if (g.chance(0.5)) { g.block(xi - wi, yi, xi + wi, yi + 26); s = wi * 0.45; g.block(xi - s, yi + 26, xi + s, 830); } else { g.block(xi - wi, yi, xi + wi, 830); s = wi; }
      if (spiky) { g.spike(x0 + 12, xi - s - 4, deep); g.spike(xi + s + 4, x1 - 12, deep); } else below(x0, x1);
      ferry(x0, xi - wi, Math.min(y0, yi), null, 1.2); g.spot(xi, yi - 24);
      if (gate) { i = yi - g.rr(102, 116); s = i - g.rr(40, 130); g.block(xi - wi, s, xi + wi, i); g.spot(xi, s - 24); }
      ferry(xi + wi, x1, Math.min(y1, yi), null, 1.2);
    } else { below(x0, x1); ferry(x0, x1, Math.min(y0, y1), null, 1.4); xi = (x0 + x1) / 2; yi = Math.min(y0, y1); }
    if (!back) house(x1 + g.rr(150, 190), y1);
    else {                                          // the upper deck, and a lift or a ledge half way up to it
      var xd = g.rr(1070, 1090), yu = g.rr(200, 270), yb = Math.max(200, yu + g.rr(-60, 60)); xb = g.rr(140, 230);
      g.spot(g.rr(1125, 1150), y1 - 24); g.block(xd, yu, 1200, yu + 22); c = xd - 78;
      if (g.chance(0.6)) { s = 46; c -= 2 * s + 14; g.mover(xd - 74 - s, (y1 - 80 + yu) / 2 + 5, s, 0, (y1 - 90 - yu) / 2, g.lerp(0.6, 0.9), ph); }
      else { i = (y1 + yu) / 2 + g.rr(-20, 20); g.block(1200 - g.rr(70, 100), i, 1200, i + 20); g.spot(1160, i - 24); }
      g.spot(1140, yu - 24); i = (xb + c) / 2 + g.rr(-40, 40);
      if (g.chance(0.4)) { ferry(i + 55, c, yu, null, 1.4); g.slab(i, yu + 9, 110); g.spot(i, yu - 24); ferry(xb, i - 55, Math.min(yu, yb), null, 1); } else ferry(xb, c, Math.min(yu, yb), null, 1.4);
      g.block(0, yb, xb, yb + 22); if (g.chance(0.5)) hut(66, yb, 1); else g.spot(g.rr(40, 90), yb - 24);
    }
    g.twist('blade', function () { return two ? g.blade((xi + wi + x1) / 2, Math.min(y1, yi) - 125, 60) : g.blade(xi, yi - 125, 70); });
  } else if (v === 'up') {                          // cable cars up a mountain; behind it terraces or ledges lead down again
    var far = g.chance([0, 0.2, 0.3, 0.5, 0.8, 1][n]) ? g.pick(last ? ['steps', 'ledges', 'car'] : ['steps', 'car']) : '', x2, x3, yl, yn, xs; two = far !== 'car' && (n > 2 || g.chance(0.6));
    hw = Math.min(hw, 54); x0 = g.rr(130, 170); x2 = x0 + (two ? g.rr(530, 610) : g.rr(330, 420)); x3 = far ? x2 + g.rr(200, 240) : 1200; y0 = g.rr(590, 650); y1 = g.rr(210, 330); s = (x0 + x2) / 2 + g.rr(-25, 25); i = y0 + (y1 - y0) * g.rr(0.42, 0.6);
    yl = y1 + g.rr(110, 160); yn = yl + g.rr(125, 160); xs = Math.min(x3 + g.rr(100, 120), 1060); c = x3 + g.rr(270, 340);              // xs: edge of the first terrace behind the mountain, c: where the car down arrives
    var top = far ? (x2 + x3) / 2 : x2 + g.rr(150, 210), peak = (far ? n < 5 : n < 4) && g.chance(0.35) ? g.rr(50, 90) : 0;
    g.ground([[0, y0], [x0, y0], [x0 + 6, deep], [x2 - 6, deep], [x2, y1]].concat(peak ? [[x2 + 16, y1], [top - 34, y1 - peak, 's'], [top + 34, y1 - peak], [Math.min(top + 95, x3 - 16), y1, 's']] : [], [[x3 - 6, y1]],
      !far ? [[1200, y1]] : far === 'steps' ? [[x3, yl], [xs, yl], [xs + 6, yn], [1200, yn]] : far === 'car' ? [[x3, deep], [c - 6, deep], [c, yn], [1200, yn]] : [[x3, 720], [1200, 720]]));
    if (two) { c = g.rr(38, 60); g.block(s - c, i, s + c, 830); if (spiky) { g.spike(x0 + 12, s - c - 4, deep); g.spike(s + c + 4, x2 - 12, deep); } else below(x0, x2); ferry(x0, s - c, y0, i, 0.5); g.spot(s, i - 24, 'stand', { like: 1.3 }); ferry(s + c, x2, i, y1, 0.5); }
    else { below(x0, x2); ferry(x0, x2, y0, y1, 1); }
    if (peak) g.spot(top, y1 - peak - 24); else house(top, y1, far ? 1 : 0);
    if (far === 'steps') { g.spot((x3 + xs) / 2, yl - 24); g.spot(Math.min(xs + g.rr(70, 110), 1150), yn - 24); }
    else if (far === 'ledges') { g.block(1108, yl, 1200, yl + 20); g.spot(1158, yl - 24); g.block(x3 - 8, yn, x3 + 84, yn + 20); g.spot(x3 + 40, yn - 24); g.spot(1150, 696); }
    else if (far) { below(x3, c); ferry(x3, c, y1, yn, 0.5); house(Math.min(1130, c + g.rr(90, 130)), yn, 0, true); }
    g.twist('blade', function () { return two ? g.blade(s + g.rr(-40, 40), i - 150, 60) : false; });
  } else {                                          // down a canyon with terraces on both sides; every platform leaves a gap at the end where the way goes down
    var open = !last || g.chance(0.35), three = open || n > 3 || g.chance(0.4), dy = three ? g.rr(118, 130) : g.rr(150, 180), ya = g.rr(175, 210), yB = ya + dy, yc = yB + dy, yd = yc + dy, l = g.rr(100, 160), r = open ? g.rr(20, 60) : g.rr(110, 160), gap = 78;
    hw = Math.min(hw, 60); x0 = g.rr(130, 190); x1 = x0 + (three ? g.rr(680, 780) : g.rr(560, 720)); deep = 760; xb = x1 - (three ? r : 0); c = Math.min(x1 + g.rr(110, 160), 1115);
    g.ground([[0, ya], [x0, ya], [x0 + 4, yc], [x0 + l, yc], [x0 + l + 4, deep], [xb - 4, deep]].concat(three ? [[xb, yd]] : [], open ? [[1200, yd]] : (three ? [[x1 - 4, yd]] : []).concat([[x1, yB], [1200, yB]])));
    if (open) g.block(x1, yB, c + 70, yB + 26);     // the right side is open: its upper terrace is a slab, the way goes on below it
    s = (x0 + l + xb) / 2 + g.rr(-60, 60); if (n > 3 || g.chance(0.4)) keep.push(s);
    ferry(x0, x1 - gap, yB, null, 1.2); house(c, yB, open ? -1 : 0, true); ferry(x0 + l + gap, x1, yc, null, 1.2); g.spot(x0 + l / 2);
    if (three) ferry(x0 + l + 4, xb - gap, yd, null, keep[0] === s ? 0 : 1);
    if (keep[0] === s) {                            // a shelter among the spikes
      g.wall(s - 60, s + 60, deep - 24); g.block(s - 60, deep - 116, s - 46, deep - 24); g.block(s - 72, deep - 128, s + 62, deep - 116, 'ceil'); g.spot(s - 8, deep - 48, 'nook'); g.spike(x0 + l + 14, s - 66, deep); g.spike(s + 66, xb - 14, deep); } else g.spike(x0 + l + 14, xb - 14, deep);
    if (three) g.spot(open ? g.rr(x1 + 60, c + 40) : x1 - r / 2);
  }
  if (n > 1 || g.level > 15) { g.ball(g.rr(50, x0 - 60)); if (n === 1) g.pick(g.places.slice(1)).must = true; g.twist('patrol', function () { return v === 'down' ? false : g.guard(x1 + 4, x1 + 90); }); }
  g.twist('gust', function () { return v === 'up' ? false : g.gust(x1 - 150, y1 - 160, x1 - 10, y1 - 4); });
} });

/* a ready-made scale: a weight on one end throws the ball up from the other. In front of a tower or between two, at the bottom of a well, or one at every step of a hillside */
DP.kind({ id: 'scale', fam: 'up', min: 6, build: function (g) {
  var v = g.variant(['tower', ['well', 9], ['stairs', 16]]), n = g.n, first = g.first !== false, last = g.last !== false, plain = n === 1 && g.level < 16, low = g.rr(680, 720), h = g.lerp(170, 265) * g.rr(0.94, 1.03), x, top = low - h, i, c, y;
  function ledge(xa, xb, y0) { g.block(xa, y0, xb, y0 + 18); g.spot((Math.max(xa, 0) + Math.min(xb, W)) / 2, y0 - 24); }
  function thrown(cx, y0) { g.spot(cx - g.rr(25, 95), y0 - g.rr(225, 300), 'throw', { like: 1.4 }); }                  // where the ball flies when the right end gets the weight
  function niche(xa, xb, y0, y1, open) {            // a block with a hollow at its foot, open to one side (1: to the right); its top is y0, the ground y1
    var hh = g.rr(92, 112), f = y1 - 24; g.block(xa, y0, xb, f - hh); g.block(open > 0 ? xa : xb - 24, f - hh, open > 0 ? xa + 24 : xb, f); g.block(xa, f, xb, y1 + 10); g.feature('wall', xa, xb, { top: y0 });
    g.spot(open > 0 ? xa + 68 : xb - 68, f - 24, 'nook');
  }
  function hut(cx, y0, open) {                      // a shelter: a back wall and a roof; open 1: towards the right. A star in it, one on the roof
    var hh = g.rr(114, 130); g.block(cx - open * 50 - 8, y0 - hh, cx - open * 50 + 8, y0 + 6); g.block(cx - 64, y0 - hh - 18, cx + 64, y0 - hh, 'ceil');
    g.spot(cx - open * 8, y0 - 24, 'nook', { like: 1.2 }); if (n > 2 || g.chance(0.3)) g.spot(cx + open * 38, y0 - hh - 42);
  }
  if (v === 'tower') {
    var two = g.chance([0, 0.2, 0.3, 0.5, 0.8, 1][n]) && !plain, wt = two ? g.rr(130, 190) : g.rr(150, 240), xt, x2, xs, t2;
    x = two ? g.rr(215, 250) : g.rr(270, 400); xt = x + g.rr(150, two ? 165 : 190); g.ground([[0, low], [1200, low]]); if (first) g.wall(x - 122, x - 106, low - 60);
    if (!plain) thrown(x, low);
    if (first && n > 2 && !two) ledge(-10, g.rr(85, 130), low - g.rr(200, 330));
    if (two) {                                      // the second scale stands in the yard between the towers
      x2 = xt + wt + g.rr(145, 165); xs = x2 + g.rr(150, 165); t2 = low - (low - top) * g.rr(0.75, 1.35); g.spot(xt + wt / 2, top - 24); if (g.chance([0, 0.4, 0.4, 0.4, 0.8, 1][n])) niche(xt, xt + wt, top, low, 1); else g.wall(xt, xt + wt, top);
      g.scale(x2, low); g.spot(x2 + g.rr(-90, 50), low - g.rr(235, 310), 'throw', { like: 1.4 }); c = last && g.chance(0.5) ? W : Math.min(1130, xs + g.rr(n > 4 ? 175 : 140, 220)); g.wall(xs, c, t2);
      if (c - xs > 170 && g.chance(n > 4 ? 1 : 0.6)) hut(xs + (c - xs) / 2 + 20, t2, last ? -1 : 1); else g.spot((xs + Math.min(c, 1150)) / 2, t2 - 24);
    } else if (plain) { g.wall(xt, xt + wt, top); g.star(xt + wt - g.rr(40, 70), top - 24); }
    else {
      if (g.chance(0.6)) { g.wall(xt, xt + wt, top); hut(xt + wt / 2 + 10, top, g.chance(0.5) ? 1 : -1); } else { i = g.chance(0.5); if (i) g.spot(xt + wt / 2, top - 24); niche(xt, xt + wt, top, low, 1); if (!i) g.spot(xt + wt / 2, top - 24); }
      if (n > 3 || g.chance(0.4)) { c = xt + wt + g.rr(150, 210); y = low - g.rr(90, 170); g.wall(c, c + 74, y); g.spot(c + 37, y - 24); }           // a lower block behind the tower
    }
    g.twist('gust', function () { return g.gust(xt, top - 130, xt + 70, top - 6); }); g.twist('spikes', function () { g.spike(x + 100, xt - 6); }); g.twist('blade', function () { return two ? g.blade(xt + wt + 10, top - 110, 60) : false; });
  } else if (v === 'well') {                        // out of a deep well
    x = g.rr(420, n > 2 ? 600 : 680); if (n > 2) h = Math.max(h, g.rr(225, 285)); top = low - h; var xl = x - 106, xw = xl - g.rr(50, 100), xr = x + g.rr(155, 200), edge = g.rr(0, 60), roof;        // the ledge keeps the ball on the beam, the wall stays clear of its flight
    if (n > 2) { xw = xl - g.rr(85, 110); xr = x + g.rr(178, 215); }
    g.ground([[0, top - edge], [xw - 6, top - edge], [xw, low - 60], [xl - 3, low - 60], [xl, low], [xr, low], [xr + 6, top], [1200, top]]); roof = !plain && (first || last) && g.chance([0, 0.4, 0.4, 0.6, 0.8, 1][n]);
    i = g.chance(0.5); if (n > 3 || (n > 1 && i)) ledge(xr - (n > 2 ? 72 : 60), xr + 6, low - g.rr(125, 150)); if (n > 3 || (n > 2 && !i)) ledge(xw - 4, xw + 70, low - 60 - g.rr(125, 140));
    if (!plain) g.spot(x - g.rr(0, 60), top - g.rr(20, 60), 'throw', { like: 1.3 });
    c = Math.min(1110, xr + g.rr(150, 260)); i = g.int(0, 2);
    function bank() { if (plain) g.star(g.rr(xr + 130, 1140)); else if (i === 0) g.spot(c); else if (i === 1) hut(c, top, last ? -1 : 1); else { y = top - g.rr(60, 150); g.wall(c - 34, c + 34, y); g.spot(c, y - 24); } }
    if (roof) {                                     // a roof over it, on one post
      y = top - g.rr(170, 200) - edge; var left = first, xp = left ? xw - g.rr(20, 40) : xr + g.rr(26, 46), far = left ? xr - g.rr(20, 70) : xw + g.rr(20, 70);
      if (left && last) bank(); if (left && !last) g.spot(g.rr(60, xp - 110)); g.block(xp - 8, y, xp + 8, (left ? top - edge : top) + 6); g.block(Math.min(xp, far) - 16, y - 18, Math.max(xp, far) + 16, y, 'ceil'); g.spot((xp + far) / 2, y - 42); if (left && last) g.spot(g.rr(60, xp - 110)); else bank();
    } else bank();
    g.twist('gust', function () { return g.gust(xr - 10, top - 130, xr + 100, top - 6); }); g.twist('blade', function () { return g.blade(xr + 40, top - 95); }); g.twist('patrol', function () { return plain ? g.guard(xr + 10, g.stars[g.stars.length - 1].x - 45) : false; });
  } else {                                          // from terrace to terrace
    var e1 = g.rr(375, 415), e2 = e1 + g.rr(395, 420), m, r, three = n > 2 || g.chance(0.6); low = g.rr(705, 730); m = low - g.rr(165, 215); r = three ? m - g.rr(150, 195) : m; x = e1 - g.rr(150, 165); top = m;
    g.ground([[0, low], [e1, low], [e1 + 6, m]].concat(three ? [[e2, m], [e2 + 6, r]] : [], [[1200, r]])); g.cliff(e1, m); if (three) g.cliff(e2, r); if (first) g.wall(x - 122, x - 106, low - 60);
    thrown(x, low); if (first && g.chance(n > 4 ? 1 : 0.5)) ledge(-10, g.rr(85, 120), m - g.rr(60, 160));
    c = e2 - g.rr(150, 165); if (three) { g.spot(e1 + 42); g.scale(c, m); thrown(c + 20, m); }
    if (n > 3 && r > 250 && !last) gallery(); c = three ? g.rr(e2 + 190, 1110) : e1 + g.rr(200, 330); if (g.chance(n > 4 ? 1 : 0.6)) hut(c, r, last ? -1 : 1); else { y = r - g.rr(50, 130); g.wall(c - 34, c + 34, y); g.spot(c, y - 24); }
    if (n > 3 && r > 250 && last) gallery();
    function gallery() { c = e2 - g.rr(5, 45); y = r - g.rr(130, 170); g.slab(c, y, g.rr(110, 150), 0); g.spot(c, y - 33); }
    g.twist('blade', function () { return g.blade(e1 + 20, m - 110, 60); });
  }
  if (n === 1 && !plain) g.pick(g.places.slice(1)).must = true;
  g.scale(x, low); g.ball(x - 82, low - 40);
} });

/* a platform that goes up and down */
DP.kind({ id: 'lift', fam: 'up', min: 11, build: function (g) {
  var v = g.variant(['one', ['two', 16], ['storeys', 16]]), n = g.n, more = n > 1 || g.level > 15, low = g.rr(650, 700), hw = g.lerp(70, 52), w = g.lerp(0.75, 1.15), ph = g.rr(0, 6.28), x = g.rr(300, 460), h = g.lerp(210, 380), top, i, y;
  function isle(cx, y0, len) { if (g.chance(0.5)) g.slab(cx, y0 + 9, len); else g.block(cx - len / 2, y0, cx + len / 2, y0 + g.rr(26, 46)); g.spot(cx + g.rr(-0.25, 0.25) * len, y0 - 24); }        // a piece of floor in the air with a star
  function ride(x0, x1, y0, y1, k) { g.mover((x0 + x1) / 2, (y0 + y1) / 2 + 7, hw, 0, Math.abs(y0 - y1) / 2, w * (1 - k * 0.07), ph + k * 2); }                // a platform between x0 and x1; its upper side goes from y0 to y1
  if (v === 'one' && !more) {                       // up the cliff
    top = low - h; var xc = x + hw * 2 + 14;
    g.ground([[0, low - 14], [x, low - 14], [x + 4, low], [xc, low], [xc + 6, top], [1200, top]]); g.cliff(xc, top);
    ride(x + 4, xc, low - 14, top, 0); g.ball(g.rr(60, x - 120)); g.star(g.rr(xc + 150, 1140));
    g.twist('blade', function () { return g.blade(xc + 60, top - 95); }); g.twist('gust', function () { return g.gust(xc + 16, top - 130, xc + 110, top - 6); }); g.twist('patrol', function () { return g.guard(xc + 16, g.stars[0].x - 45); });
  } else if (v === 'one') {                         // up one side of a mountain and down the other: ledges beside the first lift, a hut on the top, spikes under the second lift
    low = g.rr(680, 720); h = g.rr(330, 400); top = low - h; x = g.rr(340, 400); xc = x + hw * 2 + 16; var xr = xc + g.rr(250, 330), xe = xr + hw * 2 + 24, y2 = g.chance(0.6) ? top + g.rr(130, 240) : top - g.rr(60, 110), up = g.rr(70, 100), peak = Math.min(top, y2), len = g.rr(110, 150);
    g.ground([[0, low - 54], [90, low - 54], [g.rr(200, 240), low - 14, 's'], [x, low - 14], [x + 4, low], [xc, low], [xc + 6, top], [xr, top], [xr + 6, 765], [xe - 6, 765], [xe, y2], [1200, y2]]); g.cliff(xc, top);
    ride(x + 4, xc, low - 14, top, 0); g.spike(xr + 14, xe - 14, 765); ride(xr + 4, xe - 4, Math.max(top, y2), peak - up, 1); g.ball(g.rr(45, 70));
    if (n > 1) {
      isle(x - 22 - len / 2, low - h * g.rr(0.4, 0.52), len); if (n > 3 || g.chance(0.4)) isle(Math.max(x - g.rr(200, 230), 180), low - h * g.rr(0.76, 0.9), g.rr(110, 140));
      g.spot((x + xc) / 2 + 2, top - 24, 'glide');
    }
    var xh = (xc + xr) / 2, hut = n < 3 && g.chance(0.6) ? 3 : g.int(0, 2); y = g.rr(50, 90);
    if (hut === 0) { g.wall(xh - 36, xh + 36, top - y); if (n > 1) g.spot(xh, top - y - 24); }
    else if (hut === 1) { g.wall(xh - 70, xh - 50, top - 88); g.block(xh - 70, top - 110, xh + g.rr(40, 66), top - 88, 'ceil'); if (n > 1) g.spot(xh - 6, top - 24); }          // open on the far side
    else if (hut === 3) g.spike(xh - g.rr(30, 45), xh + g.rr(30, 45));
    else if (n > 1) g.spot(g.rr(xc + 120, xr - 60));
    if (n > 2) g.spot((xr + xe) / 2, peak - up - 24, 'glide'); g.star(g.rr(xe + 80, Math.min(xe + 220, 1150)));
    g.twist('blade', function () { return g.blade(xc + 60, top - 95, 60); }); g.twist('gust', function () { return g.gust(xc + 16, top - 130, xc + 110, top - 6); }); g.twist('patrol', function () { return g.guard(xe + 4, 1190); });
  } else if (v === 'storeys') {                     // a lift in front of an open house: get off at the right moment. The way on leads over the roof
    var fl = n < 4 ? g.int(2, 3) : 3, s = fl < 3 ? g.rr(160, 200) : g.rr(140, 164), slope = g.rr(-85, 50), len = [], cut, out = -1; low = g.rr(690, 725); x = g.rr(230, 310); xc = x + hw * 2 + 16; h = g.rr(290, 380) - Math.min(0, slope) * fl * 0.6;
    g.ground([[0, low - 70], [80, low - 70], [g.rr(170, 210), low - 14, 's'], [x, low - 14], [x + 4, low], [xc - 4, low], [xc, low - 14], [1200, low - 14]]); g.ball(g.rr(45, 65)); low -= 14; ride(x + 4, xc - 4, low, low - fl * s, 0);
    for (i = 0; i <= fl; i++) len.push(xc + 6 + h + slope * i + g.rr(-15, 15));
    for (i = 0; i <= fl; i++) {                     // storey i: its floor (0: the ground), a wall at the back
      y = low - i * s; cut = Math.min(len[i], i < fl ? len[i + 1] : 1200); if (i) g.block(xc + 6, y, len[i], y + 20);
      if (i < fl) { g.block(cut - 20, y - s + 20, cut, y + (i ? 0 : 6)); if (g.chance(0.4)) g.sill(cut - g.rr(165, 190), y, g.rr(18, 30)); if (n > 1 || i === fl - 1) g[i === fl - 1 ? 'star' : 'spot'](cut - g.rr(50, 90), y - 24); if (i && len[i] - cut > 60 && g.chance(0.5)) out = i; }
    }
    if (n > 1) { g.spot(g.rr(xc + 90, len[fl] - 50), y - 24); if (out > 0) g.spot((len[out] + len[out + 1]) / 2, low - out * s - 24, 'stand', { like: 1.5 }); cut = Math.max.apply(null, len); if (n < 4 && g.chance(0.65)) { g.spike(cut + 24, cut + g.rr(70, 90)); cut += 90; } g.spot(Math.min(cut + g.rr(70, 150), 1150)); }
    g.twist('gust', function () { return g.gust(xc + 30, y - 130, xc + 130, y - 6); }); g.twist('blade', function () { return g.blade((xc + len[fl]) / 2, y - 100, 60); });
  } else {                                          // lifts with pillars between them, over the spikes and up
    var k = n < 3 ? 2 : n < 5 ? g.int(2, 3) : 3, pw = g.rr(80, 100), t = [g.rr(590, 640)], gap = hw * 2 + 24, x0 = g.rr(160, 240), pts, deep = 765;
    for (i = 1; i <= k; i++) t.push(Math.max(230, Math.min(620, t[i - 1] - (g.chance(i > 1 ? 0.7 : 1) ? 1 : -1) * g.rr(80, k > 2 ? 130 : 180))));
    pts = [[0, t[0]]]; for (i = 1, x = x0; i <= k; i++, x += gap + pw) { pts.push([x, t[i - 1]], [x + 4, deep], [x + gap - 4, deep], [x + gap, t[i]]); }
    g.ground(pts.concat([[1200, t[k]]])); g.ball(g.rr(50, x0 - 80));
    for (i = 1, x = x0; i <= k; i++, x += gap + pw) {
      y = Math.min(t[i - 1], t[i]) - (n > 1 ? g.rr(76, 96) : 0); g.spike(x + 12, x + gap - 12, deep); ride(x, x + gap, Math.max(t[i - 1], t[i]), y, i); if (n > 1) g.spot(x + gap / 2, y - 26, 'glide');
      if (i < k && n > 1) g.spot(x + gap + pw / 2, t[i] - 24);
    }
    x -= pw; if (x < 850 && g.chance(0.6)) { var xw = g.rr(x + 150, x + 220), hp = g.rr(70, 150); g.wall(xw - 34, xw + 34, t[k] - hp); if (n > 2) g.spot(x + g.rr(45, 60)); g.star(xw, t[k] - hp - 24); } else g.star(g.rr(x + 90, Math.min(x + 260, 1150)));
    g.twist('gust', function () { return g.gust(x + 6, t[k] - 130, x + 80, t[k] - 6); }); g.twist('blade', function () { return g.blade(x0 + gap + pw / 2, t[1] - 100, 50); });
  }
} });

})();
