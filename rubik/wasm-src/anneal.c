// Kernel of the insertion annealing (anneal-core.js): short plans for turning puzzles of any size, without tables of states.  A plan starts empty and grows by short words that move few pieces (3-cycles), put in at any
// place of the plan, where they cancel with their neighbours.  Energy = turns + lam * (weight of the pieces still wrong); while lam rises, first single turns form a skeleton that brings many pieces home at once,
// then words settle where they cost least, and words that have become too dear are taken out again.
// Tracked indices: every place q (home of a piece) of kind k has MK[k] of them (its orientations), numbered cyclically, so that a turn maps (q, o) to (q', o + t).  A state is one class per index.
// Every place j of the plan (before turn j) has a row p (any order, ORD / POS): A[x * cap + p] = index that ends in the final index x, F[p * nt + s] = final index of what is at s (both counted inside the kind, one
// byte).  Contents (c) and goal (g) are kept by final index, so they do not depend on j: a word at place j is worth a few look-ups, and one pass over A finds all places where a wanted 3-cycle is a word of the library.
// Compiles to WebAssembly (build-anneal.sh; wasm2js makes the plain JavaScript twin) and as C for the offline tools (-DNATIVE).  No libc.
typedef unsigned char u8; typedef unsigned short u16; typedef short i16; typedef unsigned int u32; typedef unsigned long long u64;
#ifdef NATIVE
#define EX
#include <stdlib.h>
#include <string.h>
static u8 *HB; static unsigned long hp, hcap;
static void *alloc(unsigned long n) { if (!HB) { hcap = 3ul << 30; HB = (u8 *)malloc(hcap); } unsigned long p = (hp + 15) & ~15ul; if (p + n > hcap) return 0; hp = p + n; return HB + p; }
EX unsigned long an_mark(void) { return hp; }
EX void an_release(unsigned long p) { hp = p; }
#else
#define EX __attribute__((visibility("default")))
extern u8 __heap_base; static u32 hp;
void *memcpy(void *a, const void *b, unsigned long n) { __builtin_memcpy(a, b, n); return a; }
void *memset(void *a, int v, unsigned long n) { __builtin_memset(a, v, n); return a; }
void *memmove(void *a, const void *b, unsigned long n) { __builtin_memmove(a, b, n); return a; }
static void *alloc(u32 n) { if (!hp) hp = (u32)&__heap_base; u32 p = (hp + 15) & ~15u, end = p + n, have = (u32)__builtin_wasm_memory_size(0) << 16; if (end < p) return 0; if (end > have) { u32 pg = (end - have + 65535) >> 16; if (__builtin_wasm_memory_grow(0, pg + 16) == (unsigned long)-1 && __builtin_wasm_memory_grow(0, pg) == (unsigned long)-1) return 0; } hp = end; return (void *)p; }
EX u32 an_mark(void) { return hp; }
EX void an_release(u32 p) { hp = p; }
#endif
#ifdef NATIVE
#define TEST
#else
#define TEST static __attribute__((unused))          // (asked by the native tests only)
#endif
EX void *an_alloc(u32 n) { return alloc(n); }
#define HC 12              // turns looked at on both sides of a place for the cancellation
#define MAXW 40            // longest word of the library
#define MAXK 256           // most kinds of pieces; at most 191 of them with more than one place
#define KW 3               // words of a set of kinds
typedef struct { u64 w[KW]; } Set;          // set of kinds, by their bits BT
static inline int has(const Set *s, int i) { return s->w[i >> 6] >> (i & 63) & 1; }
static inline void add(Set *s, int i) { s->w[i >> 6] |= 1ull << (i & 63); }
static inline void drop(Set *s, int i) { s->w[i >> 6] &= ~(1ull << (i & 63)); }
static inline void join(Set *a, const Set *b) { for (int i = 0; i < KW; i++) a->w[i] |= b->w[i]; }
static inline int none(const Set *s) { u64 x = 0; for (int i = 0; i < KW; i++) x |= s->w[i]; return !x; }
static inline int full(const Set *s) { u64 x = ~0ull; for (int i = 0; i < KW; i++) x &= s->w[i]; return x == ~0ull; }
static inline int apart(const Set *a, const Set *b) { u64 x = 0; for (int i = 0; i < KW; i++) x |= a->w[i] & b->w[i]; return !x; }          // nothing in common
static inline int within(const Set *a, const Set *b) { u64 x = 0; for (int i = 0; i < KW; i++) x |= a->w[i] & ~b->w[i]; return !x; }          // a is a part of b

// ---------------------------------------------------------------- model
static int nt, np, nk, nm, nl; static const u16 *PM; static const u8 *LAY, *COMM; static const i16 *MUL;          // PM[m * nt + s] = where turn m takes index s; MUL[a * nm + b] = a, then b in one layer (-1 nothing left, -2 none)
static u8 *PF, *PB, *INV, *KD; static u16 *BS, *PLC, *REF; static int KB[MAXK + 1], NK[MAXK], MK[MAXK], BT[MAXK]; static float *WQ, WK[MAXK];          // forward / backward maps inside the kinds, kind / first index of the kind / place of an index, first index of a place; BT = bit of a kind in the sets of kinds (kinds of one place, whose piece only turns, share the last one)
static u8 *ROT[MAXK];          // ROT[k][o * NK + i] = index i turned back by o
static u32 *TR; static u16 *TX, *TY;          // turn m moves the pieces TX -> TY [TR[m] .. TR[m + 1])
static u16 *g, *c, *c0; static u32 *HO; static u16 *HL; static int nc;
static inline int push(u8 *b, int n, int m) { const int l = LAY[m]; for (int k = n - 1; k >= 0; k--) { int q = b[k], lq = LAY[q]; if (lq == l) { int r = MUL[q * nm + m]; if (r == -2) break; if (r >= 0) { b[k] = r; return n; } for (int i = k + 1; i < n; i++) b[i - 1] = b[i]; return n - 1; } if (!COMM[lq * nl + l]) break; } b[n] = m; return n + 1; }
// kb[k] = first index of kind k (kb[nk] = nt), mk[k] = orientations; perm nm x nt; classes < nc_
EX int an_model(int nk_, const u32 *kb, const u32 *mk, const float *wk, int nm_, int nl_, const u16 *perm, const u8 *lay, const i16 *mul, const u8 *comm, int nc_) {
  nk = nk_; nm = nm_; nl = nl_; nc = nc_; PM = perm; LAY = lay; MUL = mul; COMM = comm; nt = kb[nk]; if (nk > MAXK) return 0; np = 0;
  for (int k = 0; k <= nk; k++) KB[k] = kb[k]; for (int k = 0; k < nk; k++) { NK[k] = KB[k + 1] - KB[k]; MK[k] = mk[k]; WK[k] = wk[k]; if (NK[k] > 256) return 0; np += NK[k] / MK[k]; } { int b = 0; for (int k = 0; k < nk; k++) BT[k] = NK[k] == MK[k] ? 64 * KW - 1 : b++; if (b > 64 * KW - 1) return 0; }
  PF = alloc((u32)nm * nt); PB = alloc((u32)nm * nt); INV = alloc(nm); KD = alloc(nt); BS = alloc(nt * 2); PLC = alloc(nt * 2); REF = alloc(np * 2); WQ = alloc(np * 4); g = alloc(nt * 2); c = alloc(nt * 2); c0 = alloc(nt * 2); HO = alloc((nc + 2) * 4); HL = alloc(nt * 2); TR = alloc((nm + 1) * 4); if (!TR) return 0;
  int q = 0; for (int k = 0; k < nk; k++) { const int M = MK[k], n = NK[k]; for (int i = 0; i < n; i++) { const int s = KB[k] + i; KD[s] = k; BS[s] = KB[k]; if (i % M == 0) { REF[q] = s; WQ[q] = WK[k]; q++; } PLC[s] = q - 1; } ROT[k] = alloc(M * n); if (!ROT[k]) return 0; for (int o = 0; o < M; o++) for (int i = 0; i < n; i++) ROT[k][o * n + i] = i - i % M + (i % M + M - o) % M; }
  for (int m = 0; m < nm; m++) for (int s = 0; s < nt; s++) { const int t = PM[m * nt + s]; PF[m * nt + s] = t - BS[t]; PB[m * nt + t] = s - BS[s]; }
  for (int a = 0; a < nm; a++) for (int b = 0; b < nm; b++) if (MUL[a * nm + b] == -1) INV[a] = b;
  u32 n = 0; for (int m = 0; m < nm; m++) for (int p = 0; p < np; p++) if (PM[m * nt + REF[p]] != REF[p]) n++; TX = alloc(n * 2 + 2); TY = alloc(n * 2 + 2); if (!TY) return 0; n = 0; for (int m = 0; m < nm; m++) { TR[m] = n; for (int p = 0; p < np; p++) { const int s = REF[p], t = PM[m * nt + s]; if (s != t) { TX[n] = s; TY[n++] = t; } } } TR[nm] = n; return 1;
}
EX u16 *an_goal(void) { return g; }
EX u16 *an_c0(void) { return c0; }
static void homes(void) { memset(HO, 0, (nc + 2) * 4); for (int s = 0; s < nt; s++) HO[g[s] + 2]++; for (int i = 2; i < nc + 2; i++) HO[i] += HO[i - 1]; for (int s = 0; s < nt; s++) HL[HO[g[s] + 1]++] = s; }          // homes of class k: HL[HO[k] .. HO[k + 1])

