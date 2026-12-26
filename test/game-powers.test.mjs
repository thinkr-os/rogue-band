import test from 'node:test'; import assert from 'node:assert/strict';
import { play as play0, n, randomChart } from './game-lib.mjs';
import { fakeChart } from './lib/fakeChart.js';
import { GameSession, Rival, POWERS, POWER_LIST, POOLS } from '../src/game/index.js';
import { drawPower } from '../src/game/powers.js';
import { rng } from '../src/core/rng.js';
import { KIND, NS } from '../src/core/types.js';
const eq = assert.equal, ok = assert.ok, near = (a, b, e = 1e-6, m) => ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`), { HOPO, TAP, STRUM, ROLL } = KIND;
const play = (notes, o, c) => play0(notes, { assist: { noFail: true }, ...o }, c);
const row = (k, gap = .5, t0 = 1, lanes = 'R', o) => Array.from({ length: k }, (_, i) => n(lanes, t0 + i * gap, o));
const strums = (p, a, b, gap = .5, t0 = 1, off = .03) => { p.fret('R', Math.max(t0 + a * gap - .1, p.s.now)); for (let i = a; i < b; i++) p.strum(t0 + i * gap + off); return p; };
const armed = (id, notes = row(80), chart = {}, o = {}) => play(notes, { loadout: [id], ...o }, chart);

test('power data is complete', () => {
  eq(POWER_LIST.filter(p => p.kind === 'solo').length, 12); eq(POWER_LIST.filter(p => p.kind === 'battle').length, 13);
  for (const id of ['timeHeist', 'chainLightning', 'bloodsucker', 'shadowClone', 'ironStreak', 'magnet', 'overload', 'doubleOrNothing', 'laneSwap', 'blackout', 'brokenString', 'whammyBomb', 'ampFire', 'difficultyUp', 'pickpocket', 'earthquake']) ok(POWERS[id], id);
  for (const p of POWER_LIST) { for (const k of ['name', 'blurb', 'rules', 'icon', 'color', 'rarity']) ok(p[k], p.id + '.' + k); ok(p.duration >= 0); if (p.kind === 'battle') ok(p.counter, p.id + ' has no counterplay'); }
});
test('loot is seeded, starts on downbeats, avoids phrases, and is spaced out', () => {
  const c = fakeChart({ duration: 200 }), a = new GameSession({ chart: c, difficulty: 'expert', seed: 5 }), b = new GameSession({ chart: c, difficulty: 'expert', seed: 5 }), d = new GameSession({ chart: c, difficulty: 'expert', seed: 6 });
  const key = (s) => s.lootRuns.runs.map(r => r.power + r.t).join(); eq(key(a), key(b)); assert.notEqual(key(a), key(d)); const runs = a.lootRuns.runs; ok(runs.length >= 6 && runs.length <= 10, String(runs.length));
  for (const r of runs) { const notes = a.notes.filter(x => x.loot && x.t >= r.t && x.t <= r.end); ok(notes.length >= 3 && notes.every(x => x.phrase < 0 && x.kind !== ROLL)); const bar = a.tempo.barAt(r.t); ok(Math.abs(bar - Math.round(bar)) < .3); ok(r.t > 5 && r.end < 199); }
  for (let i = 1; i < runs.length; i++) { ok(runs[i].t > runs[i - 1].end + 2); assert.notEqual(runs[i].power, runs[i - 1].power); }
  ok(a.lootRuns.runs.every(r => POWERS[r.power].kind === 'solo'));
});
test('battle loot is mostly sabotage, solo loot never is', () => { const r = rng(3); let sab = 0; for (let i = 0; i < 2000; i++) if (POWERS[drawPower(POOLS.battle, r, { battle: true })].kind === 'battle') sab++; ok(sab > 1400 && sab < 1950, String(sab)); ok(!POOLS.battle.includes('timeHeist')); });
test('hit the whole run to bank it; a miss loses it', () => {
  const go = (skip) => { const p = play(fakeChart(), { loot: 'solo', difficulty: 'easy', seed: 2 }), r = p.s.lootRuns.runs[0]; const list = p.s.notes.filter(x => x.t >= r.t - .01 && x.t <= r.end + .01); list.forEach((x, i) => { if (i === skip) return; p.fret([...'GRYBO'].filter((_, l) => x.mask >> l & 1).join(''), x.t - .05).strum(x.t); }); p.to(r.end + 1); return p; };
  const good = go(-1); eq(good.of('loot').length, 1); eq(good.st.powers[0].id, good.of('loot')[0].power); const bad = go(1); eq(bad.of('loot').length, 0); eq(bad.of('lootLost').length, 1); ok(bad.st.powers.every(x => x === null)); ok(!bad.s.notes.some(x => x.loot === bad.s.lootRuns.runs[0].power && x.t < bad.s.lootRuns.runs[0].end + .01));
});
test('three pockets, a fourth power melts', () => { const p = play(row(9)); for (const id of ['magnet', 'moshPit', 'headsman']) p.s.bank(id, 1); assert.deepEqual(p.st.powers.map(x => x.id), ['magnet', 'moshPit', 'headsman']); const s = p.st.score; eq(p.s.bank('overload', 1), -1); eq(p.st.score, s + 500); eq(p.of('loot').at(-1).melted, true); });
test('firing shifts the pockets; an empty hand does nothing', () => {
  const p = play(row(40), { loadout: ['moshPit', 'headsman'] }); p.send('power', 1.2); eq(p.of('powerOn')[0].power, 'moshPit'); eq(p.st.powers[0].id, 'headsman'); eq(p.st.powers[1], null); p.send('power', 1.3).send('power', 1.4); eq(p.of('powerOn').length, 2); eq(p.st.active.length, 2); p.to(3); near(p.st.active[0].remaining, 8.2, .02); p.to(14); eq(p.st.active.length, 0); assert.deepEqual(p.of('powerOff').map(e => e.power), ['moshPit', 'headsman']);
});
test('whammy slam fires, a slow push or a held note does not', () => {
  const run = (f, o = {}) => { const p = play([n('R', 1, { dur: 2 }), ...row(20, .5, 4)], { loadout: ['moshPit'], ...o }); f(p); return p.of('powerOn').length; };
  eq(run(p => p.whammy(.1, 3.5).whammy(.95, 3.55)), 1); eq(run(p => p.whammy(.1, 3.5).whammy(.5, 3.7).whammy(.95, 4)), 0); eq(run(p => p.hit('R', 1).whammy(.1, 1.5).whammy(.95, 1.55)), 0); eq(run(p => p.hit('R', 1).to(3.05).whammy(0, 3.06).whammy(1, 3.1)), 0, 'still wobbling from the held note'); eq(run(p => p.whammy(.1, 3.5).whammy(.95, 3.55), { whammySlam: false }), 0); eq(run(p => p.whammy(1, 3.5).whammy(.6, 3.55).whammy(1, 3.6)), 1, 'must come back up before it can slam again');
});

test('Time Heist asks for the slowdown and gives the speed back', () => { const p = armed('timeHeist'); p.send('power', 2).to(12); const e = p.of('timeWarp'); near(e[0].rate, .78); near(e[0].dur, 7); near(e[1].rate, 1); near(e[1].t, 9, .02); const q = armed('timeHeist', row(80), {}, { modifiers: ['overclock'] }); q.send('power', 2).to(12); near(q.of('timeWarp')[0].rate, 1.25 * .78); near(q.of('timeWarp')[1].rate, 1.25); });
test('Chain Lightning plays the next two notes and your own strums for them are free', () => {
  const p = armed('chainLightning'); p.send('power', .9); strums(p, 0, 1); eq(p.st.hits, 3); eq(p.of('arc').length, 2); eq(p.s.notes[1].auto, 'lightning'); eq(p.st.streak, 3); strums(p, 1, 3); eq(p.st.overstrums, 0, 'strumming the zapped notes'); eq(p.st.hits, 3); strums(p, 3, 30); p.to(15.6); eq(p.st.misses, 0); eq(p.st.overstrums, 0); eq(p.of('powerOff')[0].why, 'spent'); eq(p.st.autos, 12);
});
test('Bloodsucker refills the meter about three times as fast', () => { const gain = (id) => { const p = play(row(40), { loadout: id ? [id] : [], tuning: { rockStart: .3 } }); if (id) p.send('power', .9); strums(p, 0, 12); return p.st.rock - .3; }; const a = gain(null), b = gain('bloodsucker'); ok(b / a > 2.5 && b / a < 4, String(b / a)); });
test('Shadow Clone catches misses at half pay, but not the full combo', () => {
  const p = armed('shadowClone'); strums(p, 0, 12); p.send('power', 6.6); p.to(13.4); eq(p.st.misses, 0); ok(p.st.streak >= 12); eq(p.st.streak, 12, 'caught notes do not grow the streak'); const c = p.of('hit').find(e => e.auto === 'clone'); eq(c.points, 50); eq(c.note.acc, 'good'); p.to(15); ok(p.st.misses > 0); eq(p.s.finish().fc, false);
});
test('Shadow Clone holds the sustains it catches', () => { const p = armed('shadowClone', [n('G', 1), n('R', 2, { dur: 2 }), n('G', 9)]); p.hit('G', 1).send('power', 1.5).to(5); eq(p.s.notes[1].state, NS.HIT); ok(p.st.score > 60 + 25); });
test('Iron Streak absorbs four mistakes', () => { const p = armed('ironStreak'); strums(p, 0, 12); p.send('power', 6.6); const r = p.st.rock; p.strum(6.8); eq(p.st.streak, 12); p.to(8.5); eq(p.st.streak, 12); near(p.st.rock, r); eq(p.of('shield').length, 4); eq(p.of('powerOff')[0].why, 'spent'); p.to(8.7); eq(p.st.streak, 0); });
test('Magnet: tap everything, wide window, no stray strums', () => {
  const notes = Array.from({ length: 40 }, (_, i) => n(i % 2 ? 'Y' : 'R', 1 + i * .25)), p = armed('magnet', notes); p.send('power', .9); eq(p.s.notes[0].kind, TAP); eq(p.of('notesChanged').length, 1); for (let i = 0; i < 30; i++) p.fret(i % 2 ? 'Y' : 'R', 1 + i * .25 + (i === 5 ? .1 : 0)); p.strum(3.1).to(8.3); eq(p.st.hits, 30); eq(p.st.misses, 0); eq(p.st.overstrums, 0); p.to(9.2); eq(p.s.notes[39].kind, STRUM); near(p.s.win, .07);
});
test('Overload plays the whole screen, needs something to blow up, and counts for phrases', () => {
  const p = armed('overload', row(80), { phrases: [{ t: 2, end: 3.2 }] }); strums(p, 0, 1); p.send('power', 1.55); eq(p.of('overload')[0].count, 4); eq(p.st.hits, 5); eq(p.st.streak, 1); eq(p.of('phrase')[0].ok, true); strums(p, 1, 7); eq(p.st.overstrums, 0); eq(p.st.misses, 0);
  const q = armed('overload', row(10, .5, 20)); q.send('power', 1); eq(q.of('powerDenied').length, 1); eq(q.st.powers[0].id, 'overload', 'not wasted');
});
test('Double or Nothing: win, lose, too quiet', () => {
  const base = strums(play(row(80)), 0, 24).to(13.2).st.score, win = armed('doubleOrNothing'); win.send('power', .5); strums(win, 0, 24).to(13.2); const g = win.of('gamble')[0]; eq(g.won, true); eq(win.st.score, base + g.points); eq(win.s.finish().gambles.won, 1);
  const lose = armed('doubleOrNothing'); strums(lose, 0, 10); const before = lose.st.score; lose.send('power', 5.9); strums(lose, 10, 15); ok(lose.st.score > before); lose.to(8.7); eq(lose.of('gamble')[0].lost, true); eq(lose.st.score, before); eq(lose.st.streak, 0);
  const dull = armed('doubleOrNothing', [...row(4), ...row(20, .5, 20)]); dull.send('power', .5); strums(dull, 0, 4); dull.to(12); eq(dull.of('gamble')[0].won, false); eq(dull.st.score, 4 * 55);
  const twice = play(row(80), { loadout: ['doubleOrNothing', 'doubleOrNothing'] }); twice.send('power', .5).send('power', .6); eq(twice.of('powerDenied').length, 1); eq(twice.st.powers[0].id, 'doubleOrNothing');
});
test('Mosh Pit, Headsman, Venom Drip, Bribed Judge', () => {
  const m = armed('moshPit'); m.send('power', .5); strums(m, 0, 10); eq(m.st.streak, 20); eq(m.st.mult, 3);
  const h = armed('headsman'); h.send('power', .5); strums(h, 0, 1, .5, 1, 0); eq(h.of('hit')[0].points, 120); h.strum(1.53); eq(h.of('hit')[1].points, 55); h.strum(2.06); eq(h.of('hit')[2].points, 25);
  const v = armed('venomDrip'); v.send('power', .5); strums(v, 0, 10); near(v.st.starMeter, .1, 1e-6);
  const b = armed('bribedJudge'); b.send('power', .5); strums(b, 0, 5, .5, 1, .06); ok(b.of('hit').every(e => e.acc === 'perfect' && e.points === 60)); near(b.of('hit')[0].offsetMs, 60, 1e-6, 'the bribe does not fake the timing data');
});
test('stacking: extend adds up to double, refresh restarts', () => {
  const p = play(row(80), { loadout: ['bloodsucker', 'bloodsucker', 'bloodsucker'] }); p.send('power', 1).send('power', 2).send('power', 3).to(3); near(p.st.active[0].remaining, 20, .02); eq(p.st.active.length, 1);
  const q = play(row(80), { loadout: ['headsman', 'headsman'] }); q.send('power', 1).send('power', 5).to(5); near(q.st.active[0].remaining, 12, .02);
});

const hurt = (id, notes = row(80), o = {}, chart = {}) => { const p = play(notes, o, chart); strums(p, 0, 2); p.s.sabotage(id, { from: 1 }, 1.8); return p; };
test('every sabotage starts, announces itself, ends, and is purged by Villainy', () => {
  for (const { id, duration } of POWER_LIST.filter(p => p.kind === 'battle')) {
    const p = hurt(id, row(80, .5, 1)), e = p.of('sabotage')[0]; ok(e, id); ok(e.counter); if (!duration) continue; ok(e.dur > 3); eq(p.st.active[0].bad, true); p.to(3); const a = p.st.active[0]; ok(a.remaining > 0 && a.remaining <= a.total + 1e-6, id); p.to(20); eq(p.st.active.length, 0); eq(p.of('sabotageOff')[0].id, id);
    const q = hurt(id, row(80), { tuning: { starStart: .6 } }); q.send('star', 2.2); eq(q.of('sabotageOff')[0].why, 'purged', id); eq(q.st.active.length, 0);
  }
});
test('Lane Swap moves notes only beyond a second, keeps shapes playable, and gives the lanes back', () => {
  const notes = Array.from({ length: 60 }, (_, i) => n(['G', 'R', 'Y', 'GR', 'B'][i % 5], 1 + i * .25)), p = play(notes); const orig = p.s.notes.map(x => x.lanes); p.s.sabotage('laneSwap', {}, 2); const now = p.s.notes.map(x => x.lanes);
  p.s.notes.forEach((x, i) => { if (x.t < 3 || x.t > 11) eq(now[i], orig[i]); }); ok(now.filter((x, i) => x !== orig[i]).length > 10); const perm = new Map(); p.s.notes.forEach((x, i) => { if (x.t >= 3 && x.t < 11) { if (perm.has(orig[i])) eq(perm.get(orig[i]), now[i], 'one consistent order'); perm.set(orig[i], now[i]); } });
  const r = new Rival({ session: p.s, skill: 1 }); r.update(7); p.s.update(7); eq(p.of('sabotageOff')[0].why, 'fixed', 'twelve in a row wires it back'); r.update(20); p.s.update(20); eq(p.st.misses, 0); eq(p.st.overstrums, 0); eq(p.s.notes.at(-1).lanes, orig.at(-1));
});
test('Broken String: its notes move to other frets, and hammering brings them home', () => {
  const notes = Array.from({ length: 80 }, (_, i) => n(['G', 'R', 'Y', 'RY', 'B', 'GRY'][i % 6], 1 + i * .25)), p = play(notes), home = p.s.notes.map(x => x.lanes); p.s.sabotage('brokenString', { lane: 1 }, 1.1); eq(p.s.fx.on.brokenString.lane, 1);
  p.s.notes.forEach((x, i) => { const inside = x.t >= 2.4 && x.t < 10.4; if (!inside) return eq(x.lanes, home[i], 'near and far notes stay'); eq(x.mask >> 1 & 1, 0, 'nothing on the dead fret'); eq(x.count, home[i] === 7 ? 3 : i % 6 === 3 ? 2 : 1, 'no finger lost while there is a free fret'); ok(x.mask < 16, 'inside the frets this chart uses'); });
  p.hit('R', 1.25); eq(p.st.hits, 1, 'what was at hand still counts'); let t = 1.4; for (let i = 0; i < 5; i++) { p.fret('', t).fret('R', t + .03); t += .06; } eq(p.of('sabotageOff')[0].why, 'fixed'); eq(p.of('mash').length, 5); p.s.notes.forEach((x, i) => { if (x.t > t + 1.3) eq(x.lanes, home[i]); });
  const all = play(notes), r = new Rival({ session: all.s, skill: 1 }); r.update(1.1); all.s.update(1.1); all.s.sabotage('brokenString', { lane: 1 }, 1.1); all.s.fx.on.brokenString.hp = 999; r.update(23); all.s.update(23); eq(all.st.misses, 0, 'everything stays playable'); eq(all.st.overstrums, 0);
  const three = play(Array.from({ length: 40 }, (_, i) => n(['G', 'R', 'Y', 'GRY'][i % 4], 1 + i * .25))); three.s.sabotage('brokenString', { lane: 2 }, 1); for (const x of three.s.notes) if (x.t >= 2.3 && x.t < 10.3) ok(x.mask && x.mask < 4, 'three frets stay three frets, a chord over all of them loses a finger');
});
test('Broken String: power-ups go along with their notes and can still be won', () => {
  for (let seed = 1; seed <= 8; seed++) { const s = new GameSession({ chart: fakeChart({ seed, duration: 90 }), difficulty: 'medium', seed, assist: { noFail: true } }), r = new Rival({ session: s, skill: 1, seed }), log = []; s.on('*', e => log.push(e)); const run = s.lootRuns.runs[0], lane = [0, 1, 2, 3].find(l => s.notes.some(x => x.t >= run.t && x.t <= run.end && x.mask >> l & 1)), at = run.t - 2; r.update(at); s.update(at); s.sabotage('brokenString', { lane }, at); s.fx.on.brokenString.hp = 999; for (const x of s.notes) if (x.loot && x.t >= run.t && x.t <= run.end) eq(x.mask >> lane & 1, 0); r.update(run.end + 1); s.update(run.end + 1); ok(!log.some(e => e.type === 'lootLost')); ok(log.some(e => e.type === 'loot' && e.power === run.power), 'seed ' + seed); }
});
test('Pile On: chords grow by a finger or two, lone notes only where there is room', () => {
  const notes = Array.from({ length: 60 }, (_, i) => n(['GR', 'Y', 'RB', 'GRY'][i % 4], 1 + i * .5)), at = (d, o = {}) => { const p = play(notes, { difficulty: d, ...o }); p.s.sabotage('pileOn', {}, 1); return p; }, size = (p, k) => p.s.notes.filter((x, i) => i % 4 === k && x.t >= 2.5 && x.t < 10.5).map(x => x.count);
  const hard = at('hard'); ok(size(hard, 0).every(c => c === 4), 'two become four'); ok(size(hard, 1).every(c => c === 2)); ok(size(hard, 3).every(c => c === 4)); const mid = at('medium'); ok(size(mid, 0).every(c => c === 3), 'two become three'); ok(size(mid, 3).every(c => c === 3)); const easy = at('easy'); ok(size(easy, 0).every(c => c === 2)); ok(size(easy, 1).every(c => c === 2));
  for (const p of [hard, mid, easy]) { for (const x of p.s.notes) if (x.t < 2.5 || x.t >= 10.5) eq(x.lanes, x.lanes0); const r = new Rival({ session: p.s, skill: 1 }); p.s.fx.on.pileOn.hp = 999; r.update(31); p.s.update(31); eq(p.st.misses, 0); eq(p.st.overstrums, 0); }
  const q = at('hard'), r = new Rival({ session: q.s, skill: 1 }); r.update(9); q.s.update(9); eq(q.of('sabotageOff')[0].why, 'fixed', 'ten big ones and it is over'); ok(q.s.notes.filter(x => x.t > 10.3).every(x => x.lanes === x.lanes0));
});
test('swapped lanes, piled notes and a broken string do not undo each other', () => {
  const notes = Array.from({ length: 60 }, (_, i) => n(['G', 'R', 'GY', 'B'][i % 4], 1 + i * .25)), p = play(notes), inside = () => p.s.notes.filter(x => x.t >= 4.5 && x.t < 9); p.s.sabotage('laneSwap', {}, 1); const swapped = inside().map(x => x.mask); p.s.sabotage('pileOn', {}, 1.2); p.s.sabotage('brokenString', { lane: 2 }, 1.4); ok(inside().every(x => !(x.mask & 4))); p.s.fx.stop('brokenString', 1.5, 'fixed'); p.s.fx.stop('pileOn', 1.5, 'fixed'); assert.deepEqual(inside().map(x => x.mask), swapped); p.s.fx.stop('laneSwap', 1.5, 'fixed'); ok(inside().every(x => x.lanes === x.lanes0 && x.kind === x.kind0));
});
test('Whammy Bomb: pump it out or lose the streak', () => {
  const p = play([...row(2), ...row(9, .5, 20)]); strums(p, 0, 2); p.s.sabotage('whammyBomb', {}, 1.8); for (let i = 0; i < 6; i++) p.whammy(0, 2 + i * .2).whammy(.9, 2.1 + i * .2); eq(p.of('sabotageOff')[0].why, 'fixed'); eq(p.of('boom').length, 0); eq(p.st.streak, 2);
  const q = play(row(80)); strums(q, 0, 2); q.s.sabotage('whammyBomb', {}, 1.8); strums(q, 2, 20); const r = q.st.rock; eq(q.of('boom').length, 1); near(q.of('boom')[0].t, 8.8, .02); eq(q.of('streakLost')[0].n >= 10, true); ok(r < 1);
});
test('Amp Fire burns until enough hits', () => { const idle = play(row(3, .5, 20)); idle.to(1).s.sabotage('ampFire', {}, 1); idle.to(9); ok(idle.st.rock < .36 && idle.st.rock > .3); const p = hurt('ampFire'); strums(p, 2, 9, .5, 1, 0); eq(p.of('sabotageOff')[0].why, 'fixed'); });
test('Difficulty Up brings the harder chart and rewards those who keep up', () => {
  const c = fakeChart({ duration: 90 }), s = new GameSession({ chart: c, difficulty: 'medium', loot: 'off', assist: { noFail: true } }), log = []; s.on('*', e => log.push(e)); s.update(20); const before = s.notes.length, arr = s.notes; s.state.rock = .5; s.sabotage('difficultyUp', {}, 20); eq(s.notes, arr); const part = s.notes.filter(x => x.t >= 21.5 && x.t < 29.5), hard = c.tracks.guitar.hard.filter(x => x.t >= 21.5 && x.t < 29.5); eq(part.length, Math.max(hard.length, part.length)); ok(s.notes.length !== before || part.some(x => x.count > 1)); for (let i = 1; i < s.notes.length; i++) ok(s.notes[i].t >= s.notes[i - 1].t);
  s.front = s.notes.findIndex(x => x.t > 20); const r = new Rival({ session: s, skill: 1 }); r.update(40); s.update(40); eq(log.filter(e => e.type === 'counter').length, 1); eq(log.filter(e => e.type === 'overstrum').length, 0);
  const top = new GameSession({ chart: c, difficulty: 'expert', loot: 'off' }); top.sabotage('difficultyUp', {}, 0); const seg = (z) => z.notes.filter(x => x.t >= 1.5 && x.t < 9.5).reduce((a, x) => a + x.count, 0); ok(seg(top) > seg(new GameSession({ chart: c, difficulty: 'expert', loot: 'off' })), 'experts get chords');
});
test('Difficulty Up keeps phrases winnable', () => { const c = fakeChart(); for (const at of [4, 16, 25, 36]) { const s = new GameSession({ chart: c, difficulty: 'medium', loot: 'off' }), r = new Rival({ session: s, skill: 1 }), log = []; s.on('phrase', e => log.push(e)); r.update(at); s.sabotage('difficultyUp', {}, at); r.update(66); s.update(70); ok(log.every(e => e.ok)); eq(log.length, s.villainy.phrases.filter(p => p && p.total).length); eq(s.state.misses, 0); } });
test('Pickpocket: power, then Villainy, then points; a hot streak is safe', () => {
  const a = play(row(80), { loadout: ['magnet'], tuning: { starStart: .4 } }); a.s.sabotage('pickpocket', {}, 1); eq(a.of('stolen')[0].power, 'magnet'); eq(a.st.powers[0], null); a.s.sabotage('pickpocket', {}, 1.1); near(a.of('stolen')[1].star, .25); a.s.sync(); near(a.st.starMeter, .15);
  const b = strums(play(row(80)), 0, 20), sc = b.st.score; b.s.sabotage('pickpocket', {}, 11); eq(b.of('stolen')[0].points, Math.round(sc * .02)); eq(b.st.score, sc - b.of('stolen')[0].points); const c = strums(play(row(80)), 0, 52); c.s.sabotage('pickpocket', {}, 27); eq(c.of('sabotageBlocked')[0].by, 'streak');
});
test('Earthquake: stand on the downbeat or slip', () => {
  const slip = play(row(80)); strums(slip, 0, 22); slip.s.sabotage('earthquake', {}, 11.9); strums(slip, 22, 45, .5, 1, .06); const a = slip.of('aftershock'); eq(a.length, 4); ok(a.every(e => e.slip)); const stand = play(row(80)); strums(stand, 0, 22); stand.s.sabotage('earthquake', {}, 11.9); strums(stand, 22, 45, .5, 1, .02); ok(stand.of('aftershock').every(e => e.stood)); eq(stand.st.streak, 45); ok(slip.st.streak < 45);
});
test('Stage Fright, Rusty Strings, Venom Leak, Blackout, Tinnitus', () => {
  const f = play(row(80)); strums(f, 0, 32); eq(f.st.mult, 4); f.s.sabotage('stageFright', {}, 16.6); f.to(16.7); eq(f.st.mult, 2); strums(f, 32, 46); eq(f.of('sabotageOff')[0].why, 'fixed'); eq(f.st.mult, 4);
  const notes = Array.from({ length: 60 }, (_, i) => n(i % 2 ? 'Y' : 'R', 1 + i * .25, { kind: i ? HOPO : 0 })), r = play(notes); r.s.sabotage('rustyStrings', {}, .5); eq(r.s.notes[1].kind, HOPO); eq(r.s.notes[8].kind, STRUM); for (let i = 0; i < 20; i++) r.fret(i % 2 ? 'Y' : 'R', 1 + i * .25 - .01).strum(1 + i * .25 + .03); eq(r.st.misses, 0); eq(r.of('hit')[8].points, Math.round(55 * 1.5) - 0 | 0 || 82); r.to(16); eq(r.st.active.length, 0);
  const v = play(row(80), { tuning: { starStart: .5 } }); v.to(1).s.sabotage('venomLeak', {}, 1); v.to(6); near(v.st.starMeter, .3, .01);
  for (const id of ['blackout', 'tinnitus']) { const p = play(row(80, .25)); p.to(.9).s.sabotage(id, {}, .9); strums(p, 0, 40, .25, 1, 0); ok(p.of('sabotageOff')[0].t < POWERS[id].duration - 1, id + ' ends sooner with Perfects'); }
  const d = play(row(80)); d.to(1).s.sabotage('blackout', {}, 1); d.to(3); ok(d.st.view.blackout > .95); strums(d, 4, 5); d.to(3.1); ok(d.st.view.blackout < .6, 'a hit lights the board');
});
test('Iron Streak turns a sabotage away for two charges; resistance shortens them', () => {
  const p = play(row(80), { loadout: ['ironStreak'] }); p.send('power', 1); eq(p.s.sabotage('blackout', {}, 2), 'blocked'); eq(p.of('sabotage').length, 0); eq(p.st.active[0].charges, 2); eq(p.s.sabotage('blackout', {}, 2.1), 'blocked'); eq(p.s.sabotage('blackout', {}, 2.2), true);
  const q = play(row(80), { tuning: { sabotageResist: 1 } }); q.s.sabotage('blackout', {}, 1); near(q.of('sabotage')[0].dur, 3.2);
});
test('powers survive anything: random powers and sabotages on random charts', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng('chaos' + seed), s = new GameSession({ chart: randomChart(seed), difficulty: 'expert', seed, assist: { noFail: true } }), b = new Rival({ session: s, skill: r.range(.5, 1), seed }); let score = 0;
    for (let t = 0; t < 44; t += 1 / 60) { b.update(t); s.update(t); if (r() < .012) s.fx.start(r.pick(POOLS.solo), s.now); if (r() < .012) s.sabotage(r.pick(POWER_LIST.filter(p => p.kind === 'battle')).id, {}); const st = s.state; ok(Number.isFinite(st.score) && st.score >= 0); ok(st.rock >= 0 && st.rock <= 1 && st.starMeter >= 0 && st.starMeter <= 1 && st.streak >= 0 && st.mult >= 1); score = st.score; }
    const f = s.finish(); ok(f.completed, 'seed ' + seed); eq(f.hits + f.misses, f.total, 'seed ' + seed); near(Object.values(f.breakdown).reduce((a, c) => a + c, 0), f.score, 1e-6); eq(s.state.active.length, 0); for (let i = 1; i < s.notes.length; i++) ok(s.notes[i].t >= s.notes[i - 1].t); ok(s.notes.every(x => x.state !== NS.PENDING && x.state !== NS.HOLDING), 'seed ' + seed);
  }
});
