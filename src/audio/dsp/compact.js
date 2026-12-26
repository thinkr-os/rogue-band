import { BLOCK } from './constants.js';
/** The parts of a song, in the order the separator names them. PERC is the drum hits alone, which only the time-stretcher reads. */
export const PARTS = ['guitar', 'bass', 'drums', 'vocals', 'keys', 'other'], DRUMS = 2, OTHER = 5, PERC = 6;
/** What "the band" means when a chart follows the mix and not one instrument: guitar, keys and the rest, never drums, bass or voice. */
export const BAND = 1 | 16 | 32;
const UNIT_BITS = 5, UNIT = 1 << UNIT_BITS, FULL = 200, NONE = 1e-5;
const SCALE = Float32Array.from({ length: 256 }, (_, i) => i ? 2 ** ((i - FULL) / 8) / 127 : 0);
/**
 * Six float stereo parts of a five-minute song would take 700 MB. Here a sample is one byte and every 32 samples share a scale (0.75 dB steps),
 * which keeps the rounding noise about 45 dB under the part itself, at any loudness. A part is only ever subtracted from the untouched mix,
 * so that noise exists only while the part is turned down.
 * @returns {{d:Int8Array, k:Uint8Array}|null} null = silence
 */
export function pack(x, from = 0, n = BLOCK) {
  let any = false; const d = new Int8Array(n), k = new Uint8Array(n >> UNIT_BITS);
  for (let u = 0; u < k.length; u++) {
    const a = from + (u << UNIT_BITS); let pk = 0; for (let i = a; i < a + UNIT; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; }
    if (!(pk > NONE)) continue; const s = Math.min(255, Math.max(1, Math.ceil(FULL + 8 * Math.log2(pk)))), g = 1 / SCALE[s]; k[u] = s; any = true;
    for (let i = 0; i < UNIT; i++) { const v = Math.round(x[a + i] * g); d[(u << UNIT_BITS) + i] = v > 127 ? 127 : v < -127 ? -127 : v; }
  }
  return any ? { d, k } : null;
}
/** One block of a stereo part as middle and side; a side nobody would hear is left out, which halves most voices and basses. */
export function packStereo(L, R, from = 0, n = BLOCK) {
  if (L === R) return { M: pack(L, from, n), S: null }; const m = new Float32Array(n), s = new Float32Array(n); let em = 0, es = 0;
  for (let i = 0; i < n; i++) { const a = L[from + i], b = R[from + i]; m[i] = (a + b) * .5; s[i] = (a - b) * .5; em += m[i] * m[i]; es += s[i] * s[i]; }
  return { M: pack(m, 0, n), S: es > em * 1e-5 ? pack(s, 0, n) : null };
}
/** Adds n samples from offset s of a packed block, times g, to out[o..]. */
export function unpackAdd(c, s, n, out, o, g) {
  const { d, k } = c; let i = s; const e = s + n;
  while (i < e) { const z = Math.min(e, (i | UNIT - 1) + 1), q = SCALE[k[i >> UNIT_BITS]] * g; if (q !== 0) for (let j = i, w = o + i - s; j < z; j++, w++) out[w] += d[j] * q; i = z; }
}
export const bytesOf = (b) => (b?.M ? b.M.d.byteLength + b.M.k.byteLength : 0) + (b?.S ? b.S.d.byteLength + b.S.k.byteLength : 0);
