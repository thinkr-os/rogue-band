// The drums themselves: one strike in, one stereo sound out. Pure synthesis on the toolbox of src/audio, no samples, runs in a worker and in Node.
import { Mix, SR, ad, biquad, bp, buf, clamp, drive, eq, fade, gain, hp, lp, modal, osc, peak, rng, sine, white } from '../../audio/synth/kit.js';
import { CRASH, FLOOR, HAT, KICK, SNARE, TOM } from '../lanes.js';

const add = (x, y, g = 1) => { const n = Math.min(x.length, y.length); for (let i = 0; i < n; i++) x[i] += y[i] * g; return x; };
const burst = (sec, r, d, a = .0002) => gain(white(sec, r), t => ad(t, a, d));
/** Sine that falls onto its pitch the way a struck skin does. */
const skin = (sec, f, up, drop, d, a = .0005) => sine(sec, t => f * (1 + up * Math.exp(-t / drop)), t => ad(t, a, d));
const lerp = (a, b, k) => a + (b - a) * k;

function kick(p, v, r) {
  const k = p.kick, sec = Math.min(1.1, k.decay * 6 + .1), d = k.decay * lerp(.75, 1.05, v), hard = v * v;
  const x = skin(sec, k.f * r.range(.99, 1.01), (k.top / k.f - 1) * lerp(.6, 1.1, v), k.drop, d); add(x, skin(sec, k.f * 1.72, 1.6 * v, k.drop * .8, d * .35), .3 * (1 - p.electric)); add(x, lp(burst(.12, r, .016), 420), .5 * (1 - p.electric)); drive(x, lerp(1, 1.6, v), .12);
  add(x, bp(burst(.04, r, .0032), k.clickF * r.range(.93, 1.07), .7), 5 * k.click * lerp(.12, 1, hard)); add(x, sine(.02, t => 500 + 1700 * Math.exp(-t / .0015), t => ad(t, .0002, .0025)), .75 * k.click * lerp(.25, 1, v));
  eq(x, 340, p.electric ? -2 : -5, .9); return hp(x, 30, .6);
}
function snare(p, v, r) {
  const k = p.snare, sec = Math.min(.9, Math.max(k.wires * 5, k.ring * 6) + .06), x = buf(sec), f = k.f * r.range(.985, 1.015), up = lerp(.12, .42, v), edge = r.range(.6, 1.3);
  for (const [m, g, d] of [[1, .8, 1], [1.62, .42 * edge, .62], [2.3, .2 / edge, .45], [3.05, .12 * edge, .4]]) add(x, skin(sec, f * m, up, .007, k.ring * d * lerp(.8, 1.1, v)), g * k.body * lerp(.55, 1, v));
  const w = white(sec, r); hp(w, lerp(1500, 1000, v)); lp(w, k.air * lerp(.5, 1, v), .6); eq(w, 2700, 3); let z = 0; const fast = k.wires * .3; gain(w, t => Math.min(1, t / .0008) * (.72 * Math.exp(-t / fast) + .28 * Math.exp(-t / k.wires))); z = lerp(.75, 1, v); add(x, w, 2.1 * z);
  drive(x, lerp(1, 1.5, v), .1); add(x, bp(burst(.03, r, .0035), r.range(3300, 4300), .6), 4.5 * k.crack * lerp(.12, 1, v * v)); return hp(eq(x, 850, -2, .8), 110, .6);
}
const SQUARES = [205.3, 304.4, 369.6, 522.7, 540, 800];   // the six oscillators of the old machine
const machine = (sec, r, k = 1) => { const x = buf(sec); for (const f of SQUARES) add(x, osc(sec, f * k * r.range(.997, 1.003), { shape: 'pulse', ph: r() }), .16); return x; };
/** Struck brass: a dense crowd of partials. The set belongs to the cymbal (seed), the balance to the strike (r). */
function brass(sec, seed, r, count, lo, hi, d, tilt) {
  const c = rng(seed), parts = []; for (let i = 0; i < count; i++) { const u = c(), f = lo * (hi / lo) ** u; parts.push([f, r.range(.35, 1) * 10 ** (tilt * u / 20) / Math.sqrt(count) * 2, d * c.range(.6, 1.3) * lerp(1.25, .45, u)]); } return modal(sec, parts, r);
}
function hat(p, v, r) {
  const k = p.hat, d = k.decay * lerp(.6, 1.15, v), sec = Math.min(.7, d * 6 + .03), x = buf(sec), e = p.electric;
  if (e < 1) { add(x, brass(sec, 'hat', r, 60, k.lo, 15500, d, 2), 1.1 * (1 - e)); add(x, hp(gain(white(sec, r), t => ad(t, .0003, d * .7)), 7400, .8), k.noise * lerp(.35, .7, v) * (1 - e)); add(x, bp(burst(.01, r, .0014), 5200, .7), 1.5 * lerp(.2, 1, v) * (1 - e)); }
  if (e > 0) { const m = machine(sec, r, 1.25); bp(m, 9800, .9); gain(m, t => ad(t, .0003, d)); add(x, m, 5 * e); add(x, hp(burst(sec, r, d * .35), 8000), .3 * e); }
  return hp(lp(x, lerp(10500, 17500, v), .6), lerp(4800, 6200, e), .8);
}
function tom(p, v, r, k) {
  const sec = Math.min(1.4, k.decay * 5 + .08), x = buf(sec), f = k.f * r.range(.988, 1.012), up = lerp(.15, .55, v) * r.range(.85, 1.15), pos = r.range(.7, 1.3), soft = 1 - p.electric;
  for (const [m, g, d] of [[1, 1, 1], [1.59, .42 * pos, .5], [2.14, .22 / pos, .38], [2.65, .13 * pos, .3], [3.16, .08, .22]]) if (m === 1 || soft > 0) add(x, skin(sec, f * m, up, .022, k.decay * d * lerp(.8, 1.05, v)), g * (m === 1 ? 1 : soft));
  drive(x, lerp(1, 1.5, v), .12); add(x, bp(burst(.09, r, .013), 1500 * r.range(.85, 1.15), .5), 1.5 * k.skin * lerp(.3, 1, v)); add(x, bp(burst(.03, r, .0026), 3600 * r.range(.9, 1.1), .6), 3.4 * k.skin * lerp(.1, 1, v * v)); return hp(eq(x, 420, -3 * soft, .9), 45, .6);
}
/** Both sides are the same cymbal heard from two places. */
function crash(p, v, r) {
  const k = p.crash, d = k.decay * lerp(.7, 1.1, v), sec = Math.min(3.2, d * 4 + .2), m = new Mix(sec), e = p.electric;
  for (const side of ['L', 'R']) {
    const x = buf(sec);
    if (e < 1) { add(x, brass(sec, 'crash', r, 110, k.lo, 15000, d, 3), 1.35 * (1 - e)); const n = hp(white(sec, r), 3400, .6); gain(n, t => Math.min(1, t / .002) * (.55 * Math.exp(-t / (d * .16)) + .3 * Math.exp(-t / (d * .75)))); add(x, n, .9 * k.bright * lerp(.45, 1, v) * (1 - e)); }
    if (e > 0) { const q = machine(sec, r, 1.6); bp(q, 7200, .7); gain(q, t => .75 * ad(t, .0005, d * .2) + .5 * ad(t, .0005, d)); add(x, q, 4 * e); const n = hp(white(sec, r), 5200); gain(n, t => ad(t, .0005, d * .5)); add(x, n, .35 * e); }
    add(x, bp(burst(.03, r, .004), 3900, .5), 2.2 * lerp(.15, 1, v)); eq(x, 1000, -7, .7); hp(x, 480, .7); lp(x, lerp(8000, 17000, clamp(v * k.bright)), .6); m[side].set(x.subarray(0, m.n));
  }
  return m;
}

