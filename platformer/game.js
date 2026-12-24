// Shape World - game layer: input, loop, rendering (Canvas2D primitives only), synthesized sound, HUD.
// File overview: the game layer. Owns the global state G, input (keyboard / touch / auto player), WebAudio sound,
// the progress save, level flow (map -> level -> clear / die) and the fixed 60 Hz loop; drawing is delegated to render.js (PFR)
// and the simulation to PF (core), the planner and the optional RL model.
(function () {
'use strict';
// Shortcuts to the simulation constants; TT(ko, en) picks the UI language.
var TS = PF.TS, VW = PF.VW, VH = PF.VH, T = PF.T, IN = PF.IN;
var KO = /^ko/i.test(navigator.language || ''), TT = function (ko, en) { return KO ? ko : en; };
var cv = document.getElementById('cv'), ctx = cv.getContext('2d'), stage = document.getElementById('stage'), pad = document.getElementById('pad');
document.documentElement.lang = KO ? 'ko' : 'en';
var Q = new URLSearchParams(location.search);
var BEST_KEY = 'shapeworld.best', SND_KEY = 'shapeworld.sound';
// G: the single global game state (also exposed for tests as window.__pf).
// G.mode is the screen / phase: start, map, loading, play, pause, dying, clear, over, super, sbrowse (super-map browse), end, select.
// G.L is the level, G.st its live simulation state, G.main the saved outer level while in a bonus room.
var G = window.__pf = { mode: 'start', n: 1, seed: 1, lives: 3, base: 0, coinBase: 0, best: 0, L: null, st: null, auto: false, planner: PFPlanner.make(), hint: null, msg: null, msgT: 0, frame: 0,
  cam: 0, parts: [], pops: [], bumps: [], snd: true, dieT: 0, clearT: 0, dy: 0, dvy: 0, bonus: 0, nextLife: 50, autoWait: 0, loading: false,
  useRL: false, ai: (window.PFAI ? PFAI.makeShielded() : null), w: 0, map: null, sel: 0, prog: { done: {}, secret: {} }, main: null, curNode: null, secretExit: false, mapCool: 0 };
try { G.best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) {}
try { var sv = localStorage.getItem(SND_KEY); if (sv === '0') G.snd = false; } catch (e) {}
var embedded = function () { try { return window.parent !== window && !!window.parent.setAutoMark; } catch (e) { return false; } };
// Mirror the auto / sound toggles to the embedding page (the desktop shell) when there is one.
function reportAuto() { try { if (window.parent !== window && window.parent.setAutoMark) window.parent.setAutoMark(G.auto); } catch (e) {} }
function reportSound() { try { if (window.parent !== window && window.parent.setSoundMark) window.parent.setSoundMark(G.snd); } catch (e) {} }
function saveBest() { try { localStorage.setItem(BEST_KEY, String(G.best)); } catch (e) {} }

// ---------------------------------------------------------------- sound (WebAudio synthesis only)
// Lazy-created AudioContext; every sound is synthesized (tone / noise), no audio files.
var AC = null;
function actx() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = false; } } if (AC && AC.state === 'suspended') { try { AC.resume(); } catch (e) {} } return AC; }
function tone(f0, f1, dur, type, vol, delay) {
  if (!G.snd) return; var a = actx(); if (!a) return;
  var t0 = a.currentTime + (delay || 0), o = a.createOscillator(), g = a.createGain();
  o.type = type || 'square'; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, vol) {
  if (!G.snd) return; var a = actx(); if (!a) return; var n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  var s = a.createBufferSource(), g = a.createGain(); s.buffer = b; g.gain.value = vol || 0.12; s.connect(g); g.connect(a.destination); s.start();
}
// SFX: named sound effects built from tone() / noise(); sfx(k) plays one and never throws.
var SFX = {
  jump: function () { tone(280, 640, 0.14, 'square', 0.06); }, coin: function () { tone(988, 988, 0.07, 'square', 0.06); tone(1319, 1319, 0.16, 'square', 0.06, 0.07); },
  stomp: function () { tone(300, 90, 0.12, 'square', 0.09); }, bump: function () { tone(150, 100, 0.08, 'triangle', 0.12); }, brick: function () { noise(0.2, 0.14); tone(200, 60, 0.12, 'triangle', 0.1); },
  item: function () { [330, 415, 494, 659].forEach(function (f, i) { tone(f, f, 0.09, 'triangle', 0.09, i * 0.06); }); }, grow: function () { [262, 330, 392, 523, 659].forEach(function (f, i) { tone(f, f, 0.08, 'square', 0.06, i * 0.05); }); },
  hurt: function () { tone(420, 110, 0.35, 'sawtooth', 0.09); }, die: function () { tone(520, 70, 0.7, 'square', 0.09); },
  goal: function () { [523, 659, 784, 1046, 784, 1046].forEach(function (f, i) { tone(f, f, 0.14, 'square', 0.07, i * 0.11); }); }, hint: function () { tone(660, 880, 0.1, 'sine', 0.08); }, life: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, f, 0.1, 'triangle', 0.1, i * 0.08); }); }
};
function sfx(k) { try { if (SFX[k]) SFX[k](); } catch (e) {} }

SFX.spin = function () { tone(300, 900, 0.16, 'square', 0.06); tone(900, 400, 0.1, 'square', 0.04, 0.12); };
SFX.kick = function () { tone(220, 520, 0.08, 'square', 0.08); }; SFX.grab = function () { tone(500, 500, 0.05, 'triangle', 0.08); };
SFX.fire = function () { tone(700, 200, 0.12, 'sawtooth', 0.05); }; SFX.star = function () { [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, f, 0.08, 'square', 0.06, i * 0.05); }); };
SFX.mount = function () { [262, 392, 523].forEach(function (f, i) { tone(f, f * 1.5, 0.1, 'triangle', 0.1, i * 0.07); }); }; SFX.eat = function () { tone(180, 300, 0.1, 'triangle', 0.12); };
SFX.kill = function () { tone(400, 120, 0.1, 'square', 0.07); }; SFX.pswitch = function () { tone(200, 200, 0.1, 'square', 0.1); tone(400, 400, 0.1, 'square', 0.1, 0.1); tone(800, 800, 0.2, 'square', 0.08, 0.2); };
SFX.special = function () { tone(784, 784, 0.1, 'triangle', 0.1); tone(1046, 1318, 0.25, 'triangle', 0.1, 0.1); }; SFX.warp = function () { tone(200, 1200, 0.4, 'sine', 0.1); };
SFX.thud = function () { noise(0.12, 0.2); tone(90, 50, 0.15, 'triangle', 0.15); }; SFX.cannon = function () { noise(0.1, 0.1); tone(160, 70, 0.12, 'square', 0.07); };
SFX.spit = function () { tone(500, 250, 0.15, 'sawtooth', 0.05); }; SFX.bosshit = function () { tone(260, 80, 0.25, 'square', 0.12); noise(0.1, 0.1); };
SFX.bossdead = function () { [300, 250, 200, 150, 100].forEach(function (f, i) { tone(f, f * 0.5, 0.2, 'sawtooth', 0.09, i * 0.1); }); noise(0.5, 0.18); };
SFX.swim = function () { tone(300, 500, 0.08, 'sine', 0.06); }; SFX.spring = function () { tone(200, 900, 0.2, 'triangle', 0.12); }; SFX.fireburst = function () { tone(500, 100, 0.08, 'square', 0.05); };
SFX.pop = function () { tone(1200, 800, 0.05, 'sine', 0.05); };

// ---------------------------------------------------------------- input: every source goes through press(); the auto player uses the same function
// Input: three sources (human keys, touch pad, auto player) are OR-ed together by mask() into the simulation's IN bit mask.
var held = { human: {}, touch: {}, auto: {} };
// two crosses: left = move (arrows / WASD), right = the DS face-button diamond: A (right, L key) jump, B (bottom, K) run, Y (left, J) spin, X (top, I) act / up; X/Space, Z/Shift, C/V are aliases.  value = [input key, on-screen button id]
var KEYMAP = { ArrowLeft: ['left', 'L'], a: ['left', 'L'], A: ['left', 'L'], ArrowRight: ['right', 'R'], d: ['right', 'R'], D: ['right', 'R'], ArrowUp: ['up', 'U'], w: ['up', 'U'], W: ['up', 'U'], ArrowDown: ['down', 'D'], s: ['down', 'D'], S: ['down', 'D'],
  l: ['jump', 'J'], L: ['jump', 'J'], x: ['jump', 'J'], X: ['jump', 'J'], ' ': ['jump', 'J'], k: ['run', 'RUN'], K: ['run', 'RUN'], z: ['run', 'RUN'], Z: ['run', 'RUN'], Shift: ['run', 'RUN'], j: ['spin', 'SPIN'], J: ['spin', 'SPIN'], c: ['spin', 'SPIN'], C: ['spin', 'SPIN'], v: ['spin', 'SPIN'], V: ['spin', 'SPIN'], i: ['up', 'ACT'], I: ['up', 'ACT'] };
