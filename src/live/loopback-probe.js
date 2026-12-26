/** Looks for the two test chirps in what the capture recorded while they were played. {heard, delay (s), strength (peak over background)} */
export function findChirps({ rec, chirp, gap, sampleRate }) {
  const D = 4, dec = (x) => { const y = new Float32Array(Math.floor(x.length / D)); for (let i = 0; i < y.length; i++) { let s = 0; for (let k = 0; k < D; k++) s += x[i * D + k]; y[i] = s / D; } return y; };
  const r = dec(rec), c = dec(chirp), g = Math.round(gap / D), lags = Math.min(Math.round(.5 * sampleRate / D), r.length - g - c.length); if (lags < 10) return { heard: false, delay: 0, strength: 0 };
  const corr = (at) => { let s = 0; for (let i = 0; i < c.length; i++) s += r[at + i] * c[i]; return s; };
  const a = new Float32Array(lags), b = new Float32Array(lags); let q = 1e-12, ec = 1e-12; for (let l = 0; l < lags; l++) { a[l] = corr(l); b[l] = corr(l + g); q += a[l] * a[l] + b[l] * b[l]; } const rms = Math.sqrt(q / lags / 2); for (const v of c) ec += v * v;
  // both chirps must line up at the same delay and stand clear of the music's own correlation
  let best = 0, at = 0; for (let l = 0; l < lags; l++) { const v = Math.min(a[l], b[l]); if (v > best) { best = v; at = l; } }
  const strength = best / rms, gain = best / ec; return { heard: strength > 4 && gain > .004, delay: at * D / sampleRate, strength, gain };
}
