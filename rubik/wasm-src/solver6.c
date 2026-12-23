/* Kernel of the solver of all cubes with 6 and more layers (solver6-core.js).  Beam searches over single layer turns; value of a state = sum of learned tables (solver6-w*.js).
   Turn = (axis a: 0 x, 1 y, 2 z; layer l: 0 = positive end ... n-1; t = 1..3 quarter turns about the positive axis).  Faces U R F D L B = 0..5.
   Centres: the inner layers +-c form "types"; every pair of types (i, j) cuts a 6-layer cube out of the big one (layers +i +j -j -i), the middle layer of odd n is a type whose two layers always turn together.
   A colour class on such a small cube = 96 bits, held as the three sets of rings: r[a] = 4 layers x 16 bits (4 faces x 4 places), so that a turn of a layer is a rotation of 16 bits. */
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef unsigned long long u64; typedef short i16; typedef int i32;
#ifdef __wasm__
#define EX __attribute__((visibility("default")))
extern u8 __heap_base; static u32 hp;
static void *get(u32 n) { if (!hp) hp = (u32)&__heap_base + 15 & ~15u; u32 p = hp; hp = hp + n + 15 & ~15u; u32 have = __builtin_wasm_memory_size(0) << 16; if (hp > have && __builtin_wasm_memory_grow(0, (hp - have + 65535) >> 16) == -1) return 0; return (void *)p; }
void *memset(void *d, int c, unsigned long n) { u8 *p = d; while (n--) *p++ = (u8)c; return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *p = d; const u8 *q = s; while (n--) *p++ = *q++; return d; }
#else
#define EX
#include <stdlib.h>
#include <string.h>
#include <time.h>
static void *get(u32 n) { return calloc(n + 15 & ~15u, 1); }
#endif

/* ---------- geometry of the 6-layer cube ---------- */
static const signed char FA[6] = {1, 0, 2, 1, 0, 2}, FS[6] = {1, 1, 1, -1, -1, -1}, FOF[3][2] = {{1, 4}, {0, 3}, {2, 5}};
typedef struct { u64 r[3]; } St;
static u64 XT[3][4][4][16], OB[6][4][4][16], OC[6][4][4][16]; static u8 XA[3][4], FB[6], FC[6], SB[6], SC[6]; static signed char cellL[3][96], ringP[3][96];
static const u64 NB = 0x000F000F000F000Full;
static void rot3(int *p, int a, int t) { int b = (a + 1) % 3, c = (a + 2) % 3; while (t--) { int nb = -p[c], nc = p[b]; p[b] = nb; p[c] = nc; } }
static int iabs(int x) { return x < 0 ? -x : x; }
static int cellAt(const int *p) { int a = iabs(p[0]) == 6 ? 0 : iabs(p[1]) == 6 ? 1 : 2; return FOF[a][p[a] < 0] * 16 + ((3 - p[(a + 1) % 3]) >> 1) * 4 + ((3 - p[(a + 2) % 3]) >> 1); }
static void cellPos(int c, int *p) { int f = c >> 4, a = FA[f]; p[a] = 6 * FS[f]; p[(a + 1) % 3] = 3 - 2 * (c >> 2 & 3); p[(a + 2) % 3] = 3 - 2 * (c & 3); }
static int ringCell(int a, int k, int s, int i) { int p[3]; p[a] = 3 - 2 * k; p[(a + 1) % 3] = 6; p[(a + 2) % 3] = 3 - 2 * i; rot3(p, a, s); return cellAt(p); }
static void initGeo(void) {
  memset(cellL, -1, sizeof cellL); memset(ringP, -1, sizeof ringP);
  for (int a = 0; a < 3; a++) for (int k = 0; k < 4; k++) for (int s = 0; s < 4; s++) for (int i = 0; i < 4; i++) { int c = ringCell(a, k, s, i); cellL[a][c] = k; ringP[a][c] = s * 4 + i; }
  for (int a = 0; a < 3; a++) for (int s = 0; s < 4; s++) { int c = ringCell(a, 0, s, 0), b = 0; while (b == a || cellL[b][c] < 0) b++; XA[a][s] = b;
    for (int k = 0; k < 4; k++) for (int v = 0; v < 16; v++) { u64 w = 0; for (int i = 0; i < 4; i++) if (v >> i & 1) { int q = ringCell(a, k, s, i); w ^= 1ull << (cellL[b][q] * 16 + ringP[b][q]); } XT[a][k][s][v] = w; } }
  for (int f = 0; f < 6; f++) { int a = FA[f], b = (a + 1) % 3, c = (a + 2) % 3; FB[f] = b; FC[f] = c; SB[f] = ringP[b][f * 16] & ~3; SC[f] = ringP[c][f * 16] & ~3;
    for (int t = 0; t < 4; t++) for (int x = f * 16; x < f * 16 + 16; x++) { int p[3]; cellPos(x, p); rot3(p, a, t); int y = cellAt(p), j = cellL[b][x], i = ringP[b][x] & 3; for (int v = 0; v < 16; v++) if (v >> i & 1) { OB[f][t][j][v] |= 1ull << (cellL[b][y] * 16 + ringP[b][y]); OC[f][t][j][v] |= 1ull << (cellL[c][y] * 16 + ringP[c][y]); } } } }
static inline u16 rl(u16 x, int r) { return (u16)(x << r | x >> (16 - r)); }
static inline int fold(u64 x) { return (int)((x | x >> 12 | x >> 24 | x >> 36) & 0xFFFF); }
static inline void inner(St *q, int a, int k, int t) { u16 w = (u16)(q->r[a] >> (16 * k)), d = w ^ rl(w, 4 * t); q->r[a] ^= (u64)d << (16 * k); q->r[XA[a][0]] ^= XT[a][k][0][d & 15] ^ XT[a][k][2][d >> 8 & 15]; q->r[XA[a][1]] ^= XT[a][k][1][d >> 4 & 15] ^ XT[a][k][3][d >> 12]; }
static inline void outer(St *q, int f, int t) { int b = FB[f], c = FC[f], sb = SB[f]; u64 x = q->r[b] >> sb, nb = 0, nc = 0; for (int j = 0; j < 4; j++) { int v = (int)(x >> (16 * j)) & 15; nb |= OB[f][t][j][v]; nc |= OC[f][t][j][v]; } q->r[b] = (q->r[b] & ~(NB << sb)) | nb; q->r[c] = (q->r[c] & ~(NB << SC[f])) | nc; }

/* ---------- the big cube ---------- */
#define MAXN 32
#define MAXT 16                                                                     /* types of inner layers: n <= 33 */
static int N, M, T, H, ODD, S; static u8 PI[128], PJ[128], PQ[128];                 /* layers, inner layers, types, wing orbits, middle layer?, small cubes: their two types, table set (1 = with the middle layer) */
static u8 POF[MAXT][MAXT]; static int NPT[MAXT];                                    /* small cubes that contain a type */
static void setN(int n) { N = n; M = n - 2; H = M >> 1; ODD = M & 1; T = H + ODD; S = 0; memset(NPT, 0, sizeof NPT); for (int i = 0; i < T; i++) for (int j = i + 1; j < T; j++) { PI[S] = i; PJ[S] = j; PQ[S] = ODD && j == T - 1; POF[i][NPT[i]++] = S; POF[j][NPT[j]++] = S; S++; } }
static inline int typeOf(int k) { return k < T ? k : M - 1 - k; }                   /* inner layer k = 0..M-1 */
static inline void turnPair(St *q, int p, int a, int k, int t) { int ty = typeOf(k), up = k == ty; if (PQ[p] && ty == T - 1) { inner(q, a, 1, t); inner(q, a, 2, t); } else inner(q, a, PI[p] == ty ? (up ? 0 : 3) : (up ? 1 : 2), t); }
static void turnAll(St *x, int a, int l, int t) { if (l == 0 || l == N - 1) { int f = FOF[a][l != 0]; for (int p = 0; p < S; p++) outer(x + p, f, t); } else { int k = l - 1, ty = typeOf(k); for (int i = 0; i < NPT[ty]; i++) turnPair(x + POF[ty][i], POF[ty][i], a, k, t); } }

