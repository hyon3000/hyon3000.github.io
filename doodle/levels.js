/* Doodle - procedural levels: genLevel(seed, level) -> the same map every time.
   Every map has a KIND: one situation with one readable idea (cross the ravine, get up the tower ...). A kind builds its scene with the Scene helpers below and offers twists;
   on higher levels one or two of them are added. How many stars a map has follows from seed and level alone; the kind offers places for them, each with a reason (star, spot, piece), and
   choose() takes the best spread. A finished scene is checked (everything in free space, every star at a place that makes sense, a way for the ball from star to star) and built again
   from the next random numbers if it fails. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, H = DP.H, BALL_R = DP.BALL_R, STAR_R = DP.STAR_R, KINDS = [];
/* { id, min: first level it may appear on, max: last one (optional), most: how many stars it has room for at most (left out: 5), first: true = only at the beginning of a map (optional), fam: kinds that play alike share a family and keep some levels apart (optional), build: function (g), return false to try again } */
function kind(k) { KINDS.push(k); }

function difficulty(level) { return Math.round((1 - Math.exp(-(level - 1) / 22)) * 1e4) / 1e4; }        // 0 on level 1, .34 on 10, .58 on 20, .73 on 30, .93 on 60: always rising, ever slower

/* ---- how many stars ---- [from level, { number: share in % }]; levels 9 to 15: one, now and then two */
var COUNTS = [[1, { 1: 100 }], [16, { 2: 42, 3: 58 }], [18, { 3: 47, 4: 49, 5: 4 }], [25, { 3: 28, 4: 56, 5: 16 }], [37, { 4: 15, 5: 53, 6: 28, 7: 4 }], [56, { 5: 14, 6: 48, 7: 32, 8: 6 }], [60, { 5: 10, 6: 45, 7: 37, 8: 8 }]];
function starCount(seed, level) {
  var r = DP.mulberry32(DP.hash2(seed, level * 31 + 5))() * 100, t = COUNTS.filter(function (c) { return c[0] <= level; }).pop()[1], k;
  if (level > 8 && level < 16) return r < 15 + 30 * difficulty(level) ? 2 : 1;
  for (k in t) if ((r -= t[k]) < 0) break;
  return +k;
}

/* ---- scene ---- all coordinates in px, y grows downwards, world 1200 x 800 */
function Scene(level, rnd, turn, n, first, last) {
  this.level = level; this.d = difficulty(level); this.rnd = rnd; this.turn = turn || 0; this.layout = ''; this.offers = []; this.twists = []; this.tested = 0; this.n = n; this.places = []; this.ways = []; this.pieces = [];      // n: stars this scene will have
  this.first = first !== false; this.last = last !== false;                       // false: another scene lies before it (the ball comes over the left edge) / after it (the ball goes on at the right edge)
  this.surface = []; this.pits = []; this.boxes = []; this.dyn = []; this.seesaws = []; this.jets = []; this.boosts = []; this.rotors = []; this.movers = []; this.springs = []; this.spikes = []; this.portals = []; this.gates = []; this.stars = []; this.features = [];
  this.ropeDef = null; this.start = null; this.iceSpans = []; this.mirror = rnd() < 0.5;       // half of all maps are built the other way round (finish() turns them)
}
var P = Scene.prototype;
P.rr = function (a, b) { return a + (b - a) * this.rnd(); };
P.int = function (a, b) { return a + Math.floor(this.rnd() * (b - a + 1)); };
P.chance = function (p) { return this.rnd() < p; };
P.pick = function (list) { return list[Math.floor(this.rnd() * list.length)]; };
P.lerp = function (easy, hard) { return easy + (hard - easy) * this.d; };         // a value that follows the difficulty
P.variant = function (list) {                         // one of the kind's layouts, another one whenever the kind comes back; entries: name or [name, first level, how many stars it has room for at most]
  var L = this.level, n = this.n, av = list.map(function (v) { return typeof v === 'string' ? [v, 1] : v; }).filter(function (v) { return v[1] <= L && (v[2] || 5) >= n; });
  return this.layout = av[this.turn % av.length][0];
};
P.ground = function (pts) { this.surface = pts; };                                // the ground's surface from x = 0 to 1200; between two points a straight line, or a smooth S-curve when the second has a third entry 's': [x, y, 's']
P.gy = function (x) {                                                             // height of the surface (pits: between their rims)
  var s = this.surface, i = 1; if (x <= s[0][0]) return s[0][1];
  while (i < s.length - 1 && s[i][0] < x) i++;
  var a = s[i - 1], b = s[i], t = b[0] === a[0] ? 1 : Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))); if (b[2] === 's') t = t * t * (3 - 2 * t);
  return a[1] + (b[1] - a[1]) * t;
};
/* type 'scene': only says that this stretch of ground belongs to the scene and must not be cut off when scenes are joined (a run-up, the rim of a hole) */
P.feature = function (type, x0, x1, more) { var f = { type: type, x0: x0, x1: x1, y0: this.gy(x0), y1: this.gy(x1) }; for (var k in more) f[k] = more[k]; this.features.push(f); return f; };       // what the solver's simple ideas look at; y0 / y1: ground at its left / right end
P.pit = function (x0, x1, variant) {                                              // a hole through the ground, open below. variant: undefined, 'bounce' (trampoline floor), 'jet' (updraft), 'seesaw' (a plank over it)
  var y = Math.max(this.gy(x0), this.gy(x1)); this.pits.push([x0, x1, variant || 'plain']);
  if (variant === 'bounce') this.boxes.push({ cx: (x0 + x1) / 2, cy: y + 119, hw: (x1 - x0) / 2, hh: 7, a: 0, kind: 'bounce', rest: 1.0, fric: 0.3 });
  if (variant === 'jet') this.jets.push({ x0: x0, x1: x1, y0: y - 60, y1: y + 130 });
  if (variant === 'seesaw') this.seesaws.push({ cx: (x0 + x1) / 2, cy: y + 5, hw: (x1 - x0) / 2 - 2, hh: 5 });
  return this.feature('pit', x0, x1, { variant: variant || 'plain' });
};
P.cliff = function (x, top) { return this.feature('wall', x, W, { top: top }); };                                                             // tells the solver about a step up in the ground at x that goes on to the right edge
P.wall = function (x0, x1, top) { var y = Math.max(this.gy(x0), this.gy(x1)) + 10; this.boxes.push({ cx: (x0 + x1) / 2, cy: (top + y) / 2, hw: (x1 - x0) / 2, hh: (y - top) / 2, a: 0, kind: 'wall' }); return this.feature('wall', x0, x1, { top: top }); };        // a block standing on the ground
P.block = function (x0, y0, x1, y1, kindName) { this.boxes.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, a: 0, kind: kindName || 'wall' }); };         // any upright rectangle; kindName 'wall' | 'ceil' | 'slab' | 'bounce' (only the look; bounce needs rest)
P.slab = function (cx, cy, len, angle, hh) { var b = { cx: cx, cy: cy, hw: len / 2, hh: hh || 9, a: angle || 0, kind: 'slab' }; this.boxes.push(b); return b; };       // a floating plank, angle in radians (> 0: right end lower)
P.over = function (slab, x, r) { return slab.cy + (x - slab.cx) * Math.tan(slab.a) - (slab.hh + r) / Math.cos(slab.a); };                                      // y of a round thing of radius r lying on a slab at x
P.spike = function (x0, x1, y) { var top = y == null ? Math.min(this.gy(x0), this.gy(x1)) : y; this.spikes.push({ x0: x0, x1: x1, top: top - 18, y: top }); return this.feature('spikes', x0, x1); };
P.rotor = function (cx, cy, r, omega, deadly) { this.rotors.push({ cx: cx, cy: cy, r: r, omega: omega, air: true, deadly: !!deadly }); };
P.mover = function (cx, cy, hw, ax, ay, w, ph) { this.movers.push({ cx: cx, cy: cy, hw: hw, hh: 7, ax: ax, ay: ay, w: w, ph: ph || 0, deadly: false }); };        // a gliding platform: cx + ax * sin(w * t + ph)
P.patrol = function (cx, amp, w, ph, y) { this.movers.push({ cx: cx, cy: (y == null ? this.gy(cx) : y) - 18, hw: 24, hh: 18, ax: amp, ay: 0, w: w, ph: ph || 0, deadly: true }); this.feature('patrol', cx - amp - 24, cx + amp + 24); };
P.spring = function (cx, topY) { this.springs.push({ cx: cx, cy: topY - 8, hw: 30, hh: 8, v: 13 }); };                                                       // standing on y = topY
P.jet = function (x0, x1, y0, y1) { this.jets.push({ x0: x0, x1: x1, y0: y0, y1: y1 }); };                                                                  // updraft: a little stronger than the ball's weight
P.wind = function (x0, y0, x1, y1, ax, ay) { this.boosts.push({ x0: x0, x1: x1, y0: y0, y1: y1, ax: ax, ay: ay }); };                                       // pushes the ball by (ax, ay) m/s2; gravity is 10
P.portal = function (xa, ya, na, xb, yb, nb) { this.portals.push({ a: { x: xa, y: ya, nx: na, ny: 0 }, b: { x: xb, y: yb, nx: nb, ny: 0 }, ci: this.portals.length }); };      // in at one, out at the other in direction n (+1 right, -1 left)
P.crates = function (x0, cols, rows, y) { if (y == null) y = this.gy(x0 + cols * 14); for (var c = 0; c < cols; c++) for (var r = 0; r < rows; r++) this.dyn.push({ kind: 'crate', cx: x0 + 14 + c * 28, cy: y - 14.5 - r * 28, hw: 13.5, hh: 13.5, density: 0.06 }); this.feature('crates', x0, x0 + cols * 28); };
P.dominoes = function (x0, n) { for (var i = 0; i < n; i++) this.dyn.push({ kind: 'domino', cx: x0 + 6 + i * 36, cy: this.gy(x0 + 6 + i * 36) - 28.5, hw: 6, hh: 28, density: 0.08 }); this.feature('dominoes', x0, x0 + n * 36); };
P.scale = function (cx, y) { this.seesaws.push({ cx: cx, cy: y - 18, hw: 90, hh: 5, scale: true }); this.feature('scale', cx - 105, cx + 105); };             // a beam on a fulcrum, standing on y
P.ice = function (x0, x1) { this.iceSpans.push([x0, x1]); };
P.ball = function (x, y) { this.start = { x: x, y: y == null ? this.gy(x) - (BALL_R + 1) * Math.hypot(1, (this.gy(x + 4) - this.gy(x - 4)) / 8) : y }; };                          // y left out: on the ground
P.rope = function (ax, ay, len, ang) { this.ropeDef = { ax: ax, ay: ay, len: len, ang: ang }; this.start = { x: ax - len * Math.sin(ang), y: ay + len * Math.cos(ang) }; };          // the ball hangs from (ax, ay), ang to the left of straight down
/* the end of a map behind a step: ledge(x, low, top) -> points of the ground from the foot of the step at x to the right edge; goal() puts the star there: on the ledge, on a post,
   behind the ledge, or on a pillar past a gap. flat: the free part of the ledge [x0, x1] */
