
import { FEW } from '../../modes/heist/songbook.js';
import { settings } from '../../core/settings.js';
import { DIFFICULTIES } from '../../core/types.js';
import { money, num, plural, when } from '../../modes/text.js';
import { NODE } from './map.js';
import { ANGLE } from '../../modes/heist/offers.js';
import { crewView } from '../../modes/heist/perks.js';
import { DEAL } from '../raid/deals.js';
import { allFoes } from '../raid/foes.js';
import { CLASS, RARITIES, collection, itemCard, upgrade, variantOf } from '../armoury/index.js';
import { HEAT, HEAT_FOOTNOTE, NIGHTS, heatView, heroTraits, parOf, furyUp } from './heat.js';
import { LENGTHS, They, actOf, heroOf, lastLeg, legOf, legsOf } from './acts.js';
import { STOPS } from './stops.js';
import { foeDef } from '../raid/foes.js';
import { TUNE } from '../raid/tuning.js';
import { PLAN } from './plans.js';
import { PERKS, PERK, perkCard, perkText, perkText2 } from './perks.js';
import { EVENT } from './events.js';
import { RAID_BOON, termPay, termView } from './boons.js';
import { fitted, fullName, gearView, isGear, itemName, itemText, level, pairs, scrapOf, spares, CASE } from './gear.js';
import { cardView } from './loot.js';
import { UNSCOUTED, songPay } from './economy.js';
import { grudgeView } from './grudges.js';
import { traitView } from './traits.js';
import { PACKS, UPGRADES, metaRules } from './favours.js';
import { CRATE_COST, classViews, crateViews } from './unlocks.js';
import { dailyView } from './daily.js';
/**
 * View-models: plain JSON with finished sentences, one function per screen. They read the Run and change nothing.
 * The shapes are written down in types.js.
 */
const STOP = { gig: 'One riff. Beat the score and pick from the loot.', medley: 'Three riffs in a row, one score for all of them. Better loot.', elite: 'A guard who owns the place. Put them down for a relic or something rare.', shop: 'Buy, sell, solder. No receipts.', rest: 'Rest, or work on the guitar. One of the two.', mystery: 'Could be anything.', boss: 'A whole song, and no way around it.' };
const pct = (x) => `${Math.round(x * 100)}%`, cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
const partCard = (it) => itemCard(it), ago = (at, now) => when(at, now);
const crewsOf = (perks) => crewView(perks).map(c => ({ ...c, bonuses: c.bonuses.map(b => ({ ...b, text: perkText2(c.id, b.at) })) }));
export const perkList = (R) => PERKS.map(p => ({ ...perkCard(p.id), found: R.m.found.includes(p.id), locked: !!p.pack && !R.m.packs.includes(p.pack), lockText: p.pack && !R.m.packs.includes(p.pack) ? `Buy "${PACKS.find(x => x.id === p.pack).name}"` : null }));
export function albumView(R) {
  const { seen } = R.v, r = new Set(seen.filter(s => s.startsWith('r:')).map(s => s.slice(2))), foes = allFoes().filter(f => f.kind !== 'minion' && !f.grudge && f.id !== 'your_ghost' && !f.untouchable);
  return [...collection([...seen, ...r]), { id: 'foes', name: 'People you have met', items: foes.map(f => ({ id: f.id, name: f.name, title: f.title || '', text: f.text || '', counter: f.counter || '', flavor: f.flavor || '', icon: f.icon || null, kind: f.kind, known: seen.includes('f:' + f.id) })) }];
}
const row = (x, i) => ({ ...x, place: i + 1, scoreText: num(x.score), text: `${x.won ? x.encores ? `Got away, ${plural(x.encores, 'encore')}` : 'Got away' : `Busted in act ${x.act}`}${x.className ? ` as ${x.className}` : ''}, Heat ${x.heat}, ${plural(x.songs, 'song')}` });
function ghostView(g, now) { return { id: g.id, name: g.name, villain: CLASS[g.classId]?.name || '', variant: CLASS[g.classId] ? variantOf(CLASS[g.classId], g.variant).name : '', act: g.act, heat: g.heat, percent: Math.round(g.percent), curve: g.curve, since: when(g.at, now), gear: (g.gear || []).map(itemCard).filter(Boolean), text: `Fell in act ${g.act}${g.cause ? ` during "${g.cause}"` : ''}. It plays the way you played that night, room by room. Beat it and its best piece is yours.` }; }

