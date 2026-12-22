/* Janggi search core for WebAssembly: a transcription of the search in ../worker.js (order / pick / qsearch / search)
 * and of the parts of ../../../janggi-core.js it runs on (make / unmake / attacked / gen / repCount).
 * The JavaScript code is the reference and the fallback: any change there must be repeated here (then ./build.sh, node difftest.js).
 * No rule tables are built here: worker.js copies the ones janggi-core.js made (Janggi.tables) into memory at start. */
typedef signed char i8; typedef short i16; typedef int i32; typedef unsigned int u32;
#define EXPORT(n) __attribute__((export_name(#n))) n
__attribute__((import_module("env"), import_name("now"))) double js_now(void);

#define PASS 16383
#define MATE 30000
#define MAXPLY 64
#define CLOCK_LIMIT 200
#define STACK 2048
#define TTN (1 << 20)

/* ---------- tables, filled by worker.js ---------- */
enum { L_PADJ, L_HORSE, L_ELE, L_SOLD1, L_SOLD2, L_HATT, L_EATT, L_PATT1, L_PATT2, L_KINDS };
i8 listN[L_KINDS][90], listV[L_KINDS][90][32];
i8 rayN[90], rayLen[90][8], rayVert[90][8], raySq[90][8][10];
i16 VALS[24 * 90];
i32 ZH1[24 * 90], ZH2[24 * 90], ZT[2], VAL[8];

/* ---------- position (same fields as Janggi.Position) ---------- */
i8 b[90], stCap[STACK];
i32 turn_, king[3], h1, h2, score, clk, ply_n;     /* ps[] order below */
i32 stM[STACK], stH1[STACK], stH2[STACK], stScore[STACK];
i16 stClock[STACK];
i32 ps[9];                                          /* turn, king0..2, h1, h2, score, clock, n */

/* ---------- search state ---------- */
static i32 ttK[TTN]; static i16 ttM[TTN], ttS[TTN]; static i8 ttD[TTN], ttF[TTN];
static i32 bufs[MAXPLY + 8][256], scs[MAXPLY + 8][256], killer[MAXPLY + 8][2], hist[8192];
static i32 nodes, stopped, maxNodes, rootBest;
static double stopAt;

void *EXPORT(tbl)(i32 i) {
  void *t[] = { listN, listV, rayN, rayLen, rayVert, raySq, VALS, ZH1, ZH2, ZT, VAL, b, stCap, stM, stH1, stH2, stScore, stClock, ps,
                ttK, ttM, ttS, ttD, ttF, hist, killer };          /* the last seven: read by difftest.js only */
  return t[i];
}
void EXPORT(load)(void) {
  turn_ = ps[0]; king[0] = ps[1]; king[1] = ps[2]; king[2] = ps[3]; h1 = ps[4]; h2 = ps[5]; score = ps[6]; clk = ps[7]; ply_n = ps[8];
}
/* start of one think(): same clearing as the JS */
void EXPORT(reset)(double until) {
  __builtin_memset(ttK, 0, sizeof ttK); __builtin_memset(ttD, 0, sizeof ttD); __builtin_memset(hist, 0, sizeof hist);
  __builtin_memset(killer, 0, sizeof killer);
  nodes = 0; stopped = 0; maxNodes = 0; stopAt = until;
}
void EXPORT(limit)(double until, i32 cap) { stopAt = until; maxNodes = cap; }
void EXPORT(clearRootBest)(void) { rootBest = 0; }
i32 EXPORT(getRootBest)(void) { return rootBest; }
i32 EXPORT(getNodes)(void) { return nodes; }
i32 EXPORT(getStopped)(void) { return stopped; }

static int attacked(int sq, int by) {
  int pR = by << 3 | 5, pC = by << 3 | 6, pK = by << 3 | 1, r, n, i, p, q;
  for (r = 0; r < rayN[sq]; r++) {
    const i8 *ray = raySq[sq][r]; n = rayLen[sq][r]; i = 0; p = 0;
    while (i < n && !(p = b[ray[i]])) i++;
    if (i >= n) continue;
    if (p == pR) return 1;
    if (p == pK && rayVert[sq][r]) return 1;
    if ((p & 7) != 6) {
      i++; q = 0;
      while (i < n && !(q = b[ray[i]])) i++;
      if (i < n && q == pC) return 1;
    }
  }
  const i8 *a = listV[L_HATT][sq]; int pH = by << 3 | 4;
  for (i = 0; i < listN[L_HATT][sq]; i += 2) if (b[a[i]] == pH && !b[a[i + 1]]) return 1;
  a = listV[L_EATT][sq]; int pE = by << 3 | 3;
  for (i = 0; i < listN[L_EATT][sq]; i += 3) if (b[a[i]] == pE && !b[a[i + 1]] && !b[a[i + 2]]) return 1;
  a = listV[L_PATT1 + by - 1][sq]; int pP = by << 3 | 7;
  for (i = 0; i < listN[L_PATT1 + by - 1][sq]; i++) if (b[a[i]] == pP) return 1;
  return 0;
}

