/* WASM kernel of the piece engine (heli-core.js): turns, the bond tests 'face' and 'ff', and the two exhaustive searches
   of heli-solve-box.js (dejumbleStops, bfsPlan).  heli-core.js / heli-solve-box.js are the reference: every formula and
   every order of iteration is taken from them, so the results are the same move for move.  Not covered (the JS path is
   used): sphere ('sph'), box ('bx') and free planes, the 'cloud' bond, shared and shape-only solved tests.
   Build: python3 kern.py pieces */
#include <stdint.h>
#include <stddef.h>
typedef uint8_t u8; typedef int32_t i32; typedef uint32_t u32; typedef uint64_t u64;
#define IMPORT(n) __attribute__((import_module("env"), import_name(n)))
#define EXPORT(n) __attribute__((export_name(n)))
IMPORT("sin") double js_sin(double); IMPORT("cos") double js_cos(double);
IMPORT("hypot2") double js_hypot2(double, double); IMPORT("hypot3") double js_hypot3(double, double, double);
IMPORT("now") double js_now(void);

void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; while (n--) *a++ = *b++; return d; }
void *memset(void *d, int c, unsigned long n) { u8 *a = d; while (n--) *a++ = (u8)c; return d; }
#define fabs __builtin_fabs
#define floor __builtin_floor
#define ceil __builtin_ceil
#define PI 3.141592653589793
#define TAU (2 * PI)
#define EPS 1e-6
static double jsround(double x) { double r = floor(x); if (x - r >= 0.5) r += 1; return r; }

/* ---------- memory: a bump allocator with marks ---------- */
extern u8 __heap_base;
static u32 brk_;
static void *alloc(u32 n) {
  u32 p = (brk_ + 15) & ~15u, e = p + n;
  if (e < p) __builtin_trap();
  u32 have = (u32)__builtin_wasm_memory_size(0) << 16;
  if (e > have) { u32 need = (e - have + 65535) >> 16; if (__builtin_wasm_memory_grow(0, need) == (unsigned long)-1) __builtin_trap(); }
  brk_ = e; return (void *)p;
}

/* ---------- puzzle ---------- */
typedef struct { i32 ax, logical, slot, square, hasHi, nst; double sg, depth, hi, axis[3], center[3], *stops; } Plane;
typedef struct { i32 tag, nv; double *v; } HFace;
typedef struct { i32 nf, off, nvert; HFace *f; double hc[3]; } Home;          /* off: first vertex of the piece in the world array */
static i32 NP, NA, N, SURF, BOND, MIRL, NDIM, LATPERM, NFN, SHELL, NVERT, NHF, MAXFV, NCUT[3];
static double SC, *AXES, *FNS, *FDS, CUTS[3][128];
static Plane *PL; static Home *HM;
/* the state: everything that a turn changes, kept in flat arrays so that a snapshot is a copy */
typedef struct { double *R, *T, *lim, *slim, *W; i32 *lg; u8 *hasSlim; } State;
static State S;
static double *ANG;
static const double FACES[6][3] = {{0,1,0},{1,0,0},{0,0,1},{0,-1,0},{-1,0,0},{0,0,-1}};

