import { rng } from '../../core/rng.js';
import { FRETS, asDrop, priceOf, recut, rollItem, rollOffer } from '../armoury/index.js';
import { coolDrop, coverDrop, defaultDrop, defaultWares, powerDrop, provide, providers, swagDrop } from '../raid/loot.js';
import { POOLS, drawPower } from '../../game/powers.js';
import { RARITY, crewCount } from '../../modes/heist/perks.js';
import { PERKS, PERK, perkText2 } from './perks.js';
import { PATCH, PERK_PRICE, SERVICE, inflation } from './economy.js';
import { fitLines, fullName, itemCard, scrapOf } from './gear.js';
import { perkCard } from './perks.js';
/**
 * What is on the table: after a song, at the Fence, in an event, and on the floor of a raid. A card is { key, kind:'rune'|'part'|'relic'|'perk', … }.
 * Everything is drawn from the run's seed, so closing the tab never changes an offer.
 */
const RANK = ['common', 'uncommon', 'rare', 'legendary'];
/** What a stop hands out. tier: see TIERS in armoury/drops.js. `perk`: how the stat perks are tilted. */
export const TABLE = {
  start: { cards: ['perk', 'perk', 'perk', 'perk'], tier: 0, perk: 'start' }, gig: { cards: ['item', 'perk', 'item', 'perk', 'item'], tier: .4, perk: 'gig' }, medley: { cards: ['item', 'perk', 'item', 'perk', 'item'], tier: 1, perk: 'medley' }, elite: { cards: ['item', 'relic', 'perk', 'item', 'relic'], tier: 2, perk: 'elite' }, boss: { cards: ['relic', 'relic', 'relic', 'item', 'perk'], tier: 3, perk: 'boss' }, rest: { cards: ['perk', 'perk', 'perk', 'perk'], tier: 1, perk: 'rest' },
};
const TILT = { gig: {}, medley: { common: .6, uncommon: 1.3, rare: 1.5 }, shop: { uncommon: 1.4 }, elite: { common: .4, uncommon: 1.3, rare: 2.6, legendary: 3 }, boss: { common: 0, uncommon: .5, rare: 3, legendary: 5 }, rest: { rare: .5, legendary: 0, cursed: 0 }, start: { uncommon: 0, rare: 0, legendary: 0, cursed: 0 } };
/** n different stat perks, leaning toward crews the player is already building. */
export function drawPerks(n, seed, { owned, packs, act, kind = 'gig', min = null, exact = null, not = [] }) {
  const r = rng(seed), have = crewCount(owned), out = [], tilt = TILT[kind] || {}, pool = PERKS.filter(p => (!p.pack || packs.includes(p.pack)) && !not.includes(p.id) && (owned.find(o => o.id === p.id)?.n || 0) < p.max);
  const w = (p) => { if (exact) return p.rarity === exact ? 1 : 0; if (min && (p.rarity === 'cursed' || RANK.indexOf(p.rarity) < RANK.indexOf(min))) return 0; if (p.rarity === 'cursed' && act === 1 && (kind === 'gig' || kind === 'medley')) return 0; return RARITY[p.rarity].weight * (tilt[p.rarity] ?? 1) * (p.crews.some(c => have[c] >= 2) ? 1.7 : 1); };
  while (out.length < n) { const c = pool.filter(p => !out.includes(p.id)), sum = c.reduce((s, p) => s + w(p), 0); if (!(sum > 0)) break; let x = r() * sum; const got = c.find(p => (x -= w(p)) < 0) || c.findLast(p => w(p) > 0); out.push(got.id); } return out;
}
const tierOf = (r, t) => Math.floor(t) + (r() < t % 1 ? 1 : 0);
/**
 * The cards after a job. @param {{ seed:string, kind:string, n:number, run:object, act:number, luck:number, open:string[], packs:string[], min?:string }} o
 * @returns {object[]} stored as they are in the save: { key, item } or { key, perk }
 */
