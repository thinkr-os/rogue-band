// Who does the job, and which songs may turn up in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, makeLibrary, checkView } from './modes-lib.mjs';
import { playHeist } from './modes-lib-heist.mjs';
import { songKey } from '../src/modes/songs.js';
import { CAST } from '../src/modes/heist/who.js';
import { PERK, RUN_RULES } from '../src/modes/heist/perks.js';
import { RULES } from '../src/modes/rules.js';
import { ITEM } from '../src/modes/catalog.js';
const songsOf = (v) => v.offer.songs.flatMap(s => [s.card.id, ...s.more.map(c => c.id)]);
test('everybody has a trick, a weakness and a friend who exist', () => {
  assert.equal(new Set(CAST.map(c => c.trick)).size, CAST.length); assert.ok(CAST.filter(c => !c.open).length >= 3, 'a real choice from the first job on');
  for (const c of CAST) { assert.ok(ITEM[`villain:${c.id}`], c.id); assert.ok(PERK[c.perk], c.perk); assert.ok(!PERK[c.perk].pack, `${c.perk} is always there`); assert.ok(c.text && c.flaw && c.style); assert.ok(!c.open || c.lock); for (const k in c.mods || {}) assert.ok(k in RULES, k); for (const k in c.run || {}) assert.ok(k in RUN_RULES, k); }
});
test('the one you pick goes, with trick and friend; the rest open by doing Heists or in the shop', () => {
  const g = newGame({ lib: makeLibrary(80, { analyzed: 1 }), seed: 2 }), h = g.heist; let hub = h.hub(); checkView(hub, 'hub'); assert.equal(hub.people.length, CAST.length); assert.deepEqual(hub.people.filter(p => p.open).map(p => p.id), ['vane', 'stitch', 'boiler']);
  const start = (who) => { const v = h.start({ who, seed: 'x' }); h.abandon(); h.close(); return v; };
  let v = start('stitch'); assert.equal(v.who.name, 'Jack Stitch'); assert.ok(v.perks.some(p => p.id === 'running_start')); assert.equal(v.cover, v.coverMax); assert.ok(v.effects.some(e => /forgiven/.test(e))); assert.equal(h.hub().who, 'stitch', 'remembered');
  assert.equal(start('gorehorn').who.id, 'vane', 'not open yet'); g.profile.v.owned.push('villain:gorehorn'); v = start('gorehorn'); assert.equal(v.who.id, 'gorehorn'); assert.equal(v.coverMax, 125, 'his own 10 and the moustache');
  g.profile.v.heist.wins = 1; g.profile.v.heist.bosses = 3; assert.equal(h.hub().people.filter(p => !p.open).length, 0);
  v = h.start({ who: 'hollow', seed: 'y' }); while (v.phase !== 'offer') v = v.phase === 'map' ? h.choose(v.map.nodes.find(n => n.state === 'open').id) : v.phase === 'reward' ? h.take(null) : v.phase === 'shop' ? h.leave() : v.phase === 'rest' ? h.rest('case') : v.phase === 'event' ? h.decide(v.event.choices.find(c => c.can).index) : h.next();
  const rq = h.request(0); assert.equal(rq.look.villain, 'hollow', 'the same one stands on the stage'); assert.ok(rq.tuning.starStart >= .2); assert.equal(rq.tuning.starDrain, .85);
});
test('a run from before there were characters goes on without one', () => {
  const g = newGame({ lib: makeLibrary(60, { analyzed: 1 }), seed: 3 }); g.heist.start({ seed: 'old' }); delete g.profile.v.heist.run.who; g.profile.save(); const again = newGame({ lib: g.lib, storage: (g.profile.flush(), g.storage), clock: g.clock }), v = again.heist.view(); assert.ok(v); assert.equal(v.who, null); assert.equal(again.heist.hub().run.who, undefined);
});
test('a song that is switched off never turns up, copies included; hand-picked songs are the only ones', () => {
  const g = newGame({ lib: makeLibrary(120, { analyzed: .5 }), seed: 5 }), h = g.heist, all = h.songs(); assert.equal(all.on, all.total); assert.equal(all.list.length, all.total); assert.ok(all.list.some(s => s.spare), 'skits are only used when there is nothing else');
  const off = all.list.filter((_, i) => i % 3 === 0).map(s => s.id), copy = g.lib.songs.find(s => s.id.endsWith('copy')); off.push(copy.id); h.setSongs(off, false); const keys = new Set(g.lib.songs.filter(s => off.includes(s.id)).map(songKey)), key = new Map(g.lib.songs.map(s => [s.id, songKey(s)])); let n = 0;
  const watch = (v) => { if (v.phase === 'offer') for (const id of songsOf(v)) { n++; assert.ok(!keys.has(key.get(id)), id); } }; for (let i = 0; i < 6; i++) playHeist(g, { seed: 'off' + i, onStep: watch }); assert.ok(n > 100);
  h.setSongs(off, true); assert.equal(h.songs().on, all.total);
  h.setAllSongs(false); assert.equal(h.songs().on, 0); assert.equal(h.hub().canStart, false); assert.equal(h.hub().empty, 'songs'); assert.throws(() => h.start(), /switched off/);
  const mine = all.list.slice(10, 24).map(s => s.id); h.setSongs(mine, true); assert.equal(h.songs().on, 14); assert.equal(h.songs().list.filter(s => s.spare).length, 0, 'whoever picks by hand means it');
  g.lib.songs.push({ ...g.lib.songs[0], id: 'new', title: 'Brand new', artist: 'Somebody' }); g.lib.listeners.forEach(f => f()); assert.equal(h.songs().on, 14, 'new songs stay out too'); const ok = new Set(mine); n = 0; for (let i = 0; i < 4; i++) playHeist(g, { seed: 'on' + i, onStep: v => { if (v.phase === 'offer') for (const id of songsOf(v)) { n++; assert.ok(ok.has(id)); } } }); assert.ok(n > 60);
  const back = newGame({ lib: g.lib, storage: (g.profile.flush(), g.storage), clock: g.clock }); assert.equal(back.heist.songs().on, 14, 'kept in the save'); back.heist.setAllSongs(true); assert.equal(back.heist.songs().on, back.heist.songs().total);
});
test('"never this one": gone for good, something else on the table, and the rest stays', () => {
  const g = newGame({ lib: makeLibrary(90, { analyzed: 1 }), seed: 6 }), h = g.heist; for (const type of ['gig', 'medley']) {
    let v, k = 0; do { if (h.view()) { h.abandon(); h.close(); } v = h.start({ seed: `ban${type}${k++}` }); const n = v.map.nodes.find(x => x.state === 'open' && x.type === type); if (n) v = h.choose(n.id); else if (type === 'medley') { const node = g.profile.v.heist.run.map.nodes.find(x => x.type === 'medley'); if (node) { g.profile.v.heist.run.map.nodes.filter(x => x.row === 0).forEach(x => { x.next = [node.id]; }); g.profile.v.heist.run.at = g.profile.v.heist.run.map.nodes[0].id; v = h.choose(node.id); } } } while (v.phase !== 'offer' && k < 40);
    assert.equal(v.offer.node, type); const before = v.offer.songs.map(s => s.card.id), bad = type === 'medley' ? v.offer.songs[1].more[0].id : before[1], cost = [v.swag, v.rerolls, v.cover]; v = h.ban(bad); assert.ok(!songsOf(v).includes(bad)); assert.equal(v.offer.songs.length, before.length); assert.equal(v.offer.songs[0].card.id, before[0]); assert.deepEqual([v.swag, v.rerolls, v.cover], cost); assert.match(v.toast, /not turn up/); assert.equal(new Set(songsOf(v)).size, songsOf(v).length, 'nothing twice'); assert.equal(h.songs().list.find(s => s.id === bad).on, false);
  }
  assert.throws(() => h.ban('nope'), /not on the table/); const v = h.view(), keep = new Set(songsOf(v).slice(0, 3)); h.setAllSongs(false); h.setSongs([...keep], true); assert.throws(() => h.ban(songsOf(h.view())[0]), /at least 3/);
});
