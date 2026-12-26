import { goalAt } from '../../game/clip.js';
import { judge, crewPercent } from '../../modes/heist/crew.js';
import { overlap, overBoard } from '../band/place.js';
/** The sums behind crew-goal.js, without a page. */

/** [width, height, size of the letters] in rem, the best first. The last one has room for the number alone. */
export const SIZES = [[34, 6.6, 1.12], [29, 6.2, 1.06], [25, 5.8, 1], [21, 5.5, .94], [18, 5.1, .86], [15.5, 4.7, .79], [12.5, 3.2, .8]];
/**
 * A free place on stage: over no neck, not in the singing lane, on no box of the band HUD and not where the drummer's mirror hangs. As large as it fits and near the score.
 * Pure, in rem, origin top left. @param {object} P what place() in ui/band/place.js answered  @param {{aspect:number, rem?:number, mirror?:object|null}} o  @returns {{x,y,w,h,k}|null}
 */
export function goalSpot(P, { aspect, rem = 60, mirror = null }) {
  const W = aspect * rem, taken = [...P.cards, ...P.voices, P.score, P.crowd, P.call, mirror].filter(Boolean), top = P.lane ? P.lane.h * rem : 0, S = P.score || { x: W / 2, y: rem / 2, w: 0, h: 0 }, M = 1.2, air = .5; let best = null, cost = 1e9;
  for (const [w, h, k] of SIZES) for (let y = Math.max(M, top + air); y + h <= rem - M; y += .5) for (let x = M; x + w <= W - M; x += .5) {
    const c = (SIZES[0][0] - w) * 1.6 + Math.abs(x + w / 2 - S.x - S.w / 2) * .35 + Math.abs(y + h / 2 - S.y - S.h / 2) * .5; if (c >= cost) continue; const o = { x, y, w, h, k };
    if (!taken.some(t => overlap(o, t, -air)) && !P.boards.some(b => overBoard(o, b, aspect, rem))) { best = o; cost = c; }
  }
  return best;
}
/** How it stands right now, by the rules of the page afterwards. Null while there is nothing to say yet. @param {object[]} sessions in the order of goal.each */
export function standing(goal, sessions, t, { band = null, cheers = 0 } = {}) {
  let any = false; const each = goal.each.map(g => g.curve ? { ...g, points: Math.max(1, goalAt(g, t)) } : g), R = sessions.map((s, i) => { const st = s.state, done = st.hits + st.misses; if (!done || goal.each[i]?.idle || st.away) return { away: true }; any = true; return { percent: st.percent, score: st.score }; });
  if (!any) return null; const j = judge({ ...goal, each }, R, { unisons: band?.state?.unisons, harmonies: band?.chords, cheers }); return { percent: crewPercent(j, goal), ok: j.ok };
}
/** Which clip of several is on: {i, next: seconds until the next one, or Infinity}. */
export const clipAt = (starts, t) => { let i = 0; while (i + 1 < (starts?.length || 0) && starts[i + 1] <= t) i++; return { i, next: starts?.[i + 1] === undefined ? Infinity : starts[i + 1] - t }; };
