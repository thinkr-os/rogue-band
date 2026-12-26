import { DECIMATE as M } from './constants.js';
const TAPS = 60;
const H = (() => { const h = new Float32Array(TAPS); let s = 0; for (let i = 0; i < TAPS; i++) { const x = i - (TAPS - 1) / 2, a = Math.PI * x * 2 * 7100 / 48000; s += h[i] = Math.sin(a) / a * (.42 - .5 * Math.cos(2 * Math.PI * (i + .5) / TAPS) + .08 * Math.cos(4 * Math.PI * (i + .5) / TAPS)); } return h.map(v => v / s); })();
/** 48 kHz to 16 kHz. Adds 0.6 ms. */
export class Decimator {
  constructor() { this.x = new Float32Array(TAPS + 384); }
  /** n input samples (a multiple of 3, at most 384) → n/3 output samples */
  run(src, n, out) { const x = this.x; x.copyWithin(0, n, n + TAPS); x.set(src.length === n ? src : src.subarray(0, n), TAPS); for (let o = 0, j = 0; j < n; j += M, o++) { let s = 0; for (let k = 0, p = j + M; k < TAPS; k++, p++) s += x[p] * H[k]; out[o] = s; } return out; }
}
export const DECIMATE_DELAY = (TAPS - 1) / 2 / 48000;
