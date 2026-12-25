// Differential test of the WASM kernel against the JavaScript it replaces.  Run: node wasm-src/difftest.js [scale]   (scale 1 = about a minute; exit 1 on a mismatch)
// "js" loads the game's files without the kernel, "wasm" with it; both get the same states, the same random numbers and, for the clock-limited search, a clock that ticks once per reading.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..'), SCALE = +process.argv[2] || 1;
function load(files, kern) {
  const ctx = { console, atob, btoa, setTimeout, performance, location: { search: '' } }; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
  for (const f of (kern ? ['heli-solve-kern-wasm.js', 'heli-solve-kern.js'] : []).concat(files)) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
const FILES = ['engine.js', 'puzzles.js', 'heli-core.js', 'heli-solve-box.js', 'heli-solve-cuboid-core.js'];
const J = load(FILES, false), W = load(FILES, true);
let asked = 0, unanswered = 0;          // the bond questions heli-core.js put to the kernel: none may fall back
const bond = W.HKERN.bond; W.HKERN.bond = (S, pl, m, a) => { const r = bond(S, pl, m, a); asked++; if (r === undefined) unanswered++; return r; };
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
let failed = 0;
function report(name, cases, bad, note) { failed += bad; console.log((bad ? 'FAIL ' : 'ok   ') + name.padEnd(34) + String(cases).padStart(8) + ' cases, ' + bad + ' mismatches' + (note ? '  (' + note + ')' : '')); }
const str = JSON.stringify;
const stateOf = (S) => str([S.pieces.map((p) => [p.R, p.T, p.lg]), S.ang]);
function copy(C, shape, n, S) { const T = C.HELI.create(n, shape); S.pieces.forEach((q, i) => { const p = T.pieces[i]; p.R = q.R.slice(); p.T = q.T.slice(); if (q.lg) p.lg = q.lg.slice(); C.HELI._refresh(T, i); }); T.ang = S.ang.slice(); return T; }
function randomTurn(S, r) {
  const p = Math.floor(r() * S.cfg.planes.length), st = S.cfg.planes[p].stops;
  const a = r() < 0.75 ? J.HELI.normAng(st[Math.floor(r() * st.length)] - S.ang[p]) : [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI][Math.floor(r() * 5)];
  return Math.abs(a) < 1e-6 ? null : { p: p, a: a };
}
function scramble(C, shape, n, r) { const S = C.HELI.create(n, shape), m = Array.isArray(n) ? 3 : n; C.HELI.scramble(S, Math.min(90, 22 + 7 * Math.max(0, m - 3) + Math.floor(r() * 6)), r); return S; }

// 1. turns through HELI.apply: the bond test of heli-core.js, in JS and in the kernel (refused or done, and the state after it)
function turns(shape, n, states, steps) {
  let cases = 0, bad = 0, ok = 0;
  for (let k = 0; k < states; k++) {
    const r = rng(1000 + k), r2 = rng(1000 + k), A = scramble(J, shape, n, r), B = scramble(W, shape, n, r2);
    if (stateOf(A) !== stateOf(B)) { bad++; cases++; continue; }
    for (let s = 0; s < steps; s++) {
      const mv = randomTurn(A, r); if (!mv) continue;
      const a = J.HELI.apply(A, { p: mv.p, a: mv.a }), b = W.HELI.apply(B, { p: mv.p, a: mv.a }); cases++; if (a) ok++;
      if (a !== b || stateOf(A) !== stateOf(B)) { bad++; break; }
    }
  }
  report('turn ' + shape + ' ' + n, cases, bad, ok + ' done, ' + (cases - ok) + ' refused');
}
// 2. the dejumble search of heli-solve-box.js (cut off by a node budget: the clock ticks once per reading)
function dejumble(shape, n, states) {
  let cases = 0, bad = 0, cut = 0;
  for (let k = 0; k < states; k++) {
    const r = rng(7000 + k), S = scramble(J, shape, n, r);
    for (let u = Math.floor(r() * 4); u > 0; u--) { const mv = randomTurn(S, r); if (mv) J.HELI.apply(S, mv); }
    const T = copy(W, shape, n, S);
    for (const [trust, cap] of [[false, 1], [false, 0], [false, 60]].concat(shape === 'cubeaxis' ? [[true, 0]] : [])) {
      const budget = [60, 200, 600][k % 3]; let c1 = 0, c2 = 0; J.Date = { now: () => ++c1 }; W.Date = { now: () => ++c2 };
      const a = J.__hbox.dejumbleStops(S, budget, trust, cap || undefined), b = W.HKERN.dejumble(T, budget, trust, cap || undefined);
      cases++; if (c1 > budget) cut++; if (b === undefined || str(a) !== str(b) || c1 !== c2) bad++;
    }
  }
  report('dejumble search ' + shape + ' ' + n, cases, bad, cut + ' cut off');
}
// 3. the breadth-first solver of the small cuboids
function bfs(dims, states, limit) {
  let cases = 0, bad = 0;
  for (let k = 0; k < states; k++) {
    const r = rng(500 + k), S = scramble(J, 'cuboidff', dims, r), T = copy(W, 'cuboidff', dims, S);
    const a = J.__hbox.bfsPlan(S, limit), b = W.HKERN.bfs(T, limit); cases++; if (b === undefined || str(a) !== str(b)) bad++;
  }
  report('floppy search ' + dims.join('x') + ' limit ' + limit, cases, bad);
}
// 4. the table of the 2x2x3 cuboid (cut at `cap` entries) and solves with it
function table(cap, solves) {
  const dims = [2, 2, 3], A = J.CUBOID.build(dims, cap), B = W.CUBOID.build(dims, cap); let bad = 0, n = 0;
  if (B.table.has) bad++;          // (the kernel was not used)
  A.table.forEach((v, k) => { n++; if (B.table.get(k) !== v) bad++; });
  if (A.size !== B.size || A.depth !== B.depth || A.complete !== B.complete) bad++;
  report('cuboid table 2x2x3, ' + cap, n, bad);
  const r = rng(3); let wrong = 0;
  for (let c = 0; c < solves; c++) {
    let st = new Uint8Array(2 * A.n); for (let i = 0; i < A.n; i++) st[2 * i] = i;
    for (let j = Math.floor(r() * 12); j > 0; j--) st = A.apply(st, A.moves[Math.floor(r() * A.moves.length)]);
    if (str(J.CUBOID.solve(dims, Array.from(st), cap)) !== str(W.CUBOID.solve(dims, Array.from(st), cap))) wrong++;
  }
  report('cuboid solves', solves, wrong);
}

// 5. poseSig of heli-solve-star-core.js (no WASM: it builds its hash without the text) against the text it stands for
function pose(states) {
  const C = load(['engine.js', 'puzzles.js', 'heli-core.js', 'heli-solve-star-core.js'], false), r = rng(5); let cases = 0, bad = 0;
  const ref = (S) => { let s = ''; for (const pc of S.pieces) { for (let i = 0; i < 9; i++) s += Math.round(pc.R[i] * 97.3) + ','; for (let i = 0; i < 3; i++) s += Math.round(pc.T[i] * 97.3) + ','; s += ';'; } let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h + ':' + s.length; };
  for (const [shape, n] of [['dodecaet', 2], ['starft', 2], ['octa', 3]]) {
    const S = C.HELI.create(n, shape);
    for (let c = 0; c < states; c++) {
      const mv = randomTurn(S, r); if (mv) C.HELI.apply(S, { p: mv.p, a: mv.a, trust: true });
      if (c % 50 === 0) S.pieces[0].T = [r() * 20 - 10, r() * 20 - 10, -0];          // numbers outside the table of the usual ones
      cases++; if (C.HSTAR.poseSig(S) !== ref(S)) bad++;
    }
  }
  report('pose signature (plain JS)', cases, bad);
}

const N = (x) => Math.max(1, Math.round(x * SCALE));
turns('cube', 3, N(12), 30);
turns('cubemix', 3, N(20), 30);
turns('cubeaxis', 3, N(12), 30);
turns('cubemirror', 3, N(20), 30);
turns('cuboidff', [1, 3, 3], N(20), 30);
turns('cuboidff', [2, 2, 4], N(12), 30);          // (half turns that carry a piece past one it does not touch at the start)
turns('cuboidff', [2, 3, 5], N(8), 30);
turns('dodecaet', 2, N(6), 30);          // Big Chop
turns('starft', 2, N(8), 30);          // Starminx FT
turns('tetra', 3, N(12), 30);
turns('cccurvy', 2, N(8), 30);          // Curvy (contact test on point clouds)
turns('ccclover', 2, N(8), 30);
turns('cccurvy', 6, N(3), 20);          // (sizes with thin cells, which get finer points)
turns('ccclover', 9, N(2), 12);
dejumble('cubemix', 3, N(40));
dejumble('cubemirror', 3, N(40));
dejumble('cubeaxis', 3, N(5));
bfs([1, 1, 2], N(200), 200000);
bfs([1, 3, 3], N(6), 3000);
table(150000, N(300));
pose(N(500));
report('bond questions answered by wasm', asked, unanswered + (asked ? 0 : 1));
console.log(failed ? failed + ' MISMATCHES' : 'all identical');
process.exit(failed ? 1 : 0);
