/* WASM port of autoPlay() (with candidates / best / move / deal / key) from ../spider-core.js, which stays the reference.
   Same moves, same order, same random draws. The restart loop, scoring and clock stay in JS (SP.planLoop).
   After any change: ./build.sh && node difftest.js .. */
#include <stdint.h>
typedef uint8_t u8;
typedef uint32_t u32;
#define MAXCARDS 104
#define MAXSTEPS 3000
#define MAXCAND (MAXCARDS * 10)
#define KEYMAX (10 * 2 + MAXCARDS + 1)
#define HSIZE 8192   /* power of two, > 2 * (MAXSTEPS + 1) */

typedef struct { u8 col[10][MAXCARDS]; int n[10]; int down[10]; u8 stock[MAXCARDS]; int ns; int found; int multi; } State;
typedef struct { int c, idx, t; double score; } Cand;

static int io[4 + 10 * 2 + MAXCARDS];          /* multi, found, stock length, 0, {down, length} x10, column cards, stock cards */
static int acts[MAXSTEPS * 3];                 /* c (-1 = deal), idx, t */
static int res[4];                             /* won, found, sum of down, number of actions */
static State start, cur, tmp;
static Cand cand[MAXCAND];
static int ncand;
static u32 seed;

static u8 arena[(MAXSTEPS + 2) * (KEYMAX + 1)];
static int used, table[HSIZE];                 /* offset + 1 into arena; record = length, bytes */

static double rnd(void) {
  seed += 0x6D2B79F5u;
  u32 t = seed;
  t = (t ^ (t >> 15)) * (t | 1u);
  t ^= t + (t ^ (t >> 7)) * (t | 61u);
  return (double)(t ^ (t >> 14)) / 4294967296.0;
}

static int rankOf(int c) { return c & 15; }
static int suitOf(int c) { return c >> 4; }

static int canTake(const State *s, int c, int idx) {
  const u8 *col = s->col[c];
  if (idx < s->down[c] || idx >= s->n[c]) return 0;
  for (int i = idx; i < s->n[c] - 1; i++) if (suitOf(col[i]) != suitOf(col[i + 1]) || rankOf(col[i]) != rankOf(col[i + 1]) + 1) return 0;
  return 1;
}
static int canPut(const State *s, int idx, int c, int t) {
  if (t == c) return 0;
  return s->n[t] == 0 || rankOf(s->col[t][s->n[t] - 1]) == rankOf(s->col[c][idx]) + 1;
}
static void flipTop(State *s, int c) { if (s->n[c] > 0 && s->down[c] >= s->n[c]) s->down[c] = s->n[c] - 1; }
static void checkRun(State *s, int c) {
  const u8 *col = s->col[c];
  int n = s->n[c];
  if (n - s->down[c] < 13) return;
  int top = col[n - 1];
  if (rankOf(top) != 1) return;
  for (int i = 1; i < 13; i++) if (suitOf(col[n - 1 - i]) != suitOf(top) || rankOf(col[n - 1 - i]) != i + 1) return;
  s->n[c] = n - 13; s->found++; flipTop(s, c);
}
/* only called with legal moves */
static void doMove(State *s, int c, int idx, int t) {
  for (int i = idx; i < s->n[c]; i++) s->col[t][s->n[t]++] = s->col[c][i];
  s->n[c] = idx; flipTop(s, c); checkRun(s, t);
}
static int canDeal(const State *s) {
  if (s->ns < 10) return 0;
  for (int c = 0; c < 10; c++) if (!s->n[c]) return 0;
  return 1;
}
static void doDeal(State *s) {
  for (int c = 0; c < 10; c++) s->col[c][s->n[c]++] = s->stock[--s->ns];
  for (int c = 0; c < 10; c++) checkRun(s, c);
}
static int runLen(const State *s, int c) {
  const u8 *col = s->col[c];
  int n = s->n[c], i = n - 1;
  if (!n) return 0;
  while (i > s->down[c] && suitOf(col[i - 1]) == suitOf(col[i]) && rankOf(col[i - 1]) == rankOf(col[i]) + 1) i--;
  return n - i;
}

/* serialise the same information key() puts into its string, into the arena tail; returns the table slot */
static int probe(const State *s, int *found) {
  u8 *rec = arena + used, *p = rec + 1;
  for (int c = 0; c < 10; c++) {
    *p++ = (u8)s->down[c]; *p++ = (u8)s->n[c];
    for (int i = 0; i < s->n[c]; i++) *p++ = s->col[c][i];
  }
  *p++ = (u8)s->ns;
  int len = (int)(p - rec) - 1;
  rec[0] = (u8)len;
  u32 h = 2166136261u;
  for (int i = 1; i <= len; i++) h = (h ^ rec[i]) * 16777619u;
  u32 slot = h & (HSIZE - 1);
  for (;; slot = (slot + 1) & (HSIZE - 1)) {
    if (!table[slot]) { *found = 0; return (int)slot; }
    const u8 *q = arena + table[slot] - 1;
    if (q[0] != rec[0]) continue;
    int i = 1;
    while (i <= len && q[i] == rec[i]) i++;
    if (i > len) { *found = 1; return (int)slot; }
  }
}
static void remember(const State *s) {
  int found, slot = probe(s, &found);
  if (!found) { table[slot] = used + 1; used += arena[used] + 1; }
}
static int seenAfter(const Cand *m) {
  int found;
  tmp = cur; doMove(&tmp, m->c, m->idx, m->t); probe(&tmp, &found);
  return found;
}

