import { CFFT } from '../../../audio/dsp/fft.js';
import { FS, F_HI, F_LO, HOP } from './constants.js';
const N = 1024, K = N / 2 + 1, MAX = 6;
/** Looks further back than forward, so low voices get their periods and the answer still comes early. */
export const WIN = 608, FALL = 176;
const LO = Math.floor(FS / F_HI), HI = Math.ceil(FS / F_LO);
export const window_ = (n = WIN, fall = FALL) => Float32Array.from({ length: n }, (_, i) => { const r = n - fall; return i < r ? .5 - .5 * Math.cos(Math.PI * (i + .5) / r) : .5 + .5 * Math.cos(Math.PI * (i + .5 - r) / fall); });
/** Power spectra of the newest samples of two signals in one transform, and the autocorrelation of whatever is left of the first one. */
export class Spectra {
  constructor(n = WIN, fall = FALL) {
    this.n = n; this.w = window_(n, fall); this.fft = new CFFT(N); this.re = new Float32Array(N); this.im = new Float32Array(N); this.a = new Float32Array(n); this.b = new Float32Array(n); this.A = new Float32Array(K); this.B = new Float32Array(K); this.r = new Float32Array(N / 2);
    // autocorrelation of the window itself: dividing by it makes a perfect tone score 1 at every period
    const { re, im, w } = this; re.set(w); this.fft.forward(re, im); for (let k = 0; k < N; k++) { re[k] = re[k] * re[k] + im[k] * im[k]; im[k] = 0; } this.fft.inverse(re, im); this.rw = Float32Array.from(re.subarray(0, N / 2), v => v / re[0]);
    let m = 0, s = 0, e = 0; for (let i = 0; i < n; i++) { const q = w[i] * w[i]; m += q * i; s += q; e += q; } this.energy = e; /** Seconds between the moment a frame speaks for and its newest sample. */ this.lag = (n - 1 - m / s) / FS;
  }
  push(a, b) { const h = a.length; this.a.copyWithin(0, h); this.a.set(a, this.n - h); this.b.copyWithin(0, h); this.b.set(b, this.n - h); }
  /** Afterwards A and B hold power per bin; their sums are the mean power of the signals. */
  run() { const { re, im, w, a, b, A, B, n } = this; re.fill(0); im.fill(0); for (let i = 0; i < n; i++) { re[i] = a[i] * w[i]; im[i] = b[i] * w[i]; } this.fft.forward(re, im); const g = 2 / (N * this.energy); for (let k = 0; k < K; k++) { const j = (N - k) & (N - 1), p = (re[k] + re[j]) * .5, q = (im[k] - im[j]) * .5, u = (im[k] + im[j]) * .5, v = (re[j] - re[k]) * .5; A[k] = (p * p + q * q) * g; B[k] = (u * u + v * v) * g; } }
  /** P: K powers. Returns normalised autocorrelation for lags up to 511. */
  correlate(P, r = this.r) { const { re, im, rw } = this; for (let k = 0; k < K; k++) { re[k] = P[k]; if (k > 0 && k < N / 2) re[N - k] = P[k]; } im.fill(0); this.fft.inverse(re, im); const g = 1 / (re[0] + 1e-20); for (let i = 0; i < N / 2; i++) r[i] = rw[i] > .02 ? re[i] * g / rw[i] : 0; return r; }
}
export const BIN = FS / N, BINS = K;
/** Peaks of the autocorrelation: candidates {f, s}. High voices are measured over several periods, or 16 kHz would round them to a sixth of a semitone. */
export function candidates(r, out) {
  let n = 0; for (let i = 0; i < MAX; i++) out[i].s = 0;
  for (let i = LO; i <= HI; i++) {
    if (!(r[i] > .3 && r[i] > r[i - 1] && r[i] >= r[i + 1])) continue; let [t, s] = peak(r, i); if (t < LO || s > 1.3) continue; let m = 1;
    // a short period repeats: read the last repeat that fits and still fits well
    while (m < 16 && t * (m + 1) < 230) { const g = Math.round(t * (m + 1)); let b = g; for (let j = g - 2; j <= g + 2; j++) if (r[j] > r[b]) b = j; if (r[b] < s * .8 || r[b] <= r[b - 1] || r[b] < r[b + 1]) break; const u = peak(r, b)[0] / (m + 1); if (Math.abs(u - t) > .7 / m) break; t = u; m++; }
    const f = FS / t, q = Math.min(1, s) - .02 * Math.log2(F_HI / f); if (f < F_LO || f > F_HI) continue; let j = n < MAX ? n++ : MAX - 1; if (j === MAX - 1 && out[j].s && out[j].q > q) continue; while (j > 0 && out[j - 1].q < q) { out[j].f = out[j - 1].f; out[j].s = out[j - 1].s; out[j].q = out[j - 1].q; j--; } out[j].f = f; out[j].s = Math.min(1, s); out[j].q = q;
  }
  return n;
}
function peak(r, i) { const a = r[i - 1], b = r[i], c = r[i + 1], d = a - 2 * b + c, x = d < 0 ? .5 * (a - c) / d : 0; return [i + x, b - .25 * (a - c) * x]; }
export const makeCandidates = () => Array.from({ length: MAX }, () => ({ f: 0, s: 0, q: 0 }));
/**
 * Follows one voice through the candidates, always answering for the newest frame: each candidate carries the cost of the best way to get there.
 * An octave slip is cheap (it does not matter to the score), any other leap has to be earned.
 */
export class Tracker {
  constructor() { this.prev = makeCandidates(); this.cost = new Float64Array(MAX + 1); this.next = new Float64Array(MAX + 1); this.reset(); }
  reset() { this.n = 0; this.cost.fill(0); this.f = 0; this.s = 0; this.age = 0; }
  /** quiet: 0..1 how sure it is that nobody sings (level, echo). Returns the frequency, 0 = no voice. */
  step(c, n, quiet = 0) {
    const { prev, cost, next } = this, U = .43 + .6 * quiet; let best = Infinity, at = -1;
    for (let j = 0; j < n; j++) { let m = cost[MAX] + .16; for (let i = 0; i < this.n; i++) { const d = Math.abs(Math.log2(c[j].f / prev[i].f)), o = d > .5 ? .22 + .55 * Math.min(.5, Math.abs(d - Math.round(d)) * 2) : d < .012 ? 0 : Math.min(.5, .9 * (d - .012)); const v = cost[i] + o; if (v < m) m = v; } next[j] = m * .97 + 1 - c[j].q; if (next[j] < best) { best = next[j]; at = j; } }
    { let m = cost[MAX]; for (let i = 0; i < this.n; i++) m = Math.min(m, cost[i] + .16); next[MAX] = m * .97 + 1 - U; if (next[MAX] < best) { best = next[MAX]; at = -1; } }
    for (let j = 0; j < n; j++) { prev[j].f = c[j].f; prev[j].s = c[j].s; cost[j] = next[j] - best; } cost[MAX] = next[MAX] - best; this.n = n; if (at < 0) { this.f = 0; this.s = n ? c[0].s : 0; return 0; } this.f = c[at].f; this.s = c[at].s; return this.f;
  }
}
