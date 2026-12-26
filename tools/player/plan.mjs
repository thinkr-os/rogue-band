// Works out how "Full band setup.html" turns the original downloads into packs/ without Python: which bytes of the original go where, and what must come out.
//   node tools/packs/build.mjs                                          (once: makes packs/ the long way and keeps the originals)
//   node tools/player/plan.mjs [--packs=packs] [--dl=test/out/band/dl]  → tools/player/plan.json
// The packs are the published weights rearranged, never changed, so a list of copies is enough. Every 1.5 MB that comes out is checked against its SHA-256.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { root } from '../packs/pack.mjs';
import stems from '../packs/stems.recipe.mjs'; import words from '../packs/words.recipe.mjs';
const o = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v]; })), packs = path.resolve(root, o.packs || 'packs'), dl = path.resolve(root, o.dl || 'test/out/band/dl');
const find = (to) => [path.join(dl, to), path.join(dl, path.basename(to))].find(f => fs.existsSync(f)) || (() => { throw new Error('not downloaded: ' + to); })(), sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const unpack = (name, info) => Buffer.concat(Array.from({ length: info.files }, (_, i) => Buffer.from(fs.readFileSync(path.join(packs, `${name}.${i}.js`), 'latin1').match(/"([A-Za-z0-9+/=]*)"\)$/)[1], 'base64')));
/** Ops, in order of the output: ['b', base64] own bytes · ['c', from, length] copy · ['q', from, blocks] blocks of 5-bit weights, sorted by kind (see words/recipe.mjs) · ['h', from, count] floats to half floats · ['z', n] zeros. */
const copies = (pack, src) => {
  const L = pack.readUInt32LE(0), ops = [['b', pack.subarray(0, 4 + L).toString('base64')]]; let at = 4 + L, hint = 0;
  for (const [k, [n, shape]] of Object.entries(JSON.parse(pack.subarray(4, 4 + L)).tensors)) { const len = 2 * shape.reduce((a, b) => a * b, 1); if (4 + L + 2 * n !== at) throw new Error(k + ' is not where I expected it'); const bytes = pack.subarray(at, at + len); let p = src.indexOf(bytes, hint); if (p < 0) p = src.indexOf(bytes); if (p < 0) throw new Error(k + ' is not in the original'); const l = ops.at(-1); if (l[0] === 'c' && l[1] + l[2] === p) l[2] += len; else ops.push(['c', p, len]); at += len; hint = p + len; }
  return ops;
};
const whisper = (pack, src) => { // walks the ggml file the way src/vocals/chart/words/recipe.mjs does
  const L = pack.readUInt32LE(0), body = Math.ceil((4 + L) / 16) * 16, ops = [['b', pack.subarray(0, body).toString('base64')]]; let p = 4, at = 0; const i32 = () => { const v = src.readInt32LE(p); p += 4; return v; }, pad = (n) => { at += n; const z = (16 - at % 16) % 16; if (z) { ops.push(['z', z]); at += z; } };
  const h = Array.from({ length: 11 }, i32), nm = i32(), nf = i32(); p += 4 * nm * nf; const count = i32(), lengths = Buffer.alloc(count), text = []; for (let i = 0; i < count; i++) { const n = lengths[i] = i32(); text.push(src.subarray(p, p + n)); p += n; } const all = Buffer.concat(text); ops.push(['b', lengths.toString('base64')]); pad(count); ops.push(['b', all.toString('base64')]); pad(all.length);
  while (p < src.length) { const nd = i32(), nl = i32(), type = i32(), n = Array.from({ length: nd }, i32).reduce((a, b) => a * b, 1); p += nl; if (type === 6) { const nb = n / 32; ops.push(['q', p, nb]); pad(nb * 22 + (nb & 1) * 2); p += nb * 22; } else if (type === 1) { ops.push(['c', p, 2 * n]); pad(2 * n); p += 2 * n; } else { ops.push(['h', p, n]); pad(2 * n); p += 4 * n; } }
  return ops;
};
const plan = []; for (const [r, how] of [[stems.find(r => r.name === 'stems-band'), copies], [stems.find(r => r.name === 'stems-guitar'), copies], [words[0], whisper]]) {
  const info = JSON.parse(fs.readFileSync(path.join(packs, r.name + '.json'), 'utf8')), f = r.files[0], src = fs.readFileSync(find(f.to)); if (sha(src) !== f.sha256) throw new Error(f.to + ' is not the file the recipe names'); const pack = unpack(r.name, info), ops = how(pack, src);
  plan.push({ name: r.name, url: f.url, bytes: f.bytes, info, sha256: Array.from({ length: info.files }, (_, i) => sha(pack.subarray(i * info.chunk, (i + 1) * info.chunk))), ops }); console.log(r.name, ops.length, 'steps,', info.files, 'files');
}
fs.writeFileSync(path.join(root, 'tools/player/plan.json'), JSON.stringify(plan)); console.log((fs.statSync(path.join(root, 'tools/player/plan.json')).size / 1024).toFixed(0), 'KB');