/* ---------- value tables of the centres: stage 0 = a colour pair on x (faces R L), 1 = the second pair on y (U D) while x stays, 2 = opposite colours; the rows of the y layers only up to half turns ---------- */
#define TS (12 * 65536)
static u8 faceBit[6][16]; static i32 *uf;
static int fnd(int x) { while (uf[x] != x) { uf[x] = uf[uf[x]]; x = uf[x]; } return x; }
static void uni(int a, int b) { a = fnd(a); b = fnd(b); if (a != b) { if (a > b) uf[a] = b; else uf[b] = a; } }
typedef struct { signed char p[3], s[3], sw, inv; } Sym;                             /* coordinate i goes to s[i] * coordinate p[i]; sw: the two types change places; inv: the bits of the faces of an axis that is turned over are inverted */
static int symCell(const Sym *g, int c) { int x[3], y[3]; if (g->sw) { static const u8 o[4] = {1, 0, 3, 2}; c = (c & ~15) + o[c >> 2 & 3] * 4 + o[c & 3]; } cellPos(c, x); for (int i = 0; i < 3; i++) y[g->p[i]] = x[i] * g->s[i]; return cellAt(y); }
static int tabCell(int t, int b) { return t < 6 ? ringCell(t >> 1, t & 1, b >> 2, b & 3) : (t - 6) * 16 + faceBit[t - 6][b]; }   /* tables 0-5: layer of axis t / 2, type i or j; 6-11: faces */
/* class numbers of the 12 x 65536 table places; coarse: only the numbers of cells at +-i and +-j count on the layers */
static int classes(i32 *can, int stage, int set, int coarse) {
  static const Sym G0[4] = {{{0, 2, 1}, {1, 1, 1}, 0, 0}, {{0, 1, 2}, {-1, 1, 1}, 0, 0}, {{0, 1, 2}, {1, -1, 1}, 0, 0}, {{0, 1, 2}, {1, 1, 1}, 1, 0}}, G1[4] = {{{0, 1, 2}, {-1, 1, 1}, 0, 0}, {{0, 1, 2}, {1, -1, 1}, 0, 0}, {{0, 1, 2}, {1, 1, -1}, 0, 0}, {{0, 1, 2}, {1, 1, 1}, 1, 0}},
    G2[5] = {{{0, 1, 2}, {-1, 1, 1}, 0, 1}, {{0, 1, 2}, {1, -1, 1}, 0, 1}, {{0, 1, 2}, {1, 1, -1}, 0, 1}, {{2, 1, 0}, {1, 1, 1}, 0, 1}, {{0, 1, 2}, {1, 1, 1}, 1, 1}};
  const Sym *g = stage == 0 ? G0 : stage == 1 ? G1 : G2; int ng = (stage == 2 ? 5 : 4) - (set ? 1 : 0); uf = can; for (int i = 0; i < TS; i++) uf[i] = i;
  for (int q = 0; q < ng; q++) for (int t = 0; t < 12; t++) { int bm[16], inv = 0, t2, cs[16], lo[256], hi[256]; for (int b = 0; b < 16; b++) { int c0 = tabCell(t, b); cs[b] = symCell(g + q, c0); if (g[q].inv && g[q].s[FA[c0 >> 4]] < 0) inv |= 1 << b; }
      if (t < 6) { int a2 = g[q].p[t >> 1], k = cellL[a2][cs[0]]; for (int b = 0; b < 16; b++) bm[b] = ringP[a2][cs[b]]; t2 = a2 * 2 + (k == 1 || k == 2); } else { int f = cs[0] >> 4; t2 = 6 + f; for (int b = 0; b < 16; b++) { int x = 0; while (f * 16 + faceBit[f][x] != cs[b]) x++; bm[b] = x; } }
      for (int v = 0; v < 256; v++) { lo[v] = hi[v] = 0; for (int b = 0; b < 8; b++) { if ((v ^ inv) >> b & 1) lo[v] |= 1 << bm[b]; if ((v ^ inv >> 8) >> b & 1) hi[v] |= 1 << bm[8 + b]; } }
      for (int w = 0; w < 65536; w++) uni(t * 65536 + w, t2 * 65536 + (lo[w & 255] | hi[w >> 8])); }
  if (coarse) for (int t = 0; t < 6; t++) for (int w = 0; w < 65536; w++) { int c = 0; for (int s = 0; s < 4; s++) { int x = w >> (4 * s) & 15; if ((x & 9) == 8) x ^= 9; if ((x & 6) == 4) x ^= 6; c |= x << (4 * s); } uni(t * 65536 + w, t * 65536 + c); }
  int n = 0; for (int i = 0; i < TS; i++) can[i] = fnd(i); for (int i = 0; i < TS; i++) if (can[i] != i) can[i] = can[can[i]]; else { int w = i & 65535, ok = 1; if (set) { ok = !((w >> 1 ^ w >> 2) & 0x1111); if (i >= 6 * 65536 && (w >> 4 ^ w >> 8) & 15) ok = 0; } can[i] = ok ? -1 - n++ : -1 - TS; }   /* the root of a class is its smallest place; with the middle layer its two copies show the same */
  for (int i = 0; i < TS; i++) { can[i] = -1 - can[i]; if (can[i] == TS) can[i] = -1; } return n; }
static void initFaces(void) { for (int f = 0; f < 6; f++) for (int c = 0; c < 16; c++) faceBit[f][cellL[FB[f]][f * 16 + c] * 4 + (ringP[FB[f]][f * 16 + c] & 3)] = c; }

#define UNIT 64                                                                     /* values: 64 = one turn */
static i16 *TB[3][2]; static i32 PARV[3][MAXT + 1];                                 /* [stage][table set]; stage 1: value of the number of wing orbits with an odd permutation */
static inline i32 val1(const St *x, const i16 *t) { i32 v = 0; for (int a = 0; a < 3; a++) { u64 r = x->r[a]; const i16 *h = t + a * 131072; v += h[(u16)r] + h[65536 + (u16)(r >> 16)] + h[65536 + (u16)(r >> 32)] + h[(u16)(r >> 48)]; } t += 6 * 65536; for (int f = 0; f < 6; f++) v += t[f * 65536 + fold(x->r[FB[f]] >> SB[f] & NB)]; return v; }
static i32 valAll(int stage, const St *x, int par) { i32 v = stage == 1 ? PARV[1][__builtin_popcount(par)] : 0; for (int p = 0; p < S; p++) v += val1(x + p, TB[stage][PQ[p]]); return v; }
static int goal(int stage, const St *x, int par) {
  if (stage == 0) { for (int p = 0; p < S; p++) if (x[p].r[0]) return 0; return 1; }
  if (stage == 1) { if (par) return 0; for (int p = 0; p < S; p++) if (x[p].r[1]) return 0; return 1; }
  int up = fold(x->r[FB[0]] >> SB[0] & NB); if (up && up != 0xFFFF) return 0; int w0 = up ? 0x00FF : 0x0FF0;            /* rows F R B L of a y layer: F = R if U is positive, else F = L */
  for (int p = 0; p < S; p++) { if (fold(x[p].r[FB[0]] >> SB[0] & NB) != up || fold(x[p].r[FB[3]] >> SB[3] & NB) != (up ^ 0xFFFF)) return 0; for (int k = 0; k < 4; k++) { int w = (int)(x[p].r[1] >> (16 * k)) & 0xFFFF; if (w != w0 && w != (w0 ^ 0xFFFF)) return 0; } }
  return 1; }

/* ---------- edges: 24 slots per orbit = the 24 rotations of the wing at (n-1, n-1, +c); the same numbers for all orbits and for the middle edges (two numbers per place: the two ways round) ---------- */
static signed char WP[24][3]; static u8 WF[24][2], FLIP[24], CY[3][24], SLT[3][4][24], SLC[24][3], E1[12], E2[12], EDG[24], ISE[24];   /* SLT: whole turn about an axis; SLC: 0 / 1 = in the outer layer + / -, 2 / 3 = in the inner layer + / - of the axis */
static int diff6(const int *a, const int *b) { for (int i = 0; i < 6; i++) if (a[i] != b[i]) return 1; return 0; }
static int slotAt(const int *p) { int j = 0; while (WP[j][0] != p[0] || WP[j][1] != p[1] || WP[j][2] != p[2]) j++; return j; }
static void initSlots(void) {
  int q[24][2][3] = {{{1, 0, 0}, {0, 1, 0}}}, n = 1; for (int i = 0; i < n; i++) for (int a = 0; a < 3; a++) { int x[2][3]; memcpy(x, q[i], sizeof x); rot3(x[0], a, 1); rot3(x[1], a, 1); int k = 0; while (k < n && diff6(q[k][0], x[0])) k++; if (k == n) memcpy(q[n++], x, sizeof x); }
  for (int j = 0; j < 24; j++) { int *x = q[j][0], *y = q[j][1], z[3] = {x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]}; for (int i = 0; i < 3; i++) { WP[j][i] = 5 * x[i] + 5 * y[i] + 3 * z[i]; if (x[i]) WF[j][0] = FOF[i][x[i] < 0]; if (y[i]) WF[j][1] = FOF[i][y[i] < 0]; } }
  int c = 0; for (int j = 0; j < 24; j++) { int p[3] = {WP[j][0], WP[j][1], WP[j][2]}, f[3]; for (int i = 0; i < 3; i++) { f[i] = iabs(p[i]) == 3 ? -p[i] : p[i]; SLC[j][i] = (iabs(p[i]) == 3 ? 2 : 0) + (p[i] < 0); } FLIP[j] = slotAt(f); ISE[j] = iabs(p[1]) == 3; for (int r = 0; r < 3; r++) { int x[3]; for (int i = 0; i < 3; i++) x[(i + r) % 3] = p[i]; CY[r][j] = slotAt(x); } for (int a = 0; a < 3; a++) for (int t = 0; t < 4; t++) { int x[3] = {p[0], p[1], p[2]}; rot3(x, a, t); SLT[a][t][j] = slotAt(x); } }
  for (int j = 0; j < 24; j++) if (j < FLIP[j]) { E1[c] = j; E2[c] = FLIP[j]; EDG[j] = EDG[FLIP[j]] = c++; } }
