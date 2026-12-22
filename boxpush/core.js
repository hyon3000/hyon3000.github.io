// Box Push - rules, level generator and solver (no DOM: used by game.js and tested headless).
//   level = { w, h, wall: [0/1 per cell], goals: [cell], boxes: [cell], player: cell, solution: 'UDLR...' }     cell = y * w + x
//   Levels are made backwards: boxes start on the goals and are pulled around by random legal pulls, so every generated level can be solved
//   (level.solution is the reverse of those pulls; the A* solver below usually finds a much shorter one).
function boxPushCore(root) {          // (also serialised into the workers by engine.js: must stay self-contained)
  'use strict';
  var DX = [0, 0, -1, 1, 0, 0], DY = [-1, 1, 0, 0, 0, 0], DZ = [0, 0, 0, 0, 1, -1], DL = 'UDLRFB';      // U/D = y-/y+, L/R = x-/x+, F/B = z+/z- (3D levels only)
  function ND(L) { return L.d > 1 ? 6 : 4; }
  function NC(L) { return L.w * L.h * (L.d || 1); }

  function rng(seed) {
    var a = seed | 0;
    return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function nb(L, c, d) {                     // neighbour cell in direction d, -1 outside
    var x = c % L.w + DX[d], y = (((c / L.w) | 0) % L.h) + DY[d], z = ((c / (L.w * L.h)) | 0) + DZ[d];
    return (x < 0 || y < 0 || z < 0 || x >= L.w || y >= L.h || z >= (L.d || 1)) ? -1 : (z * L.h + y) * L.w + x;
  }
  function isFloor(L, c) { return c >= 0 && !L.wall[c]; }

  // cells the player can reach (boxes block); returns Uint8Array
  function reach(L, boxes, player) {
    var seen = new Uint8Array(NC(L)), bx = new Uint8Array(NC(L)), q = [player], i, d, n;
    for (i = 0; i < boxes.length; i++) bx[boxes[i]] = 1;
    seen[player] = 1;
    for (i = 0; i < q.length; i++) for (d = 0; d < ND(L); d++) { n = nb(L, q[i], d); if (n >= 0 && !L.wall[n] && !bx[n] && !seen[n]) { seen[n] = 1; q.push(n); } }
    return seen;
  }
  // shortest walk (letters) from a to b without pushing; null if none
  function walk(L, boxes, a, b) {
    if (a === b) return '';
    var prev = new Int32Array(NC(L)).fill(-2), bx = new Uint8Array(NC(L)), q = [a], i, d, n;
    for (i = 0; i < boxes.length; i++) bx[boxes[i]] = 1;
    prev[a] = -1;
    for (i = 0; i < q.length; i++) {
      for (d = 0; d < ND(L); d++) {
        n = nb(L, q[i], d);
        if (n < 0 || L.wall[n] || bx[n] || prev[n] !== -2) continue;
        prev[n] = q[i] * 8 + d; q.push(n);
        if (n === b) { var s = ''; while (prev[n] >= 0) { s = DL[prev[n] & 7] + s; n = prev[n] >> 3; } return s; }
      }
    }
    return null;
  }

  /* ---------- play state ---------- */
  function newPlay(L) { return { L: L, boxes: L.boxes.slice(), player: L.player, moves: 0, pushes: 0, hist: [] }; }
  function boxAt(P, c) { return P.boxes.indexOf(c); }
  function move(P, d) {                       // returns 0 (blocked), 1 (walked), 2 (pushed)
    var L = P.L, np = nb(L, P.player, d);
    if (!isFloor(L, np)) return 0;
    var bi = boxAt(P, np);
    if (bi >= 0) {
      var nn = nb(L, np, d);
      if (!isFloor(L, nn) || boxAt(P, nn) >= 0) return 0;
      P.boxes[bi] = nn; P.pushes++;
      P.hist.push({ d: d, box: bi });
    } else P.hist.push({ d: d, box: -1 });
    P.player = np; P.moves++;
    return bi >= 0 ? 2 : 1;
  }
  function undo(P) {
    var h = P.hist.pop(); if (!h) return false;
    var L = P.L, back = nb(L, P.player, h.d ^ 1);
    if (h.box >= 0) { P.boxes[h.box] = nb(L, P.player, h.d); P.pushes--; }
    P.player = back; P.moves--;
    return true;
  }
  function solved(P) { for (var i = 0; i < P.boxes.length; i++) if (P.L.goals.indexOf(P.boxes[i]) < 0) return false; return true; }

  /* ---------- generator ---------- */
  function gen(seed, w, h, nBoxes, density, dd) {
    var R = rng(seed), tries = 0;
    dd = dd || 1;
    for (;;) {
      var L = tryGen(R, w, h, nBoxes, density, dd);
      if (L && (L.pushes >= nBoxes * 4 || tries > 40)) return L;
      if (++tries > 80) { w++; h++; if (dd > 1) dd++; tries = 0; }          // (a board too small for that many boxes: grow it)
    }
  }
  function tryGen(R, w, h, nBoxes, density, dd) {
    var L = { w: w, h: h, d: dd, wall: new Array(w * h * dd).fill(0), goals: [], boxes: [], player: 0, solution: '' }, i, c, NN = w * h * dd;
    for (i = 0; i < NN; i++) { var x = i % w, y = ((i / w) | 0) % h; if ((dd === 1 && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) || R() < density) L.wall[i] = 1; }
    // keep one connected floor region (the biggest); fill the rest
    var seen = new Int32Array(NN).fill(-1), best = -1, bestN = 0, reg = 0, cnt = [];
    for (i = 0; i < NN; i++) {
      if (L.wall[i] || seen[i] >= 0) continue;
      var q = [i], k; seen[i] = reg;
      for (k = 0; k < q.length; k++) for (var d = 0; d < ND(L); d++) { var n = nb(L, q[k], d); if (n >= 0 && !L.wall[n] && seen[n] < 0) { seen[n] = reg; q.push(n); } }
      cnt[reg] = q.length; if (q.length > bestN) { bestN = q.length; best = reg; } reg++;
    }
    var floor = [];
    for (i = 0; i < NN; i++) { if (!L.wall[i] && seen[i] !== best) L.wall[i] = 1; if (!L.wall[i]) floor.push(i); }
    if (floor.length < nBoxes * 5 + 6) return null;
    // goals / boxes
    var pool = floor.slice(), goals = [];
    for (i = 0; i < nBoxes; i++) goals.push(pool.splice((R() * pool.length) | 0, 1)[0]);
    L.goals = goals.slice(); L.boxes = goals.slice();
    var player = pool[(R() * pool.length) | 0], pulls = [], P = { L: L, boxes: L.boxes, player: player };
    var want = nBoxes * 24 + w * 3, att = 0, lastBox = -1;
    while (pulls.length < want && att++ < want * 6) {
      var rc = reach(L, P.boxes, P.player), cand = [];
      for (var bi = 0; bi < P.boxes.length; bi++) for (d = 0; d < ND(L); d++) {
        var cb = P.boxes[bi], qq = nb(L, cb, d ^ 1), q2 = qq >= 0 ? nb(L, qq, d ^ 1) : -1;     // player stands at qq (behind the box), steps back to q2 dragging the box to qq
        if (qq >= 0 && q2 >= 0 && rc[qq] && isFloor(L, q2) && P.boxes.indexOf(q2) < 0) cand.push([bi, d, qq, q2]);
      }
      if (!cand.length) break;
      var pick = cand[(R() * cand.length) | 0];
      if (lastBox >= 0 && R() < 0.5) { var same = cand.filter(function (z) { return z[0] === lastBox; }); if (same.length) pick = same[(R() * same.length) | 0]; }
      P.boxes[pick[0]] = pick[2]; P.player = pick[3]; lastBox = pick[0];
      pulls.push([pick[3], pick[1]]);           // forward: stand at q2, push in direction d
    }
    var off = 0; for (i = 0; i < P.boxes.length; i++) if (L.goals.indexOf(P.boxes[i]) < 0) off++;
    if (off < Math.max(1, Math.ceil(nBoxes * 0.6))) return null;
    L.boxes = P.boxes.slice(); L.player = P.player; L.pushes = pulls.length;
    // forward solution: undo the pulls from the last one
    var F = newPlay(L), sol = '';
    for (i = pulls.length - 1; i >= 0; i--) {
      var wk = walk(L, F.boxes, F.player, pulls[i][0]);
      if (wk === null) return null;
      sol += wk; for (var z = 0; z < wk.length; z++) move(F, DL.indexOf(wk[z]));
      sol += DL[pulls[i][1]]; move(F, pulls[i][1]);
    }
    if (!solved(F)) return null;
    L.solution = sol;
    return L;
  }

  /* ---------- solver (A* over pushes) ---------- */
  function deadTable(L) {                     // push distance of a box on each cell to the nearest goal (-1: cannot reach any goal)
    var dist = new Int32Array(NC(L)).fill(-1), q = [], i, d;
    for (i = 0; i < L.goals.length; i++) { dist[L.goals[i]] = 0; q.push(L.goals[i]); }
    for (i = 0; i < q.length; i++) for (d = 0; d < ND(L); d++) {
      var prev = nb(L, q[i], d ^ 1), stand = prev >= 0 ? nb(L, prev, d ^ 1) : -1;      // a box at prev pushed in direction d lands on q[i]
      if (prev >= 0 && stand >= 0 && !L.wall[prev] && !L.wall[stand] && dist[prev] < 0) { dist[prev] = dist[q[i]] + 1; q.push(prev); }
    }
    return dist;
  }
  function frozen(L, bx, c) {                 // a 2x2 block of walls / boxes around c that is not all goals (2D levels only)
    if (L.d > 1) return false;
    var x = c % L.w, y = (c / L.w) | 0, sx, sy;
    function blocked(xx, yy) { if (xx < 0 || yy < 0 || xx >= L.w || yy >= L.h) return true; var k = yy * L.w + xx; return L.wall[k] || bx[k]; }
    for (sx = -1; sx <= 1; sx += 2) for (sy = -1; sy <= 1; sy += 2) {
      if (blocked(x + sx, y) && blocked(x, y + sy) && blocked(x + sx, y + sy)) {
        var cells = [c, y * L.w + x + sx, (y + sy) * L.w + x, (y + sy) * L.w + x + sx], allGoal = true;
        for (var i = 0; i < 4; i++) { var k = cells[i]; if (k >= 0 && k < L.w * L.h && !L.wall[k] && L.goals.indexOf(k) < 0) allGoal = false; }
        if (!allGoal) return true;
      }
    }
    return false;
  }
  // the search itself; returns the pushes as [stand, direction] pairs, or null. wasm-src/solver.c is its WASM twin: keep them in step.
  function searchJS(L, boxes0, player0, limitMs, maxExp) {
    var dist = deadTable(L), t0 = Date.now(), n = NC(L);
    function hOf(boxes) { var s = 0; for (var i = 0; i < boxes.length; i++) { var d = dist[boxes[i]]; if (d < 0) return -1; s += d; } return s; }
    var h0 = hOf(boxes0); if (h0 < 0) return null;
    var nodes = [], heap = [], seen = Object.create(null);
    function key(boxes, rc) { var m = 0; while (!rc[m]) m++; return boxes.slice().sort(function (a, b) { return a - b; }).join(',') + '|' + m; }
    function push(i) { heap.push(i); var k = heap.length - 1; while (k > 0) { var p = (k - 1) >> 1; if (nodes[heap[p]].f <= nodes[heap[k]].f) break; var t = heap[p]; heap[p] = heap[k]; heap[k] = t; k = p; } }
    function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var k = 0; for (;;) { var l = 2 * k + 1, r = l + 1, m = k; if (l < heap.length && nodes[heap[l]].f < nodes[heap[m]].f) m = l; if (r < heap.length && nodes[heap[r]].f < nodes[heap[m]].f) m = r; if (m === k) break; var t = heap[m]; heap[m] = heap[k]; heap[k] = t; k = m; } } return top; }
    var rc0 = reach(L, boxes0, player0);
    nodes.push({ boxes: boxes0.slice(), player: player0, g: 0, f: 1.6 * h0, parent: -1, stand: -1, dir: 0 }); seen[key(boxes0, rc0)] = 1; push(0);
    var exp = 0, goalNode = -1;
    while (heap.length) {
      if (++exp > maxExp) { solve.expanded = exp - 1; return null; }
      if ((exp & 255) === 0 && Date.now() - t0 > limitMs) { solve.expanded = exp; return null; }
      var ci = pop(), nd = nodes[ci], h = hOf(nd.boxes);
      if (h === 0) { goalNode = ci; break; }
      var rc = reach(L, nd.boxes, nd.player), bxset = new Uint8Array(n), i, d;
      for (i = 0; i < nd.boxes.length; i++) bxset[nd.boxes[i]] = 1;
      for (i = 0; i < nd.boxes.length; i++) for (d = 0; d < ND(L); d++) {
        var b = nd.boxes[i], stand = nb(L, b, d ^ 1), dest = nb(L, b, d);
        if (stand < 0 || dest < 0 || !rc[stand] || L.wall[dest] || bxset[dest] || dist[dest] < 0) continue;
        bxset[b] = 0; bxset[dest] = 1;
        var bad = frozen(L, bxset, dest);
        bxset[b] = 1; bxset[dest] = 0;
        if (bad) continue;
        var nbx = nd.boxes.slice(); nbx[i] = dest;
        var nrc = reach(L, nbx, b), kk = key(nbx, nrc);
        if (seen[kk]) continue; seen[kk] = 1;
        var hh = hOf(nbx);
        nodes.push({ boxes: nbx, player: b, g: nd.g + 1, f: nd.g + 1 + 1.6 * hh, parent: ci, stand: stand, dir: d });
        push(nodes.length - 1);
      }
    }
    solve.expanded = exp;
    if (goalNode < 0) return null;
    var chain = []; for (var k = goalNode; nodes[k].parent >= 0; k = nodes[k].parent) chain.push([nodes[k].stand, nodes[k].dir]);
    return chain.reverse();
  }

  /* ---------- WASM search; the JS one above takes over whenever this cannot run ---------- */
  var wasm = null;
  function initWasm(b64) {
    try {
      var s = atob(b64), bytes = new Uint8Array(s.length), env = { env: { now: Date.now } };
      for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      try { wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), env).exports; }
      catch (e) { WebAssembly.instantiate(bytes, env).then(function (r) { wasm = r.instance.exports; }, function () {}); }     // (some browsers only compile asynchronously on the page)
    } catch (e) {}
  }
  function searchWasm(L, boxes0, player0, limitMs, maxExp) {       // undefined: not handled here
    var n = NC(L), goals = L.goals, nb = boxes0.length, i;
    function inside(c) { return c >= 0 && c < n; }
    if (!wasm || n > 2048 || nb > 64 || goals.length > 2048 || !inside(player0) || !boxes0.every(inside) || !goals.every(inside)) return undefined;
    var inp = new Int32Array(wasm.memory.buffer, wasm.input(), n + goals.length + nb);
    for (i = 0; i < n; i++) inp[i] = L.wall[i] ? 1 : 0;
    inp.set(goals, n); inp.set(boxes0, n + goals.length);
    var len = wasm.solve(L.w, L.h, L.d || 1, goals.length, nb, player0, limitMs === undefined ? Infinity : limitMs, maxExp === undefined ? Infinity : maxExp);
    solve.expanded = wasm.expanded();
    if (len < 0) return null;
    var out = new Int32Array(wasm.memory.buffer, wasm.output(), 2 * len), chain = [];
    for (i = 0; i < len; i++) chain.push([out[2 * i], out[2 * i + 1]]);
    return chain;
  }

  // shortest solution found as 'UDLR...' (null: none, or the time / expansion budget ran out)
  function solve(L, boxes0, player0, limitMs, maxExp) {
    var chain;
    try { chain = searchWasm(L, boxes0, player0, limitMs, maxExp); } catch (e) { wasm = null; }
    if (chain === undefined) chain = searchJS(L, boxes0, player0, limitMs, maxExp);
    if (!chain) return null;
    var cur = { L: L, boxes: boxes0.slice(), player: player0, hist: [], moves: 0, pushes: 0 }, out = '';
    for (var j = 0; j < chain.length; j++) {
      var wk = walk(L, cur.boxes, cur.player, chain[j][0]), dir = chain[j][1];
      if (wk === null) return null;
      out += wk + DL[dir];
      for (var z = 0; z < wk.length; z++) move(cur, DL.indexOf(wk[z]));
      move(cur, dir);
    }
    return out;
  }

  /* ---------- levels ---------- */
  function params(lv) { var size = Math.min(12, 7 + Math.floor((lv - 1) / 3)), boxes = Math.min(9, 1 + Math.floor((lv - 1) / 2)); return { w: size, h: size, boxes: boxes, density: Math.min(0.2, 0.08 + lv * 0.005) }; }
  function params3(lv) { var z = Math.min(7, 4 + Math.floor((lv - 1) / 4)); return { w: z, h: z, d: Math.min(6, 3 + Math.floor((lv - 1) / 5)), boxes: Math.min(5, 1 + Math.floor((lv - 1) / 3)), density: 0.07 }; }
  // how long the solver may work on one candidate. Counted in expansions, not milliseconds: with a clock the level behind a number
  // depended on how fast and how busy the machine was. The values are what the earlier 250 ms limit reached in Firefox.
  var GEN_2D = 5000, GEN_3D = 1200, TRIES = 40;
  function seed(lv, variant, is3d) { return (lv * 7919 + 13 + (variant || 0) * 104729 + (is3d ? 5 : 0)) | 0; }
  function generate(lv, variant, is3d, a) {
    var p = is3d ? params3(lv) : params(lv);
    return gen((seed(lv, variant, is3d) + a * 977) | 0, p.w, p.h, p.boxes, p.density, is3d ? p.d : 1);
  }
  // candidate a of a level, with the solver's solution; null if the solver gives up on it
  function candidate(lv, variant, is3d, a) {
    var L = generate(lv, variant, is3d, a), sol = solve(L, L.boxes, L.player, Infinity, is3d ? GEN_3D : GEN_2D);
    if (!sol) return null;
    var P = newPlay(L); for (var i = 0; i < sol.length; i++) move(P, DL.indexOf(sol[i]));
    L.solution = sol; L.minPushes = P.pushes;
    return L;
  }
  // feed the candidates in order; add() returns true as soon as one needs enough pushes
  function picker(lv, variant, is3d) {
    var p = is3d ? params3(lv) : params(lv), want = is3d ? 3 + 2 * p.boxes : 4 + 3 * p.boxes, best = null;
    return {
      add: function (L) { if (L && (!best || L.minPushes > best.minPushes)) best = L; return !!best && best.minPushes >= want; },
      level: function () { return best || generate(lv, variant, is3d, 0); }
    };
  }
  function level(lv, variant, is3d) {
    var pick = picker(lv, variant, is3d);
    for (var a = 0; a < TRIES; a++) if (pick.add(candidate(lv, variant, is3d, a))) break;
    return pick.level();
  }

  root.BoxPush = { DL: DL, ND: ND, NC: NC, nb: nb, newPlay: newPlay, move: move, undo: undo, solved: solved, gen: gen, solve: solve, walk: walk, reach: reach,
    params: params, params3: params3, level: level, candidate: candidate, picker: picker, TRIES: TRIES, initWasm: initWasm,
    source: '(' + boxPushCore + ')(self);' };
  if (root.BOXPUSH_WASM_B64) initWasm(root.BOXPUSH_WASM_B64);
}
boxPushCore(typeof self !== 'undefined' ? self : this);
