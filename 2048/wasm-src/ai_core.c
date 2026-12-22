// WASM port of value() in ../ai.js (the afterstate value network).  ai.js is the reference: the results must be
// bit-identical, so the arithmetic follows what JavaScript does with Float32Arrays:
//   - every `f32[i] += a * b` is: f64 multiply, f64 add, round to f32 (after EACH term, no fused or f32 math);
//   - pooling sums, the per-channel global term and the output head are plain f64.
// The terms of one output element are added in the same order (input channel, dy, dx).  Only the loop nesting
// differs: activations are stored channels-last and 16 output channels are accumulated side by side.
// Terms with a zero activation are skipped (adding +-0 changes nothing).
// Build: ./build.sh
#include <stdint.h>
#include <wasm_simd128.h>

#define NE 17
#define NP 4
#define MAXC 32   // the largest number of layers accepted

__attribute__((import_module("env"), import_name("exp"))) double js_exp(double);
extern unsigned char __heap_base;

static int CH, L, HID, CIN, MAXN;
static const float *raw, *inB, *convB[MAXC], *globW[MAXC], *globB[MAXC], *h1w, *h1b, *h2w, *h2b;
static double *inW, *convW[MAXC];   // weights of one conv, re-laid as [input channel][3x3 position][output channel]
static float *x, *cur, *yv, *p2;    // activations: [cell][channel]
static double *terms;               // non-zero inputs of one output cell
static int *offs;
static int8_t *board;

static uintptr_t top;
static void *alloc(uintptr_t bytes) {
  uintptr_t p = (top + 15) & ~(uintptr_t)15; top = p + bytes;
  uintptr_t have = __builtin_wasm_memory_size(0) * 65536u;
  if (top > have && __builtin_wasm_memory_grow(0, (top - have + 65535) / 65536) == (uintptr_t)-1) __builtin_trap();
  return (void *)p;
}

// 1. init() returns where to write the model's float32 weights (-1: a model this code cannot run)
__attribute__((export_name("init"))) float *init(int ch, int layers, int hid, int maxCells) {
  if (ch <= 0 || ch % 16 || layers < 0 || layers > MAXC || hid <= 0) return (float *)-1;
  CH = ch; L = layers; HID = hid; CIN = NE + NP; MAXN = maxCells; top = (uintptr_t)&__heap_base;
  int count = CH * CIN * 9 + CH + L * (CH * CH * 9 + CH + CH * 2 * CH + CH) + HID * 2 * CH + HID + HID + 1;
  float *r = alloc(count * 4); raw = r; return r;
}

static double *repack(const float *w, int cin) {
  double *d = alloc((uintptr_t)cin * 9 * CH * 8);
  for (int oc = 0; oc < CH; oc++) for (int ic = 0; ic < cin; ic++) for (int k = 0; k < 9; k++)
    d[(ic * 9 + k) * CH + oc] = w[(oc * cin + ic) * 9 + k];
  return d;
}

// 2. ready() once the weights are written; returns where to write the exponent board (int8, row major)
__attribute__((export_name("ready"))) int8_t *ready(void) {
  const float *p = raw;
#define TAKE(k) (p += (k), p - (k))
  const float *iw = TAKE(CH * CIN * 9); inB = TAKE(CH);
  const float *cw[MAXC];
  for (int l = 0; l < L; l++) { cw[l] = TAKE(CH * CH * 9); convB[l] = TAKE(CH); globW[l] = TAKE(CH * 2 * CH); globB[l] = TAKE(CH); }
  h1w = TAKE(HID * 2 * CH); h1b = TAKE(HID); h2w = TAKE(HID); h2b = TAKE(1);
  inW = repack(iw, CIN);
  for (int l = 0; l < L; l++) convW[l] = repack(cw[l], CH);
  x = alloc((uintptr_t)MAXN * CIN * 4); cur = alloc((uintptr_t)MAXN * CH * 4); yv = alloc((uintptr_t)MAXN * CH * 4);
  p2 = alloc(2 * CH * 4); terms = alloc((uintptr_t)(CIN > CH ? CIN : CH) * 9 * 8); offs = alloc((uintptr_t)(CIN > CH ? CIN : CH) * 9 * 4);
  board = alloc(MAXN);
  return board;
}

