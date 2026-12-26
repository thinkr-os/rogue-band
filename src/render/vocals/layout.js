/**
 * Where the singing lane sits, and how a whole band shares the screen with it. Pure maths, no three, no DOM: safe to import from the HUD or from Node.
 *
 *   import { vocalLayout, bandLayout } from '../render/vocals/layout.js';
 *   const L = vocalLayout({ aspect: innerWidth / innerHeight, boards: 2 });   // L.bottom = where the lane ends, 0..1 of the height
 *
 * Unit of everything in vocalLayout: one screen height, origin top left, x runs to `aspect`. bandLayout gives rects like highwayLayout does: 0..1 of width and height.
 */
import { clamp, lerp } from '../../core/math.js';
import { BOARD, highwayLayout } from '../highway/layout.js';

// Read from three metres on a 34 inch 21:9 screen (33 cm high) a capital is .71 of its size: words 14 minutes of arc in a band and 18 in karaoke, the line to read ahead 10 and 12.
const BAND = { top: .010, upper: .042, pitch: .120, words: .062, next: .047, foot: .008, size: .053, small: .036, upsize: .036, r: .0104, speed: .50, badge: .19 };
const KARAOKE = { top: .014, upper: .058, pitch: .230, words: .084, next: .062, foot: .012, size: .068, small: .046, upsize: .048, r: .0155, speed: .535, badge: .24 };

/**
 * boards: highways on screen (0 = nobody plays an instrument: the big karaoke lane). words: the song has any. upper: a second row of words above the
 * tubes is needed, because two voices sing or speak different words at once.
 */
export function vocalLayout({ aspect = 16 / 9, boards = 1, singers = 1, words = true, upper = false, textSize = 1 } = {}) {
  const K = boards ? BAND : KARAOKE, k = clamp(textSize, .8, 1.25), wide = clamp((aspect - 1.6) / .75), W = aspect; let y = K.top;
  const take = (h) => { const r = { y, h, mid: y + h / 2 }; y += h; return r; };
  const up = words && upper ? take(K.upper * k) : null, pitch = take(up ? K.pitch * .86 : K.pitch), row = words ? take(K.words * k) : null, next = words ? take(K.next * k) : null, bottom = y + K.foot;
  const badge = K.badge, now = Math.max(badge + lerp(.23, .30, wide), W * .205);
  return {
    aspect, boards, singers, big: !boards, bottom, now, r: K.r, baseSpeed: K.speed,
    pitch: { ...pitch, usable: pitch.h - 2 * (K.r + .0055) },
    words: row && { ...row, size: K.size * k }, next: next && { ...next, mid: next.mid + .002, size: K.small * k }, upper: up && { ...up, size: K.upsize * k },
    /** Spoken words have the room of the tubes and the words together. */
    speak: { mid: words ? pitch.y + (pitch.h + row.h) / 2 : pitch.mid, h: words ? K.size * k * 1.62 : K.r * 3.4, size: K.size * k * (boards ? 1.12 : 1) },
    badge: { x: .016, w: badge - .016, y: K.top, h: bottom - K.top - K.foot },
    /** Tubes and words dissolve towards the badges on the left (the band HUD puts the multiplier into the first .06 beside them) and appear softly on the right. */
    fade: [badge + .055, badge + lerp(.10, .13, wide), W - .075, W - .012],
    ahead: (W - now) / K.speed,
  };
}

/* ---- the band. The neck is the original one and stays it: every board here is the solo board of highway/layout.js in another size and place, so its shape,
 * its slope and the room between two notes are the same proportions as when somebody plays alone. One and two boards are exactly the framing the highway has today. */
const CARD = .098, SIDE = .010, GAP = (aspect) => lerp(.026, .014, clamp((aspect - 1.6) / .17));   // height of a player's card; clear stage beside the outer two of three boards at the bottom edge, and between them (a 16:10 window needs more, or the HUD between them gets too narrow)
const HALF = BOARD.fullW / 2 + .22;           // half a board with its rails and their glow, as highway/layout.js counts it for keepOut
/** The solo board at another size and place, with every field highway/layout.js gives a board: what Board.frame() takes. */
function resized(one, aspect, cx, scale, strikeY) { const f = one.f * scale, horizon = strikeY - f * one.h / BOARD.zs; return { ...one, aspect, cx, scale, strikeY, topY: strikeY - (one.strikeY - one.topY) * scale, f, horizon, sx: 2 * f / aspect, sy: 2 * f, ox: cx * 2 - 1, oy: 1 - horizon * 2 }; }
const halfAt = (v, y) => v.f * HALF / clamp(v.f * v.h / Math.max(1e-4, y - v.horizon), 4, BOARD.zf) / v.aspect;
const keep = (v) => [v.cx - halfAt(v, v.topY), v.cx + halfAt(v, v.topY), v.topY, v.cx - halfAt(v, 1), v.cx + halfAt(v, 1), 1];

