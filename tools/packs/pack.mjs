// Writes one pack: packs/<name>.<i>.js (base64, 2 MB each) and packs/index.js. Used by tools/packs/build.mjs and by anyone with a model to ship:
//   import { writePack } from './tools/packs/pack.mjs'; writePack('name', buffer, { licence, source, version })
//   node tools/packs/pack.mjs --name=x --in=model.bin --licence=MIT --source=https://…
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CHUNK = 3 << 19; // a multiple of 3, so every file is whole base64; beside the running menu 8 MB of text held the main thread for about 19 ms
const put = (f, s) => { const t = `${f}.${process.pid}.tmp`; fs.writeFileSync(t, s); for (let k = 0; ; k++) try { fs.renameSync(t, f); return; } catch (e) { if (k > 40) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); } }; // Windows refuses while somebody reads
export function writePack(name, buffer, info = {}, dir = path.join(root, 'packs')) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('pack names are a-z 0-9 -'); const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer), files = Math.max(1, Math.ceil(buf.length / CHUNK)), sha256 = []; fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < files; i++) { const b = buf.subarray(i * CHUNK, (i + 1) * CHUNK); sha256.push(crypto.createHash('sha256').update(b).digest('hex').slice(0, 16)); put(path.join(dir, `${name}.${i}.js`), `ROGUE_PACK("${name}",${i},${files},"${b.toString('base64')}")`); }
  for (const f of fs.readdirSync(dir)) { const m = f.match(/^(.+)\.(\d+)\.js$/); if (m && m[1] === name && +m[2] >= files) fs.unlinkSync(path.join(dir, f)); }
  put(path.join(dir, `${name}.json`), JSON.stringify({ bytes: buf.length, files, chunk: CHUNK, ...info, sha256 }, null, 1)); writeIndex(dir);
  console.log(`pack ${name}: ${(buf.length / 1e6).toFixed(1)} MB in ${files} files`);
}
/** Every pack has its own .json, so several builders can add packs at the same time. */
export function writeIndex(dir = path.join(root, 'packs')) { const all = {}; for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) all[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); put(path.join(dir, 'index.js'), `ROGUE_PACKS(${JSON.stringify(all)})`); }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const { name, in: file, ...info } = Object.fromEntries(process.argv.slice(2).map(a => { const i = a.indexOf('='); return [a.slice(2, i), a.slice(i + 1)]; })); if (!name || !file) { console.error('--name= and --in= are needed'); process.exit(1); } writePack(name, fs.readFileSync(file), info); }
