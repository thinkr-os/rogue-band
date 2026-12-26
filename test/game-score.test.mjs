import test from 'node:test'; import assert from 'node:assert/strict';
import { play, n, chartOf, autoplay, randomChart } from './game-lib.mjs';
import { fakeChart } from './lib/fakeChart.js';
import { GameSession, SCORE, RULES } from '../src/game/index.js';
import { KIND } from '../src/core/types.js';
const eq = assert.equal, ok = assert.ok, near = (a, b, e = 1e-6, m) => ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const row = (k, gap = .5, t0 = 1, lanes = 'R') => Array.from({ length: k }, (_, i) => n(lanes, t0 + i * gap));
const run = (p, k, gap = .5, t0 = 1, off = .04) => { p.s.input({ type: 'fret', lane: 1, down: true, mask: 2 }, t0 - .2); for (let i = 0; i < k; i++) p.strum(t0 + i * gap + off); return p; };

test('50 per lane, precision on top', () => {
  const pts = (lanes, off) => { const p = play([n(lanes, 1), n('G', 5)]); p.fret(lanes, .9).strum(1 + off).to(2); return p.st.score; };
  eq(pts('R', 0), 60); eq(pts('R', .03), 55); eq(pts('R', .06), 50); eq(pts('GR', 0), 120); eq(pts('GRY', .06), 150); eq(pts('open', 0), 60);
});
test('multiplier steps at 10, 20 and 30 and stops at 4x', () => {
  const p = run(play(row(45)), 45), m = p.of('mult').map(e => e.mult); assert.deepEqual(m, [2, 3, 4]); eq(p.of('hit')[8].points, 55); eq(p.of('hit')[9].points, 110); eq(p.of('hit')[19].points, 165); eq(p.of('hit')[29].points, 220); eq(p.of('hit')[44].points, 220);
  p.to(24); eq(p.st.mult, 4); eq(p.st.bestStreak, 45); eq(p.of('streak')[0].n, 25);
});
test('a miss drops the multiplier to 1x', () => { const p = run(play(row(30)), 20); p.to(11.3); eq(p.st.mult, 1); eq(p.st.streak, 0); eq(p.of('streakLost')[0].n, 20); eq(p.of('mult').at(-1).up, false); });
test('sustains pay 25 per lane per beat, at the multiplier of the moment', () => {
  const pts = (lanes, dur) => { const p = play([n(lanes, 1, { dur }), n('G', 9)]); p.fret(lanes, .9).strum(1.06).to(8); return p.st.score - 50 * lanes.length; };
  eq(pts('R', 1), 50); eq(pts('RY', 1), 100); eq(pts('R', .5), 25);
  const p = play([n('R', 1, { dur: 2 }), n('G', 9)]); p.fret('R', .9).strum(1.06).fret('', 2).to(8); eq(p.st.score, 50 + 50, 'half held, half paid');
});
test('Villainy doubles everything, 4x becomes 8x', () => {
  const p = play([...row(40)], {}, { phrases: [{ t: 1, end: 3 }, { t: 5, end: 7 }] }); run(p, 32); eq(p.st.mult, 4); p.send('star', 16.6); eq(p.st.mult, 8); eq(p.st.starActive, true); p.strum(17.04); eq(p.of('hit').at(-1).points, 440);
});
test('phrases: whole phrase or nothing', () => {
  const ph = { phrases: [{ t: 1, end: 3 }, { t: 5, end: 7 }] }, p = run(play(row(20), {}, ph), 20); near(p.st.starMeter, .5); assert.deepEqual(p.of('phrase').map(e => [e.index, e.ok]), [[0, true], [1, true]]); eq(p.of('starReady').length, 1); eq(p.st.starReady, true);
  const q = play(row(20), {}, ph); q.fret('R', .8); for (let i = 0; i < 20; i++) if (i !== 1) q.strum(1 + i * .5); near(q.st.starMeter, .25); eq(q.of('phrase')[0].ok, false); ok(q.s.notes.slice(2, 4).every(x => x.phrase === -1), 'the rest of a broken phrase looks ordinary'); eq(q.st.starReady, false); q.send('star', 10); eq(q.st.starActive, false);
});
test('Villainy lasts eight bars from full, four from half', () => {
  const ph = { phrases: [1, 3, 5, 7].map(t => ({ t, end: t + 2 })), duration: 60 }, p = run(play([...row(16), n('G', 50)], {}, ph), 16); near(p.st.starMeter, 1); p.send('star', 9).to(24.9); eq(p.st.starActive, true); p.to(25.1); eq(p.st.starActive, false); near(p.of('starOff')[0].t, 25, .02);
  const q = run(play([...row(16), n('G', 50)], {}, { ...ph, phrases: ph.phrases.slice(0, 2) }), 16); q.send('star', 9).to(30); near(q.of('starOff')[0].t, 17, .02);
});
test('Villainy drain follows the tempo', () => {
  for (const bpm of [80, 170]) { const p = run(play([...row(16), n('G', 60)], {}, { bpm, phrases: [1, 3, 5, 7].map(t => ({ t, end: t + 2 })) }), 16); p.send('star', 9).to(55); near(p.of('starOff')[0].t - 9, 32 * 60 / bpm, .02, 'bpm ' + bpm); }
});
test('meter refills while Villainy burns', () => { const p = run(play([...row(24), n('G', 60)], {}, { phrases: [[1, 3], [3, 5], [9, 11]].map(([t, end]) => ({ t, end })) }), 15); p.send('star', 8.1); for (let i = 15; i < 24; i++) p.strum(1 + i * .5); p.to(40); near(p.of('starOff')[0].t, 8.1 + 12, .03, 'four bars from half plus two from the phrase'); });
test('whammy on phrase sustains earns Villainy, only while the bar moves', () => {
  const chart = chartOf([n('R', 1, { dur: 4 }), n('G', 9)], { phrases: [{ t: .9, end: 5.5 }] }), gain = (wiggle, t1 = 5) => { const p = play(chart); p.fret('R', .9).strum(1); for (let t = 1.1, i = 0; t < t1; t += .1, i++) if (wiggle) p.whammy(i % 2 ? .8 : .2, t); p.to(6); return p.st.starMeter - .25; };
  near(gain(false), 0); const g = gain(true); ok(g > .25 && g < .45, String(g)); ok(gain(true, 3) < g * .6);
  const plain = play(chartOf([n('R', 1, { dur: 4 }), n('G', 9)])); plain.fret('R', .9).strum(1); for (let i = 0; i < 30; i++) plain.whammy(i % 2 ? .8 : .2, 1.1 + i * .1); eq(plain.st.starMeter, 0);
});
test('tilt deploys once per lift', () => {
  const ph = { phrases: [{ t: 1, end: 3 }, { t: 3, end: 5 }] }, p = run(play(row(20), {}, ph), 10); p.send('tilt', 6, { value: .9, active: true }); eq(p.of('starOn').length, 1); p.send('tilt', 6.1, { value: .9, active: true }); eq(p.of('starOn').length, 1);
  const q = run(play(row(20), { tiltDeploys: false }, ph), 10); q.send('tilt', 6, { value: .9, active: true }); eq(q.of('starOn').length, 0);
});