#define WZ (24 * (H + ODD))                                                         /* bytes of the edge positions: pos[orbit][piece] = slot; orbit H = middle edges */
static void turnWings(u8 *w, int a, int l, int t) { int lo, hi, c1, c2; if (l == 0 || l == N - 1) { lo = 0; hi = H + ODD; c1 = c2 = l != 0; } else { int k = l - 1, ty = typeOf(k); lo = ty; hi = ty + 1; c1 = c2 = 2 + (k != ty); if (ty == H) { c1 = 2; c2 = 3; } } const u8 *T0 = SLT[a][t]; for (u8 *p = w + 24 * lo, *e = w + 24 * hi; p < e; p++) if (SLC[*p][a] == c1 || SLC[*p][a] == c2) *p = T0[*p]; }

/* ---------- states that go from stage to stage ---------- */
typedef struct { i32 prev, off; u16 len, g, par; u8 rot, cp, cx, cy; } Meta;        /* place in the list of the stage before, turns in the pool; rot: the state is the real one with its axes moved on by rot (x -> y -> z -> x); cp corner parity; par: wing orbits with an odd permutation; classes on x and y */
static St *FP[4]; static u8 *FW[4]; static Meta *FM[4]; static int FN[4], CAP; static u16 *POOL; static u32 poolN, poolCap; static u8 *BIG, *WCOL;
#define MV(a, l, t) ((a) * 256 + (l) * 4 + (t))
static void setPlane(St *x, const u8 *big, int what) { for (int p = 0; p < S; p++) { x[p].r[0] = x[p].r[1] = x[p].r[2] = 0; int L[4] = {PI[p], PJ[p], M - 1 - PJ[p], M - 1 - PI[p]}; for (int c = 0; c < 96; c++) { int col = big[((c >> 4) * M + L[c >> 2 & 3]) * M + L[c & 3]]; if (what == 0 ? col % 3 == 1 : what == 1 ? col % 3 == 0 : what == 2 ? col < 3 : col) for (int a = 0; a < 3; a++) if (cellL[a][c] >= 0) x[p].r[a] |= 1ull << (cellL[a][c] * 16 + ringP[a][c]); } } }
static int oddPerm(const u8 *p, int n) { u32 seen = 0; int s = 0; for (int i = 0; i < n; i++) if (!(seen >> i & 1)) { int j = i, l = 0; while (!(seen >> j & 1)) { seen |= 1u << j; j = p[j]; l++; } s += l - 1; } return s & 1; }
/* the state to be solved: BIG = colours of the inner cells [face][u][v] (u, v = inner layers of the axes a+1, a+2), WCOL = colours of the edge stickers [orbit][slot][2], cp = parity of the corner permutation; 0 = not a legal cube */
EX int start(int cp) { setPlane(FP[0], BIG, 0); setPlane(FP[0] + S, BIG, 1); setPlane(FP[0] + 2 * S, BIG, 2); Meta *m = FM[0]; memset(m, 0, sizeof *m); m->prev = -1; m->cp = cp; FN[0] = 1; poolN = 0;
  for (int h = 0; h < H + ODD; h++) { u32 seen = 0; for (int s = 0; s < 24; s++) { int j = 0; while (j < 24 && (WF[j][0] != WCOL[(h * 24 + s) * 2] || WF[j][1] != WCOL[(h * 24 + s) * 2 + 1])) j++; if (j == 24 || seen >> j & 1) return 0; seen |= 1u << j; FW[0][h * 24 + j] = s; } if (h < H && oddPerm(FW[0] + h * 24, 24)) m->par |= 1 << h; } return 1; }
static void rotFull(St *pl, u8 *w, int r) { if (!r) return; for (int p = 0; p < 3 * S; p++) { St y = pl[p]; for (int a = 0; a < 3; a++) pl[p].r[(a + r) % 3] = y.r[a]; } for (int h = 0; h < H + ODD; h++) { u8 y[24]; for (int j = 0; j < 24; j++) y[CY[r][j]] = CY[r][w[h * 24 + j]]; memcpy(w + h * 24, y, 24); } }

/* ---------- time: a search with a time limit makes its levels narrower (down to wMin) when the levels that are still to come, by the value of the best state, would not fit in (the number of levels has its own limit, so it ends soon) ---------- */
#ifdef __wasm__
__attribute__((import_module("env"), import_name("now"))) double now_ms(void);
#else
static double now_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
#endif
static double tLim, tBeg; static u32 nz;
/* another try: the values of the pairing get a little noise (up to half a turn, up to one in every other try), so that the search takes other ways */
EX void noise(int k) { nz = k * 0x9E3779B1u; }
EX void limitMs(double ms) { tLim = ms; }
static int wMin = 200; EX void least(int w) { wMin = w; }                            /* narrower beams lose their way too often */
static int width(int W, double done, int best) { if (!(tLim > 0) || done < 200 || W <= wMin) return W; double t = now_ms() - tBeg, left = tLim - t, per = t / done, w = left > 0 && per > 0 ? left / (best / 64 + 2) / per : 0; return w >= W ? W : w < wMin ? wMin : (int)w; }                                                   /* done = states so far */

/* ---------- beam over the centres: levels = turns, the W states of smallest value of every level go on ---------- */
#define VMAX 16384
#define MAXEND 8192
static St *sSt, *bst; static u8 *sVar, *bgo; static u16 *sPar, *bpa, *sG, *bmv, *bg, *cva, *cmv; static i32 *sSrc; static int nSt; static u32 *bpr, *cpa, *cor, hc[VMAX + 1], hist[8][VMAX / 8 + 1]; static u64 *hsh; static int hbits, hmax, keep, nn, nEnds, ends[MAXEND]; static u32 bcap, ccap, scap; static double evals;   /* starts: state, parity, variant, turns, source; nodes: parity, end?, turn, turns, node before (or ~start); candidates: node, value, turn */
static u32 *hid;
static int seen(u64 k, u32 id) { k |= 1; u32 m = (1u << hbits) - 1, q = (u32)(k >> (64 - hbits)); while (hsh[q]) { if (hsh[q] == k) return hid[q]; q = (q + 1) & m; } hsh[q] = k; hid[q] = id; return -1; }                                          /* node with this state, or -1 and it is new */
/* All ways to a state count: the states of a search leave out what later stages need (the other colours, the edges, the corners), so every way to the same state is another start for the next stage.  Node = first way (node before, turn)
   + list of further ways of the same length; nways = number of turn sequences that lead to the node */
static double *nways; static i32 *more, *mnext; static u32 *mfrom, mN, mCap; static u16 *mturn;
static void also(int x, u32 from, u16 turn, double ways) { if (mN >= mCap) return; mfrom[mN] = from; mturn[mN] = turn; mnext[mN] = more[x]; more[x] = mN++; nways[x] += ways; }
/* the turns of way number k (0 ... nways - 1) to node x, last one first, without the start; *st = start */
static int way(int x, double k, const u32 *pr, const u16 *mv, u16 *out, int *st) { int n = 0; for (;;) { u32 f = pr[x]; u16 t = mv[x]; int e = more[x]; for (;;) { double w = t == 0xFFFF ? 1 : nways[f]; if (k < w || e < 0) break; k -= w; f = mfrom[e]; t = mturn[e]; e = mnext[e]; } if (t == 0xFFFF) { *st = (int)~f; return n; } if (n < 1000) out[n++] = t; x = f; } }
static struct { i32 node; double k; } pick[MAXEND]; static int nPick;
/* up to `cap` ways to the ends, the shortest first, spread evenly over all ways of an end */
static void choose(const int *end, int ne, int cap) { nPick = 0; for (int i = 0; i < ne && nPick < cap; i++) { double w = nways[end[i]]; int left = cap - nPick, share = (left + ne - i - 1) / (ne - i), c = w < share ? (int)w : share; if (c < 1) c = 1; for (int j = 0; j < c; j++) { pick[nPick].node = end[i]; pick[nPick++].k = (double)(long long)((j + 0.5) * w / c); } } }
static void clearSeen(u32 n) { hbits = 10; while (hbits < hmax && (1u << hbits) < 2 * n) hbits++; memset(hsh, 0, 8ul << hbits); }
static u64 hashC(const St *x, int extra) { u64 h = 0x9E3779B97F4A7C15ull ^ (u64)extra; for (int p = 0; p < S; p++) for (int a = 0; a < 3; a += 2) { h = (h ^ x[p].r[a]) * 0xD6E8FEB86659FD93ull; h ^= h >> 32; } return h; }
static void order(const u16 *v, u32 nc) { memset(hc, 0, sizeof hc); for (u32 i = 0; i < nc; i++) hc[v[i] + 1]++; for (int i = 0; i < VMAX; i++) hc[i + 1] += hc[i]; for (u32 i = 0; i < nc; i++) cor[hc[v[i]]++] = i; }   /* candidates by value */
static u32 limit(const u32 *h, u32 want) { u32 k = 0; for (int b = 0; b < VMAX / 8; b++) { k += h[b]; if (k > want) return (b + 1) * 8; } return VMAX; }
static u32 squeeze(u32 *p, u16 *v, u16 *m, u32 nc, u32 thr) { u32 j = 0; for (u32 i = 0; i < nc; i++) if (v[i] < thr) { p[j] = p[i]; v[j] = v[i]; m[j++] = m[i]; } return j; }
static inline int allowed(int stage, int a, int l) { return stage == 0 || l == 0 || l == N - 1 || (stage == 1 && a == 0) ? 7 : 2; }                                                    /* bits: t = 1, 2, 3 */
/* The values were learned with finished states always first, so they may rate a finished state worse than others: a child that is finished gets value 0, all others at least 1.
   topGoal = largest value of a finished state (one state in the stages 0 and 1; stage 2: every row may be turned by a half turn), only children up to it are looked at */
