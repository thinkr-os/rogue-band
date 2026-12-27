import test from 'node:test'; import assert from 'node:assert/strict';
import { fakeChart } from './lib/fakeChart.js';
import { makeLibrary, newGame, checkView } from './modes-lib.mjs';
import { everything } from './modes-lib-everything.mjs';
import { SHOP, SHOP_KINDS } from '../src/modes/catalog.js';
import { ACHIEVEMENTS } from '../src/modes/achievements.js';
import { JOBS, songGoals, drawGoal, goalText, goalMet } from '../src/modes/goals.js';
import { DISTRICTS } from '../src/modes/career/districts.js';
import { contractsOf, drawContracts } from '../src/modes/contracts.js';
import { modifiersClash } from '../src/game/modifiers.js';
import { DIFFICULTIES } from '../src/core/types.js';
import { songKey, normArtist, normTitle, poolFor } from '../src/modes/songs.js';
import { payout, DIFF_PAY } from '../src/modes/rewards.js';
import { levelOf, xpAt, xpFor, rankOf } from '../src/modes/notoriety.js';
import { VILLAINS } from '../src/render/characters/roster.js';
import { DESIGNS as GUITARS } from '../src/render/characters/guitar/designs.js';
import { MOVES } from '../src/render/characters/anim/pose.js';
import { HIGHWAY_LOOKS } from '../src/render/highway/looks.js';
import * as modes from '../src/modes/index.js';

const quick = (g, id, o = {}) => ({ songId: id, difficulty: 'medium', mode: 'quickplay', modifiers: [], ...o });

test('practice: loops snap to beats, clean passes speed up, rough ones slow down, mastery is remembered', () => {
  const lib = makeLibrary(5), g = newGame({ lib }), p = g.practice, chart = { ...fakeChart({ duration: 128 }), songId: lib.songs[0].id }; let v = p.open({ meta: lib.songs[0], chart, difficulty: 'medium' }); checkView(v); assert.equal(v.loop.label, 'The whole song'); assert.equal(v.sections.length, 8); assert.match(v.advice, /whole song/);
  v = p.setLoop(20.13, 31.9); assert.ok(chart.tempo.beats.includes(v.loop.start) && chart.tempo.beats.includes(v.loop.end)); v = p.setLoop(5, 5.1); assert.ok(v.loop.end - v.loop.start >= 1.9); v = p.setLoop(127.9, 128); assert.ok(v.loop.end <= 128 && v.loop.end - v.loop.start >= 1.9); assert.equal(p.setSpeed(.1).speed, .4); assert.equal(p.setSpeed(2).speed, 1);
  p.select(3); p.setSpeed(.6); const rq = p.request(), pr = rq.practice; assert.equal(rq.mode, 'practice'); assert.equal(pr.rate, .6); const s = v.sections[3], pass = (pct, rate = pr.rate) => { const total = 40, hits = Math.round(total * pct / 100), next = p.nextRate(pr, { songId: chart.songId, difficulty: 'medium', track: 'guitar', hits, misses: total - hits, sections: [{ t: s.start, end: s.end, total, hits }] }); pr.rate = next; return next; };
  assert.equal(pass(98), .6); assert.equal(pass(97), .65); assert.match(p.lastPass.text, /Up to 65%/); pass(50); pass(40); assert.equal(pass(45), .55); assert.match(p.lastPass.text, /Easing off/); let n = 0; while (pr.rate < 1 && n++ < 60) pass(100); assert.equal(pr.rate, 1); assert.ok(n <= 18, `${n} passes`); for (let i = 0; i < 6; i++) pass(100);
  v = p.view(); assert.ok(v.sections[3].mastery > .88); assert.equal(v.sections[3].masteryText, 'Yours'); assert.equal(v.sections[2].masteryText, 'Never tried'); assert.equal(v.sections[3].bestSpeed, 1); assert.ok(g.profile.v.counters.practiceClean === 6); const h = newGame({ lib, storage: (g.profile.save(), g.storage) }); assert.ok(h.practice.open({ meta: lib.songs[0], chart, difficulty: 'medium' }).sections[3].mastery > .88); assert.equal(h.practice.open({ meta: lib.songs[0], chart, difficulty: 'hard' }).sections[3].mastery, 0); checkView(h.practice.view());
  assert.equal(p.nextRate(pr, { hits: 0, misses: 0, sections: [] }), 1); assert.equal(g.profile.recordResult({ request: rq, results: [{ hits: 1 }] }), null); assert.equal(g.profile.v.stats.songs, 0);
});

