// Page side of the phase solver (phase-core.js, recipes in phase-recipes.js) for both engines: game.html (hook window.RBSOLVERS) and heli.html (hook window.HSOLVERS).  The tables are built in a Web Worker when
// the puzzle is opened (warm()), a state is answered with the whole plan; every following turn is looked up by the state, so the plan survives the animation, and a state that is not in the plan (the player
// turned something) is solved again.  When the worker cannot be used or has no answer, the next solver that matches the puzzle takes over (the registration order is the order of the script tags).
(function () {
  'use strict';
  const KEYS = { 'dodecaet:2': 'h', 'cube:2': 'h', chopasaurus: 'd', 'ccclover:2': 'h', 'ccclover:3': 'h', 'ccclover:4': 'h', 'x:cubect:3': 'd', 'x:cubect:4': 'd', 'x:cubectivy:4': 'd', 'x:cubectredi:3': 'd', 'x:cubectrex:3': 'd', 'cube:4': 'h', 'cuboidff:1,1,2': 'h', 'cuboidx:1,1,2': 'h', 'cuboidff:1,1,3': 'h', 'cuboidx:1,1,3': 'h', 'cuboidff:1,1,4': 'h', 'cuboidx:1,1,4': 'h', 'cuboidff:1,1,5': 'h', 'cuboidx:1,1,5': 'h', 'cuboidff:1,1,6': 'h', 'cuboidx:1,1,6': 'h', 'cuboidff:1,2,2': 'h', 'cuboidx:1,2,2': 'h', 'cuboidff:1,2,3': 'h', 'cuboidx:1,2,3': 'h', 'cuboidff:1,2,4': 'h', 'cuboidx:1,2,4': 'h', 'cuboidff:1,2,5': 'h', 'cuboidx:1,2,5': 'h', 'cuboidff:1,2,6': 'h', 'cuboidx:1,2,6': 'h', 'cuboidff:1,3,3': 'h', 'cuboidx:1,3,3': 'h', 'cuboidff:1,3,4': 'h', 'cuboidx:1,3,4': 'h', 'cuboidff:1,3,5': 'h', 'cuboidx:1,3,5': 'h', 'cuboidff:1,3,6': 'h', 'cuboidx:1,3,6': 'h', 'cuboidff:1,4,4': 'h', 'cuboidx:1,4,4': 'h', 'cuboidff:1,4,5': 'h', 'cuboidx:1,4,5': 'h', 'cuboidff:1,4,6': 'h', 'cuboidx:1,4,6': 'h', 'cuboidff:1,5,5': 'h', 'cuboidx:1,5,5': 'h', 'cuboidff:1,5,6': 'h', 'cuboidx:1,5,6': 'h', 'cuboidff:1,6,6': 'h', 'cuboidx:1,6,6': 'h', 'cuboidff:2,2,3': 'h', 'cuboidx:2,2,3': 'h', 'cuboidff:2,2,4': 'h', 'cuboidx:2,2,4': 'h', 'cuboidff:2,2,5': 'h', 'cuboidx:2,2,5': 'h', 'cuboidff:2,2,6': 'h', 'cuboidx:2,2,6': 'h', 'cuboidff:2,3,3': 'h', 'cuboidx:2,3,3': 'h', 'cuboidff:2,3,4': 'h', 'cuboidx:2,3,4': 'h', 'cuboidff:2,3,5': 'h', 'cuboidx:2,3,5': 'h', 'cuboidff:2,3,6': 'h', 'cuboidx:2,3,6': 'h', 'cuboidff:2,4,4': 'h', 'cuboidx:2,4,4': 'h', 'cuboidff:2,4,5': 'h', 'cuboidx:2,4,5': 'h', 'cuboidff:2,4,6': 'h', 'cuboidx:2,4,6': 'h', 'cuboidff:2,5,5': 'h', 'cuboidx:2,5,5': 'h', 'cuboidff:3,3,4': 'h', 'cuboidx:3,3,4': 'h', 'cuboidff:3,3,5': 'h', 'cuboidx:3,3,5': 'h', 'cuboidff:3,4,4': 'h', 'cuboidx:3,4,4': 'h', 'cuboidff:3,4,5': 'h', 'cuboidx:3,4,5': 'h', 'cccurvy:2': 'h', 'cccurvy:3': 'h', dodeca: 'd', 'dodecaft:2': 'h', 'cube:3': 'h', 'icosaet:2': 'h', icosamate: 'd', icosaminx: 'd', 'cubemirror:3': 'h', octa: 'd', 'x:octa:2': 'd', 'x:octact:3': 'd', 'x:octact:4': 'd', 'octa:2': 'h', 'octa:3': 'h', pentult: 'd', 'qjdodeca:3': 'h', redi: 'd', rex: 'd', 'skewbult:2': 'h', 'skewbult:3': 'h', 'starct:2': 'h', 'starft:2': 'h', 'x:tetra:4': 'd', 'x:tetra:5': 'd', 'tetra:3': 'h' };          // the puzzles with a recipe: d = discrete engine, h = piece engine (shape:size)
  // puzzles with a worker of their own that speaks the language of phase-worker.js: [keys, file, engine, true = send it the turn model]; a recipe goes first.  Discrete engine: it may answer with moves: [[band, direction], ...] instead of path
  // cuboids up to 6 without a recipe, but not 1x1xN (no short words there); larger ones are not tested
  const cuboid = { test: (k) => { const q = /^cuboid(?:ff|x):(\d+),(\d+),(\d+)$/.exec(k); if (!q || k === 'cuboidff:2,2,2' || k === 'cuboidff:3,3,3') return false; const [a, b, c] = q.slice(1).map(Number), in_ = (x) => Math.max(0, x - 2); return Math.max(a, b, c) < 7 && a * b * c > Math.max(a, b, c) && a * b * c - in_(a) * in_(b) * in_(c) < 136; } };
  const OWN = [[cuboid, 'anneal-worker.js', 'h'], [/^cubeaxis:4$/, 'axis4-worker.js', 'h'], [/^(cube4|x:cube:4|x:cubepandora:4|x:cubepenrose:4)$/, 'solver4-worker.js', 'd'], [/^(cubefisher:[2-8]|cubewindmill:3)$/, 'heli-solve-fi-worker.js', 'h'], [/^(cube5|x:cube(penrose|pandora)?:5)$/, 'solver5-worker.js', 'd'], [/^(cube[67]|x:cube(penrose|pandora)?:[678])$/, 'solver6-worker.js', 'd'],
    [/^x:(dodeca:5|dodecadc:3|dodecachop:3|icosadc:3|icosact:3|tetra:6|cubect:5|cubectrex:4|cubectredi:4|octact:5|cubectivy:5|octa:[456]|dodecadc:4|dodecachop:4|icosadc:4|icosadc:5|icosact:4|dodeca:7)$/, 'anneal-worker.js', 'd', true], [/^(cube:[56]|cccurvy:[4578]|ccclover:[567]|octa:4|dodecaft:4|starft:3|starct:3|dodecaet:3|dodecaft:6)$/, 'anneal-worker.js', 'h'], [/^(cube|penrose|pandora)$/, 'cube3-worker.js', 'd'], [/^cube((axis|mix):3|(mirror|mix):4)$/, 'cube3-worker.js', 'h']];
  const own = (k, e) => (KEYS[k] === e ? undefined : OWN.find((o) => o[2] === e && o[0].test(k)));
  const H = window.HELI, S = { key: null, worker: null, ready: false, pending: false, id: 0, plan: null, sigs: null, off: {}, t0: 0 };
  window.__phase = S;
  // a state without an answer: the next solver that matches has the puzzle until it is solved or a new game begins (S.skip = what marks the game: the history array, or the state object of the piece engine); the third time the solver is given up, unless it has already answered on this puzzle (S.good); a jumbled state without a way back does not count
  function miss() { S.pending = false; S.plan = null; if (S.err !== 'cannot undo the jumbling') S.missed = (S.missed || 0) + 1; if (S.missed > 2 && !S.good) drop('no answer'); else S.skip = S.game; }
  function drop(why) { S.off[S.key] = why || 'failed'; if (S.worker) { try { S.worker.terminate(); } catch (e) {} } S.worker = null; S.pending = false; }
  function start(key, init, file) {
    if (S.key === key && S.worker) return; if (S.worker) { try { S.worker.terminate(); } catch (e) {} }
    Object.assign(S, { key: key, worker: null, ready: false, pending: false, plan: null, sigs: null, better: null, missed: 0, good: false, t0: performance.now() }); if (S.off[key]) return; if (new URLSearchParams(location.search).get('noworker')) { drop('no workers'); return; }
    try {
      const w = S.worker = new Worker(file || 'phase-worker.js');
      w.onmessage = (ev) => {
        const m = ev.data; if (w !== S.worker || m.key !== S.key) return;
        if (m.cmd === 'ready') { S.ready = true; S.buildMs = m.ms; S.bytes = m.bytes; S.wasm = m.wasm; return; }
        if (m.cmd === 'error') { S.err = m.error; if (m.id === undefined) drop(m.error); else if (m.id === S.id && S.pending) miss(); return; }
        if (m.id !== S.id) return; if (m.better) { const p = S.plan, g = S.sigs; if (p && S.take(m)) S.better = [S.plan, S.sigs]; S.plan = p; S.sigs = g; return; }
        S.pending = false; S.info = m.info; S.ms = m.ms; if (S.take(m)) S.good = true; else miss();
      };
      w.onerror = (e) => { if (w === S.worker) drop('worker: ' + (e && e.message)); };
      w.postMessage(Object.assign({ cmd: 'init', key: key }, init()));
    } catch (e) { drop(String(e)); }
  }
  function ask(msg, G, game) { if (S.pending) return; S.pending = true; S.err = null; S.game = game; S.better = null; S.id++; S.t1 = performance.now(); S.worker.postMessage(Object.assign({ cmd: 'solve', id: S.id, key: S.key, ahead: !!(G && G.ahead), at: Date.now() }, msg)); }          // (tables not ready yet: the worker answers after them)
  // no answer for a long time (a worker that the browser has killed, a stuck one, a slow and busy computer): the worker starts again and the next solver (next(): is there one) has this one state; when it happens again on this puzzle the solver is given up
  const slow = {};
  function late(next) {
    if (!S.pending || performance.now() - S.t1 < 60000) return false; if (slow[S.key]) { drop('no answer in time'); return true; }
    slow[S.key] = true; try { S.worker.terminate(); } catch (e) {} S.worker = null; S.pending = false; S.plan = null; if (next()) S.skip = S.game; return true;          // (start() makes a new worker: at once when the state stays here, else for the next game)
  }

  // ---- discrete engine
  const sigOf = (col) => String.fromCharCode.apply(null, col);
  function modelOf(P) {          // the turn model: every power of a band turn is one move; pieces = the stickers that lie in the same bands
    const mv = [], perm = [], pc = {}; let n = 0;
    P.bands.forEach((b) => { const g = Array.from(P.perms[b.idx * 2]); let p = g; for (let k = 1; k < b.n; k++) { perm.push({ l: b.idx, perm: p }); mv.push({ b: b.idx, d: 2 * k <= b.n ? 1 : -1, n: 2 * k <= b.n ? k : b.n - k }); p = p.map((x) => g[x]); } });
    const piece = []; for (let i = 0; i < P.N; i++) { const k = P.bands.map((b) => (b.inb[i] ? 1 : 0)).join(''); if (pc[k] === undefined) pc[k] = n++; piece.push(pc[k]); }
    S.moves = mv; return { d: P.N, col: Array.from(P.solvedCol), moves: perm, piece: piece, xyz: P.stickers.map((s) => s.c.concat(P.facets[s.facet].normal)) };
  }
  // the place of a state in the plan.  A shorter plan that came later (the worker looked ahead) takes the place of the first one when the next turn is asked for and no turn has been made yet (find; not while the first turn is still moving)
  const at = (sig) => (S.plan ? S.sigs.indexOf(sig) : -1);
  function find(sig) { const i = at(sig); if (i >= 0 && S.better) { if (!i) { S.plan = S.better[0]; S.sigs = S.better[1]; } S.better = null; } return i; }
  function takeD(P, col0) {
    return (m) => {
      const list = m.moves ? m.moves.map((q) => ({ b: q[0], d: q[1], n: 1 })) : m.path && m.path.map((k) => S.moves[k]); if (!list) return false; const moves = [], sigs = [], seen = new Map(); let col = Uint8Array.from(col0);
      for (const q of list) { for (let i = 0; i < q.n; i++) { const sg = sigOf(col); if (seen.has(sg)) { const j = seen.get(sg); for (let e = j; e < sigs.length; e++) seen.delete(sigs[e]); moves.length = j; sigs.length = j; } seen.set(sg, moves.length); sigs.push(sg); moves.push({ b: q.b, d: q.d }); col = P.apply(col, P.moveOf(q.b, q.d)); } }          // (loops are cut out: the page finds its place by the colouring)
      if (!P.isSolved(col)) return false; S.plan = moves; S.sigs = sigs; return true;
    };
  }
  const startD = (key, P) => { const o = own(key, 'd'); start(key, () => ({ engine: 'd', model: o && !o[3] ? undefined : modelOf(P) }), o && o[1]); };
  const other = (G, P) => { const X = window.RBSOLVERS.find((s) => s !== meD && s.match(G.key, P)); return X || {}; }, skipD = (G) => S.skip && S.skip === G.hist, meD = {
    ahead: true, match: (key) => (KEYS[key] === 'd' || !!own(key, 'd')) && !S.off[key],
    warm: startD,
    next: (G, P) => {
      if (skipD(G)) { const X = other(G, P); return X.next && X.next(G, P); } startD(G.key, P); if (S.off[G.key] || late(() => other(G, P).next)) return 'wait';          // (given up: from the next frame on another solver matches)
      const i = find(sigOf(G.col)); if (i >= 0) return S.plan[i];
      if (!S.pending) { S.plan = null; S.take = takeD(P, G.col.slice()); ask({ col: Array.from(G.col) }, G, G.hist); } return 'wait';
    },
    plan: (G, P) => { if (skipD(G)) { const X = other(G, P); return X.plan ? X.plan(G, P) : null; } if (S.key !== G.key) return null; const i = at(sigOf(G.col)); return i >= 0 ? S.plan.slice(i) : null; },
    state: (G) => (skipD(G) ? (other(G, G.P).state || (() => null))(G) : S.key !== G.key || S.off[G.key] || at(sigOf(G.col)) >= 0 ? null : S.ready ? 'wait' : 'prep'),
  };
  (window.RBSOLVERS = window.RBSOLVERS || []).push(meD);

  // ---- piece engine
  if (!H || !window.HSTAR) return;
  // window.HPHASE[key] (or [shape]: a function of cfg that makes the entry): a puzzle that is a discrete one in disguise: model(modelOf) -> turn model, recipe() (default: phase-recipes.js), ask(S) -> { col: the state in
  // its colours, take(turns {b, d, n}) -> { plan, sigs } | null }, or cols: a state for every independent part of the puzzle, solved one after the other, then take(null, the moves of every part);
  // rest() -> [{ model, recipe }, ...]: parts of other kinds, their states come as { p: number of the kind (0 = the first model), col }
  const keyOf = (c) => c.shape + ':' + (c.fz && c.fz.length ? [c.n].concat(c.fz) : c.n), made = {}, disg = (c) => { const k = keyOf(c), R = window.HPHASE || {}, f = R[k] || R[c.shape]; return made[k] === undefined ? (made[k] = typeof f === 'function' ? f(c) : f || null) : made[k]; };
  const hinit = (cfg) => () => { const A = disg(cfg); return A ? { engine: 'd', model: A.model(modelOf), recipe: A.recipe && A.recipe(), rest: A.rest && A.rest() } : { engine: 'h', shape: cfg.shape, n: cfg.n }; };
  const takeH = (m) => { const r = m.result; if (!r || r.error) { S.err = r && r.error; return false; } S.plan = r.plan; S.sigs = r.sigs; S.dur = Math.max(0.06, Math.min(0.25, 12 / Math.max(1, r.plan.length))); return true; };
  // a worker may also answer { pass: true }: this state is not one of its own; the next solver that matches has the puzzle from then on, until it is solved or a new game begins
  const pass = (S0) => (m) => { if (!m.result || !m.result.pass) return takeH(m); S.skip = S0; return true; }, behind = (S0) => window.HSOLVERS.find((s) => s !== me && s.match(S0.cfg.shape, S0.cfg));
  const startH = (cfg) => { const k = keyOf(cfg), o = own(k, 'h'); start(k, hinit(cfg), o && o[1]); };
  const me = {
    ahead: true, match: (shape, cfg) => { const k = keyOf(cfg); return (KEYS[k] === 'h' || !!own(k, 'h') || !!disg(cfg)) && !S.off[k]; },
    warm: (cfg) => { startH(cfg); const X = /^cube(mirror|mix):4$/.test(keyOf(cfg)) && behind({ cfg: cfg }); if (X && X.warm) X.warm(cfg); },          // (their worker passes on the states that a player has made: the solver behind it is made ready, too)
    next: (S0, G) => {
      if (H.isSolved(S0)) { S.skip = null; return null; } if (S.skip === S0) { const X = behind(S0); return X && X.next(S0, G); } const k = keyOf(S0.cfg); startH(S0.cfg); if (S.off[k] || late(() => behind(S0))) return 'wait';
      const i = find(window.HSTAR.poseSig(S0)); if (i >= 0 && i < S.plan.length) return Object.assign({ dur: S.dur }, S.plan[i]);
      const A = disg(S0.cfg); if (A && !S.pending) { const q = A.ask(S0); S.plan = null; if (!q) { S.game = S0; miss(); return 'wait'; } S.take = (m) => takeH({ result: q.cols ? m.paths && q.take(null, m.paths) : m.path && q.take(m.path.map((i) => S.moves[i])) }); ask(q.cols ? { cols: q.cols } : { col: q.col }, G, S0); }
      if (!S.pending) { S.plan = null; S.take = pass(S0); ask({ state: { R: S0.pieces.map((p) => p.R), T: S0.pieces.map((p) => p.T), ang: S0.ang.slice() } }, G, S0); } return 'wait';
    },
    plan: (S0) => { if (S.skip === S0) { const X = behind(S0); return X && X.plan ? X.plan(S0) : null; } if (S.key !== keyOf(S0.cfg)) return null; const i = at(window.HSTAR.poseSig(S0)); return i >= 0 ? S.plan.slice(i) : null; },
  };
  (window.HSOLVERS = window.HSOLVERS || []).push(me);
})();
