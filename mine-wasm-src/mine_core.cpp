// Minesweeper no-guess generator attempt + solveonestep, compiled to WebAssembly.
// This is a port of the JavaScript in ../mine.js (which stays the reference and the fallback):
//   init_mines, _relocateFirstClick(x,y,true), solveNoGuessFast, _enforceGACSigned,
//   attemptSolveWithAnnealing, generateSingleBoard, evaluateBoardQuality, solveonestep.
// Contract: with the same sequence of random() values and no deadline expiry the results equal the JS ones.
// Any change to those JS functions must be mirrored here (run the differential test, see build.sh).
// Build: ./build.sh

typedef unsigned char u8;
typedef long long i64;

#define IMPORT(n) __attribute__((import_module("env"), import_name(#n)))
#define EXPORT(n) __attribute__((export_name(#n)))
extern "C" {
IMPORT(random) double js_random();
IMPORT(now) double js_now();
extern u8 __heap_base;
void *memset(void *d, int c, unsigned long n) { u8 *p = (u8 *)d; while (n--) *p++ = (u8)c; return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *p = (u8 *)d; const u8 *q = (const u8 *)s; while (n--) *p++ = *q++; return d; }
}
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int iabs(int a) { return a < 0 ? -a : a; }

/* ---------- memory ---------- */
static unsigned long heapTop;
static void ensureMem(unsigned long end) {
  unsigned long have = (unsigned long)__builtin_wasm_memory_size(0) << 16;
  if (end > have) {
    if (end > (1ul << 30)) __builtin_trap();
    if (__builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (unsigned long)-1) __builtin_trap();
  }
}
template <class T> static T *alloc(int n) {
  heapTop = (heapTop + 15) & ~15ul;
  T *p = (T *)heapTop;
  heapTop += (unsigned long)n * sizeof(T);
  ensureMem(heapTop);
  memset(p, 0, (unsigned long)n * sizeof(T));
  return p;
}

/* ---------- board ---------- */
static int W, H, N;
static int numB, maxB, numW, maxW;   // this.num_mines, max_mines, num_mines_white, max_mines_white
static int capB, capW;               // max(1,max_mines), max(0,max_mines_white)
static int hasWhite, classicMode;
static int *mines, *nearv;           // index y*W+x
static int *adj, *adjN;              // near_positions order: x outer, y inner
static int shortcuts = 1;            // bit0: stop proven fixed-point rounds, bit1: one DFS for all variables

static void buildAdj() {
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    int k = y * W + x, c = 0;
    for (int nx = x - 1; nx <= x + 1; nx++) for (int ny = y - 1; ny <= y + 1; ny++) {
      if (nx == x && ny == y) continue;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) adj[k * 8 + c++] = ny * W + nx;
    }
    adjN[k] = c;
  }
}
static int *nbB, *nbW;
static void rebuildNear() {
  memset(nbB, 0, N * sizeof(int)); memset(nbW, 0, N * sizeof(int));
  for (int k = 0; k < N; k++) {
    int v = mines[k]; if (!v) continue;
    for (int i = 0; i < adjN[k]; i++) { int a = adj[k * 8 + i]; if (v > 0) nbB[a] += v; else nbW[a] -= v; }
  }
  for (int k = 0; k < N; k++) nearv[k] = (hasWhite && nbB[k] == nbW[k] && nbB[k] > 0) ? 1000 : nbB[k] - nbW[k];
}

/* ---------- init_mines ---------- */
static inline int randBelow(double n) { return (int)(js_random() * n); }
static int canAdd(int k, int neg) {
  int v = mines[k];
  if (neg) { if (v > 0) return 0; return iabs(v) < capW; }
  if (v < 0) return 0; return iabs(v) < capB;
}
static int hasNeighborSameOnly(int k, int neg) {
  int want = neg ? -1 : 1, same = 0;
  for (int i = 0; i < adjN[k]; i++) {
    int v = mines[adj[k * 8 + i]]; if (!v) continue;
    if ((v > 0 ? 1 : -1) != want) return 0;
    same = 1;
  }
  return same;
}
static void placeColor(int TOTAL, int CAP, int neg) {
  int created = 0;
  int randStallLimit = imax(2000, (int)((double)W * H * 8));
  double n2 = (double)(W * H) * 220 / 480;
  int stall = 0;
  while (created < TOTAL && stall < randStallLimit) {
    int x = randBelow(W), y = randBelow(H), k = y * W + x;
    int cur = mines[k];
    if ((neg && cur > 0) || (!neg && cur < 0)) { stall++; continue; }
    int curAbs = iabs(cur);
    if (curAbs >= CAP) { stall++; continue; }
    int nmax = imin(CAP - curAbs, TOTAL - created), n;
    if ((double)(TOTAL - created) > n2) { n = nmax; n2 -= 0.5; }
    else n = (int)__builtin_floor(js_random() * nmax) + 1;
    if (n >= 2) {
      double p = n == 2 ? 0.2 : (n <= 6 ? 0.5 : 0);
      if (js_random() < p) { if (!hasNeighborSameOnly(k, neg)) { stall++; continue; } }
    }
    mines[k] += neg ? -n : n;
    created += n;
    stall = 0;
  }
  if (created >= TOTAL) return;
  for (int k = 0; k < N && created < TOTAL; k++)
    while (created < TOTAL && canAdd(k, neg)) { mines[k] += neg ? -1 : 1; created++; }
  if (created >= TOTAL) return;
  int safety = W * H * 4;
  int oppNeg = !neg, oppCap = oppNeg ? capW : capB;
  while (created < TOTAL && safety-- > 0) {
    int freed = -1, had = 0;
    for (int want = 1; want <= oppCap && freed < 0; want++) {
      for (int k = 0; k < N; k++) {
        int v = mines[k];
        if (neg ? v <= 0 : v >= 0) continue;
        if (iabs(v) != want) continue;
        int remain = iabs(v);
        for (int k2 = 0; k2 < N && remain > 0; k2++) {
          if (k2 == k) continue;
          int vv = mines[k2];
          if (neg ? vv < 0 : vv > 0) { int room = oppCap - iabs(vv); if (room > 0) remain -= imin(room, remain); }
          else if (vv == 0) remain -= imin(oppCap, remain);
        }
        if (remain <= 0) { freed = k; had = iabs(v); break; }
      }
    }
    if (freed == -1) break;
    {
      int remain = had;
      for (int k = 0; k < N && remain > 0; k++) {
        if (k == freed) continue;
        int vv = mines[k];
        if (oppNeg ? vv < 0 : vv > 0) {
          int room = oppCap - iabs(vv);
          if (room > 0) { int mv = imin(room, remain); mines[k] = vv + (oppNeg ? -mv : mv); remain -= mv; }
        }
      }
      for (int k = 0; k < N && remain > 0; k++) {
        if (k == freed || mines[k] != 0) continue;
        int mv = imin(oppCap, remain); mines[k] = oppNeg ? -mv : mv; remain -= mv;
      }
      mines[freed] = 0;
    }
    while (created < TOTAL && canAdd(freed, neg)) { mines[freed] += neg ? -1 : 1; created++; }
  }
}
static int tryFreeOneCell(int neg) {
  int cap = neg ? capW : capB;
  // cells of that colour, stable-sorted by magnitude = iterate magnitudes in increasing order
  int maxAbs = 0;
  for (int k = 0; k < N; k++) { int v = mines[k]; if (v && (neg ? v < 0 : v > 0)) maxAbs = imax(maxAbs, iabs(v)); }
  for (int need = 1; need <= maxAbs; need++) for (int s = 0; s < N; s++) {
    int v = mines[s];
    if (!v || !(neg ? v < 0 : v > 0) || iabs(v) != need) continue;
    int remain = need;
    for (int k = 0; k < N && remain > 0; k++) {
      if (k == s) continue;
      int vv = mines[k];
      if (neg ? vv > 0 : vv < 0) continue;
      int room = cap - iabs(vv);
      if (room > 0) remain -= imin(room, remain);
    }
    if (remain > 0) continue;
    int left = need;
    for (int k = 0; k < N && left > 0; k++) {
      if (k == s) continue;
      int vv = mines[k], room = cap - iabs(vv);
      if (room > 0 && (neg ? vv <= 0 : vv >= 0)) { int mv = imin(room, left); mines[k] = vv + (neg ? -mv : mv); left -= mv; }
    }
    mines[s] = 0;
    return 1;
  }
  return 0;
}
static void initMines() {
  memset(mines, 0, N * sizeof(int));
  int totalB = imax(0, numB), totalW = imax(0, numW);
  placeColor(totalB, capB, 0);
  if (totalW > 0 && capW > 0) placeColor(totalW, capW, 1);
  int zero = 0;
  for (int k = 0; k < N; k++) if (!mines[k]) { zero = 1; break; }
  if (!zero) {
    if (!tryFreeOneCell(0)) if (!tryFreeOneCell(1)) {
      for (int s = 0; s < 2; s++) {
        int neg = s == 0, done = 0, cap = neg ? capW : capB;
        for (int k = 0; k < N; k++) {
          int v = mines[k];
          if (v == 0) { done = 1; break; }
          if (neg ? v < 0 : v > 0) {
            int remain = iabs(v);
            for (int k2 = 0; k2 < N && remain > 0; k2++) {
              if (k2 == k) continue;
              int vv = mines[k2]; if (neg ? vv > 0 : vv < 0) continue;
              int room = cap - iabs(vv); if (room > 0) remain -= imin(room, remain);
            }
            if (remain == 0) {
              int left = iabs(v);
              for (int k2 = 0; k2 < N && left > 0; k2++) {
                if (k2 == k) continue;
                int vv = mines[k2]; if (neg ? vv > 0 : vv < 0) continue;
                int room = cap - iabs(vv);
                if (room > 0) { int mv = imin(room, left); mines[k2] = vv + (neg ? -mv : mv); left -= mv; }
              }
              mines[k] = 0; done = 1; break;
            }
          }
        }
        if (done) break;
      }
    }
  }
}

