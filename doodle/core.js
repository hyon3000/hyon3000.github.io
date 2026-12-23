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
    b.setAngularVelocity(r.omega); return { body: b, r: r };
  });
  this.movers = (lv.movers || []).map(function (m) {
    var b = world.createBody({ type: 'kinematic', position: V(m.cx, m.cy) });
    b.createFixture({ shape: new planck.Box(m.hw / S, m.hh / S), friction: 0.9, restitution: 0 });
    return { body: b, m: m };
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
/* ---- ropes: chains of small boxes joined by revolute joints (own negative filter group, so a rope does not collide with itself) ---- */
var ROPE_SEG = 12, ROPE_CAP = 120, RSUB = 3, RVEL = 16, RPOS = 6, ROPE_DENS = 0.5, ROPE_DENS_LEVEL = 0.15;
var ROPE_TUNE = { sub: 3, vel: 16, pos: 6 };
Sim.prototype.buildChain = function (P, level) {
  var world = this.world, links = [], joints = [], gid = this.ropeGid++;
  for (var i = 0; i + 1 < P.length; i++) {
    var a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    var body = world.createBody({ type: 'dynamic', position: V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), angle: Math.atan2(b[1] - a[1], b[0] - a[0]), linearDamping: 0.12, angularDamping: 0.3, bullet: !level });
    body.createFixture({ shape: new planck.Box((len / 2 + 0.8) / S, 3.2 / S), density: level ? ROPE_DENS_LEVEL : ROPE_DENS, friction: 0.4, restitution: 0,   // ropes weigh a tenth of what they used to
      
      filterGroupIndex: level ? 0 : -gid, filterCategoryBits: level ? 2 : 1, filterMaskBits: level ? 0 : 0xFFFF });
    body.__hl = len / 2;
    links.push(body);
    if (i > 0) joints.push(world.createJoint(new planck.RevoluteJoint({}, links[i - 1], body, V(a[0], a[1]))));
  }
  return { links: links, joints: joints, gid: gid };
};
Sim.prototype.makeRope = function () {
  var r = this.lv.rope, N = Math.max(3, Math.ceil(r.len / ROPE_SEG)), P = [], bp = this.ball.getPosition(), bx = bp.x * S, by = bp.y * S;
  for (var i = 0; i <= N; i++) P.push([r.ax + (bx - r.ax) * i / N, r.ay + (by - r.ay) * i / N]);
  var ch = this.buildChain(P, true);
  this.world.createJoint(new planck.RevoluteJoint({}, this.groundBody, ch.links[0], V(r.ax, r.ay)));
  this.world.createJoint(new planck.RevoluteJoint({}, ch.links[N - 1], this.ball, V(bx, by)));
  var rec = { level: true, links: ch.links, ax: r.ax, ay: r.ay, spec: { P: P, level: true }, cut: false };
  this.rope = rec; this.ropes.push(rec);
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
  while (this.ropeSegCount() + N2 > ROPE_CAP) { var old = this.ropes.filter(function (r) { return !r.level; })[0]; if (!old) return null; this.destroyRope(old); this.events.push('toomanyropes'); }
  var ch = this.buildChain(P, false), rec = { level: false, links: ch.links, spec: { P: P, attA: attA || null, attB: attB || null }, attA: attA || null, attB: attB || null, cut: false };
  var ba = this.attachBody(attA), bb = this.attachBody(attB);
  function end(b, q, k) { return b ? { b: b, lp: ends && ends[k] ? Vec2(ends[k].x, ends[k].y) : b.getLocalPoint(V(q[0], q[1])) } : null; }
  function hang(e, link, q) { return new planck.RevoluteJoint({ localAnchorA: e.lp, localAnchorB: link.getLocalPoint(V(q[0], q[1])) }, e.b, link); }
  rec.endA = end(ba, P[0], 0); rec.endB = end(bb, P[N2], 1);
  [attA, attB].forEach(function (att) {                    // bodies a rope end is hung on (and the bodies pinned together with it) do not collide with that rope
    if (!att || att.kind !== 'stroke') return;
    [att.st].concat(att.also || []).forEach(function (st) { if (!st || this.strokes.indexOf(st) < 0) return; for (var f = st.body.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: -ch.gid, categoryBits: 1, maskBits: 0xFFFF }); }, this);
  }, this);
  if (ba) this.world.createJoint(hang(rec.endA, ch.links[0], P[0]));
  if (bb) this.world.createJoint(hang(rec.endB, ch.links[N2 - 1], P[N2]));
  this.capLoad(ba, rec); this.capLoad(bb, rec);
  if (ba && bb && ba !== bb) {                             // both ends hung: the rope can never be longer than its drawn length, however heavy the load (a plain chain of joints stretches)
    var tl = 0; for (var ri = 0; ri < N2; ri++) tl += Math.hypot(P[ri + 1][0] - P[ri][0], P[ri + 1][1] - P[ri][1]);
    this.world.createJoint(new planck.RopeJoint({ maxLength: tl / S, collideConnected: true, localAnchorA: rec.endA.lp, localAnchorB: rec.endB.lp }, ba, bb));
  }
  this.ropes.push(rec);
  if (ends) return rec;
  this.pins.forEach(function (p) {                         // pins on an object / rope hinge it with a new rope segment lying on the pin
    if (p.type !== 'hinge' || !p.b0) return;
    var pp = this.pinPos(p), best = -1, bd = 6;
    ch.links.forEach(function (b, k) { var e = this.linkEnds(b), d = distSeg(pp[0], pp[1], e[0], e[1]); if (d < bd) { bd = d; best = k; } }, this);
    if (best < 0) return;
    if ((attA && attA.kind === 'stroke' && p.sts.indexOf(attA.st) >= 0 && best === 0) || (attB && attB.kind === 'stroke' && p.sts.indexOf(attB.st) >= 0 && best === N2 - 1)) return;
    p.joints.push(this.world.createJoint(new planck.RevoluteJoint({}, p.b0, ch.links[best], V(pp[0], pp[1])))); p.lk.push({ rec: rec, k: best });
    this.limitRope(rec, best, p.b0, pp, p);
  }, this);
  this.pins.forEach(function (p) {                         // fixed pegs also catch rope segments lying on them
    if (p.type !== 'peg') return;
    var best = -1, bd = 6;
    ch.links.forEach(function (b, k) { var e = this.linkEnds(b), d = distSeg(p.x, p.y, e[0], e[1]); if (d < bd) { bd = d; best = k; } }, this);
    if (best < 0) return;
    if ((attA && attA.kind === 'peg' && attA.pin === p && best === 0) || (attB && attB.kind === 'peg' && attB.pin === p && best === N2 - 1)) return;
    p.joints.push(this.world.createJoint(new planck.RevoluteJoint({}, p.anchor, ch.links[best], V(p.x, p.y)))); p.lk.push({ rec: rec, k: best });
  }, this);
  return rec;
};
Sim.prototype.addRopePath = function (path, attA, attB) {   // the rope is as long as the drawn path and starts exactly along it
  var pts = [path[0]], cum = [0], total = 0, i;
  for (i = 1; i < path.length; i++) { var d = Math.hypot(path[i][0] - pts[pts.length - 1][0], path[i][1] - pts[pts.length - 1][1]); if (d < 0.5) continue; total += d; pts.push(path[i]); cum.push(total); }
  if (total < 14) return null;
  var sp = rdp(pts, 2), P = [sp[0].slice()];                      // keep the corners of the drawn line, split every edge into pieces <= ROPE_SEG
  for (i = 1; i < sp.length; i++) { var el = Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]), m = Math.max(1, Math.ceil(el / ROPE_SEG)); for (var q = 1; q <= m; q++) P.push([sp[i - 1][0] + (sp[i][0] - sp[i - 1][0]) * q / m, sp[i - 1][1] + (sp[i][1] - sp[i - 1][1]) * q / m]); }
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
Sim.prototype.cutRope = function () {                 // cut the level rope in the middle
  if (!this.rope) return false;
  var rec = this.rope; this.cutLink(rec, Math.floor(rec.links.length / 2)); this.ball.setAwake(true); return true;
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
    p.joints.push(this.world.createJoint(new planck.RevoluteJoint({}, p.b0, st.body, V(pp[0], pp[1])))); p.sts.push(st);
    p.lk.forEach(function (l) { this.limitRope(l.rec, l.k, st.body, pp, p); }, this);
  }, this);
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
Sim.prototype.projectRopes = function () {     // rope length is invariant: after each step every joint touching a rope link is pulled shut again (mass-weighted position projection)
  var js = [], j, it, i, MCAP = 1e9;
  var mOf = function (b) { return b.getMass(); };
  for (var l0 = this.ropes.length - 1; l0 >= 0 && MCAP === 1e9; l0--) { var lb = this.ropes[l0].links.filter(Boolean)[0]; if (lb) MCAP = lb.getMass() * 30; }       // heavy loads count as at most 30 rope links so the projection can actually pull them
  for (j = this.world.getJointList(); j; j = j.getNext()) {
    if (j.getType() !== 'revolute-joint') continue;
    var ba = j.getBodyA(), bb = j.getBodyB();
    if (ba.__hl === undefined && bb.__hl === undefined) continue;
    js.push(j);
  }
  for (it = 0; it < 12; it++) for (var ii = 0; ii < js.length; ii++) {
    i = (it & 1) ? js.length - 1 - ii : ii;
    var jt = js[i], A = jt.getBodyA(), B = jt.getBodyB(), pa = jt.getAnchorA(), pb = jt.getAnchorB();
    var dx = pb.x - pa.x, dy = pb.y - pa.y; if (dx * dx + dy * dy < 1e-10) continue;
    var wa = A.isDynamic() ? 1 / Math.min(mOf(A), MCAP) : 0, wb = B.isDynamic() ? 1 / Math.min(mOf(B), MCAP) : 0, ws = wa + wb; if (ws === 0) continue;
    if (wa) { var qa = A.getPosition(); A.setPosition(Vec2(qa.x + dx * wa / ws, qa.y + dy * wa / ws)); }
    if (wb) { var qb = B.getPosition(); B.setPosition(Vec2(qb.x - dx * wb / ws, qb.y - dy * wb / ws)); }
  }
  var linkOf = function (body) { for (var q = 0; q < this.ropes.length; q++) { var k = this.ropes[q].links.indexOf(body); if (k >= 0) return { rec: this.ropes[q], k: k }; } return null; }.bind(this);
  var snapChain = function (rec, k0, dx, dy) {       // move link k0 by (dx, dy), then re-attach every link on both sides of it, one after the other
    var b = rec.links[k0], q = b.getPosition(), e, d, n = rec.links.length, j;
    b.setPosition(Vec2(q.x + dx / S, q.y + dy / S));
    for (j = k0 + 1; j < n; j++) { var bj = rec.links[j], bp = rec.links[j - 1]; if (!bj || !bp) break; e = this.linkEnds(bp); var e2 = this.linkEnds(bj); d = [e[1][0] - e2[0][0], e[1][1] - e2[0][1]]; var pj = bj.getPosition(); bj.setPosition(Vec2(pj.x + d[0] / S, pj.y + d[1] / S)); }
    for (j = k0 - 1; j >= 0; j--) { var bk = rec.links[j], bn = rec.links[j + 1]; if (!bk || !bn) break; e = this.linkEnds(bn); var e3 = this.linkEnds(bk); d = [e[0][0] - e3[1][0], e[0][1] - e3[1][1]]; var pk = bk.getPosition(); bk.setPosition(Vec2(pk.x + d[0] / S, pk.y + d[1] / S)); }
  }.bind(this);
  // exact pass: walk each rope from an anchored end and snap every link to the end of the previous one (the chain can then never be longer than the drawn rope);
  // a rope held at both ends is swept back and forth (FABRIK style) until both ends sit on their anchors
  var grp = function (b) { var f = b.getFixtureList(); return f ? f.getFilterGroupIndex() : 0; };
  var pushOut = function (x, y, g, margin, skip, cn) {          // how far (px) a rope sample at (x, y) has to move to get out of solid drawn objects, or null
    var res = null, self = this, wp = Vec2(x / S, y / S), r = (margin + 2) / S;
    this.world.queryAABB(new planck.AABB(Vec2(wp.x - r, wp.y - r), Vec2(wp.x + r, wp.y + r)), function (fx) {
      var B = fx.getBody(); if (fx.isSensor() || B.__hl !== undefined || B === self.ball || (g < 0 && grp(B) === g) || (skip && skip.indexOf(B) >= 0)) return true;
      var sh = fx.getShape(), ty = sh.getType(), lp = B.getLocalPoint(wp), nx = 0, ny = 0, dep = 0;
      if (ty === 'polygon') {
        var best = -1e9, bi = -1; for (var i = 0; i < sh.m_count; i++) { var vv = sh.m_vertices[i], nn = sh.m_normals[i], sd = nn.x * (lp.x - vv.x) + nn.y * (lp.y - vv.y); if (sd > best) { best = sd; bi = i; } }
        if (best < margin / S) {
          nx = sh.m_normals[bi].x; ny = sh.m_normals[bi].y; dep = margin / S - best;
          var side = cn && cn.filter(function (q) { return q.b === B; })[0];       // the side the link really touched this step (the nearest face can be the wrong, far one when it is buried)
          if (side) {
            var dl2 = B.getLocalVector(Vec2(side.x, side.y)), tt = 1e9;
            for (var i2 = 0; i2 < sh.m_count; i2++) { var dn = sh.m_normals[i2].x * dl2.x + sh.m_normals[i2].y * dl2.y; if (dn > 1e-6) { var vv2 = sh.m_vertices[i2], s2 = sh.m_normals[i2].x * (lp.x - vv2.x) + sh.m_normals[i2].y * (lp.y - vv2.y); tt = Math.min(tt, (margin / S - s2) / dn); } }
            if (tt < 1e8 && tt > 0) { var wres = { x: side.x, y: side.y, d: Math.min(tt * S, 40) }; if (!res || wres.d > res.d) res = wres; return true; }
          }
        } else return true;
      } else if (ty === 'circle') {
        var dx = lp.x - sh.m_p.x, dy = lp.y - sh.m_p.y, dl = Math.hypot(dx, dy), rr = sh.m_radius + margin / S;
        if (dl < rr) { if (dl < 1e-9) { nx = 0; ny = -1; } else { nx = dx / dl; ny = dy / dl; } dep = rr - dl; } else return true;
      } else return true;
      var wn = B.getWorldVector(Vec2(nx, ny)); if (!res || dep * S > res.d) res = { x: wn.x, y: wn.y, d: Math.min(dep * S, 40) };
      return true;
    });
    return res;
  }.bind(this);
  var contactsOf = function (b) {                     // touching contacts of a rope link, as directions pointing out of the other body
    var r = null;
    for (var ce = b.getContactList(); ce; ce = ce.next) {
      var c = ce.contact; if (!c.isTouching() || ce.other.__hl !== undefined || ce.other === this.ball) continue;
      var wm = c.getWorldManifold(null); if (!wm) continue; var sg = c.getFixtureA().getBody() === b ? -1 : 1;
      (r = r || []).push({ b: ce.other, x: wm.normal.x * sg, y: wm.normal.y * sg });
    }
    return r;
  }.bind(this);
  var sweep = function (rec, lead) {                // FABRIK step: every link keeps its length, is pulled onto the previous joint and turns towards where its other end used to be
    var n = rec.links.length, end = lead === 0 ? rec.endA : rec.endB, w = end.b.getWorldPoint(end.lp), tx = w.x * S, ty = w.y * S, k, b, e;
    for (var s = 0; s < n; s++) {
      k = lead === 0 ? s : n - 1 - s; b = rec.links[k]; if (!b) break;
      e = this.linkEnds(b); var old = lead === 0 ? e[1] : e[0], len = b.__hl * 2, dx = old[0] - tx, dy = old[1] - ty, dl = Math.hypot(dx, dy);
      if (dl < 1e-6) { var ag = b.getAngle(); dx = Math.cos(ag) * (lead === 0 ? 1 : -1); dy = Math.sin(ag) * (lead === 0 ? 1 : -1); dl = 1; }
      var ux = dx / dl, uy = dy / dl, fx = tx + ux * len, fy = ty + uy * len;       // far end of this link
      var gp = grp(b), cn = contactsOf(b), po = pushOut(fx, fy, gp, 3, rec.hung, cn), pm = pushOut((tx + fx) / 2, (ty + fy) / 2, gp, 3, rec.hung, cn);       // the link must not end up inside an object: bend it around instead
      if (po || pm) {
        var px2 = fx + (po ? po.x * po.d : 0) + (pm ? pm.x * pm.d * 2 : 0), py2 = fy + (po ? po.y * po.d : 0) + (pm ? pm.y * pm.d * 2 : 0), pl = Math.hypot(px2 - tx, py2 - ty) || 1;
        ux = (px2 - tx) / pl; uy = (py2 - ty) / pl; fx = tx + ux * len; fy = ty + uy * len;
      }
      if (b.isDynamic()) {
        var a0 = lead === 0 ? [tx, ty] : [fx, fy], a1 = lead === 0 ? [fx, fy] : [tx, ty];
        b.setTransform(Vec2((a0[0] + a1[0]) / 2 / S, (a0[1] + a1[1]) / 2 / S), Math.atan2(a1[1] - a0[1], a1[0] - a0[0]));
      }
      tx = fx; ty = fy;
    }
  }.bind(this);
  this.ropes.forEach(function (rec) {
    if (rec.level) return;
    rec.hung = [];                                    // bodies jointed to this rope (hung on it, pinned to it) are not obstacles for it
    rec.links.forEach(function (lb) { if (!lb) return; for (var je = lb.getJointList(); je; je = je.next) if (je.other.__hl === undefined && rec.hung.indexOf(je.other) < 0) rec.hung.push(je.other); });
    if (rec.endA && rec.endB) { for (var fi = 0; fi < 14; fi++) { sweep(rec, 1); sweep(rec, 0); } }
    else if (rec.endA) sweep(rec, 0);
    else if (rec.endB) sweep(rec, 1);
  }, this);
  this.pins.forEach(function (p) {                  // pegs (fixed to the world) that hold a rope link, e.g. a rope laid over a peg: the pegged link stays put and the chain follows
    if (p.type !== 'peg' || !p.anchor) return;
    p.joints.forEach(function (jt) {
      var B = jt.getBodyB(); if (B.__hl === undefined) return; var lo = linkOf(B); if (!lo) return;
      var pa = jt.getAnchorA(), pb = jt.getAnchorB(), dx = (pa.x - pb.x) * S, dy = (pa.y - pb.y) * S;
      if (dx * dx + dy * dy > 1e-8) snapChain(lo.rec, lo.k, dx, dy);
    });
  }, this);
  this.pins.forEach(function (p) {                  // a pin fixed to the world (a pulley's axle) must not give way under the rope's pull
    if (p.type !== 'peg' || !p.anchor) return;
    p.joints.forEach(function (jt) {
      var B = jt.getBodyB(); if (B.__hl !== undefined || !B.isDynamic()) return;
      var pa = jt.getAnchorA(), pb = jt.getAnchorB(), dx = pa.x - pb.x, dy = pa.y - pb.y;
      if (dx * dx + dy * dy > 1e-10) { var q = B.getPosition(); B.setPosition(Vec2(q.x + dx, q.y + dy)); }
    });
  }, this);
  for (var jx = this.world.getJointList(); jx; jx = jx.getNext()) {       // last: whatever is hinged to a rope link (a heavy crate on the rope) follows the rope
    if (jx.getType() !== 'revolute-joint') continue;
    var JA = jx.getBodyA(), JB = jx.getBodyB(), la = JA.__hl !== undefined, lb = JB.__hl !== undefined; if (la === lb) continue;
    var ob = la ? JB : JA; if (!ob.isDynamic()) continue;
    var ja = jx.getAnchorA(), jb = jx.getAnchorB(), sx = la ? ja.x - jb.x : jb.x - ja.x, sy = la ? ja.y - jb.y : jb.y - ja.y;
    if (sx * sx + sy * sy > 1e-10) { var op = ob.getPosition(); ob.setPosition(Vec2(op.x + sx, op.y + sy)); }
  }
};
Sim.prototype.capLoad = function (body, rec) {      // a body hung on a rope counts as at most 40 rope links: huge mass ratios make a chain of joints stretch
  return;      // (disabled: capping the mass of hung bodies destroys mass ratios, which pulley / scale puzzles depend on)
  if (!body || !body.isDynamic() || body.__hl !== undefined || body.__capped) return;
  var lb = rec && rec.links.filter(Boolean)[0]; if (!lb) return;
  var cap = lb.getMass() * 40, m = body.getMass(); if (m <= cap) return;
  var md = { mass: cap, center: body.getLocalCenter(), I: body.getInertia() * cap / m }; body.setMassData(md); body.__capped = true;
};
Sim.prototype.limitRope = function (rec, k, body, pt, pin) {
  this.capLoad(body, rec);   // a body hinged to link k of a rope that is hung at an end: it can never be farther from that end than the rope up to link k is long
  if (!rec || !rec.links || !body || rec.links.indexOf(body) >= 0) return;
  [['endA', 0], ['endB', 1]].forEach(function (e) {
    var end = rec[e[0]]; if (!end || !end.b || end.b === body) return;
    var len = 0, ok = true, i, n = rec.links.length;
    if (e[1] === 0) { for (i = 0; i <= k; i++) { if (!rec.links[i]) { ok = false; break; } len += rec.links[i].__hl * 2; } }
    else { for (i = k; i < n; i++) { if (!rec.links[i]) { ok = false; break; } len += rec.links[i].__hl * 2; } }
    if (!ok) return;
    var j = this.world.createJoint(new planck.RopeJoint({ maxLength: len / S, collideConnected: true, localAnchorA: end.lp, localAnchorB: body.getLocalPoint(V(pt[0], pt[1])) }, end.b, body));
    if (pin) pin.joints.push(j);
  }, this);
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
    for (i = 1; i < bodies.length; i++) pin.joints.push(world.createJoint(new planck.RevoluteJoint({}, b0, bodies[i], V(x, y))));
  } else {
    pin.anchor = world.createBody({ type: 'static', position: V(x, y) });
    bodies.forEach(function (b) { pin.joints.push(world.createJoint(new planck.RevoluteJoint({}, pin.anchor, b, V(x, y)))); });
  }
  if (pin.lk.length) { var self = this; pin.lk.forEach(function (l) { pin.sts.forEach(function (st) { self.limitRope(l.rec, l.k, st.body, [x, y], pin); }); }); }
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
  return true;
};
Sim.prototype.pinsPrune = function () {               // drop references to dead bodies; remove pins that cannot hold anything any more
  var self = this;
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
Sim.prototype.placeMovers = function () {         // movers follow a closed-form path of the sim clock, so snapshots / replays stay exact
  var t = this.simT / 60;
  this.movers.forEach(function (o) {
    var m = o.m, s = Math.sin(m.w * t + m.ph), c = Math.cos(m.w * t + m.ph);
    o.body.setPosition(V(m.cx + m.ax * s, m.cy + m.ay * s)); o.body.setLinearVelocity(Vec2(m.ax * m.w * c / S, m.ay * m.w * c / S));
  });
};
Sim.prototype.kill = function () { if (this.killed) return; this.killed = true; this.events.push('ouch'); this.ball.setLinearVelocity(Vec2(0, 0)); this.ball.setActive(false); };
Sim.prototype.step = function () {
  if (this.movers.length) this.placeMovers();
  if (this.lv.jets.length) this.applyJets();
  if (this.lv.boosts.length && !this.killed) {
    var bp0 = this.ball.getPosition(), m0 = this.ball.getMass();
    for (var bi = 0; bi < this.lv.boosts.length; bi++) { var bz = this.lv.boosts[bi], px = bp0.x * S, py = bp0.y * S; if (px > bz.x0 && px < bz.x1 && py > bz.y0 && py < bz.y1) this.ball.applyForceToCenter(Vec2(m0 * bz.ax, m0 * bz.ay), true); }
  }
  if (this.ropeSegCount() > 0) { var nsub = ROPE_TUNE.sub; for (var si = 0; si < nsub; si++) this.world.step(1 / 60 / nsub, ROPE_TUNE.vel, ROPE_TUNE.pos); }       // drawn ropes: sub-steps + more solver iterations keep the chain from stretching under a heavy load
  else this.world.step(1 / 60, 8, 3);
  if (this.ropeSegCount() > 0) this.projectRopes();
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
      var mo = this.movers[mi2]; if (!mo.m.deadly) continue;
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
        if (Math.hypot(this.bx - e.x, this.by - e.y) < 22) {
          var vv = this.ball.getLinearVelocity(), spd = Math.hypot(vv.x, vv.y), dyy = this.by - e.y;
          this.ball.setPosition(V(o.x + o.nx * 30, o.y + dyy)); this.ball.setLinearVelocity(Vec2(o.nx * spd, o.ny * spd)); this.ball.setAwake(true);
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
    ropes: this.ropes.map(function (r) { return { level: r.level, cut: r.cut, spec: r.level ? null : { P: r.spec.P, attA: sa(r.attA), attB: sa(r.attB), ends: [lp(r.endA), lp(r.endB)] }, links: r.links.map(function (b) { return b ? bstate(b) : null; }) }; }),
    got: this.stars.map(function (s) { return s.got; }),
    props: this.props.map(function (p) { return bstate(p.body); }),
    rot: this.rotors.map(function (r) { return r.body.getAngle(); }), cd: this.springs.map(function (o) { return o.cd; }), killed: this.killed, gates: this.gates.map(function (o) { return o.open; }),
    pins: this.pins.map(function (p) { var q = self.pinPos(p); return { type: p.type, x: q[0], y: q[1], ob: p.ob.map(function (b) { return plat.indexOf(b); }), sids: p.sts.map(function (q) { return q.id; }), lks: p.lk.map(function (l) { return { ri: self.ropes.indexOf(l.rec), k: l.k }; }) }; }),
    strokes: this.strokes.map(function (st) { var o = bstate(st.body); o.geom = st.geom; o.id = st.id; o.color = st.color; o.seed = st.seed; return o; }) };
};
Sim.prototype.restore = function (snap) {
  var self = this;
  bset(this.ball, snap.ball); this.simT = snap.simT; this.next = snap.next || 0; this.portCd = snap.portCd || 0; this.pressT = snap.pressT == null ? -999 : snap.pressT;
  this.props.forEach(function (p, i) { if (snap.props[i]) bset(p.body, snap.props[i]); });
  (snap.rot || []).forEach(function (a, i) { if (self.rotors[i]) self.rotors[i].body.setAngle(a); });
  (snap.cd || []).forEach(function (c, i) { if (self.springs[i]) self.springs[i].cd = c; });
  if (this.movers.length) this.placeMovers();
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
    rs.links.forEach(function (ls, k) { if (!rec.links[k]) return; if (ls) bset(rec.links[k], ls); else { try { self.world.destroyBody(rec.links[k]); } catch (e) {} rec.links[k] = null; rec.cut = true; } });
  });
  pegs.forEach(function (g) { links(g.pp).forEach(function (l) { g.pin.joints.push(self.world.createJoint(new planck.RevoluteJoint({}, g.pin.anchor, l.rec.links[l.k], V(g.pin.x, g.pin.y)))); g.pin.lk.push(l); }); });
  (snap.pins || []).forEach(function (pp, i) {
    if (pp.type === 'peg') return;
    var sts = held(pp), lks = links(pp), ob = (pp.ob || []).map(function (k) { return plat[k]; }).filter(Boolean);
    if (sts.length + lks.length + ob.length) order[i] = self._mkPin(pp.type, pp.x, pp.y, sts, lks, ob);
  });
  this.pins = order.filter(Boolean);
  if (!snap.rope && this.rope) this.rope = null;
  this.stars.forEach(function (s, i) { s.got = !!snap.got[i]; });
  (snap.gates || []).forEach(function (open, i) { if (open) self.openGate(self.gates[i]); });
  var p = this.ball.getPosition(); this.bx = p.x * S; this.by = p.y * S;
  this.events = [];
};

window.DP = { ropeTune: ROPE_TUNE, setRopeDens: function (v, lv) { ROPE_DENS = v; if (lv !== undefined) ROPE_DENS_LEVEL = lv; }, STROKE_MAX: STROKE_MAX, W: W, H: H, S: S, BALL_R: BALL_R, STAR_R: STAR_R, MAXBODIES: MAXBODIES, Sim: Sim, makeGeom: makeGeom, pathLen: pathLen, mulberry32: mulberry32, hash2: hash2, r12: r12, V: V,
  distSeg: distSeg, inPoly: inPoly, decompose: decompose, area2: area2, rdp: rdp };
})();
