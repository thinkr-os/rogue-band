import test from 'node:test'; import assert from 'node:assert/strict';
import { rng } from '../src/core/rng.js';
import { makeLibrary, newGame, checkView } from './modes-lib.mjs';
import { playHeist } from './modes-lib-heist.mjs';
import { makeMap } from '../src/modes/heist/map.js';
import { PERKS, CREWS, RUN_RULES, perkCard } from '../src/modes/heist/perks.js';
import { EVENTS } from '../src/modes/heist/events.js';
import { UPGRADES, UPGRADES_ALL, PACKS } from '../src/modes/heist/meta.js';
import { HEAT, ACTS } from '../src/modes/heist/heat.js';
import { ANGLES } from '../src/modes/heist/offers.js';
import { RULES, TRIGGER_ON, TRIGGER_DO } from '../src/modes/rules.js';

const warmUp = (g, n = 8, difficulty = 'medium') => { for (let k = 0; k < n; k++) g.play({ songId: g.lib.songs[k * 13 % g.lib.songs.length].id, difficulty, mode: 'quickplay' }); };

test('perks, crews and events only use rules that exist', () => {
  assert.ok(PERKS.length >= 30); assert.ok(EVENTS.length >= 10); assert.equal(new Set(PERKS.map(p => p.id)).size, PERKS.length); assert.equal(new Set(PERKS.map(p => p.name)).size, PERKS.length);
  const boons = EVENTS.flatMap(e => e.choices.flatMap(c => c.outcomes.map(o => o.fx?.boon).filter(Boolean)));
  for (const s of [...PERKS, ...Object.values(CREWS).flatMap(c => [c[3], c[5]]), ...boons]) {
    for (const k of Object.keys(s.mods || {})) assert.ok(RULES[k], `${s.id || s.text}: ${k}`); for (const k of Object.keys(s.run || {})) assert.ok(RUN_RULES[k], `${s.id || s.text}: ${k}`);
    for (const t of s.triggers || []) { assert.ok(TRIGGER_ON.includes(t.on)); assert.ok(TRIGGER_DO.includes(t.do)); if (t.on === 'streak' || t.on === 'perfects') assert.ok(t.every > 0); } assert.ok(s.mods || s.triggers || s.run, 'does nothing: ' + s.id); assert.ok(s.text);
  }
  for (const p of PERKS) { assert.ok(p.flavor); assert.ok(p.crews.length && p.crews.every(c => CREWS[c])); if (p.pack) assert.ok(PACKS.some(x => x.id === p.pack)); }
  for (const k of Object.keys(CREWS)) assert.ok(PERKS.filter(p => p.crews.includes(k)).reduce((n, p) => n + p.max, 0) >= 7, `${k} is too small to build around`);
  for (const pack of PACKS) for (const p of PERKS.filter(x => x.pack === pack.id)) assert.ok(pack.text.includes(p.name), `${pack.name} does not mention ${p.name}`);
  for (const e of EVENTS) { assert.ok(e.choices.some(c => !c.cost && !c.need), e.id + ' can trap the player'); for (const c of e.choices) { assert.ok(Math.abs(c.outcomes.reduce((n, o) => n + o.p, 0) - 1) < 1e-9, e.id); for (const o of c.outcomes) { const x = o.fx?.perk; if (x?.[0] === ':') assert.ok(PERKS.some(p => p.id === x.slice(1))); } } }
});