/** Foes are sized to the person, and the person should know it. */
const parView = (R, difficulty) => { const x = Math.round(parOf(R.profile.v.history, difficulty) * 100), known = R.profile.v.history.some(h => h.difficulty === difficulty); return { percent: x, known, text: known ? `You usually hit ${x}% on ${cap(difficulty)}. The city knows, and has sent people to match. Play better than usual and they are in trouble.` : `Nobody here has heard you play on ${cap(difficulty)} yet. They will adjust.` }; };

export function hubView(R) {
  const { v, m, now } = R, main = v.runs.main, day = v.runs.daily, top = v.heat, brief = (r) => r ? { slot: r.slot, act: r.act, actName: actOf(r).name, cover: r.cover, coverMax: withRun(R, r, () => R._coverMax(r)), heat: r.heat, songs: r.songs.length, difficulty: r.difficulty, swag: r.swag, over: r.phase === 'over', playing: r.phase === 'playing', villain: CLASS[r.classId].name, variant: variantOf(CLASS[r.classId], r.variant).name, classId: r.classId, length: r.length, won: r.won, startedText: when(r.started, now) } : null;
  return {
    hasRun: !!main, run: brief(main), dailyRun: brief(day), canStart: R.pool.size > 0, empty: R.pool.size ? null : R.pool.total ? 'songs' : 'library', songs: { on: R.pool.size, total: R.pool.total, only: !!m.songs.only, few: R.pool.size < FEW }, text: R.pool.size ? 'Rob the city one song at a time. Lose all your Cover and the run is over.' : R.pool.total ? 'Every song is switched off for Heists. Switch some on first.' : 'You need at least one song to plan a Heist.', notice: R.notice || null,
    classes: classViews(v, settings.v.lastDifficulty || 'medium'), lengths: LENGTHS, last: v.last || { classId: 'vane', variant: null, heat: 0, length: 'full' }, heats: heatView(top, v.beaten), heatTop: top, heatNote: HEAT_FOOTNOTE, form: Object.fromEntries(DIFFICULTIES.map(d => [d, parView(R, d)])),
    favours: m.favours, favoursText: plural(m.favours, 'favour'), upgrades: UPGRADES.map(u => { const n = m.upgrades[u.id] || 0, full = n >= u.max; return { id: u.id, name: u.name, text: u.text, level: n, max: u.max, cost: full ? null : u.cost[n], can: !full && m.favours >= u.cost[n], done: full }; }),
    packs: [...PACKS.map(p => { const own = m.packs.includes(p.id); return { id: p.id, name: p.name, text: p.text, level: own ? 1 : 0, max: 1, cost: own ? null : p.cost, can: !own && m.favours >= p.cost, done: own }; }), ...crateViews(v, m.favours).map(c => ({ id: c.id, name: c.name, text: `${c.text} ${c.open ? '' : `Or for free: ${c.deed.toLowerCase()} (${c.have} of ${c.of}).`}`.trim(), level: c.open ? 1 : 0, max: 1, cost: c.cost, can: c.can, done: c.open, crate: true }))], crates: crateViews(v, m.favours), crateCost: CRATE_COST,
    grudges: v.grudges.map(g => grudgeView(g, { partCard, now, ago })), ghost: v.ghost ? ghostView(v.ghost, now) : null, daily: dailyView(v, now), records: v.boards.main.map(row), encoreRecords: v.boards.encore.map(row), fresh: v.fresh.slice(),
    stats: { runs: m.runs, wins: m.wins, found: m.found.length, perks: PERKS.length, bosses: m.bosses, kills: v.stats.kills || 0, parries: v.stats.parries || 0, reactions: v.stats.reactions || 0, clean: v.stats.clean || 0, deaths: v.stats.deaths || 0, grudges: v.stats.grudges || 0, heat: v.stats.heat || 0, encore: v.stats.encore || 0 },
  };
}
/** The Run's helpers look at the run on the table; for a moment that is this one. */
function withRun(R, r, fn) { const was = R.slot; R.slot = r.slot; try { return fn(); } finally { R.slot = was; } }

