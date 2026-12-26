// Where the camera looks, by slot, and how the figure turns there. Heights in metres above the floor, angles in radians: 0 faces the camera, PI shows the back.
import { PIECES } from '../characters/wardrobe/index.js';
/** Extras that hang on somebody's back. A character's own ones are front or hip things unless they are listed here. */
const BACK = new Set(['bag', 'coal', 'bell', 'jerrycan', 'key', 'teaspoons', 'lifebuoy', 'lobsterpot', 'amp']), SHOULDER = new Set(['crow', 'gull']);
/** `spin`: once round in so many seconds. Else it sways about `yaw` by `sway`, there and back in `every` seconds. */
const WHOLE = { from: -.07, over: .04, wide: 1.75, spin: 26, dist: 6.4 };
export function shotFor({ kind, slot, who, wear }) {
  if (kind === 'guitar') return { from: 'knee', over: -.12, wide: 1.5, yaw: .12, sway: .42, every: 11, dist: 4.6 };
  if (slot === 'head') return { from: 'chest', over: .07, wide: .8, yaw: .10, sway: .95, every: 12, dist: 3.2 };
  if (slot === 'extra') { const k = wear?.extra; if (BACK.has(k)) return { from: 'knee', over: .06, wide: 1.3, yaw: 2.55, sway: .55, every: 12, dist: 4.8 }; return { from: 'knee', over: .06, wide: 1.3, yaw: SHOULDER.has(k) ? .5 : -.25, sway: SHOULDER.has(k) ? .5 : .75, every: 12, dist: 4.8 }; }
  return WHOLE;
}
/** What the picture has to hold: bottom, top and width. rig: joints of the bind pose, top: highest vertex. */
export function frameOf(shot, { knee, chest, top }) { const lo = shot.from === 'knee' ? knee : shot.from === 'chest' ? chest : shot.from, hi = top + shot.over; return { lo, hi, wide: shot.wide }; }
/**
 * Camera for a canvas of cw x ch that shows `frame` in the rectangle `r` (all CSS pixels): the optical axis goes through the middle of the rectangle, so nothing is stretched there.
 * @returns {{y, fov, ox, oy, ppm}} height of the axis, vertical field of view of the whole canvas in degrees, view offset, pixels per metre
 */
export function lens(frame, dist, r, cw, ch) {
  const h = frame.hi - frame.lo, ppm = Math.max(1, Math.min(r.h / h, r.w / frame.wide)); return { y: (frame.hi + frame.lo) / 2, fov: Math.atan(ch / ppm / 2 / dist) * 360 / Math.PI, ox: cw / 2 - (r.x + r.w / 2), oy: ch / 2 - (r.y + r.h / 2), ppm };
}
/** Until the screen has measured its hole: the right half, where every shop has it. */
export const usual = (cw, ch) => ({ x: cw * .42, y: ch * .14, w: cw * .55, h: ch * .66 });
/** The pieces beside the one on show, nearest first, in the direction the player is going. */
export function neighbours(keys, at, dir = 1, n = 3) { const i = keys.indexOf(at), out = []; if (i < 0) return out; for (const d of [dir, 2 * dir, -dir, 3 * dir].slice(0, n + 1)) { const k = keys[(i + d % keys.length + keys.length) % keys.length]; if (k !== at && !out.includes(k)) out.push(k); } return out.slice(0, n); }
export const knows = (who) => Object.hasOwn(PIECES, who);
