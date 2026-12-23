/* Doodle - kinds of maps inside something: tunnels, windows, chests, houses, a snail shell.
   Registered in levels.js, built with its Scene helpers. Everything is written for a ball that comes from the left; half of all maps are turned round afterwards. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, DEEP = DP.H + 30;                 // DEEP: lower end of pillars that stand in a ravine

/* through the rock: galleries, pockets and bends, no room for big drawings */
DP.kind({ id: 'tunnel', fam: 'inside', min: 10, build: function (g) {
  var v = g.variant(['hole', 'bend', ['spikes', 12], ['blind', 14], ['double', 17]]), n = g.n, plain = n < 2 && g.level < 16, low = g.rr(640, 710), h = v === 'spikes' ? g.lerp(135, plain ? 104 : 114) : g.lerp(125, plain || v !== 'hole' ? 82 : 104), yc = low - h;       // plain: the small maps up to level 15; yc: ceiling of the tunnel on the ground
  var xa = plain ? g.rr(350, 450) : g.rr(290, 400), xb = plain ? g.rr(850, 990) : Math.min(960, xa + g.rr(480, 590)), yt = plain ? g.rr(190, 320) : g.rr(150, 270), a = 0, niche = false, w, m, i, c, k, s, top, tail, at, f;
  function on(x, y, like) { g.spot(x, y - 24, 'stand', { like: like || 1 }); }
  function shelf(x0, x1, y, like) { g.block(x0, y, x1, y + 18); on((x0 + x1) / 2, y, like); }
  function crown(x0, x1, y0, y1, k) {               // the top of the rock: k blocks of different heights, y0 = the highest. -> [[middle, top] ...]
    var way = g.int(0, 3), p = [], x = x0, e, q, y; for (q = 0; q < k; q++) { e = q === k - 1 ? x1 : x0 + (x1 - x0) * (q + 1) / k + g.rr(-22, 22); y = way < 2 ? ((q + way) % 2 ? g.rr(0, 0.2) : g.rr(0.7, 1)) : way < 3 ? q / k : 1 - (q + 1) / k; y = y0 + y * Math.min(130, y1 - y0 - 50); g.block(x, y, e, y1); p.push([(x + e) / 2, y]); x = e; }
    return p;
  }
  function beyond(x0) {                             // the ground behind the rock, from x0 on: a post, a step up, or a hollow and a step
    var k = g.int(0, 2), e = Math.min(1080, x0 + g.rr(125, 190)), u = g.rr(110, 250), s = x0 + g.rr(45, 65), d = g.rr(35, 65);
    if (k === 0) return { pts: [[W, low]], put: function () { on(s, low, 0.6); c = Math.min(e + 40, 1130); g.wall(c - g.rr(28, 40), c + g.rr(28, 40), low - u); on(c, low - u); } };
    if (k === 1) return { pts: [[e, low], [e + 2, low - u], [W, low - u]], put: function () { on(s, low, 0.6); on(e + g.rr(45, 70), low - u); } };
    e += 40; return { pts: [[x0, low], [(x0 + e) / 2, low + d, 's'], [e, low, 's'], [e + 2, low - u], [W, low - u]], put: function () { on((x0 + e) / 2, low + d); on(Math.min(e + g.rr(45, 70), 1160), low - u); } };
  }
  if (v === 'bend') {                               // rock up to the edge of the page: no way over it. The tunnel winds up and down
    k = plain ? 1 : n < 3 ? 2 : n < 5 ? g.int(n - 1, 3) : g.int(3, 4); s = g.lerp(108, 84); f = [low]; m = []; if (!plain) xa = k > 3 ? g.rr(265, 290) : g.rr(280, 400);
    var need = [s + 60], sum = 0, pts, up, x0, x1, y, face = !plain && g.chance(0.6); for (i = 1; i < k; i++) need.push(i % 2 ? 120 : 2 * s + 45); if (plain) need[0] = g.rr(180, 360);
    need.forEach(function (q) { sum += q; }); c = xa; i = plain ? 0 : Math.min(60, (W - 260 - xa - sum) / k); need.forEach(function (q) { c += q + i * g.rr(0, 1); m.push(c); });
    for (i = 0; i < k; i++) f.push(i % 2 ? Math.min(low, f[i] + g.rr(130, Math.max(140, low - f[i]))) : plain ? low - g.lerp(60, 160) : Math.max(h + 70, f[i] - g.rr(140, g.lerp(220, 420))));
    pts = g.entry(low, xa - 30); m.forEach(function (x, j) { pts.push([x, f[j]], [x + 2, f[j + 1]]); }); at = m[k - 1] + (k % 2 ? 60 : s + 40); y = f[k];
    if (k % 2 && !plain) { c = Math.min(1100, at + g.rr(90, 130)); top = Math.min(low, y + g.rr(130, 300)); pts.push([c, y], [c + 2, top], [W, top]); } else pts.push([W, y]); g.ground(pts); g.cliff(m[0], f[1]);
    if (face) shelf(xa - g.rr(80, 100), xa, g.rr(Math.max(150, f[1] - 120), low - h - 120), 1.3);
    for (i = 0; i <= k; i++) {                      // the ceiling, piece by piece, and the places below it
      up = i % 2; x0 = i ? m[i - 1] + (up ? -s : s) : xa; x1 = i < k ? m[i] + (up ? s : -s) : plain ? xb : at; y = f[i] - h;
      if (up && i < k && x1 - x0 > 200 && y > 200 && g.chance(0.6)) { c = (m[i - 1] + m[i]) / 2; g.block(x0, -20, c - 52, y); g.block(c - 52, -20, c + 52, y - 105); g.block(c + 52, -20, x1, y); g.spot(c, y - 62, 'nook', { like: 1.2 }); if (i < 2) niche = true; }        // a niche above the hump
      else { g.block(x0, -20, x1, y); if (i < k && (i || !face) && !plain) on(i ? (m[i - 1] + m[i]) / 2 : (xa + m[0]) / 2, f[i], i ? 1 : 0.7); }
    }
    if (plain) g.star(g.rr(xb + 70, 1150)); else if (k % 2) { on(at + 30, f[k], 0.8); on(g.surface[g.surface.length - 2][0] + g.rr(50, 65), top); } else on(Math.min(at + g.rr(60, 90), 1160), f[k]);
  } else if (v === 'hole' || v === 'spikes') {      // through the tunnel, then up onto the rock
    tail = plain ? { pts: [[W, low]] } : beyond(xb); g.ground(g.entry(low, xa - 30).concat(tail.pts)); w = plain ? g.lerp(110, 230) : g.lerp(200, 270); a = g.rr(xa + 70, xb - w - 60);
    if (plain) { g.rock(xa, xb, yt, yc); if (v === 'hole') g.pit(a, a + w); else g.spike(a, a + w); }
    else if (v === 'hole') {                        // a pillar in the ravine
      top = crown(xa, xb, yt, yc, xb - xa > 520 ? 3 : 2); g.pit(a, a + w); c = a + w / 2 + g.rr(-12, 12); m = g.rr(28, 38); i = low - g.rr(24, 38); g.block(c - m, i, c + m, DEEP); on(c, i, 1.4);
    } else {                                        // niches in the ceiling, stones among the spikes
      k = xb - xa > 530 && n > 1 ? 3 : 2; var y2 = yc - 130, x = xa, l = xa + g.rr(80, 105), r = xb - g.rr(80, 105), wa = g.rr(50, 58); top = crown(xa, xb, yt, y2, k);
      for (i = 0; i < 2 * k - 1; i++) {
        c = l + (r - l) * i / (2 * k - 2);
        if (i % 2) { m = low - g.rr(24, 36); g.wall(c - 30, c + 30, m); g.spike(at, c - 33); at = c + 33; on(c, m); }
        else { m = y2 + g.rr(0, 34); g.block(x, y2, c - wa, yc); if (m > y2 + 6) g.block(c - wa, y2, c + wa, m); x = c + wa; g.spot(c, m + 38, 'nook', { like: 1.3 }); if (!i) at = c - g.rr(30, 60); }
      }
      g.block(x, y2, xb, yc); g.spike(at, c + g.rr(30, 60));
    }
    if (plain) g.star(g.rr(xb + 70, 1150)); else { tail.put(); top.reverse().slice(0, g.last === false ? 2 : 3).forEach(function (q) { on(q[0], q[1]); }); if (g.last !== false && n > 3) shelf(xa - g.rr(80, 105), xa, g.rr(yt + 180, yc - 60)); }
  } else if (v === 'blind') {                       // the tunnel has no other end: back and over the top. Pockets in the sides, a well from above
    w = plain ? g.lerp(110, 230) : g.lerp(100, 150);
    if (plain) { g.ground(g.entry(low, xa - 30).concat([[W, low]])); a = g.rr(xa + 70, xb - w - 70); g.rock(xa, xb, yt, yc); g.pit(a, a + w); g.block(xb, yt + 30, xb + 50, low + 10); g.star(xb - 34); }
    else {
      tail = beyond(xb); g.ground(g.entry(low, xa - 30).concat(tail.pts));
      var e = xb - g.rr(40, 150), w0 = (xa + xb) / 2 - g.rr(30, 90), w1 = w0 + g.rr(115, 150), yw = yt + g.rr(110, 200), yl = yc - g.rr(24, 60), yr = yc - g.rr(0, 110), hp = g.lerp(115, 88), t1 = yt + g.rr(0, 90), t2 = yt + g.rr(0, 90), left = g.chance(0.5), right = !left || n > 3, bl = w0 - g.rr(24, 60), br = w1 + g.rr(24, 60);
      a = g.rr(xa + 80, e - w - 90); g.pit(a, a + w); g.block(e, yc, xb, low + 10); on(e - 36, low, 1.6);
      if (left && yl - hp > t1 + 30) { g.block(xa, t1, w0, yl - hp); g.block(bl, yl - hp, w0, yl); g.block(xa, yl, w0, yc); on(bl - 40, yl, 1.2); } else g.block(xa, t1, w0, yc);
      g.block(w0, yw, w1, yc); on((xa + w0) / 2, t1, 0.8); on((w0 + w1) / 2, yw, 1.4); on((w1 + xb) / 2, t2, 0.8);
      if (right && yr - hp > t2 + 30) { g.block(w1, t2, xb, yr - hp); g.block(w1, yr - hp, br, yr); g.block(w1, yr, xb, yc); on(br + 40, yr, 1.2); } else g.block(w1, t2, xb, yc); tail.put();
    }
  } else {                                          // galleries one above the other: in below, back in the middle, out again above. Either the wall on the left goes up to the edge of the page, or the way leads over the top and in from behind
    tail = beyond(xb + 45); k = n > 3 || n > 1 && g.chance(0.4) ? 2 : 1; s = g.lerp(110, 92); m = k > 1 && g.chance(0.5); at = g.chance(0.6); var y1 = yc - g.rr(24, 40), hg = g.lerp(116, 88), y3 = y1 - hg, j = g.chance(0.5) ? g.rr(20, 45) : 0, G = [[xa + g.rr(40, 60), y1, 1.6]];
    g.ground(g.entry(low, xa - 70).concat(tail.pts)); c = g.rr(xa + 60, xa + 160); if (g.chance(0.6)) g.pit(c, c + g.lerp(90, 170)); else g.spike(c, c + g.lerp(80, 150)); g.block(xa, y1, xb + j, yc);
    if (k > 1) { i = y3 - g.rr(26, 50); g.block(xa + s, i, xb + g.rr(0, 45), y3); y3 = i - hg; if (m) g.block(xb - 24, y3, xb, i); G.push([m ? xb - 24 - s / 2 : xb - 40, i, m ? 1.4 : 1.2]); }        // m: the upper gallery opens into the roof
    yt = Math.max(110, y3 - g.rr(90, 190)); g.block(xa - 40, at ? -20 : y3, xa, yc); top = crown(at ? xa : xa - 40, m ? xb - 24 - s : xb, yt, y3, xb - xa > 520 ? 3 : 2); if (m) g.block(xb - 24, y3 - g.rr(30, 60), xb, y3);
    if (!at) G.reverse(); else top.reverse(); top = top.slice(0, 2).map(function (q) { return q.concat(1); }); (at ? G.concat(top) : top.concat(G)).forEach(function (q) { on(q[0], q[1], q[2]); }); tail.put();
  }
  if (n < 2 && !plain) g.places = [g.pick(g.places.filter(function (q) { return q.like >= 1; }))];
  else if (!plain && (i = g.places.filter(function (q) { return q.like >= 1.4; })).length) g.pick(i).must = true;               // one star is always where the scene is about
  g.ball(g.from); g.twist('ice', function () { g.ice(xa - 30, v === 'bend' ? m[0] : xb); });
  g.twist('gust', function () { if (v === 'bend') return false; return g.gust(xa + 10, low - h, plain && a ? Math.min(xa + 180, a - 10) : xa + 170, low); });
  g.twist('hole', function () { if (!plain || v !== 'bend' && v !== 'double') return false; g.pit(xa + 40, xa + 40 + g.lerp(80, 130)); });
  g.twist('crates', function () { if (v === 'blind' || niche) return false; g.crates(v === 'bend' ? m[0] + 40 : v === 'double' ? xb - 90 : plain ? a + w + 24 : xb - 40, 1, Math.floor((h - 8) / 28), v === 'bend' ? f[1] : low); });
} });