test('drill my misses: loops are built around the last results', () => {
  const lib = makeLibrary(5, { analyzed: 1 }), g = newGame({ lib }), id = lib.songs[0].id, chart = { ...fakeChart({ duration: 128 }), songId: id }, missTimes = [30.1, 30.6, 31.2, 31.9, 32.4, 33, 70.2, 71, 100.5]; const out = g.play(quick(g, id), { result: { failed: false, percent: 85, missTimes } }); assert.equal(out.next[0].id, 'drill'); assert.equal(out.next[0].action.type, 'practice');
  const v = g.practice.open({ meta: lib.songs[0], chart, difficulty: 'medium', drill: true }); checkView(v); assert.equal(v.drills.length, 3); assert.equal(v.drills[0].misses, 6); assert.equal(v.drill, 0); assert.ok(v.loop.start < 30.1 && v.loop.end > 33); assert.equal(v.speed, .6); for (const d of v.drills) assert.ok(d.end - d.start >= 4); assert.equal(g.practice.nextDrill().drill, 1); assert.match(v.drills[0].text, /6 misses between/);
  assert.equal(g.practice.open({ meta: lib.songs[1], chart: { ...chart, songId: lib.songs[1].id }, difficulty: 'medium' }).drills.length, 0);
});

test('the daily: one song a day for everybody, goals pay once, streaks count and break', () => {
  const lib = makeLibrary(300, { analyzed: 1 }), g = newGame({ lib, skill: .9, songsPerDay: Infinity }), c = g.x.challenges, other = newGame({ lib, seed: 9 }); const a = c.daily(); checkView(a); assert.equal(a.song.id, other.x.challenges.daily().song.id); assert.equal(a.goals.length, 3); const rq = c.dailyRequest(); assert.ok(rq.tuning && rq.perks.length && rq.dressing);
  const x = g.play(rq, { result: { failed: false, stars: 5, percent: 99, bestStreak: 900, starUses: 9, powersFired: 9, lootBanked: 9, hits: 500, perfects: 490, misses: 1, overstrums: 0, lowRock: .5 } }); assert.equal(c.daily().done, true); assert.equal(c.daily().met, 3); assert.equal(x.cash.lines.filter(l => l.id === 'daily').length, 3); assert.equal(g.play(rq).cash.lines.filter(l => l.id === 'daily').length, 0);
  const songs = new Set([a.song.id]); for (let d = 0; d < 9; d++) { g.clock.t += 86400000; const v = c.daily(); songs.add(v.song.id); g.play(c.dailyRequest(), { result: { failed: false, stars: 4, percent: 90 } }); } assert.ok(songs.size >= 9, 'same song on different days'); assert.equal(c.daily().streak, 10); assert.ok(g.profile.v.achievements.daily7); g.clock.t += 2 * 86400000; assert.equal(c.daily().streak, 0); g.play(c.dailyRequest(), { result: { failed: false, stars: 4 } }); assert.equal(c.daily().streak, 1); assert.equal(g.profile.v.challenges.bestStreak, 10); const cal = c.calendar(14); assert.equal(cal.length, 14); assert.equal(cal.at(-1).done, true); assert.equal(cal.at(-2).done, false); checkView(cal);
  // Started before midnight, finished after it: still counts for the day it was started on, and does not break the run.
  g.clock.t += 86400000; const dt = new Date(g.clock.t); dt.setHours(23, 58, 0, 0); g.clock.t = dt.getTime(); const late = c.dailyRequest(), title = c.daily().title, goals = c.daily().goals.map(x => x.text); g.clock.t += 240000; const o = g.play(late, { result: { failed: false, stars: 4 } }); assert.equal(o.mode.title, title); assert.deepEqual(o.mode.goals.map(x => x.text), goals); assert.ok(!o.next.some(x => x.id === 'daily')); assert.equal(c.daily().streak, 2); assert.equal(c.daily().done, false);
  const stale = c.dailyRequest(); g.clock.t += 86400000; c.daily(); assert.match(g.play(stale).mode.title, /Yesterday/); const names = new Set(); for (let d = 0; d < 60; d++) { g.clock.t += 86400000; const v = c.daily(); checkView(v); names.add(v.title); } assert.ok(names.size > 45);
});

