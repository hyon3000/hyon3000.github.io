// Kernel of the beam search with a net over views (vbeam-core.js), for puzzles without fixed centres.  Search part as in beam.c.  No libc.
//
// The net: one view of the state for every piece of the base kind: the puzzle turned (and its contents renamed) so that this piece lies at home.  Input of a view = "place l holds content v" for all other places.
// Every input has a row of signed bytes: first nm numbers that are added up directly (rating of the turns of the view), then G * K numbers of the hidden units (K features in the G symmetric copies that keep the base piece); the sums stay in 8 bits (cut off at the ends).
// Rating of the turn m = sum over the views of the row sums [turn m as the view sees it] + sum of C[..] * max(0, unit).  Nothing is kept from the parent: all other pieces of a view move when the base piece moves.
typedef unsigned char u8; typedef short i16; typedef unsigned short u16; typedef int i32; typedef unsigned int u32;
#define EX __attribute__((visibility("default")))
#define INL static inline __attribute__((always_inline))
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif
#define MAXM 64
#define MAXF 32
#define MAXU 4096          // hidden units of all views
#define NB 4096          // buckets of the ratings
#define NO 65535

extern u8 __heap_base; static u32 hp;
static int need(u32 end) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (end <= have) return 1; u32 pg = (end - have + 65535) >> 16; return __builtin_wasm_memory_grow(0, pg) != (unsigned long)-1; }
EX void *alloc(u32 n) { u32 p = (hp + 15) & ~15u; if (p + n < p || !need(p + n)) return 0; hp = p + n; return (void *)p; }
EX void reset(void) { hp = ((u32)&__heap_base + 15) & ~15u; }
EX u32 mark(void) { return hp; }
EX void release(u32 p) { hp = p; }
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 16) { ((u32 *)p)[0] = w; ((u32 *)p)[1] = w; ((u32 *)p)[2] = w; ((u32 *)p)[3] = w; p += 16; n -= 16; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }

// ---- the puzzle and the net (written by vbeam-core.js)
static int nloc, nm, nl, nv, ne, RW, GH, sh, nf, RS, K8, FL; static const signed char *T; static const i16 *C; static signed char B[512] __attribute__((aligned(16)));
static const u32 *Z; static const u16 *OFF; static const u8 *LAY, *AFT; static const u16 *MB, *MD, *MS, *MT; static const u8 *TW;
typedef struct { u16 l, co; u32 row; } In;          // one input of a view: place of the state, renaming table, first row of its place in T (bytes)
static const In *IN; static const u8 *BP, *REN; static const u16 *PM;          // base place of a view; renaming tables [content of the base place][class + content]; PM[view * blocks + block] = where the 4 turns of a block stand in the view (number; + 64: in reversed order)
typedef struct { int no, n; const u16 *t; } Out; static Out F[MAXF];          // block of 4 turns: no groups of n units blocks (bytes in U), then 4 rows of C (bytes)
EX signed char *v_B(void) { return B; }
// t: rows of RW * 16 signed bytes (nm numbers of the direct part, gh units); fl: weight of the direct part (both parts: 256 * 2^sh a turn); k8 = features / 8
EX void v_init(int nloc_, int nm_, int nl_, int nv_, int gh, int sh_, int fl, int k8, int rs, const signed char *t, const i16 *c, const u32 *z, const u16 *off, const u8 *lay, const u8 *aft, const u16 *mv, const u8 *tw, const In *in, const u8 *bp, const u8 *ren, const u16 *pm) {
  nloc = nloc_; nm = nm_; nl = nl_; nv = nv_; ne = nloc - 1; GH = gh; RW = (nm + gh + 15) >> 4; sh = sh_; FL = fl; K8 = k8; RS = rs; T = t; C = c; Z = z; OFF = off; LAY = lay; AFT = aft; MB = mv; int k = mv[nm]; MD = mv + nm + 1; MS = MD + k; MT = MS + k; TW = tw; IN = in; BP = bp; REN = ren; PM = pm; nf = 0;
}
EX void v_block(int no, int n, const u16 *t) { Out *f = &F[nf++]; f->no = no; f->n = n; f->t = t; }