P.ledge = function (x, low, top) {
  var g = this, k = W - x < 330 ? this.int(0, 1) : this.int(0, 3), pts = [[x, low], [x + 2, top]], c, y, h;
  if (k < 2) { c = this.rr(x + 100, 1140); this.flat = [x + 4, c - 45]; h = k ? this.rr(40, 90) : 0; this.put = function () { if (k) g.wall(c - 24, c + 24, top - h); g.star(c, top - h - 24); }; return pts.concat([[W, top]]); }
  c = x + this.rr(110, 160); this.flat = [x + 4, c - 4];
  if (k === 2) { y = Math.min(top + this.rr(90, 190), 700); this.put = function () { g.star(g.rr(c + 80, 1150)); }; return pts.concat([[c, top], [c + 2, y], [W, y]]); }
  y = top + this.rr(-70, 60); h = Math.min(1130, c + this.rr(130, 220)); this.put = function () { g.pit(c, W); g.block(h - 32, y, h + 32, H + 30); g.star(h, y - 24); }; return pts.concat([[W, top]]);
};
P.goal = function () { this.put(); };

/* ---- places for stars ---- called in the order in which the stars shall be collected: the natural way through the map. star(): this place gets one, spot(): it may get one. y left out: on the ground.
   why: the reason that everybody can see; it is checked (see reason() below). 'stand' (the default) on something the ball can rest on | 'glide' over the way of a gliding platform |
   'spring' | 'bounce' (above a trampoline) | 'updraft' | 'throw' (above a scale) | 'swing' (on the arc of the rope) | 'jump' (in the air; o.from: [x, y] of the ramp) | 'portal' (in front of an exit) |
   'blades' (between two) | 'nook' inside something: a chest, under a roof, in a spiral. o.pair: belongs to another place and may be closer than 130 px to it; o.like: 0.5 = take it less often, 2 = more often */
P.spot = function (x, y, why, o) { var s = { x: x, y: y == null ? this.gy(x) - 24 : y, why: why || 'stand' }; for (var k in o) s[k] = o[k]; s.rank = this.places.length; this.places.push(s); return s; };
P.star = function (x, y, why, o) { var s = this.spot(x, y, why, o); s.must = true; return s; };
/* way(x, y, first, why, make): places again in the order of the way, but the scene itself says which ones matter most: the g.n places with the smallest `first` get a star, and only for them make() is called (it builds the shelf under the star ...) */
P.way = function (x, y, first, why, make) { this.ways.push({ x: x, y: y, first: first + this.rnd(), why: why, make: make }); };
P.need = function (more) { return this.n - this.places.length - (more || 0); };                 // how many places are still missing, when `more` are still to come
/* set pieces (pieces.js): small things with a star that a scene can be furnished with. piece() puts one of them, that this map does not have yet, into the free rectangle; its star comes next in the order.
   o.only / o.not: [ids]; o.floor: the lower edge of the rectangle is solid ground or a floor. -> its id, or false: nothing fits */
