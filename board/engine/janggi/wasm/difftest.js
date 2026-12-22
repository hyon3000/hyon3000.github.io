// Differential test of the WASM search against the JavaScript search in ../worker.js (both inside the real worker code).
//   node difftest.js [seed] [cases]
// Each case runs think() with a fixed depth, a fixed node count, or the noisy easy level (seeded Math.random), once per core, and
// compares move, score, depth, node count, principal variation and the whole search state (transposition table, history, killers).
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = path.join(__dirname, '..');
const seed = +(process.argv[2] || 1), CASES = +(process.argv[3] || 500);

let gs = (seed * 2654435761 >>> 0) || 1;                       // generator of the test cases
const rnd = () => { gs ^= gs << 13; gs ^= gs >>> 17; gs ^= gs << 5; return (gs >>> 0) / 4294967296; };
const int = n => rnd() * n | 0;
let es = 1;                                                    // Math.random seen by the engine (easy level)
const erand = () => { es ^= es << 13; es ^= es >>> 17; es ^= es << 5; return (es >>> 0) / 4294967296; };

const math = Object.create(Math); math.random = erand;
const ctx = { atob: s => Buffer.from(s, 'base64').toString('binary'), Math: math, postMessage() {} };
ctx.self = ctx;
vm.createContext(ctx);
let wasmExports = null;
ctx.importScripts = f => vm.runInContext(fs.readFileSync(path.resolve(dir, f), 'utf8'), ctx, { filename: f });
vm.runInContext('var __I = WebAssembly.Instance; WebAssembly.Instance = function (m, i) { var x = new __I(m, i); self.__exports = x.exports; return x; };', ctx);
ctx.importScripts('worker.js');
wasmExports = ctx.__exports;
if (!ctx.WASM) throw new Error('the WASM core did not load');
const J = ctx.Janggi, PASS = J.PASS;
const X = wasmExports, TTN = 1 << 20;
const wasmState = () => [[19, TTN * 4], [20, TTN * 2], [21, TTN * 2], [22, TTN], [23, TTN], [24, 8192 * 4], [25, 72 * 8]].map(([id, len]) => Buffer.from(X.memory.buffer, X.tbl(id), len));
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const jsState = () => [ctx.ttK, ctx.ttM, ctx.ttS, ctx.ttD, ctx.ttF, ctx.hist].map(bytes).concat([bytes(Int32Array.from([].concat(...ctx.killer)))]);

/* ---------- positions ---------- */
function record(P, rows, turn, moves) { return { rows, turn, moves }; }
// random game; capP = preference for captures, passP = chance of a pass, backP = chance to take back the own last move (repetitions)
function game(plies, capP, passP, backP, quiet) {
  const P = new J.Position(); P.setup(int(4), int(4));
  const rows = P.toRows(), moves = [];
  for (let i = 0; i < plies; i++) {
    let L = P.legalMoves(false);
    if (!L.length) { if (!P.inCheck(P.turn)) { P.make(PASS); moves.push(PASS); continue; } break; }
    if (quiet) { const q = L.filter(m => !P.b[m >> 7]); if (q.length) L = q; }
    let m = L[int(L.length)];
    const caps = L.filter(x => P.b[x >> 7]);
    if (caps.length && rnd() < capP) m = caps[int(caps.length)];
    const last = moves[moves.length - 2];
    if (last !== undefined && last !== PASS && rnd() < backP) { const back = (last >> 7) | (last & 127) << 7; if (L.includes(back)) m = back; }
    if (rnd() < passP && !P.inCheck(P.turn)) m = PASS;
    P.make(m); moves.push(m);
    if (!P.legalMoves(false).length && P.inCheck(P.turn) && rnd() < 0.8) { P.unmake(); moves.pop(); break; }
  }
  return record(P, rows, 1, moves);
}
// constructed boards: generals in the palaces (diagonal points favoured), a few pieces, many cannons and soldiers near the palaces
function board() {
  for (;;) {
    const g = Array.from({ length: 10 }, () => Array(9).fill('.'));
    const put = (ch, x, y) => { if (g[y][x] === '.') g[y][x] = ch; };
    const pal = top => [3 + int(3), (top ? 0 : 7) + int(3)];
    put('k', ...pal(true)); put('K', ...pal(false));
    for (const side of [0, 1]) {
      const set = 'AAEEHHRRCCPPPPP', n = int(10);
      const have = set.split('').sort(() => rnd() - 0.5).slice(0, n);
      for (const t of have) {
        const ch = side ? t : t.toLowerCase();
        if (t === 'A') put(ch, ...pal(!side));
        else if (rnd() < 0.45) put(ch, ...pal(rnd() < 0.5));
        else put(ch, int(9), int(10));
      }
    }
    const rows = g.map(r => r.join('')), turn = 1 + int(2);
    const P = new J.Position(); P.loadRows(rows, turn);
    if (P.king[1] === undefined || P.inCheck(3 - turn)) continue;
    const moves = [];
    for (let i = int(8); i > 0; i--) { const L = P.legalMoves(true); if (!L.length) break; const m = L[int(L.length)]; P.make(m); moves.push(m); }
    return { rows, turn, moves };
  }
}
function position(kind) {
  switch (kind) {
    case 0: return game(int(140), 0.5, 0, 0, false);
    case 1: return board();
    case 2: { // end in check
      for (;;) { const r = rnd() < 0.5 ? game(20 + int(120), 0.4, 0, 0, false) : board(); const P = new J.Position(); P.loadRows(r.rows, r.turn);
        let cut = -1; if (P.inCheck(P.turn)) cut = 0; r.moves.forEach((m, i) => { P.make(m); if (P.inCheck(P.turn)) cut = i + 1; });
        if (cut >= 0) { r.moves.length = cut; return r; } }
    }
    case 3: return game(20 + int(100), 0.3, 0.15, 0, false);               // passes
    case 4: return game(20 + int(80), 0.3, 0.02, 0.7, false);              // repetitions
    case 5: return game(188 + int(16), 0, 0.03, 0.2, true);                // at the 200-ply limit
    default: { const r = board(), P = new J.Position(); P.loadRows(r.rows, r.turn); r.moves.forEach(m => P.make(m));   // long quiet endgame
      for (let i = 180 + int(22); i > 0; i--) { let L = P.legalMoves(true); if (!L.length) break; const q = L.filter(m => m === PASS || !P.b[m >> 7]); if (q.length) L = q; const m = L[int(L.length)]; P.make(m); r.moves.push(m); }
      return r; }
  }
}

