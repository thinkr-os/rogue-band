import { S } from './state.js';
import { BOARD } from './layout.js';
import { PATTERNS } from './overlays.js';
import { iconIndex, powerVisual } from './icons.js';

/** How each power dresses the board. dir/param feed the pattern's spare channel. Unknown ids get the turning sigil in their own colour. */
const FX = {
  timeheist: { p: 'clock', c: [.95, .62, .26] }, chainlightning: { p: 'electric', c: [.25, .62, 1] }, bloodsucker: { p: 'veins', c: [1, .035, .05] }, shadowclone: { p: 'wisps', c: [.42, .22, .95] },
  ironstreak: { p: 'plates', c: [.95, .88, .74] }, magnet: { p: 'field', c: [1, .30, .08] }, overload: { p: 'scorch', c: [1, .32, .05], dur: 2.4 }, doubleornothing: { p: 'harlequin', c: [1, .62, .16] },
  laneswap: { p: 'swap', c: [1, .34, .07] }, blackout: { p: 'none', c: [.3, .3, .36] }, brokenstring: { p: 'fracture', c: [1, .09, .03] }, whammybomb: { p: 'fuse', c: [1, .55, .12] }, ampfire: { p: 'heat', c: [1, .30, .04] },
  difficultyup: { p: 'chevrons', c: [1, .05, .09] }, pickpocket: { p: 'claws', c: [.75, .66, .5], dur: 3.2 }, earthquake: { p: 'quake', c: [1, .45, .15] },
  moshpit: { p: 'stomp', c: [1, .20, .10] }, headsman: { p: 'guillotine', c: [.90, .85, .72] }, venomdrip: { p: 'drips', c: [.56, 1, .012], q: 1 }, venomleak: { p: 'drips', c: [.50, .9, .012], q: -1 }, bribedjudge: { p: 'sigil', c: [1, .68, .22] },
  stagefright: { p: 'stares', c: [.80, .74, 1] }, rustystrings: { p: 'rust', c: [1, .35, .08] }, tinnitus: { p: 'ringing', c: [.95, .88, .72] },
};
const hexRGB = (h) => { const n = parseInt(String(h || '#ff7a30').slice(1), 16), l = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return [l(n >> 16 & 255), l(n >> 8 & 255), l(n & 255)]; };
const known = new Map();
/** {icon, pattern, c:[r,g,b], q, dur} for any power id, cached so nothing is built mid-song after the first look-up. */
export function powerFx(id) {
  let f = known.get(id); if (f) return f; const key = powerVisual(id), base = FX[key]; let h = 0; const s = String(id?.id ?? id); for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360 / 60, x = 1 - Math.abs(hue % 2 - 1), rgb = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]][hue | 0].map(v => .12 + v * .85);
  f = { key, icon: iconIndex(key), pattern: PATTERNS.indexOf(base?.p ?? 'sigil'), c: base?.c || rgb, q: base?.q ?? 0, dur: base?.dur ?? 2.5 }; known.set(id, f); return f;
}
export { hexRGB };