test('fever: the build charges it, the drop pays it', () => {
  const secs = [{ t: 0, end: 4, name: 'b', kind: 'build', energy: .7 }, { t: 4, end: 30, name: 'd', kind: 'drop', energy: 1 }], opts = { sections: secs, cues: [{ t: 4, type: 'drop', strength: 1 }], duration: 30 };
  const p = run(play(row(20), {}, opts), 20, .5, 1, .06); const on = p.of('fever')[0]; near(on.t, 4, .02); near(on.mult, 2); near(on.dur, 8); eq(p.of('hit')[6].note.t, 4); eq(p.of('hit')[6].points, 100, 'the note on the drop already pays'); near(p.of('feverOff')[0]?.t ?? (p.to(13), p.of('feverOff')[0].t), 12, .02); eq(p.of('drop').length, 1);
  const q = play(row(20), {}, opts); q.fret('R', .5); for (let i = 3; i < 20; i++) q.strum(1 + i * .5 + .06); q.to(12); near(q.of('fever')[0].mult, 1.25 + .75 * .5); ok(p.st.score > q.st.score);
});
test('fever windows stretch instead of stacking', () => { const p = play(row(60), {}, { cues: [4, 8, 9].map(t => ({ t, type: 'drop', strength: 1 })), duration: 40 }); eq(p.s.fever.windows.length, 1); near(p.s.fever.windows[0].end, 17); });

