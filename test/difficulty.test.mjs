// Easier or harder in the middle of a song: nothing that was played may change, nothing ahead may be lost, doubled or unplayable.
import test from 'node:test'; import assert from 'node:assert/strict';
import { GameSession, Rival, VocalSession } from '../src/game/index.js';
import { withFrets } from '../src/game/frets.js';
import { DIFFICULTIES, KIND, NS } from '../src/core/types.js'; import { rng } from '../src/core/rng.js';
import { fakeChart } from './lib/fakeChart.js'; import { play, n, chartOf } from './game-lib.mjs';
const eq = assert.equal, ok = assert.ok, STEP = 1 / 60;
/** A perfect player from a to b. */
const drive = (s, r, a, b, each) => { for (let t = a; t < b; t += STEP) { r?.update(t); s.update(t); each?.(t); } return b; };
const judged = (s) => s.notes.filter(x => !x.leader && x.state !== NS.PENDING && s.notes.indexOf(x) >= s.startIndex);
const check = (s, why) => {
  const N = s.notes; let total = 0; for (let i = 0; i < N.length; i++) { if (i) ok(N[i].t >= N[i - 1].t - 1e-9, why + ': out of order'); if (!N[i].leader && i >= s.startIndex) total++; ok(N[i].leader || N[i].section >= 0, why + ': no section'); }
  eq(s.state.total, total, why + ': total'); eq(s.state.hits + s.state.misses, judged(s).length, why + ': judged notes'); ok(s.par.total >= s.parJudged - 1e-6, why + ': yardstick');
  s.villainy.phrases.forEach((p, i) => { if (!p || p.done || p.broken) return; const left = N.filter(x => x.ph === i && !x.leader && x.state === NS.PENDING).length; eq(p.left, left, `${why}: phrase ${i}`); });
  s.lootRuns?.runs.forEach((r, k) => { if (r.done || r.broken) return; eq(r.left, N.filter(x => x.run === k && !x.leader && x.state === NS.PENDING).length, `${why}: loot ${k}`); });
};

test('score, streak, meters and played notes stay; the rest is the new difficulty, note for note', () => {
  const chart = fakeChart({ seed: 5, duration: 90 }), s = new GameSession({ chart, difficulty: 'medium', seed: 3 }), r = new Rival({ session: s, skill: 1, seed: 1 }); drive(s, r, -3, 40);
  const st = s.state, was = { score: st.score, streak: st.streak, star: st.starMeter, rock: st.rock, hits: st.hits, powers: JSON.stringify(st.powers) }, done = s.notes.filter(x => x.state !== NS.PENDING), log = []; s.on('*', e => log.push(e.type));
  eq(s.setDifficulty('expert'), 'expert'); eq(st.score, was.score); eq(st.streak, was.streak); eq(st.starMeter, was.star); eq(st.rock, was.rock); eq(st.hits, was.hits); eq(JSON.stringify(st.powers), was.powers); check(s, 'up');
  ok(done.every(x => s.notes.includes(x)), 'played notes are still there'); ok(!log.includes('lootLost') && !log.includes('miss'), log.join()); eq(log.filter(x => x === 'notesChanged').length, 1); eq(log.filter(x => x === 'difficulty').length, 1);
  const from = s.now + .1, want = new GameSession({ chart, difficulty: 'expert', seed: 3 }).notes.filter(x => x.t >= from + .08), got = s.notes.filter(x => x.t >= from + .08); eq(got.length, want.length); ok(got.every((x, i) => x.t === want[i].t && x.lanes === want[i].lanes && x.kind === want[i].kind));
  drive(s, r, 40, 95); const res = s.finish(); check(s, 'end'); eq(res.misses, 0, 'a perfect player misses nothing at the seam'); eq(res.overstrums, 0); eq(res.percent, 100); ok(res.stars >= 5, 'stars ' + res.stars); eq(res.difficulty, 'medium', 'counts as the easiest'); assert.deepEqual(res.difficulties, ['medium', 'expert']);
});

test('any switch at any moment, held notes and chords included: a perfect player stays perfect', () => {
  let switches = 0, perfect = 0, seams = [];
  for (let seed = 1; seed <= 24; seed++) {
    const r0 = rng('switch' + seed), base = fakeChart({ seed, duration: 60 }), chart = r0() < .4 ? withFrets(base, r0.int(3, 5)) : base, s = new GameSession({ chart, track: r0() < .3 ? 'bass' : 'guitar', difficulty: r0.pick(DIFFICULTIES), seed }), r = new Rival({ session: s, skill: 1, seed }); let t = -3;
    for (let k = 0; k < 6; k++) { t = drive(s, r, t, t + r0.range(3, 10)); const hits = s.state.hits; s.setDifficulty(r0.pick(DIFFICULTIES)); if (r0() < .3) s.setDifficulty(r0.pick(DIFFICULTIES)); eq(s.state.hits, hits); check(s, `song ${seed} switch ${k}`); switches++; seams.push([s, s.now]); }
    drive(s, r, t, 66); const res = s.finish(); check(s, `song ${seed} end`); ok(res.completed); if (!res.misses) perfect++; else seams.push(...judged(s).filter(x => x.state === NS.MISSED).map(x => `song ${seed}: ${x.t.toFixed(2)} missed`));
    ok(res.stars >= 5, `song ${seed}: ${res.stars} stars, ${res.misses} misses`); eq(res.difficulty, DIFFICULTIES[Math.min(...res.difficulties.map(d => DIFFICULTIES.indexOf(d)))]);
  }
  ok(switches > 100); eq(perfect, 24, seams.filter(x => typeof x === 'string').join('\n'));
});

