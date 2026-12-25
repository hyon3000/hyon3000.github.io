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

function create4d(x, y, z, w, value = 0) {
  return Array.from({ length: x }, () =>
    Array.from({ length: y }, () =>
      Array.from({ length: z }, () => Array.from({ length: w }, () => value))),
  );
}

function clone3d(src) {
  return src.map((plane) => plane.map((row) => row.slice()));
}

function clone4d(src) {
  return src.map((a) => a.map((b) => b.map((c) => c.slice())));
}

function clear4d(arr, value = 0) {
  for (let x = 0; x < arr.length; x++)
    for (let y = 0; y < arr[x].length; y++)
      for (let z = 0; z < arr[x][y].length; z++) {
        const row = arr[x][y][z];                       // (a plain loop: much faster than fill() for short rows)
        for (let w = 0; w < row.length; w++) row[w] = value;
      }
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

const state = window.__ptState = {
  ready: false,
  activitysizex: 1,
  activitysizey: 1,
  startscreen: 1,
  goverflg: 0,
  about: 0,
  pause: false,
  depthColor: false,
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
  tts2: false,
  rotMode4D: false, // false=XYZ rotation, true=XYW rotation
  upd: false,
  ul: 0,
  timestamp: 0,
  doubleTapState: { lastUpTime: 0, lastUpX: 0, lastUpY: 0 },
  vkspace: false,
  vkspace2: false,
  touchIds: new Map(),
  pointerPositions: new Map(),
  textures: [],
  rawblock: null,
  b: [create4d(7, 7, 7, 7), create4d(7, 7, 7, 7), create4d(7, 7, 7, 7), create4d(7, 7, 7, 7)],
  rbt: Array.from({ length: 6 }, () =>
    Array.from({ length: 2 }, () => create4d(7, 7, 7, 7))),
  nowblock: null,
  nextblock: null,
  holdblock: null,
  blk: create4d(7, 7, 26, 7),
  blockpos: [0, 0, 14, 0],
  blockpostmp: [0, 0, 14, 0],
  wAngleXW: 0,
  wAngleYW: 0,
  wAngleZW: 0,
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
  reinforce: 0,
};

// Item description overlay
window.itemsEnabled = new URLSearchParams(window.location.search).get('items') !== '0';
var itemsEnabled = window.itemsEnabled;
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
  102:'상단삭제: 위의 블록 모두 제거', 104:'모노전용: 1칸 블록만', 105:'종렬삭제: 해당 열 삭제', 106:'W열삭제', 116:'-2줄: 바닥 2줄 제거', 117:'+2줄: 바닥에 2줄 추가',
  118:'범위삭제: 주변 열 전체삭제', 119:'전체삭제: 판 전체 클리어', 120:'시한폭탄: 3턴후 폭발', 121:'시한폭탄: 2턴후 폭발', 122:'시한폭탄: 1턴후 폭발',
  123:'시한폭탄: 폭발 임박', 124:'-3줄: 바닥 3줄 제거', 125:'+1줄: 바닥에 1줄 추가', 126:'횡렬삭제: 해당 행 삭제', 127:'폭탄변환: 30%확률 폭탄화',
  204:'강화: 20턴간 효과 2배 (강화 중 또 먹으면 게임 끝까지)',
} : {
  1:'Self-Destruct: 3x3x3 boom', 2:'Conceal: Hide piece 10t', 200:'Mirror: Flip board', 19:'Zigzag: Shuffle each layer', 4:'Score Boost: x4 (stack x16)', 5:'Item Clear: Remove items',
  6:'No Preview: Hide next 20t', 8:'Speed Up: x2.5', 9:'Slow Down: x0.4', 10:'Hold Lock: 15 turns', 11:'Obstacle: 3 random',
  16:'Blind: Hide board 10sec', 17:'Bomb x5: Next 5 have bombs', 18:'Hole: Remove 30% blocks', 91:'Rot Lock: 10 turns', 20:'Gap Clear: Remove gaps', 21:'Simplify: ≤3 cells 8 turns',
  22:'PentaForce: ≥5 cells 8 turns', 30:'Pierce: Destroy in path', 31:'Cancel: Mutual delete', 102:'Top Clear: All above', 104:'Mono Only: 1-cell 10 turns',
  105:'Col Del: Delete column', 106:'W Del', 116:'-2 Lines: Remove 2', 117:'+2 Lines: Add 2 lines', 118:'Range Del: 3x3 columns', 119:'Full Clear: Wipe board',
  120:'Time Bomb: 3t to blow', 121:'Time Bomb: 2t to blow', 122:'Time Bomb: 1t to blow', 123:'Time Bomb: Imminent',
  124:'-3 Lines: Remove 3', 125:'+1 Line: Add 1 line', 126:'Row Del: Delete row', 127:'Bomb Convert: 30% bomb',
  204:'Enforcement: x2 effects 20t (again while active: until game over)',
};
// battle mode: the score-boost block steals the items from the opponent's slots (see ../battle.js)
if (BATTLE) ITEM_DESC[4] = _isKo ? '강탈: 상대에게 쓰면 상대 슬롯 아이템을 전부 뺏음' : 'Steal: on the opponent = take all its slot items';
const ITEM_GOOD = new Set([1,4,9,20,21,30,31,102,104,105,106,116,117,118,119,124,125,126]);

const texcoords = [
  0, 1,
  0, 0,
  1, 0,
  1, 1,
];
const texcoordsTiled = [
  0, 3,
  0, 0,
  3, 0,
  3, 3,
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

function findPointerForSlot(slot) {
  for (const [pointerId, s] of state.touchIds.entries()) {
    if (s === slot) return pointerId;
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
  if (touch.flag === 2 || touch.flag === 1) touch.flag = 3;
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
const _rotTicket = {};  // true = can rotate (ticket available)

function _execKey(code) {
  if (state.goverflg || state.startscreen || state.pause) return;
  if (code === "Space") { state.vkspace2 = true; return; }
  if (code === "Enter") {
    const _hb = state.nowblock;
    while (!move(2, -1)) { if (state.nowblock !== _hb) break; }
    if (state.nowblock !== _hb) { state.timestamp = now(); return; }
    if (stickblock()) { gover(); initBlockState(); return; }
    { const _rl = removeline(); calculatescore(_rl); if (state._ovf) overflowDie(); if (state.reinforce > 0 && _rl > 0) state.reinforce = Math.max(0, state.reinforce - _rl); }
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
  if (code === "Slash") { state.depthColor = !state.depthColor; return; }
  if (code === "Comma") { move(3, -1); return; }
  if (code === "Period") { move(3, 1); return; }
  if (code === "KeyA") { rotate(0, -1); return; } // XY CW
  if (code === "KeyZ") { rotate(0, 1); return; }  // XY CCW
  if (code === "KeyS") { rotate(1, -1); return; } // YZ CW
  if (code === "KeyX") { rotate(1, 1); return; }  // YZ CCW
  if (code === "KeyD") { rotate(2, -1); return; } // XZ CW
  if (code === "KeyC") { rotate(2, 1); return; }  // XZ CCW
  if (code === "KeyF") { rotate(3, -1); return; } // XW CW
  if (code === "KeyV") { rotate(3, 1); return; }  // XW CCW
  if (code === "KeyG") { rotate(4, -1); return; } // YW CW
  if (code === "KeyB") { rotate(4, 1); return; }  // YW CCW
  if (code === "KeyH") { rotate(5, -1); return; } // ZW CW
  if (code === "KeyN") { rotate(5, 1); return; }  // ZW CCW
  if (code === "ShiftLeft" || code === "ShiftRight") { tryHoldSwap(); return; }
}

function _isRotKey(code) {
  return "KeyZ KeyX KeyC KeyV KeyA KeyS KeyB KeyN KeyD KeyF KeyG KeyH".indexOf(code) >= 0;
}
function _isMoveKey(code) {
  return "ArrowLeft ArrowRight ArrowUp ArrowDown Comma Period".indexOf(code) >= 0;
}

window.addEventListener("keydown", (event) => {
  const code = event.code;
  if (event.ctrlKey || event.altKey || event.metaKey) return;   // browser shortcuts are not moves
  if (event.repeat && (code === "Enter" || code === "ShiftLeft" || code === "ShiftRight" || code === "Slash")) return;   // one drop / hold / toggle per press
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
    // Delay cleanup — if repeat keydown comes within 15ms, it cancels this
    _moveUpTimer[code] = setTimeout(() => {
      if (_keyRepeatTimers[code]) {
        clearTimeout(_keyRepeatTimers[code]);
        clearInterval(_keyRepeatTimers[code]);
        delete _keyRepeatTimers[code];
      }
      delete _moveUpTimer[code];
    }, 15);
  } else {
    if (_keyRepeatTimers[code]) {
      clearTimeout(_keyRepeatTimers[code]);
      clearInterval(_keyRepeatTimers[code]);
      delete _keyRepeatTimers[code];
    }
  }
  if (_isRotKey(code) || code === "Enter") _rotTicket['_t' + code] = setTimeout(() => { _rotTicket[code] = true; }, 15);
  if (code === "Space") {
    state.vkspace2 = false;
  }
});

// the keyup never arrives once the window has lost the focus: release the held keys
window.addEventListener("blur", () => {
  for (const code in _keyRepeatTimers) { clearTimeout(_keyRepeatTimers[code]); clearInterval(_keyRepeatTimers[code]); delete _keyRepeatTimers[code]; }
  for (const code in _rotTicket) if (!code.startsWith('_t')) _rotTicket[code] = true;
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
  for (let i = 0; i < 7; i += 1) {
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
  for (let x = 0; x < arr.length; x += 1) {
    for (let y = 0; y < arr[x].length; y += 1) {
      arr[x][y].fill(value);
    }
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
  clear4d(state.b[2], 0);
  let blkcnt = 0;
  let x = 2;
  let y = 2;
  let z = 2;
  let w = 3;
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
  let xh = 0, xl = 6;
  let yh = 0, yl = 6;
  let zh = 0, zl = 6;
  let wh = 0, wl = 6;
  while (blkcnt < blockcnt) {
    if (state.b[2][x][y][z][w] === 0) {
      blkcnt += 1;
      const _rv2={6:207,7:206,8:205,9:203,10:202,11:201,12:199,13:198,14:197}; state.b[2][x][y][z][w] = _rv2[blockcnt] || (158+blockcnt);
      if (x >= xh) xh = x; if (x <= xl) xl = x;
      if (y >= yh) yh = y; if (y <= yl) yl = y;
      if (z >= zh) zh = z; if (z <= zl) zl = z;
      if (w >= wh) wh = w; if (w <= wl) wl = w;
    }
    switch (randInt(8)) {
      case 0: x = Math.min(6, x + 1); break;
      case 1: x = Math.max(0, x - 1); break;
      case 2: y = Math.min(6, y + 1); break;
      case 3: y = Math.max(0, y - 1); break;
      case 4: z = Math.min(6, z + 1); break;
      case 5: z = Math.max(0, z - 1); break;
      case 6: w = Math.min(6, w + 1); break;
      default: w = Math.max(0, w - 1); break;
    }
  }
  xl = Math.floor((xl + xh) / 2) - 3;
  yl = Math.floor((yl + yh) / 2) - 3;
  zl = Math.floor((zl + zh) / 2) - 3;
  wl = Math.floor((wl + wh) / 2) - 3;
  for (let xi = 0; xi < 7; xi += 1) {
    for (let yi = 0; yi < 7; yi += 1) {
      for (let zi = 0; zi < 7; zi += 1) {
        for (let wi = 0; wi < 7; wi += 1) {
          const sx = xi + xl, sy = yi + yl, sz = zi + zl, sw = wi + wl;
          state.rawblock[56][xi][yi][zi][wi] =
            sx >= 0 && sx <= 6 && sy >= 0 && sy <= 6 && sz >= 0 && sz <= 6 && sw >= 0 && sw <= 6
              ? state.b[2][sx][sy][sz][sw]
              : 0;
        }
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
  clear4d(state.blk, 0);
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
  clear4d(state.holdblock, 0);
  if (itemsEnabled) {
    let _hv = 4;
    const _mr = randInt(100);
    if (_mr < 10) _hv = 1;
    else if (_mr < 20) { _hv = 30; state.holdhb = 1; }
    else if (_mr < 60) _hv = 31;
    else {
      const _u = randInt(250000);
      if(_u<100)_hv=116;else if(_u<400)_hv=117;else if(_u<700)_hv=118;else if(_u<720)_hv=119;else if(_u<1520)_hv=104;else if(_u<2020)_hv=120;else if(_u<3020)_hv=121;else if(_u<3720)_hv=122;else if(_u<4020)_hv=123;else if(_u<4070)_hv=124;else if(_u<4870)_hv=125;else if(_u<5120)_hv=91;else if(_u<5220)_hv=102;else if(_u<5420)_hv=126;else if(_u<5620)_hv=105;else if(_u<5820)_hv=106;else if(_u<6120)_hv=127;else if(_u<6220)_hv=17;else if(_u<6420)_hv=20;else if(_u<7220)_hv=21;else if(_u<8020)_hv=22;else if(_u<8270)_hv=16;else if(_u<8470)_hv=11;else if(_u<8720)_hv=2;else if(_u<9720)_hv=8;else if(_u<10720)_hv=9;else if(_u<10970)_hv=10;else if(_u<11970)_hv=5;else if(_u<12220)_hv=6;else if(_u<12520)_hv=204;else if(_u<14770)_hv=120;else if(_u<24770)_hv=200;else if(_u<25070)_hv=19;else if(_u<25370)_hv=18;
    }
    if (BATTLE && _hv === 4 && randInt(16) !== 0) _hv = 65;   // battle mode: the score-boost block is 1/16 as common
    state.holdblock[3][3][3][3] = _hv;
  } else { state.holdblock[3][3][3][3] = 65; }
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
    return 11 + randInt(26); // penta+ (index 11-36)
  }
  let t = randInt(100);
  if (t < b1) t = 0;
  else if (t < b2) t = 1;
  else if (t < b3) t = 2 + randInt(2);
  else if (t < b4) t = 4 + randInt(7); // 7 free tetratesseracts
  else if (t < b5) t = 11 + randInt(26); // 26 free pentatesseracts (indices 11-36)
  else return hexaPlusIndex();
  return t;
}

// Hexa+ special blocks: I6(37), 2x2x2x1(38), 3x3x1x1(39), I7(40), 2x2x2x2(41), dynamic(56)
function hexaPlusIndex() {
  const r = randInt(3);
  if (r === 0) { createNewBlock(); return 56; }
  return 37 + randInt(5); // indices 37-41
}

function applySpecialAging() {
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 26; z += 1) {
        for (let w = 0; w < 7; w += 1) {
        const value = state.blk[x][y][z][w];
        if (120 <= value && value < 123) {
          state.blk[x][y][z][w] += 1;
        } else if (value === 123) {
          if (window.__ev) window.__ev.boom++;
          const _tbR = state.reinforce > 0 ? 2 : 1;
          for (let x2 = x - _tbR; x2 <= x + _tbR; x2 += 1) {
            for (let y2 = y - _tbR; y2 <= y + _tbR; y2 += 1) {
              for (let z2 = z - _tbR; z2 <= z + _tbR; z2 += 1) {
                for (let w2 = w - _tbR; w2 <= w + _tbR; w2 += 1) {
                if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && z2 >= 0 && z2 < 26 && w2 >= 0 && w2 < 7) {
                  state.blk[x2][y2][z2][w2] = randInt(4) !== 0 ? 98 : 0;
                }
                }
              }
            }
          }
        } else if (value === 32) {
          for (let x2 = x - 1; x2 <= x + 1; x2 += 1) {
            for (let y2 = y - 1; y2 <= y + 1; y2 += 1) {
              for (let z2 = z - 1; z2 <= z + 1; z2 += 1) {
                for (let w2 = w - 1; w2 <= w + 1; w2 += 1) {
                if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && z2 >= 0 && z2 < 26 && w2 >= 0 && w2 < 7) {
                  state.blk[x2][y2][z2][w2] = 0;
                }
                }
              }
            }
          }
        }
        }
      }
    }
  }
}

function assignCellFromProbability(baseIndex, x, y, z, w) {
  const raw = state.rawblock[baseIndex][x][y][z][w];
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
  if (u < 7870) return 126;   // 횡렬삭제: 0.015%
  if (u < 8020) return 105;   // 종렬삭제: 0.015%
  if (u < 8120) return 106;   // W열삭제: 0.01%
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
      [4900, 127], [9800, 106], [9800, 1], [12250, 2], [49000, 5], [12250, 6], [40000, 4], [4900, 19], [4900, 18],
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
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) {
    const src = raw[x][y][z], dst = state.nextblock[x][y][z];
    for (let w = 0; w < 7; w++) dst[w] = src[w] === 0 ? 0 : assignCellFromProbability(baseIndex, x, y, z, w);   // (an empty cell draws no random number)
  }

  // simplify2: special block assignment
  if (state.simplify2 > 0) {
    const _sr = randInt(100);
    if (_sr < 40) {
      for (let x=0;x<7;x++) for (let y=0;y<7;y++) for (let z=0;z<7;z++) for (let w=0;w<7;w++) if (state.nextblock[x][y][z][w] !== 0) state.nextblock[x][y][z][w] = 31;
      state.nexthb = 0;
    } else if (_sr < 50) {
      const _sv = randInt(2) === 0 ? 30 : 1;
      if (_sv === 30) state.nexthb = 1;
      for (let x=0;x<7;x++) for (let y=0;y<7;y++) for (let z=0;z<7;z++) for (let w=0;w<7;w++) if (state.nextblock[x][y][z][w] !== 0) state.nextblock[x][y][z][w] = _sv;
    }
  }
  // Reinforce upgrade: mono pierce/cancel → 2-3 cell pierce/cancel
  if (state._rfUpgrade) {
    const _rfCode = state._rfUpgrade;
    state._rfUpgrade = 0;
    const _rfIdx = 2 + randInt(2);
    if (state.rawblock && _rfIdx < state.rawblock.length) {
      clear4d(state.nextblock, 0);
      for (let x=0;x<7;x++) for (let y=0;y<7;y++) for (let z=0;z<7;z++) for (let w=0;w<7;w++) {
        if (state.rawblock[_rfIdx][x][y][z][w] !== 0) state.nextblock[x][y][z][w] = _rfCode;
      }
      if (_rfCode === 30) state.nexthb = 1;
      else state.nexthb = 0;
    }
  }

  state.nextblock._mono = 0;
  if (BATTLE && _bq.length) { battleMakeMono(state.nextblock); state.nextblock._mono = _bq.shift(); }   // battle mode: the block after a position item is a plain single tesseract of its own

  state.blockpos[0] = 0;
  state.blockpos[1] = 0;
  state.blockpos[2] = 19;   // the next block is turned above everything: a block just locked may still stand where the new one enters
  state.blockpos[3] = 0;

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
  [0, 0, (x, y, z, w) => [y, 6 - x, z, w]],
  [0, 1, (x, y, z, w) => [6 - y, x, z, w]],
  [1, 0, (x, y, z, w) => [x, z, 6 - y, w]],
  [1, 1, (x, y, z, w) => [x, 6 - z, y, w]],
  [2, 0, (x, y, z, w) => [z, y, 6 - x, w]],
  [2, 1, (x, y, z, w) => [6 - z, y, x, w]],
  [3, 0, (x, y, z, w) => [w, y, z, 6 - x]],
  [3, 1, (x, y, z, w) => [6 - w, y, z, x]],
  [4, 0, (x, y, z, w) => [x, w, z, 6 - y]],
  [4, 1, (x, y, z, w) => [x, 6 - w, z, y]],
  [5, 0, (x, y, z, w) => [x, y, w, 6 - z]],
  [5, 1, (x, y, z, w) => [x, y, 6 - w, z]],
];
function rotate2() {
  const cells = pieceCells(state.nowblock), dst = state.b[2];
  for (let t = 0; t < PREVIEW_TURNS.length; t++) {
    const [plane, dir, turn] = PREVIEW_TURNS[t];
    const out = state.rbt[plane][dir], last = t === PREVIEW_TURNS.length - 1;
    clear4d(out, 0);
    if (last) clear4d(dst, 0);
    for (let i = 0; i < cells.length; i += 4) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
      const value = state.nowblock[x][y][z][w], p = turn(x, y, z, w);
      out[p[0]][p[1]][p[2]][p[3]] = value;
      if (last) dst[p[0]][p[1]][p[2]][p[3]] = value;
    }
  }
}

function _com4d(blk, cells = pieceCells(blk)) {
  const n = cells.length / 4;
  let sx = 0, sy = 0, sz = 0, sw = 0;
  for (let i = 0; i < cells.length; i += 4) { sx += cells[i]; sy += cells[i + 1]; sz += cells[i + 2]; sw += cells[i + 3]; }
  return n ? [Math.round(sx / n), Math.round(sy / n), Math.round(sz / n), Math.round(sw / n)] : [3, 3, 3, 3];
}

function _checkRotated4d(temp, dx, dy, dz, dw, cells = pieceCells(temp)) {
  for (let i = 0; i < cells.length; i += 4) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
    const bx = x + state.blockpos[0] + dx;
    const by = y + state.blockpos[1] + dy;
    const bz = z + state.blockpos[2] + dz;
    const bw = w + state.blockpos[3] + dw;
    if (bx < 0 || bx > 6 || by < 0 || by > 6 || bz < 0 || bz > 25 || bw < 0 || bw > 6) return false;
    const v = state.blk[bx][by][bz][bw];
    if (v !== 0 && v !== 31) return false;
  }
  return true;
}