static void candidates(double noise) {
  const State *s = &cur;
  ncand = 0;
  for (int c = 0; c < 10; c++) {
    const u8 *col = s->col[c];
    int n = s->n[c];
    if (!n) continue;
    for (int idx = n - 1; idx >= s->down[c]; idx--) {
      if (!canTake(s, c, idx)) break;
      int m = col[idx], below = idx > 0 ? col[idx - 1] : 0, len = n - idx;
      int wholeFaceUp = idx == s->down[c], emptiesCol = idx == 0, emptyDone = 0;
      for (int t = 0; t < 10; t++) {
        if (t == c || !canPut(s, idx, c, t)) continue;
        int tn = s->n[t], toEmpty = tn == 0;
        if (toEmpty) { if (emptyDone) continue; emptyDone = 1; if (emptiesCol) continue; }
        int sc = 0;
        if (wholeFaceUp && idx > 0) sc += 60 + 4 * s->down[c];
        if (emptiesCol && !toEmpty) sc += 45;
        int sameJoin = !toEmpty && suitOf(s->col[t][tn - 1]) == suitOf(m);
        if (!toEmpty) {
          if (sameJoin) sc += 28 + 2 * (runLen(s, t) + len); else sc -= 12 + (s->multi ? 6 : 0);
        } else sc += -8 + (len >= 2 ? 3 * len : 0);
        int breaks = idx > s->down[c] && below && suitOf(below) == suitOf(m) && rankOf(below) == rankOf(m) + 1;
        if (breaks) sc -= 40;
        if (!wholeFaceUp && !breaks && !emptiesCol && sameJoin) sc += 3;
        if (toEmpty && rankOf(m) == 13 && idx > s->down[c]) sc += 6;
        double score = sc;
        if (noise != 0) score += rnd() * noise;
        /* stable insertion, highest score first */
        int k = ncand++;
        while (k > 0 && cand[k - 1].score < score) { cand[k] = cand[k - 1]; k--; }
        cand[k].c = c; cand[k].idx = idx; cand[k].t = t; cand[k].score = score;
      }
    }
  }
}

/* returns 0 = nothing, 1 = deal, 2 = *out */
static int best(double noise, const Cand **out) {
  candidates(noise);
  for (int i = 0; i < ncand; i++) {
    const Cand *m = &cand[i];
    if (m->score <= 0) break;
    if (seenAfter(m)) continue;
    *out = m; return 2;
  }
  if (canDeal(&cur)) return 1;
  if (cur.ns >= 10) {
    for (int i = 0; i < ncand; i++) {
      if (cur.n[cand[i].t] == 0) {
        if (seenAfter(&cand[i])) continue;
        *out = &cand[i]; return 2;
      }
    }
  }
  for (int i = 0; i < ncand; i++) {
    if (cand[i].score > -30) { if (seenAfter(&cand[i])) continue; *out = &cand[i]; return 2; }
  }
  return 0;
}

__attribute__((export_name("io"))) int *ioPtr(void) { return io; }
__attribute__((export_name("acts"))) int *actsPtr(void) { return acts; }

/* the caller has validated io: 10 columns, at most 104 cards in total */
__attribute__((export_name("load"))) void load(u32 s0) {
  int p = 4 + 20;
  seed = s0;
  start.multi = io[0]; start.found = io[1]; start.ns = io[2];
  for (int c = 0; c < 10; c++) {
    start.down[c] = io[4 + 2 * c]; start.n[c] = io[5 + 2 * c];
    for (int i = 0; i < start.n[c]; i++) start.col[c][i] = (u8)io[p++];
  }
  for (int i = 0; i < start.ns; i++) start.stock[i] = (u8)io[p++];
}

/* restart number r of plan() */
__attribute__((export_name("run"))) int *run(int r, int maxSteps) {
  double noise = r == 0 ? 0 : 6 + rnd() * 30;
  int steps = 0;
  cur = start;
  for (int i = 0; i < HSIZE; i++) table[i] = 0;
  used = 0;
  remember(&cur);
  while (!(cur.found >= 8) && steps < maxSteps) {
    const Cand *m = 0;
    int k = best(noise, &m), *a = acts + 3 * steps;
    if (!k) break;
    if (k == 1) { a[0] = -1; a[1] = a[2] = 0; doDeal(&cur); }
    else { a[0] = m->c; a[1] = m->idx; a[2] = m->t; doMove(&cur, m->c, m->idx, m->t); }
    remember(&cur); steps++;
  }
  int down = 0;
  for (int c = 0; c < 10; c++) down += cur.down[c];
  res[0] = cur.found >= 8; res[1] = cur.found; res[2] = down; res[3] = steps;
  return res;
}
