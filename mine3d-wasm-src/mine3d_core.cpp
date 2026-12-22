// Port of solveonestep3D (../3dmine.html), which stays the reference and the fallback.
// Same scan order, same tie breaks, same reason codes. Any change there must be mirrored here
// (then ./build.sh and node difftest.js ..).
// Not ported: step (3), the optional _enforceGACSigned hook. 3dmine.html defines no such function,
// and ../mine3d-engine.js leaves the call to the JavaScript path if one ever exists.
// Cell index = x + W*(y + H*z), so "smallest (z,y,x)" is "smallest index".

typedef unsigned char u8;
#define EXPORT(n) __attribute__((export_name(#n)))
extern "C" {
extern u8 __heap_base;
void *memset(void *d, int c, unsigned long n) { u8 *p = (u8 *)d; while (n--) *p++ = (u8)c; return d; }
}
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }

static unsigned long heapTop;
template <class T> static T *alloc(unsigned long n) {   // zero filled
  heapTop = (heapTop + 15) & ~15ul;
  T *p = (T *)heapTop;
  heapTop += n * sizeof(T);
  unsigned long have = (unsigned long)__builtin_wasm_memory_size(0) << 16;
  if (heapTop > have && __builtin_wasm_memory_grow(0, (heapTop - have + 65535) >> 16) == (unsigned long)-1)
    __builtin_trap();
  memset(p, 0, n * sizeof(T));
  return p;
}

static int W, H, D, N;
static int *io;                         // near[N], flags[N] (signed), opened[N]

extern "C" EXPORT(buffers) int *buffers(int w, int h, int d) {
  W = w; H = h; D = d; N = w * h * d;
  heapTop = (unsigned long)&__heap_base;
  io = alloc<int>(3ul * N);
  return io;
}

// neighbors26 order: dz outer, dy, dx inner
static inline int neighbours(int k, int *out) {
  int x = k % W, y = (k / W) % H, z = k / (W * H), n = 0;
  for (int dz = -1; dz <= 1; dz++) {
    if (z + dz < 0 || z + dz >= D) continue;
    for (int dy = -1; dy <= 1; dy++) {
      if (y + dy < 0 || y + dy >= H) continue;
      for (int dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= W || (!dx && !dy && !dz)) continue;
        out[n++] = k + dx + W * (dy + H * dz);
      }
    }
  }
  return n;
}

struct Con { int off, len, target, isAbs; };
enum { R_TRUE0 = 1, R_U1ZERO, R_U1EXACT, R_RULEA, R_NEQU, R_CAP, R_SUBONE0, R_SUBONE, R_SUB0, R_SUBCAP,
       R_GBOUNDS0, R_BOUNDS0, R_GBOUNDS, R_BOUNDS };

static int out[4];                      // kind (0 none, 1 open, 2 markMine), cell, reason, val
static int *res(int kind, int k, int reason, int val) { out[0] = kind; out[1] = k; out[2] = reason; out[3] = val; return out; }

