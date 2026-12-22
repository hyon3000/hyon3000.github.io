// Janggi search worker: iterative-deepening alpha-beta (transposition table, killer / history ordering, quiescence on captures, check extension).
//   in : { id, rows, turn, moves: [int], ms, maxDepth, noise }      rows/turn = the start position (see janggi-core.js), moves = moves played since
//   out: { id, type: 'move', m, depth, nodes, eval, ms }
//   maxNodes (optional, 0 = no limit; the page sends it for the Normal level): stop the iterative deepening after that many nodes.
// The search runs in WebAssembly (janggi-wasm.js, built from wasm/janggi_core.c) with identical results; the JavaScript search
// below is its reference and takes over silently if the module is missing, fails to start or traps.
importScripts('../../janggi-core.js');
var J = self.Janggi, PASS = J.PASS, MATE = 30000, MAXPLY = 64;
var P = new J.Position();
var TTN = 1 << 20, ttK, ttM, ttS, ttD, ttF;                           // allocated only if the JavaScript search is used
var bufs = [], scs = [], killer = [], hist = new Int32Array(8192);
for (var i = 0; i < MAXPLY + 8; i++) { bufs.push(new Int32Array(256)); scs.push(new Int32Array(256)); killer.push([0, 0]); }
var nodes = 0, stopAt = 0, stopped = false, maxNodes = 0;
var VAL = J.BASE;

function order(buf, sc, n, ttMove, ply) {
  var b = P.b;
  for (var i = 0; i < n; i++) {
    var m = buf[i], s;
    if (m === ttMove) s = 1e7;
    else {
      var v = b[m >> 7];
      if (v) s = 1e6 + VAL[v & 7] * 16 - VAL[b[m & 127] & 7] / 8 + ((v & 7) === 1 ? 1e5 : 0);
      else if (m === killer[ply][0]) s = 9e5;
      else if (m === killer[ply][1]) s = 8e5;
      else s = hist[(b[m & 127] << 7 | (m >> 7)) & 8191];
    }
    sc[i] = s;
  }
}
function pick(buf, sc, n, i) {
  var bi = i, bs = sc[i];
  for (var j = i + 1; j < n; j++) if (sc[j] > bs) { bs = sc[j]; bi = j; }
  if (bi !== i) { var t = buf[i]; buf[i] = buf[bi]; buf[bi] = t; t = sc[i]; sc[i] = sc[bi]; sc[bi] = t; }
  return buf[i];
}
function tick() {
  if (++nodes >= maxNodes && maxNodes) stopped = true;
  if ((nodes & 2047) === 0 && Date.now() > stopAt) stopped = true;
  return stopped;
}

function qsearch(alpha, beta, ply, qd) {
  if (tick()) return 0;
  var me = P.turn, chk = P.inCheck(me), best;
  if (chk && qd < 4) best = -MATE + ply;
  else {
    best = P.evalStm();
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
    chk = false;
  }
  if (ply >= MAXPLY) return P.evalStm();
  var buf = bufs[ply], sc = scs[ply], n = P.gen(buf, !chk), k;
  order(buf, sc, n, 0, ply);
  for (var i = 0; i < n; i++) {
    var m = pick(buf, sc, n, i);
    P.make(m);
    if (J.attacked(P.b, P.king[me], 3 - me)) { P.unmake(); continue; }
    var s = -qsearch(-beta, -alpha, ply + 1, qd + 1);
    P.unmake();
    if (stopped) return 0;
    if (s > best) { best = s; if (s > alpha) { alpha = s; if (s >= beta) break; } }
  }
  return best;
}