/* ---------- _relocateFirstClick(x, y, true) ---------- */
static u8 *forbid;
static int roomFor(int k, int neg) {
  int v = mines[k];
  if (neg) { if (v > 0) return 0; return imax(0, capW - iabs(v)); }
  if (v < 0) return 0; return imax(0, capB - iabs(v));
}
static int moveOut(int s, int count) {
  if (!count) return 0;
  int left = iabs(count), neg = count < 0;
  for (int t = 0; t < N && left > 0; t++) {
    if (forbid[t]) continue;
    int room = roomFor(t, neg); if (room <= 0) continue;
    int take = imin(room, left);
    if (neg) { mines[s] += take; mines[t] -= take; } else { mines[s] -= take; mines[t] += take; }
    left -= take;
  }
  return iabs(count) - left;
}
static int relocateFirstClick(int c) {
  memset(forbid, 0, N);
  forbid[c] = 1;
  for (int i = 0; i < adjN[c]; i++) forbid[adj[c * 8 + i]] = 1;
  int m0 = mines[c];
  if (m0 != 0 && moveOut(c, m0) != iabs(m0)) return 0;
  for (int i = 0; i < adjN[c]; i++) { int k = adj[c * 8 + i]; if (mines[k]) moveOut(k, mines[k]); }
  return 1;
}

/* ---------- trace: entry stream [code, ...], length semantics of the JS array (holes are only counted) ---------- */
enum { T_OPEN = 1, T_SET, T_EXIST, T_RULEA, T_RULEB, T_SUB_OPEN, T_SUB_FORCE };
static int *tr; static int trWords, trEntries; static i64 trLen;
static inline void trRoom(int n) { ensureMem((unsigned long)(tr + trWords + n)); }
static inline int trSize(const int *e) {
  switch (e[0]) { case T_OPEN: return 4; case T_SET: return 5; case T_EXIST: return 4;
    case T_SUB_FORCE: return 3 + e[2]; default: return 2 + e[1]; }
}
static void trTruncate(i64 len) {
  if (len < trEntries) {
    int w = 0; for (int i = 0; i < (int)len; i++) w += trSize(tr + w);
    trWords = w; trEntries = (int)len;
  }
  trLen = len;
}
static void trPush4(int a, int b, int c, int d) { trRoom(4); tr[trWords++] = a; tr[trWords++] = b; tr[trWords++] = c; tr[trWords++] = d; trEntries++; trLen++; }
static void trPush5(int a, int b, int c, int d, int e) { trRoom(5); tr[trWords++] = a; tr[trWords++] = b; tr[trWords++] = c; tr[trWords++] = d; tr[trWords++] = e; trEntries++; trLen++; }
static void trPushList(int code, int delta, const int *cells, int n) {
  trRoom(3 + n); tr[trWords++] = code; if (code == T_SUB_FORCE) tr[trWords++] = delta; tr[trWords++] = n;
  for (int i = 0; i < n; i++) tr[trWords++] = cells[i];
  trEntries++; trLen++;
}

/* ---------- solver state ---------- */
enum { R_SEED = 1, R_FLOOD, R_RULEA, R_U1ZERO, R_SUB0, R_GAC0, R_EXIST0 };            // open reasons
enum { S_NEQU = 1, S_CAP, S_U1, S_SUBCAP, S_SUBONE, S_BOUNDS, S_CHMIN, S_CHMAX, S_GBOUNDS, S_GAC }; // fix reasons
static u8 *opened, *fixedKnown; static short *fixedVal;
static int openedCount, totalSafe, fixedCount; static unsigned changes;
static int *stk, stkCap;
struct Con { int off, len, target, isAbs; };
static Con *cons; static int nCons; static int *consVars;
static int *vars, nVars; static int *varIdx;
static int *listA;   // scratch cell list