extern "C" EXPORT(step) int *step(int capB, int capW, int numWhite) {
  const int *nearv = io, *flags = io + N, *opened = io + 2 * N;
  const int hw = numWhite > 0 && capW > 0, classic = !hw && imax(1, capB) == 1;
  int adj[26];
  heapTop = (unsigned long)(io + 3ul * N);

  for (int k = 0; k < N; k++) {                                   // (A) true zeros
    if (!opened[k] || nearv[k] != 0) continue;
    int n = neighbours(k, adj), bad = 0;
    for (int i = 0; i < n; i++) if (flags[adj[i]]) { bad = 1; break; }
    if (bad) continue;
    for (int i = 0; i < n; i++) if (!opened[adj[i]] && !flags[adj[i]]) return res(1, adj[i], R_TRUE0, 0);
  }

  // (B) constraints; variables are numbered in order of first appearance
  int nOpen = 0;
  for (int k = 0; k < N; k++) if (opened[k] && nearv[k]) nOpen++;
  int *varIdx = alloc<int>(N), *vars = alloc<int>(N);             // varIdx holds id + 1
  Con *cons = alloc<Con>(nOpen);
  int *cv = alloc<int>(26ul * nOpen);
  int nVars = 0, nCons = 0, nv = 0;
  for (int k = 0; k < N; k++) {
    if (!opened[k]) continue;
    int raw = nearv[k]; if (raw == 0) continue;
    int target = raw == 1000 ? 0 : raw, isAbs = raw == 1000, absFixed = 0, off = nv;
    int n = neighbours(k, adj);
    for (int i = 0; i < n; i++) {
      int a = adj[i];
      if (opened[a]) continue;
      int f = flags[a];
      if (f) { target -= f; absFixed += f < 0 ? -f : f; continue; }
      if (!varIdx[a]) { vars[nVars++] = a; varIdx[a] = nVars; }
      cv[nv++] = varIdx[a] - 1;
    }
    if (isAbs && absFixed > 0) isAbs = 0;
    if (nv > off || isAbs) cons[nCons++] = {off, nv - off, target, isAbs};
  }
  if (!nVars || !nCons) return res(0, 0, 0, 0);

  for (int ci = 0; ci < nCons; ci++) {                            // (2-1) single constraint
    const Con &c = cons[ci]; const int *vs = cv + c.off; int U = c.len, T = c.target;
    if (U <= 0) continue;
    if (U == 1) {
      int k = vars[vs[0]];
      if (c.isAbs && T == 0) continue;
      if (T == 0 && !c.isAbs) return res(1, k, R_U1ZERO, 0);
      if (T != 0) { if (T < -capW || T > capB) continue; return res(2, k, R_U1EXACT, T); }
    }
    if (!hw) {
      if (!c.isAbs && T == 0) return res(1, vars[vs[0]], R_RULEA, 0);
      if (classic && !c.isAbs && T == U) return res(2, vars[vs[0]], R_NEQU, 1);
      if (!classic && !c.isAbs && T == U * capB) return res(2, vars[vs[0]], R_CAP, capB);
    }
  }

  {                                                               // (2-2) subsets
    int *smallIds = alloc<int>(nCons), ns = 0;
    for (int ci = 0; ci < nCons; ci++) if (!cons[ci].isAbs && cons[ci].len > 0 && cons[ci].len <= 8) smallIds[ns++] = ci;
    // for each variable, the small constraints containing it (ascending): only those can be supersets
    int *start = alloc<int>(nVars + 1), *fill = alloc<int>(nVars);
    for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) start[cv[c.off + k] + 1]++; }
    for (int v = 0; v < nVars; v++) start[v + 1] += start[v];
    int *list = alloc<int>(start[nVars]);
    for (int i = 0; i < ns; i++) { const Con &c = cons[smallIds[i]]; for (int k = 0; k < c.len; k++) { int v = cv[c.off + k]; list[start[v] + fill[v]++] = i; } }
    int *mark = alloc<int>(nVars);                                // mark[v] == i+1: v is in A
    for (int i = 0; i < ns; i++) {
      const Con &A = cons[smallIds[i]]; const int *av = cv + A.off;
      for (int k = 0; k < A.len; k++) mark[av[k]] = i + 1;
      for (int q = start[av[0]]; q < start[av[0] + 1]; q++) {
        int j = list[q]; if (j == i) continue;
        const Con &B = cons[smallIds[j]]; const int *bv = cv + B.off;
        if (B.len < A.len) continue;
        int S[8], nS = 0, shared = 0;
        for (int b = 0; b < B.len; b++) { if (mark[bv[b]] == i + 1) shared++; else S[nS++] = bv[b]; }
        if (shared != A.len || !nS) continue;
        int delta = B.target - A.target;
        if (nS == 1) {
          int k = vars[S[0]];
          if (delta == 0) return res(1, k, R_SUBONE0, 0);
          if (delta < -capW || delta > capB) continue;
          return res(2, k, R_SUBONE, delta);
        }
        if (!hw && (delta == 0 || delta == nS * capB)) {
          int best = vars[S[0]];
          for (int s = 1; s < nS; s++) best = imin(best, vars[S[s]]);
          return delta == 0 ? res(1, best, R_SUB0, 0) : res(2, best, R_SUBCAP, capB);
        }
      }
    }
  }

  {                                                               // (2-3) bounds (Int16Array in the JS)
    short *vmin = alloc<short>(nVars), *vmax = alloc<short>(nVars);
    for (int v = 0; v < nVars; v++) { vmin[v] = (short)(hw ? -capW : 0); vmax[v] = (short)capB; }
    for (int iter = 0; iter < 10; iter++) {
      int any = 0;
      for (int ci = 0; ci < nCons; ci++) {
        const Con &c = cons[ci];
        if (c.isAbs || c.len == 0) continue;
        const int *vs = cv + c.off;
        int sumMin = 0, sumMax = 0;
        for (int k = 0; k < c.len; k++) { sumMin += vmin[vs[k]]; sumMax += vmax[vs[k]]; }
        for (int k = 0; k < c.len; k++) {
          int id = vs[k];
          int othersMin = sumMin - vmin[id], othersMax = sumMax - vmax[id];
          int newMin = imax(vmin[id], c.target - othersMax);
          int newMax = imin(vmax[id], c.target - othersMin);
          if (newMin > vmin[id]) { vmin[id] = (short)newMin; any = 1; }
          if (newMax < vmax[id]) { vmax[id] = (short)newMax; any = 1; }
        }
      }
      if (!any) break;
    }
    int best = -1, bv = 0;
    for (int id = 0; id < nVars; id++)
      if (vmin[id] == vmax[id] && (best < 0 || vars[id] < best)) { best = vars[id]; bv = vmin[id]; }
    if (best >= 0) return bv == 0 ? res(1, best, hw ? R_GBOUNDS0 : R_BOUNDS0, 0) : res(2, best, hw ? R_GBOUNDS : R_BOUNDS, bv);
  }
  return res(0, 0, 0, 0);
}
