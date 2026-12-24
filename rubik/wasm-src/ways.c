// Kernel of heli-solve-ways-net.js: beam search from a jumbled shape of the piece engine to the table of shapes near the lattice, guided by a small net.  No libc.
//
// A state = pose of every piece + stop of every plane (heli-solve-ways.js explains poses, places and sums).  One evaluation of the net rates all turns of a state: the state is looked at in 24 views (the rotations of the body);
// in every view the vectors of the places that are taken and of the stops of the planes are added up (kept from the state before: a turn changes only the pieces that it moves), two layers follow, and the view that takes a plane to
// the first edge gives the ratings of its turns: how many turns are left after it.  All numbers are whole, so WebAssembly and plain JavaScript find the same ways.
typedef unsigned char u8; typedef signed char i8; typedef short i16; typedef unsigned short u16; typedef int i32; typedef unsigned int u32;
#define EX __attribute__((visibility("default")))
#define INL static inline __attribute__((always_inline))
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif
extern u8 __heap_base; static u32 hp;
static int need(u32 end) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (end <= have) return 1; u32 pg = (end - have + 65535) >> 16; return __builtin_wasm_memory_grow(0, pg) != (unsigned long)-1; }
EX void *alloc(u32 n) { u32 p = (hp + 15) & ~15u; if (p + n < p || !need(p + n)) return 0; hp = p + n; return (void *)p; }
EX void reset(void) { hp = ((u32)&__heap_base + 15) & ~15u; }
EX u32 mark(void) { return hp; }
EX void release(u32 p) { hp = p; }
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 16) { ((u32 *)p)[0] = w; ((u32 *)p)[1] = w; ((u32 *)p)[2] = w; ((u32 *)p)[3] = w; p += 16; n -= 16; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }

int miss(int id, int p, int d);          // (page) the pose that the turn of the plane p by the angle d takes a pose to; new poses are put into the tables
int loose(const u16 *v, const u16 *l, int c, int p, int d);          // (page) the contact rule: does the engine refuse this turn (v = poses of the state, l = the c pieces that turn)

// ---- the puzzle (written by the page) and the net
#define MAXP 128
#define MAXN 1024
static int N, np, ns, nd, nw, nv, D, H, K, nq, most; static u16 *ROW; static u8 *LAT; static u32 *CUT, *INS, *NX; static i32 *Z1, *Z2; static u16 *NEXT; static u32 nxn, nxc;          // per pose: row of its place, on the lattice, planes it blocks and planes that turn it, where its turns begin in NEXT, sums
static const u8 *DI; static const i32 *S1, *S2;          // [plane, stop, stop] -> angle; sums of the stops
static i8 *R; static const i16 *W, *O, *BI; static const i32 *C, *E0; static const u16 *VP; static const u8 *OI; static const i16 *VO; static int sh, qs, q0, no; static double sq, sv; static int V0;          // rows of the net; layers; for a plane the two views that rate it
static const i32 *TA, *TB; static const u8 *TD; static u32 TM;          // the table of heli-solve-ways.js
EX void init(int N_, int np_, int ns_, int nd_, int nv_, int D_, int H_, int K_, int most_, const u8 *di, const i32 *s1, const i32 *s2) {
  N = N_; np = np_; ns = ns_; nd = nd_; nw = (np + 31) >> 5; nv = nv_; D = D_; H = H_; K = K_; nq = nv * D; most = most_; DI = di; S1 = s1; S2 = s2;
  ROW = alloc(most * 2); LAT = alloc(most); CUT = alloc(most * nw * 4); INS = alloc(most * nw * 4); NX = alloc(most * 4); Z1 = alloc(most * 4); Z2 = alloc(most * 4); nxc = most * 7 * nd; NEXT = alloc(nxc * 2); nxn = 0;
}
EX void net(i8 *r, const i16 *bi, const i16 *w, const i32 *c, const i16 *o, const i32 *e0, const u16 *vp, int sh_, int qs_, int q0_) { OI = DI; no = nd; VO = 0; R = r; BI = bi; W = w; C = c; O = o; E0 = e0; VP = vp; sh = sh_; qs = qs_; q0 = q0_; }
// the net tells chances instead of turns left: oi[plane, stop, stop] = output of a turn (no outputs a plane), sq = size of one step of an output; vo, v0, sv: the output that says how many turns are left in the state, and how much it counts
EX void guess(const u8 *oi, int no_, double sq_, const i16 *vo, int v0, double sv_) { OI = oi; no = no_; sq = sq_; VO = vo; V0 = v0; sv = sv_; }
EX void near(const i32 *a, const i32 *b, const u8 *d, u32 m) { TA = a; TB = b; TD = d; TM = m; }
// a new pose (they come in the order of their numbers); w = its bits, first `cut`, then `ins`.  0: no room
EX int pose(int id, int row, int lat, int z1, int z2, const u32 *w) {
  if (id >= most) return 0; int k = 0; for (int i = 0; i < nw; i++) { CUT[id * nw + i] = w[i]; INS[id * nw + i] = w[nw + i]; k += __builtin_popcount(w[nw + i]); }
  if (nxn + k * nd > nxc) return 0; ROW[id] = row; LAT[id] = lat; Z1[id] = z1; Z2[id] = z2; NX[id] = nxn; memset(NEXT + nxn, 0, k * nd * 2); nxn += k * nd; return 1;
}
static const u16 *V;
INL int to(int x, u32 at, int p, int d) { int q = NEXT[at + d]; if (q) return q - 1; q = miss(x, p, d); NEXT[at + d] = q + 1; return q; }