/* walls across the page with openings, or a cave high up in a cliff */
DP.kind({ id: 'window', fam: 'inside', min: 11, build: function (g) {
  var v = g.variant(['one', ['cave', 12], ['two', 14]]), n = g.n, plain = n < 2 && g.level < 16, more = g.last === false, low = g.rr(640, 710), hole = g.lerp(130, 86), up = g.lerp(110, 370) * g.rr(0.85, 1.08), t = g.rr(30, 44), x = g.rr(480, 760), pts = g.entry(low, 270), a, b, c, e, f, i, k, m, r, s, y, z, X = [];       // more: another scene follows at the right end
  function on(px, py, like) { g.spot(px, py - 24, 'stand', { like: like || 1 }); }
  function wall(xw, u) { g.wall(xw, xw + t, low - u); g.block(xw, -20, xw + t, low - u - hole); }
  function shelf(x0, x1, py, like) { g.block(x0, py, x1, py + 18); on((x0 + x1) / 2, py, like); }
  function swing(cx, py, from) { var q = g.pick([-1, 1]), l = g.rr(60, 72); g.block(cx - 12, from, cx + 12, py, 'ceil'); g.block(cx - l, py, cx + l, py + 18); on(cx + q * (l / 2 + 8), py); }                        // a board that hangs from above
  if (v === 'cave' && plain) { g.ground(pts.concat([[x, low], [x + 2, low - up], [W, low - up]])); g.cliff(x, low - up); g.block(x, -20, W + 10, low - up - hole); g.star(g.rr(x + 120, 1130)); y = low - up; }
  else if (v === 'cave') {
    x = g.rr(360, 500); up = g.lerp(170, 330) * g.rr(0.85, 1.08); y = low - up; if (n > 2 || g.chance(0.5)) shelf(x - g.rr(85, 110), x, y + up * g.rr(0.35, 0.6));
    z = y - hole - g.rr(30, 60); s = g.lerp(120, 95);
    if (!more && z - hole > 90 && g.chance(0.5)) {  // two floors, joined by a chimney at the far end. The upper one is closed in front: in below, up, back; or open: in above, down at the end
      r = g.rr(1040, W - 20); e = g.chance(0.5); g.ground(pts.concat([[x, low], [x + 2, y], [W, y]])); g.cliff(x, y); c = g.rr(x + 110, r - s - 200); if (g.chance(0.5)) g.pit(c, c + g.lerp(80, 130)); else g.spike(c, c + g.lerp(80, 130));
      g.block(x - (e ? 0 : g.rr(10, 60)), z, r - s, y - hole); g.block(x, -20, W + 10, z - hole); g.block(r, z - hole, W + 10, y + 6); if (e) g.block(x, z - hole, x + 26, z); c = (x + r - s) / 2; if (n > 3) g.block(c - 20, z - 28, c + 20, z);
      f = [[x + 45, y, 0.7], [r - 60, y, 1.4], [r - s - g.rr(50, 90), z, 0.9], [c, z - 28, n > 3 ? 0.8 : 0], [x + (e ? 70 : 30), z, e ? 1.5 : 1.2]]; if (!e) f = f.slice(1).reverse(); f.forEach(function (q) { if (q[2]) on(q[0], q[1], q[2]); });
    } else {                                        // a hall behind the opening
      f = y + g.rr(110, Math.max(120, Math.min(260, 740 - y))); a = x + g.rr(85, 110); b = Math.min(a + g.rr(420, 540), more ? 1000 : 1060); e = f - g.rr(150, 260); z = Math.max(60, Math.min(y - hole, e) - g.rr(90, 170)); s = (b - a) / 3; r = b + g.rr(60, 100);
      g.ground(pts.concat([[x, low], [x + 2, y], [a, y], [a + 2, f], [b, f], [b + 2, e], [W, e]])); g.cliff(x, y); g.block(x, -20, a - 10, y - hole); g.block(a - 10, -20, more ? r : W + 10, z);
      on(x + 45, y, 0.9); on(a + s * 0.5, f); c = a + s * g.rr(1.3, 1.7); i = g.rr(80, 150); g.wall(c - 32, c + 32, f - i); on(c, f - i); on(b - s * 0.5, f); on(more ? r + 60 : Math.min(b + 80, 1160), e);
      if (z + 60 < f - i - 90) g.block(c - 26, z, c + 26, g.rr(z + 50, Math.min(z + 110, f - i - 90)), 'ceil');
    }
  } else if (v === 'two') {
    k = n > 4 || n > 3 && g.chance(0.5) ? 3 : 2;
    if (plain) { X = [g.rr(380, 480), g.rr(740, 880)]; f = [up, g.lerp(330, 90) * g.rr(0.9, 1.1)]; }
    else { a = k > 2 ? g.rr(300, 340) : g.rr(320, 380); e = g.rr(250, k > 2 ? 275 : 360); X = [a, a + e, a + 2 * e].slice(0, k); m = g.int(0, 1); f = X.map(function (_, j) { return j % 2 === m ? g.lerp(220, 390) * g.rr(0.8, 1.08) : g.lerp(95, 140) * g.rr(0.85, 1.2); }); }
    x = X[0]; up = f[0]; y = low - up; g.ground(pts.concat([[W, low]])); X.forEach(function (q, j) { wall(q, f[j]); });
    if (plain) { g.spot((X[0] + X[1]) / 2 + 20); g.star(g.rr(1000, 1140)); }
    else {
      if (up > 200) shelf(x - g.rr(75, 95), x, y + g.rr(130, up - 60));
      X.forEach(function (q, j) {                   // a star in each opening, in each room something to stand on
        var x0 = q + t, x1 = X[j + 1], p = low - g.rr(70, 200), hi = f[j] > 200; on(q + t / 2, low - f[j], 0.9);
        if (!x1) { x1 = x0 + g.rr(140, 200); g.wall(x1 - 32, x1 + 32, p); on(x1, p); }
        else if (hi) { shelf(x0, x0 + g.rr(75, 95), low - f[j] + g.rr(130, f[j] - 60)); on(x1 - 90, low, 0.8); } else { on(x0 + 90, low, 0.8); shelf(x1 - g.rr(75, 95), x1, low - f[j + 1] + g.rr(130, f[j + 1] - 60)); }
      });
    }
  } else if (plain) { y = low - up; g.ground(pts.concat([[W, low]])); wall(x, up); g.star(g.rr(x + 160, 1140)); }
  else {                                            // one wall; when it has two openings: out below and back above, or in above and down on the other side
    x = g.rr(470, 600); m = x + t; b = m + g.rr(290, 400); k = g.int(0, 2); s = n > 2 && g.chance(0.7) ? 2 : 1; r = s > 1 && !more && n > 3 && g.chance(0.6); a = s > 1 ? g.lerp(100, 160) * g.rr(0.9, 1.1) : up; i = s > 1 ? Math.min(low - 60 - hole, a + hole + g.rr(155, 195)) : a; y = low - i; c = low - g.rr(140, 250); e = g.rr(35, 65);
    g.ground(pts.concat(k === 0 ? [[m + 40, low], [(m + b) / 2, low + e, 's'], [b, low, 's'], [b + 2, c], [W, c]] : k === 1 ? [[b - 160, low], [b - 158, (low + c) / 2], [b, (low + c) / 2], [b + 2, c], [W, c]] : [[W, low]]));
    g.wall(x, m, low - a); if (s > 1) g.block(x, y, m, low - a - hole); g.block(x, -20, m, y - hole); z = s > 1 ? i - a - hole : i - 40; f = function () { swing(x - g.rr(170, 230), Math.max(150, y + g.rr(-60, 70)), -20); };
    if (!r) { f(); if (z > 150) shelf(x - g.rr(75, 95), x, y + g.rr(130, Math.min(z - 18, 165))); on(x + t / 2, y); if (z > 150) shelf(m, m + g.rr(75, 95), y + g.rr(130, Math.min(z - 18, 165))); } else on(x + t / 2, low - a);
    if (k === 0) on((m + b) / 2, low + e); else { on(m + 90, low, 0.8); if (k === 1) on(b - 80, (low + c) / 2); } if (k === 2) g.wall(b, b + 64, c); on(b + (k === 2 ? 32 : 55), c);
    if (r) { on(x + t / 2, y); f(); }
  }
  if (n < 2 && !plain) g.places = [g.pick(g.places.filter(function (q) { return q.like >= 1; }))];
  g.ball(g.from);
  g.twist('gust', function () { return g.gust(x - 120, y - hole, x + (v === 'cave' ? 60 : t + 30), y); });
  g.twist('spikes', function () { g.spike(x - g.lerp(60, 110), x - 6); });
  g.twist('blade', function () { return g.blade(x - 90, y + 30); }); g.twist('hole', function () { if (v === 'cave' && !plain) return false; if (v !== 'cave' && !(plain && v === 'one')) g.pit(x + t + 60, x + t + 60 + g.lerp(80, 120)); else g.pit(320, 320 + g.lerp(80, x - 450)); });
  g.twist('patrol', function () { return v === 'two' ? g.guard(x + t + 4, X[1] - 4) : plain && g.guard(v === 'cave' ? x + 6 : x + t + 4, g.stars[0].x - 45); });
  g.twist('crates', function () { if (v !== 'cave') g.crates(x + t / 2 - 14, 1, Math.floor((hole - 6) / 28), y); else return false; });
} });

