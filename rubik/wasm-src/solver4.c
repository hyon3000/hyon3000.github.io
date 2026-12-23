// Kernel of the 4x4x4 solver (solver4-core.js): five phases with pruning tables, many answers handed from phase to phase, the best total wins.  Built by kern.py into ../solver4-kern.js as WebAssembly and as plain
// JavaScript, so both ways run the same code.  No libc.
//
// Cost = turns of single layers: 12 layers, 36 moves.  layer = axis * 4 + k (axis 0 x, 1 y, 2 z; k 0 = +outer, 1 = +inner, 2 = -inner, 3 = -outer), move = layer * 3 + t - 1, t = 1..3 quarter turns (+90 degrees
// about the + axis).  The phases go down a chain of groups that differ only in the layers with quarter turns ("outer inner / outer inner / outer inner" for x / y / z; 2 = quarter, 1 = half turns, 0 = not turned):
//   1  22/22/22 -> 21/21/21   the centres of every colour pair on their axis (24!/(8!)^3 / 6 ways to choose the axes), the wing permutation even
//   2  21/21/21 -> 11/21/21   the two wings of every edge in their own half of the wings (C(24,12)), the x centres half turns away from solved (3 ways to choose x)
//   3  11/21/21 -> 11/11/21   corners twisted right about z (3^7), the z wings between the x and y faces (C(12,4)^2 * 6), the y centres half turns away (2 ways to choose z)
//   4  11/11/21 -> 10/10/20   all edges paired, all centres solved (4 orientations), parity right
//   5  10/10/20 -> 1          the rest is a 3x3x3 in its half-turn group
typedef unsigned char u8; typedef signed char i8; typedef unsigned short u16; typedef unsigned int u32; typedef unsigned long long u64;
#ifdef NATIVE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#define EX
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec * 1e-6; }
static u8 HEAP[256 << 20] __attribute__((aligned(64))); static u32 hp;
#define HEAP0 HEAP
static void *alloc(u32 n) { u32 p = (hp + 63) & ~63u; if (p + n > sizeof HEAP) { printf("out of memory\n"); exit(1); } hp = p + n; return HEAP + p; }
#else
#define EX __attribute__((visibility("default")))
__attribute__((import_module("env"), import_name("now"))) double now(void);
extern u8 __heap_base; static u32 hp;
#define HEAP0 ((u8 *)0)
void *memset(void *d, int v, unsigned long n) { u8 *p = d; u32 w = (v & 255) * 0x01010101u; while (n && ((u32)p & 3)) { *p++ = v; n--; } while (n >= 16) { ((u32 *)p)[0] = w; ((u32 *)p)[1] = w; ((u32 *)p)[2] = w; ((u32 *)p)[3] = w; p += 16; n -= 16; } while (n) { *p++ = v; n--; } return d; }
void *memcpy(void *d, const void *s, unsigned long n) { u8 *a = d; const u8 *b = s; if (!(((u32)a | (u32)b) & 3)) { while (n >= 4) { *(u32 *)a = *(const u32 *)b; a += 4; b += 4; n -= 4; } } while (n) { *a++ = *b++; n--; } return d; }
static void *alloc(u32 n) { if (!hp) hp = (u32)&__heap_base; u32 p = (hp + 63) & ~63u, end = p + n, have = (u32)__builtin_wasm_memory_size(0) << 16; if (end > have && __builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (unsigned long)-1) return 0; hp = end; return (void *)p; }
#endif
#define FOR(i, n) for (int i = 0; i < (int)(n); i++)

// ---------------------------------------------------------------- geometry: 72 places = 24 corner stickers (corner * 3 + axis), 24 wings, 24 centres; a state = content of every place (corner sticker / wing by
// its home place, centre by its colour axis * 2 + (negative side ? 1 : 0))
static i8 XP[72][3]; static u8 PM[36][72], HOME[72];
static u8 RP[48][72], RC[48][6], RM[48][36], RINV[48], RMUL[48][48];          // the 48 symmetries (0-23 rotations, the rest mirrored): place -> place, colour -> colour, move -> move, inverse, product (first a, then b)
static const i8 VAL[4] = { 3, 1, -1, -3 };
static int ab(int x) { return x < 0 ? -x : x; }
static int place(const int *p, int nax) {          // nax: axis of a corner sticker
  int n3 = (ab(p[0]) == 3) + (ab(p[1]) == 3) + (ab(p[2]) == 3);
  if (n3 == 3) return ((p[0] < 0) * 4 + (p[1] < 0) * 2 + (p[2] < 0)) * 3 + nax;
  for (int i = 24; i < 72; i++) if (XP[i][0] == p[0] && XP[i][1] == p[1] && XP[i][2] == p[2]) return i; return -1;
}
static int typ(int i) { FOR(a, 3) if (ab(XP[i][a]) == 1) return a; return -1; }          // the axis along which a wing sits off the middle
static int faceOf(int i) { FOR(a, 3) if (ab(XP[i][a]) == 3) return a * 2 + (XP[i][a] < 0); return -1; }          // face of a centre
static void quarter(int a, int *p) { int b = (a + 1) % 3, c = (a + 2) % 3, t = p[b]; p[b] = -p[c]; p[c] = t; }          // +90 degrees about the axis a
static void geometry(void) {
  FOR(c, 8) FOR(a, 3) { XP[c * 3 + a][0] = c & 4 ? -3 : 3; XP[c * 3 + a][1] = c & 2 ? -3 : 3; XP[c * 3 + a][2] = c & 1 ? -3 : 3; }
  int n = 24; for (int k = 2; k >= 1; k--) FOR(x, 4) FOR(y, 4) FOR(z, 4) if ((x == 0 || x == 3) + (y == 0 || y == 3) + (z == 0 || z == 3) == k) { XP[n][0] = VAL[x]; XP[n][1] = VAL[y]; XP[n][2] = VAL[z]; n++; }
  FOR(i, 72) HOME[i] = i < 48 ? i : faceOf(i);
  FOR(l, 12) FOR(i, 72) { int a = l >> 2, p[3] = { XP[i][0], XP[i][1], XP[i][2] }, s = i < 24 ? i % 3 : 0, on = p[a] == VAL[l & 3]; FOR(t, 3) { if (on) { quarter(a, p); if (s != a) s = 3 - a - s; } PM[l * 3 + t][i] = place(p, s); } }
  int r = 0; FOR(mir, 2) FOR(e, 6) FOR(sg, 8) {          // signed permutations of the axes: q[pa[a]] = sign a * p[a]
    static const u8 E[6][3] = { { 0, 1, 2 }, { 1, 2, 0 }, { 2, 0, 1 }, { 0, 2, 1 }, { 2, 1, 0 }, { 1, 0, 2 } }; const u8 *pa = E[e]; int odd = (e >= 3) ^ (((sg & 1) + (sg >> 1 & 1) + (sg >> 2)) & 1); if (odd != mir) continue;
    FOR(i, 72) { int p[3]; FOR(a, 3) p[pa[a]] = sg >> a & 1 ? -XP[i][a] : XP[i][a]; RP[r][i] = place(p, i < 24 ? pa[i % 3] : 0); }
    FOR(i, 24) RC[r][HOME[48 + i]] = HOME[RP[r][48 + i]];
    FOR(m, 36) FOR(q, 36) { int ok = 1; for (int i = 0; i < 72 && ok; i++) ok = RP[r][PM[m][i]] == PM[q][RP[r][i]]; if (ok) RM[r][m] = q; } r++;
  }
  FOR(a, 48) FOR(b, 48) { FOR(c, 48) { int ok = 1; for (int i = 0; i < 72 && ok; i++) ok = RP[c][i] == RP[b][RP[a][i]]; if (ok) { RMUL[a][b] = c; break; } } if (!RMUL[a][b]) RINV[a] = b; }
}
static int rotOf(const u8 *w0, int w1) { FOR(r, 24) { int ok = 1; FOR(a, 3) if (RC[r][a * 2] != w0[a]) ok = 0; if (ok) return r; } (void)w1; return 0; }          // the rotation that brings the colours of the faces +x, +y, +z to the faces w0[]

// ---------------------------------------------------------------- phases: moves and the order in which moves of one axis may follow each other
#define NPH 5
static const u8 MOB[NPH + 1][6] = { { 2, 2, 2, 2, 2, 2 }, { 2, 1, 2, 1, 2, 1 }, { 1, 1, 2, 1, 2, 1 }, { 1, 1, 1, 1, 2, 1 }, { 1, 0, 1, 0, 2, 0 }, { 0, 0, 0, 0, 0, 0 } };          // outer, inner of x, y, z
typedef struct { u8 n, mv[36], end[36], node; struct { u8 m, to; } nx[190][36]; u8 cn[190], ax[190]; } Ph;          // mv: moves of the phase, end[i]: the move belongs to the next group; nodes = turns made so far of one axis
static Ph PH[NPH];
static int may(int ph, int l, int t) { int q = MOB[ph][(l >> 2) * 2 + ((l & 3) == 1 || (l & 3) == 2)]; return q == 2 || (q == 1 && t == 2); }
// one axis: turns (t0, t1, t2, t3) of its four layers; tuples that differ by a turn of the whole cube about the axis are the same, the one with the fewest turns stands for them
static u32 tupKey(int t) { u32 k = 0; FOR(i, 4) k += (t >> (2 * i) & 3) != 0; FOR(i, 4) k = k * 2 + !(t >> (2 * i) & 3); return k << 8 | t; }
static void phases(void) {
  FOR(p, NPH) { Ph *P = &PH[p]; P->n = 0;
    FOR(e, 2) FOR(l, 12) for (int t = 1; t < 4; t++) if (may(p, l, t) && may(p + 1, l, t) == !e) { P->end[P->n] = !e; P->mv[P->n++] = l * 3 + t - 1; }          // (the moves of the next group first: phase 5 then uses the rows of phase 4)
    static i8 id[3][256]; memset(id, -1, sizeof id); static u8 tp[190]; int nn = 1; P->ax[0] = 3; tp[0] = 0; static short nd[3][256];
    FOR(a, 3) { int whole = 2; FOR(i, 2) if (MOB[p][a * 2 + i] < whole) whole = MOB[p][a * 2 + i];
      FOR(t, 256) { nd[a][t] = -1; if (!t) continue; int ok = 1; FOR(i, 4) { int x = t >> (2 * i) & 3; if (x && !may(p, a * 4 + i, x)) ok = 0; } if (!ok) continue; for (int r = 1; r < 4 && ok; r++) { if (whole == 0 || (whole == 1 && r != 2)) continue; int u = 0; FOR(i, 4) u |= (((t >> (2 * i)) + r) & 3) << (2 * i); if (tupKey(u) < tupKey(t)) ok = 0; } if (ok) { nd[a][t] = nn; P->ax[nn] = a; tp[nn++] = t; } } }
    P->node = nn; FOR(q, nn) { P->cn[q] = 0; FOR(i, P->n) { int l = P->mv[i] / 3, t = P->mv[i] % 3 + 1, a = l >> 2, u = P->ax[q] == a ? tp[q] : 0; if (u >> (2 * (l & 3))) continue; int to = nd[a][u | t << (2 * (l & 3))]; if (to < 0) continue; P->nx[q][P->cn[q]].m = i; P->nx[q][P->cn[q]++].to = to; } } }
}

// ---------------------------------------------------------------- pruning tables: four bits an entry, 15 = not reached yet
static inline int get(const u8 *D, u32 i) { return D[i >> 1] >> ((i & 1) * 4) & 15; }
static inline void put(u8 *D, u32 i, int v) { u8 *q = D + (i >> 1); int s = (i & 1) * 4; *q = (*q & ~(15 << s)) | v << s; }
static u8 *ntab(u32 n) { u32 b = ((n + 1) / 2 + 3) & ~3u; u8 *D = alloc(b); memset(D, 255, b); return D; }
// every entry i with the value v, eight at a time (the value may change while the word is worked on: it is read again)
#define SCAN(D, N, v, ...) { const u32 *W_ = (const u32 *)(D), n_ = (N), nw_ = (n_ + 7) / 8, pat_ = (u32)(v) * 0x11111111u; for (u32 q_ = 0; q_ < nw_; q_++) { u32 x_ = W_[q_] ^ pat_, z_ = (x_ - 0x11111111u) & ~x_ & 0x88888888u; while (z_) { const u32 i = q_ * 8 + (__builtin_ctz(z_) >> 2); z_ &= z_ - 1; if (i < n_ && get(D, i) == (int)(v)) { __VA_ARGS__ } } } }
// next level from the cnt entries of the last one, or from the `left` entries that are still open (they stop at the first hit): what is cheaper
static int forward(u32 cnt, u32 left, u32 N, int nm) { double t = 1.5 * N / cnt; return (double)cnt * nm < left * (t < nm ? t : nm); }

// ---------------------------------------------------------------- 24-bit sets as numbers: two halves of 12 bits
static u32 RH8[4096], RH12[4096]; static u16 RL[4096], WL[13][924], WN[13]; static u8 PC[4096];
static void sets(void) {
  FOR(w, 4096) { int c = 0; FOR(i, 12) c += w >> i & 1; PC[w] = c; RL[w] = WN[c]; WL[c][WN[c]++] = w; }
  u32 a = 0, b = 0; FOR(w, 4096) { RH12[w] = b; b += WN[12 - PC[w]]; RH8[w] = 0; if (PC[w] <= 8) { RH8[w] = a; a += WN[8 - PC[w]]; } }
}
#define R8(m) (RH8[(m) >> 12] + RL[(m) & 4095])
#define R12(m) (RH12[(m) >> 12] + RL[(m) & 4095])
typedef u32 Act[3][256];          // a move on 24-bit sets, eight bits at a time
static inline u32 act(Act a, u32 m) { return a[0][m & 255] | a[1][m >> 8 & 255] | a[2][m >> 16]; }
static void mkact(Act a, const u8 *perm, int base) { FOR(k, 3) FOR(w, 256) { u32 r = 0; FOR(i, 8) if (w >> i & 1) r |= 1u << (perm[base + k * 8 + i] - base); a[k][w] = r; } }

