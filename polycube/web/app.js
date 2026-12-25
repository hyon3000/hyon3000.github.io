(() => {
const BATTLE = !!window.__battle;   // battle mode (see ../battle.js)
// A canvas wider than the normal 1:2 window (battle mode main screen) keeps the vertical extent of the scene and gains room on both sides.
function viewK(w, h) { return Math.max(1, (w / h) / 0.5); }
const PI = 3.1415926535898;
const TR = 57.295779513082320876798154814105;

const canvas = document.getElementById("app");
const hud = document.getElementById("hud");
const RAWBLOCK_SOURCE = window.RAWBLOCK_DATA;
const EMBEDDED_TEXTURES = window.TEXTURE_DATA_URLS || [];
let renderer = null;

try {
  renderer = new window.FixedPipelineGL(canvas);
} catch (error) {
  if (hud) hud.textContent = `graphics init failed\n${error.message}`;
  throw error;
}

function now() {
  return performance.now();
}

function getDateP() {
  const d = new Date();
  const temp0 = BigInt(d.getDate()) + BigInt(d.getMonth()) * 32n + BigInt(d.getFullYear() - 1900) * 366n;
  let temp = temp0 * (temp0 % 5n) - temp0 % 10n;
  temp = (temp * temp * 125124524213n + 231n) / 5n + (temp % 20n);
  return Number(((temp % 21n) + 21n) % 21n);
}

function getHour() {
  return new Date().getHours() % 12;
}

function getMinute() {
  return new Date().getMinutes();
}

function randInt(max) {
  return Math.floor((window.__rng ? window.__rng() : Math.random()) * max);
}

function create3d(x, y, z, value = 0) {
  return Array.from({ length: x }, () =>
    Array.from({ length: y }, () => Array.from({ length: z }, () => value)),
  );
}

function clone3d(src) {
  return src.map((plane) => plane.map((row) => row.slice()));
}

const touchs = Array.from({ length: 40 }, () => ({
  flag: 0,
  x: 0,
  y: 0,
  oldx: 0,
  oldy: 0,
  setx: 0,
  sety: 0,
}));

window.itemsEnabled = new URLSearchParams(window.location.search).get('items') !== '0';
var itemsEnabled = window.itemsEnabled;

const state = {
  ready: false,
  activitysizex: 1,
  activitysizey: 1,
  startscreen: 1,
  goverflg: 0,
  about: 0,
  pause: false,
  centerx: 0,
  centery: 0,
  wAngleX: 6,
  wAngleY: 6,
  wAngleZ: 0,
  t2: 0.085,
  floorz: 0,
  zDeltasum: 0,
  scrollstack: [],
  bi: 0,
  ci: 0,
  otp: 0,
  ft: 0,
  tts: false,
  upd: false,
  ul: 0,
  timestamp: 0,
  vkspace: false,
  vkspace2: false,
  touchIds: new Map(),
  pointerPositions: new Map(),
  textures: [],
  rawblock: null,
  b: [create3d(7, 7, 7), create3d(7, 7, 7), create3d(7, 7, 7), create3d(7, 7, 7)],
  rbt: Array.from({ length: 3 }, () =>
    Array.from({ length: 2 }, () => create3d(7, 7, 7))),
  nowblock: null,
  nextblock: null,
  holdblock: null,
  blk: create3d(7, 7, 26),
  blockpos: [0, 0, 14],
  blockpostmp: [0, 0, 14],
  nowhb: 0,
  nowib: 0,
  holdhb: 0,
  holdib: 0,
  nexthb: 0,
  nextib: 0,
  monoonly: 0,
  spinlock: 0,
  hideblock: 0,
  hidenext: 0,
  score2x: 0,
  speedup: 0,
  speedupMul: 0.4,      // fall-interval factors fixed when the item was eaten (reinforced: 0.2 / 5.0)
  speeddownMul: 2.5,
  speeddown: 0,
  holdlock: 0,
  blindboard: 0,
  bombnext: 0,
  compactPending: false,
  simplify2: 0,
  pentaForce: 0,
  pentaEnf: false,      // the giant item was eaten while enforced: 6+ cell blocks weigh 5x
  reinforce: 0,
  score: 0,
  lines: 0,
  level: 1,
  asc: 0,
  gt: 0,
  ht: 0,
  r1o: 0,
  r2o: 0,
  oh: 0,
  oscore: 0,
  itemInfoIndex: 0,
  itemInfoLastSwitch: 0,
};

// 2D overlay canvas for item info text
const overlayCanvas = document.createElement('canvas');
overlayCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1;background:transparent';
canvas.parentElement.appendChild(overlayCanvas);
const ctx2d = overlayCanvas.getContext('2d');

const _isKo = /^ko/i.test(navigator.language || '');
const ITEM_DESC = _isKo ? {
  1:'자폭: 착지 즉시 주변 파괴', 2:'은폐: 현재 블록 숨김', 200:'거울상: 보드 좌우반전', 19:'지그재그: 각 층 블록 재배치', 4:'득점강화: 점수 4배 (중첩 16배)',
  5:'아이템제거: 판 위 아이템 제거', 6:'예측차단: 다음 블록 숨김', 8:'속도증가: x2.5', 9:'속도감소: x0.4',
  10:'홀드봉인: 15턴간 홀드 불가', 11:'장애물: 랜덤 위치 장애물 3개', 16:'시야봉인: 보드 숨김', 17:'폭탄블록5개: 5블록에 폭탄', 18:'구멍: 블록 30% 제거',
  91:'회전봉인: 10턴간 회전 불가', 20:'빈공간삭제: 모든 빈공간 정리', 21:'소형화: 8턴간 3칸 이하', 22:'대형화: 8턴간 5칸 이상', 30:'관통: 낙하경로 블록파괴', 31:'상쇄: 블록과 닿으면 상호삭제',
  102:'상단삭제: 위의 블록 모두 제거', 104:'모노전용: 1칸 블록만', 105:'종렬삭제: 해당 열 삭제', 116:'-2줄: 바닥 2줄 제거', 117:'+2줄: 바닥에 2줄 추가',
  118:'범위삭제: 주변 열 전체삭제', 119:'전체삭제: 판 전체 클리어', 120:'시한폭탄: 3턴후 폭발', 121:'시한폭탄: 2턴후 폭발', 122:'시한폭탄: 1턴후 폭발',
  123:'시한폭탄: 폭발 임박', 124:'-3줄: 바닥 3줄 제거', 125:'+1줄: 바닥에 1줄 추가', 126:'횡렬삭제: 해당 행 삭제', 127:'폭탄변환: 30%확률 폭탄화',
  204:'강화: 20줄간 아이템 효과 2배 (강화 중 또 먹으면 게임 끝까지)',
} : {
  1:'Self-Destruct: 3x3x3 boom', 2:'Conceal: Hide piece 10t', 200:'Mirror: Flip board', 19:'Zigzag: Shuffle each layer', 4:'Score Boost: x4 (stack x16)', 5:'Item Clear: Remove items',
  6:'No Preview: Hide next 20t', 8:'Speed Up: x2.5', 9:'Slow Down: x0.4', 10:'Hold Lock: 15 turns', 11:'Obstacle: 3 random',
  16:'Blind: Hide board 10sec', 17:'Bomb x5: Next 5 have bombs', 18:'Hole: Remove 30% blocks', 91:'Rot Lock: 10 turns', 20:'Gap Clear: Remove gaps', 21:'Simplify: ≤3 cells 8 turns',
  22:'PentaForce: ≥5 cells 8 turns', 30:'Pierce: Destroy in path', 31:'Cancel: Mutual delete', 102:'Top Clear: All above', 104:'Mono Only: 1-cell 10 turns',
  105:'Col Del: Delete column', 116:'-2 Lines: Remove 2', 117:'+2 Lines: Add 2 lines', 118:'Range Del: 3x3 columns', 119:'Full Clear: Wipe board',
  120:'Time Bomb: 3t to blow', 121:'Time Bomb: 2t to blow', 122:'Time Bomb: 1t to blow', 123:'Time Bomb: Imminent',
  124:'-3 Lines: Remove 3', 125:'+1 Line: Add 1 line', 126:'Row Del: Delete row', 127:'Bomb Convert: 30% bomb',
  204:'Enforcement: x2 item effects 20 lines (again while active: until game over)',
};
// battle mode: the score-boost block steals the items from the opponent's slots (see ../battle.js)
if (BATTLE) ITEM_DESC[4] = _isKo ? '강탈: 상대에게 쓰면 상대 슬롯 아이템을 전부 뺏음' : 'Steal: on the opponent = take all its slot items';
const ITEM_GOOD = new Set([1,4,9,20,21,30,31,102,104,105,116,117,118,119,124,125,126]);

const texcoords = [
  0, 1,
  0, 0,
  1, 0,
  1, 1,
];

function normalizeTouch(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const activitysizex = rect.width || 1;
  const activitysizey = rect.height || 1;
  return {
    x: ((px / activitysizex) * 3 - 1.5) * viewK(activitysizex, activitysizey) / 2.095,
    y: -((((py + activitysizey / 40) / activitysizey) * 3 - 1.5) * activitysizey / activitysizex * viewK(activitysizex, activitysizey) / 2.095),
  };
}

function findFreeTouchSlot() {
  for (let i = 0; i < touchs.length; i += 1) {
    if (touchs[i].flag === 0) return i;
  }
  return -1;
}

function getOrCreateTouchSlot(pointerId) {
  if (state.touchIds.has(pointerId)) return state.touchIds.get(pointerId);
  const slot = findFreeTouchSlot();
  if (slot === -1) return -1;
  state.touchIds.set(pointerId, slot);
  return slot;
}

function setTouchFromPointer(pointerId, clientX, clientY, flag = null) {
  const slot = getOrCreateTouchSlot(pointerId);
  if (slot < 0) return;
  const point = normalizeTouch(clientX, clientY);
  const touch = touchs[slot];
  touch.oldx = touch.x;
  touch.oldy = touch.y;
  touch.x = point.x;
  touch.y = point.y;
  if (flag === 1) {
    touch.oldx = point.x;
    touch.oldy = point.y;
    touch.setx = point.x;
    touch.sety = point.y;
  }
  if (flag !== null) {
    touch.flag = flag;
  }
  state.pointerPositions.set(pointerId, { clientX, clientY });
}

function normalizeTouchFlagsAfterPointerLoss() {
  for (let i = 0; i < touchs.length; i += 1) {
    const touch = touchs[i];
    if (touch.flag !== 0 && touch.flag < 20) {
      if (touch.flag === 1) touch.flag = 0;
      else if (touch.flag === 2) touch.flag = 3;
    } else if (touch.flag > 19) {
      touch.flag -= 20;
    }
  }
}

canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  setTouchFromPointer(event.pointerId, event.clientX, event.clientY, 1);
});

canvas.addEventListener("pointermove", (event) => {
  if (state.touchIds.has(event.pointerId)) {
    setTouchFromPointer(event.pointerId, event.clientX, event.clientY);
  }
});

function clearPointer(pointerId, clientX, clientY) {
  if (!state.touchIds.has(pointerId)) {
    return;
  }
  const slot = state.touchIds.get(pointerId);
  const touch = touchs[slot];
  touch.oldx = touch.x;
  touch.oldy = touch.y;
  const point = normalizeTouch(clientX, clientY);
  touch.x = point.x;
  touch.y = point.y;
  if (touch.flag === 2) touch.flag = 3;
  else if (touch.flag === 1) touch.flag = 0;
  state.touchIds.delete(pointerId);
  state.pointerPositions.delete(pointerId);
  for (const [activePointerId, activeSlot] of state.touchIds.entries()) {
    const activeTouch = touchs[activeSlot];
    activeTouch.oldx = activeTouch.x;
    activeTouch.oldy = activeTouch.y;
    const pos = state.pointerPositions.get(activePointerId);
    if (pos) {
      const normalized = normalizeTouch(pos.clientX, pos.clientY);
      activeTouch.x = normalized.x;
      activeTouch.y = normalized.y;
    }
    activeTouch.flag += 20;
  }
  normalizeTouchFlagsAfterPointerLoss();
}

canvas.addEventListener("pointerup", (event) => {
  if (state.touchIds.get(event.pointerId) === 0 && touchs[0].flag === 1) handleTouches();   // a tap released before the next frame still counts
  clearPointer(event.pointerId, event.clientX, event.clientY);
});
canvas.addEventListener("pointercancel", (event) => clearPointer(event.pointerId, event.clientX, event.clientY));

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const point = normalizeTouch(event.clientX, event.clientY);
  zoom(-event.deltaY * 3, point.y);
}, { passive: false });

// Key repeat: DAS 170ms then ARR 50ms for movement; rotation = single fire
const _keyRepeatTimers = {};
const _KEY_DAS = 170;
const _KEY_ARR = 50;
const _rotTicket = {};

function _execKey(code) {
  if (state.goverflg || state.startscreen || state.pause) return;
  if (code === "Space") { state.vkspace2 = true; return; }
  if (code === "Enter") {
    // Hard drop: move down until stuck, then place block
    const _hb = state.nowblock;
    while (!move(2, -1)) { if (state.nowblock !== _hb) break; }
    if (state.nowblock !== _hb) { state.timestamp = now(); return; }
    if (stickblock()) { gover(); initBlockState(); return; }
    calculatescore(removeline()); if (state._ovf) overflowDie();
    state.timestamp = now();
    return;
  }
  if (code === "ArrowLeft" || code === "ArrowRight" ||
      code === "ArrowUp" || code === "ArrowDown") {
    if (!state.pause) {
      const screenAngle = code === "ArrowLeft" ? PI :
                          code === "ArrowRight" ? 0 :
                          code === "ArrowUp" ? PI / 2 : -PI / 2;
      let deg = screenAngle - state.r1o;
      while (deg < -PI) deg += 2 * PI;
      while (deg > PI) deg -= 2 * PI;
      if (-3 * PI / 4 < deg && deg <= -PI / 4) move(1, 1);
      else if (-PI / 4 < deg && deg <= PI / 4) move(0, 1);
      else if (PI / 4 < deg && deg <= 3 * PI / 4) move(1, -1);
      else move(0, -1);
    }
    return;
  }
  if (code === "KeyA") { rotate(0, -1); return; } // XY CW
  if (code === "KeyZ") { rotate(0, 1); return; }  // XY CCW
  if (code === "KeyS") { rotate(1, -1); return; } // YZ CW
  if (code === "KeyX") { rotate(1, 1); return; }  // YZ CCW
  if (code === "KeyD") { rotate(2, -1); return; } // XZ CW
  if (code === "KeyC") { rotate(2, 1); return; }  // XZ CCW
  if (code === "ShiftLeft" || code === "ShiftRight") { tryHoldSwap(); return; }
}

function _isRotKey(code) { return "KeyA KeyZ KeyS KeyX KeyD KeyC".indexOf(code) >= 0; }
function _isMoveKey(code) { return "ArrowLeft ArrowRight ArrowUp ArrowDown".indexOf(code) >= 0; }

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;   // browser shortcuts (Ctrl+Z, Alt+Left, ...) are not moves
  const code = event.code;
  if (event.repeat && (code === "Enter" || code === "ShiftLeft" || code === "ShiftRight")) return;   // one drop / hold per press
  if (_isRotKey(code) || code === "Enter") {   // rotation and hard drop: once per press (also when auto-repeat sends keyup+keydown pairs)
    if (_rotTicket['_t' + code]) { clearTimeout(_rotTicket['_t' + code]); _rotTicket['_t' + code] = 0; }
    if (_rotTicket[code] !== false) {
      _rotTicket[code] = false;
      _execKey(code);
    }
    return;
  }
  if (_isMoveKey(code)) {
    if (_moveUpTimer[code]) { clearTimeout(_moveUpTimer[code]); delete _moveUpTimer[code]; }
    if (!_keyRepeatTimers[code]) {
      _execKey(code);
      _keyRepeatTimers[code] = setTimeout(() => {
        _keyRepeatTimers[code] = setInterval(() => _execKey(code), _KEY_ARR);
      }, _KEY_DAS);
    }
    return;
  }
  _execKey(code);
});

const _moveUpTimer = {};
window.addEventListener("keyup", (event) => {
  const code = event.code;
  if (_isMoveKey(code)) {
    _moveUpTimer[code] = setTimeout(() => {
      if (_keyRepeatTimers[code]) { clearTimeout(_keyRepeatTimers[code]); clearInterval(_keyRepeatTimers[code]); delete _keyRepeatTimers[code]; }
      delete _moveUpTimer[code];
    }, 15);
  } else {
    if (_keyRepeatTimers[code]) { clearTimeout(_keyRepeatTimers[code]); clearInterval(_keyRepeatTimers[code]); delete _keyRepeatTimers[code]; }
  }
  if (_isRotKey(code) || code === "Enter") _rotTicket['_t' + code] = setTimeout(() => { _rotTicket[code] = true; }, 15);
  if (code === "Space") state.vkspace2 = false;
});
// the key-up of a held key never arrives once the focus has left the game: release everything
window.addEventListener("blur", () => {
  for (const code in _keyRepeatTimers) { clearTimeout(_keyRepeatTimers[code]); clearInterval(_keyRepeatTimers[code]); delete _keyRepeatTimers[code]; }
  for (const key in _rotTicket) { if (key[0] === "_") clearTimeout(_rotTicket[key]); delete _rotTicket[key]; }
  state.vkspace2 = false;
});

async function loadTexture(path) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(renderer.createTextureFromImage(image));
    image.onerror = () => reject(new Error(`Failed to load ${path}`));
    image.src = path;
  });
}

async function tryLoadTextures() {
  const textures = [];
  for (let i = 0; i < 6; i += 1) {
    try {
      const source = EMBEDDED_TEXTURES[i] || `./assets/texture${i}.bmp`;
      textures.push(await loadTexture(source));
    } catch {
      break;
    }
  }
  state.textures = textures;
}

function resize() {
  renderer.resize();
  state.activitysizex = canvas.width;
  state.activitysizey = canvas.height;
  overlayCanvas.width = canvas.width;
  overlayCanvas.height = canvas.height;
  renderer.matrixMode("PROJECTION");
  const _k = viewK(canvas.width, canvas.height);
  renderer.orthof(-1.5 * _k, 1.5 * _k, (-1.5 * _k * canvas.height) / canvas.width, (1.5 * _k * canvas.height) / canvas.width, 0.96, 20);
}

function clear3d(arr, value = 0) {
  for (let x = 0; x < arr.length; x++)
    for (let y = 0; y < arr[x].length; y++) {
      const row = arr[x][y];                            // (a plain loop: much faster than fill() for short rows)
      for (let z = 0; z < row.length; z++) row[z] = value;
    }
}

function zoom(zDelta, y) {
  state.zDeltasum += zDelta;
  state.t2 = 0.05 + state.zDeltasum * 0.00005;
  if (state.t2 <= 0) {
    state.t2 = 0.005;
  }
  if (zDelta > 0) {
    if (state.t2 > 0.05) {
      state.centery -= y * state.t2;
      if (state.scrollstack.length < 300) {
        state.scrollstack.push(state.centery);
      }
    } else {
      state.centery = 0;
    }
  } else if (state.scrollstack.length) {
    state.centery = state.scrollstack.pop();
  } else {
    state.centery = 0;
  }
}

function createNewBlock() {
  clear3d(state.b[2], 0);
  let blkcnt = 0;
  let x = 2;
  let y = 2;
  let z = 2;
  let blockcnt = randInt(32768);
  if (blockcnt > 8192) blockcnt = 6;
  else if (blockcnt > 2048) blockcnt = 7;
  else if (blockcnt > 512) blockcnt = 8;
  else if (blockcnt > 128) blockcnt = 9;
  else if (blockcnt > 32) blockcnt = 10;
  else if (blockcnt > 8) blockcnt = 11;
  else if (blockcnt > 4) blockcnt = 12;
  else if (blockcnt > 2) blockcnt = 13;
  else blockcnt = 14;
  let xh = 0;
  let xl = 6;
  let yh = 0;
  let yl = 6;
  let zh = 0;
  let zl = 6;
  while (blkcnt < blockcnt) {
    if (state.b[2][x][y][z] === 0) {
      blkcnt += 1;
      const _rv2={6:207,7:206,8:205,9:203,10:202,11:201,12:199,13:198,14:197}; state.b[2][x][y][z] = _rv2[blockcnt] || (158+blockcnt);
      if (x >= xh) xh = x;
      if (x <= xl) xl = x;
      if (y >= yh) yh = y;
      if (y <= yl) yl = y;
      if (z >= zh) zh = z;
      if (z <= zl) zl = z;
    }
    switch (randInt(6)) {
      case 0: x = Math.min(6, x + 1); break;
      case 1: x = Math.max(0, x - 1); break;
      case 2: y = Math.min(6, y + 1); break;
      case 3: y = Math.max(0, y - 1); break;
      case 4: z = Math.min(6, z + 1); break;
      default: z = Math.max(0, z - 1); break;
    }
  }
  xl = Math.floor((xl + xh) / 2) - 3;
  yl = Math.floor((yl + yh) / 2) - 3;
  zl = Math.floor((zl + zh) / 2) - 3;
  for (let xi = 0; xi < 7; xi += 1) {
    for (let yi = 0; yi < 7; yi += 1) {
      for (let zi = 0; zi < 7; zi += 1) {
        const sx = xi + xl;
        const sy = yi + yl;
        const sz = zi + zl;
        state.rawblock[56][xi][yi][zi] =
          sx >= 0 && sx <= 6 && sy >= 0 && sy <= 6 && sz >= 0 && sz <= 6
            ? state.b[2][sx][sy][sz]
            : 0;
      }
    }
  }
}

function initBlockState() {
  loadHighScore();
  if (BATTLE) { PolyBattle.clear(); _bq.length = 0; for (const b of state.b) if (b) b._mono = 0; }
  state.floorz = 0;
  state.nowhb = 0;
  state.nowib = 0;
  state.holdhb = 0;
  state.holdib = 0;
  state.nexthb = 0;
  state.nextib = 0;
  state.bi = 0;
  state.ci = 0;
  state.timestamp = 0;
  state.vkspace = false;
  state.vkspace2 = false;
  state.lines = 0;
  state.score = 0;
  state.level = 1;
  clear3d(state.blk, 0);
  state.asc = 0;
  state.monoonly = 0;
  state.spinlock = 0;
  state.hideblock = 0;
  state.hidenext = 0;
  state.score2x = 0;
  state.speedup = 0; state.speedupMul = 0.4; state.speeddownMul = 2.5;
  state.speeddown = 0;
  state.holdlock = 0;
  state.blindboard = 0;
  state.bombnext = 0;
  state.compactPending = false;
  state.simplify2 = 0;
  state.pentaForce = 0; state.pentaEnf = false;
  state.reinforce = 0;
  state.nowblock = state.b[0];
  state.nextblock = state.b[1];
  state.holdblock = state.b[3];
  clear3d(state.holdblock, 0);
  if (itemsEnabled) {
    let _hv = 4;
    const _mr = randInt(100);
    if (_mr < 10) _hv = 1;
    else if (_mr < 20) { _hv = 30; state.holdhb = 1; }
    else if (_mr < 60) _hv = 31;
    else {
      const _u = randInt(250000);
      if(_u<100)_hv=116;else if(_u<400)_hv=117;else if(_u<700)_hv=118;else if(_u<720)_hv=119;else if(_u<1520)_hv=104;else if(_u<2020)_hv=120;else if(_u<3020)_hv=121;else if(_u<3720)_hv=122;else if(_u<4020)_hv=123;else if(_u<4070)_hv=124;else if(_u<4870)_hv=125;else if(_u<5120)_hv=91;else if(_u<5220)_hv=102;else if(_u<5420)_hv=126;else if(_u<5620)_hv=105;else if(_u<5920)_hv=127;else if(_u<6020)_hv=17;else if(_u<6220)_hv=20;else if(_u<7020)_hv=21;else if(_u<7820)_hv=22;else if(_u<8070)_hv=16;else if(_u<8270)_hv=11;else if(_u<8520)_hv=2;else if(_u<9520)_hv=8;else if(_u<10520)_hv=9;else if(_u<10770)_hv=10;else if(_u<11770)_hv=5;else if(_u<12020)_hv=6;else if(_u<12320)_hv=204;else if(_u<14570)_hv=120;else if(_u<24570)_hv=200;else if(_u<24870)_hv=19;else if(_u<25170)_hv=18;
    }
    if (BATTLE && _hv === 4 && randInt(16) !== 0) _hv = 65;   // battle mode: the score-boost block is 1/16 as common
    state.holdblock[3][3][3] = _hv;
  } else { state.holdblock[3][3][3] = 65; }
  setnextblock();
  setnextblock();
}

function chooseBaseBlockIndex() {
  let b1;
  let b2;
  let b3;
  let b4;
  let b5;
  switch (state.level) {
    case 1:  b1=10; b2=30; b3=60; b4=100; b5=100; break;
    case 2:  b1=6;  b2=20; b3=40; b4=98;  b5=100; break;
    case 3:  b1=4;  b2=10; b3=30; b4=95;  b5=100; break;
    case 4:  b1=3;  b2=8;  b3=34; b4=93;  b5=99;  break;
    case 5: case 6:   b1=3;  b2=7;  b3=32; b4=90;  b5=99;  break;
    case 7: case 8:   b1=2;  b2=6;  b3=31; b4=88;  b5=99;  break;
    case 9: case 10: case 11:  b1=2;  b2=5;  b3=30; b4=86;  b5=98;  break;
    case 12: case 13: case 14: case 15:  b1=2;  b2=5;  b3=29; b4=84;  b5=98;  break;
    default: b1=2;  b2=5;  b3=29; b4=82;  b5=98;  break;
  }
  if (state.monoonly) {
    b1 = 100;
    b2 = 100;
    b3 = 100;
    b4 = 100;
    state.monoonly -= 1;
  }
  if (state.simplify2 > 0) {
    state.simplify2 -= 1;
    return randInt(4);
  }
  if (state.pentaForce > 0) {
    state.pentaForce -= 1;
    // giant: no block under 5 cells; 5-cell and 6+ cell blocks keep their natural weights of this level (enforced: 6+ cells weigh 5x)
    const _pw = b5 - b4, _hw = (100 - b5) * (state.pentaEnf ? 5 : 1);
    if (_hw > 0 && randInt(_pw + _hw) < _hw) return hexaPlusIndex();
    return 12 + randInt(29); // penta+ (index 12-40)
  }
  let t = randInt(100);
  if (t < b1) t = 0;
  else if (t < b2) t = 1;
  else if (t < b3) t = 2 + randInt(2);
  else if (t < b4) t = 4 + randInt(8);
  else if (t < b5) t = 12 + randInt(29);
  else return hexaPlusIndex();
  return t;
}

function hexaPlusIndex() {
  if (randInt(2)) {
    createNewBlock();
    return 56;
  }
  return 41 + randInt(15);
}

function applySpecialAging() {
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 26; z += 1) {
        const value = state.blk[x][y][z];
        if (120 <= value && value < 123) {
          state.blk[x][y][z] += 1;
        } else if (value === 123) {
          if (window.__ev) window.__ev.boom++;
          const _tbR = state.reinforce > 0 ? 2 : 1;
          for (let x2 = x - _tbR; x2 <= x + _tbR; x2 += 1) {
            for (let y2 = y - _tbR; y2 <= y + _tbR; y2 += 1) {
              for (let z2 = z - _tbR; z2 <= z + _tbR; z2 += 1) {
                if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && z2 >= 0 && z2 < 26) {
                  state.blk[x2][y2][z2] = randInt(4) !== 0 ? 98 : 0;
                }
              }
            }
          }
        } else if (value === 32) {
          for (let x2 = x - 1; x2 <= x + 1; x2 += 1) {
            for (let y2 = y - 1; y2 <= y + 1; y2 += 1) {
              for (let z2 = z - 1; z2 <= z + 1; z2 += 1) {
                if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && z2 >= 0 && z2 < 26) {
                  state.blk[x2][y2][z2] = 0;
                }
              }
            }
          }
        }
      }
    }
  }
}

