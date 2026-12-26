/**
 * Power spectrum of a real signal, power-of-two N. Radix-4 on the half-length complex signal, about twice as fast as core/fft.js,
 * which matters because a song needs ~80,000 transforms. Writes |X[k]|^2 (or magnitude) for k = 0..kMax.
 */
export class PowerFFT {
  constructor(N) {
    this.N = N; const h = this.h = N / 2; this.bits = Math.log2(h);
    this.a = new Float64Array(h); this.b = new Float64Array(h);
    // digit reversal for a (2?)·4·4·… decimation in time
    const radices = []; let left = this.bits; if (left % 2) { radices.push(2); left--; } while (left > 0) { radices.push(4); left -= 2; }
    this.radices = radices; const rev = this.rev = new Uint32Array(h);
    for (let i = 0; i < h; i++) { let x = i, r = 0, size = h; for (let s = radices.length - 1; s >= 0; s--) { const q = radices[s]; size /= q; r += (x % q) * size; x = Math.floor(x / q); } rev[r] = i; }
    this.tw = []; let len = 1;
    for (const q of radices) { if (q === 4) { const t = new Float64Array(len * 6); for (let j = 0; j < len; j++) for (let m = 1; m < 4; m++) { const ph = -2 * Math.PI * j * m / (len * 4); t[j * 6 + (m - 1) * 2] = Math.cos(ph); t[j * 6 + (m - 1) * 2 + 1] = Math.sin(ph); } this.tw.push(t); } else this.tw.push(null); len *= q; }
    this.c = new Float64Array(h / 2 + 1); this.s = new Float64Array(h / 2 + 1); for (let k = 0; k <= h / 2; k++) { this.c[k] = Math.cos(Math.PI * k / h); this.s[k] = Math.sin(Math.PI * k / h); }
  }
  /** x (Float32Array) read from offset o, multiplied by win. out needs N/2+1 entries. */
  power(x, o, win, out) {
    const { h, a, b, rev, radices, tw, c, s } = this;
    for (let i = 0; i < h; i++) { const j = rev[i] * 2; a[i] = x[o + j] * win[j]; b[i] = x[o + j + 1] * win[j + 1]; }
    let len = 1;
    for (let st = 0; st < radices.length; st++) {
      if (radices[st] === 2) { for (let i = 0; i < h; i += 2) { const r = a[i + 1], m = b[i + 1]; a[i + 1] = a[i] - r; b[i + 1] = b[i] - m; a[i] += r; b[i] += m; } len = 2; continue; }
      const t = tw[st], L4 = len * 4;
      for (let j = 0, q = 0; j < len; j++, q += 6) {
        const c1 = t[q], s1 = t[q + 1], c2 = t[q + 2], s2 = t[q + 3], c3 = t[q + 4], s3 = t[q + 5];
        for (let i0 = j; i0 < h; i0 += L4) {
          const i1 = i0 + len, i2 = i1 + len, i3 = i2 + len;
          const r1 = a[i1] * c1 - b[i1] * s1, m1 = a[i1] * s1 + b[i1] * c1, r2 = a[i2] * c2 - b[i2] * s2, m2 = a[i2] * s2 + b[i2] * c2, r3 = a[i3] * c3 - b[i3] * s3, m3 = a[i3] * s3 + b[i3] * c3;
          const r0 = a[i0], m0 = b[i0], u = r0 + r2, v = m0 + m2, w = r0 - r2, z = m0 - m2, e = r1 + r3, f = m1 + m3, g = m1 - m3, k = r3 - r1;
          a[i0] = u + e; b[i0] = v + f; a[i1] = w + g; b[i1] = z + k; a[i2] = u - e; b[i2] = v - f; a[i3] = w - g; b[i3] = z - k;
        }
      }
      len = L4;
    }
    out[0] = (a[0] + b[0]) ** 2; out[h] = (a[0] - b[0]) ** 2;
    for (let k = 1, m = h - 1; k <= m; k++, m--) {
      const er = (a[k] + a[m]) * .5, ei = (b[k] - b[m]) * .5, or = (b[k] + b[m]) * .5, oi = (a[m] - a[k]) * .5, tr = or * c[k] + oi * s[k], ti = oi * c[k] - or * s[k];
      const x1 = er + tr, y1 = ei + ti, x2 = er - tr, y2 = ti - ei; out[k] = x1 * x1 + y1 * y1; out[m] = x2 * x2 + y2 * y2;
    }
    return out;
  }
}
