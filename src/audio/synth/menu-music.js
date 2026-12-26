// "Black Hat Overture": the menu loop. 24 bars at 88 bpm in E minor: dusty drums, upright bass, a baritone guitar with too much
// tremolo, a whistler who knows something you do not, and a low choir when the plan comes together.
import { Mix, SR, ad, biquad, boom, bp, cymbal, drive, eq, fill, gain, guitar, hp, lp, midi, modal, osc, peak, pluck, sine, smooth, sweep, voice, white } from './parts.js';
import { brown, reverb, rms, rng } from './kit.js';
export const BPM = 88, BARS = 24, STEP = 60 / BPM / 4, SECONDS = BARS * 16 * STEP, SWING = .16;
const at = (bar, step) => (bar * 16 + step + (Math.floor(step) % 2 ? SWING : 0)) * STEP;

/* ---- players ---- */
function kit(r) {
  const kick = () => { const x = drive(boom(.42, 165, 47, .028, .12), 2.2, .2), c = lp(gain(white(.42, r), t => ad(t, .0005, .004)), 3500); for (let i = 0; i < x.length; i++) x[i] += c[i] * .35; return x; };
  const snare = (v) => { const x = modal(.32, [[186, .7, .035], [333, .4, .022], [512, .2, .014]], r), n = bp(white(.32, r), 3300, .45), h = hp(white(.32, r), 5200); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = x[i] * .9 + n[i] * ad(t, .0008, .055) * .95 * v + h[i] * ad(t, .0005, .022) * .4; } return drive(x, 1.6, .1); };
  const snap = () => { const x = bp(white(.12, r), r.range(1900, 2300), 2.2); return gain(x, t => (ad(t, .0006, .006) + .5 * ad(t - .009, .0006, .012)) * 2.4); };
  const hat = (open) => gain(hp(eq(white(open ? .3 : .09, r), 9000, 5, 1), 6800), t => ad(t, .0006, open ? .07 : r.range(.013, .02)));
  return { kick: [kick(), kick()], snare: [snare(1), snare(.9), snare(1.05)], ghost: [snare(.35), snare(.3)], snap: [snap(), snap(), snap()], hat: Array.from({ length: 6 }, () => hat(false)), open: [hat(true)] };
}
const upright = (sec, n, r) => { const f = midi(n), x = pluck(sec + .1, f, r, { t60: 2.1, bright: .4, pos: .22, dirt: .18, bend: t => 1 + .012 * Math.exp(-t / .03) }), b = sine(sec + .1, f, t => ad(t, .006, .42) * .5), th = gain(lp(white(sec + .1, r), 900), t => ad(t, .001, .008) * .5); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = (x[i] * .8 + b[i] + th[i]) * (1 - smooth(t, sec, sec + .09)); } return lp(eq(drive(x, 1.4, .1), 760, 4, .9), 2600); };
/** Baritone guitar: bright pick near the bridge, amp tremolo, a lazy scoop into long notes. */
const twang = (sec, n, r, { scoop = 0, trem = .5 } = {}) => { const x = pluck(sec + .25, midi(n), r, { t60: 3.4, bright: .88, pos: .09, dirt: .22, bend: t => 2 ** (-scoop * Math.exp(-t / .07) / 12) * (1 + (t > .35 ? .0035 * Math.sin(33 * t) : 0)) }); eq(x, 2300, 5, .8); hp(x, 95); const y = drive(x, 1.9, .12); return lp(gain(y, t => (1 - trem * (.5 + .5 * Math.sin(6.283 * 5.866 * t))) * (1 - smooth(t, sec, sec + .24))), 6200); };
const organ = (sec, notes, { slow = false } = {}) => { const out = new Float32Array(Math.round((sec + .2) * SR)); for (const n of notes) { const f = midi(n); for (const [h, g] of [[.5, .5], [1, 1], [1.5, .55], [2, .5], [3, .25], [4, .14]]) { const p = n * h; for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] += Math.sin(6.283 * f * h * t + p + .35 * Math.sin(6.283 * (slow ? .8 : 6.1) * t)) * g * .16; } } } return gain(drive(out, 1.8, .2), t => smooth(t, 0, slow ? .12 : .006) * (1 - smooth(t, sec, sec + .06))); };
const horns = (sec, notes, r, hit = true) => { const out = new Float32Array(Math.round((sec + .3) * SR)); for (const n of notes) for (const d of [-.06, .07]) { const x = sweep(osc(sec + .3, t => midi(n + d) * (1 - .02 * Math.exp(-t / .03)), { ph: r() }), 'lp', t => 350 + (hit ? 3100 : 1500) * (hit ? ad(t, .025, sec * .5) : smooth(t, 0, sec * .8)) + midi(n), 1.1); for (let i = 0; i < out.length; i++) out[i] += x[i] * .2; } return gain(drive(out, 1.6, .1), t => smooth(t, 0, hit ? .018 : .2) * (1 - smooth(t, sec, sec + .16))); };
/** One breath of whistling through [step, midi, length] notes, sliding between them. */
function whistleLine(notes, r) { const T = (notes.at(-1)[0] + notes.at(-1)[2]) * STEP + .3, n = bp(white(T, r), 2400, .8); let p = 0; const f = (t) => { let k = 0; while (k < notes.length - 1 && t >= notes[k + 1][0] * STEP) k++; const a = notes[k], b = notes[Math.max(0, k - 1)], u = smooth(t - a[0] * STEP, 0, .07); return midi(b[1] + (a[1] - b[1]) * u); }, amp = (t) => { let k = 0; while (k < notes.length - 1 && t >= notes[k + 1][0] * STEP) k++; const a = notes[k], u = t - a[0] * STEP, L = a[2] * STEP; return (.55 + .45 * smooth(u, 0, .09)) * (1 - smooth(u, L, L + .13)) * smooth(t, 0, .06); }; return fill(T, (t, i) => { const u = t; p += f(u) * (1 + .009 * smooth(u, .15, .5) * Math.sin(6.283 * 5.3 * u)) / SR; return (Math.sin(6.283 * p) + .07 * Math.sin(12.566 * p) + n[i] * .22) * amp(u) * .5; }); }
const choir = (sec, n, r) => { const f = midi(n) * 2 ** (r.range(-9, 9) / 1200), x = voice(sec + .5, r, { f0: () => f, amp: t => smooth(t, 0, .35) * (1 - smooth(t, sec, sec + .45)), path: [[0, 'oo'], [.3, 'oh'], [.8, 'oh'], [1, 'oo']], tract: r.range(.88, 1), strain: .12, breath: .22, rough: .12 }); return gain(x, .4 / peak(x)); };

