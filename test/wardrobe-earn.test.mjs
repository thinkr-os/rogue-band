// node --test test/wardrobe-earn.test.mjs   Prices and conditions of the wardrobe. How soon it all comes is in wardrobe-pace.test.mjs. With stand-ins for pieces that are still being made.
import { LIST, IDS } from './wardrobe-all.mjs'; import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { newGame, makeLibrary, checkView } from './modes-lib.mjs'; import { playHeist } from './modes-lib-heist.mjs';
const { CLOTHES, TERMS, DEEDS, PIECES, OWN, choices, wearId } = await import('../src/modes/closet.js'), { ITEM, SHOP, FEATS } = await import('../src/modes/catalog.js'), { owns, unlocked, lockText, itemView } = await import('../src/modes/shop.js'), { ACHIEVEMENT } = await import('../src/modes/achievements.js'), { DISTRICT } = await import('../src/modes/career/districts.js');
const FREE = new Set([...Object.values(OWN), 'none']), GOODS = CLOTHES.filter(i => !FREE.has(i.key));

test('the list of pieces is the one in docs/WARDROBE.md, and every piece on it has terms', () => {
  const doc = fs.readFileSync(new URL('../docs/WARDROBE.md', import.meta.url), 'utf8').split('## The pieces')[1], ids = [];
  for (const row of doc.matchAll(/^\| (\w+) \| (.*?) \| (.*?) \| (.*?) \|$/gm)) if (PIECES[row[1]]) ['body', 'head', 'extra'].forEach((kind, i) => { for (const k of row[2 + i].matchAll(/`(\w+)`/g)) ids.push(`${kind}:${row[1]}.${k[1]}`); });
  const shared = (label, kind) => { const part = doc.split(label + ': ')[1].split(/\n|Patterns: /)[0]; for (const k of part.matchAll(/`(\w+)`/g)) if (!FREE.has(k[1])) ids.push(`${kind}:${k[1]}`); }; shared('Extras', 'extra'); shared('Dyes', 'dye'); shared('Patterns', 'pattern');
  assert.deepEqual([...IDS].sort(), ids.sort(), 'the stand-ins are out of date'); assert.deepEqual(Object.keys(TERMS).sort(), ids, 'TERMS and the list differ'); assert.deepEqual(GOODS.map(i => i.id).filter(id => !TERMS[id]), [], 'made, but without a price or a condition');
});
test('terms make sense: they name things that exist, and every deed is asked for', () => {
  const used = new Set(); for (const [id, [price, u, o = {}]] of Object.entries(TERMS)) { assert.equal(!!o.gift, price === 0, id); if (o.gift) assert.ok(u, id); for (const c of [u, o.earn]) if (c) { if (c.feat) { assert.ok(DEEDS[c.feat], `${id}: ${c.feat}`); used.add(c.feat); } if (c.achievement) assert.ok(ACHIEVEMENT[c.achievement], id); if (c.district) assert.ok(DISTRICT[c.district], id); assert.ok(Object.keys(c).every(k => ['feat', 'achievement', 'district', 'level', 'heist', 'heat', 'daily'].includes(k)), id); } }
  assert.deepEqual(Object.keys(DEEDS).filter(k => !used.has(k)), []); assert.deepEqual(Object.keys(DEEDS).filter(k => FEATS[k]), [], 'the same key as a neck'); const earned = Object.values(TERMS).filter(t => t[2]?.gift).length; assert.ok(earned / IDS.length > .6, 'most of it is earned');
  for (const who in LIST) { const own = GOODS.filter(i => i.who === who); assert.equal(own.length, 7); assert.ok(own.filter(i => i.gift).length >= 3, who); }
});
test('a locked piece tells how far along you are; no text says nonsense, whatever the save holds', () => {
  const g = newGame({ lib: makeLibrary(20) }), v = g.profile.v; for (const i of GOODS) { const x = itemView(v, i.id); checkView(x); if (x.state === 'locked') { assert.ok(x.lockText.length < 120, x.lockText); assert.ok(x.progress && x.progress.have < x.progress.of, i.id); } if (i.earn) { assert.equal(x.progress.have, 0); assert.match(x.earnText, /so far/); } }
  v.stats.clears = 5; assert.deepEqual(itemView(v, 'body:stitch.dungarees').progress, { have: 5, of: 8 }); v.career.districts.rustbucket = { taken: 1 }; assert.deepEqual(itemView(v, 'body:boiler.diver').progress, { have: 1, of: 5, unit: 'districts' });
  for (const band of [null, 7, 'x', [], { parts: 3 }, { parts: { a: null } }, { parts: { a: { 'vocals|easy': null } } }]) { v.band = band; assert.doesNotThrow(() => { for (const i of GOODS) itemView(v, i.id); }, JSON.stringify(band)); }
  v.band = { parts: { a: { 'vocals|easy': { runs: 2 }, 'drums|easy': { runs: 9 } }, b: { 'vocals|hard': { runs: 1 } } } }; assert.ok(!unlocked(v, { unlock: { feat: 'sing8' } }) && unlocked(v, { unlock: { feat: 'sing3' } }) && unlocked(v, { unlock: { feat: 'drum5' } }));
});
test('for sale and for free: whoever sings gets the ruff without paying, and never pays twice', () => {
  const g = newGame({ lib: makeLibrary(20, { analyzed: 1 }), skill: .9 }), v = g.profile.v, song = g.lib.songs[1].id, sing = () => g.play({ songId: song, mode: 'karaoke', difficulty: 'easy', track: 'vocals', players: [{ part: 'vocals', track: 'vocals', difficulty: 'easy' }] }, { result: { track: 'vocals', part: 'vocals', failed: false, completed: true } });
  v.cash = 5000; assert.equal(itemView(v, 'extra:ruff').state, 'buyable'); sing(); sing(); assert.equal(owns(v, 'extra:ruff'), false); assert.equal(itemView(v, 'extra:ruff').progress.have, 2); const o = sing(); assert.ok(owns(v, 'extra:ruff')); assert.ok(o.unlocks.some(u => /wear|wardrobe/.test(u.name + u.text)), JSON.stringify(o.unlocks)); assert.equal(g.x.closet.buy('extra:ruff').ok, false);
});

test('a Heist with somebody counts for them, also when their case falls off the list of the ten best', () => {
  const g = newGame({ lib: makeLibrary(120, { analyzed: 1 }), skill: .95, seed: 4 }), v = g.profile.v; v.heist.records = Array.from({ length: 10 }, () => ({ score: 9e9, heat: 0, won: true, act: 3, songs: 9, who: 'gorehorn', at: 1, difficulty: 'medium', seed: '', perks: [] }));
  let won = 0; for (let i = 0; i < 12 && !won; i++) won = playHeist(g, { who: 'stitch', wit: 1 }).won; assert.ok(won); assert.ok(!v.heist.records.some(r => r.who === 'stitch')); assert.ok(owns(v, 'body:stitch.crowcoat')); assert.ok(!owns(v, 'extra:vane.bag')); assert.ok(ITEM['extra:vane.bag'] && lockText(ITEM['extra:vane.bag'], v).includes('Doctor Vane'));
});
