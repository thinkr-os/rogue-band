// Recreates packs/ from the public originals: downloads what is missing, checks it, converts it, writes packs/<name>.*.js, packs/index.js and packs/LICENSES.md.
//   node tools/packs/build.mjs [pack …] [--force] [--check]        PYTHON=… chooses the Python (numpy and torch are needed for the conversion)
// What to build is said in tools/packs/*.recipe.mjs. Each exports default [{ name, title, files: [{ url, to, bytes, sha256 }], make({ files, out, python, root }), info: { licence, source, version }, notes }]:
// `to` is a path below test/out/band/dl/ (one new folder per source), make() turns the downloaded files into the one binary file `out`.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url'; import { root, writePack } from './pack.mjs';
const args = process.argv.slice(2), only = args.filter(a => !a.startsWith('-')), force = args.includes('--force'), check = args.includes('--check'), here = path.join(root, 'tools/packs'), dl = path.join(root, 'test/out/band/dl'), packs = path.join(root, 'packs');
const python = process.env.PYTHON || 'python', run = (...a) => execFileSync(python, a, { stdio: 'inherit' });
const sha = (f) => { const h = crypto.createHash('sha256'), fd = fs.openSync(f, 'r'), b = Buffer.alloc(4 << 20); for (let n; (n = fs.readSync(fd, b)) > 0;) h.update(b.subarray(0, n)); fs.closeSync(fd); return h.digest('hex'); };
async function fetchFile({ url, to, bytes, sha256 }) {
  const f = path.join(dl, to), part = f + '.part'; if (fs.existsSync(f) && fs.statSync(f).size === bytes && sha(f) === sha256) return f; fs.mkdirSync(path.dirname(f), { recursive: true }); console.log(`fetching ${url} (${(bytes / 1e6).toFixed(0)} MB)`);
  for (let tries = 0; ; tries++) try { // goes on where a broken download stopped
    let at = fs.existsSync(part) ? fs.statSync(part).size : 0; if (at > bytes) { fs.unlinkSync(part); at = 0; }
    if (at < bytes) { const r = await fetch(url, { headers: at ? { range: `bytes=${at}-` } : {} }); if (!r.ok) throw new Error(`HTTP ${r.status}`); if (at && r.status !== 206) { fs.unlinkSync(part); at = 0; } const out = fs.openSync(part, 'a'); try { for await (const c of r.body) fs.writeSync(out, c); } finally { fs.closeSync(out); } }
    const got = sha(part); if (got !== sha256) { fs.unlinkSync(part); throw new Error(`checksum of ${to} is ${got}, expected ${sha256}`); } fs.renameSync(part, f); return f;
  } catch (e) { if (tries >= 4) throw new Error(`${url}: ${e.message}`); console.log(`  ${e.message}, trying again`); await new Promise(r => setTimeout(r, 2000 * (tries + 1))); }
}
const recipes = []; for (const f of fs.readdirSync(here).filter(f => f.endsWith('.recipe.mjs')).sort()) recipes.push(...(await import(pathToFileURL(path.join(here, f)))).default);
for (const n of only) if (!recipes.some(r => r.name === n)) { console.error(`no recipe for "${n}". There are: ${recipes.map(r => r.name).join(', ')}`); process.exit(1); }
let missing = 0; for (const r of recipes) {
  if (only.length && !only.includes(r.name)) continue; const j = path.join(packs, r.name + '.json'), old = fs.existsSync(j) ? JSON.parse(fs.readFileSync(j, 'utf8')) : null, there = old && old.version === r.info.version && old.sha256.every((s, i) => { const f = path.join(packs, `${r.name}.${i}.js`); return fs.existsSync(f) && (!check || crypto.createHash('sha256').update(Buffer.from(fs.readFileSync(f, 'latin1').match(/"([A-Za-z0-9+/=]*)"\)$/)?.[1] || '', 'base64')).digest('hex').startsWith(s)); });
  if (there && !force) { console.log(`pack ${r.name}: there${check ? ' and whole' : ''}`); continue; } if (check) { console.log(`pack ${r.name}: ${old ? 'damaged or old' : 'missing'}`); missing++; continue; }
  const files = []; for (const f of r.files) files.push(await fetchFile(f)); const out = path.join(root, 'test/out/packs-work', r.name + '.bin'); fs.mkdirSync(path.dirname(out), { recursive: true }); await r.make({ files, out, python: run, root }); writePack(r.name, fs.readFileSync(out), r.info); fs.unlinkSync(out);
}
// packs other builders wrote with pack.mjs, without a recipe here, are listed from what their .json says
const others = fs.existsSync(packs) ? fs.readdirSync(packs).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(n => !recipes.some(r => r.name === n)).map(n => ({ name: n, ...JSON.parse(fs.readFileSync(path.join(packs, n + '.json'), 'utf8')) })) : [];
if (!check) fs.writeFileSync(path.join(packs, 'LICENSES.md'), `# What is in packs/ and under which terms\n\nWritten by \`node tools/packs/build.mjs\`. These files are for your own use on your own computer. Do not pass packs/ on: some of the models may not be redistributed.\nNo net is trained or changed here: the files are the published weights in half precision, laid out for the game's own WebGPU code.\n\n${recipes.map(r => `## ${r.name}\n\n${r.title}\n\n- Source: ${r.info.source}\n- Licence: ${r.info.licence}\n${r.files.map(f => `- Original: ${f.url}, ${f.bytes} bytes, sha256 ${f.sha256}`).join('\n')}\n${r.notes ? `\n${r.notes}\n` : ''}`).join('\n')}${others.map(o => `\n## ${o.name}\n\n- Source: ${o.source || 'not stated'}\n- Licence: ${o.licence || 'not stated'}\n`).join('')}`);
process.exitCode = missing ? 1 : 0;
