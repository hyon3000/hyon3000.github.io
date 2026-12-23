// Kernel of the generic multi-phase solver (phase-core.js): coordinates (labellings of the slots), pruning tables and the depth-first search of one phase.
// Built by kern.py into ../phase-kern.js, as WebAssembly and (wasm2js) as plain JavaScript for browsers without it, so both ways run the same code.  No libc.
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32;
#define EX __attribute__((visibility("default")))
#define MAXC 250
#define MAXT 32
#define MAXM 128
#define MAXL 64
#define MAXD 96
#define MAXV 40
#define MAXK 24
#define MAXN 64
#define MAXP 8

extern u8 __heap_base;
static u32 hp;
static int need(u32 end) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (end <= have) return 1; u32 pg = (end - have + 65535) >> 16; return __builtin_wasm_memory_grow(0, pg + 64) != (unsigned long)-1 || __builtin_wasm_memory_grow(0, pg) != (unsigned long)-1; }
EX void *alloc(u32 n) { u32 p = (hp + 15) & ~15u; if (p + n < p || !need(p + n)) return 0; hp = p + n; return (void *)p; }
EX void reset(void) { hp = ((u32)&__heap_base + 15) & ~15u; }
EX u32 mark(void) { return hp; }
EX void release(u32 p) { hp = p; }
static void fill(u8 *p, int v, u32 n) { __builtin_memset(p, v, n); }
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 16) { ((u32 *)p)[0] = w; ((u32 *)p)[1] = w; ((u32 *)p)[2] = w; ((u32 *)p)[3] = w; p += 16; n -= 16; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }

typedef struct { int n, k; u16 *T; u32 *ha, *hb; int *H; u32 mask; u8 lab[256]; } Coord;
typedef struct { int a, b, nib, max, cut; u32 nb, N; u8 *D; } Table;
// (nested search) View: a coordinate seen through a symmetry: move -> move, contents looked at, their labels, slot -> slot.  Look: a table with two views; bad = the value that means "not reachable" (999: none);
// v0 .. v1 - 1 = the views used here for the first time.  Automaton of the normal words: per state the number of allowed moves, the moves, the same for the last move of the phase, the next state
typedef struct { const Coord *c; const u16 *T; int k; u8 mp[MAXM], ct[256], lb[256], sp[256]; } View;
typedef struct { const u8 *D; const u16 *Ta, *Tb; const u8 *ma, *mb; u32 nb; int a, b, nib, bad, v0, v1; } Look;
typedef struct { int d, nm, nl, nc, nt, un; const u8 *perm; Coord *co[MAXC]; Table tb[MAXT]; u8 lay[MAXM], last[MAXM], w[MAXM], zero[MAXM]; int fn[MAXL + 1]; u8 fol[MAXL + 1][MAXM]; u16 none[MAXM];
  int ng; const u8 *gl; int nv, nk, ns, s0; View *vw[MAXV]; Look lk[MAXK]; u8 *an, *am, *ln, *al; u16 *as; } Phase;

static u32 ZA[65536], ZB[65536]; static int zok;
static void zob(void) { if (zok) return; zok = 1; u32 r = 88172645; for (int i = 0; i < 65536; i++) { r ^= r << 13; r ^= r >> 17; r ^= r << 5; ZA[i] = r; r ^= r << 13; r ^= r >> 17; r ^= r << 5; ZB[i] = r; } }

// perm: nm * d bytes; lay, last, w, zero: nm bytes each (last = 1: the phase may end with this move; zero = 1: a move of the next phase); after: nl * nl bytes, after[a * nl + b] = 1: layer b may follow layer a
EX Phase *phase_new(int d, int nm, int nl, const u8 *perm, const u8 *lay, const u8 *last, const u8 *w, const u8 *zero, const u8 *after) {
  Phase *p = alloc(sizeof(Phase)); if (!p) return 0; fill((u8 *)p, 0, sizeof(Phase)); zob(); p->d = d; p->nm = nm; p->nl = nl; p->perm = perm; p->un = 1;
  for (int m = 0; m < nm; m++) { p->lay[m] = lay[m]; p->last[m] = last[m]; p->w[m] = w[m]; p->zero[m] = zero[m]; if (w[m] != 1) p->un = 0; }
  for (int l = 0; l <= nl; l++) { int n = 0; for (int m = 0; m < nm; m++) if (l == nl || after[l * nl + lay[m]]) p->fol[l][n++] = m; p->fn[l] = n; }
  return p;
}

