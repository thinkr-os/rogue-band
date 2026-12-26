/**
 * Highway framing and HUD safe zones. Pure maths, no three, no DOM: safe to import from the UI or from Node.
 *
 *   import { highwayLayout } from '../render/highway/layout.js';
 *   const L = highwayLayout({ aspect: innerWidth / innerHeight, mode: 'solo', tilt: settings.v.highwayTilt });
 *   place(scoreEl, L.zones.hudLeft);            // {x, y, w, h}, all 0..1, origin top-left
 *
 * All rects are normalised to the viewport (x/w by width, y/h by height). mode: 'solo' | 'duo' | 'battle' (player + small rival board).
 * Everything inside `zones` is guaranteed clear of every board, its rails, hit flames and rail lightning.
 * `keepOut` lists what must stay uncovered: one trapezoid per board as [x0Top, x1Top, yTop, x0Bottom, x1Bottom, yBottom].
 *
 * zones (null when a mode has no room for it; duo at 16:9 has neither hudLeft nor hudRight, use sideLeft and sideRight there):
 *   top        thin strip along the top edge: song title, progress, practice info
 *   hudLeft    lower-left block: score, multiplier, streak                     (player 1)
 *   hudRight   lower-right block: rock meter, Villainy, loot slots             (player 1; in 'duo' the same for player 2; in 'battle' it sits under the rival)
 *   sideLeft   tall block above hudLeft: lyrics, modifiers, second-screen info
 *   sideRight  tall block above hudRight
 *   banner     centred over the far end of the player board: streak calls, "VILLAINY READY", countdowns
 *   foes       only with {raid: true}: over the far end, where the highway draws the waiting foes. The banner then ends above it.
 *   rival      above the rival board: rival name, score, meter ('battle' only)
 *   centre     between the two boards ('duo' only)
 *
 * The highway itself draws: judgement words just below the strike line (settings.judgementText), the multiplier glow on the rails, the shred counter
 * and section names on the board. The HUD does not need to repeat those over the board.
 */
import { clamp, lerp } from '../../core/math.js';

/** Board space: x across (lane pitch 1, centre 0), y up out of the board, d forward from the strike line. */
export const BOARD = {
  laneW: 1, half: 2.62, railW: .34,
  fullW: 5.92,          // rail to rail
  zs: 9,                // camera depth of the strike line
  zf: 30,               // camera depth of the far end
  length: 21,           // zf - zs
  behind: 2.2,          // how far the board continues towards the player past the strike line
};
const SPAN = .485;      // strike-to-horizon height of a full-size board at tilt .5, in screen heights
const WIDTH = .72;      // rail-to-rail width at the strike line of a full-size board, in screen heights
const FLAME = .16;      // clearance above the strike line sides for flames and sparks, in screen heights * scale

/** Lookahead in seconds and board speed (units/s) for settings.noteSpeed 1..10. */
export const lookahead = (noteSpeed) => 3.2 / (.55 + clamp(noteSpeed, .1, 12) * .17);
export const boardSpeed = (noteSpeed) => BOARD.length / lookahead(noteSpeed);

function boardView({ aspect, cx, strikeY, scale, tilt, curve }) {
  const { zs, zf, fullW } = BOARD, f = WIDTH * scale * zs / fullW, span = SPAN * scale * lerp(.76, 1.24, clamp(tilt));
  const drop = curve * 3, h = (span / f + drop / zf) / (1 / zs - 1 / zf);
  const horizon = strikeY - f * h / zs;
  // clip = [sx*x + ox*Z, sy*(y-h) + oy*Z, Z]; ndc +y up
  return { cx, strikeY, scale, topY: strikeY - span, f, h, drop, horizon, aspect, sx: 2 * f / aspect, sy: 2 * f, ox: cx * 2 - 1, oy: 1 - horizon * 2 };
}
/** Board space -> normalised screen (origin top-left). Ignores momentary shakes. */
export function boardToScreen(v, x, y, d, out = { x: 0, y: 0, scale: 0 }) {
  const Z = BOARD.zs + d, k = Math.max(0, d / BOARD.length), yy = y - v.drop * k * k;
  out.x = v.cx + v.f * x / Z / v.aspect; out.y = v.horizon + v.f * (v.h - yy) / Z; out.scale = v.f / Z;
  return out;
}
const edgeAt = (v, y) => { // half-width (screen widths) of rails + glow at screen height y
  const Z = clamp(v.f * v.h / Math.max(1e-4, y - v.horizon), 4, BOARD.zf); return v.f * (BOARD.fullW / 2 + .22) / Z / v.aspect;
};
const rect = (x0, y0, x1, y1) => x1 - x0 < .04 || y1 - y0 < .03 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };

