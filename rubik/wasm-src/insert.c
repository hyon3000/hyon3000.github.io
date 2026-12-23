// Kernel of the insertion engine (insert-core.js): completes and shortens plans of a permutation puzzle by putting short words that move few pieces (the "library") in at the best places of the plan.
// A word put in at place i acts on the end of the plan as its conjugate by the rest of the plan, so every place gives other pieces; it cancels with its neighbours (also through layers that commute), and the place
// between two turns that commute is also tried in the other order.  The value of a word at a place = the weights of the pieces it brings home minus those it takes away (pieces that look the same are one class,
// so any of them may go anywhere).  Beam over the number of pieces still wrong: for every number the shortest plans are kept (at most `same` with the same end), each is extended by every word at every place
// that brings more home than it breaks.  The contents are classes (u8), the slots 16 bits.  Built by kern.py into ../insert-kern.js (WebAssembly and, by wasm2js, plain JavaScript with the same answers);
// compiles as C for offline tools too (-DNATIVE).  No libc.
typedef unsigned char u8; typedef unsigned short u16; typedef short i16; typedef unsigned int u32; typedef signed char i8; typedef unsigned long long u64;
#ifdef NATIVE
#define EX
#include <stdlib.h>
#include <string.h>
static u8 *HB; static unsigned long hp, hcap;
static void *alloc(u32 n) { if (!HB) { hcap = 3ul << 30; HB = (u8 *)malloc(hcap); } unsigned long p = (hp + 15) & ~15ul; if (p + n > hcap) return 0; hp = p + n; return HB + p; }
static void reset(void) { hp = 0; }
static u32 mark(void) { return (u32)hp; }
static void release(u32 p) { hp = p; }
#else
#define EX __attribute__((visibility("default")))
extern u8 __heap_base; static u32 hp;
static int need(u32 end) { u32 have = (u32)__builtin_wasm_memory_size(0) << 16; if (end <= have) return 1; u32 pg = (end - have + 65535) >> 16; return __builtin_wasm_memory_grow(0, pg + 64) != (unsigned long)-1 || __builtin_wasm_memory_grow(0, pg) != (unsigned long)-1; }
EX void reset(void) { hp = ((u32)&__heap_base + 15) & ~15u; }
EX void *alloc(u32 n) { if (!hp) reset(); u32 p = (hp + 15) & ~15u; if (p + n < p || !need(p + n)) return 0; hp = p + n; return (void *)p; }
EX u32 mark(void) { if (!hp) reset(); return hp; }          // everything allocated after a mark is given back by release(mark)
EX void release(u32 p) { hp = p; }
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 4) { *(u32 *)p = w; p += 4; n -= 4; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } while (n) { *a++ = *b++; n--; } return d; }
#endif
#define MAXO 256           // kinds of places
#define HC 12              // turns looked at on both sides of a place for the cancellation

// ---------------------------------------------------------------- model
// d slots, np places (= homes of the pieces; pf[po[q] .. po[q + 1]) = slots of place q, the first is its reference slot), nm moves (perm[m * d + s] = slot the content of s goes to), nl layers (lay[m]), mul[a * nm + b] =
// a, then b (one layer): the move, -1 = nothing left, -2 = no single move; comm[a * nl + b] = 1: layers a and b commute (a != b); kind[q] = kind of place q (places that pieces share), wt[q] = weight; cls[s] = class of
// the content that sits in slot s in the solved state (pieces that look the same: same classes), nc = number of classes
static int d, np, nm, nl, no, nc, anyc; static const u16 *PM; static const u8 *LAY, *COMM; static const i16 *MUL;
static u16 *REF, *PLC; static u8 *KIND, *WT; static int osz[MAXO], oslot[MAXO]; static u32 obase[MAXO], ncode; static u16 *olist[MAXO], *oslots[MAXO]; static u32 *cOf; static u16 *lidx, *cA, *cB; static u32 *ZT;
static u8 *tmp8; static u16 *tmp16; static i16 *INV;
EX u32 ins_model(int d_, int np_, int nm_, int nl_, int nc_, const u16 *perm, const u8 *lay, const i16 *mul, const u8 *comm, const u16 *po, const u16 *pf, const u8 *kind, const u8 *wt, const u8 *cls) {
  d = d_; np = np_; nm = nm_; nl = nl_; nc = nc_; PM = perm; LAY = lay; MUL = mul; COMM = comm; KIND = (u8 *)kind; WT = (u8 *)wt; anyc = 0; for (int a = 0; a < nl; a++) for (int b = 0; b < nl; b++) if (a != b && comm[a * nl + b]) anyc = 1;
  REF = alloc(np * 2); PLC = alloc(d * 2); lidx = alloc(d * 2); cOf = alloc(np * 4); tmp8 = alloc(d + 16); tmp16 = alloc(np * 2 + 16); INV = alloc(nm * 2 + 2); if (!INV) return 0;
  for (int a = 0; a < nm; a++) { INV[a] = -1; for (int b = 0; b < nm; b++) if (mul[a * nm + b] == -1) INV[a] = b; }
  no = 0; for (int q = 0; q < np; q++) { REF[q] = pf[po[q]]; for (u32 j = po[q]; j < po[q + 1]; j++) PLC[pf[j]] = q; if (kind[q] + 1 > no) no = kind[q] + 1; } if (no > MAXO) return 0;
  // the code of a step "the piece in place q goes with its reference facelet to slot y": places and slots numbered inside their kind
  int cp[MAXO], cs[MAXO]; for (int o = 0; o < no; o++) cp[o] = cs[o] = 0; for (int q = 0; q < np; q++) cp[kind[q]]++; for (int s = 0; s < d; s++) cs[kind[PLC[s]]]++;
  u32 c = 0; for (int o = 0; o < no; o++) { osz[o] = cp[o]; oslot[o] = cs[o]; obase[o] = c; c += (u32)cp[o] * cs[o]; olist[o] = alloc(cp[o] * 2 + 2); oslots[o] = alloc(cs[o] * 2 + 2); if (!oslots[o]) return 0; cp[o] = cs[o] = 0; } ncode = c;
  for (int q = 0; q < np; q++) { int o = kind[q]; olist[o][cp[o]++] = q; } for (int s = 0; s < d; s++) { int o = kind[PLC[s]]; oslots[o][cs[o]] = s; lidx[s] = cs[o]++; }
  for (int o = 0; o < no; o++) for (int i = 0; i < osz[o]; i++) cOf[olist[o][i]] = obase[o] + (u32)i * oslot[o];
  cA = alloc(ncode * 2 + 2); cB = alloc(ncode * 2 + 2); if (!cB) return 0; for (int o = 0; o < no; o++) for (int i = 0; i < osz[o]; i++) for (int j = 0; j < oslot[o]; j++) { u32 k = obase[o] + (u32)i * oslot[o] + j; cA[k] = REF[olist[o][i]]; cB[k] = oslots[o][j]; }
  // hash of an arrangement: one random number per (place, class seen at its reference slot), the same number read from every slot of that placement: ZT[slot * nc + class]
  ZT = alloc((u32)d * nc * 4); u32 *RZ = alloc((u32)np * nc * 4); u16 *q = alloc((u32)d * 64 * 2); u8 *sn = alloc(d); if (!sn) return 0; memset(ZT, 0, (u32)d * nc * 4); u32 r = 88172645u; for (u32 i = 0; i < (u32)np * nc; i++) { r ^= r << 13; r ^= r >> 17; r ^= r << 5; RZ[i] = r; }
  for (int h = 0; h < np; h++) {
    const int f = po[h + 1] - po[h]; memset(sn, 0, d); int n = 1; for (int j = 0; j < f; j++) q[j] = pf[po[h] + j]; sn[q[0]] = 1;
    for (int i = 0; i < n; i++) { const u16 *t = q + i * f; const int R = PLC[t[0]]; int j0 = 0; for (int j = 0; j < f; j++) if (t[j] == REF[R]) j0 = j; const u32 v = RZ[R * nc + cls[pf[po[h] + j0]]]; for (int j = 0; j < f; j++) ZT[t[j] * nc + cls[pf[po[h] + j]]] = v;
      for (int m = 0; m < nm; m++) { const u16 *p = PM + m * d; if (sn[p[t[0]]] || (n + 1) * f > d * 64) continue; sn[p[t[0]]] = 1; u16 *w = q + n * f; for (int j = 0; j < f; j++) w[j] = p[t[j]]; n++; } }
  }
  return ncode;
}
EX u32 ins_code(int a, int b) { return cOf[PLC[a]] + lidx[b]; }          // a = reference slot of a place, b = slot of the same kind

