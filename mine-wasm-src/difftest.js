// Differential test: JavaScript reference (mine.js) vs the WebAssembly core, same random sequence.
// Usage: node difftest.js <projectDir> [shard] [shards] [mode: all|attempt|step|summary] [scale]
"use strict";
const fs = require("fs"), vm = require("vm"), path = require("path");
const dir = process.argv[2] || path.join(__dirname, "..");
const shard = +(process.argv[3] || 0), shards = +(process.argv[4] || 1), mode = process.argv[5] || "all", scale = +(process.argv[6] || 1);

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(1), calls = 0;
const random = () => { calls++; return rng(); };
const reseed = s => { rng = mulberry32(s); calls = 0; };
const FROZEN = 1000000;

// ---- load the reference (no MineEngine in its context => pure JavaScript paths)
const MathX = Object.create(Math); MathX.random = random;
const ctx = { atob, Math: MathX, Date: { now: () => FROZEN }, console: { log() {}, warn() {}, groupCollapsed() {}, groupEnd() {}, error: console.error }, document: null };
ctx.window = ctx;
vm.createContext(ctx);
let src = fs.readFileSync(path.join(dir, "mine.js"), "utf8");
const hook = "      // ====== 메인: 최적 보드 생성 ======";
if (!src.includes(hook)) throw new Error("hook not found");
src = src.replace(hook, "      if (this.__dbg) return this.__dbg(generateSingleBoard);\n" + hook);
const hook2 = "      return (firstX, firstY) => attempt.call(this, firstX, firstY);";
if (!src.includes(hook2)) throw new Error("hook 2 not found");
src = src.replace(hook2, "      if (this.__inside) this.__inside(() => ({ mines, trace: trace.subarray(0, trLen), moves }));\n" + hook2);
vm.runInContext(src, ctx);
vm.runInContext(fs.readFileSync(path.join(dir, "mine-engine.js"), "utf8"), ctx);
const MineEngine = ctx.MineEngine; delete ctx.MineEngine;

const b64 = /MINE_WASM_B64 = "([^"]+)"/.exec(fs.readFileSync(path.join(dir, "mine-wasm.js"), "utf8"))[1];
const bytes = Buffer.from(b64, "base64");
const core = MineEngine.coreFactory(bytes, random);

function board(w, h, black, mb, white, mw, layer) {
  const m = new ctx.Minefield(null);
  m.columns = w; m.rows = h; m.layer = layer; m.num_mines = black; m.max_mines = mb; m.num_mines_white = white; m.max_mines_white = mw;
  m.use_nopick = true;
  return m;
}
const J = v => JSON.stringify(v);
const stats = { attempts: 0, ok: 0, moved: 0, inPieces: 0, mismatches: 0, rngCalls: 0, reasons: {}, configs: 0,
  steps: 0, boards: 0, stepKinds: {}, stepReasons: {}, jsMs: 0, wasmMs: 0 };
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
function mismatch(what, info) { stats.mismatches++; if (stats.mismatches <= 10) console.error("MISMATCH", what, J(info).slice(0, 600)); }

function firstClicks(w, h, r) {
  return [[0, 0], [w - 1, h - 1], [w - 1, 0], [0, h - 1], [w >> 1, 0], [0, h >> 1], [w >> 1, h >> 1], [(r() * w) | 0, (r() * h) | 0]];
}

const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

// ---- 1. board attempts
function attemptCase(cfg, seed) {
  const [w, h, black, mb, white, mw, layer] = cfg.p, x = cfg.x, y = cfg.y;
  const m = board(w, h, black, mb, white, mw, layer), c = { w, h, black, maxBlack: mb, white, maxWhite: mw, x, y, layer }, info = { p: cfg.p, x, y, seed };
  let inside;
  m.__inside = f => { inside = f; };
  m.__dbg = gen => gen(x, y);
  reseed(seed);
  let t = process.hrtime.bigint();
  const js = m.init_mines_nopick(x, y);
  stats.jsMs += Number(process.hrtime.bigint() - t) / 1e6;
  const jsCalls = calls;
  if (!inside) return;                              // infeasible configuration, no attempt made
  const { mines, trace, moves } = inside();
  reseed(seed);
  t = process.hrtime.bigint();
  const r = core.attempt(c);
  stats.wasmMs += Number(process.hrtime.bigint() - t) / 1e6;
  if (calls !== jsCalls) mismatch("rng calls " + jsCalls + " vs " + calls, info);
  if (r.ok !== !!js) mismatch("verdict", info);
  if (!same(r.mines, mines)) mismatch("mines", info);
  if (r.ok ? !same(r.trace, trace) : r.trace.length !== trace.length) mismatch("trace", info);
  if (r.ok && js && (r.quality !== js.quality || !same(js.mines, mines) || !same(js.trace, trace))) mismatch("result", info);
  reseed(seed);                                     // the same attempt in pieces (main-thread fallback)
  const run = core.begin(c);
  let q, pieces = 1;
  while (!(q = run.step())) pieces++;
  if (pieces > 2) stats.inPieces++;
  if (calls !== jsCalls || q.ok !== r.ok || !same(q.mines, r.mines) || !same(q.trace, r.trace)) mismatch("pieces", info);
  stats.attempts++; stats.rngCalls += calls;
  if (moves) stats.moved++;
  if (r.ok) { stats.ok++; for (let i = 1; i < r.trace.length; i += 2) bump(stats.reasons, r.trace[i] & 255); }
}