var PADBTN = {};   // button id -> element
var padCount = {}; // button id -> number of sources currently pressing it
function padLight(id, on) { var c = (padCount[id] || 0) + (on ? 1 : -1); if (c < 0) c = 0; padCount[id] = c; var el = PADBTN[id]; if (el) el.classList.toggle('on', c > 0); }
var keyDown = {};
function press(src, name, down) { held[src][name] = !!down; }
function mask() {
  var m = 0, k, s; for (s in held) { k = held[s]; if (k.left) m |= IN.L; if (k.right) m |= IN.R; if (k.jump) m |= IN.J; if (k.run) m |= IN.RUN; if (k.up) m |= IN.UP; if (k.down) m |= IN.DN; if (k.spin) m |= IN.SPIN; } return m;
}
function setAuto(m) { press('auto', 'left', m & IN.L); press('auto', 'right', m & IN.R); press('auto', 'jump', m & IN.J); press('auto', 'run', m & IN.RUN); press('auto', 'up', m & IN.UP); press('auto', 'down', m & IN.DN); press('auto', 'spin', m & IN.SPIN); }
function clearHeld(src) { held[src] = {}; }
var edge = { };
// Menu / map / select navigation on key press; gameplay keys only set held state.
function onPress(k) {          // menu / map navigation on key press (human only)
  if (G.mode === 'select') { selectMove(k); return; }
  if (G.mode === 'sbrowse') { if (k === 'jump') sbPick(G.sbSel); else sbMove(k); return; }
  if (G.mode === 'super') { if (k === 'jump' && G.superT > 20) leaveSuper(); return; }
  if (G.mode === 'end') { if (k === 'jump' && G.superT > 30) startGame(true); return; }
  if (G.mode === 'start') { if (k === 'jump') startGame(false); }
  else if (G.mode === 'over') { if (k === 'jump') startGame(false); }
  else if (G.mode === 'map') { if (k === 'left' || k === 'right' || k === 'up' || k === 'down') moveSel(k); else if (k === 'jump') enterLevel(G.sel); }
}
// letters typed through an IME (Korean) or another script are read by the key's position
function keyOf(e) { return /^Key[A-Z]$/.test(e.code) && (e.key === 'Process' || (e.key.length === 1 && e.key.charCodeAt(0) > 127)) ? e.code.charAt(3).toLowerCase() : e.key; }
window.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^F[234]$/.test(e.key)) { if (embedded()) return; e.preventDefault(); if (e.key === 'F2') window.newGame(); else if (e.key === 'F3') window.toggleAuto(); else if (e.key === 'F4') window.giveHint(); return; }
  actx();
  var key = keyOf(e), km = KEYMAP[key], k = km ? km[0] : null;
  if (e.repeat && /^(t|n|p|m|h|Escape|Enter)$/i.test(key)) { e.preventDefault(); return; }   // a held key must not keep toggling
  if (e.key === 'Backspace') { e.preventDefault(); window.toMap(); return; }
  if (key === 't' || key === 'T') { e.preventDefault(); window.openSelect(); return; }
  if (key === 'n' || key === 'N') { e.preventDefault(); window.openSuper(); return; }
  if (key === 'Escape' && G.mode === 'sbrowse') { e.preventDefault(); closeSuper(); return; }
  if (key === 'Escape' && G.mode === 'select') { e.preventDefault(); closeSelect(); return; }
  if (key === 'p' || key === 'P' || key === 'Escape') { e.preventDefault(); togglePause(); return; }
  if (key === 'm' || key === 'M') { window.toggleSound(); return; }
  if (key === 'h' || key === 'H') { window.giveHint(); return; }
  if (key === 'Enter') { e.preventDefault(); onPress('jump'); return; }
  if (k) { e.preventDefault(); if (!e.repeat) onPress(k); press('human', k, true); var id = e.code || e.key; if (!keyDown[id]) { keyDown[id] = km; padLight(km[1], true); } }
});
// held keys are tracked by the physical key: e.key changes with Shift / IME between press and release
window.addEventListener('keyup', function (e) { var id = e.code || e.key, km = keyDown[id]; if (km || KEYMAP[keyOf(e)]) { e.preventDefault(); if (km) { keyDown[id] = 0; padLight(km[1], false); } humanRefresh(); } });
function humanRefresh() { var d = {}; for (var id in keyDown) if (keyDown[id]) d[keyDown[id][0]] = true; held.human = d; }
window.addEventListener('blur', function () { clearHeld('human'); clearHeld('touch'); for (var kk in keyDown) if (keyDown[kk]) { padLight(keyDown[kk][1], false); keyDown[kk] = 0; } releaseAllTouch(); });
cv.addEventListener('pointerdown', function (e) {
  actx(); try { cv.focus(); } catch (x) {}
  var rr = cv.getBoundingClientRect(), qx = (e.clientX - rr.left) / rr.width * VW, qy = (e.clientY - rr.top) / rr.height * VH;
  if (G.mode === 'select') { var hit = null; (G.selRects || []).forEach(function (q) { if (qx >= q.x && qx <= q.x + q.w && qy >= q.y && qy <= q.y + q.h) hit = q; }); if (hit) { if (hit.kind === 'close') closeSelect(); else if (hit.kind === 'map') { closeSelect(); window.toMap(); } else if (hit.kind === 'super') { closeSelect(); window.openSuper(); } else if (hit.kind === 'world') { G.selWi = hit.idx; G.selCol = 1; G.selSiInit = -1; refreshSel(); } else if (hit.kind === 'stage') { G.selSi = hit.idx; selectPick(hit.idx); } } else closeSelect(); return; }
  if (G.mode === 'sbrowse') { var sh = null; (G.sRects || []).forEach(function (q) { if (qx >= q.x && qx <= q.x + q.w && qy >= q.y && qy <= q.y + q.h) sh = q; }); if (sh) sbPick(sh.id); else closeSuper(); return; }
  if (G.mode === 'super') { if (G.superT > 20) leaveSuper(); return; }
  if (G.mode === 'end') { if (G.superT > 30) startGame(true); return; }
  if (G.mode === 'start') startGame(false); else if (G.mode === 'over') startGame(false);
  else if (G.mode === 'map') { var r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * VW, py = (e.clientY - r.top) / r.height * VH, nodes = allNodes(), best = -1, bd = 22;
    for (var i = 0; i < nodes.length; i++) { var d = Math.hypot(nodes[i].x - px, nodes[i].y - py); if (d < bd && isOpen(nodes[i])) { bd = d; best = nodes[i].i; } }
    if (best >= 0) { if (G.sel === best) enterLevel(best); else G.sel = best; } else if (e.clientX > r.left + r.width / 2) enterLevel(G.sel); }
});
[['bMap', function () { window.toMap(); }], ['bSup', function () { window.openSuper(); }], ['bSel', function () { window.openSelect(); }]].forEach(function (b) { var el = document.getElementById(b[0]); if (el) { el.addEventListener('pointerdown', function (e) { e.preventDefault(); actx(); b[1](); }); } });
var touchSeen = false, touchPtr = {};      // pointerId -> { cross, ids:[button ids] }
function showPad(on) { pad.classList.toggle('on', !!on); layout(); }
[].forEach.call(pad.querySelectorAll('b[data-id]'), function (b) { PADBTN[b.getAttribute('data-id')] = b; });
var ACTKEY = { U: 'up', L: 'left', R: 'right', D: 'down', J: 'jump', RUN: 'run', SPIN: 'spin', ACT: 'up' };
function touchRefresh() { var d = {}; for (var id in touchPtr) { var t = touchPtr[id]; t.ids.forEach(function (b) { d[ACTKEY[b]] = true; }); } held.touch = d; }
function releaseAllTouch() { for (var id in touchPtr) { touchPtr[id].ids.forEach(function (b) { padLight(b, false); }); } touchPtr = {}; held.touch = {}; }
// each cross is one touch surface: the finger position picks up to two neighbouring buttons (8-way), so a thumb can hold e.g. right+jump
function crossIds(el, e) {
  var r = el.getBoundingClientRect(), dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2), ids = [], isMv = el.id === 'crossL', th = 0.32;
  if (Math.abs(dx) < 0.18 && Math.abs(dy) < 0.18) return ids;
  if (dy < -th) ids.push('U'); if (dy > th) ids.push('D'); if (dx < -th) ids.push('L'); if (dx > th) ids.push('R');
  if (!isMv) ids = ids.map(function (i2) { return { U: 'ACT', D: 'RUN', L: 'SPIN', R: 'J' }[i2]; });
  return ids;
}
function setPtr(el, e) { var old = touchPtr[e.pointerId], ids = crossIds(el, e); if (old) old.ids.forEach(function (b) { if (ids.indexOf(b) < 0) padLight(b, false); }); ids.forEach(function (b) { if (!old || old.ids.indexOf(b) < 0) { padLight(b, true); if (ACTKEY[b]) onPress(ACTKEY[b]); } }); touchPtr[e.pointerId] = { ids: ids }; touchRefresh(); }
['crossL', 'crossR'].forEach(function (cid) {
  var el = document.getElementById(cid);
  el.addEventListener('pointerdown', function (e) { e.preventDefault(); actx(); touchSeen = true; try { el.setPointerCapture(e.pointerId); } catch (x) {} setPtr(el, e); });
  el.addEventListener('pointermove', function (e) { if (touchPtr[e.pointerId]) { e.preventDefault(); setPtr(el, e); } });
  function up(e) { var o = touchPtr[e.pointerId]; if (o) { o.ids.forEach(function (b) { padLight(b, false); }); delete touchPtr[e.pointerId]; touchRefresh(); } }
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up); el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
});