// table over the sets with `pop` members (times a parity bit when odd != 0: odd[m] = move m flips it): turns to the set `goal`, up to turns with zero[m] = 1
static u8 *setTable(int pop, Act *A, int nm, const u8 *zero, const u8 *odd, u32 goal, int *mx) {
  const int two = odd ? 2 : 1; const u32 *H = pop == 8 ? RH8 : RH12, N = (pop == 8 ? 735471 : 2704156) * two; u8 *D = ntab(N); u32 cnt = 0, left = N;
#define SIDX(m) ((H[(m) >> 12] + RL[(m) & 4095]) * two)
#define SETS(v, ...) { int h = -1; u32 b0 = 0, b1 = 0; const u16 *W = 0; SCAN(D, N, v, while (i >= b1) { h++; const int k = pop - PC[h]; if (k < 0 || k > 12) continue; W = WL[k]; b0 = H[h] * two; b1 = b0 + WN[k] * two; } const u32 x = (u32)h << 12 | W[(i - b0) / two], q = (i - b0) % two; __VA_ARGS__) }
  { static u32 st[4096]; int n = 1; st[0] = goal * 2u; put(D, SIDX(goal), 0); for (int i = 0; i < n; i++) FOR(m, nm) if (zero[m]) { u32 y = act(A[m], st[i] >> 1), o = (st[i] & 1) ^ (odd ? odd[m] : 0), e = SIDX(y) + o; if (get(D, e)) { put(D, e, 0); st[n++] = y * 2 + o; } } cnt = n; left -= n; }
  int l = 0; for (; cnt && left; l++) { const int f = forward(cnt, left, N, nm); cnt = 0;
    if (f) SETS(l, FOR(m, nm) { u32 e = SIDX(act(A[m], x)) + (odd ? q ^ odd[m] : 0); if (get(D, e) == 15) { put(D, e, l + 1); cnt++; } })
    else SETS(15, FOR(m, nm) if (get(D, SIDX(act(A[m], x)) + (odd ? q ^ odd[m] : 0)) == l) { put(D, i, l + 1); cnt++; break; })
    left -= cnt; }
  *mx = l; return D;
}
// table over the product of two numbers a (na) and b (nb) with their transitions (rows of st0, the first nm are used); index a * nb + b
static u8 *prodTable(int na, const u16 *TA, int nb, const u16 *TB, int st0, int nm, const u8 *zero, u32 goal, int *mx) {
  const u32 N = (u32)na * nb; u8 *D = ntab(N); u32 cnt, left = N;
  { static u32 st[4096]; int n = 1; st[0] = goal; put(D, goal, 0); for (int i = 0; i < n; i++) FOR(m, nm) if (zero[m]) { u32 y = TA[st[i] / nb * st0 + m] * nb + TB[st[i] % nb * st0 + m]; if (get(D, y)) { put(D, y, 0); st[n++] = y; } } cnt = n; left -= n; }
  int l = 0; for (; cnt && left; l++) { const int f = forward(cnt, left, N, nm); cnt = 0; u32 b0 = 0, b1 = nb; const u16 *ta = TA;
#define ROW while (i >= b1) { b0 = b1; b1 += nb; ta += st0; } const u16 *tb = TB + (i - b0) * st0;
    if (f) SCAN(D, N, l, ROW FOR(m, nm) { u32 e = ta[m] * nb + tb[m]; if (get(D, e) == 15) { put(D, e, l + 1); cnt++; } })
    else SCAN(D, N, 15, ROW FOR(m, nm) if (get(D, ta[m] * nb + tb[m]) == l) { put(D, i, l + 1); cnt++; break; })
    left -= cnt; }
  *mx = l; return D;
}

// ---------------------------------------------------------------- numbers of the phases
static u8 CLS[72];                       // wings: 0 / 1 = which half (orbits of 11/21/21)
static u8 SA[12], SB[12];                // the wing places of the two halves; SB[i] is the mirror image (x -> -x) of SA[i]
static u8 EA[12], EB[12], EN[72];        // the twelve edges: place of the wing of half A / B; edge number of a wing.  0-7 the x and y edges, 8-11 the z edges
static int MIR;                          // the mirror x -> -x
static u16 RL4[4096];                    // 12-bit words with four bits -> 0..494
static u8 P4R[256], P4Q[24], Q6M[6][6], Q6I[6];   // permutations of 4: rank from the packed form (2 bits each), class modulo the double swaps (S3), its product and inverse
static u8 R70[256], B70[70];             // 8-bit words with four bits
static u32 FACT[9] = { 1, 1, 2, 6, 24, 120, 720, 5040, 40320 };
static int rankP(const u8 *p, int n) { int r = 0; u32 used = 0; FOR(i, n) { int c = p[i]; r += (c - __builtin_popcount(used & ((1u << c) - 1))) * FACT[n - 1 - i]; used |= 1u << c; } return r; }
static void unrankP(int r, u8 *p, int n) { u32 free = (1u << n) - 1; FOR(i, n) { int k = r / FACT[n - 1 - i]; r %= FACT[n - 1 - i]; u32 f = free; while (k--) f &= f - 1; p[i] = __builtin_ctz(f); free &= ~(1u << p[i]); } }
static int oddP(const u8 *p, int n) { int s = 0; FOR(i, n) for (int j = i + 1; j < n; j++) s ^= p[i] > p[j]; return s; }
static u8 CPL[3][8];                     // the eight centre places on the faces of an axis

static void numbers(void) {
  FOR(i, 72) CLS[i] = 1; CLS[24] = 0; for (int ch = 1; ch;) { ch = 0; for (int i = 24; i < 48; i++) if (!CLS[i]) FOR(m, PH[2].n) { int j = PM[PH[2].mv[m]][i]; if (CLS[j]) { CLS[j] = 0; ch = 1; } } }
  FOR(r, 48) { int ok = 1; FOR(i, 72) if (XP[RP[r][i]][0] != -XP[i][0] || XP[RP[r][i]][1] != XP[i][1] || XP[RP[r][i]][2] != XP[i][2]) ok = 0; if (ok) MIR = r; }
  int n = 0; for (int i = 24; i < 48; i++) if (!CLS[i]) { SA[n] = i; SB[n++] = RP[MIR][i]; }
  n = 0; FOR(z, 2) for (int i = 24; i < 48; i++) if (!CLS[i] && (typ(i) == 2) == z) { int j = 24; for (; j < 48; j++) { int same = j != i && typ(j) == typ(i); FOR(a, 3) if (a != typ(i) && XP[i][a] != XP[j][a]) same = 0; if (same) break; } EA[n] = i; EB[n] = j; EN[i] = EN[j] = n++; }
  n = 0; FOR(w, 4096) if (PC[w] == 4) RL4[w] = n++; n = 0; FOR(w, 256) if (PC[w] == 4) { R70[w] = n; B70[n++] = w; }
  FOR(r, 24) { u8 p[4]; unrankP(r, p, 4); P4R[p[0] | p[1] << 2 | p[2] << 4 | p[3] << 6] = r; }
  // class of a permutation of 4: what it does to the three ways of making two pairs, {0 k} | rest -> k - 1
  static u8 cl[27]; int nc = 0; static u8 rep[6][3]; memset(cl, 255, 27); FOR(r, 24) { u8 p[4], q[3]; unrankP(r, p, 4); FOR(k, 3) { int a = p[0], b = p[k + 1]; if (a == 0) q[k] = b - 1; else if (b == 0) q[k] = a - 1; else q[k] = 6 - a - b - 1; } int k = q[0] * 9 + q[1] * 3 + q[2]; if (cl[k] == 255) { FOR(j, 3) rep[nc][j] = q[j]; cl[k] = nc++; } P4Q[r] = cl[k]; }
  FOR(a, 6) FOR(b, 6) { int k = rep[a][rep[b][0]] * 9 + rep[a][rep[b][1]] * 3 + rep[a][rep[b][2]]; Q6M[a][b] = cl[k]; if (cl[k] == cl[0 * 9 + 1 * 3 + 2]) Q6I[a] = b; }
  FOR(a, 3) { n = 0; for (int i = 48; i < 72; i++) if (faceOf(i) >> 1 == a) CPL[a][n++] = i; }
}

// ---- transitions and tables
static Act *A1, *A2, *SC, *SW; static u8 CAN[3], ODD[36];                // A1: sets of centres (36 moves), A2: sets of wings (moves of phase 2); SC, SW: the same under the symmetries
static u8 *D2, DEX[70], *D2S; static u16 TE[3][70 * 36];                 // TE[a]: colours of the centres on the axis a, 70 states, rows of 36 moves
static u16 *TCO, *TA6, *TB6, *CO8, *AR, COM[2187], C5[2970]; static u32 *PK; static u8 *DWZ, *D3, *DEY, EYM[70], E8S[70 * 8], Q6[2970], *ST3; static int NPC, CO0;
static u16 *TW, *TB1, *TB2, *TCP, *TE8, *TE4, *WK, *VC, *SY; static u8 *D4, *D5a, *D5b, IX[3][70], back[2][12]; static int NC4;
static double tms[16]; static int tmx[16]; static u32 lev[4][10]; static int top3 = 9;
static u8 num8[72], numB8[72], num4[72], numB4[72];

static int coNum(const u8 *ax) { int r = 0; for (int c = 6; c >= 0; c--) r = r * 3 + ax[c]; return r; }          // ax[c] = the axis on which the corner place c shows a z colour
static void coAxes(int r, u8 *ax) { int s = 0; FOR(c, 7) { ax[c] = r % 3; r /= 3; } static const i8 CH[8] = { 1, -1, -1, 1, -1, 1, 1, -1 }; FOR(c, 7) s += (ax[c] == 2 ? 0 : (ax[c] == 0) == (CH[c] > 0) ? 1 : 2); s = (3 - s % 3) % 3; ax[7] = s == 0 ? 2 : (s == 1) == (CH[7] > 0) ? 0 : 1; }
static void coMap(const u8 *ax, const u8 *perm, u8 *out) { FOR(c, 8) { int q = perm[c * 3 + ax[c]]; out[q / 3] = q % 3; } }
static u8 SAI[72];          // place -> index in SA
static int a6Num(const u8 *slot4) { u32 w = 0; int n = 0; u8 at[12]; FOR(i, 12) at[i] = 9; FOR(k, 4) { w |= 1u << slot4[k]; at[slot4[k]] = k; } int p = 0; FOR(i, 12) if (at[i] < 9) p |= at[i] << (2 * n++); return RL4[w] * 6 + P4Q[P4R[p]]; }          // slot4[k] = where the z wing k of half A sits
static void a6Slots(int a, u8 *slot4) { static u8 rep[6]; if (!rep[0] && !rep[1]) FOR(r, 24) rep[P4Q[r]] = r; u32 w = WL[4][a / 6]; u8 p[4]; unrankP(rep[a % 6], p, 4); int n = 0; FOR(i, 12) if (w >> i & 1) slot4[p[n++]] = i; }
// colours of the eight centres of the axis a (bit = the colour of the + side) after everything was turned by t: bits on the axis RC[t][a * 2] >> 1
static int e8Map(int a, int w, int t) { const int n = RC[t][a * 2] >> 1; int o = 0; FOR(i, 8) if (!(RC[t][a * 2 + !(w >> i & 1)] & 1)) FOR(j, 8) if (CPL[n][j] == RP[t][CPL[a][i]]) o |= 1 << j; return o; }
static int e8Move(int a, int w, const u8 *perm) { int o = 0; FOR(i, 8) if (w >> i & 1) FOR(j, 8) if (CPL[a][j] == perm[CPL[a][i]]) o |= 1 << j; return o; }
static int e8Home(int a) { int w = 0; FOR(i, 8) if (HOME[CPL[a][i]] == a * 2) w |= 1 << i; return w; }

// exact balls: all states of a phase within six turns of its goal, modulo the symmetries of the phase, in a hash table (open addressing).  An entry also knows the moves that lead one turn nearer and those that keep the
// distance (bits as the name of the state sees them; MI: symmetry, bit -> move, MO: the other way), so that the search goes from there on only where there is an answer.  Three words: near moves, equal moves, the rest: four
// more bits of both (phase 1 has 36 moves), distance + 1, tag.  A state is put in under every one of its equal names, so that a look at any one of them finds it.  B7: bitmap of the names up to seven turns (a few others too)
typedef struct { u32 *T, *B7, mask, n; u8 MI[48][36], MO[48][36]; } Ball;
typedef struct { u32 a, b, c; } Tri;
static Ball B1, B2, B3, B4; static int gs;          // gs: the symmetry that has led to the name (index in MI)
static inline u32 mix(u32 a) { a ^= a >> 16; a *= 0x7FEB352Du; a ^= a >> 15; a *= 0x846CA68Bu; return a ^ a >> 16; }
static inline u32 mix2(u32 a, u32 b) { return mix(a ^ mix(b) * 5); }
#define DIST(q) ((int)((q)[2] >> 8 & 7) - 1)
static inline u32 *find(const Ball *b, u32 h) { const u32 t = h >> 16; u32 k = h & b->mask; for (;;) { u32 *q = b->T + k * 3; const u32 w = q[2]; if (!(w & 0x700)) return 0; if (w >> 16 == t) return q; k = (k + 1) & b->mask; } }
static inline int in7(const Ball *b, u32 h) { return b->B7[h >> 13] >> (h >> 8 & 31) & 1; }
static void ball(Ball *b, int bits) { const u32 n = 12u << bits; b->T = alloc(n); memset(b->T, 0, n); b->mask = (1u << bits) - 1; b->n = 0; b->B7 = 0; }
static u32 *add(Ball *b, u32 h, int d) { u32 k = h & b->mask; for (;;) { u32 *q = b->T + k * 3; if (!(q[2] & 0x700)) { q[2] = (h & 0xffff0000u) | (d + 1) << 8; b->n++; return q; } if (q[2] >> 16 == h >> 16) return q; k = (k + 1) & b->mask; } }
static void good(const Ball *b, u32 *q, int m, int same) { const int k = b->MO[gs][m]; if (k < 32) q[same] |= 1u << k; else q[2] |= 1u << (k - 32 + same * 4); }
static void maps(Ball *b, int s, int t, const Ph *P) { FOR(i, P->n) FOR(j, P->n) if (P->mv[j] == RM[t][P->mv[i]]) { b->MO[s][i] = j; b->MI[s][j] = i; } }

