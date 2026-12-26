/** What the recogniser looks at: 128 mel bands every 10 ms, the way Whisper was trained (window 400, hop 160 at 16 kHz, log10, 8 decades down from the loudest). */
export const BANDS = 128, FRAMES = 3000, HOP = 160, WINDOW = FRAMES * HOP;
const N = 400, R1 = 16, R2 = 25, BINS = N / 2 + 1; let tab = null;
const hz = (m) => m < 15 ? m * 200 / 3 : 1000 * Math.exp((m - 15) * Math.log(6.4) / 27), mel = (f) => f < 1000 ? f * 3 / 200 : 15 + Math.log(f / 1000) * 27 / Math.log(6.4);
function tables() {
  if (tab) return tab; const win = new Float64Array(N), cs = new Float64Array(N), sn = new Float64Array(N); for (let i = 0; i < N; i++) { win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = -Math.sin(2 * Math.PI * i / N); }
  const top = mel(8000), at = Array.from({ length: BANDS + 2 }, (_, i) => hz(top * i / (BANDS + 1))), bank = []; for (let b = 0; b < BANDS; b++) { const [l, c, r] = [at[b], at[b + 1], at[b + 2]], k0 = Math.max(0, Math.ceil(l / 40)), w = []; for (let k = k0; k < BINS && k * 40 < r; k++) w.push(Math.max(0, Math.min((k * 40 - l) / (c - l), (r - k * 40) / (r - c))) * 2 / (r - l)); bank.push({ k0, w }); }
  return tab = { win, cs, sn, bank };
}
/** 400 points = 16 x 25: two short direct transforms are quick enough and need no power of two. */
function fft(re, im, yr, yi, t) {
  const { cs, sn } = t; for (let b = 0; b < R2; b++) for (let k = 0; k < R1; k++) { let x = 0, y = 0; for (let a = 0; a < R1; a++) { const i = a * R2 + b, w = (a * k % R1) * R2; x += re[i] * cs[w] - im[i] * sn[w]; y += re[i] * sn[w] + im[i] * cs[w]; } const w = b * k; yr[k * R2 + b] = x * cs[w] - y * sn[w]; yi[k * R2 + b] = x * sn[w] + y * cs[w]; }
  for (let k = 0; k < R1; k++) for (let q = 0; q < R2; q++) { let x = 0, y = 0; for (let b = 0; b < R2; b++) { const i = k * R2 + b, w = (b * q % R2) * R1; x += yr[i] * cs[w] - yi[i] * sn[w]; y += yr[i] * sn[w] + yi[i] * cs[w]; } re[k + q * R1] = x; im[k + q * R1] = y; }
}
/** @param {Float32Array} x up to 30 s at 16 kHz @returns {Float32Array} [3000][128] */
export function logMel(x) {
  const t = tables(), out = new Float32Array(FRAMES * BANDS), re = new Float64Array(N), im = new Float64Array(N), yr = new Float64Array(N), yi = new Float64Array(N), P = [new Float64Array(BINS), new Float64Array(BINS)], n = Math.min(x.length, WINDOW), at = (i) => i < 0 ? x[-i] || 0 : i < n ? x[i] : 0, last = Math.min(FRAMES, Math.ceil((n + N / 2) / HOP) + 1); let top = -10;
  for (let f = 0; f < last; f += 2) { // two real frames in one complex transform
    for (let i = 0; i < N; i++) { re[i] = at(f * HOP - N / 2 + i) * t.win[i]; im[i] = at((f + 1) * HOP - N / 2 + i) * t.win[i]; } fft(re, im, yr, yi, t);
    for (let k = 0; k < BINS; k++) { const j = (N - k) % N, a = (re[k] + re[j]) / 2, b = (im[k] - im[j]) / 2, c = (im[k] + im[j]) / 2, d = (re[j] - re[k]) / 2; P[0][k] = a * a + b * b; P[1][k] = c * c + d * d; }
    for (let q = 0; q < 2 && f + q < FRAMES; q++) for (let b = 0; b < BANDS; b++) { const { k0, w } = t.bank[b]; let s = 0; for (let k = 0; k < w.length; k++) s += w[k] * P[q][k0 + k]; const v = Math.log10(Math.max(s, 1e-10)); if (v > top) top = v; out[(f + q) * BANDS + b] = v; }
  }
  out.fill(-10, last * BANDS); for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], top - 8) + 4) / 4; return out;
}
