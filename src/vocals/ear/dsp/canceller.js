import { CFFT } from '../../../audio/dsp/fft.js';
import { HOP } from './constants.js';
const N = 2 * HOP, K = HOP + 1;
/**
 * Takes what the loudspeakers play out of a microphone. The room (speaker, walls, microphone) is a long filter per reference channel, learned while
 * the music plays: a partitioned frequency-domain Kalman filter. Every bin knows how uncertain it still is and how much of the microphone it cannot
 * explain, so it learns fast from music alone and holds still while somebody sings over it; no separate detector for that is needed.
 * References: middle and side of the stereo mix.
 */
export class Canceller {
  constructor({ parts = 20, refs = 2, keep = .9994 } = {}) {
    const n = this.n = parts * refs; this.parts = parts; this.refs = refs; this.A2 = keep * keep; this.fft = new CFFT(N);
    const m = () => Array.from({ length: n }, () => new Float32Array(K)); this.Xr = m(); this.Xi = m(); this.X2 = m(); this.Wr = m(); this.Wi = m(); this.P = m();
    this.head = 0; this.old = Array.from({ length: refs }, () => new Float32Array(HOP)); this.re = new Float32Array(N); this.im = new Float32Array(N); this.Yr = new Float32Array(K); this.Yi = new Float32Array(K); this.Er = new Float32Array(K); this.Ei = new Float32Array(K); this.S = new Float32Array(K); this.D = new Float32Array(K); /** Power per bin the filter expects to have missed: the music in it times how unsure it is there. */ this.U = new Float32Array(K); this.turn = 0; this.reset();
  }
  reset() { for (const a of [this.Xr, this.Xi, this.X2, this.Wr, this.Wi]) for (const x of a) x.fill(0); for (const p of this.P) p.fill(1); this.S.fill(1e-6); for (const o of this.old) o.fill(0); this.heard = 0; }
  /** The echo path changed: keep what is known, admit that it may be wrong. */
  doubt(p = .05) { for (const a of this.P) for (let k = 0; k < K; k++) a[k] = Math.max(a[k], p); }
  /** Move the learned room by `s` samples (positive = the sound now arrives later than the filter thinks). */
  shift(s) {
    const { parts, refs, re, im, fft } = this, len = parts * HOP, all = new Float32Array(len), out = new Float32Array(len);
    for (let r = 0; r < refs; r++) {
      for (let p = 0; p < parts; p++) { const i = r * parts + p; this.#toTime(i); all.set(re.subarray(0, HOP), p * HOP); } out.fill(0); for (let i = 0; i < len; i++) if (i - s >= 0 && i - s < len) out[i] = all[i - s];
      for (let p = 0; p < parts; p++) { const i = r * parts + p; re.fill(0); im.fill(0); re.set(out.subarray(p * HOP, (p + 1) * HOP)); fft.forward(re, im); this.Wr[i].set(re.subarray(0, K)); this.Wi[i].set(im.subarray(0, K)); }
    } this.doubt();
  }
  #toTime(i) { const { re, im } = this, a = this.Wr[i], b = this.Wi[i]; for (let k = 0; k < K; k++) { re[k] = a[k]; im[k] = b[k]; if (k > 0 && k < HOP) { re[N - k] = a[k]; im[N - k] = -b[k]; } } this.fft.inverse(re, im); for (let j = 0; j < N; j++) re[j] /= N; }
  /** d: microphone, x: [middle, side], HOP samples each. e receives the microphone without the music, y what was taken out. */
  run(d, x, e, y) {
    const { fft, re, im, Xr, Xi, X2, Wr, Wi, P, Yr, Yi, Er, Ei, S, D, parts, refs, old, A2 } = this, h = this.head = (this.head + parts - 1) % parts; let loud = 0;
    // both references in one transform
    for (let i = 0; i < HOP; i++) { re[i] = old[0][i]; re[HOP + i] = x[0][i]; im[i] = refs > 1 ? old[1][i] : 0; im[HOP + i] = refs > 1 ? x[1][i] : 0; loud += x[0][i] * x[0][i]; } for (let r = 0; r < refs; r++) old[r].set(x[r]);
    fft.forward(re, im); { const a = Xr[h], b = Xi[h], q = X2[h]; for (let k = 0; k < K; k++) { const j = (N - k) & (N - 1), u = (re[k] + re[j]) * .5, v = (im[k] - im[j]) * .5; a[k] = u; b[k] = v; q[k] = u * u + v * v; if (refs > 1) { const s = (im[k] + im[j]) * .5, t = (re[j] - re[k]) * .5, z = parts + h; Xr[z][k] = s; Xi[z][k] = t; X2[z][k] = s * s + t * t; } } }
    Yr.fill(0); Yi.fill(0); D.fill(0);
    for (let r = 0; r < refs; r++) for (let p = 0; p < parts; p++) { const i = r * parts + (h + p) % parts, w = r * parts + p, a = Xr[i], b = Xi[i], q = X2[i], c = Wr[w], g = Wi[w], pp = P[w]; for (let k = 0; k < K; k++) { Yr[k] += a[k] * c[k] - b[k] * g[k]; Yi[k] += a[k] * g[k] + b[k] * c[k]; D[k] += q[k] * pp[k]; } }
    for (let k = 0; k < K; k++) { re[k] = Yr[k]; im[k] = Yi[k]; if (k > 0 && k < HOP) { re[N - k] = Yr[k]; im[N - k] = -Yi[k]; } } im[0] = im[HOP] = 0; fft.inverse(re, im); for (let i = 0; i < HOP; i++) { y[i] = re[HOP + i] / N; e[i] = d[i] - y[i]; }
    this.loud = loud / HOP; this.U.fill(0); if (this.loud < 1e-9) return; this.heard++;
    re.fill(0); im.fill(0); for (let i = 0; i < HOP; i++) re[HOP + i] = e[i]; fft.forward(re, im);
    for (let k = 0; k < K; k++) { Er[k] = re[k]; Ei[k] = im[k]; const q = re[k] * re[k] + im[k] * im[k]; S[k] = q > S[k] ? S[k] + (q - S[k]) * .5 : S[k] + (q - S[k]) * .12; this.U[k] = D[k] / (N * HOP); D[k] = 1 / (D[k] + 2 * S[k] + 1e-9); }
    for (let r = 0; r < refs; r++) for (let p = 0; p < parts; p++) {
      const i = r * parts + (h + p) % parts, w = r * parts + p, a = Xr[i], b = Xi[i], q = X2[i], c = Wr[w], g = Wi[w], pp = P[w];
      for (let k = 0; k < K; k++) { const mu = pp[k] * D[k], er = Er[k], ei = Ei[k]; c[k] += mu * (a[k] * er + b[k] * ei); g[k] += mu * (a[k] * ei - b[k] * er); pp[k] = A2 * (1 - .5 * mu * q[k]) * pp[k] + (1 - A2) * (c[k] * c[k] + g[k] * g[k]) + 1e-10; }
    }
    // the filter must stay causal and short; four partitions a hop is enough to keep it so
    for (let t = 0; t < 4; t++) { const w = this.turn = (this.turn + 1) % this.n; this.#toTime(w); re.fill(0, HOP); im.fill(0); fft.forward(re, im); Wr[w].set(re.subarray(0, K)); Wi[w].set(im.subarray(0, K)); }
  }
}