void EXPORT(make)(i32 m) {
  int n = ply_n;
  stM[n] = m; stClock[n] = clk; stH1[n] = h1; stH2[n] = h2; stScore[n] = score;
  if (m == PASS) { stCap[n] = 0; clk++; }
  else {
    int f = m & 127, to = m >> 7, p = b[f], cap = b[to];
    stCap[n] = cap; b[to] = p; b[f] = 0;
    h1 ^= ZH1[p * 90 + f] ^ ZH1[p * 90 + to]; h2 ^= ZH2[p * 90 + f] ^ ZH2[p * 90 + to];
    score += VALS[p * 90 + to] - VALS[p * 90 + f];
    if (cap) { h1 ^= ZH1[cap * 90 + to]; h2 ^= ZH2[cap * 90 + to]; score -= VALS[cap * 90 + to]; clk = 0; } else clk++;
    if ((p & 7) == 1) king[p >> 3] = to;
  }
  turn_ = 3 - turn_; h1 ^= ZT[0]; h2 ^= ZT[1]; ply_n = n + 1;
}
void EXPORT(unmake)(void) {
  int n = --ply_n, m = stM[n];
  turn_ = 3 - turn_; clk = stClock[n]; h1 = stH1[n]; h2 = stH2[n]; score = stScore[n];
  if (m != PASS) {
    int f = m & 127, to = m >> 7, p = b[to];
    b[f] = p; b[to] = stCap[n];
    if ((p & 7) == 1) king[p >> 3] = f;
  }
}

static int gen(i32 *buf, int caps) {
  int me = turn_, n = 0, f, p, t, to, q, i, r, j, len;
  const i8 *a, *ray;
#define ADD(to_) buf[n++] = f | (to_) << 7
#define STEP(to_) { to = (to_); q = b[to]; if (q ? (q >> 3) == me : caps) continue; ADD(to); }
  for (f = 0; f < 90; f++) {
    p = b[f]; if (!p || (p >> 3) != me) continue;
    t = p & 7;
    switch (t) {
      case 1: case 2:
        a = listV[L_PADJ][f];
        for (i = 0; i < listN[L_PADJ][f]; i++) STEP(a[i])
        break;
      case 3:
        a = listV[L_ELE][f];
        for (i = 0; i < listN[L_ELE][f]; i += 3) { if (b[a[i]] || b[a[i + 1]]) continue; STEP(a[i + 2]) }
        break;
      case 4:
        a = listV[L_HORSE][f];
        for (i = 0; i < listN[L_HORSE][f]; i += 2) { if (b[a[i]]) continue; STEP(a[i + 1]) }
        break;
      case 5:
        for (r = 0; r < rayN[f]; r++) {
          ray = raySq[f][r]; len = rayLen[f][r];
          for (j = 0; j < len; j++) {
            to = ray[j]; q = b[to];
            if (!q) { if (!caps) ADD(to); }
            else { if ((q >> 3) != me) ADD(to); break; }
          }
        }
        break;
      case 6:
        for (r = 0; r < rayN[f]; r++) {
          ray = raySq[f][r]; len = rayLen[f][r]; j = 0;
          while (j < len && !b[ray[j]]) j++;
          if (j >= len || (b[ray[j]] & 7) == 6) continue;
          for (j++; j < len; j++) {
            to = ray[j]; q = b[to];
            if (!q) { if (!caps) ADD(to); }
            else { if ((q >> 3) != me && (q & 7) != 6) ADD(to); break; }
          }
        }
        break;
      case 7:
        a = listV[L_SOLD1 + me - 1][f];
        for (i = 0; i < listN[L_SOLD1 + me - 1][f]; i++) STEP(a[i])
        break;
    }
  }
  return n;
}
static int repCount(void) {
  int c = 1, n = ply_n, lo = n - clk > 0 ? n - clk : 0;
  for (int i = n - 2; i >= lo; i -= 2) if (stH1[i] == h1 && stH2[i] == h2) c++;
  return c;
}
static int evalStm(void) { return turn_ == 1 ? score : -score; }

