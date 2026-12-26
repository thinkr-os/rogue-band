// The whole band in Node, really wearing what it is told to wear (the band of characters.lab.mjs is always sculpted in its usual clothes).
import { build } from 'esbuild'; import path from 'node:path'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
import test from 'node:test'; import assert from 'node:assert/strict'; import { ANCHORS, torn } from './characters.lab.mjs'; import { EXTRAS } from '../src/render/characters/wardrobe/index.js';
const root = path.resolve(import.meta.dirname, '..').replaceAll('\\', '/'), out = `${root}/test/out/wear_lab_${process.pid}.mjs`;
await build({ stdin: { contents: `export { createBand } from '${root}/src/render/characters/band.js';`, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', plugins: [{ name: 'direct', setup(b) { b.onResolve({ filter: /^three$/ }, a => b.resolve('three/webgpu', { kind: a.kind, resolveDir: a.resolveDir })); b.onLoad({ filter: /build[\\/]pool\.js$/ }, () => ({ contents: `import { buildCharacter } from '../cast/index.js'; export const run = async (job, id, o) => job === 'character' ? buildCharacter(id, { detail: 5, wear: o?.wear }) : { data: new Uint8Array(4) };`, loader: 'js', resolveDir: root + '/src/render/characters/build' })); } }] });
const L = await import(pathToFileURL(out).href); fs.unlinkSync(out);
export const dressed = (villain, wear) => L.createBand({ anchors: ANCHORS, look: { villain, wear }, env: null, tier: 'medium', camera: null }); export { torn };
const WHO = ['vane', 'gorehorn', 'static', 'stitch', 'hollow', 'boiler', 'vesper'], KEYS = Object.keys(EXTRAS).filter(k => k !== 'none');
/** The villain leads and the rest of the band is the same three, so in as many rounds as there are extras all four of them have worn everything. */
export const plays = (lead) => test(`the band of ${lead} plays in every extra`, async () => {
  const seen = new Set(); let most = 0, at = ''; for (let r = 0; r < KEYS.length; r++) { const wear = Object.fromEntries(WHO.map((w, i) => [w, { extra: KEYS[(r + i) % KEYS.length] }])), band = await dressed(lead, wear); for (const p of Object.values(band.performers)) seen.add(p.fig.id + wear[p.fig.id].extra); const t = torn(band, { from: 8, to: 12 }); assert.ok(t.worst < .2, `an edge stretched by ${t.worst.toFixed(3)} m: ${t.where} ${JSON.stringify(wear)}`); if (t.worst > most) { most = t.worst; at = t.where; } band.dispose(); }
  assert.equal(seen.size, 4 * KEYS.length, 'everything on everybody'); console.log(`${lead}: worst edge ${most.toFixed(3)} m, ${at}`);
});
