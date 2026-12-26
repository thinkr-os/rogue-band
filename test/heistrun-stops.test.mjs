// The two Heists as one: stops made of clips with a riff score, guards and bosses who own their song, hints that tell the whole truth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, NEW_EVENTS, hintFor } from '../src/dungeon/run/events.js';
import { STOPS, bendGoal, clipsOf, cutChart, goalPercent } from '../src/dungeon/run/stops.js';
import { castGuards, castHero, isGuard, isHero } from '../src/dungeon/run/acts.js';
import { makeMap } from '../src/dungeon/run/map.js';
import { bossesOf, guardsOf } from '../src/modes/heist/foes.js';
import { CITY, GUARDS, BOSS_IDS, foeDef } from '../src/dungeon/raid/index.js';
import { prepareSong } from '../src/dungeon/sim/play.js';
import { newRunGame, makeLibrary, playStub, reopen, chartFor, checkView } from './heistrun-lib.mjs';
import { setup, drive, song } from './raid-lib.mjs';

const game = (seed, o = {}) => newRunGame({ lib: makeLibrary(40, { seed, analyzed: 1 }), seed, skill: .8, ...o });
/** A run that stands in front of the first stop of a type, songs on the table. */
function at(type, seed = 1) {
  const g = game(seed); let v = g.run.start({ seed: `at${seed}` }); v = g.run.choosePlan(0); while (v.phase !== 'map') v = v.phase === 'reward' ? g.run.take(v.reward.picks[0].id) : g.run.next();
  const m = g.run.run.map, n = m.nodes.find(x => x.type === type), p = m.nodes.find(x => x.next.includes(n.id)); if (n.row > 0) { g.run.run.at = p.id; g.run.run.path = [p.id]; } return { g, n, v: g.run.choose(n.id) };
}

