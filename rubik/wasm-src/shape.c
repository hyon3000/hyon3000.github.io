// Kernel of heli-solve-frames.js: shapes of puzzles with flat cuts and many pieces (what a frame is: see there).  No libc.
//
// Cells: a cell = lattice rotation g applied to the first cell of its orbit o, so a set of cells is a word of orbit bits for every g (L words when there are more than 32 orbits), and a rotation of the lattice only moves whole words.
// (A cell that some rotations leave in place has a bit for every g that leads to it.  Cells that no plane ever turns are left out.)
// A piece stands at R * h (cell): R = rotation of its frame, h = a rotation of the lattice; code = frame | h << 16.  A shape = up to MAXJ frames with the set of cells that are taken in each, and the stop of every plane.
typedef unsigned char u8; typedef unsigned short u16; typedef int i32; typedef unsigned int u32; typedef unsigned long long u64; typedef __UINTPTR_TYPE__ up;
#define EX __attribute__((visibility("default")))
#define INL static inline __attribute__((always_inline))
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif
#define MAXF 2048          // frames
#define MAXJ 20          // frames in one shape
#define MAXW 256          // words of a set of cells
#define MAXP 64          // planes
#define MAXH 64          // rotations of the lattice
#define MAXN 2048          // pieces
#define LEN 100          // turns of a way