function assignCellFromProbability(baseIndex, x, y, z) {
  const raw = state.rawblock[baseIndex][x][y][z];
  if (raw === 0) {
    return 0;
  }
  if (!itemsEnabled) return raw;
  let u = (randInt(16384) + randInt(16384) * 16384) % 1000000;
  if (u < 100) return 116;    // 2-: 0.01%
  if (u < 400) return 117;    // 2+: 0.03%
  if (u < 700) return 118;    // 범위삭제: 0.03%
  if (u < 720) return 119;    // 전체삭제: 0.002%
  if (u < 1520) return 104;   // 모노전용: 0.08%
  if (u < 4020) return 120;   // 시한폭탄0: 0.25%
  if (u < 5270) return 121;   // 시한폭탄1: 0.125%
  if (u < 6120) return 122;   // 시한폭탄2: 0.085%
  if (u < 6520) return 123;   // 시한폭탄3: 0.04%
  if (u < 6570) return 124;   // 3-: 0.005%
  if (u < 7370) return 125;   // 1+: 0.08%
  if (u < 7620) return 91;    // 회전봉인: 0.025%
  if (u < 7720) return 102;   // 상단삭제: 0.01%
  if (u < 7920) return 126;   // 횡렬삭제: 0.02%
  if (u < 8120) return 105;   // 종렬삭제: 0.02%
  if (u < 8420) return 127;   // 폭탄변환: 0.03%
  if (u < 8520) return 17;    // 폭탄블록5개: 0.01%
  if (u < 8720) return 20;    // 빈공간삭제: 0.02%
  if (u < 9520) return 21;    // 소형화: 0.08%
  if (u < 10320) return 22;   // 대형화: 0.08%
  if (u < 10570) return 16;   // 시야봉인: 0.025%
  if (u < 10770) return 11;   // 장애물: 0.02%
  if (u < 11020) return 2;    // 은폐: 0.025%
  if (u < 12020) return 8;    // 속도증가: 0.1%
  if (u < 13020) return 9;    // 속도감소: 0.1%
  if (u < 13270) return 10;   // 홀드봉인: 0.025%
  if (u < 14270) return 5;    // 아이템제거: 0.1%
  if (u < 14520) return 6;    // 예측차단: 0.025%
  if (u < 14820) return 204;  // 강화: 0.03%
  if (u < 24820) return (BATTLE && randInt(16) !== 0) ? raw : 4;    // 득점강화: ~1% (battle mode: 1/16 of that; the block is a steal-items item there)
  if (u < 25120) return 200;  // 거울상: 0.03%
  if (u < 25420) return 19;   // 지그재그: 0.03%
  if (u < 25720) return 18;   // 구멍: 0.03%
  if (baseIndex === 0) {
    const _mr = randInt(100);
    if (_mr < 10) return 1; // selfdestruct 10%
    if (_mr < 20) {
      if (state.reinforce > 0) { state._rfUpgrade = 30; return raw; }
      state.nexthb = 1; return 30;
    }
    if (_mr < 60) {
      if (state.reinforce > 0) { state._rfUpgrade = 31; return raw; }
      return 31;
    }
  }
  if (state.monoonly || (state.simplify2 > 0 && baseIndex === 0)) return 12 + randInt(4);
  if (u > 20000 && u < 60000 && getHour() === 0 && getMinute() === 0) {
    const du = u - 20000;
    const bonus = [
      [4900, 116], [14700, 117], [14700, 118], [499, 119], [14700, 104],
      [171500, 120], [49000, 121], [34300, 122], [14700, 123], [1497, 124],
      [39200, 125], [12250, 91], [4900, 102], [9800, 126], [9800, 105],
      [4900, 127], [9800, 1], [12250, 2], [49000, 5], [12250, 6], [40000, 4],
      [4900, 19], [4900, 18],
    ];
    const dp = getDateP();
    const entry = bonus[dp] || bonus[20];
    return du < entry[0] ? entry[1] : raw;
  }
  return raw;
}

function setnextblock(high) {   // high: the block just locked reaches above the ceiling (see stickblock)
  window.__pieceSeq = (window.__pieceSeq || 0) + 1;
  [state.nextblock, state.nowblock] = [state.nowblock, state.nextblock];
  [state.nexthb, state.nowhb] = [state.nowhb, state.nexthb];
  state.nexthb = 0;
  applySpecialAging();

  const baseIndex = chooseBaseBlockIndex();
  const raw = state.rawblock[baseIndex];
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) {
    const src = raw[x][y], dst = state.nextblock[x][y];
    for (let z = 0; z < 7; z++) dst[z] = src[z] === 0 ? 0 : assignCellFromProbability(baseIndex, x, y, z);   // (an empty cell draws no random number)
  }

  // simplify2: special block assignment
  if (state.simplify2 > 0) {
    let _cellCount = 0;
    for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) if (state.nextblock[x][y][z] !== 0) _cellCount++;
    const _sr = randInt(100);
    if (_sr < 40) {
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) if (state.nextblock[x][y][z] !== 0) state.nextblock[x][y][z] = 31;
      state.nexthb = 0;
    } else if (_sr < 50) {
      const _sv = randInt(2) === 0 ? 30 : 1;
      if (_sv === 30) state.nexthb = 1;
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) if (state.nextblock[x][y][z] !== 0) state.nextblock[x][y][z] = _sv;
    }
  }
  // Reinforce upgrade: mono pierce/cancel → 2-3 cell pierce/cancel
  if (state._rfUpgrade) {
    const _rfCode = state._rfUpgrade;
    state._rfUpgrade = 0;
    // Replace mono with a 2-3 cell block (rawblock index 2 or 3)
    const _rfIdx = 2 + randInt(2);
    if (state.rawblock && _rfIdx < state.rawblock.length) {
      clear3d(state.nextblock, 0);
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) {
        if (state.rawblock[_rfIdx][x][y][z] !== 0) state.nextblock[x][y][z] = _rfCode;
      }
      if (_rfCode === 30) state.nexthb = 1;
      else state.nexthb = 0;
    }
  }

  // bombnext: force bomb(s) into the piece
  if (state.bombnext > 0) {
    const cells = [];
    for (let x = 0; x < 7; x++)
      for (let y = 0; y < 7; y++)
        for (let z = 0; z < 7; z++)
          if (state.nextblock[x][y][z] !== 0) cells.push([x, y, z]);
    if (cells.length > 0) {
      const bombTypes = [120, 121, 122, 123, 127];
      const bombCount = cells.length >= 5 ? 2 : 1;
      const used = new Set();
      for (let b = 0; b < bombCount && b < cells.length; b++) {
        let bi;
        do { bi = randInt(cells.length); } while (used.has(bi));
        used.add(bi);
        const [bx, by, bz] = cells[bi];
        state.nextblock[bx][by][bz] = bombTypes[randInt(bombTypes.length)];
      }
      state.bombnext -= 1;
    }
  }

  state.nextblock._mono = 0;
  if (BATTLE && _bq.length) { battleMakeMono(state.nextblock); state.nextblock._mono = _bq.shift(); }   // battle mode: the block after a position item is a plain single cube of its own

  state.blockpos[0] = 0;
  state.blockpos[1] = 0;
  state.blockpos[2] = 19;   // the next block is turned above everything: a block just locked may still stand where the new one enters

  [state.nextblock, state.nowblock] = [state.nowblock, state.nextblock];
  // (rotate without redrawing the previews: rotate2() below makes them for the final orientation)
  const i = randInt(4);
  const j = randInt(4);
  const k = randInt(4);
  for (let a = 0; a < i; a += 1) rotate(0, 1, true);
  for (let a = 0; a < j; a += 1) rotate(1, 1, true);
  for (let a = 0; a < k; a += 1) rotate(2, 1, true);
  [state.nextblock, state.nowblock] = [state.nowblock, state.nextblock];

  state.blockpos[2] = 14;
  rotate2();
  return high ? 1 : move(0, 0);   // (it must not touch a block that is still in its way)
}

// The rotation previews: rbt[plane][dir] = nowblock turned once that way. b[2] (the work box) is left holding the last one.
const PREVIEW_TURNS = [
  [0, 0, (x, y, z) => [y, 6 - x, z]],
  [0, 1, (x, y, z) => [6 - y, x, z]],
  [1, 0, (x, y, z) => [x, z, 6 - y]],
  [1, 1, (x, y, z) => [x, 6 - z, y]],
  [2, 0, (x, y, z) => [z, y, 6 - x]],
  [2, 1, (x, y, z) => [6 - z, y, x]],
];
function rotate2() {
  const cells = pieceCells(state.nowblock), dst = state.b[2];
  for (let t = 0; t < PREVIEW_TURNS.length; t++) {
    const [plane, dir, turn] = PREVIEW_TURNS[t];
    const out = state.rbt[plane][dir], last = t === PREVIEW_TURNS.length - 1;
    clear3d(out, 0);
    if (last) clear3d(dst, 0);
    for (let i = 0; i < cells.length; i += 3) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2];
      const value = state.nowblock[x][y][z], p = turn(x, y, z);
      out[p[0]][p[1]][p[2]] = value;
      if (last) dst[p[0]][p[1]][p[2]] = value;
    }
  }
}

function _com3d(blk, cells = pieceCells(blk)) {
  const n = cells.length / 3;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < cells.length; i += 3) { sx += cells[i]; sy += cells[i + 1]; sz += cells[i + 2]; }
  return n ? [Math.round(sx / n), Math.round(sy / n), Math.round(sz / n)] : [3, 3, 3];
}

function _checkRotated3d(temp, dx, dy, dz, cells = pieceCells(temp)) {
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2];
    const bx = x + state.blockpos[0] + dx;
    const by = y + state.blockpos[1] + dy;
    const bz = z + state.blockpos[2] + dz;
    if (bx < 0 || bx > 6 || by < 0 || by > 6 || bz < 0 || bz > 25) return false;
    const v = state.blk[bx][by][bz];
    if (v !== 0 && v !== 31) return false;
  }
  return true;
}

function _applyRotated3d(temp) {
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) {
    const src = temp[x][y], dst = state.nowblock[x][y];
    for (let z = 0; z < 7; z++) {
      dst[z] = src[z];
      if (dst[z] !== 0 && state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]] === 31) {
        dst[z] = 0;
        state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]] = 0;
      }
    }
  }
}

// noPreview: the caller redraws the previews itself afterwards (rotate2)
function rotate(pos, deg, noPreview) {
  if (state.spinlock !== 0) return 0;
  if ((deg & 3) === 0) return 0;

  // Compute center of mass before rotation
  const cells = pieceCells(state.nowblock);
  const [cx, cy, cz] = _com3d(state.nowblock, cells);

  const temp = state.b[2];
  clear3d(temp, 0);
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2];
    const value = state.nowblock[x][y][z];
    if (pos === 0) {
      if ((deg & 3) === 1) temp[6 - y][x][z] = value;
      else if ((deg & 3) === 2) temp[6 - y][6 - x][z] = value;
      else temp[y][6 - x][z] = value;
    } else if (pos === 1) {
      if ((deg & 3) === 1) temp[x][6 - z][y] = value;
      else if ((deg & 3) === 2) temp[x][6 - z][6 - y] = value;
      else temp[x][z][6 - y] = value;
    } else if ((deg & 3) === 1) {
      temp[6 - z][y][x] = value;
    } else if ((deg & 3) === 2) {
      temp[6 - z][y][6 - x] = value;
    } else {
      temp[z][y][6 - x] = value;
    }
  }

  // Compute center of mass after rotation, compensate drift
  const turned = pieceCells(temp);
  const [nx, ny, nz] = _com3d(temp, turned);
  const comDx = cx - nx, comDy = cy - ny, comDz = cz - nz;
  if (comDx !== 0 || comDy !== 0 || comDz !== 0) {
    // Shift temp to preserve center of mass
    let canShift = true;
    const values = [];
    for (let i = 0; i < turned.length; i += 3) {
      values.push(temp[turned[i]][turned[i + 1]][turned[i + 2]]);
      const tx = turned[i] + comDx, ty = turned[i + 1] + comDy, tz = turned[i + 2] + comDz;
      if (tx < 0 || tx >= 7 || ty < 0 || ty >= 7 || tz < 0 || tz >= 7) canShift = false;
    }
    if (canShift) {
      clear3d(temp, 0);
      for (let i = 0, n = 0; i < turned.length; i += 3, n++) temp[turned[i] + comDx][turned[i + 1] + comDy][turned[i + 2] + comDz] = values[n];
    }
  }

  // Try basic rotation
  const target = comDx !== 0 || comDy !== 0 || comDz !== 0 ? pieceCells(temp) : turned;   // (shifted: list it again)
  if (_checkRotated3d(temp, 0, 0, 0, target)) {
    _applyRotated3d(temp);
    if (!noPreview) rotate2();
    return 0;
  }

  // Wall kick: try offsets (3D: 18 directions = ±1 on each axis + diagonals)
  const kicks = [
    [1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,-1],
    [1,1,0],[1,-1,0],[-1,1,0],[-1,-1,0],
    [1,0,-1],[-1,0,-1],[0,1,-1],[0,-1,-1],
    [2,0,0],[-2,0,0],[0,2,0],[0,-2,0],[0,0,-2],
  ];
  for (const [kx, ky, kz] of kicks) {
    if (_checkRotated3d(temp, kx, ky, kz, target)) {
      state.blockpos[0] += kx;
      state.blockpos[1] += ky;
      state.blockpos[2] += kz;
      _applyRotated3d(temp);
      if (!noPreview) rotate2();
      return 0;
    }
  }

  return 1;
}

// Resolve interactions in a column array (bottom to top)
// pierce(30): destroys normal below, mutual destruction with pierce/cancel
// cancel(31): mutual destruction with non-cancel (not cancel-cancel)
function resolveColumn(col) {
  const result = [];
  for (let k = 0; k < col.length; k++) {
    result.push(col[k]);
    let changed = true;
    while (changed && result.length >= 2) {
      changed = false;
      const top = result[result.length - 1];
      const below = result[result.length - 2];
      const topIs30 = (top & 255) === 30, topIs31 = (top & 255) === 31;
      const belowIs30 = (below & 255) === 30, belowIs31 = (below & 255) === 31;
      const topSpecial = topIs30 || topIs31, belowSpecial = belowIs30 || belowIs31;
      if (topIs30 && !belowSpecial) {
        // pierce above normal: destroy normal, pierce stays
        result.splice(result.length - 2, 1);
        changed = true;
      } else if (topIs30 && belowIs30) {
        // pierce + pierce: both destroyed
        result.pop(); result.pop();
        changed = true;
      } else if ((topIs30 && belowIs31) || (topIs31 && belowIs30)) {
        // pierce + cancel: both destroyed
        result.pop(); result.pop();
        changed = true;
      } else if ((topIs31 && !belowSpecial) || (!topSpecial && belowIs31)) {
        // cancel + non-cancel: both destroyed
        result.pop(); result.pop();
        changed = true;
      }
    }
  }
  return result;
}

// The occupied cells of a piece box as [x, y, z, x, y, z, ...] in x, y, z order. The loops over a piece walk this list instead of all 343
// cells of the box (the computer player hard-drops hundreds of candidate pieces per decision).
function pieceCells(blk) {
  const cells = [];
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) {
    const row = blk[x][y];
    for (let z = 0; z < 7; z++) if (row[z] !== 0) cells.push(x, y, z);
  }
  return cells;
}

function move(pos, deg) {
  let cells = pieceCells(state.nowblock);
  // Pre-check: if ANY cell hard-stops, reject move without cancellation
  if (state.nowhb === 0) {
    const _tp = [state.blockpos[0], state.blockpos[1], state.blockpos[2]];
    _tp[pos] += deg;
    for (let i = 0; i < cells.length; i += 3) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2];
      const bx = x + _tp[0], by = y + _tp[1], bz = z + _tp[2];
      if (bx < 0 || bx > 6 || by < 0 || by > 6 || bz < 0 || bz > 25) return 1;
      const cell = state.blk[bx][by][bz];
      const myVal = state.nowblock[x][y][z];
      if ((cell === 31 && myVal !== 31) || (myVal === 31 && cell !== 0 && cell !== 31)) continue;
      if (cell !== 0) return 1;
    }
  }
  else if (state.nowhb === 1) {
    // Pierce pre-check: only floor/boundary is hard stop
    const _tp = [state.blockpos[0], state.blockpos[1], state.blockpos[2]];
    _tp[pos] += deg;
    for (let i = 0; i < cells.length; i += 3) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2];
      const bx = x + _tp[0], by = y + _tp[1], bz = z + _tp[2];
      if (bx < 0 || bx > 6 || by < 0 || by > 6 || bz < 0 || bz > 25) return 1;
    }
  }

  for (;;) {
    let restart = false;
    state.blockpostmp[0] = state.blockpos[0];
    state.blockpostmp[1] = state.blockpos[1];
    state.blockpostmp[2] = state.blockpos[2];
    state.blockpostmp[pos] += deg;

    for (let i = 0; i < cells.length; i += 3) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2];
      const bx = x + state.blockpostmp[0];
      const by = y + state.blockpostmp[1];
      const bz = z + state.blockpostmp[2];
      if (bx < 0 || bx > 6 || by < 0 || by > 6) return 1;
      if (bz < 0) {
        return 1;
      }
      if (bz > 25) return 1;

      const cell = state.blk[bx][by][bz];
      if (state.nowhb === 0) {
        if (cell === 31 && state.nowblock[x][y][z] !== 31) {
          state.blk[bx][by][bz] = 0;
          state.nowblock[x][y][z] = 0;
          let hasAny = false;
          for (let x2 = 0; x2 < 7 && !hasAny; x2 += 1) {
            for (let y2 = 0; y2 < 7 && !hasAny; y2 += 1) {
              for (let z2 = 0; z2 < 7; z2 += 1) {
                if (state.nowblock[x2][y2][z2] !== 0) {
                  hasAny = true;
                  break;
                }
              }
            }
          }
          if (!hasAny) setnextblock();
          state.score += 40;
          restart = true;
          break;
        }
        if (state.nowblock[x][y][z] === 31 && cell !== 0 && cell !== 31) {
          // cancel cell of falling block hits normal block: mutual destruction
          state.blk[bx][by][bz] = 0;
          state.nowblock[x][y][z] = 0;
          let hasAny2 = false;
          for (let x2 = 0; x2 < 7 && !hasAny2; x2 += 1) for (let y2 = 0; y2 < 7 && !hasAny2; y2 += 1) for (let z2 = 0; z2 < 7; z2 += 1) { if (state.nowblock[x2][y2][z2] !== 0) { hasAny2 = true; break; } }
          if (!hasAny2) setnextblock();
          state.score += 40;
          restart = true;
          break;
        }
        if (cell) return 1;
      } else if (state.nowhb === 1) {
        if (cell === 31 || cell === 30) {
          state.blk[bx][by][bz] = 0;
          state.nowblock[x][y][z] = 0;
          let hasAny3 = false;
          for (let x2 = 0; x2 < 7 && !hasAny3; x2 += 1) for (let y2 = 0; y2 < 7 && !hasAny3; y2 += 1) for (let z2 = 0; z2 < 7; z2 += 1) { if (state.nowblock[x2][y2][z2] !== 0) { hasAny3 = true; break; } }
          if (!hasAny3) setnextblock();
          state.score += 40;
          restart = true;
          break;
        }
        state.blk[bx][by][bz] = 0;
      }
        }

    if (restart) {
      cells = pieceCells(state.nowblock);   // cells were destroyed (or the next piece came)
      continue;
    }

    state.blockpos[0] = state.blockpostmp[0];
    state.blockpos[1] = state.blockpostmp[1];
    state.blockpos[2] = state.blockpostmp[2];
    return 0;
  }
}

// effect of ONE item cell (code) at (x, y, z); cells.tline collects the +/- line items. Shared by line clears and by battle-mode slots.
function applyItemCell(code, x, y, z, cells) {
  const _enf = state.reinforce > 0;
    if (code === 116) { cells.tline -= _enf ? 4 : 2; state.blk[x][y][z] = 256; }
    else if (code === 117) { cells.tline += _enf ? 4 : 2; state.blk[x][y][z] = 256; }
    else if (code === 118) {
      state.blk[x][y][z] = 256;
      const _rdR = _enf ? 2 : 1;
      for (let x2 = x - _rdR; x2 <= x + _rdR; x2 += 1) {
        for (let y2 = y - _rdR; y2 <= y + _rdR; y2 += 1) {
          if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7) {
            for (let z2 = 0; z2 < 26; z2 += 1) state.blk[x2][y2][z2] |= 256;
          }
        }
      }
    } else if (code === 119) {
      clear3d(state.blk, 0);
      state._ovf = false;   // an empty board has room
      return 'reset';
    } else if (code === 104) { state.simplify2 = 0; state.pentaForce = 0; state.monoonly += _enf ? 22 : 11; state.blk[x][y][z] = 256; }
    else if (code === 124) { cells.tline -= _enf ? 6 : 3; state.blk[x][y][z] = 256; }
    else if (code === 125) { cells.tline += _enf ? 2 : 1; state.blk[x][y][z] = 256; }
    else if (code === 91) { state.spinlock += _enf ? 20 : 10; state.blk[x][y][z] = 256; }
    else if (code === 8) { state.speedup += _enf ? 20 : 10; state.speedupMul = _enf ? 0.2 : 0.4; state.blk[x][y][z] = 256; }
    else if (code === 9) { state.speeddown += _enf ? 20 : 10; state.speeddownMul = _enf ? 5.0 : 2.5; state.blk[x][y][z] = 256; }
    else if (code === 10) { state.holdlock += _enf ? 30 : 15; state.blk[x][y][z] = 256; }
    else if (code === 16) { state.blindboard = now() + (_enf ? 20000 : 10000); state.blk[x][y][z] = 256; }
    else if (code === 17) { state.bombnext += _enf ? 12 : 6; state.blk[x][y][z] = 256; }
    else if (code === 20) { state.compactPending = true; state.blk[x][y][z] = 256; }
    else if (code === 21) { state.monoonly = 0; state.pentaForce = 0; state.simplify2 += _enf ? 18 : 9; state.blk[x][y][z] = 256; }
    else if (code === 22) { state.monoonly = 0; state.simplify2 = 0; state.pentaForce += _enf ? 18 : 9; state.pentaEnf = !!_enf; state.blk[x][y][z] = 256; }
    else if (code === 2) { state.hideblock += _enf ? 20 : 10; state.blk[x][y][z] = 256; }
    else if (code === 6) { state.hidenext += _enf ? 40 : 20; state.blk[x][y][z] = 256; }
    else if (code === 5) {
      if (_enf) {
        let _minVal = Infinity;
        for (let x2 = 0; x2 < 7; x2 += 1) {
          for (let y2 = 0; y2 < 7; y2 += 1) {
            for (let z2 = 0; z2 < 26; z2 += 1) {
              const _v = state.blk[x2][y2][z2];
              if (_v !== 0 && _v !== 256) { const _cv = 33 + (_v % 31); if (_cv < _minVal) _minVal = _cv; }
            }
          }
        }
        if (_minVal !== Infinity) {
          for (let x2 = 0; x2 < 7; x2 += 1) {
            for (let y2 = 0; y2 < 7; y2 += 1) {
              for (let z2 = 0; z2 < 26; z2 += 1) {
                if (state.blk[x2][y2][z2] !== 0 && state.blk[x2][y2][z2] !== 256) {
                  state.blk[x2][y2][z2] = _minVal;
                }
              }
            }
          }
        }
      } else {
        for (let x2 = 0; x2 < 7; x2 += 1) {
          for (let y2 = 0; y2 < 7; y2 += 1) {
            for (let z2 = 0; z2 < 26; z2 += 1) {
              if (state.blk[x2][y2][z2] !== 0 && state.blk[x2][y2][z2] !== 256) {
                state.blk[x2][y2][z2] = 33 + (state.blk[x2][y2][z2] % 31);
              }
            }
          }
        }
      }
      state.blk[x][y][z] = 256;
    } else if (code === 204) {
      state.reinforce = state.reinforce > 0 ? 1e9 : 20;   // eaten again while enforced: lasts until the game ends
      state.blk[x][y][z] = 256;
    } else if (code === 4) { if (!BATTLE) state.score2x += _enf ? 2 : 1; state.blk[x][y][z] = 256; }   // battle mode: no score effect (used on the opponent it steals the items in its slots)
    // code 200 (mirror) handled by pre-scan above
    else if (code === 11) {
      state.blk[x][y][z] = 256;
      let count2 = 0;
      for (let i = 0; i < 50; i += 1) {
        const rx = randInt(6);
        const ry = randInt(6);
        const rz = randInt(6);
        if (
          state.blk[rx][ry][rz] === 0 &&
          state.blk[rx + 1][ry][rz] === 0 &&
          state.blk[rx][ry + 1][rz] === 0 &&
          state.blk[rx][ry][rz + 1] === 0
        ) {
          count2 += 1;
          state.blk[rx][ry][rz] = 103;
        }
        if (count2 === (_enf ? 5 : 3)) break;
      }
    } else if (code === 102) {
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = 0; y2 < 7; y2 += 1) {
          for (let z2 = z; z2 < 26; z2 += 1) state.blk[x2][y2][z2] = 256;
        }
      }
    } else if (code === 105) {
      state.blk[x][y][z] = 256;
      const _cdRange = _enf ? 2 : 1;
      for (let x2 = x - _cdRange; x2 <= x + _cdRange; x2 += 1) {
        if (x2 >= 0 && x2 < 7) {
          for (let y2 = 0; y2 < 7; y2 += 1) {
            for (let z2 = 0; z2 < 26; z2 += 1) state.blk[x2][y2][z2] |= 256;
          }
        }
      }
    } else if (code === 126) {
      state.blk[x][y][z] = 256;
      const _rdRange = _enf ? 2 : 1;
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = y - _rdRange; y2 <= y + _rdRange; y2 += 1) {
          if (y2 >= 0 && y2 < 7) {
            for (let z2 = 0; z2 < 26; z2 += 1) state.blk[x2][y2][z2] |= 256;
          }
        }
      }
    } else if (code === 127) {
      const _bcRate = state.reinforce > 0 ? 50 : 20;
      state.blk[x][y][z] |= 256;
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = 0; y2 < 7; y2 += 1) {
          for (let z2 = 0; z2 < 26; z2 += 1) {
            if ((state.blk[x2][y2][z2] & 255) !== 0 && randInt(100) < _bcRate) {
              state.blk[x2][y2][z2] = (state.blk[x2][y2][z2] & 256) + 120 + randInt(4);
            }
          }
        }
      }
    } else if (code === 18) {
      // Hole: remove 30% of all blocks
      state.blk[x][y][z] |= 256;
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = 0; y2 < 7; y2 += 1) {
          for (let z2 = 0; z2 < 26; z2 += 1) {
            if ((state.blk[x2][y2][z2] & 255) !== 0 && randInt(100) < (_enf ? 60 : 30)) {
              state.blk[x2][y2][z2] = state.blk[x2][y2][z2] & 256;
            }
          }
        }
      }
    } else if (code === 19) {
      // Zigzag: shuffle blocks within each z-layer (or all z when enforced)
      state.blk[x][y][z] |= 256;
      if (_enf) {
        // Enforced: shuffle across all z-levels up to max occupied z
        let _maxZ = 0;
        for (let z2 = 0; z2 < 26; z2++) for (let x2 = 0; x2 < 7; x2++) for (let y2 = 0; y2 < 7; y2++) {
          if ((state.blk[x2][y2][z2] & 255) !== 0 && z2 > _maxZ) _maxZ = z2;
        }
        const vals = [];
        const positions = [];
        for (let z2 = 0; z2 <= _maxZ; z2++) {
          for (let x2 = 0; x2 < 7; x2++) {
            for (let y2 = 0; y2 < 7; y2++) {
              const v = state.blk[x2][y2][z2] & 255;
              if (v !== 0) { vals.push(v); positions.push([x2, y2, z2]); }
            }
          }
        }
        // Collect ALL positions (0 to maxZ) for redistribution
        const allPos = [];
        for (let z2 = 0; z2 <= _maxZ; z2++) for (let x2 = 0; x2 < 7; x2++) for (let y2 = 0; y2 < 7; y2++) allPos.push([x2, y2, z2]);
        // Clear occupied cells
        for (const [px, py, pz] of positions) state.blk[px][py][pz] = state.blk[px][py][pz] & 256;
        // Shuffle all positions, pick first vals.length for placement
        for (let i = allPos.length - 1; i > 0; i--) { const j = randInt(i + 1); [allPos[i], allPos[j]] = [allPos[j], allPos[i]]; }
        for (let i = 0; i < vals.length; i++) {
          const [px, py, pz] = allPos[i];
          state.blk[px][py][pz] = (state.blk[px][py][pz] & 256) + vals[i];
        }
      } else {
        for (let z2 = 0; z2 < 26; z2 += 1) {
          const vals = [];
          const positions = [];
          for (let x2 = 0; x2 < 7; x2 += 1) {
            for (let y2 = 0; y2 < 7; y2 += 1) {
              const v = state.blk[x2][y2][z2] & 255;
              if (v !== 0) vals.push(v);
              positions.push([x2, y2]);
            }
          }
          for (const [px, py] of positions) {
            state.blk[px][py][z2] = state.blk[px][py][z2] & 256;
          }
          for (let i = positions.length - 1; i > 0; i--) {
            const j = randInt(i + 1);
            [positions[i], positions[j]] = [positions[j], positions[i]];
          }
          for (let i = 0; i < vals.length; i++) {
            const [px, py] = positions[i];
            state.blk[px][py][z2] = (state.blk[px][py][z2] & 256) + vals[i];
          }
        }
      }
    } else {
      state.blk[x][y][z] |= 256;
    }
  return '';
}

