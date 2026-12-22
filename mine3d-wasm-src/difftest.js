// Differential test: solveonestep3D of ../../3dmine.html (the reference) against the WebAssembly port.
//   node difftest.js <project dir> [games] [seed]
// Also counts hints that contradict the real board, on states whose flags are all correct.
"use strict";
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = process.argv[2] || "..", GAMES = +process.argv[3] || 600, SEED = +process.argv[4] || 1;
const html = fs.readFileSync(path.join(root, "3dmine.html"), "utf8");
function grab(head) {                       // source of one top-level function, by brace matching
  const a = html.indexOf(head);
  if (a < 0) throw new Error("not found: " + head);
  let d = 0;
  for (let i = html.indexOf("{", html.indexOf(")", a)); ; i++) {
    if (html[i] === "{") d++;
    else if (html[i] === "}" && --d === 0) return html.slice(a, i + 1);
  }
}
const jsName = html.includes("function solveonestep3D_js(") ? "solveonestep3D_js" : "solveonestep3D";
const ctx = vm.createContext({ window: {}, atob: s => Buffer.from(s, "base64").toString("binary"), WebAssembly });
vm.runInContext(`var SIZE={x:1,y:1,z:1}, CONFIG={minesPerCell:1,whiteMinesPerCell:0}, cells=[], placedWhiteMines=0;
  const MARK_POS="pos", MARK_NEG="neg";
  ${grab("function idx(x,y,z)")}
  ${grab("function inBounds(x,y,z)")}
  ${grab("function neighbors26(cell)")}
  ${grab("function " + jsName + "(input)")}
  function __ref(){ return ${jsName}(); }`, ctx);