// ---------------------------------------------------------------- library: word u = turns MO[MS[u] ..), it carries index SX to SY [PS[u] ..) (first index of every place it moves)
typedef struct { u8 n[MAXK]; int len, tot; u32 num, keep; Set mask; } Sig; static Sig *SG;          // signature: pieces of every kind that a word moves, turns; num = words with all images, keep = share that is taken (of 65536), mask = kinds in whose lists they stand
static int nw; static const u16 *KU; static const u32 *MS, *PS; static const u8 *MO; static const u16 *SX, *SY; static u64 *EXL, *EXR;
// chains: a word carries (q, 0) to b and what stands at b to e: bit ((q * n + b) * n + e) of kind k; rank -> list of words
static u32 *BM[MAXK], *RK[MAXK], *CA[MAXK], *CL; static u32 cbits[MAXK];
typedef struct { u32 *k, *at, *li; u32 mask; } Ix; static Ix CN;          // words by their first three turns
static inline u32 hs(u32 k) { k *= 2654435761u; return k ^ (k >> 15); }
static inline u32 ixSlot(const Ix *x, u32 key) { u32 h = hs(key) & x->mask; while (x->k[h] != key && x->k[h] != ~0u) h = (h + 1) & x->mask; return h; }
static u64 side(const u8 *w, int n, int dir) { u64 m = 0; for (int i = 0; i < n && i < 8; i++) { const int x = LAY[w[dir > 0 ? i : n - 1 - i]]; int ok = 1; for (int j = 0; j < i && ok; j++) { const int y = LAY[w[dir > 0 ? j : n - 1 - j]]; if (y == x || !COMM[x * nl + y]) ok = 0; } if (ok) m |= 1ull << (x & 63); } return m; }          // layers a word can show to its neighbours
static inline int imageOf(u32 u, int s) { const int r = REF[PLC[s]], o = s - r; for (u32 i = PS[u]; i < PS[u + 1]; i++) if (SX[i] == r) { const int k = KD[s], y = SY[i]; return KB[k] + ROT[k][((MK[k] - o) % MK[k]) * NK[k] + y - KB[k]]; } return s; }
static inline u32 pop(u32 x) { return __builtin_popcount(x); }
static inline u32 rankOf(int k, u32 key) { return RK[k][key >> 5] + pop(BM[k][key >> 5] & ((1u << (key & 31)) - 1)); }
static u32 chainOf(u32 u, u32 i, int *kk) { const int k = KD[SX[i]], n = NK[k], b = SY[i], e = imageOf(u, b); *kk = k; return ((u32)((SX[i] - KB[k]) / MK[k]) * n + (b - KB[k])) * n + (e - KB[k]); }
static float dense = 8; static u32 thin[MAXK]; TEST void an_dense(float x) { dense = x; }          // a kind with few places would have thousands of words for every chain: its lists take a random share of them, `dense` a chain
#define LISTED(u, i) ((!KU || has(&SG[KU[u]].mask, BT[KD[SX[i]]])) && (hs((u) * 64u + KD[SX[i]]) & 65535) < thin[KD[SX[i]]])
static u16 *SGI, *AC;          // signature of a word (library made here), steps of a signature up to the last one of a kind that counts at the moment (the steps stand in the order of the kinds)
TEST int an_lib(int n, const u32 *ms, const u8 *mo, const u32 *ps, const u16 *sx, const u16 *sy, const u16 *ku) {          // ku = signature of every word: its mask has the kinds in whose lists the word stands (0: all lists)
  SGI = 0; nw = n; KU = ku; MS = ms; MO = mo; PS = ps; SX = sx; SY = sy; EXL = alloc(n * 8 + 8); EXR = alloc(n * 8 + 8); if (!EXR) return 0; for (int u = 0; u < n; u++) { EXL[u] = side(mo + ms[u], ms[u + 1] - ms[u], 1); EXR[u] = side(mo + ms[u], ms[u + 1] - ms[u], -1); }
  for (int k = 0; k < nk; k++) { const u32 b = (u32)(NK[k] / MK[k]) * NK[k] * NK[k]; cbits[k] = (b + 31) >> 5; BM[k] = alloc(cbits[k] * 4); RK[k] = alloc(cbits[k] * 4 + 4); if (!RK[k]) return 0; memset(BM[k], 0, cbits[k] * 4); }
  int k; { static u32 en[MAXK]; for (k = 0; k < nk; k++) { en[k] = 0; thin[k] = 65536; } for (int u = 0; u < n; u++) for (u32 i = ps[u]; i < ps[u + 1]; i++) if (LISTED(u, i)) en[KD[sx[i]]]++; for (k = 0; k < nk; k++) { const float most = dense * (NK[k] / MK[k]) * NK[k] * NK[k]; if (en[k] > most) thin[k] = 65536.f * most / en[k]; } }
  for (int u = 0; u < n; u++) for (u32 i = ps[u]; i < ps[u + 1]; i++) if (LISTED(u, i)) { const u32 x = chainOf(u, i, &k); BM[k][x >> 5] |= 1u << (x & 31); }
  for (k = 0; k < nk; k++) { u32 r = 0; for (u32 i = 0; i < cbits[k]; i++) { RK[k][i] = r; r += pop(BM[k][i]); } CA[k] = alloc(r * 4 + 8); if (!CA[k]) return 0; memset(CA[k], 0, r * 4 + 8); RK[k][cbits[k]] = r; }
  CL = alloc(ps[n] * 4 + 4); if (!CL) return 0; for (int u = 0; u < n; u++) for (u32 i = ps[u]; i < ps[u + 1]; i++) if (LISTED(u, i)) { const u32 x = chainOf(u, i, &k); CA[k][rankOf(k, x) + 1]++; }
  u32 s = 0; for (k = 0; k < nk; k++) { const u32 r = RK[k][cbits[k]]; u32 t = s; for (u32 i = 1; i <= r; i++) { const u32 v = CA[k][i]; CA[k][i] = t; t += v; } CA[k][0] = s; s = t; }          // (CA[k][i + 1] = where list i is filled next; afterwards its end)
  for (int u = 0; u < n; u++) for (u32 i = ps[u]; i < ps[u + 1]; i++) if (LISTED(u, i)) { const u32 x = chainOf(u, i, &k); CL[CA[k][rankOf(k, x) + 1]++] = u; }
  u32 h = 64; while (h < (u32)n * 2) h <<= 1; CN.mask = h - 1; CN.k = alloc(h * 4); CN.at = alloc(h * 4 + 4); CN.li = alloc(n * 4 + 4); if (!CN.li) return 0; memset(CN.k, 255, h * 4); memset(CN.at, 0, h * 4 + 4);
  for (int pass = 0; pass < 2; pass++) { for (int u = 0; u < n; u++) if (ms[u + 1] - ms[u] >= 3) { const u8 *w = mo + ms[u]; const u32 key = ((u32)w[0] * nm + w[1]) * nm + w[2], i = ixSlot(&CN, key); if (!pass) { CN.k[i] = key; CN.at[i]++; } else CN.li[CN.at[i]++] = u; } if (!pass) { u32 t = 0; for (u32 i = 0; i < h; i++) { const u32 v = CN.at[i]; CN.at[i] = t; t += v; } CN.at[h] = t; } } for (u32 i = h; i > 0; i--) CN.at[i] = CN.at[i - 1]; CN.at[0] = 0;
  return 1;
}