var PIECES = [];
function piece(p) { PIECES.push(p); }               // { id, min: first level, w: [least, most], h: [least, most], floor: true (stands on something) | false (hangs in the air), build: function (g, b), return false: not here }; b: { x0, y0, x1, y1, w, h, cx, cy }
P.piece = function (x0, y0, x1, y1, o) {
  var g = this, w = x1 - x0, h = y1 - y0, list; o = o || {};
  list = PIECES.filter(function (p) { return p.min <= g.level && p.w[0] <= w && p.h[0] <= h && !!p.floor === !!o.floor && g.pieces.indexOf(p.id) < 0 && !(o.only && o.only.indexOf(p.id) < 0) && !(o.not && o.not.indexOf(p.id) >= 0); });
  while (list.length) {
    var p = list.splice(Math.floor(g.rnd() * list.length), 1)[0], bw = Math.min(w, g.rr(p.w[0], p.w[1])), bh = Math.min(h, g.rr(p.h[0], p.h[1])), bx = x0 + (w - bw) * g.rnd(), by = o.floor ? y1 - bh : y0 + (h - bh) * g.rnd();
    if (p.build(g, { x0: bx, y0: by, x1: bx + bw, y1: by + bh, w: bw, h: bh, cx: bx + bw / 2, cy: by + bh / 2 }) !== false) { g.pieces.push(p.id); return p.id; }
  }
  return false;
};
/* the stars: all star() places and as many of the spot() places as are needed, far from each other. When there are too few places, set pieces go into free room, then stars onto bare floors. -> null, or what is wrong */
P.choose = function () {
  var g = this; g.ways.slice().sort(function (a, b) { return a.first - b.first; }).slice(Math.max(0, g.need())).forEach(function (w) { w.no = true; });
  g.ways.forEach(function (w) { if (w.no) return; if (w.make) w.make(); g.star(w.x, w.y, w.why); }); g.ways = [];
  var lv = g.world(), F = DP.free(lv, { next: 0, soft: [] }), got = [], left = [], bad = null, n, rests = false, tries = 0;
  function dist(p) { var d = Math.hypot(p.x - lv.start.x, p.y - lv.start.y); got.forEach(function (q) { d = Math.min(d, p.pair || q.pair ? Math.hypot(p.x - q.x, p.y - q.y) + APART - 90 : Math.hypot(p.x - q.x, p.y - q.y)); }); return d; }
  function insert(from) {                            // places that were added late get their rank where they lengthen the way least; the last star stays the last one
    var add = g.places.splice(from), a = add[0], list = got.slice().sort(byRank), bd = 1e9, r = -1; if (!a) return;
    for (var i = 0; i < list.length; i++) { var p = i ? list[i - 1] : lv.start, q = list[i], d = Math.hypot(a.x - p.x, a.y - p.y) + Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; r = (i ? p.rank : q.rank - 1) * 0.5 + q.rank * 0.5; } }
    add.forEach(function (s, i) { s.rank = r + i * 1e-4; s.late = true; }); g.places = g.places.concat(add); return add;
  }
  g.places.forEach(function (s) { var w = misplaced(lv, F, s); if (s.must) { got.push(s); if (w) bad = bad || 'place ' + s.why + ': ' + w; } else if (!w) left.push(s); });
  if (bad) return bad; if (!got.length && left.length) got.push(left.pop());
  n = Math.max(g.n, got.length); if (n > Math.max(g.n, g.level < 9 ? 1 : 2)) return 'too many stars';
  while (got.length < n) {
    var b = null, bs = 0; left.forEach(function (s) { var d = dist(s), v = Math.min(d, 420) * (s.like || 1) * g.rr(0.8, 1.2); if (d >= APART && v > bs) { bs = v; b = s; } });
    if (b) { left.splice(left.indexOf(b), 1); got.push(b); continue; }
    if (rests || !got.length) return 'room for ' + got.length + ' of ' + n + ' stars';
    var k = g.places.length, cut = g.mark();
    if (tries++ < 60) {                              // a set piece in free room
      var fl = g.chance(0.5), w = g.rr(130, 300), h = g.rr(110, 280), x0 = g.rr(20, W - 20 - w), y0 = g.rr(50, 700 - h), x, y, free = true;
      if (fl) { y0 = g.gy(x0 + w / 2) - h; if (y0 < 40) continue; }
      for (x = x0; x <= x0 + w && free; x += w / 6) { for (y = y0 + (fl ? 0 : -20); y <= y0 + h - (fl ? 34 : -20) && free; y += 24) if (F.at(x, y) < 30) free = false; if (fl && (Math.abs(g.gy(x) - y0 - h) > 1 || g.pits.some(function (q) { return x > q[0] - 10 && x < q[1] + 10; }))) free = false; }
      if (!free || got.some(function (s) { return s.x > x0 - 30 && s.x < x0 + w + 30 && s.y > y0 - 30 && s.y < y0 + h + 30; }) || !g.piece(x0, y0, x0 + w, y0 + h, { floor: fl })) continue;
      lv = g.world(); var F2 = DP.free(lv, { next: 0, soft: [] });
      if (overlaps(lv) || g.places.slice(k).some(function (s) { return misplaced(lv, F2, s) || dist(s) < APART; })) { g.undo(cut); g.pieces.pop(); g.places.length = k; continue; }
      F = F2; got.push(insert(k)[0]); left = left.filter(function (s) { return !misplaced(lv, F, s); });
    } else {                                        // on bare floors
      rests = true; for (x = 60; x <= W - 60; x += 90) if (!g.pits.some(function (q) { return x > q[0] - 30 && x < q[1] + 30; })) rest(x, g.gy(x) - 24);
      g.boxes.forEach(function (b2) { if (b2.kind !== 'ceil' && b2.kind !== 'bounce' && Math.abs(b2.a) < 0.1 && b2.hw > 22) for (x = b2.cx - (b2.hw > 90 ? b2.hw - 40 : 0); x <= b2.cx + b2.hw; x += 100) rest(x, b2.cy - b2.hh - 24); });
    }
  }
  function rest(x, y) { var s = g.spot(x, y, 'stand'), w = misplaced(lv, F, s); s.bare = true; if (w) g.places.pop(); else left.push(insert(g.places.length - 1)[0]); }
  g.stars = got.sort(byRank).map(function (s) { var o = { x: s.x, y: s.y, why: s.why }; if (s.from) o.from = s.from.slice(); if (s.pair) o.pair = true; if (s.late) o.late = s.bare ? 'floor' : 'piece'; return o; });
  return null;
};
function byRank(a, b) { return a.rank - b.rank; }
var APART = 130;                                    // px between two stars
var LISTS = ['pits', 'iceSpans', 'boxes', 'dyn', 'seesaws', 'jets', 'boosts', 'rotors', 'movers', 'springs', 'spikes', 'portals', 'gates', 'features'];
P.mark = function () { var g = this; return LISTS.map(function (k) { return g[k].length; }); };                  // undo(mark()) takes away everything that has been added since
P.undo = function (m) { var g = this; LISTS.forEach(function (k, i) { g[k].length = m[i]; }); };

/* ---- what several kinds share ---- */
/* how the ball gets onto the ground at height `low`: from a small slope, from a high one, off a ledge, or it lies there already. -> the first points of the ground, all left of x = end (at least 260) */
P.entry = function (low, end) {
  var g = this, k = g.int(0, 3), h = k === 1 ? g.rr(150, 260) : k === 2 ? g.rr(70, 190) : g.rr(45, 105), x = g.rr(100, 150); g.from = g.rr(35, 65);
  if (k === 2) return [[0, low - h - 24], [x, low - h], [x + 2, low]];
  if (k === 3) { g.from = g.rr(120, 200); return [[0, low - g.rr(20, 60)], [90, low, 's']]; }
  return [[0, low - h - 10], [70, low - h], [end, low, 's']];
};
P.enter = function (x, low, up, rest) {             // the whole way in, with ground and ball: from `up` px above the floor (y = low) down to it at x; `rest`: more ground to the right of it
  var g = this, top = low - up, how = g.pick(up > 150 && g.first ? ['hill', 'slope', 'steps', 'plank', 'rope'] : ['hill', 'slope', 'steps']), pts, i;
  if (how === 'hill') pts = [[0, top - 16], [90, top], [x, low, 's']];
  else if (how === 'slope') pts = [[0, top], [x, low]];
  else if (how === 'steps') { var n = up > 200 ? 3 : 2, w = x / n; pts = []; for (i = 0; i < n; i++) pts.push([i ? i * w + 5 : 0, top + up / n * i - 10], [(i + 1) * w, top + up / n * i]); pts.push([x + 5, low]); }
  else pts = [[0, low], [x, low]];
  g.ground(pts.concat(rest || [], [[1200, rest && rest.length ? rest[rest.length - 1][1] : low]]));
  if (how === 'plank') { var s = g.slab(125, top + 16, 190, g.rr(0.18, 0.26)); g.ball(56, g.over(s, 56, 15)); }
  else if (how === 'rope') { var ay = g.rr(30, 60), a = Math.atan((x - 60) * g.rr(0.36, 0.44) / (top - ay)), ax = 45 + (top - ay) * Math.tan(a); g.rope(ax, ay, (top - ay) / Math.cos(a), a); g.block(ax - 50, -20, ax + 50, ay, 'ceil'); }        // a long swing from a beam
  else g.ball(45);
};
P.rock = function (x0, x1, y0, y1) {                // a big block with an uneven top
  var g = this, n = Math.max(1, Math.round((x1 - x0) / 190)), x = x0, i, e;
  for (i = 0; i < n; i++) { e = i === n - 1 ? x1 : x0 + (x1 - x0) * (i + 1) / n + g.rr(-30, 30); g.block(x, y0 + g.rr(-45, 45), e, y1); x = e; }
};
P.pad = function (cx, cy, len) { this.boxes.push({ cx: cx, cy: cy, hw: len / 2, hh: 7, a: 0, kind: 'bounce', rest: 1, fric: 0.3 }); };               // a springy board in the air
P.door = function (x0, y0, x1, y1, bx, by) { this.gates.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, bx: bx, by: by == null ? this.gy(bx) : by, bw: 26 }); };      // a door and its button at (bx, by), by left out: on the ground
function gateKey(lv, g) { return DP.box(g.bx, g.by - 4, 36); }                                                                                   // what a player draws to open a door: a filled box just above the button
P.has = function (twist) { return this.twists.indexOf(twist) >= 0; };             // two twists that would lie on top of each other: only one of them

