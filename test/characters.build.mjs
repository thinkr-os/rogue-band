// How long every character takes to sculpt, per part, and a fingerprint of the mesh.  node test/characters.build.mjs [ids] [--detail=1.12] [--parts]
import { build } from 'esbuild'; import { pathToFileURL } from 'node:url'; import { createHash } from 'node:crypto';
const A = process.argv.slice(2), opt = (k, d) => { const a = A.find(a => a.startsWith('--' + k)); return a ? a.split('=')[1] ?? true : d; }, out = `test/out/chr_build${process.pid}.mjs`;
await build({ entryPoints: ['src/render/characters/cast/index.js'], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' }); const { CAST, buildCharacter } = await import(pathToFileURL(out).href);
const ids = A.filter(a => !a.startsWith('--')); let sum = 0; for (const id of ids.length ? ids : Object.keys(CAST)) {
  let best = 1e9, d; for (let i = 0; i < +opt('runs', 1); i++) { const t = performance.now(); d = buildCharacter(id, { detail: +opt('detail', 1.12) }); best = Math.min(best, performance.now() - t); } sum += best; const h = createHash('md5'); for (const k of ['pos', 'nrm', 'col', 'mt', 'fx', 'si', 'sw', 'idx']) h.update(Buffer.from(d[k].buffer, d[k].byteOffset, d[k].byteLength));
  console.log(id.padEnd(9), best.toFixed(0).padStart(6), 'ms', String(d.idx.length / 3).padStart(7), 'tris', d.pos.length / 3, 'verts lod', d.lod.map(l => l.length / 3).join(' '), 'shadow', d.shadow.length / 3, h.digest('hex').slice(0, 8)); if (opt('parts')) console.log('   ', d.prof.map(p => p.join(':')).join(' | '));
} console.log('sum', sum.toFixed(0), 'ms'); (await import('node:fs')).unlinkSync(out);