function _applyRotated4d(temp) {
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) {
    const src = temp[x][y][z], dst = state.nowblock[x][y][z];
    for (let w = 0; w < 7; w++) {
      dst[w] = src[w];
      if (dst[w] !== 0 && state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]][w + state.blockpos[3]] === 31) {
        dst[w] = 0;
        state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]][w + state.blockpos[3]] = 0;
      }
    }
  }
}

// noPreview: the caller redraws the previews itself afterwards (rotate2)
function rotate(pos, deg, noPreview) {
  if (state.spinlock !== 0) return 0;
  if ((deg & 3) === 0) return 0;

  const cells = pieceCells(state.nowblock);
  const [cx, cy, cz, cw] = _com4d(state.nowblock, cells);

  const temp = state.b[2];
  clear4d(temp, 0);
  for (let i = 0; i < cells.length; i += 4) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
    const value = state.nowblock[x][y][z][w];
    if (pos === 0) {
      if ((deg & 3) === 1) temp[6 - y][x][z][w] = value;
      else if ((deg & 3) === 2) temp[6 - y][6 - x][z][w] = value;
      else temp[y][6 - x][z][w] = value;
    } else if (pos === 1) {
      if ((deg & 3) === 1) temp[x][6 - z][y][w] = value;
      else if ((deg & 3) === 2) temp[x][6 - z][6 - y][w] = value;
      else temp[x][z][6 - y][w] = value;
    } else if (pos === 2) {
      if ((deg & 3) === 1) temp[6 - z][y][x][w] = value;
      else if ((deg & 3) === 2) temp[6 - z][y][6 - x][w] = value;
      else temp[z][y][6 - x][w] = value;
    } else if (pos === 3) {
      if ((deg & 3) === 1) temp[6 - w][y][z][x] = value;
      else if ((deg & 3) === 2) temp[6 - w][y][z][6 - x] = value;
      else temp[w][y][z][6 - x] = value;
    } else if (pos === 4) {
      if ((deg & 3) === 1) temp[x][6 - w][z][y] = value;
      else if ((deg & 3) === 2) temp[x][6 - w][z][6 - y] = value;
      else temp[x][w][z][6 - y] = value;
    } else {
      if ((deg & 3) === 1) temp[x][y][6 - w][z] = value;
      else if ((deg & 3) === 2) temp[x][y][6 - w][6 - z] = value;
      else temp[x][y][w][6 - z] = value;
    }
  }

  // Compensate center of mass drift
  const turned = pieceCells(temp);
  const [nx, ny, nz, nw] = _com4d(temp, turned);
  const comDx = cx - nx, comDy = cy - ny, comDz = cz - nz, comDw = cw - nw;
  if (comDx !== 0 || comDy !== 0 || comDz !== 0 || comDw !== 0) {
    let canShift = true;
    const values = [];
    for (let i = 0; i < turned.length; i += 4) {
      values.push(temp[turned[i]][turned[i + 1]][turned[i + 2]][turned[i + 3]]);
      const tx = turned[i] + comDx, ty = turned[i + 1] + comDy, tz = turned[i + 2] + comDz, tw = turned[i + 3] + comDw;
      if (tx < 0 || tx >= 7 || ty < 0 || ty >= 7 || tz < 0 || tz >= 7 || tw < 0 || tw >= 7) canShift = false;
    }
    if (canShift) {
      clear4d(temp, 0);
      for (let i = 0, n = 0; i < turned.length; i += 4, n++) temp[turned[i] + comDx][turned[i + 1] + comDy][turned[i + 2] + comDz][turned[i + 3] + comDw] = values[n];
    }
  }

  // Try basic rotation
  const target = comDx !== 0 || comDy !== 0 || comDz !== 0 || comDw !== 0 ? pieceCells(temp) : turned;   // (shifted: list it again)
  if (_checkRotated4d(temp, 0, 0, 0, 0, target)) {
    _applyRotated4d(temp);
    if (!noPreview) rotate2();
    return 0;
  }

  // Wall kick: try offsets
  const kicks = [
    [1,0,0,0],[-1,0,0,0],[0,1,0,0],[0,-1,0,0],[0,0,-1,0],[0,0,0,1],[0,0,0,-1],
    [1,1,0,0],[1,-1,0,0],[-1,1,0,0],[-1,-1,0,0],
    [1,0,-1,0],[-1,0,-1,0],[0,1,-1,0],[0,-1,-1,0],
    [1,0,0,1],[-1,0,0,1],[0,1,0,1],[0,-1,0,1],
    [1,0,0,-1],[-1,0,0,-1],[0,1,0,-1],[0,-1,0,-1],
    [2,0,0,0],[-2,0,0,0],[0,2,0,0],[0,-2,0,0],[0,0,-2,0],[0,0,0,2],[0,0,0,-2],
  ];
  for (const [kx, ky, kz, kw] of kicks) {
    if (_checkRotated4d(temp, kx, ky, kz, kw, target)) {
      state.blockpos[0] += kx;
      state.blockpos[1] += ky;
      state.blockpos[2] += kz;
      state.blockpos[3] += kw;
      _applyRotated4d(temp);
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

// The occupied cells of a piece box as [x, y, z, w, x, y, z, w, ...] in x, y, z, w order. The loops over a piece walk this list instead of all 2401
// cells of the box (the computer player hard-drops hundreds of candidate pieces per decision).
function pieceCells(blk) {
  const cells = [];
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) {
    const row = blk[x][y][z];
    for (let w = 0; w < 7; w++) if (row[w] !== 0) cells.push(x, y, z, w);
  }
  return cells;
}

function move(pos, deg) {
  let cells = pieceCells(state.nowblock);
  // Pre-check: if ANY cell hard-stops, reject move without cancellation
  if (state.nowhb === 0) {
    const _tp = [state.blockpos[0], state.blockpos[1], state.blockpos[2], state.blockpos[3]];
    _tp[pos] += deg;
    for (let i = 0; i < cells.length; i += 4) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
      const bx = x + _tp[0], by = y + _tp[1], bz = z + _tp[2], bw = w + _tp[3];
      if (bx < 0 || bx > 6 || by < 0 || by > 6 || bw < 0 || bw > 6 || bz < 0 || bz > 25) return 1;
      const cell = state.blk[bx][by][bz][bw];
      const myVal = state.nowblock[x][y][z][w];
      if ((cell === 31 && myVal !== 31) || (myVal === 31 && cell !== 0 && cell !== 31)) continue;
      if (cell !== 0) return 1;
    }
  }
  else if (state.nowhb === 1) {
    const _tp = [state.blockpos[0], state.blockpos[1], state.blockpos[2], state.blockpos[3]];
    _tp[pos] += deg;
    for (let i = 0; i < cells.length; i += 4) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
      const bx = x + _tp[0], by = y + _tp[1], bz = z + _tp[2], bw = w + _tp[3];
      if (bx < 0 || bx > 6 || by < 0 || by > 6 || bw < 0 || bw > 6 || bz < 0 || bz > 25) return 1;
    }
  }

  for (;;) {
    let restart = false;
    state.blockpostmp[0] = state.blockpos[0];
    state.blockpostmp[1] = state.blockpos[1];
    state.blockpostmp[2] = state.blockpos[2];
    state.blockpostmp[3] = state.blockpos[3];
    state.blockpostmp[pos] += deg;

    for (let i = 0; i < cells.length; i += 4) {
      const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
      const bx = x + state.blockpostmp[0];
      const by = y + state.blockpostmp[1];
      const bz = z + state.blockpostmp[2];
      const bw = w + state.blockpostmp[3];
      if (bx < 0 || bx > 6 || by < 0 || by > 6 || bw < 0 || bw > 6) return 1;
      if (bz < 0) {
        return 1;
      }
      if (bz > 25) return 1;

      const cell = state.blk[bx][by][bz][bw];
      if (state.nowhb === 0) {
        if (cell === 31 && state.nowblock[x][y][z][w] !== 31) {
          state.blk[bx][by][bz][bw] = 0;
          state.nowblock[x][y][z][w] = 0;
          let hasAny = false;
          for (let x2 = 0; x2 < 7 && !hasAny; x2 += 1) {
            for (let y2 = 0; y2 < 7 && !hasAny; y2 += 1) {
              for (let z2 = 0; z2 < 7 && !hasAny; z2 += 1) {
                for (let w2 = 0; w2 < 7; w2 += 1) {
                if (state.nowblock[x2][y2][z2][w2] !== 0) {
                  hasAny = true;
                  break;
                }
                }
              }
            }
          }
          if (!hasAny) setnextblock();
          state.score += 40;
          restart = true;
          break;
        }
        if (state.nowblock[x][y][z][w] === 31 && cell !== 0 && cell !== 31) {
          state.blk[bx][by][bz][bw] = 0;
          state.nowblock[x][y][z][w] = 0;
          let hasAny2 = false;
          for (let x2 = 0; x2 < 7 && !hasAny2; x2 += 1) for (let y2 = 0; y2 < 7 && !hasAny2; y2 += 1) for (let z2 = 0; z2 < 7 && !hasAny2; z2 += 1) for (let w2 = 0; w2 < 7; w2 += 1) { if (state.nowblock[x2][y2][z2][w2] !== 0) { hasAny2 = true; break; } }
          if (!hasAny2) setnextblock();
          state.score += 40;
          restart = true;
          break;
        }
        if (cell) return 1;
      } else if (state.nowhb === 1) {
        if (cell === 31 || cell === 30) {
          state.blk[bx][by][bz][bw] = 0;
          state.nowblock[x][y][z][w] = 0;
          let hasAny3 = false;
          for (let x2 = 0; x2 < 7 && !hasAny3; x2 += 1) for (let y2 = 0; y2 < 7 && !hasAny3; y2 += 1) for (let z2 = 0; z2 < 7 && !hasAny3; z2 += 1) for (let w2 = 0; w2 < 7; w2 += 1) { if (state.nowblock[x2][y2][z2][w2] !== 0) { hasAny3 = true; break; } }
          if (!hasAny3) setnextblock();
          state.score += 40;
          restart = true;
          break;
        }
        state.blk[bx][by][bz][bw] = 0;
      }
          }

    if (restart) {
      cells = pieceCells(state.nowblock);   // cells were destroyed (or the next piece came)
      continue;
    }

    state.blockpos[0] = state.blockpostmp[0];
    state.blockpos[1] = state.blockpostmp[1];
    state.blockpos[2] = state.blockpostmp[2];
    state.blockpos[3] = state.blockpostmp[3];
    return 0;
  }
}

// coords4d: array of [x, y, w] tuples; z is the plane level
// effect of ONE item cell (code) at (x, y, z, w); cells.tline collects the +/- line items. Shared by line clears and by battle-mode slots.
function applyItemCell(code, x, y, z, w, cells) {
    if (code === 116) { cells.tline -= state.reinforce > 0 ? 4 : 2; state.blk[x][y][z][w] = 256; }
    else if (code === 117) { cells.tline += state.reinforce > 0 ? 4 : 2; state.blk[x][y][z][w] = 256; }
    else if (code === 118) {
      state.blk[x][y][z][w] = 256;
      const _rdr = state.reinforce > 0 ? 2 : 1;
      for (let x2 = x - _rdr; x2 <= x + _rdr; x2 += 1) {
        for (let y2 = y - _rdr; y2 <= y + _rdr; y2 += 1) {
          for (let w2 = w - _rdr; w2 <= w + _rdr; w2 += 1) {
            if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && w2 >= 0 && w2 < 7) {
              for (let z2 = 0; z2 < 26; z2 += 1) state.blk[x2][y2][z2][w2] |= 256;
            }
          }
        }
      }
    } else if (code === 119) {
      clear4d(state.blk, 0);
      state._ovf = false;   // an empty board has room
      return 'reset';
    } else if (code === 104) { state.simplify2 = 0; state.pentaForce = 0; state.monoonly += state.reinforce > 0 ? 22 : 11; state.blk[x][y][z][w] = 256; }
    else if (code === 124) { cells.tline -= state.reinforce > 0 ? 6 : 3; state.blk[x][y][z][w] = 256; }
    else if (code === 125) { cells.tline += state.reinforce > 0 ? 2 : 1; state.blk[x][y][z][w] = 256; }
    else if (code === 91) { state.spinlock += state.reinforce > 0 ? 20 : 10; state.blk[x][y][z][w] = 256; }
    else if (code === 8) { state.speedup += state.reinforce > 0 ? 20 : 10; state.speedupMul = state.reinforce > 0 ? 0.2 : 0.4; state.blk[x][y][z][w] = 256; }
    else if (code === 9) { state.speeddown += state.reinforce > 0 ? 20 : 10; state.speeddownMul = state.reinforce > 0 ? 5.0 : 2.5; state.blk[x][y][z][w] = 256; }
    else if (code === 10) { state.holdlock += state.reinforce > 0 ? 30 : 15; state.blk[x][y][z][w] = 256; }
    else if (code === 16) { state.blindboard = now() + (state.reinforce > 0 ? 20000 : 10000); state.blk[x][y][z][w] = 256; }
    else if (code === 17) { state.bombnext += state.reinforce > 0 ? 12 : 6; state.blk[x][y][z][w] = 256; }
    else if (code === 20) { state.compactPending = true; state.blk[x][y][z][w] = 256; }
    else if (code === 21) { state.monoonly = 0; state.pentaForce = 0; state.simplify2 += state.reinforce > 0 ? 18 : 9; state.blk[x][y][z][w] = 256; }
    else if (code === 22) { state.monoonly = 0; state.simplify2 = 0; state.pentaForce += state.reinforce > 0 ? 18 : 9; state.pentaEnf = state.reinforce > 0; state.blk[x][y][z][w] = 256; }
    else if (code === 2) { state.hideblock += state.reinforce > 0 ? 20 : 10; state.blk[x][y][z][w] = 256; }
    else if (code === 6) { state.hidenext += state.reinforce > 0 ? 40 : 20; state.blk[x][y][z][w] = 256; }
    else if (code === 5) {
      if (state.reinforce > 0) {
        let minVal = Infinity;
        for (let x2 = 0; x2 < 7; x2 += 1) {
          for (let y2 = 0; y2 < 7; y2 += 1) {
            for (let z2 = 0; z2 < 26; z2 += 1) {
              for (let w2 = 0; w2 < 7; w2 += 1) {
                const v = state.blk[x2][y2][z2][w2] & 255;
                if (v !== 0) { const _cv = 33 + (v % 31); if (_cv < minVal) minVal = _cv; }
              }
            }
          }
        }
        if (minVal !== Infinity) {
          for (let x2 = 0; x2 < 7; x2 += 1) {
            for (let y2 = 0; y2 < 7; y2 += 1) {
              for (let z2 = 0; z2 < 26; z2 += 1) {
                for (let w2 = 0; w2 < 7; w2 += 1) {
                  if ((state.blk[x2][y2][z2][w2] & 255) !== 0) {
                    state.blk[x2][y2][z2][w2] = (state.blk[x2][y2][z2][w2] & 256) + minVal;
                  }
                }
              }
            }
          }
        }
      } else {
        for (let x2 = 0; x2 < 7; x2 += 1) {
          for (let y2 = 0; y2 < 7; y2 += 1) {
            for (let z2 = 0; z2 < 26; z2 += 1) {
              for (let w2 = 0; w2 < 7; w2 += 1) {
              if (state.blk[x2][y2][z2][w2] !== 0 && state.blk[x2][y2][z2][w2] !== 256) {
                state.blk[x2][y2][z2][w2] = 33 + (state.blk[x2][y2][z2][w2] % 31);
              }
              }
            }
          }
        }
      }
      state.blk[x][y][z][w] = 256;
    } else if (code === 4) { if (!BATTLE) state.score2x += state.reinforce > 0 ? 2 : 1; state.blk[x][y][z][w] = 256; }   // battle mode: no score effect (used on the opponent it steals the items in its slots)
    else if (code === 204) {
      state.reinforce = state.reinforce > 0 ? 1e9 : 20;   // eaten again while enforced: lasts until the game ends
      state.blk[x][y][z][w] = 256;
    }
    else if (code === 11) {
      state.blk[x][y][z][w] = 256;
      let count2 = 0;
      for (let i = 0; i < 50; i += 1) {
        const rx = randInt(6);
        const ry = randInt(6);
        const rz = randInt(6);
        const rw = randInt(6);
        if (
          state.blk[rx][ry][rz][rw] === 0 &&
          state.blk[rx + 1][ry][rz][rw] === 0 &&
          state.blk[rx][ry + 1][rz][rw] === 0 &&
          state.blk[rx][ry][rz + 1][rw] === 0
        ) {
          count2 += 1;
          state.blk[rx][ry][rz][rw] = 103;
        }
        if (count2 === (state.reinforce > 0 ? 5 : 3)) break;
      }
    } else if (code === 102) {
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = 0; y2 < 7; y2 += 1) {
          for (let z2 = z; z2 < 26; z2 += 1)
            for (let w2 = 0; w2 < 7; w2 += 1) state.blk[x2][y2][z2][w2] = 256;
        }
      }
    } else if (code === 105) {
      state.blk[x][y][z][w] = 256;
      const _cd5r = state.reinforce > 0 ? 2 : 1;
      for (let x2 = x - _cd5r; x2 <= x + _cd5r; x2 += 1) {
        if (x2 >= 0 && x2 < 7) {
          for (let y2 = 0; y2 < 7; y2 += 1) {
            for (let z2 = 0; z2 < 26; z2 += 1)
              for (let w2 = 0; w2 < 7; w2 += 1) state.blk[x2][y2][z2][w2] |= 256;
          }
        }
      }
    } else if (code === 126) {
      state.blk[x][y][z][w] = 256;
      const _rd6r = state.reinforce > 0 ? 2 : 1;
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = y - _rd6r; y2 <= y + _rd6r; y2 += 1) {
          if (y2 >= 0 && y2 < 7) {
            for (let z2 = 0; z2 < 26; z2 += 1)
              for (let w2 = 0; w2 < 7; w2 += 1) state.blk[x2][y2][z2][w2] |= 256;
          }
        }
      }
    } else if (code === 106) {
      state.blk[x][y][z][w] = 256;
      const _wd6r = state.reinforce > 0 ? 2 : 1;
      for (let w2 = w - _wd6r; w2 <= w + _wd6r; w2 += 1) {
        if (w2 >= 0 && w2 < 7) {
          for (let x2 = 0; x2 < 7; x2 += 1) {
            for (let y2 = 0; y2 < 7; y2 += 1) {
              for (let z2 = 0; z2 < 26; z2 += 1) state.blk[x2][y2][z2][w2] |= 256;
            }
          }
        }
      }
    } else if (code === 127) {
      const _bcRate = state.reinforce > 0 ? 50 : 20;
      state.blk[x][y][z][w] |= 256;
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = 0; y2 < 7; y2 += 1) {
          for (let z2 = 0; z2 < 26; z2 += 1) {
            for (let w2 = 0; w2 < 7; w2 += 1) {
            if ((state.blk[x2][y2][z2][w2] & 255) !== 0 && randInt(100) < _bcRate) {
              state.blk[x2][y2][z2][w2] = (state.blk[x2][y2][z2][w2] & 256) + 120 + randInt(4);
            }
            }
          }
        }
      }
    } else if (code === 18) {
      // Hole: remove 30% of all blocks
      state.blk[x][y][z][w] |= 256;
      for (let x2 = 0; x2 < 7; x2 += 1) {
        for (let y2 = 0; y2 < 7; y2 += 1) {
          for (let z2 = 0; z2 < 26; z2 += 1) {
            for (let w2 = 0; w2 < 7; w2 += 1) {
              if ((state.blk[x2][y2][z2][w2] & 255) !== 0 && randInt(100) < (state.reinforce > 0 ? 60 : 30)) {
                state.blk[x2][y2][z2][w2] = state.blk[x2][y2][z2][w2] & 256;
              }
            }
          }
        }
      }
    } else if (code === 19) {
      // Zigzag: shuffle blocks within each z-layer (enforced: across ALL z-levels)
      state.blk[x][y][z][w] |= 256;
      if (state.reinforce > 0) {
        // Enforced: shuffle across all z-levels up to max occupied z
        let _maxZ = 0;
        for (let x2=0;x2<7;x2++) for (let y2=0;y2<7;y2++) for (let z2=0;z2<26;z2++) for (let w2=0;w2<7;w2++) {
          if ((state.blk[x2][y2][z2][w2] & 255) !== 0 && z2 > _maxZ) _maxZ = z2;
        }
        const vals = [];
        const occupied = [];
        for (let z2=0;z2<=_maxZ;z2++) for (let x2=0;x2<7;x2++) for (let y2=0;y2<7;y2++) for (let w2=0;w2<7;w2++) {
          const v = state.blk[x2][y2][z2][w2] & 255;
          if (v !== 0) { vals.push(v); occupied.push([x2,y2,z2,w2]); }
        }
        // Collect ALL positions (0 to maxZ) for redistribution
        const allPos = [];
        for (let z2=0;z2<=_maxZ;z2++) for (let x2=0;x2<7;x2++) for (let y2=0;y2<7;y2++) for (let w2=0;w2<7;w2++) allPos.push([x2,y2,z2,w2]);
        // Clear occupied cells
        for (const [px,py,pz,pw] of occupied) state.blk[px][py][pz][pw] = state.blk[px][py][pz][pw] & 256;
        // Shuffle all positions, pick first vals.length for placement
        for (let i = allPos.length - 1; i > 0; i--) { const j = randInt(i + 1); [allPos[i], allPos[j]] = [allPos[j], allPos[i]]; }
        for (let i = 0; i < vals.length; i++) {
          const [px,py,pz,pw] = allPos[i];
          state.blk[px][py][pz][pw] = (state.blk[px][py][pz][pw] & 256) + vals[i];
        }
      } else {
        for (let z2 = 0; z2 < 26; z2 += 1) {
          const vals = [];
          const positions = [];
          for (let x2 = 0; x2 < 7; x2 += 1) {
            for (let y2 = 0; y2 < 7; y2 += 1) {
              for (let w2 = 0; w2 < 7; w2 += 1) {
                const v = state.blk[x2][y2][z2][w2] & 255;
                if (v !== 0) vals.push(v);
                positions.push([x2, y2, w2]);
              }
            }
          }
          // Clear all positions in this layer
          for (const [px, py, pw] of positions) {
            state.blk[px][py][z2][pw] = state.blk[px][py][z2][pw] & 256;
          }
          // Shuffle positions
          for (let i = positions.length - 1; i > 0; i--) {
            const j = randInt(i + 1);
            [positions[i], positions[j]] = [positions[j], positions[i]];
          }
          // Place blocks at first N shuffled positions
          for (let i = 0; i < vals.length; i++) {
            const [px, py, pw] = positions[i];
            state.blk[px][py][z2][pw] = (state.blk[px][py][z2][pw] & 256) + vals[i];
          }
        }
      }
    } else {
      state.blk[x][y][z][w] |= 256;
    }
  return '';
}