static double dot(const double *a, const double *b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static void cross(const double *a, const double *b, double *o) { o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; }
static void app(const double *M, const double *p, double *o) {
  double x = M[0] * p[0] + M[1] * p[1] + M[2] * p[2], y = M[3] * p[0] + M[4] * p[1] + M[5] * p[2], z = M[6] * p[0] + M[7] * p[1] + M[8] * p[2];
  o[0] = x; o[1] = y; o[2] = z;
}
static void mul(const double *A, const double *B, double *R) { for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) R[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; }
static void rotMat(const double *n, double a, double *o) {
  double c = js_cos(a), s = js_sin(a), t = 1 - c, x = n[0], y = n[1], z = n[2];
  o[0] = t * x * x + c; o[1] = t * x * y - s * z; o[2] = t * x * z + s * y;
  o[3] = t * x * y + s * z; o[4] = t * y * y + c; o[5] = t * y * z - s * x;
  o[6] = t * x * z - s * y; o[7] = t * y * z + s * x; o[8] = t * z * z + c;
}
static double normAng(double v) { v = __builtin_fmod(__builtin_fmod(v, TAU) + TAU, TAU); return v > TAU - 1e-7 ? 0 : v; }

/* fmod is exact (IEEE remainder towards zero), as the % of JavaScript; wasm has no instruction for it */
double fmod(double x, double y) {
  union { double f; u64 i; } ux = {x}, uy = {y};
  int ex = ux.i >> 52 & 0x7ff, ey = uy.i >> 52 & 0x7ff, sx = ux.i >> 63; u64 i, uxi = ux.i;
  if (uy.i << 1 == 0 || y != y || ex == 0x7ff) return (x * y) / (x * y);
  if (uxi << 1 <= uy.i << 1) { if (uxi << 1 == uy.i << 1) return 0 * x; return x; }
  if (!ex) { for (i = uxi << 12; i >> 63 == 0; ex--, i <<= 1); uxi <<= -ex + 1; } else { uxi &= -1ULL >> 12; uxi |= 1ULL << 52; }
  if (!ey) { for (i = uy.i << 12; i >> 63 == 0; ey--, i <<= 1); uy.i <<= -ey + 1; } else { uy.i &= -1ULL >> 12; uy.i |= 1ULL << 52; }
  for (; ex > ey; ex--) { i = uxi - uy.i; if (i >> 63 == 0) { if (i == 0) return 0 * x; uxi = i; } uxi <<= 1; }
  i = uxi - uy.i; if (i >> 63 == 0) { if (i == 0) return 0 * x; uxi = i; }
  for (; uxi >> 52 == 0; uxi <<= 1, ex--);
  if (ex > 0) { uxi -= 1ULL << 52; uxi |= (u64)ex << 52; } else uxi >>= -ex + 1;
  uxi |= (u64)sx << 63; ux.i = uxi; return ux.f;
}

static void newState(State *s) {
  s->R = alloc(N * 9 * 8); s->T = alloc(N * 3 * 8); s->lim = alloc(N * NA * 2 * 8); s->slim = alloc(N * NA * 2 * 8);
  s->W = alloc(NVERT * 3 * 8); s->lg = alloc(N * 3 * 4); s->hasSlim = alloc(N);
}
static void copyState(State *d, const State *s) {
  memcpy(d->R, s->R, N * 9 * 8); memcpy(d->T, s->T, N * 3 * 8); memcpy(d->lim, s->lim, N * NA * 2 * 8); memcpy(d->slim, s->slim, N * NA * 2 * 8);
  memcpy(d->W, s->W, NVERT * 3 * 8); memcpy(d->lg, s->lg, N * 3 * 4); memcpy(d->hasSlim, s->hasSlim, N);
}

/* ---------- inner faces (for the 'face' bond), made on demand, dropped when the piece moves ---------- */
typedef struct { i32 nv, based; double n[3], d, bb[6], u[3], v[3], *P; } IFace;          /* u, v: the basis of its plane, made when first asked */
static IFace **IF; static i32 *IFN; static u8 *IFOK; static IFace *IFROT; static double *IFRP;

static void refresh(int i) {
  const Home *h = &HM[i]; const double *R = S.R + 9 * i, *T = S.T + 3 * i; double *w = S.W + 3 * h->off;
  for (int f = 0; f < h->nf; f++) { const HFace *hf = &h->f[f]; for (int k = 0; k < hf->nv; k++) { double q[3]; app(R, hf->v + 3 * k, q); w[0] = q[0] + T[0]; w[1] = q[1] + T[1]; w[2] = q[2] + T[2]; w += 3; } }
  w = S.W + 3 * h->off;
  for (int a = 0; a < NA; a++) {
    double lo = 1e9, hi = -1e9; const double *n = AXES + 3 * a;
    for (int k = 0; k < h->nvert; k++) { double d = dot(n, w + 3 * k); if (d < lo) lo = d; if (d > hi) hi = d; }
    S.lim[(i * NA + a) * 2] = lo; S.lim[(i * NA + a) * 2 + 1] = hi;
  }
  if (SURF) {
    int any = 0; for (int f = 0; f < h->nf; f++) if (h->f[f].tag >= 0) any = 1;
    S.hasSlim[i] = any;
    if (any) for (int a = 0; a < NA; a++) {
      double lo = 1e9, hi = -1e9; const double *n = AXES + 3 * a, *p = w;
      for (int f = 0; f < h->nf; f++) { if (h->f[f].tag >= 0) for (int k = 0; k < h->f[f].nv; k++) { double d = dot(n, p + 3 * k); if (d < lo) lo = d; if (d > hi) hi = d; } p += 3 * h->f[f].nv; }
      S.slim[(i * NA + a) * 2] = lo; S.slim[(i * NA + a) * 2 + 1] = hi;
    }
  }
  if (IFOK) IFOK[i] = 0;
}

/* ---------- members ---------- */
static i32 *MEM;          /* the pieces of the last members() call */
static void rangeOf(int i, const Plane *pl, double *l, int *mid, double *m) {
  const double *src = S.lim; *mid = 0;
  if (SURF) { if (!S.hasSlim[i]) *mid = 1; else src = S.slim; }
  double a = src[(i * NA + pl->ax) * 2], b = src[(i * NA + pl->ax) * 2 + 1];
  if (pl->sg > 0) { l[0] = a; l[1] = b; } else { l[0] = -b; l[1] = -a; }
  if (*mid) *m = (l[0] + l[1]) / 2;
}
static int members(int p) {          /* the number of pieces (in MEM), -1 when the plane is locked */
  const Plane *pl = &PL[p]; int k = 0;
  if (pl->logical) { for (int i = 0; i < N; i++) if (S.lg[3 * i + pl->ax] == 2 * pl->slot - (MIRL - 1)) MEM[k++] = i; return k; }
  for (int i = 0; i < N; i++) {
    double l[2], m; int mid; rangeOf(i, pl, l, &mid, &m);
    if (mid) { if (m > pl->depth - EPS && (!pl->hasHi || m < pl->hi + EPS)) MEM[k++] = i; continue; }
    if (l[0] >= pl->depth - EPS && (!pl->hasHi || l[1] <= pl->hi + EPS)) MEM[k++] = i;
    else if ((l[0] < pl->depth - EPS && l[1] > pl->depth + EPS) || (pl->hasHi && l[0] < pl->hi - EPS && l[1] > pl->hi + EPS)) return -1;
  }
  return k;
}

/* ---------- geometry of the bond tests ---------- */
static double *CLIP[2];          /* work polygons of the clipping */
static double overlapArea(const double *P, int np, const double *Q, int nq) {          /* 2D, both convex */
  double *out = CLIP[0]; int no = np; memcpy(out, P, np * 16);
  int cur = 0;
  for (int i = 0; i < nq && no; i++) {
    const double *a = Q + 2 * i, *b = Q + 2 * ((i + 1) % nq); const double *inp = CLIP[cur]; int ni = no; cur ^= 1; out = CLIP[cur]; no = 0;
    for (int j = 0; j < ni; j++) {
      const double *p = inp + 2 * j, *q = inp + 2 * ((j + 1) % ni);
      double sp = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), sq = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      if (sp >= 0) { out[2 * no] = p[0]; out[2 * no + 1] = p[1]; no++; }
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { double tt = sp / (sp - sq); out[2 * no] = p[0] + (q[0] - p[0]) * tt; out[2 * no + 1] = p[1] + (q[1] - p[1]) * tt; no++; }
    }
  }
  double A = 0; for (int i = 0; i < no; i++) { const double *p = out + 2 * i, *q = out + 2 * ((i + 1) % no); A += p[0] * q[1] - q[0] * p[1]; }
  return fabs(A) / 2;
}
static double *PRA, *PRB, *ROTPOLY;
static void proj(const double *P, int nv, const double *u, const double *v, double *q) {          /* to 2D, counter-clockwise */
  for (int i = 0; i < nv; i++) { q[2 * i] = dot(P + 3 * i, u); q[2 * i + 1] = dot(P + 3 * i, v); }
  double s = 0; for (int i = 0; i < nv; i++) { const double *x = q + 2 * i, *y = q + 2 * ((i + 1) % nv); s += x[0] * y[1] - y[0] * x[1]; }
  if (s < 0) for (int i = 0, j = nv - 1; i < j; i++, j--) { double a = q[2 * i], b = q[2 * i + 1]; q[2 * i] = q[2 * j]; q[2 * i + 1] = q[2 * j + 1]; q[2 * j] = a; q[2 * j + 1] = b; }
}
static double faceOverlap(IFace *a, const IFace *b) {
  if (!a->based) {
    double t[3] = {0, 0, 0}, e1[3];
    if (fabs(a->n[0]) < 0.8) t[0] = 1; else t[1] = 1;
    cross(a->n, t, e1); double l1 = js_hypot3(e1[0], e1[1], e1[2]); a->u[0] = e1[0] / l1; a->u[1] = e1[1] / l1; a->u[2] = e1[2] / l1; cross(a->n, a->u, a->v); a->based = 1;
  }
  proj(a->P, a->nv, a->u, a->v, PRA); proj(b->P, b->nv, a->u, a->v, PRB);
  return overlapArea(PRA, a->nv, PRB, b->nv);
}
static void bbox(IFace *f) {          /* (called whenever a face is made: its basis is stale then) */
  f->based = 0;
  double x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (int i = 0; i < f->nv; i++) { const double *p = f->P + 3 * i; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2]; }
  f->bb[0] = x0 - 1e-6; f->bb[1] = y0 - 1e-6; f->bb[2] = z0 - 1e-6; f->bb[3] = x1 + 1e-6; f->bb[4] = y1 + 1e-6; f->bb[5] = z1 + 1e-6;
}
static void innerFaces(int i) {
  if (IFOK[i]) return;
  const Home *h = &HM[i]; double *w = S.W + 3 * h->off, cen[3] = {0, 0, 0}; int cnt = 0;
  for (int k = 0; k < h->nvert; k++) { cen[0] += w[3 * k]; cen[1] += w[3 * k + 1]; cen[2] += w[3 * k + 2]; cnt++; }
  cen[0] /= cnt ? cnt : 1; cen[1] /= cnt ? cnt : 1; cen[2] /= cnt ? cnt : 1;
  double *P = w; int m = 0;
  for (int f = 0; f < h->nf; f++) {
    int nv = h->f[f].nv;
    if (h->f[f].tag >= 0) { P += 3 * nv; continue; }
    double n[3] = {0, 0, 0}, fc[3] = {0, 0, 0};
    for (int k = 0; k < nv; k++) { const double *a = P + 3 * k, *b = P + 3 * ((k + 1) % nv); n[0] = n[0] + (a[1] - b[1]) * (a[2] + b[2]); n[1] = n[1] + (a[2] - b[2]) * (a[0] + b[0]); n[2] = n[2] + (a[0] - b[0]) * (a[1] + b[1]); }
    double l = js_hypot3(n[0], n[1], n[2]); if (l == 0) l = 1; n[0] /= l; n[1] /= l; n[2] /= l;
    for (int k = 0; k < nv; k++) { fc[0] += P[3 * k] / nv; fc[1] += P[3 * k + 1] / nv; fc[2] += P[3 * k + 2] / nv; }
    if (n[0] * (fc[0] - cen[0]) + n[1] * (fc[1] - cen[1]) + n[2] * (fc[2] - cen[2]) < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    IFace *o = &IF[i][m++]; o->nv = nv; o->n[0] = n[0]; o->n[1] = n[1]; o->n[2] = n[2]; o->d = dot(n, P); o->P = P; bbox(o);
    P += 3 * nv;
  }
  IFN[i] = m; IFOK[i] = 1;
}

/* faces bucketed by the rounded plane (rkey of heli-core) */
typedef struct { i32 k[4]; i32 head, tail, count; } Bucket;
typedef struct { i32 piece, next; IFace *f; } Ent;
typedef struct { Bucket *b; u32 cap; Ent *e; i32 ne; u32 *used; i32 nused; } Index;
static Index IXA, IXB;
static i32 rkey(double x) { return (i32)jsround(x * 1e3 + 0.37); }
static u32 hk(const i32 *k) { return ((u32)k[0] * 73856093u) ^ ((u32)k[1] * 19349663u) ^ ((u32)k[2] * 83492791u) ^ ((u32)k[3] * 2654435761u); }
static void ixInit(Index *x) { u32 c = 64; while (c < (u32)NHF * 2) c *= 2; x->cap = c; x->b = alloc(c * sizeof(Bucket)); memset(x->b, 0, c * sizeof(Bucket)); x->e = alloc(NHF * sizeof(Ent)); x->used = alloc(c * 4); x->nused = 0; x->ne = 0; }
static void ixClear(Index *x) { for (int i = 0; i < x->nused; i++) x->b[x->used[i]].count = 0; x->nused = 0; x->ne = 0; }
static Bucket *ixSlot(Index *x, const i32 *k) {
  u32 h = hk(k); h ^= h >> 15; u32 m = x->cap - 1;
  for (u32 s = h & m;; s = (s + 1) & m) { Bucket *b = &x->b[s]; if (!b->count || (b->k[0] == k[0] && b->k[1] == k[1] && b->k[2] == k[2] && b->k[3] == k[3])) return b; }
}
static void ixAdd(Index *x, int piece, IFace *f) {
  i32 k[4] = {rkey(f->n[0]), rkey(f->n[1]), rkey(f->n[2]), rkey(f->d)}; Bucket *b = ixSlot(x, k);
  int e = x->ne++; x->e[e].piece = piece; x->e[e].f = f; x->e[e].next = -1;
  if (!b->count) { b->k[0] = k[0]; b->k[1] = k[1]; b->k[2] = k[2]; b->k[3] = k[3]; b->head = e; x->used[x->nused++] = b - x->b; } else x->e[b->tail].next = e;
  b->tail = e; b->count++;
}
static Bucket *ixPartner(Index *x, const IFace *f) { i32 k[4] = {rkey(-f->n[0]), rkey(-f->n[1]), rkey(-f->n[2]), rkey(-f->d)}; Bucket *b = ixSlot(x, k); return b->count ? b : 0; }
static int touches(IFace *f, const IFace *e, int big) {          /* big: the bucket has more than 12 faces, where the JS code looks only at faces whose boxes meet */
  if (big) { const double *c = e->bb, *b = f->bb; if (c[0] > b[3] || c[3] < b[0] || c[1] > b[4] || c[4] < b[1] || c[2] > b[5] || c[5] < b[2]) return 0; }
  if (fabs(dot(f->n, e->n) + 1) > 1e-6 || fabs(f->d + e->d) > 1e-4) return 0;
  return faceOverlap(f, e) > 1e-6;
}
/* contact edges */
typedef struct { i32 *a; i32 n, cap; } Edges;
static Edges E0, E1, ECACHE;
static void push(Edges *E, int i, int j) {
  if (E->n == E->cap) { i32 c = E->cap ? E->cap * 2 : 1024; i32 *a = alloc(c * 8); memcpy(a, E->a, E->n * 8); E->a = a; E->cap = c; }
  E->a[2 * E->n] = i; E->a[2 * E->n + 1] = j; E->n++;
}
static i32 *PAR, *PAR2, *ROOTID; static u8 *MOVED;
static int findp(i32 *p, int x) { while (p[x] != x) { p[x] = p[p[x]]; x = p[x]; } return x; }

/* ---------- the 'face' bond ---------- */
static int haveCache; static i32 cacheFp, haveNext;
static i32 stateFp(void) {
  u32 h = 0;
  for (int i = 0; i < N; i++) { const double *R = S.R + 9 * i, *T = S.T + 3 * i; for (int k = 0; k < 9; k++) h = h * 31u + (u32)(i32)jsround(R[k] * 4096); for (int k = 0; k < 3; k++) h = h * 31u + (u32)(i32)jsround(T[k] * 4096); }
  return (i32)h;
}
typedef struct { i32 i; i32 sg; double s; IFace *f; } Flat;
typedef struct { i32 i, j, na, nb; double *A, *B; } Pair;
static Flat *ROT, *FIX; static Pair *PAIRS; static i32 PAIRCAP; static double *PBUF; static i32 PBUFN, PBUFCAP;
static int connected(const Edges *E) {
  for (int i = 0; i < N; i++) PAR[i] = i;
  for (int k = 0; k < E->n; k++) { int a = findp(PAR, E->a[2 * k]); int b = findp(PAR, E->a[2 * k + 1]); PAR[a] = b; }
  int r = findp(PAR, 0); for (int i = 1; i < N; i++) if (findp(PAR, i) != r) return 0;
  return 1;
}
static double *pbuf(int n) { if (PBUFN + n > PBUFCAP) __builtin_trap(); double *p = PBUF + PBUFN; PBUFN += n; return p; }
static void look(int srcMoved, Index *by, int flip) {
  for (int i = 0; i < N; i++) {
    if (MOVED[i] != srcMoved) continue;
    IFace *F = srcMoved ? IFROT + (IF[i] - IF[0]) : IF[i];
    for (int f = 0; f < IFN[i]; f++) {
      Bucket *b = ixPartner(by, &F[f]); if (!b) continue;
      for (int e = b->head; e >= 0; e = by->e[e].next) if (touches(&F[f], by->e[e].f, b->count > 12)) { if (flip) push(&E1, by->e[e].piece, i); else push(&E1, i, by->e[e].piece); }
    }
  }
}
static int faceBondBroken(const Plane *pl, int nm, double a) {
  double C[3] = {pl->center[0], pl->center[1], pl->center[2]}; const double *ax = pl->axis;
  memset(MOVED, 0, N); for (int k = 0; k < nm; k++) MOVED[MEM[k]] = 1;
  for (int i = 0; i < N; i++) innerFaces(i);
  i32 fp0 = stateFp();
  if (!(haveCache && cacheFp == fp0)) {          /* faceContacts */
    ECACHE.n = 0; ixClear(&IXA);
    for (int i = 0; i < N; i++) for (int f = 0; f < IFN[i]; f++) ixAdd(&IXA, i, &IF[i][f]);
    for (int i = 0; i < N; i++) for (int f = 0; f < IFN[i]; f++) {
      Bucket *b = ixPartner(&IXA, &IF[i][f]); if (!b) continue;
      for (int e = b->head; e >= 0; e = IXA.e[e].next) { int j = IXA.e[e].piece; if (j <= i) continue; if (touches(&IF[i][f], IXA.e[e].f, b->count > 12)) push(&ECACHE, i, j); }
    }
    cacheFp = fp0; haveCache = 1;
  }
  E0.n = 0; for (int k = 0; k < ECACHE.n; k++) push(&E0, ECACHE.a[2 * k], ECACHE.a[2 * k + 1]);
  double R1[9]; rotMat(ax, a, R1);
  { double *rp = IFRP;          /* the faces of the moving pieces, turned */
    for (int i = 0; i < N; i++) if (MOVED[i]) for (int f = 0; f < IFN[i]; f++) {
      const IFace *s = &IF[i][f]; IFace *o = IFROT + (IF[i] - IF[0]) + f; o->nv = s->nv; o->P = rp;
      for (int k = 0; k < s->nv; k++) { double p[3] = {s->P[3 * k] - C[0], s->P[3 * k + 1] - C[1], s->P[3 * k + 2] - C[2]}, q[3]; app(R1, p, q); rp[0] = q[0] + C[0]; rp[1] = q[1] + C[1]; rp[2] = q[2] + C[2]; rp += 3; }
      app(R1, s->n, o->n); o->d = dot(o->n, o->P); bbox(o);
    } }
  E1.n = 0; for (int k = 0; k < E0.n; k++) if (MOVED[E0.a[2 * k]] == MOVED[E0.a[2 * k + 1]]) push(&E1, E0.a[2 * k], E0.a[2 * k + 1]);
  ixClear(&IXA); ixClear(&IXB);
  for (int i = 0; i < N; i++) { IFace *F = MOVED[i] ? IFROT + (IF[i] - IF[0]) : IF[i]; for (int f = 0; f < IFN[i]; f++) ixAdd(MOVED[i] ? &IXA : &IXB, i, &F[f]); }
  look(1, &IXB, 0); look(0, &IXA, 1);
  if (!connected(&E1)) return 1;
  haveNext = 1;          /* E1 stays as the contacts of the new state */
  for (int i = 0; i < N; i++) PAR[i] = i;
  for (int k = 0; k < E0.n; k++) if (MOVED[E0.a[2 * k]] == MOVED[E0.a[2 * k + 1]]) { int x = findp(PAR, E0.a[2 * k]), y = findp(PAR, E0.a[2 * k + 1]); if (x != y) PAR[x] = y; }
  double t[3] = {0, 0, 0}, e1c[3], e1[3], e2[3];
  if (fabs(ax[0]) < 0.8) t[0] = 1; else t[1] = 1;
  cross(ax, t, e1c); double l1 = js_hypot3(e1c[0], e1c[1], e1c[2]); e1[0] = e1c[0] / l1; e1[1] = e1c[1] / l1; e1[2] = e1c[2] / l1; cross(ax, e1, e2);
  int nr = 0, nfx = 0;
  for (int i = 0; i < N; i++) for (int f = 0; f < IFN[i]; f++) {
    IFace *F = &IF[i][f]; double al = dot(F->n, ax); if (fabs(fabs(al) - 1) > 1e-6) continue;
    Flat *o = MOVED[i] ? &ROT[nr++] : &FIX[nfx++]; o->i = i; o->s = dot(F->P, ax); o->sg = al > 0 ? 1 : -1; o->f = F;
  }
  double c2[2] = {dot(C, e1), dot(C, e2)}; int np = 0; PBUFN = 0;
  for (int r = 0; r < nr; r++) {
    double kr = jsround(ROT[r].s * 1e4);
    for (int dk = -1; dk <= 1; dk++) for (int g = 0; g < nfx; g++) {
      if (jsround(FIX[g].s * 1e4) != kr + dk) continue;
      if (ROT[r].sg == -FIX[g].sg && fabs(ROT[r].s - FIX[g].s) < 1e-4) {
        if (np >= PAIRCAP) __builtin_trap();
        Pair *q = &PAIRS[np++]; q->i = ROT[r].i; q->j = FIX[g].i; q->na = ROT[r].f->nv; q->nb = FIX[g].f->nv;
        q->A = pbuf(2 * q->na); proj(ROT[r].f->P, q->na, e1, e2, q->A); q->B = pbuf(2 * q->nb); proj(FIX[g].f->P, q->nb, e1, e2, q->B);
      }
    }
  }
  if (!np) return 0;
  int K = 0; for (int i = 0; i < N; i++) ROOTID[i] = -1;
  for (int i = 0; i < N; i++) { int r = findp(PAR, i); if (ROOTID[r] < 0) ROOTID[r] = K++; }
  double st = ceil(fabs(a) / (15 * PI / 180) - 1e-9); int steps = st > 1 ? (int)st : 1;
  for (int s = 1; s < steps; s++) {
    double th = a * s / steps, c = js_cos(th), sn = js_sin(th);
    for (int k = 0; k < K; k++) PAR2[k] = k;
    int comps = K;
    for (int k = 0; k < np; k++) {
      const Pair *q = &PAIRS[k]; if (comps == 1) break;
      int x = findp(PAR2, ROOTID[findp(PAR, q->i)]); int y = findp(PAR2, ROOTID[findp(PAR, q->j)]); if (x == y) continue;
      for (int v = 0; v < q->na; v++) { const double *p = q->A + 2 * v; ROTPOLY[2 * v] = c2[0] + c * (p[0] - c2[0]) - sn * (p[1] - c2[1]); ROTPOLY[2 * v + 1] = c2[1] + sn * (p[0] - c2[0]) + c * (p[1] - c2[1]); }
      if (overlapArea(ROTPOLY, q->na, q->B, q->nb) > 1e-6) { PAR2[x] = y; comps--; }
    }
    if (comps != 1) return 1;
  }
  return 0;
}

/* ---------- the 'ff' bond (fully functional cuboid) ---------- */
static i32 *FFPOS; static double *FFR, *FFCEN; static u8 *FFKIND, *FFIN, *FFSEEN; static i32 *FFSTACK, *FFFIX, *FFCROSS;
static int dirIdx(const double *w) { return fabs(w[0]) > 0.5 ? (w[0] > 0 ? 0 : 1) : fabs(w[1]) > 0.5 ? (w[1] > 0 ? 2 : 3) : (w[2] > 0 ? 4 : 5); }
static void sqPoly(double cx, double cy, double h, double th, double *o) {
  double c = js_cos(th), s = js_sin(th), q[4][2] = {{-h, -h}, {h, -h}, {h, h}, {-h, h}};
  for (int i = 0; i < 4; i++) { o[2 * i] = cx + c * q[i][0] - s * q[i][1]; o[2 * i + 1] = cy + s * q[i][0] + c * q[i][1]; }
}
static void cellCentre(int i, double *v) { for (int d = 0; d < 3; d++) v[d] = (S.lim[(i * NA + d) * 2] + S.lim[(i * NA + d) * 2 + 1]) / 2; }
static void kindOf(int i, const double *R) {
  u8 *q = FFKIND + 6 * i; memset(q, 0, 6);
  for (int f = 0; f < HM[i].nf; f++) { int tag = HM[i].f[f].tag; if (tag < 0) continue; double v[3]; app(R, FACES[tag], v); q[dirIdx(v)] = 1; }
}
static int ffMid(const Plane *pl, double a) {
  double sc = SC; int k = fabs(pl->axis[0]) > 0.5 ? 0 : fabs(pl->axis[1]) > 0.5 ? 1 : 2, u = (k + 1) % 3, v = (k + 2) % 3; const double *C = pl->center; int sa = pl->axis[k] > 0 ? 1 : -1; double TOL = 1e-5;
  for (int i = 0; i < N; i++) { cellCentre(i, FFCEN + 3 * i); kindOf(i, S.R + 9 * i); }
  int nf = 0, nc = 0;
  for (int i = 0; i < N; i++) for (int j = i + 1; j < N; j++) {
    double di[3]; for (int d = 0; d < 3; d++) di[d] = fabs(FFCEN[3 * i + d] - FFCEN[3 * j + d]);
    for (int d = 0; d < 3; d++) {
      if (fabs(di[d] - 2 * sc) > TOL || di[(d + 1) % 3] > 2 * sc - TOL || di[(d + 2) % 3] > 2 * sc - TOL) continue;
      int sg = FFCEN[3 * j + d] > FFCEN[3 * i + d] ? 0 : 1;
      if (FFKIND[6 * i + 2 * d + sg] || FFKIND[6 * j + 2 * d + (sg ^ 1)]) continue;
      if (FFIN[i] == FFIN[j]) { FFFIX[2 * nf] = i; FFFIX[2 * nf + 1] = j; nf++; }
      else if (d == k) { FFCROSS[2 * nc] = FFIN[i] ? i : j; FFCROSS[2 * nc + 1] = FFIN[i] ? j : i; nc++; }
    }
  }
  double st = ceil(fabs(a) / (15 * PI / 180) - 1e-9); int steps = st > 2 ? (int)st : 2;
  for (int s = 1; s < steps; s++) {
    double th = sa * a * s / steps; for (int i = 0; i < N; i++) PAR[i] = i;
    for (int e = 0; e < nf; e++) { int x = findp(PAR, FFFIX[2 * e]); int y = findp(PAR, FFFIX[2 * e + 1]); PAR[x] = y; }
    double c = js_cos(th), sn = js_sin(th);
    for (int e = 0; e < nc; e++) {
      int i = FFCROSS[2 * e], j = FFCROSS[2 * e + 1]; const double *ci = FFCEN + 3 * i, *cj = FFCEN + 3 * j; double x = ci[u] - C[u], y = ci[v] - C[v], A[8], B[8];
      sqPoly(C[u] + c * x - sn * y, C[v] + sn * x + c * y, sc, th, A); sqPoly(cj[u], cj[v], sc, 0, B);
      if (overlapArea(A, 4, B, 4) > 1e-6 * sc * sc) { int p = findp(PAR, i); int q = findp(PAR, j); PAR[p] = q; }
    }
    int r = findp(PAR, 0); for (int i = 1; i < N; i++) if (findp(PAR, i) != r) return 1;
  }
  return 0;
}
static int ffProblem(const Plane *pl, int nm, double a) {          /* 1 = refused */
  double sc = SC, Rm[9]; rotMat(pl->axis, a, Rm); const double *C = pl->center; int off = 0;
  memset(FFIN, 0, N); for (int k = 0; k < nm; k++) FFIN[MEM[k]] = 1;
  for (int i = 0; i < N; i++) {
    double v[3], *R = FFR + 9 * i; cellCentre(i, v); memcpy(R, S.R + 9 * i, 72);
    if (FFIN[i]) { double p[3] = {v[0] - C[0], v[1] - C[1], v[2] - C[2]}, q[3]; app(Rm, p, q); v[0] = q[0] + C[0]; v[1] = q[1] + C[1]; v[2] = q[2] + C[2]; mul(Rm, S.R + 9 * i, R); }
    for (int d = 0; d < 3; d++) { double t = v[d] / sc; if (fabs(t - jsround(t)) > 1e-5 || __builtin_fmod(__builtin_fmod(jsround(t) - (NCUT[d] - 1), 2) + 2, 2) != 0) off = 1; }
    for (int d = 0; d < 3; d++) FFPOS[3 * i + d] = (i32)jsround(v[d] / sc);
  }
  if (off) return ffMid(pl, a);
  for (int i = 0; i < N; i++) kindOf(i, FFR + 9 * i);
  memset(FFSEEN, 0, N); int top = 0, seen = 1; FFSEEN[0] = 1; FFSTACK[top++] = 0;
  /* a cell is reached only through idx.get(position), which holds the last piece of that position */
  while (top) {
    int i = FFSTACK[--top];
    for (int d = 0; d < 3; d++) for (int sg = -2; sg <= 2; sg += 4) {
      i32 q[3] = {FFPOS[3 * i], FFPOS[3 * i + 1], FFPOS[3 * i + 2]}; q[d] += sg; int j = -1;
      for (int m = N - 1; m >= 0; m--) if (FFPOS[3 * m] == q[0] && FFPOS[3 * m + 1] == q[1] && FFPOS[3 * m + 2] == q[2]) { j = m; break; }
      int e = d * 2 + (sg > 0 ? 0 : 1);
      if (j >= 0 && !FFSEEN[j] && !FFKIND[6 * i + e] && !FFKIND[6 * j + (e ^ 1)]) { FFSEEN[j] = 1; seen++; FFSTACK[top++] = j; }
    }
  }
  if (seen != N) return 1;
  return ffMid(pl, a);
}

/* ---------- apply ---------- */
__attribute__((noinline)) static int apply(int p, double a, int trust) {
  int nm = members(p); if (nm < 0) return 0;
  const Plane *pl = &PL[p]; haveNext = 0;
  if (BOND && !trust) { if (BOND == 2) { if (ffProblem(pl, nm, a)) return 0; } else if (faceBondBroken(pl, nm, a)) return 0; }
  double Rm[9], RC[3]; rotMat(pl->axis, a, Rm); app(Rm, pl->center, RC);
  for (int k = 0; k < nm; k++) {
    int i = MEM[k]; double t[3], R[9]; app(Rm, S.T + 3 * i, t); mul(Rm, S.R + 9 * i, R); memcpy(S.R + 9 * i, R, 72);
    for (int d = 0; d < 3; d++) S.T[3 * i + d] = t[d] + pl->center[d] - RC[d];
    refresh(i);
  }
  if (pl->logical) {
    int ax = pl->ax, P = (ax + 1) % 3, Q = (ax + 2) % 3, q = (((int)jsround(a / (PI / 2)) % 4) + 4) % 4;
    for (int k = 0; k < nm; k++) { i32 *lg = S.lg + 3 * MEM[k]; for (int r = 0; r < q; r++) { i32 x = lg[P], y = lg[Q]; lg[P] = -y; lg[Q] = x; } }
  }
  ANG[p] = normAng(ANG[p] + a);
  if (haveNext) { ECACHE.n = 0; for (int k = 0; k < E1.n; k++) push(&ECACHE, E1.a[2 * k], E1.a[2 * k + 1]); cacheFp = stateFp(); haveCache = 1; }
  return 1;
}

/* ---------- tests of a state ---------- */
static int isPerm(const double *R) { for (int k = 0; k < 9; k++) if (!(fabs(fabs(R[k]) - 1) < 1e-4 || fabs(R[k]) < 1e-4)) return 0; return 1; }
static u8 *FL;
static int latticeOk(void) {
  if (LATPERM) { for (int i = 0; i < N; i++) if (!isPerm(S.R + 9 * i)) return 0; return 1; }
  static const double FR[6][3] = {{1,0,0},{0,0,-1},{1,0,0},{1,0,0},{0,0,1},{-1,0,0}}, FD[6][3] = {{0,0,1},{0,-1,0},{0,-1,0},{0,0,-1},{0,-1,0},{0,-1,0}};
  int n = NDIM; memset(FL, 0, 6 * n * n);
  for (int i = 0; i < N; i++) {
    const double *R = S.R + 9 * i; if (!isPerm(R)) return 0;
    double sl[3];
    if (MIRL) for (int a = 0; a < 3; a++) sl[a] = (S.lg[3 * i + a] + (MIRL - 1)) / 2.0;
    else { double q[3]; app(R, HM[i].hc, q); for (int a = 0; a < 3; a++) { double x = q[a] + S.T[3 * i + a]; int k = 0; for (int c = 0; c < NCUT[a]; c++) if (x > CUTS[a][c]) k++; sl[a] = k; } }
    for (int a = 0; a < 3; a++) if (sl[a] < 0 || sl[a] > n - 1 || fabs(sl[a] - jsround(sl[a])) > 1e-6) return 0;
    for (int d = 0; d < 6; d++) {
      const double *v = FACES[d]; int ax = fabs(v[0]) > 0.5 ? 0 : fabs(v[1]) > 0.5 ? 1 : 2, onEnd = v[ax] > 0 ? n - 1 : 0; if (sl[ax] != onEnd) continue;
      double h[3] = {R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]};
      int q = -1; for (int k = 0; k < 6; k++) if (dot(FACES[k], h) > 0.9) q = k; if (q < 0) return 0;
      int cr, cd; { const double *u = FR[d]; int a = u[0] != 0 ? 0 : u[1] != 0 ? 1 : 2; cr = (int)(u[a] > 0 ? sl[a] : n - 1 - sl[a]); }
      { const double *u = FD[d]; int a = u[0] != 0 ? 0 : u[1] != 0 ? 1 : 2; cd = (int)(u[a] > 0 ? sl[a] : n - 1 - sl[a]); }
      FL[d * n * n + cd * n + cr] = 1;
    }
  }
  for (int i = 0; i < 6 * n * n; i++) if (!FL[i]) return 0;
  return 1;
}
static int isSolved(void) {
  i32 col[32]; for (int q = 0; q < NFN; q++) col[q] = -1000;
  double EP = (SHELL & 1) ? 0.02 : 1e-5;
  for (int i = 0; i < N; i++) {
    const double *w = S.W + 3 * HM[i].off;
    for (int k = 0; k < HM[i].nf; k++) {
      const HFace *f = &HM[i].f[k];
      for (int v = 0; v < f->nv; v++) for (int q = 0; q < NFN; q++) if (dot(FNS + 3 * q, w + 3 * v) > FDS[q] + EP) return 0;
      if (f->tag >= 0) {
        double nrm[3]; app(S.R + 9 * i, FNS + 3 * f->tag, nrm);
        int fi = -1; for (int q = 0; q < NFN; q++) if (fabs(nrm[0] - FNS[3 * q]) + fabs(nrm[1] - FNS[3 * q + 1]) + fabs(nrm[2] - FNS[3 * q + 2]) < 1e-4) fi = q;
        if (fi < 0) return 0;
        for (int v = 0; v < f->nv; v++) if (fabs(dot(FNS + 3 * fi, w + 3 * v) - FDS[fi]) > EP) return 0;
        if (!(SHELL & 2)) { if (col[fi] == -1000) col[fi] = f->tag; else if (col[fi] != f->tag) return 0; }
      }
      w += 3 * f->nv;
    }
  }
  return 1;
}

