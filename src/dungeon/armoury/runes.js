import { dmg, st, living, others, weakest, big, share, has, count, isNote, swag, pct, plural } from './kit.js';
import { BASE } from './contract.js';
/**
 * Fret runes. A rune sits on one fret and strikes on every hit of that fret. `v` holds the numbers per rarity (common → legendary).
 * strike(api, hit, w): hit = {foe, lane, v, perfect, dmg}, dmg = what this fret's share of the note did. w = the Wiring (wiring.js).
 */
const HALF = .5, ORD = ['', '', ' second', ' third', ' fourth', ' fifth', ' sixth', ' seventh', ' eighth'], often = (n) => `Every${ORD[n]}`;
export const RUNES = [
  { id: 'ember', name: 'Ember', color: '#ff5a1f', icon: 'flame', tags: ['burn'], v: { n: [2, 3, 4, 5], p: [0, 0, 0, 1] },
    text: v => `Every hit on this fret adds ${v.n} Burn${v.p ? `, a Perfect ${v.n + v.p}` : ''}.`, flavor: 'It was like that when you got here.',
    strike: (api, h) => api.status(h.foe, 'burn', h.v.n + (h.perfect ? h.v.p : 0)) },
  { id: 'volt', name: 'Volt', color: '#7fd4ff', icon: 'bolt', tags: ['volt', 'crowd'], v: { k: [.4, .55, .75, 1], solo: [.15, .2, .25, .35] },
    text: v => `Every hit on this fret jumps to another foe for ${pct(v.k)} of its damage. With nobody else around it shocks the same foe for ${pct(v.solo)}.`, flavor: 'Do not play in the bath. Or do. See if I care.',
    strike(api, h, w) { const o = weakest(others(api, h.foe)); if (o) { api.damage(o, h.dmg * h.v.k, { source: 'volt', element: 'volt' }); w.carry(api, h.lane, o, h); } else api.damage(h.foe, h.dmg * h.v.solo, { source: 'volt', element: 'volt' }); } },
  { id: 'frost', name: 'Frost', color: '#a8e6ff', icon: 'flake', tags: ['frost'], v: { every: [4, 3, 2, 1], n: 1 },
    text: v => `${often(v.every)} hit on this fret adds ${v.n} Frost.`, flavor: 'Revenge has a serving suggestion.',
    strike(api, h, w) { if (w.tally('frost' + h.lane, h.v.every)) api.status(h.foe, 'frost', h.v.n); } },
  { id: 'rot', name: 'Rot', color: '#8a9a3a', icon: 'maggot', tags: ['rot'], v: { every: [8, 6, 4, 3], n: 1 },
    text: v => `${often(v.every)} hit on this fret adds ${v.n} Rot.`, flavor: 'Smells like a tour bus.',
    strike(api, h, w) { if (w.tally('rot' + h.lane, h.v.every)) api.status(h.foe, 'rot', h.v.n); } },
  { id: 'blood', name: 'Blood', color: '#d1122a', icon: 'fangs', tags: ['blood'], v: { every: [8, 7, 6, 5] },
    text: v => `Every ${v.every}th Perfect on this fret heals 1 Cover. All your Blood together heals at most 4 per room.`, flavor: 'Mostly somebody else\'s.',
    strike(api, h, w) { if (h.perfect && w.tally('blood' + h.lane, h.v.every)) w.bleed(api, 1); } },
  { id: 'gold', name: 'Gold', color: '#e8b93a', icon: 'coin', tags: ['gold'], v: { every: [12, 10, 8, 6], cap: [.4, .6, .85, 1.2] },
    text: v => `Hits on this fret do 1% more damage for every 4 swag you hold, up to ${pct(v.cap)}. Every ${v.every}th hit finds 1 swag.`, flavor: 'Money cannot buy happiness. It can buy this.',
    strike(api, h, w) { if (w.tally('gold' + h.lane, h.v.every)) api.swag(1); }, bonus: (api, ctx, v) => Math.min(v.cap, swag(api) / 400) },
  { id: 'echo', name: 'Echo', color: '#b48cff', icon: 'rings', tags: ['echo'], v: { k: [.35, .5, .7, .95] },
    text: v => `Every hit on this fret lands again one beat later for ${pct(v.k)} of its damage.`, flavor: 'Flavour, flavour, flavour.',
    strike: (api, h, w) => w.echo(api, h.foe, h.dmg * h.v.k) },
  { id: 'void', name: 'Void', color: '#5b4a78', icon: 'hole', tags: ['void'], v: { at: [.08, .1, .13, .16], k: [.25, .35, .5, .7] },
    text: v => `A hit on this fret finishes any foe below ${pct(v.at)} health, elites and bosses below half of that. Foes under half health take ${pct(v.k)} more from this fret.`, flavor: 'It stared back. You won.',
    strike(api, h, w) { if (share(h.foe) < w.threshold(h.v.at) * (big(h.foe) ? .5 : 1)) w.execute(api, h.foe); }, bonus: (api, ctx, v) => share(ctx.foe) < HALF ? v.k : 0 },
];
export const RUNE = Object.fromEntries(RUNES.map(r => [r.id, r]));
export const ELEMENTS = RUNES.map(r => r.id);

/** Hooks of one rune on one fret. */
export function runeHooks(r, lane, v, w) {
  const hooks = { hit(api, ctx) { if (has(ctx, lane)) w.strike(api, lane, ctx); } };
  if (r.bonus) hooks.modDamage = (api, ctx) => { if (!isNote(ctx) || !has(ctx, lane)) return; const b = r.bonus(api, ctx, v); if (b) return ctx.n * (1 + b * w.twins(r.id) / count(ctx)); };
  return hooks;
}
/** What one fret's part of a note did. */
export const laneDamage = (ctx) => (ctx.damage ?? dmg(10) * (ctx.acc === 'perfect' ? BASE.perfect : 1) * count(ctx)) / count(ctx);
export const strikable = (foe) => living(foe) && st(foe, 'immune') === 0;