export function runView(R) {
  const { run: r, v, now } = R, a = actOf(r), leg = legOf(r), max = R._coverMax(r), h = heroOf(r.hero), hg = R._heroGrudge(), n = r.node, soft = R._soft(), c = CLASS[r.classId], crews = crewsOf(r.perks);
  const base = {
    id: r.id, slot: r.slot, seed: r.seed, phase: r.phase, act: r.act, acts: legsOf(r.length).length, actName: a.name, actText: a.text, length: r.length, encore: leg.encore || 0, won: r.won,
    hero: { id: h.id, name: h.name, title: h.title, text: h.text, they: h.they, them: h.them, fight: foeDef(h.id)?.text || '', counter: foeDef(h.id)?.counter || '', hint: hintOf(h.id), taunt: hg ? hg.line : h.taunt, skill: null, soft, softText: soft ? `Starts with ${pct(soft)} less health` : '', traits: [...new Set([...heroTraits(r.seed, r.act, r.heat)])].map(traitView), grudge: hg ? grudgeView(hg, { partCard, now, ago }) : null },
    villain: { id: c.id, name: c.name, variant: variantOf(c, r.variant).name }, cover: r.cover, coverMax: max, swag: r.swag, rerolls: r.rerolls, alarm: r.alarm, heat: r.heat, heatName: HEAT[r.heat].name, heatRules: HEAT.slice(1, r.heat + 1).map(x => x.text), difficulty: r.difficulty, form: parView(R, r.difficulty), songs: r.songs.length, score: r.score, scoreText: num(r.score), papers: r.papers, alibi: r.freeFails > 0,
    perks: r.perks.map(p => ({ ...perkCard(p.id, r.perks), owned: p.n })), crews, boons: [...r.raidBoons.map(b => ({ name: RAID_BOON[b.id].name, text: RAID_BOON[b.id].text, songs: b.songs, day: b.songs > 900 })), ...r.boons.map(b => ({ name: b.name, text: b.text, songs: b.songs }))], deals: r.deals.map(id => ({ id, name: DEAL[id].name, text: DEAL[id].text, spent: r.spentDeals.includes(id) })),
    effects: [...crews.flatMap(x => x.bonuses.filter(b => b.on).map(b => `${x.name}: ${b.text}`)), ...r.perks.map(p => `${PERK[p.id].name}${p.n > 1 ? ` ×${p.n}` : ''}: ${perkText(p.id)}`)], gear: gearView(r, { fee: r.phase === 'shop' ? (it) => R._fee(it) : null }), canArrange: r.phase !== 'playing' && r.phase !== 'over', map: mapView(R), toast: r.toast, daily: r.slot === 'daily' ? { day: r.day } : null,
    warnings: warnings(r, max),
  };
  const fill = { plan: () => ({ plan: planView(R) }), offer: () => ({ offer: offerView(R) }), playing: () => ({ playing: { songId: r.live?.songId, title: R.pool.meta(r.live?.songId)?.title || 'A song', text: 'You are in the middle of a job.' } }), reward: () => ({ reward: rewardView(R) }), shop: () => ({ shop: shopView(R) }), rest: () => ({ rest: restView(R) }), event: () => { const e = EVENT[n.event]; return { event: { id: e.id, name: e.name, art: e.art, text: e.text, choices: e.choices.map((x, index) => { const why = R._can(x); return { index, text: x.text, hint: x.hint, cost: x.cost?.swag, can: !why, why }; }) } }; },
    result: () => ({ result: { title: n.result.title, text: n.result.text, lines: n.result.lines, pick: !!n.result.pick } }), encore: () => ({ encore: encoreView(R) }), over: () => ({ over: { ...r.over, cashText: money(r.over.cash), scoreText: num(r.over.score) } }) };
  return { ...base, ...(fill[r.phase]?.() || {}) };
}
function warnings(r, max) {
  const out = []; if (r.cover <= max * .25) out.push('Your Cover is thin. A hideout or the Fence would help.'); if (r.alarm > 0) out.push(`The next song starts with ${r.alarm} Alarm${r.heat ? ' on top' : ''}.`); if (r.alarm < 0) out.push(`The next song starts with ${-r.alarm} less Alarm.`); if (r.pending.n) out.push(`The next song comes with ${r.pending.n === 1 ? 'a Contract' : `${r.pending.n} Contracts`}.`); if (spares(r.items).length >= CASE) out.push('The case is full. The next spare part sells the cheapest one.'); if (pairs(r.items).length) out.push('You have two of a kind. They can be fused.'); return out;
}
function planView(R) { const { run: r, v } = R; return { title: 'The Plan', text: 'Before the first song, one thing. Safe, handy, or stupid.', choices: r.node.plans.map((id, index) => ({ index, id, kind: PLAN[id].kind, name: PLAN[id].name, text: PLAN[id].text })), grudges: r.slot === 'daily' ? [] : v.grudges.map(g => ({ name: g.name, act: g.act, level: g.level })) }; }

