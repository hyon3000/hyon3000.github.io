// Kernel of the beam search with a learned value function (beam-core.js).  Built by kern.py into ../beam-kern.js: WebAssembly with SIMD, without it, and (wasm2js) plain JavaScript; the same whole numbers everywhere.  No libc.
//
// The net: input = "place l holds content v" (number OFF[l] + v), one hidden layer of ns copies (one per symmetry s) of K features: unit (s, k) = max(0, B[k] + sum over the places of T[s^-1 x][k]);
// rating of the turn m = D[m] + sum of C[s^-1 m][k] * unit(s, k).  All copies that see the turns of a layer in the same way (the puzzle rotated about the axis of the layer) are added up before the multiplication.
// The sums of a state are made from those of its parent: a turn changes only a few places.  Full states are kept for two levels, sums for one; of all levels only (parent, turn).
// Two variants (switched on after b_init):  b_two: turns at both ends (all pieces different): besides the turns of the state x also those of its inverse, that is turns that are made at the very end; the net looks at both,
// rating of the turn m of x = D[m] + C * units(x) + C2 * units(1/x), of the turn m of 1/x the same with x and 1/x exchanged.   b_pairs: the input is "the places i and j hold the same colour", a state = the places of the
// facelets sorted by colour; colours have no names, the goal is every state with the same pairs as the goal.
typedef unsigned char u8; typedef short i16; typedef unsigned short u16; typedef int i32; typedef unsigned int u32;
#define EX __attribute__((visibility("default")))
#define INL static inline __attribute__((always_inline))
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif
#define MAXK 64
#define MAXS 128
#define MAXM 128
#define MAXF 64
#define NB 4096          // buckets of the ratings
#define NO 65535
#define MAXI 512          // inputs that are 1 in a state

extern u8 __heap_base; static u32 hp;
static int need(u32 end) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (end <= have) return 1; u32 pg = (end - have + 65535) >> 16; return __builtin_wasm_memory_grow(0, pg) != (unsigned long)-1; }
EX void *alloc(u32 n) { u32 p = (hp + 15) & ~15u; if (p + n < p || !need(p + n)) return 0; hp = p + n; return (void *)p; }
EX void reset(void) { hp = ((u32)&__heap_base + 15) & ~15u; }
EX u32 mark(void) { return hp; }
EX void release(u32 p) { hp = p; }
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 16) { ((u32 *)p)[0] = w; ((u32 *)p)[1] = w; ((u32 *)p)[2] = w; ((u32 *)p)[3] = w; p += 16; n -= 16; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }

// ---- the puzzle and the net (written by beam-core.js)
static int nloc, nm, nl, K, ns, H, sh, nf, nv, nj, BK;          // copies in groups of nv (a subgroup of order nv and its cosets): nj groups, BK = nv * K numbers each
static const signed char *T;          // [input][nv][K]: what an input adds to the copies of a group
static i16 C[2 * MAXM * MAXK] __attribute__((aligned(16))), B[MAXK] __attribute__((aligned(16))); static i32 D[MAXM];
static const u16 *IX;          // [x][j]: the input as group j sees it
static const u32 *Z;           // [x][2]
static const u16 *OFF; static const u8 *LAY, *AFT;          // first input of a place; layer of a turn; AFT[a * nl + b] = 1: layer b may follow layer a (a = nl: start)
static const u16 *MB, *MD, *MS, *MT; static const u8 *TW;          // turn m moves the places MD[e] (from MS[e], new content = TW[MT[e] + old content]), e = MB[m] .. MB[m + 1] - 1
typedef struct { int no, n, nm; const u16 *t; u8 m[8]; } Out; static Out F[MAXF];          // layer: no groups of n copies; t = for every group the n copies (bytes in the unit array), then the rows of C for every turn (bytes)
static int two, prs, nq, HH, nc, ncol, few;          // nq ratings and HH sums per state
static const u16 *IX2; static const u8 *FT, *TO, *IV;          // two: IX of the same input of the inverse; FT[a * nc + TO[l] + v] = content v of place l after the turn a at the very end; inverse turns
static const u16 *PN, *CB; static const u8 *PM;          // pairs: PN[i * nloc + j] = input of the places i, j (NO: none); facelets CB[c] .. CB[c + 1] - 1 have the colour c; PM[m * nloc + i] = where turn m takes place i
EX i16 *b_C(void) { return C; }
EX i16 *b_B(void) { return B; }
EX i32 *b_D(void) { return D; }
EX void b_init(int nloc_, int nm_, int nl_, int K_, int ns_, int nv_, int sh_, const signed char *tt, const u16 *ix, const u32 *z, const u16 *off, const u8 *lay, const u8 *aft, const u16 *mv, const u8 *tw) {          // mv: MB (nm + 1), then MD, MS, MT
  nloc = nloc_; nm = nm_; nl = nl_; K = K_; ns = ns_; sh = sh_; H = K * ns; nv = nv_; nj = ns / nv; BK = nv * K; T = tt; IX = ix; Z = z; OFF = off; LAY = lay; AFT = aft; MB = mv; int ne = mv[nm]; MD = mv + nm + 1; MS = MD + ne; MT = MS + ne; TW = tw; nf = 0; two = prs = few = 0; nq = nm; HH = H;
}
EX void b_few(int n) { few = n; }          // all numbers of T are so small that the changes of n places fit into a byte (2: at most 31, 4: at most 15)
EX void b_two(const u16 *ix2, const u8 *ft, const u8 *to, const u8 *inv, int nc_) { two = 1; IX2 = ix2; FT = ft; TO = to; IV = inv; nc = nc_; nq = 2 * nm; HH = 2 * H; }          // C: rows of C + C2, then rows of C - C2
EX void b_pairs(const u16 *pn, const u8 *pm, const u16 *cb, int n) { prs = 1; PN = pn; PM = pm; CB = cb; ncol = n; }
EX void b_layer(int no, int n, int k, const u16 *t, const u8 *m) { Out *f = &F[nf++]; f->no = no; f->n = n; f->nm = k; f->t = t; for (int i = 0; i < k; i++) f->m[i] = m[i]; }

