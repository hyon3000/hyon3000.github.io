// Kernel of heli-solve-chop.js (the edge-turning cube with two layers: 24 pieces with one sticker each, four of every colour): one pruning table and the depth-first search.
// Built by kern.py into ../heli-solve-chop-kern.js, as WebAssembly and (wasm2js) as plain JavaScript for browsers without it, so both ways run the same code.  No libc.
// A state is six sets of slots (24 bits each), one per colour.  Turning the other half is the same as turning this half and then the whole cube, so everything is counted up to the 48 symmetries of the cube.
// Table: for one colour A and two others taken as one colour (B + C) the exact number of turns until A fills a face and B + C fill two: orbit of the set A under the symmetries (265) x the 8 slots of B + C among the
// other 20.  One byte an entry: low half = turns, high half = the fewest turns that are left behind a macro (a word through jumbled positions), its length over 5 included; 15 = more than QMAX.
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32;
#define EX __attribute__((visibility("default")))
#define NR 265            // orbits of the 4-sets of slots
#define N8 125970         // 8 of 20
#define ROW 125972        // the same, rounded up to words
#define LAST 13           // the table does not tell more turns than this
#define QMAX 8
#define MAXJ 288
#define MAXD 64
#define SMALL __attribute__((noinline, minsize))          // runs once: short code

static u8 in[16384]; EX u8 *input(void) { return in; }
static u32 mv[6][768], sy[48][768], mc[MAXJ][768], solvedSet[6]; static u8 mw[MAXJ], ma[MAXJ], mb[MAXJ]; static int nj;          // slot permutations as three tables of 256 (one per byte of a set)
static u16 bA[4096], kA[4096], k8[1024], orb[10626]; static u32 b8[1024], rep[NR], cut[NR][5], dec[N8]; static u8 fr[10626], st[NR][48], ns[NR]; static int nr;
static u8 hp[6][24], sg[48][24], mp[MAXJ][24];          // the same, slot by slot
static u8 *D; static double nodes;
#ifdef __wasm__
extern u8 __heap_base;
static u8 *grab(u32 n) { u32 p = ((u32)&__heap_base + 15) & ~15u, have = (u32)__builtin_wasm_memory_size(0) << 16, end = p + n; if (end > have && __builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (unsigned long)-1) return 0; return (u8 *)p; }
void *memset(void *d, int v, unsigned long n) { u32 *w = d; const u32 x = (v & 255) * 0x01010101u; for (n = (n + 3) >> 2; n; n--) *w++ = x; return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; while (n--) *a++ = *b++; return d; }
#else
#include <stdlib.h>
static u8 *grab(u32 n) { return malloc(n); }
#endif

SMALL static void spread(const u8 *p, u32 *T) { for (int b = 0; b < 3; b++) for (int x = 0; x < 256; x++) { u32 r = 0; for (int i = 0; i < 8; i++) if (x >> i & 1) r |= 1u << p[b * 8 + i]; T[b * 256 + x] = r; } }
static inline u32 ap(const u32 *T, u32 m) { return T[m & 255] | T[256 + (m >> 8 & 255)] | T[512 + (m >> 16)]; }
static inline u32 squeeze(const u32 *c, u32 x) { return (x & c[0]) | (x >> 1 & c[1]) | (x >> 2 & c[2]) | (x >> 3 & c[3]) | (x >> 4 & c[4]); }          // 24 slots -> the 20 that A leaves free
static inline u32 widen(const u32 *c, u32 x) { return (x & c[0]) | (x & c[1]) << 1 | (x & c[2]) << 2 | (x & c[3]) << 3 | (x & c[4]) << 4; }
static inline u32 num4(u32 m) { return bA[m >> 12] + kA[m & 4095]; }
static inline u32 num8(u32 x) { return b8[x >> 10] + k8[x & 1023]; }
static inline u32 cell(u32 A, u32 B) { const u32 k = num4(A), r = orb[k]; return r * ROW + num8(squeeze(cut[r], ap(sy[fr[k]], B))); }
static inline int bits(u32 x) { int n = 0; while (x) { x &= x - 1; n++; } return n; }