/* chests: cupboards on posts, boxes that hang from above and are open below, pots and trays */
DP.kind({ id: 'chest', fam: 'inside', min: 12, build: function (g) {
  var v = g.variant(['far', 'below', ['above', 13]]), n = g.n, plain = n < 2 && g.level < 16, low = g.rr(650, 710), w = g.rr(200, 280), h = g.rr(125, 165), t = 20, x = g.rr(480, 800), y = v === 'below' ? low - g.lerp(230, 370) : low - g.lerp(110, 250) - h, down = v === 'below' ? 0 : t, i, j, k, c, p, q, C = [], list;
  function on(px, py, like) { g.spot(px, py - 24, 'stand', { like: like || 1 }); }
  function post(cx, py) { g.block(cx - 15, py, cx + 15, low + 10); }
  function stool(cx) { var py = low - g.rr(60, 170), hw = g.rr(28, 42); g.wall(cx - hw, cx + hw, py); on(cx, py, 0.9); }
  g.ground(g.entry(low, 270).concat([[W, low]])); g.ball(g.from);
  if (plain) {
    if (v !== 'above') g.block(x, y - t, x + w, y);                                                       // lid, floor, sides
    if (v !== 'below') g.block(x, y + h, x + w, y + h + t);
    g.block(x, y - t, x + t, y + h + down); if (v !== 'far') g.block(x + w - t, y - t, x + w, y + h + down);
    if (v === 'below') g.block(x + w / 2 - 14, -20, x + w / 2 + 14, y - t); else g.block(x + w / 2 - 16, y + h + t, x + w / 2 + 16, low + 10);        // hangs from above, or stands on a post
    if (v === 'far') g.spot(x + w / 2, y - t - 24);
    g.star(v === 'far' ? x + 60 : x + w / 2, v === 'below' ? y + 44 : y + h - 24, v === 'below' ? 'nook' : 'stand');
  } else if (v === 'far') {                         // one or two cupboards, their boxes open to the left and to the right by turns
    k = n > 1 && g.chance(0.5) ? 2 : 1; q = k > 1 ? (n > 3 ? g.pick([[2, 1], [1, 2], [2, 2]]) : g.pick([[1, 1], [2, 1], [1, 2]])) : [n > 3 ? 3 : g.int(2, 3)]; x = k > 1 ? g.rr(330, 400) : g.rr(400, 640); t = 17;
    q.forEach(function (m, s) {
      var b = low - g.rr(86, 150), o = g.int(0, 1), P = [], bw = g.rr(190, 240), y0, y1 = b; post(x + bw / 2, b); 
      for (i = 0; i < m; i++) {                     // the floor of a box sticks out a little at the open end
        var bh = m > 2 ? g.rr(112, 124) : g.rr(115, 150), right = (i + o) % 2, z = g.rr(0, 34); y0 = y1 - bh; g.block(x - (right ? 0 : z), y1 - t, x + bw + (right ? z : 0), y1); if (right) g.block(x, y0, x + t, y1 - t); else g.block(x + bw - t, y0, x + bw, y1 - t);
        P[right ? 'push' : 'unshift']([right ? x + t + 38 : x + bw - t - 38, y1 - t, 1.4, right]); y1 = y0;
      }
      g.block(x - g.rr(0, 25), y1 - t, x + bw + g.rr(0, 25), y1); z = function (r) { return P.filter(function (a) { return !a[3] === !r; }).reverse(); };
      z(0).concat([[x + bw * g.rr(0.35, 0.65), y1 - t, 1]], z(1), [[x + bw / 2 + 60, low, 0.6]]).forEach(function (a) { on(a[0], a[1], a[2]); });           // up on the left side, over the top, down on the right side
      C.push(x + bw / 2); x += bw + g.rr(150, 210);
    });
    if (k < 2 || n > 4) stool(Math.min(1130, x - g.rr(20, 60)));
  } else if (v === 'below') {                       // boxes hang from above, open below; under some of them a post
    k = n < 2 ? 1 : n < 4 ? g.int(1, 2) : g.int(2, 3); x = k > 2 ? g.rr(300, 330) : k > 1 ? g.rr(330, 440) : g.rr(360, 560); j = g.int(0, 1);
    for (i = 0; i < k; i++) {
      w = k > 2 ? g.rr(165, 200) : g.rr(185, 235); h = g.rr(118, 150); c = x + w / 2; y = low - (i + j) % 2 * g.rr(70, 150) - g.rr(170, 230) - h; y = Math.max(y, 130); t = 18;
      g.block(x, y - t, x + w, y); g.block(x, y, x + t, y + h); g.block(x + w - t, y, x + w, y + h); g.block(c - 13, -20, c + 13, y - t); C.push(c);
      if (k < 2 || n > 3 || g.chance(0.6)) { p = c + g.rr(-20, 20); q = Math.max(y + h + 80, low - g.rr(60, 190)); if (low - q > 30) { g.wall(p - 32, p + 32, q); on(p, q); } }
      q = g.pick([-1, 1]); g.spot(c - q * 25, y + 40, 'nook', { like: 1.5 }); on(c + q * (w / 2 - 22), y - t, 0.8); x += w + (k > 2 ? g.rr(85, 115) : g.rr(95, 150));
    }
    if (x < 1090) stool(x + g.rr(20, 40));
  } else {                                          // open above: pots on posts, or a tray with walls between the parts
    if (g.chance(0.5) && !(n > 4 && g.from > 90)) {
      k = n < 2 ? g.int(1, 2) : n < 4 ? 2 : 3; x = n > 4 ? g.rr(330, 350) : k > 2 ? g.rr(310, 340) : k > 1 ? g.rr(330, 430) : g.rr(360, 520); j = g.int(0, 2);
      for (i = 0; i < k; i++) {
        w = g.rr(150, 190); h = g.rr(110, 165); y = low - (j < 1 ? g.rr(100, 330) : g.rr(80, 120) + (j < 2 ? i : k - 1 - i) * g.rr(90, 150)); if (!i && n > 4) stool(x - g.rr(75, 95)); c = x + w / 2;       // heights: any, rising or falling
        g.block(x, y - t, x + w, y); g.block(x, y - t - h, x + t, y - t); g.block(x + w - t, y - t - h * g.rr(0.75, 1), x + w, y - t); post(c, y); C.push(c); on(c, y - t, 1.4); if (n > 3 && low - y > 105) on(c + (i ? g.pick([-55, 55]) : 55), low, 0.3); x += w + g.rr(85, 130);
      }
      if (x < 1090) stool(x + g.rr(20, 40));
    } else {
      k = n < 3 ? g.int(2, 3) : 3; p = g.rr(131, n > 4 ? 138 : 150); w = k * p + t; x = Math.max(g.rr(380, 960 - w), n > 4 ? g.from + 320 : 0); y = low - g.rr(110, 330); h = g.rr(120, 165); if (n > 4 || n > 1 && g.chance(0.3)) stool(x - g.rr(100, 130)); g.block(x, y - t, x + w, y); post(x + 50, y); post(x + w - 50, y); C.push(x + 50);
      for (i = 0; i <= k; i++) { c = x + i * p; g.block(c, y - t - h * (i && i < k ? g.rr(0.45, 1.25) : g.rr(0.8, 1.1)), c + t, y - t); if (i < k) on(c + t / 2 + p / 2, y - t, 1.4); }
      stool(x + w + g.rr(90, 140));
    }
  }
  if (!plain) { list = g.places.filter(function (a) { return a.like >= 1.4; }); if (n < 2) g.places = [g.pick(list)]; else g.pick(list).must = true; }       // one star is always inside something
  if (!plain) { x = C[0] - 15; w = 30; list = g.boxes[0]; y = list.cy; h = 100; }
  g.twist('spikes', function () { if (!plain) { c = C[C.length - 1]; g.spike(c - 105, c - 24); } else if (v === 'below') g.spike(x + 20, x + w - 20); else g.spike(x + w / 2 - 110, x + w / 2 - 24); });
  g.twist('gust', function () { return v !== 'far' || !plain ? false : g.gust(x + w + 6, y - 40, x + w + 130, y + h + 40, 1); });
  g.twist('blade', function () { if (!plain) return C.length > 1 && g.blade((C[0] + C[1]) / 2, low - g.rr(330, 480)); return v === 'far' ? g.blade(x + w + 80, y + h / 2) : v === 'above' ? g.blade(x + w / 2, y - t - 60) : g.blade(x + w / 2, y + h + 75); });
  g.twist('hole', function () { if (plain) g.pit(330, Math.min(x - 40, 330 + g.lerp(100, 200))); else if (C.length > 1) g.pit((C[0] + C[1]) / 2 - g.lerp(45, 60), (C[0] + C[1]) / 2 + g.lerp(45, 60)); else return false; }); g.twist('patrol', function () { return plain ? g.guard(x - 150, x + w / 2 - 20) : C.length > 1 && g.guard(C[0] + 20, C[1] - 20); });
} });