// ---- one state: the sums from those of the parent (nr changed places: rows of IX of the new and of the old contents), then the ratings of all turns
static i16 U[2 * MAXS * MAXK] __attribute__((aligned(16)));
#ifdef __wasm_simd128__
#define L(p) wasm_v128_load(p)
#define A16(a, b) wasm_i16x8_add(a, b)
INL void sums(const int n8, const i16 *pa, i16 *na, i16 *u, int nr, const u16 *const *a, const u16 *const *o) {          // (a group: K / 8 times n8 = nv vectors)
  const v128_t z = wasm_i16x8_const_splat(0); const signed char *p[MAXI], *n[MAXI]; const int k8 = K >> 3;
  for (int j = 0; j < nj; j++) {
    for (int r = 0; r < nr; r++) { p[r] = T + (u32)a[r][j] * BK; n[r] = T + (u32)o[r][j] * BK; }
    for (int g = 0, q = 0; g < k8; g++, q += 8 * n8, pa += 8 * n8, na += 8 * n8, u += 8 * n8) {
      v128_t x[8]; for (int v = 0; v < n8; v++) x[v] = L(pa + 8 * v);
      for (int r = 0; r < nr; r++) { const signed char *y = p[r] + q, *w = n[r] + q; for (int v = 0; v < n8; v++) x[v] = wasm_i16x8_sub(A16(x[v], wasm_i16x8_load8x8(y + 8 * v)), wasm_i16x8_load8x8(w + 8 * v)); }
      for (int v = 0; v < n8; v++) { wasm_v128_store(na + 8 * v, x[v]); wasm_v128_store(u + 8 * v, wasm_i16x8_max(x[v], z)); }
    }
  }
}
INL void rateK(const int k8, const int k, const Out *f, const i16 *u, const i16 *c0, v128_t *w0) {          // k8 vectors of features, k turns
  const u16 *t = f->t; const int n = f->n, no = f->no; v128_t w[4]; for (int j = 0; j < k; j++) w[j] = w0[j];
  for (int g = 0; g < no; g++, t += n + k) {
    v128_t x[8]; { const i16 *p = (const i16 *)((const u8 *)u + t[0]); for (int v = 0; v < k8; v++) x[v] = L(p + 8 * v); } for (int i = 1; i < n; i++) { const i16 *p = (const i16 *)((const u8 *)u + t[i]); for (int v = 0; v < k8; v++) x[v] = wasm_i16x8_add_sat(x[v], L(p + 8 * v)); }
    for (int j = 0; j < k; j++) { const i16 *c = (const i16 *)((const u8 *)c0 + t[n + j]); for (int v = 0; v < k8; v++) w[j] = wasm_i32x4_add(w[j], wasm_i32x4_dot_i16x8(x[v], L(c + 8 * v))); }
  }
  for (int j = 0; j < k; j++) w0[j] = w[j];
}
INL void rate4(const int k8, const Out *f, const i16 *u, const i16 *c, v128_t *w) { switch (f->nm) { case 4: rateK(k8, 4, f, u, c, w); break; case 3: rateK(k8, 3, f, u, c, w); break; case 2: rateK(k8, 2, f, u, c, w); break; default: rateK(k8, 1, f, u, c, w); } }
INL void sumsB(const int n8, const int by, const i16 *pa, i16 *na, i16 *u, int nr, const u16 *const *a, const u16 *const *o) {          // the same for small weights: by = 2 (at most 31) or 4 (at most 15) changed places are added as bytes before they are widened
  const v128_t z = wasm_i16x8_const_splat(0); const signed char *p[MAXI], *n[MAXI]; const int k8 = K >> 3;
  for (int j = 0; j < nj; j++) {
    for (int r = 0; r < nr; r++) { p[r] = T + (u32)a[r][j] * BK; n[r] = T + (u32)o[r][j] * BK; }
    for (int g = 0, q = 0; g < k8; g++, q += 8 * n8, pa += 8 * n8, na += 8 * n8, u += 8 * n8) {
      v128_t x[8]; for (int v = 0; v < n8; v++) x[v] = L(pa + 8 * v); int r = 0;
#define TWO(d) L(p[r + d] + q + 8 * v), L(n[r + d] + q + 8 * v)
      for (; r + by <= nr; r += by) for (int v = 0; v < n8; v += 2) { v128_t y = wasm_i8x16_sub(TWO(0)); for (int d = 1; d < by; d++) y = wasm_i8x16_add(y, wasm_i8x16_sub(TWO(d))); x[v] = A16(x[v], wasm_i16x8_extend_low_i8x16(y)); x[v + 1] = A16(x[v + 1], wasm_i16x8_extend_high_i8x16(y)); }
      if (by > 2 && r + 2 <= nr) { for (int v = 0; v < n8; v += 2) { const v128_t y = wasm_i8x16_add(wasm_i8x16_sub(TWO(0)), wasm_i8x16_sub(TWO(1))); x[v] = A16(x[v], wasm_i16x8_extend_low_i8x16(y)); x[v + 1] = A16(x[v + 1], wasm_i16x8_extend_high_i8x16(y)); } r += 2; }
      if (r < nr) for (int v = 0; v < n8; v += 2) { const v128_t y = wasm_i8x16_sub(TWO(0)); x[v] = A16(x[v], wasm_i16x8_extend_low_i8x16(y)); x[v + 1] = A16(x[v + 1], wasm_i16x8_extend_high_i8x16(y)); }
      for (int v = 0; v < n8; v++) { wasm_v128_store(na + 8 * v, x[v]); wasm_v128_store(u + 8 * v, wasm_i16x8_max(x[v], z)); }
    }
  }
}
static void sumsOf(const i16 *pa, i16 *na, i16 *u, int nr, const u16 *const *a, const u16 *const *o) {
  if (few && nv == 8) { if (few == 2) sumsB(8, 2, pa, na, u, nr, a, o); else sumsB(8, 4, pa, na, u, nr, a, o); return; }
  switch (nv) { case 8: sums(8, pa, na, u, nr, a, o); break; case 4: sums(4, pa, na, u, nr, a, o); break; case 2: sums(2, pa, na, u, nr, a, o); break; default: sums(1, pa, na, u, nr, a, o); }
}
static void outOf(const Out *f, const i16 *u0, const i16 *c0, i32 *r) {
  v128_t w[4] = { wasm_i32x4_const_splat(0), wasm_i32x4_const_splat(0), wasm_i32x4_const_splat(0), wasm_i32x4_const_splat(0) };
  for (int o = 0; o < K; o += 32) { const i16 *u = u0 + o, *c = c0 + o; switch ((K - o) >> 3) { case 1: rate4(1, f, u, c, w); break; case 2: rate4(2, f, u, c, w); break; case 3: rate4(3, f, u, c, w); break; default: rate4(4, f, u, c, w); } }
  for (int j = 0; j < f->nm; j++) { v128_t y = wasm_i32x4_add(w[j], wasm_i32x4_shuffle(w[j], w[j], 2, 3, 0, 1)); y = wasm_i32x4_add(y, wasm_i32x4_shuffle(y, y, 1, 0, 3, 2)); r[j] = wasm_i32x4_extract_lane(y, 0); }
}
static void mix(void) { for (int i = 0; i < H; i += 8) { const v128_t a = L(U + i), b = L(U + H + i); wasm_v128_store(U + i, wasm_i16x8_add_sat(a, b)); wasm_v128_store(U + H + i, wasm_i16x8_sub_sat(a, b)); } }
#else
static void sumsOf(const i16 *pa, i16 *na, i16 *u0, int nr, const u16 *const *a, const u16 *const *o) {
  for (int j = 0, q = 0; j < nj; j++, q += BK) {
    i16 *x = na + q, *u = u0 + q; for (int k = 0; k < BK; k++) x[k] = pa[q + k];
    for (int r = 0; r < nr; r++) { const signed char *p = T + (u32)a[r][j] * BK, *n = T + (u32)o[r][j] * BK; for (int k = 0; k < BK; k += 4) { x[k] += p[k] - n[k]; x[k + 1] += p[k + 1] - n[k + 1]; x[k + 2] += p[k + 2] - n[k + 2]; x[k + 3] += p[k + 3] - n[k + 3]; } }
    for (int k = 0; k < BK; k++) { int y = x[k]; u[k] = y > 0 ? y : 0; }
  }
}
static void outOf(const Out *f, const i16 *u0, const i16 *c0, i32 *w) {
  const u16 *t = f->t; const int n = f->n, k = f->nm; i32 x[MAXK]; for (int j = 0; j < k; j++) w[j] = 0;
  for (int g = 0; g < f->no; g++, t += n + k) {
    for (int v = 0; v < K; v++) x[v] = 0; for (int i = 0; i < n; i++) { const i16 *p = u0 + (t[i] >> 1); for (int v = 0; v < K; v++) { const int y = x[v] + p[v]; x[v] = y > 32767 ? 32767 : y < -32768 ? -32768 : y; } }
    for (int j = 0; j < k; j++) { const i16 *c = c0 + (t[n + j] >> 1); i32 y = 0; for (int v = 0; v < K; v += 4) y += x[v] * c[v] + x[v + 1] * c[v + 1] + x[v + 2] * c[v + 2] + x[v + 3] * c[v + 3]; w[j] += y; }
  }
}
static void mix(void) { for (int i = 0; i < H; i++) { const int a = U[i], b = U[H + i], s = a + b; U[i] = s > 32767 ? 32767 : s; U[H + i] = a - b; } }          // (both >= 0)
#endif
INL u16 cut(int r) { return r < 0 ? 0 : r > NO - 1 ? NO - 1 : r; }
static void rate(int last, int last2, u16 *q) {          // the units in U -> ratings of all turns (two: s = u + u2 and d = u - u2, u C + u2 C2 = (s (C + C2) + d (C - C2)) / 2, u2 C + u C2 = (s (C + C2) - d (C - C2)) / 2)
  const u8 *af = AFT + last * nl, *ag = AFT + last2 * nl; i32 r[4], z[4];
  if (!two) { for (int i = 0; i < nf; i++) { const Out *f = &F[i]; if (af[LAY[f->m[0]]]) { outOf(f, U, C, r); for (int j = 0; j < f->nm; j++) q[f->m[j]] = cut((r[j] + D[f->m[j]]) >> sh); } else for (int j = 0; j < f->nm; j++) q[f->m[j]] = NO; } return; }
  mix(); for (int i = 0; i < nf; i++) { const Out *f = &F[i]; const int l = LAY[f->m[0]], a = af[l], b = ag[l]; if (a || b) { outOf(f, U, C, r); outOf(f, U + H, C + nm * K, z); } for (int j = 0; j < f->nm; j++) { const int m = f->m[j]; q[m] = a ? cut((r[j] + z[j] + D[m]) >> sh) : NO; q[nm + IV[m]] = b ? cut((r[j] - z[j] + D[m]) >> sh) : NO; } }
}

