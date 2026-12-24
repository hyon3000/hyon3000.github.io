// Cube - the puzzles of the piece engine whose layers are those of a 3x3x3: axis cube, mixup cube, tetrahedron cut along the edges of a cube (global RBC3H).  From the poses of the pieces (never from the turns made) to starts for cube3-core.js, and from its answer
// to a plan for the page.  Runs in cube3-worker.js or in node; needs heli-core.js, heli-solve-star-core.js, cube3-core.js and, for the mixup cube, cube3-mix.js.
// Layers can stand at 45 degrees, but only layers of one axis at a time (all others are blocked then, whatever was turned before), so the way back to a cube is known without a search: each of them to one of its four
// straight positions.  The axis cube is then a 3x3x3 whose centres show how they are turned; it looks solved in only some of the 24 positions of the whole cube.  On the mixup cube a middle layer at 45 degrees is not
// crooked: it blocks nothing, centres and edges have changed places; cube3-mix.js finds the ways to a state of the 3x3x3.
(function (root) {
  'use strict';
  const H = root.HELI, E = Math.PI / 4, STRAIGHT = [1, 3, 5, 7];
  const turn = (b, e) => ({ p: 3 * Math.floor(b / 3) + 2 - b % 3, a: H.normAng(e * E) });          // band of cube3-core.js, eighths of a turn -> turn of the engine
  const whole = (R) => R.every((x) => Math.abs(x - Math.round(x)) < 1e-3);
  // home cells of the pieces of an n x n x n: [layer along x, y, z], 0 = the negative side
  function cellsOf(S, n) { const c = S.pieces.map(() => [0, 0, 0]); for (let p = 0; p < 3 * n; p++) H.members(S, p).forEach((i) => { c[i][Math.floor(p / n)] = p % n; }); return c; }
  // the rotations of the whole puzzle that look solved
  function endsOf(shape, n) {
    const ends = []; [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].forEach((q, k) => { for (let g = 0; g < 8; g++) { const s = [0, 1, 2].map((i) => (g >> i & 1 ? -1 : 1)), M = [0, 0, 0, 0, 0, 0, 0, 0, 0]; q.forEach((j, i) => { M[i * 3 + j] = s[i]; }); if (s[0] * s[1] * s[2] !== ([1, 2, 5].indexOf(k) < 0 ? 1 : -1)) continue; const C = H.create(n, shape); C.pieces.forEach((pc, i) => { pc.R = M.slice(); H._refresh(C, i); }); if (H.isSolved(C)) ends.push(M); } }); return ends;
  }
  // crooked layers straight again, every way: [{ pre: turns, g: their number, S: the state after them }, ...]   (counts(i): the pieces that show whether a layer is crooked, default all)
  function straight(shape, n, st, counts) {
    const S = root.HSTAR.loadState(shape, n, st), back = []; let pres = [[]];
    for (let p = 0; p < 3 * n; p++) { const m = H.members(S, p); if (m && m.some((i) => (!counts || counts(i)) && !whole(S.pieces[i].R))) pres = [].concat(...pres.map((l) => STRAIGHT.map((e) => l.concat({ p: p, a: H.normAng(e * E) })))); }
    pres.forEach((l) => { const T = l.length ? root.HSTAR.loadState(shape, n, st) : S; if (l.every((m) => H.apply(T, m))) back.push({ pre: l, g: l.length, S: T }); }); return back;
  }
  // Tetrahedron with two cuts per axis (tetra, n = 3: planes +x, -x, +y, ...): the six outer layers of a 3x3x3, and nothing ever jams.  All six centres show how they are turned; the twist of the four corners with one sticker does
  // not show, and the three edges of a face look alike: 17496 states look solved
  function tetra() {
    const S = H.create(3, 'tetra'), cells = S.pieces.map((p) => [0, 0, 0]), C3 = root.RBC3, key = root.HSTAR.keyOfPoly, I = S.pieces.map(() => [1, 0, 0, 0, 1, 0, 0, 0, 1]), turn = (b, t) => ({ p: 2 * Math.floor(b / 3) + (b % 3 ? 1 : 0), a: H.normAng((b % 3 ? -t : t) * Math.PI / 2) }); S.cfg.planes.forEach((q, p) => H.members(S, p).forEach((i) => { cells[i][q.ax] = q.sg; }));
    const look = S.pieces.map((p) => new Map(p.W.map((w, k) => [key(w), p.home[k].tag]))), at = (R, c) => [0, 3, 6].map((r) => R[r] * c[0] + R[r + 1] * c[1] + R[r + 2] * c[2] + 0).join(), fits = S.pieces.map((p, i) => C3._.ROTS.map((R) => { p.R = R.slice(); H._refresh(S, i); const j = cells.findIndex((c) => c.join() === at(R, cells[i])); return j >= 0 && p.W.every((w, k) => look[j].get(key(w)) === p.home[k].tag) && { j: j, R: R }; }).filter((x) => x));          // [{ the place j that the piece i can take unseen, turned by R }, ...]
    const parts = [3, 2].map((z) => { const l = cells.map((_, i) => i).filter((i) => cells[i].filter((x) => x).length === z), r = [], R = I.slice(), used = new Set(); (function rec(k) { if (k === l.length) { const q = C3.parse(C3.pose(cells, R).s); if (q) r.push(q); return; } for (const f of fits[l[k]]) if (!used.has(f.j)) { used.add(f.j); R[l[k]] = f.R; rec(k + 1); used.delete(f.j); } })(0); return r; });          // corners alone, edges alone (parse leaves out what no turns can make), then every pair
    const hidden = [].concat(...parts[0].map((c) => parts[1].map((e) => ({ cp: c.cp, co: c.co, ep: e.ep, eo: e.eo }))));
    return { cells: cells, opts: { slices: false, centres: [1, 1, 1, 1, 1, 1], hidden: hidden }, starts: (st) => [C3.pose(cells, st.R)], plan: (st, l, r) => root.HSTAR.replay('tetra', 3, st, r.moves.map((q) => turn(q[0], q[1]))) };
  }
  function form(shape) {
    if (shape === 'tetra') return tetra(); const S0 = H.create(3, shape), mix = shape === 'cubemix', cells = cellsOf(S0, 3).map((c) => c.map((x) => x - 1));
    const corner = cells.map((c) => c.every((x) => x)), at = mix ? root.RBMIX.cells.map((c) => cells.findIndex((v) => v.every((x, a) => x === c[a]))) : null;
    const ends = endsOf(shape, 3);          // (24: any)
    const opts = { slices: true, home: ends.length < 24 ? ends : undefined, centres: mix ? undefined : [1, 1, 1, 1, 1, 1] };
    // state { R, T, ang } -> [{ s, tw, g, pre: turns of the engine that lead there }, ...]
    function starts(st) {
      const back = straight(shape, 3, st, mix && ((i) => corner[i])).map((b) => ({ pre: b.pre, g: b.g, rots: b.S.pieces.map((pc) => pc.R) }));
      if (!mix) return back.filter((b) => b.rots.every(whole)).map((b) => Object.assign({ g: b.g, pre: b.pre }, root.RBC3.pose(cells, b.rots))).filter((x) => x.s);
      const l = []; (root.RBMIX.ways(back.map((b) => ({ g: b.g, rots: at.map((i) => b.rots[i]) })), 600, 120) || []).forEach((w) => { const q = root.RBC3.pose(root.RBMIX.cells, w.rots); if (q) l.push({ s: q.s, g: back[w.i].g + w.w.length, pre: back[w.i].pre.concat(w.w.map((x) => turn(x[0], x[1]))) }); });
      return l;
    }
    // the answer of RBC3.best for these starts -> { plan, sigs } | { error }
    const plan = (st, list, r) => root.HSTAR.replay(shape, 3, st, list[r.i].pre.concat(r.moves.map((q) => turn(q[0], 2 * q[1]))));
    return { starts: starts, plan: plan, opts: opts, cells: cells };
  }
  root.RBC3H = { form: form, cellsOf: cellsOf, endsOf: endsOf, straight: straight, whole: whole };
})(typeof window !== 'undefined' ? window : globalThis);
