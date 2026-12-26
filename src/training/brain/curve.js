/**
 * How failure grows with speed, for one cause. A small Bayesian fit on a fixed grid of S-curves: chance of failing at pace v is
 * hi / (1 + e^((mu - log2 v) / s)), on top of whatever else goes wrong anyway. Everything is tabulated once, a fit is a few thousand additions.
 */
export const BINS = 40, PER_OCT = 8;                       // pace 1..32 notes a second in steps of 9 %
export const binOf = (pace) => { const b = Math.round(Math.log2(pace) * PER_OCT); return b < 0 ? 0 : b >= BINS ? BINS - 1 : b; };
export const paceOf = (bin) => 2 ** (bin / PER_OCT);
const MU = [], S = [.045, .13, .3], HI = [.22, .4, .6, .8, .97]; for (let x = -.75; x <= 4.6; x += .0625) MU.push(x);
const G = MU.length * S.length * HI.length, Q = new Float64Array(G * BINS), V90 = new Float64Array(G), PR = new Float64Array(G), HOLD = Math.log2(1.0);
{ let g = 0; for (const mu of MU) for (const s of S) for (const hi of HI) { for (let b = 0; b < BINS; b++) Q[g * BINS + b] = hi / (1 + Math.exp((mu - b / PER_OCT) / s)); V90[g] = Math.max(-1.2, mu + s * Math.log(.1 / (hi - .1))); PR[g] = s === .13 ? .6 : s === .3 ? -1 : 0; g++; } }
const LP = new Float64Array(G);

/**
 * n[b], f[b]: tries and failures per speed bin (may be fractional). r[b]: chance of failing there for other reasons.
 * @returns {{q:Float64Array, breaks:number, sd:number, hi:number, low:boolean}} q = extra chance of failing per bin; breaks = pace (notes/s) up to
 *   which nine out of ten survive this cause; sd in octaves; low = it already fails at the slowest speed seen, so breaks is a guess
 */
export function fitCurve(n, f, r) {
  let best = -Infinity; const use = []; for (let b = 0; b < BINS; b++) if (n[b] > 0) use.push(b);
  for (let g = 0; g < G; g++) {
    let l = PR[g]; const o = g * BINS; for (const b of use) { const s = (1 - Math.min(.9, r[b])) * (1 - Q[o + b]), p = 1 - s; l += f[b] * Math.log(p < 1e-4 ? 1e-4 : p) + (n[b] - f[b]) * Math.log(s); }
    LP[g] = l; if (l > best) best = l;
  }
  const q = new Float64Array(BINS); let z = 0, m = 0, v = 0, h = 0;
  for (let g = 0; g < G; g++) { const w = Math.exp(LP[g] - best); if (w < 1e-5) continue; z += w; m += w * V90[g]; v += w * V90[g] * V90[g]; h += w * HI[g % HI.length]; const o = g * BINS; for (let b = 0; b < BINS; b++) q[b] += w * Q[o + b]; }
  m /= z; for (let b = 0; b < BINS; b++) q[b] /= z; const slow = use.length ? use[0] / PER_OCT : 0;
  return { q, breaks: 2 ** Math.max(HOLD, m), sd: Math.sqrt(Math.max(0, v / z - m * m)), hi: h / z, low: m < slow - .06 };
}