// ---- states: inputs, hash numbers, turns
static int inputs(const u8 *v, u16 *x) {
  int n = 0; if (!prs) { for (int l = 0; l < nloc; l++) x[n++] = OFF[l] + v[l]; return n; }
  for (int c = 0; c < ncol; c++) for (int i = CB[c]; i < CB[c + 1]; i++) for (int j = i + 1; j < CB[c + 1]; j++) { const int p = PN[v[i] * nloc + v[j]]; if (p != NO) x[n++] = p; } return n;
}
static void hashP(const u8 *v, const u8 *p, u32 *h) {          // pairs: a number for every set of places with one colour (after the turn p), added up
  u32 a = 0, b = 0; for (int c = 0; c < ncol; c++) { u32 x = 0, y = 0; for (int i = CB[c]; i < CB[c + 1]; i++) { const u32 *z = Z + 2 * p[v[i]]; x += z[0]; y += z[1]; } u32 r = (x ^ (y >> 13)) * 0x9E3779B1u; r ^= r >> 15; r *= 0x85EBCA77u; a += r ^ (r >> 13); r = (y ^ (x >> 11)) * 0xC2B2AE3Du; r ^= r >> 16; r *= 0x27D4EB2Fu; b += r ^ (r >> 14); } h[0] = a; h[1] = b;
}
static void hashOf(const u8 *v, u32 *h) { if (prs) { hashP(v, PM + nm * nloc, h); return; } u32 a = 0, b = 0; for (int l = 0; l < nloc; l++) { const u32 *z = Z + 2 * (OFF[l] + v[l]); a += z[0]; b += z[1]; } h[0] = a; h[1] = b; }          // (row nm of PM: no turn)
INL void after(const u8 *v, const u32 *h, int m, u32 *g) {          // hash numbers after turn m
  u32 a = h[0], b = h[1]; if (prs) { hashP(v, PM + m * nloc, g); return; }
  if (m < nm) for (int e = MB[m]; e < MB[m + 1]; e++) { const u32 *z = Z + 2 * OFF[MD[e]], *x = z + 2 * TW[MT[e] + v[MS[e]]], *y = z + 2 * v[MD[e]]; a += x[0] - y[0]; b += x[1] - y[1]; }
  else { const u8 *f = FT + (m - nm) * nc; for (int l = 0; l < nloc; l++) { const int y = v[l], x = f[TO[l] + y]; if (x != y) { const u32 *z = Z + 2 * OFF[l]; a += z[2 * x] - z[2 * y]; b += z[2 * x + 1] - z[2 * y + 1]; } } } g[0] = a; g[1] = b;
}
static int change(const u8 *v, int m, u8 *w, u16 *xi, u16 *xo) {          // contents after turn m, inputs that come and go
  int r = 0;
  if (prs) { const u8 *p = PM + m * nloc; for (int c = 0; c < ncol; c++) { const int b = CB[c], n = CB[c + 1]; for (int i = b; i < n; i++) w[i] = p[v[i]]; for (int i = b; i < n; i++) for (int j = i + 1; j < n; j++) { const int x = PN[w[i] * nloc + w[j]], y = PN[v[i] * nloc + v[j]]; if (x != y) { xi[r] = x; xo[r++] = y; } } } return r; }
  memcpy(w, v, nloc);
  if (m < nm) for (int e = MB[m]; e < MB[m + 1]; e++) { const int l = MD[e], x = TW[MT[e] + v[MS[e]]], y = v[l]; if (x != y) { w[l] = x; xi[r] = OFF[l] + x; xo[r++] = OFF[l] + y; } }
  else { const u8 *f = FT + (m - nm) * nc; for (int l = 0; l < nloc; l++) { const int y = v[l], x = f[TO[l] + y]; if (x != y) { w[l] = x; xi[r] = OFF[l] + x; xo[r++] = OFF[l] + y; } } }
  return r;
}

