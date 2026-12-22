/* Differential test: SP.plan (JS) against the WASM engine, fixed number of runs, clock disabled.
   node difftest.js <card dir> [games per suit count] [first game] [original spider-core.js] */
const fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '..'), games = +(process.argv[3] || 60), first = +(process.argv[4] || 0);
const SP = require(path.join(dir, 'spider-core.js'));
const ORIG = process.argv[5] ? require(path.resolve(process.argv[5])) : null;
require(path.join(dir, 'spider-solver.js'));
global.window = {};
require(path.join(dir, 'spider-wasm.js'));
const core = SpiderSolver.core(SpiderSolver.b64ToBytes(window.SPIDER_WASM_B64), SP.planLoop);

let R = SP.plan && (function () { let a = 12345 + first; return () => (a = (a * 48271) % 2147483647) / 2147483647; })();
const int = n => Math.floor(R() * n);
const count = { total: 0, skipped: 0, mismatch: 0, won: 0, bySuit: {}, byKind: {}, acts: 0 };
const NOCLOCK = 1e15;

function check(state, opts, kind) {
  const before = JSON.stringify(state);
  const got = core.plan(state, opts);
  if (!got) { count.skipped++; return; }
  const want = SP.plan(state, opts), a = JSON.stringify(want), b = JSON.stringify(got);
  let bad = a !== b || JSON.stringify(state) !== before;
  if (ORIG && JSON.stringify(ORIG.plan(state, opts)) !== a) bad = true;
  count.total++; count.acts += want.acts.length; if (want.won) count.won++;
  count.bySuit[state.suits] = (count.bySuit[state.suits] || 0) + 1;
  count.byKind[kind] = (count.byKind[kind] || 0) + 1;
  if (bad && count.mismatch++ < 5) console.log('MISMATCH', kind, JSON.stringify({ opts, state }), a.slice(0, 200), b.slice(0, 200));
}
const opts = () => ({ runs: 1 + int(12), ms: NOCLOCK, seed: int(4294967296) });

/* random legal play, not the solver's choice: reaches odd positions */
function scramble(s, n) {
  for (let k = 0; k < n; k++) {
    const list = SP.candidates(s);
    if (SP.canDeal(s) && (R() < 0.06 || !list.length)) SP.deal(s);
    else if (list.length) { const m = list[int(list.length)]; SP.move(s, m.c, m.idx, m.t); }
    else break;
  }
}
/* built positions: few cards, long face-up tails, empty columns, nearly finished runs */
function built(suits) {
  const s = SP.newGame(suits, int(1e9)), d = SP.deck(suits);
  const left = 1 + int(8), cards = [];
  for (let k = 0; k < left; k++) { const su = int(suits); for (let r = 13; r >= 1; r--) cards.push(su * 16 + r); }
  const chaos = R() < 0.5 ? 0.02 : 0.25;
  for (let i = 0; i < cards.length; i++) if (R() < chaos) { const j = int(cards.length), t = cards[i]; cards[i] = cards[j]; cards[j] = t; }
  const ns = R() < 0.5 ? 0 : Math.min(10 * int(6), Math.max(0, cards.length - 10));
  s.stock = cards.splice(0, ns);
  const used = 1 + int(10);
  s.cols = Array.from({ length: 10 }, () => []);
  let c = int(10);
  for (const card of cards) { if (R() < 0.12) c = int(used); s.cols[c % 10].push(card); }
  s.down = s.cols.map(col => col.length && R() < 0.6 ? int(col.length) : 0);
  s.found = 8 - left;
  return s;
}

for (const suits of [1, 2, 4]) {
  for (let g = first; g < first + games; g++) {
    const s = SP.newGame(suits, 5000 + g * 977);
    check(s, opts(), 'start');
    /* all stages: follow a solver line */
    const acts = [];
    SP.autoPlay(SP.clone(s), 900, g % 3 ? 8 : 0, R, acts);
    const t = SP.clone(s);
    let p = 0;
    for (const f of [0.15, 0.3, 0.45, 0.6, 0.75, 0.85, 0.92, 0.97, 1]) {
      for (const n = Math.floor(acts.length * f); p < n; p++) { const a = acts[p]; if (a.type === 'deal') SP.deal(t); else SP.move(t, a.c, a.idx, a.t); }
      check(t, opts(), 'line');
    }
    const u = SP.clone(s);
    for (let k = 0; k < 4; k++) { scramble(u, 5 + int(60)); check(u, opts(), 'random play'); }
    for (let k = 0; k < 6; k++) check(built(suits), opts(), 'built');
    /* the game's own settings, and the edge options */
    check(s, { runs: 80, ms: NOCLOCK, seed: g }, 'runs 80');
    check(t, { runs: 3, ms: NOCLOCK, seed: -g, maxSteps: 1 + int(40) }, 'maxSteps');
  }
}
/* edges: nothing to do, already won, one card, empty tableau */
for (const suits of [1, 2, 4]) {
  const base = () => Object.assign(SP.newGame(suits, 1), { cols: Array.from({ length: 10 }, () => []), down: Array(10).fill(0), stock: [] });
  check(base(), opts(), 'edge');
  check(Object.assign(base(), { found: 8 }), opts(), 'edge');
  const one = base(); one.cols[3] = [13]; one.found = 7; check(one, opts(), 'edge');
  const stuck = base(); stuck.cols = stuck.cols.map((c, i) => [13, 13]); stuck.down = Array(10).fill(1); check(stuck, opts(), 'edge');
  const gap = base(); gap.stock = SP.deck(suits).slice(0, 50); gap.cols[0] = SP.deck(suits).slice(50, 60); gap.down[0] = 9; check(gap, opts(), 'edge');
  const full = base(); full.cols[0] = SP.deck(suits); full.down[0] = 103; check(full, opts(), 'edge');
  const win = base(); win.found = 7; win.cols[0] = [13, 12, 11, 10, 9, 8, 7]; win.cols[1] = [6, 5, 4, 3, 2, 1]; check(win, opts(), 'edge');
}
console.log(JSON.stringify(count));
process.exit(count.mismatch ? 1 : 0);