// phase 1: three sets of 8 centres (a, b, the rest; which colour pair goes to which axis is left open) and the parity of the wings.  K1[set] = class modulo the 48 symmetries | symmetry that leads to the class << 14 |
// turns to the nearest axis << 20 (wings even), << 24 (odd) | the class has symmetries of its own << 28; R1: the set that stands for the class
static u32 *K1, *R1; static int NC1;
static void classes1(const u8 *D1) {
  K1 = alloc(735471 * 4); memset(K1, 255, 735471 * 4); R1 = alloc(16384 * 4); u32 i = 0; NC1 = 0;
  FOR(h, 4096) { const int k = 8 - PC[h]; if (k < 0) continue; FOR(j, WN[k]) { if (K1[i++] != ~0u) continue; const u32 x = (u32)h << 12 | WL[k][j]; u32 d = 0; FOR(p, 2) { u32 v = 15; FOR(a, 3) { const u32 q = get(D1, R8(act(SC[CAN[a]], x)) * 2 + p); if (q < v) v = q; } d |= v << (20 + 4 * p); }
    for (int t = 1; t < 48; t++) if (act(SC[t], x) == x) d |= 1u << 28; FOR(t, 48) { const u32 y = R8(act(SC[t], x)); if (K1[y] == ~0u) K1[y] = NC1 | (u32)RINV[t] << 14 | d; } R1[NC1++] = x; } }
}
static inline u32 form1(u32 k, u32 y, int p) { const u32 c = k & 16383, rest = R1[c] ^ 0xffffff; u32 m = act(SC[k >> 14 & 63], y); if ((rest ^ m) < m) m ^= rest; return mix2(c | (u32)p << 31, m); }
static inline u32 name1(u32 a, u32 b, int p) {
  const u32 c = a ^ b ^ 0xffffff, ka = K1[R8(a)], kb = K1[R8(b)], kc = K1[R8(c)], ca = ka & 16383, cb = kb & 16383, cc = kc & 16383;
  const u32 k = ca <= cb && ca <= cc ? ka : cb <= cc ? kb : kc; gs = k >> 14 & 63; return form1(k, ca <= cb && ca <= cc ? b : a, p);
}
static inline u32 *look1(u32 a, u32 b, int p, int r) { const u32 c = a ^ b ^ 0xffffff; const int s = 20 + 4 * p; if ((int)(K1[R8(a)] >> s & 15) > r || (int)(K1[R8(b)] >> s & 15) > r || (int)(K1[R8(c)] >> s & 15) > r) return 0; return find(&B1, name1(a, b, p)); }          // (0: more than r or more than 6 turns)
#define NAMES1(x, ...) { const u32 s_[3] = { x.a, x.b, x.a ^ x.b ^ 0xffffff }; u32 k_[3], lo = 99999; FOR(i, 3) { k_[i] = K1[R8(s_[i])]; if ((k_[i] & 16383) < lo) lo = k_[i] & 16383; } \
  FOR(i, 3) if ((k_[i] & 16383) == lo) { const u32 y_ = s_[(i + 1) % 3]; const int g_ = k_[i] >> 14 & 63; FOR(t, k_[i] >> 28 & 1 ? 48 : 1) if (!t || act(SC[t], R1[lo]) == R1[lo]) { gs = RMUL[g_][t]; const u32 h = form1((k_[i] & ~(63u << 14)) | (u32)gs << 14, y_, x.c); __VA_ARGS__ } } }
// phase 2: places m of the wings of half A, x centres e, modulo the 16 symmetries that keep the x axis (some change the halves over).  E2[e] = class of e | symmetry that leads to the class << 4
static u8 SX[16], SXC[16], E2[70], E2R[16], E2T[70][16], J16[16][16], NS2[16], S2[16][15]; static int NE2;          // S2: the other symmetries that keep the state E2R[class]
static void classes2(void) {
  int n = 0; FOR(t, 48) if (RC[t][0] >> 1 == 0) SX[n++] = t; SW = alloc(16 * sizeof(Act)); FOR(j, 16) { mkact(SW[j], RP[SX[j]], 24); SXC[j] = CLS[RP[SX[j]][SA[0]]]; FOR(k, 16) FOR(q, 16) if (SX[q] == RMUL[SX[j]][SX[k]]) J16[j][k] = q; }
  FOR(e, 70) FOR(j, 16) E2T[e][j] = R70[e8Map(0, B70[e], SX[j])]; memset(E2, 255, 70); NE2 = 0; FOR(e, 70) if (E2[e] == 255) { FOR(j, 16) FOR(k, 16) if (J16[j][k] == 0 && E2[E2T[e][j]] == 255) E2[E2T[e][j]] = NE2 | k << 4; E2R[NE2++] = e; }
  FOR(c, NE2) { NS2[c] = 0; for (int j = 1; j < 16; j++) if (E2T[E2R[c]][j] == E2R[c]) S2[c][NS2[c]++] = j; }
}
static inline u32 name2q(u32 q, int c, int j) { u32 o = q; gs = j; FOR(i, NS2[c]) { const int k = S2[c][i]; u32 x = act(SW[k], q); if (SXC[k]) x ^= 0xffffff; if (x < o) { o = x; gs = J16[j][k]; } } return mix(o | (u32)c << 24); }          // q = the wings after the symmetry j
static inline u32 name2(u32 m, int e) { const int c = E2[e] & 15, j = E2[e] >> 4; const u32 q = act(SW[j], m); return name2q(SXC[j] ? q ^ 0xffffff : q, c, j); }
#define NAMES2(x, ...) { const int c_ = E2[x.b] & 15, j_ = E2[x.b] >> 4; const u32 h = name2(x.a, x.b); u32 q_ = act(SW[j_], x.a); if (SXC[j_]) q_ ^= 0xffffff; FOR(i, NS2[c_] + 1) { const int k = i ? S2[c_][i - 1] : 0; u32 y_ = i ? act(SW[k], q_) : q_; if (i && SXC[k]) y_ ^= 0xffffff; if (mix(y_ | (u32)c_ << 24) == h) { gs = i ? J16[j_][k] : j_; __VA_ARGS__ } } }

// phase 3, large table: twist x positions of the z wings of both halves (495 x 495), modulo the half turns of the whole cube about x, y, z and the mirror (the halves change places): 68 million entries of two bits:
// 0 = up to 7 turns, 1 = 8, 2 = 9, 3 = 10 or more.  Up to seven turns only a list of the entries reached is looked at while it is made, the last two levels go row by row (one pair of places, all twists), so it is quick.  PK[pair] = class * 2187 * 8 + symmetry that leads to the class
#define G2(D, i) ((D)[(i) >> 2] >> ((i) & 3) * 2 & 3)
#define SET2(D, e, v) (D)[(e) >> 2] &= ~((3 - (v)) << ((e) & 3) * 2);
#define WZ(a, b) ((u32)C5[a] * 2970 + C5[b] * 6 + Q6M[Q6I[Q6[a]]][Q6[b]])
// the next level from all entries with the value `from`, row by row; then the rows of classes that have symmetries of their own are made even
static u32 *REP3;
static void rows3(int from, int c0, int c1) {          // (rows of the classes c0 .. c1 - 1)
  const int nm = PH[2].n; const u32 q0 = c0 * 2187u / 16, q1 = (c1 * 2187u + 15) / 16, *W = (const u32 *)D3; static u16 xs[2187]; int c = -1, k = 0;
  for (u32 q = q0; q <= q1; q++) { const u32 w0 = q < q1 ? W[q] : 0; u32 w = q < q1 ? (from ? w0 : ~w0) & ~(w0 >> 1) & 0x55555555u : 1; for (; w; w &= w - 1) { const u32 e = q * 16 + (__builtin_ctz(w) >> 1); const int c2 = q < q1 ? (int)(e / 2187) : -2; if (c2 != -2 && (c2 < c0 || c2 >= c1)) continue;
    if (c2 != c) { if (k) { const u32 p = REP3[c]; const u16 *ta = TA6 + p / 495 * 6 * nm, *tb = TB6 + p % 495 * 6 * nm; FOR(m, nm) { const u32 pk = PK[C5[ta[m]] * 495 + C5[tb[m]]], b0 = pk >> 3; const u16 *t8 = CO8 + (pk & 7), *tc = TCO + m; FOR(i, k) { const u32 f = b0 + t8[tc[xs[i] * nm] * 8]; if (G2(D3, f) == 3) SET2(D3, f, from + 1) } } } c = c2; k = 0; }
    if (c2 >= 0) xs[k++] = e % 2187; } }
}
static void even3(int v) { FOR(c, NPC) if (ST3[c] != 1) FOR(x, 2187) if (G2(D3, c * 2187u + x) == v) for (int s = 1; s < 8; s++) if (ST3[c] >> s & 1) { const u32 f = c * 2187u + CO8[x * 8 + s]; if (G2(D3, f) == 3) SET2(D3, f, v) } }
static void table3(void) {
  const Ph *P = &PH[2]; const int nm = P->n, NP = 495 * 495; u8 rot[4]; int nr = 0; FOR(r, 24) { int d = 1; FOR(i, 3) if (RC[r][i * 2] >> 1 != i) d = 0; if (d) rot[nr++] = r; }          // the four rotations that keep the axes (0 first)
  CO8 = alloc(2187 * 8 * 2); PK = alloc(NP * 4); memset(PK, 255, NP * 4); AR = alloc(2970 * 4 * 2);
  FOR(x, 2187) { u8 a[8], b[8]; coAxes(x, a); FOR(s, 4) { coMap(a, RP[rot[s]], b); CO8[x * 8 + s] = coNum(b); } } FOR(x, 2187) FOR(s, 4) CO8[x * 8 + 4 + s] = CO8[COM[x] * 8 + s];
  { u8 h[4]; for (int i = 24; i < 48; i++) if (!CLS[i] && EN[i] >= 8) h[EN[i] - 8] = i; FOR(x, 2970) { u8 s4[4], q[4]; a6Slots(x, s4); FOR(s, 4) { const u8 *T = RP[rot[s]]; FOR(k, 4) q[EN[T[h[k]]] - 8] = SAI[T[SA[s4[k]]]]; AR[x * 4 + s] = a6Num(q); } } }
  FOR(e, 70) FOR(s, 4) E8S[e * 8 + s] = R70[e8Map(1, B70[e], rot[s])]; FOR(e, 70) FOR(s, 4) E8S[e * 8 + 4 + s] = E8S[EYM[e] * 8 + s];
#define CS(c, s) (AR[(c) * 24 + (s)] / 6)
  static u32 rep[36000]; REP3 = rep; ST3 = alloc(36000); NPC = 0; FOR(p, NP) if (PK[p] == ~0u) { const int a = p / 495, b = p % 495; ST3[NPC] = 0; FOR(s, 8) { const int z = s < 4 ? CS(a, s) * 495 + CS(b, s) : CS(b, s - 4) * 495 + CS(a, s - 4); if (z == p) ST3[NPC] |= 1 << s; if (PK[z] == ~0u) PK[z] = (u32)NPC * 2187 << 3 | s; } rep[NPC++] = p; }          // (every one of them is its own inverse, and two of them make the one with the number s ^ s')
  const u32 N = (u32)NPC * 2187; D3 = alloc((N >> 2) + 8); memset(D3, 255, (N >> 2) + 8); const u32 keep = hp, LM = 480000; u32 *L = alloc(LM * 4), n = 0, a0 = 0;
#define MARK(e, v) { SET2(D3, e, v) if (!(v) && n < LM) L[n++] = e; }
#define VISIT(p, x, v) { const u32 pk = PK[p]; u32 e = (pk >> 3) + CO8[(x) * 8 + (pk & 7)]; if (G2(D3, e) == 3) { MARK(e, v) const int c_ = e / 2187; if (ST3[c_] != 1) { const int x_ = e % 2187; for (int s_ = 1; s_ < 8; s_++) if (ST3[c_] >> s_ & 1) { e = (u32)c_ * 2187 + CO8[x_ * 8 + s_]; if (G2(D3, e) == 3) MARK(e, v) } } } }
  u8 ax[8], sa[4], sb[4]; FOR(i, 8) ax[i] = 2; CO0 = coNum(ax); for (int i = 24; i < 48; i++) if (EN[i] >= 8) { if (!CLS[i]) sa[EN[i] - 8] = SAI[i]; else sb[EN[i] - 8] = SAI[RP[MIR][i]]; } VISIT(a6Num(sa) / 6 * 495 + a6Num(sb) / 6, CO0, 0)
  for (int l = 0; l < 7; l++) { const u32 a1 = n; const int v = 0; for (u32 i = a0; i < a1; i++) { const u32 e = L[i], p = rep[e / 2187], x = e % 2187; const u16 *ta = TA6 + p / 495 * 6 * nm, *tb = TB6 + p % 495 * 6 * nm, *tc = TCO + x * nm; FOR(m, nm) { const int q = C5[ta[m]] * 495 + C5[tb[m]], y = tc[m]; VISIT(q, y, v) } } a0 = a1; }
  tmx[4] = n; hp = keep; rows3(0, 0, NPC); even3(1);          // (the level 9: rest())
}
static inline u32 name3(u32 pk, int co, int a, int b, int e) { const int s = pk & 7, q = s & 3, a2 = AR[(s < 4 ? a : b) * 4 + q], b2 = AR[(s < 4 ? b : a) * 4 + q]; gs = s; return mix2((pk >> 3) + CO8[co * 8 + s], Q6M[Q6I[Q6[a2]]][Q6[b2]] | (u32)E8S[e * 8 + s] << 3); }
#define PKOF(a, b) PK[C5[a] * 495 + C5[b]]
#define NAMES3(x, ...) { const int a_ = x.b & 65535, b_ = x.b >> 16; const u32 pk = PKOF(a_, b_); const int st = ST3[(pk >> 3) / 2187]; FOR(s, 8) if (st >> s & 1) { const u32 h = name3(pk ^ s, x.a, a_, b_, x.c); __VA_ARGS__ } }

