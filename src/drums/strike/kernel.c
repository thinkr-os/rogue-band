// The two inner loops of the strike net, compiled to WASM SIMD by build-kernel.mjs. No libc, no allocator: net.js owns the memory. Column counts are multiples of 4.
#include <wasm_simd128.h>
#define EXPORT(n) __attribute__((export_name(#n)))
static inline float dot(const float* w, const float* x, int n) {
  v128_t a = wasm_f32x4_splat(0), b = a; int i = 0;
  for (; i + 8 <= n; i += 8) { a = wasm_f32x4_add(a, wasm_f32x4_mul(wasm_v128_load(w + i), wasm_v128_load(x + i))); b = wasm_f32x4_add(b, wasm_f32x4_mul(wasm_v128_load(w + i + 4), wasm_v128_load(x + i + 4))); }
  for (; i < n; i += 4) a = wasm_f32x4_add(a, wasm_f32x4_mul(wasm_v128_load(w + i), wasm_v128_load(x + i)));
  a = wasm_f32x4_add(a, b); return wasm_f32x4_extract_lane(a, 0) + wasm_f32x4_extract_lane(a, 1) + wasm_f32x4_extract_lane(a, 2) + wasm_f32x4_extract_lane(a, 3);
}
// out = w x + b, below zero cut off when relu
EXPORT(dense) void dense(float* out, const float* w, const float* b, const float* x, int rows, int cols, int relu) { for (int r = 0; r < rows; r++, w += cols) { float s = b[r] + dot(w, x, cols); out[r] = relu && !(s > 0) ? 0 : s; } }
// a += relu(b + w0 x0 + w1 x1 + w2 x2); w holds the three square blocks one after the other. a may be x2: tmp takes the sums first
EXPORT(layer) void layer(float* a, float* tmp, const float* w, const float* b, const float* x0, const float* x1, const float* x2, int c) {
  const int cc = c * c; for (int r = 0; r < c; r++, w += c) tmp[r] = b[r] + dot(w, x0, c) + dot(w + cc, x1, c) + dot(w + 2 * cc, x2, c); for (int r = 0; r < c; r++) if (tmp[r] > 0) a[r] += tmp[r];
}
