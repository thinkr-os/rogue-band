/**
 * 48 kHz <-> 44.1 kHz (160 : 147) by windowed sinc, without any delay: sample 0 stays sample 0. The nets work at 44.1 kHz, the game at 48 kHz.
 * One table serves the GPU and the JavaScript version.
 */
export const HT = 32; // half length of the filter, in input samples
const i0 = (x) => { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (x / (2 * k)) ** 2; s += t; } return s; };
/** up: 44.1 -> 48, 160 phases; down: 48 -> 44.1, 147 phases. table[phase][n] weighs input sample floor(position) - HT + 1 + n. */
export function sincTable(up) {
  const L = up ? 160 : 147, M = up ? 147 : 160, cut = up ? .955 : .955 * 147 / 160, beta = 8, T = new Float32Array(L * 2 * HT);
  for (let p = 0; p < L; p++) { const f = p / L; let sum = 0; for (let n = 0; n < 2 * HT; n++) { const x = n - HT + 1 - f, w = Math.abs(x) >= HT ? 0 : i0(beta * Math.sqrt(1 - (x / HT) ** 2)) / i0(beta), v = (x === 0 ? cut : Math.sin(Math.PI * cut * x) / (Math.PI * x)) * w; T[p * 2 * HT + n] = v; sum += v; } for (let n = 0; n < 2 * HT; n++) T[p * 2 * HT + n] /= sum; }
  return { L, M, T };
}
/** Any other rate -> 48 kHz (rare: the game decodes at 48 kHz), or 160:147 in plain JavaScript for the slow fallback. */
export function resample(x, from, to, outLength = Math.round(x.length * to / from)) {
  if (from === to) return x; const y = new Float32Array(outLength), r = from / to, cut = Math.min(1, to / from) * .955, H = Math.ceil(HT / Math.min(1, to / from)), beta = 8, N = 512, K = 2 * H, T = new Float32Array((N + 1) * K);
  for (let p = 0; p <= N; p++) { let s = 0; for (let n = 0; n < K; n++) { const d = n - H + 1 - p / N, w = Math.abs(d) >= H ? 0 : i0(beta * Math.sqrt(1 - (d / H) ** 2)) / i0(beta), v = (d === 0 ? cut : Math.sin(Math.PI * cut * d) / (Math.PI * d)) * w; T[p * K + n] = v; s += v; } for (let n = 0; n < K; n++) T[p * K + n] /= s; }
  for (let i = 0; i < outLength; i++) { const u = i * r, k = Math.floor(u), f = (u - k) * N, p = Math.floor(f), a = f - p, o = p * K; let s = 0; for (let n = 0; n < K; n++) { const v = x[k - H + 1 + n]; if (v !== undefined) s += v * (T[o + n] * (1 - a) + T[o + K + n] * a); } y[i] = s; } return y;
}