// phase 4: pairing w of the eight x and y edges modulo the 16 symmetries that keep the z axis (WK = class | symmetry that leads to the class << 11), the rest (pairing of the z edges, parity, all centres) modulo the
// four ways the solved cube may stand (VC[b * 144 + c] = 0 .. 20159, SY = the same after a symmetry).  28 million entries of two bits: 0 = up to 7 turns, 1 = 8, 2 = 9, 3 = 10 or more
static inline u32 idx4(int w, int b, int c) { const u32 k = WK[w]; return (k & 2047) * 20160 + SY[VC[b * 144 + c] * 16 + (k >> 11)]; }
static u8 TM4[16][16]; static u16 ST4[2048];
static inline u32 name4(u32 i, int s) { gs = s; return mix(i + 1); }
#define NAMES4(x, ...) { const int k_ = WK[x.a] >> 11, c_ = WK[x.a] & 2047, v_ = VC[x.b * 144 + x.c]; FOR(s, 16) if (ST4[c_] >> s & 1) { const int g_ = TM4[k_][s]; const u32 h = name4(c_ * 20160u + SY[v_ * 16 + g_], g_); __VA_ARGS__ } }
static void table4(void) {
  const Ph *P = &PH[3]; const int nm = P->n; u8 T[16]; int n = 0; FOR(t, 48) if (RC[t][4] >> 1 == 2) T[n++] = t; FOR(i, 16) maps(&B4, i, T[i], P); FOR(i, 16) FOR(j, 16) FOR(k, 16) if (T[k] == RMUL[T[i]][T[j]]) TM4[i][j] = k;
  static u16 rep[2048]; WK = alloc(20160 * 2); memset(WK, 255, 20160 * 2); NC4 = 0;
  FOR(w, 20160) if (WK[w] == 65535) { u8 p[8], q[8]; const int r0 = w * 2; unrankP(r0, p, 8); if (oddP(p, 8)) unrankP(r0 + 1, p, 8); ST4[NC4] = 0; int im[16]; FOR(j, 16) { FOR(i, 8) { int a = RP[T[j]][EA[i]], b = RP[T[j]][EB[p[i]]]; if (CLS[a]) { const int x = a; a = b; b = x; } q[num8[a]] = numB8[b]; } im[j] = rankP(q, 8) >> 1; if (im[j] == w) ST4[NC4] |= 1 << j; }
    FOR(j, 16) FOR(k, 16) if (TM4[j][k] == 0 && WK[im[j]] == 65535) WK[im[j]] = NC4 | k << 11; rep[NC4++] = w; }
  VC = alloc(80640 * 2); memset(VC, 255, 80640 * 2); SY = alloc(20160 * 16 * 2); u32 *VR4 = alloc(20160 * 4); n = 0; static u8 fl[3][70]; FOR(e, 70) { fl[2][e] = R70[B70[e] ^ 255]; } FOR(a, 2) FOR(x, 12) fl[a][x] = IX[a][R70[B70[back[a][x]] ^ 255]];
  FOR(i, 80640) if (VC[i] == 65535) { const int b = i / 144, x = i % 144 / 12, y = i % 12, e = b % 70; FOR(f, 4) { const int x2 = f == 1 || f == 2 ? fl[0][x] : x, y2 = f == 2 || f == 3 ? fl[1][y] : y, e2 = f == 1 || f == 3 ? fl[2][e] : e; VC[((b - e + e2) * 12 + x2) * 12 + y2] = n; } VR4[n++] = i; }
  FOR(v, 20160) FOR(j, 16) { const int i = VR4[v], b = i / 144, o = b / 280, z = b / 70 % 4, t = T[j]; int e[3] = { 0, 0, 0 }; const int in[3] = { B70[back[0][i % 144 / 12]], B70[back[1][i % 12]], B70[b % 70] }; FOR(a, 3) e[RC[t][a * 2] >> 1] = e8Map(a, in[a], t);
    static const u8 V[4][4] = { { 0, 1, 2, 3 }, { 1, 0, 3, 2 }, { 2, 3, 0, 1 }, { 3, 2, 1, 0 } }; int z2 = 0; FOR(k, 4) { int a = RP[t][EA[8 + k]], c = RP[t][EB[8 + V[z][k]]]; if (CLS[a]) { const int q = a; a = c; c = q; } if (num4[a] == 0) z2 = numB4[c]; }
    SY[v * 16 + j] = VC[(((o * 4 + z2) * 70 + R70[e[2]]) * 12 + IX[0][R70[e[0]]]) * 12 + IX[1][R70[e[1]]]]; }
  const u32 N = (u32)NC4 * 20160; D4 = alloc((N >> 2) + 8); memset(D4, 255, (N >> 2) + 8); const u32 keep = hp, LM = 520000; u32 *L = alloc(LM * 4), a0 = 0, nl = 0;
#define MARK4(e, v) { SET2(D4, e, v) if ((v) != 2 && nl < LM) L[nl++] = e; }
#define VISIT4(w, b, c, v) { u32 e = idx4(w, b, c); if (G2(D4, e) == 3) { MARK4(e, v) const int c_ = e / 20160; if (ST4[c_] != 1) { const int x_ = e % 20160; for (int s_ = 1; s_ < 16; s_++) if (ST4[c_] >> s_ & 1) { e = (u32)c_ * 20160 + SY[x_ * 16 + s_]; if (G2(D4, e) == 3) MARK4(e, v) } } } }
  VISIT4(0, R70[e8Home(2)], 0, 0)
  for (int l = 0; l < 9; l++) { const u32 a1 = nl; const int v = l < 7 ? 0 : l - 6; for (u32 i = a0; i < a1; i++) { const int w = rep[L[i] / 20160], x = VR4[L[i] % 20160], b = x / 144, c = x % 144; FOR(m, nm) { const int w2 = TW[w * nm + m], b2 = TB1[b * nm + m], c2 = TB2[c * nm + m]; VISIT4(w2, b2, c2, v) } } a0 = a1; }
  tmx[5] = nl; hp = keep;
}
static u16 *permTable(int n, const u8 *slots, const u8 *num, const Ph *P) {          // permutations of n pieces on the places slots[] (num: place -> index), rows of P->n moves
  const int N = FACT[n], nm = P->n; u16 *T = alloc(N * nm * 2); u8 to[36][8]; FOR(m, nm) FOR(i, n) to[m][i] = num[PM[P->mv[m]][slots[i]]];
  FOR(r, N) { u8 p[8], q[8]; unrankP(r, p, n); FOR(m, nm) { FOR(i, n) q[to[m][i]] = p[i]; T[r * nm + m] = rankP(q, n); } } return T;
}
// breadth-first search from the goal over one state of every class: LOOK(y) = its entry, NAMES(y, ...) = for every name h of y, TURN: y is x after the move m; KEEP: the states of the last level are put on the list too
#define GROW(B, Q, P, START, LOOK, KEEP, NAMES, TURN) { const u32 keep_ = hp; Tri *L = alloc(SCR * sizeof(Tri)); u32 n_ = 0, lo_ = 0; const int nm_ = (P)->n; u8 inv_[36]; FOR(i, nm_) FOR(j, nm_) if ((P)->mv[i] / 3 == (P)->mv[j] / 3 && (P)->mv[i] % 3 + (P)->mv[j] % 3 == 2) inv_[i] = j; \
  { Tri y; START NAMES(y, add(&B, h, 0);) L[n_++] = y; } for (u32 i_ = 0; i_ < n_; i_++) FOR(m, nm_) if ((P)->end[m]) { const Tri x = L[i_]; Tri y; const int mv = (P)->mv[m]; TURN if (!(LOOK)) { NAMES(y, add(&B, h, 0);) L[n_++] = y; } } lev[Q][0] = n_; \
  FOR(l, 6) { const u32 hi_ = n_; u32 cnt_ = 0; for (u32 i_ = lo_; i_ < hi_; i_++) FOR(m, nm_) { const Tri x = L[i_]; Tri y; const int mv = (P)->mv[m]; TURN const u32 *q_ = LOOK; const int d_ = q_ ? DIST(q_) : 9; \
    if (d_ > l) { NAMES(y, good(&B, add(&B, h, l + 1), inv_[m], 0);) if (d_ > l + 1) { cnt_++; if (n_ < SCR && (l < 5 || KEEP)) L[n_++] = y; } } else if (d_ == l) NAMES(x, good(&B, add(&B, h, l), m, 1);) } lev[Q][l + 1] = cnt_; lo_ = hi_; } if (KEEP) { L7 = L; N7 = n_; LO7 = lo_; } hp = keep_; }
#define SCR 600000
// the parts of the tables that can wait until the first answer is out (two fifths of the time, but only 0.2 turns): the bitmap of phase 1 (states up to seven turns: the list of the states up to six turns and the neighbours of
// its last level, these under their usual name only, so that a few of those with several names are missed), then the level 9 of D3 in four parts (all entries 2 and 3 count as 9 until it is there).  Returns how many are left
static Tri *L7; static u32 N7, LO7, *M7;
EX int rest(void) {
  static int part = 0; if (part == 5) return 0; if (part) { rows3(1, NPC * (part - 1) / 4, NPC * part / 4); if (part == 4) { even3(2); top3 = 10; } return 5 - ++part; }
  const Ph *P = &PH[0];
#define SET7(h) { const u32 h_ = h; M7[h_ >> 13] |= 1u << (h_ >> 8 & 31); }
  for (u32 i = 0; i < N7; i++) { const Tri x = L7[i]; NAMES1(x, SET7(h)) if (i >= LO7) FOR(m, P->n) { const int mv = P->mv[m]; SET7(name1(act(A1[mv], x.a), act(A1[mv], x.b), x.c ^ ODD[mv])) } }
  B1.B7 = M7; return 5 - ++part;
}

