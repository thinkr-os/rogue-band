import { CFFT } from '../../../audio/dsp/fft.js';
import { FS } from './constants.js';
const CHIRP = .07, GAP = .23;
/** Four short sweeps. Friendly to hear, sharp to find: each one compresses to a tenth of a millisecond. */
export function chirps(sr = 48000, n = 4) { const x = new Float32Array(Math.round((n * GAP + .1) * sr)), m = Math.round(CHIRP * sr); for (let k = 0; k < n; k++) { const o = Math.round(k * GAP * sr), up = k % 2 === 0; for (let i = 0; i < m; i++) { const t = i / sr, f0 = up ? 600 : 3400, f1 = up ? 3400 : 600; x[o + i] = Math.sin(2 * Math.PI * (f0 * t + (f1 - f0) * t * t / (2 * CHIRP))) * Math.sin(Math.PI * i / m) ** 2; } } return x; }
/** How many samples (16 kHz) later the microphone heard what was played, and how sure that is. Both start at the same instant. */
export function roundTrip(ref, mic, maxLag = .75 * FS) {
  const n = 1 << Math.ceil(Math.log2(ref.length + mic.length)), f = new CFFT(n), re = new Float32Array(n), im = new Float32Array(n); re.set(ref); im.set(mic); f.forward(re, im); const a = new Float32Array(n), b = new Float32Array(n);
  const lo = 500 * n / FS, hi = 3500 * n / FS; for (let k = 0; k < n; k++) { const q = Math.min(k, n - k); if (q < lo || q > hi) continue; const j = (n - k) & (n - 1), xr = (re[k] + re[j]) * .5, xi = (im[k] - im[j]) * .5, dr = (im[k] + im[j]) * .5, di = (re[j] - re[k]) * .5; const c = dr * xr + di * xi, s = di * xr - dr * xi, g = 1 / (Math.sqrt(c * c + s * s) + 1e-9); a[k] = c * g; b[k] = s * g; } f.inverse(a, b);
  let pk = 0, at = 0, e = 0; const L = Math.min(n / 2, maxLag); for (let i = 0; i < L; i++) { const v = Math.abs(a[i]); e += v * v; if (v > pk) { pk = v; at = i; } } let first = at; for (let i = Math.max(0, at - 800); i < at; i++) if (Math.abs(a[i]) > pk * .45) { first = i; while (Math.abs(a[first + 1]) > Math.abs(a[first])) first++; break; } // the direct sound may be weaker than a reflection
  let er = 0, em = 0; for (let i = 0; i < ref.length; i++) er += ref[i] * ref[i]; for (let i = first; i < mic.length; i++) em += mic[i] * mic[i]; return { delay: first, sure: pk / Math.sqrt(e / L + 1e-20), gainDb: 10 * Math.log10(em / (er + 1e-20) + 1e-9) };
}