/* ---------- the signature of a state (sigOf of heli-solve-box.js), kept as two 64 bit hashes, and sets of keys ---------- */
typedef struct { u64 a, b; } Key;
static Key sigKey(void) {
  u64 a = 0x9e3779b97f4a7c15ULL, b = 0xc2b2ae3d27d4eb4fULL;
  #define MIX(v) do { u64 x = (u64)(int64_t)(v); a = (a ^ x) * 0x100000001b3ULL; a ^= a >> 29; b = (b + x + 0x632be59bd9b4e019ULL) * 0xff51afd7ed558ccdULL; b ^= b >> 31; } while (0)
  for (int i = 0; i < N; i++) { const double *R = S.R + 9 * i, *T = S.T + 3 * i; for (int k = 0; k < 9; k++) MIX((i32)jsround(R[k] * 8)); for (int k = 0; k < 3; k++) MIX((i32)jsround(T[k] * 64)); }
  return (Key){a, b};
}
typedef struct { Key *k; u32 cap, n; } Set;
static void setInit(Set *s, u32 cap) { s->cap = cap; s->n = 0; s->k = alloc(cap * sizeof(Key)); memset(s->k, 0, cap * sizeof(Key)); }
static int setHas(const Set *s, Key k) { if (!k.a && !k.b) k.a = 1; for (u32 i = (u32)k.a & (s->cap - 1);; i = (i + 1) & (s->cap - 1)) { Key e = s->k[i]; if (!e.a && !e.b) return 0; if (e.a == k.a && e.b == k.b) return 1; } }
static void setAdd(Set *s, Key k) {
  if (!k.a && !k.b) k.a = 1;
  if (s->n * 2 >= s->cap) { Set t; setInit(&t, s->cap * 2); for (u32 i = 0; i < s->cap; i++) if (s->k[i].a || s->k[i].b) setAdd(&t, s->k[i]); *s = t; }
  for (u32 i = (u32)k.a & (s->cap - 1);; i = (i + 1) & (s->cap - 1)) { Key *e = &s->k[i]; if (!e->a && !e->b) { *e = k; s->n++; return; } if (e->a == k.a && e->b == k.b) return; }
}
static Key sub(Key s, u64 x, u64 y) { Key r = {(s.a ^ (x * 0x9fb21c651e98df25ULL + y)) * 0xd6e8feb86659fd93ULL, s.b + (x + 7) * 0xa0761d6478bd642fULL + y * 0xe7037ed1a0b428dbULL}; r.a ^= r.a >> 32; return r; }