/**
 * boards 0..3 with or without a singer. tilt and curve are the player's own settings (highwayTilt, highwayCurve).
 * → { mode, tilt, lane: {x,y,w,h}|null, boards: [view], keepOut: [trapezoid per board], cards: [rect per board], strip: rect|null, singers: rect|null, centre: rect|null }
 * Everything is 0..1 of the window. boards and keepOut have the shape of highwayLayout's. tilt is what was used: the steepest settings would push the far end into
 * the lane or the cards, so it is held back there, and only there. `cards` is where each player's name, score, multiplier and meter go in a band: a strip between
 * the lane and the far end of their own board, so whose it is needs no explanation. centre: between two boards. strip: what is
 * left between the lane and the cards when the boards are small (three on 16:9), the place for things the whole band shares.
 */
export function bandLayout({ aspect = 16 / 9, boards: n = 1, vocals = true, tilt = .5, curve = .25, upper = false, words = true, textSize = 1 } = {}) {
  const L = vocals ? vocalLayout({ aspect, boards: n, upper, words, textSize }) : null, top = L ? L.bottom : .09, lane = L && { x: 0, y: 0, w: 1, h: L.bottom };
  if (!n) return { mode: 'karaoke', aspect, tilt, lane, boards: [], keepOut: [], cards: [], singers: { x: .02, y: .80, w: .96, h: .17 }, centre: { x: .2, y: top + .04, w: .6, h: .3 } };
  const make = (t) => {
    if (n < 3) return highwayLayout({ aspect, mode: n > 1 ? 'duo' : 'solo', tilt: t, curve }).boards;
    // three of them: as large as fits, measured where they are widest, at the bottom edge of the window
    const one = highwayLayout({ aspect: 3, mode: 'solo', tilt: t, curve }).boards[0], gap = GAP(aspect), w = (aspect - 2 * SIDE - 2 * gap) / 3, step = w + gap, F = one.f * one.h, near = BOARD.zs - BOARD.behind; let y = one.strikeY, scale = 1;
    // Below about .63 the near end of a neck would hang in the air above the edge of the window. Then the whole board moves down until it does not.
    for (let i = 0; i < 8; i++) { scale = Math.min(.84, (w * one.h / (2 * HALF) - (1 - y)) * BOARD.zs / F); y = Math.max(one.strikeY, 1.002 - F * scale * (1 / near - 1 / BOARD.zs)); }
    return [-1, 0, 1].map(i => resized(one, aspect, .5 + i * step / aspect, scale, y));
  };
  const least = top + (n === 1 ? .045 : CARD + .012); let t = clamp(tilt), boards = make(t); if (boards[0].topY < least) { let lo = 0, hi = t; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (make(m)[0].topY < least) hi = m; else lo = m; } boards = make(t = lo); }
  const keepOut = boards.map(keep), topY = boards[0].topY, step = n > 1 ? (boards[1].cx - boards[0].cx) * aspect : 0, w = Math.min(step - .02, .62) / aspect, y = topY - .012 - CARD, free = y - top - .024, between = n === 2 ? halfAt(boards[0], .62) : 0;
  return {
    mode: ['karaoke', 'solo', 'duo', 'trio'][n], aspect, tilt: t, lane, boards, keepOut, singers: null, cards: n > 1 ? boards.map(v => ({ x: clamp(v.cx - w / 2, .004, .996 - w), y, w, h: CARD })) : [],
    strip: n > 1 && free > .06 ? { x: .02, y: top + .012, w: .96, h: free } : null,
    centre: n === 2 ? { x: boards[0].cx + between + .012, y: topY + .02, w: boards[1].cx - boards[0].cx - 2 * between - .024, h: .60 - topY } : null,
  };
}
