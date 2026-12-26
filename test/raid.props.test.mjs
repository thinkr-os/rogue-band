// The laws of a raid, checked tick by tick over hundreds of dungeons in songs of every shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ZOO, DIFFICULTIES, setup, drive, playRaid, referee, transcript, real, realNames, song } from './raid-lib.mjs';
import { TUNE, HERO_FOES, CITY } from '../src/dungeon/raid/index.js';

const HEROES = [...HERO_FOES, ...CITY].map(h => h.id), pickOf = (l, k) => l[k % l.length];
/** Every case differs in act, node, heat, skill and the way doors are chosen. Cover is deep, so that every raid is watched to its end. */
const caseOf = (s, i) => { const node = pickOf(['gig', 'elite', 'boss'], s + i); return { difficulty: DIFFICULTIES[i], seed: s, act: 1 + (s + i) % 3, node, hero: node === 'boss' ? pickOf(HEROES, s * 3 + i) : null, heat: (s * 5 + i) % 21, skill: pickOf([.6, .8, .9, 1], s + 3 * i), choose: pickOf(['sensible', 'random', 'greedy', 'none'], s), run: { cover: 5000, coverMax: 5000, swag: 60 } }; };
function court(name, chart, seeds) {
  let raids = 0, claws = 0, foreign = 0, worst = 0; for (const s of seeds) for (let i = 0; i < 5; i++) {
    const o = caseOf(s, i), g0 = setup(chart, o), missed = [], g = (g0.session.on('miss', e => missed.push(e.note.t)), drive(referee(g0))), who = `${name} ${o.difficulty} seed ${s} act ${o.act} ${o.node} skill ${o.skill}`; raids++; claws += g.ref.claws; foreign += g.ref.foreign; worst = Math.max(worst, g.ref.empty);
    assert.deepEqual(g.ref.late.slice(0, 3), [], `${who}: notes changed under the player's hands`); assert.deepEqual(g.ref.unfair.slice(0, 3), [], `${who}: damage nobody could see coming`); assert.deepEqual(g.ref.clumsy.slice(0, 3), [], `${who}: notes a hand cannot play`);
    assert.ok(g.ref.empty < 2.2, `${who}: ${g.ref.empty.toFixed(1)} turns with nobody to fight`); assert.equal(g.raid.hooks.errors.length, 0);
    const s1 = g.raid.state, lost = g.res.damageTaken.reduce((a, d) => a + d.amount, 0), healed = g.events.filter(e => e.type === 'heal').reduce((a, e) => a + e.amount, 0); if (!g.res.deals.length) assert.ok(Math.abs(5000 - lost + healed - s1.cover) < .06, `${who}: the books do not balance: 5000 - ${lost} + ${healed} != ${s1.cover}`);
    if (o.skill === 1) { assert.equal(g.res.damageTaken.filter(d => !d.price).length, 0, `${who}: a flawless player was hurt by ${JSON.stringify(g.res.damageTaken[0])}`); const cuts = g.events.filter(e => e.type === 'foeIntent' && e.kind === 'snap').map(e => e.t), bare = missed.filter(m => !cuts.some(t => m > t && m < t + 12)); assert.equal(bare.length, 0, `${who}: a door counted as a miss at ${bare[0]}`); }   // a string that has been cut takes a strum or two to come back, and that was announced
    for (const v of [s1.cover, s1.guard, s1.alarm, s1.swag, g.res.damageDealt]) assert.ok(Number.isFinite(v) && v >= 0, `${who}: ${v}`); assert.ok(!g.res.busted && g.res.rooms.length === g.dungeon.total, `${who}: ${g.res.rooms.length} of ${g.dungeon.total} rooms`); assert.deepEqual(JSON.parse(JSON.stringify(g.res)), g.res);
  } return { raids, claws, foreign, worst };
}
for (const [name, make] of ZOO) test(`fair, playable and never empty: ${name}`, (t) => { const r = court(name, make(), name === 'eight minutes' ? [1, 2] : [1, 2, 3, 4]); t.diagnostic(`${r.raids} raids, ${r.claws} claws, ${r.foreign} notes that were not in the song's own line, longest empty stretch ${r.worst.toFixed(2)} turns`); });
const names = realNames().filter(n => n !== 'long_mix'); for (let k = 0; k < 4; k++) test(`fair, playable and never empty: real songs ${k + 1}`, { skip: !names.length && 'no charts from real music here' }, (t) => { let raids = 0, claws = 0; for (const [i, n] of names.entries()) if (i % 4 === k) { const r = court(n, real(n), [i + 1]); raids += r.raids; claws += r.claws; } t.diagnostic(`${raids} raids, ${claws} claws`); });

