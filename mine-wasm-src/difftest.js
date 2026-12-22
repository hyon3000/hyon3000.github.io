// Differential test: JavaScript reference (mine.js) vs the WebAssembly core, same random sequence, frozen clock
// (so that no deadline can expire). Usage: node difftest.js <projectDir> [shard] [shards] [mode] [scale]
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
const hook3 = "      return (firstX, firstY) => generateSingleBoard.call(this, firstX, firstY);";
if (!src.includes(hook3)) throw new Error("hook 3 not found");
src = src.replace(hook3, "      if (this.__onTrace) this.__onTrace(Trace);\n" + hook3);
const call = "const bounds = summarizeComponentBounds.call(";
if (!src.includes(call)) throw new Error("hook 2 not found");
src = src.replace(call, "window.__dfsCalls = (window.__dfsCalls || 0) + 1; " + call);
vm.runInContext(src, ctx);
vm.runInContext(fs.readFileSync(path.join(dir, "mine-engine.js"), "utf8"), ctx);
const MineEngine = ctx.MineEngine; delete ctx.MineEngine;

const b64 = /MINE_WASM_B64 = "([^"]+)"/.exec(fs.readFileSync(path.join(dir, "mine-wasm.js"), "utf8"))[1];
const bytes = Buffer.from(b64, "base64");
const core = MineEngine.coreFactory(bytes, random, () => FROZEN);

function board(w, h, black, mb, white, mw) {
  const m = new ctx.Minefield(null);
  m.columns = w; m.rows = h; m.num_mines = black; m.max_mines = mb; m.num_mines_white = white; m.max_mines_white = mw;
  m.use_nopick = true;
  return m;
}
const J = v => JSON.stringify(v);
const stats = { attempts: 0, ok: 0, annealed: 0, mismatches: 0, rngCalls: 0, traceKinds: {}, reasons: {}, configs: 0,
  steps: 0, boards: 0, stepKinds: {}, stepReasons: {}, jsMs: 0, wasmMs: 0 };
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
function mismatch(what, info) { stats.mismatches++; if (stats.mismatches <= 10) console.error("MISMATCH", what, J(info).slice(0, 600)); }

function firstClicks(w, h, r) {
  return [[0, 0], [w - 1, h - 1], [w - 1, 0], [0, h - 1], [w >> 1, 0], [0, h >> 1], [w >> 1, h >> 1], [(r() * w) | 0, (r() * h) | 0]];
}

// ---- 1. board attempts
function attemptCase(cfg, seed, shortcutModes) {
  const [w, h, black, mb, white, mw] = cfg.p, x = cfg.x, y = cfg.y;
  const m = board(w, h, black, mb, white, mw);
  let js, trace;
  m.__onTrace = T => { trace = T; };
  m.__dbg = gen => gen(x, y);
  reseed(seed);
  let t = process.hrtime.bigint();
  js = m.init_mines_nopick(x, y);
  stats.jsMs += Number(process.hrtime.bigint() - t) / 1e6;
  const jsCalls = calls;
  if (trace === undefined) return false;                          // infeasible configuration, no attempt made
  for (const sc of shortcutModes) {
    core.exports.set_shortcuts(sc);
    reseed(seed);
    t = process.hrtime.bigint();
    const r = core.attempt({ w, h, black, maxBlack: mb, white, maxWhite: mw, x, y });
    if (sc === 3) stats.wasmMs += Number(process.hrtime.bigint() - t) / 1e6;
    const info = { p: cfg.p, x, y, seed, sc };
    if (sc === 3) { stats.dfsNodes = (stats.dfsNodes || 0) + core.exports.dfs_nodes(); if (core.exports.dfs_nodes()) stats.existCases = (stats.existCases || 0) + 1; core.exports.reset_dfs_nodes(); }
    if (calls !== jsCalls) mismatch("rng calls " + jsCalls + " vs " + calls, info);
    if (sc === 3) {                                   // the same attempt run in pieces (main-thread fallback)
      reseed(seed);
      const run = core.begin({ w, h, black, maxBlack: mb, white, maxWhite: mw, x, y });
      let q, pieces = 1;
      while (!(q = run.step())) pieces++;
      if (pieces > 1) stats.resumed = (stats.resumed || 0) + 1;
      if (calls !== jsCalls || J([q.ok, q.maxCells, q.mineCells, q.annealed, q.pending, q.entries, [...q.mines], [...q.trace]]) !==
          J([r.ok, r.maxCells, r.mineCells, r.annealed, r.pending, r.entries, [...r.mines], [...r.trace]])) mismatch("pieces", info);
      core.exports.reset_dfs_nodes();
    }
    if (r.ok !== !!js) mismatch("verdict", info);
    const mines = [];
    for (let i = 0; i < w; i++) { mines.push([]); for (let j = 0; j < h; j++) mines[i].push(r.mines[j * w + i]); }
    if (J(mines) !== J(m.mines)) mismatch("mines", info);
    if (r.pending !== m.mineMovePendingRollback) mismatch("pending " + m.mineMovePendingRollback + " vs " + r.pending, info);
    if (r.annealed !== !!m.opened) mismatch("annealed", info);
    const dec = MineEngine.decodeTrace(r.trace, w);
    if (js) {
      if (J(dec) !== J(js.trace) || r.traceLength !== js.trace.length) mismatch("trace", { ...info, n: [dec.length, js.trace.length] });
      const q = r.mineCells > 0 ? r.maxCells / r.mineCells : 0;
      if (q !== js.quality) mismatch("quality", info);
      if (J(m.near_mines) !== J(js.near_mines)) mismatch("near", info);
    } else if (trace.length > 0 || r.traceLength > 0) {
      // failed attempts: compare the final length and the entries the core stores (it only counts the
      // repeated entries of a fixed-point loop)
      if (r.traceLength !== Math.min(trace.length, 2000000000)) mismatch("trace length " + trace.length + " vs " + r.traceLength, info);
      for (let i = 0; i < dec.length; i++) if (J(dec[i]) !== J(trace[i])) { mismatch("trace entry " + i, info); break; }
    }
    if (sc === 3) {
      stats.attempts++; stats.rngCalls += calls;
      if (r.ok) stats.ok++; if (r.annealed) stats.annealed++;
      for (const e of dec) { bump(stats.traceKinds, e.kind); if (e.reason) bump(stats.reasons, e.reason.replace(/-?\d+\}?\)?$/, "#")); }
    }
  }
  return true;
}

