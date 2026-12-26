import { PowerFFT } from '../../analysis/fastfft.js';
import { movingMax, percentile, smooth } from '../../analysis/dsp.js';
import { RATE } from './resample.js';
import { HOP } from './pitch.js';
/**
 * Where syllables start. Works on loudness-compressed mel bands of the voice: a syllable begins where many bands rise together (a consonant opening
 * into a vowel), and between two syllables the vowel bands dip. Both cues are kept, so rap at nine syllables a second is still taken apart.
 */
const N = 512, BANDS = 28, mel = (f) => 2595 * Math.log10(1 + f / 700), hz = (m) => 700 * (10 ** (m / 2595) - 1);
/** @returns {{n, band: Float32Array, sonor: Float32Array, hiss: Float32Array, rise: Float32Array, loud: Float32Array}} per 10 ms frame, frame i centred on i*10 ms */
export function voiceFeatures(x, floorDb = -60) {
  const n = Math.floor(x.length / HOP) + 1, F = new PowerFFT(N), win = new Float32Array(N), P = new Float64Array(N / 2 + 1), pad = new Float32Array(N), band = new Float32Array(n * BANDS), sonor = new Float32Array(n), hiss = new Float32Array(n), loud = new Float32Array(n);
  for (let i = 0; i < N; i++) { const u = (i + .5 - N / 2) / 180; win[i] = Math.abs(u) < 1 ? .5 + .5 * Math.cos(Math.PI * u) : 0; } // 22 ms seen: sharp enough for a plosive
  const edge = Array.from({ length: BANDS + 2 }, (_, i) => hz(mel(90) + (mel(7600) - mel(90)) * i / (BANDS + 1)) / RATE * N), W = []; for (let b = 0; b < BANDS; b++) { const [a, c, z] = [edge[b], edge[b + 1], edge[b + 2]], w = []; for (let k = Math.ceil(a); k <= Math.floor(z); k++) { const v = k < c ? (k - a) / (c - a) : (z - k) / (z - c); if (v > 0) w.push([k, v]); } if (!w.length) w.push([Math.round(c), 1]); W.push(w); }
  const ref = 10 ** (floorDb / 10) * 60; let kL = Math.round(250 / RATE * N), kM = Math.round(2700 / RATE * N), kH = Math.round(3800 / RATE * N);
  for (let i = 0; i < n; i++) {
    const o = i * HOP - N / 2; let src = x, at = o; if (o < 0 || o + N > x.length) { pad.fill(0); for (let k = Math.max(0, -o); k < N && o + k < x.length; k++) pad[k] = x[o + k]; src = pad; at = 0; } F.power(src, at, win, P);
    let s = 0, h = 0, t = 0; for (let k = 3; k <= N / 2; k++) { const v = P[k]; t += v; if (k >= kL && k < kM) s += v; else if (k >= kH) h += v; } sonor[i] = Math.log10(s / ref + 1); hiss[i] = h / (t + ref); loud[i] = 10 * Math.log10(t / (N * 60) + 1e-12);
    for (let b = 0; b < BANDS; b++) { let v = 0; for (const [k, w] of W[b]) v += P[k] * w; band[i * BANDS + b] = Math.log10(v / (ref * .12) + 1); }
  }
  const rise = new Float32Array(n); for (let i = 1; i < n; i++) { const a = Math.max(0, i - 2) * BANDS, z = Math.min(n - 1, i + 1) * BANDS; let r = 0; for (let b = 0; b < BANDS; b++) { const d = band[z + b] - band[a + b]; if (d > 0) r += Math.min(1.2, d); } rise[i] = r / BANDS; }
  return { n, band, sonor, hiss, rise, loud };
}
/**
 * Syllable onsets: [{t, i, s (strength 0..1+), kind:'burst'|'step'|'pitch'}]
 * @param T pitch path (used for a new note on an unbroken vowel)
 */
export function syllableOnsets(F, T, { gap = .06, sens = 1, wR = .7, wD = .55, wL = 0, base = .4, back = 4, fwd = 5 } = {}) {
  const { n, sonor, rise } = F, ref = Math.max(.05, percentile(rise.filter((v, i) => sonor[i] > .4), .9)), env = smooth(sonor, 1), loc = smooth(rise, 20), out = []; if (n < 8) return out;
  const nov = new Float32Array(n); for (let i = 3; i < n - 6; i++) { let lo = 9, hi = 0; for (let k = Math.max(0, i - back); k <= i; k++) if (env[k] < lo) lo = env[k]; for (let k = i; k <= Math.min(n - 1, i + fwd); k++) if (env[k] > hi) hi = env[k]; const dip = Math.max(0, hi - lo); nov[i] = rise[i] / ref * wR + Math.min(1, dip * 1.1) * wD - loc[i] / ref * wL; if (hi < .28) nov[i] = 0; }
  const top = movingMax(nov, Math.round(gap * 50)), thr = base / sens; let last = -99;
  for (let i = 3; i < n - 4; i++) { if (nov[i] < thr || nov[i] < top[i] || nov[i] === nov[i - 1]) continue; if (i - last < gap * 100) continue; let up = 0, lo = 9, hi = 0; for (let k = i - 1; k <= i + 2; k++) up = Math.max(up, rise[k]); if (up < .03) continue; for (let k = Math.max(0, i - back); k <= i + fwd && k < n; k++) { if (k <= i) lo = Math.min(lo, env[k]); else hi = Math.max(hi, env[k]); } if (up < .2 && hi - lo < .05) continue; /* a swell of vibrato, not a mouth */ out.push({ i, s: nov[i], kind: 'burst' }); last = i; }
  for (const o of out) { const r = rise; let j = o.i; while (j > o.i - 5 && j > 1 && r[j - 1] > r[o.i] * .35 && r[j - 1] < r[j] * 1.02) j--; o.i = j; o.t = j * .01; } return out;
}
