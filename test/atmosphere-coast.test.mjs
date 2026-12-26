// node --test test/atmosphere-coast.test.mjs   The coast with its headland, as the game builds it (the other venue tests build it without land): every vertex a number, tents off the paths and off the cliff.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createVenue, engine, Sky } from './venues-lib.mjs';
class Outdoors extends Sky { mode = 'outdoor'; asked = {}; addOcean(o) { this.asked.ocean = o; } addGrass(o) { this.asked.grass = o; } addParticles() { } addPlants() { } addFlags() { } bakeShelter() { } }
for (const tier of ['low', 'medium', 'high']) test(`coast, ${tier}: nothing broken in the set`, () => {
  const sky = new Outdoors(), v = createVenue('coast', { engine: engine(), atmosphere: sky, tier, seed: 5 }), bad = new Set(); let tris = 0, camp = null;
  v.group.traverse(o => { if (!o.isMesh) return; if (o.name === 'camp') camp = o; tris += (o.geometry.index?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1); for (const [k, a] of Object.entries({ ...o.geometry.attributes, inst: o.instanceMatrix, paint: o.instanceColor })) if (a && a.array.some(x => !Number.isFinite(x))) bad.add(`${o.name} ${k}`); });
  assert.deepEqual([...bad], []); assert.ok(tris < 9e5, `${tris} triangles`); assert.ok(camp && camp.count > 15, 'tents');
  const g = sky.asked.grass, m = camp.instanceMatrix.array; for (let i = 0; i < camp.count; i++) { const x = m[i * 16 + 12], z = m[i * 16 + 14]; assert.ok(g.height(x, z) > -5, 'a tent in the sea'); assert.ok(!(Math.abs(x) < 16 && z > -12 && z < 28), `a tent on the dance floor at ${x},${z}`); }
  assert.equal(sky.asked.ocean.shore(-46, -92), 0, 'rock where the stack stands'); assert.ok(sky.asked.ocean.shore(0, -140) > 20, 'open water'); v.dispose();
});
