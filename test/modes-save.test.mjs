import test from 'node:test'; import assert from 'node:assert/strict';
import { makeLibrary, newGame, checkView } from './modes-lib.mjs';
import { playHeist } from './modes-lib-heist.mjs';
import { Profile } from '../src/modes/profile.js';
import { SaveStore, memoryStorage, unpack } from '../src/modes/storage.js';
import { loadSave, freshSave, SAVE_VERSION, HISTORY_MAX } from '../src/modes/save.js';
import { SHOP, ITEM, STARTER_LOOK } from '../src/modes/catalog.js';

/** A busy save: career under way, a Heist open, scores, setlist, party, practice, purchases. */
function busy(seed = 1) {
  const g = newGame({ lib: makeLibrary(80, { analyzed: 1 }), skill: .7, seed }); for (let i = 0; i < 14; i++) g.play(g.career.request(g.career.view().next.id, { rider: true })); playHeist(g); g.profile.v.cash = 9000; g.x.shop.buy('guitar:widow'); g.x.shop.equip('guitar:widow'); g.profile.rename('Mum'); g.profile.toggleFavourite('song1-3');
  const id = g.x.setlists.create('Funeral', ['song1-1', 'song1-2', 'song1-5']); g.play(g.x.setlists.play(id, { difficulty: 'medium' })); g.play(g.x.challenges.dailyRequest()); g.x.party.start({ players: [{ name: 'Ann' }, { name: 'Bob' }] }); const v = g.heist.start({}); g.heist.choose(v.map.nodes.find(n => n.state === 'open').id);
  g.practice.nextRate({ rate: 1, start: 0, end: 20 }, { songId: 'song1-1', difficulty: 'medium', hits: 20, misses: 0, sections: [{ t: 0, end: 20, total: 20, hits: 20 }] }); g.profile.setPref('preferredVenue', 'coast'); g.profile.save(); return g;
}
const backupStore = () => { const m = new Map(); return { m, put: async (s, k, v) => { m.set(k, v); }, get: async (s, k) => m.get(k), del: async (s, k) => { m.delete(k); } }; };

test('a busy save survives a restart, an export and an import exactly', () => {
  const g = busy(), v = JSON.stringify(g.profile.v), p2 = new Profile({ store: new SaveStore({ local: g.storage, backup: null }), now: () => g.clock.t }); assert.deepEqual(JSON.parse(JSON.stringify(p2.v)), JSON.parse(v)); assert.equal(p2.recovered, null); assert.equal(p2.repairs, 0, 'the shape rejects something the game writes');
  const p3 = new Profile({ store: new SaveStore({ local: memoryStorage(), backup: null }), now: () => g.clock.t }), r = p3.importJSON(g.profile.exportJSON()); assert.ok(r.ok, r.error); assert.match(r.summary, /Mum, level \d+/); const strip = s => { const o = JSON.parse(s); delete o.updated; return o; }; assert.deepEqual(strip(JSON.stringify(p3.v)), strip(v)); assert.equal(p3.look().guitar, 'widow'); assert.match(p3.exportName(), /^guitar-villain-mum-2026/);
  for (const [k, x] of Object.entries({ header: p3.header(), stats: p3.statsView(), history: p3.historyView(), achievements: p3.achievementsView(), song: p3.songView('song1-1') })) checkView(x, k); assert.ok(g.storage.size < 2.5e6); console.log('busy save:', (v.length / 1024).toFixed(0), 'KB');
});