/* ---------- loading ---------- */
static double *IN, *OUT; static i32 INPOS;
static double rd(void) { return IN[INPOS++]; }
EXPORT("input") double *input(int n) { brk_ = (u32)&__heap_base; IN = alloc(n * 8); return IN; }
/* puzzle + state, as written by heli-solve-kern.js */
EXPORT("load") void load(void) {
  INPOS = 0;
  NP = (i32)rd(); NA = (i32)rd(); N = (i32)rd(); SURF = (i32)rd(); BOND = (i32)rd(); MIRL = (i32)rd(); NDIM = (i32)rd(); LATPERM = (i32)rd(); NFN = (i32)rd(); SHELL = (i32)rd(); SC = rd();
  PL = alloc(NP * sizeof(Plane)); ANG = alloc(NP * 8);
  for (int p = 0; p < NP; p++) {
    Plane *q = &PL[p]; q->ax = (i32)rd(); q->sg = rd(); q->depth = rd(); q->hasHi = (i32)rd(); q->hi = rd(); q->logical = (i32)rd(); q->slot = (i32)rd(); q->square = (i32)rd();
    for (int d = 0; d < 3; d++) q->axis[d] = rd(); for (int d = 0; d < 3; d++) q->center[d] = rd();
    q->nst = (i32)rd(); q->stops = IN + INPOS; INPOS += q->nst;
  }
  AXES = IN + INPOS; INPOS += 3 * NA; FNS = IN + INPOS; INPOS += 3 * NFN; FDS = IN + INPOS; INPOS += NFN;
  for (int a = 0; a < 3; a++) { NCUT[a] = (i32)rd(); if (BOND == 2) continue; for (int c = 0; c < NCUT[a]; c++) CUTS[a][c] = rd(); }
  HM = alloc(N * sizeof(Home)); NVERT = 0; NHF = 0; MAXFV = 4;
  for (int i = 0; i < N; i++) {
    Home *h = &HM[i]; h->nf = (i32)rd(); h->f = alloc(h->nf * sizeof(HFace)); h->off = NVERT; h->nvert = 0;
    double c[3] = {0, 0, 0}; int cnt = 0;
    for (int f = 0; f < h->nf; f++) {
      HFace *hf = &h->f[f]; hf->tag = (i32)rd(); hf->nv = (i32)rd(); hf->v = IN + INPOS; INPOS += 3 * hf->nv; h->nvert += hf->nv; if (hf->nv > MAXFV) MAXFV = hf->nv; if (hf->tag < 0) NHF++;
      for (int k = 0; k < hf->nv; k++) { c[0] += hf->v[3 * k]; c[1] += hf->v[3 * k + 1]; c[2] += hf->v[3 * k + 2]; cnt++; }
    }
    h->hc[0] = c[0] / cnt; h->hc[1] = c[1] / cnt; h->hc[2] = c[2] / cnt; NVERT += h->nvert;
  }
  newState(&S); MEM = alloc(N * 4);
  for (int i = 0; i < 9 * N; i++) S.R[i] = rd();
  for (int i = 0; i < 3 * N; i++) S.T[i] = rd();
  for (int i = 0; i < 3 * N; i++) S.lg[i] = (i32)rd();
  for (int p = 0; p < NP; p++) ANG[p] = rd();
  CLIP[0] = alloc((4 * MAXFV + 8) * 16); CLIP[1] = alloc((4 * MAXFV + 8) * 16); PRA = alloc(MAXFV * 16); PRB = alloc(MAXFV * 16); ROTPOLY = alloc(MAXFV * 16);
  PAR = alloc(N * 4); PAR2 = alloc(N * 4); ROOTID = alloc(N * 4); MOVED = alloc(N);
  IF = 0; IFOK = 0; haveCache = 0; haveNext = 0; E0.a = E1.a = ECACHE.a = 0; E0.n = E0.cap = E1.n = E1.cap = ECACHE.n = ECACHE.cap = 0;
  if (BOND == 1) {
    IFN = alloc(N * 4); IF = alloc(N * sizeof(IFace *)); IFace *all = alloc(NHF * sizeof(IFace)); int o = 0;
    for (int i = 0; i < N; i++) { IF[i] = all + o; for (int f = 0; f < HM[i].nf; f++) if (HM[i].f[f].tag < 0) o++; }
    IFROT = alloc(NHF * sizeof(IFace)); IFRP = alloc(NVERT * 3 * 8); ixInit(&IXA); ixInit(&IXB);
    ROT = alloc(NHF * sizeof(Flat)); FIX = alloc(NHF * sizeof(Flat)); PAIRCAP = NHF * 16; PAIRS = alloc(PAIRCAP * sizeof(Pair)); PBUFCAP = NVERT * 64; PBUF = alloc(PBUFCAP * 8);
    IFOK = alloc(N); memset(IFOK, 0, N);
  }
  if (BOND == 2) { FFPOS = alloc(N * 12); FFR = alloc(N * 72); FFCEN = alloc(N * 24); FFKIND = alloc(N * 6); FFIN = alloc(N); FFSEEN = alloc(N); FFSTACK = alloc(N * 4); FFFIX = alloc(N * N * 24); FFCROSS = alloc(N * N * 24); }
  FL = alloc(6 * (NDIM > 0 ? NDIM * NDIM : 1));
  for (int i = 0; i < N; i++) refresh(i);
}
EXPORT("apply") int applyOne(int p, double a, int trust) { return apply(p, a, trust); }
EXPORT("latticeOk") int latticeOkX(void) { return latticeOk(); }
EXPORT("isSolved") int isSolvedX(void) { return isSolved(); }
EXPORT("membersOf") int membersOf(int p) { return members(p); }
EXPORT("stateOut") double *stateOut(void) {
  double *o = alloc((15 * N + NP) * 8), *w = o;
  for (int i = 0; i < 9 * N; i++) *w++ = S.R[i];
  for (int i = 0; i < 3 * N; i++) *w++ = S.T[i];
  for (int i = 0; i < 3 * N; i++) *w++ = S.lg[i];
  for (int p = 0; p < NP; p++) *w++ = ANG[p];
  return o;
}

