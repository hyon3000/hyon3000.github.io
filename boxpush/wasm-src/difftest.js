// Differential test, JS search against WASM search: node difftest.js [first seed] [cases]
// Both sides get the same board, state and expansion budget (no clock), and must return the same string after the same number of expansions.
'use strict';
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..'), src = fs.readFileSync(path.join(dir, 'core.js'), 'utf8'), wsrc = fs.readFileSync(path.join(dir, 'solver-wasm.js'), 'utf8');
function load(withWasm) { const self = {}; if (withWasm) new Function('self', wsrc)(self); new Function('self', 'atob', src)(self, atob); return self.BoxPush; }
const J = load(false), W = load(true);
let used = 0; const realSolve = WebAssembly.Instance; // (count that the WASM side really ran)
WebAssembly.Instance = function (m, e) { const i = new realSolve(m, e); const x = i.exports, s = x.solve; return { exports: Object.assign({}, x, { solve: (...a) => { used++; return s(...a); } }) }; };
const W2 = load(true); WebAssembly.Instance = realSolve;
const first = +(process.argv[2] || 1), count = +(process.argv[3] || 2000);
const tally = { cases: 0, solved: 0, exhausted: 0, budget: 0, mismatch: 0, kinds: {} };
for (let s = first; s < first + count; s++) {
  let a = s * 2654435761 >>> 0;
  const R = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n) => (R() * n) | 0;
  let L, boxes, player, kind = ['gen2d', 'gen3d', 'mid2d', 'mid3d', 'raw2d', 'raw3d'][s % 6];
  const three = kind.endsWith('3d');
  if (!kind.startsWith('raw')) {
    const lv = 1 + int(three ? 22 : 20), p = three ? J.params3(lv) : J.params(lv);
    L = J.gen(int(1e9), p.w, p.h, p.boxes, p.density, three ? p.d : 1); boxes = L.boxes.slice(); player = L.player;
    if (kind.startsWith('mid')) {                 // random play, sometimes most of the way through the known solution
      const P = J.newPlay(L);
      if (R() < 0.5) { const n = R() < 0.2 ? L.solution.length : L.solution.length - 1 - int(Math.min(20, L.solution.length)); for (let i = 0; i < n; i++) J.move(P, J.DL.indexOf(L.solution[i])); }
      else for (let i = 0, n = int(200); i < n; i++) J.move(P, int(J.ND(L)));
      boxes = P.boxes; player = P.player;
    }
  } else {                                        // arbitrary boards: tiny ones, open borders, unsolvable, boxes on walls, goals != boxes
    const w = 1 + int(8), h = 1 + int(8), d = three ? 2 + int(4) : 1, n = w * h * d;
    L = { w, h, d, wall: [], goals: [], boxes: [], player: 0 };
    const dens = R() * 0.35, border = !three && R() < 0.4;
    for (let c = 0; c < n; c++) { const x = c % w, y = ((c / w) | 0) % h; L.wall.push(R() < dens || (border && (!x || !y || x === w - 1 || y === h - 1)) ? 1 : 0); }
    const free = [...Array(n).keys()]; const nb = int(Math.min(6, n)), pick = () => free.splice(int(free.length), 1)[0];
    boxes = []; for (let i = 0; i < nb; i++) boxes.push(pick());
    const ng = R() < 0.8 ? nb : int(Math.min(7, n));
    const gs = [...Array(n).keys()]; for (let i = 0; i < ng; i++) L.goals.push(gs.splice(int(gs.length), 1)[0]);
    if (R() < 0.15 && boxes.length) boxes = L.goals.slice(0, boxes.length).concat(boxes.slice(L.goals.length));
    player = free.length ? free[int(free.length)] : int(n);
  }
  const budget = [1, 2, 3, 10, 40, 100, 300, 1000, 3000, 8000, 20000][int(11)];
  const x = J.solve(L, boxes, player, Infinity, budget), xe = J.solve.expanded;
  J.solve.expanded = W2.solve.expanded = undefined;
  const before = used; const j = J.solve(L, boxes, player, Infinity, budget), je = J.solve.expanded;
  const w = W2.solve(L, boxes, player, Infinity, budget), we = W2.solve.expanded;
  tally.cases++; tally.kinds[kind] = (tally.kinds[kind] || 0) + 1;
  if (j !== w || (je !== undefined && je !== we) || x !== j) { tally.mismatch++; console.log('MISMATCH seed', s, kind, { j, je, w, we, budget }); }
  if (j !== null) tally.solved++; else if (je >= budget) tally.budget++; else tally.exhausted++;
}
tally.wasmCalls = used;
console.log(JSON.stringify(tally));