// ---- sets of shapes: open addressing, two sums as the key
static i32 *SA, *SB; static u32 SM, SN; static i32 *SV, put, hit;          // put: what is written beside a new key, hit: what was beside the key that seen() has found
INL u32 slot(i32 a) { return (u32)a ^ ((u32)a >> 15); }
INL int look(i32 a, i32 b) { u32 i = slot(a) & TM; while (TD[i]) { if (TA[i] == a && TB[i] == b) return TD[i]; i = (i + 1) & TM; } return 0; }
INL int seen(i32 a, i32 b) { if (!a && !b) a = 1; u32 i = slot(a) & SM; while (SA[i] | SB[i]) { if (SA[i] == a && SB[i] == b) { hit = SV[i]; return 1; } i = (i + 1) & SM; } return 0; }
INL int add(i32 a, i32 b) { if (!a && !b) a = 1; u32 i = slot(a) & SM; while (SA[i] | SB[i]) { if (SA[i] == a && SB[i] == b) return 0; i = (i + 1) & SM; } if (SN * 4 > SM * 3) return 1; SA[i] = a; SB[i] = b; SV[i] = put; SN++; return 1; }

// ---- the net: sums of the rows of a state (nq numbers of 16 bits) -> ratings of its turns [plane, stop]
INL void row(i16 *a, const i8 *r, const i8 *q) {          // a += r - q
#ifdef __wasm_simd128__
  for (int i = 0; i < nq; i += 16) { v128_t x = wasm_v128_load(r + i), y = wasm_v128_load(q + i); wasm_v128_store(a + i, wasm_i16x8_add(wasm_v128_load(a + i), wasm_i16x8_sub(wasm_i16x8_extend_low_i8x16(x), wasm_i16x8_extend_low_i8x16(y)))); wasm_v128_store(a + i + 8, wasm_i16x8_add(wasm_v128_load(a + i + 8), wasm_i16x8_sub(wasm_i16x8_extend_high_i8x16(x), wasm_i16x8_extend_high_i8x16(y)))); }
#else
  for (int i = 0; i < nq; i++) a[i] = (i16)(a[i] + r[i] - q[i]);
#endif
}
INL i32 dot(const i16 *a, const i16 *b, int n) {
#ifdef __wasm_simd128__
  v128_t s = wasm_i32x4_const_splat(0); for (int i = 0; i < n; i += 8) s = wasm_i32x4_add(s, wasm_i32x4_dot_i16x8(wasm_v128_load(a + i), wasm_v128_load(b + i)));
  s = wasm_i32x4_add(s, wasm_i32x4_shuffle(s, s, 2, 3, 0, 1)); s = wasm_i32x4_add(s, wasm_i32x4_shuffle(s, s, 1, 0, 3, 2)); return wasm_i32x4_extract_lane(s, 0);
#else
  i32 s = 0; for (int i = 0; i < n; i++) s += a[i] * b[i]; return s;
#endif
}
static i32 OU[24 * 64]; static i16 X[256] __attribute__((aligned(16))), Y[256] __attribute__((aligned(16)));
static i32 rate(const i16 *a, const u8 *st, i32 *q) {          // (the net rates a turn by its angle, or as OI says); -> the output of the state
  i32 all = 0; const int ko = K * no; for (int g = 0; g < nv; g++) { const i16 *u = a + g * D; for (int k = 0; k < D; k++) { i16 x = (i16)(u[k] + BI[k]); X[k] = x > 0 ? x : 0; } for (int j = 0; j < H; j++) { i32 s = (C[j] + dot(W + j * D, X, D)) >> sh; Y[j] = s < 0 ? 0 : s > 8191 ? 8191 : s; } for (int o = 0; o < ko; o++) OU[g * ko + o] = E0[o] + dot(O + o * H, Y, H); if (VO) all += dot(VO, Y, H) >> 4; }
  for (int p = 0; p < np; p++) { const i32 *x = OU + VP[2 * p] * no, *y = OU + VP[2 * p + 1] * no; const u8 *d = OI + (p * ns + st[p]) * ns; for (int t = 0; t < ns; t++) q[p * ns + t] = (x[d[t]] >> 1) + (y[d[t]] >> 1); }
  return all;
}
// for tests: ratings of one state
EX void rates(const u16 *v, const u8 *g, i32 *q) { static i16 a[24 * 128] __attribute__((aligned(16))); static i8 zero[24 * 128] __attribute__((aligned(16))); memset(a, 0, sizeof a); for (int i = 0; i < N; i++) row(a, R + ROW[v[i]] * nq, zero); for (int p = 0; p < np; p++) row(a, R + (p * ns + g[p]) * nq, zero); q[np * ns] = rate(a, g, q); }          // (the rows of the stops come first; the last number: the output of the state)