static inline int look(const Coord *c, u32 a, u32 b) { u32 s = (a ^ (b << 7)) & c->mask; while (c->H[s] >= 0) { int i = c->H[s]; if (c->ha[i] == a && c->hb[i] == b) return i; s = (s + 1) & c->mask; } return -1 - (int)s; }
// all arrangements of the labels (lab[content], 255 = not looked at) under the moves of the phase, numbered in the order of the search (0 = solved), with the transition table.  Returns the index of the coordinate
// or -1 (more than `max` arrangements), -2 (no memory)
EX int coord_new(Phase *p, const u8 *lab, int max) {
  int d = p->d, nm = p->nm, k = 0; static u8 tr[256]; Coord *c = alloc(sizeof(Coord)); if (!c || p->nc >= MAXC - 1) return -2;
  for (int i = 0; i < 256; i++) c->lab[i] = i < d ? lab[i] : 255; for (int i = 0; i < d; i++) if (lab[i] != 255) tr[k++] = i; c->k = k; if (max > 65535) max = 65535;
  u32 m0 = mark(); u16 *T = alloc((u32)max * nm * 2); u32 *ha = alloc((u32)max * 4), *hb = alloc((u32)max * 4); u8 *st = alloc((u32)max * k + 16); int hs = 1024; while (hs < max * 2) hs *= 2; int *H = alloc((u32)hs * 4); if (!T || !ha || !hb || !st || !H) { release(m0); return -2; }
  fill((u8 *)H, 255, (u32)hs * 4); c->ha = ha; c->hb = hb; c->H = H; c->mask = hs - 1; u32 a = 0, b = 0; int n = 1;
  for (int j = 0; j < k; j++) { u32 z = (u32)lab[tr[j]] * 256 + tr[j]; st[j] = tr[j]; a += ZA[z]; b += ZB[z]; } ha[0] = a; hb[0] = b; H[-1 - look(c, a, b)] = 0;
  for (int i = 0; i < n; i++) for (int m = 0; m < nm; m++) {
    const u8 *q = p->perm + m * d, *s = st + i * k; a = 0; b = 0; for (int j = 0; j < k; j++) { u32 z = (u32)lab[tr[j]] * 256 + q[s[j]]; a += ZA[z]; b += ZB[z]; }
    int r = look(c, a, b); if (r < 0) { if (n >= max) { release(m0); return -1; } H[-1 - r] = n; ha[n] = a; hb[n] = b; u8 *o = st + n * k; for (int j = 0; j < k; j++) o[j] = q[s[j]]; r = n++; }
    T[i * nm + m] = r;
  }
  // keep only what is needed: transitions, hashes, a hash table of the right size
  release(m0); T = alloc((u32)n * nm * 2); u32 *a2 = alloc((u32)n * 4), *b2 = alloc((u32)n * 4); for (int i = 0; i < n; i++) a2[i] = ha[i]; for (int i = 0; i < n; i++) b2[i] = hb[i];
  hs = 64; while (hs < n * 2) hs *= 2; H = alloc((u32)hs * 4); if (!H) return -2; fill((u8 *)H, 255, (u32)hs * 4); c->ha = a2; c->hb = b2; c->H = H; c->mask = hs - 1; for (int i = 0; i < n; i++) H[-1 - look(c, a2[i], b2[i])] = i;
  c->T = T; c->n = n; p->co[p->nc] = c; return p->nc++;
}
// more solved states (n contents lists): the goal of the tables made after this = all of them
EX void phase_goals(Phase *p, int n, const u8 *conts) { p->ng = n; p->gl = conts; }
EX int coord_n(Phase *p, int j) { return p->co[j]->n; }
EX u16 *coord_t(Phase *p, int j) { return p->co[j]->T; }
EX int coord_find(Phase *p, int j, const u8 *cont) { const Coord *c = p->co[j]; u32 a = 0, b = 0; for (int i = 0; i < p->d; i++) { int l = c->lab[cont[i]]; if (l != 255) { a += ZA[l * 256 + i]; b += ZB[l * 256 + i]; } } int r = look(c, a, b); return r < 0 ? -1 : r; }

static inline int get(const Table *t, u32 i) { return t->nib ? (t->D[i >> 1] >> ((i & 1) * 4)) & 15 : t->D[i]; }
static inline void put(Table *t, u32 i, int v) { if (t->nib) { u8 *q = t->D + (i >> 1); int s = (i & 1) * 4; *q = (*q & ~(15 << s)) | (v << s); } else t->D[i] = v; }
// Pruning table over the product of the coordinates a and b (b = -1: a alone).  Level 0 = everything the `zero` moves make from the solved arrangement.  A level that would cost more than `work` steps is not
// expanded: whatever is not reached then gets the next number, which is still a lower bound.  nib = 1: four bits an entry (numbers up to 14; 15 = 15 or more, or never reached).  Returns the index or -2 (no memory)
#define SCAN(V, ...) { typedef unsigned long long u64; const u64 one = t->nib ? 0x1111111111111111ull : 0x0101010101010101ull, pat = one * (u32)(V), top = one << (t->nib ? 3 : 7); const u64 *W = (const u64 *)t->D; const int sh = t->nib ? 2 : 3, per = t->nib ? 16 : 8; \
  for (u32 q = 0; q < words; q++) { u64 x = W[q] ^ pat, z = (x - one) & ~x & top; while (z) { u32 i = q * per + (__builtin_ctzll(z) >> sh); z &= z - 1; if (i < t->N && get(t, i) == (V)) __VA_ARGS__ } } }