test('what a stop asks for: one clip, three clips, a guard, a whole song', () => {
  for (const [type, clips, secs] of [['gig', 1, 70], ['medley', 3, 36], ['elite', 1, 100], ['boss', 0, 0]]) for (let s = 1; s <= 4; s++) {
    const { g, n, v } = at(type, s), o = v.offer.songs[0], rq = g.run.request(o.index); assert.equal(v.phase, 'offer'); checkView(v, type); assert.equal((rq.clips || []).length, clips, type); for (const c of rq.clips || []) assert.equal(c.seconds, secs);
    if (clips) assert.equal(new Set(rq.clips.map(c => c.songId)).size, clips, 'three different songs'); if (STOPS[type].goal) { assert.ok(rq.goal.percent >= 40 && rq.goal.percent <= 98); assert.equal(rq.raid.hero, null); } else { assert.equal(rq.goal, undefined); assert.ok(foeDef(rq.raid.hero.split('+')[0]), 'somebody owns this song'); assert.equal(v.offer.boss.name, foeDef(rq.raid.hero.split('+')[0]).name); }
    if (type === 'elite') assert.equal(rq.raid.hero, n.foe);
  }
});
test('scouting shows the very clip that is played', async () => {
  for (const type of ['gig', 'medley', 'elite']) { const { g } = at(type, 3); await g.run.prepare(); const v = g.run.view(), rep = v.offer.songs[0].scouting.report, rq = g.run.request(0), chart = prepareSong({ chart: chartFor }, rq); assert.ok(rep.ok, type); assert.ok(chart.duration < 130); assert.ok(chart.songId.startsWith('clip:')); const raid = setup(chart, { seed: 1, bot: false }).dungeon; assert.ok(raid.rooms.length >= 4, 'a clip has rooms enough for decisions'); assert.deepEqual(cutChart(rq.clips.map(c => chartFor(c.songId)), rq.clips, { seed: rq.seed, difficulty: rq.difficulty }).tracks, chart.tracks); }
});
test('beating the riff score pays with a choice, missing it costs that and half the money, and nobody dies of it', () => {
  const play = (score) => { const { g } = at('gig', 5), rq = g.run.request(0); rq.goal = { ...rq.goal, points: 5000 }; assert.ok(g.run.began({ request: rq, raid: null, tally: null })); const raid = { cleared: true, busted: false, coverLeft: 60, coverMax: 100, kills: [], drops: [], swag: 0, clean: [], rooms: [], damageDealt: 1, damageTaken: [], deals: [], boss: null }, swag = g.run.run.swag, out = g.run.settle({ raid, raw: { score, percent: 90 }, request: rq }); return { v: g.run.view(), out, paid: g.run.run.swag - swag, run: g.run.run }; };
  const won = play(5000), lost = play(4999); assert.equal(won.v.phase, 'reward'); assert.equal(lost.v.phase, 'map'); assert.ok(won.paid > lost.paid * 1.7 && lost.paid > 0, `${won.paid} and ${lost.paid}`); assert.match(lost.out.view.lines[0], /4,999 of 5,000/); assert.equal(won.out.view.goal.won, true); assert.equal(lost.out.view.goal.won, false); assert.equal(lost.run.songs.length, 1); assert.equal(lost.run.songs[0].won, false);
});
test('a guard who is still standing keeps the good drawer, and there is no second night for a clip', () => {
  const { g } = at('elite', 2); playStub(g, g.run.request(0), { force: { busted: false, down: false } }); assert.equal(g.run.view().phase, 'map'); const b = at('elite', 2).g; playStub(b, b.run.request(0), { force: { busted: false, down: true } }); assert.equal(b.run.view().phase, 'reward');
});
test('the riff score asks for less room from good players, later acts and higher Heat, and is always possible', () => {
  for (const par of [.6, .78, .9, .96, .99]) for (const type of ['gig', 'medley']) { let last = 0; for (const act of [1, 2, 3]) { const p = goalPercent({ par, act, type }); assert.ok(p >= last && p <= 98); last = p; assert.ok(goalPercent({ par, act, type, heat: 20 }) >= p); } } assert.ok(goalPercent({ par: .95, act: 2, type: 'gig' }) > goalPercent({ par: .85, act: 2, type: 'gig' })); assert.ok(goalPercent({ par: .9, act: 1, type: 'gig' }) < 90, 'an ordinary night is enough in act 1');
});
test('a door to more notes moves the riff score, in the object the screen reads', () => {
  const goal = { percent: 90, points: 10000, curve: Float32Array.from({ length: 101 }, (_, i) => i * 100) }, c = goal.curve; assert.equal(bendGoal(goal, { from: 10, to: 20, by: 2 }), goal); assert.equal(goal.curve, c); assert.equal(c[20], 2000); assert.ok(Math.abs(c[100] - 12000) < 250); assert.ok(Math.abs(goal.points - 12000) < 250); for (let i = 1; i < 101; i++) assert.ok(c[i] >= c[i - 1]); assert.equal(bendGoal(undefined, { from: 0, to: 1, by: 2 }), undefined);
});

test('the nine of the city run the acts, each act its own, and no guard is on duty twice before all were', () => {
  assert.equal(CITY.length, 9); assert.equal(GUARDS.length, 6); for (let act = 1; act <= 3; act++) { const seen = new Set(); for (let s = 0; s < 40; s++) { const r = { seed: `c${s}`, act, length: 'full', heroes: [] }, id = castHero(r, []); assert.ok(isHero(id) && bossesOf(act).includes(id), `${id} in act ${act}`); seen.add(id); const nodes = makeMap(`c${s}`, act, ['first', 'middle', 'last'][act - 1]).nodes; castGuards(r, nodes); const el = nodes.filter(n => n.type === 'elite'), all = guardsOf(act); assert.ok(el.length); for (const n of el) assert.ok(isGuard(n.foe) && all.includes(n.foe)); assert.ok(new Set(el.map(n => n.foe)).size >= Math.min(all.length, el.length)); } assert.equal(seen.size, 3); }
  for (const id of BOSS_IDS) assert.ok(foeDef(id), id);
});
test('a map from before guards, and a boss nobody knows, are put right when the run is opened', () => {
  const g = game(8); g.run.start({ seed: 'old' }); for (const n of g.run.run.map.nodes) delete n.foe; g.run.run.hero = 'nobody'; g.run.store.save(); const slot = g.run.view()?.slot; reopen(g); g.run.open(slot); const r = g.run.run; assert.ok(isHero(r.hero)); for (const n of r.map.nodes) if (n.type === 'elite') assert.ok(isGuard(n.foe));
});