export function drawCards({ seed, kind, n, run, act, luck = 0, open, packs, min = null, only = null }) {
  const t = TABLE[kind] || TABLE.gig, r = rng(seed), slots = Array.from({ length: n }, (_, i) => only || t.cards[i % t.cards.length]), out = [], ctx = { r, items: run.items, act, luck, difficulty: run.difficulty, open }, got = () => out.filter(c => c.item).map(c => c.item), perks = drawPerks(slots.filter(s => s === 'perk').length, seed + ':perks', { owned: run.perks, packs, act, kind: t.perk });
  const low = min ? RANK.indexOf(min) : -1; let i = 0; for (const s of slots) {
    if (s === 'perk' && perks.length) { const id = perks.shift(); out.push({ key: `perk:${id}`, perk: id }); continue; } const mode = ['lean', 'flat', 'bridge'][i++ % 3], kinds = s === 'relic' ? ['relic'] : ['part', 'rune']; let it = null;
    for (let k = 0; k < 24; k++) { it = rollItem({ ...ctx, tier: Math.max(tierOf(r, t.tier), low > 0 ? Math.min(3, low + (k > 8 ? 1 : 0)) : 0), kinds, mode, not: got() }); if (low <= 0 || rankOf(it) >= low) break; } if (low > 0 && it.kind !== 'relic' && RANK.indexOf(it.rarity) < low) it = regrade(it, RANK[low], r, FRETS[run.difficulty]);
    if (it.kind === 'relic' && s === 'relic' && got().some(x => x.kind === 'relic' && x.id === it.id)) continue; out.push({ key: `item:${out.length}:${it.id}`, item: it });
  } return out;
}
const rankOf = (it) => { const c = itemCard(it); return c.rarity === 'cursed' ? 0 : RANK.indexOf(c.rarity); };
/** The same thing in another grade, with the number of properties that grade has. */
export const regrade = (it, rarity, r, lanes = 5) => it.rarity === rarity ? it : it.kind === 'part' ? recut({ ...it, rarity, props: [] }, r, lanes) : { ...it, rarity };
/** One item of a rarity (or better, if that is all there is). */
export function drawOne({ seed, rarity, kinds, run, act, open }) {
  const r = rng(seed), want = Math.max(0, RANK.indexOf(rarity)); let best = null; for (let k = 0; k < 40; k++) { const it = rollItem({ r, items: run.items, tier: Math.min(3, want + (k > 20 ? 1 : 0)), act, difficulty: run.difficulty, open, kinds, mode: k % 2 ? 'flat' : 'lean' }); if (it.kind !== 'relic') return regrade(it, RANK[want], r, FRETS[run.difficulty]); const d = rankOf(it) - want; if (d === 0) return it; if (d > 0 && (!best || d < rankOf(best) - want)) best = it; else best ??= it; } return best;
}

/** A card with everything printed on it, "how it fits" included. */
export function cardView(c, run, usage = null) {
  if (c.perk) { const p = perkCard(c.perk, run.perks), lines = p.crews.map(k => k.completes ? `Completes ${k.name} (${k.completes}): ${perkText2(k.id, k.completes)}.` : k.have ? `${k.have + 1} of ${k.have + 1 < 3 ? 3 : 5} for ${k.name}.` : `Your first of ${k.name}.`); return { ...p, key: c.key, cardId: p.id, id: c.key, fit: { lines: lines.sort((a, b) => b.startsWith('Completes') - a.startsWith('Completes')).slice(0, 2), action: 'add', lane: null } }; }
  const v = itemCard(c.item), rarity = v.rarity || 'common'; return { ...v, key: c.key, cardId: v.id, id: c.key, rarity, rarityName: RARITY[rarity]?.name || 'Common', owned: run.items.filter(i => i.kind === c.item.kind && i.id === c.item.id).length, max: v.kind === 'relic' ? 1 : 9, crews: [], fit: fitLines(c.item, run, usage) };
}

