import { rng } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { ACTS } from './heat.js';

/**
 * Songs on the table at each stop. Every offer has an angle (tempo, length, difficulty, familiarity) and a price to match, so choosing a
 * song is a decision about the run and not only about taste. `fit` returns a cost: lower suits the angle better.
 */
export const ANGLES = [
  { id: 'quick', name: 'In And Out', why: e => `Short. Fewer chances to be recognised: lose 30% less Cover.`, fx: { damage: .7 }, fit: e => e.dur ? Math.max(0, e.dur - 130) / 25 : 3 },
  { id: 'fast', name: 'Getaway Tempo', why: e => `${e.bpm ? `${Math.round(e.bpm)} bpm` : 'Quick feet'}. 20% more swag.`, fx: { swag: 1.2 }, fit: e => e.bpm ? Math.max(0, 142 - e.bpm) / 12 : 3 },
  { id: 'nasty', name: 'High Stakes', why: () => 'The hardest one here. 45% more swag.', fx: { swag: 1.45 }, q: 1, fit: () => 0 },
  { id: 'soft', name: 'Soft Target', why: () => 'The gentlest one here. 20% less swag.', fx: { swag: .8 }, q: 0, fit: () => 0 },
  { id: 'stranger', name: 'Total Stranger', why: () => 'You have never played it. Finish it for an extra reroll.', fx: { rerolls: 1 }, ok: (e, s) => !s?.plays, fit: () => 0 },
  { id: 'accomplice', name: 'Old Accomplice', why: (e, s) => `You know this one${s?.bestPercent ? ` (best ${Math.round(s.bestPercent)}%)` : ''}. Finish it to recover 4 Cover.`, fx: { cover: 4 }, ok: (e, s) => s?.clears > 0, fit: (e, s) => Math.max(0, 5 - s.clears) * .4 },
  { id: 'long', name: 'The Long Con', why: () => 'Long. Plenty of time to empty the safe: 35% more swag.', fx: { swag: 1.35 }, ok: e => !e.dur || e.dur >= 225, fit: e => e.dur ? Math.max(0, 270 - e.dur) / 25 + Math.max(0, e.dur - 400) / 40 : 3 },
  { id: 'slow', name: 'Slow Burn', why: e => `${e.bpm ? `${Math.round(e.bpm)} bpm` : 'Unhurried'}. Finish it to recover 3 Cover.`, fx: { cover: 3 }, ok: e => !e.bpm || e.bpm < 96, fit: e => e.bpm ? Math.max(0, e.bpm - 82) / 8 : 3 },
];
const WHOLE = new Set(['quick', 'long']);
export const ANGLE = Object.fromEntries(ANGLES.map(a => [a.id, a]));

/**
 * @param {{pool:object, stats:Object, seed:string, n:number, q:[number,number], used:Map<string,number>, lastArtist?:string, length:'quick'|'full', boss?:boolean, clip?:boolean, set?:number}} o   clip: only a piece of the song is played, so its length says nothing. set: songs per offer
 * @returns {{songId:string, angle:string, more?:string[]}[]}
 */
export function makeOffers({ pool, stats, seed, n, q, used, lastArtist = '', length = 'full', boss = false, clip = false, set = 1 }) {
  const from = pool.gigs(12), N = from.length; if (!N) return []; const r = rng(seed), out = [], here = new Set(), artists = new Set([lastArtist]), cap = length === 'quick' ? 215 : 330;
  const angles = r.shuffle(clip ? ANGLES.filter(a => !WHOLE.has(a.id)) : ANGLES).sort((a, b) => (b.id === 'nasty') * .3 - (a.id === 'nasty') * .3);
  for (const a of [...angles, ...angles]) {
    if (out.length >= n) break; let best = null, bc = Infinity; const want = a.q === undefined ? r.range(q[0], q[1]) : a.q ? q[1] : q[0];
    for (let i = 0; i < N; i++) {
      const e = from[i], s = stats[e.id]; if (here.has(e.id) && here.size < N) continue; if (a.ok && !a.ok(e, s)) continue; const x = N > 1 ? i / (N - 1) : .5;
      const c = Math.abs(x - want) * 9 + (x < q[0] - .08 || x > q[1] + .08 ? 4 : 0) + (used.get(e.id) || 0) * 25 + (artists.has(e.artist) ? 5 : 0) + a.fit(e, s) + (!clip && e.dur > cap ? (e.dur - cap) / 40 : 0) + (boss && s?.clears ? -1 : 0) + r() * 2.5;
      if (c < bc) { bc = c; best = e; }
    }
    if (!best || (out.length < n && out.some(o => o.angle === a.id && o.songId === best.id))) continue;
    out.push({ songId: best.id, angle: a.id }); here.add(best.id); artists.add(best.artist);
  }
  while (out.length < Math.min(n, 1)) out.push({ songId: r.pick(from).id, angle: 'soft' });
  // The rest of a set: songs of the same weight by somebody else, that nobody else on the table is using.
  if (set > 1) for (const o of out) { o.more = []; const at = from.findIndex(e => e.id === o.songId), by = new Set([from[at]?.artist]); while (o.more.length < set - 1) { let best = null, bc = Infinity; for (let i = 0; i < N; i++) { const e = from[i], c = Math.abs(i - at) / N * 9 + (here.has(e.id) || e.id === o.songId || o.more.includes(e.id) ? 30 : 0) + (by.has(e.artist) ? 4 : 0) + (used.get(e.id) || 0) * 3 + (e.measured ? 0 : 2) + r() * 3; if (c < bc) { bc = c; best = e; } } o.more.push(best.id); here.add(best.id); by.add(best.artist); } }
  return out;
}

/**
 * The line between a clean getaway and leaving fingerprints: a hit rate built from the player's own recent form on this difficulty, so a
 * Heist is as tense for somebody hitting 75% as for somebody hitting 98%. It works in misses, because one point means nothing at 75% and
 * everything at 98%: a harder song or a Contract allows more of them, a later act fewer.
 */
export function parFor({ history, difficulty, rating, average, sting = 0, act = 1, tight = 1 }) {
  const h = history.filter(x => x.difficulty === difficulty && !x.failed).slice(0, 15), w = Math.min(1, h.length / 5), form = h.length ? h.reduce((s, x) => s + x.percent, 0) / h.length : 80;
  const misses = Math.max(2.4, 100 - form) * w + 22 * (1 - w), allowed = misses * (1 + clamp((rating - average) * .13, -.3, .5) + sting * .09) * ACTS[act - 1].slack * tight; return Math.round(clamp(100 - allowed, 45, 98.5) * 2) / 2;
}
/** Cover lost for finishing a song below par, before angles, perks and heat. */
export const damageFor = (percent, par) => percent >= par ? 0 : 17 + 33 * (1 - Math.exp(-1.3 * (par - percent) / (100 - par)));