// the cells of every line removeline() checks (at any height), built once
const LINES_X = Array.from({ length: 7 }, (_, x) => Array.from({ length: 7 }, (_, y) => [x, y]));
const LINES_Y = Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => [x, y]));

function processLine(cells, z, coords) {
  let tline2 = 0;
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i], v = state.blk[c[0]][c[1]][z];
    if (v === 0) return 0;
    if (v < 256) tline2 += 1;
  }
  let filled = tline2 ? 1 : 0;
  // Pre-scan for mirror (code 200) before processing - early returns might skip it
  let _mirrorFlag = false;
  for (const [x2, y2] of coords) {
    if ((state.blk[x2][y2][z] & 255) === 200 && BATTLE && PolyBattle.store(200)) { state.blk[x2][y2][z] = 256; }
    else if ((state.blk[x2][y2][z] & 255) === 200) { _mirrorFlag = true; state.blk[x2][y2][z] = (state.blk[x2][y2][z] & 256); }
  }
  for (const [x, y] of coords) {
    const code = state.blk[x][y][z] & 255;
    if (window.__ev) window.__evTrig(code);
    if (BATTLE && PolyBattle.store(code)) { state.blk[x][y][z] = 256; continue; }   // battle mode: the item goes into a slot instead
    if (applyItemCell(code, x, y, z, cells) === 'reset') return { hardReset: true, filled };
  }
  if (_mirrorFlag) {
    for (let z2 = 0; z2 < 26; z2++) {
      for (let y2 = 0; y2 < 7; y2++) {
        for (let i = 0; i < 3; i++) {
          const tmp = state.blk[i][y2][z2];
          state.blk[i][y2][z2] = state.blk[6-i][y2][z2];
          state.blk[6-i][y2][z2] = tmp;
        }
      }
    }
  }
  return { filled };
}

// board clean-up after item effects: remove marked cells, +/- lines (cells.tline), gap clear. Returns the extra lines made by the gap clear.
function settleBoard(cells) {
  var compactLines = 0;
  if (cells.tline < 0) {
    for (let z = 0; z < -cells.tline; z += 1) {
      for (let x = 0; x < 7; x += 1) {
        for (let y = 0; y < 7; y += 1) state.blk[x][y][z] = 256;
      }
    }
    cells.tline = 0;
  }

  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      let t = 0;
      for (let z = 0; z < 26; z += 1) {
        if (state.blk[x][y][z] < 256) {
          state.blk[x][y][t] = state.blk[x][y][z];
          t += 1;
        }
      }
      for (; t < 26; t += 1) state.blk[x][y][t] = 0;
    }
  }

  if (cells.tline > 0) {
    if (window.__ev) window.__ev.garb += cells.tline;
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let z = 25 - cells.tline; z > -1; z -= 1) {
          state.blk[x][y][z + cells.tline] = state.blk[x][y][z];
        }
        for (let t = 0; t < cells.tline; t += 1) {
          state.blk[x][y][t] = randInt(2) !== 0 ? 103 : 0;
          if (x % 7 === (y + t) % 7) state.blk[x][y][t] = 0;
        }
      }
    }
    if (noRoom()) state._ovf = true;   // the stack reaches above the ceiling: dead, unless the lines still to be cleared bring it down
  }

  // 빈공간삭제: compact all (x,y) columns along z, then count extra filled lines
  if (state.compactPending) {
    state.compactPending = false;
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        const col = [];
        for (let z = 0; z < 26; z++) { if (state.blk[x][y][z] !== 0) col.push(state.blk[x][y][z]); }
        const resolved = resolveColumn(col);
        for (let z = 0; z < 26; z++) { state.blk[x][y][z] = z < resolved.length ? resolved[z] : 0; }
      }
    }
    // Count and remove filled lines (x-rows and y-rows at each z)
    compactLines = 0;
    for (let z = 0; z < 26; z++) {
      // Check x-rows
      for (let x = 0; x < 7; x++) {
        let full = true;
        for (let y = 0; y < 7; y++) { if (state.blk[x][y][z] === 0) { full = false; break; } }
        if (full) { for (let y = 0; y < 7; y++) state.blk[x][y][z] = 0; compactLines++; }
      }
      // Check y-rows
      for (let y = 0; y < 7; y++) {
        let full = true;
        for (let x = 0; x < 7; x++) { if (state.blk[x][y][z] === 0) { full = false; break; } }
        if (full) { for (let x = 0; x < 7; x++) state.blk[x][y][z] = 0; compactLines++; }
      }
    }
    if (compactLines > 0) {
      // Re-compact with resolve
      for (let x = 0; x < 7; x++) {
        for (let y = 0; y < 7; y++) {
          const col = [];
          for (let z = 0; z < 26; z++) { if (state.blk[x][y][z] !== 0) col.push(state.blk[x][y][z]); }
          const resolved = resolveColumn(col);
          for (let z = 0; z < 26; z++) { state.blk[x][y][z] = z < resolved.length ? resolved[z] : 0; }
        }
      }
      state.lines += compactLines;
      state.score += 20 * compactLines;
      state.level = Math.floor((state.score + 600) / 800) + 1;
      if (state.level > 16) state.level = 16;
    }
  }

  return compactLines;
}

// Which heights hold anything. A line of an empty layer cannot be full (processLine returns at its first cell without doing anything), so
// removeline() skips it; it looks again after every full line, whose items can add or move cells.
function usedLayers() {
  const used = new Array(26).fill(false);
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) {
    const column = state.blk[x][y];
    for (let z = 0; z < 26; z++) if (column[z] !== 0) used[z] = true;
  }
  return used;
}

// the item timers count pieces: one tick per locked piece. The re-check after a line clear (cascade) is the same piece and does not tick.
function removeline(cascade) {
  if (!cascade) {
    if (state.spinlock > 0) state.spinlock -= 1;
    if (state.hideblock > 0) state.hideblock -= 1;
    if (state.hidenext > 0) state.hidenext -= 1;
    if (state.speedup > 0) state.speedup -= 1;
    if (state.speeddown > 0) state.speeddown -= 1;
    if (state.holdlock > 0) state.holdlock -= 1;
  }

  let filledline = 0;
  const cells = { tline: 0 };
  let used = usedLayers();

  for (let x = 0; x < 7; x += 1) {
    for (let z = 0; z < 26; z += 1) {
      if (!used[z]) continue;
      const result = processLine(cells, z, LINES_X[x]);
      if (typeof result === "object" && result.hardReset) return 0;
      if (typeof result === "object") used = usedLayers();
      filledline += result.filled || 0;
    }
  }
  for (let y = 0; y < 7; y += 1) {
    for (let z = 0; z < 26; z += 1) {
      if (!used[z]) continue;
      const result = processLine(cells, z, LINES_Y[y]);
      if (typeof result === "object" && result.hardReset) return 0;
      if (typeof result === "object") used = usedLayers();
      filledline += result.filled || 0;
    }
  }

  filledline += settleBoard(cells);

  if (filledline !== 0) filledline += removeline(true);
  if (!cascade && state._ovf) state._ovf = noRoom();   // game over? Only now, with every full line cleared
  return filledline;
}

function stickblock() {
  state.asc = 0;
  const cells = pieceCells(state.nowblock);   // the piece itself does not change below
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2];
    if (state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2] + 1] !== 0) {
      let it = 0;
      let jt = 0;
      if (z + state.blockpos[2] === 0 || state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2] - 1] !== 0) it += 1;
      if (y + state.blockpos[1] === 6 || state.blk[x + state.blockpos[0]][y + state.blockpos[1] + 1][z + state.blockpos[2]] !== 0) it += 1;
      if (y !== 6 && state.nowblock[x][y + 1][z] !== 0) jt += 1;
      if (y + state.blockpos[1] === 0 || state.blk[x + state.blockpos[0]][y + state.blockpos[1] - 1][z + state.blockpos[2]] !== 0) it += 1;
      if (y !== 0 && state.nowblock[x][y - 1][z] !== 0) jt += 1;
      if (x + state.blockpos[0] === 6 || state.blk[x + state.blockpos[0] + 1][y + state.blockpos[1]][z + state.blockpos[2]] !== 0) it += 1;
      if (x !== 6 && state.nowblock[x + 1][y][z] !== 0) jt += 1;
      if (x + state.blockpos[0] === 0 || state.blk[x + state.blockpos[0] - 1][y + state.blockpos[1]][z + state.blockpos[2]] !== 0) it += 1;
      if (x !== 0 && state.nowblock[x - 1][y][z] !== 0) jt += 1;
      if (jt < 3 && it + jt > 3) state.asc += 1;
    }
  }
  if (state.asc !== 0) state.asc -= 1;
  if (state.asc !== 0) {
    state.gt = 50 * Math.pow(4, state.asc);
    state.score += state.gt;
    state.ht = now();
  }
  let high = false;
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2];
    if (z + state.blockpos[2] > 8) high = true;   // above the ceiling: game over, unless a full line makes room for it (see noRoom)
    state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]] = state.nowblock[x][y][z];
  }
  if (window.__ev) window.__evPlaced(state.nowblock);
  // 자폭: placed immediately triggers 3x3x3 (or 5x5x5 if enforced) destruction
  const _sdR = state.reinforce > 0 ? 2 : 1;
  for (let i = 0; i < cells.length; i += 3) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2];
    if ((state.nowblock[x][y][z] & 255) === 1) {
      const bx = x + state.blockpos[0];
      const by = y + state.blockpos[1];
      const bz = z + state.blockpos[2];
      for (let x2 = bx - _sdR; x2 <= bx + _sdR; x2 += 1) {
        for (let y2 = by - _sdR; y2 <= by + _sdR; y2 += 1) {
          for (let z2 = bz - _sdR; z2 <= bz + _sdR; z2 += 1) {
            if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && z2 >= 0 && z2 < 26) {
              state.blk[x2][y2][z2] = 0;
            }
          }
        }
      }
    }
  }
  // After placing pierce block, resolve column interactions
  if (state.nowhb === 1) {
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        const col = [];
        for (let z = 0; z < 26; z++) { if (state.blk[x][y][z] !== 0) col.push(state.blk[x][y][z]); }
        const resolved = resolveColumn(col);
        for (let z = 0; z < 26; z++) { state.blk[x][y][z] = z < resolved.length ? resolved[z] : 0; }
      }
    }
  }
  if (BATTLE) battleLocked();   // delayed battle-mode items that are centred on this block
  if (high && !fullLine()) return 1;
  if (!setnextblock(high)) return 0;
  if (!fullLine()) return 1;
  state._ovf = true;   // no room yet: removeline() decides after it has cleared the full lines
  return 0;
}

// is there a full line for removeline() to clear?
function fullLine() {
  for (const line of LINES_X.concat(LINES_Y)) for (let z = 0; z < 26; z++) if (line.every(([x, y]) => state.blk[x][y][z] !== 0)) return true;
  return false;
}

// no room left: something lies above the ceiling (a new block enters higher up)
function noRoom() {
  return state.blk.some((plane) => plane.some((column) => column.some((v, z) => z > 8 && v !== 0)));
}

function calculatescore(line) {
  if (window.__ev) window.__ev.lines += line;
  if (state.reinforce > 0 && line > 0) state.reinforce = Math.max(0, state.reinforce - line);
  state.lines += line;
  if (state.score2x > 2) state.score2x = 2;
  state.score += Math.floor(20 * line * Math.sqrt(line) * Math.pow(4, state.score2x)) * Math.pow(4, state.asc);
  if (state.score > 999999999) state.score = 999999999;
  state.score2x = 0; state.asc = 0;
  state.level = Math.floor((state.score + 600) / 800) + 1;
  if (state.level > 16) state.level = 16;
}

function overflowDie() {          // no room left after the full lines were cleared, or lines were added to a stack that has no room for them: game over
  state._ovf = false;
  if (state.goverflg || state.startscreen) return false;
  gover(); initBlockState(); return true;
}
function gover() {
  state.oscore = state.score;
  saveHighScore();
  state.goverflg = 1;
}
function saveHighScore() {
  if (!window.__btOpp && !window.__battle) try {   // (battle mode records a cumulative score instead: battle.js)
    const raw = localStorage.getItem('polycube_highscore');
    if (raw) {
      let data = {};
      try { data = JSON.parse(raw) || {}; } catch (_) {}   // broken saved data is overwritten below
      const v = data.s * 51231 % 134 + data.s * 12241 % 142 + data.s * 1411 % 131 + data.s * 215 % 13 + data.s * 2;
      if (v === data.c) {
        if (data.s < state.score) {
          const ns = state.score;
          localStorage.setItem('polycube_highscore', JSON.stringify({ s: ns, c: ns * 51231 % 134 + ns * 12241 % 142 + ns * 1411 % 131 + ns * 215 % 13 + ns * 2 }));
        }
      } else {
        const ns = state.score;
        localStorage.setItem('polycube_highscore', JSON.stringify({ s: ns, c: ns * 51231 % 134 + ns * 12241 % 142 + ns * 1411 % 131 + ns * 215 % 13 + ns * 2 }));
      }
    } else {
      const ns = state.score;
      localStorage.setItem('polycube_highscore', JSON.stringify({ s: ns, c: ns * 51231 % 134 + ns * 12241 % 142 + ns * 1411 % 131 + ns * 215 % 13 + ns * 2 }));
    }
  } catch (_) {}
}
// the page goes away in the middle of a game (closed or hidden, other theme, items switched): the score so far counts for the record
function keepHighScore() { if (state.score > 0) saveHighScore(); }
window.addEventListener('pagehide', keepHighScore);
if (document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepHighScore(); });

function loadHighScore() {
  try {
    const raw = localStorage.getItem('polycube_highscore');
    if (raw) {
      const data = JSON.parse(raw);
      const v = data.s * 51231 % 134 + data.s * 12241 % 142 + data.s * 1411 % 131 + data.s * 215 % 13 + data.s * 2;
      if (v === data.c) state.oh = data.s;
    }
  } catch (_) {}
}

function tryHoldSwap() {
  if (state.hidenext !== 0) return;
  if (state.holdlock !== 0) return;
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 7; z += 1) {
        if (state.holdblock[x][y][z] !== 0) {
          if (x + state.blockpos[0] < 0 || x + state.blockpos[0] > 6) return;
          if (y + state.blockpos[1] < 0 || y + state.blockpos[1] > 6) return;
          if (z + state.blockpos[2] < 0) return;
          const _hc = state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]];
          if (_hc !== 0) { if (state.holdhb === 1 && _hc !== 31 && _hc !== 30) continue; return; }
        }
      }
    }
  }
  [state.holdblock, state.nowblock] = [state.nowblock, state.holdblock];
  [state.holdhb, state.nowhb] = [state.nowhb, state.holdhb];
  // Pierce: immediately destroy overlapping board cells
  if (state.nowhb === 1) {
    for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) {
      if (state.nowblock[x][y][z] === 0) continue;
      const bx = x + state.blockpos[0], by = y + state.blockpos[1], bz = z + state.blockpos[2];
      if (bx >= 0 && bx <= 6 && by >= 0 && by <= 6 && bz >= 0 && bz <= 25 && state.blk[bx][by][bz] !== 0) {
        state.blk[bx][by][bz] = 0;
      }
    }
  }
  rotate2();
}

function clickbutton(x, y, held = false) {
  x /= 0.96;
  y /= 0.96;
  const onPad = (x - 0.45) * (x - 0.45) + (y + 1.095) * (y + 1.095) < 0.09;
  if (held && !onPad) return 0;   // only the direction pad repeats while held: drop / hold / pause / menu buttons act once per press
  if (state.goverflg === 1 && -0.25 < x && x < 0.25 && -0.31 > y && y > -0.46) {
    if (BATTLE) { PolyBattle.replay(() => { state.goverflg = 0; }); return 0; }   // waits until the opponent has restarted too
    state.goverflg = 0;
    return 0;
  }
  if (state.goverflg === 1 && -0.25 < x && x < 0.25 && -0.51 > y && y > -0.66) {
    if (BATTLE && !PolyBattle.canLeave()) return 0;                                  // not while the opponent is still playing
    state.goverflg = 0;
    state.startscreen = 1;
    state.about = 0;
    return 0;
  }
  if (state.startscreen === 1 && state.about === 0 && -0.25 < x && x < 0.25 && -0.31 > y && y > -0.46) {
    pressStart();
    return 0;
  }
  if (state.startscreen === 1 && -0.25 < x && x < 0.25 && -0.51 > y && y > -0.66) {
    state.about = (state.about + 1) % 10;
    return 0;
  }
  if (state.startscreen === 1 && state.about !== 0) {
    state.about = (state.about + 1) % 10;
    return 0;
  }
  const pauseHit = !BATTLE && 0.6 > x && x > 0.3 && 1.35 > y && y > 1.05;
  if (state.startscreen || state.goverflg || (state.pause && !pauseHit)) return -0.60 > y ? 0 : 1;   // the game buttons are not on screen: they do nothing
  if ((x - 0.5) * (x - 0.5) + (y + 0.325) * (y + 0.475) < 0.03) {
    state.floorz = (state.floorz + 1) % 7;
    return 2;
  }
  if (onPad) {
    if ((x - 0.45) * (x - 0.45) + (y + 1.095) * (y + 1.095) < 0.006) { state.vkspace2 = true; return 0; }
    let deg = Math.atan2(y + 1.095, x - 0.45) - state.r1o;
    while (deg < -PI) deg += 2 * PI;
    while (deg > PI) deg -= 2 * PI;
    if (-3 * PI / 4 < deg && deg <= -PI / 4) {
      if (!state.pause) move(1, 1);
    } else if (-PI / 4 < deg && deg <= PI / 4) {
      if (!state.pause) move(0, 1);
    } else if (PI / 4 < deg && deg <= 3 * PI / 4) {
      if (!state.pause) move(1, -1);
    } else if (!state.pause) {
      move(0, -1);
    }
    return 0;
  }
  if (-0.285 < x && x < -0.095 && -1.295 < y && y < -1.105) { rotate(0, -1); return 2; }
  if (-0.285 < x && x < -0.095 && -1.085 < y && y < -0.895) { rotate(0, 1); return 2; }
  if (-0.495 < x && x < -0.305 && -1.295 < y && y < -1.105) { rotate(1, -1); return 2; }
  if (-0.495 < x && x < -0.305 && -1.085 < y && y < -0.895) { rotate(1, 1); return 2; }
  if (-0.705 < x && x < -0.505 && -1.295 < y && y < -1.105) { rotate(2, -1); return 2; }
  if (-0.705 < x && x < -0.505 && -1.085 < y && y < -0.895) { rotate(2, 1); return 2; }
  if (0.13 > x && x > -0.07 && -1.30 < y && y < -1.10) {
    // Hard drop
    const _hb = state.nowblock;
    while (!move(2, -1)) { if (state.nowblock !== _hb) break; }
    if (state.nowblock !== _hb) { state.timestamp = now(); return 0; }
    if (stickblock()) { gover(); initBlockState(); return 0; }
    calculatescore(removeline()); if (state._ovf) overflowDie();
    state.timestamp = now();
    return 0;
  }
  if (0.13 > x && x > -0.07 && -1.10 < y && y < -0.80) { tryHoldSwap(); return 0; }
  if (pauseHit) {
    if (state.pause && state._pauseStart && state.blindboard > 0) {
      state.blindboard += now() - state._pauseStart; state._pauseStart = 0;
    }
    state.pause = !state.pause;
    if (state.pause) state._pauseStart = now();
    return 0;
  }
  if (-0.60 > y) return 0;
  return 1;
}

function handleTouches() {
  const t0 = touchs[0];
  const t1 = touchs[1];
  if (t0.flag !== 0 && t1.flag !== 0) {
    if (t0.y > -0.6 && t1.y > -0.6 && t0.flag === 2 && t1.flag === 2) {
      const dist = Math.hypot(t0.x - t1.x, t0.y - t1.y);
      const odist = Math.hypot(t0.oldx - t1.oldx, t0.oldy - t1.oldy);
      zoom(1000 * (dist - odist), (t0.y + t1.y) / 2);
    }
    t0.flag = t0.flag === 1 ? 2 : t0.flag === 3 ? 0 : t0.flag;
    t1.flag = t1.flag === 1 ? 2 : t1.flag === 3 ? 0 : t1.flag;
    return;
  }
  if (t0.flag === 1) {
    state.otp = now();
    state.ft = 1;
    state._lastBtnType = clickbutton(t0.x, t0.y);
    if (state._lastBtnType) {
      if (t0.y > -0.65) {
        state.ci = 0;
        state.tts = true;
        state.bi = now();
      }
    } else {
      state.tts = false;
    }
    t0.flag = 2;
    state.ul = 3;
  } else if (t0.flag === 3) {
    if (state.tts) {
      state.tts = false;
      state.ci = now() - state.bi;
    } else {
      state.vkspace2 = false;
      state.ci = 0;
    }
    t0.flag = 0;
  } else if (t0.flag === 2) {
    if (state._lastBtnType !== 2) {
      const elapsed = now() - state.otp;
      if ((state.ul > 0 && elapsed > 170) || (state.ul === 0 && elapsed > 50)) {
        state.otp = now();
        if (state.ul > 0) state.ul = 0;
        else clickbutton(t0.x, t0.y, true);
      }
    }
    if (state.ft > 0) state.ft += 1;
    if (state.ft === 6) state.ft = 0;
    if (state.tts) state.upd = true;
  }
}

function updateFallingLogic() {
  let fallInterval = 6000 / (Math.min(state.level, 12) / 3 + 5);
  if (state.speedup > 0) fallInterval *= state.speedupMul;
  if (state.speeddown > 0) fallInterval *= state.speeddownMul;
  if (state.vkspace2) fallInterval *= 0.05; // soft drop: 20× speed (Tetris guideline)
  if (state.timestamp + fallInterval < now()) {
    if (move(2, -1)) {
      if (stickblock()) {
        gover();
        initBlockState();
        return;
      }
      calculatescore(removeline()); if (state._ovf) overflowDie();
    }
    state.timestamp = now();
  }
  if (now() - state.ht > 500) state.gt = 0;
  const t0 = touchs[0];
  if (state.upd) {
    if (!state.ft) {
      if (Math.abs(t0.x - t0.oldx) < 0.2) state.wAngleY += (t0.x - t0.oldx) * 100;
      if (Math.abs(t0.y - t0.oldy) < 0.2) state.wAngleX -= (t0.y - t0.oldy) * 100;
    }
    state.upd = false;
  }
  if (state.ci > 300) {
    if (!state.ft) {
      if (Math.abs(t0.x - t0.oldx) < 0.2) state.wAngleY += (t0.x - t0.oldx) * 100;
      if (Math.abs(t0.y - t0.oldy) < 0.2) state.wAngleX -= (t0.y - t0.oldy) * 100;
    }
  }
}

function lineStrip(points, color = [1, 1, 1, 1]) {
  renderer.color4f(...color);
  renderer.begin(GL.LINE_STRIP);
  for (const p of points) renderer.vertex3f(p[0], p[1], p[2] || 0);
  renderer.end();
}

function lines(points, color = [1, 1, 1, 1]) {
  renderer.color4f(...color);
  renderer.begin(GL.LINES);
  for (const p of points) renderer.vertex3f(p[0], p[1], p[2] || 0);
  renderer.end();
}

function pointsDraw(pointsList, color = [1, 1, 1, 1]) {
  renderer.color4f(...color);
  renderer.begin(GL.POINTS);
  for (const p of pointsList) renderer.vertex3f(p[0], p[1], p[2] || 0);
  renderer.end();
}

function drawPolylines(polylines, color = [1, 1, 1, 1]) {
  for (const points of polylines) {
    lineStrip(points, color);
  }
}

function drawLinesList(pairs, color = [1, 1, 1, 1]) {
  for (const pair of pairs) {
    lines(pair, color);
  }
}

function drawDigitAt(x, y, scale, digit, color = [1, 1, 1, 1]) {
  const s = scale;
  const p = (px, py) => [x + px * s, y + py * s, 0];
  switch (digit) {
    case "0":
      lineStrip([p(1, 0), p(0, 0), p(0, -2), p(1, -2), p(1, 0)], color);
      break;
    case "1":
      lineStrip([p(0.5, 0), p(0.5, -2)], color);
      break;
    case "2":
      lineStrip([p(0, 0), p(1, 0), p(1, -1), p(0, -1), p(0, -2), p(1, -2)], color);
      break;
    case "3":
      lineStrip([p(0, 0), p(1, 0), p(1, -1), p(0, -1), p(1, -1), p(1, -2), p(0, -2)], color);
      break;
    case "4":
      lineStrip([p(0, 0), p(0, -1), p(1, -1), p(1, 0), p(1, -2)], color);
      break;
    case "5":
      lineStrip([p(1, 0), p(0, 0), p(0, -1), p(1, -1), p(1, -2), p(0, -2)], color);
      break;
    case "6":
      lineStrip([p(1, 0), p(0, 0), p(0, -2), p(1, -2), p(1, -1), p(0, -1)], color);
      break;
    case "7":
      lineStrip([p(0, -1), p(0, 0), p(1, 0), p(1, -2)], color);
      break;
    case "8":
      lineStrip([p(0, 0), p(0, -2), p(1, -2), p(1, 0), p(0, 0), p(0, -1), p(1, -1)], color);
      break;
    case "9":
      lineStrip([p(1, -1), p(0, -1), p(0, 0), p(1, 0), p(1, -2), p(0, -2)], color);
      break;
    default:
      break;
  }
}

function drawDigitString(originX, originY, scale, text, count, color = [1, 1, 1, 1]) {
  const str = String(text);
  // C++ ilog alignment: ilog(x) = 9 - floor(log10(x)), offset = floor(ilog/2)
  const num = parseInt(str, 10) || 0;
  const ilog = str[0] === '-' ? count - (str.length - 1) : count - Math.floor(Math.log10(num > 0 ? num : 1));
  const offset = Math.floor(ilog / 2);
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (/\d/.test(ch)) {
      drawDigitAt(originX + (12 + 2 * (i + offset)) * scale, originY, scale, ch, color);
    } else if (ch === "-") {
      // Draw - sign (the battle total may be negative)
      const px = originX + (12.5 + 2 * (i + offset)) * scale;
      const py = originY - scale;
      lines([[px - scale * 0.5, py, 0], [px + scale * 0.5, py, 0]], color);
    } else if (ch === "+") {
      // Draw + sign
      const px = originX + (12.5 + 2 * (i + offset)) * scale;
      const py = originY - scale;
      lines([[px - scale * 0.5, py, 0], [px + scale * 0.5, py, 0], [px, py - scale * 0.5, 0], [px, py + scale * 0.5, 0]], color);
    }
  }
}