test('4,000 maps: every stop can be reached, leads to the Hero, and nothing crosses', () => {
  const count = {}; for (let s = 0; s < 1000; s++) for (const [act, length] of [[1, 'full'], [2, 'full'], [3, 'full'], [1 + s % 3, 'quick']]) {
    const m = makeMap('s' + s, act, length), by = new Map(m.nodes.map(n => [n.id, n])), seen = new Set(), walk = m.nodes.filter(n => n.row === 0).map(n => n.id); while (walk.length) { const id = walk.pop(); if (seen.has(id)) continue; seen.add(id); const n = by.get(id); if (n.type !== 'boss') assert.ok(n.next.length, 'dead end'); for (const x of n.next) { assert.equal(by.get(x).row, n.row + 1); walk.push(x); } }
    assert.equal(seen.size, m.nodes.length, 'unreachable stop'); assert.ok(m.nodes.filter(n => n.row === 0).length >= 2); for (const t of ['gig', 'medley', 'elite', 'shop', 'rest', 'mystery', 'boss']) assert.ok(m.nodes.some(n => n.type === t), `act ${act} ${length} has no ${t}`);
    for (const n of m.nodes) { count[n.type] = (count[n.type] || 0) + 1; for (const k of n.next) assert.ok(!(n.type !== 'gig' && n.type === by.get(k).type), `two ${n.type} in a row`); }
    for (const a of m.nodes) for (const b of m.nodes) if (a.row === b.row && a.col < b.col && a.type !== 'boss') for (const x of a.next) for (const y of b.next) assert.ok(by.get(x).col <= by.get(y).col, 'paths cross');
  }
  const sum = Object.values(count).reduce((a, b) => a + b); console.log('stops:', Object.entries(count).map(([k, n]) => `${k} ${(n / sum * 100).toFixed(0)}%`).join('  '));
});

test('500 Heists with all kinds of players and libraries: no dead ends, and everything turns up', () => {
  const libs = [[1, 60], [3, 60], [40, 130], [820, 230], [5000, 20]], seen = { perks: new Set(), events: new Set(), wares: new Set(), lines: [], angles: new Set() }, r = rng(6), table = {}; let n = 0;
  for (const [size, runs] of libs) {
    const lib = makeLibrary(size, { analyzed: size % 2 ? 1 : .4, plain: size < 10 });
    for (let i = 0; i < runs; i++) {
      const skill = [.2, .4, .6, .8, .93][i % 5], g = newGame({ lib, skill, seed: size * 1000 + i }), h = g.profile.v.heist, heat = i % 3 ? 0 : r.int(0, 10); h.heat = 10; if (i % 2) { h.packs = PACKS.map(p => p.id); for (const u of UPGRADES_ALL) h.upgrades[u.id] = r.int(0, u.max); }
      warmUp(g, i % 4 ? 6 : 0); const x = playHeist(g, { heat, wit: r.pick([0, .5, 1]), length: i % 4 ? 'full' : 'quick', difficulty: r.pick(['easy', 'medium', 'medium', 'hard']), deep: i % 5 === 0, reload: i % 10 === 0, seen, onStep: v => { if (v.phase === 'offer') for (const s of v.offer.songs) { assert.ok(!s.card.missing); seen.angles.add(s.angle); } assert.ok(v.cover > 0 && v.cover <= v.coverMax, `cover ${v.cover}/${v.coverMax}`); assert.ok(v.swag >= 0 && v.rerolls >= 0); } }); n++;
      const t = table[heat ? 'heat 1-10' : 'heat 0'] ??= { runs: 0, won: 0, songs: 0 }; t.runs++; t.won += x.won; t.songs += x.songs; assert.ok(x.cash >= 0 && x.favours >= 0); assert.equal(g.heist.hub().hasRun, false);
    }
  }
  assert.equal(n, 500); for (const [k, t] of Object.entries(table)) console.log(`${k}: ${t.runs} runs, ${(t.won / t.runs * 100).toFixed(0)}% won, ${(t.songs / t.runs).toFixed(1)} songs each`);
  assert.deepEqual(PERKS.filter(p => !seen.perks.has(p.id)).map(p => p.id), [], 'perks nobody ever found'); assert.deepEqual(EVENTS.flatMap(e => e.choices.map((_, i) => `${e.id}.${i}`)).filter(x => !seen.events.has(x)), [], 'event choices nobody could take');
  assert.deepEqual(['perk', 'patch', 'rumour', 'tokens', 'laundry'].filter(x => !seen.wares.has(x)), []); assert.deepEqual(ANGLES.map(a => a.id).filter(x => !seen.angles.has(x)), [], 'song angles never offered');
});