#define LIST 65536u
#define STEP static __attribute__((noinline))          // functions of their own that are called for every row: a browser runs new WebAssembly in a slow first translation and changes to the fast one only at the next call
// the entries [a, a + n) that have the value v: their places from a on go to ls, returns how many
STEP u32 grab(const u8 *D, const int nib, const u32 a, const u32 n, const u32 v, u16 *ls) {
  typedef unsigned long long u64; const u64 *W = (const u64 *)D, one = nib ? 0x1111111111111111ull : 0x0101010101010101ull, low = one * (nib ? 7 : 127), pat = one * v; const int p = nib ? 4 : 3, b = nib ? 2 : 3; const u32 e = a + n - 1, q1 = e >> p, m = (1 << p) - 1; u32 c = 0;
  for (u32 q = a >> p; q <= q1; q++) { const u64 x = W[q] ^ pat; u64 z = ~(((x & low) + low) | x | low); if (!z) continue; if (q == a >> p) z &= ~0ull << ((a & m) << b); if (q == q1) z &= ~0ull >> ((m - (e & m)) << b); const u32 y = (q << p) - a; for (; z; z &= z - 1) ls[c++] = y + (u32)(__builtin_ctzll(z) >> b); } return c;
}
// one row of a level: the entries ls[0 .. n) of the row are expanded with every move, new entries get v.  Without branches: whether an entry is new cannot be predicted.  The table's address is a variable of its own here (as a field of
// the table it would be read again after every write)
STEP u32 row4(u8 *const D, const u16 *ra, const u16 *o, const u16 *const ls, const u32 n, const int nm, const u32 rn, const u32 v) {
  u32 c = 0; const u32 x = 15 ^ v; for (int m = 0; m < nm; m++, o += rn) { const u32 y = ra[m] * rn; for (u32 k = 0; k < n; k++) { const u32 j = y + o[ls[k]], s = (j & 1) * 4; u8 *const q = D + (j >> 1); const u32 w = *q, h = (((w >> s) & 15) + 1) >> 4; *q = w ^ ((x & (0 - h)) << s); c += h; } } return c;
}
STEP u32 row8(u8 *const D, const u16 *ra, const u16 *o, const u16 *const ls, const u32 n, const int nm, const u32 rn, const u32 v) {
  u32 c = 0; for (int m = 0; m < nm; m++, o += rn) { u8 *const q = D + ra[m] * rn; for (u32 k = 0; k < n; k++) { const u32 j = o[ls[k]]; if (q[j] == 255) { q[j] = v; c++; } } } return c;
}
// backwards: the entries ls[0 .. n) of the row that starts at r0 are still open; those with a neighbour of level l get l + 1 (the moves are closed under inverses)
STEP u32 back4(u8 *const D, const int nib, const u16 *ra, const u16 *o, u16 *const ls, u32 n, const int nm, const u32 rn, const u32 l, const u32 r0) {
  const u32 n0 = n; for (int m = 0; m < nm && n; m++, o += rn) {
    const u32 y = ra[m] * rn; u32 h = 0; for (u32 k = 0; k < n; k++) { const u32 x = ls[k], j = y + o[x], w = nib ? (D[j >> 1] >> ((j & 1) * 4)) & 15 : D[j]; ls[h] = x; if (w != l) h++; else { const u32 i = r0 + x; if (nib) D[i >> 1] ^= (15 ^ (l + 1)) << ((i & 1) * 4); else D[i] = l + 1; } } n = h;
  } return n0 - n;
}
// The big levels are done row by row (row = all entries with one number of a) and move by move: all targets of a move then lie in one other row, so only two rows of the table are in use at a time (they fit into the cache), and
// the transitions of b are read in order from a copy sorted by moves
EX int table_new(Phase *p, int a, int b, int nib, double work) {
  if (p->nt >= MAXT) return -2; Table *t = &p->tb[p->nt]; const int nm = p->nm; const u32 nb = b >= 0 ? p->co[b]->n : 1, N = (u32)p->co[a]->n * nb; const u16 *TA = p->co[a]->T, *TB = b >= 0 ? p->co[b]->T : p->none;
  if (!p->un) nib = 0; t->a = a; t->b = b; t->nb = nb; t->N = N; t->nib = nib; t->cut = 0; t->max = 0; u32 bytes = nib ? (N + 1) / 2 : N, words = (bytes + 7) / 8; t->D = alloc(words * 8); if (!t->D) return -2; fill(t->D, 255, words * 8);
  const int UN = nib ? 15 : 255; u8 zm[MAXM]; int nz = 0; for (int m = 0; m < nm; m++) if (p->zero[m]) zm[nz++] = m;
  u32 cnt = 1, all = 0; put(t, 0, UN - 2); for (int g = 0; g < p->ng; g++) { const int x = coord_find(p, a, p->gl + g * p->d), y = b >= 0 ? coord_find(p, b, p->gl + g * p->d) : 0; if (x >= 0 && y >= 0 && get(t, (u32)x * nb + y) == UN) { put(t, (u32)x * nb + y, UN - 2); cnt++; } }          // (all solved states: phase_goals)
           // closure: UN - 2 = to be expanded now, UN - 1 = next round, 0 = done
  if (nz) while (cnt) { cnt = 0; SCAN(UN - 2, { u32 xa = i / nb, xb = i - xa * nb; const u16 *ra = TA + xa * nm, *rb = b >= 0 ? TB + xb * nm : TB; for (int e = 0; e < nz; e++) { u32 j = ra[zm[e]] * nb + rb[zm[e]]; if (get(t, j) == UN) { put(t, j, UN - 1); cnt++; } } put(t, i, 0); all++; }) SCAN(UN - 1, { put(t, i, UN - 2); }) }
  else { SCAN(UN - 2, { put(t, i, 0); }) all = cnt; }
  u32 left = N - all; cnt = all; double cost = 0;
  if (p->un) {
    const u32 m0 = mark(), rn = b >= 0 ? nb : N; const u16 *TR = b >= 0 ? TA : p->none, *TL = b >= 0 ? TB : TA; u16 *tm = alloc(rn * nm * 2), *ls = alloc(rn * 2 + 2); u32 *li = alloc(LIST * 8), *lo = li + LIST, nl = LIST + 1; if (!tm || !ls || !li) { release(m0); return -2; }          // (one coordinate alone: one row)
    for (int m = 0; m < nm; m++) { u16 *o = tm + (u32)m * rn; const u16 *q = TL + m; for (u32 x = 0; x < rn; x++, q += nm) o[x] = *q; }
    if (all <= LIST) { nl = 0; SCAN(0, { li[nl++] = i; }) }          // small levels: their entries are kept in a list, the table is not searched for them
    for (int l = 0; cnt && left && l < UN - 1; l++) {
      double fw = (double)cnt * nm, bw = (double)left * nm * 0.6; t->max = l; if (cost + (fw < bw ? fw : bw) > work && l > 0) { SCAN(UN, { put(t, i, l + 1); }) t->max = l + 1; t->cut = 1; release(m0); return p->nt++; }
      cnt = 0; const int f = fw <= bw; cost += f ? fw : bw;
      if (f && nl <= LIST) {
        u32 c = 0; for (u32 e = 0; e < nl; e++) { const u32 i = li[e], y = i / rn, x = i - y * rn; const u16 *ra = TR + y * nm; for (int m = 0; m < nm; m++) { const u32 j = ra[m] * rn + tm[(u32)m * rn + x]; if (get(t, j) == UN) { put(t, j, l + 1); if (c < LIST) lo[c] = j; c++; } } }
        u32 *x = li; li = lo; lo = x; nl = cnt = c; left -= cnt; if (cnt) t->max = l + 1; continue;          // (more than LIST: from the next level on the table is searched)
      }
      nl = LIST + 1;
      for (u32 r = 0, r0 = 0; r0 < N; r++, r0 += rn) {
        const u32 n = grab(t->D, nib, r0, rn, f ? l : UN, ls); if (!n) continue; const u16 *ra = TR + r * nm;
        cnt += !f ? back4(t->D, nib, ra, tm, ls, n, nm, rn, l, r0) : nib ? row4(t->D, ra, tm, ls, n, nm, rn, l + 1) : row8(t->D, ra, tm, ls, n, nm, rn, l + 1);
      }
      left -= cnt; if (cnt) t->max = l + 1;
    }
    release(m0);
  } else for (int l = 0, idle = 0; idle < 64 && l < 200; l++) {          // moves of different cost
    cnt = 0; SCAN(l, { cnt++; u32 xa = i / nb, xb = i - xa * nb; const u16 *ra = TA + xa * nm, *rb = b >= 0 ? TB + xb * nm : TB; for (int m = 0; m < nm; m++) { u32 j = ra[m] * nb + rb[m]; if (get(t, j) > l + p->w[m]) put(t, j, l + p->w[m]); } }) if (cnt) { idle = 0; t->max = l; cost += (double)cnt * nm; } else idle++;
    if (cost > work) { SCAN(UN, { put(t, i, l + 1); }) t->cut = 1; break; }          // (what is waiting with a bigger number keeps it: it may be too big by the cost of a shorter way, so cap it)
  }
  if (!p->un && t->cut) { int cap = t->max + 1; for (u32 i = 0; i < N; i++) if (t->D[i] > cap) t->D[i] = cap; }
  return p->nt++;
}
EX int table_info(Phase *p, int t, int what) { Table *q = &p->tb[t]; return what == 0 ? (int)q->N : what == 1 ? q->max : what == 2 ? q->cut : what == 3 ? (int)q->nb : q->nib; }
EX int table_get(Phase *p, int t, u32 i) { return get(&p->tb[t], i); }
// value of the state cont in this phase: the largest table value (x: the coordinates are left there), -1 = not reachable; sum[0] = sum of the table values
EX int phase_eval(Phase *p, const u8 *cont, u32 *x, int *sum) {
  for (int j = 0; j < p->nc; j++) { int v = coord_find(p, j, cont); if (v < 0) return -1; x[j] = v; } int h = 0, s = 0;
  for (int k = 0; k < p->nt; k++) { Table *t = &p->tb[k]; int v = get(t, x[t->a] * t->nb + (t->b >= 0 ? x[t->b] : 0)); if (v == (t->nib ? 15 : 255) && !t->cut && t->max < (t->nib ? 14 : 199)) return -1; if (v > h) h = v; s += v; } *sum = s; return h;
}

