/** Complex FFT, radix 2, in place, for the fallback without a GPU. */
export function makeFFT(n) {
  const L = Math.log2(n), rev = new Uint32Array(n), c = new Float64Array(n / 2), s = new Float64Array(n / 2); for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < L; b++) if (i >> b & 1) r |= 1 << (L - 1 - b); rev[i] = r; } for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / n); s[i] = Math.sin(2 * Math.PI * i / n); }
  /** sign -1 forward, 1 back (unscaled) */
  return (re, im, sign) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let h = 1; h < n; h *= 2) { const st = n / 2 / h; for (let b = 0; b < n; b += 2 * h) for (let k = 0, w = 0; k < h; k++, w += st) { const i = b + k, j = i + h, wr = c[w], wi = sign * s[w], x = re[j] * wr - im[j] * wi, y = re[j] * wi + im[j] * wr; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } }
  };
}