const long = song('duel', { bpm: 122, duration: 150 });
test('whoever owns the song is there for all of it, never counts as a follower, and every room is a round', () => {
  for (const [node, hero] of [['boss', 'caretaker'], ['boss', 'nan'], ['elite', 'hortense'], ['elite', 'yeoman']]) {
    const g = drive(setup(long, { node, hero, seed: 4, skill: .9, act: 2, run: { cover: 5000, coverMax: 5000 } })), E = g.events; assert.equal(E.filter(e => e.type === 'foeSpawn' && e.id === hero).length, 1, `${hero} comes once`); const uid = E.find(e => e.type === 'foeSpawn' && e.id === hero).uid; assert.ok(!E.some(e => e.type === 'foeFollows' && e.uid === uid), 'and is no follower'); const rounds = E.filter(e => e.type === 'round'); assert.ok(rounds.length >= 3, `${hero}: ${rounds.length} rounds`); assert.equal(g.res.boss.id, hero); assert.equal(g.res.boss.rounds.n, rounds.length); assert.equal(g.res.boss.rounds.won, rounds.filter(e => e.won).length); assert.ok(E.find(e => e.type === 'foeSpawn' && e.uid === uid).t < long.duration * .3, 'early');
  }
});
test('hits strike the people in front, the boss last', () => {
  const g = drive(setup(long, { node: 'boss', hero: 'sponsor', seed: 6, skill: 1, act: 3, choose: 'none', run: { cover: 5000, coverMax: 5000 } }), { until: 60 }); for (let i = 0; i < 40; i++) { drive(g, { until: g.T + 1 }); const l = g.raid.foes.filter(f => !f.gone && !f.quiet), front = g.raid.front?.(); if (front?.boss && l.length > 1) assert.ok(l.every(f => f.boss || f.gone || f.def?.quiet || f.untouchable), `the boss stood in front of ${l.map(f => f.id)}`); }
});

test('hints say everything a choice does, good and bad', () => {
  const words = { cover: (n) => `${Math.abs(n)} (more |less )?(Cover)`, swag: (n) => `${Math.abs(n)} swag`, coverMax: (n) => `${Math.abs(n)} (more|less) Cover`, alarm: (n) => `${n} Alarm`, heat: () => 'Heat', favours: (n) => `${n} favours` };
  for (const e of EVENTS) for (const c of e.choices) { for (const x of c.outcomes) for (const k in words) if (x.fx?.[k]) assert.match(c.hint, new RegExp(words[k](x.fx[k]), 'i'), `${e.id}: "${c.hint}" says nothing about ${k} ${x.fx[k]}`); if (c.outcomes.length > 1) assert.match(c.hint, /\d+%|Even odds/, `${e.id}: "${c.hint}" hides the odds`); const p = /^(\d+)%/.exec(c.hint); if (p) assert.ok(Math.abs(+p[1] - c.outcomes[0].p * 100) <= 1, `${e.id}: ${c.hint}`); assert.ok(!/undefined|NaN/.test(c.hint)); }
  assert.ok(NEW_EVENTS.length > 10); assert.equal(hintFor([{ p: .5, fx: { swag: 90 } }, { p: .5, fx: { cover: -12 } }]), '50%: 90 swag. Otherwise lose 12 Cover');
});
