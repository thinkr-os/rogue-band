import { Decimator } from '../../analysis/dsp.js';
import { PowerFFT } from '../../analysis/fastfft.js';
import { hann } from '../../core/fft.js';

/**
 * What the drum ears look at: 100 frames a second, a long window (46 ms) for the lows and a short one (23 ms) for the highs, 56 bands in all.
 * The band layout is fixed in Hz, so any sample rate from 16 kHz up gives the same picture. tools/drums/charts/front.py is the same thing in
 * Python and test/drums-chart.test.mjs compares the two: change both or neither, and retrain.
 */
export const FPS = 100, MIN_RATE = 15000;
const LOW = (() => { const f = []; for (let i = 0; i < 9; i++) f.push(35 + 22 * i); while (f.at(-1) * 2 ** (1 / 7) < 1500) f.push(f.at(-1) * 2 ** (1 / 7)); return f; })();
const HIGH = (() => { const f = [1050]; while (f.length < 56 - LOW.length) f.push(f.at(-1) * (10400 / 1050) ** (1 / (55 - LOW.length))); return f; })();
export const BANDS = LOW.length + HIGH.length, LOWS = LOW.length, CENTRES = [...LOW, ...HIGH];

/** Triangles around each centre, at least one bin wide, unit sum. */
function bank(centres, fs, N) {
  const bin = fs / N, top = N / 2; return centres.map((c, i) => {
    const up = Math.max(bin, (centres[i + 1] ?? c + (c - centres[i - 1])) - c), dn = Math.max(bin, c - (centres[i - 1] ?? c - up)), lo = Math.max(1, Math.ceil((c - dn) / bin)), hi = Math.min(top, Math.floor((c + up) / bin)), w = []; let s = 0;
    for (let k = lo; k <= hi; k++) { const f = k * bin, v = Math.max(0, f < c ? 1 - (c - f) / dn : 1 - (f - c) / up); w.push(v); s += v; } return { lo, w: Float32Array.from(w, v => s ? v * (up + dn) / (2 * bin) / s : 0) };
  });
}

/** Streaming: push any amount of mono audio, frames come out as soon as they are complete. The PCM itself is not kept. */
export class DrumFront {
  /** onFrame(Float32Array(BANDS), index) gets log10(1 + 1000 * amplitude) per band. gain may be changed while running. */
  constructor({ sampleRate, gain = 1, onFrame }) {
    if (!(sampleRate >= MIN_RATE)) throw new Error('drums: sample rate too low: ' + sampleRate);
    const M = Math.max(1, Math.floor(sampleRate / 22050 + 1e-6)), fs = this.fs = sampleRate / M; this.rate = sampleRate; this.gain = gain; this.onFrame = onFrame; this.dec = new Decimator(M); this.M = M;
    const N = this.N = 1 << Math.round(Math.log2(fs * .0445)), n = this.n = N / 2; this.fft = new PowerFFT(N); this.fft2 = new PowerFFT(n);
    const unit = (w) => { let s = 0; for (const v of w) s += v; return w.map(v => v * 2 / s); }; this.win = unit(hann(N)); this.win2 = unit(hann(n));
    this.low = bank(LOW, fs, N); this.high = bank(HIGH, fs, n); this.pw = new Float32Array(N / 2 + 1); this.pw2 = new Float32Array(n / 2 + 1);
    this.buf = new Float32Array(1 << 15); this.have = N / 2; this.base = -N / 2; this.frame = 0; this.out = new Float32Array(BANDS); this.m = new Float32Array(4096); this.d = new Float32Array(4200);
  }
  push(l, r = null, from = 0, to = l.length) {
    const { m, d, dec } = this; for (let i = from; i < to; i += 4096) {
      const n = Math.min(4096, to - i), g = r ? this.gain * .5 : this.gain; if (r) for (let j = 0; j < n; j++) m[j] = (l[i + j] + r[i + j]) * g; else for (let j = 0; j < n; j++) m[j] = l[i + j] * g; for (let j = 0; j < n; j++) if (!(m[j] < 16 && m[j] > -16)) m[j] = 0;
      const k = dec.process(m, 0, n, d, 0); if (this.have + k > this.buf.length) { const keep = Math.max(0, Math.round(this.frame * this.fs / FPS) - this.N / 2 - this.base); this.buf.copyWithin(0, keep, this.have); this.have -= keep; this.base += keep; } this.buf.set(d.subarray(0, k), this.have); this.have += k; this.#frames();
    }
  }
  /** Lets the last frames out. */
  finish() { const z = new Float32Array(4096); for (let n = Math.ceil((this.N + 40) * this.M); n > 0; n -= 4096) this.push(z); }
  #frames() {
    const { buf, N, n, pw, pw2, out, low, high } = this;
    for (; ;) {
      const c = Math.round(this.frame * this.fs / FPS) - this.base; if (c + N / 2 > this.have) return; this.fft.power(buf, c - N / 2, this.win, pw); this.fft2.power(buf, c - n / 2, this.win2, pw2);
      for (let b = 0; b < BANDS; b++) { const { lo, w } = b < LOWS ? low[b] : high[b - LOWS], p = b < LOWS ? pw : pw2; let e = 0; for (let k = 0; k < w.length; k++) e += p[lo + k] * w[k]; out[b] = Math.log10(1 + 1000 * Math.sqrt(e)); } this.onFrame(out, this.frame++);
    }
  }
}
