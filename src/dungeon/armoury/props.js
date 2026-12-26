import { LANES } from './contract.js';
import { KIND } from '../../core/types.js';
import { aim, big, boost, combo, count, dmg, has, isNote, living, noteBoost, nth, pct, perfect } from './kit.js';
import { ord } from './parts.js';
/**
 * Properties a part can roll: one on common and uncommon parts, two on rare and legendary ones. Small, but each asks something of you.
 * `v` runs common → legendary, `slots` says where it can appear (missing = anywhere). A stored property is {id, lane?}.
 */
const P = (id, tags, v, text, make, extra = {}) => ({ id, tags, v, text, make, ...extra });
export const PROPS = [
  P('lane', ['lane'], { k: [.16, .22, .3, .4] }, (v, p) => `Hits on ${LANES[p.lane]} do ${pct(v.k)} more damage.`, (v, p) => ({ modDamage: (api, c) => isNote(c) && has(c, p.lane) ? c.n * (1 + v.k / count(c)) : undefined }), { lane: true, weight: 3 }),
  P('chord', ['chord'], { k: [.12, .16, .22, .3] }, v => `Chords do ${pct(v.k)} more damage.`, v => ({ modDamage: (api, c) => count(c) > 1 ? noteBoost(c, 1 + v.k) : undefined }), { slots: ['pickup', 'strum'] }),
  P('legato', ['shred'], { k: [.14, .2, .26, .36] }, v => `Hammer-ons and taps do ${pct(v.k)} more damage.`, v => ({ modDamage: (api, c) => c.note?.kind === KIND.HOPO || c.note?.kind === KIND.TAP ? noteBoost(c, 1 + v.k) : undefined }), { slots: ['pickup', 'strum'] }),
  P('sharp', ['perfect'], { k: [.08, .11, .15, .2] }, v => `Perfects do ${pct(v.k)} more damage.`, v => ({ modDamage: (api, c) => perfect(c) ? noteBoost(c, 1 + v.k) : undefined }), { slots: ['pickup', 'strum', 'amp'] }),
  P('hold', ['sustain'], { d: [8, 11, 15, 20] }, v => `Every beat you hold a note hits the target for ${v.d}.`, v => ({ sustainTick(api, c) { const f = aim(api, c); if (f) api.damage(f, dmg(v.d), { source: 'prop_hold' }); } }), { slots: ['whammy', 'strum', 'amp'] }),
  P('current', ['amp'], { k: [.1, .14, .19, .26] }, v => `Notes charge the amp ${pct(v.k)} faster.`, () => ({}), { flags: v => ({ chargeRate: 1 + v.k }), slots: ['whammy', 'strum', 'amp', 'strap'] }),
  P('padding', ['guard'], { g: [1, 2, 3, 4] }, v => `Every room starts with ${v.g} Guard.`, v => ({ roomEnter: (api) => api.guard(v.g) }), { slots: ['whammy', 'strap', 'amp'] }),
  P('pocket', ['gold'], { every: [5, 4, 3, 2] }, v => `Every ${ord(v.every)} kill drops 2 swag.`, v => ({ kill(api, c, self) { if (nth(self, 'kill', v.every)) api.swag(2); } }), { slots: ['strap', 'pickup'] }),
  P('riposte', ['parry'], { d: [18, 24, 32, 44] }, v => `Every parry hits back for ${v.d}.`, v => ({ parry(api, c) { const f = living(c.foe) ? c.foe : aim(api, {}); if (f) api.damage(f, dmg(v.d), { source: 'prop_riposte' }); } }), { slots: ['strap', 'pickup', 'whammy'] }),
  P('oily', ['burn'], { every: [9, 7, 6, 4] }, v => `Every ${ord(v.every)} hit adds 1 Burn.`, v => ({ hit(api, c, self) { const f = aim(api, c); if (f && nth(self, 'hit', v.every)) api.status(f, 'burn', 1); } }), { slots: ['pickup', 'strum', 'amp'] }),
  P('chilled', ['frost'], { every: [11, 9, 7, 5] }, v => `Every ${ord(v.every)} hit adds 1 Frost.`, v => ({ hit(api, c, self) { const f = aim(api, c); if (f && nth(self, 'hit', v.every)) api.status(f, 'frost', 1); } }), { slots: ['pickup', 'whammy', 'amp'] }),
  P('mouldy', ['rot'], { every: [11, 9, 7, 5] }, v => `Every ${ord(v.every)} hit adds 1 Rot.`, v => ({ hit(api, c, self) { const f = aim(api, c); if (f && nth(self, 'hit', v.every)) api.status(f, 'rot', 1); } }), { slots: ['pickup', 'strap', 'amp'] }),
  P('warrant', ['boss'], { k: [.1, .14, .19, .26] }, v => `Elites and bosses take ${pct(v.k)} more damage from you.`, v => ({ modDamage: (api, c) => big(c.foe) ? boost(c, 1 + v.k) : undefined }), { slots: ['pickup', 'amp', 'strap'] }),
  P('hello', ['crowd'], { d: [30, 40, 55, 75] }, v => `The first note to hit a foe does ${v.d} extra.`, (v, p, w) => ({ hit(api, c) { if (living(c.foe) && w.mark(c.foe, 'hello')) api.damage(c.foe, dmg(v.d), { source: 'prop_hello' }); } }), { slots: ['pickup', 'strum'] }),
  P('nerve', ['combo'], { k: [.03, .04, .055, .075] }, v => `${pct(v.k)} more damage for every 25 notes in your combo, up to 4 times.`, v => ({ modDamage: (api, c) => { const n = Math.min(4, Math.floor(combo(api) / 25)); return n ? noteBoost(c, 1 + v.k * n) : undefined; } }), { slots: ['strum', 'pickup'] }),
  P('finale', ['void'], { k: [.14, .2, .26, .36] }, v => `Foes below a quarter of their health take ${pct(v.k)} more damage.`, v => ({ modDamage: (api, c) => c.foe && c.foe.hp < c.foe.max / 4 ? boost(c, 1 + v.k) : undefined }), { slots: ['pickup', 'amp'] }),
];
export const PROP = Object.fromEntries(PROPS.map(p => [p.id, p]));
export const PROP_COUNT = [1, 1, 2, 2];
export const propsFor = (slot) => PROPS.filter(p => !p.slots || p.slots.includes(slot));
/** Two different properties, seeded. Parts lean slightly toward properties that share a tag with them. */
export function rollProps(rand, part, rarity, lanes = 5) {
  const pool = propsFor(part.slot).map(p => ({ p, w: (p.weight || 2) * (p.tags.some(t => part.tags.includes(t)) ? 1.8 : 1) })), out = [];
  while (out.length < PROP_COUNT[rarity] && pool.length) { let x = rand() * pool.reduce((s, e) => s + e.w, 0), i = 0; while (i < pool.length - 1 && (x -= pool[i].w) >= 0) i++; const [{ p }] = pool.splice(i, 1); out.push(p.lane ? { id: p.id, lane: Math.floor(rand() * lanes) } : { id: p.id }); }
  return out;
}

