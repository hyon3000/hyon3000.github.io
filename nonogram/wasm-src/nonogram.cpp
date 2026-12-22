// Nonogram generation loop (port of generate() and the line propagation of ../core.js; core.js stays the reference).
// The line solver works on bit masks: bit i = "cell i" / "the first i cells". It is exact, like solveLine(), and the
// fixpoint of the propagation is unique, so the generator sees the same undetermined cells as the JS code.
// Lines are limited to 62 cells; core.js keeps larger boards on the JS path.
typedef unsigned long long u64;
typedef signed char i8;

extern "C" double rnd();  // the caller's generator (Math.random or opts.rng): same numbers, same order

#define MAX_TOTAL 4096
#define MAX_LINES 1024
#define MAX_LEN 62

// filled in by core.js
int lineStart[MAX_LINES + 1];
int lineCells[MAX_TOTAL * 3];
int cellStart[MAX_TOTAL + 1];
int cellLines[MAX_TOTAL * 3];
i8 sol[MAX_TOTAL];

static i8 st[MAX_TOTAL];
static int clueStart[MAX_LINES + 1], clueLen[MAX_LINES], clue[MAX_TOTAL * 3];
static int queue[MAX_LINES], perm[MAX_TOTAL], unk[MAX_TOTAL], alt[MAX_TOTAL];
static i8 inq[MAX_LINES];
static int outTries, outFlips;

extern "C" {
int *ptr_lineStart() { return lineStart; }
int *ptr_lineCells() { return lineCells; }
int *ptr_cellStart() { return cellStart; }
int *ptr_cellLines() { return cellLines; }
i8 *ptr_sol() { return sol; }
int tries() { return outTries; }
int flips() { return outFlips; }
}

// spread every bit of g upwards / downwards through the positions allowed by p
static inline u64 up(u64 g, u64 p) { for (int s = 1; s < 64; s <<= 1) { g |= p & (g << s); p &= p << s; } return g; }
static inline u64 down(u64 g, u64 p) { for (int s = 1; s < 64; s <<= 1) { g |= p & (g >> s); p &= p >> s; } return g; }

// F = known filled, E = known empty. On success returns the cells that are certainly filled / empty.
static bool solveLine(const int *c, int k, int n, u64 F, u64 E, u64 &outF, u64 &outE) {
  u64 all = (1ULL << n) - 1;
  if (k == 0) { if (F) return false; outF = 0; outE = all; return true; }
  u64 pre[MAX_LEN / 2 + 2], suf[MAX_LEN / 2 + 2], starts[MAX_LEN / 2 + 2], fit[MAX_LEN / 2 + 2];
  u64 notF = all & ~F;
  pre[0] = up(1, notF << 1);
  for (int j = 0; j < k; j++) {
    int L = c[j];
    u64 f = ~E & all;                       // fit: block of length L may start here
    int have = 1; while (have * 2 <= L) { f &= f >> have; have *= 2; }
    if (L > have) f &= f >> (L - have);
    fit[j] = f;
    starts[j] = (((pre[j] & notF) << 1) | (j == 0 ? 1 : 0)) & f;
    pre[j + 1] = up(starts[j] << L, notF << 1);
  }
  if (!((pre[k] >> n) & 1)) return false;
  u64 fill = 0;
  suf[k] = down(1ULL << n, notF);
  for (int j = k - 1; j >= 0; j--) {
    int L = c[j];
    u64 ends = ((suf[j + 1] >> 1) & notF) | (j == k - 1 ? 1ULL << n : 0);
    u64 s = (ends >> L) & fit[j];
    suf[j] = down(s, notF);
    u64 v = s & starts[j];
    int have = 1; while (have * 2 <= L) { v |= v << have; have *= 2; }
    if (L > have) v |= v << (L - have);
    fill |= v;
  }
  u64 empty = 0;
  for (int j = 0; j <= k; j++) empty |= pre[j] & (suf[j] >> 1);
  empty &= notF;
  if (all & ~(fill | empty)) return false;
  outF = (fill & ~empty) | F;
  outE = (empty & ~fill) | E;
  return true;
}

