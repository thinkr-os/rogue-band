import { RFFT, hann } from '../src/core/fft.js';
/** Octave-band energy (dB, pink noise = flat), relative to the loudest band. Order: 31 63 125 250 500 1k 2k 4k 8k 16k */
export function octaves(l, r, sr = 48000) {
  const N = 8192, f = new RFFT(N), w = hann(N), y = new Float32Array(N), o = new Float32Array(f.bins), acc = new Float64Array(f.bins); for (let p = 0; p + N < l.length; p += N) { for (let i = 0; i < N; i++) y[i] = (l[p + i] + r[p + i]) * .5 * w[i]; f.magnitude(y, o); for (let k = 0; k < f.bins; k++) acc[k] += o[k] * o[k]; }
  const c = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000], v = c.map(f0 => { let s = 0; for (let k = Math.ceil(f0 / Math.SQRT2 * N / sr); k < f0 * Math.SQRT2 * N / sr && k < f.bins; k++) s += acc[k]; return 10 * Math.log10(s + 1e-9); }), m = Math.max(...v); return c.map((_, i) => +(v[i] - m).toFixed(1));
}
/** 4x oversampled peak in dBTP. */
export function truePeak(chs) { let m = 0; const T = 12, tab = [1, 2, 3].map(p => Array.from({ length: 2 * T }, (_, i) => { const x = i - T + 1 - p / 4, w = .5 + .5 * Math.cos(Math.PI * x / T); return Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x) * w; })); for (const x of chs) for (let i = T; i < x.length - T; i++) { const a = Math.abs(x[i]); if (a > m) m = a; if (a > .6) for (const h of tab) { let s = 0; for (let k = 0; k < 2 * T; k++) s += h[k] * x[i - T + 1 + k]; if (Math.abs(s) > m) m = Math.abs(s); } } return 20 * Math.log10(m); }
/** For each time: offset (ms) of the steepest rise in the signal's short-time log energy within +-win ms. */
export function onsetOffsets(l, r, times, { sr = 48000, win = 45, hpf = true } = {}) {
  const hop = 24, n = Math.floor(l.length / hop), e = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { let s = 0; for (let k = i * hop; k < (i + 1) * hop; k++) { const x = l[k] + r[k], d = hpf ? x - .95 * p : x; p = x; s += d * d; } e[i] = s; }
  const S = (a, b) => { let s = 1e-7; for (let i = Math.max(0, a); i < Math.min(n, b); i++) s += e[i]; return s; }; const W = 10, out = [];
  for (const t of times) { const c = Math.round(t * sr / hop), R = Math.round(win / 1000 * sr / hop); let best = -1, at = 0; for (let i = -R; i <= R; i++) { const j = c + i, v = Math.log(S(j, j + W) / S(j - W, j)); if (v > best) { best = v; at = i; } } out.push({ ms: at * hop / sr * 1000, strength: best }); } return out;
}
export const stats = (a) => { const s = [...a].sort((x, y) => x - y), m = a.reduce((x, y) => x + y, 0) / a.length; return { mean: +m.toFixed(2), median: +s[s.length >> 1].toFixed(2), p05: +s[Math.floor(s.length * .05)].toFixed(2), p95: +s[Math.floor(s.length * .95)].toFixed(2), n: a.length }; };