// ---------------------------------------------------------------- layout
// Canvas backing-store scale; layout() fits the canvas to the stage, keeping aspect ratio and DPR.
var BS = 1;
function layout() {
  var w = stage.clientWidth, h = stage.clientHeight; if (w < 10 || h < 10) return;
  var s = Math.min(w / VW, h / VH), cw = Math.floor(VW * s), ch = Math.floor(VH * s), dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.style.left = Math.floor((w - cw) / 2) + 'px'; cv.style.top = Math.floor((h - ch) / 2) + 'px';
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); BS = cv.width / VW;
  var cl = document.getElementById('crossL'); if (cl && cl.clientWidth) document.documentElement.style.setProperty('--cs', cl.clientWidth + 'px');
}
window.addEventListener('resize', layout);
var PAD_KEY = 'shapeworld.pad', padOn = true; try { if (localStorage.getItem(PAD_KEY) === '0') padOn = false; } catch (e) {}
if (padOn) pad.classList.add('on');
window.togglePad = function () { padOn = !padOn; try { localStorage.setItem(PAD_KEY, padOn ? '1' : '0'); } catch (e) {} showPad(padOn); try { if (window.parent !== window && window.parent.setPadMark) window.parent.setPadMark(padOn); } catch (e) {} return padOn; };
window.isPad = function () { return padOn; };
layout(); setTimeout(layout, 50);

// ---------------------------------------------------------------- game flow: map -> level (-> bonus room) -> map
// Game flow: map -> level (-> bonus room) -> clear -> map. Reset planner / RL fallback bookkeeping before a level.
function aiReset() { G.planner.reset(); if (G.ai) G.ai.reset(); G.stallF = 0; G.fbUntil = 0; G.lastProg = 0; G.lastCr = 0; G.lastStage = 0; }
// Auto player: returns the input mask for this frame, or null/undefined while the planner is still searching (G.thinking).
function autoMask(st) {
  // the auto player is the route navigator (planner.js: stage-by-stage search on the real simulation); the RL policy (ai-model.js) is only used when G.useRL is switched on
  if (G.useRL && G.ai && G.ai.ready()) {
    if (st.cr > G.lastCr || st.stage > G.lastStage) { G.lastCr = st.cr; G.lastStage = st.stage; G.lastProg = st.f; }
    if (st.f - G.lastProg > 480 && !(G.fbUntil > st.f)) { G.fbUntil = st.f + 300; G.lastProg = st.f; G.planner.reset(); }
    if (G.fbUntil > st.f) { G.usingFallback = true; return G.planner.decide(st); }
    G.usingFallback = false; return G.ai.decide(st);
  }
  if (st.skipSec === undefined && G.curNode && !G.main && !st.L.room) st.skipSec = (PF.hash(G.seed, G.wid, 900 + G.curNode.i) % 100) >= 30;   if ((G.map.loop && G.map.loop.keys.indexOf(G.curNode.i) >= 0 && isDone(G.map.loop.trap)) || (G.prog.loopEnd && G.prog.loopEnd[G.wid] && G.map.edges.some(function (e) { return e.secret && !e.house && e.a === G.curNode.i && e.b === G.map.endAlt; }))) st.skipSec = false;   // sent back by the trap: take the hidden exit this time   // the auto player aims for the normal exit 70% of the time, the secret exit 30%
  G.usingFallback = true; var am = G.planner.decide(st, 9); if (am === null || am === undefined) return am;
  return am | autoUp(st);   // the planner only drives left / right / run / jump: the Up key is added here where it matters
}
// The Up key for the auto player: it presses Up while passing a bonus ring (the warp into a bonus room). Secret exits are hidden zones and need no key.
function autoUp(st) {
  var L = st.L, p = st.p;
  if (G.main || !L.rings || L.room || L.exitKind) return 0;
  var c = Math.floor((p.x + p.w / 2) / PF.TS), r = Math.floor((p.y + p.h / 2) / PF.TS);
  if (PF.tileAt(st, c, r) !== PF.T.RING) return 0;
  for (var i = 0; i < L.rings.length; i++) if (L.rings[i].c === c && !L.rings[i].secret) return PF.IN.UP;   // a bonus ring: the auto player takes it (Up warps into the bonus room)
  return 0;
}
// Show a message toast for some frames.
function say(t, frames) { G.msg = t; G.msgT = frames || 150; }
function nodeById(id) { for (var k = 0; k < G.map.nodes.length; k++) if (G.map.nodes[k].i === id) return G.map.nodes[k]; return null; }
// ---- progress (persisted per seed in localStorage, always inside try/catch)
// ---- progress save: stored per seed in localStorage (always in try/catch)
function saveKey(seed) { return 'shapeworld.save.' + seed; }
function saveProg() {   // the whole resumable state: cleared stages / worlds, secret routes, current world, map position, lives, score, coins
  if (!G.sm || !G.prog || G.mode === 'start' || G.mode === 'over') return;   // no run is loaded on the title screen, and a finished run must not overwrite what keepClearedWorlds() / clearSave() left
  try {
    G.prog.carry = G.carry || null; G.prog.lives = G.lives; G.prog.base = G.base; G.prog.coinBase = G.coinBase; G.prog.nextLife = G.nextLife; G.prog.sel = G.sel; G.prog.cur = G.wid;
    G.prog.inLevel = (G.curNode && (G.mode === 'play' || G.mode === 'pause' || G.mode === 'dying' || G.mode === 'loading' || G.mode === 'clear')) ? G.curNode.i : -1; G.prog.t = Date.now();
    var pk = {}; for (var kk in G.prog) pk[kk] = G.prog[kk]; pk.done = packMap(G.prog.done); pk.secret = packMap(G.prog.secret);   // compact: one bit mask per visited world
    localStorage.setItem(saveKey(G.seed), JSON.stringify(pk)); localStorage.setItem('shapeworld.last', String(G.seed));
  } catch (e) {}
}
// game over: the worlds that were already cleared stay cleared (their stages, secret exits and the way on); the world that was lost starts over with fresh lives and score
function keepClearedWorlds() {
  try {
    var p = G.prog, keep = {}, done = {}, secret = {}, w;
    for (w in p.wcl) { keep[w] = p.wcl[w]; if (p.done[w]) done[w] = p.done[w]; if (p.secret[w]) secret[w] = p.secret[w]; }
    var any = false; for (w in keep) any = true; if (!any) { clearSave(); return; }
    localStorage.setItem(saveKey(G.seed), JSON.stringify({ done: packMap(done), secret: packMap(secret), wcl: keep, cur: p.cur, front: p.front || 0, lives: 3, base: 0, coinBase: 0, nextLife: 50, sel: 0, inLevel: -1, carry: null, t: Date.now() }));
    localStorage.setItem('shapeworld.last', String(G.seed));
  } catch (e) {}
}
// Forget the saved run for this seed.
function clearSave() { try { localStorage.removeItem(saveKey(G.seed)); localStorage.removeItem('shapeworld.last'); } catch (e) {} }
function hasProgress(p) { if (!p) return false; var any = false; for (var w in p.done) for (var k in p.done[w]) any = true; for (var w2 in p.wcl) any = true; return any || (p.base || 0) > 0 || (p.cur || 0) > 0; }
// Pack/unpack the per-world 'done' stage sets as bit masks for compact saving.
function packMap(m) { var o = {}; for (var w in m) { var mask = 0; for (var k in m[w]) if (m[w][k]) mask |= 1 << (+k); if (mask) o[w] = mask; } return o; }
function unpackMap(m) { var o = {}; for (var w in (m || {})) { o[w] = {}; for (var k = 0; k < 16; k++) if ((m[w] >> k) & 1) o[w][k] = 1; } return o; }
// Load the saved progress for a seed (null when none).
function loadProg(seed) { try { var s = localStorage.getItem(saveKey(seed)); if (s) { var o = JSON.parse(s); if (o && o.done && o.wcl) { o.done = unpackMap(o.done); o.secret = unpackMap(o.secret); return o; } } } catch (e) {} return null; }
function lastSeed() { try { var s = parseInt(localStorage.getItem('shapeworld.last'), 10); return s > 0 ? s : 0; } catch (e) { return 0; } }
function worldCleared(wid) { return !!G.prog.wcl[wid]; }
G.selStageState = function (wid, map, nd) { return stageState(wid, map, nd); };
G.worldName = function (wid) { return worldName(wid); };
function worldName(wid) { var w = PF.worldInfo(G.seed, wid); return (w.depth + 1) + 'ABC'.charAt(w.slot); }
// ---- map logic, written for any world so the stage-select dialog can reuse it
function isDoneW(wid, id) { var d = G.prog.done[wid]; return !!(d && d[id]); }
function edgeOpenW(wid, e) { if (!isDoneW(wid, e.a)) return false; if (e.secret) { var s = G.prog.secret[wid]; return !!(s && s[e.a]); } return true; }
function isOpenW(wid, map, nd) { if (worldCleared(wid)) return true; if (nd.i === 0) return true; for (var k = 0; k < map.edges.length; k++) if (map.edges[k].b === nd.i && edgeOpenW(wid, map.edges[k])) return true; return false; }
function isDone(id) { return isDoneW(G.wid, id); }
function edgeOpen(e) { return edgeOpenW(G.wid, e); }
function isOpen(nd) { return isOpenW(G.wid, G.map, nd); }
function isVisible(nd) { return nd.main || isOpen(nd); }
function allNodes() { return G.map.nodes.filter(isVisible); }
// the next level the auto player (and the hint) should take: any open, unfinished level, preferring the main route (it never needs a secret exit)
function nextTarget() { var c = G.map.nodes.filter(function (n) { return isOpenW(G.wid, G.map, n) && !isDone(n.i) && (!worldCleared(G.wid) || n.main) && !(n.kind === 'house' && worldCleared(G.wid)); }); c.sort(function (a, b) { return (a.kind === 'house' ? 0 : 1) - (b.kind === 'house' ? 0 : 1) || (a.main ? 0 : 1) - (b.main ? 0 : 1) || a.i - b.i; }); if (!c.length && !worldCleared(G.wid)) { var lp0 = G.map.loop, sc0 = G.prog.secret[G.wid] || {}, lend = G.prog.loopEnd && G.prog.loopEnd[G.wid], sk = G.map.edges.filter(function (e) { return e.secret && !e.house && !sc0[e.a] && isDone(e.a) && ((lp0 && isDone(lp0.trap) && lp0.keys.indexOf(e.a) >= 0) || (lend && e.b === G.map.endAlt)); }); if (sk.length) return nodeById(sk[0].a); }   // sent back (by a trap level or a backward ending): go find the hidden exit again
  return c[0] || null; }   // an open Gamble House is visited first (optional, one-shot)