test('win rate: rises with sense, falls with heat, and holds for every level of play', () => {
  const lib = makeLibrary(300, { analyzed: 1 }), rate = (skill, heat, wit, up, N = 40) => { let w = 0; for (let i = 0; i < N; i++) { const g = newGame({ lib, skill, seed: i + 1 }), h = g.profile.v.heist; h.heat = 10; if (up) { for (const u of UPGRADES) h.upgrades[u.id] = u.max; h.packs = PACKS.map(p => p.id); } warmUp(g); w += playHeist(g, { heat, wit }).won; } return w / N; };
  const mid = [.45, .6, .75], avg = (f) => mid.reduce((n, s) => n + f(s), 0) / 3, rows = { 'careless, heat 0': avg(s => rate(s, 0, 0)), 'sensible, heat 0': avg(s => rate(s, 0, 1)), 'upgraded, heat 5': avg(s => rate(s, 5, 1, true)), 'upgraded, heat 8': avg(s => rate(s, 8, 1, true)), 'upgraded, heat 10': avg(s => rate(s, 10, 1, true, 200)) }, low = rate(.25, 0, 1, false, 120), high = rate(.92, 0, 1, false, 120);
  console.log(Object.entries(rows).map(([k, x]) => `${k}: ${(x * 100).toFixed(0)}%`).join('  '), ` weak player ${(low * 100).toFixed(0)}%  strong player ${(high * 100).toFixed(0)}%`);
  const v = Object.values(rows); assert.ok(v[0] > .08 && v[0] < .4); assert.ok(v[1] > .22 && v[1] < .5); assert.ok(v[2] > v[4]); assert.ok(v[4] > .004 && v[4] < .3); assert.ok(low > .1 && high > .3 && high < .75);
});

test('from nothing to Heat 10: every upgrade, pack and heat level can be had', () => {
  const g = newGame({ lib: makeLibrary(500, { analyzed: 1 }), skill: .6, seed: 11 }); warmUp(g); const curve = []; let runs = 0, wins = 0, songs = 0;
  while (runs < 400) {
    const hub = g.heist.hub(); if (hub.heats.at(-1).beaten && [...hub.upgrades, ...hub.packs].every(u => u.done)) break; const buy = [...hub.packs, ...hub.upgrades].filter(u => u.can).sort((a, b) => a.cost - b.cost)[0]; if (buy) { assert.ok(g.heist.buyUpgrade(buy.id).ok); continue; }
    const top = hub.heats.filter(h => h.unlocked).at(-1).level, x = playHeist(g, { heat: top, wit: .85 }); runs++; wins += x.won; songs += x.songs; if (runs % 10 === 0) curve.push(`run ${runs}: heat ${top}, ${hub.upgrades.reduce((n, u) => n + u.level, 0) + hub.packs.filter(p => p.done).length} bought`);
  }
  const hub = g.heist.hub(); assert.ok(hub.heats.at(-1).beaten, `stuck at heat ${g.profile.v.heist.heat} after ${runs} runs`); assert.ok(hub.upgrades.every(u => u.done) && hub.packs.every(p => p.done)); console.log(`Heat 10 beaten after ${runs} runs (${wins} won, ${songs} songs). ${curve.join('; ')}`);
  assert.equal(g.heist.collection().filter(p => p.locked).length, 0); checkView(g.heist.hub()); checkView(g.heist.collection()); assert.equal(HEAT.length, 11);
});

test('the same seed gives the same run, and a different one does not', () => {
  const lib = makeLibrary(200, { analyzed: 1 }), look = (seed) => { const g = newGame({ lib, seed: 3 }), v = g.heist.start({ seed }), w = g.heist.choose(v.map.nodes.find(n => n.state === 'open').id); return JSON.stringify([v.map, v.hero.id, w.offer.songs.map(s => s.card.id)]); };
  assert.equal(look('abc'), look('abc')); assert.notEqual(look('abc'), look('abd'));
});