// ---- search: every way of exactly `rem` turns, one after the other (own stack, so it can stop and go on)
typedef struct { u32 x[MAXC]; int n, i, rem; u8 mv[MAXM]; } Lev;
static Lev LV[MAXD]; static int sp, slen; static Phase *sph; static u8 path[MAXD]; static double nodes;
static inline void expand(const Phase *p, Lev *v, int prev) {
  const int nm = p->nm; int n = p->fn[prev]; const u8 *li = p->fol[prev]; u8 *o = v->mv; const int r = v->rem - 1;
  for (int k = 0; k < p->nt && n; k++) {
    const Table *t = &p->tb[k]; const u16 *ra = p->co[t->a]->T + v->x[t->a] * nm, *rb = t->b >= 0 ? p->co[t->b]->T + v->x[t->b] * nm : p->none; const u32 nb = t->nb; const u8 *D = t->D; int c = 0;
    if (p->un) { if (t->nib) for (int e = 0; e < n; e++) { int m = li[e]; u32 j = ra[m] * nb + rb[m]; o[c] = m; c += ((D[j >> 1] >> ((j & 1) * 4)) & 15) <= r; } else for (int e = 0; e < n; e++) { int m = li[e]; u32 j = ra[m] * nb + rb[m]; o[c] = m; c += D[j] <= r; } }
    else for (int e = 0; e < n; e++) { int m = li[e]; u32 j = ra[m] * nb + rb[m]; o[c] = m; c += D[j] <= v->rem - p->w[m]; }
    n = c; li = o;
  }
  v->n = n; v->i = 0;
}
EX void s_start(Phase *p, const u32 *x, int rem, int prev) { sph = p; Lev *v = LV; for (int j = 0; j < p->nc; j++) v->x[j] = x[j]; v->rem = rem; sp = 0; expand(p, v, prev < 0 ? p->nl : prev); }
// 0 = all done, 1 = a solution (s_len, s_path), 2 = `budget` nodes used, call again
EX int s_run(int budget) {
  const Phase *p = sph; const int nm = p->nm, nc = p->nc;
  while (sp >= 0) {
    Lev *v = &LV[sp]; if (v->i >= v->n) { sp--; continue; } const int m = v->mv[v->i++], r = v->rem - p->w[m]; path[sp] = m;
    if (r == 0) { if (!p->last[m]) continue; slen = sp + 1; return 1; }
    if (sp >= MAXD - 2) continue; Lev *u = v + 1; for (int j = 0; j < nc; j++) u->x[j] = p->co[j]->T[v->x[j] * nm + m]; u->rem = r; sp++; expand(p, u, p->lay[m]); nodes++; if (--budget <= 0) return 2;
  }
  return 0;
}
EX int s_len(void) { return slen; }
EX u8 *s_path(void) { return path; }
EX double s_nodes(void) { double n = nodes; nodes = 0; return n; }
EX void init(void) { reset(); zob(); }