__attribute__((noinline)) static i32 topGoal(int stage) { St x[128]; i32 top = 0; for (int k = 0; k < (stage < 2 ? 1 : 256); k++) { for (int c = 0; c < 6 * M * M; c++) { int f = c / (M * M); BIG[c] = stage == 2 ? FS[f] > 0 : FA[f] == stage; } setPlane(x, BIG, 3); if (stage == 2) { u32 z = k * 0x9E3779B1u; z ^= z >> 15; if (k & 1) for (int l = 0; l < N; l++) turnAll(x, 0, l, 2); for (int i = 0; i < M; i++) if (z >> (i + 3 & 31) & 1) turnAll(x, 1, i + 1, 2); }
    i32 v = valAll(stage, x, 0); if (v > top) top = v; } return top; }
__attribute__((noinline)) static int goalChild(int stage, const St *x, int pa, int a, int l, int t) { St y[128]; memcpy(y, x, sizeof(St) * S); turnAll(y, a, l, t); if (t != 2 && l && l < N - 1 && typeOf(l - 1) < H) pa ^= 1 << typeOf(l - 1); return goal(stage, y, pa); }
/* starts sorted by turns; stops `extra` levels after the first end, with maxEnds ends or after maxLev levels; returns the number of ends */
EX int centres(int stage, int W, int maxLev, int extra, int maxEnds) { i32 pv[128]; int si = 0, first = -1, lev = 0, d = nSt ? sG[0] : 0; u32 nc = 0, ls = 0, le = 0, pls, thr; St *cur = bst, *prv; nEnds = 0; mN = 0; if (maxEnds > MAXEND) maxEnds = MAXEND; clearSeen((u32)W * (maxLev + 1) < bcap ? (u32)W * (maxLev + 1) : bcap); evals = 0; tBeg = now_ms(); int w = W; i32 top = topGoal(stage);
  for (;; d++, lev++) {
    for (; si < nSt && sG[si] <= d; si++) if (nc < ccap) { i32 v = valAll(stage, sSt + (u32)si * S, sPar[si]); cpa[nc] = si; cva[nc] = v < 0 ? 0 : v >= VMAX ? VMAX - 1 : v; cmv[nc++] = 0xFFFF; }
    if (!nc) { if (si >= nSt) break; continue; }
    order(cva, nc); pls = ls; ls = le; prv = cur; cur = keep ? bst + (u32)ls * S : bst + (u32)(lev & 1) * W * S;
    w = width(W, ls, cva[cor[0]]); for (u32 i = 0; i < nc && (int)(le - ls) < w && le < bcap; i++) { u32 c = cor[i]; St *y = cur + (le - ls) * S; int pa; if (cmv[c] == 0xFFFF) { memcpy(y, sSt + cpa[c] * S, sizeof(St) * S); pa = sPar[cpa[c]]; }
      else { memcpy(y, prv + (cpa[c] - pls) * S, sizeof(St) * S); int a = cmv[c] >> 8, l = cmv[c] >> 2 & 63, t = cmv[c] & 3; turnAll(y, a, l, t); pa = bpa[cpa[c]]; if (t != 2 && l && l < N - 1 && typeOf(l - 1) < H) pa ^= 1 << typeOf(l - 1); }
      u32 from = cmv[c] == 0xFFFF ? ~cpa[c] : cpa[c]; double ways = cmv[c] == 0xFFFF ? 1 : nways[cpa[c]]; int go = goal(stage, y, pa), id = seen(hashC(y, go ? 0x10000 + d : stage == 1 ? pa : 0), le); if (id >= 0) { if (id >= (int)ls) also(id, from, cmv[c], ways); continue; } bpr[le] = from; nways[le] = ways; more[le] = -1; bmv[le] = cmv[c]; bg[le] = d; bpa[le] = pa; if ((bgo[le] = go)) { if (first < 0) first = d; if (nEnds < maxEnds) ends[nEnds++] = le; } le++; }
    nc = 0; if ((first >= 0 && (d >= first + extra || nEnds >= maxEnds)) || lev >= maxLev || le >= bcap) break;
    memset(hist[0], 0, sizeof hist[0]); thr = VMAX;
    for (u32 i = ls; i < le; i++) { if (bgo[i]) continue; const St *x = cur + (i - ls) * S; i32 vt = 0; int pa = bpa[i], pc = stage == 1 ? PARV[1][__builtin_popcount(pa)] : 0, la = -1, ll = 0; for (int p = 0; p < S; p++) vt += pv[p] = val1(x + p, TB[stage][PQ[p]]); if (bmv[i] != 0xFFFF) { la = bmv[i] >> 8; ll = bmv[i] >> 2 & 63; }
      for (int a = 0; a < 3; a++) for (int l = a == la ? ll + 1 : 0; l < N; l++) { int al = allowed(stage, a, l), out = l == 0 || l == N - 1, ty = out ? 0 : typeOf(l - 1); i32 base = vt; if (!out) for (int i = 0; i < NPT[ty]; i++) base -= pv[POF[ty][i]];
          for (int t = 1; t < 4; t++) { if (!(al >> (t - 1) & 1)) continue; i32 v; evals++; if (out) { v = pc; int f = FOF[a][l != 0]; for (int p = 0; p < S; p++) { St y = x[p]; outer(&y, f, t); v += val1(&y, TB[stage][PQ[p]]); } }
              else { v = base + (stage == 1 && t != 2 && ty < H ? PARV[1][__builtin_popcount(pa ^ 1 << ty)] : pc); for (int i = 0; i < NPT[ty]; i++) { int p = POF[ty][i]; St y = x[p]; turnPair(&y, p, a, l - 1, t); v += val1(&y, TB[stage][PQ[p]]); } }
              if (v < 1) v = 1; if (v <= top && goalChild(stage, x, pa, a, l, t)) v = 0; if ((u32)v >= thr) continue; hist[0][v >> 3]++; cpa[nc] = i; cva[nc] = v; cmv[nc++] = MV(a, l, t); } }
      if ((i & 63) == 63 || nc + 1200 > ccap) { thr = limit(hist[0], 2 * w); if (nc + 1200 > ccap) { nc = squeeze(cpa, cva, cmv, nc, thr); if (nc + 1200 > ccap) nc = ccap - 1200; } } } }
  nn = le; return nEnds; }

/* ---------- pairing of the edges: layers of the y axis turn (every row keeps its offset q), side faces only open and close in between ("open configuration" o: 0-15 R + 4 L, 16-31 F + 4 B), U / D turn at any time ----------
   state: pos[orbit][piece] as if the side faces were closed, q[row], o, last step, corner parity.  Value: tables over the four wings of an edge (two orbits) or the two wings and the middle edge, as they stand and with the rows turned back */
static u8 CFT[32][6][24], AL[16][24], MIR[24]; static i16 *TQ[2], *TM[2]; static i32 TOFF[8], TOPEN[3], TDONE[336]; static u8 *pst, *ppool, *plast; static u16 *pmv, *pg; static u32 *ppr, pcap, pn; static u8 *pgo; static int PZ, pEnds[MAXEND], nPE; static u32 *kpa[6], kn[6]; static u16 *kva[6], *kmv[6];
typedef struct { u32 mask; int odd; u8 to[24]; u16 two[576]; } Perm; static Perm CU[9][6], SF[6][4]; static u16 AL2[16][576]; static u32 ROW[MAXN]; static u8 MATE[576]; static const u8 CFG[9] = {0, 1, 3, 4, 12, 17, 19, 20, 28};   /* permutations of the slots: U / D turns inside an open configuration (only one side face open by a quarter turn, or none), turns of the side faces; slots of a row */
static u8 *qSt; static int nQ; static i32 *qSrc; static u16 *qG;                      /* starts */
static void perm(Perm *p, const u8 *z) { p->mask = 0; for (int j = 0; j < 24; j++) { p->to[j] = z[j]; if (z[j] != j) p->mask |= 1u << j; } for (int i = 0; i < 576; i++) p->two[i] = z[i / 24] * 24 + z[i % 24]; }
static void initPairs(void) { PZ = (WZ + M + 3 + 7) & ~7; for (int j = 0; j < 24; j++) { int p[3] = {-WP[j][0], WP[j][1], WP[j][2]}; MIR[j] = slotAt(p); }
  for (int o = 0; o < 32; o++) { int A = o < 16 ? 0 : 2, a = o & 3, b = o >> 2 & 3; for (int u = 0; u < 6; u++) for (int j = 0; j < 24; j++) { int x = j; if (SLC[x][A] == 0) x = SLT[A][a][x]; if (SLC[x][A] == 1) x = SLT[A][b][x]; if (SLC[x][1] == (u > 2)) x = SLT[1][u % 3 + 1][x]; if (SLC[x][A] == 0) x = SLT[A][4 - a & 3][x]; if (SLC[x][A] == 1) x = SLT[A][4 - b & 3][x]; CFT[o][u][j] = x; } }
  for (int qu = 0; qu < 4; qu++) for (int qd = 0; qd < 4; qd++) for (int j = 0; j < 24; j++) AL[qu * 4 + qd][j] = ISE[j] ? SLT[1][4 - (WP[j][1] > 0 ? qu : qd) & 3][j] : j;
  for (int i = 0; i < 9; i++) for (int u = 0; u < 6; u++) { perm(&CU[i][u], CFT[CFG[i]][u]); CU[i][u].odd = u % 3 != 1; } for (int f = 0; f < 6; f++) for (int t = 1; t < 4; t++) { u8 z[24]; for (int j = 0; j < 24; j++) z[j] = SLC[j][FA[f]] == (FS[f] < 0) ? SLT[FA[f]][t][j] : j; perm(&SF[f][t], z); }
  for (int k = 0; k < 16; k++) for (int i = 0; i < 576; i++) AL2[k][i] = AL[k][i / 24] * 24 + AL[k][i % 24]; for (int i = 0; i < 576; i++) MATE[i] = FLIP[i / 24] == i % 24; for (int r = 0; r < M; r++) { int h = typeOf(r); ROW[r] = 0; for (int j = 0; j < 24; j++) if (ISE[j] && (h == H || (WP[j][1] > 0) == (h == r))) ROW[r] |= 1u << j; } }