// Move the map cursor to the neighbouring node in a direction.
function moveSel(dir) {
  var cur = nodeById(G.sel) || G.map.nodes[0], vx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0, vy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0, best = null, bs = 1e9;
  allNodes().forEach(function (n) { if (!isOpen(n) || n.i === G.sel) return; var dx = n.x - cur.x, dy = n.y - cur.y; if (dx * vx + dy * vy <= 2) return; var sc = Math.hypot(dx, dy) + Math.abs(dx * vy - dy * vx) * 0.6; if (sc < bs) { bs = sc; best = n; } });
  if (best) { G.sel = best.i; sfx('pop'); }
}
// Switch the active world: builds its map and resets the cursor.
function setWorld(wid) { var w = PF.worldInfo(G.seed, wid); G.wid = wid; G.depth = w.depth; G.map = PF.worldMap(G.seed, wid, w.depth, w.mainEnd); G.prog.cur = wid; var t = nextTarget(); G.sel = t ? t.i : 0; G.fn = { isDone: isDone, isOpen: isOpen, isVisible: isVisible, edgeOpen: edgeOpen }; }
// Start or resume an adventure: picks the seed (URL, last used, or fresh), loads progress and goes to the map.
function startGame(fresh) {
  if (Q.get('seed')) G.seed = parseInt(Q.get('seed'), 10) || 1; else if (!fresh && lastSeed()) G.seed = lastSeed(); else G.seed = 1 + Math.floor(Math.random() * 999999);
  G.sm = {}; G.prog = (!fresh && loadProg(G.seed)) || { done: {}, secret: {}, wcl: {}, cur: 0, front: 0 };
  var p0 = G.prog, resumed = !fresh && hasProgress(p0);
  G.base = resumed ? (p0.base || 0) : 0; G.coinBase = resumed ? (p0.coinBase || 0) : 0; G.lives = resumed && p0.lives > 0 ? p0.lives : 3; G.nextLife = resumed && p0.nextLife ? p0.nextLife : 50; G.main = null; G.st = null; G.L = null; G.hint = null; G.autoWait = 0; G.mapCool = 0; G.carry = resumed && p0.carry ? p0.carry : null;
  setWorld(PF.worldExists(G.prog.cur) ? G.prog.cur : 0); if (resumed) { var rs = p0.inLevel >= 0 ? p0.inLevel : p0.sel, nd = nodeById(rs); if (nd && isOpen(nd)) G.sel = nd.i; }
  G.mode = 'map'; setAuto(0); aiReset(); saveProg();
  say(resumed ? TT('이어하기: 월드 ' + worldName(G.wid) + ' (목숨 ' + G.lives + ')', 'Resumed: world ' + worldName(G.wid) + ' (lives ' + G.lives + ')') : TT('월드 ' + worldName(G.wid) + ': 레벨을 골라 시작하세요', 'World ' + worldName(G.wid) + ': pick a level to start'), 150);
  var lv = parseInt(Q.get('level'), 10); if (lv && !G.lvDone) { G.lvDone = true; window.__pfGo(lv); }
}
// ---- world endings (castle / cannon) lead to different next worlds on the super map
function endWorld(ending) {
  var w = PF.worldInfo(G.seed, G.wid), next = w.next[ending]; G.endingTaken = ending; G.endingBack = w.back === ending;
  if (G.endingBack) { (G.prog.loopEnd = G.prog.loopEnd || {})[G.wid] = ending; } else { G.prog.wcl[G.wid] = ending; if (G.prog.loopEnd) delete G.prog.loopEnd[G.wid]; }   // a backward ending does NOT finish the world: its other ending is still to be found
  saveProg();   // the world graph is endless: every ending leads to a new world
  G.superFrom = G.wid; G.superTo = next; G.superT = 0; G.mode = 'super'; sfx('life');
}
// Leave the super map into the world just reached.
function leaveSuper() { var nx = G.superTo; G.prog.front = Math.max(G.prog.front || 0, nx); setWorld(nx); saveProg(); G.mode = 'map'; G.mapCool = 0; say(G.endingBack ? TT('월드 ' + worldName(nx) + '(으)로 되돌아왔어요! 다른 엔딩을 찾으세요', 'Sent back to world ' + worldName(nx) + '! Find the other ending') : TT('월드 ' + worldName(nx) + ' 도착!', 'Arrived in world ' + worldName(nx) + '!'), 150); G.endingBack = false; }
// ---- stage select dialog (Game menu / T): cleared worlds + the current one, and inside a world its cleared stages + the frontier; a cleared world opens all its stages
// ---- navigation: back to the world map at any time, and from the map up to the super map
// Navigation: back to the world map, and from the map up to the super map; sbMove/sbPick drive the super-map cursor.
window.toMap = function () {
  if (G.mode === 'sbrowse') { closeSuper(); return true; } if (G.mode === 'select') { closeSelect(); }
  if (G.mode === 'dying') { loseLife(); if (G.mode === 'over') { setAuto(0); return false; } }   // leaving during the death animation still costs the life
  if (G.mode === 'play' || G.mode === 'pause' || G.mode === 'dying' || G.mode === 'loading' || G.mode === 'clear') { G.mode = 'map'; G.st = null; G.L = null; G.main = null; G.hint = null; setAuto(0); aiReset(); G.mapCool = 0; saveProg(); say(TT('월드 지도로 돌아왔어요 (스테이지는 다시 처음부터)', 'Back on the world map (the stage restarts when re-entered)'), 160); return true; }
  return false;
};
function closeSuper() { G.superBrowse = false; G.mode = 'map'; }
window.openSuper = function () {
  if (G.mode === 'sbrowse') { closeSuper(); return false; }
  if (G.mode === 'start') startGame(false);
  if (G.mode !== 'map') { if (!window.toMap()) return false; }
  G.mode = 'sbrowse'; G.superBrowse = true; G.sbSel = G.wid; G.sbT = 0; G.superFrom = undefined; return true;
};
function sbMove(dir) {
  var cur = null, lay = window.__superLayout ? window.__superLayout(Math.max(0, PF.worldInfo(G.seed, G.sbSel).depth - 1)) : (G.sLay || []); lay.forEach(function (w) { if (w.id === G.sbSel) cur = w; }); if (!cur) return;   // the layout around the cursor: arrows keep moving along the chain of worlds, not only among the four visible columns
  var vx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0, vy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0, best = null, bs = 1e9;
  lay.forEach(function (w) { if (w.id === cur.id) return; var dx = w.x - cur.x, dy = w.y - cur.y; if (dx * vx + dy * vy <= 2) return; var sc = Math.hypot(dx, dy) + Math.abs(dx * vy - dy * vx) * 0.7; if (sc < bs) { bs = sc; best = w; } });
  if (best) { G.sbSel = best.id; sfx('pop'); }
}
// a world can be entered when it is cleared, current, the frontier, already started (any stage done: two worlds can be in progress at once) or reached through the ending of a cleared world
function worldOpen(id) {
  if (worldCleared(id) || id === G.wid || id === (G.prog.front || 0)) return true;
  var d = G.prog.done[id]; if (d) for (var k in d) if (d[k]) return true;
  for (var w in G.prog.wcl) { var inf = PF.worldInfo(G.seed, +w); if (inf && inf.next && inf.next[G.prog.wcl[w]] === id) return true; }
  return false;
}
G.worldOpen = worldOpen; G.nextTarget = nextTarget; G.endWorld = endWorld; G.setWorld = setWorld;
function sbPick(id) {
  var ok = worldOpen(id); if (!ok) { sfx('bump'); return; }
  closeSuper(); if (id !== G.wid) { setWorld(id); saveProg(); say(TT('월드 ' + worldName(id), 'World ' + worldName(id)), 120); }
}
// Stage-select dialog (worlds cleared + current, stages with state done/open/locked).
function selectableWorlds() { var ids = {}; Object.keys(G.prog.wcl).forEach(function (k) { ids[k] = 1; var inf = PF.worldInfo(G.seed, +k); if (inf && inf.next && inf.next[G.prog.wcl[k]] !== undefined) ids[inf.next[G.prog.wcl[k]]] = 1; }); Object.keys(G.prog.done).forEach(function (k) { ids[k] = 1; }); ids[G.wid] = 1; ids[G.prog.front || 0] = 1; return Object.keys(ids).map(Number).filter(function (id) { return worldOpen(id); }).sort(function (a, b) { return a - b; }).map(function (id) { return PF.worldInfo(G.seed, id); }); }
function selMapOf(wid) { var w = PF.worldInfo(G.seed, wid); return wid === G.wid ? G.map : PF.worldMap(G.seed, wid, w.depth, w.mainEnd); }
function stageState(wid, map, nd) { if (isDoneW(wid, nd.i)) return 'done'; if (isOpenW(wid, map, nd)) return 'open'; return 'locked'; }
window.openSelect = function () {
  if (G.mode === 'select') { closeSelect(); return false; }
  if (G.mode === 'start') startGame(false);
  if (G.mode !== 'map' && G.mode !== 'play' && G.mode !== 'pause') return false;
  G.selPrev = G.mode; G.mode = 'select'; var ws = selectableWorlds(); G.selList = ws; G.selWi = Math.max(0, ws.map(function (w) { return w.id; }).indexOf(G.wid)); G.selCol = 1; G.selSi = 0; refreshSel(); return true;
};
function refreshSel() { var w = G.selList[G.selWi]; G.selMapObj = selMapOf(w.id); var first = 0; for (var k = 0; k < G.selMapObj.nodes.length; k++) { var s = stageState(w.id, G.selMapObj, G.selMapObj.nodes[k]); if (s === 'open') { first = k; break; } } G.selSi = Math.min(G.selSi, G.selMapObj.nodes.length - 1); if (G.selCol === 1 && G.selSiInit !== w.id) { G.selSi = first; G.selSiInit = w.id; } }
function closeSelect() { if (G.mode === 'select') G.mode = G.selPrev === 'play' ? 'play' : G.selPrev; }
function selectMove(k) {
  if (k === 'left') G.selCol = 0; else if (k === 'right') G.selCol = 1;
  else if (k === 'up' || k === 'down') { var d = k === 'up' ? -1 : 1; if (G.selCol === 0) { G.selWi = Math.max(0, Math.min(G.selList.length - 1, G.selWi + d)); G.selSiInit = -1; refreshSel(); } else G.selSi = Math.max(0, Math.min(G.selMapObj.nodes.length - 1, G.selSi + d)); sfx('pop'); }
  else if (k === 'jump') { if (G.selCol === 0) { G.selCol = 1; sfx('pop'); } else selectPick(G.selSi); }
}
function selectPick(si) {
  var w = G.selList[G.selWi], nd = G.selMapObj.nodes[si]; if (!nd) return; var s = stageState(w.id, G.selMapObj, nd); if (s === 'locked' || (nd.kind === 'house' && s === 'done')) { sfx('bump'); return; }
  closeSelect(); G.mode = 'map'; if (w.id !== G.wid) setWorld(w.id); G.sel = nd.i; G.main = null; enterLevel(nd.i, true);
}
// Power-ups that carry over from one level to the next (lost on death).
function carryOf(p) { return (p.pw > 0 || p.mini || p.fin > 0 || p.wing > 0 || p.mount) ? { pw: p.pw | 0, mini: p.mini ? 1 : 0, fin: Math.max(0, p.fin | 0), wing: Math.max(0, p.wing | 0), mount: p.mount ? 1 : 0 } : null; }   // what the hero keeps from one stage to the next
// Create a fresh simulation state for the current level (optionally from the checkpoint cp) and reset camera / effects.
function levelInit(cp) {
  var node = G.curNode, cy = (!cp && G.carry) || null; G.st = PF.newState(G.L, { rec: true, cp: !!cp, pw: cy ? cy.pw : 0, mini: cy ? cy.mini : 0, fin: cy ? cy.fin : 0, wing: cy ? cy.wing : 0, mount: cy ? cy.mount : 0 }); aiReset(); setAuto(0); G.roomK = undefined; G.zoneK = undefined; G.parts = []; G.pops = []; G.bumps = []; G.hint = null; G.cam = Math.max(0, Math.min(G.L.w * TS - VW, G.st.p.x - VW * 0.4)); G.camY = Math.max(0, Math.min((G.L.rows || PF.ROWS) * TS - VH, G.st.p.y - VH * 0.55)); G.mode = 'play'; G.secretExit = false;
}
// Enter a map node: generates the level (shows loading) and starts it if the node is open.
function enterLevel(i, force) {
  var node = nodeById(i); if (!node || G.mode === 'loading') return; if (!force && !isOpen(node)) return; if (node.kind === 'house' && isDone(node.i)) { sfx('bump'); say(TT('도박집은 한 번만 이용할 수 있어요', 'The Gamble House can only be used once'), 120); return; }
  G.curNode = node; G.mode = 'loading'; G.st = null; G.hint = null; saveProg();
  setTimeout(function () { G.n = node.n; var sd = PF.hash(G.seed, G.wid, 31); G.L = PF.generate(sd, node.n, { kind: node.kind, secret: !!node.secret, house: node.house }); G.main = null; levelInit(false); var kn = PF.KIND_NAMES[G.L.kind]; say(PFR.levelLabel({ n: node.n }) + ' ' + (KO ? PF.THEME_NAMES[G.L.theme | 0][0] + ' ' + kn[0] : PF.THEME_NAMES[G.L.theme | 0][1] + ' ' + kn[1]), 150); G.msgIsLevel = true; }, 30);
}
// Run-wide coin count (banked + current level).
function totalCoins() { return G.coinBase + (G.st ? G.st.coins : 0); }
// Pay for a death, once: at the end of the death animation, or on leaving for the map during it. The last life ends the game.
function loseLife() {
  if (G.main) { G.L = G.main.L; G.st = G.main.st; G.main = null; }
  finishRun();   // before the level's score is banked: it adds that score itself
  G.base += G.st.score; G.coinBase += G.st.coins; G.lives--; G.carry = null;   // a lost life drops the power-ups
  if (G.lives <= 0) { G.mode = 'over'; G.autoWait = 0; keepClearedWorlds(); }
}
// Update and persist the best score.
function finishRun() { var s = G.base + (G.st ? G.st.score : 0); if (s > G.best) { G.best = s; saveBest(); } }
// The run stops in the middle (page closed or hidden, New Game): the points so far count for the best score. (After a game over the last level is already in G.base; in a bonus room the level's own points wait in G.main.)
function keepBest() { var s = G.base + (G.st && G.mode !== 'over' ? G.st.score : 0) + (G.main && G.mode !== 'over' ? G.main.st.score : 0); if (s > G.best) { G.best = s; saveBest(); } }
// Pause / resume play.
function togglePause() { if (G.mode === 'play') { G.mode = 'pause'; say(TT('일시정지 (P)', 'Paused (P)'), 9999); } else if (G.mode === 'pause') { G.mode = 'play'; G.msgT = 0; } }
window.newGame = function () { keepBest(); if (G.auto) { G.auto = false; reportAuto(); } startGame(true); return true; };   // the player's New Game ends auto play (its own restarts call startGame)
// Public hooks used by the shell UI and tests: auto play, hint, sound, new game, direct level jump.
window.toggleAuto = function () {
  G.auto = !G.auto; setAuto(0); aiReset(); reportAuto();
  if (G.auto) { say(TT('자동 플레이 켜짐 (F3로 끄기)', 'Auto play on (F3 to stop)'), 120); if (G.mode === 'start') startGame(false); else if (G.mode === 'over') startGame(false); } else say(TT('자동 플레이 꺼짐', 'Auto play off'), 90);
  return G.auto;
};
window.giveHint = function () {
  if (G.mode === 'map') { var nd = nextTarget(); if (nd) { G.mapHint = { to: nd.i, f0: G.frame }; } say(nd ? TT('다음 레벨: ' + worldName(G.wid) + '·' + (nd.num || nd.i + 1) + ' (' + PF.KIND_NAMES[nd.kind][0] + ')', 'Next level: ' + worldName(G.wid) + '·' + (nd.num || nd.i + 1) + ' (' + PF.KIND_NAMES[nd.kind][1] + ')') : TT('이 월드를 모두 깼어요', 'World cleared'), 150); return; }
  if (G.mode !== 'play') { say(TT('게임 중에만 힌트를 볼 수 있어요', 'Hints are available while playing'), 90); return; }
  // hint = the planner's route for the next ~3 s drawn as a white line (nothing is steered for the player); it is computed once on a copy of the state
  var h = PFPlanner.hint(G.st, G.planner.fb || PFPlanner.plain()), q = PF.clone(G.st), pl = PFPlanner.make(), t0 = Date.now(), pts = [{ x: q.p.x + q.p.w / 2, y: q.p.y + q.p.h / 2 }];
  q.ev = null; for (var hk = 0; hk < 180 && !q.p.dead && !q.p.won && Date.now() - t0 < 600; hk++) { var hm = pl.decide(q); PF.step(q, hm || 0); pts.push({ x: q.p.x + q.p.w / 2, y: q.p.y + q.p.h / 2 }); }
  h.path = pts; G.hint = h; G.hintT = 180; G.hintF = G.frame; say(TT(h.ko, h.en), 180); sfx('hint');
};
window.toggleSound = function () { G.snd = !G.snd; try { localStorage.setItem(SND_KEY, G.snd ? '1' : '0'); } catch (e) {} reportSound(); if (G.snd) sfx('coin'); return G.snd; };
window.isSound = function () { return G.snd; };
window.__pfGo = function (n) { startGame(true); var so = PF.stageOf(n), si = so.index; if (so.depth > 0) G.wid = so.depth * 3; G.prog.done[G.wid] = {}; for (var q = 0; q < Math.min(si, so.S - 1); q++) G.prog.done[G.wid][q] = 1; setWorld(G.wid); G.sel = Math.min(si, so.S - 1); enterLevel(G.sel, true); };
window.addEventListener('pagehide', leaving); window.addEventListener('beforeunload', leaving); document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') leaving(); });
function leaving() { keepBest(); saveProg(); }
reportSound(); try { if (window.parent !== window && window.parent.setPadMark) window.parent.setPadMark(padOn); } catch (e) {}