/* bit sets over the cells, so that a round does not have to scan the whole board (both are visited in index order) */
static unsigned long long *openNum, *zeroNew;   // opened cells showing a number; opened zeros not yet re-flooded
static void openCell(int k, int reason) {
  if (opened[k]) return;
  opened[k] = 1; openedCount++; changes++;
  (nearv[k] ? openNum : zeroNew)[k >> 6] |= 1ull << (k & 63);
  trPush4(T_OPEN, k % W, k / W, reason);
}
static int setFixed(int k, int val, int reason) {
  if (opened[k]) return 0;
  if (fixedKnown[k] && fixedVal[k] == (short)val && fixedVal[k] == val) return 0;
  if (!fixedKnown[k]) fixedCount++;
  fixedKnown[k] = 1; fixedVal[k] = (short)val; changes++;
  trPush5(T_SET, k % W, k / W, reason, val);
  return 1;
}
static void floodFrom(int k0) {
  int n = 0; stk[n++] = k0;
  while (n) {
    int k = stk[--n];
    for (int i = 0; i < adjN[k]; i++) {
      int a = adj[k * 8 + i];
      if (opened[a]) continue;
      openCell(a, R_FLOOD);
      if (nearv[a] == 0) stk[n++] = a;
    }
  }
}
static void refloodZeros() {   // zeros opened by a rule rather than by a flood still have closed neighbours
  for (int w = 0; w < (N + 63) >> 6; w++) while (zeroNew[w]) {
    int k = w * 64 + __builtin_ctzll(zeroNew[w]); zeroNew[w] &= zeroNew[w] - 1;
    for (int i = 0; i < adjN[k]; i++) if (!opened[adj[k * 8 + i]]) { floodFrom(k); break; }
  }
}
static void collectFrontier() {
  nVars = 0; nCons = 0; int nv = 0;
  memset(varIdx, 0xff, N * sizeof(int));
  for (int w = 0; w < (N + 63) >> 6; w++) for (unsigned long long bits = openNum[w]; bits; bits &= bits - 1) {
    int k = w * 64 + __builtin_ctzll(bits);
    int v0 = nearv[k], target = v0 == 1000 ? 0 : v0, off = nv, fixedMine = 0;
    for (int j = 0; j < adjN[k]; j++) {
      int a = adj[k * 8 + j];
      if (opened[a]) continue;
      if (fixedKnown[a]) { target -= fixedVal[a]; if (fixedVal[a]) fixedMine = 1; continue; }
      if (varIdx[a] < 0) { varIdx[a] = nVars; vars[nVars++] = a; }
      consVars[nv++] = varIdx[a];
    }
    // the "at least one mine" half of a cancelled zero (1000) is already met by a fixed mine
    cons[nCons++] = {off, nv - off, target, v0 == 1000 && !fixedMine};
  }
}

static int applyRuleAB() {
  int flagged = 0, openedAny = 0;
  for (int ci = 0; ci < nCons; ci++) {
    const Con &c = cons[ci]; const int *vs = consVars + c.off;
    int U = c.len, T = c.target, isAbs = c.isAbs;
    if (!hasWhite) {
      if (T == 0 && U > 0 && !isAbs) {
        int n = 0;
        for (int i = 0; i < U; i++) { int k = vars[vs[i]]; if (!opened[k]) { openCell(k, R_RULEA); listA[n++] = k; } }
        if (n) { trPushList(T_RULEA, 0, listA, n); openedAny = 1; }
      } else if (classicMode && U > 0 && T == U) {
        int n = 0;
        for (int i = 0; i < U; i++) { int k = vars[vs[i]]; if (setFixed(k, 1, S_NEQU)) { listA[n++] = k; flagged = 1; } }
        if (n) trPushList(T_RULEB, 0, listA, n);
      } else if (!classicMode && U > 0 && T == U * capB) {
        for (int i = 0; i < U; i++) if (setFixed(vars[vs[i]], capB, S_CAP)) flagged = 1;
      }
      if (U == 1) {
        int k = vars[vs[0]];
        if (T == 0 && !isAbs) { if (!opened[k]) { openCell(k, R_U1ZERO); openedAny = 1; } }
        else if (T > 0 && T <= capB) { if (setFixed(k, T, S_U1)) flagged = 1; }
      }
      continue;
    }
    if (U == 1) {
      int k = vars[vs[0]];
      if (T == 0 && !isAbs) { if (!opened[k]) { openCell(k, R_U1ZERO); openedAny = 1; } }
      else if (setFixed(k, T, S_U1)) flagged = 1;
    }
  }
  if (flagged || openedAny) { refloodZeros(); return 1; }
  return 0;
}

static int *smallIds; static u8 *mark;
static unsigned long subsetBase;
static int applySmallSubset() {
  int ns = 0;
  for (int ci = 0; ci < nCons; ci++) if (cons[ci].len > 0 && cons[ci].len <= 5) smallIds[ns++] = ci;
  if (ns < 2) return 0;
  int flagged = 0, openedAny = 0;
  // only constraints sharing A's first variable can contain A; visit them in index order, as the full j loop would
  int *vcStart = (int *)0, *vcList = (int *)0;
  unsigned long save = heapTop;
  heapTop = subsetBase;
  vcStart = alloc<int>(nVars + 1);
  for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) vcStart[consVars[c.off + k] + 1]++; }
  for (int v = 0; v < nVars; v++) vcStart[v + 1] += vcStart[v];
  vcList = alloc<int>(vcStart[nVars] + 1);
  int *fill = alloc<int>(nVars + 1);
  for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) { int v = consVars[c.off + k]; vcList[vcStart[v] + fill[v]++] = i; } }
  for (int i = 0; i < ns; i++) {
    const Con &A = cons[smallIds[i]]; const int *av = consVars + A.off;
    int first = av[0];
    for (int q = vcStart[first]; q < vcStart[first + 1]; q++) {
      int j = vcList[q]; if (j == i) continue;
      const Con &B = cons[smallIds[j]]; const int *bv = consVars + B.off;
      int subset = 1;
      for (int a = 0; a < A.len && subset; a++) { int f = 0; for (int b = 0; b < B.len; b++) if (bv[b] == av[a]) { f = 1; break; } subset = f; }
      if (!subset) continue;
      int S[8], nS = 0;
      for (int b = 0; b < B.len; b++) { int f = 0; for (int a = 0; a < A.len; a++) if (av[a] == bv[b]) { f = 1; break; } if (!f) S[nS++] = bv[b]; }
      if (!nS) continue;
      int delta = B.target - A.target;
      if (!hasWhite) {
        if (delta == 0) {
          int cells[8], n = 0;
          for (int s = 0; s < nS; s++) { int k = vars[S[s]]; if (!opened[k]) { openCell(k, R_SUB0); cells[n++] = k; } }
          if (n) { trPushList(T_SUB_OPEN, 0, cells, n); openedAny = 1; }
        } else if (delta == nS * capB) {
          int cells[8], n = 0;
          for (int s = 0; s < nS; s++) { int k = vars[S[s]]; if (setFixed(k, capB, S_SUBCAP)) { cells[n++] = k; flagged = 1; } }
          if (n) trPushList(T_SUB_FORCE, delta, cells, n);
        } else if (nS == 1 && delta > 0 && delta <= capB) {
          if (setFixed(vars[S[0]], delta, S_SUBONE)) flagged = 1;
        }
        continue;
      }
      if (nS == 1) if (setFixed(vars[S[0]], delta, S_SUBONE)) flagged = 1;
    }
  }
  heapTop = save;
  if (flagged || openedAny) { refloodZeros(); return 1; }
  return 0;
}

