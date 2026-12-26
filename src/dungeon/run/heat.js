import { raidRules } from '../raid/rooms.js';
import { rng } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { allFoes, foeDef } from '../raid/foes.js';
import { dealTraits, withTraits } from './traits.js';
/**
 * Heat 0 to 20. Win at the top level you have to open the next one. Levels add up: Heat 6 has rules 1 to 6 in force.
 *   run     read by the run itself: shop, rest, choices, coverMax, grudge, hero (traits every boss brings)
 *   law     overrides raidRules() when the dungeon is built: dmg, traits, eliteTraits, encore, traps, ambushes
 *   elite   traits for every elite, put on after the dungeon is built (dressDungeon), so the scouting report shows them too
 *   foes    more people in every Corridor and Trap, added in the same place
 *   hooks   an Effect for the Raid, ordered before anything the player owns
 */
export const HEAT = [
  { level: 0, name: 'Cold Case', text: 'Nobody knows you are in town.' },
  { level: 1, name: 'Somebody Talked', text: 'Every song starts with the Alarm at 1.', law: { alarm: 1 } },
  { level: 2, name: 'Price Of Fame', text: 'Shops charge 20% more.', run: { shop: 1.2 } },
  { level: 3, name: 'Hired Muscle', text: 'Elite foes arrive behind a shield.', elite: ['shielded'] },
  { level: 4, name: 'Undercover Fans', text: 'Attacks that land cost 10% more Cover.', law: { dmg: 1.1 } },
  { level: 5, name: 'They Practise Too', text: 'Every boss has learned a trait. The map says which.', run: { hero: 1 } },
  { level: 6, name: 'Light Sleeper', text: 'Hideouts heal a quarter less.', run: { rest: .75 } },
  { level: 7, name: 'Hard Feelings', text: 'A foe that follows you into the next room gets a tenth of its health back.', hooks: { foeSpawn(api, c) { const f = c.foe; if (c.followed && f?.hp > 0) f.hp = Math.min(f.max, f.hp + f.max * .1); } } },
  { level: 8, name: 'Slim Pickings', text: 'One less card to choose from after ordinary gigs.', run: { choices: -1 } },
  { level: 9, name: 'Long Memory', text: 'Clean rooms calm the Alarm only half as much.', hooks: { modAlarm: (api, c) => c.n < 0 ? c.n / 2 : undefined } },
  { level: 10, name: 'Everyone Knows Your Name', text: 'Every elite foe has a trait.', law: { eliteTraits: 1 } },
  { level: 11, name: 'Thin Walls', text: 'You have 10 less Cover.', run: { coverMax: -10 } },
  { level: 12, name: 'The Long Version', text: 'Bosses and guards have one phase more, and it is the worst one.', law: { encore: true } },
  { level: 13, name: 'Night Shift', text: 'Every Ambush opens with the lights out.', hooks: { roomEnter: (api, c) => { if (c.room?.type === 'ambush') api.sabotageSelf('blackout'); } } },
  { level: 14, name: 'Old Friends', text: 'New grudges start one grade worse.', run: { grudge: 1 } },
  { level: 15, name: 'Extra Shifts', text: 'One more foe in every Corridor and every Trap.', foes: 1 },
  { level: 16, name: 'Fire Drill', text: 'The Alarm goes up by 1 when half the rooms are behind you.', hooks: { raidStart(api, c, self) { self.total = c.dungeon?.rooms?.length || 6; }, roomEnter(api, c, self) { if (!self.done && (c.i ?? c.room?.i ?? 0) >= (self.total || 6) / 2) { self.done = true; api.alarm(1); } } } },
  { level: 17, name: 'Renovations', text: 'Far more Traps and Ambushes, far fewer quiet Corridors.', law: { traps: 1.7, ambushes: 1.4 } },
  { level: 18, name: 'All Hands', text: 'The Alarm never drops below 2.', hooks: { bar: (api) => { const a = +api.state?.alarm || 0; if (a < 2) api.alarm(2 - a); } } },
  { level: 19, name: 'The Whole Committee', text: 'Bosses have a second trait.', run: { hero: 1 } },
  { level: 20, name: 'The City Wants You Gone', text: 'Half of all ordinary foes have a trait.', law: { traits: .5 } },
];
export const MAX_HEAT = HEAT.length - 1;
/**
 * How hard a whole run is at Heat 0, by act of the raid. The raid sizes its foes for a single song without a build; a run has a dozen stops, two dozen
 * things on the guitar and a night to recover in, so its foes are stronger than that. These are the only knobs of the run's difficulty besides Heat.
 * Set with bots that hit 85%, 92% and 97% of the notes; what they win is in docs/ROGUELIKE.md, and `node src/dungeon/sim/cli.mjs` measures it again.
 */