function attemptSuite() {
  const list = [];
  // [w, h, black, maxBlack, white, maxWhite], repetitions per first-click position, shortcut modes
  const small = [[3, 3, 1, 1, 0, 0], [4, 4, 2, 1, 0, 0], [5, 5, 3, 1, 0, 0], [8, 1, 1, 1, 0, 0], [1, 9, 2, 1, 0, 0],
    [6, 6, 5, 1, 0, 0], [6, 6, 8, 2, 0, 0], [7, 5, 10, 3, 0, 0], [6, 6, 12, 4, 0, 0], [6, 6, 20, 5, 0, 0], [6, 6, 30, 6, 0, 0],
    [6, 6, 4, 1, 2, 1], [7, 7, 8, 2, 4, 2], [8, 6, 10, 3, 6, 3], [6, 6, 6, 6, 6, 6], [6, 6, 5, 1, 3, 0], [6, 6, 3, 0, 2, 1],
    [5, 5, 14, 1, 0, 0], [5, 5, 30, 1, 0, 0], [9, 9, 10, 1, 0, 0], [9, 9, 20, 1, 0, 0], [9, 9, 17, 2, 0, 0], [9, 9, 8, 1, 4, 1]];
  for (const p of small) list.push([p, 3 * scale, [3, 0]]);
  for (const p of [[16, 16, 40, 1, 0, 0], [12, 10, 30, 2, 0, 0], [12, 12, 20, 2, 8, 2]]) list.push([p, scale, [3]]);
  for (const p of [[30, 16, 99, 1, 0, 0], [30, 16, 40, 1, 20, 1], [30, 16, 120, 2, 0, 0], [30, 16, 220, 4, 0, 0], [30, 16, 110, 4, 30, 2], [30, 16, 680, 6, 0, 0]])
    list.push([p, 0, [3]]);                                       // large presets: one click each
  let n = 0;
  const r = mulberry32(12345);
  for (const [p, reps, modes] of list) {
    const clicks = firstClicks(p[0], p[1], r);
    const todo = [];
    if (reps === 0) todo.push(clicks[n % clicks.length]);
    else for (const c of clicks) for (let k = 0; k < reps; k++) todo.push(c);
    for (const [x, y] of todo) { const id = n++; if (id % shards !== shard) continue; attemptCase({ p, x, y }, 1000 + id * 7919, modes); }
    stats.configs++;
  }
  // random configurations
  for (let i = 0; i < 1500 * scale; i++) {
    const w = 3 + ((r() * 9) | 0), h = 1 + ((r() * 9) | 0), mb = 1 + ((r() * r() * 6) | 0), mw = r() < 0.35 ? 1 + ((r() * r() * 6) | 0) : 0;
    const cells = w * h;
    const black = (r() * cells * 0.35 * Math.sqrt(mb)) | 0, white = mw ? (r() * cells * 0.2 * Math.sqrt(mw)) | 0 : 0;
    const x = (r() * w) | 0, y = (r() * h) | 0;
    if (i % shards !== shard) continue;
    attemptCase({ p: [w, h, black, mb, white, mw], x, y }, 500000 + i, [3, 0]);
  }
}