// ---------------------------------------------------------------- library: word u = moves mo[ms[u] .. ms[u + 1]), steps co[ps[u] .. ps[u + 1])
static int nw; static const u32 *MS, *PS; static const u8 *MO; static const u32 *CO; static u32 *EXL, *EXR; static u8 *WL; static u64 *SM; static u8 *ND; static int filt; static u32 *IX, *LI; static u32 *STAMP, tick;
static u32 sideMask(const u8 *w, int n, int dir) { u32 m = 0; for (int i = 0; i < n; i++) { int x = LAY[w[dir > 0 ? i : n - 1 - i]], ok = 1; for (int j = 0; j < i && ok; j++) { int y = LAY[w[dir > 0 ? j : n - 1 - j]]; if (y == x || !COMM[x * nl + y]) ok = 0; } if (ok) m |= 1u << (x & 31); if (!anyc) break; } return m; }          // layers that can come first (last)
EX void ins_filter(int percent) { filt = percent; }          // before the library is made: a word is looked at only when this part of the places it touches is wrong (0 = off; few good words are lost at 50)
EX int ins_lib(int n, const u32 *ms, const u8 *mo, const u32 *ps, const u32 *co) {
  nw = n; MS = ms; MO = mo; PS = ps; CO = co; EXL = alloc(n * 4 + 4); EXR = alloc(n * 4 + 4); WL = alloc(n + 4); if (!WL) return 0;
  for (int u = 0; u < n; u++) { WL[u] = ms[u + 1] - ms[u]; EXL[u] = sideMask(mo + ms[u], WL[u], 1); EXR[u] = sideMask(mo + ms[u], WL[u], -1); }
  SM = 0; if (np <= 128) {          // SM = the places a word touches; ND = so many of them have to be wrong before the word is looked at (ins_filter)
    SM = alloc((u32)n * 16 + 16); ND = alloc(n + 4); if (!ND) return 0; for (int u = 0; u < n; u++) { u64 a = 0, b = 0; for (u32 i = ps[u]; i < ps[u + 1]; i++) { const int q = PLC[cA[co[i]]]; if (q < 64) a |= 1ull << q; else b |= 1ull << (q - 64); } SM[2 * u] = a; SM[2 * u + 1] = b; ND[u] = ((ps[u + 1] - ps[u]) * filt + 99) / 100; }
  }
  STAMP = alloc(n * 4 + 4); if (!STAMP) return 0; memset(STAMP, 0, n * 4); tick = 0;
  const u32 tot = ps[n]; IX = alloc((ncode + 2) * 4); LI = alloc(tot * 4 + 4); if (!LI) return 0; memset(IX, 0, (ncode + 2) * 4); for (u32 i = 0; i < tot; i++) IX[co[i] + 2]++; for (u32 i = 2; i < ncode + 2; i++) IX[i] += IX[i - 1];
  for (int u = 0; u < n; u++) for (u32 i = ps[u]; i < ps[u + 1]; i++) LI[IX[co[i] + 1]++] = u;
  return 1;
}