// input: 6 half turns, 48 symmetries (24 bytes each: slot -> slot), the colours of the solved cube (24), number of macros (2 bytes), macros (length, planes they can start with, planes they can end with, 24 slots).
// Closed under inverses and symmetries, sorted by length
EX SMALL int setup(void) {
  const u8 *p = in; for (int i = 0; i < 6; i++, p += 24) { spread(p, mv[i]); for (int k = 0; k < 24; k++) hp[i][k] = p[k]; } for (int i = 0; i < 48; i++, p += 24) { spread(p, sy[i]); for (int k = 0; k < 24; k++) sg[i][k] = p[k]; } for (int i = 0; i < 6; i++) solvedSet[i] = 0; for (int i = 0; i < 24; i++) solvedSet[*p++] |= 1u << i;
  nj = p[0] | p[1] << 8; p += 2; if (nj > MAXJ) return 0; for (int i = 0; i < nj; i++, p += 27) { mw[i] = p[0]; ma[i] = p[1]; mb[i] = p[2]; spread(p + 3, mc[i]); for (int k = 0; k < 24; k++) mp[i][k] = p[3 + k]; }
  int c[13], s = 0; for (int i = 0; i < 13; i++) c[i] = 0; for (int x = 0; x < 4096; x++) kA[x] = c[bits(x)]++; for (int x = 0; x < 4096; x++) { const int b = bits(x); if (b <= 4) { bA[x] = s; s += b == 0 ? 495 : b == 1 ? 220 : b == 2 ? 66 : b == 3 ? 12 : 1; } }
  static const u8 C10[9] = { 45, 120, 210, 252, 210, 120, 45, 10, 1 }; for (int i = 0; i < 13; i++) c[i] = 0; for (int x = 0; x < 1024; x++) k8[x] = c[bits(x)]++; s = 0; for (int x = 0; x < 1024; x++) { const int b = bits(x); if (b <= 8) { b8[x] = s; s += C10[b]; } }
  for (int h = 0; h < 1024; h++) { const int b = bits(h); if (b <= 8) for (int l = 0; l < 1024; l++) if (bits(l) == 8 - b) dec[b8[h] + k8[l]] = (u32)h << 10 | l; }
  for (int i = 0; i < 10626; i++) orb[i] = 65535; nr = 0;
  for (u32 m = 15; m < 1u << 24;) {          // all 4-sets in rising order; the first one of an orbit stands for it
    if (orb[num4(m)] == 65535) {
      if (nr >= NR) return 0; const int r = nr++; rep[r] = m; ns[r] = 0; for (int g = 0; g < 48; g++) { const u32 x = ap(sy[g], m); if (x == m) st[r][ns[r]++] = g; const u32 k = num4(x); if (orb[k] != 65535) continue; orb[k] = r; for (int h = 0; h < 48; h++) if (ap(sy[h], x) == m) { fr[k] = h; break; } }
      int k = 0, q = 0; for (int i = 0; i < 5; i++) cut[r][i] = 0; for (int i = 0; i < 24; i++) { if (m >> i & 1) k++; else cut[r][k] |= 1u << q++; }
    }
    const u32 t = m & -m, n = m + t; m = (((n ^ m) >> 2) / t) | n;
  }
  return nr == NR;
}