EX void build(void) {
  double t0 = now(), t; int k = 0; geometry(); phases(); sets(); numbers(); (void)t0;
#define LAP { t = now(); tms[k++] = t - t0; t0 = t; }
  FOR(a, 3) FOR(r, 24) if (RC[r][a * 2] >> 1 == 0) { CAN[a] = r; break; } FOR(m, 36) { const int l = m / 3 & 3; ODD[m] = (l == 1 || l == 2) && m % 3 != 1; }          // (quarter turns of an inner layer: one 4-cycle of wings)
  FOR(i, 12) SAI[SA[i]] = i; FOR(i, 8) { num8[EA[i]] = i; numB8[EB[i]] = i; } FOR(i, 4) { num4[EA[8 + i]] = i; numB4[EB[8 + i]] = i; }
  FOR(a, 3) FOR(m, 36) { int ph = a == 0 ? 1 : a == 1 ? 2 : 3; if (may(ph, m / 3, m % 3 + 1)) FOR(e, 70) TE[a][e * 36 + m] = R70[e8Move(a, B70[e], PM[m])]; }
  FOR(a, 3) { memset(IX[a], 255, 70); u8 q[70]; int n = 1; q[0] = R70[e8Home(a)]; IX[a][q[0]] = 0; for (int i = 0; i < n; i++) FOR(l, 12) { int e = TE[a][q[i] * 36 + l * 3 + 1]; if (IX[a][e] == 255) { IX[a][e] = n; q[n++] = e; } } if (a < 2) FOR(i, 12) back[a][i] = q[i]; }
  LAP
  // phase 1
  A1 = alloc(36 * sizeof(Act)); FOR(m, 36) mkact(A1[m], PM[m], 48); SC = alloc(48 * sizeof(Act)); FOR(t, 48) mkact(SC[t], RP[t], 48);
  { K1 = alloc(735471 * 4); hp = (u32)((u8 *)K1 - HEAP0); const u32 at = hp; u8 zero[36]; u32 g = 0; FOR(m, 36) zero[m] = may(1, m / 3, m % 3 + 1); FOR(i, 24) if (faceOf(48 + i) >> 1 == 0) g |= 1u << i;
    hp += 735471 * 4 + 16384 * 4 + 256; const u8 *D1 = setTable(8, A1, 36, zero, ODD, g, &tmx[0]); hp = at; LAP classes1(D1); }          // (the table of one set alone is only needed for the turns in K1)
  FOR(t, 48) maps(&B1, t, t, &PH[0]); ball(&B1, 18); M7 = alloc(1u << 21); memset(M7, 0, 1u << 21); { u32 g[2] = { 0, 0 }; FOR(i, 24) if (HOME[48 + i] < 4) g[HOME[48 + i] >> 1] |= 1u << i;
    GROW(B1, 0, &PH[0], y.a = g[0]; y.b = g[1]; y.c = 0;, look1(y.a, y.b, y.c, 15), 1, NAMES1, y.a = act(A1[mv], x.a); y.b = act(A1[mv], x.b); y.c = x.c ^ ODD[mv];) alloc(N7 * sizeof(Tri)); }          // (the list L7 stays where it is)
  LAP
  // phase 2
  { const Ph *P = &PH[1]; u32 g = 0; A2 = alloc(P->n * sizeof(Act)); FOR(m, P->n) mkact(A2[m], PM[P->mv[m]], 24); FOR(i, 24) if (!CLS[24 + i]) g |= 1u << i; D2 = setTable(12, A2, P->n, P->end, 0, g, &tmx[1]);
    FOR(e, 70) DEX[e] = IX[0][e] == 255 ? 15 : 0; for (int l = 0; l < 14; l++) FOR(e, 70) if (DEX[e] == l) FOR(m, P->n) { int f = TE[0][e * 36 + P->mv[m]]; if (DEX[f] == 15) DEX[f] = l + 1; }
    LAP classes2(); FOR(j, 16) maps(&B2, j, SX[j], P); ball(&B2, 19);
    GROW(B2, 1, P, y.a = g; y.b = R70[e8Home(0)]; y.c = 0;, find(&B2, name2(y.a, y.b)), 0, NAMES2, y.a = act(A2[m], x.a); y.b = TE[0][x.b * 36 + mv]; y.c = 0;) }
  LAP
  // phase 3
  { const Ph *P = &PH[2]; const int nm = P->n; TCO = alloc(2187 * nm * 2); TA6 = alloc(2970 * nm * 2); TB6 = alloc(2970 * nm * 2);
    FOR(x, 2187) { u8 a[8], b[8]; coAxes(x, a); FOR(m, nm) { coMap(a, PM[P->mv[m]], b); TCO[x * nm + m] = coNum(b); } coMap(a, RP[MIR], b); COM[x] = coNum(b); }
    FOR(x, 2970) { u8 s[4], q[4]; a6Slots(x, s); FOR(m, nm) { FOR(i, 4) q[i] = SAI[PM[P->mv[m]][SA[s[i]]]]; TA6[x * nm + m] = a6Num(q); } Q6[x] = x % 6; C5[x] = x / 6; } FOR(e, 70) EYM[e] = R70[e8Map(1, B70[e], MIR)];
    int mi[20]; FOR(m, nm) FOR(j, nm) if (P->mv[j] == RM[MIR][P->mv[m]]) mi[m] = j; FOR(x, 2970) FOR(m, nm) TB6[x * nm + m] = TA6[x * nm + mi[m]];
    // positions of the z wings of both halves and the class of one arrangement against the other: index = cA * 2970 + cB * 6 + class
    const u32 N = 495u * 2970; u8 *D = DWZ = ntab(N); static u32 st[4096]; int n = 1; u8 sa[4], sb[4]; for (int i = 24; i < 48; i++) if (EN[i] >= 8) { if (!CLS[i]) sa[EN[i] - 8] = SAI[i]; else sb[EN[i] - 8] = SAI[RP[MIR][i]]; } const int a0 = a6Num(sa), b0 = a6Num(sb);
    u32 g = WZ(a0, b0), cnt, left = N; st[0] = g; put(D, g, 0); for (int i = 0; i < n; i++) FOR(m, nm) if (P->end[m]) { u32 y = WZ(TA6[st[i] / 2970 * 6 * nm + m], TB6[st[i] % 2970 * nm + m]); if (get(D, y)) { put(D, y, 0); st[n++] = y; } } cnt = n; left -= n; int l = 0;
    // (the class 0 of the arrangement of half A stands for all; Q6 of the number a * 6 + 0 is the unit only when the class 0 is the unit: see numbers())
    for (; cnt && left; l++) { const int f = forward(cnt, left, N, nm); cnt = 0; if (f) SCAN(D, N, l, const u16 *ta = TA6 + i / 2970 * 6 * nm; const u16 *tb = TB6 + i % 2970 * nm; FOR(m, nm) { u32 e = WZ(ta[m], tb[m]); if (get(D, e) == 15) { put(D, e, l + 1); cnt++; } })
      else SCAN(D, N, 15, const u16 *ta = TA6 + i / 2970 * 6 * nm; const u16 *tb = TB6 + i % 2970 * nm; FOR(m, nm) if (get(D, WZ(ta[m], tb[m])) == l) { put(D, i, l + 1); cnt++; break; }) left -= cnt; } tmx[3] = l;
    // y centres with the z wings of one half
    u16 *TP = alloc(495 * nm * 2), *TY = alloc(70 * nm * 2); FOR(x, 495) FOR(m, nm) TP[x * nm + m] = C5[TA6[x * 6 * nm + m]]; FOR(e, 70) FOR(m, nm) TY[e * nm + m] = TE[1][e * 36 + P->mv[m]]; DEY = prodTable(495, TP, 70, TY, nm, nm, P->end, (u32)C5[a0] * 70 + R70[e8Home(1)], &tmx[2]);
    LAP table3(); LAP
    FOR(s, 8) { int r = 0, k = 0; for (;; r++) { int d = 1; FOR(i, 3) if (RC[r][i * 2] >> 1 != i) d = 0; if (d && k++ == (s & 3)) break; } maps(&B3, s, s < 4 ? r : RMUL[MIR][r], P); } ball(&B3, 20);
    GROW(B3, 2, P, y.a = CO0; y.b = a0 | (u32)b0 << 16; y.c = R70[e8Home(1)];, find(&B3, name3(PKOF(y.b & 65535, y.b >> 16), y.a, y.b & 65535, y.b >> 16, y.c)), 0, NAMES3, y.a = TCO[x.a * nm + m]; y.b = TA6[(x.b & 65535) * nm + m] | (u32)TB6[(x.b >> 16) * nm + m] << 16; y.c = TE[1][x.c * 36 + mv];) }
  LAP
  // phases 4 and 5
  { const Ph *P = &PH[3]; const int nm = P->n; static u8 cn[72], cs[8]; FOR(i, 8) cs[i] = i * 3; FOR(i, 72) cn[i] = i / 3; TCP = permTable(8, cs, cn, P); TE8 = permTable(8, EA, num8, P); TE4 = permTable(4, EA + 8, num4, P);
    TW = alloc(20160 * nm * 2); u8 ta[16][8], tb[16][8]; FOR(m, nm) FOR(i, 8) { ta[m][i] = num8[PM[P->mv[m]][EA[i]]]; tb[m][i] = numB8[PM[P->mv[m]][EB[i]]]; }
    FOR(r, 40320) { u8 p[8], q[8]; unrankP(r, p, 8); if (oddP(p, 8)) continue; FOR(m, nm) { FOR(i, 8) q[ta[m][i]] = tb[m][p[i]]; TW[(r >> 1) * nm + m] = rankP(q, 8) >> 1; } }
    TB1 = alloc(560 * nm * 2); FOR(w, 4) FOR(m, nm) { static const u8 V[4][4] = { { 0, 1, 2, 3 }, { 1, 0, 3, 2 }, { 2, 3, 0, 1 }, { 3, 2, 1, 0 } }; u8 q[4]; const int mv = P->mv[m], l = mv / 3 & 3; FOR(i, 4) q[num4[PM[mv][EA[8 + i]]]] = numB4[PM[mv][EB[8 + V[w][i]]]]; FOR(o, 2) FOR(e, 70) TB1[(o * 280 + w * 70 + e) * nm + m] = (o ^ (l == 1 || l == 2)) * 280 + q[0] * 70 + TE[2][e * 36 + mv]; }
    TB2 = alloc(144 * nm * 2); FOR(x, 12) FOR(y, 12) FOR(m, nm) TB2[(x * 12 + y) * nm + m] = IX[0][TE[0][back[0][x] * 36 + P->mv[m]]] * 12 + IX[1][TE[1][back[1][y] * 36 + P->mv[m]]]; }
  LAP table4(); LAP
  { const Ph *P = &PH[3]; const int nm = P->n; ball(&B4, 16); GROW(B4, 3, P, y.a = 0; y.b = R70[e8Home(2)]; y.c = 0;, find(&B4, name4(idx4(y.a, y.b, y.c), 0)), 0, NAMES4, y.a = TW[x.a * nm + m]; y.b = TB1[x.b * nm + m]; y.c = TB2[x.c * nm + m];) }
  LAP
  { const int nm = PH[3].n; u8 zero[36]; memset(zero, 0, 36); D5a = prodTable(40320, TCP, 24, TE4, nm, PH[4].n, zero, 0, &tmx[9]); D5b = prodTable(40320, TE8, 24, TE4, nm, PH[4].n, zero, 0, &tmx[10]); }
  LAP
}

// ---------------------------------------------------------------- the search.  A phase takes all states that the phase before has found, looks at each of them in all the ways its goal allows (variants: colours renamed by
// a rotation, the cube seen from another side) and searches all of them together for the total number of turns T = lowest bound, T + 1, ... until its time is over.  A new state is looked at with the tables of the next
// phase at once: t = turns so far + the least the next phase can need.  Only the states with the smallest t are kept
typedef struct { u8 w[24], c[8], e[3], ok; } St;                 // a state by its pieces: places of the wings (0-23) and of the x sticker of every corner, colours of the centres of every axis (0-69); ok: it has been worked out
typedef struct { u32 par; u8 g, len, fr, t, rn, mv[15]; St s; } Cand;          // a state that a phase has reached: its predecessor (Ent), total turns so far, the turns of this phase (move numbers in the frame fr), renaming of the colours
typedef struct { u32 par; u16 cp, e8; u8 e4, g, len, t, mv[16]; } Last;          // an end of phase 4: the 3x3x3 that is left
typedef struct { u32 c, u, v; u8 var, h, t, sum; } Ent;          // a state seen as one variant of the next phase: its numbers, the least turns the phase needs
static Cand *CA[4]; static Last *LA; static Ent *EN0, *EP[4]; static u32 *EO, *HS; static u32 nca[5], capa[5] = { 1, 40000, 80000, 80000, 300000 }, cntT[256]; static u8 VR[4][6], VT[4][6]; static const u8 NV[5] = { 1, 3, 2, 1, 0 };
static double tEnd; static u32 tick, stop, nout, AXS[3], GW, U0; static int curPh, lim, bestLen, bestT, curBase, vd; static u8 path[32], best[128], INP[72]; static const Ent *cur;
static u8 NX[4][190][36];          // the node after a move, 0 = not allowed

#ifdef NATIVE
static double nodes[NPH], visits[NPH], outs[NPH], CN[NPH] = { 29, 12, 22, 17, 10 }, CV[NPH] = { 53, 29, 50, 36, 0 }, CO[NPH] = { 410, 250, 350, 156, 0 }, limN, emits; static int plen[5];          // (tests: a clock that counts moves tried, states visited and answers instead of the time)
#define CLOCK() (limN ? (nodes[curPh] * CN[curPh] + visits[curPh] * CV[curPh] + emits * CO[curPh]) * 1e-6 : now())
#define COUNT(x) x
#else
#define CLOCK() now()
#define COUNT(x)
#endif
static void poll(void) { if (++tick & 255) return; if ((nout || bestLen) && CLOCK() > tEnd) stop = 1; }          // (with an answer in hand the time counts even when nothing better turns up)
#define HN 524288
static int seen(u32 a, u32 b) { u32 h = mix2(a, b) & (HN - 1), t = (a * 0x9E3779B1u ^ b * 0x85EBCA6Bu) | 1; FOR(i, 12) { u32 *q = &HS[(h + i) & (HN - 1)]; if (*q == t) return 1; if (!*q) { *q = t; return 0; } } HS[(h + t % 12) & (HN - 1)] = t; return 0; }          // (a full table forgets)

