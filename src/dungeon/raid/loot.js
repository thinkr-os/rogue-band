import { POWERS, drawPower, POOLS } from '../../game/powers.js';
/**
 * What falls out of things. The armoury replaces these with its own tables through provide(): the raid only asks questions and shows the answers.
 *   build(run, { difficulty })      → { runes, effects, gauge, amp, … }          turns the run's items into effects
 *   drop({ tier, source, raid, r }) → Drop | null                               tier 0..3: how good it should be
 *   wares({ raid, r, n })           → Ware[]                                     what a Fence has on the table
 * Drop { kind: 'power'|'swag'|'cover'|'cool'|'part'|…, id?, n?, name, text, icon, rarity }. Kinds the raid does not know end up in RaidResult.drops.
 * Ware { …Drop, price }.
 */
const RARITY = ['common', 'uncommon', 'rare', 'legendary'];
export const powerDrop = (id) => { const p = POWERS[id]; return { kind: 'power', id, name: p.name, text: p.blurb, icon: p.icon, rarity: p.rarity }; };
export const swagDrop = (n) => ({ kind: 'swag', id: 'swag', n, name: `${n} swag`, text: 'Cold, hard, somebody else\'s.', icon: 'coin', rarity: 'common' });
export const coverDrop = (n) => ({ kind: 'cover', id: 'cover', n, name: 'False Papers', text: `Patches ${n} Cover.`, icon: 'moustache', rarity: 'common' });
export const coolDrop = (n) => ({ kind: 'cool', id: 'cool', n, name: 'Wrong Number', text: `The Alarm falls by ${n}.`, icon: 'phone', rarity: 'uncommon' });

export function defaultDrop({ tier = 0, raid, r }) {
  const x = r(), act = raid?.act || 1; if (x < .5) return powerDrop(drawPower(POOLS.solo.filter(id => id !== 'doubleOrNothing' && id !== 'bloodsucker'), r));
  if (x < .72) return swagDrop(Math.round((6 + tier * 6) * (1 + act * .25))); if (x < .9) return coverDrop(4 + tier * 3); return coolDrop(1);
}
export function defaultWares({ raid, r, n = 3 }) {
  const k = 1 + ((raid?.act || 1) - 1) * .35, p = (x) => Math.round(x * k), pw = powerDrop(drawPower(POOLS.solo, r));
  const all = [{ ...coverDrop(12), price: p(26) }, { ...coolDrop(1.5), price: p(16) }, { kind: 'guard', id: 'guard', n: 15, name: 'Borrowed Vest', text: '15 Guard, right now.', icon: 'shield', rarity: 'common', price: p(14) }, { ...pw, price: p(24) }, { kind: 'charge', id: 'charge', n: 1, name: 'Car Battery', text: 'Fills your amp.', icon: 'bolt', rarity: 'uncommon', price: p(18) }, { kind: 'star', id: 'star', n: .5, name: 'Bottled Spite', text: 'Half a meter of Villainy.', icon: 'drop', rarity: 'uncommon', price: p(20) }];
  return r.shuffle(all).slice(0, n);
}
const none = { runes: [null, null, null, null, null], effects: [], gauge: null, amp: null };
export const providers = { build: (run) => run?.build?.effects ? run.build : { ...none, ...(run?.build || {}), effects: run?.build?.effects || [] }, drop: defaultDrop, wares: defaultWares };
/** Plug in the armoury: provide({ build, drop, wares }). */
export function provide(p) { for (const k in p) if (typeof p[k] === 'function') providers[k] = p[k]; return providers; }
export { RARITY };
