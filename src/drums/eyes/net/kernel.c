// Small convolution kernels for the drum camera, compiled to WASM SIMD by build-kernel.mjs. No libc, no allocator: net.js owns the memory.
// Tensors are float32, height-width-channel. Weights are packed in panels of NR output channels: [bias x NR][for every tap, every input channel: NR weights].
#include <wasm_simd128.h>
#define EXPORT(n) __attribute__((export_name(#n)))
#define NR 8
#define MR 4
typedef v128_t v4;
#ifdef __wasm_relaxed_simd__
#define FMA(a, b, c) wasm_f32x4_relaxed_madd(a, b, c)
#else
#define FMA(a, b, c) wasm_f32x4_add(wasm_f32x4_mul(a, b), c)
#endif
#define LD(p) wasm_v128_load(p)
#define ST(p, v) wasm_v128_store(p, v)
#define SPLAT(p) wasm_v128_load32_splat(p)

// e^x, |relative error| < 3e-7 between -87 and 88
static inline v4 vexp(v4 x) {
  x = wasm_f32x4_pmax(wasm_f32x4_pmin(x, wasm_f32x4_splat(88.f)), wasm_f32x4_splat(-87.f));
  v4 n = wasm_f32x4_nearest(wasm_f32x4_mul(x, wasm_f32x4_splat(1.44269504f)));
  v4 r = FMA(n, wasm_f32x4_splat(-0.693145752f), x); r = FMA(n, wasm_f32x4_splat(-1.42860677e-6f), r);
  v4 p = wasm_f32x4_splat(1.3888889e-3f);
  p = FMA(p, r, wasm_f32x4_splat(8.3333333e-3f)); p = FMA(p, r, wasm_f32x4_splat(4.1666667e-2f)); p = FMA(p, r, wasm_f32x4_splat(1.6666667e-1f));
  p = FMA(p, r, wasm_f32x4_splat(.5f)); p = FMA(p, r, wasm_f32x4_splat(1.f)); p = FMA(p, r, wasm_f32x4_splat(1.f));
  return wasm_f32x4_mul(p, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(n), wasm_i32x4_splat(127)), 23));
}
static inline v4 vsilu(v4 x) { v4 one = wasm_f32x4_splat(1.f); return wasm_f32x4_div(x, wasm_f32x4_add(one, vexp(wasm_f32x4_neg(x)))); }

EXPORT(silu) void silu(float *p, int n) { int i = 0; for (; i + 4 <= n; i += 4) ST(p + i, vsilu(LD(p + i))); if (i < n) { float t[4] = {0, 0, 0, 0}; for (int k = i; k < n; k++) t[k - i] = p[k]; ST(t, vsilu(LD(t))); for (int k = i; k < n; k++) p[k] = t[k - i]; } }
EXPORT(relu) void relu(float *p, int n) { v4 z = wasm_f32x4_splat(0.f); int i = 0; for (; i + 4 <= n; i += 4) ST(p + i, wasm_f32x4_pmax(LD(p + i), z)); for (; i < n; i++) if (!(p[i] > 0)) p[i] = 0; }
EXPORT(sigmoid) void sigmoid(float *p, int n) { v4 one = wasm_f32x4_splat(1.f); for (int i = 0; i < n; i += 4) ST(p + i, wasm_f32x4_div(one, wasm_f32x4_add(one, vexp(wasm_f32x4_neg(LD(p + i)))))); }