// ---- what the end of a phase means for the next one, from a few numbers that go along the path; vd: up to where they are right for path[]
static Act *AW, *SWT; static u8 PW[36][24], XT[3][3][256], XU[3][3][256], TEG[3][70][36], E8T[24][3][70], STK[8][3][24], AL[6][3], FW[6][3], FU[6][3], FE[6][3], VV[9], SL[2][2][24], C4[64], R4[4096], PAR3[36], MQ[36]; static u16 *TC2, R84[4096]; static int QV;
static u32 K1S[18][4]; static struct { u16 c0, c1; u8 e1, e2, p[16]; } K2S[18]; static struct { u8 e0, e2, o, p[18]; } K3S[18]; static u16 K4S[18][3]; static int kv;
static int six(int a, int b, int c, int d) { return a < b | (a < c) << 1 | (a < d) << 2 | (b < c) << 3 | (b < d) << 4 | (c < d) << 5; }
static int stickers(int c, u8 *q) { FOR(j, 3) q[j] = c * 3 + j; int n = 0; static u8 st[24][3]; u32 got = 0; FOR(j, 3) st[0][j] = q[j]; got |= 1u << q[0]; n = 1; FOR(i, n) FOR(m, 36) { const u8 *M = PM[m]; const int x = M[st[i][0]]; if (got >> x & 1) continue; got |= 1u << x; FOR(j, 3) st[n][j] = M[st[i][j]]; n++; } FOR(i, n) FOR(j, 3) STK[c][j][st[i][0]] = st[i][j]; return n; }
// ---- the 4x4x4 whose 24 centres are all different (axis cube): super_() looks for ways after which few of them stand wrong inside their faces; the caller puts short words in for the rest.  An end of phase 4 is worth its turns +
// W3 for every 3-cycle of centres that is still needed when the last phase turns the faces in the best way.  CIN: number (0-23) of the centre at every place; CD: the order of the centres of the six faces (2 bits each) at the ends
static int W3 = 5; static struct { u8 len, k3, mv[62]; } SK[64];          // SK: the ways found
static u8 CIN[24], CYC[24], FPL[6][4], GC[24][24], ODDC[256][4], PCN[36][24], G24[36], QA[24], K4C[18][24], cd[6], *CD; static int sup, goalC; static double tSup;
#ifdef NATIVE
static int supZ0, supZ1; static double supT, supE;
#endif
static void prepSup(void) {
  if (CD) return; CD = alloc((capa[4] + 1) * 6); FOR(m, 36) FOR(i, 24) PCN[m][i] = PM[m][48 + i] - 48;
  FOR(f, 6) { int p = 0; while (HOME[48 + p] != f) p++; const int m = (f / 2 * 4 + (f & 1) * 3) * 3; FOR(j, 4) { CYC[p] = j; FPL[f][j] = p; p = PCN[m][p]; } } FOR(r, 24) { G24[RC[RINV[r]][0] * 6 + RC[RINV[r]][2]] = r; FOR(i, 24) GC[r][i] = CYC[RP[r][48 + i] - 48]; }          // (G24: the way the cube stands that shows these colours on +x and +y)
  FOR(w, 256) FOR(t, 4) { u8 q[4]; int o = 0, d = 0; FOR(x, 4) q[(x + t) & 3] = w >> 2 * x & 3; FOR(x, 4) if (!(d >> x & 1)) { int n = 0, y = x; do { d |= 1 << y; y = q[y]; n++; } while (y != x && n < 5); o += n & 1; } ODDC[w][t] = 4 - o; }          // (the centre at x comes to x + t and belongs to q[x + t]; 4 - cycles of odd length = twice the number of 3-cycles)
  int q = 0; FOR(i, PH[4].n) if (PH[4].mv[i] % 3 != 1) q = PH[4].mv[i]; FOR(r, 24) QA[r] = RM[RINV[r]][q] / 12;          // (the axis whose faces may make quarter turns in the last phase, by the frame)
}
static int orders(const u8 *c, int fr) {          // the centres c at an end of phase 4 -> cd[], fewest 3-cycles
  const int r = G24[(HOME[48 + c[FPL[0][0]]]) * 6 + HOME[48 + c[FPL[2][0]]]]; int n = 0; FOR(f, 6) { int w = 0; FOR(j, 4) w |= GC[r][c[FPL[f][j]]] << 2 * j; cd[f] = w; const u8 *o = ODDC[w]; int a = o[0] < o[2] ? o[0] : o[2]; if (f >> 1 == QA[fr]) { if (o[1] < a) a = o[1]; if (o[3] < a) a = o[3]; } n += a; } return n >> 1;
}
static void centres3(u32 i, u8 *o) {          // where the centres are at the start of phase 4
  u8 r[64], a[24]; int k = 0; const Cand *C = &CA[3][i]; for (int ph = 2; ph >= 0; ph--) { const u8 *M = RM[RINV[C->fr]]; for (int j = C->len - 1; j >= 0; j--) r[k++] = M[PH[ph].mv[C->mv[j]]]; C = &CA[ph][EP[ph][C->par].c]; } memcpy(o, CIN, 24); while (k--) { const u8 *M = PCN[r[k]]; memcpy(a, o, 24); FOR(j, 24) o[M[j]] = a[j]; }
}
static void prep(void) {
  FOR(p, 4) FOR(q, PH[p].node) FOR(i, PH[p].cn[q]) NX[p][q][PH[p].nx[q][i].m] = PH[p].nx[q][i].to;
  U0 = 0; GW = 0; FOR(a, 3) AXS[a] = 0; FOR(i, 24) { AXS[HOME[48 + i] >> 1] |= 1u << i; if (!CLS[24 + i]) GW |= 1u << i; }
  int n = 0; FOR(r, 24) { int dup = 0; FOR(j, n) { int same = 1; FOR(a, 3) if (RC[VR[0][j]][a * 2] >> 1 != RC[r][a * 2] >> 1) same = 0; dup |= same; } if (!dup) VR[0][n++] = r; }
  FOR(a, 3) FOR(r, 24) if (RC[r][a * 2] == 0 && (a == 0 ? r == 0 : 1)) { VT[1][a] = r; break; } VT[2][0] = 0; FOR(r, 24) if (RC[r][0] == 0 && RC[r][2] >> 1 == 2) VT[2][1] = QV = r;
  n = 0; FOR(r, 24) if (RC[r][0] >> 1 == 0 && RC[r][2] >> 1 == 1) VR[3][n++] = r;
  AW = alloc(36 * sizeof(Act)); FOR(m, 36) { mkact(AW[m], PM[m], 24); FOR(i, 24) PW[m][i] = PM[m][24 + i] - 24; }
  SWT = alloc(48 * sizeof(Act)); FOR(a, 3) FOR(j, 16) { u8 q[72]; FOR(i, 72) q[i] = RP[SX[j]][RP[VT[1][a]][i]]; mkact(SWT[a * 16 + j], q, 24); }
  FOR(a, 3) { const u8 *from = RP[RINV[VT[1][a]]]; memset(XT[a], 0, 768); memset(XU[a], 0, 768); FOR(i, 8) { const int x = from[CPL[0][i]] - 48, y = CPL[a][i] - 48; FOR(w, 256) { if (w >> (x & 7) & 1) XT[a][x >> 3][w] |= 1 << i; if (w >> (y & 7) & 1) XU[a][y >> 3][w] |= 1 << i; } } }
  FOR(a, 3) FOR(e, 70) FOR(m, 36) { const int l = m / 3 & 3, t = m % 3; if ((l == 1 || l == 2) && t != 1) continue; TEG[a][e][m] = R70[e8Move(a, B70[e], PM[m])]; }
  FOR(t, 24) FOR(a, 3) FOR(e, 70) E8T[t][a][e] = R70[e8Map(a, B70[e], t)];
  FOR(c, 8) { u8 q[3]; stickers(c, q); }
  // the wings that belong to half A for the axis x of the turned cube are those of one axis of the colours (AL) or all the others (FW); FU, FE: is it the odd colour of the pair that counts
  FOR(v, 6) { const int r = VR[0][v]; VV[(RC[r][0] >> 1) * 3 + (RC[r][2] >> 1)] = v; FOR(a, 3) { const int T = VT[1][a]; u32 z = 0; FOR(p, 24) if (!CLS[RP[T][RP[r][24 + p]]]) z |= 1u << p; FOR(k, 3) { u32 y = 0; FOR(p, 24) if (!CLS[RP[VT[1][k]][24 + p]]) y |= 1u << p; if (z == y || z == (y ^ 0xffffff)) { AL[v][a] = k; FW[v][a] = z != y; } } FOR(c, 6) { if (RC[T][RC[r][c]] == 0) FU[v][a] = c & 1; if (RC[r][c] == a * 2) FE[v][a] = c & 1; } } }
  { const Ph *P = &PH[1]; const int nm = P->n; TC2 = alloc(2187 * nm * 2); FOR(x, 2187) { u8 a[8], b[8]; coAxes(x, a); FOR(m, nm) { coMap(a, PM[P->mv[m]], b); TC2[x * nm + m] = coNum(b); } } FOR(m, nm) FOR(j, nm) if (P->mv[j] == RM[QV][P->mv[m]]) MQ[m] = j; }
  FOR(v, 2) FOR(i, 24) { const int x = RP[VT[2][v]][24 + i]; SL[v][0][i] = CLS[x] ? 255 : SAI[x]; SL[v][1][i] = CLS[x] ? SAI[RP[MIR][x]] : 255; }
  FOR(r, 24) { u8 p[4], s[4]; unrankP(r, p, 4); FOR(i, 4) s[p[i]] = i; C4[six(s[0], s[1], s[2], s[3])] = P4Q[r]; }          // (p[i] = the wing in the i-th of the taken slots)
  FOR(r, 40320) { u8 p[8]; unrankP(r, p, 8); R84[p[0] | p[1] << 3 | p[2] << 6 | p[3] << 9] = r / 24; R4[p[4] | p[5] << 3 | p[6] << 6 | p[7] << 9] = r % 24; }
  FOR(m, PH[2].n) { const u8 *M = PM[PH[2].mv[m]]; u8 c[8], a[12]; FOR(i, 8) c[i] = M[i * 3] / 3; FOR(i, 12) a[i] = EN[M[EA[i]]]; PAR3[m] = oddP(c, 8) ^ oddP(a, 12); }
}
static void turnSt(const St *a, int T, St *o) {          // everything turned by T
  int j0 = 0; const u8 *q = RP[T]; FOR(j, 3) if (RC[T][j * 2] >> 1 == 0) j0 = j;
  FOR(j, 24) o->w[q[24 + j] - 24] = q[24 + a->w[j]] - 24; FOR(c, 8) o->c[q[c * 3] / 3] = q[STK[c][j0][a->c[c]]]; FOR(j, 3) o->e[RC[T][j * 2] >> 1] = E8T[T][j][a->e[j]];
}
static const St *full(int ph, u32 i) {          // the whole state, worked out when it is needed first
  Cand *C = &CA[ph][i]; if (C->s.ok) return &C->s; const Ent *e = &EP[ph - 1][C->par]; const St *f = full(ph - 1, e->c); St b, *o = &C->s; turnSt(f, VT[ph - 1][e->var], &b); u32 u = U0;
  FOR(i, C->len) { const int m = PH[ph - 1].mv[C->mv[i]]; const u8 *W = PW[m], *M = PM[m]; FOR(j, 24) b.w[j] = W[b.w[j]]; FOR(j, 8) b.c[j] = M[b.c[j]]; if (ph > 1) FOR(a, 3) b.e[a] = TEG[a][b.e[a]][m]; else u = act(A1[m], u); }
  if (ph > 1) *o = b; else { const int r = VR[0][C->rn]; const u8 *q = RP[r]; int j0 = 0; FOR(j, 3) if (RC[r][j * 2] >> 1 == 0) j0 = j; FOR(j, 24) o->w[q[24 + j] - 24] = b.w[j]; FOR(c, 8) o->c[q[c * 3] / 3] = STK[c][j0][b.c[c]]; FOR(a, 3) o->e[a] = R70[(XU[a][0][u & 255] | XU[a][1][u >> 8 & 255] | XU[a][2][u >> 16]) ^ (FE[C->rn][a] ? 255 : 0)]; }
  o->ok = 1; return o;
}

