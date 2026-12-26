import { SR, convolve2, db, eq, minPhaseIR, mtof, noiseGen, sat } from './dsp.js';
/**
 * Extended Karplus-Strong strings into a two-stage 2x oversampled tube-style amp and a minimum-phase cabinet.
 * A string is a delay line with frequency dependent loss; pick position and pickup position are comb filters, bends and vibrato
 * move the (4-point interpolated) read head.
 */
const PI2 = Math.PI * 2, MASK = 4095;
/** One-pole loop coefficient whose loss at 4 kHz gives the wanted T60, for a loop running at f0. */
function loopFilter(f0, t60hi) { const G = Math.pow(10, -3 / (f0 * t60hi)), G2 = G * G, w = PI2 * 4000 / SR, u = 1 - G2 * Math.cos(w), v = 1 - G2; return v < 1e-9 ? 0 : Math.min(.97, (u - Math.sqrt(Math.max(0, u * u - v * v))) / v); }
const loopDelay = (b, f0) => { const w = PI2 * f0 / SR; return Math.atan2(b * Math.sin(w), 1 - b * Math.cos(w)) / w; };

/** One plucked string into `out`. mute 0..1 is palm-mute depth; `stop` seconds until the hand damps it. */
export function pluck(out, at, freq, { stop = 1, vel = 1, mute = 0, bright = .5, pickPos = .16, pickup = .11, t60 = 5, seed = 1, release = .018 } = {}) {
  const start = Math.round(at * SR), n = Math.min(out.length - start, Math.round((stop + release * 2.5) * SR)); if (start < 0 || n <= 0) return;
  const d = new Float32Array(MASK + 1), rnd = noiseGen(seed), T = mute ? .16 + .34 * (1 - mute) : t60, hi = mute ? .035 + .1 * (1 - mute) : .45 + .9 * bright, b = loopFilter(freq, hi), a = 1 - b, g = Math.pow(10, -3 / (freq * T)), L = SR / freq - loopDelay(b, freq), Li = Math.floor(L) - 1, fr = L - Math.floor(L);
  const c0 = -fr * (fr - 1) * (fr - 2) / 6, c1 = (fr + 1) * (fr - 1) * (fr - 2) / 2, c2 = -(fr + 1) * fr * (fr - 2) / 2, c3 = (fr + 1) * fr * (fr - 1) / 6, pp = Math.max(2, Math.round(L * pickup));
  const w = Math.max(3, Math.round(SR * (.00085 - .0005 * bright * vel) * (mute ? 1.25 : 1))), nz = Math.round(SR * .004), comb = Math.max(1, Math.round(L * pickPos)), exN = Math.max(w, nz) + comb + 1, ex = new Float32Array(exN), amp = vel * Math.sqrt(220 / Math.max(70, freq)) * 1.1;
  for (let i = 0; i < w; i++) { const p = (.5 - .5 * Math.cos(PI2 * (i + .5) / w)) * amp; ex[i] += p; ex[i + comb] -= p; } let lp = 0; for (let i = 0; i < nz; i++) { lp += (rnd() - lp) * (.25 + .4 * bright); const p = lp * amp * .22 * (1 - i / nz); ex[i] += p; ex[i + comb] -= p; }
  let s = 0, relAt = Math.round(stop * SR), rg = 1; const rk = Math.exp(-6.9 / (release * 2 * SR));
  for (let i = 0; i < n; i++) { const r = i - Li + MASK + 1, y = c0 * d[r & MASK] + c1 * d[(r - 1) & MASK] + c2 * d[(r - 2) & MASK] + c3 * d[(r - 3) & MASK]; s = a * y + b * s; const v = g * s + (i < exN ? ex[i] : 0) + 1e-18; d[i & MASK] = v; if (i > relAt) rg *= rk; out[start + i] += (v - .82 * d[(i - pp) & MASK]) * rg; }
}

/**
 * Monophonic lead: one string that keeps ringing across hammer-ons, pull-offs, slides and bends.
 * events: [{t, dur, midi, vel, legato, slide, bend (semitones bent up from), vib, mute, pinch}] sorted, not overlapping.
 */
