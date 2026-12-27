// Characters people make, their skill trees, and what of it reaches a song.
import test from 'node:test'; import assert from 'node:assert/strict';
import { BIG, KIND, SECTIONS, SMALL, STEPS, TOP, isOpen, levelOf, sourceOf, treeOf, validPicks, xpFor, xpOf } from '../src/modes/people/skills.js';
import { MOST, addTuning, fair } from '../src/modes/people/roster.js';
import { UPGRADES, UPGRADES_ALL, UPGRADES_MOVED } from '../src/modes/heist/meta.js';
import { RUN_RULES } from '../src/modes/heist/perks.js'; import { RULES, combineRules, toTuning } from '../src/modes/rules.js';
import { lineup, onStage } from '../src/render/characters/roster.js';
import { Room } from '../src/modes/room.js'; import { loadSave } from '../src/modes/save.js';
import { makeLibrary, newGame } from './modes-lib.mjs';
const lib = makeLibrary(40, { seed: 3 }), song = lib.songs[4].id, game = (o = {}) => newGame({ lib, skill: .8, seed: 5, ...o }), seeds = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);
/** Everything a careless or a careful person could end up with: n picks, always something that is open. */
const climb = (seed, n, choose = (l) => l[0]) => { const have = []; for (let i = 0; i < n; i++) { const l = treeOf(seed).filter(x => !have.includes(x.id) && isOpen(x, new Set(have))); if (!l.length) break; have.push(choose(l).id); } return have; };

test('the tables: every skill says and does something the game knows, and the names are not used twice', () => {
  const all = [...SMALL, ...BIG.flat()]; assert.equal(new Set(all.map(s => s.id)).size, all.length); assert.equal(new Set(all.map(s => s.name)).size, all.length);
  for (const s of all) { assert.ok(s.mods || s.run, s.id); for (const k in s.mods) assert.ok(k in RULES, `${s.id}: ${k}`); for (const k in s.run) assert.ok(k in RUN_RULES, `${s.id}: ${k}`); assert.ok(!/—|–/.test(s.name + s.text), s.id); assert.ok(s.text.length < 80, s.id); assert.equal(!!s.run, s.family === 'heist'); }
});

