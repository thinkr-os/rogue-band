import { place, overlap, overBoard } from '../band/place.js';
/**
 * Where the drummer's mirror (or the bare "Camera on" sign) hangs in a full band: the largest of `sizes` that covers no highway, no singing lane and no box of the
 * band HUD: on the drummer's side of the stage, and never nearer to somebody else's highway than to their own. Pure maths in rem, origin top left. null = no room, and then there is no mirror, only the sign.
 *   {aspect, rem: window height in rem, necks, singers, seat: which highway is the drummer's, plan?: the boxes as the band HUD has really placed them}
 */
export const MIRROR = [25.5, 22, 19, 16.5, 14].map(w => [w, w * 9 / 16]), SIGN = [[13, 2.8]], /** The "Camera on" label that hangs under the mirror, in rem. */ LABEL = 2.5;
export function freeSpot({ aspect, rem = 60, necks = 1, singers = 0, seat = necks - 1, plan = null }, sizes = MIRROR) {
  const strict = sizes !== SIGN, foot = sizes === MIRROR ? LABEL : 0;
  const W = aspect * rem, plans = plan ? [plan] : (singers ? [false, true] : [false]).map(upper => place({ aspect, rem, necks, singers, upper })), taken = plans.flatMap(p => [...p.cards, ...p.voices, p.score, p.crowd, p.call].filter(Boolean)), boards = plans.flatMap(p => p.boards), lane = Math.max(0, ...plans.map(p => p.lane ? p.lane.h * rem : 0)), mid = plans[0].boards.map(b => (b[3] + b[4]) / 2 * W), want = seat >= necks - 1 ? W : seat <= 0 ? 0 : mid[seat], mine = (x) => !strict || mid.every(m => Math.abs(m - x) >= Math.abs(mid[seat] - x) - .01), M = 1.2, air = .5;
  let best = null, cost = 1e9; for (const [w, h] of sizes) {
    for (let y = Math.max(M, lane + air); y + h + foot <= rem - M; y += .75) for (let x = M; x + w <= W - M; x += .75) { const c = Math.abs(x + w / 2 - want) + y * .35 + (sizes[0][0] - w) * 1.5; if (c >= cost || (mid[seat] !== undefined && !mine(x + w / 2))) continue; const o = { x, y, w, h }, all = { x, y, w, h: h + foot }; if (taken.some(t => overlap(all, t, -air)) || boards.some(k => overBoard(all, k, aspect, rem))) continue; best = o; cost = c; }
  }
  return best;
}