/* ---- twists ---- a kind offers some: g.twist(name, function) adds one thing where it matters on this map (or returns false: no room for it here) */
P.twist = function (name, add) { this.offers.push({ name: name, add: add }); };
P.addTwists = function (seed) {                     // none before level 6; later one on more and more maps, sometimes two, and always some maps with none. Neighbouring levels never share a twist
  var L = this.level, r = this.rnd(), n = L < 6 ? 0 : r < this.lerp(0.06, 0.3) && L > 12 ? 2 : r < this.lerp(0.6, 0.95) ? 1 : 0;
  var list = this.offers.filter(function (o) { var h = seed; for (var i = 0; i < o.name.length; i++) h = DP.hash2(h, o.name.charCodeAt(i)); return ((h >>> 8) + L) % 2 === 0; });
  while (n > 0 && list.length && this.tested++ < 6) {
    var all = 0; list.forEach(function (o) { all += RARE[o.name] || 1; });
    var q = this.rnd() * Math.max(all, 1), k = 0; while (k < list.length && (q -= RARE[list[k].name] || 1) >= 0) k++;
    if (k === list.length) break;                   // only rare ones left: none of them this time
    var t = list.splice(k, 1)[0], m = this.mark(); if (t.add.call(this) === false) continue;
    if (wrong(this.world())) this.undo(m); else { this.twists.push(t.name); n--; }             // it may not disturb a star or close the way
  }
};
var RARE = { gust: 0.25, spikes: 0.6, blade: 0.5, patrol: 0.6 };                                                                                                // things that many kinds offer are taken less often
P.busy = function (x0, y0, x1, y1) {                // does something that hangs in the air or blows (wind, a low ceiling, a curtain, a blade) reach into this rectangle? No two of them in one place
  return this.boosts.concat(this.boxes.filter(function (b) { return b.kind === 'ceil'; }).map(function (b) { return { x0: b.cx - b.hw, x1: b.cx + b.hw, y0: b.cy - b.hh, y1: b.cy + b.hh }; }),
    this.rotors.map(function (r) { return { x0: r.cx - 50, x1: r.cx + 50, y0: r.cy - 50, y1: r.cy + 50 }; })).some(function (q) { return x0 < q.x1 - 4 && q.x0 < x1 - 4 && y0 < q.y1 - 4 && q.y0 < y1 - 4; });
};
P.blade = function (x, y, room) {                   // a slowly turning bar, no longer than `room` to each side; deadly from level 13 on. Left out where it would close the way
  if (this.busy(x - 50, y - 50, x + 50, y + 50)) return false;
  this.rotor(x, y, Math.min(room || 90, this.lerp(44, 74)), (this.chance(0.5) ? -1 : 1) * this.lerp(0.8, 1.5), this.d > 0.42);
};
P.gust = function (x0, y0, x1, y1, dir) {            // wind that blows the ball back (dir 1: to the right)
  if (this.busy(x0, y0, x1, y1)) return false;
  this.wind(x0, y0, x1, y1, (dir || -1) * this.lerp(3.5, 6.5), 0);
};
P.guard = function (x0, x1, y) {                    // a spiky block walks up and down between x0 and x1 on the ground or at height y
  var amp = Math.min(100, (x1 - x0) / 2 - 34); if (amp < 22) return false;
  this.patrol((x0 + x1) / 2, amp, this.lerp(1, 1.9), this.rr(0, 6.28), y);
};
P.curtain = function (x, y) { if (this.busy(x - 13, 0, x + 13, y)) return false; this.block(x - 13, -20, x + 13, y, 'ceil'); };                                 // hangs down from the top edge to height y
P.sill = function (x, y, h) { this.block(x - 9, y - h, x + 9, y + 4); };                                                                                        // a low wall, h high, standing on y
P.lid = function (x0, x1, y) { if (this.busy(x0, y - 22, x1, y)) return false; this.block(x0, y - 22, x1, y, 'ceil'); };                                        // a low ceiling, y = its lower side