export const PRESSURE = {
  hp: [1.15, 1.45, 1.6], dmg: [3.45, 6, 6.1],
  ref: .94, down: { hp: .8, dmg: 2.2 },                          // below ref: per 1.0 of `par`, on top of what the raid does with par itself
  up: { hp: [.6, .7, .8], dmg: [.36, .66, .76] },                   // above it, by act: exponents of how many times fewer notes this person misses than somebody at ref
  shy: { at: .8, hp: 1, dmg: 3 },                                  // below this somebody is still finding the frets: per 1.0 of par, they get this much more air
  heat: { hp: [.15, .3, .35], dmg: [.9, 1.6, 1.6], curve: .7 },    // by act, at Heat 20, and how early it comes. Mostly damage: health on a boss costs nights, and there are only three
  fury: .3,                                                        // damage per time this act's boss was left standing, see furyUp()
  quick: { hp: 1.17, dmg: 1.6 }, length: .6,                      // a quick run has less time to go wrong; how much of a song's length is taken out again, see stretch()
};
const pc = (l) => l.map(x => `${Math.round(x * 100)}%`), and = ([a, b, c]) => `${a}, ${b} and ${c}`;
export const HEAT_FOOTNOTE = `Every level also makes all foes a little tougher and a good deal stronger. At Heat 20 they have ${and(pc(PRESSURE.heat.hp))} more health in the three acts, and hit ${and(pc(PRESSURE.heat.dmg))} harder.`;
/** A six minute song has twice the rooms of a three minute one. It should be a longer job, not twice as deadly and twice as rich: 1 at four minutes, .66 at eight, 1.5 at two. */
export const stretch = (seconds) => seconds > 0 ? (240 / clamp(seconds, 75, 900)) ** PRESSURE.length : 1;
const press = (k, act, par) => { const P = PRESSURE, x = par > 0 ? clamp(par, .6, .99) : P.ref, d = x - P.ref; return P[k][act - 1] * (d > 0 ? ((1 - P.ref) / (1 - x)) ** P.up[k][act - 1] : 1 + d * P.down[k]) * (1 - Math.max(0, P.shy.at - x) * P.shy[k]); };
/** How well this person usually plays on a difficulty, 0..1, from the last dozen songs in any mode. Foes are sized to it. 78% is assumed until there is something to go by, and counts for less with every song. */
export function parOf(history, difficulty) {
  let sum = 0, n = 0, w = 1; for (const h of history || []) { if (h.difficulty !== difficulty || h.mode === 'party' || h.mode === 'practice' || !(h.percent > 0)) continue; sum += Math.min(100, h.percent) / 100; if (++n >= 12) break; }
  w = 1 - n / 12; return Math.round((sum + .78 * w) / (n + w) * 1000) / 1000;
}
/** How much tougher and stronger Heat makes everybody, on top of its rules. */
const heatUp = (k, level, act) => 1 + PRESSURE.heat[k][act - 1] * (Math.max(0, level) / MAX_HEAT) ** PRESSURE.heat.curve;
/** So many nights a boss gives you. Still standing after the last one: the job is over. Without an end a careful player wins every run by patience, whatever the boss hits for. */
export const NIGHTS = 3;
/** A boss who was left standing hits harder every time. */
export const furyUp = (tries) => (1 + PRESSURE.fury) ** Math.min(20, Math.max(0, tries));
const MULT = new Set(['shop', 'rest']);
const upTo = (level) => HEAT.slice(1, Math.max(0, Math.min(MAX_HEAT, level)) + 1);

