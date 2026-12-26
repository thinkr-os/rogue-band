import { STATUS } from './contract.js';
import { big, burnLeft, cover, coverMax, dmg, foes, frozen, living, others, pay, perBar, share, st, swag, weakest } from './kit.js';
/**
 * Chord reactions: every pair of runes does something, five triads do something rude. `values(k)` turns the strength of the two runes
 * (1 for common … 1.75 for legendary) into the numbers used by both text and run. limit: 'bar' or 'room' = at most once in that span;
 * everything else needs a beat between two of the same.
 * run(api, hit, {w, v}) where hit.foe is alive when it is called.
 */
const up = (n) => (k) => Math.round(n * k);
const all = (api, n, source, element) => { for (const f of foes(api)) api.damage(f, n, { source, element }); };
const r = (a, b, id, name, vals, text, flavor, tags, run, extra = {}) => ({ id, of: [a, b], name, tags, flavor, text, limit: null, values: (k) => Object.fromEntries(Object.entries(vals).map(([key, x]) => [key, typeof x === 'function' ? x(k) : x])), run, power: (lv) => 1 + .25 * lv.reduce((s, x) => s + x, 0) / Math.max(1, lv.length), ...extra });

export const REACTIONS = [
  // Ember
  r('ember', 'frost', 'shatter', 'Shatter', { dmg: up(320), n: up(2) }, v => `A frozen target shatters for ${v.dmg} damage and thaws. If it is not frozen it takes ${v.n} Frost instead.`, 'Handle with hammer.', ['frost', 'burn'],
    (api, h, { v }) => { if (!frozen(h.foe)) return api.status(h.foe, 'frost', v.n); api.status(h.foe, 'frozen', -99); api.damage(h.foe, dmg(v.dmg), { source: 'shatter', element: 'frost' }); }),
  r('ember', 'volt', 'backdraft', 'Backdraft', { k: k => +k.toFixed(2), n: up(1) }, v => `All Burn in the room bites at once${v.k > 1 ? `, ${Math.round((v.k - 1) * 100)}% harder,` : ''} without going out. Then the target takes ${v.n} more Burn.`, 'Somebody opened a window.', ['burn', 'crowd'],
    (api, h, { v }) => { for (const f of foes(api)) if (st(f, 'burn')) api.damage(f, dmg(STATUS.burn.per) * st(f, 'burn') * v.k, { source: 'backdraft', element: 'ember' }); if (living(h.foe)) api.status(h.foe, 'burn', v.n); }),
  r('ember', 'rot', 'plague_fire', 'Plague Fire', { cap: up(12) }, v => `Adds the target's Rot to its Burn, up to ${v.cap}, once per bar.`, 'Two birds, one infected match.', ['burn', 'rot'],
    (api, h, { v }) => api.status(h.foe, 'burn', Math.max(1, Math.min(v.cap, st(h.foe, 'rot')))), { limit: 'bar' }),
  r('ember', 'blood', 'cauterise', 'Cauterise', { n: up(8), b: up(2) }, v => `Below half Cover it turns up to ${v.n} Burn on the target into Cover, 1 for every 4. Above that it adds ${v.b} Burn.`, 'This will hurt. That was the brochure.', ['burn', 'blood'],
    (api, h, { v, w }) => { const have = Math.min(v.n, st(h.foe, 'burn')) >> 2; if (cover(api) < coverMax(api) / 2 && have > 0) w.spend(api, h.foe, 'burn', w.bleed(api, have) * 4); else api.status(h.foe, 'burn', v.b); }),
  r('ember', 'gold', 'insurance_fraud', 'Insurance Fraud', { swag: up(2), n: up(1) }, v => `Adds ${v.n} Burn and insures the target: if it dies while burning, it pays ${v.swag} swag.`, 'An act of somebody\'s god.', ['burn', 'gold'],
    (api, h, { v, w }) => { api.status(h.foe, 'burn', v.n); (w.build.memo.insured ??= {})[h.foe.uid] = v.swag; }),
  r('ember', 'echo', 'slow_burn', 'Slow Burn', { n: up(1), beats: 4 }, v => `The target takes ${v.n} Burn on each of the next ${v.beats} beats.`, 'Best served over a low flame.', ['burn', 'echo'],
    (api, h, { v }) => { for (let i = 1; i <= v.beats; i++) api.after(i, () => { if (living(h.foe)) api.status(h.foe, 'burn', v.n); }); }),
  r('ember', 'void', 'ashes', 'Ashes', { k: k => +k.toFixed(2), n: up(2) }, v => `If the Burn on the target would finish it off by itself${v.k > 1 ? ` (counting ${Math.round((v.k - 1) * 100)}% extra)` : ''}, it dies now. If not, it takes ${v.n} more Burn.`, 'Skipping to the good part.', ['burn', 'void'],
    (api, h, { v, w }) => { if (h.foe.hp <= burnLeft(st(h.foe, 'burn')) * v.k) w.execute(api, h.foe); else api.status(h.foe, 'burn', v.n); }),
  // Volt
  r('volt', 'frost', 'superconduct', 'Superconduct', { n: up(2) }, v => `Every other foe is brought up to the target's Frost. With nobody else around, the target takes ${v.n} Frost.`, 'Physics, but on your side for once.', ['frost', 'crowd'],
    (api, h, { v }) => { const o = others(api, h.foe), n = st(h.foe, 'frost') || (frozen(h.foe) ? STATUS.frost.at - 1 : 1); if (!o.length) return api.status(h.foe, 'frost', v.n); for (const f of o) if (st(f, 'frost') < n && !frozen(f)) api.status(f, 'frost', n - st(f, 'frost')); }),
  r('volt', 'rot', 'contagion', 'Contagion', { n: up(3) }, v => `Every other foe is brought up to the target's Rot. With nobody else around, the target takes ${v.n} Rot.`, 'Cover your mouth. Or do not.', ['rot', 'crowd'],
    (api, h, { v }) => { const o = others(api, h.foe), n = Math.max(1, st(h.foe, 'rot')); if (!o.length) return api.status(h.foe, 'rot', v.n); for (const f of o) if (st(f, 'rot') < n) api.status(f, 'rot', n - st(f, 'rot')); }),
  r('volt', 'blood', 'defibrillate', 'Defibrillate', { heal: up(3), at: 30, c: k => +(.03 * k).toFixed(3) }, v => `Below ${v.at} Cover it heals ${v.heal}, once per room. Otherwise it charges the amp by ${Math.round(v.c * 100)}%.`, 'Clear. No, really, move.', ['blood', 'amp'],
    (api, h, { v, w }) => { if (cover(api) < v.at && w.mark({ uid: 'you' }, 'defib')) api.heal(v.heal); else w.sideCharge(api, v.c); }),
  r('volt', 'gold', 'live_wire', 'Live Wire', { cap: up(40) }, v => `Shocks every foe for 1 damage per 3 swag you hold, up to ${v.cap}.`, 'Gold conducts beautifully. So do they.', ['gold', 'crowd'],
    (api, h, { v }) => all(api, dmg(Math.min(v.cap, 5 + Math.floor(swag(api) / 3))), 'live_wire', 'volt')),
  r('volt', 'echo', 'feedback', 'Feedback', { dmg: up(24), beats: 3 }, v => `The bolt comes back on each of the next ${v.beats} beats and hits a random foe for ${v.dmg}.`, 'Point it at the speaker. Good. Now closer.', ['echo', 'crowd'],
    (api, h, { v }) => { for (let i = 1; i <= v.beats; i++) api.after(i, () => { const l = foes(api); if (l.length) api.damage(l[Math.floor(api.rand() * l.length)], dmg(v.dmg), { source: 'feedback', element: 'volt' }); }); }),
  r('volt', 'void', 'rolling_blackout', 'Rolling Blackout', { dmg: up(60), n: 4 }, v => `Hits the weakest foe for ${v.dmg}. If that kills it, it hits the next weakest, up to ${v.n} in all.`, 'The city apologises for the inconvenience.', ['void', 'crowd'],
    (api, h, { v }) => { for (let i = 0; i < v.n; i++) { const f = weakest(foes(api)); if (!f) return; api.damage(f, dmg(v.dmg), { source: 'rolling_blackout', element: 'void' }); if (living(f)) return; } }),
  // Frost
  r('frost', 'rot', 'numb', 'Numb', { n: up(1), cap: up(5) }, v => `The target takes ${v.n} Frost, and 1 more for every 3 Rot on it, up to ${v.cap} in all.`, 'It cannot feel its anything.', ['frost', 'rot'],
    (api, h, { v }) => api.status(h.foe, 'frost', Math.min(v.cap, v.n + Math.floor(st(h.foe, 'rot') / 3)))),
  r('frost', 'blood', 'cold_blood', 'Cold Blood', { g: up(1), f: up(4) }, v => `Gives you ${v.g} Guard, or ${v.f} if the target is frozen.`, 'You were never warm.', ['frost', 'blood', 'guard'],
    (api, h, { v }) => api.guard(frozen(h.foe) ? v.f : v.g)),
  r('frost', 'gold', 'frozen_assets', 'Frozen Assets', { swag: up(2), n: up(1) }, v => `A frozen target drops ${v.swag} swag, once per foe and room. If it is not frozen it takes ${v.n} Frost.`, 'The lawyers are frozen too.', ['frost', 'gold'],
    (api, h, { v, w }) => { if (!frozen(h.foe)) api.status(h.foe, 'frost', v.n); else if (w.mark(h.foe, 'assets')) api.swag(v.swag); }),
  r('frost', 'echo', 'cold_front', 'Cold Front', { n: up(1) }, v => `Every foe takes ${v.n} Frost now and ${v.n} more two beats later.`, 'Tomorrow: more of the same.', ['frost', 'echo', 'crowd'],
    (api, h, { v }) => { const go = () => { for (const f of foes(api)) api.status(f, 'frost', v.n); }; go(); api.after(2, go); }),
  r('frost', 'void', 'absolute_zero', 'Absolute Zero', { at: k => +(.35 * k).toFixed(2), n: up(2) }, v => `Finishes a frozen target below ${Math.round(v.at * 100)}% health, elites and bosses below half of that. If it is not frozen it takes ${v.n} Frost.`, 'Nothing moves. Nothing ever will.', ['frost', 'void'],
    (api, h, { v, w }) => { if (!frozen(h.foe)) api.status(h.foe, 'frost', v.n); else if (share(h.foe) < v.at * (big(h.foe) ? .5 : 1)) w.execute(api, h.foe); }),
  // Rot
  r('rot', 'blood', 'leech', 'Leech', { at: 10, n: up(1), d: up(2) }, v => `Heals ${v.n} Cover if there are at least ${v.at} Rot in the room, once per bar. Otherwise it adds ${v.d} Rot.`, 'Medicine was never this honest.', ['rot', 'blood'],
    (api, h, { v, w }) => { if (foes(api).reduce((s, f) => s + st(f, 'rot'), 0) >= v.at) w.bleed(api, v.n); else api.status(h.foe, 'rot', v.d); }, { limit: 'bar' }),
  r('rot', 'gold', 'embezzle', 'Embezzle', { swag: up(2), at: 10, n: up(1) }, v => `A target with ${v.at} Rot or more hands over ${v.swag} swag, once per foe and room. With less it takes ${v.n} Rot.`, 'It is not theft if they are too weak to count.', ['rot', 'gold'],
    (api, h, { v, w }) => { if (st(h.foe, 'rot') < v.at) api.status(h.foe, 'rot', v.n); else if (w.mark(h.foe, 'embezzle')) api.swag(v.swag); }),
  r('rot', 'echo', 'fester', 'Fester', { min: up(2), cap: up(6) }, v => `One bar later the Rot on the target grows by half, by at least ${v.min} and at most ${v.cap}.`, 'Do not poke it. Fine. Poke it.', ['rot', 'echo'],
    (api, h, { v }) => api.after(perBar(api), () => { if (living(h.foe)) api.status(h.foe, 'rot', Math.max(v.min, Math.min(v.cap, Math.floor(st(h.foe, 'rot') / 2)))); }), { limit: 'bar' }),
  r('rot', 'void', 'terminal', 'Terminal', { k: k => +k.toFixed(2), n: up(2) }, v => `Finishes the target if its health in per cent is below ${v.k > 1 ? `${v.k} times ` : ''}its Rot, half of that for elites and bosses. Otherwise it adds ${v.n} Rot.`, 'The doctor will see you never.', ['rot', 'void'],
    (api, h, { v, w }) => { if (share(h.foe) * 100 < st(h.foe, 'rot') * v.k * (big(h.foe) ? .5 : 1)) w.execute(api, h.foe); else api.status(h.foe, 'rot', v.n); }),
  // Blood
  r('blood', 'gold', 'hush_money', 'Hush Money', { cost: 2, n: up(1), keep: 20 }, v => `Buys ${v.n} Cover for ${v.cost} swag when you are hurt, once per bar. It never touches your last ${v.keep} swag.`, 'You saw nothing. Here is a receipt for nothing.', ['blood', 'gold'],
    (api, h, { v, w }) => { if (cover(api) >= coverMax(api) || swag(api) < v.keep + v.cost) return; if (w.bleed(api, v.n)) api.swag(-v.cost); }, { limit: 'bar' }),
  r('blood', 'echo', 'heartbeat', 'Heartbeat', { n: up(1), beats: 2 }, v => `For the next ${v.beats} beats, every note you hit on the beat gives ${v.n} Guard.`, 'Boom. Boom. Still here. Annoying, is it not?', ['blood', 'echo', 'guard'],
    (api, h, { v, w }) => { w.heart = { until: api.beat + v.beats + .2, n: v.n }; }, { limit: 'bar' }),
  r('blood', 'void', 'blood_price', 'Blood Price', { cost: 1, k: k => +(.08 * k).toFixed(3), floor: 15 }, v => `Costs you ${v.cost} Cover and takes ${Math.round(v.k * 100)}% of the target's full health, a third of that from elites and bosses. Once per bar, and never below ${v.floor} Cover.`, 'Sign here. And here. And in red here.', ['blood', 'void'],
    (api, h, { v }) => { if (cover(api) <= v.floor) return; pay(api, v.cost, v.floor, 'Blood Price'); api.damage(h.foe, h.foe.max * v.k * (big(h.foe) ? 1 / 3 : 1), { source: 'blood_price', element: 'void' }); }, { limit: 'bar' }),
  // Gold
  r('gold', 'echo', 'compound_interest', 'Compound Interest', { per: 40, cap: up(4) }, v => `One bar later you earn 1 swag for every ${v.per} you hold, at least 1 and at most ${v.cap}. Once per room.`, 'Money makes money. You just hold it at gunpoint.', ['gold', 'echo'],
    (api, h, { v }) => api.after(perBar(api), () => { const n = Math.min(v.cap, Math.max(1, Math.floor(swag(api) / v.per))); api.swag(n); }), { limit: 'room' }),
  r('gold', 'void', 'hostile_takeover', 'Hostile Takeover', { at: k => +(.3 * k).toFixed(2), per: dmg(30), cap: 10 }, v => `Buys out a target below ${Math.round(v.at * 100)}% health: it is gone, for 1 swag per ${v.per} health it had left. Never spends more than ${v.cap}, and bosses are not for sale.`, 'Everybody has a number. Yours was six.', ['gold', 'void'],
    (api, h, { v, w }) => { if (h.foe.boss || share(h.foe) >= v.at) return; const cost = Math.max(1, Math.ceil(h.foe.hp / v.per)); if (cost > v.cap || swag(api) < cost) return; if (w.execute(api, h.foe)) api.swag(-cost); }),
  r('echo', 'void', 'deja_vu', 'Deja Vu', {}, () => 'Sets off the last pair that reacted once more, on whoever is in front now.', 'Sets off the last pair that reacted once more.', ['echo', 'void', 'chord'],
    (api, h, { w }) => { const p = w.lastPair; if (p) w.react(api, p.id, h, p.lanes, true); }),
  // The same rune twice
  r('any', 'any', 'resonance', 'Resonance', {}, () => 'A chord on two frets with the same rune makes both strike a second time.', 'Two of a kind beats one of a kind. Look it up.', ['chord'],
    (api, h, { w, lanes }) => { for (const l of lanes) w.strike(api, l, h); }),
  // Triads
  { ...r('ember', 'frost', 'meltdown', 'Meltdown', { dmg: up(8), max: 30 }, v => `All Burn and Frost in the room is used up, and every foe takes ${v.dmg} damage for each point of it, for up to ${v.max} points.`, 'The manual says "do not". The manual is on fire.', ['burn', 'frost', 'crowd'],
    (api, h, { v, w }) => { let n = 0; for (const f of foes(api)) { n += w.spend(api, f, 'burn', 99); const c = st(f, 'frost'); if (c) { n += c; api.status(f, 'frost', -c); } } all(api, dmg(v.dmg * Math.min(v.max, n)), 'meltdown', 'ember'); }), of: ['ember', 'frost', 'volt'], triad: true, limit: 'bar' },
  { ...r('rot', 'blood', 'last_rites', 'Last Rites', { at: k => +(.3 * k).toFixed(2) }, v => `Finishes every foe below ${Math.round(v.at * 100)}% health, elites and bosses below half of that, and heals 1 Cover for each. Once per room.`, 'Any last words? Too late.', ['rot', 'blood', 'void'],
    (api, h, { v, w }) => { for (const f of foes(api)) if (share(f) < v.at * (big(f) ? .5 : 1) && w.execute(api, f)) api.heal(1); }), of: ['rot', 'blood', 'void'], triad: true, limit: 'room' },
  { ...r('gold', 'volt', 'jackpot', 'Jackpot', { swag: up(2), c: .1 }, v => `Pays ${v.swag} swag, charges the amp by ${Math.round(v.c * 100)}% and hands you a random power. Once per room.`, 'The machine is rigged. You rigged it.', ['gold', 'power', 'amp'],
    (api, h, { v, w }) => { api.swag(v.swag); w.sideCharge(api, v.c); api.bank(w.randomPower(api)); }), of: ['gold', 'volt', 'echo'], triad: true, limit: 'room' },
  { ...r('frost', 'echo', 'stop_the_clock', 'Stop The Clock', { n: STATUS.frost.at }, v => `Adds ${v.n} Frost to every foe, which freezes most of them solid. Once per room.`, 'You always hated Mondays.', ['frost', 'echo', 'crowd'],
    (api, h, { v }) => { for (const f of foes(api)) if (!frozen(f)) api.status(f, 'frost', v.n); }), of: ['frost', 'echo', 'void'], triad: true, limit: 'room' },
  { ...r('ember', 'rot', 'epidemic', 'Epidemic', { min: up(6) }, v => `Doubles the Burn and the Rot on the target, by at least ${v.min} each. Once per room.`, 'Patient zero says hello.', ['burn', 'rot', 'echo'],
    (api, h, { v }) => { for (const s of ['burn', 'rot']) api.status(h.foe, s, Math.max(v.min, st(h.foe, s))); }), of: ['ember', 'rot', 'echo'], triad: true, limit: 'room' },
];
export const REACTION = Object.fromEntries(REACTIONS.map(x => [x.id, x]));
export const TRIADS = REACTIONS.filter(x => x.triad);
const PAIR = new Map(); for (const x of REACTIONS) if (!x.triad && x.id !== 'resonance') { PAIR.set(x.of.join('+'), x.id); PAIR.set([...x.of].reverse().join('+'), x.id); }
/** Reaction id for two elements played together, whichever way round. */
export const pairId = (a, b) => a === b ? 'resonance' : PAIR.get(`${a}+${b}`) || null;
