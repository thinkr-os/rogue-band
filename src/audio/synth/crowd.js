// People. Every sound here is a sum of individually voiced shouts, claps and whistles at different distances, never filtered noise alone.
import { Mix, SR, ad, bp, curve, eq, fill, gain, hp, lp, peak, pink, reverb, rng, smooth, speed, voice, white } from './kit.js';

/* ---- a bank of single utterances, placed many times over at different pitch, distance and position ---- */
const norm = (x, t = .5) => gain(x, t / (peak(x) + 1e-6));
const person = (r) => { const w = r() < .42; return { w, k: w ? r.range(1.5, 1.95) : r.range(.85, 1.25), tract: w ? r.range(1.12, 1.24) : r.range(.92, 1.07) }; };
const SAY = {
  yeah(r) { const p = person(r), T = r.range(.7, 1.5), b = r.range(190, 270) * p.k; return voice(T, r, { f0: t => b * (.72 + .33 * smooth(t, 0, .16) - .3 * smooth(t, T * .55, T)), amp: t => smooth(t, 0, .06) * (1 - smooth(t, T * .6, T)), path: [[0, 'ee'], [.14, 'eh'], [.45, 'ae'], [1, 'a']], tract: p.tract, strain: r.range(.7, 1), breath: .25, rough: .9 }); },
  woo(r) { const p = person(r), T = r.range(.6, 1.6), b = r.range(330, 460) * (p.w ? 1.5 : 1), top = r.range(1.15, 1.5); return voice(T, r, { f0: t => b * (1 + (top - 1) * smooth(t, .02, .22) - .25 * smooth(t, T * .6, T)), amp: t => smooth(t, 0, .07) * (1 - smooth(t, T * .7, T)), path: [[0, 'oo'], [.5, 'oo'], [1, 'oh']], tract: p.tract, strain: .55, breath: .3, rough: .5 }); },
  aah(r) { const p = person(r), T = r.range(1, 2.2), b = r.range(210, 300) * p.k; return voice(T, r, { f0: t => b * (.85 + .15 * smooth(t, 0, .2) - .12 * smooth(t, T * .6, T)), amp: t => smooth(t, 0, .12) * (1 - smooth(t, T * .55, T)), path: [[0, 'ae'], [.4, 'a'], [1, 'uh']], tract: p.tract, strain: r.range(.75, 1), breath: .35, rough: 1 }); },
  scream(r) { const T = r.range(.7, 1.6), b = r.range(620, 980); return voice(T, r, { f0: t => b * (.8 + .25 * smooth(t, 0, .1) - .1 * smooth(t, T * .5, T)), amp: t => smooth(t, 0, .05) * (1 - smooth(t, T * .5, T)), path: [[0, 'ee'], [1, 'ae']], tract: 1.24, strain: 1, breath: .5, rough: 1 }); },
  hey(r) { const p = person(r), T = r.range(.26, .4), b = r.range(200, 290) * p.k; return voice(T, r, { f0: t => b * (.85 + .2 * smooth(t, 0, .05) - .35 * smooth(t, T * .5, T)), amp: t => smooth(t, 0, .022) * (1 - smooth(t, T * .45, T)), path: [[0, 'eh'], [.4, 'eh'], [1, 'ee']], tract: p.tract, strain: .9, breath: .3, rough: .8 }); },
  boo(r) { const p = person(r), T = r.range(1.2, 2.4), b = r.range(125, 185) * p.k; return voice(T, r, { f0: t => b * (1.06 - .2 * smooth(t, .1, T)), amp: t => smooth(t, 0, .05) * (1 - smooth(t, T * .65, T)), path: [[0, 'uh'], [.05, 'oo'], [1, 'oo']], tract: p.tract, strain: r.range(.5, .8), breath: .2, rough: .6 }); },
  ohh(r) { const p = person(r), T = r.range(.9, 1.5), b = r.range(190, 250) * p.k; return voice(T, r, { f0: t => b * (1.12 - .5 * smooth(t, .08, T)), amp: t => smooth(t, 0, .09) * (1 - smooth(t, T * .4, T)), path: [[0, 'a'], [.25, 'oh'], [1, 'oo']], tract: p.tract, strain: .4, breath: .4, rough: .5 }); },
  oh(r) { const p = person(r), T = r.range(.34, .46), b = r.range(185, 235) * p.k; return voice(T, r, { f0: () => b, amp: t => smooth(t, 0, .04) * (1 - smooth(t, T * .6, T)), path: [[0, 'oh'], [1, 'oh']], tract: p.tract, strain: .75, breath: .3, rough: .6 }); },
  whistle(r) { const T = r.range(.5, 1), up = r() < .5, f = r.range(1750, 2700), n = white(T, r); const g = up ? curve([[0, f * .8], [T * .35, f * 1.35], [T * .5, f * 1.3], [T, f * .75]]) : curve([[0, f * 1.25], [T * .12, f], [T * .45, f * .97], [T * .55, f * 1.3], [T, f * 1.18]]), a = t => smooth(t, 0, .03) * (1 - smooth(t, T * .8, T)) * (up ? 1 : 1 - .9 * Math.exp(-(((t - T * .5) / .02) ** 2))); let p = 0; return fill(T, (t, i) => { p += g(t) * (1 + .006 * Math.sin(t * 160)) / SR; return (Math.sin(6.283 * p) + .12 * Math.sin(12.57 * p) + n[i] * .06) * a(t); }); },
  clap(r) { const x = white(.09, r), f = r.range(850, 1900), k = r.range(.004, .009), d = r.int(1, 3); gain(x, t => { let e = 0; for (let j = 0; j < d; j++) e += t >= j * .0045 ? Math.exp(-(t - j * .0045) / .0016) * .6 : 0; return e + ad(t, .0004, k); }); const y = bp(Float32Array.from(x), f, 1.3); hp(x, 2600); for (let i = 0; i < x.length; i++) x[i] = y[i] * 1.5 + x[i] * .22; return x; },
};
const COUNT = { yeah: 14, woo: 12, aah: 14, scream: 5, hey: 16, boo: 16, ohh: 10, oh: 14, whistle: 7, clap: 24 };
const bank = new Map();
const SHOUTED = new Set(['yeah', 'woo', 'aah', 'scream', 'hey']);
// shouting lifts the 2.5 to 4 kHz range, which is what carries across a field
const say = (what, r) => { let b = bank.get(what); if (!b) { const q = rng('people-' + what); bank.set(what, b = Array.from({ length: COUNT[what] }, () => { const x = SAY[what](q); return norm(SHOUTED.has(what) ? eq(eq(x, 3000, 5, .7), 700, -2, .8) : x); })); } return r.pick(b); };
/** Place one utterance: pitch varied, duller and quieter with distance. */
function place(m, what, at, r, { far = r(), g = 1, pan = r.range(-1, 1) } = {}) {
  let x = speed(say(what, r), r.range(.9, 1.12)); if (far > .3) x = lp(x, 9000 - 6200 * far, .6); const v = g * (1 - .82 * far); m.add(x, at, v, pan * (1 - far * .3));
}
/** The thousands further back: noise with the long-term spectrum of shouting and a slow, uneven swell. */
function mass(m, r, g, { centre = 620, env = null } = {}) {
  for (const ch of [m.L, m.R]) {
    const N = ch.length, T = N / SR, n = pink(T, r), a = bp(Float32Array.from(n), centre, .55), b = bp(Float32Array.from(n), centre * 2.1, .8); hp(a, 220);
    const w = Array.from({ length: 5 }, (_, k) => [(k + 1) / T * r.int(1, 3), r() * 6.283, .1 / (1 + k * .3)]);
    for (let i = 0; i < N; i++) {
      const t = i / SR; let e = 1; const v = a[i] * 1.6 + b[i] * .7; for (const [f, p, d] of w) e += d * Math.sin(6.283185 * f * t + p);
      ch[i] += v * e * g * (env ? env(t) : 1);
    }
  }
}
const wet = (m, mix, time = 1.3) => { const w = reverb(m, { time, damp: .55, size: 1.2, low: 200 }); return m.stereo(w, 0, mix); };