function search(depth, alpha, beta, ply, root) {
  if (tick()) return 0;
  if (ply > 0) {
    if (P.clock >= J.CLOCK_LIMIT) return 0;
    if (P.clock >= 4 && P.repCount() >= 2) return 0;
  }
  var me = P.turn, chk = P.inCheck(me);
  if (chk && ply < MAXPLY - 8) depth++;
  if (depth <= 0 || ply >= MAXPLY) return qsearch(alpha, beta, ply, 0);
  var a0 = alpha, idx = P.h1 & (TTN - 1), ttMove = 0;
  if (ttK[idx] === P.h2) {
    ttMove = ttM[idx];
    if (ttD[idx] >= depth && ply > 0) {
      var ts = ttS[idx], f = ttF[idx];
      if (ts > MATE - 200) ts -= ply; else if (ts < -MATE + 200) ts += ply;
      if (f === 0 || (f === 1 && ts >= beta) || (f === 2 && ts <= alpha)) return ts;
    }
  }
  var buf = bufs[ply], sc = scs[ply], n = P.gen(buf, false), legal = 0, best = -MATE - 1, bestM = 0, i;
  order(buf, sc, n, ttMove, ply);
  for (i = 0; i < n; i++) {
    var m = pick(buf, sc, n, i);
    P.make(m);
    if (J.attacked(P.b, P.king[me], 3 - me)) { P.unmake(); continue; }
    legal++;
    var s;
    if (legal === 1) s = -search(depth - 1, -beta, -alpha, ply + 1, false);
    else {
      s = -search(depth - 1, -alpha - 1, -alpha, ply + 1, false);
      if (s > alpha && s < beta && !stopped) s = -search(depth - 1, -beta, -alpha, ply + 1, false);
    }
    P.unmake();
    if (stopped) return 0;
    if (s > best) {
      best = s; bestM = m;
      if (s > alpha) {
        alpha = s;
        if (root) rootBest = m, rootScore = s;
        if (s >= beta) {
          if (!P.b[m >> 7]) { if (killer[ply][0] !== m) { killer[ply][1] = killer[ply][0]; killer[ply][0] = m; } hist[(P.b[m & 127] << 7 | (m >> 7)) & 8191] += depth * depth; }
          break;
        }
      }
    }
  }
  if (!legal) {
    if (chk) best = -MATE + ply;
    else if (P.n > 0 && P.stM[P.n - 1] === PASS) best = 0;                // two passes in a row
    else { P.make(PASS); best = -search(depth - 1, -beta, -alpha, ply + 1, false); P.unmake(); if (stopped) return 0; }
  }
  var fl = best >= beta ? 1 : (best > a0 ? 0 : 2), st = best;
  if (st > MATE - 200) st += ply; else if (st < -MATE + 200) st -= ply;
  ttK[idx] = P.h2; ttM[idx] = bestM; ttS[idx] = st; ttD[idx] = Math.min(depth, 100); ttF[idx] = fl;
  return best;
}
var rootBest = 0, rootScore = 0;

/* ---------- the two search cores behind think(): same calls, same results ---------- */
var JSCORE = {
  reset: function (until) {
    if (!ttK) { ttK = new Int32Array(TTN); ttM = new Int16Array(TTN); ttS = new Int16Array(TTN); ttD = new Int8Array(TTN); ttF = new Int8Array(TTN); }
    ttK.fill(0); ttD.fill(0); hist.fill(0);
    for (var i = 0; i < killer.length; i++) killer[i] = [0, 0];
    nodes = 0; stopped = false; maxNodes = 0; stopAt = until;
  },
  limit: function (until, cap) { stopAt = until; maxNodes = cap; },
  make: function (m) { P.make(m); }, unmake: function () { P.unmake(); },
  search: function (depth, alpha, beta, ply, root) { return search(depth, alpha, beta, ply, root); },
  clearRootBest: function () { rootBest = 0; }, rootBest: function () { return rootBest; },
  nodes: function () { return nodes; }, stopped: function () { return stopped; }
};