/** Loudness of a short sound as the ear takes it: K-weighted, loudest 50 ms, in dB. */
export function level(m) {
  const w = 2400; let top = 0; const y = [m.L, m.R].map(x => biquad(biquad(Float32Array.from(x), 'hs', 1500, .707, 4), 'hp', 38, .5)), n = y[0].length; let s = 0;
  for (let i = 0; i < n; i++) { s += y[0][i] ** 2 + y[1][i] ** 2; if (i >= w) s -= y[0][i - w] ** 2 + y[1][i - w] ** 2; if (s > top) top = s; } return 10 * Math.log10(top / w / 2 + 1e-12);
}
export const PAN = { [SNARE]: -.04, [HAT]: -.42, [TOM]: .1, [CRASH]: .3, [FLOOR]: .5, [KICK]: 0 };
/** Velocity of each layer, and how many versions of each there are. Crashes ring over each other anyway, so they need fewer. */
export const LAYERS = { [SNARE]: [.2, .42, .68, .95], [HAT]: [.25, .5, .75, 1], [TOM]: [.3, .6, .95], [CRASH]: [.4, .9], [FLOOR]: [.3, .6, .95], [KICK]: [.3, .62, .95] };
export const VARIANTS = { [SNARE]: 5, [HAT]: 5, [TOM]: 3, [CRASH]: 3, [FLOOR]: 3, [KICK]: 4 };
/** Everything in one kit, the sounds a player needs first in front. */
export const plan = () => { const out = []; for (const lane of [KICK, SNARE, HAT, CRASH, TOM, FLOOR]) LAYERS[lane].forEach((v, layer) => { for (let i = 0; i < VARIANTS[lane]; i++) out.push({ lane, layer, i, rank: i * 4 + Math.abs(LAYERS[lane].length - 1.6 - layer) }); }); return out.sort((a, b) => a.rank - b.rank); };

