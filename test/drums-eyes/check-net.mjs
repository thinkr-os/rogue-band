// Does the WASM runner compute what PyTorch computes? node test/drums-eyes/check-net.mjs <folder written by export.py> [t,s,m]
import fs from 'node:fs'; import { Kernel, Net } from '../../src/drums/eyes/net/net.js';
const D = process.argv[2];
for (const kind of ['relaxed', 'simd']) for (const s of (process.argv[3] || 't,s,m').split(',')) {
  const k = await Kernel.create(kind), net = new Net(k, new Uint8Array(fs.readFileSync(`${D}/${s}.eye`))), f = (p) => { const b = fs.readFileSync(p); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
  const x = f(`${D}/${s}.in`), y = f(`${D}/${s}.out`); const t = [];
  for (let i = 0; i < 20; i++) { k.f(net.input, x.length).set(x); const a = performance.now(); net.run(); t.push(performance.now() - a); }
  const out = [...net.output(0), ...net.output(1)]; let e = 0, m = 0; out.forEach((v, i) => { e = Math.max(e, Math.abs(v - y[i])); m = Math.max(m, Math.abs(y[i])); }); t.sort((a, b) => a - b);
  console.log(kind, s, 'worst difference', e.toFixed(5), 'of', m.toFixed(3), '| min', t[0].toFixed(1), 'median', t[10].toFixed(1), 'ms', '| memory', (k.top / 1e6).toFixed(1), 'MB');
}
