// Differential test of the shot search: the WASM path (bestShot) against the JavaScript reference (bestShotJS), with the same seeded Math.random.
//   node difftest.js <bubble folder> [states per game] [seed]
// Each state compares the whole returned shot and the number of random numbers used, and for EVERY candidate angle the cell, the number of wall
// bounces and the score of the WASM core against trace / evalShot / evalCell.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || '..', N = +process.argv[3] || 1000, SEED = +process.argv[4] || 1;

function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gen = rng(SEED), ri = (n) => Math.floor(gen() * n);

async function load(is3d) {
  let random = rng(SEED * 7 + 1), calls = 0;
  const noop = () => {}, el = { getContext: () => ({}), addEventListener: noop, clientWidth: 600, clientHeight: 900, width: 0, height: 0, style: {} };
  const win = { addEventListener: noop, devicePixelRatio: 1, innerWidth: 600, innerHeight: 900 }; win.parent = win;
  const ctx = vm.createContext({ window: win, document: { getElementById: () => el }, navigator: { language: 'en' }, localStorage: { getItem: () => null, setItem: noop },
    performance: { now: () => 0 }, requestAnimationFrame: noop, atob, WebAssembly, Uint8Array, Int8Array, Int32Array, Float64Array, console, Image: function () {} });
  const run = (f, edit) => { let s = fs.readFileSync(path.join(dir, f), 'utf8'); if (edit) s = edit(s); vm.runInContext('(function (Math) {' + s + '\n})(Math);', ctx, { filename: f }); };   // the wrapper avoids slow global look-ups
  const math = vm.runInContext('Math', ctx);              // the context's own Math: a Math passed in from outside is very slow
  math.random = () => { calls++; return random(); };
  run('bubble-wasm.js'); vm.runInContext('var BUBBLE_WASM = window.BUBBLE_WASM;', ctx); run('common.js'); vm.runInContext('var BO = window.BO;', ctx);
  const ev = is3d ? 'evalCell' : 'evalShot';
  run(is3d ? 'bubble3d.js' : 'bubble2d.js', (s) => s.replace('window.__bb = {', 'window.__bb = { _eval: ' + ev + ', '));
  for (let i = 0; i < 500 && !win.BO.wasm(); i++) await new Promise((r) => setTimeout(r, 10));
  if (!win.BO.wasm()) throw new Error('WASM did not load');
  return { B: win.__bb, W: () => win.BO.wasm(), seed: (s) => { random = rng(s); calls = 0; }, calls: () => calls, half: () => { math.random = () => 0.5; }, seeded: () => { math.random = () => { calls++; return random(); }; } };
}

// ---- states: played games (random and best shots), random boards of every density (floating bubbles included), edge cases
function setState(G, is3d, t) {
  const B = G.B, S = B.S, kind = t % 4;
  G.seed(SEED * 1000 + t);
  if (kind === 0) {                                   // a game in progress
    if (S.mode !== 'play' || gen() < 0.06) { B.newGame(); if (gen() < 0.5) B.buildLevel(1 + ri(40)); }
    for (let n = 1 + ri(3); n > 0 && S.mode === 'play'; n--) {
      const col = gen() < 0.5 ? S.cur : S.next;
      if (gen() < 0.6) { const b = B.bestShotJS(); if (!b) break; if (is3d) B.shootSync(b.az * 180 / Math.PI, b.el * 180 / Math.PI, b.swap ? S.next : S.cur); else B.shootSync(b.a * 180 / Math.PI, b.swap ? S.next : S.cur); }
      else if (is3d) B.shootSync(ri(360), 20 + ri(69), col); else B.shootSync(8 + gen() * 164, col);
      S.fx = [];
    }
    if (S.mode !== 'play') B.newGame();
    return;
  }
  const nc = 1 + ri(8), dens = gen(), rows = ri(is3d ? 15 : 19);
  S.mode = 'play'; S.shot = null; S.fx = []; S.nc = nc; S.since = ri(3); S.cur = ri(nc); S.next = gen() < 0.2 ? S.cur : ri(nc);
  if (is3d) {
    S.grid = []; for (let k = 0; k < 14; k++) { const l = []; for (let q = 0; q < 36; q++) l.push(k < rows && gen() < dens ? ri(nc) : -1); S.grid.push(l); }
  } else {
    S.par = ri(2); S.grid = [];
    for (let r = 0; r < 18; r++) { const l = new Array(10).fill(-1); for (let c = 0; c < B.cols(r); c++) if (r < rows && gen() < dens) l[c] = ri(nc); S.grid.push(l); }
  }
  const g = S.grid, L = g.length, W = g[0].length, C = (r) => (is3d ? W : B.cols(r));
  if (kind === 2) {                                   // nearly finished: at most four bubbles
    for (const l of g) l.fill(-1);
    for (let n = ri(5); n > 0; n--) { const r = gen() < 0.7 ? 0 : ri(3); g[r][ri(C(r))] = ri(nc); }
  } else if (kind === 3 && t % 8 === 3) {             // edges: empty, full, one colour, too deep
    const e = (t >> 3) % 4;
    for (let r = 0; r < L; r++) for (let c = 0; c < C(r); c++) g[r][c] = e === 0 ? -1 : e === 1 ? ri(nc) : e === 2 ? (r < rows ? 0 : -1) : (c === 0 ? ri(nc) : -1);
    if (e === 2) S.cur = 0;
  }
}