test('side jobs can all be finished, and pay once', () => {
  const g = newGame({ lib: makeLibrary(200, { analyzed: 1 }), skill: .85 }), seen = new Set(), paid = new Set(); for (let i = 0; i < 700 && paid.size < Object.keys(JOBS).length; i++) { for (const j of g.x.challenges.jobs()) { checkView(j); seen.add(j.id.replace(/\d+$/, '')); } const o = g.play(quick(g, g.lib.songs[(i * 17) % 200].id, { modifiers: i % 4 ? [] : ['mirror'] })); for (const l of o.cash.lines.filter(l => l.id === 'job')) for (const [k, d] of Object.entries(JOBS)) if (d.n.some(n => l.label === `Side gig: ${d.text(n)}`)) paid.add(k); }
  assert.deepEqual(Object.keys(JOBS).filter(k => !paid.has(k)), [], 'jobs nobody could finish');
});

test('goals: readable, reachable, and never asking for something a Contract forbids', () => {
  for (const d of DIFFICULTIES) for (let i = 0; i < 300; i++) for (const s of songGoals('s' + i, d)) { assert.ok(s.cash > 0 && s.text && !/NaN|undefined/.test(s.text)); if (s.type === 'streak') assert.ok(s.n >= 10); if (s.type === 'percent') assert.ok(s.n <= 95); }
  for (const m of contractsOf(3)) for (let i = 0; i < 40; i++) { const g = drawGoal('x' + i, 'medium', .5, { modifiers: [m] }); assert.ok(goalText(g)); if (m === 'noNet') assert.notEqual(g.type, 'misses'); } assert.equal(goalMet({ type: 'streak', n: 500 }, { bestStreak: 80, total: 80 }), true); assert.equal(goalMet({ type: 'nope' }, {}), false);
  const r = newGame({ lib: makeLibrary(1) }).r; for (let i = 0; i < 500; i++) { const c = drawContracts(r, 3, { sting: 3 }); for (const a of c) for (const b of c) if (a !== b) assert.ok(!modifiersClash(a, b), `${a} + ${b}`); }
});

test('setlists: edit, play through, resume, and get paid for the whole set', () => {
  const lib = makeLibrary(60, { analyzed: 1 }), g = newGame({ lib, skill: .7 }), s = g.x.setlists, ids = lib.songs.slice(0, 5).map(x => x.id), id = s.create('  Bad Friday  ', ids.slice(0, 3)); s.add(id, ids[3]); s.add(id, ids[4]); s.move(id, 4, 0); assert.deepEqual(s.get(id).songs.map(x => x.id), [ids[4], ids[0], ids[1], ids[2], ids[3]]); s.drop(id, 1); assert.equal(s.get(id).count, 4); assert.equal(s.get(id).name, 'Bad Friday'); s.rename(id, ''); assert.equal(s.get(id).name, 'Bad Friday'); checkView(s.all());
  let rq = s.play(id, { difficulty: 'easy' }), out; g.play(rq); g.profile.save(); const h = newGame({ lib, storage: g.storage, skill: .7 }), q = h.x.setlists; assert.equal(q.queue().index, 1); for (rq = q.nextRequest(); rq; rq = q.nextRequest()) out = h.play(rq); assert.ok(q.queue().finished); assert.ok(out.cash.lines.some(l => l.id === 'set')); assert.equal(out.headline, 'Thank You, Good Night'); checkView(q.queue()); assert.throws(() => q.play(['nope']), /library/); q.stop(); assert.equal(q.queue(), null);
  for (const m of [5, 25, 60, 120]) { const set = q.suggest(m, 1), len = set.reduce((n, x) => n + lib.songs.find(y => y.id === x).duration, 0) / 60; assert.equal(new Set(set).size, set.length); assert.ok(Math.abs(len - m) < m * .35 + 3, `${m} asked, ${len.toFixed(0)} given`); } assert.ok(newGame({ lib: makeLibrary(2) }).x.setlists.suggest(60).length >= 1);
});

