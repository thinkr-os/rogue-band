// Lines where nobody sings, and singing without a line: chart phrases against the annotated words (JamendoLyrics, j- charts) or the true vocal stem (multitrack songs).
//   node test/vocals-proof-ghosts.mjs <chart> …
import fs from 'node:fs'; const P = 'test/out/band/proof', J = 'test/out/band/dl/jamendo/annotations/words';
for (const s of process.argv.slice(2)) {
  const c = JSON.parse(fs.readFileSync(`${P}/charts/${s}.json`)), L = c.vocals.voices[0].phrases, jam = `${J}/${s.slice(2)}.csv`; let on; // one value per 10 ms: is somebody singing?
  const n = Math.ceil(c.duration * 100) + 200; on = new Uint8Array(n); if (s.startsWith('j-') && fs.existsSync(jam)) for (const l of fs.readFileSync(jam, 'utf8').trim().split(/\r?\n/).slice(1)) { const [a, b] = l.split(',').map(Number); on.fill(1, Math.round(a * 100), Math.round((b > a ? b : a + .3) * 100)); }
  else { const b = fs.readFileSync(`${P}/voice/${s.replace(/^[rt]-/, '')}.f0.f32`), A = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); for (let i = 0; i < n; i++) if (A[i * 2] || A[i * 2 + 1] > -38) on[i] = 1; }
  const ghost = [], cov = new Uint8Array(n); for (const l of L) { const a = Math.round(l.t * 100), b = Math.round(l.end * 100); cov.fill(1, Math.max(0, a - 20), b + 20); let k = 0; for (let i = a - 15; i < b + 15; i++) k += on[i] || 0; if (k / (b - a) < .15) ghost.push(`${l.t.toFixed(1)}-${l.end.toFixed(1)} ${c.vocals.voices[0].notes.slice(l.first, l.last + 1).map(q => q.text).filter(Boolean).join(' ').slice(0, 40)}`); }
  let miss = 0, all = 0; const holes = []; for (let i = 0; i < n; i++) if (on[i]) { all++; if (!cov[i]) { miss++; const h = holes.at(-1); if (h && i - h[1] < 60) { h[1] = i; h[2]++; } else holes.push([i, i, 1]); } }
  console.log(`${s.padEnd(32)} lines ${L.length}, where nobody sings: ${ghost.length}${ghost.length ? ' (' + ghost.join('; ') + ')' : ''} | singing without a line ${(100 * miss / all).toFixed(1)} %: ${holes.filter(h => h[2] > 60).map(h => `${(h[0] / 100).toFixed(1)}-${(h[1] / 100).toFixed(1)}`).join(', ')}`);
}
