import { SR } from './constants.js';
const LOOK = 88, TP = 8, DEL = LOOK + TP, RING = 256, MASK = 255;
/** Delay this stage adds; the song clock subtracts it. */
export const LIMITER_DELAY = DEL;
/** Stereo-linked look-ahead peak limiter with 4x inter-sample detection. Below the ceiling it is a pure delay. */
export class Limiter {
  constructor(ceiling = .89) {
    this.ceil = ceiling; this.x = new Float32Array(RING); this.y = new Float32Array(RING); this.g = new Float32Array(RING).fill(1); this.s = new Float32Array(RING).fill(1);
    this.w = 0; this.sum = LOOK; this.fast = this.slow = 1; this.dq = new Int32Array(RING); this.h = 0; this.t = 0; this.reduction = 1; this.busy = 0;
    this.fir = new Float32Array(3 * 2 * TP); for (let p = 0; p < 3; p++) for (let i = 0; i < 2 * TP; i++) { const u = i - TP + 1 - (p + 1) / 4, a = Math.PI * u; this.fir[p * 2 * TP + i] = Math.sin(a) / a * (.5 + .5 * Math.cos(Math.PI * u / TP)); }
    this.rf = 1 - Math.exp(-1 / (.07 * SR)); this.rs = 1 - Math.exp(-1 / (.45 * SR)); this.as = 1 - Math.exp(-1 / (.05 * SR));
  }
  process(inL, inR, outL, outR, n) {
    const { x, y, g, s, dq, fir, ceil } = this; let low = 1, pk = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(inL[i]), b = Math.abs(inR[i]); if (a > pk) pk = a; if (b > pk) pk = b; }
    if (pk > ceil * .6) this.busy = 2 * RING; const tp = this.busy > 0; this.busy -= n;
    for (let i = 0; i < n; i++) {
      const w = this.w; x[w & MASK] = inL[i]; y[w & MASK] = inR[i]; const c = w - TP; let p = 0, req = 1; // c: the sample whose neighbourhood is now complete
      if (tp) {
        p = Math.max(Math.abs(x[c & MASK]), Math.abs(y[c & MASK]));
        if (p > ceil * .5) for (let q = 0; q < 3; q++) { let a = 0, b = 0; for (let k = 0, o = c - TP + 1, z = q * 2 * TP; k < 2 * TP; k++) { const v = fir[z + k], j = (o + k) & MASK; a += x[j] * v; b += y[j] * v; } p = Math.max(p, Math.abs(a), Math.abs(b)); }
        if (p > ceil) req = ceil / p;
      }
      g[c & MASK] = req;
      while (this.t > this.h && g[dq[(this.t - 1) & MASK] & MASK] >= req) this.t--; dq[this.t++ & MASK] = c; while (dq[this.h & MASK] < c - LOOK) this.h++;
      const m = g[dq[this.h & MASK] & MASK];
      // sustained overload leans on the slow stage, isolated peaks recover quickly
      this.fast = Math.min(m, this.fast + (1 - this.fast) * this.rf); this.slow += (this.fast < this.slow ? this.as : this.rs) * (this.fast - this.slow);
      if (this.fast > .9999) this.fast = 1; if (this.slow > .9999) this.slow = 1;
      const v = Math.fround(Math.min(this.fast, this.slow)); this.sum += v - s[(w - LOOK) & MASK]; s[w & MASK] = v;
      let gain = this.sum / LOOK; if (gain > .99999) gain = 1; if (gain < low) low = gain;
      const d = (w - DEL) & MASK; outL[i] = x[d] * gain; outR[i] = y[d] * gain; this.w++;
    }
    this.reduction = low; return low;
  }
}
