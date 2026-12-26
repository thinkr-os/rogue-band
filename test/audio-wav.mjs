// Renders every synthesised sound to test/out/audio/wav and prints level, length and brightness. node test/audio-wav.mjs [filter] [--png]
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import { RECIPES, renderSfx } from '../src/audio/synth/sfx.js'; import { loudness, peak, SR } from '../src/audio/synth/kit.js'; import { CFFT } from '../src/audio/dsp/fft.js';
const dir = 'test/out/audio/wav/'; fs.mkdirSync(dir, { recursive: true });
export function wav(f, chs, sr = SR) { const n = chs[0].length, c = chs.length, b = Buffer.alloc(44 + n * c * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40); let o = 44; for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) { b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chs[k][i] * 32767))), o); o += 2; } fs.writeFileSync(f, b); }
/** Energy share per band and spectral centroid. */
export function spectrum(x) { const N = 4096, f = new CFFT(N), acc = new Float64Array(N / 2); for (let o = 0; o < x.length; o += N / 2) { const re = new Float32Array(N), im = new Float32Array(N); for (let i = 0; i < N && o + i < x.length; i++) re[i] = x[o + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); f.forward(re, im); for (let k = 0; k < N / 2; k++) acc[k] += re[k] ** 2 + im[k] ** 2; } let s = 0, c = 0; const band = [120, 500, 2000, 6000, 24000], e = [0, 0, 0, 0, 0]; for (let k = 1; k < N / 2; k++) { const hz = k * SR / N; s += acc[k]; c += acc[k] * hz; e[band.findIndex(b => hz < b)] += acc[k]; } return { centroid: Math.round(c / s), bands: e.map(v => Math.round(100 * v / s)) }; }
/** How different two variations are, 0 = identical. */
const differ = (a, b) => { const n = Math.min(a.length, b.length); let c = 0, p = 0, q = 0; for (let i = 0; i < n; i++) { c += a[i] * b[i]; p += a[i] ** 2; q += b[i] ** 2; } return 1 - Math.abs(c) / Math.sqrt(p * q + 1e-12); };
if (process.argv[1].endsWith('audio-wav.mjs')) {
  const filter = process.argv[2] && !process.argv[2].startsWith('--') ? new RegExp(process.argv[2]) : /./; let total = 0, bytes = 0;
  for (const name of Object.keys(RECIPES)) {
    if (!filter.test(name)) continue; const t = performance.now(), v = renderSfx(name), ms = performance.now() - t; total += ms;
    const parts = v.map(([L]) => L), gap = new Float32Array(SR * .15), L = [], R = []; for (const [l, r] of v) { L.push(l, gap); R.push(r, gap); bytes += l.length * 8; } const cat = (a) => { const o = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
    const cl = cat(L), s = spectrum(cl); wav(dir + name + '.wav', [cl, cat(R)]);
    const bad = v.some(([l, r]) => l.some(x => !Number.isFinite(x)) || r.some(x => !Number.isFinite(x))), dc = Math.max(...v.map(([l]) => Math.abs(l.reduce((a, b) => a + b, 0) / l.length)));
    console.log(name.padEnd(18), `x${v.length}`.padEnd(4), (parts[0].length / SR).toFixed(2) + 's', 'loud', (20 * Math.log10(loudness(parts[0]))).toFixed(1).padStart(6), 'peak', Math.max(...v.map(([l, r]) => Math.max(peak(l), peak(r)))).toFixed(2), 'centroid', String(s.centroid).padStart(5), '<120|500|2k|6k|+ %', s.bands.join(' ').padEnd(16), v.length > 1 ? 'vary ' + differ(parts[0], parts[1]).toFixed(2) : '', ms.toFixed(0) + 'ms', bad ? 'NOT FINITE' : '', dc > .01 ? 'DC ' + dc.toFixed(3) : '');
    if (process.argv.includes('--png')) execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', dir + name + '.wav', '-lavfi', 'aformat=channel_layouts=mono,showspectrumpic=s=1100x420:legend=0:scale=log:stop=12000', dir + name + '.png']);
  }
  console.log(`total ${(total / 1000).toFixed(1)} s, ${(bytes / 1e6).toFixed(0)} MB as float`);
}
