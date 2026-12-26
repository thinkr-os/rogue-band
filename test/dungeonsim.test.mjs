// The people who play thousands of runs for us, the streets they walk, and the promises the balance of a run rests on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { MAX_WORKERS, playAll } from '../src/dungeon/sim/pool.mjs';
import { invent, shelf, libraryOf, excerpt } from '../src/dungeon/sim/charts.js';
import { playPlain, playRun } from '../src/dungeon/sim/play.js';
import { slipsFor, handsFor } from '../src/dungeon/sim/skill.js';
import { interval, report, targets, lift, TARGETS } from '../src/dungeon/sim/report.js';
import { makeMap } from '../src/dungeon/run/map.js';
import { raidLaw, parOf, PRESSURE, MAX_HEAT, HEAT_FOOTNOTE } from '../src/dungeon/run/heat.js';
import { CLASSES } from '../src/dungeon/armoury/index.js';
import { TUNE } from '../src/dungeon/raid/index.js';
import { playRaid, song } from './raid-lib.mjs';

const songs = Array.from({ length: 10 }, (_, i) => invent(700 + i, { bpm: 82 + i * 9, seconds: 110 })), library = libraryOf(shelf([], { seed: 3, invented: 12 }));

test('92% means 92%: people hit what they are supposed to hit, on every difficulty', () => {
  for (const [difficulty, list] of [['easy', [.92]], ['medium', [.85, .92, .97, .99]], ['hard', [.92]], ['expert', [.97]]]) for (const accuracy of list) {
    const got = songs.reduce((s, chart, i) => s + playPlain({ chart, difficulty, slips: slipsFor(accuracy, difficulty), hands: handsFor(accuracy), seed: i }), 0) / songs.length; assert.ok(Math.abs(got - accuracy * 100) < (accuracy > .95 ? 1.6 : 3.2), `${accuracy * 100}% on ${difficulty} hit ${got.toFixed(1)}%`);
  }
});

test('the same seed is the same person, however often we look', () => {
  const o = { chart: songs[2], difficulty: 'medium', slips: slipsFor(.92), hands: handsFor(.92), seed: 5 }, a = playPlain({ ...o, hz: 12 }); for (const hz of [7, 30, 144]) assert.equal(playPlain({ ...o, hz }), a); assert.notEqual(playPlain({ ...o, seed: 6 }), a);
  const run = () => playRun({ library, accuracy: .92, policy: 'sensible', length: 'quick', seed: 'twice', classId: 'vane', variant: 'physician' }); assert.deepEqual(run(), run());
});

test('every villain plays a run with real raids to its end, and the books add up', (t) => {
  let songsPlayed = 0, won = 0; for (const [i, c] of CLASSES.entries()) {
    const policy = ['strong', 'sensible', 'random'][i % 3], l = playRun({ library, accuracy: i % 2 ? .97 : .9, policy, heat: i * 3, length: i % 4 === 3 ? 'full' : 'quick', difficulty: ['medium', 'easy', 'hard'][i % 3], classId: c.id, variant: c.variants[i % 3].id, seed: `cast${i}`, crates: true }); songsPlayed += l.songs; won += l.won;
    assert.equal(l.won, !l.death, `${c.id} ended ${l.won ? 'free and dead' : 'nowhere'}`); assert.ok(l.songs >= 1 && l.minutes > l.music && l.items >= 2); assert.ok(l.played.every(p => p.before > 0 && p.after >= 0)); if (l.death) { assert.ok(l.played.at(-1).failed && l.death.by); assert.ok(l.death.window === null || l.death.window > 0); assert.ok(l.death.warned >= 8 - .11, `${l.death.warned} s of warning`); }
  } t.diagnostic(`${songsPlayed} songs, ${won} of ${CLASSES.length} got away`);
});

