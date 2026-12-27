// Drums inside GameSession: judging, lateness, aim, strays, streak. node --test test/drums-game.test.mjs     Strikes are simulated.
import test from 'node:test'; import assert from 'node:assert/strict';
import { C, F, H, K, S, T, chartOf, d, drumChart, flat, play, replay, robot, session, tape } from './drums-game-lib.mjs'; import { GameSession, RobotDrummer, Rival, graceFor } from '../src/game/index.js'; import { DrumKeys } from '../src/game/drums/index.js'; import { rng } from '../src/core/rng.js'; import { DIFFICULTIES, NS } from '../src/core/types.js'; import { DRUM_PADS } from '../src/drums/lanes.js';
const eq = assert.equal, ok = assert.ok, G = .25, sum = (a) => a.reduce((x, y) => x + y, 0);
/** Camera view of a hand: one main pad with probability p, the rest on another. */
const view = (main, p, other) => { const w = [0, 0, 0, 0, 0]; w[main] = p; w[other] += 1 - p; return { where: Float32Array.from(w), source: 'camera' }; };

test('every pad is a note of its own: chords stay apart, doubles merge, the kick is bit 5 and counts once', () => {
  const s = session(chartOf([{ t: 1, lanes: 1 << S | 1 << K, vel: .9 }, d(H, 1), d(S, 2), d(S, 2.01, .9), d(T, 3)]));
  eq(s.notes.length, 5); eq(s.notes.map(n => n.lanes).join(), '1,2,32,1,4'); ok(s.notes.every(n => n.count === 1 && n.dur === 0 && n.kind === 0 && n.struck === -1)); eq(s.notes[3].vel, .9); eq(s.state.total, 5); eq(s.track, 'drums'); ok(s.drums);
  eq(new GameSession({ chart: { ...chartOf([d(S, 1)]), tracks: { guitar: chartOf([d(S, 1)]).tracks.guitar } }, track: 'drums' }).track, 'guitar', 'a chart without drums falls back like before');
});
test('a hit is judged by its own time however late it arrives, and answered at once', () => {
  const p = play([d(S, 1), d(H, 1), d(K, 1), d(S, 2)]); p.at(1.18); eq(p.st.misses, 0);
  p.hit(K, 1.02); eq(p.of('strike').length, 1); eq(p.of('strike')[0].note, p.s.notes[2]); eq(p.of('strike')[0].acc, 'perfect'); ok(Math.abs(p.of('strike')[0].offsetMs - 20) < 1e-6); eq(p.st.hits, 0, 'not booked before the clock gets there');
  p.hit(S, .99).hit(H, 1.05); eq(p.of('strike')[2].acc, 'great'); ok(p.s.notes[0].struck > 0); p.at(1.4); eq(p.st.hits, 3); eq(p.st.misses, 0); eq(p.st.perfects, 2); eq(p.of('hit').map(e => e.note.lanes).join(), '1,32,2', 'booked in the order they were struck'); ok(p.of('hit').every(e => e.struck)); eq(p.s.notes[0].struck, -1);
  eq(p.of('hit')[1].lanes, 32); eq(p.of('hit')[1].lane, K); eq(p.of('hit')[1].limb, 'kick');
});
test('a miss is held back for the grace and then falls exactly once', () => {
  for (const grace of [0, .1, .25, .4]) { const p = play([d(S, 1), d(S, 3)], { tuning: { grace } }), w = p.s.win; p.at(1 + w + grace - .01); eq(p.st.misses, 0); p.at(1 + w + grace + .01); eq(p.st.misses, 1, 'grace ' + grace); eq(p.s.notes[0].state, NS.MISSED); }
  const p = play([d(S, 1), d(S, 3)]); p.at(1 + G + p.s.win - .01).hit(S, 1.09); p.at(2); eq(p.st.hits, 1); eq(p.st.goods, 1);
  const q = play([d(S, 1), d(S, 3)]); q.at(1.5).hit(S, 1); q.at(2); eq(q.st.hits, 0, 'too late is too late'); eq(q.st.misses, 1); eq(q.end().drums.arrival.tooLate, 1); eq(q.st.overstrums, 0);
  eq(graceFor({ source: 'keys', offsetMs: 300 }), .03); ok(graceFor({ offsetMs: 140 }) === .25); eq(graceFor({ offsetMs: 900 }), .6);
});
test('a predicted hit may lie in the future', () => { const p = play([d(S, 1), d(K, 1.02)]); p.at(.95).hit(S, 1.01); eq(p.of('strike')[0].acc, 'perfect'); p.at(1.0).hit(K, 1.02); p.at(1.5); eq(p.st.hits, 2); });
test('the hit window fits a camera: widest for beginners, and scaled with the speed of the song', () => {
  const w = DIFFICULTIES.map(difficulty => session(chartOf([d(S, 1)]), { difficulty }).win); for (let i = 1; i < 5; i++) ok(w[i] < w[i - 1]); ok(w[4] >= 3 * .029, 'three sigma of camera and player'); ok(w[0] <= .13);
  eq(+session(chartOf([d(S, 1)]), { modifiers: ['overclock'] }).win.toFixed(6), +(1.25 * w[3]).toFixed(6)); eq(session(chartOf([d(S, 1)]), { modifiers: ['perfectOnly'] }).win, .034); eq(session(chartOf([d(S, 1)]), { modifiers: ['noGoods'] }).win, .062);
  for (const [off, acc] of [[0, 'perfect'], [.033, 'perfect'], [-.033, 'perfect'], [.036, 'great'], [-.061, 'great'], [.064, 'good'], [-.094, 'good'], [.097, null]]) { const p = play([d(S, 1), d(S, 3)]); p.hit(S, 1 + off).at(1.6); eq(p.of('hit')[0]?.acc ?? null, acc, String(off)); }
});
test('hands do not play the kick and the foot does not play the snare', () => { const p = play([d(K, 1), d(S, 2)]); p.hit(S, 1, view(S, .5, H)).hit(K, 2).at(3); eq(p.st.hits, 0); eq(p.st.misses, 2); });
test('one hit plays one note, two sticks on one pad play two', () => {
  const p = play([d(S, 1), d(S, 1.09), d(S, 1.18)]); p.hit(S, 1.0).hit(S, 1.09, { limb: 'R' }).hit(S, 1.18).at(2); eq(p.st.hits, 3); eq(p.st.perfects, 3);
  const q = play([d(S, 1), d(S, 1.11)]); q.hit(S, 1.0, { source: 'camera' }).hit(S, 1.03, { source: 'camera' }).at(1.1); eq(q.of('strike').length, 1, 'an echo of the same limb is ignored'); q.at(2); eq(q.st.hits, 1); eq(q.st.strays, 0);
});
test('missing one note of a fast run does not make the rest slip', () => {
  const N = Array.from({ length: 24 }, (_, i) => d(H, 2 + i * .1)), r = rng(5), p = play(N, { difficulty: 'expert', assist: { noFail: true } }); N.forEach((n, i) => { if (i !== 7) p.hit(H, n.t + (r() - .5) * .05, { limb: i & 1 ? 'L' : 'R' }); }); p.at(6); eq(p.st.hits, 23); eq(p.st.misses, 1); eq(p.st.goods, 0); eq(p.s.notes[7].state, NS.MISSED);
  const q = play(N, { difficulty: 'expert' }); N.forEach((n, i) => q.hit(H, n.t + .055, { limb: i & 1 ? 'L' : 'R' })); q.at(6); ok(q.st.hits >= 23, 'somebody who drags all the time still gets the note they mean: ' + q.st.hits);
});
test('aim assist: doubt goes to the pad that is due, a hand that was clearly elsewhere does not', () => {
  const go = (aim, w, lane = H) => { const p = play([d(S, 1), d(S, 3)], { assist: { aim } }); p.hit(lane, 1, w).at(1.6); return { hit: p.st.hits, pts: p.of('hit')[0]?.points, e: p.of('hit')[0], strike: p.of('strike')[0] }; };
  eq(go('loose', view(H, .7, S)).hit, 1); eq(go('loose', view(H, .85, S)).hit, 1); eq(go('loose', view(H, .98, S)).hit, 1, 'forgiving'); eq(go('loose', view(H, .998, S)).hit, 0, 'clearly elsewhere'); eq(go('normal', view(H, .6, S)).hit, 1); eq(go('normal', view(H, .8, S)).hit, 0); eq(go('strict', view(H, .51, S)).hit, 0); eq(go('strict', view(S, .51, H), S).hit, 1);
  const x = go('loose', view(H, .7, S)); eq(x.e.assisted, true); eq(x.strike.lane, S); eq(x.strike.pad, H); eq(go('loose', {}, H).hit, 0, 'keys are exact');
  // what strictness pays, only where aim is measured
  eq(go('loose', view(S, .9, H), S).pts, 60); eq(go('normal', view(S, .9, H), S).pts, 63); eq(go('strict', view(S, .9, H), S).pts, 66); eq(go('strict', {}, S).pts, 60, 'no bonus for exact keys'); eq(go('normal', view(H, .6, S)).pts, 60, 'no bonus for a rescued hit');
});
test('aim assist does not steal: the pad you hit wins when both are due', () => {
  const p = play([d(S, 1), d(H, 1), d(S, 3)]); p.hit(H, 1.0, { ...view(H, .55, S), limb: 'R' }).hit(S, 1.0, { ...view(S, .55, H), limb: 'L' }).at(1.6); eq(p.st.hits, 2); ok(p.of('hit').every(e => !e.assisted));
  const q = play([d(S, 1), d(H, 1.05), d(S, 3)]); q.hit(H, 1.05, view(H, .6, S)).hit(S, 1, { ...view(S, .6, H), limb: 'L' }).at(1.6); eq(q.st.perfects, 2);
  const r = play([d(S, 1), d(H, 1), d(S, 3)]); r.hit(S, 1, { ...view(S, .6, H), limb: 'L' }).hit(S, 1.01, { ...view(S, .6, H), limb: 'R' }).at(1.6); eq(r.st.hits, 2, 'two sticks, two notes due: the doubtful one takes the other');
});
test('accents pay extra when struck hard, and soft hits are never punished', () => {
  const pts = (vel, v) => { const p = play([d(S, 1, vel), d(S, 3)]); p.hit(S, 1, { velocity: v }).at(1.6); return p.of('hit')[0]; };
  eq(pts(.6, .1).points, pts(.6, 1).points); eq(pts(.9, .1).points, 60); eq(pts(.9, .9).points, 75); eq(pts(.9, .9).accent, true); eq(pts(.9, .1).accent, false);
});
test('extra hits in the air are cheap: free next to notes, a little when flailing, and the streak survives', () => {
  const N = Array.from({ length: 40 }, (_, i) => d(S, 2 + i * .5)), go = (extra) => { const p = play(N, { assist: { noFail: true } }); for (const n of N) { p.hit(S, n.t); for (let k = 0; k < extra; k++) p.hit(k & 1 ? H : T, n.t + .06 + k * .4 / extra, { limb: 'R' }); } return { res: p.end(), p }; };
  const none = go(0), some = go(1), wild = go(8); eq(none.res.fc, true); eq(some.res.fc, true, 'playing the off-beats too is fine'); eq(some.res.score, none.res.score); eq(some.res.drums.strays, 39, 'the one after the last note does not count'); eq(some.res.bestStreak, 40);
  ok(wild.res.fc === false && wild.res.overstrums > 50); ok(wild.res.score < none.res.score * .7); eq(wild.res.bestStreak, 40, 'the streak is safe'); eq(wild.res.misses, 0); ok(wild.res.rock.end < none.res.rock.end);
  const far = play([d(S, 10)]); for (let i = 0; i < 12; i++) far.hit(H, 2 + i * .3); far.at(8.5); eq(far.st.noodles, 12); eq(far.st.strays, 0);
});
test('a miss costs one step of the multiplier, not all of it', () => {
  const N = Array.from({ length: 80 }, (_, i) => d(S, 2 + i * .3)), skip = new Set([45, 60, 61, 62]), p = play(N, { assist: { noFail: true } }), seen = {}; p.s.on('hit', e => { seen[Math.round((e.note.t - 2) / .3)] = [e.streak, p.st.mult]; }); N.forEach((n, i) => { if (!skip.has(i)) p.hit(S, n.t); }); p.end();
  assert.deepEqual([seen[29], seen[44], seen[46], seen[55], seen[59], seen[63], seen[72]], [[30, 4], [45, 4], [1, 3], [10, 4], [14, 4], [1, 1], [10, 2]]); eq(p.st.bestStreak, 45, 'the streak itself is honest'); eq(p.of('streakLost')[0].n, 45);
});
test('same seed, same song', () => { const c = drumChart(), go = (seed) => { const { log, res } = robot(c, { skill: .7, camera: true, seed, robotSeed: 3 }); return log.map(flat).join('\n') + JSON.stringify(res); }; eq(go(4), go(4)); assert.notEqual(go(4), go(5)); });
test('Rival on a drum session is a robot drummer, also inside a battle; skill orders the results', () => {
  const chart = drumChart(), s = session(chart); ok(new Rival({ session: s, skill: .5 }) instanceof RobotDrummer); eq(s.rival.s, s); eq(s.grace, .01); const by = [.2, .45, .7, .9, 1].map(skill => { let p = 0; for (let k = 1; k <= 4; k++) p += robot(chart, { skill, robotSeed: k, assist: { noFail: true } }).res.percent / 4; return p; }); for (let i = 1; i < by.length; i++) ok(by[i] > by[i - 1], by.map(x => x.toFixed(1)).join(' ')); eq(by[4], 100);
});
test('practice: seek, loops and a slower song', () => {
  const c = drumChart(), s = session(c, { range: { from: 16, to: 32 }, rate: .7, mode: 'practice' }), r = new RobotDrummer({ session: s, skill: 1 }); for (let pass = 0; pass < 2; pass++) { for (let t = 14; t < 33; t += 1 / 60) { r.update(t); s.update(t); } const x = s.finish(); eq(x.percent, 100); ok(x.total > 60 && x.judged === x.total); eq(x.fc, true); s.seek(16); eq(s.state.hits, 0); eq(s.judge.queue.length, 0); }
});
test('live: notes that arrive while playing are judged like any other', () => {
  const full = drumChart({ duration: 60 }), all = full.tracks.drums.hard, chart = { ...full, source: 'live', duration: 0, tracks: { guitar: full.tracks.guitar, drums: { hard: [] } } }, s = new GameSession({ chart, track: 'drums', difficulty: 'hard', loot: 'off' }), r = new RobotDrummer({ session: s, skill: 1 }); let k = 0;
  for (let t = -1; t < 62; t += 1 / 60) { let grew = false; while (k < all.length && all[k].t < t + 3) { chart.tracks.drums.hard.push(all[k++]); grew = true; } chart.duration = t + 3; if (grew) s.extend(); r.update(t); s.update(t); } const x = s.finish(); eq(x.hits, all.length); eq(x.misses, 0);
});
test('keyboard: pure mapping from keys to hits', () => {
  const k = new DrumKeys(), h = k.press('KeyD', 1234.5); assert.deepEqual(h, { type: 'hit', player: 0, time: 1234.5, lane: S, velocity: .75, limb: 'L', conf: 1, source: 'keys' }); eq(k.press('Space', 1).lane, K); eq(k.press('KeyL', 1, { shift: true }).velocity, 1); eq(k.press('Enter', 1).type, 'star'); eq(k.press('Backslash', 1).type, 'power'); eq(k.press('KeyZ', 1), null); ok(k.owns('KeyJ') && !k.owns('Escape'));
  const m = new DrumKeys({ kick: 'KeyB', kick2: 'KeyN', player: 1 }); eq(m.press('KeyB', 1).lane, K); eq(m.press('KeyN', 1).limb, 'kick'); eq(m.press('Space', 1), null); eq(m.press('KeyB', 1).player, 1); assert.deepEqual(k.labels.snare, ['D', 'E']);
  const p = play([d(S, 1), d(H, 1), d(K, 1), d(F, 1.2), d(C, 1.4)], { tuning: { grace: graceFor({ source: 'keys' }) } }); for (const [c, t] of [['KeyD', 1], ['KeyF', 1.004], ['Space', 1.01], ['KeyL', 1.2], ['KeyK', 1.41]]) { const e = k.press(c, t * 1000); p.s.input(e, e.time / 1000); } p.at(1.7); eq(p.st.hits, 5); eq(p.st.perfects, 5);
});
// ---- what the song tells the camera, and hits that are reported before they have happened (src/drums/strike: expect, early, settle)
test('due(): a note waits for its hit, by hand or by foot, until it has one', () => {
  const p = play([d(S, 1), d(K, 2), d(S, 3)]), j = p.s.judge, w = p.s.win; p.at(.5); eq(j.due(1, false), 1); eq(j.due(1, true), 0, 'no foot is asked for'); eq(j.due(2, true), 1); eq(j.due(2, false), 0); eq(j.due(1.5, false), 0, 'between the notes nobody waits');
  const e = j.due(1 + w * .75, false); ok(e > .4 && e < .6); eq(j.due(1 + w + .001, false), 0); eq(j.due(1 - w * .4, false), 1); p.hit(S, .99); eq(j.due(1, false), 0, 'it has its hit'); p.at(4.5); eq(j.due(3, false), 0, 'gone');
  const q = play([d(S, 1), d(C, 1), d(H, 2)]).s.judge; eq(q.due(1, false, 1), 1, 'two pads at once: one hand has hit, the other one is still waited for'); eq(q.due(1, false, 2), 0); eq(q.due(2, false), 1); eq(q.due(2, false, 1), 0, 'one note is for one hand');
});
test('a foreseen hit counts at once and is judged by the moment it really happened', () => {
  const cam = (id, early) => ({ source: 'camera', id, early, limb: 'R' }), settle = (p, id, t, velocity) => p.s.input({ type: 'settle', id, source: 'camera', velocity }, t), p = play([d(S, 1), d(S, 3)]); p.at(.93).hit(S, 1.05, cam(7, true)); eq(p.of('strike').length, 1); eq(p.s.judge.heard, S); ok(p.s.notes[0].struck > 0);
  settle(p, 7, 1.004, .9); p.at(1.6); eq(p.st.hits, 1); eq(p.st.perfects, 1, 'judged by the settled time'); ok(Math.abs(p.of('hit')[0].offsetMs - 4) < .01); eq(p.s.notes[0].velocity, .9); eq(p.of('strike').length, 1, 'heard and seen once');
  settle(p, 7, 2.9); settle(p, 99, 2.9); p.at(3.6); eq(p.st.hits, 1, 'too late, or of nothing: no effect'); eq(p.st.misses, 1);
  const q = play([d(S, 1)]); q.at(.95).hit(S, 1.02, cam(3, true)); q.at(1.6); eq(q.st.hits, 1, 'a hit that is never settled counts as foreseen');
});
test('the drum that sounds is the one of the note, and nothing sounds twice', () => {
  const p = play([d(S, 1), d(S, 3)]), j = p.s.judge; p.at(1).hit(H, 1, view(H, .6, S)); eq(j.heard, S, 'close to the snare, and the snare was due'); p.hit(H, 1.02, { source: 'camera' }); eq(j.heard, -1, 'an echo of the same hand'); p.at(2).hit(H, 2, { limb: 'L' }); eq(j.heard, H, 'on its own it is what it is');
});
test('meant(): which pad a hand was sent to, only where the song leaves no doubt', () => {
  const p = play([d(S, 1), d(K, 1), d(H, 2), d(S, 2), d(C, 3), d(H, 3 + .5), d(S, 5)]), j = p.s.judge; p.at(.5); eq(j.meant(1.02), S, 'the kick is no hand'); eq(j.meant(2), -1, 'two pads at once'); eq(j.meant(2.98), C); eq(j.meant(4.2), -1, 'nothing there'); p.hit(H, 1.0).at(1.6); eq(j.meant(1), S, 'also after the note has gone');
});
