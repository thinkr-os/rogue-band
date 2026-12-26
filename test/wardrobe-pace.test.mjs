// node --test test/wardrobe-pace.test.mjs   Can everything in the wardrobe be earned, how soon, and does the news stay readable? Whole months of evenings in seconds, with stand-ins for pieces still being made.
import { LIST } from './wardrobe-all.mjs'; import test from 'node:test'; import assert from 'node:assert/strict';
import { newGame, makeLibrary } from './modes-lib.mjs'; import { playHeist } from './modes-lib-heist.mjs';
const { CLOTHES, TERMS, OWN } = await import('../src/modes/closet.js'), { SHOP } = await import('../src/modes/catalog.js'), { owns, itemView } = await import('../src/modes/shop.js'), { contractsOf } = await import('../src/modes/contracts.js');
const FREE = new Set([...Object.values(OWN), 'none']), GOODS = CLOTHES.filter(i => !FREE.has(i.key)), mine = (v) => GOODS.filter(i => owns(v, i.id));

/** Somebody who plays ten songs of an evening: the daily, a bit of Takeover, whatever they fancy, a Heist every third evening, now and then a fight, a late night or a song at the microphone. */
function evenings({ seed, skill = .6, sings = false, max = 60 } = {}) {
  const g = newGame({ lib: makeLibrary(300, { analyzed: 1, seed: 2 }), skill, seed, learn: .0008, songsPerDay: 1e9, clock: { t: new Date(2026, 0, 5, 19).getTime() } }), v = g.profile.v, when = {}, first = {}, all = {}, worst = { lines: 0, clothes: 0 }; let day = 0;
  const look = () => { const n = v.stats.songs, l = mine(v); for (const q of [.25, .5, .75, .9, 1]) if (l.length >= GOODS.length * q - 1e-9) when[q * 100] ??= { n, day }; for (const i of l) all[i.id] ??= { n, day }; for (const who in LIST) if (l.some(i => i.who === who)) first[who] ??= n; };
  const song = (o = {}) => g.play({ songId: g.r.pick(g.lib.songs).id, difficulty: g.r() < .2 ? 'hard' : 'medium', mode: 'quickplay', modifiers: g.r() < .12 ? [g.r.pick(contractsOf(3))] : [], ...o }), clear = (k) => { for (const { out: o } of g.log.slice(-k)) if (o?.unlocks) { worst.lines = Math.max(worst.lines, o.unlocks.length); worst.clothes = Math.max(worst.clothes, o.unlocks.filter(u => u.id === 'wardrobe' || TERMS[u.id]).length); } };
  // Money goes to and fro between the market and the wardrobe, cheapest first, with a little kept back.
  const spend = () => { for (; ;) { const pay = (l) => l.map(i => itemView(v, i.id)).filter(i => i.state === 'buyable').sort((a, b) => a.price - b.price)[0], c = pay(GOODS), s = pay(SHOP), i = c && s ? v.owned.length % 2 ? c : s : c || s; if (!i) return; g.x.shop.buy(i.id); } };
  while (++day <= max && mine(v).length < GOODS.length) {
    const start = v.stats.songs, step = (f) => { const k = g.log.length; f(); clear(g.log.length - k); spend(); look(); }; if (day > 1) { const d = new Date(g.clock.t - 6 * 36e5); d.setHours(43, 0, 0, 0); g.clock.t = d.getTime(); }
    for (let k = 0; k < 3 && !g.x.challenges.daily().done; k++) step(() => g.play(g.x.challenges.dailyRequest({ difficulty: 'easy' })));
    if (day % 3 === 0) step(() => { const free = g.heist.hub().people.filter(p => p.open), who = (free.find(p => ['vane', 'stitch', 'static', 'vesper'].includes(p.id) && !p.wins) || g.r.pick(free)).id; for (const p of g.heist.hub().upgrades.concat(g.heist.hub().packs)) if (p.can) g.heist.buyUpgrade(p.id); playHeist(g, { who, heat: v.heist.heat, wit: .9, length: 'full' }); });
    while (v.stats.songs - start < 10) step(() => { const c = g.career.view(), x = g.r(); if (!c.finished && x < .55) g.play(g.career.request(c.next.id, { difficulty: 'medium' })); else if (x < .65) song({ mode: 'battle', rival: { id: 'nan', name: 'Nan', skill: .5 } }); else song(); });
    if (day % 4 === 0) { const d = new Date(g.clock.t); if (d.getHours() > 5) d.setHours(24, 20, 0, 0); g.clock.t = d.getTime(); step(() => song()); }
    if (sings && day % 2 === 0) step(() => { song({ mode: 'karaoke', track: 'vocals', players: [{ part: 'vocals', track: 'vocals', difficulty: 'medium' }] }); });
  }
  return { g, when, first, all, worst, missing: GOODS.filter(i => !owns(v, i.id)).map(i => i.id) };
}
test('everything can be earned by playing, something for everybody comes early, and the news stays short', () => {
  const runs = [1, 2, 3, 4, 5].map(seed => evenings({ seed, skill: .5 + seed * .05, sings: seed % 2 === 0 })), mid = (f) => { const l = runs.map(f).sort((a, b) => a - b); return l[2]; };
  for (const r of runs) { assert.deepEqual(r.missing, [], 'out of reach after 60 evenings'); assert.ok(r.worst.clothes <= 1, 'one line about clothes at most, however many there are'); for (const who in LIST) assert.ok(r.first[who] <= 30, `${who}: nothing before song ${r.first[who]}`); }
  console.log(`${GOODS.length} pieces, five made-up players at 10 songs an evening. Median songs (evenings) until ${[25, 50, 75, 90, 100].map(q => `${q}%: ${mid(r => r.when[q].n)} (${mid(r => r.when[q].day)})`).join(', ')}. Slowest player ${Math.max(...runs.map(r => r.when[100].n))} songs.`);
  console.log(`First piece of their own, by song (median): ${Object.keys(LIST).map(w => `${w} ${mid(r => r.first[w])}`).join(', ')}`);
  const order = GOODS.map(i => [i.id, mid(r => r.all[i.id].n)]).sort((a, b) => a[1] - b[1]); console.log(`In order, by song: ${order.map(x => x.join(' ')).join(', ')}`);
  assert.ok(mid(r => r.when[25].n) <= 30 && mid(r => r.when[50].n) >= 25 && mid(r => r.when[100].n) >= 100, 'neither at once nor never');
});
test('somebody who has played for months opens the game: everything earned is there, nothing shouts, nothing they wear changes', () => {
  const { g } = evenings({ seed: 9, max: 12 }), v = g.profile.v, wore = JSON.stringify(v.look), cash = v.cash; v.owned = v.owned.filter(id => !TERMS[id]); v.seenItems = v.seenItems.filter(id => !TERMS[id]); delete v.wardrobe; for (const k in v.counters) if (k.startsWith('getaway:')) delete v.counters[k]; g.profile.save();
  const h = newGame({ lib: g.lib, storage: g.storage, clock: g.clock }), got = mine(h.profile.v); assert.equal(h.profile.repairs, 0); assert.ok(got.length > 15, String(got.length)); assert.equal(h.profile.v.cash, cash); assert.equal(JSON.stringify(h.profile.v.look), wore); assert.equal(h.profile.look().wear, undefined);
  const o = h.play({ songId: g.lib.songs[4].id, difficulty: 'easy', mode: 'quickplay', modifiers: [] }); assert.ok(o.unlocks.length <= 3, JSON.stringify(o.unlocks)); const c = h.x.closet.view('stitch'); assert.ok(c.rails.some(r => r.fresh), 'but it is marked in the wardrobe'); h.x.closet.markSeen('stitch', 'body'); assert.ok(!h.x.closet.view('stitch').rails[0].fresh);
});
