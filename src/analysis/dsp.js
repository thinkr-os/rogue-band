/** Small DSP toolbox shared by the offline and the live charter. Allocation-light, no dependencies. */

/** Typed array that grows by doubling, so an 80-minute mix and a 20-second skit use the same code. */
export class Grow {
  constructor(Type, capacity = 1024) { this.T = Type; this.a = new Type(Math.max(16, capacity)); this.n = 0; }
  reserve(extra) { const need = this.n + extra; if (need <= this.a.length) return; const b = new this.T(Math.max(need, Math.ceil(this.a.length * 1.6))); b.set(this.a.subarray(0, this.n)); this.a = b; }
  push(v) { if (this.n === this.a.length) this.reserve(1); this.a[this.n++] = v; }
  view() { return this.a.subarray(0, this.n); }
}

/** RBJ biquad, direct form II transposed, stateful across blocks. */
export class Biquad {
  constructor(type, f0, fs, Q = Math.SQRT1_2) {
    const w = 2 * Math.PI * Math.min(f0, fs * .49) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al;
    const b1 = type === 'lp' ? 1 - c : -(1 + c), b0 = type === 'lp' ? (1 - c) / 2 : (1 + c) / 2;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b0 / a0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0; this.z1 = this.z2 = 0;
  }
  process(x, y, n) {
    const { b0, b1, b2, a1, a2 } = this; let z1 = this.z1, z2 = this.z2;
    for (let i = 0; i < n; i++) { const v = x[i], o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[i] = o; }
    this.z1 = Math.abs(z1) < 1e-20 ? 0 : z1; this.z2 = Math.abs(z2) < 1e-20 ? 0 : z2;
  }
}

/** Integer decimator with a symmetric windowed-sinc FIR. Streaming; output sample i is centred on input sample i*M. */
export class Decimator {
  constructor(M, halfTaps = 8) {
    this.M = M; this.half = M === 1 ? 0 : halfTaps * M; const h = this.half;
    this.w = new Float32Array(h + 1); let s = 0;
    for (let i = 0; i <= h; i++) { const x = i * .92 / M, sinc = i ? Math.sin(Math.PI * x) / (Math.PI * x) : 1, win = .42 + .5 * Math.cos(Math.PI * i / (h + 1)) + .08 * Math.cos(2 * Math.PI * i / (h + 1)); this.w[i] = sinc * win; s += (i ? 2 : 1) * this.w[i]; }
    for (let i = 0; i <= h; i++) this.w[i] /= s;
    this.buf = new Float32Array(1 << 15); this.n = h; this.pos = h; // zero history so the first output is centred on sample 0
  }
  /** Appends decimated samples of x[from..to) to out (Float32Array, from outPos); returns the count written. */
  process(x, from, to, out, outPos) {
    const { M, half, w } = this; let o = outPos;
    if (M === 1) { for (let i = from; i < to; i++) out[o++] = x[i]; return o - outPos; }
    while (from < to) {
      const room = this.buf.length - this.n;
      if (room <= 0) { const keep = this.pos - half; this.buf.copyWithin(0, keep, this.n); this.n -= keep; this.pos = half; continue; }
      const k = Math.min(room, to - from); this.buf.set(x.subarray(from, from + k), this.n); this.n += k; from += k;
      const b = this.buf; let p = this.pos;
      for (const last = this.n - half; p < last; p += M) { let s = b[p] * w[0]; for (let i = 1; i <= half; i++) s += (b[p - i] + b[p + i]) * w[i]; out[o++] = s; }
      this.pos = p;
    }
    return o - outPos;
  }
}

export function percentile(arr, p, scratch) {
  const n = arr.length; if (!n) return 0;
  const a = scratch && scratch.length >= n ? scratch.subarray(0, n) : new Float32Array(n); a.set(arr); a.sort();
  const x = p * (n - 1), i = Math.floor(x); return i + 1 < n ? a[i] + (a[i + 1] - a[i]) * (x - i) : a[i];
}
export const median = (arr) => percentile(arr, .5);
/** Weighted median of values v with weights w (plain arrays). */
export function weightedMedian(v, w) { const ix = v.map((_, i) => i).sort((a, b) => v[a] - v[b]); let t = 0; for (const x of w) t += x; let c = 0; for (const i of ix) { c += w[i]; if (c >= t / 2) return v[i]; } return v.length ? v[ix.at(-1)] : 0; }
export const mean = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; };

/** Centred moving average, window 2r+1, edges shortened. */
export function boxBlur(x, r) {
  const n = x.length, y = new Float32Array(n); let s = 0, c = 0;
  for (let i = 0; i < Math.min(r, n); i++) { s += x[i]; c++; }
  for (let i = 0; i < n; i++) { if (i + r < n) { s += x[i + r]; c++; } if (i - r - 1 >= 0) { s -= x[i - r - 1]; c--; } y[i] = s / c; }
  return y;
}
/** Three box passes: a good Gaussian approximation in O(n). */
export const smooth = (x, r) => r < 1 ? Float32Array.from(x) : boxBlur(boxBlur(boxBlur(x, r), r), r);

/** Moving maximum over [i-r, i+r]. */
export function movingMax(x, r) {
  const n = x.length, y = new Float32Array(n), q = new Int32Array(n); let h = 0, t = 0;
  for (let i = 0; i < n + r; i++) { if (i < n) { while (t > h && x[q[t - 1]] <= x[i]) t--; q[t++] = i; } const c = i - r; if (c >= 0) { while (q[h] < c - r) h++; y[c] = x[q[h]]; } }
  return y;
}
/** Block percentile interpolated linearly: a cheap running median for adaptive thresholds. */
export function slowPercentile(x, block, p) {
  const n = x.length, y = new Float32Array(n), m = Math.max(1, Math.round(n / block)), c = new Float32Array(m), sc = new Float32Array(block * 3 + 8);
  for (let j = 0; j < m; j++) { const a = Math.max(0, Math.floor((j - .5) * block)), b = Math.min(n, Math.ceil((j + 1.5) * block)); c[j] = percentile(x.subarray(a, b), p, sc); }
  for (let i = 0; i < n; i++) { const f = i / block - .5, j = Math.max(0, Math.min(m - 1, Math.floor(f))), k = Math.min(m - 1, j + 1), t = Math.max(0, Math.min(1, f - j)); y[i] = c[j] + (c[k] - c[j]) * t; }
  return y;
}
/** Linear interpolation into a typed array at fractional index. */
export const at = (x, f) => { if (f <= 0) return x[0] || 0; const i = Math.floor(f); if (i >= x.length - 1) return x[x.length - 1] || 0; return x[i] + (x[i + 1] - x[i]) * (f - i); };
/** Index of first element >= v in a sorted array; key optional. */
export function lowerBound(arr, v, key) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((key ? key(arr[m]) : arr[m]) < v) lo = m + 1; else hi = m; } return lo; }
export const hz2midi = (f) => 69 + 12 * Math.log2(f / 440);
export const midi2hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const clampInt = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x;
/** Index of the last element <= x, -1 if none. */
export function bisectL(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo - 1; }
