/* Doodle / 두들 - core: physics simulation wrapper (planck.js = Box2D port), stroke geometry.
   Used by the page (game.js) and by the auto-solver planner (planner.js) that simulates copies of the world. */
(function () {
'use strict';
var W = 1200, H = 800, S = 30;           // world size (px), px per metre
var BALL_R = 14, STAR_R = 16, MAXBODIES = 60, STROKE_MAX = Infinity;
var planck = window.planck;
var Vec2 = planck.Vec2;
function V(x, y) { return Vec2(x / S, y / S); }

/* ---------- random / hash ---------- */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash2(a, b) { var h = 2166136261 ^ (a | 0); h = Math.imul(h ^ (b | 0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 16; return h >>> 0; }
function r12(x) { return Math.round(x / 12) * 12; }

/* ================= geometry helpers ================= */
function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  var keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  var stack = [[0, pts.length - 1]];
  while (stack.length) {
    var ab = stack.pop(), a = ab[0], b = ab[1], md = 0, mi = -1;
    var ax = pts[a][0], ay = pts[a][1], dx = pts[b][0] - ax, dy = pts[b][1] - ay, l2 = dx * dx + dy * dy;
    for (var i = a + 1; i < b; i++) {
      var d;
      if (l2 < 1e-9) d = Math.hypot(pts[i][0] - ax, pts[i][1] - ay);
      else { var t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / l2)); d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - ay - t * dy); }
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps && mi > 0) { keep[mi] = true; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter(function (_, i) { return keep[i]; });
}
function area2(p) { var s = 0; for (var i = 0; i < p.length; i++) { var a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; }
function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
function segInt(a, b, c, d) {
  var d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
function isSimple(p) {
  var n = p.length;
  for (var i = 0; i < n; i++) for (var j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segInt(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return false; }
  return true;
}
function hull(pts) {
  var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }), lo = [], up = [], i;
  for (i = 0; i < p.length; i++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p[i]) <= 0) lo.pop(); lo.push(p[i]); }
  for (i = p.length - 1; i >= 0; i--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop(); up.push(p[i]); }
  lo.pop(); up.pop(); return lo.concat(up);
}
function earClip(pts) {            // pts: simple polygon -> triangles (index triples), orientation normalised
  var idx = pts.map(function (_, i) { return i; });
  if (area2(pts) < 0) idx.reverse();
  var tris = [], guard = 0;
  var inTri = function (p, a, b, c) { return cross(a, b, p) > 1e-9 && cross(b, c, p) > 1e-9 && cross(c, a, p) > 1e-9; };
  while (idx.length > 3 && guard++ < 5000) {
    var n = idx.length, found = -1, best = -1, bi = 0;
    for (var i = 0; i < n; i++) {
      var a = pts[idx[(i + n - 1) % n]], b = pts[idx[i]], c = pts[idx[(i + 1) % n]];
      var cr = cross(a, b, c);
      if (cr > best) { best = cr; bi = i; }
      if (cr <= 1e-9) continue;
      var ok = true;
      for (var j = 0; j < n; j++) { if (j === i || j === (i + n - 1) % n || j === (i + 1) % n) continue; if (inTri(pts[idx[j]], a, b, c)) { ok = false; break; } }
      if (ok) { found = i; break; }
    }
    if (found < 0) found = bi;
    tris.push([idx[(found + n - 1) % n], idx[found], idx[(found + 1) % n]]);
    idx.splice(found, 1);
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}
function isConvex(poly, pts) {
  var n = poly.length;
  for (var i = 0; i < n; i++) if (cross(pts[poly[i]], pts[poly[(i + 1) % n]], pts[poly[(i + 2) % n]]) < -1e-6) return false;
  return true;
}
function mergeConvex(tris, pts, maxV) {          // Hertel-Mehlhorn style greedy merge
  var polys = tris.map(function (t) { return t.slice(); }), changed = true;
  while (changed) {
    changed = false;
    outer: for (var i = 0; i < polys.length; i++) for (var j = i + 1; j < polys.length; j++) {
      var A = polys[i], B = polys[j], na = A.length, nb = B.length;
      for (var a = 0; a < na; a++) {
        var u = A[a], v = A[(a + 1) % na];
        for (var b = 0; b < nb; b++) {
          if (B[b] === v && B[(b + 1) % nb] === u) {
            if (na + nb - 2 > maxV) continue;
            var m = [], k;
            for (k = 0; k < na; k++) m.push(A[(a + 1 + k) % na]);       // starts at v ... ends at u
            for (k = 2; k < nb; k++) m.push(B[(b + k) % nb]);           // after u in B up to before v
            // m: v, ..., u, then B vertices between u and v
            if (isConvex(m, pts)) { polys[i] = m; polys.splice(j, 1); changed = true; break outer; }
          }
        }
      }
    }
  }
  return polys;
}
function decompose(pts) {          // -> array of convex polygons (arrays of [x,y]), each <= 8 vertices
  var tris;
  if (isSimple(pts)) tris = earClip(pts);
  else { var h = hull(pts); if (h.length < 3) return []; pts = h; tris = []; for (var i = 1; i < h.length - 1; i++) tris.push([0, i, i + 1]); if (area2(h) < 0) tris = tris.map(function (t) { return [t[0], t[2], t[1]]; }); }
  tris = tris.filter(function (t) { return Math.abs(cross(pts[t[0]], pts[t[1]], pts[t[2]])) > 2; });
  return mergeConvex(tris, pts, 8).map(function (pl) { return pl.map(function (i) { return pts[i]; }); });
}
function pathLen(p) { var s = 0; for (var i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }
function distSeg(px, py, a, b) {
  var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
function inPoly(px, py, p) {
  var c = false;
  for (var i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > py) !== (p[j][1] > py) && px < (p[j][0] - p[i][0]) * (py - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}

/* ================= simulation wrapper ================= */
function makeGeom(raw) {
  // raw: [[x,y],...] world px. returns {kind, loc, polys, ox, oy} or null
  if (raw.length < 2) return null;
  var plen = pathLen(raw);
  if (plen < 22 || plen > 3500) return null;
  var first = raw[0], lastp = raw[raw.length - 1];
  var gap = Math.hypot(first[0] - lastp[0], first[1] - lastp[1]);
  var closed = gap < Math.max(26, 0.18 * plen) && raw.length >= 4;
  var pts = rdp(raw, closed ? 3.5 : 2.5), eps = 3.5;
  if (closed) { if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 6) pts.pop(); }
  while (pts.length > (closed ? 40 : 70) && eps < 40) { eps *= 1.5; pts = rdp(raw, eps); if (closed && pts.length > 1) pts.pop(); }
  var bb = [1e9, 1e9, -1e9, -1e9];
  pts.forEach(function (p) { bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[1]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[1]); });
  var ox = (bb[0] + bb[2]) / 2, oy = (bb[1] + bb[3]) / 2;
  var loc = pts.map(function (p) { return [p[0] - ox, p[1] - oy]; });
  var kind = 'line', polys = null;
  if (closed && loc.length >= 3 && Math.abs(area2(loc)) / 2 >= 300) {
    polys = decompose(loc);
    if (polys.length) kind = 'poly';
  }
  if (kind === 'line' && closed) loc.push(loc[0].slice());
  return { kind: kind, loc: loc, polys: kind === 'poly' ? polys : null, ox: ox, oy: oy };
}

function Sim(lv, snap) {
  var self = this;
  this.lv = lv; this.w = lv.w || W; this.h = lv.h || H;      // size of the map: one screen or more
  var world = this.world = new planck.World({ gravity: Vec2(0, 10) });
  var g = world.createBody({ type: 'static', position: Vec2(0, 0) }); this.groundBody = g;
  lv.chains.forEach(function (c) {
    if (c.pts.length < 2) return;
    g.createFixture({ shape: new planck.Chain(c.pts.map(function (p) { return V(p[0], p[1]); }), false), friction: c.mat === 'ice' ? 0.03 : 0.8, restitution: 0 });
    if (c.bottom != null) { var ca = c.pts[0], ce = c.pts[c.pts.length - 1]; g.createFixture({ shape: new planck.Chain([V(ce[0], ce[1]), V(ce[0], c.bottom), V(ca[0], c.bottom), V(ca[0], ca[1])], false), friction: 0.8, restitution: 0 }); }        // rock that ends below: its sides and its lower face
  });
  lv.boxes.forEach(function (b) {
    var bb = world.createBody({ type: 'static', position: V(b.cx, b.cy), angle: b.a });
    bb.createFixture({ shape: new planck.Box(b.hw / S, b.hh / S), friction: b.fric == null ? 0.8 : b.fric, restitution: b.rest || 0 });
  });
  var wl = world.createBody({ type: 'static', position: V(-20, this.h / 2) });
  wl.createFixture({ shape: new planck.Box(20 / S, 3000 / S), friction: 0.3 });
  var wr = world.createBody({ type: 'static', position: V(this.w + 20, this.h / 2) });
  wr.createFixture({ shape: new planck.Box(20 / S, 3000 / S), friction: 0.3 });
  this.props = [];
  lv.dyn.forEach(function (d) {
    var b = world.createBody({ type: 'dynamic', position: V(d.cx, d.cy) });
    b.createFixture({ shape: new planck.Box(d.hw / S, d.hh / S), density: d.density, friction: 0.25, restitution: 0 });
    self.props.push({ body: b, kind: d.kind, hw: d.hw, hh: d.hh });
  });
  lv.seesaws.forEach(function (s) {
    var hinge = world.createBody({ type: 'static', position: V(s.cx, s.cy) });
    var plank = world.createBody({ type: 'dynamic', position: V(s.cx, s.cy), angularDamping: 1.5 });
    plank.createFixture({ shape: new planck.Box(s.hw / S, s.hh / S), density: 0.7, friction: 0.7, restitution: 0 });
    world.createJoint(new planck.RevoluteJoint({ lowerAngle: -0.3, upperAngle: 0.3, enableLimit: true }, hinge, plank, V(s.cx, s.cy)));
    self.props.push({ body: plank, kind: 'seesaw', hw: s.hw, hh: s.hh });
  });
  this.rotors = lv.rotors.map(function (r) {
    var b = world.createBody({ type: 'kinematic', position: V(r.cx, r.cy) });
    b.createFixture({ shape: new planck.Box(r.r / S, 5 / S), friction: 0.6, restitution: 0.1 });
    b.setAngularVelocity(r.omega); b.__u = { x: 0, y: 0, a: S / r.r }; return { body: b, r: r };
  });
  this.movers = (lv.movers || []).map(function (m) {
    var b = world.createBody({ type: 'kinematic', position: V(m.cx, m.cy) });
    b.createFixture({ shape: new planck.Box(m.hw / S, m.hh / S), friction: 0.9, restitution: 0 }); var l = Math.hypot(m.ax, m.ay) || 1; b.__u = { x: m.ax / l, y: m.ay / l, a: 0 };
    var foot = m.cy + Math.abs(m.ay) + m.hh, on = m.ay && !m.deadly && (lv.floors || []).filter(function (f) { return m.cx > f.x0 && m.cx < f.x1 && Math.abs(f.gy(m.cx) - foot) < BALL_R; })[0];
    return { body: b, m: m, bed: on ? on.gy(m.cx) : Infinity, rock: on && on.bottom };        // bed: the ground it comes down to, rock: where that ends below
  });
  this.springs = (lv.springs || []).map(function (s) {
    var b = world.createBody({ type: 'static', position: V(s.cx, s.cy) });
    b.createFixture({ shape: new planck.Box(s.hw / S, s.hh / S), friction: 0.3, restitution: 0.2 });
    return { body: b, s: s, cd: 0 };
  });
  this.makeGates();
  this.killed = false;
  this.ball = world.createBody({ type: 'dynamic', position: V(lv.start.x, lv.start.y), bullet: true, angularDamping: 0.02 });
  this.ball.createFixture({ shape: new planck.Circle(BALL_R / S), density: 1.5, friction: 0.6, restitution: 0.05 });
  this.stars = lv.stars.map(function (s) { return { x: s.x, y: s.y, got: false, n: s.n || 1 }; }); this.next = 0; this.wrong = false;
  this.strokes = []; this.pins = []; this.nextId = 1; this.simT = 0; this.won = false; this.rope = null; this.ropes = []; this.ropeGid = 1; this.portCd = 0; this.pressT = -999; this.bx = lv.start.x; this.by = lv.start.y; this.onStroke = null; this.events = [];
  if (lv.rope) this.makeRope();
  if (snap) this.restore(snap);
}
/* ---- doors: solid until something heavy enough (the ball, a filled drawing) lies on the button that belongs to them, then open for good ---- */
var GATE_MASS = 0.9;                     // the ball weighs 1.03, a filled box of 30 x 30 px 1, a drawn line of 100 px 0.86
Sim.prototype.makeGates = function () {
  this.gates = (this.lv.gates || []).map(function (g) {
    var b = this.world.createBody({ type: 'static', position: V(g.cx, g.cy) }), k = this.world.createBody({ type: 'static', position: V(g.bx, g.by - 3) });
    b.createFixture({ shape: new planck.Box(g.hw / S, g.hh / S), friction: 0.5, restitution: 0 });
    k.createFixture({ shape: new planck.Box(g.bw / S, 3 / S), isSensor: true });           // the button only feels: whatever lies on it lies on the surface
    return { body: b, key: k, open: false };
  }, this);
};
Sim.prototype.openGate = function (o) { o.open = true; o.body.setActive(false); this.ball.setAwake(true); };
Sim.prototype.checkGates = function () {
  this.gates.forEach(function (o) {
    if (o.open) return;
    for (var ce = o.key.getContactList(); ce; ce = ce.next) if (ce.contact.isTouching() && ce.other.getMass() >= GATE_MASS) { this.openGate(o); this.events.push('door'); return; }
  }, this);
};
/* ---- what holds the ropes together ----
   The engine works joint by joint, again and again. Along a chain of light links with something heavy at its end that comes to an end far too slowly: the rope gets longer, its links get out of line and it falls to pieces.
   So the ropes are not left to it. In each of its rounds everything that is tied together is solved at once: the least change of speeds (and afterwards of places) with which every hinge is shut
   and no link goes on into what it lies on, however heavy the load. The engine does all the rest between the rounds, everything that touches the loads for example.
   Unknown are the change of every body (x, y, angle) and the force in every hinge and at every touching point; in the order of the rope they make a narrow band, which costs little.
   A platform or a rotor that a rope is tied to, or that pushes against one, takes part as well: as a very heavy body that knows nothing but its own way (__u: what one metre of it is in x, y and angle). So a rope that can give no more stops it, instead of being drawn out like rubber. */
var HK = new Float64Array(8192), HD = new Float64Array(512), HR = new Float64Array(512), HQ = new Float64Array(512), HP = new Float64Array(512), HF = new Int32Array(512), HS = new Int32Array(512);      // the matrix (row i begins with column HF[i] and stands at HK[HS[i] + column]), its diagonal, the right-hand side
var HB = [], HJ = [], HC = [], HN = 0, HM = 0, HL = 0, HX = null, HT = 0, HW = 0, HO = false, HY = false, HE = false, WM = null, ROPES = [], SLOP = 0.005, EJ = 1e-6, EC = 1e-3, ET = 1e-2, SLACK = 5e-4, BEND = 0.1, DRAG = 0.05, AIR = 1.5, TV = 1e-4, TM = 1e-5, GIVE = 0.005, PILE = 10;      // bodies (the links first), hinges, touching points; rows, size, links; the hinge that does the work for all; number of the solve, and of the last one before this step; is the matrix up to date? are the speeds done for this step? does anything else act on these bodies?
function factor(n) {                             // L D L'
  for (var i = 0; i < n; i++) {
    var fi = HF[i], si = HS[i], d = HK[si + i], j, k, s, t, sj;
    for (j = fi; j < i; j++) { s = HK[si + j]; sj = HS[j]; for (k = HF[j] > fi ? HF[j] : fi; k < j; k++) s -= HK[si + k] * HK[sj + k]; HK[si + j] = s; }
    for (k = fi; k < i; k++) { t = HK[si + k]; s = t / HD[k]; d -= t * s; HK[si + k] = s; }
    HD[i] = d;
  }
}
function solve(v, n) {
  var i, k, s, si;
  for (i = 0; i < n; i++) { s = v[i]; si = HS[i]; for (k = HF[i]; k < i; k++) s -= HK[si + k] * v[k]; v[i] = s; }
  for (i = 0; i < n; i++) v[i] /= HD[i];
  for (i = n - 1; i >= 0; i--) { s = v[i]; si = HS[i]; for (k = HF[i]; k < i; k++) v[k] -= HK[si + k] * s; }
}
function put(r, o, x) { if (o < r) HK[HS[r] + o] = x; else HK[HS[o] + r] = x; }
function jac(r, b, x, y, a) {                    // what one unit of speed of this body does in row r
  if (b.__h !== HT) return; var o = b.__o, u = b.__u; if (u) { put(r, o, x * u.x + y * u.y + a * u.a); return; } put(r, o, x); put(r, o + 1, y); put(r, o + 2, a);
}
function kick(b, x, y, a) {                      // a force on this body, into the solution
  if (b.__h !== HT) return; var o = b.__o, u = b.__u; if (u) HR[o] += x * u.x + y * u.y + a * u.a; else { HR[o] += x; HR[o + 1] += y; HR[o + 2] += a; }
}
function spin(b) { return b.__h === HT && !b.__u ? HR[b.__o + 2] : 0; }
function arms(q) {                               // from the centres of the two bodies to the hinge
  var a = q.a, b = q.b, p = q.j.m_localAnchorA, l = a.m_sweep.localCenter, x = p.x - l.x, y = p.y - l.y; q.ax = x * a.__c - y * a.__s; q.ay = x * a.__s + y * a.__c;
  p = q.j.m_localAnchorB; l = b.m_sweep.localCenter; x = p.x - l.x; y = p.y - l.y; q.bx = x * b.__c - y * b.__s; q.by = x * b.__s + y * b.__c;
}
function way(b) { var v = b.c_velocity, u = b.__u; return u.a ? v.w / u.a : v.v.x * u.x + v.v.y * u.y; }        // how fast a platform goes along its way
function turn(b) { var a = b.c_position.a; b.__c = Math.cos(a); b.__s = Math.sin(a); }
function holdBegin(step) {                       // the first rope hinge of an island gathers all ropes of that island and what is tied to them
  if (this.__h === HT) return;
  var l = [], i, b, x; ROPES.forEach(function (rec) { rec.links.forEach(function (b) { if (b && b.m_islandFlag && !(b.__h > HW)) l.push(b); }); });
  HX = this; gather(l, step.dt);
  for (i = 0, x = 1 - (HB.length > HL ? DRAG : AIR) * step.dt; i < HB.length; i++) if (HB[i].__d === HT && !HB[i].__u) { b = HB[i].c_velocity; b.v.x *= x; b.v.y *= x; b.w *= x; }
}
function push(q, x, y) {                         // a force at a touching point, on the speeds at once
  var a = q.a, b = q.b; if (a.m_invMass) { a.c_velocity.v.x -= x * a.m_invMass; a.c_velocity.v.y -= y * a.m_invMass; a.c_velocity.w -= a.m_invI * (q.ax * y - q.ay * x); } if (b.m_invMass) { b.c_velocity.v.x += x * b.m_invMass; b.c_velocity.v.y += y * b.m_invMass; b.c_velocity.w += b.m_invI * (q.bx * y - q.by * x); }
}
function rub(q, r, s, h) {                       // a rope calms down after a while. Not the level's own as long as the ball swings on it; cut off it does, but without slowing the ball
  if (!h || r.level && !r.cut || s.level && !s.cut) return; var l = r.level || s.level; if (!l) q.c = BEND * h; if (!l || q.a.__hl !== undefined) q.a.__d = HT; if (!l || q.b.__hl !== undefined) q.b.__d = HT;
}
function gather(links, h) {
  var ext = [], pairs = [], n = 0, nj = 0, nc = 0, i, k, q, s, x, e, m = 50, b, u;
  HT++; HO = false; HB.length = 0;
  function place(b) { b.__h = HT; b.__o = n; HB.push(b); n += b.__u ? 1 : 3; if (h) b.__on = true; if (b.__u) b.__w = way(b); if (!h) { b.c_position.c.x = b.m_sweep.c.x; b.c_position.c.y = b.m_sweep.c.y; b.c_position.a = b.m_sweep.a; } turn(b); }
  function later(o) { if (o.__q !== HT) { o.__q = HT; ext.push(o); } }
  function ties(b) {
    var link = b.__hl !== undefined, e, o, j, c, p, f;
    for (e = b.m_jointList; e; e = e.next) {
      j = e.joint; o = e.other; if (j.m_type !== 'revolute-joint' || j.__h === HT || !o.isActive()) continue;
      if ((o.__u || o.isDynamic()) && o.__h !== HT) { if (o.__hl !== undefined) continue; later(o); if (!link && !o.__u) continue; }       // of two links (or two loads) the later one names their hinge; what hangs on a rope comes after all links, so that the band stays narrow
      j.__h = HT; q = HJ[nj] || (HJ[nj] = {}); nj++; q.j = j; q.a = j.m_bodyA; q.b = j.m_bodyB; q.r = n; q.e = EJ * Math.max(q.a.m_invMass, q.b.m_invMass); n += 2; if (o.__h !== HT) turn(o); q.c = q.t = 0;
      if (q.a.__hl !== undefined || q.b.__hl !== undefined) { rub(q, q.a.__rec || q.b.__rec, q.b.__rec || q.a.__rec, h); j.m_impulse.setZero(); }
    }
    if (link && h) for (e = b.m_contactList; e; e = e.next) if (e.contact.m_islandFlag && (e.other.__hl === undefined || e.other.__h === HT && pairs.indexOf(e.contact) >= 0)) touch(e.contact, e.other);
  }
  function touch(c, o) {                         // a row for each point, and one for the friction of both
    var k, p, f, x; if (c.__h === HT) return; if ((o.__u || o.isDynamic()) && o.__h !== HT) later(o); c.__h = HT; WM = c.getWorldManifold(WM);
    for (k = 0; k < c.v_pointCount; k++) {
      q = HC[nc] || (HC[nc] = {}); nc++; p = c.v_points[k]; q.c = c; q.m = c.m_manifold.points[k]; q.a = c.m_fixtureA.m_body; q.b = c.m_fixtureB.m_body; q.r = n++; q.e = EC * Math.max(q.a.m_invMass, q.b.m_invMass);
      q.s = WM.separations[k]; q.u = p.velocityBias; q.p = p.normalImpulse; q.n = q.p > 0; q.ax = p.rA.x; q.ay = p.rA.y; q.bx = p.rB.x; q.by = p.rB.y; q.f = q.g = q.l = 0; q.w = null;
      if (k) { f.w = q; f.g += p.tangentImpulse; f.l += c.v_friction * q.p; } else { f = q; n++; q.g = p.tangentImpulse; q.l = c.v_friction * q.p; }
    }
    if (Math.abs(f.g) > f.l) { x = (f.g > 0 ? f.l : -f.l) - f.g; f.g += x; p = c.v_normal; push(f, x * p.y, -x * p.x); }
    p = c.v_points[0]; p.normalMass = p.tangentMass = p.normalImpulse = p.tangentImpulse = 0; c.v_pointCount = 1; c.p_pointCount = 0;       // the engine shall leave these points alone. Not 0 points: it would take them for a pair
  }
  /* Where one rope lies on another: only the eight places with the greatest pressure. Each of them couples two far ends of the matrix; many would fill it, and a heap of light rope is no trouble for the engine */
  function press(c) { for (var k = 0, s = 0; k < c.v_pointCount; k++) s += c.v_points[k].normalImpulse; return s; }
  if (h && ROPES.length > 1) for (i = 0; i < links.length; i++) for (q = links[i].m_contactList; q; q = q.next) if (q.other.__hl !== undefined && q.contact.m_islandFlag && q.contact.m_fixtureA.m_body === links[i]) pairs.push(q.contact);
  if (pairs.length > 8) { pairs.sort(function (a, b) { return press(b) - press(a); }); pairs.length = 8; }
  for (i = 0; i < links.length; i++) { place(links[i]); ties(links[i]); }
  /* A platform that takes part goes only as far as everything lets it that it carries, pushes or presses against a wall. So all that touches it belongs to it, and what touches that (a pile, up to a limit).
     Half of it left to the engine, for which a platform goes on whatever is in its way, the two would tug at a jammed box in turns */
  HL = HB.length; u = false;
  for (i = 0; i < ext.length; i++) {
    b = ext[i]; if (b.__h !== HT) { place(b); if (!b.__u) ties(b); else if (!u) { u = true; i = -1; continue; } }        // the first platform: once more from the beginning, now with their neighbours
    if (h) for (e = b.m_contactList; e; e = e.next) if (e.contact.m_islandFlag && (e.other.__u || u && ext.length < PILE && e.other.isDynamic() && e.other.__hl === undefined)) later(e.other);
  }
  if (u && h) for (i = 0; i < ext.length; i++) if (!ext[i].__u) for (e = ext[i].m_contactList; e; e = e.next) if (e.contact.m_islandFlag && (!e.other.isDynamic() || e.other.__h === HT)) touch(e.contact, e.other);
  HN = n; HJ.length = nj; HC.length = nc;
  if (HD.length < n) { HD = new Float64Array(n * 2); HR = new Float64Array(n * 2); HQ = new Float64Array(n * 2); HP = new Float64Array(n * 2); HF = new Int32Array(n * 2); HS = new Int32Array(n * 2); }
  for (i = 0; i < n; i++) HF[i] = i;
  function reach(r, m, b) { if (b.__h !== HT) return; var o = b.__o, s; if (o < r) { for (s = r; s < r + m; s++) if (o < HF[s]) HF[s] = o; } else for (s = o; s < o + (b.__u ? 1 : 3); s++) if (r < HF[s]) HF[s] = r; }
  for (i = 0; i < nj; i++) { q = HJ[i]; arms(q); reach(q.r, 2, q.a); reach(q.r, 2, q.b); if (q.c && q.a.__h === HT && q.b.__h === HT && !q.a.__u && !q.b.__u) { k = Math.min(q.a.__o, q.b.__o) + 2; s = Math.max(q.a.__o, q.b.__o) + 2; if (k < HF[s]) HF[s] = k; } }
  for (i = 0; i < nc; i++) { q = HC[i]; k = i + 1 < nc && HC[i + 1] === q.w || !q.w && !(i && HC[i - 1].w === q) ? 2 : 1; q.k = k === 2; reach(q.r, k, q.a); reach(q.r, k, q.b); }
  for (i = s = 0; i < n; i++) { HS[i] = s - HF[i]; s += i - HF[i] + 1; } HM = s; if (HK.length < s) HK = new Float64Array(s * 2);
  for (i = 0; i < HB.length; i++) { b = HB[i]; b.__i = b.m_I; b.__t = 0; m += 20 * b.m_mass; }
  for (i = HL; i < HB.length; i++) if (HB[i].__u) HB[i].__m = HB[i].__M = m;                  // strong enough for every load
  function bear(q, b, s) { if (!(u = b.__u)) return; var p = q.c.v_normal, x = s * (p.x * q.p + p.y * q.g) / b.__m, y = s * (p.y * q.p - p.x * q.g) / b.__m; x = x * u.x + y * u.y + (s < 0 ? q.ax * y - q.ay * x : q.bx * y - q.by * x) * u.a; b = b.c_velocity; b.v.x += x * u.x; b.v.y += x * u.y; b.w += x * u.a; }
  for (i = 0; i < nc; i++) { q = HC[i]; bear(q, q.a, -1); bear(q, q.b, 1); }      // the engine began with the forces of the step before; platforms it leaves out
  for (HY = HE = false, i = 0; i < HB.length && !HE; i++) {
    for (e = HB[i].m_contactList; e; e = e.next) if (e.contact.m_islandFlag && e.contact.__h !== HT) HE = true;
    for (e = HB[i].m_jointList; e; e = e.next) if (e.joint.m_islandFlag && e.joint.__h !== HT) HE = true;
  }
}
function matrix() {
  var i, q, r, o, b, k, nx, ny; HK.fill(0, 0, HM);
  for (i = 0; i < HB.length; i++) { b = HB[i]; o = b.__o; if (b.__u) HK[HS[o] + o] = -b.__m; else { HK[HS[o] + o] = HK[HS[o + 1] + o + 1] = -b.m_mass; HK[HS[o + 2] + o + 2] = -b.__i; } }
  for (i = 0; i < HJ.length; i++) {
    q = HJ[i]; r = q.r; HK[HS[r] + r] = HK[HS[r + 1] + r + 1] = q.e;
    jac(r, q.a, -1, 0, q.ay); jac(r + 1, q.a, 0, -1, -q.ax); jac(r, q.b, 1, 0, -q.by); jac(r + 1, q.b, 0, 1, q.bx);
    if (q.c) { k = q.a.__h === HT && !q.a.__u ? q.a.__o + 2 : -1; o = q.b.__h === HT && !q.b.__u ? q.b.__o + 2 : -1; if (k >= 0) HK[HS[k] + k] -= q.c; if (o >= 0) HK[HS[o] + o] -= q.c; if (k >= 0 && o >= 0) HK[HS[Math.max(k, o)] + Math.min(k, o)] += q.c; }
  }
  for (i = 0; i < HC.length; i++) {
    q = HC[i]; r = q.r; nx = q.c.v_normal.x; ny = q.c.v_normal.y; HK[HS[r] + r] = q.n ? q.e : 1; if (q.k) HK[HS[r + 1] + r + 1] = q.f === 1 ? q.e * ET : 1;
    if (q.n) { jac(r, q.a, -nx, -ny, q.ay * nx - q.ax * ny); jac(r, q.b, nx, ny, q.bx * ny - q.by * nx); }
    if (q.f === 1) { jac(r + 1, q.a, -ny, nx, q.ax * nx + q.ay * ny); jac(r + 1, q.b, ny, -nx, -q.bx * nx - q.by * ny); }
  }
  factor(HN); HO = true;
}
/* The forces at touching points have bounds: a point only pushes (q.p >= 0), and friction holds with q.l at the most (what the pressure of the step before allows; so friction can never grow out of itself).
   So: solve with all that may still change (q.n, q.f = 1), cut off what goes beyond its bounds, and again until nothing is wrong. No round puts energy in, so it may stop at any time */
function holdSpeeds(step) {
  if (this !== HX || HY) return;
  var i, q, r, o, b, p, v, w, u, x, y, nx, ny, max, f, n, more, tries;
  for (tries = 0; tries < 12; tries++) {
    max = 0; for (i = 0; i < HN; i++) HR[i] = 0;
    for (i = 0; i < HJ.length; i++) {
      q = HJ[i]; r = q.r; v = q.a.c_velocity.v; w = q.a.c_velocity.w; u = q.b.c_velocity.v; f = q.b.c_velocity.w; p = q.j.m_impulse;
      HR[r] = x = v.x - w * q.ay - u.x + f * q.by - q.e * p.x; HR[r + 1] = y = v.y + w * q.ax - u.y - f * q.bx - q.e * p.y; x = Math.abs(x) + Math.abs(y); if (x > max) max = x;
      if (q.c) { q.d = x = q.c * (w - f) + q.t; if (!q.a.__u) kick(q.a, 0, 0, x); if (!q.b.__u) kick(q.b, 0, 0, -x); }
    }
    for (i = 0; i < HC.length; i++) {
      q = HC[i]; r = q.r; nx = q.c.v_normal.x; ny = q.c.v_normal.y; v = q.a.c_velocity.v; w = q.a.c_velocity.w; u = q.b.c_velocity.v; f = q.b.c_velocity.w; x = u.x - f * q.by - v.x + w * q.ay; y = u.y + f * q.bx - v.y - w * q.ax;
      v = q.u - x * nx - y * ny; n = q.p > 0 || v > TV; if (n !== q.n) { q.n = n; HO = false; } if (n) { HR[r] = v -= q.e * q.p; if (Math.abs(v) > max) max = Math.abs(v); }
      if (!q.k) continue; v = q.c.v_tangentSpeed - x * ny + y * nx - q.e * ET * q.g; f = !q.l ? 0 : q.g >= q.l && v > -TV ? 2 : q.g <= -q.l && v < TV ? -2 : 1; if (f !== q.f) { q.f = f; HO = false; } if (f === 1) { HR[r + 1] = v; if (Math.abs(v) > max) max = Math.abs(v); }
    }
    if (max < TM) { HY = !HE; return; }
    if (!HO) matrix(); for (i = 0; i < HN; i++) HQ[i] = HR[i]; solve(HR, HN);
    /* A light link between two strong pulls swings to and fro faster than the steps can follow; a zigzag builds up and tears the rope. So the harder the pull, the harder a link is to turn: just as much as the steps need */
    for (i = 0; i < HL; i++) HB[i].__t = 0;
    for (i = 0; i < HJ.length; i++) { q = HJ[i]; v = q.j.m_impulse; x = Math.hypot(v.x + HR[q.r], v.y + HR[q.r + 1]); if (x > q.a.__t) q.a.__t = x; if (x > q.b.__t) q.b.__t = x; }
    for (more = false, i = 0; i < HL; i++) { b = HB[i]; x = b.__I + 4 * step.dt * b.__t * b.__hl / S; if (x > 2 * b.__i) { more = true; b.c_velocity.w *= b.__i / x; b.__i = x; } }
    if (more) { HO = false; continue; }
    for (i = 0; i < HJ.length; i++) { q = HJ[i]; if (q.c) q.m = -q.d - q.c * (spin(q.a) - spin(q.b)); }
    for (i = 0; i < HC.length; i++) { q = HC[i]; if (q.n && q.p + HR[q.r] < 0 || q.k && q.f === 1 && Math.abs(q.g + HR[q.r + 1]) > q.l) { trim(); break; } }
    for (i = 0; i < HB.length; i++) { b = HB[i]; o = b.__o; v = b.c_velocity.v; x = HR[o]; if (u = b.__u) { v.x += x * u.x; v.y += x * u.y; b.c_velocity.w += x * u.a; } else { v.x += x; v.y += HR[o + 1]; b.c_velocity.w += HR[o + 2]; } }
    for (i = 0; i < HJ.length; i++) { q = HJ[i]; v = q.j.m_impulse; v.x += HR[q.r]; v.y += HR[q.r + 1]; if (q.c) q.t += q.m; }
    for (i = 0; i < HC.length; i++) { q = HC[i]; q.p += HR[q.r]; if (q.k) q.g += HR[q.r + 1]; }
    if (stop()) continue; if (!HE && !HC.length) { HY = true; return; }                                  // nothing else acts on the rope: that was all
  }
}
/* A rope, and what it holds, can stop a platform; but it neither throws it back nor drives it on. What stopped it does not bounce off it either */
function stop() {
  for (var i = HL, b, u, x, w, on = false; i < HB.length; i++) {
    b = HB[i]; if (!(u = b.__u)) continue; x = way(b); w = Math.max(Math.min(0, b.__w), Math.min(Math.max(0, b.__w), x)); if (Math.abs(x - w) < 1e-9) continue;
    b.c_velocity.v.x = w * u.x; b.c_velocity.v.y = w * u.y; b.c_velocity.w = w * u.a; b.__m = 1e12; HO = false; on = true; HC.forEach(function (q) { if (q.a === b || q.b === b) q.u = 0; });
  }
  return on;
}
function trim() {                                // the solution in HR (for the right-hand side HQ) with everything inside of its bounds; half as far if that would not take energy out
  var i, q, b, r, o, k, x, y, e, nx, ny; for (i = 0; i < HN; i++) HP[i] = HR[i];
  function both(q, x, y) { kick(q.a, -x, -y, q.ay * x - q.ax * y); kick(q.b, x, y, q.bx * y - q.by * x); }
  for (k = 1; ; k /= 2) {
    e = 0; for (i = 0; i < HB.length; i++) { o = HB[i].__o; HR[o] = 0; if (!HB[i].__u) HR[o + 1] = HR[o + 2] = 0; }
    for (i = 0; i < HJ.length; i++) {
      q = HJ[i]; r = q.r; HR[r] = x = k * HP[r]; HR[r + 1] = y = k * HP[r + 1]; e += q.e * (x * x + y * y) / 2 - x * HQ[r] - y * HQ[r + 1]; both(q, x, y);
      if (q.c) { if (k < 1) q.m /= 2; x = q.m; e += x * (q.d + x / 2) / q.c; if (!q.a.__u) kick(q.a, 0, 0, x); if (!q.b.__u) kick(q.b, 0, 0, -x); }
    }
    for (i = 0; i < HC.length; i++) {
      q = HC[i]; r = q.r; nx = q.c.v_normal.x; ny = q.c.v_normal.y; HR[r] = x = q.n ? Math.max(-q.p, k * HP[r]) : 0; if (x) { e += x * (q.e * x / 2 - HQ[r]); both(q, x * nx, x * ny); }
      if (q.k) { HR[r + 1] = x = q.f === 1 ? Math.max(-q.l, Math.min(q.l, q.g + k * HP[r + 1])) - q.g : 0; if (x) { e += x * (q.e * ET * x / 2 - HQ[r + 1]); both(q, x * ny, -x * nx); } }
    }
    for (i = 0; i < HB.length; i++) { b = HB[i]; o = b.__o; if (b.__u) { e += HR[o] * HR[o] / b.__m / 2; HR[o] /= b.__m; continue; } e += (HR[o] * HR[o] + HR[o + 1] * HR[o + 1]) / b.m_mass / 2 + HR[o + 2] * HR[o + 2] / b.__i / 2; HR[o] /= b.m_mass; HR[o + 1] /= b.m_mass; HR[o + 2] /= b.__i; }
    if (e < 1e-12 || k < 0.01) return;
  }
}
function holdPlaces(step) {
  if (this !== HX) return true;
  var i, q, b, c, x, y, s, max, p, on;
  for (i = 0; i < HL; i++) { b = HB[i]; x = b.__I + 4 * step.dt * b.__t * b.__hl / S; if (x > b.__i) b.c_velocity.w *= b.__i / x; b.m_I = b.__i = x; b.m_invI = 1 / x; for (p = b.m_contactList; p; p = p.next) p.contact.m_enabledFlag = false; }          // for the next step; and no going back to the moment of a touch for single links, that tears the rope (the flag lasts until the next step)
  for (i = 0; i < HN; i++) HR[i] = 0;
  for (i = HL; i < HB.length; i++) if (HB[i].__m === 1e12) { HB[i].__m = HB[i].__M; HO = false; }
  max = gaps();
  for (i = 0; i < HC.length; i++) {
    q = HC[i]; c = q.c.v_normal; s = q.s;
    b = q.b.c_position; p = q.b.m_sweep; x = b.c.x - p.c0.x - (b.a - p.a0) * q.by; y = b.c.y - p.c0.y + (b.a - p.a0) * q.bx; b = q.a.c_position; p = q.a.m_sweep; x -= b.c.x - p.c0.x - (b.a - p.a0) * q.ay; y -= b.c.y - p.c0.y + (b.a - p.a0) * q.ax; s += x * c.x + y * c.y;
    q.m.normalImpulse = Math.max(0, q.p); q.m.tangentImpulse = 0; if (q.k) { x = q.m.normalImpulse + (q.w ? Math.max(0, q.w.p) : 0); if (x) q.m.tangentImpulse = q.g * q.m.normalImpulse / x; } else if (i && HC[i - 1].w === q && (x = q.m.normalImpulse + HC[i - 1].m.normalImpulse)) q.m.tangentImpulse = HC[i - 1].g * q.m.normalImpulse / x;
    on = s < -SLOP || q.n && s < 0; if (on !== q.n) { q.n = on; HO = false; } if (q.f === 1 && !on && !(q.w && q.w.n)) { q.f = 0; HO = false; } if (s < -SLOP) { HR[q.r] = x = Math.min(0.2 * (-SLOP - s), 0.05); if (x > max) max = x; }
  }
  if (max < 1e-6) return true;
  if (max > 0.005) HO = false; draw(); move();
  return max < 0.001;
}
function draw() {                                // solves for the places. The same as with the speeds: where a wide gap is pulled shut, the links must be hard to turn, or they swing beyond the straight line instead of moving what hangs on them
  var i, q, b, x, k, more; for (i = 0; i < HN; i++) HQ[i] = HR[i];
  for (k = 0; ; k++) {
    if (!HO) matrix(); solve(HR, HN); if (k > 3) return; for (i = 0; i < HL; i++) HB[i].__p = 0;
    for (i = 0; i < HJ.length; i++) { q = HJ[i]; x = Math.sqrt(HR[q.r] * HR[q.r] + HR[q.r + 1] * HR[q.r + 1]); if (x > q.a.__p) q.a.__p = x; if (x > q.b.__p) q.b.__p = x; }
    for (more = false, i = 0; i < HL; i++) { b = HB[i]; x = b.__I + 4 * b.__p * b.__hl / S; if (x > 2 * b.__i) { more = true; b.__i = x; } }
    if (!more) return; HO = false; for (i = 0; i < HN; i++) HR[i] = HQ[i];
  }
}
function gaps() {                                // how far each hinge is open: into the right-hand side; returns the widest
  var i, q, p, b, x, y, s, max = 0;
  for (i = 0; i < HB.length; i++) turn(HB[i]);
  for (i = 0; i < HJ.length; i++) {
    q = HJ[i]; arms(q); p = q.a.c_position.c; b = q.b.c_position.c; x = p.x + q.ax - b.x - q.bx; y = p.y + q.ay - b.y - q.by; s = Math.sqrt(x * x + y * y); if (s <= SLACK) continue;
    if (s - SLACK > max) max = s - SLACK; s = 1 - SLACK / s; HR[q.r] = x * s; HR[q.r + 1] = y * s;
  }
  return max;
}
function move() {
  var i, b, o, p, u, x, s = 0; for (i = 0; i < HB.length; i++) s = Math.max(s, Math.abs(spin(HB[i]))); s = s > 0.3 ? 0.3 / s : 1;          // no link turns far at once: the reckoning goes in straight lines
  for (i = 0; i < HB.length; i++) { b = HB[i]; o = b.__o; p = b.c_position; x = HR[o] * s; if (u = b.__u) { x = Math.max(-GIVE, Math.min(GIVE, x)); p.c.x += x * u.x; p.c.y += x * u.y; p.a += x * u.a; } else { p.c.x += x; p.c.y += HR[o + 1] * s; p.a += HR[o + 2] * s; } }
}
function hinge(world, a, b, def, at) {           // a hinge; one that holds a rope is left to the three functions above
  var j = world.createJoint(new planck.RevoluteJoint(def, a, b, at)); if (a.__hl === undefined && b.__hl === undefined) return j;
  j.initVelocityConstraints = holdBegin; j.solveVelocityConstraints = holdSpeeds; j.solvePositionConstraints = holdPlaces; world.__knots = true; return j;
}
/* After a step of the engine. It takes a fast body back to the moment it touched something (the ball at a wall): then the end of the rope has to follow */
Sim.prototype.shut = function () {
  var open = 0, all = [], i, b, p, l, c, s, k, max;
  this.ropes.forEach(function (rec) {
    rec.links.forEach(function (b) {
      if (!b || !b.isAwake()) return; all.push(b);
      for (var e = b.getJointList(), p, r; e; e = e.next) if (e.other.__hl === undefined && e.other.isActive()) { p = e.joint.getAnchorA(); r = e.joint.getAnchorB(); open = Math.max(open, Math.abs(p.x - r.x) + Math.abs(p.y - r.y)); }
    });
  });
  if (open < 0.002) return;
  gather(all, false);
  for (k = 0; k < 8; k++) {
    for (i = 0; i < HN; i++) HR[i] = 0;
    max = gaps(); if (max < 1e-4) break; HO = false; draw(); move();
  }
  for (i = 0; i < HB.length; i++) {
    b = HB[i]; p = b.c_position; l = b.m_sweep.localCenter; s = b.m_sleepTime; c = Math.cos(p.a); k = Math.sin(p.a);
    b.setTransform(Vec2(p.c.x - l.x * c + l.y * k, p.c.y - l.x * k - l.y * c), p.a); b.m_sleepTime = s;
  }
};
/* A rope does not rub against what it is tied to, nor against what is fastened at the same spot (free), nor against a thing it was drawn right through: it hangs behind that until it has come out of it altogether (thru).
   A link that begins inside of a wall on which the rope is hung does not mind that wall (__free) */
function spared(l, b) { return l.__rec.free.indexOf(b.__rec || b) >= 0 || l.__rec.thru.indexOf(b) >= 0 || !!l.__free && l.__free.indexOf(b) >= 0; }
var mayTouch = planck.Fixture.prototype.shouldCollide;
planck.Fixture.prototype.shouldCollide = function (f) { var a = this.m_body, b = f.m_body; return !(a.__rec && spared(a, b) || b.__rec && spared(b, a)) && mayTouch.call(this, f); };
Sim.prototype.knots = function () {              // done anew whenever something was tied or came off
  this.world.__knots = false;
  function spot(j, b) { return j.m_bodyA === b ? j.m_localAnchorA : j.m_localAnchorB; }
  this.ropes.forEach(function (rec) {
    var free = [], was = rec.free; function add(b) { b = b.__rec || b; if (b !== rec && free.indexOf(b) < 0) free.push(b); }
    rec.links.forEach(function (b) {
      for (var e = b && b.getJointList(), o, f, p, q; e; e = e.next) {
        o = e.other; if (o.__rec === rec) continue; if (!o.isStatic()) add(o); p = spot(e.joint, o);
        for (f = o.getJointList(); f; f = f.next) { q = spot(f.joint, o); if (Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 14 / S) add(f.other); }
      }
    });
    rec.free = free; if (free.length !== was.length || free.some(function (b) { return was.indexOf(b) < 0; })) refilter(rec);
  });
};
function refilter(rec) { if (!rec.level) rec.links.forEach(function (b) { if (b) b.getFixtureList().refilter(); }); }
function inside(b, p) { for (var f = b.getFixtureList(); f; f = f.getNext()) if (!f.isSensor() && f.testPoint(p)) return true; return false; }
Sim.prototype.thread = function (rec, only) {    // does the rope go right through something (or only through this one)? In on one side and out on the other, or an end in the middle of it: it could be pushed out on neither side
  var self = this, on = [], links = rec.links;
  function first(p, q) { var r = []; self.world.rayCast(p, q, function (f, at, n, s) { var b = f.getBody(), o; if (f.isSensor() || b.__rec || b === self.groundBody || only && b !== only) return -1; o = r.filter(function (z) { return z.b === b; })[0]; if (!o) r.push(o = { b: b, s: 2 }); if (s < o.s) { o.s = s; o.x = n.x; o.y = n.y; } return 1; }); return r; }
  links.forEach(function (l, k) {
    if (!l) return; var e = this.linkEnds(l), p = V(e[0][0], e[0][1]), q = V(e[1][0], e[1][1]), go = first(p, q), back = first(q, p), z;
    function of(b) { var o = on.filter(function (z) { return z.b === b; })[0]; if (!o) on.push(o = { b: b, in: false, x: 0, y: 0 }); return o; }
    if (!links[k - 1]) { on = []; for (z = (only || this.world.getBodyList()); z; z = only ? null : z.getNext()) if (!z.__rec && z !== this.groundBody && inside(z, p)) of(z).in = true; }
    go.forEach(function (h) { var o = of(h.b); if (!o.in) { o.in = true; o.x = h.x; o.y = h.y; } });
    on.forEach(function (o) {
      if (!o.in || inside(o.b, q) && links[k + 1]) return; var h = back.filter(function (z) { return z.b === o.b; })[0]; o.in = false;
      if ((!h || !(o.x || o.y) || o.x * h.x + o.y * h.y < -0.3) && !spared(l, o.b)) rec.thru.push(o.b);
    });
  }, this);
  if (rec.thru.length) refilter(rec);
};
Sim.prototype.unthread = function (rec) {
  var n = rec.thru.length; rec.thru = rec.thru.filter(function (b) {
    return rec.links.some(function (l) { if (!l) return false; var g = l.getFixtureList(), f; for (f = b.getFixtureList(); f; f = f.getNext()) if (!f.isSensor() && planck.AABB.testOverlap(f.getAABB(0), g.getAABB(0)) && planck.testOverlap(f.getShape(), 0, g.getShape(), 0, b.getTransform(), l.getTransform())) return true; return false; });
  }); if (rec.thru.length !== n) refilter(rec);
};
Sim.prototype.solidAt = function (x, y) {        // the fixed bodies that are solid at this spot (or up to 4 px beside it)
  var r = [], p = V(x, y), d = 4 / S, g = this.groundBody;
  this.world.queryAABB(new planck.AABB(Vec2(p.x - d, p.y - d), Vec2(p.x + d, p.y + d)), function (f) {
    var b = f.getBody(), s = f.getShape(), l, m = -1e9, i; if (!b.isStatic() || f.isSensor() || s.getType() !== 'polygon') return true;
    l = b.getLocalPoint(p); for (i = 0; i < s.m_count; i++) m = Math.max(m, s.m_normals[i].x * (l.x - s.m_vertices[i].x) + s.m_normals[i].y * (l.y - s.m_vertices[i].y)); if (m < d && r.indexOf(b) < 0) r.push(b); return true;
  });
  if (this.lv.chains.some(function (ch) { return ch.pts.some(function (q, i) { var o = ch.pts[i - 1]; return o && (distSeg(x, y, o, q) < 4 || (ch.bottom == null || y < ch.bottom) && o[0] !== q[0] && (x - o[0]) * (x - q[0]) <= 0 && y > o[1] + (q[1] - o[1]) * (x - o[0]) / (q[0] - o[0])); }); })) r.push(g);
  return r;
};
/* ---- ropes: chains of small boxes joined by revolute joints (own negative filter group, so a rope does not collide with itself) ---- */
var ROPE_SEG = 12, ROPE_CAP = 400, ROPE_DENS = 0.5, ROPE_DENS_LEVEL = 0.15;
var ROPE_TUNE = { sub: 2, vel: 8, pos: 3 };
Sim.prototype.buildChain = function (P, level) {
  var world = this.world, links = [], joints = [], gid = this.ropeGid++;
  for (var i = 0; i + 1 < P.length; i++) {
    var a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    var body = world.createBody({ type: 'dynamic', position: V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), angle: Math.atan2(b[1] - a[1], b[0] - a[0]), linearDamping: 0.12, angularDamping: 0.3, bullet: !level });
    body.createFixture({ shape: new planck.Box((len / 2 + 0.8) / S, 3.2 / S), density: level ? ROPE_DENS_LEVEL : ROPE_DENS, friction: 0.4, restitution: 0,   // ropes weigh a tenth of what they used to
      
      filterGroupIndex: level ? 0 : -gid, filterCategoryBits: level ? 2 : 1, filterMaskBits: level ? 0 : 0xFFFF });
    body.__hl = len / 2; body.__I = body.m_I;
    if (level) { var md = { mass: 0, center: Vec2(0, 0), I: 0 }; body.getMassData(md); body.destroyFixture(body.getFixtureList()); body.setMassData(md); }        // it touches nothing: without a shape the engine need not look for what it might touch
    links.push(body);
    if (i > 0) joints.push(hinge(world, links[i - 1], body, {}, V(a[0], a[1])));
  }
  return { links: links, joints: joints, gid: gid };
};
function tag(rec) { rec.free = []; rec.thru = []; rec.links.forEach(function (b) { b.__rec = rec; }); }
Sim.prototype.makeRope = function () {
  var r = this.lv.rope, N = Math.max(3, Math.ceil(r.len / ROPE_SEG)), P = [], bp = this.ball.getPosition(), bx = bp.x * S, by = bp.y * S;
  for (var i = 0; i <= N; i++) P.push([r.ax + (bx - r.ax) * i / N, r.ay + (by - r.ay) * i / N]);
  var ch = this.buildChain(P, true);
  hinge(this.world, this.groundBody, ch.links[0], {}, V(r.ax, r.ay)); hinge(this.world, ch.links[N - 1], this.ball, {}, V(bx, by));
  var rec = { level: true, links: ch.links, ax: r.ax, ay: r.ay, spec: { P: P, level: true }, cut: false };
  tag(rec); this.rope = rec; this.ropes.push(rec);
};
Sim.prototype.destroyRope = function (rec) {
  var i = this.ropes.indexOf(rec); if (i >= 0) this.ropes.splice(i, 1);
  rec.links.forEach(function (b) { if (b) try { this.world.destroyBody(b); } catch (e) {} }, this);
  rec.links = [];
  if (this.rope === rec) this.rope = null;
  this.pinsPrune();
};
Sim.prototype.ropeSegCount = function () { var n = 0; this.ropes.forEach(function (r) { if (!r.level) r.links.forEach(function (b) { if (b) n++; }); }); return n; };
Sim.prototype.attachBody = function (att) {            // {kind:'static'} | {kind:'stroke', st, lx, ly} | null -> body
  if (!att) return null;
  if (att.kind === 'static') return this.groundBody;
  if (att.kind === 'peg') return this.pins.indexOf(att.pin) >= 0 ? att.pin.anchor : null;
  if (att.kind === 'stroke' && this.strokes.indexOf(att.st) >= 0) return att.st.body;
  return null;
};
Sim.prototype.attachWorld = function (att, fallback) {
  if (att && att.kind === 'stroke' && this.strokes.indexOf(att.st) >= 0) { var p = att.st.body.getPosition(), a = att.st.body.getAngle(), co = Math.cos(a), si = Math.sin(a); return [p.x * S + att.lx * co - att.ly * si, p.y * S + att.lx * si + att.ly * co]; }
  return fallback;
};
Sim.prototype.addRope = function (A, B, attA, attB, P0, ends) {      // ends: only when a snapshot is restored: where the two ends sit on their bodies (local points); pins are joined by restore() then
  var P = P0;
  if (!P) {
    var d = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (d < 14) return null;
    var Lr = d * 1.15, N = Math.max(2, Math.round(Lr / ROPE_SEG));
    var pt = function (t, sg) { return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + 4 * sg * t * (1 - t)]; };
    var arc = function (sg) { var s = 0, q = pt(0, sg); for (var k = 1; k <= 40; k++) { var r = pt(k / 40, sg); s += Math.hypot(r[0] - q[0], r[1] - q[1]); q = r; } return s; };
    var lo = 0, hi = Lr; for (var it = 0; it < 30; it++) { var mid = (lo + hi) / 2; if (arc(mid) < Lr) lo = mid; else hi = mid; }
    P = []; for (var i = 0; i <= N; i++) P.push(pt(i / N, lo));
  }
  var N2 = P.length - 1;
  if (!ends && this.ropeSegCount() + N2 > ROPE_CAP) return null;                 // too many: the new one is not made, those that hang stay
  var ch = this.buildChain(P, false), rec = { level: false, links: ch.links, spec: { P: P, attA: attA || null, attB: attB || null }, attA: attA || null, attB: attB || null, cut: false };
  var ba = this.attachBody(attA), bb = this.attachBody(attB);
  function end(b, q, k) { return b ? { b: b, lp: ends && ends[k] ? Vec2(ends[k].x, ends[k].y) : b.getLocalPoint(V(q[0], q[1])) } : null; }
  rec.endA = end(ba, P[0], 0); rec.endB = end(bb, P[N2], 1);
  tag(rec);
  [[attA, 0, 1], [attB, N2, -1]].forEach(function (e) {    // hung on a wall: the links that begin inside of it
    if (!e[0] || e[0].kind !== 'static') return; var s = this.solidAt(P[e[1]][0], P[e[1]][1]), k = e[1], b; if (!s.length) return;
    do { b = ch.links[e[2] > 0 ? k : k - 1]; if (!b) break; b.__free = (b.__free || []).concat(s); k += e[2]; } while (P[k] && this.solidAt(P[k][0], P[k][1]).some(function (q) { return s.indexOf(q) >= 0; }));
  }, this);
  if (ba) hinge(this.world, ba, ch.links[0], { localAnchorA: rec.endA.lp, localAnchorB: ch.links[0].getLocalPoint(V(P[0][0], P[0][1])) });
  if (bb) hinge(this.world, bb, ch.links[N2 - 1], { localAnchorA: rec.endB.lp, localAnchorB: ch.links[N2 - 1].getLocalPoint(V(P[N2][0], P[N2][1])) });
  this.ropes.push(rec);
  if (ends) return rec;
  this.pins.forEach(function (p) {                         // pins on an object / rope hinge it with a new rope segment lying on the pin
    if (p.type !== 'hinge' || !p.b0) return;
    var pp = this.pinPos(p), best = -1, bd = 6;
    ch.links.forEach(function (b, k) { var e = this.linkEnds(b), d = distSeg(pp[0], pp[1], e[0], e[1]); if (d < bd) { bd = d; best = k; } }, this);
    if (best < 0) return;
    if ((attA && attA.kind === 'stroke' && p.sts.indexOf(attA.st) >= 0 && best === 0) || (attB && attB.kind === 'stroke' && p.sts.indexOf(attB.st) >= 0 && best === N2 - 1)) return;
    p.joints.push(hinge(this.world, p.b0, ch.links[best], {}, V(pp[0], pp[1]))); p.lk.push({ rec: rec, k: best });
  }, this);
  this.pins.forEach(function (p) {                         // fixed pegs also catch rope segments lying on them
    if (p.type !== 'peg') return;
    var best = -1, bd = 6;
    ch.links.forEach(function (b, k) { var e = this.linkEnds(b), d = distSeg(p.x, p.y, e[0], e[1]); if (d < bd) { bd = d; best = k; } }, this);
    if (best < 0) return;
    if ((attA && attA.kind === 'peg' && attA.pin === p && best === 0) || (attB && attB.kind === 'peg' && attB.pin === p && best === N2 - 1)) return;
    p.joints.push(hinge(this.world, p.anchor, ch.links[best], {}, V(p.x, p.y))); p.lk.push({ rec: rec, k: best });
  }, this);
  this.knots(); this.thread(rec);
  return rec;
};
Sim.prototype.addRopePath = function (path, attA, attB) {   // the rope is as long as the drawn path and starts exactly along it
  var pts = [path[0]], cum = [0], total = 0, i;
  for (i = 1; i < path.length; i++) { var d = Math.hypot(path[i][0] - pts[pts.length - 1][0], path[i][1] - pts[pts.length - 1][1]); if (d < 0.5) continue; total += d; pts.push(path[i]); cum.push(total); }
  if (total < 14) return null;
  var P, sp, tol = 2, seg = Math.max(ROPE_SEG, total / 200);
  do {                                                            // keep the corners of the drawn line, split every edge into pieces; a very long rope gets longer pieces instead of more of them
    sp = rdp(pts, tol); P = [sp[0].slice()]; tol *= 1.5;
    for (i = 1; i < sp.length; i++) { var el = Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]), m = Math.max(1, Math.ceil(el / seg)); for (var q = 1; q <= m; q++) P.push([sp[i - 1][0] + (sp[i][0] - sp[i - 1][0]) * q / m, sp[i - 1][1] + (sp[i][1] - sp[i - 1][1]) * q / m]); }
  } while (P.length > 260 && tol < 40);
  if (P.length < 3) { var mid = [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2]; P.splice(1, 0, mid); }
  return this.addRope(P[0], P[P.length - 1], attA, attB, P);
};
Sim.prototype.cutLink = function (rec, k) {
  if (!rec.links[k]) return false;
  try { this.world.destroyBody(rec.links[k]); } catch (e) {}
  rec.links[k] = null; rec.cut = true; if (rec.level && this.rope === rec) this.rope = null;
  this.pinsPrune();
  return true;
};
Sim.prototype.cutRope = function () {                 // the automatic player's cut: right at the ball, so that no piece of rope stays on it
  if (!this.rope) return false;
  var rec = this.rope; this.cutLink(rec, rec.links.length - 1); this.ball.setAwake(true); return true;
};
function segDist2(p, q, a, b) {
  var cr = function (o, u, v) { return (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]); };
  var d1 = cr(a, b, p), d2 = cr(a, b, q), d3 = cr(p, q, a), d4 = cr(p, q, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(distSeg(p[0], p[1], a, b), distSeg(q[0], q[1], a, b), distSeg(a[0], a[1], p, q), distSeg(b[0], b[1], p, q));
}
Sim.prototype.linkEnds = function (b) { var p = b.getPosition(), a = b.getAngle(), hl = b.__hl, c = Math.cos(a) * hl, s = Math.sin(a) * hl; return [[p.x * S - c, p.y * S - s], [p.x * S + c, p.y * S + s]]; };
Sim.prototype.cutAt = function (p, q) {                // swipe p->q: removes the first segment of every rope it crosses; returns the cut ropes
  var hit = [], self = this;
  this.ropes.slice().forEach(function (rec) {
    for (var k = 0; k < rec.links.length; k++) { var b = rec.links[k]; if (!b) continue; var e = self.linkEnds(b); if (segDist2(p, q, e[0], e[1]) <= 5) { self.cutLink(rec, k); hit.push(rec); break; } }
  });
  if (hit.length) this.ball.setAwake(true);
  return hit;
};
Sim.prototype.ropeAt = function (x, y, r) {
  for (var i = this.ropes.length - 1; i >= 0; i--) { var rec = this.ropes[i]; if (rec.level) continue; for (var k = 0; k < rec.links.length; k++) { var b = rec.links[k]; if (!b) continue; var e = this.linkEnds(b); if (distSeg(x, y, e[0], e[1]) <= r) return rec; } }
  return null;
};
Sim.prototype.respawn = function () {
  var b = this.ball, lv = this.lv;
  if (lv.rope) { var lr = this.ropes.filter(function (r) { return r.level; })[0]; if (lr) this.destroyRope(lr); }
  b.setActive(true); this.killed = false; this.portCd = 0;
  this.stars.forEach(function (s) { s.got = false; }); this.next = 0; this.wrong = false; this.events.push('reset');     // a lost ball: every star has to be collected again
  b.setPosition(V(lv.start.x, lv.start.y)); b.setLinearVelocity(Vec2(0, 0)); b.setAngularVelocity(0); b.setAngle(0); b.setAwake(true);
  if (lv.rope) this.makeRope();
};
Sim.prototype.addGeom = function (geom, meta, st0) {
  var world = this.world, x = st0 ? st0.x : geom.ox, y = st0 ? st0.y : geom.oy;
  var body = world.createBody({ type: 'dynamic', position: V(x, y), angle: st0 ? st0.a : 0, angularDamping: 0.05, linearDamping: 0.01 });
  var nfx = 0;
  function add(shape) { try { body.createFixture({ shape: shape, density: 1, friction: 0.7, restitution: 0.05 }); nfx++; } catch (e) {} }
  var loc = geom.loc;
  if (geom.kind === 'poly') {
    geom.polys.forEach(function (pl) { try { add(new planck.Polygon(pl.map(function (p) { return V(p[0], p[1]); }))); } catch (e) {} });
  } else {
    var TH = 3;
    for (var i = 0; i < loc.length; i++) {
      var a = loc[i];
      add(new planck.Circle(V(a[0], a[1]), TH / S));
      if (i + 1 < loc.length) {
        var b = loc[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.5) continue;
        add(new planck.Box(len / 2 / S, TH / S, V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), Math.atan2(b[1] - a[1], b[0] - a[0])));
      }
    }
    var nl = loc.length;                       // feathered ends: a thin wedge flush with the lower side, so a ball can roll onto a drawn plank
    if (nl >= 2 && Math.hypot(loc[0][0] - loc[nl - 1][0], loc[0][1] - loc[nl - 1][1]) > 1) {
      [[loc[1], loc[0]], [loc[nl - 2], loc[nl - 1]]].forEach(function (pr) {
        var e = pr[1], dx = e[0] - pr[0][0], dy = e[1] - pr[0][1], l = Math.hypot(dx, dy); if (l < 1) return;
        dx /= l; dy /= l; var nx = -dy, ny = dx; if (ny < 0) { nx = -nx; ny = -ny; }
        var wl = Math.min(20, l);
        add(new planck.Polygon([V(e[0] - nx * TH, e[1] - ny * TH), V(e[0] + nx * TH, e[1] + ny * TH), V(e[0] + dx * wl + nx * TH, e[1] + dy * wl + ny * TH)]));
      });
    }
  }
  if (!nfx) { world.destroyBody(body); return null; }
  if (st0) { body.setLinearVelocity(Vec2(st0.vx / S, st0.vy / S)); body.setAngularVelocity(st0.w); }
  var st = { id: meta && meta.id ? meta.id : this.nextId++, body: body, kind: geom.kind, loc: loc, polys: geom.polys, geom: geom, color: meta ? meta.color : null, seed: meta ? meta.seed : 0 };
  if (st.id >= this.nextId) this.nextId = st.id + 1;
  this.strokes.push(st);
  if (this.onStroke) this.onStroke(st);
  this.pins.forEach(function (p) { if (p.type === 'peg' && p.sts.indexOf(st) < 0 && this.hitStroke(st, p.x, p.y, 6)) { p.joints.push(this.world.createJoint(new planck.RevoluteJoint({}, p.anchor, st.body, V(p.x, p.y)))); p.sts.push(st); } }, this);
  this.pins.forEach(function (p) {                         // a pin set on an object / rope waits for the next thing drawn over it and hinges the two
    if (p.type !== 'hinge' || !p.b0 || p.sts.indexOf(st) >= 0) return;
    var pp = this.pinPos(p); if (!this.hitStroke(st, pp[0], pp[1], 6)) return;
    p.joints.push(hinge(this.world, p.b0, st.body, {}, V(pp[0], pp[1]))); p.sts.push(st);
  }, this);
  if (this.ropes.length) { this.knots(); this.ropes.forEach(function (rec) { if (!rec.level) this.thread(rec, body); }, this); }
  if (this.strokes.length > MAXBODIES) { var victim = this.strokes.filter(function (q) { return q !== st && !this.pinned(q); }, this)[0] || this.strokes[0]; this.removeStroke(victim); this.events.push('toomany'); }
  return st;
};
Sim.prototype.addStroke = function (raw, meta) {
  var geom = makeGeom(raw); if (!geom) return null;
  return this.addGeom(geom, meta);
};
/* ---- pins: on a drawn body / rope segment = a free hinge between it and whatever is drawn over that point afterwards (NOT fixed to the world); background = fixed peg
   (hinges every body / rope segment that contains it, now or created later). Rope ends can be attached to pegs / pins (see addRope). ---- */
