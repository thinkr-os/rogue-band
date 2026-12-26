import test from 'node:test'; import assert from 'node:assert/strict'; import { SpanTimer } from '../src/render/engine/profiler.js';
/** What three's pool does with a timer: every pass opens a query, a readback closes it and widens [begin, finish]. */
const pass = (t) => { t.pending++; }, read = (t, from, to) => { if (t.begin === null || from < t.begin) t.begin = from; if (t.finish === null || to > t.finish) t.finish = to; t.pending--; }, ms = (x) => BigInt(Math.round(x * 1e6));
test('passes belong to the slice that issued them, even when a readback falls between the slices', () => {
  for (const early of [false, true]) {
    const t = new SpanTimer({ timers: new Set() }); pass(t); pass(t); t.mark('lights'); if (early) { read(t, ms(0), ms(.2)); read(t, ms(.2), ms(.5)); } pass(t); t.mark('g-buffer'); pass(t); t.mark('overlay');
    if (!early) { read(t, ms(0), ms(.2)); read(t, ms(.2), ms(.5)); } read(t, ms(5), ms(7)); read(t, ms(7), ms(7.3)); const r = t.read();
    assert.equal(t.pending, 0); assert.deepEqual(Object.fromEntries(Object.entries(r.passes).map(([k, v]) => [k, +v.toFixed(3)])), { lights: .5, 'g-buffer': 2, overlay: .3 }, 'early ' + early); assert.ok(Math.abs(r.total - 2.8) < 1e-9, 'waiting in between does not count');
  }
});
test('passes that overlap on the card are counted once', () => { const t = new SpanTimer({ timers: new Set() }); pass(t); t.mark('a'); pass(t); t.mark('b'); read(t, ms(0), ms(2)); read(t, ms(1), ms(3)); assert.ok(Math.abs(t.read().total - 3) < 1e-9); });