function drawLetterAt(x, y, scale, letter, color = [1, 1, 1, 1]) {
  const s = scale;
  const p = (px, py) => [x + px * s, y + py * s, 0];
  switch (letter) {
    case "a":
      lineStrip([p(0, -1), p(0.5, 1), p(1, -1)], color);
      lines([p(0.25, 0), p(0.75, 0)], color);
      break;
    case "b":
      lineStrip([p(0, 1), p(0, -1), p(0.7, -1), p(1, -0.5), p(0.7, 0), p(1, 0.5), p(0.7, 1), p(0, 1)], color);
      lines([p(0, 0), p(0.7, 0)], color);
      break;
    case "c":
      lineStrip([p(1, 1), p(0, 1), p(0, -1), p(1, -1)], color);
      break;
    case "e":
      lineStrip([p(1, 1), p(0, 1), p(0, -1), p(1, -1)], color);
      lines([p(0, 0), p(1, 0)], color);
      break;
    case "g":
      lineStrip([p(1, 1), p(0, 1), p(0, -1), p(1, -1), p(1, 0), p(0.5, 0)], color);
      break;
    case "i":
      lines([p(0, 1), p(1, 1)], color);
      lines([p(0.5, 1), p(0.5, -1)], color);
      lines([p(0, -1), p(1, -1)], color);
      break;
    case "l":
      lineStrip([p(0, 1), p(0, -1), p(1, -1)], color);
      break;
    case "m":
      lineStrip([p(0, -1), p(0, 1), p(0.5, -1), p(1, 1), p(1, -1)], color);
      break;
    case "n":
      lineStrip([p(0, -1), p(0, 1), p(1, -1), p(1, 1)], color);
      break;
    case "o":
      lineStrip([p(1, 1), p(0, 1), p(0, -1), p(1, -1), p(1, 1)], color);
      break;
    case "p":
      lineStrip([p(0, -1), p(0, 1), p(1, 1), p(1, 0), p(0, 0)], color);
      break;
    case "r":
      lineStrip([p(0, -1), p(0, 1), p(1, 1), p(1, 0), p(0, 0), p(1, -1)], color);
      break;
    case "s":
      lineStrip([p(1, 1), p(0, 1), p(0, 0), p(1, 0), p(1, -1), p(0, -1)], color);
      break;
    case "t":
      lines([p(0, 1), p(1, 1)], color);
      lines([p(0.5, 1), p(0.5, -1)], color);
      break;
    case "u":
      lineStrip([p(0, 1), p(0, -1), p(1, -1), p(1, 1)], color);
      break;
    case "v":
      lineStrip([p(0, 1), p(0.5, -1), p(1, 1)], color);
      break;
    case "y":
      lineStrip([p(0, 1), p(0.5, 0.4), p(1, 1)], color);
      lines([p(0.5, 0.4), p(0.5, -1)], color);
      break;
    default:
      break;
  }
}

function drawWord(originX, originY, scale, text, color = [1, 1, 1, 1], spacing = 2) {
  let x = originX;
  for (const ch of text) {
    if (ch === " ") {
      x += spacing * scale;
      continue;
    }
    drawLetterAt(x, originY, scale, ch.toLowerCase(), color);
    x += spacing * scale;
  }
}

function drawGraphOverlay() {
  const c = [1, 1, 1, 1];
  renderer.pushMatrix();
  renderer.translatef(-0.1, 0.4, 0);
  drawPolylines([
    [[17 * 0.03, -2 * 0.03, 0], [16 * 0.03, -2 * 0.03, 0], [16 * 0.03, -3 * 0.03, 0], [17 * 0.03, -3 * 0.03, 0], [17 * 0.03, -4 * 0.03, 0], [16 * 0.03, -4 * 0.03, 0]],
    [[19 * 0.03, -2 * 0.03, 0], [18 * 0.03, -2 * 0.03, 0], [18 * 0.03, -4 * 0.03, 0], [19 * 0.03, -4 * 0.03, 0]],
    [[21 * 0.03, -2 * 0.03, 0], [20 * 0.03, -2 * 0.03, 0], [20 * 0.03, -4 * 0.03, 0], [21 * 0.03, -4 * 0.03, 0], [21 * 0.03, -2 * 0.03, 0]],
    [[22 * 0.03, -4 * 0.03, 0], [22 * 0.03, -2 * 0.03, 0], [23 * 0.03, -2 * 0.03, 0], [23 * 0.03, -3 * 0.03, 0], [22 * 0.03, -3 * 0.03, 0], [22.5 * 0.03, -3 * 0.03, 0], [23 * 0.03, -4 * 0.03, 0]],
    [[25 * 0.03, -2 * 0.03, 0], [24 * 0.03, -2 * 0.03, 0], [24 * 0.03, -3 * 0.03, 0], [25 * 0.03, -3 * 0.03, 0], [24 * 0.03, -3 * 0.03, 0], [24 * 0.03, -4 * 0.03, 0], [25 * 0.03, -4 * 0.03, 0]],
    [[16 * 0.03, 5 * 0.03, 0], [16 * 0.03, 3 * 0.03, 0], [17 * 0.03, 3 * 0.03, 0]],
    [[20 * 0.03, 3 * 0.03, 0], [20 * 0.03, 5 * 0.03, 0], [21 * 0.03, 3 * 0.03, 0], [21 * 0.03, 5 * 0.03, 0]],
    [[23 * 0.03, 3 * 0.03, 0], [22 * 0.03, 3 * 0.03, 0], [22 * 0.03, 5 * 0.03, 0], [23 * 0.03, 5 * 0.03, 0]],
    [[25 * 0.03, 5 * 0.03, 0], [24 * 0.03, 5 * 0.03, 0], [24 * 0.03, 4 * 0.03, 0], [25 * 0.03, 4 * 0.03, 0], [25 * 0.03, 3 * 0.03, 0], [24 * 0.03, 3 * 0.03, 0]],
  ], c);
  drawLinesList([
    [[18 * 0.03, 5 * 0.03, 0], [19 * 0.03, 5 * 0.03, 0]],
    [[18.5 * 0.03, 5 * 0.03, 0], [18.5 * 0.03, 3 * 0.03, 0]],
    [[18 * 0.03, 3 * 0.03, 0], [19 * 0.03, 3 * 0.03, 0]],
    [[22 * 0.03, 4 * 0.03, 0], [23 * 0.03, 4 * 0.03, 0]],
  ], c);
  pointsDraw([[26 * 0.03, -2.5 * 0.03, 0], [26 * 0.03, -3.5 * 0.03, 0], [26 * 0.03, 5 * 0.03, 0], [26 * 0.03, 3 * 0.03, 0]], c);
  drawDigitString(2 * 0.03, 2 * 0.03, 0.03, String(state.lines % 10000000), 7, [0, 1, 1, 1]);
  if (state.hidenext === 0) {
    drawPolylines([
      [[16 * 0.03, 24 * 0.03, 0], [16 * 0.03, 26 * 0.03, 0], [17 * 0.03, 24 * 0.03, 0], [17 * 0.03, 26 * 0.03, 0]],
      [[19 * 0.03, 24 * 0.03, 0], [18 * 0.03, 24 * 0.03, 0], [18 * 0.03, 26 * 0.03, 0], [19 * 0.03, 26 * 0.03, 0]],
    ], c);
    drawLinesList([
      [[19 * 0.03, 25 * 0.03, 0], [18 * 0.03, 25 * 0.03, 0]],
      [[21 * 0.03, 26 * 0.03, 0], [20 * 0.03, 24 * 0.03, 0]],
      [[21 * 0.03, 24 * 0.03, 0], [20 * 0.03, 26 * 0.03, 0]],
      [[22 * 0.03, 26 * 0.03, 0], [23 * 0.03, 26 * 0.03, 0]],
      [[22.5 * 0.03, 24 * 0.03, 0], [22.5 * 0.03, 26 * 0.03, 0]],
    ], c);
    pointsDraw([[24 * 0.03, 25.5 * 0.03, 0], [24 * 0.03, 24.5 * 0.03, 0]], c);
  }
  if (state.gt) {
    drawDigitString(0, -5 * 0.03, 0.03, "+" + String(Math.floor(state.gt) % 1000000000), 9, [0, 1, 1, 1]);
  } else {
    drawDigitString(0, -5 * 0.03, 0.03, String(state.score % 1000000000), 9, [0, 1, 1, 1]);
  }
  // Level label "lv" and digits (inline, no gap, below score)
  drawPolylines([
    [[16*0.03, -8*0.03, 0], [16*0.03, -10*0.03, 0], [17*0.03, -10*0.03, 0]],
    [[18*0.03, -8*0.03, 0], [18.5*0.03, -10*0.03, 0], [19*0.03, -8*0.03, 0]],
  ], c);
  drawDigitString(8 * 0.03, -8 * 0.03, 0.03, String(state.level), 2, [0, 1, 1, 1]);
  // Highscore label "highscore:" and digits (C++ graph() lines 4254-4445)
  if (BATTLE) {   // battle mode: the cumulative score instead of the high score
    drawWord(16 * 0.03, 11 * 0.03, 0.03, 'total', c);
    pointsDraw([[26*0.03,11.5*0.03,0],[26*0.03,10.5*0.03,0]], c);
  } else {
  drawPolylines([
    [[12*0.03,11*0.03,0],[13*0.03,11*0.03,0]],
  ], c);
  drawLinesList([
    [[12*0.03,10*0.03,0],[12*0.03,12*0.03,0]],
    [[13*0.03,10*0.03,0],[13*0.03,12*0.03,0]],
    [[14*0.03,10*0.03,0],[15*0.03,10*0.03,0]],
    [[14*0.03,12*0.03,0],[15*0.03,12*0.03,0]],
    [[14.5*0.03,10*0.03,0],[14.5*0.03,12*0.03,0]],
  ], c);
  drawPolylines([
    [[17*0.03,12*0.03,0],[16*0.03,12*0.03,0],[16*0.03,10*0.03,0],[17*0.03,10*0.03,0],[17*0.03,11*0.03,0],[16.5*0.03,11*0.03,0]],
    [[18*0.03,11*0.03,0],[19*0.03,11*0.03,0]],
  ], c);
  drawLinesList([
    [[18*0.03,10*0.03,0],[18*0.03,12*0.03,0]],
    [[19*0.03,10*0.03,0],[19*0.03,12*0.03,0]],
  ], c);
  drawPolylines([
    [[21*0.03,12*0.03,0],[20*0.03,12*0.03,0],[20*0.03,11*0.03,0],[21*0.03,11*0.03,0],[21*0.03,10*0.03,0],[20*0.03,10*0.03,0]],
    [[23*0.03,12*0.03,0],[22*0.03,12*0.03,0],[22*0.03,10*0.03,0],[23*0.03,10*0.03,0]],
    [[25*0.03,12*0.03,0],[24*0.03,12*0.03,0],[24*0.03,10*0.03,0],[25*0.03,10*0.03,0],[25*0.03,12*0.03,0]],
    [[26*0.03,10*0.03,0],[26*0.03,12*0.03,0],[27*0.03,12*0.03,0],[27*0.03,11*0.03,0],[26*0.03,11*0.03,0],[26.5*0.03,11*0.03,0],[27*0.03,10*0.03,0]],
    [[29*0.03,12*0.03,0],[28*0.03,12*0.03,0],[28*0.03,11*0.03,0],[29*0.03,11*0.03,0],[28*0.03,11*0.03,0],[28*0.03,10*0.03,0],[29*0.03,10*0.03,0]],
  ], c);
  pointsDraw([[30*0.03,11.5*0.03,0],[30*0.03,10.5*0.03,0]], c);
  }
  drawDigitString(0, 9 * 0.03, 0.03, String((BATTLE && window.PolyBattle ? PolyBattle.total : state.oh) % 1000000000), 9, c);
  // Top-down minimap
  renderer.pushMatrix();
  renderer.translatef(0.6, -0.75, 0);
  renderer.rotatef(state.r1o * TR, 0, 0, 1);
  renderer.scalef(0.8, 0.8, 0.8);
  for (let x = 0; x < 7; x++) {
    for (let y = 0; y < 7; y++) {
      for (let z = 25; z >= state.floorz; z--) {
        let value = state.blk[x][y][z] & 255;
        const bx = x - state.blockpos[0];
        const by = y - state.blockpos[1];
        const bz = z - state.blockpos[2];
        let failing = false;
        if (bx >= 0 && bx < 7 && by >= 0 && by < 7 && bz >= 0 && bz < 7 && (state.nowblock[bx][by][bz] & 255) !== 0) {
          value = state.nowblock[bx][by][bz] & 255;
          failing = true;
        }
        if (value !== 0) {
          let pic = value & 127;
          pic ^= 64;
          const R = pic >> 4;
          const G = (pic >> 2) & 3;
          const B = pic & 3;
          const _hi = (value & 255) > 127;
          renderer.color3f(_hi ? Math.min(1, (R+1.2)/4.8*0.7+0.12) : (R+1.2)/4.8, (G+1.2)/4.4*(_hi?0.6:1), (B+1.2)/4.4*(_hi?0.6:1));
          renderer.begin(GL.TRIANGLE_FAN);
          renderer.vertex3f((x - 3.5) * 0.06, -(y - 3.5) * 0.06, 0);
          renderer.vertex3f((x - 2.5) * 0.06, -(y - 3.5) * 0.06, 0);
          renderer.vertex3f((x - 2.5) * 0.06, -(y - 2.5) * 0.06, 0);
          renderer.vertex3f((x - 3.5) * 0.06, -(y - 2.5) * 0.06, 0);
          renderer.end();
          break;
        }
      }
    }
  }
  renderer.color3f(1, 1, 1);
  for (let i = -3.5; i <= 3.5; i++) {
    renderer.begin(GL.LINES);
    renderer.vertex3f(-3.5 * 0.06, i * 0.06, 0);
    renderer.vertex3f(3.5 * 0.06, i * 0.06, 0);
    renderer.end();
  }
  for (let i = -3.5; i <= 3.5; i++) {
    renderer.begin(GL.LINES);
    renderer.vertex3f(i * 0.06, -3.5 * 0.06, 0);
    renderer.vertex3f(i * 0.06, 3.5 * 0.06, 0);
    renderer.end();
  }
  renderer.popMatrix();
  drawNextPreview();
  renderer.popMatrix();
}

function drawGameOverScorePanel() {
  const c = [0, 1, 1, 1];
  const str = String(state.oscore % 1000000000), W = 1.3 + 0.2 * (str.length - 1);     // "SCORE:" + the digits close behind it, the pair centred whatever the number of digits
  renderer.pushMatrix();
  renderer.translatef(0.05 - W / 2 - 1.6, 0.5, 0);
  drawPolylines([
    [[17 * 0.1, -2 * 0.1, 0], [16 * 0.1, -2 * 0.1, 0], [16 * 0.1, -3 * 0.1, 0], [17 * 0.1, -3 * 0.1, 0], [17 * 0.1, -4 * 0.1, 0], [16 * 0.1, -4 * 0.1, 0]],
    [[19 * 0.1, -2 * 0.1, 0], [18 * 0.1, -2 * 0.1, 0], [18 * 0.1, -4 * 0.1, 0], [19 * 0.1, -4 * 0.1, 0]],
    [[21 * 0.1, -2 * 0.1, 0], [20 * 0.1, -2 * 0.1, 0], [20 * 0.1, -4 * 0.1, 0], [21 * 0.1, -4 * 0.1, 0], [21 * 0.1, -2 * 0.1, 0]],
    [[22 * 0.1, -4 * 0.1, 0], [22 * 0.1, -2 * 0.1, 0], [23 * 0.1, -2 * 0.1, 0], [23 * 0.1, -3 * 0.1, 0], [22 * 0.1, -3 * 0.1, 0], [22.5 * 0.1, -3 * 0.1, 0], [23 * 0.1, -4 * 0.1, 0]],
    [[25 * 0.1, -2 * 0.1, 0], [24 * 0.1, -2 * 0.1, 0], [24 * 0.1, -3 * 0.1, 0], [25 * 0.1, -3 * 0.1, 0], [24 * 0.1, -3 * 0.1, 0], [24 * 0.1, -4 * 0.1, 0], [25 * 0.1, -4 * 0.1, 0]],
  ], c);
  pointsDraw([[26 * 0.1, -2.5 * 0.1, 0], [26 * 0.1, -3.5 * 0.1, 0]], c);
  for (let i = 0; i < str.length; i += 1) drawDigitAt(2.8 + 0.2 * i, -0.2, 0.1, str[i], c);
  renderer.popMatrix();
}

function drawControlOverlay() {
  updateControlOrientation();
  renderer.pushMatrix();
  renderer.translatef(-0.45, -1.2, 0);
  if (state.spinlock === 0) {
    drawPolylines([
      [[0.115, -0.095, 1], [0.305, -0.095, 1], [0.305, 0.095, 1], [0.115, 0.095, 1], [0.115, -0.095, 1]],
      [[0.115, 0.115, 1], [0.305, 0.115, 1], [0.305, 0.305, 1], [0.115, 0.305, 1], [0.115, 0.115, 1]],
      [[-0.095, -0.095, 1], [0.095, -0.095, 1], [0.095, 0.095, 1], [-0.095, 0.095, 1], [-0.095, -0.095, 1]],
      [[-0.095, 0.115, 1], [0.095, 0.115, 1], [0.095, 0.305, 1], [-0.095, 0.305, 1], [-0.095, 0.115, 1]],
      [[-0.115, -0.095, 1], [-0.305, -0.095, 1], [-0.305, 0.095, 1], [-0.115, 0.095, 1], [-0.115, -0.095, 1]],
      [[-0.115, 0.115, 1], [-0.305, 0.115, 1], [-0.305, 0.305, 1], [-0.115, 0.305, 1], [-0.115, 0.115, 1]],
    ], [0, 1, 1, 1]);
    // Draw block previews inside rotation buttons
    const rbtPositions = [
      [0, 0, 0.210, 0],      // rbt[0][0] -> button at (0.115..0.305, -0.095..0.095)
      [0, 1, 0.210, 0.210],  // rbt[0][1] -> button at (0.115..0.305, 0.115..0.305)
      [1, 0, 0, 0],          // rbt[1][0] -> button at (-0.095..0.095, -0.095..0.095)
      [1, 1, 0, 0.210],      // rbt[1][1] -> button at (-0.095..0.095, 0.115..0.305)
      [2, 0, -0.210, 0],     // rbt[2][0] -> button at (-0.305..-0.115, -0.095..0.095)
      [2, 1, -0.210, 0.210], // rbt[2][1] -> button at (-0.305..-0.115, 0.115..0.305)
    ];
    for (const [axis, dir, tx, ty] of rbtPositions) {
      renderer.pushMatrix();
      renderer.translatef(tx, ty, 0);
      renderer.rotatef(state.wAngleX, 1, 0, 0);
      renderer.rotatef(state.wAngleY, 0, 1, 0);
      renderer.rotatef(state.wAngleZ, 0, 0, 1);
      for (let x = 0; x < 7; x++) {
        for (let y = 0; y < 7; y++) {
          for (let z = 0; z < 7; z++) {
            const value = state.rbt[axis][dir][x][y][z];
            if (!value) continue;
            drawBlockVisual(x, y, z + 1.5, value, 0.02, false);
          }
        }
      }
      renderer.popMatrix();
    }
  }
  if (state.hidenext === 0) {
    drawPolylines([
      [[0.390, 0.120, 1], [0.570, 0.120, 1], [0.570, 0.300, 1], [0.390, 0.300, 1], [0.390, 0.120, 1]],
    ], [1, 0, 1, 1]);
  }
  renderer.popMatrix();
  drawHoldPreview();

  renderer.pushMatrix();
  renderer.translatef(0.5, -1.125, 0);
  renderer.rotatef(state.r1o * TR, 0, 0, 1);
  renderer.scalef(1.3, 1.3, 1.3);
  drawPolylines([
    [[0.46 - 0.375, -0.99 + 0.925, 1], [0.59 - 0.375, -0.99 + 0.925, 1], [0.59 - 0.375, -0.86 + 0.925, 1], [0.46 - 0.375, -0.86 + 0.925, 1], [0.46 - 0.375, -0.99 + 0.925, 1]],
    [[0.16 - 0.375, -0.99 + 0.925, 1], [0.29 - 0.375, -0.99 + 0.925, 1], [0.29 - 0.375, -0.86 + 0.925, 1], [0.16 - 0.375, -0.86 + 0.925, 1], [0.16 - 0.375, -0.99 + 0.925, 1]],
    [[0.31 - 0.375, -1.01 + 0.925, 1], [0.44 - 0.375, -1.01 + 0.925, 1], [0.44 - 0.375, -1.14 + 0.925, 1], [0.31 - 0.375, -1.14 + 0.925, 1], [0.31 - 0.375, -1.01 + 0.925, 1]],
    [[0.31 - 0.375, -0.84 + 0.925, 1], [0.44 - 0.375, -0.84 + 0.925, 1], [0.44 - 0.375, -0.71 + 0.925, 1], [0.31 - 0.375, -0.71 + 0.925, 1], [0.31 - 0.375, -0.84 + 0.925, 1]],
    [[0.355 - 0.375, -0.795 + 0.925, 1], [0.375 - 0.375, -0.775 + 0.925, 1], [0.395 - 0.375, -0.795 + 0.925, 1]],
    [[0.355 - 0.375, -1.055 + 0.925, 1], [0.375 - 0.375, -1.075 + 0.925, 1], [0.395 - 0.375, -1.055 + 0.925, 1]],
    [[0.225 - 0.375, -0.945 + 0.925, 1], [0.205 - 0.375, -0.925 + 0.925, 1], [0.225 - 0.375, -0.905 + 0.925, 1]],
    [[0.525 - 0.375, -0.945 + 0.925, 1], [0.545 - 0.375, -0.925 + 0.925, 1], [0.525 - 0.375, -0.905 + 0.925, 1]],
  ], [1, 1, 0, 1]);
  // D-pad center: soft drop (white square)
  drawPolylines([
    [[-0.065, -0.065, 1], [0.065, -0.065, 1], [0.065, 0.065, 1], [-0.065, 0.065, 1], [-0.065, -0.065, 1]],
  ], [1, 1, 1, 1]);
  renderer.popMatrix();
  // Soft drop V caret at D-pad center (not rotated)
  drawPolylines([
    [[0.46, -1.10, 1], [0.50, -1.15, 1], [0.54, -1.10, 1]],
  ], [1, 1, 1, 1]);

  // Hard drop button (white rectangle + ▼▼ stacked)
  drawPolylines([
    [[0.13, -1.10, 1], [-0.07, -1.10, 1], [-0.07, -1.30, 1], [0.13, -1.30, 1], [0.13, -1.10, 1]],
    [[-0.01, -1.16, 1], [0.03, -1.20, 1], [0.07, -1.16, 1]],
    [[-0.01, -1.20, 1], [0.03, -1.24, 1], [0.07, -1.20, 1]],
  ], [1, 1, 1, 1]);

  if (!BATTLE) {   // no pause button in battle mode
  renderer.pushMatrix();
  renderer.translatef(-0.015, -0.03, 0);
  renderer.scalef(1.2, 1.2, 1.2);
  drawPolylines([
    [[0.4, 1.20, 0], [0.415, 1.20, 0], [0.415, 1.27, 0], [0.4, 1.27, 0], [0.4, 1.20, 0]],
    [[0.43, 1.20, 0], [0.445, 1.20, 0], [0.445, 1.27, 0], [0.43, 1.27, 0], [0.43, 1.20, 0]],
    [[0.3475, 1.16, 0], [0.4975, 1.16, 0], [0.4975, 1.31, 0], [0.3475, 1.31, 0], [0.3475, 1.16, 0]],
  ], [1, 1, 1, 1]);
  renderer.popMatrix();
  }
}

function fillQuad(a, b, c, d, color = [1, 1, 1, 0.35]) {
  renderer.color4f(...color);
  renderer.begin(GL.TRIANGLE_FAN);
  renderer.vertex3f(...a);
  renderer.vertex3f(...b);
  renderer.vertex3f(...c);
  renderer.vertex3f(...d);
  renderer.end();
}

const texcoordsTiled = [0, 3, 0, 0, 3, 0, 3, 3];
function drawTexture(index, vertices, color = [1, 1, 1, 1]) {
  if (!state.textures[index]) return;
  renderer.bindTexture(state.textures[index]);
  // Use tiled UVs for background (index 1), normal UVs for others
  renderer.drawTexturedQuad(vertices, index === 1 ? texcoordsTiled : texcoords, color);
}

let _oppGray = false;   // battle mode: drawing the opponent (cells are only 1 = normal block, 2 = special block)
function decodeBlockVisual(value) {
  if (_oppGray) { const g = (value & 255) === 2 ? 0.64 : 0.42; return { pic: 1000, color: [g, g, g, 1] }; }
  let pic = value & 127;
  if ((value & 255) !== 0) pic ^= 64;
  const R = pic >> 4;
  const G = (pic >> 2) & 3;
  const B = pic & 3;
  let r = (R + 0.6) / 4.8;
  let g = (G + 0.8) / 4.4;
  let b = (B + 0.8) / 4.4;
  if ((value & 255) > 127) { r = Math.min(1, r * 0.7 + 0.12); g *= 0.6; b *= 0.6; }
  if (R === 0 && G === 0 && B === 0) {
    r = 0.02;
    g = 0.02;
    b = 0.02;
  }
  return { pic, color: [r, g, b, 1] };
}

function drawCube(cx, cy, cz, scale, color) {
  const s = scale;
  const x0 = cx - s;
  const x1 = cx + s;
  const y0 = cy - s;
  const y1 = cy + s;
  const z0 = cz - s;
  const z1 = cz + s;
  const faceColor = [color[0], color[1], color[2], 1];
  fillQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], faceColor);
  fillQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], faceColor);
  fillQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], faceColor);
  fillQuad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], faceColor);
  fillQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], faceColor);
  fillQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], faceColor);
}

function drawBlockArrayPreview(blockArray, scale) {
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 7; z += 1) {
        const value = blockArray[x][y][z];
        if (!value) continue;
        drawBlockVisual(x, y, z + 1.5, value, scale, false);
      }
    }
  }
}

function drawHoldPreview() {
  if (state.hidenext !== 0) return;
  renderer.pushMatrix();
  renderer.translatef(-0.45, -1.2, 0);
  renderer.translatef(0.480, 0.210, 0);
  renderer.rotatef(state.wAngleX, 1, 0, 0);
  renderer.rotatef(state.wAngleY, 0, 1, 0);
  renderer.rotatef(state.wAngleZ, 0, 0, 1);
  drawBlockArrayPreview(state.holdblock, 0.02);
  renderer.popMatrix();
}

function drawNextPreview() {
  if (state.hidenext !== 0) return;
  renderer.pushMatrix();
  renderer.translatef(0.6, 0.55, 0);
  renderer.rotatef(state.wAngleX, 1, 0, 0);
  renderer.rotatef(state.wAngleY, 0, 1, 0);
  renderer.rotatef(state.wAngleZ, 0, 0, 1);
  drawBlockArrayPreview(state.nextblock, 0.03);
  renderer.popMatrix();
}

function drawWireCube(cx, cy, cz, scale, color) {
  const s = scale;
  lineStrip([[cx - s, cy + s, cz + s], [cx + s, cy + s, cz + s], [cx + s, cy + s, cz - s], [cx - s, cy + s, cz - s], [cx - s, cy + s, cz + s]], color);
  lineStrip([[cx - s, cy - s, cz + s], [cx + s, cy - s, cz + s], [cx + s, cy - s, cz - s], [cx - s, cy - s, cz - s], [cx - s, cy - s, cz + s]], color);
  lineStrip([[cx + s, cy - s, cz + s], [cx + s, cy + s, cz + s], [cx + s, cy + s, cz - s], [cx + s, cy - s, cz - s], [cx + s, cy - s, cz + s]], color);
  lineStrip([[cx - s, cy - s, cz + s], [cx - s, cy + s, cz + s], [cx - s, cy + s, cz - s], [cx - s, cy - s, cz - s], [cx - s, cy - s, cz + s]], color);
  lineStrip([[cx + s, cy - s, cz + s], [cx + s, cy + s, cz + s], [cx - s, cy + s, cz + s], [cx - s, cy - s, cz + s], [cx + s, cy - s, cz + s]], color);
  lineStrip([[cx + s, cy - s, cz - s], [cx + s, cy + s, cz - s], [cx - s, cy + s, cz - s], [cx - s, cy - s, cz - s], [cx + s, cy - s, cz - s]], color);
}

function jitterColor(divR, divG, divB, fallback) {
  const r = Math.min(1, Math.random() * (16384 / divR));
  const g = Math.min(1, Math.random() * (16384 / divG));
  const b = Math.min(1, Math.random() * (16384 / divB));
  return [
    Number.isFinite(r) ? r : fallback[0],
    Number.isFinite(g) ? g : fallback[1],
    Number.isFinite(b) ? b : fallback[2],
    1,
  ];
}

