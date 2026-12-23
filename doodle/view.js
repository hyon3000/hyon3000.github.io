/* Doodle - the view: which part of the map is in the picture, and the one place where screen and world coordinates are converted.
   A map of one screen (1200 x 800) is always shown whole, in the middle, and never moves. On a bigger map things keep their size and the picture scrolls:
   it follows the ball (looking a little ahead towards the next star) or the auto-solver's pen; the player looks around with the wheel, the arrow keys,
   the middle mouse button and the overview map in the corner. It never moves while the player draws.
   Coordinates: CSS pixels of the canvas <-> world: px = x * s + ox, py = y * s + oy. */
(function () {
'use strict';
var DP = window.DP, W = DP.W, H = DP.H,
  SMALLEST = 0.8,      // things on a big map are at least this big, compared with a map of one screen
  AWAY = 2.2,          // s: so long the view stays where the player looked while the world runs
  AFTER = 0.7,         // s: so long it stays after a drawing
  ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/* o: { ink, colors: as in game.js, busy(): is the player drawing just now } */
DP.makeView = function (o) {
  var V = { s: 1, ox: 0, oy: 0, page: { s: 1, ox: 0, oy: 0 }, big: false }, lv = null, w = W, h = H, cw = 0, ch = 0, dpr = 1,
    x = 0, y = 0, vw = W, vh = H, rollX = false, rollY = false,      // visible part: left upper corner and size (world); can it scroll sideways / up and down?
    velX = 0, velY = 0, aim = null, goal = null, atHome = true, away = 0, wait = 0, held = false, keys = {}, map = null, last = null, pointer = null;

  /* ---- scale and place ---- */
  function place() {                                // x, y -> the offsets; whole device pixels on a big map, so that the still background only has to be moved
    x = rollX ? clamp(x, 0, w - vw) : (w - vw) / 2; y = rollY ? clamp(y, 0, h - vh) : h - vh;      // room that is left over: at both sides, and above (below the map the walls of the pits would end in the air)
    if (w === W && h === H) { V.ox = V.page.ox; V.oy = V.page.oy; return; }
    V.ox = Math.round(-x * V.s * dpr) / dpr; V.oy = Math.round(-y * V.s * dpr) / dpr;
  }
  function fit() {
    var base = Math.min(cw / W, ch / H), a = cw / w, b = ch / h, s = base;
    V.page = { s: base, ox: (cw - W * base) / 2, oy: (ch - H * base) / 2 };                  // the frame of one screen: for messages
    if (w !== W || h !== H) {
      if (Math.min(a, b) >= base * SMALLEST) s = Math.min(base, a, b);                      // the whole map
      else {
        if (a >= base * SMALLEST) s = Math.min(s, a); if (b >= base * SMALLEST) s = Math.min(s, b);      // a little smaller, when it then only has to scroll one way
        s = Math.min(s, Math.max(base * SMALLEST, Math.min(base, 1)));                                   // or when things still have their natural size then
      }
    }
    V.s = s; vw = cw / s; vh = ch / s; rollX = w * s > cw + 0.5; rollY = h * s > ch + 0.5; V.big = rollX || rollY; layMap();
  }
  V.resize = function (cw1, ch1, dpr1) {
    var mx = x + vw / 2, my = y + vh / 2; cw = cw1; ch = ch1; dpr = dpr1; if (!lv) return;
    fit(); x = mx - vw / 2; y = my - vh / 2; velX = velY = 0; aim = null; place(); if (atHome) V.home(true); setMap(true);
  };
  V.setLevel = function (level) {                   // the map that is already there (R): glide back to the ball, -> true; a new one starts there
    var same = !!lv && lv.checksum === level.checksum && lv.seed === level.seed && lv.level === level.level; lv = level; w = lv.w || W; h = lv.h || H; last = null;
    if (!same) { keys = {}; held = false; if (cw) fit(); }
    V.home(!same); if (!same && cw) setMap(); return same;
  };
  V.toWorld = function (px, py) { return [(px - V.ox) / V.s, (py - V.oy) / V.s]; };
  V.toScreen = function (wx, wy) { return [wx * V.s + V.ox, wy * V.s + V.oy]; };
  V.rect = function () { return [-V.ox / V.s, -V.oy / V.s, (cw - V.ox) / V.s, (ch - V.oy) / V.s]; };
  V.sees = function (b, m) { var r = V.rect(); m = m || 0; return b[0] >= r[0] + m && b[1] >= r[1] + m && b[2] <= r[2] - m && b[3] <= r[3] - m; };

  /* ---- following ---- */
  function ahead(ball, star) {                      // where the view has to be for the ball: a little ahead towards the next star
    var dx = star ? clamp((star[0] - ball[0]) / 2, -vw * 0.24, vw * 0.24) : 0, dy = star ? clamp((star[1] - ball[1]) / 2, -vh * 0.2, vh * 0.2) : 0;
    return [ball[0] + dx - vw / 2, ball[1] + dy - vh / 2];
  }
  function reveal(b, m) {                           // the smallest move that brings the box b into the view
    var mx = Math.min(m, Math.max(0, (vw - b[2] + b[0]) / 2)), my = Math.min(m, Math.max(0, (vh - b[3] + b[1]) / 2));
    return [x + Math.min(0, b[0] - mx - x) + Math.max(0, b[2] + mx - x - vw), y + Math.min(0, b[1] - my - y) + Math.max(0, b[3] + my - y - vh)];
  }
  function damp(cur, to, vel, time, dt) { var k = 2 / time, q = k * dt, e = 1 / (1 + q + 0.48 * q * q + 0.235 * q * q * q), c = cur - to, t = (vel + k * c) * dt; return [to + (c + t) * e, (vel - k * t) * e]; }      // a soft start and a soft stop
  function glide(to, time, dt) {
    var tx = rollX ? clamp(to[0], 0, w - vw) : x, ty = rollY ? clamp(to[1], 0, h - vh) : y, a = damp(x, tx, velX, time, dt), b = damp(y, ty, velY, time, dt);
    x = a[0]; velX = a[1]; y = b[0]; velY = b[1]; place(); return Math.abs(tx - x) + Math.abs(ty - y) < 0.6;
  }
  V.home = function (jump) {                        // to the ball: at once, or gliding
    away = wait = 0; aim = null; goal = jump ? null : { ball: true }; atHome = true; if (!jump || !lv || !cw) return;
    var q = lv.stars[lv.order ? lv.order[0] : 0], a = last ? ahead(last.ball, last.star) : ahead([lv.start.x, lv.start.y], q && [q.x, q.y]); velX = velY = 0; x = a[0]; y = a[1]; place();
  };
  V.show = function (b) { if (!V.big || V.sees(b)) return; goal = { box: b }; aim = null; away = wait = 0; atHome = false; };      // something happens there that the player should see
  V.back = function () { away = wait = 0; goal = null; };                                                                 // looked around enough (start, F3, F4)
  /* once per frame. c: { ball, star (the next one) | null, left: the stars still to be taken, pen: box of the stroke that the solver draws | null, run: does the world run } */
  V.update = function (dt, c) {
    last = { ball: c.ball, star: c.star, left: c.left }; if (!V.big) return;
    tendMap(dt);
    if (o.busy()) { velX = velY = 0; if (away) away = Math.max(away, AWAY * 0.7); else wait = AFTER; aim = goal = null; return; }
    Object.keys(keys).forEach(function (k) { V.look(ARROWS[k][0] * 950 * dt, ARROWS[k][1] * 950 * dt); });
    if (held) { away = AWAY; return; }
    if (away > 0) { if (c.run || c.pen) away -= dt; if (away > 0) return; away = 0; }
    if (wait > 0) { wait -= dt; if (wait > 0) return; }
    if (c.pen) {
      var p = c.pen, u = [Math.min(p[0], c.ball[0] - 20), Math.min(p[1], c.ball[1] - 20), Math.max(p[2], c.ball[0] + 20), Math.max(p[3], c.ball[1] + 20)];      // the ball too, when both fit
      atHome = false; aim = null; glide(reveal(u[2] - u[0] < vw - 60 && u[3] - u[1] < vh - 60 ? u : p, 60), 0.22, dt); return;
    }
    if (c.run) {
      var a = ahead(c.ball, c.star), far = !V.sees([c.ball[0], c.ball[1], c.ball[0], c.ball[1]], Math.min(vw, vh) * 0.14); atHome = false; goal = null;
      if (!aim) aim = a; else { var dx = a[0] - aim[0], dy = a[1] - aim[1], d = Math.hypot(dx, dy); if (d > 45) aim = [a[0] - dx * 45 / d, a[1] - dy * 45 / d]; }      // a ball that only swings a little does not shake the picture
      glide(far ? a : aim, far ? 0.16 : 0.5, dt); return;
    }
    if (goal && glide(goal.ball ? ahead(c.ball, c.star) : reveal(goal.box, 90), 0.28, dt)) goal = null;
  };

  /* ---- the player looks around ---- */
  function looked() { velX = velY = 0; aim = goal = null; atHome = false; away = AWAY; place(); }
  function lookAt(wx, wy) { if (o.busy()) return; x = wx - vw / 2; y = wy - vh / 2; looked(); }
  V.look = function (dx, dy) { if (!V.big || o.busy()) return; x += dx / V.s; y += dy / V.s; looked(); };      // CSS pixels
  V.wheel = function (e) {                          // true: used. A map that only goes sideways scrolls sideways with the plain wheel, too
    if (!V.big || e.ctrlKey || e.metaKey) return false;
    var k = e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? ch * 0.8 : 1, dx = e.deltaX * k, dy = e.deltaY * k;
    if (e.shiftKey && !dx || !rollY && Math.abs(dy) > Math.abs(dx)) { dx = dy; dy = 0; } else if (!rollX && e.shiftKey) { dy = dx; dx = 0; }
    V.look(dx, dy); return true;
  };
  V.key = function (k, down) {                      // held: update() scrolls on; a short tap is one small step
    if (!V.big || !ARROWS[k]) return false;
    if (!down) delete keys[k]; else if (!keys[k]) { keys[k] = 1; V.look(ARROWS[k][0] * 45, ARROWS[k][1] * 45); }
    return true;
  };
  V.release = function () { keys = {}; };
  // grab: the overview map (pressed at px, py) or the paper itself (middle button); drag and drop while it is held
  V.onMap = function (px, py) { return !!map && px >= map.x - 3 && py >= map.y - 3 && px <= map.x + map.w + 3 && py <= map.y + map.h + 3; };
  V.grab = function (px, py, paper) { if (!V.big || o.busy() || !(paper || V.onMap(px, py))) return false; held = paper ? { x: px, y: py } : { map: true }; V.drag(px, py); return true; };
  V.drag = function (px, py) { if (!held) return false; if (held.map) lookAt((px - map.x) / map.k, (py - map.y) / map.k); else { V.look(held.x - px, held.y - py); held.x = px; held.y = py; } return true; };
  V.drop = function () { var was = held; held = false; return !!was; };
  Object.defineProperty(V, 'follow', { get: function () { return !V.big || !(away > 0 || held); } });

  /* ---- the way to something outside the picture: { x, y (CSS px, m inside the edge), a (direction) } or null ---- */
  V.edge = function (p, m) {
    var q = V.toScreen(p[0], p[1]); if (!V.big || (q[0] > 8 && q[1] > 8 && q[0] < cw - 8 && q[1] < ch - 8)) return null;
    var dx = q[0] - cw / 2, dy = q[1] - ch / 2, k = Math.min((cw / 2 - m) / Math.max(1e-6, Math.abs(dx)), (ch / 2 - m) / Math.max(1e-6, Math.abs(dy))), ex = cw / 2 + dx * k, ey = ch / 2 + dy * k;
    if (map && ex > map.x - m && ex < map.x + map.w + m && ey > map.y - m && ey < map.y + map.h + m) {      // beside the overview map, not on it
      if (Math.abs(Math.abs(ey - ch / 2) - ch / 2 + m) < 2) ex = map.x > cw / 2 ? map.x - m : map.x + map.w + m; else ey = map.y > ch / 2 ? map.y - m : map.y + map.h + m;
    }
    return { x: ex, y: ey, a: Math.atan2(q[1] - ey, q[0] - ex) };
  };

  /* ---- the still background: painted once, on a big map in tiles of half a screen, then only moved.
     paint(c, ox, oy, w, h, tile) draws w x h device pixels, the world's origin at ox, oy ---- */
  var tiles = {}, spare = [], TW = 1, TH = 1, rest = null, tick = 0;
  function canvasOf(a, b) { var c = spare.pop() || document.createElement('canvas'); if (c.width !== a) c.width = a; if (c.height !== b) c.height = b; return c; }
  V.dirty = function () { Object.keys(tiles).forEach(function (k) { spare.push(tiles[k]); }); tiles = {}; rest = null; };
  function tile(i, j, paint) { var k = i + ',' + j, c = tiles[k]; if (!c) { c = tiles[k] = canvasOf(TW, TH); paint(c.getContext('2d'), -i * TW, -j * TH, TW, TH, [i, j]); } return c; }
  V.background = function (ctx, paint) {
    var pw = Math.max(1, Math.round(cw * dpr)), ph = Math.max(1, Math.round(ch * dpr)), k = V.s * dpr, i, j;
    if (w === W && h === H) {
      var one = tiles.one; if (!one || one.width !== pw || one.height !== ph) { V.dirty(); spare = spare.slice(0, 1); one = tiles.one = canvasOf(pw, ph); paint(one.getContext('2d'), V.ox * dpr, V.oy * dpr, pw, ph, null); }
      ctx.drawImage(one, 0, 0); return;
    }
    var tw = Math.ceil(pw / 2), th = Math.ceil(ph / 2); if (tiles.one || tw !== TW || th !== TH) { V.dirty(); spare = []; TW = tw; TH = th; }
    var ox = Math.round(V.ox * dpr), oy = Math.round(V.oy * dpr), i0 = Math.floor(-ox / TW), j0 = Math.floor(-oy / TH), done = true;
    for (j = j0; j * TH + oy < ph; j++) for (i = i0; i * TW + ox < pw; i++) { if (!tiles[i + ',' + j]) done = false; ctx.drawImage(tile(i, j, paint), i * TW + ox, j * TH + oy); }
    if (!rest) { rest = []; for (j = rollY ? 0 : j0; j * TH < (rollY ? h * k : ph - oy); j++) for (i = rollX ? 0 : i0; i * TW < (rollX ? w * k : pw - ox); i++) rest.push([i, j]); }
    if (done && rest.length && ++tick % 3 === 0) { while (rest.length && tiles[rest[0].join(',')]) rest.shift(); if (rest.length) tile(rest[0][0], rest[0][1], paint); }      // the others bit by bit, before they are needed
  };

  /* ---- overview map ---- */
  function layMap() {                               // its size; the corner comes later, when it is known what the view shows
    var was = map && map.at; map = null; if (!V.big) return;
    var k = Math.min(Math.min(210, cw * 0.3) / w, Math.min(170, ch * 0.32) / h);
    map = { x: 0, y: 0, at: was, w: w * k, h: h * k, k: k, cv: null, alpha: 0.92, fade: 1, to: null, bad: 0, vx: 0, vy: 0 };
  }
  function now() { return last || { ball: [lv.start.x, lv.start.y], left: lv.stars, star: null }; }      // before the first picture of a level: as it begins
  function covers(c) {                              // how much of what counts lies below it in this corner: the ball and the stars still to be taken, 25 px of room around them
    var l = now(), n = 0;
    function on(wx, wy, much) { var q = V.toScreen(wx, wy); if (q[0] > c.x - 25 && q[1] > c.y - 25 && q[0] < c.x + map.w + 25 && q[1] < c.y + map.h + 25) n += much; }
    on(l.ball[0], l.ball[1], 1.2); l.left.forEach(function (q) { on(q.x, q.y, l.star && q.x === l.star[0] && q.y === l.star[1] ? 1.1 : 1); });
    return n;
  }
  function at(e) { var m = 9; return { at: e, x: e[0] ? cw - map.w - m : m, y: e[1] ? ch - map.h - m : m, n: 0, less: 0 }; }
  function corner() {                               // the corner where it covers the least of that, and then the least of the level
    var best = null;
    [[1, 0], [0, 0], [1, 1], [0, 1]].forEach(function (e) {
      var c = at(e), a = V.toWorld(c.x, c.y), b = V.toWorld(c.x + map.w, c.y + map.h);
      function hit(x0, y0, x1, y1) { if (x0 < b[0] + 15 && x1 > a[0] - 15 && y0 < b[1] + 15 && y1 > a[1] - 15) c.less++; }
      c.n = covers(c);
      lv.boxes.concat(lv.springs || [], lv.gates || [], lv.movers || [], lv.dyn || []).forEach(function (q) { hit(q.cx - q.hw, q.cy - q.hh, q.cx + q.hw, q.cy + q.hh); });
      lv.chains.forEach(function (q) { for (var i = 1; i < q.pts.length; i++) hit(q.pts[i - 1][0], Math.min(q.pts[i - 1][1], q.pts[i][1]), q.pts[i][0], Math.max(q.pts[i - 1][1], q.pts[i][1])); });
      if (!best || c.n < best.n - 0.01 || (c.n < best.n + 0.01 && c.less < best.less)) best = c;
    });
    return best;
  }
  function used() { return o.busy() || !!held || !!pointer && V.onMap(pointer[0], pointer[1]); }
  function setMap(keep) { if (!map) return; var busy = used(), c = keep && map.at && at(map.at); if (!c || covers(c) && !busy) c = corner(); map.at = c.at; map.x = c.x; map.y = c.y; map.to = null; map.fade = 1; map.bad = 0; map.alpha = seeThrough(); }      // at once: a new level; another size of the picture (the line below it is enough for that): the same corner, when nothing is below it
  function toPen(c) { return pointer ? Math.hypot(Math.max(c.x - pointer[0], 0, pointer[0] - c.x - map.w), Math.max(c.y - pointer[1], 0, pointer[1] - c.y - map.h)) : 1e9; }      // from the pen or the mouse to the map in this corner
  function seeThrough() {                           // how solid it is
    var d = toPen(map), b;
    if (held && held.map) return 0.92; if (o.busy()) return d < 40 ? 0.12 : 0.35;                 // out of the way of the pen
    if (d <= 3) return 0.92; if (d < 40) return 0.35;                                             // on it: a control; beside it: one sees what is below
    b = now().ball; b = V.toScreen(b[0], b[1]); return b[0] > map.x - 25 && b[1] > map.y - 25 && b[0] < map.x + map.w + 25 && b[1] < map.y + map.h + 25 ? 0.35 : 0.92;
  }
  function tendMap(dt) {                            // once per frame: another corner when it has covered something that counts for half a second, the view rests and nobody is using it
    var a = seeThrough(), speed = Math.hypot(x - map.vx, y - map.vy) * V.s / Math.max(dt, 0.001), calm = !used(), c; map.vx = x; map.vy = y;
    map.alpha += (a - map.alpha) * Math.min(1, dt / 0.06);
    if (map.to) {
      if (!calm) map.to = null; else { map.fade -= dt / 0.1; if (map.fade <= 0) { map.fade = 0; map.at = map.to.at; map.x = map.to.x; map.y = map.to.y; map.to = null; map.bad = 0; } return; }
    }
    map.fade = Math.min(1, map.fade + dt / 0.1);
    if (!covers(map)) { map.bad = 0; return; }
    map.bad += dt; if (map.bad < 0.5 || speed > 40 || !calm || map.fade < 1) return;
    c = corner(); if (c.n < covers(map) - 0.5 && toPen(c) > 40) map.to = c; else map.bad = 0.25;      // nothing better, or the mouse is just there: look again in a moment
  }
  V.pointer = function (p) { pointer = p; };        // where the mouse is, or the finger that draws (CSS px of the picture); null: nowhere
  function drawStill(c, k) {                        // the level in small, without the wobble of the pen
    c.fillStyle = '#fffaf0'; c.fillRect(0, 0, w * k, h * k); c.save(); c.scale(k, k);
    (lv.jets || []).forEach(function (j) { c.fillStyle = 'rgba(142,202,230,0.45)'; c.fillRect(j.x0, j.y0, j.x1 - j.x0, j.y1 - j.y0); });
    (lv.boosts || []).forEach(function (j) { c.fillStyle = 'rgba(255,209,102,0.6)'; c.fillRect(j.x0, j.y0, j.x1 - j.x0, j.y1 - j.y0); });
    lv.chains.forEach(function (q) {
      var p = q.pts, y1 = q.bottom != null ? q.bottom : h + 50; if (p.length < 2) return;
      c.beginPath(); p.forEach(function (e, i) { if (i) c.lineTo(e[0], e[1]); else c.moveTo(e[0], e[1]); }); c.lineTo(p[p.length - 1][0], y1); c.lineTo(p[0][0], y1); c.closePath();
      c.fillStyle = q.mat === 'ice' ? '#c4e6f7' : '#a9d8bb'; c.fill(); c.lineWidth = 1.2 / k; c.strokeStyle = o.ink; c.lineJoin = 'round'; c.stroke();
    });
    function bar(q, col) { var a = Math.max(q.hw, 0.9 / k), b = Math.max(q.hh, 0.9 / k); c.save(); c.translate(q.cx, q.cy); c.rotate(q.a || 0); c.fillStyle = col; c.fillRect(-a, -b, a * 2, b * 2); c.restore(); }
    lv.boxes.forEach(function (q) { bar(q, q.kind === 'bounce' ? '#ef476f' : q.kind === 'slab' ? '#7d8fa8' : q.kind === 'ceil' ? '#8e7cc3' : '#b98a5e'); });
    (lv.springs || []).forEach(function (q) { bar(q, '#e07a00'); }); (lv.gates || []).forEach(function (q) { bar(q, '#6a4fa3'); });
    (lv.portals || []).forEach(function (q) { [q.a, q.b].forEach(function (e) { bar({ cx: e.x, cy: e.y, hw: 10, hh: 24 }, o.portCol(q.ci)); }); });
    c.fillStyle = '#e63946'; lv.spikes.forEach(function (q) { var a = Math.max(q.y - q.top, 2 / k); c.fillRect(q.x0, q.y - a, q.x1 - q.x0, a); });
    c.restore();
  }
  V.drawMap = function (ctx, stars, next, ball) {   // stars: [{ x, y, n, got }], next: number of the next one; draws in CSS pixels
    if (!map) return;
    if (!map.cv) { map.cv = document.createElement('canvas'); map.cv.width = Math.max(1, Math.round(map.w * dpr)); map.cv.height = Math.max(1, Math.round(map.h * dpr)); var c0 = map.cv.getContext('2d'); c0.scale(dpr, dpr); drawStill(c0, map.k); }
    var k = map.k, r = clamp(k * 75, 4.2, 6.5), v = V.rect();
    ctx.save(); ctx.translate(map.x, map.y); ctx.globalAlpha = map.alpha * map.fade; ctx.drawImage(map.cv, 0, 0, map.w, map.h);
    ctx.lineWidth = 2; ctx.strokeStyle = '#8c6a46'; ctx.strokeRect(-1, -1, map.w + 2, map.h + 2);
    ctx.beginPath(); ctx.rect(0, 0, map.w, map.h); ctx.clip();
    var x0 = Math.max(1, v[0] * k), y0 = Math.max(1, v[1] * k), x1 = Math.min(map.w - 1, v[2] * k), y1 = Math.min(map.h - 1, v[3] * k);
    ctx.fillStyle = 'rgba(255,209,102,0.22)'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.lineWidth = 1.8; ctx.strokeStyle = '#e2573a'; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold ' + Math.round(r * 1.55) + 'px Arial,sans-serif';
    stars.slice().sort(function (p, q) { return q.n - p.n; }).forEach(function (q) {                    // the next one on top
      if (q.got) return; ctx.beginPath(); ctx.arc(q.x * k, q.y * k, r, 0, 6.3); ctx.fillStyle = stars.length > 1 ? o.colors[(q.n - 1) % o.colors.length] : '#ffd166'; ctx.fill(); ctx.lineWidth = q.n === next ? 2 : 0.8; ctx.strokeStyle = o.ink; ctx.stroke();
      if (stars.length > 1) { ctx.fillStyle = '#fff'; ctx.fillText(String(q.n), q.x * k, q.y * k + 0.5); }
    });
    ctx.beginPath(); ctx.arc(ball[0] * k, ball[1] * k, Math.max(3.4, r * 0.7), 0, 6.3); ctx.fillStyle = '#8ecae6'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = o.ink; ctx.stroke();
    ctx.restore();
  };
  V.mapRect = function () { return map && { left: map.x, top: map.y, width: map.w, height: map.h }; };
  return V;
};
})();
