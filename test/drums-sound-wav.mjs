// Renders the drum kits to test/out/drums-sound/ and prints level, attack, length, spectrum and variation. node test/drums-sound-wav.mjs [kit]
import fs from 'node:fs'; import { wav, spectrum } from './audio-wav.mjs'; import { peak, SR } from '../src/audio/synth/kit.js'; import { LAYERS, VARIANTS, dud, strike } from '../src/drums/sound/voices.js'; import { KITS } from '../src/drums/sound/kits.js';
const dir = 'test/out/drums-sound/'; fs.mkdirSync(dir, { recursive: true }); export const NAMES = ['snare', 'hat', 'tom', 'crash', 'floor', 'kick'];
/** ms from the first sample over -40 dB to the first over 80% of the peak within the first 30 ms, and the silence in front. */
export function attack({ L, R }) { const e = Float32Array.from(L, (v, i) => Math.max(Math.abs(v), Math.abs(R[i]))), top = peak(e.subarray(0, 1440)), a = e.findIndex(v => v > top * .01), b = e.findIndex(v => v > top * .8); return { rise: (b - a) / SR * 1000, wait: a / SR * 1000 }; }
/** Seconds until the 10 ms level has fallen by `d` dB for good. */
export function fall({ L, R }, d = 20) { const n = Math.floor(L.length / 480), e = Array.from({ length: n }, (_, k) => { let s = 0; for (let i = k * 480; i < k * 480 + 480; i++) s += L[i] ** 2 + R[i] ** 2; return 10 * Math.log10(s + 1e-12); }), m = Math.max(...e); let k = n; while (k > 0 && e[k - 1] < m - d) k--; return k * .01; }
/** 1 - best match of two sounds over small shifts. 0 = the same recording. */
export function differ(a, b) { const n = Math.min(a.length, b.length, 9600); let best = 0; for (let s = -24; s <= 24; s++) { let c = 0, p = 1e-12, q = 1e-12; for (let i = 24; i < n - 24; i++) { c += a[i] * b[i + s]; p += a[i] ** 2; q += b[i + s] ** 2; } best = Math.max(best, c / Math.sqrt(p * q)); } return 1 - best; }
if (process.argv[1].endsWith('drums-sound-wav.mjs')) {
  let bytes = 0; for (const kit of process.argv[2] ? [process.argv[2]] : Object.keys(KITS)) {
    const t0 = performance.now(), out = []; for (let lane = 0; lane < 6; lane++) out.push(LAYERS[lane].map((_, l) => Array.from({ length: VARIANTS[lane] }, (_, i) => strike(KITS[kit], lane, l, i)))); const ms = performance.now() - t0; let size = 0; for (const x of out.flat(2)) size += x.L.length * 8; bytes += size;
    console.log(`\n${kit}: ${out.flat(2).length} sounds, ${(size / 1e6).toFixed(1)} MB, rendered in ${ms.toFixed(0)} ms`);
    out.forEach((layers, lane) => { const top = layers.at(-1)[0], s = spectrum(top.L), a = layers.flat().map(attack), soft = spectrum(layers[0][0].L); console.log(NAMES[lane].padEnd(6), 'len', (top.L.length / SR).toFixed(2), '-20dB', fall(top).toFixed(2), 'attack ms', Math.max(...a.map(x => x.rise)).toFixed(2), 'wait', Math.max(...a.map(x => x.wait)).toFixed(2), 'level', layers.map(l => l[0].level.toFixed(1)).join('/'), 'centroid', String(soft.centroid).padStart(5), '>', String(s.centroid).padStart(5), '<120|500|2k|6k|+ %', s.bands.join(' ').padEnd(15), 'vary', Math.min(...layers.map(l => differ(l[0].L, l[1].L))).toFixed(2)); });
    const cat = (list) => { const n = list.reduce((s, x) => s + x.L.length + 4800, 0), L = new Float32Array(n), R = new Float32Array(n); let o = 0; for (const x of list) { L.set(x.L, o); R.set(x.R, o); o += x.L.length + 4800; } return [L, R]; }; wav(`${dir}${kit}.wav`, cat(out.flat(1).map(l => l[0]))); out.forEach((l, lane) => wav(`${dir}${kit}-${NAMES[lane]}.wav`, cat(l.flat())));
  }
  const d = dud(0); console.log('\nmiss', (d.L.length / SR).toFixed(2), 's attack', attack(d).rise.toFixed(2), 'level', d.level.toFixed(1), 'centroid', spectrum(d.L).centroid);
}
