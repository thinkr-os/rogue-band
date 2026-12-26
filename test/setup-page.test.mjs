// "Full band setup": the plan is sound, and following it gives exactly the packs. Small made-up files; the real downloads are tested by test/setup-page-live.mjs.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { pieces, step, sha256 } from '../tools/player/setup.js'; import { f16 } from '../src/vocals/chart/words/recipe.mjs'; import stems from '../tools/packs/stems.recipe.mjs'; import words from '../tools/packs/words.recipe.mjs';
const PLAN = JSON.parse(fs.readFileSync(new URL('../tools/player/plan.json', import.meta.url), 'utf8')), size = ([k, a, n]) => k === 'b' ? Buffer.from(a, 'base64').length : k === 'z' ? a : k === 'c' ? n : k === 'q' ? n * 22 + (n & 1) * 2 : n * 2, reads = ([k, a, n]) => k === 'c' ? a + n : k === 'q' ? a + n * 22 : k === 'h' ? a + n * 4 : 0;
const collect = async (plan, src) => { const out = []; for await (const b of pieces(plan, async (at, n) => new Uint8Array(src.subarray(at, at + n)))) out.push(Buffer.from(b)); return out; };
test('every pack of the plan is as long as it says and stays inside its download', () => {
  assert.deepEqual(PLAN.map(p => p.name), ['stems-band', 'stems-guitar', 'words']);
  for (const p of PLAN) { assert.equal(p.ops.reduce((n, o) => n + size(o), 0), p.info.bytes, p.name); assert.ok(Math.max(...p.ops.map(reads)) <= p.bytes, p.name); assert.equal(Math.ceil(p.info.bytes / p.info.chunk), p.info.files); assert.equal(p.sha256.length, p.info.files); p.sha256.forEach((h, i) => assert.ok(h.startsWith(p.info.sha256[i]))); }
});
test('the plan and the recipes for developers name the same downloads', () => { for (const p of PLAN) { const r = [...stems, ...words].find(r => r.name === p.name); assert.equal(p.url, r.files[0].url); assert.equal(p.bytes, r.files[0].bytes); assert.equal(p.info.version, r.info.version); assert.ok(p.url.startsWith('https://huggingface.co/')); } });
test('steps: own bytes, zeros, copies, sorted blocks and half floats', async () => {
  const src = Buffer.from(Array.from({ length: 400 }, (_, i) => i * 7 & 255)), read = async (at, n) => new Uint8Array(src.subarray(at, at + n)), hex = (b) => Buffer.from(b).toString('hex');
  assert.equal(hex(await step(['b', 'AQID'], read)), '010203'); assert.equal(hex(await step(['z', 3], read)), '000000'); assert.equal(hex(await step(['c', 5, 9], read)), src.subarray(5, 14).toString('hex'));
  const q = Buffer.from(await step(['q', 10, 3], read)); assert.equal(q.length, 68); for (let k = 0; k < 3; k++) { const at = 10 + 22 * k; assert.deepEqual(q.subarray(16 * k, 16 * k + 16), src.subarray(at + 6, at + 22)); assert.deepEqual(q.subarray(48 + 4 * k, 52 + 4 * k), src.subarray(at + 2, at + 6)); assert.deepEqual(q.subarray(60 + 2 * k, 62 + 2 * k), src.subarray(at, at + 2)); } assert.equal(hex(q.subarray(66)), '0000');
  const v = [0, -0, 1, -2.5, 65504, 1e9, 6e-8, 1e-5, .333251953125, .1], f = Buffer.alloc(40); v.forEach((x, i) => f.writeFloatLE(x, 4 * i)); const h = Buffer.from(await step(['h', 0, 10], async (a, n) => new Uint8Array(f.subarray(a, a + n)))); v.forEach((x, i) => assert.equal(h.readUInt16LE(2 * i), f16(Math.fround(x)), String(x))); await assert.rejects(step(['?', 0], read), /unknown step/);
});
test('pieces are cut at the chunk size, whatever the steps look like', async () => {
  const src = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * i) & 255)), ops = [['b', 'AAEC'], ['c', 100, 3000], ['z', 5], ['c', 0, 40], ['c', 4000, 1000]], want = Buffer.concat([Buffer.from([0, 1, 2]), src.subarray(100, 3100), Buffer.alloc(5), src.subarray(0, 40), src.subarray(4000, 5000)]);
  for (const chunk of [3, 48, 999, 4048, 1 << 20]) { const got = await collect({ ops, info: { chunk } }, src); assert.ok(got.slice(0, -1).every(b => b.length === chunk)); assert.ok(Buffer.concat(got).equals(want), 'chunk ' + chunk); }
  assert.equal(await sha256(new Uint8Array([1, 2, 3])), '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81');
});
