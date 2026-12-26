import test from 'node:test'; import assert from 'node:assert/strict'; import { RefreshMeter, beat, nearRate } from '../src/render/engine/display.js';
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** seconds of frames on a display of `hz`, of which the share `miss` arrives a refresh late; stamps wander by `jitter` ms */
const run = (m, hz, secs, miss = 0, busy = 2, jitter = .05) => { const seen = new Set(); for (let t = 0; t < secs;) { let n = 1; while (rnd() < miss && n < 5) n++; const raw = n / hz + (rnd() - .5) * jitter / 1000; t += raw; seen.add(m.add(raw, busy)); } return [...seen]; };
test('the beat is found under missed refreshes', () => { const a = []; for (let i = 0; i < 90; i++) a.push((i % 10 < 3 ? 1 : i % 10 < 8 ? 2 : 3) / 175); assert.equal(nearRate(1 / beat(a)), 175); });
test('a 175 Hz display stays one however many refreshes are missed', () => { for (const miss of [0, .1, .3, .5, .7, .85]) for (const busy of [2, 5, 9, 12]) { const m = new RefreshMeter(175); assert.deepEqual(run(m, 175, 60, miss, busy, .3), [175], `${miss} ${busy}`); } });
test('every second refresh missed for ten seconds on end does not halve the rate', () => { const m = new RefreshMeter(175); for (let i = 0; i < 870; i++) m.add(2 / 175, 3); assert.equal(m.hz, 175); });
test('a window moved to another display is noticed', () => { const m = new RefreshMeter(175); run(m, 60, 6); assert.equal(m.hz, 60); run(m, 144, 3); assert.equal(m.hz, 144); run(m, 120, 6); assert.equal(m.hz, 120); run(m, 60, 30); assert.equal(m.hz, 60, 'an exact half takes longer'); });
test('a display that starts out too slow is corrected within two seconds', () => { const m = new RefreshMeter(60); run(m, 175, 2); assert.equal(m.hz, 175); });