static short *vmin, *vmax;
static void shrinkBounds(int lo, int hi, int iters, int skipAbs) {
  for (int i = 0; i < nVars; i++) { vmin[i] = (short)lo; vmax[i] = (short)hi; }
  for (int iter = 0; iter < iters; iter++) {
    int any = 0;
    for (int ci = 0; ci < nCons; ci++) {
      const Con &c = cons[ci]; if (skipAbs && c.isAbs) continue;
      const int *vs = consVars + c.off; int T = c.target, sumMin = 0, sumMax = 0;
      for (int k = 0; k < c.len; k++) { sumMin += vmin[vs[k]]; sumMax += vmax[vs[k]]; }
      for (int k = 0; k < c.len; k++) {
        int id = vs[k];
        int newMin = imax(vmin[id], T - (sumMax - vmax[id]));
        int newMax = imin(vmax[id], T - (sumMin - vmin[id]));
        if (newMin > vmin[id]) { vmin[id] = (short)newMin; any = 1; }
        if (newMax < vmax[id]) { vmax[id] = (short)newMax; any = 1; }
      }
    }
    if (!any) break;
  }
}
static int applyBoundsNoWhite() {
  if (!nVars || !nCons) return 0;
  shrinkBounds(0, capB, 12, 1);
  int progressed = 0;
  for (int id = 0; id < nVars; id++) if (vmin[id] == vmax[id]) {
    int k = vars[id];
    if (vmin[id] == 0) { if (!opened[k]) { openCell(k, 100 + 1); progressed = 1; } }
    else if (setFixed(k, vmin[id], S_BOUNDS)) progressed = 1;
  }
  // The JS runs the whole chord pass once per non-abs constraint. A pass that changes nothing cannot
  // make a later identical pass change anything, so stop at the first idle pass.
  for (int outer = 0; outer < nCons; outer++) {
    if (cons[outer].isAbs) continue;
    unsigned before = changes;
    for (int ci = 0; ci < nCons; ci++) {
      const Con &c = cons[ci]; if (c.isAbs) continue;
      const int *vs = consVars + c.off; int T = c.target, mn = 0, mx = 0;
      for (int k = 0; k < c.len; k++) { mn += vmin[vs[k]]; mx += vmax[vs[k]]; }
      if (T == mn) {
        for (int i = 0; i < c.len; i++) { int id = vs[i], k = vars[id];
          if (vmin[id] == 0) { if (!opened[k]) { openCell(k, 100 + 2); progressed = 1; } }
          else if (setFixed(k, vmin[id], S_CHMIN)) progressed = 1; }
      } else if (T == mx) {
        for (int i = 0; i < c.len; i++) { int id = vs[i], k = vars[id];
          if (vmax[id] == 0) { if (!opened[k]) { openCell(k, 100 + 3); progressed = 1; } }
          else if (setFixed(k, vmax[id], S_CHMAX)) progressed = 1; }
      }
    }
    if (changes == before) break;
  }
  if (progressed) refloodZeros();
  return progressed;
}
static int applyBoundsGeneral() {
  if (!nVars || !nCons) return 0;
  shrinkBounds(-maxW, maxB, 8, 0);
  int progressed = 0;
  for (int id = 0; id < nVars; id++) {
    int k = vars[id];
    if (vmin[id] == 0 && vmax[id] == 0) { if (!opened[k]) { openCell(k, 100 + 4); progressed = 1; } }
    else if (vmin[id] == vmax[id]) { if (setFixed(k, vmin[id], S_GBOUNDS)) progressed = 1; }
  }
  if (progressed) refloodZeros();
  return progressed;
}

/* ---------- connected components ---------- */
static int *gStart, *gList, *gFill, *compOf, *nodeOrder, *compStart; static int nComps;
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
static Con *sub; static int nSub; static int *subConsVars; static int *subVars; static int nSubVars; static int *localId;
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