const PLACE = { intro: 'intros', verse: 'verses', build: 'build-ups', drop: 'drops', chorus: 'choruses', breakdown: 'breakdowns', solo: 'solos', outro: 'outros' };
/** Where somebody is weak, in as few words as fit on their poster. The joke about it stands with the bio. */
export const hintOf = (id) => { const l = (foeDef(id)?.weak || []).map(k => PLACE[k] || k); if (!l.length) return ''; const t = l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]; return `${t[0].toUpperCase()}${t.slice(1)}: ${Math.round((TUNE.duel.weak - 1) * 100)}% more damage`; };
const poster = (id) => { const h = heroOf(id); return { id: h.id, name: h.name, title: h.title }; };
function mapView(R) {
  const r = R.run, peek = r.reveal || metaRules(r.slot === 'daily' ? {} : R.m.upgrades).reveal, open = new Set(r.phase === 'map' ? R._next() : []), ahead = R._ahead(), h = heroOf(r.hero);
  return { rows: r.map.rows, cols: r.map.cols, nodes: r.map.nodes.map(n => { const g = R._markAt(n.id), mark = g ? g.type === 'ghost' ? { type: 'ghost', name: g.who.name, text: `Your last run waits here. It played ${Math.round(g.who.percent)}% that night.` } : { type: 'grudge', name: g.who.name, level: g.who.level, text: `${g.who.name} waits here. ${g.who.line}` } : null, peeked = peek && n.type === 'mystery' ? EVENT[n.event].name : undefined;
    return { id: n.id, row: n.row, col: n.col, type: n.type, name: n.type === 'boss' ? h.name : NODE[n.type].name, text: mark ? mark.text : n.type === 'boss' ? h.title : n.foe ? `${heroOf(n.foe).name}. ${heroOf(n.foe).title}` : STOP[n.type], foe: n.type === 'boss' ? poster(r.hero) : n.foe ? poster(n.foe) : null, state: n.id === r.at ? 'here' : open.has(n.id) ? 'open' : r.path.includes(n.id) ? 'done' : ahead.has(n.id) ? 'ahead' : 'missed', next: n.next, contracts: [], mark, peek: peeked }; }) };
}

