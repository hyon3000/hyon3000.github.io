/* Shot search of the two Bubble Shooter versions (auto play / hint), a port of trace / snapCell / resolve / evalShot in ../bubble2d.js
 * and of trace / snapCell / resolve / evalCell in ../bubble3d.js.  Those JavaScript functions stay the reference and the fallback:
 * any change there must be made here too (then run difftest.js).
 * Only the simulation is here.  Choosing the best shot (and its Math.random jitter in 2D) stays in JavaScript, and so do all
 * sines and cosines: the caller writes the direction of every candidate angle into dirs[].  Grid scores are integers. */
typedef signed char i8;
typedef unsigned char u8;
#define EXPORT(n) __attribute__((export_name(n)))

enum { MAXA = 1440 };                       /* most candidate angles of one search (3D: 120 x 12) */
static double dirs[MAXA * 3];
static int hit[MAXA];                       /* cell index where the shot sticks, -1 = nowhere */
static int bounce[MAXA];
static int score[MAXA];
static int cleared[MAXA];                   /* 2D: the shot empties the board (no jitter then) */
static i8 grid[14 * 36];                    /* 2D: 18 rows x 10, 3D: 14 layers x 6 x 6 */

EXPORT("dirs") double *p_dirs(void) { return dirs; }
EXPORT("grid") i8 *p_grid(void) { return grid; }
EXPORT("hit") int *p_hit(void) { return hit; }
EXPORT("bounce") int *p_bounce(void) { return bounce; }
EXPORT("score") int *p_score(void) { return score; }
EXPORT("cleared") int *p_cleared(void) { return cleared; }

static int imax(int a, int b) { return a > b ? a : b; }
static int imin(int a, int b) { return a < b ? a : b; }

/* ---------------------------------------------------------------- 2D ---------------------------------------------------------------- */
#define MAXR 18
#define DANGER 12
#define SHOTS_PER_ROW 2
#define FW 100.0
#define FH 126.0
#define D 10.0
#define R 5.0

static int par;
static int nb2[MAXR * 10][6], nn2[MAXR * 10];       /* neighbour lists for the current parity */

static int odd2(int r) { return (r + par) & 1; }
static int cols(int r) { return odd2(r) ? 9 : 10; }
static double cx(int r, int c) { return odd2(r) ? D + c * D : R + c * D; }
static double cy(int r) { return R + r * (D * __builtin_sqrt(3.0) / 2); }

static void build2(void) {
  for (int r = 0; r < MAXR; r++) for (int c = 0; c < cols(r); c++) {
    int *o = nb2[r * 10 + c], n = 0;
    if (c > 0) o[n++] = r * 10 + c - 1;
    if (c < cols(r) - 1) o[n++] = r * 10 + c + 1;
    for (int dr = -1; dr <= 1; dr += 2) {
      int r2 = r + dr; if (r2 < 0 || r2 >= MAXR) continue;
      for (int t = 0; t < 2; t++) { int c2 = (odd2(r) ? c : c - 1) + t; if (c2 >= 0 && c2 < cols(r2)) o[n++] = r2 * 10 + c2; }
    }
    nn2[r * 10 + c] = n;
  }
}