function drawSpecialPic(pic, x, y, z, t, color, val) {
  const e = 1.0005 * t;
  let specialColor = color;
  if (pic === 27) {
    specialColor = jitterColor(16384, 32768, 65536, color);
  } else if (pic === 68 || pic === 70) {
    specialColor = jitterColor(65536, 16384, 65536, color);
  } else if (pic === 40) {
    specialColor = jitterColor(16384, 16384, 16384, color);
  } else if (pic === 38 || pic === 41 || pic === 52 || pic === 54 || pic === 55 || pic === 60 || pic === 62) {
    specialColor = jitterColor(65536, 65536, 16384, color);
  } else if (pic === 53 || pic === 56 || pic === 57 || pic === 58 || pic === 59 || pic === 61 || pic === 63 || pic === 65 || pic === 66 || pic === 69 || pic === 75 || pic === 94 || pic === 96) {
    specialColor = jitterColor(16384, 65536, 65536, color);
  } else if (pic === 72 || pic === 73 || pic === 74 || pic === 80 || pic === 81 || pic === 84 || pic === 85 || pic === 86 || (pic === 12 && (val & 255) > 127)) {
    specialColor = jitterColor(16384, 32768, 65536, color);
  }
  const q = (verts, alpha = 1) => fillQuad(verts[0], verts[1], verts[2], verts[3], [specialColor[0], specialColor[1], specialColor[2], alpha]);
  const lc = specialColor;
  if (pic === 27) {
    lineStrip([[0.6 * t + x, -0.6 * t + y, e + z], [0.6 * t + x, 0.6 * t + y, e + z], [-0.6 * t + x, 0.6 * t + y, e + z], [-0.6 * t + x, -0.6 * t + y, e + z], [0.2 * t + x, -0.6 * t + y, e + z], [-0.1 * t + x, -0.4 * t + y, e + z], [0.2 * t + x, -0.6 * t + y, e + z], [-0.1 * t + x, -0.8 * t + y, e + z]], lc);
    lines([[0.8 * t + x, 0.8 * t + y, e + z], [-0.8 * t + x, -0.8 * t + y, e + z], [-0.8 * t + x, 0.8 * t + y, e + z], [0.8 * t + x, -0.8 * t + y, e + z]], lc);
    lineStrip([[0.6 * t + x, -0.6 * t + y, -e + z], [0.6 * t + x, 0.6 * t + y, -e + z], [-0.6 * t + x, 0.6 * t + y, -e + z], [-0.6 * t + x, -0.6 * t + y, -e + z], [0.2 * t + x, -0.6 * t + y, -e + z], [-0.1 * t + x, -0.4 * t + y, -e + z], [0.2 * t + x, -0.6 * t + y, -e + z], [-0.1 * t + x, -0.8 * t + y, -e + z]], lc);
    lines([[0.8 * t + x, 0.8 * t + y, -e + z], [-0.8 * t + x, -0.8 * t + y, -e + z], [-0.8 * t + x, 0.8 * t + y, -e + z], [0.8 * t + x, -0.8 * t + y, -e + z]], lc);
    return true;
  }
  // pic 82 (hole): three dashes at 12, 4, 8 o'clock positions
  if (pic === 82) {
    // 12 o'clock: horizontal dash at top
    lines([[- 0.15*t+x, -0.55*t+y, e+z], [0.15*t+x, -0.55*t+y, e+z]], lc);
    // 4 o'clock: dash at lower-right (120 deg)
    lines([[0.33*t+x, 0.17*t+y, e+z], [0.48*t+x, 0.43*t+y, e+z]], lc);
    // 8 o'clock: dash at lower-left (240 deg)
    lines([[-0.48*t+x, 0.43*t+y, e+z], [-0.33*t+x, 0.17*t+y, e+z]], lc);
    // Back face
    lines([[-0.15*t+x, -0.55*t+y, -e+z], [0.15*t+x, -0.55*t+y, -e+z]], lc);
    lines([[0.33*t+x, 0.17*t+y, -e+z], [0.48*t+x, 0.43*t+y, -e+z]], lc);
    lines([[-0.48*t+x, 0.43*t+y, -e+z], [-0.33*t+x, 0.17*t+y, -e+z]], lc);
    return true;
  }
  // pic 67 (zigzag): Z letter on front and back
  if (pic === 83) {
    lineStrip([[-0.5*t+x, 0.5*t+y, e+z], [0.5*t+x, 0.5*t+y, e+z], [-0.5*t+x, -0.5*t+y, e+z], [0.5*t+x, -0.5*t+y, e+z]], lc);
    lineStrip([[-0.5*t+x, 0.5*t+y, -e+z], [0.5*t+x, 0.5*t+y, -e+z], [-0.5*t+x, -0.5*t+y, -e+z], [0.5*t+x, -0.5*t+y, -e+z]], lc);
    return true;
  }
  // pic 72 (speedup >>): double right arrows on two faces
  if (pic === 72) {
    lineStrip([[-0.5 * t + x, -0.5 * t + y, e + z], [0 + x, 0 + y, e + z], [-0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, e + z], [0.5 * t + x, 0 + y, e + z], [0 + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[-0.5 * t + x, -0.5 * t + y, -e + z], [0 + x, 0 + y, -e + z], [-0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, -e + z], [0.5 * t + x, 0 + y, -e + z], [0 + x, 0.5 * t + y, -e + z]], lc);
    return true;
  }
  // pic 73 (speeddown <<): double left arrows on two faces
  if (pic === 73) {
    lineStrip([[0.5 * t + x, -0.5 * t + y, e + z], [0 + x, 0 + y, e + z], [0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, e + z], [-0.5 * t + x, 0 + y, e + z], [0 + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[0.5 * t + x, -0.5 * t + y, -e + z], [0 + x, 0 + y, -e + z], [0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, -e + z], [-0.5 * t + x, 0 + y, -e + z], [0 + x, 0.5 * t + y, -e + z]], lc);
    return true;
  }
  // pic 74 (holdlock HX): H with X on two faces
  if (pic === 74) {
    // H shape
    lines([[-0.5 * t + x, -0.5 * t + y, e + z], [-0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lines([[-0.5 * t + x, 0 + y, e + z], [0.5 * t + x, 0 + y, e + z]], lc);
    lines([[0.5 * t + x, -0.5 * t + y, e + z], [0.5 * t + x, 0.5 * t + y, e + z]], lc);
    // X cross
    lines([[-0.3 * t + x, -0.3 * t + y, e + z], [0.3 * t + x, 0.3 * t + y, e + z], [0.3 * t + x, -0.3 * t + y, e + z], [-0.3 * t + x, 0.3 * t + y, e + z]], lc);
    // back face
    lines([[-0.5 * t + x, -0.5 * t + y, -e + z], [-0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lines([[-0.5 * t + x, 0 + y, -e + z], [0.5 * t + x, 0 + y, -e + z]], lc);
    lines([[0.5 * t + x, -0.5 * t + y, -e + z], [0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lines([[-0.3 * t + x, -0.3 * t + y, -e + z], [0.3 * t + x, 0.3 * t + y, -e + z], [0.3 * t + x, -0.3 * t + y, -e + z], [-0.3 * t + x, 0.3 * t + y, -e + z]], lc);
    return true;
  }
  // pic 80 (blindboard): horizontal eye shape with X on two faces
  if (pic === 80) {
    // Horizontal eye: top arc and bottom arc approximated with lineStrip
    const eyeTop = [], eyeBot = [];
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      const ex = (-0.7 + 1.4 * f) * t + x;
      const ey = -0.5 * t * Math.sin(f * Math.PI) + y;
      eyeTop.push([ex, ey, e + z]);
    }
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      const ex = (0.7 - 1.4 * f) * t + x;
      const ey = 0.5 * t * Math.sin(f * Math.PI) + y;
      eyeBot.push([ex, ey, e + z]);
    }
    lineStrip(eyeTop, lc);
    lineStrip(eyeBot, lc);
    // X cross
    lines([[-0.4 * t + x, -0.4 * t + y, e + z], [0.4 * t + x, 0.4 * t + y, e + z], [0.4 * t + x, -0.4 * t + y, e + z], [-0.4 * t + x, 0.4 * t + y, e + z]], lc);
    // Back face
    lineStrip(eyeTop.map(p => [p[0], p[1], -e + z]), lc);
    lineStrip(eyeBot.map(p => [p[0], p[1], -e + z]), lc);
    lines([[-0.4 * t + x, -0.4 * t + y, -e + z], [0.4 * t + x, 0.4 * t + y, -e + z], [0.4 * t + x, -0.4 * t + y, -e + z], [-0.4 * t + x, 0.4 * t + y, -e + z]], lc);
    return true;
  }
  // pic 81 (bombnext): 品 shape on two faces
  if (pic === 81) {
    // Front face: top 밭 + two bottom 밭
    lineStrip([[-0.2*t+x, -0.6*t+y, e+z], [0.2*t+x, -0.6*t+y, e+z], [0.2*t+x, -0.2*t+y, e+z], [-0.2*t+x, -0.2*t+y, e+z], [-0.2*t+x, -0.6*t+y, e+z]], lc);
    lines([[0+x, -0.6*t+y, e+z], [0+x, -0.2*t+y, e+z], [-0.2*t+x, -0.4*t+y, e+z], [0.2*t+x, -0.4*t+y, e+z]], lc);
    lineStrip([[-0.5*t+x, 0.0+y, e+z], [-0.1*t+x, 0.0+y, e+z], [-0.1*t+x, 0.4*t+y, e+z], [-0.5*t+x, 0.4*t+y, e+z], [-0.5*t+x, 0.0+y, e+z]], lc);
    lines([[-0.3*t+x, 0.0+y, e+z], [-0.3*t+x, 0.4*t+y, e+z], [-0.5*t+x, 0.2*t+y, e+z], [-0.1*t+x, 0.2*t+y, e+z]], lc);
    lineStrip([[0.1*t+x, 0.0+y, e+z], [0.5*t+x, 0.0+y, e+z], [0.5*t+x, 0.4*t+y, e+z], [0.1*t+x, 0.4*t+y, e+z], [0.1*t+x, 0.0+y, e+z]], lc);
    lines([[0.3*t+x, 0.0+y, e+z], [0.3*t+x, 0.4*t+y, e+z], [0.1*t+x, 0.2*t+y, e+z], [0.5*t+x, 0.2*t+y, e+z]], lc);
    // Back face
    lineStrip([[-0.2*t+x, -0.6*t+y, -e+z], [0.2*t+x, -0.6*t+y, -e+z], [0.2*t+x, -0.2*t+y, -e+z], [-0.2*t+x, -0.2*t+y, -e+z], [-0.2*t+x, -0.6*t+y, -e+z]], lc);
    lines([[0+x, -0.6*t+y, -e+z], [0+x, -0.2*t+y, -e+z], [-0.2*t+x, -0.4*t+y, -e+z], [0.2*t+x, -0.4*t+y, -e+z]], lc);
    lineStrip([[-0.5*t+x, 0.0+y, -e+z], [-0.1*t+x, 0.0+y, -e+z], [-0.1*t+x, 0.4*t+y, -e+z], [-0.5*t+x, 0.4*t+y, -e+z], [-0.5*t+x, 0.0+y, -e+z]], lc);
    lines([[-0.3*t+x, 0.0+y, -e+z], [-0.3*t+x, 0.4*t+y, -e+z], [-0.5*t+x, 0.2*t+y, -e+z], [-0.1*t+x, 0.2*t+y, -e+z]], lc);
    lineStrip([[0.1*t+x, 0.0+y, -e+z], [0.5*t+x, 0.0+y, -e+z], [0.5*t+x, 0.4*t+y, -e+z], [0.1*t+x, 0.4*t+y, -e+z], [0.1*t+x, 0.0+y, -e+z]], lc);
    lines([[0.3*t+x, 0.0+y, -e+z], [0.3*t+x, 0.4*t+y, -e+z], [0.1*t+x, 0.2*t+y, -e+z], [0.5*t+x, 0.2*t+y, -e+z]], lc);
    return true;
  }
  // pic 85 (Simplify2): two boxes on two faces
  if (pic === 85) {
    // Two boxes on all 6 faces
    // Front/Back (z faces)
    lineStrip([[-0.5*t+x,-0.3*t+y,e+z],[-.05*t+x,-0.3*t+y,e+z],[-.05*t+x,0.3*t+y,e+z],[-0.5*t+x,0.3*t+y,e+z],[-0.5*t+x,-0.3*t+y,e+z]], lc);
    lineStrip([[0.05*t+x,-0.3*t+y,e+z],[0.5*t+x,-0.3*t+y,e+z],[0.5*t+x,0.3*t+y,e+z],[0.05*t+x,0.3*t+y,e+z],[0.05*t+x,-0.3*t+y,e+z]], lc);
    lineStrip([[-0.5*t+x,-0.3*t+y,-e+z],[-.05*t+x,-0.3*t+y,-e+z],[-.05*t+x,0.3*t+y,-e+z],[-0.5*t+x,0.3*t+y,-e+z],[-0.5*t+x,-0.3*t+y,-e+z]], lc);
    lineStrip([[0.05*t+x,-0.3*t+y,-e+z],[0.5*t+x,-0.3*t+y,-e+z],[0.5*t+x,0.3*t+y,-e+z],[0.05*t+x,0.3*t+y,-e+z],[0.05*t+x,-0.3*t+y,-e+z]], lc);
    // Top/Bottom (y faces)
    lineStrip([[-0.5*t+x,e+y,-0.3*t+z],[-.05*t+x,e+y,-0.3*t+z],[-.05*t+x,e+y,0.3*t+z],[-0.5*t+x,e+y,0.3*t+z],[-0.5*t+x,e+y,-0.3*t+z]], lc);
    lineStrip([[0.05*t+x,e+y,-0.3*t+z],[0.5*t+x,e+y,-0.3*t+z],[0.5*t+x,e+y,0.3*t+z],[0.05*t+x,e+y,0.3*t+z],[0.05*t+x,e+y,-0.3*t+z]], lc);
    lineStrip([[-0.5*t+x,-e+y,-0.3*t+z],[-.05*t+x,-e+y,-0.3*t+z],[-.05*t+x,-e+y,0.3*t+z],[-0.5*t+x,-e+y,0.3*t+z],[-0.5*t+x,-e+y,-0.3*t+z]], lc);
    lineStrip([[0.05*t+x,-e+y,-0.3*t+z],[0.5*t+x,-e+y,-0.3*t+z],[0.5*t+x,-e+y,0.3*t+z],[0.05*t+x,-e+y,0.3*t+z],[0.05*t+x,-e+y,-0.3*t+z]], lc);
    // Left/Right (x faces)
    lineStrip([[e+x,-0.3*t+y,-0.5*t+z],[e+x,-0.3*t+y,-.05*t+z],[e+x,0.3*t+y,-.05*t+z],[e+x,0.3*t+y,-0.5*t+z],[e+x,-0.3*t+y,-0.5*t+z]], lc);
    lineStrip([[e+x,-0.3*t+y,0.05*t+z],[e+x,-0.3*t+y,0.5*t+z],[e+x,0.3*t+y,0.5*t+z],[e+x,0.3*t+y,0.05*t+z],[e+x,-0.3*t+y,0.05*t+z]], lc);
    lineStrip([[-e+x,-0.3*t+y,-0.5*t+z],[-e+x,-0.3*t+y,-.05*t+z],[-e+x,0.3*t+y,-.05*t+z],[-e+x,0.3*t+y,-0.5*t+z],[-e+x,-0.3*t+y,-0.5*t+z]], lc);
    lineStrip([[-e+x,-0.3*t+y,0.05*t+z],[-e+x,-0.3*t+y,0.5*t+z],[-e+x,0.3*t+y,0.5*t+z],[-e+x,0.3*t+y,0.05*t+z],[-e+x,-0.3*t+y,0.05*t+z]], lc);
    return true;
  }
  // pic 86 (PentaForce): 3 boxes top + 2 boxes bottom on two faces
  if (pic === 86) {
    // Front: top 3
    lineStrip([[-0.55*t+x,-0.55*t+y,e+z],[-0.22*t+x,-0.55*t+y,e+z],[-0.22*t+x,-0.1*t+y,e+z],[-0.55*t+x,-0.1*t+y,e+z],[-0.55*t+x,-0.55*t+y,e+z]], lc);
    lineStrip([[-0.165*t+x,-0.55*t+y,e+z],[0.165*t+x,-0.55*t+y,e+z],[0.165*t+x,-0.1*t+y,e+z],[-0.165*t+x,-0.1*t+y,e+z],[-0.165*t+x,-0.55*t+y,e+z]], lc);
    lineStrip([[0.22*t+x,-0.55*t+y,e+z],[0.55*t+x,-0.55*t+y,e+z],[0.55*t+x,-0.1*t+y,e+z],[0.22*t+x,-0.1*t+y,e+z],[0.22*t+x,-0.55*t+y,e+z]], lc);
    // Front: bottom 2
    lineStrip([[-0.4*t+x,0.05*t+y,e+z],[-0.03*t+x,0.05*t+y,e+z],[-0.03*t+x,0.5*t+y,e+z],[-0.4*t+x,0.5*t+y,e+z],[-0.4*t+x,0.05*t+y,e+z]], lc);
    lineStrip([[0.03*t+x,0.05*t+y,e+z],[0.4*t+x,0.05*t+y,e+z],[0.4*t+x,0.5*t+y,e+z],[0.03*t+x,0.5*t+y,e+z],[0.03*t+x,0.05*t+y,e+z]], lc);
    // Back
    lineStrip([[-0.55*t+x,-0.55*t+y,-e+z],[-0.22*t+x,-0.55*t+y,-e+z],[-0.22*t+x,-0.1*t+y,-e+z],[-0.55*t+x,-0.1*t+y,-e+z],[-0.55*t+x,-0.55*t+y,-e+z]], lc);
    lineStrip([[-0.165*t+x,-0.55*t+y,-e+z],[0.165*t+x,-0.55*t+y,-e+z],[0.165*t+x,-0.1*t+y,-e+z],[-0.165*t+x,-0.1*t+y,-e+z],[-0.165*t+x,-0.55*t+y,-e+z]], lc);
    lineStrip([[0.22*t+x,-0.55*t+y,-e+z],[0.55*t+x,-0.55*t+y,-e+z],[0.55*t+x,-0.1*t+y,-e+z],[0.22*t+x,-0.1*t+y,-e+z],[0.22*t+x,-0.55*t+y,-e+z]], lc);
    lineStrip([[-0.4*t+x,0.05*t+y,-e+z],[-0.03*t+x,0.05*t+y,-e+z],[-0.03*t+x,0.5*t+y,-e+z],[-0.4*t+x,0.5*t+y,-e+z],[-0.4*t+x,0.05*t+y,-e+z]], lc);
    lineStrip([[0.03*t+x,0.05*t+y,-e+z],[0.4*t+x,0.05*t+y,-e+z],[0.4*t+x,0.5*t+y,-e+z],[0.03*t+x,0.5*t+y,-e+z],[0.03*t+x,0.05*t+y,-e+z]], lc);
    // Top face (+y): 3 top + 2 bottom mapped to xz plane
    lineStrip([[-0.55*t+x,e+y,-0.55*t+z],[-0.22*t+x,e+y,-0.55*t+z],[-0.22*t+x,e+y,-0.1*t+z],[-0.55*t+x,e+y,-0.1*t+z],[-0.55*t+x,e+y,-0.55*t+z]], lc);
    lineStrip([[-0.165*t+x,e+y,-0.55*t+z],[0.165*t+x,e+y,-0.55*t+z],[0.165*t+x,e+y,-0.1*t+z],[-0.165*t+x,e+y,-0.1*t+z],[-0.165*t+x,e+y,-0.55*t+z]], lc);
    lineStrip([[0.22*t+x,e+y,-0.55*t+z],[0.55*t+x,e+y,-0.55*t+z],[0.55*t+x,e+y,-0.1*t+z],[0.22*t+x,e+y,-0.1*t+z],[0.22*t+x,e+y,-0.55*t+z]], lc);
    lineStrip([[-0.4*t+x,e+y,0.05*t+z],[-0.03*t+x,e+y,0.05*t+z],[-0.03*t+x,e+y,0.5*t+z],[-0.4*t+x,e+y,0.5*t+z],[-0.4*t+x,e+y,0.05*t+z]], lc);
    lineStrip([[0.03*t+x,e+y,0.05*t+z],[0.4*t+x,e+y,0.05*t+z],[0.4*t+x,e+y,0.5*t+z],[0.03*t+x,e+y,0.5*t+z],[0.03*t+x,e+y,0.05*t+z]], lc);
    // Bottom face (-y)
    lineStrip([[-0.55*t+x,-e+y,-0.55*t+z],[-0.22*t+x,-e+y,-0.55*t+z],[-0.22*t+x,-e+y,-0.1*t+z],[-0.55*t+x,-e+y,-0.1*t+z],[-0.55*t+x,-e+y,-0.55*t+z]], lc);
    lineStrip([[-0.165*t+x,-e+y,-0.55*t+z],[0.165*t+x,-e+y,-0.55*t+z],[0.165*t+x,-e+y,-0.1*t+z],[-0.165*t+x,-e+y,-0.1*t+z],[-0.165*t+x,-e+y,-0.55*t+z]], lc);
    lineStrip([[0.22*t+x,-e+y,-0.55*t+z],[0.55*t+x,-e+y,-0.55*t+z],[0.55*t+x,-e+y,-0.1*t+z],[0.22*t+x,-e+y,-0.1*t+z],[0.22*t+x,-e+y,-0.55*t+z]], lc);
    lineStrip([[-0.4*t+x,-e+y,0.05*t+z],[-0.03*t+x,-e+y,0.05*t+z],[-0.03*t+x,-e+y,0.5*t+z],[-0.4*t+x,-e+y,0.5*t+z],[-0.4*t+x,-e+y,0.05*t+z]], lc);
    lineStrip([[0.03*t+x,-e+y,0.05*t+z],[0.4*t+x,-e+y,0.05*t+z],[0.4*t+x,-e+y,0.5*t+z],[0.03*t+x,-e+y,0.5*t+z],[0.03*t+x,-e+y,0.05*t+z]], lc);
    // Right face (+x): mapped to yz plane
    lineStrip([[e+x,-0.55*t+y,-0.55*t+z],[e+x,-0.22*t+y,-0.55*t+z],[e+x,-0.22*t+y,-0.1*t+z],[e+x,-0.55*t+y,-0.1*t+z],[e+x,-0.55*t+y,-0.55*t+z]], lc);
    lineStrip([[e+x,-0.165*t+y,-0.55*t+z],[e+x,0.165*t+y,-0.55*t+z],[e+x,0.165*t+y,-0.1*t+z],[e+x,-0.165*t+y,-0.1*t+z],[e+x,-0.165*t+y,-0.55*t+z]], lc);
    lineStrip([[e+x,0.22*t+y,-0.55*t+z],[e+x,0.55*t+y,-0.55*t+z],[e+x,0.55*t+y,-0.1*t+z],[e+x,0.22*t+y,-0.1*t+z],[e+x,0.22*t+y,-0.55*t+z]], lc);
    lineStrip([[e+x,-0.4*t+y,0.05*t+z],[e+x,-0.03*t+y,0.05*t+z],[e+x,-0.03*t+y,0.5*t+z],[e+x,-0.4*t+y,0.5*t+z],[e+x,-0.4*t+y,0.05*t+z]], lc);
    lineStrip([[e+x,0.03*t+y,0.05*t+z],[e+x,0.4*t+y,0.05*t+z],[e+x,0.4*t+y,0.5*t+z],[e+x,0.03*t+y,0.5*t+z],[e+x,0.03*t+y,0.05*t+z]], lc);
    // Left face (-x)
    lineStrip([[-e+x,-0.55*t+y,-0.55*t+z],[-e+x,-0.22*t+y,-0.55*t+z],[-e+x,-0.22*t+y,-0.1*t+z],[-e+x,-0.55*t+y,-0.1*t+z],[-e+x,-0.55*t+y,-0.55*t+z]], lc);
    lineStrip([[-e+x,-0.165*t+y,-0.55*t+z],[-e+x,0.165*t+y,-0.55*t+z],[-e+x,0.165*t+y,-0.1*t+z],[-e+x,-0.165*t+y,-0.1*t+z],[-e+x,-0.165*t+y,-0.55*t+z]], lc);
    lineStrip([[-e+x,0.22*t+y,-0.55*t+z],[-e+x,0.55*t+y,-0.55*t+z],[-e+x,0.55*t+y,-0.1*t+z],[-e+x,0.22*t+y,-0.1*t+z],[-e+x,0.22*t+y,-0.55*t+z]], lc);
    lineStrip([[-e+x,-0.4*t+y,0.05*t+z],[-e+x,-0.03*t+y,0.05*t+z],[-e+x,-0.03*t+y,0.5*t+z],[-e+x,-0.4*t+y,0.5*t+z],[-e+x,-0.4*t+y,0.05*t+z]], lc);
    lineStrip([[-e+x,0.03*t+y,0.05*t+z],[-e+x,0.4*t+y,0.05*t+z],[-e+x,0.4*t+y,0.5*t+z],[-e+x,0.03*t+y,0.5*t+z],[-e+x,0.03*t+y,0.05*t+z]], lc);
    return true;
  }
  // pic 84 (빈공간삭제): thick down arrow on two faces
  if (pic === 84) {
    // Front face: two vertical lines + V (arrow pointing down, -y)
    lines([[-0.25*t+x, 0.6*t+y, e+z], [-0.25*t+x, -0.1*t+y, e+z]], lc);
    lines([[0.25*t+x, 0.6*t+y, e+z], [0.25*t+x, -0.1*t+y, e+z]], lc);
    lineStrip([[-0.5*t+x, -0.1*t+y, e+z], [x, -0.6*t+y, e+z], [0.5*t+x, -0.1*t+y, e+z]], lc);
    // Back face
    lines([[-0.25*t+x, 0.6*t+y, -e+z], [-0.25*t+x, -0.1*t+y, -e+z]], lc);
    lines([[0.25*t+x, 0.6*t+y, -e+z], [0.25*t+x, -0.1*t+y, -e+z]], lc);
    lineStrip([[-0.5*t+x, -0.1*t+y, -e+z], [x, -0.6*t+y, -e+z], [0.5*t+x, -0.1*t+y, -e+z]], lc);
    return true;
  }
  if (pic === 38) {
    q([[-0.7 * t + x, e + y, 0.7 * t + z], [0.7 * t + x, e + y, 0.7 * t + z], [0.7 * t + x, e + y, -0.7 * t + z], [-0.7 * t + x, e + y, -0.7 * t + z]]);
    q([[e + x, y, 0.7 * t + z], [e + x, 0.7 * t + y, 0.7 * t + z], [e + x, 0.7 * t + y, -0.7 * t + z], [e + x, y, -0.7 * t + z]]);
    q([[-e + x, y, 0.7 * t + z], [-e + x, 0.7 * t + y, 0.7 * t + z], [-e + x, 0.7 * t + y, -0.7 * t + z], [-e + x, y, -0.7 * t + z]]);
    q([[-0.7 * t + x, y, e + z], [0.7 * t + x, y, e + z], [0.7 * t + x, 0.7 * t + y, e + z], [-0.7 * t + x, 0.7 * t + y, e + z]]);
    q([[-0.7 * t + x, y, -e + z], [0.7 * t + x, y, -e + z], [0.7 * t + x, 0.7 * t + y, -e + z], [-0.7 * t + x, 0.7 * t + y, -e + z]]);
    return true;
  }
  if (pic === 40) {
    lineStrip([[-0.6 * t + x, -e + y, 0.6 * t + z], [0.6 * t + x, -e + y, 0.6 * t + z], [0.6 * t + x, -e + y, -0.6 * t + z], [-0.6 * t + x, -e + y, -0.6 * t + z], [-0.6 * t + x, -e + y, 0.6 * t + z]], lc);
    lineStrip([[-0.6 * t + x, e + y, 0.6 * t + z], [0.6 * t + x, e + y, 0.6 * t + z], [0.6 * t + x, e + y, -0.6 * t + z], [-0.6 * t + x, e + y, -0.6 * t + z], [-0.6 * t + x, e + y, 0.6 * t + z]], lc);
    lineStrip([[e + x, -0.6 * t + y, 0.6 * t + z], [e + x, 0.6 * t + y, 0.6 * t + z], [e + x, 0.6 * t + y, -0.6 * t + z], [e + x, -0.6 * t + y, -0.6 * t + z], [e + x, -0.6 * t + y, 0.6 * t + z]], lc);
    lineStrip([[-e + x, -0.6 * t + y, 0.6 * t + z], [-e + x, 0.6 * t + y, 0.6 * t + z], [-e + x, 0.6 * t + y, -0.6 * t + z], [-e + x, -0.6 * t + y, -0.6 * t + z], [-e + x, -0.6 * t + y, 0.6 * t + z]], lc);
    lineStrip([[-0.6 * t + x, -0.6 * t + y, e + z], [0.6 * t + x, -0.6 * t + y, e + z], [0.6 * t + x, 0.6 * t + y, e + z], [-0.6 * t + x, 0.6 * t + y, e + z], [-0.6 * t + x, -0.6 * t + y, e + z]], lc);
    lineStrip([[-0.6 * t + x, -0.6 * t + y, -e + z], [0.6 * t + x, -0.6 * t + y, -e + z], [0.6 * t + x, 0.6 * t + y, -e + z], [-0.6 * t + x, 0.6 * t + y, -e + z], [-0.6 * t + x, -0.6 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 56 || pic === 57 || pic === 58 || pic === 59 || pic === 63 || pic === 96) {
    lineStrip([[x, t + y, t + z], [x, -t + y, t + z], [x, -t + y, -t + z], [x, t + y, -t + z], [x, t + y, t + z]], lc);
    lineStrip([[t + x, y, t + z], [-t + x, y, t + z], [-t + x, y, -t + z], [t + x, y, -t + z], [t + x, y, t + z]], lc);
    lineStrip([[t + x, t + y, z], [-t + x, t + y, z], [-t + x, -t + y, z], [t + x, -t + y, z], [t + x, t + y, z]], lc);
    return true;
  }
  if (pic === 62) {
    lineStrip([[0.3 * t + x, 0.5 * t + y, -1.005 * t + z], [x, 0.7 * t + y, -1.005 * t + z], [x, -0.7 * t + y, -1.005 * t + z], [-0.3 * t + x, -0.5 * t + y, -1.005 * t + z]], lc);
    lineStrip([[-0.3 * t + x, 0.5 * t + y, 1.005 * t + z], [x, 0.7 * t + y, 1.005 * t + z], [x, -0.7 * t + y, 1.005 * t + z], [0.3 * t + x, -0.5 * t + y, 1.005 * t + z]], lc);
    lineStrip([[0.3 * t + x, 0.5 * t + y, 1.005 * t + z], [x, 0.7 * t + y, 1.005 * t + z], [x, -0.7 * t + y, 1.005 * t + z], [-0.3 * t + x, -0.5 * t + y, 1.005 * t + z]], lc);
    lineStrip([[0.5 * t + x, -0.3 * t + y, -1.005 * t + z], [0.7 * t + x, y, -1.005 * t + z], [-0.7 * t + x, y, -1.005 * t + z], [-0.5 * t + x, 0.3 * t + y, -1.005 * t + z]], lc);
    lineStrip([[0.5 * t + x, 0.3 * t + y, -1.005 * t + z], [0.7 * t + x, y, -1.005 * t + z], [-0.7 * t + x, y, -1.005 * t + z], [-0.5 * t + x, -0.3 * t + y, -1.005 * t + z]], lc);
    lineStrip([[0.5 * t + x, -0.3 * t + y, 1.005 * t + z], [0.7 * t + x, y, 1.005 * t + z], [-0.7 * t + x, y, 1.005 * t + z], [-0.5 * t + x, 0.3 * t + y, 1.005 * t + z]], lc);
    lineStrip([[0.5 * t + x, 0.3 * t + y, 1.005 * t + z], [0.7 * t + x, y, 1.005 * t + z], [-0.7 * t + x, y, 1.005 * t + z], [-0.5 * t + x, -0.3 * t + y, 1.005 * t + z]], lc);
    return true;
  }
  if (pic === 41) {
    lineStrip([[-1.005 * t + x, 0.5 * t + y, -0.3 * t + z], [-1.005 * t + x, 0.7 * t + y, z], [-1.005 * t + x, -0.7 * t + y, z], [-1.005 * t + x, -0.5 * t + y, 0.3 * t + z]], lc);
    lineStrip([[-1.005 * t + x, 0.5 * t + y, 0.3 * t + z], [-1.005 * t + x, 0.7 * t + y, z], [-1.005 * t + x, -0.7 * t + y, z], [-1.005 * t + x, -0.5 * t + y, -0.3 * t + z]], lc);
    lineStrip([[1.005 * t + x, 0.5 * t + y, -0.3 * t + z], [1.005 * t + x, 0.7 * t + y, z], [1.005 * t + x, -0.7 * t + y, z], [1.005 * t + x, -0.5 * t + y, 0.3 * t + z]], lc);
    lineStrip([[1.005 * t + x, 0.5 * t + y, 0.3 * t + z], [1.005 * t + x, 0.7 * t + y, z], [1.005 * t + x, -0.7 * t + y, z], [1.005 * t + x, -0.5 * t + y, -0.3 * t + z]], lc);
    lineStrip([[-1.005 * t + x, -0.3 * t + y, 0.5 * t + z], [-1.005 * t + x, y, 0.7 * t + z], [-1.005 * t + x, y, -0.7 * t + z], [-1.005 * t + x, 0.3 * t + y, -0.5 * t + z]], lc);
    lineStrip([[-1.005 * t + x, 0.3 * t + y, 0.5 * t + z], [-1.005 * t + x, y, 0.7 * t + z], [-1.005 * t + x, y, -0.7 * t + z], [-1.005 * t + x, -0.3 * t + y, -0.5 * t + z]], lc);
    lineStrip([[1.005 * t + x, -0.3 * t + y, 0.5 * t + z], [1.005 * t + x, y, 0.7 * t + z], [1.005 * t + x, y, -0.7 * t + z], [1.005 * t + x, 0.3 * t + y, -0.5 * t + z]], lc);
    lineStrip([[1.005 * t + x, 0.3 * t + y, 0.5 * t + z], [1.005 * t + x, y, 0.7 * t + z], [1.005 * t + x, y, -0.7 * t + z], [1.005 * t + x, -0.3 * t + y, -0.5 * t + z]], lc);
    return true;
  }
  if (pic === 54) {
    lineStrip([[-0.3 * t + x, 0.5 * t + y, -1.005 * t + z], [x, 0.7 * t + y, -1.005 * t + z], [x, -0.7 * t + y, -1.005 * t + z], [0.3 * t + x, -0.5 * t + y, -1.005 * t + z]], lc);
    lineStrip([[0.3 * t + x, 0.5 * t + y, -1.005 * t + z], [x, 0.7 * t + y, -1.005 * t + z], [x, -0.7 * t + y, -1.005 * t + z], [-0.3 * t + x, -0.5 * t + y, -1.005 * t + z]], lc);
    lineStrip([[-0.3 * t + x, 0.5 * t + y, 1.005 * t + z], [x, 0.7 * t + y, 1.005 * t + z], [x, -0.7 * t + y, 1.005 * t + z], [0.3 * t + x, -0.5 * t + y, 1.005 * t + z]], lc);
    lineStrip([[0.3 * t + x, 0.5 * t + y, 1.005 * t + z], [x, 0.7 * t + y, 1.005 * t + z], [x, -0.7 * t + y, 1.005 * t + z], [-0.3 * t + x, -0.5 * t + y, 1.005 * t + z]], lc);
    lineStrip([[-1.005 * t + x, 0.5 * t + y, -0.3 * t + z], [-1.005 * t + x, 0.7 * t + y, z], [-1.005 * t + x, -0.7 * t + y, z], [-1.005 * t + x, -0.5 * t + y, 0.3 * t + z]], lc);
    lineStrip([[-1.005 * t + x, 0.5 * t + y, 0.3 * t + z], [-1.005 * t + x, 0.7 * t + y, z], [-1.005 * t + x, -0.7 * t + y, z], [-1.005 * t + x, -0.5 * t + y, -0.3 * t + z]], lc);
    lineStrip([[1.005 * t + x, 0.5 * t + y, -0.3 * t + z], [1.005 * t + x, 0.7 * t + y, z], [1.005 * t + x, -0.7 * t + y, z], [1.005 * t + x, -0.5 * t + y, 0.3 * t + z]], lc);
    lineStrip([[1.005 * t + x, 0.5 * t + y, 0.3 * t + z], [1.005 * t + x, 0.7 * t + y, z], [1.005 * t + x, -0.7 * t + y, z], [1.005 * t + x, -0.5 * t + y, -0.3 * t + z]], lc);
    return true;
  }
  if (pic === 55) {
    q([[0.5 * t + x, -e + y, 0.5 * t + z], [-0.5 * t + x, -e + y, 0.5 * t + z], [-0.5 * t + x, -e + y, 0.3 * t + z], [0.5 * t + x, -e + y, 0.3 * t + z]]);
    q([[0.5 * t + x, -e + y, -0.5 * t + z], [-0.5 * t + x, -e + y, -0.5 * t + z], [-0.5 * t + x, -e + y, -0.3 * t + z], [0.5 * t + x, -e + y, -0.3 * t + z]]);
    q([[-0.5 * t + x, -e + y, 0.5 * t + z], [-0.3 * t + x, -e + y, 0.5 * t + z], [-0.3 * t + x, -e + y, -0.5 * t + z], [-0.5 * t + x, -e + y, -0.5 * t + z]]);
    q([[0.5 * t + x, e + y, 0.5 * t + z], [-0.5 * t + x, e + y, 0.5 * t + z], [-0.5 * t + x, e + y, 0.3 * t + z], [0.5 * t + x, e + y, 0.3 * t + z]]);
    q([[0.5 * t + x, e + y, -0.5 * t + z], [-0.5 * t + x, e + y, -0.5 * t + z], [-0.5 * t + x, e + y, -0.3 * t + z], [0.5 * t + x, e + y, -0.3 * t + z]]);
    q([[-0.5 * t + x, e + y, 0.5 * t + z], [-0.3 * t + x, e + y, 0.5 * t + z], [-0.3 * t + x, e + y, -0.5 * t + z], [-0.5 * t + x, e + y, -0.5 * t + z]]);
    q([[0.5 * t + x, 0.5 * t + y, -e + z], [-0.5 * t + x, 0.5 * t + y, -e + z], [-0.5 * t + x, 0.3 * t + y, -e + z], [0.5 * t + x, 0.3 * t + y, -e + z]]);
    q([[0.5 * t + x, -0.5 * t + y, -e + z], [-0.5 * t + x, -0.5 * t + y, -e + z], [-0.5 * t + x, -0.3 * t + y, -e + z], [0.5 * t + x, -0.3 * t + y, -e + z]]);
    q([[0.5 * t + x, 0.5 * t + y, -e + z], [0.3 * t + x, 0.5 * t + y, -e + z], [0.3 * t + x, -0.5 * t + y, -e + z], [0.5 * t + x, -0.5 * t + y, -e + z]]);
    q([[0.5 * t + x, 0.5 * t + y, e + z], [-0.5 * t + x, 0.5 * t + y, e + z], [-0.5 * t + x, 0.3 * t + y, e + z], [0.5 * t + x, 0.3 * t + y, e + z]]);
    q([[0.5 * t + x, -0.5 * t + y, e + z], [-0.5 * t + x, -0.5 * t + y, e + z], [-0.5 * t + x, -0.3 * t + y, e + z], [0.5 * t + x, -0.3 * t + y, e + z]]);
    q([[-0.5 * t + x, 0.5 * t + y, e + z], [-0.3 * t + x, 0.5 * t + y, e + z], [-0.3 * t + x, -0.5 * t + y, e + z], [-0.5 * t + x, -0.5 * t + y, e + z]]);
    q([[-e + x, 0.5 * t + y, 0.5 * t + z], [-e + x, 0.5 * t + y, -0.5 * t + z], [-e + x, 0.3 * t + y, -0.5 * t + z], [-e + x, 0.3 * t + y, 0.5 * t + z]]);
    q([[-e + x, -0.5 * t + y, 0.5 * t + z], [-e + x, -0.5 * t + y, -0.5 * t + z], [-e + x, -0.3 * t + y, -0.5 * t + z], [-e + x, -0.3 * t + y, 0.5 * t + z]]);
    q([[-e + x, 0.5 * t + y, -0.5 * t + z], [-e + x, 0.5 * t + y, -0.3 * t + z], [-e + x, -0.5 * t + y, -0.3 * t + z], [-e + x, -0.5 * t + y, -0.5 * t + z]]);
    q([[e + x, 0.5 * t + y, 0.5 * t + z], [e + x, 0.5 * t + y, -0.5 * t + z], [e + x, 0.3 * t + y, -0.5 * t + z], [e + x, 0.3 * t + y, 0.5 * t + z]]);
    q([[e + x, -0.5 * t + y, 0.5 * t + z], [e + x, -0.5 * t + y, -0.5 * t + z], [e + x, -0.3 * t + y, -0.5 * t + z], [e + x, -0.3 * t + y, 0.5 * t + z]]);
    q([[e + x, 0.5 * t + y, 0.5 * t + z], [e + x, 0.5 * t + y, 0.3 * t + z], [e + x, -0.5 * t + y, 0.3 * t + z], [e + x, -0.5 * t + y, 0.5 * t + z]]);
    return true;
  }
  if (pic === 65) {
    // self-destruct: 3 perpendicular squares/cross (same as bombs)
    lineStrip([[x, t + y, t + z], [x, -t + y, t + z], [x, -t + y, -t + z], [x, t + y, -t + z], [x, t + y, t + z]], lc);
    lineStrip([[t + x, y, t + z], [-t + x, y, t + z], [-t + x, y, -t + z], [t + x, y, -t + z], [t + x, y, t + z]], lc);
    lineStrip([[t + x, t + y, z], [-t + x, t + y, z], [-t + x, -t + y, z], [t + x, -t + y, z], [t + x, t + y, z]], lc);
    return true;
  }
  if (pic === 75) {
    // obstacle: filled cross (+ shape) on two faces
    q([[0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, -0.1 * t + y, -e + z], [0.3 * t + x, -0.1 * t + y, -e + z]]);
    q([[0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, -0.1 * t + y, e + z], [0.3 * t + x, -0.1 * t + y, e + z]]);
    q([[0.1 * t + x, 0.3 * t + y, -e + z], [-0.1 * t + x, 0.3 * t + y, -e + z], [-0.1 * t + x, -0.3 * t + y, -e + z], [0.1 * t + x, -0.3 * t + y, -e + z]]);
    q([[0.1 * t + x, 0.3 * t + y, e + z], [-0.1 * t + x, 0.3 * t + y, e + z], [-0.1 * t + x, -0.3 * t + y, e + z], [0.1 * t + x, -0.3 * t + y, e + z]]);
    return true;
  }
  if (pic === 66) {
    lineStrip([[0.3 * t + x, -0.4 * t + y, -e + z], [0.3 * t + x, 0.2 * t + y, -e + z], [x, 0.4 * t + y, -e + z], [-0.3 * t + x, 0.2 * t + y, -e + z], [-0.3 * t + x, -0.4 * t + y, -e + z]], lc);
    lineStrip([[0.15 * t + x, 0.1 * t + y, -e + z], [0.05 * t + x, 0.1 * t + y, -e + z], [0.05 * t + x, -0.1 * t + y, -e + z]], lc);
    lines([[-0.05 * t + x, 0.1 * t + y, -e + z], [-0.15 * t + x, 0.1 * t + y, -e + z]], lc);
    lineStrip([[0.3 * t + x, -0.4 * t + y, e + z], [0.3 * t + x, 0.2 * t + y, e + z], [x, 0.4 * t + y, e + z], [-0.3 * t + x, 0.2 * t + y, e + z], [-0.3 * t + x, -0.4 * t + y, e + z]], lc);
    lineStrip([[-0.15 * t + x, 0.1 * t + y, e + z], [-0.05 * t + x, 0.1 * t + y, e + z], [-0.05 * t + x, -0.1 * t + y, e + z]], lc);
    lines([[0.05 * t + x, 0.1 * t + y, e + z], [0.15 * t + x, 0.1 * t + y, e + z]], lc);
    return true;
  }
  if (pic === 68) {
    lineStrip([[0.4 * t + x, 0.4 * t + y, e + z], [-0.4 * t + x, 0.4 * t + y, e + z], [-0.4 * t + x, -0.4 * t + y, e + z], [0.4 * t + x, -0.4 * t + y, e + z]], lc);
    lines([[x, 0.5 * t + y, e + z], [x, -0.5 * t + y, e + z]], lc);
    lineStrip([[0.4 * t + x, 0.4 * t + y, -e + z], [-0.4 * t + x, 0.4 * t + y, -e + z], [-0.4 * t + x, -0.4 * t + y, -e + z], [0.4 * t + x, -0.4 * t + y, -e + z]], lc);
    lines([[x, 0.5 * t + y, -e + z], [x, -0.5 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 69) {
    lines([
      [0.4 * t + x, 0.4 * t + y, e + z], [0.2 * t + x, 0.2 * t + y, e + z],
      [0.4 * t + x, -0.4 * t + y, e + z], [0.2 * t + x, -0.2 * t + y, e + z],
      [-0.4 * t + x, 0.4 * t + y, e + z], [-0.2 * t + x, 0.2 * t + y, e + z],
      [-0.4 * t + x, -0.4 * t + y, e + z], [-0.2 * t + x, -0.2 * t + y, e + z],
      [0.4 * t + x, 0.4 * t + y, -e + z], [0.2 * t + x, 0.2 * t + y, -e + z],
      [0.4 * t + x, -0.4 * t + y, -e + z], [0.2 * t + x, -0.2 * t + y, -e + z],
      [-0.4 * t + x, 0.4 * t + y, -e + z], [-0.2 * t + x, 0.2 * t + y, -e + z],
      [-0.4 * t + x, -0.4 * t + y, -e + z], [-0.2 * t + x, -0.2 * t + y, -e + z],
    ], lc);
    return true;
  }
  if (pic === 70) {
    lineStrip([[-0.2 * t + x, -0.4 * t + y, e + z], [-0.2 * t + x, 0.4 * t + y, e + z], [0.2 * t + x, -0.4 * t + y, e + z], [0.2 * t + x, 0.4 * t + y, e + z]], lc);
    lines([[0.5 * t + x, 0.5 * t + y, e + z], [-0.5 * t + x, -0.5 * t + y, e + z], [-0.5 * t + x, 0.5 * t + y, e + z], [0.5 * t + x, -0.5 * t + y, e + z]], lc);
    lineStrip([[-0.2 * t + x, -0.4 * t + y, -e + z], [-0.2 * t + x, 0.4 * t + y, -e + z], [0.2 * t + x, -0.4 * t + y, -e + z], [0.2 * t + x, 0.4 * t + y, -e + z]], lc);
    lines([[0.5 * t + x, 0.5 * t + y, -e + z], [-0.5 * t + x, -0.5 * t + y, -e + z], [-0.5 * t + x, 0.5 * t + y, -e + z], [0.5 * t + x, -0.5 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 94) {
    lines([[0.3 * t + x, 0.4 * t + y, -e + z], [-0.3 * t + x, 0.4 * t + y, -e + z], [x, 0.4 * t + y, -e + z], [x, 0.1 * t + y, -e + z]], lc);
    lineStrip([[-0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, -0.4 * t + y, -e + z], [0.3 * t + x, -0.4 * t + y, -e + z], [0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, 0.1 * t + y, -e + z]], lc);
    lines([[0.3 * t + x, 0.4 * t + y, e + z], [-0.3 * t + x, 0.4 * t + y, e + z], [x, 0.4 * t + y, e + z], [x, 0.1 * t + y, e + z]], lc);
    lineStrip([[-0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, -0.4 * t + y, e + z], [0.3 * t + x, -0.4 * t + y, e + z], [0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, 0.1 * t + y, e + z]], lc);
    return true;
  }
  if (pic === 61) {
    q([[0.3 * t + x, -e + y, 0.1 * t + z], [-0.3 * t + x, -e + y, 0.1 * t + z], [-0.3 * t + x, -e + y, -0.1 * t + z], [0.3 * t + x, -e + y, -0.1 * t + z]]);
    q([[-0.3 * t + x, e + y, 0.1 * t + z], [0.3 * t + x, e + y, 0.1 * t + z], [0.3 * t + x, e + y, -0.1 * t + z], [-0.3 * t + x, e + y, -0.1 * t + z]]);
    q([[0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, -0.1 * t + y, -e + z], [0.3 * t + x, -0.1 * t + y, -e + z]]);
    q([[0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, -0.1 * t + y, e + z], [0.3 * t + x, -0.1 * t + y, e + z]]);
    q([[-e + x, 0.1 * t + y, 0.3 * t + z], [-e + x, 0.1 * t + y, -0.3 * t + z], [-e + x, -0.1 * t + y, -0.3 * t + z], [-e + x, -0.1 * t + y, 0.3 * t + z]]);
    q([[e + x, 0.1 * t + y, 0.3 * t + z], [e + x, 0.1 * t + y, -0.3 * t + z], [e + x, -0.1 * t + y, -0.3 * t + z], [e + x, -0.1 * t + y, 0.3 * t + z]]);
    q([[0.1 * t + x, -e + y, 0.3 * t + z], [-0.1 * t + x, -e + y, 0.3 * t + z], [-0.1 * t + x, -e + y, -0.3 * t + z], [0.1 * t + x, -e + y, -0.3 * t + z]]);
    q([[-0.1 * t + x, e + y, 0.3 * t + z], [0.1 * t + x, e + y, 0.3 * t + z], [0.1 * t + x, e + y, -0.3 * t + z], [-0.1 * t + x, e + y, -0.3 * t + z]]);
    q([[0.1 * t + x, 0.3 * t + y, -e + z], [-0.1 * t + x, 0.3 * t + y, -e + z], [-0.1 * t + x, -0.3 * t + y, -e + z], [0.1 * t + x, -0.3 * t + y, -e + z]]);
    q([[0.1 * t + x, 0.3 * t + y, e + z], [-0.1 * t + x, 0.3 * t + y, e + z], [-0.1 * t + x, -0.3 * t + y, e + z], [0.1 * t + x, -0.3 * t + y, e + z]]);
    q([[-e + x, 0.3 * t + y, 0.1 * t + z], [-e + x, 0.3 * t + y, -0.1 * t + z], [-e + x, -0.3 * t + y, -0.1 * t + z], [-e + x, -0.3 * t + y, 0.1 * t + z]]);
    q([[e + x, 0.3 * t + y, 0.1 * t + z], [e + x, 0.3 * t + y, -0.1 * t + z], [e + x, -0.3 * t + y, -0.1 * t + z], [e + x, -0.3 * t + y, 0.1 * t + z]]);
    return true;
  }
  if (pic === 60) {
    q([[-0.8 * t + x, -e + y, 0.1 * t + z], [-0.4 * t + x, -e + y, 0.1 * t + z], [-0.4 * t + x, -e + y, -0.1 * t + z], [-0.8 * t + x, -e + y, -0.1 * t + z]]);
    q([[0.4 * t + x, -e + y, 0.1 * t + z], [0.8 * t + x, -e + y, 0.1 * t + z], [0.8 * t + x, -e + y, -0.1 * t + z], [0.4 * t + x, -e + y, -0.1 * t + z]]);
    q([[-0.8 * t + x, 0.1 * t + y, -e + z], [-0.4 * t + x, 0.1 * t + y, -e + z], [-0.4 * t + x, -0.1 * t + y, -e + z], [-0.8 * t + x, -0.1 * t + y, -e + z]]);
    q([[0.8 * t + x, 0.1 * t + y, -e + z], [0.4 * t + x, 0.1 * t + y, -e + z], [0.4 * t + x, -0.1 * t + y, -e + z], [0.8 * t + x, -0.1 * t + y, -e + z]]);
    q([[-e + x, 0.1 * t + y, -0.8 * t + z], [-e + x, 0.1 * t + y, -0.4 * t + z], [-e + x, -0.1 * t + y, -0.4 * t + z], [-e + x, -0.1 * t + y, -0.8 * t + z]]);
    q([[-e + x, 0.1 * t + y, 0.8 * t + z], [-e + x, 0.1 * t + y, 0.4 * t + z], [-e + x, -0.1 * t + y, 0.4 * t + z], [-e + x, -0.1 * t + y, 0.8 * t + z]]);
    q([[-0.8 * t + x, e + y, 0.1 * t + z], [-0.4 * t + x, e + y, 0.1 * t + z], [-0.4 * t + x, e + y, -0.1 * t + z], [-0.8 * t + x, e + y, -0.1 * t + z]]);
    q([[0.4 * t + x, e + y, 0.1 * t + z], [0.8 * t + x, e + y, 0.1 * t + z], [0.8 * t + x, e + y, -0.1 * t + z], [0.4 * t + x, e + y, -0.1 * t + z]]);
    q([[-0.8 * t + x, 0.1 * t + y, e + z], [-0.4 * t + x, 0.1 * t + y, e + z], [-0.4 * t + x, -0.1 * t + y, e + z], [-0.8 * t + x, -0.1 * t + y, e + z]]);
    q([[0.8 * t + x, 0.1 * t + y, e + z], [0.4 * t + x, 0.1 * t + y, e + z], [0.4 * t + x, -0.1 * t + y, e + z], [0.8 * t + x, -0.1 * t + y, e + z]]);
    q([[e + x, 0.1 * t + y, -0.8 * t + z], [e + x, 0.1 * t + y, -0.4 * t + z], [e + x, -0.1 * t + y, -0.4 * t + z], [e + x, -0.1 * t + y, -0.8 * t + z]]);
    q([[e + x, 0.1 * t + y, 0.8 * t + z], [e + x, 0.1 * t + y, 0.4 * t + z], [e + x, -0.1 * t + y, 0.4 * t + z], [e + x, -0.1 * t + y, 0.8 * t + z]]);
    q([[-0.2 * t + x, -e + y, 0.1 * t + z], [0.2 * t + x, -e + y, 0.1 * t + z], [0.2 * t + x, -e + y, -0.1 * t + z], [-0.2 * t + x, -e + y, -0.1 * t + z]]);
    q([[-0.2 * t + x, 0.1 * t + y, -e + z], [0.2 * t + x, 0.1 * t + y, -e + z], [0.2 * t + x, -0.1 * t + y, -e + z], [-0.2 * t + x, -0.1 * t + y, -e + z]]);
    q([[-e + x, 0.1 * t + y, -0.2 * t + z], [-e + x, 0.1 * t + y, 0.2 * t + z], [-e + x, -0.1 * t + y, 0.2 * t + z], [-e + x, -0.1 * t + y, -0.2 * t + z]]);
    q([[-0.2 * t + x, e + y, 0.1 * t + z], [0.2 * t + x, e + y, 0.1 * t + z], [0.2 * t + x, e + y, -0.1 * t + z], [-0.2 * t + x, e + y, -0.1 * t + z]]);
    q([[-0.2 * t + x, 0.1 * t + y, e + z], [0.2 * t + x, 0.1 * t + y, e + z], [0.2 * t + x, -0.1 * t + y, e + z], [-0.2 * t + x, -0.1 * t + y, e + z]]);
    q([[e + x, 0.1 * t + y, -0.2 * t + z], [e + x, 0.1 * t + y, 0.2 * t + z], [e + x, -0.1 * t + y, 0.2 * t + z], [e + x, -0.1 * t + y, -0.2 * t + z]]);
    return true;
  }
  if (pic === 52) {
    q([[-0.8 * t + x, -e + y, 0.1 * t + z], [-0.2 * t + x, -e + y, 0.1 * t + z], [-0.2 * t + x, -e + y, -0.1 * t + z], [-0.8 * t + x, -e + y, -0.1 * t + z]]);
    q([[0.2 * t + x, -e + y, 0.1 * t + z], [0.8 * t + x, -e + y, 0.1 * t + z], [0.8 * t + x, -e + y, -0.1 * t + z], [0.2 * t + x, -e + y, -0.1 * t + z]]);
    q([[-0.8 * t + x, 0.1 * t + y, -e + z], [-0.2 * t + x, 0.1 * t + y, -e + z], [-0.2 * t + x, -0.1 * t + y, -e + z], [-0.8 * t + x, -0.1 * t + y, -e + z]]);
    q([[0.8 * t + x, 0.1 * t + y, -e + z], [0.2 * t + x, 0.1 * t + y, -e + z], [0.2 * t + x, -0.1 * t + y, -e + z], [0.8 * t + x, -0.1 * t + y, -e + z]]);
    q([[-e + x, 0.1 * t + y, -0.8 * t + z], [-e + x, 0.1 * t + y, -0.2 * t + z], [-e + x, -0.1 * t + y, -0.2 * t + z], [-e + x, -0.1 * t + y, -0.8 * t + z]]);
    q([[-e + x, 0.1 * t + y, 0.8 * t + z], [-e + x, 0.1 * t + y, 0.2 * t + z], [-e + x, -0.1 * t + y, 0.2 * t + z], [-e + x, -0.1 * t + y, 0.8 * t + z]]);
    q([[-0.8 * t + x, e + y, 0.1 * t + z], [-0.2 * t + x, e + y, 0.1 * t + z], [-0.2 * t + x, e + y, -0.1 * t + z], [-0.8 * t + x, e + y, -0.1 * t + z]]);
    q([[0.2 * t + x, e + y, 0.1 * t + z], [0.8 * t + x, e + y, 0.1 * t + z], [0.8 * t + x, e + y, -0.1 * t + z], [0.2 * t + x, e + y, -0.1 * t + z]]);
    q([[-0.8 * t + x, 0.1 * t + y, e + z], [-0.2 * t + x, 0.1 * t + y, e + z], [-0.2 * t + x, -0.1 * t + y, e + z], [-0.8 * t + x, -0.1 * t + y, e + z]]);
    q([[0.8 * t + x, 0.1 * t + y, e + z], [0.2 * t + x, 0.1 * t + y, e + z], [0.2 * t + x, -0.1 * t + y, e + z], [0.8 * t + x, -0.1 * t + y, e + z]]);
    q([[e + x, 0.1 * t + y, -0.8 * t + z], [e + x, 0.1 * t + y, -0.2 * t + z], [e + x, -0.1 * t + y, -0.2 * t + z], [e + x, -0.1 * t + y, -0.8 * t + z]]);
    q([[e + x, 0.1 * t + y, 0.8 * t + z], [e + x, 0.1 * t + y, 0.2 * t + z], [e + x, -0.1 * t + y, 0.2 * t + z], [e + x, -0.1 * t + y, 0.8 * t + z]]);
    return true;
  }
  if (pic === 53) {
    q([[-0.8 * t + x, -e + y, 0.1 * t + z], [-0.2 * t + x, -e + y, 0.1 * t + z], [-0.2 * t + x, -e + y, -0.1 * t + z], [-0.8 * t + x, -e + y, -0.1 * t + z]]);
    q([[0.2 * t + x, -e + y, 0.1 * t + z], [0.8 * t + x, -e + y, 0.1 * t + z], [0.8 * t + x, -e + y, -0.1 * t + z], [0.2 * t + x, -e + y, -0.1 * t + z]]);
    q([[-0.8 * t + x, 0.1 * t + y, -e + z], [-0.2 * t + x, 0.1 * t + y, -e + z], [-0.2 * t + x, -0.1 * t + y, -e + z], [-0.8 * t + x, -0.1 * t + y, -e + z]]);
    q([[0.8 * t + x, 0.1 * t + y, -e + z], [0.2 * t + x, 0.1 * t + y, -e + z], [0.2 * t + x, -0.1 * t + y, -e + z], [0.8 * t + x, -0.1 * t + y, -e + z]]);
    q([[-e + x, 0.1 * t + y, -0.8 * t + z], [-e + x, 0.1 * t + y, -0.2 * t + z], [-e + x, -0.1 * t + y, -0.2 * t + z], [-e + x, -0.1 * t + y, -0.8 * t + z]]);
    q([[-e + x, 0.1 * t + y, 0.8 * t + z], [-e + x, 0.1 * t + y, 0.2 * t + z], [-e + x, -0.1 * t + y, 0.2 * t + z], [-e + x, -0.1 * t + y, 0.8 * t + z]]);
    q([[-0.8 * t + x, e + y, 0.1 * t + z], [-0.2 * t + x, e + y, 0.1 * t + z], [-0.2 * t + x, e + y, -0.1 * t + z], [-0.8 * t + x, e + y, -0.1 * t + z]]);
    q([[0.2 * t + x, e + y, 0.1 * t + z], [0.8 * t + x, e + y, 0.1 * t + z], [0.8 * t + x, e + y, -0.1 * t + z], [0.2 * t + x, e + y, -0.1 * t + z]]);
    q([[-0.8 * t + x, 0.1 * t + y, e + z], [-0.2 * t + x, 0.1 * t + y, e + z], [-0.2 * t + x, -0.1 * t + y, e + z], [-0.8 * t + x, -0.1 * t + y, e + z]]);
    q([[0.8 * t + x, 0.1 * t + y, e + z], [0.2 * t + x, 0.1 * t + y, e + z], [0.2 * t + x, -0.1 * t + y, e + z], [0.8 * t + x, -0.1 * t + y, e + z]]);
    q([[e + x, 0.1 * t + y, -0.8 * t + z], [e + x, 0.1 * t + y, -0.2 * t + z], [e + x, -0.1 * t + y, -0.2 * t + z], [e + x, -0.1 * t + y, -0.8 * t + z]]);
    q([[e + x, 0.1 * t + y, 0.8 * t + z], [e + x, 0.1 * t + y, 0.2 * t + z], [e + x, -0.1 * t + y, 0.2 * t + z], [e + x, -0.1 * t + y, 0.8 * t + z]]);
    q([[-0.6 * t + x, -e + y, 0.3 * t + z], [-0.4 * t + x, -e + y, 0.3 * t + z], [-0.4 * t + x, -e + y, -0.3 * t + z], [-0.6 * t + x, -e + y, -0.3 * t + z]]);
    q([[0.4 * t + x, -e + y, 0.3 * t + z], [0.6 * t + x, -e + y, 0.3 * t + z], [0.6 * t + x, -e + y, -0.3 * t + z], [0.4 * t + x, -e + y, -0.3 * t + z]]);
    q([[-0.6 * t + x, 0.3 * t + y, -e + z], [-0.4 * t + x, 0.3 * t + y, -e + z], [-0.4 * t + x, -0.3 * t + y, -e + z], [-0.6 * t + x, -0.3 * t + y, -e + z]]);
    q([[0.6 * t + x, 0.3 * t + y, -e + z], [0.4 * t + x, 0.3 * t + y, -e + z], [0.4 * t + x, -0.3 * t + y, -e + z], [0.6 * t + x, -0.3 * t + y, -e + z]]);
    q([[-e + x, 0.3 * t + y, -0.6 * t + z], [-e + x, 0.3 * t + y, -0.4 * t + z], [-e + x, -0.3 * t + y, -0.4 * t + z], [-e + x, -0.3 * t + y, -0.6 * t + z]]);
    q([[-e + x, 0.3 * t + y, 0.6 * t + z], [-e + x, 0.3 * t + y, 0.4 * t + z], [-e + x, -0.3 * t + y, 0.4 * t + z], [-e + x, -0.3 * t + y, 0.6 * t + z]]);
    q([[-0.6 * t + x, e + y, 0.3 * t + z], [-0.4 * t + x, e + y, 0.3 * t + z], [-0.4 * t + x, e + y, -0.3 * t + z], [-0.6 * t + x, e + y, -0.3 * t + z]]);
    q([[0.4 * t + x, e + y, 0.3 * t + z], [0.6 * t + x, e + y, 0.3 * t + z], [0.6 * t + x, e + y, -0.3 * t + z], [0.4 * t + x, e + y, -0.3 * t + z]]);
    q([[-0.6 * t + x, 0.3 * t + y, e + z], [-0.4 * t + x, 0.3 * t + y, e + z], [-0.4 * t + x, -0.3 * t + y, e + z], [-0.6 * t + x, -0.3 * t + y, e + z]]);
    q([[0.6 * t + x, 0.3 * t + y, e + z], [0.4 * t + x, 0.3 * t + y, e + z], [0.4 * t + x, -0.3 * t + y, e + z], [0.6 * t + x, -0.3 * t + y, e + z]]);
    q([[e + x, 0.3 * t + y, -0.6 * t + z], [e + x, 0.3 * t + y, -0.4 * t + z], [e + x, -0.3 * t + y, -0.4 * t + z], [e + x, -0.3 * t + y, -0.6 * t + z]]);
    q([[e + x, 0.3 * t + y, 0.6 * t + z], [e + x, 0.3 * t + y, 0.4 * t + z], [e + x, -0.3 * t + y, 0.4 * t + z], [e + x, -0.3 * t + y, 0.6 * t + z]]);
    return true;
  }
  // pic 8: 거울상 (mirror) — trapezoid (| on front/back z faces
  if (pic === 8 && (val & 255) === 200) {
    specialColor = [1, 1, 1, 0.8];
    // Front face (+z): vertical bar | + angled line (
    lineStrip([[0.4*t+x, -0.8*t+y, e+z], [0.4*t+x, 0.8*t+y, e+z]], specialColor);
    lineStrip([[-0.2*t+x, -0.8*t+y, e+z], [-0.7*t+x, -0.3*t+y, e+z], [-0.7*t+x, 0.3*t+y, e+z], [-0.2*t+x, 0.8*t+y, e+z]], specialColor);
    // Back face (-z)
    lineStrip([[0.4*t+x, -0.8*t+y, -e+z], [0.4*t+x, 0.8*t+y, -e+z]], specialColor);
    lineStrip([[-0.2*t+x, -0.8*t+y, -e+z], [-0.7*t+x, -0.3*t+y, -e+z], [-0.7*t+x, 0.3*t+y, -e+z], [-0.2*t+x, 0.8*t+y, -e+z]], specialColor);
    return true;
  }
  if (pic === 12 && (val & 255) > 127) {
    // Reinforce star (only for code 204, not raw block 76)
    const ef = t * 0.85;
    const ec = [specialColor[0] * 0.4 + 0.5, specialColor[1] * 0.2, specialColor[2] * 0.2, 0.85];
    // 5-pointed star (red-tinted, jittered) on z+ face
    const _sr = ef * 0.55, _si = ef * 0.22, _zf = z + t * 1.001;
    const _pts = [];
    for (let i = 0; i < 5; i++) {
      const a1 = (i * 72 - 90) * Math.PI / 180;
      const a2 = ((i * 72 + 36) - 90) * Math.PI / 180;
      _pts.push([x + _sr * Math.cos(a1), y + _sr * Math.sin(a1), _zf]);
      _pts.push([x + _si * Math.cos(a2), y + _si * Math.sin(a2), _zf]);
    }
    _pts.push(_pts[0]);
    lineStrip(_pts, ec);
    return true;
  }
  return false;
}

function drawBlockVisual(gridX, gridY, gridZ, value, scale, highlight = false) {
  const { pic, color } = decodeBlockVisual(value);
  const x = (gridX - 3) * 2 * scale;
  const z = (gridY - 3) * 2 * scale;
  const y = (gridZ - 4.5) * 2 * scale;
  const base = color;
  if (pic === 95) {
    renderer.lineWidth(1.4);
    drawWireCube(x, y, z, scale, base);
    return;
  }
  // Always draw solid cube body first (C++ lines 4704-4731)
  drawCube(x, y, z, scale, base);
  // Draw special decorations on top
  if (drawSpecialPic(pic, x, y, z, scale, base, value)) {
    renderer.lineWidth(1.4);
    return;
  }
  // Default case: brighter face quads at tlf=t*0.85 (C++ lines 5829-5867)
  const tlf = scale * 0.85;
  const e = 1.0005 * scale;
  const bright = [base[0] * 1.2, base[1] * 1.2, base[2] * 1.2, 1];
  fillQuad([-tlf + x, -e + y, tlf + z], [tlf + x, -e + y, tlf + z], [tlf + x, -e + y, -tlf + z], [-tlf + x, -e + y, -tlf + z], bright);
  fillQuad([-tlf + x, e + y, tlf + z], [tlf + x, e + y, tlf + z], [tlf + x, e + y, -tlf + z], [-tlf + x, e + y, -tlf + z], bright);
  fillQuad([e + x, -tlf + y, tlf + z], [e + x, tlf + y, tlf + z], [e + x, tlf + y, -tlf + z], [e + x, -tlf + y, -tlf + z], bright);
  fillQuad([-e + x, -tlf + y, tlf + z], [-e + x, tlf + y, tlf + z], [-e + x, tlf + y, -tlf + z], [-e + x, -tlf + y, -tlf + z], bright);
  fillQuad([-tlf + x, -tlf + y, e + z], [tlf + x, -tlf + y, e + z], [tlf + x, tlf + y, e + z], [-tlf + x, tlf + y, e + z], bright);
  fillQuad([-tlf + x, -tlf + y, -e + z], [tlf + x, -tlf + y, -e + z], [tlf + x, tlf + y, -e + z], [-tlf + x, tlf + y, -e + z], bright);
  renderer.lineWidth(1.4);
}

function updateControlOrientation() {
  const d1x2 = Math.cos(state.wAngleY / TR) * Math.cos(state.wAngleZ / TR);
  const d1y2 = Math.cos(state.wAngleZ / TR) * Math.sin(state.wAngleX / TR) * Math.sin(state.wAngleY / TR) + Math.cos(state.wAngleX / TR) * Math.sin(state.wAngleZ / TR);
  const d2x2 = Math.sin(state.wAngleY / TR);
  const d2y2 = -Math.cos(state.wAngleY / TR) * Math.sin(state.wAngleX / TR);
  let r1 = Number.POSITIVE_INFINITY;
  let r2 = Number.POSITIVE_INFINITY;
  if (d1x2 * d1x2 + d1y2 * d1y2 > 0.0001) r1 = Math.atan2(d1y2, d1x2);
  if (d2x2 * d2x2 + d2y2 * d2y2 > 0.0001) r2 = Math.atan2(d2y2, d2x2);
  if (!Number.isFinite(r1)) r1 = r2 - PI / 2;
  if (!Number.isFinite(r2)) r2 = r1 - PI / 2;
  if (r1 > r2 && r1 - r2 > PI) r2 += 2 * PI;
  if (r1 < r2 && r2 - r1 > PI) r1 += 2 * PI;
  if (r1 > r2) {
    state.r1o = (r1 + r2) / 2 + PI / 4;
    state.r2o = (r1 + r2) / 2 - PI / 4;
  } else {
    state.r1o = (r1 + r2) / 2 - PI / 4;
    state.r2o = (r1 + r2) / 2 + PI / 4;
  }
}

const _stealthColor = [0.08, 0.08, 0.1, 0.5];
function drawBlockStealth(gridX, gridY, gridZ, scale) {
  const x = (gridX - 3) * 2 * scale;
  const z = (gridY - 3) * 2 * scale;
  const y = (gridZ - 4.5) * 2 * scale;
  renderer.lineWidth(0.7);
  drawWireCube(x, y, z, scale, _stealthColor);
  renderer.lineWidth(1.4);
}
function drawBoardAndBlocks() {
  if (state.blindboard > now()) return;
  const t2 = state.t2;
  const floorY = -9.95 * t2 + state.floorz * 2 * t2;
  const floorFillTop = -9.975 * t2 + state.floorz * 2 * t2;
  const floorFillBottom = -10.025 * t2 + state.floorz * 2 * t2;
  const floorY2 = -10.05 * t2 + state.floorz * 2 * t2;

  fillQuad([-7 * t2, floorFillTop, -7 * t2], [7 * t2, floorFillTop, -7 * t2], [7 * t2, floorFillTop, 7 * t2], [-7 * t2, floorFillTop, 7 * t2], [0.7, 0.7, 0.7, 1]);
  fillQuad([-7 * t2, floorFillBottom, -7 * t2], [7 * t2, floorFillBottom, -7 * t2], [7 * t2, floorFillBottom, 7 * t2], [-7 * t2, floorFillBottom, 7 * t2], [0.7, 0.7, 0.7, 1]);
  lineStrip([[-7 * t2, floorY, -7 * t2], [7 * t2, floorY, -7 * t2], [7 * t2, floorY, 7 * t2], [-7 * t2, floorY, 7 * t2], [-7 * t2, floorY, -7 * t2]]);
  lineStrip([[-5 * t2, floorY, -5 * t2], [5 * t2, floorY, -5 * t2], [5 * t2, floorY, 5 * t2], [-5 * t2, floorY, 5 * t2], [-5 * t2, floorY, -5 * t2]]);
  lineStrip([[-3 * t2, floorY, -3 * t2], [3 * t2, floorY, -3 * t2], [3 * t2, floorY, 3 * t2], [-3 * t2, floorY, 3 * t2], [-3 * t2, floorY, -3 * t2]]);
  lines([
    [-7 * t2, floorY, -1 * t2], [7 * t2, floorY, -1 * t2],
    [-7 * t2, floorY, 1 * t2], [7 * t2, floorY, 1 * t2],
    [t2, floorY, 7 * t2], [t2, floorY, -7 * t2],
    [-t2, floorY, -7 * t2], [-t2, floorY, 7 * t2],
  ]);
  lineStrip([[-7 * t2, floorY2, -7 * t2], [7 * t2, floorY2, -7 * t2], [7 * t2, floorY2, 7 * t2], [-7 * t2, floorY2, 7 * t2], [-7 * t2, floorY2, -7 * t2]]);
  lineStrip([[-5 * t2, floorY2, -5 * t2], [5 * t2, floorY2, -5 * t2], [5 * t2, floorY2, 5 * t2], [-5 * t2, floorY2, 5 * t2], [-5 * t2, floorY2, -5 * t2]]);
  lineStrip([[-3 * t2, floorY2, -3 * t2], [3 * t2, floorY2, -3 * t2], [3 * t2, floorY2, 3 * t2], [-3 * t2, floorY2, 3 * t2], [-3 * t2, floorY2, -3 * t2]]);
  lines([
    [-7 * t2, floorY2, -1 * t2], [7 * t2, floorY2, -1 * t2],
    [-7 * t2, floorY2, 1 * t2], [7 * t2, floorY2, 1 * t2],
    [t2, floorY2, 7 * t2], [t2, floorY2, -7 * t2],
    [-t2, floorY2, -7 * t2], [-t2, floorY2, 7 * t2],
  ]);
  lineStrip([[-7 * t2, floorY2, -7 * t2], [7 * t2, floorY2, -7 * t2], [7 * t2, floorY2, 7 * t2], [-7 * t2, floorY2, 7 * t2], [-7 * t2, floorY2, -7 * t2]]);
  lineStrip([[-7 * t2, 6 * t2, -7 * t2], [7 * t2, 6 * t2, -7 * t2], [7 * t2, 6 * t2, 7 * t2], [-7 * t2, 6 * t2, 7 * t2], [-7 * t2, 6 * t2, -7 * t2]]);
  if (state.floorz === 0) {
    lineStrip([[-7 * t2, -9.95 * t2, -7 * t2], [7 * t2, -9.95 * t2, -7 * t2], [7 * t2, -9.95 * t2, 7 * t2], [-7 * t2, -9.95 * t2, 7 * t2], [-7 * t2, -9.95 * t2, -7 * t2]]);
    lineStrip([[-5 * t2, -9.95 * t2, -5 * t2], [5 * t2, -9.95 * t2, -5 * t2], [5 * t2, -9.95 * t2, 5 * t2], [-5 * t2, -9.95 * t2, 5 * t2], [-5 * t2, -9.95 * t2, -5 * t2]]);
    lineStrip([[-3 * t2, -9.95 * t2, -3 * t2], [3 * t2, -9.95 * t2, -3 * t2], [3 * t2, -9.95 * t2, 3 * t2], [-3 * t2, -9.95 * t2, 3 * t2], [-3 * t2, -9.95 * t2, -3 * t2]]);
    lines([
      [-7 * t2, -9.95 * t2, -1 * t2], [7 * t2, -9.95 * t2, -1 * t2],
      [-7 * t2, -9.95 * t2, 1 * t2], [7 * t2, -9.95 * t2, 1 * t2],
      [t2, -9.95 * t2, 7 * t2], [t2, -9.95 * t2, -7 * t2],
      [-t2, -9.95 * t2, -7 * t2], [-t2, -9.95 * t2, 7 * t2],
    ]);
  }
  lines([
    [-7 * t2, floorY2, -7 * t2], [-7 * t2, 6 * t2, -7 * t2],
    [7 * t2, floorY2, -7 * t2], [7 * t2, 6 * t2, -7 * t2],
    [-7 * t2, floorY2, 7 * t2], [-7 * t2, 6 * t2, 7 * t2],
    [7 * t2, floorY2, 7 * t2], [7 * t2, 6 * t2, 7 * t2],
    [-7 * t2, 15 * t2, -7 * t2], [-7 * t2, 6 * t2, -7 * t2],
    [7 * t2, 15 * t2, -7 * t2], [7 * t2, 6 * t2, -7 * t2],
    [-7 * t2, 15 * t2, 7 * t2], [-7 * t2, 6 * t2, 7 * t2],
    [7 * t2, 15 * t2, 7 * t2], [7 * t2, 6 * t2, 7 * t2],
  ]);

  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 26; z += 1) {
        const value = state.blk[x][y][z];
        if (!value) continue;
        drawBlockVisual(x, y, z, value, t2);
      }
    }
  }

  if (!state.hideblock) {
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let z = 0; z < 7; z += 1) {
          const value = state.nowblock[x][y][z];
          if (!value) continue;
          drawBlockVisual(
            x + state.blockpos[0],
            y + state.blockpos[1],
            z + state.blockpos[2],
            value,
            t2,
            true,
          );
        }
      }
    }
  } else if (state.hideblock) {
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let z = 0; z < 7; z += 1) {
          const value = state.nowblock[x][y][z];
          if (!value) continue;
          drawBlockStealth(x + state.blockpos[0], y + state.blockpos[1], z + state.blockpos[2], t2);
        }
      }
    }
  }
}

function getActiveItemCodes3d() {
  const codes = new Set();
  for (let x = 0; x < 7; x++) {
    for (let y = 0; y < 7; y++) {
      for (let z = 0; z < 26; z++) {
        const v = state.blk[x][y][z];
        if (v !== 0 && ITEM_DESC[v & 255]) codes.add(v & 255);
      }
    }
  }
  const pieces = [state.nowblock, state.nextblock, state.holdblock];
  for (const blk of pieces) {
    if (!blk) continue;
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        for (let z = 0; z < 7; z++) {
          const v = blk[x][y][z];
          if (v !== 0 && ITEM_DESC[v & 255]) codes.add(v & 255);
        }
      }
    }
  }
  return Array.from(codes).sort((a, b) => a - b);
}

function itemCodeToColor(code) {
  let pic = code ^ 64;
  const R = pic >> 4, G = (pic >> 2) & 3, B = pic & 3;
  const r = Math.floor((R + 0.6) / 4.8 * 255 * 1.4);
  const g = Math.floor((G + 0.8) / 4.4 * 255 * 1.4);
  const b = Math.floor((B + 0.8) / 4.4 * 255 * 1.4);
  return `rgb(${Math.min(255,r)},${Math.min(255,g)},${Math.min(255,b)})`;
}

function getItemInfoCode() {
  if (!itemsEnabled) return -1;
  const codes = getActiveItemCodes3d();
  if (codes.length === 0) { state.itemInfoIndex = 0; return -1; }
  const now = Date.now();
  if (now - state.itemInfoLastSwitch > 1000) {
    state.itemInfoIndex = (state.itemInfoIndex + 1) % codes.length;
    state.itemInfoLastSwitch = now;
  }
  if (state.itemInfoIndex >= codes.length) state.itemInfoIndex = 0;
  return codes[state.itemInfoIndex];
}

// Convert overlay-space (ox, oy) to CSS pixel coordinates
function overlayToPixel(ox, oy) {
  const w = state.activitysizex, h = state.activitysizey;
  const eyeX = ox * 1.8, eyeY = oy * 1.8 - 0.2;
  const _k = viewK(w, h), ndcX = eyeX / (1.5 * _k), ndcY = eyeY / (1.5 * _k * h / w);
  const px = (ndcX + 1) / 2 * w;
  const py = h - ((ndcY + 1) / 2 * (h * 41 / 40) + h / 40);
  return [px, py];
}

// Shared overlay position for the block icon
const ITEM_OX = -0.58, ITEM_OY = BATTLE ? -0.79 : -0.735;   // battle mode: the description line sits a little lower, the item slots are right above it
const ITEM_SCALE = 0.04;

// Draw 3D block icon in WebGL (called within the overlay matrix context)
function drawItemInfoBlock(code) {
  if (code < 0) return;
  renderer.pushMatrix();
  renderer.translatef(ITEM_OX, ITEM_OY, 0);
  renderer.rotatef(state.wAngleX, 1, 0, 0);
  renderer.rotatef(state.wAngleY, 0, 1, 0);
  renderer.rotatef(state.wAngleZ, 0, 0, 1);
  drawBlockVisual(3, 3, 4.5, code, ITEM_SCALE, false);
  renderer.popMatrix();
}

// Draw text on 2D overlay (called after WebGL rendering)
function drawItemInfo3d(code) {
  ctx2d.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  const X = battleXform();
  ctx2d.save();
  if (X) { ctx2d.translate(X.ox, X.oy); ctx2d.scale(X.s, X.s); }       // battle mode: drawn 1.5x smaller like the rest above the control buttons
  drawItemInfo3dBody(code, X ? 1 / X.s : 1);
  ctx2d.restore();
}
function drawItemInfo3dBody(code, inv) {
  if (BATTLE) { const _r = battleSlotRectN(overlayCanvas.width, overlayCanvas.height); ctx2d.save(); ctx2d.strokeStyle = '#9ab'; ctx2d.lineWidth = 1.5 * inv; ctx2d.strokeRect(_r[0], _r[1], _r[2], _r[3]); ctx2d.restore(); }   // the box around the 1x10 slot area (edge only)
  if (code < 0) return;
  const desc = ITEM_DESC[code] || '';
  const cw = overlayCanvas.width, ch = overlayCanvas.height;
  const [bx, by] = overlayToPixel(ITEM_OX, ITEM_OY);
  // Block visual half-width in pixels
  const blockHalf = ITEM_SCALE * 1.8 / 1.5 * cw / 2;
  const textX = bx + blockHalf + 6;
  const fontSize = Math.max(8, Math.floor(Math.min(ch * 0.025, cw * 0.035)));
  ctx2d.save();
  ctx2d.font = `bold ${fontSize}px sans-serif`;
  ctx2d.fillStyle = ITEM_GOOD.has(code) ? '#0ff' : '#f90';
  ctx2d.textAlign = 'left';
  ctx2d.textBaseline = 'middle';
  ctx2d.fillText(desc, textX, by, cw * 0.7);
  ctx2d.restore();
}

function drawScene3d() {
  renderer.lineWidth(1.4);
  renderer.matrixMode("MODELVIEW");
  renderer.loadIdentity();
  renderer.clearColor(0, 0, 0, 0);
  renderer.clear(renderer.gl.COLOR_BUFFER_BIT | renderer.gl.DEPTH_BUFFER_BIT);
  battleViewport();
  renderer.translatef(state.centerx - 0.6, state.centery, -4);
  renderer.rotatef(state.wAngleX, 1, 0, 0);
  renderer.rotatef(state.wAngleY, 0, 1, 0);
  renderer.rotatef(state.wAngleZ, 0, 0, 1);
  drawBoardAndBlocks();
  updateControlOrientation();
  battleViewport();
  renderer.loadIdentity();
  renderer.translatef(0, -0.2, -4);
  renderer.scalef(1.8, 1.8, 1.8);
  battleHud(-1); drawGraphOverlay(); battleHud(1);
  const _itemCode = getItemInfoCode();
  drawItemInfoBlock(_itemCode);
  if (BATTLE) battleDrawSlots();
  renderer.viewport(0, state.activitysizey / 40, state.activitysizex, (state.activitysizey * 41) / 40);   // the control buttons always keep their normal place and size
  renderer.loadIdentity();
  renderer.translatef(0, -0.2, -4);
  renderer.scalef(1.8, 1.8, 1.8);
  drawControlOverlay();
  // Background texture (C++ draw() lines 3200-3219: texture[1] at z=-9.9)
  renderer.viewport(0, 0, state.activitysizex, state.activitysizey);
  renderer.loadIdentity();
  renderer.translatef(0, 0, -4);
  drawTexture(1, [-10, 20, -9.9, -10, -20, -9.9, 10, -20, -9.9, 10, 20, -9.9], [0.4, 0.4, 0.4, 1]);
  drawItemInfo3d(_itemCode);
}

function drawMenuButtonBoxes() {
  lineStrip([[-0.55, -1.37], [0.55, -1.37], [0.55, -1.07], [-0.55, -1.07], [-0.55, -1.37]]);
  lineStrip([[-0.55, -0.95], [0.55, -0.95], [0.55, -0.65], [-0.55, -0.65], [-0.55, -0.95]]);
}

function drawExactMenuWord(word) {
  const c = [1, 1, 1, 1];
  if (word === "main") {
    let xt = -0.35;
    const yt = -1.2;
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt + 0.025, yt, 0], [xt + 0.075, yt, 0]], c);
    xt += 0.2;
    lines([[xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    return;
  }
  if (word === "start") {
    let xt = -0.45;
    const yt = -0.8;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt, 0], [xt + 0.1, yt, 0], [xt + 0.1, yt - 0.1, 0], [xt, yt - 0.1, 0]], c);
    xt += 0.2;
    lines([[xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt + 0.025, yt, 0], [xt + 0.075, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt, 0], [xt, yt, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    lines([[xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0]], c);
    return;
  }
  if (word === "retry") {
    let xt = -0.45;
    const yt = -0.8;
    // r
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt, 0], [xt, yt, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    // e
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt, yt, 0], [xt + 0.1, yt, 0]], c);
    xt += 0.2;
    // t
    lines([[xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0]], c);
    xt += 0.2;
    // r
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt, 0], [xt, yt, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    // y
    lineStrip([[xt, yt + 0.1, 0], [xt + 0.05, yt + 0.04, 0], [xt + 0.1, yt + 0.1, 0]], c);
    lines([[xt + 0.05, yt + 0.04, 0], [xt + 0.05, yt - 0.1, 0]], c);
    return;
  }
  if (word === "about") {
    let xt = -0.45;
    const yt = -1.22;
    lineStrip([[xt, yt - 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt + 0.025, yt, 0], [xt + 0.075, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.07, yt - 0.1, 0], [xt + 0.1, yt - 0.05, 0], [xt + 0.07, yt, 0], [xt + 0.1, yt + 0.05, 0], [xt + 0.07, yt + 0.1, 0], [xt, yt + 0.1, 0]], c);
    lines([[xt, yt, 0], [xt + 0.07, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    xt += 0.2;
    lines([[xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0]], c);
    return;
  }
  if (word === "polycube") {
    let xt = -0.8;
    const yt = 1.8;
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt, 0], [xt, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt + 0.05, yt + 0.04, 0], [xt + 0.1, yt + 0.1, 0]], c);
    lines([[xt + 0.05, yt + 0.04, 0], [xt + 0.05, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.07, yt - 0.1, 0], [xt + 0.1, yt - 0.05, 0], [xt + 0.07, yt, 0], [xt + 0.1, yt + 0.05, 0], [xt + 0.07, yt + 0.1, 0], [xt, yt + 0.1, 0]], c);
    lines([[xt, yt, 0], [xt + 0.07, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt, yt, 0], [xt + 0.1, yt, 0]], c);
    return;
  }
  if (word === "gameover") {
    let xt = -0.8;
    const yt = 0.5;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt, 0], [xt + 0.05, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt + 0.025, yt, 0], [xt + 0.075, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt, yt, 0], [xt + 0.1, yt, 0]], c);
    xt += 0.4;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt + 0.1, 0], [xt + 0.05, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
    xt += 0.2;
    lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
    lines([[xt, yt, 0], [xt + 0.1, yt, 0]], c);
    xt += 0.2;
    lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt, 0], [xt, yt, 0], [xt + 0.1, yt - 0.1, 0]], c);
    return;
  }
}