// Event feedback helpers: floating score text and particles.
function pop(x, y, t, c) { G.pops.push({ x: x, y: y, t: t, c: c, life: 45 }); }
function spark(x, y, c, n) { for (var i = 0; i < n; i++) G.parts.push({ x: x, y: y, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 2.5, life: 24 + Math.random() * 12, col: c, s: 2, g: 0.12 }); }
// Consume the simulation's event list for this step: first play sound effects, then spawn score pops / particles / bumps / messages and handle warps, keys, switches and special coins.
function handleEvents(st) {
  var ev = st.ev; if (!ev) return;
  for (var i = 0; i < ev.length; i++) { var e = ev[i];
    switch (e.k) {
      case 'jump': case 'spin': case 'coin': case 'stomp': case 'item': case 'hurt': case 'die': case 'kick': case 'grab': case 'fire': case 'star': case 'mount': case 'eat': case 'kill': case 'pswitch': case 'thud': case 'cannon': case 'spit': case 'bosshit': case 'swim': case 'spring': case 'fireburst': sfx(e.k); break;
    }
    switch (e.k) {
      case 'coin': pop(e.x, e.y - 6, '+' + (e.a || 10), '#ffe14a'); spark(e.x, e.y, '#ffe14a', 4); break;
      case 'coinpop': sfx('coin'); pop(e.x, e.y - 6, '+10', '#ffe14a'); spark(e.x, e.y, '#ffe14a', 5); G.bumps.push({ c: Math.floor(e.x / TS), r: Math.floor((e.y + 4) / TS), t: 0 }); break;
      case 'stomp': pop(e.x, e.y - 4, '+100', '#fff'); spark(e.x, e.y + 6, '#ffffff', 8); break;
      case 'kill': pop(e.x, e.y - 4, '+' + e.a, '#fff'); spark(e.x, e.y + 6, '#fff', 6); break;
      case 'bump': sfx('bump'); G.bumps.push({ c: Math.floor(e.x / TS), r: Math.floor(e.y / TS), t: 0 }); break;
      case 'brick': sfx('brick'); for (var k = 0; k < 8; k++) G.parts.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 3 - 1, life: 50, col: '#d9783a', s: 3, g: 0.2 }); pop(e.x, e.y - 8, '+50', '#fff'); break;
      case 'item': G.bumps.push({ c: Math.floor(e.x / TS), r: Math.floor((e.y + 4) / TS), t: 0 }); break;
      case 'grow': sfx('grow'); pop(e.x, e.y - 6, TT('파워업!', 'POWER UP!'), '#7dff9a'); spark(e.x + 6, e.y + 10, '#7dff9a', 12); say(TT('파워업! 한 번 맞아도 괜찮아요', 'Power up! You can take a hit now'), 120); break;
      case 'pow2': sfx('item'); pop(e.x, e.y - 6, '+300', '#7dff9a'); break;
      case 'hurt': spark(e.x + 6, e.y + 8, '#ff8a8a', 10); say(G.st && G.st.p.air <= 0 ? TT('숨이 막혀요! 물 밖으로', 'Out of air! Leave the water') : TT('아야! 파워다운', 'Ouch! Power lost'), 90); break;
      case 'lives': G.lives += e.a | 0; sfx('life'); spark(e.x, e.y, '#ffe08a', 14); pop(e.x, e.y - 8, '+' + e.a + ' UP', '#ffe08a'); say(TT('목숨 +' + e.a + '!', 'Extra lives +' + e.a + '!'), 150); break;
      case 'special': sfx('special'); pop(e.x, e.y - 8, '★' + e.a + '/5', '#d08aff'); spark(e.x, e.y, '#d08aff', 10); if (e.a >= 5) { G.lives++; sfx('life'); say(TT('특수 코인 5개! 목숨 +1', 'All 5 special coins! Extra life'), 150); } break;
      case 'warp': G.pendingWarp = e.a; break;
      case 'key': sfx('special'); pop(e.x, e.y - 8, TT('열쇠!', 'KEY!'), '#fff'); spark(e.x, e.y, '#ffffff', 8); say(TT('열쇠를 얻었어요: 같은 색 문을 여세요', 'Got a key: open the door of the same colour'), 130); break;
      case 'unlock': sfx('pswitch'); spark(e.x, e.y, '#ffffff', 12); break;
      case 'switch': sfx('pswitch'); spark(e.x, e.y, '#ffe08a', 12); say(TT('스위치 작동!', 'Switch pressed!'), 110); break;
      case 'tele': sfx('warp'); spark(e.x, e.y, '#bff', 12); break;
      case 'launch': sfx('spring'); spark(e.x, e.y, '#ff8a3a', 10); break;
      case 'splash': for (var q2 = 0; q2 < 7; q2++) G.parts.push({ x: e.x, y: e.y, vx: (Math.random() - 0.5) * 2.6, vy: -1.2 - Math.random() * 2, life: 22 + Math.random() * 10, col: 'rgba(200,250,255,.9)', s: 2, g: 0.16 }); sfx('swim'); break;
      case 'pocket': sfx('spring'); pop(e.x, e.y - 8, TT('숨!', 'AIR!'), '#bffcff'); spark(e.x, e.y, '#bffcff', 10); break;
      case 'pearl': sfx('special'); pop(e.x, e.y - 8, '+300', '#fff'); spark(e.x, e.y, '#ffffff', 10); break;
      case 'treasure': sfx('special'); pop(e.x, e.y - 8, '+500', '#7affe0'); spark(e.x, e.y, '#7affe0', 10); break;
      case 'drop': sfx('coin'); break;
      case 'burst': sfx('thud'); spark(e.x, e.y, '#ffd0a0', 8); break;
      case 'freeze': sfx('hurt'); spark(e.x, e.y, '#bfefff', 14); say(TT('얼어붙었다!', 'Frozen!'), 70); break;
      case 'bossdead': sfx('bossdead'); spark(e.x, e.y, '#ffd23a', 24); say(TT('보스 격파! 깃발이 열렸어요', 'Boss defeated! The gate is open'), 150); break;
      case 'goal': sfx('goal'); break;
      case 'spinkill': pop(e.x, e.y - 8, TT('스핀!', 'SPIN!'), '#fff'); break;
    }
  }
  st.ev = [];
}
// Bonus rooms: warp into a ring's room (the outer level is stashed in G.main) and back.
function enterRoom(ringIdx) {
  var ring = G.L.rings[ringIdx]; if (!ring || G.main) return;
  var room = PF.roomLevel(G.seed, G.L.n + ringIdx, !!ring.secret); if (!room.valid) return;
  G.main = { st: G.st, L: G.L, ring: ring }; sfx('warp');
  var p0 = G.st.p; G.L = room; G.st = PF.newState(room, { rec: true, pw: p0.pw, mount: p0.mount }); aiReset(); setAuto(0); G.cam = 0; G.parts = []; G.pops = []; G.bumps = []; G.hint = null;
  say(ring.secret ? TT('비밀방! 끝까지 가면 비밀 출구', 'Secret room! Reach the end for a secret exit') : TT('보너스 방', 'Bonus room'), 150);
}
function leaveRoom() {
  var m = G.main, room = G.st; G.main = null; var secret = G.L.exitKind === 'secret'; G.L = m.L; G.st = m.st;
  G.st.score += room.score; G.st.coins += room.coins; var p = G.st.p; setWorldPw(p, room.p.pw); p.mount = room.p.mount;
  if (secret) { G.secretExit = true; p.won = true; G.st.f++; return; }
  p.x = m.ring.out.x; p.y = m.ring.out.y - (p.h - 14); p.vx = 0; p.vy = 0; p.inv = 40; G.cam = Math.max(0, Math.min(G.L.w * TS - VW, p.x - VW * 0.4)); aiReset(); setAuto(0);
}
function setWorldPw(p, v) { PF.setPw(p, v); }
// Main update, run at a fixed 60 Hz by frame(): ambient music, effects, then per-mode logic. Auto modes advance menus on timers. In play: auto mask -> PF.step -> events -> win / death; dying and clear run their animations, then bank score and return to the map or retry. Finally the camera follows the hero.
function fixedStep() {
  G.frame++;
  if (G.mode === 'play' && G.L && G.frame % 150 === 0) { var pt = (PF.THEME_PITCH && PF.THEME_PITCH[G.L.theme]) || 1, nt = [0, 7, 3, 10][(G.frame / 150 | 0) % 4]; tone(110 * pt * Math.pow(2, nt / 12), 110 * pt * Math.pow(2, nt / 12), 2.2, 'sine', 0.018); }
  if (G.msgT > 0 && G.mode !== 'pause') G.msgT--;
  var st = G.st, i;
  if (G.mode === 'play' && st && G.L && G.L.ropes && !G.ropeHint && !G.auto) for (i = 0; i < G.L.ropes.length; i++) if (Math.abs(st.p.x - G.L.ropes[i].px) < 170) { G.ropeHint = 1; say(TT('밧줄: 공중에서 위(↑)로 잡고, 좌우 키를 흔들리는 박자에 맞춰 눌러 크게 흔든 뒤 점프로 놓으세요', 'Rope: hold Up in the air to grab it, push Left/Right in rhythm with the swing to build height, Jump to let go'), 300); break; }   // once: the rope controls
  for (i = G.parts.length - 1; i >= 0; i--) { var q = G.parts[i]; q.x += q.vx; q.y += q.vy; q.vy += q.g; if (--q.life <= 0) G.parts.splice(i, 1); }
  for (i = G.pops.length - 1; i >= 0; i--) { var pp = G.pops[i]; pp.y -= 0.5; if (--pp.life <= 0) G.pops.splice(i, 1); }
  for (i = G.bumps.length - 1; i >= 0; i--) if (++G.bumps[i].t > 10) G.bumps.splice(i, 1);
  if (G.mode === 'start' || G.mode === 'over') { if (G.auto && ++G.autoWait > 90) startGame(false); return; }
  if (G.mode === 'map') {
    if (G.auto && ++G.mapCool > 70) { G.mapCool = 0; var nd = nextTarget(); if (nd) { G.sel = nd.i; enterLevel(nd.i); } else { var pwl = Object.keys(G.prog.loopEnd || {}).map(Number).filter(function (id) { return !worldCleared(id) && id !== G.wid; })[0]; if (pwl !== undefined) { setWorld(pwl); saveProg(); } } }   // sent back by a world ending: return to the unfinished world
    return; }
  if (G.mode === 'super') { if (++G.superT > 100 && G.auto) leaveSuper(); return; }
  if (G.mode === 'end') { if (++G.superT > 240 && G.auto) startGame(true); return; }
  if (G.mode === 'select') return;
  if (G.mode === 'sbrowse') { if (G.auto && ++G.sbT > 120) closeSuper(); return; }
  if (G.mode === 'pause' || !st || G.mode === 'loading') return;
  // Play: when the auto player is thinking (mask null) the game waits this frame.
  if (G.mode === 'play') {
    G.thinking = false;
    if (G.auto) { var am = autoMask(st); if (am === null || am === undefined) { G.thinking = true; return; } setAuto(am); }   // null: the route search is still running (spread over frames), the game waits
    PF.step(st, mask());
    handleEvents(st);
    if (G.pendingWarp !== undefined) { var wi = G.pendingWarp; G.pendingWarp = undefined; var wrg = G.L && G.L.rings && G.L.rings[wi]; if (!G.auto || !wrg || !wrg.secret || !G.st.skipSec) enterRoom(wi); }
    if (G.hint && G.hintT > 0) { G.hintT--; if (G.hintT <= 0) G.hint = null; }
    st = G.st; var tc = totalCoins(); if (tc >= G.nextLife) { G.nextLife += 50; G.lives++; sfx('life'); say(TT('코인 50개! 목숨 +1', '50 coins! Extra life'), 120); }
    var p = st.p;
    if (p.dead) { G.mode = 'dying'; G.dieT = 0; G.dy = p.y; G.dvy = -5.5; setAuto(0); finishRun(); if (p.why === 'time') say(TT('시간 초과!', 'Time is up!'), 120); }
    else if (p.won) {
      if (G.main) leaveRoom();
      else { st = G.st; G.carry = carryOf(st.p); G.mode = 'clear'; G.clearT = 0; G.bonus = 1000 + Math.floor(st.t / 60) * 5; st.score += G.bonus; setAuto(0); finishRun(); }
    }
  // Death animation (hero hops and falls); afterwards lose a life and retry from the checkpoint, or game over.
  } else if (G.mode === 'dying') {
    G.dieT++; G.dvy += 0.32; G.dy += G.dvy;
    if (G.dieT > 100) {
      loseLife(); st = G.st;
      if (G.mode !== 'over') { saveProg(); levelInit(st.cp); say(TT('다시 도전! 남은 목숨 ' + G.lives, 'Try again! Lives left: ' + G.lives), 120); }
    }
  // Level clear: end animation (cannon launch / pole slide), then mark the node done (secret exits give a life), return to the map or take a world ending.
  } else if (G.mode === 'clear') {
    G.clearT++; var pw = st.p;
    if (G.L.endCannon) { var ft = Math.max(0, G.clearT - 6); if (G.clearT === 6) { pw.x = G.L.goalX - 6; pw.y = G.L.poleY - 30; } if (G.clearT > 6) { pw.x += 4.2; pw.y -= 3.4 - ft * 0.012; } }   // shot out of the cannon up and away
    else if (G.L.arena) { }
    else pw.y = Math.min(pw.y + 1.2, G.L.poleY - pw.h);
    if (G.clearT > 170) {
      G.base += st.score; G.coinBase += st.coins; var node = G.curNode, d = G.prog.done[G.wid] = G.prog.done[G.wid] || {};
      d[node.i] = 1; if (G.secretExit) { var sc = G.prog.secret[G.wid] = G.prog.secret[G.wid] || {}; sc[node.i] = true; G.lives++; sfx('life'); }
      if (node.kind === 'bonus') { G.lives++; sfx('life'); }
      G.mode = 'map'; G.st = null; G.L = null; G.mapCool = 0;
      if (node.ending) { endWorld(node.ending); }
      else { var tg = nextTarget(); G.sel = tg ? tg.i : G.sel; var lp = G.map.loop; if (lp && node.i === lp.trap && !G.secretExit) { G.sel = lp.back; } if (G.secretExit) { var br = G.map.edges.filter(function (e) { return e.a === node.i && e.secret; })[0]; if (br) G.sel = br.b; } say(lp && node.i === lp.trap && !G.secretExit ? TT('길이 되돌아갔어요! 숨은 출구를 찾아보세요', 'The path leads back! Find the hidden exit') : G.secretExit ?  TT('비밀 출구! 지도에 새 길이 열렸어요', 'Secret exit! A new route opened on the map') : TT('레벨 클리어!', 'Level cleared!'), 150); }
      saveProg();
    }
  }
  // Camera: smooth follow with look-ahead, vertical follow for tall levels, per-room lock for door mazes, and clamp to the odyssey zone cell below.
  if (G.st) { var p2 = G.st.p, tx = Math.max(0, Math.min(G.L.w * TS - VW, p2.x + 6 - VW * 0.42 + p2.vx * 14)); G.cam += (tx - G.cam) * 0.12;
    if (G.L.roomPx) { var rk = Math.floor((p2.x + 6) / G.L.roomPx); tx = rk * G.L.roomPx + (G.L.roomPx - VW) / 2 + TS / 2; G.cam = (G.roomK === rk) ? G.cam + (tx - G.cam) * 0.2 : tx; G.roomK = rk; }   // door mazes: the camera stays on the current room (never shows the next room over the wall)
    var RW = G.L.rows || PF.ROWS, ty = Math.max(0, Math.min(RW * TS - VH, p2.y + p2.h / 2 - VH * 0.55 + p2.vy * 6)); G.camY = (G.camY === undefined || RW === PF.ROWS) ? ty : G.camY + (ty - G.camY) * 0.14;
    // Odyssey (zoned) levels: clamp the camera to the zone cell the hero is in so two zone looks never show together; a change of look cuts instantly.
    if (G.L.zones) {   // winding journey: the camera never leaves the cell the hero is in, so two looks are never on screen together; entering a cell with another look cuts to it
      var Lz = G.L, zx = Math.max(0, Math.min(Lz.zoneGX - 1, Math.floor((p2.x + 6) / (Lz.zoneCW * TS)))), zy = Math.max(0, Math.floor((p2.y + p2.h / 2) / (Lz.zoneCH * TS))), zk = zy * Lz.zoneGX + zx;
      var x0 = zx * Lz.zoneCW * TS, y0 = zy * Lz.zoneCH * TS, cx = Math.max(x0, Math.min(x0 + Lz.zoneCW * TS - VW, tx)), cy = Math.max(y0, Math.min(y0 + Lz.zoneCH * TS - VH, ty));
      if (G.zoneK !== zk && (G.zoneK === undefined || Lz.zones[G.zoneK] !== Lz.zones[zk])) { G.cam = cx; G.camY = cy; } else { G.cam = Math.max(x0, Math.min(x0 + Lz.zoneCW * TS - VW, G.cam)); G.camY = Math.max(y0, Math.min(y0 + Lz.zoneCH * TS - VH, G.camY + (cy - G.camY) * 0.14)); }
      G.zoneK = zk; } }
}