export function leadString(out, events, { bright = .75, vibRate = 5.7, vibDepth = .28, seed = 3 } = {}) {
  const d = new Float32Array(MASK + 1), ex = new Float32Array(1024), rnd = noiseGen(seed), C = 24; let s = 0, prev = 0, Lc = 200, w = 0, live = false;
  for (let e = 0; e < events.length; e++) {
    const ev = events[e], nx = events[e + 1], start = Math.round(ev.t * SR), stop = Math.round((ev.t + ev.dur) * SR), nextAt = nx ? Math.round(nx.t * SR) : Infinity, tie = nextAt - stop < SR * .012 && (nx.legato || nx.slide), lim = Math.min(out.length, nextAt, stop + SR * .25);
    if (!live) { d.fill(0); s = 0; }
    const vel = ev.vel ?? 1, picked = !live || !(ev.legato || ev.slide), br = ev.pinch ? 1 : bright, f1 = mtof(ev.midi + (ev.pinch ? 24 : 0)), f0 = ev.bend ? mtof(ev.midi - ev.bend) : !picked ? prev : ev.slide ? f1 * .84 : f1, glide = ev.bend ? .13 : ev.slide ? .07 : .003, hold = ev.bend ? .035 : 0;
    const b = loopFilter(f1, ev.mute ? .05 : .5 + br * .9), a = 1 - b, ld = loopDelay(b, f1), per = SR / f1, g = Math.pow(10, -3 / (f1 * (ev.mute ? .22 : ev.dur > .9 ? 14 : 5.5))), gOff = Math.pow(10, -3 / (f1 * .05)), damp = picked ? Math.ceil(per) : 0, pp = Math.max(2, Math.round(per * .09));
    // excitation: a pick stroke, or the much softer tap of a fretting finger
    const pw = Math.max(3, Math.round(SR * (picked ? .0006 - .00028 * br * vel : .0009))), comb = Math.max(1, Math.round(per * (ev.pinch ? .07 : .15))), nz = 170, exN = Math.min(1024, Math.max(pw, nz) + comb), A = vel * (picked ? 1 : .2) * Math.sqrt(330 / f1) * 1.05; ex.fill(0);
    const add = (i, p) => { ex[i] += p; if (i + comb < 1024) ex[i + comb] -= p; }; for (let i = 0; i < pw; i++) add(i, (.5 - .5 * Math.cos(PI2 * (i + .5) / pw)) * A); for (let i = 0; i < nz; i++) add(i, rnd() * A * (picked ? ev.pinch ? .5 : .16 : .05) * (1 - i / nz));
    if (picked) Lc = SR / f0 - ld; let dL = 0, vph = 0;
    for (let i = 0, p = start; p < lim; i++, p++) {
      if (i % C === 0) { const t = i / SR, q = t < hold ? 0 : Math.min(1, (t - hold) / glide); let f = f0 === f1 ? f1 : f0 * Math.pow(f1 / f0, q * q * (3 - 2 * q)); if (ev.vib || ev.dur > .42) { const on = Math.min(1, Math.max(0, (t - (ev.vib ? .1 : .22)) / .22)); vph += PI2 * vibRate * C / SR; f *= 1 + on * vibDepth * .0578 * Math.sin(vph) * (ev.vib ? 1.25 : .7); } dL = (SR / f - ld - Lc) / C; }
      Lc += dL; const r = w - Lc + MASK + 1, ri = Math.floor(r), u = r - ri, x3 = d[(ri + 2) & MASK], x2 = d[(ri + 1) & MASK], x1 = d[ri & MASK], x0 = d[(ri - 1) & MASK];
      const y = x1 + .5 * u * (x2 - x0 + u * (2 * x0 - 5 * x1 + 4 * x2 - x3 + u * (3 * (x1 - x2) + x3 - x0))); s = a * y + b * s; const v = s * (i < damp ? .25 : p >= stop && !tie ? gOff : g) + (i < exN ? ex[i] : 0) + 1e-18; d[w] = v; out[p] += v - .7 * d[(w - pp) & MASK]; w = (w + 1) & MASK;
    }
    prev = f1; live = lim === nextAt;
  }
}