test('a tree: four sections, small ones first, two big ones at the end of each, and everything can be reached', () => {
  const looks = new Set(); for (const seed of seeds) {
    const T = treeOf(seed); looks.add(T.map(n => n.kind).join()); assert.equal(treeOf(seed), T); assert.equal(new Set(T.map(n => n.id)).size, T.length);
    for (let s = 0; s < SECTIONS; s++) { const S = T.filter(n => n.section === s), big = S.filter(n => n.big); assert.equal(big.length, 2); assert.notEqual(big[0].kind, big[1].kind); for (let t = 0; t < STEPS; t++) { const n = S.filter(x => x.step === t).length; assert.ok(n >= 2 && n <= 4); } assert.ok(S.every(n => n.big === (n.step === STEPS))); const small = S.filter(n => !n.big).map(n => n.kind); assert.equal(new Set(small).size, small.length, 'nothing twice in a section'); }
    const at = new Map(T.map(n => [n.id, n])); for (const n of T) { if (n.section || n.step) assert.ok(n.from.length, n.id); for (const f of n.from) { const p = at.get(f); assert.ok(p.step === n.step - 1 && p.section === n.section || !n.step && p.big && p.section === n.section - 1); } if (!n.big) assert.ok(T.some(x => x.from.includes(n.id)), `${n.id} leads nowhere`); }
    assert.equal(climb(seed, 99).length, T.length); assert.ok(T.length > TOP, 'nobody gets all of it'); assert.ok(T.some(n => n.section === 0 && n.kind === 'steady'), 'easier perfect notes early on, for everybody');
    for (const n of T) for (const m of T) if (n !== m && n.step === m.step && n.section === m.section) assert.ok(Math.abs(n.y - m.y) > .12, 'they do not touch');
  } assert.equal(looks.size, seeds.length, 'no two alike');
});
test('lines do not cross', () => { for (const seed of seeds) { const T = treeOf(seed), at = new Map(T.map(n => [n.id, n])), E = T.filter(n => n.step).flatMap(n => n.from.map(f => [at.get(f), n])); for (const [a, b] of E) for (const [c, d] of E) if (a.section === c.section && a.step === c.step) assert.ok((a.y - c.y) * (b.y - d.y) >= 0); } });
test('the next section takes a big one, and the shortest way to the end takes 16 points', () => { for (const seed of seeds.slice(0, 40)) { const T = treeOf(seed), have = new Set(); for (let s = 0; s < SECTIONS; s++) { const open = () => T.filter(n => !have.has(n.id) && isOpen(n, have)); assert.ok(open().every(n => n.section <= s)); let n = T.find(x => x.section === s && x.step === 0 && isOpen(x, have)); have.add(n.id); while (!n.big) { n = T.find(x => x.from.includes(n.id) && x.section === s); have.add(n.id); } } assert.equal(have.size, SECTIONS * (STEPS + 1)); } });
test('picks from a damaged save fall off where the chain breaks', () => { const p = climb(5, 14); assert.deepEqual(new Set(validPicks(5, [...p, 'x', '9.9.9'])), new Set(p)); assert.equal(validPicks(5, p, 6).length, 6); assert.deepEqual(validPicks(5, ['3.0.0', '3.1.0']), []); });
test('small means small: a whole tree of 30 points is about one good perk', () => {
  let most = {}; for (const seed of seeds) for (const pick of [l => l.at(-1), l => l.find(x => x.big) || l[0], l => l.find(x => x.family === 'hands') || l[0], l => l.find(x => x.mods?.perfectWindow) || l[0]]) { const s = sourceOf(seed, climb(seed, TOP, pick)), r = combineRules([{ id: 'x', stacks: 1, ...s }]); for (const k of ['perfectWindow', 'windowMult', 'scoreMult', 'starGain', 'perfectScore', 'lootOdds', 'powerTime']) most[k] = Math.max(most[k] || 1, r[k]); most.rockDrain = Math.min(most.rockDrain ?? 1, r.rockDrain); }
  assert.ok(most.perfectWindow > 1.1 && most.perfectWindow < 1.45, `perfect ${most.perfectWindow}`); assert.ok(most.windowMult < 1.08); assert.ok(most.scoreMult < 1.06); assert.ok(most.starGain < 1.15); assert.ok(most.rockDrain > .7);
});
test('levels: an evening is a few of them, the last one is far away', () => { assert.equal(levelOf(0).level, 1); for (let l = 2; l <= TOP; l++) { assert.equal(levelOf(xpFor(l)).level, l); assert.equal(levelOf(xpFor(l) - 1).level, l - 1); } const s = xpOf(220, 90); assert.ok(xpFor(4) / s < 4, 'the first three points in four songs'); const all = xpFor(TOP) / s; assert.ok(all > 60 && all < 160, `${all} songs`); assert.ok(levelOf(1e9).full); });

test('favours that only made a number bigger are in the trees now, and paid back', () => {
  assert.deepEqual(UPGRADES_MOVED.map(u => u.id).sort(), ['bail', 'friends', 'fund', 'rumours', 'tea']); assert.equal(UPGRADES.length + UPGRADES_MOVED.length, UPGRADES_ALL.length);
  const g = game(), h = g.profile.v.heist; h.upgrades = { bail: 2, inside: 1, fund: 1 }; const u = Object.fromEntries(UPGRADES_MOVED.map(x => [x.id, x])), due = u.bail.cost[0] + u.bail.cost[1] + u.fund.cost[0]; h.favours = 3; g.profile.roster.ensure(); assert.equal(h.favours, 3 + due); assert.deepEqual(h.upgrades, { inside: 1 }); g.profile.roster.ensure(); assert.equal(h.favours, 3 + due);
});