// round both f64 lanes to f32, as a store into a Float32Array does
#define ROUND(v) wasm_f64x2_promote_low_f32x4(wasm_f32x4_demote_f64x2_zero(v))
#define EACH8(M) M(0) M(1) M(2) M(3) M(4) M(5) M(6) M(7)

static void conv(const float *in, int cin, const double *w, const float *b, int R, int C, float *out) {   // 3x3, padding 1
  for (int y = 0; y < R; y++) for (int xx = 0; xx < C; xx++) {
    int m = 0;
    const float *cell = in + (y * C + xx) * cin;
    for (int ic = 0; ic < cin; ic++)
      for (int dy = -1; dy <= 1; dy++) {
        if (y + dy < 0 || y + dy >= R) continue;
        for (int dx = -1; dx <= 1; dx++) {
          if (xx + dx < 0 || xx + dx >= C) continue;
          float v = cell[(dy * C + dx) * cin + ic];
          if (v != 0) { terms[m] = v; offs[m] = (ic * 9 + (dy + 1) * 3 + (dx + 1)) * CH; m++; }
        }
      }
    float *o = out + (y * C + xx) * CH;
    for (int oc = 0; oc < CH; oc += 16) {
#define INIT(j) v128_t a##j = wasm_f64x2_make(b[oc + 2 * j], b[oc + 2 * j + 1]);
      EACH8(INIT)
      for (int t = 0; t < m; t++) {
        v128_t v = wasm_f64x2_splat(terms[t]);
        const double *wp = w + offs[t] + oc;
#define ADD(j) a##j = ROUND(wasm_f64x2_add(a##j, wasm_f64x2_mul(wasm_v128_load(wp + 2 * j), v)));
        EACH8(ADD)
      }
#define STORE(j) wasm_v128_store64_lane(o + oc + 2 * j, wasm_f32x4_demote_f64x2_zero(a##j), 0);
      EACH8(STORE)
    }
  }
}

static void pool(const float *a, int n) {   // mean and max of every channel
  for (int c = 0; c < CH; c++) {
    double s = 0, mx = -1e30;
    for (int i = 0; i < n; i++) { double t = a[i * CH + c]; s += t; if (t > mx) mx = t; }
    p2[c] = (float)(s / n); p2[CH + c] = (float)mx;
  }
}

__attribute__((export_name("value"))) double value(int R, int C) {
  int n = R * C;
  for (int i = 0; i < n * CIN; i++) x[i] = 0;
  for (int i = 0; i < n; i++) { int e = board[i]; x[i * CIN + (e < NE - 1 ? e : NE - 1)] = 1; }
  for (int y = 0; y < R; y++) for (int xx = 0; xx < C; xx++) {
    int ex = xx < C - 1 - xx ? xx : C - 1 - xx, ey = y < R - 1 - y ? y : R - 1 - y, ed = ex < ey ? ex : ey, cd = ex + ey;
    float *q = x + (y * C + xx) * CIN + NE;
    q[0] = (float)js_exp(-ed); q[1] = (float)js_exp(-cd * 0.5); q[2] = ed == 0 ? 1 : 0; q[3] = 1;
  }
  conv(x, CIN, inW, inB, R, C, cur);
  for (int i = 0; i < n * CH; i++) if (cur[i] < 0) cur[i] = 0;
  for (int l = 0; l < L; l++) {
    conv(cur, CH, convW[l], convB[l], R, C, yv);
    pool(yv, n);
    for (int c = 0; c < CH; c++) {
      double gs = globB[l][c];
      for (int k = 0; k < 2 * CH; k++) gs += (double)globW[l][c * 2 * CH + k] * (double)p2[k];
      for (int i = 0; i < n; i++) { double z = (double)cur[i * CH + c] + (double)yv[i * CH + c] + gs; cur[i * CH + c] = z > 0 ? (float)z : 0; }
    }
  }
  pool(cur, n);
  double out = h2b[0];
  for (int h = 0; h < HID; h++) {
    double a = h1b[h];
    for (int k = 0; k < 2 * CH; k++) a += (double)h1w[h * 2 * CH + k] * (double)p2[k];
    if (a > 0) out += (double)h2w[h] * a;
  }
  return out;
}