/* Math.sin, exp ... differ in the last digits from browser to browser: everything is rounded before it is looked at, so that every browser gets the same map */
var STEP = { a: 1000, ang: 1000, w: 1000, ph: 1000, omega: 1000, ax: 100, ay: 100, rest: 100, fric: 100, density: 100, v: 100 };         // parts of one; all lengths: half pixels
function rounded(o) { for (var k in o) { if (typeof o[k] === 'number') o[k] = Math.round(o[k] * (STEP[k] || 2)) / (STEP[k] || 2); else if (o[k] && typeof o[k] === 'object') rounded(o[k]); } }
P.world = function (o) {                            // the scene as a level, not yet mirrored. o (see join): x0, x1: the part of the ground that is wanted (it may go on beyond the scene), end: where a pit ends that has no far side, flat: from there on the ground is level, deep: how far down ravines go, bottom: rock that ends there, its pits get a floor
  [this.surface, this.pits, this.iceSpans, this.boxes, this.dyn, this.seesaws, this.jets, this.boosts, this.rotors, this.movers, this.springs, this.spikes, this.portals, this.gates, this.stars, this.features, this.start, this.ropeDef].forEach(rounded);
  var self = this, chains = [], cur = [], x, pits = this.pits;
  var from = o ? o.x0 : 0, to = o ? o.x1 : W, below = o ? o.deep : H + 40, bottom = o ? o.bottom : null;
  if (o) pits = pits.map(function (p) { return p[1] > W - 2 ? [p[0], Math.min(o.end, to), p[2]] : p; }).filter(function (p) { return p[0] < to && p[1] > from; });
  function ice(xx) { return self.iceSpans.some(function (s) { return xx > s[0] && xx < s[1]; }); }
  var xs = []; for (x = from; x < to; x += 12) xs.push(x); xs.push(to);
  this.surface.forEach(function (p) { xs.push(p[0]); }); pits.forEach(function (p) { xs.push(p[0], p[1]); });
  xs = xs.filter(function (v, i) { return v >= from && v <= to && xs.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
  var gy = function (xx) { return self.gy(o ? Math.min(xx, o.flat) : xx); };
  function flush() { if (cur.length > 1) { var run = [cur[0]], mat = null; for (var q = 0; q + 1 < cur.length; q++) { var m = cur[q][0] !== cur[q + 1][0] && ice((cur[q][0] + cur[q + 1][0]) / 2) ? 'ice' : 'ground'; if (mat === null) mat = m; if (m !== mat) { chains.push(chain(run, mat)); run = [cur[q]]; mat = m; } run.push(cur[q + 1]); } chains.push(chain(run, mat)); } cur = []; }
  function chain(pts, mat) { return bottom == null ? { pts: pts, mat: mat } : { pts: pts, mat: mat, bottom: bottom }; }
  xs.forEach(function (xx) {
    var y = gy(xx), p = pits.filter(function (q) { return xx >= q[0] && xx <= q[1]; })[0];
    if (!p) { cur.push([xx, y]); return; }
    if (bottom != null) { if (xx === p[0]) cur.push([xx, y], [xx, pitFloor(self, p)]); else if (xx === p[1]) cur.push([xx, pitFloor(self, p)], [xx, y]); return; }
    var deep = Math.max(y + 130, below);            // a high ravine has walls all the way down
    if (xx === p[0]) { if (xx > from) cur.push([xx, y], [xx, deep]); flush(); } else if (xx === p[1] && xx < to) cur.push([xx, deep], [xx, y]);
  });
  flush();
  var lv = { w: W, h: H, floors: [{ x0: from, x1: to, bottom: bottom == null ? 1e9 : bottom, gy: bottom == null ? gy : function (xx) { var p = pits.filter(function (q) { return xx > q[0] && xx < q[1]; })[0]; return p ? pitFloor(self, p) : gy(xx); } }], chains: chains, boxes: this.boxes, dyn: this.dyn, seesaws: this.seesaws, jets: this.jets, boosts: this.boosts, rotors: this.rotors, movers: this.movers, springs: this.springs, spikes: this.spikes, portals: this.portals, gates: this.gates,
    rope: this.ropeDef, stars: this.stars, order: this.stars.map(function (_, i) { return i; }), features: this.features.filter(function (f) { return f.type !== 'scene'; }).sort(function (a, b) { return a.x0 - b.x0; }), start: this.start, gy: gy };
  lv.stars.forEach(function (s, i) { s.n = i + 1; });
  return lv;
};
function cleared(lv) {                              // no spikes across a box that stands in them
  lv.spikes = [].concat.apply([], lv.spikes.map(function (p) {
    var free = [[p.x0, p.x1]], n = 0;
    lv.boxes.forEach(function (b) {
      var l = b.cx - b.hw - 3, r = b.cx + b.hw + 3; if (b.a || b.kind === 'bounce' || b.cy + b.hh < p.top + 4 || b.cy - b.hh > p.top + 2 || r < p.x0 || l > p.x1) return;
      n++; free = [].concat.apply([], free.map(function (f) { return r < f[0] || l > f[1] ? [f] : [[f[0], l], [r, f[1]]]; }));
    });
    return n ? free.filter(function (f) { return f[1] - f[0] > 24; }).map(function (f) { return { x0: half(f[0]), x1: half(f[1]), top: p.top, y: p.y }; }) : [p];
  }));
  return lv;
}
P.finish = function () { var lv = cleared(this.world()); return this.mirror ? mirrored(lv) : lv; };                                                 // -> the level: what Sim, the drawing code, the solver and route.js read
function inPit(g, p, list) { return list.filter(function (b) { var x = b.cx == null ? b.x : b.cx; return x > p[0] && x < p[1]; }); }
function pitFloor(g, p) {                           // the floor of a pit in an upper scene: below everything that hangs, stands or glides in it
  var y = Math.max(g.gy(p[0]), g.gy(p[1])) + 130;
  inPit(g, p, g.boxes).forEach(function (b) { y = Math.max(y, b.cy + b.hh < H - 10 ? b.cy + b.hh + 26 : b.cy - b.hh + 90); }); inPit(g, p, g.movers).forEach(function (m) { y = Math.max(y, m.cy + Math.abs(m.ay) + 50); }); inPit(g, p, g.stars).forEach(function (s) { y = Math.max(y, s.y + 80); });
  return y;
}
function mirrored(lv, c) {                              // the same level seen in a mirror: x -> c - x (left out: the whole level is turned round)
  if (c == null) c = lv.w; function X(v) { return c - v; }
  function span(o) { var a = o.x0; o.x0 = X(o.x1); o.x1 = X(a); }
  lv.chains.forEach(function (c) { c.pts = c.pts.map(function (p) { return [X(p[0]), p[1]]; }).reverse(); }); lv.chains.reverse();
  lv.boxes.concat(lv.dyn, lv.seesaws, lv.rotors, lv.movers, lv.springs, lv.gates).forEach(function (o) { o.cx = X(o.cx); if (o.a) o.a = -o.a; });
  lv.gates.forEach(function (g) { g.bx = X(g.bx); });
  lv.rotors.forEach(function (r) { r.omega = -r.omega; }); lv.movers.forEach(function (m) { if (m.ax && m.ay) m.ax = -m.ax; else if (m.ax) m.ph += Math.PI; });
  lv.jets.concat(lv.boosts, lv.spikes, lv.features).forEach(span); lv.boosts.forEach(function (b) { b.ax = -b.ax; }); lv.features.forEach(function (f) { var t = f.y0; f.y0 = f.y1; f.y1 = t; }); lv.features.reverse();
  lv.portals.forEach(function (p) { [p.a, p.b].forEach(function (e) { e.x = X(e.x); e.nx = -e.nx; }); });
  if (lv.rope) { lv.rope.ax = X(lv.rope.ax); lv.rope.ang = -lv.rope.ang; }
  lv.stars.forEach(function (s) { s.x = X(s.x); if (s.from) s.from[0] = X(s.from[0]); }); lv.start.x = X(lv.start.x); var g = lv.gy; lv.gy = function (x, y) { return g(X(x), y); };
  lv.floors.forEach(function (f) { var q = f.gy; span(f); f.gy = function (x) { return q(X(x)); }; }); (lv.scenes || []).forEach(span);
  return lv;
}

/* ---- check ---- -> null, or what is wrong */
function solid(lv, x, y) {                          // is (x, y) more than 3 px inside the ground or a box?
  if (lv.floors.some(function (f) { return x >= f.x0 && x <= f.x1 && y < f.bottom - 3 && y > f.gy(x) + 3; }) && lv.chains.some(function (c) { return x > c.pts[0][0] && x < c.pts[c.pts.length - 1][0] && !(y > c.bottom); })) return true;
  return lv.boxes.some(function (b) { var dx = x - b.cx, dy = y - b.cy, c = Math.cos(b.a), s = Math.sin(b.a); return Math.abs(dx * c + dy * s) < b.hw - 3 && Math.abs(dy * c - dx * s) < b.hh - 3; });
}
function overlaps(lv) {                             // moving and mechanical things: not inside something solid anywhere on their way, and not in each other's way
  var things = [], i, j, bad = null;
  function add(name, cx, cy, hw, hh) { things.push({ name: name, x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh }); }
  lv.rotors.forEach(function (r) { add('rotor', r.cx, r.cy, r.r, r.r); });
  lv.movers.forEach(function (m) { add(m.deadly ? 'patrol' : 'mover', m.cx, m.cy, m.hw + Math.abs(m.ax), m.hh + Math.abs(m.ay)); });
  lv.springs.forEach(function (s) { add('spring', s.cx, s.cy, s.hw, s.hh); });
  lv.gates.forEach(function (g) { add('door', g.cx, g.cy, g.hw, g.hh); });
  lv.portals.forEach(function (p) { add('portal', p.a.x, p.a.y, 14, 24); add('portal', p.b.x, p.b.y, 14, 24); });
  lv.seesaws.forEach(function (s) { add('beam', s.cx, s.cy, s.hw, s.hh); });
  lv.dyn.forEach(function (d) { add('crate', d.cx, d.cy, d.hw, d.hh); });
  things.forEach(function (t) {
    var round = t.name === 'rotor', cx = (t.x0 + t.x1) / 2, cy = (t.y0 + t.y1) / 2, hw = (t.x1 - t.x0) / 2, hh = (t.y1 - t.y0) / 2, n = Math.ceil((hw + hh) / 4);
    for (i = 0; i < n && !bad; i++) {               // points along its outline
      var a = i / n * 2 * Math.PI, ux = Math.cos(a), uy = Math.sin(a), k = round ? 1 : 1 / Math.max(Math.abs(ux), Math.abs(uy));
      if (solid(lv, cx + hw * ux * k, cy + hh * uy * k)) bad = t.name + ' in something solid';
    }
  });
  things.forEach(function (t) { lv.spikes.forEach(function (s) { if (!bad && t.x0 < s.x1 + 6 && s.x0 - 6 < t.x1 && t.y0 < s.y && s.top < t.y1) bad = t.name + ' on spikes'; }); });
  for (i = 0; i < things.length && !bad; i++) for (j = 0; j < i && !bad; j++) { var p = things[i], q = things[j]; if (p.name === 'crate' && q.name === 'crate') continue; if (p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1) bad = p.name + ' on ' + q.name; }
  return bad;
}
function danger(lv, x, y) {                         // distance to the nearest thing that costs the ball
  var d = 1e9;
  function box(cx, cy, hw, hh) { d = Math.min(d, Math.hypot(Math.max(Math.abs(x - cx) - hw, 0), Math.max(Math.abs(y - cy) - hh, 0))); }
  lv.spikes.forEach(function (s) { box((s.x0 + s.x1) / 2, (s.top + s.y) / 2, (s.x1 - s.x0) / 2, (s.y - s.top) / 2); });
  lv.movers.forEach(function (m) { if (m.deadly) box(m.cx, m.cy, m.hw + Math.abs(m.ax), m.hh + Math.abs(m.ay)); });
  lv.rotors.forEach(function (r) { if (r.deadly) d = Math.min(d, Math.hypot(x - r.cx, y - r.cy) - r.r); });
  return d;
}
/* does the star have the reason it claims? */
function reason(lv, s) {
  var x = s.x, y = s.y, i, a, hit = {}, n = 0;
  function near(o, dx, y0, y1) { return Math.abs(x - o.cx) < dx && o.cy - y > y0 && o.cy - y < y1; }       // above o, sideways at most dx away
  function seat() { for (i = 16; i <= 42; i += 3) if (solid(lv, x, y + i + 3.5)) return true; return false; }
  switch (s.why) {
    case 'stand': return seat();
    case 'glide': return lv.movers.some(function (m) { return !m.deadly && Math.abs(x - m.cx) < Math.abs(m.ax) + m.hw && y < m.cy + Math.abs(m.ay) && y > m.cy - Math.abs(m.ay) - 60; });
    case 'spring': return lv.springs.some(function (o) { return near(o, 75, 60, 285); });
    case 'bounce': return lv.boxes.some(function (o) { return o.kind === 'bounce' && near(o, o.hw + 50, 40, 270); });
    case 'throw': return lv.seesaws.some(function (o) { return near(o, o.hw + 60, 60, 320); });
    case 'updraft': return lv.jets.some(function (j) { return x > j.x0 && x < j.x1 && y > j.y0 - 60 && y < j.y1; });
    case 'swing': return !!lv.rope && y > lv.rope.ay && Math.abs(Math.hypot(x - lv.rope.ax, y - lv.rope.ay) - lv.rope.len) < 34;
    case 'jump': return !!s.from && solid(lv, s.from[0], s.from[1] + 12) && s.from[1] - y < 225 - 0.0012 * Math.pow(x - s.from[0], 2) && Math.abs(x - s.from[0]) < 420;        // what a ball at 12 m/s reaches
    case 'portal': return lv.portals.some(function (p) { return [p.a, p.b].some(function (e) { return (x - e.x) * e.nx > 40 && (x - e.x) * e.nx < 180 && Math.abs(y - e.y) < 70; }); });
    case 'blades': return lv.rotors.filter(function (r) { return Math.hypot(x - r.cx, y - r.cy) - r.r < 130; }).length > 1;
    case 'nook': for (a = 0; a < 8; a++) for (i = 18; i < 175 && !hit[a]; i += 5) if (solid(lv, x + Math.cos(a * Math.PI / 4) * i, y + Math.sin(a * Math.PI / 4) * i)) { hit[a] = true; n++; } return n >= 5 && !!(hit[5] || hit[6] || hit[7]);      // walls on most sides, one of them above
  }
  return false;
}
function misplaced(lv, F, s) {                       // F: free space without soft things. -> null, or why no star can be there
  if (s.x < 30 || s.x > lv.w - 30 || s.y < 40 || s.y > lv.h - 30) return 'off the page';
  if (F.at(s.x, s.y) < STAR_R + 2 && s.why !== 'glide') return 'no room';
  if (danger(lv, s.x, s.y) < 50) return 'next to something deadly';
  return reason(lv, s) ? null : 'no reason';
}
function opened(lv) { return lv.gates.length || lv.movers.length ? Object.assign({}, lv, { gates: [], movers: lv.movers.filter(function (m) { return m.deadly; }) }) : lv; }          // the ways to the stars are searched with the doors open (a drawing can open every door) and without the platforms that the ball rides on
function wayFrom(field, p) { var v = field.to(p[0], p[1]), q; if (!isFinite(v) && (q = field.path(p[0], p[1]))) v = DP.pathLen(q); return v; }            // on a slope the nearest cell may be closed: path() looks at those around it
function wrong(lv) {
  var i, s, from = [lv.start.x, lv.start.y], o = overlaps(lv);
  if (!lv.stars.length) return 'no star';
  if (o) return o;
  var all = DP.free(lv, { next: lv.order.length, soft: [] });
  if (from[0] < BALL_R + 4 || from[0] > lv.w - BALL_R - 4 || from[1] < 30 || all.at(from[0], from[1]) < BALL_R - 5 || danger(lv, from[0], from[1]) < 40) return 'start';
  for (i = 0; i < lv.stars.length; i++) {
    s = lv.stars[i]; o = misplaced(lv, all, s); if (o) return 'star ' + (i + 1) + ': ' + o;
    for (var j = 0; j < i; j++) if (Math.hypot(s.x - lv.stars[j].x, s.y - lv.stars[j].y) < (s.pair || lv.stars[j].pair ? 90 : APART)) return 'stars too close';
  }
  for (i = 0; i < lv.gates.length; i++) if (all.at(lv.gates[i].bx, lv.gates[i].by - 22) < 17) return 'button ' + (i + 1);      // room for the weight that a player draws above it
  var open = DP.free(opened(lv), { next: 0, throughPortals: true });
  for (i = 0; i < lv.order.length; i++) {
    s = lv.stars[lv.order[i]];
    var way = wayFrom(open.forStar(i).field([s.x, s.y], { from: from }), from); if (!isFinite(way)) return 'no way to star ' + (i + 1);
    if (way < (i ? 100 : 170)) return 'star ' + (i + 1) + ' too near';
    from = [s.x, s.y];
  }
  return lv.link === 'portal' && !awayFrom(lv) ? 'no way out of the portal' : null;
}
/* the portal between two storeys stands wherever the upper scene begins: can the ball get away from it, to the next star or into another portal? What comes within 22 px goes back down at once */
function awayFrom(lv) {
  var p = lv.portals[lv.portals.length - 1].b, n = lv.scenes[0].stars, s = lv.stars[lv.order[n]], goals = [[s.x, s.y]];
  lv.portals.slice(0, -1).forEach(function (q) { [q.a, q.b].forEach(function (e) { goals.push([e.x + e.nx * 30, e.y]); }); });
  var field = DP.free(opened(lv), { next: n }).field([p.x + p.nx * 30, p.y], { near: 14 });
  return goals.some(function (g) { return isFinite(wayFrom(field, g)); });
}

/* ---- big maps ---- from level 16 on a map can be larger than one screen: two or three scenes side by side (long) or two on top of each other (tall: a climb or a descent through a shaft at one side).
   Every scene is built and checked alone, in its own frame; join() cuts off its empty ends, moves it to its place and makes the way to the next one. */
var LONG = 2600, TALL = 1640, DEEPER = 400;         // px: no map is larger; so far below the map the walls of ravines and the pillars go on (a wide window shows some of it)
function planFor(seed, level) {                     // -> { size: 'one' | 'long' | 'tall', up: a tall one is a climb, n: [stars of every scene, in the order of the way] }
  var n = starCount(seed, level), r = DP.mulberry32(DP.hash2(seed, level * 31 + 6)), p = { size: 'one', up: false, n: [n] }, m;
  if (level < 16 || n < 6 && r() > 0.3 + 0.1 * n) return p;
  p.size = r() < 0.5 ? 'long' : 'tall'; p.up = r() < 0.5; m = p.size === 'long' && r() < (n > 5 ? 0.3 : n > 3 ? 0.15 : 0) ? 3 : 2;
  p.n = split(n, m, r); return p;
}
function split(n, m, r) { var list = [], i, k; for (i = 0; i < m; i++) list.push(Math.floor(n / m)); for (i = n % m; i > 0; i--) { k = Math.floor(r() * m); while (list[k] > Math.floor(n / m)) k = (k + 1) % m; list[k]++; } return list; }
/* what a scene takes up: x from a (60 px before its first thing) to b (60 px behind the last one), y from top (its highest thing) to low (its deepest ground) and deep (its deepest thing) */
function extent(g) {
  var a = W, b = 0, top = H, low = 0, deep = 0, x, lv = g.world();
  function see(x0, y0, x1, y1) { if (y1 < H - 10) deep = Math.max(deep, y1); a = Math.min(a, x0); b = Math.max(b, x1 > W - 4 ? Math.min(W, x0 + 90) : x1); top = Math.min(top, y0 <= 0 ? y1 + 90 : y0); }       // what hangs down from the top edge can be made shorter
  function box(o) { var c = Math.abs(Math.cos(o.a || 0)), s = Math.abs(Math.sin(o.a || 0)), ex = o.hw * c + o.hh * s + Math.abs(o.ax || 0), ey = o.hw * s + o.hh * c + Math.abs(o.ay || 0); see(o.cx - ex, o.cy - ey, o.cx + ex, o.cy + ey); if (o.a) b = Math.max(b, Math.min(W, o.cx + ex)); }      // a tilted board cannot be cut
  lv.boxes.concat(lv.dyn, lv.seesaws, lv.springs, lv.gates, lv.movers).forEach(box); lv.gates.forEach(function (o) { see(o.bx - 40, o.by - 60, o.bx + 40, o.by); });
  lv.rotors.forEach(function (o) { see(o.cx - o.r, o.cy - o.r, o.cx + o.r, o.cy + o.r); }); lv.jets.concat(lv.boosts).forEach(function (o) { see(o.x0, Math.max(1, o.y0), o.x1, o.y1); }); lv.spikes.forEach(function (o) { see(o.x0, o.top, o.x1, o.y); });
  lv.portals.forEach(function (p) { [p.a, p.b].forEach(function (e) { see(e.x - 40, e.y - 40, e.x + 40, e.y + 40); }); });
  lv.stars.forEach(function (s) { see(s.x - 40, s.y - 30, Math.min(W - 5, s.x + 40), s.y + 24); if (s.from) see(s.from[0] - 100, s.y, s.from[0], s.from[1]); });
  g.features.forEach(function (f) { a = Math.min(a, f.x0); b = Math.max(b, f.x1 > W - 4 ? Math.min(W, f.x0 + 90) : f.x1); });
  g.pits.forEach(function (p) { a = Math.min(a, p[0]); b = Math.max(b, p[1] > W - 2 ? Math.min(W, p[0] + 90) : p[1]); });
  if (g.first) { a = 0; top = Math.min(top, lv.start.y - 30); }
  a = Math.max(0, a - 60); b = ten(Math.min(W, b + 60));
  for (x = a; a > 0 && x < a + 40; x += 5) if (Math.abs(g.gy(x + 5) - g.gy(x)) > 12) { a = x + 5; break; }                      // no thin needle of rock when the cut lies just before a step
  for (x = b; b < W && x > b - 40; x -= 5) if (Math.abs(g.gy(x - 5) - g.gy(x)) > 12) { b = Math.floor((x - 5) / 10) * 10; break; }
  a = ten(a + 4);
  for (x = a; x <= b; x += 20) { low = Math.max(low, g.gy(x)); top = Math.min(top, g.gy(x) - 40); }
  var open = g.pits.some(function (p) { return p[1] > W - 2; }); return { a: a, b: b, top: top, low: low, star: Math.max.apply(null, lv.stars.map(function (s) { return s.y; })), deep: deep, open: open, flat: open ? W : b };                    // open: the scene ends with a pit that has no far side; flat: from here on the ground is level
}
function half(v) { return Math.round(v * 2) / 2; }
function ten(v) { return Math.round(v / 10) * 10; }                  // scenes are moved by whole cells of the grid in route.js: what was free alone is free in the big map
var EACH = ['boxes', 'dyn', 'seesaws', 'jets', 'boosts', 'rotors', 'movers', 'springs', 'spikes', 'portals', 'gates', 'stars', 'features'];
function part(g, o) {                               // a copy of the scene as a level; o as in world(), sky: where things begin that hang down from above, cut: where things end that go on to the right edge (left out: x1)
  var lv = g.world(o), q = {}, end = Math.min(o.end, o.x1), cut = o.cut || o.x1; for (var k in lv) q[k] = k !== 'gy' && k !== 'floors' && lv[k] && typeof lv[k] === 'object' ? JSON.parse(JSON.stringify(lv[k])) : lv[k];
  q.features.forEach(function (f) { if (f.x1 > W - 2) f.x1 = f.type === 'pit' ? end : o.x1; });
  ['jets', 'boosts', 'spikes', 'features'].forEach(function (n) { q[n].forEach(function (f) { f.x1 = Math.min(f.x1, cut); f.x0 = Math.max(f.x0, o.x0); }); });
  q.boxes.forEach(function (b) {                    // cut or made longer to fit
    if (b.a) return; var x0 = Math.max(b.cx - b.hw, o.x0), x1 = Math.min(b.cx + b.hw, cut), y0 = b.cy - b.hh, y1 = b.cy + b.hh;
    if (y0 <= 0) y0 = o.sky; if (y1 >= H - 10) y1 = o.bottom != null ? o.bottom - 6 : o.deep; else if (o.bottom != null) y1 = Math.min(y1, o.bottom - 6);
    b.cx = (x0 + x1) / 2; b.hw = (x1 - x0) / 2; b.cy = (y0 + y1) / 2; b.hh = (y1 - y0) / 2;
  });
  if (o.bottom != null) ['jets', 'boosts'].forEach(function (n) { q[n].forEach(function (f) { f.y1 = Math.min(f.y1, half(lv.floors[0].gy((f.x0 + f.x1) / 2))); }); });      // the air does not blow through the rock
  if (o.bottom != null) g.pits.forEach(function (p) {       // spikes on the floor of its pits
    if (p[2] !== 'plain' && p[2] !== 'seesaw' || p[0] >= o.x1 || inPit(g, p, g.boxes).some(function (b) { return b.kind === 'bounce'; })) return;
    var y = pitFloor(g, p); q.spikes.push({ x0: half(p[0] + 6), x1: half((p[1] > W - 2 ? end : p[1]) - 6), top: y - 18, y: y });
  });
  return cleared(q);
}
function moved(lv, dx, dy) {
  function xy(o) { o.x += dx; o.y += dy; }
  lv.chains.forEach(function (c) { c.pts = c.pts.map(function (p) { return [p[0] + dx, p[1] + dy]; }); if (c.bottom != null) c.bottom += dy; });
  lv.boxes.concat(lv.dyn, lv.seesaws, lv.rotors, lv.movers, lv.springs, lv.gates).forEach(function (o) { o.cx += dx; o.cy += dy; }); lv.gates.forEach(function (o) { o.bx += dx; o.by += dy; });
  lv.jets.concat(lv.boosts, lv.features).forEach(function (o) { o.x0 += dx; o.x1 += dx; o.y0 += dy; o.y1 += dy; if (o.top != null) o.top += dy; }); lv.spikes.forEach(function (o) { o.x0 += dx; o.x1 += dx; o.top += dy; o.y += dy; });
  lv.portals.forEach(function (p) { xy(p.a); xy(p.b); }); if (lv.rope) { lv.rope.ax += dx; lv.rope.ay += dy; } lv.stars.forEach(function (s) { xy(s); if (s.from) { s.from[0] += dx; s.from[1] += dy; } }); xy(lv.start);
  var g = lv.gy; lv.gy = function (x) { return g(x - dx) + dy; };
  lv.floors.forEach(function (f) { var q = f.gy; f.x0 += dx; f.x1 += dx; f.bottom += dy; f.gy = function (x) { return q(x - dx) + dy; }; });
  return lv;
}
function join(G, plan, r) {                         // G: the scenes in the order of the way. -> the level, or null: does not fit
  var E = G.map(extent), P = [], extra = {}, link = 'way', w = 0, h = H, i;
  function rr(a, b) { return half(a + (b - a) * r()); }
  if (plan.size === 'long') {
    extra = { chains: [], floors: [], features: [] }; var y = 0;
    G.forEach(function (g, i) {
      var e = E[i], x0 = i ? e.a : 0, x1 = e.b + (e.open ? 50 : 0), dy = 0, gap = 0;
      if (i) {                                      // the ground goes on at the same height, higher or lower: on a slope, behind a step or behind a gap
        var y0 = half(g.gy(x0)), how = r(), lo = 70 - e.top, hi = Math.min(740 - e.low, 780 - e.deep, 690 - e.star); dy = y + (how < 0.35 ? rr(-120, -50) : how < 0.7 ? rr(50, 170) : rr(-20, 20)) - y0; dy = ten(lo > hi ? 0 : Math.max(lo, Math.min(hi, dy))); y0 += dy;
        var d = Math.abs(y0 - y); gap = r() < 0.55 ? 30 + d * 1.4 : r() < 0.5 && d > 40 ? 4 : -rr(80, 150); if (gap < 0 && Math.abs(g.gy(x0 - 50) - g.gy(x0)) < 30) x0 -= 50;           // room to land behind a gap
        gap = (Math.ceil((w + Math.abs(gap) - x0) / 10) * 10 + x0 - w) * (gap < 0 ? -1 : 1);        // > 0: slope this long, < 0: gap this wide
        if (gap > 0) bridge([w, y], [w + gap, y0]); else { var c = P[i - 1].chains[P[i - 1].chains.length - 1]; c.pts.push([w, H + DEEPER]); extra.features.push({ type: 'pit', x0: w, x1: w - gap, y0: y, y1: y0, variant: 'plain' }); }
        w += Math.abs(gap);
      }
      if (i === G.length - 1) x1 += Math.ceil((w + x1 - x0) / 10) * 10 - (w + x1 - x0);
      var lv = moved(part(g, { x0: x0, x1: x1, end: e.b, flat: e.flat, deep: H + DEEPER - dy, sky: Math.min(-20, -20 - dy) }), w - x0, dy); if (gap < 0) lv.chains[0].pts.unshift([w, H + DEEPER]);
      P.push(lv); w += x1 - x0; y = half(lv.gy(w - 1));
    });
    if (w > LONG) return null;
  } else {
    var up = plan.up, u = up ? 1 : 0, U = G[u], L = G[1 - u], eu = E[u], el = E[1 - u], ua = up ? eu.a : 0, la = 0, bottom = 0, x; link = !up ? 'drop' : r() < 0.4 ? 'jet' : r() < 0.7 ? 'lift' : 'portal';
    var sw = link === 'portal' ? 0 : ten(rr(145, 184));  // width of the shaft
    if (!up) L.stars.forEach(function (s) { la = Math.min(la, ten(s.x - sw - 45)); });         // the ball does not fall on a star
    w = Math.ceil(Math.max(1100, eu.b + (eu.open ? 50 : 0) - ua + sw, el.b + (el.open ? 50 : 0) - la + (up ? Math.max(sw, 110) + 30 : 0)) / 10) * 10;
    for (x = ua; x < ua + w - sw + 20; x += 20) bottom = Math.max(bottom, U.gy(Math.min(x, eu.flat))); U.pits.forEach(function (p) { bottom = Math.max(bottom, pitFloor(U, p)); }); bottom = half(bottom + 46);
    var du = ten(Math.min(0, 130 - eu.top)), dl = ten(bottom + du + 140 - el.top); h = Math.ceil((dl + Math.min(H, Math.max(el.low + 80, el.deep + 20, el.star + 110))) / 10) * 10; if (h > TALL) return null;
    var lu = moved(part(U, { x0: ua, x1: ua + w - sw, end: eu.b, flat: eu.flat, bottom: bottom, sky: -20 - du }), 0, du), ll = moved(part(L, { x0: la, x1: la + w, cut: up && sw ? la + w - sw - 14 : 0, end: el.b, flat: el.flat, deep: h + DEEPER - dl, sky: bottom + du - 4 - dl }), 0, dl);
    if (up) mirrored(lu, w - sw + ua); else mirrored(ll, w + la);
    if (up) {
      var yl = half(ll.gy(w - 20)), yu = half(lu.gy(w - sw - 10));
      if (link === 'jet') extra.jets = [{ x0: w - sw + 4, x1: w - 2, y0: yu - 80, y1: yl }];
      if (link === 'portal') extra.portals = [{ a: { x: w - 26, y: yl - 40, nx: -1, ny: 0 }, b: { x: w - 26, y: yu - 40, nx: -1, ny: 0 } }];
      if (link === 'lift') {                        // a platform that goes up and down between the two floors; at the bottom it sinks into a recess
        var xr = w - sw + 6, c = ll.chains[ll.chains.length - 1], f = ll.floors[0], q = f.gy; c.pts = c.pts.filter(function (p) { return p[0] < xr; }).concat([[xr, yl], [xr, yl + 14], [w, yl + 14]]); f.gy = function (x) { return q(x) + (x > xr ? 14 : 0); };
        extra.movers = [{ cx: (xr + w) / 2, cy: half((yl + yu) / 2 + 6.5), hw: half((w - xr) / 2 - 5), hh: 7, ax: 0, ay: half((yl - yu) / 2), w: 0.6, ph: Math.round(r() * 6283) / 1000, deadly: false }];
      }
    }
    P = up ? [ll, lu] : [lu, ll];
  }
  function bridge(a, b) {
    var pts = [], n = Math.max(1, Math.round((b[0] - a[0]) / 12)), k; function gy(x) { var t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t); }
    for (k = 0; k <= n; k++) { x = a[0] + (b[0] - a[0]) * k / n; pts.push([x, gy(x)]); } extra.chains.push({ pts: pts, mat: 'ground' }); extra.floors.push({ x0: a[0], x1: b[0], bottom: 1e9, gy: gy });
  }
  var lv = P[0], count = lv.stars.length; lv.scenes = P.map(function (q, i) { var f = q.floors[0]; return { x0: f.x0, x1: f.x1, y0: i === (plan.up ? 0 : 1) && h > H ? P[1 - i].floors[0].bottom : 0, y1: f.bottom < 1e8 ? f.bottom : h, kind: '', layout: G[i].layout, stars: q.stars.length }; });
  P.slice(1).concat(extra).forEach(function (q) { ['chains', 'floors'].concat(EACH).forEach(function (k) { if (q[k]) lv[k] = lv[k].concat(q[k]); }); });
  lv.w = w; lv.h = h; lv.link = link; lv.order = lv.stars.map(function (_, k) { return k; }); lv.stars.forEach(function (s, k) { s.n = k + 1; }); lv.portals.forEach(function (p, k) { p.ci = k; });
  lv.features.sort(function (a, b) { return a.x0 - b.x0; }); lv.chains = welded(lv.chains);
  lv.gy = function (x, y) {                         // the lowest ground at x; with y: the first one at that height (24 px above it are allowed) or below it
    var best = null, low = null; lv.floors.forEach(function (f) { if (x < f.x0 || x > f.x1) return; var v = f.gy(x); if (low == null || v > low) low = v; if (y != null && v >= y - 24 && (best == null || v < best)) best = v; }); return best != null ? best : low != null ? low : lv.h;
  };
  return lv;
}
function welded(list) {                             // pieces of ground that meet become one: no seam that the ball could feel
  var out = []; list.sort(function (a, b) { return (a.bottom || 0) - (b.bottom || 0) || a.pts[0][0] - b.pts[0][0]; });
  list.forEach(function (c) { var q = out[out.length - 1], e = q && q.pts[q.pts.length - 1]; if (q && q.mat === c.mat && q.bottom === c.bottom && Math.abs(e[0] - c.pts[0][0]) < 0.6 && Math.abs(e[1] - c.pts[0][1]) < 0.6) q.pts = q.pts.concat(c.pts.slice(1)); else out.push(c); });
  return out;
}
/* ---- which kinds on which level ---- new kinds first; later the ones that have been away longest. -> [{ kind, nth: how many times it has been there before }], one for every scene */
function kindsFor(seed, level) {
  var rnd = DP.mulberry32(DP.hash2(seed, 77)), last = {}, times = {}, fams = [], out, count = 0;
  function fam(q) { return q.fam || q.id; }
  function some(list, f) { var r = list.filter(f); return r.length ? r : list; }
  for (var l = 1; l <= level; l++) {
    out = planFor(seed, l).n.map(function (n, i) {
      var av = some(KINDS.filter(function (q) { return q.min <= l && !(q.max < l) && (q.most || 5) >= n && !(i && q.first); }), function (q) { return fams.indexOf(fam(q)) < 0; });
      var fresh = av.filter(function (q) { return last[q.id] == null; }), r = rnd();
      var list = fresh.length ? fresh : av.sort(function (a, b) { return last[a.id] - last[b.id]; }).slice(0, Math.max(1, Math.ceil(av.length * 0.4))), k = list[Math.floor(r * list.length)];
      last[k.id] = ++count; times[k.id] = (times[k.id] || 0) + 1; fams = fams.slice(l > 10 ? -2 : -1).concat(fam(k)); return { kind: k, nth: times[k.id] - 1 };
    });
  }
  return out;
}
/* opts (for tests, a map made to order): kind: id or 'id+id' (one or several scenes), size: 'long' | 'tall' (for several), up: a tall one is a climb, n: number of stars (of every scene), turn: which layout */
function genLevel(seed, level, opts) {
  opts = opts || {}; var plan = planFor(seed, level), kinds, S, lv = null, why = [], tries = 0, round = 0, w, i;
  if (opts.kind) {
    kinds = opts.kind.split('+').map(function (id) { return { kind: KINDS.filter(function (q) { return q.id === id; })[0], nth: opts.turn != null ? 0 : level }; });
    if (kinds.length === 1) plan = { size: 'one', n: [opts.n || plan.n[0]] };
    else plan = { size: opts.size || (plan.size === 'one' ? 'long' : plan.size), up: opts.up != null ? opts.up : plan.up, n: opts.n ? kinds.map(function () { return opts.n; }) : split(Math.max(kinds.length, starCount(seed, level)), kinds.length, DP.mulberry32(seed)) };
  } else kinds = kindsFor(seed, level);
  S = kinds.map(function (c) { return { kind: c.kind, from: (opts.turn != null ? opts.turn : Math.floor(DP.mulberry32(DP.hash2(seed, KINDS.indexOf(c.kind) + 500))() * 60)) + c.nth, t: 0, g: null }; });
  function scene(s, i) {                            // its next try that is good
    while (s.t < 60) {
      var g = new Scene(level, DP.mulberry32(DP.hash2(DP.hash2(seed, level * 7919 + 13 + i * 104729), s.t)), s.from + (opts.turn != null ? 0 : Math.floor(s.t / 12)), plan.n[i], i === 0, i === S.length - 1), bad;
      s.t++; tries++; bad = s.kind.build(g) === false ? 'build' : i && g.ropeDef ? 'a second rope' : g.choose() || wrong(g.world());
      if (bad) why.push(s.kind.id + ' ' + g.layout + ': ' + bad); else { g.addTwists(seed); return g; }
    }
    return null;
  }
  while (!lv && round < 60) {
    for (i = 0; i < S.length; i++) while (!S[i].g && !(S[i].g = scene(S[i], i))) {               // never seen with the kinds as they are: the next kind that has room for so many stars
      if (opts.kind && !opts.next) throw new Error(S[i].kind.id + ' ' + seed + '/' + level + ' (' + plan.n[i] + ' stars): ' + why.join(', '));
      var q = KINDS.indexOf(S[i].kind); do { q = (q + 1) % KINDS.length; } while (KINDS[q].min > level || KINDS[q].max < level || (KINDS[q].most || 5) < plan.n[i] || i && KINDS[q].first); S[i] = { kind: KINDS[q], from: 0, t: 0, g: null };
    }
    if (S.length === 1) { lv = S[0].g.finish(); lv.size = 'one'; break; }
    var G = S.map(function (s) { return s.g; }); lv = join(G, plan, DP.mulberry32(DP.hash2(DP.hash2(seed, level), round))); w = lv ? wrong(lv) : 'too large';
    if (!w) { lv.size = plan.size; if (G[0].mirror) lv = mirrored(lv); break; }
    var lv0 = lv; why.push(plan.size + ': ' + w); lv = null; round++;
    if (S.length === 3 && !opts.kind && !lv0) { S.pop(); plan = { size: plan.size, up: plan.up, n: split(starCount(seed, level), 2, DP.mulberry32(seed)) }; S.forEach(function (s) { s.g = null; }); }         // three scenes are too wide: two with more stars
    else { S[round % S.length].g = null; if (round % 6 === 0 && !opts.size && S.length === 2) plan = { size: plan.size === 'long' ? 'tall' : 'long', up: plan.up, n: plan.n }; }
  }
  if (!lv) throw new Error('no map ' + seed + '/' + level + ': ' + why.join(', '));
  function all(f) { return S.map(function (s) { return f(s.g); }); }
  lv.seed = seed; lv.level = level; lv.kind = S.map(function (s) { return s.kind.id; }).join('+'); lv.layout = all(function (g) { return g.layout; }).join('+'); lv.twists = [].concat.apply([], all(function (g) { return g.twists; })); lv.pieces = [].concat.apply([], all(function (g) { return g.pieces; })); lv.tries = tries - S.length; lv.joins = round; lv.why = why;
  if (lv.scenes) lv.scenes.forEach(function (q, i) { q.kind = S[i].kind.id; });
  if (opts.kind) lv.made = opts;                    // made to order: with these options genLevel builds it again
  var h = 0, s = JSON.stringify(lv, function (key, v) { return typeof v === 'number' ? Math.round(v * 1000) : v; }); for (i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  lv.checksum = h;
  return lv;
}

DP.kind = kind; DP.piece = piece; DP.PIECES = PIECES; DP.starCount = starCount; DP.gateKey = gateKey; DP.KINDS = KINDS; DP.genLevel = genLevel; DP.levelWrong = wrong; DP.difficulty = difficulty; DP.levelPlan = planFor;
})();