static int snap2(double x, double y) {
  const double RH = D * __builtin_sqrt(3.0) / 2;
  double v = (y - R) / RH, f = __builtin_floor(v);          /* Math.round */
  int r0 = imax(0, (int)(v - f >= 0.5 ? f + 1 : f)), best = -1; double bd = 1e9;
  for (int r = imax(0, r0 - 2); r <= imin(MAXR - 1, r0 + 2); r++) for (int c = 0; c < cols(r); c++) {
    int q = r * 10 + c;
    if (grid[q] >= 0) continue;
    int sup = r == 0;
    if (!sup) for (int a = 0; a < nn2[q]; a++) if (grid[nb2[q][a]] >= 0) { sup = 1; break; }
    if (!sup) continue;
    double d = (cx(r, c) - x) * (cx(r, c) - x) + (cy(r) - y) * (cy(r) - y);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/* trace the n shots whose directions (dx, dy) are in dirs[] */
EXPORT("trace2") void trace2(int n, int parity) {
  const double RH = D * __builtin_sqrt(3.0) / 2, lim = (D * 0.9) * (D * 0.9);
  par = parity; build2();
  for (int a = 0; a < n; a++) {
    double x = 50.0, y = FH - 9, dx = dirs[2 * a], dy = dirs[2 * a + 1];
    int b = 0, cell = -1;
    for (int step = 0; step < 4000; step++) {
      int stuck = 0;
      x += dx; y += dy;
      if (x < R) { x = 2 * R - x; dx = -dx; b++; } else if (x > FW - R) { x = 2 * (FW - R) - x; dx = -dx; b++; }
      if (y <= R) stuck = 1;
      else {
        int r0 = imax(0, (int)__builtin_floor((y - R - D) / RH)), r1 = imin(MAXR - 1, (int)__builtin_ceil((y - R + D) / RH));
        for (int r = r0; r <= r1 && !stuck; r++) for (int c = 0; c < cols(r); c++) if (grid[r * 10 + c] >= 0) {
          double ex = cx(r, c) - x, ey = cy(r) - y;
          if (ex * ex + ey * ey < lim) { stuck = 1; break; }
        }
      }
      if (stuck) { cell = snap2(x, y); break; }
    }
    hit[a] = cell; bounce[a] = b;
  }
}

static int eval2(int q0, int col, int since, int *empty) {
  i8 g[MAXR * 10]; u8 seen[MAXR * 10]; int grp[MAXR * 10], ng = 1, pops = 0, falls = 0, sc;
  for (int q = 0; q < MAXR * 10; q++) { g[q] = grid[q]; seen[q] = 0; }
  g[q0] = (i8)col; grp[0] = q0; seen[q0] = 1;
  for (int i = 0; i < ng; i++) { int q = grp[i]; for (int a = 0; a < nn2[q]; a++) { int p = nb2[q][a]; if (!seen[p] && g[p] == col) { seen[p] = 1; grp[ng++] = p; } } }
  if (ng >= 3) {
    int stack[MAXR * 10], ns = 0;
    pops = ng;
    for (int i = 0; i < ng; i++) g[grp[i]] = -1;
    for (int q = 0; q < MAXR * 10; q++) seen[q] = 0;
    for (int c = 0; c < cols(0); c++) if (g[c] >= 0) { seen[c] = 1; stack[ns++] = c; }
    for (int i = 0; i < ns; i++) { int q = stack[i]; for (int a = 0; a < nn2[q]; a++) { int p = nb2[q][a]; if (!seen[p] && g[p] >= 0) { seen[p] = 1; stack[ns++] = p; } } }
    for (int r = 0; r < MAXR; r++) for (int c = 0; c < cols(r); c++) { int q = r * 10 + c; if (g[q] >= 0 && !seen[q]) { falls++; g[q] = -1; } }
  }
  int left = 0; for (int q = 0; q < MAXR * 10; q++) if (g[q] >= 0) left++;
  sc = pops * 10 + falls * 30;
  *empty = left == 0;
  if (left == 0) return sc + 1000;
  int mr = -1;
  for (int r = MAXR - 1; r >= 0 && mr < 0; r--) for (int c = 0; c < cols(r); c++) if (g[r * 10 + c] >= 0) { mr = r; break; }
  if (!pops) { int adj = 0; for (int a = 0; a < nn2[q0]; a++) if (g[nb2[q0][a]] == col) adj++; sc += adj * 9 - (q0 / 10) * 3; }
  int mr2 = mr + (since + 1 >= SHOTS_PER_ROW ? 1 : 0);
  sc -= mr2 * 7; if (mr2 >= DANGER - 2) sc -= 80 * (mr2 - DANGER + 3); if (mr2 >= DANGER) sc -= 100000;
  return sc;
}

/* score the traced shots for colour col (after trace2) */
EXPORT("eval2") void eval2_all(int n, int col, int since) {
  static int sc[MAXR * 10], empty[MAXR * 10]; static u8 done[MAXR * 10];
  for (int q = 0; q < MAXR * 10; q++) done[q] = 0;
  for (int a = 0; a < n; a++) {
    int q = hit[a]; if (q < 0) continue;
    if (!done[q]) { done[q] = 1; sc[q] = eval2(q, col, since, &empty[q]); }
    score[a] = sc[q]; cleared[a] = empty[q];
  }
}

/* ---------------------------------------------------------------- 3D ---------------------------------------------------------------- */
#define N 6
#define H 14
#define MAXK 14
#define DK 11
#define STEP 0.12
#define HITR 0.92
#define NC (MAXK * N * N)              /* cell index = k * 36 + i * 6 + j */

static int nb3[NC][6], nn3[NC];

static void build3(void) {
  static const int dir[6][3] = { {1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1} };
  static int built;
  if (built) return;
  built = 1;
  for (int k = 0; k < MAXK; k++) for (int i = 0; i < N; i++) for (int j = 0; j < N; j++) {
    int q = k * N * N + i * N + j, n = 0;
    for (int d = 0; d < 6; d++) {
      int a = k + dir[d][2], b = i + dir[d][0], c = j + dir[d][1];
      if (a >= 0 && a < MAXK && b >= 0 && b < N && c >= 0 && c < N) nb3[q][n++] = a * N * N + b * N + c;
    }
    nn3[q] = n;
  }
}

static int snap3(double x, double y, double z) {
  int ci = (int)__builtin_floor(x), cj = (int)__builtin_floor(y), ck = (int)__builtin_floor(H - z), best = -1; double bd = 1e9;
  for (int k = imax(0, ck - 1); k <= imin(MAXK - 1, ck + 1); k++) for (int i = imax(0, ci - 1); i <= imin(N - 1, ci + 1); i++) for (int j = imax(0, cj - 1); j <= imin(N - 1, cj + 1); j++) {
    int q = k * N * N + i * N + j;
    if (grid[q] >= 0) continue;
    int sup = k == 0;
    if (!sup) for (int a = 0; a < nn3[q]; a++) if (grid[nb3[q][a]] >= 0) { sup = 1; break; }
    if (!sup) continue;
    double px = i + 0.5, py = j + 0.5, pz = H - 0.5 - k;
    double d = (px - x) * (px - x) + (py - y) * (py - y) + (pz - z) * (pz - z);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/* trace the n shots whose directions (dx, dy, dz) are in dirs[] */
EXPORT("trace3") void trace3(int n) {
  const double lim = HITR * HITR;
  build3();
  for (int a = 0; a < n; a++) {
    double x = 3, y = 3, z = 0.5, dx = dirs[3 * a], dy = dirs[3 * a + 1], dz = dirs[3 * a + 2];
    int b = 0, cell = -1;
    for (int step = 0; step < 3000; step++) {
      int stuck = 0, bounced = 0;
      x += dx * STEP; y += dy * STEP; z += dz * STEP;
      if (x < 0.5) { x = 1 - x; dx = -dx; bounced = 1; } else if (x > N - 0.5) { x = 2 * N - 1 - x; dx = -dx; bounced = 1; }
      if (y < 0.5) { y = 1 - y; dy = -dy; bounced = 1; } else if (y > N - 0.5) { y = 2 * N - 1 - y; dy = -dy; bounced = 1; }
      b += bounced;
      if (z >= H - 0.5) stuck = 1;
      else {
        int ci = (int)__builtin_floor(x), cj = (int)__builtin_floor(y), ck = (int)__builtin_floor(H - z);
        for (int k = imax(0, ck - 1); k <= imin(MAXK - 1, ck + 1) && !stuck; k++)
          for (int i = imax(0, ci - 1); i <= imin(N - 1, ci + 1) && !stuck; i++)
            for (int j = imax(0, cj - 1); j <= imin(N - 1, cj + 1); j++) if (grid[k * N * N + i * N + j] >= 0) {
              double ex = i + 0.5 - x, ey = j + 0.5 - y, ez = H - 0.5 - k - z;
              if (ex * ex + ey * ey + ez * ez < lim) { stuck = 1; break; }
            }
      }
      if (stuck) { cell = snap3(x, y, z); break; }
    }
    hit[a] = cell; bounce[a] = b;
  }
}

static int eval3(int q0, int col, int since) {
  i8 g[NC]; u8 seen[NC]; int grp[NC], ng = 1, pops = 0, falls = 0, sc;
  for (int q = 0; q < NC; q++) { g[q] = grid[q]; seen[q] = 0; }
  g[q0] = (i8)col; grp[0] = q0; seen[q0] = 1;
  for (int i = 0; i < ng; i++) { int q = grp[i]; for (int a = 0; a < nn3[q]; a++) { int p = nb3[q][a]; if (!seen[p] && g[p] == col) { seen[p] = 1; grp[ng++] = p; } } }
  if (ng >= 3) {
    int stack[NC], ns = 0;
    pops = ng;
    for (int i = 0; i < ng; i++) g[grp[i]] = -1;
    for (int q = 0; q < NC; q++) seen[q] = 0;
    for (int q = 0; q < N * N; q++) if (g[q] >= 0) { seen[q] = 1; stack[ns++] = q; }
    for (int i = 0; i < ns; i++) { int q = stack[i]; for (int a = 0; a < nn3[q]; a++) { int p = nb3[q][a]; if (!seen[p] && g[p] >= 0) { seen[p] = 1; stack[ns++] = p; } } }
    for (int q = 0; q < NC; q++) if (g[q] >= 0 && !seen[q]) { falls++; g[q] = -1; }
  }
  int left = 0; for (int q = 0; q < NC; q++) if (g[q] >= 0) left++;
  sc = pops * 10 + falls * 30;
  if (left == 0) return sc + 1000;
  int mr = -1;
  for (int q = NC - 1; q >= 0; q--) if (g[q] >= 0) { mr = q / (N * N); break; }
  if (!pops) { int adj = 0; for (int a = 0; a < nn3[q0]; a++) if (g[nb3[q0][a]] == col) adj++; sc += adj * 7 - (q0 / (N * N)) * 3; }
  int mr2 = mr + (since + 1 >= SHOTS_PER_ROW ? 1 : 0);
  sc -= mr2 * 7; if (mr2 >= DK - 2) sc -= 80 * (mr2 - DK + 3); if (mr2 >= DK) sc -= 100000;
  return sc;
}

/* score the traced shots for colour col (after trace3) */
EXPORT("eval3") void eval3_all(int n, int col, int since) {
  static int sc[NC]; static u8 done[NC];
  for (int q = 0; q < NC; q++) done[q] = 0;
  for (int a = 0; a < n; a++) {
    int q = hit[a]; if (q < 0) continue;
    if (!done[q]) { done[q] = 1; sc[q] = eval3(q, col, since); }
    score[a] = sc[q];
  }
}