/* ---------- searches ---------- */
typedef struct { i32 p, trust; double a; } Move;
#define MAXDEPTH 8
static Move PATH[MAXDEPTH]; static int DEPTH;
static double T0, MS; static int TRUST, CAP, DIRECT, NRES;
static Set REF, CHECKED, FOUND;
static State SNAP[MAXDEPTH]; static double *ANGS[MAXDEPTH]; static i32 *OFFS[MAXDEPTH], **ORDER;
static int isHome(double a) { double r = __builtin_fmod(__builtin_fmod(a, TAU) + TAU, TAU), x = fabs(r - PI), m = r < x ? r : x, y = TAU - r; if (y < m) m = y; return m < 1e-3; }
static void emit(const Move *mv, int n) { *OUT++ = n; for (int i = 0; i < n; i++) { *OUT++ = mv[i].p; *OUT++ = mv[i].a; *OUT++ = mv[i].trust; } }
static int offs(i32 *r) { int n = 0; for (int p = 0; p < NP; p++) if (!isHome(ANG[p])) r[n++] = p; return n; }
static int rec(int left) {
  i32 *ofs = OFFS[DEPTH]; int no = offs(ofs);
  if (!no) {
    if (!latticeOk()) return 0;
    if (!CAP) return 1;
    Key sg = sigKey(); if (!setHas(&FOUND, sg)) { setAdd(&FOUND, sg); emit(PATH, DEPTH); NRES++; }
    return NRES >= CAP;
  }
  if (left == 0 || js_now() - T0 > MS) return 0;
  if (no > left) return 0;
  int d = DEPTH; copyState(&SNAP[d], &S); memcpy(ANGS[d], ANG, NP * 8);
  Key sg0 = sigKey();
  for (int oi = 0; oi < no; oi++) {
    int p = ofs[oi];
    for (int si = 0; si < PL[p].nst; si++) {
      int ti = ORDER[p][si]; double t = PL[p].stops[ti];
      if (DIRECT && !isHome(t)) continue;
      double dl = normAng(t - ANG[p]); if (fabs(dl) < 1e-6) continue;
      Key pk = sub(sg0, p, 0);
      if (!setHas(&CHECKED, pk)) { setAdd(&CHECKED, pk); if (members(p) < 0) setAdd(&REF, pk); }
      if (setHas(&REF, pk)) continue;
      Key key = sub(sg0, p, 1 + ti); if (setHas(&REF, key)) continue;
      if (!apply(p, dl, TRUST)) { setAdd(&REF, key); continue; }
      PATH[d].p = p; PATH[d].a = dl; PATH[d].trust = TRUST; DEPTH = d + 1;
      if (rec(left - 1)) return 1;
      DEPTH = d;
      copyState(&S, &SNAP[d]); memcpy(ANG, ANGS[d], NP * 8); if (IFOK) memset(IFOK, 0, N);
    }
  }
  return 0;
}
/* result: [found flag / count, paths...]; a path is [length, (plane, angle, trust)...] */
EXPORT("dejumble") double *dejumble(double ms, int trust, int cap) {
  double *res = alloc((2 + (cap ? cap : 1) * (1 + 3 * MAXDEPTH)) * 8); OUT = res + 1;
  T0 = js_now(); MS = ms; TRUST = trust; CAP = cap; NRES = 0; DEPTH = 0;
  for (int d = 0; d < MAXDEPTH; d++) { OFFS[d] = alloc(NP * 4); ANGS[d] = alloc(NP * 8); newState(&SNAP[d]); }
  if (!offs(OFFS[0])) {
    if (latticeOk()) { res[0] = 1; emit(PATH, 0); } else res[0] = 0;
    return res;
  }
  setInit(&REF, 1 << 12); setInit(&CHECKED, 1 << 12); setInit(&FOUND, 256);
  ORDER = alloc(NP * sizeof(i32 *));
  for (int p = 0; p < NP; p++) { ORDER[p] = alloc(PL[p].nst * 4); int k = 0; for (int h = 1; h >= 0; h--) for (int s = 0; s < PL[p].nst; s++) if (isHome(PL[p].stops[s]) == h) ORDER[p][k++] = s; }
  DIRECT = 1;
  for (int d = 1; d <= 4; d++) {
    DEPTH = 0; int ok = rec(d);
    if (ok) goto hit;
    if (js_now() - T0 > MS / 2) break;
  }
  DIRECT = 0; DEPTH = 0;
  for (int d = 1; d <= 6; d++) {
    DEPTH = 0; int ok = rec(d);
    if (ok) goto hit;
    if (js_now() - T0 > MS) break;
  }
  res[0] = CAP ? NRES : 0;
  return res;
hit:
  if (CAP) res[0] = NRES; else { res[0] = 1; emit(PATH, DEPTH); }
  return res;
}
/* breadth-first from the present state with +-90 and 180 degree turns of every plane: [length or -1, (plane, angle)...] */
typedef struct { i32 parent; i32 p; double a; } Node;
EXPORT("bfs") double *bfs(int limit) {
  double *res = alloc(8 * 3 * 4096); OUT = res;
  if (isSolved()) { res[0] = 0; return res; }
  double angs[3] = {PI / 2, -PI / 2, PI};
  Set seen; setInit(&seen, 1 << 12); setAdd(&seen, sigKey());
  int cap = 4096;
  /* the states of the frontier are kept (the 'face' bond cache does not depend on them) */
  struct Fr { double *R, *T; i32 *lg; i32 node; struct Fr *next; };
  Node *nodes = alloc(cap * sizeof(Node)); int nn = 0; nodes[nn++] = (Node){-1, -1, 0};
  struct Fr *first = alloc(sizeof(struct Fr));
  #define KEEP(f) do { (f)->R = alloc(N * 72); (f)->T = alloc(N * 24); (f)->lg = alloc(N * 12); memcpy((f)->R, S.R, N * 72); memcpy((f)->T, S.T, N * 24); memcpy((f)->lg, S.lg, N * 12); (f)->next = 0; } while (0)
  KEEP(first); first->node = 0; double *ang0 = alloc(NP * 8); memcpy(ang0, ANG, NP * 8);
  State work; newState(&work);
  while (first && seen.n < (u32)limit) {
    struct Fr *nf = 0, *nl = 0;
    for (struct Fr *st = first; st; st = st->next) {
      memcpy(S.R, st->R, N * 72); memcpy(S.T, st->T, N * 24); memcpy(S.lg, st->lg, N * 12); for (int i = 0; i < N; i++) refresh(i);
      copyState(&work, &S);
      for (int p = 0; p < NP; p++) for (int ai = 0; ai < 3; ai++) {
        copyState(&S, &work); if (IFOK) memset(IFOK, 0, N);
        if (!apply(p, angs[ai], 0)) continue;
        Key sg = sigKey(); if (setHas(&seen, sg)) continue; setAdd(&seen, sg);
        if (nn >= cap) { Node *g = alloc(cap * 2 * sizeof(Node)); memcpy(g, nodes, cap * sizeof(Node)); nodes = g; cap *= 2; }          /* (the limit is only looked at between two depths) */
        int me = nn++; nodes[me] = (Node){st->node, p, angs[ai]};
        if (isSolved()) {
          int len = 0; for (int q = me; q > 0; q = nodes[q].parent) len++;
          if (len > 4000) __builtin_trap();
          res[0] = len; int k = len - 1; for (int q = me; q > 0; q = nodes[q].parent, k--) { res[1 + 2 * k] = nodes[q].p; res[2 + 2 * k] = nodes[q].a; }
          return res;
        }
        struct Fr *f = alloc(sizeof(struct Fr)); KEEP(f); f->node = me; if (nl) nl->next = f; else nf = f; nl = f;
      }
    }
    first = nf;
  }
  res[0] = -1; return res;
}