// propagate every line to the fixpoint; returns the number of undetermined cells (left in st as -1)
static int propagate(int nl, int total) {
  int head = 0, size = nl;
  for (int li = 0; li < nl; li++) { queue[li] = li; inq[li] = 1; }
  __builtin_memset(st, -1, total);
  while (size) {
    int li = queue[head]; head = head + 1 == nl ? 0 : head + 1; size--; inq[li] = 0;
    const int *cells = lineCells + lineStart[li];
    int n = lineStart[li + 1] - lineStart[li];
    u64 F = 0, E = 0, nF, nE;
    for (int i = 0; i < n; i++) { i8 v = st[cells[i]]; F |= (u64)(v == 1) << i; E |= (u64)(v == 0) << i; }
    if (!solveLine(clue + clueStart[li], clueLen[li], n, F, E, nF, nE)) return -1;
    u64 changed = (nF ^ F) | (nE ^ E);
    while (changed) {
      int i = __builtin_ctzll(changed); changed &= changed - 1;
      int cell = cells[i];
      st[cell] = (nF >> i) & 1 ? 1 : 0;
      for (int b = cellStart[cell]; b < cellStart[cell + 1]; b++) {
        int l2 = cellLines[b];
        if (l2 != li && !inq[l2]) { inq[l2] = 1; int t = head + size; queue[t >= nl ? t - nl : t] = l2; size++; }
      }
    }
  }
  int u = 0;
  for (int i = 0; i < total; i++) u += st[i] < 0;
  return u;
}

static void computeClues(int nl) {
  int at = 0;
  for (int li = 0; li < nl; li++) {
    int run = 0; clueStart[li] = at;
    for (int b = lineStart[li]; b < lineStart[li + 1]; b++) {
      if (sol[lineCells[b]] == 1) run++;
      else if (run) { clue[at++] = run; run = 0; }
    }
    if (run) clue[at++] = run;
    clueLen[li] = at - clueStart[li];
  }
}

// Math.floor(rnd() * len)
static inline int pick(int len) { return (int)__builtin_floor(rnd() * len); }

// returns 1 with the solution in sol[], or 0 after maxTries
extern "C" int generate(int nl, int total, double dr0, double dr1, double maxTries, int maxIter) {
  int t = 0, fl = 0;
  while (t < maxTries) {
    t++;
    double p = dr0 + rnd() * (dr1 - dr0);
    double x = p * total, r = __builtin_floor(x);
    int cnt = (int)(x - r >= 0.5 ? r + 1 : r);   // Math.round
    __builtin_memset(sol, 0, total);
    for (int i = 0; i < total; i++) perm[i] = i;
    for (int i = total - 1; i > 0; i--) { int j = pick(i + 1), tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp; }
    for (int i = 0; i < cnt && i < total; i++) sol[perm[i]] = 1;
    for (int it = 0; it < maxIter; it++) {
      computeClues(nl);
      if (propagate(nl, total) == 0) {
        double d = (double)cnt / total;
        if (d >= dr0 - 0.02 && d <= dr1 + 0.02 && cnt > 0) { outTries = t; outFlips = fl; return 1; }
        break;
      }
      int nu = 0;
      for (int i = 0; i < total; i++) if (st[i] < 0) unk[nu++] = i;
      int u = unk[pick(nu)];
      double d2 = (double)cnt / total;
      if ((sol[u] == 1 && d2 < dr0 + 0.01) || (sol[u] == 0 && d2 > dr1 - 0.01)) {
        int na = 0;
        for (int i = 0; i < nu; i++) if (sol[unk[i]] != sol[u]) alt[na++] = unk[i];
        if (na) u = alt[pick(na)];
      }
      cnt += sol[u] ? -1 : 1; sol[u] = sol[u] ? 0 : 1; fl++;
    }
  }
  return 0;
}