function attemptSuite() {
  const list = [];
  // [w, h, black, maxBlack, white, maxWhite], repetitions per first-click position
  const small = [[3, 3, 1, 1, 0, 0], [4, 4, 2, 1, 0, 0], [5, 5, 3, 1, 0, 0], [8, 1, 1, 1, 0, 0], [1, 9, 2, 1, 0, 0],
    [6, 6, 5, 1, 0, 0], [6, 6, 8, 2, 0, 0], [7, 5, 10, 3, 0, 0], [6, 6, 12, 4, 0, 0], [6, 6, 20, 5, 0, 0], [6, 6, 30, 6, 0, 0], [12, 10, 100, 5, 0, 0], [14, 9, 150, 6, 0, 0],
    [6, 6, 4, 1, 2, 1], [7, 7, 8, 2, 4, 2], [8, 6, 10, 3, 6, 3], [6, 6, 6, 6, 6, 6], [6, 6, 5, 1, 3, 0], [6, 6, 3, 0, 2, 1],
    [5, 5, 14, 1, 0, 0], [5, 5, 30, 1, 0, 0], [9, 9, 10, 1, 0, 0], [9, 9, 20, 1, 0, 0], [9, 9, 17, 2, 0, 0], [9, 9, 8, 1, 4, 1]];
  for (const p of small) list.push([p, 3 * scale]);
  for (const p of [[16, 16, 40, 1, 0, 0], [12, 10, 30, 2, 0, 0], [12, 12, 20, 2, 8, 2]]) list.push([p, 3 * scale]);
  for (const p of [[30, 16, 99, 1, 0, 0], [30, 16, 40, 1, 20, 1], [30, 16, 120, 2, 0, 0], [30, 16, 220, 4, 0, 0], [30, 16, 110, 4, 30, 2], [30, 16, 420, 4, 0, 0], [30, 16, 530, 5, 0, 0], [30, 16, 680, 6, 0, 0], [30, 16, 240, 6, 100, 6]])
    list.push([p, scale]);
  list.push([[118, 58, 1412, 1, 0, 0], scale], [[60, 40, 1200, 6, 500, 6], 0], [[60, 40, 412, 1, 88, 1], 0], [[640, 480, 63300, 1, 0, 0], 0]);   // 0: one click
  // 3D, 7th: rows per layer. The seven levels, then small and odd ones
  for (const p of [[7, 49, 10, 1, 0, 0, 7], [15, 100, 99, 1, 0, 0, 10], [15, 144, 180, 1, 0, 0, 12], [15, 100, 500, 3, 0, 0, 10], [15, 100, 1000, 6, 0, 0, 10], [15, 100, 80, 1, 30, 1, 10], [15, 100, 300, 6, 150, 6, 10],
    [4, 16, 8, 1, 0, 0, 4], [5, 25, 20, 1, 0, 0, 5], [5, 25, 30, 1, 0, 0, 5], [3, 40, 12, 1, 0, 0, 10], [8, 24, 40, 2, 20, 2, 4], [12, 24, 60, 1, 0, 0, 12], [6, 36, 60, 6, 30, 3, 6], [10, 100, 300, 1, 0, 0, 10], [9, 27, 12, 2, 6, 1, 1]])
    list.push([p, scale]);
  let n = 0;
  const r = mulberry32(12345);
  for (const [p, reps] of list) {
    const clicks = firstClicks(p[0], p[1], r);
    const todo = [];
    if (reps === 0) todo.push(clicks[n % clicks.length]);
    else for (const c of clicks) for (let k = 0; k < reps; k++) todo.push(c);
    for (const [x, y] of todo) { const id = n++; if (id % shards !== shard) continue; attemptCase({ p, x, y }, 1000 + id * 7919); }
    stats.configs++;
  }
  // random configurations
  for (let i = 0; i < 1500 * scale; i++) {
    const w = 3 + ((r() * 9) | 0), h = 1 + ((r() * 9) | 0), mb = 1 + ((r() * r() * 6) | 0), mw = r() < 0.35 ? 1 + ((r() * r() * 6) | 0) : 0;
    const cells = w * h;
    const black = (r() * cells * 0.35 * Math.sqrt(mb)) | 0, white = mw ? (r() * cells * 0.2 * Math.sqrt(mw)) | 0 : 0;
    const x = (r() * w) | 0, y = (r() * h) | 0;
    if (i % shards !== shard) continue;
    attemptCase({ p: [w, h, black, mb, white, mw], x, y }, 500000 + i);
  }
  for (let i = 0; i < 700 * scale; i++) {
    const w = 1 + ((r() * 7) | 0), h = 1 + ((r() * 7) | 0), d = 2 + ((r() * 6) | 0), mb = 1 + ((r() * r() * 6) | 0), mw = r() < 0.35 ? 1 + ((r() * r() * 6) | 0) : 0;
    const cells = w * h * d, black = (r() * cells * 0.3 * Math.sqrt(mb)) | 0, white = mw ? (r() * cells * 0.15 * Math.sqrt(mw)) | 0 : 0;
    const x = (r() * w) | 0, y = (r() * h * d) | 0;
    if (i % shards !== shard) continue;
    attemptCase({ p: [w, h * d, black, mb, white, mw, h], x, y }, 900000 + i);
  }
}