/** Halfband FIR (31 taps) for 2x over/undersampling. */
const HB = (() => { const h = []; let sum = 0; for (let k = 0; k < 8; k++) { const n = 2 * k + 1, w = .42 + .5 * Math.cos(Math.PI * n / 16) + .08 * Math.cos(2 * Math.PI * n / 16), v = Math.sin(Math.PI * n / 2) / (Math.PI * n) * w; h.push(v); sum += v; } return h.map(v => v * .25 / sum); })();
const CABS = {
  // mic'd 4x12 character: thump near 110, scooped 400, pick bite at 2.5-3.8k, cliff above 5k
  rock: [[20, -40], [55, -12], [90, 4], [130, 7], [220, 5.5], [420, -1], [800, -3], [1400, -2.5], [2200, -2], [3000, -.5], [3900, -3], [4800, -8], [6000, -16], [8000, -28], [12000, -48], [24000, -70]],
  metal: [[20, -40], [50, -10], [85, 6], [120, 8.5], [200, 6], [430, -2], [750, -4], [1300, -4.5], [2100, -5], [3100, -3.5], [4100, -7], [5200, -13], [6400, -21], [8500, -32], [12000, -46], [24000, -70]],
  lead: [[20, -50], [90, -16], [160, -1], [300, 5], [600, 4.5], [1100, 1], [1900, 1.5], [2800, 3], [3800, 1.5], [4800, -4], [6200, -14], [9000, -30], [24000, -70]],
  clean: [[20, -40], [80, -8], [140, 0], [300, 0], [700, -1.5], [1500, 0], [2800, 3], [4500, 3], [6000, -2], [8000, -10], [12000, -26], [24000, -60]]
};
export const PRESETS = {
  crunch: { cab: 'rock', drive: 24, push: 6, tight: 82, stage2: 1.7, bias: .22, scoop: -1.5, out: 1 },
  highgain: { cab: 'metal', drive: 36, push: 8, tight: 118, stage2: 2.4, bias: .12, scoop: -4.5, out: 1 },
  lead: { cab: 'lead', drive: 33, push: 5, tight: 150, stage2: 1.9, bias: .18, scoop: 1.5, out: 1 },
  clean: { cab: 'clean', drive: 4, push: 1, tight: 70, stage2: .75, bias: .25, scoop: -1, out: 1.2 }
};
/** Gain stages at 96 kHz: asymmetric first stage, coupling filter, second stage. Block based with unrolled filters: this is the hot loop. */
function drive2x(x, p, extra) {
  const N = 1024, H = 16, z = new Float64Array(N + H), u = new Float64Array(2 * N + 32), [h0, h1, h2, h3, h4, h5, h6, h7] = HB, hc = 1 - Math.exp(-PI2 * 60 / (2 * SR)), lc = 1 - Math.exp(-PI2 * 7500 / (2 * SR)), g1 = db(p.drive + extra), bias = p.bias, dc = sat(bias), g2 = p.stage2 * 1.6; let hp1 = 0, lp1 = 0, hp2 = 0;
  const shape = (v) => { v = v * g1 + bias; let y = (v > 3 ? 1 : v < -3 ? -1 : v * (27 + v * v) / (27 + 9 * v * v)) - dc; hp1 += (y - hp1) * hc; lp1 += (y - hp1 - lp1) * lc; v = lp1 * g2 - .06 * lp1 * lp1; y = v > 3 ? 1 : v < -3 ? -1 : v * (27 + v * v) / (27 + 9 * v * v); hp2 += (y - hp2) * hc; return y - hp2; };
  for (let o = 0; o < x.length; o += N) {
    const n = Math.min(N, x.length - o); z.copyWithin(0, N, N + H); for (let i = 0; i < n; i++) z[H + i] = x[o + i]; for (let i = n; i < N; i++) z[H + i] = 0; u.copyWithin(0, 2 * N, 2 * N + 32);
    for (let i = 0; i < N; i++) { const c = H + i - 8, v = h0 * (z[c] + z[c + 1]) + h1 * (z[c - 1] + z[c + 2]) + h2 * (z[c - 2] + z[c + 3]) + h3 * (z[c - 3] + z[c + 4]) + h4 * (z[c - 4] + z[c + 5]) + h5 * (z[c - 5] + z[c + 6]) + h6 * (z[c - 6] + z[c + 7]) + h7 * (z[c - 7] + z[c + 8]); u[32 + 2 * i] = shape(z[c]); u[33 + 2 * i] = shape(v * 2); }
    for (let i = 0; i < n; i++) { const m = 32 + 2 * i - 14; x[o + i] = .5 * u[m] + h0 * (u[m - 1] + u[m + 1]) + h1 * (u[m - 3] + u[m + 3]) + h2 * (u[m - 5] + u[m + 5]) + h3 * (u[m - 7] + u[m + 7]) + h4 * (u[m - 9] + u[m + 9]) + h5 * (u[m - 11] + u[m + 11]) + h6 * (u[m - 13] + u[m + 13]) + h7 * (u[m - 15] + u[m + 15]); }
  }
  x.copyWithin(0, LATENCY); x.fill(0, x.length - LATENCY);
}
/** Two DI tracks (l, r) through two rigs. With `mono`, l is one performance heard by two different microphones, r is output only. */
export function amp(l, r, preset, { seed = 1, drive = 0, mono = false, only } = {}) {
  const p = PRESETS[preset]; for (const x of mono ? [l] : only === undefined ? [l, r] : [[l, r][only]]) { eq(x, ['hp', p.tight, .6], ['peak', 820, .6, p.push]); drive2x(x, p, drive); eq(x, ['peak', 650, .7, p.scoop]); }
  if (mono) r.set(l); convolve2(l, r, minPhaseIR(CABS[p.cab], 1200, 2.6, seed), minPhaseIR(CABS[p.cab], 1200, 2.6, seed + 17)); const g = .32 * p.out; for (const x of [l, r]) for (let i = 0; i < x.length; i++) x[i] *= g;
}
/** Resampler delay in samples, removed so notes stay on the grid. */
const LATENCY = 15;