/* ---------- _enforceGACSigned ---------- */
#define GAC_M 9
/* a set of sums (offset by base); at most (capB+capW)*8+1 = 241 of them */
struct Bits { unsigned long long w[4]; };
static inline void bitSet(Bits &b, int i) { b.w[i >> 6] |= 1ull << (i & 63); }
static inline int bitGet(const Bits &b, int i) { return (b.w[i >> 6] >> (i & 63)) & 1; }
/* Z: the sum 0 is reachable with all zeros; NZ: sums reachable with at least one nonzero value */
static int prefZ[GAC_M], sufZ[GAC_M]; static Bits prefNZ[GAC_M], sufNZ[GAC_M];
static unsigned *dom;        // bit (v + capW)
static int *decK, *decV, nDec;
static int gacCapB, gacCapW;
static void gacStep(int z, const Bits &nz, int &dz, Bits &dnz, unsigned mask, int lo, int base) {
  dz = 0; dnz = Bits{{0, 0, 0, 0}};
  for (unsigned m = mask; m; m &= m - 1) {
    int v = __builtin_ctz(m) + lo;
    if (!v) { dz = z; for (int k = 0; k < 4; k++) dnz.w[k] |= nz.w[k]; continue; }
    if (z) bitSet(dnz, base + v);
    if (v > 0) { for (int k = 3; k >= 0; k--) dnz.w[k] |= (nz.w[k] << v) | (k ? nz.w[k - 1] >> (64 - v) : 0); }
    else { int u = -v; for (int k = 0; k < 4; k++) dnz.w[k] |= (nz.w[k] >> u) | (k < 3 ? nz.w[k + 1] << (64 - u) : 0); }
  }
}
/* is there s1 in a with (pos + base - s1) in b, i.e. two parts adding up to the sum at pos? */
static int sumsTo(const Bits &a, const Bits &b, int pos, int base, int len) {
  for (int k = 0; k < 4; k++) for (unsigned long long m = a.w[k]; m; m &= m - 1) {
    int s2 = pos + base - (k * 64 + __builtin_ctzll(m));
    if (s2 >= 0 && s2 < len && bitGet(b, s2)) return 1;
  }
  return 0;
}
static int gacPrune(const Con &c, const int *ids) {   // 0 nothing, 1 changed, 2 fail
  int m = c.len; if (!m) return 0;
  int lo = -gacCapW, hi = gacCapB, RANGE = hi - lo + 1;
  int len = gacCapB * m + gacCapW * m + 1, base = gacCapW * m, changed = 0;
  prefZ[0] = 1; prefNZ[0] = Bits{{0, 0, 0, 0}};
  for (int i = 0; i < m; i++) gacStep(prefZ[i], prefNZ[i], prefZ[i + 1], prefNZ[i + 1], dom[ids[i]], lo, base);
  sufZ[m] = 1; sufNZ[m] = Bits{{0, 0, 0, 0}};
  for (int i = m - 1; i >= 0; i--) gacStep(sufZ[i + 1], sufNZ[i + 1], sufZ[i], sufNZ[i], dom[ids[i]], lo, base);
  int T = c.target;
  for (int i = 0; i < m; i++) {
    int id = ids[i];
    /* the sum of the others is a sum of prefix(i) plus a sum of suffix(i+1) */
    Bits pAny = prefNZ[i], sAny = sufNZ[i + 1];
    if (prefZ[i]) bitSet(pAny, base);
    if (sufZ[i + 1]) bitSet(sAny, base);
    for (int v = lo; v <= hi; v++) {
      int idx = v - lo;
      if (!(dom[id] >> idx & 1)) continue;
      int pos = T - v + base;
      int ok = pos >= 0 && pos < len &&
               ((c.isAbs && v == 0) ? (sumsTo(prefNZ[i], sAny, pos, base, len) || sumsTo(pAny, sufNZ[i + 1], pos, base, len))
                                    : sumsTo(pAny, sAny, pos, base, len));
      if (!ok) { dom[id] &= ~(1u << idx); changed = 1; }
    }
    if (!(dom[id] & ((1u << RANGE) - 1))) return 2;
  }
  return changed;
}
/* returns: -1 fail, 0 not progressed, 1 progressed; decisions in decK (var index) / decV */
static int enforceGAC(int n, const Con *cs, int nc, const int *cv, int cb, int cw) {
  nDec = 0;
  if (!n || !nc) return 0;
  gacCapB = cb; gacCapW = cw;
  int RANGE = cb + cw + 1, changed = 0;
  for (int i = 0; i < n; i++) dom[i] = (1u << RANGE) - 1;
  for (int iter = 0; iter < 12; iter++) {
    int any = 0;
    for (int ci = 0; ci < nc; ci++) { int r = gacPrune(cs[ci], cv + cs[ci].off); if (r == 2) return -1; any |= r; }
    if (!any) break;
    changed = 1;
  }
  for (int id = 0; id < n; id++) {
    unsigned d = dom[id] & ((1u << RANGE) - 1);
    if (!d) { nDec = 0; return -1; }
    if (!(d & (d - 1))) { decK[nDec] = id; decV[nDec] = __builtin_ctz(d) - cw; nDec++; }
  }
  return changed || nDec > 0;
}

/* ---------- existence summary ---------- */
static int quickInfeasible() {
  for (int i = 0; i < nSub; i++) {
    int U = sub[i].len, T = sub[i].target;
    if (T < -capW * U || T > capB * U) return 1;
    if (sub[i].isAbs && T == 0 && U == 0) return 1;
  }
  static int fixv[64]; static u8 has[64];
  memset(has, 0, sizeof has);
  for (int i = 0; i < nSub; i++) if (sub[i].len == 1) {
    int v = subConsVars[sub[i].off], t = sub[i].target;
    if (t < -capW || t > capB) return 1;
    if (has[v] && fixv[v] != t) return 1;
    has[v] = 1; fixv[v] = t;
    if (sub[i].isAbs && t == 0) return 1;
  }
  return 0;
}
/* DFS over one component. The JS repeats the identical traversal once per variable (same order, same
   node budget), so one traversal gives every variable's min/max and the same ok verdict. */
struct Dfs {
  int n, nc, nBad, node, cap, timedOut, found, nOpen;    // nOpen: variables already seen with two different values
  int order[64];
  int sum[64 * 9], unk[64 * 9], absK[64 * 9], bad[64 * 9];
  int vcStart[65], vcList[64 * 9];
  int val[64], mn[64], mx[64];
};
static Dfs D;
static inline int conBad(int c) {
  int T = sub[c].target;
  if (T < D.sum[c] - capW * D.unk[c] || T > D.sum[c] + capB * D.unk[c]) return 1;
  return sub[c].isAbs && D.absK[c] == 0 && D.unk[c] == 0;
}
/* values are only tried from the range every constraint allows, so a constraint never turns unsatisfiable
   during the search and nothing has to be re-checked */
