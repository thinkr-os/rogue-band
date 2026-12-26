import { CFFT } from '../../../audio/dsp/fft.js';
const N = 8192, LAG = 5600;
/**
 * How long after the audio thread played a sound the microphone brings it back, in samples at 16 kHz: speaker buffer, air and microphone buffer together,
 * up to 0.7 s for wireless speakers. Cross-correlation with flattened spectrum, at 8 kHz, averaged while music plays. Bleed 30 dB under the voice is enough.
 */
export class DelayFinder {
  constructor() { this.fft = new CFFT(N); for (const k of ['ref', 'mic', 'ar', 'ai', 'Sr', 'Si']) this[k] = new Float32Array(N); this.reset(); }
  reset() { this.ref.fill(0); this.mic.fill(0); this.Sr.fill(0); this.Si.fill(0); this.w = 0; this.n = 0; this.wait = 0; this.delay = NaN; this.sure = 0; this.last = NaN; this.same = 0; }
  /** ref, mic: one hop at 16 kHz. Returns true when there is a new estimate in delay / sure. */
  push(ref, mic) {
    const h = ref.length / 2, m = N - 1; let e = 0; for (let i = 0; i < h; i++) { const a = (ref[2 * i] + ref[2 * i + 1]) * .5; this.ref[this.w & m] = a; this.mic[this.w & m] = (mic[2 * i] + mic[2 * i + 1]) * .5; e += a * a; this.w++; }
    this.n += e / h > 1e-8 ? 1 : 0; if (++this.wait < 32 || this.n < 40) return false; this.wait = 0; this.#look(); return true;
  }
  #look() {
    // the newest 0.33 s of the microphone against the last second of the speakers, and circular wrap kept out by the zeros
    const { ar, ai, Sr, Si, fft, ref, mic, w } = this, m = N - 1, take = N - LAG; for (let i = 0; i < N; i++) { const j = (w + i) & m; ar[i] = ref[j]; ai[i] = i >= N - take ? mic[j] : 0; }
    fft.forward(ar, ai);
    for (let k = 1; k < N / 2; k++) {
      const j = N - k, xr = (ar[k] + ar[j]) * .5, xi = (ai[k] - ai[j]) * .5, dr = (ai[k] + ai[j]) * .5, di = (ar[j] - ar[k]) * .5; let c = dr * xr + di * xi, s = di * xr - dr * xi; const g = 1 / (Math.sqrt(c * c + s * s) + 1e-12);
      Sr[k] = Sr[k] * .86 + c * g * .14; Si[k] = Si[k] * .86 + s * g * .14;
    }
    const lo = Math.round(120 * N / 8000), hi = Math.round(3600 * N / 8000); ar.fill(0); ai.fill(0); for (let k = lo; k < hi; k++) { ar[k] = Sr[k]; ai[k] = Si[k]; } fft.inverse(ar, ai);
    let pk = 0, at = 0, sum = 0; for (let i = 0; i < LAG; i++) { const v = Math.hypot(ar[i], ai[i]); sum += v; if (v > pk) { pk = v; at = i; } }
    this.sure = pk / (sum / LAG + 1e-12); const d = at * 2; this.same = Math.abs(d - this.last) <= 24 ? this.same + 1 : 0; this.last = d; this.found = this.sure > 9 || (this.sure > 6.5 && this.same >= 2); if (this.found) this.delay = d;
  }
}
