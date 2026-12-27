import test from 'node:test'; import assert from 'node:assert/strict';
import { makeLibrary, newGame, checkView } from './modes-lib.mjs';
import { career } from './modes-lib-career.mjs';
import { DISTRICTS } from '../src/modes/career/districts.js';
import { SHOP } from '../src/modes/catalog.js';
import { createVenueIds } from './modes-lib-ids.mjs';

test('every library size and skill finishes the Takeover, without a dead end', () => {
  const rows = [];
  for (const [n, analyzed] of [[1, 0], [2, 1], [5, 0], [5, 1], [23, 0], [820, 0], [820, 1], [5000, .3]]) for (const [skill, d] of [[.08, 'beginner'], [.08, 'medium'], [.45, 'medium'], [.75, 'hard'], [.93, 'expert']]) {
    if (n === 5000 && d !== 'medium') continue; const g = newGame({ lib: makeLibrary(n, { analyzed, plain: n <= 5 }), skill, seed: n + skill * 100 }), songs = career(g, { difficulty: d, deep: n === 23 }), s = g.profile.v.stats;
    rows.push(`${String(n).padStart(4)} songs ${analyzed ? 'known  ' : 'unknown'} skill ${skill} ${d.padEnd(8)}: ${String(songs).padStart(3)} plays, ${s.fails} failed, bosses ${s.battlesWon}-${s.battlesLost}, ${g.career.view().stars} stars, $${s.earned}, level ${g.profile.level}`);
    assert.equal(g.career.view().taken, 7); assert.equal(g.career.view().finished, true); assert.ok(g.career.view().epilogue);
  }
  console.log(rows.join('\n'));
});

test('an empty library says so, and filling it later works', () => {
  const lib = makeLibrary(0), g = newGame({ lib }); const v = g.career.view(); assert.equal(v.empty, true); assert.ok(v.text); checkView(v); assert.throws(() => g.career.request('rustbucket.g1'), /songs/); assert.equal(g.heist.hub().canStart, false); assert.deepEqual(g.x.recommend.rows(), []);
  assert.equal(g.x.challenges.daily(), null); lib.songs.push(...makeLibrary(6, { plain: true }).songs); lib.listeners.forEach(f => f()); assert.equal(g.career.view().empty, false); assert.ok(g.career.request('rustbucket.g1').songId);
});

test('posters climb in difficulty, mix artists and tempos, and do not repeat songs while there are enough', () => {
  const lib = makeLibrary(820, { analyzed: 1 }), g = newGame({ lib, skill: .7 }), byDistrict = {}, all = []; const truth = id => lib.songs.find(s => s.id === id);
  career(g, { onSong: () => { for (const [id, s] of Object.entries(g.career.v.districts)) byDistrict[id] = [...s.gigs, s.encore, s.boss].map(x => x.songId); } });
  const mean = DISTRICTS.map(d => byDistrict[d.id].reduce((s, id) => s + truth(id).truth.hard, 0) / 7); for (let i = 1; i < 7; i++) assert.ok(mean[i] > mean[i - 1], `district ${i}: ${mean.map(x => x.toFixed(2))}`);
  for (const d of DISTRICTS) { const a = byDistrict[d.id].map(id => truth(id).artist); assert.ok(new Set(a).size >= 6, `${d.id} repeats artists: ${a}`); all.push(...byDistrict[d.id]); const bpm = byDistrict[d.id].map(id => truth(id).truth.bpm); assert.ok(Math.max(...bpm) - Math.min(...bpm) > 25, `${d.id} is all one tempo: ${bpm}`); }
  assert.equal(new Set(all).size, 49); for (const id of all) { const t = truth(id).truth; assert.ok(t.dur >= 75 && t.dur <= 480, `a ${t.dur} s song on a poster`); assert.ok(!/skit/i.test(truth(id).title)); }
  console.log('mean hardness per district (0 = library average):', mean.map(x => x.toFixed(2)).join('  '));
});

test('estimates are corrected as songs are analysed', () => {
  const lib = makeLibrary(400), g = newGame({ lib, skill: .7 }), notes = new Set(); let off0 = 0, off1 = 0, n = 0;
  const rank = id => { const t = lib.songs.map(s => s.truth.hard).sort((a, b) => a - b); return t.indexOf(lib.songs.find(s => s.id === id).truth.hard) / (t.length - 1); };
  g.career.district('rustbucket'); for (const id of g.career.wishlist(20)) lib.analyze(id); for (let i = 0; i < 150; i++) lib.analyze(lib.songs[i].id);
  const slot = () => { const s = g.career.v.districts.rustbucket; return [...s.gigs, s.encore, s.boss]; }, want = [...DISTRICTS[0].q, DISTRICTS[0].encoreQ, DISTRICTS[0].bossQ], before = slot().map(x => x.songId); g.career.district('rustbucket'); const after = slot();
  before.forEach((id, i) => { off0 += Math.abs(rank(id) - want[i]); off1 += Math.abs(rank(after[i].songId) - want[i]); n++; if (after[i].note) notes.add(after[i].note); });
  assert.ok(off1 < off0 * .75, `error ${(off0 / n).toFixed(2)} → ${(off1 / n).toFixed(2)}`); assert.ok(notes.size > 0); console.log(`mean booking error ${(off0 / n).toFixed(2)} → ${(off1 / n).toFixed(2)} of the library after analysis. "${[...notes][0]}"`);
  // A song that disappears from disk is replaced, a finished show stays finished.
  const gone = after[2].songId; lib.songs.splice(lib.songs.findIndex(s => s.id === gone), 1); lib.listeners.forEach(f => f()); const v = g.career.district('rustbucket'); assert.ok(v.gigs.every(x => !x.song.missing)); assert.ok(v.gigs[2].note);
});

