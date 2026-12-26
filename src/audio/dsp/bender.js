import { SR } from './constants.js';
const RING = 8192, MASK = RING - 1, MAX_LAG = 2200, FADE = 320;
/**
 * Whammy: bends the lead line down and wobbles it while the bar is held. A read tap falls behind the write head (that is the bend)
 * and hops forward to a waveform-matched spot when it lags too far, so vocals and synths bend without a warble at the grain rate.
 */
export class Bender {
  /** stereo: bends both channels with one tap, so the instrument keeps its place. */
  constructor(stereo = false) { this.x = new Float32Array(RING); this.xr = stereo ? new Float32Array(RING) : null; this.reset(); }
  reset() { this.x.fill(0); this.xr?.fill(0); this.d1 = this.d2 = 0; this.w = 0; this.lag = this.old = 2; this.fade = 0; this.v = 0; this.target = 0; this.wet = 0; this.ph = 0; this.b1 = this.b2 = 0; }
  #tap(lag, x = this.x) {
    const p = this.w - lag, i = Math.floor(p), f = p - i, a = x[(i - 1) & MASK], b = x[i & MASK], c = x[(i + 1) & MASK], d = x[(i + 2) & MASK];
    return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  #hop() {
    const x = this.x, from = Math.floor(this.w - this.lag); let best = -Infinity, at = 64;
    for (let lag = 40; lag < 1100; lag += 3) {
      const o = this.w - lag; let c = 0, e = 1e-9;
      for (let i = -480; i < 32; i += 7) { const a = x[(from + i) & MASK], b = x[(o + i) & MASK]; c += a * b; e += b * b; }
      const s = c / Math.sqrt(e); if (s > best) { best = s; at = lag; }
    }
    this.old = this.lag; this.lag = at + (this.w - this.lag - from); this.fade = FADE;
  }
  /** Reads n samples of `src` (dry lead), returns the bent line in `out` and its wet share per sample in `mix`. srcR, outR: second channel. */
  run(src, out, mix, n, srcR = null, outR = null) {
    const x = this.x, xr = srcR && this.xr;
    for (let i = 0; i < n; i++) {
      x[this.w & MASK] = src[i]; if (xr) xr[this.w & MASK] = srcR[i]; this.v += (this.target - this.v) * .0016; const v = this.v;
      const want = this.target > .015; if (want && this.wet === 0) { this.lag = this.old = 3; this.fade = 0; }
      if (!want && v < .004) { this.wet = Math.max(0, this.wet - 1 / 480); } else if (want || this.wet > 0) this.wet = Math.min(1, this.wet + 1 / 240);
      if (this.wet > 0) {
        this.ph += 5.6 / SR; if (this.ph > 1) this.ph -= 1;
        const semis = v * (1.9 + .55 * (1 - Math.cos(2 * Math.PI * this.ph)) * .5 * 1.6), slip = 1 - Math.exp(-semis * .0577622650);
        this.lag += slip; if (this.fade > 0) this.old += slip; if (this.lag > MAX_LAG && this.fade === 0) this.#hop();
        let y = this.#tap(this.lag), z = xr ? this.#tap(this.lag, xr) : 0; if (this.fade > 0) { const g = this.fade / FADE, s = g * g * (3 - 2 * g); y += (this.#tap(this.old) - y) * s; if (xr) z += (this.#tap(this.old, xr) - z) * s; this.fade--; }
        // vowel-ish resonance that opens with the bar
        const f = 2 * Math.sin(Math.PI * (420 + 1500 * v) / SR); this.b1 += f * this.b2; const h = y - this.b1 - .38 * this.b2; this.b2 += f * h; y = y * (1 - .25 * v) + this.b2 * .55 * v;
        out[i] = y; if (xr) { this.d1 += f * this.d2; const h = z - this.d1 - .38 * this.d2; this.d2 += f * h; outR[i] = z * (1 - .25 * v) + this.d2 * .55 * v; }
      } else { out[i] = 0; if (xr) outR[i] = 0; }
      mix[i] = this.wet; this.w++;
    }
    if (this.w > 1e9) this.w = this.w & MASK;
  }
}
/** Octave-up of the lead for the Villainy shimmer: two half-overlapped grains read at double speed. Its grain tremor disappears in the reverb it feeds. */
export class OctaveUp {
  constructor() { this.x = new Float32Array(RING); this.w = 0; this.p = 0; }
  run(src, out, n) {
    const G = 2400, x = this.x; for (let i = 0; i < n; i++) {
      x[this.w & MASK] = src[i]; this.p = (this.p + 1) % G; let y = 0;
      for (let k = 0; k < 2; k++) { const q = (this.p + k * G / 2) % G, lag = G - q; y += x[(this.w - lag) & MASK] * (.5 - .5 * Math.cos(2 * Math.PI * q / G)); }
      out[i] = y; this.w++;
    }
  }
}
