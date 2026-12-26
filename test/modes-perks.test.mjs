import test from 'node:test'; import assert from 'node:assert/strict';
import { GameSession, Rival, Battle } from '../src/game/index.js';
import { fakeChart } from './lib/fakeChart.js';
import { equip, attach, latestLog, logOf } from '../src/modes/attach.js';
import { combineRules, toTuning, neutralRules, describeRules } from '../src/modes/rules.js';
import { PERKS, PERK, CREWS, perkSources } from '../src/modes/heist/perks.js';
import { EVENTS } from '../src/modes/heist/events.js';
import { TWISTS, DISTRICTS } from '../src/modes/career/districts.js';
import { HANDICAPS } from '../src/modes/party.js';
import { HEROES, fightSkill, rivalFor, skillFromPercent } from '../src/modes/career/heroes.js';

const charts = [3, 8].map(seed => fakeChart({ duration: 170, seed }));
/** One song through the real GameSession, played by the game's own AI, with these rule sources in force. */
function run(sources, { skill = .7, difficulty = 'medium', seed = 1, chart = charts[0], modifiers = [] } = {}) {
  const eq = equip(sources, seed), s = new GameSession({ chart, difficulty, seed, modifiers, loadout: eq.loadout, tuning: eq.tuning, assist: {} }), n = {}; attach(s, { songId: chart.songId, ...eq }); s.on('*', (e, type) => { const k = type || e.type; n[k] = (n[k] || 0) + 1; });
  const p = new Rival({ session: s, skill, seed: seed + 5 }), start = { streak: s.state.streak, star: s.state.starMeter, powers: s.state.powers.filter(Boolean).length, slots: s.state.powers.length, mult: s.state.mult }; let maxMult = 0; for (let t = -2; t < chart.duration + 1; t += .04) { p.update(t); s.update(t); maxMult = Math.max(maxMult, s.state.mult); } return { r: s.finish(), n, maxMult, start, s };
}
const mean = (src, f, o = {}, N = 4) => { let x = 0; for (let k = 0; k < N; k++) x += f(run(src, { seed: k + 1, chart: charts[k % 2], ...o })); return x / N; }, score = x => x.r.score;

test('no rules at all changes nothing, bit for bit', () => {
  const a = run([]), s = new GameSession({ chart: charts[0], difficulty: 'medium', seed: 1, assist: {} }), p = new Rival({ session: s, skill: .7, seed: 6 }); for (let t = -2; t < 171; t += .04) { p.update(t); s.update(t); } const b = s.finish();
  assert.equal(a.r.score, b.score); assert.equal(a.r.hits, b.hits); assert.deepEqual(combineRules([]), neutralRules()); assert.deepEqual(describeRules(neutralRules()), []); assert.equal(toTuning(neutralRules()).multCap, 0);
});

test('every perk, crew bonus, boon, house rule and handicap runs in the real game, the same way twice', () => {
  const all = [...PERKS, ...Object.entries(CREWS).flatMap(([k, c]) => [3, 5].map(n => ({ id: k + n, ...c[n] }))), ...EVENTS.flatMap(e => e.choices.flatMap(c => c.outcomes.map(o => o.fx?.boon).filter(Boolean))), ...TWISTS, ...HANDICAPS.map(h => ({ id: 'h' + h.level, mods: h.mods }))];
  for (const x of all) { const a = run([x]), b = run([x]); assert.ok(a.r.score > 0 && Number.isFinite(a.r.score), x.id); assert.equal(a.r.score, b.r.score, `${x.id} is not deterministic`); if (Object.keys(x.mods || {}).length) assert.ok(describeRules(combineRules([x])).length, `${x.id} has no description`); }
});

test('scoring perks raise the score, and only as much as a perk should', () => {
  const base = mean([], score), bad = []; for (const id of ['clean_cuts', 'snowball', 'calluses', 'grudge', 'no_witnesses', 'preloaded', 'slow_poison', 'evil_eye', 'monologue', 'absolute_power', 'screamer', 'hostage_note', 'rubber_wrist', 'arms_dealer', 'dead_eye', 'drop_dealer', 'power_chords', 'earthmover', 'glass_guitar', 'cracked_crown', 'caffeine', 'crossroads']) { const k = mean([PERK[id]], score) / base; if (!(k > 1.005 && k < 2.2)) bad.push(`${id} x${k.toFixed(3)}`); }
  assert.deepEqual(bad, []); const venom = ['preloaded', 'evil_eye', 'monologue', 'absolute_power', 'slow_poison'], owned = venom.map(id => ({ id, n: 1 })), parts = venom.reduce((n, id) => n + mean([PERK[id]], score) / base - 1, 0), whole = mean(perkSources(owned), score) / base - 1;
  console.log(`five Cult perks: +${(parts * 100).toFixed(0)}% one by one, +${(whole * 100).toFixed(0)}% together`); assert.ok(whole > parts, 'a crew is worth less than its parts');
});

