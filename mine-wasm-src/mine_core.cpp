// Minesweeper no-guess generator attempt + solveonestep, compiled to WebAssembly.
// This is a port of the JavaScript in ../mine.js (which stays the reference and the fallback):
//   init_mines, _enforceGACSigned, _nopickGenerator, solveonestep.
// Contract: with the same sequence of random() values the results equal the JS ones.
// Any change to those JS functions must be mirrored here (run the differential test, see build.sh).
// Build: ./build.sh

typedef unsigned char u8;
typedef long long i64;

#define IMPORT(n) __attribute__((import_module("env"), import_name(#n)))
#define EXPORT(n) __attribute__((export_name(#n)))
extern "C" {
IMPORT(random) double js_random();
extern u8 __heap_base;
void *memset(void *d, int c, unsigned long n) { return __builtin_memset(d, c, n); }          // becomes memory.fill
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
static int L, NB;                    // a 3D board is its layers one below the other, with L rows each (2D: H); NB: most neighbours a cell can have
static int numB, maxB, numW, maxW;   // this.num_mines, max_mines, num_mines_white, max_mines_white
static int capB, capW;               // max(1,max_mines), max(0,max_mines_white)
static int hasWhite, classicMode;
static int *mines;                   // index y*W+x
static int *adj; static u8 *adjN;    // near_positions order: x outer, then y, then the layer

static void buildAdj() {
  for (int k = 0; k < N; k++) {
    int x = k % W, y = k / W % L, z = k / W / L, c = 0;
    for (int nx = imax(0, x - 1); nx <= imin(W - 1, x + 1); nx++) for (int ny = imax(0, y - 1); ny <= imin(L - 1, y + 1); ny++)
      for (int nz = imax(0, z - 1); nz <= imin(H / L - 1, z + 1); nz++) {
        int a = (nz * L + ny) * W + nx;
        if (a != k) adj[k * NB + c++] = a;
      }
    adjN[k] = c;
  }
}

/* ---------- init_mines ---------- */
enum { BLOCKED = -1000 };               // marks the cells that stay empty (3D: the first 3x3x3) while mines are placed
static int placeable;                   // the other cells
static inline int randBelow(double n) { return (int)(js_random() * n); }
static int canAdd(int k, int neg) {
  int v = mines[k];
  if (neg) { if (v > 0) return 0; return iabs(v) < capW; }
  if (v < 0) return 0; return iabs(v) < capB;
}
static int hasNeighborSameOnly(int k, int neg) {
  int want = neg ? -1 : 1, same = 0;
  for (int i = 0; i < adjN[k]; i++) {
    int v = mines[adj[k * NB + i]]; if (!v || v == BLOCKED) continue;
    if ((v > 0 ? 1 : -1) != want) return 0;
    same = 1;
  }
  return same;
}
static void placeColor(int TOTAL, int CAP, int neg) {
  int created = 0;
  int randStallLimit = imax(2000, (int)((double)W * H * 8));
  double n2 = (double)placeable * 220 / 480;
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
static u8 *forbid;                      // the first 3x3
static void initMines() {
  for (int k = 0; k < N; k++) mines[k] = L < H && forbid[k] ? BLOCKED : 0;
  int totalB = imax(0, numB), totalW = imax(0, numW);
  placeColor(totalB, capB, 0);
  if (totalW > 0 && capW > 0) placeColor(totalW, capW, 1);
  if (L < H) for (int k = 0; k < N; k++) if (forbid[k]) mines[k] = 0;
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

/* ---------- sub-problem: the constraints of one component, over its own variables ---------- */
struct Con { int off, len, target, isAbs; };
static Con *sub; static int nSub; static int *subConsVars; static int *subVars; static int nSubVars; static int *localId;
static short *vmin, *vmax;
static int shrinkBounds(int n, const Con *cs, int nc, const int *cv, int from, int to, int skipAbs) {      // 0: contradiction
  for (int i = 0; i < n; i++) { vmin[i] = (short)from; vmax[i] = (short)to; }
  for (int iter = 0; iter < 200; iter++) {
    int any = 0;
    for (int ci = 0; ci < nc; ci++) {
      const Con &c = cs[ci]; if (skipAbs && c.isAbs) continue;
      const int *vs = cv + c.off; int T = c.target, sumMin = 0, sumMax = 0;
      for (int k = 0; k < c.len; k++) { sumMin += vmin[vs[k]]; sumMax += vmax[vs[k]]; }
      for (int k = 0; k < c.len; k++) {
        int id = vs[k];
        int newMin = imax(vmin[id], T - (sumMax - vmax[id]));
        int newMax = imin(vmax[id], T - (sumMin - vmin[id]));
        if (newMin > newMax) return 0;
        if (newMin > vmin[id]) { vmin[id] = (short)newMin; any = 1; }
        if (newMax < vmax[id]) { vmax[id] = (short)newMax; any = 1; }
      }
    }
    if (!any) break;
  }
  return 1;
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
  int m = c.len; if (!m || m > 8) return 0;           // 3D: up to 26, too many to tell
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

/* ---------- summarizeComponentBounds ----------
 * One depth-first search over the component's arrangements for the variables that have a single possible value. */
enum { NODES = 60000 };                 // with fewer the hardest spots count as unsolvable and are repaired away
struct Dfs {
  int n, node, stopped, found, nOpen;   // nOpen: variables already seen with two different values
  int order[64];
  int sum[64 * 9], unk[64 * 9], absK[64 * 9];
  int vcStart[65], vcList[64 * 9];
  int val[64], mn[64], mx[64];
};
static Dfs D;
static inline void assignVar(int v, int value, int sign) {
  for (int q = D.vcStart[v]; q < D.vcStart[v + 1]; q++) {
    int c = D.vcList[q];
    D.sum[c] += sign * value; D.absK[c] += sign * iabs(value); D.unk[c] -= sign;
  }
}
static void dfs(int p) {
  if (++D.node > NODES) { D.stopped = 1; return; }
  if (p == D.n) {
    D.found = 1;
    for (int v = 0; v < D.n; v++) {
      int x = D.val[v], was = D.mn[v] < D.mx[v];
      if (x < D.mn[v]) D.mn[v] = x; if (x > D.mx[v]) D.mx[v] = x;
      if (!was && D.mn[v] < D.mx[v]) D.nOpen++;
    }
    if (D.nOpen == D.n) D.stopped = 1;  // nothing can be derived from this component
    return;
  }
  int vid = D.order[p];
  // only the values that every constraint of this variable still allows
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
    if (D.stopped) return;
  }
}
/* The result depends only on the constraints and the caps, and the same component comes back while mines are moved
   around, so results are remembered (keys are stored and compared in full). */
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
static int bMin[64], bMax[64];          // per variable: the single value it can have, else the full range
static void summarize() {
  int len = buildKey(), n = nSubVars;
  unsigned h = 2166136261u; for (int i = 0; i < len; i++) h = (h ^ (unsigned)memoKey[i]) * 16777619u;
  int slot = h % MEMO_SLOTS, at = memoAt[slot];
  if (at && memoData[at] == len) {
    int same = 1; for (int i = 0; i < len && same; i++) same = memoData[at + 1 + i] == memoKey[i];
    if (same) { const int *r = memoData + at + 1 + len; for (int v = 0; v < n; v++) { bMin[v] = r[v]; bMax[v] = r[n + v]; } return; }
  }
  D.n = n; D.node = D.stopped = D.found = D.nOpen = 0;
  int deg[64] = {0}, fill[64] = {0};
  for (int c = 0; c < nSub; c++) for (int k = 0; k < sub[c].len; k++) deg[subConsVars[sub[c].off + k]]++;
  for (int i = 0; i < n; i++) { int j = i; while (j > 0 && deg[D.order[j - 1]] < deg[i]) { D.order[j] = D.order[j - 1]; j--; } D.order[j] = i; }
  D.vcStart[0] = 0;
  for (int v = 0; v < n; v++) { D.vcStart[v + 1] = D.vcStart[v] + deg[v]; D.mn[v] = 1 << 30; D.mx[v] = -(1 << 30); }
  for (int c = 0; c < nSub; c++) {
    D.sum[c] = D.absK[c] = 0; D.unk[c] = sub[c].len;
    for (int k = 0; k < sub[c].len; k++) { int v = subConsVars[sub[c].off + k]; D.vcList[D.vcStart[v] + fill[v]++] = c; }
  }
  dfs(0);
  int words = 1 + len + 2 * n;
  if (memoUsed + words > MEMO_WORDS) { memset(memoAt, 0, sizeof memoAt); memoUsed = 1; }
  int *m = memoData + memoUsed; memoAt[slot] = memoUsed; memoUsed += words;
  *m++ = len; for (int i = 0; i < len; i++) *m++ = memoKey[i];
  for (int v = 0; v < n; v++) {
    int pinned = !D.stopped && D.found && D.mn[v] == D.mx[v];
    m[v] = bMin[v] = pinned ? D.mn[v] : -capW; m[n + v] = bMax[v] = pinned ? D.mx[v] : capB;
  }
}

/* ---------- solver ----------
 * Works through queues of opened numbers whose surroundings changed: a number on its own, then pairs of numbers, then whole
 * components, each only while the cheaper queues are empty. So the time per cell does not grow with the board. */
enum { CLOSED, OPEN, KNOWN };           // KNOWN: a mine cell whose value is proven
enum { ONE, PAIR, COMPONENT, STUCK, EXAMINED = 16, COLLECTED = 32 };   // queues (STUCK: no rule helps), then flags next to them
enum { R_SEED = 1, R_FLOOD, R_RULEA, R_U1ZERO, R_SUB0, R_BOUNDS0, R_GBOUNDS0, R_GAC0, R_EXIST0,
       S_NEQU, S_CAP, S_U1, S_SUBCAP, S_SUBONE, S_BOUNDS, S_GBOUNDS, S_GAC, S_EXIST, R_LINEAR0, S_LINEAR };   // TRACE_REASONS in mine.js
static u8 *state, *unk, *around;        // of a cell; its closed neighbours; its mine cells
static int *need;                       // sum of the values of its closed neighbours
static int left, clean, wrong;          // empty cells still closed; no mine was moved in this pass; a false proof
static int *tr, trLen;                  // cell, reason + 256 * value of every proven cell, in order
static struct { int *a, head, n; } Q[4];
static u8 *inQ;                         // bit q: in queue q
static int work;                        // left for this piece of the attempt
static void push(int q, int k) {
  if (inQ[k] >> q & 1) return;
  inQ[k] |= 1 << q;
  int at = Q[q].head + Q[q].n++;
  Q[q].a[at < N ? at : at - N] = k;
}
static int pop(int q) {
  int k = Q[q].a[Q[q].head];
  if (++Q[q].head == N) Q[q].head = 0;
  Q[q].n--; inQ[k] &= ~(1 << q);
  return k;
}
static inline void changed(int k) { if (state[k] == OPEN && unk[k]) { inQ[k] &= ~EXAMINED; push(ONE, k); } }
static void decide(int k, int v, int reason) {      // closed cell k is proven to have the value v
  if (v != mines[k]) wrong = 1;                     // never happens; the board would be thrown away
  state[k] = v ? KNOWN : OPEN;
  if (!v) left--;
  if (clean) { tr[trLen++] = k; tr[trLen++] = reason + v * 256; }
  for (int j = 0; j < adjN[k]; j++) { int a = adj[k * NB + j]; unk[a]--; need[a] -= v; changed(a); }
  changed(k);
}
static void ruleOne(int k) {
  int U = unk[k], T = need[k], v, r;
  if (!U) return;
  if (!around[k]) { v = 0; r = R_FLOOD; }           // blank: the game opens its neighbours by itself
  else if (T == -U * capW) { v = -capW; r = v ? S_CAP : R_RULEA; }
  else if (T == U * capB) { v = capB; r = classicMode ? S_NEQU : S_CAP; }
  else if (U == 1) { v = T; r = v ? S_U1 : R_U1ZERO; }
  else return push(L < H ? COMPONENT : PAIR, k);
  for (int j = 0; j < adjN[k]; j++) { int a = adj[k * NB + j]; if (state[a] == CLOSED) decide(a, v, r); }
}
/* two numbers A and B, B having A's closed neighbours and n more: the difference of the numbers is the sum of those n */
static void rulePair(int k) {
  int x = k % W, y = k / W;
  if (!unk[k]) return;
  if (unk[k] <= 5) for (int bx = imax(0, x - 2); bx <= imin(W - 1, x + 2); bx++) for (int by = imax(0, y - 2); by <= imin(H - 1, y + 2); by++) {
    int b = by * W + bx;
    if (state[b] != OPEN || !unk[b] || unk[b] > 5 || unk[b] == unk[k]) continue;
    int more = unk[b] > unk[k], A = more ? k : b, B = more ? b : k, n = unk[B] - unk[A], T = need[B] - need[A];
    if (n > 1 && T != -n * capW && T != n * capB) continue;
    int S[8], m = 0, ax = more ? x : bx, ay = more ? y : by;
    for (int j = 0; j < adjN[B]; j++) {
      int a = adj[B * NB + j];
      if (state[a] == CLOSED && (iabs(a % W - ax) > 1 || iabs(a / W - ay) > 1)) S[m++] = a;
    }
    if (m != n) continue;               // not all of A's closed neighbours are next to B
    int v = T == -n * capW ? -capW : T == n * capB ? capB : T, r = !v ? R_SUB0 : n == 1 ? S_SUBONE : S_SUBCAP;
    for (int i = 0; i < n; i++) decide(S[i], v, r);
    return push(PAIR, k);               // there may be more, after the consequences of this
  }
  push(COMPONENT, k);
}
/* number k and those connected with it through closed cells, nearest first, as the sub-problem; 0: stopped beyond `limit` cells */
static int *subCell;                    // the number behind each constraint
static int collect(int k, int limit) {
  int nv = 0, nc = 0;
  nSub = nSubVars = 0; subCell[nc++] = k; inQ[k] |= COLLECTED;
  for (; nSub < nc && nSubVars <= limit; nSub++) {
    int c = subCell[nSub], off = nv, mine = 0;
    for (int j = 0; j < adjN[c]; j++) {
      int a = adj[c * NB + j];
      if (state[a] == KNOWN) mine = 1;
      if (state[a] != CLOSED) continue;
      if (!localId[a]) {
        subVars[nSubVars++] = a; localId[a] = nSubVars;
        for (int q = 0; q < adjN[a]; q++) { int b = adj[a * NB + q]; if (state[b] == OPEN && !(inQ[b] & COLLECTED)) { inQ[b] |= COLLECTED; subCell[nc++] = b; } }
      }
      subConsVars[nv++] = localId[a] - 1;
    }
    sub[nSub] = {off, nv - off, need[c], hasWhite && !need[c] && !mine};   // isAbs: 0 although not blank, so there is a mine
  }
  for (int i = 0; i < nc; i++) inQ[subCell[i]] &= ~COLLECTED;
  for (int i = 0; i < nSubVars; i++) localId[subVars[i]] = 0;
  work -= nSub;
  return nSub == nc;
}
#include "linear.inc"
static void ruleComponent(int k) {
  if (!unk[k] || inQ[k] & EXAMINED) return;
  int all = collect(k, classicMode && L == H ? 40 : 400), any = 0;
  if (!classicMode) {                   // with one mine per cell these two find nothing that ruleOne does not
    shrinkBounds(nSubVars, sub, nSub, subConsVars, -capW, capB, 0);
    for (int i = 0; i < nSubVars; i++) if (vmin[i] == vmax[i]) {
      any = 1; decide(subVars[i], vmin[i], vmin[i] ? (hasWhite ? S_GBOUNDS : S_BOUNDS) : (hasWhite ? R_GBOUNDS0 : R_BOUNDS0));
    }
    if (any) return;
    if (hasWhite && all && nSubVars <= 48) {
      enforceGAC(nSubVars, sub, nSub, subConsVars, capB, capW);
      for (int i = 0; i < nDec; i++) decide(subVars[decK[i]], decV[i], decV[i] ? S_GAC : R_GAC0);
      if (nDec) return;
    }
  }
  if (all && nSubVars <= (classicMode ? 40 : 20) && nSub <= 64 * 9) {
    summarize(); work -= 50;
    for (int i = 0; i < nSubVars; i++) if (bMin[i] == bMax[i]) { any = 1; decide(subVars[i], bMin[i], bMin[i] ? S_EXIST : R_EXIST0); }
    if (any) return;
  }
  if (L < H && linearPinned(-capW, capB, 0)) {
    for (int i = 0; i < nSubVars; i++) if (pinned[i] != UNKNOWN) decide(subVars[i], pinned[i], pinned[i] ? S_LINEAR : R_LINEAR0);
    return;
  }
  // Nothing more to see until something changes. In 3D, where the area was too big to see all of it, the numbers near k would see almost the same
  int seen = all ? nSub : L < H ? (nSub + 2) / 3 : 1;
  for (int i = 0; i < seen; i++) { inQ[subCell[i]] |= EXAMINED; push(STUCK, subCell[i]); }
}

/* ---------- generator ----------
 * Solve the board; where that gets stuck, move a mine away to anywhere on the board and go on. The moved mines may spoil
 * what was solved before, so start again from the first click until a pass needs no repair: its proofs are the trace.
 * Cut into pieces: genStep() is called while it returns PENDING. */
enum { PENDING = 2 };
static int first, moves;
static void startPass() {
#ifdef STATS
  passes++;
#endif
  memset(state, 0, N); memset(inQ, 0, N); memset(around, 0, N); memset(need, 0, N * sizeof(int));
  for (int q = 0; q < 4; q++) Q[q].head = Q[q].n = 0;
  left = trLen = 0; clean = 1;
  for (int k = 0; k < N; k++) {
    unk[k] = adjN[k];
    if (!mines[k]) left++;
    else for (int j = 0; j < adjN[k]; j++) { int a = adj[k * NB + j]; around[a]++; need[a] += mines[k]; }
  }
  decide(first, 0, R_SEED);
}
static int freeCell() {                 // a random empty cell outside the first 3x3, or -1
  for (int i = 0; i < 20; i++) { int k = randBelow(N); if (!mines[k] && !forbid[k]) return k; }
  return -1;
}
/* The mine cell f as a whole goes to a free cell, opened or not. Boards that are half full or more cannot be solved with
 * the mines spread evenly: after 2 moves per cell the choice gets wider and wider, in favour of a place among other mines. */
static void moveMine(int f) {
  int v = mines[f], t = freeCell();
  if (t < 0) return;
  for (int i = moves / N - 1; i > 0; i--) { int k = freeCell(); if (k >= 0 && around[k] > around[t]) t = k; }
  mines[f] = 0; mines[t] = v;
  for (int j = 0; j < adjN[f]; j++) { int a = adj[f * NB + j]; around[a]--; if (state[f] == KNOWN) unk[a]++; else need[a] -= v; }
  for (int j = 0; j < adjN[t]; j++) { int a = adj[t * NB + j]; around[a]++; if (state[t] == CLOSED) need[a] += v; }
  if (state[t] == OPEN) { state[t] = KNOWN; left++; }    // a known mine: the numbers around it mean the same as before
  state[f] = CLOSED;
  for (int j = 0; j < adjN[f]; j++) changed(adj[f * NB + j]);
  for (int j = 0; j < adjN[t]; j++) changed(adj[t * NB + j]);
}
/* Of 16 random stuck numbers take the one that the fewest mines keep from opening its neighbours: those in closed cells,
 * or with white mines (any sum can be 0) all around it. */
static void repair() {
  int best = NB + 1, from = 0;
  clean = 0; moves++;
  for (int i = 0; i < 16 && Q[STUCK].n;) {
    int at = randBelow(Q[STUCK].n), k = Q[STUCK].a[at], n = 0, empty = 0, f[26];
    if (state[k] == OPEN) for (int j = 0; j < adjN[k]; j++) {
      int a = adj[k * NB + j];
      if (!mines[a]) empty |= state[a] == CLOSED;
      else if (hasWhite || state[a] == CLOSED) f[n++] = a;
    }
    if (!empty) { inQ[k] &= ~(1 << STUCK); Q[STUCK].a[at] = Q[STUCK].a[--Q[STUCK].n]; continue; }
    if (n < best) { best = n; from = f[randBelow(n)]; }
    i++;
  }
  if (best <= NB) return moveMine(from);
  // the rest is closed off by mines: take one of those, if possible one that touches an opened cell as well
  int n = 0, *list = tr;                // free: no trace is written in this pass any more
  best = 0; work -= N >> 2;
  for (int k = 0; k < N; k++) if (mines[k]) {
    int closed = 0, open = 0;
    for (int j = 0; j < adjN[k]; j++) { int a = adj[k * NB + j]; if (state[a] == OPEN) open = 1; else if (!mines[a]) closed = 2; }
    if (!closed || closed + open < best) continue;
    if (closed + open > best) { best = closed + open; n = 0; }
    list[n++] = k;
  }
  moveMine(list[randBelow(n)]);
}
static int genStep() {
  for (work = 20000; work > 0; work--) {
    if (Q[ONE].n) ruleOne(pop(ONE));
    else if (Q[PAIR].n) rulePair(pop(PAIR));
    else if (Q[COMPONENT].n) ruleComponent(pop(COMPONENT));
    else if (!left) { if (clean) return !wrong; startPass(); return PENDING; }
    else if (moves < N * 12 + 1000) repair();
    else return 0;
  }
  return PENDING;
}

/* ---------- exported: one board attempt ---------- */
static int *out;   // [ok, mines ptr, trace ptr, trace ints, mine cells at their cap, mine cells]
static void setup(int w, int h, int layer) {
  W = w; H = h; N = w * h; L = layer > 0 && layer < h ? layer : h; NB = L < H ? 26 : 8;
  heapTop = (unsigned long)&__heap_base;
  out = alloc<int>(16); mines = alloc<int>(N); adj = alloc<int>(N * NB); adjN = alloc<u8>(N);
  buildAdj();
}
static void setupSub(int cells, int numbers) {      // room for a sub-problem of so many variables and constraints
  sub = alloc<Con>(numbers); subConsVars = alloc<int>(numbers * NB); subVars = alloc<int>(cells);
  vmin = alloc<short>(cells); vmax = alloc<short>(cells);
  dom = alloc<unsigned>(cells); decK = alloc<int>(cells); decV = alloc<int>(cells); pinned = alloc<int>(cells);
}
static int *finish(int ok) {
  int cells = 0, maxCells = 0;
  for (int k = 0; k < N; k++) if (mines[k]) { cells++; if (mines[k] > 0 ? mines[k] == capB : -mines[k] == capW) maxCells++; }
#ifdef STATS
  out[6] = moves; out[7] = passes; out[8] = nLin; out[9] = dropped; out[10] = biggest;
#endif
  out[0] = ok; out[1] = (int)(unsigned long)mines; out[2] = (int)(unsigned long)tr; out[3] = trLen; out[4] = maxCells; out[5] = cells;
  return out;
}
extern "C" {
/* an attempt in pieces (main thread): attempt_begin(), then attempt_step() while they return null */
EXPORT(attempt_begin) int *attempt_begin(int w, int h, int num_mines, int max_mines, int num_white, int max_white, int fx, int fy, int layer) {
  setup(w, h, layer);
  int most = imin(400 + NB, N) * NB;    // collect(): up to 400 cells and those of one more number
  setupSub(400 + NB, most); subCell = alloc<int>(most);
  forbid = alloc<u8>(N); state = alloc<u8>(N); unk = alloc<u8>(N); around = alloc<u8>(N); inQ = alloc<u8>(N);
  need = alloc<int>(N); localId = alloc<int>(N); tr = alloc<int>(N * 2);
  for (int q = 0; q < 4; q++) Q[q].a = alloc<int>(N);
  numB = num_mines; maxB = max_mines; numW = num_white; maxW = max_white;
  capB = imax(1, maxB); capW = numW > 0 ? imax(0, maxW) : 0;
  hasWhite = capW > 0; classicMode = !hasWhite && capB == 1;
  first = fy * W + fx; wrong = moves = trLen = 0;
#ifdef STATS
  passes = nLin = dropped = biggest = 0;
#endif
  for (int j = -1; j < adjN[first]; j++) forbid[j < 0 ? first : adj[first * NB + j]] = 1;
  placeable = L < H ? N - adjN[first] - 1 : N;
  initMines();
  for (int k = 0; k < N; k++) if (forbid[k] && mines[k]) {     // no mines in the first 3x3
    int t = freeCell();
    if (t < 0) return finish(0);
    mines[t] = mines[k]; mines[k] = 0;
  }
  startPass();
  return nullptr;
}
EXPORT(attempt_step) int *attempt_step() { int r = genStep(); return r == PENDING ? nullptr : finish(r); }
/* the whole attempt at once (workers) */
EXPORT(attempt) int *attempt(int w, int h, int num_mines, int max_mines, int num_white, int max_white, int fx, int fy, int layer) {
  int *r = attempt_begin(w, h, num_mines, max_mines, num_white, max_white, fx, fy, layer);
  while (!r) r = attempt_step();
  return r;
}

/* ---------- exported: summarize() on its own, for the differential test ----------
 * summary_input(): [len, target, isAbs, var...]*  ->  summary(): [min...n, max...n] */
static int sumIn[64 * 9 * 12], sumOut[128];
EXPORT(summary_input) int *summary_input() { return sumIn; }
EXPORT(summary) int *summary(int n, int nc, int cb, int cw) {
  setup(32, 32, 0); setupSub(N, N);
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
}
#include "one_step.inc"    // exported: one_buffers, one_step (the hint solver)