const same = (a, b) => (typeof a !== 'object' || a === null || b === null) ? Object.is(a, b)
  : Object.keys(a).join() === Object.keys(b).join() && Object.keys(a).every((k) => same(a[k], b[k]));

async function test(is3d) {
  const G = await load(is3d), B = G.B, S = B.S, name = is3d ? '3d' : '2d';
  let mism = 0, angleChecks = 0, mismAngles = 0, none = 0, swaps = 0, clears = 0;
  B.newGame();
  for (let t = 0; t < N; t++) {
    setState(G, is3d, t);
    const before = JSON.stringify([S.grid, S.cur, S.next, S.since, S.par]);
    G.seed(t + 5); const a = B.bestShotJS(), na = G.calls();
    G.seed(t + 5); const b = B.bestShot(), nb = G.calls();
    if (!G.W()) throw new Error('WASM path failed and fell back');
    if (!same(a, b) || na !== nb || before !== JSON.stringify([S.grid, S.cur, S.next, S.since, S.par])) { if (mism++ < 5) console.log(name, 'MISMATCH state', t, JSON.stringify(a), JSON.stringify(b), na, nb); }
    if (!a) none++; else { if (a.swap) swaps++; if (a.score >= 900) clears++; }
    // every candidate angle
    const W = G.W(), mem = W.memory.buffer, hit = new Int32Array(mem, W.hit()), bounce = new Int32Array(mem, W.bounce()), score = new Int32Array(mem, W.score()), empty = new Int32Array(mem, W.cleared());
    const angles = [];
    if (is3d) { for (let x = 0; x < 360; x += 3) for (let e = 20; e <= 88; e += 5.7) angles.push([x * Math.PI / 180, e * Math.PI / 180]); }
    else { for (let d = 8; d <= 172.01; d += 0.5) angles.push([d * Math.PI / 180]); }
    const col = S.next === S.cur ? S.cur : S.next, cache = new Map();      // the colour of the last eval call
    G.half();                                                             // jitter = 0
    for (let i = 0; i < angles.length; i++) {
      const tr = is3d ? B.trace(S.grid, angles[i][0], angles[i][1]) : B.trace(S.grid, angles[i][0]);
      const q = !tr.cell ? -1 : is3d ? tr.cell[0] * 36 + tr.cell[1] * 6 + tr.cell[2] : tr.cell[0] * 10 + tr.cell[1];
      let ok = q === hit[i] && (q < 0 || tr.bounces === bounce[i]);
      if (ok && q >= 0) {
        if (is3d) { if (!cache.has(q)) cache.set(q, B._eval(tr.cell, col)); ok = cache.get(q) === score[i]; }
        else ok = Object.is(B._eval(angles[i][0], col).score, score[i] - bounce[i] * 0.2) && (empty[i] === 0 || empty[i] === 1);
      }
      angleChecks++; if (!ok && mismAngles++ < 5) console.log(name, 'ANGLE MISMATCH state', t, i, q, hit[i]);
    }
    G.seeded();
  }
  console.log(name, 'states', N, 'mismatches', mism, '| angle checks', angleChecks, 'mismatches', mismAngles, '| no shot', none, 'swap', swaps, 'board-clearing', clears);
  return mism + mismAngles;
}

(async () => {
  const which = process.env.ONLY;
  let bad = 0; if (which !== '3d') bad += await test(false); if (which !== '2d') bad += await test(true);
  process.exit(bad ? 1 : 0);
})();