function wasmCore() {
  importScripts('janggi-wasm.js');
  var bin = atob(self.JANGGI_WASM_B64), bytes = new Uint8Array(bin.length), i;
  for (i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  var X = new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { now: Date.now } }).exports, T = J.tables;
  // copy the rule tables of janggi-core.js into the module (order of tbl() in wasm/janggi_core.c)
  var mem = X.memory.buffer;
  function view(C, id, len) { return new C(mem, X.tbl(id), len); }
  var listN = view(Int8Array, 0, 9 * 90), listV = view(Int8Array, 1, 9 * 90 * 32);
  [T.padj, T.horse, T.ele, T.sold[1], T.sold[2], T.hatt, T.eatt, T.patt[1], T.patt[2]].forEach(function (list, k) {
    for (var q = 0; q < 90; q++) {
      if (list[q].length > 32) throw new Error('table');
      listN[k * 90 + q] = list[q].length; listV.set(list[q], (k * 90 + q) * 32);
    }
  });
  var rayN = view(Int8Array, 2, 90), rayLen = view(Int8Array, 3, 90 * 8), rayVert = view(Int8Array, 4, 90 * 8), raySq = view(Int8Array, 5, 90 * 8 * 10);
  for (var q = 0; q < 90; q++) {
    if (T.rays[q].length > 8) throw new Error('table');
    rayN[q] = T.rays[q].length;
    T.rays[q].forEach(function (ray, r) { rayLen[q * 8 + r] = ray.length; rayVert[q * 8 + r] = T.rayVert[q][r] ? 1 : 0; raySq.set(ray, (q * 8 + r) * 10); });
  }
  view(Int16Array, 6, 24 * 90).set(T.vals); view(Int32Array, 7, 24 * 90).set(T.zh1); view(Int32Array, 8, 24 * 90).set(T.zh2);
  view(Int32Array, 9, 2).set(T.zt); view(Int32Array, 10, 8).set(VAL);
  var b = view(Int8Array, 11, 90), stCap = view(Int8Array, 12, 2048), stM = view(Int32Array, 13, 2048), stH1 = view(Int32Array, 14, 2048),
    stH2 = view(Int32Array, 15, 2048), stScore = view(Int32Array, 16, 2048), stClock = view(Int16Array, 17, 2048), ps = view(Int32Array, 18, 9);
  return {
    // takes over the position that think() has set up in P
    reset: function (until) {
      if (P.n > 1800) throw new Error('history');                       // not reachable in a real game
      b.set(P.b); stCap.set(P.stCap); stM.set(P.stM); stH1.set(P.stH1); stH2.set(P.stH2); stScore.set(P.stScore); stClock.set(P.stClock);
      ps.set([P.turn, P.king[0], P.king[1], P.king[2], P.h1, P.h2, P.score, P.clock, P.n]);
      X.load(); X.reset(until);
    },
    limit: X.limit, make: X.make, unmake: X.unmake,
    search: function (depth, alpha, beta, ply, root) { return X.search(depth, alpha, beta, ply, root ? 1 : 0); },
    clearRootBest: X.clearRootBest, rootBest: X.getRootBest,
    nodes: X.getNodes, stopped: function () { return X.getStopped() !== 0; }
  };
}
var WASM = null;
try { WASM = wasmCore(); } catch (e) { WASM = null; }

function think(req) {
  if (WASM) { try { return run(req, WASM); } catch (e) { WASM = null; } }
  return run(req, JSCORE);
}

function run(req, C) {
  var t0 = Date.now();
  P.loadRows(req.rows, req.turn);
  for (var i = 0; i < req.moves.length; i++) P.make(req.moves[i]);
  var legal = P.legalMoves(false);
  if (!legal.length) return { m: PASS, depth: 0, nodes: 0, eval: 0, ms: 0 };
  if (legal.length === 1) return { m: legal[0], depth: 0, nodes: 0, eval: 0, ms: 0 };
  C.reset(t0 + (req.ms || 1000));
  var maxD = req.maxDepth || 99, noise = req.noise || 0, me = P.turn, bestM = legal[0], bestS = 0, depth = 0;
  if (noise > 0) {                                                       // easy level: fixed shallow depth, every root move scored, random noise added
    var d = Math.max(1, maxD), top = -1e9;
    C.limit(t0 + 1e9, 0);
    for (i = 0; i < legal.length; i++) {
      C.make(legal[i]);
      var s = -C.search(d - 1, -MATE, MATE, 1, false) + (Math.random() * 2 - 1) * noise;
      C.unmake();
      if (s > top) { top = s; bestM = legal[i]; }
    }
    return { m: bestM, depth: d, nodes: C.nodes(), eval: top, ms: Date.now() - t0 };
  }
  C.limit(t0 + (req.ms || 1000), req.maxNodes | 0);
  for (depth = 1; depth <= maxD; depth++) {
    C.clearRootBest();
    var sc = C.search(depth, -MATE - 1, MATE + 1, 0, true);
    if (C.stopped()) break;
    if (C.rootBest()) { bestM = C.rootBest(); bestS = sc; }
    if (Math.abs(bestS) > MATE - 100) break;                              // forced mate found
    if (Date.now() - t0 > (req.ms || 1000) * 0.55) break;                 // the next iteration would not finish
  }
  return { m: bestM, depth: depth - (C.stopped() ? 1 : 0), nodes: C.nodes(), eval: bestS, ms: Date.now() - t0 };
}

self.onmessage = function (e) {
  var q = e.data;
  if (q.type === 'init') { self.postMessage({ type: 'ready' }); return; }
  var r;
  try { r = think(q); } catch (err) { self.postMessage({ id: q.id, type: 'error', msg: String(err && err.message) }); return; }
  r.id = q.id; r.type = 'move';
  self.postMessage(r);
};