test('perks do what their text says', () => {
  const b = run([]); assert.equal(run([PERK.running_start]).start.streak, 20); assert.ok(run([PERK.running_start]).start.mult > b.start.mult); assert.ok(Math.abs(run([PERK.preloaded]).start.star - .25) < .001); assert.equal(run([{ ...PERK.concealed, stacks: 2 }]).start.powers, 2);
  assert.equal(run([PERK.armoury]).start.powers, 2); assert.equal(run([PERK.armoury]).start.slots, b.start.slots + 1); assert.equal(run([PERK.no_witnesses]).maxMult >= 5, true); assert.equal(run([PERK.monologue], { skill: .97 }).maxMult, 12); assert.equal(run([], { skill: .97 }).maxMult, 8);
  assert.ok(run([PERK.steady_hands]).r.perfects > b.r.perfects); assert.ok(mean([{ ...PERK.sticky_fingers, stacks: 3 }], x => x.r.powersLooted) > mean([], x => x.r.powersLooted) * 1.3); assert.ok(mean([PERK.bass_case], x => x.r.powersUsed.length) > mean([], x => x.r.powersUsed.length));
  const o = { skill: .3, difficulty: 'expert' }, dies = (src) => mean(src, x => x.r.failed ? 1 : 0, o, 6), base = dies([]); assert.ok(dies([PERK.thick_skin]) < base); assert.ok(dies([PERK.back_door]) < base); assert.ok(dies([PERK.iron_grip, PERK.iron_grip, PERK.thick_skin]) < base);
  const lost = (src) => mean(src, x => x.r.score, { skill: .5 }); assert.ok(lost([PERK.grudge]) > lost([]) * 1.03);
});

test('missed notes and drops are remembered for the practice room, and a seek forgets them', () => {
  const x = run([], { skill: .4 }), log = logOf(x.s); assert.equal(latestLog(), log); assert.equal(log.misses.length, x.r.misses); assert.equal(log.songId, charts[0].songId); assert.ok(log.misses.every(t => charts[0].tracks.guitar.medium.some(n => Math.abs(n.t - t) < 1e-6))); x.s.seek(10); assert.equal(log.misses.length, 0);
});

test('the rival skill scale turns a hit rate back into itself', () => {
  for (const sk of [.3, .5, .7, .9]) { const pct = mean([], x => x.r.percent, { skill: sk }, 6), back = skillFromPercent(pct); assert.ok(Math.abs(back - sk) < .13, `${sk} plays ${pct.toFixed(1)}% which reads as ${back.toFixed(2)}`); }
});

test('Heroes: winnable for everybody, harder along the road, easier after every defeat', () => {
  const N = 24, win = (d, losses) => { let w = 0, n = 0; for (const p of [.35, .6, .85]) for (let k = 0; k < N; k++) { const id = d.hero.id, rq = rivalFor(id, fightSkill({ base: HEROES[id].skill, form: p, edge: d.edge, losses }), 'medium'), b = Battle.create({ chart: charts[k % 2], seed: k * 31 + 1, players: [{ difficulty: 'medium', rival: { skill: p } }, { difficulty: 'medium' }], boss: rq.boss }); b.advance(170); if (b.finish().winner === 0) w++; n++; } return w / n; };
  const first = DISTRICTS.map(d => win(d, 0)), third = DISTRICTS.map(d => win(d, 2)); console.log('Hero fights won, first try → after two defeats:', DISTRICTS.map((d, i) => `${d.hero.id} ${(first[i] * 100).toFixed(0)}→${(third[i] * 100).toFixed(0)}%`).join('  '));
  for (const [i, d] of DISTRICTS.entries()) { assert.ok(first[i] >= .35, `${d.hero.id} ${first[i]}`); assert.ok(third[i] >= .7); } assert.ok(first[0] > first[3] && first[3] > first[6] - .05); const s = HEROES.max; assert.equal(rivalFor('max', .5, 'hard').boss.attacks, s.attacks);
});

test('perks also work inside a boss fight', () => {
  const eq = equip([PERK.running_start, PERK.back_door, PERK.concealed, PERK.chain_custody], 5, true), b = Battle.create({ chart: charts[0], seed: 3, players: [{ difficulty: 'medium', rival: { skill: .7 }, tuning: eq.tuning, loadout: eq.loadout }, { difficulty: 'medium' }], boss: rivalFor('chip', .6, 'medium').boss });
  attach(b.sessions[0], { songId: 'x', ...eq }); assert.equal(b.sessions[0].state.streak, 20); assert.equal(b.sessions[0].state.powers.filter(Boolean).length, 1); b.advance(170); const r = b.finish(); assert.ok(r.winner === 0 || r.winner === 1); assert.ok(r.players[0].score > 0);
});
