/* Doodle / 두들 - draw shapes, cut ropes, guide the ball to the star(s). Physics: planck.js (Box2D port). Levels are procedural (seeded).
   Inspired by Crayon Physics and other Box2D puzzle games; own art, no levels copied. See core.js (simulation), levels.js (generator), view.js (visible part of the map) and planner.js (auto-solver). */
(function () {
'use strict';
var KO = /^ko/i.test(navigator.language || 'ko'), TOUCH = !!window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
var TX = KO ? {
  title: '두들', level: '레벨', seed: '시드', best: '최고', draw: '그리기', erase: '지우기/자르기', undo: '되돌리기', restart: '다시', start: '시작', ckptBack: '공을 잃어서 마지막 별을 먹은 시점으로 되돌렸어요(그 뒤에 그린 것은 사라져요). 고친 뒤 시작(스페이스)을 누르세요.', starsReset: '공을 잃어서 별을 처음부터 다시 먹어야 해요',  pick: '레벨 선택', prevL: '이전 레벨', nextL: '다음 레벨', locked: '아직 열리지 않은 레벨',  ropeFull: '밧줄이 너무 많아서 이 밧줄은 걸지 못했어요. 안 쓰는 밧줄을 지운 뒤 다시 그려 주세요.',  rope: '밧줄', hintRopeTool: '밧줄: 선을 그리면 그린 선의 길이 그대로, 그린 모양 그대로 밧줄이 놓입니다. 끝이 그린 물체나 땅/벽 위면 거기에 매달리고, 빈 곳이면 늘어집니다. 지우기 모드로 가로질러 끌어 끊습니다.',  ouch: '앗! 가시에 찔렸어요. 잠시 뒤 처음 자리로 돌아갑니다.',  wrong: '순서가 틀렸어요',  pin: '핀', hintBoost: '공을 누르면 속도가 붙습니다.', hintPin: '핀: 빈 곳(배경)을 누르면 그 자리에 고정된 핀이 되고, 거기 겹쳐 그리는 것들은 핀을 축으로 회전합니다. 물체/밧줄 위에 꽂으면 배경에는 고정되지 않고, 그 위에 이어서 그리는 것과 서로 연결됩니다. 핀을 다시 누르거나 지우기/자르기 모드로 지우면 빠집니다.', pin: '핀', hintPin: '핀: 빈 곳(배경)을 누르면 그 자리에 고정된 핀이 되고, 거기 겹쳐 그리는 것들은 핀을 축으로 회전합니다. 물체/밧줄 위에 꽂으면 배경에는 고정되지 않고, 그 위에 이어서 그리는 것과 서로 연결됩니다. 핀을 다시 누르거나 지우기 모드로 지우면 빠집니다.',
  hint0: '끌어서 그리면 물체가 됩니다. 공을 모든 별에 닿게 하세요. 다 그렸으면 Space(시작).',
  hintRope: ' 밧줄은 지우기/자르기 모드(또는 오른쪽 버튼 드래그)로 가로질러 쓸어서 끊습니다.',
  hintBig: TOUCH ? ' 이 레벨은 화면보다 커요. 구석의 작은 지도를 눌러 둘러보세요.' : ' 이 레벨은 화면보다 커요. 마우스 휠, 방향키, 구석의 작은 지도로 둘러보세요.',
  hintRun: '막히면 다시(R)로 같은 레벨을 처음부터. 공이 떨어지면 1초 뒤 제자리로 돌아옵니다.',
  hintErase: '지우기/자르기: 선과 핀은 누르거나 끌어서 지우고, 밧줄은 가로질러 끌거나 눌러서 끊습니다.', win: '클리어!', copied: '이 레벨의 주소를 복사했어요', nolink: '주소: ',
  tooLong: '선이 너무 길어요(레벨 8부터 한 획은 최대 약 600px). 나눠서 그리세요.', tooMany: '선이 너무 많아 가장 오래된 선을 지웠어요', thinking: '풀이를 찾는 중...', nosol: '해답을 찾지 못했습니다.', nosolHere: '지금 상태에서는 풀이를 찾지 못했어요. 다시(R)로 처음부터 하고 F4를 눌러 보세요.', autoOn: '자동으로 푸는 중...',
  hintShown: '힌트: 선 하나를 그렸어요. 다시 누르면 다음 단계입니다.', hintPinned: '힌트: 핀으로 고정한 선을 그렸어요. 다시 누르면 다음 단계입니다.', hintRunMsg: '힌트: 시작! 다음 별까지 보여 줄게요.', hintCutMsg: '힌트: 밧줄을 잘랐어요.',
  thinkingOf: function (n) { return '별 ' + n + '까지 가는 길을 찾는 중...'; }, autoOf: function (n, all) { return '자동으로 푸는 중... (별 ' + n + ' / ' + all + ')'; },
  hintStarOf: function (n) { return '힌트: 별 ' + n + '까지 왔어요. 게임은 잠깐 멈춰 있어요. 이어서 하려면 시작(스페이스)이나 공을 누르세요. F4를 다시 누르면 다음 별까지 보여 줍니다.'; }, hintDoor: '힌트: 문이 열렸어요. 게임은 잠깐 멈춰 있어요. 이어서 하려면 시작(스페이스)이나 공을 누르세요. F4를 다시 누르면 다음 단계를 보여 줍니다.', hintWatch: '힌트: 공이 가는 중이에요. 잠시 지켜보세요.', hintFail: '힌트대로 되지 않았어요. 다시 누르면 다른 방법을 찾아볼게요.'
} : {
  title: 'Doodle', level: 'Level', seed: 'Seed', best: 'Best', draw: 'Draw', erase: 'Erase / Cut', undo: 'Undo', restart: 'Restart', start: 'Start', ckptBack: 'Ball lost - the board went back to your last star (anything drawn afterwards is gone). Fix your build, then press Start (Space).', starsReset: 'Ball lost - collect the stars again',  pick: 'Choose a level', prevL: 'Previous level', nextL: 'Next level', locked: 'Not unlocked yet',  ropeFull: 'There are too many ropes, so this one was not hung. Erase one you no longer need, then draw it again.',  rope: 'Rope', hintRopeTool: 'Rope: draw a line - the rope is exactly as long as the line you draw and starts in that shape. An end over a drawn object or the ground/walls is attached there; over empty space it hangs free. Drag across it in Erase mode to cut it.',  ouch: 'Ouch! Spiked. The ball returns to its start in a moment.',  wrong: 'Wrong order',  pin: 'Pin', hintBoost: 'Press on the ball to give it a push.', hintPin: 'Pin: on empty background it is fixed in place, and anything drawn over it rotates around it. On an object or rope it is NOT fixed to the background - it joins that object with whatever you draw over it next. Click a pin again, or use Erase mode, to remove it.', pin: 'Pin', hintPin: 'Pin: on empty background it is fixed in place, and anything drawn over it rotates around it. On an object or rope it is NOT fixed to the background - it joins that object with whatever you draw over it next. Click a pin again, or use Erase mode, to remove it.',
  hint0: 'Drag to draw - drawings become solid objects. Make the ball touch every star. When ready press Space (start).',
  hintRope: ' Cut the rope in Erase / Cut mode (or right-button drag) by swiping across it.',
  hintBig: TOUCH ? ' This level is bigger than the screen: press the small map in the corner to look around.' : ' This level is bigger than the screen: look around with the mouse wheel, the arrow keys or the small map in the corner.',
  hintRun: 'Stuck? Restart (R) replays the same level. A fallen ball returns to its start after 1 s.',
  hintErase: 'Erase / Cut: tap or drag over strokes and pins to erase them; drag across a rope (or tap it) to cut it.', win: 'Cleared!', copied: 'Level link copied', nolink: 'Link: ',
  tooLong: 'That stroke is too long (from level 8 one stroke is at most about 600 px). Split it up.', tooMany: 'Too many strokes - the oldest one was removed', thinking: 'Looking for a solution...', nosol: 'No solution found.', nosolHere: 'Found no way from here. Restart the level (R) and press F4 again.', autoOn: 'Solving automatically...',
  hintShown: 'Hint: one stroke drawn. Press again for the next step.', hintPinned: 'Hint: a stroke held by pins. Press again for the next step.', hintRunMsg: 'Hint: off we go, up to the next star.', hintCutMsg: 'Hint: rope cut.',
  thinkingOf: function (n) { return 'Looking for a way to star ' + n + '...'; }, autoOf: function (n, all) { return 'Solving automatically... (star ' + n + ' of ' + all + ')'; },
  hintStarOf: function (n) { return 'Hint: that was the way to star ' + n + '. The game waits for you: press Start (Space) or the ball to go on, or F4 again to see the way to the next star.'; }, hintDoor: 'Hint: the door is open. The game waits for you: press Start (Space) or the ball to go on, or F4 again to see the next step.', hintWatch: 'Hint: the ball is on its way, just watch.', hintFail: 'That hint did not work out. Press again and I will look for another way.'
};

var DP = window.DP, W = DP.W, H = DP.H, S = DP.S, BALL_R = DP.BALL_R, STAR_R = DP.STAR_R;
var INK = '#27324b';
var COLORS = ['#e4572e', '#f3a712', '#17a398', '#7768ae', '#ef476f', '#6aa84f', '#2e86ab'];
var sim, level, running, won, winT, fallT, colorIdx = 0, ckpt = null;       // ckpt: board snapshot taken when the last star was collected
var PORT_COL = ['#2e86ab', '#e8861c', '#c9189b'];          // one colour for each pair of portals (a map has three pairs at most)
function portCol(ci) { return PORT_COL[ci % PORT_COL.length]; }
var view = DP.makeView({ ink: INK, colors: COLORS, portCol: portCol, busy: function () { return !!drawing; } });      // view.js: the visible part of the map, screen <-> world
var seed0, levelNo = 1, best = 0, particles = [], mode = 'draw', preview = null, swipeFx = null, manual = false;
try { best = parseInt(localStorage.getItem('doodle_best') || '0', 10) || 0; } catch (e) {}
function mulberry32(a) { return DP.mulberry32(a); }

/* ---------- auto-solver (F3) and hint (F4) ----------
   planner.js returns a plan: what to draw, pin, erase, cut and press, and at which step. It is carried out here with the same functions as the player's input.
   The world stands still while the search runs and while the pen draws in the middle of a run. The world is rebuilt from the snapshot the plan was made for, so that
   everything happens exactly as predicted; a plan ends after plan.result.steps steps, then the next one is asked for.
   phase: idle -> planning -> draw <-> run -> idle -> ...; hold = a hint has shown one step of the plan and waits for the next press. */
var auto = { on: false, hint: false, phase: 'idle', board: null, gen: null, plan: null, i: 0, base: 0, pen: null, color: null, shown: 0, pins: 0, exec: false, fails: {}, restarts: 0, doors: 0, ahead: null, next: null, wait: 0, pause: 0, shows: false };
var pool = null;                                 // planpool.js: workers for the search (null / dead -> the search runs here)
try { pool = DP.makePool ? DP.makePool() : null; } catch (e) {}
if (pool) pool.onresult = function () { if (!manual) think(); };
function markAuto(on) { try { window.parent !== window && window.parent.setAutoMark && window.parent.setAutoMark(on); } catch (e) {} }
function dropPlan() { if (pool) pool.cancel(); auto.phase = 'idle'; auto.board = auto.gen = auto.plan = auto.pen = auto.ahead = auto.next = null; auto.pause = 0; }
function userChanged() {                         // the player did something: the plan does not fit any more
  if (auto.exec || (auto.phase === 'idle' && !auto.hint && !auto.ahead)) return;
  dropPlan(); if (auto.hint) { auto.hint = false; setStatus(running ? TX.hintRun : TX.hint0); }
}
/* the board as it is now, and back to it: a new Sim with new objects, the undo history included */
function saveBoard() { return { snap: sim.snapshot(), history: saveHistory() }; }
function loadBoard(b) {
  var gates = sim.gates; sim = new DP.Sim(level, b.snap); sim.onStroke = prepStroke; sim.strokes.forEach(prepStroke); history = loadHistory(b.history);
  gates.forEach(function (g, i) { sim.gates[i].slid = g.slid; });        // a door that is just sliding goes on sliding
}

function search(snap, going, ms) { return DP.plan(level, snap, going, { pool: pool && pool.begin(level), attempt: (auto.fails[snap.next] || 0) + auto.restarts, maxMs: ms }); }
function thinking() { return sim.stars.length > 1 ? TX.thinkingOf(sim.next + 1) : TX.thinking; }
function solving() { return sim.stars.length > 1 ? TX.autoOf(sim.next + 1, sim.stars.length) : TX.autoOn; }
function beginPlan() {
  var a = auto.ahead, q = a && a.list[0]; auto.board = saveBoard(); auto.phase = 'planning'; auto.wait = 0; if (!running || auto.hint) setStatus(thinking());
  if (q && (q.res ? q.res.ok : a.gen) && sameState(q.snap, auto.board.snap)) { a.list.shift(); if (q.res) startPlan(q.res); else auto.next = q; return; }      // planned already, or just being planned
  auto.ahead = null; auto.gen = search(auto.board.snap, running);
}
function pumpPlan(budget) {                      // one slice of the search: for the plan that is waited for, else for the next ones
  var now = auto.phase === 'planning', a = auto.ahead, g = now && auto.gen || a && a.gen; if (!g) return;
  DP.planCtl.deadline = performance.now() + budget;
  var r, bad = null; try { r = g.next(); } catch (e) { bad = e; r = { done: true, value: { ok: false } }; }
  if (g === auto.gen) { if (r.done) startPlan(r.value); }
  else {
    if (r.done) a.gen = null;
    if (now && auto.next.res) startPlan(auto.next.res); else if (now && r.done) startPlan({ ok: false });
  }
  if (bad) throw bad;
}
var thought = 0;                                 // ms of search since the last frame
function think() {                               // whatever this frame has left for the search: most of it while the world stands still for it, a little while things move
  var left = (auto.phase === 'planning' ? 12 : 5) - thought, t = performance.now(); if (left < 1) return;
  pumpPlan(left); thought += performance.now() - t;
}
function startPlan(res) {
  if (!auto.ahead && pool) pool.cancel();
  if (!res.ok) { noPlan(); return; }
  loadBoard(auto.board); auto.gen = auto.next = null; auto.plan = res; auto.i = 0; auto.base = sim.simT; auto.shown = auto.pins = 0; auto.phase = 'draw';
  auto.color = res.kind === 'simple' ? null : COLORS[colorIdx++ % COLORS.length];      // the pieces of one track look like one drawing
  if (!res.final && !(auto.ahead && (auto.ahead.gen || auto.ahead.list.length))) auto.ahead = lookAhead(res, auto.board.snap, auto.on ? 2 * sim.stars.length : 1);
  if (auto.on) setStatus(solving()); else if (running) setStatus(TX.hintRunMsg);
}
/* While a plan is carried out the search for the next ones already runs, each from the state in which the plan before it is going to end: the way through a map with many stars is mostly known before the ball gets there.
   list: the plans to come, { snap: the board it is made for, res: the plan, null while it is being searched for } */
function sameState(a, b) { function f(s) { return JSON.stringify(s, function (k, v) { return k === 'color' || k === 'seed' || k === 'geom' ? undefined : v; }); } return f(a) === f(b); }
function lookAhead(p, snap, stars) {
  var a = { list: [], gen: null };
  a.gen = (function* () {
    for (; p.ok && !p.final && stars > 0; stars--) {
      var s = new DP.Sim(level, snap), i = 0, q = { snap: null, res: null };
      for (var t = 0; t < p.result.steps; t++) { while (i < p.events.length && p.events[i].t <= t) s.apply(p.events[i++]); s.step(); if (performance.now() > DP.planCtl.deadline) yield; }
      if (s.next < p.result.got) return;
      q.snap = snap = s.snapshot(); a.list.push(q); p = q.res = yield* search(snap, true, 40000);      // it only gets a small part of every frame, therefore more time
    }
  })();
  return a;
}
function noSolution(text) { var was = auto.on; auto.on = auto.hint = false; dropPlan(); setStatus(text || TX.nosol); if (was) markAuto(false); }
var AGAIN = 3;                                     // so often F3 starts a level from the beginning when it got stuck. Hardly ever more than once, but every go is different
function countFail() { return auto.fails[sim.next] = (auto.fails[sim.next] || 0) + 1; }      // per star; the search tries something else then
function noPlan() {                              // nothing found from here: F3 lets the ball roll on for a moment and looks again, then it starts the level from the beginning
  countFail();
  var fresh = !running && !ckpt && !sim.strokes.length && !sim.pins.length && !sim.ropes.some(function (r) { return !r.level; });
  if (auto.on && auto.fails[sim.next] % 2) { dropPlan(); auto.exec = true; startSim(); auto.exec = false; setStatus(solving()); auto.pause = 50; return; }        // the ball may only be at an awkward place just now: let it move on and try something else
  if (auto.on && auto.restarts < AGAIN) { auto.restarts++; restartLevel(true); } else noSolution(!fresh && auto.hint ? TX.nosolHere : TX.nosol);
}
function planFailed() {                          // ball lost, wrong star, or the plan came to nothing: another try from where the ball is now, after three of them once from the beginning
  var n = countFail(); dropPlan();
  if (!auto.on) { auto.hint = false; setStatus(TX.hintFail); return; }
  if (n % 3) return;
  if (auto.restarts++ >= AGAIN) noSolution(); else restartLevel(true);
}
function planOver() {                            // all steps done
  var p = auto.plan, before = auto.board.snap.next;
  auto.doors = sim.next > before ? 0 : auto.doors + 1;                                // plans that only prepare something (a door, a ride on a platform) must come to an end too
  if (sim.next < p.result.got || auto.doors > 12) { auto.doors = 0; planFailed(); return; }
  auto.phase = 'idle'; auto.board = auto.plan = null;                                 // not dropPlan: the search for the next plan may be under way already
  if (auto.on && !sim.won) { beginPlan(); return; }                                   // at once: one more step of the world, and the plan that is ready would not fit any more
  if (auto.hint) {
    if (!sim.won) { running = false; auto.shows = true; updateHud(); if (p.kind === 'tidy' || p.kind === 'pipe' && sim.next === before) return; setStatus(sim.next === before ? TX.hintDoor : TX.hintStarOf(sim.next)); }      // a star, or only an open door: the world waits, as after a lost ball: otherwise the ball rolls on while the player reads. Tidying up is no step to look at: the hint goes on from there
    auto.hint = false;
  }
}
function beforeStart(e) { return e.type !== 'cut' && e.type !== 'press'; }             // what can be done before the start
function playPlan() {                            // everything that is due before the next step of the world
  var p = auto.plan, ev = p.events, t = sim.simT - auto.base, e;
  if (t >= p.result.steps) { planOver(); return; }
  for (;;) {
    e = ev[auto.i]; if (e && e.t > t) e = null;
    if (!running && (!e || !beforeStart(e))) {
      if (auto.hint && auto.shown && p.kind !== 'door') { showStep(); return; }
      auto.exec = true; startSim(); auto.exec = false; setStatus(auto.on ? solving() : TX.hintRunMsg); continue;
    }
    if (!e) { auto.phase = 'run'; return; }
    if ((e.type === 'swipe' || e.type === 'stroke') && !penDown(e, ev, t)) { auto.phase = 'draw'; return; }
    playEvent(e); auto.i++;
    if (!running) { if (!/^(erase|unpin|unrope|swipe)$/.test(e.type)) auto.shown++; if (e.type === 'pin') auto.pins++; if (auto.hint && e.type === 'stroke' && p.kind !== 'door') { showStep(); return; } }
  }
}
function showStep() { setStatus(auto.pins ? TX.hintPinned : TX.hintShown); auto.hint = false; auto.shown = auto.pins = 0; auto.phase = 'hold'; }
function penDown(e, ev, t) {                     // moves the pen along the stroke; true when it is complete. Unhurried before the start, quick in the middle of a run
  if (!auto.pen && e.type === 'swipe') auto.pen = { raw: [e.p, e.q], n: 0, N: running ? 4 : 8, box: boxOf([e.p, e.q]), late: 0, erase: true };      // the eraser: a short move through a rope
  if (!auto.pen) {
    var n = 0, len = DP.pathLen(e.raw); for (var i = auto.i; i < ev.length && ev[i].t <= t; i++) if (ev[i].type === 'stroke') n++;
    auto.pen = { raw: e.raw, n: 0, N: running ? Math.max(6, Math.min(24, len / 16) * Math.min(1, 5 / n)) : Math.max(12, DP.planDur(e.raw) * Math.min(1, 5 / n)), box: boxOf(e.raw), late: 0 };
  }
  var c = auto.pen; if (!c.n && c.late++ < 45 && !view.sees(c.box)) return false;                                  // the view comes along first
  c.n++; c.pts = c.raw.slice(0, Math.max(2, Math.ceil(c.raw.length * c.n / c.N)));
  if (c.erase) c.pts[1] = [0, 1].map(function (i) { return c.raw[0][i] + (c.raw[1][i] - c.raw[0][i]) * c.n / c.N; });
  if (c.n < c.N) return false;
  auto.pen = null; return true;
}
function boxOf(pts) { var b = [1e9, 1e9, -1e9, -1e9]; pts.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); return b; }
function playEvent(e) {
  auto.exec = true;
  if (e.type === 'stroke') addStroke(e.raw);
  else if (e.type === 'pin') pinAt(e.x, e.y);
  else if (e.type === 'unpin') takePin(sim.nearestPin(e.x, e.y, 1));
  else if (e.type === 'erase') eraseStroke(sim.strokes.filter(function (q) { return q.id === e.id; })[0]);
  else if (e.type === 'unrope') sim.apply(e);
  else if (e.type === 'swipe') cutSwipe(e.p, e.q);
  else if (e.type === 'cut') { cutLevelRope(); if (auto.hint) setStatus(TX.hintCutMsg); }
  else if (e.type === 'press') boostBall();
  auto.exec = false;
}
function autoTick() {                            // once per step, before the world moves
  if (!(auto.on || auto.hint) || won || failing || fallT || sim.dead()) return;
  if (auto.phase === 'idle') { if (auto.pause > 0 && running) auto.pause--; else beginPlan(); }
  else if (auto.phase === 'planning') { if (++auto.wait === 12) setStatus(thinking()); }                          // a short pause needs no explanation
  else if (auto.plan) playPlan();
}
function toggleAuto() {
  auto.on = !auto.on;
  if (auto.on) { view.back(); auto.hint = false; auto.fails = {}; auto.restarts = 0; if (auto.phase === 'hold') auto.phase = 'draw'; setStatus(auto.plan ? solving() : thinking()); }
  else {
    if (auto.plan && !running) { auto.phase = 'hold'; auto.pen = auto.ahead = null; if (pool) pool.cancel(); } else dropPlan();
    setStatus(running ? TX.hintRun : TX.hint0);
  }
  markAuto(auto.on);
  return auto.on;
}
function giveHint() {                            // one press = one step of the way: a drawing, or the start and the run to the next star
  if (auto.on || won) return false;
  if (auto.hint) { if (running && auto.plan) setStatus(TX.hintWatch); return true; }
  view.back(); auto.hint = true; if (auto.phase === 'hold') auto.phase = 'draw';
  return true;
}

/* ---------- level / game flow ---------- */
function prepStroke(st) { if (!st.passes) prepRender(st); }
/* ---------- progress (localStorage): seed, furthest level reached, last played level, cleared levels ---------- */
var prog = { seed: 0, furthest: 1, last: 1, cleared: {} }, persist = true;
function freshProg(sd) { return { seed: sd >>> 0, furthest: 1, last: 1, cleared: {} }; }
function readProg() { try { var o = JSON.parse(localStorage.getItem('doodle_progress') || 'null'); if (o && isFinite(o.seed) && o.furthest >= 1 && o.last >= 1) { o.cleared = o.cleared || {}; return o; } } catch (e) {} return null; }
function saveProg() { if (!persist) return; try { localStorage.setItem('doodle_progress', JSON.stringify(prog)); } catch (e) {} }
function loadLevel(sd, L, keepAuto, same) {      // same: the level that is there already, from its beginning
  if ((sd >>> 0) !== prog.seed) { prog = freshProg(sd); persist = false; }       // a level of some other seed (shared link): do not touch the saved progress
  seed0 = sd >>> 0; levelNo = L; prog.last = L; if (L > prog.furthest) prog.furthest = L; saveProg();
  if (!same) level = DP.genLevel(seed0, L);
  sim = new DP.Sim(level); sim.onStroke = prepStroke; history = []; ckpt = null;
  running = false; won = false; winT = 0; fallT = 0; failing = false; failT = 0; particles = []; preview = null; drawing = null; swipeFx = null; if (!keepAuto) auto.hint = false;      // a stroke being drawn or a pending hint belongs to the old board
  dropPlan(); auto.shows = false; auto.doors = 0; if (!keepAuto) { auto.fails = {}; auto.restarts = 0; }
  if (!view.setLevel(level)) { still = null; view.dirty(); } updateHud(); setStatus(TX.hint0 + (level.rope ? TX.hintRope : '') + (view.big ? TX.hintBig : ''));
  try { var u = new URL(location.href); u.searchParams.set('seed', seed0); u.searchParams.set('level', L); history.replaceState(null, '', u.toString()); } catch (e) {}
}
function restartLevel(fromAuto) { loadLevel(seed0, levelNo, fromAuto === true, true); return true; }
function newGame() { var sd = 1 + Math.floor(Math.random() * 99999); prog = freshProg(sd); persist = true; auto.on = false; markAuto(false); loadLevel(sd, 1); return true; }
function stepLevel(dir) { var t = levelNo + dir; if (t < 1 || t > prog.furthest) return false; closePicker(); loadLevel(seed0, t); return true; }
function gotoLevel(t) { if (t < 1 || t > prog.furthest) return false; closePicker(); loadLevel(seed0, t); return true; }
function openPicker() {
  var box = $('picker'), grid = $('pgrid'), top = Math.max(prog.furthest + 3, 12); grid.innerHTML = '';
  for (var i = 1; i <= top; i++) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = i + (prog.cleared[i] ? ' \u2713' : '');
    b.className = 'lvb' + (prog.cleared[i] ? ' cleared' : '') + (i === levelNo ? ' cur' : '') + (i > prog.furthest ? ' locked' : '');
    if (i > prog.furthest) { b.disabled = true; b.title = TX.locked; } else (function (n) { b.onclick = function () { gotoLevel(n); }; })(i);
    grid.appendChild(b);
  }
  $('ptitle').textContent = TX.pick + ' (' + TX.seed + ' ' + seed0 + ')'; box.style.display = 'flex';
  var cur = grid.querySelector('.cur'); if (cur) grid.scrollTop = cur.offsetTop - grid.offsetTop - (grid.clientHeight - cur.offsetHeight) / 2;      // the present level in the middle, as far as the list allows
}
function pickerOpen() { return $('picker').style.display === 'flex'; }
function closePicker() { var b = $('picker'); if (b) b.style.display = 'none'; }
function togglePicker() { if (pickerOpen()) closePicker(); else openPicker(); }
function startSim() { if (running || won) return; running = true; auto.shows = false; view.back(); updateHud(); setStatus(TX.hintRun); userChanged(); }
function addStroke(raw) {
  var st = sim.addStroke(raw, { color: auto.exec && auto.color || COLORS[colorIdx++ % COLORS.length], seed: (Math.random() * 1e9) | 0 });
  if (!st) return null;
  if (sim.events.indexOf('toomany') >= 0) { sim.events = []; setStatus(TX.tooMany); }
  remember({ t: 'stroke', st: st }); userChanged();
  return st;
}
var history = [];
function there(a) { return a.t === 'stroke' ? sim.strokes.indexOf(a.st) >= 0 : a.t === 'rope' ? sim.ropes.indexOf(a.rope) >= 0 : sim.pins.indexOf(a.pin) >= 0; }
function remember(a) { history = history.filter(there); history.push(a); }        // only what is still on the board can be undone
// A rebuilt world (saveBoard / loadBoard) has new objects: the undo history is stored by stroke id / rope path / pin position and looked up again.
function saveHistory() {
  return history.filter(there).map(function (a) {
    if (a.t === 'stroke') return { t: a.t, id: a.st.id };
    if (a.t === 'rope') return { t: a.t, P: a.rope.spec.P };
    var q = sim.pinPos(a.pin); return { t: a.t, type: a.pin.type, x: q[0], y: q[1] };
  });
}
function loadHistory(saved) {
  return saved.map(function (h) {
    if (h.t === 'stroke') { var st = sim.strokes.filter(function (q) { return q.id === h.id; })[0]; return st && { t: h.t, st: st }; }
    if (h.t === 'rope') { var rope = sim.ropes.filter(function (r) { return !r.level && r.spec.P === h.P; })[0]; return rope && { t: h.t, rope: rope }; }
    var pin = sim.pins.filter(function (p) { return p.type === h.type && p.x === h.x && p.y === h.y; })[0]; return pin && { t: h.t, pin: pin };
  }).filter(Boolean);
}
function undoStroke() {
  history = history.filter(there); var a = history.pop(); if (!a) return false;
  var q = a.t === 'stroke' ? toWorldPt(a.st, 0, 0) : a.t === 'pin' ? sim.pinPos(a.pin) : a.rope.spec.P[0]; view.show([q[0] - 40, q[1] - 40, q[0] + 40, q[1] + 40]);      // one should see what goes away
  if (a.t === 'rope') { sim.destroyRope(a.rope); userChanged(); return true; }
  return a.t === 'stroke' ? eraseStroke(a.st) : takePin(a.pin);
}
function toWorldPt(st, lx, ly) { var p = st.body.getPosition(), a = st.body.getAngle(), c = Math.cos(a), s = Math.sin(a); return [p.x * S + lx * c - ly * s, p.y * S + lx * s + ly * c]; }
function eraseStroke(st) { if (!st) return false; sim.removeStroke(st); userChanged(); return true; }
function takePin(pin) { if (!pin) return false; sim.removePin(pin); userChanged(); return true; }
function pinAt(x, y) {
  var pin = sim.usePin(x, y); if (!pin) return null;
  if (pin !== 'removed') remember({ t: 'pin', pin: pin });
  userChanged(); return pin;
}
function strokeAt(x, y) {
  for (var i = sim.strokes.length - 1; i >= 0; i--) {
    var st = sim.strokes[i], b = st.body, p = b.getPosition(), a = b.getAngle(), c = Math.cos(-a), s = Math.sin(-a);
    var dx = x - p.x * S, dy = y - p.y * S, lx = dx * c - dy * s, ly = dx * s + dy * c;
    if (st.kind === 'poly') {
      if (DP.inPoly(lx, ly, st.loc)) return st;
      for (var k = 0; k < st.loc.length; k++) if (DP.distSeg(lx, ly, st.loc[k], st.loc[(k + 1) % st.loc.length]) < 10) return st;
    } else {
      for (var k2 = 0; k2 + 1 < st.loc.length; k2++) if (DP.distSeg(lx, ly, st.loc[k2], st.loc[k2 + 1]) < 11) return st;
    }
  }
  return null;
}
function terrainAt(x, y) {                       // over (or up to 6 px beside) the ground or a block
  return level.boxes.some(function (b) { var dx = x - b.cx, dy = y - b.cy, c = Math.cos(-b.a), s = Math.sin(-b.a); return Math.abs(dx * c - dy * s) <= b.hw + 6 && Math.abs(dx * s + dy * c) <= b.hh + 6; }) ||
    level.chains.some(function (ch) { return ch.pts.some(function (q, i) {
      var p = ch.pts[i - 1]; if (!p) return false; if (DP.distSeg(x, y, p, q) <= 6) return true; if (ch.bottom != null && y > ch.bottom + 6) return false;
      var a = Math.min(p[0], q[0]), b = Math.max(p[0], q[0]); return b > a && x >= a && x <= b && y >= p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]);      // filled below the surface
    }); });
}
function attachAt(x, y) {                        // lookup order: pin/peg, drawn body, static terrain
  var pin = sim.nearestPin(x, y, 10);
  if (pin) {
    if (pin.type === 'peg' || (pin.type === 'fix' && !pin.sts.length)) return { kind: 'peg', pin: pin, snap: [pin.x, pin.y] };
    var pp = sim.pinPos(pin), pst = pin.sts[0];
    if (pst) { var lo = sim.localOf(pst, pp[0], pp[1]); return { kind: 'stroke', st: pst, lx: lo[0], ly: lo[1], snap: pp, also: pin.sts.filter(function (q) { return q !== pst; }) }; }
  }
  var st = strokeAt(x, y);
  if (st) { var p = st.body.getPosition(), a = st.body.getAngle(), dx = x - p.x * S, dy = y - p.y * S, c = Math.cos(-a), s = Math.sin(-a); return { kind: 'stroke', st: st, lx: dx * c - dy * s, ly: dx * s + dy * c }; }
  if (terrainAt(x, y)) return { kind: 'static' };
  return null;
}
function eraseThingAt(x, y) { return takePin(sim.nearestPin(x, y, 13)) || eraseStroke(strokeAt(x, y)); }
function eraseAt(x, y) {                         // a tap in erase mode: erase a pin / stroke, else cut the rope segment under the pointer
  if (eraseThingAt(x, y)) return true;
  var hits = sim.ropeLinksAt(x, y, 9);
  if (hits.length) { var h = hits[hits.length - 1]; sim.cutLink(h.rec, h.k); swipeFx = { p: [x - 14, y - 6], q: [x + 14, y + 6], life: 1 }; if (h.rec.level) startSim(); userChanged(); return true; }
  return false;
}
function cutLevelRope() {                        // the solver's cut: a short swipe across the rope, right at the ball (as Sim.cutRope does it)
  var rec = sim.rope; if (!rec) return;
  var e = sim.linkEnds(rec.links[rec.links.length - 1]), mx = (e[0][0] + e[1][0]) / 2, my = (e[0][1] + e[1][1]) / 2, dx = e[1][0] - e[0][0], dy = e[1][1] - e[0][1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * 26, ny = dx / l * 26;
  sim.cutRope(); swipeFx = { p: [mx - nx, my - ny], q: [mx + nx, my + ny], life: 1 }; burst(mx, my, 8);
}
function eraseSweep(p, q) {                      // a drag in erase mode: erase everything the path touches and cut every rope it crosses
  var n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6));
  for (var i = 0; i <= n; i++) eraseThingAt(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n);
  cutSwipe(p, q);
}
function segSegDist(p, q, a, b) {
  var cr = function (o, u, v) { return (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]); };
  var d1 = cr(a, b, p), d2 = cr(a, b, q), d3 = cr(p, q, a), d4 = cr(p, q, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(DP.distSeg(p[0], p[1], a, b), DP.distSeg(q[0], q[1], a, b), DP.distSeg(a[0], a[1], p, q), DP.distSeg(b[0], b[1], p, q));
}
function cutSwipe(p, q) {
  var hit = sim.cutAt(p, q); if (!hit.length) return false;
  swipeFx = { p: p, q: q, life: 1 }; burst((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 8);
  if (hit.some(function (r) { return r.level; })) startSim();
  userChanged();
  return true;
}
var resetFlash = 0, flashText = '', boostFx = null, failing = false, failT = 0;
function ballHit(x, y) { return Math.hypot(x - sim.bx, y - sim.by) <= BALL_R + 6; }
function boostBall() {                       // press on the ball: Sim.press gives it a push; a press while that cools down (~0.25 s) is swallowed
  if (!running || won) return false;
  var d = sim.press(); if (!d) return true;
  var dx = d[0], dy = d[1];
  boostFx = { life: 1, dx: dx, dy: dy };
  for (var i = 0; i < 8; i++) { var a = Math.atan2(dy, dx) + Math.PI + (Math.random() - 0.5) * 1.6, sv = 80 + Math.random() * 120; particles.push({ x: sim.bx, y: sim.by, vx: Math.cos(a) * sv, vy: Math.sin(a) * sv, life: 0.6, rot: Math.random() * 6, c: i % 2 ? '#ffd166' : '#ef476f' }); }
  userChanged(); return true;
}
function stepOnce() {
  if (failing) { if (--failT <= 0) { var on = auto.on, had = !!auto.plan; failing = false; if (had) planFailed(); restartLevel(on || had); if (had && !auto.on) setStatus(on ? TX.nosol : TX.hintFail); } return; }
  if (!running || auto.phase === 'planning' || auto.phase === 'draw') return;
  sim.step();
  if (sim.wrong && !won) { failing = true; failT = 60; setStatus(TX.wrong); sim.events = []; return; }
  if (sim.events.length) { sim.events.forEach(function (e) { if (e === 'star') { burst(sim.bx, sim.by, 16); updateHud(); if (!sim.won) ckpt = saveBoard(); } else if (e === 'port') { var lp = sim.lastPort; portFx = { from: lp.from, to: lp.to, ci: lp.ci, life: 1 }; for (var pi = 0; pi < 14; pi++) particles.push({ x: lp.to.x, y: lp.to.y, vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260, life: 0.7, rot: Math.random() * 6, c: pi % 2 ? '#ffffff' : portCol(lp.ci) }); } else if (e === 'ouch') { for (var oi = 0; oi < 18; oi++) particles.push({ x: sim.bx, y: sim.by, vx: (Math.random() - 0.5) * 360, vy: -Math.random() * 300, life: 0.9, rot: Math.random() * 6, c: oi % 2 ? '#e63946' : '#7a0f1a' }); setStatus(TX.ouch); } else if (e === 'door') sim.gates.forEach(function (o, i) { if (o.open && !o.slid) burst(level.gates[i].bx, level.gates[i].by - 8, 8); }); }); sim.events = []; }
  if (!won) {
    if (sim.won) { won = true; winT = 90; burst(sim.bx, sim.by, 40); prog.cleared[levelNo] = 1; if (levelNo + 1 > prog.furthest) prog.furthest = levelNo + 1; saveProg(); if (levelNo > best) { best = levelNo; try { localStorage.setItem('doodle_best', String(best)); } catch (e) {} } updateHud(); }
    else {
      if (sim.dead() && !fallT) fallT = 60;
      if (fallT && --fallT === 0) {
        if (ckpt) { loadBoard(ckpt); if (!auto.on) running = false; updateHud(); setStatus(TX.ckptBack); resetFlash = 1; flashText = ''; view.home(); }
        else { sim.respawn(); sim.events = []; updateHud(); setStatus(TX.starsReset); resetFlash = 1; flashText = TX.starsReset; view.home(); }
        if (auto.plan) planFailed();
      }
    }
  } else if (--winT <= 0) { loadLevel(seed0, levelNo + 1, false); }
}
function burst(x, y, n) {
  for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, v = 60 + Math.random() * 260; particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: 1, rot: Math.random() * 6, c: i % 3 ? '#ffd166' : COLORS[i % COLORS.length] }); }
}