function drawPauseGlyph() {
  const c = [1, 1, 1, 1];
  let xt = -0.5;
  const yt = 0.0;
  renderer.lineWidth(2.8);
  lineStrip([[xt, yt - 0.1, 0], [xt, yt + 0.1, 0], [xt + 0.1, yt + 0.1, 0], [xt + 0.1, yt, 0], [xt, yt, 0]], c);
  xt += 0.2;
  lineStrip([[xt, yt - 0.1, 0], [xt + 0.05, yt + 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
  lines([[xt + 0.025, yt, 0], [xt + 0.075, yt, 0]], c);
  xt += 0.2;
  lineStrip([[xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0], [xt + 0.1, yt + 0.1, 0]], c);
  xt += 0.2;
  lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt, 0], [xt + 0.1, yt, 0], [xt + 0.1, yt - 0.1, 0], [xt, yt - 0.1, 0]], c);
  xt += 0.2;
  lineStrip([[xt + 0.1, yt + 0.1, 0], [xt, yt + 0.1, 0], [xt, yt - 0.1, 0], [xt + 0.1, yt - 0.1, 0]], c);
  lines([[xt, yt, 0], [xt + 0.1, yt, 0]], c);
  renderer.lineWidth(1.4);
  drawPolylines([
    [[0.78, 2.15, 0], [0.98, 2.24, 0], [0.78, 2.33, 0], [0.78, 2.15, 0]],
    [[0.72, 2.08, 0], [1.05, 2.08, 0], [1.05, 2.40, 0], [0.72, 2.40, 0], [0.72, 2.08, 0]],
  ], [0, 1, 1, 1]);
}

