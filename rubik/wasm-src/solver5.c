// Kernel of the 5x5x5 solver: tables and searches of the phases (see solver5-core.js).  No libc.
#ifndef __wasm__
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#endif
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef unsigned long long u64;
#ifdef __wasm__
#define EX __attribute__((visibility("default")))
extern u8 __heap_base; static u32 hp;
static void *alloc(u32 n) { if (!hp) hp = ((u32)&__heap_base + 15) & ~15u; u32 p = hp, end = p + ((n + 15) & ~15u), have = (u32)__builtin_wasm_memory_size(0) << 16; if (end > have) __builtin_wasm_memory_grow(0, ((end - have + 65535) >> 16)); hp = end; return (void *)p; }
static u32 mark(void) { alloc(0); return hp; }
static void release(u32 p) { hp = p; }
void *memset(void *d, int v, unsigned long n) { u8 *p = d; while (n && ((u32)p & 3)) { *p++ = v; n--; } u32 w = (v & 255) * 0x01010101u; while (n >= 4) { *(u32 *)p = w; p += 4; n -= 4; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; while (n) { *a++ = *b++; n--; } return d; }
static int memcmp(const void *a, const void *b, unsigned long n) { const u8 *x = a, *y = b; for (unsigned long i = 0; i < n; i++) if (x[i] != y[i]) return 1; return 0; }
extern double clock_ms(void);
#else
#define EX
static u8 *heap; static u64 hp, hpMax; static void *alloc(u32 n) { if (!heap) heap = malloc(1u << 30); void *p = heap + hp; hp += (n + 15) & ~15u; if (hp > hpMax) hpMax = hp; return p; }
static u64 mark(void) { return hp; }
static void release(u64 p) { hp = p; }
static double now(void) { struct timespec t; clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static double clock_ms(void) { return now(); }
static void hist(const char *nm, const u8 *D, u32 n) { u32 h[256] = { 0 }; double s = 0, k = 0; for (u32 i = 0; i < n; i++) { h[D[i]]++; if (D[i] < 255) s += D[i], k++; } printf("  %s:", nm); for (int i = 0; i < 256; i++) if (h[i]) printf(" %d:%u", i, h[i]); printf("  mean %.2f\n", s / k); }
#endif
#define NS 126
static int hpBad;
// ---------------------------------------------------------------- geometry (filled by the caller): turns and rotations as permutations of the 126 places
static struct { u8 SP[45][NS], ROT[24][NS], RMV[24][45], RMU[24][24], RIV[24], AXI[24][3], PART[24], PID[24]; } G;
EX u8 *geometry(void) { return (u8 *)&G; }
static u32 BP[4][45][3][256];          // moves on 24 bit masks of the orbits X, T, W, M
static u32 BR[4][24][3][256];          // rotations
#define AP(T, x) ((T)[0][(x) & 255] | (T)[1][(x) >> 8 & 255] | (T)[2][(x) >> 16])
static u16 RK4[256], F70[70]; static u8 pop12[4096]; static u16 R12[4096]; static u32 B8[4096], B12[4096];
#define I8(m) (B8[(m) >> 12] + R12[(m) & 4095])
#define I12(m) (B12[(m) >> 12] + R12[(m) & 4095])
#define LAYER(m) ((m) / 3 % 5)
#define TURN(m) ((m) % 3 + 1)
#define LRM 0x0F00F0u
#define UDM 0x00F00Fu
#define FBM 0xF00F00u
#define BELT 0xF0FF0Fu
static u32 ranker(u32 *B, int k) { static const u16 C12[13] = { 1, 12, 66, 220, 495, 792, 924, 792, 495, 220, 66, 12, 1 }; u32 o = 0; for (int h = 0; h < 4096; h++) { int r = k - pop12[h]; B[h] = o; if (r >= 0 && r <= 12) o += C12[r]; } return o; }
static void bitperm(u32 T[3][256], const u8 *p, int o) { for (int b = 0; b < 3; b++) for (int v = 0; v < 256; v++) { u32 r = 0; for (int i = 0; i < 8; i++) if (v >> i & 1) r |= 1u << (p[o * 24 + b * 8 + i] - o * 24); T[b][v] = r; } }
// move lists of the phases; AX, KL: axis and layer of a move
static int NJ, Nb, N3, Nh, N4; static u8 MJ[45], Mb[45], M3[45], Mh[45], M4[45], AX[45], KL[45], FX[3][45], SG[45];
static u8 INL[6][45]; static u32 ZB[NS][24], *SET;          // INL[phase][turn]: is it a turn of the next phase; ZB, SET: hash values (see hashOf)
static int isInner(int m) { int k = LAYER(m); return k > 0 && k < 4; }
static void lists(void) {
  for (int m = 0; m < 45; m++) { AX[m] = m / 15; KL[m] = LAYER(m); int half = TURN(m) == 2, in = isInner(m), a = AX[m];
    if (a == 0 ? in : (!in || half)) MJ[NJ++] = m; if (!in || half) { Mb[Nb++] = m; if (!(a == 2 && !half)) { M3[N3++] = m; if (!(a == 0 && !half)) Mh[Nh++] = m; if (in ? a != 1 : (a == 1 || half)) M4[N4++] = m; } }
    INL[0][m] = a == 0 ? in : (!in || half); INL[1][m] = !in || half; INL[2][m] = INL[1][m] && !(a == 2 && !half); INL[3][m] = INL[2][m] && !(a == 0 && !half); INL[4][m] = INL[3][m] && (in ? a != 1 : (a == 1 || half)); INL[5][m] = !in;
    for (int x = 0; x < 3; x++) FX[x][m] = KL[m] == 2 && !half ? (x == a ? x : 3 - x - a) : x; SG[m] = KL[m] == 2 && half ? 7 ^ (a == 0 ? 2 : a == 1 ? 1 : 4) : 0; }
}
static int toX[3], toZ[3], roZ;
static void base(void) {
  { u32 r = 2463534242u; for (int i = 0; i < NS; i++) for (int j = 0; j < 24; j++) { r ^= r << 13; r ^= r >> 17; r ^= r << 5; ZB[i][j] = r; } SET = alloc(4u << 18); }
  for (int i = 0; i < 4096; i++) pop12[i] = __builtin_popcount(i); u16 c[13] = { 0 }; for (int i = 0; i < 4096; i++) R12[i] = c[pop12[i]]++; ranker(B8, 8); ranker(B12, 12); lists();
  for (int o = 0; o < 4; o++) { for (int m = 0; m < 45; m++) bitperm(BP[o][m], G.SP[m], o); for (int r = 0; r < 24; r++) bitperm(BR[o][r], G.ROT[r], o); }
  toX[0] = 0; toZ[2] = 0; for (int r = 23; r >= 0; r--) { if (G.AXI[r][1] == 0) toX[1] = r; if (G.AXI[r][2] == 0) toX[2] = r; if (G.AXI[r][0] == 2) toZ[0] = r; if (G.AXI[r][1] == 2) toZ[1] = r; if (G.AXI[r][2] == 2 && G.AXI[r][0] == 1) roZ = r; }
}
// ---------------------------------------------------------------- answers of a phase
typedef struct { u8 s[NS]; u8 R, g, n; u8 mv[29]; u32 up; } Cand;          // the state (turned by R), turns so far, the turns of this phase (as seen in the first position), the answer it goes on from
static double tEnd; static u32 nodes, *have; static int stop;          // have: number of answers of the phase that runs (it goes on until there is one, at most `grace` ms longer)
static double ASK = 400; static int TRY;          // time asked for the whole search: the least numbers of nodes grow with it;  number of the try: the limit of phase 4 grows with it
static u32 tooMany = 8000000, least; static u32 atLeast(u32 n) { return n * (ASK < 400 ? 1 : ASK > 2000 ? 5 : ASK / 400); }
 static int late(void) { return clock_ms() > tEnd && nodes > (*have ? least : tooMany); }          // time is up; but a phase does its least number of nodes, and one without an answer goes on up to a larger number: both have nothing to do with how busy or slow the computer is
#define TICK() if ((++nodes & 4095) == 0 && late()) { stop = 1; return; }
static void actP(u8 *o, const u8 *s, const u8 *p) { for (int i = 0; i < NS; i++) o[p[i]] = s[i]; }
static void turnCand(Cand *d, const Cand *c, u32 up, int r) { actP(d->s, c->s, G.ROT[r]); d->R = G.RMU[c->R][r]; d->g = c->g; d->n = 0; d->up = up; }
static void addTurns(Cand *d, const u8 *mv, int n) { u8 t[NS]; const u8 *back = G.RMV[G.RIV[d->R]]; for (int i = 0; i < n; i++) { actP(t, d->s, G.SP[mv[i]]); memcpy(d->s, t, NS); d->mv[d->n++] = back[mv[i]]; } d->g += n; }
static u8 path[40];
// the turns of a phase that belong to the next one as well.  Turns about one axis commute: when one of the last of them is such a turn, the answer is a shorter one and a turn more (the next phase finds it)
static int fresh(int ph, const u8 *p, int n) { for (int i = n - 1; i >= 0 && AX[p[i]] == AX[p[n - 1]]; i--) if (INL[ph][p[i]]) return 0; return 1; }
#define IN3 INL[2]
// equal states are kept once: set of hash values
static u32 setMask;
static u32 hashOf(const Cand *c) { const u8 *p = G.ROT[G.RIV[c->R]]; u32 h = 0; for (int i = 0; i < NS; i++) h += ZB[p[i]][c->s[i]]; return h ? h : 1; }
static void setClear(int bits) { setMask = (1u << bits) - 1; memset(SET, 0, 4u << bits); }
static int setPut(u32 h) { u32 p = h * 0x9E3779B1u >> 8 & setMask; while (SET[p]) { if (SET[p] == h) return 0; p = (p + 1) & setMask; } SET[p] = h; return 1; }
static int wingParity(const u8 *s) { int p = 0; u32 seen = 0; for (int i = 0; i < 24; i++) { if (seen >> i & 1) continue; int j = i, l = 0; while (!(seen >> j & 1)) { seen |= 1u << j; j = s[48 + j]; l++; } p ^= (l - 1) & 1; } return p; }
static const u8 faceAxis[6] = { 1, 0, 2, 1, 0, 2 };
static u32 cmask(const u8 *s, int col) { u32 m = 0; for (int i = 0; i < 24; i++) if (s[i] % 3 == col) m |= 1u << i; return m; }
static int fixAxis(const u8 *s, int col) { for (int f = 0; f < 3; f++) if (s[120 + f] % 3 == col) return faceAxis[f]; return 0; }

// ================================================================ phase 1: the X and T centres of one pair of colours on R and L; phase 2a: the other two pairs on their axes, permutation of the wings even
static u8 *DX1, *DT1; static u32 NX1;
static void tabX1(void) {
  NX1 = 735471; DX1 = alloc(NX1); __auto_type mk = mark(); u32 *Q = alloc(NX1 * 4); memset(DX1, 255, NX1); u32 h = 0, e = 0; DX1[I8(LRM)] = 0; Q[e++] = LRM;
  while (h < e) { u32 m = Q[h++]; int d = DX1[I8(m)] + 1; for (int q = 0; q < 45; q++) { if (KL[q] == 2) continue; u32 y = AP(BP[0][q], m), i = I8(y); if (DX1[i] == 255) { DX1[i] = d; Q[e++] = y; } } } release(mk);
}
static void tabT1(int cut) {
  u32 N = NX1 * 3; DT1 = alloc(N); __auto_type mk = mark(); u32 *Q = alloc(N * 4); memset(DT1, 255, N); u32 h = 0, e = 0; DT1[I8(LRM) * 3] = 0; Q[e++] = LRM;
  while (h < e) { u32 v = Q[h++], m = v & 0xFFFFFF; int ax = v >> 24, d = DT1[I8(m) * 3 + ax] + 1; if (d > cut) break; for (int q = 0; q < 45; q++) { u32 y = AP(BP[1][q], m); int na = FX[ax][q]; u32 i = I8(y) * 3 + na; if (DT1[i] == 255) { DT1[i] = d; Q[e++] = y | (u32)na << 24; } } }
  for (u32 i = 0; i < N; i++) if (DT1[i] == 255) DT1[i] = cut + 1; release(mk);
}
// all arrangements within DB turns of the goal: hash table, a word = 29 bits of the key, 3 bits distance
#define DB1 4
#define HB1 17
static u32 *H1; static u32 nH1;
static inline u32 key1(u32 x, u32 t, int ax, u32 *p) { u32 a = (x ^ (u32)ax << 25) * 0x9E3779B1u, b = t * 0x85EBCA6Bu; a ^= a >> 15; b ^= b >> 13; u32 c = (a + b) * 0xC2B2AE35u; *p = (c ^ c >> 16) & ((1u << HB1) - 1); u32 k = (a ^ (b << 7 | b >> 25)) * 0x27D4EB2Fu; return (k ^ k >> 14) & ~7u; }
static int near1(u32 x, u32 t, int ax) { u32 p, k = key1(x, t, ax, &p); while (H1[p]) { if ((H1[p] & ~7u) == k) return (H1[p] & 7) - 1; p = (p + 1) & ((1u << HB1) - 1); } return 9; }
static int put1(u32 x, u32 t, int ax, int d) { u32 p, k = key1(x, t, ax, &p); while (H1[p]) { if ((H1[p] & ~7u) == k) return 0; p = (p + 1) & ((1u << HB1) - 1); } H1[p] = k | (d + 1); nH1++; return 1; }
static void tabH1(void) {
  H1 = alloc(4u << HB1); memset(H1, 0, 4u << HB1); __auto_type mk = mark(); u32 cap = 60000, *Q = alloc(cap * 8); u32 h = 0, e = 1, lev = 1; Q[0] = LRM; Q[1] = LRM; put1(LRM, LRM, 0, 0);
  for (int d = 1; d <= DB1; d++) { for (; h < lev; h++) { u32 x = Q[h * 2], t = Q[h * 2 + 1] & 0xFFFFFF; int ax = Q[h * 2 + 1] >> 24; for (int q = 0; q < 45; q++) { u32 y = KL[q] == 2 ? x : AP(BP[0][q], x), u = AP(BP[1][q], t); int na = FX[ax][q]; if (put1(y, u, na, d) && d < DB1 && e < cap) { Q[e * 2] = y; Q[e * 2 + 1] = u | (u32)na << 24; e++; } } } lev = e; }
  release(mk);
}
// phase 2a exactly: joint table X (12870) x T with the axis of the fixed pair (25740) x parity, one X arrangement of every class under the 16 symmetries of the x axis; everything within DJ turns, in a hash table
#define DJ 7
#define HBJ 20
static u16 BB16[256], RR8[256], *UN16, (*TX)[27], (*TT)[27], *SX[16], *ST[16], *CLX, *REPX, *STABX; static u8 *SYX, PJ[45]; static int nCl; static u32 *HJ, nHJ;
#define IX(v) (BB16[(v) >> 8] + RR8[(v) & 255])
static inline u32 cells16(u32 m) { return (m & 15) | (m >> 4 & 0xF0) | (m >> 4 & 0xF00) | (m >> 8 & 0xF000); }
static inline u32 back16(u32 v) { return (v & 15) | (v & 0xF0) << 4 | (v & 0xF00) << 4 | (v & 0xF000) << 8; }
static inline u32 keyJ(int xi, int ti, int par) { return ((u32)CLX[xi] * 25740 + ST[SYX[xi]][ti]) * 2 + par + 1; }
static inline u32 posJ(u32 k) { k *= 0x9E3779B1u; return k >> (32 - HBJ); }
static int lookJ(int xi, int ti, int par) { u32 k = keyJ(xi, ti, par), p = posJ(k); while (HJ[p]) { if ((HJ[p] >> 3) == k) return HJ[p] & 7; p = (p + 1) & ((1u << HBJ) - 1); } return DJ + 1; }
static int putJ(u32 k, int d) { u32 p = posJ(k); while (HJ[p]) { if ((HJ[p] >> 3) == k) return 0; p = (p + 1) & ((1u << HBJ) - 1); } HJ[p] = k << 3 | d; nHJ++; return 1; }
static void mirrorX(int orb, u8 *out) {          // the mirror image x -> -x on the 24 cells of an orbit: the map that turns every move into its mirror image
  for (int st = 0; st < 24; st++) { int mp[24], ok = 1, ch = 1; for (int i = 0; i < 24; i++) mp[i] = -1; mp[0] = st;
    while (ch && ok) { ch = 0; for (int i = 0; i < 24 && ok; i++) if (mp[i] >= 0) for (int m = 0; m < 45; m++) { int mm = AX[m] == 0 ? (4 - KL[m]) * 3 + TURN(m) - 1 : AX[m] * 15 + KL[m] * 3 + 3 - TURN(m), y = G.SP[m][orb * 24 + i] - orb * 24, z = G.SP[mm][orb * 24 + mp[i]] - orb * 24; if (mp[y] < 0) { mp[y] = z; ch = 1; } else if (mp[y] != z) { ok = 0; break; } } }
    if (ok) { for (int i = 0; i < 24; i++) out[i] = mp[i]; return; } }
}
static void tabJ(void) {
  static const u8 C8[9] = { 1, 8, 28, 56, 70, 56, 28, 8, 1 }; u16 c[9] = { 0 }; int o = 0; for (int i = 0; i < 256; i++) RR8[i] = c[pop12[i]]++; for (int h = 0; h < 256; h++) { BB16[h] = o; int r = 8 - pop12[h]; if (r >= 0) o += C8[r]; }
  UN16 = alloc(12870 * 2); for (int v = 0; v < 65536; v++) if (pop12[v & 255] + pop12[v >> 8] == 8) UN16[IX(v)] = v;
  TX = alloc(12870 * 54); TT = alloc(25740 * 54); for (int q = 0; q < NJ; q++) PJ[q] = (KL[MJ[q]] == 1 || KL[MJ[q]] == 3) && TURN(MJ[q]) != 2;
  for (int i = 0; i < 12870; i++) { u32 w = back16(UN16[i]); for (int q = 0; q < NJ; q++) { int m = MJ[q]; TX[i][q] = IX(cells16(AP(BP[0][m], w))); int y = IX(cells16(AP(BP[1][m], w))), fl = AX[m] == 0 && KL[m] == 2 && TURN(m) != 2; for (int b = 0; b < 2; b++) TT[i * 2 + b][q] = y * 2 + (b ^ fl); } }
  u8 mi[2][24]; mirrorX(0, mi[0]); mirrorX(1, mi[1]); int ns = 0;
  for (int r = 0; r < 24; r++) if (G.AXI[r][0] == 0) for (int e = 0; e < 2; e++) { int sw = G.AXI[r][1] != 1; SX[ns] = alloc(12870 * 2); ST[ns] = alloc(25740 * 2); u8 px[24], pt[24]; for (int k = 0; k < 24; k++) { px[k] = G.ROT[r][k]; pt[k] = G.ROT[r][24 + k] - 24; if (e) px[k] = mi[0][px[k]], pt[k] = mi[1][pt[k]]; }
      for (int i = 0; i < 12870; i++) { u32 w = back16(UN16[i]), a = 0, b = 0; for (int k = 0; k < 24; k++) if (w >> k & 1) a |= 1u << px[k], b |= 1u << pt[k]; if (sw) a = BELT & ~a, b = BELT & ~b; SX[ns][i] = IX(cells16(a)); int t = IX(cells16(b)) * 2; ST[ns][i * 2] = t; ST[ns][i * 2 + 1] = t + 1; } ns++; }
  CLX = alloc(12870 * 2); SYX = alloc(12870); REPX = alloc(2000 * 2); STABX = alloc(2000 * 2); memset(CLX, 255, 12870 * 2);
  for (int i = 0; i < 12870; i++) if (CLX[i] == 65535) { REPX[nCl] = i; STABX[nCl] = 0; for (int s = 0; s < 16; s++) { int j = SX[s][i]; if (s && j == i) STABX[nCl] |= 1 << s; if (CLX[j] == 65535) { CLX[j] = nCl; for (int z = 0; z < 16; z++) if (SX[z][j] == i) { SYX[j] = z; break; } } } nCl++; }
  HJ = alloc(4u << HBJ); memset(HJ, 0, 4u << HBJ); __auto_type mk = mark(); u32 cap = 220000, *Q = alloc(cap * 4), h = 0, e = 0, lev = 0; int x0 = IX(cells16(UDM));
#define ADDJ(k, d) { u32 kk = (k); if (putJ(kk, d)) { if (e < cap) Q[e++] = kk; int c2 = (kk - 1) / 51480, sb = STABX[c2]; if (sb) { u32 b0 = kk - 1 - (u32)c2 * 51480; for (int s = 1; s < 16; s++) if (sb >> s & 1) { u32 k2 = (u32)c2 * 51480 + ST[s][b0 >> 1] * 2 + (b0 & 1) + 1; if (putJ(k2, d) && e < cap) Q[e++] = k2; } } } }
  ADDJ(keyJ(x0, x0 * 2, 0), 0) lev = e;
  for (int d = 1; d <= DJ; d++) { for (; h < lev; h++) { u32 v = Q[h] - 1; int k = v / 51480, r = v - (u32)k * 51480, p = r & 1; const u16 *a = TX[REPX[k]], *b = TT[r >> 1]; for (int q = 0; q < NJ; q++) ADDJ(keyJ(a[q], b[q], p ^ PJ[q]), d) } lev = e; }
  release(mk);
}
// ---- cubes with three colours (penrose: U = R, F = D, L = B): pieces of the same look may be named as it suits.  Sorts 0 1 2 of the colours U R F D L B; NM: the colour of a pair (U D, R L, F B) and a sort
static u32 CA; static u8 EI[24];
#define VAR 3
static int nVar = 1, V2 = 3, V3 = 3, V4 = 1, V5 = 4; static int TWIN; EX void twin(int on) { TWIN = on; }
static const u8 SORT[6] = { 0, 0, 1, 1, 2, 2 }, NM[3][3] = { { 0, 3, 255 }, { 1, 255, 4 }, { 255, 2, 5 } };
static u32 rng = 1; static inline int pop32(u32 m) { return pop12[m & 4095] + pop12[m >> 12]; }
static inline u32 rnd32(void) { rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5; return rng; }
static u32 sortMask(const u8 *s, int c) { u32 m = 0; for (int i = 0; i < 24; i++) if (SORT[s[i]] == c) m |= 1u << i; return m; }
static u32 pick4(u32 m, u32 want) {          // four of the cells of m, the ones in `want` first, otherwise by chance
  u32 a = m & want, r = 0; int n = pop32(a); if (n < 4) { r = a; a = m & ~want; n = pop32(a); } while (pop32(r) < 4) { int k = rnd32() % n--; u32 b = a; while (k--) b &= b - 1; b &= -b; r |= b; a ^= b; } return r; }
static int look(int w) { return SORT[w >> 2] * 3 + SORT[G.PART[w] >> 2]; }          // look of a wing or middle edge (its number = its home place): the sorts of its two colours
static u8 EQW[2];          // two wings of the same look
// ---- beam search for phase 1, all answers joined with the exact table of phase 2a
typedef struct { u32 x, t, up; u8 ax, mv; u16 root; } B1;          // (first level: up = number of the view)
typedef struct { u8 root, n, mv[14]; u16 xi, ti; u8 par, tot, swap, pad; u32 x2, t2; } Rec;          // an answer of phase 1 and what phase 2a needs to know
typedef struct { u32 up; u8 lev, mv, d, tot; } Hit;
#define MW1 6000
#define MH1 60000
#define MREC 90000
#define MLEV 14
static void *AR;          // memory of the lists of phase 1; the later phases put their lists into the same place
static B1 *BM1; static u32 nb1[MLEV]; static Hit *HI1; static u32 nHit; static Rec *RC; static u32 nRec; static u16 *SC1; static u32 *ID1, *DD1; static u32 dGen; static int best2;
static struct { Cand c; u32 x2, t2; u8 pr, a2, par; } rt1[9]; static int realPar;
static const u16 W15[12] = { 0, 10, 28, 52, 80, 112, 147, 185, 226, 270, 316, 365 };
static int recCut;
static void putRec(int root, int n, u32 x2, u32 t2, int w, int a2, int par, int swap) {
  u32 a = w ? BELT & ~x2 : x2, b = w ? BELT & ~t2 : t2; if (w) a2 = 3 - a2; int xi = IX(cells16(a)), ti = IX(cells16(b)) * 2 + (a2 == 1 ? 0 : 1), d = lookJ(xi, ti, par); if (d > DJ || n + d > recCut) return; if (n + d < best2) { best2 = n + d; if (best2 + 3 < recCut) recCut = best2 + 3; }
  if (nRec >= MREC) { if (recCut > best2) { recCut--; u32 k = 0; for (u32 i = 0; i < nRec; i++) if (RC[i].tot <= recCut) RC[k++] = RC[i]; nRec = k; } if (nRec >= MREC || n + d > recCut) return; }
  Rec *r = &RC[nRec++]; r->root = BM1[root].up; r->n = n; memcpy(r->mv, path, n); r->xi = xi; r->ti = ti; r->par = par; r->tot = n + d; r->swap = swap; r->x2 = x2; r->t2 = t2;
}
static void addRec(int root, int n, u32 x2, u32 t2, int a2, int par) {
  if (n && !fresh(0, path, n)) return; if (!TWIN) { putRec(root, n, x2, t2, 0, a2, par, 0); putRec(root, n, x2, t2, 1, a2, par, 0); return; }
  // three colours: where the second pair stands is partly free (four of the eight centres of the sort that phase 1 does not use), so is the parity of the wings
  const B1 *b = &BM1[root]; const u8 *z = rt1[b->up].c.s; int pr = rt1[b->up].pr, p2 = (pr + 1) % 3, c1 = SORT[p2], c2 = SORT[p2 + 3], cf = 3 - SORT[pr] - SORT[pr + 3], cd = c1 == cf ? c2 : c1; u32 xd = sortMask(z, cd) & ~b->x, xf = sortMask(z, cf), td = sortMask(z + 24, cd) & ~b->t, tf = sortMask(z + 24, cf);
  for (int m = 0; m < n; m++) { int q = path[m]; if (KL[q] != 2) xd = AP(BP[0][q], xd), xf = AP(BP[0][q], xf); td = AP(BP[1][q], td); tf = AP(BP[1][q], tf); }
  for (int w = 0; w < 2; w++) for (int k = 0; k < 6; k++) { u32 y = w ? BELT & ~UDM : UDM, x = xd | pick4(xf, y), t = td | pick4(tf, y); putRec(root, n, x, t, w, a2, 0, par); putRec(root, n, x, t, w, a2, 1, !par); }
}
static void down1(u32 x, u32 t, int ax, int d, int dep, int root, u32 x2, u32 t2, int a2, int par) {
  if (d == 0) { addRec(root, dep, x2, t2, a2, par); return; } int la = AX[path[dep - 1]], lk = KL[path[dep - 1]];
  for (int q = 0; q < 45; q++) { int a = AX[q], k = KL[q]; if (a == la && k <= lk) continue; u32 u = AP(BP[1][q], t); int na = FX[ax][q]; if (DT1[I8(u) * 3 + na] >= d) continue; u32 y = k == 2 ? x : AP(BP[0][q], x); if (DX1[I8(y)] >= d) continue; if (d > 1 && near1(y, u, na) != d - 1) continue;
    path[dep] = q; down1(y, u, na, d - 1, dep + 1, root, k == 2 ? x2 : AP(BP[0][q], x2), AP(BP[1][q], t2), FX[a2][q], par ^ ((k == 1 || k == 3) && TURN(q) != 2)); }
}
// three colours: the pair of phase 1 = four of the eight centres of each of two sorts, 4900 ways for either kind of centre; the best by the distances of the two kinds, for all nine views
static u32 starts1(u32 W) {
  for (int a = 0; a < 24; a++) for (int b = 0; b < a; b++) if (look(a) == look(b)) EQW[0] = a, EQW[1] = b;
  static u32 L[2][4900]; static B1 V[9]; memcpy(V, BM1, sizeof V); u32 n = 0; const u32 per = W / 9;
  for (int k = 0; k < 9; k++) { const u8 *z = rt1[k].c.s; int pr = rt1[k].pr; u32 h[2][16]; memset(h, 0, sizeof h); static u16 ix[2][16][4900];
    for (int o = 0; o < 2; o++) { u8 c[2][8]; for (int j = 0; j < 2; j++) { u32 m = sortMask(z + o * 24, SORT[pr + 3 * j]); for (int i = 0; i < 8; i++, m &= m - 1) c[j][i] = __builtin_ctz(m); }
      u32 S[2][70]; for (int j = 0; j < 2; j++) for (int i = 0; i < 70; i++) { u32 m = 0; for (int v = F70[i]; v; v &= v - 1) m |= 1u << c[j][__builtin_ctz(v)]; S[j][i] = m; }
      for (int i = 0; i < 4900; i++) { u32 m = S[0][i / 70] | S[1][i % 70]; int d = o ? DT1[I8(m) * 3 + V[k].ax] : DX1[I8(m)]; L[o][i] = m; ix[o][d][h[o][d]++] = i; } }
    u32 end = n + per; for (int sc = 0; sc < 800 && n < end; sc++) for (int dx = 0; dx < 12 && n < end; dx++) for (int dt = 0; dt < 12 && n < end; dt++) { if (W15[dx] + W15[dt] != sc || !h[0][dx] || !h[1][dt]) continue; u32 all = h[0][dx] * h[1][dt], want = end - n; if (all <= want) { for (u32 i = 0; i < all; i++) BM1[n++] = (B1){ L[0][ix[0][dx][i / h[1][dt]]], L[1][ix[1][dt][i % h[1][dt]]], k, V[k].ax, 255, 0 }; } else for (u32 i = 0; i < want; i++) BM1[n++] = (B1){ L[0][ix[0][dx][rnd32() % h[0][dx]]], L[1][ix[1][dt][rnd32() % h[1][dt]]], k, V[k].ax, 255, 0 }; } }
  for (u32 i = 0; i < n; i++) BM1[i].root = i; return n;
}
static int phase1(const u8 *s, u32 W, u32 maxRec, int extra) {
  if (!BM1) { DD1 = alloc(4u << 15); memset(DD1, 0, 4u << 15); AR = BM1 = alloc(MLEV * MW1 * sizeof(B1)); HI1 = alloc(MH1 * sizeof(Hit)); RC = alloc(MREC * sizeof(Rec)); SC1 = alloc(MW1 * 45 * 2); ID1 = alloc(MW1 * 45 * 4); }
  Cand b; memset(&b, 0, sizeof b); memcpy(b.s, s, NS); nHit = 0; nRec = 0; best2 = 99; recCut = 99; int best = 99, par = wingParity(s), k = 0, zero = 0;
  for (int ax = 0; ax < 3; ax++) for (int pr = 0; pr < 3; pr++, k++) { turnCand(&rt1[k].c, &b, 0, toX[ax]); const u8 *z = rt1[k].c.s; int p2 = (pr + 1) % 3; rt1[k].pr = pr; rt1[k].x2 = cmask(z, p2); rt1[k].t2 = cmask(z + 24, p2); rt1[k].a2 = fixAxis(z, p2); rt1[k].par = par; B1 *q = &BM1[k]; q->x = cmask(z, pr); q->t = cmask(z + 24, pr); q->ax = fixAxis(z, pr); q->root = k; q->mv = 255; q->up = k; if (TWIN) continue; int d = near1(q->x, q->t, q->ax); if (d <= DB1) { if (d < best) best = d; if (d == 0) { zero = 1; addRec(k, 0, rt1[k].x2, rt1[k].t2, rt1[k].a2, par); } else HI1[nHit++] = (Hit){ k, 0, 255, d, d }; } }
  nb1[0] = 9; if (TWIN) { nb1[0] = starts1(W); for (u32 i = 0; i < nb1[0]; i++) { const B1 *q = &BM1[i]; int d = near1(q->x, q->t, q->ax); if (d > DB1) continue; if (d < best) best = d; if (d == 0) { const int v = q->up; addRec(i, 0, 0, 0, rt1[v].a2, par); } else if (nHit < MH1) HI1[nHit++] = (Hit){ i, 0, 255, d, d }; } } (void)zero;
  for (int L = 1; L < MLEV - 1; L++) {
    if (best < 99 && L > best + extra) break; const B1 *P = BM1 + (L - 1) * MW1; u32 nc = 0; static u32 hh[1024]; memset(hh, 0, sizeof hh);
    for (u32 i = 0; i < nb1[L - 1]; i++) { u32 x = P[i].x, t = P[i].t; int ax = P[i].ax, la = P[i].mv == 255 ? -1 : AX[P[i].mv], lk = P[i].mv == 255 ? -1 : KL[P[i].mv];
      for (int q = 0; q < 45; q++) { int a = AX[q], kk = KL[q]; if (a == la && kk <= lk) continue; u32 u = AP(BP[1][q], t), y = kk == 2 ? x : AP(BP[0][q], x); int na = FX[ax][q], dt = DT1[I8(u) * 3 + na], dx = DX1[I8(y)];
        if (dt <= DB1 && dx <= DB1) { int d = near1(y, u, na); if (d <= DB1 && nHit < MH1 && L + d <= best + 2 + extra) { if (L + d < best) best = L + d; HI1[nHit++] = (Hit){ i, L - 1, q, d, L + d }; } }
        int sc = W15[dx] + W15[dt]; SC1[nc] = sc; ID1[nc++] = i * 45 + q; hh[sc]++; } }
    int th = 0; u32 acc = 0; while (th < 1023 && acc + hh[th] < W + W / 5) acc += hh[th++]; dGen++; u32 out = 0; B1 *N = BM1 + L * MW1;
    for (int pass = 0; pass < 2; pass++) for (u32 c = 0; c < nc && out < W; c++) { if (pass ? SC1[c] != th : SC1[c] >= th) continue; u32 i = ID1[c] / 45; int q = ID1[c] % 45; u32 y = KL[q] == 2 ? P[i].x : AP(BP[0][q], P[i].x), u = AP(BP[1][q], P[i].t); int na = FX[P[i].ax][q]; u32 h = (y ^ u * 0x9E3779B1u ^ (u32)na << 20) * 0x85EBCA6Bu; h = (h ^ h >> 15); u32 tag = (h & 0x3FFFFFu) << 10 | (dGen & 1023), p = (h * 0xC2B2AE35u) >> 17; int dup = 0; while ((DD1[p] & 1023) == (dGen & 1023)) { if (DD1[p] == tag) { dup = 1; break; } p = (p + 1) & 32767; } if (dup) continue; DD1[p] = tag; N[out++] = (B1){ y, u, i, na, q, P[i].root }; }
    nb1[L] = out;
  }
  for (int tot = best; tot <= best + 2 + extra; tot++) { for (u32 j = 0; j < nHit; j++) { const Hit *h = &HI1[j]; if (h->tot != tot) continue; if (nRec > maxRec) break; int L = h->mv == 255 ? 0 : h->lev + 1, l = h->lev; u32 i = h->up; if (L) path[L - 1] = h->mv; int root; for (;;) { const B1 *p = &BM1[l * MW1 + i]; root = p->root; if (l == 0) break; path[l - 1] = p->mv; i = p->up; l--; }
      const B1 *r = &BM1[root]; const int v = r->up; u32 x = r->x, t = r->t, x2 = rt1[v].x2, t2 = rt1[v].t2; int ax = r->ax, a2 = rt1[v].a2, pa = par; for (int m = 0; m < L; m++) { int q = path[m]; if (KL[q] != 2) x = AP(BP[0][q], x), x2 = AP(BP[0][q], x2); t = AP(BP[1][q], t); t2 = AP(BP[1][q], t2); ax = FX[ax][q]; a2 = FX[a2][q]; pa ^= (KL[q] == 1 || KL[q] == 3) && TURN(q) != 2; }
      if (L) down1(x, t, ax, h->d, L, root, x2, t2, a2, pa); else { for (int q = 0; q < 45; q++) { u32 u = AP(BP[1][q], t), y = KL[q] == 2 ? x : AP(BP[0][q], x); int na = FX[ax][q]; if (near1(y, u, na) == h->d - 1) { path[0] = q; down1(y, u, na, h->d - 1, 1, root, KL[q] == 2 ? x2 : AP(BP[0][q], x2), AP(BP[1][q], t2), FX[a2][q], pa ^ ((KL[q] == 1 || KL[q] == 3) && TURN(q) != 2)); } } } } if (nRec > maxRec) break; }
  return best;
}
// ---- phase 2a
#define CAP2 6000
static Cand *C2; static u32 n2, cap2; static int cr2; static u8 AJ[27], KJ[27];
static void names2(Cand *d, const Rec *r) {
  const int pr = rt1[r->root].pr, p2 = (pr + 1) % 3; for (int o = 0; o < 2; o++) for (int i = 0; i < 24; i++) { u8 *c = &d->s[o * 24 + i]; *c = NM[LRM >> i & 1 ? pr : (o ? r->t2 : r->x2) >> i & 1 ? p2 : 3 - pr - p2][SORT[*c]]; if (*c > 5) hpBad++; }
  if (r->swap) for (int i = 48; i < 72; i++) d->s[i] = d->s[i] == EQW[0] ? EQW[1] : d->s[i] == EQW[1] ? EQW[0] : d->s[i];
}
// three colours: other names for the wings.  how = 0: any wings of the same look change places, 1: only wings that stand on places of the same class (A or B), 2: also only within the four places between U and D or
// within the other eight, 3: only within the other eight.  The permutation stays even; nam = number of the naming, 0 = as it is
static void renam(Cand *d, u32 nam, u32 key, int how) {
  if (!nam) return; u32 r = (nam * 0x9E3779B1u ^ key * 0x85EBCA6Bu) | 1; u8 *s = d->s + 48, t[24]; int g[24]; for (int i = 0; i < 24; i++) t[i] = s[i], g[i] = look(s[i]) * 4 + (how ? (CA >> i & 1) : 0) + (how == 2 && EI[i] < 4 ? 2 : 0) + (how == 3 && EI[i] < 4 ? 100 + i * 8 : 0);
  int odd = 0; for (int i = 23; i > 0; i--) { u8 c[24]; int n = 0; for (int j = 0; j <= i; j++) if (g[j] == g[i]) c[n++] = j; r ^= r << 13; r ^= r >> 17; r ^= r << 5; int j = c[r % n]; if (j != i) { u8 x = t[i]; t[i] = t[j]; t[j] = x; odd ^= 1; } }
  if (odd) { for (int i = 0; i < 24 && odd; i++) for (int j = 0; j < i; j++) if (g[j] == g[i]) { u8 x = t[i]; t[i] = t[j]; t[j] = x; odd = 0; break; } if (odd) return; } memcpy(s, t, 24);
}
static void keep2(int n) { Cand *d = &C2[n2]; const Rec *r = &RC[cr2]; *d = rt1[r->root].c; addTurns(d, r->mv, r->n); if (TWIN) names2(d, r); addTurns(d, path, n); if (setPut(hashOf(d))) n2++; }
static void dfs2(int xi, int ti, int par, int left, int la, int lk, int dep) {
  TICK() const u16 *a = TX[xi], *b = TT[ti];
  for (int q = 0; q < NJ; q++) { if (AJ[q] == la && KJ[q] <= lk) continue; int p = par ^ PJ[q]; if (lookJ(a[q], b[q], p) > left - 1) continue; path[dep] = MJ[q]; if (left == 1) { if (fresh(1, path, dep + 1)) keep2(dep + 1); if (n2 >= cap2) { stop = 1; return; } continue; } dfs2(a[q], b[q], p, left - 1, AJ[q], KJ[q], dep + 1); if (stop) return; }
}
static int phase2(u32 cap, int slack, double ms) {
  if (!C2) { C2 = alloc(CAP2 * sizeof(Cand)); for (int q = 0; q < NJ; q++) AJ[q] = AX[MJ[q]], KJ[q] = KL[MJ[q]]; } cap2 = cap < CAP2 ? cap : CAP2; n2 = 0; have = &n2; nodes = 0; least = 0; stop = 0; tEnd = clock_ms() + ms; setClear(15);
  for (int L = best2; L <= best2 + slack && !stop; L++) for (u32 i = 0; i < nRec && !stop; i++) { if (RC[i].tot > L) continue; cr2 = i; int left = L - RC[i].n; if (left == 0) { keep2(0); if (n2 >= cap2) stop = 1; continue; } if (left > DJ) continue; dfs2(RC[i].xi, RC[i].ti, RC[i].par, left, -1, -1, 0); }
  return n2;
}
// ================================================================ phase 2b: the wings of every pair in different classes, middle edges turned the right way for one axis, centres in the set that half turns of the inner layers can solve
// CA: class A places (one facelet of each of the 12 edges) for the classes that belong to the z axis
static u8 *CXb, *CTb, *CXa, *CTa;  static u8 S4I[8]; static const u8 S4V[4] = { 0, 3, 5, 6 };
static inline u32 fidx(u32 m) { return (RK4[(m & 15) | (m >> 8 & 240)] * 70 + RK4[(m >> 4 & 15) | (m >> 12 & 240)]) * 70 + RK4[(m >> 8 & 15) | (m >> 16 & 240)]; }
static u32 funidx(u32 i) { u32 c = F70[i % 70], b = F70[i / 70 % 70], a = F70[i / 4900]; return (a & 15) | (b & 15) << 4 | (c & 15) << 8 | (a >> 4) << 12 | (b >> 4) << 16 | (c >> 4) << 20; }
static u32 flipMask(int s) { return (s & 1 ? UDM : 0) | (s & 2 ? LRM : 0) | (s & 4 ? FBM : 0); }
// from phase 2b on every move keeps the pairs of opposite faces: the marks of one kind of centre are three numbers 0..69 (U D, R L, F B) that move independently: QT[kind][move][part][number]; packed: 8 bits each
static u8 QT[2][45][3][70];
#define QM(o, m, v) (QT[o][m][0][(v) & 255] | QT[o][m][1][(v) >> 8 & 255] << 8 | QT[o][m][2][(v) >> 16] << 16)
#define QI(v) ((((v) & 255) * 70 + ((v) >> 8 & 255)) * 70 + ((v) >> 16))
static u32 qpack(u32 m) { u32 f = fidx(m); return f / 4900 | f / 70 % 70 << 8 | f % 70 << 16; }
static void tabQ(void) { for (int o = 0; o < 2; o++) for (int i = 0; i < Nb; i++) { int m = Mb[i]; for (int k = 0; k < 70; k++) { u32 f = fidx(AP(BP[o][m], funidx(k * 4900 + k * 70 + k))); QT[o][m][0][k] = f / 4900; QT[o][m][1][k] = f / 70 % 70; QT[o][m][2][k] = f % 70; } } }
// distance of the centre marks to the set that the moves `gl` make from the solved centres, with the moves `ml`
static u8 *cosetTab(int isT, const u8 *ml, int nm, const u8 *gl, int ng) {
  int S = isT ? 4 : 1; u32 N = 343000 * S; u8 *D = alloc(N); __auto_type mk = mark(); u32 *Q = alloc(N * 4); memset(D, 255, N); u32 h = 0, e = 0, g0 = fidx(0xFFF) * S; D[g0] = 0; Q[e++] = g0;
  for (int pass = 0; pass < 2; pass++) { h = 0; const u8 *l = pass ? ml : gl; int n = pass ? nm : ng; while (h < e) { u32 v = Q[h++]; int s = isT ? S4V[v & 3] : 0, d = pass ? D[v] + 1 : 0; u32 x = isT ? v >> 2 : v, a = x / 4900, b = x / 70 % 70, c = x % 70; for (int i = 0; i < n; i++) { int m = l[i]; const u8 (*q)[70] = QT[isT][m]; u32 y = ((u32)q[0][a] * 70 + q[1][b]) * 70 + q[2][c]; if (isT) y = y * 4 + S4I[s ^ SG[m]]; if (D[y] == 255) { D[y] = d; Q[e++] = y; } } } }
  release(mk); return D;
}
static u16 (*TM)[27]; static u32 MM[2048]; static int nM; static u16 *IM4;          // middle edges: 2048 ways to stand (0 = all right); IM4: from the 12 bits "the marked facelet of the piece at this edge is in class A"
static u32 key12(u32 m) { u32 v = 0; for (m &= CA; m; m &= m - 1) v |= 1u << G.PID[__builtin_ctz(m)]; return v; }
static void tabMid(void) {
  TM = alloc(2048 * 54); IM4 = alloc(4096 * 2); memset(IM4, 255, 8192); u32 h = 0; MM[0] = CA; IM4[4095] = 0; nM = 1;
  for (; h < (u32)nM; h++) for (int i = 0; i < Nb; i++) { u32 y = AP(BP[3][Mb[i]], MM[h]), k = key12(y); if (IM4[k] == 65535) { IM4[k] = nM; MM[nM++] = y; } TM[h][i] = IM4[k]; }
}
// wings and middle edges together, everything within DWM turns of the goal: hash table of (class of the middle edges, wings); 32 symmetries: 16 that keep the z axis, and the two classes of places may change their names.
// The key (31 bits) is mixed by a bijection: the upper 20 bits are the place in the table, the lower 29 bits are stored, 3 bits distance
#define DWM 7
#define HBW 20
static u32 WST[16][3][256], *HW, nHW; static u8 CLM[2048], SYM[2048]; static u16 (*SM2)[2048], REPM[256]; static u32 STM[256]; static int nClM;
static inline u32 wing32(u32 W, int g) { u32 w = AP(WST[g & 15], W); return g & 16 ? w ^ 0xFFFFFF : w; }
static u32 *HF, *WQ, wqH, wqE, wqLev; static int nearW = DWM;          // HF: sieve, one bit for every entry, small enough for the cache;  WQ: queue of the search, its last level is done in idle time (more());  nearW: what every state that is not found needs at least
static int lookW(u32 W, int mi) { u32 k = ((u32)CLM[mi] << 24 | wing32(W, SYM[mi])) * 0x9E3779B1u & 0x7FFFFFFF, p = k >> (31 - HBW), t = k << 3; if (!(HF[k >> 14] >> (k >> 9 & 31) & 1)) return nearW; while (HW[p]) { if ((HW[p] ^ t) < 8) return HW[p] & 7; p = (p + 1) & ((1u << HBW) - 1); } return nearW; }
static int putW(u32 key, int d) { u32 k = key * 0x9E3779B1u & 0x7FFFFFFF, p = k >> (31 - HBW), t = k << 3; while (HW[p]) { if ((HW[p] ^ t) < 8) return 0; p = (p + 1) & ((1u << HBW) - 1); } HW[p] = t | d; HF[k >> 14] |= 1u << (k >> 9 & 31); nHW++; return 1; }
#define WQN 70000
static void addW(u32 W, int m, int d) { int c = CLM[m]; u32 w = wing32(W, SYM[m]); if (!putW((u32)c << 24 | w, d)) return; if (wqE < WQN) WQ[wqE++] = (u32)c << 24 | w; for (u32 st = STM[c] & ~1u; st; st &= st - 1) { u32 k = (u32)c << 24 | wing32(w, __builtin_ctz(st)); if (putW(k, d) && wqE < WQN) WQ[wqE++] = k; } }
static void levelW(int d, u32 to) { for (; wqH < to; wqH++) { int m = REPM[WQ[wqH] >> 24]; u32 w = WQ[wqH] & 0xFFFFFF; for (int i = 0; i < Nb; i++) addW(AP(BP[2][Mb[i]], w), TM[m][i], d); } }
static void tabWM(void) {
  u8 mi[2][24]; mirrorX(2, mi[0]); mirrorX(3, mi[1]); int n = 0; SM2 = alloc(32 * 4096); __auto_type mk0 = mark(); (void)mk0;
  for (int e = 0; e < 2; e++) for (int r = 0; r < 24; r++) if (G.AXI[r][2] == 2) { u8 w[24], m[24]; u32 iw = 0, im = 0; for (int i = 0; i < 24; i++) { w[i] = G.ROT[r][48 + i] - 48; m[i] = G.ROT[r][72 + i] - 72; if (e) w[i] = mi[0][w[i]], m[i] = mi[1][m[i]]; } for (int i = 0; i < 24; i++) if (CA >> i & 1) iw |= 1u << w[i], im |= 1u << m[i];
      if (iw != im) { im = 0; for (int i = 0; i < 24; i++) { m[i] = G.PART[m[i]]; if (CA >> i & 1) im |= 1u << m[i]; } } if (iw != im || (iw != CA && iw != (CA ^ 0xFFFFFF))) hpBad++;
      for (int b = 0; b < 3; b++) for (int v = 0; v < 256; v++) { u32 y = 0; for (int i = 0; i < 8; i++) if (v >> i & 1) y |= 1u << w[b * 8 + i]; WST[n][b][v] = y; }
      for (int i = 0; i < nM; i++) { u32 y = 0; for (int k = 0; k < 24; k++) if (MM[i] >> k & 1) y |= 1u << m[k]; u32 k = key12(y); SM2[n][i] = IM4[k]; SM2[n + 16][i] = IM4[k ^ 4095]; if (IM4[k] == 65535 || IM4[k ^ 4095] == 65535) hpBad++; } n++; }
  memset(CLM, 255, sizeof CLM); for (int i = 0; i < nM; i++) if (CLM[i] == 255) { REPM[nClM] = i; STM[nClM] = 0; for (int g = 0; g < 32; g++) { int j = SM2[g][i]; if (j == i) STM[nClM] |= 1u << g; if (CLM[j] == 255) { CLM[j] = nClM; for (int z = 0; z < 32; z++) if (SM2[z][j] == i) { SYM[j] = z; break; } } } nClM++; }
  HW = alloc(4u << HBW); memset(HW, 0, 4u << HBW); HF = alloc(1u << 19); memset(HF, 0, 1u << 19); WQ = alloc(WQN * 4);
  addW(CA, 0, 0); wqLev = wqE; for (int d = 1; d < DWM; d++) { levelW(d, wqLev); wqLev = wqE; }
}
static u32 CAal[3]; static u8 REFA[27][3][24], ASOK[27];
static void tab2b(void) {
  u32 c = 1, st = 1; while (st) { int x = __builtin_ctz(st); st &= st - 1; for (int i = 0; i < N3; i++) { int y = G.SP[M3[i]][72 + x] - 72; if (!(c >> y & 1)) c |= 1u << y, st |= 1u << y; } } CA = c;
  int k = 0; for (int v = 0; v < 256; v++) if (pop12[v] == 4) { RK4[v] = k; F70[k++] = v; } S4I[0] = 0; S4I[3] = 1; S4I[5] = 2; S4I[6] = 3;
  tabQ(); CXb = cosetTab(0, Mb, Nb, M3, N3); CTb = cosetTab(1, Mb, Nb, M3, N3); CXa = cosetTab(0, M3, N3, Mh, Nh); CTa = cosetTab(1, M3, N3, Mh, Nh); tabMid(); tabWM();
  for (int al = 0; al < 3; al++) CAal[al] = AP(BR[3][G.RIV[toZ[al]]], CA);
  for (int as = 0; as < 27; as++) { int ax[3] = { as % 3, as / 3 % 3, as / 9 }; ASOK[as] = ax[0] != ax[1] && ax[0] != ax[2] && ax[1] != ax[2]; if (!ASOK[as]) continue; for (int al = 0; al < 3; al++) for (int w = 0; w < 24; w++) { int la = ax[(w >> 2) % 3], lb = ax[(G.PART[w] >> 2) % 3], f = la == 0 ? 1 : la == 1 ? 0 : 2; for (int q = 0; q < 4; q++) if (faceAxis[G.PART[f * 4 + q] >> 2] == lb) { REFA[as][al][w] = CAal[al] >> (f * 4 + q) & 1; break; } } }
}
typedef struct { u32 W, x, t; u16 c, mi; u8 r, h, tot, nam; } Root3;
#define MR3 60000
static Root3 *R3; static u32 nR3; static int best3, slk3; static Cand *C3; static u32 n3, cap3; static Cand cur3; static u8 Ab[27], Kb[27], Sb[27];
// all ways to name the two wings of every pair A and B (an even number of changes, up to the change of all) for the three axes
static void roots3(int ci, int nam) {
  Cand cc; const Cand *c = &C2[ci]; if (nam) { cc = *c; renam(&cc, nam, ci, 0); c = &cc; } const u8 *s = c->s; int pos[3] = { s[121], s[120], s[122] }, ax[3], as, inv[24], im[24]; for (int a = 0; a < 3; a++) ax[pos[a] % 3] = a; as = ax[0] + 3 * ax[1] + 9 * ax[2]; for (int i = 0; i < 24; i++) inv[s[48 + i]] = i, im[s[72 + i]] = i;
  u32 x = 0, t = 0; for (int i = 0; i < 24; i++) { int p = pos[faceAxis[i >> 2]]; if (s[i] == p) x |= 1u << i; if (s[24 + i] == p) t |= 1u << i; }
  for (int al = 0; al < 3; al++) { int r = toZ[al], fl = 0; for (int f = 0; f < 3; f++) { int q = G.ROT[r][120 + f] - 120; if (q > 2) fl |= 1 << (q - 3); } u32 xi = qpack(AP(BR[0][r], x) ^ flipMask(fl)), ti = qpack(AP(BR[1][r], t) ^ flipMask(fl)); int hc = CXb[QI(xi)], h2 = CTb[QI(ti) * 4]; if (h2 > hc) hc = h2; if (c->g + hc > best3 + slk3) continue;
    u32 dw[12], W = 0, M = 0; u16 dk[12]; for (int w = 0; w < 24; w++) if (REFA[as][al][w]) { int k = G.PID[w], p = G.PART[w]; u32 a0 = 1u << (G.ROT[r][48 + inv[w]] - 48), b0 = 1u << (G.ROT[r][48 + inv[p]] - 48); int m0 = G.ROT[r][72 + im[w]] - 72; W |= a0; M |= 1u << m0; dw[k] = a0 | b0; dk[k] = 1 << G.PID[m0]; }
    u32 mk = key12(M); for (int g = 0;;) { int mi = IM4[mk]; if (mi == 65535) break; int h = lookW(W, mi); if (h < nearW) { if (hc > h) h = hc; if (c->g + h <= best3 + slk3) { if (c->g + h < best3) best3 = c->g + h; while (nR3 >= MR3 && slk3 >= 0) { u32 k = 0; for (u32 i = 0; i < nR3; i++) if (R3[i].tot <= best3 + slk3) R3[k++] = R3[i]; if (k >= MR3 * 7 / 8) slk3--; nR3 = k; } if (nR3 < MR3 && c->g + h <= best3 + slk3) R3[nR3++] = (Root3){ W, xi, ti, ci, mi, r, h, c->g + h, nam }; } }
      if (++g == 1024) break; int b = __builtin_ctz(g); W ^= dw[b] ^ dw[b + 1]; mk ^= dk[b] ^ dk[b + 1]; } }
}
static void keep3(int n) { Cand *d = &C3[n3]; *d = cur3; addTurns(d, path, n); if (setPut(hashOf(d))) n3++; }
static void dfs3(u32 W, int mi, u32 x, u32 t, int sg, int left, int la, int lk, int dep) {
  TICK() const int l1 = left - 1; const u16 *tm = TM[mi];
  for (int q = 0; q < Nb; q++) { if (Ab[q] == la && Kb[q] <= lk) continue; int m = Mb[q]; if (l1 == 0 && IN3[m]) continue; u32 u = QM(0, m, x); if (CXb[QI(u)] > l1) continue; u32 v = QM(1, m, t); int s2 = sg ^ Sb[q]; if (CTb[QI(v) * 4 + S4I[s2]] > l1) continue; u32 w = AP(BP[2][m], W); int y = tm[q]; if (lookW(w, y) > l1) continue;
    path[dep] = m; if (l1 == 0) { if (fresh(2, path, dep + 1)) keep3(dep + 1); if (n3 >= cap3) { stop = 1; return; } continue; } dfs3(w, y, u, v, s2, l1, Ab[q], Kb[q], dep + 1); if (stop) return; }
}
#define CAP3 6000
static int first3;
static int phase3(u32 cap, int slack, int more, double ms) {
  if (!C3) { C3 = alloc(CAP3 * sizeof(Cand)); R3 = AR; for (int q = 0; q < Nb; q++) Ab[q] = AX[Mb[q]], Kb[q] = KL[Mb[q]], Sb[q] = SG[Mb[q]]; } cap3 = cap < CAP3 ? cap : CAP3; n3 = 0; have = &n3; nodes = 0; least = atLeast(16000); stop = 0; tEnd = clock_ms() + ms; nR3 = 0; best3 = 99; first3 = 0; setClear(15);
  slk3 = slack; for (int v = 0; v < (TWIN ? V2 : 1); v++) for (u32 i = 0; i < n2; i++) roots3(i, v);
  for (int L = best3; !stop && !(first3 && L > first3 + more); L++) { for (u32 i = 0; i < nR3 && !stop; i++) { const Root3 *r = &R3[i]; if (r->tot > L) continue; { Cand cc = C2[r->c]; renam(&cc, r->nam, r->c, 0); turnCand(&cur3, &cc, r->c, r->r); } int left = L - cur3.g; if (left == 0) { keep3(0); if (n3 >= cap3) stop = 1; continue; } dfs3(r->W, r->mi, r->x, r->t, 0, left, -1, -1, 0); } if (n3 && !first3) first3 = L; if (L > 60) break; }
  return n3;
}
// ================================================================ phase 3a: four edges whose two wings and middle piece all stand in the layer between U and D (each somewhere), centres in the set of the next group; phase 3b: these four edges joined
// edge places e: 0..3 the layer between U and D, 4..11 the others; EA: class A facelet of a place, EI: place of a facelet
static u8 EA[12], EV[3][45][12];          // EV[0 wings A, 1 wings B, 2 middle edges][move][place] = new place
static u16 I4[4096], S495[495]; static u16 T495[3][495][45]; static u8 *DP[3];          // sets of four places
static u8 P24[24][4], I24[256]; static u16 T576[576][19]; static u8 A3m[45], K3m[45], Ahm[45], Khm[45], A4m[45], K4m[45];
typedef struct { u32 mx, mt; int ms, N; u16 *T; u8 *D; u32 *kx, *kt; int hb; int *H; } Part;          // closed part of the centres under the moves of a phase
static u32 hashP(const Part *p, u32 x, u32 t) { u32 h = (x * 0x9E3779B1u) ^ (t * 0x85EBCA6Bu); return (h ^ h >> 15) * 0xC2B2AE35u >> (32 - p->hb); }
static int findP(const Part *p, u32 x, u32 t, int s) { x &= p->mx; t &= p->mt; t |= (u32)(s & p->ms) << 24; u32 h = hashP(p, x, t); while (p->H[h] >= 0) { int i = p->H[h]; if (p->kx[i] == x && p->kt[i] == t) return i; h = (h + 1) & ((1u << p->hb) - 1); } return -1 - (int)h; }
static void part(Part *p, u32 mx, u32 mt, int ms, int max, const u8 *ml, int nm, const u8 *gl, int ng) {          // goal: what the moves gl make from the solved centres (any of the sides may be exchanged by half turns of the middle layers)
  p->mx = mx; p->mt = mt; p->ms = ms; p->hb = 4; while ((1 << p->hb) < max * 2) p->hb++; p->H = alloc(4u << p->hb); memset(p->H, 255, 4u << p->hb); p->kx = alloc(max * 4); p->kt = alloc(max * 4); p->D = alloc(max); p->T = alloc(max * nm * 2); int n = 0, h = 0;
#define ADDP(X, T_, S, d) ({ int i_ = findP(p, X, T_, S); if (i_ < 0) { p->H[-1 - i_] = n; p->kx[n] = (X) & mx; p->kt[n] = ((T_) & mt) | (u32)((S) & ms) << 24; p->D[n] = d; i_ = n++; } i_; })
  for (int g = 0; g < 4; g++) { int s = S4V[g]; u32 f = 0xFFF ^ flipMask(s); ADDP(f, f, s, 0); }
  for (; h < n; h++) for (int i = 0; i < ng; i++) { int m = gl[i]; u32 x = AP(BP[0][m], p->kx[h]), t = AP(BP[1][m], p->kt[h] & 0xFFFFFF); int s = (p->kt[h] >> 24) ^ SG[m]; ADDP(x, t, s, 0); }
  for (h = 0; h < n; h++) for (int i = 0; i < nm; i++) { int m = ml[i]; u32 x = AP(BP[0][m], p->kx[h]), t = AP(BP[1][m], p->kt[h] & 0xFFFFFF); int s = (p->kt[h] >> 24) ^ SG[m], d = p->D[h] + 1; int r = ADDP(x, t, s, d); p->T[h * nm + i] = r; }
  p->N = n;
}
static Part PLR, PFB; static u8 *DLR, *DFB;
static void marks(const u8 *s, u32 *x, u32 *t) { int pos[3] = { s[121], s[120], s[122] }; *x = *t = 0; for (int i = 0; i < 24; i++) { int p = pos[faceAxis[i >> 2]]; if (s[i] == p) *x |= 1u << i; if (s[24 + i] == p) *t |= 1u << i; } }
static u8 *pairSets(int a, int b) {          // distance of two sets of four places (kinds a and b) to the middle layer
  u32 N = 495 * 495; u8 *D = alloc(N); __auto_type mk = mark(); u32 *Q = alloc(N * 4), h = 0, e = 0; memset(D, 255, N); int g = I4[15]; D[g * 495 + g] = 0; Q[e++] = g * 495 + g; while (h < e) { u32 v = Q[h++], y = v % 495, x = v / 495; for (int i = 0; i < N3; i++) { int m = M3[i]; u32 z = T495[a][x][m] * 495 + T495[b][y][m]; if (D[z] == 255) { D[z] = D[v] + 1; Q[e++] = z; } } } release(mk); return D;
}
// product of a small table (n1 states, transitions t1 [n1][nm]) and a closed part of the centres
static u8 *product(const u16 *t1, int n1, const Part *p, int nm, int cut) {
  u32 N = (u32)n1 * p->N; u8 *D = alloc(N); __auto_type mk = mark(); u32 *Q = alloc(N * 4), h = 0, e = 0; memset(D, 255, N); for (int g = 0; g < p->N; g++) if (p->D[g] == 0) { D[g] = 0; Q[e++] = g; }
  while (h < e) { u32 v = Q[h++], a = v / p->N, b = v % p->N; int d = D[v] + 1; if (d > cut) break; const u16 *ta = t1 + a * nm, *tb = p->T + b * nm; for (int i = 0; i < nm; i++) { u32 z = (u32)ta[i] * p->N + tb[i]; if (D[z] == 255) { D[z] = d; Q[e++] = z; } } }
  for (u32 i = 0; i < N; i++) if (D[i] == 255) D[i] = cut + 1; release(mk); return D;
}
static void tab3(void) {
  int n = 0; for (int i = 0; i < 24; i++) if (CA >> i & 1 && (i >> 2) % 3 != 0) EA[n++] = i; for (int i = 0; i < 24; i++) if (CA >> i & 1 && (i >> 2) % 3 == 0) EA[n++] = i; for (int e = 0; e < 12; e++) EI[EA[e]] = EI[G.PART[EA[e]]] = e;
  for (int m = 0; m < 45; m++) for (int e = 0; e < 12; e++) { EV[0][m][e] = EI[G.SP[m][48 + EA[e]] - 48]; EV[1][m][e] = EI[G.SP[m][48 + G.PART[EA[e]]] - 48]; EV[2][m][e] = EI[G.SP[m][72 + EA[e]] - 72]; }
  n = 0; for (int v = 0; v < 4096; v++) if (pop12[v] == 4) { S495[n] = v; I4[v] = n++; } for (int k = 0; k < 3; k++) for (int i = 0; i < N3; i++) { int m = M3[i]; for (int s = 0; s < 495; s++) { int v = 0; for (int e = 0; e < 12; e++) if (S495[s] >> e & 1) v |= 1 << EV[k][m][e]; T495[k][s][m] = I4[v]; } }
  DP[0] = pairSets(2, 0); DP[1] = pairSets(2, 1); DP[2] = pairSets(0, 1);
  n = 0; for (int v = 0; v < 256; v++) { int a = v & 3, b = v >> 2 & 3, c = v >> 4 & 3, d = v >> 6; if (a != b && a != c && a != d && b != c && b != d && c != d) { P24[n][0] = a; P24[n][1] = b; P24[n][2] = c; P24[n][3] = d; I24[v] = n++; } }          // P24[i][e]: where the wing that belongs to the middle piece at e stands
  for (int i = 0; i < Nh; i++) { int m = Mh[i]; u8 t[2][24]; for (int k = 0; k < 2; k++) for (int p = 0; p < 24; p++) { int q[4]; for (int e = 0; e < 4; e++) q[EV[2][m][e]] = EV[k][m][P24[p][e]]; t[k][p] = I24[q[0] | q[1] << 2 | q[2] << 4 | q[3] << 6]; } for (int a = 0; a < 24; a++) for (int b = 0; b < 24; b++) T576[a * 24 + b][i] = t[0][a] * 24 + t[1][b]; }
  part(&PLR, LRM, LRM, 2, 1000, Mh, Nh, M4, N4); part(&PFB, FBM, FBM, 4, 1000, Mh, Nh, M4, N4);
  { u16 *r = alloc(576 * 19 * 2); (void)r; }
  int id = I24[0 | 1 << 2 | 2 << 4 | 3 << 6] * 25; static u16 nm2[576]; for (int i = 0; i < 576; i++) nm2[i] = i; nm2[0] = id; nm2[id] = 0; static u16 T2[576][19]; for (int i = 0; i < 576; i++) for (int q = 0; q < Nh; q++) T2[nm2[i]][q] = nm2[T576[i][q]]; memcpy(T576, T2, sizeof T2);          // number 0 = joined
  DLR = product(T576[0], 576, &PLR, Nh, 200); DFB = product(T576[0], 576, &PFB, Nh, 200);
}
static int id576(int a, int b) { int id = I24[0 | 1 << 2 | 2 << 4 | 3 << 6] * 25, v = a * 24 + b; return v == id ? 0 : v == 0 ? id : v; }
typedef struct { u32 x, t; u16 c, a, b, m; u8 r, h, tot, nam; } Root4;
#define MR4 60000
#define CAP4 6000
static Root4 *R4; static u32 nR4; static int best4, first4; static Cand *C4; static u32 n4, cap4; static Cand cur4;
static void places(const u8 *s, u8 *pA, u8 *pB, u8 *pM) { for (int i = 0; i < 24; i++) { int k = G.PID[s[48 + i]], e = EI[i]; if (CA >> i & 1) { pA[k] = e; pM[G.PID[s[72 + i]]] = e; } else pB[k] = e; } }
static void roots4(int ci, int slack, int nam) {
  for (int f = 0; f < 2; f++) { Cand c; turnCand(&c, &C3[ci], ci, f ? roZ : 0); renam(&c, nam, ci, 1); u32 x, t; marks(c.s, &x, &t); x = qpack(x); t = qpack(t); int hc = CXa[QI(x)], h2 = CTa[QI(t) * 4]; if (h2 > hc) hc = h2; int lim = best4 + slack - c.g; if (hc > lim) continue; u8 pA[12], pB[12], pM[12]; places(c.s, pA, pB, pM);
    for (int i = 0; i < 495; i++) { int v = S495[i], a = 0, b = 0, m = 0; for (; v; v &= v - 1) { int k = __builtin_ctz(v); a |= 1 << pA[k]; b |= 1 << pB[k]; m |= 1 << pM[k]; } a = I4[a]; b = I4[b]; m = I4[m]; int h = DP[0][m * 495 + a], h1 = DP[1][m * 495 + b], h3 = DP[2][a * 495 + b]; if (h1 > h) h = h1; if (h3 > h) h = h3; if (hc > h) h = hc; if (h > lim) continue; if (c.g + h < best4) { best4 = c.g + h; lim = best4 + slack - c.g; }
      if (nR4 >= MR4) { u32 k = 0; for (u32 j = 0; j < nR4; j++) if (R4[j].tot <= best4 + slack) R4[k++] = R4[j]; nR4 = k; } if (nR4 < MR4) R4[nR4++] = (Root4){ x, t, ci, a, b, m, f, h, c.g + h, nam }; } }
}
typedef struct { u16 e, l, f; u8 h, tot; } Root5;
static Root5 *R5; static int best5;
// an answer of phase 3a counts when phase 3b can go on from it (one in six: the two kinds of wings must belong to the same way of splitting the four places into two pairs)
static void keep4(int n) {
  Cand *c = &C4[n4], base = cur4; addTurns(&base, path, n);
  for (int v = 0; v < (TWIN ? V4 : 1) && n4 < cap4; v++, c = &C4[n4]) { *c = base; renam(c, v, n4, 2); u8 pA[12], pB[12], pM[12], at[4] = { 0 }; places(c->s, pA, pB, pM); for (int k = 0; k < 12; k++) if (pM[k] < 4) at[pM[k]] = k;
    int a = 0, b = 0; for (int e = 0; e < 4; e++) a |= pA[at[e]] << 2 * e, b |= pB[at[e]] << 2 * e; u32 x, t; marks(c->s, &x, &t); int e = id576(I24[a], I24[b]), l = findP(&PLR, x, t, 0), f = findP(&PFB, x, t, 0); if (l < 0 || f < 0) continue; int h = DLR[e * PLR.N + l], h2 = DFB[e * PFB.N + f]; if (h2 > h) h = h2; if (h > 200 || !setPut(hashOf(c))) continue;
    R5[n4++] = (Root5){ e, l, f, h, c->g + h }; if (c->g + h < best5) best5 = c->g + h; }
}
static void dfs4(int a, int b, int mm, u32 x, u32 t, int sg, int left, int la, int lk, int dep) {
  TICK() const int l1 = left - 1;
  for (int q = 0; q < N3; q++) { if (A3m[q] == la && K3m[q] <= lk) continue; int m = M3[q]; if (l1 == 0 && INL[3][m]) continue; int a2 = T495[0][a][m], m2 = T495[2][mm][m]; if (DP[0][m2 * 495 + a2] > l1) continue; int b2 = T495[1][b][m]; if (DP[1][m2 * 495 + b2] > l1 || DP[2][a2 * 495 + b2] > l1) continue; u32 u = QM(0, m, x); if (CXa[QI(u)] > l1) continue; u32 v = QM(1, m, t); int s2 = sg ^ SG[m]; if (CTa[QI(v) * 4 + S4I[s2]] > l1) continue;
    path[dep] = m; if (l1 == 0) { if (fresh(3, path, dep + 1)) keep4(dep + 1); if (n4 >= cap4) { stop = 1; return; } continue; } dfs4(a2, b2, m2, u, v, s2, l1, A3m[q], K3m[q], dep + 1); if (stop) return; }
}
static int phase4(u32 cap, int slack, int more, double ms) {
  if (!C4) { C4 = alloc(CAP4 * sizeof(Cand)); R5 = AR; R4 = (Root4 *)(R5 + CAP4); for (int q = 0; q < N3; q++) A3m[q] = AX[M3[q]], K3m[q] = KL[M3[q]]; } cap4 = cap < CAP4 ? cap : CAP4; n4 = 0; have = &n4; nodes = 0; least = atLeast(300000); stop = 0; tEnd = clock_ms() + ms; nR4 = 0; best4 = 99; first4 = 0; best5 = 99; setClear(16);
  for (int v = 0; v < (TWIN ? V3 : 1); v++) for (u32 i = 0; i < n3; i++) roots4(i, slack, v);
  for (int L = best4; !stop && !(first4 && L > first4 + more) && L < 70; L++) { for (u32 i = 0; i < nR4 && !stop; i++) { const Root4 *r = &R4[i]; if (r->tot > L) continue; turnCand(&cur4, &C3[r->c], r->c, r->r ? roZ : 0); renam(&cur4, r->nam, r->c, 1); int left = L - cur4.g; if (left == 0) { keep4(0); if (n4 >= cap4) stop = 1; continue; } dfs4(r->a, r->b, r->m, r->x, r->t, 0, left, -1, -1, 0); } if (n4 && !first4) first4 = L; }
  return n4;
}
// ================================================================ phase 4: orders of the eight other edges
#define NP8 40320
static u16 (*TP8)[2][16]; static u8 IM4T[45];          // TP8[order][0]: A wings against the middle pieces, [1]: B wings against the A wings;  IM4T: number of a turn in the list M4
static int rank8(const u8 *p) { static const u16 F[8] = { 5040, 720, 120, 24, 6, 2, 1, 1 }; int r = 0; for (int i = 0; i < 8; i++) { int c = 0; for (int j = i + 1; j < 8; j++) c += p[j] < p[i]; r += c * F[i]; } return r; }
static void unrank8(int r, u8 *p) { static const u16 F[8] = { 5040, 720, 120, 24, 6, 2, 1, 1 }; u8 a[8] = { 0, 1, 2, 3, 4, 5, 6, 7 }; for (int i = 0; i < 8; i++) { int c = r / F[i]; r -= c * F[i]; p[i] = a[c]; for (int j = c; j < 7; j++) a[j] = a[j + 1]; } }
static void tabP8(void) {
  TP8 = alloc(NP8 * 64); for (int i = 0; i < NP8; i++) { u8 p[8], q[8]; unrank8(i, p); for (int j = 0; j < N4; j++) { int m = M4[j]; for (int l = 0; l < 8; l++) q[EV[2][m][l + 4] - 4] = EV[0][m][p[l] + 4] - 4; TP8[i][0][j] = rank8(q); for (int l = 0; l < 8; l++) q[EV[0][m][l + 4] - 4] = EV[1][m][p[l] + 4] - 4; TP8[i][1][j] = rank8(q); } }
  memset(IM4T, 255, sizeof IM4T); for (int j = 0; j < N4; j++) { A4m[j] = AX[M4[j]]; K4m[j] = KL[M4[j]]; IM4T[M4[j]] = j; }
}
// ================================================================ phase 4: the other eight edges joined, all centres solved; tables of one relative order (8!) x all X or T centres, one order of every class under the symmetries that keep the y axis
// a: A wings against the middle pieces, b: B wings against the middle pieces seen in the mirror (so it is of the same kind), c: B wings against the A wings
static Part PX, PT; static u16 *SYX4[16], *SYT4[16], CL16[NP8], CL8[NP8]; static u8 SY16[NP8], SY8[NP8], SYB[NP8], MMV[16], SMUL[16][16], PLS[16][8]; static u16 RP16[4000], RP8[8000], ST16[4000], ST8[8000]; static int nC16, nC8; static u16 TPB[1];
static inline int get4(const u8 *D, u32 i) { return D[i >> 1] >> ((i & 1) * 4) & 15; }
static inline void set4(u8 *D, u32 i, int v) { D[i >> 1] = (D[i >> 1] & (i & 1 ? 15 : 240)) | v << ((i & 1) * 4); }
static int compose8(const u8 *f, int r) { u8 p[8], q[8]; unrank8(r, p); for (int i = 0; i < 8; i++) q[f[i]] = f[p[i]]; return rank8(q); }          // the order r seen after the places went to f
static int inverse8(int r) { u8 p[8], q[8]; unrank8(r, p); for (int i = 0; i < 8; i++) q[p[i]] = i; return rank8(q); }
static void sym4(void) {
  part(&PX, 0xFFFFFF, 0, 0, 2600, M4, N4, M4, 0); part(&PT, 0, 0xFFFFFF, 7, 10200, M4, N4, M4, 0);
  // 16 symmetries: rotations that keep the y axis, then their products with the mirror x -> -x
  u8 mi[4][24]; for (int o = 0; o < 4; o++) mirrorX(o, mi[o]); int n = 0; static u8 cell[16][4][24]; int rr[8];
  for (int r = 0; r < 24; r++) if (G.AXI[r][1] == 1) { rr[n] = r; for (int o = 0; o < 4; o++) for (int i = 0; i < 24; i++) { cell[n][o][i] = G.ROT[r][o * 24 + i] - o * 24; cell[n + 8][o][i] = mi[o][cell[n][o][i]]; } n++; }
  for (int s = 0; s < 16; s++) { for (int e = 0; e < 8; e++) PLS[s][e] = EI[cell[s][3][EA[e + 4]]] - 4;
    // marks: the colours of a pair may change their names
    u32 m = 0; for (int i = 0; i < 12; i++) m |= 1u << cell[s][0][i]; m ^= 0xFFF; int f = (m & UDM ? 1 : 0) | (m & LRM ? 2 : 0) | (m & FBM ? 4 : 0); u32 fm = flipMask(f); int sw = G.AXI[rr[s & 7]][0] != 0;
    SYX4[s] = alloc(PX.N * 2); SYT4[s] = alloc(PT.N * 2); for (int i = 0; i < PX.N; i++) { u32 x = 0; for (int k = 0; k < 24; k++) if (PX.kx[i] >> k & 1) x |= 1u << cell[s][0][k]; int j = findP(&PX, x ^ fm, 0, 0); SYX4[s][i] = j; if (j < 0) hpBad++; }
    for (int i = 0; i < PT.N; i++) { u32 x = 0; for (int k = 0; k < 24; k++) if (PT.kt[i] >> k & 1) x |= 1u << cell[s][1][k]; int g = PT.kt[i] >> 24; if (sw) g = (g & 1) | (g & 2) << 1 | (g & 4) >> 1; int j = findP(&PT, 0, x ^ fm, g); SYT4[s][i] = j; if (j < 0) hpBad++; } }
  for (int a = 0; a < 16; a++) for (int b = 0; b < 16; b++) for (int k = 0; k < 16; k++) { int ok = 1; for (int o = 0; o < 4 && ok; o++) for (int i = 0; i < 24; i++) if (cell[k][o][i] != cell[b][o][cell[a][o][i]]) { ok = 0; break; } if (ok) { SMUL[a][b] = k; break; } }          // first a, then b
  for (int j = 0; j < N4; j++) for (int i = 0; i < N4; i++) { int ok = 1; for (int o = 0; o < 4 && ok; o++) for (int k = 0; k < 24; k++) if (cell[8][o][G.SP[M4[j]][o * 24 + k] - o * 24] != G.SP[M4[i]][o * 24 + cell[8][o][k]] - o * 24) { ok = 0; break; } if (ok) { MMV[j] = i; break; } }          // the turn j seen in the mirror 8
  memset(CL16, 255, sizeof CL16); memset(CL8, 255, sizeof CL8);
  for (int i = 0; i < NP8; i++) { if (CL16[i] == 65535) { int iv = inverse8(i); RP16[nC16] = i; ST16[nC16] = 0; int im[16]; for (int s = 0; s < 16; s++) im[s] = compose8(PLS[s], s < 8 ? i : iv); for (int s = 0; s < 16; s++) { if (im[s] == i) ST16[nC16] |= 1 << s; if (CL16[im[s]] == 65535) { CL16[im[s]] = nC16; for (int z = 0; z < 16; z++) if (compose8(PLS[z], z < 8 ? im[s] : inverse8(im[s])) == i) { SY16[im[s]] = z; break; } } } nC16++; }
    if (CL8[i] == 65535) { RP8[nC8] = i; ST8[nC8] = 0; int im[8]; for (int s = 0; s < 8; s++) im[s] = compose8(PLS[s], i); for (int s = 0; s < 8; s++) { if (im[s] == i) ST8[nC8] |= 1 << s; if (CL8[im[s]] == 65535) { CL8[im[s]] = nC8; for (int z = 0; z < 8; z++) if (compose8(PLS[z], im[s]) == i) { SY8[im[s]] = z; break; } } } nC8++; } }
  for (int i = 0; i < NP8; i++) SYB[i] = SMUL[8][SY8[i]];
}
// kind 0: a, kind 1: c.  Everything within `cut` turns exactly, the rest gets cut + 1
static u8 *table4(int kind, const Part *P, u16 **SZ, int cut) {
  int nc = kind ? nC16 : nC8; const u16 *cl = kind ? CL16 : CL8, *rp = kind ? RP16 : RP8, *st = kind ? ST16 : ST8; const u8 *sy = kind ? SY16 : SY8; int ns = kind ? 16 : 8; u32 nz = P->N, N = nc * nz; u8 *D = alloc((N + 1) / 2 + 8); memset(D, 0xFF, (N + 1) / 2 + 8);
#define PUT4(k, z, d) { u32 i_ = (u32)(k) * nz + (z); if (get4(D, i_) == 15) { set4(D, i_, d); if (st[k] > 1) for (int s_ = 1; s_ < ns; s_++) if (st[k] >> s_ & 1) { u32 j_ = (u32)(k) * nz + SZ[s_][z]; if (get4(D, j_) == 15) set4(D, j_, d); } } }
  for (int g = 0; g < P->N; g++) if (P->D[g] == 0) { int k = cl[0]; PUT4(k, SZ[sy[0]][g], 0) }
  for (int d = 0; d < cut; d++) for (u32 w = 0; w < (N + 7) / 8; w++) { u32 x = ((u32 *)D)[w] ^ d * 0x11111111u, y = (x - 0x11111111u) & ~x & 0x88888888u; for (; y; y &= y - 1) { u32 i = w * 8 + (__builtin_ctz(y) >> 2); if (i >= N || get4(D, i) != d) continue; u32 k = i / nz, z = i % nz; const u16 *t = TP8[rp[k]][kind], *tz = P->T + z * N4; for (int j = 0; j < N4; j++) { int a = t[j], k2 = cl[a]; u32 z2 = SZ[sy[a]][tz[j]]; PUT4(k2, z2, d + 1) } } }
  for (u32 w = 0; w < (N + 7) / 8; w++) { u32 x = ((u32 *)D)[w]; x = x & x >> 1 & x >> 2 & x >> 3 & 0x11111111u; ((u32 *)D)[w] ^= x * (15 ^ (cut + 1)); }
  return D;
}
// tables with 2 bits an entry while they grow: 0 = older levels, 1 = the last level, 2 = the level that is being made, 3 = not reached yet
#define PUT2(k, z) { u32 i_ = (u32)(k) * nz + (z), v_ = 3u << (i_ & 15) * 2; if ((D[i_ >> 4] & v_) == v_) { D[i_ >> 4] ^= v_ & 0x55555555u; if (st[k] > 1) for (int s_ = 1; s_ < ns; s_++) if (st[k] >> s_ & 1) { u32 j_ = (u32)(k) * nz + SZ[s_][z], w_ = 3u << (j_ & 15) * 2; if ((D[j_ >> 4] & w_) == w_) D[j_ >> 4] ^= w_ & 0x55555555u; } } }
static void age2(u32 *D, u32 W) { for (u32 w = 0; w < W; w++) { u32 lo = D[w] & 0x55555555u, hi = D[w] >> 1 & 0x55555555u; D[w] = hi | (lo & hi) << 1; } }
static void level2(u32 *D, int kind, const Part *P, u16 **SZ, u32 w0, u32 w1) {
  const int ns = kind ? 16 : 8; const u16 *cl = kind ? CL16 : CL8, *rp = kind ? RP16 : RP8, *st = kind ? ST16 : ST8; const u8 *sy = kind ? SY16 : SY8; const u32 nz = P->N, N = (kind ? nC16 : nC8) * nz;
  for (u32 w = w0; w < w1; w++) { u32 f = D[w] & ~(D[w] >> 1) & 0x55555555u; for (; f; f &= f - 1) { u32 i = w * 16 + (__builtin_ctz(f) >> 1), k = i / nz, z = i % nz; if (i >= N) break; const u16 *t = TP8[rp[k]][kind], *tz = P->T + z * N4; for (int j = 0; j < N4; j++) { int a = t[j], k2 = cl[a]; u32 z2 = SZ[sy[a]][tz[j]]; PUT2(k2, z2) } } }
}
// the same in 2 bits: 0 = up to cut - 2 turns, 1 = cut - 1, 2 = cut, 3 = more;  bit = 1: only one bit is kept, 1 = more than cut
static u32 *table2(int kind, const Part *P, u16 **SZ, int cut, int bit) {
  int nc = kind ? nC16 : nC8, ns = kind ? 16 : 8; const u16 *cl = kind ? CL16 : CL8, *st = kind ? ST16 : ST8; const u8 *sy = kind ? SY16 : SY8; u32 nz = P->N, N = nc * nz, W = (N + 15) / 16; u32 *B = bit ? alloc((N + 31) / 32 * 4 + 4) : 0; __auto_type mk = mark(); u32 *D = alloc(W * 4 + 4); memset(D, 0xFF, W * 4 + 4);
  for (int g = 0; g < P->N; g++) if (P->D[g] == 0) { int k = cl[0]; PUT2(k, SZ[sy[0]][g]) }
  for (int d = 0; d < cut; d++) { age2(D, W); level2(D, kind, P, SZ, 0, W); }
  if (!bit) return D;
  memset(B, 0, (N + 31) / 32 * 4 + 4); for (u32 w = 0; w < W; w++) { u32 x = D[w] & D[w] >> 1 & 0x55555555u; x = (x | x >> 1) & 0x33333333u; x = (x | x >> 2) & 0x0F0F0F0Fu; x = (x | x >> 4) & 0x00FF00FFu; x = (x | x >> 8) & 0xFFFFu; B[w >> 1] |= x << (w & 1) * 16; } release(mk); return B;
}
// c x X exactly up to 9 turns and as bitmaps (more than 8, 9);  c x T, a x T in 2 bits: up to 7, 8, 9, more;  a x X in 1 bit: more than 8
static u8 *TCX; static u32 *TAX, *CX8, *CX9, *TCT, *TAT;
static u32 *bits4(const u8 *D, u32 N, int lim) { u32 *B = alloc((N + 31) / 32 * 4 + 4); memset(B, 0, (N + 31) / 32 * 4 + 4); for (u32 i = 0; i < N; i++) if (get4(D, i) > lim) B[i >> 5] |= 1u << (i & 31); return B; }
static inline u32 iCX(int c, int x) { return (u32)CL16[c] * PX.N + SYX4[SY16[c]][x]; }
static inline u32 iCT(int c, int t) { return (u32)CL16[c] * PT.N + SYT4[SY16[c]][t]; }
static inline u32 iAX(int a, int x) { return (u32)CL8[a] * PX.N + SYX4[SY8[a]][x]; }
static inline u32 iAT(int a, int t) { return (u32)CL8[a] * PT.N + SYT4[SY8[a]][t]; }
static inline u32 iBX(int b, int x) { return (u32)CL8[b] * PX.N + SYX4[SYB[b]][x]; }
static inline u32 iBT(int b, int t) { return (u32)CL8[b] * PT.N + SYT4[SYB[b]][t]; }
#define BIT(B, i) ((B)[(i) >> 5] >> ((i) & 31) & 1)
#define TWO(B, i) ((B)[(i) >> 4] >> ((i) & 15) * 2 & 3)
static int baseT[2], lastT[2];          // a x T [0] and c x T [1]: code 0 = up to baseT turns, 3 = more than lastT ([0]: 8 at the start, later 9: more())
static void tab4(void) { TAT = table2(0, &PT, SYT4, 8, 0); baseT[0] = 6; lastT[0] = 8; baseT[1] = 7; lastT[1] = 9; TAX = table2(0, &PX, SYX4, 8, 1); TCT = table2(1, &PT, SYT4, 9, 0); TCX = table4(1, &PX, SYX4, 9); CX8 = bits4(TCX, nC16 * PX.N, 8); CX9 = bits4(TCX, nC16 * PX.N, 9); }
// work for idle times (between the solves), in slices of some 10 ms: the last level of a x T (up to 9 turns), then the last level of the table of phase 2b.  0 = finished
static u32 idleW; static int idleS;
EX int more(void) {
  const int k = lastT[1] < 9; u32 *D = k ? TCT : TAT; const u32 W = ((k ? nC16 : nC8) * PT.N + 15) / 16;
  if (lastT[k] < 9) { if (!idleS) { age2(D, W); baseT[k]++; idleS = 1; idleW = 0; return 1; } u32 to = idleW + 52000; if (to > W) to = W; level2(D, k, &PT, SYT4, idleW, to); idleW = to; if (to == W) { lastT[k]++; idleS = 0; } return 1; }
  if (nearW > DWM) return 0; u32 to = wqH + 4000; levelW(DWM, to < wqLev ? to : wqLev); if (wqH >= wqLev) nearW = DWM + 1; return 1;
}
static inline int far2(const u32 *D, int k, u32 i) { int c = TWO(D, i); return !c ? 0 : c + baseT[k] > lastT[k] ? lastT[k] + 1 : c + baseT[k]; }
static int low8(int a, int b, int c, int x, int t, int lim) { int h = get4(TCX, iCX(c, x)), k; if (h > lim) return h; if ((k = far2(TCT, 1, iCT(c, t))) > h) h = k; if (h > lim) return h; if ((k = far2(TAT, 0, iAT(a, t))) > h) h = k; if (h > lim) return h; if ((k = far2(TAT, 0, iBT(b, t))) > h) h = k; if (h > 8 || h > lim) return h; return BIT(TAX, iAX(a, x)) || BIT(TAX, iBX(b, x)) ? 9 : h; }
// ================================================================ phase 3b: the four edges joined; the answers are short records, only the best by turns + bound of phase 4
typedef struct { u32 up; u16 a, b, c, x, t; u8 n, g, h, tot, mv[13], nam; } Rec8;
#define MR8 100000
static Rec8 *R8; static u32 n8, leaf8n; static int first5, best8, cut8, slack8; static struct { u32 up, x, t; u16 a, b, c; u8 g; } cur5; static u16 var5[16][3];
static u32 hash8(int a, int b, int x, int t) { u32 h = ((u32)a << 16 | b) * 0x9E3779B1u, k = ((u32)x << 16 | t) * 0x85EBCA6Bu; h ^= h >> 15; h = (h + k) * 0xC2B2AE35u; h ^= h >> 13; return h ? h : 1; }
static void leaf5(int n) {
  leaf8n++; int sg = 0, mj[13], nj = 0; u32 x = cur5.x, t = cur5.t; for (int i = 0; i < n; i++) { int m = path[i], j = IM4T[m]; if (j < 16) mj[nj++] = j; x = AP(BP[0][m], x); t = AP(BP[1][m], t); sg ^= SG[m]; }
  u32 fm = flipMask(sg); int xi = findP(&PX, x ^ fm, 0, 0), ti = findP(&PT, 0, t ^ fm, 0), g = cur5.g + n; if (xi < 0 || ti < 0) { hpBad++; return; }
  for (int v = 0; v < (TWIN ? V5 : 1); v++) { int lim = cut8 - g; if (lim < 0) return; int a = var5[v][0], b = var5[v][1], c = var5[v][2]; for (int i = 0; i < nj; i++) { int j = mj[i]; a = TP8[a][0][j]; b = TP8[b][0][MMV[j]]; c = TP8[c][1][j]; }
    int h = low8(a, b, c, xi, ti, lim), tot = g + h; if (tot > cut8 || !setPut(hash8(a, b, xi, ti))) continue; if (tot < best8) { best8 = tot; if (best8 + slack8 < cut8) cut8 = best8 + slack8; }
    if (n8 >= MR8) { for (;;) { u32 k = 0; for (u32 i = 0; i < n8; i++) k += R8[i].tot <= cut8; if (k < MR8 * 7 / 8 || cut8 <= best8) break; cut8--; } u32 k = 0; for (u32 i = 0; i < n8; i++) if (R8[i].tot <= cut8) R8[k++] = R8[i]; n8 = k; if (n8 >= MR8 * 7 / 8) { stop = 1; return; } if (tot > cut8) continue; }          // (still nearly full with the best ones alone: enough; thinning out again and again after every few records took 16 s once)
    Rec8 *r = &R8[n8++]; r->up = cur5.up; r->a = a; r->b = b; r->c = c; r->x = xi; r->t = ti; r->n = n; r->g = g; r->h = h; r->tot = tot; r->nam = v; memcpy(r->mv, path, n); }
}
static void start5(u32 i) {
  for (int v = (TWIN ? V5 : 1) - 1; v >= 0; v--) { Cand cc = C4[i]; const Cand *c = &cc; renam(&cc, v, i, 3); u8 pA[12], pB[12], pM[12], at[12], ra[8], rb[8], rc[8]; places(c->s, pA, pB, pM); for (int k = 0; k < 12; k++) at[pM[k]] = k; for (int e = 0; e < 8; e++) ra[e] = pA[at[e + 4]] - 4, rb[e] = pB[at[e + 4]] - 4; for (int k = 0; k < 12; k++) if (pA[k] > 3) rc[pA[k] - 4] = pB[k] - 4;
    marks(c->s, &cur5.x, &cur5.t); var5[v][0] = cur5.a = rank8(ra); var5[v][1] = cur5.b = compose8(PLS[8], rank8(rb)); var5[v][2] = cur5.c = rank8(rc); cur5.g = c->g; cur5.up = i; }
}
static void dfs5(int e, int l, int f, int left, int la, int lk, int dep) {
  TICK() const int l1 = left - 1; const u16 *te = T576[e], *tl = PLR.T + l * Nh, *tf = PFB.T + f * Nh;
  for (int q = 0; q < Nh; q++) { if (Ahm[q] == la && Khm[q] <= lk) continue; if (l1 == 0 && INL[4][Mh[q]]) continue; int e2 = te[q], l2 = tl[q]; if (DLR[e2 * PLR.N + l2] > l1) continue; int f2 = tf[q]; if (DFB[e2 * PFB.N + f2] > l1) continue;
    path[dep] = Mh[q]; if (l1 == 0) { if (fresh(4, path, dep + 1)) leaf5(dep + 1); if (stop) return; continue; } dfs5(e2, l2, f2, l1, Ahm[q], Khm[q], dep + 1); if (stop) return; }
}
static int phase5(u32 leaves, int slack, int more, double ms) {
  if (!R8) { R8 = (Rec8 *)(R5 + CAP4); for (int q = 0; q < Nh; q++) Ahm[q] = AX[Mh[q]], Khm[q] = KL[Mh[q]]; } n8 = leaf8n = 0; have = &n8; nodes = 0; least = atLeast(600000); stop = 0; tEnd = clock_ms() + ms; first5 = 0; best8 = 99; cut8 = 99; slack8 = slack; setClear(18);
  for (int L = best5; !stop && !(first5 && L > first5 + more) && L < 80 && leaf8n < leaves; L++) { for (u32 i = 0; i < n4 && !stop; i++) { const Root5 *r = &R5[i]; if (r->tot > L) continue; const Cand *c = &C4[i]; if (cur5.up != i || !leaf8n) start5(i); int left = L - c->g; if (left > 12) continue; if (left == 0) { leaf5(0); continue; } dfs5(r->e, r->l, r->f, left, -1, -1, 0); } if (n8 && !first5) first5 = L; }
  return n8;
}
// ================================================================ phase 4, the search
#define CAP6 1500
static Cand *C6; static u32 n6, cap6; static const Rec8 *cur8; static int first8; static u8 path8[40];
#ifdef COUNT
static u32 cN[24][9];
#define CNT8(i) cN[left][i]++;
#else
#define CNT8(i)
#endif
static void keep6(int n) {
  Cand *d = &C6[n6]; *d = C4[cur8->up]; renam(d, cur8->nam, cur8->up, 3); d->n = 0; d->up = cur8->up; addTurns(d, cur8->mv, cur8->n); addTurns(d, path, n); for (int i = 0; i < 48; i++) if (d->s[i] != d->s[120 + (i % 24 >> 2)]) return; if (!setPut(hashOf(d))) return; if (++n6 >= cap6) stop = 1;
}
static u16 AL8[17], NI8;          // turns that may follow, by the last one (16: any); turns that are none of the 3x3x3
static void init8(void) { NI8 = 0; for (int q = 0; q < N4; q++) if (!INL[5][M4[q]]) NI8 |= 1 << q; for (int p = 0; p <= 16; p++) { AL8[p] = 0; for (int q = 0; q < N4; q++) if (p == 16 || A4m[q] != A4m[p] || K4m[q] > K4m[p]) AL8[p] |= 1 << q; } }
static void dfs8(int a, int b, int c, int x, int t, int left, int last, int dep) {
  TICK() const int l1 = left - 1; const u16 *ta = TP8[a][0], *tb = TP8[b][0], *tc = TP8[c][1], *tx = PX.T + x * N4, *tt = PT.T + t * N4; u32 m = AL8[last], k, o;
#define KEEP(B, i) { o = 0; for (k = m; k; k &= k - 1) { int q = __builtin_ctz(k); u32 i_ = i; o |= (B[i_ >> 5] >> (i_ & 31) & 1) << q; } m &= ~o; }
#ifdef COUNT
#define CN(i) cN[left][i] += __builtin_popcount(m);
#else
#define CN(i)
#endif
  CN(0)
#define KEEP2(B, i, th) { o = 0; for (k = m; k; k &= k - 1) { int q = __builtin_ctz(k); u32 i_ = i; o |= (u32)((int)(B[i_ >> 4] >> (i_ & 15) * 2 & 3) > (th)) << q; } m &= ~o; }
  if (l1 <= 9) {
    const int tc2 = l1 < baseT[1] ? 0 : l1 - baseT[1], ta2 = l1 < baseT[0] ? 0 : l1 - baseT[0];
    if (l1 == 9) KEEP(CX9, iCX(tc[q], tx[q])) else if (l1 == 8) KEEP(CX8, iCX(tc[q], tx[q])) else { if (l1 == 0) m &= NI8; o = 0; for (k = m; k; k &= k - 1) { int q = __builtin_ctz(k); o |= (u32)(get4(TCX, iCX(tc[q], tx[q])) > l1) << q; } m &= ~o; }
    CN(1) if (l1 <= lastT[0]) { o = 0; for (k = m; k; k &= k - 1) { int q = __builtin_ctz(k); u32 i = iAT(ta[q], tt[q]), j = iBT(tb[MMV[q]], tt[q]); o |= (u32)(((int)TWO(TAT, i) > ta2) | ((int)TWO(TAT, j) > ta2)) << q; } m &= ~o; CN(2) CN(3) } if (l1 <= lastT[1]) KEEP2(TCT, iCT(tc[q], tt[q]), tc2) CN(4)
    if (l1 <= 8) { KEEP(TAX, iAX(ta[q], tx[q])) CN(5) KEEP(TAX, iBX(tb[MMV[q]], tx[q])) CN(6) }
  }
  for (; m; m &= m - 1) { int q = __builtin_ctz(m), a2 = ta[q], b2 = tb[MMV[q]]; path[dep] = M4[q]; if (l1 == 0) { if (!a2 && !b2 && fresh(5, path, dep + 1)) keep6(dep + 1); if (stop) return; continue; } dfs8(a2, b2, tc[q], tx[q], tt[q], l1, q, dep + 1); if (stop) return; }
}
// a state that needs a long search right after the start: now the next table levels pay, without waiting for idle time and without losing the lists
static void deeper(void) { const int to = nodes > 2000000 ? 9 : 8; while (lastT[0] < to) more(); }
static int phase8(u32 cap, int slk, double ms) {
  if (!C6) { C6 = alloc(CAP6 * sizeof(Cand)); } cap6 = cap < CAP6 ? cap : CAP6; n6 = 0; have = &n6; nodes = 0; least = 0; tooMany = 4500000u << TRY; stop = 0; tEnd = clock_ms() + ms; first8 = 0; setClear(14);
  for (int L = best8; !stop && !(first8 && L > first8 + slk) && L < 90; L++) { for (int l = 0; l < 24 && !stop; l++) for (u32 i = 0; i < n8 && !stop; i++) { const Rec8 *r = &R8[i]; if (r->tot > L || L - r->g != l) continue; if (!n6 && nodes > 800000 && lastT[0] < 9) deeper(); cur8 = r; if (l == 0) { if (!r->a && !r->b) keep6(0); } else dfs8(r->a, r->b, r->c, r->x, r->t, l, 16, 0); } if (n6 && !first8) first8 = L; }
  tooMany = 8000000; return n6;
}

// ================================================================ the whole reduction
static u8 IN[NS]; static int built;
EX u8 *input(void) { return IN; }          // the state: contents of the 126 places
static void tables(void) { base(); tab2b(); tab3(); tabP8(); sym4(); tab4(); init8(); tabX1(); tabT1(6); tabH1(); tabJ(); }
EX void start(void) { if (built) return; built = 1; tables(); }
static int PR[20] = { 3000, 0,  3000, 1, 60,  6000, 2, 2, 100,  6000, 2, 4, 300,  1000000, 4, 5, 300,  1500, 2, 0 };          // P1: width, extra turns | 2a: number, slack, wanted number (else more slack) | 2b: number, slack, levels, share of the time (1/1000) | 3a: the same | 3b: ends, slack, levels, share | 4: number, levels, -
static int INF[12]; EX int *info(void) { return INF; }          // for tests: tries, first length and number of answers of every phase
// phases 1 and 2a: a state whose shortest ways to the first pair of colours are very few gets longer ones as well, otherwise all later phases have hardly anything to choose from (whichever side the cube is seen from)
static int phase12(int ex, double ms) { for (;; ex++) { phase1(IN, PR[0], MREC, ex); n2 = 0; if (nRec) { int sl = PR[3]; while (phase2(PR[2], sl, ms) < PR[4] && sl < 3) sl++; if (n2 >= PR[4] || (n2 && ex >= PR[1] + 3)) return ex; } if (ex > 12) return ex; } }
static int once(double ms) {
  ASK = ms; tooMany = 8000000;
  double t0 = clock_ms(); int ex = phase12(PR[1], ms); if (!nRec) return -1; if (!n2) return -2;
  while (!phase3(PR[5], PR[6], PR[7], ms * PR[8] / 1000)) { if (ex > 6) return -3; ex = phase12(ex + 1, ms); }          // (few answers of 2a: it can happen that none of them is near enough to the goal of 2b)
  if (!phase4(PR[9], PR[10], PR[11], ms * PR[12] / 1000)) return -4; if (!phase5(PR[13], PR[14], PR[15], ms * PR[16] / 1000)) return -5; double rest = ms - (clock_ms() - t0); if (rest < ms * 0.3) rest = ms * 0.3; INF[1] = n2; INF[2] = first3; INF[3] = n3; INF[4] = first4; INF[5] = n4; INF[6] = first5; INF[7] = n8; INF[8] = best8; int ok = phase8(PR[17], PR[18], rest); INF[9] = first8; INF[10] = n6; INF[11] = nodes / 1000; if (!ok) return -6;
  return n6;
}
EX int run(double ms, int k) { TRY = k > 4 ? 4 : k; return once(ms); }          // number of answers; <= 0: none found (the caller tries again, k = 1, 2 ..., with the cube seen from another side)
// reduced state i: [turns so far, rotation it is seen in, number of turns, 126 contents, turns (seen in the first position)...]
static int trace(int lev, u32 i, u8 *o) { const Cand *c = lev == 2 ? &C2[i] : lev == 3 ? &C3[i] : lev == 4 ? &C4[i] : &C6[i]; int n = lev > 2 ? trace(lev == 6 ? 4 : lev - 1, c->up, o) : 0; for (int j = 0; j < c->n; j++) o[n++] = c->mv[j]; return n; }
EX u8 *result(int i) { static u8 o[400]; const Cand *c = &C6[i]; o[0] = c->g; o[1] = c->R; memcpy(o + 3, c->s, NS); o[2] = trace(6, i, o + 3 + NS); return o; }
EX u32 bytes(void) { return (u32)hp; }