test('last chance: once a song the blow that should finish you does not, and then there are eight quiet seconds', () => {
  let deaths = 0, chances = 0; for (let s = 1; s <= 14; s++) {
    const g = playRaid(song(`last${s % 4}`, { bpm: 80 + s % 4 * 24, duration: 100 }), { seed: s, act: 1 + s % 3, skill: .45, choose: 'random', run: { cover: 45, coverMax: 100 } }), E = g.events, i = E.findIndex(e => e.type === 'lastChance'), dead = E.find(e => e.type === 'busted'), hurt = E.filter(e => e.type === 'coverLost' && !e.price); assert.ok(E.filter(e => e.type === 'lastChance').length <= 1);
    if (dead) { deaths++; assert.ok(i >= 0, `seed ${s}: dead without a last chance`); } if (i < 0) { assert.equal(g.raid.state.lastChance.ready, true); continue; } chances++;
    const c = E[i]; assert.ok(Math.abs(c.until - c.t - TUNE.last.seconds) < 1e-6); if (dead) assert.ok(dead.t >= c.until - .01, `dead ${(dead.t - c.t).toFixed(1)} s after the last chance`); assert.equal(hurt.filter(e => e.t > c.t + 1e-6 && e.t < c.until - 1e-6).length, 0, 'something landed in the quiet'); assert.ok(E.filter(e => e.type === 'threatLanded' && e.spared).every(e => e.dmg === 0 && e.t < c.until + 1e-6));
  } assert.ok(deaths >= 4 && chances >= deaths, `${deaths} deaths, ${chances} chances`);
});

test('the streets: every stop leads on, nobody crosses, no two sheds in a row, and there is always a bed before the Hero', () => {
  const rows = { first: 6, middle: 7, last: 6, quick: 4 }; for (const kind in rows) for (let s = 0; s < 250; s++) {
    const m = makeMap(`t${s}`, 1 + s % 3, kind), by = new Map(m.nodes.map(n => [n.id, n])), boss = m.nodes.filter(n => n.type === 'boss'); assert.equal(m.rows, rows[kind]); assert.equal(boss.length, 1); assert.equal(boss[0].row, m.rows - 1); assert.ok(m.nodes.filter(n => n.row === 0).length >= 2, 'a choice from the first step');
    for (const n of m.nodes) { if (n.type !== 'boss') assert.ok(n.next.length >= 1); assert.ok(n.row === 0 || m.nodes.some(p => p.next.includes(n.id)), `${n.id} cannot be reached`); for (const id of n.next) { const x = by.get(id); assert.equal(x.row, n.row + 1); if (x.type !== 'boss') { assert.ok(Math.abs(x.col - n.col) <= 1); for (const o of m.nodes) if (o.row === n.row && o.col > n.col) assert.ok(o.next.every(q => by.get(q).type === 'boss' || by.get(q).col >= x.col), 'streets cross'); if (n.type !== 'gig') assert.notEqual(x.type, n.type, `two times ${n.type} in a row`); } } }
    for (const type of ['medley', 'elite', 'mystery', 'shop', 'rest']) assert.ok(m.nodes.some(n => n.type === type), `${kind} ${s}: no ${type}`); assert.deepEqual(makeMap(`t${s}`, 1 + s % 3, kind), m);
  }
});

test('foes know who is coming: better players, later acts and more Heat always mean more, and one bad night is forgotten', () => {
  for (const k of ['hp', 'dmg']) {
    for (let act = 1; act <= 3; act++) { let last = 0; for (const par of [.5, .7, .8, .85, .9, .92, .95, .97, .99]) { const x = raidLaw(0, act, { par })[k]; assert.ok(Number.isFinite(x) && x > last - 1e-9, `${k} act ${act} at ${par}: ${x} after ${last}`); last = x; } }
    for (const par of [.8, .92, .99]) { assert.ok(raidLaw(0, 1, { par })[k] < raidLaw(0, 2, { par })[k] && raidLaw(0, 2, { par })[k] <= raidLaw(0, 3, { par })[k] * 1.0001); let last = 0; for (let h = 0; h <= MAX_HEAT; h++) { const x = raidLaw(h, 2, { par })[k]; assert.ok(x > last); last = x; } }
  }
  for (const x of [...PRESSURE.heat.hp, ...PRESSURE.heat.dmg]) assert.ok(HEAT_FOOTNOTE.includes(`${Math.round(x * 100)}%`), 'the footnote tells the truth'); assert.ok(raidLaw(10, 2).hp - raidLaw(0, 2).hp < (raidLaw(20, 2).hp - raidLaw(0, 2).hp) * .62, 'the first half of the ladder is not the steeper one'); assert.ok(PRESSURE.ref > .8); const h = (...p) => p.map(percent => ({ difficulty: 'medium', mode: 'quickplay', percent }));
  assert.equal(parOf([], 'medium'), .78); assert.ok(parOf(h(99), 'medium') > .85 && parOf(h(99), 'medium') < .92, 'one song proves little'); assert.equal(parOf(h(...Array(12).fill(99)), 'medium'), .99); assert.equal(parOf(h(...Array(30).fill(99)), 'medium'), .99); assert.equal(parOf(h(99, 99), 'hard'), .78);
});

