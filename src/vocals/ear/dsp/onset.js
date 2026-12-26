import { CFFT } from '../../../audio/dsp/fft.js';
import { FS, HOP } from './constants.js';
const N = 256, H = 8, HZ = [150, 300, 480, 700, 1000, 1400, 1950, 2700, 3700, 5000, 6800], EDGES = HZ.map(f => Math.round(f * N / FS));
export const ONSET_BANDS = 10, ONSET_HZ = Array.from({ length: ONSET_BANDS }, (_, j) => Math.sqrt(HZ[j] * HZ[j + 1]));
/** How a syllable is told from everything else, searched over synthetic singing and rap and real speech (CMU ARCTIC), alone and under music. lo..hi: hops back that a rise is measured against. */
export const ONSET = { sub: .5, soft: .7, mem: .01, dec: .999, lo: 3, hi: 4, cap: 3.5, th: 4.2, k: .5, over: -6, top: 26, tilt: .9, gap: 9, wait: 3, keep: .45, heard: 1, slack: 5 };
/**
 * Where syllables start: a rise of energy across the speech bands, in a 16 ms window on the newest sound. A single "s" or a breath only moves the top bands and counts little;
 * the vowel after it moves the middle, and that is the beat a listener hears. A rise is measured against the loudest of the 24 to 32 ms before it, so the
 * pulses of a deep or growling voice are not syllables; no band counts for more than an elevenfold rise, so one instrument that slips through is not one either.
 *
 * A knock rises like a syllable but is gone 20 ms later: a rise counts only when `keep` of it still stands `wait` hops on, and when a voice is heard within `slack` hops.
 * So the answer comes a few hops after the peak; `ago` says how many.
 */
export class Onsets {
  constructor(o) {
    const f = (n) => new Float32Array(n), q = this.o = { ...ONSET, ...o }; this.fft = new CFFT(N); this.re = f(N); this.im = f(N); this.x = f(N); this.y = f(N); this.w = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * (i + .5) / N)); this.p = Array.from({ length: H }, () => f(ONSET_BANDS)); this.f = f(ONSET_BANDS).fill(1e-9);
    this.weight = [.8, 1.1, 1.3, 1.3, 1.2, 1.1, .9, .7, .5, .4].map((v, j) => v * (j < 5 ? 1 : 1 - q.tilt)); this.t = 0; this.hist = f(50); this.d1 = this.d2 = 0; this.over = this.o1 = this.below = this.b1 = -99; this.top = -99; this.since = 99; this.value = 0; this.base = f(ONSET_BANDS); this.b2 = f(ONSET_BANDS); this.base1 = f(ONSET_BANDS); this.hung = 0; this.age = 0; this.ago = 0; this.kept = 0; this.peak = 0; this.from = f(ONSET_BANDS);
  }
  /** e: newest hop, y: the music that was taken out of it. noise[j]: power of the room in a band, left[j]: how much of the music in y is still in e. Returns 0, or the strength 0..1 of a syllable that has just started. */
  step(e, y, noise, left, voiced = true) {
    const { re, im, w, p, hist, t, f, weight, o } = this; this.x.copyWithin(0, HOP); this.x.set(e, HOP); this.y.copyWithin(0, HOP); this.y.set(y, HOP); for (let i = 0; i < N; i++) { re[i] = this.x[i] * w[i]; im[i] = this.y[i] * w[i]; } this.fft.forward(re, im);
    const now = p[t % H], was0 = this.base, tmp = this.b2; this.b2 = this.base1; this.base1 = was0; this.base = tmp; let d = 0, sum = 0, under = 1e-9;
    for (let j = 0; j < ONSET_BANDS; j++) {
      let s = 0, m = 0; for (let k = EDGES[j]; k < EDGES[j + 1]; k++) { const a = re[k], b = im[k], c = re[N - k], g = im[N - k]; s += (a + c) ** 2 + (b - g) ** 2; m += (b + g) ** 2 + (c - a) ** 2; } s /= 4 * 96 * 128; m /= 4 * 96 * 128;
      const fl = noise[j] + left[j] * m + 1e-9; s = Math.max(0, s - fl * o.sub); now[j] = Math.log2(s + fl * o.soft + f[j] * o.mem); f[j] = Math.max(s, f[j] * o.dec); sum += s; under += fl; let was = -99; for (let l = o.lo; l <= o.hi; l++) was = Math.max(was, p[(t + H - l) % H][j]); this.base[j] = was; const r = now[j] - was; if (r > 0 && t > 6) d += weight[j] * Math.min(r, o.cap);
    }
    const db = 10 * Math.log10(sum + 1e-12); this.over = db - 10 * Math.log10(under); this.top = Math.max(db, this.top - .02); this.below = db - this.top; this.t++; this.since++; hist[t % 50] = d; let m = 0; for (let i = 0; i < 50; i++) m += hist[i]; m /= 50;
    // peak of the curve, one hop later: rises shorter than that are clicks
    const peak = this.d1, is = t > 6 && peak > this.d2 && peak >= d && peak > o.th + o.k * m && Math.max(this.o1, this.over) > o.over && Math.max(this.b1, this.below) > -o.top && this.since > o.gap; this.d2 = this.d1; this.d1 = d; this.o1 = this.over; this.b1 = this.below; this.value = 0;
    if (is) { this.since = 0; this.hung = Math.min(1, peak / 18); this.age = 1; this.kept = 0; this.peak = peak; this.from.set(this.base1); } else if (this.hung) this.age++;
    if (this.hung) {
      if (this.age >= o.wait && !this.kept) { let s = 0; for (let j = 0; j < ONSET_BANDS; j++) { const r = Math.max(now[j], p[(t + H - 1) % H][j]) - this.from[j]; if (r > 0) s += weight[j] * Math.min(r, o.cap); } if (s < o.keep * this.peak) this.hung = 0; else this.kept = 1; }
      if (this.hung && this.kept && (voiced || !o.heard)) { this.value = this.hung; this.ago = this.age; this.hung = 0; } else if (this.age > o.slack) this.hung = 0;
      if (!this.hung && !this.value) this.since = 99;
    } return this.value;
  }
}