/* a house cut open: furnished rooms, the attic, the roof, a balcony, the cellar, the garden, a second house across the lane */
DP.kind({ id: 'house', fam: 'inside', min: 14, build: function (g) {
  var v = g.variant(['up', ['down', 15], ['flue', 16], ['cellar', 17], ['street', 18]]), n = g.n, T = 16, hole = g.lerp(132, 98), high = g.lerp(104, 80), low = g.rr(700, 735), stuff = [], roofs = ['gable', 'shed', 'flat'], yard = null, h, h2, k, i, N, x, w, sh, a, b, y;          // high: height of the doors
  function plank(xa, ya, xb, yb) { return g.slab((xa + xb) / 2, (ya + yb) / 2, Math.hypot(xb - xa, yb - ya), Math.atan2(yb - ya, xb - xa)); }
  function wall(x, y0, y1, doors) { var y = y0; doors.sort(function (p, q) { return p - q; }).forEach(function (d) { if (d - high > y + 4) g.block(x, y, x + T, d - high); y = d; }); if (y1 > y + 4) g.block(x, y, x + T, y1); }      // doors: the floors (y) that have a way through this wall
  /* o: x, w, y (ground floor), n: storeys (the last one is the attic), sh: height of a storey, side: where the opening in the first ceiling is (1 right, -1 left; then by turns; first: 2 = the first ceiling has none), roof: 'gable' | 'shed' | 'flat' (a terrace on top),
     sky: a way through the roof, left / right: storeys with a door in that wall, knee: height of the attic's walls, rise: of the roof, open: no parapet on the left, base: it stands on a cellar */
  function house(o) {
    var x = o.x, w = o.w, i, s = o.side, hx, top = o.n - 1, flat = o.roof === 'flat', eave, y2, xr, up; o.f = function (i) { return o.y - i * o.sh; }; o.top = top; o.holes = [];
    for (i = 1; i <= top + (flat ? 1 : 0); i++) {
      if (i < (o.first || 1) || (i > top && !o.sky)) { g.block(i > top ? x : x + T, o.f(i), i > top ? x + w : x + w - T, o.f(i) + T); continue; }
      hx = s > 0 ? x + w - T - hole : x + T; if (i > 1 && w > 470 && g.chance(0.35)) hx -= s * g.rr(70, w * 0.22);
      o.holes[i] = { x0: hx, x1: hx + hole, s: s }; s = -s; if (hx > x + T + 2) g.block(x + (i > top ? 0 : T), o.f(i), hx, o.f(i) + T); if (hx + hole < x + w - T - 2) g.block(hx + hole, o.f(i), x + w - (i > top ? 0 : T), o.f(i) + T);
    }
    eave = flat ? o.f(top + 1) + (o.holes[top + 1] ? 0 : T) : o.f(top) - (o.knee || 66); y2 = eave - Math.min(o.rise || 118, w * 0.25); up = flat ? 22 : 0;
    wall(x, o.roof === 'shed' && s < 0 ? y2 + 8 : eave - (o.open ? 0 : up), o.y + (o.left.indexOf(0) < 0 ? 10 : 0), o.left.map(o.f)); wall(x + w - T, o.roof === 'shed' && s > 0 ? y2 + 8 : eave - up, o.y + (o.right.indexOf(0) < 0 && !o.base ? 10 : 0), o.right.map(o.f));
    if (flat) return o;
    xr = o.roof === 'shed' ? (s > 0 ? x + w + 30 : x - 30) : x + w * g.rr(0.42, 0.58); o.ridge = xr;
    o.roofY = function (q) { return q < xr ? eave - 6 + (y2 - eave) * (q - x + 30) / (xr - x + 30) : eave - 6 + (y2 - eave) * (x + w + 30 - q) / (x + w + 30 - xr); };
    [[x - 30, xr], [xr, x + w + 30]].forEach(function (e, j) {             // a skylight on one side
      if (e[1] - e[0] < 20) return; var open = o.sky && (o.roof === 'shed' || (j ? 1 : -1) === s), m = s > 0 ? x + w * 0.78 : x + w * 0.22, q = [e[0], open ? m - 46 : e[1], open ? m + 46 : e[1], e[1]]; if (open) o.hatch = m;
      for (var p = 0; p < 4; p += 2) if (q[p + 1] - q[p] > 12) plank(q[p], o.roofY(q[p] + 0.01), q[p + 1], o.roofY(q[p + 1] - 0.01));
    });
    return o;
  }
  function at(o, i, u) {                            // a place on the floor of storey i; u = 0: beside the opening in this floor, 1: at the wall far from it. A floor without an opening: from the left to the right wall
    var q = o.holes[i], l = o.x + T + 62, r = o.x + o.w - T - 62; if (!q) return l + (r - l) * u;
    return q.s > 0 ? q.x0 - 62 + (l - q.x0 + 62) * u : q.x1 + 62 + (r - q.x1 - 62) * u;
  }
  function thing(x, y, must) {                      // a piece of furniture, another one every time, and the star on it
    if (!stuff.length) for (var l = ['table', 'bed', 'cupboard', 'steps', 'tub']; l.length;) stuff.push(l.splice(g.int(0, l.length - 1), 1)[0]);
    var k = stuff.pop(), s = g.chance(0.5) ? 1 : -1, t = 0;
    function part(a, b, c, d) { g.block(x + s * (s > 0 ? a : b), y - c, x + s * (s > 0 ? b : a), y - d, 'slab'); }        // from a to b to the side, from height d up to c
    if (k === 'table') { t = 48; part(-52, 52, 48, 37); part(-42, -33, 37, 0); part(33, 42, 37, 0); }
    if (k === 'bed') { t = 28; part(-56, 56, 28, 8); part(-56, -46, 58, 0); part(46, 56, 28, 0); }
    if (k === 'cupboard') { t = Math.min(62, sh - T - 58); part(-32, 32, t, 0); }
    if (k === 'steps') { t = 52; part(-46, 0, 26, 0); part(0, 46, 52, 0); x += s * 23; }
    if (k === 'tub') { t = 8; part(-56, 56, 8, 0); part(-56, -47, 36, 8); part(47, 56, 36, 8); }
    return (must ? g.star : g.spot).call(g, x, y - t - 24, 'stand');
  }
  function room(o, i, u, must) { return thing(at(o, i, u), o.f(i), must); }
  function attic(o, u, must) { var i = o.top, x = at(o, i, u), y = o.f(i); if (o.roof === 'flat') return thing(x, y, must); g.block(x - 34, y - 30, x + 34, y, 'slab'); (must ? g.star : g.spot).call(g, x, y - 54); }
  function chimney(o) {                             // on the roof
    var c, q, m, x, y; if (o.roof === 'flat') { c = o.holes[o.top + 1]; q = o.f(o.top + 1); m = !c ? o.x + o.w / 2 : c.s > 0 ? o.x + (c.x0 - o.x) * 0.42 : c.x1 + (o.x + o.w - c.x1) * 0.58; g.block(m - 34, q - 46, m + 34, q); g.spot(m, q - 70); return; }
    x = o.hatch == null ? o.x + o.w * g.pick([0.27, 0.73]) : o.roof === 'shed' ? o.hatch + (o.hatch > o.x + o.w / 2 ? -120 : 120) : 2 * o.ridge - o.hatch; y = o.roofY(x) - g.rr(62, 80); g.block(x - 28, y, x + 28, o.roofY(x) + 4); g.spot(x, y - 24);
  }
  function balcony(o, i, s) { var x = s > 0 ? o.x + o.w : o.x, y = o.f(i); g.block(Math.min(x, x + s * 112), y, Math.max(x, x + s * 112), y + T); g.block(x + s * 107 - 5, y - 26, x + s * 107 + 5, y); g.spot(x + s * 56, y - 24); }
  function garden(a, y, must) {                     // behind the house, from x = a on: a tree with a seat at the top, a kennel that is open towards the house, or a well
    var k = g.pick(['tree', 'kennel', 'well']), x = Math.min(1110, a + g.rr(142, 230)), up = g.rr(150, 290), q = must ? 'star' : 'spot'; yard = [a + 8, x - 80];
    if (k === 'tree') { g.block(x - 11, y - up, x + 11, y + 10); g.slab(x, y - up - 9, 130, 0); g.slab(x + 50, y - up * 0.5, 84, -0.14); return g[q](x + g.rr(-25, 25), y - up - 42); }
    if (k === 'kennel') { g.block(x + 44, y - 70, x + 58, y + 4); plank(x - 74, y - 72, x, y - 112); plank(x, y - 112, x + 74, y - 72); g.block(x - 58, y - 78, x - 46, y - 62); return g[q](x + 8, y - 24, 'nook'); }
    [-1, 1].forEach(function (s) { g.block(x + s * 48 - 9, y - 40, x + s * 48 + 9, y + 4); plank(x + s * 70, y - 140, x, y - 172); }); g.block(x + 43, y - 142, x + 53, y - 40, 'slab'); g[q](x, y - 24);
  }
  function hill(x, y) { return [[0, y - 100], [60, y - 90], [x - 50, y, 's']]; }

  if (v === 'up') {                                 // in at the door, from floor to floor to the top, down on the other side
    N = n < 3 ? g.int(2, 3) : g.int(3, n > 3 ? 4 : 3); sh = N === 4 ? g.rr(140, 148) : g.rr(150, 176); w = g.rr(430, N === 4 ? 500 : 580); x = n > 3 ? g.rr(205, 830 - w) : g.rr(230, 1100 - w); if (N === 4) low = 735;
    g.ground(hill(x, low).concat([[W, low]])); g.ball(g.rr(40, 90)); b = n > 2 && N > 2 && g.chance(0.7);
    h = house({ x: x, w: w, y: low, n: N, sh: sh, side: 1, roof: g.pick(roofs), sky: n > 2, left: [0], right: b ? [1] : [] });
    room(h, 0, 0.7); if (b) balcony(h, 1, 1); for (i = 1; i < N - 1; i++) room(h, i, g.rr(0.75, 1));
    attic(h, 0.75, true); if (n > 2) chimney(h); if (n > 3) garden(x + w + (b ? 112 : 34), low);
  } else if (v === 'down') {                        // from the attic or the terrace down to the ground, out into the garden
    N = n < 3 ? g.int(2, 3) : g.int(3, n > 3 ? 4 : 3); sh = N === 4 ? g.rr(140, 148) : g.rr(150, 176); w = g.rr(470, 600); x = g.first === false ? g.rr(230, 830 - w) : g.rr(60, 830 - w); if (N === 4) low = 735;
    b = n > 3 && N < 4; k = g.pick(roofs); g.ground([[0, low], [W, low]]);
    h = house({ x: x, w: w, y: low, n: N, sh: sh, side: -1, roof: k, sky: k === 'flat', left: g.first === false && k !== 'flat' ? [N - 1] : [], right: b ? [0, 1] : [0], knee: g.first === false ? high + 16 : 66 });
    if (k === 'flat') { a = h.holes[N]; g.ball(a.s > 0 ? x + 50 : x + w - 50, h.f(N) - 15); chimney(h); room(h, N - 1, 0.15); }
    else { a = h.holes[N - 1]; g.ball(a.s > 0 ? x + 62 : x + w - 62, h.f(N - 1) - 15); if (g.first === false) balcony(h, N - 1, -1); attic(h, 0.05); }
    for (i = N - 2; i > 0; i--) { if (b && i === 1) balcony(h, 1, 1); room(h, i, g.rr(0, 0.25)); }
    room(h, 0, 0.6); garden(x + w + (b ? 112 : 34), low, true);
    if (g.d > 0.4) h.holes.forEach(function (q, i) { g.sill(q.s > 0 ? q.x0 - 10 : q.x1 + 10, h.f(i), g.lerp(18, 40)); });          // easy floors to roll along
  } else if (v === 'flue') {                        // up the chimney, down through the house
    N = n < 3 ? 2 : g.int(2, 3); sh = N === 2 ? g.rr(165, 190) : g.rr(150, 166); w = g.rr(400, 490); x = g.rr(330, 826 - w); g.ground(hill(x - 110, low).concat([[W, low]])); g.ball(g.rr(35, 70));
    b = n > 3; h = house({ x: x, w: w, y: low, n: N, sh: sh, side: -1, roof: 'flat', sky: true, open: true, left: [], right: b ? [0, 1] : [0] }); y = h.f(N);
    g.block(x - 92 - T, y - 60, x - 92, low - high); g.jet(x - 92, x, y - 30, low); plank(x - 128, y - 104, x + 16, y - 140);                     // the shaft and its cap
    g.spot(x - 46, low - N * sh * g.rr(0.45, 0.62), 'updraft'); chimney(h); for (i = N - 1; i > 0; i--) { if (b && i === 1) balcony(h, 1, 1); room(h, i, g.rr(0, 0.25)); }
    room(h, 0, 0.6); garden(x + w + (b ? 112 : 34), low, true);
  } else if (v === 'cellar') {                      // the front door leads into the cellar, the way upstairs goes round the back
    N = g.int(2, 3); sh = g.rr(138, 146); low = N === 3 ? g.rr(545, 565) : g.rr(480, 550); w = g.rr(410, 480); x = g.rr(190, 660 - w); y = low + g.rr(150, 160); a = x + w + g.rr(20, 60); k = (y - low) / 4;
    var S = hill(x, low).concat([[x + 2, low], [x + 4, y]]); for (i = 0; i < 4; i++) S.push([a + i * 50, y - i * k], [a + i * 50 + 2, y - (i + 1) * k]); g.ground(S.concat([[W, low]])); g.ball(g.rr(40, 80));
    h = house({ x: x, w: w, y: low, n: N, sh: sh, side: -1, first: 2, roof: g.pick(roofs), rise: 74, sky: n > 3, left: [0], right: [1], knee: N === 2 ? high + 16 : 66, base: true });
    b = x + g.rr(80, 110); g.block(x, low, b, low + T); g.block(b + hole, low, x + w, low + T); g.sill(b - 10, low, g.lerp(20, 34)); room(h, 0, 0.95);
    thing(a - 60, y); if (n > 3) garden(a + 200, low); balcony(h, 1, 1); if (N > 2) room(h, 1, 0.45); attic(h, N > 2 ? 0.8 : 0.2, true); if (n > 3) chimney(h);
  } else {                                          // two houses: up through the first one, across the lane, down through the other one
    N = n < 3 ? 2 : n < 4 ? g.int(2, 3) : g.pick([2, 3, 3]); w = g.rr(305, 345); b = g.rr(305, 400); x = g.rr(150, 190); a = x + w + g.rr(105, 165); sh = N === 2 ? g.rr(160, 205) : g.rr(142, 160); y = g.rr(0, sh - 138) * (N - 1); low = 735;       // y: the second house stands higher
    g.ground([[0, low - 60], [50, low - 54], [x - 40, low, 's'], [x + w + 20, low], [a - 20, low - y], [W, low - y]]); g.ball(g.rr(35, 60)); k = (y + g.rr(-20, 20)) / (N - 1);
    h = house({ x: x, w: w, y: low, n: N, sh: sh, side: N === 3 ? 1 : -1, roof: g.pick(roofs), left: [0], right: [N - 1], knee: high + 16 }); h2 = house({ x: a, w: b, y: low - y, n: N, sh: Math.max(136, sh - k), side: N === 3 ? -1 : 1, roof: g.pick(roofs), left: [N - 1], right: [0], knee: high + 16 });
    room(h, 0, 0.7); for (i = 1; i < N - 1; i++) room(h, i, 0.8); attic(h, 0.7); if (n > 3) chimney(h);
    y = (h.f(N - 1) + h2.f(N - 1)) / 2 + 26; i = (x + w + a) / 2; plank(x + w - 4, h.f(N - 1) + 9, i - 22, y + 9); plank(i - 24, y + 9, i + 24, y + 9); plank(i + 22, y + 9, a + 4, h2.f(N - 1) + 9); g.spot(i, y - 24);                // a hanging bridge
    attic(h2, 0.4, n < 2); for (i = N - 2; i > 0; i--) room(h2, i, 0.7); if (n > 1) room(h2, 0, N === 3 ? 0.6 : 0.2, true);
  }
  g.twist('patrol', function () { return yard ? g.guard(yard[0], yard[1]) : false; });
  g.twist('spikes', function () { if (!yard || yard[1] - yard[0] < 70) return false; a = Math.min(100, yard[1] - yard[0] - 20) / 2; g.spike((yard[0] + yard[1]) / 2 - a, (yard[0] + yard[1]) / 2 + a); });
  g.twist('blade', function () { return v !== 'street' && g.blade(x + w + 108, h.f(N - 1) - 70, 64); });
  g.twist('gust', function () { return v === 'down' || v === 'flue' ? false : g.gust(x - 130, low - 120, x - 6, low); });
  g.twist('crates', function () { if (v === 'down' || v === 'flue') return false; g.crates(x - 36, 1, 3); });
} });

