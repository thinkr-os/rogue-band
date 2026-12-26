// Impulse responses, and thunder.
import { Mix, SR, ad, biquad, bp, brown, fade, gain, hp, lp, pink, rng, smooth, white } from './kit.js';

/**
 * Room response from a few honest numbers: early reflections off six walls, then a diffuse tail whose highs die first.
 * Outdoors there is hardly a tail, only soft slaps coming back from buildings and trees.
 * @param {{size:number, damping:number, outdoor:number, rt60?:number, predelay?:number, early?:number}} o size, damping, outdoor and
 * early (share of early reflections) 0..1; rt60 and predelay in seconds. What is left out follows from size.
 */
export function renderIR({ size = .5, damping = .5, outdoor = 0, rt60, predelay, early = .5 }) {
  const r = rng('ir' + size + damping + outdoor), indoor = 1 - outdoor, rt = rt60 || (.45 + 5.8 * size ** 1.5) * (1 - .55 * damping) * indoor + .55 * outdoor, sec = Math.min(7.5, Math.max(rt * 1.15, outdoor ? .95 + size * .5 : 0)), n = Math.round(sec * SR), out = [new Float32Array(n), new Float32Array(n)];
  const pre = predelay ?? .004 + .03 * size, dims = [7 + 46 * size, 11 + 62 * size, 4 + 22 * size];
  out.forEach((x, ch) => {
    const bands = [[250, 1.25, 'lp'], [900, 1, 'bp'], [2800, .8 - .35 * damping, 'bp'], [7000, .5 - .3 * damping, 'hp']], tail = (.9 * indoor + .16 * outdoor);
    for (const [f, k, type] of bands) { const d = rt * k / 6.91, y = biquad(white(sec, r), type, f, type === 'bp' ? .6 : .7), g = tail * [.7, 1, .75, .32][bands.findIndex(b => b[0] === f)]; for (let i = 0; i < n; i++) { const t = i / SR - pre; if (t > 0) x[i] += y[i] * g * Math.exp(-t / d) * Math.min(1, t / (.012 + .03 * size)); } }
    for (let k = 0; k < 14 && indoor > .1; k++) { const path = dims[k % 3] * (1 + Math.floor(k / 3) * .8) * r.range(.75, 1.25), t = pre + path / 343 * .6, i = Math.round((t + (ch ? .0004 : 0) * r()) * SR), g = 4.8 * early * indoor / (1 + path * .12) * (r() < .5 ? -1 : 1) * (1 - .5 * damping); for (let j = 0; j < 26 && i + j < n; j++) x[i + j] += g * Math.exp(-j / 6) * (j ? r.range(-.5, .6) : 1); }
    for (let k = 0; k < 4 && outdoor > .1; k++) { const t = (.105 + .16 * size) * [1, 1.72, 2.55, 3.6][k] * (ch ? 1.06 : .97), s = lp(gain(white(.09, r), u => ad(u, .012 + .006 * k, .016 + .008 * k)), 3200 - 550 * k), o = Math.round(t * SR), g = outdoor * [2.6, 1.7, 1, .55][k]; for (let j = 0; j < s.length && o + j < n; j++) x[o + j] += s[j] * g; }
    hp(x, 90, .6); fade(x, 0, sec * .2);
  });
  let e = 0; for (const x of out) for (const v of x) e += v * v; const g = 1 / Math.sqrt(e / 2); for (const x of out) for (let i = 0; i < n; i++) x[i] *= g; return out;
}
/** Bright, long and slowly blooming: what the lead dissolves into during Villainy. */
export function shimmerIR() {
  const r = rng('shimmer'), sec = 3.4; const out = [0, 1].map(() => { const x = white(sec, r), y = hp(Float32Array.from(x), 2600); lp(x, 6500); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = (x[i] * .7 * Math.exp(-t / .55) + y[i] * .55 * Math.exp(-t / .75)) * smooth(t, 0, .09); } return fade(hp(x, 420), 0, .8); });
  let e = 0; for (const x of out) for (const v of x) e += v * v; const g = 1 / Math.sqrt(e / 2); for (const x of out) for (let i = 0; i < x.length; i++) x[i] *= g; return out;
}

/** Distant thunder: a crack that has lost its highs, then rolls arriving from further and further up the cloud. */
export function thunder(i) {
  const r = rng('thunder' + i), T = 8, m = new Mix(T); let at = .02; const near = [.9, .35, .15, .6][i % 4];
  for (let k = 0; k < 9; k++) { const L = r.range(.8, 2.4), f = 150 + 900 * near / (1 + k * .6), x = lp(brown(L, r), f, .8), y = bp(pink(L, r), f * 1.3, .7); for (let i = 0; i < x.length; i++) x[i] = x[i] * .55 + y[i] * .9; m.add(gain(x, t => ad(t, .02 + k * .03, L * .22)), at, 1.6 / (1 + k * .3), r.range(-.7, .7)); at += r.range(.12, .75); }
  if (near > .5) m.add(gain(hp(white(.5, r), 500), t => ad(t, .001, .04) * (.4 + .6 * r())), .01, .25); m.stereo(m.verb({ time: 3, damp: .75, size: 1.8, low: 40 }), 0, .6).each(x => hp(x, 38, .7)); m.end(.004, 1.5).norm(.75); return [m.L, m.R];
}