// ---- chances: exp and log with the same bits everywhere
static double ex(double x) { if (x < -40) return 0; const int k = (int)(x * 1.4426950408889634 - 0.5); const double r = x - k * 0.6931471805599453; double t = 1, s = 1; for (int i = 1; i < 14; i++) { t *= r / i; s += t; } union { double d; unsigned long long u; } p; p.u = (unsigned long long)(1023 + k) << 52; return s * p.d; }          // x <= 0
static double lg(double x) { union { double d; unsigned long long u; } p; p.d = x; int k = (int)(p.u >> 52) - 1023; p.u = (p.u & 0xfffffffffffffull) | 1023ull << 52; double m = p.d; if (m > 1.4142135623730951) { m *= 0.5; k++; } const double y = (m - 1) / (m + 1), z = y * y; double t = y, s = 0; for (int i = 1; i < 26; i += 2) { s += t / i; t *= z; } return 2 * s + k * 0.6931471805599453; }          // x > 0

// ---- the beam
#define NB 8192
typedef struct { u16 *v; u8 *g; i16 *a; i32 *h1, *h2, *up; u32 *mv; double *pr; } Lay;          // pr: logarithm of the chance of the way
static float *CF, *CO; static double *LF;
static Lay L0, L1; static u32 *CS, *CR, HI[NB + 1]; static u16 *CB; static int cn, F, rnd, width, rounds, best, longer, low, gotn, ban; static i32 **UP; static u32 **MV; static i32 *GOT; static int *FN;
static int MC[MAXP]; static u16 MI[MAXP][MAXN]; static u32 MX[MAXP][MAXN]; static i32 Q[MAXP * 8 + 1]; static u32 asked;
#define MOSTGOT 20000
static void scan(const u16 *v) {
  u32 cut[4] = { 0, 0, 0, 0 }; for (int p = 0; p < np; p++) MC[p] = 0;
  for (int i = 0; i < N; i++) { const int x = v[i]; u32 at = NX[x]; for (int k = 0; k < nw; k++) { cut[k] |= CUT[x * nw + k]; u32 b = INS[x * nw + k]; while (b) { const int p = k * 32 + __builtin_ctz(b); const int c = MC[p]++; MI[p][c] = i; MX[p][c] = at; at += nd; b &= b - 1; } } }
  for (int p = 0; p < np; p++) if (cut[p >> 5] >> (p & 31) & 1) MC[p] = -1;
}
static void lay(Lay *l, int w) { l->v = alloc(w * N * 2); l->g = alloc(w * np); l->a = alloc(w * nq * 2); l->h1 = alloc(w * 4); l->h2 = alloc(w * 4); l->up = alloc(w * 4); l->mv = alloc(w * 4); l->pr = alloc(w * 8); }
// the search begins: state v, g with the sums a, b.  0: no memory
EX int start(const u16 *v, const u8 *g, int a, int b, int width_, int rounds_, int longer_, int low_, int ban_) {
  width = width_; rounds = rounds_; longer = longer_; low = low_; ban = ban_; lay(&L0, width); lay(&L1, width); CS = alloc(width * np * (ns - 1) * 4); CB = alloc(width * np * (ns - 1) * 2); CR = alloc(width * np * (ns - 1) * 4); if (VO) { CF = alloc(width * np * (ns - 1) * 4); CO = alloc(width * np * (ns - 1) * 4); LF = alloc(width * 8); } UP = alloc((rounds + 1) * 4); MV = alloc((rounds + 1) * 4); FN = alloc((rounds + 1) * 4); GOT = alloc(MOSTGOT * 16);
  SM = 1024; while (SM < (u32)width * rounds * 2) SM <<= 1; SA = alloc(SM * 4); SB = alloc(SM * 4); SV = alloc(SM * 4); if (!SV) return 0; asked = 0; L0.pr[0] = 0; memset(SA, 0, SM * 4); memset(SB, 0, SM * 4); SM--; SN = 0;
  memcpy(L0.v, v, N * 2); memcpy(L0.g, g, np); memset(L0.a, 0, nq * 2); static i8 zero[24 * 128] __attribute__((aligned(16))); for (int i = 0; i < N; i++) row(L0.a, R + ROW[v[i]] * nq, zero); for (int p = 0; p < np; p++) row(L0.a, R + (p * ns + g[p]) * nq, zero); L0.h1[0] = a; L0.h2[0] = b; L0.mv[0] = 255 << 16; add(a, b); F = 1; rnd = 1; best = 1000000; gotn = 0; return 1;
}
// the pieces that a turn moves: their numbers and new poses, the sums after it
static u16 mi[MAXN], mq[MAXN]; static i32 ha, hb;
static int make(int e, int p, int s, int t) {
  const u16 *v = L0.v + e * N; const int d = DI[(p * ns + s) * ns + t], pw = p >> 5; const u32 pb = 1u << (p & 31); i32 a = L0.h1[e] + S1[p * ns + t] - S1[p * ns + s], b = L0.h2[e] + S2[p * ns + t] - S2[p * ns + s]; int c = 0;
  for (int k = 0; k < N; k++) { const int x = v[k]; const u32 *w = INS + x * nw; if (!(w[pw] & pb)) continue; int r = __builtin_popcount(w[pw] & (pb - 1)); for (int j = 0; j < pw; j++) r += __builtin_popcount(w[j]); const int y = to(x, NX[x] + r * nd, p, d); a += Z1[y] - Z1[x]; b += Z2[y] - Z2[x]; mi[c] = k; mq[c++] = y; } ha = a; hb = b; return c;
}
#define SURE 0.04          // (a turn with at least this chance is asked for the contact rule before the states are compared)
#define FINE 256          // steps of the order for one unit of the logarithm
static void weigh(int e, const u8 *g, int last, i32 all) {
  static int L[MAXP * 8]; static double x[MAXP * 8]; int n = 0; i32 mx = -2147483647; for (int p = 0; p < np; p++) if (MC[p] > 0 && p != last) for (int t = 0; t < ns; t++) if (t != g[p]) { L[n++] = p << 4 | t; if (Q[p * ns + t] > mx) mx = Q[p * ns + t]; }
  double z = 0; for (int i = 0; i < n; i++) { x[i] = ex((Q[(L[i] >> 4) * ns + (L[i] & 15)] - mx) * sq); z += x[i]; } if (!n) return; double left = z;
  if (ban) for (int i = 0; i < n; i++) if (x[i] >= SURE * z) { const int p = L[i] >> 4, t = L[i] & 15, c = MC[p]; asked++; if (loose(L0.v + e * N, MI[p], c, p, DI[(p * ns + g[p]) * ns + t])) { left -= x[i]; L[i] = -1; } else L[i] |= 1 << 11; }
  if (left < 1e-3 * z) left = 1e-3 * z; const double b = L0.pr[e] - lg(left), far = (all * sq * 16 / nv + V0 * sq) * sv; for (int i = 0; i < n; i++) if (L[i] >= 0 && x[i] > 0) { CS[cn] = (u32)e << 12 | L[i]; CF[cn++] = (float)(far - b - lg(x[i])); }
}
// one round.  1: the search goes on
EX int step(void) {
  if (!(rnd <= rounds && F && rnd - 1 + low <= best + longer)) return 0; cn = 0; memset(HI, 0, sizeof HI);
  for (int e = 0; e < F; e++) {
    const int last = L0.mv[e] >> 16; scan(L0.v + e * N); const u8 *g = L0.g + e * np; const i32 all = rate(L0.a + e * nq, g, Q); if (VO) { weigh(e, g, last, all); LF[e] = (all * sq * 16 / nv + V0 * sq) * sv; continue; }
    for (int p = 0; p < np; p++) if (MC[p] > 0 && p != last) for (int t = 0; t < ns; t++) if (t != g[p]) { int b = (Q[p * ns + t] - q0) >> qs; b = b < 0 ? 0 : b >= NB ? NB - 1 : b; CS[cn] = (u32)e << 12 | p << 4 | t; CB[cn++] = b; HI[b + 1]++; }
  }
  if (VO) { float lo = 1e30f; for (int i = 0; i < cn; i++) if (CF[i] < lo) lo = CF[i]; for (int i = 0; i < cn; i++) { const float x = (CF[i] - lo) * FINE; const int b = x < NB - 1 ? (int)x : NB - 1; CB[i] = b; HI[b + 1]++; } }
  for (int b = 0; b < NB; b++) HI[b + 1] += HI[b]; for (int i = 0; i < cn; i++) { const int j = HI[CB[i]]++; CR[j] = CS[i]; if (VO) CO[j] = CF[i]; }          // in the order of the ratings
  UP[rnd] = alloc(width * 4); MV[rnd] = alloc(width * 4); if (!MV[rnd]) return 0; int F2 = 0, se = -1;
  for (int i = 0; i < cn && F2 < width; i++) {
    const int e = CR[i] >> 12, p = CR[i] >> 4 & 127, t = CR[i] & 15; const u16 *v = L0.v + e * N; const u8 *g = L0.g + e * np; const int s = g[p], d = DI[(p * ns + s) * ns + t], c = make(e, p, s, t); const i32 a = ha, b = hb; const double pr = VO ? LF[e] - CO[i] : 0;
    const u32 m = p << 16 | s << 8 | t; const int z = look(a, b); if (!z && seen(a, b)) { if (VO && hit >> 20 == rnd) { double *q = L1.pr + (hit & 1048575); const double x = *q > pr ? *q : pr, y = *q > pr ? pr : *q; *q = x + lg(1 + ex(y - x)); } continue; } if (z && (rnd + z - 1 > best + longer || gotn >= MOSTGOT)) continue; if (ban && !(CR[i] >> 11 & 1) && (asked++, loose(v, mi, c, p, d))) continue;          // (two ways to one shape: their chances add up)
    if (z) { const int n = rnd + z - 1; { if (n < best) best = n; i32 *q = GOT + 4 * gotn++; q[0] = rnd; q[1] = e; q[2] = m; q[3] = z - 1; } continue; }
    put = rnd << 20 | F2; if (!add(a, b)) continue; const int f = F2++; L1.pr[f] = pr; u16 *v2 = L1.v + f * N; memcpy(v2, v, N * 2); memcpy(L1.g + f * np, g, np); L1.g[f * np + p] = t; i16 *u = L1.a + f * nq; memcpy(u, L0.a + e * nq, nq * 2);
    for (int k = 0; k < c; k++) { const int y = ROW[mq[k]], x = ROW[v2[mi[k]]]; if (x != y) row(u, R + y * nq, R + x * nq); v2[mi[k]] = mq[k]; } row(u, R + (p * ns + t) * nq, R + (p * ns + s) * nq); L1.h1[f] = a; L1.h2[f] = b; L1.mv[f] = m; UP[rnd][f] = e; MV[rnd][f] = m;
  }
  FN[rnd] = F2; Lay l = L0; L0 = L1; L1 = l; F = F2; rnd++; return 1;
}
EX int found(void) { return gotn; }
EX int shortest(void) { return best; }
EX int states(void) { return F; }
EX int tests(void) { return asked; }
// the way number i: its turns (plane << 16 | stop from << 8 | stop to) to o, the last word: turns from there on; -> number of turns
EX int way(int i, u32 *o) { const i32 *q = GOT + 4 * i; const int r = q[0]; o[r - 1] = q[2]; for (int k = r - 1, e = q[1]; k > 0; k--) { o[k - 1] = MV[k][e]; e = UP[k][e]; } o[r] = q[3]; return r; }
EX int poses(void) { return nxn; }
EX void *rows(void) { return R; }
EX void setrow(int id, int r) { ROW[id] = r; }
EX u16 *buf16(int n) { return alloc(n * 2); }