static inline int nop(int o) { return ((o & 3) > 0) + ((o >> 2 & 3) > 0); }
static inline int chg(int o, int p) { if (!(o & 15)) return nop(p); if (!(p & 15)) return nop(o); if ((o ^ p) < 16) return ((o & 3) != (p & 3)) + ((o >> 2 & 3) != (p >> 2 & 3)); return nop(o) + nop(p); }   /* turns from one configuration to another */
static int pairClasses(i32 *can, int mid) { int n = (mid ? 24 : 576) * 576, c = 0; uf = can; for (int i = 0; i < n; i++) uf[i] = i; const u8 *g[3] = {SLT[1][1], SLT[0][2], MIR};
  for (int i = 0; i < n; i++) { int a = i / 13824, b = i / 576 % 24, x = i / 24 % 24, y = i % 24; if (mid) a = b; if (x == y || (!mid && a == b)) continue; for (int k = 0; k < 3; k++) uni(i, ((mid ? 0 : g[k][a]) * 24 + g[k][b]) * 576 + g[k][x] * 24 + g[k][y]); if (mid) uni(i, FLIP[b] * 576 + y * 24 + x); else { uni(i, (b * 24 + a) * 576 + y * 24 + x); uni(i, (x * 24 + y) * 576 + a * 24 + b); } }
  for (int i = 0; i < n; i++) can[i] = fnd(i); for (int i = 0; i < n; i++) { int a = i / 13824, b = i / 576 % 24; if (i / 24 % 24 == i % 24 || (!mid && a == b)) can[i] = 0x7FFFFFFF; else can[i] = can[i] == i ? -1 - c++ : can[can[i]]; } for (int i = 0; i < n; i++) can[i] = can[i] == 0x7FFFFFFF ? -1 : -1 - can[i]; return c; }
/* more than two wing orbits: a small cube (5-7 layers) holds two of them (or one) and, as its middle edges, the edges made so far.  Its middle row stands for all other rows of the large cube: it never turns, and the rows have to end at offset 0 */
static int fixQ; EX void fixRows(int on) { fixQ = on; }
static int uniform(const u8 *q) { for (int i = 1; i < M; i++) if (q[i] != q[0]) return 0; return !fixQ || !q[0]; }
static void pstep(u8 *x, int st);
#define SLACK 0                                                                      /* a child whose tables alone (with the cycles of the parent) are too long by more than this does not get its cycles counted */
typedef struct { i32 base; int ref; u8 al[MAXT]; } PCtx;                               /* what does not change with the positions: offsets */
static void pctx(PCtx *c, const u8 *q) { int cnt[4] = {0, 0, 0, 0}, r = 0; for (int i = 0; i < M; i++) cnt[q[i]]++; for (int i = 1; i < 4 && !fixQ; i++) if (cnt[i] > cnt[r]) r = i; int off = M - cnt[r]; c->base = TOFF[off > 7 ? 7 : off]; c->ref = r; for (int h = 0; h < T; h++) c->al[h] = (q[h] - r & 3) * 4 + (q[M - 1 - h] - r & 3); }
static int cyc(const u8 *p) { u32 seen = 0; int n = 0; for (int s = 0; s < 24; s++) if (!(seen >> s & 1)) { n++; int j = s; do { seen |= 1u << j; j = p[j]; } while (!(seen >> j & 1)); } return n; }
/* one view of the wings (as they stand, or with the rows turned back): z[orbit][edge] = slot of its first wing * 24 + slot of the second, m = slots of the middle edges */
typedef u16 View[MAXT][12];
/* cycles: how far the wings of an orbit are from standing together (12 = all), how far two orbits (or an orbit and the middle edges) are from fitting together (24 = all) */
static i32 cycles(View z, const u8 *m, int v) { const i32 *t = TDONE + 169 + v * 13, *t2 = TDONE + 195 + v * 25, *t3 = t2 + 50; i32 s = 0; u8 p[24], a[MAXT][12], b[MAXT][12]; for (int h = 0; h < H; h++) for (int e = 0; e < 12; e++) { a[h][e] = z[h][e] / 24; b[h][e] = z[h][e] % 24; }
  for (int h = 0; h < H; h++) { for (int e = 0; e < 12; e++) { p[FLIP[a[h][e]]] = b[h][e]; p[FLIP[b[h][e]]] = a[h][e]; } s += t[cyc(p) / 2]; for (int j = h + 1; j < H; j++) { for (int e = 0; e < 12; e++) { p[a[h][e]] = a[j][e]; p[b[h][e]] = b[j][e]; } s += t2[cyc(p)]; } if (ODD) { for (int e = 0; e < 12; e++) { p[a[h][e]] = m[e]; p[b[h][e]] = FLIP[m[e]]; } s += t3[cyc(p)]; } } return s; }
static int whole(View z, const u8 *m) { int n = 0; for (int e = 0; e < 12; e++) { int u = z[0][e], ok = MATE[u]; for (int h = 1; h < H; h++) ok &= z[h][e] == u; if (ODD) ok &= m[e] == u / 24; n += ok; } return n; }          /* edges that are complete */
/* even n: the wings of an orbit that share a place form rings; if every ring is odd, the edges can only come together in arrangements of one parity.  0: it is the parity of the corners, 1: the other one, 2: not decided yet */
static int natural(const u16 *z, int cp) { u8 own[24], to[12]; u32 seen = 0; for (int e = 0; e < 12; e++) own[z[e] / 24] = own[z[e] % 24] = e; for (int i = 0; i < 24; i++) if (!(seen >> EDG[i] & 1)) { int s = i, k = 0; do { int a = FLIP[s], e = own[a]; seen |= 1u << EDG[s]; to[e] = EDG[s]; s = z[e] / 24 == a ? z[e] % 24 : z[e] / 24; k++; } while (s != i); if (!(k & 1)) return 2; } return oddPerm(to, 12) != cp; }
static i32 parity(View z, int cp, int n1) { i32 v = 0; if (!ODD) for (int h = 0; h < H; h++) { int k = natural(z[h], cp); if (k) v += TDONE[304 + (k - 1) * 13 + n1]; } return v; }
static inline i32 edge0(const u16 *c, int m) { i32 v = 0; for (int i = 0; i < H; i++) for (int j = i + 1; j < H; j++) v += TQ[0][c[i] * 576 + c[j]]; if (ODD) for (int h = 0; h < H; h++) v += TM[0][m * 576 + c[h]]; return v; }          /* one edge in one view */
static inline i32 edge1(const u16 *c, int m) { i32 v = 0; for (int i = 0; i < H; i++) for (int j = i + 1; j < H; j++) v += TQ[1][c[i] * 576 + c[j]]; if (ODD) for (int h = 0; h < H; h++) v += TM[1][m * 576 + c[h]]; return v; }
/* everything about a state that its children share */
typedef struct { PCtx k; View c, d; u8 m[12], l[12]; i32 v0[12], v1[12], sum1, s0, s1; int n0, n1, cp; u32 occ[12]; } Node;          /* s1 with the parity */
static void node(Node *w, const u8 *x) { const u8 *q = x + WZ; pctx(&w->k, q); w->sum1 = 0; for (int h = 0; h < H; h++) { const u8 *y = x + 24 * h; const u16 *A = AL2[w->k.al[h]]; for (int e = 0; e < 12; e++) w->d[h][e] = A[w->c[h][e] = y[E1[e]] * 24 + y[E2[e]]]; }
  for (int e = 0; e < 12; e++) { u16 c[MAXT], d[MAXT]; w->m[e] = w->l[e] = 0; u32 o = 0; if (ODD) { w->m[e] = x[24 * H + E1[e]]; w->l[e] = AL[w->k.al[H]][w->m[e]]; o = 1u << w->m[e]; } for (int h = 0; h < H; h++) { c[h] = w->c[h][e]; d[h] = w->d[h][e]; o |= 1u << c[h] / 24 | 1u << c[h] % 24; } w->occ[e] = o; w->v0[e] = edge0(c, w->m[e]); w->sum1 += w->v1[e] = edge1(d, w->l[e]); }
  w->s0 = cycles(w->c, w->m, 0); w->n0 = whole(w->c, w->m); w->n1 = whole(w->d, w->l); w->cp = q[M + 2] ^ w->k.ref & 1; w->s1 = cycles(w->d, w->l, 1) + parity(w->d, w->cp, w->n1); }