test('damaged slots: one bad slot costs one change, two fall back to the mirror, and nothing ever throws', async () => {
  const g = busy(), now = () => g.clock.t, good = g.profile.v.stats.songs; g.profile.addCash(5, 'x'); g.profile.save(); const slots = ['gv.save.a', 'gv.save.b'], revs = slots.map(k => unpack(g.storage.getItem(k)).rev), newest = slots[revs[0] > revs[1] ? 0 : 1], other = slots.find(s => s !== newest);
  const text = g.storage.getItem(newest); g.storage.setItem(newest, text.slice(0, text.length >> 1)); const p = new Profile({ store: new SaveStore({ local: g.storage, backup: null }), now }); assert.equal(p.v.stats.songs, good); assert.match(p.recovered, /damaged/);
  const back = backupStore(); back.m.set('gv.save', text); g.storage.setItem(newest, '{"rev":1}\nnonsense'); g.storage.setItem(other, 'x'); const q = new Profile({ store: new SaveStore({ local: g.storage, backup: back }), now }); let said = null; q.on('recovered', e => { said = e.text; }); await q.ready; assert.equal(q.v.stats.songs, good); assert.match(said, /recovered/);
  const fresh = new Profile({ store: new SaveStore({ local: memoryStorage(), backup: null }), now }); assert.equal(fresh.fresh, true); assert.deepEqual(fresh.look(), STARTER_LOOK); assert.deepEqual(new Profile({ store: new SaveStore({ local: null, backup: null }) }).look(), STARTER_LOOK);
});

test('a full disk: the game goes on, says so once, and the mirror still gets the save', async () => {
  const back = backupStore(), p = new Profile({ store: new SaveStore({ local: memoryStorage(900), backup: back }), now: () => 1.7e12 }), said = []; p.on('saveFailed', e => said.push(e.text)); p.addCash(500, 'x'); p.save(); p.addCash(1, 'y'); p.save(); assert.equal(said.length, 1); await new Promise(r => setTimeout(r, 5)); assert.equal(unpack(back.m.get('gv.save')).data.cash, 501);
  const tight = memoryStorage(Math.round(JSON.stringify(freshSave(1, 1)).length * 1.5)), q = new Profile({ store: new SaveStore({ local: tight, backup: null }), now: () => 1.7e12 }); q.addCash(5, 'x'); assert.ok(q.save()); q.addCash(5, 'x'); assert.ok(q.save(), 'room for one slot is enough'); assert.equal(new Profile({ store: new SaveStore({ local: tight, backup: null }) }).v.cash, 10);
});

test('migrations run in order, unversioned saves load, newer saves are kept aside', () => {
  const steps = []; const migrations = { 0: s => { steps.push(0); return { ...s, cash: (s.money || 0) }; }, 1: s => { steps.push(1); return { ...s, cash: s.cash * 2 }; }, 2: s => { steps.push(2); return { ...s, name: s.name + '!' }; } };
  const a = loadSave({ money: 50, name: 'Old' }, { migrations, version: 3 }); assert.deepEqual(steps, [0, 1, 2]); assert.equal(a.save.cash, 100); assert.equal(a.save.name, 'Old!'); assert.equal(a.save.version, 3); assert.equal(a.from, 0); steps.length = 0; loadSave({ version: 2, name: 'x' }, { migrations, version: 3 }); assert.deepEqual(steps, [2]);
  const st = memoryStorage(), s = new SaveStore({ local: st, backup: null }); s.write({ ...freshSave(1, 1), version: SAVE_VERSION + 4, cash: 77, future: { a: 1 } }); const p = new Profile({ store: new SaveStore({ local: st, backup: null }) }); assert.equal(p.v.cash, 77); assert.match(p.recovered, /newer version/); assert.equal(unpack(st.getItem('gv.save.newer')).data.future.a, 1);
});