test('pass the guitar: everybody plays, handicaps even it out, the best player still usually wins', () => {
  const lib = makeLibrary(60, { analyzed: 1 }), wins = [0, 0, 0]; for (let k = 0; k < 40; k++) { const g = newGame({ lib, seed: k + 1 }), p = g.x.party; let v = p.start({ format: 'versus', players: [{ name: 'Ann', difficulty: 'hard' }, { name: 'Bob', difficulty: 'medium' }, { name: 'Bob', difficulty: 'easy' }], rounds: 4 }); const skill = { Ann: .8, Bob: .55, 'Bob 2': .3 }, turns = {}; while (!v.over) { checkView(v); const rq = p.request(); g.skill = skill[v.now.name]; turns[v.now.name] = (turns[v.now.name] || 0) + 1; const o = g.play(rq); assert.equal(o.cash.total, 0); checkView(o.mode); v = p.view(); } assert.deepEqual(Object.values(turns), [4, 4, 4]); assert.ok(v.verdict); wins[['Ann', 'Bob', 'Bob 2'].indexOf(v.table[0].name)]++; }
  console.log(`pass the guitar, three players (skill .8 hard / .55 medium / .3 easy): ${wins.join('/')} of 40 nights`); assert.ok(wins[0] < 38 && wins[1] + wins[2] > 2);
  const g = newGame({ lib }), p = g.x.party; assert.throws(() => p.start({ players: [{ name: 'x' }] }), /two/); for (const format of ['relay', 'setlist']) { let v = p.start({ format, players: [{ name: 'A' }, { name: 'B' }], rounds: 3 }), n = 0; while (!v.over && n++ < 50) { if (n === 2) v = p.skipTurn(); else { g.play(p.request()); v = p.view(); } } assert.ok(v.over && v.verdict, format); checkView(v); } p.end(); assert.equal(p.view(), null); assert.equal(p.request(), null); assert.ok(g.profile.v.stats.songs > 0);
  const h = newGame({ lib }), was = JSON.stringify([h.x.challenges.jobs(), h.profile.v.practice, h.profile.v.lastMisses]); h.x.party.start({ players: [{ name: 'A' }, { name: 'B' }], rounds: 2 }); while (!h.x.party.view().over) h.play(h.x.party.request(), { result: { failed: false, stars: 5, percent: 99, fc: true, bestStreak: 900 } }); const w = h.profile.v; assert.equal(JSON.stringify([h.x.challenges.jobs(), w.practice, w.lastMisses]), was, 'a guest changed the owner\'s records'); assert.equal(w.stats.fcs, 0); assert.equal(w.stats.songs, 4); assert.equal(h.career.view().districts[0].hero.skill, newGame({ lib }).career.view().districts[0].hero.skill); assert.ok(w.achievements.party);
});

test('recommendations: every row has a reason, no song twice, and they react to what was played', () => {
  const lib = makeLibrary(400, { analyzed: .5 }), g = newGame({ lib, skill: .7 }), r = g.x.recommend; let rows = r.rows(); checkView(rows); assert.ok(rows.some(x => x.id === 'fresh')); const ids = rows.flatMap(x => x.songs.map(s => s.id)); assert.equal(new Set(ids).size, ids.length); for (const x of rows) for (const s of x.songs) assert.ok(s.why, x.id);
  const a = lib.songs[5].id, b = lib.songs[9].id, c = lib.songs[12].id; g.play(quick(g, b), { result: { failed: false, misses: 3, hits: 400, total: 403, percent: 99.2, stars: 4, fc: false } }); g.play(quick(g, c), { result: { failed: true } }); g.play(quick(g, a), { result: { failed: false, stars: 5, percent: 97, misses: 20, hits: 600, total: 620, fc: false } }); g.profile.toggleFavourite(lib.songs[40].id); rows = r.rows(); const row = id => rows.find(x => x.id === id);
  assert.equal(row('almost').songs[0].id, b); assert.match(row('almost').songs[0].why, /3 notes short/); assert.match(row('because').title, /Because you crushed Track 5/); assert.equal(row('grudge').songs[0].id, c); assert.ok(row('level').songs.length); g.clock.t += 40 * 86400000; assert.ok(r.rows().some(x => x.id === 'old')); const s = new Set(); for (let i = 0; i < 30; i++) s.add(r.surprise(i)); assert.ok(s.size > 12); assert.ok(r.because(a).length); assert.equal(newGame({ lib: makeLibrary(1) }).x.recommend.surprise(), makeLibrary(1).songs[0].id);
});

test('shop: every item can be had, prices rise with the shelf, and nothing can be bought twice', () => {
  const ids = new Set(SHOP.map(i => i.id)); assert.equal(ids.size, SHOP.length); for (const k of SHOP_KINDS) assert.equal(SHOP.filter(i => i.kind === k.kind && i.price === 0 && !i.gift).length, 1, k.kind); const g = newGame({ lib: makeLibrary(60, { analyzed: 1 }), skill: .93 }), s = g.x.shop; checkView(s.view()); const locked = s.view().shelves.flatMap(x => x.items).filter(i => i.state === 'locked'); assert.ok(locked.every(i => i.lockText)); assert.equal(s.buy('villain:gorehorn').ok, false); assert.equal(s.buy('nope').ok, false); assert.equal(s.equip('guitar:moth').ok, false);
  g.profile.v.cash = 900; assert.ok(s.buy('flames:lanes').ok); assert.equal(s.buy('flames:lanes').ok, false); assert.equal(g.profile.v.cash, 450); let look = null; g.profile.on('look', l => { look = l; }); assert.ok(s.equip('flames:lanes').ok); assert.equal(look.flames, 'lanes'); const cards = s.item('board:arterial'); assert.equal(cards.state, 'locked'); assert.match(cards.lockText, /level 4/i); g.profile.v.cash = 5000; g.profile.addXp(2000); const got = s.buy('guitar:widow'); assert.ok(got.ok); const set = () => s.sets().find(x => x.id === 'widow'); assert.equal(set().name, 'Eight Exes'); assert.ok(!set().complete); g.profile.v.owned.push('board:serpent', 'gems:obsidian'); assert.ok(set().complete && !set().worn); assert.ok(s.equipSet('widow').ok); assert.ok(set().worn); assert.equal(s.equipSet('ribs').ok, false); assert.deepEqual([g.profile.look().guitar, g.profile.look().board, g.profile.look().gems, g.profile.look().flames], ['widow', 'serpent', 'obsidian', 'lanes']); s.markSeen('flames'); assert.equal(s.item('flames:lanes').fresh, false);
});

