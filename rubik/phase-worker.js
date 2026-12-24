// Web Worker of phase-page.js: builds the tables of a puzzle (recipe in phase-recipes.js, solver in phase-core.js) as soon as the puzzle is opened and answers a state with the shortest plan found in the time.
// init { key, engine: 'd' (discrete engine: model comes along) | 'h' (piece engine: shape, n), recipe? }  ->  ready;   solve { id, col | cols | state, ahead? }  ->  solved { id, path (indices of model moves) | paths | result: { plan, sigs } }
// ahead = the player only looks at the puzzle, nobody waits: after the answer it goes on searching for some seconds (recipe.better, ms) and sends a shorter plan as a second message, solved { better: true }
self.window = self;
importScripts('phase-kern.js', 'phase-core.js', 'phase-recipes.js');
let cur = null, job = 0, part = 1;          // part: this part of the usual search time is used for the answer (see less)
function init(m) {          // m.rest = [{ model, recipe }, ...]: more kinds of parts (cols: { p: number of the kind, col })
  if (cur && cur.key === m.key) return cur; cur = unit(m); cur.sub = (m.rest || []).map((q, i) => unit(Object.assign({ key: m.key + '/' + (i + 1), engine: 'd' }, q))); return cur;
}
function unit(m) {
  const t0 = performance.now(); let r = m.recipe || RBPH.recipes[m.key]; if (!r) throw new Error('no recipe for ' + m.key);
  if (r.files) importScripts.apply(null, r.files);
  let model = m.model, hm = null;
  if (m.engine === 'h') {          // the turn model of the piece engine (every lattice turn is a permutation of the facelets)
    if (!self.HSTAR) { try { importScripts('heli-solve-kern-wasm.js', 'heli-solve-kern.js'); } catch (e) { /* the JS bond test */ } importScripts('engine.js', 'puzzles.js', 'heli-core.js', 'heli-solve-star-core.js', 'heli-solve-ways.js', 'heli-solve-back.js'); }
    const cf = HELI.config(m.n, m.shape), b0 = cf.bond; if (r.nobond) cf.bond = false; try { hm = HSTAR.buildModel(m.shape, m.n); } finally { cf.bond = b0; } model = HSTAR.permModel(hm); if (r.own) model.col = Array.from(model.col, (_, i) => i);          // recipe.own: every facelet has its own number (pieces of one colour are not alike: mirror images of each other)
  }
  if (r.both) model = RBPH.both(RBPH.prep(model));          // recipe.both: cut through the centre, see RBPH.both
  if (r.ban) model.ban = r.ban; const P = RBPH.prep(model); if (r.make) r = Object.assign({}, r, RBPH.hooks[r.make](P)); const fix = r.ban ? RBPH.loose(P, r.ban) : null; let bm = null;          // recipe.ban = layers of loose pieces (tips): turned first, never searched; recipe.make = a hook (in one of recipe.files) that makes the phases from the model
  const bk = r.like || m.key, bf = (r.like ? RBPH.recipes[bk] : r).beam; if (bf) { if (!self.RBBEAM) importScripts('beam-kern.js', 'beam-core.js'); if (!RBBEAM.weights[bk]) importScripts(bf); if (!r.like) bm = RBBEAM.solver(P, RBBEAM.weights[bk]); }          // recipe.beam = file with the weights: the beam search answers; a chain in the same recipe is the second way (its tables are built when they are needed)
  const make = (q) => (q.anneal ? annealer(P, model) : RBPH.solver(P, q.ph || RBPH.unpack(P, q), { work: q.work })), S = r.L || r.ph ? make(r) : null, more = (r.more || []).map((q) => ({ r: q, S: make(q) })), alt = (r.alt || []).map((q) => ({ r: q, S: make(q) })), small = (k) => { const [sh, n] = k.split(':'); return HSTAR.permModel(HSTAR.buildModel(sh, n.includes(',') ? n.split(',').map(Number) : +n)); }, h = r.hook ? RBPH.hooks[r.hook](P, S, r) : r.like ? RBPH.like(P, r, small(r.like)) : null; let built = false;
  const build = () => { if (built) return; built = true; if (S) S.build(); more.forEach((q) => q.S.build()); if (h && h.build) h.build(); }; if (!bm) build();
  return { key: m.key, P: P, fix: fix, S: S, more: more, alt: alt, r: r, h: h, bm: bm, build: build, m: m, hm: hm, ms: Math.round(performance.now() - t0) };
}
// the time that a question has already waited (m.at = when it was asked; the tables were not ready yet) is taken off the search time, which stays above 0.6 s in all: the part of its time that every search gets
function less(c, m) {
  const own = (u) => (u.bm ? u.r.ms || 1700 : [u.r].concat(u.r.more || []).reduce((a, r) => a + (r.ms || 1000), 0)), all = (m.cols || [m]).reduce((a, x) => a + own(x.p ? c.sub[x.p - 1] : c), 0);
  return m.at ? Math.min(1, Math.max(600, all - Math.max(0, Date.now() - m.at)) / all) : 1;
}
// the insertion annealing (anneal-core.js) as a chain of a recipe: any state, two to three times as long as a chain would do it; for the states that a chain does not manage in its time (recipe.alt).  Nobody comes after it: it tries again with more time until it has a plan
function annealer(P, model) {
  let E; return { build: () => {}, solve: (st, o) => {
    if (E === undefined) { if (!self.RBAN) importScripts('anneal-kern.js', 'anneal-core.js'); E = RBAN.engine(model); } if (!E) return null; const l = st.filter((s) => !s.f).sort((x, y) => (x.g || 0) - (y.g || 0));
    for (let t = 0; t < 40 && l.length; t++) { const s = l[t % l.length], r = E.solve(Array.from(s.cont, (x) => P.col[x]), { ms: o.ms * (1 + t / 2), give: 1.2, seed: t + 1 }); if (r) return { path: r.path, len: r.len + (s.g || 0), start: s, ms: r.ms, at: r.first, nodes: 0, stat: [], optimal: false }; } return null;
  } };
}
// starts -> { word: path in the real frame, i: which state (start.src) }, or null.  q = { ms, limit }: the second search, with more time and only for answers of less than `limit` turns
function best(c, st, q) {
  if (q && q.found !== undefined) {          // the answer of a search in steps (later): the same start state is looked for in the list
    const b = q.found, s = b && st.find((s) => s.f === b.start.f && (s.g || 0) === (b.start.g || 0) && s.cont.every((x, i) => x === b.start.cont[i])); q.found = null; if (!s) return null;
    c.last = b.last || (c.bm ? { len: b.len, ms: Math.round(b.ms), beam: b.W, stat: b.stat, kind: c.bm.kind } : { len: b.len, ms: Math.round(b.ms), at: Math.round(b.at), nodes: b.nodes, stat: b.stat, optimal: b.optimal }); return { word: b.word || (c.bm ? b.path : RBPH.unframe(c.P, s.f, b.path)), i: s.src };
  }
  c.asked = st; const r = c.r, opt = (r) => Object.assign({ ms: (r.ms || 1000) * part, share: r.share, keep: r.keep, cap: r.cap, max: r.max, quit: r.quit, giveup: r.giveup }, q);
  if (c.bm) {
    const g0 = Math.min(...st.map((s) => s.g || 0)), l = st.filter((s) => !s.f); l.forEach((s) => { s.at = (s.g || 0) - g0; }); l.sort((x, y) => x.at - y.at); c.asked = l;          // (ways back from jumbled layers of different lengths)
    const b = c.bm.solve(l, Object.assign({ ms: (r.ms || 1700) * part, max: r.max || 4 * (r.ms || 1700) }, r.bopt, q)); if (b) { c.last = { len: b.len, ms: Math.round(b.ms), beam: b.W, stat: b.stat, kind: c.bm.kind }; return { word: b.path, i: b.start.src }; }
    if (q || !c.S && !c.h) return null; c.build();
  }
  if (c.h && c.h.solve) { const y = c.h.solve(st, opt(r)); if (y && y.last) c.last = y.last; return y; } const t0 = performance.now(), far = r.far && !q && st.every((s) => { const v = c.S.phase(0).value(s.cont); return v < 0 || v >= r.far; }); let b = far ? null : c.S.solve(st, opt(r)); if (!b && !q) for (const x of c.alt) { const o = opt(Object.assign({ ms: r.ms }, x.r)); if (r.all) { o.giveup = r.all - (performance.now() - t0); o.ms = Math.max(600, o.giveup - 200); } if ((b = x.S.solve(st, o))) break; }          // (recipe.alt: another chain for the few states that are hard for the first one; its tables are built now.  recipe.far: a state that is at least so many turns from the end of the first phase goes to it at once; recipe.all: ms for the two chains together)
  if (!b && !q) return null;
  for (const x of c.more) { const y = x.S.solve(st, Object.assign(opt(x.r), { limit: b ? b.len : q.limit })); if (y) b = y; } if (!b) return null;          // (recipe.more: other chains that try to beat the first answer)
  c.last = { len: b.len, ms: Math.round(b.ms), at: Math.round(b.at), nodes: b.nodes, stat: b.stat, optimal: b.optimal };
  return { word: RBPH.unframe(c.P, b.start.f, b.path), i: b.start.src };
}
// for ways back from a jumbled state (HWAYS.orbits): which solved states count, and the exact test whether the turns can solve a state
function orbits(P, so) {
  if (P.orbs) return P.orbs; RBPH.starts(P, P.col, so); const sy = so.goals ? P.syms.filter((s) => (!s.mirror || so.goals === 'all') && s.cp).filter((s, i) => so.goals === true || so.goals === 'all' || so.goals.includes(i)) : [], mem = RBPH.member(P, true);
  return (P.orbs = HWAYS.orbits(P.perm, P.col, sy.length ? sy.map((s) => Array.from({ length: Math.max(...P.col) + 1 }, (_, i) => s.cp[i])) : null, (pos) => { const c = new Array(P.d); for (let q = 0; q < P.d; q++) c[pos[q]] = P.col[q]; return RBPH.starts(P, c, { goals: so.goals, frames: false }).some((s) => mem(s.cont)); }, P.piece));          // (by the colours: stickers that look the same may have changed places, also from one orbit to another)
}
// recipe.four: inside, the puzzle is a cube with four layers whose pieces are all different.  The states of the game are close to the lattice of the half turns, there the recipe has the short plans; every other state is solved as such a cube (axis4-core.js; about 57 turns).  q: a shorter plan for the same state, or none
function four(c, m, q) {
  if (!self.RBAX) importScripts('solver4-kern.js', 'solver4-core.js', 'plan-short.js', 'insert-kern.js', 'insert-core.js', 'axis4-core.js'); if (!c.ax) c.ax = RBAX.create({ quick: true, shape: c.m.shape, n: c.m.n }); c.four = m.state; c.asked = null;
  return (q ? c.ax.more(1000) : c.ax.solve(m.state, { ms: Math.max(1000, 1800 - (m.at ? Date.now() - m.at : 0)) })) || { error: 'no shorter plan' };
}
function answer(c, m, q) {          // -> the fields of the answer, n = its number of turns
  const so = { goals: c.r.goals, frames: c.r.frames !== false }, one = (x) => { const u = x.p ? c.sub[x.p - 1] : c, z = u.fix && u.fix(RBPH.contents(u.P, x.col || x)); if (z) { const w = find(u, Array.from(z.cont, (i) => u.P.col[i])); return w && z.pre.concat(Array.from(w)); } return find(u, x.col || x); }, find = (u, col) => { const st = RBPH.starts(u.P, col, { goals: u.r.goals, frames: u.r.frames !== false }), b = st.length ? best(u, st, q) : null; c.last = u.last; return b ? b.word : undefined; }; c.last = null;
  if (m.col) { const p = one(m.col); return { path: p || null, n: p ? p.length : Infinity }; }
  if (m.cols) { const l = [], ps = []; for (const x of m.cols) { const p = one(x); l.push(c.last); ps.push(p); if (!p) break; } const ok = ps.every((p) => p); c.last = { parts: l, optimal: l.every((x) => x && x.optimal) }; return { paths: ok ? ps : null, n: ok ? ps.reduce((a, p) => a + p.length, 0) : Infinity }; }
  if (c.h && c.h.plan) { const p = c.h.plan(m.state, q), r = p ? HSTAR.replay(c.m.shape, c.m.n, m.state, p) : { error: 'no plan' }; c.last = c.h.last; return { result: r, n: r.plan ? r.plan.length : Infinity }; }          // (a hook that knows the jumbled positions itself: state -> [{ p, a }, ...])
  // piece engine: the way back from jumbled layers, the lattice state from the poses, the plan replayed with the pose signature of every state
  const jum = !HELI.config(c.m.n, c.m.shape).noJumble, mem = jum ? RBPH.member(c.P, true) : c.r.member && RBPH.member(c.P, c.r.member === 2), ph0 = c.S && c.S.phase(0), starts = (pos, src, g) => { const col = new Array(c.P.d), cont = new Uint8Array(c.P.d); for (let q = 0; q < c.P.d; q++) { cont[pos[q]] = q; col[pos[q]] = c.P.col[q]; } const l = so.goals || so.frames || (jum && !mem(cont)) ? RBPH.starts(c.P, col, so) : [{ cont: cont, f: 0 }]; l.forEach((s) => { s.src = src; s.g = g; }); return mem ? l.filter((s) => mem(s.cont)) : l; };          // (recipe.member: only states that the turns can solve.  After a way back stickers that look the same may have changed places, also from one orbit to another: then the contents are read from the colours)
  const way = (hist) => HSTAR.solve(c.m.shape, c.m.n, m.state, { find: c.r.four ? { close: true } : undefined, hist: hist, busy: () => postMessage({ cmd: 'busy', key: m.key }), budget: { ms: 8000 }, extra: c.r.extra, longer: c.r.longer, again: !!q, giveUp: !!c.r.max && !!c.S, word: { orbits: jum && (() => orbits(c.P, so)), ok: (md, pos) => starts(pos).some((s) => !ph0 || ph0.value(s.cont) >= 0), solve: (md, list) => best(c, [].concat(...list.map((e, i) => starts(e.pos, i, e.pre.length))), q) } });
  let res = q && c.four === m.state ? null : way(!q && !c.r.four && m.hist);
  if (c.r.four && !(res && res.plan)) { res = four(c, m, q); c.last = { four: true }; if (!q && m.hist && !res.plan) res = way(m.hist); } else if (!q) c.ax = null;          // (its tables have 100 MB; the turns of the player are the last reserve)
  if (res && res.two) c.last = { two: true, optimal: true };          // (the exact two-sided search of the small cuboids)
  if (res && res.how) c.last = Object.assign({}, c.last, { how: res.how, k: res.k, pre: res.pre });
  return { result: res, n: res && res.plan ? res.plan.filter((x, i) => !i || res.plan[i - 1].p !== x.p).length : Infinity };
}
onmessage = function (ev) {
  const m = ev.data, me = ++job, send = (x, t0) => { delete x.n; postMessage(Object.assign({ cmd: 'solved', id: m.id, key: m.key, info: cur.last, ms: Math.round(performance.now() - t0) }, x)); };
  try {
    if (m.cmd === 'init') { const c = init(m); postMessage({ cmd: 'ready', key: m.key, ms: c.ms, bytes: [c].concat(c.sub).reduce((a, u) => a + (u.bm || u.S || u.h).bytes(), 0), wasm: c.bm ? c.bm.kind !== 'js' : (c.S || c.h).K.wasm, beam: c.bm && c.bm.kind }); for (const x of c.alt) if (x.r.early) x.S.ph.forEach((_, i) => setTimeout(() => { if (cur === c) x.S.build(i); }, 0)); return; }          // (early: the tables of the second chain are built at once, phase by phase; a question that comes meanwhile goes in between)
    if (m.cmd !== 'solve' || !cur || cur.key !== m.key) return;
    part = less(cur, m); const c = cur, t0 = performance.now(), a = answer(cur, m), l = cur.last, ms = cur.r.better === undefined ? 4000 : cur.r.better; let n = a.n; send(a, t0);
    if (m.ahead && m.state && c.hm) setTimeout(() => { if (me === job) HWAYS.warm(c.hm, () => orbits(c.P, { goals: c.r.goals, frames: c.r.frames !== false })); }, 6000);          // (the player still looks at the puzzle: the tables for states that are jumbled by hand)
    if (m.ahead && ms && n > 1 && n < Infinity && !(l && l.optimal)) setTimeout(() => {          // (a message that has come in the meantime goes first)
      if (me !== job) return; const t1 = performance.now(), q = { ms: ms, max: ms, quit: undefined, limit: m.cols || !l ? undefined : l.len }, w = c.bm || c.h || (c.more.length ? null : c.S), it = !m.cols && w && w.steps && c.asked ? w.steps(c.asked, c.bm ? Object.assign({}, c.r.bopt, q) : q) : null;
      const end = () => { try { const b = answer(c, m, q); if (b.n < n) { n = b.n; b.better = true; send(b, t1); } } catch (e) { /* the first plan stays */ } }; if (!it) { q.ms = q.max = Math.min(ms, 1000) / (m.cols ? m.cols.length : 1); end(); return; } let got = null;          // (a search in one piece is short: a new question waits for its end)
      // a search that can go in steps (nested search) leaves the worker free for a new question every 40 ms and ends when there is one; every better plan is sent at once
      const go = () => { if (me !== job) return; const t = performance.now(); let r; try { do r = it.next(); while (!r.done && performance.now() - t < 40); } catch (e) { return; } if (r.value && r.value !== got && !(got && r.value.len >= got.len)) { got = q.found = r.value; end(); } if (!r.done) setTimeout(go, 0); }; go();
    }, 30);
  } catch (e) { postMessage({ cmd: 'error', id: m.id, key: m.key, error: String(e && e.message || e) }); }
};
