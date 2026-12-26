// Apple GPUs: what the benchmark reading means there, and a picture scale that follows missed refreshes. node --test test/engine-lazy.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { tierFromBenchmark, lazyTier, lazyClock, LAZY, MissedLoad, TIERS } from '../src/render/engine/tiers.js'; import { ScaleController } from '../src/render/engine/profiler.js';
const gpu = (vendor, architecture) => ({ backend: { isWebGPUBackend: true, device: { adapterInfo: { vendor, architecture } } } });
test('only Apple GPUs are read differently', () => { assert.ok(lazyClock(gpu('apple', 'metal-3'))); for (const v of ['nvidia', 'amd', 'intel']) assert.ok(!lazyClock(gpu(v, 'x'))); assert.ok(!lazyClock({ backend: {} })); });
test('the card the game was made on keeps its choice now that the benchmark really answers', () => { assert.equal(tierFromBenchmark(.75, 175), 'high'); });
test('an M5 Pro gets medium on its own screen and on a 60 Hz TV', () => { assert.equal(tierFromBenchmark(11.27, 120), 'low'); for (const hz of [60, 120]) assert.equal(lazyTier(11.27, hz), 'medium'); assert.equal(lazyTier(45, 60), 'low'); });
const run = (miss, secs, from = .7) => { const d = new ScaleController(), m = new MissedLoad(); d.base = 7; d.min = TIERS.medium.minScale; d.max = LAZY.scale.medium; d.scale = from; for (let i = 0; i < secs * 120; i++) d.sample(m.next(miss, 1 / 120, d.base)); return d; };
test('nothing missed: the scale stays; many missed: it sinks, without calling the tier too heavy; calm again: it comes back', () => {
  assert.equal(run(0, 60).scale, .7); assert.equal(run(.01, 60).scale, .7); const d = run(.2, 30); assert.ok(d.scale <= .41, String(d.scale)); assert.equal(d.over, 0); assert.equal(d.slack, 1);
  assert.equal(run(0, 9, .5).scale, .5); assert.equal(run(0, 20, .5).scale, .7);
});