// library from words (one per symmetry class is enough): every word is copied by the ns symmetries (mp[s * nm + m] = move, sp[s * d + x] = slot; the first one should be the identity) and, if `inverse`, also inverted; at most
// `alt` words for one permutation, none longer than the first one + slack; words that move more than maxPieces places or are longer than maxLen are left out.  The base words: moves bmo[bms[i] .. bms[i + 1]), shortest
// first.  Returns the number of words (-1: no memory)
static u32 mixA(u32 x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
static u32 mixB(u32 x) { x ^= x >> 17; x *= 0xed5ad4bbu; x ^= x >> 11; x *= 0xac4c1b51u; x ^= x >> 15; x *= 0x31848babu; x ^= x >> 14; return x; }
static u32 *HT; static u32 hmask, hused, hw, nperm;          // permutations: [h1, h2, len | cnt << 8, seq hashes ...]
static u32 *hfind(u32 h1, u32 h2) { u32 i = (h1 ^ (h2 * 0x9e3779b1u)) & hmask; for (;;) { u32 *e = HT + i * hw; if (!e[1]) return e; if (e[0] == h1 && e[1] == h2) return e; i = (i + 1) & hmask; } }
static int hgrow(void) { u32 *old = HT, om = hmask; hmask = hmask * 2 + 1; HT = alloc((hmask + 1) * hw * 4); if (!HT) return 0; memset(HT, 0, (hmask + 1) * hw * 4); for (u32 i = 0; i <= om; i++) { u32 *e = old + i * hw; if (!e[1]) continue; u32 *f = hfind(e[0], e[1]); for (u32 j = 0; j < hw; j++) f[j] = e[j]; } return 1; }
EX u32 ins_nperm(void) { return nperm; }

EX int ins_words(int nb, const u8 *bmo, const u32 *bms, int ns, const u8 *mp, const u16 *sp, int inverse, int alt, int slack, int maxPieces, int maxLen) {
  if (ns > 255 || ns < 1 || nb >= (1 << 23)) return -1; if (alt < 1) alt = 1; if (alt > 16) alt = 16; hw = 3 + alt; hmask = 65535; hused = 0; nperm = 0; HT = alloc((hmask + 1) * hw * 4); u16 *spi = alloc((u32)ns * d * 2 + 2), *r = alloc(d * 2), *ri = alloc(d * 2), *X = alloc(d * 2), *Q = alloc(np * 2 + 2); u8 *mk = alloc(np + 4);
  u32 acap = 1 << 16, an = 0, *acc = alloc(acap * 4); if (!acc || !mk) return -1; memset(HT, 0, (hmask + 1) * hw * 4); memset(mk, 0, np);
  for (int s = 0; s < ns; s++) for (int x = 0; x < d; x++) spi[s * d + sp[s * d + x]] = x;
  u32 totM = 0, totC = 0; const int ni = inverse ? 2 : 1;
  for (int pass = 0; pass < 2; pass++) {
    u8 *MOf = 0; u32 *MSf = 0, *PSf = 0, *COf = 0; u32 ai = 0, wn = 0, mo = 0, co = 0;
    if (pass) { MSf = alloc((an + 1) * 4); PSf = alloc((an + 1) * 4); MOf = alloc(totM + 16); COf = alloc(totC * 4 + 16); if (!COf) return -1; MSf[0] = PSf[0] = 0; }
    for (int b = 0; b < nb; b++) {
      const u8 *w = bmo + bms[b]; const int L = bms[b + 1] - bms[b]; if (L <= 0 || L > maxLen) continue; int okInv = 1; for (int j = 0; j < L; j++) if (INV[w[j]] < 0) okInv = 0;
      if (pass && (ai >= an || (acc[ai] >> 9) != (u32)b)) continue;
      for (int x = 0; x < d; x++) r[x] = x; for (int j = 0; j < L; j++) { const u16 *p = PM + w[j] * d; for (int x = 0; x < d; x++) r[x] = p[r[x]]; }
      int nx = 0, nq = 0; for (int x = 0; x < d; x++) { ri[r[x]] = x; if (r[x] != x) { X[nx++] = x; if (!mk[PLC[x]]) { mk[PLC[x]] = 1; Q[nq++] = PLC[x]; } } } for (int i = 0; i < nq; i++) mk[Q[i]] = 0;
      if (!nx || nq > maxPieces) continue;
      for (int s = 0; s < ns; s++) for (int iv = 0; iv < ni; iv++) {
        if (iv && !okInv) continue; const u16 *S = sp + s * d; const u8 *M = mp + s * nm;
        if (!pass) {
          u32 h1 = 0, h2 = 0, q1 = 0, q2 = 0; for (int i = 0; i < nx; i++) { u32 a = S[X[i]], c = S[r[X[i]]]; if (iv) { u32 t = a; a = c; c = t; } const u32 k = a * 65536u + c; h1 += mixA(k); h2 += mixB(k); } if (!h2) h2 = 1;
          for (int j = 0; j < L; j++) { const u32 m = iv ? M[INV[w[L - 1 - j]]] : M[w[j]], k = (u32)j * 256u + m; q1 += mixA(k ^ 0x5bd1e995u); q2 = q2 * 31u + m + 1; } q1 ^= q2 * 0x27d4eb2fu; if (!q1) q1 = 1;
          u32 *e = hfind(h1, h2); if (!e[1]) { e[0] = h1; e[1] = h2; e[2] = L; nperm++; if (++hused * 2 > hmask) { if (!hgrow()) return -1; e = hfind(h1, h2); } }
          const u32 cnt = e[2] >> 8, len0 = e[2] & 255; if ((int)cnt >= alt || L > (int)len0 + slack) continue; int dup = 0; for (u32 j = 0; j < cnt; j++) if (e[3 + j] == q1) dup = 1; if (dup) continue; e[3 + cnt] = q1; e[2] += 256;
          if (an == acap) { u32 *z = alloc(acap * 8); if (!z) return -1; memcpy(z, acc, acap * 4); acc = z; acap *= 2; } acc[an++] = (u32)b << 9 | s << 1 | iv; totM += L; totC += nq;
        } else {
          if (ai >= an || acc[ai] != ((u32)b << 9 | s << 1 | iv)) continue; ai++;
          for (int j = 0; j < L; j++) MOf[mo++] = iv ? M[INV[w[L - 1 - j]]] : M[w[j]];
          for (int i = 0; i < nq; i++) { const int q2 = PLC[S[REF[Q[i]]]], a = REF[q2], x = spi[s * d + a], y = iv ? ri[x] : r[x]; COf[co++] = ins_code(a, S[y]); }
          wn++; MSf[wn] = mo; PSf[wn] = co;
        }
      }
    }
    if (pass) return ins_lib(wn, MSf, MOf, PSf, COf) ? (int)wn : -1;
  }
  return -1;
}

// ---------------------------------------------------------------- plans
static inline int push(u8 *b, int n, int m) { const int l = LAY[m]; for (int k = n - 1; k >= 0; k--) { int q = b[k], lq = LAY[q]; if (lq == l) { int r = MUL[q * nm + m]; if (r == -2) break; if (r >= 0) { b[k] = r; return n; } for (int i = k + 1; i < n; i++) b[i - 1] = b[i]; return n - 1; } if (!COMM[lq * nl + l]) break; } b[n] = m; return n + 1; }
typedef struct { u32 off; int len, w, goal; u32 h; } Plan;
typedef struct { int len, w, goal; u32 h; int up; u32 u; int at; } Cand;          // at = place * 2 + (1: the two turns around the place in the other order); at < 0: the plan `up` itself
static int K, SAME, MAXW, LIMIT, MAXL, ngoal, ixw; static u8 *C0, *GOAL; static Cand *BK; static int *bn, kw[1024];
static u8 *AR; static u32 arcap, aruse; static Plan *PL; static int npl, cpl; static u8 *BEST; static int bestLen, bestGoal;
static u8 *A, *B; static u16 *FT; static i8 *V; static u8 *sa, *sb; static u16 *sf; static u8 *pbuf; static double looks; static u32 nexp;
EX int ins_setup(int k, int same, int maxW, int maxLen, int goals, u32 arena) {
  K = k; SAME = same; MAXW = maxW; MAXL = maxLen; ngoal = goals; BK = alloc((u32)(maxW + 1) * 2 * k * sizeof(Cand)); bn = alloc((maxW + 1) * 4); C0 = alloc(d); GOAL = alloc((u32)d * goals); BEST = alloc(maxLen + 8); pbuf = alloc(maxLen + 64);
  A = alloc((u32)(maxLen + 2) * d); B = alloc((u32)(maxLen + 2) * d); FT = alloc((u32)(maxLen + 2) * d * 2); V = alloc(ncode + 16); sa = alloc(d); sb = alloc(d); sf = alloc(d * 2);
  cpl = arena / 64 + 16; PL = alloc(cpl * sizeof(Plan)); arcap = arena; AR = alloc(arena); ixw = 1 << 30; for (int i = 0; i < 1024; i++) kw[i] = 0; return AR != 0;
}
EX u8 *ins_c0(void) { return C0; }
EX u8 *ins_goal(int g) { return GOAL + (u32)g * d; }
EX void ins_beam(int w, int k) { if (w >= 0 && w < 1024) kw[w] = k > 2 * K ? 2 * K : k; }          // other beam width for one number of wrong pieces
EX void ins_index(int w) { ixw = w; }
static int filtw; EX void ins_few(int w) { filtw = w; }          // from this number of wrong pieces on the test of ins_filter is used
          // up to this number of wrong pieces the words are found through the index (else every word is looked at)
static u32 hashOf(const u8 *c) { u32 h = 0; for (int q = 0; q < np; q++) h += ZT[REF[q] * nc + c[REF[q]]]; return h; }
static void play(const u8 *c0, const u8 *p, int n, u8 *out) { memcpy(out, c0, d); for (int i = 0; i < n; i++) { const u16 *q = PM + p[i] * d; memcpy(tmp8, out, d); for (int s = 0; s < d; s++) out[q[s]] = tmp8[s]; } }
static int wrongs(const u8 *a, const u8 *b) { int w = 0; for (int q = 0; q < np; q++) if (a[REF[q]] != b[REF[q]]) w += WT[q]; return w; }
EX int ins_wrong(const u8 *path, int n, int goal) { u8 *c = A; play(C0, path, n, c); return wrongs(c, GOAL + (u32)goal * d); }
// a candidate enters the bucket of its number of wrong pieces: at most 2 K are kept, sorted by length, at most SAME with the same end
static inline int limitOf(int w) { return bn[w] < 2 * K ? LIMIT : BK[(w * 2 * K) + bn[w] - 1].len; }
static void enter(int w, int len, u32 h, int goal, int up, u32 u, int at) {
  Cand *b = BK + w * 2 * K; int n = bn[w], c = 0, last = -1; for (int i = 0; i < n; i++) if (b[i].h == h && b[i].goal == goal) { c++; last = i; if (b[i].len <= len && c >= SAME) return; }
  if (c >= SAME) { for (int i = last + 1; i < n; i++) b[i - 1] = b[i]; n--; } else if (n == 2 * K) { if (b[n - 1].len <= len) return; n--; }
  int i = n; while (i > 0 && b[i - 1].len > len) { b[i] = b[i - 1]; i--; } b[i].len = len; b[i].w = w; b[i].h = h; b[i].goal = goal; b[i].up = up; b[i].u = u; b[i].at = at; bn[w] = n + 1;
}
static int newPlan(const u8 *p, int len, int w, int goal, u32 h) { if (npl >= cpl || aruse + len > arcap) return -1; Plan *q = PL + npl; q->off = aruse; memcpy(AR + aruse, p, len); aruse += len; q->len = len; q->w = w; q->goal = goal; q->h = h; return npl++; }
static void better(const u8 *p, int len, int goal) { if (len < LIMIT) { memcpy(BEST, p, len); bestLen = len; bestGoal = goal; LIMIT = len; } }
EX void ins_begin(int limit) { for (int w = 0; w <= MAXW; w++) bn[w] = 0; npl = 0; aruse = 0; bestLen = -1; LIMIT = limit; looks = 0; nexp = 0; }
EX int ins_start(const u8 *path, int n, int goal) {          // one start plan (merged on the way); returns its number of wrong pieces (weighted), -1 = no room
  if (n > MAXL) return -1; int k = 0; for (int i = 0; i < n; i++) k = push(pbuf, k, path[i]); u8 *c = A; play(C0, pbuf, k, c); const u8 *g = GOAL + (u32)goal * d; const int w = wrongs(c, g);
  if (w == 0) { better(pbuf, k, goal); return 0; } if (w > MAXW || k >= LIMIT) return w; const int ip = newPlan(pbuf, k, w, goal, hashOf(c)); if (ip < 0) return -1; enter(w, k, PL[ip].h, goal, ip, 0, -1); return w;
}
// the plan s with the word u put in at `at`, merged -> out, returns the length
static int build(const Plan *s, int at, u32 u, u8 *out) {
  const u8 *p = AR + s->off; const int i = at >> 1, sw = at & 1; int n = 0; for (int j = 0; j < (sw ? i - 1 : i); j++) out[n++] = p[j]; if (sw) out[n++] = p[i];
  for (u32 j = MS[u]; j < MS[u + 1]; j++) n = push(out, n, MO[j]); if (sw) n = push(out, n, p[i - 1]); for (int j = sw ? i + 1 : i; j < s->len; j++) n = push(out, n, p[j]); return n;
}
// A[i] = contents before turn i, B[i] = classes wanted there (so that the rest of the plan ends in the goal), FT[i] = slot where the content of a slot ends
static void sides(const u8 *p, int n, const u8 *goal) {
  memcpy(A, C0, d); for (int i = 0; i < n; i++) { const u16 *q = PM + p[i] * d; const u8 *a = A + (u32)i * d; u8 *b = A + (u32)(i + 1) * d; for (int s = 0; s < d; s++) b[q[s]] = a[s]; }
  memcpy(B + (u32)n * d, goal, d); u16 *f = FT + (u32)n * d; for (int s = 0; s < d; s++) f[s] = s;
  for (int i = n - 1; i >= 0; i--) { const u16 *q = PM + p[i] * d; const u8 *b = B + (u32)(i + 1) * d; u8 *a = B + (u32)i * d; const u16 *g = FT + (u32)(i + 1) * d; u16 *e = FT + (u32)i * d; for (int s = 0; s < d; s++) { a[s] = b[q[s]]; e[s] = g[q[s]]; } }
}
// layers that a word can meet on the left (dir -1) / right of place i (through layers that commute)
static u32 sideOf(const u8 *p, int n, int i, int dir) { u32 m = 0; for (int j = dir < 0 ? i - 1 : i, c = 0; j >= 0 && j < n && c < HC; j += dir, c++) { const int x = LAY[p[j]]; int ok = 1; for (int t = dir < 0 ? j + 1 : i; t < (dir < 0 ? i : j) && ok; t++) if (LAY[p[t]] == x || !COMM[LAY[p[t]] * nl + x]) ok = 0; if (ok) m |= 1u << (x & 31); if (!anyc) break; } return m; }
static u8 lw[2 * HC + 4]; static int nlw, nrw;          // the turns around the place (left, right) for lengthAt
static inline int lengthAt(int n, u32 u, u32 ml, u32 mr) {
  const int L = WL[u]; if (!(ml & EXL[u]) && !(mr & EXR[u])) return n + L; u8 b[2 * HC + 300]; int k = 0; for (int j = 0; j < nlw; j++) b[k++] = lw[j]; if (L > 250) return n + L;
  for (u32 j = MS[u]; j < MS[u + 1]; j++) k = push(b, k, MO[j]); for (int j = 0; j < nrw; j++) k = push(b, k, lw[HC + j]); return n - nlw - nrw + k;
}
static const Plan *cs; static int cip, cat; static const u8 *ca, *cb; static const u16 *cf; static u32 cml, cmr;          // the place being looked at
static void hit(u32 u, int gain) {
  const int w = cs->w - gain; if (w < 0 || w > MAXW) return; const int len = lengthAt(cs->len, u, cml, cmr); if (len >= limitOf(w) || len > MAXL) return;
  if (w == 0) { if (len < LIMIT) { const int n = build(cs, cat, u, pbuf); better(pbuf, n, cs->goal); } return; }
  u32 h = cs->h; for (u32 j = PS[u]; j < PS[u + 1]; j++) { const u32 c = CO[j]; const int x = cA[c], e = ca[x]; h += ZT[cf[cB[c]] * nc + e] - ZT[cf[x] * nc + e]; }
  enter(w, len, h, cs->goal, cip, u, cat);
}
// every word at one place: the value of a step (piece of place q -> slot y) is V[code] = weight if it fits at y, minus the weight if it fitted where it was.  Either every word is looked at, or through the index
// only the words that carry a wrong piece to a wrong place that wants it (each word once: STAMP)
static void place(int useIx) {
  const u8 *a = ca, *b = cb; looks++;
  if (filt && SM && useIx && cs->w <= filtw) {          // few wrong pieces: only the words of which enough places are wrong now, their value is added up step by step (no table)
    u64 w0 = 0, w1 = 0; for (int q = 0; q < np; q++) if (a[REF[q]] != b[REF[q]]) { if (q < 64) w0 |= 1ull << q; else w1 |= 1ull << (q - 64); }
    if (++tick == 0) { memset(STAMP, 0, nw * 4); tick = 1; }
    for (int half = 0; half < 2; half++) for (u64 l = half ? w1 : w0; l; l &= l - 1) {
      const int q = __builtin_ctzll(l) + half * 64, x = REF[q], o = KIND[q], ns = oslot[o]; const u8 c0 = a[x]; const u16 *sl = oslots[o]; const u32 base = cOf[q];
      for (int j = 0; j < ns; j++) { const int y = sl[j]; if (b[y] != c0) continue; const int r = PLC[y]; if (!((r < 64 ? w0 >> r : w1 >> (r - 64)) & 1)) continue; const u32 code = base + j; const u32 *li = LI + IX[code], *le = LI + IX[code + 1]; looks += (double)(le - li) * 0.25;
        for (; li < le; li++) { const u32 u = *li; if (__builtin_popcountll(SM[2 * u] & w0) + __builtin_popcountll(SM[2 * u + 1] & w1) < ND[u] || STAMP[u] == tick) continue; STAMP[u] = tick; int g = 0; for (const u32 *c = CO + PS[u], *ce = CO + PS[u + 1]; c < ce; c++) { const int s = cA[*c]; const u8 e = a[s]; g += ((b[cB[*c]] == e) - (b[s] == e)) * WT[PLC[s]]; } if (g > 0) hit(u, g); } }
    }
    return;
  }
  for (int o = 0; o < no; o++) { const int ns = oslot[o]; const u16 *sl = oslots[o]; for (int e = 0; e < osz[o]; e++) { const int q = olist[o][e], x = REF[q]; const u8 c = a[x]; const i8 wq = WT[q], base = c == b[x] ? -wq : 0; i8 *v = V + cOf[q]; for (int j = 0; j < ns; j++) v[j] = base + (b[sl[j]] == c ? wq : 0); } }
  if (!useIx) { for (u32 u = 0; u < (u32)nw; u++) { const u32 *c = CO + PS[u], *e = CO + PS[u + 1]; int g = 0; for (; c < e; c++) g += V[*c]; if (g > 0) hit(u, g); } looks += (double)PS[nw]; return; }
  if (++tick == 0) { memset(STAMP, 0, nw * 4); tick = 1; }
  for (int q = 0; q < np; q++) {
    const int x = REF[q]; const u8 c0 = a[x]; if (c0 == b[x]) continue; const int o = KIND[q], ns = oslot[o]; const u16 *sl = oslots[o]; const u32 base = cOf[q];
    for (int j = 0; j < ns; j++) { const int y = sl[j]; if (b[y] != c0) continue; const int r = PLC[y]; if (a[REF[r]] == b[REF[r]]) continue; const u32 code = base + j; const u32 *li = LI + IX[code], *le = LI + IX[code + 1]; looks += (double)(le - li);
      for (; li < le; li++) { const u32 u = *li; if (STAMP[u] == tick) continue; STAMP[u] = tick; const u32 *c = CO + PS[u], *ce = CO + PS[u + 1]; int g = 0; for (; c < ce; c++) g += V[*c]; if (g > 0) hit(u, g); } }
  }
}
static void expand(int ip) {
  const Plan *s = PL + ip; const u8 *p = AR + s->off; const int n = s->len; sides(p, n, GOAL + (u32)s->goal * d); nexp++; cs = s; cip = ip;
  int wrong = 0; { const u8 *a = A, *b = B; for (int q = 0; q < np; q++) if (a[REF[q]] != b[REF[q]]) wrong++; } const int useIx = s->w <= ixw;
  for (int i = 0; i <= n; i++) for (int sw = 0; sw < 2; sw++) {
    if (sw && (i == 0 || i == n || !COMM[LAY[p[i - 1]] * nl + LAY[p[i]]])) continue;
    cat = i * 2 + sw;
    if (!sw) { ca = A + (u32)i * d; cb = B + (u32)i * d; cf = FT + (u32)i * d; cml = sideOf(p, n, i, -1); cmr = sideOf(p, n, i, 1); nlw = 0; for (int j = i - 1; j >= 0 && nlw < HC; j--) nlw++; for (int j = 0; j < nlw; j++) lw[j] = p[i - nlw + j]; nrw = 0; for (int j = i; j < n && nrw < HC; j++) lw[HC + nrw++] = p[j]; }
    else {          // turns i - 1 and i swapped: the word goes between p[i] and p[i - 1]
      const u16 *qy = PM + p[i] * d, *qx = PM + p[i - 1] * d; const u8 *a0 = A + (u32)(i - 1) * d, *b2 = B + (u32)(i + 1) * d; const u16 *f2 = FT + (u32)(i + 1) * d; for (int t = 0; t < d; t++) { sa[qy[t]] = a0[t]; sb[t] = b2[qx[t]]; sf[t] = f2[qx[t]]; } ca = sa; cb = sb; cf = sf;
      cml = cmr = ~0u; nlw = 0; for (int j = i - 2; j >= 0 && nlw < HC - 1; j--) nlw++; for (int j = 0; j < nlw; j++) lw[j] = p[i - 1 - nlw + j]; lw[nlw++] = p[i]; nrw = 0; lw[HC + nrw++] = p[i - 1]; for (int j = i + 1; j < n && nrw < HC; j++) lw[HC + nrw++] = p[j];
    }
    place(useIx);
  }
  (void)wrong;
}
static int cw, ck, pareto = -1;          // where the beam stands: bucket, number in it; pareto >= 0: a plan is not extended when a plan with fewer wrong pieces is at most `pareto` turns longer
EX void ins_pareto(int slack) { pareto = slack; }
static int stopAt = 0; EX void ins_stop(int w) { stopAt = w < 0 ? 0 : w; }          // the beam ends at this number of wrong pieces: the plans of the buckets 0 .. w are the result (ins_cand)
EX void ins_go(void) { cw = MAXW; ck = 0; }
// 0 = done, 1 = stopped after `budget` looks: call again
EX int ins_run(double budget) {
  const double l0 = looks;
  for (; cw > stopAt; cw--, ck = 0) {
    const int kk = cw < 1024 && kw[cw] ? kw[cw] : K;
    for (; ck < kk && ck < bn[cw]; ck++) {
      if (looks - l0 > budget) return 1; Cand *c = BK + cw * 2 * K + ck; if (c->len >= LIMIT) { ck = kk; break; }
      if (pareto >= 0) { int dom = 0; for (int w = 0; w < cw && !dom; w++) if (bn[w] && BK[w * 2 * K].len <= c->len + pareto) dom = 1; if (dom) continue; }
      int ip = c->up; if (c->at >= 0) { const int n = build(PL + c->up, c->at, c->u, pbuf); ip = newPlan(pbuf, n, c->w, c->goal, c->h); if (ip < 0) return 0; c->up = ip; c->at = -1; }
      expand(ip);
    }
  }
  return 0;
}
EX int ins_best(void) { return bestLen; }
EX u8 *ins_path(void) { return BEST; }
EX int ins_bgoal(void) { return bestGoal; }
EX double ins_looks(void) { return looks; }
EX int ins_exp(void) { return nexp; }
EX int ins_bucket(int w, int what) { return what == 0 ? bn[w] : bn[w] ? BK[w * 2 * K].len : -1; }
EX int ins_plans(void) { return npl; }
EX int ins_cand(int w, int k, u8 *out) { if (w < 0 || w > MAXW || k >= bn[w]) return -1; const Cand *c = BK + w * 2 * K + k; if (c->at < 0) { const Plan *s = PL + c->up; memcpy(out, AR + s->off, s->len); return s->len; } return build(PL + c->up, c->at, c->u, out); }          // plan k of bucket w (tests)
EX int ins_cgoal(int w, int k) { return w < 0 || w > MAXW || k >= bn[w] ? -1 : BK[w * 2 * K + k].goal; }

// ---------------------------------------------------------------- several words at once (puzzles whose pieces have one facelet, at most 128 places)
// ins_scan, ins_place: every word at every place of one plan that brings pieces home, with its steps seen at the end of the plan (final slot -> final slot).  A set of these words put in together moves the pieces as the
// product of the single ones, the earlier place first; so a further word at place j acts on the present ends as its steps carried on by the words at later places.  ins_combo: beam over sets of them, by the number of
// wrong pieces (kk sets for every number, the shortest), without looking at the plan again.  ins_cget: the plan with the words of a set, merged.
#define CD 12          // most words in a set
typedef struct { u32 h; int len; int up; u32 c; } CEnt; typedef struct { u8 cur[128]; int len, w, n; u16 ch[CD]; } CSt;
static u32 *cU, *cS; static u16 *cP; static u8 *cA8, *cX, *cY; static u16 *cT8; static u8 *cVl, *cNd; static int cAr, cMin, cFull, cSl; static u32 cSn; static int cN, cCap, cSCap, cLen, cW, cKK; static u8 *cPath, *cGoal; static CEnt *cQ; static int *cBn; static CSt *cT; static int cTn, cTcap; static u32 cH;
EX int ins_csetup(int most, int kk) {
  if (np != d || d > 128 || !SM || most > 60000) return 0; cCap = most; cSCap = most * 12; cKK = kk; cU = alloc(most * 4); cS = alloc(most * 4 + 8); cP = alloc(most * 2); cA8 = alloc(most); cT8 = alloc(most * 2); cVl = alloc(most); cNd = alloc(nw + 1); cAr = 0; cX = alloc(cSCap + 256); cY = alloc(cSCap + 256);
  cPath = alloc(MAXL + 64); cQ = alloc(130u * kk * sizeof(CEnt)); cBn = alloc(130 * 4); cTcap = 130 * kk + 1; cT = alloc(cTcap * sizeof(CSt)); return cT != 0;
}
EX void ins_around(int k) { cAr = k; }          // also every word with one more turn (k = 2: also two) in front of it and the inverse turns behind it: two turns longer, nm times as many places
static int setup1(int c) { return !c ? -1 : c <= nm ? c - 1 : (c - 1 - nm) / nm; }          // number of the turns in front (cT8) -> first and second turn, -1 = none
static int setup2(int c) { return c <= nm ? -1 : (c - 1 - nm) % nm; }
// the list is kept by worth = sl * gain - turns that are added (+ 128); when it is full the worse half goes.  A word that moves s pieces, k of them wrong, gains 2 k - s at most (but for pieces of one colour): bounds() = the k that a word
// needs to be worth enough
static void bounds(void) { for (int u = 0; u < nw; u++) { const int x = cMin - 128 + WL[u] - 2, g = x > cSl ? (x + cSl - 1) / cSl : 1; cNd[u] = (u8)((PS[u + 1] - PS[u] + g) >> 1); } }
EX int ins_scan(const u8 *path, int n0, int goal, int sl, int min) {          // start: the plan (merged) and its sides -> its length; then ins_place for every place 0 .. length.  min = least worth
  int n = 0; for (int i = 0; i < n0; i++) n = push(cPath, n, path[i]); if (n > MAXL) return -1; cGoal = GOAL + (u32)goal * d; sides(cPath, n, cGoal); cLen = n; cN = 0; cSn = 0; cSl = sl; cMin = min + 128; cW = wrongs(A + (u32)n * d, cGoal); cH = hashOf(A + (u32)n * d); bounds(); return n;
}
static void half(void) { int h[256]; for (int i = 0; i < 256; i++) h[i] = 0; for (int c = 0; c < cN; c++) h[cVl[c]]++; int k = 0, v = 255; while (v > cMin && k + h[v] <= cCap / 2) k += h[v--]; cMin = v + 1; k = 0; u32 sn = 0; for (int c = 0; c < cN; c++) if (cVl[c] >= cMin) { const u32 s0 = cS[c], m = (c + 1 < cN ? cS[c + 1] : cSn) - s0; cU[k] = cU[c]; cP[k] = cP[c]; cT8[k] = cT8[c]; cA8[k] = cA8[c]; cVl[k] = cVl[c]; for (u32 j = 0; j < m; j++) { cX[sn + j] = cX[s0 + j]; cY[sn + j] = cY[s0 + j]; } cS[k++] = sn; sn += m; } cN = k; cSn = sn; bounds(); }
EX int ins_worth(void) { return cMin - 128; }
EX int ins_place(int i) {          // all words at place i -> number of words in the list
  const u8 *p = cPath; const int n = cLen;
  for (int tc = 0, te = cAr > 1 ? 1 + nm + nm * nm : cAr ? 1 + nm : 1; tc < te; tc++) {
    const int tt = setup1(tc), t2 = setup2(tc); const u8 *a = A + (u32)i * d, *b = B + (u32)i * d; const u16 *f = FT + (u32)i * d; static u8 a2[128], b2[128], a3[128], b3[128]; static u16 f2[128], f3[128];
    if (tt >= 0) { if (INV[tt] < 0 || (i > 0 && LAY[p[i - 1]] == LAY[tt]) || (i < n && LAY[p[i]] == LAY[tt])) continue; const u16 *q = PM + tt * d; for (int y = 0; y < d; y++) { a2[q[y]] = a[y]; b2[q[y]] = b[y]; f2[q[y]] = f[y]; } a = a2; b = b2; f = f2; }
    if (t2 >= 0) { if (INV[t2] < 0 || LAY[t2] == LAY[tt] || (t2 < tt && COMM[LAY[t2] * nl + LAY[tt]])) continue; const u16 *q = PM + t2 * d; for (int y = 0; y < d; y++) { a3[q[y]] = a[y]; b3[q[y]] = b[y]; f3[q[y]] = f[y]; } a = a3; b = b3; f = f3; }
    u64 w0 = 0, w1 = 0; for (int q = 0; q < np; q++) if (a[REF[q]] != b[REF[q]]) { if (q < 64) w0 |= 1ull << q; else w1 |= 1ull << (q - 64); }
    if (tt >= 0) { const int x = t2 >= 0 ? t2 : tt; cml = cmr = 1u << (LAY[x] & 31); nlw = nrw = 1; lw[0] = x; lw[HC] = INV[x]; }
    else { cml = sideOf(p, n, i, -1); cmr = sideOf(p, n, i, 1); nlw = 0; for (int j = i - 1; j >= 0 && nlw < HC; j--) nlw++; for (int j = 0; j < nlw; j++) lw[j] = p[i - nlw + j]; nrw = 0; for (int j = i; j < n && nrw < HC; j++) lw[HC + nrw++] = p[j]; }
    if (++tick == 0) { memset(STAMP, 0, nw * 4); tick = 1; }
    for (int half2 = 0; half2 < 2; half2++) for (u64 l = half2 ? w1 : w0; l; l &= l - 1) {
      const int q = __builtin_ctzll(l) + half2 * 64, x = REF[q], o = KIND[q], ns = oslot[o]; const u8 e0 = a[x]; const u16 *sl = oslots[o]; const u32 base = cOf[q];
      for (int j = 0; j < ns; j++) { const int y = sl[j]; if (b[y] != e0) continue; const int r = PLC[y]; if (!((r < 64 ? w0 >> r : w1 >> (r - 64)) & 1)) continue; const u32 code = base + j; const u32 *li = LI + IX[code], *le = LI + IX[code + 1]; looks += (double)(le - li) * 0.25;
        for (; li < le; li++) {
          const u32 u = *li; if (__builtin_popcountll(SM[2 * u] & w0) + __builtin_popcountll(SM[2 * u + 1] & w1) < cNd[u] || STAMP[u] == tick) continue; STAMP[u] = tick; int g = 0; const u32 *c = CO + PS[u], *ce = CO + PS[u + 1]; for (const u32 *t = c; t < ce; t++) { const int z = cA[*t]; const u8 e = a[z]; g += (b[cB[*t]] == e) - (b[z] == e); }
          if (g <= 0) continue; const int add = lengthAt(n, u, cml, cmr) - n + (t2 >= 0 ? 4 : tt >= 0 ? 2 : 0); int v = cSl * g - add + 128; if (v < cMin) continue; if (v > 255) v = 255; if (cN >= cCap || cSn + (u32)(ce - c) > (u32)cSCap) { half(); if (v < cMin) continue; }
          cU[cN] = u; cP[cN] = i; cT8[cN] = tc; cA8[cN] = (u8)(add + 64); cVl[cN] = v; cS[cN] = cSn; for (const u32 *t = c; t < ce; t++) { cX[cSn] = f[cA[*t]]; cY[cSn++] = f[cB[*t]]; } cN++;
        } }
    }
  }
  cS[cN] = cSn; return cN;
}
EX int ins_cw(void) { return cW; }
EX int ins_cn(void) { return cN; }
EX int ins_clen(void) { return cLen; }
static void centry(int w, int len, u32 h, int up, u32 c) {
  CEnt *b = cQ + w * cKK; int n = cBn[w]; for (int i = 0; i < n; i++) if (b[i].h == h) { if (b[i].len <= len) return; for (int j = i + 1; j < n; j++) b[j - 1] = b[j]; n--; break; }
  if (n == cKK) { if (b[n - 1].len <= len) return; n--; } int i = n; while (i > 0 && b[i - 1].len > len) { b[i] = b[i - 1]; i--; } b[i].h = h; b[i].len = len; b[i].up = up; b[i].c = c; cBn[w] = n + 1;
}
// M after the word k is carried on by the later ones: M' = M (the later words) after the steps of k
static void carry(u8 *M, u32 k) { u8 N[128]; memcpy(N, M, d); for (u32 j = cS[k]; j < cS[k + 1]; j++) N[cX[j]] = M[cY[j]]; memcpy(M, N, d); }
static void cstate(const CEnt *e, int w, CSt *t) {          // the set of an entry: the set before it and one word more
  const CSt *s = cT + e->up; *t = *s; t->len = e->len; t->w = w; const u32 c = e->c; u8 M[128]; for (int i = 0; i < d; i++) M[i] = i; int at = s->n; while (at > 0 && cP[s->ch[at - 1]] > cP[c]) carry(M, s->ch[--at]);
  for (int i = s->n; i > at; i--) t->ch[i] = s->ch[i - 1]; t->ch[at] = c; t->n = s->n + 1; for (u32 j = cS[c]; j < cS[c + 1]; j++) t->cur[M[cY[j]]] = s->cur[M[cX[j]]];
}
EX void ins_combo(int slack) {          // slack: a set is not extended when one with fewer wrong pieces is not more than -slack turns longer
  for (int w = 0; w < 130; w++) cBn[w] = 0; cTn = 1; CSt *s0 = cT; memcpy(s0->cur, A + (u32)cLen * d, d); s0->len = cLen; s0->w = cW; s0->n = 0;
  for (int w = cW; w > 0; w--) for (int k = 0; k < (w == cW ? 1 : cBn[w]); k++) {
    CSt *s; const int id = w == cW ? 0 : cTn; u32 h = cH;
    if (w == cW) s = s0; else { const CEnt *e = cQ + w * cKK + k; int dom = 0; for (int v = 0; v < w && !dom; v++) if (cBn[v] && cQ[v * cKK].len + slack <= e->len) dom = 1; if (dom) continue; s = cT + cTn; cstate(e, w, s); cTn++; h = e->h; } if (s->n >= CD) continue;
    u8 M[128], R[128]; const u8 *cur = s->cur; for (int i = 0; i < d; i++) { R[i] = cur[i] == cGoal[i]; M[i] = i; } int hi = cN;          // places from the last one on: M = the words at later places
    for (int j = s->n; j >= 0; j--) {
      int lo = 0; if (j > 0) { const int pl = cP[s->ch[j - 1]]; int a = 0, b = hi; while (a < b) { const int m = (a + b) >> 1; if (cP[m] < pl) a = m + 1; else b = m; } lo = a; }          // words at places >= the place of word j - 1 of the set
      for (int c = lo; c < hi; c++) {
        int g = 0; const u32 e0 = cS[c], e1 = cS[c + 1]; for (u32 t = e0; t < e1; t++) { const int a = M[cX[t]]; g += (cGoal[M[cY[t]]] == cur[a]) - R[a]; } if (g <= 0) continue; const int w2 = w - g, len = s->len + cA8[c] - 64; if (w2 < 0 || (cBn[w2] == cKK && cQ[w2 * cKK + cKK - 1].len <= len)) continue;
        u32 h2 = h; for (u32 t = e0; t < e1; t++) { const int a = M[cX[t]], b = M[cY[t]]; h2 += ZT[b * nc + cur[a]] - ZT[a * nc + cur[a]]; } centry(w2, len, h2, id, c);
      }
      looks += (double)(hi - lo) * 2; hi = lo; if (j > 0) carry(M, s->ch[j - 1]);
    }
  }
}
EX int ins_ccount(int w) { return cBn[w]; }
EX int ins_cl(int w, int k) { return cQ[w * cKK + k].len; }
EX u32 ins_ch(int w, int k) { return cQ[w * cKK + k].h; }
EX int ins_cget(int w, int k, u8 *out) { CSt t; cstate(cQ + w * cKK + k, w, &t); int n = 0, q = 0; for (int i = 0; i <= cLen; i++) { while (q < t.n && cP[t.ch[q]] == i) { const u32 u = cU[t.ch[q]]; const int x = cT8[t.ch[q++]], x1 = setup1(x), x2 = setup2(x); if (x1 >= 0) n = push(out, n, x1); if (x2 >= 0) n = push(out, n, x2); for (u32 j = MS[u]; j < MS[u + 1]; j++) n = push(out, n, MO[j]); if (x2 >= 0) n = push(out, n, INV[x2]); if (x1 >= 0) n = push(out, n, INV[x1]); } if (i < cLen) n = push(out, n, cPath[i]); } return n; }

// ---------------------------------------------------------------- holes: stretches [i, j) of a complete plan whose loss leaves few pieces wrong; the `per` longest for every number of wrong pieces <= maxW are given
// back as starts (the plan without the stretch).  out[k * 2], out[k * 2 + 1] = i, j; returns the number
EX int ins_holes(const u8 *path, int n, int goal, int maxW, int per, u32 *out, int maxOut, u32 seed) {
  if (n > MAXL) return 0; sides(path, n, GOAL + (u32)goal * d); int cnt = 0; u32 r = seed * 2654435761u + 1u; static int hc[1024]; if (maxW > 1023) maxW = 1023;
  // longest first: for every length of the stretch, every start
  for (int w = 0; w <= maxW; w++) hc[w] = 0;
  for (int L = n; L >= 1 && cnt < maxOut; L--) {
    // the starts of this length in a random order of rotation
    r ^= r << 13; r ^= r >> 17; r ^= r << 5; const int off = r % (n - L + 1);
    for (int t = 0; t <= n - L && cnt < maxOut; t++) {
      const int i = (t + off) % (n - L + 1), j = i + L; const u8 *a = A + (u32)i * d, *b = B + (u32)j * d; int w = 0; for (int q = 0; q < np && w <= maxW; q++) if (a[REF[q]] != b[REF[q]]) w += WT[q];
      if (w > maxW || hc[w] >= per) continue; hc[w]++; out[cnt * 2] = i; out[cnt * 2 + 1] = j; cnt++;
    }
  }
  return cnt;
}
EX void ins_init(void) {
#ifndef NATIVE
  reset();
#endif
}