static i32 nodeValue(const Node *w, int o) { i32 v = w->k.base + TOPEN[nop(o)] + w->sum1 + w->s0 + w->s1 + TDONE[w->n0 * 13 + w->n1]; for (int e = 0; e < 12; e++) v += w->v0[e]; return v; }
/* value after the slot permutation z (a turn of U or D with side faces open, or of a side face): the wings that stand together stay together, so only the view with the rows turned back changes its cycles, and not even this one when the rows are together */
static i32 turnedValue(const Node *w, const Perm *z, int o, int un, i32 lim) { i32 v = w->k.base + TOPEN[nop(o)] + w->s0; View d; u8 l[12]; for (int e = 0; e < 12; e++) { if (!(w->occ[e] & z->mask)) { v += w->v0[e] + w->v1[e]; for (int h = 0; h < H; h++) d[h][e] = w->d[h][e]; l[e] = w->l[e]; continue; }
    u16 c[MAXT], y[MAXT]; int m = 0; l[e] = 0; if (ODD) { m = z->to[w->m[e]]; l[e] = AL[w->k.al[H]][m]; } for (int h = 0; h < H; h++) { c[h] = z->two[w->c[h][e]]; d[h][e] = y[h] = AL2[w->k.al[h]][c[h]]; } v += edge0(c, m) + edge1(y, l[e]); }
  if (un) return v + w->s1 + TDONE[w->n0 * 13 + w->n1]; if (v + w->s1 - SLACK > lim) return VMAX; int n1 = whole(d, l); return v + cycles(d, l, 1) + TDONE[w->n0 * 13 + n1] + parity(d, w->cp ^ z->odd, n1); }
/* value after row r is turned by t: the view with the rows turned back stays the same (as long as most rows keep their offset) */
static i32 slicedValue(const Node *w, const u8 *x, int r, int t, i32 lim) { u8 q[MAXN]; for (int i = 0; i < M; i++) q[i] = x[WZ + i]; q[r] = q[r] + t & 3; PCtx k; pctx(&k, q); int h = typeOf(r); if (k.ref != w->k.ref || uniform(q)) { u8 y[1024]; memcpy(y, x, PZ); pstep(y, r * 4 + t); Node n; node(&n, y); return nodeValue(&n, 0); }
  const u8 *z = SLT[1][t]; u32 mask = ROW[r]; View c; u8 m[12]; i32 v = k.base + TOPEN[0] + w->sum1; for (int e = 0; e < 12; e++) { int a = h < H ? w->c[h][e] / 24 : w->m[e], b = h < H ? w->c[h][e] % 24 : a; for (int i = 0; i < H; i++) c[i][e] = w->c[i][e]; m[e] = w->m[e]; if (!((mask >> a | mask >> b) & 1)) { v += w->v0[e]; continue; } if (mask >> a & 1) a = z[a]; if (mask >> b & 1) b = z[b]; if (h < H) c[h][e] = a * 24 + b; else m[e] = a; u16 y[MAXT]; for (int i = 0; i < H; i++) y[i] = c[i][e]; v += edge0(y, m[e]); }
  if (v + w->s0 + w->s1 - SLACK > lim) return VMAX; return v + w->s1 + cycles(c, m, 0) + TDONE[whole(c, m) * 13 + w->n1]; }
static i32 pvalue(const u8 *x) { Node w; node(&w, x); return nodeValue(&w, x[WZ + M]); }
/* step codes: row * 4 + t; 256 + o * 8 + u (u: U1 U2 U3 D1 D2 D3); 512 + face * 4 + t (side face, rows all at the same offset) */
static void pstep(u8 *x, int st) { u8 *q = x + WZ, *o = q + M, *last = o + 1, *cp = o + 2;
  if (st < 256) { int r = st >> 2, t = st & 3, h = typeOf(r); u8 *w = x + 24 * h; for (int j = 0; j < 24; j++) { int p = w[j]; if (ISE[p] && (h == H || (WP[p][1] > 0) == (h == r))) w[j] = SLT[1][t][p]; } q[r] = q[r] + t & 3; *o = 0; *last = r; }
  else if (st < 512) { int c = st >> 3 & 31, u = st & 7; const u8 *Z = CFT[c][u]; for (int j = 0; j < WZ; j++) x[j] = Z[x[j]]; *o = c; *last = 100 + u; if (u % 3 != 1) *cp ^= 1; }
  else { int f = (st - 512) >> 2, t = st & 3, a = FA[f], s = FS[f] < 0; for (int j = 0; j < WZ; j++) if (SLC[x[j]][a] == s) x[j] = SLT[a][t][x[j]]; if (t != 2) *cp ^= 1; *last = 200 + f; }
  if (uniform(q)) { int c = *o; if (c & 15) { int A = c < 16 ? 0 : 2, a = c & 3, b = c >> 2 & 3; for (int j = 0; j < WZ; j++) { if (SLC[x[j]][A] == 0) x[j] = SLT[A][a][x[j]]; if (SLC[x[j]][A] == 1) x[j] = SLT[A][b][x[j]]; } *cp ^= (a ^ b) & 1; } *o = 0; if (q[0]) { *cp ^= q[0] & 1; memset(q, 0, M); } } }                                 /* rows together again: open faces stay as they are; corner parity is kept for the frame of the centres */