/* ================= rendering ================= */
var canvas, ctx, cw = 0, ch = 0, dpr = 1, still = null;                           // still: the parts of the level that do not move, ready to be painted
function wob(pts, rnd, amp, step, closed) {
  var out = [], n = pts.length, ox = 0, oy = 0, segs = closed ? n : n - 1;
  for (var i = 0; i < segs; i++) {
    var a = pts[i], b = pts[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(len / step));
    for (var k = 0; k < m; k++) {
      var t = k / m; ox += (rnd() - 0.5) * amp * 1.3; oy += (rnd() - 0.5) * amp * 1.3;
      ox = Math.max(-amp, Math.min(amp, ox * 0.9)); oy = Math.max(-amp, Math.min(amp, oy * 0.9));
      out.push([a[0] + (b[0] - a[0]) * t + ox, a[1] + (b[1] - a[1]) * t + oy]);
    }
  }
  if (!closed) out.push([pts[n - 1][0] + ox, pts[n - 1][1] + oy]); else out.push(out[0].slice());
  return out;
}
function prepRender(st) {
  var rnd = mulberry32(st.seed | 0), closed = st.kind === 'poly', base = st.loc;
  st.passes = [wob(base, rnd, 1.3, 9, closed), wob(base, rnd, 1.9, 11, closed)];
  if (closed) {
    var bb = boxOf(base);
    st.hatch = [];
    for (var o = -(bb[3] - bb[1]); o < bb[2] - bb[0]; o += 9 + rnd() * 2) { var x0 = bb[0] + o; st.hatch.push([x0, bb[1], x0 + (bb[3] - bb[1]), bb[3]]); }
  }
}
function pathOf(c, pts, closed) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); if (closed) c.closePath(); }
function inkLine(c, pts, color, w, alpha, closed) { c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = color; c.lineWidth = w; c.globalAlpha = alpha; pathOf(c, pts, closed); c.stroke(); }
function hatchFill(c, hatch, color, alpha) { c.strokeStyle = color; c.globalAlpha = alpha; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath(); hatch.forEach(function (h) { c.moveTo(h[0], h[1]); c.lineTo(h[2], h[3]); }); c.stroke(); }
function drawStroke(c, st) {
  var b = st.body, p = b.getPosition(), a = b.getAngle();
  c.save(); c.translate(p.x * S, p.y * S); c.rotate(a);
  var closed = st.kind === 'poly';
  if (closed) { c.save(); pathOf(c, st.passes[0], true); c.globalAlpha = 0.28; c.fillStyle = st.color; c.fill(); c.clip(); hatchFill(c, st.hatch, st.color, 0.45); c.restore(); }
  var w = closed ? 4.5 : 6.5;
  inkLine(c, st.passes[0], st.color, w, 0.92, closed);
  inkLine(c, st.passes[1], INK, 1.3, 0.55, closed);
  inkLine(c, st.passes[1], '#ffffff', w * 0.25, 0.4, closed);
  c.restore(); c.globalAlpha = 1;
}
function rrect(c, hw, hh, r) { c.beginPath(); c.moveTo(-hw + r, -hh); c.lineTo(hw - r, -hh); c.quadraticCurveTo(hw, -hh, hw, -hh + r); c.lineTo(hw, hh - r); c.quadraticCurveTo(hw, hh, hw - r, hh); c.lineTo(-hw + r, hh); c.quadraticCurveTo(-hw, hh, -hw, hh - r); c.lineTo(-hw, -hh + r); c.quadraticCurveTo(-hw, -hh, -hw + r, -hh); c.closePath(); }
function drawProp(c, pr) {
  var p = pr.body.getPosition(), a = pr.body.getAngle();
  c.save(); c.translate(p.x * S, p.y * S); c.rotate(a);
  var hw = pr.hw, hh = pr.hh;
  if (pr.kind === 'seesaw') {
    c.rotate(-a);                                   // support triangle stays upright
    c.beginPath(); c.moveTo(0, 2); c.lineTo(-17, 40); c.lineTo(17, 40); c.closePath(); c.fillStyle = '#ffd166'; c.globalAlpha = 0.95; c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
    c.rotate(a);
    rrect(c, hw, hh, 3); c.fillStyle = '#ff8f6b'; c.globalAlpha = 0.95; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.arc(0, 0, 5, 0, 6.3); c.fillStyle = '#f7f1e1'; c.fill(); c.lineWidth = 2; c.stroke();
  } else if (pr.kind === 'crate') {
    rrect(c, hw + 0.5, hh + 0.5, 2); c.fillStyle = '#f2c78a'; c.globalAlpha = 0.95; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.moveTo(-hw + 3, -hh + 3); c.lineTo(hw - 3, hh - 3); c.moveTo(hw - 3, -hh + 3); c.lineTo(-hw + 3, hh - 3); c.lineWidth = 1.6; c.globalAlpha = 0.6; c.stroke();
  } else {
    rrect(c, hw, hh, 2.5); c.fillStyle = '#fff4c2'; c.globalAlpha = 0.95; c.fill(); c.lineWidth = 2.4; c.strokeStyle = INK; c.stroke();
    c.fillStyle = INK; c.globalAlpha = 0.7; for (var d = -1; d <= 1; d++) { c.beginPath(); c.arc(0, d * 14, 1.8, 0, 6.3); c.fill(); }
  }
  c.restore(); c.globalAlpha = 1;
}
function sparklePath(c, x, y, r, rot) {
  c.beginPath();
  for (var i = 0; i < 8; i++) {
    var an = rot + i * Math.PI / 4, rad = i % 2 ? r * 0.5 : r, an2 = rot + (i + 0.5) * Math.PI / 4;
    var px = x + Math.cos(an) * rad, py = y + Math.sin(an) * rad;
    if (!i) c.moveTo(px, py); else c.quadraticCurveTo(x + Math.cos(an - Math.PI / 8) * r * 0.28, y + Math.sin(an - Math.PI / 8) * r * 0.28, px, py);
  }
  c.quadraticCurveTo(x + Math.cos(rot - Math.PI / 8) * r * 0.28, y + Math.sin(rot - Math.PI / 8) * r * 0.28, x + Math.cos(rot) * r, y + Math.sin(rot) * r);
  c.closePath();
}
function drawStar(c, s, t, isNext, multi) {
  var x = s.x, y = s.y + Math.sin(t * 2.2 + s.x) * 2.5, rot = Math.sin(t * 1.1 + s.y) * 0.25 - Math.PI / 2;
  c.save();
  var pulse = 0.5 + 0.5 * Math.sin(t * 3 + s.x);
  c.strokeStyle = '#ef476f'; c.lineWidth = 2; c.lineCap = 'round'; c.globalAlpha = 0.35 + 0.35 * pulse;
  for (var i = 0; i < 8; i++) { var an = i * Math.PI / 4 + t * 0.4; c.beginPath(); c.moveTo(x + Math.cos(an) * (STAR_R + 6), y + Math.sin(an) * (STAR_R + 6)); c.lineTo(x + Math.cos(an) * (STAR_R + 10 + 3 * pulse), y + Math.sin(an) * (STAR_R + 10 + 3 * pulse)); c.stroke(); }
  sparklePath(c, x, y, STAR_R + 6, rot); c.fillStyle = '#ffd166'; c.globalAlpha = 0.97; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
  if (multi) {
    var col = COLORS[(s.n - 1) % COLORS.length];
    if (isNext) { c.beginPath(); c.arc(x, y, STAR_R + 12 + 3 * pulse, 0, 6.3); c.strokeStyle = col; c.lineWidth = 3; c.globalAlpha = 0.5 + 0.4 * pulse; c.stroke(); }
    c.globalAlpha = 1; c.beginPath(); c.arc(x, y, 9, 0, 6.3); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 12px "Comic Sans MS","Noto Sans KR",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(s.n), x, y + 0.5);
  } else { c.beginPath(); c.arc(x, y, 3.2, 0, 6.3); c.fillStyle = '#ef476f'; c.fill(); }
  c.restore(); c.globalAlpha = 1;
}
function drawBall(c, t) {
  var p = sim.ball.getPosition(), a = sim.ball.getAngle(), x = p.x * S, y = p.y * S, v = sim.ball.getLinearVelocity();
  c.save(); c.translate(x, y);
  if (boostFx) { boostFx.life -= 0.07; if (boostFx.life <= 0) boostFx = null; else { var k = Math.sin(boostFx.life * Math.PI) * 0.3, an = Math.atan2(boostFx.dy, boostFx.dx); c.rotate(an); c.scale(1 + k, 1 - k * 0.8); c.rotate(-an); } }
  c.beginPath(); c.arc(0, 0, BALL_R, 0, 6.3); c.fillStyle = '#8ecae6'; c.globalAlpha = 0.97; c.fill();
  c.save(); c.clip(); c.rotate(a); c.strokeStyle = '#ffffff'; c.globalAlpha = 0.8; c.lineWidth = 3.5; c.beginPath(); c.arc(-BALL_R * 0.5, -BALL_R * 0.45, BALL_R * 0.9, 0.2, 1.7); c.stroke();
  c.strokeStyle = '#2e86ab'; c.globalAlpha = 0.55; c.lineWidth = 2; c.beginPath(); c.moveTo(-BALL_R, 0); c.quadraticCurveTo(0, -5, BALL_R, 0); c.stroke(); c.restore();
  c.globalAlpha = 1; c.beginPath(); c.arc(0, 0, BALL_R, 0, 6.3); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
  var lx = Math.max(-2.5, Math.min(2.5, v.x * 0.3)), ly = Math.max(-1.5, Math.min(1.5, v.y * 0.2));
  c.fillStyle = INK; c.beginPath(); c.arc(-4.2 + lx, -2.5 + ly, 1.9, 0, 6.3); c.arc(4.2 + lx, -2.5 + ly, 1.9, 0, 6.3); c.fill();
  c.lineWidth = 1.8; c.beginPath(); c.arc(lx * 0.6, 2.5, 4, 0.25, Math.PI - 0.25); c.stroke();
  c.restore(); c.globalAlpha = 1;
}
function ropeLine(c, rec) {                       // one line through all hinges, up to where the rope is cut
  var last = null; c.beginPath();
  rec.links.concat(null).forEach(function (b) {
    if (!b) { if (last) c.lineTo(last[0], last[1]); last = null; return; }
    var e = sim.linkEnds(b); if (last) c.lineTo((last[0] + e[0][0]) / 2, (last[1] + e[0][1]) / 2); else c.moveTo(e[0][0], e[0][1]); last = e[1];
  });
}
function drawRope(c) {
  sim.ropes.forEach(function (rec) {
    var lv = rec.level;
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (var pass = 0; pass < 2; pass++) {
      ropeLine(c, rec);
      if (pass === 0) { c.strokeStyle = lv ? '#8a6a43' : '#a0703c'; c.lineWidth = 4.6; c.globalAlpha = 1; c.stroke(); }
      else { c.setLineDash([8, 4]); c.lineDashOffset = 4; c.strokeStyle = '#ecd9ae'; c.lineWidth = 2; c.stroke(); c.setLineDash([]); c.lineDashOffset = 0; }
    }
    if (!lv) [['attA', 0], ['attB', rec.spec.P.length - 1]].forEach(function (q) {
      var att = rec[q[0]]; if (!att || (att.kind === 'stroke' && sim.strokes.indexOf(att.st) < 0) || (att.kind === 'peg' && sim.pins.indexOf(att.pin) < 0)) return; var pt = sim.attachWorld(att, rec.spec.P[q[1]]);
      c.beginPath(); c.arc(pt[0], pt[1], 4.2, 0, 6.3); c.fillStyle = '#f9f5ea'; c.globalAlpha = 1; c.fill(); c.lineWidth = 2.2; c.strokeStyle = INK; c.stroke();
    });
  });
  if (level.rope) { var r = level.rope;
    c.beginPath(); c.arc(r.ax, r.ay, 7, 0, 6.3); c.fillStyle = '#c9ced8'; c.globalAlpha = 1; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.arc(r.ax - 2, r.ay - 2, 2, 0, 6.3); c.fillStyle = '#fff'; c.fill(); }
}
var portFx = null;
function drawPortals(c, t) {
  level.portals.forEach(function (pr) {
    var col = portCol(pr.ci);
    c.save(); c.setLineDash([3, 7]); c.strokeStyle = col; c.globalAlpha = 0.35; c.lineWidth = 2; c.beginPath(); c.moveTo(pr.a.x, pr.a.y - 36); c.quadraticCurveTo((pr.a.x + pr.b.x) / 2, pr.a.y - 120, pr.b.x, pr.b.y - 36); c.stroke(); c.restore();
    [pr.a, pr.b].forEach(function (e, k) {
      c.save(); c.translate(e.x, e.y); c.lineCap = 'round';
      c.beginPath(); c.ellipse(0, 0, 14, 25, 0, 0, 6.3); c.fillStyle = col; c.globalAlpha = 0.18; c.fill(); c.globalAlpha = 0.95; c.lineWidth = 3.2; c.strokeStyle = col; c.stroke();
      c.beginPath(); for (var q = 0; q < 40; q++) { var th = q * 0.34 + t * 3 * (k ? -1 : 1), rr = 2 + q * 0.5; var px = Math.cos(th) * rr * 0.6, py = Math.sin(th) * rr * 1.1; if (!q) c.moveTo(px, py); else c.lineTo(px, py); }
      c.lineWidth = 2; c.globalAlpha = 0.8; c.stroke();
      c.beginPath(); c.moveTo(e.nx * 16, -30); c.lineTo(e.nx * 26, -30); c.lineTo(e.nx * 22, -34); c.moveTo(e.nx * 26, -30); c.lineTo(e.nx * 22, -26); c.lineWidth = 2; c.globalAlpha = 0.9; c.stroke();
      c.restore();
    });
  });
  if (portFx) {
    portFx.life -= 0.05; if (portFx.life <= 0) portFx = null;
    else [portFx.from, portFx.to].forEach(function (e) { c.beginPath(); c.arc(e.x, e.y, 14 + (1 - portFx.life) * 34, 0, 6.3); c.strokeStyle = '#fff'; c.lineWidth = 5 * portFx.life; c.globalAlpha = portFx.life; c.stroke(); c.strokeStyle = portCol(portFx.ci); c.lineWidth = 2.5; c.stroke(); });
  }
  c.globalAlpha = 1;
}
function drawPin(c, p) {
  var pp = sim.pinPos(p), hinge = p.type === 'hinge';
  c.save(); c.translate(pp[0], pp[1]);
  if (p.type === 'peg') { c.beginPath(); c.arc(0, 0, 5.5, 0, 6.3); c.fillStyle = '#c9ced8'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke(); } c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(-3, -9); c.strokeStyle = INK; c.lineWidth = 2.4; c.stroke();
  c.beginPath(); c.arc(-4.5, -13, 7, 0, 6.3); c.fillStyle = hinge ? '#17a398' : '#ef476f'; c.globalAlpha = 1; c.fill(); c.lineWidth = 2.4; c.strokeStyle = INK; c.stroke();
  c.beginPath(); c.arc(-6.5, -15, 2, 0, 6.3); c.fillStyle = '#fff'; c.fill();
  c.beginPath(); c.arc(0, 0, 2.2, 0, 6.3); c.fillStyle = INK; c.fill();
  c.restore();
}
function drawBoosts(c, t) {
  level.boosts.forEach(function (z) {
    c.save(); c.beginPath(); c.rect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); c.clip();
    c.fillStyle = 'rgba(255,209,102,0.28)'; c.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
    var an = Math.atan2(z.ay, z.ax), cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2;
    c.translate(cx, cy); c.rotate(an); c.strokeStyle = '#e08a00'; c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = 0.85;
    var off = (t * 60) % 32;
    var ca = Math.abs(Math.cos(an)), sa = Math.abs(Math.sin(an)), hw = (z.x1 - z.x0) / 2, hh = (z.y1 - z.y0) / 2, along = Math.ceil((ca * hw + sa * hh) / 32) * 32, rows = Math.floor((sa * hw + ca * hh - 14) / 34);      // the arrows fill the whole zone
    for (var x = -along + off; x < along; x += 32) for (var y = -rows * 34; y <= rows * 34; y += 34) { c.beginPath(); c.moveTo(x - 6, y - 8); c.lineTo(x + 3, y); c.lineTo(x - 6, y + 8); c.stroke(); }
    c.restore();
    c.save(); c.setLineDash([7, 5]); c.strokeStyle = '#e08a00'; c.globalAlpha = 0.7; c.lineWidth = 1.8; c.strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); c.restore();
  });
  c.globalAlpha = 1;
}
function drawSprings(c) {
  (sim.springs || []).forEach(function (o) {
    var s = o.s; c.save(); c.translate(s.cx, s.cy);
    rrect2(c, -s.hw, -s.hh, s.hw * 2, s.hh * 2, 4); c.fillStyle = '#ffd166'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    c.strokeStyle = '#e07a00'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-s.hw + 8, 3); for (var k = 0; k < 6; k++) c.lineTo(-s.hw + 8 + (k + 0.5) * (s.hw * 2 - 16) / 6, k % 2 ? 3 : -3); c.lineTo(s.hw - 8, 3); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.moveTo(-6, -s.hh - 9); c.lineTo(0, -s.hh - 17); c.lineTo(6, -s.hh - 9); c.closePath(); c.fill();
    c.restore();
  });
}
function drawMovers(c) {
  (sim.movers || []).forEach(function (o) {
    var m = o.m, p = o.body.getPosition(), x = p.x * DP.S, y = p.y * DP.S;
    if (!m.deadly) {                                 // the way it glides, with a stop at both ends
      c.save(); c.strokeStyle = '#2d6a4f'; c.globalAlpha = 0.4; c.lineWidth = 2; c.setLineDash([3, 7]); c.beginPath(); c.moveTo(m.cx - m.ax, m.cy - m.ay); c.lineTo(m.cx + m.ax, m.cy + m.ay); c.stroke(); c.setLineDash([]);
      [-1, 1].forEach(function (k) { c.beginPath(); c.arc(m.cx + k * m.ax, m.cy + k * m.ay, 3.5, 0, 6.3); c.stroke(); }); c.restore();
    }
    c.save(); c.translate(x, y);
    if (m.deadly) {
      rrect2(c, -m.hw, -m.hh, m.hw * 2, m.hh * 2, 4); c.fillStyle = '#e63946'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      c.fillStyle = '#9d0208'; for (var sx = -m.hw + 6; sx < m.hw - 2; sx += 12) { c.beginPath(); c.moveTo(sx - 5, -m.hh); c.lineTo(sx, -m.hh - 11); c.lineTo(sx + 5, -m.hh); c.closePath(); c.fill(); c.stroke(); }
    } else {
      rrect2(c, -m.hw, -m.hh, m.hw * 2, m.hh * 2, 4); c.fillStyle = '#b7e4c7'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      c.strokeStyle = '#2d6a4f'; c.lineWidth = 2; c.beginPath(); var dx = m.ax ? 1 : 0, dy = m.ay ? 1 : 0; c.moveTo(-6 * dx, -4 * dy); c.lineTo(6 * dx, 4 * dy); c.moveTo(-6 * dx, -4 * dy); c.stroke();
    }
    c.restore();
  });
}
var GATE_COL = [['#b9a5dd', '#6a4fa3'], ['#9fdcd3', '#0f7c71'], ['#f7c4a0', '#c0561c']];          // door and button that belong together share a colour: light, dark
function drawGates(c) {
  (sim.gates || []).forEach(function (o, i) {
    var g = level.gates[i], col = GATE_COL[i % GATE_COL.length], up = g.hh >= g.hw, w = g.hw * 2, h = g.hh * 2;
    o.slid = o.slid == null ? +o.open : Math.min(+o.open, o.slid + 0.045);          // 0 shut ... 1 gone into the wall
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = col[1];
    c.setLineDash([3, 9]); c.lineWidth = 2.4; c.globalAlpha = 0.6 - 0.4 * o.slid; c.beginPath(); c.moveTo(g.bx, g.by - 9); c.quadraticCurveTo((g.bx + g.cx) / 2, Math.min(g.by, g.cy) - 60, g.cx, g.cy); c.stroke(); c.setLineDash([]);
    c.globalAlpha = 1; c.save(); c.beginPath(); c.rect(g.cx - g.hw - 3, g.cy - g.hh - 3, w + 6, h + 6); c.clip(); c.translate(g.cx - (up ? 0 : w * o.slid), g.cy - (up ? h * o.slid : 0));
    rrect2(c, -g.hw, -g.hh, w, h, 3); c.fillStyle = col[0]; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    c.beginPath(); for (var k = 24; k < (up ? h : w) - 8; k += 24) { if (up) { c.moveTo(-g.hw + 3, k - g.hh); c.lineTo(g.hw - 3, k - g.hh); } else { c.moveTo(k - g.hw, -g.hh + 3); c.lineTo(k - g.hw, g.hh - 3); } } c.strokeStyle = col[1]; c.lineWidth = 2; c.stroke(); c.restore();
    var kh = o.open ? 4 : 13;                        // the button: a cap that goes flat
    c.beginPath(); c.moveTo(g.bx - g.bw + 6, g.by - 2); c.bezierCurveTo(g.bx - g.bw + 8, g.by - 2 - kh, g.bx + g.bw - 8, g.by - 2 - kh, g.bx + g.bw - 6, g.by - 2); c.closePath(); c.fillStyle = col[0]; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.moveTo(g.bx - g.bw, g.by - 1); c.lineTo(g.bx + g.bw, g.by - 1); c.lineWidth = 4.5; c.stroke();
    c.restore();
  });
}
function rrect2(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function drawRotors(c) {
  sim.rotors.forEach(function (ro) {
    var r = ro.r, a = ro.body.getAngle();
    c.save(); c.translate(r.cx, r.cy);
    c.beginPath(); c.arc(0, 0, r.r + 12, -2.2, 0.6); c.strokeStyle = '#e63946'; c.lineWidth = 2.4; c.globalAlpha = 0.8; c.stroke();     // spin direction arrow
    var dir = r.omega > 0 ? 1 : -1, ea = dir > 0 ? 0.6 : -2.2, tx = Math.cos(ea) * (r.r + 12), ty = Math.sin(ea) * (r.r + 12), tg = ea + dir * Math.PI / 2;
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx + Math.cos(tg - 2.6 * dir) * 9, ty + Math.sin(tg - 2.6 * dir) * 9); c.moveTo(tx, ty); c.lineTo(tx + Math.cos(tg + 2.6 * dir) * 9, ty + Math.sin(tg + 2.6 * dir) * 9); c.stroke();
    c.rotate(a); c.globalAlpha = 1; rrect(c, r.r, 5, 4); c.fillStyle = r.deadly ? '#e63946' : '#ffb4a2'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.arc(0, 0, 7, 0, 6.3); c.fillStyle = '#f9f5ea'; c.fill(); c.stroke();
    c.restore();
  });
}
function drawJets(c, t) {
  level.jets.forEach(function (j) {
    c.save(); c.beginPath(); c.rect(j.x0, j.y0, j.x1 - j.x0, j.y1 - j.y0); c.clip();
    c.fillStyle = 'rgba(142,202,230,0.16)'; c.fillRect(j.x0, j.y0, j.x1 - j.x0, j.y1 - j.y0);
    c.strokeStyle = '#2e86ab'; c.lineWidth = 2; c.lineCap = 'round'; c.globalAlpha = 0.5;
    for (var x = j.x0 + 16; x < j.x1 - 8; x += 26) {
      var off = ((t * 90 + x * 3) % 60);
      for (var y = j.y1 + 60 - off; y > j.y0 - 30; y -= 60) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 7, y - 10, x, y - 20); c.quadraticCurveTo(x - 7, y - 30, x, y - 40); c.stroke(); c.beginPath(); c.moveTo(x - 4, y - 36); c.lineTo(x, y - 41); c.lineTo(x + 4, y - 36); c.stroke(); }
    }
    c.restore();
    c.save(); c.setLineDash([7, 6]); c.strokeStyle = '#2e86ab'; c.globalAlpha = 0.5; c.lineWidth = 1.6; c.strokeRect(j.x0, j.y0, j.x1 - j.x0, j.y1 - j.y0); c.restore();
  });
  c.globalAlpha = 1;
}
/* The still background: ground, blocks, spikes. The wobbly lines are made once per level; paintStill draws a part of it (w x h device pixels, the world's origin at ox, oy): the whole picture, or one tile of a big map. */
function makeStill() {
  var seed = DP.hash2(seed0, levelNo), rnd0 = mulberry32(seed), used = 0, rnd = function () { used++; return rnd0(); }, ops = [], w = level.w || W, h = level.h || H, FILL = '#bfe3cc', HATCH = '#5fa57b';
  function add(x0, y0, x1, y1, f) { ops.push({ x0: x0 - 12, y0: y0 - 12, x1: x1 + 12, y1: y1 + 12, draw: f }); }
  function goesOn(cn, p) {                          // another ground (ice) of the same rock begins or ends here: no side between them
    return level.chains.some(function (o) { return o !== cn && o.bottom === cn.bottom && [o.pts[0], o.pts[o.pts.length - 1]].some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) <= 1; }); });
  }
  level.chains.forEach(function (cn) {
    var chn = cn.pts; if (chn.length < 2) return;
    var top = Math.min.apply(null, chn.map(function (q) { return q[1]; })), minx = chn[0][0], maxx = chn[chn.length - 1][0], open = cn.bottom == null, low = open ? h + 400 : cn.bottom;      // open: the ground goes down for ever
    var poly = chn.concat([[maxx, low], [minx, low]]), surf = wob(chn, rnd, 1.2, 9, false), surf2 = wob(chn, rnd, 1.8, 10, false), under = null, under2;
    if (!open) { under = [chn[0], [minx, low], [maxx, low], chn[chn.length - 1]]; if (minx <= 2 || goesOn(cn, chn[0])) under.shift(); if (maxx >= w - 2 || goesOn(cn, chn[chn.length - 1])) under.pop(); under2 = wob(under, rnd, 1.8, 10, false); under = wob(under, rnd, 1.2, 9, false); }
    add(minx, top, maxx, low, function (c) {
      c.save(); pathOf(c, poly, true); c.globalAlpha = 0.5; c.fillStyle = cn.mat === 'ice' ? '#d4eefb' : FILL; c.fill(); c.clip();
      c.strokeStyle = HATCH; c.globalAlpha = 0.45; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath();
      var tall = low - top;
      for (var o = minx - tall; o < maxx; o += 12) { c.moveTo(o, low - tall); c.lineTo(o + tall, low); }
      c.stroke(); c.restore();
      if (under) { inkLine(c, under, INK, 5, 0.95, false); inkLine(c, under2, INK, 1.5, 0.5, false); }
      inkLine(c, surf, INK, 5, 0.95, false); inkLine(c, surf2, INK, 1.5, 0.5, false);
      if (cn.mat === 'ice') { inkLine(c, surf, '#aee3f7', 2.4, 0.9, false); c.setLineDash([2, 12]); inkLine(c, surf, '#fff', 2, 1, false); c.setLineDash([]); }
    });
  });
  level.boxes.forEach(function (b) {
    var ca = Math.cos(b.a), sa = Math.sin(b.a), R = b.hw + b.hh + 4;
    var cor = [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].map(function (q) { return [b.cx + q[0] * ca - q[1] * sa, b.cy + q[0] * sa + q[1] * ca]; });
    var fill = b.kind === 'slab' ? '#cdd7e3' : b.kind === 'ceil' ? '#d7cdea' : b.kind === 'bounce' ? '#ffc2d1' : '#f4cfae';
    var hat = b.kind === 'slab' ? '#7d8fa8' : b.kind === 'ceil' ? '#8e7cc3' : b.kind === 'bounce' ? '#ef476f' : '#d49a6a';
    var wl = wob(cor, rnd, 1.1, 9, true), wl2 = wob(cor, rnd, 1.7, 10, true);
    add(b.cx - R, b.cy - R, b.cx + R, b.cy + R + 20, function (c) {
      c.save(); pathOf(c, cor, true); c.globalAlpha = 0.7; c.fillStyle = fill; c.fill(); c.clip();
      c.strokeStyle = hat; c.globalAlpha = 0.6; c.lineWidth = 1.8; c.beginPath();
      for (var o2 = -R * 2; o2 < R * 2; o2 += 9) { c.moveTo(b.cx + o2, b.cy - R); c.lineTo(b.cx + o2 + R * 2, b.cy + R); }
      c.stroke(); c.restore();
      inkLine(c, wl, INK, 4.5, 0.95, true); inkLine(c, wl2, INK, 1.4, 0.5, true);
      if (b.kind === 'bounce') {                                // springs under the trampoline floor
        c.strokeStyle = INK; c.lineWidth = 2; c.globalAlpha = 0.8; c.beginPath();
        for (var sx = b.cx - b.hw + 20; sx < b.cx + b.hw - 10; sx += 40) { c.moveTo(sx, b.cy + b.hh); for (var z = 0; z < 5; z++) c.lineTo(sx + (z % 2 ? -7 : 7), b.cy + b.hh + 4 + z * 4); }
        c.stroke();
      }
    });
  });
  level.spikes.forEach(function (sk) {
    var n = Math.max(3, Math.round((sk.x1 - sk.x0) / 14)), w1 = (sk.x1 - sk.x0) / n, tips = [];
    for (var q = 0; q < n; q++) tips.push([sk.x0 + q * w1 + w1 / 2 + (rnd() - 0.5) * 3, sk.top - (rnd() * 3)]);
    add(sk.x0, sk.top, sk.x1, sk.y, function (c) {
      c.beginPath(); c.moveTo(sk.x0, sk.y + 2);
      for (var q = 0; q < n; q++) { c.lineTo(tips[q][0], tips[q][1]); c.lineTo(sk.x0 + (q + 1) * w1, sk.y + 2); }
      c.closePath(); c.fillStyle = '#e63946'; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1; c.lineWidth = 2.6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
      c.beginPath(); for (var q2 = 0; q2 < n; q2++) { c.moveTo(sk.x0 + q2 * w1 + w1 / 2 - 2, sk.top + 8); c.lineTo(sk.x0 + q2 * w1 + w1 / 2 + 3, sk.y - 3); } c.strokeStyle = '#7a0f1a'; c.lineWidth = 1.2; c.stroke();
    });
  });
  return { ops: ops, w: w, h: h, speckles: function (tile) {     // the random numbers for the grain of the paper: go on after those of the lines; every tile has its own
    if (tile) return mulberry32(DP.hash2(seed, tile[0] * 64 + tile[1]));
    var r = mulberry32(seed); for (var i = 0; i < used; i++) r(); return r;
  } };
}
function paintStill(c, ox, oy, w, h, tile) {
  var k = view.s * dpr, gx0 = -ox / k, gx1 = (w - ox) / k, gy0 = -oy / k, gy1 = (h - oy) / k, i;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.setLineDash([]); c.lineCap = 'butt'; c.lineJoin = 'miter';      // as on a new canvas: they are used again
  c.fillStyle = '#f9f5ea'; c.fillRect(0, 0, w, h);
  c.setTransform(k, 0, 0, k, ox, oy);
  c.strokeStyle = 'rgba(46,134,171,0.15)'; c.lineWidth = 1 / view.s; c.beginPath();
  for (var gx = Math.floor(gx0 / 30) * 30; gx < gx1; gx += 30) { c.moveTo(gx, gy0); c.lineTo(gx, gy1); }
  for (var gy = Math.floor(gy0 / 30) * 30; gy < gy1; gy += 30) { c.moveTo(gx0, gy); c.lineTo(gx1, gy); }
  c.stroke();
  c.strokeStyle = 'rgba(239,71,111,0.25)'; c.lineWidth = 1.5; c.setLineDash([8, 6]); c.strokeRect(0, 0, still.w, still.h); c.setLineDash([]);
  if (level.chains.length) c.lineCap = c.lineJoin = 'round';
  still.ops.forEach(function (q) { if (q.x0 < gx1 && q.x1 > gx0 && q.y0 < gy1 && q.y1 > gy0) q.draw(c); });
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#f9f5ea';
  var n = Math.round(w * h / 320), rnd = still.speckles(tile);
  c.globalAlpha = 0.5;
  for (i = 0; i < n; i++) c.fillRect(Math.floor(rnd() * w), Math.floor(rnd() * h), 1 + (rnd() < 0.25 ? 1 : 0), 1);
  c.globalAlpha = 1;
}
var TCOL = ['#ef476f', '#f3a712', '#17a398', '#2e86ab', '#7768ae', '#6aa84f', '#e4572e', '#ef476f', '#f3a712', '#17a398'];
var titleOf = null, titleX = 0, titleY = 0;
function titlePlace() {                          // middle of the title: the middle of the page (of what one sees first), or the nearest place at its top where nothing of the level is in its way, or else further down; null: no room, no title
  var L = level, R = [], w = TX.title.length * 22 + 12, seen = view.rect(), left = L.w > W ? Math.max(0, seen[0]) : 0, width = L.w > W ? Math.min(L.w, seen[2]) - left : W; titleY = L.h > H ? Math.max(0, seen[1]) : 0;
  var top = titleY, end = (L.h > H ? Math.min(L.h, seen[3]) : H) - 10, map = view.mapRect(), y0, y1, i, x;
  function box(cx, cy, hw, hh) { R.push([cx - hw, cy - hh, cx + hw, cy + hh]); }
  function spot(p, r) { box(p.x, p.y, r, r); }
  L.boxes.concat(L.dyn, L.seesaws, L.springs, L.gates).forEach(function (b) { var s = Math.abs(Math.sin(b.a || 0)), q = Math.abs(Math.cos(b.a || 0)); box(b.cx, b.cy, b.hw * q + b.hh * s, b.hw * s + b.hh * q); });
  L.rotors.forEach(function (r) { box(r.cx, r.cy, r.r + 20, r.r + 20); });
  L.movers.forEach(function (m) { box(m.cx, m.cy, m.hw + Math.abs(m.ax), m.hh + Math.abs(m.ay)); });
  L.jets.concat(L.boosts).forEach(function (j) { R.push([j.x0, j.y0, j.x1, j.y1]); });
  L.spikes.forEach(function (k) { R.push([k.x0, k.top, k.x1, k.y]); });
  L.portals.forEach(function (p) { spot(p.a, 34); spot(p.b, 34); }); L.stars.forEach(function (q) { spot(q, 30); }); spot(L.start, 24);
  if (L.rope) R.push([Math.min(L.rope.ax, L.start.x) - 14, Math.min(L.rope.ay, L.start.y) - 14, Math.max(L.rope.ax, L.start.x) + 14, Math.max(L.rope.ay, L.start.y)]);
  function free(x) {
    if (x - w < left + 10 || x + w > left + width - 10) return false;
    for (var g = x - w; g <= x + w; g += 10) { if ((L.h > H ? L.gy(g, y0) : L.gy(g)) < y1) return false; }
    return !R.some(function (r) { return r[0] < x + w && r[2] > x - w && r[1] < y1 && r[3] > y0; });
  }
  function clear(x) {                              // further down also: not in the rock of an upper floor, not behind the overview map
    for (var g = x - w; g <= x + w; g += 10) if (L.floors.some(function (f) { return g >= f.x0 && g <= f.x1 && f.gy(g) < y1 && f.bottom > y0; })) return false;
    if (!map) return true;
    var a = view.toWorld(map.left, map.top), b = view.toWorld(map.left + map.width, map.top + map.height); return a[0] > x + w || b[0] < x - w || a[1] > y1 || b[1] < y0;
  }
  for (; titleY === top || titleY + 130 < end; titleY += 20) {
    y0 = titleY + 36; y1 = titleY + 130;
    for (i = 0; i < 60; i++) { x = left + width / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 20; if (free(x) && (titleY === top || clear(x))) return x; }
  }
  return null;
}
function drawTitle(c) {
  if (titleOf !== level) { titleOf = level; titleX = titlePlace(); }
  if (titleX == null) return;
  var s = TX.title, x = titleX - s.length * 22, y = titleY + 100;
  c.save(); c.font = 'bold 64px "Comic Sans MS","Segoe Print","Noto Sans KR","Malgun Gothic",cursive'; c.textAlign = 'center'; c.lineJoin = 'round';
  var rnd = mulberry32(3);
  for (var i = 0; i < s.length; i++) {
    var ch2 = s.charAt(i); if (ch2 === ' ') continue;
    c.save(); c.translate(x + i * 44 + 22, y + Math.sin(i * 1.7) * 6); c.rotate((rnd() - 0.5) * 0.28);
    c.lineWidth = 11; c.strokeStyle = '#f9f5ea'; c.globalAlpha = 0.95; c.strokeText(ch2, 0, 0);
    c.lineWidth = 4; c.strokeStyle = INK; c.globalAlpha = 0.9; c.strokeText(ch2, 0, 0);
    c.fillStyle = TCOL[i % TCOL.length]; c.globalAlpha = 0.95; c.fillText(ch2, 0, 0); c.restore();
  }
  c.restore();
}
function drawGuide(c) {                          // a map that is bigger than the picture: overview map, and an arrow at the edge towards the next star
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  view.drawMap(c, level.order.map(function (k, r) { var s = sim.stars[k]; return { x: s.x, y: s.y, n: r + 1, got: s.got }; }), sim.next + 1, [sim.bx, sim.by]);
  var nx = sim.stars[level.order[sim.next]], e = nx && view.edge([nx.x, nx.y], 30); if (!e) return;
  var col = sim.stars.length > 1 ? COLORS[sim.next % COLORS.length] : '#f3a712', p = 2 + 2 * Math.sin(vt * 4);
  c.save(); c.translate(e.x, e.y); c.rotate(e.a); c.lineWidth = 2.4; c.lineJoin = 'round'; c.strokeStyle = INK; c.fillStyle = col;
  c.beginPath(); c.moveTo(24 + p, 0); c.lineTo(10 + p, -10); c.lineTo(10 + p, 10); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.arc(0, 0, 13, 0, 6.3); c.fillStyle = '#fffaf0'; c.fill(); c.strokeStyle = col; c.lineWidth = 3; c.stroke(); c.rotate(-e.a);
  if (sim.stars.length > 1) { c.fillStyle = col; c.font = 'bold 14px "Comic Sans MS","Noto Sans KR",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(sim.next + 1), 0, 0.5); }
  else { sparklePath(c, 0, 0, 9, -Math.PI / 2); c.fillStyle = '#ffd166'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke(); }
  c.restore();
}
function moveView(dt) {
  var nx = sim.stars[level.order[sim.next]]; view.update(dt, { ball: [sim.bx, sim.by], star: nx ? [nx.x, nx.y] : null, left: sim.stars.filter(function (s) { return !s.got; }), pen: auto.pen && auto.pen.box, run: running });
}
var vt = 0;
function render(ts) {
  if (!cw || !sim) return;
  vt = ts / 1000;
  if (!still) still = makeStill();
  ctx.setTransform(1, 0, 0, 1, 0, 0); view.background(ctx, paintStill);
  var sc = view.s; ctx.setTransform(sc * dpr, 0, 0, sc * dpr, view.ox * dpr, view.oy * dpr);
  if (!running && !won && !sim.strokes.length && !auto.on && !auto.hint) drawTitle(ctx);
  drawJets(ctx, vt); drawBoosts(ctx, vt); drawPortals(ctx, vt); drawGates(ctx);
  sim.props.forEach(function (p) { drawProp(ctx, p); });
  sim.strokes.forEach(function (st) { drawStroke(ctx, st); });
  drawSprings(ctx); drawMovers(ctx); drawRotors(ctx); drawRope(ctx);
  sim.pins.forEach(function (p) { drawPin(ctx, p); });
  sim.stars.forEach(function (s, k) { if (!s.got) drawStar(ctx, s, vt, level.order[sim.next] === k, sim.stars.length > 1); });
  if (!sim.killed) drawBall(ctx, vt);
  if (preview && preview.length > 1) {
    var cutting = !!preview.__erase;
    var closeHint = !cutting && preview.length > 6 && Math.hypot(preview[0][0] - preview[preview.length - 1][0], preview[0][1] - preview[preview.length - 1][1]) < Math.max(26, 0.18 * DP.pathLen(preview));
    if (mode === 'rope' && drawing && drawing.rope) { ctx.setLineDash([6, 5]); inkLine(ctx, preview, '#a0703c', 4, 0.9, false); ctx.setLineDash([]); }
    else if (cutting) { ctx.setLineDash([6, 6]); inkLine(ctx, preview, '#ef476f', 3, 0.9, false); ctx.setLineDash([]); }
    else inkLine(ctx, preview, COLORS[colorIdx % COLORS.length], 5.5, 0.85, false);
    if (closeHint) { ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(preview[preview.length - 1][0], preview[preview.length - 1][1]); ctx.lineTo(preview[0][0], preview[0][1]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
    ctx.globalAlpha = 1;
  }
  if (auto.pen && auto.pen.pts && auto.pen.erase) { ctx.setLineDash([6, 6]); inkLine(ctx, auto.pen.pts, '#ef476f', 3, 0.9, false); ctx.setLineDash([]); ctx.globalAlpha = 1; }      // its eraser, as with the player
  else if (auto.pen && auto.pen.pts) {            // the auto-solver's pen
    var pp = auto.pen.pts, cu = pp[pp.length - 1]; inkLine(ctx, pp, auto.color || COLORS[colorIdx % COLORS.length], 5.5, 0.85, false); ctx.globalAlpha = 1; ctx.save(); ctx.translate(cu[0], cu[1]); ctx.rotate(0.6); ctx.fillStyle = '#ef476f'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-5, -10); ctx.lineTo(-5, -34); ctx.lineTo(5, -34); ctx.lineTo(5, -10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  if (swipeFx) {
    swipeFx.life -= 0.04; if (swipeFx.life <= 0) swipeFx = null;
    else { ctx.globalAlpha = swipeFx.life; ctx.beginPath(); ctx.moveTo(swipeFx.p[0], swipeFx.p[1]); ctx.lineTo(swipeFx.q[0], swipeFx.q[1]); ctx.strokeStyle = '#ef476f'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke(); ctx.globalAlpha = 1; }
  }
  for (var i = particles.length - 1; i >= 0; i--) {
    var p = particles[i]; p.x += p.vx / 60; p.y += p.vy / 60; p.vy += 6; p.life -= 0.014; p.rot += 0.1;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, p.life * 1.5); sparklePath(ctx, p.x, p.y, 6 + 6 * p.life, p.rot); ctx.fillStyle = p.c; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (view.big && !won) drawGuide(ctx);
  var offx = view.page.ox, offy = view.page.oy; sc = view.page.s; ctx.setTransform(sc * dpr, 0, 0, sc * dpr, offx * dpr, offy * dpr);      // messages belong to the screen, not to the map
  if (resetFlash > 0) { resetFlash -= 0.02; ctx.save(); ctx.globalAlpha = Math.min(0.28, resetFlash * 0.3); ctx.fillStyle = '#ffd166'; ctx.fillRect(-offx / sc, -offy / sc, cw / sc, ch / sc); ctx.globalAlpha = Math.min(1, resetFlash * 1.5); ctx.translate(W / 2, 120); ctx.font = 'bold 40px "Comic Sans MS","Noto Sans KR",sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 8; ctx.strokeStyle = '#f9f5ea'; ctx.lineJoin = 'round'; ctx.strokeText(flashText, 0, 0); ctx.fillStyle = '#e63946'; ctx.fillText(flashText, 0, 0); ctx.restore(); }
  if (failing) {
    ctx.save(); ctx.globalAlpha = 0.18 + 0.12 * Math.sin(vt * 25); ctx.fillStyle = '#e63946'; ctx.fillRect(-offx / sc, -offy / sc, cw / sc, ch / sc); ctx.globalAlpha = 1;
    ctx.translate(W / 2, 170); ctx.rotate(0.03); ctx.font = 'bold 64px "Comic Sans MS","Segoe Print","Noto Sans KR",cursive'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.lineWidth = 12; ctx.strokeStyle = '#f9f5ea'; ctx.strokeText(TX.wrong, 0, 0); ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.strokeText(TX.wrong, 0, 0); ctx.fillStyle = '#e63946'; ctx.fillText(TX.wrong, 0, 0); ctx.restore();
  }
  if (won) {
    ctx.save(); ctx.translate(W / 2, 170); ctx.rotate(-0.04); ctx.font = 'bold 76px "Comic Sans MS","Segoe Print","Noto Sans KR",cursive'; ctx.textAlign = 'center';
    ctx.lineWidth = 12; ctx.strokeStyle = '#f9f5ea'; ctx.lineJoin = 'round'; ctx.strokeText(TX.win, 0, 0); ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.strokeText(TX.win, 0, 0); ctx.fillStyle = '#ef476f'; ctx.fillText(TX.win, 0, 0); ctx.restore();
  }
}
var lastTs = 0, acc = 0;
function advance() { autoTick(); stepOnce(); }
function frame(ts) {
  requestAnimationFrame(frame);
  var dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000)); lastTs = ts;
  if (!manual) {
    acc += dt; var n = 0;
    while (acc >= 1 / 60 && n < 4) { advance(); acc -= 1 / 60; n++; }
    if (n === 4) acc = 0;
    thought = 0; think();
  }
  moveView(dt); render(ts);
}
function resize() {
  var wrap = $('stage'), d = Math.min(2, window.devicePixelRatio || 1), w = Math.max(50, wrap.clientWidth), h = Math.max(50, wrap.clientHeight);      // without its border: exactly what the canvas covers
  if (w === cw && h === ch && d === dpr) return;
  cw = w; ch = h; dpr = d;
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  view.resize(cw, ch, dpr); view.dirty(); titleOf = null;
  if (sim) render(performance.now());                      // at once: the new size has emptied the canvas
}

/* ================= HUD / input ================= */
function $(id) { return document.getElementById(id); }
function setStatus(t) { var s = $('status'); if (s) s.textContent = t; }
function updateHud() {
  var got = sim.stars.filter(function (s) { return s.got; }).length;
  $('chLevel').textContent = TX.level + ' ' + levelNo + (prog.cleared[levelNo] ? ' \u2713' : '') + ' \u25BE'; $('btnPrev').disabled = levelNo <= 1; $('btnNext').disabled = levelNo >= prog.furthest;
  $('chSeed').textContent = TX.seed + ' ' + seed0;
  if (sim.stars.length === 1) $('chStars').textContent = '★ ' + got + '/1';
  else $('chStars').innerHTML = level.order.map(function (k, r) { var cls = r < sim.next ? 'ns done' : r === sim.next ? 'ns next' : 'ns'; return '<i class="' + cls + '" style="--c:' + COLORS[r % COLORS.length] + '">' + (r + 1) + '</i>'; }).join('');
  $('chBest').textContent = TX.best + ' ' + best;
  $('btnStart').style.display = running || won ? 'none' : '';
  $('btnDraw').classList.toggle('on', mode === 'draw'); $('btnErase').classList.toggle('on', mode === 'erase'); $('btnPin').classList.toggle('on', mode === 'pin'); $('btnRope').classList.toggle('on', mode === 'rope');
}
function setMode(m) { mode = m; updateHud(); setStatus(m === 'rope' ? TX.hintRopeTool : m === 'pin' ? TX.hintPin : m === 'erase' ? TX.hintErase : (running ? TX.hintRun : TX.hint0)); }
function toggleEraser() { setMode('erase'); return true; }          // kept as API names: they now SELECT the tool
function setDraw() { setMode('draw'); return true; }
function toggleRope() { setMode('rope'); return true; }
function togglePin() { setMode('pin'); return true; }
function onCanvas(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function toWorld(e) { var q = onCanvas(e); return view.toWorld(q[0], q[1]); }
var drawing = null, touches = {}, looking = null;      // looking: the pointer that holds the overview map or the paper
function initInput() {
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault(); window.focus(); touches[e.pointerId] = 1; view.pointer(onCanvas(e));      // preventDefault also stops the click from focusing the frame, so the keys would not arrive
    if (looking == null && !drawing && (e.button === 0 || e.button === 1)) { var g = onCanvas(e); if (view.grab(g[0], g[1], e.button === 1)) { looking = e.pointerId; delete touches[e.pointerId]; try { canvas.setPointerCapture(e.pointerId); } catch (err) {} canvas.style.cursor = e.button === 1 ? 'grabbing' : 'pointer'; return; } }
    var w = toWorld(e);
    if (e.button !== 2 && Object.keys(touches).length === 1 && (running || auto.shows) && !won && ballHit(w[0], w[1])) { startSim(); boostBall(); drawing = null; preview = null; return; }
    if (mode === 'pin' && e.button !== 2 && Object.keys(touches).length === 1) { pinAt(w[0], w[1]); return; }
    if (mode === 'rope' && e.button !== 2 && Object.keys(touches).length === 1) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} drawing = { rope: true, attA: attachAt(w[0], w[1]), id: e.pointerId, pts: [w] }; preview = drawing.pts; return; }
    if (e.button === 2 || Object.keys(touches).length > 1 || mode === 'erase') {      // erase mode / right button / two fingers: tap = erase stroke, pin or cut rope; drag = swipe-erase + swipe-cut
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      drawing = { erase: true, last: w, id: e.pointerId, pts: [w] }; drawing.pts.__erase = true; preview = drawing.pts; eraseAt(w[0], w[1]); return;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    drawing = { pts: [w], id: e.pointerId }; preview = drawing.pts;
  });
  canvas.addEventListener('pointermove', function (e) {
    view.pointer(drawing || e.pointerType !== 'touch' ? onCanvas(e) : null);
    if (looking === e.pointerId) { var g = onCanvas(e); view.drag(g[0], g[1]); return; }
    if (!drawing) { if (view.big) { var o = onCanvas(e); canvas.style.cursor = view.onMap(o[0], o[1]) ? 'pointer' : ''; } return; }
    var w = toWorld(e);
    if (drawing.erase) { if (e.pointerId !== drawing.id) return; eraseSweep(drawing.last, w); drawing.last = w; drawing.pts.push(w); if (drawing.pts.length > 30) drawing.pts.shift(); return; }
    if (drawing.rope) { if (e.pointerId === drawing.id) { var lr = drawing.pts[drawing.pts.length - 1]; if (Math.hypot(w[0] - lr[0], w[1] - lr[1]) >= 3 && drawing.pts.length < 900) drawing.pts.push(w); } return; }
    if (e.pointerId !== drawing.id) return;
    var l = drawing.pts[drawing.pts.length - 1];
    if (Math.hypot(w[0] - l[0], w[1] - l[1]) >= 3 && drawing.pts.length < 900) { drawing.pts.push(w); }
  });
  canvas.addEventListener('pointerleave', function () { if (!drawing) view.pointer(null); });
  function up(e) {
    delete touches[e.pointerId]; if (e.pointerType === 'touch') view.pointer(null); if (looking === e.pointerId) { letGo(); return; }
    if (!drawing) return;
    if (drawing.erase) { drawing = null; preview = null; return; }
    if (e.pointerId !== drawing.id) return;
    var d = drawing; drawing = null; preview = null;
    if (d.rope) { var B = toWorld(e), attB = attachAt(B[0], B[1]); if (d.attA && d.attA.snap) d.pts[0] = d.attA.snap.slice(); d.pts.push(attB && attB.snap ? attB.snap.slice() : B); var r = sim.addRopePath(d.pts, d.attA, attB); if (!r && DP.pathLen(d.pts) >= 14) setStatus(TX.ropeFull); if (r) { remember({ t: 'rope', rope: r }); userChanged(); } return; }
    addStroke(d.pts);
  }
  canvas.addEventListener('pointerup', up);
  function letGo() { looking = null; view.drop(); canvas.style.cursor = ''; }
  canvas.addEventListener('pointercancel', function (e) { view.pointer(null); delete touches[e.pointerId]; if (looking === e.pointerId) letGo(); if (drawing && e.pointerId === drawing.id) { drawing = null; preview = null; } });
  canvas.addEventListener('wheel', function (e) { if (view.wheel(e)) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('mousedown', function (e) { if (e.button === 1 && view.big) e.preventDefault(); });      // no scroll symbol of the browser
  document.addEventListener('keyup', function (e) { view.key(e.key, false); }); window.addEventListener('blur', view.release);
  var embedded = false;
  try { embedded = window.parent !== window && !!window.parent.runMenu; } catch (e) {}
  document.addEventListener('keydown', function (e) {
    var k = e.key;
    if (/^F[234]$/.test(k)) { if (embedded) return; e.preventDefault(); if (k === 'F2') newGame(); else if (k === 'F3') toggleAuto(); else giveHint(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); undoStroke(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (view.key(k, true)) { e.preventDefault(); return; }
    if (k === 'PageUp' || k === '[') { e.preventDefault(); stepLevel(-1); return; } if (k === 'PageDown' || k === ']') { e.preventDefault(); stepLevel(1); return; } if (k === 'Escape') { closePicker(); return; }
    if (k === 'r' || k === 'R') { restartLevel(); } else if (k === ' ') { e.preventDefault(); startSim(); } else if (k === 'd' || k === 'D') { setDraw(); } else if (k === 'e' || k === 'E') { toggleEraser(); } else if (k === 'p' || k === 'P') { togglePin(); } else if (k === 't' || k === 'T') { toggleRope(); }
  });
  $('btnStart').onclick = startSim;
  $('btnPrev').onclick = function () { stepLevel(-1); }; $('btnNext').onclick = function () { stepLevel(1); };
  $('chLevel').onclick = function (e) { e.stopPropagation(); togglePicker(); };
  document.addEventListener('pointerdown', function (e) { if (pickerOpen() && !$('picker').contains(e.target)) closePicker(); });
  $('btnDraw').onclick = function () { setDraw(); };
  $('btnErase').onclick = function () { toggleEraser(); };
  $('btnPin').onclick = function () { togglePin(); };
  $('btnRope').onclick = function () { toggleRope(); };
  $('btnUndo').onclick = function () { undoStroke(); };
  $('btnRestart').onclick = function () { restartLevel(); };
  $('chSeed').onclick = function () {
    var u = location.href; try { if (window.parent !== window) { var pu = new URL(window.parent.location.href); pu.searchParams.set('seed', seed0); pu.searchParams.set('level', levelNo); u = pu.toString(); } } catch (e0) {} try { navigator.clipboard.writeText(u).then(function () { setStatus(TX.copied); }, function () { setStatus(TX.nolink + u); }); } catch (e) { setStatus(TX.nolink + u); }
  };
  window.addEventListener('message', function (e) { var m = e.data; if (m && m.ngCmd && typeof window[m.ngCmd] === 'function') { var r = window[m.ngCmd](m.v); if (m.ngCmd === 'toggleAuto') markAuto(!!r); } });
}

function init() {
  document.documentElement.lang = KO ? 'ko' : 'en';
  document.title = TX.title;
  $('btnStart').textContent = '▶ ' + TX.start; $('btnDraw').textContent = '✎ ' + TX.draw; $('btnErase').textContent = '✐ ' + TX.erase; $('btnPin').textContent = '◉ ' + TX.pin; $('btnRope').textContent = '〰 ' + TX.rope; $('btnUndo').textContent = '↶ ' + TX.undo; $('btnRestart').textContent = '⟲ ' + TX.restart;
  canvas = $('cv'); ctx = canvas.getContext('2d');
  var q = new URLSearchParams(location.search), sd = parseInt(q.get('seed'), 10), lv = parseInt(q.get('level'), 10);
  var st0 = readProg(), startSeed, startLevel;
  if (isFinite(sd)) {                                              // explicit link
    startSeed = sd >>> 0; startLevel = isFinite(lv) && lv >= 1 ? lv : 1;
    if (st0 && st0.seed === startSeed) { prog = st0; persist = true; if (!(isFinite(lv) && lv >= 1)) startLevel = st0.last; }
    else if (!st0) { prog = freshProg(startSeed); persist = true; }
    else { prog = freshProg(startSeed); persist = false; }        // someone else's seed: keep the saved progress untouched
  } else if (st0) { prog = st0; persist = true; startSeed = st0.seed; startLevel = st0.last; }          // reopening the game: resume
  else { startSeed = 1 + Math.floor(Math.random() * 99999); startLevel = 1; prog = freshProg(startSeed); persist = true; }
  resize(); loadLevel(startSeed, startLevel);
  resize(); window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('stage'));
  initInput();
  requestAnimationFrame(frame);
}

/* ---- API for the shell + tests ---- */
function viewNow() {                              // what is visible; pages coordinates are those of this frame
  function at(f) { return { enumerable: true, get: f }; }
  return Object.defineProperties({ toPage: function (x, y) { var r = canvas.getBoundingClientRect(), q = view.toScreen(x, y); return [r.left + q[0], r.top + q[1]]; } }, {
    x: at(function () { return view.rect()[0]; }), y: at(function () { return view.rect()[1]; }), w: at(function () { var r = view.rect(); return r[2] - r[0]; }), h: at(function () { var r = view.rect(); return r[3] - r[1]; }),
    scale: at(function () { return view.s; }), big: at(function () { return view.big; }), follow: at(function () { return view.follow; }),
    map: at(function () { var m = view.mapRect(), r = canvas.getBoundingClientRect(); return m && { left: r.left + m.left, top: r.top + m.top, width: m.width, height: m.height }; }) });
}
window.newGame = newGame; window.restartLevel = restartLevel; window.undoStroke = undoStroke; window.toggleEraser = toggleEraser; window.togglePin = togglePin; window.stepLevel = stepLevel; window.gotoLevel = gotoLevel; window.toggleRope = toggleRope;
window.toggleAuto = toggleAuto; window.giveHint = giveHint;
window.getLevelInfo = function () { return { level: levelNo, seed: seed0 }; };
window.__dp = {
  get title() { return titleOf === level && titleX != null ? [titleX, titleY] : null; },
  DP: DP,
  get sim() { return sim; }, view: viewNow(), get level() { return level; }, get strokes() { return sim.strokes; }, get ball() { return sim.ball; }, get stars() { return sim.stars; }, get auto() { return auto; }, get pool() { return pool; },
  set manual(v) { manual = !!v; }, get manual() { return manual; },
  load: loadLevel, restart: restartLevel, newGame: newGame, addStroke: addStroke, undo: undoStroke, erase: eraseAt, sweep: eraseSweep, strokeAt: strokeAt, start: startSim, cut: cutSwipe, get prog() { return prog; }, openPicker: openPicker, stepLevel: stepLevel, gotoLevel: gotoLevel, readProg: readProg, addRope: function (A, B) { var path = Array.isArray(A[0]) ? A : [A, B]; var f = path[0], l = path[path.length - 1], aa = attachAt(f[0], f[1]), ab = attachAt(l[0], l[1]); path = path.map(function (q) { return q.slice(); }); if (aa && aa.snap) path[0] = aa.snap.slice(); if (ab && ab.snap) path[path.length - 1] = ab.snap.slice(); var r = sim.addRopePath(path, aa, ab); if (r) { remember({ t: 'rope', rope: r }); userChanged(); } return r; }, attachAt: attachAt, terrainAt: terrainAt, pinAt: pinAt, boost: boostBall, get pins() { return sim.pins; },
  step: function (n) { for (var i = 0; i < (n || 1); i++) advance(); },
  pump: function (budget) { pumpPlan(budget == null ? 1e9 : budget); },
  state: function () { return { running: running, won: won, level: levelNo, seed: seed0, got: sim.stars.filter(function (s) { return s.got; }).length, nstars: sim.stars.length, bx: sim.bx, by: sim.by, fall: fallT, bodies: sim.world.getBodyCount(), next: sim.next, failing: failing, strokes: sim.strokes.length, pins: sim.pins.length, mode: mode, simT: sim.simT, rope: !!sim.rope, auto: auto.on, hint: auto.hint, phase: auto.phase, step: auto.i, nsteps: auto.plan ? auto.plan.events.length : 0, plan: auto.plan && auto.plan.kind, fails: Object.assign({}, auto.fails), restarts: auto.restarts, history: history.length }; },
  checksum: function () { return level.checksum; },
  W: W, H: H
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