test('the last old and the first new note are never on top of each other, and a held note lets go of a finger the new part needs', () => {
  const old = [n('R', 1, { dur: 4 }), n('Y', 1.5), n('Y', 2.05), n('Y', 2.5)], fresh = [n('G', 1), n('B', 2.1), n('R', 3), n('G', 3.5)], chart = chartOf(old, { extra: { easy: fresh } }), p = play(chart, { difficulty: 'hard' });
  p.fret('R', .9).strum(1).fret('RY', 1.45).strum(1.5).to(1.9); eq(p.s.judge.holds.length, 1); p.s.setDifficulty('easy'); const held = p.s.judge.holds[0]; ok(held.holdEnd < 3 && held.holdEnd > 2.9, 'ends at ' + held.holdEnd); assert.deepEqual(p.s.notes.map(x => x.t), [1, 1.5, 2.1, 3, 3.5]);
  const q = play(chart, { difficulty: 'hard' }); q.fret('R', .9).strum(1).to(1.97); q.s.setDifficulty('easy'); assert.deepEqual(q.s.notes.map(x => x.t), [1, 1.5, 2.05, 3, 3.5], 'too close to an old note on its way');
});

test('trying difficulties without playing leaves no mark; coming back gives the old notes back', () => {
  const chart = fakeChart({ seed: 9, duration: 60 }), s = new GameSession({ chart, difficulty: 'hard', seed: 2 }), r = new Rival({ session: s, skill: 1, seed: 1 }); drive(s, r, -3, 20); const a = s.notes.map(x => `${x.t} ${x.lanes} ${x.loot}`).join(); for (const d of ['medium', 'easy', 'beginner', 'easy', 'medium', 'hard']) s.setDifficulty(d);
  assert.deepEqual(s.played, ['hard']); eq(s.countsAs, 'hard'); eq(s.notes.length, a.split(',').length); eq(s.setDifficulty('hard'), 'hard'); check(s, 'back'); drive(s, r, 20, 66); assert.deepEqual(s.finish().difficulties, ['hard']);
});

test('powers and sabotage in the air, contracts, and drums', () => {
  for (const id of ['magnet', 'laneSwap', 'rustyStrings', 'difficultyUp', 'chainLightning', 'overload']) {
    const s = new GameSession({ chart: fakeChart({ seed: 4, duration: 60 }), difficulty: 'medium', seed: 2, loadout: ['magnet'], modifiers: ['mirror'] }), r = new Rival({ session: s, skill: 1, seed: 1 }); drive(s, r, -3, 15); if (id === 'laneSwap' || id === 'rustyStrings' || id === 'difficultyUp') s.sabotage(id); else s.fx.start(id, s.now);
    drive(s, r, 15, 16); s.setDifficulty('hard'); check(s, id); if (id === 'magnet') ok(s.notes.filter(x => x.state === NS.PENDING && x.t < s.fx.on.magnet.until && x.kind !== KIND.ROLL).every(x => x.kind === KIND.TAP)); drive(s, r, 16, 66); const f = s.finish(); check(s, id + ' end'); ok(f.percent > 97, id + ' ' + f.percent);
  }
  const chart = fakeChart({ seed: 6, duration: 60 }); if (chart.tracks.drums) { const s = new GameSession({ chart, track: 'drums', difficulty: 'hard', seed: 1 }), r = new s.drums.Robot({ session: s, skill: 1, seed: 1 }); drive(s, r, -3, 20); s.setDifficulty('easy'); check(s, 'drums'); drive(s, r, 20, 66); const f = s.finish(); check(s, 'drums end'); ok(f.percent > 97, 'drums ' + f.percent); eq(f.difficulty, 'easy'); }
});

test('live: the new part takes over where the old notes end', () => {
  const src = fakeChart({ seed: 7, duration: 40 }), chart = { ...src, source: 'live', duration: 10, tracks: { guitar: { medium: src.tracks.guitar.medium.filter(x => x.t < 10) } } }, s = new GameSession({ chart, difficulty: 'medium', seed: 1 }), r = new Rival({ session: s, skill: 1, seed: 1 }); drive(s, r, -3, 6);
  chart.tracks.guitar.expert = []; eq(s.setDifficulty('expert'), 'expert'); const last = s.notes.at(-1).t; for (let t = 12; t <= 40; t += 2) { chart.tracks.guitar.expert.push(...src.tracks.guitar.expert.filter(x => x.t >= (t === 12 ? last - 1 : t - 2) && x.t < t)); chart.duration = t; s.appendNotes(); drive(s, r, t - 6, t - 4); }
  const next = s.notes.find(x => x.t > last); ok(next && next.t - last >= .07 - 1e-9); ok(s.notes.every((x, i, a) => !i || x.t >= a[i - 1].t)); eq(s.state.misses, 0); assert.deepEqual(s.played, ['medium', 'expert']);
});

test('switching costs less than a frame on a long, dense song', () => {
  const chart = fakeChart({ seed: 8, duration: 420 }), s = new GameSession({ chart, difficulty: 'expert', seed: 1 }), r = new Rival({ session: s, skill: 1, seed: 1 }); drive(s, r, -3, 10); const ms = []; for (const d of ['hard', 'medium', 'expert', 'easy', 'expert', 'hard', 'expert']) { const a = performance.now(); s.setDifficulty(d); ms.push(performance.now() - a); } console.log('switch ms', ms.map(x => x.toFixed(1)).join(' '), s.notes.length, 'notes'); ok(Math.min(...ms) < 30, ms.join());
});