export function highwayLayout({ aspect = 16 / 9, mode = 'solo', tilt = .5, curve = .25, raid = false } = {}) {
  const fit = (need) => Math.min(1, aspect / need), boards = [], wide = clamp((aspect - 1.6) / .75);
  const add = (cx, strikeY, scale) => boards.push(boardView({ aspect, cx, strikeY, scale, tilt, curve }));
  if (mode === 'duo') { const s = lerp(.84, .95, wide) * fit(1.72), off = lerp(.415, .5, wide) * fit(1.72) / aspect; add(.5 - off, .855, s); add(.5 + off, .855, s); }
  else if (mode === 'battle') { add(lerp(.385, .42, wide), .855, .96 * fit(1.6)); add(lerp(.815, .8, wide), .70, lerp(.46, .54, wide) * fit(1.6)); }
  else add(.5, .855, fit(1.1));
  const m = .018, mx = m / aspect * 1.6, bottom = 1 - m, pad = .012;
  const left = (v, y) => v.cx - edgeAt(v, y) - pad, right = (v, y) => v.cx + edgeAt(v, y) + pad;
  const a = boards[0], b = boards[1], zones = { top: rect(.2, m, .8, .085), hudLeft: null, hudRight: null, sideLeft: null, sideRight: null, banner: null, rival: null, centre: null };
  const lowY = .6, sideY = .115, flameY = a.strikeY - FLAME * a.scale, low = Math.max(lowY, flameY - .1);
  zones.hudLeft = rect(mx, low, left(a, 1), bottom); zones.sideLeft = rect(mx, sideY, left(a, low), low - m);
  zones.banner = rect(a.cx - .17 / aspect * 1.78, .1, a.cx + .17 / aspect * 1.78, Math.max(.16, a.topY - .015));
  if (raid) { const top = Math.max(.09, a.topY - .172 * a.scale), half = .30 / aspect; zones.foes = rect(a.cx - half, top, a.cx + half, a.topY - .012); zones.banner = rect(a.cx - .17 / aspect * 1.78, .1, a.cx + .17 / aspect * 1.78, top - .008); }
  if (mode === 'solo') { zones.hudRight = rect(right(a, 1), low, 1 - mx, bottom); zones.sideRight = rect(right(a, low), sideY, 1 - mx, low - m); }
  else if (mode === 'duo') {
    zones.hudRight = rect(right(b, 1), low, 1 - mx, bottom); zones.sideRight = rect(right(b, low), sideY, 1 - mx, low - m);
    zones.centre = rect(right(a, .62), sideY, left(b, .62), .62); zones.banner = null;
  } else {
    const nearY = b.horizon + b.f * b.h / (BOARD.zs - BOARD.behind);
    zones.rival = rect(Math.max(right(a, .4), b.cx - .3 / aspect), sideY, 1 - mx, b.topY - .02);
    zones.hudRight = rect(right(a, 1), Math.min(.94, nearY + .02), 1 - mx, bottom);
  }
  const trap = (v) => [v.cx - edgeAt(v, v.topY), v.cx + edgeAt(v, v.topY), v.topY, v.cx - edgeAt(v, 1), v.cx + edgeAt(v, 1), 1];
  return { mode, aspect, boards, zones, keepOut: boards.map(trap) };
}