test('the shop sells what src/render can draw', () => {
  const real = { villain: VILLAINS, guitar: GUITARS, pose: MOVES, ...HIGHWAY_LOOKS }; for (const i of SHOP) assert.ok(real[i.kind][i.key], `${i.id} does not exist in src/render`);
  for (const k of ['villain', 'board', 'gems', 'flames']) assert.deepEqual(Object.keys(real[k]).filter(id => !SHOP.some(i => i.kind === k && i.key === id)), [], `${k}: not for sale`);
});

test('one determined villain earns every item and every achievement', () => {
  const { g, when, missing } = everything(3), v = g.profile.v; assert.deepEqual(missing, [], 'out of reach'); checkView(g.profile.achievementsView()); checkView(g.profile.statsView());
  console.log(`everything after ${v.stats.songs} songs (${(v.stats.seconds / 3600).toFixed(0)} h of music), level ${g.profile.level}, earned $${Math.round(v.stats.earned)}. Songs until: ${Object.entries(when).map(([k, x]) => `${k} ${x}`).join(', ')}`);
});

test('pay: more for harder, less for repeats, a reason on every line, and levels that slow down', () => {
  const r = { failed: false, stars: 4, bestStreak: 120, percent: 91, duration: 210, modifiers: [], survived: 1 }; let last = 0; for (const d of DIFFICULTIES) { const p = payout({ r, difficulty: d }); assert.ok(p.total > last); last = p.total; for (const l of p.lines) assert.ok(l.label && l.text && l.amount % 5 === 0); assert.equal(p.lines.reduce((n, l) => n + l.amount, 0), p.total); } assert.equal(Object.keys(DIFF_PAY).length, 5);
  assert.ok(payout({ r, difficulty: 'medium', repeats: 4 }).total < payout({ r, difficulty: 'medium' }).total * .6); assert.ok(payout({ r: { ...r, modifiers: ['noNet'] }, difficulty: 'medium' }).total > payout({ r, difficulty: 'medium' }).total); assert.ok(payout({ r: { ...r, failed: true, survived: .4 }, difficulty: 'medium' }).total > 0); for (let l = 1; l < 70; l++) { assert.equal(levelOf(xpAt(l)).level, l); assert.equal(levelOf(xpAt(l + 1) - 1).level, l); if (l > 1 && l < 50) assert.ok(xpFor(l) > xpFor(l - 1)); assert.ok(rankOf(l)); }
});

test('song names: copies, features and missing tags', () => {
  assert.equal(songKey({ id: 1, artist: 'Drake feat. Future', title: 'Life Is Good (Official Audio)' }), songKey({ id: 2, artist: 'drake', title: '03 - Life Is Good' })); assert.notEqual(songKey({ id: 1, artist: '', title: '' }), songKey({ id: 2, artist: '', title: '' })); assert.equal(normArtist('Unknown Artist'), ''); assert.equal(normArtist('The Beyoncé'), 'beyonce'); assert.ok(normTitle('夜に駆ける')); const p = poolFor(makeLibrary(200, { analyzed: 1 })); assert.equal(p.size, 200); assert.ok(p.gigs(12).every(e => !e.filler));
});

test('everything the contract names is exported', () => { for (const k of ['logOf', 'createProfile', 'Career', 'Heist', 'Practice', 'SHOP', 'Shop', 'Challenges', 'Setlists', 'Party', 'Recommend', 'extras', 'attach', 'ACHIEVEMENTS', 'DISTRICTS', 'HEROES', 'PERKS']) assert.ok(modes[k], k); assert.ok(ACHIEVEMENTS.length >= 40); });