// ---- 2. solveonestep
function stepSuite() {
  const engine = MineEngine.create(b64, { workers: 1 });
  const r = mulberry32(777);
  const cfgs = [[9, 9, 10, 1, 0, 0], [16, 16, 40, 1, 0, 0], [30, 16, 99, 1, 0, 0], [30, 16, 120, 2, 0, 0], [30, 16, 220, 4, 0, 0],
    [30, 16, 420, 4, 0, 0], [30, 16, 680, 6, 0, 0], [30, 16, 40, 1, 20, 1], [30, 16, 110, 4, 30, 2], [30, 16, 240, 6, 100, 6],
    [5, 5, 4, 1, 0, 0], [6, 6, 8, 2, 4, 2], [3, 3, 2, 3, 2, 3], [7, 1, 2, 1, 0, 0], [12, 12, 20, 2, 10, 1], [8, 8, 12, 1, 6, 0],
    [7, 49, 10, 1, 0, 0, 7], [7, 49, 50, 1, 0, 0, 7], [6, 36, 50, 3, 0, 0, 6], [6, 36, 70, 6, 0, 0, 6], [5, 40, 12, 1, 6, 1, 5], [5, 40, 20, 4, 12, 4, 5], [4, 16, 9, 1, 0, 0, 4], [3, 12, 5, 2, 3, 2, 2]];
  function compare(m, w, h, near, flags, opened, mb, mw, white, info) {
    const input = { columns: w, rows: h, near_mines: near, flags, opened, max_mines: mb, max_mines_white: mw, num_mines_white: white };
    let t = process.hrtime.bigint();
    const js = m.solveonestep(input);
    stats.jsMs += Number(process.hrtime.bigint() - t) / 1e6;
    t = process.hrtime.bigint();
    const wa = engine.solveOneStep(w, h, near, flags, (x, y) => opened[x][y], mb, mw, white, m.layer);
    stats.wasmMs += Number(process.hrtime.bigint() - t) / 1e6;
    stats.steps++;
    bump(stats.stepKinds, js ? js.kind : "none"); if (js) bump(stats.stepReasons, js.reason);
    if (J(js) !== J(wa)) mismatch("solveonestep", { ...info, js, wa });
    return js;
  }
  let id = 0;
  for (let rep = 0; rep < 60 * scale; rep++) for (const p of cfgs) {
    const n = id++; if (n % shards !== shard) continue;
    const [w, h, black, mb, white, mw, layer] = p;
    const m = board(w, h, black, mb, white, mw, layer);
    reseed(9000 + n); m.init_mines(); const rr = mulberry32(31 + n);
    const near = m.near_mines, open = m.new_table(), flags = m.new_table();
    stats.boards++;
    // (a) random openings / random (partly wrong) flags
    const pOpen = rr(), pFlag = rr() * 0.6, pWrong = rr() < 0.3 ? 0.05 : 0;
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      if (!m.mines[x][y] && rr() < pOpen) open[x][y] = true;
      else if (m.mines[x][y] && rr() < pFlag) flags[x][y] = m.mines[x][y];
      if (!open[x][y] && rr() < pWrong) flags[x][y] = ((rr() * (mb + mw + 1)) | 0) - mw;
    }
    compare(m, w, h, near, flags, open, mb, mw, white, { p, n, kind: "random" });
    // (b) play from an opening: flood from zero cells, then follow the steps, opening a truth cell when stuck
    const o2 = m.new_table(), f2 = m.new_table();
    const flood = (sx, sy) => {
      const st = [[sx, sy]];
      while (st.length) { const [x, y] = st.pop(); if (o2[x][y] || m.mines[x][y]) continue; o2[x][y] = true; if (near[x][y] === 0) for (const a of m.near_positions(x, y)) st.push(a); }
    };
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (!m.mines[x][y] && near[x][y] === 0 && rr() < 0.3) flood(x, y);
    for (let s = 0, before = stats.jsMs; s < 250 && stats.jsMs - before < 3000; s++) {      // the reference is slow on boards full of white mines
      const step = compare(m, w, h, near, f2, o2, mb, mw, white, { p, n, s, kind: "play" });
      if (step && step.kind === "open" && !m.mines[step.x][step.y]) flood(step.x, step.y);
      else if (step && step.kind === "markMine") f2[step.x][step.y] = step.val;
      else {
        const closed = [];
        for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (!o2[x][y] && !f2[x][y]) closed.push([x, y]);
        if (!closed.length) break;
        const [x, y] = closed[(rr() * closed.length) | 0];
        if (m.mines[x][y]) f2[x][y] = m.mines[x][y]; else flood(x, y);
      }
    }
  }
}