// too many states for the store: those with the largest t go, and no more of them are taken in
static void shrink(int k) {
  u32 a = 0, n = 0; int t = 0; while (t < 255 && a + cntT[t] <= capa[k] * 3 / 4) a += cntT[t++]; if (!a) { stop = 1; return; }          // (all of them equal: enough)
  lim = t - 1; if (k < 4) { Cand *C = CA[k]; const int nv = NV[k]; FOR(i, nca[k]) if (C[i].t <= lim) { if (n != (u32)i) { C[n] = C[i]; FOR(v, nv) { EP[k][n * nv + v] = EP[k][i * nv + v]; EP[k][n * nv + v].c = n; } } n++; } } else FOR(i, nca[k]) if (LA[i].t <= lim) { if (n != (u32)i) { LA[n] = LA[i]; if (sup) memcpy(CD + n * 6, CD + i * 6, 6); } n++; }
  nca[k] = n; for (; t < 256; t++) cntT[t] = 0;
}
// the way path[0 .. len) of phase ph leads to a new state.  Not when the last turns (they are about one axis, in any order) contain one of the next group: then the state before it would have done
static int fresh(int ph, int len) { if (!len) return 1; const Ph *P = &PH[ph]; const int ax = P->mv[path[len - 1]] / 12; for (int i = len - 1; i >= 0 && P->mv[path[i]] / 12 == ax; i--) if (P->end[path[i]]) return 0; return 1; }
static void keep(int ph, int len, int tm) {          // the state goes into the store; its entries for the next phase are there already
  const Cand *C = &CA[ph][cur->c]; const int k = ph + 1; Cand *Q = &CA[k][nca[k]]; Q->par = cur - EN0; Q->g = C->g + len; Q->len = len; Q->t = tm; Q->fr = RMUL[C->fr][VT[ph][cur->var]]; memcpy(Q->mv, path, len); Q->s.ok = 0;
  FOR(v, NV[k]) EP[k][nca[k] * NV[k] + v].c = nca[k]; nout++; cntT[tm]++; if (++nca[k] >= capa[k]) shrink(k);
}
#define BEGIN(ph) if (!fresh(ph, len)) return; COUNT(emits++;) const int g = CA[ph][cur->c].g + len, top = lim < bestT - 1 ? lim : bestT - 1; if (g > top) return; const Ph *P = &PH[ph]; (void)P;
static void emit1(int len, u32 a, u32 b, int p) {
  const int i = a == AXS[0] ? 0 : a == AXS[1] ? 1 : a == AXS[2] ? 2 : 9, j = b == AXS[0] ? 0 : b == AXS[1] ? 1 : b == AXS[2] ? 2 : 9; if (i == j || i + j > 3 || p) return; BEGIN(0)
  const int rn = VV[i * 3 + j]; for (; vd < len; vd++) { const int m = P->mv[path[vd]]; FOR(k, 3) K1S[vd + 1][k] = act(AW[m], K1S[vd][k]); K1S[vd + 1][3] = act(A1[m], K1S[vd][3]); }
  const u32 *K = K1S[len], u = K[3]; Ent *E = &EP[1][nca[1] * 3]; int tm = 255;
  FOR(x, 3) {          // the axis x of the cube becomes the first one
    Ent *F = &E[x]; F->t = 255; const u32 w = K[AL[rn][x]]; u32 m = act(SWT[x * 16], w); if (FW[rn][x]) m ^= 0xffffff; const int d = get(D2, R12(m)); if (g + d > top) continue;
    const int e = R70[(XT[x][0][u & 255] | XT[x][1][u >> 8 & 255] | XT[x][2][u >> 16]) ^ (FU[rn][x] ? 255 : 0)], y = DEX[e], c = E2[e] & 15, s = E2[e] >> 4; if (g + y > top) continue; int h = d > y ? d : y;
    if (h < 7) { u32 q = act(SWT[x * 16 + s], w); if (FW[rn][x] ^ SXC[s]) q ^= 0xffffff; const u32 *f = find(&B2, name2q(q, c, s)); h = f ? DIST(f) : 7; if (g + h > top) continue; } F->u = m; F->v = e; F->var = x; F->h = h; F->t = g + h; F->sum = d + y; if (g + h < tm) tm = g + h;
  }
  if (tm == 255 || seen(mix2(K[0], K[1]), mix2(K[2], u) ^ rn)) return; CA[1][nca[1]].rn = rn; keep(0, len, tm);
}
static void begin2(void) {
  St b; turnSt(full(1, cur->c), VT[1][cur->var], &b); u8 x[8], y[8]; FOR(c, 8) { int p = STK[c][2][b.c[c]]; x[p / 3] = p % 3; int j1 = 0; FOR(j, 3) if (RC[QV][j * 2] >> 1 == 2) j1 = j; p = RP[QV][STK[c][j1][b.c[c]]]; y[p / 3] = p % 3; } K2S[0].c0 = coNum(x); K2S[0].c1 = coNum(y); K2S[0].e1 = b.e[1]; K2S[0].e2 = b.e[2];
  const u8 *q = RP[RINV[QV]]; FOR(k, 4) { K2S[0].p[k] = b.w[EA[8 + k] - 24]; K2S[0].p[4 + k] = b.w[EB[8 + k] - 24]; K2S[0].p[8 + k] = b.w[q[EA[8 + k]] - 24]; K2S[0].p[12 + k] = b.w[q[EB[8 + k]] - 24]; }
}
static int wings(const u8 *s, const u8 *p) { const int a = s[p[0]], b = s[p[1]], c = s[p[2]], d = s[p[3]]; if ((a | b | c | d) > 15) return -1; return RL4[1 << a | 1 << b | 1 << c | 1 << d] * 6 + C4[six(a, b, c, d)]; }
static void emit2(int len, u32 m, int e) {
  if (m != GW || DEX[e]) return; BEGIN(1) if (curBase != cur - EN0) { curBase = cur - EN0; vd = 0; begin2(); } const int nm = P->n;
  for (; vd < len; vd++) { const int i = path[vd], mv = P->mv[i]; const u8 *W = PW[mv]; K2S[vd + 1].c0 = TC2[K2S[vd].c0 * nm + i]; K2S[vd + 1].c1 = TC2[K2S[vd].c1 * nm + MQ[i]]; K2S[vd + 1].e1 = TEG[1][K2S[vd].e1][mv]; K2S[vd + 1].e2 = TEG[2][K2S[vd].e2][mv]; FOR(j, 16) K2S[vd + 1].p[j] = W[K2S[vd].p[j]]; }
  Ent *E = &EP[2][nca[2] * 2]; int tm = 255; u32 key = 0, k2 = 1;
  FOR(v, 2) {
    const u8 *p = K2S[len].p + v * 8; const int co = v ? K2S[len].c1 : K2S[len].c0, y = v ? E8T[QV][2][K2S[len].e2] : K2S[len].e1, a = wings(SL[v][0], p), b = wings(SL[v][1], p + 4); if (a < 0 || b < 0) return;
    key = mix2(key, a | b << 16); k2 = mix2(k2, co | y << 16); Ent *F = &E[v]; F->t = 255; const int z = get(DWZ, WZ(a, b)); if (g + z > top) continue; const u32 pk = PKOF(a, b); const int q = G2(D3, (pk >> 3) + CO8[co * 8 + (pk & 7)]); int h = q + 7 < top3 ? q + 7 : top3; if (z > h) h = z; if (q && g + h > top) continue;
    if (!q && z < 7) { const u32 *f = find(&B3, name3(pk, co, a, b, y)); if (f) h = DIST(f); } if (g + h > top) continue; F->u = co | y << 16; F->v = a | b << 16; F->var = v; F->h = h; F->t = g + h; F->sum = q * 4 + z + get(DEY, C5[a] * 70 + y) + get(DEY, C5[b] * 70 + EYM[y]); if (g + h < tm) tm = g + h;
  }
  if (tm == 255 || seen(key, k2)) return; keep(1, len, tm);
}
static void begin3(void) {
  St b; turnSt(full(2, cur->c), VT[2][cur->var], &b); FOR(n, 8) { K3S[0].p[n] = b.w[EA[n] - 24]; K3S[0].p[8 + n] = b.w[EB[n] - 24]; } K3S[0].p[16] = b.w[EA[8] - 24]; K3S[0].p[17] = b.w[EB[8] - 24]; K3S[0].e0 = b.e[0]; K3S[0].e2 = b.e[2];
  u8 c[8], a[12]; FOR(i, 8) c[i] = b.c[i] / 3; FOR(i, 12) a[i] = EN[24 + b.w[EA[i] - 24]]; K3S[0].o = oddP(c, 8) ^ oddP(a, 12);
}
static void emit3(int len, int co, int a, int b, int e) {
  if (co != CO0 || IX[1][e] > 11 || get(DWZ, WZ(a, b))) return; BEGIN(2) if (curBase != cur - EN0) { curBase = cur - EN0; vd = 0; begin3(); }
  for (; vd < len; vd++) { const int i = path[vd], mv = P->mv[i]; const u8 *W = PW[mv]; K3S[vd + 1].e0 = TEG[0][K3S[vd].e0][mv]; K3S[vd + 1].e2 = TEG[2][K3S[vd].e2][mv]; K3S[vd + 1].o = K3S[vd].o ^ PAR3[i]; FOR(j, 18) K3S[vd + 1].p[j] = W[K3S[vd].p[j]]; }
  const u8 *p = K3S[len].p; u8 q[8]; FOR(n, 8) q[num8[24 + p[n]]] = numB8[24 + p[8 + n]]; const int w = (R84[q[0] | q[1] << 3 | q[2] << 6 | q[3] << 9] * 24 + R4[q[4] | q[5] << 3 | q[6] << 6 | q[7] << 9]) >> 1, z = num4[24 + p[16]] ^ numB4[24 + p[17]], x = K3S[len].o * 280 + z * 70 + K3S[len].e2, c = IX[0][K3S[len].e0] * 12 + IX[1][e];
  const u32 i = idx4(w, x, c); const int d = G2(D4, i); int h = d + 7; if (!d) { const u32 *f = find(&B4, mix(i + 1)); if (f) h = DIST(f); } if (g + h > top) return; u32 k[4]; memcpy(k, p, 16); if (seen(mix2(k[0], k[1]) ^ c, mix2(k[2], k[3]) + x)) return;
  Ent *F = &EP[3][nca[3]]; F->u = w | x << 16; F->v = c; F->var = 0; F->h = h; F->t = g + h; F->sum = 0; keep(2, len, g + h);
}
static void emit4(int len, int c) {
  BEGIN(3) int v = 0; while (RC[VR[3][v]][0] != (c / 12 != 0) || RC[VR[3][v]][2] != 2 + (c % 12 != 0)) v++; const int nm = P->n;          // (which way the solved centres stand)
  if (curBase != cur - EN0 || kv != v) { const St *s = full(3, cur->c); const u8 *q = RP[VR[3][v]]; u8 a8[8], a4[4], cp[8]; FOR(n, 8) { a8[num8[24 + s->w[EA[n] - 24]]] = EN[q[EA[n]]]; cp[s->c[n] / 3] = q[n * 3] / 3; } FOR(n, 4) a4[num4[24 + s->w[EA[8 + n] - 24]]] = EN[q[EA[8 + n]]] - 8; K4S[0][0] = rankP(cp, 8); K4S[0][1] = rankP(a8, 8); K4S[0][2] = rankP(a4, 4); curBase = cur - EN0; kv = v; vd = 0; if (sup) centres3(cur->c, K4C[0]); }
  for (; vd < len; vd++) { const int i = path[vd]; if (sup) { const u8 *M = PCN[RM[RINV[CA[3][cur->c].fr]][P->mv[i]]]; FOR(j, 24) K4C[vd + 1][M[j]] = K4C[vd][j]; } K4S[vd + 1][0] = TCP[K4S[vd][0] * nm + i]; K4S[vd + 1][1] = TE8[K4S[vd][1] * nm + i]; K4S[vd + 1][2] = TE4[K4S[vd][2] * nm + i]; }
  const u32 a = K4S[len][0], b = K4S[len][1], e = K4S[len][2]; const int x = get(D5a, a * 24 + e), y = get(D5b, b * 24 + e); int t = g + (x > y ? x : y); u32 k2 = e + 1; if (t > top) return; if (sup) { t += W3 * orders(K4C[len], CA[3][cur->c].fr); if (t > top) return; k2 = mix2(cd[0] | cd[1] << 8 | cd[2] << 16 | (u32)cd[3] << 24, cd[4] | cd[5] << 8 | k2 << 16); memcpy(CD + nca[4] * 6, cd, 6); } if (seen(a << 16 | b, k2)) return;
  Last *L = &LA[nca[4]]; L->par = cur - EN0; L->cp = a; L->e8 = b; L->e4 = e; L->g = g; L->len = len; L->t = t; memcpy(L->mv, path, len); nout++; cntT[t]++; if (++nca[4] >= capa[4]) shrink(4);
}

// ---- the ways through a phase: s1 .. s4 while more than six turns are left (every move is tried, tables say what is too far), in1 .. in4 from there on (the entry of the state in the ball is known: only good moves)
#define EACH(ph) const Ph *P = &PH[ph]; const int n = P->cn[node], nm = P->n; COUNT(nodes[ph] += n;) poll(); const int r = left - 1; (void)nm; for (int i = 0; i < n && !stop; i++) { const int m = P->nx[node][i].m, to = P->nx[node][i].to;
#define GOOD(ph, B) const Ph *P = &PH[ph]; const int nm = P->n; COUNT(visits[ph]++;) poll(); const int r = left - 1; (void)nm; u8 l[36]; const int n = worth(ph, &B, q, s, node, left, l); for (int i = 0; i < n && !stop; i++) { const int m = l[i], to = NX[ph][node][m];
#define STEP path[dep] = m; if (vd > dep) vd = dep;
static int worth(int ph, const Ball *b, const u32 *q, int s, int node, int left, u8 *l) {          // the near moves, the equal ones too when a turn can be wasted, all when it is two
  const u8 *nx = NX[ph][node], *mi = b->MI[s]; int n = 0; const int spare = left - DIST(q); if (spare > 1) { const Ph *P = &PH[ph]; FOR(i, P->cn[node]) l[n++] = P->nx[node][i].m; return n; }
  for (u32 w = spare ? q[0] | q[1] : q[0]; w; w &= w - 1) { const int m = mi[__builtin_ctz(w)]; if (nx[m]) l[n++] = m; } for (u32 w = (spare ? q[2] | q[2] >> 4 : q[2]) & 15; w; w &= w - 1) { const int m = mi[32 + __builtin_ctz(w)]; if (nx[m]) l[n++] = m; } return n;
}
static void in1(int node, u32 a, u32 b, int par, int dep, int left, const u32 *q, int s) { GOOD(0, B1)
    const int mv = P->mv[m], p2 = par ^ ODD[mv]; const u32 a2 = act(A1[mv], a), b2 = act(A1[mv], b); STEP if (!r) { emit1(dep + 1, a2, b2, p2); continue; } const u32 *f = find(&B1, name1(a2, b2, p2)); if (f && DIST(f) && DIST(f) <= r) in1(to, a2, b2, p2, dep + 1, r, f, gs); } }
static void s1(int node, u32 a, u32 b, int par, int dep, int left) { EACH(0)
    const int mv = P->mv[m], p2 = par ^ ODD[mv]; const u32 a2 = act(A1[mv], a), b2 = act(A1[mv], b); if (r > 7) { STEP s1(to, a2, b2, p2, dep + 1, r); continue; } const u32 h = name1(a2, b2, p2);
    if (r == 7) { if (B1.B7 && !in7(&B1, h)) continue; STEP s1(to, a2, b2, p2, dep + 1, r); continue; } const u32 *f = find(&B1, h); if (f && DIST(f)) { STEP in1(to, a2, b2, p2, dep + 1, r, f, gs); } } }
static void in2(int node, u32 a, int e, int dep, int left, const u32 *q, int s) { GOOD(1, B2)
    const int e2 = TE[0][e * 36 + P->mv[m]]; const u32 a2 = act(A2[m], a); STEP if (!r) { emit2(dep + 1, a2, e2); continue; } const u32 *f = find(&B2, name2(a2, e2)); if (f && DIST(f) && DIST(f) <= r) in2(to, a2, e2, dep + 1, r, f, gs); } }
static void s2(int node, u32 a, int e, int dep, int left) { EACH(1)
    const int e2 = TE[0][e * 36 + P->mv[m]]; if (DEX[e2] > r) continue; const u32 a2 = act(A2[m], a); if (get(D2, R12(a2)) > r) continue; if (r > 6) { STEP s2(to, a2, e2, dep + 1, r); continue; } const u32 *f = find(&B2, name2(a2, e2)); if (f && DIST(f)) { STEP in2(to, a2, e2, dep + 1, r, f, gs); } } }
static void in3(int node, int co, int a, int b, int e, int dep, int left, const u32 *q, int s) { GOOD(2, B3)
    const int a2 = TA6[a * nm + m], b2 = TB6[b * nm + m], c2 = TCO[co * nm + m], e2 = TE[1][e * 36 + P->mv[m]]; STEP if (!r) { emit3(dep + 1, c2, a2, b2, e2); continue; } const u32 *f = find(&B3, name3(PKOF(a2, b2), c2, a2, b2, e2)); if (f && DIST(f) && DIST(f) <= r) in3(to, c2, a2, b2, e2, dep + 1, r, f, gs); } }
static void s3(int node, int co, int a, int b, int e, int dep, int left) { EACH(2)
    const int a2 = TA6[a * nm + m], b2 = TB6[b * nm + m], c2 = TCO[co * nm + m]; const u32 pk = PKOF(a2, b2); if (r < top3) { const int v = G2(D3, (pk >> 3) + CO8[c2 * 8 + (pk & 7)]); if (v && v + 7 > r) continue; } const int e2 = TE[1][e * 36 + P->mv[m]];
    if (r > 7) { STEP s3(to, c2, a2, b2, e2, dep + 1, r); continue; } if (get(DWZ, WZ(a2, b2)) > r) continue; if (r == 7) { STEP s3(to, c2, a2, b2, e2, dep + 1, r); continue; } const u32 *f = find(&B3, name3(pk, c2, a2, b2, e2)); if (f && DIST(f)) { STEP in3(to, c2, a2, b2, e2, dep + 1, r, f, gs); } } }
static void in4(int node, int w, int b, int c, int dep, int left, const u32 *q, int s) { GOOD(3, B4)
    const int w2 = TW[w * nm + m], b2 = TB1[b * nm + m], c2 = TB2[c * nm + m]; STEP if (!r) { emit4(dep + 1, c2); continue; } const u32 *f = find(&B4, mix(idx4(w2, b2, c2) + 1)); if (f && DIST(f) && DIST(f) <= r) in4(to, w2, b2, c2, dep + 1, r, f, WK[w2] >> 11); } }
