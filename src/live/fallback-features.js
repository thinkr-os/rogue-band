import { RFFT, hann } from '../core/fft.js';
/**
 * Causal feature extraction for the fallback charter: whitened spectral flux in three registers, refined onsets,
 * loudness, and short envelopes for exact attack times. Times are seconds since the first pushed sample.
 */
export const HOP_S = 256 / 24000, FRAMES = 2048, FM = FRAMES - 1;
const N = 1024, HOP = 256, BANDS = 30, ENV = 64, ENVS = 8192, EM = ENVS - 1;
/** Where in the analysis window a sudden attack makes the flux peak, measured on synthetic clicks. */
const WINDOW_BIAS = N * .32;

export class Features {
  constructor(sampleRate) {
    this.srIn = sampleRate; this.step = sampleRate / 24000; this.phase = 0; this.lp = new Float32Array(4); this.lpk = 1 - Math.exp(-2 * Math.PI * Math.min(9500, sampleRate * .42) / sampleRate); this.prevIn = 0;
    this.fft = new RFFT(N); this.win = hann(N); this.buf = new Float32Array(N); this.fill = 0; this.x = new Float32Array(N); this.mag = new Float32Array(N / 2 + 1);
    this.edges = []; const lo = Math.log(36), hi = Math.log(11000); for (let b = 0; b <= BANDS; b++) this.edges.push(Math.max(b ? this.edges[b - 1] + 1 : 1, Math.round(Math.exp(lo + (hi - lo) * b / BANDS) / (24000 / N))));
    this.centre = Array.from({ length: BANDS }, (_, b) => Math.log2((this.edges[b] + this.edges[b + 1]) * .5 * 24000 / N));
    this.group = this.centre.map(c => 2 ** c < 170 ? 0 : 2 ** c < 4200 ? 1 : 2);
    this.peak = new Float32Array(BANDS).fill(1e-4); this.y = [0, 1, 2].map(() => new Float32Array(BANDS)); this.cur = new Float32Array(BANDS); this.lev = new Float32Array(BANDS);
    for (const k of ['odf', 'low', 'mid', 'high', 'height', 'loud', 'bass', 'tonal', 'treble']) this[k] = new Float32Array(FRAMES);
    this.n = 0;                                                    // frames produced
    this.env = [0, 1, 2].map(() => new Float32Array(ENVS)); this.e = 0; this.a0 = this.a1 = this.a2 = 0; this.l1 = this.l2 = this.d1 = this.d2 = 0; this.lk = 1 - Math.exp(-2 * Math.PI * 200 / 24000);
    this.samples = 0; this.odfMean = .1; this.gateRef = 1e-4;
  }
  /** Seconds at frame index f (attack time that produces a flux peak in that frame). */
  time(f) { return ((f + 1) * HOP - WINDOW_BIAS) / 24000; }
  frameAt(t) { return Math.round((t * 24000 + WINDOW_BIAS) / HOP - 1); }
  /** Feeds PCM, calls onFrame(n) after each new frame. */
  push(pcm, onFrame) {
    const { step, lp, lpk } = this;
    for (let i = 0; i < pcm.length; i++) {
      let s = pcm[i]; if (!(s > -8 && s < 8)) s = 0;
      if (step > 1.01) for (let k = 0; k < 4; k++) s = lp[k] += (s - lp[k]) * lpk;   // cheap anti-alias, hats only need to be "bright"
      this.phase += 1; while (this.phase >= step) { this.phase -= step; const a = this.phase / Math.max(1, step); this.#sample(s + (this.prevIn - s) * a, onFrame); }
      this.prevIn = s;
    }
  }
  #sample(s, onFrame) {
    // three envelopes: below 200 Hz, everything above, and only the top end (second difference), which is where a hi-hat shows over a loud mix
    this.l1 += (s - this.l1) * this.lk; this.l2 += (this.l1 - this.l2) * this.lk; const hi = s - this.l1, d = s - this.d1, top = d - this.d2; this.d1 = s; this.d2 = d; this.a0 += this.l2 * this.l2; this.a1 += hi * hi; this.a2 += top * top;
    if (++this.samples % ENV === 0) { const i = this.e++ & EM, v = this.env; v[0][i] = Math.sqrt(this.a0 / ENV); v[1][i] = Math.sqrt(this.a1 / ENV); v[2][i] = Math.sqrt(this.a2 / ENV); this.a0 = this.a1 = this.a2 = 0; }
    this.buf[this.fill++] = s;
    if (this.fill === N) { this.#frame(); this.buf.copyWithin(0, HOP); this.fill = N - HOP; onFrame(this.n - 1); }
    else if (this.samples < N && this.samples % HOP === 0) { this.n++; onFrame(this.n - 1); }   // warm-up frames keep frame index == time
  }
  #frame() {
    const { x, buf, win, mag, edges, peak, cur, lev, y, centre, group } = this; let sq = 0;
    for (let i = 0; i < N; i++) { x[i] = buf[i] * win[i]; if (i >= N - HOP) sq += buf[i] * buf[i]; }
    this.fft.magnitude(x, mag); const i = this.n & FM, old = y[0]; let bass = 0, tonal = 0, treble = 0;
    const rms = Math.sqrt(sq / HOP); this.gateRef = Math.max(rms, this.gateRef * .9997, 1e-4); const gate = rms > this.gateRef * .012 ? 1 : 0;
    for (let b = 0; b < BANDS; b++) { let e = 0; for (let k = edges[b]; k < edges[b + 1]; k++) e += mag[k]; e /= (edges[b + 1] - edges[b]) * N * .25; lev[b] = e; peak[b] = Math.max(e, peak[b] * .9988, 2e-6 + this.gateRef * .002); cur[b] = Math.log(1 + 14 * e / peak[b]); if (group[b] === 0) bass += e; else if (group[b] === 1) tonal += e; else treble += e; }
    let l = 0, m = 0, h = 0, hw = 0, hs = 0;
    for (let b = 0; b < BANDS; b++) {
      // compare against the loudest neighbouring band two frames ago so vibrato and slides do not read as attacks
      const ref = Math.max(old[b], b ? old[b - 1] : 0, b < BANDS - 1 ? old[b + 1] : 0), d = Math.max(0, cur[b] - ref) * gate;
      if (group[b] === 0) l += d; else if (group[b] === 1) m += d; else h += d;
      const w = d * lev[b] / peak[b]; hw += w * centre[b]; hs += w;
    }
    old.set(cur); y.push(y.shift());
    this.low[i] = l / 6; this.mid[i] = m / 14; this.high[i] = h / 5; this.height[i] = hs > 1e-6 ? hw / hs : 0;
    this.odf[i] = this.low[i] * 1.1 + this.mid[i] * 1.3 + this.high[i] * .5; this.odfMean += (this.odf[i] - this.odfMean) * .0025;
    this.loud[i] = rms; this.bass[i] = bass; this.tonal[i] = tonal; this.treble[i] = treble; this.n++;
  }
  /** Exact attack near time t: steepest rise of the 2.7 ms envelope of the register (0 low, 1 mid, 2 top) that dominates this onset. */
  refine(t, register) {
    const env = this.env[register], c = Math.round(t * 24000 / ENV); let best = -1, at = c;
    for (let k = c - 9; k <= c + 9; k++) {
      if (k < 4 || k + 4 > this.e || k < this.e - ENVS + 8) continue;
      const a = env[(k - 1) & EM] + env[(k - 2) & EM] + env[(k - 3) & EM], p = env[k & EM] * 1.4 + env[(k + 1) & EM] + env[(k + 2) & EM] * .6, rise = (p - a) * (p / (a + p + 1e-9)) * (1 - Math.abs(k - c) * .055);
      if (rise > best) { best = rise; at = k; }
    }
    return best <= 0 ? t : at * ENV / 24000 - (register ? 0 : .0035);   // the low-pass behind the low envelope lags by about that much
  }
  mean(arr, a, b) { let s = 0, c = 0; for (let k = Math.max(0, a, this.n - FRAMES + 1); k < Math.min(this.n, b); k++) { s += arr[k & FM]; c++; } return c ? s / c : 0; }
}
