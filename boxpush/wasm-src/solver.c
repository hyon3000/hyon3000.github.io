// Box Push push solver (A* over pushes): the WASM twin of search() in ../core.js. Same expansion order, same tie-breaking, same
// f64 arithmetic, so it returns the same pushes; core.js turns them into the walk + push letters. Keep the two in step.
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32;
#define IMPORT(n) __attribute__((import_module("env"), import_name(n)))
#define EXPORT(n) __attribute__((export_name(n)))
IMPORT("now") double now(void);

#define MAXC 4096
#define MAXB 64
#define PAGE 65536u
#define LIMIT_PAGES 8192u                    // 512 MB: give up (-3) rather than take the tab down

static int in[MAXC * 2 + MAXB];              // wall[NC], goals[ng], boxes[nb]
EXPORT("input") int *input(void) { return in; }

static int W, H, D, NC, ND, NB, NG;
static u8 wall[MAXC], goal[MAXC];
static int nbr[MAXC][6], dist[MAXC];

/* ---- arena: everything a search allocates, dropped at the start of the next one ---- */
extern u8 __heap_base;
static u32 top;
static int oom;
static void *alloc(u32 n) {
  u32 p = (top + 7u) & ~7u, end = p + n, have = __builtin_wasm_memory_size(0);
  if (end < p || end / PAGE >= LIMIT_PAGES) { oom = 1; return 0; }
  if (end > have * PAGE && __builtin_wasm_memory_grow(0, (end - have * PAGE + PAGE - 1) / PAGE) == (__SIZE_TYPE__)-1) { oom = 1; return 0; }
  top = end; return (void *)p;
}

typedef struct { double f; int g, parent; u16 player, stand, m; u8 dir; u16 bx[]; } Node;     // bx: NB boxes in play order, then NB sorted
#define CB 14
#define CN (1 << CB)
#define NCHUNK 1024
static u8 *nchunk[NCHUNK];
static int *hchunk[NCHUNK];
static u32 stride;
static int nNodes, nHeap;
static int *tab; static u32 tabCap;

static Node *node(int i) { return (Node *)(nchunk[i >> CB] + (u32)(i & (CN - 1)) * stride); }
#define HEAP(k) hchunk[(k) >> CB][(k) & (CN - 1)]

static int newNode(void) {
  if ((nNodes & (CN - 1)) == 0) {
    if ((nNodes >> CB) >= NCHUNK) { oom = 1; return -1; }
    nchunk[nNodes >> CB] = alloc(stride * CN); hchunk[nNodes >> CB] = alloc(sizeof(int) * CN);
    if (oom) return -1;
  }
  return nNodes;
}

/* ---- visited set: (sorted boxes, smallest reachable cell) ---- */
static u32 hashKey(const u16 *s, int m) {
  u32 h = 2166136261u ^ (u32)m;
  for (int i = 0; i < NB; i++) h = (h ^ s[i]) * 16777619u;
  return h ^ (h >> 15);
}
static int same(const Node *n, const u16 *s, int m) {
  if (n->m != m) return 0;
  for (int i = 0; i < NB; i++) if (n->bx[NB + i] != s[i]) return 0;
  return 1;
}
static u32 slot(const u16 *s, int m) {          // the slot holding this key, or the empty one for it
  u32 k = hashKey(s, m) & (tabCap - 1);
  while (tab[k] && !same(node(tab[k] - 1), s, m)) k = (k + 1) & (tabCap - 1);
  return k;
}
static void growTab(void) {
  u32 cap = tabCap * 2; int *t = alloc(cap * sizeof(int));
  if (!t) return;
  __builtin_memset(t, 0, cap * sizeof(int));
  tab = t; tabCap = cap;
  for (int i = 0; i < nNodes; i++) { Node *n = node(i); tab[slot(n->bx + NB, n->m)] = i + 1; }
}