function drawStartMenuGlyphs() {
  if (state.about === 0) {
    drawMenuButtonBoxes();
    drawExactMenuWord("about");
    drawExactMenuWord("start");
  }
  if (state.about < 2) {
    renderer.lineWidth(2.8);
    drawExactMenuWord("polycube");
    renderer.lineWidth(1.4);
  }
}

// battle mode: WIN / LOSE / DRAW in the same hand-made line font as GAME OVER, in the place where GAME OVER was
function drawBattleWord(word) {
  const GL = {
    W: [[[0, 0.1], [0.025, -0.1], [0.05, 0], [0.075, -0.1], [0.1, 0.1]]],
    I: [[[0.02, 0.1], [0.08, 0.1]], [[0.05, 0.1], [0.05, -0.1]], [[0.02, -0.1], [0.08, -0.1]]],
    N: [[[0, -0.1], [0, 0.1], [0.1, -0.1], [0.1, 0.1]]],
    L: [[[0, 0.1], [0, -0.1], [0.1, -0.1]]],
    O: [[[0.1, 0.1], [0, 0.1], [0, -0.1], [0.1, -0.1], [0.1, 0.1]]],
    S: [[[0.1, 0.1], [0, 0.1], [0, 0], [0.1, 0], [0.1, -0.1], [0, -0.1]]],
    E: [[[0.1, 0.1], [0, 0.1], [0, -0.1], [0.1, -0.1]], [[0, 0], [0.1, 0]]],
    D: [[[0, 0.1], [0.07, 0.1], [0.1, 0.05], [0.1, -0.05], [0.07, -0.1], [0, -0.1], [0, 0.1]]],
    R: [[[0, -0.1], [0, 0.1], [0.1, 0.1], [0.1, 0], [0, 0], [0.1, -0.1]]],
    A: [[[0, -0.1], [0.05, 0.1], [0.1, -0.1]], [[0.025, 0], [0.075, 0]]],
  };
  const txt = word.toUpperCase(), col = word === 'win' ? [0.35, 1, 0.35, 1] : (word === 'lose' ? [1, 0.4, 0.4, 1] : [0.8, 0.8, 0.8, 1]);
  const yt = 0.5, xs = 0.05 - ((txt.length - 1) * 0.2 + 0.1) / 2;
  for (let i = 0; i < txt.length; i++) {
    const xt = xs + i * 0.2;
    for (const st of GL[txt[i]] || []) lineStrip(st.map((q) => [xt + q[0], yt + q[1], 0]), col);
  }
}

