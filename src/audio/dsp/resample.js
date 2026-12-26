const gcd = (a, b) => b ? gcd(b, a % b) : a;
const bessel0 = (x) => { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < s * 1e-12) break; } return s; };
/** Rational polyphase resampler addressed by absolute sample index, so any range can be produced on its own and ranges join seamlessly. */
export class Resampler {
  constructor(from, to, { zeros = 26, beta = 8, rolloff = .94 } = {}) {
    const g = gcd(from, to); this.L = to / g; this.M = from / g; this.unity = from === to;
    const lp = Math.min(1, to / from), half = Math.ceil(zeros / lp); this.half = half; this.taps = 2 * half;
    if (this.unity) return;
    const phases = this.phases = Math.min(this.L, 1024), fc = lp * rolloff, h = this.h = new Float32Array(phases * this.taps);
    for (let p = 0; p < phases; p++) {
      let sum = 0;
      for (let i = 0; i < this.taps; i++) {
        const x = i - half + 1 - p / phases, a = Math.PI * x * fc, w = Math.abs(x) >= half ? 0 : bessel0(beta * Math.sqrt(1 - (x / half) ** 2)) / bessel0(beta);
        sum += h[p * this.taps + i] = (x === 0 ? 1 : Math.sin(a) / a) * w * fc;
      }
      for (let i = 0; i < this.taps; i++) h[p * this.taps + i] /= sum;
    }
  }
  /** Source range [from, to) needed for output samples [start, start+n). */
  need(start, n) { return this.unity ? [start, start + n] : [Math.floor(start * this.M / this.L) - this.half + 1, Math.floor((start + n - 1) * this.M / this.L) + this.half + 1]; }
  /** src[0] is absolute source sample srcStart; samples outside src read as silence. */
  run(src, srcStart, out, start, n) {
    if (this.unity) { for (let i = 0; i < n; i++) out[i] = src[start + i - srcStart] ?? 0; return out; }
    const { L, M, half, taps, h, phases } = this, len = src.length;
    for (let i = 0; i < n; i++) {
      const num = (start + i) * M, q = Math.floor(num / L), r = num - q * L, p = phases === L ? r : Math.min(phases - 1, Math.round(r / L * phases));
      let o = q - half + 1 - srcStart, a = p * taps, s = 0; const e = a + taps;
      if (o >= 0 && o + taps <= len) for (; a < e; a++, o++) s += h[a] * src[o];
      else for (; a < e; a++, o++) if (o >= 0 && o < len) s += h[a] * src[o];
      out[i] = s;
    }
    return out;
  }
}