// ---- the Fence ----
/** Shelf of a shop: a rune, a part, something better, a relic, two hired hands, and services. */
export function stock({ seed, run, act, luck = 0, open, packs }) {
  const r = rng(seed), ctx = { r, items: run.items, act, luck, difficulty: run.difficulty, open }, a = rollItem({ ...ctx, tier: 1, kinds: ['rune'], mode: 'lean' }), b = rollItem({ ...ctx, tier: 1, kinds: ['part'], mode: 'flat', not: [a] }), c = rollItem({ ...ctx, tier: 2, kinds: ['part', 'rune'], mode: 'lean', not: [a, b] }), d = rollItem({ ...ctx, tier: 2, kinds: ['relic'], not: [] });
  const perks = drawPerks(2, seed + ':perks', { owned: run.perks, packs, act, kind: 'shop' }), goods = [a, b, c, d].map((item, i) => ({ id: `item:${i}`, kind: item.kind, item, base: priceOf(item) * r.range(.92, 1.08), sold: false })), hands = perks.map(id => ({ id: `perk:${id}`, kind: 'perk', perk: id, base: PERK_PRICE[PERK[id].rarity] * r.range(.92, 1.08), sold: false })), all = [...goods, ...hands], sale = r.int(0, all.length - 1);
  all[sale].base *= .6; all[sale].sale = true;
  return [...all,
    { id: 'patch', kind: 'service', name: 'New Moustache', text: `Recover ${PATCH.heal} Cover.`, base: SERVICE.patch, again: true }, { id: 'lookout', kind: 'service', name: 'A Lookout', text: 'Your next song starts with 2 less Alarm.', base: SERVICE.lookout, sold: false }, { id: 'rumour', kind: 'service', name: 'A Vicious Rumour', text: 'This act\'s boss starts with 15% less health.', base: SERVICE.rumour, sold: false },
    { id: 'tokens', kind: 'service', name: 'Two Spare Phones', text: 'Two rerolls.', base: SERVICE.tokens, sold: false }, { id: 'laundry', kind: 'service', name: 'Laundry, No Questions', text: 'Get rid of a cursed perk.', base: SERVICE.laundry, sold: false }];
}
export const scaled = (base, act) => base * inflation(act);

// ---- on the floor of a raid ----
/** Drops and wares made of the armoury's things. Installed once; raids that do not come from a run keep the plain tables. */
export function installLoot() {
  if (providers.drop.run) return; const old = { drop: providers.drop === undefined ? defaultDrop : providers.drop, wares: providers.wares || defaultWares };
  const item = (x, tier, kinds = null) => asDrop(rollItem({ r: x.r, items: x.run.items, tier: Math.round(tier), act: x.run.act || 1, luck: x.run.luck || 0, difficulty: x.run.difficulty, open: x.run.open, kinds }));
  const drop = (x) => {
    if (!x.run?.items) return old.drop(x); const { r, tier = 0, source = '' } = x, act = x.run.act || 1; if (source === 'relic') return item(x, 3, ['relic']); if (source === 'part') return item(x, tier, ['part', 'rune']);
    const odds = { vault: .55, elite: .45, headliner: .5, hero: 0 }[source] ?? (tier >= 2 ? .3 : .12); if (r() < odds) return item(x, tier, source === 'vault' && tier >= 2 ? null : ['part', 'rune']); const k = r(); return k < .45 ? powerDrop(drawPower(POOLS.solo.filter(id => id !== 'doubleOrNothing' && id !== 'bloodsucker'), r)) : k < .78 ? swagDrop(Math.round((7 + tier * 6) * (1 + (act - 1) * .25))) : k < .94 ? coverDrop(4 + Math.round(tier * 2)) : coolDrop(1);
  };
  const wares = (x) => { const list = old.wares({ ...x, n: 3 }); if (!x.run?.items || !list.length) return list; const it = rollItem({ r: x.r, items: x.run.items, tier: 1, act: x.run.act || 1, difficulty: x.run.difficulty, open: x.run.open, kinds: ['part', 'rune'] }); list[Math.floor(x.r() * list.length)] = { ...asDrop(it), price: Math.round(priceOf(it) * .85 * (x.run.shop || 1)) }; return list; };
  drop.run = wares.run = true; provide({ drop, wares });
}
export { fullName, scrapOf, rollOffer };