static void order(const i32 *buf, i32 *sc, int n, int ttMove, int ply) {
  for (int i = 0; i < n; i++) {
    int m = buf[i], s;
    if (m == ttMove) s = 10000000;
    else {
      int v = b[m >> 7];
      if (v) s = (i32)(1e6 + VAL[v & 7] * 16 - VAL[b[m & 127] & 7] / 8.0 + ((v & 7) == 1 ? 1e5 : 0));
      else if (m == killer[ply][0]) s = 900000;
      else if (m == killer[ply][1]) s = 800000;
      else s = hist[(b[m & 127] << 7 | (m >> 7)) & 8191];
    }
    sc[i] = s;
  }
}
static int pick(i32 *buf, i32 *sc, int n, int i) {
  int bi = i, bs = sc[i];
  for (int j = i + 1; j < n; j++) if (sc[j] > bs) { bs = sc[j]; bi = j; }
  if (bi != i) { int t = buf[i]; buf[i] = buf[bi]; buf[bi] = t; t = sc[i]; sc[i] = sc[bi]; sc[bi] = t; }
  return buf[i];
}
static int tick(void) {
  nodes++;
  if (maxNodes && nodes >= maxNodes) stopped = 1;
  if ((nodes & 2047) == 0 && js_now() > stopAt) stopped = 1;
  return stopped;
}

static int qsearch(int alpha, int beta, int ply, int qd) {
  if (tick()) return 0;
  int me = turn_, chk = attacked(king[me], 3 - me), best;
  if (chk && qd < 4) best = -MATE + ply;
  else {
    best = evalStm();
    if (best >= beta) return best;
    if (best > alpha) alpha = best;
    chk = 0;
  }
  if (ply >= MAXPLY) return evalStm();
  i32 *buf = bufs[ply], *sc = scs[ply]; int n = gen(buf, !chk);
  order(buf, sc, n, 0, ply);
  for (int i = 0; i < n; i++) {
    int m = pick(buf, sc, n, i);
    make(m);
    if (attacked(king[me], 3 - me)) { unmake(); continue; }
    int s = -qsearch(-beta, -alpha, ply + 1, qd + 1);
    unmake();
    if (stopped) return 0;
    if (s > best) { best = s; if (s > alpha) { alpha = s; if (s >= beta) break; } }
  }
  return best;
}

i32 EXPORT(search)(i32 depth, i32 alpha, i32 beta, i32 ply, i32 root) {
  if (tick()) return 0;
  if (ply > 0) {
    if (clk >= CLOCK_LIMIT) return 0;
    if (clk >= 4 && repCount() >= 2) return 0;
  }
  int me = turn_, chk = attacked(king[me], 3 - me);
  if (chk && ply < MAXPLY - 8) depth++;
  if (depth <= 0 || ply >= MAXPLY) return qsearch(alpha, beta, ply, 0);
  int a0 = alpha, idx = h1 & (TTN - 1), ttMove = 0;
  if (ttK[idx] == h2) {
    ttMove = ttM[idx];
    if (ttD[idx] >= depth && ply > 0) {
      int ts = ttS[idx], f = ttF[idx];
      if (ts > MATE - 200) ts -= ply; else if (ts < -MATE + 200) ts += ply;
      if (f == 0 || (f == 1 && ts >= beta) || (f == 2 && ts <= alpha)) return ts;
    }
  }
  i32 *buf = bufs[ply], *sc = scs[ply]; int n = gen(buf, 0), legal = 0, best = -MATE - 1, bestM = 0, i;
  order(buf, sc, n, ttMove, ply);
  for (i = 0; i < n; i++) {
    int m = pick(buf, sc, n, i);
    make(m);
    if (attacked(king[me], 3 - me)) { unmake(); continue; }
    legal++;
    int s;
    if (legal == 1) s = -search(depth - 1, -beta, -alpha, ply + 1, 0);
    else {
      s = -search(depth - 1, -alpha - 1, -alpha, ply + 1, 0);
      if (s > alpha && s < beta && !stopped) s = -search(depth - 1, -beta, -alpha, ply + 1, 0);
    }
    unmake();
    if (stopped) return 0;
    if (s > best) {
      best = s; bestM = m;
      if (s > alpha) {
        alpha = s;
        if (root) rootBest = m;
        if (s >= beta) {
          if (!b[m >> 7]) {
            if (killer[ply][0] != m) { killer[ply][1] = killer[ply][0]; killer[ply][0] = m; }
            int h = (b[m & 127] << 7 | (m >> 7)) & 8191; hist[h] = (i32)((u32)hist[h] + (u32)(depth * depth));
          }
          break;
        }
      }
    }
  }
  if (!legal) {
    if (chk) best = -MATE + ply;
    else if (ply_n > 0 && stM[ply_n - 1] == PASS) best = 0;
    else { make(PASS); best = -search(depth - 1, -beta, -alpha, ply + 1, 0); unmake(); if (stopped) return 0; }
  }
  int fl = best >= beta ? 1 : (best > a0 ? 0 : 2), st = best;
  if (st > MATE - 200) st += ply; else if (st < -MATE + 200) st -= ply;
  ttK[idx] = h2; ttM[idx] = bestM; ttS[idx] = st; ttD[idx] = depth < 100 ? depth : 100; ttF[idx] = fl;
  return best;
}