/** What Heat does to the run between the songs. */
export function heatRules(level) {
  const o = { shop: 1, rest: 1, choices: 0, coverMax: 0, grudge: 0, hero: 0 };
  for (const h of upTo(level)) for (const k in h.run || {}) o[k] = MULT.has(k) ? o[k] * h.run[k] : o[k] + h.run[k]; return o;
}
/**
 * The `rules` for buildDungeon: the Raid's own table is switched off, so that the sentences above are the whole truth.
 * encore: acts past the end. seconds: how long the song is. par: see parOf(). fury: how often this boss was left standing. quick: a run of the short kind.
 */
export function raidLaw(level, act = 1, { encore = 0, par = 0, fury = 0, quick = false, seconds = 0 } = {}) {
  const q = quick ? PRESSURE.quick : { hp: 1, dmg: 1 };
  const o = { ...raidRules(0, act), hp: press('hp', act, par) * q.hp * heatUp('hp', level, act) * (1 + .16 * encore), dmg: press('dmg', act, par) * q.dmg * stretch(seconds) * heatUp('dmg', level, act) * furyUp(fury) * (1 + .1 * encore), ...(par > 0 ? { par } : {}) };
  for (const h of upTo(level)) for (const k in h.law || {}) o[k] = k === 'dmg' ? o[k] * h.law[k] : k === 'traps' || k === 'ambushes' || k === 'eliteTraits' || k === 'traits' ? Math.max(o[k], h.law[k]) : h.law[k];
  if (encore >= 2) { o.encore = true; o.traits = Math.max(o.traits, .25); } return o;
}
/** The traits a boss brings to this run and act. The map shows them before the song is picked. */
export const heroTraits = (seed, act, level) => dealTraits(`${seed}:hero:${act}`, heatRules(level).hero);
/** Every room of a dungeon, the ones behind doors included. */
export function* roomsOf(dungeon) { for (const room of dungeon.rooms) { yield room; for (const d of room.doors || []) if (d.to && d.to !== dungeon.rooms[d.to.i]) yield d.to; } }
/** Puts on what buildDungeon does not know about. Changes the dungeon and returns it. */
export function dressDungeon(dungeon, level) {
  const on = upTo(level), extra = on.flatMap(h => h.elite || []), more = on.reduce((n, h) => n + (h.foes || 0), 0); if (extra.length) for (const room of roomsOf(dungeon)) room.foes = room.foes.map(ref => foeDef(ref)?.kind === 'elite' ? withTraits(ref, extra) : ref);
  if (more) { const pool = allFoes().filter(d => d.kind === 'ordinary' && d.acts[dungeon.act - 1] > 0 && d.hp * (d.pack || 1) <= 3 && !d.quiet && !d.aura); for (const room of new Set(roomsOf(dungeon))) if (room.type === 'corridor' || room.type === 'trap') for (let i = 0; i < more; i++) { const r = rng(`${dungeon.seed}:shift:${room.id}:${i}`), l = pool.filter(d => !room.foes.some(f => foeDef(f)?.id === d.id)); if (l.length) { const d = r.pick(l); room.foes = [...room.foes, r() < dungeon.rules.traits ? withTraits(d.id, dealTraits(`${dungeon.seed}:${room.id}`, 1)) : d.id]; } } }
  return dungeon;
}
/** The rest of Heat, as Effects for the Raid's hook runner. */
export const heatEffects = (level) => upTo(level).filter(h => h.hooks).map(h => ({ id: `heat:${h.level}`, name: h.name, text: h.text, order: -10, hooks: h.hooks }));

export const heatView = (top, beaten = {}) => HEAT.map(h => ({ level: h.level, name: h.name, text: h.text, unlocked: h.level <= top, beaten: !!beaten[h.level], lockText: h.level <= top ? null : `Pull off a Heist at Heat ${h.level - 1}`, bonus: h.level ? `+${h.level * 10}% score, +${h.level * 12}% favours` : '' }));
