// Kernel of heli-solve-ff.js: the shapes of a fully functional cuboid (box of a x b x c cells) and the turns that lead from a jumbled shape back to the box.
// Built by kern.py into ../heli-solve-ff-kern.js, as WebAssembly and (wasm2js) as plain JavaScript for browsers without it, so both ways run the same code.  No libc.
// Every layer turns about the middle of the puzzle, so a cell is one of the 24 rotations of its home cell; what counts for the shape is its PLACE = where it is and which of its faces are stickers.  Cells of one class (the same
// places can be reached) are alike, so a shape is a set of places: one bit each, at most 24 places a class, K words of 24 bits.  A turn moves the bits of one layer (three look-ups a word).
// The rule of the engine (ffProblem in heli-core.js): only inner face against inner face holds cells together, and the body may not fall apart: at every 15 degrees of the turn (across the layer a cell slides over
// the cells of the other side and holds to those that it overlaps at that angle), and after it when all cells are back on the grid of the cells.
// Units: a cell has the side 2, the middle of the puzzle is 0.
typedef unsigned char u8; typedef signed char i8; typedef unsigned short u16; typedef int i32; typedef unsigned int u32;
#define EX __attribute__((visibility("default")))
#define SMALL __attribute__((noinline, minsize))          // runs once: short code
#define INL static inline __attribute__((always_inline))
#define MAXN 216
#define MAXK 40
#define MAXG (MAXK * 24)
#define MAXP 18
#ifdef __wasm__
extern u8 __heap_base; static u32 hp;
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 4) { *(u32 *)p = w; p += 4; n -= 4; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }
static void *alloc(u32 n) { if (!hp) hp = (u32)&__heap_base; u32 p = (hp + 15) & ~15u, have = (u32)__builtin_wasm_memory_size(0) << 16, end = p + n; if (end < p || (end > have && __builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (unsigned long)-1)) __builtin_trap(); hp = end; return memset((void *)p, 0, (n + 3) & ~3u); }
EX u32 mark(void) { return hp; }
EX void release(u32 p) { hp = p; }
#else
#include <stdlib.h>
#include <string.h>
static void *alloc(u32 n) { return calloc(1, n); }
#endif
static u8 in_[16384]; EX u8 *input(void) { return in_; }
static int N, NP, K, G, NS, DIM[3]; static i8 HP[MAXN][3]; static u8 HK[MAXN]; static i8 ROT[24][9]; static u8 RQ[3][4][24], PAX[MAXP]; static i8 PC[MAXP];
static i8 (*POS)[3]; static u8 *PAT, *USED, *CLS; static u16 *AT, *TO, *SG; static u32 *HOME, *IN, *CUT, *OFF, *TT, *ADJ, *ZT; static u32 *XA[MAXP][5]; static u8 XN[MAXP];
EX i8 *rots(void) { return &ROT[0][0]; }
static const i8 DV[6][3] = {{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1}};
static int dirOf(const i8 *v) { return v[0] > 0 ? 0 : v[0] < 0 ? 1 : v[1] > 0 ? 2 : v[1] < 0 ? 3 : v[2] > 0 ? 4 : 5; }
static void ap(const i8 *M, const i8 *v, i8 *o) { for (int i = 0; i < 3; i++) o[i] = M[3 * i] * v[0] + M[3 * i + 1] * v[1] + M[3 * i + 2] * v[2]; }
static void mm(const i8 *A, const i8 *B, i8 *C) { for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; }
static int same(const i8 *a, const i8 *b, int n) { while (n--) if (*a++ != *b++) return 0; return 1; }
static int patRot(const i8 *M, int pat) { int r = 0; for (int d = 0; d < 6; d++) if (pat >> d & 1) { i8 o[3]; ap(M, DV[d], o); r |= 1 << dirOf(o); } return r; }
// do two squares of the side 2 overlap: the first at (cx, cy), turned by k * 15 degrees about 0 (k = 1..5), the second at (X, Y)
SMALL static int overlap(int cx, int cy, int k, int X, int Y) {
  static const double C[6] = { 1, 0.96592582628906831, 0.86602540378443865, 0.70710678118654752, 0.5, 0.25881904510252076 }; static const i8 S[4][2] = {{-1,-1},{1,-1},{1,1},{-1,1}}; const double c = C[k], s = C[6 - k];
  double P[16][2], Q[16][2]; int n = 4; for (int i = 0; i < 4; i++) { const double x = cx + S[i][0], y = cy + S[i][1]; P[i][0] = c * x - s * y; P[i][1] = s * x + c * y; }
  for (int e = 0; e < 4 && n; e++) { const double ax = X + S[e][0], ay = Y + S[e][1], bx = X + S[(e + 1) & 3][0] - ax, by = Y + S[(e + 1) & 3][1] - ay; int m = 0;
    for (int j = 0; j < n; j++) { const double *p = P[j], *q = P[j + 1 < n ? j + 1 : 0], sp = bx * (p[1] - ay) - by * (p[0] - ax), sq = bx * (q[1] - ay) - by * (q[0] - ax); if (sp >= 0) { Q[m][0] = p[0]; Q[m++][1] = p[1]; } if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const double t = sp / (sp - sq); Q[m][0] = p[0] + (q[0] - p[0]) * t; Q[m++][1] = p[1] + (q[1] - p[1]) * t; } }
    n = m; for (int j = 0; j < n; j++) { P[j][0] = Q[j][0]; P[j][1] = Q[j][1]; } }
  double A = 0; for (int i = 0; i < n; i++) { const int j = i + 1 < n ? i + 1 : 0; A += P[i][0] * P[j][1] - P[j][0] * P[i][1]; } return A > 2e-6 || A < -2e-6;
}
// the steps of a quarter turn at which the cell at (x, y) lies over the one at (X, Y), one bit each; bit 0 set: looked at
SMALL static int meet(u8 *ov, int L, int x, int y, int X, int Y) {
  const int n = 2 * L - 1, d = L - 1; u8 *o = ov + (((x + d) * n + y + d) * n + X + d) * n + Y + d; if (!*o) { *o = 1; for (int s = 1; s < 6; s++) if (overlap(x, y, s, X, Y)) *o |= 1 << s; } return *o;
}
static u32 rnd32(u32 *x) { *x += 0x6D2B79F5u; u32 t = *x; t = (t ^ (t >> 15)) * (1 | t); t ^= t + (t ^ (t >> 7)) * (61 | t); return t ^ (t >> 14); }
// input: a, b, c, number of planes, planes (axis, middle of the layer), home of every cell (3 numbers), all signed bytes.  -> number of cells, 0: this box is not for us
static u8 *SP;          // SP[((p * 4 + q) * N + i) * 24 + r]: the rotation of the cell i after the turn
INL void spin(const u8 *r, int p, int q, u8 *o) { const u8 *t = SP + (p * 4 + q) * N * 24; for (int i = 0; i < N; i++, t += 24) o[i] = t[r[i]]; }
static void ranks(void); static void lead(void); static void looks(void);
EX SMALL int setup(void) {
  const i8 *p0 = (const i8 *)in_; DIM[0] = p0[0]; DIM[1] = p0[1]; DIM[2] = p0[2]; NP = p0[3]; N = DIM[0] * DIM[1] * DIM[2]; if (N > MAXN || NP > MAXP) return 0; p0 += 4; for (int p = 0; p < NP; p++, p0 += 2) { PAX[p] = p0[0]; PC[p] = p0[1]; }
  for (int i = 0; i < N; i++, p0 += 3) { HK[i] = 0; for (int d = 0; d < 3; d++) { HP[i][d] = p0[d]; if (p0[d] == DIM[d] - 1) HK[i] |= 1 << 2 * d; if (p0[d] == 1 - DIM[d]) HK[i] |= 2 << 2 * d; } }
  i8 Q[3][9]; for (int d = 0; d < 3; d++) { const int u = (d + 1) % 3, v = (d + 2) % 3; for (int k = 0; k < 9; k++) Q[d][k] = 0; Q[d][4 * d] = 1; Q[d][3 * u + v] = -1; Q[d][3 * v + u] = 1; }
  int nr = 1; for (int k = 0; k < 9; k++) ROT[0][k] = k % 4 == 0; for (int i = 0; i < nr; i++) for (int d = 0; d < 3; d++) { i8 M[9]; mm(Q[d], ROT[i], M); int w = 0; for (int r = 0; r < nr; r++) if (same(ROT[r], M, 9)) w = 1; if (!w) { for (int k = 0; k < 9; k++) ROT[nr][k] = M[k]; nr++; } }
  for (int d = 0; d < 3; d++) for (int r = 0; r < 24; r++) { i8 M[9], T[9]; for (int k = 0; k < 9; k++) M[k] = ROT[r][k]; for (int q = 0; q < 4; q++) { for (int k = 0; k < 24; k++) if (same(ROT[k], M, 9)) RQ[d][q][r] = k; mm(Q[d], M, T); for (int k = 0; k < 9; k++) M[k] = T[k]; } }
  // the places, class by class, the large classes first
  i32 *key = alloc(N * 24 * 4), *ck = alloc(N * 24 * 4); u8 *cn = alloc(N), *cls = alloc(N); u16 *base = alloc(2 * N); int nc = 0, fill[MAXK];
  for (int i = 0; i < N; i++) { int c0 = -1; for (int r = 0; r < 24; r++) { i8 o[3]; ap(ROT[r], HP[i], o); key[24 * i + r] = (o[0] + 8) << 16 | (o[1] + 8) << 11 | (o[2] + 8) << 6 | patRot(ROT[r], HK[i]); } for (int q = 0; q < nc && c0 < 0; q++) for (int j = 0; j < cn[q]; j++) if (ck[24 * q + j] == key[24 * i]) c0 = q;
    if (c0 < 0) { c0 = nc++; for (int r = 0; r < 24; r++) { int w = 0; for (int j = 0; j < cn[c0]; j++) if (ck[24 * c0 + j] == key[24 * i + r]) w = 1; if (!w) ck[24 * c0 + cn[c0]++] = key[24 * i + r]; } } cls[i] = c0; }
  K = 0; for (int s = 24; s > 0; s--) for (int q = 0; q < nc; q++) if (cn[q] == s) { int w = 0; while (w < K && fill[w] + s > 24) w++; if (w == K) { if (K == MAXK) return 0; fill[K++] = 0; } base[q] = w * 24 + fill[w]; fill[w] += s; }
  G = 24 * K; POS = alloc(3 * G); PAT = alloc(G); USED = alloc(G); CLS = alloc(G); AT = alloc(N * 24 * 2); HOME = alloc(K * 4); IN = alloc(NP * K * 4); CUT = alloc(NP * K * 4); OFF = alloc(K * 4); TO = alloc(NP * 4 * G * 2); ADJ = alloc(G * K * 4);
  for (int q = 0; q < nc; q++) for (int j = 0; j < cn[q]; j++) { const int g = base[q] + j, k = ck[24 * q + j]; USED[g] = 1; CLS[g] = q; POS[g][0] = (k >> 16) - 8; POS[g][1] = (k >> 11 & 31) - 8; POS[g][2] = (k >> 6 & 31) - 8; PAT[g] = k & 63; }
  for (int i = 0; i < N; i++) for (int r = 0; r < 24; r++) for (int j = 0; j < cn[cls[i]]; j++) if (ck[24 * cls[i] + j] == key[24 * i + r]) { const int g = AT[24 * i + r] = base[cls[i]] + j; if (!r) HOME[g / 24] |= 1u << g % 24; }
  for (int g = 0; g < G; g++) if (USED[g]) { const u32 b = 1u << g % 24; const int w = g / 24; for (int d = 0; d < 3; d++) if ((POS[g][d] - DIM[d] + 1) & 1) OFF[w] |= b; for (int p = 0; p < NP; p++) { const int x = POS[g][PAX[p]] - PC[p]; if (!x) IN[p * K + w] |= b; else if (x == 1 || x == -1) CUT[p * K + w] |= b; } }
  for (int p = 0; p < NP; p++) for (int q = 0; q < 4; q++) for (int g = 0; g < G; g++) { u16 *t = &TO[(p * 4 + q) * G + g]; *t = g; if (!USED[g] || !(IN[p * K + g / 24] >> g % 24 & 1)) continue; const i8 *M = ROT[RQ[PAX[p]][q][0]]; i8 o[3]; ap(M, POS[g], o); const int pt = patRot(M, PAT[g]); for (int h = 0; h < G; h++) if (USED[h] && CLS[h] == CLS[g] && PAT[h] == pt && same(POS[h], o, 3)) *t = h; }
  SP = alloc(NP * 4 * N * 24); for (int p = 0; p < NP; p++) for (int q = 0; q < 4; q++) for (int i = 0; i < N; i++) for (int r = 0; r < 24; r++) { const int g = AT[24 * i + r]; SP[((p * 4 + q) * N + i) * 24 + r] = IN[p * K + g / 24] >> g % 24 & 1 ? RQ[PAX[p]][q][r] : r; }
  TT = alloc(NP * 4 * K * 768 * 4); for (int p = 0; p < NP; p++) for (int q = 0; q < 4; q++) for (int w = 0; w < K; w++) for (int b = 0; b < 3; b++) for (int x = 0; x < 256; x++) { u32 o = 0; for (int i = 0; i < 8; i++) if (x >> i & 1) o |= 1u << TO[(p * 4 + q) * G + 24 * w + 8 * b + i] % 24; TT[((p * 4 + q) * K + w) * 768 + b * 256 + x] = o; }
  #define AB(x) ((x) < 0 ? -(x) : (x))
  for (int g = 0; g < G; g++) if (USED[g]) for (int h = 0; h < G; h++) if (USED[h]) for (int d = 0; d < 3; d++) { const int x = POS[h][d] - POS[g][d], y = POS[h][(d + 1) % 3] - POS[g][(d + 1) % 3], z = POS[h][(d + 2) % 3] - POS[g][(d + 2) % 3]; if (AB(x) != 2 || AB(y) > 1 || AB(z) > 1) continue; const int e = 2 * d + (x > 0 ? 0 : 1); if (!(PAT[g] >> e & 1) && !(PAT[h] >> (e ^ 1) & 1)) ADJ[g * K + h / 24] |= 1u << h % 24; }
  // the contacts across the layer at every step of a quarter turn; only the steps are kept that do not have all contacts of another one.  FAR: the places that a cell can meet there (the next level along the axis, inner face to inner face)
  int L = 0; for (int d = 0; d < 3; d++) if (DIM[d] > L) L = DIM[d]; const int L2 = 2 * L - 1; u8 *ov = alloc(L2 * L2 * L2 * L2); u32 *FAR = alloc(3 * G * K * 4);
  for (int g = 0; g < G; g++) if (USED[g]) for (int h = 0; h < G; h++) if (USED[h]) for (int d = 0; d < 3; d++) { const int x = POS[h][d] - POS[g][d], e = 2 * d + (x > 0 ? 0 : 1); if (AB(x) == 2 && !(PAT[g] >> e & 1) && !(PAT[h] >> (e ^ 1) & 1)) FAR[(d * G + g) * K + h / 24] |= 1u << h % 24; }
  for (int p = 0; p < NP; p++) {
    const int ax = PAX[p], u = (ax + 1) % 3, v = (ax + 2) % 3; u8 un[6]; for (int s = 0; s < 6; s++) un[s] = 0;          // un[s] bit t: some contact is there at s and not at t
    #define PAIRS(body) for (int g = 0; g < G; g++) if (USED[g] && IN[p * K + g / 24] >> g % 24 & 1) for (int w = 0; w < K; w++) for (u32 x = FAR[(ax * G + g) * K + w] & ~IN[p * K + w]; x; x &= x - 1) { const int h = 24 * w + __builtin_ctz(x), m = meet(ov, L, POS[g][u], POS[g][v], POS[h][u], POS[h][v]); body }
    PAIRS(for (int s = 1; s < 6; s++) if (m >> s & 1) un[s] |= (u8)~m;)
    int keep = 0; for (int s = 1; s < 6; s++) { int need = 1; for (int t = 1; t < 6 && need; t++) if (t != s && !(un[t] >> s & 1) && ((un[s] >> t & 1) || t < s)) need = 0; if (need) keep |= 1 << s; }          // (t has no contact that s does not have, and s has one more or both are the same)
    for (int s = 1; s < 6; s++) if (keep >> s & 1) { u32 *X = XA[p][XN[p]++] = alloc(G * K * 4); PAIRS(if (m >> s & 1) { X[g * K + w] |= 1u << h % 24; X[h * K + g / 24] |= 1u << g % 24; }) }
  }
  // the symmetries of the box (mirror images too): a shape and its images are equally far from the box.  Every image has a sum of two random numbers a place; the smallest one is the key of all
  static const u8 PP[6][3] = {{0,1,2},{0,2,1},{1,0,2},{1,2,0},{2,0,1},{2,1,0}}; NS = 0; SG = alloc(48 * G * 2); for (int pm = 0; pm < 6; pm++) for (int sg = 0; sg < 8; sg++) { i8 M[9]; int ok = 1; for (int k = 0; k < 9; k++) M[k] = 0; for (int i = 0; i < 3; i++) { if (DIM[i] != DIM[PP[pm][i]]) ok = 0; M[3 * i + PP[pm][i]] = sg >> i & 1 ? -1 : 1; } if (!ok) continue;
    for (int g = 0; g < G; g++) if (USED[g]) { i8 o[3]; ap(M, POS[g], o); const int pt = patRot(M, PAT[g]); int f = -1; for (int h = 0; h < G; h++) if (USED[h] && PAT[h] == pt && same(POS[h], o, 3)) f = h; if (f < 0) return 0; SG[NS * G + g] = f; } NS++; }
  u32 seed = 12345, *z = alloc(G * 8); for (int g = 0; g < 2 * G; g++) z[g] = rnd32(&seed); ZT = alloc(NS * K * 768 * 8); for (int y = 0; y < NS; y++) for (int w = 0; w < K; w++) for (int b = 0; b < 3; b++) for (int x = 1; x < 256; x++) { u32 *t = ZT + ((y * K + w) * 768 + b * 256) * 2, i = __builtin_ctz(x), r = x & (x - 1), g = 24 * w + 8 * b + i; t[2 * x] = t[2 * r]; t[2 * x + 1] = t[2 * r + 1]; if (USED[g]) { t[2 * x] += z[2 * SG[y * G + g]]; t[2 * x + 1] += z[2 * SG[y * G + g] + 1]; } }
  ranks(); lead(); looks(); return N;
}
// ---- the number of a word among all words of as many bits
static u16 *RL; static u32 *RB[25]; static u8 *PD[MAXK], PN[MAXK];
static int cnt(u32 x) { int n = 0; while (x) { x &= x - 1; n++; } return n; }
INL u32 numOf(u32 x, int n) { return RB[n][x >> 12] + RL[x & 4095]; }
static u32 choose(int n, int k) { if (k < 0 || k > n) return 0; u32 r = 1; for (int i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
static void ranks(void) { RL = alloc(8192); u16 c[13]; for (int i = 0; i < 13; i++) c[i] = 0; for (int x = 0; x < 4096; x++) RL[x] = c[cnt(x)]++; for (int w = 0; w < K; w++) { const int n = PN[w] = cnt(HOME[w]); if (RB[n]) continue; RB[n] = alloc(4096 * 4); u32 a = 0; for (int x = 0; x < 4096; x++) { RB[n][x] = a; a += choose(12, n - cnt(x)); } } }
// ---- shapes
INL void turn(const u32 *s, int p, int q, u32 *o) { const u32 *t = TT + (p * 4 + q) * K * 768; for (int w = 0; w < K; w++, t += 768) { const u32 x = s[w]; o[w] = t[x & 255] | t[256 + (x >> 8 & 255)] | t[512 + (x >> 16)]; } }
INL int hits(const u32 *s, const u32 *m) { u32 r = 0; for (int w = 0; w < K; w++) r |= s[w] & m[w]; return r != 0; }
typedef struct { u32 a, b; } Key;
// the key of a shape: the image with the smallest leading word (KW: a word with few arrangements, KM: which symmetries make it smallest), among several the smallest sums
static int KW; static u16 *KM[3]; static u32 KN;          // (48 symmetries at most: three times 16 bits)
static Key keyOf(const u32 *s) { Key k = { ~0u, ~0u }; const u32 i = numOf(s[KW], PN[KW]); for (int h = 0; h * 16 < NS; h++) for (u32 m = KM[h][i]; m; m &= m - 1) { const u32 *t = ZT + (__builtin_ctz(m) + 16 * h) * K * 1536; u32 a = 0, b = 0; for (int w = 0; w < K; w++, t += 1536) { const u32 x = s[w], *t0 = t + 2 * (x & 255), *t1 = t + 512 + 2 * (x >> 8 & 255), *t2 = t + 1024 + 2 * (x >> 16); a += t0[0] + t1[0] + t2[0]; b += t0[1] + t1[1] + t2[1]; } if (a < k.a || (a == k.a && b < k.b)) { k.a = a; k.b = b; } } return k; }
static u32 imageOf(u32 x, int w, int y) { u32 h = 0; while (x) { const int g = SG[y * G + 24 * w + __builtin_ctz(x)]; x &= x - 1; h += ZT[2 * ((g / 24) * 768 + (g % 24 >> 3) * 256 + (1 << (g & 7)))]; } return h; }          // (a sum that tells the image)
SMALL static void lead(void) {          // looks for the word with the most arrangements up to 20000 and makes its masks
  u32 *q = alloc(20001 * 4), *bestq = 0; int top = 0; u8 *in = 0; for (int w = 0; w < K; w++) { const int n = PN[w]; in = alloc(choose(24, n)); int h = 0, c = 0; q[c++] = HOME[w]; in[numOf(HOME[w], n)] = 1; while (h < c && c <= 20000) { const u32 x = q[h++]; for (int p = 0; p < NP; p++) for (int t = 1; t < 4 && c <= 20000; t++) { const u32 *t0 = TT + ((p * 4 + t) * K + w) * 768, y = t0[x & 255] | t0[256 + (x >> 8 & 255)] | t0[512 + (x >> 16)], i = numOf(y, n); if (!in[i]) { in[i] = 1; q[c++] = y; } } } if (c <= 20000 && c > top) { top = c; KW = w; bestq = q; q = alloc(20001 * 4); } }
  const u32 all = choose(24, PN[KW]); for (int h = 0; h * 16 < NS; h++) { KM[h] = alloc(all * 2); if (!top) for (u32 i = 0; i < all; i++) KM[h][i] = NS - 16 * h >= 16 ? 65535 : (1 << (NS - 16 * h)) - 1; }
  for (int c = 0; c < top; c++) { u32 lo = ~0u; for (int pass = 0; pass < 2; pass++) for (int y = 0; y < NS; y++) { const u32 h = imageOf(bestq[c], KW, y); if (!pass) { if (h < lo) lo = h; } else if (h == lo) KM[y >> 4][numOf(bestq[c], PN[KW])] |= 1 << (y & 15); } } KN = top;
}
// is the shape in one piece; X: the contacts across a layer in = IN[p] (0: all contacts are those of the shape)
static int whole(const u32 *s, const u32 *in, const u32 *X) {
  u32 left[MAXK]; u16 q[MAXN]; int n = 0, h = 0; for (int w = 0; w < K; w++) left[w] = s[w]; for (int w = 0; w < K; w++) if (left[w]) { q[n++] = 24 * w + __builtin_ctz(left[w]); left[w] &= left[w] - 1; break; }
  while (h < n) { const int g = q[h++]; const u32 *A = ADJ + g * K, *C = X ? X + g * K : 0; const u32 side = X && !(in[g / 24] >> g % 24 & 1) ? ~0u : 0; for (int w = 0; w < K; w++) { u32 x = left[w] & (X ? (A[w] & (in[w] ^ side)) | C[w] : A[w]); left[w] &= ~x; while (x) { q[n++] = 24 * w + __builtin_ctz(x); x &= x - 1; } } } return n == N;
}
// what the engine lets the layer p do (no cell in the way), im[j] = the shape after j quarter turns: D[j] bits 0..2 = it can make 1, 2, 3 quarter turns from there.  The way back passes the same angles, so every quarter of the circle is
// tested once; on: the shape is in one piece, end: a turn may end there
static void may(u32 im[4][MAXK], int p, u8 *D) {
  const u32 *in = IN + p * K; int on = 0, end = 0, way = 0; for (int j = 0; j < 4; j++) { if (whole(im[j], 0, 0)) on |= 17 << j; if (on >> j & 1 || hits(im[j], OFF)) end |= 17 << j; }
  for (int j = 0; j < 4; j++) if ((end >> j & 3) == 3) { int ok = 1; for (int i = 0; i < XN[p] && ok; i++) ok = whole(im[j], in, XA[p][i]); if (ok) way |= 17 << j; }
  for (int j = 0; j < 4; j++) D[j] = (way >> j & 1) | ((way >> j & 3) == 3 && on >> ((j + 1) & 3) & 1) << 1 | (way >> (j + 3) & 1) << 2;
}
// the same when the layer may stop on the way (the other way round, or a half turn that passes only as two quarter turns).  -> bits 1..3
static int reach4(const u8 *D, int from) { int seen = 1 << from, more = 1; while (more) { more = 0; for (int x = 0; x < 4; x++) if (seen >> x & 1) for (int q = 1; q < 4; q++) if (D[x] >> (q - 1) & 1 && !(seen >> ((x + q) & 3) & 1)) { seen |= 1 << ((x + q) & 3); more = 1; } } return seen; }
INL int stuck(const u32 *s, int p) { return hits(s, CUT + p * K) || !hits(s, IN + p * K); }
static int turns(u32 im[4][MAXK], int p) {          // which quarter turns the layer can make
  u8 D[4]; may(im, p, D); return reach4(D, 0) & 14; }
// ---- table: key of a shape -> distance to the box + 1
typedef struct { u32 *a, *b; u8 *d; u32 m, n; } Tab;
static void tabInit(Tab *T, int lg) { const u32 n = 1u << lg; T->a = alloc(n * 4); T->b = alloc(n * 4); T->d = alloc(n); T->m = n - 1; T->n = 0; }
INL u32 tabAt(const Tab *T, Key k) { u32 i = (k.b ^ (k.b >> 15)) & T->m; while (T->d[i] && (T->a[i] != k.a || T->b[i] != k.b)) i = (i + 1) & T->m; return i; }
static void tabPut(Tab *T, Key k, int d) { u32 i = tabAt(T, k); if (T->d[i]) { T->d[i] = d; return; } if (T->n * 2 > T->m) { Tab U; tabInit(&U, 33 - __builtin_clz(T->m)); for (u32 j = 0; j <= T->m; j++) if (T->d[j]) { const Key q = { T->a[j], T->b[j] }; const u32 h = tabAt(&U, q); U.a[h] = q.a; U.b[h] = q.b; U.d[h] = T->d[j]; } U.n = T->n; *T = U; i = tabAt(T, k); } T->a[i] = k.a; T->b[i] = k.b; T->d[i] = d; T->n++; }
typedef struct { u32 *s; int n, cap; } List;
static u32 *push(List *l) { if (l->n == l->cap) { const int c = l->cap ? 2 * l->cap : 256; u32 *g = alloc(c * K * 4); memcpy(g, l->s, l->n * K * 4); l->s = g; l->cap = c; } return l->s + l->n++ * K; }
static Tab T; static List FR; static int DEEP, FULL;          // every shape up to DEEP turns from the box is in T (FULL: every shape there is); FR: those of the last level
static Tab U;          // the same for the shapes on the ways of the present state (an upper limit when a beam has found them)
static int dist(Key k) { const int d = T.d[tabAt(&T, k)]; return d || !U.m ? d : U.d[tabAt(&U, k)]; }
EX int depth(void) { return FULL ? 99 : DEEP; }
EX int shapes(void) { return T.n; }
EX int near(int most) {          // the table backwards from the box, level by level, until it has `most` shapes (up to symmetry)
  if (!T.m) { tabInit(&T, 12); memcpy(push(&FR), HOME, K * 4); tabPut(&T, keyOf(HOME), 1); DEEP = 0; FULL = 0; }
  while (!FULL && T.n < (u32)most) { List nx = { 0, 0, 0 }; const int d = DEEP + 1; if (d > 200) break;
    for (int e = 0; e < FR.n; e++) { u32 s[MAXK]; memcpy(s, FR.s + e * K, K * 4); for (int p = 0; p < NP; p++) { if (stuck(s, p)) continue; u32 im[4][MAXK]; Key k[4]; int fresh = 0; memcpy(im[0], s, K * 4); for (int q = 1; q < 4; q++) { turn(s, p, q, im[q]); k[q] = keyOf(im[q]); if (!T.d[tabAt(&T, k[q])]) fresh |= 1 << q; }
        if (!fresh) continue; u8 D[4]; may(im, p, D); for (int q = 1; q < 4; q++) if (fresh >> q & 1 && !T.d[tabAt(&T, k[q])] && reach4(D, q) & 1) { tabPut(&T, k[q], d + 1); memcpy(push(&nx), im[q], K * 4); } } }
    FR = nx; if (!nx.n) FULL = 1; else DEEP = d; }
  return T.n;
}
// ---- from a state to the table
typedef struct { u32 *a, *b; i32 *v; u32 m, n; } Map;
static void mapInit(Map *T, int lg) { const u32 n = 1u << lg; T->a = alloc(n * 4); T->b = alloc(n * 4); T->v = alloc(n * 4); T->m = n - 1; T->n = 0; }
INL u32 mapAt(const Map *T, Key k) { u32 i = (k.b ^ (k.b >> 15)) & T->m; while (T->v[i] && (T->a[i] != k.a || T->b[i] != k.b)) i = (i + 1) & T->m; return i; }
static int mapAdd(Map *T, Key k, i32 v) { u32 i = mapAt(T, k); if (T->v[i]) return T->v[i]; if (T->n * 2 > T->m) { Map U; mapInit(&U, 33 - __builtin_clz(T->m)); for (u32 j = 0; j <= T->m; j++) if (T->v[j]) { const Key q = { T->a[j], T->b[j] }; const u32 h = mapAt(&U, q); U.a[h] = q.a; U.b[h] = q.b; U.v[h] = T->v[j]; } U.n = T->n; *T = U; i = mapAt(T, k); } T->a[i] = k.a; T->b[i] = k.b; T->v[i] = v; T->n++; return 0; }
static u8 R0[MAXN]; static u32 S0[MAXK], *LOOK; static i32 WORK, STAT[8]; EX u8 *cells(void) { return R0; } EX i32 *stat(void) { return STAT; }
static void shapeOf(const u8 *r, u32 *s) { for (int w = 0; w < K; w++) s[w] = 0; for (int i = 0; i < N; i++) { const int g = AT[24 * i + r[i]]; s[g / 24] |= 1u << g % 24; } }
// ---- how far one word of a shape is from the box when nothing else is there and no rule holds: a table per word (the bits set in a word never change in number: numbered by that).  The sum over the words leads the beam
static int LED;
EX int guide(void) {
  if (LED) return 1; for (int w = 0; w < K; w++) PD[w] = alloc(choose(24, PN[w]));
  u32 h0 = 0, n0 = 0, cap = 1 << 16, *q = alloc(cap * 4); for (int w = 0; w < K; w++) { u8 *D = PD[w]; const int n = PN[w]; h0 = n0 = 0; q[n0++] = HOME[w]; D[numOf(HOME[w], n)] = 1;
    while (h0 < n0) { const u32 x = q[h0++]; const int d = D[numOf(x, n)]; for (int p = 0; p < NP; p++) if (x & IN[p * K + w]) for (int t = 1; t < 4; t++) { const u32 *t0 = TT + ((p * 4 + t) * K + w) * 768, y = t0[x & 255] | t0[256 + (x >> 8 & 255)] | t0[512 + (x >> 16)], i = numOf(y, n); if (D[i]) continue; D[i] = d + 1; if (n0 == cap) { u32 *g = alloc(cap * 8); memcpy(g, q, cap * 4); q = g; cap *= 2; } q[n0++] = y; } } }
  return LED = 1;
}
INL int value(const u32 *s, int *low) { int v = 0, m = 0; for (int w = 0; w < K; w++) { const int d = PD[w][numOf(s[w], PN[w])] - 1; v += d; if (d > m) m = d; } *low = m; return v; }
static int can(const u32 *s, int p, int q) {          // can the layer make q quarter turns, also with stops on the way
  u32 im[4][MAXK]; u8 D[4]; for (int j = 0; j < 4; j++) turn(s, p, j, im[j]); may(im, p, D); return reach4(D, 0) >> q & 1; }
// ---- the state in cells() (rotation of every cell): all shapes are looked at, level by level, until no way of at most `longer` turns more than the shortest one can be left out.  width: at most so many shapes a level, those with the
// smallest sum first (0: all of them, `most` in all).  What is learnt about distances is kept for ways().   -> turns of the shortest way found, -1: there is none, -2: none found, too many shapes
typedef struct { i32 e; u8 m, low; u16 v; } Raw;
EX int reach(int longer, int most, int width, int rounds) {
  shapeOf(R0, S0); int best = 1 << 20; tabInit(&U, 8); { const int d = T.d[tabAt(&T, keyOf(S0))]; if (d) best = d - 1; } if (FULL && best > 1000) return -1;
  List L = { 0, 0, 0 }; Map V; mapInit(&V, 10); memcpy(push(&L), S0, K * 4); mapAdd(&V, keyOf(S0), 1); int ne = 0, ce = 1024, cd = 1024, cr = 4096; i32 *ea = alloc(ce * 4), *eb = alloc(ce * 4); u8 *db = alloc(cd), *lv = alloc(cd); Raw *raw = alloc(cr * sizeof(Raw)); u32 *ix = alloc(cr * 4); db[0] = 255; int lo = 0, over = 0;
  for (int k = 0; k + 1 + DEEP + 1 <= best + longer && lo < L.n && k < rounds; k++) {
    const int hi = L.n; int nr = 0, kept = 0; u32 at[2048]; for (int i = 0; i < 2048; i++) at[i] = 0;
    for (int e = lo; e < hi; e++) { const u32 *s = L.s + e * K; for (int p = 0; p < NP; p++) { if (stuck(s, p)) continue; if (nr + 3 > cr) { Raw *g = alloc(cr * 2 * sizeof(Raw)); memcpy(g, raw, nr * sizeof(Raw)); raw = g; cr *= 2; ix = alloc(cr * 4); } for (int q = 1; q < 4; q++) { int v = 0, low = 0; if (width) { u32 im[MAXK]; turn(s, p, q, im); v = value(im, &low); if (k + 1 + low > best + longer) continue; if (v > 2046) v = 2046; } raw[nr].e = e; raw[nr].m = p << 2 | q; raw[nr].low = low; raw[nr++].v = v; at[v + 1]++; } } }
    for (int i = 1; i < 2048; i++) at[i] += at[i - 1]; for (int i = 0; i < nr; i++) ix[at[raw[i].v]++] = i;          // (in the order of the values, equal ones as they came)
    for (int i = 0; i < nr; i++) { const Raw r = raw[ix[i]]; if (width && kept >= width) { over = 1; break; } u32 s[MAXK], im[MAXK]; memcpy(s, L.s + r.e * K, K * 4); turn(s, r.m >> 2, r.m & 3, im); const Key y = keyOf(im); const int d = r.low > DEEP ? 0 : T.d[tabAt(&T, y)], was = d ? 0 : V.v[mapAt(&V, y)]; if ((FULL && !d) || !can(s, r.m >> 2, r.m & 3)) continue;
      if (d) { if (d < db[r.e]) db[r.e] = d; if (k + d < best) best = k + d; continue; }
      int t = was; if (!t) { t = L.n + 1; mapAdd(&V, y, t); kept++; if (L.n >= cd) { u8 *g = alloc(cd * 2), *h = alloc(cd * 2); memcpy(g, db, cd); memcpy(h, lv, cd); db = g; lv = h; cd *= 2; } db[L.n] = 255; lv[L.n] = k + 1; memcpy(push(&L), im, K * 4); }
      if (ne == ce) { i32 *g = alloc(ce * 8), *h = alloc(ce * 8); memcpy(g, ea, ce * 4); memcpy(h, eb, ce * 4); ea = g; eb = h; ce *= 2; } ea[ne] = r.e; eb[ne++] = t - 1; if (!width && L.n > most) { over = 1; break; } }
    lo = hi; if (!width && over) break; if (k > 240) break; }
  STAT[0] = L.n; STAT[1] = ne; STAT[2] = over; if (best > 1000) return over || lo < L.n ? -2 : -1;
  for (int more = 1; more;) { more = 0; for (int i = ne - 1; i >= 0; i--) if (db[eb[i]] + 1 < db[ea[i]]) { db[ea[i]] = db[eb[i]] + 1; more = 1; } }
  for (int i = 0; i < L.n; i++) if (db[i] < 255 && lv[i] + db[i] <= best + longer) tabPut(&U, keyOf(L.s + i * K), db[i] + 1);
  return best;
}
// every way of exactly n turns to the box that does not touch it before; ends that look the same are one (cells with the same stickers are alike).  Ends found by earlier calls count as known (fresh: forget them)
// result, all bytes: per end n x (plane * 4 + quarter turns), then the rotation of every cell.  -> number of ends
static Map ENDS, SEEN; static u8 *RES; static int NRES, CRES, WAYN, MOSTN; static u8 PATHB[256];
static void looks(void) {          // a random number pair for every cell in every rotation: its place and its colours
  LOOK = alloc(N * 24 * 8); for (int i = 0; i < N; i++) for (int r = 0; r < 24; r++) { u32 pat = 0; for (int d = 0; d < 6; d++) if (HK[i] >> d & 1) { i8 o[3]; ap(ROT[r], DV[d], o); u32 w = d + 1; for (int k = dirOf(o); k; k--) w *= 7; pat += w; } i8 o[3]; ap(ROT[r], HP[i], o); u32 x = ((o[0] + 8) | (o[1] + 8) << 4 | (o[2] + 8) << 8) * 131071u + pat; LOOK[2 * (24 * i + r)] = rnd32(&x); LOOK[2 * (24 * i + r) + 1] = rnd32(&x); } }
static Key lookOf(const u8 *r) { Key k = { 0, 0 }; for (int i = 0; i < N; i++) { const u32 *z = LOOK + 2 * (24 * i + r[i]); k.a += z[0]; k.b += z[1]; } return k; }
static int go(const u8 *r, const u32 *s, int prev, int k) {
  const int rem = WAYN - k; for (int p = 0; p < NP; p++) { if (p == prev || stuck(s, p)) continue; u32 im[4][MAXK]; int want = 0; memcpy(im[0], s, K * 4); for (int q = 1; q < 4; q++) { turn(s, p, q, im[q]); const int d = dist(keyOf(im[q])); if (d && (rem == 1 ? d == 1 : d > 1 && d <= rem)) want |= 1 << q; } if (!want) continue; want &= turns(im, p);
    for (int q = 1; q < 4; q++) if (want >> q & 1) { u8 r2[MAXN]; spin(r, p, q, r2); PATHB[k] = p << 2 | q; Key h = lookOf(r2); WORK++;
        if (rem == 1) { if (mapAdd(&ENDS, h, 1)) continue; const int sz = WAYN + N; if ((NRES + 1) * sz > CRES) { u8 *g = alloc(CRES * 2 + sz * 64); memcpy(g, RES, NRES * sz); RES = g; CRES = CRES * 2 + sz * 64; } u8 *o = RES + NRES++ * sz; for (int i = 0; i < WAYN; i++) o[i] = PATHB[i]; for (int i = 0; i < N; i++) o[WAYN + i] = r2[i]; if (NRES >= MOSTN) return 1; continue; }
        h.a += rem * 0x9E3779B1u; if (mapAdd(&SEEN, h, 1)) continue; if (go(r2, im[q], p, k + 1)) return 1; } } return 0;
}
EX int ways(int n, int most, int fresh) { if (fresh || !ENDS.m) mapInit(&ENDS, 10); mapInit(&SEEN, 12); NRES = 0; CRES = 0; RES = 0; WAYN = n; MOSTN = most; WORK = 0; shapeOf(R0, S0); if (n > 250) return 0; if (!n) { int home = 1; for (int w = 0; w < K; w++) if (S0[w] != HOME[w]) home = 0; if (!home) return 0; mapAdd(&ENDS, lookOf(R0), 1); RES = alloc(N); memcpy(RES, R0, N); return NRES = 1; } go(R0, S0, -1, 0); return NRES; }
EX u8 *result(void) { return RES; }
// way i of the last ways() as the engine plays it: a turn that passes only with a stop on the way is made in parts.  Bytes plane * 4 + quarter turns in played(), -> how many
static u8 PLAY[1024]; EX u8 *played(void) { return PLAY; }
EX int play(int i) {
  const u8 *o = RES + i * (WAYN + N); int n = 0; u32 s[MAXK]; for (int w = 0; w < K; w++) s[w] = S0[w]; for (int k = 0; k < WAYN; k++) { const int p = o[k] >> 2, q = o[k] & 3; u32 im[4][MAXK]; u8 D[4]; i8 up[4] = { -1, -1, -1, -1 }, by[4]; for (int j = 0; j < 4; j++) turn(s, p, j, im[j]); may(im, p, D);
    int f[4], h = 0, m = 1; f[0] = 0; up[0] = 0; while (h < m) { const int x = f[h++]; for (int j = 1; j < 4; j++) { const int y = (x + j) & 3; if (D[x] >> (j - 1) & 1 && up[y] < 0) { up[y] = x; by[y] = j; f[m++] = y; } } } if (up[q] < 0) return 0;
    u8 c[4]; int l = 0; for (int y = q; y; y = up[y]) c[l++] = by[y]; while (l--) PLAY[n++] = p << 2 | c[l]; for (int w = 0; w < K; w++) s[w] = im[q][w]; } return n;
}
// ---- whole states: the shortest plan of all, through jumbled shapes too (exact, from both sides)
// the shapes as a graph, a memory of fixed size that is emptied when it is full: GD distance to the box + 1 (0: not known), GT per layer the turns that are possible (bits 1..3), those that can be taken back (bits 5..7) and the shapes they lead to
#define GCAP 65536
static u32 *GK, *GS; static i32 *GI, *GT; static u8 *GD; static int GN;
static void clearG(void) { if (!GI) { GI = alloc(GCAP * 8); GK = alloc(GCAP * 16); GS = alloc(GCAP * K * 4); GT = alloc(GCAP * NP * 16); GD = alloc(GCAP); } memset(GI, 0, GCAP * 8); GN = 0; }
static int shapeNo(const u32 *s) { u32 a = 0, b = 0; const u32 *t = ZT; for (int w = 0; w < K; w++, t += 1536) { const u32 x = s[w], *t0 = t + 2 * (x & 255), *t1 = t + 512 + 2 * (x >> 8 & 255), *t2 = t + 1024 + 2 * (x >> 16); a += t0[0] + t1[0] + t2[0]; b += t0[1] + t1[1] + t2[1]; }
  u32 i = (b ^ (b >> 15)) & (GCAP * 2 - 1); while (GI[i] && (GK[2 * i] != a || GK[2 * i + 1] != b)) i = (i + 1) & (GCAP * 2 - 1); if (GI[i]) return GI[i] - 1; GK[2 * i] = a; GK[2 * i + 1] = b; const int e = GN++; GI[i] = e + 1; memcpy(GS + e * K, s, K * 4); GD[e] = dist(keyOf(s)); for (int p = 0; p < NP; p++) GT[(e * NP + p) * 4] = -1; return e; }
static const i32 *edges(int e, int p) {
  i32 *t = GT + (e * NP + p) * 4; if (t[0] >= 0) return t; const u32 *s = GS + e * K; int m = 0; if (!stuck(s, p)) { u32 im[4][MAXK]; u8 D[4]; for (int q = 0; q < 4; q++) turn(s, p, q, im[q]); may(im, p, D); m = reach4(D, 0) & 14; for (int q = 1; q < 4; q++) { if (reach4(D, q) & 1) m |= 16 << q; if ((m | m >> 4) >> q & 1) t[q] = shapeNo(im[q]); } } t[0] = m; return t; }
INL int stateNo(const u8 *r) { u32 s[MAXK]; if (!GI || GN > GCAP - 64) clearG(); shapeOf(r, s); return shapeNo(s); }
// HM: every state within HB turns of the solved puzzle, made backwards and kept.  Value: 1 << 16 | turns << 8 | the first turn of the way home
static Map HM; static u8 *HF; static int HFN, HB, HP1;
EX int home(int most) {          // (level by level; a level that would bring it above `most`, reckoned with the growth of the last one, is not begun)
  if (!HM.m) { mapInit(&HM, 12); HF = alloc(24 * N); for (int y = 0; y < 24; y++) { u8 r[MAXN]; u32 s[MAXK]; int ok = 1; for (int i = 0; i < N; i++) r[i] = y; shapeOf(r, s); for (int w = 0; w < K; w++) if (s[w] != HOME[w]) ok = 0; if (ok && !mapAdd(&HM, lookOf(r), 1 << 16)) memcpy(HF + N * HFN++, r, N); } }
  while (HFN && HM.n + (double)HFN * HFN / (HP1 ? HP1 : HFN) <= most) { int cap = 1024, n = 0; u8 *nf = alloc(cap * N); const int d = HB + 1;
    for (int e = 0; e < HFN; e++) { const u8 *r = HF + e * N; const int x = stateNo(r); for (int p = 0; p < NP; p++) { const int m = edges(x, p)[0] >> 4; for (int q = 1; q < 4; q++) if (m >> q & 1) { u8 r2[MAXN]; spin(r, p, q, r2); if (mapAdd(&HM, lookOf(r2), 1 << 16 | d << 8 | p << 2 | (4 - q))) continue; if (n == cap) { u8 *g = alloc(cap * 2 * N); memcpy(g, nf, cap * N); nf = g; cap *= 2; } memcpy(nf + n++ * N, r2, N); } } }
    HP1 = HFN; HF = nf; HFN = n; HB = d; }
  return HB;
}
EX int homes(void) { return HM.n; }
// the state in cells() (after reach(longer, ...) = best that has seen all shapes): the shortest plan, looked for with one turn more each time, at most `most` states on this side.  A state is left out as long as its shape is too far from
// the box.  -> its turns, as the only end in result(); -1: none within the limits
static i32 HEAD[64][64];
EX int plan(int best, int longer, int most, int top) {
  if (GI) clearG(); int cap = 4096, n = 0, found = 99, fe = 0, fm = 0; u8 *st = alloc(cap * N), *mv = alloc(cap), *dp = alloc(cap); i32 *up = alloc(cap * 4), *nx = alloc(cap * 4); Map V; mapInit(&V, 12); if (top > 62) top = 62; for (int k = 0; k < 64; k++) for (int s = 0; s < 64; s++) HEAD[k][s] = -1;
  const Key k0 = lookOf(R0); const int h0 = HM.v[mapAt(&HM, k0)]; if (best > top) return -1; mapAdd(&V, k0, 1); memcpy(st, R0, N); n = 1; HEAD[0][best] = 0; nx[0] = -1; mv[0] = 255; if (h0) { found = h0 >> 8 & 255; fe = 0; fm = -1; }
  for (int D = best > HB ? best : HB + 1; D <= top && found > D; D++) for (int k = 0; k < D - HB && n <= most; k++) for (int s = 0; s <= D - k; s++) { int e = HEAD[k][s]; HEAD[k][s] = -1; for (; e >= 0 && n <= most; e = nx[e]) {
    u8 r[MAXN]; memcpy(r, st + e * N, N); if (V.v[mapAt(&V, lookOf(r))] != e + 1) continue; const int x = stateNo(r);          // (reached with fewer turns since)
    for (int p = 0; p < NP; p++) { if (p == mv[e] >> 2) continue; const i32 *t = edges(x, p); for (int q = 1; q < 4; q++) if (t[0] >> q & 1) {
      const int d = GD[t[q]]; int f = k + d; if (!d) { f = k + 2 + DEEP; if (f < best + longer + 1) f = best + longer + 1; } if (f > top || f >= found) continue;
      u8 r2[MAXN]; spin(r, p, q, r2); const Key y = lookOf(r2); const int h = HM.v[mapAt(&HM, y)]; if (h) { const int l = k + 1 + (h >> 8 & 255); if (l < found) { found = l; fe = e; fm = p << 2 | q; } continue; }
      const u32 at = mapAt(&V, y); const int v = V.v[at]; if (v && dp[v - 1] <= k + 1) continue;
      if (n == cap) { u8 *a = alloc(cap * 2 * N), *b = alloc(cap * 2), *c = alloc(cap * 2); i32 *g = alloc(cap * 8), *l = alloc(cap * 8); memcpy(a, st, cap * N); memcpy(b, mv, cap); memcpy(c, dp, cap); memcpy(g, up, cap * 4); memcpy(l, nx, cap * 4); st = a; mv = b; dp = c; up = g; nx = l; cap *= 2; }
      memcpy(st + n * N, r2, N); mv[n] = p << 2 | q; dp[n] = k + 1; up[n] = e; nx[n] = HEAD[k + 1][f - k - 1]; HEAD[k + 1][f - k - 1] = n++; if (v) V.v[at] = n; else mapAdd(&V, y, n); } } } }
  STAT[3] = n; STAT[4] = GN; if (n > most || found > top) return -1;
  int l = 0; u8 r[MAXN]; for (int e = fe; mv[e] != 255; e = up[e]) l++; int j = l; for (int e = fe; mv[e] != 255; e = up[e]) PATHB[--j] = mv[e]; if (fm >= 0) PATHB[l++] = fm; memcpy(r, R0, N); for (int i = 0; i < l; i++) { u8 o[MAXN]; spin(r, PATHB[i] >> 2, PATHB[i] & 3, o); memcpy(r, o, N); }
  for (int h; ((h = HM.v[mapAt(&HM, lookOf(r))]) >> 8 & 255);) { u8 o[MAXN]; PATHB[l++] = h & 255; spin(r, h >> 2 & 63, h & 3, o); memcpy(r, o, N); }
  WAYN = l; NRES = 1; RES = alloc(l + N); memcpy(RES, PATHB, l); memcpy(RES + l, r, N); return l;
}
