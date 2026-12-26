// The workbench, the drop tables, what a song asks for, and every sentence the guitar screen prints.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/core/rng.js';
import { SONGS } from '../src/library/demo/songs/index.js';
import { randomChart, chartOf } from './game-lib.mjs';
import { Bench } from './armoury-lib.mjs';
import * as A from '../src/dungeon/armoury/index.js';
import { HOOKS, MOD_HOOKS } from '../src/dungeon/armoury/contract.js';
import { affinity } from '../src/dungeon/armoury/drops.js';
const { makeRune, makePart, makeRelic, makeClass, buildFrom, RARITIES, CLASSES, PARTS, RELICS, RUNES, REACTIONS, PROPS } = A;
const charts = SONGS.map(s => s.build().toChart(s.meta.id)), DIFF = ['beginner', 'easy', 'medium', 'hard', 'expert'];
const json = (x) => JSON.parse(JSON.stringify(x));

test('a build is what the Raid asks for, whatever the save looks like', () => {
  for (const c of CLASSES) for (const v of c.variants) for (const d of DIFF) {
    const kit = A.startingKit(c.id, v.id, { rand: rng(3), difficulty: d }), b = buildFrom(json(kit), { difficulty: d }); assert.equal(b.runes.length, 5); assert.equal(b.runes.filter(Boolean).length, 2, `${c.id}/${v.id} ${d}`); assert.ok(b.amp?.id && b.amp.hits > 30); assert.deepEqual([b.gauge.name, b.gauge.max], [c.gauge.name, v.max ?? c.gauge.max]); assert.equal(b.parts.amp !== null, true);
    for (const e of b.effects) { assert.ok(e.id && e.name && typeof e.text === 'string' && Number.isFinite(e.order), e.id); for (const h in e.hooks) assert.ok([...HOOKS, ...MOD_HOOKS].includes(h), `${e.id}.${h}`); } const o = b.effects.map(e => e.order); assert.deepEqual(o, [...o].sort((x, y) => x - y));
  }
  const odd = buildFrom([null, 7, { kind: 'part' }, { kind: 'rune', id: 'plasma', lane: 1 }, { kind: 'rune', id: 'ember', lane: 9 }, { kind: 'relic', id: 'x' }, { kind: 'rune', id: 'ember', lane: 0, rarity: 'mythic' }, { kind: 'part', id: 'bellows', rarity: 'rare', props: [{ id: 'nope' }, { id: 'lane', lane: 77 }, { id: 'hold' }] }]); assert.deepEqual(odd.runes, ['ember', null, null, null, null]); assert.equal(odd.items.length, 2); assert.equal(buildFrom([]).amp, null); assert.equal(buildFrom().effects.length, 1);
});
test('a case item does nothing, one relic of a kind, the last part in a slot wins', () => { const b = buildFrom([makeRune('ember', 'rare', null), makePart('bellows', 'rare', { on: false }), makePart('siphon'), makePart('riot_bar'), makeRelic('long_shot'), makeRelic('long_shot')]); assert.equal(b.runes.filter(Boolean).length, 0); assert.equal(b.parts.whammy.id, 'riot_bar'); assert.equal(b.relics.length, 1); });
test('fusing, upgrading and recutting', () => {
  const r = rng(1), a = { ...makeRune('ember', 'common', 2), uid: 'i1' }, b = makeRune('ember'), f = A.fuse(a, b, r); assert.deepEqual([f.rarity, f.lane, f.uid], ['uncommon', 2, 'i1']); assert.equal(A.fuse(a, makeRune('frost')), null); assert.equal(A.fuse(a, a), null); assert.equal(A.fuse(makeRune('ember', 'legendary'), makeRune('ember', 'legendary')), null); assert.equal(A.canFuse(makeRelic('long_shot'), makeRelic('long_shot')), false);
  for (const d of PARTS) for (let l = 0; l < 3; l++) { const x = makePart(d.id, RARITIES[l], { rand: r }), y = makePart(d.id, RARITIES[l], { rand: r }), z = A.fuse(x, y, r), u = A.upgrade(x, r); assert.equal(z.rarity, RARITIES[l + 1]); for (const p of [z, u]) { assert.equal(p.props.length, l + 1 >= 2 ? 2 : 1); assert.equal(new Set(p.props.map(q => q.id)).size, p.props.length); } assert.deepEqual(z.props[0], x.props[0]); if (l === 1 && y.props[0].id !== x.props[0].id) assert.deepEqual(z.props[1], y.props[0]); const c = A.recut(x, r, 4); assert.equal(c.props.length, x.props.length); assert.notDeepEqual(c.props, x.props); }
  assert.equal(A.upgrade(makeRelic('long_shot')), null); assert.ok(A.worth(makeRune('ember', 'rare')) > A.worth(makeRune('ember')));
});
test('every card can be printed, short and whole', () => {
  const all = [...RUNES.flatMap(d => RARITIES.map(q => makeRune(d.id, q, 1))), ...PARTS.flatMap(d => RARITIES.map(q => makePart(d.id, q, { rand: rng(d.id + q) }))), ...RELICS.map(d => makeRelic(d.id)), ...CLASSES.flatMap(c => c.variants.map(v => makeClass(c.id, v.id)))];
  for (const it of all) { const c = A.itemCard(it), t = [c.name, c.text, c.flavor, ...c.props.map(p => p.text)].join(' '); assert.doesNotMatch(t, /undefined|NaN|null|\[object|—|–/, c.id); assert.ok(c.text.length >= 20 && (c.kind === 'class' || c.text.length <= 230), `${c.id}: ${c.text.length}`); assert.match(c.text, /[.!]$/); if (c.kind !== 'class') assert.ok(c.flavor, c.id); assert.deepEqual(json(c), c); }
  const names = [...RUNES, ...PARTS, ...RELICS, ...REACTIONS, ...CLASSES].map(d => d.name); assert.equal(new Set(names).size, names.length, 'two things with one name');
});
test('archetypes: eight or more, all their parts exist, each with ways out', () => {
  const ids = new Set([...RUNES, ...PARTS, ...RELICS, ...REACTIONS, ...CLASSES, ...PROPS].map(d => d.id)); assert.ok(A.ARCHETYPES.length >= 8); for (const a of A.ARCHETYPES) { for (const x of [...a.enablers, ...a.payoffs]) assert.ok(ids.has(x), `${a.id}: ${x}`); assert.ok(a.enablers.length >= 4 && a.payoffs.length >= 3 && a.bridge.length >= 2 && a.skill && a.songs); for (const x of a.bridge) assert.ok(A.ARCHETYPE[x]); }
  const loose = [...PARTS, ...RELICS].filter(d => !A.ARCHETYPES.some(a => a.enablers.includes(d.id) || a.payoffs.includes(d.id) || a.tags.some(t => d.tags.includes(t)))); assert.ok(loose.length <= 14, loose.map(d => d.id).join()); for (const a of A.ARCHETYPES) assert.ok([...PARTS, ...RELICS, ...RUNES].filter(d => affinity(d, [[a.id, 1]]) > .5).length >= 6, a.id);
});
test('crates hold real things, each once, and stay shut', () => {
  const seen = new Set(), items = new Set([...PARTS, ...RELICS].map(d => d.id)); for (const c of A.CRATES) for (const i of c.items) { assert.ok(items.has(i), i); assert.ok(!seen.has(i), i); seen.add(i); } assert.ok(RELICS.filter(d => !seen.has(d.id)).length >= 30, 'enough left for a new player');
  const r = rng(5); for (let i = 0; i < 4000; i++) assert.ok(!seen.has(A.rollItem({ r, tier: i % 4, open: [] }).id)); const got = new Set(); for (let i = 0; i < 6000; i++) got.add(A.rollItem({ r, tier: 3, open: ['casino'] }).id); for (const i of A.CRATES.find(c => c.id === 'casino').items) assert.ok(got.has(i), i);
});
test('everything can drop, and rarity climbs with the tier, the act and luck', () => {
  const r = rng(8), got = new Set(); for (let i = 0; i < 60000; i++) { const it = A.rollItem({ r, tier: i % 4, difficulty: 'hard' }); got.add(it.id); } for (let i = 0; i < 8000; i++) assert.ok(!(A.rollItem({ r, tier: 3, difficulty: 'medium' }).id in { round_trip: 1, four_fingers: 1 }), 'no orange, no orange relics'); for (const d of [...RUNES, ...PARTS, ...RELICS]) assert.ok(got.has(d.id), d.id);
  const mean = (t, o) => { const q = rng(2); let s = 0; for (let i = 0; i < 8000; i++) s += A.rollRarity(q, t, o); return s / 8000; }; let p = -1; for (const t of [0, .4, 1, 1.5, 2, 3]) { const m = mean(t); assert.ok(m > p, `${t}`); p = m; } assert.ok(mean(1, { act: 3 }) > mean(1)); assert.ok(mean(1, { luck: 2 }) > mean(1)); const q = rng(3); for (let i = 0; i < 5000; i++) assert.ok(A.rollRarity(q, 0, { act: 3, luck: 3 }) < 3, 'an ordinary foe never carries a legend');
});
test('the tables lean, they do not hand it over', () => {
  for (const c of CLASSES) {
    const kit = [...A.startingKit(c.id, null, { rand: rng(1) }), makeRune(c.id === 'boiler' ? 'ember' : 'rot', 'rare', 0)], plan = A.leaning(kit)[0], n = 12000, count = (mode) => { const r = rng(11); let k = 0; for (let i = 0; i < n; i++) k += affinity(A.defOf(A.rollItem({ r, items: kit, tier: 1, mode, difficulty: 'hard' })), [[plan[0], 1]]) > .5; return k / n; }, lean = count('lean'), flat = count('flat'); assert.ok(lean > flat * 1.08, `${c.id} ${plan[0]}: ${lean} ${flat}`); assert.ok(lean < flat * 2, `${c.id}: ${lean} ${flat}`); assert.ok(lean < .75, `${c.id} ${lean}`);
  }
  const relics = [makeRelic('long_shot')], r = rng(9); for (let i = 0; i < 3000; i++) assert.notEqual(A.rollItem({ r, items: relics, tier: 3, kinds: ['relic'] }).id, 'long_shot', 'never the same relic twice');
  const all = RELICS.map(d => makeRelic(d.id)); assert.notEqual(A.rollItem({ r, items: all, tier: 3, kinds: ['relic'] }).kind, 'relic', 'no relics left');
});
test('an offer holds three different things, seeded', () => { const items = A.startingKit('vane', null, { rand: rng(1) }), go = (s) => A.rollOffer({ r: rng(s), items, tier: 1, difficulty: 'medium' }); let same = 0; for (let i = 0; i < 800; i++) { const o = go(i); assert.equal(new Set(o.map(x => x.kind + x.id)).size === 3 ? 0 : 1, 0 * (same += new Set(o.map(x => x.kind + x.id)).size < 3)); for (const x of o) { if (x.kind === 'part') { assert.equal(x.on, false); for (const p of x.props) if (p.lane !== undefined) assert.ok(p.lane < 4, 'medium has no orange'); } assert.ok(A.priceOf(x) > 0 && A.asDrop(x).text); } assert.deepEqual(json(go(i)), json(o)); } });

// ---- songs
test('laneUsage counts real notes', () => {
  const N = (t, lanes, x) => ({ t, dur: 0, lanes, kind: 0, ...x }), u = A.laneUsage(chartOf([N(1, 2), N(1.5, 4), N(1.75, 2, { kind: 1 }), N(2, 6), N(2.5, 6), N(5, 2, { dur: 2 }), N(8, 0)]), { difficulty: 'hard' });
  assert.deepEqual(u.used, [0, 5, 3, 0, 0]); assert.equal(u.notes, 7); assert.deepEqual(u.pairs, { '1+2': 2 }); assert.deepEqual(u.legatoPairs, { '1+2': 1 }); assert.deepEqual(u.dead, [0, 3, 4]); assert.equal(u.heldBeats, 4); assert.equal(u.text, 'This song lives on red and yellow.'); assert.ok(u.advice.length);
  for (const c of [...charts, ...Array.from({ length: 30 }, (_, i) => randomChart(i))]) for (const d of DIFF) for (const track of ['guitar', 'bass']) { const x = A.laneUsage(c, { difficulty: d, track }); assert.ok(x.text && x.lanes.every(v => v >= 0 && v <= 1) && x.held <= 1); assert.doesNotMatch([x.text, ...x.advice].join(' '), /undefined|NaN/); }
  assert.equal(A.laneUsage({ tracks: { guitar: {} } }).notes, 0); assert.equal(A.laneUsage(null).notes, 0);
});
test('preview says what would happen, and it is true', () => {
  const items = [makeRune('ember', 'common', 1), makeRune('frost', 'common', 3)], p = A.preview(makeRune('volt'), items, { lane: 1 }); assert.equal(p.action, 'replace'); assert.equal(p.lines[0], 'Replaces your red Ember.'); assert.match(p.lines[1], /^Enables Superconduct with your blue Frost: /); assert.match(p.lines.join(' '), /Ends Shatter\./);
  const f = A.preview(makeRune('ember'), items, { lane: 1 }); assert.equal(f.action, 'fuse'); assert.match(f.lines[0], /^Fuses with your Ember rune into an uncommon one/); assert.equal(f.fusesInto.rarity, 'uncommon');
  const r = rng(6); for (let i = 0; i < 500; i++) { let it = []; for (let k = 0; k < r.int(0, 9); k++) { const x = A.rollItem({ r, items: it, tier: r.int(0, 3), difficulty: 'hard' }); if (x.kind === 'rune') x.lane = r.int(0, 4); if (x.kind === 'part') x.on = true; it = it.filter(o => !(o.kind === x.kind && (x.kind === 'rune' ? o.lane === x.lane : x.kind === 'part' && A.PART[o.id].slot === A.PART[x.id].slot))); it.push(x); }
    const x = A.rollItem({ r, items: it, tier: r.int(0, 3), difficulty: 'hard' }), before = JSON.stringify(it), q = A.preview(x, it, { difficulty: 'hard', usage: r() < .5 ? A.laneUsage(charts[i % 5], { difficulty: 'hard' }) : null }); assert.equal(JSON.stringify(it), before, 'preview changes nothing'); assert.ok(q.lines.length && q.lines.every(l => l.length > 8 && !/undefined|NaN/.test(l))); assert.ok(Number.isFinite(q.score)); assert.deepEqual(json(q), q);
    if (x.kind !== 'rune' || q.action === 'fuse') continue; const next = [...it.filter(o => !(o.kind === 'rune' && o.lane === q.lane)), { ...x, lane: q.lane }], had = new Set(A.reactionsOf(buildFrom(it)).map(o => o.id)), now = new Set(A.reactionsOf(buildFrom(next)).map(o => o.id)); assert.deepEqual(new Set(q.enables.map(e => e.id)), new Set([...now].filter(e => !had.has(e)))); assert.deepEqual(new Set(q.loses.map(e => e.id)), new Set([...had].filter(e => !now.has(e)))); }
});
test('describe and songFit speak in sentences for every villain on every song', () => {
  const words = new Set(); for (const c of CLASSES) for (const v of c.variants) for (const ch of charts) for (const d of ['easy', 'medium', 'expert']) { const kit = A.startingKit(c.id, v.id, { rand: rng(2), difficulty: d }), u = A.laneUsage(ch, { difficulty: d }), g = A.describe(buildFrom(kit, { difficulty: d }), { usage: u }); assert.ok(g.name && g.line && g.frets.length === 5 && g.slots.length === 5 && g.villain.name && g.notes.every(n => n.length > 8)); assert.doesNotMatch(JSON.stringify(g), /undefined|NaN|\[object/); assert.ok(g.fit.score >= 0 && g.fit.score <= 1); words.add(g.fit.word); } assert.ok(words.size >= 3, [...words].join());
  const col = A.collection(['ember']); assert.ok(col.find(s => s.id === 'relics').items.length >= 45); assert.equal(col.find(s => s.id === 'runes').items.filter(i => i.known).length, 1); assert.ok(A.GLOSSARY.length >= 8);
});

// ---- relics that change the notes
const sane = (notes, m) => { let p = null; for (const n of notes) { assert.ok(Number.isFinite(n.t) && Number.isFinite(n.dur) && n.dur >= 0, m); assert.ok(n.lanes >= 0 && n.lanes < 32, m); if (p) { assert.ok(n.t >= p.t, m); if (n.kind === 1 && p.t < n.t) assert.notEqual(n.lanes, p.lanes, `${m}: a hammer-on needs another fret`); } p = n; } };
test('rewriting relics are legal, leave claws alone and change nothing the second time', () => {
  const ids = RELICS.filter(r => r.rewrite).map(r => r.id); assert.ok(ids.length >= 5); const sets = [...ids.map(i => [i]), ...ids.flatMap((a, i) => ids.slice(i + 1).map(b => [a, b])), ids]; let changed = new Set();
  for (const set of sets) for (const ch of [...charts, randomChart(1), randomChart(2)]) for (const d of ['easy', 'hard']) {
    const w = buildFrom(set.map(makeRelic)).wiring; w.tune({ chart: ch, session: { difficulty: d, track: 'guitar' } }); const src = json(ch.tracks.guitar[d]).map((n, i) => i % 11 === 5 ? { ...n, tag: { threat: 1 } } : n), run = (l) => { for (const f of w.build.rewriters) l = f(l, w.x); return l; }, one = run(src.map(n => ({ ...n }))), two = run(one.map(n => ({ ...n }))), m = `${set.join('+')} ${ch.songId} ${d}`;
    if (src.every((n, i) => !i || n.kind !== 1 || n.lanes !== src[i - 1].lanes) && !set.some(s => s === 'four_fingers' || s === 'drop_d' || s === 'open_flame')) sane(one, m); assert.deepEqual(two.map(n => [n.t, n.lanes, n.kind, +n.dur.toFixed(6)]), one.map(n => [n.t, n.lanes, n.kind, +n.dur.toFixed(6)]), m); one.filter(n => n.tag).forEach((n) => { const o = src.find(x => x.t === n.t && x.lanes === n.lanes && x.tag); assert.ok(o, m); }); assert.equal(one.filter(n => n.tag).length, src.filter(n => n.tag).length); if (set.length === 1 && JSON.stringify(one) !== JSON.stringify(src)) changed.add(set[0]);
  } assert.equal(changed.size, ids.length, 'every one of them finds something to do');
});
test('a growing relic remembers across songs, and only there', () => { const it = makeRelic('collector'), a = new Bench([makeRune('void', 'common', 0), it], { foes: Array.from({ length: 6 }, () => ({ hp: 40, max: 1000 })) }); for (let i = 0; i < 6; i++) a.hit('G'); assert.equal(a.build.items.find(i => i.id === 'collector').mem.n, 6); assert.equal(it.mem.n, 6); assert.deepEqual(json(it), { kind: 'relic', id: 'collector', mem: { n: 6 } }); });