static void push(int i) {
  int k = nHeap++; HEAP(k) = i;
  while (k > 0) { int p = (k - 1) >> 1; if (node(HEAP(p))->f <= node(HEAP(k))->f) break; int t = HEAP(p); HEAP(p) = HEAP(k); HEAP(k) = t; k = p; }
}
static int pop(void) {
  int res = HEAP(0); nHeap--; int last = HEAP(nHeap);
  if (nHeap) {
    HEAP(0) = last; int k = 0;
    for (;;) {
      int l = 2 * k + 1, r = l + 1, m = k;
      if (l < nHeap && node(HEAP(l))->f < node(HEAP(m))->f) m = l;
      if (r < nHeap && node(HEAP(r))->f < node(HEAP(m))->f) m = r;
      if (m == k) break;
      int t = HEAP(m); HEAP(m) = HEAP(k); HEAP(k) = t; k = m;
    }
  }
  return res;
}

/* ---- board ---- */
static const int DX[6] = { 0, 0, -1, 1, 0, 0 }, DY[6] = { -1, 1, 0, 0, 0, 0 }, DZ[6] = { 0, 0, 0, 0, 1, -1 };
static int queue[MAXC];
static void reach(const u8 *bx, int player, u8 *seen) {
  __builtin_memset(seen, 0, NC);
  int n = 1; queue[0] = player; seen[player] = 1;
  for (int i = 0; i < n; i++) for (int d = 0; d < ND; d++) {
    int c = nbr[queue[i]][d];
    if (c >= 0 && !wall[c] && !bx[c] && !seen[c]) { seen[c] = 1; queue[n++] = c; }
  }
}
static int lowest(const u8 *seen) { int m = 0; while (!seen[m]) m++; return m; }
static int hOf(const u16 *boxes) { int s = 0; for (int i = 0; i < NB; i++) { int d = dist[boxes[i]]; if (d < 0) return -1; s += d; } return s; }
static void sortBoxes(const u16 *a, u16 *s) {
  for (int i = 0; i < NB; i++) { u16 v = a[i]; int j = i; while (j > 0 && s[j - 1] > v) { s[j] = s[j - 1]; j--; } s[j] = v; }
}
static void deadTable(const int *goals) {
  int n = 0;
  for (int c = 0; c < NC; c++) dist[c] = -1;
  for (int i = 0; i < NG; i++) { dist[goals[i]] = 0; queue[n++] = goals[i]; }        // NG <= NC and goals are distinct
  for (int i = 0; i < n; i++) for (int d = 0; d < ND; d++) {
    int prev = nbr[queue[i]][d ^ 1], stand = prev >= 0 ? nbr[prev][d ^ 1] : -1;
    if (prev >= 0 && stand >= 0 && !wall[prev] && !wall[stand] && dist[prev] < 0) { dist[prev] = dist[queue[i]] + 1; queue[n++] = prev; }
  }
}
static int blocked(const u8 *bx, int x, int y) { if (x < 0 || y < 0 || x >= W || y >= H) return 1; int k = y * W + x; return wall[k] || bx[k]; }
static int frozen(const u8 *bx, int c) {
  if (D > 1) return 0;
  int x = c % W, y = c / W;
  for (int sx = -1; sx <= 1; sx += 2) for (int sy = -1; sy <= 1; sy += 2) {
    if (blocked(bx, x + sx, y) && blocked(bx, x, y + sy) && blocked(bx, x + sx, y + sy)) {
      int cells[4] = { c, y * W + x + sx, (y + sy) * W + x, (y + sy) * W + x + sx }, allGoal = 1;
      for (int i = 0; i < 4; i++) { int k = cells[i]; if (k >= 0 && k < W * H && !wall[k] && !goal[k]) allGoal = 0; }
      if (!allGoal) return 1;
    }
  }
  return 0;
}

static int out[2 * 65536];                    // (stand, direction) of each push, first push first
EXPORT("output") int *output(void) { return out; }
static double expanded;
EXPORT("expanded") double getExpanded(void) { return expanded; }

