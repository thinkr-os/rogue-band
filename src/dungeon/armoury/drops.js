import { FRETS, RARITIES } from './contract.js';
import { RUNES } from './runes.js';
import { PARTS } from './parts.js';
import { RELICS } from './relics.js';
import { ARCHETYPE, planOf } from './archetypes.js';
import { defOf, fitted, itemCard, level, makePart, makeRelic, makeRune } from './items.js';
import { CLASS } from './classes.js';
/**
 * What falls out of foes, vaults, shops and shrines. The tables lean toward the guitar you are building, they never hand it over: something that fits is at most
 * twice as likely as something that does not, an offer of three always holds one thing that has nothing to do with your plan, and nothing looks
 * at which single piece you are missing.
 */
/** Rarity weights per tier: 0 an ordinary foe, 1 a vault or a shop, 2 an elite, 3 a boss. */
export const TIERS = [[74, 24, 2, 0], [46, 41, 12, 1], [20, 46, 29, 5], [4, 36, 45, 15]];
export const KINDS = { rune: 40, part: 60, relic: [0, 14, 34, 60] };
const RELIC_W = { uncommon: [70, 60, 45, 25], rare: [25, 32, 42, 50], legendary: [1, 3, 7, 17], cursed: [6, 9, 10, 10] };
const LEAN = .75, OWN = .25;

/** Items a new player does not find yet, in themed crates. `open` in the calls below is a Set or array of opened crate ids; leave it out and everything can drop. */
export const CRATES = [
  { id: 'fireworks', name: 'Leftover Fireworks', text: 'Open flames, controlled burns and a pump full of venom.', items: ['open_flame', 'controlled_burn', 'venom_pump', 'drop_d'] },
  { id: 'morgue', name: 'The Morgue Fridge', text: 'Things that are cold, late or both.', items: ['snowed_in', 'patient_zero', 'mutiny', 'detuner', 'grand_entrance'] },
  { id: 'switchboard', name: 'The Switchboard', text: 'Wiring nobody has signed off.', items: ['conductor', 'arpeggiator', 'chemistry_set', 'fuse_box', 'contact_mic', 'monochrome'] },
  { id: 'casino', name: 'Back Room Of The Casino', text: 'Money that works harder than you do.', items: ['no_refunds', 'record_advance', 'bulletproof_wallet', 'bribe_season'] },
  { id: 'clinic', name: 'The Unlicensed Clinic', text: 'Blood, and ways to spend it.', items: ['eternal_thirst', 'nothing_to_lose', 'pound_of_flesh', 'tightrope', 'collector'] },
  { id: 'haunted', name: 'A Haunted Practice Room', text: 'Echoes, ghosts and a man called Neil.', items: ['groundhog', 'ghost_writer', 'green_hand', 'hired_bassist', 'tape_loop'] },
  { id: 'academy', name: 'The Shred Academy', text: 'Fast hands, slow neighbours.', items: ['hammer_house', 'drum_school', 'butter', 'syncopator', 'rushed_job'] },
  { id: 'arena', name: 'The Bull Ring', text: 'For people who like claws.', items: ['red_rag', 'claws_out', 'glass_jaw', 'dinner_bell', 'unpaid_electricity'] },
  { id: 'vault', name: 'The Wrong Vault', text: 'The combo to it is long.', items: ['house_of_cards', 'savings_account', 'hot_swap', 'crossed_wires', 'nervous_amp'] },
];
const CRATE_OF = new Map(CRATES.flatMap(c => c.items.map(i => [i, c.id])));
const isOpen = (id, open) => !open || !CRATE_OF.has(id) || (open.has ? open.has(CRATE_OF.get(id)) || open.has(id) : open.includes(CRATE_OF.get(id)) || open.includes(id));

/** What the guitar is becoming, as [plan id, 0..1], strongest first. */
export function leaning(items) {
  const on = items.filter(it => defOf(it) && fitted(it)), plans = planOf(on.map(it => ({ id: it.id, tags: tagsOf(it), weight: it.kind === 'class' ? .8 : 1 + level(it) * .25 }))), top = plans[0]?.n || 0;
  return top ? plans.slice(0, 4).map(p => [p.id, p.n / Math.max(3, top)]) : [];
}
const tagsOf = (it) => it.kind === 'class' ? CLASS[it.id].tags : defOf(it).tags;
/** 0..1: how well a definition suits those plans. */
export function affinity(def, plans) { let a = 0; for (const [id, w] of plans.slice(0, 2)) { const p = ARCHETYPE[id], hit = p.enablers.includes(def.id) || p.payoffs.includes(def.id) ? 1 : def.tags.some(t => p.tags.includes(t)) ? .6 : 0; a = Math.max(a, hit * Math.min(1, w)); } return a; }
const pickW = (r, list) => { let x = r() * list.reduce((s, e) => s + e.w, 0); for (const e of list) if ((x -= e.w) < 0) return e; return list[list.length - 1]; };