function pv(req, ttK, ttM) {
  const P = new J.Position(), out = [];
  P.loadRows(req.rows, req.turn); req.moves.forEach(m => P.make(m));
  for (let i = 0; i < 40; i++) {
    const idx = P.h1 & (TTN - 1);
    if (ttK[idx] !== P.h2 || !P.legalMoves(false).includes(ttM[idx])) break;
    out.push(ttM[idx]); P.make(ttM[idx]);
  }
  return out;
}

const stat = { cases: 0, mismatches: 0, fixedDepth: 0, fixedNodes: 0, easy: 0, searched: 0, nodes: 0, inCheck: 0, withPass: 0, clock180: 0, clock200: 0, repeated: 0, noLegal: 0, oneLegal: 0, mateScore: 0, pvMoves: 0, maxDepth: 0 };
for (let c = 0; c < CASES; c++) {
  const req = position(c % 7);
  const mode = c % 10;
  if (mode < 4) { req.ms = 1e9; req.maxDepth = 1 + int(rnd() < 0.05 ? 5 : 4); req.noise = 0; stat.fixedDepth++; }
  else if (mode < 8) { req.ms = 1e9; req.maxDepth = 99; req.noise = 0; req.maxNodes = 1 + int(rnd() < 0.04 ? 400000 : rnd() < 0.3 ? 40000 : 6000); stat.fixedNodes++; }
  else { req.ms = 200; req.maxDepth = 1 + int(3); req.noise = 70; stat.easy++; }

  const P = new J.Position(); P.loadRows(req.rows, req.turn); req.moves.forEach(m => P.make(m));
  if (P.inCheck(P.turn)) stat.inCheck++;
  if (req.moves.includes(PASS)) stat.withPass++;
  if (P.clock >= 180) stat.clock180++;
  if (P.clock >= 200) stat.clock200++;
  if (P.repCount() > 1) stat.repeated++;
  const nl = P.legalMoves(false).length; if (!nl) stat.noLegal++; if (nl === 1) stat.oneLegal++;

  const s0 = (seed * 100003 + c) | 1;
  es = s0; const a = ctx.run(req, ctx.JSCORE), ra = erand();
  es = s0; const b = ctx.run(req, ctx.WASM), rb = erand();
  const show = r => JSON.stringify([r.m, r.eval, r.depth, r.nodes]);
  let bad = show(a) !== show(b) || ra !== rb;
  if (nl > 1) {
    stat.searched++; stat.nodes += a.nodes; stat.maxDepth = Math.max(stat.maxDepth, a.depth);
    if (Math.abs(a.eval) > 29000) stat.mateScore++;
    const A = jsState(), B = wasmState();
    const diff = A.map((x, i) => Buffer.compare(x, B[i]) !== 0);
    const i32 = x => new Int32Array(x.buffer, x.byteOffset, x.length >> 2), i16 = x => new Int16Array(x.buffer, x.byteOffset, x.length >> 1);
    const p1 = pv(req, ctx.ttK, ctx.ttM), p2 = pv(req, i32(B[0]), i16(B[1]));
    stat.pvMoves += p1.length;
    if (diff.some(Boolean) || String(p1) !== String(p2)) bad = true;
    if (bad) console.log('state differs', diff, p1, p2);
  }
  stat.cases++;
  if (bad) { stat.mismatches++; console.log('MISMATCH case', c, show(a), show(b), JSON.stringify(req)); if (stat.mismatches > 5) break; }
}
console.log('seed', seed, JSON.stringify(stat));
process.exit(stat.mismatches ? 1 : 0);
