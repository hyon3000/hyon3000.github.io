// generate() (WebAssembly) against generateJS() from the same seed: node difftest.js [cases per group scale]
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..'), g = { atob, WebAssembly, console };
vm.createContext(g);
for (const f of ['nonogram-wasm.js', 'core.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), g);
const NG = g.NG, K = +process.argv[2] || 1;
let used = 0;
const Inst = WebAssembly.Instance;
g.WebAssembly = { Module: WebAssembly.Module, Instance: function (m, imp) { const i = new Inst(m, imp), e = Object.assign({}, i.exports), f = e.generate; e.generate = (...a) => { used++; return f(...a); }; return { exports: e }; } };
let total = 0, bad = 0, nulls = 0, flips = 0, maxFlips = 0, multi = 0;
function one(dim, dims, seed, extra) {
  const run = (fn) => { const r = NG.mulberry(seed); let n = 0; const o = Object.assign({ rng: () => { n++; return r(); } }, extra); const res = fn(dim, dims, o);
    return JSON.stringify(res && [Array.from(res.sol), res.clues, res.tries, res.flips]) + '#' + n + (res ? (flips += res.flips / 2, maxFlips = Math.max(maxFlips, res.flips), multi += res.tries > 1 ? 0.5 : 0, '') : (nulls += 0.5, '')); };
  const a = run(NG.generateJS), b = run(NG.generate); total++;
  if (a !== b) { bad++; if (bad < 10) console.log('MISMATCH', dim, dims, seed, extra); }
}
let seed = 1;
const R = NG.mulberry(12345), ri = (a, b) => a + Math.floor(R() * (b - a + 1));
for (const n of [5, 10, 15]) for (let k = 0; k < 500 * K; k++) one(2, [n, n], seed++);
for (let k = 0; k < 300 * K; k++) one(2, [30, 30], seed++);
for (let k = 0; k < 1500 * K; k++) one(2, [ri(2, 30), ri(2, 30)], seed++);
for (const d of [[2, 2], [2, 30], [30, 2], [3, 3]]) for (let k = 0; k < 100 * K; k++) one(2, d, seed++);
for (const n of [2, 3, 4, 5, 8]) for (let k = 0; k < 200 * K; k++) one(3, [n, n, n], seed++);
for (let k = 0; k < 600 * K; k++) one(3, [ri(2, 8), ri(2, 8), ri(2, 8)], seed++);
// unusual densities: more repair steps, restarts, puzzles that are never accepted (null)
for (let k = 0; k < 600 * K; k++) { const lo = R() * 0.9, hi = lo + R() * (1 - lo); one(2, [ri(2, 12), ri(2, 12)], seed++, { density: [lo, hi], maxTries: ri(1, 5) }); }
for (const d of [[2, 62], [62, 3], [45, 45]]) for (let k = 0; k < 5 * K; k++) one(2, d, seed++);
console.log({ total, mismatches: bad, wasmCalls: used, nulls, meanFlips: flips / total, maxFlips, restarted: multi });
process.exit(bad || used !== total ? 1 : 0);