function offerView(R) {
  const r = R.run, n = r.node, boss = n.type === 'boss', guard = R._node(n.id)?.foe || null, h = heroOf(guard || r.hero), stop = STOPS[n.type], leg = legOf(r), { rr } = R._rules(r), offers = R._songs(), guest = R._markAt(n.id), hg = boss ? R._heroGrudge() : null, free = r.freeFails > 0;
  const price = (o, percent, signed) => songPay({ type: n.type, act: leg.raid + (leg.encore || 0), percent, angle: ANGLE[o.angle].fx.swag || 1, unscouted: !o.scouted, sign: termPay([...n.terms, ...(signed && o.rider ? [o.rider] : [])]), pay: n.pay, scale: r.length === 'quick' ? 1.35 : 1, rr }).total;
  return {
    node: n.type, title: boss || guard ? h.name : NODE[n.type].name, rule: boss ? `A whole song against ${h.name}. Still standing at the end: come back tomorrow, ${NIGHTS} nights at most.` : guard ? `${stop.seconds} seconds against ${h.name}. Put ${h.them} down and the good drawer is yours. If ${h.they} ${h.they === 'they' ? 'are' : 'is'} still standing, you leave with half the money and no loot.` : 'Beat the riff score and pick from the loot. Miss it, and you leave with half the money and no loot. Lose all your Cover and the run is over.', text: boss || guard ? `${h.title}. ${h.text}` : offers.length ? `${['No', 'One way', 'Two ways', 'Three ways', 'Four ways', 'Five ways'][offers.length] || 'Several ways'} in. Pick one.` : 'Your library is empty. Add some music and come back: the job keeps.',
    songs: offers.map((o, index) => {
      const e = R.pool.get(o.songId), a = ANGLE[o.angle], par = R._goal(index), lo = price(o, 82, false), hi = price(o, 97, false), rider = o.rider ? { ...termView(o.rider), swag: Math.max(0, price(o, 90, true) - price(o, 90, false)) } : null;
      return { index, card: R.pool.card(o.songId, r.difficulty), tag: a.name, angle: o.angle, why: !e ? '' : o.angle === 'quick' ? 'Short. Attacks cost 25% less Cover.' : a.why(e, R.profile.v.songs[o.songId]), par, more: (o.more || []).map(id => R.pool.card(id, r.difficulty)), seconds: stop.seconds * (1 + (o.more?.length || 0)), pay: { lo, hi }, payText: `${lo} to ${hi} swag`, parText: boss ? 'The whole song. Put them down' : guard ? `${stop.seconds} seconds. Put ${h.them} down` : `Riff score: like hitting ${par}%`, scouted: o.scouted, unscoutedText: o.scouted ? null : `Never scouted: ${pct(UNSCOUTED.swag - 1)} more swag, better luck, no floor plan.`, rider, scouting: R.scouting(index), picked: n.picked === index };
    }),
    contracts: n.terms.map(termView), contractText: n.terms.length ? `Contract money: about ${pct(termPay(n.terms) * rr.contractPay)} more swag${n.pay > 1 ? `, and ${n.pay === 2 ? 'double' : `${pct(n.pay - 1)} more`} on top` : ''}` : '', canReroll: !boss && R.rerollInfo().can, reroll: boss ? null : R.rerollInfo(), guest: guest ? guest.type === 'ghost' ? { type: 'ghost', ...ghostView(guest.who, R.now) } : { type: 'grudge', ...grudgeView(guest.who, { partCard, now: R.now, ago }) } : null,
    boss: boss || guard ? { id: h.id, name: h.name, title: h.title, skill: null, guard: !!guard, they: h.they, them: h.them, text: foeDef(h.id)?.text || '', counter: foeDef(h.id)?.counter || '', hint: hintOf(h.id), taunt: hg ? hg.line : h.taunt, rattled: r.rattled, soft: boss ? R._soft() : 0, tries: n.tries, triesText: boss && n.tries ? `${They(h)} ${h.they === 'they' ? 'have' : 'has'} seen you ${n.tries === 1 ? 'once' : `${n.tries} times`} already: hits land ${Math.round((furyUp(n.tries) - 1) * 100)}% harder now. ${n.tries >= NIGHTS - 1 ? `This is the last night: if ${h.they} ${h.they === 'they' ? 'are' : 'is'} still standing after it, the job is over.` : `You have ${NIGHTS - n.tries} nights left to finish this.`}` : '', last: boss && lastLeg(r) && !r.won } : null, warn: free ? 'Leaving a song is free once in this act.' : r.spent.walk ? `Leaving a song now costs 25 Cover${r.cover <= 25 ? ', which is all you have' : ''}, half your swag and a part.` : 'Leaving a song costs 25 Cover, half your swag and a part.', deadly: !free && r.spent.walk > 0 && r.cover <= 25,
  };
}

function rewardView(R) {
  const r = R.run, w = r.node.reward, skip = R._skip(w), title = { boss: 'The boss\'s own stash', elite: 'The good drawer', medley: 'Three pockets\' worth', start: 'Inside Man', rest: 'Something you worked out', event: 'Take your pick' }[w.kind] || 'Divide the loot';
  return { title: w.rounds > 1 ? `${title}, ${w.round} of ${w.rounds}` : title, kind: w.kind, round: w.round, rounds: w.rounds, picks: w.picks.map(c => cardView(c, r)), skip: { swag: skip, text: `Take ${skip} swag instead` }, reroll: R.rerollInfo(), caseText: `${spares(r.items).length} of ${CASE} in the case`, lines: r.toast ? [r.toast] : [] };
}