/** Rarity 0..3; a tier may lie between two rows. Every act and every point of `luck` pushes a tenth of the weight one step up. */
export function rollRarity(r, tier = 0, { act = 1, luck = 0 } = {}) {
  tier = Math.max(0, Math.min(3, +tier || 0)); const lo = TIERS[Math.floor(tier)], hi = TIERS[Math.ceil(tier)], w = lo.map((x, i) => x + (hi[i] - x) * (tier % 1)), push = Math.min(.6, .1 * (Math.max(1, act) - 1) + .1 * luck); for (let i = 2; i >= 0; i--) { const m = w[i] * push; w[i] -= m; if (i + 1 < 3 || tier > 0) w[i + 1] += m; else w[i] += m; }
  let x = r() * (w[0] + w[1] + w[2] + w[3]); for (let i = 0; i < 4; i++) if ((x -= w[i]) < 0) return i; return 0;
}
/**
 * One item. `mode`: 'lean' toward the build, 'flat' without looking at it, 'bridge' toward a neighbouring plan.
 * @param {{r:Function, items?:object[], tier?:number, act?:number, luck?:number, difficulty?:string, open?:any, mode?:string, kinds?:string[], not?:object[]}} o  r: seeded 0..1
 */
export function rollItem({ r, items = [], tier = 0, act = 1, luck = 0, difficulty = 'medium', open = null, mode = 'lean', kinds = null, not = [] }) {
  const step = Math.max(0, Math.min(3, Math.round(tier))); let plans = mode === 'flat' ? [] : leaning(items); if (mode === 'bridge' && plans.length) { const next = ARCHETYPE[plans[0][0]].bridge; plans = [[next[Math.floor(r() * next.length)], 1]]; }
  const relics = new Set([...items, ...not].filter(x => x.kind === 'relic').map(x => x.id)), seen = new Set(not.map(x => `${x.kind}:${x.id}`)), l = rollRarity(r, tier, { act, luck }), lanes = FRETS[difficulty] || 5, mine = new Set(items.filter(x => x.kind !== 'class').map(x => `${x.kind}:${x.id}:${x.rarity}`));
  const relicW = (d) => RELIC_W[d.rarity]?.[step] || 0, can = RELICS.filter(d => !relics.has(d.id) && isOpen(d.id, open) && lanes >= (d.frets || 0)), kind = [{ k: 'rune', w: KINDS.rune }, { k: 'part', w: KINDS.part }, { k: 'relic', w: can.length ? KINDS.relic[step] : 0 }].filter(e => e.w > 0 && (!kinds || kinds.includes(e.k)));
  const k = pickW(r, kind.length ? kind : [{ k: kinds?.[0] || 'part', w: 1 }]).k, pool = k === 'rune' ? RUNES : k === 'part' ? PARTS.filter(d => isOpen(d.id, open)) : can; if (!pool.length) return rollItem({ r, items, tier, act, luck, difficulty, open, mode, kinds: ['part', 'rune'], not });
  const list = pool.map(d => ({ d, w: (k === 'relic' ? relicW(d) || 1 : 10) * (1 + LEAN * affinity(d, plans) + (mode !== 'flat' && mine.has(`${k}:${d.id}:${RARITIES[l]}`) ? OWN : 0)) })), fresh = list.filter(e => !seen.has(`${k}:${e.d.id}`)), d = pickW(r, fresh.length ? fresh : list).d;
  return k === 'rune' ? makeRune(d.id, RARITIES[l]) : k === 'relic' ? makeRelic(d.id) : makePart(d.id, RARITIES[l], { rand: r, lanes, on: false });
}
/** A choice of n: the first leans, the second does not care, the third points somewhere new, and so on. No two alike. */
export function rollOffer({ n = 3, ...o }) { const out = []; for (let i = 0; i < n; i++) out.push(rollItem({ ...o, mode: ['lean', 'flat', 'bridge'][i % 3], not: [...(o.not || []), ...out] })); return out; }

/** Prices the shops in the song and on the map agree on. */
export const PRICE = { rune: [45, 80, 140, 230], part: [50, 85, 145, 240], relic: { uncommon: 135, rare: 195, legendary: 300, cursed: 110 } };
export const priceOf = (it) => it.kind === 'relic' ? PRICE.relic[defOf(it).rarity] : PRICE[it.kind][level(it)];
/** An item as the Raid's loot code wants it: name, text, icon, rarity and the item itself. */
export const asDrop = (it) => { const c = itemCard(it); return { kind: it.kind, id: it.id, name: c.name, text: c.text, icon: c.icon, rarity: c.rarity === 'cursed' ? 'rare' : c.rarity, item: it }; };