static inline void store8(float *o, v4 a, v4 b, int c) { if (c >= 8) { ST(o, a); ST(o + 4, b); } else { float t[8]; ST(t, a); ST(t + 4, b); for (int i = 0; i < c; i++) o[i] = t[i]; } }
// M pixels at once. `ip` holds taps x MR input pointers. Writes NR outputs per pixel (or fewer in the last panel).
static void k4(const float **ip, int taps, int cin, const float *w, float *o, int os, int c) {
  v4 a0 = LD(w), a1 = LD(w + 4), b0 = a0, b1 = a1, c0 = a0, c1 = a1, d0 = a0, d1 = a1; w += NR;
  do {
    const float *p0 = ip[0], *p1 = ip[1], *p2 = ip[2], *p3 = ip[3]; ip += MR; int n = cin;
    do {
      v4 w0 = LD(w), w1 = LD(w + 4), x; w += NR;
      x = SPLAT(p0); p0++; a0 = FMA(x, w0, a0); a1 = FMA(x, w1, a1);
      x = SPLAT(p1); p1++; b0 = FMA(x, w0, b0); b1 = FMA(x, w1, b1);
      x = SPLAT(p2); p2++; c0 = FMA(x, w0, c0); c1 = FMA(x, w1, c1);
      x = SPLAT(p3); p3++; d0 = FMA(x, w0, d0); d1 = FMA(x, w1, d1);
    } while (--n);
  } while (--taps);
  store8(o, a0, a1, c); store8(o + os, b0, b1, c); store8(o + 2 * os, c0, c1, c); store8(o + 3 * os, d0, d1, c);
}
static void k2(const float **ip, int taps, int cin, const float *w, float *o, int os, int c) {
  v4 a0 = LD(w), a1 = LD(w + 4), b0 = a0, b1 = a1; w += NR;
  do {
    const float *p0 = ip[0], *p1 = ip[1]; ip += MR; int n = cin;
    do { v4 w0 = LD(w), w1 = LD(w + 4), x; w += NR; x = SPLAT(p0); p0++; a0 = FMA(x, w0, a0); a1 = FMA(x, w1, a1); x = SPLAT(p1); p1++; b0 = FMA(x, w0, b0); b1 = FMA(x, w1, b1); } while (--n);
  } while (--taps);
  store8(o, a0, a1, c); store8(o + os, b0, b1, c);
}
static void k1(const float **ip, int taps, int cin, const float *w, float *o, int c) {
  v4 a0 = LD(w), a1 = LD(w + 4); w += NR;
  do {
    const float *p0 = ip[0]; ip += MR; int n = cin;
    do { v4 x = SPLAT(p0); p0++; a0 = FMA(x, LD(w), a0); a1 = FMA(x, LD(w + 4), a1); w += NR; } while (--n);
  } while (--taps);
  store8(o, a0, a1, c);
}
// One output row at a time, one panel of weights at a time, so that both stay in the first cache.
// ptr: scratch for k*k*(output width rounded up to MR) pointers. zero: cin zeros, stands in for taps outside the picture. act: 0 none, 1 SiLU, 2 ReLU
EXPORT(conv) void conv(const float *in, float *out, const float *w, int H, int W, int cin, int cout, int k, int stride, int pad, int act, const float **ptr, const float *zero) {
  int oh = (H + 2 * pad - k) / stride + 1, ow = (W + 2 * pad - k) / stride + 1, taps = k * k, panel = NR * (1 + taps * cin), group = taps * MR;
  for (int y = 0; y < oh; y++) {
    float *row = out + y * ow * cout;
    for (int x = 0; x < ow; x++) {
      const float **q = ptr + x / MR * group + x % MR;
      for (int ky = 0; ky < k; ky++) { int iy = y * stride - pad + ky, okY = iy >= 0 && iy < H; const float *base = in + iy * W * cin; for (int kx = 0; kx < k; kx++, q += MR) { int ix = x * stride - pad + kx; *q = okY && ix >= 0 && ix < W ? base + ix * cin : zero; } }
    }
    const float *pw = w;
    for (int c = 0; c < cout; c += NR, pw += panel) {
      int cc = cout - c, x = 0; const float **q = ptr;
      for (; x + MR <= ow; x += MR, q += group) k4(q, taps, cin, pw, row + x * cout + c, cout, cc);
      if (ow - x >= 2) { k2(q, taps, cin, pw, row + x * cout + c, cout, cc); x += 2; q += 2; }
      if (ow - x >= 1) k1(q, taps, cin, pw, row + x * cout + c, cc);
    }
    if (act == 1) silu(row, ow * cout); else if (act == 2) relu(row, ow * cout);
  }
}
// depthwise. weights: [bias x C][tap 0 x C][tap 1 x C]..., C rounded up to a multiple of 4 by the packer is not needed: tails are scalar
EXPORT(dwconv) void dwconv(const float *in, float *out, const float *w, int H, int W, int C, int k, int stride, int pad, int act, const float **ptr, const float *zero) {
  int oh = (H + 2 * pad - k) / stride + 1, ow = (W + 2 * pad - k) / stride + 1, taps = k * k;
  for (int y = 0; y < oh; y++) {
    float *row = out + y * ow * C;
    for (int x = 0; x < ow; x++) {
      const float **q = ptr;
      for (int ky = 0; ky < k; ky++) { int iy = y * stride - pad + ky, okY = iy >= 0 && iy < H; for (int kx = 0; kx < k; kx++) { int ix = x * stride - pad + kx; *q++ = okY && ix >= 0 && ix < W ? in + (iy * W + ix) * C : zero; } }
      float *o = row + x * C; int c = 0;
      for (; c + 16 <= C; c += 16) {
        const float *pw = w + c; v4 a = LD(pw), b = LD(pw + 4), d = LD(pw + 8), e = LD(pw + 12);
        for (int t = 0; t < taps; t++) { pw += C; const float *p = ptr[t] + c; a = FMA(LD(p), LD(pw), a); b = FMA(LD(p + 4), LD(pw + 4), b); d = FMA(LD(p + 8), LD(pw + 8), d); e = FMA(LD(p + 12), LD(pw + 12), e); }
        ST(o + c, a); ST(o + c + 4, b); ST(o + c + 8, d); ST(o + c + 12, e);
      }
      for (; c + 4 <= C; c += 4) { const float *pw = w + c; v4 a = LD(pw); for (int t = 0; t < taps; t++) { pw += C; a = FMA(LD(ptr[t] + c), LD(pw), a); } ST(o + c, a); }
      for (; c < C; c++) { const float *pw = w + c; float a = *pw; for (int t = 0; t < taps; t++) { pw += C; a += ptr[t][c] * *pw; } o[c] = a; }
    }
    if (act == 1) silu(row, ow * C); else if (act == 2) relu(row, ow * C);
  }
}
EXPORT(add) void add(const float *a, const float *b, float *o, int n) { int i = 0; for (; i + 4 <= n; i += 4) ST(o + i, wasm_f32x4_add(LD(a + i), LD(b + i))); for (; i < n; i++) o[i] = a[i] + b[i]; }
// copies channels 0..cin of n pixels into channels at..at+cin of a cout-channel tensor
EXPORT(put) void put(const float *in, int cin, float *out, int at, int cout, int n) { out += at; for (; n--; in += cin, out += cout) { int i = 0; for (; i + 4 <= cin; i += 4) ST(out + i, LD(in + i)); for (; i < cin; i++) out[i] = in[i]; } }
// squeeze and excite: x *= hardsigmoid(fc(mean(x))). w is packed like a 1x1 convolution. t: scratch 2C
EXPORT(attn) void attn(float *x, const float *w, int n, int C, float *t, const float **ptr, const float *zero) {
  for (int c = 0; c < C; c++) t[c] = 0;
  for (int i = 0; i < n; i++) { const float *p = x + i * C; int c = 0; for (; c + 4 <= C; c += 4) ST(t + c, wasm_f32x4_add(LD(t + c), LD(p + c))); for (; c < C; c++) t[c] += p[c]; }
  float r = 1.f / n; for (int c = 0; c < C; c++) t[c] *= r;
  float *g = t + C; conv(t, g, w, 1, 1, C, C, 1, 1, 0, 0, ptr, zero);
  for (int c = 0; c < C; c++) { float v = g[c] * (1.f / 6) + .5f; g[c] = v < 0 ? 0 : v > 1 ? 1 : v; }
  for (int i = 0; i < n; i++) { float *p = x + i * C; int c = 0; for (; c + 4 <= C; c += 4) ST(p + c, wasm_f32x4_mul(LD(p + c), LD(g + c))); for (; c < C; c++) p[c] *= g[c]; }
}
// 5x5 maximum, stride 1, same size. t: scratch H*W*C
EXPORT(max5) void max5(const float *in, float *out, int H, int W, int C, float *t) {
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { float *o = t + (y * W + x) * C; int a = x < 2 ? 0 : x - 2, b = x + 2 >= W ? W - 1 : x + 2; const float *p = in + (y * W + a) * C; for (int c = 0; c < C; c++) o[c] = p[c]; for (int i = a + 1; i <= b; i++) { p += C; for (int c = 0; c < C; c++) o[c] = o[c] > p[c] ? o[c] : p[c]; } }
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { float *o = out + (y * W + x) * C; int a = y < 2 ? 0 : y - 2, b = y + 2 >= H ? H - 1 : y + 2; const float *p = t + (a * W + x) * C; for (int c = 0; c < C; c++) o[c] = p[c]; for (int i = a + 1; i <= b; i++) { p += W * C; for (int c = 0; c < C; c++) o[c] = o[c] > p[c] ? o[c] : p[c]; } }
}
EXPORT(transpose) void transpose(const float *in, float *out, int n, int c) { for (int i = 0; i < n; i++) for (int j = 0; j < c; j++) out[j * n + i] = in[i * c + j]; }
static inline float vsum(v4 a) { a = wasm_f32x4_add(a, wasm_i32x4_shuffle(a, a, 2, 3, 0, 1)); return wasm_f32x4_extract_lane(a, 0) + wasm_f32x4_extract_lane(a, 1); }
static float dot(const float *a, const float *b, int n) { v4 s = wasm_f32x4_splat(0); int i = 0; for (; i + 4 <= n; i += 4) s = FMA(LD(a + i), LD(b + i), s); float r = vsum(s); for (; i < n; i++) r += a[i] * b[i]; return r; }
EXPORT(scalenorm) void scalenorm(float *x, int n, int d, float g) { float k = __builtin_sqrtf(1.f / d); for (; n--; x += d) { float r = __builtin_sqrtf(dot(x, x, d)) * k; r = g / (r < 1e-5f ? 1e-5f : r); for (int i = 0; i < d; i++) x[i] *= r; } }
// gated attention between joints. uvb: K x (2*D2 + Q) after SiLU; gb: gamma0, gamma1, beta0, beta1 (Q each); out: K x D2. t: scratch K*(2Q)+K
EXPORT(gate) void gate(const float *uvb, const float *gb, float *out, int K, int D2, int Q, float *t) {
  int S = 2 * D2 + Q; float rs = 1.f / __builtin_sqrtf(Q), *q = t, *k = t + K * Q, *a = k + K * Q;
  for (int i = 0; i < K; i++) { const float *b = uvb + i * S + 2 * D2; for (int j = 0; j < Q; j++) { q[i * Q + j] = b[j] * gb[j] + gb[2 * Q + j]; k[i * Q + j] = b[j] * gb[Q + j] + gb[3 * Q + j]; } }
  for (int i = 0; i < K; i++) {
    float *o = out + i * D2; for (int j = 0; j < D2; j++) o[j] = 0;
    for (int m = 0; m < K; m++) { float v = dot(q + i * Q, k + m * Q, Q) * rs; if (v <= 0) continue; v *= v; v4 vv = wasm_f32x4_splat(v); const float *val = uvb + m * S + D2; for (int j = 0; j < D2; j += 4) ST(o + j, FMA(vv, LD(val + j), LD(o + j))); }
    const float *u = uvb + i * S; for (int j = 0; j < D2; j += 4) ST(o + j, wasm_f32x4_mul(LD(o + j), LD(u + j)));
  }
}
EXPORT(scaleadd) void scaleadd(const float *x, const float *s, float *y, int n, int d) { for (; n--; x += d, y += d) for (int i = 0; i < d; i++) y[i] += x[i] * s[i]; }
// Weights travel as int8 or int16 with one step per output channel; this packs them back into float panels. src: [cout][taps][cin]
EXPORT(unpack16) void unpack16(const short *src, const float *step, const float *bias, float *dst, int cout, int cinTaps) {
  for (int c = 0; c < cout; c += NR) for (int j = 0; j < NR; j++) { int o = c + j; float *d = dst + c * (1 + cinTaps) + j; if (o >= cout) { for (int i = 0; i <= cinTaps; i++) d[i * NR] = 0; continue; } d[0] = bias ? bias[o] : 0; const short *s = src + o * cinTaps; float k = step[o]; for (int i = 0; i < cinTaps; i++) d[(i + 1) * NR] = s[i] * k; }
}
EXPORT(unpack) void unpack(const signed char *src, const float *step, const float *bias, float *dst, int cout, int cinTaps) {
  for (int c = 0; c < cout; c += NR) for (int j = 0; j < NR; j++) { int o = c + j; float *d = dst + c * (1 + cinTaps) + j; if (o >= cout) { for (int i = 0; i <= cinTaps; i++) d[i * NR] = 0; continue; } d[0] = bias ? bias[o] : 0; const signed char *s = src + o * cinTaps; float k = step[o]; for (int i = 0; i < cinTaps; i++) d[(i + 1) * NR] = s[i] * k; }
}
// Picture -> one float channel, area-averaged when shrinking (triangle filter, like a good photo resize). Output pixel (i, j) is centred on source position (x0 + (i+.5)*s, y0 + (j+.5)*s)
// in the units of this plane; everything outside the picture is `border`. step: bytes between neighbouring samples. ostep: floats between neighbouring outputs. t: scratch, tw >= 4*oh*? see net.js
EXPORT(sample) void sample(const unsigned char *src, int stride, int step, int sw, int sh, float x0, float y0, float s, float *out, int ow, int oh, int ostep, float border, float *t) {
  float r = s < 1 ? 1 : s, inv = 1 / r; int ya = __builtin_floorf(y0 + .5f * s - r), yb = __builtin_ceilf(y0 + (oh - .5f) * s + r); if (ya < 0) ya = 0; if (yb > sh) yb = sh;
  // rows first go through the horizontal filter, a row at a time, into a ring that the vertical filter sums from
  for (int j = 0; j < oh * ow; j++) out[j * ostep] = 0;
  float *cov = t, *line = cov + ow, *wv = line + ow; int *xa = (int *)wv, *xn = xa + ow; float *wx = (float *)(xn + ow); int wcap = (int)(2 * r) + 3;
  for (int i = 0; i < ow; i++) {
    float c = x0 + (i + .5f) * s; int a = __builtin_floorf(c - r + .5f), b = __builtin_ceilf(c + r - .5f), n = 0; float sum = 0, in = 0; if (b - a > wcap) b = a + wcap;
    int first = a < 0 ? 0 : a; float *w = wx + i * wcap;
    for (int x = a; x < b; x++) { float d = x + .5f - c; d = 1 - (d < 0 ? -d : d) * inv; if (d <= 0) d = 0; sum += d; if (x >= 0 && x < sw) { w[n++] = d; in += d; } }
    xa[i] = first; xn[i] = n; cov[i] = sum > 0 ? in / sum : 0; for (int k = 0; k < n; k++) w[k] /= sum;
  }
  float sumw = 0; (void)sumw; (void)line;
  float *covy = wx + ow * wcap, *sumy = covy + oh; for (int j = 0; j < oh; j++) { covy[j] = 0; float c = y0 + (j + .5f) * s; int a = __builtin_floorf(c - r + .5f), b = __builtin_ceilf(c + r - .5f); float q = 0; for (int y = a; y < b; y++) { float d = y + .5f - c; d = 1 - (d < 0 ? -d : d) * inv; if (d > 0) q += d; } sumy[j] = q > 0 ? 1 / q : 0; }
  for (int y = ya; y < yb; y++) {
    // output rows this source row touches
    float yc = y + .5f; int ja = __builtin_ceilf((yc - r - y0) / s - .5f), jb = __builtin_floorf((yc + r - y0) / s - .5f); if (ja < 0) ja = 0; if (jb >= oh) jb = oh - 1; if (ja > jb) continue;
    const unsigned char *p = src + y * stride;
    for (int i = 0; i < ow; i++) { const unsigned char *q = p + xa[i] * step; const float *w = wx + i * wcap; float v = 0; for (int k = xn[i]; k > 0; k--, q += step, w++) v += *q * *w; line[i] = v; }
    for (int j = ja; j <= jb; j++) { float d = yc - (y0 + (j + .5f) * s); d = (1 - (d < 0 ? -d : d) * inv) * sumy[j]; if (d <= 0) continue; covy[j] += d; float *o = out + j * ow * ostep; if (ostep == 1) { int i = 0; v4 vd = wasm_f32x4_splat(d); for (; i + 4 <= ow; i += 4) ST(o + i, FMA(vd, LD(line + i), LD(o + i))); for (; i < ow; i++) o[i] += d * line[i]; } else for (int i = 0; i < ow; i++) o[i * ostep] += d * line[i]; }
  }
  for (int j = 0; j < oh; j++) for (int i = 0; i < ow; i++) { float c = cov[i] * covy[j]; if (c < .9999f) out[(j * ow + i) * ostep] += border * (1 - c); }
}
// Y, U, V planes (already sampled, 0..255) -> normalised RGB, interleaved. m: yOffset, yGain, rv, gu, gv, bu. ns: 3 means then 3 reciprocal deviations
EXPORT(yuv2rgb) void yuv2rgb(const float *Y, const float *U, const float *V, float *out, int n, const float *m, const float *ns) {
  for (int i = 0; i < n; i++, out += 3) {
    float y = (Y[i] - m[0]) * m[1], u = U[i] - 128, v = V[i] - 128, c[3] = {y + m[2] * v, y + m[3] * u + m[4] * v, y + m[5] * u};
    for (int k = 0; k < 3; k++) { float a = c[k] < 0 ? 0 : c[k] > 255 ? 255 : c[k]; out[k] = (a - ns[k]) * ns[3 + k]; }
  }
}
// nearest-neighbour doubling
EXPORT(up2) void up2(const float *in, float *out, int H, int W, int C) { for (int y = 0; y < 2 * H; y++) for (int x = 0; x < 2 * W; x++) { const float *p = in + ((y >> 1) * W + (x >> 1)) * C; float *o = out + (y * 2 * W + x) * C; int c = 0; for (; c + 4 <= C; c += 4) ST(o + c, LD(p + c)); for (; c < C; c++) o[c] = p[c]; } }
// K rows of n scores -> per row: position 0..1 along the axis, chance that the truth lies within r + .5 bins of it. t: scratch n + 4
EXPORT(decode) void decode(const float *s, int K, int n, float beta, int r, float *out, float *t) {
  v4 vb = wasm_f32x4_splat(beta);
  for (; K--; s += n, out += 2) {
    int m = 0; for (int i = 1; i < n; i++) if (s[i] > s[m]) m = i; v4 top = wasm_f32x4_splat(s[m]), z = wasm_f32x4_splat(0); int i = 0;
    for (; i + 4 <= n; i += 4) { v4 e = vexp(wasm_f32x4_mul(wasm_f32x4_sub(LD(s + i), top), vb)); ST(t + i, e); z = wasm_f32x4_add(z, e); }
    float a = 0, b = 0; for (int k = m - r; k <= m + r; k++) if (k >= 0 && k < n) { a += t[k]; b += t[k] * k; } out[0] = (b / a + .5f) / n; out[1] = a / vsum(z);
  }
}
// mirrors a 3-channel picture left to right, in place
EXPORT(mirror) void mirror(float *p, int H, int W) { for (int y = 0; y < H; y++) { float *a = p + y * W * 3, *b = a + (W - 1) * 3; for (; a < b; a += 3, b -= 3) for (int c = 0; c < 3; c++) { float t = a[c]; a[c] = b[c]; b[c] = t; } } }