/* ---------- two-sided search for cuboids of few cells ('ff' bond): the shortest plan of all, through jumbled states too ----------
   A state = position (in units of SC) and rotation (0..23) of every cell; two states are the same when they look the same (key: a sum over the cells, so equal cells may change places).  Forward from the
   present state, backward from every solved pose, level by level, always the smaller side.  What the engine allows is asked once for every shape (ffProblem, all planes and angles, kept in a table);
   a backward step is tested as the turn that will really be made.  Result: [length or -1, (plane, angle)...], [length, states, shapes] at MSTAT. */
#define MCELLS 32
typedef struct { i32 parent; u8 p, a; signed char s[]; } MNode;
typedef struct { u64 *k; i32 *v; u32 cap, n; } Map;
typedef struct { u8 *nd; i32 n, cap, lo, hi; Map m; } Side;
static double MROT[24][9]; static u8 MTURN[3][4][24]; static u32 *MPAT; static u8 *MKIND; static i32 MSZ, MSTAT[3]; static Map SHAPES;
static u64 mix64(u64 x) { x ^= x >> 30; x *= 0xbf58476d1ce4e5b9ULL; x ^= x >> 27; x *= 0x94d049bb133111ebULL; return x ^ (x >> 31); }
static void mapInit(Map *m, u32 cap) { m->cap = cap; m->n = 0; m->k = alloc(cap * 8); m->v = alloc(cap * 4); memset(m->k, 0, cap * 8); }
static i32 mapGet(const Map *m, u64 k) { if (!k) k = 1; for (u32 i = (u32)k & (m->cap - 1);; i = (i + 1) & (m->cap - 1)) { if (!m->k[i]) return -1; if (m->k[i] == k) return m->v[i]; } }
static void mapPut(Map *m, u64 k, i32 v) {
  if (!k) k = 1;
  if (m->n * 2 >= m->cap) { Map t; mapInit(&t, m->cap * 2); for (u32 i = 0; i < m->cap; i++) if (m->k[i]) mapPut(&t, m->k[i], m->v[i]); *m = t; }
  for (u32 i = (u32)k & (m->cap - 1);; i = (i + 1) & (m->cap - 1)) if (!m->k[i]) { m->k[i] = k; m->v[i] = v; m->n++; return; }
}
static int rotIndex(const double *R) { for (int r = 0; r < 24; r++) { int ok = 1; for (int k = 0; k < 9 && ok; k++) if (fabs(MROT[r][k] - R[k]) > 1e-3) ok = 0; if (ok) return r; } return -1; }
static void meetInit(void) {
  int n = 1; static const double AX[3][3] = {{1,0,0},{0,1,0},{0,0,1}}; double Q[3][9];
  for (int k = 0; k < 9; k++) MROT[0][k] = k % 4 == 0;
  for (int d = 0; d < 3; d++) { rotMat(AX[d], PI / 2, Q[d]); for (int k = 0; k < 9; k++) Q[d][k] = jsround(Q[d][k]); }
  for (int i = 0; i < n; i++) for (int d = 0; d < 3; d++) { double M[9]; mul(Q[d], MROT[i], M); int was = 0; for (int r = 0; r < n && !was; r++) { was = 1; for (int k = 0; k < 9; k++) if (M[k] != MROT[r][k]) was = 0; } if (!was) memcpy(MROT[n++], M, 72); }
  for (int d = 0; d < 3; d++) for (int r = 0; r < 24; r++) { MTURN[d][0][r] = r; for (int q = 1; q < 4; q++) { double M[9]; mul(Q[d], MROT[MTURN[d][q - 1][r]], M); MTURN[d][q][r] = rotIndex(M); } }
  MPAT = alloc(N * 24 * 4); MKIND = alloc(N * 24);
  for (int i = 0; i < N; i++) for (int r = 0; r < 24; r++) {          /* the colours in the six directions; which directions have one */
    u32 pat = 0, kind = 0; for (int f = 0; f < HM[i].nf; f++) { int t = HM[i].f[f].tag; if (t < 0) continue; double v[3]; app(MROT[r], FACES[t], v); int e = dirIdx(v); u32 w = t + 1; for (int k = 0; k < e; k++) w *= 7; pat += w; kind |= 1u << e; }
    MPAT[24 * i + r] = pat; MKIND[24 * i + r] = kind;
  }
  mapInit(&SHAPES, 1 << 12);
}
static u32 cellAt(const signed char *c) { return (u32)(c[0] + 32) | (u32)(c[1] + 32) << 6 | (u32)(c[2] + 32) << 12; }
static u64 lookKey(const signed char *s) { u64 h = 0; for (int i = 0; i < N; i++) h += mix64(((u64)MPAT[24 * i + s[4 * i + 3]] << 18 | cellAt(s + 4 * i)) + 0x9e3779b97f4a7c15ULL); return h; }
static u64 shapeKey(const signed char *s) { u64 h = 0; for (int i = 0; i < N; i++) h += mix64(((u64)MKIND[24 * i + s[4 * i + 3]] << 18 | cellAt(s + 4 * i)) + 0x632be59bd9b4e019ULL); return h; }
static int packState(signed char *o) {
  for (int i = 0; i < N; i++) {
    double q[3]; int r = rotIndex(S.R + 9 * i); if (r < 0) return 0; app(S.R + 9 * i, HM[i].hc, q);
    for (int d = 0; d < 3; d++) { double x = (q[d] + S.T[3 * i + d]) / SC; if (fabs(x - jsround(x)) > 1e-3 || fabs(x) > 30) return 0; o[4 * i + d] = (signed char)jsround(x); } o[4 * i + 3] = (signed char)r;
  }
  return 1;
}
static void unpackState(const signed char *o) { for (int i = 0; i < N; i++) { double q[3]; memcpy(S.R + 9 * i, MROT[(int)o[4 * i + 3]], 72); app(S.R + 9 * i, HM[i].hc, q); for (int d = 0; d < 3; d++) S.T[3 * i + d] = o[4 * i + d] * SC - q[d]; refresh(i); } }
static const double MANG[3] = {PI / 2, PI, -PI / 2};          /* index a: a + 1 quarter turns */
static i32 *MASKS; static i32 NSHAPE, CAPSHAPE;
static void turnCells(const signed char *s, int p, int q, signed char *o);
static const i32 *legalOf(const signed char *s) {          /* per plane the bits of the angles the engine allows in this shape */
  u64 k = shapeKey(s); i32 at = mapGet(&SHAPES, k); if (at >= 0) return MASKS + at * NP;
  if (NSHAPE == CAPSHAPE) { i32 *g = alloc(CAPSHAPE * 2 * NP * 4); memcpy(g, MASKS, NSHAPE * NP * 4); MASKS = g; CAPSHAPE *= 2; }
  unpackState(s); i32 *m = MASKS + NSHAPE * NP;
  for (int p = 0; p < NP; p++) {
    m[p] = 0; int nm = members(p); if (nm <= 0) continue; for (int a = 0; a < 3; a++) if (!ffProblem(&PL[p], nm, MANG[a])) m[p] |= 1 << a;
    for (int a = 0; a < 3 && !(m[p] & 2); a += 2) if (m[p] >> a & 1) { signed char t[4 * MCELLS]; turnCells(s, p, a + 1, t); unpackState(t); nm = members(p); if (nm > 0 && !ffProblem(&PL[p], nm, MANG[a])) m[p] |= 2; unpackState(s); members(p); }          /* a half turn that passes only as two quarter turns is one turn too */
  }
  mapPut(&SHAPES, k, NSHAPE); return MASKS + NSHAPE++ * NP;
}
/* the layer p of s turned by q quarter turns (seen as the plane's own positive turn) */
static void turnCells(const signed char *s, int p, int q, signed char *o) {
  const Plane *pl = &PL[p]; int k = fabs(pl->axis[0]) > 0.5 ? 0 : fabs(pl->axis[1]) > 0.5 ? 1 : 2, u = (k + 1) % 3, v = (k + 2) % 3; if (pl->axis[k] < 0) q = (4 - q) & 3;
  double D = pl->depth / SC, H = pl->hi / SC; memcpy(o, s, 4 * N);
  for (int i = 0; i < N; i++) {
    double x = pl->sg * s[4 * i + pl->ax]; if (x - 1 < D - 1e-3 || (pl->hasHi && x + 1 > H + 1e-3)) continue;
    int a = s[4 * i + u], b = s[4 * i + v]; for (int t = 0; t < q; t++) { int c = a; a = -b; b = c; } o[4 * i + u] = (signed char)a; o[4 * i + v] = (signed char)b; o[4 * i + 3] = (signed char)MTURN[k][q][(int)s[4 * i + 3]];
  }
}
#define MN(sd, i) ((MNode *)((sd)->nd + (u32)(i) * MSZ))
static int addNode(Side *sd, i32 parent, int p, int a, const signed char *s, u64 key) {
  if (sd->n == sd->cap) { u8 *g = alloc((u32)sd->cap * 2 * MSZ); memcpy(g, sd->nd, (u32)sd->n * MSZ); sd->nd = g; sd->cap *= 2; }
  MNode *q = MN(sd, sd->n); q->parent = parent; q->p = p; q->a = a; memcpy(q->s, s, 4 * N); mapPut(&sd->m, key, sd->n); return sd->n++;
}
EXPORT("meetStat") i32 *meetStat(void) { return MSTAT; }
EXPORT("meet") double *meet(int limit) {
  double *res = alloc(8 * 256); res[0] = -1; signed char s0[4 * MCELLS], t[4 * MCELLS]; Side W[2]; MSTAT[0] = MSTAT[1] = MSTAT[2] = 0;
  if (BOND != 2 || N > MCELLS) return res;
  if (isSolved()) { res[0] = 0; return res; }
  meetInit(); if (!packState(s0)) return res;
  MSZ = (6 + 4 * N + 3) & ~3; CAPSHAPE = 1024; NSHAPE = 0; MASKS = alloc(CAPSHAPE * NP * 4);
  for (int d = 0; d < 2; d++) { W[d].cap = 4096; W[d].n = 0; W[d].nd = alloc(W[d].cap * MSZ); mapInit(&W[d].m, 1 << 13); }
  addNode(&W[0], -1, 0, 0, s0, lookKey(s0));
  for (int r = 0; r < 24; r++) {
    for (int i = 0; i < N; i++) { memcpy(S.R + 9 * i, MROT[r], 72); S.T[3 * i] = S.T[3 * i + 1] = S.T[3 * i + 2] = 0; refresh(i); }
    if (isSolved() && packState(t)) { u64 k = lookKey(t); if (mapGet(&W[1].m, k) < 0) addNode(&W[1], -1, 0, 0, t, k); }
  }
  W[0].lo = W[1].lo = 0; W[0].hi = W[0].n; W[1].hi = W[1].n;
  while (W[0].n + W[1].n < limit) {
    int d = W[0].hi - W[0].lo <= W[1].hi - W[1].lo ? 0 : 1; Side *me = &W[d], *ot = &W[1 - d]; if (me->lo == me->hi) { d = 1 - d; me = &W[d]; ot = &W[1 - d]; if (me->lo == me->hi) break; }
    for (int i = me->lo; i < me->hi; i++) {
      memcpy(s0, MN(me, i)->s, 4 * N); i32 lg[128]; if (!d) memcpy(lg, legalOf(s0), NP * 4);
      for (int p = 0; p < NP; p++) for (int a = 0; a < 3; a++) {
        if (!d) { if (!(lg[p] >> a & 1)) continue; turnCells(s0, p, a + 1, t); } else { turnCells(s0, p, 3 - a, t); if (!(legalOf(t)[p] >> a & 1)) continue; }
        u64 k = lookKey(t); if (mapGet(&me->m, k) >= 0) continue;
        int at = addNode(me, i, p, a, t, k), hit = mapGet(&ot->m, k); if (hit < 0) continue;
        int f = d ? hit : at, b = d ? at : hit, len = 0; for (int q = f; MN(&W[0], q)->parent >= 0; q = MN(&W[0], q)->parent) len++;
        int j = len; for (int q = f; MN(&W[0], q)->parent >= 0; q = MN(&W[0], q)->parent) { j--; res[1 + 2 * j] = MN(&W[0], q)->p; res[2 + 2 * j] = MANG[MN(&W[0], q)->a]; }
        for (int q = b; MN(&W[1], q)->parent >= 0; q = MN(&W[1], q)->parent) { res[1 + 2 * len] = MN(&W[1], q)->p; res[2 + 2 * len] = MANG[MN(&W[1], q)->a]; len++; }
        res[0] = len; MSTAT[0] = len; MSTAT[1] = W[0].n + W[1].n; MSTAT[2] = NSHAPE; return res;
      }
    }
    me->lo = me->hi; me->hi = me->n;
  }
  MSTAT[1] = W[0].n + W[1].n; MSTAT[2] = NSHAPE; return res;
}

