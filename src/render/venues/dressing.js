/**
 * Gigs. The same places, dressed so a seven-night career never plays the same room twice: hour, weather, how wrecked the place
 * is, who has hung their flags. `order` is the suggested takeover order.
 * time: hours 0..24; weather: atmosphere name; damage 0..1; banners 0..1 how far your takeover has got; candles 0..1; banner: the words
 * on the cloth; pend: foundry only, false = the furnace is out; sweep: hours of daylight that pass during one song (outdoors).
 */
const D = (order, id, venue, name, blurb, o) => ({ order, id, venue, name, blurb, time: 23, weather: 'clear', damage: .3, banners: .3, candles: 1, pend: true, banner: '', ...o });
export const DRESSINGS = [
  D(1, 'foundry_pour', 'foundry', 'The First Pour', 'Forty people, one generator, a ladle that should not be lit.', { damage: .25, banners: .2, time: 23.2 }),
  D(2, 'coast_matinee', 'coast', 'Hijacked Matinee', 'Their festival. Your slot now. Daylight to dusk.', { time: 17.4, weather: 'clear', damage: 0, banners: .25, sweep: 3.2 }),
  D(3, 'cathedral_vespers', 'cathedral', 'Vespers', 'Deconsecrated in 1974. Reconsecrated tonight, by you.', { time: 19.2, damage: .1, banners: .45, candles: 1 }),
  D(4, 'foundry_strike', 'foundry', 'Strike Night', 'Rain through the roof, a queue outside, nobody leaving.', { damage: .85, banners: .6, time: 1.5, weather: 'storm', pend: false }),
  D(5, 'coast_gale', 'coast', 'Storm Warning', 'Force eight and rising. The promoter begged you to cancel.', { time: 20.6, weather: 'storm', damage: .35, banners: .65, sweep: 1.4 }),
  D(6, 'cathedral_blackmass', 'cathedral', 'Black Mass', 'Lightning in the rose window, a hole where the roof was.', { time: 0.5, weather: 'storm', damage: .9, banners: .85, candles: .7 }),
  D(7, 'coast_coronation', 'coast', 'Coronation', 'Every flag on the headland is yours. Golden hour, then forever.', { time: 18.6, weather: 'clear', damage: .1, banners: 1, sweep: 2.8 }),
  D(8, 'cabin_lastlight', 'cabin', 'Last Light', 'Fire lit, boat tied up, nobody for miles to complain.', { time: 17.9, damage: 0, banners: .2, sweep: 1.4 }),
  D(9, 'lookout_evening', 'lookout', 'Evening Over the Bay', 'The whole town can hear you. That was the idea.', { time: 15.9, damage: 0, banners: .3, sweep: 2.7 })
];
/**
 * d: an id, an object (merged over the entry with the same id, or over the venue's first), or null. Numbers are clamped so a bad save file
 * cannot break a build. An object that moves the clock but gives no sweep gets a sweep that suits the hour.
 */
export function resolveDressing(venue, d) {
  const id = typeof d === 'string' ? d : d?.id, base = DRESSINGS.find(x => x.id === id && x.venue === venue) || DRESSINGS.find(x => x.venue === venue), o = { ...base, ...(d && typeof d === 'object' ? d : {}) };
  const u = (v, f) => Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : f; o.time = Number.isFinite(+o.time) ? ((+o.time % 24) + 24) % 24 : base.time; for (const k of ['damage', 'banners', 'candles']) o[k] = u(o[k], base[k]);
  if (d && typeof d === 'object' && d.sweep === undefined && d.time !== undefined) o.sweep = o.time > 15 && o.time < 21.5 ? 2 : o.time < 12 && o.time > 4.5 ? 1.1 : .5; o.sweep ??= 0; return o;
}
/** Which light comes through the windows of an indoor venue. */
export const dayPhase = (h) => h > 7.2 && h < 17.6 ? 'day' : h > 5.3 && h < 20.2 ? 'dusk' : 'night';
export const isWet = (w) => w === 'rain' || w === 'storm', isStormy = (w) => w === 'storm';