test('whoever has been playing becomes the first character; a new save starts empty', () => {
  const g = game(); assert.equal(g.profile.roster.ensure(), null); g.play({ songId: song, difficulty: 'medium', mode: 'quickplay' }); g.profile.v.name = 'Greta the Great One'; g.profile.v.look.villain = 'stitch'; g.profile.v.owned.push('villain:stitch'); g.profile.v.wardrobe.stitch = { dye: 'ink' };
  const c = g.profile.roster.ensure(); assert.equal(c.name, 'Greta the Grea'); assert.equal(c.base, 'stitch'); assert.ok(c.xp > 0); assert.equal(g.profile.roster.active, c); assert.equal(g.profile.look().villain, 'stitch'); assert.equal(g.profile.roster.ensure(), null);
});
test('make, change, copy, retire: names stay different, bodies have to be open, somebody always stays', () => {
  const g = game(), r = g.profile.roster, a = r.create({ name: '  Moe  ' }).character, b = r.create({ name: 'moe' }).character; assert.equal(a.name, 'Moe'); assert.equal(b.name, 'moe 2'); assert.equal(r.active, a); assert.notEqual(a.seed, b.seed); assert.ok(r.bodies().find(x => x.id === b.base).open);
  const shut = r.bodies().find(x => !x.open); if (shut) { assert.equal(r.change(a.id, { base: shut.id }).ok, false); assert.ok(shut.lockText); } assert.equal(r.change(a.id, { name: '   ' }).ok, false); assert.equal(r.change('nope', { name: 'x' }).ok, false);
  const c = r.copy(a.id).character; assert.equal(c.name, 'Moe 2' === b.name ? 'Moe 3' : c.name); assert.equal(c.picks.length, 0); assert.ok(r.remove(a.id).ok); assert.ok(r.active); r.remove(b.id); assert.equal(r.remove(c.id).ok, false); while (r.list.length < MOST) r.create(); assert.equal(r.create().ok, false); assert.equal(new Set(r.list.map(x => x.name.toLowerCase())).size, MOST);
});
test('saved and opened again: the same people, with what they learnt', () => {
  const g = game(), r = g.profile.roster, c = r.create({ name: 'Moe' }).character; c.xp = xpFor(6); for (const id of climb(c.seed, 5)) assert.ok(r.learn(c.id, id).ok); const back = loadSave(JSON.parse(JSON.stringify(g.profile.v))).save; assert.deepEqual(back.roster, g.profile.v.roster);
});
test('learning: a point per level, in order, all of it can be taken back, another tree costs money', () => {
  const g = game(), r = g.profile.roster, c = r.create({ name: 'Moe' }).character, T = treeOf(c.seed); assert.equal(r.view().list[0].points, 1); assert.equal(r.learn(c.id, T.find(n => n.big).id).ok, false); assert.ok(r.learn(c.id, T[0].id).ok); assert.equal(r.learn(c.id, T[0].id).ok, false); assert.equal(r.learn(c.id, T[1].id).ok, false, 'no point left');
  c.xp = xpFor(5); assert.equal(r.tree(c.id).points, 4); assert.ok(r.tree(c.id).effects.length); assert.ok(r.forget(c.id).ok); assert.equal(r.tree(c.id).points, 5); g.profile.v.cash = 0; assert.equal(r.shuffle(c.id).ok, false); g.profile.v.cash = 5000; const was = c.seed; assert.ok(r.shuffle(c.id).ok); assert.notEqual(c.seed, was); assert.equal(g.profile.v.cash, 4500); assert.equal(r.tree(c.id).shuffle.price, 1000);
});

