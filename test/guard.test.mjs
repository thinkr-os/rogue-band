import test from 'node:test'; import assert from 'node:assert/strict';
import { fakeChart } from './lib/fakeChart.js'; import { drumChart } from './drums-game-lib.mjs';
import { Battle, GameSession, Rival, TeamBattle, GUARD_NOTE, oddShapes, withFrets } from '../src/game/index.js';
import { attach, equip } from '../src/modes/attach.js'; import { perkSources } from '../src/modes/heist/perks.js';
import { BOSSES, GUARDS } from '../src/modes/heist/foes.js';
const eq = assert.equal, ok = assert.ok, chart = fakeChart({ duration: 120 }), fingers = (m) => m.toString(2).split('1').length - 1;
/** A person against a robot; attacks are sent by hand. `play` puts exact hands on the person's neck that leave block notes alone. */
const duel = (o = {}, c = chart) => { const b = Battle.create({ chart: c, seed: 3, players: [{ difficulty: 'medium', assist: { noFail: true }, ...o }, { difficulty: 'medium', rival: { skill: .5 } }] }), me = b.sessions[0], log = []; for (const s of b.sessions) s.on('*', e => log.push({ ...e, of: s.player })); b.on('*', e => log.push({ ...e, of: 'b' })); return { b, me, log, of: (t, who = 0) => log.filter(e => e.type === t && e.of === who),
  strike(n, off = 0, mask = n.mask) { const t = n.t + off; b.input({ type: 'fret', player: 0, lane: 0, down: true, mask }, t - .02); b.input({ type: 'strum', player: 0 }, t); b.input({ type: 'fret', player: 0, lane: 0, down: false, mask: 0 }, t + .03); } }; };
const throwIt = (d, id = 'blackout', at = 20) => { d.b.advance(at); d.b.send(1, id, d.b.now); return d.b.state.incoming.at(-1).guard.notes[0]; };