test('stars: thresholds come from a flawless run without Villainy', () => {
  const c = fakeChart(); for (const d of ['easy', 'expert']) { const s = new GameSession({ chart: c, difficulty: d }); let raw = 0; const log = []; s.on('hit', e => log.push(e)); ok(s.par.total > 5000); }
  const p = run(play(row(100, .25)), 100, .25, 1, .06); p.to(40); eq(p.s.par.total, p.st.score, 'par is exactly that run'); eq(p.st.stars, 6); eq(p.of('fc').length, 1); eq(p.st.done, true);
  const q = play(row(100, .25)); q.fret('R', .5); for (let i = 0; i < 100; i++) if (i !== 99) q.strum(1 + i * .25); q.to(40); eq(q.st.stars, 5, 'gold needs the full combo');
  let last = 0; const r = play(row(100, .25)); r.fret('R', .5); for (let i = 0; i < 100; i++) { r.strum(1 + i * .25); ok(r.st.stars >= last && r.st.starProgress >= 0 && r.st.starProgress <= 1); last = r.st.stars; }
});
test('percent counts what has been played', () => { const p = play(row(10)); p.fret('R', .5).strum(1).strum(1.5).to(2.2); near(p.st.percent, 200 / 3); });

test('rock meter: missing everything empties half a meter in about the promised time at any density', () => {
  for (const d of ['beginner', 'medium', 'expert']) for (const gap of [1, .3, .1]) { const p = play(row(Math.ceil(40 / gap), gap), { difficulty: d }); p.to(45); const f = p.of('fail')[0]; ok(f, d + gap); const want = RULES[d].fail; ok(f.t - 1 > want * .75 && f.t - 1 < want * 1.35, `${d} gap ${gap}: ${f.t - 1} vs ${want}`); eq(p.st.failed, true); }
});
test('rock meter: break-even accuracy is where the rules say, and playing well recovers', () => {
  for (const d of ['easy', 'expert']) for (const [acc, up] of [[RULES[d].even - .12, false], [RULES[d].even + .12, true]]) {
    const p = play(row(400, .25), { difficulty: d }); p.fret('R', .5); let e = 0; for (let i = 0; i < 400; i++) { e += acc; if (e >= 1) { e--; p.strum(1 + i * .25 + .03); } } p.to(110); if (up) ok(p.st.rock > .5 && !p.st.failed, `${d} ${p.st.rock}`); else ok(p.st.failed || p.st.rock < .5);
  }
});
test('a fast solo cannot kill you in a second', () => { const notes = [...row(60, .5), ...row(60, 1 / 14, 31)]; const p = play(notes, { difficulty: 'expert' }); p.fret('R', .5); for (let i = 0; i < 60; i++) p.strum(1 + i * .5); p.to(31); const r0 = p.st.rock; p.to(33); ok(!p.st.failed); ok(r0 - p.st.rock < .35, String(r0 - p.st.rock)); });
test('zones are announced once, with hysteresis', () => { const p = play(row(60, .25)); p.to(12); const z = p.of('rock').map(e => e.zone); assert.deepEqual(z, ['red']); eq(p.of('fail').length, 1); });
test('failing ends the session; noFail keeps going but is written down', () => {
  const p = play(row(100, .25), { difficulty: 'expert' }); p.to(20); const m = p.st.misses, at = p.of('fail')[0].t; p.fret('R', 20).strum(21).to(25); eq(p.st.misses, m); eq(p.st.hits, 0); const r = p.s.finish(); eq(r.failed, true); eq(r.completed, false); near(r.failedAt, at); eq(r.medals.length, 0);
  const q = play(row(100, .25), { difficulty: 'expert', assist: { noFail: true } }); q.to(30); eq(q.st.failed, false); eq(q.st.misses, 100); const f = q.s.finish(); eq(f.assisted, true); eq(f.completed, true);
});