/* ---- the chart ---- */
const E = 28, WALK = {
  Em: [[0, 0, 2.6], [3, 0, 1], [6, 3, 1.8], [8, 5, 1.8], [10, 6, .9], [11, 7, 2.4], [14, -2, 1.8]],
  Em2: [[0, 0, 4], [6, 7, 1.6], [8, 12, 2.4], [11, 10, 1], [12, 7, 1.8], [14, 3, 1.8]],
  C: [[0, 8, 2.6], [3, 8, 1], [6, 6, 1.8], [8, 3, 2.6], [11, 0, 1], [12, 3, 1.8], [14, 6, 1.8]],
  B: [[0, 7, 2.6], [3, 7, 1], [6, 5, 1.8], [8, 2, 1.8], [10, 1, 1], [11, 2, 2.4], [14, -1, 1.8]],
  Am: [[0, 5, 2.6], [3, 5, 1], [6, 8, 1.8], [8, 10, 1.8], [10, 11, .9], [11, 12, 2.4], [14, 8, 1.8]],
  F: [[0, 1, 2.6], [3, 1, 1], [6, 5, 1.8], [8, 7, 2.4], [11, 9, 1], [12, 7, 1.8], [14, 5, 1.8]],
};
const FORM = ['Em', 'Em2', 'C', 'B', 'Em', 'Em2', 'C', 'B', 'Am', 'Em2', 'F', 'B', 'Am', 'Em', 'F', 'B', 'Em', 'C', 'F', 'B', 'Em', 'C', 'F', 'B'];
const CHORD = { Em: [55, 59, 62, 66], Em2: [55, 59, 62, 66], C: [52, 58, 62, 64], B: [51, 57, 62, 63], Am: [55, 60, 64, 71], F: [51, 57, 59, 65] };
// [bar, step, note, steps, scoop]
const LEAD = [
  [1, 8, 59, 1.6, 0], [1, 10, 58, 1.6, 0], [1, 12, 57, 1.6, 0], [1, 14, 55, 2, 0], [2, 0, 52, 9, 1], [3, 6, 51, 1.8, 0], [3, 8, 54, 1.8, 0], [3, 10, 57, 1.8, 0], [3, 12, 60, 2.2, .5], [3, 14, 59, 2, 0],
  [4, 0, 52, 5, 1], [5, 4, 64, 1.8, 0], [5, 6, 62, 1.8, 0], [5, 8, 59, 1.6, 0], [5, 10, 58, 1.6, 0], [5, 12, 55, 3.6, 0], [6, 0, 52, 8, 1], [7, 4, 54, 1.8, 0], [7, 6, 57, 1.8, 0], [7, 8, 63, 6, 1],
  [8, 0, 64, 5.5, 1], [8, 6, 60, 1.8, 0], [8, 8, 57, 6, 0], [8, 14, 59, 1.8, 0], [9, 0, 67, 3.6, 1], [9, 4, 66, 3.6, 0], [9, 8, 64, 4, 0], [9, 12, 59, 3.8, 0], [10, 0, 65, 5.4, 1], [10, 6, 63, 1.8, 0], [10, 8, 60, 3.6, 0], [10, 12, 57, 3.6, 0], [11, 0, 63, 7.5, 1], [11, 10, 60, 1.8, 0], [11, 12, 59, 3.8, 0],
  [12, 0, 64, 3.6, 1], [12, 4, 69, 3.6, 0], [12, 8, 67, 2, 0], [12, 10, 66, 1.8, 0], [12, 12, 64, 3.6, 0], [13, 0, 67, 5.5, 1], [13, 6, 71, 5.4, 1], [13, 12, 66, 3.6, 0], [14, 0, 65, 3.6, 1], [14, 4, 69, 3.6, 0], [14, 8, 65, 1.8, 0], [14, 10, 63, 1.8, 0], [14, 12, 60, 3.6, 0], [15, 0, 59, 14, 2],
];
/** Group levels. `solo` renders one group on its own, which is how these were set. */
const LEVEL = { drums: 1, bass: .72, guitar: 1.75, organ: 2, horns: 1.4, choir: 1.8, whistle: .85, power: 1.25, dust: 1.5 };
export function renderMenuMusic(solo = null) {
  const lv = (g) => solo && solo !== g ? 0 : LEVEL[g];
  const r = rng('black hat'), m = new Mix(SECONDS), wet = new Mix(SECONDS), d = kit(r); let k = 0; const hum = () => r.range(-.004, .004);
  const put = (x, t, g, pan = 0, send = 0, group = 'drums') => { g *= lv(group); if (!g) return; m.loop(x, t, g, pan); if (send) wet.loop(x, t, g * send, pan * .6); }, pick = (a) => a[k++ % a.length];
  for (let b = 0; b < BARS; b++) {
    const quiet = b >= 16 && b < 20, build = b >= 20, name = FORM[b], last = b % 8 === 7;
    if (!quiet) for (const s of b & 1 ? [0, 7, 10] : [0, 3, 10]) put(pick(d.kick), at(b, s) + hum(), s ? .4 : .5, 0, .04); else if (b % 2 === 0) put(d.kick[0], at(b, 0), .42, 0, .1);
    for (const s of [4, 12]) { if (!quiet) put(pick(d.snare), at(b, s) + .004 + hum(), .78, .06, .28); put(pick(d.snap), at(b, s) + .006, quiet ? .62 : .42, -.25, .45); }
    if (!quiet) { for (const s of b & 1 ? [9, 15] : [7, 9]) put(pick(d.ghost), at(b, s) + hum(), .26, .1, .2); for (let s = 0; s < 16; s += 2) put(s === 14 && b & 1 ? d.open[0] : pick(d.hat), at(b, s) + hum(), (s % 4 ? .3 : .42) * r.range(.8, 1.1), .32, .05); for (const s of [3, 11]) put(pick(d.hat), at(b, s) + hum(), .18, .32); }
    if (last && !quiet) for (const [s, g] of [[13, .36], [14, .46], [15, .6]]) put(pick(d.snare), at(b, s), g, .1, .25);
    if (b % 8 === 0) put(cymbal(2.6, r, { decay: 1.2 }), at(b, 0), .3, .4, .2);
    for (const [s, n, L] of WALK[name]) { if (quiet && s % 4) continue; put(upright(L * STEP * .95, E + n + (n < -1 ? 12 : 0), r), at(b, s) + .003 + hum(), .62, -.04, .03, 'bass'); }
    if (b >= 4 && !quiet) for (const s of [6, 14]) put(organ(STEP * .9, CHORD[name]), at(b, s) + hum(), b < 8 ? .13 : .18, -.45, .25, 'organ');
    if (b >= 8 && b < 16) put(organ(STEP * 15.5, CHORD[name], { slow: true }), at(b, 0), .055, .3, .3, 'organ');
    if (build) { put(horns(STEP * 1.6, CHORD[name].map(n => n - 12), r), at(b, 0), .3, .35, .3, 'horns'); put(horns(STEP * 1.2, CHORD[name].map(n => n - 12), r), at(b, 6), .24, .35, .3, 'horns'); if (last) put(horns(STEP * 7.5, CHORD[name].map(n => n), r, false), at(b, 8), .26, -.2, .4, 'horns'); }
    if (b >= 16 && b % 2 === 0) for (const [n, p] of [[40, -.5], [47, .5], [52, -.2], [55, .3], [40, .6], [52, -.7]]) put(choir(STEP * 30, n, r), at(b, 0), build ? .13 : .1, p, .6, 'choir');
  }
  for (const [b, s, n, L, sc] of LEAD) put(twang(L * STEP, n, r, { scoop: sc }), at(b, s) + .006 + hum(), b < 8 ? .34 : .4, -.18, .42, 'guitar');
  // power chords shadow the last four bars
  for (const [b, n] of [[20, 40], [21, 36], [22, 41], [23, 35]]) for (const [s, L] of [[0, 5], [6, 1.6], [8, 1.2], [11, 4.4]]) { const g = guitar(L * STEP + .06, r, [n, n + 7], { t60: 3, amt: 9, top: 3900 }); g.end(.001, .05); const o = at(b, s); m.stereo(g, o, .16 * lv('power'), true); wet.stereo(g, o, .05 * lv('power'), true); }
  const w1 = [[0, 83, 7.5], [8, 88, 7.5], [16, 90, 3.6], [20, 91, 3.6], [24, 90, 3.6], [28, 87, 4], [32, 89, 5.6], [38, 88, 1.8], [40, 84, 7.5], [48, 83, 12]], w2 = [[0, 88, 5.6], [6, 91, 1.8], [8, 95, 7.6], [16, 94, 3.6], [20, 91, 3.6], [24, 88, 7.6], [32, 89, 3.6], [36, 93, 3.6], [40, 92, 1.8], [42, 89, 5.6], [48, 87, 13]];
  put(whistleLine(w1, r), at(16, 0), .2, .12, .8, 'whistle'); put(whistleLine(w2, r), at(20, 0), .19, .12, .8, 'whistle');
  // needle noise keeps the quiet bars alive
  const dust = lp(brown(SECONDS, r), 500); for (let i = 0; i < SECONDS * 14; i++) { const o = Math.floor(r() * (dust.length - 40)), g = .5 * r() ** 4; for (let j = 0; j < 24; j++) dust[o + j] += g * (r() * 2 - 1) * Math.exp(-j / 5); } const f = 4800; for (let i = 0; i < f; i++) { dust[i] *= i / f; dust[dust.length - 1 - i] *= i / f; } m.add(dust, 0, .02 * lv('dust'));
  const v = reverb(wet, { time: 1.9, damp: .42, size: 1.1, pre: .018, loop: true, low: 240 }); m.stereo(v, 0, .8);
  if (solo) return [m.L, m.R];
  // glue: tape-soft peaks, a little weight and air
  const g = .16 / Math.max(rms(m.L), rms(m.R)); for (const x of [m.L, m.R]) { loopEq(x); for (let i = 0; i < x.length; i++) { const y = x[i] * g * 1.25; x[i] = y / Math.sqrt(1 + (y * .85) ** 2); } } const p = Math.max(peak(m.L), peak(m.R)); if (p > .92) m.norm(.92);
  return [m.L, m.R];
}
/** Filters have to be warmed with the end of the loop or the seam ticks. */
function loopEq(x) { const k = SR >> 1, y = new Float32Array(x.length + k); y.set(x.subarray(x.length - k)); y.set(x, k); biquad(y, 'hp', 34, .7); biquad(y, 'ls', 95, .7, 1.5); biquad(y, 'hs', 7500, .7, 2.5); x.set(y.subarray(k)); }