// ---- 2. solveonestep
function stepSuite() {
  const engine = MineEngine.create(b64, { workers: 1 });
  const r = mulberry32(777);
  const cfgs = [[9, 9, 10, 1, 0, 0], [16, 16, 40, 1, 0, 0], [30, 16, 99, 1, 0, 0], [30, 16, 120, 2, 0, 0], [30, 16, 220, 4, 0, 0],
    [30, 16, 420, 4, 0, 0], [30, 16, 680, 6, 0, 0], [30, 16, 40, 1, 20, 1], [30, 16, 110, 4, 30, 2], [30, 16, 240, 6, 100, 6],
    [5, 5, 4, 1, 0, 0], [6, 6, 8, 2, 4, 2], [3, 3, 2, 3, 2, 3], [7, 1, 2, 1, 0, 0], [12, 12, 20, 2, 10, 1], [8, 8, 12, 1, 6, 0]];
  function compare(m, w, h, near, flags, opened, mb, mw, white, info) {
    const input = { columns: w, rows: h, near_mines: near, flags, opened, max_mines: mb, max_mines_white: mw, num_mines_white: white };
    let t = process.hrtime.bigint();
    const js = m.solveonestep(input);
    stats.jsMs += Number(process.hrtime.bigint() - t) / 1e6;
    t = process.hrtime.bigint();
    const wa = engine.solveOneStep(w, h, near, flags, (x, y) => opened[x][y], mb, mw, white);
    stats.wasmMs += Number(process.hrtime.bigint() - t) / 1e6;
    stats.steps++;
    bump(stats.stepKinds, js ? js.kind : "none"); if (js) bump(stats.stepReasons, js.reason);
    if (J(js) !== J(wa)) mismatch("solveonestep", { ...info, js, wa });
    return js;
  }
  let id = 0;
  for (let rep = 0; rep < 60 * scale; rep++) for (const p of cfgs) {
    const n = id++; if (n % shards !== shard) continue;
    const [w, h, black, mb, white, mw] = p;
    const m = board(w, h, black, mb, white, mw);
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
    for (let s = 0; s < 250; s++) {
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
  const a = all.indexOf("function summarizeComponentBounds"), b = all.indexOf("// 메인 루프", a);
  const jsSummary = vm.runInContext("(" + all.slice(a, b).trim().replace(/\/\/[^\n]*$/, "") + ")", ctx);
  const ex = core.exports, r = mulberry32(4242 + shard);
  stats.summaries = 0; stats.summariesCapped = 0; stats.summariesSolved = 0;
  for (let it = 0; it < 150 * scale; it++) {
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
    const js = jsSummary(Array.from({ length: n }, (_, i) => [i, 0]), cons, capB, capW);
    for (const sc of [3, 3, 1]) {                 // twice with 3: the second is answered from the memo
      ex.set_shortcuts(sc); ex.reset_dfs_nodes();
      const p = ex.summary_input(), flat = [];
      for (const c of cons) flat.push(c.vars.length, c.target, c.isAbs ? 1 : 0, ...c.vars);
      new Int32Array(ex.memory.buffer, p, flat.length).set(flat);
      const q = ex.summary(n, nc, capB, capW), o = new Int32Array(ex.memory.buffer, q, 2 * n);
      if (J([...o.slice(0, n)]) !== J([...js.minVals]) || J([...o.slice(n)]) !== J([...js.maxVals])) mismatch("summary", { n, nc, capB, capW, it, sc });
      if (sc === 3) { stats.summaries++; if (ex.dfs_nodes() > 60000) stats.summariesCapped++; else stats.summariesSolved++; }
    }
  }
  ex.set_shortcuts(3);
}

if (mode === "all" || mode === "summary") summarySuite();
if (mode === "all" || mode === "attempt") attemptSuite();
const a = { jsMs: stats.jsMs, wasmMs: stats.wasmMs }; stats.jsMs = stats.wasmMs = 0;
if (mode === "all" || mode === "step") stepSuite();
stats.jsDfsCalls = ctx.__dfsCalls || 0;
console.log(J({ ...stats, attemptJsMs: a.jsMs, attemptWasmMs: a.wasmMs }));