const skilled = (g, name, n = 8) => { const r = g.profile.roster, c = r.create({ name }).character; c.xp = xpFor(n); c.picks = climb(c.seed, n, l => l.find(x => x.mods) || l[0]); return c; };
test('a song for one: skills beside what the mode brings, and once only, however often it starts again', () => {
  const g = game(), c = skilled(g, 'Moe'), r = g.profile.roster, rq = { songId: song, mode: 'quickplay', perks: [{ id: 'p', stacks: 1, mods: {} }], tuning: { scoreMult: 2 } }, a = r.prepare(rq), b = r.prepare(a); assert.equal(a.perks.length, 2); assert.equal(a.perks[1].id, `skills:${c.id}`); assert.deepEqual(b.perks, a.perks); assert.deepEqual(b.tuning, a.tuning); assert.equal(rq.perks.length, 1, 'the mode keeps its own');
  const T = toTuning(combineRules([r.source(c.id)])); if (T.scoreMult) assert.equal(a.tuning.scoreMult, 2 * T.scoreMult); r.forget(c.id); const d = r.prepare(b); assert.deepEqual(d.perks, rq.perks); assert.deepEqual(d.tuning, rq.tuning);
});
test('no characters, no change', () => { const rq = { mode: 'band', players: [{ part: 'guitar' }] }; assert.equal(game().profile.roster.prepare(rq), rq); });
test('fair: nothing in practice, lessons, duels and between teams of people', () => {
  const two = [{ team: 0 }, { team: 1 }]; for (const [rq, ok] of [[{ mode: 'quickplay' }, true], [{ mode: 'practice' }, false], [{ mode: 'duel', players: two }, false], [{ mode: 'battle', rival: {} }, true], [{ mode: 'battle', players: two }, false], [{ mode: 'teams', players: two }, false], [{ mode: 'teams', players: [{ team: 0 }, { team: 1, ai: {} }] }, true], [{ mode: 'band', players: two }, true], [{ mode: 'quickplay', context: { kind: 'party' } }, false]]) assert.equal(fair(rq), ok, JSON.stringify(rq));
  const g = game(), c = skilled(g, 'Moe'); assert.equal(g.profile.roster.prepare({ mode: 'practice' }).perks, undefined); const d = g.profile.roster.prepare({ mode: 'duel', players: [{ part: 'guitar', char: c.id }, { part: 'guitar' }] }); assert.equal(d.players[0].perks, undefined); assert.equal(d.look.cast.lead.who, c.base, 'but they are there in person');
});
test('a band: everybody their own skills, at their own place, in their own clothes, twins too', () => {
  const g = game(), r = g.profile.roster, a = skilled(g, 'Moe'), b = skilled(g, 'Zoe'); r.change(b.id, { base: a.base }); g.profile.v.owned.push('dye:oxblood'); r.setWear(b, b.base, { ...r.wearing(b), dye: 'oxblood' });
  const rq = { mode: 'band', players: [{ part: 'guitar', char: a.id }, { part: 'drums', char: b.id }, { part: 'vocals' }] }, q = r.prepare(rq); assert.equal(q.players[0].perks[0].id, `skills:${a.id}`); assert.equal(q.players[1].perks[0].id, `skills:${b.id}`); assert.equal(q.players[2].perks, undefined);
  assert.equal(q.look.cast.lead.who, q.look.cast.drums.who); assert.equal(q.look.cast.singer, undefined); const st = onStage(q.look); assert.equal(st.cast.lead, st.cast.drums); assert.equal(st.on.drums.dye, 'oxblood'); assert.equal(st.on.lead?.dye, undefined); assert.equal(new Set([st.cast.bass, st.cast.singer, st.cast.lead]).size, 3); const again = r.prepare(q); assert.deepEqual(again, q);
});
test('on stage: named people as before, characters may share a body, and the same look has the same key', () => {
  assert.equal(lineup('vane', { lead: 'stitch', bass: 'stitch' }).bass !== 'stitch', true); const L = lineup('vane', { bass: { who: 'vane' } }); assert.equal(L.bass, 'vane'); assert.notEqual(L.lead, 'vane'); const k = (dye) => onStage({ villain: 'vane', cast: { lead: { who: 'vane', wear: { dye } } } }).key; assert.equal(k('own'), onStage({ villain: 'vane' }).key); assert.notEqual(k('oxblood'), k('own'));
});
test('adding tuning on top of tuning', () => { const t = addTuning({ scoreMult: 1.5, slots: 4, streakStep: -1 }, { scoreMult: 2, slots: 4, streakStep: -2, starStart: .1 }); assert.deepEqual(t, { scoreMult: 3, slots: 5, streakStep: -3, starStart: .1 }); });

