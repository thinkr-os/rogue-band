import { SR, coef, biquad, compress, db, sat } from './dsp.js';
/** Integrated loudness (ITU-R BS.1770-4, gated). */
export function lufs(l, r) {
  const k = [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585], [1, -2, 1, -1.99004745483398, .99007225036621]], z = [l, r].map(x => { const y = Float32Array.from(x); for (const c of k) biquad(y, c); return y; }), B = Math.round(.4 * SR), H = B >> 2, p = [];
  for (let o = 0; o + B <= l.length; o += H) { let s = 0; for (const x of z) for (let i = o; i < o + B; i += 1) s += x[i] * x[i]; p.push(s / B); } const L = (v) => -.691 + 10 * Math.log10(v + 1e-12), mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), g1 = p.filter(v => L(v) > -70), th = L(mean(g1)) - 10; return L(mean(g1.filter(v => L(v) > th)));
}
/**
 * Mix bus: glue compression, tone, then soft clip + look-ahead limiter driven to the target loudness. Every stage is a per-sample
 * gain on the sum, applied equally to the player's own stem, so (mix - lead) is a clean backing track.
 * bus = [mixL, mixR, leadL, leadR], where mix already contains lead. Overwrites it.
 */
export function master([L, R, A, C], { target = -9.5, ceiling = -1, tone = [] } = {}) {
  const n = L.length;
  const bands = [['hp', 30, .7], ...tone]; for (const x of [L, R, A, C]) for (const [t, f, q, g] of bands) biquad(x, coef(t, f, t === 'ls' || t === 'hs' ? .7071 : q, t === 'ls' || t === 'hs' ? q : g));
  // glue: 2:1 and slow. Only its gain curve is kept
  const pre = db(-14 - lufs(L, R)); for (const x of [L, R, A, C]) for (let i = 0; i < n; i++) x[i] *= pre; const g0 = new Float32Array(n).fill(1); compress(L.slice(), R.slice(), { thresh: -10, ratio: 2.2, attack: .02, release: .18, knee: 8, sidechainOut: g0 });
  const a = new Float32Array(n), b = new Float32Array(n), gain = new Float32Array(n), ceil = db(ceiling), knee = .6, top = 1.12, span = top - knee; let drive = db(target + 14 + 1.2), loudness = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) { const g = g0[i] * drive, x = L[i] * g, y = R[i] * g, p = Math.max(Math.abs(x), Math.abs(y)), c = p > knee ? (knee + span * sat((p - knee) / span)) / p : 1; gain[i] = g * c; a[i] = x * c; b[i] = y * c; } // soft clip rounds the drum peaks
    limiterGain(a, b, ceil, gain); for (let i = 0; i < n; i++) { a[i] = L[i] * gain[i]; b[i] = R[i] * gain[i]; }
    loudness = lufs(a, b); if (Math.abs(loudness - target) < .3) break; if (pass < 2) drive *= db(Math.max(-4, Math.min(4, (target - loudness) * 1.4)));
  }
  for (let i = 0; i < n; i++) { A[i] *= gain[i]; C[i] *= gain[i]; } return { mix: [a, b], lead: [A, C], loudness };
}
/** True-peak look-ahead limiter (2 ms), multiplied into `gain`. Works on 16-sample blocks: a sliding minimum, then a box average, which can never exceed what a peak needs. */
function limiterGain(l, r, ceil, gain) {
  const n = l.length, B = 16, K = 6, m = Math.ceil(n / B), red = new Float32Array(m + K + 2).fill(1), hold = new Float32Array(m + 1);
  for (let j = 0; j < m; j++) { let p = 0; for (const x of [l, r]) for (let i = Math.max(5, j * B - 1), e = Math.min(n - 6, j * B + B); i < e; i++) { const s = x[i] < 0 ? -x[i] : x[i]; if (s > p) p = s; if (s > ceil * .55) { const h = Math.abs(.6231 * (x[i] + x[i + 1]) - .1768 * (x[i - 1] + x[i + 2]) + .0763 * (x[i - 2] + x[i + 3]) - .0298 * (x[i - 3] + x[i + 4]) + .0072 * (x[i - 4] + x[i + 5])); if (h > p) p = h; } } red[j] = p > ceil ? ceil / p : 1; }
  const rel = Math.exp(-B / (.08 * 48000)); let env = 1; for (let j = 0; j <= m; j++) { let v = j ? red[j - 1] : 1; for (let k = 0; k <= K; k++) if (red[j + k] < v) v = red[j + k]; env = Math.min(v, 1 - (1 - env) * rel); hold[j] = env; }
  let prev = hold[0]; for (let j = 0; j < m; j++) { let s = 0; for (let k = 0; k < K; k++) s += hold[Math.max(0, j + 1 - k)]; s /= K; for (let i = j * B, k = 0; i < Math.min(n, j * B + B); i++, k++) gain[i] *= prev + (s - prev) * k / B; prev = s; }
}
