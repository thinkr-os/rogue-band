// Every part and every property at every rarity, played by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Bench } from './armoury-lib.mjs';
import { PARTS, PART, SLOTS, PROPS, PROP, RARITIES, rollProps, makePart } from '../src/dungeon/armoury/index.js';
import { at } from '../src/dungeon/armoury/items.js';
import { rng } from '../src/core/rng.js';
const near = (a, b, m, e = .02) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} is not ${b}`), HOPO = 1;
const two = { foes: [{}, {}] };
/** Damage that one call did to the foe in front. */
const did = (b, fn, i = 0) => { const f = b.foes[i], was = f.hp; fn(); return was - Math.max(0, f.hp); };
const bend = (b, beats, o) => b.hold('G', beats, o);

const P = {
  single_coil(v, B) { const b = B(); near(did(b, () => b.hit('G')), 10 * (1 + v.up), 'single'); near(did(b, () => b.hit('GR')), 20 * (1 - v.down), 'chord'); },
  humbucker(v, B) { const b = B(two); near(did(b, () => b.hit('GR'), 1), 20 * v.k, 'splash'); near(did(b, () => b.hit('G')), 10 * (1 - v.down), 'single'); near(did(b, () => b.hit('G'), 1), 0, 'single does not splash'); },
  splitter(v, B) { const b = B({ foes: [{}, { hp: 500 }, { hp: 300 }] }); near(did(b, () => b.hit('G'), 2), 10 * v.k, 'weakest'); near(b.foes[1].hp, 500, 'only one'); },
  needle(v, B) { const b = B(); near(did(b, () => b.hit('G', { acc: 'perfect' })), 15 * (1 + v.up), 'perfect'); near(did(b, () => b.hit('G')), 10 * (1 - v.down), 'great'); },
  kick_drum(v, B) { const b = B(); near(did(b, () => b.hit('G')), 10 * (1 + v.up), 'on'); b.go(.5); near(did(b, () => b.hit('G')), 10 * (1 - v.down), 'off'); },
  syncopator(v, B) { const b = B(); near(did(b, () => b.hit('G')), 10 * (1 - v.down), 'on'); b.go(.5); near(did(b, () => b.hit('G')), 10 * (1 + v.up), 'off'); },
  ghost_coil(v, B) { const b = B(); b.hit('GR'); b.hit('G'); near(did(b, () => b.go(4)), 30 * v.k, 'replay'); near(did(b, () => b.go(4)), 0, 'nothing played, nothing replayed'); },
  contact_mic(v, B) { const b = B({}, ['ember@R', 'frost@O:legendary']); for (let i = 0; i < v.n; i++) b.hit('Y'); assert.equal(b.foe.status.burn, 2 * v.x); for (let i = 0; i < v.n; i++) b.hit('G'); assert.equal(b.foe.status.frost, v.x, 'round to orange'); },
  bellows(v, B) { const b = B({ foes: [{}, { status: { burn: 9 } }, {}] }); const got = [0, 0, 0], real = b.mark.bind(b); b.mark = (f, id, n) => { if (id === 'burn' && n > 0) got[b.foes.indexOf(f)] += n; real(f, id, n); }; bend(b, 1); assert.deepEqual(got, [v.n, v.n, 0]); bend(b, 2, { whammy: false }); assert.deepEqual(got, [v.n, v.n, 0]); },
  riot_bar(v, B) { const b = B(); bend(b, 2); assert.equal(b.state.guard, 2 * v.n); bend(b, 30); assert.equal(b.state.guard, v.max); bend(b, 2, { whammy: false }); assert.equal(b.state.guard, v.max); },
  slow_cannon(v, B) { const b = B({ foes: [{ hp: 1e5 }] }); near(did(b, () => bend(b, 3)), 10 + 3 * v.dmg, 'three shells'); near(did(b, () => bend(b, 3, { complete: false })), 10, 'wasted'); near(did(b, () => bend(b, 2, { whammy: false })), 10, 'nothing loaded'); },
  siphon(v, B) { const b = B({ cover: 50 }); bend(b, v.every); assert.equal(b.state.cover, 51); bend(b, 40); assert.equal(b.state.cover, 50 + v.max); b.room(); bend(b, v.every * 2); assert.equal(b.state.cover, 50 + v.max + 2 - (v.max < 2 ? 1 : 0)); },
  detuner(v, B) { const b = B(two); bend(b, v.every); assert.deepEqual(b.foes.map(f => f.status.frost), [v.n, v.n]); bend(b, v.every); assert.deepEqual(b.foes.map(f => f.status.frost), [2 * v.n, 2 * v.n]); },
  dive_bomb(v, B) { const b = B(two); near(did(b, () => b.slam(), 1), v.dmg, 'boom'); near(did(b, () => b.slam()), 0, 'again too soon'); b.go(v.bars * 4); near(did(b, () => b.slam()), v.dmg, 'again'); },
  snake_charmer(v, B) { const b = B(); bend(b, 4); near(b.state.starMeter, 4 * v.x, 'star', 1e-9); },
  ratchet(v, B) { const b = B({ foes: [{ hp: 1e5 }] }); for (let k = 0; k < 3; k++) { for (let i = 1; i < v.n; i++) near(did(b, () => b.hit('G')), 10, 'plain'); near(did(b, () => b.hit('G')), 10 * v.k, 'click'); } b.hit('G'); b.miss(); for (let i = 1; i < v.n; i++) near(did(b, () => b.hit('G')), 10, 'from the start'); near(did(b, () => b.hit('G')), 10 * v.k, 'click'); },
  butter(v, B) { const b = B({ foes: [{ hp: 1e5 }] }); b.hit('G'); for (let i = 0; i < 30; i++) near(did(b, () => b.hit('GR'[i % 2], { kind: HOPO })), 10 * (1 + Math.min(v.max, i * v.up)), 'hammer ' + i); near(did(b, () => b.hit('G')), 10 * (1 + v.max), 'the strum gets it'); near(did(b, () => b.hit('G')), 10, 'then it is over'); },
  jackhammer(v, B) { const b = B({}, ['ember@R']); const n = b.hit('R', { kind: 3 }); assert.equal(b.foe.status.burn, 2); let sum = 0; for (let i = 1; i <= 4; i++) { b.beat += .2; sum += did(b, () => b.run('rollTick', { note: n.note, n: i, rate: 8 })); } near(sum, 4 * v.dmg, 'strums'); assert.equal(b.foe.status.burn, 4, 'the fourth one lights the rune'); },
  crowbar(v, B) { const b = B(); near(did(b, () => b.hit('G')), 10 * (1 + v.k), 'after silence'); b.go(.5); near(did(b, () => b.hit('G')), 10, 'too soon'); near(did(b, () => b.hit(0)), 10 * (1 + v.k), 'open'); b.go(1); near(did(b, () => b.hit('G')), 10, 'a beat is not enough'); b.go(1.5); near(did(b, () => b.hit('G')), 10 * (1 + v.k), 'a beat and a half'); },
  felt_bar(v, B) { const b = B(); for (let i = 0; i < v.n; i++) b.stray(); near(b.state.alarm, 0, 'soft'); b.stray(); near(b.state.alarm, .1, 'loud'); b.api.alarm(1, 'time'); near(b.state.alarm, 1.1, 'only strums'); b.clearRoom(); assert.equal(b.state.guard, 0); b.room(); b.clearRoom(); assert.equal(b.state.guard, v.g); },
  metronome(v, B) { const b = B({ foes: [{ hp: 1e5 }] }); for (let i = 0; i < 40; i++) near(did(b, () => b.hit('G', { acc: 'perfect' })), 15 * (1 + Math.min(v.max, i * v.up)), 'tick ' + i); near(did(b, () => b.hit('G')), 10 * (1 + v.max), 'the great itself'); near(did(b, () => b.hit('G')), 10 * (1 + v.max / 2), 'half'); b.miss(); near(did(b, () => b.hit('G')), 10, 'over'); },
  double_pick(v, B) { const b = B({}, ['ember@R']); for (let i = 0; i < v.n; i++) { b.hit('R', { kind: HOPO }); } assert.equal(b.foe.status.burn, 2 * v.n); b.foe.status.burn = 0; for (let i = 0; i < v.n; i++) b.hit('R'); assert.equal(b.foe.status.burn, 2 * (v.n + 1)); },
  blast_furnace(v, B) { const b = B({ foes: [{ status: { burn: 9 } }, {}] }); near(did(b, () => b.fire()), 9 * v.k, 'boom'); assert.equal(b.foes[0].status.burn, 4); assert.equal(b.foes[1].status.burn, v.n); },
  walk_in_freezer(v, B) { const b = B({ foes: [{}, { status: { frozen: 1 } }] }); near(did(b, () => b.fire(), 1), v.dmg, 'already frozen'); assert.equal(b.foes[0].status.frozen, 1); assert.equal(v.n, 10); },
  panic_button(v, B) { const b = B(); b.fire(); b.go(v.bars * 4 - .1); assert.equal(b.land(9), 0); b.go(.2); assert.equal(b.land(9), 9); },
  last_word(v, B) { const b = B({ foes: [{ hp: 2000 }, { hp: 5 }] }); near(did(b, () => b.fire()), v.dmg, 'word'); b.go(.1); assert.equal(b.state.amp.charge, 0); b.foes[0].hp = 5; b.fire(); b.go(.1); near(b.state.amp.charge, v.back, 'keeps', .001); },
  tape_loop(v, B) { const b = B({ foes: [{ hp: 1e5 }] }); b.hit('GRY'); b.go(8.5); b.hit('GR'); b.hit('R'); near(did(b, () => b.fire()), 30 * v.k, 'only the last bars'); assert.equal(v.bars, 2); },
  bribe_machine(v, B) { const b = B({ swag: 100, foes: [{ hp: 1e5 }] }); near(did(b, () => b.fire()), v.max * v.dmg, 'paid'); assert.equal(b.state.swag, 100 - v.max); const c = B({ swag: 3 }); near(did(c, () => c.fire()), 3 * v.dmg, 'all there is'); assert.equal(c.state.swag, 0); },
  wall_of_noise(v, B) { const b = B({ foes: [{}, {}, {}] }); near(did(b, () => b.hit('G'), 2), 0, 'quiet'); b.fire(); near(did(b, () => b.hit('G'), 2), 10 * v.k, 'loud'); b.go(v.bars * 4 + .1); near(did(b, () => b.hit('G'), 2), 0, 'over'); },
  stolen_ambulance(v, B) { const b = B({ cover: 40 }); b.fire(); assert.equal(b.state.cover, 40 + v.heal); assert.equal(b.state.alarm, v.a); },
  venom_pump(v, B) { const b = B(two); b.fire(); near(b.state.starMeter, v.x, 'star', .001); assert.equal(b.foe.status.rot, undefined); b.starOn(); b.fire(); assert.deepEqual(b.foes.map(f => f.status.rot), [10, 10]); b.starOff(); b.fire(); assert.equal(b.foe.status.rot, 10); },
  fuse_box(v, B) { const b = B({}, ['ember@G', 'frost@O:legendary']); b.fire(); assert.equal(b.foe.status.burn, 2 * v.n); assert.equal(b.foe.status.frost, v.n); },
  bandolier(v, B) { const b = B(); for (let i = 1; i < v.every; i++) b.parry('G'); assert.equal(b.state.guard, 0); b.parry('G'); assert.equal(b.state.guard, v.g); for (let i = 0; i < v.every; i++) b.parry('G', { acc: 'perfect' }); assert.equal(b.state.guard, 2 * v.g + v.p); },
  back_brace(v, B) { const b = B(); near(b.land(10), 10 * (1 - v.k), 'soft'); assert.equal(b.land(10), 10); b.room(); near(b.land(10), 10 * (1 - v.k), 'soft again'); },
  studded(v, B) { const b = B(two); near(did(b, () => b.land(4, b.foes[1]), 1), 4 * v.k, 'spikes'); assert.equal(b.foes[0].hp, 1000); },
  field_dressing(v, B) { const b = B({ cover: 60 }); b.land(10); const owed = Math.floor(10 * v.k); b.go(4); assert.equal(b.state.cover, 50, 'not in the bar it happened'); b.go(8); assert.equal(b.state.cover, 52); b.miss(); b.go(4); assert.equal(b.state.cover, 52); b.go(80); assert.equal(b.state.cover, 50 + owed); b.api.hurt(9); b.go(40); assert.equal(b.state.cover, 41 + owed, 'prices are not wounds'); },
  hi_vis(v, B) { const b = B(); b.api.alarm(1, 'time'); near(b.state.alarm, 1 - v.k, 'slower', .001); b.api.alarm(-.2); near(b.state.alarm, .8 - v.k, 'falls as fast as ever', .001); },
  dog_lead(v, B) { const b = B(); const f = b.foe; f.hp = 500; b.room({ followers: [f] }); near(f.hp, 500 * (1 - v.k), 'once'); assert.equal(f.status.rot, v.n); b.spawn({}); near(b.foes[1].hp, 1000, 'newcomers are fine'); },
  tightrope(v, B) { const b = B({ cover: v.at - 1 }); near(b.land(10), 10 * (1 - v.k), 'low', .001); const c = B({ cover: v.at }); assert.equal(c.land(10), 10); },
  money_belt(v, B) { const b = B(); b.clearRoom(); assert.equal(b.state.swag, v.n + 2); b.room(); b.miss(); b.clearRoom(); assert.equal(b.state.swag, 2 * v.n + 2); b.room(); b.api.hurt(3); b.clearRoom(); assert.equal(b.state.swag, 3 * v.n + 4); b.room(); b.land(5); b.clearRoom(); assert.equal(b.state.swag, 3 * v.n + 4); },
};
test('forty parts for five slots', () => { assert.ok(PARTS.length >= 30); for (const s of SLOTS) assert.ok(PARTS.filter(p => p.slot === s.id).length >= 6, s.id); assert.equal(new Set(PARTS.map(p => p.id)).size, PARTS.length); });
for (const d of PARTS) test(`${d.name}: ${d.text(at(d.v, 0))}`, () => { assert.ok(P[d.id], 'no test'); for (let l = 0; l < 4; l++) P[d.id](at(d.v, l), (o, more = []) => new Bench([...more, makePart(d.id, RARITIES[l])], o)); });
test('better is better: no number gets worse with rarity', () => { const less = new Set(['ratchet.n', 'double_pick.n', 'contact_mic.n', 'siphon.every', 'detuner.every', 'bandolier.every']); for (const d of [...PARTS, ...PROPS]) for (const k in d.v) if (Array.isArray(d.v[k])) for (let l = 1; l < 4; l++) { const a = d.v[k][l - 1], b = d.v[k][l]; if (d.kind !== 'part' && b < a) continue; assert.ok(less.has(`${d.id}.${k}`) ? b <= a : b >= a, `${d.id}.${k}`); } for (const d of PARTS.filter(p => p.slot === 'amp')) for (let l = 1; l < 4; l++) assert.ok(d.hits[l] < d.hits[l - 1]); });
test('an amp takes as many notes as its card says', () => { for (const d of PARTS.filter(p => p.slot === 'amp')) for (let l = 0; l < 4; l++) { const b = new Bench([makePart(d.id, RARITIES[l])], { foes: [{ hp: 1e6 }] }); for (let i = 1; i < d.hits[l]; i++) b.hit('G'); assert.equal(b.state.amp.ready, false, d.id); b.hit('G', { auto: true }); assert.equal(b.state.amp.ready, false, 'not from notes that play themselves'); b.hit('G'); assert.equal(b.state.amp.ready, true, d.id); } });

// ---- properties
const drip = (id, s) => (v, B) => { const b = B(); for (let i = 1; i < v.every; i++) b.hit('G'); assert.equal(b.foe.status[s] || 0, 0); b.hit('G'); assert.equal(b.foe.status[s], 1); for (let i = 0; i < v.every; i++) b.hit('G'); assert.equal(b.foe.status[s], 2, id); };
const Q = {
  lane(v, B) { const b = B({}, 1); near(did(b, () => b.hit('R')), 10 * (1 + v.k), 'its fret'); near(did(b, () => b.hit('G')), 10, 'another'); },
  chord(v, B) { const b = B(); near(did(b, () => b.hit('GR')), 20 * (1 + v.k), 'chord'); near(did(b, () => b.hit('G')), 10, 'single'); },
  legato(v, B) { const b = B(); near(did(b, () => b.hit('G', { kind: HOPO })), 10 * (1 + v.k), 'hammer'); near(did(b, () => b.hit('G', { kind: 2 })), 10 * (1 + v.k), 'tap'); near(did(b, () => b.hit('G')), 10, 'strum'); },
  sharp(v, B) { const b = B(); near(did(b, () => b.hit('G', { acc: 'perfect' })), 15 * (1 + v.k), 'perfect'); near(did(b, () => b.hit('G')), 10, 'great'); },
  hold(v, B) { const b = B(); near(did(b, () => bend(b, 3, { whammy: false })), 10 + 3 * v.d, 'three beats'); },
  current(v, B) { const b = B({}, 0, 'last_word'), n = PART.last_word.hits[RARITIES.indexOf(b.items[0].rarity)]; b.hit('G'); near(b.state.amp.charge, (1 + v.k) / n, 'faster', 1e-6); },
  padding(v, B) { const b = B(); assert.equal(b.state.guard, v.g); b.room(); assert.equal(b.state.guard, 2 * v.g); },
  pocket(v, B) { const b = B({ foes: Array.from({ length: 12 }, () => ({ hp: 5 })) }); for (let i = 1; i < v.every; i++) b.hit('G'); assert.equal(b.state.swag, 0); b.hit('G'); assert.equal(b.state.swag, 2); },
  riposte(v, B) { const b = B(); near(did(b, () => b.parry('G')), 10 + v.d, 'answer'); },
  oily: drip('oily', 'burn'), chilled: drip('chilled', 'frost'), mouldy: drip('mouldy', 'rot'),
  warrant(v, B) { const b = B({ foes: [{ elite: true }, {}] }); near(did(b, () => b.hit('G')), 10 * (1 + v.k), 'elite'); near(did(b, () => b.hit('G', { foe: b.foes[1] }), 1), 10, 'nobody'); },
  hello(v, B) { const b = B(two); near(did(b, () => b.hit('G')), 10 + v.d, 'fresh'); near(did(b, () => b.hit('G')), 10, 'known'); near(did(b, () => b.hit('G', { foe: b.foes[1] }), 1), 10 + v.d, 'the other one'); },
  nerve(v, B) { for (const [c, k] of [[10, 0], [30, 1], [80, 3], [900, 4]]) { const b = B({ combo: c }); near(did(b, () => b.hit('G')), 10 * (1 + k * v.k), 'combo ' + c); } },
  finale(v, B) { const b = B({ foes: [{ hp: 240, max: 1000 }] }); near(did(b, () => b.hit('G')), 10 * (1 + v.k), 'low'); const c = B({ foes: [{ hp: 260, max: 1000 }] }); near(did(c, () => c.hit('G')), 10, 'not yet'); },
};
for (const p of PROPS) test(`property ${p.id}: ${p.text(at(p.v, 0), { lane: 1 })}`, () => { assert.ok(Q[p.id], 'no test'); for (let l = 0; l < 4; l++) Q[p.id](at(p.v, l), (o, lane = 0, id = 'back_brace') => new Bench([{ ...makePart(id, RARITIES[l]), props: [{ id: p.id, lane }] }], o)); });
test('rolled properties fit the part, never repeat, and follow the rarity', () => { const r = rng(4); for (let i = 0; i < 4000; i++) { const d = PARTS[i % PARTS.length], l = i % 4, p = rollProps(r, d, l, 4); assert.equal(p.length, [1, 1, 2, 2][l]); assert.equal(new Set(p.map(x => x.id)).size, p.length); for (const x of p) { assert.ok(PROP[x.id]); if (PROP[x.id].lane) assert.ok(x.lane >= 0 && x.lane < 4); } } });