static inline void assignVar(int v, int value, int sign) {
  for (int q = D.vcStart[v]; q < D.vcStart[v + 1]; q++) {
    int c = D.vcList[q];
    D.sum[c] += sign * value; D.absK[c] += sign * iabs(value); D.unk[c] -= sign;
  }
}
static void dfs(int p) {
  if (D.timedOut) return;
  if (++D.node > D.cap) { D.timedOut = 1; return; }
  if (p == D.n) {
    D.found = 1;
    for (int v = 0; v < D.n; v++) {
      int x = D.val[v], was = D.mn[v] < D.mx[v];
      if (x < D.mn[v]) D.mn[v] = x; if (x > D.mx[v]) D.mx[v] = x;
      if (!was && D.mn[v] < D.mx[v]) D.nOpen++;
    }
    if (D.nOpen == D.n) D.timedOut = 1;   // nothing can be derived from this component: stop searching
    return;
  }
  if (D.nBad) return;   // a constraint that no assignment can satisfy
  int vid = D.order[p];
  // only the values every constraint of this variable still allows (the same ones, in the same order, that
  // trying all of them and checking would keep)
  int from = -capW, to = capB, nonzero = 0;
  for (int q = D.vcStart[vid]; q < D.vcStart[vid + 1]; q++) {
    int c = D.vcList[q], need = sub[c].target - D.sum[c], rest = D.unk[c] - 1;
    from = imax(from, need - capB * rest); to = imin(to, need + capW * rest);
    if (!rest && sub[c].isAbs && !D.absK[c]) nonzero = 1;
  }
  for (int x = from; x <= to; x++) {
    if (nonzero && !x) continue;
    D.val[vid] = x; assignVar(vid, x, 1);
    dfs(p + 1);
    assignVar(vid, x, -1);
    if (D.timedOut) return;
  }
}
static void dfsSetup() {
  D.n = nSubVars; D.nc = nSub;
  int deg[64] = {0};
  for (int c = 0; c < nSub; c++) for (int k = 0; k < sub[c].len; k++) deg[subConsVars[sub[c].off + k]]++;
  for (int i = 0; i < D.n; i++) { int j = i; while (j > 0 && deg[D.order[j - 1]] < deg[i]) { D.order[j] = D.order[j - 1]; j--; } D.order[j] = i; }
  D.vcStart[0] = 0;
  for (int v = 0; v < D.n; v++) D.vcStart[v + 1] = D.vcStart[v] + deg[v];
  int fill[64] = {0};
  for (int c = 0; c < nSub; c++) for (int k = 0; k < sub[c].len; k++) { int v = subConsVars[sub[c].off + k]; D.vcList[D.vcStart[v] + fill[v]++] = c; }
  D.nBad = 0;
  for (int c = 0; c < nSub; c++) { D.sum[c] = 0; D.absK[c] = 0; D.unk[c] = sub[c].len; D.bad[c] = conBad(c); D.nBad += D.bad[c]; }
}
static void dfsReset(int cap) { D.node = 0; D.cap = cap; D.timedOut = 0; D.found = 0; D.nOpen = 0; for (int v = 0; v < D.n; v++) { D.mn[v] = 1 << 30; D.mx[v] = -(1 << 30); } }
static int bMin[64], bMax[64];
static unsigned dfsNodesTotal;
/* The result of a component search depends only on its constraints and the caps, and the same component comes
   back many times while mines are annealed, so results are remembered (keys are stored and compared in full). */
#define MEMO_SLOTS 16384
#define MEMO_WORDS (1 << 20)
static int memoAt[MEMO_SLOTS], memoUsed = 1, memoData[MEMO_WORDS];
static int memoKey[64 * 9 * 12 + 8];
static int buildKey() {
  int n = 0; memoKey[n++] = nSubVars; memoKey[n++] = nSub; memoKey[n++] = capB; memoKey[n++] = capW;
  for (int i = 0; i < nSub; i++) {
    memoKey[n++] = sub[i].len; memoKey[n++] = sub[i].target; memoKey[n++] = sub[i].isAbs;
    for (int k = 0; k < sub[i].len; k++) memoKey[n++] = subConsVars[sub[i].off + k];
  }
  return n;
}
/* result per variable: the single value it can have, else the full range (only a single value is ever used) */
static void summarize() {
  int once = shortcuts & 2, len = 0, slot = 0;
  if (once) {
    len = buildKey();
    unsigned h = 2166136261u; for (int i = 0; i < len; i++) h = (h ^ (unsigned)memoKey[i]) * 16777619u;
    slot = h % MEMO_SLOTS;
    int at = memoAt[slot];
    if (at && memoData[at] == len) {
      int same = 1; for (int i = 0; i < len && same; i++) same = memoData[at + 1 + i] == memoKey[i];
      if (same) { const int *r = memoData + at + 1 + len; for (int v = 0; v < nSubVars; v++) { bMin[v] = r[v]; bMax[v] = r[nSubVars + v]; } return; }
    }
  }
  dfsSetup();
  if (once) { dfsReset(60000); dfs(0); dfsNodesTotal += D.node; }
  for (int v = 0; v < D.n; v++) {
    if (!once) { dfsReset(60000); dfs(0); dfsNodesTotal += D.node; }
    int pinned = !D.timedOut && D.found && D.mn[v] == D.mx[v];
    bMin[v] = pinned ? D.mn[v] : -capW; bMax[v] = pinned ? D.mx[v] : capB;
  }
  if (once) {
    int need = 1 + len + 2 * D.n;
    if (memoUsed + need > MEMO_WORDS) { memset(memoAt, 0, sizeof memoAt); memoUsed = 1; }
    memoData[memoUsed] = len; for (int i = 0; i < len; i++) memoData[memoUsed + 1 + i] = memoKey[i];
    for (int v = 0; v < D.n; v++) { memoData[memoUsed + 1 + len + v] = bMin[v]; memoData[memoUsed + 1 + len + D.n + v] = bMax[v]; }
    memoAt[slot] = memoUsed; memoUsed += need;
  }
}