#ifdef __wasm__
extern u8 __heap_base; static u32 hp;
static int need(u32 end) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (end <= have) return 1; u32 pg = (end - have + 65535) >> 16; return __builtin_wasm_memory_grow(0, pg) != (unsigned long)-1; }
EX void *alloc(u32 n) { u32 p = (hp + 15) & ~15u; if (p + n < p || !need(p + n)) return 0; hp = p + n; return (void *)p; }
EX void reset(void) { hp = ((u32)&__heap_base + 15) & ~15u; }
EX u32 mark(void) { return hp; }
EX void release(u32 p) { hp = p; }
#else
extern u8 *arena; static up hp; void *alloc(up n) { up p = (hp + 15) & ~(up)15; hp = p + n; return arena + p; } void reset(void) { hp = 0; } up mark(void) { return hp; } void release(up p) { hp = p; }
#endif
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((up)p & 3)) { *p++ = v; n--; } while (n >= 16) { ((u32 *)p)[0] = w; ((u32 *)p)[1] = w; ((u32 *)p)[2] = w; ((u32 *)p)[3] = w; p += 16; n -= 16; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((up)a | (up)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }
static u32 mix(u32 x) { x = (x ^ x >> 16) * 0x45d9f3bu; x = (x ^ x >> 16) * 0x45d9f3bu; return x ^ x >> 16; }

// ---- the puzzle (set by heli-solve-frames.js)
static int N, np, ns, nd, nh, ny, no, nw, H0; static const double *V, *AX, *LO, *HI, *ROT, *LR; static const i32 *VA; static const u8 *DI, *CL, *ST, *YP, *YH; static const u16 *PM, *BASE; static const i32 *ORB;          // BASE: first cell of an orbit; ORB: orbit of a cell, -1: left out
static u8 *MU, *INV, *GO; static u32 *ZS, FULL[MAXW]; static u64 KW[MAXW]; static double *CX;          // MU: product of two lattice rotations, INV: inverse, GO: some rotation that leads to the cell
// frames: rotation, the cells that every plane turns and those that block it, which planes are blocked at all, where every turn takes the frame, what the rotations of the puzzle make of it
static int nf; static double *FR; static u32 *FH, *FIN, *FCUT, *FS; static u64 *FB; static i32 *FTO; static u8 *FY;
#define CIN(f, p) (FIN + ((up)(f) * np + (p)) * nw)
#define CCUT(f, p) (FCUT + ((up)(f) * np + (p)) * nw)
static const double GEN[9] = { 0.913, 0.317, -0.529, 0.211, -0.733, 0.419, 0.613, 0.127, 0.857 };          // (any numbers: they tell the rotations of a frame apart)
INL void mul(const double *A, const double *C, double *R) { for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) R[i * 3 + j] = A[i * 3] * C[j] + A[i * 3 + 1] * C[3 + j] + A[i * 3 + 2] * C[6 + j]; }
INL int near9(const double *A, const double *C) { for (int i = 0; i < 9; i++) { double d = A[i] - C[i]; if (d > 1e-5 || d < -1e-5) return 0; } return 1; }
#define KEY(key) (int)(((key) + 4) * 262144)
// of all R * (lattice rotation) the one with the largest key stands for the frame -> its key; best = this rotation; inv: R = best * (lattice rotation inv)
static double stand(const double *R, double *best, int *inv) { double M[9], key = -1e9; int hb = 0; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) M[i * 3 + j] = R[i] * GEN[j] + R[3 + i] * GEN[3 + j] + R[6 + i] * GEN[6 + j]; for (int h = 0; h < nh; h++) { const double *L = LR + 9 * h; double s = 0; for (int i = 0; i < 9; i++) s += L[i] * M[i]; if (s > key + 1e-7) { key = s; hb = h; } } if (best) mul(R, LR + 9 * hb, best); *inv = INV[hb]; return key; }
// the reach of a cell along the axis (x, y, z): inside lo .. hi -> 1, across an end -> 2, beside -> 0
static int lies(int c, double x, double y, double z, double lo, double hi) {
  const double *m = CX + 4 * c, h = x * m[0] + y * m[1] + z * m[2]; if (h + m[3] < lo) return 0; if (h - m[3] > lo && h + m[3] < hi) return 1; double u = 1e9, v = -1e9; for (int i = VA[c]; i < VA[c + 1]; i += 3) { const double d = x * V[i] + y * V[i + 1] + z * V[i + 2]; if (d < u) u = d; if (d > v) v = d; }
  return u >= lo - 1e-6 && v <= hi + 1e-6 ? 1 : (u < lo - 1e-6 && v > lo + 1e-6) || (u < hi - 1e-6 && v > hi + 1e-6) ? 2 : 0;
}
#define AXIS(R, p) const double *a_ = AX + 3 * (p), x = a_[0] * (R)[0] + a_[1] * (R)[3] + a_[2] * (R)[6], y = a_[0] * (R)[1] + a_[1] * (R)[4] + a_[2] * (R)[7], z = a_[0] * (R)[2] + a_[1] * (R)[5] + a_[2] * (R)[8]
// rotation -> frame | h << 16.  -1: too many frames, or (all = 0) a new frame whose cells are in the way of every plane: no puzzle that has been turned a hundred times has pieces there, only the same layer could go on
static int where(const double *R, int all) {
  double best[9]; int h; const int q = KEY(stand(R, best, &h)); for (int e = -1; e <= 1; e++) for (u32 i = mix(q + e) & (4 * MAXF - 1); FH[i]; i = (i + 1) & (4 * MAXF - 1)) if (near9(FR + 9 * (FH[i] - 1), best)) return (FH[i] - 1) | h << 16;
  if (nf >= MAXF) return -1; if (!all) { int ok = 0; for (int p = 0; p < np && !ok; p++) { AXIS(best, p); ok = 1; for (int c = 0; c < N && ok; c++) if (ORB[c] >= 0 && lies(c, x, y, z, LO[p], HI[p]) == 2) ok = 0; } if (!ok) return -1; }
  const int k = nf++; for (int i = 0; i < 9; i++) FR[9 * k + i] = best[i]; u32 i = mix(q) & (4 * MAXF - 1); while (FH[i]) i = (i + 1) & (4 * MAXF - 1); FH[i] = k + 1; FB[k] = 0;
  for (int p = 0; p < np; p++) { AXIS(best, p); u8 r[MAXN]; for (int c = 0; c < N; c++) r[c] = ORB[c] < 0 ? 0 : lies(c, x, y, z, LO[p], HI[p]); u32 *in = CIN(k, p), *cut = CCUT(k, p); for (int o = 0; o < no; o++) for (int g = 0; g < nh; g++) { const int c = PM[g * N + BASE[o]]; if (r[c]) (r[c] == 1 ? in : cut)[(o >> 5) * nh + g] |= 1u << (o & 31); if (r[c] == 2) FB[k] |= 1ull << p; } }
  for (int y = 0; y < ny; y++) { double A[9]; int g; mul(LR + 9 * YH[y], best, A); FS[(up)k * ny + y] = mix(KEY(stand(A, 0, &g) + 1e-6)); FY[(up)k * ny + y] = g; } return k | h << 16;
}
static int turn(int f, int p, int d) { i32 *t = FTO + ((up)f * np + p) * nd + d; if (!*t) { double R[9]; mul(ROT + (p * nd + d) * 9, FR + 9 * f, R); const int c = where(R, 0); *t = c < 0 ? -1 : c + 1; } return *t < 0 ? -1 : *t - 1; }          // where the turn takes a frame: frame | h << 16, or -1
EX int frames(void) { return nf; }