/* snails: into the middle of the shell, or out of it; stars also on the tips of the feelers */
DP.kind({ id: 'snail', fam: 'inside', min: 17, build: function (g) {
  var v = g.variant(['climb', 'roll', 'out', 'pair']), n = g.n, low = g.rr(705, 735), F = 18, A, B, x, y, hx, cx, r, p, wide;          // F: how thick the foot is
  if (v === 'out' && g.first === false) v = g.layout = 'climb';
  function plank(a, b, hh, k) { var s = g.slab((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) + 5, Math.atan2(b[1] - a[1], b[0] - a[0]), hh); s.kind = k; }
  /* a shell: a spiral of straight pieces, 12 to a turn; those at the top and at the bottom are level. (cx, cy): its middle, r: half of its height, wide: how much wider than high, p: from wall to wall,
     m: its mouth is at the bottom on the left (-1) or on the right (1), up: at the top instead. The outer wall starts at the foot; piece 5 is the top, 11 the bottom of the next turn, 17 its top (up: the other way round) */
  function shell(cx, cy, r, wide, p, turns, m, up) {
    function P(a) { var q = 3 + m * (a + 0.5), t = ((q % 12) + 12) % 12, k = a + (t > 2 && t < 4 ? m * (3 - t) : t > 8 && t < 10 ? m * (9 - t) : 0); q *= Math.PI / 6; k = p * k / 12; return [cx + (r - k) * wide * Math.cos(q) / 0.966, cy + (up ? -1 : 1) * (r - k) * Math.sin(q) / 0.966]; }
    for (var a = 0; a < turns * 12; a++) plank(P(a), P(a + 1), 7, 'wall');
    return { on: function (a) { var i = P(a), j = P(a + 1); return [(i[0] + j[0]) / 2, (i[1] + j[1]) / 2 - 7]; }, x0: cx + (r - 0.7 * p) * wide * m, x1: cx - r * wide * m };          // on: the middle of the upper side of piece a; x0 / x1: the shell's edge at the mouth / at the back
  }
  function head(x, y, m, w, pair) {                 // on a foot whose sole is at y, looking to the side m; w: how far the feelers spread; a star on one of them or on both
    var h = g.rr(84, 104), up = g.rr(52, 74), i = g.chance(0.5) ? w : -w, c = x + m * 8; g.block(x - 20, y - h, x + 20, y, 'slab'); g.block(m > 0 ? x - 20 : x - 40, y - h - 34, m > 0 ? x + 40 : x + 20, y - h, 'slab');
    [-1, 1].forEach(function (s) { plank([c + s * 12, y - h - 32], [c + s * w, y - h - 34 - up], 4, 'slab'); g.block(c + s * w - 20, y - h - 46 - up, c + s * w + 20, y - h - 34 - up, 'slab'); });
    g.spot(c - i, y - h - 70 - up, 'stand', { pair: pair }); if (pair) g.spot(c + i, y - h - 70 - up, 'stand', { pair: true, like: 0.6 });
  }
  function ledge(S, a, m) { var q = S.on(a), x = q[0] - m * 5; g.block(Math.min(x, x + m * 54), q[1] + 4, Math.max(x, x + m * 54), q[1] + 14); g.spot(x + m * 35, q[1] - 20); }         // sticks out of the wall inside, m: to which side
  function foot(xa, xb, y) { g.block(Math.min(xa, xb), y - F, Math.max(xa, xb), y, 'slab'); }
  wide = g.rr(1, 1.18); p = g.lerp(130, 114); r = g.rr(1.5 * p + 72, 295);
  if (v === 'climb') {                              // over the head, in at the mouth, all the way round
    cx = g.rr(570, 1130 - r * wide); g.ground(g.entry(low, 250).concat([[W, low]])); g.ball(g.from); A = shell(cx, low - F - r, r, wide, p, g.rr(1.5, 1.7), -1);
    hx = A.x0 - g.rr(134, 160); foot(hx - 20, A.x1 + 40, low); head(hx, low, -1, 50, n > 3); y = A.on(5); if (n > 4) g.spot(y[0] + 66, y[1] - 24, 'stand', { like: 0.7 });
    g.sill(cx + 5, low - F, g.rr(24, 34)); g.spot(cx - g.rr(70, 110), low - F - 24); if (n > 3) ledge(A, 2, -1); y = A.on(17); g.spot(y[0], y[1] - 24); y = A.on(11); g.star(y[0], y[1] - 24);
  } else if (v === 'out') {                         // the ball wakes up in the middle
    cx = g.rr(80 + r * wide, 640); g.ground([[0, low], [W, low]]); A = shell(cx, low - F - r, r, wide, p, g.rr(1.5, 1.7), 1); hx = A.x0 + g.rr(134, 160); foot(A.x1 - 40, hx + 20, low);
    y = A.on(11); g.ball(y[0], y[1] - 15); y = A.on(17); g.spot(y[0], y[1] - 24); if (n > 2) ledge(A, 2, 1); g.spot(cx + g.rr(70, 110), low - F - 24); head(hx, low, 1, 50, n > 3); y = A.on(5); g.star(y[0] - 66, y[1] - 24);
  } else if (v === 'roll') {                        // it hangs over the edge of a cliff: in at the top
    r = g.rr(262, 285); p = 130; cx = g.rr(660, 1120 - r * wide); A = shell(cx, low - 6 - r, r, wide, p, g.rr(1.5, 1.7), -1, true); y = A.on(11); x = A.x0 - g.rr(20, 50);
    g.ground([[0, y[1] - 20], [80, y[1] + F], [x, y[1] + F], [x + 2, low], [W, low]]); g.ball(g.rr(35, 50)); hx = g.rr(262, Math.max(264, A.x0 - 130)); foot(hx - 20, cx - 60, y[1] + F); head(hx, y[1] + F, -1, 50, n > 3);
    y = A.on(5); g.sill(y[0] - 38, y[1], g.rr(24, 34)); g.spot(y[0] + 26, y[1] - 24); if (n > 3) ledge(A, 8, 1); y = A.on(17); g.star(y[0], y[1] - 24);
  } else {                                          // a small one and a big one
    r = g.rr(148, 158); g.ground([[0, low - 40], [60, low - 34], [140, low, 's'], [W, low]]); g.ball(g.rr(32, 45)); hx = g.rr(196, 206); cx = hx + 112 + r - 70; A = shell(cx, low - F - r, r, 1, 100, 1.05, -1); foot(hx - 20, A.x1 + 20, low); head(hx, low, -1, 32); y = A.on(11); g.spot(y[0], y[1] - 24);
    x = A.x1 + g.rr(92, 104); r = g.rr(205, 225); cx = x + 112 + r - 78; B = shell(cx, low - F - r, r, 1, 112, g.rr(1.4, 1.5), -1); foot(x - 20, B.x1 + 10, low); head(x, low, -1, 32); y = B.on(17); g.spot(y[0], y[1] - 24); y = B.on(11); g.star(y[0], y[1] - 24);
  }
  g.twist('crates', function () { if (v === 'roll') return false; g.crates(v === 'pair' ? B.x0 + 40 : v === 'out' ? cx + 130 : cx - 160, 2, 1, low - F); });
  g.twist('spikes', function () { if (v !== 'climb') return false; g.spike(hx - g.lerp(110, 150), hx - 50); });
  g.twist('gust', function () { return v === 'climb' && g.gust(cx - 60, low - F - p + 10, cx + 90, low - F); });
  g.twist('patrol', function () { return v === 'pair' && g.guard(A.x1 + 26, x - 24); });
} });

})();