static int missing(const u8 *x) { const u8 *m = x + 24 * (ODD ? H : 0); int n = 0; for (int e = 0; e < 12; e++) { int a = m[E1[e]], b = FLIP[a], ok = 1; for (int h = 0; h < H; h++) if (x[24 * h + E1[e]] != a || x[24 * h + E2[e]] != b) { ok = 0; break; } n += !ok; } return n; }
static int legal(const u8 *x) { u8 p[12]; for (int e = 0; e < 12; e++) p[e] = EDG[x[E1[e]]]; return oddPerm(p, 12) == x[WZ + M + 2]; }                                                  /* edges and corners must have the same parity */
static u64 hashP(const u8 *x) { u64 h = 0x9E3779B97F4A7C15ull; for (int i = 0; i < WZ; i += 8) { u64 w; memcpy(&w, x + i, 8); h = (h ^ w) * 0xD6E8FEB86659FD93ull; h ^= h >> 32; } const u8 *q = x + WZ; u64 w = q[M] * 2 + q[M + 2]; for (int i = 1; i < M; i++) { w = w * 4 + (q[i] - q[0] & 3); if ((i & 15) == 15) { h = (h ^ w) * 0xD6E8FEB86659FD93ull; h ^= h >> 32; w = 0; } } h = (h ^ w) * 0xD6E8FEB86659FD93ull; return h ^ h >> 32; }
static int bestMissing, anyPar;
/* turning row r by t brings all rows together, and all edges are whole then (such a child always comes first, see topGoal) */
static int together(const u8 *q, int r, int t) { int k = r ? 0 : 1; if (fixQ && q[k]) return 0; if ((q[r] + t - q[k]) & 3) return 0; for (int i = 0; i < M; i++) if (i != r && q[i] != q[k]) return 0; return 1; }
__attribute__((noinline)) static int doneAfter(const u8 *x, int r, int t) { u8 y[1024]; memcpy(y, x, PZ); pstep(y, r * 4 + t); return !missing(y) && (anyPar || legal(y)); }
#define DONE -(1 << 30)
#define STUCK 12                                                                     /* levels without a better state: good searches never stand still for more than 6 */
EX int pairs(int W, int maxLev, int extra, int maxEnds) { int si = 0, first = -1, low = VMAX, lowG = 0, g = nQ ? qG[0] : 0, g0 = g; u32 thr[6]; pn = 0; nPE = 0; mN = 0; bestMissing = 12; if (maxEnds > MAXEND) maxEnds = MAXEND; clearSeen((u32)W * (maxLev + 1) < pcap ? (u32)W * (maxLev + 1) : pcap); evals = 0; tBeg = now_ms(); int w = W; for (int i = 0; i < 6; i++) { kn[i] = 0; thr[i] = VMAX; memset(hist[i], 0, sizeof hist[i]); }
  static u32 ls[6]; u8 *buf[6]; for (int i = 0; i < 6; i++) { ls[i] = 0; buf[i] = pst + (keep ? 0 : (u32)i * W * PZ); }
  for (;; g++) { int B = g % 6; u32 *pa = kpa[B]; u16 *va = kva[B], *mv = kmv[B];     for (; si < nQ && qG[si] <= g; si++) if (kn[B] < ccap) { i32 v = pvalue(qSt + (u32)si * PZ); pa[kn[B]] = si; va[kn[B]] = v < 0 ? 0 : v >= VMAX ? VMAX - 1 : v; mv[kn[B]++] = 0xFFFF; }
    int none = 1; for (int i = 0; i < 6; i++) if (kn[i]) none = 0; if (none && si >= nQ) break; order(va, kn[B]); u32 s0 = pn; ls[B] = pn; if (keep) buf[B] = pst + (u32)pn * PZ;
    if (kn[B]) { w = width(W, pn, va[cor[0]]); if (va[cor[0]] < low) { low = va[cor[0]]; lowG = g; } } for (u32 i = 0; i < kn[B] && (int)(pn - s0) < w && pn < pcap; i++) { u32 c = cor[i]; u8 *y = buf[B] + (pn - s0) * PZ; if (mv[c] == 0xFFFF) memcpy(y, qSt + pa[c] * PZ, PZ); else { int b = pg[pa[c]] % 6; memcpy(y, keep ? pst + pa[c] * PZ : buf[b] + (pa[c] - ls[b]) * PZ, PZ); pstep(y, mv[c]); }
      u32 from = mv[c] == 0xFFFF ? ~pa[c] : pa[c]; double ways = mv[c] == 0xFFFF ? 1 : nways[pa[c]]; int id = seen(hashP(y), pn); if (id >= 0) { if (id >= (int)s0) also(id, from, mv[c], ways); continue; } ppr[pn] = from; nways[pn] = ways; more[pn] = -1; pmv[pn] = mv[c]; pg[pn] = g; int go = 0; if (uniform(y + WZ)) { int m = missing(y); if (m < bestMissing) bestMissing = m; if (!m) go = anyPar || legal(y) ? 1 : 2; } pgo[pn] = go; if (go == 1) { if (first < 0) first = g; if (nPE < maxEnds) pEnds[nPE++] = pn; } pn++; }
    kn[B] = 0; thr[B] = VMAX; memset(hist[B], 0, sizeof hist[B]); if ((first >= 0 && (g >= first + extra || nPE >= maxEnds))  || (first < 0 && low < VMAX && g > lowG + STUCK) || g - g0 >= maxLev || pn >= pcap) break;
    for (u32 i = s0; i < pn; i++) { if (pgo[i] == 1) continue; const u8 *x = buf[B] + (i - s0) * PZ, *q = x + WZ; int o = q[M], last = q[M + 1], un = uniform(q), no = nop(o); static Node K; node(&K, x);
#define LIM(cost) (i32)thr[(g + (cost)) % 6]
#define PUSH(v, code, cost) { int G = (g + (cost)) % 6; i32 V = v; evals++; if (V == DONE) V = 0; else { if (nz) V += ((i + 77) * 2654435761u ^ (u32)(code) * 2246822519u) * nz >> 27 - (nz & 1); if (V < 1) V = 1; } if ((u32)V < thr[G]) { hist[G][V >> 3]++; u32 k = kn[G]++; kpa[G][k] = i; kva[G][k] = V; kmv[G][k] = code; } }
      for (int r = last < 100 && !no ? last + 1 : 0; r < M; r++) for (int t = fixQ && ODD && r == H ? 4 : 1; t < 4; t++) PUSH(together(q, r, t) && doneAfter(x, r, t) ? DONE : slicedValue(&K, x, r, t, LIM(no + 1)), r * 4 + t, no + 1)
      if (un) for (int f = 1; f < 6; f++) { if (f == 3 || last == 200 + f || (last == 204 && f == 1) || (last == 205 && f == 2)) continue; for (int t = 1; t < 4; t++) PUSH(turnedValue(&K, &SF[f][t], 0, 1, LIM(1)), 512 + f * 4 + t, 1) }
      for (int k = 0; k < (un ? 1 : 9); k++) { int c = CFG[k], cost = chg(o, c) + 1; for (int u = 0; u < 6; u++) { if (cost == 1 && last >= 100 && last < 200 && ((last - 100) / 3 == u / 3 || (last >= 103 && u < 3))) continue; PUSH(turnedValue(&K, &CU[k][u], c, un, LIM(cost)), 256 + c * 8 + u, cost) } }
      if ((i & 15) == 15 || i + 1 == pn) for (int G = 0; G < 6; G++) { thr[G] = limit(hist[G], 3 * w); if (kn[G] + 6000 > ccap) { kn[G] = squeeze(kpa[G], kva[G], kmv[G], kn[G], thr[G]); if (kn[G] + 6000 > ccap) kn[G] = ccap - 6000; } } } }
  return nPE; }

/* ---------- from stage to stage ---------- */
static i32 *SCR; static u16 *OUT; static u8 *WIN;                                    /* scratch; the turns of an answer; weights on their way in */
static int oddAxes(const Meta *m) { int a = m->cx, b = m->cy, c = 3 - a - b; return ((a > b) + (a > c) + (b > c)) & 1; }
static void rotSt(St *y, const St *x, int r) { for (int p = 0; p < S; p++) for (int a = 0; a < 3; a++) y[p].r[(a + r) % 3] = x[p].r[a]; }
static void plane(St *z, const St *pl, int c) { for (int p = 0; p < S; p++) for (int a = 0; a < 3; a++) z[p].r[a] = c < 2 ? pl[c * S + p].r[a] : ~(pl[p].r[a] | pl[S + p].r[a]); }
static void addStart(const St *z, int r, const Meta *m, int src, int var) { rotSt(sSt + (u32)nSt * S, z, r); sPar[nSt] = m->par; sG[nSt] = m->g; sSrc[nSt] = src; sVar[nSt++] = var; }
/* starts of a stage from the ends of the stage before: 0: every colour pair on every axis; 1: one of the two other pairs on y; 2: every axis as the axis of the free layers */
EX int prep(int stage) { St z[128]; nSt = 0; for (int i = 0; i < FN[stage]; i++) { const Meta *m = FM[stage] + i; const St *pl = FP[stage] + (u32)i * 3 * S;
    if (stage == 0) { for (int c = 0; c < 3; c++) { plane(z, pl, c); for (int r = 0; r < 3; r++) addStart(z, r, m, i, r * 3 + c); } }
    else if (stage == 1) { for (int c = 0; c < 3; c++) if (c != m->cx) { plane(z, pl, c); addStart(z, 0, m, i, c); } }
    else { memcpy(z, pl + 2 * S, sizeof(St) * S); if (oddAxes(m)) { St y[128]; plane(y, pl, 3 - m->cx - m->cy); for (int p = 0; p < S; p++) for (int a = 0; a < 3; a++) z[p].r[a] ^= y[p].r[a]; } for (int r = 0; r < 3; r++) addStart(z, r, m, i, r); } }
  return nSt; }
static u64 hashF(const St *pl, const u8 *w) { u64 h = 0x9E3779B97F4A7C15ull; for (int p = 0; p < 3 * S; p++) for (int a = 0; a < 3; a += 2) { h = (h ^ pl[p].r[a]) * 0xD6E8FEB86659FD93ull; h ^= h >> 32; } for (int i = 0; i < WZ; i += 8) { u64 x; memcpy(&x, w + i, 8); h = (h ^ x) * 0xD6E8FEB86659FD93ull; h ^= h >> 32; } return h; }
EX int finish(int stage) { int k = 0; if (stage == 2) nQ = 0; choose(ends, nEnds, CAP); clearSeen(CAP); for (int e = 0; e < nPick; e++) { u16 mv[1024]; int s, len = way(pick[e].node, pick[e].k, bpr, bmv, mv, &s), src = sSrc[s], r = stage == 0 ? sVar[s] / 3 : stage == 2 ? sVar[s] : 0; if (poolN + len > poolCap) break;
    const Meta *m0 = FM[stage] + src; Meta *m = FM[stage + 1] + k; St *pl = FP[stage + 1] + (u32)k * 3 * S; u8 *w = FW[stage + 1] + k * WZ; memcpy(pl, FP[stage] + (u32)src * 3 * S, sizeof(St) * 3 * S); memcpy(w, FW[stage] + src * WZ, WZ); rotFull(pl, w, r); *m = *m0; m->prev = src; m->off = poolN; m->len = len; m->g = bg[pick[e].node]; m->rot = (m0->rot + r) % 3; if (stage == 0) m->cx = sVar[s] % 3; if (stage == 1) m->cy = sVar[s];
    St z[128]; if (stage == 2) memcpy(z, sSt + (u32)s * S, sizeof(St) * S);
    for (int i = len - 1; i >= 0; i--) { int a = mv[i] >> 8, l = mv[i] >> 2 & 63, t = mv[i] & 3, out = l == 0 || l == N - 1; if (stage < 2) for (int q = 0; q < 3; q++) turnAll(pl + q * S, a, l, t); else turnAll(z, a, l, t); turnWings(w, a, l, t); if (t != 2) { if (out) m->cp ^= 1; else if (typeOf(l - 1) < H) m->par ^= 1 << typeOf(l - 1); } POOL[poolN++] = MV((a - m->rot + 3) % 3, l, t); }
    if (stage < 2 && seen(hashF(pl, w), k) >= 0) { poolN = m->off; continue; }
    if (stage == 2) { u8 *y = qSt + (u32)nQ * PZ, *q = y + WZ; memset(y, 0, PZ); memcpy(y, w, WZ); int up = fold(z->r[FB[0]] >> SB[0] & NB); for (int i = 0; i < M; i++) { int ty = typeOf(i), p = POF[ty][0], f = PI[p] == ty ? (ty == i ? 0 : 3) : (ty == i ? 1 : 2), row = (int)(z[p].r[1] >> (16 * f)) & 0xFFFF; q[i] = row == (up ? 0x00FF : 0x0FF0) ? 0 : 2; } if (uniform(q)) memset(q, 0, M); q[M + 1] = 255; q[M + 2] = m->cp ^ oddAxes(m0); qSrc[nQ] = k; qG[nQ++] = m->g; }
    k++; }
  FN[stage + 1] = k; return k; }