// ---- the table: level after level from all solved arrangements (A on one face, B + C on any two others), in portions, so that a state can be solved before all is there.  An entry that has no number yet is not nearer
// than `cap`; from LAST - 1 turns on nothing is written any more (cap = LAST).
#define FEW 8             // up to this level all entries are gathered and the turns are taken in the order of the rows they lead to (memory: few entries of a row, all rows far apart); later row after row
#define QL 6              // up to this level the entries are noted when they are found, later they are looked for
static u32 FL[N8], W[2][1024], W3[3][128], im[20], ql[QL + 1][17500], LL[230000], from[NR + 2], road[NR * (6 + MAXJ)]; static int qn[QL + 1], np, bl, br, cap, nht[NR], nmc[NR]; static u8 fs[NR][20], ps[NR][24], ht[NR][6], LO[5][256]; static u16 mc1[NR][MAXJ];
static __attribute__((noinline)) int list(u32 r, int v, u32 *F) { const u32 *w = (const u32 *)(D + r * ROW), pat = v * 0x01010101u; int n = 0; for (u32 i = 0; i < ROW / 4; i++) { const u32 z = (w[i] & 0x0f0f0f0fu) ^ pat; if (((z - 0x01010101u) & ~z & 0x80808080u) == 0) continue; for (int b = 0; b < 4; b++) if (!(z >> b * 8 & 255) && i * 4 + b < N8) F[n++] = dec[i * 4 + b]; } return n; }
// what an entry becomes when it is lowered to v turns, and behind a macro to b
SMALL static void lower(u8 *o, int v, int b) { for (int t = 0; t < 256; t++) { const int x = t & 15, y = t >> 4; o[t] = (x < v ? x : v) | (y < b ? y : b) << 4; } }
// the entries F[0 .. n) of row r after a turn (slot permutation p, tables T): the row they come to is seen in every way that keeps its set.  v = their number of turns when it has to be noted, else 0; lo = lower() of it
static __attribute__((noinline)) void put(u32 r, const u32 *T, const u8 *p, const u32 *F, int n, int v, const u8 *lo) {
  const u32 k = num4(ap(T, rep[r])), q = orb[k]; const u8 *g = sg[fr[k]]; u8 *d = D + q * ROW;
  for (int s = 0; s < ns[q]; s++) {
    const u8 *h = sg[st[q][s]]; for (int i = 0; i < 20; i++) im[i] = 1u << ps[q][h[g[p[fs[r][i]]]]];
    if (n < 24 || v) {
      for (int i = 0; i < n; i++) { u32 y = 0; for (u32 x = F[i], c = 0; x; x >>= 1, c++) if (x & 1) y |= im[c]; const u32 a = num8(y); if (v && (d[a] & 15) > v) ql[v][qn[v]++] = q * ROW + a; d[a] = lo[d[a]]; }
    } else if (n < 1000) {
      for (int t = 0; t < 3; t++) { W3[t][0] = 0; for (int i = 0; i < 7 && t * 7 + i < 20; i++) { const u32 z = 1u << i, y = im[t * 7 + i]; for (u32 x = 0; x < z; x++) W3[t][z + x] = W3[t][x] | y; } }
      for (int i = 0; i < n; i++) { const u32 x = F[i], y = W3[0][x & 127] | W3[1][x >> 7 & 127] | W3[2][x >> 14]; u8 *e = d + num8(y); *e = lo[*e]; }
    } else {
      for (int t = 0; t < 2; t++) { W[t][0] = 0; for (int i = 0; i < 10; i++) { const u32 z = 1u << i, y = im[t * 10 + i]; for (u32 x = 0; x < z; x++) W[t][z + x] = W[t][x] | y; } }
      for (int i = 0; i < n; i++) { const u32 x = F[i], y = W[0][x & 1023] | W[1][x >> 10]; u8 *e = d + num8(y); *e = lo[*e]; }
    }
  }
}
// the turns and macros of a row, one of all that the symmetries which keep its set carry into each other (up to a turn of the whole cube: a symmetry may ask for the other half)
static u8 hz[24][2], cn[6 + MAXJ][24];
SMALL static void canon(const u8 *w, u8 *o) { const u8 *a = sg[hz[w[0]][0]], *b = sg[hz[w[0]][1]]; int c = 0; for (int i = 0; i < 24 && !c; i++) c = (int)a[w[i]] - b[w[i]]; if (c > 0) a = b; for (int i = 0; i < 24; i++) o[i] = a[w[i]]; }
SMALL static int same(const u8 *a, const u8 *b) { for (int i = 0; i < 24; i++) if (a[i] != b[i]) return 0; return 1; }
SMALL static int choices(void) {          // 0 = the set of turns is not closed
  static u16 to[48][6 + MAXJ]; const int n = 6 + nj; int c[24]; for (int i = 0; i < 24; i++) c[i] = 0; for (int g = 0; g < 48; g++) for (int i = 0; i < 24; i++) if (sg[g][i] == 0 && c[i] < 2) hz[i][c[i]++] = g; for (int i = 0; i < 24; i++) if (c[i] == 1) hz[i][1] = hz[i][0];
  for (int i = 0; i < n; i++) canon(i < 6 ? hp[i] : mp[i - 6], cn[i]);
  for (int g = 0; g < 48; g++) for (int i = 0; i < n; i++) { const u8 *t = i < 6 ? hp[i] : mp[i - 6]; u8 w[24], o[24]; for (int x = 0; x < 24; x++) w[sg[g][x]] = t[x]; canon(w, o); int k = i < 6 ? 0 : 6; const int e = i < 6 ? 6 : n; while (k < e && !same(o, cn[k])) k++; if (k == e) return 0; to[g][i] = k; }
  for (int r = 0; r < NR; r++) { nht[r] = nmc[r] = 0; for (int i = 0; i < n; i++) { int ok = 1; for (int k = 0; k < ns[r] && ok; k++) ok = to[st[r][k]][i] >= i; if (!ok) continue; if (i < 6) ht[r][nht[r]++] = i; else mc1[r][nmc[r]++] = i - 6; } }
  for (int i = 0; i < NR + 2; i++) from[i] = 0; np = 0; for (int t = 0; t < 2; t++) {          // all (row, turn), sorted by the row they lead to
    for (int r = 0; r < NR; r++) for (int i = 0; i < nht[r] + nmc[r]; i++) { const int m = i < nht[r] ? ht[r][i] : 6 + mc1[r][i - nht[r]]; const u32 q = orb[num4(ap(m < 6 ? mv[m] : mc[m - 6], rep[r]))]; if (t) road[from[q]++] = (u32)r << 16 | m; else from[q + 1]++, np++; }
    if (!t) for (int i = 0; i < NR; i++) from[i + 1] += from[i]; } return 1;
}
EX SMALL int begin(void) {          // 0 = no memory
  D = grab(NR * ROW); if (!D) return 0; memset(D, 255, NR * ROW); 
  for (int r = 0; r < NR; r++) { int n = 0; for (int i = 0; i < 24; i++) if (!(rep[r] >> i & 1)) { fs[r][n] = i; ps[r][i] = n++; } }
  if (!choices()) return 0;
  for (int i = 0; i <= QL; i++) qn[i] = 0; for (int b = 0; b < 6; b++) for (int c = b + 1; c < 6; c++) for (int a = 0; a < 6; a++) if (a != b && a != c) { const u32 k = num4(solvedSet[a]), q = orb[k]; for (int s = 0; s < ns[q]; s++) { const u32 e = q * ROW + num8(squeeze(cut[q], ap(sy[st[q][s]], ap(sy[fr[k]], solvedSet[b] | solvedSet[c])))); if (D[e] & 15) { D[e] &= 240; ql[0][qn[0]++] = e; } } }
  bl = br = 0; cap = 1; return 1;
}
EX SMALL int step(int rows) {          // the next `rows` rows of the level (a low level: all of it): 1 = there is more to do
  if (bl >= LAST - 1) return 0; const int l = bl; if (!br) { lower(LO[0], l + 1, 15); for (int w = 5; w < 9; w++) lower(LO[w - 4], l + w < 15 ? l + w : 15, l + w - 5 <= QMAX ? l + w - 5 : 15); }
  if (l <= FEW) {
    u32 at[NR + 1]; int n = 0; if (l > QL) for (int r = 0; r < NR; r++) { at[r] = n; n += list(r, l, LL + n); }
    else { u32 *q = ql[l]; for (int i = 0; i < qn[l]; i++) if ((D[q[i]] & 15) == l) q[n++] = q[i]; for (int r = 0; r <= NR; r++) at[r] = 0; for (int i = 0; i < n; i++) at[q[i] / ROW]++; for (int r = 0, a = 0; r < NR; r++) { a += at[r]; at[r] = a; } for (int i = n - 1; i >= 0; i--) { const u32 r = q[i] / ROW; LL[--at[r]] = dec[q[i] - r * ROW]; } }
    at[NR] = n; for (int i = 0; i < np; i++) { const u32 r = road[i] >> 16, m = road[i] & 65535, a = at[r], k = at[r + 1] - a; if (!k) continue; const int w = m < 6 ? 1 : mw[m - 6], v = l + w <= QL ? l + w : 0; if (m < 6) put(r, mv[m], hp[m], LL + a, k, v, LO[0]); else if (l + w - 5 <= QMAX) put(r, mc[m - 6], mp[m - 6], LL + a, k, v, LO[w - 4]); } br = NR;
  } else for (; br < NR && rows > 0; br++, rows--) { const int n = list(br, l, FL); if (n) for (int i = 0; i < nht[br]; i++) put(br, mv[ht[br][i]], hp[ht[br][i]], FL, n, 0, LO[0]); }
  if (br >= NR) { bl++; br = 0; cap = bl + 1; } return bl < LAST - 1;
}
EX int level(void) { return cap; }