test('gates, bribes, swaps, riders, hustles and lost fights', () => {
  const g = newGame({ lib: makeLibrary(120, { analyzed: 1 }), skill: .7 }), c = g.career; c.setDifficulty('medium'); let v = c.district('rustbucket');
  assert.equal(v.gigs.filter(x => x.state === 'open').length, 3); assert.equal(v.encore.state, 'locked'); assert.match(v.encore.lockText, /encore/); assert.throws(() => c.request('rustbucket.boss')); assert.throws(() => c.request('halo.g1'), /Win over/);
  const old = v.gigs[0].song.id; assert.ok(c.swap('rustbucket.g1').ok); assert.notEqual(c.district('rustbucket').gigs[0].song.id, old); c.swap('rustbucket.g1'); c.swap('rustbucket.g1'); assert.equal(c.swap('rustbucket.g1').ok, false); // the fourth costs money we do not have
  const win = { failed: false, stars: 1, percent: 63, fc: false }; for (const k of ['g1', 'g2', 'g3', 'g4', 'g5']) g.play(c.request(`rustbucket.${k}`), { result: win }); v = c.district('rustbucket'); assert.equal(v.gate.open, false); assert.ok(v.gate.bribe > 0); g.profile.v.cash = v.gate.bribe; assert.ok(c.bribe('rustbucket').ok); assert.equal(g.profile.v.cash, 0); assert.equal(c.district('rustbucket').encore.state, 'open');
  const e = g.play(c.request('rustbucket.encore'), { result: win }); assert.match(e.headline, /Wade Has Heard/); g.skill = .7; const rq = c.request('rustbucket.boss'); assert.equal(rq.mode, 'battle'); assert.equal(rq.rival.boss.id, 'wade'); const s0 = rq.rival.skill;
  const lose = () => g.profile.recordResult({ request: c.request('rustbucket.boss'), meta: g.lib.songs[0], results: [{ hits: 100, misses: 5, total: 105, percent: 95, stars: 5, score: 9000 }], winner: { mode: 'battle', winner: 1 } });
  const l = lose(); assert.equal(l.headline, 'Wholesome Wade Wins'); assert.ok(!l.cash.lines.some(x => ['door', 'stars', 'fc'].includes(x.id))); assert.ok(l.cash.lines.find(x => x.id === 'sympathy').amount < 130); assert.ok(c.request('rustbucket.boss').rival.skill < s0); assert.equal(c.walkover('rustbucket').ok, false); for (let i = 0; i < 4; i++) lose(); assert.equal(c.district('rustbucket').hero.walkover, true); const w = c.walkover('rustbucket'); assert.ok(w.ok); assert.equal(c.district('rustbucket').state, 'taken'); assert.ok(w.unlocks.some(u => u.id === 'pose:sleeves')); assert.ok(g.profile.v.owned.includes('pose:sleeves'));
});

test('story beats are all shown once, and every district dresses a real venue', () => {
  const g = newGame({ lib: makeLibrary(100, { analyzed: 1 }), skill: .6 }), seen = []; const drain = () => { for (let p; (p = g.career.pendingStory());) { seen.push(`${p.districtId}.${p.beat}`); assert.ok(p.text); g.career.markSeen(p.districtId, p.beat); assert.ok(seen.length < 100); } };
  drain(); career(g, { onSong: (n, out) => { if (out.mode.story) seen.push('card'); drain(); } }); drain(); for (const d of DISTRICTS) assert.ok(seen.includes(`${d.id}.intro`)); assert.equal(new Set(seen.filter(x => x !== 'card')).size, seen.filter(x => x !== 'card').length);
  const ids = createVenueIds(); for (const d of DISTRICTS) { assert.ok(ids.venues.includes(d.venue)); assert.ok(ids.dressings.some(x => x.id === d.dressing.id && x.venue === d.venue), d.dressing.id); assert.ok(ids.weathers.includes(d.dressing.weather)); assert.ok(SHOP.some(i => i.id === d.prizeItem && i.gift && i.unlock.district === d.id), d.prizeItem); }
});

test('closing the tab in the middle of a career changes nothing', () => {
  const lib = makeLibrary(60, { analyzed: 1 }), g = newGame({ lib, skill: .6 }); for (let i = 0; i < 9; i++) g.play(g.career.request(g.career.view().next.id)); g.profile.flush(); const a = JSON.stringify(g.career.view());
  const h = newGame({ lib, storage: g.storage }); h.profile.v.career.seed = g.profile.v.career.seed; h.clock.t = g.clock.t; assert.equal(JSON.stringify(h.career.view()), a); assert.equal(h.profile.v.stats.songs, 9);
});

test('a menu full of career stays fast with 5,000 songs', () => {
  const lib = makeLibrary(5000, { analyzed: .5 }), g = newGame({ lib }); const t0 = performance.now(); g.career.view(); const first = performance.now() - t0, t1 = performance.now(); for (let i = 0; i < 10; i++) g.career.view(); const next = (performance.now() - t1) / 10, t2 = performance.now(); g.x.recommend.rows(); const rec = performance.now() - t2; lib.analyze(lib.songs.at(-1).id); const t3 = performance.now(); g.career.view(); const re = performance.now() - t3;
  console.log(`5,000 songs: first view ${first.toFixed(0)} ms, later ${next.toFixed(2)} ms, after a library change ${re.toFixed(0)} ms, recommendations ${rec.toFixed(0)} ms`); assert.ok(first < 700 && next < 30 && rec < 700);
});