test('walking out, stale results, damaged runs and quitting', () => {
  const lib = makeLibrary(100, { analyzed: 1 }), g = newGame({ lib, skill: .7 }), h = g.heist; assert.throws(() => h.choose('x'), /not on tour/); let v = h.start({}); assert.throws(() => h.start({}), /already/); assert.throws(() => h.request(0)); v = h.choose(v.map.nodes.find(n => n.state === 'open').id);
  const a = h.request(0); assert.equal(a.context.noRestart, true); h.request(0); assert.equal(h.view().cover, v.cover); assert.ok(h.view().offer.warn); h.request(1); assert.equal(h.view().cover, v.cover - 8); // two free looks, then it costs
  const b = h.request(1); h.abandon(); assert.equal(h.view().phase, 'over'); assert.equal(h.view().over.won, false); h.close(); const o = g.play(b); assert.match(o.mode.lines[0], /ended/); assert.equal(h.view(), null); // a song finished after its run is over hurts nobody
  v = h.start({}); h.choose(v.map.nodes.find(n => n.state === 'open').id); g.profile.v.heist.run.map.nodes = null; g.profile.save(); const again = newGame({ lib, storage: g.storage }); assert.equal(again.heist.view(), null); assert.equal(again.heist.hub().hasRun, false); again.heist.start({}); assert.equal(again.heist.view().phase, 'map');
  const id = lib.songs[0].id; assert.ok(id); again.heist.choose(again.heist.view().map.nodes.find(n => n.state === 'open').id); const gone = again.heist.view().offer.songs.map(s => s.card.id); for (const x of gone) lib.songs.splice(lib.songs.findIndex(s => s.id === x), 1); lib.listeners.forEach(f => f()); assert.ok(again.heist.view().offer.songs.every(s => !s.card.missing), 'offers a deleted song');
});