/** Which powers are dressing the board right now: three slots, polled from session.state.active plus one-shot pulses. */
export class PowerSlots {
  constructor(state) { this.state = state; this.slots = [0, 1, 2].map(() => ({ id: null, fx: null, mix: 0, age: 0, on: false, until: 0, q: 0 })); }
  reset() { for (const s of this.slots) { s.id = null; s.fx = null; s.mix = 0; s.on = false; s.until = 0; } }
  #claim(id) { let best = null; for (const s of this.slots) { if (s.id === id) return s; if (!best || (s.on ? 10 : 0) + s.mix < (best.on ? 10 : 0) + best.mix) best = s; } if (best.on && best.mix > .5) return null; best.id = id; best.fx = powerFx(id); best.age = 0; best.mix = 0; best.until = 0; best.q = best.fx.q; return best; }
  /** One-shot (instant powers, reactions). */
  pulse(id, now, dur) { const s = this.#claim(id); if (s) { s.until = now + (dur ?? s.fx.dur); s.age = 0; } }
  update(active, view, laneX, now, dt) {
    for (const s of this.slots) s.on = s.until > now;
    if (active) for (let i = 0; i < active.length; i++) { const a = active[i], s = this.#claim(a.id); if (s) { s.on = true; if (a.id === 'brokenString' || s.fx.key === 'brokenstring') s.q = laneX[Math.max(0, view?.brokenLane ?? a.lane ?? 0)]; else if (s.fx.key === 'whammybomb') s.q = view?.fuse ?? 0; else if (s.fx.key === 'ampfire') s.q = view?.fire ?? 1; } }
    for (let i = 0; i < 3; i++) { const s = this.slots[i]; s.age += dt; s.mix += ((s.on ? 1 : 0) - s.mix) * (1 - Math.exp(-(s.on ? 9 : 4) * dt)); if (!s.on && s.mix < .004) { s.id = null; s.mix = 0; } const f = s.fx; if (s.id && f) { this.state.set(S.POW0 + i, f.pattern, s.mix, s.age, 0); this.state.set(S.POWC0 + i, f.c[0], f.c[1], f.c[2], s.q); } else this.state.set(S.POW0 + i, 0, 0, 0, 0); }
  }
  has(key) { for (const s of this.slots) if (s.on && s.fx?.key === key) return s; return null; }
}

/** Cheap visual randomness, no allocation. */
let seed = 0x2f6e2b1;
export const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
export const span = (a, b) => a + (b - a) * rnd();

/** Spawners for the GPU ring pools. */
export class Spawner {
  constructor(parts) { this.P = parts; this.now = 0; this.amount = 1; }
  particle(kind, x, y, d, vx, vy, vd, life, r, g, b, size, gravity = 9, drag = 1.6) { const p = this.P.particle, a = p.array, o = p.spawn(this.now, life); a[o] = x; a[o + 1] = y; a[o + 2] = d; a[o + 3] = this.now; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vd; a[o + 7] = life; a[o + 8] = r; a[o + 9] = g; a[o + 10] = b; a[o + 11] = size; a[o + 12] = kind; a[o + 13] = gravity; a[o + 14] = drag; a[o + 15] = rnd(); }
  ring(style, x, y, d, r0, r1, life, r, g, b, squash = 1.25) { const p = this.P.ring, a = p.array, o = p.spawn(this.now, life); a[o] = x; a[o + 1] = y; a[o + 2] = d; a[o + 3] = this.now; a[o + 4] = r0; a[o + 5] = r1; a[o + 6] = life; a[o + 7] = style; a[o + 8] = r; a[o + 9] = g; a[o + 10] = b; a[o + 11] = squash; }
  bolt(x0, y0, d0, x1, y1, d1, life, r, g, b, width = .10, jag = .6, sag = .4, hold = 0) { const p = this.P.bolt, a = p.array, o = p.spawn(this.now, life); a[o] = x0; a[o + 1] = y0; a[o + 2] = d0; a[o + 3] = this.now; a[o + 4] = x1; a[o + 5] = y1; a[o + 6] = d1; a[o + 7] = life; a[o + 8] = r; a[o + 9] = g; a[o + 10] = b; a[o + 11] = width; a[o + 12] = rnd(); a[o + 13] = jag; a[o + 14] = sag; a[o + 15] = hold; }
  sparks(n, x, y, d, r, g, b, power = 1) { n = Math.round(n * this.amount); for (let i = 0; i < n; i++) { const a = rnd() * 6.283, s = span(1.2, 4.6) * power; this.particle(0, x + span(-.25, .25), y + .1, d + span(-.12, .12), Math.cos(a) * s * .8, span(3, 8.5) * power, Math.sin(a) * s * .7, span(.24, .62), r, g, b, span(.030, .062), 17, 1.5); } }
  embers(n, x, y, d, r, g, b, power = 1) { n = Math.round(n * this.amount); for (let i = 0; i < n; i++) this.particle(1, x + span(-.35, .35), y + span(.1, .5), d + span(-.2, .2), span(-1, 1) * power, span(1.6, 4.2) * power, span(-.4, .9), span(.5, 1.25), r, g, b, span(.025, .055), -.6, 1.7); }
  smoke(n, x, y, d, r, g, b, size = .3, spread = .4) { n = Math.round(n * Math.min(1, this.amount)); for (let i = 0; i < n; i++) this.particle(2, x + span(-spread, spread), y + span(0, .2), d + span(-spread, spread), span(-.7, .7), span(.3, 1.3), span(-.5, .5), span(.6, 1.3), r, g, b, size * span(.6, 1.2), -.2, 1.8); }
  shards(n, x, y, d, r, g, b, power = 1) { for (let i = 0; i < n; i++) this.particle(4, x + span(-.3, .3), y + span(.05, .25), d + span(-.2, .2), span(-2.4, 2.4) * power, span(1.6, 5) * power, span(-2.2, .6), span(.35, .7), r, g, b, span(.03, .075), 16, .9); }
  /** Dust thrown off the whole length of the board by a slam. */
  dust(strength) { const n = Math.round(70 * strength * this.amount); for (let i = 0; i < n; i++) { const d = rnd() * rnd() * 18, s = rnd() < .5 ? -1 : 1, x = s * (BOARD.half + .25 - rnd() * rnd() * 1.5); this.particle(2, x, .05, d, s * span(.6, 2.6), span(1, 3.4) * strength, span(-.4, 1.4), span(.5, 1.2), .24, .20, .16, span(.12, .30), 2.2, 2); } for (let i = 0; i < n; i++) this.particle(4, span(-2.6, 2.6), .06, rnd() * 17, span(-.7, .7), span(2.2, 5.5) * strength, span(-.5, .5), span(.5, .9), .34, .29, .23, span(.012, .032), 13, .7); }
}