/* ---- one-shots ---- */
const burst = (sec, fn, mix = .45) => (r, i) => { const m = new Mix(sec); fn(m, r, i); return wet(m, mix).end(.002, .3); };
export const CROWDFX = {
  cheer: [3, -13, burst(5, (m, r) => { for (let i = 0; i < 150; i++) place(m, r.pick(['yeah', 'aah', 'woo', 'yeah', 'aah', 'scream']), .02 + 2.6 * r() ** 2.4, r, { far: r() ** .6 }); for (let i = 0; i < 260; i++) place(m, 'clap', .3 + 3.4 * r() ** 1.3, r, { g: .8 }); for (let i = 0; i < 5; i++) place(m, 'whistle', .4 + r() * 2.2, r, { far: r.range(.1, .7), g: .6 }); mass(m, r, .22, { centre: 780, env: t => smooth(t, 0, .35) * (1 - smooth(t, 1.4, 4.7)) }); })],
  cheerSmall: [4, -18, burst(2.6, (m, r) => { for (let i = 0; i < 34; i++) place(m, r.pick(['yeah', 'woo', 'hey', 'aah']), .02 + 1.1 * r() ** 1.8, r, { far: r() }); for (let i = 0; i < 80; i++) place(m, 'clap', .15 + 1.7 * r() ** 1.2, r, { g: .7 }); place(m, 'whistle', r.range(.2, .8), r, { far: .4, g: .6 }); mass(m, r, .06, { env: t => smooth(t, 0, .2) * (1 - smooth(t, .6, 2.3)) }); })],
  boo: [3, -15, burst(4.2, (m, r) => { for (let i = 0; i < 90; i++) place(m, 'boo', .03 + 1.7 * r() ** 1.7, r, { far: r() ** .7 }); for (let i = 0; i < 10; i++) place(m, r.pick(['ohh', 'hey']), r() * 1.5, r, { far: r.range(.2, .8), g: .7 }); mass(m, r, .07, { centre: 360, env: t => smooth(t, 0, .4) * (1 - smooth(t, 1.6, 4)) }); })],
  // hands never land together: about 20 ms of spread, centred on 60 ms so the caller can line it up with a beat
  claps: [8, -17, burst(.75, (m, r) => { for (let i = 0; i < 95; i++) place(m, 'clap', .06 + (r() + r() + r() - 1.5) * .034, r, { far: r() ** .7 }); }, .35)],
  hey: [6, -14, burst(1.1, (m, r) => { for (let i = 0; i < 70; i++) place(m, 'hey', .04 + (r() + r() - 1) * .04, r, { far: r() ** .7 }); mass(m, r, .05, { env: t => ad(t, .03, .12) }); }, .5)],
  oh: [4, -15, burst(1.2, (m, r) => { for (let i = 0; i < 70; i++) place(m, 'oh', .04 + (r() + r() - 1) * .045, r, { far: r() ** .7 }); }, .5)],
  gasp: [3, -17, burst(2.4, (m, r) => { for (let i = 0; i < 60; i++) place(m, 'ohh', .02 + .4 * r() ** 1.5, r, { far: r() ** .7 }); })],
  whistle: [7, -24, burst(1.5, (m, r) => { place(m, 'whistle', .01, r, { far: r.range(0, .3), pan: r.range(-.3, .3) }); }, .35)],
  shout: [9, -23, burst(2, (m, r, i) => { place(m, ['yeah', 'woo', 'hey', 'yeah', 'woo', 'scream'][i % 6], .01, r, { far: r.range(0, .3), pan: r.range(-.3, .3) }); }, .35)],
  laugh: [2, -16, (r) => { const m = new Mix(2.4), b = r.range(98, 122), n = 6, at = Array.from({ length: n }, (_, k) => .05 + k * .19 + k * k * .012); for (const [d, p, k] of [[0, -.15, 1], [.012, .3, .985]]) { const x = voice(1.9, r, { f0: t => b * k * (1.75 - .42 * t), amp: t => { let a = 0; for (let j = 0; j < n; j++) if (t > at[j]) a = Math.max(a, ad(t - at[j], .02, .075) * (1 - j * .1)); return a; }, path: [[0, 'uh'], [.1, 'a'], [.7, 'a'], [1, 'oh']], tract: .84, strain: .55, breath: .3, rough: .5 }); m.add(norm(x), d, .8, p); } return m.room({ time: 1.8, damp: .4, mix: .4 }).end(.002, .3); }],
};
