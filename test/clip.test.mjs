import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { pickClip, joinClips, riffGoal, blendGoal, goalAt, GameSession, Rival } from '../src/game/index.js';
import { splice } from '../src/audio/splice.js'; import { fakeChart } from './lib/fakeChart.js'; import { DIFFICULTIES } from '../src/core/types.js';
const charts = [1, 2, 3, 4, 5, 6].map(seed => ({ ...fakeChart({ seed, duration: 180 }), songId: 's' + seed }));
const run = (chart, difficulty, skill, seed = 3) => { const s = new GameSession({ chart, difficulty, loot: 'off', assist: { noFail: true } }), r = new Rival({ session: s, skill, seed }); for (let i = -60; i / 60 < chart.duration + 1; i++) { r.update(i / 60); s.update(i / 60); } return s.finish(); };

test('a clip is whole bars out of the song, about as long as asked, and the same one every time', () => {
  for (const c of charts) for (const seconds of [30, 45, 80]) { if (c.duration < seconds * 1.25) continue; const a = pickClip(c, { seconds, seed: 9 }), b = pickClip(c, { seconds, seed: 9 }); assert.deepEqual(a, b); assert.ok(Math.abs(a.end - a.start - seconds) < 4, `${a.end - a.start} for ${seconds}`); assert.ok(a.start >= 0 && a.end <= c.duration + .01); assert.ok(c.tracks.guitar.medium.filter(n => n.t >= a.start && n.t < a.end).length > 10); }
  const short = { ...charts[0], duration: 40 }; assert.deepEqual(pickClip(short, { seconds: 45 }), { start: 0, end: 40 });
});
test('three pieces become one song: every note where it is heard, bars in step, sections without holes', () => {
  const pieces = charts.slice(0, 3).map((chart, i) => ({ chart, ...pickClip(chart, { seconds: 30, seed: i }), title: 'Song ' + i })), { chart, parts } = joinClips(pieces);
  for (const d of DIFFICULTIES) { const want = pieces.flatMap((p, i) => p.chart.tracks.guitar[d].filter(n => n.t >= p.start - .02 && n.t < p.end - .03).map(n => n.t - parts[i].from + parts[i].at)), got = chart.tracks.guitar[d]; assert.equal(got.length, want.length); got.forEach((n, i) => { assert.ok(Math.abs(n.t - want[i]) < 1e-3); if (i) assert.ok(n.t >= got[i - 1].t); }); }
  assert.ok(chart.tracks.guitar.medium[0].t >= .5, 'time to look before the first note'); chart.sections.forEach((s, i) => { assert.ok(s.end > s.t); assert.ok(Math.abs(s.t - (i ? chart.sections[i - 1].end : 0)) < 1e-6); }); assert.ok(Math.abs(chart.sections.at(-1).end - chart.duration) < 1e-6);
  const b = chart.tempo.beats; for (let i = 1; i < b.length; i++) assert.ok(b[i] > b[i - 1], `beats run backwards at ${i}`); pieces.forEach((p, i) => { const one = p.start - parts[i].from + parts[i].at, k = b.findIndex(t => Math.abs(t - one) < .03); assert.ok(k >= 0 && k % 4 === 0, `song ${i} starts on beat ${k}`); });
  for (const p of chart.phrases) assert.ok(p.end <= chart.duration && p.end > p.t); assert.equal(chart.energy.values.length, Math.ceil(chart.duration / chart.energy.hop - 1e-6)); const done = run(chart, 'medium', 1); assert.equal(done.misses, 0); assert.ok(done.fc);
});
test('the sound is cut exactly where the notes are', () => {
  const rate = 8000, song = (k) => { const d = new Float32Array(rate * 60).map((_, i) => i / rate + k * 100); return { numberOfChannels: 1, getChannelData: () => d }; }, parts = [{ from: 10, to: 20, at: 0, in: 0, out: 0, audio: song(0) }, { from: 30, to: 35, at: 12, in: .5, out: .5, audio: song(1) }], b = splice(parts, { sampleRate: rate, seconds: 17 }), f = new Float32Array(b, 44), at = (t) => f[Math.round(t * rate) * 2];
  assert.equal(b.byteLength, 44 + 17 * rate * 8); assert.ok(Math.abs(at(0) - 10) < 1e-3); assert.ok(Math.abs(at(9.5) - 19.5) < 1e-3); assert.equal(at(11), 0); assert.ok(Math.abs(at(14) - 132) < 1e-2); assert.ok(at(12.1) < at(13)); assert.equal(new Uint8Array(b)[20], 3);
});
test('the riff score asks for what it says: playing better than the line beats it, playing worse does not', () => {
  let cost = 0; for (const c of charts.slice(0, 4)) for (const difficulty of ['easy', 'medium', 'hard']) for (const percent of [70, 85, 94]) {
    const cl = pickClip(c, { seconds: 45, difficulty, seed: 4 }), { chart } = joinClips([{ chart: c, ...cl }]), t0 = performance.now(), g = riffGoal({ chart, difficulty, percent, seed: 2 }); cost = Math.max(cost, performance.now() - t0); assert.deepEqual(riffGoal({ chart, difficulty, percent, seed: 2 }).points, g.points);
    assert.ok(run(chart, difficulty, 1).score > g.points, 'a clean run always beats it'); assert.ok(run(chart, difficulty, .02).score < g.points, 'a hopeless one never'); for (let i = 1; i < g.curve.length; i++) assert.ok(g.curve[i] >= g.curve[i - 1] - 1e-6);
  }
  console.log(`worst goal took ${cost.toFixed(0)} ms`); const { chart } = joinClips([{ chart: charts[0], ...pickClip(charts[0], { seconds: 45 }) }]), e = riffGoal({ chart, difficulty: 'easy', percent: 85 }), h = riffGoal({ chart, difficulty: 'hard', percent: 85 }), m = blendGoal(h, e, 20); assert.ok(Math.abs(goalAt(m, 20) - goalAt(h, 20)) < 1); assert.ok(m.points < h.points && m.points > e.points);
});