static void s4(int node, int w, int b, int c, int dep, int left) { EACH(3)
    const int w2 = TW[w * nm + m], b2 = TB1[b * nm + m], c2 = TB2[c * nm + m]; if (r > 9) { STEP s4(to, w2, b2, c2, dep + 1, r); continue; } const u32 k = idx4(w2, b2, c2); const int v = G2(D4, k); if (v && v + 7 > r) continue; if (r > 6) { STEP s4(to, w2, b2, c2, dep + 1, r); continue; }
    const u32 *f = find(&B4, mix(k + 1)); if (f && DIST(f)) { STEP in4(to, w2, b2, c2, dep + 1, r, f, WK[w2] >> 11); } } }
static void s5(int node, int a, int b, int c, int dep, int left) { const Ph *P = &PH[4]; const int nr = PH[3].n, r = left - 1; COUNT(nodes[4] += P->cn[node];) FOR(i, P->cn[node]) { const int m = P->nx[node][i].m, a2 = TCP[a * nr + m], c2 = TE4[c * nr + m]; if (get(D5a, a2 * 24 + c2) > r) continue; const int b2 = TE8[b * nr + m]; if (get(D5b, b2 * 24 + c2) > r) continue; path[dep] = m; if (!r) { stop = 1; return; } s5(P->nx[node][i].to, a2, b2, c2, dep + 1, r); if (stop) return; } }

static void dive(int ph, const Ent *E, int left) {
  cur = E; const u32 u = E->u, v = E->v; const u32 *f;
  if (ph == 0) { const u32 a = u & 0xffffff; const int p = u >> 24; if (!left) emit1(0, a, v, p); else if (left > 6) s1(0, a, v, p, 0, left); else if ((f = find(&B1, name1(a, v, p))) && DIST(f) && DIST(f) <= left) in1(0, a, v, p, 0, left, f, gs); }
  if (ph == 1) { if (!left) emit2(0, u, v); else if (left > 6) s2(0, u, v, 0, left); else if ((f = find(&B2, name2(u, v))) && DIST(f) && DIST(f) <= left) in2(0, u, v, 0, left, f, gs); }
  if (ph == 2) { const int c = u & 65535, e = u >> 16, a = v & 65535, b = v >> 16; if (!left) emit3(0, c, a, b, e); else if (left > 6) s3(0, c, a, b, e, 0, left); else if ((f = find(&B3, name3(PKOF(a, b), c, a, b, e))) && DIST(f) && DIST(f) <= left) in3(0, c, a, b, e, 0, left, f, gs); }
  if (ph == 3) { const int w = u & 65535, b = u >> 16; if (!left) emit4(0, v); else if (left > 6) s4(0, w, b, v, 0, left); else if ((f = find(&B4, mix(idx4(w, b, v) + 1))) && DIST(f) && DIST(f) <= left) in4(0, w, b, v, 0, left, f, WK[w] >> 11); }
}
// one phase for all the states CA[ph][0 .. nca[ph]) until the time `end`; returns the number of ends
static int run(int ph, double end) {
  const Ent *E = EN0 = EP[ph]; const u32 n = nca[ph] * NV[ph]; curPh = ph; static u32 cb[8192]; memset(cb, 0, sizeof cb); int T = 255; u32 k = 0; FOR(i, n) { const int t = E[i].t; if (t >= bestT || t == 255) continue; if (t < T) T = t; cb[(t & 127) * 64 + (E[i].sum & 63)]++; }
  FOR(i, 8192) { const u32 c = cb[i]; cb[i] = k; k += c; } FOR(i, n) if (E[i].t < bestT && E[i].t != 255) EO[cb[(E[i].t & 127) * 64 + (E[i].sum & 63)]++] = i;
  nca[ph + 1] = 0; nout = 0; stop = 0; curBase = -1; kv = -1; vd = 0; lim = 255; memset(cntT, 0, sizeof cntT); tEnd = end; if (!k) return 0; memset(HS, 0, HN * 4); if (!ph) curBase = 0; COUNT(emits = 0;)
  for (int T0 = T; T < T0 + 25 && T < bestT && T <= lim && !stop; T++) FOR(i, k) { const Ent *e = &E[EO[i]]; if (e->t > T || stop) break; const int left = T - CA[ph][e->c].g; if (left > 15 || (!left && e->h)) continue; if ((nout || bestLen) && !(++tick & 63) && CLOCK() > tEnd) { stop = 1; break; } dive(ph, e, left); }
  COUNT(outs[ph] += nca[ph + 1];) return nca[ph + 1];
}
static int solves(const u8 *w, int n) { u8 a[72], b[72], *p = a, *q = b, *t; memcpy(a, INP, 72); FOR(i, n) { const u8 *M = PM[w[i]]; FOR(j, 72) q[M[j]] = p[j]; t = p; p = q; q = t; } FOR(r, 24) { int j = 0; while (j < 72 && p[j] == (j < 48 ? RP[r][j] : RC[r][HOME[j]])) j++; if (j == 72) return 1; } return 0; }
static int whole(const Last *L, int left, u8 *r) {          // all turns from the start to the end L and left more in path[] (the moves of the phases 4 and 5 are in the frame of their start state in CA[3])
  int k = 0; const Cand *C = &CA[3][EP[3][L->par].c]; int fi = RINV[C->fr]; for (int j = left - 1; j >= 0; j--) r[k++] = RM[fi][PH[4].mv[path[j]]]; for (int j = L->len - 1; j >= 0; j--) r[k++] = RM[fi][PH[3].mv[L->mv[j]]];
  COUNT(plen[4] = left; plen[3] = L->len;) for (int ph = 2; ph >= 0; ph--) { COUNT(plen[ph] = C->len;) fi = RINV[C->fr]; for (int j = C->len - 1; j >= 0; j--) r[k++] = RM[fi][PH[ph].mv[C->mv[j]]]; C = &CA[ph][EP[ph][C->par].c]; }
  for (int i = 0, j = k - 1; i < j; i++, j--) { const u8 x = r[i]; r[i] = r[j]; r[j] = x; } return k;
}
// phase 5: the end of phase 4 with the smallest total, then its whole way back to the start
static int finish(void) {
  int T = 255, n = nca[4]; FOR(i, n) if (LA[i].t < T) T = LA[i].t;
  curPh = 4; const double t1 = CLOCK() + 300; for (; T < bestT; T++) FOR(i, n) { const Last *L = &LA[i]; const int left = T - L->g; if (L->t > T) continue; if (bestLen && !(++tick & 63) && CLOCK() > t1) return 0; stop = 0; if (left) s5(0, L->cp, L->e8, L->e4, 0, left); else stop = 1; if (!stop) continue;
      u8 r[128]; const int k = whole(L, left, r); if (!solves(r, k)) { COUNT(printf("wrong way of %d\n", k);) LA[i].t = 255; continue; }          // (cannot happen; to be safe)
      bestT = T; bestLen = k; memcpy(best, r, k); return T; }
  return 0;
}
// the last phase when the centres count: every way of exactly `left` turns is looked at until one leaves goalC / 2 3-cycles of centres
static void s6(int node, int a, int b, int c, int dep, int left, const u8 *o, const u8 *M) {
  const Ph *P = &PH[4]; const int nr = PH[3].n, r = left - 1; if (!(++tick & 1023) && now() > tSup) stop = 2; FOR(i, P->cn[node]) { const int m = P->nx[node][i].m, a2 = TCP[a * nr + m], c2 = TE4[c * nr + m]; if (get(D5a, a2 * 24 + c2) > r) continue; const int b2 = TE8[b * nr + m]; if (get(D5b, b2 * 24 + c2) > r) continue; path[dep] = m;
    if (!r) { int t[6] = { 0 }, n = 0; FOR(j, dep + 1) { const int q = M[P->mv[path[j]]], l = q / 3; t[(l >> 2) * 2 + (l & 1)] += q % 3 + 1; } FOR(f, 6) n += ODDC[o[f]][t[f] & 3]; if (n == goalC) { stop = 1; return; } continue; } s6(P->nx[node][i].to, a2, b2, c2, dep + 1, r, o, M); if (stop) return; }
}
static double SH[4] = { .22, .10, .40, .28 };
EX void *mem(int what) { return what == 0 ? (void *)INP : what == 1 ? (void *)best : what == 5 ? (void *)SH : what == 6 ? (void *)CIN : what == 7 ? (void *)SK : 0; }
EX void start(void) {
  build(); prep(); CA[0] = alloc(sizeof(Cand)); for (int i = 1; i < 4; i++) CA[i] = alloc((capa[i] + 1) * sizeof(Cand)); LA = alloc((capa[4] + 1) * sizeof(Last)); u32 mx = 0; FOR(i, 4) { const u32 k = (capa[i] + 1) * NV[i]; EP[i] = alloc(k * sizeof(Ent)); if (k > mx) mx = k; } EO = alloc(mx * 4); HS = alloc(HN * 4);
}
static void load(void) {          // the state in INP (content of every place) becomes the start of phase 1
  Cand *C = &CA[0][0]; C->g = C->len = C->fr = C->t = 0; C->par = 0; C->s.ok = 1; nca[0] = 1; bestT = 200; bestLen = 0; COUNT(FOR(i, NPH) nodes[i] = visits[i] = outs[i] = 0;)
  u32 a = 0, b = 0; U0 = 0; u8 w[24]; FOR(i, 24) { const int c = INP[48 + i]; if (c >> 1 == 0) a |= 1u << i; if (c >> 1 == 1) b |= 1u << i; if (!(c & 1)) U0 |= 1u << i; w[i] = INP[24 + i] - 24; C->s.w[w[i]] = i; } FOR(i, 24) if (INP[i] % 3 == 0) C->s.c[INP[i] / 3] = i; FOR(j, 3) C->s.e[j] = 0;
  FOR(k, 3) { u32 x = 0; FOR(i, 24) if (!CLS[RP[VT[1][k]][24 + w[i]]]) x |= 1u << i; K1S[0][k] = x; } K1S[0][3] = U0; const int o = oddP(w, 24); const u32 *f = find(&B1, name1(a, b, o)); Ent *E = &EP[0][0]; E->c = 0; E->u = a | (u32)o << 24; E->v = b; E->var = 0; E->h = E->t = f ? DIST(f) : 7; E->sum = 0;
}
// one pass over the phases with about ms milliseconds, in four steps (p = 0 .. 3); the last one returns the number of turns when it has found a shorter answer than before.  < 0: the phase has no answer
EX int step(int p, double ms) { if (p && !nca[p]) return -p; const double t0 = now(); if (!run(p, t0 + ms * SH[p]) && !bestLen) return -1 - p; return p == 3 ? finish() : 0; }
static int pass(double ms) { FOR(p, 4) { const int r = step(p, ms); if (r < 0) return r; } return 0; }
// ways for the state in mem(0) and mem(6) with as few turns + w * 3-cycles of centres that are left as it can find in about ms milliseconds, at most `most` (64) of them, in mem(7); returns how many (< 0: none)
static double SQ[4] = { .08, .12, .25, .60 };
EX int super_(double ms, int w, int most) {
  W3 = w; prepSup(); load(); const double t0 = now(), *Q = SQ; FOR(p, 3) if (!run(p, t0 + ms * Q[p])) return -1 - p; sup = 1; const int n = run(3, t0 + ms * Q[3]); sup = 0; if (!n) return -4;
  int Z0 = 255, m = 0, Zb = 250; FOR(i, n) if (LA[i].t < Z0) Z0 = LA[i].t; const double t1 = now(), rest = ms * (1 - Q[3]); COUNT(supZ0 = Z0; supT = t1 - t0; supE = emits;)
  // first ways whose last phase has at most 12 turns (there are always some, quickly), then deeper ones as far as they are better and time is left
  FOR(deep, 2) { tSup = t1 + rest * (deep ? 1 : .4); int over = 0; for (int Z = Z0; Z < Zb + (deep ? 1 : 3) && Z < 250 && !over; Z++) FOR(i, n) { const Last *L = &LA[i]; if (L->t > Z) continue; const u8 *o = CD + i * 6; const int x = get(D5a, L->cp * 24 + L->e4), y = get(D5b, L->e8 * 24 + L->e4), b = L->g + (x > y ? x : y); const u8 *M = RM[RINV[CA[3][EP[3][L->par].c].fr]];
      for (int k = (L->t - b) / W3; b + W3 * k <= Z; k++) { const int left = Z - W3 * k - L->g; if (deep ? left < 13 || left > 15 : left > 12) continue; goalC = 2 * k; stop = 0; if (left) s6(0, L->cp, L->e8, L->e4, 0, left, o, M); else { int q = 0; FOR(f, 6) q += ODDC[o[f]][0]; stop = !x && !y && q == goalC; }
        if (stop == 2) { stop = 0; if (m || deep || tSup >= t0 + ms) { over = 1; break; } tSup = t0 + ms; continue; } if (!stop) continue; u8 r[128]; const int l = whole(L, left, r); if (l > 62 || !solves(r, l)) continue; if (Z < Zb) { Zb = Z; COUNT(supZ1 = Z;) } SK[m].len = l; SK[m].k3 = k; memcpy(SK[m].mv, r, l); if (++m >= most) return m; if (!deep && m >= most * 3 / 4) { over = 1; break; } }
      if (over) break; } }
  return m ? m : -5;
}
// solves the state in mem(0) within about ms milliseconds; returns the number of turns, the turns (layer * 3 + quarter turns - 1) are in mem(1).  A short first pass gives an answer that is safe; when it is only a few
// turns long there is nothing to gain and the rest of the time is saved.  step() may go on with the same state afterwards
EX int solve(double ms) { load(); const int r = pass(ms * .05); if (r < 0) return r; if (bestT > 8) pass(ms * .95); return bestLen; }
