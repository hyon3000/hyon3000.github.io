// Port of Minefield.prototype.solveonestep. kind: 0 none, 1 open, 2 markMine.
enum { O_TRUE0 = 1, O_U1ZERO, O_U1EXACT, O_RULEA, O_NEQU, O_CAP, O_SUBONE0, O_SUBONE, O_SUB0, O_SUBCAP,
       O_GBOUNDS0, O_BOUNDS0, O_GBOUNDS, O_BOUNDS, O_GAC0, O_GAC, O_EXIST0, O_EXIST, O_LINEAR0, O_LINEAR, O_ASSUME0, O_ASSUME };

/* the constraints of the whole board, and its connected components */
static Con *cons; static int nCons; static int *consVars, *vars, nVars, *varIdx, *smallIds, *stk;
static int *gStart, *gList, *gFill, *compOf, *nodeOrder, *compStart, *consCell; static int nComps;   // consCell: the number behind a constraint
static void splitComponents() {
  int nV = nVars, total = nVars + nCons;
  memset(gStart, 0, (total + 1) * sizeof(int));
  for (int ci = 0; ci < nCons; ci++) for (int k = 0; k < cons[ci].len; k++) { gStart[consVars[cons[ci].off + k] + 1]++; gStart[nV + ci + 1]++; }
  for (int i = 0; i < total; i++) gStart[i + 1] += gStart[i];
  memset(gFill, 0, total * sizeof(int));
  for (int ci = 0; ci < nCons; ci++) for (int k = 0; k < cons[ci].len; k++) {
    int v = consVars[cons[ci].off + k];
    gList[gStart[v] + gFill[v]++] = nV + ci;
    gList[gStart[nV + ci] + gFill[nV + ci]++] = v;
  }
  memset(compOf, 0xff, total * sizeof(int));
  nComps = 0; int n = 0;
  for (int s = 0; s < total; s++) {
    if (compOf[s] != -1) continue;
    compStart[nComps] = n;
    int sn = 0; stk[sn++] = s; compOf[s] = nComps; nodeOrder[n++] = s;
    while (sn) {
      int u = stk[--sn];
      for (int i = gStart[u]; i < gStart[u + 1]; i++) {
        int w = gList[i];
        if (compOf[w] != -1) continue;
        compOf[w] = nComps; stk[sn++] = w; nodeOrder[n++] = w;
      }
    }
    nComps++;
  }
  compStart[nComps] = n;
}
/* sub-problem of one component (vars renumbered in discovery order) */
static void buildSub(int c) {
  nSubVars = 0; nSub = 0; int nv = 0;
  for (int i = compStart[c]; i < compStart[c + 1]; i++) { int u = nodeOrder[i]; if (u < nVars) { localId[u] = nSubVars; subVars[nSubVars++] = vars[u]; } }
  for (int i = compStart[c]; i < compStart[c + 1]; i++) {
    int u = nodeOrder[i]; if (u < nVars) continue;
    const Con &s = cons[u - nVars]; int off = nv;
    for (int k = 0; k < s.len; k++) subConsVars[nv++] = localId[consVars[s.off + k]];
    sub[nSub++] = {off, nv - off, s.target, s.isAbs};
  }
}

/* io = one_buffers(w,h): int near[N], flags[N], opened[N] (index y*w+x) */
static int *ioNear, *ioFlags, *ioOpen; static int oneOut[5];
extern "C" EXPORT(one_buffers) int *one_buffers(int w, int h, int layer) {
  setup(w, h, layer); setupSub(N, N);
  ioNear = alloc<int>(N * 3); ioFlags = ioNear + N; ioOpen = ioFlags + N;
  cons = alloc<Con>(N); consVars = alloc<int>(N * NB); vars = alloc<int>(N); varIdx = alloc<int>(N); smallIds = alloc<int>(N);
  localId = alloc<int>(N); stk = alloc<int>(N * 9 + 16);
  gStart = alloc<int>(2 * N + 2); gList = alloc<int>(2 * NB * N + 2); gFill = alloc<int>(2 * N + 1);
  compOf = alloc<int>(2 * N + 1); nodeOrder = alloc<int>(2 * N + 1); compStart = alloc<int>(2 * N + 2);
  consCell = alloc<int>(N); subCell = alloc<int>(N); state = alloc<u8>(N); inQ = alloc<u8>(N); need = alloc<int>(N);
  return ioNear;
}
static int *oneRes(int kind, int k, int reason, int val) {
  oneOut[0] = kind; oneOut[1] = kind ? k % W : 0; oneOut[2] = kind ? k / W : 0; oneOut[3] = reason; oneOut[4] = val; return oneOut;
}