// the cells of every line / plane removeline() checks (at any height), built once
const LINES_Y = Array.from({ length: 7 }, (_, w) => Array.from({ length: 7 }, (_, x) => Array.from({ length: 7 }, (_, y) => [x, y, w])));   // [w][x]
const LINES_X = Array.from({ length: 7 }, (_, w) => Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => [x, y, w])));   // [w][y]
const PLANES_XW = Array.from({ length: 7 }, (_, y) => { const c = []; for (let x = 0; x < 7; x++) for (let w = 0; w < 7; w++) c.push([x, y, w]); return c; });   // [y]
const PLANES_YW = Array.from({ length: 7 }, (_, x) => { const c = []; for (let y = 0; y < 7; y++) for (let w = 0; w < 7; w++) c.push([x, y, w]); return c; });   // [x]

function processLine(cells, z, coords4d) {
  let tline2 = 0;
  for (let i = 0; i < coords4d.length; i++) {
    const c = coords4d[i], v = state.blk[c[0]][c[1]][z][c[2]];
    if (v === 0) return 0;
    if (v < 256) tline2 += 1;
  }
  let filled = tline2 ? 1 : 0;
  // Pre-scan for mirror before processing (early returns skip it)
  let _mirrorFlag = false;
  for (const [x2, y2, w2] of coords4d) {
    if ((state.blk[x2][y2][z][w2] & 255) === 200 && BATTLE && PolyBattle.store(200)) { state.blk[x2][y2][z][w2] = 256; }
    else if ((state.blk[x2][y2][z][w2] & 255) === 200) { _mirrorFlag = true; state.blk[x2][y2][z][w2] = (state.blk[x2][y2][z][w2] & 256); }
  }
  for (const [x, y, w] of coords4d) {
    const code = state.blk[x][y][z][w] & 255;
    if (window.__ev) window.__evTrig(code);
    if (BATTLE && PolyBattle.store(code)) { state.blk[x][y][z][w] = 256; continue; }   // battle mode: the item goes into a slot instead
    if (applyItemCell(code, x, y, z, w, cells) === 'reset') return { hardReset: true, filled };
  }
  if (_mirrorFlag) {
    for (let z2 = 0; z2 < 26; z2++) {
      for (let y2 = 0; y2 < 7; y2++) {
        for (let w2 = 0; w2 < 7; w2++) {
          for (let i = 0; i < 3; i++) {
            const tmp = state.blk[i][y2][z2][w2];
            state.blk[i][y2][z2][w2] = state.blk[6-i][y2][z2][w2];
            state.blk[6-i][y2][z2][w2] = tmp;
          }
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
        for (let y = 0; y < 7; y += 1)
          for (let w = 0; w < 7; w += 1) state.blk[x][y][z][w] = 256;
      }
    }
    cells.tline = 0;
  }

  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let w = 0; w < 7; w += 1) {
      let t = 0;
      for (let z = 0; z < 26; z += 1) {
        if (state.blk[x][y][z][w] < 256) {
          state.blk[x][y][t][w] = state.blk[x][y][z][w];
          t += 1;
        }
      }
      for (; t < 26; t += 1) state.blk[x][y][t][w] = 0;
      }
    }
  }

  if (cells.tline > 0) {
    if (window.__ev) window.__ev.garb += cells.tline;
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let w = 0; w < 7; w += 1) {
        for (let z = 25 - cells.tline; z > -1; z -= 1) {
          state.blk[x][y][z + cells.tline][w] = state.blk[x][y][z][w];
        }
        for (let t = 0; t < cells.tline; t += 1) {
          state.blk[x][y][t][w] = randInt(2) !== 0 ? 103 : 0;
          if (x % 7 === (y + t) % 7) state.blk[x][y][t][w] = 0;
        }
        }
      }
    }
    if (noRoom()) state._ovf = true;   // the stack reaches above the ceiling: dead, unless the lines still to be cleared bring it down
  }

  // Compacting: remove gaps in each (x,y,w) column along z-axis
  if (state.compactPending) {
    state.compactPending = false;
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        for (let w = 0; w < 7; w++) {
          const col = [];
          for (let z = 0; z < 26; z++) { if (state.blk[x][y][z][w] !== 0) col.push(state.blk[x][y][z][w]); }
          const resolved = resolveColumn(col);
          for (let z = 0; z < 26; z++) { state.blk[x][y][z][w] = z < resolved.length ? resolved[z] : 0; }
        }
      }
    }
    // Count filled planes after compacting (XY, XW, YW at each z)
    compactLines = 0;
    for (let z = 0; z < 26; z++) {
      // XY planes
      for (let w = 0; w < 7; w++) {
        let full = true;
        for (let x = 0; x < 7 && full; x++)
          for (let y = 0; y < 7 && full; y++)
            if (state.blk[x][y][z][w] === 0) full = false;
        if (full) { for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) state.blk[x][y][z][w] = 0; compactLines++; }
      }
      // XW planes
      for (let y = 0; y < 7; y++) {
        let full = true;
        for (let x = 0; x < 7 && full; x++)
          for (let w = 0; w < 7 && full; w++)
            if (state.blk[x][y][z][w] === 0) full = false;
        if (full) { for (let x = 0; x < 7; x++) for (let w = 0; w < 7; w++) state.blk[x][y][z][w] = 0; compactLines++; }
      }
      // YW planes
      for (let x = 0; x < 7; x++) {
        let full = true;
        for (let y = 0; y < 7 && full; y++)
          for (let w = 0; w < 7 && full; w++)
            if (state.blk[x][y][z][w] === 0) full = false;
        if (full) { for (let y = 0; y < 7; y++) for (let w = 0; w < 7; w++) state.blk[x][y][z][w] = 0; compactLines++; }
      }
    }
    if (compactLines > 0) {
      // Re-compact with resolve
      for (let x = 0; x < 7; x++)
        for (let y = 0; y < 7; y++)
          for (let w = 0; w < 7; w++) {
            const col = [];
            for (let z = 0; z < 26; z++) { if (state.blk[x][y][z][w] !== 0) col.push(state.blk[x][y][z][w]); }
            const resolved = resolveColumn(col);
            for (let z = 0; z < 26; z++) { state.blk[x][y][z][w] = z < resolved.length ? resolved[z] : 0; }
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
    for (let z = 0; z < 26; z++) {
      if (used[z]) continue;
      const row = column[z];
      for (let w = 0; w < 7; w++) if (row[w] !== 0) { used[z] = true; break; }
    }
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

  // XY planes at given (z, w): check all x,y filled
  for (let w = 0; w < 7; w += 1) {
    for (let x = 0; x < 7; x += 1) {
      for (let z = 0; z < 26; z += 1) {
        if (!used[z]) continue;
        const result = processLine(cells, z, LINES_Y[w][x]);
        if (typeof result === "object" && result.hardReset) return 0;
        if (typeof result === "object") used = usedLayers();
        filledline += result.filled || 0;
      }
    }
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 26; z += 1) {
        if (!used[z]) continue;
        const result = processLine(cells, z, LINES_X[w][y]);
        if (typeof result === "object" && result.hardReset) return 0;
        if (typeof result === "object") used = usedLayers();
        filledline += result.filled || 0;
      }
    }
  }

  // XW planes at given (y, z): check all x,w filled
  for (let y = 0; y < 7; y += 1) {
    for (let z = 0; z < 26; z += 1) {
      if (!used[z]) continue;
      const result = processLine(cells, z, PLANES_XW[y]);
      if (typeof result === "object" && result.hardReset) return 0;
      if (typeof result === "object") used = usedLayers();
      filledline += result.filled || 0;
    }
  }

  // YW planes at given (x, z): check all y,w filled
  for (let x = 0; x < 7; x += 1) {
    for (let z = 0; z < 26; z += 1) {
      if (!used[z]) continue;
      const result = processLine(cells, z, PLANES_YW[x]);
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
  for (let i = 0; i < cells.length; i += 4) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
    const bx = x + state.blockpos[0];
    const by = y + state.blockpos[1];
    const bz = z + state.blockpos[2];
    const bw = w + state.blockpos[3];
    if (bz + 1 < 26 && state.blk[bx][by][bz + 1][bw] !== 0) {
      let it = 0;
      let jt = 0;
      if (bz === 0 || state.blk[bx][by][bz - 1][bw] !== 0) it += 1;
      if (by === 6 || state.blk[bx][by + 1][bz][bw] !== 0) it += 1;
      if (y !== 6 && state.nowblock[x][y + 1][z][w] !== 0) jt += 1;
      if (by === 0 || state.blk[bx][by - 1][bz][bw] !== 0) it += 1;
      if (y !== 0 && state.nowblock[x][y - 1][z][w] !== 0) jt += 1;
      if (bx === 6 || state.blk[bx + 1][by][bz][bw] !== 0) it += 1;
      if (x !== 6 && state.nowblock[x + 1][y][z][w] !== 0) jt += 1;
      if (bx === 0 || state.blk[bx - 1][by][bz][bw] !== 0) it += 1;
      if (x !== 0 && state.nowblock[x - 1][y][z][w] !== 0) jt += 1;
      if (bw === 6 || state.blk[bx][by][bz][bw + 1] !== 0) it += 1;
      if (w !== 6 && state.nowblock[x][y][z][w + 1] !== 0) jt += 1;
      if (bw === 0 || state.blk[bx][by][bz][bw - 1] !== 0) it += 1;
      if (w !== 0 && state.nowblock[x][y][z][w - 1] !== 0) jt += 1;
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
  for (let i = 0; i < cells.length; i += 4) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
    if (z + state.blockpos[2] > 8) high = true;   // above the ceiling: game over, unless a full line makes room for it (see noRoom)
    state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]][w + state.blockpos[3]] = state.nowblock[x][y][z][w];
  }
  if (window.__ev) window.__evPlaced(state.nowblock);
  // 자폭: placed immediately triggers destruction (radius 1 normal, 2 enforced)
  const _sdR = state.reinforce > 0 ? 2 : 1;
  for (let i = 0; i < cells.length; i += 4) {
    const x = cells[i], y = cells[i + 1], z = cells[i + 2], w = cells[i + 3];
    if ((state.nowblock[x][y][z][w] & 255) === 1) {
      const bx = x + state.blockpos[0];
      const by = y + state.blockpos[1];
      const bz = z + state.blockpos[2];
      const bw = w + state.blockpos[3];
      for (let x2 = bx - _sdR; x2 <= bx + _sdR; x2 += 1) {
        for (let y2 = by - _sdR; y2 <= by + _sdR; y2 += 1) {
          for (let z2 = bz - _sdR; z2 <= bz + _sdR; z2 += 1) {
            for (let w2 = bw - _sdR; w2 <= bw + _sdR; w2 += 1) {
            if (x2 >= 0 && x2 < 7 && y2 >= 0 && y2 < 7 && z2 >= 0 && z2 < 26 && w2 >= 0 && w2 < 7) {
              state.blk[x2][y2][z2][w2] = 0;
            }
            }
          }
        }
      }
    }
  }
  if (state.nowhb === 1) {
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        for (let w = 0; w < 7; w++) {
          const col = [];
          for (let z = 0; z < 26; z++) { if (state.blk[x][y][z][w] !== 0) col.push(state.blk[x][y][z][w]); }
          const resolved = resolveColumn(col);
          for (let z = 0; z < 26; z++) { state.blk[x][y][z][w] = z < resolved.length ? resolved[z] : 0; }
        }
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

// is there a full line for removeline() to clear? (a full plane consists of full lines)
function fullLine() {
  for (const line of LINES_X.concat(LINES_Y).flat()) for (let z = 0; z < 26; z++) if (line.every(([x, y, w]) => state.blk[x][y][z][w] !== 0)) return true;
  return false;
}

// no room left: something lies above the ceiling (a new block enters higher up)
function noRoom() {
  return state.blk.some((plane) => plane.some((column) => column.some((v, z) => z > 8 && v.some((u) => u !== 0))));
}

function calculatescore(line) {
  if (window.__ev) window.__ev.lines += line;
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
    const raw = localStorage.getItem('polytesseract_highscore');
    if (raw) {
      const data = JSON.parse(raw);
      const v = data.s * 51231 % 134 + data.s * 12241 % 142 + data.s * 1411 % 131 + data.s * 215 % 13 + data.s * 2;
      if (v === data.c) {
        if (data.s < state.score) {
          const ns = state.score;
          localStorage.setItem('polytesseract_highscore', JSON.stringify({ s: ns, c: ns * 51231 % 134 + ns * 12241 % 142 + ns * 1411 % 131 + ns * 215 % 13 + ns * 2 }));
        }
      } else {
        const ns = state.score;
        localStorage.setItem('polytesseract_highscore', JSON.stringify({ s: ns, c: ns * 51231 % 134 + ns * 12241 % 142 + ns * 1411 % 131 + ns * 215 % 13 + ns * 2 }));
      }
    } else {
      const ns = state.score;
      localStorage.setItem('polytesseract_highscore', JSON.stringify({ s: ns, c: ns * 51231 % 134 + ns * 12241 % 142 + ns * 1411 % 131 + ns * 215 % 13 + ns * 2 }));
    }
  } catch (_) {}
}
// the page goes away in the middle of a game (closed or hidden, other theme, items switched): the score so far counts for the record
function keepHighScore() { if (state.score > 0) saveHighScore(); }
window.addEventListener('pagehide', keepHighScore);
if (document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepHighScore(); });

function loadHighScore() {
  try {
    const raw = localStorage.getItem('polytesseract_highscore');
    if (raw) {
      const data = JSON.parse(raw);
      const v = data.s * 51231 % 134 + data.s * 12241 % 142 + data.s * 1411 % 131 + data.s * 215 % 13 + data.s * 2;
      if (v === data.c) state.oh = data.s;
    }
  } catch (_) {}
}

function tryHoldSwap() {
  if (state.holdlock !== 0) return;
  if (state.hidenext !== 0) return;
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 7; z += 1) {
        for (let w = 0; w < 7; w += 1) {
        if (state.holdblock[x][y][z][w] !== 0) {
          if (x + state.blockpos[0] < 0 || x + state.blockpos[0] > 6) return;
          if (y + state.blockpos[1] < 0 || y + state.blockpos[1] > 6) return;
          if (z + state.blockpos[2] < 0) return;
          if (w + state.blockpos[3] < 0 || w + state.blockpos[3] > 6) return;
          const _hc = state.blk[x + state.blockpos[0]][y + state.blockpos[1]][z + state.blockpos[2]][w + state.blockpos[3]];
          if (_hc !== 0) { if (state.holdhb === 1 && _hc !== 31 && _hc !== 30) continue; return; }
        }
        }
      }
    }
  }
  [state.holdblock, state.nowblock] = [state.nowblock, state.holdblock];
  [state.holdhb, state.nowhb] = [state.nowhb, state.holdhb];
  rotate2();
}