static int emitCfg(int n, int o, int p, int rot) { int A = o < 16 ? 0 : 2, B = p < 16 ? 0 : 2, a = o & 3, b = o >> 2 & 3, c = p & 3, d = p >> 2 & 3; if (!(o & 15)) A = B; if (!(p & 15)) B = A; if (A == B) { if (a != c) OUT[n++] = MV((A - rot + 3) % 3, 0, c - a & 3); if (b != d) OUT[n++] = MV((A - rot + 3) % 3, N - 1, d - b & 3); return n; }
  if (a) OUT[n++] = MV((A - rot + 3) % 3, 0, 4 - a); if (b) OUT[n++] = MV((A - rot + 3) % 3, N - 1, 4 - b); if (c) OUT[n++] = MV((B - rot + 3) % 3, 0, c); if (d) OUT[n++] = MV((B - rot + 3) % 3, N - 1, d); return n; }
/* chooses up to `cap` ways through the pairing for path(); returns their number */
EX int answers(int cap) { choose(pEnds, nPE, cap > MAXEND ? MAXEND : cap); return nPick; }
/* the whole turn sequence of answer e in OUT (axis * 256 + layer * 4 + t); returns the number of turns */
static int turnsOf(int src, const u16 *st, int len) { int n = 0, id[4]; id[3] = src; for (int s = 3; s > 0; s--) id[s - 1] = FM[s][id[s]].prev; for (int s = 1; s < 4; s++) { const Meta *m = FM[s] + id[s]; for (int i = 0; i < m->len; i++) OUT[n++] = POOL[m->off + i]; }
  int rot = FM[3][id[3]].rot, o = 0; for (int i = 0; i < len; i++) { int c = st[i]; if (c < 256) { n = emitCfg(n, o, 0, rot); o = 0; OUT[n++] = MV((1 - rot + 3) % 3, (c >> 2) + 1, c & 3); } else if (c < 512) { int p = c >> 3 & 31, u = c & 7; n = emitCfg(n, o, p, rot); o = p; OUT[n++] = MV((1 - rot + 3) % 3, u < 3 ? 0 : N - 1, u % 3 + 1); } else { int f = (c - 512) >> 2; OUT[n++] = MV((FA[f] - rot + 3) % 3, FS[f] < 0 ? N - 1 : 0, c & 3); } } return n; }
static int stepsOf(int e, u16 *st, int *s0) { int len = way(pick[e].node, pick[e].k, ppr, pmv, st, s0); for (int i = 0; i < len / 2; i++) { u16 t = st[i]; st[i] = st[len - 1 - i]; st[len - 1 - i] = t; } return len; }
EX int path(int e) { u16 st[1024]; int s0, len = stepsOf(e, st, &s0); return turnsOf(qSrc[s0], st, len); }
/* the same in parts, for more than two wing orbits.  codes(): the steps of answer e go to WIN, number of its start to INFO[0];  apply(): the steps in WIN change the start k;  pathOf(): turns to end number src of the centres and of the steps in WIN after it;  given(): the starts have been written from outside (sorted by turns) */
EX void given(int k) { nQ = k; }
EX void apply(int k, int len) { const u16 *st = (const u16 *)WIN; for (int i = 0; i < len; i++) pstep(qSt + (u32)k * PZ, st[i]); }
EX int pathOf(int src, int len) { return turnsOf(src, (const u16 *)WIN, len); }

/* ---------- set-up ---------- */
EX int init(int n, int W1, int L1, int W2, int L2, int cap, int all) { setN(n); keep = all; CAP = cap; initGeo(); initFaces(); initSlots(); initPairs(); 
  bcap = (u32)W1 * (L1 + 1); pcap = (u32)W2 * (L2 + 1); scap = 9 + 3 * cap; ccap = 8 * W1 + scap + 4800; if (ccap < 12u * W2 + 16000) ccap = 12 * W2 + 16000; u32 m = bcap > pcap ? bcap : pcap; hmax = 10; while ((1u << hmax) < 2 * m) hmax++;
  SCR = get(4 * TS); BIG = get(6 * M * M); WCOL = get(48 * (H + ODD)); OUT = get(2 * 8192); WIN = get(TS / 2);
  for (int s = 0; s < 3; s++) for (int q = 0; q < 1 + ODD; q++) if (q || T > 2 || !ODD) TB[s][q] = get(2 * TS); for (int q = 0; q < 2; q++) { TQ[q] = get(2 * 576 * 576); if (ODD) TM[q] = get(2 * 24 * 576); }
  poolCap = (u32)cap * (M > 5 ? 45 * M : 200); POOL = get(2 * poolCap); for (int s = 0; s < 4; s++) { int c = s ? cap : 1; FM[s] = get(sizeof(Meta) * c); FW[s] = get(WZ * c); FP[s] = get(sizeof(St) * 3 * S * c); }
  sSt = get(sizeof(St) * S * scap); sPar = get(2 * scap); sVar = get(scap); sG = get(2 * scap); sSrc = get(4 * scap); bst = get((u32)sizeof(St) * S * (all ? bcap : 2 * W1)); bpa = get(2 * bcap); bgo = get(bcap); bmv = get(2 * bcap); bg = get(2 * bcap); bpr = get(4 * bcap);
  cor = get(4 * ccap); for (int i = 0; i < 6; i++) { kpa[i] = get(4 * ccap); kva[i] = get(2 * ccap); kmv[i] = get(2 * ccap); } cpa = kpa[0]; cva = kva[0]; cmv = kmv[0]; hsh = get(8u << hmax); hid = get(4u << hmax); nways = get(8 * m); more = get(4 * m); mCap = 2 * m; mfrom = get(4 * mCap); mnext = get(4 * mCap); mturn = get(2 * mCap);
  qSt = get((u32)PZ * cap); qSrc = get(4 * cap); qG = get(2 * cap); pst = get((u32)PZ * (all ? pcap : 6 * W2)); pmv = get(2 * pcap); pg = get(2 * pcap); ppr = get(4 * pcap); pgo = get(pcap); return hsh && pst && pgo; }
#ifdef __wasm__
/* 0 BIG, 1 WCOL, 2 OUT, 3 WIN (weights), 4 slots: 24 x 3 coordinates (5 = outer, 3 = inner), 5 their two faces, 6 answer of info(), 7 the starts of the pairing (info(6) bytes each), 8 their turns, 9 their ends of the centres */
static i32 INFO[8];
EX u32 mem(int i) { return (u32)(i == 0 ? (void *)BIG : i == 1 ? (void *)WCOL : i == 2 ? (void *)OUT : i == 3 ? (void *)WIN : i == 4 ? (void *)WP : i == 5 ? (void *)WF : i == 7 ? (void *)qSt : i == 8 ? (void *)qG : i == 9 ? (void *)qSrc : (void *)INFO); }
EX int codes(int e) { int s0, len = stepsOf(e, (u16 *)WIN, &s0); INFO[0] = s0; return len; }
/* number of weights of a table set: stage 0-2 with set 0 / 1 (with the middle layer), stage 3: set 0 / 1 = four wings, 2 / 3 = middle edge and two wings; the class numbers stay in SCR for expand() */
EX int count(int stage, int set) { return stage < 3 ? classes(SCR, stage, set, 1) : pairClasses(SCR, set > 1); }
/* the weights in WIN (16 bits, unit 1 / 64 turn) to their tables */
EX void expand(int stage, int set) { const i16 *w = (const i16 *)WIN; i16 *t = stage < 3 ? TB[stage][set] : set < 2 ? TQ[set] : TM[set - 2]; int n = stage < 3 ? TS : (set < 2 ? 576 : 24) * 576; for (int i = 0; i < n; i++) t[i] = SCR[i] < 0 ? 0 : w[SCR[i]]; }
EX void single(int what, int i, int v) { if (what == 0) PARV[1][i] = v; else if (what == 1) TOFF[i] = v; else if (what == 2) TOPEN[i] = v; else TDONE[i] = v; }
EX int stagePath(int e, int stage) { u16 st[1024]; int s0, n = 0, id[4]; way(pick[e].node, pick[e].k, ppr, pmv, st, &s0); id[3] = qSrc[s0]; for (int s = 3; s > 0; s--) id[s - 1] = FM[s][id[s]].prev; if (stage > 3) return path(e); for (int s = 1; s <= stage; s++) { const Meta *m = FM[s] + id[s]; for (int i = 0; i < m->len; i++) OUT[n++] = POOL[m->off + i]; } return n; }
EX int info(int what, int i) { return what == 0 ? pg[pick[i].node] : what == 1 ? FN[i] : what == 2 ? bestMissing : what == 3 ? bg[ends[i]] : what == 4 ? (int)(evals / 1000) : what == 6 ? PZ : what == 7 ? nQ : FM[3][i].rot; }
#endif