function drawGameOverGlyphs() {
  drawMenuButtonBoxes();
  drawExactMenuWord("main");
  drawExactMenuWord("retry");
  renderer.lineWidth(2.8);
  if (BATTLE) { const _w = window.PolyBattle && PolyBattle.result && PolyBattle.result(); if (_w) drawBattleWord(_w); }     // battle mode: WIN / LOSE / DRAW instead of GAME OVER
  else drawExactMenuWord("gameover");
  renderer.lineWidth(1.4);
  drawGameOverScorePanel();
}

function drawPauseScreen() {
  renderer.matrixMode("MODELVIEW");
  renderer.loadIdentity();
  renderer.clearColor(0, 0, 0, 0);
  renderer.clear(renderer.gl.COLOR_BUFFER_BIT | renderer.gl.DEPTH_BUFFER_BIT);
  renderer.viewport(0, state.activitysizey / 40, state.activitysizex, (state.activitysizey * 41) / 40);
  renderer.translatef(0, 0, -4);
  drawTexture(0, [-1, 2, -1, -1, -2, -1, 1, -2, -1, 1, 2, -1], [0.5, 0.5, 0.5, 1]);
  drawPauseGlyph();
}

function drawStartScreen() {
  renderer.matrixMode("MODELVIEW");
  renderer.loadIdentity();
  renderer.clearColor(0, 0, 0, 0);
  renderer.clear(renderer.gl.COLOR_BUFFER_BIT | renderer.gl.DEPTH_BUFFER_BIT);
  renderer.viewport(0, state.activitysizey / 40, state.activitysizex, (state.activitysizey * 41) / 40);
  renderer.translatef(0, 0, -4);
  const variants = [
    [-1, 2, -1, -1, -2, -1, 1, -2, -1, 1, 2, -1],
    [-1.5, 2.25, -1, -1.5, -3.75, -1, 1.5, -3.75, -1, 1.5, 2.25, -1],
    [-1.5, 3.075, -1, -1.5, -2.925, -1, 1.5, -2.925, -1, 1.5, 3.075, -1],
    [-1.5, 3.075, -1, -1.5, -2.925, -1, 1.5, -2.925, -1, 1.5, 3.075, -1],
    [-1.5, 3.075, -1, -1.5, -2.925, -1, 1.5, -2.925, -1, 1.5, 3.075, -1],
  ];
  if (state.about === 0) {
    const textureIndex = Math.min(state.about, Math.max(0, state.textures.length - 1));
    if (state.textures.length) {
      drawTexture(textureIndex, variants[state.about], [0.5, 0.5, 0.5, 1]);
    }
    drawStartMenuGlyphs();
    // Other games hint
    const _cw = overlayCanvas.width, _ch = overlayCanvas.height;
    const _fs = Math.max(9, Math.floor(_cw * 0.028));
    ctx2d.font = 'bold ' + _fs + 'px monospace';
    ctx2d.fillStyle = '#fff';
    ctx2d.textAlign = 'center';
    ctx2d.fillText('Also: Polynomino (2D) · Polytesseract (4D)', _cw / 2, _ch * 0.78);
    ctx2d.fillText('Switch in Game > Theme', _cw / 2, _ch * 0.78 + _fs * 1.3);
    if (BATTLE) { ctx2d.font = 'bold ' + Math.max(8, Math.floor(_cw * 0.032)) + 'px monospace'; ctx2d.fillStyle = '#8cf'; ctx2d.fillText('battle mode', _cw / 2, _ch * 0.215); }
  }
}

function drawGameOverScreen() {
  renderer.matrixMode("MODELVIEW");
  renderer.loadIdentity();
  renderer.clearColor(0, 0, 0, 0);
  renderer.clear(renderer.gl.COLOR_BUFFER_BIT | renderer.gl.DEPTH_BUFFER_BIT);
  renderer.viewport(0, state.activitysizey / 40, state.activitysizex, (state.activitysizey * 41) / 40);
  renderer.translatef(0, 0, -4);
  drawTexture(0, [-1, 2, -1, -1, -2, -1, 1, -2, -1, 1, 2, -1], [0.5, 0.5, 0.5, 1]);
  drawGameOverGlyphs();
}

function drawFrame() {
  handleTouches();
  if (state.ready && !state.startscreen && !state.pause && !state.goverflg) {
    updateFallingLogic();
  }

  if (state.startscreen === 1) { ctx2d.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); drawStartScreen(); }
  else if (state.goverflg === 1) { ctx2d.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); drawGameOverScreen(); }
  else if (state.pause) { ctx2d.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); drawPauseScreen(); }
  else drawScene3d();

  window.__polycubeAbout = state.startscreen === 1 ? state.about : -1;
  requestAnimationFrame(drawFrame);
}


// ---- battle mode: use a stored item on the own board ----
// Location-dependent items need a cell: the top of the tallest column is used (the item was not picked up at a spot).
// Items whose effect depends on a centre (range / row / column / top delete) cannot use the spot where they were eaten, because battle-mode items are used
// later. Their centre is the centre of a block: the block that is falling when the item is used (or, if none is falling, the next one), rounded to
// whole cells and kept on the board. The effect happens when that block has locked.
const BATTLE_POS = { 118: 1, 126: 1, 105: 1, 102: 1 };
const _bq = [];      // codes of position items (row / column / range / top delete) that wait for a single cube of their own
function battleMakeMono(blk) {         // the next block becomes a plain single cube: never a special block
  clear3d(blk, 0);
  const r = state.rawblock[0];
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) if (r[x][y][z] !== 0) blk[x][y][z] = 12;     // the yellow single cube of the mono-only item (a plain block: never special)
  state.nexthb = 0;
}
function battleApplyStored(code) {
  if (state.goverflg || state.startscreen) return;
  if (BATTLE_POS[code]) {              // the NEXT block to fall is a single cube (shown in the preview); the item acts at its centre when it has locked
    if (!state.nextblock._mono) { battleMakeMono(state.nextblock); state.nextblock._mono = code; } else _bq.push(code);
    return;
  }
  const cells = { tline: 0 }, keep = state.blk[0][0][0];
  const res = applyItemCell(code, 0, 0, 0, cells);
  if (res !== 'reset' && state.blk[0][0][0] === 256 && keep < 256 && ![5, 18, 19, 119, 200].includes(code)) state.blk[0][0][0] = keep;   // the used item is not a cell of the board
  if (res === 'reset') cells.tline = 0;
  settleBoard(cells);
  if (state._ovf) overflowDie();
}
function battleSnap() { return { bq: _bq.slice(), tn: state.nextblock._mono || 0, tw: state.nowblock._mono || 0, th: state.holdblock && state.holdblock._mono || 0 }; }       // for the AI's what-if runs
function battleRestore(b) { _bq.length = 0; for (const c of b.bq) _bq.push(c); state.nextblock._mono = b.tn; state.nowblock._mono = b.tw; if (state.holdblock) state.holdblock._mono = b.th; }
function battleLocked() {                       // called when a block has just been put on the board
  const code = state.nowblock._mono || 0;
  if (!code) return;
  state.nowblock._mono = 0;
  const sum = [0, 0, 0, 0]; let n = 0;
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++)  {
    if (!state.nowblock[x][y][z]) continue;
    sum[0] += x + state.blockpos[0]; sum[1] += y + state.blockpos[1]; sum[2] += z + state.blockpos[2];  n++;
  }
  if (!n) return;
  const cl = (v, hi) => Math.min(hi, Math.max(0, Math.round(v)));      // the centre, rounded, kept on the board
  const cx = cl(sum[0] / n, 6), cy = cl(sum[1] / n, 6), cz = cl(sum[2] / n, 25);
  window.__btCenter = [cx, cy, cz];   // (for tests)
  const cells = { tline: 0 };
  const res = applyItemCell(code, cx, cy, cz, cells);
  if (res === 'reset') cells.tline = 0;
  settleBoard(cells);
}
// a small row of slots right above the special-block description line (see drawItemInfo3d)
// battle mode (while a game is running, own window): everything above the control buttons is drawn at 2/3 size, the opponent column takes the left third
function battleBtnTop(w, h) { return overlayToPixel(0, -0.835)[1]; }
function battleXform() {
  const B = window.PolyBattle; if (!BATTLE || window.__btOpp || !B || !B.split) return null;
  const xf = B.xf || { s: 2 / 3, ox: state.activitysizex / 3 }, yb = battleBtnTop();      // (scale and left edge: set by battle.js from the room the opponent window leaves)
  return { s: xf.s, ox: xf.ox, oy: yb * (1 - xf.s) / 2 };
}
const BT_HUD_DX = 0.05;                 // battle mode: the score panel / minimap sit this much (x canvas width) closer to the block area
function battleExtent(w, h) { return [Math.min(battleSlotRectN(w, h)[0], battleBoardRectN(w, h)[0]), w * (0.97 - BT_HUD_DX)]; }   // the horizontal extent of everything above the buttons
function battleTr(r) { const X = battleXform(); return X ? [X.ox + X.s * r[0], X.oy + X.s * r[1], X.s * r[2], X.s * r[3]] : r; }
function battleViewport() {              // the viewport of the board / HUD part: the normal one, or in battle mode its 2/3 sized copy (the projection is orthographic: everything scales)
  const w = state.activitysizex, h = state.activitysizey, X = battleXform();
  if (X) renderer.viewport(X.ox, h - X.oy - X.s * h * 39 / 40, X.s * w, X.s * h * 41 / 40);
  else renderer.viewport(0, h / 40, w, (h * 41) / 40);
}
function battleHud(dir) {                // battle mode: shift the HUD (score panel + minimap) towards the block area (overlay units: the window width is 3 * viewK / 1.8)
  if (!battleXform()) return;
  renderer.translatef(dir * BT_HUD_DX * 3 * viewK(state.activitysizex, state.activitysizey) / 1.8, 0, 0);
}
function battleSlotRect(w, h) { return battleTr(battleSlotRectN(w, h)); }
function battleSlotRectN(w, h) {
  const [bx, by] = overlayToPixel(ITEM_OX, ITEM_OY), sq = w * 0.055;   // 1 x 10 square cells (narrow enough to stay clear of the minimap)
  const left = overlayToPixel(-0.45 - 0.305, ITEM_OY)[0];       // the left end of the box = the leftmost line of the leftmost rotation button (the control overlay is drawn at x = -0.45, its left buttons start at -0.305)
  const W = sq * 10, H = (W - 3) / 10 + 3;                      // exactly 10 square cells fit inside the box (1.5 px border all round)
  return [left, by - H - h * 0.02, W, H];
}
// inverse of overlayToPixel: canvas pixel -> overlay-space position
function pixelToOverlay(px, py) {
  const w = state.activitysizex, h = state.activitysizey, k = viewK(w, h);
  const ndcX = 2 * px / w - 1, ndcY = ((h - py - h / 40) / (h * 41 / 40)) * 2 - 1;
  return [ndcX * 1.5 * k / 1.8, (ndcY * 1.5 * k * h / w + 0.2) / 1.8];
}
// the item block images of the stored items (no border, no slot boxes: packed from the left). Called inside drawScene3d with the overlay matrix set.
function battleDrawSlots() {
  const B = window.PolyBattle; if (!B || !B.slots) return;
  const r = battleSlotRectN(state.activitysizex, state.activitysizey), sz = (r[2] - 3) / B.SLOTS, step = sz;
  for (let i = 0; i < B.slots.length; i++) {
    const [ox, oy] = pixelToOverlay(r[0] + 1.5 + (i + 0.5) * step, r[1] + r[3] / 2);   // packed from the left
    renderer.pushMatrix();
    renderer.translatef(ox, oy, 0);
    renderer.rotatef(state.wAngleX, 1, 0, 0);
    renderer.rotatef(state.wAngleY, 0, 1, 0);
    renderer.rotatef(state.wAngleZ, 0, 0, 1);
    drawBlockVisual(3, 3, 4.5, B.slots[i], ITEM_SCALE * 1.0, false);
    renderer.popMatrix();
  }
}
// ---- battle mode: the opponent is rendered HERE from a sanitised state (nothing is copied from the other page) ----
// every cell is only empty (0) / normal block (1) / special block (2): the type of a special block cannot be told
function btBlind() { return state.blindboard > now(); }      // (battleSnapshot has a local called 'now')
function battleSnapshot() {
  const cls = (v) => (v === 0 ? 0 : ((window.PolyND ? window.PolyND._isSpecial(v & 255) : ITEM_DESC[v & 255]) ? 2 : 1));   // the same rule as the AI's view of the opponent
  const blk = new Uint8Array(7 * 7 * 26), now = new Uint8Array(7 * 7 * 7); let i = 0, j = 0;
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 26; z++) blk[i++] = cls(state.blk[x][y][z]);
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) now[j++] = cls(state.nowblock[x][y][z]);
  return { blk, now, pos: state.blockpos.slice(), blind: btBlind() };       // (blind: the board is hidden from this player: its window is hidden for the opponent too)
}
function battleBoardRect(w, h) { return battleTr(battleBoardRectN(w, h)); }
function battleBoardRectN(w, h) { return [w * 0.03, h * 0.07, w * 0.55, h * 0.55]; }   // the block area (well + falling piece) of the default view
function battleMakeOpp(areaEl, slotEl) {
  const cvB = document.createElement('canvas'), cvS = document.createElement('canvas'), cvI = document.createElement('canvas');
  areaEl.appendChild(cvB); slotEl.appendChild(cvS); cvI.width = cvI.height = 64;
  let rB, rS, rI;
  try { rB = new window.FixedPipelineGL(cvB); rS = new window.FixedPipelineGL(cvS); rI = new window.FixedPipelineGL(cvI); } catch (e) { return null; }
  const oppBlk = create3d(7, 7, 26), oppNow = create3d(7, 7, 7);
  const fit = (c) => { const w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } };
  const HW = 0.1;                                    // item icons: a small orthographic view around one block
  function iconView(r, w, h, x, y) {
    r.matrixMode("PROJECTION"); r.orthof(-HW, HW, -HW, HW, 0.96, 20);
    r.matrixMode("MODELVIEW"); r.loadIdentity(); r.viewport(x, y, w, h); r.translatef(0, 0, -4);
  }
  return {
    draw(snap, codes) {
      fit(cvB); fit(cvS);
      const W = state.activitysizex, H = state.activitysizey, rc = battleBoardRectN(W, H), s = cvB.width / rc[2], h = cvB.height;
      let i = 0, j = 0;
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 26; z++) oppBlk[x][y][z] = snap.blk[i++];
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) oppNow[x][y][z] = snap.now[j++];
      const keep = { renderer, blk: state.blk, nowblock: state.nowblock, blockpos: state.blockpos, hideblock: state.hideblock, blindboard: state.blindboard, depthColor: state.depthColor };
      renderer = rB; _oppGray = true;
      state.blk = oppBlk; state.nowblock = oppNow; state.blockpos = snap.pos.slice(); state.hideblock = 0; state.blindboard = snap.blind ? 1e15 : 0; state.depthColor = false;
      try {
        rB.lineWidth(1.4);
        rB.matrixMode("MODELVIEW"); rB.loadIdentity();
        rB.clearColor(0, 0, 0, 1); rB.clear(rB.gl.COLOR_BUFFER_BIT | rB.gl.DEPTH_BUFFER_BIT);
        rB.matrixMode("PROJECTION"); const k = viewK(W, H);
        rB.orthof(-1.5 * k, 1.5 * k, (-1.5 * k * H) / W, (1.5 * k * H) / W, 0.96, 20);
        rB.matrixMode("MODELVIEW"); rB.loadIdentity();
        rB.viewport(-rc[0] * s, h + (H / 20 + rc[1]) * s - 41 * H * s / 40, W * s, 41 * H * s / 40);   // the block area of the design view fills this canvas
        rB.translatef(state.centerx - 0.6, state.centery, -4);
        rB.rotatef(state.wAngleX, 1, 0, 0); rB.rotatef(state.wAngleY, 0, 1, 0); rB.rotatef(state.wAngleZ, 0, 0, 1);
        drawBoardAndBlocks();
      } finally {
        _oppGray = false; renderer = keep.renderer; state.blk = keep.blk; state.nowblock = keep.nowblock; state.blockpos = keep.blockpos;
        state.hideblock = keep.hideblock; state.blindboard = keep.blindboard; state.depthColor = keep.depthColor;
      }
      // the opponent's stored items: real colours, packed from the left, 1 x 10 square cells
      renderer = rS;
      try {
        rS.clearColor(0.02, 0.02, 0.05, 1); rS.clear(rS.gl.COLOR_BUFFER_BIT | rS.gl.DEPTH_BUFFER_BIT);
        const sz = cvS.width / 10;
        for (let n = 0; n < codes.length && n < 10; n++) {
          iconView(rS, sz, sz, n * sz, cvS.height - sz);
          rS.rotatef(state.wAngleX, 1, 0, 0); rS.rotatef(state.wAngleY, 0, 1, 0); rS.rotatef(state.wAngleZ, 0, 0, 1);
          drawBlockVisual(3, 3, 4.5, codes[n], 0.055, false);
        }
      } finally { renderer = keep.renderer; }
    },
    icon(code, sprite) {
      const keep = renderer; renderer = rI;
      try {
        rI.lineWidth(1.4); rI.clearColor(0.03, 0.03, 0.08, 1); rI.clear(rI.gl.COLOR_BUFFER_BIT | rI.gl.DEPTH_BUFFER_BIT);
        iconView(rI, 64, 64, 0, 0);
        rI.rotatef(state.wAngleX, 1, 0, 0); rI.rotatef(state.wAngleY, 0, 1, 0); rI.rotatef(state.wAngleZ, 0, 0, 1);
        drawBlockVisual(3, 3, 4.5, code, 0.055, false);
        const g = sprite.getContext('2d'); g.clearRect(0, 0, sprite.width, sprite.height); g.drawImage(cvI, 0, 0, sprite.width, sprite.height);   // our own rendering, read straight after drawing
      } finally { renderer = keep; }
    }
  };
}
if (BATTLE) PolyBattle.attach({ itemDesc: (c) => ITEM_DESC[c], applyStored: battleApplyStored,
  isReady: () => !!state.ready, autostart: () => { state.startscreen = 0; },
  isPlaying: () => !!state.ready && !state.startscreen && !state.goverflg,
  stats: () => ({ score: state.goverflg ? state.oscore : state.score, lines: state.lines, level: state.level, over: state.goverflg }),
  pieceInfo: () => { const out = []; for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++)  if (state.nowblock[x][y][z]) out.push([x, y, z]); return { pos: state.blockpos.slice(), cells: out }; },
  boardRect: battleBoardRect, boardRectN: battleBoardRectN, extent: battleExtent, snapshot: battleSnapshot, makeOppRenderer: battleMakeOpp, oppScale: 0.5,   // the opponent window is half the size of my block area
  background: () => ({ url: EMBEDDED_TEXTURES[1] || './assets/texture1.bmp', dim: '0,0,0,0.6' }), slotRect: battleSlotRect, btnTop: battleBtnTop, restart: () => { state.goverflg = 0; },
  forceOver: () => { if (state.ready && !state.startscreen && !state.goverflg) { gover(); initBlockState(); } },   // the other side died: this game ends too
  overLayout: () => ({ resY: 0.255, msgY: 0.62, mask: [0.565, 0.705] }) });
// the START button (in battle mode the pairing window comes first)
function pressStart(then) { PolyBattle.begin(() => { state.startscreen = 0; state.about = 0; if (then) then(); }); }
if (window.PolyND) window.PolyND.attach({ pressStart, battleSnap: () => (BATTLE ? battleSnap() : null), battleRestore, dim: 3, state, move, tryHoldSwap, stickblock, removeline, calculatescore, execKey: _execKey, now, modelUrl: './web/ai-model-3d.js', modelVar: 'POLY_AI_MODEL_3D', battleUrl: './web/ai-battle-3d.js', battleVar: 'POLY_AI_BATTLE_3D' });
window.__poly = { gover: () => gover(), state, init: () => initBlockState(), execKey: (c) => _execKey(c), move: (a, d) => move(a, d), rotate: (a, d) => rotate(a, d), tryHoldSwap: () => tryHoldSwap(), now: () => now() };

async function boot() {
  resize();
  await tryLoadTextures();
  state.rawblock = RAWBLOCK_SOURCE;
  initBlockState();
  state.ready = true;
  requestAnimationFrame(drawFrame);
}

window.addEventListener("resize", resize);
boot().catch((error) => {
  if (hud) hud.textContent = `boot failed\n${error.message}`;
  requestAnimationFrame(drawFrame);
});
})();
