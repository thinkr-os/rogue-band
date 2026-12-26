// Charts from the real chart builder (src/drums/chart), made from the demo songs' own drum scores, played by robots. node --test test/drums-game-charts.test.mjs     Strikes are simulated.
import test from 'node:test'; import assert from 'node:assert/strict';
import { demos, drumsFromHits } from './drums-chart.lib.mjs'; import { robot } from './drums-game-lib.mjs'; import { DIFFICULTIES } from '../src/core/types.js'; import { GameSession, RobotDrummer } from '../src/game/index.js';
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
for (const song of demos()) test(`${song.id}: every difficulty can be played from start to end`, () => {
  const chart = drumsFromHits(song.chart, song.hits), rows = [];
  for (const difficulty of DIFFICULTIES) {
    const raw = chart.tracks.drums[difficulty], what = `${song.id} ${difficulty}`; assert.ok(raw.length > 20, what + ': has notes');
    const a = robot(chart, { difficulty, skill: 1 }).res; assert.ok(a.fc && a.percent === 100, `${what}: ${a.misses} missed by a perfect player`); assert.equal(a.total, raw.length, what + ': no note gets lost');
    const cam = [1, 2, 3].map(robotSeed => robot(chart, { difficulty, skill: 1, camera: true, robotSeed }).res), mid = [1, 2, 3].map(robotSeed => robot(chart, { difficulty, skill: .6, camera: true, robotSeed }).res);
    for (const r of cam) assert.ok(!r.failed && r.percent > 85, `${what}: a perfect drummer on a camera gets ${r.percent.toFixed(1)}%`);
    rows.push(`${difficulty} ${raw.length} notes, camera ${mean(cam.map(r => r.percent)).toFixed(0)}% ${mean(cam.map(r => r.stars)).toFixed(1)}*, middling ${mean(mid.map(r => r.percent)).toFixed(0)}% failed ${mid.filter(r => r.failed).length}/3`);
  }
  console.log('  ' + rows.join(' | '));
});
test('a drummer can change the difficulty in the middle of a song', () => {
  const song = demos()[1], chart = drumsFromHits(song.chart, song.hits), plan = [[20.13, 'expert'], [31.7, 'beginner'], [45.02, 'medium']];
  for (const [skill, camera] of [[1, false], [1, true], [.6, true]]) for (let seed = 1; seed <= 3; seed++) {
    const s = new GameSession({ chart, track: 'drums', difficulty: 'easy', seed, loot: 'solo', assist: { noFail: true } }), r = new RobotDrummer({ session: s, skill, camera, seed }), what = `skill ${skill}${camera ? ' camera' : ''} seed ${seed}`; let k = 0, seen = -1;
    s.on('*', e => { if (e.type === 'miss' && skill === 1 && !camera) assert.fail(`${what}: missed the note at ${e.note?.t}`); });
    for (let t = -1; t < chart.duration + 2; t += 1 / 60) {
      if (plan[k] && t >= plan[k][0]) { const before = s.state.score; assert.equal(s.setDifficulty(plan[k][1]), plan[k][1]); assert.equal(s.state.score, before, 'the score stays'); k++; }
      r.update(t); s.update(t); assert.ok(s.state.hits + s.state.misses >= seen); seen = s.state.hits + s.state.misses;
    }
    const res = s.finish(); assert.deepEqual(res.difficulties, ['easy', 'expert', 'beginner', 'medium']); assert.equal(res.hits + res.misses, res.total, what); assert.ok(res.percent > (skill === 1 ? camera ? 88 : 99.999 : 65), `${what}: ${res.percent.toFixed(1)}%`);
    for (let i = 1; i < s.notes.length; i++) assert.ok(s.notes[i].t >= s.notes[i - 1].t, 'in order');
  }
});