// ---- normal words: an automaton that lets only words through whose every part of up to q turns is the first (shortest, then alphabetical) word of its element; the moves that may end the phase come first in the
// alphabet, so turns that commute wander into the next phase.  Made by a breadth-first search in the group of the phase (about maxEl elements); equal states are merged.  Returns the number of states (0: no memory)
EX int auto_new(Phase *p, int qmax, int maxEl) {
  const int d = p->d, nm = p->nm; if (p->ns) return p->ns; u8 rk[MAXM]; int k = 0; for (int m = 0; m < nm; m++) if (p->last[m]) rk[k++] = m; for (int m = 0; m < nm; m++) if (!p->last[m]) rk[k++] = m;
  u8 *an, *ln, *am, *al; u16 *as;
  if (!p->un || maxEl < 64) {          // turns of different cost: only the rule for neighbours (fol)
    const int nc = p->nl + 1; an = alloc(nc); ln = alloc(nc); am = alloc(nc * nm); al = alloc(nc * nm); as = alloc(nc * nm * 2); if (!as) return 0;
    for (int s = 0; s < nc; s++) { int c = 0; an[s] = p->fn[s]; for (int e = 0; e < p->fn[s]; e++) { int m = p->fol[s][e]; am[s * nm + e] = m; if (p->last[m]) al[s * nm + c++] = m; } ln[s] = c; for (int m = 0; m < nm; m++) as[s * nm + m] = p->lay[m]; }
    p->an = an; p->ln = ln; p->am = am; p->al = al; p->as = as; p->s0 = p->nl; return p->ns = nc;
  }
  const u32 m0 = mark(); int hs = 1024; while (hs < maxEl * 4) hs *= 2; const u32 mask = hs - 1; u8 *PS = alloc((u32)maxEl * d), t[256]; int *ext = alloc((u32)maxEl * nm * 4), *suf = alloc(maxEl * 4), *kv = alloc(hs * 4); u32 *ha = alloc(hs * 4), *hb = alloc(hs * 4);
  int *cl = alloc(maxEl * 4), *cn = alloc(maxEl * 4), *fs = alloc(maxEl * 4); if (!fs) { release(m0); return 0; }
  fill((u8 *)hb, 0, hs * 4); u32 a = 0, b = 0; for (int i = 0; i < d; i++) { PS[i] = i; a += ZA[i * 257]; b += ZB[i * 257]; } b |= 1; ha[a & mask] = a; hb[a & mask] = b;          // (hb = 0: free)
  int nr = 1, lo = 0, hi = 1, tot = 1, fin = 0; suf[0] = 0; double grow = nm;          // the words of length n - 1 are lo .. hi - 1 (in alphabetical order); suf = the word without its first turn; ext = the word one turn longer (-1: not normal)
  for (int n = 1; !fin && lo < hi; n++) {
    if (n >= qmax || nr + (hi - lo) * grow > maxEl) fin = 1;          // the last length: the first turn is forgotten
    for (int w = lo; w < hi; w++) { const u8 *x = PS + (u32)w * d; const int s = suf[w];
      for (int e = 0; e < nm; e++) { const int m = rk[e]; int *o = &ext[w * nm + m]; const int sx = n > 1 ? ext[s * nm + m] : 0; if (sx < 0) { *o = -1; continue; }
        const u8 *q = p->perm + m * d; a = 0; b = 0; for (int i = 0; i < d; i++) { u8 y = q[x[i]]; t[i] = y; a += ZA[i * 256 + y]; b += ZB[i * 256 + y]; } b |= 1; u32 h = a & mask; while (hb[h] && (ha[h] != a || hb[h] != b)) h = (h + 1) & mask;
        if (hb[h]) { *o = -1; continue; } if (tot < hs - hs / 4) { ha[h] = a; hb[h] = b; tot++; }
        if (fin) *o = sx; else { if (nr >= maxEl) { release(m0); return 0; } u8 *y = PS + (u32)nr * d; for (int i = 0; i < d; i++) y[i] = t[i]; suf[nr] = sx; *o = nr++; }
      } }
    if (!fin) { if (n > 1) grow = (double)(nr - hi) / (hi - lo); lo = hi; hi = nr; }
  }
  // states that allow the same words become one
  int nc = 1; for (int i = 0; i < nr; i++) cl[i] = 0;
  for (int round = 0; round < 60; round++) {
    fill((u8 *)hb, 0, hs * 4); k = 0;
    for (int i = 0; i < nr; i++) {
      a = 2166136261u + cl[i]; b = cl[i] * 2654435761u + 99; for (int m = 0; m < nm; m++) { u32 v = ext[i * nm + m] < 0 ? 0 : cl[ext[i * nm + m]] + 1; a = (a ^ v) * 16777619u; a ^= a >> 15; b = (b + v) * 2246822519u; b ^= b >> 13; } b |= 1;
      u32 h = a & mask; while (hb[h] && (ha[h] != a || hb[h] != b)) h = (h + 1) & mask; if (!hb[h]) { ha[h] = a; hb[h] = b; kv[h] = k; fs[k++] = i; } cn[i] = kv[h];
    }
    int *z = cl; cl = cn; cn = z; if (k == nc) break; nc = k;
  }
  if (nc > 65000) { release(m0); return 0; }
  an = alloc(nc); ln = alloc(nc); am = alloc(nc * nm); al = alloc(nc * nm); as = alloc(nc * nm * 2); if (!as) { release(m0); return 0; }
  for (int c = 0; c < nc; c++) { int i = fs[c], x = 0, y = 0; for (int e = 0; e < nm; e++) { int m = rk[e], v = ext[i * nm + m]; as[c * nm + m] = v < 0 ? 0 : cl[v]; if (v < 0) continue; am[c * nm + x++] = m; if (p->last[m]) al[c * nm + y++] = m; } an[c] = x; ln[c] = y; }
  p->s0 = cl[0]; release(m0); u8 *r; r = alloc(nc); memcpy(r, an, nc); p->an = r; r = alloc(nc); memcpy(r, ln, nc); p->ln = r; r = alloc(nc * nm); memcpy(r, am, nc * nm); p->am = r; r = alloc(nc * nm); memcpy(r, al, nc * nm); p->al = r; r = alloc(nc * nm * 2); memcpy(r, as, nc * nm * 2); p->as = (u16 *)r;
  return p->ns = nc;
}