/* ---------- solveNoGuessFast ---------- */
static int solveNoGuess(int first, double deadline) {   // returns 1 ok, 0 fail, -1 fail with opened == null
  int stallRounds = 0;
  double budget = 450 + (double)W * H * 1.5; if (budget > 1500) budget = 1500;
  double hardDeadline = js_now() + budget;
  rebuildNear();
  if (nearv[first] != 0) return -1;
  memset(opened, 0, N); memset(openNum, 0, ((N + 63) >> 6) * 8); memset(zeroNew, 0, ((N + 63) >> 6) * 8); memset(fixedKnown, 0, N); memset(fixedVal, 0, N * sizeof(short));
  openedCount = 0; totalSafe = 0; fixedCount = 0;
  for (int k = 0; k < N; k++) if (mines[k] == 0) totalSafe++;
  openCell(first, R_SEED);
  floodFrom(first);
  int guard = (int)((unsigned)W * H * 8);
  while (openedCount != totalSafe && !(js_now() > deadline) && guard-- > 0) {
    if (js_now() > hardDeadline) return 0;
    int openedBefore = openedCount, fixedBefore = fixedCount;
    unsigned changesBefore = changes; i64 lenBefore = trLen;
    collectFrontier();
    if (!nVars || !nCons) return 0;
    if (applyRuleAB()) continue;
    if (applySmallSubset()) continue;
    if (!hasWhite) { if (applyBoundsNoWhite()) continue; }
    else { if (applyBoundsGeneral()) continue; }
    splitComponents();
    {
      int progressedGAC = 0;
      for (int i = 0; i < nComps; i++) {
        buildSub(i);
        if (!nSubVars || nSubVars > 48) continue;
        int r = enforceGAC(nSubVars, sub, nSub, subConsVars, capB, capW);
        if (r < 0) return 0;
        if (r > 0) {
          progressedGAC = 1;
          int changedLocal = 0;
          for (int d = 0; d < nDec; d++) {
            int k = subVars[decK[d]];
            if (decV[d] == 0) { if (!opened[k]) { openCell(k, R_GAC0); changedLocal = 1; } }
            else if (setFixed(k, decV[d], S_GAC)) changedLocal = 1;
          }
          if (changedLocal) for (int d = 0; d < nDec; d++) { int k = subVars[decK[d]]; if (decV[d] == 0 && nearv[k] == 0) floodFrom(k); }
        }
      }
      if (progressedGAC) {
        // nothing changed: every later round is this one again until the guard or a deadline ends it
        if ((shortcuts & 1) && changes == changesBefore) return 0;
        continue;
      }
    }
    int progressed = 0;
    int capSize = classicMode ? 40 : 20;
    for (int i = 0; i < nComps && !progressed; i++) {
      buildSub(i);
      if (!nSubVars || nSubVars > capSize) continue;
      if (quickInfeasible()) continue;
      summarize();
      int progressedLocal = 0;
      for (int k = 0; k < nSubVars; k++) {
        int c = subVars[k];
        if (bMin[k] == 0 && bMax[k] == 0) { if (!opened[c]) { openCell(c, R_EXIST0); progressedLocal = 1; } }
        else if (bMin[k] == bMax[k]) { trPush4(T_EXIST, c % W, c / W, bMin[k]); progressedLocal = 1; }
      }
      if (progressedLocal) {
        for (int k = 0; k < nSubVars; k++) if (bMin[k] == 0 && bMax[k] == 0) { int c = subVars[k]; if (nearv[c] == 0) floodFrom(c); }
        progressed = 1;
      }
    }
    int madeProgress = (openedCount > openedBefore) || (fixedCount > fixedBefore);
    collectFrontier();
    int U = nVars, undecided = 0;
    for (int id = 0; id < U; id++) if (!fixedKnown[vars[id]]) undecided++;
    double ratio = U > 0 ? (double)undecided / U : 0;
    splitComponents();
    int sumVar = nVars;
    double avgVar = nComps > 0 ? (double)sumVar / nComps : 0;
    if (!madeProgress) {
      stallRounds++;
      if (U >= 220) return 0;
      if (stallRounds >= 2) {
        if (ratio >= 0.85) return 0;
        if (nComps >= 6 && avgVar >= 8 && ratio >= 0.70) return 0;
        if ((shortcuts & 1) && changes == changesBefore) {   // fixed point: remaining rounds only repeat its trace entries
          trLen += (i64)guard * (trLen - lenBefore);
          return 0;
        }
      }
    } else stallRounds = 0;
  }
  if (js_now() > deadline) return 0;
  return openedCount == totalSafe;
}

/* ---------- annealing ---------- */
static int pendingRollback = -1, annealed = 0;
static u8 *isOpenedR, *affected, *resOpened; static int resNull;
static int *fromC, *toC, *saveMines;

static void annealingMoveMines(int *moved) {
  int count = 0;
  for (int attempt = 0; attempt < 30 && count < 3; attempt++) {
    int nf = 0, nt = 0;
    for (int k = 0; k < N; k++) if (!resOpened[k]) { if (mines[k]) fromC[nf++] = k; else toC[nt++] = k; }
    if (!nf || !nt) break;
    int fi = (int)__builtin_floor(js_random() * nf);
    int ti = (int)__builtin_floor(js_random() * nt);
    int from = fromC[fi], to = toC[ti];
    memset(affected, 0, N);
    for (int s = 0; s < 2; s++) {
      int c = s ? to : from, cx = c % W, cy = c / W;
      for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        int nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H && resOpened[ny * W + nx]) affected[ny * W + nx] = 1;
      }
    }
    for (int i = 0, w = 0; i < trEntries; w += trSize(tr + w), i++)
      if (tr[w] == T_OPEN && affected[tr[w + 2] * W + tr[w + 1]]) { pendingRollback = i; break; }
    int v = mines[from]; mines[from] = 0; mines[to] = v;
    count++;
  }
  rebuildNear();
  *moved = count;
}
/* generateSingleBoard's solve + annealing, cut into resumable pieces so that a page without workers can
 * run one annealing round per time slice: annealBegin() then annealStep() until it stops returning PENDING.
 * Returns: 0 gave up, 1 solved, 2 PENDING. */
enum { PENDING = 2 };
static int annFirst, annRound, annRounds, annRoll;
static int annealBegin(int first) {
  double deadline = js_now() + 2000;
  int r = solveNoGuess(first, deadline);
  if (r == 1) return 1;
  resNull = r < 0; if (!resNull) memcpy(resOpened, opened, N);
  int current = 0, whites = 0;
  for (int k = 0; k < N; k++) if (mines[k]) { current++; if (mines[k] < 0) whites = 1; }
  double density = (double)current / (double)(W * H);
  annFirst = first; annRound = 0;
  annRounds = (int)__builtin_floor(whites ? density * 80 : density * 200);
  annRoll = whites ? 4 : 3;
  return annRounds > 0 ? PENDING : 0;
}
static int annealStep() {
  int first = annFirst, ROLL = annRoll;
  memcpy(saveMines, mines, N * sizeof(int));
  i64 savedLen = trLen; int savedPending = pendingRollback;
  if (trLen > ROLL) trTruncate(trLen - ROLL);
  pendingRollback = -1;
  int moved = 0;
  annealingMoveMines(&moved);
  if (moved > 0) {
    if (pendingRollback >= 0 && pendingRollback < trLen) trTruncate(pendingRollback);
    annealed = 1;
    trTruncate(0);
    double nd = js_now() + 1000;
    int nr = solveNoGuess(first, nd);
    if (nr == 1) return 1;
    int newProgress = 0;
    if (nr == 0) for (int k = 0; k < N; k++) if (opened[k]) newProgress++;
    i64 minReq = 4 + ROLL + (pendingRollback >= 0 ? savedLen - pendingRollback : 0);
    if (newProgress < minReq) {
      memcpy(mines, saveMines, N * sizeof(int));
      trTruncate(savedLen);
      pendingRollback = savedPending ? savedPending : -1;
      rebuildNear();
    } else {
      resNull = nr < 0; if (!resNull) memcpy(resOpened, opened, N);
    }
  } else {
    memcpy(mines, saveMines, N * sizeof(int));
    trTruncate(savedLen);
    pendingRollback = savedPending ? savedPending : -1;
  }
  return ++annRound < annRounds ? PENDING : 0;
}

/* safety net: every opened cell empty, every flag value right, every empty cell opened */
static unsigned rejectedTotal;
static int traceMatchesBoard() {
  memset(affected, 0, N);
  for (int i = 0, w = 0; i < trEntries; w += trSize(tr + w), i++) {
    const int *e = tr + w;
    if (e[0] == T_OPEN) { int k = e[2] * W + e[1]; if (mines[k]) return 0; affected[k] = 1; }
    else if (e[0] == T_SET) { if (mines[e[2] * W + e[1]] != e[4]) return 0; }
    else if (e[0] == T_EXIST) { if (mines[e[2] * W + e[1]] != e[3]) return 0; }
  }
  for (int k = 0; k < N; k++) if (!mines[k] && !affected[k]) return 0;
  return 1;
}

