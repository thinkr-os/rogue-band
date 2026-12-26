// The armoury inside the real Raid, on real songs: strict mode throws on the first hook that fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { song, demoCharts } from './armoury-raid.mjs';
import { PLANS, measure, ratio } from './armoury-table.mjs';
import * as A from '../src/dungeon/armoury/index.js';
import { rng } from '../src/core/rng.js';
import { randomChart } from './game-lib.mjs';

const charts = demoCharts(), DIFF = ['easy', 'medium', 'hard', 'expert'];
const guitar = (r, difficulty) => { const c = r.pick(A.CLASSES), l = A.FRETS[difficulty], it = [A.makeClass(c.id, r.pick(c.variants).id)]; for (let i = 0; i < l; i++) if (r() < .8) it.push(A.makeRune(r.pick(A.RUNES).id, r.pick(A.RARITIES), i)); for (const s of A.SLOTS) if (r() < .85) it.push(A.makePart(r.pick(A.PARTS.filter(p => p.slot === s.id)).id, r.pick(A.RARITIES), { rand: r, lanes: l })); for (const d of r.shuffle(A.RELICS).slice(0, r.int(1, 9))) it.push(A.makeRelic(d.id)); return it; };
const legal = (x, tag) => { let p = null; for (const n of x.session.notes) { assert.ok(n.lanes >= 0 && n.lanes < 32 && Number.isFinite(n.t) && n.dur >= 0 && [0, 1, 2, 3].includes(n.kind), tag); if (p) assert.ok(n.t >= p.t, `${tag}: order`); p = n; } };

test('random guitars survive real songs, and every hook runs clean', () => {
  const r = rng(21); let n = 0, kills = 0; for (let k = 0; k < 90; k++) {
    const difficulty = r.pick(DIFF), it = guitar(r, difficulty), chart = k % 3 === 2 ? randomChart(k) : charts[k % charts.length], x = song(it, { chart, difficulty, act: 1 + k % 3, heat: k % 7, seed: k, skill: .55 + .4 * r(), node: r.pick(['gig', 'elite', 'boss']), choose: r.pick(['sensible', 'greedy', 'safe', 'random', 'none']), immortal: k % 4 > 0 }), tag = it.map(i => i.id).join(' ');
    assert.equal(x.hooks.errors?.length || 0, 0, tag); assert.equal(x.hooks.cut || 0, 0, `cut short: ${tag}`); for (const f of ['damageDealt', 'purse', 'coverLeft']) assert.ok(Number.isFinite(x.res[f]) && x.res[f] >= 0, `${f} ${x.res[f]}: ${tag}`); legal(x, tag); n++; kills += x.res.kills.length;
  } console.log(`# ${n} songs, ${kills} kills`);
});
test('a song is the same at 30, 60 and 144 frames, and the second time', () => { for (const p of ['shredder', 'bender', 'alchemist', 'plague']) { const go = (hz) => { const x = song(PLANS[p], { chart: charts[1], difficulty: 'hard', hz, act: 2, seed: 3, bend: false }); return [x.res.damageDealt.toFixed(3), x.res.kills.length, x.res.swag, x.healed.toFixed(3)].join(' '); }; const a = go(60); assert.equal(go(60), a, p); assert.equal(go(30), a, p); assert.equal(go(144), a, p); } });

// ---- relics that need the raid to do something for them
const both = (ids, o) => { const q = { chart: charts[2], difficulty: 'expert', act: 2, seed: 2, choose: 'none', ...o }; return [song(ids, q), song([], q)]; };
const count = (x, f, from = 0) => x.session.notes.filter(n => !n.tag && !n.gem && n.t >= from && f(n)).length;
/** Notes nobody had other plans for, over all songs: in all of them and in their second halves alone. */
const everywhere = (id, f, by) => { const n = [0, 0], m = [0, 0]; for (const chart of charts) { const [x, y] = both([id], { chart }), d = chart.duration / 2; legal(x, id); [0, d].forEach((from, i) => { n[i] += count(x, f, from); m[i] += count(y, f, from); }); } for (const i of [0, 1]) assert.ok(by > 1 ? n[i] > m[i] * by : n[i] < m[i] * by, `${id}: ${n[i]} notes, ${m[i]} without it`); };
test('rewriting relics change the whole song, not only its first room', () => {
  everywhere('hammer_house', n => n.kind === 1, 1.4); everywhere('pedal_point', n => n.dur > 0, 1.2); everywhere('drop_d', n => !n.lanes, 1.3); everywhere('open_flame', n => !n.lanes, 1.15); everywhere('four_fingers', n => n.lanes & 16, .5 /* what is left was written by a Tribute Act: your last bar, one fret over, orange and all */);
  let rolls = 0; for (const chart of charts) { const [a, b] = both(['drum_school'], { chart }); rolls += count(a, n => n.kind === 3) - count(b, n => n.kind === 3); } assert.ok(rolls >= 6, `${rolls} rolls`);
  const [z] = both(['hammer_house', 'pedal_point', 'four_fingers', 'drop_d', 'drum_school', 'open_flame']); legal(z); assert.equal(z.hooks.errors?.length || 0, 0);
});
test('claws put there by relics are there, and only they pay', () => { const named = (x, n) => x.session.notes.filter(m => m.tag?.act?.name === n).length; const [x] = both(['claws_out']); assert.ok(named(x, 'Claws Out') >= 4, `${named(x, 'Claws Out')}`); const [y] = both(['ghost_writer'], { skill: .6 }); assert.ok(named(y, 'Ghost Writer') >= 4); const [z] = both([]); assert.equal(named(z, 'Claws Out') + named(z, 'Ghost Writer'), 0); });
test('The Green Hand plays, Nervous Amp fires, doors go blank, Villainy drinks', () => {
  const auto = (x) => x.session.notes.filter(n => n.lanes === 1 && n.auto).length, [a, b] = both(['green_hand']); void auto; const miss = (x) => x.session.notes.filter(n => n.lanes === 1 && !n.gem && n.state === 2).length; assert.ok(miss(a) < miss(b) || miss(b) === 0, `${miss(a)} of ${miss(b)}`); assert.deepEqual(a.raid.autos?.map(q => q.lanes), [1]);
  let fired = 0; const watch = { id: 'w', name: 'w', text: '', order: 96, hooks: { ampFire() { fired++; } } }; song(['nervous_amp', 'last_word:legendary'], { chart: charts[2], difficulty: 'hard', act: 2, seed: 2, choose: 'none', skill: .8, effects: [watch] }); assert.ok(fired >= 4, `${fired}`);
  assert.equal(both(['no_refunds'])[0].raid.flags.noSigns, true); const c = song(['eternal_thirst'], { chart: charts[0], difficulty: 'hard', act: 1, seed: 1 }); assert.ok(c.res.damageTaken.some(d => d.price), 'it drinks');
});
test('every guitar in the middle of a run is worth having, and none is worth everything', () => {
  const o = { hp: 3, seeds: [1], diffs: ['medium', 'hard'] }, none = measure([], o), rows = Object.entries(PLANS).map(([k, p]) => [k, ratio(measure(p, o), none)]); console.log('# ' + rows.map(([k, d]) => `${k} ${d.toFixed(1)}`).join(', ')); for (const [k, d] of rows) assert.ok(d > 1.3 && d < 5.2, `${k} ${d.toFixed(2)}`);
});