test('after a song: experience for whoever played, a line when somebody has a new point', () => {
  const g = game(), r = g.profile.roster, c = r.create({ name: 'Moe' }).character; let ups = 0; for (let i = 0; i < 6; i++) { const o = g.play({ songId: lib.songs[i].id, difficulty: 'medium', mode: 'quickplay' }); assert.equal(o.people[0].id, c.id); if (o.people[0].ups) { ups++; assert.ok(o.unlocks.some(u => u.id === `skills:${c.id}` && /Moe/.test(u.name))); } } assert.ok(ups > 0); assert.ok(c.xp > 200); assert.ok(c.songs > 0);
  const b = r.create({ name: 'Zoe' }).character, was = c.xp, got = r.award({ request: { mode: 'band', players: [{ char: b.id }, { ai: {} }, { char: '' }] }, results: [{ score: 1, percent: 90 }, {}, {}], chart: { duration: 200 } }); assert.deepEqual(got.map(x => x.id), [b.id]); assert.equal(c.xp, was);
});

test('a Heist: run skills of whoever goes, song skills only once', () => {
  const g = game(), r = g.profile.roster, c = r.create({ name: 'Moe' }).character; const plain = game(); plain.heist.start({ seed: 'x', difficulty: 'medium' }); const base = plain.heist.view();
  for (let s = 1; s < 4000; s++) { const T = treeOf(s), p = climb(s, 12, l => l.find(x => x.run?.coverMax) || l.find(x => x.run) || l[0]), src = sourceOf(s, p); if (src.run?.coverMax >= 6 && src.run.startSwag >= 8 && src.mods) { c.seed = s; c.xp = xpFor(12); c.picks = p; break; } } const src = r.source(c.id);
  g.heist.start({ seed: 'x', difficulty: 'medium' }); const v = g.heist.view(); assert.equal(v.coverMax, base.coverMax + src.run.coverMax); assert.equal(v.cover, v.coverMax); assert.equal(v.swag, base.swag + src.run.startSwag); assert.deepEqual(v.effects, base.effects, 'the page of the run lists the run');
  r.forget(c.id); assert.ok(g.heist.view().cover <= base.coverMax);
});

test('the room: the first one is whoever the save says, everybody else picks, nobody twice, and it is remembered', () => {
  const g = game(), r = g.profile.roster, a = r.create({ name: 'Moe' }).character, b = r.create({ name: 'Zoe' }).character, d = r.create({ name: 'Kit' }).character, room = new Room({ profile: g.profile }); const p1 = room.sit({ kind: 'strings', device: 'g1' }).person, p2 = room.sit({ kind: 'strings', device: 'g2' }).person;
  assert.equal(p1.char, a.id); assert.equal(p1.name, 'Moe'); assert.equal(p2.char, undefined); assert.equal(room.change(p2.id, { char: a.id }), null, 'taken'); assert.deepEqual(room.spare(p2.id).map(c => c.name), ['Zoe', 'Kit']); assert.equal(room.change(p2.id, { char: b.id }).name, 'Zoe'); assert.equal(room.get(p2.id).who, b.base);
  room.change(p1.id, { char: d.id }); assert.equal(r.active, d, 'the owner of the save plays alone as the same one'); r.change(d.id, { name: 'Kat' }); assert.equal(room.get(p1.id).name, 'Kat'); r.play(b.id); assert.equal(room.get(p1.id).char, b.id); assert.equal(room.get(p2.id).char, undefined);
  room.change(p2.id, { char: a.id }); assert.equal(room.request({ mode: 'quickplay' }, { parts: {} }).request.players[1].char, a.id); room.leave(p2.id); assert.equal(room.sit({ kind: 'strings', device: 'g2' }).person.char, a.id, 'back again'); r.remove(a.id); assert.equal(room.get(p2.id).char, undefined);
  const next = new Room({ profile: { v: loadSave(JSON.parse(JSON.stringify(g.profile.v))).save, roster: r, touch() { }, on() { } } }); assert.equal(next.last[0].name, 'Zoe'); assert.equal(next.last[0].char, b.id);
});
