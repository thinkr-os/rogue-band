import { rng } from '../../core/rng.js';
import { ACTS } from '../../modes/heist/heat.js';
import { DISTRICT } from '../../modes/career/districts.js';
import { WHO, bossesOf, guardsOf } from '../../modes/heist/foes.js';
import { BOSS_IDS, HERO_IDS } from '../raid/heroes.js';
/** Where a run goes. `act` picks the districts (ACTS) and who may own them (modes/heist/foes.js), `raid` how tough foes are, `map` the layout. Quick runs skip the middle of the city. */
export const LEGS = {
  full: [{ act: 1, raid: 1, map: 'first' }, { act: 2, raid: 2, map: 'middle' }, { act: 3, raid: 3, map: 'last' }],
  quick: [{ act: 1, raid: 1, map: 'quick' }, { act: 3, raid: 2, map: 'quick' }],
};
export const LENGTHS = [{ id: 'full', name: 'The whole city', text: 'Three acts, about 13 stops to play, 40 to 50 minutes.', acts: 3 }, { id: 'quick', name: 'In and out', text: 'Two acts, about 6 stops to play, 15 to 25 minutes. Two picks after every job.', acts: 2 }];
export const legsOf = (length) => LEGS[length] || LEGS.full;
/** The act a run is in. Past the last one the encore begins: always the hard streets, one floor up each time. */
export const legOf = (r) => legsOf(r.length)[r.act - 1] || { act: 3, raid: 3, map: 'quick', encore: r.act - legsOf(r.length).length };
export const lastLeg = (r) => r.act >= legsOf(r.length).length;

/** Everything a view needs to know about somebody in the way: { id, name, title, text, they, them, she, taunt, venue, dressing }. Bosses, guards and the Heroes of the career. */
export const heroOf = (id) => { const d = WHO[id] || WHO.mascot; return { ...d.hero, she: d.hero.they === 'she', venue: d.venue, dressing: d.dressing }; };
export const isHero = (id) => BOSS_IDS.includes(id) && !!WHO[id];
export const isGuard = (id) => GUARDS.has(id); const GUARDS = new Set([1, 2, 3].flatMap(a => guardsOf(a)));
/** For sentences: She is, He is, It is. */
export const They = (h) => (h.they || 'they').replace(/^./, c => c.toUpperCase()), their = (h) => ({ she: 'her', he: 'his', it: 'its' })[h.they] || 'their';
export const venueOf = (id) => DISTRICT[id];
const ENCORES = ['They are still clapping. Somebody has to pay for that.', 'The city sent more people. The people sent for more people.', 'You could stop. You have never once stopped.', 'This street was not on the map. It is now, and it is on fire.', 'Even the pigeons are wearing earpieces.'];
export function actOf(r) { const leg = legOf(r), a = ACTS[leg.act - 1]; return leg.encore ? { ...a, name: `Encore ${leg.encore}`, text: ENCORES[(leg.encore - 1) % ENCORES.length], q: [.45, 1], venues: Object.keys(DISTRICT), heroes: HERO_IDS } : { ...a, heroes: bossesOf(leg.act) }; }
/** A guard for every High Security stop of an act, nobody twice in a row. `leg.act` 1 to 3; encores borrow from everywhere. */
export function castGuards(r, nodes) { const leg = legOf(r), x = rng(`${r.seed}:guards:${r.act}`), all = (leg.encore ? [1, 2, 3] : [leg.act]).flatMap(a => guardsOf(a)); let deck = []; for (const n of nodes) if (n.type === 'elite') { if (!deck.length) deck = x.shuffle(all); n.foe = deck.pop(); } }
/** Who waits at the end: a boss with a grudge first, then somebody this run has not met. */
export function castHero(r, grudges) {
  const a = actOf(r), leg = legOf(r), sore = grudges.find(g => g.kind === 'hero' && isHero(g.who) && !(r.heroes || []).includes(g.who) && (leg.encore || (g.act === leg.act || (r.length === 'quick' && g.act === 2 && leg.act === 3)))); if (sore) return sore.who;
  const x = rng(`${r.seed}:act:${r.act}`), fresh = a.heroes.filter(h => !(r.heroes || []).includes(h)), recent = a.heroes.filter(h => !(r.heroes || []).slice(-2).includes(h)); return x.pick(fresh.length ? fresh : recent.length ? recent : a.heroes);
}