function clickbutton(x, y, held = false) {
  x /= 0.96;
  y /= 0.96;
  const onPad = (x - 0.452) * (x - 0.452) + (y + 1.109) * (y + 1.105) < 0.13;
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
    state.about = (state.about + 1) % 6;
    return 0;
  }
  if (state.startscreen === 1 && state.about !== 0) {
    state.about = (state.about + 1) % 6;
    return 0;
  }
  // no game input behind the start / game-over / pause screens
  const onPause = !BATTLE && 0.65 > x && x > 0.25 && 1.40 > y && y > 1.00;
  if (state.startscreen || state.goverflg || (state.pause && !onPause)) return 0;
  // Minimap hit test: center (0.5, -0.34)
  if ((x - 0.5) * (x - 0.5) + (y + 0.265) * (y + 0.415) < 0.03) {
    state.floorz = (state.floorz + 1) % 7;
    return 2;
  }
  // Direction pad: circular hit test centered at (0.5, -1.125), 8 sectors (45° each), 2 ignored
  //   .  U  P        layout:  NW(ignore) N(Y+) NE(W+)
  //   L  .  R                 W(X-)      .     E(X+)
  //   M  D  .                 SW(W-)     S(Y-) SE(ignore)
  if (onPad) {
    // Rotate touch point back by -r1o around d-pad center
    const dx = x - 0.452, dy = y + 1.109;
    const cs = Math.cos(-state.r1o), sn = Math.sin(-state.r1o);
    const rx = dx * cs - dy * sn;
    const ry = dx * sn + dy * cs;
    // Map to 3x3 grid:  NW  N  NE
    //                     W  .   E
    //                    SW  S  SE
    // 3x3 grid with button sizes: X/W cols, Y rows
    // col: -1=left, 0=center, 1=right  row: -1=top, 0=center, 1=bottom
    const bw = 0.10; // half-width of center column (N/S buttons)
    const bh = 0.10; // half-height of center row (E/W buttons)
    let col, row;
    if (rx < -bw) col = -1; else if (rx > bw) col = 1; else col = 0;
    if (ry < -bh) row = -1; else if (ry > bh) row = 1; else row = 0;
    if (!state.pause) {
      if (col === 0 && row === 0) {
        state.vkspace2 = true; return 0; // Center = soft drop
      }
      else if (row === -1 && col === 0) move(1, 1);       // N: Y+
      else if (row === 1 && col === 0) move(1, -1);  // S: Y-
      else if (row === 0 && col === 1) move(0, 1);   // E: X+
      else if (row === 0 && col === -1) move(0, -1); // W: X-
      else if (row === -1 && col === -1) move(3, 1);  // NW: W+
      else if (row === 1 && col === 1) move(3, -1);   // SE: W-
      // NE(-1,1), SW(1,-1): ignored
    }
    return 0;
  }
  // 3×4 rotation buttons — expanded touch areas, no gaps
  // col boundaries: x = -0.69, -0.49, -0.29, -0.09
  // row boundaries: y = -1.50, -1.30, -1.10, -0.88, -0.66
  const rc0=-0.69, rc1=-0.49, rc2=-0.29, rc3=-0.09;
  const rr0=-1.50, rr1=-1.30, rr2=-1.10, rr3=-0.88, rr4=-0.66;
  if (rc0 < x && x < rc1 && rr0 < y && y < rr1) { rotate(0, -1); return 2; }  // XY CW
  if (rc1 < x && x < rc2 && rr0 < y && y < rr1) { rotate(1, -1); return 2; }  // YZ CW
  if (rc2 < x && x < rc3 && rr0 < y && y < rr1) { rotate(2, -1); return 2; }  // XZ CW
  if (rc0 < x && x < rc1 && rr1 < y && y < rr2) { rotate(0,  1); return 2; }  // XY CCW
  if (rc1 < x && x < rc2 && rr1 < y && y < rr2) { rotate(1,  1); return 2; }  // YZ CCW
  if (rc2 < x && x < rc3 && rr1 < y && y < rr2) { rotate(2,  1); return 2; }  // XZ CCW
  if (rc0 < x && x < rc1 && rr2 < y && y < rr3) { rotate(3, -1); return 2; }  // XW CW
  if (rc1 < x && x < rc2 && rr2 < y && y < rr3) { rotate(4, -1); return 2; }  // YW CW
  if (rc2 < x && x < rc3 && rr2 < y && y < rr3) { rotate(5, -1); return 2; }  // ZW CW
  if (rc0 < x && x < rc1 && rr3 < y && y < rr4) { rotate(3,  1); return 2; }  // XW CCW
  if (rc1 < x && x < rc2 && rr3 < y && y < rr4) { rotate(4,  1); return 2; }  // YW CCW
  if (rc2 < x && x < rc3 && rr3 < y && y < rr4) { rotate(5,  1); return 2; }  // ZW CCW
  // Right-side buttons — expanded touch areas
  if (0.15 > x && x > -0.10 && -1.50 < y && y < -1.28) {
    // Hard drop
    if (state.pause) return 0;
    const _hb = state.nowblock;
    while (!move(2, -1)) { if (state.nowblock !== _hb) break; }
    if (state.nowblock !== _hb) { state.timestamp = now(); return 0; }
    if (stickblock()) { gover(); initBlockState(); return 0; }
    { const _rl = removeline(); calculatescore(_rl); if (state._ovf) overflowDie(); if (state.reinforce > 0 && _rl > 0) state.reinforce = Math.max(0, state.reinforce - _rl); }
    state.timestamp = now();
    return 0;
  }
  if (0.15 > x && x > -0.10 && -1.28 < y && y < -1.08) { tryHoldSwap(); return 0; }          // hold
  if (onPause) {
    if (state.pause && state._pauseStart && state.blindboard > 0) {
      state.blindboard += now() - state._pauseStart; state._pauseStart = 0;
    }
    state.pause = !state.pause;
    if (state.pause) state._pauseStart = now();
    return 0;
  }
  if (0.15 > x && x > -0.10 && -0.88 > y && y > -1.08) { state.depthColor = !state.depthColor; return 0; } // W color
  if (0.15 > x && x > -0.10 && -0.67 > y && y > -0.88) { state.rotMode4D = !state.rotMode4D; return 0; }   // XYZ/XYW
  if (-0.60 > y) return 0;
  return 1;
}

function handleTouches() {
  const t0 = touchs[0];
  const t1 = touchs[1];
  // Process pending up (flag=3) before multi-touch check, to enable double-tap detection
  if (t0.flag !== 0 && t1.flag !== 0) {
    // If one slot is up(3) and the other is down(1), process up first as double-tap candidate
    if ((t0.flag === 3 && t1.flag === 1) || (t0.flag === 1 && t1.flag === 3)) {
      const upSlot = t0.flag === 3 ? t0 : t1;
      const downSlot = t0.flag === 3 ? t1 : t0;
      // Record up for double-tap detection
      state.doubleTapState.lastUpTime = now();
      state.doubleTapState.lastUpX = upSlot.x;
      state.doubleTapState.lastUpY = upSlot.y;
      upSlot.flag = 0;
      // Now check if the down is a double-tap
      const dts = state.doubleTapState;
      const timeSinceUp = now() - dts.lastUpTime;
      const distFromUp = Math.hypot(downSlot.x - dts.lastUpX, downSlot.y - dts.lastUpY);
      if (timeSinceUp < 400 && distFromUp < 0.2 && downSlot.y > -0.65) {
        // tts2 removed (rotation mode via button)
      }
      // Copy down slot to t0 if needed
      if (downSlot !== t0) {
        t0.flag = downSlot.flag; t0.x = downSlot.x; t0.y = downSlot.y;
        t0.oldx = downSlot.oldx; t0.oldy = downSlot.oldy;
        t0.setx = downSlot.setx; t0.sety = downSlot.sety;
        downSlot.flag = 0;
      }
      // Fall through to single-touch flag===1 handler below
    } else {
      // Only process as genuine multi-touch if 2+ pointers are actually active
      if (state.touchIds.size >= 2) {
        if (t0.y > -0.6 && t1.y > -0.6 && t0.flag === 2 && t1.flag === 2) {
          const dist = Math.hypot(t0.x - t1.x, t0.y - t1.y);
          const odist = Math.hypot(t0.oldx - t1.oldx, t0.oldy - t1.oldy);
          zoom(1000 * (dist - odist), (t0.y + t1.y) / 2);
        }
        t0.flag = t0.flag === 1 ? 2 : t0.flag === 3 ? 0 : t0.flag;
        t1.flag = t1.flag === 1 ? 2 : t1.flag === 3 ? 0 : t1.flag;
        return;
      }
      // Stale flags with only 1 active pointer — clear orphan slot
      if (!state.touchIds.has(findPointerForSlot(0))) t0.flag = 0;
      if (!state.touchIds.has(findPointerForSlot(1))) t1.flag = 0;
      if (t0.flag === 0 && t1.flag !== 0) {
        t0.flag = t1.flag; t0.x = t1.x; t0.y = t1.y;
        t0.oldx = t1.oldx; t0.oldy = t1.oldy;
        t0.setx = t1.setx; t0.sety = t1.sety;
        t1.flag = 0;
      }
      // Fall through to single-touch handling
    }
  }
  if (t0.flag === 1) {
    state.otp = now();
    state.ft = 1;
    // Check for double-tap-drag: if within 300ms and close to last pointerup position
    const dts = state.doubleTapState;
    const timeSinceUp = now() - dts.lastUpTime;
    const distFromUp = Math.hypot(t0.x - dts.lastUpX, t0.y - dts.lastUpY);
    if (timeSinceUp < 300 && distFromUp < 0.15 && t0.y > -0.65) {
      // tts2 removed
    } else {
      // tts2 removed
    }
    state._lastBtnType = clickbutton(t0.x, t0.y);
    if (state._lastBtnType) {
      if (t0.y > -0.65) {
        state.ci = 0;
        state.tts = true;
        state.bi = now();
      }
      t0.flag = 2;
      state.ul = 3;
    } else {
      state.tts = false;
      t0.flag = 2;
      state.ul = 3;
    }
  } else if (t0.flag === 3) {
    // Pointer up: record for double-tap detection, no clickbutton (already called on flag=1)
    state.doubleTapState.lastUpTime = now();
    state.doubleTapState.lastUpX = t0.x;
    state.doubleTapState.lastUpY = t0.y;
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
    if (state.tts) state.upd = true; // tts handles drag rotation
  }
}

function updateFallingLogic() {
  const _fallInt = 6000 / (Math.min(state.level, 12) / 3 + 5) * (state.speedup > 0 ? state.speedupMul : 1) * (state.speeddown > 0 ? state.speeddownMul : 1) * (state.vkspace2 ? 0.05 : 1);
  if (state.timestamp + _fallInt < now()) {
    if (move(2, -1)) {
      if (stickblock()) {
        gover();
        initBlockState();
        return;
      }
      { const _rl = removeline(); calculatescore(_rl); if (state._ovf) overflowDie(); if (state.reinforce > 0 && _rl > 0) state.reinforce = Math.max(0, state.reinforce - _rl); }
    }
    state.timestamp = now();
  }
  if (now() - state.ht > 500) state.gt = 0;
  const t0 = touchs[0];
  if (state.upd) {
    if (!state.ft) {
      if (state.rotMode4D) {
        // XYW mode: rotate XW/YW camera angles
        if (Math.abs(t0.x - t0.oldx) < 0.2) state.wAngleXW += (t0.x - t0.oldx) * 100;
        if (Math.abs(t0.y - t0.oldy) < 0.2) state.wAngleYW -= (t0.y - t0.oldy) * 100;
      } else {
        // XYZ mode: rotate standard camera angles
        if (Math.abs(t0.x - t0.oldx) < 0.2) state.wAngleY += (t0.x - t0.oldx) * 100;
        if (Math.abs(t0.y - t0.oldy) < 0.2) state.wAngleX -= (t0.y - t0.oldy) * 100;
      }
    }
    state.upd = false;
  }
  if (state.ci > 300) {
    if (!state.ft) {
      if (state.rotMode4D) {
        if (Math.abs(t0.x - t0.oldx) < 0.2) state.wAngleXW += (t0.x - t0.oldx) * 100;
        if (Math.abs(t0.y - t0.oldy) < 0.2) state.wAngleYW -= (t0.y - t0.oldy) * 100;
      } else {
        if (Math.abs(t0.x - t0.oldx) < 0.2) state.wAngleY += (t0.x - t0.oldx) * 100;
        if (Math.abs(t0.y - t0.oldy) < 0.2) state.wAngleX -= (t0.y - t0.oldy) * 100;
      }
    }
  }
}

function lineStrip(points, color = [1, 1, 1, 1]) {
  renderer.color4f(...color);
  renderer.begin(GL.LINE_STRIP);
  for (const p of points) renderer.vertex3f(p[0], p[1], p[2] || 0);
  renderer.end();
}

const _defaultWhite = [1, 1, 1, 1];
function lines(points, color) {
  if (!color) color = _defaultWhite;
  renderer.color4f(color[0], color[1], color[2], color[3]);
  renderer.begin(GL.LINES);
  for (const p of points) renderer.vertex3f(p[0], p[1], p[2] || 0);
  renderer.end();
}

