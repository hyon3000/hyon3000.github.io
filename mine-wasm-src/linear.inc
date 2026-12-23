/* ---------- 3D: numbers subtracted from each other ----------
 * linearPinned() of mine.js. In 3D a number covers up to 26 cells, so one or two numbers rarely settle a cell. The numbers of an
 * area are taken as equations and subtracted from each other (Gauss-Jordan) to get equations with few cells; these and
 * the original ones narrow down what the cells can be. Cells that touch the same numbers count as one group: only their sum matters.
 * assume: if that settles nothing, try for every group whether one more or one less leads to a contradiction. */
enum { LINEAR_MAX = 16383, UNKNOWN = 1000 };       // an equation with bigger coefficients is dropped (2^n - 1, see `big`)
static int *pinned;                                // per variable: the single value it can have, else UNKNOWN
#ifdef STATS
static int nLin, dropped, biggest, passes;
#endif
static struct { int *at, *g, *c, *target, n; } Eq; // sum of c * group g over at[i]..at[i+1] is target[i]
static int gcd(int a, int b) { a = iabs(a); b = iabs(b); while (b) { int c = a % b; a = b; b = c; } return a; }
static inline int floorDiv(int a, int b) { int q = a / b; return q - (q * b > a); }          // b > 0
static inline int ceilDiv(int a, int b) { return -floorDiv(-a, b); }
static int narrow(int *lo, int *hi) {              // the ranges of the groups; 0: contradiction
  for (int i = Eq.n, at = 0; i > 0; i--, at = at + 1 < Eq.n ? at + 1 : 0) {     // until nothing changes for a whole round
    int low = Eq.target[at], high = low, any = 0;  // the target without the biggest / smallest possible left side
    for (int q = Eq.at[at]; q < Eq.at[at + 1]; q++) { int a = Eq.c[q], g = Eq.g[q]; low -= a * (a > 0 ? hi[g] : lo[g]); high -= a * (a > 0 ? lo[g] : hi[g]); }
    if (low > 0 || high < 0) return 0;
    for (int q = Eq.at[at]; q < Eq.at[at + 1]; q++) {
      int a = Eq.c[q], g = Eq.g[q];
      int x0 = hi[g] + (a > 0 ? ceilDiv(low, a) : ceilDiv(-high, -a)), x1 = lo[g] + (a > 0 ? floorDiv(high, a) : floorDiv(-low, -a));
      if (x0 > lo[g]) { if (a > 0) high -= a * (x0 - lo[g]); else low -= a * (x0 - lo[g]); lo[g] = x0; any = 1; }
      if (x1 < hi[g]) { if (a > 0) low -= a * (x1 - hi[g]); else high -= a * (x1 - hi[g]); hi[g] = x1; any = 1; }
    }
    if (any) i = Eq.n + 1;
  }
  return 1;
}
/* fills pinned[] for the current sub-problem; from/to: range of a variable. Returns how many are pinned; 0 also if there is a contradiction */
static int linearPinned(int from, int to, int assume) {
  unsigned long save = heapTop;
  int n = nSubVars, m = nSub, total = 0, G = 0;
  for (int c = 0; c < m; c++) total += sub[c].len;
  int *ofAt = alloc<int>(n + 2), *of = alloc<int>(total), *group = alloc<int>(n), *size = alloc<int>(n), *one = alloc<int>(n);   // one: a member
  for (int c = 0; c < m; c++) for (int k = 0; k < sub[c].len; k++) ofAt[subConsVars[sub[c].off + k] + 2]++;
  for (int v = 0; v < n; v++) ofAt[v + 2] += ofAt[v + 1];
  for (int c = 0; c < m; c++) for (int k = 0; k < sub[c].len; k++) of[ofAt[subConsVars[sub[c].off + k] + 1]++] = c;
  for (int v = 0; v < n; v++) {
    int len = ofAt[v + 1] - ofAt[v], g = 0;
    for (int same = 0; g < G; g++) {
      int u = one[g]; same = ofAt[u + 1] - ofAt[u] == len;
      for (int q = 0; q < len && same; q++) same = of[ofAt[u] + q] == of[ofAt[v] + q];
      if (same) break;
    }
    if (g == G) one[G++] = v;
    group[v] = g; size[g]++;
  }
  int w = G + 1, *rows = alloc<int>(m * w), *nz = alloc<int>(w), *lo = alloc<int>(G), *hi = alloc<int>(G), terms = 0; u8 *used = alloc<u8>(m);
  for (int g = 0; g < G; g++) {
    lo[g] = from * size[g]; hi[g] = to * size[g];
    for (int q = ofAt[one[g]]; q < ofAt[one[g] + 1]; q++) { rows[of[q] * w + g] = 1; terms++; }
  }
  for (int c = 0; c < m; c++) rows[c * w + G] = sub[c].target;
  Eq.at = alloc<int>(2 * m + 1); Eq.target = alloc<int>(2 * m); Eq.n = 0;
  int *og = alloc<int>(terms), *oat = alloc<int>(m + 1);
  for (int c = 0, t = 0; c < m; c++) { for (int g = 0; g < G; g++) if (rows[c * w + g]) og[t++] = g; oat[c + 1] = t; }
#ifdef STATS
  nLin++; biggest = imax(biggest, m);
#endif
  for (int g = 0; g < G; g++) {                    // group g stays in one equation only
    int p = -1;
    for (int c = 0; c < m; c++) if (!used[c] && rows[c * w + g] && (p < 0 || iabs(rows[c * w + g]) < iabs(rows[p * w + g]))) p = c;
    if (p < 0) continue;
    used[p] = 1;
    int *P = rows + p * w, nn = 0;
    for (int j = 0; j <= G; j++) if (P[j]) nz[nn++] = j;
    for (int c = 0; c < m; c++) {
      int *R = rows + c * w, big = 0;
      if (c == p || !R[g]) continue;
      int d = gcd(R[g], P[g]) * (P[g] < 0 ? -1 : 1), x = R[g] / d, y = P[g] / d;
      if (y == 1) for (int j = 0; j < nn; j++) big |= iabs(R[nz[j]] -= x * P[nz[j]]);
      else {
        int e = 0;
        for (int j = 0; j <= G; j++) e = gcd(e, R[j] = R[j] * y - x * P[j]);
        for (int j = 0; j <= G; j++) { if (e > 1) R[j] /= e; big |= iabs(R[j]); }
      }
      if (big > LINEAR_MAX) {
        memset(R, 0, w * sizeof(int));
#ifdef STATS
        dropped++;
#endif
      }
      work -= nn >> 5;
    }
  }
  for (int i = 0; i < m * w; i++) terms += rows[i] != 0;
  Eq.g = alloc<int>(terms); Eq.c = alloc<int>(terms);
  int t = 0;
  for (int c = 0; c < 2 * m; c++) {                // the reduced equations, then the original ones
    if (c < m) { for (int g = 0; g < G; g++) if (rows[c * w + g]) { Eq.g[t] = g; Eq.c[t++] = rows[c * w + g]; } }
    else for (int q = oat[c - m]; q < oat[c - m + 1]; q++) { Eq.g[t] = og[q]; Eq.c[t++] = 1; }
    if (t > Eq.at[Eq.n]) { Eq.target[Eq.n] = c < m ? rows[c * w + G] : sub[c - m].target; Eq.at[++Eq.n] = t; }
  }
  int found = 0, *lo2 = alloc<int>(G), *hi2 = alloc<int>(G);
  if (narrow(lo, hi)) for (int g = -1; g < G && !found; g++) {
    if (g >= 0) {
      if (lo[g] == hi[g]) continue;
      for (int side = 0; side < 2; side++) {
        for (int j = 0; j < G; j++) { lo2[j] = lo[j]; hi2[j] = hi[j]; }
        if (side) hi2[g]--; else lo2[g]++;
        if (!narrow(lo2, hi2)) { if (side) lo[g] = hi[g]; else hi[g] = lo[g]; narrow(lo, hi); break; }
      }
      if (lo[g] < hi[g]) continue;
    }
    for (int v = 0; v < n; v++) {
      int k = size[group[v]], x = lo[group[v]];
      pinned[v] = x != hi[group[v]] ? UNKNOWN : x == from * k ? from : x == to * k ? to : k == 1 ? x : UNKNOWN;
      found += pinned[v] != UNKNOWN;
    }
    if (!assume) break;
  }
  heapTop = save;
  return found;
}