static i16 U[MAXU] __attribute__((aligned(16))), LQ[MAXM] __attribute__((aligned(16)));
#ifdef __wasm_simd128__
#define L(p) wasm_v128_load(p)
#define ADD(a, b) wasm_i16x8_add(a, b)
#define HALF(x, h) ((h) & 1 ? wasm_i16x8_extend_high_i8x16(x[(h) >> 1]) : wasm_i16x8_extend_low_i8x16(x[(h) >> 1]))
// one view: the row sums in 8 bits (cut off at the ends); the first part goes (turned back) to LQ, the units (>= 0) to U
INL void view(const int w, const int m8, const int g8, const u8 *v, int b) {
  const In *in = IN + b * ne; const u8 *r = REN + (u32)v[BP[b]] * RS; v128_t x[24]; for (int j = 0; j < w; j++) x[j] = L(B + 16 * j);
  for (int e = 0; e < ne; e++) { const signed char *p = T + in[e].row + (u32)r[in[e].co + v[in[e].l]] * (w * 16); for (int j = 0; j < w; j++) x[j] = wasm_i8x16_add_sat(x[j], L(p + 16 * j)); }
  static i16 A[128] __attribute__((aligned(16))); for (int j = 0; j < m8; j++) { v128_t y = HALF(x, j); wasm_v128_store(A + 8 * j, y); wasm_v128_store(A + 64 + 8 * j, wasm_i16x8_shuffle(y, y, 3, 2, 1, 0, 7, 6, 5, 4)); }
  const u16 *pm = PM + b * (m8 * 2); for (int j = 0; j < m8; j++) wasm_v128_store(LQ + 8 * j, ADD(L(LQ + 8 * j), wasm_v128_load64_lane(A + pm[2 * j + 1], wasm_v128_load64_zero(A + pm[2 * j]), 1)));
  const v128_t z = wasm_i8x16_const_splat(0); i16 *u = U + b * 8 * g8; for (int j = m8 >> 1; j < w; j++) x[j] = wasm_i8x16_max(x[j], z); for (int j = 0; j < g8; j++) wasm_v128_store(u + 8 * j, HALF(x, m8 + j));
}
#define VS(w, m8, g8) for (int b = 0; b < nv; b++) view(w, m8, g8, v, b); break;
static void views(const u8 *v) {          // (g8 = hidden units of a view / 8; the usual sizes as constants)
  for (int j = 0; j < nm; j += 8) wasm_v128_store(LQ + j, wasm_i16x8_const_splat(0));
  switch (nm * 100 + (GH >> 3)) { case 2406: VS(5, 3, 6) case 2412: VS(8, 3, 12) case 2418: VS(11, 3, 18) case 4804: VS(5, 6, 4) case 4806: VS(6, 6, 6) case 4808: VS(7, 6, 8) case 4812: VS(9, 6, 12) case 4818: VS(12, 6, 18) default: VS(RW, nm >> 3, GH >> 3) }
}
INL void hid(const int k8, const Out *f, i32 *o) {          // units of the copies that see the block in the same way are added before the multiplication
  const u16 *t = f->t; const int n = f->n; v128_t w[4]; for (int j = 0; j < 4; j++) w[j] = wasm_i32x4_const_splat(0);
  for (int g = 0; g < f->no; g++, t += n + 4) {
    v128_t x[4]; { const i16 *p = (const i16 *)((const u8 *)U + t[0]); for (int v = 0; v < k8; v++) x[v] = L(p + 8 * v); } for (int i = 1; i < n; i++) { const i16 *p = (const i16 *)((const u8 *)U + t[i]); for (int v = 0; v < k8; v++) x[v] = ADD(x[v], L(p + 8 * v)); }
    for (int j = 0; j < 4; j++) { const i16 *c = (const i16 *)((const u8 *)C + t[n + j]); for (int v = 0; v < k8; v++) w[j] = wasm_i32x4_add(w[j], wasm_i32x4_dot_i16x8(x[v], L(c + 8 * v))); }
  }
  for (int j = 0; j < 4; j++) { v128_t y = wasm_i32x4_add(w[j], wasm_i32x4_shuffle(w[j], w[j], 2, 3, 0, 1)); y = wasm_i32x4_add(y, wasm_i32x4_shuffle(y, y, 1, 0, 3, 2)); o[j] = wasm_i32x4_extract_lane(y, 0); }
}
static void hidden(const Out *f, i32 *o) { switch (K8) { case 1: hid(1, f, o); break; case 2: hid(2, f, o); break; case 3: hid(3, f, o); break; default: hid(K8, f, o); } }
#else
static void views(const u8 *v) {
  const int w = RW * 16, n = nm + GH; for (int m = 0; m < nm; m++) LQ[m] = 0;
  for (int b = 0; b < nv; b++) {
    const In *in = IN + b * ne; const u8 *r = REN + (u32)v[BP[b]] * RS; i32 x[512]; for (int j = 0; j < n; j++) x[j] = B[j];
    for (int e = 0; e < ne; e++) { const signed char *p = T + in[e].row + (u32)r[in[e].co + v[in[e].l]] * w; for (int j = 0; j < n; j++) { int y = x[j] + p[j]; x[j] = y > 127 ? 127 : y < -128 ? -128 : y; } }
    const u16 *pm = PM + b * (nm >> 2); for (int f = 0; f < nm >> 2; f++) { int a = pm[f]; for (int j = 0; j < 4; j++) LQ[4 * f + j] += a < 64 ? x[a + j] : x[a - 64 + 3 - j]; }
    i16 *u = U + b * GH; for (int j = 0; j < GH; j++) u[j] = x[nm + j] > 0 ? x[nm + j] : 0;
  }
}
static void hidden(const Out *f, i32 *o) {
  const u16 *t = f->t; const int n = f->n, K = K8 * 8; i32 x[64]; for (int j = 0; j < 4; j++) o[j] = 0;
  for (int g = 0; g < f->no; g++, t += n + 4) { for (int v = 0; v < K; v++) x[v] = 0; for (int i = 0; i < n; i++) { const i16 *p = U + (t[i] >> 1); for (int v = 0; v < K; v++) x[v] += p[v]; } for (int j = 0; j < 4; j++) { const i16 *c = C + (t[n + j] >> 1); for (int v = 0; v < K; v++) o[j] += x[v] * c[v]; } }
}
#endif
static void rate(const u8 *v, int last, u16 *q) {
  const u8 *af = AFT + last * nl; views(v);
  for (int f = 0; f < nm >> 2; f++) { i32 o[4] = { 0, 0, 0, 0 }; if (!af[LAY[4 * f]]) { for (int j = 0; j < 4; j++) q[4 * f + j] = NO; continue; } if (GH) hidden(&F[f], o); for (int j = 0; j < 4; j++) { int r = ((LQ[4 * f + j] * FL + o[j]) >> sh) + 32768; q[4 * f + j] = r < 0 ? 0 : r > NO - 1 ? NO - 1 : r; } }
}
EX const u16 *v_rate(const u8 *v) { static u16 q[MAXM]; rate(v, nl, q); return q; }          // (for tests)