// Fixed-timestep loop: accumulate real time, run up to 6 steps of 1/60 s, then render once.
var last = 0, acc = 0;
function frame(t) {
  requestAnimationFrame(frame);
  var dt = Math.min(0.1, (t - last) / 1000 || 0); last = t; acc += dt; var n = 0;
  while (acc >= 1 / 60 && n < 6) { try { fixedStep(); } catch (e) { window.__errs.push('step ' + e.message + ' ' + (e.stack || '').split('\n')[0]); acc = 0; } acc -= 1 / 60; n++; }
  if (n === 6) acc = 0;
  try { if (G.mode === 'start') PFR.startScreen(G, ctx, BS); else PFR.render(G, ctx, BS); } catch (e) { window.__errs.push('render ' + e.message + ' ' + (e.stack || '').split('\n')[0]); }
}
G.seed = parseInt(Q.get('seed'), 10) || lastSeed() || 1; G.sm = {}; G.prog = loadProg(G.seed) || { done: {}, secret: {}, wcl: {}, cur: 0, front: 0 }; setWorld(PF.worldExists(G.prog.cur) ? G.prog.cur : 0); G.hasSave = hasProgress(G.prog);
// Boot: URL params (seed, autostart, auto) for tests and the embedded shell.
if (Q.get('autostart') === '1') startGame();
if (Q.get('auto') === '1') window.toggleAuto();
requestAnimationFrame(frame);
// test hook: with auto play on, force-clear every level (the map / super-map flow is what is being tested)
// Test hooks.
window.__pfFastRun = function () { window.__ffIv = setInterval(function () { for (var k = 0; k < 6; k++) { if (G.mode === 'play' && G.st) { G.st.p.won = true; } else if (G.mode === 'map' || G.mode === 'super' || G.mode === 'clear' || G.mode === 'start' || G.mode === 'over' || G.mode === 'end' || G.mode === 'dying') fixedStep(); } }, 4); };
window.__pfDebug = function () { var p = G.st ? G.st.p : null; return { mode: G.mode, n: G.n, node: G.curNode && G.curNode.n, x: p && Math.round(p.x), y: p && Math.round(p.y), lives: G.lives, score: G.base + (G.st ? G.st.score : 0), coins: totalCoins(), auto: G.auto, pw: p && p.pw, vx: p && p.vx, vy: p && p.vy, ground: p && p.ground, hint: !!G.hint, msg: G.msg, best: G.best, errs: window.__errs.length, w: G.w, sel: G.sel, kind: G.L && G.L.kind, room: !!G.main }; };
})();
