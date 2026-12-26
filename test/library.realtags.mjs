// Manual probe: reads tag byte ranges of a FEW real files (never the whole library). node test/library.realtags.mjs <listing.tsv> <root> [count] [offset]
import fs from 'node:fs'; import path from 'node:path'; import { readTags } from '../src/library/tags/index.js';
const [, , listing, root, count = 5, offset = 0] = process.argv;
const L = fs.readFileSync(listing, 'utf8').trim().split('\n').map(l => l.split('\t')[1]); const step = Math.floor(L.length / 15);
for (let i = +offset; i < +offset + +count; i++) {
  const p = L[(i * step + 7) % L.length], b = await fs.openAsBlob(path.join(root, p)), t0 = performance.now();
  const t = await readTags(b); const ms = (performance.now() - t0).toFixed(0);
  console.log(p.split('/').pop(), '\n   ', JSON.stringify({ ...t, picture: t.picture ? `${t.picture.mime} ${(t.picture.data.length / 1024).toFixed(0)}KB` : undefined }), `${(b.size / 1048576).toFixed(1)}MB`, ms + 'ms');
}