// ---- the search.  Two sides: a turn may be done at the end (right) or in front (left); a left turn is a right turn of the inverse state, so every state is kept together with its inverse and both are rated: turns 0 .. nm-1 right, nm .. 2 nm - 1 left
typedef struct { int n; u8 *v, *w; u32 *h; u8 *last; u16 *q; } Lev;          // states of a level: contents of the places, the same of the inverse state, two hash numbers, layers of the last turn on both sides, ratings of the turns
static Lev cur, nxt; static int W, keep, maxd, t, hit, capc, A, VT; static u32 *par, *seen, mask, *cand, *acc, *ord, cnt[NB + 1]; static u8 *mov; static u32 looked; static const u8 *LT, *TO;          // LT[m * VT + TO[place] + content]: content after the turn m in front
static u32 GO[128], gbit[128]; static int ng;          // hash numbers of the solved states (all rotations of the puzzle), a bitmap that sorts out nearly all others
static int solved(u32 a, u32 b) { if (!(gbit[(a >> 5) & 127] >> (a & 31) & 1)) return 0; for (int i = 0; i < ng; i++) if (GO[2 * i] == a && GO[2 * i + 1] == b) return 1; return 0; }
static int fresh(u32 a, u32 b) { u32 i = a & mask; if (!b) b = 1; while (seen[i]) { if (seen[i] == b) return 0; i = (i + 1) & mask; } seen[i] = b; return 1; }          // (all states of the whole search: none is looked at twice)
static int lev(Lev *l) { l->n = 0; return (l->v = alloc(W * nloc)) && (l->w = alloc(W * nloc)) && (l->h = alloc(W * 8)) && (l->last = alloc(W * 2)) && (l->q = alloc((u32)W * A * 2)); }
static void hashOf(const u8 *v, u32 *h) { u32 a = 0, b = 0; for (int l = 0; l < nloc; l++) { const u32 *z = Z + 2 * (OFF[l] + v[l]); a += z[0]; b += z[1]; } h[0] = a; h[1] = b; }
static void both(Lev *l, int i) { rate(l->v + i * nloc, l->last[2 * i], l->q + (u32)i * A); if (A > nm) rate(l->w + i * nloc, l->last[2 * i + 1], l->q + (u32)i * A + nm); looked += A > nm ? 2 : 1; }
EX void b_two(const u8 *lt, const u8 *to, int vt) { LT = lt; TO = to; VT = vt; }          // (lt = 0: one side only)
EX int b_start(int w, int md, const u8 *g, int n) {          // w = states kept per level, md = most turns, g = contents of the places in the n (<= 64) solved states
  W = keep = w; maxd = md; t = 0; hit = -1; looked = 0; capc = 2 * W + 4096; A = LT ? 2 * nm : nm; u32 m = 1; while (m < (u32)W * 90 && m < (1u << 22)) m <<= 1; mask = m * 2 - 1;
  if (!lev(&cur) || !lev(&nxt) || !(par = alloc((u32)W * 4 * md)) || !(mov = alloc((u32)W * md)) || !(seen = alloc((mask + 1) * 4)) || !(cand = alloc(capc * 4)) || !(acc = alloc(W * 4)) || !(ord = alloc(W * 4))) return 0;
  memset(seen, 0, (mask + 1) * 4); for (int i = 0; i < 128; i++) gbit[i] = 0; ng = n; for (int i = 0; i < n; i++) { u32 *h = GO + 2 * i; hashOf(g + i * nloc, h); gbit[(h[0] >> 5) & 127] |= 1u << (h[0] & 31); } return 1;
}
EX void b_keep(int k) { keep = k < 1 ? 1 : k > W ? W : k; }
EX int b_add(const u8 *v, const u8 *w) {          // one more start state and its inverse; 1 = it is the goal
  if (cur.n >= W) return 0; int i = cur.n; u32 h[2]; hashOf(v, h); if (solved(h[0], h[1])) return 1; if (!fresh(h[0], h[1])) return 0; cur.n++;
  for (int l = 0; l < nloc; l++) { cur.v[i * nloc + l] = v[l]; cur.w[i * nloc + l] = w[l]; } cur.h[2 * i] = h[0]; cur.h[2 * i + 1] = h[1]; cur.last[2 * i] = cur.last[2 * i + 1] = nl; both(&cur, i); return 0;
}
static int take(u32 c, int n) {          // candidate c = parent * A + turn: 1 = kept as number n
  const int p = c / A; int m = c - p * A; const u8 *v = cur.v + p * nloc; u32 a, b;
  if (m < nm) { a = cur.h[2 * p]; b = cur.h[2 * p + 1]; for (int e = MB[m]; e < MB[m + 1]; e++) { const u32 *z = Z + 2 * OFF[MD[e]], *x = z + 2 * TW[MT[e] + v[MS[e]]], *y = z + 2 * v[MD[e]]; a += x[0] - y[0]; b += x[1] - y[1]; } }
  else { const u8 *r = LT + (m - nm) * VT; a = b = 0; for (int l = 0; l < nloc; l++) { const u32 *z = Z + 2 * (OFF[l] + r[TO[l] + v[l]]); a += z[0]; b += z[1]; } }
  if (!fresh(a, b)) return 0; acc[n] = c; ord[n] = a; cand[capc - 1 - n] = b; if (solved(a, b)) hit = n; return 1;
}
EX int b_step(void) {          // one level: 0 = go on, 1 = solved, -1 = no state left, -2 = longest length reached
  if (t >= maxd) return -2; const u32 N = (u32)cur.n * A, room = capc - W; const u16 *q = cur.q; int n = 0;
  for (int i = 0; i <= NB; i++) cnt[i] = 0; for (u32 i = 0; i < N; i++) cnt[q[i] >> 4]++; cnt[NB - 1] = 0;          // (the last bucket: turns that are not allowed)
  for (int lo = 0; lo < NB - 1 && n < keep && hit < 0;) {          // the best buckets that hold enough candidates, in ascending order; again when too many of them were known states
    u32 want = (keep - n) + (keep - n) / 4 + 32, s = 0; int hi = lo; while (hi < NB - 1 && s < want) { u32 c = cnt[hi]; if (s + c > room) { if (hi == lo) { s = room; hi++; } break; } cnt[hi] = s; s += c; hi++; } if (hi == lo) break;
    if (s) {
      const u32 a = lo << 4, b = (hi << 4) - a, one = hi == lo + 1; u32 k = 0; if (one) cnt[lo] = 0;
      u32 i = 0;
#ifdef __wasm_simd128__
      const v128_t va = wasm_i16x8_splat(a), vb = wasm_i16x8_splat(b - 1);
      for (; i + 16 <= N; i += 16) {          // 16 ratings at once: nearly all of them are outside
        const v128_t x = wasm_i16x8_sub(L(q + i), va), y = wasm_i16x8_sub(L(q + i + 8), va); u32 g = wasm_i8x16_bitmask(wasm_i8x16_narrow_i16x8(wasm_u16x8_le(x, vb), wasm_u16x8_le(y, vb)));
        for (; g; g &= g - 1) { const u32 j = i + __builtin_ctz(g); if (one) { if (k < room) cand[k++] = j; } else cand[cnt[q[j] >> 4]++] = j; }
      }
#endif
      for (; i < N; i++) { u32 x = q[i] - a; if (x < b) { if (one) { if (k < room) cand[k++] = i; } else cand[cnt[q[i] >> 4]++] = i; } }
      if (one) s = k; for (u32 i = 0; i < s && n < keep && hit < 0; i++) n += take(cand[i], n);
    }
    lo = hi;
  }
  if (!n) return -1; u32 *pr = par + (u32)W * t; u8 *mr = mov + (u32)W * t; t++;
  if (hit >= 0) { pr[hit] = acc[hit] / A; mr[hit] = acc[hit] % A; return 1; }
  for (int i = 0; i < n; i++) {
    const int p = acc[i] / A, m = acc[i] - p * A, k = m < nm ? m : m - nm; const u8 *x = m < nm ? cur.v + p * nloc : cur.w + p * nloc, *y = m < nm ? cur.w + p * nloc : cur.v + p * nloc; u8 *a = m < nm ? nxt.v + i * nloc : nxt.w + i * nloc, *b = m < nm ? nxt.w + i * nloc : nxt.v + i * nloc; pr[i] = p; mr[i] = m;
    memcpy(a, x, nloc); for (int e = MB[k]; e < MB[k + 1]; e++) a[MD[e]] = TW[MT[e] + x[MS[e]]];          // the side that is turned: places move; the other side: contents are renamed
    if (A > nm) { const u8 *r = LT + k * VT; for (int l = 0; l < nloc; l++) b[l] = r[TO[l] + y[l]]; }
    nxt.h[2 * i] = ord[i]; nxt.h[2 * i + 1] = cand[capc - 1 - i]; nxt.last[2 * i] = m < nm ? LAY[k] : cur.last[2 * p]; nxt.last[2 * i + 1] = m < nm ? cur.last[2 * p + 1] : LAY[k]; both(&nxt, i);
  }
  nxt.n = n; Lev x = cur; cur = nxt; nxt = x; return 0;
}
EX int b_n(void) { return cur.n; }
EX u32 b_looked(void) { return looked; }
EX int b_path(int i, u8 *out) { if (i < 0) i = hit; for (int k = t - 1; k >= 0; k--) { out[k] = mov[(u32)W * k + i]; i = par[(u32)W * k + i]; } out[t] = i; return t; }
