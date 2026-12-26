// Shared building blocks for the sound effects: guitar, metal, wood, air, sparks, small crowds.
import { Mix, SR, TAU, ad, biquad, bp, buf, cab, clamp, curve, drive, eq, fade, fill, gain, hp, lp, midi, modal, osc, peak, pluck, sine, smooth, speed, sweep, voice, white } from './kit.js';

/** Double-tracked distorted guitar. notes = midi numbers. */
export function guitar(sec, r, notes, { t60 = 3, amt = 9, bend = null, bright = .75, mute = 0, strum = .008, top = 4800 } = {}) {
  const m = new Mix(sec);
  for (const side of [-1, 1]) {
    const x = buf(sec); notes.forEach((n, i) => { const p = pluck(sec - i * strum, midi(n) * 2 ** (r.range(-4, 4) / 1200), r, { t60: mute ? mute : t60, bright: mute ? bright * .7 : bright, pos: r.range(.09, .2), bend, dirt: .35 }), o = Math.round((i * strum + r() * .003) * SR); for (let j = 0; j + o < x.length && j < p.length; j++) x[j + o] += p[j] * .5; });
    m.add(cab(drive(hp(x, 120, .6), amt), { top }), side < 0 ? 0 : .007, .8, side * .75);
  }
  return m;
}
export const chord5 = (root) => [root, root + 7, root + 12];
/** One dead string: all attack, a hint of pitch, no ring. */
export function deadNote(sec, r, f, { amt = 5, scrape = .5 } = {}) {
  const x = pluck(sec, f, r, { t60: r.range(.07, .13), bright: r.range(.35, .6), dirt: .9, pos: r.range(.06, .3) }), body = sine(sec, t => 95 + 90 * Math.exp(-t / .012), t => ad(t, .001, .028) * .8), sc = bp(white(sec, r), r.range(2200, 3900), 1.6);
  for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = x[i] * .9 + sc[i] * ad(t, .0006, .006) * scrape * 2.2; } const y = cab(drive(x, amt), { low: 80, bite: 6, top: 4200 }); for (let i = 0; i < y.length; i++) y[i] += body[i] * .35; return y;
}
/** Low hit: a sine that falls from f0 to f1. */
export const boom = (sec, f0, f1, fall, decay, a = .002) => sine(sec, t => f1 + (f0 - f1) * Math.exp(-t / fall), t => ad(t, a, decay));
/** The same hit pushed through an amp, so small speakers still hear it. */
export const thump = (sec, f0, f1, fall, decay, grit = 3) => { const x = drive(boom(sec, f0, f1, fall, decay), grit, .35), c = gain(boom(sec, f0 * 7, f0 * 2, .004, .007), .35); for (let i = 0; i < x.length; i++) x[i] = x[i] * .8 + c[i]; return x; };
export const whoosh = (sec, r, f, amp, q = 1.2) => gain(sweep(white(sec, r), 'bp', f, q), amp);
/** Crash: dense inharmonic partials over bright noise. */
export function cymbal(sec, r, { bright = 1, decay = 1 } = {}) {
  const parts = []; for (let i = 0; i < 46; i++) { const f = 2100 * 2 ** (r() * 2.6); parts.push([f, r.range(.3, 1) * (f > 9000 ? .5 : .9), r.range(.12, .75) * decay * (4200 / (f + 1800) + .35)]); }
  const x = modal(sec, parts, r), n = hp(white(sec, r), 5200, .6); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = x[i] * .05 + n[i] * (.32 * Math.exp(-t / (.32 * decay)) + .5 * Math.exp(-t / .018)) * bright; } return hp(x, 1500, .6);
}
/** Struck iron. Partials of a free bar, roughened. */
export const iron = (sec, r, f, d = .5, g = 1) => modal(sec, [1, 2.756, 5.404, 8.933, 1.51, 3.38, 6.77].map((k, i) => [f * k * r.range(.985, 1.015), g / (1 + i * .55), d / (1 + i * .5) * r.range(.7, 1.2)]), r);
export function coin(r, f = r.range(2900, 3700)) { const x = modal(.5, [[f, .5, .07], [f * 1.52, .45, .1], [f * 2.31, .5, .085], [f * 2.93, .3, .05], [f * 1.006, .3, .09]], r), c = hp(white(.5, r), 6000); for (let i = 0; i < x.length; i++) x[i] = x[i] * .3 + c[i] * ad(i / SR, .0003, .0016) * .7; return x; }
export function coins(sec, r, n, spread, gap = null) { const m = new Mix(sec); for (let i = 0; i < n; i++) { const at = gap ? i * gap * r.range(.8, 1.2) : spread * r() ** 1.5; m.add(coin(r), at, r.range(.3, 1), r.range(-.6, .6)); } return m; }
/** Diamondback: broadband bursts at 20..60 a second that swell and die. */
export function rattle(sec, r, { rate = 46, swell = .3 } = {}) { let p = 0; const n = bp(hp(white(sec, r), 5200), 8200, .8); return gain(n, t => { p += (rate * (1 + .15 * Math.sin(t * 9))) / SR; if (p > 1) p -= 1; return Math.exp(-p * 7) * smooth(t, 0, swell) * (1 - smooth(t, sec * .55, sec)) * 2.6; }); }
/** Electric arc: random spikes through a buzzing gate. */
export function arc(sec, r, { hum = 100, density = .012, tone = 3200 } = {}) {
  const x = buf(sec); let e = 0, s = 1; for (let i = 0; i < x.length; i++) { const t = i / SR, gate = .35 + .65 * Math.max(0, Math.sin(TAU * hum * t)) ** 2; if (r() < density * gate) { e = r.range(.4, 1); s = r() < .5 ? -1 : 1; } x[i] = e * s * (r() * 1.2 - .1); e *= .93; }
  const y = Float32Array.from(x); bp(x, tone, .7); hp(y, 2500); for (let i = 0; i < x.length; i++) x[i] = x[i] * 1.4 + y[i] * .5; return x;
}
/** Dry wood click, for sticks, dice and knocks. */
export const wood = (sec, r, f, d = .014) => { const x = modal(sec, [[f, 1, d], [f * 1.74, .55, d * .7], [f * 2.63, .4, d * .45], [f * 3.9, .2, d * .3]].map(([a, b, c]) => [a * r.range(.98, 1.02), b, c]), r), n = hp(white(sec, r), 2500); for (let i = 0; i < x.length; i++) x[i] = x[i] * .6 + n[i] * ad(i / SR, .0002, .0016) * .8; return x; };
export const drip = (sec, r, f = r.range(500, 1100)) => sine(sec, t => f * (1 + 1.6 * smooth(t, .004, .075)), t => ad(t, .003, .032));
/** Paper or cloth moving: gritty noise with a wandering colour. */
export function rustle(sec, r, f, amp, grit = .5) { const n = sweep(white(sec, r), 'bp', f, .9); let g = 1; for (let i = 0; i < n.length; i++) { if (r() < .004) g = 1 - r() * grit * 1.6; n[i] *= Math.max(0, g) * amp(i / SR); } return n; }
/** A few people shouting one word together. who(i) may override voice options. */
export function gang(sec, r, count, { path = [[0, 'eh'], [.45, 'eh'], [1, 'ee']], f = [150, 300], fall = .72, hold = .22, tail = .2, spread = .022, strain = .85, women = .25 } = {}) {
  const m = new Mix(sec);
  for (let i = 0; i < count; i++) {
    const w = r() < women, b = r.range(f[0], f[1]) * (w ? 1.45 : 1), h = hold * r.range(.8, 1.25), T = Math.min(sec, h + tail + .05), x = voice(T, r, { f0: t => b * (.86 + .2 * smooth(t, 0, .06)) * (1 - (1 - fall) * smooth(t, h * .6, T)), amp: t => smooth(t, 0, .025) * (1 - smooth(t, h, T)), path, tract: w ? r.range(1.12, 1.22) : r.range(.94, 1.06), strain: strain * r.range(.8, 1.1), breath: .2, rough: .7 });
    m.add(gain(x, .5 / (peak(x) + 1e-6)), Math.max(0, .03 + (r() + r() - 1) * spread * 1.6), r.range(.5, 1), r.range(-.8, .8));
  }
  return m;
}
/** Muffled engine-like hum with harmonics, for amps, magnets and dying power. */
export const hum = (sec, f, amp, cut = 900) => sweep(osc(sec, f, { shape: 'pulse', pw: .32, amp }), 'lp', typeof cut === 'function' ? cut : () => cut, 1.1);
export const tape = (x, from, to, sec) => { const y = new Float32Array(Math.floor(sec * SR)); let p = 0; for (let i = 0; i < y.length; i++) { const j = Math.floor(p), f = p - j; y[i] = (x[j] || 0) + ((x[j + 1] || 0) - (x[j] || 0)) * f; p += from + (to - from) * i / y.length; } return y; };
export { Mix, SR, TAU, ad, biquad, bp, buf, cab, clamp, curve, drive, eq, fade, fill, gain, hp, lp, midi, modal, osc, peak, pluck, sine, smooth, speed, sweep, voice, white };