// ---- all phases nested in one search, bounded by the total length
// a coordinate seen through a symmetry (mp: move of the phase -> move of the phase, sp: slot -> slot): the arrangement that the state has in the frame of the symmetry
static u16 zero16[MAXM];
EX int view_new(Phase *p, int j, const u8 *mp, const u8 *sp) {
  if (p->nv >= MAXV) return -1; View *v = alloc(sizeof(View)); if (!v) return -2; v->k = 0; v->c = 0; v->T = zero16; for (int m = 0; m < p->nm; m++) v->mp[m] = mp ? mp[m] : m;
  if (j >= 0) { const Coord *c = p->co[j]; u8 bk[256]; v->c = c; v->T = c->T; for (int i = 0; i < p->d; i++) { v->sp[i] = sp[i]; bk[sp[i]] = i; } for (int i = 0; i < p->d; i++) if (c->lab[i] != 255) { v->ct[v->k] = bk[i]; v->lb[v->k++] = c->lab[i]; } }
  p->vw[p->nv] = v; return p->nv++;
}
// a table looked at with the views a and b (-1: a table of one coordinate).  The looks are asked in this order
EX int look_new(Phase *p, int t, int a, int b) {
  if (p->nk >= MAXK) return -1; if (b < 0 && (b = view_new(p, -1, 0, 0)) < 0) return b;
  Look *l = &p->lk[p->nk]; const Table *q = &p->tb[t]; l->D = q->D; l->nb = q->nb; l->nib = q->nib; l->a = a; l->b = b; l->Ta = p->vw[a]->T; l->Tb = p->vw[b]->T; l->ma = p->vw[a]->mp; l->mb = p->vw[b]->mp; l->bad = !q->cut && q->max < (q->nib ? 14 : 199) ? (q->nib ? 15 : 255) : 999;
  return p->nk++;
}
typedef struct { u16 x[MAXV]; u16 st; u8 n, i, rem, mv[MAXM]; } NLev;
typedef struct { Phase *p; int g, L, sp, pv, flag, res, exact; u16 x0[MAXV]; u8 vf[MAXV], path[MAXN]; NLev lv[MAXN]; u8 pos[MAXN + 1][256]; } Act;          // one phase of the running search: g = turns before it, L = its length now, vf = views in the order of their first use, pos = slot of every content (levels up to pv are valid)
static Act AC[MAXP]; static int np, ap, kl, TL, EL, par; static double ends;
// what a table may say when r turns are left: r in the exact search.  Smaller values = a quick search that only follows ways that come closer to the goal faster than they must: it misses the shortest answers, but it finds
// good ones many times sooner (n_quick: r * num / den + add / den, never more than r; num = 0: exact)
static u8 LM[256]; static int lmok;
EX void n_quick(int num, int den, int add) { for (int r = 0; r < 256; r++) { int v = num ? (r * num + add) / den : r; LM[r] = v < r ? v : r; } lmok = 1; }
// the phases of the search: res = turns kept for the phases behind it (the level E of the search allows the phases 0 .. i together E - res(i) turns); exact = 1: the tables of this phase give the length itself, so only the total counts
EX int n_phase(int i, Phase *p, int res, int exact) {
  if (i >= MAXP || !p->ns || !p->nk) return -1; Act *a = &AC[i]; a->p = p; a->res = res; a->exact = exact; np = i + 1; kl = 0; for (int j = 0; j < np; j++) if (!AC[j].exact) kl = j;
  u8 done[MAXV]; int c = 0; for (int v = 0; v < MAXV; v++) done[v] = 0; for (int k = 0; k < p->nk; k++) { Look *l = &p->lk[k]; l->v0 = c; if (!done[l->a]) { done[l->a] = 1; a->vf[c++] = l->a; } if (!done[l->b]) { done[l->b] = 1; a->vf[c++] = l->b; } l->v1 = c; } return c;
}
static inline int nget(const Look *l, u32 j) { return l->nib ? (l->D[j >> 1] >> ((j & 1) * 4)) & 15 : l->D[j]; }
static int limitOf(int i, int g) { const Act *a = &AC[i]; int t = TL - g; if (!a->exact && EL - a->res - g < t) t = EL - a->res - g; return t < MAXN - 1 ? t : MAXN - 1; }
// the phase i starts with the contents ps after g turns: views, lower bound; 0 = nothing to be found below the limits
static int enter(int i, const u8 *ps, int g, int flag) {
  Act *a = &AC[i]; const Phase *p = a->p; const int lim = limitOf(i, g); int h = 0; if (lim < 0 || (!flag && i == kl && EL - a->res > TL)) return 0;          // (all of this was done at the level before)
  for (int k = 0; k < p->nk; k++) {
    const Look *l = &p->lk[k]; for (int q = l->v0; q < l->v1; q++) { const View *v = p->vw[a->vf[q]]; int r = 0; if (v->c) { u32 A = 0, B = 0; for (int j = 0; j < v->k; j++) { u32 z = v->lb[j] * 256 + v->sp[ps[v->ct[j]]]; A += ZA[z]; B += ZB[z]; } r = look(v->c, A, B); if (r < 0) return 0; } a->x0[a->vf[q]] = r; }
    const int w = nget(l, (u32)a->x0[l->a] * l->nb + a->x0[l->b]); if (w > lim || w == l->bad) return 0; if (w > h) h = w;
  }
  if (!flag && i == kl) h = lim;          // only the longest: the shorter ones were done at the level before
  a->g = g; a->L = h - 1; a->sp = -1; a->pv = 0; a->flag = flag; for (int c = 0; c < p->d; c++) a->pos[0][c] = ps[c]; ap = i; return 1;
}
static inline void nexpand(const Phase *p, const u8 *vf, NLev *v, const NLev *w, int m) {          // w = 0: the root of a length (the coordinates are there)
  const int nm = p->nm, r = v->rem - 1, th = LM[r]; const u8 *li = (r ? p->am : p->al) + v->st * nm; int n = (r ? p->an : p->ln)[v->st]; u8 *o = v->mv;
  for (int k = 0; k < p->nk && n; k++) {
    const Look *t = &p->lk[k]; if (w) for (int q = t->v0; q < t->v1; q++) { const int y = vf[q]; const View *z = p->vw[y]; v->x[y] = z->T[w->x[y] * nm + z->mp[m]]; }
    const u16 *ra = t->Ta + v->x[t->a] * nm, *rb = t->Tb + v->x[t->b] * nm; const u8 *ma = t->ma, *mb = t->mb, *D = t->D; const u32 nb = t->nb; int c = 0;
    if (t->nib) for (int e = 0; e < n; e++) { const int q = li[e]; const u32 j = ra[ma[q]] * nb + rb[mb[q]]; o[c] = q; c += ((D[j >> 1] >> ((j & 1) * 4)) & 15) <= th; }
    else for (int e = 0; e < n; e++) { const int q = li[e]; const u32 j = ra[ma[q]] * nb + rb[mb[q]]; o[c] = q; c += D[j] <= th; }
    n = c; li = o;
  }
  v->n = n; v->i = 0;
}
// a start (ps: slot of every content, g turns already made, parity of the number of turns still to do: 0, 1 or -1 = any) at the level E with totals up to limit.  1 = there is something to do: call n_run
EX int n_start(const u8 *ps, int g, int parity, int E, int limit) { if (!lmok) n_quick(0, 1, 0); EL = E; TL = limit; par = parity < 0 ? -1 : (parity + g) & 1; ap = 0; return enter(0, ps, g, 0); }
EX void n_limit(int limit) { TL = limit; }
// 0 = this start is done at this level, 1 = solved (n_path), 2 = `budget` nodes used, call again
EX int n_run(int budget) {
  for (;;) {
    Act *a = &AC[ap]; const Phase *p = a->p;
    if (a->sp < 0) {
      const int L = ++a->L; if (L > limitOf(ap, a->g)) { if (!ap) return 0; ap--; continue; }
      if (ap == np - 1 && par >= 0 && ((a->g + L) & 1) != par) continue;
      if (L) { NLev *v = a->lv; for (int j = 0; j < p->nv; j++) v->x[j] = a->x0[j]; v->rem = L; v->st = p->s0; nexpand(p, a->vf, v, 0, 0); a->sp = 0; nodes++; if (--budget <= 0) return 2; continue; }
    } else {
      if (a->g + a->L > TL) { a->sp = -1; a->L = MAXN; continue; }          // (a shorter answer was found in the meantime)
      NLev *v = &a->lv[a->sp]; if (v->i >= v->n) { a->sp--; continue; } const int m = v->mv[v->i++]; a->path[a->sp] = m; if (a->pv > a->sp) a->pv = a->sp;
      if (v->rem > 1) { NLev *u = v + 1; u->rem = v->rem - 1; u->st = p->as[v->st * p->nm + m]; a->sp++; nexpand(p, a->vf, u, v, m); nodes++; if (--budget <= 0) return 2; continue; }
    }
    // the end of this phase
    if (ap == np - 1) return 1;
    const int L = a->L, g = a->g + L, d = p->d; for (int s = a->pv; s < L; s++) { const u8 *q = p->perm + a->path[s] * d, *x = a->pos[s]; u8 *y = a->pos[s + 1]; for (int c = 0; c < d; c++) y[c] = q[x[c]]; } a->pv = L; ends++;
    enter(ap + 1, a->pos[L], g, a->flag || g == EL - a->res); if (--budget <= 0) return 2;
  }
}
// the word of the solution: phase after phase the length, then the moves (numbers of the phase); returns the total
EX int n_path(u8 *o) { int t = 0; for (int i = 0; i < np; i++) { const Act *a = &AC[i]; *o++ = a->L; for (int k = 0; k < a->L; k++) *o++ = a->path[k]; t += a->L; } return t; }
EX double n_ends(void) { double e = ends; ends = 0; return e; }

