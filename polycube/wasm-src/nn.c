/* Matrix kernels of the falling-block auto-solver networks (2D, 3D, 4D), used by ../web/ai-kernel.js.
 * The reference is the JavaScript in ../web/ai-nd.js and ../polynomino/web/ai.js; results must be bit-identical:
 *  - matf: h is a Float32Array in JS and every `h[o] += v * w` is computed in f64 and rounded to f32 on each store;
 *  - matd: `var s = b; s += w * x` accumulates in f64 in index order and is rounded to f32 once at the end.
 * Weights are stored column-major here (w[i * nout + o]), so SIMD lanes are different outputs and the order of the
 * additions per output stays that of the JS loops. No fast-math, no fused multiply-add. */
#include <wasm_simd128.h>
typedef unsigned int u32;
#define EXPORT(n) __attribute__((export_name(n)))

#define MAXIN 8192
static int nzi[MAXIN];
static double nzv[MAXIN];

/* the inputs that take part: skip = drop x == 0, clamp = limit to [-3, 3] (NaN stays) */
static int collect(const float *x, int nin, int skip, int clamp) {
  int n = 0;
  for (int i = 0; i < nin; i++) {
    float v = x[i];
    if (skip && v == 0) continue;
    if (clamp) v = v > 3 ? 3 : (v < -3 ? -3 : v);
    nzi[n] = i; nzv[n] = v; n++;
  }
  return n;
}
static inline v128_t hi(v128_t f) { return wasm_i32x4_shuffle(f, f, 2, 3, 0, 1); }
static inline v128_t lo64(v128_t f) { return wasm_f64x2_promote_low_f32x4(f); }
static inline v128_t pack(v128_t a, v128_t b) { /* two f64x2 -> one f32x4 (rounding) */
  return wasm_i64x2_shuffle(wasm_f32x4_demote_f64x2_zero(a), wasm_f32x4_demote_f64x2_zero(b), 0, 2);
}

/* h[o] = fround(h[o] + x[i] * w[i][o]) for the non-zero x[i], one input after the other */
EXPORT("matf") void matf(float *h, const float *x, int nin, const float *w, int nout) {
  int n = collect(x, nin, 1, 0), o = 0;
  for (; o + 16 <= nout; o += 16) {
    v128_t r[4];
    for (int k = 0; k < 4; k++) r[k] = wasm_v128_load(h + o + 4 * k);
    for (int q = 0; q < n; q++) {
      const float *c = w + nzi[q] * nout + o;
      v128_t v = wasm_f64x2_splat(nzv[q]);
      for (int k = 0; k < 4; k++) {
        v128_t f = wasm_v128_load(c + 4 * k);
        v128_t a = wasm_f64x2_add(lo64(r[k]), wasm_f64x2_mul(v, lo64(f)));
        v128_t b = wasm_f64x2_add(lo64(hi(r[k])), wasm_f64x2_mul(v, lo64(hi(f))));
        r[k] = pack(a, b);
      }
    }
    for (int k = 0; k < 4; k++) wasm_v128_store(h + o + 4 * k, r[k]);
  }
  for (; o < nout; o++) {
    float s = h[o];
    for (int q = 0; q < n; q++) s = (float)((double)s + nzv[q] * (double)w[nzi[q] * nout + o]);
    h[o] = s;
  }
}

/* s = init[o]; s += w[i][o] * x[i] (f64); if (relu && s < 0) s = 0; out[o] = fround(add ? s + add[o] : s). out may be init. */
EXPORT("matd") void matd(float *out, const float *init, const float *x, int nin, const float *w, int nout,
                         int skip, int clamp, int relu, const float *add) {
  int n = collect(x, nin, skip, clamp), o = 0;
  for (; o + 8 <= nout; o += 8) {
    v128_t f0 = wasm_v128_load(init + o), f1 = wasm_v128_load(init + o + 4);
    v128_t s0 = lo64(f0), s1 = lo64(hi(f0)), s2 = lo64(f1), s3 = lo64(hi(f1));
    for (int q = 0; q < n; q++) {
      const float *c = w + nzi[q] * nout + o;
      v128_t v = wasm_f64x2_splat(nzv[q]), g0 = wasm_v128_load(c), g1 = wasm_v128_load(c + 4);
      s0 = wasm_f64x2_add(s0, wasm_f64x2_mul(lo64(g0), v));
      s1 = wasm_f64x2_add(s1, wasm_f64x2_mul(lo64(hi(g0)), v));
      s2 = wasm_f64x2_add(s2, wasm_f64x2_mul(lo64(g1), v));
      s3 = wasm_f64x2_add(s3, wasm_f64x2_mul(lo64(hi(g1)), v));
    }
    if (relu) { /* keep the lane unless s < 0 (so -0 and NaN pass, as in JS) */
      v128_t z = wasm_f64x2_splat(0);
      s0 = wasm_v128_andnot(s0, wasm_f64x2_lt(s0, z)); s1 = wasm_v128_andnot(s1, wasm_f64x2_lt(s1, z));
      s2 = wasm_v128_andnot(s2, wasm_f64x2_lt(s2, z)); s3 = wasm_v128_andnot(s3, wasm_f64x2_lt(s3, z));
    }
    if (add) {
      v128_t a0 = wasm_v128_load(add + o), a1 = wasm_v128_load(add + o + 4);
      s0 = wasm_f64x2_add(s0, lo64(a0)); s1 = wasm_f64x2_add(s1, lo64(hi(a0)));
      s2 = wasm_f64x2_add(s2, lo64(a1)); s3 = wasm_f64x2_add(s3, lo64(hi(a1)));
    }
    wasm_v128_store(out + o, pack(s0, s1));
    wasm_v128_store(out + o + 4, pack(s2, s3));
  }
  for (; o < nout; o++) {
    double s = init[o];
    for (int q = 0; q < n; q++) s += (double)w[nzi[q] * nout + o] * nzv[q];
    if (relu && s < 0) s = 0;
    out[o] = (float)(add ? s + (double)add[o] : s);
  }
}

/* h[o] += e[o] (one f32 addition is the same rounded either way) */
EXPORT("addrow") void addrow(float *h, const float *e, int nout) {
  int o = 0;
  for (; o + 4 <= nout; o += 4) wasm_v128_store(h + o, wasm_f32x4_add(wasm_v128_load(h + o), wasm_v128_load(e + o)));
  for (; o < nout; o++) h[o] = h[o] + e[o];
}

/* LayerNorm then ReLU */
EXPORT("lnrelu") void lnrelu(float *h, int nout, const float *lw, const float *lb) {
  double mean = 0, vr = 0;
  for (int o = 0; o < nout; o++) mean += h[o];
  mean /= nout;
  for (int o = 0; o < nout; o++) { double d = (double)h[o] - mean; vr += d * d; }
  double inv = 1 / __builtin_sqrt(vr / nout + 1e-5);
  for (int o = 0; o < nout; o++) {
    double y = ((double)h[o] - mean) * inv * (double)lw[o] + (double)lb[o];
    h[o] = y > 0 ? (float)y : 0.0f;
  }
}