// ---- 3. the component existence search on its own (the attempts above also reach it)
function summarySuite() {
  const all = fs.readFileSync(path.join(dir, "mine.js"), "utf8");
  const a = all.indexOf("const memo = new Map(), NODES"), b = all.indexOf("const ruleComponent =", a);
  const jsSummary = vm.runInContext("(lo, capB, capW) => { " + all.slice(a, b) + "\nreturn summarizeComponentBounds; }", ctx);
  const ex = core.exports, r = mulberry32(4242 + shard);
  stats.summaries = 0; stats.pinned = 0;
  for (let it = 0; it < 300 * scale; it++) {
    const capW = r() < 0.5 ? 0 : 1 + ((r() * 3) | 0), capB = 1 + ((r() * r() * 6) | 0);
    const n = 1 + ((r() * (capB + capW > 2 ? 12 : 30)) | 0), nc = 1 + ((r() * n * 1.2) | 0);
    const truth = Array.from({ length: n }, () => r() < 0.6 ? 0 : (capW && r() < 0.5 ? -(1 + ((r() * capW) | 0)) : 1 + ((r() * capB) | 0)));
    const cons = [];
    for (let i = 0; i < nc; i++) {
      const s = (r() * n) | 0, vars = [];
      for (let k = s; k < Math.min(n, s + 8); k++) if (vars.length === 0 || r() < 0.6) vars.push(k);
      let target = vars.reduce((t, v) => t + truth[v], 0);
      if (r() < 0.03) target += 1;
      cons.push({ vars, target, isAbs: target === 0 && r() < 0.5 });
    }
    const js = jsSummary(-capW, capB, capW)(n, cons), flat = [];
    for (const c of cons) flat.push(c.vars.length, c.target, c.isAbs ? 1 : 0, ...c.vars);
    for (let again = 0; again < 2; again++) {       // the second time it is answered from the memo
      new Int32Array(ex.memory.buffer, ex.summary_input(), flat.length).set(flat);
      const q = ex.summary(n, nc, capB, capW), o = new Int32Array(ex.memory.buffer, q, 2 * n);
      if (!same([...js.map(p => p[0]), ...js.map(p => p[1])], o)) mismatch("summary", { n, nc, capB, capW, it });
    }
    stats.summaries++; stats.pinned += js.filter(p => p[0] === p[1]).length;
  }
}

if (mode === "all" || mode === "summary") summarySuite();
if (mode === "all" || mode === "attempt") attemptSuite();
const a = { jsMs: stats.jsMs, wasmMs: stats.wasmMs }; stats.jsMs = stats.wasmMs = 0;
if (mode === "all" || mode === "step") stepSuite();
console.log(J({ ...stats, attemptJsMs: a.jsMs, attemptWasmMs: a.wasmMs }));