/* exactPinned() of mine.js: the first variable (in cell order) of the current sub-problem that has one possible value.
 * Values are ruled out with the constraints nearest to the variable, 6, 20 and then 50 of them: what is impossible
 * with some of the constraints is impossible with all. Positions proven impossible are remembered. */
enum { EXACT_TRY = 10000, EXACT_NODES = 5000000, EXACT_SLOTS = 1 << 16, EXACT_FAR = 50 };
static const int EXACT_NEAR[5] = {6, 12, 20, 30, EXACT_FAR};
static int exactSlots[EXACT_SLOTS], exactUsed[EXACT_TRY + 1];
struct Exact {
  int m, tries, only, nUsed;
  int *order, *touchAt, *touch, *actStart, *act, *gLo, *gHi, *mixed;       // per group of variables
  int *need, *unk, *nonzero, *restLo, *restHi;                             // per constraint
  int *lo, *hi, *ofAt, *of;                                                // per variable of the sub-problem
  short *keys; int keyTop;                                                 // keys grow at the end of memory: [p, sums...]
};
static Exact X;
static int exactRec(int p) {             // 1 there is an arrangement, 0 impossible, -1 given up
  if (p == X.m) return 1;
  if (++X.tries > EXACT_TRY) return -1;
  int from = X.actStart[p], len = X.actStart[p + 1] - from + 1;
  int at = X.keyTop;
  if (p) {
    ensureMem((unsigned long)(X.keys + at + len));
    short *key = X.keys + at; key[0] = (short)p;
    unsigned h = 2166136261u ^ (unsigned)p;
    for (int i = 1; i < len; i++) {
      int c = X.act[from + i - 1]; key[i] = (short)(X.need[c] * 2 + (sub[c].isAbs && X.nonzero[c] ? 1 : 0));
      h = (h ^ (unsigned short)key[i]) * 16777619u; h ^= h >> 15;
    }
    for (unsigned s = h & (EXACT_SLOTS - 1);; s = (s + 1) & (EXACT_SLOTS - 1)) {
      if (!exactSlots[s]) {              // entered as impossible now, taken out again if it is not
        exactSlots[s] = at + 1; exactUsed[X.nUsed++] = (int)s; X.keyTop += len; break;
      }
      const short *k = X.keys + exactSlots[s] - 1;
      if (k[0] != p) continue;           // the length only depends on p
      int same = 1; for (int i = 1; i < len && same; i++) same = k[i] == key[i];
      if (same) return 0;
    }
  }
  int g = X.order[p], q0 = X.touchAt[g], q1 = X.touchAt[g + 1], lo = X.gLo[g], hi = X.gHi[g], no0 = 0, r = 0;
  for (int q = q0; q < q1; q++) {
    int c = X.touch[q];
    X.restLo[c] -= X.gLo[g]; X.restHi[c] -= X.gHi[g]; X.unk[c]--;
    lo = imax(lo, X.need[c] - X.restHi[c]); hi = imin(hi, X.need[c] - X.restLo[c]);
    if (!X.unk[c] && sub[c].isAbs && !X.nonzero[c]) no0 = 1;
  }
  int mid = (lo + hi) >> 1;              // middle values first: they leave the other constraints the most room
  for (int i = 0; i <= hi - lo && !r; i++) {
    int x = i & 1 ? mid + ((i + 1) >> 1) : mid - (i >> 1), z = x || X.mixed[g];
    if ((no0 && !z) || (!p && x != X.only)) continue;
    for (int q = q0; q < q1; q++) { int c = X.touch[q]; X.need[c] -= x; X.nonzero[c] += z; }
    r = exactRec(p + 1);
    for (int q = q0; q < q1; q++) { int c = X.touch[q]; X.need[c] += x; X.nonzero[c] -= z; }
  }
  for (int q = q0; q < q1; q++) { int c = X.touch[q]; X.restLo[c] += X.gLo[g]; X.restHi[c] += X.gHi[g]; X.unk[c]++; }
  if (r && p) X.keys[at] = -1;           // not impossible: no later key can match this entry
  return r;
}
/* which of values[0..nv) variable v can have under the constraints use[0..nu); stops testing after two. Returns how many are kept */
static int possibleValues(int v, int *values, int nv, const int *use, int nu) {
  int n = nSubVars, nc = nSub, total = 0;
  u8 *inUse = alloc<u8>(nc), *isLocal = alloc<u8>(n), *started = alloc<u8>(nc);
  for (int i = 0; i < nu; i++) { inUse[use[i]] = 1; total += sub[use[i]].len; }
  // groups: v alone, and variables touching the same constraints of `use` as one, because only their sum matters
  X.touchAt = alloc<int>(total + 2); X.touch = alloc<int>(total + 2);
  X.gLo = alloc<int>(total + 1); X.gHi = alloc<int>(total + 1); X.mixed = alloc<int>(total + 1);
  int *pos = alloc<int>(total + 1), *neg = alloc<int>(total + 1), *both = alloc<int>(total + 1);
  int m = 0;
  for (int i = -1; i < nu; i++) for (int k = 0; k < (i < 0 ? 1 : sub[use[i]].len); k++) {
    int u = i < 0 ? v : subConsVars[sub[use[i]].off + k];
    if (isLocal[u]) continue;
    isLocal[u] = 1;
    int w = X.touchAt[m], len = 0;       // u's constraints, written where a new group would keep them
    for (int q = X.ofAt[u]; q < X.ofAt[u + 1]; q++) if (inUse[X.of[q]]) X.touch[w + len++] = X.of[q];
    int g = 1;
    for (; g < m; g++) {
      if (X.touchAt[g + 1] - X.touchAt[g] != len) continue;
      int same = 1; for (int q = 0; q < len && same; q++) same = X.touch[X.touchAt[g] + q] == X.touch[w + q];
      if (same) break;
    }
    if (g >= m) { g = m++; X.touchAt[m] = w + len; }
    X.gLo[g] += X.lo[u]; X.gHi[g] += X.hi[u];
    if (X.hi[u] > 0) pos[g]++; if (X.lo[u] < 0) neg[g]++; if (X.hi[u] > 0 && X.lo[u] < 0) both[g]++;
  }
  X.m = m;
  // a sum of 0 can still hold nonzero values (+a and -a) if two different variables can be positive and negative
  for (int g = 0; g < m; g++) X.mixed[g] = pos[g] > 0 && neg[g] > 0 && !(pos[g] == 1 && neg[g] == 1 && both[g] == 1);
  X.need = alloc<int>(nc); X.unk = alloc<int>(nc); X.nonzero = alloc<int>(nc); X.restLo = alloc<int>(nc); X.restHi = alloc<int>(nc);
  X.order = alloc<int>(m); X.actStart = alloc<int>(m + 1); X.act = alloc<int>(m * nu + 1);
  int *left = alloc<int>(nc); u8 *used = alloc<u8>(m);
  for (int i = 0; i < nu; i++) {
    int c = use[i]; X.need[c] = sub[c].target;
    for (int k = 0; k < sub[c].len; k++) { int u = subConsVars[sub[c].off + k]; X.restLo[c] += X.lo[u]; X.restHi[c] += X.hi[u]; }
  }
  for (int q = 0; q < X.touchAt[m]; q++) { X.unk[X.touch[q]]++; left[X.touch[q]]++; }
  for (int p = 0, na = 0; p < m; p++) {  // v first, then keep few constraints open: open few, finish many, else the first
    for (int i = 0; i < nu; i++) if (started[use[i]] && left[use[i]]) X.act[na++] = use[i];
    X.actStart[p + 1] = na;
    int best = p ? -1 : 0, bs = 0;
    for (int i = 0; p && i < m; i++) {
      if (used[i]) continue;
      int s = 0;
      for (int q = X.touchAt[i]; q < X.touchAt[i + 1]; q++) { int c = X.touch[q]; if (!started[c]) s += 16; if (left[c] == 1) s -= 17; }
      if (best < 0 || s < bs) { best = i; bs = s; }
    }
    used[best] = 1; X.order[p] = best;
    for (int q = X.touchAt[best]; q < X.touchAt[best + 1]; q++) { int c = X.touch[q]; started[c] = 1; left[c]--; }
  }
  X.keys = alloc<short>(2); X.keyTop = 0; X.tries = 0; X.nUsed = 0;
  int kept = 0;
  for (int i = 0; i < nv; i++) {
    if (kept < 2 && X.tries <= EXACT_TRY) { X.only = values[i]; if (!exactRec(0)) continue; }
    values[kept++] = values[i];
  }
  for (int i = 0; i < X.nUsed; i++) exactSlots[exactUsed[i]] = 0;
  return kept;
}
/* -1 none, else the variable, its value in *value; only cells before `before` (if >= 0) are of interest */
static int exactPinned(int before, int *value) {
  int kept = 0;                          // identical constraints count once
  for (int c = 0; c < nSub; c++) {
    int dup = 0;
    for (int d = 0; d < kept && !dup; d++) {
      dup = sub[d].len == sub[c].len && sub[d].target == sub[c].target && sub[d].isAbs == sub[c].isAbs;
      for (int k = 0; k < sub[c].len && dup; k++) dup = subConsVars[sub[d].off + k] == subConsVars[sub[c].off + k];
    }
    if (!dup) sub[kept++] = sub[c];
  }
  nSub = kept;
  int n = nSubVars, nc = nSub, total = 0, nw = 0, nodes = 0;
  for (int c = 0; c < nc; c++) total += sub[c].len;
  X.lo = alloc<int>(n); X.hi = alloc<int>(n); X.ofAt = alloc<int>(n + 1); X.of = alloc<int>(total + 1);
  for (int v = 0; v < n; v++) { int id = varIdx[subVars[v]]; X.lo[v] = vmin[id]; X.hi[v] = vmax[id]; }   // ranges from (2-3)
  int *fill = alloc<int>(n), *want = alloc<int>(n), *near = alloc<int>(nc + 1); u8 *inNear = alloc<u8>(nc + 1);
  for (int c = 0; c < nc; c++) for (int k = 0; k < sub[c].len; k++) X.ofAt[subConsVars[sub[c].off + k] + 1]++;
  for (int v = 0; v < n; v++) X.ofAt[v + 1] += X.ofAt[v];
  for (int c = 0; c < nc; c++) for (int k = 0; k < sub[c].len; k++) { int v = subConsVars[sub[c].off + k]; X.of[X.ofAt[v] + fill[v]++] = c; }
  for (int v = 0; v < n; v++) {          // in cell order
    if (before >= 0 && subVars[v] >= before) continue;
    int j = nw++; while (j > 0 && subVars[want[j - 1]] > subVars[v]) { want[j] = want[j - 1]; j--; }
    want[j] = v;
  }
  for (int i = 0; i < nw; i++) {
    if (nodes > EXACT_NODES) return -1;
    int v = want[i], nn = 0;
    memset(inNear, 0, nc);
    for (int q = X.ofAt[v]; q < X.ofAt[v + 1]; q++) { near[nn++] = X.of[q]; inNear[X.of[q]] = 1; }
    for (int j = 0; j < nn && nn < EXACT_FAR; j++) {
      const Con &s = sub[near[j]];
      for (int k = 0; k < s.len; k++) { int u = subConsVars[s.off + k]; for (int q = X.ofAt[u]; q < X.ofAt[u + 1]; q++) if (!inNear[X.of[q]]) { inNear[X.of[q]] = 1; near[nn++] = X.of[q]; } }
    }
    int values[64], nv = 0, mid = (X.lo[v] + X.hi[v]) >> 1;
    for (int j = 0; j <= X.hi[v] - X.lo[v]; j++) values[nv++] = j & 1 ? mid + ((j + 1) >> 1) : mid - (j >> 1);
    for (int z = 0; z < 5; z++) {
      unsigned long save = heapTop;
      nv = possibleValues(v, values, nv, near, imin(nn, EXACT_NEAR[z]));
      heapTop = save; nodes += X.tries;
      if (nv < 2 || nn <= EXACT_NEAR[z]) break;
    }
    if (nv == 1) { *value = values[0]; return v; }
  }
  return -1;
}