for (const f of ["mine3d-wasm.js", "mine3d-engine.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
vm.runInContext("var __engine = window.Mine3DEngine || globalThis.Mine3DEngine;" +
  "__engine = __engine.create(window.MINE3D_WASM_B64);" +
  "function __wasm(){ return __engine.solve(cells, SIZE.x, SIZE.y, SIZE.z, CONFIG.minesPerCell|0, CONFIG.whiteMinesPerCell|0, placedWhiteMines|0); }", ctx);

let rs = SEED >>> 0;
const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = n => (rnd() * n) | 0;
const get = n => vm.runInContext(n, ctx);
const set = (n, v) => { ctx.__v = v; vm.runInContext(n + " = __v", ctx); };

let compared = 0, mismatch = 0, wrong = 0, checked = 0;
const reasons = {}, times = { js: 0, wasm: 0 };
function compare(label, truth) {
  let t = process.hrtime.bigint();
  const a = JSON.stringify(ctx.__ref());
  let u = process.hrtime.bigint();
  const b = JSON.stringify(ctx.__wasm());
  times.wasm += Number(process.hrtime.bigint() - u) / 1e6; times.js += Number(u - t) / 1e6;
  compared++;
  if (a !== b) { if (++mismatch <= 10) console.log("MISMATCH", label, "\n  js  ", a, "\n  wasm", b); }
  const s = a === undefined ? null : JSON.parse(a);
  reasons[s ? s.reason : "(none)"] = (reasons[s ? s.reason : "(none)"] || 0) + 1;
  if (s && truth) {
    checked++;
    const k = s.x + truth.W * (s.y + truth.H * s.z);
    if (truth.mines[k] !== (s.kind === "open" ? 0 : s.val)) wrong++;
  }
  return s;
}

function board(W, H, D) {
  set("SIZE", { x: W, y: H, z: D });
  const cells = [];
  for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    cells.push({ x, y, z, adjValue: 0, isOpen: false, markType: "none", markCount: 0 });
  set("cells", cells);
  return cells;
}
function flag(c, v) { c.markType = v > 0 ? "pos" : v < 0 ? "neg" : "none"; c.markCount = Math.abs(v); }

// 1) games: the state sequence produced by following the hints, with random clicks and flags mixed in
for (let g = 0; g < GAMES; g++) {
  const small = g % 10 < 3, big = g % 100 === 99;
  const dim = () => big ? 12 + ri(5) : small ? 1 + ri(3) : 2 + ri(8);
  const W = dim(), H = dim(), D = dim(), N = W * H * D;
  const capB = ri(20) === 0 ? 0 : rnd() < 0.5 ? 1 : 1 + ri(6);
  const capW = rnd() < 0.65 ? 0 : 1 + ri(6);
  const density = [0.02, 0.06, 0.12, 0.2, 0.35, 0.6, 1][ri(7)];
  const cells = board(W, H, D);
  const mines = cells.map(() => rnd() < density ? (capW && rnd() < 0.45 ? -(1 + ri(capW)) : capB ? 1 + ri(capB) : 0) : 0);
  for (const c of cells) {
    let net = 0, abs = 0;
    for (const n of ctx.neighbors26(c)) { const m = mines[ctx.idx(n.x, n.y, n.z)]; net += m; abs += Math.abs(m); }
    c.adjValue = net === 0 ? (abs === 0 ? 0 : 1000) : net;
  }
  set("CONFIG", { minesPerCell: capB, whiteMinesPerCell: capW });
  const whites = mines.filter(m => m < 0).length;
  set("placedWhiteMines", rnd() < 0.05 ? 0 : whites);
  const truthOk = !(get("placedWhiteMines") === 0 && whites > 0);
  const truth = { W, H, mines };
  const open = k => { if (mines[k] === 0) { cells[k].isOpen = true; flag(cells[k], 0); } };
  const limit = big ? 150 : 4 * N + 4;
  let badFlags = 0;
  compare(`game ${g} untouched`, truthOk && truth);
  for (let i = 0, first = 1 + ri(3); i < first; i++) open(ri(N));
  for (let m = 0; m < limit; m++) {
    const s = compare(`game ${g} move ${m} ${W}x${H}x${D} caps ${capB}/${capW}`, truthOk && !badFlags && truth);
    if (s) {
      const k = ctx.idx(s.x, s.y, s.z);
      if (s.kind === "open") { if (mines[k] === 0) cells[k].isOpen = true; else open(ri(N)); }
      else flag(cells[k], s.val);
    } else {
      const left = [];
      for (let k = 0; k < N; k++) if (!cells[k].isOpen && cells[k].markType !== "pos" && cells[k].markType !== "neg") left.push(k);
      if (!left.length) break;
      const k = left[ri(left.length)];
      if (mines[k]) flag(cells[k], mines[k]); else cells[k].isOpen = true;
    }
    if (rnd() < 0.08) open(ri(N));
    if (g % 2 && rnd() < 0.03) { const k = ri(N); if (!cells[k].isOpen) { const v = ri(13) - 6; flag(cells[k], v); if (v && v !== mines[k]) badFlags = 1; } }
    if (rnd() < 0.01) { const c = cells[ri(N)]; if (!c.isOpen) { c.markType = "q"; c.markCount = 0; } }
  }
}
const game = { compared, mismatch };
// 2) arbitrary, mostly impossible states (wrong numbers and flags)
for (let g = 0; g < GAMES * 20; g++) {
  const W = 1 + ri(6), H = 1 + ri(6), D = 1 + ri(5), cells = board(W, H, D);
  const capB = ri(7), capW = rnd() < 0.5 ? 0 : ri(7), po = rnd(), pf = rnd() * 0.3, mag = [2, 6, 30, 200][ri(4)];
  set("CONFIG", { minesPerCell: capB, whiteMinesPerCell: capW });
  set("placedWhiteMines", ri(3));
  for (const c of cells) {
    c.isOpen = rnd() < po;
    c.adjValue = rnd() < 0.15 ? 0 : rnd() < 0.15 ? 1000 : ri(2 * mag + 1) - (capW ? mag : 1);
    if (rnd() < pf) flag(c, ri(13) - 6);
  }
  compare(`random ${g}`, null);
}
console.log(`games: ${game.compared} states, ${game.mismatch} mismatches; random states: ${compared - game.compared}, ${mismatch - game.mismatch} mismatches`);
console.log(`hints checked against the board (all flags correct): ${checked}, wrong: ${wrong}`);
console.log(`total solver time: js ${times.js.toFixed(0)} ms, wasm ${times.wasm.toFixed(0)} ms`);
console.log(reasons);
process.exit(mismatch ? 1 : 0);