typedef struct { int n; u16 f[MAXJ + 1]; u8 g[MAXP]; u32 w[(MAXJ + 1) * MAXW] __attribute__((aligned(16))); } Shape; typedef struct { Shape s; u16 u[MAXN]; u8 h[MAXN]; } Level;
static Level *LV; static u32 *DK, dn;          // for the ways down the table: the state at every turn; states met
#define DM ((1u << 18) - 1)
static int STRICT, NT, LOW; static u32 *TK, TM; static u8 *TD;          // table of the shapes near the lattice: how many, check numbers, size - 1, distance + 1; a shape that is not in it is at least LOW turns away
EX void h_init(int N_, int np_, int ns_, int nd_, int nh_, int ny_, int no_, const double *v, const i32 *va, const double *ax, const double *lo, const double *hi, const double *rot, const double *lr, const u16 *pm, const u8 *di, const u8 *cl, const u8 *st, const u8 *yp, const u8 *yh, const u16 *base, const i32 *orb) {
  N = N_; np = np_; ns = ns_; nd = nd_; nh = nh_; ny = ny_; no = no_; V = v; VA = va; AX = ax; LO = lo; HI = hi; ROT = rot; LR = lr; PM = pm; DI = di; CL = cl; ST = st; YP = yp; YH = yh; BASE = base; ORB = orb; nw = (((no + 31) >> 5) * nh + 3) & ~3; nf = NT = STRICT = 0;
  memset(FULL, 0, sizeof FULL); for (int o = 0; o < no; o++) for (int g = 0; g < nh; g++) FULL[(o >> 5) * nh + g] |= 1u << (o & 31); for (int i = 0; i < nw; i++) KW[i] = (u64)mix(2 * i + 1000003) << 32 | mix(2 * i + 6000011) | 1;
  FR = alloc(MAXF * 72); FH = alloc(4 * MAXF * 4); FIN = alloc((up)MAXF * np * nw * 4); FCUT = alloc((up)MAXF * np * nw * 4); FTO = alloc((up)MAXF * np * nd * 4); FY = alloc((up)MAXF * ny); FS = alloc((up)MAXF * ny * 4); FB = alloc(MAXF * 8); MU = alloc(nh * nh); INV = alloc(nh); GO = alloc(N); CX = alloc(N * 32); ZS = alloc((up)np * ns * ny * 4); DK = alloc((up)4 << 18); LV = alloc(sizeof(Level) * 41);
  memset(FH, 0, 4 * MAXF * 4); memset(FIN, 0, (up)MAXF * np * nw * 4); memset(FCUT, 0, (up)MAXF * np * nw * 4); memset(FTO, 0, (up)MAXF * np * nd * 4);
  for (int a = 0; a < nh; a++) for (int b = 0; b < nh; b++) { double A[9]; mul(LR + 9 * a, LR + 9 * b, A); for (int c = 0; c < nh; c++) if (near9(LR + 9 * c, A)) { MU[a * nh + b] = c; if (!c) INV[b] = a; break; } }          // (LR[0] = 1)
  for (int c = 0; c < N; c++) { double *m = CX + 4 * c, r = 0; const int n = (VA[c + 1] - VA[c]) / 3; m[0] = m[1] = m[2] = 0; for (int i = VA[c]; i < VA[c + 1]; i++) m[(i - VA[c]) % 3] += V[i] / n; for (int i = VA[c]; i < VA[c + 1]; i += 3) { double x = V[i] - m[0], y = V[i + 1] - m[1], z = V[i + 2] - m[2], d = x * x + y * y + z * z; if (d > r) r = d; } m[3] = __builtin_sqrt(r) + 1e-5; }          // middle and radius of the cells
  for (int o = 0; o < no; o++) for (int g = 0; g < nh; g++) GO[PM[g * N + BASE[o]]] = g;
  for (int p = 0; p < np; p++) for (int c = 0; c < ns; c++) for (int y = 0; y < ny; y++) ZS[(p * ns + c) * ny + y] = c ? mix(0x100000 + YP[y * np + p] * 64 + c) : 0;
  where(LR, 1); H0 = 0; for (int h = 0; h < nh; h++) if (near9(LR + 9 * h, FR)) H0 = h;          // (the lattice is frame 0)
}
#ifdef __wasm_simd128__
#define VL(p) wasm_v128_load(p)
INL int meet(const u32 *a, const u32 *b) { v128_t x = wasm_v128_and(VL(a), VL(b)); for (int i = 4; i < nw; i += 4) x = wasm_v128_or(x, wasm_v128_and(VL(a + i), VL(b + i))); return wasm_v128_any_true(x); }
INL int bitsof(const u32 *w) { v128_t s = wasm_i32x4_const_splat(0); for (int i = 0; i < nw; i += 4) s = wasm_i32x4_add(s, wasm_u32x4_extadd_pairwise_u16x8(wasm_u16x8_extadd_pairwise_u8x16(wasm_i8x16_popcnt(VL(w + i))))); return wasm_i32x4_extract_lane(s, 0) + wasm_i32x4_extract_lane(s, 1) + wasm_i32x4_extract_lane(s, 2) + wasm_i32x4_extract_lane(s, 3); }
#else
INL int meet(const u32 *a, const u32 *b) { u32 x = 0; for (int i = 0; i < nw; i++) x |= a[i] & b[i]; return x != 0; }
INL int bitsof(const u32 *w) { int c = 0; for (int i = 0; i < nw; i++) { u32 x = w[i]; x -= x >> 1 & 0x55555555; x = (x & 0x33333333) + (x >> 2 & 0x33333333); c += ((x + (x >> 4)) & 0x0f0f0f0f) * 0x01010101u >> 24; } return c; }
#endif
static u64 blocked(const Shape *s) { u64 b = 0; for (int j = 0; j < s->n; j++) { const u32 *w = s->w + j * nw; u64 q = FB[s->f[j]] & ~b; while (q) { const int p = __builtin_ctzll(q); q &= q - 1; if (meet(w, CCUT(s->f[j], p))) b |= 1ull << p; } } return b; }          // the planes that some piece blocks
INL int turns(const Shape *s, int p) { for (int j = 0; j < s->n; j++) if (meet(s->w + j * nw, CIN(s->f[j], p))) return 1; return 0; }
INL int offs(const Shape *s) { int c = 0; for (int j = 0; j < s->n; j++) if (s->f[j]) c += bitsof(s->w + j * nw); return c; }
// the turn of the plane p from stop s to stop t -> 0: not possible (frames)
static int child(const Shape *x, int p, int s, int t, Shape *y) {
  const int d = DI[(p * ns + s) * ns + t]; int q = 0, to[MAXJ + 1]; for (int j = 0; j < x->n; j++) { to[j] = -1; if (meet(x->w + j * nw, CIN(x->f[j], p)) && (to[j] = turn(x->f[j], p, d)) < 0) return 0; }
  for (int j = 0; j < x->n; j++) { const u32 *w = x->w + j * nw, *in = CIN(x->f[j], p); u32 *v = y->w + q * nw, any = 0; for (int i = 0; i < nw; i++) { const u32 z = w[i] & ~in[i]; v[i] = z; any |= z; } if (any) y->f[q++] = x->f[j]; }
  for (int j = 0; j < x->n; j++) if (to[j] >= 0) { const u32 *w = x->w + j * nw, *in = CIN(x->f[j], p); const int k = to[j] & 65535; const u8 *m = MU + (to[j] >> 16) * nh; int r = 0; while (r < q && y->f[r] != k) r++; u32 *v = y->w + r * nw; if (r == q) { if (q >= MAXJ) return 0; y->f[q++] = k; for (int i = 0; i < nw; i++) v[i] = 0; }
    for (int l = 0; l < no; l += 32, w += nh, in += nh, v += nh) for (int g = 0; g < nh; g++) v[m[g]] |= w[g] & in[g]; }
  y->n = q; memcpy(y->g, x->g, np); y->g[p] = t; return 1;
}
// the name of a shape: the same for all rotations of the puzzle.  The rotation is chosen by what is quickly counted (stops, cells per frame); only the few rotations that are equal in that are summed word by word
static u64 name(const Shape *s) {
  u32 S[MAXH] __attribute__((aligned(16))) = { 0 }; for (int j = 0; j < s->n; j++) if (s->f[j]) { const u32 c = 2 * bitsof(s->w + j * nw) + 1, *f = FS + (up)s->f[j] * ny; for (int y = 0; y < ny; y++) S[y] += f[y] * c; } for (int p = 0; p < np; p++) { const int c = CL[p * ns + s->g[p]]; if (c) { const u32 *z = ZS + (p * ns + c) * ny; for (int y = 0; y < ny; y++) S[y] += z[y]; } }
  u32 b = S[0]; for (int y = 1; y < ny; y++) if (S[y] < b) b = S[y]; u64 best = ~0ull; for (int y = 0; y < ny; y++) if (S[y] == b) { u64 r = 0; for (int j = 0; j < s->n; j++) { const up q = (up)s->f[j] * ny + y; const u8 *m = MU + FY[q] * nh; const u32 *w = s->w + j * nw; const u64 *k = KW; u64 a = FS[q]; for (int l = 0; l < no; l += 32, w += nh, k += nh) for (int g = 0; g < nh; g++) a += w[g] * k[m[g]]; a = (a ^ a >> 29) * 0x9e3779b97f4a7c15ull; r += a ^ a >> 32; } if (r < best) best = r; }
  best = (best ^ (u64)b << 17) * 0xbf58476d1ce4e5b9ull; return best ^ best >> 31;
}
// ---- the contact rule of the engine (heli-solve-ways-bond.js knows it): cells() = frame * N + cell of every cell that is taken, turning() = which of them the plane turns; refuse() -> 1: the engine does not make this turn
extern int refuse(int c, int p, int d); static i32 VV[MAXN]; static u16 LL[MAXN]; EX i32 *cells(void) { return VV; } EX u16 *turning(void) { return LL; } EX double *rots(void) { return FR; } EX void strict(int on) { STRICT = on; }
static int loose(const Shape *s, int p, int t) {
  int n = 0, c = 0; for (int i = 0; i < N; i++) if (ORB[i] < 0) VV[n++] = i; for (int j = 0; j < s->n; j++) { const u32 *w = s->w + j * nw, *in = CIN(s->f[j], p); for (int l = 0; l < no; l += 32, w += nh, in += nh) for (int g = 0; g < nh; g++) for (u32 x = w[g]; x; x &= x - 1) { const int q = PM[g * N + BASE[l + __builtin_ctz(x)]]; if (GO[q] != g) continue; if (n >= N) return 0; if (in[g] & x & -x) LL[c++] = n; VV[n++] = s->f[j] * N + q; } }
  return n == N && refuse(c, p, DI[(p * ns + s->g[p]) * ns + t]);
}
// ---- the table: the shapes near the lattice with their distance + 1
INL int look(u64 a) { u32 i = (u32)a & TM, k = (u32)(a >> 32) | 1; while (TD[i]) { if (TK[i] == k) return TD[i]; i = (i + 1) & TM; } return 0; }
INL int put(u64 a, int d) { u32 i = (u32)a & TM, k = (u32)(a >> 32) | 1; while (TD[i]) { if (TK[i] == k) return 0; i = (i + 1) & TM; } TK[i] = k; TD[i] = d; NT++; return 1; }
typedef struct { int n, cap; u32 k, kc; u32 *at, *w; u16 *f; u8 *g; } Pool;
static int pool(Pool *P, int cap, u32 kc) { P->n = 0; P->cap = cap; P->k = 0; P->kc = kc; P->at = alloc((up)(cap + 1) * 4); P->f = alloc((up)kc * 2); P->w = alloc((up)kc * nw * 4); P->g = alloc((up)cap * np); if (!P->g) return 0; P->at[0] = 0; return 1; }
static int store(Pool *P, const Shape *s) { if (P->n >= P->cap || P->k + s->n > P->kc) return 0; memcpy(P->f + P->k, s->f, s->n * 2); memcpy(P->w + (up)P->k * nw, s->w, (up)s->n * nw * 4); memcpy(P->g + (up)P->n * np, s->g, np); P->k += s->n; P->at[++P->n] = P->k; return 1; }
static void fetch(const Pool *P, int e, Shape *s) { u32 a = P->at[e]; s->n = P->at[e + 1] - a; memcpy(s->f, P->f + a, s->n * 2); memcpy(s->w, P->w + (up)a * nw, (up)s->n * nw * 4); memcpy(s->g, P->g + (up)e * np, np); }
static i32 CNT[32]; EX i32 *counts(void) { return CNT; }
EX int near(int most, int lg) {          // every shape up to the last whole level that keeps the number of shapes below `most` -> LOW
  if (NT) return LOW; TM = (1u << lg) - 1; TK = alloc((up)4 << lg); TD = alloc((up)1 << lg); memset(TD, 0, (up)1 << lg); static Shape s, y; s.n = 1; s.f[0] = 0; memcpy(s.w, FULL, nw * 4); memset(s.g, 0, np); up m0 = (up)mark(); Pool A, B; pool(&A, 1, 1); store(&A, &s); put(name(&s), 1); CNT[0] = 1; LOW = 99;
  for (int d = 1; d < 30; d++) {
    const double est = d > 2 ? (double)CNT[d - 1] * CNT[d - 1] / CNT[d - 2] : 64 * np; if (d > 2 && est * 1.3 > most) { LOW = d; break; } const int cap = est * 1.6 + 256; pool(&B, cap, cap * 5); int full = 0;
    for (int e = 0; e < A.n && !full; e++) { fetch(&A, e, &s); const u64 b = blocked(&s); for (int p = 0; p < np && !full; p++) { if (b >> p & 1 || !turns(&s, p)) continue; for (int t = 0; t < ST[p] && !full; t++) { if (t == s.g[p] || !child(&s, p, s.g[p], t, &y)) continue; if ((u32)NT * 2 >= TM) full = 1; else if (put(name(&y), d + 1) && !store(&B, &y)) full = 1; } } }
    CNT[d] = B.n; if (full) { LOW = d; break; } if (!B.n) break; A = B; }
  release(m0); return LOW;
}
// ---- beam search from a state far away to the table.  Value (small = good) = sum of WT[i] * (planes that are blocked, frames beside the lattice, pieces off the lattice * 64 / N, planes off the lattice stops); WT[4]: at most so many thousandths of the beam with the same value
static Shape X0; static u16 U0[MAXN]; static u8 UH[MAXN]; static int OFF0; static i32 WT[8] = { 64, 64, 8, 0, 100 }; EX i32 *weights(void) { return WT; }
INL void take(u32 *w, int c) { const int o = ORB[c]; if (o >= 0) for (int g = 0; g < nh; g++) if (PM[g * N + BASE[o]] == c) w[(o >> 5) * nh + g] |= 1u << (o & 31); }
EX int load(const double *R, const u8 *g) {          // the state: rotation of every piece, stops of the planes -> 0: on the lattice, -1: it does not fit in
  X0.n = 0; memset(X0.w, 0, sizeof X0.w); memcpy(X0.g, g, np); for (int c = 0; c < N; c++) { const int w = where(R + 9 * c, 1), f = w & 65535; int j = 0; if (w < 0) return -1; U0[c] = f; UH[c] = w >> 16; while (j < X0.n && X0.f[j] != f) j++; if (j == X0.n) { if (j >= MAXJ) return -1; X0.f[X0.n++] = f; } take(X0.w + j * nw, PM[(w >> 16) * N + c]); } return OFF0 = offs(&X0);
}
typedef struct { i32 *up; u32 *mv; } Trail; static Trail TR[LEN + 1]; typedef struct { int r, e, d; u32 m; } Hit; static Hit *HIT; static int nhit; EX Hit *hits(void) { return HIT; } static u32 WORK, DW; EX u32 work(void) { return WORK; }          // (DW: work of the listing since the last search, it ends at some limit)
static u32 PATH[2 * LEN]; EX u32 *path(void) { return PATH; } static int trace(const Hit *q) { PATH[q->r - 1] = q->m; for (int r = q->r - 1, e = q->e; r > 0; r--) { PATH[r - 1] = TR[r].mv[e]; e = TR[r].up[e]; } return q->r; }
EX int walk(int q) { return HIT[q].r ? trace(HIT + q) : 0; }
INL int value(const Shape *s, int off) { int nz = 0; if (WT[3]) for (int p = 0; p < np; p++) nz += CL[p * ns + s->g[p]] != 0; const int v = WT[0] * __builtin_popcountll(blocked(s)) + WT[1] * s->n + WT[2] * off * 64 / N + WT[3] * nz; return v < 0 ? 0 : v > 65535 ? 65535 : v; }
#define MAXHIT 20000
EX int reach(int W, int rounds, int longer) {          // -> number of meetings with the table (hits(): round, ..., distance from there)
  static Shape s, y; WORK = DW = 0; nhit = 0; HIT = alloc(MAXHIT * sizeof(Hit)); { const int d = OFF0 ? look(name(&X0)) : 1; if (d) { HIT[0].r = 0; HIT[0].d = d - 1; return nhit = 1; } }
  int lg = 16; while (lg < 22 && (1u << lg) < (u32)W * 600) lg++; const u32 SM = (1u << lg) - 1; u32 *SK = alloc((up)4 << lg), sn = 0; memset(SK, 0, (up)4 << lg); Pool P[2]; for (int i = 0; i < 2; i++) if (!pool(P + i, W + 1, W * 8 + 64)) return 0; int a = 0, best = 1 << 20; store(P, &X0);
  const int cap = W * (STRICT ? 160 : 100) + 4096; u64 *cz = alloc(STRICT ? (up)cap * 8 : 8); u8 *no_ = alloc(STRICT ? cap : 1); i32 *cv = alloc((up)cap * 4), *ce = alloc((up)cap * 4), *ix = alloc((up)cap * 4); u32 *cm = alloc((up)cap * 4); if (!cm || !cz) return 0; static u32 H[65537]; static u16 HV[65536];
#define SEEN(z, mark) ({ u32 i_ = (u32)(z) & SM, k_ = (u32)((z) >> 32) | 1; int r_ = 0; while (SK[i_]) { if (SK[i_] == k_) { r_ = 1; break; } i_ = (i_ + 1) & SM; } if (!r_ && (mark) && sn * 4 < SM * 3) { SK[i_] = k_; sn++; } r_; })          // (with the contact rule a shape counts as seen only when it was not a refused turn that led there)
  { const u64 z = name(&X0); (void)SEEN(z, 1); }
  for (int r = 1; r <= rounds && r < LEN && P[a].n && r - 1 + LOW <= best + longer; r++) {
    const Pool *A = P + a; int n = 0; memset(H, 0, sizeof H); for (int e = 0; e < A->n; e++) { fetch(A, e, &s); const int last = r > 1 ? (int)(TR[r - 1].mv[e] >> 16) : -1; const u64 bl = blocked(&s); for (int p = 0; p < np; p++) { if (p == last || bl >> p & 1 || !turns(&s, p)) continue; for (int t = 0; t < ST[p]; t++) {
      if (t == s.g[p] || !child(&s, p, s.g[p], t, &y)) continue; WORK++; const u64 z = name(&y); if (SEEN(z, !STRICT)) continue; const u32 m = p << 16 | s.g[p] << 8 | t; const int f = offs(&y), d = f ? look(z) : 1;
      if (d) { if (r + d - 1 <= best + longer && nhit < MAXHIT && !(STRICT && loose(&s, p, t))) { if (r + d - 1 < best) best = r + d - 1; Hit *q = HIT + nhit++; q->r = r; q->e = e; q->m = m; q->d = d - 1; } continue; }
      if (n < cap) { const int v = value(&y, f); cv[n] = v; ce[n] = e; cm[n] = m; if (STRICT) { cz[n] = z; no_[n] = 0; } n++; H[v + 1]++; } } } }
    // the best W of them, first at most `lim` of every value
    for (int v = 0; v < 65536; v++) H[v + 1] += H[v]; for (int i = 0; i < n; i++) ix[H[cv[i]]++] = i; Pool *B = P + (a ^ 1); B->n = 0; B->k = 0; const int k = n < W ? n : W, lim = WT[4] ? W * WT[4] / 1000 : W; Trail *T = TR + r; T->up = alloc((up)k * 4 + 4); T->mv = alloc((up)k * 4 + 4); memset(HV, 0, sizeof HV);
    for (int pass = 0; pass < 2 && B->n < k; pass++) for (int i = 0; i < n && B->n < k; i++) { const int c = ix[i]; if (c < 0 || (!pass && HV[cv[c]] >= lim)) continue; ix[i] = -1; if (STRICT && SEEN(cz[c], 0)) continue; fetch(A, ce[c], &s); if (STRICT) { if (loose(&s, cm[c] >> 16, cm[c] & 255)) { no_[c] = 1; continue; } (void)SEEN(cz[c], 1); } HV[cv[c]]++; child(&s, cm[c] >> 16, cm[c] >> 8 & 255, cm[c] & 255, &y); T->up[B->n] = ce[c]; T->mv[B->n] = cm[c]; if (!store(B, &y)) { pass = 2; break; } }
    if (STRICT) for (int i = 0; i < n; i++) if (!no_[i]) (void)SEEN(cz[i], 1);
    a ^= 1;
  }
  int k = 0; for (int i = 0; i < nhit; i++) if (HIT[i].r + HIT[i].d <= best + longer) HIT[k++] = HIT[i]; return nhit = k;
}
// ---- down the table: every way of r turns from the state x (reached by the meeting q) to the lattice that does not touch it before; way(turns): the page gets path() and ends(): the rotation of the lattice that every piece ends with
extern int way(int len); static u8 END[MAXN]; EX u8 *ends(void) { return END; } EX void fresh(void) { memset(DK, 0, (up)4 << 18); dn = 0; }
static void move(const Level *a, int p, int s, int t, Level *b) { const int d = DI[(p * ns + s) * ns + t]; for (int c = 0; c < N; c++) { const int f = a->u[c], n = PM[a->h[c] * N + c], o = ORB[n]; if (o >= 0 && CIN(f, p)[(o >> 5) * nh + GO[n]] >> (o & 31) & 1) { const int w = turn(f, p, d); b->u[c] = w & 65535; b->h[c] = MU[(w >> 16) * nh + a->h[c]]; } else { b->u[c] = f; b->h[c] = a->h[c]; } } }
static int descend(int k, int left, int len, int prev) {          // k: level; len: turns so far
  Level *a = LV + k, *b = a + 1; const int r = left - 1; const u64 bl = blocked(&a->s); for (int p = 0; p < np; p++) { if (p == prev || bl >> p & 1 || !turns(&a->s, p)) continue; const int s = a->s.g[p]; for (int t = 0; t < ST[p]; t++) {
    if (t == s || !child(&a->s, p, s, t, &b->s)) continue; if (++DW > 4000000) return 1; const int w = offs(&b->s); if (r ? !w : w) continue; if (r) { const int d = look(name(&b->s)); if ((d ? d - 1 : LOW) > r) continue; } if (STRICT && loose(&a->s, p, t)) continue; move(a, p, s, t, b); PATH[len] = p << 16 | s << 8 | t;
    if (!r) { for (int c = 0; c < N; c++) END[c] = MU[H0 * nh + b->h[c]]; if (way(len + 1)) return 1; } else { u64 z = r; for (int c = 0; c < N; c++) z = (z ^ (b->u[c] * 64 + b->h[c] + 1)) * 0x9e3779b97f4a7c15ull, z ^= z >> 31; u32 i = (u32)z & DM, q = (u32)(z >> 32) | 1; while (DK[i] && DK[i] != q) i = (i + 1) & DM; if (DK[i] || dn * 4 > DM * 3) continue; DK[i] = q; dn++; if (descend(k + 1, r, len + 1, p)) return 1; }
  } } return 0;
}
EX int down(int q, int r) {          // the meeting q, r more turns -> 1: the page has enough
  Level *a = LV; a->s = X0; memcpy(a->u, U0, N * 2); memcpy(a->h, UH, N); const int len = walk(q); for (int i = 0; i < len; i++) { Level *b = a == LV ? LV + 1 : LV; const int p = PATH[i] >> 16, s = PATH[i] >> 8 & 255, t = PATH[i] & 255; child(&a->s, p, s, t, &b->s); move(a, p, s, t, b); a = b; }
  if (a != LV) *LV = *a; if (!r) { for (int c = 0; c < N; c++) END[c] = MU[H0 * nh + LV->h[c]]; return way(len); } return r > 39 ? 0 : descend(0, r, len, -1);
}
EX int ask(int p, int t) { return blocked(&X0) >> p & 1 ? -1 : loose(&X0, p, t); }          // (for tests: the plane p of the state to the stop t: -1: blocked, 1: refused by the contact rule)