// ---------------------------------------------------------------- words made at run time: commutators [A, e] of a short word A and one turn e.  They move few pieces when A changes few places of the layer of e (one place: a pure 3-cycle)
// Forms of A: X;  X Y;  X Y X';  for kinds of pieces that these do not serve (deep cuts) also X Y Z Y' X';  X Y Z Y' Z' X';  X Y X' Y';  X Y Z.  X runs over one turn of every orbit of the rotations of the puzzle (an_sym), a word is
// taken with all its images and cyclic shifts.  Every combination of moved pieces per kind with a length is one signature; what is taken: for a kind with pure 3-cycles those that are at most two turns longer than the
// shortest; every [X, e] that moves at most `wide` pieces; for every other kind the signatures that bring its pieces home at the lowest price (turns + repair of all else that is moved), entered in the lists of this kind only
#define NSG 4096
static int ns; static const u8 *SM; static const u16 *SI; EX void an_sym(int n, const u8 *moves, const u16 *index) { ns = n; SM = moves; SI = index; }          // rotations: SM[s * nm + m] = image of a turn, SI[s * nt + i] = image of an index
static u32 *LS; static u16 *LQ; static u8 *LM; static int *LMs;          // layer b touches the pieces LQ[LS[b] ..), its turns are LM[LMs[b] ..)
static int nsg; static u16 *SGH;
static u64 *BC; static u32 nbc, mbc; static u16 *PA, *PI, wsx[4096], wsy[4096]; static int wns; static u8 *seenQ; static int bestK[MAXK], bestL[MAXK]; static float bestV[MAXK]; static u8 pureK[MAXK];          // cheapest word of a kind: pieces it moves, turns, price; shortest pure 3-cycle (0 = none)
static const u8 FA[8] = { 1, 2, 3, 5, 6, 4, 3, 0 }, FS[8] = { 1, 3, 2, 3, 7, 5, 4, 4 };          // turns of A, shifts that give new words; form 7: powers (X Y Z Y')^e or (X Y)^e (z = 255)
static int formA(int f, int x, int y, int z, u8 *a) { switch (f) { case 0: a[0] = x; break; case 1: a[0] = x; a[1] = y; break; case 2: a[0] = x; a[1] = y; a[2] = INV[x]; break; case 3: a[0] = x; a[1] = y; a[2] = z; a[3] = INV[y]; a[4] = INV[x]; break; case 4: a[0] = x; a[1] = y; a[2] = z; a[3] = INV[y]; a[4] = INV[z]; a[5] = INV[x]; break; case 5: a[0] = x; a[1] = y; a[2] = INV[x]; a[3] = INV[y]; break; default: a[0] = x; a[1] = y; a[2] = z; } return FA[f]; }
static inline int rot(int s, int o) { const int k = KD[s], M = MK[k], r = REF[PLC[s]]; return r + (s - r + o) % M; }
static inline int run1(const u8 *w, int n, int s) { for (int i = 0; i < n; i++) s = PM[(u32)w[i] * nt + s]; return s; }
static int layerLists(void) { LS = alloc((nl + 1) * 4); LMs = alloc((nl + 1) * 4); LM = alloc(nm); LQ = alloc((u32)nl * np * 2); PA = alloc(np * 2); PI = alloc(np * 2); seenQ = alloc(np); SG = alloc(NSG * sizeof(Sig)); SGH = alloc(4 * NSG * 2); if (!SGH) return 0; memset(seenQ, 0, np); memset(SGH, 0, 4 * NSG * 2); u32 n = 0; int m = 0; for (int b = 0; b < nl; b++) { LS[b] = n; LMs[b] = m; int r = -1; for (int i = 0; i < nm; i++) if (LAY[i] == b) { LM[m++] = i; if (r < 0) r = i; } for (int q = 0; q < np; q++) if (PM[(u32)r * nt + REF[q]] != REF[q]) LQ[n++] = REF[q]; } LS[nl] = n; LMs[nl] = m; return 1; }
static inline int img(const u16 *P, int s) { const int r = REF[PLC[s]], y = P[PLC[s]]; return s == r ? y : rot(y, s - r); }
static void placesOf(const u8 *a, int na) { for (int q = 0; q < np; q++) { const int y = run1(a, na, REF[q]), p = PLC[y], o = y - REF[p]; PA[q] = y; PI[p] = o ? REF[q] + MK[KD[y]] - o : REF[q]; } }          // where A takes every place, and back
static int changed(int b, int dmax, int *d) { int n = 0; for (u32 i = LS[b]; i < LS[b + 1]; i++) if (PA[PLC[LQ[i]]] != LQ[i]) { if (n == dmax) return 0; d[n++] = LQ[i]; } return n; }
static void stepsOf(const int *d, int n, int e) {          // steps of [A, e]; only places that A changes in the layer of e, those that come there and those before them can move
  const u16 *pe = PM + (u32)e * nt, *pi = PM + (u32)INV[e] * nt; static u16 got[4096]; int ng = 0; wns = 0;
  for (int i = 0; i < n; i++) { const int q = d[i], c3[3] = { q, PI[PLC[q]], pi[q] }; for (int t = 0; t < 3; t++) { const int p = PLC[c3[t]]; if (seenQ[p]) continue; seenQ[p] = 1; got[ng++] = p; const int s = REF[p], y = pi[img(PI, pe[PA[p]])]; if (y != s) { wsx[wns] = s; wsy[wns++] = y; } } }
  for (int i = 0; i < ng; i++) seenQ[got[i]] = 0;
}
static int sigOf(int len, u32 num) {          // number of the signature of the steps wsx -> wsy (-1: table full)
  u8 n[MAXK]; for (int k = 0; k < nk; k++) n[k] = 0; for (int i = 0; i < wns; i++) { u8 *p = n + KD[wsx[i]]; if (*p < 255) ++*p; } u32 h = len; for (int k = 0; k < nk; k++) h = hs(h * 257 + n[k]); h &= 4 * NSG - 1;
  for (; SGH[h]; h = (h + 1) & (4 * NSG - 1)) { Sig *s = SG + SGH[h] - 1; if (s->len != len) continue; int eq = 1; for (int k = 0; k < nk && eq; k++) eq = s->n[k] == n[k]; if (eq) { s->num += num; return SGH[h] - 1; } } if (nsg == NSG) return -1; Sig *s = SG + nsg; memcpy(s->n, n, MAXK); s->len = len; s->tot = wns; s->num = num; s->mask = (Set){ { 0 } }; s->keep = 65536; SGH[h] = ++nsg; return nsg - 1;
}
static int images(int x) { if (ns < 2) return 1; int n = 0; u8 got[256]; memset(got, 0, 256); for (int s = 0; s < ns; s++) if (!got[SM[(u32)s * nm + x]]) { got[SM[(u32)s * nm + x]] = 1; n++; } return n; }
static int poor(int k) { return !pureK[k] && NK[k] != MK[k]; }
static void addCand(int s, int f, int x, int y, int z, int e) { if (nbc < mbc) BC[nbc++] = (u64)s << 40 | (u64)f << 32 | (u32)x << 24 | (u32)y << 16 | (u32)z << 8 | (u32)e; }
static int room(void) { if (nbc + 256 > mbc) { u64 *q = alloc(8 * 65536); if (!q) return 0; if (!mbc) BC = q; else if (q != BC + mbc) return 0; mbc += 65536; } return 1; }
// looks at all [A, e] of one A; dmax = places of a layer that A may change, need != 0: only words that carry 2 to 5 pieces of one of these kinds
static int lookAt(int f, int x, int y, int z, int im, int dmax, int most, const Set *need) {
  u8 a[8]; int d[1024]; const int na = formA(f, x, y, z, a); placesOf(a, na);
  for (int b = 0; b < nl; b++) { if (b == LAY[a[na - 1]] || (f != 2 && f != 3 && f != 4 && b == LAY[x])) continue; const int n = changed(b, dmax, d); if (!n) continue;
    for (int i = LMs[b]; i < LMs[b + 1]; i++) { const int e = LM[i]; stepsOf(d, n, e); if (!wns || wns > most) continue; if (need) { int c[MAXK], ok = 0; for (int k = 0; k < nk; k++) c[k] = 0; for (int t = 0; t < wns; t++) c[KD[wsx[t]]]++; for (int k = 0; k < nk; k++) if (has(need, BT[k]) && c[k] >= 2 && c[k] <= 5) ok = 1; if (!ok) continue; }
      if (wns <= 3 && KD[wsx[0]] == KD[wsx[wns - 1]] && KD[wsx[0]] == KD[wsx[wns >> 1]]) { const int k = KD[wsx[0]], ln = 2 * na + 2; if (pureK[k] && ln > pureK[k] + 2) continue; if (!pureK[k] || ln < pureK[k]) pureK[k] = ln; } const int s = sigOf(2 * na + 2, im * FS[f]); if (s < 0) continue;
      if (!room()) return 0; addCand(s, f, x, y, z, e); } }
  return 1;
}
static int powWord(int x, int y, int z, int e, u8 *w) { int n = 0; for (int i = 0; i < e; i++) { w[n++] = x; w[n++] = y; if (z != 255) { w[n++] = z; w[n++] = INV[y]; } } return n; }
static void stepsAll(const u8 *w, int n) { wns = 0; for (int q = 0; q < np; q++) { const int y = run1(w, n, REF[q]); if (y != REF[q]) { wsx[wns] = REF[q]; wsy[wns++] = y; } } }
static int powers(int x, int y, int z, int im) {          // (X Y Z Y')^e and (X Y)^e: puzzles with half turns only have few other short words
  if (!room()) return 0; u8 w[4]; const int n = powWord(x, y, z, 1, w); placesOf(w, n); for (int q = 0; q < np; q++) PI[q] = PA[q];
  for (int e = 2; e <= (n == 2 ? 9 : 6); e++) { wns = 0; for (int q = 0; q < np; q++) { PI[q] = img(PA, PI[q]); if (PI[q] != REF[q]) { wsx[wns] = REF[q]; wsy[wns++] = PI[q]; } } if (!wns) break; if (wns > 16) continue; const int s = sigOf(n * e, im * FS[7]); if (s >= 0) addCand(s, 7, x, y, z, e); } return 1;
}
static inline int meet(int a, int b) { return LAY[a] != LAY[b] && !COMM[LAY[a] * nl + LAY[b]]; }
static float bigPart = 0.25f; static int d2 = 24, m2 = 60; TEST void an_reach(int d, int m) { d2 = d; m2 = m; }          // the two- and three-turn forms of stage 1: places of a layer that A may change, pieces that a word may move
static int search(int stage, int wide) {          // stage 0: the short forms, few pieces; 1: the long forms and more side effects; 2: for kinds that still have no word: short forms with any number of other pieces
  u8 done[256]; memset(done, 0, 256); Set nd = { { 0 } }; const Set *need = 0; int reps = 0; for (int k = 0; k < nk; k++) if (stage == 2 ? bestK[k] == 999 && NK[k] != MK[k] : 0) { add(&nd, BT[k]); need = &nd; } for (int x = 0; x < nm; x++) if (!done[x]) { reps++; done[x] = 1; for (int s = 0; s < ns; s++) done[SM[(u32)s * nm + x]] = 1; } memset(done, 0, 256);
  const float all = 2.f * reps * nm * nm, share = all > 160000.f ? 160000.f / all : 1; const u32 th = share * 65535.f;          // (very many turns: only a part of the long forms)
  for (int x = 0; x < nm; x++) { if (done[x]) continue; done[x] = 1; for (int s = 0; s < ns; s++) done[SM[(u32)s * nm + x]] = 1; const int im = images(x);
    if (stage == 0 && !(bigPart > 0 ? lookAt(0, x, 0, 0, im, 1000, 250, 0) : lookAt(0, x, 0, 0, im, wide / 2 < 32 ? wide / 2 : 32, wide, 0))) return 0; if (stage == 2 && !lookAt(0, x, 0, 0, im, 1000, 400, need)) return 0;
    for (int y = 0; y < nm; y++) { if (!meet(x, y)) continue;
      if (stage != 1) { const int dm = stage ? 1000 : 1, mo = stage ? 400 : 3; if (!lookAt(1, x, y, 0, im, dm, mo, need) || !lookAt(2, x, y, 0, im, dm, mo, need)) return 0; continue; }
      if (!lookAt(1, x, y, 0, im, d2, m2, 0) || !lookAt(2, x, y, 0, im, d2, m2, 0) || !lookAt(5, x, y, 0, im, d2, m2, 0) || !powers(x, y, 255, im)) return 0;
      for (int z = 0; z < nm; z++) { if (!meet(y, z) || (hs(z * 65537u + y * 257u + x) & 65535) > th) continue; if (nm <= 40 && LAY[z] != LAY[x] && !powers(x, y, z, im)) return 0; const int few = nm <= 60; if (!lookAt(3, x, y, z, im, few ? 8 : 4, few ? 24 : 12, 0) || !lookAt(4, x, y, z, im, few ? 8 : 4, few ? 24 : 12, 0)) return 0; } } }
  return 1;
}
// weight of a kind = what it costs to bring one of its pieces home at the very end, in units of the usual 3-cycle of 8 turns: the turns of its best word (which brings at most three pieces home) and the repair of everything else that the word moves
static float price(const Sig *s, int k, const float *w) { const int n = s->n[k] < 3 ? s->n[k] : 3; float v = s->len; for (int o = 0; o < nk; o++) v += 8 / 3.f * w[o] * (o == k ? s->n[o] - n : s->n[o]); return v / (8 / 3.f * n); }
static float CW[MAXK]; static u8 ACT[MAXK];          // weights and kinds that count at the moment (an_stage)
static void weights(void) {          // CW for the kinds of ACT: what else a word moves costs nothing as long as it belongs to the others.  All kinds: WK
  int all = 1; for (int k = 0; k < nk; k++) if (!ACT[k]) all = 0; for (int k = 0; k < nk; k++) CW[k] = !ACT[k] ? 0 : all ? WK[k] : NK[k] == MK[k] ? 6 : 9; if (all) return;
  for (int r = 0; r < 8; r++) for (int k = 0; k < nk; k++) { if (!ACT[k] || NK[k] == MK[k]) continue; float b = 9; for (int i = 0; i < nsg; i++) if (has(&SG[i].mask, BT[k]) && SG[i].n[k] >= 2) { const float v = price(SG + i, k, CW); if (v < b) b = v; } CW[k] = b < 0.5f ? 0.5f : b; }
}
static u8 AK[MAXK]; static float bestR[MAXK];          // (bestR: weight of everything else that the cheapest word moves)
static float poorer = 1; TEST void an_poor(float x) { poorer = x; }          // factor for the weights of the kinds without a pure 3-cycle
static void weigh(int fix) {          // fix = 2: only from the words that are taken
  float w[MAXK]; for (int k = 0; k < nk; k++) w[k] = NK[k] == MK[k] ? 6 : 9;
  for (int r = 0; r < 12; r++) for (int k = 0; k < nk; k++) { bestK[k] = 999; bestV[k] = 1e9f; for (int i = 0; i < nsg; i++) if ((SG[i].n[k] >= 2 || (SG[i].n[k] && NK[k] == MK[k])) && (fix < 2 || has(&SG[i].mask, BT[k]))) { const float v = price(SG + i, k, w); if (v < bestV[k]) { bestV[k] = v; bestK[k] = SG[i].tot; bestL[k] = SG[i].len; bestR[k] = (v * (SG[i].n[k] < 3 ? SG[i].n[k] : 3) * 8 / 3.f - SG[i].len) * 3 / 8.f; } } if (bestV[k] < 9) w[k] = bestV[k]; }
  if (fix) for (int k = 0; k < nk; k++) if (AK[k]) WK[k] = (w[k] < 0.5f ? 0.5f : w[k]) * (w[k] > 1.05f && NK[k] != MK[k] ? poorer : 1); if (fix) for (int q = 0; q < np; q++) WQ[q] = WK[KD[REF[q]]];
}
// Order in which the kinds come home: the cheapest one over all orders (dynamic programming over the sets of finished kinds), when a word for the next kind has to leave the finished ones alone and may do anything to the rest
// The kinds with the cheapest pure 3-cycles come last whatever the price says: words of the others move their pieces for nothing, and many of them go home together
static int ord_[MAXK], nord, nearly_; static u8 cut_[MAXK]; static float grp = 0.18f, cutF = 1.7f; static float condV[MAXK];          // the kinds first to last (without those that only twist), how many of them are not of the cheapest sort, price of a piece at its turn
static int cheap(int k) { return pureK[k] && bestV[k] <= 1.05f; }
static void order(void) {
  int id[MAXK], n = 0; Set early = { { 0 } }; nearly_ = 0; for (int k = 0; k < nk; k++) if (NK[k] != MK[k]) { if (!cheap(k)) { add(&early, n); nearly_++; } id[n++] = k; } nord = n; if (!n) return; const unsigned long mark = an_mark(); typedef struct { Set m; float v; } E; static u32 st0[MAXK + 1]; E *li = alloc(((u32)nsg * n + n) * sizeof(E)); if (!li) { for (int i = 0; i < n; i++) ord_[i] = id[i]; return; } u32 at = 0;
  for (int i = 0; i < n; i++) { st0[i] = at; const int k = id[i]; for (int j = 0; j < nsg; j++) { const Sig *s = SG + j; if (s->n[k] < 2) continue; Set m = { { 0 } }; for (int o = 0; o < n; o++) if (o != i && s->n[id[o]]) add(&m, o); const int c = s->n[k] < 3 ? s->n[k] : 3; const float v = s->len / (8 / 3.f * c) * (1 + 0.4f * (s->n[k] - c)); u32 q = at; int dom = 0; for (u32 e = st0[i]; e < at && !dom; e++) dom = li[e].v <= v && within(&li[e].m, &m); if (dom) continue;
      while (q > st0[i] && li[q - 1].v > v) { li[q] = li[q - 1]; q--; } li[q].m = m; li[q].v = v; at++; } } st0[n] = at;
  #define COND(i, fin) ({ float r_ = 60; for (u32 e_ = st0[i]; e_ < st0[(i) + 1]; e_++) if (apart(&li[e_].m, fin)) { r_ = li[e_].v; break; } r_; })          // (fin: the kinds that are home, as a set of places in id)
  if (n <= 14) { const u32 N = 1u << n; float *f = alloc(N * 4); u8 *from = alloc(N); if (from) { for (u32 S = 0; S < N; S++) f[S] = 1e30f; f[0] = 0; for (u32 S = 0; S < N; S++) for (int i = 0; i < n; i++) if (!(S >> i & 1) && f[S] < 1e29f && (early.w[0] >> i & 1 || (S & early.w[0]) == early.w[0])) { const Set fs = { { S } }; const float v = f[S] + COND(i, &fs) * NK[id[i]] / MK[id[i]]; if (v < f[S | 1u << i]) { f[S | 1u << i] = v; from[S | 1u << i] = i; } } u32 S = N - 1; for (int p = n - 1; p >= 0; p--) { const int i = from[S]; S &= ~(1u << i); ord_[p] = id[i]; const Set fs = { { S } }; condV[id[i]] = COND(i, &fs); } } }
  else { Set S = { { 0 } }; for (int i = 0; i < n; i++) add(&S, i); for (int p = n - 1; p >= 0; p--) { int b = -1; float bv = 1e9f; for (int i = 0; i < n; i++) if (has(&S, i) && (!has(&early, i) || within(&S, &early))) { Set R = S; drop(&R, i); const float v = COND(i, &R); if (v < bv) { bv = v; b = i; } } drop(&S, b); ord_[p] = id[b]; condV[id[b]] = bv; } }          // (many kinds: from the end, always the cheapest one)
  // Parts of the search: cut_[p] = a new part begins with the kind at place p.  A part takes kinds until it has grp of all pieces; a kind whose words get much dearer when the next kind has to stay in place, too, is finished before
  { int where[MAXK], tot = 0; for (int i = 0; i < n; i++) { where[i] = 0; tot += NK[id[i]] / MK[id[i]]; } for (int p = 0; p < n; p++) for (int i = 0; i < n; i++) if (id[i] == ord_[p]) where[p] = i;
    int a = 0, sum = 0; Set fin = { { 0 } }; for (int p = 0; p < n; p++) { cut_[p] = 0; if (p > a) { int cut = p <= nearly_ && sum >= grp * tot; if (p < nearly_) for (int q = a; q < p && !cut; q++) { Set S = fin; for (int r = a; r <= p; r++) if (r != q) add(&S, where[r]); const float v = condV[ord_[q]]; if (COND(where[q], &S) > cutF * (v < 0.5f ? 0.5f : v)) cut = 1; } if (cut) { cut_[p] = 1; for (int r = a; r < p; r++) add(&fin, where[r]); a = p; sum = 0; } } sum += NK[ord_[p]] / MK[ord_[p]]; } }
  an_release(mark);
}
// Which signatures are taken.  A word that moves many other pieces is cheap as long as these are not home yet, so every kind looks at the prices in four ways: everything else that is moved counts fully, by share1, by share2, and only
// when it belongs to the kinds that are home before (order).  Of every ranking the best nq signatures up to far_ times the lowest price; the words of a kind are shared out evenly among its signatures
static float share1 = 0.35f, share2 = 0.1f, far_ = 1.4f; static int from_ = 1, nq = 8; TEST void an_rank(float a, float b, int from, float far, int most, float big) { share1 = a; share2 = b; from_ = from; far_ = far; nq = most; bigPart = big; }
static void choose(int wide, u32 maxWords) {
  int use = 0; for (int k = 0; k < nk; k++) use += NK[k] != MK[k]; const u32 per = use && maxWords / use > 6000 ? maxWords / use : 6000; for (int i = 0; i < nsg; i++) { SG[i].mask = (Set){ { 0 } }; SG[i].keep = 0; if (SG[i].len == 4 && (bigPart > 0 || SG[i].tot <= wide)) for (int j = 0; j < KW; j++) SG[i].mask.w[j] = ~0ull; }
  for (int k = 0; k < nk; k++) { if (NK[k] == MK[k]) continue; int pk = nord; for (int i = 0; i < nord; i++) if (ord_[i] == k) pk = i; u8 mine[NSG]; memset(mine, 0, nsg); int cnt = 0;
    for (int c = from_; c < 4; c++) { float w[MAXK]; for (int o = 0; o < nk; o++) w[o] = WK[o] * (c == 0 ? 1 : c == 1 ? share1 : c == 2 ? share2 : 1); if (c == 3) for (int i = pk + 1; i < nord; i++) w[ord_[i]] *= 0.02f; float lim = 0; u8 own[NSG]; memset(own, 0, nsg);
      for (int t = 0; t < nq; t++) { int b = -1; float bv = 1e9f; for (int i = 0; i < nsg; i++) { Sig *s = SG + i; if (s->n[k] < 2 || own[i] || full(&s->mask)) continue; const float v = price(s, k, w); if (v < bv) { bv = v; b = i; } } if (b < 0) break; if (!lim) lim = bv * (SG[b].tot <= 3 ? 1.3f : far_); if (bv > lim) break; own[b] = 1; if (!mine[b]) { mine[b] = 1; cnt++; } } }
    u32 left = per; int open = cnt; float each = 0; for (int r = 0; r < 6 && open; r++) { each = (float)left / open; u32 l = per; int o = 0; for (int i = 0; i < nsg; i++) if (mine[i]) { if (SG[i].num <= each) l -= SG[i].num < l ? SG[i].num : l; else o++; } if (o == open) break; open = o; left = l; }          // (what a small signature does not need goes to the others)
    for (int i = 0; i < nsg; i++) if (mine[i]) { add(&SG[i].mask, BT[k]); const float q = each > 0 && SG[i].num > each ? each / SG[i].num : 1; const u32 kp = (u32)(65536.f * q); if (kp > SG[i].keep) SG[i].keep = kp; } }
  u32 n = 0; for (int j = 0; j < nsg; j++) if (full(&SG[j].mask)) n += SG[j].num; const float most = maxWords * (bigPart > 0 ? bigPart : 0.5f); for (int i = 0; i < nsg; i++) if (full(&SG[i].mask)) SG[i].keep = n > most ? (u32)(65536.f * most / n) : 65536;
}
typedef struct { u32 n, mo, st; } Cnt; static u32 *bMS, *bPS; static u8 *bMO; static u16 *bSX, *bSY; static u16 *bSG; static Cnt bc; static u32 bmax; static u8 kr[MAXK];          // (kr: place of a kind in the order)
static void byKind(void) { for (int i = 1; i < wns; i++) { const u16 x = wsx[i], y = wsy[i]; const u8 r = kr[KD[x]]; int j = i; for (; j > 0 && kr[KD[wsx[j - 1]]] > r; j--) { wsx[j] = wsx[j - 1]; wsy[j] = wsy[j - 1]; } wsx[j] = x; wsy[j] = y; } }
static void emit(int fill) {          // counts / writes the words of all candidates that are taken, with their images and shifts
  bc.n = bc.mo = bc.st = 0; int last = -1, nco = 0; u8 co[256]; u32 lastA = ~0u; int lf = -1; u8 a[16]; int na = 0;
  for (u32 i = 0; i < nbc; i++) { const u64 v = BC[i]; const Sig *g = SG + (v >> 40); if (none(&g->mask)) continue; const int f = v >> 32 & 255, x = v >> 24 & 255, y = v >> 16 & 255, z = v >> 8 & 255, e = v & 255; if (x != last) { last = x; nco = 0; if (ns < 2) co[nco++] = 0; else { u8 got[256]; memset(got, 0, 256); for (int s = 0; s < ns; s++) if (!got[SM[(u32)s * nm + x]]) { got[SM[(u32)s * nm + x]] = 1; co[nco++] = s; } } }
    if ((u32)(v >> 8) != lastA || f != lf) { lastA = v >> 8; lf = f; if (f < 7) { na = formA(f, x, y, z, a); if (fill) placesOf(a, na); } } u8 w[32]; const int len = f == 7 ? powWord(x, y, z, e, w) : 2 * na + 2; if (f < 7) { for (int t = 0; t < na; t++) { w[t] = a[t]; w[na + 1 + t] = INV[a[na - 1 - t]]; } w[na] = e; w[len - 1] = INV[e]; } int have = 0; u32 h = hs((u32)v ^ (f << 7));
    for (int c = 0; c < nco; c++) for (int s = 0; s < FS[f]; s++) { h = hs(h + 0x9E37u); if ((h & 65535) >= g->keep) continue; bc.n++; bc.mo += len; bc.st += g->tot; if (!fill || bc.n > bmax) continue; if (!have) { if (f == 7) stepsAll(w, len); else { int d[1024]; const int n = changed(LAY[e], 1000, d); stepsOf(d, n, e); } have = 1; byKind(); }
      const u8 *sm = ns < 2 ? 0 : SM + (u32)co[c] * nm; const u16 *si = ns < 2 ? 0 : SI + (u32)co[c] * nt; u8 *m = bMO + bc.mo - len; for (int t = 0; t < len; t++) { const int q = w[(s + t) % len]; m[t] = sm ? sm[q] : q; }
      u32 p = bc.st - g->tot; for (int t = 0; t < wns; t++, p++) { int xx = run1(w, s, wsx[t]), yy = run1(w, s, wsy[t]); if (si) { xx = si[xx]; yy = si[yy]; } const int r = REF[PLC[xx]], M = MK[KD[xx]]; bSX[p] = r; bSY[p] = rot(yy, (M - (xx - r)) % M); } bMS[bc.n] = bc.mo; bPS[bc.n] = bc.st; bSG[bc.n - 1] = v >> 40; } }
}
EX float an_weight(int k) { return WK[k]; }
EX int an_build(int wide, int deep, u32 maxWords) {          // makes the library; number of words (0 = none, -1 = no memory).  deep = 0: only the short forms
  for (int k = 0; k < nk; k++) { bestK[k] = 999; bestL[k] = 0; pureK[k] = 0; } nsg = 0; nbc = mbc = 0; if (!layerLists() || !search(0, wide)) return -1; int all = 1; for (int k = 0; k < nk; k++) if (poor(k)) all = 0;
  if (!all) { if (!search(deep ? 1 : 3, wide)) return -1; weigh(0); int none = 0; for (int k = 0; k < nk; k++) if (bestK[k] == 999 && NK[k] != MK[k]) none = 1; if (none && !search(2, wide)) return -1; } for (int k = 0; k < nk; k++) AK[k] = WK[k] <= 0; weigh(1); order(); choose(wide, maxWords); weigh(2); emit(0); if (!bc.n) return 0; const Cnt c = bc; const u32 n = c.n; bmax = n;
  bMS = alloc((n + 1) * 4); bPS = alloc((n + 1) * 4); bMO = alloc(c.mo + 4); bSX = alloc(c.st * 2 + 2); bSY = alloc(c.st * 2 + 2); bSG = alloc(n * 2 + 2); if (!bSG) return -1; for (int k = 0; k < nk; k++) kr[k] = 0; for (int i = 0; i < nord; i++) kr[ord_[i]] = i + 1; bMS[0] = bPS[0] = 0; emit(1);
  { u8 *to = (u8 *)BC, *from = (u8 *)bMS; const unsigned long d = from - to, z = (u8 *)(bSG + n + 1) - from; memmove(to, from, z); bMS = (u32 *)((u8 *)bMS - d); bPS = (u32 *)((u8 *)bPS - d); bMO -= d; bSX = (u16 *)((u8 *)bSX - d); bSY = (u16 *)((u8 *)bSY - d); bSG = (u16 *)((u8 *)bSG - d); an_release(an_mark() - d); }          // (the list of the candidates is not needed any more)
  AC = alloc(nsg * 2 + 2); if (!AC || !an_lib(n, bMS, bMO, bPS, bSX, bSY, bSG)) return -1; SGI = bSG; return n;
}
EX int an_pure(int k) { return pureK[k] ? 3 : NK[k] == MK[k] ? 0 : bestK[k]; }          // pieces that the cheapest word for kind k moves (3 = pure 3-cycle; 0 = a piece that only twists in its place: no commutator changes that, single turns have to do it early, hence its high weight; 999 = no word)
TEST int an_sigs(int i, int what) { return i >= nsg ? -1 : what < 0 ? (int)SG[i].num : what == 100 ? SG[i].len : what == 101 ? SG[i].tot : what == 102 ? (int)SG[i].keep : what == 103 ? (int)(SG[i].mask.w[0] & 0x7fffffff) : SG[i].n[what]; }          // (for the tests)
// ---------------------------------------------------------------- state
static int maxL, cap, L, nfree, hw; static u8 *A, *F, *pl, *best, *bw, *TMP, *MSK, *DIRTY; static u16 *hit; static int *ORD, *POS, *FREE; static u64 *ML, *MR; static int nwr; static u16 *wl; static i16 *wp; static float Wsum, lam, T; static int bestLen; static int nj = -1;          // (nj: entries of the journal below, -1 = nothing is written down)
static u32 rs1 = 2463534242u; static inline u32 rnd(void) { rs1 ^= rs1 << 13; rs1 ^= rs1 >> 17; rs1 ^= rs1 << 5; return rs1; } static inline u32 below(u32 n) { return (u32)(((u64)rnd() * n) >> 32); }
static float EXPO[4096], GUM[4096]; static double st[16];
static float lnf(float x) { int e = 0; while (x < 0.70710678f) { x *= 2; e--; } while (x > 1.41421356f) { x /= 2; e++; } const float y = (x - 1) / (x + 1), z = y * y; return 2 * y * (1 + z * (1 / 3.f + z * (0.2f + z * (1 / 7.f + z / 9)))) + e * 0.69314718f; }
EX int an_setup(int maxLen, u32 seed) {
  maxL = maxLen; cap = (maxLen + 96 + 63) & ~63; rs1 = seed * 2654435761u + 88172645u; if (!rs1) rs1 = 1; A = alloc((u32)nt * cap); F = alloc((u32)nt * cap); pl = alloc(maxL + 64); best = alloc(maxL + 64); bw = alloc(2 * HC + MAXW + 16); ORD = alloc((maxL + 2) * 4); POS = alloc(cap * 4); FREE = alloc(cap * 4); ML = alloc(cap * 8); MR = alloc(cap * 8); wl = alloc(np * 2); wp = alloc(np * 2);
  TMP = alloc((u32)nt * cap); MSK = alloc(cap); DIRTY = alloc(cap); hit = alloc(cap * 2 + 2); if (!hit) return 0; for (int i = 0; i < 4096; i++) { EXPO[i] = -lnf((i + 0.5f) / 4096.f); GUM[i] = -lnf(EXPO[i]); } return 1;
}
static int part_ = 0;          // part_ = 1: not all kinds count
static inline int wrongAt(int q) { return c[REF[q]] != g[REF[q]] && ACT[KD[REF[q]]]; }
static void setWrong(int q) { const int w = wrongAt(q); if (w == (wp[q] >= 0)) return; if (w) { wp[q] = nwr; wl[nwr++] = q; Wsum += WQ[q]; } else { const int i = wp[q], z = wl[--nwr]; wl[i] = z; wp[z] = i; wp[q] = -1; Wsum -= WQ[q]; } }
static void masks(int j) {          // layers that a word at place j can meet on its left / right side
  const int p = ORD[j]; u64 m = 0; DIRTY[p] = 0; for (int i = j - 1; i >= 0 && i >= j - 8; i--) { const int x = LAY[pl[i]]; int ok = 1; for (int t = i + 1; t < j && ok; t++) { const int y = LAY[pl[t]]; if (y == x || !COMM[x * nl + y]) ok = 0; } if (ok) m |= 1ull << (x & 63); } ML[p] = m;
  m = 0; for (int i = j; i < L && i < j + 8; i++) { const int x = LAY[pl[i]]; int ok = 1; for (int t = j; t < i && ok; t++) { const int y = LAY[pl[t]]; if (y == x || !COMM[x * nl + y]) ok = 0; } if (ok) m |= 1ull << (x & 63); } MR[p] = m;
}
static int w0, w1, wn, wa;          // merged window: the old turns [w0, w1) become bw[wa .. wa + wn)
static int window(int j, const u8 *w, int n) {
  const int h = j < HC ? j : HC, r = L - j < HC ? L - j : HC, o0 = j - h, o1 = j + r, on = o1 - o0; int k = 0; for (int i = o0; i < j; i++) bw[k++] = pl[i]; for (int i = 0; i < n; i++) k = push(bw, k, w[i]); for (int i = j; i < o1; i++) k = push(bw, k, pl[i]);
  int a = 0, z = 0; while (a < on && a < k && bw[a] == pl[o0 + a]) a++; while (z < on - a && z < k - a && bw[k - 1 - z] == pl[o1 - 1 - z]) z++; w0 = o0 + a; w1 = o1 - z; wn = k - a - z; wa = a; return wn - (w1 - w0);
}
static int undoWord(int j, int *dl) {          // the word that takes most turns out when it is put in at place j (it undoes the turns before it), or -1
  if (j < 3) return -1; const u32 h = ixSlot(&CN, ((u32)INV[pl[j - 1]] * nm + INV[pl[j - 2]]) * nm + INV[pl[j - 3]]); if (CN.k[h] == ~0u) return -1; int b = -3, bu = -1, eq = 0;
  for (u32 i = CN.at[h]; i < CN.at[h + 1]; i++) { const u32 u = CN.li[i]; const int d = window(j, MO + MS[u], MS[u + 1] - MS[u]); if (d < b) { b = d; bu = u; eq = 1; } else if (d == b && bu >= 0 && below(++eq) == 0) bu = u; } *dl = b; return bu;
}
// ---------------------------------------------------------------- what no commutator can change
// Words are commutators (or keep to even permutations): the sign of the permutation of a kind without equal pieces and the sum of the twists of a kind come from the single turns alone.  What the state asks for, minus what the turns of
// the plan give, is the rest res_; DI = the smallest number of turns that make up a rest.  A single turn pays mu_ for every step away from zero, so the rest vanishes while the plan is still short
static int nin; static u8 *IV, *DI, imod[16], res_[16]; static u32 irad[16], rc_; static float mu_ = 6; TEST void an_even(float x) { mu_ = x; }
static inline u32 restAfter(int m) { if (!nin) return 0; const u8 *v = IV + m * nin; u32 r = 0; for (int i = 0; i < nin; i++) { int x = res_[i] - v[i]; if (x < 0) x += imod[i]; r += irad[i] * x; } return r; }
static inline void restTurn(int m, int in) { const u8 *v = IV + m * nin; for (int i = 0; i < nin; i++) { int x = in ? res_[i] - v[i] : res_[i] + v[i]; if (x < 0) x += imod[i]; else if (x >= imod[i]) x -= imod[i]; rc_ += irad[i] * x - irad[i] * res_[i]; res_[i] = x; } }
static int oddOf(const u16 *to, int n) { u8 seen[1024]; memset(seen, 0, n); int odd = 0; for (int i = 0; i < n; i++) if (!seen[i]) { int l = 0; for (int x = i; !seen[x]; x = to[x]) { seen[x] = 1; l++; } odd ^= !(l & 1); } return odd; }
static int third(const u16 *p, int n) {          // even permutations of 3 or 4 places: the class modulo 3 that no commutator changes (4 places: how the three ways to make two pairs of them go round)
  if (n == 3) return p[0]; int a = p[0], b = p[1]; if (a == 0) return b - 1; if (b == 0) return a - 1; const int o = 6 - a - b; return o - 1;          // (the pair 0, 1 goes to a, b: the partner of 0 then, or the third one when 0 is in the other pair)
}
static int invariants(void) {
  static u8 *iv; static u16 to[1024]; nin = 0; rc_ = 0; iv = alloc(nm * 16 + 16); if (!iv) return 0; IV = iv; u8 all[16][256]; u32 rad = 1;
  for (int k = 0; k < nk; k++) { const int M = MK[k], n = NK[k] / M, b = KB[k]; if (n < 2 || n > 1024) continue; int one = 1, dir = M; for (int s = b; s < b + (int)NK[k]; s++) for (u32 h = HO[g[s]]; h < HO[g[s] + 1]; h++) { const int t = HL[h]; if (PLC[t] != PLC[s]) one = 0; for (int x = ((s - b) % M + M - (t - b) % M) % M, y; x; x = y) { y = dir % x; dir = x; } }          // (pieces that look alike in two places: any permutation; a piece that looks alike after a twist: the sum counts modulo that twist)
    int even = 1; for (int what = 0; what < 3; what++) { if (!(what == 1 ? dir > 1 : one) || nin == 16 || (what == 2 && (!even || n < 3 || n > 4))) continue; const int md = what == 2 ? 3 : what ? dir : 2; if (rad * md > 60000) continue; int some = 0;
      for (int m = 0; m < nm; m++) { const u16 *pm = PM + (u32)m * nt; int v = 0; if (what == 1) { for (int q = 0; q < n; q++) { const int y = pm[b + q * M]; v += (y - b) % M; } v %= md; } else { for (int q = 0; q < n; q++) to[q] = (pm[b + q * M] - b) / M; v = what ? third(to, n) : oddOf(to, n); } all[nin][m] = v; if (v) some = 1; }
      if (!what && some) even = 0; if (!some) continue; int v = 0; if (what == 1) { for (int q = 0; q < n; q++) v += (HL[HO[c0[b + q * M]]] - b) % M + M - (HL[HO[g[b + q * M]]] - b) % M; v %= md; } else { for (int q = 0; q < n; q++) to[q] = (HL[HO[c0[b + q * M]]] - b) / M; v = what ? third(to, n) : oddOf(to, n); }
      imod[nin] = md; res_[nin] = v; irad[nin] = rad; rc_ += rad * v; rad *= md; nin++; } }
  if (!nin) return 1; for (int m = 0; m < nm; m++) for (int i = 0; i < nin; i++) IV[m * nin + i] = all[i][m]; DI = alloc(rad); u32 *qu = alloc(rad * 4 + 4); if (!qu) return 0; memset(DI, 255, rad); DI[0] = 0; u32 h = 0, t = 0; qu[t++] = 0;
  while (h < t) { const u32 x = qu[h++]; for (int m = 0; m < nm; m++) { u32 y = 0; for (int i = 0; i < nin; i++) { const u32 o = x / irad[i] % imod[i]; y += irad[i] * ((o + IV[m * nin + i]) % imod[i]); } if (DI[y] == 255) { DI[y] = DI[x] + 1; qu[t++] = y; } } }
  return 1;
}
static void stages(void); static int stage(int i);
EX int an_rest(void) { return nin ? DI[rc_] : 0; }
EX void an_begin(const u8 *path, int n) {          // state in an_c0(), goal in an_goal(); a plan to start with (merged turns)
  homes(); invariants(); if (nin) for (int i = 0; i < n; i++) restTurn(path[i], 1); part_ = 0; for (int k = 0; k < nk; k++) ACT[k] = 1; weights(); for (int q = 0; q < np; q++) WQ[q] = CW[KD[REF[q]]]; stages(); for (int i = 0; i < cap; i++) { POS[i] = -1; DIRTY[i] = 1; } nj = -1; nfree = 0; for (int i = cap - 1; i >= 0; i--) FREE[nfree++] = i; hw = 0; L = n; for (int i = 0; i < n; i++) pl[i] = path[i]; memset(A, 0, (u32)nt * cap);
  for (int j = 0; j <= L; j++) { const int p = ORD[j] = FREE[--nfree]; POS[p] = j; if (p >= hw) hw = p + 1; }
  for (int j = L; j >= 0; j--) { u8 *f = F + (u32)ORD[j] * nt; if (j == L) for (int s = 0; s < nt; s++) f[s] = s - BS[s]; else { const u8 *h = F + (u32)ORD[j + 1] * nt; const u16 *m = PM + (u32)pl[j] * nt; for (int s = 0; s < nt; s++) f[s] = h[m[s]]; } for (int s = 0; s < nt; s++) A[(u32)(BS[s] + f[s]) * cap + ORD[j]] = s - BS[s]; }
  const u8 *f = F + (u32)ORD[0] * nt; for (int s = 0; s < nt; s++) c[BS[s] + f[s]] = c0[s]; nwr = 0; Wsum = 0; for (int q = 0; q < np; q++) wp[q] = -1; for (int q = 0; q < np; q++) setWrong(q); bestLen = -1; for (int i = 0; i < 16; i++) st[i] = 0;
}
static u16 mvA[2048], mvB[2048], mvC[2048];
// journal: what the last steps replaced, so that a whole chain of steps can be taken back
#define NJ 48
#define JK 480
static struct { int w0, wn, old, k; u8 t[2 * HC + MAXW]; u16 a[JK], b[JK]; } JR[NJ];
// the turns [w0, w1) become t[0 .. wn); in the end the content of the final index va[e] comes to vb[e]
static int apply(int w0, int w1, const u8 *t, int wn, int k, const u16 *va, const u16 *vb) {
  const int old = w1 - w0, sh = wn - old; if (L + sh > maxL || (!old && !wn) || nfree < wn + 1) return 0;
  if (nj >= 0) { if (nj >= NJ || k > JK) return 0; JR[nj].w0 = w0; JR[nj].wn = wn; JR[nj].old = old; JR[nj].k = k; for (int i = 0; i < old; i++) JR[nj].t[i] = pl[w0 + i]; for (int e = 0; e < k; e++) { JR[nj].a[e] = va[e]; JR[nj].b[e] = vb[e]; } nj++; }
  if (nin) { for (int i = w0; i < w1; i++) restTurn(pl[i], 0); for (int i = 0; i < wn; i++) restTurn(t[i], 1); }
  const int pe = ORD[w1];          // row after the window: does not change
  for (int i = w0 + 1; i < w1; i++) { const int p = ORD[i]; POS[p] = -1; FREE[nfree++] = p; }
  int last = w0, first = ORD[w0];          // rows 0 .. last are renamed
  if (old == 0) { first = FREE[--nfree]; if (first >= hw) hw = first + 1; memcpy(F + (u32)first * nt, F + (u32)pe * nt, nt); for (int x = 0; x < nt; x++) A[(u32)x * cap + first] = A[(u32)x * cap + pe]; }
  else if (wn == 0) { POS[first] = -1; FREE[nfree++] = first; first = -1; last = w0 - 1; }
  if (sh) { memmove(pl + w1 + sh, pl + w1, L - w1); memmove(ORD + w1 + sh, ORD + w1, (L - w1 + 1) * 4); } for (int i = 0; i < wn; i++) pl[w0 + i] = t[i]; L += sh; if (first >= 0) ORD[w0] = first;
  int prev = pe; for (int i = w0 + wn - 1; i > w0; i--) { const int p = FREE[--nfree]; if (p >= hw) hw = p + 1; ORD[i] = p; const int m = pl[i]; const u16 *pm = PM + (u32)m * nt; const u8 *h = F + (u32)prev * nt, *pb = PB + (u32)m * nt; u8 *f = F + (u32)p * nt; for (int s = 0; s < nt; s++) f[s] = h[pm[s]]; for (int x = 0; x < nt; x++) { u8 *a = A + (u32)x * cap; a[p] = pb[BS[x] + a[prev]]; } prev = p; }
  if (sh) { for (int i = w0; i <= L; i++) POS[ORD[i]] = i; } else for (int i = w0; i <= w0 + wn; i++) POS[ORD[i]] = i;
  if (last >= 0) {          // the tracks of the moved pieces get their new ends
    for (int i = 0; i <= last; i++) { const int p = ORD[i]; u8 *f = F + (u32)p * nt; for (int e = 0; e < k; e++) f[BS[va[e]] + A[(u32)va[e] * cap + p]] = vb[e] - BS[vb[e]]; }
    for (int p = 0; p < hw; p++) MSK[p] = (u32)POS[p] <= (u32)last ? 255 : 0; for (int e = 0; e < k; e++) memcpy(TMP + (u32)e * cap, A + (u32)va[e] * cap, hw);
    for (int e = 0; e < k; e++) { u8 *a = A + (u32)vb[e] * cap; const u8 *q = TMP + (u32)e * cap; for (int p = 0; p < hw; p++) a[p] = (q[p] & MSK[p]) | (a[p] & ~MSK[p]); }
  }
  for (int e = 0; e < k; e++) mvC[e] = c[va[e]]; for (int e = 0; e < k; e++) c[vb[e]] = mvC[e]; for (int e = 0; e < k; e++) setWrong(PLC[vb[e]]); st[2]++;
  int a = w0 - 8, z = w0 + wn + 8; if (a < 0) a = 0; if (z > L) z = L; for (int i = a; i <= z; i++) DIRTY[ORD[i]] = 1; return 1;
}
static void undo(void) { const int n = nj; nj = -1; for (int i = n - 1; i >= 0; i--) apply(JR[i].w0, JR[i].w0 + JR[i].wn, JR[i].t, JR[i].old, JR[i].k, JR[i].b, JR[i].a); }
static int commit(int j, const u16 *sx, const u16 *sy, int ns) {          // a word (steps sx -> sy) goes in at place j; window() was called for it before
  int k = 0; const u8 *fj = F + (u32)ORD[j] * nt; for (int i = 0; i < ns; i++) { const int x = sx[i], y = sy[i], kk = KD[x], M = MK[kk], b = KB[kk], ry = REF[PLC[y]], oy = y - ry; for (int o = 0; o < M; o++) { mvA[k] = b + fj[x + o]; mvB[k++] = b + fj[ry + (oy + o) % M]; } }
  return apply(w0, w1, bw + wa, wn, k, mvA, mvB);
}
#define STEPS(u) SX + PS[u], SY + PS[u], PS[(u) + 1] - PS[u]
#define WORD(u) MO + MS[u], MS[(u) + 1] - MS[u]
static inline float gainAt(const u8 *f, const u16 *x, const u16 *y, int n) { float v = 0; for (int k = 0; k < n; k++) { const int b = BS[x[k]], p = b + f[x[k]], q = b + f[y[k]], cl = c[p]; if (cl == g[q]) v += WQ[PLC[q]]; if (cl == g[p]) v -= WQ[PLC[p]]; } return v; }
// what is gained is counted per place: the content of p arrives at q (right or wrong there), the content of p leaves p (which was right or wrong)
static int saveL(int j, const u8 *w, int n) { u8 b[8 + MAXW]; const int h = j < 8 ? j : 8; int k = 0, s = 0, stuck = 0; for (int i = j - h; i < j; i++) b[k++] = pl[i]; for (int i = 0; i < n; i++) { const int k2 = push(b, k, w[i]); if (k2 == k + 1) { if (++stuck == 3) break; } else s += k + 1 - k2; k = k2; } return s; }
static int saveR(int j, const u8 *w, int n) { u8 b[8 + MAXW]; const int h = L - j < 8 ? L - j : 8; int k = 0, s = 0, stuck = 0; for (int i = j + h - 1; i >= j; i--) b[k++] = INV[pl[i]]; for (int i = n - 1; i >= 0; i--) { const int k2 = push(b, k, INV[w[i]]); if (k2 == k + 1) { if (++stuck == 3) break; } else s += k + 1 - k2; k = k2; } return s; }
static float sE; static int sP; static u32 sU;          // best candidate of the scans so far (value with noise, row, word)
static double work_; static double most_ = 6e6; TEST void an_portion(double x) { most_ = x; }          // (work since the portion began, in steps of words; a portion ends when it is above most_)
static void scan(int x, int y, int z) {          // all places where a word takes the content of the final index x to y and that of y to z
  const int k = KD[x], n = NK[k], M = MK[k]; const u8 *ax = A + (u32)x * cap, *ay = A + (u32)y * cap, *az = A + (u32)z * cap; const u32 *bm = BM[k]; int nh = 0; st[0]++;
  if (M == 1) { for (int p = 0; p < hw; p++) { const u32 key = ((u32)ax[p] * n + ay[p]) * n + az[p]; hit[nh] = p; nh += (bm[key >> 5] >> (key & 31)) & 1; } }
  else { const u8 *ro = ROT[k]; for (int p = 0; p < hw; p++) { const u32 a = ax[p], q = a / M; const u8 *r = ro + (a - q * M) * n; const u32 key = (q * n + r[ay[p]]) * n + r[az[p]]; hit[nh] = p; nh += (bm[key >> 5] >> (key & 31)) & 1; } }
  const float g3 = lam * 3 * CW[k]; u32 wk = hw >> 1;
  for (int h = 0; h < nh; h++) {
    const int p = hit[h], j = POS[p]; if (j < 0) continue; u32 a = ax[p], key; if (M == 1) key = (a * n + ay[p]) * n + az[p]; else { const u32 q = a / M; const u8 *r = ROT[k] + (a - q * M) * n; key = (q * n + r[ay[p]]) * n + r[az[p]]; } const u32 i = rankOf(k, key); const u8 *f = F + (u32)p * nt; if (DIRTY[p]) masks(j);
    for (u32 t = CA[k][i]; t < CA[k][i + 1]; t++) { const u32 u = CL[t]; const int len = MS[u + 1] - MS[u]; const u8 *w = MO + MS[u]; st[1]++; float e = len; if (ML[p] & EXL[u]) e -= saveL(j, w, len); if (MR[p] & EXR[u]) e -= saveR(j, w, len); e -= T * GUM[rnd() >> 20]; const int all = PS[u + 1] - PS[u], ns_ = SGI ? AC[SGI[u]] : all; wk += ns_ + 12; if (all <= 3 && e - g3 >= sE) continue; e -= lam * gainAt(f, SX + PS[u], SY + PS[u], ns_); if (e < sE) { sE = e; sP = p; sU = u; } }
  }
  work_ += wk;
}
static int take(void) { const int j = POS[sP]; const u32 u = sU; window(j, WORD(u)); return commit(j, STEPS(u)); }
static int home(int k) { const u32 a = HO[k], n = HO[k + 1] - a; if (!n) return -1; for (int t = 0; t < 4; t++) { const int z = HL[a + (n > 1 ? below(n) : 0)]; if (c[z] != k) return z; if (n == 1) break; } return -1; }          // a home of class k where something else is
static int twin(int k, int x, int y) { const u32 a = HO[k], n = HO[k + 1] - a; for (int t = 0; t < 4 && n > 1; t++) { const int z = HL[a + below(n)]; if (PLC[z] != PLC[x] && PLC[z] != PLC[y]) return z; } return -1; }          // any home of class k: two pieces change places by one 3-cycle when the third one looks like one of them
static int other(int k, int x, int y) { for (int t = 0; t < 12; t++) { int z; if (nwr > 2 && (rnd() & 3)) { const int q = wl[below(nwr)]; if (KD[REF[q]] != k) continue; z = REF[q] + below(MK[k]); } else z = KB[k] + below(NK[k]); if (PLC[z] != PLC[x] && (y < 0 || PLC[z] != PLC[y])) return z; } return -1; }
static int chain(int x, int *yy, int *zz) {          // for the wrong piece at x: the home it wants, and the home that the piece there wants; now and then (or when that is no 3-cycle) another wrong place instead
  const int k = KD[x]; const u32 r = rnd() & 15; int y = r == 0 ? other(k, x, -1) : home(c[x]); if (y >= 0 && PLC[y] == PLC[x]) y = other(k, x, -1); if (y < 0) return 0;
  int z = r == 1 ? other(k, x, y) : home(c[y]); if (z >= 0 && PLC[z] == PLC[x] && (r & 2)) z = twin(c[y], x, y); if (z < 0 || PLC[z] == PLC[y] || (PLC[z] == PLC[x] && (rnd() & 1))) z = other(k, x, y); if (z < 0) return 0; *yy = y; *zz = z; return 1;
}
static int stepScan(void) { const int x = REF[wl[below(nwr)]]; int y, z; if (!chain(x, &y, &z)) return 0; sE = -T * GUM[rnd() >> 20]; sP = -1; scan(x, y, z); if (sP < 0) return 0; if (take()) { st[4]++; return 1; } return 0; }
static int stepTurn(void) {          // a single turn, sometimes the inverse of its neighbour (takes it out)
  const int j = below(L + 1); u8 m = j && !(rnd() & 3) ? INV[pl[j - 1]] : below(nm); const u32 a = TR[m]; float e = -lam * gainAt(F + (u32)ORD[j] * nt, TX + a, TY + a, TR[m + 1] - a); const float thr = T * EXPO[rnd() >> 20]; st[3]++; if (nin) e += mu_ * ((int)DI[restAfter(m)] - (int)DI[rc_]); if (e - 1 > thr) return 0; const int dl = window(j, &m, 1); if (e + dl > thr) return 0; if (commit(j, TX + a, TY + a, TR[m + 1] - a)) { st[5]++; return 1; } return 0;
}
static int stepRemove(void) {          // a word that takes turns out
  if (L < 4) return 0; const int j = 3 + below(L - 2); int dl; const int u = undoWord(j, &dl); if (u < 0) return 0; const float e = dl - lam * gainAt(F + (u32)ORD[j] * nt, STEPS(u)); st[6]++; if (e > T * EXPO[rnd() >> 20]) return 0; window(j, WORD(u)); if (commit(j, STEPS(u))) { st[7]++; return 1; } return 0;
}
static void stepSwap(void) {          // two neighbours that commute change places
  if (L < 2) return; const int j = 1 + below(L - 1), a = pl[j - 1], b = pl[j]; if (!COMM[LAY[a] * nl + LAY[b]]) return; pl[j - 1] = b; pl[j] = a; const int p = ORD[j], pn = ORD[j + 1]; const u16 *pm = PM + (u32)a * nt; const u8 *pb = PB + (u32)a * nt; u8 *f = F + (u32)p * nt, *h = F + (u32)pn * nt; for (int s = 0; s < nt; s++) f[s] = h[pm[s]]; for (int x = 0; x < nt; x++) { u8 *q = A + (u32)x * cap; q[p] = pb[BS[x] + q[pn]]; } int lo = j - 8, hi = j + 8; if (lo < 0) lo = 0; if (hi > L) hi = L; for (int i = lo; i <= hi; i++) DIRTY[ORD[i]] = 1; st[8]++;
}
static float pT = 0.3f, pR = 0.3f, pS = 0.02f;
TEST void an_mix(float turns, float remove, float swap) { pT = turns; pR = remove; pS = swap; }
static void keep(void) { if (!nwr && !part_ && (bestLen < 0 || L < bestLen)) { bestLen = L; memcpy(best, pl, L); } }
// n steps at price lam_ and temperature T_; the shortest complete plan is remembered.  Returns the number of wrong pieces
TEST int an_run(u32 n, float lam_, float T_) {
  lam = lam_; T = T_; const u32 tT = pT * 65536.f, tS = tT + (u32)(pS * 65536.f), tR = tS + (u32)(pR * 65536.f); keep();
  for (u32 i = 0; i < n; i++) { const u32 r = rnd() >> 16; int ch = 0; if (r < tT) ch = stepTurn(); else if (r < tS) stepSwap(); else if (r < tR || !nwr) ch = stepRemove(); else ch = stepScan(); if (ch && !nwr) keep(); }
  return nwr;
}
static float closing = 1.6f; TEST void an_closing(float x) { closing = x; }
static int wrongOfKind(int k) { int n = 0; for (int i = 0; i < nwr; i++) if (KD[REF[wl[i]]] == k) n++; return n; }
static int touches(u32 u, int k) { for (u32 i = PS[u]; i < PS[u + 1]; i++) if (KD[SX[i]] == k) return 1; return 0; }
// one exchange: nr words (or what is left of them) are taken out, the wrong pieces go home by the best words anywhere; kept when turns + lx * (weight of the wrong pieces) grows by no more than chance allows (Ta), else
// everything is taken back.  Works on complete plans (then it makes them shorter) and on plans that are stuck with a few wrong pieces.  fk >= 0: only the pieces of this kind count until they are all home (their words
// disturb others, which come later)
static int exchange(int nr, float Ta, float lx, int fk) {
  const float E0 = L + lx * Wsum, lim = E0 + Ta * EXPO[rnd() >> 20] + 1e-3f, end = fk >= 0 ? closing * (bestL[fk] + lx * (bestR[fk] + 1)) : 0; const int L0 = L, n0 = nwr; int kind = fk >= 0 ? fk : nwr ? KD[REF[wl[below(nwr)]]] : -1, done = 0, at = -1; nj = 0; st[9]++;          // (end: the last two pieces of such a kind cost two words, more than their weight says)
  for (int t = 0; t < 40 && done < nr && L > 4; t++) { int j = at >= 0 && (rnd() & 1) ? at + (int)below(25) - 12 : 3 + (int)below(L - 2); if (j < 3 || j > L) continue; int dl; const int u = undoWord(j, &dl); if (u < 0) continue; if (kind >= 0 && !touches(u, kind) && (fk >= 0 || (rnd() & 7))) continue; window(j, WORD(u)); at = w0; if (!commit(j, STEPS(u))) break; if (kind < 0) kind = KD[SX[PS[u]]]; done++; }
  const int free_ = fk >= 0 ? nwr - wrongOfKind(fk) : 0; int ok = done > 0 || nr == 0; for (int s = 0; ok && nwr > free_; s++) {
    if (s > 3 + done + (nwr - free_) / 2 || s > 24 || nj >= NJ - 1) break; sE = 1e9f; sP = -1; int left = nwr < 9 ? nwr : 9; const int off = below(nwr), foc = fk >= 0 && wrongOfKind(fk) > 0; if (fk >= 0 && !foc) break;
    for (int t = 0; t < nwr && left > 0; t++) { const int x = REF[wl[(off + t) % nwr]]; if (foc && KD[x] != fk) continue; left--; int y, z; if (chain(x, &y, &z)) scan(x, y, z); } if (sP < 0 || !take()) break; if (L > lim + end) break;
  }
  if (ok && L + lx * Wsum <= lim + (fk >= 0 && !wrongOfKind(fk) ? end : 0)) { nj = -1; st[10]++; if (L < L0 || nwr < n0) st[11]++; return 1; } undo(); return 0;
}
TEST int an_exchange(u32 n, float lam_, float T_, float Ta, float lx, float two) { lam = lam_; T = T_; keep(); const u32 t2 = two * 65536.f; for (u32 i = 0; i < n && work_ < most_; i++) { const u32 r = rnd() >> 16; if ((r & 15) == 0) stepSwap(); if (exchange(nwr && (r & 16) ? 0 : 1 + (r < t2) + (r < t2 / 4), Ta, lx, -1)) keep(); } return nwr; }
// a piece that only twists in its place and is wrong: the turn that puts it right, at the place of the plan where it does least harm
static int fixTwist(int q) {
  const int r = REF[q], M = MK[KD[r]]; if (M == 1) return 0; float eb = 1e9f; int bj = -1, bm = 0; const int k = KD[r], B = KB[k]; for (int m = 0; m < nm; m++) { const u16 *pm = PM + (u32)m * nt; for (int s = r; ; s += M) {          // places in the plan where turn m twists the piece that ends at q: the piece may be anywhere then
      if (s != r) break; for (int j = 0; j <= L; j++) { const int at = B + A[(u32)r * cap + ORD[j]], t = pm[at], ra = REF[PLC[at]]; if (t == at || REF[PLC[t]] != ra) continue; const int o = (t - at + M) % M; if (c[r + (M - o) % M] != g[r]) continue; const u32 a = TR[m]; const float e = -lam * gainAt(F + (u32)ORD[j] * nt, TX + a, TY + a, TR[m + 1] - a) - T * GUM[rnd() >> 20]; if (e < eb) { eb = e; bj = j; bm = m; } } } }
  if (bj < 0) return 0; const u8 w = bm; const u32 a = TR[bm]; window(bj, &w, 1); return commit(bj, TX + a, TY + a, TR[bm + 1] - a);
}
// a rest is left: the turn that brings it nearer to zero, at the place of the plan where it does least harm
static int fixRest(void) {
  float eb = 1e9f; int bj = -1, bm = 0; for (int m = 0; m < nm; m++) { if (DI[restAfter(m)] >= DI[rc_]) continue; const u32 a = TR[m]; for (int j = 0; j <= L; j++) { const float e = -lam * gainAt(F + (u32)ORD[j] * nt, TX + a, TY + a, TR[m + 1] - a) - T * GUM[rnd() >> 20]; if (e < eb) { eb = e; bj = j; bm = m; } } }
  if (bj < 0) return 0; const u8 w = bm; const u32 a = TR[bm]; window(bj, &w, 1); return commit(bj, TX + a, TY + a, TR[bm + 1] - a);
}
static int lonely(int k) { for (int i = 0; i < nwr; i++) if (KD[REF[wl[i]]] == k) return wl[i]; return -1; }
// the kinds without a pure 3-cycle: n tries to bring the last few of them home while the other kinds are still open; returns how many of them are wrong
TEST int an_hard(u32 n, float lam_, float T_) {
  lam = lam_; T = T_; int tot = 0; for (int k = 0; k < nk; k++) { if (!ACT[k] || (pureK[k] && MK[k] == 1)) continue; if (NK[k] == MK[k]) { if (wrongAt(PLC[KB[k]])) { fixTwist(PLC[KB[k]]); tot += wrongAt(PLC[KB[k]]); } continue; } int w = wrongOfKind(k); if (w == 1 && MK[k] > 1 && fixTwist(lonely(k))) w = wrongOfKind(k); for (u32 i = 0; i < n && w > 0 && w <= 6 && work_ < most_; i++) if (exchange(rnd() & 1, T_, lam_, k)) w = wrongOfKind(k); tot += w; } if (!nwr) keep(); return tot;
}
// ---------------------------------------------------------------- the course of a search
// The kinds of pieces that only words with many side effects can carry come first, alone: as long as the others are open such words cost nothing but their turns.  The search goes in parts, in every part some kinds more count
// (in the order of order(), or by falling price); a part gets time by the number of pieces that are new in it
#define NST 16
static int now_ = -1, nst; static struct { float x, l, t; } SC[12] = { { 0, 1, 0.15f }, { 0.15f, 2, 0.15f }, { 0.9f, 2.5f, 0.15f }, { 1, 4, 0.1f } }; static int nsc = 4; static Set stM[NST]; static float stT[NST], stS[NST]; static float minT = 0.06f, lastT = 1, vA = 20, vB = 4; static int fixedSt = 0, few_ = 200, twP = 0; TEST void an_twist(int part) { twP = part; }          // (part in which the pieces that only twist begin to count)