/** A run that stands in front of its first boss. */
const atBoss = (seed = 4) => {
  const g = newGame({ lib: makeLibrary(100, { analyzed: 1 }), skill: .95, seed: 4 }), h = g.heist; warmUp(g); let v = h.start({ seed: 'boss' }), guard = 0; while (!(v.phase === 'offer' && v.offer.boss && !v.offer.boss.guard) && guard++ < 60) { g.profile.v.heist.run.cover = 100; if (v.phase === 'map') v = h.choose(v.map.nodes.find(n => n.state === 'open').id); else if (v.phase === 'offer') { g.play(h.request(0), { result: { failed: false, percent: 99 } }); v = h.view(); } else if (v.phase === 'reward') v = h.take(null); else if (v.phase === 'shop') v = h.leave(); else if (v.phase === 'rest') v = h.rest('case'); else if (v.phase === 'event') v = h.decide(v.event.choices.findLast(c => c.can).index); else v = h.next(); }
  return { g, h, v, end: (winner, rq = h.request(0)) => g.profile.recordResult({ request: rq, meta: g.lib.songs[0], results: [{ hits: 300, misses: 10, total: 310, percent: 96.8, stars: 5, score: 40000 }], winner: { mode: 'battle', winner } }) };
};
test('a boss is won, and the next act opens and is harder', () => {
  const { h, v: at, end } = atBoss(); assert.ok(at.offer.stakes.final); assert.match(at.offer.stakes.text, /tour is over/); const rq = h.request(0), skill = rq.rival.skill, cover = h.view().cover; assert.equal(rq.mode, 'battle'); assert.equal(rq.rival.boss.skill, skill); assert.equal(h.final(rq), true); end(0, rq);
  let v = h.view(); assert.equal(v.phase, 'reward'); assert.equal(v.reward.kind, 'boss'); assert.ok(v.cover >= cover); v = h.take(v.reward.picks[0].id); assert.equal(v.act, 2); assert.equal(v.phase, 'map'); assert.equal(h.final(rq), false); assert.equal(h.walkOut(rq), false, 'an old request ends nothing');
  for (const k of ['edge', 'hit']) assert.ok(ACTS[0][k] < ACTS[1][k] && ACTS[1][k] < ACTS[2][k], k); assert.ok(ACTS[0].slack > ACTS[1].slack && ACTS[1].slack > ACTS[2].slack);
});
test('a boss is lost, and so is the Heist: with full Cover, with Forged Papers, and by walking out', () => {
  for (const papers of [false, true]) { const { g, h, end } = atBoss(); g.profile.v.heist.run.papers = papers; const o = end(1), v = h.view(); assert.equal(o.headline, 'The Band Split Up'); assert.equal(v.phase, 'over'); assert.equal(v.over.won, false); assert.equal(v.over.quit, false); assert.match(v.over.text, /second go/); assert.equal(o.mode.cover, 0); assert.ok(o.mode.lines.some(l => /ends here/.test(l))); checkView(v); h.close(); assert.equal(h.view(), null); h.start({}); assert.equal(h.view().act, 1); }
  const { h, end } = atBoss(), rq = h.request(0); assert.equal(h.walkOut(rq), true); assert.equal(h.view().phase, 'over'); assert.match(h.view().over.text, /walked out/); assert.equal(h.walkOut(rq), false); h.close(); assert.match(end(0, rq).mode.lines[0], /ended/);
});
test('a riff that is lost costs Cover and nothing else, and more in every act', () => {
  const cost = [1, 2, 3].map(act => { const g = newGame({ lib: makeLibrary(100, { analyzed: 1 }), skill: .7, seed: 6 }), h = g.heist; warmUp(g); let v = h.start({ seed: 'riff' }); g.profile.v.heist.run.act = act; v = h.choose(v.map.nodes.find(n => n.state === 'open').id); assert.equal(v.offer.stakes.final, false); const rq = h.request(0); assert.equal(h.final(rq), false); assert.equal(h.walkOut(rq), false); g.play(rq, { result: { failed: true, percent: 30 } }); const w = h.view(); assert.equal(w.phase, 'map'); return v.cover - w.cover; });
  assert.ok(cost[0] > 0 && cost[0] < cost[1] && cost[1] < cost[2], String(cost));
});

test('the picks after a song always hold something for the crew you are building', () => {
  let with2 = 0; for (let i = 0; i < 40; i++) {
    const g = newGame({ lib: makeLibrary(40), skill: .8, seed: 900 + i }); g.heist.start({ difficulty: 'medium' }); const r = g.heist.run, crew = Object.keys(CREWS)[i % 8], own = PERKS.filter(p => p.crews[0] === crew && !p.pack && p.rarity !== 'cursed').slice(0, 2);
    r.perks = own.map(p => ({ id: p.id, n: 1 })); r.rerolls = 9; r.node = { id: `x${i}`, type: 'gig', reward: { kind: 'gig', min: null, rolls: 0, n: 3, picks: [] } }; r.phase = 'reward';
    for (let k = 0; k < 9; k++) { const v = g.heist.rerollPerks(), ids = v.reward.picks.map(p => p.id); assert.equal(new Set(ids).size, 3); assert.ok(v.reward.picks.some(p => p.crews.some(c => c.have >= 2)), `${crew}: ${ids}`); with2++; }
  } assert.equal(with2, 360);
});

test('a second copy says what it makes of the first', () => {
  for (const p of PERKS.filter(x => x.max > 1)) { const c = perkCard(p.id, [{ id: p.id, n: 1 }]); assert.ok(c.upgrade.from && c.upgrade.to && c.upgrade.from !== c.upgrade.to, `${p.id}: ${JSON.stringify(c.upgrade)}`); assert.equal(perkCard(p.id, [{ id: p.id, n: p.max }]).upgrade, null); assert.equal(perkCard(p.id).upgrade, null); }
});
