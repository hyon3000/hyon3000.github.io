/* Doodle - set pieces: small things with a star that a scene of any kind can be furnished with (Scene.piece in levels.js puts them into free room).
   Each one is an idea of its own that can be seen at a glance. b is the rectangle it may use: { x0, y0, x1, y1, w, h, cx, cy }; floor: true = its lower edge stands on the ground or on a floor.
   A piece never touches anything outside of b. Ways for the ball are 62 px wide or more, and where a ball can lie there is a sill or a hollow that keeps it. */
(function () {
'use strict';
var DP = window.DP;

function tray(g, x0, x1, y, l, r, look) {           // a floor whose top is at y, with a sill at its left and right end (l, r: how high)
  g.block(x0, y, x1, y + 16, look || 'slab');
  if (l) g.block(x0, y - l, x0 + 11, y, look || 'slab'); if (r) g.block(x1 - 11, y - r, x1, y, look || 'slab');
}
function beam(g, x0, y0, x1, y1, hh) { g.slab((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0), Math.atan2(y1 - y0, x1 - x0), hh || 7); }               // a plank from one point to another (x0 < x1)

/* a plank in the air, its ends turned up */
DP.piece({ id: 'perch', min: 9, w: [100, 170], h: [60, 90], build: function (g, b) { tray(g, b.x0, b.x1, b.y1 - 16, 12, 12); g.star(b.cx, b.y1 - 40); } });

/* a spring, the star high above it */
DP.piece({ id: 'springup', min: 12, w: [90, 130], h: [230, 285], floor: true, build: function (g, b) { g.spring(b.cx, b.y1); g.star(b.cx, Math.max(b.y0 + 20, b.y1 - g.rr(205, 245)), 'spring'); } });

/* a small open chest in the air */
DP.piece({ id: 'box', min: 14, w: [150, 200], h: [130, 170], build: function (g, b) {
  var t = 16, open = g.chance(0.5);                 // open: the way in is on the left
  g.block(b.x0, b.y0, b.x1, b.y0 + t); g.block(b.x0, b.y1 - t, b.x1, b.y1); g.block(open ? b.x1 - t : b.x0, b.y0 + t, open ? b.x1 : b.x0 + t, b.y1 - t);
  g.block(open ? b.x0 : b.x1 - 11, b.y1 - t - 18, open ? b.x0 + 11 : b.x1, b.y1 - t);
  g.star(open ? b.x1 - t - 36 : b.x0 + t + 36, b.y1 - t - 24, 'nook');
} });

/* an updraft between two walls */
DP.piece({ id: 'chimney', min: 16, w: [130, 150], h: [220, 280], floor: true, build: function (g, b) {
  g.block(b.x0, b.y0, b.x0 + 16, b.y1 - 90); g.block(b.x1 - 16, b.y0, b.x1, b.y1 - 90); g.jet(b.x0 + 16, b.x1 - 16, b.y0, b.y1); g.star(b.cx, b.y0 + 40, 'updraft');
} });

/* a hut: a gable roof, one wall, the other side open but for a doorstep */
DP.piece({ id: 'hut', min: 11, w: [190, 250], h: [165, 200], floor: true, build: function (g, b) {
  var e = b.y1 - 104, back = g.chance(0.65), wx = back ? b.x1 - 26 : b.x0 + 10;             // e: the eaves; back: the wall is on the right
  g.block(wx, e, wx + 16, b.y1); beam(g, b.x0, e, b.cx + 3, b.y0 + 8); beam(g, b.cx - 3, b.y0 + 8, b.x1, e);
  g.block(back ? b.x0 + 10 : b.x1 - 22, b.y1 - 32, back ? b.x0 + 22 : b.x1 - 10, b.y1);
  g.star(back ? wx - 38 : wx + 54, b.y1 - 24, 'nook');
} });

/* shelves, one above the other, on one post */
DP.piece({ id: 'shelves', min: 10, w: [150, 200], h: [205, 285], floor: true, build: function (g, b) {
  var n = b.h > 262 ? 3 : 2, back = g.chance(0.6), step = (b.h - 36) / n, i, y;              // back: the post is on the right
  g.block(back ? b.x1 - 18 : b.x0, b.y0, back ? b.x1 : b.x0 + 18, b.y1);
  for (i = 1; i <= n; i++) { y = b.y1 - i * step; tray(g, back ? b.x0 : b.x0 + 18, back ? b.x1 - 18 : b.x1, y, back ? 14 : 0, back ? 0 : 14); }
  y = b.y1 - g.int(2, n) * step; g.star(b.cx + (back ? 1 : -1) * g.rr(-20, b.w / 2 - 56), y - 24);
} });

/* a goblet: a pillar with a hollow on top */
DP.piece({ id: 'goblet', min: 9, w: [98, 124], h: [130, 260], floor: true, build: function (g, b) {
  var y = b.y0 + 34; g.block(b.x0, y, b.x1, y + 18); g.block(b.x0, b.y0, b.x0 + 13, y); g.block(b.x1 - 13, b.y0, b.x1, y);
  g.block(b.cx - 17, y + 18, b.cx + 17, b.y1); g.star(b.cx, y - 24);
} });

/* a bowl to land in */
DP.piece({ id: 'bowl', min: 9, w: [160, 220], h: [80, 120], build: function (g, b) {
  var r = g.rr(26, 34); beam(g, b.x0 + 4, b.y0 + 6, b.cx - r + 3, b.y1 - 9); beam(g, b.cx + r - 3, b.y1 - 9, b.x1 - 4, b.y0 + 6); g.slab(b.cx, b.y1 - 8, 2 * r + 6, 0, 8); g.star(b.cx, b.y1 - 40);
} });

/* a barrel lying on its side, open at the top on one side */
DP.piece({ id: 'barrel', min: 12, w: [156, 176], h: [156, 176], floor: true, build: function (g, b) {
  var r = Math.min(b.w, b.h) / 2 - 1, cy = b.y1 - r - 1, left = g.chance(0.6), k = (r - 7), i, s = 2 * k * Math.tan(Math.PI / 8) + 5;
  for (i = 0; i < 8; i++) { if (left ? i === 5 || i === 6 : i === 6 || i === 7) continue; var a = i * Math.PI / 4; g.slab(b.cx + k * Math.cos(a), cy + k * Math.sin(a), s, a - Math.PI / 2, 7).kind = 'wall'; }
  g.star(b.cx, cy + k - 31, 'nook');
} });

/* a trampoline with the star above it */
DP.piece({ id: 'trampoline', min: 11, w: [130, 180], h: [170, 235], floor: true, build: function (g, b) { g.pad(b.cx, b.y1 - 28, b.w); g.star(b.cx + g.rr(-20, 20), b.y0 + 24, 'bounce'); } });

/* a pair of portals: in at the foot of a pillar, out on a ledge high up behind it */
DP.piece({ id: 'warp', min: 14, w: [235, 275], h: [215, 285], floor: true, build: function (g, b) {
  var left = g.chance(0.6), k = left ? 1 : -1, px = left ? b.x0 + 84 : b.x1 - 84, y = b.y0 + 84, s = b.y1 - g.rr(38, 54), far = left ? b.x1 : b.x0;       // left: the way in is on the left
  g.block(px - 9, b.y0, px + 9, b.y1); g.block(left ? b.x0 : px + 9, s, left ? px - 9 : b.x1, b.y1); tray(g, left ? px + 9 : far, left ? far : px - 9, y, left ? 0 : 22, left ? 22 : 0);
  g.portal(px - k * 32, s - 26, -k, px + k * 32, y - 26, k); g.star(far - k * 34, y - 25, 'portal');
} });

/* a little locked room, the button on its roof */
DP.piece({ id: 'lockup', min: 15, w: [190, 260], h: [150, 175], floor: true, build: function (g, b) {
  var y = b.y1 - g.rr(92, 104), back = g.chance(0.65), d = back ? b.x0 + 18 : b.x1 - 18, w = back ? b.x1 - 16 : b.x0;                  // back: the wall is on the right
  g.block(b.x0, y - 20, b.x1, y, 'ceil'); g.block(w, y, w + 16, b.y1); g.door(d - 9, y, d + 9, b.y1, b.cx + (back ? 1 : -1) * g.rr(-10, 40), y - 20);
  g.star(back ? w - 40 : w + 56, b.y1 - 24, 'nook');
} });

/* three walls wound up: in, round the corner, back */
DP.piece({ id: 'curl', min: 16, w: [230, 290], h: [208, 250], build: function (g, b) {
  var t = 14, down = g.chance(0.5), k = g.chance(0.5), c = (b.h - 3 * t) / 2, m = b.y0 + t + c, gap = g.rr(76, 86);       // down: the way in is above, the star below; k: the way in is on the left
  g.block(b.x0, b.y0, b.x1, b.y0 + t); g.block(b.x0, b.y1 - t, b.x1, b.y1);
  g.block(k ? b.x1 - t : b.x0, b.y0 + t, k ? b.x1 : b.x0 + t, b.y1 - t);                    // the closed side
  g.block(k ? b.x0 : b.x1 - t, down ? m + t : b.y0 + t, k ? b.x0 + t : b.x1, down ? b.y1 - t : m);          // the other side: open where the ball comes in
  g.block(k ? b.x0 : b.x0 + t + gap, m, k ? b.x1 - t - gap : b.x1, m + t);
  if (!down) g.block(k ? b.x1 - t - gap - 11 : b.x0 + t + gap, m - 17, k ? b.x1 - t - gap : b.x0 + t + gap + 11, m);
  g.star(k ? b.x0 + t + 36 : b.x1 - t - 36, (down ? b.y1 - t : m) - 24, 'nook');
} });

/* a bell above a spring, the star inside */
DP.piece({ id: 'bell', min: 14, w: [128, 160], h: [240, 285], floor: true, build: function (g, b) {
  var d = g.rr(56, 72); g.spring(b.cx, b.y1); g.block(b.x0, b.y0, b.x1, b.y0 + 16, 'ceil'); g.block(b.x0, b.y0 + 16, b.x0 + 14, b.y0 + d, 'ceil'); g.block(b.x1 - 14, b.y0 + 16, b.x1, b.y0 + d, 'ceil'); g.star(b.cx, b.y0 + 44, 'nook');
} });

/* a chute: to and fro down two planks into a trough */
DP.piece({ id: 'chute', min: 13, w: [240, 300], h: [200, 240], build: function (g, b) {
  var k = g.chance(0.5), f = 32, h = b.h - f - 78;                                 // k: from left to right first; f: how much a plank falls; h: from one plank to the next
  function X(v) { return k ? b.x0 + v : b.x1 - v; }
  function pl(x0, y0, x1, y1) { if (k === x0 < x1) beam(g, X(Math.min(x0, x1)), x0 < x1 ? y0 : y1, X(Math.max(x0, x1)), x0 < x1 ? y1 : y0); else beam(g, X(Math.max(x0, x1)), x0 < x1 ? y1 : y0, X(Math.min(x0, x1)), x0 < x1 ? y0 : y1); }
  pl(8, b.y0 + 10, b.w - 90, b.y0 + 10 + f); pl(b.w - 8, b.y0 + 10 + h, 96, b.y0 + 10 + h + f); g.block(Math.min(X(b.w - 11), X(b.w)), b.y0 + h - 14, Math.max(X(b.w - 11), X(b.w)), b.y0 + 14 + h);
  tray(g, Math.min(X(0), X(130)), Math.max(X(0), X(130)), b.y1 - 16, 24, 24); g.star(X(40), b.y1 - 40);
} });

})();