test('5,000 mangled saves: always a complete, valid save, and repairing it twice changes nothing', () => {
  const g = busy(2), src = JSON.stringify(g.profile.v), r = g.r, junk = [null, undefined, -5, 1e99, NaN, '', 'x'.repeat(9000), [], {}, [[]], true, '__proto__', { __proto__: { x: 1 } }];
  const walk = (o, depth) => { const k = r.pick(Object.keys(o)); if (k === undefined) return; if (o[k] && typeof o[k] === 'object' && depth < 5 && r() < .75) return walk(o[k], depth + 1); if (r() < .3) delete o[k]; else o[k] = r.pick(junk); };
  let repaired = 0; for (let i = 0; i < 5000; i++) { const o = JSON.parse(src); for (let k = r.int(1, 6); k--;) walk(o, 0); const a = loadSave(o); repaired += a.repairs > 0; const b = loadSave(JSON.parse(JSON.stringify(a.save))); if (b.repairs) assert.fail(`second pass repaired ${b.repairs} more`); if (i % 25 === 0) { const st = memoryStorage(); new SaveStore({ local: st, backup: null }).write(a.save); const h = newGame({ lib: g.lib, storage: st }); h.career.view(); h.heist.hub(); h.heist.view(); h.x.shop.view(); h.x.challenges.daily(); h.x.challenges.jobs(); h.x.setlists.all(); h.x.setlists.queue(); h.x.party.view(); h.x.recommend.rows(); h.profile.statsView(); h.play({ songId: g.lib.songs[1].id, difficulty: 'medium', mode: 'quickplay' }); } }
  console.log(`${repaired} of 5000 needed repairs`); assert.equal({}.x, undefined);
});

test('import refuses rubbish, undo brings the old save back, reset starts clean', async () => {
  const g = busy(3), p = g.profile; assert.match(p.importJSON('{').error, /could not be read/); assert.match(p.importJSON('{"a":1}').error, /not a ROGUE BAND save/); assert.match(p.importJSON('[1]').error, /not a/); const cash = p.v.cash, other = newGame({ lib: g.lib }); other.profile.v.cash = 3; assert.ok(p.importJSON(other.profile.exportJSON()).ok); assert.equal(p.v.cash, 3); assert.ok((await p.undoImport()).ok); assert.equal(p.v.cash, cash);
  p.reset(); assert.equal(p.v.cash, 0); assert.equal(p.v.stats.songs, 0); assert.deepEqual(p.look(), STARTER_LOOK); assert.ok((await p.undoImport()).ok); assert.equal(p.v.cash, cash);
});

test('two tabs: a second writer never goes back in time', () => {
  const st = memoryStorage(), a = new Profile({ store: new SaveStore({ local: st, backup: null }) }), b = new Profile({ store: new SaveStore({ local: st, backup: null }) }); a.addCash(10, 'x'); a.save(); a.addCash(10, 'x'); a.save(); b.addCash(1, 'x'); b.save(); const c = new Profile({ store: new SaveStore({ local: st, backup: null }) }); assert.equal(c.v.cash, 1); assert.ok(new SaveStore({ local: st, backup: null }).peekRev() >= 3);
});

test('years of play stay small and quick', () => {
  const g = newGame({ lib: makeLibrary(900, { analyzed: 1 }), skill: .7 }); let t = 0; for (let i = 0; i < 4000; i++) { const id = g.lib.songs[(i * 37) % 900].id; if (i % 200 === 199) { const t0 = performance.now(); g.play({ songId: id, difficulty: ['easy', 'medium', 'hard'][i % 3], mode: 'quickplay' }); t = performance.now() - t0; } else g.play({ songId: id, difficulty: ['easy', 'medium', 'hard'][i % 3], mode: 'quickplay' }); }
  const size = JSON.stringify(g.profile.v).length; assert.equal(g.profile.v.history.length, HISTORY_MAX); console.log(`after 4,000 songs: ${(size / 1024).toFixed(0)} KB, ${t.toFixed(1)} ms to bank a song`); assert.ok(size * 2 < 4.8e6, 'both slots must fit in localStorage'); assert.ok(t < 60);
});

test('looks: only owned things can be worn', () => { const g = newGame({ lib: makeLibrary(5) }), v = g.profile.v; v.look.guitar = 'moth'; g.profile.save(); const h = newGame({ lib: g.lib, storage: g.storage }); assert.equal(h.profile.look().guitar, STARTER_LOOK.guitar); assert.ok(SHOP.length >= 30); for (const [k, key] of Object.entries(STARTER_LOOK)) assert.equal(ITEM[`${k}:${key}`].price, 0); });
