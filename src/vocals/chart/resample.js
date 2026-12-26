import { Grow } from '../../analysis/dsp.js';
/** Everything downstream (pitch, consonants, the word recogniser) listens at this rate. */
export const RATE = 16000;
const gcd = (a, b) => b ? gcd(b, a % b) : a;

/** Streaming resampler to 16 kHz mono with a windowed sinc. Output sample i sits exactly at i / 16000 s: no delay to make up for later. */
export class ToRate {
  constructor(rate, seconds = 60) {
    this.rate = rate; const r = Math.round(rate), g = gcd(r, RATE); this.up = RATE / g; this.down = r / g; if (this.up > 640) { this.up = 512; this.down = r / RATE * 512; } // odd rates: a fine table is close enough
    const cut = Math.min(1, RATE / r) * .94, half = this.half = Math.ceil(10 / Math.min(1, RATE / r)), P = this.up, T = this.taps = half * 2; this.w = new Float32Array(P * T);
    for (let p = 0; p < P; p++) { let s = 0; for (let i = 0; i < T; i++) { const x = i - half + 1 - p / P, u = x / half, a = Math.PI * x * cut, v = Math.abs(u) >= 1 ? 0 : (a ? Math.sin(a) / a : 1) * (.42 + .5 * Math.cos(Math.PI * u) + .08 * Math.cos(2 * Math.PI * u)); this.w[p * T + i] = v; s += v; } for (let i = 0; i < T; i++) this.w[p * T + i] /= s; }
    this.out = new Grow(Float32Array, Math.ceil(seconds * RATE) + 64); this.hist = new Float32Array(half); this.at = 0; this.seen = 0; // hist: the last samples of the previous piece; at: output index
  }
  push(x) {
    const { half, taps, up, down, w } = this, b = new Float32Array(this.hist.length + x.length); b.set(this.hist); b.set(x, this.hist.length); const base = this.seen - this.hist.length; this.seen += x.length; // b[i] is input sample base + i
    const n = Math.max(0, Math.ceil((this.seen - half) * up / down) - this.at); this.out.reserve(n + 1); const o = this.out.a; let k = this.out.n, at = this.at;
    for (; ; at++) { const f = at * down / up, i = Math.floor(f + 1e-9), p = Math.min(up - 1, Math.round((f - i) * up)); if (i + half >= this.seen) break; let s = 0; const from = i - half + 1 - base, wo = p * taps; for (let j = 0; j < taps; j++) { const q = from + j; if (q >= 0) s += b[q] * w[wo + j]; } o[k++] = s; }
    this.out.n = k; this.at = at; const keep = Math.min(b.length, taps + 2); this.hist = b.slice(b.length - keep);
  }
  finish() { this.push(new Float32Array(this.half + 1)); this.out.n = Math.min(this.out.n, Math.round((this.seen - this.half - 1) * RATE / this.rate)); return this.out.view(); }
}
export function toRate(channels, rate) { const r = new ToRate(rate, channels[0].length / rate), n = channels[0].length, S = 1 << 18; for (let i = 0; i < n; i += S) r.push(downmix(channels, i, Math.min(n, i + S))); return r.finish(); }
/** Mean of the channels over [from, to). */
export function downmix(ch, from, to) { const o = new Float32Array(to - from), a = ch[0], b = ch[1]; if (b && b !== a) for (let i = from, k = 0; i < to; i++, k++) o[k] = (a[i] + b[i]) * .5; else for (let i = from, k = 0; i < to; i++, k++) o[k] = a[i]; return o; }