EX void an_sched(int i, float x, float l, float t) { SC[i].x = x; SC[i].l = l; SC[i].t = t; nsc = i + 1; }          // price of a wrong piece and temperature over the time x = 0 .. 1 of a part: skeleton, words, the last pieces
TEST void an_parts(float group, float cut, float least, float last, float va, float vb, int few) { few_ = few; grp = group; cutF = cut; minT = least; lastT = last; vA = va; vB = vb; fixedSt = 0; }          // group = least share of all pieces that is new in a part (0: by the prices va, vb), least = least share of the time, last = factor for the last part
TEST void an_group(int i, u32 lo, float t) { stM[i] = (Set){ { lo } }; stS[i] = t; fixedSt = i + 1; }          // (tests: the kinds that are new in part i, share of the time or 0)
static int stage(int i) {
  int n = 0; for (int k = 0; k < nk; k++) { ACT[k] = has(&stM[i], BT[k]); n += ACT[k]; } part_ = n < nk; weights(); if (SGI) for (int s = 0; s < nsg; s++) { int c_ = 0, a = 0; for (int r = 0; r <= nord; r++) for (int k = 0; k < nk; k++) if (kr[k] == r && SG[s].n[k]) { c_ += SG[s].n[k]; if (ACT[k]) a = c_; } AC[s] = a; } nwr = 0; Wsum = 0; for (int q = 0; q < np; q++) { wp[q] = -1; WQ[q] = CW[KD[REF[q]]]; } for (int q = 0; q < np; q++) setWrong(q); return n;
}
static float tS, end_;
static void stages(void) {
  const Set no = { { 0 } }; Set tw = no, all = no, rest = no, m = no; int tot = 0; for (int k = 0; k < nk; k++) { add(&all, BT[k]); add(NK[k] == MK[k] ? &tw : &rest, BT[k]); tot += NK[k] / MK[k]; } nst = 0; now_ = -1; end_ = 1e30f;
  if (fixedSt) { nst = fixedSt; for (int i = 0; i < nst; i++) for (int j = 0; j < KW; j++) stM[i].w[j] &= all.w[j]; }
  else if (tot < few_) { stM[nst++] = rest; }          // (few pieces: there is time to anneal the whole)
  else if (grp > 0) { for (int i = 0; i < nord; i++) { if (cut_[i] && !none(&m) && nst < NST - 1) { stM[nst++] = m; m = no; } add(&m, BT[ord_[i]]); } stM[nst++] = m; }
  else for (int i = 0; i < 3; i++) { const float v = i == 0 ? vA : i == 1 ? vB : 0; Set x = no; for (int k = 0; k < nk; k++) if (NK[k] != MK[k] && bestV[k] >= v && !has(&m, BT[k])) add(&x, BT[k]); if (!none(&x)) { stM[nst++] = x; join(&m, &x); } }
  if (!nst) stM[nst++] = no; join(&stM[twP < nst ? twP : nst - 1], &tw); float sum = 0; m = no; for (int i = 0; i < nst; i++) { int n = 0; for (int k = 0; k < nk; k++) if (has(&stM[i], BT[k])) n += NK[k] / MK[k]; stT[i] = fixedSt && stS[i] > 0 ? stS[i] : (float)n / tot; if (stT[i] < minT) stT[i] = minT; if (i == nst - 1) stT[i] *= lastT; sum += stT[i]; join(&m, &stM[i]); stM[i] = m; } stM[nst - 1] = all; for (int i = 0; i < nst; i++) stT[i] /= sum;
}
EX float an_end(void) { return end_; }          // when the search wants to stop
static void anneal(u32 n, float x) {
  int i = 1; while (i < nsc - 1 && SC[i].x < x) i++; float f = (x - SC[i - 1].x) / (SC[i].x - SC[i - 1].x); f = f < 0 ? 0 : f > 1 ? 1 : f; const float l = SC[i - 1].l + f * (SC[i].l - SC[i - 1].l), t = SC[i - 1].t + f * (SC[i].t - SC[i - 1].t);
  int tot = 0; for (int k = 0; k < nk; k++) if (ACT[k]) tot += NK[k] / MK[k]; float w = nwr / (0.6f * tot); if (w > 1) w = 1; an_mix((part_ ? 0.6f : 0.95f) * w + 0.02f, 0.3f * (1 - w), 0.01f); an_run(n, l, t); static u32 turn; if (l >= 1.3f && (++turn & 7) == 0) an_hard(4, l, t);
}
static void finish(u32 n, float f, float late) {          // f = 0 .. 1; no complete plan yet: the price of the wrong pieces rises (late = 0 .. 1) until the last ones come home at any cost
  for (int i = 0; i < 4 && nin && DI[rc_] && DI[rc_] < 255; i++) if (!fixRest()) break; const int none = part_ ? nwr > 0 : bestLen < 0; if (none) an_hard(4, 4, 0.3f); an_exchange(n >> 2, 2.5f, 0.3f, 0.5f - 0.4f * f, none ? 4 + 12 * late : 4, 0.5f);
}
// one portion of work at the time t of ms (the last share ex of it: exchanges); goes on after ms as long as it is called.  Length of the best plan or -1
EX int an_part(u32 n, float t, float ms, float ex) {
  work_ = 0; const float T1 = ms * (1 - ex); if (now_ < 0) { tS = t; stage(now_ = 0); keep(); }
  if (now_ < nst - 1) { const float u = (t - tS) / (T1 * stT[now_]); if (u < 0.75f) anneal(n, u / 0.75f); else if (u < 1 || (nwr && u < 4)) finish(n, u < 1 ? (u - 0.75f) / 0.25f : 1, u < 0.9f ? (u - 0.75f) / 0.15f : 1); else { tS = t; stage(++now_); keep(); } return bestLen; }
  const float D0 = T1 * stT[now_], D = T1 - tS > D0 ? T1 - tS : D0, x = (t - tS) / D; end_ = tS + D + ms * ex; if (x < 1) anneal(n, x); else { const float f = (t - tS - D) / (ms * ex + 1), l = (t - tS - D) / (ms * 0.3f); finish(n, f > 1 ? 1 : f, l > 1 ? 1 : l); } return bestLen;
}
// A complete plan (an_begin with it) gets shorter: x = 0 .. 1 of one round: the price of a wrong piece goes from la to lb at the temperature t, so a part of the words is taken out and replaced, then everything comes home again
TEST int an_polish(u32 n, float x, float la, float lb, float t) {
  work_ = 0; if (now_ != nst - 1) { stage(now_ = nst - 1); keep(); } if (x < 0.8f) { const float l = la + (lb - la) * x / 0.8f; an_mix(0.02f + 0.9f * nwr / (0.6f * np), 0.3f, 0.01f); an_run(n, l, t); } else { const float f = (x - 0.8f) / 0.2f; finish(n, f, f); } return bestLen;
}
EX int an_left(int k) { int n = 0; for (int q = 0; q < np; q++) if (KD[REF[q]] == k && wp[q] >= 0) n++; return n; }          // wrong pieces of kind k now
TEST int an_len(void) { return L; }
TEST u8 *an_path(void) { return pl; }
EX int an_best(void) { return bestLen; }
EX u8 *an_bpath(void) { return best; }
TEST double an_stat(int i) { return st[i]; }
TEST float an_wsum(void) { return Wsum; }
// all tables against the plan (tests): 0 = right
TEST int an_check(void) {
  for (int j = L; j >= 0; j--) { const int p = ORD[j]; if (POS[p] != j) return 1; const u8 *f = F + (u32)p * nt; for (int s = 0; s < nt; s++) { int t = s; if (j < L) t = BS[s] + F[(u32)ORD[j + 1] * nt + PM[(u32)pl[j] * nt + s]]; if (BS[s] + f[s] != t) return 2; if (A[(u32)t * cap + p] != s - BS[s]) return 3; } }
  for (int s = 0; s < nt; s++) if (c[BS[s] + F[(u32)ORD[0] * nt + s]] != c0[s]) return 4; int w = 0; for (int q = 0; q < np; q++) { if (wrongAt(q)) w++; if (wrongAt(q) != (wp[q] >= 0)) return 5; } return w == nwr ? 0 : 6;
}