test('the report: honest intervals, and it can talk about nothing at all', () => {
  const [a, b] = interval(5, 100); assert.ok(Math.abs(a - .0215) < .001 && Math.abs(b - .1118) < .001); assert.deepEqual(interval(0, 0), [0, 1]); assert.ok(interval(0, 50)[1] > .05);
  const log = (won, i, extra = {}) => ({ accuracy: .97, policy: 'strong', heat: 0, length: 'full', difficulty: 'medium', classId: 'vane', variant: 'physician', won, act: won ? 3 : 2, songs: 5, music: 12, minutes: 20, played: [], kits: {}, reactions: {}, foes: {}, doors: {}, rooms: {}, chances: 0, relics: won ? [`r${i % 4}`] : [], items: 5, perks: [], earned: 10, death: won ? null : { act: 2, node: 'gig', id: 'guard', by: 'x', room: 'corridor', before: 40, window: 12, warned: null, followers: .5, last8: 10, alarm: 2, worst: 'guard' }, ...extra });
  for (const logs of [[], [log(true, 0)], [log(false, 0)], Array.from({ length: 30 }, (_, i) => log(i % 2 === 0, i))]) { const s = report(logs); assert.ok(s.length > 100 && !/NaN|undefined|Infinity/.test(s), s); }
  const even = Array.from({ length: 400 }, (_, i) => log(i % 2 === 0, i, { classId: i % 4 < 2 ? 'vane' : 'stitch' })), x = lift(even, l => l.classId === 'vane'); assert.ok(Math.abs(x.ratio - 1) < .01 && x.error > .05 && x.error < .3); assert.ok(targets(even).includes('50.0%')); assert.equal(TARGETS.length, 6);
});

test('a piece of a song is a song', () => { const c = invent(9, { seconds: 200 }), x = excerpt(c, 60, 50); assert.ok(x.duration <= 60 && x.duration >= 40); assert.ok(x.tracks.guitar.medium.length > 20); assert.ok(playPlain({ chart: x, difficulty: 'medium', slips: slipsFor(.92), hands: handsFor(.92) }) > 70); });


test('simulations cannot get out of hand: no children, no pool in a thread, no second pool, four threads at the most', { timeout: 6e5 }, async (t) => {
  assert.ok(MAX_WORKERS <= 4); assert.equal(process.env.ROGUE_BAND_SIM, String(process.pid));
  const pool = new URL('../src/dungeon/sim/pool.mjs', import.meta.url).href, child = (env) => spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pool)}); console.log('in')`], { env, encoding: 'utf8' });
  const c = child(process.env); assert.notEqual(c.status, 0); assert.match(c.stderr, /may not start another process/); const { ROGUE_BAND_SIM: _, ...clean } = process.env; assert.match(child(clean).stdout, /in/, 'a process of its own may');
  const said = await new Promise((ok, no) => { const w = new Worker(`import(${JSON.stringify(pool)}).then(m => m.playAll([{}])).then(() => 'played', e => e.message).then(x => require('node:worker_threads').parentPort.postMessage(x))`, { eval: true }); w.once('message', ok); w.once('error', no); }); assert.match(said, /may not start a pool/);
  const job = (seed) => ({ accuracy: .85, policy: 'random', length: 'quick', seed }), busy = await playAll([job(0)]).then(() => null, e => e.message);
  if (busy && /already running/.test(busy)) { t.skip('somebody is measuring on this machine right now, and there is only one seat: the refusal works, the rest needs the seat'); return; } assert.equal(busy, null);
  const first = playAll([job(1), job(2), job(3)], { workers: 999 }); await assert.rejects(playAll([job(4)]), /already running/);
  const logs = await first; assert.deepEqual(logs.map(l => l.seed), [1, 2, 3]); assert.equal((await playAll([job(5)], { workers: NaN })).length, 1, 'the seat is free again');
  await assert.rejects(playAll([{ ...job(6), policy: 'nobody' }]), /nobody/); const errors = []; assert.deepEqual(await playAll([{ ...job(7), policy: 'nobody' }], { errors }), []); assert.equal(errors.length, 1);
});