extern "C" EXPORT(one_step) int *one_step(int cb, int cw, int num_white) {
  int hw = num_white > 0 && cw > 0, classic = !hw && imax(1, cb) == 1;
  for (int k = 0; k < N; k++) {                                   // (A) true zeros
    if (!ioOpen[k] || ioNear[k] != 0) continue;
    int bad = 0;
    for (int i = 0; i < adjN[k]; i++) if (ioFlags[adj[k * NB + i]]) { bad = 1; break; }
    if (bad) continue;
    for (int i = 0; i < adjN[k]; i++) { int a = adj[k * NB + i]; if (ioOpen[a] || ioFlags[a]) continue; return oneRes(1, a, O_TRUE0, 0); }
  }
  nVars = 0; nCons = 0; int nv = 0;                               // (B) constraints
  memset(varIdx, 0xff, N * sizeof(int));
  for (int k = 0; k < N; k++) {
    if (!ioOpen[k]) continue;
    int raw = ioNear[k]; if (raw == 0) continue;
    int target = raw == 1000 ? 0 : raw, isAbs = raw == 1000, absFixed = 0, off = nv;
    for (int i = 0; i < adjN[k]; i++) {
      int a = adj[k * NB + i];
      if (ioOpen[a]) continue;
      int f = ioFlags[a];
      if (f) { target -= f; absFixed += iabs(f); continue; }
      if (varIdx[a] < 0) { varIdx[a] = nVars; vars[nVars++] = a; }
      consVars[nv++] = varIdx[a];
    }
    if (isAbs && absFixed > 0) isAbs = 0;
    if (nv > off || isAbs) { consCell[nCons] = k; cons[nCons++] = {off, nv - off, target, isAbs}; }
  }
  if (!nVars || !nCons) return oneRes(0, 0, 0, 0);
  for (int ci = 0; ci < nCons; ci++) {                            // (2-1) single constraint
    const Con &c = cons[ci]; const int *vs = consVars + c.off; int U = c.len, T = c.target;
    if (U <= 0) continue;
    if (U == 1) {
      int k = vars[vs[0]];
      if (c.isAbs && T == 0) continue;
      if (T == 0 && !c.isAbs) return oneRes(1, k, O_U1ZERO, 0);
      if (T != 0) { if (T < -cw || T > cb) continue; return oneRes(2, k, O_U1EXACT, T); }
    }
    if (!hw) {
      if (!c.isAbs && T == 0) return oneRes(1, vars[vs[0]], O_RULEA, 0);
      if (classic && !c.isAbs && T == U) return oneRes(2, vars[vs[0]], O_NEQU, 1);
      if (!classic && !c.isAbs && T == U * cb) return oneRes(2, vars[vs[0]], O_CAP, cb);
    }
  }
  {                                                              // (2-2) subsets
    int ns = 0;
    for (int ci = 0; ci < nCons; ci++) if (!cons[ci].isAbs && cons[ci].len > 0 && cons[ci].len <= 8) smallIds[ns++] = ci;
    int *vcStart = alloc<int>(nVars + 1), *fill = alloc<int>(nVars + 1);
    for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) vcStart[consVars[c.off + k] + 1]++; }
    for (int v = 0; v < nVars; v++) vcStart[v + 1] += vcStart[v];
    int *vcList = alloc<int>(vcStart[nVars] + 1);
    for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) { int v = consVars[c.off + k]; vcList[vcStart[v] + fill[v]++] = i; } }
    for (int i = 0; i < ns; i++) {
      const Con &A = cons[smallIds[i]]; const int *av = consVars + A.off;
      for (int q = vcStart[av[0]]; q < vcStart[av[0] + 1]; q++) {
        int j = vcList[q]; if (j == i) continue;
        const Con &B = cons[smallIds[j]]; const int *bv = consVars + B.off;
        int subset = 1;
        for (int a = 0; a < A.len && subset; a++) { int f = 0; for (int b = 0; b < B.len; b++) if (bv[b] == av[a]) { f = 1; break; } subset = f; }
        if (!subset) continue;
        int S[8], nS = 0;
        for (int b = 0; b < B.len; b++) { int f = 0; for (int a = 0; a < A.len; a++) if (av[a] == bv[b]) { f = 1; break; } if (!f) S[nS++] = bv[b]; }
        if (!nS) continue;
        int delta = B.target - A.target;
        if (nS == 1) {
          int k = vars[S[0]];
          if (delta == 0) return oneRes(1, k, O_SUBONE0, 0);
          if (delta < -cw || delta > cb) continue;
          return oneRes(2, k, O_SUBONE, delta);
        }
        if (!hw && (delta == 0 || delta == nS * cb)) {
          int best = vars[S[0]];
          for (int s = 1; s < nS; s++) if (vars[S[s]] < best) best = vars[S[s]];   // smallest (y, x)
          return delta == 0 ? oneRes(1, best, O_SUB0, 0) : oneRes(2, best, O_SUBCAP, cb);
        }
      }
    }
  }
  {                                                              // (2-3) bounds
    int best = -1, bv = 0, ok = shrinkBounds(nVars, cons, nCons, consVars, hw ? -cw : 0, cb, 1);
    for (int id = 0; ok && id < nVars; id++) if (vmin[id] == vmax[id] && (best < 0 || vars[id] < best)) { best = vars[id]; bv = vmin[id]; }
    if (best >= 0) return bv == 0 ? oneRes(1, best, hw ? O_GBOUNDS0 : O_BOUNDS0, 0) : oneRes(2, best, hw ? O_GBOUNDS : O_BOUNDS, bv);
  }
  if (L < H) {                                                   // (2-4) 3D: nearby numbers subtracted from each other
    for (int k = 0; k < N; k++) state[k] = ioOpen[k] || ioFlags[k] ? KNOWN : CLOSED;
    for (int ci = 0; ci < nCons; ci++) { state[consCell[ci]] = OPEN; need[consCell[ci]] = cons[ci].target; }
    for (int assume = 0; assume < 2; assume++) {
      memset(inQ, 0, N);
      for (int ci = 0; ci < nCons; ci++) {
        if (inQ[consCell[ci]] & EXAMINED) continue;
        int all = collect(consCell[ci], 400), best = -1, bv = 0;
        if (linearPinned(hw ? -cw : 0, cb, assume)) {
          for (int i = 0; i < nSubVars; i++) if (pinned[i] != UNKNOWN && (best < 0 || subVars[i] < best)) { best = subVars[i]; bv = pinned[i]; }
          return bv == 0 ? oneRes(1, best, assume ? O_ASSUME0 : O_LINEAR0, 0) : oneRes(2, best, assume ? O_ASSUME : O_LINEAR, bv);
        }
        for (int i = 0; i < (all ? nSub : (nSub + 2) / 3); i++) inQ[subCell[i]] |= EXAMINED;
      }
    }
  }
  {                                                              // (3) per component: GAC, then every arrangement
    int lw = hw ? cw : 0, best = -1, bv = 0;
    capB = cb; capW = lw;
    splitComponents();
    u8 *broken = alloc<u8>(nComps + 1);
    for (int pass = 0; pass < 2; pass++) {
      for (int i = 0; i < nComps; i++) {
        buildSub(i);
        if (!nSubVars || broken[i]) continue;
        if (!pass) {
          if (nSubVars > 48) continue;
          if (enforceGAC(nSubVars, sub, nSub, subConsVars, cb, lw) < 0) { broken[i] = 1; continue; }
          for (int d = 0; d < nDec; d++) if (best < 0 || subVars[decK[d]] < best) { best = subVars[decK[d]]; bv = decV[d]; }
        } else if (L == H || nSubVars <= 48) {                   // 3D: too many cells for this search
          unsigned long save = heapTop;
          int value, v = exactPinned(best, &value);
          if (v >= 0) { best = subVars[v]; bv = value; }
          heapTop = save;
        }
      }
      if (best >= 0) return bv == 0 ? oneRes(1, best, pass ? O_EXIST0 : O_GAC0, 0) : oneRes(2, best, pass ? O_EXIST : O_GAC, bv);
    }
  }
  return oneRes(0, 0, 0, 0);
}
