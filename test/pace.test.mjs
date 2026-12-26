import test from 'node:test'; import assert from 'node:assert/strict'; import { Backlog, Pacer, partition } from '../src/render/engine/pace.js';
const HZ175 = 1000 / 175, NAMES = ['venue', 'band', 'crowd', 'lights', 'bounce', 'solid', 'light', 'shade', 'resolve'];
const run = (p, cost, iv, jobs, opt) => { for (let i = 0; i < jobs; i++) { for (const n of NAMES) p.took(n, cost[n]); p.next(NAMES, iv, opt); } };
test('partition keeps the order and finds the smallest worst group', () => {
  const c = [1, 1, .5, 2, .3, 2, .6, .8, .3], brute = (i, k) => k === 1 ? c.slice(i).reduce((a, b) => a + b, 0) : Math.min(...Array.from({ length: c.length - i }, (_, q) => Math.max(c.slice(i, i + q).reduce((a, b) => a + b, 0), brute(i + q, k - 1))));
  for (let k = 1; k < 6; k++) { const { groups, worst } = partition(c, k); assert.ok(Math.abs(worst - brute(0, k)) < 1e-9, 'k ' + k); for (let i = 1; i < groups.length; i++) assert.ok(groups[i] >= groups[i - 1]); const sums = new Array(k).fill(0); groups.forEach((g, i) => { sums[g] += c[i]; }); assert.ok(Math.abs(Math.max(...sums) - worst) < 1e-9); assert.equal(groups.at(-1), k - 1, 'the last refresh finishes the picture'); }
});
test('a cheap stage is drawn at every refresh, a dear one at a fraction of it, and never less than asked', () => {
  const p = new Pacer(), cheap = Object.fromEntries(NAMES.map(n => [n, .25])), dear = Object.fromEntries(NAMES.map(n => [n, 1])); p.fixed = 1; run(p, cheap, HZ175, 60); assert.equal(p.k, 1); run(p, dear, HZ175, 60); assert.ok(p.k === 3 || p.k === 4, 'k ' + p.k); run(p, dear, 1000 / 60, 200); assert.equal(p.k, 1, '60 Hz has room for all of it'); const h = new Pacer(); run(h, Object.fromEntries(NAMES.map(n => [n, 9])), HZ175, 60, { max: 6 }); assert.equal(h.k, 6);
});
test('one slow slice does not change the rate, and the rate does not flutter around a limit', () => {
  const p = new Pacer(); p.fixed = 1; const c = Object.fromEntries(NAMES.map(n => [n, .7])); run(p, c, HZ175, 200); const k = p.k; p.took('solid', 40); p.next(NAMES, HZ175); assert.equal(p.k, k); let flips = 0, last = p.k; for (let i = 0; i < 3000; i++) { for (const n of NAMES) p.took(n, .7 * (1 + .12 * Math.sin(i * 1.7))); p.next(NAMES, HZ175); if (p.k !== last) { flips++; last = p.k; } } assert.ok(flips <= 2, flips + ' changes');
});
test('missed frames make the stage give way only if that helps', () => {
  const c = Object.fromEntries(NAMES.map(n => [n, .5])), play = (p, late, jobs) => { for (let i = 0; i < jobs; i++) { for (let k = 0; k < p.k; k++) p.shown(late(p) ? .0114 : .0057, HZ175); run(p, c, HZ175, 1); } };
  const crowded = new Pacer(); crowded.fixed = 1; play(crowded, () => false, 400); const k = crowded.k, r = crowded.reserve; assert.equal(r, .2); let i = 0; play(crowded, (p) => p.reserve < .34 && ++i % 5 === 0, 4000); assert.ok(crowded.reserve > .3, 'room was needed and is kept: ' + crowded.reserve); assert.ok(crowded.k >= k);
  const blocked = new Pacer(); blocked.fixed = 1; play(blocked, () => ++i % 3 === 0, 3000); let sum = 0; for (let q = 0; q < 200; q++) { play(blocked, () => ++i % 3 === 0, 12); sum += blocked.reserve; } assert.ok(sum / 200 < .25, 'no use, so it goes back: ' + sum / 200); play(crowded, () => false, 6000); assert.ok(Math.abs(crowded.reserve - .2) < .01); assert.equal(crowded.k, k);
});
test('the stage keeps its pace when the display itself is slower than it says', () => { const p = new Pacer(); p.fixed = 1; const c = Object.fromEntries(NAMES.map(n => [n, 2])); for (let i = 0; i < 400; i++) { for (let k = 0; k < p.k; k++) p.shown(1 / 80, HZ175); run(p, c, HZ175, 1, { max: 4 }); } assert.equal(p.k, 2, 'eighty refreshes a second leave forty stage pictures'); });
test('a slow graphics card gets more refreshes per picture', () => { const p = new Pacer(); p.fixed = 1; const c = Object.fromEntries(NAMES.map(n => [n, .2])); run(p, c, HZ175, 40); assert.equal(p.k, 1); p.gpu.set('light', 4); p.gpu.set('solid', 4); assert.ok(p.peak(.8) > 8); run(p, c, HZ175, 40, { gpuFull: true, max: 6 }); assert.ok(p.k > 1); });
test('the backlog loses no time, no beat and no event', () => {
  const b = new Backlog(); let dt = 0, ev = 0, beats = 0, seenDt = 0, seenEv = 0, seenBeats = 0; for (let i = 0; i < 300; i++) { const show = { dt: .0057, onBeat: i % 50 === 0, onBar: false, events: i % 7 ? [] : [{ type: 'hit' }], songTime: i, bus: {} }; dt += show.dt; ev += show.events.length; beats += show.onBeat ? 1 : 0; b.add(show); if (i % 3 === 2) { const s = b.take(show); seenDt += s.dt; seenEv += s.events.length; seenBeats += s.onBeat ? 1 : 0; assert.equal(s.songTime, i); assert.equal(s.bus, show.bus); } }
  assert.ok(Math.abs(dt - seenDt) < 1e-9); assert.equal(ev, seenEv); assert.equal(beats, seenBeats);
});