test('the same inputs give the same raid, whatever the frame rate', () => {
  for (const [name, i] of [['fast', 1], ['slow', 2], ['drift', 3], ['hold', 4]]) {
    const c = song(name, { bpm: [0, 170, 70, 110, 128][i], duration: 70, swing: i === 3 ? .1 : 0, hold: i === 4 ? .4 : .1 }), o = { ...caseOf(i, i), skill: .75, run: { cover: 100, swag: 50 } }, a = playRaid(c, { ...o, hz: 60 }), base = transcript(a.events); assert.ok(base.length > 150);
    for (const hz of [60, 30, 144, 23, (T) => 20 + 180 * Math.abs(Math.sin(T * 7.3))]) { const b = playRaid(c, { ...o, hz }), x = transcript(b.events), d = base.findIndex((e, k) => e !== x[k]); assert.equal(d, -1, `${name} at ${typeof hz === 'function' ? 'uneven' : hz} Hz differs at event ${d}: ${base[d]} / ${x[d]}`); assert.equal(x.length, base.length); assert.deepEqual(b.res, a.res); }
  }
});
test('another seed is another dungeon', () => { const c = song('fast', { duration: 90 }), a = playRaid(c, { seed: 1 }), b = playRaid(c, { seed: 2 }); assert.notDeepEqual(a.dungeon.rooms.map(r => r.foes), b.dungeon.rooms.map(r => r.foes)); });

test('nobody dies of something that better play in the last eight seconds would not have stopped', (t) => {
  let deaths = 0, quick = 9e9; const songs = [song('grave', { bpm: 126, duration: 150 }), song('grave2', { bpm: 84, duration: 150 }), ...['joker', 'rap_god', 'dance128'].map(real).filter(Boolean)];
  for (const [ci, c] of songs.entries()) for (let s = 1; s <= 6; s++) {
    const o = { difficulty: pickOf(['medium', 'expert', 'easy'], s), seed: s, act: 1 + s % 3, skill: .5, choose: 'random', run: { cover: 60, coverMax: 100 } }, a = playRaid(c, o); if (!a.res.busted) continue; deaths++; const at = a.events.find(e => e.type === 'busted').t; quick = Math.min(quick, at - a.dungeon.rooms[0].t);
    const b = setup(c, o); drive(b, { until: at - 8.3 }); assert.ok(!b.raid.busted); b.rival.skill = 1; drive(b, { until: at + 6 }); assert.ok(!b.raid.busted, `song ${ci} seed ${s}: dead at ${at.toFixed(1)}, and eight seconds of flawless play did not help: ${JSON.stringify(b.events.filter(e => e.t > at - 9 && /coverLost|lastChance|busted/.test(e.type)).map(e => [+(e.t - at).toFixed(2), e.type, e.by, e.amount, e.price]))}`);   // hands are planned .3 s ahead
  } assert.ok(deaths >= (songs.length > 2 ? 12 : 4), `${deaths} deaths in ${songs.length} songs`); t.diagnostic(`${deaths} deaths, all of them avoidable; the quickest after ${quick.toFixed(0)} s`);
});
test('Cover cannot vanish in one go', () => {
  const c = song('burst', { bpm: 150, duration: 120 }); for (let s = 1; s <= 4; s++) { const g = drive(setup(c, { seed: s, act: 3, heat: 20, bot: false, difficulty: 'expert', foes: ['bouncer', 'click', 'stack+brutal'] })); assert.ok(g.res.busted); const l = g.events.filter(e => e.type === 'coverLost'); for (let i = 0; i < l.length; i++) { let sum = 0; for (let k = i; k < l.length && l[k].t < l[i].t + TUNE.burst.seconds - .01; k++) sum += l[k].amount; assert.ok(sum <= TUNE.burst.share * 100 + .11, `${sum} within ${TUNE.burst.seconds} s`); } }
});
test('cheap enough to forget about', (t) => {
  const c = real('rap_god') || song('busy', { bpm: 170, duration: 240 }), g = setup(c, { difficulty: 'expert', act: 3, heat: 20, skill: .85, run: { cover: 1e4, coverMax: 1e4 } }), { session, raid } = g; const times = []; g.session = { update(T) { const a = performance.now(); session.update(T); raid.update(T); times.push(performance.now() - a); }, finish: () => session.finish() }; g.raid = { update() { }, get busted() { return raid.busted; }, finish: () => raid.finish() }; drive(g);
  times.sort((a, b) => a - b); const sum = times.reduce((a, b) => a + b, 0) / times.length, p99 = times[Math.floor(times.length * .99)]; t.diagnostic(`session and raid together: ${(sum * 1e3).toFixed(0)} us a frame, 99th percentile ${p99.toFixed(2)} ms, worst ${times.at(-1).toFixed(1)} ms`); assert.ok(sum < .5 && p99 < 3);
});