/* ---------- exported: one board attempt (generateSingleBoard) ---------- */
static int *out;   // [mines ptr, trace ptr, trace words, trace entries, maxCapCells, mineCells, annealed, pending, trLen(clamped)]

static void setup(int w, int h) {
  W = w; H = h; N = w * h;
  heapTop = (unsigned long)&__heap_base;
  out = alloc<int>(16);
  mines = alloc<int>(N); nearv = alloc<int>(N); nbB = alloc<int>(N); nbW = alloc<int>(N);
  adj = alloc<int>(N * 8); adjN = alloc<int>(N); forbid = alloc<u8>(N);
  opened = alloc<u8>(N); openNum = alloc<unsigned long long>((N + 63) >> 6); zeroNew = alloc<unsigned long long>((N + 63) >> 6); fixedKnown = alloc<u8>(N); fixedVal = alloc<short>(N);
  stk = alloc<int>(N * 9 + 16);
  cons = alloc<Con>(N); consVars = alloc<int>(N * 8); vars = alloc<int>(N); varIdx = alloc<int>(N);
  listA = alloc<int>(16); smallIds = alloc<int>(N); mark = alloc<u8>(N);
  vmin = alloc<short>(N); vmax = alloc<short>(N);
  gStart = alloc<int>(2 * N + 2); gList = alloc<int>(16 * N + 2); gFill = alloc<int>(2 * N + 1);
  compOf = alloc<int>(2 * N + 1); nodeOrder = alloc<int>(2 * N + 1); compStart = alloc<int>(2 * N + 2);
  sub = alloc<Con>(N); subConsVars = alloc<int>(N * 8); subVars = alloc<int>(N); localId = alloc<int>(N);
  dom = alloc<unsigned>(N); decK = alloc<int>(N); decV = alloc<int>(N);
  isOpenedR = alloc<u8>(N); affected = alloc<u8>(N); resOpened = alloc<u8>(N);
  fromC = alloc<int>(N); toC = alloc<int>(N); saveMines = alloc<int>(N);
  buildAdj();
}

extern "C" {
EXPORT(set_shortcuts) void set_shortcuts(int s) { shortcuts = s; }
EXPORT(dfs_nodes) unsigned dfs_nodes() { return dfsNodesTotal; }
EXPORT(reset_dfs_nodes) void reset_dfs_nodes() { dfsNodesTotal = 0; }
EXPORT(rejected) unsigned rejected() { return rejectedTotal; }

static int begin(int w, int h, int num_mines, int max_mines, int num_white, int max_white, int fx, int fy) {
  setup(w, h);
  numB = num_mines; maxB = max_mines; numW = num_white; maxW = max_white;
  capB = imax(1, maxB); capW = imax(0, maxW);
  hasWhite = numW > 0; classicMode = !hasWhite && capB == 1;
  // the trace goes last so that it can grow in place; the subset scratch area gets a fixed block before it
  subsetBase = (unsigned long)alloc<int>(N * 7 + 64);
  tr = alloc<int>(1024); trWords = 0; trEntries = 0; trLen = 0;
  changes = 0; pendingRollback = -1; annealed = 0;
  int first = fy * W + fx;
  initMines();
  if (relocateFirstClick(first)) {
    rebuildNear();
    if (nearv[first] == 0) return annealBegin(first);
  }
  return 0;
}
static int *finish(int ok) {
  if (ok && !traceMatchesBoard()) { ok = 0; rejectedTotal++; }
  int cells = 0, maxCells = 0;
  for (int k = 0; k < N; k++) if (mines[k]) { cells++; if (mines[k] > 0 ? mines[k] == capB : -mines[k] == capW) maxCells++; }
  out[0] = ok; out[1] = (int)(unsigned long)mines; out[2] = (int)(unsigned long)tr; out[3] = trWords; out[4] = trEntries;
  out[5] = maxCells; out[6] = cells; out[7] = annealed; out[8] = pendingRollback;
  out[9] = trLen > 2000000000LL ? 2000000000 : (int)trLen;
  return out;
}
/* the whole attempt at once (workers) */
EXPORT(attempt) int *attempt(int w, int h, int num_mines, int max_mines, int num_white, int max_white, int fx, int fy) {
  int r = begin(w, h, num_mines, max_mines, num_white, max_white, fx, fy);
  while (r == PENDING) r = annealStep();
  return finish(r);
}
/* the same in pieces (main thread): attempt_begin, then attempt_step while it returns null */
EXPORT(attempt_begin) int *attempt_begin(int w, int h, int num_mines, int max_mines, int num_white, int max_white, int fx, int fy) {
  int r = begin(w, h, num_mines, max_mines, num_white, max_white, fx, fy);
  return r == PENDING ? nullptr : finish(r);
}
EXPORT(attempt_step) int *attempt_step() {
  int r = annealStep();
  return r == PENDING ? nullptr : finish(r);
}
}

extern "C" {
/* ---------- exported: the existence summary on its own, for the differential test ----------
 * summary_input(): [len, target, isAbs, var...]*  ->  summary(): [min...n, max...n] */
static int sumIn[64 * 9 * 12], sumOut[128];
EXPORT(summary_input) int *summary_input() { return sumIn; }
EXPORT(summary) int *summary(int n, int nc, int cb, int cw) {
  setup(32, 32);
  capB = cb; capW = cw; nSubVars = n; nSub = nc;
  for (int i = 0, p = 0, nv = 0; i < nc; i++) {
    int len = sumIn[p++], target = sumIn[p++], isAbs = sumIn[p++];
    sub[i] = {nv, len, target, isAbs};
    for (int k = 0; k < len; k++) subConsVars[nv++] = sumIn[p++];
  }
  summarize();
  for (int v = 0; v < n; v++) { sumOut[v] = bMin[v]; sumOut[n + v] = bMax[v]; }
  return sumOut;
}

/* ---------- exported: solveonestep ---------- */
// io = one_buffers(w,h): int near[N], flags[N], opened[N] (index y*w+x)
static int *ioNear, *ioFlags, *ioOpen; static int oneOut[5];
EXPORT(one_buffers) int *one_buffers(int w, int h) {
  setup(w, h);
  ioNear = alloc<int>(N * 3); ioFlags = ioNear + N; ioOpen = ioFlags + N;
  return ioNear;
}
static int *oneRes(int kind, int k, int reason, int val) {
  oneOut[0] = kind; oneOut[1] = kind ? k % W : 0; oneOut[2] = kind ? k / W : 0; oneOut[3] = reason; oneOut[4] = val; return oneOut;
}
EXPORT(one_step) int *one_step(int cb, int cw, int num_white);
}
#include "one_step.inc"
