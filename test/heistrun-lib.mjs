// Shared by the heistrun*.test.mjs files: a player with a clock and a save, songs that cost milliseconds, and somebody who plays whole runs through the public API.
import { rng, hash } from '../src/core/rng.js';
import { settings } from '../src/core/settings.js';
import { Profile } from '../src/modes/profile.js';
import { SaveStore, memoryStorage } from '../src/modes/storage.js';
import { GameSession, Rival } from '../src/game/index.js';
import { attach } from '../src/modes/attach.js';
import { helpRaidBot } from '../src/dungeon/raid/index.js';
import { asDrop, rollItem } from '../src/dungeon/armoury/index.js';
import { Run, launch, dungeonOf, GHOST_ID } from '../src/dungeon/run/index.js';
import { grudgeFoeId } from '../src/dungeon/run/cast.js';
import { prepareSong } from '../src/dungeon/sim/play.js';
import { makeLibrary, perform, checkView } from './modes-lib.mjs';
import { song } from './raid-lib.mjs';
export { makeLibrary, checkView, memoryStorage };

/** A dozen charts are enough for any library: which one a song gets is a matter of its id. */
const CHARTS = new Map();
export function chartFor(id) { const k = hash(id) % 14; if (!CHARTS.has(k)) CHARTS.set(k, song(`run${k}`, { bpm: 74 + k * 8, duration: k === 13 ? 40 : 95 + k * 7, sections: k === 13 ? 2 : 5 + k % 5 })); return { ...CHARTS.get(k), songId: id }; }