function pointsDraw(pointsList, color) {
  if (!color) color = _defaultWhite;
  renderer.color4f(color[0], color[1], color[2], color[3]);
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
    case "d":
      lineStrip([p(0, 1), p(0, -1), p(0.7, -1), p(1, -0.5), p(1, 0.5), p(0.7, 1), p(0, 1)], color);
      break;
    case "4":
      lineStrip([p(0, 1), p(0, 0), p(1, 0)], color);
      lines([p(0.7, 1), p(0.7, -1)], color);
      break;
    case "w":
      lineStrip([p(0, 1), p(0.25, -1), p(0.5, 0.3), p(0.75, -1), p(1, 1)], color);
      break;
    case "x":
      lines([p(0, 1), p(1, -1), p(0, -1), p(1, 1)], color);
      break;
    case "z":
      lineStrip([p(0, 1), p(1, 1), p(0, -1), p(1, -1)], color);
      break;
    case "f":
      lineStrip([p(1, 1), p(0, 1), p(0, -1)], color);
      lines([p(0, 0), p(0.7, 0)], color);
      break;
    case "h":
      lines([p(0, 1), p(0, -1), p(0, 0), p(1, 0), p(1, 1), p(1, -1)], color);
      break;
    case "j":
      lineStrip([p(1, 1), p(1, -0.5), p(0.5, -1), p(0, -0.5)], color);
      break;
    case "k":
      lines([p(0, 1), p(0, -1), p(0, 0), p(1, 1), p(0, 0), p(1, -1)], color);
      break;
    case "q":
      lineStrip([p(1, 1), p(0, 1), p(0, -1), p(1, -1), p(1, 1)], color);
      lines([p(0.5, -0.3), p(1, -1)], color);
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
  // Top-down minimap (w=3 slice)
  const minimapW = 3;
  renderer.pushMatrix();
  renderer.translatef(0.6, -0.69, 0);
  renderer.multMatrixf(buildZRotMatrix(state.r1o));
  renderer.scalef(0.8, 0.8, 0.8);
  for (let x = 0; x < 7; x++) {
    for (let y = 0; y < 7; y++) {
      for (let z = 25; z >= state.floorz; z--) {
        let value = state.blk[x][y][z][minimapW] & 255;
        const bx = x - state.blockpos[0];
        const by = y - state.blockpos[1];
        const bz = z - state.blockpos[2];
        const bw = minimapW - state.blockpos[3];
        if (bx >= 0 && bx < 7 && by >= 0 && by < 7 && bz >= 0 && bz < 7 && bw >= 0 && bw < 7 && (state.nowblock[bx][by][bz][bw] & 255) !== 0) {
          value = state.nowblock[bx][by][bz][bw] & 255;
        }
        if (value !== 0) {
          let pic = value;
          pic ^= 64;
          const R = pic >> 4;
          const G = (pic >> 2) & 3;
          const B = pic & 3;
          renderer.color3f((R + 1.2) / 4.4, (G + 1.2) / 4.4, (B + 1.2) / 4.4);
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
  renderer.translatef(-0.45, -1.4, 0);
  if (state.spinlock === 0) {
    // 3×4 rotation button layout
    // Columns: XY(0), YZ(1), XZ(2) | XW(3), YW(4), ZW(5)
    // Row 0: 3D CW  (planes 0,1,2), Row 1: 3D CCW (planes 0,1,2)
    // Row 2: 4D CW  (planes 3,4,5), Row 3: 4D CCW (planes 3,4,5)
    // col0: x -0.235..−0.045, col1: x -0.035..0.155, col2: x 0.165..0.355
    // row0: y -0.095..0.095, row1: y 0.115..0.305, row2: y 0.325..0.515, row3: y 0.535..0.725
    drawPolylines([
      // Row 0: XY-CW, YZ-CW, XZ-CW (cyan)
      [[-0.235, -0.095, 1], [-0.045, -0.095, 1], [-0.045, 0.095, 1], [-0.235, 0.095, 1], [-0.235, -0.095, 1]],
      [[-0.035, -0.095, 1], [ 0.155, -0.095, 1], [ 0.155, 0.095, 1], [-0.035, 0.095, 1], [-0.035, -0.095, 1]],
      [[ 0.165, -0.095, 1], [ 0.355, -0.095, 1], [ 0.355, 0.095, 1], [ 0.165, 0.095, 1], [ 0.165, -0.095, 1]],
      // Row 1: XY-CCW, YZ-CCW, XZ-CCW (cyan)
      [[-0.235,  0.115, 1], [-0.045,  0.115, 1], [-0.045, 0.305, 1], [-0.235, 0.305, 1], [-0.235,  0.115, 1]],
      [[-0.035,  0.115, 1], [ 0.155,  0.115, 1], [ 0.155, 0.305, 1], [-0.035, 0.305, 1], [-0.035,  0.115, 1]],
      [[ 0.165,  0.115, 1], [ 0.355,  0.115, 1], [ 0.355, 0.305, 1], [ 0.165, 0.305, 1], [ 0.165,  0.115, 1]],
    ], [0, 1, 1, 1]);
    drawPolylines([
      // Row 2: XW-CW, YW-CW, ZW-CW (yellow)
      [[-0.235,  0.325, 1], [-0.045,  0.325, 1], [-0.045, 0.515, 1], [-0.235, 0.515, 1], [-0.235,  0.325, 1]],
      [[-0.035,  0.325, 1], [ 0.155,  0.325, 1], [ 0.155, 0.515, 1], [-0.035, 0.515, 1], [-0.035,  0.325, 1]],
      [[ 0.165,  0.325, 1], [ 0.355,  0.325, 1], [ 0.355, 0.515, 1], [ 0.165, 0.515, 1], [ 0.165,  0.325, 1]],
      // Row 3: XW-CCW, YW-CCW, ZW-CCW (yellow)
      [[-0.235,  0.535, 1], [-0.045,  0.535, 1], [-0.045, 0.725, 1], [-0.235, 0.725, 1], [-0.235,  0.535, 1]],
      [[-0.035,  0.535, 1], [ 0.155,  0.535, 1], [ 0.155, 0.725, 1], [-0.035, 0.725, 1], [-0.035,  0.535, 1]],
      [[ 0.165,  0.535, 1], [ 0.355,  0.535, 1], [ 0.355, 0.725, 1], [ 0.165, 0.725, 1], [ 0.165,  0.535, 1]],
    ], [1, 1, 0, 1]);
    // Draw block previews inside rotation buttons
    const rbtPositions = [
      [0, 0, -0.140,  0.000],  // Row 0 col 0: XY CW
      [1, 0,  0.060,  0.000],  // Row 0 col 1: YZ CW
      [2, 0,  0.260,  0.000],  // Row 0 col 2: XZ CW
      [0, 1, -0.140,  0.210],  // Row 1 col 0: XY CCW
      [1, 1,  0.060,  0.210],  // Row 1 col 1: YZ CCW
      [2, 1,  0.260,  0.210],  // Row 1 col 2: XZ CCW
      [3, 0, -0.140,  0.420],  // Row 2 col 0: XW CW
      [4, 0,  0.060,  0.420],  // Row 2 col 1: YW CW
      [5, 0,  0.260,  0.420],  // Row 2 col 2: ZW CW
      [3, 1, -0.140,  0.630],  // Row 3 col 0: XW CCW
      [4, 1,  0.060,  0.630],  // Row 3 col 1: YW CCW
      [5, 1,  0.260,  0.630],  // Row 3 col 2: ZW CCW
    ];
    for (const [axis, dir, tx, ty] of rbtPositions) {
      renderer.pushMatrix();
      renderer.translatef(tx, ty, 0);
      renderer.multMatrixf(buildViewRotationMatrix());
      for (let x = 0; x < 7; x++) {
        for (let y = 0; y < 7; y++) {
          for (let z = 0; z < 7; z++) {
            for (let w = 0; w < 7; w++) {
            const value = state.rbt[axis][dir][x][y][z][w];
            if (!value) continue;
            drawBlockVisual(x, y, z + 1.5, w, value, 0.02, false);
            }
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

  // Direction pad: 3x3 grid, 6 buttons
  //   .  U  P       U=Y+, P=W+
  //   L  .  R       L=X-, R=X+
  //   M  D  .       M=W-, D=Y-
  // Local coords: col0=-0.15 center, col1=0.00, col2=+0.15; row top=+0.15, mid=0.00, bot=-0.15
  renderer.pushMatrix();
  renderer.translatef(0.5, -1.125, 0);
  renderer.multMatrixf(buildZRotMatrix(state.r1o));
  renderer.scalef(1.3, 1.3, 1.3);
  // Draw 6 button outlines
  drawPolylines([
    // U: col1 row top
    [[-0.065, 0.085, 1], [0.065, 0.085, 1], [0.065, 0.215, 1], [-0.065, 0.215, 1], [-0.065, 0.085, 1]],
    // P: col2 row top (W+)
    [[0.085, 0.085, 1], [0.215, 0.085, 1], [0.215, 0.215, 1], [0.085, 0.215, 1], [0.085, 0.085, 1]],
    // L: col0 row mid
    [[-0.215, -0.065, 1], [-0.085, -0.065, 1], [-0.085, 0.065, 1], [-0.215, 0.065, 1], [-0.215, -0.065, 1]],
    // R: col2 row mid
    [[0.085, -0.065, 1], [0.215, -0.065, 1], [0.215, 0.065, 1], [0.085, 0.065, 1], [0.085, -0.065, 1]],
    // M: col0 row bot (W-)
    [[-0.215, -0.215, 1], [-0.085, -0.215, 1], [-0.085, -0.085, 1], [-0.215, -0.085, 1], [-0.215, -0.215, 1]],
    // D: col1 row bot
    [[-0.065, -0.215, 1], [0.065, -0.215, 1], [0.065, -0.085, 1], [-0.065, -0.085, 1], [-0.065, -0.215, 1]],
  ], [1, 1, 0, 1]);
  // Draw arrows for U/D/L/R as carets, P/M as straight arrows (W axis, not rotated with r1o)
  // U: up-caret ^ at (0.000, 0.150)
  drawPolylines([
    [[-0.02, 0.130, 1], [0.00, 0.150, 1], [0.02, 0.130, 1]],
    // D: down-caret v at (0.000, -0.150)
    [[-0.02, -0.130, 1], [0.00, -0.150, 1], [0.02, -0.130, 1]],
    // L: left-caret at (-0.150, 0.000)
    [[-0.130, -0.02, 1], [-0.150, 0.00, 1], [-0.130, 0.02, 1]],
    // R: right-caret at (0.150, 0.000)
    [[0.130, -0.02, 1], [0.150, 0.00, 1], [0.130, 0.02, 1]],
    // P: W+ up-arrow at local (0.150, 0.150)
    [[0.130, 0.130, 1], [0.150, 0.170, 1], [0.170, 0.130, 1]],
    [[0.150, 0.170, 1], [0.150, 0.130, 1]],
    // M: W- down-arrow at local (-0.150, -0.150)
    [[-0.170, -0.130, 1], [-0.150, -0.170, 1], [-0.130, -0.130, 1]],
    [[-0.150, -0.170, 1], [-0.150, -0.130, 1]],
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
    [[0.13, -1.30, 1], [-0.07, -1.30, 1], [-0.07, -1.50, 1], [0.13, -1.50, 1], [0.13, -1.30, 1]],
    [[-0.01, -1.36, 1], [0.03, -1.40, 1], [0.07, -1.36, 1]],
    [[-0.01, -1.40, 1], [0.03, -1.44, 1], [0.07, -1.40, 1]],
  ], [1, 1, 1, 1]);

  // Pause button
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

  // XYZ/XYW rotation mode toggle (red, hold-button sized)
  const rmColor = state.rotMode4D ? [1, 0.3, 0.3, 1] : [0.5, 0, 0, 1];
  drawPolylines([
    [[-0.06, -0.69, 1], [0.12, -0.69, 1], [0.12, -0.87, 1], [-0.06, -0.87, 1], [-0.06, -0.69, 1]],
  ], rmColor);

  // Depth color toggle button (green, hold-button sized)
  const dcColor = state.depthColor ? [0, 1, 0.2, 1] : [0, 0.6, 0.1, 1];
  drawPolylines([
    [[-0.06, -0.89, 1], [0.12, -0.89, 1], [0.12, -1.07, 1], [-0.06, -1.07, 1], [-0.06, -0.89, 1]],
  ], dcColor);
  // "W" letter inside
  drawPolylines([
    [[-0.01, -0.91, 1], [0.01, -1.05, 1], [0.03, -0.93, 1], [0.05, -1.05, 1], [0.07, -0.91, 1]],
  ], dcColor);
}

function fillQuad(a, b, c, d, color) {
  if (renderer._batchActive) {
    renderer.batchQuad(a, b, c, d, color);
    return;
  }
  renderer.color4f(color[0], color[1], color[2], color[3]);
  renderer.begin(GL.TRIANGLE_FAN);
  renderer.vertex3f(a[0], a[1], a[2]);
  renderer.vertex3f(b[0], b[1], b[2]);
  renderer.vertex3f(c[0], c[1], c[2]);
  renderer.vertex3f(d[0], d[1], d[2]);
  renderer.end();
}

function drawTexture(index, vertices, color = [1, 1, 1, 1], tiled = false) {
  if (!state.textures[index]) return;
  renderer.bindTexture(state.textures[index]);
  renderer.drawTexturedQuad(vertices, tiled ? texcoordsTiled : texcoords, color);
}

// Pre-allocated return object for decodeBlockVisual (avoids allocation per call)
const _dbv = { pic: 0, color: [0, 0, 0, 0.6] };
let _oppGray = false;   // battle mode: drawing the opponent (cells are only 1 = normal block, 2 = special block)
function decodeBlockVisual(value) {
  if (_oppGray) { _dbv.pic = 1000; const g = (value & 255) === 2 ? 0.64 : 0.42; _dbv.color[0] = g; _dbv.color[1] = g; _dbv.color[2] = g; return _dbv; }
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
  _dbv.pic = pic;
  _dbv.color[0] = r; _dbv.color[1] = g; _dbv.color[2] = b;
  return _dbv;
}

// Draw 24 tesseract faces with given vertex array and color
function drawTesseract24(v, fc) {
  const q = (a, b, c, d) => fillQuad(v[a], v[b], v[c], v[d], fc);
  // XY faces (z,w fixed)
  q(0, 8, 12, 4);  q(1, 9, 13, 5);  q(2, 10, 14, 6);  q(3, 11, 15, 7);
  // XZ faces (y,w fixed)
  q(0, 8, 10, 2);  q(1, 9, 11, 3);  q(4, 12, 14, 6);  q(5, 13, 15, 7);
  // XW faces (y,z fixed)
  q(0, 8, 9, 1);   q(2, 10, 11, 3);  q(4, 12, 13, 5);  q(6, 14, 15, 7);
  // YZ faces (x,w fixed)
  q(0, 4, 6, 2);   q(1, 5, 7, 3);   q(8, 12, 14, 10); q(9, 13, 15, 11);
  // YW faces (x,z fixed)
  q(0, 4, 5, 1);   q(2, 6, 7, 3);   q(8, 12, 13, 9);  q(10, 14, 15, 11);
  // ZW faces (x,y fixed)
  q(0, 2, 3, 1);   q(4, 6, 7, 5);   q(8, 10, 11, 9);  q(12, 14, 15, 13);
}

// Reusable vertex buffer for buildTesseractVerts (avoids 16 array allocations per call)
const _btVerts = Array.from({ length: 16 }, () => [0, 0, 0]);

// Build 16 tesseract vertices projected via p4 (inlined for zero allocation)
function buildTesseractVerts(cx, cy, cz, cw, s) {
  const cxw = _p4_cxw, sxw = _p4_sxw, cyw = _p4_cyw, syw = _p4_syw;
  for (let i = 0; i < 16; i++) {
    const x = cx + ((i & 8) ? s : -s);
    const y = cy + ((i & 4) ? s : -s);
    const z = cz + ((i & 2) ? s : -s);
    const w = cw + ((i & 1) ? s : -s);
    const nx = x * cxw - w * sxw;
    let dw = x * sxw + w * cxw;
    const nz = z * cyw - dw * syw;
    dw = z * syw + dw * cyw;
    const v = _btVerts[i];
    v[0] = nx + dw * 0.15;
    v[1] = y;
    v[2] = nz + dw * 0.15;
  }
  return _btVerts;
}

// Axis-pair indices for decoration faces: [vary1, vary2, fix1, fix2]
const _dtPairs = [[0,1,2,3],[0,2,1,3],[0,3,1,2],[1,2,0,3],[1,3,0,2],[2,3,0,1]];
// Pre-allocated buffers for drawTesseract (avoids per-call allocations)
const _dt_fc = [0, 0, 0, 0.6];
const _dt_bright = [0, 0, 0, 0.65];
const _dt_b = [0, 0, 0, 0];
const _dt_pt = [0, 0, 0, 0];
const _dt_cornerA = [-1, 1, 1, -1];
const _dt_cornerD = [-1, -1, 1, 1];
const _dt_p0 = [0, 0, 0], _dt_p1 = [0, 0, 0], _dt_p2 = [0, 0, 0], _dt_p3 = [0, 0, 0];
const _dt_pArr = [_dt_p0, _dt_p1, _dt_p2, _dt_p3];

// Draw tesseract: body (24 faces at size s) + bright decoration (24 faces)
// Decoration: varying axes at 0.85s, fixed axes at 1.0005s (sits on body surface)
function drawTesseract(cx, cy, cz, cw, s, color) {
  // Body faces
  const v = buildTesseractVerts(cx, cy, cz, cw, s);
  _dt_fc[0] = color[0]; _dt_fc[1] = color[1]; _dt_fc[2] = color[2];
  drawTesseract24(v, _dt_fc);
  // Decoration faces: 6 axis-pairs × 4 faces = 24
  const e = 1.0005 * s;
  const t = 0.85 * s;
  _dt_bright[0] = color[0] * 1.2; _dt_bright[1] = color[1] * 1.2; _dt_bright[2] = color[2] * 1.2;
  // Cached trig for inlined p4
  const cxw = _p4_cxw, sxw = _p4_sxw, cyw = _p4_cyw, syw = _p4_syw;
  const b = _dt_b, pt = _dt_pt;
  const cornerA = _dt_cornerA, cornerD = _dt_cornerD;
  for (let pi = 0; pi < 6; pi++) {
    const v1 = _dtPairs[pi][0], v2 = _dtPairs[pi][1], f1 = _dtPairs[pi][2], f2 = _dtPairs[pi][3];
    for (let fs1 = -1; fs1 <= 1; fs1 += 2) {
      for (let fs2 = -1; fs2 <= 1; fs2 += 2) {
        b[0] = cx; b[1] = cy; b[2] = cz; b[3] = cw;
        b[f1] += fs1 * e;
        b[f2] += fs2 * e;
        for (let ci = 0; ci < 4; ci++) {
          pt[0] = b[0]; pt[1] = b[1]; pt[2] = b[2]; pt[3] = b[3];
          pt[v1] += cornerA[ci] * t;
          pt[v2] += cornerD[ci] * t;
          const nx = pt[0] * cxw - pt[3] * sxw;
          let dw = pt[0] * sxw + pt[3] * cxw;
          const nz = pt[2] * cyw - dw * syw;
          dw = pt[2] * syw + dw * cyw;
          const dst = _dt_pArr[ci];
          dst[0] = nx + dw * 0.15; dst[1] = pt[1]; dst[2] = nz + dw * 0.15;
        }
        fillQuad(_dt_p0, _dt_p1, _dt_p2, _dt_p3, _dt_bright);
      }
    }
  }
}

function drawBlockArrayPreview(blockArray, scale) {
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 7; z += 1) {
        for (let w = 0; w < 7; w += 1) {
        const value = blockArray[x][y][z][w];
        if (!value) continue;
        drawBlockVisual(x, y, z + 1.5, w, value, scale, false);
        }
      }
    }
  }
}

function drawHoldPreview() {
  if (state.hidenext !== 0) return;
  renderer.pushMatrix();
  renderer.translatef(-0.45, -1.4, 0);
  renderer.translatef(0.480, 0.210, 0);
  renderer.multMatrixf(buildViewRotationMatrix());
  drawBlockArrayPreview(state.holdblock, 0.02);
  renderer.popMatrix();
}

function drawNextPreview() {
  if (state.hidenext !== 0) return;
  renderer.pushMatrix();
  renderer.translatef(0.6, 0.55, 0);
  renderer.multMatrixf(buildViewRotationMatrix());
  drawBlockArrayPreview(state.nextblock, 0.03);
  renderer.popMatrix();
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

// Draw special decoration on all 4D tesseract faces
// Projects each 3D decoration vertex through p4 with block's w coordinate
// Then repeats on w-faces by swapping z↔w dimensions
// Uses module-level projection state to avoid creating closures per call
let _sp4d_mode = 0; // 0=normal, 1=z-face proj, 2=w-face proj
let _sp4d_glw = 0, _sp4d_glz = 0;
let _sp4d_origLS, _sp4d_origLN, _sp4d_origFQ;

function _sp4d_proj(pt) {
  return p4(pt[0], pt[1], pt[2] || 0, _sp4d_glw);
}
function _sp4d_projW(pt) {
  return p4(pt[0], pt[1], _sp4d_glz, pt[2] || 0);
}
function _sp4d_lineStripZ(pts, col) { _sp4d_origLS(pts.map(_sp4d_proj), col); }
function _sp4d_linesZ(pts, col) { _sp4d_origLN(pts.map(_sp4d_proj), col); }
function _sp4d_fillQuadZ(a, b, c, d, col) { _sp4d_origFQ(_sp4d_proj(a), _sp4d_proj(b), _sp4d_proj(c), _sp4d_proj(d), col); }
function _sp4d_lineStripW(pts, col) { _sp4d_origLS(pts.map(_sp4d_projW), col); }
function _sp4d_linesW(pts, col) { _sp4d_origLN(pts.map(_sp4d_projW), col); }
function _sp4d_fillQuadW(a, b, c, d, col) { _sp4d_origFQ(_sp4d_projW(a), _sp4d_projW(b), _sp4d_projW(c), _sp4d_projW(d), col); }

function drawSpecialPic4D(pic, glx, gly, glz, glw, t, color, val) {
  _sp4d_origLS = lineStrip; _sp4d_origLN = lines; _sp4d_origFQ = fillQuad;
  _sp4d_glw = glw; _sp4d_glz = glz;
  // Pass 1: z-faces
  lineStrip = _sp4d_lineStripZ;
  lines = _sp4d_linesZ;
  fillQuad = _sp4d_fillQuadZ;
  drawSpecialPic(pic, glx, gly, glz, t, color, val);
  // Pass 2: w-faces
  lineStrip = _sp4d_lineStripW;
  lines = _sp4d_linesW;
  fillQuad = _sp4d_fillQuadW;
  drawSpecialPic(pic, glx, gly, glw, t, color, val);
  // Restore
  lineStrip = _sp4d_origLS; lines = _sp4d_origLN; fillQuad = _sp4d_origFQ;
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
  } else if (pic === 38 || pic === 41 || pic === 42 || pic === 52 || pic === 54 || pic === 55 || pic === 60 || pic === 62) {
    specialColor = jitterColor(65536, 65536, 16384, color);
  } else if (pic === 53 || pic === 56 || pic === 57 || pic === 58 || pic === 59 || pic === 61 || pic === 63 || pic === 65 || pic === 66 || pic === 69 || pic === 75 || (pic === 12 && (val & 255) > 127) || pic === 94 || pic === 96) {
    specialColor = jitterColor(16384, 65536, 65536, color);
  } else if (pic === 72 || pic === 73 || pic === 74 || pic === 80 || pic === 81 || pic === 84 || pic === 85 || pic === 86) {
    specialColor = jitterColor(16384, 32768, 65536, color);
  }
  const q = (verts, alpha = 1) => fillQuad(verts[0], verts[1], verts[2], verts[3], [specialColor[0], specialColor[1], specialColor[2], alpha]);
  // Line color: complementary (inverted) for visibility, except bomb (pic 27)
  const lc = (pic === 27) ? specialColor : [1 - specialColor[0], 1 - specialColor[1], 1 - specialColor[2], specialColor[3]];
  if (pic === 27) {
    lineStrip([[0.6 * t + x, -0.6 * t + y, e + z], [0.6 * t + x, 0.6 * t + y, e + z], [-0.6 * t + x, 0.6 * t + y, e + z], [-0.6 * t + x, -0.6 * t + y, e + z], [0.2 * t + x, -0.6 * t + y, e + z], [-0.1 * t + x, -0.4 * t + y, e + z], [0.2 * t + x, -0.6 * t + y, e + z], [-0.1 * t + x, -0.8 * t + y, e + z]], lc);
    lines([[0.8 * t + x, 0.8 * t + y, e + z], [-0.8 * t + x, -0.8 * t + y, e + z], [-0.8 * t + x, 0.8 * t + y, e + z], [0.8 * t + x, -0.8 * t + y, e + z]], lc);
    lineStrip([[0.6 * t + x, -0.6 * t + y, -e + z], [0.6 * t + x, 0.6 * t + y, -e + z], [-0.6 * t + x, 0.6 * t + y, -e + z], [-0.6 * t + x, -0.6 * t + y, -e + z], [0.2 * t + x, -0.6 * t + y, -e + z], [-0.1 * t + x, -0.4 * t + y, -e + z], [0.2 * t + x, -0.6 * t + y, -e + z], [-0.1 * t + x, -0.8 * t + y, -e + z]], lc);
    lines([[0.8 * t + x, 0.8 * t + y, -e + z], [-0.8 * t + x, -0.8 * t + y, -e + z], [-0.8 * t + x, 0.8 * t + y, -e + z], [0.8 * t + x, -0.8 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 72) {
    lineStrip([[-0.5 * t + x, -0.5 * t + y, e + z], [0 + x, 0 + y, e + z], [-0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, e + z], [0.5 * t + x, 0 + y, e + z], [0 + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[-0.5 * t + x, -0.5 * t + y, -e + z], [0 + x, 0 + y, -e + z], [-0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, -e + z], [0.5 * t + x, 0 + y, -e + z], [0 + x, 0.5 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 73) {
    lineStrip([[0.5 * t + x, -0.5 * t + y, e + z], [0 + x, 0 + y, e + z], [0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, e + z], [-0.5 * t + x, 0 + y, e + z], [0 + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[0.5 * t + x, -0.5 * t + y, -e + z], [0 + x, 0 + y, -e + z], [0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lineStrip([[0 + x, -0.5 * t + y, -e + z], [-0.5 * t + x, 0 + y, -e + z], [0 + x, 0.5 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 74) {
    lines([[-0.5 * t + x, -0.5 * t + y, e + z], [-0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lines([[-0.5 * t + x, 0 + y, e + z], [0.5 * t + x, 0 + y, e + z]], lc);
    lines([[0.5 * t + x, -0.5 * t + y, e + z], [0.5 * t + x, 0.5 * t + y, e + z]], lc);
    lines([[-0.3 * t + x, -0.3 * t + y, e + z], [0.3 * t + x, 0.3 * t + y, e + z], [0.3 * t + x, -0.3 * t + y, e + z], [-0.3 * t + x, 0.3 * t + y, e + z]], lc);
    lines([[-0.5 * t + x, -0.5 * t + y, -e + z], [-0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lines([[-0.5 * t + x, 0 + y, -e + z], [0.5 * t + x, 0 + y, -e + z]], lc);
    lines([[0.5 * t + x, -0.5 * t + y, -e + z], [0.5 * t + x, 0.5 * t + y, -e + z]], lc);
    lines([[-0.3 * t + x, -0.3 * t + y, -e + z], [0.3 * t + x, 0.3 * t + y, -e + z], [0.3 * t + x, -0.3 * t + y, -e + z], [-0.3 * t + x, 0.3 * t + y, -e + z]], lc);
    return true;
  }
  // pic 75 (obstacle): filled cross (+ shape) on two faces
  if (pic === 75) {
    q([[0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, 0.1 * t + y, -e + z], [-0.3 * t + x, -0.1 * t + y, -e + z], [0.3 * t + x, -0.1 * t + y, -e + z]]);
    q([[0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, 0.1 * t + y, e + z], [-0.3 * t + x, -0.1 * t + y, e + z], [0.3 * t + x, -0.1 * t + y, e + z]]);
    q([[0.1 * t + x, 0.3 * t + y, -e + z], [-0.1 * t + x, 0.3 * t + y, -e + z], [-0.1 * t + x, -0.3 * t + y, -e + z], [0.1 * t + x, -0.3 * t + y, -e + z]]);
    q([[0.1 * t + x, 0.3 * t + y, e + z], [-0.1 * t + x, 0.3 * t + y, e + z], [-0.1 * t + x, -0.3 * t + y, e + z], [0.1 * t + x, -0.3 * t + y, e + z]]);
    return true;
  }
  // pic 80 (blindboard): horizontal eye shape with X on two faces
  if (pic === 80) {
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
    lines([[-0.4 * t + x, -0.4 * t + y, e + z], [0.4 * t + x, 0.4 * t + y, e + z], [0.4 * t + x, -0.4 * t + y, e + z], [-0.4 * t + x, 0.4 * t + y, e + z]], lc);
    lineStrip(eyeTop.map(p => [p[0], p[1], -e + z]), lc);
    lineStrip(eyeBot.map(p => [p[0], p[1], -e + z]), lc);
    lines([[-0.4 * t + x, -0.4 * t + y, -e + z], [0.4 * t + x, 0.4 * t + y, -e + z], [0.4 * t + x, -0.4 * t + y, -e + z], [-0.4 * t + x, 0.4 * t + y, -e + z]], lc);
    return true;
  }
  if (pic === 81) {
    lineStrip([[-0.2*t+x, -0.6*t+y, e+z], [0.2*t+x, -0.6*t+y, e+z], [0.2*t+x, -0.2*t+y, e+z], [-0.2*t+x, -0.2*t+y, e+z], [-0.2*t+x, -0.6*t+y, e+z]], lc);
    lines([[0+x, -0.6*t+y, e+z], [0+x, -0.2*t+y, e+z], [-0.2*t+x, -0.4*t+y, e+z], [0.2*t+x, -0.4*t+y, e+z]], lc);
    lineStrip([[-0.5*t+x, 0.0+y, e+z], [-0.1*t+x, 0.0+y, e+z], [-0.1*t+x, 0.4*t+y, e+z], [-0.5*t+x, 0.4*t+y, e+z], [-0.5*t+x, 0.0+y, e+z]], lc);
    lines([[-0.3*t+x, 0.0+y, e+z], [-0.3*t+x, 0.4*t+y, e+z], [-0.5*t+x, 0.2*t+y, e+z], [-0.1*t+x, 0.2*t+y, e+z]], lc);
    lineStrip([[0.1*t+x, 0.0+y, e+z], [0.5*t+x, 0.0+y, e+z], [0.5*t+x, 0.4*t+y, e+z], [0.1*t+x, 0.4*t+y, e+z], [0.1*t+x, 0.0+y, e+z]], lc);
    lines([[0.3*t+x, 0.0+y, e+z], [0.3*t+x, 0.4*t+y, e+z], [0.1*t+x, 0.2*t+y, e+z], [0.5*t+x, 0.2*t+y, e+z]], lc);
    lineStrip([[-0.2*t+x, -0.6*t+y, -e+z], [0.2*t+x, -0.6*t+y, -e+z], [0.2*t+x, -0.2*t+y, -e+z], [-0.2*t+x, -0.2*t+y, -e+z], [-0.2*t+x, -0.6*t+y, -e+z]], lc);
    lines([[0+x, -0.6*t+y, -e+z], [0+x, -0.2*t+y, -e+z], [-0.2*t+x, -0.4*t+y, -e+z], [0.2*t+x, -0.4*t+y, -e+z]], lc);
    lineStrip([[-0.5*t+x, 0.0+y, -e+z], [-0.1*t+x, 0.0+y, -e+z], [-0.1*t+x, 0.4*t+y, -e+z], [-0.5*t+x, 0.4*t+y, -e+z], [-0.5*t+x, 0.0+y, -e+z]], lc);
    lines([[-0.3*t+x, 0.0+y, -e+z], [-0.3*t+x, 0.4*t+y, -e+z], [-0.5*t+x, 0.2*t+y, -e+z], [-0.1*t+x, 0.2*t+y, -e+z]], lc);
    lineStrip([[0.1*t+x, 0.0+y, -e+z], [0.5*t+x, 0.0+y, -e+z], [0.5*t+x, 0.4*t+y, -e+z], [0.1*t+x, 0.4*t+y, -e+z], [0.1*t+x, 0.0+y, -e+z]], lc);
    lines([[0.3*t+x, 0.0+y, -e+z], [0.3*t+x, 0.4*t+y, -e+z], [0.1*t+x, 0.2*t+y, -e+z], [0.5*t+x, 0.2*t+y, -e+z]], lc);
    return true;
  }
  if (pic === 84) {
    lines([[-0.25*t+x, 0.6*t+y, e+z], [-0.25*t+x, -0.1*t+y, e+z]], lc);
    lines([[0.25*t+x, 0.6*t+y, e+z], [0.25*t+x, -0.1*t+y, e+z]], lc);
    lineStrip([[-0.5*t+x, -0.1*t+y, e+z], [x, -0.6*t+y, e+z], [0.5*t+x, -0.1*t+y, e+z]], lc);
    lines([[-0.25*t+x, 0.6*t+y, -e+z], [-0.25*t+x, -0.1*t+y, -e+z]], lc);
    lines([[0.25*t+x, 0.6*t+y, -e+z], [0.25*t+x, -0.1*t+y, -e+z]], lc);
    lineStrip([[-0.5*t+x, -0.1*t+y, -e+z], [x, -0.6*t+y, -e+z], [0.5*t+x, -0.1*t+y, -e+z]], lc);
    return true;
  }
  if (pic === 85) {
    lineStrip([[-0.5*t+x,-0.3*t+y,e+z],[-.05*t+x,-0.3*t+y,e+z],[-.05*t+x,0.3*t+y,e+z],[-0.5*t+x,0.3*t+y,e+z],[-0.5*t+x,-0.3*t+y,e+z]], lc);
    lineStrip([[0.05*t+x,-0.3*t+y,e+z],[0.5*t+x,-0.3*t+y,e+z],[0.5*t+x,0.3*t+y,e+z],[0.05*t+x,0.3*t+y,e+z],[0.05*t+x,-0.3*t+y,e+z]], lc);
    lineStrip([[-0.5*t+x,-0.3*t+y,-e+z],[-.05*t+x,-0.3*t+y,-e+z],[-.05*t+x,0.3*t+y,-e+z],[-0.5*t+x,0.3*t+y,-e+z],[-0.5*t+x,-0.3*t+y,-e+z]], lc);
    lineStrip([[0.05*t+x,-0.3*t+y,-e+z],[0.5*t+x,-0.3*t+y,-e+z],[0.5*t+x,0.3*t+y,-e+z],[0.05*t+x,0.3*t+y,-e+z],[0.05*t+x,-0.3*t+y,-e+z]], lc);
    lineStrip([[-0.5*t+x,e+y,-0.3*t+z],[-.05*t+x,e+y,-0.3*t+z],[-.05*t+x,e+y,0.3*t+z],[-0.5*t+x,e+y,0.3*t+z],[-0.5*t+x,e+y,-0.3*t+z]], lc);
    lineStrip([[0.05*t+x,e+y,-0.3*t+z],[0.5*t+x,e+y,-0.3*t+z],[0.5*t+x,e+y,0.3*t+z],[0.05*t+x,e+y,0.3*t+z],[0.05*t+x,e+y,-0.3*t+z]], lc);
    lineStrip([[-0.5*t+x,-e+y,-0.3*t+z],[-.05*t+x,-e+y,-0.3*t+z],[-.05*t+x,-e+y,0.3*t+z],[-0.5*t+x,-e+y,0.3*t+z],[-0.5*t+x,-e+y,-0.3*t+z]], lc);
    lineStrip([[0.05*t+x,-e+y,-0.3*t+z],[0.5*t+x,-e+y,-0.3*t+z],[0.5*t+x,-e+y,0.3*t+z],[0.05*t+x,-e+y,0.3*t+z],[0.05*t+x,-e+y,-0.3*t+z]], lc);
    lineStrip([[e+x,-0.3*t+y,-0.5*t+z],[e+x,-0.3*t+y,-.05*t+z],[e+x,0.3*t+y,-.05*t+z],[e+x,0.3*t+y,-0.5*t+z],[e+x,-0.3*t+y,-0.5*t+z]], lc);
    lineStrip([[e+x,-0.3*t+y,0.05*t+z],[e+x,-0.3*t+y,0.5*t+z],[e+x,0.3*t+y,0.5*t+z],[e+x,0.3*t+y,0.05*t+z],[e+x,-0.3*t+y,0.05*t+z]], lc);
    lineStrip([[-e+x,-0.3*t+y,-0.5*t+z],[-e+x,-0.3*t+y,-.05*t+z],[-e+x,0.3*t+y,-.05*t+z],[-e+x,0.3*t+y,-0.5*t+z],[-e+x,-0.3*t+y,-0.5*t+z]], lc);
    lineStrip([[-e+x,-0.3*t+y,0.05*t+z],[-e+x,-0.3*t+y,0.5*t+z],[-e+x,0.3*t+y,0.5*t+z],[-e+x,0.3*t+y,0.05*t+z],[-e+x,-0.3*t+y,0.05*t+z]], lc);
    return true;
  }
  if (pic === 86) {
    lineStrip([[-0.55*t+x,-0.55*t+y,e+z],[-0.22*t+x,-0.55*t+y,e+z],[-0.22*t+x,-0.1*t+y,e+z],[-0.55*t+x,-0.1*t+y,e+z],[-0.55*t+x,-0.55*t+y,e+z]], lc);
    lineStrip([[-0.165*t+x,-0.55*t+y,e+z],[0.165*t+x,-0.55*t+y,e+z],[0.165*t+x,-0.1*t+y,e+z],[-0.165*t+x,-0.1*t+y,e+z],[-0.165*t+x,-0.55*t+y,e+z]], lc);
    lineStrip([[0.22*t+x,-0.55*t+y,e+z],[0.55*t+x,-0.55*t+y,e+z],[0.55*t+x,-0.1*t+y,e+z],[0.22*t+x,-0.1*t+y,e+z],[0.22*t+x,-0.55*t+y,e+z]], lc);
    lineStrip([[-0.4*t+x,0.05*t+y,e+z],[-0.03*t+x,0.05*t+y,e+z],[-0.03*t+x,0.5*t+y,e+z],[-0.4*t+x,0.5*t+y,e+z],[-0.4*t+x,0.05*t+y,e+z]], lc);
    lineStrip([[0.03*t+x,0.05*t+y,e+z],[0.4*t+x,0.05*t+y,e+z],[0.4*t+x,0.5*t+y,e+z],[0.03*t+x,0.5*t+y,e+z],[0.03*t+x,0.05*t+y,e+z]], lc);
    lineStrip([[-0.55*t+x,-0.55*t+y,-e+z],[-0.22*t+x,-0.55*t+y,-e+z],[-0.22*t+x,-0.1*t+y,-e+z],[-0.55*t+x,-0.1*t+y,-e+z],[-0.55*t+x,-0.55*t+y,-e+z]], lc);
    lineStrip([[-0.165*t+x,-0.55*t+y,-e+z],[0.165*t+x,-0.55*t+y,-e+z],[0.165*t+x,-0.1*t+y,-e+z],[-0.165*t+x,-0.1*t+y,-e+z],[-0.165*t+x,-0.55*t+y,-e+z]], lc);
    lineStrip([[0.22*t+x,-0.55*t+y,-e+z],[0.55*t+x,-0.55*t+y,-e+z],[0.55*t+x,-0.1*t+y,-e+z],[0.22*t+x,-0.1*t+y,-e+z],[0.22*t+x,-0.55*t+y,-e+z]], lc);
    lineStrip([[-0.4*t+x,0.05*t+y,-e+z],[-0.03*t+x,0.05*t+y,-e+z],[-0.03*t+x,0.5*t+y,-e+z],[-0.4*t+x,0.5*t+y,-e+z],[-0.4*t+x,0.05*t+y,-e+z]], lc);
    lineStrip([[0.03*t+x,0.05*t+y,-e+z],[0.4*t+x,0.05*t+y,-e+z],[0.4*t+x,0.5*t+y,-e+z],[0.03*t+x,0.5*t+y,-e+z],[0.03*t+x,0.05*t+y,-e+z]], lc);
    lineStrip([[-0.55*t+x,e+y,-0.55*t+z],[-0.22*t+x,e+y,-0.55*t+z],[-0.22*t+x,e+y,-0.1*t+z],[-0.55*t+x,e+y,-0.1*t+z],[-0.55*t+x,e+y,-0.55*t+z]], lc);
    lineStrip([[-0.165*t+x,e+y,-0.55*t+z],[0.165*t+x,e+y,-0.55*t+z],[0.165*t+x,e+y,-0.1*t+z],[-0.165*t+x,e+y,-0.1*t+z],[-0.165*t+x,e+y,-0.55*t+z]], lc);
    lineStrip([[0.22*t+x,e+y,-0.55*t+z],[0.55*t+x,e+y,-0.55*t+z],[0.55*t+x,e+y,-0.1*t+z],[0.22*t+x,e+y,-0.1*t+z],[0.22*t+x,e+y,-0.55*t+z]], lc);
    lineStrip([[-0.4*t+x,e+y,0.05*t+z],[-0.03*t+x,e+y,0.05*t+z],[-0.03*t+x,e+y,0.5*t+z],[-0.4*t+x,e+y,0.5*t+z],[-0.4*t+x,e+y,0.05*t+z]], lc);
    lineStrip([[0.03*t+x,e+y,0.05*t+z],[0.4*t+x,e+y,0.05*t+z],[0.4*t+x,e+y,0.5*t+z],[0.03*t+x,e+y,0.5*t+z],[0.03*t+x,e+y,0.05*t+z]], lc);
    lineStrip([[-0.55*t+x,-e+y,-0.55*t+z],[-0.22*t+x,-e+y,-0.55*t+z],[-0.22*t+x,-e+y,-0.1*t+z],[-0.55*t+x,-e+y,-0.1*t+z],[-0.55*t+x,-e+y,-0.55*t+z]], lc);
    lineStrip([[-0.165*t+x,-e+y,-0.55*t+z],[0.165*t+x,-e+y,-0.55*t+z],[0.165*t+x,-e+y,-0.1*t+z],[-0.165*t+x,-e+y,-0.1*t+z],[-0.165*t+x,-e+y,-0.55*t+z]], lc);
    lineStrip([[0.22*t+x,-e+y,-0.55*t+z],[0.55*t+x,-e+y,-0.55*t+z],[0.55*t+x,-e+y,-0.1*t+z],[0.22*t+x,-e+y,-0.1*t+z],[0.22*t+x,-e+y,-0.55*t+z]], lc);
    lineStrip([[-0.4*t+x,-e+y,0.05*t+z],[-0.03*t+x,-e+y,0.05*t+z],[-0.03*t+x,-e+y,0.5*t+z],[-0.4*t+x,-e+y,0.5*t+z],[-0.4*t+x,-e+y,0.05*t+z]], lc);
    lineStrip([[0.03*t+x,-e+y,0.05*t+z],[0.4*t+x,-e+y,0.05*t+z],[0.4*t+x,-e+y,0.5*t+z],[0.03*t+x,-e+y,0.5*t+z],[0.03*t+x,-e+y,0.05*t+z]], lc);
    lineStrip([[e+x,-0.55*t+y,-0.55*t+z],[e+x,-0.22*t+y,-0.55*t+z],[e+x,-0.22*t+y,-0.1*t+z],[e+x,-0.55*t+y,-0.1*t+z],[e+x,-0.55*t+y,-0.55*t+z]], lc);
    lineStrip([[e+x,-0.165*t+y,-0.55*t+z],[e+x,0.165*t+y,-0.55*t+z],[e+x,0.165*t+y,-0.1*t+z],[e+x,-0.165*t+y,-0.1*t+z],[e+x,-0.165*t+y,-0.55*t+z]], lc);
    lineStrip([[e+x,0.22*t+y,-0.55*t+z],[e+x,0.55*t+y,-0.55*t+z],[e+x,0.55*t+y,-0.1*t+z],[e+x,0.22*t+y,-0.1*t+z],[e+x,0.22*t+y,-0.55*t+z]], lc);
    lineStrip([[e+x,-0.4*t+y,0.05*t+z],[e+x,-0.03*t+y,0.05*t+z],[e+x,-0.03*t+y,0.5*t+z],[e+x,-0.4*t+y,0.5*t+z],[e+x,-0.4*t+y,0.05*t+z]], lc);
    lineStrip([[e+x,0.03*t+y,0.05*t+z],[e+x,0.4*t+y,0.05*t+z],[e+x,0.4*t+y,0.5*t+z],[e+x,0.03*t+y,0.5*t+z],[e+x,0.03*t+y,0.05*t+z]], lc);
    lineStrip([[-e+x,-0.55*t+y,-0.55*t+z],[-e+x,-0.22*t+y,-0.55*t+z],[-e+x,-0.22*t+y,-0.1*t+z],[-e+x,-0.55*t+y,-0.1*t+z],[-e+x,-0.55*t+y,-0.55*t+z]], lc);
    lineStrip([[-e+x,-0.165*t+y,-0.55*t+z],[-e+x,0.165*t+y,-0.55*t+z],[-e+x,0.165*t+y,-0.1*t+z],[-e+x,-0.165*t+y,-0.1*t+z],[-e+x,-0.165*t+y,-0.55*t+z]], lc);
    lineStrip([[-e+x,0.22*t+y,-0.55*t+z],[-e+x,0.55*t+y,-0.55*t+z],[-e+x,0.55*t+y,-0.1*t+z],[-e+x,0.22*t+y,-0.1*t+z],[-e+x,0.22*t+y,-0.55*t+z]], lc);
    lineStrip([[-e+x,-0.4*t+y,0.05*t+z],[-e+x,-0.03*t+y,0.05*t+z],[-e+x,-0.03*t+y,0.5*t+z],[-e+x,-0.4*t+y,0.5*t+z],[-e+x,-0.4*t+y,0.05*t+z]], lc);
    lineStrip([[-e+x,0.03*t+y,0.05*t+z],[-e+x,0.4*t+y,0.05*t+z],[-e+x,0.4*t+y,0.5*t+z],[-e+x,0.03*t+y,0.5*t+z],[-e+x,0.03*t+y,0.05*t+z]], lc);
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
  if (pic === 42) {
    // W Del: arrows on Z faces (z = ±e), which appear on W faces via z↔w swap in pass 2
    // X-direction arrows to distinguish from Row Del's Y-direction arrows
    lineStrip([[0.5 * t + x, -0.3 * t + y, e + z], [0.7 * t + x, y, e + z], [-0.7 * t + x, y, e + z], [-0.5 * t + x, 0.3 * t + y, e + z]], lc);
    lineStrip([[0.5 * t + x, 0.3 * t + y, e + z], [0.7 * t + x, y, e + z], [-0.7 * t + x, y, e + z], [-0.5 * t + x, -0.3 * t + y, e + z]], lc);
    lineStrip([[0.5 * t + x, -0.3 * t + y, -e + z], [0.7 * t + x, y, -e + z], [-0.7 * t + x, y, -e + z], [-0.5 * t + x, 0.3 * t + y, -e + z]], lc);
    lineStrip([[0.5 * t + x, 0.3 * t + y, -e + z], [0.7 * t + x, y, -e + z], [-0.7 * t + x, y, -e + z], [-0.5 * t + x, -0.3 * t + y, -e + z]], lc);
    lineStrip([[-0.3 * t + x, 0.5 * t + y, e + z], [x, 0.7 * t + y, e + z], [x, -0.7 * t + y, e + z], [0.3 * t + x, -0.5 * t + y, e + z]], lc);
    lineStrip([[-0.3 * t + x, -0.5 * t + y, e + z], [x, -0.7 * t + y, e + z], [x, 0.7 * t + y, e + z], [0.3 * t + x, 0.5 * t + y, e + z]], lc);
    lineStrip([[-0.3 * t + x, 0.5 * t + y, -e + z], [x, 0.7 * t + y, -e + z], [x, -0.7 * t + y, -e + z], [0.3 * t + x, -0.5 * t + y, -e + z]], lc);
    lineStrip([[-0.3 * t + x, -0.5 * t + y, -e + z], [x, -0.7 * t + y, -e + z], [x, 0.7 * t + y, -e + z], [0.3 * t + x, 0.5 * t + y, -e + z]], lc);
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
    // Self-destruct: same 3-orthogonal-rect pattern as time bombs (pic 56)
    lineStrip([[x, t + y, t + z], [x, -t + y, t + z], [x, -t + y, -t + z], [x, t + y, -t + z], [x, t + y, t + z]], lc);
    lineStrip([[t + x, y, t + z], [-t + x, y, t + z], [-t + x, y, -t + z], [t + x, y, -t + z], [t + x, y, t + z]], lc);
    lineStrip([[t + x, t + y, z], [-t + x, t + y, z], [-t + x, -t + y, z], [t + x, -t + y, z], [t + x, t + y, z]], lc);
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
  // pic 82 (hole): three dashes at 12, 4, 8 o'clock positions
  if (pic === 82) {
    // 12 o'clock
    lines([[-0.15*t+x, -0.55*t+y, e+z], [0.15*t+x, -0.55*t+y, e+z]], lc);
    // 4 o'clock
    lines([[0.33*t+x, 0.17*t+y, e+z], [0.48*t+x, 0.43*t+y, e+z]], lc);
    // 8 o'clock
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
  if (pic === 8 && (val & 255) === 200) {
    specialColor = [1, 1, 1, 0.8];
    lineStrip([[0.4*t+x, -0.8*t+y, e+z], [0.4*t+x, 0.8*t+y, e+z]], specialColor);
    lineStrip([[-0.2*t+x, -0.8*t+y, e+z], [-0.7*t+x, -0.3*t+y, e+z], [-0.7*t+x, 0.3*t+y, e+z], [-0.2*t+x, 0.8*t+y, e+z]], specialColor);
    lineStrip([[0.4*t+x, -0.8*t+y, -e+z], [0.4*t+x, 0.8*t+y, -e+z]], specialColor);
    lineStrip([[-0.2*t+x, -0.8*t+y, -e+z], [-0.7*t+x, -0.3*t+y, -e+z], [-0.7*t+x, 0.3*t+y, -e+z], [-0.2*t+x, 0.8*t+y, -e+z]], specialColor);
    return true;
  }
  return false;
}

// W-depth rainbow color: w=0 red, w=3 green, w=6 blue
function depthColorFromW(gridW) {
  const t = Math.max(0, Math.min(1, gridW / 6)); // 0..1
  let r, g, b;
  if (t < 0.333) {
    // red → yellow (r=1, g rises)
    const f = t / 0.333;
    r = 1; g = f; b = 0;
  } else if (t < 0.667) {
    // yellow → green → cyan (r falls, g=1, b rises)
    const f = (t - 0.333) / 0.334;
    r = 1 - f; g = 1; b = f * 0.5;
  } else {
    // cyan → blue (r=0, g falls, b=1)
    const f = (t - 0.667) / 0.333;
    r = 0; g = 1 - f; b = 0.5 + f * 0.5;
  }
  return [r, g, b, 0.6];
}

// Draw body only (tesseract or wireframe) — used in pass 1
function drawBlockBody(gridX, gridY, gridZ, gridW, value, scale) {
  const { pic, color } = decodeBlockVisual(value);
  const x = (gridX - 3) * 2 * scale;
  const z = (gridY - 3) * 2 * scale;
  const y = (gridZ - 4.5) * 2 * scale;
  const w = (gridW - 3) * 2 * scale;
  const base = state.depthColor ? depthColorFromW(gridW) : color;
  if (pic === 95) {
    renderer.lineWidth(1.4);
    const v = [];
    for (let i = 0; i < 16; i++) {
      v[i] = p4(x + ((i & 8) ? scale : -scale), y + ((i & 4) ? scale : -scale), z + ((i & 2) ? scale : -scale), w + ((i & 1) ? scale : -scale));
    }
    const edge = (a, b) => { lines([v[a], v[b]], base); };
    for (let i = 0; i < 16; i++) { if (!(i & 1)) edge(i, i | 1); }
    for (let i = 0; i < 16; i++) { if (!(i & 2)) edge(i, i | 2); }
    for (let i = 0; i < 16; i++) { if (!(i & 4)) edge(i, i | 4); }
    for (let i = 0; i < 16; i++) { if (!(i & 8)) edge(i, i | 8); }
    return;
  }
  drawTesseract(x, y, z, w, scale, base);
}

// Draw decoration only — used in pass 2 (depth test off)
function drawBlockDecor(gridX, gridY, gridZ, gridW, value, scale) {
  const { pic, color } = decodeBlockVisual(value);
  if (pic === 95) return; // wireframe has no decoration
  const x = (gridX - 3) * 2 * scale;
  const z = (gridY - 3) * 2 * scale;
  const y = (gridZ - 4.5) * 2 * scale;
  const w = (gridW - 3) * 2 * scale;
  const base = state.depthColor ? depthColorFromW(gridW) : color;
  if (pic === 12 && (value & 255) > 127) {
    const e = scale * 0.85;
    const _jc = jitterColor(16384, 32768, 65536, color);
    const c = [_jc[0] * 0.4 + 0.5, _jc[1] * 0.2, _jc[2] * 0.2, 0.85];
    // 5-pointed star (red-tinted, jittered) on z+ face
    const _sr4 = e * 0.55, _si4 = e * 0.22, _zf4 = z + scale * 1.001;
    const _pts4 = [];
    for (let i = 0; i < 5; i++) {
      const a1 = (i * 72 - 90) * Math.PI / 180;
      const a2 = ((i * 72 + 36) - 90) * Math.PI / 180;
      _pts4.push(p4(x + _sr4 * Math.cos(a1), y + _sr4 * Math.sin(a1), _zf4, w));
      _pts4.push(p4(x + _si4 * Math.cos(a2), y + _si4 * Math.sin(a2), _zf4, w));
    }
    _pts4.push(_pts4[0]);
    lineStrip(_pts4, c);
    return;
  }
  drawSpecialPic4D(pic, x, y, z, w, scale, base, value);
}

// Combined draw for non-batched contexts (preview, items etc.)
function drawBlockVisual(gridX, gridY, gridZ, gridW, value, scale, highlight = false) {
  drawBlockBody(gridX, gridY, gridZ, gridW, value, scale);
  const { pic } = decodeBlockVisual(value);
  if (pic !== 95) {
    const gl = renderer.gl;
    gl.disable(gl.DEPTH_TEST);
    renderer.lineWidth(1.4);
    drawBlockDecor(gridX, gridY, gridZ, gridW, value, scale);
    renderer.lineWidth(1.4);
    gl.enable(gl.DEPTH_TEST);
  }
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

// Build combined 3D rotation matrix from YZ/XZ/XY plane angles (column-major)
// Replaces rotatef(wAngleX,1,0,0) * rotatef(wAngleY,0,1,0) * rotatef(wAngleZ,0,0,1)
// Pre-allocated matrix buffers (avoid per-frame Float32Array allocation)
const _viewRotBuf = new Float32Array(16);
const _zRotBuf = new Float32Array(16);
let _cachedViewRotAngles = { x: NaN, y: NaN, z: NaN };
let _cachedZRotAngle = NaN;

function buildViewRotationMatrix() {
  // Return cached matrix if angles unchanged this frame
  if (state.wAngleX === _cachedViewRotAngles.x &&
      state.wAngleY === _cachedViewRotAngles.y &&
      state.wAngleZ === _cachedViewRotAngles.z) {
    return _viewRotBuf;
  }
  _cachedViewRotAngles.x = state.wAngleX;
  _cachedViewRotAngles.y = state.wAngleY;
  _cachedViewRotAngles.z = state.wAngleZ;
  const a1 = state.wAngleX * Math.PI / 180;
  const a2 = state.wAngleY * Math.PI / 180;
  const a3 = state.wAngleZ * Math.PI / 180;
  const c1 = Math.cos(a1), s1 = Math.sin(a1);
  const c2 = Math.cos(a2), s2 = Math.sin(a2);
  const c3 = Math.cos(a3), s3 = Math.sin(a3);
  const m = _viewRotBuf;
  m[0] = c2*c3;       m[1] = s1*s2*c3+c1*s3;  m[2] = -c1*s2*c3+s1*s3; m[3] = 0;
  m[4] = -c2*s3;      m[5] = -s1*s2*s3+c1*c3; m[6] = c1*s2*s3+s1*c3;  m[7] = 0;
  m[8] = s2;          m[9] = -s1*c2;           m[10] = c1*c2;           m[11] = 0;
  m[12] = 0;          m[13] = 0;               m[14] = 0;               m[15] = 1;
  return _viewRotBuf;
}

// Build Z-axis rotation matrix from radians (column-major), cached
function buildZRotMatrix(angleRad) {
  if (angleRad === _cachedZRotAngle) return _zRotBuf;
  _cachedZRotAngle = angleRad;
  const c = Math.cos(angleRad), s = Math.sin(angleRad);
  const m = _zRotBuf;
  m[0]=c; m[1]=s; m[2]=0; m[3]=0; m[4]=-s; m[5]=c; m[6]=0; m[7]=0;
  m[8]=0; m[9]=0; m[10]=1; m[11]=0; m[12]=0; m[13]=0; m[14]=0; m[15]=1;
  return _zRotBuf;
}

// Cached trig values for p4 — updated once per frame via updateP4Cache()
let _p4_cxw = 1, _p4_sxw = 0, _p4_cyw = 1, _p4_syw = 0;

function updateP4Cache() {
  const axw = state.wAngleXW * Math.PI / 180;
  _p4_cxw = Math.cos(axw);
  _p4_sxw = Math.sin(axw);
  const ayw = state.wAngleYW * Math.PI / 180;
  _p4_cyw = Math.cos(ayw);
  _p4_syw = Math.sin(ayw);
}

// 4D GL-space point → projected 3D GL-space point
// Applies XW/YW rotation then orthographic W projection
// Uses cached trig values (call updateP4Cache() once per frame)
function p4(x, y, z, w) {
  // XW rotation (GL_x ↔ GL_w)
  const nx = x * _p4_cxw - w * _p4_sxw;
  let dw = x * _p4_sxw + w * _p4_cxw;
  // YW rotation (GL_z ↔ GL_w, since game_y = GL_z)
  const nz = z * _p4_cyw - dw * _p4_syw;
  dw = z * _p4_syw + dw * _p4_cyw;
  return [nx + dw * 0.15, y, nz + dw * 0.15];
}

// 4D->3D projection for game-grid coordinates (uses cached trig from updateP4Cache)
function project4Dto3D(x4, y4, z4, w4) {
  let dx = x4 - 3, dy = y4 - 3, dw = w4 - 3;
  // XW rotation (cached)
  const dx2 = dx * _p4_cxw - dw * _p4_sxw;
  let dw2 = dx * _p4_sxw + dw * _p4_cxw;
  // YW rotation (cached)
  const dy2 = dy * _p4_cyw - dw2 * _p4_syw;
  dw2 = dy * _p4_syw + dw2 * _p4_cyw;
  return { x: 3 + dx2 + dw2 * 0.15, y: 3 + dy2 + dw2 * 0.15, z: z4 };
}

const _stealthColor4 = [0.08, 0.08, 0.1, 0.5];
function drawBlockStealth4(gridX, gridY, gridZ, gridW, scale) {
  const x = (gridX - 3) * 2 * scale;
  const z = (gridY - 3) * 2 * scale;
  const y = (gridZ - 4.5) * 2 * scale;
  const w = (gridW - 3) * 2 * scale;
  const s = scale;
  renderer.lineWidth(0.7);
  const v = [];
  for (let i = 0; i < 16; i++) {
    v[i] = p4(x + ((i & 8) ? s : -s), y + ((i & 4) ? s : -s), z + ((i & 2) ? s : -s), w + ((i & 1) ? s : -s));
  }
  const edge = (a, b) => { lines([v[a], v[b]], _stealthColor4); };
  for (let i = 0; i < 16; i++) { if (!(i & 1)) edge(i, i | 1); }
  for (let i = 0; i < 16; i++) { if (!(i & 2)) edge(i, i | 2); }
  for (let i = 0; i < 16; i++) { if (!(i & 4)) edge(i, i | 4); }
  for (let i = 0; i < 16; i++) { if (!(i & 8)) edge(i, i | 8); }
  renderer.lineWidth(1.4);
}
function drawBoardAndBlocks() {
  const t2 = state.t2;
  if (state.blindboard > now()) return;

  // captureMode: skip board outline, only draw blocks
  if (!state.captureMode) {
  const floorY = -9.95 * t2 + state.floorz * 2 * t2;
  const floorFillTop = -9.975 * t2 + state.floorz * 2 * t2;
  const floorFillBottom = -10.025 * t2 + state.floorz * 2 * t2;
  const floorY2 = -10.05 * t2 + state.floorz * 2 * t2;

  const s7 = 7 * t2, s5 = 5 * t2, s3 = 3 * t2;

  // Floor fill quads — only at w=0
  fillQuad(p4(-s7, floorFillTop, -s7, 0), p4(s7, floorFillTop, -s7, 0), p4(s7, floorFillTop, s7, 0), p4(-s7, floorFillTop, s7, 0), [0.7, 0.7, 0.7, 1]);
  fillQuad(p4(-s7, floorFillBottom, -s7, 0), p4(s7, floorFillBottom, -s7, 0), p4(s7, floorFillBottom, s7, 0), p4(-s7, floorFillBottom, s7, 0), [0.7, 0.7, 0.7, 1]);

  // Helper: draw 12 edges of (x,y,w) cube at fixed z-height h, half-size s
  // Uses reusable vertex buffer to avoid allocating 24 arrays per call
  const _ceVerts = Array.from({ length: 24 }, () => [0, 0, 0]);
  function drawCubeEdges(h, s) {
    // Compute all 8 corner points (±s, h, ±s, ±s) — reuse across 3 edges each
    // Corners: [x_sign, z_sign, w_sign] → index 0..7
    // bit0=w_sign, bit1=z_sign, bit2=x_sign (0=negative, 1=positive)
    const ns = -s;
    const c0 = p4(ns, h, ns, ns); // ---
    const c1 = p4(ns, h, ns,  s); // --+
    const c2 = p4(ns, h,  s, ns); // -+-
    const c3 = p4(ns, h,  s,  s); // -++
    const c4 = p4( s, h, ns, ns); // +--
    const c5 = p4( s, h, ns,  s); // +-+
    const c6 = p4( s, h,  s, ns); // ++-
    const c7 = p4( s, h,  s,  s); // +++
    // 4 w-lines (flip w: bit0)
    _ceVerts[0] = c0; _ceVerts[1] = c1;   // --- to --+
    _ceVerts[2] = c2; _ceVerts[3] = c3;   // -+- to -++
    _ceVerts[4] = c4; _ceVerts[5] = c5;   // +-- to +-+
    _ceVerts[6] = c6; _ceVerts[7] = c7;   // ++- to +++
    // 4 z-lines (flip z: bit1)
    _ceVerts[8] = c0; _ceVerts[9] = c2;   // --- to -+-
    _ceVerts[10] = c1; _ceVerts[11] = c3;  // --+ to -++
    _ceVerts[12] = c4; _ceVerts[13] = c6;  // +-- to ++-
    _ceVerts[14] = c5; _ceVerts[15] = c7;  // +-+ to +++
    // 4 x-lines (flip x: bit2)
    _ceVerts[16] = c0; _ceVerts[17] = c4;  // --- to +--
    _ceVerts[18] = c1; _ceVerts[19] = c5;  // --+ to +-+
    _ceVerts[20] = c2; _ceVerts[21] = c6;  // -+- to ++-
    _ceVerts[22] = c3; _ceVerts[23] = c7;  // -++ to +++
    lines(_ceVerts);
  }

  // Floor levels: 3 concentric (x,y,w) cubes (±7, ±5, ±3) × 12 edges each
  drawCubeEdges(floorY, s7); drawCubeEdges(floorY, s5); drawCubeEdges(floorY, s3);
  drawCubeEdges(floorY2, s7); drawCubeEdges(floorY2, s5); drawCubeEdges(floorY2, s3);

  // Bottom grid when floorz=0: 3 concentric cubes
  if (state.floorz === 0) {
    const bY = -9.95 * t2;
    drawCubeEdges(bY, s7); drawCubeEdges(bY, s5); drawCubeEdges(bY, s3);
  }

  // Top band: outer cube only
  drawCubeEdges(6 * t2, s7);

  // Vertical pillars: 8 tesseract edges (x=±7, z=±7, w=±7)
  // Center of 8 vertices = (0,0,0) = rotation center
  for (const wx of [-s7, s7]) {
    lines([
      p4(-s7, floorY2, -s7, wx), p4(-s7, 6 * t2, -s7, wx),
      p4( s7, floorY2, -s7, wx), p4( s7, 6 * t2, -s7, wx),
      p4(-s7, floorY2,  s7, wx), p4(-s7, 6 * t2,  s7, wx),
      p4( s7, floorY2,  s7, wx), p4( s7, 6 * t2,  s7, wx),
      p4(-s7, 15 * t2, -s7, wx), p4(-s7, 6 * t2, -s7, wx),
      p4( s7, 15 * t2, -s7, wx), p4( s7, 6 * t2, -s7, wx),
      p4(-s7, 15 * t2,  s7, wx), p4(-s7, 6 * t2,  s7, wx),
      p4( s7, 15 * t2,  s7, wx), p4( s7, 6 * t2,  s7, wx),
    ]);
  }
  } // end if (!state.captureMode)

  // Pass 1: Draw all block bodies (depth test on, batched)
  renderer.beginBatch();
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 26; z += 1) {
        for (let w = 0; w < 7; w += 1) {
        const value = state.blk[x][y][z][w];
        if (!value) continue;
        drawBlockBody(x, y, z, w, value, t2);
        }
      }
    }
  }
  if (!state.hideblock) {
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let z = 0; z < 7; z += 1) {
          for (let w = 0; w < 7; w += 1) {
          const value = state.nowblock[x][y][z][w];
          if (!value) continue;
          drawBlockBody(
            x + state.blockpos[0], y + state.blockpos[1],
            z + state.blockpos[2], w + state.blockpos[3],
            value, t2);
          }
        }
      }
    }
  } else {
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let z = 0; z < 7; z += 1) {
          for (let w = 0; w < 7; w += 1) {
          const value = state.nowblock[x][y][z][w];
          if (!value) continue;
          drawBlockStealth4(
            x + state.blockpos[0], y + state.blockpos[1],
            z + state.blockpos[2], w + state.blockpos[3], t2);
          }
        }
      }
    }
  }
  renderer.endBatch();

  // Pass 2: Draw all decorations (depth test off, batched)
  const gl2 = renderer.gl;
  {
  gl2.disable(gl2.DEPTH_TEST);
  renderer.lineWidth(1.4);
  renderer.beginBatch();
  for (let x = 0; x < 7; x += 1) {
    for (let y = 0; y < 7; y += 1) {
      for (let z = 0; z < 26; z += 1) {
        for (let w = 0; w < 7; w += 1) {
        const value = state.blk[x][y][z][w];
        if (!value) continue;
        drawBlockDecor(x, y, z, w, value, t2);
        }
      }
    }
  }
  if (!state.hideblock) {
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        for (let z = 0; z < 7; z += 1) {
          for (let w = 0; w < 7; w += 1) {
          const value = state.nowblock[x][y][z][w];
          if (!value) continue;
          drawBlockDecor(
            x + state.blockpos[0], y + state.blockpos[1],
            z + state.blockpos[2], w + state.blockpos[3],
            value, t2);
          }
        }
      }
    }
  }
  renderer.endBatch();
  renderer.lineWidth(1.4);
  gl2.enable(gl2.DEPTH_TEST);
  }
}

function getActiveItemCodes4d() {
  const codes = new Set();
  for (let x = 0; x < 7; x++) {
    for (let y = 0; y < 7; y++) {
      for (let z = 0; z < 26; z++) {
        for (let w = 0; w < 7; w++) {
          const v = state.blk[x][y][z][w];
          if (v !== 0 && ITEM_DESC[v & 255]) codes.add(v & 255);
        }
      }
    }
  }
  const pieces = [state.nowblock, state.nextblock, state.holdblock];
  for (const blk of pieces) {
    if (!blk) continue;
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        for (let z = 0; z < 7; z++) {
          for (let w = 0; w < 7; w++) {
            const v = blk[x][y][z][w];
            if (v !== 0 && ITEM_DESC[v & 255]) codes.add(v & 255);
          }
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
  const codes = getActiveItemCodes4d();
  if (codes.length === 0) { state.itemInfoIndex = 0; return -1; }
  const now = Date.now();
  if (now - state.itemInfoLastSwitch > 1000) {
    state.itemInfoIndex = (state.itemInfoIndex + 1) % codes.length;
    state.itemInfoLastSwitch = now;
  }
  if (state.itemInfoIndex >= codes.length) state.itemInfoIndex = 0;
  return codes[state.itemInfoIndex];
}

function overlayToPixel(ox, oy) {
  const w = state.activitysizex, h = state.activitysizey;
  const eyeX = ox * 1.8, eyeY = oy * 1.8 - 0.2;
  const _k = viewK(w, h), ndcX = eyeX / (1.5 * _k), ndcY = eyeY / (1.5 * _k * h / w);
  const px = (ndcX + 1) / 2 * w;
  const py = h - ((ndcY + 1) / 2 * (h * 41 / 40) + h / 40);
  return [px, py];
}

const BOARD_UP = 0.09;   // the game window, the item slots and the description line sit a little higher so that they stay clear of the buttons
const ITEM_OX = -0.58, ITEM_OY = (BATTLE ? -0.628 : -0.55) + BOARD_UP / 1.8;   // battle mode: the description line sits a little lower, the item slots are right above it
const ITEM_SCALE = 0.04;

function drawItemInfoBlock(code) {
  if (code < 0) return;
  renderer.pushMatrix();
  renderer.translatef(ITEM_OX, ITEM_OY, 0);
  renderer.multMatrixf(buildViewRotationMatrix());
  drawBlockVisual(3, 3, 4.5, 3, code, ITEM_SCALE, false);
  renderer.popMatrix();
}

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
  updateP4Cache();
  const gl = renderer.gl;
  renderer.lineWidth(1.4);
  renderer.matrixMode("MODELVIEW");
  renderer.loadIdentity();
  renderer.clearColor(0, 0, 0, 0);
  renderer.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  // Now enable blending for transparent 4D blocks
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  battleViewport();
  renderer.loadIdentity();
  renderer.translatef(state.centerx - 0.6, state.centery + BOARD_UP, -4);
  renderer.multMatrixf(buildViewRotationMatrix());
  drawBoardAndBlocks();
  if (!state.captureMode) {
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
    // Background texture
    renderer.viewport(0, 0, state.activitysizex, state.activitysizey);
    renderer.loadIdentity();
    renderer.translatef(0, 0, -4);
    drawTexture(1, [-10, 20, -9.9, -10, -20, -9.9, 10, -20, -9.9, 10, 20, -9.9], [0.4, 0.4, 0.4, 1], true);
    drawItemInfo3d(_itemCode);
    // XYZ/XYW button label via ctx2d
    const cw = overlayCanvas.width, ch = overlayCanvas.height;
    const [rbx, rby] = overlayToPixel(-0.02, -0.77);
    const rfs = Math.max(8, Math.floor(cw * 0.035));
    ctx2d.save();
    ctx2d.font = `bold ${rfs}px monospace`;
    ctx2d.fillStyle = state.rotMode4D ? '#f55' : '#800';
    ctx2d.textAlign = 'center';
    ctx2d.textAlign = 'left';
  ctx2d.textBaseline = 'middle';
    ctx2d.fillText(state.rotMode4D ? 'XYW' : 'XYZ', rbx, rby);
    ctx2d.restore();
  }
  gl.disable(gl.BLEND);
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
  if (word === "polytesseract") {
    const yt = 1.8;
    drawWord(-1.1, yt, 0.12, "polytesseract", c, 1.4);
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
    drawExactMenuWord("polytesseract");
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
  drawTexture(0, [-1, 2, -1, -1, -2, -1, 1, -2, -1, 1, 2, -1], [0.15, 0.15, 0.15, 1]);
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
    // Background texture (dark)
    if (state.textures.length) {
      drawTexture(0, variants[0], [0.15, 0.15, 0.15, 1]);
    }
    // Block scene overlay (texture 6) — aspect-ratio preserved
    if (state.textures[6]) {
      const gl = renderer.gl;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const bw = 1.6875 * 0.5, bh = bw * 1.3;
      drawTexture(6, [-bw, bh + 0.0, -0.99, -bw, -bh + 0.0, -0.99, bw, -bh + 0.0, -0.99, bw, bh + 0.0, -0.99], [1, 1, 1, 1]);
      gl.disable(gl.BLEND);
    }
    drawStartMenuGlyphs();
    // "4D Polycube" subtitle via 2D overlay (below title)
    const cw = overlayCanvas.width, ch = overlayCanvas.height;
    const fs = Math.max(10, Math.floor(cw * 0.035));
    ctx2d.save();
    ctx2d.font = `bold ${fs}px 'Noto Sans KR','Malgun Gothic',sans-serif`;
    ctx2d.fillStyle = '#fff';
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'top';
    ctx2d.fillText('4D Polycube', cw / 2, ch * 0.17 + fs);
    ctx2d.restore();
    // Other games hint
    const _fs2 = Math.max(9, Math.floor(cw * 0.028));
    ctx2d.font = 'bold ' + _fs2 + 'px monospace';
    ctx2d.fillStyle = '#fff';
    ctx2d.textAlign = 'center';
    ctx2d.fillText('Also: Polynomino (2D) · Polycube (3D)', cw / 2, ch * 0.78);
    ctx2d.fillText('Switch in Game > Theme', cw / 2, ch * 0.78 + _fs2 * 1.3);
    if (BATTLE) { ctx2d.font = 'bold ' + Math.max(8, Math.floor(cw * 0.032)) + 'px monospace'; ctx2d.fillStyle = '#8cf'; ctx2d.fillText('battle mode', cw / 2, ch * 0.255); }
  }
}

function drawGameOverScreen() {
  renderer.matrixMode("MODELVIEW");
  renderer.loadIdentity();
  renderer.clearColor(0, 0, 0, 0);
  renderer.clear(renderer.gl.COLOR_BUFFER_BIT | renderer.gl.DEPTH_BUFFER_BIT);
  renderer.viewport(0, state.activitysizey / 40, state.activitysizex, (state.activitysizey * 41) / 40);
  renderer.translatef(0, 0, -4);
  // Background same size as start screen
  { const bw = 1.6875 * 0.5, bh = bw * 1.3; drawTexture(0, [-bw, bh, -1, -bw, -bh, -1, bw, -bh, -1, bw, bh, -1], [0.5, 0.5, 0.5, 1]); }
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
  else { if (state.captureMode) ctx2d.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); drawScene3d(); }

  window.__polytesseractAbout = state.startscreen === 1 ? state.about : -1;
  requestAnimationFrame(drawFrame);
}


// ---- battle mode: use a stored item on the own board ----
// Location-dependent items need a cell: the top of the tallest column is used (the item was not picked up at a spot).
// Items whose effect depends on a centre (range / row / column / top delete) cannot use the spot where they were eaten, because battle-mode items are used
// later. Their centre is the centre of a block: the block that is falling when the item is used (or, if none is falling, the next one), rounded to
// whole cells and kept on the board. The effect happens when that block has locked.
const BATTLE_POS = { 118: 1, 126: 1, 105: 1, 106: 1, 102: 1 };
const _bq = [];      // codes of position items (row / column / range / top delete) that wait for a single tesseract of their own
function battleMakeMono(blk) {         // the next block becomes a plain single cell: never a special block
  clear4d(blk, 0);
  const r = state.rawblock[0];
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) for (let w = 0; w < 7; w++) if (r[x][y][z][w] !== 0) blk[x][y][z][w] = 12;     // the yellow single cell of the mono-only item
  state.nexthb = 0;
}
function battleApplyStored(code) {
  if (state.goverflg || state.startscreen) return;
  if (BATTLE_POS[code]) {              // the NEXT block to fall is a single cell (shown in the preview); the item acts at its centre when it has locked
    if (!state.nextblock._mono) { battleMakeMono(state.nextblock); state.nextblock._mono = code; } else _bq.push(code);
    return;
  }
  const cells = { tline: 0 }, keep = state.blk[0][0][0][0];
  const res = applyItemCell(code, 0, 0, 0, 0, cells);
  if (res !== 'reset' && state.blk[0][0][0][0] === 256 && keep < 256 && ![5, 18, 19, 119, 200].includes(code)) state.blk[0][0][0][0] = keep;   // the used item is not a cell of the board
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
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) for (let w = 0; w < 7; w++) {
    if (!state.nowblock[x][y][z][w]) continue;
    sum[0] += x + state.blockpos[0]; sum[1] += y + state.blockpos[1]; sum[2] += z + state.blockpos[2]; sum[3] += w + state.blockpos[3]; n++;
  }
  if (!n) return;
  const cl = (v, hi) => Math.min(hi, Math.max(0, Math.round(v)));      // the centre, rounded, kept on the board
  const cx = cl(sum[0] / n, 6), cy = cl(sum[1] / n, 6), cz = cl(sum[2] / n, 25), cw = cl(sum[3] / n, 6);
  window.__btCenter = [cx, cy, cz, cw];   // (for tests)
  const cells = { tline: 0 };
  const res = applyItemCell(code, cx, cy, cz, cw, cells);
  if (res === 'reset') cells.tline = 0;
  settleBoard(cells);
}
// a small row of slots right above the special-block description line (see drawItemInfo3d)
// battle mode (while a game is running, own window): everything above the control buttons is drawn at 2/3 size, the opponent column takes the left third
function battleBtnTop(w, h) { return overlayToPixel(0, ITEM_OY)[1] + state.activitysizey * 0.012; }     // just below the special-block description line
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
  const left = overlayToPixel(-0.45 - 0.235, ITEM_OY)[0];       // the left end of the box = the leftmost line of the leftmost rotation button (the control overlay is drawn at x = -0.45, its left column starts at -0.235)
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
    renderer.multMatrixf(buildViewRotationMatrix());
    drawBlockVisual(3, 3, 4.5, 3, B.slots[i], ITEM_SCALE * 1.0, false);
    renderer.popMatrix();
  }
}
// ---- battle mode: the opponent is rendered HERE from a sanitised state (nothing is copied from the other page) ----
// every cell is only empty (0) / normal block (1) / special block (2): the type of a special block cannot be told
function btBlind() { return state.blindboard > now(); }      // (battleSnapshot has a local called 'now')
function battleSnapshot() {
  const cls = (v) => (v === 0 ? 0 : ((window.PolyND ? window.PolyND._isSpecial(v & 255) : ITEM_DESC[v & 255]) ? 2 : 1));   // the same rule as the AI's view of the opponent
  const blk = new Uint8Array(7 * 7 * 26 * 7), now = new Uint8Array(7 * 7 * 7 * 7); let i = 0, j = 0;
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 26; z++) for (let w = 0; w < 7; w++) blk[i++] = cls(state.blk[x][y][z][w]);
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) for (let w = 0; w < 7; w++) now[j++] = cls(state.nowblock[x][y][z][w]);
  return { blk, now, pos: state.blockpos.slice(), blind: btBlind() };       // (blind: the board is hidden from this player: its window is hidden for the opponent too)
}
function battleBoardRect(w, h) { return battleTr(battleBoardRectN(w, h)); }
function battleBoardRectN(w, h) { return [w * 0.03, h * 0.07 - BOARD_UP * w * 41 / (120 * viewK(w, h)), w * 0.55, h * 0.55]; }   // the block area (well + falling piece) of the default view
function battleMakeOpp(areaEl, slotEl) {
  const cvB = document.createElement('canvas'), cvS = document.createElement('canvas'), cvI = document.createElement('canvas');
  areaEl.appendChild(cvB); slotEl.appendChild(cvS); cvI.width = cvI.height = 64;
  let rB, rS, rI;
  try { rB = new window.FixedPipelineGL(cvB); rS = new window.FixedPipelineGL(cvS); rI = new window.FixedPipelineGL(cvI); } catch (e) { return null; }
  const oppBlk = create4d(7, 7, 26, 7), oppNow = create4d(7, 7, 7, 7);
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
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 26; z++) for (let w = 0; w < 7; w++) oppBlk[x][y][z][w] = snap.blk[i++];
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) for (let w = 0; w < 7; w++) oppNow[x][y][z][w] = snap.now[j++];
      const keep = { renderer, blk: state.blk, nowblock: state.nowblock, blockpos: state.blockpos, hideblock: state.hideblock, blindboard: state.blindboard, depthColor: state.depthColor };
      renderer = rB; _oppGray = true;
      state.blk = oppBlk; state.nowblock = oppNow; state.blockpos = snap.pos.slice(); state.hideblock = 0; state.blindboard = snap.blind ? 1e15 : 0; state.depthColor = false;
      try {
    updateP4Cache();
    const gl = rB.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        rB.lineWidth(1.4);
        rB.matrixMode("MODELVIEW"); rB.loadIdentity();
        rB.clearColor(0, 0, 0, 1); rB.clear(rB.gl.COLOR_BUFFER_BIT | rB.gl.DEPTH_BUFFER_BIT);
        rB.matrixMode("PROJECTION"); const k = viewK(W, H);
        rB.orthof(-1.5 * k, 1.5 * k, (-1.5 * k * H) / W, (1.5 * k * H) / W, 0.96, 20);
        rB.matrixMode("MODELVIEW"); rB.loadIdentity();
        rB.viewport(-rc[0] * s, h + (H / 20 + rc[1]) * s - 41 * H * s / 40, W * s, 41 * H * s / 40);   // the block area of the design view fills this canvas
        rB.translatef(state.centerx - 0.6, state.centery + BOARD_UP, -4);
        rB.multMatrixf(buildViewRotationMatrix());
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
          rS.multMatrixf(buildViewRotationMatrix());
          drawBlockVisual(3, 3, 4.5, 3, codes[n], 0.055, false);
        }
      } finally { renderer = keep.renderer; }
    },
    icon(code, sprite) {
      const keep = renderer; renderer = rI;
      try {
        rI.lineWidth(1.4); rI.clearColor(0.03, 0.03, 0.08, 1); rI.clear(rI.gl.COLOR_BUFFER_BIT | rI.gl.DEPTH_BUFFER_BIT);
        iconView(rI, 64, 64, 0, 0);
        rI.multMatrixf(buildViewRotationMatrix());
        drawBlockVisual(3, 3, 4.5, 3, code, 0.055, false);
        const g = sprite.getContext('2d'); g.clearRect(0, 0, sprite.width, sprite.height); g.drawImage(cvI, 0, 0, sprite.width, sprite.height);   // our own rendering, read straight after drawing
      } finally { renderer = keep; }
    }
  };
}
if (BATTLE) PolyBattle.attach({ itemDesc: (c) => ITEM_DESC[c], applyStored: battleApplyStored,
  isReady: () => !!state.ready, autostart: () => { state.startscreen = 0; },
  isPlaying: () => !!state.ready && !state.startscreen && !state.goverflg,
  stats: () => ({ score: state.goverflg ? state.oscore : state.score, lines: state.lines, level: state.level, over: state.goverflg }),
  pieceInfo: () => { const out = []; for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) for (let z = 0; z < 7; z++) for (let w = 0; w < 7; w++) if (state.nowblock[x][y][z][w]) out.push([x, y, z, w]); return { pos: state.blockpos.slice(), cells: out }; },
  boardRect: battleBoardRect, boardRectN: battleBoardRectN, extent: battleExtent, snapshot: battleSnapshot, makeOppRenderer: battleMakeOpp, oppScale: 0.5,   // the opponent window is half the size of my block area
  background: () => ({ url: EMBEDDED_TEXTURES[1] || './assets/texture1.bmp', dim: '0,0,0,0.6', tiles: 3 }), slotRect: battleSlotRect, btnTop: battleBtnTop, restart: () => { state.goverflg = 0; },
  forceOver: () => { if (state.ready && !state.startscreen && !state.goverflg) { gover(); initBlockState(); } },   // the other side died: this game ends too
  overLayout: () => ({ resY: 0.255, msgY: 0.62, mask: [0.565, 0.705] }) });
// the START button (in battle mode the pairing window comes first)
function pressStart(then) { PolyBattle.begin(() => { state.startscreen = 0; state.about = 0; if (then) then(); }); }
if (window.PolyND) window.PolyND.attach({ pressStart, battleSnap: () => (BATTLE ? battleSnap() : null), battleRestore, dim: 4, state, move, tryHoldSwap, stickblock, removeline, calculatescore, execKey: _execKey, now, modelUrl: './web/ai-model-4d.js', modelVar: 'POLY_AI_MODEL_4D', battleUrl: './web/ai-battle-4d.js', battleVar: 'POLY_AI_BATTLE_4D' });
window.__poly = { gover: () => gover(), state, init: () => initBlockState(), execKey: (c) => _execKey(c), move: (a, d) => move(a, d), rotate: (a, d) => rotate(a, d), tryHoldSwap: () => tryHoldSwap(), now: () => now() };

async function boot() {
  resize();
  await tryLoadTextures();
  state.rawblock = RAWBLOCK_SOURCE;
  initBlockState();
  state.ready = true;
  requestAnimationFrame(drawFrame);
}

window.__ptResize = resize;
window.addEventListener("resize", resize);
boot().catch((error) => {
  if (hud) hud.textContent = `boot failed\n${error.message}`;
  requestAnimationFrame(drawFrame);
});
})();
