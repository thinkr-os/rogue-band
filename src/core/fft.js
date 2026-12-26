/** Real-input FFT for power-of-two N. Works in window, worker and AudioWorklet. No allocation per call. */
export class RFFT {
  constructor(n) {
    this.n = n; this.bins = n / 2 + 1; const h = this.h = n / 2;
    this.cos = new Float32Array(h / 2 + 1); this.sin = new Float32Array(h / 2 + 1);
    for (let i = 0; i <= h / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / h); this.sin[i] = Math.sin(2 * Math.PI * i / h); }
    this.tc = new Float32Array(h + 1); this.ts = new Float32Array(h + 1);
    for (let i = 0; i <= h; i++) { this.tc[i] = Math.cos(Math.PI * i / h); this.ts[i] = Math.sin(Math.PI * i / h); }
    this.rev = new Uint32Array(h); const bits = Math.log2(h); for (let i = 0; i < h; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.re = new Float32Array(h); this.im = new Float32Array(h);
  }
  /** x: length n (already windowed). outRe/outIm: length n/2+1. */
  forward(x, outRe, outIm) {
    const { h, rev, re, im, cos, sin } = this;
    for (let i = 0; i < h; i++) { const j = rev[i]; re[j] = x[2 * i]; im[j] = x[2 * i + 1]; }
    for (let size = 2; size <= h; size <<= 1) {
      const half = size >> 1, step = h / size;
      for (let i = 0; i < h; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const c = k <= h / 2 ? cos[k] : -cos[h - k], s = k <= h / 2 ? sin[k] : sin[h - k];
        const a = i + j, b = a + half, tr = re[b] * c + im[b] * s, ti = im[b] * c - re[b] * s;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    for (let k = 0; k <= h; k++) {
      const a = k % h, b = (h - k) % h;
      const er = (re[a] + re[b]) * .5, ei = (im[a] - im[b]) * .5, or = (im[a] + im[b]) * .5, oi = (re[b] - re[a]) * .5;
      const c = this.tc[k], s = this.ts[k];
      outRe[k] = er + or * c + oi * s; outIm[k] = ei + oi * c - or * s;
    }
  }
  /** Magnitude spectrum into out (n/2+1). */
  magnitude(x, out) { this._r ??= new Float32Array(this.bins); this._i ??= new Float32Array(this.bins); this.forward(x, this._r, this._i); for (let k = 0; k < this.bins; k++) out[k] = Math.hypot(this._r[k], this._i[k]); return out; }
}
export function hann(n) { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = .5 - .5 * Math.cos(2 * Math.PI * i / n); return w; }
