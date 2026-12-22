// Differential test: the WASM value network against the JavaScript reference in ../ai.js, bit for bit.
//   node difftest.js [game dir] [boards per size, default 3] [shard] [shards]
'use strict';
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..');
const per = +(process.argv[3] || 3), shard = +(process.argv[4] || 0), shards = +(process.argv[5] || 1);
function load(wasm) {   // (not node:vm: its globals make the reference many times slower)
  const win = {};
  for (const f of ['ai-model.js', 'ai-wasm.js', 'ai.js']) if (wasm || f !== 'ai-wasm.js') new Function('window', fs.readFileSync(path.join(dir, f), 'utf8'))(win);
  return win.AI2048;
}
const fast = load(true), ref = load(false);
let seed = 12345 + shard;
const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function board(R, C, kind) {
  const g = [], top = 1 + Math.floor(rnd() * 18), fill = rnd();
  for (let r = 0; r < R; r++) {
    g.push([]);
    for (let c = 0; c < C; c++) {
      let e = 0;
      if (kind === 0) e = rnd() < fill ? 1 + Math.floor(rnd() * rnd() * top) : 0;   // random
      else if (kind === 1) e = 1 + ((r + c) & 1) + (rnd() < 0.02 ? 1 : 0);          // full / nearly stuck
      else if (kind === 2) e = rnd() < 3 / (R * C) ? 1 + Math.floor(rnd() * 3) : 0;   // nearly empty
      else e = rnd() < 0.9 ? 1 + Math.min(19, Math.floor((r * C + c) * 20 / (R * C))) : 0;  // ordered, big tiles
      g[r].push(e ? Math.pow(2, e) : 0);
    }
  }
  if (kind === 4) for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) g[r][c] = rnd() < 0.5 ? 0 : 2;
  return g;
}
let boards = 0, values = 0, moves = 0, nulls = 0, bad = 0, idx = 0;
for (let R = 2; R <= 24; R++) for (let C = 2; C <= 24; C++) {
  if (idx++ % shards !== shard) continue;
  for (let k = 0; k < per; k++) {
    const g = board(R, C, (k + R + C) % 5);
    const e = new Int8Array(R * C);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) e[r * C + c] = g[r][c] ? Math.log2(g[r][c]) : 0;
    const a = ref.value(e, R, C), b = fast.fastValue(e, R, C);
    values++; if (!Object.is(a, b)) { bad++; console.log('value', R, C, k, a, b); }
    const m = ref.choose(g), n = fast.choose(g);
    boards++; if (m === null) nulls++; else moves++;
    if (m !== n) { bad++; console.log('move', R, C, k, m, n); }
  }
}
console.log(JSON.stringify({ shard, boards, values, moves, noMove: nulls, mismatches: bad }));
process.exit(bad ? 1 : 0);