/* ---------- the breadth-first table of heli-solve-cuboid-core.js (build): state = 2 bytes (slot, rotation) per cell; value = depth * 64 + the move back ----------
   Used by an instance of its own (the bump allocator is not reset between these calls). */
static struct { int n, nm, mask_bits; u32 cap, count, hcap; u8 *keys, *map, *aff; i32 *val, *rot, *inv, *mul; u32 *h; u8 *tmp; } TB;
static u32 tbHash(const u8 *k) {
  int len = 2 * TB.n, i = 0; u64 x = 0x9e3779b97f4a7c15ULL, w;
  for (; i + 8 <= len; i += 8) { __builtin_memcpy(&w, k + i, 8); x = (x ^ w) * 0xff51afd7ed558ccdULL; x ^= x >> 29; }
  for (; i < len; i++) x = (x ^ k[i]) * 0x100000001b3ULL;
  x ^= x >> 31; return (u32)(x * 0xd6e8feb86659fd93ULL >> 32);
}
static u32 tbSlot(const u8 *k) {          /* the hash slot holding k, or the empty one where it goes */
  u32 m = TB.hcap - 1;
  for (u32 s = tbHash(k) & m;; s = (s + 1) & m) {
    u32 e = TB.h[s]; if (!e) return s;
    const u8 *o = TB.keys + (size_t)(e - 1) * 2 * TB.n; int i = 0; while (i < 2 * TB.n && o[i] == k[i]) i++;
    if (i == 2 * TB.n) return s;
  }
}
/* cells, moves, the largest table; returns the buffer for: map[nm][n], aff[nm][n] (bytes) */
EXPORT("tbInit") u8 *tbInit(int n, int nm, int cap) {
  brk_ = (u32)&__heap_base; TB.n = n; TB.nm = nm; TB.cap = cap; TB.count = 0;
  TB.map = alloc(2 * nm * n); TB.aff = TB.map + nm * n; TB.rot = alloc(nm * 4); TB.inv = alloc(nm * 4); TB.mul = alloc(24 * 24 * 4); TB.tmp = alloc(2 * n);
  u32 h = 1024; while (h < (u32)cap * 2) h *= 2; TB.hcap = h; TB.h = alloc(h * 4); memset(TB.h, 0, h * 4);
  TB.val = alloc((cap + 1) * 4); TB.keys = alloc((cap + 1) * 2 * n);
  return TB.map;
}
EXPORT("tbRot") i32 *tbRot(void) { return TB.rot; }
EXPORT("tbInv") i32 *tbInv(void) { return TB.inv; }
EXPORT("tbMul") i32 *tbMul(void) { return TB.mul; }
EXPORT("tbKey") u8 *tbKey(void) { return TB.tmp; }
EXPORT("tbSource") void tbSource(void) {          /* the key in tbKey() is a solved state */
  u32 s = tbSlot(TB.tmp); if (TB.h[s] || TB.count > TB.cap) return;
  memcpy(TB.keys + (size_t)TB.count * 2 * TB.n, TB.tmp, 2 * TB.n); TB.val[TB.count] = 0; TB.h[s] = ++TB.count;
}
/* one state of the search, kept out of line: the browser can then switch to its optimised code while the search runs */
__attribute__((noinline)) static int tbExpand(u32 q, int depth) {
  int n = TB.n;
  for (int mi = 0; mi < TB.nm; mi++) {
    const u8 *s = TB.keys + (size_t)q * 2 * n; u8 *t = TB.keys + (size_t)TB.count * 2 * n;          /* built in the next free entry */
    const u8 *map = TB.map + mi * n, *aff = TB.aff + mi * n; const i32 *mul = TB.mul + 24 * TB.rot[mi];
    for (int i = 0; i < n; i++) { u8 sl = s[2 * i]; if (aff[sl]) { t[2 * i] = map[sl]; t[2 * i + 1] = mul[s[2 * i + 1]]; } else { t[2 * i] = sl; t[2 * i + 1] = s[2 * i + 1]; } }
    u32 h = tbSlot(t); if (TB.h[h]) continue;
    TB.val[TB.count] = (depth + 1) * 64 + TB.inv[mi]; TB.h[h] = ++TB.count;
    if (TB.count >= TB.cap) return 0;
  }
  return 1;
}
/* runs the search from the sources; returns depth * 2 + complete.  The entries are in the order they were met, so the list of entries is the queue. */
EXPORT("tbRun") int tbRun(void) {
  int depth = 0, complete = 1; u32 lo = 0, hi = TB.count;
  while (lo < hi) {
    for (u32 q = lo; q < hi && complete; q++) complete = tbExpand(q, depth);
    if (!complete) break; lo = hi; hi = TB.count; depth++;
  }
  return depth * 2 + complete;
}
EXPORT("tbSize") int tbSize(void) { return TB.count; }
EXPORT("tbGet") int tbGet(void) { u32 s = tbSlot(TB.tmp); return TB.h[s] ? TB.val[TB.h[s] - 1] : -1; }