// ---- the search
typedef struct { int n; u8 *v; u32 *h, *s; u8 *last, *last2; } Lev;          // states of a level: contents of the places, two hash numbers, where the sums are, layer of the last turn (last2: of the inverse)
static Lev cur, nxt; static i16 *S; static u16 *Q; static u32 *fr; static int nfr;          // sums (W places: the last child of a state takes over its place, fr = free ones) and ratings of the turns of all states
static int W, keep, maxd, t, hit, capc, nst, maxh, nh; static u32 *par, *hits, *seen, mask, *cand, *acc, *ord, goal[2], cnt[NB + 1]; static u8 *mov; static u32 looked;
static u32 room; static int fresh(u32 a, u32 b) { u32 i = a & mask; if (!b) b = 1; while (seen[i]) { if (seen[i] == b) return 0; i = (i + 1) & mask; } if (room) { room--; seen[i] = b; } return 1; }          // (all states of the whole search: none is looked at twice; the table never gets full: a very long search stops noting them)
static int lev(Lev *l) { l->n = 0; return (l->v = alloc(W * nloc)) && (l->h = alloc(W * 8)) && (l->last = alloc(2 * W)) && (l->last2 = l->last + W) && (l->s = alloc(W * 4)); }
#define START 0x80000000u          // par: this state is a start (with its number)
EX int b_start(int w, int md, const u8 *g) {          // w = states kept per level, md = most turns, g = contents of the places in the goal
  W = keep = w; maxd = md; t = nst = maxh = nh = 0; hit = -1; looked = 0; capc = 2 * W + 4096; u32 m = 1024; while (m < (u32)W * (md < 100 ? md : 100) / 4 * 5 && m < (1u << 24)) m <<= 1; mask = m - 1;
  if (!lev(&cur) || !lev(&nxt) || !(S = alloc((u32)W * HH * 2)) || !(Q = alloc((u32)W * nq * 2)) || !(fr = alloc(W * 4)) || !(par = alloc((u32)W * 4 * (md + 1))) || !(mov = alloc((u32)W * (md + 1))) || !(seen = alloc((mask + 1) * 4)) || !(cand = alloc(capc * 4)) || !(acc = alloc(W * 4)) || !(ord = alloc(W * 4))) return 0;
  memset(seen, 0, (mask + 1) * 4); room = (mask + 1) / 8 * 7; hashOf(g, goal); nfr = 0; for (int i = W - 1; i >= 0; i--) fr[nfr++] = i; return 1;
}
EX void b_keep(int k) { keep = k < 1 ? 1 : k > W ? W : k; }          // states kept from the next level on (at most w)
EX int b_collect(int n) { maxh = n; return (hits = alloc(n * 12)) != 0; }          // do not stop at the goal: note up to n ways to it (b_hit), the search goes on
EX int b_add(const u8 *v) {          // one more start state, also at a later level (then its way is shorter); 1 = it is the goal
  const u32 no = nst++; if (cur.n >= W) return 0; int i = cur.n; u32 h[2]; hashOf(v, h); if (h[0] == goal[0] && h[1] == goal[1]) { hit = no; return 1; } if (!fresh(h[0], h[1])) return 0; cur.n++; par[(u32)W * t + i] = START | no;
  u16 xs[MAXI]; const int nx = inputs(v, xs); cur.s[i] = fr[--nfr];
  for (int g = 0; g <= two; g++) { i16 *a = S + cur.s[i] * HH + g * H, *u = U + g * H; const u16 *ix = g ? IX2 : IX; for (int j = 0; j < nj; j++) for (int k = 0; k < BK; k++) { int x = B[k % K]; for (int e = 0; e < nx; e++) x += T[(u32)ix[xs[e] * nj + j] * BK + k]; a[j * BK + k] = x; u[j * BK + k] = x > 0 ? x : 0; } }
  for (int l = 0; l < nloc; l++) cur.v[i * nloc + l] = v[l]; cur.h[2 * i] = h[0]; cur.h[2 * i + 1] = h[1]; cur.last[i] = cur.last2[i] = nl; rate(nl, nl, Q + i * nq); return 0;
}
static int take(u32 c, int n) {          // candidate c = parent * nq + turn: 1 = kept as number n
  const int p = c / nq, m = c - p * nq; u32 g[2]; after(cur.v + p * nloc, cur.h + 2 * p, m, g);
  if (g[0] == goal[0] && g[1] == goal[1]) { if (!maxh) hit = n; else { if (nh < maxh) { u32 *x = hits + 3 * nh++; x[0] = t; x[1] = p; x[2] = m; } return 0; } }
  else if (!fresh(g[0], g[1])) return 0; acc[n] = c; return 1;
}
EX int b_step(void) {          // one level: 0 = go on, 1 = solved, -1 = no state left, -2 = longest length reached
  if (t >= maxd) return -2; const u32 N = (u32)cur.n * nq; const u16 *q = Q; int n = 0; looked += cur.n;
  for (int i = 0; i <= NB; i++) cnt[i] = 0; for (u32 i = 0; i < N; i++) cnt[q[i] >> 4]++; { int f = 0; for (u32 i = 0; i < N; i++) f += q[i] == NO; cnt[NB - 1] -= f; }
  for (int lo = 0; lo < NB && n < keep && hit < 0;) {          // the best buckets that hold enough candidates, in ascending order; again when too many of them were known states
    u32 want = (keep - n) + (keep - n) / 4 + 32, s = 0; int hi = lo; while (hi < NB && s < want) { u32 c = cnt[hi]; if (s + c > (u32)capc) { if (hi == lo) { s = capc; hi++; } break; } cnt[hi] = s; s += c; hi++; } if (hi == lo) break;
    if (s) {
      const u32 a = lo << 4, b = (hi << 4) - a, one = hi == lo + 1; u32 k = 0; if (one) cnt[lo] = 0;
      for (u32 i = 0; i < N; i++) { u32 x = q[i] - a; if (x < b && q[i] != NO) { if (one) { if (k < (u32)capc) cand[k++] = i; } else cand[cnt[q[i] >> 4]++] = i; } }
      if (one) s = k; for (u32 i = 0; i < s && n < keep && hit < 0; i++) n += take(cand[i], n);
    }
    lo = hi;
  }
  t++; if (!n) { for (int i = 0; i < cur.n; i++) fr[nfr++] = cur.s[i]; cur.n = 0; return -1; } u32 *pr = par + (u32)W * t; u8 *mr = mov + (u32)W * t;
  if (hit >= 0) { pr[hit] = acc[hit] / nq; mr[hit] = acc[hit] % nq; return 1; }
  // the kept states in the order of their parents (memory), with sums and ratings
  { for (int i = 0; i < cur.n; i++) cand[i] = 0; for (int i = 0; i < n; i++) cand[acc[i] / nq]++; u32 s = 0; for (int i = 0; i < cur.n; i++) { u32 c = cand[i]; cand[i] = s; s += c; if (!c) fr[nfr++] = cur.s[i]; } for (int i = 0; i < n; i++) ord[cand[acc[i] / nq]++] = acc[i]; }
  u16 xi[MAXI], xo[MAXI]; const u16 *ra[MAXI], *ro[MAXI];
  for (int i = 0; i < n; i++) {
    const int p = ord[i] / nq, m = ord[i] - p * nq, l = LAY[m < nm ? m : m - nm]; const u8 *v = cur.v + p * nloc; pr[i] = p; mr[i] = m; after(v, cur.h + 2 * p, m, nxt.h + 2 * i); const int r = change(v, m, nxt.v + i * nloc, xi, xo);
    nxt.last[i] = m < nm ? l : cur.last[p]; nxt.last2[i] = m < nm ? cur.last2[p] : l; nxt.s[i] = i + 1 < n && (int)(ord[i + 1] / nq) == p ? fr[--nfr] : cur.s[p];
    for (int g = 0; g <= two; g++) { const u16 *ix = g ? IX2 : IX; for (int e = 0; e < r; e++) { ra[e] = ix + (u32)xi[e] * nj; ro[e] = ix + (u32)xo[e] * nj; } sumsOf(S + cur.s[p] * HH + g * H, S + nxt.s[i] * HH + g * H, U + g * H, r, ra, ro); }
    rate(nxt.last[i], nxt.last2[i], Q + (u32)i * nq);
  }
  nxt.n = n; Lev x = cur; cur = nxt; nxt = x; return 0;
}
EX int b_n(void) { return cur.n; }
EX u32 b_looked(void) { return looked; }
EX const u16 *b_q(void) { return Q; }
EX const u8 *b_v(void) { return cur.v; }
static u32 from;
EX int b_path(int k, int i, u8 *out) {          // turns that lead to state i of level k (i = -1: the goal in the last level) -> their number; b_from = number of the start (in the order of b_add)
  if (i < 0) { i = hit; k = t; } const int e = k; int j = i; while (!(par[(u32)W * k + j] >> 31)) { j = par[(u32)W * k + j]; k--; } from = par[(u32)W * k + j] & ~START; const int n = e - k; for (int x = e; x > k; x--) { out[x - k - 1] = mov[(u32)W * x + i]; i = par[(u32)W * x + i]; } return n;
}
EX u32 b_from(void) { return from; }
EX int b_hits(void) { return nh; }
EX const u32 *b_hit(int i) { return hits + 3 * i; }          // level and number of the state before the last turn, last turn
