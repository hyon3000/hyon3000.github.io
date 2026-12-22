// Win98 shell around the SpaceCadetPinball web port (reverse-engineered "3D Pinball for Windows - Space Cadet", MIT; https://github.com/k4zmu2a/SpaceCadetPinball, web build by alula).
// The game itself (its JS / wasm / data) is fetched unchanged from the port's own site (CORS-enabled) and drawn on our canvas; the data file (Microsoft's) is not redistributed here.
(function () {
  var KO = /^ko/i.test(navigator.language || 'ko');
  var TXT = {
    ko: { title: '3D 핀볼', game: '게임', new: '　새 게임(N)', exit: '　끝내기(X)', help: '도움말', how: '　게임 방법(H)', cheat: '　치트...', auto: '　자동으로 풀기', other: '　다른 게임', mine: '　지뢰찾기', poly: '　폴리큐브(테트리스)', howT: '게임 방법', ok: '확인',
      autoon: '자동 풀이 중', bl: '◀ 왼쪽', br: '오른쪽 ▶', bs: '발사', bnl: '↖ 흔들기', bnr: '흔들기 ↗', bnu: '↑ 흔들기', bn: '새 게임',
      hint: '스페이스 = 발사 · Z / 왼쪽 Shift = 왼쪽 플리퍼 · / / 오른쪽 Shift = 오른쪽 플리퍼 · X / . / ↑ = 판 흔들기 · F2 = 새 게임',
      help1: '「3D Pinball for Windows - Space Cadet」을 역설계한 오픈소스 <b>SpaceCadetPinball</b>(MIT)의 웹 빌드를 그대로 실행합니다.<br>스페이스(누르고 있다가 놓기)로 공을 쏘고, Z / 오른쪽 Shift 쪽 키로 플리퍼를 칩니다. 화면 안의 게임 메뉴(F2 새 게임, 일시정지 등)도 그대로 쓸 수 있습니다.<br>게임 데이터는 이 저장소에 들어 있지 않고 원 게임을 호스팅하는 사이트에서 불러오므로 인터넷 연결이 필요합니다.',
      help2: '<br><br><b>치트 &gt; 자동으로 풀기(F3)</b>: 공이 하수구 앞 플리퍼의 끝에 왔을 때에만 그 플리퍼를 치는 규칙 기반 플레이어입니다(강화학습은 쓰지 않습니다). 공 위치는 게임 메모리에서 읽고, 읽을 수 없으면 화면에서 공을 찾아 같은 규칙으로 칩니다. 공이 하수구 쪽으로 가라앉으면 판을 흔들고, 플런저 발사는 규칙으로 처리합니다. 공을 절대 잃지 않는다고 장담하지는 못합니다.' },
    en: { title: '3D Pinball', game: 'Game', new: '　New Game(N)', exit: '　Exit(X)', help: 'Help', how: '　How to Play(H)', cheat: '　Cheat...', auto: '　Solve Automatically', other: '　Other Games', mine: '　Minesweeper', poly: '　Polycube (Tetris)', howT: 'How to play', ok: 'OK',
      autoon: 'AUTO PLAY', bl: '◀ Left', br: 'Right ▶', bs: 'Launch', bnl: '↖ Nudge', bnr: 'Nudge ↗', bnu: '↑ Nudge', bn: 'New',
      hint: 'Space = launch · Z / left Shift = left flipper · / / right Shift = right flipper · X / . / Up = nudge · F2 = new game',
      help1: 'Runs the web build of <b>SpaceCadetPinball</b> (MIT), the reverse-engineered "3D Pinball for Windows - Space Cadet", unchanged.<br>Pull and release Space to launch the ball, hit the flippers with Z / right Shift. The game\'s own menu (F2 new game, pause ...) works too.<br>The game data is not part of this repository; it is loaded from the site hosting the web build, so you need an internet connection.',
      help2: '<br><br><b>Cheat &gt; Solve Automatically (F3)</b>: a rule-based player that hits a flipper ONLY when the ball has reached the tip of the flipper in front of the drain (no reinforcement learning). The ball position is read from the game\'s memory, or found on screen when it cannot be read, and the same rule is applied. When the ball sinks towards the drain the table is nudged; the plunger launch is handled by rules. It cannot promise never to lose the ball.' }
  };
  var T = KO ? TXT.ko : TXT.en;
  document.documentElement.lang = KO ? 'ko' : 'en';
  [].forEach.call(document.querySelectorAll('[data-t]'), function (e) { var k = e.getAttribute('data-t'); if (T[k]) e.textContent = T[k]; });
  document.getElementById('hint').textContent = T.hint;
  document.getElementById('helpTxt').innerHTML = T.help1 + T.help2;
  document.title = T.title;
  $(function () {
    if ($('.menu-bar').length) $('.menu-bar').menubar();
    $('.window').draggable({ handle: '.title' });
    $('#mainwin .title-button.minimize').on('click', function () { $('#mainwin').hide(); });
    $('#mainwin .title-button.close').on('click', function () { $('#mainwin').css('visibility', 'hidden'); });
  });
  function closeMenus() {
    var mb = $('.menu-bar');
    try { mb.menubar('collapseAll'); } catch (e) {}
    mb.find('.ui-state-open').removeClass('ui-state-open');
    mb.find('> li').removeClass('ui-state-active ui-state-hover ui-state-focus');
    mb.find('.menu').hide().attr('aria-hidden', 'true').attr('aria-expanded', 'false');
  }
  window.runMenu = function (fn) { closeMenus(); setTimeout(fn, 0); return false; };
  window.closeDlg = function (id) { document.getElementById(id).style.display = 'none'; };
  window.openHelp = function () { document.getElementById('helpWin').style.display = 'block'; };
  window.newGame = function () { if (window.pinballAuto) window.toggleAuto(); var c = document.getElementById('canvas'); c.focus(); ['keydown', 'keyup'].forEach(function (t) { c.dispatchEvent(new KeyboardEvent(t, { key: 'F2', code: 'F2', keyCode: 113, which: 113, bubbles: true })); }); };      // F2 = the game's own "new game"
  // touch controls: on-screen buttons that press the keys the game listens to (hold = key held: plunger, flippers)
  function sendKey(type, k, code, kc) {
    var o = { key: k, code: code, keyCode: kc, which: kc, bubbles: true, cancelable: true };
    var e = new KeyboardEvent(type, o); try { Object.defineProperty(e, 'keyCode', { get: function () { return kc; } }); Object.defineProperty(e, 'which', { get: function () { return kc; } }); } catch (x) {}
    (document.getElementById('canvas')).dispatchEvent(e);
  }
  function key(type, b) { sendKey(type, b.getAttribute('data-k'), b.getAttribute('data-key'), +b.getAttribute('data-kc')); }
  // a window that loses focus does not receive the keyup of a key that is still held: the game would keep that flipper up. Remember the real key presses and release them on blur
  var heldKeys = {};
  window.addEventListener('keydown', function (e) { if (e.isTrusted && !e.repeat) heldKeys[e.code] = { key: e.key, code: e.code, kc: e.keyCode }; }, true);
  window.addEventListener('keyup', function (e) { if (e.isTrusted) delete heldKeys[e.code]; }, true);
  window.addEventListener('blur', function () { Object.keys(heldKeys).forEach(function (c) { var h = heldKeys[c]; delete heldKeys[c]; sendKey('keyup', h.key, h.code, h.kc); }); });
  [].forEach.call(document.querySelectorAll('#pad .pb[data-key]'), function (b) {
    var held = {};
    b.addEventListener('pointerdown', function (ev) { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch (x) {} held[ev.pointerId] = 1; if (Object.keys(held).length === 1) { b.classList.add('on'); key('keydown', b); } });
    var up = function (ev) { if (!held[ev.pointerId]) return; delete held[ev.pointerId]; if (!Object.keys(held).length) { b.classList.remove('on'); key('keyup', b); } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  });
  document.getElementById('padNew').addEventListener('click', function () { newGame(); });
  // show the buttons on phones / tablets / touch screens (any hint of touch, a coarse pointer, no hover, or a narrow screen) - they are only a convenience, the keyboard keeps working
  // the buttons appear only on touch devices (coarse pointer / no hover / touch points / mobile UA); a computer with a keyboard and mouse does not show them.
  // Options > Touch buttons overrides this either way and remembers the choice
  function touchDevice() {
    var mq = function (q) { try { return window.matchMedia && matchMedia(q).matches; } catch (e) { return false; } };
    return /[?&]touch=1/.test(location.search) || mq('(pointer: coarse)') || mq('(any-pointer: coarse)') || (navigator.maxTouchPoints || 0) > 0 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }
  function wantPad() { var v = null; try { v = localStorage.getItem('pinball_pad'); } catch (e) {} return v === '1' ? true : v === '0' ? false : touchDevice(); }
  window.togglePad = function () { var on = !wantPad(); try { localStorage.setItem('pinball_pad', on ? '1' : '0'); } catch (e) {} placePad(); if (window.igLabels) igLabels(); return on; };
  function placePad() { document.getElementById('pad').classList.toggle('on', wantPad()); }
  placePad(); window.addEventListener('resize', placePad); window.addEventListener('touchstart', function () { var v = null; try { v = localStorage.getItem('pinball_pad'); } catch (e) {} if (v === null) { document.getElementById('pad').classList.add('on'); if (window.igLabels) igLabels(); } }, { once: true, passive: true }); 

  // ---- sound on/off (Game > Sound): the game's WebAudio output goes through one master gain per AudioContext, muted by this switch (remembered) ----
  var soundOn = true, masters = [];
  try { soundOn = localStorage.getItem('pinball_sound') !== '0'; } catch (e) {}
  (function () {
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    var d = null, pr = AC.prototype; while (pr && !d) { d = Object.getOwnPropertyDescriptor(pr, 'destination'); pr = Object.getPrototypeOf(pr); }
    if (!d || !d.get) return;
    Object.defineProperty(AC.prototype, 'destination', { configurable: true, get: function () {
      if (!this.__master) { var real = d.get.call(this); try { var g = this.createGain(); g.gain.value = soundOn ? 1 : 0; g.connect(real); this.__master = g; masters.push(g); } catch (e) { return real; } }
      return this.__master;
    } });
  })();
  function soundLabel() { var s = document.getElementById('soundLabel'); if (s) s.textContent = (soundOn ? '✓ ' : '\u3000') + (KO ? '소리(S)' : 'Sound'); }
  window.toggleSound = function () {
    soundOn = !soundOn; try { localStorage.setItem('pinball_sound', soundOn ? '1' : '0'); } catch (e) {}
    masters.forEach(function (g) { try { g.gain.value = soundOn ? 1 : 0; } catch (e) {} }); soundLabel(); return soundOn;
  };
  soundLabel();
  // ---- the game's own menu bar is switched off in our build of SpaceCadetPinball (engine/, see pinball/BUILD.md); its entries are called through exported functions
  var IGT = KO ? { launch: '　공 발사', pause: '　일시정지 / 계속', scores: '　최고 점수...', demo: '　데모', options: '옵션', players: '　플레이어 수', controls: '　플레이어 조작키...', res: '　테이블 해상도', resmax: '　최대 해상도 사용', gfx: '　그래픽', about: '　핀볼 정보', p: '플레이어', music: '음악', uniform: '균일 확대', linear: '선형 필터' }
    : { launch: '　Launch Ball', pause: '　Pause / Resume', scores: '　High Scores...', demo: '　Demo', options: 'Options', players: '　Select Players', controls: '　Player Controls...', res: '　Table Resolution', resmax: '　Use Maximum Resolution', gfx: '　Graphics', about: '　About Pinball', p: 'Player', music: 'Music', uniform: 'Uniform Scaling', linear: 'Linear Filtering' };
  var IGCMD = { launch: 2, pause: 3, scores: 4, demo: 5, players1: 6, players2: 7, players3: 8, players4: 9, music: 11, controls: 12, resmax: 13, res640: 20, uniform: 15, linear: 16, about: 17 };
  function igGet(i) { try { return window.Module && Module._pbweb_get ? Module._pbweb_get(i) : null; } catch (e) { return null; } }
  function igLabels() {
    [].forEach.call(document.querySelectorAll('[data-ig]'), function (e) { var k = e.getAttribute('data-ig'); if (IGT[k]) e.textContent = IGT[k]; });
    var pl = igGet(1), mu = igGet(3), un = igGet(4), li = igGet(5);
    for (var n = 1; n <= 4; n++) { var e1 = document.getElementById('ig-p' + n); if (e1) e1.textContent = (pl === n ? '✓ ' : '　') + n + ' ' + IGT.p + (KO || n === 1 ? '' : 's'); }
    [['ig-music', mu, 'music'], ['ig-uniform', un, 'uniform'], ['ig-linear', li, 'linear']].forEach(function (q) { var e2 = document.getElementById(q[0]); if (e2) e2.textContent = (q[1] ? '✓ ' : '　') + IGT[q[2]]; });
    var pd = document.getElementById('padLabel'); if (pd) pd.textContent = (wantPad() ? '✓ ' : '\u3000') + (KO ? '터치 버튼' : 'Touch buttons');
    var s2 = document.getElementById('soundLabel2'); if (s2) s2.textContent = (soundOn ? '✓ ' : '　') + (KO ? '소리' : 'Sound');
  }
  window.igLabels = igLabels;
  window.igDo = function (name) { var id = IGCMD[name]; if (id && window.Module && Module._pbweb_cmd) { try { Module._pbweb_cmd(id); } catch (e) {} } setTimeout(igLabels, 60); };
  setInterval(igLabels, 1500);
  var oldToggleSound = window.toggleSound; window.toggleSound = function () { var v = oldToggleSound(); igLabels(); return v; };
  $(function () { igLabels(); });

  // ---- table nudge for the auto player (X / . / Up): used sparingly (the game tilts when it is shaken too often) ----
  var nudgeLast = 0, nudgeSent = 0; window.pinballNudges = 0; window.pinballTilts = 0;
  function nudge(code, kc, k) {
    var now = performance.now(); if (now - nudgeLast < 3000) return; nudgeLast = now; nudgeSent++; window.pinballNudges = nudgeSent;
    var c = document.getElementById('canvas'), mk = function (t) { var o = { key: k, code: code, keyCode: kc, which: kc, bubbles: true, cancelable: true }, e = new KeyboardEvent(t, o); try { Object.defineProperty(e, 'keyCode', { get: function () { return kc; } }); Object.defineProperty(e, 'which', { get: function () { return kc; } }); } catch (x) {} c.dispatchEvent(e); };
    mk('keydown'); setTimeout(function () { mk('keyup'); }, 110);
  }
  // ---- auto play (F3): a simple vision bot. The game is a compiled original (no state API), so the bot looks at the canvas: it watches for movement of bright pixels
  // (the steel ball) in the area in front of the flippers and flips the flipper on that side; it plugs the plunger when the ball is waiting. It cannot promise to never lose the ball.
  var lastFlipL = 0, lastFlipR = 0, pcy = 0, autoOn = false, autoTimer = 0, prev = null, lastMotion = 0, lastLaunch = 0, held = {};
  var sc = document.createElement('canvas'), sx = sc.getContext('2d', { willReadFrequently: true });
  function press(sel, ms) { var b = document.querySelector(sel); if (!b || held[sel]) return; held[sel] = 1; key('keydown', b); b.classList.add('on'); setTimeout(function () { key('keyup', b); b.classList.remove('on'); held[sel] = 0; }, ms); }
  function look() {
    var c = document.getElementById('canvas'); if (!c.width) return;
    var W = c.width, H = c.height, rx = Math.round(W * 0.14), ry = Math.round(H * 0.70), rw = Math.round(W * 0.38), rh = Math.round(H * 0.28);
    sc.width = rw; sc.height = rh;
    try { sx.drawImage(c, rx, ry, rw, rh, 0, 0, rw, rh); var d = sx.getImageData(0, 0, rw, rh).data; } catch (e) { return; }
    var g = new Uint8Array(rw * rh), n = 0, cx = 0, cy = 0;
    for (var i = 0, p = 0; i < d.length; i += 4, p++) {
      g[p] = (d[i] + d[i + 1] + d[i + 2]) / 3;
      var mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (prev && g[p] > 150 && mx - mn < 28 && Math.abs(g[p] - prev[p]) > 60) { n++; cx += p % rw; cy += (p / rw) | 0; }      // a moving grey-white (steel) blob; the coloured lights are ignored
    }
    prev = g; var now = performance.now();
    var have = n >= 8 && n <= 160; if (have) { cx = cx / n / rw; cy = cy / n / rh; }
    if (vguard) vguard.update(now);
    // flippers: ONLY when the ball is at the tip of the flipper in front of the drain (memory readout: tip window of that flipper and not rising; vision fallback: a moving ball low in the picture)
    var tipL = false, tipR = false;
    if (vguard && vguard.bottom !== undefined && vguard.ok !== false) { tipL = vguard.inL; tipR = vguard.inR; }
    else if (have && cy > 0.62) { if (cx < 0.45) tipL = true; else tipR = true; }
    if (have) lastMotion = now;
    if (tipL && now - lastFlipL > 320) { lastFlipL = now; press('.pb.fl', 170); }
    if (tipR && now - lastFlipR > 320) { lastFlipR = now; press('.pb.fr', 170); }
    if (have) {
      if (cy > 0.8 && cy - pcy > 0.01 && !tipL && !tipR && (!vguard || vguard.nudgeOK)) { if (cx > 0.3 && cx < 0.7) nudge('ArrowUp', 38, 'ArrowUp'); else if (cx <= 0.3) nudge('KeyX', 88, 'x'); else nudge('Period', 190, '.'); }       // the ball sinks towards the drain and is not on a flipper tip: shake the table
      pcy = cy;
    }
    if (now - lastLaunch > 6500) {                                        // every few seconds pull the plunger (it does nothing while a ball is in play, but starts the next ball)
      lastLaunch = now; var b = document.querySelector('.pb.ln'); key('keydown', b); b.classList.add('on'); setTimeout(function () { key('keyup', b); b.classList.remove('on'); }, 1000 + Math.random() * 400);
    }
  }
  var vguard = null;
  function startVision() { vguard = null; try { var ad = window.PinballAI && window.Module ? PinballAI.check(window.Module) : null; if (ad) vguard = new PinballAI.Guard(window.Module, ad); } catch (e) {} prev = null; lastMotion = performance.now(); lastLaunch = performance.now() - 5500; autoTimer = setInterval(look, 45); }
  window.toggleAuto = function () {
    autoOn = !autoOn;
    if (autoOn) {
      window.pinballAuto = 'vision'; startVision();
    } else { clearInterval(autoTimer); autoTimer = 0; window.pinballAuto = ''; }
    var ab = document.getElementById('autoBadge'); if (ab) ab.style.display = autoOn ? '' : 'none';
    var a = document.querySelector('.menu-autosolve .mi-label'); if (a) a.textContent = (autoOn ? '✓ ' : '\u3000') + a.textContent.replace(/^[✓\u2713]\s*/, '').replace(/^\u3000/, '');
    return autoOn;
  };
  // F3 belongs to auto play only: it is stopped before the game sees it (the game also uses F3 for pause, which stays in the Game menu), and key repeat does not toggle again
  window.addEventListener('keydown', function (e) { if (e.key === 'F2' && e.isTrusted && autoOn) window.toggleAuto(); if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) window.toggleAuto(); } }, true);
  window.addEventListener('keyup', function (e) { if (e.key === 'F3') e.stopPropagation(); }, true);
  // the original game, loaded from the web build's host
  function showErr(t) { window.__pbErr = t; if (st.style.display !== 'none') st.textContent = (KO ? '불러오기 실패: ' : 'Load failed: ') + t.slice(0, 160) + (location.protocol === 'file:' ? (KO ? ' (file:// 로 열면 브라우저가 로컬 파일 읽기를 막습니다. 웹서버로 여세요: python3 -m http.server)' : ' (browsers block local files on file://; open it through a web server: python3 -m http.server)') : ''); }
  setTimeout(function () { if (st.style.display !== 'none' && !window.__pbErr) showErr(location.protocol === 'file:' ? 'file://' : (KO ? '시간 초과 - engine/SpaceCadetPinball.js 파일이 서버에 있는지 확인' : 'timeout - check that engine/SpaceCadetPinball.js is served')); }, 20000);
  var HOST = 'engine/', st = document.getElementById('status'), cv = document.getElementById('canvas');
  try { cv.getContext('webgl', { preserveDrawingBuffer: true, alpha: false, antialias: false, depth: true, stencil: false }); } catch (e) {}      // (so the bot can read the frames)
  window.Module = {
    canvas: cv, locateFile: function (p) { return HOST + p; }, print: function () {}, printErr: function (t) { if (/fail|error|abort|not found|404|CORS|wasm/i.test(String(t))) showErr(String(t)); },
    onAbort: function (w) { showErr('abort: ' + w); },
    setStatus: function (s) { if (!s) { st.style.display = 'none'; cv.style.display = ''; cv.focus(); } else { st.style.display = ''; st.textContent = s; } },
    totalDependencies: 0, monitorRunDependencies: function (n) { this.totalDependencies = Math.max(this.totalDependencies, n); Module.setStatus(n ? 'Preparing... (' + (this.totalDependencies - n) + '/' + this.totalDependencies + ')' : ''); }
  };
  var sc = document.createElement('script'); sc.async = true; sc.src = HOST + 'SpaceCadetPinball.js'; sc.onerror = function () { st.textContent = KO ? '게임 파일(engine/SpaceCadetPinball.js)을 불러오지 못했습니다. 파일이 서버에 있는지 확인하세요' : 'Could not load the game file (engine/SpaceCadetPinball.js); check that it is on the server'; }; document.body.appendChild(sc);
})();
