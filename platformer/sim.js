// File role: the whole game rules as a pure, deterministic simulation. newState(L, opts) builds a state from a level,
// clone(st) copies it cheaply (the planner branches a lot) and step(st, inputMask) advances exactly one 60 Hz frame.
// Same level + same input sequence => same result: no Math.random / time here, only rng()/hash() seeded by the level.
// Input mask bits are in IN (L R Jump Run Down Up Spin). World = tile grid (T ids, SOL = solid lookup) + movers,
// enemies (E types, updEnemy/updBoss), items, projectiles and theme hazards (hzStep). Exported as root.PF at the bottom.
// Shape World - deterministic simulation (physics, entities, power-ups, bosses). No DOM: the same code runs in the game,
// in the auto-play planner, in the level validator and in the headless tests.
(function (root) {
'use strict';
// Tile size in px, default row count, and the visible viewport in px.
var TS = 16, ROWS = 14, VW = 400, VH = 224;
// Tile ids used in L.tiles (one number per cell, column-major: c * rows + r).
var T = { AIR: 0, SOLID: 1, BRICK: 2, QC: 3, QP: 4, USED: 5, SPIKE: 6, VINE: 7, SPRING: 8, WATER: 9, CONVL: 10, CONVR: 11, SLR: 12, SLL: 13, LAVA: 14, CANL: 15, CANR: 16, STUMP: 17, PSW: 18, RING: 19, QS: 20, QM: 21, CURL: 22, CURR: 23, CURU: 24, GATE: 25, BRIDGE: 26, SWITCH: 27, SWUSED: 28, WLEVEL: 29, DOOR: 30, TELE: 31, LAUNCH: 32, ICE: 33, MUD: 34, FIRE: 35, NARROW: 36, CRACK: 37, POUND: 38, POISON: 39, SLP: 40 };   // SLP: a free-angle slope cell (30 / 15 / 60 / 75 degrees): its surface segment lives in L.slp[c * rows + r] = [xa, ya, xb, yb] in cell pixels   // POISON: purple water - a powered hero loses the power and survives 3 seconds in it (a star: until the star ends), an unpowered one dies at once   // POUND: a heavy slab that only a big hero's ground pound (Down in the air) breaks   // NARROW: a mouse-hole wall, open only while the hero is mini; CRACK: a cracked wall that a kicked shell or a fireball breaks
// Solid lookup indexed by tile id: 1 = blocks the hero and enemies. Slopes, water, vines, spikes, lava are NOT solid (handled separately).
var SOL = [0, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0];
// Water-like tiles (water, poison-type water, currents): swimming physics and the air meter apply inside them.
function isW(t) { return t === 9 || t === 39 || (t >= 22 && t <= 24); }
// Fire jets / lasers blink on a fixed period; the per-column offset (c * 17) desynchronises neighbouring jets.
function fireOn(f, c) { return ((f + c * 17) % 130) < 55; }   // timed fire jet / laser at column c
// Input mask bits passed to step().
var IN = { L: 1, R: 2, J: 4, RUN: 8, DN: 16, UP: 32, SPIN: 64 };
// Hero physics constants (px per frame, 60 fps): walk / run / P-meter speed, accelerations, jump, gravity up / cut / down, timers.
var P = { WALK: 1.4, RUN: 2.2, PRUN: 2.75, PMAX: 64, ACCG: 0.12, ACCA: 0.07, FRIC: 0.14, JUMP: -6.3, JRUN: 0.5, GUP: 0.28, GCUT: 0.7, GDN: 0.55, MAXFALL: 7.5,
          COY: 6, JBUF: 9, CORN: 4, APEX: 1.2, APEXK: 0.6, APEXA: 1.6, FAST: 9.5, FASTG: 0.25, LANDK: 0.8, PW: 12, SH: 14, BH: 24, INV: 100, ACTIVE: 340, STAR: 600, POIS: 180 };
// Enemy type ids (e.t). Types >= 9 are only simulated near the hero (see P.ACTIVE in updEnemy).
var E = { WALKER: 0, SPIKY: 1, FLYER: 2, BEETLE: 3, BULLET: 4, CRUSH: 5, GHOST: 6, PLANT: 7, BOSS: 8, SWIM: 9, CHASER: 10, FMINE: 11, WHALE: 12, JELLY: 13, CLAM: 14, SWOOP: 15, FLOCK: 16, BALLOON: 17, SHOOTER: 18, BIRD: 19, SPARK: 20, LEAPFISH: 21, EMBER: 22, ROLL: 23, SQUID: 24, STRIDER: 25, PUFFER: 26, EEL: 27, BIGBALL: 28, THROWER: 29, FLOUNDER: 30, GULL: 31, LANDMINE: 42, PILLBUG: 32, HOPPER: 33, MOLE: 34, SHIELDER: 35, BOMBBUG: 36, BAT: 37, STORMCLOUD: 38, HORNET: 39, BOMBER: 40, SPIDER: 41 };   // LEAPFISH: leaps out of water / poison (killable); EMBER: leaps out of lava (fire-proof, cannot be stomped)
// Air meter (frames) while swimming; when it runs out the hero takes drown damage periodically.
var AIRMAX = 900;
// Common period (frames) after which every periodic mover pattern repeats.
var MV_PERIOD = 1440;

// Small seeded PRNG (mulberry32 style) returning floats in [0, 1).
function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Stateless integer hash: lets hazards pick 'random' values from (seed, id, frame) with no mutable RNG state, so look-ahead stays deterministic.
function hash(a, b, c) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }
// Triangle wave in [-1, 1] with period 1: constant-speed back-and-forth motion (swimmers, patrols).
function tri(u) { var q = u - Math.floor(u); return q < 0.5 ? 4 * q - 1 : 3 - 4 * q; }

// ------------------------------------------------------------------ platforms (kind 0 horizontal, 1 vertical, 2 orbit, 3 falling)
// Kind 4 (blinking) platforms are solid only during part of their cycle; every other kind is always on.
function movOn(st, i, f) { var m = st.L.movers[i]; if (m.kind !== 4) return true; return ((f + Math.round(m.ph / 6.283185 * m.per)) % m.per) < m.per * 0.62; }
// Platform position at frame f per kind (sine paths, orbit, rail-steered, lifts, wrapping conveyor, falling).
function movPos(st, i, f) {
  var m = st.L.movers[i], k = m.kind | 0, a = 6.283185307 * f / m.per + m.ph;
  if (k === 0) return { x: m.cx + m.amp * Math.sin(a) - m.w / 2, y: m.y };
  if (k === 1) return { x: m.cx - m.w / 2, y: m.y + m.amp * Math.sin(a) };
  if (k === 2) return { x: m.cx + m.amp * Math.cos(a) - m.w / 2, y: m.y + m.amp * Math.sin(a) };
  if (k === 15) { var u15 = Math.max(-1, Math.min(1, tri(f / m.per + m.ph / 6.283185) * 1.7)); return { x: m.cx + m.amp * u15 - m.w / 2, y: m.y }; }   // stone slider: glides across and rests a moment at both ends
  if (k === 16) { var u16 = Math.max(-1, Math.min(1, tri(f / m.per + m.ph / 6.283185) * 1.7)); return { x: m.cx - m.w / 2, y: m.y + m.amp * u16 }; }   // stone lift: the same, vertically
  if (k === 17) { var th17 = (m.swing || 1.0) * Math.sin(a); return { x: m.cx + m.len * Math.sin(th17) - m.w / 2, y: m.y - m.len * (1 - Math.cos(th17)) }; }   // pendulum plank: hangs from (cx, y - len) and swings
  if (k === 18) { var P18 = 2 * (m.wd + m.ht), s18 = (((f / m.per + m.ph / 6.283185) % 1) + 1) % 1 * P18, x18, y18;   // rail loop: a pad that circles a rectangle at constant speed
    if (s18 < m.wd) { x18 = s18; y18 = 0; } else if (s18 < m.wd + m.ht) { x18 = m.wd; y18 = s18 - m.wd; } else if (s18 < 2 * m.wd + m.ht) { x18 = m.wd - (s18 - m.wd - m.ht); y18 = m.ht; } else { x18 = 0; y18 = m.ht - (s18 - 2 * m.wd - m.ht); }
    return { x: m.cx - m.wd / 2 + x18 - m.w / 2, y: m.y + y18 }; }
  if (k === 19) { var u19 = ((m.sp * f + m.ph) % m.span + m.span) % m.span; return { x: m.x0 + u19 - m.w / 2, y: m.y }; }   // drifting raft: always moves one way and wraps round
  if (k === 4) return { x: m.cx - m.w / 2, y: m.y };
  if (k === 5) return { x: m.cx + st.mo[i].ox - m.w / 2, y: m.y };                                   // green block: slides along its rail while the hero stands on it and steers
  if (k === 6 || k === 9 || k === 10 || k === 12) return { x: m.cx - m.w / 2, y: m.y + st.mo[i].off };   // lift (steered) / sinking / rising / see-saw end
  if (k === 8 || k === 14) return { x: m.cx - m.w / 2, y: m.y };                                                  // bounce mushroom
  if (k === 13) { var sp = m.span || 480, yy = ((m.y + (m.dir || -1) * m.sp * f + m.ph * 100) % sp + sp) % sp; return { x: m.cx - m.w / 2, y: m.y0 + yy }; }   // endless conveyor: wraps around
  return { x: m.cx - m.w / 2, y: m.y + st.mo[i].off };
}

// ------------------------------------------------------------------ state
// rotating hazards: a spiked ball on a chain (n = 1, big ball at the end) or a fire bar (n small balls along the arm); swing = pendulum instead of a full turn
function maceBalls(m, f) {
  var a = m.swing ? m.swing * Math.sin(6.283185307 * f / m.per + m.ph) + 1.5708 : (m.dir || 1) * 6.283185307 * f / m.per + m.ph, out = [], n = m.n || 1;
  for (var k = 1; k <= n; k++) { var d = n === 1 ? m.len : m.len * k / n; out.push({ x: m.cx + d * Math.cos(a), y: m.cy + d * Math.sin(a), r: n === 1 ? 8 : 4.5 }); }
  return out;
}
var EMPTY = new Map();
// Build the initial state: hero (from checkpoint if o.cp), items, movers and fresh copies of the level's enemies
// (enemies near the checkpoint are skipped when starting there; bosses are always kept). o.* are test / validation overrides.
function newState(L, o) {
  o = o || {};
  var s = o.cp ? L.cp : L.start;
  var st = { L: L, f: 0, mod: EMPTY, score: 0, coins: 0, t: Math.round(L.time * 60), cp: o.cp ? 1 : 0, ev: o.rec ? [] : null, noEn: !!o.noEn, noPM: !!o.noPM, sw: 0, sc: 0, boss: 0, tape: 0,
    p: { x: s.x, y: s.y, vx: 0, vy: 0, w: P.PW, h: P.SH, big: false, pw: 0, ground: true, coy: 0, jbuf: 0, jheld: false, sprev: false, rprev: true, face: 1, inv: 0, dead: false, won: false, mv: -1, anim: 0, why: '',
      pm: 0, spin: 0, star: 0, mount: 0, mini: 0, fin: 0, wing: 0, climb: false, carry: -1, swim: false, fbc: 0, air: AIRMAX, wasW: false, dtick: 0, tcd: 0, rope: null, rcd: 0, rci: -1 },
    en: [], it: [], fb: [], ep: [], hz: [], cg: new Uint8Array(L.coins.length), sg: new Uint8Array((L.special || []).length), pk: new Uint8Array((L.pockets || []).length), mo: [], sb: 0, kb: 0, kg: new Uint8Array((L.keys || []).length), dg: new Uint8Array((L.doors || []).length), sg2: new Uint8Array((L.switches || []).length), tc: 0, stage: 0, cr: 0 };
  if (L.items) for (var ii = 0; ii < L.items.length; ii++) st.it.push({ k: L.items[ii].k, x: L.items[ii].x, y: L.items[ii].y, w: 12, h: 12, vx: 0, vy: 0, em: 0, alive: true, ground: false });
  if (L.egg && !o.mount) st.it.push({ k: 4, x: L.egg.x, y: L.egg.y, w: 12, h: 12, vx: 0, vy: 0, em: 0, alive: true, ground: false });
  if (o.pw) { setPw(st.p, o.pw); } if (o.mount) st.p.mount = 1;
  if (o.mini) setMini(st.p); if (o.fin) st.p.fin = o.fin; if (o.wing) st.p.wing = o.wing;
  if ((st.p.wing || st.p.fin || st.p.mount) && st.p.pw === 0) setPw(st.p, 1);   // flying / swimming / riding heroes are never small
  if (L.entry === 'mini') setMini(st.p); else if (L.entry === 'big') setPw(st.p, 1); else if (L.entry === 'fire') setPw(st.p, 2); else if (L.entry === 'snow') setPw(st.p, 5);   // validation only: the power the hero carries into a segment
  for (var i = 0; i < L.movers.length; i++) st.mo.push({ off: L.movers[i].off0 || 0, vy: 0, s: 0, t: 0, ox: L.movers[i].ox0 || 0 });
  if (!o.noEn) for (i = 0; i < L.enemies.length; i++) { var d = L.enemies[i];
    if (o.cp && d.t !== E.BOSS && d.x < L.cp.x + 120 && d.x > L.cp.x - 120 && (L.cp.stage === undefined || Math.abs(d.y - L.cp.y) < 140)) continue;
    var e = {}; for (var k in d) e[k] = d[k];
    e.vx = 0; e.vy = 0; e.alive = true; e.dt = 0; e.ground = false; e.sh = 0; e.kg = 0; e.s = 0; e.tm = 0; e.inv = 0; if (e.dir === undefined) e.dir = -1;
    if (e.t === E.BOSS) { e.hp = 3; st.boss++; }
    st.en.push(e); }
  if (o.cp && L.cp.stage !== undefined) { st.stage = L.cp.stage; st.cr = L.cp.cr | 0; }   // chain castles: resume the route at the checkpoint ledge
  if (L.house) st.boss = 1;   // gamble house: the exit stays locked until one box is opened
  return st;
}
// ---- rope swings (jungle look): a rope hangs from a pivot above a wide pit; the hero grabs it in the air (Up), swings as a damped pendulum and releases with Jump / Down.
// th'' = -(G/len) sin th - C w + PUSH dir / len: the natural frequency depends on the length, so only pumping (Left/Right) in rhythm with the swing builds amplitude.
var ROPE = { G: 0.25, C: 0.003, PUSH: 0.02, GRAB: 9, CD: 20, MAXTH: 1.5, HAND: 4 };
function ropeAng0(r, f) { return 0.12 * Math.sin(f * Math.sqrt(ROPE.G / r.len)); }   // an idle rope sways gently (grab test + drawing)
function ropeRelease(st, p, jump) {
  var r = p.rope; p.vx = Math.max(-7, Math.min(7, r.L * r.w * Math.cos(r.th))); p.vy = Math.max(-7, Math.min(7.5, -r.L * r.w * Math.sin(r.th) - 1));
  p.rci = r.i; p.rcd = ROPE.CD; p.rope = null; p.ground = false; p.mv = -1; p.coy = 0; p.jbuf = 0; p.jheld = !!jump; if (Math.abs(p.vx) > 0.3) p.face = p.vx > 0 ? 1 : -1;
}
// one frame of rope logic: returns true while the hero hangs on a rope (the normal movement is skipped then)
function ropeStep(st, p, up, down, dir, jEdge, jump) {
  var rs = st.L.ropes, r, i;
  if (p.rcd > 0) p.rcd--;
  if (p.rope) {
    r = p.rope; var rp = rs[r.i];
    if (jEdge || down) { ropeRelease(st, p, jump); return false; }
    r.w += -(ROPE.G / r.L) * Math.sin(r.th) - ROPE.C * r.w + ROPE.PUSH * dir / r.L; r.th += r.w;
    if (r.th > ROPE.MAXTH) { r.th = ROPE.MAXTH; if (r.w > 0) r.w = 0; } else if (r.th < -ROPE.MAXTH) { r.th = -ROPE.MAXTH; if (r.w < 0) r.w = 0; }
    var nx = rp.px + r.L * Math.sin(r.th) - p.w / 2, ny = rp.py + r.L * Math.cos(r.th) - ROPE.HAND;
    if (boxHit(st, nx, ny, p.w, p.h)) { ropeRelease(st, p, jump); return false; }
    p.x = nx; p.y = ny; p.vx = r.L * r.w * Math.cos(r.th); p.vy = -r.L * r.w * Math.sin(r.th); p.ground = false; p.mv = -1; p.jheld = !!jump;
    if (r.w > 0.003) p.face = 1; else if (r.w < -0.003) p.face = -1;
    p.anim += 0.05; return true;
  }
  if (!up || p.ground || p.climb || p.dead || p.won) return false;
  var hx = p.x + p.w / 2, hy = p.y + ROPE.HAND;
  for (i = 0; i < rs.length; i++) {
    rp = rs[i]; if (p.rcd > 0 && p.rci === i) continue;
    var dx = hx - rp.px, dy = hy - rp.py; if (dy < 20 || dy > rp.len + 10 || Math.abs(dx) > rp.len + 12) continue;
    var a0 = ropeAng0(rp, st.f), d = Math.sqrt(dx * dx + dy * dy);
    if (Math.abs(dx * Math.cos(a0) - dy * Math.sin(a0)) > ROPE.GRAB) continue;
    var Lr = Math.max(24, Math.min(rp.len, d)), th = Math.atan2(dx, dy), w = (p.vx * Math.cos(th) - p.vy * Math.sin(th)) / Lr;
    p.rope = { i: i, L: Lr, th: th, w: Math.max(-0.09, Math.min(0.09, w)) }; p.climb = false; p.vx = p.vy = 0; p.pound = 0; p.glide = false; p.jheld = !!jump;
    var nx2 = rp.px + Lr * Math.sin(th) - p.w / 2, ny2 = rp.py + Lr * Math.cos(th) - ROPE.HAND;
    if (!boxHit(st, nx2, ny2, p.w, p.h)) { p.x = nx2; p.y = ny2; }
    ev(st, 'grab', p.x, p.y); return true;
  }
  return false;
}
// controller for the rope gap whose stage g = { i0, n, x } (ropes i0 .. i0+n-1 left to right, x = far ledge): pre-run frames c.a, jump (held c.h frames) with Up held,
// then pump with the sign of the angular velocity (resonance); releases when a clone says the flight reaches the next rope / lands on the far ledge
function ropeNew(g, a, run, h) { return { g: g, a: a, run: run, h: h, k: 0, k0: -1, held: 0, bad: false, look: true, rel: false }; }
function ropeGoal(q, c) {   // look-ahead verdict on a clone that was released: 1 success, -1 failure, 0 undecided
  var p = q.p; if (p.dead) return -1;
  if (p.rope) { var last = c.g.i0 + c.g.n - 1; return p.rope.i > c.i && p.rope.i <= last ? 1 : -1; }
  if (p.ground) return p.x + p.w / 2 >= c.g.x && c.i === c.g.i0 + c.g.n - 1 ? 1 : -1;
  if (p.y > q.L.rows * TS + 20) return -1;
  return 0;
}
function ropeInput(st, c) {
  var p = st.p, k = c.k++, dm = IN.R | (c.run ? IN.RUN : 0);
  if (!p.rope) {
    if (c.k0 < 0) { if (k < c.a) return dm; c.k0 = k; }
    return dm | IN.UP | (k - c.k0 < c.h && !c.hold0 ? IN.J : 0);
  }
  c.i = p.rope.i; c.hold0 = true; var r = p.rope; c.held++;
  if (c.rel) { c.rel = false; return IN.J | IN.R | IN.UP; }
  if (c.held > 720) { c.bad = true; return IN.R; }
  var dir = r.w > 0.004 ? 1 : r.w < -0.004 ? -1 : 1;
  if (c.look && r.w > 0.012 && r.L * r.w > 1.2 && r.th > -0.5 && (c.held & 1) === 0) {   // forward half-swing with some speed: would a release now work?
    var q = clone(st), cc = { g: c.g, a: 0, run: c.run, h: 0, k: 0, k0: 0, held: 0, look: false, rel: true, hold0: true, i: c.i }, n = 0, v = 0;
    while (n++ < 130) { step(q, ropeInput(q, cc)); v = ropeGoal(q, cc); if (v) break; }
    if (v === 1 && q.p.ground) { for (var z = 0; z < 8 && !q.p.dead; z++) step(q, 0); if (q.p.dead) v = -1; }
    if (v === 1) { c.rel = false; return IN.J | IN.R | IN.UP; }
  }
  return (dir > 0 ? IN.R : IN.L);
}
// search the controller parameters on clones of st0 with the real physics; returns { st, seq } (the final state and the exact inputs) or null
function ropeSolve(st0, g, maxCombos, nBest) {
  var best = null, nOk = 0, as = [0, 4, 8, 12, 16, 20, 25, 30, 36, 42, 50, 60, 2, 6, 10, 14, 18, 22, 28, 33, 39, 46, 55], hs = [16, 26, 40], tried = 0;
  for (var ai = 0; ai < as.length; ai++) for (var ru = 1; ru >= 0; ru--) for (var hi = 0; hi < hs.length; hi++) {
    if (++tried > (maxCombos || 200)) return best;
    var q = clone(st0), c = ropeNew(g, as[ai], ru, hs[hi]), seq = [], n = 0, grabbed = false;
    while (n < 900) {
      var m = ropeInput(q, c); seq.push(m); step(q, m); n++;
      if (q.p.dead || q.p.won) break; if (q.p.rope) grabbed = true;
      if (!grabbed && (n > c.a + c.h + 70 || (q.p.ground && c.k0 >= 0 && n > c.a + 8))) break;
      if (c.bad) break;
      if (grabbed && !q.p.rope && q.p.ground) break;
      if (grabbed && !q.p.rope && q.p.vy > 0 && q.p.y > q.L.rows * TS + 30) break;
    }
    if (!q.p.dead && q.p.ground && !q.p.rope && q.p.x + q.p.w / 2 >= g.x && grabbed) { for (var z = 0; z < 12; z++) { step(q, 0); seq.push(0); } if (!q.p.dead) { if (!nBest) return { st: q, seq: seq, nodes: tried }; nOk++; if (!best || seq.length < best.seq.length) best = { st: q, seq: seq, nodes: tried }; if (nOk >= nBest) return best; } }
  }
  return best;
}
// Copy a state for branching. Mutable arrays/objects are copied; the level L and tile modifications (st.mod, copy-on-write Map) are shared.
function clone(st) {
  var c = {}, k; for (k in st) c[k] = st[k];
  c.p = {}; for (k in st.p) c.p[k] = st.p[k]; if (c.p.rope) c.p.rope = { i: c.p.rope.i, L: c.p.rope.L, th: c.p.rope.th, w: c.p.rope.w };
  var en = new Array(st.en.length), i; for (i = 0; i < en.length; i++) { var s = st.en[i], e = {}; for (k in s) e[k] = s[k]; en[i] = e; } c.en = en;
  c.it = st.it.length ? st.it.map(function (s) { var e = {}; for (var k in s) e[k] = s[k]; return e; }) : [];
  c.fb = st.fb.length ? st.fb.map(function (s) { return { x: s.x, y: s.y, vx: s.vx, vy: s.vy, life: s.life, k: s.k }; }) : [];
  c.ep = st.ep.length ? st.ep.map(function (s) { return { x: s.x, y: s.y, vx: s.vx, vy: s.vy, life: s.life }; }) : [];
  c.hz = st.hz.length ? st.hz.map(function (s) { var e = {}; for (var k in s) e[k] = s[k]; return e; }) : [];
  c.mo = st.mo.map(function (s) { return { off: s.off, vy: s.vy, s: s.s, t: s.t, ox: s.ox }; });
  c.cg = st.cg.slice(); c.sg = st.sg.slice(); c.pk = st.pk.slice(); c.kg = st.kg.slice(); c.dg = st.dg.slice(); c.sg2 = st.sg2.slice(); c.ev = null; return c;
}
// Record a sound / particle event (only when recording is on; the simulation never reads events back).
function ev(st, k, x, y, a) { if (st.ev) st.ev.push({ k: k, x: x, y: y, a: a }); }
// Change power level (0 small, 1 big, 2 fire, 3 ...): resizes the hero keeping its feet on the same spot.
// special items are mutually exclusive (only a plain mushroom growth combines with them): taking one drops the others - flame / leaf / wrench / snow power, wings, fins, a mount, the shrink
function exclusive(p, keep) {
  if (keep !== 'wing') p.wing = 0; if (keep !== 'fin') p.fin = 0; if (keep !== 'mount') p.mount = 0;
  if (keep !== 'pw' && p.pw > 1) setPw(p, 1);
  if (keep !== 'mini' && p.mini) setPw(p, 0);
}
// wings / fins / a mount, like flowers, contain the mushroom: a small hero grows first (stays small only when a block blocks the headroom)
function growFor(st, p) { if (p.pw === 0 && !boxHit(st, p.x, p.y + p.h - P.BH, p.w, P.BH)) setPw(p, 1); }
function setPw(p, v) { p.duck = 0; if (p.mini) { p.mini = 0; p.x -= (P.PW - p.w) / 2; p.w = P.PW; } var nh = v > 0 ? P.BH : P.SH; p.y += p.h - nh; p.h = nh; p.pw = v; p.big = v > 0; }
function miniSurface(st, p, ny) {   // the shrunk hero stands on the water surface; a star hero walks on any liquid surface, poison included (a mini hero sinks into poison and dies)
  var rr = Math.floor((ny + p.h - 1e-4) / TS), cx = Math.floor((p.x + p.w / 2) / TS), t = tileAt(st, cx, rr);
  return (p.star > 0 ? isW(t) : (isW(t) && t !== T.POISON)) && !isW(tileAt(st, cx, rr - 1)) && p.y + p.h <= rr * TS + 3;
}
// Shrink the hero to the tiny form (9x10 hitbox).
function setMini(p) { setPw(p, 0); p.mini = 1; p.x += (P.PW - 9) / 2; p.w = 9; p.y += p.h - 10; p.h = 10; }

// Tile lookup ignoring switch state: out of range is air above/below, and the level's runtime edits (st.mod) override L.tiles.
function tileRaw(st, c, r) {
  var L = st.L;
  if (c < 0 || c >= L.w) return T.SOLID;
  var R = L.rows || ROWS; if (r < 0 || r >= R) return T.AIR;
  var i = c * R + r;
  if (st.mod.size) { var m = st.mod.get(i); if (m !== undefined) return m; }
  return L.tiles[i];
}
// Tile lookup as the hero sees it: while the switch timer runs, bricks act as air (they are coins).
function tileAt(st, c, r) {
  var t = tileRaw(st, c, r); if (t === T.BRICK && st.sw > 0) return T.AIR;
  if (t === T.NARROW) return st.p && st.p.mini ? T.AIR : t;
  if (t >= 25 && t <= 29) { var g = st.L.grp ? st.L.grp[c * (st.L.rows || ROWS) + r] : 0, on = (st.sb >> g) & 1; if (t === T.GATE) return on ? 0 : T.GATE; if (t === T.BRIDGE) return on ? T.BRIDGE : 0; if (t === T.WLEVEL) return on ? T.WATER : 0; }
  return t;
}
// True if the box overlaps any solid tile.
function boxHit(st, x, y, w, h) {
  var c0 = Math.floor(x / TS), c1 = Math.floor((x + w - 1e-4) / TS), r0 = Math.floor(y / TS), r1 = Math.floor((y + h - 1e-4) / TS);
  for (var c = c0; c <= c1; c++) for (var r = r0; r <= r1; r++) if (SOL[tileAt(st, c, r)]) return true;
  return false;
}
// Edit one tile; the Map is copied first so cloned states never see each other's changes.
function setTile(st, c, r, t) { st.mod = new Map(st.mod); st.mod.set(c * (st.L.rows || ROWS) + r, t); }   // copy on write: clones (the planner / validator branches) share the map until one of them changes a tile
function isSolidTile(t) { return SOL[t] === 1; }
// Surface height of a slope tile at world x (SLR rises to the right, SLL to the left).
function isSl(t) { return t === T.SLR || t === T.SLL || t === T.SLP; }
// surface height at pixel x inside slope cell (c, r); a free-angle cell clamps outside its segment (left of it / right of it the surface is the end value: cell bottom = air, cell top = solid)
function slopeY(t, c, r, x, st) {
  if (t === T.SLP) { var sg = st.L.slp[c * (st.L.rows || ROWS) + r], lx = x - c * TS; if (!sg) return r * TS + TS; var yy = lx <= sg[0] ? sg[1] : lx >= sg[2] ? sg[3] : sg[1] + (sg[3] - sg[1]) * (lx - sg[0]) / Math.max(1e-6, sg[2] - sg[0]); return r * TS + yy; }
  return t === T.SLR ? (r + 1) * TS - (x - c * TS) : r * TS + (x - c * TS);
}

// ------------------------------------------------------------------ bumping blocks from below
// Hero's head hits block row r from below: pick the tile closest to the hero's centre, then break / open it
// (contents depend on power level; question blocks become USED) and flip enemies standing on top.
function bump(st, r) {
  var p = st.p, c0 = Math.floor(p.x / TS), c1 = Math.floor((p.x + p.w - 1e-4) / TS), best = -1, bd = 1e9, cx = p.x + p.w / 2;
  for (var c = c0; c <= c1; c++) { var t = tileAt(st, c, r); if (SOL[t]) { var d = Math.abs(c * TS + 8 - cx); if (d < bd) { bd = d; best = c; } } }
  if (best < 0) return;
  var t2 = tileAt(st, best, r), x = best * TS + 8, y = r * TS;
  if (t2 === T.BRICK) { if (p.big) { setTile(st, best, r, T.AIR); st.score += 50; ev(st, 'brick', x, y + 8); } else ev(st, 'bump', x, y + 8); }
  else if (t2 === T.QC) { setTile(st, best, r, T.USED); st.coins++; st.score += 10; ev(st, 'coinpop', x, y - 4); }
  else if (st.L.boxItems && st.L.boxItems[best + ',' + r] !== undefined && SOL[t2]) {   // gamble house: one box opens, the others lock
    var bv = st.L.boxItems[best + ',' + r], bk; if (t2 !== T.USED) {
      st.picked = 1; st.boss = 0; for (bk in st.L.boxItems) { var qq = bk.split(','); setTile(st, +qq[0], +qq[1], T.USED); }
      if (bv < 0) { st.livesGained = (st.livesGained | 0) - bv; st.score += 100; ev(st, 'lives', x, y - 4, -bv); }
      else { st.it.push({ k: bv, x: best * TS + 2, y: y, w: 12, h: 12, vx: bv === 1 || bv === 2 ? 0 : 0.7, vy: 0, em: 14, alive: true, ground: false }); ev(st, 'item', x, y - 4); } }
    else ev(st, 'bump', x, y + 8);
  }
  else if (t2 === T.QP || t2 === T.QS || t2 === T.QM) {
    setTile(st, best, r, T.USED);
    var k = t2 === T.QS ? 3 : t2 === T.QM ? (p.mount ? 0 : 4) : (p.pw === 0 ? 0 : p.pw === 1 ? ((best + r) & 1 ? 1 : 2) : ((best + r) & 1 ? 3 : 1));
    if (t2 === T.QP && st.L.qpk && p.pw >= 1 && ((best * 3 + r * 5) % 3 === 0)) k = st.L.qpk[(best + r) % st.L.qpk.length];   // themed power-ups (wrench belt / snow flower)
    if (t2 === T.QP && ((best * 7 + r * 13) % 5 === 0)) { k = 6 + ((best + r * 3) % 4); if (k === 8 && (best * 11 + r * 7) % 7 !== 0) k = 9; }   // wings are very rare (a clock instead)
    if (st.L.fixedBox && st.L.fixedBox[best + ',' + r] !== undefined) k = st.L.fixedBox[best + ',' + r];   // a loose pickup that was moved into a block
    if (p.pw === 0 && k !== 3 && k !== 6 && !(st.L.fixedBox && st.L.fixedBox[best + ',' + r] !== undefined && (k === 1 || k === 2 || k === 11))) k = 0;   // a small hero always gets the mushroom first (only a star may come out of a block; a flower that was moved into a block from the floor stays a flower: puzzle gear)
    st.it.push({ k: k, x: best * TS + 2, y: y, w: 12, h: 12, vx: (k === 1 || k === 2) && !(st.L.arena && best >= st.L.arena.c0 - 14 && best <= st.L.arena.c1 + 14) ? 0 : 0.7, vy: 0, em: 14, alive: true, ground: false });   // boss-arena flowers slide off their block onto the floor where the hero can reach them
    ev(st, 'item', x, y - 4);
  }
  else if (t2 === T.PSW) { setTile(st, best, r, T.USED); st.sw = 480; ev(st, 'pswitch', x, y); }
  else ev(st, 'bump', x, y + 8);
  // enemies standing on the bumped block get flipped over
  for (var i = 0; i < st.en.length; i++) { var e = st.en[i]; if (e.alive && e.t <= E.BEETLE && e.t !== E.SPIKY && Math.abs(e.x + e.w / 2 - x) < 12 && Math.abs(e.y + e.h - y) < 4) { killEnemy(st, e, 100); } }
}
// A killed bird that carried loot drops it as an item.
function dropLoot(st, e) { if (e.t === E.BIRD && e.carry) { st.it.push({ k: 5, x: e.x, y: e.y, w: 12, h: 12, vx: 0, vy: 0, em: 0, alive: true, ground: false }); ev(st, 'drop', e.x, e.y); } }
// Scripted kill (fireball, shell, star, mount): bosses, crushers and whales are immune; others die, drop loot and give points.
function killEnemy(st, e, pts) {
  if (e.t === E.BOSS || e.t === E.CRUSH || e.t === E.WHALE) return;
  dropLoot(st, e);
  e.alive = false; e.dt = 24; st.score += pts || 100; ev(st, 'kill', e.x + e.w / 2, e.y, pts || 100);
}

// ------------------------------------------------------------------ entity movement
// Gravity + tile collision for enemies / items / shells; returns true when a wall was hit (caller usually turns around).
function moveEnt(st, o, g) {
  var hw = false;
  o.vy = Math.min(P.MAXFALL, o.vy + (g === undefined ? P.GDN * 0.8 : g));
  var nx = o.x + o.vx;
  if (boxHit(st, nx, o.y, o.w, o.h)) { if (o.vx > 0) o.x = Math.floor((nx + o.w - 1e-4) / TS) * TS - o.w; else if (o.vx < 0) o.x = (Math.floor(nx / TS) + 1) * TS; hw = true; } else o.x = nx;
  var ny = o.y + o.vy; o.ground = false;
  if (boxHit(st, o.x, ny, o.w, o.h)) { if (o.vy > 0) { o.y = Math.floor((ny + o.h - 1e-4) / TS) * TS - o.h; o.ground = true; } else o.y = (Math.floor(ny / TS) + 1) * TS; o.vy = 0; } else o.y = ny;
  return hw;
}
// Damage rule: ignored while invincible / star / frozen; a carried shell is released, a mount is lost first,
// then a power-up, and only a small unmounted hero dies. Gives P.INV frames of invincibility after a hit.
function hurt(st, why) {
  var p = st.p;
  if (p.inv > 0 || p.dead || p.star > 0 || p.frz > 0) return;
  if (p.carry >= 0) { var ce = st.en[p.carry]; if (ce) { ce.sh = 1; ce.carried = false; } p.carry = -1; }
  if (p.mount) { p.mount = 0; p.inv = P.INV; ev(st, 'hurt', p.x, p.y); return; }
  if (p.pw > 0) { setPw(p, 0); p.inv = P.INV; ev(st, 'hurt', p.x, p.y); }
  else { p.dead = true; p.why = why; ev(st, 'die', p.x, p.y); }
}
// Unconditional death (lava, poison, scripted hazards): no power-up can absorb it.
function dieNow(st, why) { var p = st.p; if (p.dead) return; p.dead = true; p.why = why; ev(st, 'die', p.x, p.y); }
// Axis-aligned box overlap test.
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// Per-frame AI for one enemy, by type (switch on e.t). Far-away enemies of the newer types are frozen to save work.
// Buoyancy of a frozen enemy: an ice block inside water rises (slowly at first, then 0.9 px/frame) until its top is at the water surface, then bobs there. Currents and bubble jets do not move it.
function iceFloat(st, e) {
  var cx = Math.floor((e.x + e.w / 2) / TS), r0 = Math.floor((e.y + e.h / 2) / TS);
  if (!isW(tileAt(st, cx, r0))) { e.wet = 0; return; }
  while (r0 > 0 && isW(tileAt(st, cx, r0 - 1))) r0--;
  var surf = r0 * TS, v;
  e.rise = (e.rise | 0) + 1; e.wet = 1; v = Math.min(0.9, 0.01 * e.rise);
  if (e.y - v > surf + 1) e.y -= v; else e.y = surf + 0.5 + 0.5 * Math.sin(e.rise * 0.1);
}
// A frozen enemy is solid on top: a hero falling onto it lands and stands there while the ice lasts (sides and underside stay harmless). Always returns true.
function frzPlat(st, e) {
  var p = st.p;
  if (p.vy >= 0 && !p.dead && p.x < e.x + e.w && p.x + p.w > e.x && p.y < e.y + e.h && p.y + p.h > e.y && (p.y + p.h) - e.y <= (e.wet ? e.h + 10 : 10) + Math.max(0, p.vy)) { p.y = e.y - p.h; p.vy = 0; p.ground = true; p.mv = -1; p.coy = P.COY; }   // (a floating ice block scoops up a swimmer beside it)
  return true;
}
function updEnemy(st, e, f) {
  var p = st.p, i, hw;
  if (e.frz > 0) { e.frz--; if (e.frz > 0) iceFloat(st, e); else e.rise = 0; return; }   // frozen by a snowball (an ice block in water floats up)
  if (e.t === E.BOSS && e.alive && e.y > (st.L.rows || ROWS) * TS + 30) { e.hp = 0; e.alive = false; e.dt = 70; st.boss--; st.score += 3000; ev(st, 'bossdead', e.x + e.w / 2, e.y); return; }   // a boss that ends up in the void counts as beaten
  if (e.t >= 9) { var anc = e.ax !== undefined ? e.ax : e.x; if (Math.abs(anc - p.x) > P.ACTIVE + 100) return; }
  switch (e.t) {
    case 9: {   // fish with several habits: 'dash' always swims one way and loops round, 'wander' drifts about at random (a hash of its id and the time), the default sweeps to and fro
      if (e.mode === 'dash') { var L9 = 2 * e.rg, u9 = (((f * e.dsp + e.ph * L9) % L9) + L9) % L9; e.x = e.ax - e.rg + (e.dd > 0 ? u9 : L9 - u9); e.y = e.ay + Math.sin(f * 0.07 + e.ph * 6.283) * e.am; e.dir = e.dd; }
      else if (e.mode === 'wander') {
        if (f % 50 === 0 || e.tvx === undefined) { var wa = (hash(e.id | 0, Math.floor(f / 50), 7) % 628) / 100; e.tvx = Math.cos(wa) * 0.8; e.tvy = Math.sin(wa) * 0.55; }
        e.vx += (e.tvx - e.vx) * 0.08; e.vy += (e.tvy - e.vy) * 0.08; var nx9 = e.x + e.vx, ny9 = e.y + e.vy;
        if (Math.abs(nx9 - e.ax) < e.rg && Math.abs(ny9 - e.ay) < e.am && isW(tileAt(st, Math.floor((nx9 + e.w / 2) / TS), Math.floor((ny9 + e.h / 2) / TS)))) { e.x = nx9; e.y = ny9; } else { e.tvx = -e.tvx; e.tvy = -e.tvy; e.vx = -e.vx * 0.5; e.vy = -e.vy * 0.5; }
        if (Math.abs(e.vx) > 0.05) e.dir = e.vx > 0 ? 1 : -1;
      } else { e.x = e.ax + e.rg * tri(f * e.sp + e.ph); e.y = e.ay + Math.sin(f * 0.07 + e.ph * 6.283) * e.am; e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; }
      if (e.dip) e.pz = tileAt(st, Math.floor((e.x + e.w / 2) / TS), Math.floor((e.y + e.h / 2) / TS)) === T.POISON; return; }
    case 10: { var cdx = p.x + p.w / 2 - e.x - e.w / 2, cdy = p.y + p.h / 2 - e.y - e.h / 2, cd = Math.max(1, Math.sqrt(cdx * cdx + cdy * cdy)), vx, vy;
      if (e.lurk) {   // a lurker hangs still until the hero comes close, then rushes him for a while and goes back home
        var hx2 = e.ax - e.x, hy2 = e.ay - e.y, hd2 = Math.max(1, Math.sqrt(hx2 * hx2 + hy2 * hy2));
        if (e.s !== 1 && e.s !== 2) { vx = 0; vy = 0; e.s = 0; if (cd < 64 && isW(tileAt(st, Math.floor((p.x + 6) / TS), Math.floor((p.y + 7) / TS)))) { e.s = 1; e.tm = 0; } }
        else if (e.s === 1) { vx = cdx / cd * 1.5; vy = cdy / cd * 1.5; if (++e.tm > 140) e.s = 2; }
        else { vx = hd2 < 3 ? 0 : hx2 / hd2 * 0.8; vy = hd2 < 3 ? 0 : hy2 / hd2 * 0.8; if (hd2 < 3) e.s = 0; }
      }
      else if (cd < 115 && isW(tileAt(st, Math.floor((p.x + 6) / TS), Math.floor((p.y + 7) / TS)))) { vx = cdx / cd * 0.95; vy = cdy / cd * 0.95; e.s = 1; }
      else { var hx = e.ax - e.x, hy = e.ay - e.y, hd = Math.max(1, Math.sqrt(hx * hx + hy * hy)); vx = hd < 2 ? 0 : hx / hd * 0.45; vy = hd < 2 ? 0 : hy / hd * 0.45; e.s = 0; }
      if (isW(tileAt(st, Math.floor((e.x + e.w / 2 + vx * 6) / TS), Math.floor((e.y + e.h / 2 + vy * 6) / TS)))) { e.x += vx; e.y += vy; } if (vx) e.dir = vx > 0 ? 1 : -1; return; }
    case 11: e.x = e.ax; e.y = e.ay + Math.sin(f * 0.05 + e.ph * 6.283) * e.am; return;
    case 12: e.x = e.ax + e.rg * tri(f * e.sp + e.ph); e.y = e.ay + Math.sin(f * 0.03 + e.ph * 6.283) * 3; e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; return;
    case 13: e.x = e.ax + Math.sin(f * 0.02 + e.ph * 6.283) * 14; e.y = e.ay + Math.sin(f * 0.04 + e.ph * 6.283) * 8; e.pul = 0.5 + 0.5 * Math.sin(f * 0.1 + e.ph * 6.283); return;
    case 14: { var cph = (f + e.pho) % 180, open = cph < 90, wasOpen = e.s === 1; e.s = open ? 1 : 0;   // a clam shuts on whoever is inside it: no damage, but he is held until it opens again (fish can still hurt him)
      var inside = p.x < e.x + e.w && p.x + p.w > e.x && p.y + p.h > e.y - 8 && p.y < e.y + e.h;
      if (wasOpen && !open && inside && !(p.trap >= 0)) p.trap = st.en.indexOf(e);
      if (open && !e.pg && inside) { e.pg = 1; st.score += 300; st.coins += 3; ev(st, 'pearl', e.x + e.w / 2, e.y); var pk = [7, 8, 9, 1][hash(e.x | 0, e.y | 0, 5) % 4]; st.it.push({ k: pk, x: e.x + 2, y: e.y - 12, w: 12, h: 12, vx: 0, vy: 0, em: 14, alive: true, ground: false }); }   // the pearl pays out once: coins and a useful item
      return; }
    case 30: { e.x = e.ax + e.rg * tri(f * e.sp + e.ph); e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; e.y = e.fy + Math.sin(f * 0.2 + e.ph * 6) * 0.8; return; }   // flounder: a flat fish creeping along the seabed
    case 31: { var gdx = p.x + p.w / 2 - e.x - e.w / 2, gdy = p.y + p.h / 2 - e.y - e.h / 2, gdd = Math.max(1, Math.sqrt(gdx * gdx + gdy * gdy)); e.ax = e.ax0;   // gull: hovers, flies in close to the hero, then bolts away and comes back later
      if (e.s === 0) { e.x = e.ax0 + 30 * Math.sin(f * 0.02 + e.ph); e.y = e.ay0 + 8 * Math.sin(f * 0.05 + e.ph); if (e.cd > 0) e.cd--; else if (Math.abs(p.x - e.ax0) < 170 && Math.abs(p.y - e.ay0) < 150) { e.s = 1; e.tm = 0; } }
      else if (e.s === 1) { e.x += gdx / gdd * 1.6; e.y += gdy / gdd * 1.1; e.dir = gdx > 0 ? 1 : -1; if (gdd < 22 || ++e.tm > 90) { e.s = 2; e.tm = 0; } }
      else if (e.s === 2) { e.x += (gdx > 0 ? -1 : 1) * 2.4; e.y -= 1.1; e.dir = gdx > 0 ? -1 : 1; if (++e.tm > 60) e.s = 3; }
      else { var rx3 = e.ax0 - e.x, ry3 = e.ay0 - e.y, rd3 = Math.max(1, Math.sqrt(rx3 * rx3 + ry3 * ry3)); e.x += rx3 / rd3 * 1.8; e.y += ry3 / rd3 * 1.8; e.dir = rx3 > 0 ? 1 : -1; if (rd3 < 4) { e.s = 0; e.cd = 140; } }
      return; }
    case 15:
      if (e.s === 0) { e.x = e.ax + Math.sin(f * 0.03 + e.ph * 6.283) * 18; e.y = e.ay + Math.sin(f * 0.07 + e.ph * 6.283) * 5; if (Math.abs(p.x - e.x) < 120 && p.y > e.y + 20) { e.s = 1; e.tx = p.x + p.w / 2; e.ty = p.y + p.h / 2; e.tm = 0; } }
      else if (e.s === 1) { e.tm++; var sdx = e.tx - e.x - e.w / 2, sdy = e.ty - e.y - e.h / 2, sd = Math.max(1, Math.sqrt(sdx * sdx + sdy * sdy)); e.x += sdx / sd * 2.3; e.y += sdy / sd * 2.3; e.dir = sdx > 0 ? 1 : -1; if (sd < 5 || e.tm > 70) { e.s = 2; e.tm = 0; } }
      else { var rx = e.ax - e.x, ry = e.ay - e.y, rd = Math.max(1, Math.sqrt(rx * rx + ry * ry)); e.x += rx / rd * 1.3; e.y += ry / rd * 1.3; if (rd < 3) e.s = 0; }
      return;
    case 16: e.x = e.ax + e.rg * tri(f * e.sp + e.ph) + e.ox; e.y = e.by + e.oy + Math.sin(f * 0.12 + e.idx) * 2; e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; return;
    case 17: e.x = e.ax + 22 * Math.sin(f * 0.012 + e.ph * 6.283); e.y = e.ay + 12 * Math.sin(f * 0.02 + e.ph * 9); return;
    case 18: { e.y = e.ay + Math.sin(f * 0.05 + e.ph * 6.283) * 4; var shx = p.x + p.w / 2 - e.x - e.w / 2, shy = p.y + p.h / 2 - e.y - e.h / 2; e.dir = shx > 0 ? 1 : -1;
      if (Math.abs(shx) < 230 && Math.abs(shy) < 160 && (f + e.pho) % 130 === 0) { var sdd = Math.max(1, Math.sqrt(shx * shx + shy * shy)); st.ep.push({ x: e.x + e.w / 2, y: e.y + e.h / 2, vx: shx / sdd * 1.6, vy: shy / sdd * 1.6, life: 230 }); ev(st, 'spit', e.x, e.y); } return; }
    case 21: case 22: { var lt = (f + e.pho) % e.per, LJ = 64; if (lt < LJ) { var lu = lt / LJ; e.x = e.ax; e.y = e.by - e.hgt * 4 * lu * (1 - lu) - e.h * (e.t === 22 ? 0.3 : 0.5); e.hid = false; e.up = lu < 0.5 ? 1 : -1; } else { e.x = e.ax; e.y = e.by + 10; e.hid = true; } return; }
    case 20: { var rt = (tri(f * e.sp + e.ph) + 1) / 2; e.x = e.x0 + (e.x1 - e.x0) * rt - e.w / 2; e.y = e.y0 + (e.y1 - e.y0) * rt - e.h / 2; return; }
    case 19:
    case 2:   // flyer / bird
      if (Math.abs(e.ax - p.x) > P.ACTIVE + 60) return;
      e.x = e.ax + e.rg * tri(f * e.sp + e.ph); e.y = e.ay + Math.sin(f * 0.08 + e.ph * 6.283) * e.am; e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; return;
    case 0: case 1: case 3:
      if (Math.abs(e.x - p.x) > P.ACTIVE) return;
      if (e.t === 3 && e.sh === 1) { moveEnt(st, e); return; }
      if (e.t === 3 && e.carried) return;
      if (e.t === 3 && e.sh === 2) {
        e.vx = e.dir * 3.4; if (e.kg > 0) e.kg--;
        hw = moveEnt(st, e); if (hw) { crackWall(st, e.dir > 0 ? e.x + e.w + 1 : e.x - 1, e.y, e.h, e.bomb); e.dir = -e.dir; }
        for (i = 0; i < st.en.length; i++) { var o = st.en[i]; if (o !== e && o.alive && o.t === E.BOSS && overlap(e, o)) { if (hitBoss(st, o, 1)) e.dir = -e.dir; continue; } if (o !== e && o.alive && o.t !== E.BOSS && o.t !== E.CRUSH && !(o.t === 3 && st.L.shellPass) && overlap(e, o) && !(o.t === 3 && o.sh === 1 && false)) { killEnemy(st, o, 200); } }
        if (e.y > (st.L.rows || ROWS) * TS + 40) e.alive = false; return;
      }
      e.vx = e.dir * e.spd; hw = moveEnt(st, e);
      if (hw) e.dir = -e.dir;
      else if (e.ground && !e.blind) { var ax = e.vx > 0 ? e.x + e.w + 1 : e.x - 1, c = Math.floor(ax / TS), rr = Math.floor((e.y + e.h + 2) / TS), tt = tileAt(st, c, rr); if (!SOL[tt] && !isSl(tt)) e.dir = -e.dir; }
      if (!e.blind) { if (e.x < e.mn) { e.x = e.mn; e.dir = 1; } else if (e.x + e.w > e.mx) { e.x = e.mx - e.w; e.dir = -1; } }
      if (e.y > (st.L.rows || ROWS) * TS + 40) e.alive = false; return;
    case 4:   // bullet
      e.x += e.vx; if (++e.tm > 420 || boxHit(st, e.x, e.y, e.w, e.h)) { e.alive = false; e.dt = 8; } return;
    case 5: { // crusher
      if (Math.abs(e.x - p.x) > P.ACTIVE) return;
      if (e.s === 0) { if (Math.abs(p.x + p.w / 2 - e.x - e.w / 2) < 10 && p.y > e.y) { e.s = 1; e.vy = 1.5; } }
      else if (e.s === 1) { e.vy = Math.min(9.5, e.vy + 0.8); var ny = e.y + e.vy; if (boxHit(st, e.x, ny, e.w, e.h)) { e.y = Math.floor((ny + e.h - 1e-4) / TS) * TS - e.h; e.s = 2; e.tm = 34; ev(st, 'thud', e.x + e.w / 2, e.y + e.h); } else e.y = ny; }
      else if (e.s === 2) { if (--e.tm <= 0) e.s = 3; }
      else { e.y -= 1.1; if (e.y <= e.y0) { e.y = e.y0; e.s = 0; } }
      return; }
    case 6: { // shy wisp: drifts toward the hero, freezes while the hero looks at it
      var dx = p.x + p.w / 2 - e.x - e.w / 2, dy = p.y + p.h / 2 - e.y - e.h / 2, d = Math.sqrt(dx * dx + dy * dy);
      if (d > 230 || d < 1) return; e.dir = dx > 0 ? 1 : -1;
      if ((p.face > 0 && dx > 0) || (p.face < 0 && dx < 0)) { if (d < 130) return; }
      e.x += dx / d * 0.55; e.y += dy / d * 0.55; return; }
    case 7: { // plant on a stump: rises, waits, sinks; stays down while the hero is right next to it
      var ph = (f + e.ph) % 220, up;
      if (ph < 40) up = ph / 40; else if (ph < 120) up = 1; else if (ph < 160) up = 1 - (ph - 120) / 40; else up = 0;
      if (Math.abs(p.x + p.w / 2 - e.x - e.w / 2) < 18) up = Math.min(up, e.up || 0);
      e.up = up; e.y = e.y0 - up * 18; e.hid = up < 0.25; return; }
    case 8: updBoss(st, e, f); return;
    case 23: { e.vx = e.dir * e.spd; hw = moveEnt(st, e); e.rot = (e.rot || 0) + e.vx * 0.18; if (hw || ++e.tm > 900 || e.y > (st.L.rows || ROWS) * TS + 20) { e.alive = false; e.dt = 12; ev(st, 'burst', e.x + e.w / 2, e.y + e.h / 2); } e.ax = e.x; return; }   // rolling snowball / boulder / tumbleweed
    case 29: { var thx = p.x + p.w / 2 - e.x - e.w / 2, thy = p.y + p.h / 2 - e.y - e.h / 2, sgn = thx > 0 ? 1 : -1;   // thrower: a ground walker (or hovering flyer) that lobs wrenches / flames / snowballs at the hero
      if (e.fly) { e.x = e.ax0 + 36 * Math.sin(f * 0.02 + e.ph); e.y = e.ay0 + 8 * Math.sin(f * 0.05 + e.ph); e.ax = e.ax0; }
      else { e.vx = e.dir * e.spd; hw = moveEnt(st, e); if (hw) e.dir = -e.dir; else if (e.ground && !e.blind) { var tx3 = e.vx > 0 ? e.x + e.w + 1 : e.x - 1, tt3 = tileAt(st, Math.floor(tx3 / TS), Math.floor((e.y + e.h + 2) / TS)); if (!SOL[tt3] && !isSl(tt3)) e.dir = -e.dir; } if (!e.blind) { if (e.x < e.mn) { e.x = e.mn; e.dir = 1; } else if (e.x + e.w > e.mx) { e.x = e.mx - e.w; e.dir = -1; } } e.ax = e.x; }
      if (Math.abs(thx) < 230 && Math.abs(thy) < 160 && (f + e.pho) % e.per === 0 && !st.noEn) { e.dir = sgn; var sk = e.skin;
        st.hz.push({ k: 'proj', skin: sk, mode: sk === 'snow' ? 'freeze' : 'hurt', x: e.x + e.w / 2, y: e.y + 2, vx: sgn * (sk === 'fire' ? 1.7 : sk === 'snow' ? 1.4 : 1.3), vy: sk === 'fire' ? -0.6 : sk === 'snow' ? -2.8 : -3.4, g: sk === 'fire' ? 0.04 : sk === 'snow' ? 0.13 : 0.17, life: 220, sz: 5 }); ev(st, 'spit', e.x, e.y); }
      return; }
    case 32: { var pdx = p.x + p.w / 2 - e.x - e.w / 2, pdy = p.y - e.y;   // pillbug: patrols, curls up when the hero is in line (a short warning) and then rolls at him; a rolling one cannot be stomped
      if (e.s === 0) { e.vx = e.dir * e.spd; hw = moveEnt(st, e); if (hw) e.dir = -e.dir; else if (e.ground && !e.blind) { var px32 = e.vx > 0 ? e.x + e.w + 1 : e.x - 1, pt32 = tileAt(st, Math.floor(px32 / TS), Math.floor((e.y + e.h + 2) / TS)); if (!SOL[pt32] && !isSl(pt32)) e.dir = -e.dir; } if (!e.blind) { if (e.x < e.mn) { e.x = e.mn; e.dir = 1; } else if (e.x + e.w > e.mx) { e.x = e.mx - e.w; e.dir = -1; } }
        if (!st.noEn && Math.abs(pdy) < 34 && Math.abs(pdx) < 150 && (pdx > 0 ? e.dir > 0 : e.dir < 0)) { e.s = 1; e.tm = 0; } }
      else if (e.s === 1) { e.vx = 0; moveEnt(st, e); if (++e.tm > 28) { e.s = 2; e.tm = 0; e.dir = pdx > 0 ? 1 : -1; } }
      else { e.vx = e.dir * 3.2; hw = moveEnt(st, e); if (hw) { e.dir = -e.dir; e.tm += 20; } e.rot = (e.rot || 0) + e.vx * 0.2; if (++e.tm > 90) { e.s = 0; e.tm = 0; } }
      e.ax = e.x; if (e.y > (st.L.rows || ROWS) * TS + 40) e.alive = false; return; }
    case 33: { e.tm++; if (e.ground) { e.vx = 0; if (e.tm > e.wait && Math.abs(p.x - e.x) < 220 && !st.noEn) { e.vy = -5.6; e.vx = (p.x > e.x ? 1 : -1) * 1.5; e.tm = 0; e.wait = 55 + hash(e.id | 0, f >> 3, 3) % 40; e.dir = e.vx > 0 ? 1 : -1; } }   // hopper: waits, then hops toward the hero in an arc
      moveEnt(st, e, 0.4); if (e.x < e.mn) e.x = e.mn; if (e.x + e.w > e.mx) e.x = e.mx - e.w; e.ax = e.x; if (e.y > (st.L.rows || ROWS) * TS + 40) e.alive = false; return; }
    case 34: { var mdx = Math.abs(p.x + p.w / 2 - e.x - e.w / 2); if (e.cd > 0) e.cd--; e.ax = e.x;   // mole: hidden underground until the hero walks over it; the mound shakes, then it pops up for a moment (stompable only while up)
      if (e.s === 0) { e.hid = true; e.up = 0; if (e.cd <= 0 && mdx < 34 && p.y < e.y0 + 40 && p.y > e.y0 - 90 && !st.noEn) { e.s = 1; e.tm = 0; } }
      else if (e.s === 1) { e.hid = true; if (++e.tm > 36) { e.s = 2; e.tm = 0; } }
      else if (e.s === 2) { e.hid = false; e.up = Math.min(1, e.up + 0.12); if (++e.tm > 80) e.s = 3; }
      else { e.up = Math.max(0, e.up - 0.1); if (e.up <= 0) { e.hid = true; e.s = 0; e.cd = 90; } }
      e.y = e.y0 + 14 * (1 - e.up); return; }
    case 35: { e.vx = e.dir * e.spd; hw = moveEnt(st, e); if (hw) e.dir = -e.dir; else if (e.ground && !e.blind) { var sx35 = e.vx > 0 ? e.x + e.w + 1 : e.x - 1, st35 = tileAt(st, Math.floor(sx35 / TS), Math.floor((e.y + e.h + 2) / TS)); if (!SOL[st35] && !isSl(st35)) e.dir = -e.dir; } if (!e.blind) { if (e.x < e.mn) { e.x = e.mn; e.dir = 1; } else if (e.x + e.w > e.mx) { e.x = e.mx - e.w; e.dir = -1; } } e.ax = e.x; return; }   // shield bearer: a walker whose shield stops fireballs, wrenches and snowballs from the front
    case 36: { var bdx = p.x + p.w / 2 - e.x - e.w / 2, bdy = p.y + p.h / 2 - e.y - e.h / 2;   // bomb bug: creeps toward the hero, and when close its fuse burns for about a second and it blows up (stomping it first leaves a bomb that can be kicked)
      if (e.s === 0) { e.vx = e.dir * e.spd; if (Math.abs(bdx) < 130 && Math.abs(bdy) < 40) { e.dir = bdx > 0 ? 1 : -1; e.vx = e.dir * 0.55; } hw = moveEnt(st, e); if (hw) e.dir = -e.dir; if (e.ground && e.vx) { var bx36 = e.vx > 0 ? e.x + e.w + 1 : e.x - 1, bt36 = tileAt(st, Math.floor(bx36 / TS), Math.floor((e.y + e.h + 2) / TS)); if (!SOL[bt36]) { e.x -= e.vx; e.dir = -e.dir; } } if (e.x < e.mn) { e.x = e.mn; e.dir = 1; } if (e.x + e.w > e.mx) { e.x = e.mx - e.w; e.dir = -1; } if (!st.noEn && Math.abs(bdx) < 34 && Math.abs(bdy) < 30) { e.s = 1; e.tm = 0; } }
      else { e.vx = 0; moveEnt(st, e); if (++e.tm >= 48) { e.alive = false; e.dt = 18; ev(st, 'burst', e.x + e.w / 2, e.y + e.h / 2); if (!p.dead && Math.abs(bdx) < 40 && Math.abs(bdy) < 36) hurt(st, 'bomb'); crackWall(st, e.x - 10, e.y, e.h, true); crackWall(st, e.x + e.w + 10, e.y, e.h, true); } }
      e.ax = e.x; return; }
    case 37: { var btx = p.x + p.w / 2 - e.x - e.w / 2, bty = p.y + p.h / 2 - e.y - e.h / 2; e.ax = e.ax0;   // bat: hangs still, then drops after the hero when he passes under it, flutters in a zigzag and flies back up
      if (e.s === 0) { e.x = e.ax0; e.y = e.ay0; if (e.cd > 0) e.cd--; else if (Math.abs(btx) < 80 && bty > 0 && bty < 170 && !st.noEn) { e.s = 1; e.tm = 0; e.sd = btx > 0 ? 1 : -1; } }
      else if (e.s === 1) { e.tm++; e.y += 1.7; e.x += e.sd * 1.3 * Math.sin(e.tm * 0.18) + (btx > 0 ? 0.35 : -0.35); e.dir = btx > 0 ? 1 : -1; if (e.tm > 90 || e.y > p.y + 20) { e.s = 2; e.tm = 0; } }
      else { var bx2 = e.ax0 - e.x, by2 = e.ay0 - e.y, bd2 = Math.max(1, Math.sqrt(bx2 * bx2 + by2 * by2)); e.x += bx2 / bd2 * 2; e.y += by2 / bd2 * 2; if (bd2 < 4) { e.s = 0; e.cd = 120; } }
      return; }
    case 38: { var cdx2 = p.x + p.w / 2 - e.x - e.w / 2;   // storm cloud: drifts after the hero overhead and calls a lightning bolt (with a warning) straight down from itself
      if (Math.abs(cdx2) < 260) e.x += (cdx2 > 0 ? 1 : -1) * Math.min(0.55, Math.abs(cdx2) * 0.02); e.x = Math.max(20, Math.min(st.L.w * TS - 40, e.x)); e.y = e.ay0 + 4 * Math.sin(f * 0.04 + e.ph); e.ax = e.x;
      if (!st.noEn && Math.abs(cdx2) < 200 && (f + e.pho) % e.per === 0) st.hz.push({ k: 'bolt', skin: 'bolt', mode: 'hurt', x: e.x + e.w / 2, gy: groundY(st, e.x + e.w / 2, e.y + e.h), wt: 38, sk: 0, y: 0, sz: 0 });
      return; }
    case 39: { var hdx = p.x + p.w / 2 - e.x - e.w / 2, hdy = p.y + p.h / 2 - e.y - e.h / 2; e.ax = e.ax0;   // hornet: hovers, flashes (a warning), darts straight at where the hero was, rests, and returns
      if (e.s === 0) { e.x = e.ax0 + 24 * Math.sin(f * 0.03 + e.ph); e.y = e.ay0 + 10 * Math.sin(f * 0.07 + e.ph); e.dir = hdx > 0 ? 1 : -1; if (e.cd > 0) e.cd--; else if (Math.abs(hdx) < 170 && Math.abs(hdy) < 110 && !st.noEn) { e.s = 1; e.tm = 0; } }
      else if (e.s === 1) { e.dir = hdx > 0 ? 1 : -1; if (++e.tm > 32) { var hdd = Math.max(1, Math.sqrt(hdx * hdx + hdy * hdy)); e.vx = hdx / hdd * 3.4; e.vy = hdy / hdd * 3.4; e.s = 2; e.tm = 0; } }
      else if (e.s === 2) { e.x += e.vx; e.y += e.vy; if (++e.tm > 38) { e.s = 3; e.tm = 0; } }
      else if (e.s === 3) { if (++e.tm > 60) e.s = 4; }
      else { var hx4 = e.ax0 - e.x, hy4 = e.ay0 - e.y, hd4 = Math.max(1, Math.sqrt(hx4 * hx4 + hy4 * hy4)); e.x += hx4 / hd4 * 1.7; e.y += hy4 / hd4 * 1.7; if (hd4 < 4) { e.s = 0; e.cd = 100; } }
      return; }
    case 40: { e.x = e.ax0 + e.rg * tri(f * e.sp + e.ph); e.y = e.ay0 + 6 * Math.sin(f * 0.05 + e.ph * 6); e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; e.ax = e.ax0;   // bomber: a small balloon ship patrolling high up that drops bombs; a bomb explodes where it lands
      if (!st.noEn && Math.abs(p.x + p.w / 2 - e.x - e.w / 2) < 170 && (f + e.pho) % e.per === 0) st.hz.push({ k: 'proj', skin: 'bomb2', mode: 'hurt', explode: 1, x: e.x + e.w / 2, y: e.y + e.h, vx: e.dir * 0.5, vy: 0, g: 0.2, life: 240, sz: 5 });
      return; }
    case 41: { e.ax = e.ax0; var sdx2 = p.x + p.w / 2 - e.ax0 - e.w / 2, sdy2 = p.y - e.ay0;   // rope spider: hangs near the ceiling on a thread; drops down when the hero is right under it, spits webs (they slow him) when he is near
      if (e.s === 0) { e.x = e.ax0; e.y = e.ay0 + 6; if (e.cd > 0) e.cd--; else if (Math.abs(sdx2) < 24 && sdy2 > 20 && sdy2 < 170 && !st.noEn) { e.s = 1; e.tm = 0; e.ty = Math.min(e.ay0 + e.len, p.y - 6); }
        if (!st.noEn && Math.abs(sdx2) < 140 && sdy2 > 0 && (f + e.pho) % 150 === 0) { var wd = Math.max(1, Math.sqrt(sdx2 * sdx2 + sdy2 * sdy2)); st.hz.push({ k: 'proj', skin: 'web', mode: 'slow', x: e.x + e.w / 2, y: e.y + e.h, vx: sdx2 / wd * 1.3, vy: sdy2 / wd * 1.3, g: 0.02, life: 200, sz: 5 }); } }
      else if (e.s === 1) { e.y += 2.6; if (e.y >= e.ty) { e.s = 2; e.tm = 0; } }
      else if (e.s === 2) { if (++e.tm > 40) e.s = 3; }
      else { e.y -= 1.3; if (e.y <= e.ay0 + 6) { e.s = 0; e.cd = 90; } }
      return; }
    case 42: {   // buried mine: sits in plain sight; anything walking over it sets it off and is thrown about five tiles up (nobody dies)
      if (e.s === 1) { if (--e.tm <= 0) { e.alive = false; e.dt = 14; } return; }
      var tb = { x: e.x - 1, y: e.y - 5, w: e.w + 2, h: e.h + 5 }, boom = false, mj, mo;
      if (!p.dead && overlap(p, tb) && p.vy >= -0.1) { p.vy = -7.4; p.ground = false; p.mv = -1; p.coy = 0; p.tcd = 30; boom = true; }
      for (mj = 0; mj < st.en.length && !boom; mj++) { mo = st.en[mj]; if (mo !== e && mo.alive && !mo.hid && (mo.t === 0 || mo.t === 1 || mo.t === 3 || mo.t === 32 || mo.t === 33 || mo.t === 35 || mo.t === 36 || (mo.t === 29 && !mo.fly)) && overlap(mo, tb)) { mo.vy = -8.4; mo.ground = false; boom = true; } }
      if (boom) { e.s = 1; e.tm = 10; ev(st, 'burst', e.x + e.w / 2, e.y); ev(st, 'spring', e.x, e.y); }
      e.ax = e.x; return; }
    case 28: { e.x += e.vx; e.ax = e.x; if (++e.tm > 1200 || e.x > p.x + 520 || e.x < p.x - 560) { e.alive = false; e.dt = 10; } return; }   // giant cannonball: flies straight through everything, can be ridden
    case 24: { e.tm++; var sc0 = e.cnt | 0;   // squid: short rests between jets in a random diagonal direction at a random speed (all choices hash the squid's own counter, so every run of the sim is identical)
      if (e.s === 0) { e.vx *= 0.9; e.vy *= 0.9; if (e.tm > e.wait) { var ha = hash(e.id | 0, sc0, 31), sd = 1.2 + (hash(e.id | 0, sc0, 34) % 20) / 10, sgx = ha % 2 ? 1 : -1, sgy = (ha >> 1) % 2 ? 1 : -1, ang = 0.35 + ((ha >> 2) % 100) / 100 * 0.9; e.jx = sgx * Math.cos(ang) * sd; e.jy = sgy * Math.sin(ang) * sd; e.cnt = sc0 + 1; e.s = 1; e.tm = 0; e.dur = 20 + hash(e.id | 0, sc0, 35) % 24; } }
      else { var kk = 1 - e.tm / e.dur; e.vx = e.jx * kk; e.vy = e.jy * kk; if (e.tm > e.dur) { e.s = 0; e.tm = 0; e.wait = 8 + hash(e.id | 0, sc0, 33) % 30; } }
      var okSq = function (xx, yy) { return isW(tileAt(st, Math.floor((xx + e.w / 2) / TS), Math.floor((yy + e.h / 2) / TS))) && !boxHit(st, xx, yy, e.w, e.h) && Math.abs(xx - e.ax0) < e.rx && Math.abs(yy - e.ay0) < e.ry; };
      var qx = e.x + e.vx, qy = e.y + e.vy;
      if (okSq(qx, qy)) { e.x = qx; e.y = qy; }
      else if (okSq(qx, e.y)) { e.x = qx; e.jy = -e.jy; e.vy = -e.vy; }
      else if (okSq(e.x, qy)) { e.y = qy; e.jx = -e.jx; e.vx = -e.vx; }
      else { e.jx = -e.jx; e.jy = -e.jy; e.vx = -e.vx; e.vy = -e.vy; if (e.s === 0) e.tm = e.wait; }   // boxed in: jet away at once
      if (e.vx) e.dir = e.vx > 0 ? 1 : -1; e.ax = e.x; return; }
    case 25: { var scx = p.x + p.w / 2, ex = e.x + e.w / 2, dsx = scx - ex;   // water strider: skates on the surface after the hero, never leaves it
      var near = Math.abs(dsx) < 170 && p.y > e.sy - 90 ? 1 : 0, vx25 = near ? (Math.abs(dsx) < 6 ? 0 : (dsx > 0 ? 1 : -1) * (e.s === 1 ? 1.5 : 0.95)) : 0;
      if (near && !e.s && Math.abs(dsx) < 60) e.s = 1; if (e.s === 1 && ++e.tm > 40) { e.s = 0; e.tm = -60; }
      if (!near) { var hx25 = e.ax0 - ex; vx25 = Math.abs(hx25) < 3 ? 0 : (hx25 > 0 ? 0.4 : -0.4); }
      var nx25 = e.x + vx25, sc25 = Math.floor((nx25 + e.w / 2 + (vx25 > 0 ? e.w / 2 : -e.w / 2)) / TS);
      if (vx25 && isW(tileAt(st, sc25, Math.floor((e.sy + 2) / TS))) && !isW(tileAt(st, sc25, Math.floor((e.sy - 3) / TS))) && nx25 > e.mn && nx25 + e.w < e.mx) { e.x = nx25; e.dir = vx25 > 0 ? 1 : -1; }
      e.y = e.sy - e.h + 3 + Math.sin(f * 0.2 + e.id) * 0.6; e.ax = e.x; return; }
    case 26: { var pcx2 = e.ax0 + e.rg * tri(f * e.sp + e.ph), pcy2 = e.ay0 + Math.sin(f * 0.04 + e.ph * 6.283) * 4, nd = Math.abs(p.x + p.w / 2 - pcx2) < 62 && Math.abs(p.y + p.h / 2 - pcy2) < 46;   // pufferfish: swells up when the hero gets close
      e.inf = Math.max(0, Math.min(1, (e.inf || 0) + (nd ? 0.08 : -0.025))); e.w = 12 + 12 * e.inf; e.h = 10 + 10 * e.inf; e.x = pcx2 - e.w / 2; e.y = pcy2 - e.h / 2; e.dir = tri((f + 1) * e.sp + e.ph) > tri(f * e.sp + e.ph) ? 1 : -1; e.ax = pcx2; return; }
    case 27: { var ph27 = (f + e.pho) % 200; e.s = ph27 < 110 ? 0 : ph27 < 140 ? 1 : 2; e.ax = e.x; return; }   // electric eel: idle, charges (warning sparks), zaps along its whole body
  }
}
// ------------------------------------------------------------------ theme hazards (L.hz): objects that drop from above after a warning, lightning, rolling things; all of it is a function of the frame number and the hero, so the planner's look-ahead sees it exactly
// Y of the first solid tile at or below y0 in the column of x (where falling hazards land).
function groundY(st, x, y0) { var c = Math.floor(x / TS), R = st.L.rows || ROWS, r = Math.max(0, Math.floor(y0 / TS)); for (; r < R; r++) if (SOL[tileAt(st, c, r)]) return r * TS; return R * TS; }
// Encase the hero in ice for 80 frames; refused during the cooldown, as a star or when dead.
function freezeHero(st) { var p = st.p; if (p.frz > 0 || p.frzcd > 0 || p.star > 0 || p.dead) return false; p.frz = 80; p.vx = 0; ev(st, 'freeze', p.x, p.y); return true; }
// What a theme hazard does on contact: freeze, instant kill (never through a star), or ordinary damage.
// immunities: some enemies shrug off flames (stone, fire things, armour, big things, anything swimming in liquid: the water puts the fire out), more of them shrug off snowballs (machines, ghosts, electric, fire, stone, shells, big things); water creatures can be frozen but not burnt, flying machines can be burnt but not frozen
var FIRE_PROOF = { 5: 1, 12: 1, 14: 1, 22: 1, 27: 1, 28: 1, 32: 1 }, FREEZE_PROOF = { 4: 1, 5: 1, 6: 1, 8: 1, 11: 1, 12: 1, 14: 1, 18: 1, 20: 1, 22: 1, 27: 1, 28: 1, 38: 1, 40: 1 };
function fireProof(st, e) {
  if (e.spk) return true;   // spiked flyers: only ice stops them
  if (FIRE_PROOF[e.t] || (e.t === 23 && e.skin !== 'weed') || (e.t === 29 && e.skin === 'fire')) return true;
  if (e.t === 35) return false;   // the shield bearer's shield is handled by the fireball's direction
  return isW(tileAt(st, Math.floor((e.x + e.w / 2) / TS), Math.floor((e.y + e.h / 2) / TS)));
}
function freezeProof(e) { return !!FREEZE_PROOF[e.t] || (e.t === 23 && e.skin !== 'snowball') || (e.t === 29 && e.skin === 'fire'); }
function hzEffect(st, o) {
  var p = st.p;
  if (o.mode === 'slow') { if (p.star <= 0) p.slow = 200; return; }   // a spider's web: half speed for a while
  if (o.mode === 'freeze') freezeHero(st); else if (o.mode === 'kill') { if (p.star <= 0 && !(p.frz > 0)) dieNow(st, o.skin); } else hurt(st, o.skin);
}
// A falling hazard hit the ground: burst, and a crater-type one smashes nearby bricks and may punch a hole in the floor.
function hzImpact(st, o) {
  var c = Math.floor(o.x / TS), R = st.L.rows || ROWS, r = Math.floor((o.y + o.sz) / TS);
  ev(st, 'burst', o.x, o.y);
  if (o.crater) {
    for (var dc = -1; dc <= 1; dc++) for (var dr = -1; dr <= 1; dr++) if (tileRaw(st, c + dc, r + dr) === T.BRICK) { setTile(st, c + dc, r + dr, T.AIR); ev(st, 'brick', (c + dc) * TS + 8, (r + dr) * TS + 8); }
    var tr = r; if (tileRaw(st, c, tr) !== T.SOLID) tr = r + 1;   // the floor tile the rock struck
    if (tileRaw(st, c, tr) === T.SOLID && tileRaw(st, c, tr - 1) === T.AIR && SOL[tileRaw(st, c, tr + 1)] && SOL[tileRaw(st, c, tr + 2)] && st.L.tiles[c * R + tr] === T.SOLID && Math.abs(c * TS - st.L.goalX) > 90 && c * TS > st.L.start.x + 70) { setTile(st, c, tr, T.AIR); ev(st, 'brick', c * TS + 8, tr * TS + 8); }   // a one-tile dent, never a pit
  }
}
// Advance theme hazards: spawn on their period (position derived from hash of seed + frame, so it is reproducible),
// then move the falling / lightning / rolling objects and apply their effect to the hero.
function hzStep(st, f) {
  var L = st.L, p = st.p, hz = L.hz, pcx = p.x + p.w / 2, i, d, o;
  if (hz && !st.noEn && f > 100 && !(L.arena && pcx > L.arena.c0 * TS - 40)) for (i = 0; i < hz.length; i++) { d = hz[i];
    if ((f + d.off) % d.per !== 0 || pcx < (d.x0 || 0) || pcx > (d.x1 || 1e9)) continue;
    var hh = hash(L.seed | 0, (d.id | 0) * 977 + f, 5), jit = (hh % 1001) / 1000 - 0.5;
    if (d.k === 'fall') {
      var x = Math.max(14, Math.min(L.w * TS - 14, pcx + p.face * (d.lead || 0) + jit * 2 * (d.spread || 40))), y0, gy;
      if (d.ceil) { var cr = Math.floor(p.y / TS), found = -1; for (var q = 0; q < 9; q++) { if (SOL[tileAt(st, Math.floor(x / TS), cr - q)]) { found = cr - q; break; } } if (found < 0) continue; y0 = (found + 1) * TS + 4; }
      else { y0 = Math.max(-10, p.y - 150); if (boxHit(st, x - 4, y0, 8, 8)) continue; }
      gy = groundY(st, x, y0 + 8); if (gy - y0 < 24) continue;
      st.hz.push({ k: 'fall', skin: d.skin, mode: d.mode, crater: d.crater, x: x, y: y0, vy: d.ceil ? 0 : 1.2, wt: d.warn, gy: gy, sz: d.sz || 5, sk: 0 });
    } else if (d.k === 'bolt') {
      var bx = Math.max(14, Math.min(L.w * TS - 14, pcx + p.face * (d.lead || 0) + jit * 2 * (d.spread || 40)));
      st.hz.push({ k: 'bolt', skin: d.skin, mode: d.mode, x: bx, gy: groundY(st, bx, Math.max(0, p.y - 60)), wt: d.warn, sk: 0, y: 0, sz: 0 });
    } else if (d.k === 'shot') {   // a free-flying cannonball coming in from off-screen at about the hero's height
      var sdir = d.dir || -1, sx = pcx + (sdir < 0 ? 270 : -270), sy = Math.max(10, Math.min((L.rows || ROWS) * TS - 20, p.y + p.h - 8 + jit * 2 * (d.spread || 30))), nb = 0;
      if (sx < 20 || sx > L.w * TS - 20) continue;
      for (var e3 = 0; e3 < st.en.length; e3++) if (st.en[e3].alive && st.en[e3].t === E.BULLET && Math.abs(st.en[e3].x - pcx) < 330) nb++; if (nb >= 3) continue;
      st.en.push({ t: E.BULLET, x: sx, y: sy, w: 12, h: 10, vx: sdir * (d.spd || 1.9), vy: 0, dir: sdir, alive: true, dt: 0, tm: 0, ground: false, sh: 0, kg: 0, s: 0, inv: 0 });
    } else if (d.k === 'bigball') {   // a giant cannonball overtaking the hero from behind: land on top of it and it carries him forward over anything
      var bx = pcx - 300, busy2 = false; if (bx < 30) continue;
      for (var e4 = 0; e4 < st.en.length; e4++) if (st.en[e4].alive && st.en[e4].t === E.BIGBALL) busy2 = true; if (busy2) continue;
      st.en.push({ t: E.BIGBALL, x: bx, y: p.y + p.h - 16, w: 38, h: 32, vx: d.spd || 1.7, vy: 0, dir: 1, alive: true, dt: 0, tm: 0, ground: false, sh: 0, kg: 0, s: 0, inv: 0, ax: bx });
    } else if (d.k === 'roll') {
      var rx = pcx + (d.dir < 0 ? 250 : -250), rc = Math.floor(rx / TS), rr0 = Math.max(0, Math.floor(p.y / TS) - 5), rrow = -1, busy = false;
      if (rx < 40 || rx > L.w * TS - 60) continue;
      for (var e2 = 0; e2 < st.en.length; e2++) if (st.en[e2].alive && st.en[e2].t === E.ROLL && Math.abs(st.en[e2].x - rx) < 160) busy = true; if (busy) continue;
      for (var rq = rr0; rq < rr0 + 11; rq++) if (SOL[tileAt(st, rc, rq)] && !SOL[tileAt(st, rc, rq - 1)] && !isW(tileAt(st, rc, rq - 1))) { rrow = rq; break; }
      if (rrow < 0 || Math.abs(rrow * TS - (p.y + p.h)) > 4 * TS) continue;
      var rs = d.sz || 14; st.en.push({ t: E.ROLL, skin: d.skin, mode: d.mode, x: rx, y: rrow * TS - rs, w: rs, h: rs, vx: 0, vy: 0, spd: d.spd || 1.5, dir: d.dir || -1, alive: true, dt: 0, ground: false, sh: 0, kg: 0, s: 0, tm: 0, inv: 0, ax: rx, rot: 0 });
    }
  }
  for (i = st.hz.length - 1; i >= 0; i--) { o = st.hz[i];
    if (o.wt > 0) { o.wt--; if (o.wt === 0 && o.k === 'bolt') o.sk = 9; continue; }
    if (o.k === 'bolt') { if (o.sk > 0) { o.sk--; if (!p.dead && Math.abs(pcx - o.x) < 8 && p.y < o.gy) hzEffect(st, o); if (o.sk === 0) { ev(st, 'burst', o.x, o.gy); st.hz.splice(i, 1); } } continue; }
    if (o.k === 'proj') { o.vy += o.g; o.x += o.vx; o.y += o.vy; o.rot = (o.rot || 0) + 0.3 * (o.vx > 0 ? 1 : -1);
      if (!p.dead && o.x + o.sz > p.x && o.x - o.sz < p.x + p.w && o.y + o.sz > p.y && o.y - o.sz < p.y + p.h) { hzEffect(st, o); ev(st, 'burst', o.x, o.y); st.hz.splice(i, 1); continue; }
      var phit = boxHit(st, o.x - 2, o.y - 2, 4, 4);
      if (--o.life <= 0 || phit || o.y > (L.rows || ROWS) * TS + 20) { if (o.explode && phit) { if (!p.dead && Math.abs(p.x + p.w / 2 - o.x) < 34 && Math.abs(p.y + p.h / 2 - o.y) < 34) hzEffect(st, o); crackWall(st, o.x - 6, o.y, 4); crackWall(st, o.x + 6, o.y, 4); ev(st, 'burst', o.x, o.y); } st.hz.splice(i, 1); }
      continue; }
    o.vy = Math.min(7, o.vy + 0.26); o.y += o.vy;
    if (!p.dead && o.x + o.sz > p.x && o.x - o.sz < p.x + p.w && o.y + o.sz > p.y && o.y - o.sz < p.y + p.h) { hzEffect(st, o); ev(st, 'burst', o.x, o.y); st.hz.splice(i, 1); continue; }
    if (o.y >= o.gy - o.sz || boxHit(st, o.x - 3, o.y + o.sz - 2, 6, 4)) { hzImpact(st, o); st.hz.splice(i, 1); continue; }
    if (o.y > (L.rows || ROWS) * TS + 20) st.hz.splice(i, 1);
  }
}
// Boss logic by variant e.v (leaper, hovering spitter, tidal swimmer, ...): sleeps until the hero is within 190 px,
// has an invulnerability window after each hit (see hitBoss) and stays inside its arena bounds (mn / mx).
function updBoss(st, e, f) {
  var p = st.p; if (e.inv > 0) e.inv--;
  var dx = p.x + p.w / 2 - e.x - e.w / 2;
  if (!e.awake) { if (Math.abs(dx) < 190 && (!st.L.arena || st.L.arena.y0 === undefined || Math.abs(p.y - e.y) < 200)) e.awake = true; else return; }
  if (e.v === 0) {         // leaper
    e.tm++;
    if (e.ground) { e.vx = 0.0; if (e.tm > 80) { e.vy = -7.2; e.vx = (dx > 0 ? 1 : -1) * 1.5; e.tm = 0; } else e.vx = (dx > 0 ? 0.35 : -0.35); }
    moveEnt(st, e, 0.5); if (e.x < e.mn) e.x = e.mn; if (e.x + e.w > e.mx) e.x = e.mx - e.w;
  } else if (e.v === 1) {  // hovering spitter
    e.tm++; e.x = e.ax + 70 * Math.sin(f * 0.02); e.y = e.ay + 18 * Math.sin(f * 0.05);
    if (e.tm % 100 === 60) { var sx = e.x + e.w / 2, sy = e.y + e.h / 2, d = Math.max(1, Math.sqrt(dx * dx + 400)); st.ep.push({ x: sx, y: sy, vx: dx / d * 1.7, vy: 0.9, life: 260 }); ev(st, 'spit', sx, sy); }
  } else if (e.v === 3) {  // tidal swimmer (water arena)
    e.tm++; var by3 = e.ay + Math.sin(f * 0.06) * 10; e.y = by3;
    if (e.s === 0) { e.dir = dx > 0 ? 1 : -1; e.x += e.dir * 0.9; if (e.tm > 110) { e.s = 1; e.tm = 0; } } else { e.x += e.dir * 2.7; if (e.tm > 34) { e.s = 0; e.tm = 0; } }
    if (e.x < e.mn) e.x = e.mn; if (e.x + e.w > e.mx) e.x = e.mx - e.w;
  } else if (e.v === 4) {  // storm bird: hovers, drops sparks, dives
    e.tm++;
    if (e.s === 0) { e.x += (dx > 0 ? 0.8 : -0.8); e.y = e.ay + Math.sin(f * 0.07) * 8; if (e.x < e.mn) e.x = e.mn; if (e.x + e.w > e.mx) e.x = e.mx - e.w; if (e.tm % 55 === 30) st.ep.push({ x: e.x + e.w / 2, y: e.y + e.h, vx: 0, vy: 1.3, life: 160 }); if (e.tm > 150) { e.s = 1; e.tm = 0; e.tx = p.x + p.w / 2; e.ty = p.y + p.h / 2; } }
    else if (e.s === 1) { var qx = e.tx - e.x - e.w / 2, qy = e.ty - e.y - e.h / 2, qd = Math.max(1, Math.sqrt(qx * qx + qy * qy)); e.x += qx / qd * 3.2; e.y += qy / qd * 3.2; e.dir = qx > 0 ? 1 : -1; if (qd < 6 || e.tm > 55) { e.s = 2; e.tm = 0; } }
    else { var ux = e.ax - e.x, uy = e.ay - e.y, ud = Math.max(1, Math.sqrt(ux * ux + uy * uy)); e.x += ux / ud * 1.7; e.y += uy / ud * 1.7; if (ud < 4) { e.s = 0; e.tm = 0; } }
  } else {                 // charger
    e.tm++;
    if (e.s === 0) { e.vx = 0; if (e.tm > 45) { e.s = 1; e.dir = dx > 0 ? 1 : -1; e.tm = 0; } }
    else if (e.s === 1) { e.vx = e.dir * 2.5; if (moveEnt(st, e, 0.5)) { e.s = 2; e.tm = 0; ev(st, 'thud', e.x + e.w / 2, e.y + e.h); } }
    else { e.vx = 0; moveEnt(st, e, 0.5); if (e.tm > 60) { e.s = 0; e.tm = 0; } }
    if (e.s !== 1) moveEnt(st, e, 0.5);
    if (st.L.vgoal) { if (e.x < e.mn) e.x = e.mn; if (e.x + e.w > e.mx) e.x = e.mx - e.w; }   // chain castles: the arena has open ends, the charger stays inside
  }
}
// a cracked wall (T.CRACK) breaks along its whole column when a kicked shell runs into it or a fireball hits it
function crackWall(st, x, y, h, bomb) {   // bomb: a bomb shell / explosion also smashes plain bricks   // only the struck tile(s) break (one tile for a rolling shell / a fireball): the hole is one tile high
  var c = Math.floor(x / TS), r0 = Math.floor(y / TS), r1 = Math.floor((y + h - 1e-4) / TS), hit = false, rr;
  for (rr = r0; rr <= r1; rr++) if (tileAt(st, c, rr) === T.CRACK || (bomb && tileAt(st, c, rr) === T.BRICK)) { setTile(st, c, rr, T.AIR); hit = true; ev(st, 'brick', c * TS + 8, rr * TS + 8); }
  if (hit) st.score += 200; return hit;
}
// ground pound: a big hero holding Down in the air drops fast and smashes the bricks / heavy slabs it lands on, falling on through the hole
function poundBreak(st, p, row) {
  var c0 = Math.floor(p.x / TS), c1 = Math.floor((p.x + p.w - 1e-4) / TS), hit = false, c, t;
  for (c = c0; c <= c1; c++) { t = tileAt(st, c, row); if (t === T.POUND || t === T.BRICK) { setTile(st, c, row, T.AIR); hit = true; ev(st, 'brick', c * TS + 8, row * TS + 8); } }
  if (hit) st.score += 100; return hit;
}
// Boss takes damage (stomp / fireball / shell): ignored during invulnerability frames; at 0 hp it dies, awards points and
// decrements st.boss (the castle goal opens when st.boss reaches 0).
function hitBoss(st, e, dmg) {
  if (e.inv > 0) return false;
  e.hp -= dmg; e.inv = 55; ev(st, 'bosshit', e.x + e.w / 2, e.y);
  if (e.hp <= 0) { e.alive = false; e.dt = 70; st.score += 3000; st.boss--; ev(st, 'bossdead', e.x + e.w / 2, e.y); }
  return true;
}

// Route tracking for the planner / validator: has the current stage goal been reached (key, switch, door, teleport, power-up, kick, tile change, position)?
function stageDone(st, g) {
  if (g.sec && st.skipSec) return true;   // the auto player that aims for the normal exit skips the stages that lead to a secret entrance
  switch (g.k) {
    case 'key': return ((st.kb >> g.g) & 1) === 1;
    case 'sw': return ((st.sb >> g.g) & 1) === 1;
    case 'door': return st.dg[g.i] === 1;
    case 'tele': return st.tc >= g.n;
    case 'pw': return g.v === 'notmini' ? !st.p.mini : g.v === 'big' ? st.p.big : g.v === 'mini' ? !!st.p.mini : g.v === 'fire' ? st.p.pw === 2 : g.v === 'snow' ? st.p.pw === 5 : true;
    case 'frozen': for (var fz = 0; fz < st.en.length; fz++) { var fe = st.en[fz]; if (fe.alive && fe.frz > 0 && Math.abs(fe.x + fe.w / 2 - g.x) < 24) return true; } return false;   // the enemy standing at x is frozen (it is about to become a platform)
    case 'kick': if (st.p.pw === 2) return true; for (var kq = 0; kq < st.en.length; kq++) if (st.en[kq].alive && st.en[kq].t === 3 && st.en[kq].sh === 2 && st.en[kq].dir === (g.d || 1)) return true; return false;
    case 'tile': return tileAt(st, g.c, g.r) === T.AIR && (g.x2 === undefined || st.p.x + st.p.w <= g.x2);   // x2: the hero must still stand in front of the wall (he has to pass the hole afterwards)
    case 'band': return st.p.ground && Math.abs(st.p.y + 7 - g.y) < 10 && st.p.x + 6 >= g.x && st.p.x + 6 <= g.x2;   // standing on the ground at that height anywhere in an x window
    case 'at': return st.p.ground && Math.abs(st.p.x + 6 - g.x) < 20 && Math.abs(st.p.y + 7 - g.y) < 10;
    case 'perch': if (!(st.p.ground && Math.abs(st.p.vx) < 0.7 && Math.abs(st.p.x + 6 - g.x) < 8 && Math.abs(st.p.y + 7 - g.y) < 10)) return false; for (var pq = 0; pq < st.en.length; pq++) { var pe = st.en[pq]; if (pe.alive && pe.frz > 0 && Math.abs(pe.x + pe.w / 2 - g.x) < 24) return true; } return false;   
    case 'xle': return st.p.x <= g.x;   // chain castles that run left: the arena door
    case 'xge': return st.p.x >= g.x && (g.x2 === undefined || (st.p.x <= g.x2 && st.p.ground));   // x2: the stage ends in a window on the ground (so the next segment starts from its own seam, not from somewhere beyond its pickups)
    case 'got': if (!st.picked) return false; for (var gq = 0; gq < st.it.length; gq++) if (st.it[gq].alive) return false; return true;   // the box's item has been collected
    case 'used': return tileAt(st, g.c, g.r) === T.USED;   // a box was opened
    case 'goal': return st.p.won;
    case 'ropeDone': return st.p.ground && !st.p.rope && st.p.x + st.p.w / 2 >= g.x;   // rope gap crossed: standing on the far ledge
    case 'near': return Math.abs(st.p.x + 6 - g.x) < (g.r || 20) && Math.abs(st.p.y + 7 - g.y) < (g.r || 20);   // swim waypoint: hero centre within r px (any state, used by underwater stages)
  }
  return true;
}
// ------------------------------------------------------------------ the step
// Advance the world by one frame. Order matters: hero timers and platforms, water / vines / duck, hero x then y movement,
// fireballs, cannons, enemies and hazards, items, collectibles, keys / doors / switches, enemy contact (stomp rules),
// then environmental death checks (spikes, lava, poison, fire, scrollers, pit, timer) and the goal.
// Perf: index of the level's coins sorted by x (ord = coin indices, xs = their x), cached on L; rebuilt if the coin array changes.
function coinIndex(L) {
  var cs = L.coins, ord = [], i; for (i = 0; i < cs.length; i++) ord.push(i);
  ord.sort(function (a, b) { return cs[a].x - cs[b].x || a - b; });
  var xs = new Float64Array(ord.length); for (i = 0; i < ord.length; i++) xs[i] = cs[ord[i]].x;
  var ix = { a: cs, n: cs.length, ord: ord, xs: xs }; Object.defineProperty(L, 'coinIx', { value: ix, writable: true, configurable: true });   // non-enumerable: stays out of any serialisation / key scan of L
  return ix;
}
function step(st, inp) {
  var L = st.L, p = st.p, f = st.f, i, e;
  if (p.dead || p.won) { st.f++; return; }
  if (p.slow > 0) p.slow--;
  if (p.frz > 0) { p.frz--; inp = 0; p.vx = 0; if (p.frz === 0) { p.frzcd = 150; p.inv = Math.max(p.inv, 30); } } else if (p.frzcd > 0) p.frzcd--;   // an ice block cannot move
  if (p.trap >= 0) { var tce = st.en[p.trap]; if (tce && tce.alive && tce.s === 0) { p.x = tce.x + tce.w / 2 - p.w / 2; p.y = tce.y + tce.h - p.h; p.vx = 0; p.vy = 0; inp = 0; } else { p.trap = -1; p.vy = -2.6; } }   // held in a shut clam
  var left = inp & 1, right = inp & 2, spinIn = inp & 64, jump = (inp & 4) || spinIn, run = inp & 8, up = inp & 32, down = inp & 16, dir = (right ? 1 : 0) - (left ? 1 : 0);
  // --- switch timer (bricks are coins while active): never leave the hero stuck inside a brick when it ends
  if (st.sw > 0) { st.sw--; if (st.sw === 0) { var guard = 0; while (boxHit(st, p.x, p.y, p.w, p.h) && guard++ < 40) p.y -= 1; } }
  // --- platforms
  for (i = 0; i < st.mo.length; i++) { var m = L.movers[i];
    if (m.kind === 3) { var ms = st.mo[i];
      if (ms.s === 0) { if (p.mv === i) { ms.s = 1; ms.t = 20; } } else if (ms.s === 1) { if (--ms.t <= 0) { ms.s = 2; ms.vy = 0; } }
      else if (ms.s === 2) { ms.vy = Math.min(6, ms.vy + 0.3); ms.off += ms.vy; if (ms.off > 260) { ms.s = 3; ms.t = 260; } }
      else { if (--ms.t <= 0) { ms.s = 0; ms.off = 0; ms.vy = 0; } } } }
  for (i = 0; i < st.mo.length; i++) { var m2 = L.movers[i], k2 = m2.kind | 0, ms2 = st.mo[i], on2 = p.mv === i && p.ground;
    if (k2 === 5) { if (on2 && dir) ms2.ox = Math.max(-m2.amp, Math.min(m2.amp, ms2.ox + dir * 1.3)); }
    else if (k2 === 6) { if (on2 && (up || down)) ms2.off = Math.max(-m2.amp, Math.min(m2.amp, ms2.off + ((down ? 1 : 0) - (up ? 1 : 0)) * 1.3)); }
    else if (k2 === 9) { ms2.off = on2 ? Math.min(m2.amp, ms2.off + 0.9) : Math.max(0, ms2.off - 0.5); }
    else if (k2 === 10) { ms2.off = on2 ? Math.max(-m2.amp, ms2.off - 0.9) : Math.min(0, ms2.off + 0.5); }
    else if (k2 === 12) { var pr = L.movers[m2.pair], ps = st.mo[m2.pair], tot = m2.amp; if (on2) { ms2.off = Math.min(tot, ms2.off + 0.9); } else if (p.mv === m2.pair && p.ground) { ms2.off = Math.max(-tot, ms2.off - 0.9); } else { ms2.off += ms2.off > 0 ? -0.4 : ms2.off < 0 ? 0.4 : 0; if (Math.abs(ms2.off) < 0.4) ms2.off = 0; } } }
  // platform positions this frame and next: a riding hero is moved by the difference so it sticks to the platform
  var mp0 = null, mp1 = null;
  if (st.mo.length) { mp0 = []; mp1 = []; for (i = 0; i < st.mo.length; i++) { mp0.push(movPos(st, i, f)); mp1.push(movPos(st, i, f + 1)); } }
  if (p.mv >= 0 && p.ground && movOn(st, p.mv, f + 1)) { p.x += mp1[p.mv].x - mp0[p.mv].x; p.y += mp1[p.mv].y - mp0[p.mv].y; }
  // --- water & currents: swimming state, current push, splash event and the air meter (drowning damage when empty)
  var cx0 = p.x + p.w / 2, cell = tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h * 0.5) / TS));
  if (cell === T.SLP && isW(tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h * 0.5) / TS) - 1))) cell = T.WATER;   // a submerged slope cell: its open half still holds water (the swimmer on a sea-floor slope keeps swimming)
  var inW = isW(cell), feetW = isW(tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h - 1) / TS)));
  var curPush = cell === T.CURL ? -0.05 : cell === T.CURR ? 0.05 : 0, curUp = cell === T.CURU ? -0.4 : 0;
  if (inW !== p.wasW) { ev(st, 'splash', cx0, p.y + p.h / 2, inW ? 1 : 0); p.wasW = inW; }
  if (inW) { if (!st.noEn) p.air--; if (p.air <= 0) { p.air = 0; if (p.dtick++ % 55 === 0) hurt(st, 'drown'); } } else { p.air = Math.min(AIRMAX, p.air + 8); p.dtick = 0; }
  // jump pressed this frame (edge), used for the jump buffer and swim strokes
  var jEdge = jump && !p.jheld;
  // --- vines
  if (!p.climb && !p.rope && up && cell === T.VINE) { p.climb = true; p.vx = 0; p.vy = 0; p.ground = false; p.mv = -1; }
  if (p.climb) {
    if (cell !== T.VINE && !(tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h - 1) / TS)) === T.VINE)) p.climb = false;
    else if (jEdge) { p.climb = false; p.vy = P.JUMP * 0.85; p.vx = dir * 1.6; }
    else {
      var cvx = dir * 1.1, cvy = up ? -1.2 : down ? 1.2 : 0;
      if (cvx && !boxHit(st, p.x + cvx, p.y, p.w, p.h)) p.x += cvx; if (cvy && !boxHit(st, p.x, p.y + cvy, p.w, p.h)) p.y += cvy;
      p.vx = 0; p.vy = 0; p.jheld = !!jump; p.anim += 0.1; if (p.y + p.h < 0) p.climb = false;
    }
  }
  var ropeHeld = (st.L.ropes || p.rope) ? ropeStep(st, p, up, down, dir, jEdge, jump) : false;   // rope swing: hanging on a rope skips the normal movement
  // --- duck: a big hero holding Down on the ground crouches to the small height and slides on with its momentum (cannot steer): the way through a one-tile hole without losing the power
  if (p.big && !p.mini && !p.climb && !ropeHeld) {
    if (!p.duck && p.ground && down && !inW) { p.duck = 1; p.y += p.h - P.SH; p.h = P.SH; }
    else if (p.duck && (!down || !p.ground) && !boxHit(st, p.x, p.y + p.h - P.BH, p.w, P.BH)) { p.y -= P.BH - P.SH; p.h = P.BH; p.duck = 0; }
  } else if (p.duck) p.duck = 0;
  // 'carried' = horizontal movement inherited from conveyors / platforms below; skipped entirely while climbing a vine
  var carried = 0;
  if (!p.climb && !ropeHeld) {
    if (p.duck) dir = 0;
    // --- run / P-meter
    var maxv = run ? P.RUN : P.WALK, onIce = false, inMud = false;
    if (L.hasIce && p.ground) { onIce = tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h + 0.5) / TS)) === T.ICE; }
    if (p.ground && p.mv >= 0 && L.movers[p.mv].kind === 14) onIce = true;
    if (L.hasMud) { inMud = tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h * 0.6) / TS)) === T.MUD; if (inMud) maxv *= 0.5; }
    if (p.ground && run && dir && dir * p.vx > 0 && Math.abs(p.vx) >= P.RUN - 0.06) { if (p.pm < P.PMAX) p.pm++; } else if (p.ground) p.pm = Math.max(0, p.pm - 2); else if (!run) p.pm = Math.max(0, p.pm - 0.5);
    var pfull = p.pm >= P.PMAX && run && !st.noPM; if (pfull) maxv = P.PRUN;
    if (p.slow > 0) maxv *= 0.5;
    if (inW) maxv *= p.fin > 0 ? 1.0 : 0.65;
    if (dir) {
      var tv = dir * maxv, acc = p.ground ? (onIce ? P.ACCG * 0.3 : P.ACCG) : P.ACCA; if (p.ground && dir * p.vx < 0) acc *= (onIce ? 1 : 2);
      // air control peaks at the top of a jump: steering is sharper while the hero floats, so a jump can be aimed mid-air
      if (!p.ground && !inW && Math.abs(p.vy) < P.APEX) acc *= P.APEXA;
      // non-linear ground acceleration: a standing start is half-strength (heavy first step), full strength from half speed up, so the run-up feels weighted without slowing top speed
      if (p.ground && !onIce && dir * p.vx >= 0) acc *= 0.5 + 0.5 * Math.min(1, 2 * Math.abs(p.vx) / maxv);
      if (p.vx < tv) p.vx = Math.min(tv, p.vx + acc); else if (p.vx > tv) p.vx = Math.max(tv, p.vx - (p.ground ? P.FRIC : 0.015));
      p.face = dir;
    } else if (p.ground) { var fr2 = onIce ? P.FRIC * 0.12 : P.FRIC * (p.duck ? 0.22 : 1); if (p.vx > 0) p.vx = Math.max(0, p.vx - fr2); else p.vx = Math.min(0, p.vx + fr2); }
    // --- jump / swim
    if (p.ground) p.coy = P.COY; else if (p.coy > 0) p.coy--;
    if (jEdge) p.jbuf = P.JBUF; else if (p.jbuf > 0) p.jbuf--;
    if (inW) { p.jbuf = 0;   // a jump pressed just before entering the water must not fire on the way out
      if (jump) p.vy = Math.max(p.vy - (p.fin > 0 ? 0.5 : 0.30), p.fin > 0 ? -3.2 : -1.9); else p.vy = Math.min(p.vy + 0.10, 1.3);
      if (jEdge && !p.ground) ev(st, 'swim', p.x, p.y);
    } else {
      if (feetW && !p.ground && (jEdge || (jump && p.vy < -1.0 && p.vy > -2.2))) { p.vy = -4.6; p.jbuf = 0; ev(st, 'jump', p.x, p.y + p.h); }   // breaching the surface: a hop out of the water
      else if (p.jbuf > 0 && p.coy > 0) {
        p.vy = P.JUMP - P.JRUN * Math.abs(p.vx) / P.RUN - (pfull ? 0.7 : 0); if (p.mount) p.vy *= 1.08; if (p.mini) p.vy *= 1.15;
        if (spinIn) { p.vy *= 0.92; p.spin = 26; }
        p.jbuf = 0; p.coy = 0; p.ground = false; p.mv = -1; ev(st, spinIn ? 'spin' : 'jump', p.x, p.y + p.h);
      }
      if (p.wing > 0 && !p.ground) { if (jump) p.vy = Math.max(p.vy - 0.55, -2.8); else if (down) p.vy = Math.min(p.vy + 0.3, 3); else p.vy = Math.min(p.vy, 1.2); }
      var g = p.vy < 0 ? ((jump || p.tcd > 18) ? P.GUP : P.GCUT) : P.GDN;
      if (Math.abs(p.vy) < P.APEX) g *= P.APEXK;   // apex hang: gravity eases off around the top of the arc, so jumps float a moment before dropping (non-linear y speed)
      // fast-fall: a small hero holding Down in the air drops faster (the big hero uses the ground pound instead)
      var fastFall = down && !p.big && p.vy > 0;
      if (fastFall) g += P.FASTG;
      p.vy = Math.min(inMud ? 1.6 : fastFall ? P.FAST : P.MAXFALL, p.vy + g);
      if (p.pw === 3 && !p.ground && p.vy > 1.0 && jump) { p.vy = 1.0; p.glide = true; } else p.glide = false;
    }
    if (p.spin > 0) p.spin--;
    p.jheld = !!jump;
    if (inW) { p.vx += curPush; p.vy += curUp; if (curUp) p.vy = Math.max(p.vy, -2.6); }
    if (L.winds) for (i = 0; i < L.winds.length; i++) { var wz = L.winds[i]; if ((!wz.per || ((f + (wz.ph | 0)) % wz.per) < wz.on) && cx0 > wz.x0 && cx0 < wz.x1 && p.y + p.h / 2 > wz.y0 && p.y + p.h / 2 < wz.y1) { p.vx += wz.dx * (p.ground ? 0.35 : 1); if (wz.dx) p.vx = Math.max(-3.4, Math.min(3.4, p.vx)); if (wz.dy) { p.vy += wz.dy; if (wz.dy < 0) p.vy = Math.max(p.vy, -2.7); } } }
    if (L.whirls) for (i = 0; i < L.whirls.length; i++) { var wh = L.whirls[i], whx = cx0 - wh.x, why = p.y + p.h / 2 - wh.y, whd = Math.sqrt(whx * whx + why * why);   // whirlpool: spins the swimmer around its eye and pulls in a little
      if (whd < wh.r && whd > 1) { var wk = 1 - whd / wh.r, wt1 = wh.dir || 1; p.vx += (-why / whd * wt1 * 0.17 - whx / whd * 0.05) * wk * 1.6; p.vy += (whx / whd * wt1 * 0.12 - why / whd * 0.035) * wk * 1.6; if (wh.drain) { p.vx -= whx / whd * 0.13 * wk * 1.6; p.vy -= why / whd * 0.13 * wk * 1.6 - 0.02; if (whd < 8 && !p.dead) dieNow(st, 'drain'); } p.vx = Math.max(-2.6, Math.min(2.6, p.vx)); p.vy = Math.max(-2.4, Math.min(2.4, p.vy)); } }   // a DRAIN whirlpool pulls the swimmer to its centre, and whoever is sucked into the eye dies
    // --- conveyor under the feet
    if (p.ground) { var tb = tileAt(st, Math.floor(cx0 / TS), Math.floor((p.y + p.h + 0.5) / TS)); if (tb === T.CONVL) carried = -0.7; else if (tb === T.CONVR) carried = 0.7; }
    // --- move x
    var nx = p.x + p.vx + carried;
    var stepY = null;
    var onSl = false;
    if (p.ground) { var bb0 = p.y + p.h; for (var xo = 0; xo < 2 && !onSl; xo++) { var co = Math.floor((xo ? p.x + p.w - 1 : p.x + 1) / TS), ro = Math.floor((bb0 - 0.01) / TS); for (var dro = 0; dro < 2; dro++) { var to = tileAt(st, co, ro + dro); if (isSl(to)) onSl = true; } } }
    if (p.ground && boxHit(st, nx, p.y, p.w, p.h)) {         // walking into the foot of a slope: lift the hero onto it instead of treating its fill as a wall
      for (var lift = 1; lift <= TS && stepY === null; lift++) {
        var ny0 = p.y - lift; if (boxHit(st, nx, ny0, p.w, p.h)) continue;
        var bot0 = ny0 + p.h, sup = false, xs0 = [nx + 1, nx + p.w - 1];
        for (var xq = 0; xq < 2 && !sup; xq++) { var cq = Math.floor(xs0[xq] / TS), rq = Math.floor((bot0 - 0.01) / TS);
          for (var dq = 0; dq < 2 && !sup; dq++) { var tq = tileAt(st, cq, rq + dq); if (isSl(tq)) { var sq = slopeY(tq, cq, rq + dq, xs0[xq], st); if (sq >= bot0 - 1.5 && sq <= bot0 + TS) sup = true; } } }
        if (!sup && onSl && boxHit(st, nx, ny0 + 1, p.w, p.h)) sup = true;      // the top of a ramp: step onto the flat that continues it
        if (sup) stepY = ny0; else break;                     // free above but nothing slanted to stand on: it is a real wall
      }
    }
    if (stepY !== null) { p.x = nx; p.y = stepY; }
    else if (boxHit(st, nx, p.y, p.w, p.h)) { if (p.vx + carried > 0) p.x = Math.floor((nx + p.w - 1e-4) / TS) * TS - p.w; else p.x = (Math.floor(nx / TS) + 1) * TS; if (carried === 0 || (p.vx + carried) * p.vx <= 0) p.vx = 0; else p.vx = 0; }
    else { p.x = nx; if (p.x < 0) { p.x = 0; p.vx = 0; } }
    // --- ground pound
    if (!p.ground && p.big && down && !p.climb && !p.swim && !p.mount && p.vy > -1 && !p.pound) { p.pound = 1; p.vx = 0; ev(st, 'pound', p.x, p.y); }
    if (p.pound) { if (p.ground || p.swim || p.climb) p.pound = 0; else { p.vx = 0; p.vy = Math.max(p.vy, 8.5); } }
    // --- move y
    var ny = p.y + p.vy, wasGround = p.ground, prevB = p.y + p.h; p.ground = false; p.mv = -1;
    if (p.vy >= 0) {
      if (p.pound && boxHit(st, p.x, ny, p.w, p.h) && poundBreak(st, p, Math.floor((ny + p.h - 1e-4) / TS)) && !boxHit(st, p.x, ny, p.w, p.h)) { p.y = ny; }
      else if (boxHit(st, p.x, ny, p.w, p.h)) {
        var rr0 = Math.floor((ny + p.h - 1e-4) / TS), impact = p.vy; p.y = rr0 * TS - p.h; p.ground = true; if (p.pound) { p.pound = 0; ev(st, 'thud', p.x + p.w / 2, p.y + p.h); }
        if (!wasGround && impact > 3 && !p.pound) p.vx *= P.LANDK;   // landing skid: a hard landing sheds a little run speed, so it reads as weight rather than sliding on
        if (tileAt(st, Math.floor((p.x + p.w / 2) / TS), rr0) === T.SPRING && p.vy > 1) { p.vy = jump ? -11.8 : -8.8; p.ground = false; ev(st, 'spring', p.x, p.y + p.h); } else p.vy = 0;
      } else if ((p.mini || p.star > 0) && !down && miniSurface(st, p, ny)) {
        var rrw = Math.floor((ny + p.h - 1e-4) / TS); p.y = rrw * TS - p.h; p.ground = true; p.vy = 0;
      } else {
        var landed = false;
        for (var mi = 0; mi < st.mo.length; mi++) { var q1 = mp1[mi], mw = L.movers[mi].w;
          if (movOn(st, mi, f + 1) && p.x + p.w > q1.x + 1 && p.x < q1.x + mw - 1 && prevB <= q1.y + 2 + Math.max(0, q1.y - mp0[mi].y) && ny + p.h >= q1.y) { p.y = q1.y - p.h; p.vy = 0; p.ground = true; p.mv = mi; landed = true; if (L.movers[mi].kind === 8) { p.vy = jump ? -11.4 : -8.6; p.ground = false; p.mv = -1; ev(st, 'spring', p.x, p.y + p.h); } break; } }
        // ledge forgiveness: feet that just miss the top corner of a block (within CORN px, toward the held direction first) are slid onto it and land
        if (!landed && !p.climb && !p.pound && !p.ground) {
          var ldir = dir || (p.vx >= 0 ? 1 : -1);
          for (var ln = 1; ln <= P.CORN && !landed && p.vx * ldir >= 0; ln++) { var lx2 = p.x + ldir * ln;   // only forward: never back onto the ledge just walked off
            var lY = Math.floor((ny + p.h - 1e-4) / TS) * TS - p.h;   // where the feet would stand on the block: the body must be clear there and at the start (so no slide into a wall)
            if (lY >= p.y && boxHit(st, lx2, ny, p.w, p.h) && !boxHit(st, lx2, lY, p.w, p.h) && !boxHit(st, lx2, p.y, p.w, p.h)) { p.x = lx2; p.y = lY; p.vy = 0; p.ground = true; landed = true; } }
        }
        if (!landed) p.y = ny;
      }
    } else {
      if (boxHit(st, p.x, ny, p.w, p.h)) {
        // corner correction: a head that clips the edge of a block is slid sideways past the corner (up to CORN px, toward the held direction first) instead of stopping dead
        var cdir = dir || (p.vx >= 0 ? 1 : -1), nudged = false;
        for (var cn = 1; cn <= P.CORN && !nudged; cn++) for (var cs = 0; cs < 2 && !nudged; cs++) { var cx2 = p.x + (cs ? -cdir : cdir) * cn; if (!boxHit(st, cx2, ny, p.w, p.h)) { p.x = cx2; p.y = ny; nudged = true; } }
        if (!nudged) { var r = Math.floor(ny / TS); p.y = (r + 1) * TS; p.vy = 0; bump(st, r); }
      } else p.y = ny;
    }
    // --- slopes: stand on the highest of the two feet
    if (p.vy >= 0 || p.ground || inW) {
      var bot = p.y + p.h, best = 1e9, xs = [p.x + 1, p.x + p.w - 1];
      for (var xi = 0; xi < 2; xi++) { var cc = Math.floor(xs[xi] / TS), r0 = Math.floor((bot - 0.01) / TS);
        for (var dr = 0; dr < 2; dr++) { var tt = tileAt(st, cc, r0 + dr); if (isSl(tt)) { var sy = slopeY(tt, cc, r0 + dr, xs[xi], st); if (bot >= sy - (wasGround ? (tt === T.SLP ? 12 : 5) : 0) && bot <= sy + TS && sy < best) best = sy; } } }
      if (best < 1e8 && !(p.vy < 0)) { p.y = best - p.h; p.vy = 0; p.ground = true; }
      else if (best < 1e8 && inW && !boxHit(st, p.x, best - p.h, p.w, p.h)) p.y = best - p.h;   // swimming up into the body of a sea-floor slope: slide up its surface instead of sinking into it
    }
    if (p.ground && !wasGround) ev(st, 'land', p.x, p.y + p.h);
  }
  if (p.inv > 0) p.inv--;
  if (p.star > 0) p.star--;
  p.anim += Math.abs(p.vx) * 0.12;
  // --- warp ring / secret door
  if (up && !p.climb && tileAt(st, Math.floor((p.x + p.w / 2) / TS), Math.floor((p.y + p.h / 2) / TS)) === T.RING && L.rings) {
    var rc = Math.floor((p.x + p.w / 2) / TS); for (i = 0; i < L.rings.length; i++) if (L.rings[i].c === rc) { ev(st, 'warp', rc * TS, p.y, i); break; }
  }
  // --- fireballs (run key press while fire-powered)
  if ((p.pw === 4 || p.pw === 5) && run && !p.rprev && st.fb.length < 2 && !p.climb) { st.fb.push({ x: p.x + p.w / 2 + p.face * 6, y: p.y + 6, vx: p.face * (p.pw === 4 ? 2.4 : 3.0), vy: p.pw === 4 ? -3.8 : -1.6, life: 150, k: p.pw }); ev(st, 'fire', p.x, p.y); }   // wrench: a high arc that kills; snowball: bounces and freezes
  if (p.pw === 2 && run && !p.rprev && st.fb.length < 2 && !p.climb) { st.fb.push({ x: p.x + p.w / 2 + p.face * 6, y: p.y + 9, vx: p.face * 3.4, vy: 0, life: 150 }); ev(st, 'fire', p.x, p.y); }
  p.rprev = !!run;
  for (i = st.fb.length - 1; i >= 0; i--) { var b = st.fb[i]; b.vy += (b.k === 4 ? 0.2 : 0.32); b.x += b.vx;
    if (boxHit(st, b.x - 3, b.y - 3, 6, 6)) { crackWall(st, b.x + (b.vx > 0 ? 4 : -4), b.y - 2, 4); st.fb.splice(i, 1); continue; }
    b.y += b.vy; if (boxHit(st, b.x - 3, b.y - 3, 6, 6)) { if (b.k === 4) { st.fb.splice(i, 1); continue; } b.y -= b.vy; b.vy = b.k === 5 ? -2.6 : -3.2; }
    if (--b.life <= 0 || Math.abs(b.x - p.x) > 300 || b.y > (L.rows || ROWS) * TS + 10) { st.fb.splice(i, 1); continue; }
    for (var j = 0; j < st.en.length; j++) { var o = st.en[j]; if (!o.alive || o.hid) continue;
      if (b.x > o.x - 3 && b.x < o.x + o.w + 3 && b.y > o.y - 3 && b.y < o.y + o.h + 3) { if (o.t === 36) { o.frz = 260; st.fb.splice(i, 1); ev(st, 'fireburst', b.x, b.y); break; } if (o.t === 35 && (b.vx > 0 ? o.dir < 0 : o.dir > 0)) { st.fb.splice(i, 1); ev(st, 'bump', b.x, b.y); break; } if (b.k === 5) { if (o.t !== 8 && !freezeProof(o)) o.frz = 360; else ev(st, 'bump', b.x, b.y); } else if (o.t === 8) hitBoss(st, o, 1); else if (b.k === 4 ? (o.t !== 5 && o.t !== 22 && o.t !== E.BIGBALL && o.t !== 12) : !fireProof(st, o)) killEnemy(st, o, 100); else ev(st, 'bump', b.x, b.y); st.fb.splice(i, 1); ev(st, 'fireburst', b.x, b.y); break; } } }   // a snowball freezes an enemy for 5 seconds (it neither moves nor hurts); wrenches and flames kill
  // --- cannons
  if (L.cannons) for (i = 0; i < L.cannons.length; i++) { var cn = L.cannons[i];
    if (Math.abs(cn.x - p.x) < 250 && (f + cn.ph) % cn.per === 0) { var nb = 0; for (j = 0; j < st.en.length; j++) if (st.en[j].t === 4 && st.en[j].alive) nb++;
      if (nb < 3 && !st.noEn) { st.en.push({ t: 4, x: cn.x + (cn.dir > 0 ? 14 : -10), y: cn.y + 3, w: 12, h: 10, vx: cn.dir * 1.8, vy: 0, dir: cn.dir, alive: true, dt: 0, tm: 0, ground: false, sh: 0, kg: 0, s: 0, inv: 0 }); ev(st, 'cannon', cn.x, cn.y); } } }
  // --- enemies / items / projectiles
  for (i = 0; i < st.en.length; i++) { e = st.en[i]; if (!e.alive) { if (e.dt > 0) e.dt--; continue; } var oex = e.x, oey = e.y; updEnemy(st, e, f); e.dvx = e.x - oex; e.dvy = e.y - oey; }
  for (i = st.ep.length - 1; i >= 0; i--) { var pr = st.ep[i]; pr.x += pr.vx; pr.y += pr.vy; pr.vy += 0.01; if (--pr.life <= 0 || boxHit(st, pr.x - 3, pr.y - 3, 6, 6)) { st.ep.splice(i, 1); continue; }
    if (pr.x > p.x - 3 && pr.x < p.x + p.w + 3 && pr.y > p.y - 3 && pr.y < p.y + p.h + 3) { st.ep.splice(i, 1); hurt(st, 'shot'); } }
  hzStep(st, f);
  for (i = 0; i < st.it.length; i++) { e = st.it[i]; if (!e.alive) continue;
    if (e.em > 0) { e.em--; e.y -= 1.2; continue; }
    if (e.k === 0 || e.k === 4 || e.k === 5 || ((e.k === 1 || e.k === 2) && e.vx)) { if (moveEnt(st, e)) e.vx = -e.vx; }
    else if (e.k === 3) { if (moveEnt(st, e)) e.vx = -e.vx; if (e.ground) e.vy = -4.6; }
    else { e.vy = Math.min(1, (e.vy || 0) + 0.05); if (!boxHit(st, e.x, e.y + e.vy, e.w, e.h)) e.y += e.vy; }
    if (e.y > (L.rows || ROWS) * TS + 40) { e.alive = false; continue; }
    if (overlap(p, e)) {
      e.alive = false;
      if (e.k === 0) { if (p.pw === 0 && !boxHit(st, p.x, p.y + p.h - P.BH, p.w, P.BH)) { setPw(p, 1); st.score += 200; ev(st, 'grow', p.x, p.y); } else { st.score += 300; ev(st, 'pow2', p.x, p.y); } }
      else if (e.k === 1) { exclusive(p, 'pw'); if (p.pw !== 2) { if (p.pw === 0 && boxHit(st, p.x, p.y + p.h - P.BH, p.w, P.BH)) st.score += 200; else setPw(p, 2); } st.score += 500; ev(st, 'grow', p.x, p.y); }
      else if (e.k === 10 || e.k === 11) { exclusive(p, 'pw'); var npw = e.k === 10 ? 4 : 5; if (p.pw !== npw) { if (p.pw === 0 && boxHit(st, p.x, p.y + p.h - P.BH, p.w, P.BH)) st.score += 200; else setPw(p, npw); } st.score += 500; ev(st, 'grow', p.x, p.y); }   // wrench belt / snow flower
      else if (e.k === 2) { exclusive(p, 'pw'); if (p.pw !== 3) { if (p.pw === 0 && boxHit(st, p.x, p.y + p.h - P.BH, p.w, P.BH)) st.score += 200; else setPw(p, 3); } st.score += 500; ev(st, 'grow', p.x, p.y); }
      else if (e.k === 3) { p.star = P.STAR; st.score += 1000; ev(st, 'star', p.x, p.y); }
      else if (e.k === 5) { st.coins += 5; st.score += 500; ev(st, 'treasure', p.x, p.y); }
      else if (e.k === 6) { exclusive(p, 'mini'); if (!p.mini) setMini(p); st.score += 500; ev(st, 'shrink', p.x, p.y); }
      else if (e.k === 7) { exclusive(p, 'fin'); growFor(st, p); p.fin = 1800; st.score += 500; ev(st, 'item', p.x, p.y); }
      else if (e.k === 8) { exclusive(p, 'wing'); growFor(st, p); p.wing = 900; st.score += 500; ev(st, 'item', p.x, p.y); }
      else if (e.k === 9) { st.t += 20 * 60; st.score += 300; ev(st, 'item', p.x, p.y); }
      else if (e.k === 4) { exclusive(p, 'mount'); growFor(st, p); if (!p.mount) { p.mount = 1; ev(st, 'mount', p.x, p.y); } st.score += 500; }
    } }
  // --- carried shell follows the hero
  if (p.carry >= 0) { e = st.en[p.carry]; if (!e || !e.alive) p.carry = -1; else if (!run) { e.carried = false; e.sh = 2; e.dir = p.face; e.kg = 14; e.x = p.x + p.face * 12 + (p.face < 0 ? -2 : 0); e.y = p.y + p.h - e.h; p.carry = -1; ev(st, 'kick', e.x, e.y); } else { e.x = p.x + (p.face > 0 ? p.w - 1 : -e.w + 1); e.y = p.y + p.h - e.h - 3; e.vx = 0; e.vy = 0; } }
  // --- coins & collectibles
  // Perf: only coins whose x lies in the hero's x range (+-7 px) can be touched, found by binary search in a per-level index of the coins sorted by x (same results as scanning them all)
  var cs = L.coins, cix = L.coinIx; if (!cix || cix.a !== cs || cix.n !== cs.length) cix = coinIndex(L);
  var cxs = cix.xs, clo = 0, chi = cxs.length, cmid, cxl = p.x - 7, cxh = p.x + p.w + 7;
  while (clo < chi) { cmid = (clo + chi) >> 1; if (cxs[cmid] < cxl) clo = cmid + 1; else chi = cmid; }
  for (var cj = clo; cj < cxs.length && cxs[cj] <= cxh; cj++) { i = cix.ord[cj]; if (!st.cg[i]) { var cc2 = cs[i];
    if (p.x < cc2.x + 6 && p.x + p.w > cc2.x - 6 && p.y < cc2.y + 7 && p.y + p.h > cc2.y - 7) { st.cg[i] = 1; var v = cc2.b ? (p.mount ? 100 : 50) : 10; st.coins += cc2.b ? 0 : 1; st.score += v; ev(st, 'coin', cc2.x, cc2.y, v); } } }
  var sp = L.special; if (sp) for (i = 0; i < sp.length; i++) if (!st.sg[i]) { var q = sp[i];
    if (p.x < q.x + 8 && p.x + p.w > q.x - 8 && p.y < q.y + 10 && p.y + p.h > q.y - 10) { st.sg[i] = 1; st.sc++; st.score += 200; ev(st, 'special', q.x, q.y, st.sc); } }
  var pks = L.pockets; if (pks) for (i = 0; i < pks.length; i++) if (!st.pk[i]) { var pq = pks[i]; var ddx = pq.x - (p.x + p.w / 2), ddy = pq.y - (p.y + p.h / 2); if (ddx * ddx + ddy * ddy < 15 * 15) { st.pk[i] = 1; p.air = AIRMAX; p.vy = Math.min(p.vy, -2.4); st.score += 50; ev(st, 'pocket', pq.x, pq.y); } }
  if (st.sw > 0) { var c0s = Math.floor(p.x / TS), c1s = Math.floor((p.x + p.w - 1e-4) / TS), r0s = Math.floor(p.y / TS), r1s = Math.floor((p.y + p.h - 1e-4) / TS);
    for (var cs2 = c0s; cs2 <= c1s; cs2++) for (var rs2 = r0s; rs2 <= r1s; rs2++) if (tileRaw(st, cs2, rs2) === T.BRICK) { setTile(st, cs2, rs2, T.AIR); st.coins++; st.score += 10; ev(st, 'coin', cs2 * TS + 8, rs2 * TS + 8, 10); } }
  // --- keys, locked doors, one-shot switches, teleport pads, launch barrels, route tracking
  // --- keys & doors: a key sets a bit in st.kb; a door with that bit opens when the hero touches it and its tiles turn to air
  var pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  if (p.tcd > 0) p.tcd--;   // fins and wings no longer run out: only losing a life takes a power-up away
  // route progress (crumbs) for the planner: advance st.cr when the hero passes the next waypoint of an unlocked stage
  if (L.crumbs) { var cb = L.crumbs; for (var kk = 1; kk <= 4 && st.cr + kk < cb.length; kk++) { var cq = cb[st.cr + kk]; if (cq[2] <= st.stage && Math.abs(pcx - cq[0]) < 22 && Math.abs(pcy - cq[1]) < 26) { st.cr += kk; break; } } }
  if (L.keys) for (i = 0; i < L.keys.length; i++) if (!st.kg[i]) { var ky = L.keys[i]; if (Math.abs(pcx - ky.x) < 11 && Math.abs(pcy - ky.y) < 13) { st.kg[i] = 1; st.kb |= 1 << ky.c; ev(st, 'key', ky.x, ky.y, ky.c); } }
  if (L.doors) for (i = 0; i < L.doors.length; i++) if (!st.dg[i]) { var dr = L.doors[i];
    if (dr.h) {   // a hatch in a floor / ceiling hole (a door that is crossed going down or up): opens when the hero stands on it or is right under it
      if (((st.kb >> dr.g) & 1) && pcx > dr.c0 * TS - 10 && pcx < (dr.c1 + 1) * TS + 10 && ((p.y + p.h > dr.r * TS - 6 && p.y + p.h < dr.r * TS + 6) || (p.y > (dr.r + 1) * TS - 4 && p.y < (dr.r + 1) * TS + 30))) { st.dg[i] = 1; for (var hc = dr.c0; hc <= dr.c1; hc++) setTile(st, hc, dr.r, T.AIR); ev(st, 'unlock', pcx, p.y, dr.g); }
    } else if (((st.kb >> dr.g) & 1) && Math.abs(pcx - (dr.c * TS + 8)) < 16 && p.y + p.h > dr.r0 * TS - 2 && p.y < (dr.r1 + 1) * TS) { st.dg[i] = 1; for (var rr2 = dr.r0; rr2 <= dr.r1; rr2++) setTile(st, dr.c, rr2, T.AIR); ev(st, 'unlock', dr.c * TS + 8, p.y, dr.g); } }
  if (L.switches) for (i = 0; i < L.switches.length; i++) if (!st.sg2[i]) { var sw = L.switches[i]; if (pcx > sw.c * TS - 2 && pcx < sw.c * TS + TS + 2 && pcy > sw.r * TS - 4 && pcy < sw.r * TS + TS + 4) { st.sg2[i] = 1; st.sb |= 1 << sw.g; setTile(st, sw.c, sw.r, T.SWUSED); ev(st, 'switch', sw.c * TS + 8, sw.r * TS, sw.g); } }
  // teleport pads and launch barrels: p.tcd is a short cooldown so the hero cannot re-trigger them at once
  if (L.tele && p.tcd === 0) for (i = 0; i < L.tele.length; i++) { var tp = L.tele[i]; if (pcx > tp.c * TS && pcx < tp.c * TS + TS && pcy > tp.r * TS - 2 && pcy < tp.r * TS + TS + 2) { p.x = tp.tx; p.y = tp.ty; p.vx = 0; p.vy = 0; p.tcd = 50; p.climb = false; st.tc++; ev(st, 'tele', tp.tx, tp.ty, i); break; } }
  if (L.launch && p.tcd === 0) for (i = 0; i < L.launch.length; i++) { var lb = L.launch[i]; if (pcx > lb.c * TS && pcx < lb.c * TS + TS && pcy > lb.r * TS - 2 && pcy < lb.r * TS + TS + 2) { p.vx = lb.vx; p.vy = lb.vy; p.ground = false; p.mv = -1; p.tcd = 30; ev(st, 'launch', lb.c * TS, lb.r * TS); break; } }
  if (L.route) { while (st.stage < L.route.length - 1 && stageDone(st, L.route[st.stage])) st.stage++; }
  // --- enemy contact
  for (i = 0; i < st.en.length; i++) { e = st.en[i]; if (!e.alive || e.hid || e.carried || (e.frz > 0 && e.t !== 36 && frzPlat(st, e)) || e.deco) continue;   // frozen: harmless, but solid on top (frzPlat). deco: harmless decoration (poison dwellers)
    // per-type hitbox shaping: whale hurts only on its head, jelly has a bell and a tentacle, clam only when open, type 27 only when active
    var ov;
    if (e.t === 12) ov = overlap(p, { x: e.dir > 0 ? e.x + e.w - 12 : e.x, y: e.y, w: 12, h: e.h });
    else if (e.t === 13) { var jw = e.w * (0.7 + 0.3 * (e.pul || 0)); ov = overlap(p, { x: e.x + (e.w - jw) / 2, y: e.y, w: jw, h: e.h * 0.7 }) || overlap(p, { x: e.x + e.w / 2 - 2, y: e.y + e.h * 0.7, w: 4, h: 18 }); }
    else if (e.t === 14) ov = false;   // a clam never hurts by itself (it traps)
    else if (e.t === 27) ov = e.s === 2 && overlap(p, e);
    else if (e.t === 38 || e.t === 42) ov = false;   // a storm cloud itself is harmless (its bolt is not); a mine acts through its own update
    else if (e.t === 28 || (e.t === 21 && e.ride)) ov = overlap(p, { x: e.x, y: e.y - 4, w: e.w, h: e.h + 4 });
    else ov = overlap(p, e);
    if (!ov) continue;
    // stomp rule: only some types can be jumped on, and the feet must be within 9 px (plus fall speed) of the enemy's top
    if (e.t === 21 && e.ride) {   // a big fish leaping out of the water: standing on its back rides it up and down (a stepping stone)
      if (p.vy >= 0 && (p.y + p.h) - e.y <= 10 + Math.max(0, p.vy)) { p.y = e.y - p.h; p.vy = 0; p.ground = true; p.mv = -1; p.coy = P.COY; } else hurt(st, 'enemy');
      continue;
    }
    if (e.t === 28) {   // giant cannonball: standing on top rides it (it carries the hero), touching the sides hurts
      if (p.vy >= 0 && (p.y + p.h) - e.y <= 10 + Math.max(0, p.vy)) { p.y = e.y - p.h; p.vy = 0; p.ground = true; p.mv = -1; p.coy = P.COY; if (!boxHit(st, p.x + e.vx, p.y, p.w, p.h)) p.x += e.vx; }
      else hurt(st, 'bigball');
      continue;
    }
    var stompable = e.t === 0 || (e.t === 2 && !e.spk) || e.t === 3 || e.t === 4 || e.t === 8 || e.t === 9 || e.t === 10 || e.t === 15 || e.t === 16 || e.t === 18 || e.t === 19 || e.t === 21 || e.t === 25 || e.t === 29 || e.t === 30 || e.t === 31 || e.t === 33 || e.t === 34 || e.t === 35 || e.t === 36 || e.t === 37 || e.t === 39 || e.t === 40 || (e.t === 32 && e.s !== 2) || (e.t === 23 && e.skin === 'snowball') || (e.t === 1 && p.spin > 0);
    var stomping = stompable && p.vy > 0 && (p.y + p.h) - e.y <= 9 + p.vy;
    // a star hero kills everything it touches except the boss
    if (p.star > 0 && e.t !== 8) { killEnemy(st, e, 200); continue; }
    if (e.t === E.ROLL && e.mode === 'freeze' && !stomping) { freezeHero(st); e.alive = false; e.dt = 12; ev(st, 'burst', e.x, e.y); continue; }   // a snowball encases the hero in ice
    // beetle shell states: sh 1 = idle shell, sh 2 = sliding (kg = grace frames so the kicker is not hit by its own kick)
    if (e.t === 3 && e.sh === 1) {            // idle shell: stomp or touch kicks it, holding Run carries it
      if (stomping) { e.sh = 2; e.dir = (p.x + p.w / 2 > e.x + e.w / 2) ? -1 : 1; e.kg = 14; p.vy = jump ? -6 : -3.8; st.score += 100; ev(st, 'kick', e.x, e.y); }
      else if (run && p.carry < 0) { p.carry = i; e.carried = true; ev(st, 'grab', e.x, e.y); }
      else { e.sh = 2; e.dir = (p.x + p.w / 2 > e.x + e.w / 2) ? -1 : 1; e.kg = 14; ev(st, 'kick', e.x, e.y); }
      continue; }
    if (e.t === 3 && e.sh === 2 && e.kg > 0) continue;
    // a tiny hero only bounces off enemies; it cannot kill by stomping
    if (stomping && p.mini && e.t !== 8) { p.vy = jump ? -7.6 : -4.6; p.y = Math.min(p.y, e.y - p.h); p.coy = 0; ev(st, 'bump', e.x + e.w / 2, e.y); continue; }
    // normal stomp: bosses lose hp (unless armoured), beetles retreat into their shell, others die and the hero bounces (higher when jump is held)
    if (stomping) {
      if (e.t === 8) { if (e.imm) { p.vy = -6.2; p.coy = 0; ev(st, 'bump', e.x + e.w / 2, e.y); } else { hitBoss(st, e, 1); p.vy = -6.2; p.coy = 0; } continue; }   // a stomp on a boss in its hit-flash still bounces the hero (it used to sink him into the boss)   // imm: armoured top, only shells and fireballs hurt it
      if (e.t === 36) { e.t = 3; e.sh = 1; e.bomb = 1; e.y += 4; e.h = 9; e.vx = 0; p.vy = jump ? -6.8 : -4.2; st.score += 100; ev(st, 'stomp', e.x + e.w / 2, e.y); p.coy = 0; continue; }   // a stomped bomb bug is a lit bomb: kick it (it cracks walls and kills enemies like a shell)
      if (e.t === 3) { if (e.sh === 2) { e.sh = 1; e.vx = 0; } else { e.sh = 1; e.y += 4; e.h = 9; e.vx = 0; } p.vy = jump ? -6.8 : -4.2; st.score += 100; ev(st, 'stomp', e.x + e.w / 2, e.y); p.coy = 0; continue; }
      e.alive = false; e.dt = 30; dropLoot(st, e); p.vy = jump ? -7.2 : -4.2; p.coy = 0; st.score += 100; ev(st, 'stomp', e.x + e.w / 2, e.y); if (e.t === 1) ev(st, 'spinkill', e.x, e.y); continue;
    }
    // a mounted hero eats most enemies on contact; the exceptions (and spiky / sliding shells) still hurt
    if (p.mount && e.t !== 8 && e.t !== 5 && e.t !== 7 && e.t !== 11 && e.t !== 12 && e.t !== 13 && e.t !== 14 && e.t !== 17 && e.t !== 20 && !(e.t === 3 && e.sh === 2) && !(e.t === 1)) { killEnemy(st, e, 100); ev(st, 'eat', e.x, e.y); continue; }
    hurt(st, e.t === 5 ? 'crush' : e.t === 13 ? 'jelly' : e.t === 14 ? 'clam' : 'enemy');
  }
  if (L.route && L.snow) { while (st.stage < L.route.length - 1 && stageDone(st, L.route[st.stage])) st.stage++; }   // frost levels: standing on a frozen enemy is settled in the contact loop, so check the route stages again
  // --- lava geysers: a pillar of fire shoots up out of the lava on a timer (a glow warns first); touching it hurts
  if (L.geysers && !p.dead) for (i = 0; i < L.geysers.length; i++) { var gz = L.geysers[i], gph = (f + gz.ph) % gz.per; if (gph < gz.on && p.x + p.w > gz.x && p.x < gz.x + gz.w && p.y < gz.y && p.y + p.h > gz.y - gz.h) { hurt(st, 'geyser'); if (!p.dead) p.vy = Math.min(p.vy, -4.5); } }
  // --- spikes / lava
  // spikes hurt only when the feet sink 8 px in (then bounce the hero up); lava kills at once
  if (!p.dead) { var c0 = Math.floor((p.x + 3) / TS), c1 = Math.floor((p.x + p.w - 3) / TS), r0b = Math.floor((p.y + p.h - 7) / TS), r1b = Math.floor((p.y + p.h - 1e-4) / TS);
    for (var c2 = c0; c2 <= c1; c2++) for (var r2 = r0b; r2 <= r1b; r2++) { var t3 = tileAt(st, c2, r2);
      if (t3 === T.SPIKE && p.y + p.h > r2 * TS + 8) { hurt(st, 'spike'); if (!p.dead) p.vy = -5; }
      else if (t3 === T.LAVA && p.y + p.h > r2 * TS + 5) dieNow(st, 'lava'); } }
  // --- poison water: a powered hero loses the power and may stay 3 seconds (a star: as long as it lasts); an unpowered one dies at once (lava still kills at once)
  if (!p.dead) {
    var pcx = Math.floor((p.x + p.w / 2) / TS), inPo = tileAt(st, pcx, Math.floor((p.y + p.h / 2) / TS)) === T.POISON || tileAt(st, pcx, Math.floor((p.y + p.h - 1) / TS)) === T.POISON;
    if (inPo) {
      if (p.star > 0) p.pois = 0;
      else if (!(p.pois > 0)) { if (p.pw > 0 || p.mount) { if (p.mount) p.mount = 0; setPw(p, 0); p.pois = P.POIS; ev(st, 'hurt', p.x, p.y); } else dieNow(st, 'poison'); }
      else if (--p.pois <= 0) dieNow(st, 'poison');
    } else p.pois = 0;
  }
  // --- fire jets / lasers: timed hazards standing on the floor
  if (!p.dead && L.hasFire) { var fc0 = Math.floor((p.x + 2) / TS), fc1 = Math.floor((p.x + p.w - 2) / TS), fr0 = Math.floor((p.y + 2) / TS), fr1 = Math.floor((p.y + p.h - 2) / TS);
    for (var fc = fc0; fc <= fc1; fc++) for (var fr = fr0; fr <= fr1; fr++) if (tileRaw(st, fc, fr) === T.FIRE && fireOn(f, fc)) { hurt(st, 'fire'); if (!p.dead) p.vy = -4.5; } }
  // --- auto-scroller: a wall of lava / fog pushes the hero from the left
  // rising lava and the chasing wall: both advance after a start delay; being below/behind the front kills
  if (L.rise) { if (st.lv === undefined) st.lv = L.rise.y0; if (f > L.rise.delay) st.lv -= L.rise.v; if (!p.dead && p.y + p.h > st.lv) { p.dead = true; p.why = 'lava'; ev(st, 'die', p.x, p.y); } }
  if (L.chase) { if (st.cw === undefined) st.cw = L.chase.x0; if (f > L.chase.delay) st.cw += L.chase.v; if (!p.dead && p.x + p.w < st.cw) { p.dead = true; p.why = 'chased'; ev(st, 'die', p.x, p.y); } }
  // --- hidden secret entrance: an invisible zone in the terrain (see gen.js 'ring' template); touching it warps into the secret room
  if (L.secretZone && !p.dead && !p.won) { var sz = L.secretZone; if (p.x + p.w > sz.x && p.x < sz.x + sz.w && p.y + p.h > sz.y && p.y < sz.y + sz.h) ev(st, 'warp', sz.x, sz.y, sz.ring); }
  // --- pit / timer / goal / checkpoint
  // rotating mace / fire-bar balls hurt on touch (skipped when enemies are disabled)
  if (L.maces && !st.noEn) for (i = 0; i < L.maces.length; i++) { var mc = L.maces[i], balls = maceBalls(mc, f); for (var bi = 0; bi < balls.length; bi++) { var bb = balls[bi]; if (bb.x + bb.r > p.x && bb.x - bb.r < p.x + p.w && bb.y + bb.r > p.y && bb.y - bb.r < p.y + p.h) hurt(st, 'mace'); } }
  // falling below the level bottom kills; the countdown timer kills at 0
  var RW = L.rows || ROWS; if (p.y > RW * TS + 6) { p.dead = true; p.why = 'pit'; ev(st, 'die', p.x, RW * TS); }
  if (--st.t <= 0 && !p.dead) { p.dead = true; p.why = 'time'; ev(st, 'die', p.x, p.y); }
  // goal: a castle (arena) ends when its boss is down; others need the flag pole / end cannon / exit button, and also all bosses defeated.
  // Hitting the flag at the moving marker's height (ty) gives the bonus and sets st.tape
  var inGoal = L.goalRect ? (p.x < L.goalRect.x + L.goalRect.w && p.x + p.w > L.goalRect.x && p.y < L.goalRect.y + L.goalRect.h && p.y + p.h > L.goalRect.y) : p.x + p.w >= L.goalX;
  if (!inGoal && L.exitBtn && !L.vertical && p.x > L.goalRect.x + L.goalRect.w + 6) inGoal = true;   // hopped clean over the button: the stage still ends
  if (!p.dead && !p.won && L.arena && st.boss <= 0) { p.won = true; st.shot = f; ev(st, 'goal', p.x, p.y, 0); }   // a castle ends the moment its boss falls: no flag
  else if (!p.dead && st.boss <= 0 && inGoal && L.endCannon) { p.won = true; st.shot = f; ev(st, 'cannon', L.goalX, L.poleY - 20); ev(st, 'goal', L.goalX, p.y, 0); }
  else if (!p.dead && st.boss <= 0 && inGoal && !L.arena) {
    p.won = true; var ty = L.poleY - 18 - (0.5 + 0.5 * Math.sin(f * 0.045)) * 90, hit = Math.abs(ty - (p.y + p.h / 2)) < 13; if (hit) { st.score += 3000; st.tape = 1; }
    ev(st, 'goal', L.goalX, p.y, hit ? 1 : 0); }
  // passing the checkpoint x sets the flag used by respawn (newState with o.cp)
  if (!st.cp && (L.cp.stage !== undefined ? st.stage >= L.cp.stage : p.x >= L.cp.x)) st.cp = 1;
  st.f = f + 1;
}

// Public API for the game, planner, validator and tests.
// is the hero in (or at the door of) the boss arena? x test for side-scrolling castles, plus a box in y for the chain castles
function inArena(st) { var A = st.L.arena, p = st.p; if (!A) return false; if (A.y0 !== undefined && (p.y < A.y0 || p.y > A.y1)) return false; return A.dir < 0 ? p.x <= A.c1 * TS + 40 : p.x >= A.c0 * TS - 40; }
root.PF = { setMini: setMini, inArena: inArena, maceBalls: maceBalls, fireOn: fireOn, stageDone: stageDone, movOn: movOn, isW: isW, AIRMAX: AIRMAX, TS: TS, ROWS: ROWS, VW: VW, VH: VH, T: T, SOL: SOL, IN: IN, P: P, E: E, MV_PERIOD: MV_PERIOD, rng: rng, hash: hash, tri: tri, newState: newState, clone: clone, step: step, tileAt: tileAt, boxHit: boxHit, movPos: movPos,
  setPw: setPw, slopeY: slopeY, hurt: hurt, ROPE: ROPE, ropeAng0: ropeAng0, ropeInput: ropeInput, ropeNew: ropeNew, ropeSolve: ropeSolve };
})(typeof window !== 'undefined' ? window : globalThis);