test('results add up', () => {
  for (const seed of [1, 2, 3]) { const { s, res, log } = autoplay(randomChart(seed), { skill: .75, difficulty: 'expert', seed, modifiers: ['mirror'], assist: { noFail: true } });
    const sum = Object.values(res.breakdown).reduce((a, b) => a + b, 0); near(sum, res.score, 1e-6, 'breakdown'); eq(res.hits + res.misses, res.total); eq(res.perfects + res.greats + res.goods + res.autos, res.hits); eq(res.sections.reduce((a, x) => a + x.total, 0), res.total); eq(res.sections.reduce((a, x) => a + x.hits, 0), res.hits);
    eq(res.timing.histogram.counts.reduce((a, b) => a + b, 0), res.timing.count); ok(res.timing.sd > 2 && res.timing.sd < 40); eq(res.hits, log.filter(e => e.type === 'hit').length); eq(res.misses, log.filter(e => e.type === 'miss').length); eq(res.completed, true); eq(res.missTimes.length, res.misses); JSON.stringify(res); ok(s.queue.length); }
});
test('results: timing hint measures a constant lateness', () => { const p = play(row(80, .25)); p.fret('R', .5); for (let i = 0; i < 80; i++) p.strum(1 + i * .25 + .018 + (i % 3 - 1) * .004); const r = p.to(25).s.finish(); near(r.timing.mean, 18, .3); eq(r.timing.hint, 18); });
test('medals', () => {
  const ids = (r) => r.medals.map(m => m.id), a = autoplay(fakeChart(), { difficulty: 'hard', loot: 'off' }).res; ok(ids(a).includes('untouchable')); ok(ids(a).includes('executioner')); ok(ids(a).includes('metronome')); ok(ids(a).includes('fullVenom')); ok(ids(a).includes('dropLord')); ok(ids(a).includes('soloArtist'));
  const p = play(row(120, .25), { difficulty: 'expert' }); p.fret('R', .5); for (let i = 23; i < 120; i++) p.strum(1 + i * .25); const r = p.to(40).s.finish(); ok(r.rock.low <= .1, String(r.rock.low)); ok(ids(r).includes('clutch')); ok(ids(r).includes('comeback')); ok(!ids(r).includes('untouchable'));
});
test('quitting early only counts what was played', () => { const p = play(row(40)); p.fret('R', .5); for (let i = 0; i < 10; i++) p.strum(1 + i * .5); const r = p.to(5.6).s.finish(); eq(r.completed, false); eq(r.judged, 10); eq(r.percent, 100); eq(r.fc, false); });
test('finishing a moment before the last note is judged closes the book', () => { const p = play(row(4)); p.fret('R', .5).strum(1).strum(1.5).strum(2).to(2.51); const r = p.s.finish(); eq(r.completed, true); eq(r.misses, 1); });