/* ---------- the bond test of one turn, asked by heli-core.js (bondBroken) in an instance of its own, so that the puzzle stays loaded between the questions ---------- */
static double *BST;
EXPORT("bondState") double *bondState(void) { BST = alloc(N * 12 * 8); return BST; }          /* R (9 N) then T (3 N) of the present state, written by the page */
EXPORT("bondTest") int bondTest(int p, double a) {          /* 1 = the turn holds the body together (and is made here, the next question starts from it) */
  for (int i = 0; i < N; i++) {
    const double *r = BST + 9 * i, *t = BST + 9 * N + 3 * i; int same = 1;
    for (int k = 0; k < 9; k++) if (S.R[9 * i + k] != r[k]) same = 0;
    for (int k = 0; k < 3; k++) if (S.T[3 * i + k] != t[k]) same = 0;
    if (!same) { memcpy(S.R + 9 * i, r, 72); memcpy(S.T + 3 * i, t, 24); refresh(i); }
  }
  return apply(p, a, 0);
}

/* ---------- the 'cloud' bond (clover / curvy cube), cloudBroken of heli-core.js ---------- */
static i32 *FIXEDE; static int nFixed;
#define CD 32          /* cells per axis of the point grid, the cell is 0.2 wide */
static struct { int n, np; i32 *first, *owner, *next, *nextFix, *cnt, *par; double *pts, *W, *st; u8 *moved; i32 head[CD * CD * CD], headFix[CD * CD * CD]; } CL;
EXPORT("cloudInit") i32 *cloudInit(int n, int np) {          /* returns the buffer for the number of points of every piece */
  brk_ = (u32)&__heap_base; CL.n = n; CL.np = np; FIXEDE = 0;
  CL.first = alloc((n + 1) * 4); CL.owner = alloc(np * 4); CL.next = alloc(np * 4); CL.nextFix = alloc(np * 4); CL.cnt = alloc(n * n * 4); CL.par = alloc(n * 4);
  CL.pts = alloc(np * 24); CL.W = alloc(np * 24); CL.st = alloc(n * 12 * 8); CL.moved = alloc(n);
  return CL.first;
}
EXPORT("cloudPoints") double *cloudPoints(void) { return CL.pts; }
EXPORT("cloudState") double *cloudState(void) { return CL.st; }
EXPORT("cloudMoved") u8 *cloudMoved(void) { return CL.moved; }
static int cellOf(const double *q, int *c) { for (int d = 0; d < 3; d++) { c[d] = (int)floor(q[d] / 0.2) + CD / 2; if (c[d] < 1 || c[d] > CD - 2) __builtin_trap(); } return (c[0] * CD + c[1]) * CD + c[2]; }
/* every point of the grid within 0.2 of q: the pieces counted in row me of CL.cnt (only those for which keep is true) */
static void near(const i32 *head, const i32 *next, const double *q, int me, int keep) {
  int c[3]; cellOf(q, c);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++)
    for (int t = head[((c[0] + x) * CD + c[1] + y) * CD + c[2] + z]; t >= 0; t = next[t]) {
      int j = CL.owner[t]; if (keep >= 0 && (j == me || CL.moved[j] != keep)) continue;
      double dx = CL.W[3 * t] - q[0], dy = CL.W[3 * t + 1] - q[1], dz = CL.W[3 * t + 2] - q[2];
      if (dx * dx + dy * dy + dz * dz <= 0.2 * 0.2) CL.cnt[(me < j ? me : j) * CL.n + (me < j ? j : me)]++;
    }
}
static int cloudTest(const double *ax, double th) {
  int n = CL.n; double R[9]; rotMat(ax, th, R); memset(CL.cnt, 0, n * n * 4);
  for (int i = 0; i < n; i++) if (CL.moved[i]) for (int t = CL.first[i]; t < CL.first[i + 1]; t++) { double q[3]; app(R, CL.W + 3 * t, q); near(CL.headFix, CL.nextFix, q, i, -1); }
  for (int i = 0; i < n; i++) CL.par[i] = i;
  for (int k = 0; k < nFixed; k++) { int a = findp(CL.par, FIXEDE[2 * k]), b = findp(CL.par, FIXEDE[2 * k + 1]); CL.par[a] = b; }
  for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) if (CL.cnt[i * n + j] >= 3) { int a = findp(CL.par, i), b = findp(CL.par, j); CL.par[a] = b; }
  int r = findp(CL.par, 0); for (int i = 1; i < n; i++) if (findp(CL.par, i) != r) return 0;
  return 1;
}
/* cloudInit's buffer holds first[i] = the index of the first point of piece i (n + 1 values).  1 = broken */
EXPORT("cloudBroken") int cloudBroken(double x, double y, double z, double a) {
  int n = CL.n; double ax[3] = {x, y, z};
  memset(CL.head, 0xff, sizeof CL.head); memset(CL.headFix, 0xff, sizeof CL.headFix);
  for (int i = 0; i < n; i++) {
    const double *R = CL.st + 9 * i, *T = CL.st + 9 * n + 3 * i;
    for (int t = CL.first[i]; t < CL.first[i + 1]; t++) {
      double *w = CL.W + 3 * t; app(R, CL.pts + 3 * t, w); w[0] += T[0]; w[1] += T[1]; w[2] += T[2];
      CL.owner[t] = i; int c[3], h = cellOf(w, c); CL.next[t] = CL.head[h]; CL.head[h] = t;
      if (!CL.moved[i]) { CL.nextFix[t] = CL.headFix[h]; CL.headFix[h] = t; }
    }
  }
  memset(CL.cnt, 0, n * n * 4);          /* contacts inside the turning group and inside the rest (they stay); every pair is counted from both sides */
  for (int i = 0; i < n; i++) for (int t = CL.first[i]; t < CL.first[i + 1]; t++) near(CL.head, CL.next, CL.W + 3 * t, i, CL.moved[i]);
  /* (kept after the point data; the same size every call) */
  if (!FIXEDE) FIXEDE = alloc(n * n * 8);
  nFixed = 0; for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) if (CL.cnt[i * n + j] >= 6) { FIXEDE[2 * nFixed] = i; FIXEDE[2 * nFixed + 1] = j; nFixed++; }
  double st = ceil(fabs(a) / (15 * PI / 180) - 1e-9); int steps = st > 1 ? (int)st : 1;
  if (!cloudTest(ax, a)) return 1;
  for (int s = 1; s < steps; s++) if (!cloudTest(ax, a * s / steps)) return 1;
  return 0;
}