/** One strike. Returns { L, R, level }: peak at .9 of full scale, `level` tells how loud that is, so the player of the buffer sets the volume. */
export function strike(p, lane, layer, i) {
  const v = LAYERS[lane][layer], r = rng(`${lane}:${layer}:${i}`); let m;
  if (lane === CRASH) m = crash(p, v, r); else { const x = lane === KICK ? kick(p, v, r) : lane === SNARE ? snare(p, v, r) : lane === HAT ? hat(p, v, r) : tom(p, v, r, lane === TOM ? p.tom : p.floor); m = new Mix(x.length / SR + Math.min(.45, p.room.time * .5)); m.add(x, 0, 1, PAN[lane] * (1 - p.electric * .3)); }
  if (p.box > .1) m.each(x => { eq(x, 620, p.box, .8); lp(x, 9500, .7); }); m.norm(.8); if (p.room.mix > .01) m.room({ ...p.room, mix: p.room.mix * (lane === KICK ? .35 : lane === HAT ? .4 : 1), pre: .004 });
  if (p.grit > 1.05) { m.norm(.8); m.each(x => drive(x, p.grit, 0)); if (lane !== KICK) m.each(x => hp(x, lane === HAT || lane === CRASH ? 300 : 40)); }
  tame(m, CREST[lane]); trim(m); m.norm(.9); return { L: m.L, R: m.R, level: level(m) };
}
/** dB between the tip of a sound and its loudness. Records have no room above them, so the tips are rounded off here, once, instead of by a limiter that would pull the song down with every hit. */
export const CREST = { [SNARE]: 7, [HAT]: 13, [TOM]: 6.5, [CRASH]: 10, [FLOOR]: 6.5, [KICK]: 6 };
function tame(m, crest) {
  for (let k = 0; k < 24; k++) { const top = Math.max(peak(m.L), peak(m.R)); if (20 * Math.log10(top) - level(m) <= crest) return; const c = top * .9, knee = c * .55, f = (v) => { const a = Math.abs(v); return a <= knee ? v : Math.sign(v) * (knee + (c - knee) * Math.tanh((a - knee) / (c - knee))); }; for (const x of [m.L, m.R]) for (let i = 0; i < x.length; i++) x[i] = f(x[i]); }
}
/** Drop the inaudible end. */
function trim(m) { const lim = Math.max(peak(m.L), peak(m.R)) * .0011; let n = m.n; while (n > 2400 && Math.abs(m.L[n - 1]) < lim && Math.abs(m.R[n - 1]) < lim) n--; m.L = m.L.slice(0, n); m.R = m.R.slice(0, n); fade(m.L, .0002, .03); fade(m.R, .0002, .03); }
/** What a miss sounds like: the stick on the rim of a pillow. Short, dull, no pitch, nothing above 3 kHz. */
export function dud(i) { const r = rng('dud' + i), x = lp(burst(.12, r, .012, .001), 1100 * r.range(.85, 1.15), .7); add(x, skin(.12, 150 * r.range(.9, 1.1), .4, .01, .02, .001), .5); add(x, bp(burst(.03, r, .002, .0005), 2100 * r.range(.9, 1.1), 1.2), .5); const m = new Mix(.14); m.add(hp(x, 90), 0, 1, 0); trim(m); m.norm(.9); return { L: m.L, R: m.R, level: level(m) }; }
