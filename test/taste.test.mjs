// Hearing a song before choosing it: the best seconds, one after the other for a set, and silence the moment somebody looks away.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Taste, tasteOf, SECONDS, OF_SET } from '../src/app-taste.js'; import { pickClip } from '../src/game/clip.js'; import { fakeChart } from './lib/fakeChart.js';
/** A loudspeaker that runs forty times too fast. */
class Player { #t = 0; #at = 0; paused = true; volume = 1; duration = 180; ended = false; constructor(log) { this.log = log; } set src(u) { this.url = u; setTimeout(() => this.onloadedmetadata?.(), 1); }
  get currentTime() { return this.paused ? this.#t : this.#t + (performance.now() - this.#at) / 1000 * 40; } set currentTime(t) { this.#t = t; this.#at = performance.now(); }
  async play() { if (this.broken) throw new Error('no'); this.paused = false; this.#at = performance.now(); this.log.push(+this.#t.toFixed(2)); } pause() { this.#t = this.currentTime; this.paused = true; } removeAttribute() { } }
const chart = fakeChart({ seed: 3 }), library = { getBlob: async () => new Blob(['x']), getChart: async (id) => id === 'none' ? null : chart };
const make = (ids, more = {}) => { const log = [], heard = [], players = []; return { log, heard, players, taste: new Taste({ library, ids, volume: () => .5, pick: pickClip, on: id => heard.push(id), make: () => { const p = Object.assign(new Player(log), more); players.push(p); return p; }, ...more.o }) }; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

test('it starts at the piece the game itself would cut, a breath before the bar', () => {
  const long = { ...chart, duration: chart.duration }, c = pickClip(long, { seconds: SECONDS, difficulty: 'hard', seed: 1 }), t = tasteOf(long, long.duration, { difficulty: 'hard', pick: pickClip }); assert.ok(c.end - c.start < SECONDS * 1.6); assert.ok(Math.abs(t.from - Math.max(0, c.start - .3)) < 1e-9); assert.ok(t.from + t.seconds <= long.duration);
  assert.equal(tasteOf(null, 200).from, 200 * .32 - .3); assert.equal(tasteOf(null, 20).from, 0); assert.ok(tasteOf(null, 9).seconds < 9); assert.equal(tasteOf(null, undefined).seconds, SECONDS);
});
test('one song comes round again from the same place', async () => {
  const a = make(['s1']); const run = a.taste.run(); await wait(1500); await a.taste.stop(); assert.equal(await run, true); assert.ok(a.log.length >= 2, a.log.join()); assert.equal(new Set(a.log).size, 1); assert.equal(a.players.length, 1); assert.ok(a.players[0].paused);
});
test('a set is heard song by song, a few seconds each, and starts over', async () => {
  const a = make(['s1', 's2', 's3']); assert.equal(a.taste.seconds, OF_SET); const run = a.taste.run(); await wait(3300); await a.taste.stop(); await run; assert.deepEqual(a.heard.slice(0, 4), ['s1', 's2', 's3', 's1']);
});
test('looking away before the file is open plays nothing, and stopping twice is fine', async () => {
  const a = make(['s1']), run = a.taste.run(); a.taste.stop(); await a.taste.stop(); assert.equal(await run, true); await wait(30); assert.deepEqual(a.log, []); assert.deepEqual(a.heard, []);
});
test('a song that cannot be heard is passed over, and nothing at all says so', async () => {
  const gone = make(['s1', 'x', 's2'], { o: { library: { ...library, getBlob: async (id) => { if (id === 'x') throw new Error('missing'); return new Blob(['x']); } } } }), run = gone.taste.run(); await wait(2600); await gone.taste.stop(); await run; assert.deepEqual(gone.heard.slice(0, 3), ['s1', 's2', 's1']);
  assert.equal(await make(['s1', 's2'], { broken: true }).taste.run(), false);
});