export function newRunGame({ lib, seed = 1, skill = .8, storage = memoryStorage(), clock = { t: new Date(2026, 11, 24, 12).getTime() }, r = rng(hash('runner' + seed)), tab, charts = true } = {}) {
  const fresh = !storage.size, open = (key) => new SaveStore({ key, local: storage, backup: null }), profile = new Profile({ store: new SaveStore({ local: storage, backup: null }), now: () => clock.t }); if (charts) lib.getChart ??= async (id) => { const m = lib.songs.find(s => s.id === id); return m?.analyzed && !m.lost ? (lib.chartOf || chartFor)(id) : null; };
  if (fresh) profile.save(); const run = new Run({ profile, library: lib, open, tab: tab ?? `tab${r.int(0, 1e9)}` }); return { lib, storage, clock, profile, run, skill, r, seed, open, songs: 0 };
}
/** Close the tab and open it again: same storage, everything else brand new. */
export function reopen(g, { same = false } = {}) { g.profile.flush?.(); return Object.assign(g, newRunGame({ lib: g.lib, seed: g.seed, skill: g.skill, storage: g.storage, clock: g.clock, r: g.r, tab: same ? g.run.tab : undefined })); }

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** What a raid would have said, in a millisecond. Losses grow with act and Heat and shrink with skill; everything in it has the real shape. */
export function stubRaid(g, request, { force = {} } = {}) {
  const spec = request.raid, r = g.r, m = g.lib.songs.find(s => s.id === request.songId), chart = m?.analyzed || force.dungeon ? chartFor(request.songId) : null, d = chart && force.dungeon !== false && r() < .25 ? dungeonOf(chart, spec) : null, skill = clamp(g.skill + r.range(-.08, .08)), percent = clamp(55 + skill * 44 + r.range(-3, 2), 0, 100);
  const nRooms = d ? d.rooms.length : 8, foes = d ? d.rooms.flatMap(x => x.foes).map(x => x.split('+')[0]) : ['bouncer', 'steward', 'photographer', 'bouncer', 'headsec'].slice(0, 3 + (spec.node !== 'gig')), hot = 1 + spec.heat * .045 + (spec.act - 1) * .28 + (spec.encore || 0) * .22, hits = Math.round(r.range(2, 9) * (1.55 - skill) * hot * (spec.node === 'boss' ? 1.7 : spec.node === 'elite' ? 1.35 : 1)), taken = []; let cover = spec.cover;
  for (const c of spec.cast) if (c.type === 'grudge' && c.who.kind !== 'hero') foes.push(grudgeFoeId(c.who)); else if (c.type === 'ghost') foes.push(GHOST_ID);
  for (let i = 0; i < hits && cover > 0; i++) { const id = foes.length ? r.pick(foes) : 'room', n = Math.round(r.range(2, 6) * hot * 10) / 10, amount = Math.min(n, cover); cover = Math.round((cover - amount) * 10) / 10; taken.push({ by: `${id}: Claw`, id, amount, t: Math.round((8 + i / hits * 90) * 10) / 10 }); }
  if (force.busted) { while (cover > 0) { const amount = Math.min(9, cover); cover = Math.round((cover - amount) * 10) / 10; taken.push({ by: `${force.killer || foes[0] || 'bouncer'}: Slam`, id: force.killer || foes[0] || 'bouncer', amount, t: 97 }); } } else if (force.busted === false && cover <= 0) cover = 3;
  const busted = cover <= 0; if (!busted) cover = Math.min(spec.coverMax, cover + r.int(0, 9)); const down = !busted && (force.down ?? r() < .55 + skill * .45), boss = spec.hero && (spec.node === 'boss' || spec.node === 'elite') ? { id: spec.hero.split('+')[0], down } : null, drops = []; for (let i = r.int(0, 2); i > 0; i--) drops.push(asDrop(rollItem({ r, items: spec.items, tier: r.int(0, 2), act: spec.act, luck: spec.luck, difficulty: spec.difficulty, open: spec.open })));
  if (r() < .1) drops.push(asDrop(rollItem({ r, items: spec.items, tier: 3, act: spec.act, difficulty: spec.difficulty, open: spec.open, kinds: ['relic'] }))); const alive = busted ? Math.floor(foes.length / 2) : foes.length, kills = foes.slice(0, alive).filter(() => force.kills ?? r() < .93).map((id, i) => ({ id, name: id, kind: id === 'headsec' || id === GHOST_ID || id.startsWith('grudge_') ? 'elite' : 'foe', t: 10 + i * 9, by: 'note' })), rooms = Array.from({ length: busted ? Math.ceil(nRooms / 2) : nRooms }, (_, i) => ({ type: d ? d.rooms[i].type : ['corridor', 'ambush', 'vault', 'trap', 'corridor', 'breather', 'ambush', 'showdown'][i % 8], notes: 40, accuracy: Math.round(clamp(percent + r.range(-9, 6), 0, 100) * 10) / 10, perfect: 50, dealt: r.int(100, 900), cover: spec.cover, cleared: true, clean: r() < skill * .5, sec: 14 }));
  for (const it of spec.items) if (it.kind === 'relic' && it.id === 'collector') it.mem = { n: (it.mem?.n || 0) + kills.length };
  const deals = r() < .06 ? [r.pick(['blood_ink', 'loud_name', 'bad_medicine', 'glass_grip', 'loan', 'dead_mans_solo'])].filter(x => !spec.deals.includes(x)) : [], swag = Math.max(-spec.swag, busted ? r.int(0, 10) : r.int(-10, 55));
  return { raid: { cleared: !busted && (!boss || down), busted, walked: false, coverLeft: cover, coverMax: spec.coverMax, alarm: 1, kills, drops: busted ? [] : drops, swag, purse: spec.swag + swag, clean: rooms.map((x, i) => x.clean ? i : -1).filter(i => i >= 0), rooms, damageDealt: 4000, damageTaken: taken, deals, spentDeals: [], boss, killer: busted ? taken.at(-1) || null : null, ghost: { accuracy: Math.round(percent * 10) / 10, perfect: 60, dps: 40, rooms: rooms.map(x => [x.type, x.accuracy, x.perfect]), runes: [0, 1, 2, 3, 4].map(l => spec.items.find(i => i.kind === 'rune' && i.lane === l)?.id || null), difficulty: spec.difficulty, songId: request.songId } },
    tally: { parries: r.int(0, 25), reactions: { [r.pick(['shatter', 'superconduct', 'plague_fire'])]: r.int(0, 9) }, vaults: r.int(0, 1), doors: r.int(0, 3), bossLeft: down ? 0 : r.range(.05, .6) }, percent };
}
/** Play a request with a stubbed raid and hand the result in through the profile, like the app does. */
export function playStub(g, request, o = {}) {
  const x = stubRaid(g, request, o), raw = { ...perform(g.lib, request, .7, g.r), percent: x.percent, failed: x.raid.busted, raid: x.raid }; if (!g.run.began({ request, raid: null, tally: x.tally })) throw new Error('the run did not notice that the song began'); const meta = g.lib.songs.find(s => s.id === request.songId);
  const out = g.profile.recordResult({ request, meta, chart: { duration: 120, phrases: [], sections: [{ t: 0, end: 60, kind: 'verse' }, { t: 60, end: 120, kind: 'chorus' }] }, results: [raw], failed: raw.failed, winner: null }); g.clock.t += 200e3; g.songs++; return { out, raid: x.raid, raw };
}
/** Play a request for real: chart, session, raid and a bot with a skill. The run gets its result the way it does in the app. */
export function playReal(g, request, { skill = g.skill, choose = 'sensible', hz = 60, strict = true } = {}) {
  for (const c of request.clips || [request]) g.lib.analyze(c.songId); const chart = prepareSong({ chart: g.lib.chartOf || chartFor }, request), session = new GameSession({ chart, difficulty: request.difficulty, modifiers: request.modifiers, loadout: request.loadout, seed: request.seed, tuning: request.tuning, perks: request.perks, mode: 'heist', assist: request.assist }); attach(session, request);
  let failed = false; session.on('fail', () => { failed = true; }); const raid = launch({ run: g.run, request, session, chart, strict }), bot = helpRaidBot(new Rival({ session, skill, seed: request.seed }), raid, { choose, seed: request.seed }); if (session.raid !== raid) throw new Error('the highway cannot find the raid'); g.onRaid?.(raid); for (let t = -2; t < chart.duration + 3 && !failed; t += 1 / hz) { bot.update(t); session.update(t); raid.update(t); }
  const results = [session.finish()], meta = g.lib.songs.find(s => s.id === request.songId), out = g.profile.recordResult({ request, meta, chart, results, failed, winner: null }); g.clock.t += chart.duration * 1000 + 45e3; g.songs++; return { out, raid, raw: results[0], failed };
}