// >= 0: number of pushes, -1: no solution, -2: out of time / budget, -3: out of memory
EXPORT("solve") int solve(int w, int h, int d, int ng, int nb, int player, double limitMs, double maxExp) {
  W = w; H = h; D = d; NC = w * h * d; ND = d > 1 ? 6 : 4; NG = ng; NB = nb;
  double t0 = now();
  __builtin_memset(goal, 0, NC);
  for (int c = 0; c < NC; c++) wall[c] = in[c] != 0;
  const int *goals = in + NC, *boxes0 = in + NC + NG;
  for (int i = 0; i < NG; i++) goal[goals[i]] = 1;
  for (int c = 0; c < NC; c++) {
    int x = c % W, y = (c / W) % H, z = c / (W * H);
    for (int k = 0; k < 6; k++) {
      int X = x + DX[k], Y = y + DY[k], Z = z + DZ[k];
      nbr[c][k] = (X < 0 || Y < 0 || Z < 0 || X >= W || Y >= H || Z >= D) ? -1 : (Z * H + Y) * W + X;
    }
  }
  deadTable(goals);
  expanded = 0;
  u16 start[MAXB], sorted[MAXB], next[MAXB];
  for (int i = 0; i < NB; i++) start[i] = boxes0[i];
  int h0 = hOf(start); if (h0 < 0) return -1;

  top = (u32)&__heap_base; oom = 0; nNodes = 0; nHeap = 0;
  stride = (sizeof(Node) + 2 * NB * sizeof(u16) + 7u) & ~7u;
  tabCap = 1u << 12; tab = alloc(tabCap * sizeof(int)); if (!tab) return -3;
  __builtin_memset(tab, 0, tabCap * sizeof(int));

  static u8 bxset[MAXC], rc[MAXC], nrc[MAXC];
  __builtin_memset(bxset, 0, NC);
  for (int i = 0; i < NB; i++) bxset[start[i]] = 1;
  reach(bxset, player, rc);
  if (newNode() < 0) return -3;
  {
    Node *n = node(0); n->f = 1.6 * h0; n->g = 0; n->parent = -1; n->player = player; n->stand = 0; n->dir = 0; n->m = lowest(rc);
    __builtin_memcpy(n->bx, start, NB * sizeof(u16)); sortBoxes(start, n->bx + NB);
    nNodes = 1; tab[slot(n->bx + NB, n->m)] = 1; push(0);
  }
  double exp = 0; u32 tick = 0; int goalNode = -1;
  while (nHeap) {
    if (++exp > maxExp) { expanded = exp - 1; return -2; }
    if ((++tick & 255) == 0 && now() - t0 > limitMs) { expanded = exp; return -2; }
    int ci = pop(); Node *nd = node(ci);
    if (hOf(nd->bx) == 0) { goalNode = ci; break; }
    __builtin_memset(bxset, 0, NC);
    for (int i = 0; i < NB; i++) bxset[nd->bx[i]] = 1;
    reach(bxset, nd->player, rc);
    for (int i = 0; i < NB; i++) for (int k = 0; k < ND; k++) {
      int b = nd->bx[i], stand = nbr[b][k ^ 1], dest = nbr[b][k];
      if (stand < 0 || dest < 0 || !rc[stand] || wall[dest] || bxset[dest] || dist[dest] < 0) continue;
      bxset[b] = 0; bxset[dest] = 1;
      int bad = frozen(bxset, dest);
      bxset[b] = 1; bxset[dest] = 0;
      if (bad) continue;
      __builtin_memcpy(next, nd->bx, NB * sizeof(u16)); next[i] = dest;
      static u8 nbx[MAXC];
      __builtin_memset(nbx, 0, NC);
      for (int j = 0; j < NB; j++) nbx[next[j]] = 1;
      reach(nbx, b, nrc);
      int m = lowest(nrc); sortBoxes(next, sorted);
      u32 s = slot(sorted, m);
      if (tab[s]) continue;
      int hh = hOf(next), id = newNode(); if (id < 0) { expanded = exp; return -3; }
      Node *c = node(id); c->f = nd->g + 1 + 1.6 * hh; c->g = nd->g + 1; c->parent = ci; c->player = b; c->stand = stand; c->dir = k; c->m = m;
      __builtin_memcpy(c->bx, next, NB * sizeof(u16)); __builtin_memcpy(c->bx + NB, sorted, NB * sizeof(u16));
      nNodes++; tab[s] = id + 1; push(id);
      if ((u32)nNodes * 2 > tabCap) { growTab(); if (oom) { expanded = exp; return -3; } }
    }
  }
  expanded = exp;
  if (goalNode < 0) return -1;
  int len = 0;
  for (int k = goalNode; node(k)->parent >= 0; k = node(k)->parent) len++;
  if (len > 65536) return -3;
  int at = len;
  for (int k = goalNode; node(k)->parent >= 0; k = node(k)->parent) { at--; out[2 * at] = node(k)->stand; out[2 * at + 1] = node(k)->dir; }
  return len;
}