// ---- the search: every way of exactly `rem` turns, one after the other (own stack, so it can stop and go on)
typedef struct { u32 c[6]; int r, s, ban, pre, q, i; } Lev;
static Lev V[MAXD]; static int sp, slen, no; static u16 path[MAXD]; static u8 la[60], lb[60], lc[60], ord[60]; static int na, ju, slack;
EX SMALL u8 *words(int n) { na = n; return in; }          // (the automaton of the normal words of the half turns: n states x 6, two bytes each, 65535 = not allowed)
static u16 au[8192 / 2]; EX SMALL int learn(void) { if (na * 6 > 4096) return 0; for (int i = 0; i < na * 6; i++) au[i] = in[2 * i] | in[2 * i + 1] << 8; int n = 0; for (int a = 0; a < 6; a++) for (int b = 0; b < 6; b++) for (int c = b + 1; c < 6; c++) if (a != b && a != c) { la[n] = a; lb[n] = b; lc[n] = c; n++; } return n; }
static inline int look(const u32 *c, int k) { return D[cell(c[la[k]], c[lb[k]] | c[lc[k]])]; }
// lower bound of a state (six sets at the start of the input)
EX int value(void) { const u32 *c = (const u32 *)in; int h = 0; for (int k = 0; k < 60; k++) { const int v = look(c, k) & 15; if (v > h) h = v; } return h < cap ? h : cap; }
// chooses the n looks (colour A, colours B + C) that see the state best: all are tried on short random ways from it, then taken one after the other, always the one that saves most
EX SMALL void choose(int n) {
  static u8 v[60][64]; static u32 t[6]; u8 cur[64], used[60]; u32 z = 88172645; const u32 *c = (const u32 *)in; static const float pw[16] = { 1e6f, 212766.f, 45269.f, 9631.8f, 2049.3f, 436.02f, 92.771f, 19.738f, 4.1997f, .89356f, .19012f, .040451f, .0086066f, .0018312f, .00038961f, 8.2896e-5f };
  for (int w = 0; w < 64; w++) { for (int i = 0; i < 6; i++) t[i] = c[i]; int l = -1; for (int k = 0; k < 4; k++) { int m; do { z ^= z << 13; z ^= z >> 17; z ^= z << 5; m = (z >> 8) % 6; } while (m == l); l = m; for (int i = 0; i < 6; i++) t[i] = ap(mv[m], t[i]); } for (int k = 0; k < 60; k++) { const int x = look(t, k) & 15; v[k][w] = x < cap ? x : cap; } cur[w] = 0; }
  for (int k = 0; k < 60; k++) used[k] = 0; no = 0; while (no < n) { int bk = -1; float bx = 1e9f; for (int k = 0; k < 60; k++) { if (used[k]) continue; float x = 0; for (int w = 0; w < 64; w++) x += pw[v[k][w] > cur[w] ? v[k][w] : cur[w]]; if (x < bx) { bx = x; bk = k; } } used[bk] = 1; ord[no++] = bk; for (int w = 0; w < 64; w++) if (v[bk][w] > cur[w]) cur[w] = v[bk][w]; }
}
EX u8 *order(void) { return ord; }
EX void ordered(int n) { no = n; }
// the state behind the turn T of the state v in u: may r turns be enough?  Its sets are made when they are asked for; the look that failed moves forward
static inline int fits(const Lev *v, Lev *u, const u32 *T, int r) {
  int have = 0, q = 0; int lim = r > 9 ? r - slack : r; if (lim >= cap) lim = 15; u32 *c = u->c;
  for (int k = 0; k < no; k++) {
    const int o = ord[k], a = la[o], b = lb[o], e = lc[o], need = (1 << a | 1 << b | 1 << e) & ~have; if (need) { if (need >> a & 1) c[a] = ap(T, v->c[a]); if (need >> b & 1) c[b] = ap(T, v->c[b]); if (need >> e & 1) c[e] = ap(T, v->c[e]); have |= need; }
    const int w = look(c, o); if ((w & 15) > lim) { if (k) { ord[k] = ord[k - 1]; ord[k - 1] = o; } return 0; } if (w >> 4 > q) q = w >> 4;
  }
  for (int i = 0; i < 6; i++) if (!(have >> i & 1)) c[i] = ap(T, v->c[i]); u->q = q; return 1;
}
static int done(const Lev *v, const u32 *T) { for (int i = 0; i < 6; i++) { const u32 x = ap(T, v->c[i]); int k = 0; while (k < 6 && x != solvedSet[k]) k++; if (k == 6) return 0; } return 1; }
// start: the six sets at the start of the input, `rem` turns, ban = planes that may not turn first (bits), use = number of macros, sl = turns that a state with more than 9 turns left has to be better than the bound asks (0: nothing is missed; 1, 2: for slow computers, much quicker, the answer may be a turn longer)
EX void start(int rem, int ban, int use, int sl) { const u32 *c = (const u32 *)in; Lev *v = V; int q = 0; slack = sl; ju = use < nj ? use : nj; for (int i = 0; i < 6; i++) v->c[i] = c[i]; for (int k = 0; k < no; k++) { const int w = look(c, ord[k]) >> 4; if (w > q) q = w; } v->r = rem; v->s = 0; v->ban = ban; v->pre = ban; v->q = q; v->i = 0; sp = 0; }
// 0 = all done, 1 = solved (length, way), 2 = `budget` states used, call again
EX int run(int budget) {
  while (sp >= 0) {
    Lev *v = &V[sp], *u = v + 1; const int i = v->i++; const u32 *T; int r, s, ban, pre;
    if (i < 6) { s = au[v->s * 6 + i]; if (s == 65535 || (v->ban >> i & 1)) continue; r = v->r - 1; T = mv[i]; ban = 0; pre = 1 << i; }
    else {
      const int j = i - 6; if (j >= ju || mw[j] > v->r || (!j && v->q < 15 && v->q > v->r - 5) || (!j && v->q == 15 && v->r - 5 <= QMAX)) { sp--; continue; }
      if (ma[j] & v->pre) continue; r = v->r - mw[j]; T = mc[j]; s = 0; ban = mb[j]; pre = ban;
    }
    path[sp] = i; if (!r) { if (done(v, T)) { slen = sp + 1; return 1; } continue; }
    if (!fits(v, u, T, r)) continue; u->r = r; u->s = s; u->ban = ban; u->pre = pre; u->i = 0; sp++; nodes++; if (--budget <= 0) return 2;
  }
  return 0;
}
EX int length(void) { return slen; }
EX u16 *way_(void) { return path; }
EX double count(void) { const double n = nodes; nodes = 0; return n; }
EX u8 *table(void) { return D; }
EX int rows(void) { return NR * ROW; }
EX u32 where(void) { const u32 *c = (const u32 *)in; return cell(c[0], c[1]); }
