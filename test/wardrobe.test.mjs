// node --test test/wardrobe.test.mjs   Clothes: owning, earning, wearing, saving. What they look like on the body is tested in test/wardrobe.<who>.test.mjs.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { newGame, makeLibrary } from './modes-lib.mjs';
import { CLOTHES, WEAR_KINDS, PIECES, OWN, SLOTS, choices, wearId } from '../src/modes/closet.js';
import { SHOP, ALL, ITEM } from '../src/modes/catalog.js'; import { unlocked, lockText, owns } from '../src/modes/shop.js'; import { loadSave, freshSave } from '../src/modes/save.js';
import { CAST } from '../src/modes/heist/who.js';
import { fullWear, changed, shapeKey } from '../src/render/characters/wardrobe/index.js';
const game = (o) => newGame({ lib: makeLibrary(20), ...o });

test('ids are unique, everybody has a rail for every slot, and what they always wore is free', () => {
  assert.equal(new Set(ALL.map(i => i.id)).size, ALL.length); assert.deepEqual(Object.keys(PIECES).sort(), CAST.map(c => c.id).sort()); assert.deepEqual(WEAR_KINDS.map(k => k.kind).sort(), [...SLOTS].sort());
  const { v } = game().profile; for (const who in PIECES) for (const s of SLOTS) { const id = wearId(who, s, OWN[s]); assert.ok(ITEM[id], id); assert.ok(owns(v, id), id); for (const key in choices(who, s)) assert.ok(ITEM[wearId(who, s, key)], `${who} ${s} ${key}`); }
});
test('words: every piece has a short name and a dry line, and none of the banned dashes', () => { for (const i of CLOTHES) { assert.ok(i.name && i.name.length <= 26, i.id); assert.ok(i.text && i.text.length <= 100, i.id); assert.ok(!/[\u2013\u2014]/.test(i.name + i.text), i.id); } });
test('a locked piece says what it takes, a gift is handed over and never sold', () => {
  const { v } = game().profile; for (const i of CLOTHES) { if (!unlocked(v, i)) assert.ok(lockText(i, v), i.id); if (i.gift) { assert.ok(i.unlock, `${i.id} can never be earned`); assert.equal(i.price, 0); } else if (![...Object.values(OWN), 'none'].includes(i.key)) assert.ok(i.price > 0, `${i.id} is free by accident`); }
});
test('buying, wearing, and one character at a time', () => {
  const g = game(), c = g.x.closet; assert.equal(g.profile.look().wear, undefined, 'an untouched wardrobe changes nothing'); assert.equal(c.wear('vane', 'dye:oxblood').ok, false, 'not owned'); g.profile.v.cash = 5000; assert.ok(c.buy('dye:oxblood').ok);
  let seen = null; g.profile.on('look', l => { seen = l; }); assert.ok(c.wear('vane', 'dye:oxblood').ok); assert.deepEqual(seen.wear, { vane: { dye: 'oxblood' } }); assert.equal(c.wearing('stitch').dye, 'own'); assert.equal(c.view('vane').rails.find(r => r.kind === 'dye').items.find(i => i.key === 'oxblood').state, 'equipped'); assert.equal(c.view('stitch').rails.find(r => r.kind === 'dye').items.find(i => i.key === 'oxblood').state, 'owned');
  assert.equal(c.wear('stitch', 'body:vane.own').ok, false, 'made for somebody else'); assert.equal(c.wear('nobody', 'dye:oxblood').ok, false); assert.equal(g.x.shop.equip('dye:oxblood').ok, false, 'the shop does not know on whom'); g.profile.save();
  const h = newGame({ lib: g.lib, storage: g.storage }); assert.deepEqual(h.profile.look().wear, { vane: { dye: 'oxblood' } }, 'still on after a restart'); h.x.closet.reset('vane'); assert.equal(h.profile.look().wear, undefined);
});
test('a save from before the wardrobe loads unchanged, and a broken wardrobe only loses what is broken', () => {
  const old = freshSave(1, 1); delete old.wardrobe; old.cash = 77; old.look.villain = 'boiler'; const a = loadSave(JSON.parse(JSON.stringify(old))); assert.equal(a.repairs, 0); assert.deepEqual(a.save, { ...old, wardrobe: {} });
  const g = game(); g.profile.v.wardrobe = { vane: { body: 'nonsense', dye: 'royal' }, nobody: { body: 'x' } }; assert.equal(g.profile.look().wear, undefined, 'neither unknown nor unowned things reach the stage'); assert.deepEqual(loadSave({ ...old, wardrobe: { vane: 7, stitch: { body: 4, dye: 'moss' } } }).save.wardrobe, { stitch: { ...OWN, dye: 'moss' } });
});
test('what was played before counts', () => { const g = game(); g.profile.v.heist.wins = 1; g.profile.save(); const h = newGame({ lib: g.lib, storage: g.storage }); for (const i of CLOTHES) if (i.gift && unlocked(h.profile.v, i)) assert.ok(owns(h.profile.v, i.id), i.id); assert.ok(owns(h.profile.v, 'dye:royal')); });
test('everything on the rails can be drawn', async () => {
  const { EXTRAS } = await import('../src/render/characters/cast/extras/index.js'), W = await import('../src/render/characters/wardrobe/index.js'); assert.deepEqual(Object.keys(EXTRAS).sort(), Object.keys(W.EXTRAS).sort()); assert.equal(shapeKey('vane', { dye: 'moss' }), shapeKey('vane', null), 'a colour needs no sculpting'); assert.equal(changed('vane', fullWear('vane', null)), null);
  for (const who in PIECES) for (const s of ['body', 'head', 'extra']) for (const key in PIECES[who][s]) if (key !== 'own') assert.ok(fs.readdirSync('src/render/characters/cast', { recursive: true }).some(f => f.replaceAll('\\', '/').match(new RegExp(`^${who}([-./]|$)`)) && f.endsWith('.js') && fs.readFileSync('src/render/characters/cast/' + f, 'utf8').includes(`'${key}'`)), `${who} ${s} ${key}: nobody sculpts it`);
});