test('practice: seek starts clean, range limits the chart', () => {
  const p = play(row(40), { range: { from: 5, to: 10 } }); eq(p.st.total, 10); p.fret('R', 4).strum(5).strum(5.5).to(6); eq(p.st.hits, 2); const same = p.s.notes; p.s.seek(5); eq(p.s.notes, same, 'the array the highway holds stays the same object'); eq(p.st.hits, 0); eq(p.st.score, 0); eq(p.s.notes[0].state, 0); p.strum(5.02).to(6); eq(p.st.hits, 1); ok(p.s.finish().total === 10);
  const q = play(row(40)); q.s.seek(15.25); q.fret('R', 14); for (let i = 29; i < 40; i++) q.strum(1 + i * .5); const r = q.to(25).s.finish(); eq(r.total, 11); eq(r.fc, true); eq(r.percent, 100);
});
test('live: a chart that grows while it is played', () => {
  const all = fakeChart({ duration: 90 }), src = all.tracks.guitar.hard, c = { ...all, source: 'live', duration: 0, phrases: [], cues: [], tempo: { ...all.tempo, beats: [] }, sections: [all.sections[0]], tracks: { guitar: { hard: [] } } };
  const s = new GameSession({ chart: c, difficulty: 'hard', seed: 4 }), log = []; s.on('*', e => log.push(e)); let k = 0, held = 0;
  const feed = (now) => { const upTo = now + 2.8; while (k < src.length && src[k].t < upTo) c.tracks.guitar.hard.push(src[k++]); c.duration = upTo; c.tempo.beats = all.tempo.beats.filter(b => b < upTo); c.phrases = all.phrases.filter(p => p.t < upTo); c.cues = all.cues.filter(q => q.t < upTo); s.extend(); };
  let i = 0; for (let f = 0; f < 92 * 60; f++) { const t = f / 60; if (f % 30 === 0) feed(t); while (i < s.notes.length && s.notes[i].t <= t) { const x = s.notes[i++]; for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 5; l++) { const w = x.lanes >> l & 1, h = held >> l & 1; if (w === h || (pass === 0) !== (w === 1)) continue; held ^= 1 << l; s.input({ type: 'fret', lane: l, down: !!w, mask: held }, x.t); } if (x.state === 0) s.input({ type: 'strum' }, x.t); if (x.kind === KIND.ROLL) s.input({ type: 'strum' }, x.t + .1); } s.update(t); }
  eq(s.state.hits, src.length); eq(s.state.misses, 0); ok(log.filter(e => e.type === 'phrase' && e.ok).length >= 5); ok(s.lootRuns.runs.length >= 2, 'loot shows up in live mode'); ok(s.state.stars >= 4); eq(log.filter(e => e.type === 'drop').length, 1);
});
test('perk tuning', () => {
  const p = run(play(row(60), { tuning: { multCap: 1, streakStep: -2, scoreMult: 2 } }), 60); eq(p.st.combo, 5); eq(p.st.multCap, 5); eq(p.of('mult').map(e => e.mult).length, 4); eq(p.of('hit')[0].points * 2, p.st.modMult * 55);
  const q = play(row(10), { tuning: { shields: 2 } }); q.fret('R', .5).strum(1).to(2.2); eq(q.st.misses, 2); eq(q.st.streak, 1); q.to(2.8); eq(q.st.streak, 0); eq(q.of('shield').length, 2);
});
test('drainEvents hands out each event once', () => { const p = play(row(4)); p.fret('R', .5).strum(1).to(1.2); const a = p.s.drainEvents().map(e => e.type); ok(a.includes('hit')); eq(p.s.drainEvents().length, 0); p.strum(1.5); eq(p.s.drainEvents().filter(e => e.type === 'hit').length, 1); });

test('the crowd loves Villainy: hits lift the rock meter 2.2 times as fast, misses hurt less', () => {
  const run = (star, hit) => { const p = play(Array.from({ length: 12 }, (_, i) => n('G', 2 + i * .5)), { tuning: { starStart: 1 } }); if (star) p.send('star', 1.9); p.fret('G', 1.5); const r0 = p.s.rock.v; if (hit) p.strum(2); p.to(2.3); return p.s.rock.v - r0; };
  assert.ok(Math.abs(run(true, true) / run(false, true) - 2.2) < 1e-6); assert.ok(Math.abs(run(true, false) / run(false, false) - .6) < 1e-6);
});