function shopView(R) {
  const r = R.run, n = r.node, price = R._rollPrice();
  return { name: NODE.shop.name, text: 'No receipts, no refunds, no names. Except his.', items: n.items.map(it => { const why = R._why(it), card = it.item || it.perk ? cardView({ key: it.id, item: it.item, perk: it.perk }, r) : null; return { id: it.id, kind: it.kind, name: card ? card.name : it.name, text: card ? card.text : it.text, price: R._price(it), can: !why, why, sold: !!it.sold, sale: !!it.sale, again: !!it.again, perk: it.perk ? perkCard(it.perk, r.perks) : undefined, card }; }),
    reroll: { price, can: r.swag >= price }, sell: spares(r.items).map(it => ({ uid: it.uid, name: cap(fullName(it)), swag: scrapOf(it), card: itemCard(it) })), fuse: pairs(r.items).map(p => { const fee = R._fee(p.a); return { uid: p.a.uid, name: itemName(p.a), from: p.a.rarity, to: p.into.rarity, text: itemText(p.into), price: fee, can: r.swag >= fee, why: r.swag >= fee ? null : `${fee - r.swag} swag short` }; }) };
}

/** What the workbench can do to each thing. Used by the hideout screen and to check what the player picked. */
export function benchOf(r, R) {
  const parts = r.items.filter(isGear).sort((a, b) => fitted(b) - fitted(a)); return {
    solder: parts.filter(it => R._solder(it)).map(it => { const up = upgrade(it); return { uid: it.uid, name: itemName(it), rarity: it.rarity, to: RARITIES[level(it) + 1], text: itemText(it), then: up ? itemText(up) : '', fitted: fitted(it), card: itemCard(it) }; }),
    fuse: pairs(r.items).map(p => ({ uid: p.a.uid, name: itemName(p.a), rarity: p.a.rarity, to: p.into.rarity, text: itemText(p.a), then: itemText(p.into), fitted: fitted(p.a), card: itemCard(p.into) })), restring: parts.filter(it => it.kind === 'part').map(it => ({ uid: it.uid, name: itemName(it), rarity: it.rarity, to: it.rarity, text: itemText(it), then: 'Different properties, same grade.', fitted: fitted(it), card: itemCard(it) })),
  };
}
function restView(R) {
  const r = R.run, max = R._coverMax(r), b = benchOf(r, R), h = heroOf(r.hero), gain = Math.min(R._restHeal(), max - r.cover), opt = (id, name, text, can, items, why) => ({ id, name, text, can, why: can ? null : why, ...(items ? { items, pickText: 'Which one?' } : {}) });
  return { name: NODE.rest.name, text: 'A lock-up behind a laundrette. It smells of soap and solder. There is time for one thing.', options: [
    opt('lieLow', 'Lie low', `Recover ${gain} Cover`, r.cover < max, null, 'You look innocent already'), opt('solder', 'Heat up the iron', 'One rune or part goes up a grade, to rare at most', b.solder.length > 0, b.solder, 'Nothing here can be improved'), opt('fuse', 'Fuse two of a kind', 'No fee, no questions', b.fuse.length > 0, b.fuse, 'It takes two of the same thing in the same grade'),
    opt('rehearse', 'Rehearse', 'Choose a perk', true), opt('case', 'Case the joint', `${h.name} starts with 20% less health, and you see what the mystery stops are`, true), opt('restring', 'Restring', 'One part gets new properties', b.restring.length > 0, b.restring, 'You have no parts to work on')] };
}
function encoreView(R) {
  const r = R.run, leg = legOf(r), next = (leg.encore || 0) + 1, had = Math.max(0, r.tally.bosses - legsOf(r.length).length);
  return { title: had ? `Encore ${had}: done` : 'Clean Away', text: had ? 'They are standing on the seats. Some of the seats are on the roof.' : 'You did it. The van is running. Behind you, a whole city is shouting for one more.', next, score: r.score, scoreText: num(r.score), encoreScoreText: num(r.encoreScore), rules: [`Foes have ${16 * next}% more health and hit ${10 * next}% harder.`, ...(next >= 2 ? ['Bosses bring one more phase.'] : []), 'A short act, one boss, then this question again.'],
    bank: { name: 'Take the money', text: `The run ends here, with ${plural(r.swag, 'swag', 'swag')} and everything you earned.` }, goOn: { name: 'One more', text: 'The win is safe. The swag in your pockets and half of the encore bonus are not.' } };
}
