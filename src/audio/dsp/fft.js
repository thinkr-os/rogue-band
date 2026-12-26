/** In-place complex FFT, radix-4 with a radix-2 first stage when log2(n) is odd. No allocation per call. */
export class CFFT {
  constructor(n) {
    this.n = n;
    const bits = Math.round(Math.log2(n)); this.odd = bits & 1;
    this.cos = new Float64Array(n); this.sin = new Float64Array(n);
    for (let i = 0; i < n; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = Math.sin(2 * Math.PI * i / n); }
    const sw = []; for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); if (r > i) sw.push(i, r); }
    this.swaps = new Uint32Array(sw);
  }
  forward(re, im) {
    const { n, cos, sin, swaps } = this;
    for (let k = 0; k < swaps.length; k += 2) { const i = swaps[k], j = swaps[k + 1]; let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    let m = 1;
    if (this.odd) { for (let i = 0; i < n; i += 2) { const ar = re[i], ai = im[i], br = re[i + 1], bi = im[i + 1]; re[i] = ar + br; im[i] = ai + bi; re[i + 1] = ar - br; im[i + 1] = ai - bi; } m = 2; }
    for (; m < n; m <<= 2) {
      const st = n / (4 * m);
      for (let j = 0; j < m; j++) {
        const w1r = cos[j * st], w1i = sin[j * st], w2r = cos[2 * j * st], w2i = sin[2 * j * st], w3r = cos[3 * j * st], w3i = sin[3 * j * st];
        for (let p = j; p < n; p += 4 * m) {
          const q = p + m, s = q + m, u = s + m;
          const ar = re[p], ai = im[p], xr = re[q], xi = im[q], yr = re[s], yi = im[s], zr = re[u], zi = im[u];
          const br = xr * w2r + xi * w2i, bi = xi * w2r - xr * w2i, cr = yr * w1r + yi * w1i, ci = yi * w1r - yr * w1i, dr = zr * w3r + zi * w3i, di = zi * w3r - zr * w3i;
          const er = ar + br, ei = ai + bi, fr = ar - br, fi = ai - bi, gr = cr + dr, gi = ci + di, hr = cr - dr, hi = ci - di;
          re[p] = er + gr; im[p] = ei + gi; re[s] = er - gr; im[s] = ei - gi;
          re[q] = fr + hi; im[q] = fi - hr; re[u] = fr - hi; im[u] = fi + hr;
        }
      }
    }
  }
  /** Unscaled inverse: divide by n yourself (usually folded into the window). */
  inverse(re, im) { this.forward(im, re); }
}