/**
 * Plays one run to its end through the public API only. `wit` 0 clicks at random, 1 plays sensibly. Throws on any dead end.
 * hooks: onStep(view), play(g, request) → result, reload: reopen the tab at every step, encores: how often to stay on stage.
 */
export function playRun(g, { start = {}, daily = false, wit = 1, play = playStub, reload = false, deep = false, onStep, seen, encores = 1, walk = 0, crash = 0, sign = .4 } = {}) {
  let v = daily ? g.run.startDaily(start) : g.run.start(start), steps = 0, songs = 0, stays = 0; const r = g.r, smart = () => r() < wit, slot = v.slot;
  while (v.phase !== 'over') {
    if (++steps > 900) throw new Error('run never ends: ' + v.phase); if (deep) checkView(v, v.phase); onStep?.(v, g); const R = g.run;
    if (reload) { const was = JSON.stringify(v); reopen(g); g.run.open(slot); const w = JSON.stringify(g.run.view()); if (w !== was) throw new Error(`run changed after a reload in ${v.phase}\n${diff(JSON.parse(was), JSON.parse(w))}`); v = g.run.view(); }
    const H = g.run, low = v.cover < v.coverMax * .45;
    if (v.canArrange && r() < .15) v = tinker(g, v);
    if (v.phase === 'plan') { if (v.plan.choices.length !== 3) throw new Error('a plan needs three choices'); const c = r.pick(v.plan.choices); seen?.plans?.add(c.id); v = H.choosePlan(c.index); }
    else if (v.phase === 'map') {
      const open = v.map.nodes.filter(n => n.state === 'open'); if (!open.length) throw new Error('nowhere to go'); let n = r.pick(open);
      if (smart()) n = open.map(n => ({ n, s: { gig: 2, medley: 2.2, elite: low ? -2 : 3, shop: v.swag > 80 ? 3 : 0, rest: low ? 6 : 1.5, mystery: 2.5, boss: 9 }[n.type] + r() })).sort((a, b) => b.s - a.s)[0].n; if (n.mark) seen?.marks?.add(n.mark.type); v = H.choose(n.id);
    } else if (v.phase === 'offer') {
      const o = v.offer; if (!o.songs.length) throw new Error('no songs on the table'); if (o.canReroll && r() < .1) { v = H.rerollSongs(); continue; }
      const i = smart() ? [...o.songs].sort((a, b) => ({ quick: 3, soft: 2, slow: 3, accomplice: 4 }[b.angle] || 1) * low - ({ quick: 3, soft: 2, slow: 3, accomplice: 4 }[a.angle] || 1) * low + (b.pay.hi - a.pay.hi) * (low ? .01 : 1))[0].index : r.pick(o.songs).index, rq = H.request(i, { sign: r() < sign });
      if (r() < .04) { v = H.cancel(); continue; }   // it would not load
      if (r() < walk) { H.began({ request: rq, raid: null, tally: null }); g.lib.analyze(rq.songId); v = H.walkOut(); seen && (seen.walks = (seen.walks || 0) + 1); continue; } if (r() < crash) { H.began({ request: rq, raid: null, tally: null }); reopen(g); g.run.open(slot); v = g.run.view(); seen && (seen.crashes = (seen.crashes || 0) + 1); continue; }
      const res = play(g, rq); songs++; if (deep) checkView({ cash: res.out.cash, mode: res.out.mode, headline: res.out.headline }, 'outcome'); seen?.results?.push(res); v = g.run.view();
    } else if (v.phase === 'reward') { const w = v.reward; if (!w.picks.length) throw new Error('nothing to pick from'); if (w.reroll.can && r() < .1) { v = H.rerollPerks(); continue; } const best = [...w.picks].sort((a, b) => rate(b) - rate(a))[0]; for (const p of w.picks) seen?.cards?.add(`${p.kind}:${p.cardId}`); v = H.take(r() < .05 ? null : smart() ? best.id : r.pick(w.picks).id); }
    else if (v.phase === 'shop') {
      if (v.shop.fuse.some(f => f.can) && r() < .7) { v = H.fuse(v.shop.fuse.find(f => f.can).uid); continue; } if (v.shop.sell.length && r() < .2) { v = H.sell(r.pick(v.shop.sell).uid); continue; } const can = v.shop.items.filter(i => i.can), pick = can.find(i => i.id === 'patch' && low) || can.filter(i => i.card).sort((a, b) => rate(b.card) - rate(a.card))[0] || (r() < .4 ? can[0] : null);
      v = pick && r() < .85 ? H.buy(pick.id) : v.shop.reroll.can && r() < .1 ? H.rerollShop() : H.leave();
    } else if (v.phase === 'rest') { const o = v.rest.options.filter(x => x.can), c = smart() ? v.cover < v.coverMax * .65 ? o.find(x => x.id === 'lieLow') : o.find(x => x.id === 'fuse') || o.find(x => x.id === 'solder') || o.find(x => x.id === 'rehearse') : r.pick(o); seen?.rests?.add(c.id); v = H.rest(c.id, c.items ? r.pick(c.items).uid : undefined); }
    else if (v.phase === 'event') { const c = v.event.choices.filter(x => x.can); if (!c.length) throw new Error('no choice in ' + v.event.id); const k = r.pick(c); v = H.decide(k.index); if (v.phase === 'result') seen?.events?.add(`${H.run.node.event}.${H.run.node.result.choice}.${H.run.node.result.outcome}`); }
    else if (v.phase === 'result') v = H.next(); else if (v.phase === 'encore') v = stays++ < encores ? H.goOn() : H.bank(); else throw new Error('unknown phase ' + v.phase);
  }
  if (deep) checkView(v, 'over'); const over = v.over, out = { over, won: over.won, act: v.act, songs, steps, score: over.score, swag: v.swag, earned: over.totals.swag, spent: over.totals.spent, perks: v.perks.length, items: g.run.run.items.length, relics: g.run.run.items.filter(i => i.kind === 'relic').length, cover: v.cover, view: v }; g.run.close(); if (g.run.v.runs[slot]) throw new Error('a closed run is still there'); return out;
}
const RANK = { cursed: 1, common: 1, uncommon: 2, rare: 3.4, legendary: 5 }, rate = (c) => (RANK[c.rarity] || 1) + (c.kind === 'relic' ? 1.5 : 0) + ({ fuse: 1.6, fit: 1.4, add: .6, replace: 0, keep: -3 }[c.fit?.action] || 0) + (c.fit?.lines || []).filter(l => /^(Enables|Completes)/.test(l)).length;
/** Moves something on the guitar, any legal thing. Refusals are part of the game. */
function tinker(g, v) { const all = [...v.gear.case, ...v.gear.on]; if (!all.length) return v; const it = g.r.pick(all); try { return g.run.arrange(it.uid, g.r() < .25 ? null : it.slot || !v.gear.on.includes(it) && it.kind === 'part' ? true : g.r.int(0, v.gear.frets5 - 1)); } catch (e) { if (!/case|fret|bolted/.test(e.message)) throw e; return g.run.view(); } }
/** First few places where two JSON values differ. */
export function diff(a, b, path = '', out = []) { if (out.length > 5) return out.join('\n'); if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], `${path}.${k}`, out); } else if (a !== b) out.push(`${path}: ${JSON.stringify(a)?.slice(0, 120)} / ${JSON.stringify(b)?.slice(0, 120)}`); return out.join('\n'); }
export { settings, grudgeFoeId };
