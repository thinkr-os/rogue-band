// Every character: vertices at the same point must move together, or a cap or a seam flies off when the chains swing.  node test/characters.seams.mjs
import { build } from 'esbuild'; import { readFileSync, unlinkSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const out = `test/out/chr_cast${process.pid}.mjs`; await build({ entryPoints: ['src/render/characters/cast/index.js'], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
if (process.env.BREAK) { const a = readFileSync(out, 'utf8'), b = a.replace(/tb\.ts\[vi\] \* L/, 'Math.floor(vi / 8) / 14 * L'); if (a === b) throw new Error('nothing to break'); writeFileSync(out, b); } // proves the check can fail
const { CAST, buildCharacter } = await import(pathToFileURL(out).href); unlinkSync(out); let bad = 0; // a file of its own, so several runs can share the work
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CAST)) {
  const d = buildCharacter(id, { detail: .5 }), A = d.attrs || d, P = A.position || d.pos, I = A.skinIndex || d.si, W = A.skinWeight || d.sw, n = P.length / 3, k = W.length / n, at = new Map(); let worst = 0, torn = 0, pairs = 0, ex = [], sum = 0;
  const tot = (i) => { const m = {}; let s = 0; for (let e = 0; e < k; e++) { const w = W[i * k + e]; if (w) { m[I[i * k + e]] = (m[I[i * k + e]] || 0) + w; s += w; } } return [m, s]; };
  // connected through the index buffer or not does not matter: a cap shares its ring's points exactly
  for (let i = 0; i < n; i++) { const key = [0, 1, 2].map(e => Math.round(P[i * 3 + e] * 1e6)).join(), j = at.get(key); const [a, sa] = tot(i); if (!(sa > 0)) sum++; if (j === undefined) { at.set(key, i); continue; } pairs++; const [b, sb] = tot(j); let diff = 0; for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) diff += Math.abs((a[q] || 0) / sa - (b[q] || 0) / sb) / 2; if (diff > .25) { torn++; if (ex.length < 3) ex.push([...P.slice(i * 3, i * 3 + 3)].map(v => +v.toFixed(3)).join(',')); } worst = Math.max(worst, diff); }
  bad += torn + sum; console.log(id.padEnd(9), n, 'verts', 'k', k, 'coincident', pairs, 'torn', torn, 'worst', worst.toFixed(2), 'unweighted', sum, ex.join(' | '));
}
process.exit(bad ? 1 : 0);
