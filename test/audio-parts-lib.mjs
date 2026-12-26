// A song whose parts are known exactly, for the tests of separate playback. Everything here is synthetic.
import { Player } from '../src/audio/dsp/player.js'; import { Separator } from '../src/audio/dsp/separate.js'; import { BLOCK, SEP_MARGIN, SR } from '../src/audio/dsp/constants.js'; import { DRUMS, OTHER, PARTS, PERC, packStereo } from '../src/audio/dsp/compact.js';
const sep = new Separator();
export function song(sec = 10, seed = 5) {
  const n = Math.ceil(sec * SR / BLOCK) * BLOCK, S = {}; let q = seed; const rnd = () => (q = (q * 16807) % 2147483647) / 1073741823.5 - 1; for (const p of PARTS) S[p] = [new Float32Array(n), new Float32Array(n)];
  const tone = (part, t0, d, f, a, pan, h = 6, bright = .7) => { const [L, R] = S[part], o = Math.round(t0 * SR), m = Math.round(d * SR), gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4), ph = Array.from({ length: h }, () => rnd() * 3); for (let i = 0; i < m && o + i < n; i++) { const e = Math.min(1, i / 120) * Math.min(1, (m - i) / 900) * Math.exp(-i / SR * 1.2), t = i / SR; let x = 0; for (let k = 1; k <= h; k++) x += Math.sin(2 * Math.PI * f * k * t + ph[k - 1]) * bright ** k; L[o + i] += x * a * e * gl; R[o + i] += x * a * e * gr; } };
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  for (let b = 0; b * .5 < sec; b++) {
    const t = b * .5; for (const m of [52, 59, 64]) tone('guitar', t, .45, hz(m + (b >> 2) % 3 * 2), .07, -.6, 9, .8); tone('bass', t, .48, hz(28 + (b >> 2) % 3 * 2), .22, 0, 4, .5); if (b % 2) tone('keys', t, .9, hz(76), .05, .7); tone('vocals', t + .1, .35, hz(67 + b % 3), .13, 0, 8, .75); tone('other', t, .2, hz(88), .03, .2, 2);
    const [L, R] = S.drums, o = Math.round(t * SR); for (let i = 0; i < 9000 && o + i < n; i++) { const k = b % 2 ? rnd() * .5 * Math.exp(-i / 1500) : Math.sin(2 * Math.PI * (48 * i / SR + 1.6 * (1 - Math.exp(-i / 900)))) * .55 * Math.exp(-i / 3800); L[o + i] += k; R[o + i] += k * .95; } for (const e of [0, 12000]) for (let i = 0; i < 1500 && o + e + i < n; i++) { const k = rnd() * .1 * Math.exp(-i / 350); L[o + e + i] += k * .6; R[o + e + i] += k; }
  }
  const L = new Float32Array(n), R = new Float32Array(n); for (const p of PARTS) for (let i = 0; i < n; i++) { L[i] += S[p][0][i]; R[i] += S[p][1][i]; } return { n, L, R, S };
}
/** A player that holds the song and its parts, loaded the way the workers do it. */
export function partsPlayer({ n, L, R, S }, only = PARTS) {
  const p = new Player(); let present = 0, count = 0; for (let i = 0; i < n / BLOCK; i++) { const a = i * BLOCK; p.setBlock(i, L.slice(a, a + BLOCK), R.slice(a, a + BLOCK)); }
  for (const [s, name] of PARTS.entries()) { if (!only.includes(name)) continue; present |= 1 << s; if (s === OTHER) continue; const [l, r] = S[name];
    for (let i = 0; i < n / BLOCK; i++) { const a = i * BLOCK, k = packStereo(l, r, a); p.setPart(i, s, k); count++; if (s === DRUMS) { const m = (x) => { const y = new Float32Array(BLOCK + 2 * SEP_MARGIN); for (let j = 0; j < y.length; j++) y[j] = x[a - SEP_MARGIN + j] || 0; return y; }, d = sep.drums(m(l), m(r), BLOCK); p.setPart(i, PERC, packStereo(d.L, d.R, SEP_MARGIN)); p.setHits(i, d.hits); count++; } } }
  p.length = n; p.expect(present, count); return p;
}
export const rms = (x, a = 0, b = x.length) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / Math.max(1, b - a)); }, db = (x) => 20 * Math.log10(x + 1e-12), minus = (x, y) => { const z = new Float32Array(Math.min(x.length, y.length)); for (let i = 0; i < z.length; i++) z[i] = x[i] - y[i]; return z; };
/** Largest third difference: a click stands out there, a ramp does not. */
export const click = (y, a = 4, b = y.length) => { let m = 0; for (let i = Math.max(4, a); i < b; i++) m = Math.max(m, Math.abs(y[i] - 3 * y[i - 1] + 3 * y[i - 2] - y[i - 3])); return m; };
