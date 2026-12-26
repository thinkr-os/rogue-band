// Renders the parts of the demo songs apart, with exactly the gain the finished mix has: test/out/stems/data/demo-*/{mix,guitar,bass,drums,vocals,rest}.f32 (48 kHz, L then R)
// node test/stems-demo-parts.mjs [from=20] [seconds=60]
import fs from 'node:fs'; import os from 'node:os'; import { SONGS } from '../src/library/demo/songs/index.js'; import { partsOf, renderPart } from '../src/library/demo/band.js'; import { SR, mixInto } from '../src/library/demo/dsp.js'; import { master } from '../src/library/demo/master.js';
try { os.setPriority(19); } catch { } const [from = 20, secs = 60] = process.argv.slice(2).map(Number), only = process.env.SONG;
const part = (x, layer) => x.kind === 'drums' ? 'drums' : ['bass', '808'].includes(x.kind) ? 'bass' : ['rhythm', 'lead', 'clean'].includes(x.kind) ? 'guitar' : x.layers?.[layer]?.kind === '808' || ['bass', 'sub'].includes(x.layers?.[layer]?.part) ? 'bass' : x.layers?.[layer]?.kind === 'voice' ? 'vocals' : 'rest';
for (const { meta, build, mix } of SONGS) {
  if (only && meta.id !== only) continue; const S = build(), n = Math.ceil(S.duration * SR), names = ['guitar', 'bass', 'drums', 'vocals', 'rest'], bus = Object.fromEntries(names.map(k => [k, [new Float32Array(n), new Float32Array(n)]]));
  for (const p of partsOf(mix)) { const o = renderPart(S, mix.stems, p); if (!o) continue; const s = mix.stems[p.stem], b = bus[part(s.tracks[p.track], p.layer)]; mixInto(b[0], o.l, o.at, s.gain ?? 1); mixInto(b[1], o.r, o.at, s.gain ?? 1); }
  const sum = [0, 1].map(c => { const x = new Float32Array(n); for (const k of names) for (let i = 0; i < n; i++) x[i] += bus[k][c][i]; return x; }), dir = `test/out/stems/data/${meta.id}`; fs.mkdirSync(dir, { recursive: true });
  const save = (k, [l, r]) => { const a = Math.round(from * SR), m = Math.min(n - a, secs * SR), f = new Float32Array(2 * m); f.set(l.subarray(a, a + m), 0); f.set(r.subarray(a, a + m), m); fs.writeFileSync(`${dir}/${k}.f32`, Buffer.from(f.buffer)); };
  for (const k of names) { const r = master([sum[0].slice(), sum[1].slice(), ...bus[k]], mix); if (k === names[0]) save('mix', r.mix); save(k, r.lead); } console.log(meta.id, S.duration.toFixed(1), 's');
}
