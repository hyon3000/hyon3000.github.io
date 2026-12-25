/* Doodle - free space: a coarse grid of the distance to everything solid or dangerous in a level, and shortest ways for the ball through it.
   Used by the solver (which way to take the ball) and by the level generator (is there a way at all). No physics here.
   Only + - * / and square roots decide (sines are rounded first): these are exact, so every browser gets the same grid and the same maps. */
(function () {
'use strict';
var DP = window.DP, R = DP.BALL_R;
var C = 10, FAR = 90;                                 // cell size; distances are exact up to FAR px. The first cell's centre is at (0, 10)

/* smallest key first; equal keys: the order depends on nothing but the order of the calls */
function Heap() { this.items = []; this.keys = []; }
Heap.prototype.push = function (n, v) { var h = this.items, k = this.keys, a = h.length; h.push(n); k.push(v); while (a) { var b = (a - 1) >> 1; if (k[b] <= v) break; h[a] = h[b]; k[a] = k[b]; a = b; } h[a] = n; k[a] = v; };
Heap.prototype.pop = function () {
  var h = this.items, k = this.keys, n = h[0], l = h.pop(), v = k.pop(), a = 0, m = h.length;
  if (m) { for (;;) { var b = 2 * a + 1; if (b >= m) break; if (b + 1 < m && k[b + 1] < k[b]) b++; if (k[b] >= v) break; h[a] = h[b]; k[a] = k[b]; a = b; } h[a] = l; k[a] = v; }
  return n;
};

/* free(lv, opt): opt.sim   a running world: its open doors, collected stars and drawings count instead of the level's start state
                  opt.next  rank (0-based) of the star that is wanted; every later star is kept clear of (default: sim.next or 0)
                  opt.drawn list of drawings (sim.strokes) that are obstacles too
                  opt.soft  names of things that only cost extra instead of blocking: 'movers', 'rotors', 'props', 'drawn'
                  opt.care  px more to stay away from what ends the game: spikes, blades, patrolling blocks and later stars (default 0)
                  opt.box   [x0, y0, x1, y1]: only this part of the map is worked out, everything outside counts as blocked (a big map costs no more than a small one then)
   -> { at, segFree, field, forStar(next): the same space for another star, much cheaper than a new one;
        nx, ny, C, x0, y0: cells in a row / rows, cell size, centre of the first cell, d: the distances themselves, row by row } */
function free(lv, opt) {
  opt = opt || {};
  var sim = opt.sim || null, first = opt.next != null ? opt.next : sim ? sim.next : 0, soft = opt.soft || ['props'], care = opt.care || 0, bx = opt.box, i, j, k;
  var W = lv.w || DP.W, H = lv.h || DP.H, i0 = 0, j0 = 0, i9 = Math.floor(W / C), j9 = Math.floor(H / C) - 2;       // first and last column and row
  if (bx) { i9 = Math.min(i9, Math.max(i0 + 8, Math.ceil(bx[2] / C))); j9 = Math.min(j9, Math.max(j0 + 8, Math.ceil((bx[3] - 10) / C))); i0 = Math.min(i9 - 8, Math.max(0, Math.floor(bx[0] / C))); j0 = Math.min(j9 - 8, Math.max(0, Math.floor((bx[1] - 10) / C))); }
  var X0 = i0 * C, Y0 = 10 + j0 * C, NX = i9 - i0 + 1, NY = j9 - j0 + 1, cutL = i0 > 0, cutT = j0 > 0, cutR = i9 < Math.floor(W / C), cutB = j9 < Math.floor(H / C) - 2, cut = cutL || cutT || cutR || cutB;
  var base = new Float32Array(NX * NY).fill(FAR), extra = new Float32Array(NX * NY), d = base;
  function soften(q, v) { if (v < R + 13 && extra[q] < 6) extra[q] = 6; }
  // each of these lowers the distance in every cell within FAR of a thing
  function box(cx, cy, hw, hh, a, isSoft) {
    var c = a ? Math.round(Math.cos(a) * 1e9) / 1e9 : 1, s = a ? Math.round(Math.sin(a) * 1e9) / 1e9 : 0, ex = a ? Math.sqrt(hw * hw + hh * hh) : hw, ey = a ? ex : hh;
    var a0 = Math.max(0, Math.floor((cx - ex - FAR - X0) / C)), a1 = Math.min(NX - 1, Math.ceil((cx + ex + FAR - X0) / C)), b0 = Math.max(0, Math.floor((cy - ey - FAR - Y0) / C)), b1 = Math.min(NY - 1, Math.ceil((cy + ey + FAR - Y0) / C));
    for (var jj = b0; jj <= b1; jj++) for (var ii = a0, q = jj * NX + a0; ii <= a1; ii++, q++) {
      var dx = X0 + ii * C - cx, dy = Y0 + jj * C - cy; if (a) { var t = dx * c + dy * s; dy = dy * c - dx * s; dx = t; }
      var u = Math.abs(dx) - hw, v = Math.abs(dy) - hh; v = u <= 0 && v <= 0 ? Math.max(u, v) : u <= 0 ? v : v <= 0 ? u : Math.sqrt(u * u + v * v);
      if (isSoft) soften(q, v); else if (v < d[q]) d[q] = v;
    }
  }
  function disc(cx, cy, r, isSoft) {
    var a0 = Math.max(0, Math.floor((cx - r - FAR - X0) / C)), a1 = Math.min(NX - 1, Math.ceil((cx + r + FAR - X0) / C)), b0 = Math.max(0, Math.floor((cy - r - FAR - Y0) / C)), b1 = Math.min(NY - 1, Math.ceil((cy + r + FAR - Y0) / C));
    for (var jj = b0; jj <= b1; jj++) for (var ii = a0, q = jj * NX + a0; ii <= a1; ii++, q++) { var dx = X0 + ii * C - cx, dy = Y0 + jj * C - cy, v = Math.sqrt(dx * dx + dy * dy) - r; if (isSoft) soften(q, v); else if (v < d[q]) d[q] = v; }
  }
  function seg(ax, ay, bx, by, r, isSoft) {
    var a0 = Math.max(0, Math.floor((Math.min(ax, bx) - FAR - X0) / C)), a1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx) + FAR - X0) / C)), b0 = Math.max(0, Math.floor((Math.min(ay, by) - FAR - Y0) / C)), b1 = Math.min(NY - 1, Math.ceil((Math.max(ay, by) + FAR - Y0) / C));
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (var jj = b0; jj <= b1; jj++) for (var ii = a0, q = jj * NX + a0; ii <= a1; ii++, q++) {
      var x = X0 + ii * C - ax, y = Y0 + jj * C - ay, t = l2 < 1e-9 ? 0 : (x * dx + y * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; x -= t * dx; y -= t * dy;
      var v = Math.sqrt(x * x + y * y) - r; if (isSoft) soften(q, v); else if (v < d[q]) d[q] = v;
    }
  }
  // ground: every chain is a surface with solid fill below it, down to `bottom` when it has one, else for ever
  var top = new Float32Array(NX).fill(1e9);
  lv.chains.forEach(function (c) {
    var p = c.pts, low = c.bottom != null, t = low ? new Float32Array(NX).fill(1e9) : top, l = p[0], r = p[p.length - 1];
    for (k = 0; k + 1 < p.length; k++) {
      var a = p[k], b = p[k + 1]; seg(a[0], a[1], b[0], b[1], 0);
      var xa = Math.min(a[0], b[0]), xb = Math.max(a[0], b[0]); if (xb - xa < 1e-6) continue;
      for (i = Math.max(0, Math.ceil((xa - X0) / C)); i < NX && X0 + i * C <= xb; i++) t[i] = Math.min(t[i], a[1] + (b[1] - a[1]) * (X0 + i * C - a[0]) / (b[0] - a[0]));
    }
    if (!low) return;
    if (l[0] > r[0]) { a = l; l = r; r = a; }
    var xl = l[0] > 1 ? l[0] : -1e9, xr = r[0] < W - 1 ? r[0] : 1e9;               // its ends, when it does not reach the edge of the map
    seg(l[0], c.bottom, r[0], c.bottom, 0); if (xl > 0) seg(xl, l[1], xl, c.bottom, 0); if (xr < W) seg(xr, r[1], xr, c.bottom, 0);
    for (i = 0; i < NX; i++) if (t[i] < c.bottom) for (j = Math.max(0, Math.ceil((t[i] - Y0) / C)); j < NY && Y0 + j * C <= c.bottom; j++) {
      var y = Y0 + j * C; d[j * NX + i] = Math.min(d[j * NX + i], -Math.min(y - t[i], c.bottom - y, X0 + i * C - xl, xr - X0 - i * C));
    }
  });
  for (i = 0; i < NX; i++) for (j = Math.max(0, Math.ceil((top[i] - Y0) / C)); j < NY; j++) { var y = Y0 + j * C; if (y >= top[i]) d[j * NX + i] = Math.min(d[j * NX + i], top[i] - y); }
  lv.boxes.forEach(function (b) { box(b.cx, b.cy, b.hw, b.hh, b.a); });
  lv.spikes.forEach(function (s) { box((s.x0 + s.x1) / 2, (s.top + s.y) / 2, (s.x1 - s.x0) / 2 + 4 + care, (s.y - s.top) / 2 + 4 + care); });
  (lv.springs || []).forEach(function (s) { box(s.cx, s.cy - 3, s.hw, s.hh + 3); });
  (lv.gates || []).forEach(function (g, gi) { if (!(sim && sim.gates && sim.gates[gi].open)) box(g.cx, g.cy, g.hw, g.hh); });
  lv.rotors.forEach(function (r) { disc(r.cx, r.cy, r.r + 5 + (r.deadly ? care : 0), soft.indexOf('rotors') >= 0); });
  (lv.movers || []).forEach(function (m) { var c = m.deadly ? care : 0; box(m.cx, m.cy, m.hw + Math.abs(m.ax) + c, m.hh + Math.abs(m.ay) + c, 0, soft.indexOf('movers') >= 0); });
  lv.seesaws.forEach(function (s) { if (!sim) box(s.cx, s.cy, s.hw, s.hh); box(s.cx, s.cy, s.hw, s.hh + s.hw * 0.3, 0, true); });        // the beam where it is now; the room it swings through only costs extra
  if (sim) sim.props.forEach(function (p) { var q = p.body.getPosition(); box(q.x * DP.S, q.y * DP.S, p.hw, p.hh, p.body.getAngle(), p.kind !== 'seesaw' && soft.indexOf('props') >= 0); });
  else lv.dyn.forEach(function (p) { box(p.cx, p.cy, p.hw, p.hh, 0, soft.indexOf('props') >= 0); });
  if (!opt.throughPortals) lv.portals.forEach(function (p) { disc(p.a.x, p.a.y, 6); disc(p.b.x, p.b.y, 6); });
  if (opt.drawn) opt.drawn.forEach(function (s) {
    var P = s.loc.map(function (q) { return sim.worldOf(s, q[0], q[1]); }); if (s.kind === 'poly') P.push(P[0]);
    for (var q = 0; q + 1 < P.length; q++) seg(P[q][0], P[q][1], P[q + 1][0], P[q + 1][1], 3, soft.indexOf('drawn') >= 0);
  });
  return space(first);

  function space(next) {
  d = base.slice();
  for (var n = next + 1; n < lv.order.length; n++) { var st = lv.stars[lv.order[n]]; disc(st.x, st.y, DP.STAR_R + care); }
  var dd = d;
  function at(x, y) {                                 // distance (px) from a point to the nearest solid / dangerous thing, <= FAR; bilinear between the cells
    if (cut && ((cutL && x < X0) || (cutT && y < Y0) || (cutR && x > X0 + (NX - 1) * C) || (cutB && y > Y0 + (NY - 1) * C))) return -FAR;
    var fx = Math.max(0, Math.min(NX - 1.001, (x - X0) / C)), fy = Math.max(0, Math.min(NY - 1.001, (y - Y0) / C)), a = Math.floor(fx), b = Math.floor(fy), u = fx - a, v = fy - b, q = b * NX + a;
    return (dd[q] * (1 - u) + dd[q + 1] * u) * (1 - v) + (dd[q + NX] * (1 - u) + dd[q + NX + 1] * u) * v;
  }
  function segFree(a, b, clear) { var n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (var s = 0; s <= n; s++) if (at(a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n) < clear) return false; return true; }
  /* search from `to` outwards. -> { to(x, y): way length in px or Infinity, path(x, y): points from (x, y) to the goal or null }.
     opt2.clear: distance to keep (default ball + a drawn line + 2); near the two ends less is enough (the ball may lie on the ground there).
     It goes on only as far as somebody asks, so asking for a near point is cheap */
  function field(to, opt2) {
    opt2 = opt2 || {};
    var clear = opt2.clear || R + 8, comfy = opt2.comfy || clear + 22, near = opt2.near || 46, from = opt2.from || null;
    var g = new Float64Array(NX * NY).fill(Infinity), prev = new Int32Array(NX * NY).fill(-1), done = new Uint8Array(NX * NY), heap = new Heap(), pos = {}, ports = [];
    function ok(ii, jj, q) {
      if (dd[q] >= clear) return true; if (dd[q] < R - 6) return false;
      var x = X0 + ii * C, y = Y0 + jj * C, u = x - to[0], v = y - to[1]; if (Math.sqrt(u * u + v * v) < near) return true;
      if (!from) return false; u = x - from[0]; v = y - from[1]; return Math.sqrt(u * u + v * v) < near;
    }
    if (opt.throughPortals) lv.portals.forEach(function (p) { [[p.a, p.b], [p.b, p.a]].forEach(function (e) { if (inside(e[0].x, e[0].y) && inside(e[1].x, e[1].y)) ports.push({ q: cell(e[0].x, e[0].y), o: cell(e[1].x + e[1].nx * 30, e[1].y + e[1].ny * 30) }); }); });
    var g0 = cell(to[0], to[1]); if (inside(to[0], to[1])) { g[g0] = 0; heap.push(g0, 0); }
    function reach(goal) {                            // go on until the way from this cell is known for good, or nothing is left
      while (!done[goal] && heap.items.length) {
        var h = heap.keys[0], q = heap.pop(); if (h > g[q]) continue; done[q] = 1;
        var ci = q % NX, cj = (q / NX) | 0;
        for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
          if (!a && !b) continue; var ni = ci + a, nj = cj + b; if (ni < 2 || nj < 1 || ni >= NX - 2 || nj >= NY) continue;
          var nq = nj * NX + ni; if (!ok(ni, nj, nq)) continue;
          var w = C * (a && b ? 1.4142 : 1) * (1 + (dd[nq] < comfy ? (comfy - dd[nq]) / comfy * 1.5 : 0) + extra[nq]), v = h + w;
          if (v < g[nq] - 1e-3) { prev[nq] = q; g[nq] = v; heap.push(nq, v); }
        }
        for (a = 0; a < ports.length; a++) { var p = ports[a]; if (p.o === q && h + 40 < g[p.q]) { prev[p.q] = q; pos[p.q] = 1; g[p.q] = h + 40; heap.push(p.q, h + 40); } }
      }
      return g[goal];
    }
    return {
      to: function (x, y) { return inside(x, y) ? reach(cell(x, y)) : Infinity; },
      path: function (x, y) {
        var c = cell(x, y), guard = 0, raw = [[x, y]], jumps = []; if (!inside(x, y)) return null;
        if (!isFinite(reach(c))) { var bd = 1e9, bc = -1; for (var a = -3; a <= 3; a++) for (var b = -3; b <= 3; b++) { var ii = c % NX + a, jj = ((c / NX) | 0) + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue; var qq = jj * NX + ii, dq = Math.hypot(a, b); if (isFinite(g[qq]) && dq < bd && segFree([x, y], [X0 + ii * C, Y0 + jj * C], 4)) { bd = dq; bc = qq; } } if (bc < 0) return null; c = bc; }
        while (c !== g0 && guard++ < 9999) { var pr = prev[c]; if (pr < 0) return null; if (pos[c] && Math.hypot(pr % NX - c % NX, ((pr / NX) | 0) - ((c / NX) | 0)) > 1.5) jumps.push(raw.length); c = pr; raw.push([X0 + (c % NX) * C, Y0 + ((c / NX) | 0) * C]); }
        raw[raw.length - 1] = [to[0], to[1]];
        if (jumps.length) { raw.jumps = jumps; return raw; }
        var out = [raw[0]], s = 0, N = raw.length, D = new Float64Array(N), lows = new Float64Array(N), lowsEnd = new Float64Array(N), ends = new Uint8Array(N), m;       // pull the staircase tight: straight pieces that keep (almost) the same distance as the cells they replace
        for (m = 0; m < N; m++) { D[m] = at(raw[m][0], raw[m][1]); ends[m] = atEnd(raw[m]) ? 1 : 0; }
        function atEnd(p) { return Math.hypot(p[0] - x, p[1] - y) < near || Math.hypot(p[0] - to[0], p[1] - to[1]) < near; }       // only there the way may come close to something (see ok)
        function start(s) {                           // lows[e]: the least distance of the cells s..e (lowsEnd: with those near the two ends)
          for (var lo = comfy, loEnd = comfy, m = s; m < N; m++) { if (ends[m]) loEnd = Math.min(loEnd, D[m]); else lo = Math.min(lo, D[m]); lows[m] = lo; lowsEnd[m] = Math.min(loEnd, lo); }
        }
        function straight(s, e) {
          var lo = lows[e] - 2, loEnd = lowsEnd[e] - 2, a = raw[s], b = raw[e], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)), m, x, y, v;
          for (m = 0; m <= n; m++) { x = a[0] + (b[0] - a[0]) * m / n; y = a[1] + (b[1] - a[1]) * m / n; v = at(x, y); if (v < lo && (v < loEnd || !atEnd([x, y]))) return false; }
          return true;
        }
        while (s < N - 1) { start(s); var e = N - 1; while (e > s + 1 && !straight(s, e)) e--; out.push(raw[e]); s = e; }
        return out;
      }
    };
  }
  return { at: at, segFree: segFree, field: field, forStar: space, nx: NX, ny: NY, C: C, x0: X0, y0: Y0, d: dd };
  }
  function inside(x, y) { return !cut || !((cutL && x < X0) || (cutT && y < Y0) || (cutR && x > X0 + (NX - 1) * C) || (cutB && y > Y0 + (NY - 1) * C)); }
  function cell(x, y) { return Math.max(0, Math.min(NY - 1, Math.round((y - Y0) / C))) * NX + Math.max(0, Math.min(NX - 1, Math.round((x - X0) / C))); }
}
DP.free = free; DP.Heap = Heap;
})();