// ---- one phase alone, with the looks chosen for every state: a look = a table with its own root coordinates and its own frame register r.  rm[r * nm + m] = the move of the frame that is the move m of the puzzle,
// rn[r * nm + m] = the register after it (it changes only where a turn of the other half is the same turn plus a turn of the whole puzzle)
typedef struct { const u8 *D; const u16 *Ta, *Tb; u32 nb; int nib; } XLook;
typedef struct { u16 a[MAXK], b[MAXK], st; u8 r[MAXK], n, i, rem, mv[MAXM]; } XLev;
static XLook XL[MAXK]; static XLev XV[MAXN]; static int xk, xs; static const u8 *xrm, *xrn; static Phase *xp;
EX void x_reset(Phase *p, const u8 *rm, const u8 *rn) { xp = p; xrm = rm; xrn = rn; xk = 0; }
EX int x_look(int t, int a, int b, int r) { if (xk >= MAXK) return -1; const Table *q = &xp->tb[t]; XLook *l = &XL[xk]; l->D = q->D; l->nb = q->nb; l->nib = q->nib; l->Ta = xp->co[q->a]->T; l->Tb = q->b >= 0 ? xp->co[q->b]->T : zero16; XV[0].a[xk] = a; XV[0].b[xk] = q->b >= 0 ? b : 0; XV[0].r[xk] = r; return ++xk; }
static inline void xexpand(XLev *v, const XLev *w, int m) {
  const Phase *p = xp; const int nm = p->nm, r = v->rem - 1; const u8 *li = (r ? p->am : p->al) + v->st * nm; int n = (r ? p->an : p->ln)[v->st]; u8 *o = v->mv;
  for (int k = 0; k < xk && n; k++) {
    const XLook *t = &XL[k]; if (w) { const int i = w->r[k] * nm + m, z = xrm[i]; v->a[k] = t->Ta[w->a[k] * nm + z]; v->b[k] = t->Tb == zero16 ? 0 : t->Tb[w->b[k] * nm + z]; v->r[k] = xrn[i]; }
    const u16 *ra = t->Ta + v->a[k] * nm, *rb = t->Tb + v->b[k] * nm; const u8 *mp = xrm + v->r[k] * nm, *D = t->D; const u32 nb = t->nb; int c = 0;
    if (t->nib) for (int e = 0; e < n; e++) { const int q = li[e], z = mp[q]; const u32 j = ra[z] * nb + rb[z]; o[c] = q; c += ((D[j >> 1] >> ((j & 1) * 4)) & 15) <= r; }
    else for (int e = 0; e < n; e++) { const int q = li[e], z = mp[q]; const u32 j = ra[z] * nb + rb[z]; o[c] = q; c += D[j] <= r; }
    n = c; li = o;
  }
  v->n = n; v->i = 0;
}
EX void x_start(int rem) { XV[0].rem = rem; XV[0].st = xp->s0; xs = 0; xexpand(&XV[0], 0, 0); }
EX int x_run(int budget) {          // 0 = no way of this length, 1 = a way (s_path; as long as the length that was asked for), 2 = `budget` nodes used, call again
  const Phase *p = xp; const int nm = p->nm;
  while (xs >= 0) {
    XLev *v = &XV[xs]; if (v->i >= v->n) { xs--; continue; } const int m = v->mv[v->i++]; path[xs] = m; if (v->rem == 1) return 1;
    XLev *u = v + 1; u->rem = v->rem - 1; u->st = p->as[v->st * nm + m]; xs++; xexpand(u, v, m); nodes++; if (--budget <= 0) return 2;
  }
  return 0;
}