test('block note: it comes with the attack, in time to be read, with room around it', () => {
  const d = duel(), n = throwIt(d); ok(n.t - 20 >= GUARD_NOTE.lead - .01 && n.t - 20 <= GUARD_NOTE.lead + GUARD_NOTE.reach); eq(d.of('guardNote')[0].id, 'blackout'); eq(d.b.state.incoming[0].eta, n.t);
  for (const x of d.me.notes) ok(x.guard || Math.abs(x.t - n.t) >= GUARD_NOTE.room.medium - 1e-6, 'neighbours make way'); eq(d.me.notes.filter(x => x.guard).length, 1); ok(d.me.notes.every((x, i, a) => !i || a[i - 1].t <= x.t));
  eq(d.me.state.guard, null, 'no charges'); eq(d.me.state.total, d.me.notes.filter(x => !x.leader && !x.guard).length, 'it is not in the books');
});
test('block note: a hit stops the attack, a perfect one sends it back, a miss lets it land', () => {
  const a = duel(), n = throwIt(a), was = a.me.state.score; a.strike(n, .035); a.b.advance(n.t + .06); eq(a.of('sabotageBlocked')[0]?.parry, false); eq(a.of('sabotage').length, 0); eq(a.b.state.landed[1], 0); ok(a.me.state.score > was, 'it pays'); eq(a.b.state.incoming.length, 0);
  const b = duel(), m = throwIt(b, 'ampFire'); b.strike(m, .005); b.b.advance(m.t + .04); eq(b.of('sabotageBlocked')[0]?.parry, true); const x = b.b.state.incoming[0]; eq(x.to, 1); eq(x.back, true); eq(x.guard, null, 'a robot has no block note'); b.b.advance(x.eta + .1); eq(b.of('sabotage', 1)[0].id, 'ampFire');
  const c = duel(), k = throwIt(c); const misses = c.me.state.misses; c.b.advance(k.t + .5); eq(c.of('sabotage')[0].id, 'blackout'); eq(c.of('guardMissed').length, 1); eq(c.b.state.landed[1], 1); eq(c.of('miss').some(e => e.note.guard), false); ok(c.me.state.misses >= misses);
});
test('block note: missing it or groping for it costs no streak', () => {
  const d = duel(), bot = new Rival({ session: d.me, skill: 1 }); d.b.rivals[0] = bot; d.b.advance(20); d.me.rival = d.b.rivals[0] = null; d.b.send(1, 'tinnitus', 20); const n = d.b.state.incoming[0].guard.notes[0]; d.me.rival = d.b.rivals[0] = bot; const plan = bot.plan.bind(bot); bot.plan = (x, ...r) => { if (!x.guard) plan(x, ...r); };
  d.b.advance(n.t - .06); d.me.rival = d.b.rivals[0] = null; const s = d.me.state.streak; ok(s > 20); d.b.input({ type: 'fret', player: 0, lane: 4, down: true, mask: n.mask ^ 31 }, n.t - .03); d.b.input({ type: 'strum', player: 0 }, n.t); d.b.advance(n.t + .12); eq(d.me.state.streak, s); eq(d.me.state.overstrums, 0); eq(d.of('sabotage').filter(e => e.id === 'tinnitus').length, 1);
});
test('block note: nobody rallies for ever, and two of them keep their distance', () => {
  const two = Battle.create({ chart, seed: 3, players: [{ difficulty: 'medium' }, { difficulty: 'medium' }] }), play = (p, n) => { two.input({ type: 'fret', player: p, lane: 0, down: true, mask: n.mask }, n.t - .02); two.input({ type: 'strum', player: p }, n.t); };
  two.advance(12); two.send(1, 'blackout', 12); two.send(1, 'ampFire', 12); const [x, y] = two.state.incoming.map(i => i.guard.notes[0]); ok(Math.abs(x.t - y.t) >= GUARD_NOTE.apart); play(0, x); two.advance(x.t + .02); const back = two.state.incoming.find(i => i.back); ok(back.guard); play(1, back.guard.notes[0]); two.advance(back.eta + .05); ok(!two.state.incoming.some(i => i.id === 'blackout')); eq(two.sessions[1].state.active.filter(f => f.id === 'blackout').length, 0);
});
test('block note: odd shapes, more fingers on harder songs, always on frets this chart uses', () => {
  for (const [d, f] of [['beginner', 2], ['easy', 2], ['medium', 2], ['hard', 3], ['expert', 3]]) for (const r of [[0, 2], [0, 3], [0, 4]]) for (const m of oddShapes(r, d)) { ok(fingers(m) === Math.min(f, r[1]), d + r); ok(!(m >> r[1] + 1)); if (r[1] > f - 1 && fingers(m) === f) ok(!/^1+$/.test(m.toString(2).replace(/0+$/, '')), 'with a gap'); }
  eq(fingers(oddShapes([0, 4], 'hard', 1)[0]), 2); for (const f of [3, 4]) { const d = duel({ difficulty: 'hard' }, withFrets(chart, f)), seen = new Set(); for (let t = 15; t < 90; t += 6) { const n = throwIt(d, 'tinnitus', t); ok(n.mask < 1 << f, `${f} frets`); seen.add(n.mask); d.b.advance(n.t + .5); d.b.sessions[0].fx.stop('tinnitus', d.b.now, 'fixed'); } ok(f === 3 || seen.size > 1); }
});
test('block note: the power button and the whammy keep firing powers while something is coming', () => {
  const d = duel({ loadout: ['magnet', 'moshPit'] }); throwIt(d); d.b.input({ type: 'power', player: 0 }, 20.2); eq(d.of('powerOn')[0].power, 'magnet'); eq(d.b.state.incoming.length, 1);
});
test('block note: it survives swapped lanes, a broken string, a harder chart and a change of level', () => {
  for (const id of ['laneSwap', 'brokenString', 'pileOn', 'difficultyUp', 'rustyStrings']) { const d = duel(), n = throwIt(d), mask = n.mask; d.me.fx.start(id, 20.1); ok(d.me.notes.includes(n), id); eq(n.mask, mask, id); d.strike(n); d.b.advance(n.t + .05); eq(d.of('sabotageBlocked').length, 1, id); }
  const d = duel(), n = throwIt(d); d.b.advance(20.3); d.me.setDifficulty('hard'); ok(d.me.notes.includes(n)); d.strike(n); d.b.advance(n.t + .05); eq(d.of('sabotageBlocked').length, 1);
});
test('block note: hidden loot and phrases do not suffer', () => {
  for (let seed = 1; seed < 9; seed++) { const b = Battle.create({ chart, seed, players: [{ difficulty: 'hard', rival: { skill: 1, guards: 1 } }, { difficulty: 'hard', rival: { skill: .5 } }] }), me = b.sessions[0], lost = []; let ph = 0, blocked = 0; me.on('lootLost', e => lost.push(e)); me.on('phrase', e => { ph += e.ok ? 1 : 100; }); me.on('sabotageBlocked', () => blocked++); for (let t = 10; t < 100; t += 5) { b.advance(t); b.send(1, 'tinnitus', t); } b.advance(119); eq(lost.length, 0); ok(ph < 100); ok(blocked > 1, 'blocked ' + blocked); eq(me.state.misses, 0); ok(me.fullCombo); }
});
test('block note: whoever defends stops what every boss throws', () => {
  for (const foe of [...BOSSES, ...GUARDS]) { const b = Battle.create({ chart, seed: 5, boss: foe, players: [{ difficulty: 'medium', rival: { skill: 1, guards: 1 } }] }), me = b.sessions[0]; let sent = 0, back = 0, hit = 0; me.on('guardNote', () => sent++); me.on('sabotageBlocked', e => { if (e.parry) back++; }); me.on('sabotage', () => hit++); b.advance(119); ok(sent > 0, foe.id); ok(back >= sent - 1, `${foe.id}: ${sent} thrown, ${back} sent back`); ok(hit <= 1, foe.id); }
});
test('a kit gets two pads to hit; a singer shouts, and has charges for it', () => {
  const t = TeamBattle.create({ chart: drumChart(), seed: 2, players: [{ part: 'drums', difficulty: 'medium' }, { part: 'drums', difficulty: 'medium' }] }), log = []; t.sessions[0].on('*', e => log.push(e)); t.advance(10); t.send(1, 'blackout', 10); const g = t.state.incoming[0].guard; eq(g.notes.length, 2); g.notes.forEach((n, i) => t.input({ type: 'hit', player: 0, lane: 31 - Math.clz32(n.mask), velocity: .8, limb: i ? 'L' : 'R' }, n.t + .01)); t.advance(g.t + 1); eq(log.find(x => x.type === 'sabotageBlocked')?.parry, true); ok(!log.some(x => x.type === 'sabotage'));
  const s = new GameSession({ chart }); s.singer = true; s.arms(); s.link = { threat: () => s.now + 1 }; eq(s.state.guard.n, 1); s.advance(3); eq(s.defend(3), true); eq(s.sabotage('blackout', {}, 3.2), 'parried'); eq(s.defend(3.3), false);
});
test('block note: the boons about blocking do what they say', () => {
  const src = (id) => perkSources([{ id, n: 1 }]), rig = (id) => { const q = equip(src(id), 3, true), d = duel({ tuning: q.tuning }); attach(d.me, { perks: q.perks }); return d; };
  const v = rig('hecklers'), n = throwIt(v), was = v.me.state.starMeter; v.strike(n, .035); v.b.advance(n.t + .06); ok(v.me.state.starMeter >= was + .149, 'Villainy for a block');
  const r = rig('return_sender'), m = throwIt(r); const had = r.me.powersLooted.length; r.strike(m, .005); r.b.advance(m.t + .04); eq(r.me.powersLooted.length, had + 1); const p = rig('return_sender'), k = throwIt(p), h2 = p.me.powersLooted.length; p.strike(k, .06); p.b.advance(k.t + .08); eq(p.me.powersLooted.length, h2, 'a plain block is no rebound');
  const w = rig('bouncer'), x = throwIt(w), edge = w.me.timing.perfect * 1.3; w.strike(x, edge); w.b.advance(x.t + edge + .03); eq(w.of('sabotageBlocked')[0]?.parry, true, 'a wider Perfect'); eq(w.me.state.perfects, 0, 'and still outside the books');
  eq(fingers(throwIt(rig('simple_answers')).mask), 1); eq(fingers(throwIt(duel()).mask), 2);
});