Sim.prototype.localOf = function (st, x, y) { var p = st.body.getPosition(), a = st.body.getAngle(), c = Math.cos(-a), s = Math.sin(-a), dx = x - p.x * S, dy = y - p.y * S; return [dx * c - dy * s, dy * c + dx * s]; };
Sim.prototype.worldOf = function (st, lx, ly) { var p = st.body.getPosition(), a = st.body.getAngle(), c = Math.cos(a), s = Math.sin(a); return [p.x * S + lx * c - ly * s, p.y * S + lx * s + ly * c]; };
Sim.prototype.hitStroke = function (st, x, y, tol) {
  var l = this.localOf(st, x, y), loc = st.loc, k; if (st.kind !== 'poly') tol = tol || 11;
  if (st.kind === 'poly') { if (inPoly(l[0], l[1], loc)) return true; for (k = 0; k < loc.length; k++) if (distSeg(l[0], l[1], loc[k], loc[(k + 1) % loc.length]) < (tol || 10)) return true; return false; }
  for (k = 0; k + 1 < loc.length; k++) if (distSeg(l[0], l[1], loc[k], loc[k + 1]) < (tol || 10)) return true;
  return false;
};
Sim.prototype.strokesAt = function (x, y, tol) { var r = []; for (var i = 0; i < this.strokes.length; i++) if (this.hitStroke(this.strokes[i], x, y, tol)) r.push(this.strokes[i]); return r; };
Sim.prototype.ropeLinksAt = function (x, y, tol) {      // the nearest segment of every rope within tol
  var res = [], self = this;
  this.ropes.forEach(function (rec) {
    var bk = -1, bd = tol;
    rec.links.forEach(function (b, k) { if (!b) return; var e = self.linkEnds(b), d = distSeg(x, y, e[0], e[1]); if (d <= bd) { bd = d; bk = k; } });
    if (bk >= 0) res.push({ rec: rec, k: bk });
  });
  return res;
};
Sim.prototype.pinBodies = function (p) { var r = (p.ob || []).slice(); p.sts.forEach(function (st) { r.push(st.body); }); p.lk.forEach(function (l) { var b = l.rec.links[l.k]; if (b) r.push(b); }); return r; };
Sim.prototype.pinPos = function (p) {
  if (p.type === 'hinge' && p.b0) { var b = p.b0, q = b.getPosition(), a = b.getAngle(), c = Math.cos(a), s = Math.sin(a); return [q.x * S + p.lx * c - p.ly * s, q.y * S + p.lx * s + p.ly * c]; }
  return [p.x, p.y];
};
Sim.prototype._mkPin = function (type, x, y, sts, lks, ob) {
  var world = this.world, pin = { type: type, x: x, y: y, sts: sts.slice(), lk: (lks || []).slice(), ob: (ob || []).slice(), anchor: null, joints: [], lx: 0, ly: 0, b0: null }, bodies = this.pinBodies(pin), i;
  if (type === 'hinge') {
    var b0 = bodies[0], q = b0.getPosition(), a = b0.getAngle(), c = Math.cos(-a), s = Math.sin(-a), dx = x - q.x * S, dy = y - q.y * S;
    pin.b0 = b0; pin.lx = dx * c - dy * s; pin.ly = dy * c + dx * s;
    for (i = 1; i < bodies.length; i++) pin.joints.push(hinge(world, b0, bodies[i], {}, V(x, y)));
  } else {
    pin.anchor = world.createBody({ type: 'static', position: V(x, y) });
    bodies.forEach(function (b) { pin.joints.push(hinge(world, pin.anchor, b, {}, V(x, y))); });
  }
  bodies.forEach(function (b) { b.setAwake(true); });
  this.pins.push(pin); return pin;
};
Sim.prototype.platforms = function () { return this.movers.concat(this.rotors, this.props).map(function (o) { return o.body; }); };
// level bodies a pin can be stuck into: gliding platforms, rotors, see-saw planks and the loose level crates (the pin then rides on the body and hinges what is drawn over it)
Sim.prototype.platformsAt = function (x, y) {
  var out = [], tol = 5;
  function inBox(b, hw, hh) { var p = b.getPosition(), a = b.getAngle(), c = Math.cos(-a), s = Math.sin(-a), dx = x - p.x * S, dy = y - p.y * S, lx = dx * c - dy * s, ly = dy * c + dx * s; return Math.abs(lx) <= hw + tol && Math.abs(ly) <= hh + tol; }
  this.movers.forEach(function (o) { if (!o.m.deadly && inBox(o.body, o.m.hw, o.m.hh)) out.push(o.body); });
  this.rotors.forEach(function (o) { if (inBox(o.body, o.r.r, 5)) out.push(o.body); });
  (this.props || []).forEach(function (o) { if (inBox(o.body, o.hw, o.hh)) out.push(o.body); });
  return out;
};
Sim.prototype.addPinAt = function (x, y) {
  if (this.pins.length >= 40) return null;
  var hits = this.strokesAt(x, y), lks = this.ropeLinksAt(x, y, 10), plat = this.platformsAt(x, y), n = hits.length + lks.length + plat.length, px = x, py = y;
  var rod = hits[hits.length - 1];
  if (rod && rod.kind === 'line') {                       // snap to the nearest point of the rod so that the pin really lies on it
    var l = this.localOf(rod, x, y), bd = 1e9, at = l;
    for (var i = 0; i + 1 < rod.loc.length; i++) {
      var a0 = rod.loc[i], a1 = rod.loc[i + 1], ex = a1[0] - a0[0], ey = a1[1] - a0[1], q2 = ex * ex + ey * ey, u = q2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((l[0] - a0[0]) * ex + (l[1] - a0[1]) * ey) / q2)), q = [a0[0] + ex * u, a0[1] + ey * u], d = Math.hypot(q[0] - l[0], q[1] - l[1]);
      if (d < bd) { bd = d; at = q; }
    }
    at = this.worldOf(rod, at[0], at[1]); px = at[0]; py = at[1];
  }
  if (!hits.length && lks.length === 1) { var e = this.linkEnds(lks[0].rec.links[lks[0].k]), dx = e[1][0] - e[0][0], dy = e[1][1] - e[0][1], l2 = dx * dx + dy * dy, t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - e[0][0]) * dx + (y - e[0][1]) * dy) / l2)); px = e[0][0] + dx * t; py = e[0][1] + dy * t; }
  if (n >= 1) return this._mkPin('hinge', px, py, hits, lks, plat.slice(0, 1));        // on an object / rope / moving platform: hinges it with what is drawn over it next (not fixed to the background)
  return this._mkPin('peg', x, y, [], []);
};
Sim.prototype.nearestPin = function (x, y, r) { var b = null, bd = r, self = this; this.pins.forEach(function (p) { var q = self.pinPos(p), d = Math.hypot(q[0] - x, q[1] - y); if (d <= bd) { bd = d; b = p; } }); return b; };
Sim.prototype.usePin = function (x, y) {               // the pin tool: pressing on a pin takes it out ('removed'), anywhere else sets one (the pin, or null when there are too many)
  var near = this.nearestPin(x, y, 13); if (near) { this.removePin(near); return 'removed'; }
  return this.addPinAt(x, y);
};
Sim.prototype.removePin = function (pin) {
  var i = this.pins.indexOf(pin); if (i < 0) return false;
  this.pins.splice(i, 1);
  var live = [];                                      // destroyBody already destroyed some of them; destroying a joint twice corrupts the world's joint list
  for (var j = this.world.getJointList(); j; j = j.getNext()) if (pin.joints.indexOf(j) >= 0) live.push(j);
  live.forEach(function (q) { this.world.destroyJoint(q); }, this);
  if (pin.anchor) try { this.world.destroyBody(pin.anchor); } catch (e) {}
  this.pinBodies(pin).forEach(function (b) { b.setAwake(true); });
  if (this.ropes.length) this.pinsPrune();
  return true;
};
Sim.prototype.pinsPrune = function () {               // drop references to dead bodies; remove pins that cannot hold anything any more
  var self = this; this.world.__knots = true;
  this.ropes.forEach(function (r) { if (r.attA && !self.attachBody(r.attA)) r.attA = r.endA = null; if (r.attB && !self.attachBody(r.attB)) r.attB = r.endB = null; });       // what held a rope is gone: that end is free
  this.pins.slice().forEach(function (p) {
    p.sts = p.sts.filter(function (st) { return self.strokes.indexOf(st) >= 0; });
    p.lk = p.lk.filter(function (l) { return self.ropes.indexOf(l.rec) >= 0 && l.rec.links[l.k]; });
    var nb = self.pinBodies(p);
    if (p.type === 'fix' && nb.length < 1) self.removePin(p);
    else if (p.type === 'hinge' && (nb.length < 1 || nb.indexOf(p.b0) < 0)) self.removePin(p);
  });
};
Sim.prototype.pinned = function (st) { return this.pins.some(function (p) { return p.sts.indexOf(st) >= 0; }) || this.ropes.some(function (r) { return (r.attA && r.attA.st === st) || (r.attB && r.attB.st === st); }); };
Sim.prototype.removeStroke = function (st) {
  var i = this.strokes.indexOf(st); if (i < 0) return false;
  this.strokes.splice(i, 1);
  this.pinsPrune();
  try { this.world.destroyBody(st.body); } catch (e) {} return true;
};
Sim.prototype.applyJets = function () {
  var jets = this.lv.jets, self = this;
  function push(body, k) {
    var p = body.getPosition(), x = p.x * S, y = p.y * S;
    for (var i = 0; i < jets.length; i++) { var j = jets[i]; if (x > j.x0 && x < j.x1 && y > j.y0 && y < j.y1) { body.applyForceToCenter(Vec2(0, -body.getMass() * 10 * k), true); return; } }
  }
  push(this.ball, 1.1);
  for (var i = 0; i < this.strokes.length; i++) push(this.strokes[i].body, 1.5);
};
/* A platform with a rope on it goes by its speed alone, for that is what the rope can take away. Held back, it pulls on gently towards the place that the clock gives it, and glides there without a jump as soon as it may */
function tow(o, now, next) {
  var m = o.m, b = o.body, u = b.__u, p = b.getPosition(), v = b.getLinearVelocity(), A = Math.hypot(m.ax, m.ay) / S, w = Math.abs(m.w), off = (p.x - m.cx / S) * u.x + (p.y - m.cy / S) * u.y - A * now, x, top;
  if (!b.__on && Math.abs(off) < 2e-3) return o.off = false;
  x = Math.min(Math.abs(off) * 60, Math.sqrt(4 * A * w * w * Math.abs(off))); x = A * (next - now) * 60 - (off > 0 ? x : -x);
  top = Math.min(Math.abs(v.x * u.x + v.y * u.y) + A * w * w / 30, 1.5 * A * w); x = Math.max(-top, Math.min(top, x)); b.setLinearVelocity(Vec2(x * u.x, x * u.y)); return true;
}
function roped(b, seen) {                         // does this hold a rope, itself or by something pinned to it?
  seen = seen || []; seen.push(b); if (b.__hl !== undefined) return true;
  for (var e = b.getJointList(); e; e = e.next) if (e.other.isDynamic() && seen.indexOf(e.other) < 0 && roped(e.other, seen)) return true;
  return false;
}
/* Around every step of a world with ropes: what a rope held up has the speed that it really made, not the one it wished to make */
Sim.prototype.held = function (after) {
  this.movers.concat(this.rotors).forEach(function (o) {
    var b = o.body, u = b.__u, p = b.getPosition(), a = b.getAngle(), v = b.getLinearVelocity(), r = o.r && o.r.omega, w = b.getAngularVelocity(), x;
    if (!after) { b.__on = false; if (r && w !== r) b.setAngularVelocity(w = Math.abs(r - w) < Math.abs(r) / 40 ? r : w + r / 40); o.was = { x: p.x, y: p.y, a: a, w: r ? w / u.a : v.x * u.x + v.y * u.y }; return; }
    if (!b.__on) return; o.off = true; a -= o.was.a; a -= 2 * Math.PI * Math.round(a / 2 / Math.PI);          // (the engine winds an angle back by whole turns now and then)
    x = 60 * (r ? a / u.a : (p.x - o.was.x) * u.x + (p.y - o.was.y) * u.y); if (x * o.was.w <= 0) x = 0;       // pushed back a little: it starts again from rest, it does not go on backwards
    b.setLinearVelocity(Vec2(x * u.x, x * u.y)); b.setAngularVelocity(x * u.a);
  });
  if (!after) this.ropes.forEach(function (rec) { var g = null; holds(rec).forEach(function (h) { if (g && g.end === h.end && (g.o.__u || h.o.__u)) { leash(g, h); leash(h, g); } g = h; }); });
};
/* What holds a rope and gives way to nothing: fixed things, platforms, rotors. s: how far along the rope, end: number of the piece (a cut begins a new one) */
function holds(rec) {
  var r = [], way = 0, end = 0;
  rec.links.forEach(function (b) {
    if (!b) { end++; return; }
    for (var e = b.getJointList(), first; e; e = e.next) if (e.other.__hl === undefined && e.other.isActive() && !e.other.isDynamic()) { first = e.joint.m_bodyA === b; r.push({ o: e.other, q: first ? e.joint.m_localAnchorB : e.joint.m_localAnchorA, s: way + (first ? e.joint.m_localAnchorA : e.joint.m_localAnchorB).x + b.__hl / S, end: end }); }
    way += 2 * b.__hl / S;
  });
  return r;
}
/* Between two such things a platform can go no farther than the rope reaches */
function leash(g, h) {
  var o = g.o, u = o.__u; if (!u) return; var c = o.getPosition(), a = o.getAngle(), v = o.getLinearVelocity(), way = u.a ? o.getAngularVelocity() / u.a / 60 : (v.x * u.x + v.y * u.y) / 60, z = h.o.getWorldPoint(h.q), i, k, lo = 0, hi = 1;
  v = h.o.getLinearVelocityFromWorldPoint(z); if (h.o.__u) z = Vec2(z.x + v.x / 60, z.y + v.y / 60);
  function far(k) { var t = a + way * k * u.a, x = Math.cos(t), y = Math.sin(t); return Math.hypot(c.x + way * k * u.x + g.q.x * x - g.q.y * y - z.x, c.y + way * k * u.y + g.q.x * y + g.q.y * x - z.y); }
  var max = Math.max(Math.abs(h.s - g.s), far(0)); if (far(1) <= max) return;
  for (i = 0; i < 20; i++) { k = (lo + hi) / 2; if (far(k) <= max) lo = k; else hi = k; } way *= 60 * lo; o.setLinearVelocity(Vec2(way * u.x, way * u.y)); o.setAngularVelocity(way * u.a);
}
Sim.prototype.placeMovers = function () {         // movers follow a closed-form path of the sim clock, so snapshots / replays stay exact
  var t = this.simT / 60; if (!this.simT && this.ropes.length) this.movers.forEach(function (o) { if (roped(o.body)) o.off = true; });        // before the start they stand in the middle of their way: with a rope on it a platform glides from there to its place instead of jumping
  this.movers.forEach(function (o) {
    var m = o.m, s = Math.sin(m.w * t + m.ph), c = Math.cos(m.w * t + m.ph); if (o.off && tow(o, s, Math.sin(m.w * (t + 1 / 60) + m.ph))) return;
    o.body.setPosition(V(m.cx + m.ax * s, m.cy + m.ay * s)); o.body.setLinearVelocity(Vec2(m.ax * m.w * c / S, m.ay * m.w * c / S));
  });
};
Sim.prototype.kill = function () { if (this.killed) return; this.killed = true; this.events.push('ouch'); this.ball.setLinearVelocity(Vec2(0, 0)); this.ball.setActive(false); };
function lull(rec) {                             // nobody looks at this copy of the world (sim.blind): the pieces of the level's rope that hold nothing may sleep. They touch nothing, so nothing moves differently
  var piece = [], busy = false; function end() { if (!busy) piece.forEach(function (b) { b.setAwake(false); }); piece = []; busy = false; }
  rec.links.concat(null).forEach(function (b) { if (!b) return end(); piece.push(b); for (var e = b.getJointList(); e; e = e.next) if (e.other.__hl === undefined && e.other.isDynamic()) busy = true; });
}
Sim.prototype.ropeStep = function () {
  if (this.world.__knots) this.knots(); this.ropes.forEach(function (rec) { if (rec.thru.length) this.unthread(rec); if (this.blind && rec.level && rec.cut) lull(rec); }, this); ROPES = this.ropes; this.held(false);
  var nsub = this.ropeSegCount() ? ROPE_TUNE.sub : 1; this.world.setAutoClearForces(false);
  for (var i = 0; i < nsub; i++) { HW = ++HT; if (this.ropeSegCount()) this.world.step(1 / 60 / nsub, ROPE_TUNE.vel, ROPE_TUNE.pos); else this.world.step(1 / 60, 8, 3); this.shut(); }
  this.world.setAutoClearForces(true); this.world.clearForces(); this.held(true);
};
Sim.prototype.tail = function () {               // the pieces of a cut rope that still hang on the ball; null as long as they hold it to something else
  var r = [this.ball], i, je;
  for (i = 0; i < r.length; i++) for (je = r[i].getJointList(); je; je = je.next) if (r.indexOf(je.other) < 0) { if (je.other.__hl === undefined) return null; r.push(je.other); }
  return r.slice(1);
};
Sim.prototype.step = function () {
  if (this.movers.length) this.placeMovers();
  if (this.lv.jets.length) this.applyJets();
  if (this.lv.boosts.length && !this.killed) {
    var bp0 = this.ball.getPosition(), m0 = this.ball.getMass();
    for (var bi = 0; bi < this.lv.boosts.length; bi++) { var bz = this.lv.boosts[bi], px = bp0.x * S, py = bp0.y * S; if (px > bz.x0 && px < bz.x1 && py > bz.y0 && py < bz.y1) this.ball.applyForceToCenter(Vec2(m0 * bz.ax, m0 * bz.ay), true); }
  }
  if (this.ropes.length) this.ropeStep(); else this.world.step(1 / 60, 8, 3);
  this.simT++;
  var p = this.ball.getPosition(); this.bx = p.x * S; this.by = p.y * S;
  var bv = this.ball.getLinearVelocity(), bsp = Math.hypot(bv.x, bv.y);
  if (bsp > 14) this.ball.setLinearVelocity(Vec2(bv.x * 14 / bsp, bv.y * 14 / bsp));
  if (!this.killed) for (var si = 0; si < this.lv.spikes.length; si++) { var sk = this.lv.spikes[si]; if (this.bx > sk.x0 - 4 && this.bx < sk.x1 + 4 && this.by + BALL_R > sk.top + 2 && this.by - BALL_R < sk.y) { this.killed = true; this.events.push('ouch'); this.ball.setLinearVelocity(Vec2(0, 0)); this.ball.setActive(false); } }
  if (!this.killed) {                                    // deadly: spinning blades and patrolling spike blocks
    for (var ri = 0; ri < this.rotors.length; ri++) {
      var ro = this.rotors[ri]; if (!ro.r.deadly) continue;
      var ra = ro.body.getAngle(), rx = Math.cos(ra) * ro.r.r, ry = Math.sin(ra) * ro.r.r;
      if (distSeg(this.bx, this.by, [ro.r.cx - rx, ro.r.cy - ry], [ro.r.cx + rx, ro.r.cy + ry]) < BALL_R + 5) { this.kill(); break; }
    }
    for (var mi2 = 0; mi2 < this.movers.length && !this.killed; mi2++) {
      var mo = this.movers[mi2]; if (this.by > mo.bed && this.by < Math.min(mo.rock, mo.bed + 60) && Math.abs(this.bx - mo.m.cx) < mo.m.hw + Math.abs(mo.m.ax) + BALL_R) this.kill();        // it lay under a platform and was pressed into the ground
      if (!mo.m.deadly) continue;
      var mp = mo.body.getPosition(), ddx = Math.max(Math.abs(this.bx - mp.x * S) - mo.m.hw, 0), ddy = Math.max(Math.abs(this.by - mp.y * S) - mo.m.hh, 0);
      if (Math.hypot(ddx, ddy) < BALL_R + 1) this.kill();
    }
  }
  for (var ji = 0; ji < this.springs.length; ji++) {            // spring blocks throw the ball up
    var sp = this.springs[ji], ss = sp.s; if (sp.cd > 0) { sp.cd--; continue; }
    if (!this.killed && Math.abs(this.bx - ss.cx) < ss.hw + BALL_R * 0.5 && this.by + BALL_R > ss.cy - ss.hh - 4 && this.by < ss.cy - ss.hh + 6) {
      var sv = this.ball.getLinearVelocity(); if (sv.y > -2) { this.ball.setLinearVelocity(Vec2(sv.x, -ss.v)); sp.cd = 12; this.events.push('boing'); }
    }
  }
  if (this.portCd > 0) this.portCd--;
  else if (this.lv.portals.length && !this.killed) {
    for (var pi = 0; pi < this.lv.portals.length && !this.portCd; pi++) {
      var pr = this.lv.portals[pi];
      for (var kk = 0; kk < 2; kk++) {
        var e = kk ? pr.b : pr.a, o = kk ? pr.a : pr.b;
        var tl = null; if (Math.hypot(this.bx - e.x, this.by - e.y) < 22 && (tl = this.tail())) {          // a ball that is still tied stays on this side
          var vv = this.ball.getLinearVelocity(), spd = Math.hypot(vv.x, vv.y), dyy = this.by - e.y;
          this.ball.setPosition(V(o.x + o.nx * 30, o.y + dyy)); this.ball.setLinearVelocity(Vec2(o.nx * spd, o.ny * spd)); this.ball.setAwake(true);
          for (var ti = 0; ti < tl.length; ti++) { var tb = tl[ti], tp = tb.getPosition(); tb.setPosition(V(tp.x * S + this.ball.getPosition().x * S - this.bx, tp.y * S + this.ball.getPosition().y * S - this.by)); tb.setLinearVelocity(Vec2(o.nx * spd, o.ny * spd)); tb.setAngularVelocity(0); }       // the rest of its rope comes along
          this.portCd = 18; this.events.push('port'); this.lastPort = { from: e, to: o, t: this.simT, ci: pr.ci };
          var np2 = this.ball.getPosition(); this.bx = np2.x * S; this.by = np2.y * S; break;
        }
      }
    }
  }
  if (this.gates.length) this.checkGates();
  var order = this.lv.order;
  for (var i = 0; i < this.stars.length; i++) {
    var s = this.stars[i];
    if (!s.got && Math.hypot(this.bx - s.x, this.by - s.y) < BALL_R + STAR_R) {
      if (order[this.next] === i) { s.got = true; this.next++; this.events.push('star'); }
      else if (!this.wrong) { this.wrong = true; this.events.push('wrong'); }
    }
  }
  if (this.next >= order.length) this.won = true;
  for (var k = this.strokes.length - 1; k >= 0; k--) { var sp = this.strokes[k].body.getPosition(); if (sp.y * S > this.h + 500 || sp.x * S < -400 || sp.x * S > this.w + 400) this.removeStroke(this.strokes[k]); }
  if (this.ropes.length) this.ropes.slice().forEach(function (rec) { if (rec.level) return; rec.links.forEach(function (b, k) { if (!b) return; var p = b.getPosition(); if (p.y * S > this.h + 500 || p.x * S < -400 || p.x * S > this.w + 400) this.cutLink(rec, k); }, this); if (!rec.links.some(Boolean)) this.destroyRope(rec); }, this);
};
/* press on the ball: +3 m/s along its velocity (toward the nearest star's side and up when almost at rest), at most every 15 steps. -> the push direction, or null while it cools down */
Sim.prototype.press = function () {
  if (this.simT - this.pressT < 15) return null;
  this.pressT = this.simT;
  var b = this.ball, v = b.getLinearVelocity(), sp = Math.hypot(v.x, v.y), dx, dy;
  if (sp > 0.5) { dx = v.x / sp; dy = v.y / sp; }
  else {
    var tgt = null, bd = 1e9; this.stars.forEach(function (s) { var d = Math.abs(s.x - this.bx); if (!s.got && d < bd) { bd = d; tgt = s; } }, this);
    dx = (tgt && tgt.x < this.bx ? -1 : 1) * 0.86; dy = -0.5;
  }
  var nvx = v.x + dx * 3, nvy = v.y + dy * 3, ns = Math.hypot(nvx, nvy);
  if (ns > 14) { nvx *= 14 / ns; nvy *= 14 / ns; }
  b.setLinearVelocity(Vec2(nvx, nvy)); b.setAwake(true);
  return [dx, dy];
};
/* one step of a plan (planner.js), done the way the page does it for the player: see "plan events" in planner.js */
Sim.prototype.apply = function (e) {
  if (e.type === 'stroke') return this.addStroke(e.raw);
  if (e.type === 'pin') { var np = this.usePin(e.x, e.y); return np === 'removed' ? null : np; }
  if (e.type === 'press') return this.press();
  if (e.type === 'cut') return this.cutRope();
  if (e.type === 'swipe') return this.cutAt(e.p, e.q).length > 0;
  if (e.type === 'erase') { var id = e.id, st = this.strokes.filter(function (q) { return q.id === id; })[0]; return st ? this.removeStroke(st) : false; }
  if (e.type === 'unpin') { var pin = this.nearestPin(e.x, e.y, 1); return pin ? this.removePin(pin) : false; }
  if (e.type === 'unrope') { var rope = this.ropes[e.i]; if (!rope || rope.level) return false; this.destroyRope(rope); return true; }
  return null;
};
Sim.prototype.dead = function () { return this.killed || this.by > this.h + 60 || this.by < -1500; };
function bstate(b) { var p = b.getPosition(), v = b.getLinearVelocity(); return { x: p.x * S, y: p.y * S, a: b.getAngle(), vx: v.x * S, vy: v.y * S, w: b.getAngularVelocity() }; }
function bset(b, s) { b.setPosition(V(s.x, s.y)); b.setAngle(s.a); b.setLinearVelocity(Vec2(s.vx / S, s.vy / S)); b.setAngularVelocity(s.w); b.setAwake(true); }
Sim.prototype.snapshot = function () {
  var self = this;
  var plat = this.platforms(), lp = function (e) { return e ? { x: e.lp.x, y: e.lp.y } : null; };
  var sa = function (a) { if (!a) return null; return { kind: a.kind, also: (a.also || []).map(function (q) { return q.id; }), sid: a.st ? a.st.id : 0, lx: a.lx, ly: a.ly, px: a.pin ? a.pin.x : 0, py: a.pin ? a.pin.y : 0 }; };
  return { next: this.next, simT: this.simT, ball: bstate(this.ball), rope: !!this.rope, won: this.won, portCd: this.portCd, pressT: this.pressT,
    ropes: this.ropes.map(function (r) { return { level: r.level, cut: r.cut, spec: r.level ? null : { P: r.spec.P, attA: sa(r.attA), attB: sa(r.attB), ends: [lp(r.endA), lp(r.endB)] }, links: r.links.map(function (b) { if (!b) return null; var s = bstate(b); s.I = b.m_I; return s; }) }; }),
    got: this.stars.map(function (s) { return s.got; }),
    props: this.props.map(function (p) { return bstate(p.body); }),
    rot: this.rotors.map(function (r) { return r.body.getAngle(); }), mov: this.movers.concat(this.rotors).map(function (o) { return (o.r ? o.body.getAngularVelocity() !== o.r.omega : o.off || !self.simT && self.ropes.length && roped(o.body)) ? bstate(o.body) : null; }), cd: this.springs.map(function (o) { return o.cd; }), killed: this.killed, gates: this.gates.map(function (o) { return o.open; }),
    pins: this.pins.map(function (p) { var q = self.pinPos(p); return { type: p.type, x: q[0], y: q[1], ob: p.ob.map(function (b) { return plat.indexOf(b); }), sids: p.sts.map(function (q) { return q.id; }), lks: p.lk.map(function (l) { return { ri: self.ropes.indexOf(l.rec), k: l.k }; }) }; }),
    strokes: this.strokes.map(function (st) { var o = bstate(st.body); o.geom = st.geom; o.id = st.id; o.color = st.color; o.seed = st.seed; return o; }) };
};
Sim.prototype.restore = function (snap) {
  var self = this;
  bset(this.ball, snap.ball); this.simT = snap.simT; this.next = snap.next || 0; this.portCd = snap.portCd || 0; this.pressT = snap.pressT == null ? -999 : snap.pressT;
  this.props.forEach(function (p, i) { if (snap.props[i]) bset(p.body, snap.props[i]); });
  (snap.rot || []).forEach(function (a, i) { if (self.rotors[i]) self.rotors[i].body.setAngle(a); });
  (snap.cd || []).forEach(function (c, i) { if (self.springs[i]) self.springs[i].cd = c; });
  if (this.movers.length) this.placeMovers(); (snap.mov || []).forEach(function (s, i) { var o = self.movers.concat(self.rotors)[i]; if (s && o) { bset(o.body, s); o.off = true; } });          // where a rope held them, and how fast
  // Pins are joined with exactly the bodies they held, everything standing where it stood: strokes, then pegs (rope ends may hang on them), ropes, hinges.
  function stroke(id) { return self.strokes.filter(function (q) { return q.id === id; })[0]; }
  function held(pp) { return pp.sids.map(stroke).filter(Boolean); }
  function links(pp) { return (pp.lks || []).map(function (l) { var rec = self.ropes[l.ri]; return rec && rec.links[l.k] ? { rec: rec, k: l.k } : null; }).filter(Boolean); }
  var plat = this.platforms(), pegs = [], order = [];
  snap.strokes.forEach(function (s) { self.addGeom(s.geom, { id: s.id, color: s.color, seed: s.seed }, s); });
  (snap.pins || []).forEach(function (pp, i) { if (pp.type === 'peg') pegs.push({ i: i, pp: pp, pin: order[i] = self._mkPin('peg', pp.x, pp.y, held(pp), []) }); });
  (snap.ropes || []).forEach(function (rs) {
    var rec;
    if (rs.level) { rec = self.ropes.filter(function (r) { return r.level; })[0]; if (!rec) return; if (rs.cut) { rec.cut = true; self.rope = null; } }
    else {
      var mk = function (a) {
        if (!a) return null; if (a.kind === 'static') return { kind: 'static' };
        if (a.kind === 'peg') { var pg = self.pins.filter(function (p) { return Math.hypot(p.x - a.px, p.y - a.py) < 1.5; })[0]; return pg ? { kind: 'peg', pin: pg } : null; }
        var st = stroke(a.sid); return st ? { kind: 'stroke', st: st, lx: a.lx, ly: a.ly, also: (a.also || []).map(stroke).filter(Boolean) } : null;
      };
      rec = self.addRope(null, null, mk(rs.spec.attA), mk(rs.spec.attB), rs.spec.P, rs.spec.ends); if (!rec) return;
    }
    rs.links.forEach(function (ls, k) { if (!rec.links[k]) return; if (ls) { bset(rec.links[k], ls); if (ls.I) { rec.links[k].m_I = ls.I; rec.links[k].m_invI = 1 / ls.I; } } else { try { self.world.destroyBody(rec.links[k]); } catch (e) {} rec.links[k] = null; rec.cut = true; } });
  });
  pegs.forEach(function (g) { links(g.pp).forEach(function (l) { g.pin.joints.push(hinge(self.world, g.pin.anchor, l.rec.links[l.k], {}, V(g.pin.x, g.pin.y))); g.pin.lk.push(l); }); });
  (snap.pins || []).forEach(function (pp, i) {
    if (pp.type === 'peg') return;
    var sts = held(pp), lks = links(pp), ob = (pp.ob || []).map(function (k) { return plat[k]; }).filter(Boolean);
    if (sts.length + lks.length + ob.length) order[i] = self._mkPin(pp.type, pp.x, pp.y, sts, lks, ob);
  });
  this.pins = order.filter(Boolean); this.knots(); this.ropes.forEach(function (rec) { if (!rec.level) self.thread(rec); });
  if (!snap.rope && this.rope) this.rope = null;
  this.stars.forEach(function (s, i) { s.got = !!snap.got[i]; });
  (snap.gates || []).forEach(function (open, i) { if (open) self.openGate(self.gates[i]); });
  var p = this.ball.getPosition(); this.bx = p.x * S; this.by = p.y * S;
  this.events = [];
};

window.DP = { ropeTune: ROPE_TUNE, setRopeDens: function (v, lv) { ROPE_DENS = v; if (lv !== undefined) ROPE_DENS_LEVEL = lv; }, STROKE_MAX: STROKE_MAX, W: W, H: H, S: S, BALL_R: BALL_R, STAR_R: STAR_R, MAXBODIES: MAXBODIES, Sim: Sim, makeGeom: makeGeom, pathLen: pathLen, mulberry32: mulberry32, hash2: hash2, r12: r12, V: V,
  distSeg: distSeg, inPoly: inPoly, decompose: decompose, area2: area2, rdp: rdp };
})();
