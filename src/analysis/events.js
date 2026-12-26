import { boxBlur, movingMax, percentile, slowPercentile } from './dsp.js';
import { GROUPS, PITCH_LO, PITCH_N } from './features.js';

/**
 * One audible attack. Every later stage works on this single list; "voices" (drums, bass, riff, vocal) are only different scorings of it.
 * @typedef {Object} Ev
 * @property {number} t       attack time in seconds, refined on the 1 ms envelopes
 * @property {number} str     overall salience, ~1 for a typical loud hit of this song
 * @property {Float32Array} g normalised flux per band group
 * @property {number} kick @property {number} snare @property {number} hat   0..~1.3
 * @property {number} tonal   how much a sustained pitched component starts here, 0..1
 * @property {number} bass    a new bass note starts here, 0..1
 * @property {number} pitch   MIDI of the pitched component, 0 if none  @property {number} bpitch bass MIDI
 * @property {number} vox     0..1, filled in by voices.js   @property {number} loop 0..1 part of the repeating backing
 */

/** Per-group adaptive normalisation of the flux curves. Quiet passages are measured against themselves, but silence is not amplified. */
export function normaliseFlux(fx, lo = 0, hi = fx.flux[0].n, refs = null) {
  const rate = fx.fluxRate, out = [], used = [];
  for (let g = 0; g < GROUPS; g++) {
    const f = fx.flux[g].a.subarray(lo, hi), n = f.length, x = new Float32Array(n); out.push(x); if (!n || !fx.groupN[g]) { used.push(1); continue; }
    const top = movingMax(f, Math.round(rate * .15)), glob = refs ? refs[g] : Math.max(percentile(top, .85), .02); used.push(glob);
    const med = slowPercentile(f, Math.round(rate * 1.2), .5), loc = refs ? null : slowPercentile(top, Math.round(rate * 6), .85);
    for (let i = 0; i < n; i++) { const ref = loc ? Math.max(.4 * glob, .5 * loc[i] + .25 * glob) : glob; const v = (f[i] - med[i] * 1.15) / ref; x[i] = v > 0 ? (v > 1.6 ? 1.6 : v) : 0; }
  }
  return { x: out, refs: used };
}
const W = [1, .55, .75, .95, .8, .6];
/** Detection function: mostly additive, but one band alone (a lone hat, a lone sub note) still counts. */
export function detectionCurve(nx) {
  const n = nx[0].length, d = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let g = 0; g < GROUPS; g++) { const v = nx[g][i] * W[g]; s += v; if (v > m) m = v; } d[i] = .22 * s + .45 * m; }
  return d;
}

/** Finds the attack inside [t-back, t+fwd] on one fine envelope. Returns {t, c} with c = contrast 0..1. */
const seg = new Float32Array(400);
export function attackTime(env, rate, t, back, fwd, sm) {
  const i0 = Math.max(0, Math.floor((t - back) * rate)), i1 = Math.min(env.length - 1, Math.ceil((t + fwd) * rate)); let n = i1 - i0; if (n < 8) return null; if (n > 400) n = 400;
  // running mean over 2*sm+1 ms keeps low-frequency ripple from looking like attacks
  let s = 0, c = 0; for (let k = i0 - sm; k < i0 + sm; k++) if (k >= 0 && k < env.length) { s += env[k]; c++; }
  for (let j = 0; j < n; j++) { const a = i0 + j + sm, b = i0 + j - sm - 1; if (a < env.length) { s += env[a]; c++; } if (b >= 0) { s -= env[b]; c--; } seg[j] = s / Math.max(1, c); }
  const dl = Math.max(3, sm + 2); let best = -1, bv = 0; for (let j = dl; j + dl < n; j++) { const a = seg[j - dl], b = seg[j + dl], v = (b - a) * (b - a) / (b + a + 1e-9); if (b > a && v > bv) { bv = v; best = j; } }
  if (best < 0) return null;
  let hi = 0, hiAt = best; for (let j = best, e = Math.min(n, best + 14 + sm * 2); j < e; j++) if (seg[j] > hi) { hi = seg[j]; hiAt = j; }
  let lo = hi; for (let j = best, e = Math.max(0, best - 14 - sm * 2); j >= e; j--) if (seg[j] < lo) lo = seg[j];
  const th = lo + (hi - lo) * .3; let j = best + dl < hiAt ? best + dl : hiAt; while (j > 0 && seg[j] > th) j--;
  const f = seg[j + 1] > seg[j] ? (th - seg[j]) / (seg[j + 1] - seg[j]) : 0;
  return { t: (i0 + j + f + .5) / rate, c: (hi - lo) / (hi + 1e-6) };
}
const BANDS = [{ sm: 4, off: .0035, w: .5 }, { sm: 1, off: .001, w: 1 }, { sm: 1, off: 0, w: 1.1 }];
/** Refines a coarse flux time to the physical attack using low/mid/high envelopes. g = group strengths. */
export function refineOnset(fx, t, g, back = .045, fwd = .03) {
  const need = [Math.max(g[0], g[1] * .7), Math.max(g[2], g[3]), Math.max(g[4] * .9, g[5])]; let sw = 0; const c = [];
  for (let b = 0; b < 3; b++) { if (need[b] < .12) continue; const r = attackTime(fx.env[b].a.subarray(0, fx.env[b].n), fx.envRate, t, back, fwd, BANDS[b].sm); if (!r || r.c < .1) continue; const w = need[b] * r.c * r.c * BANDS[b].w; c.push({ t: r.t - BANDS[b].off, w }); sw += w; }
  if (!sw) return { t: t - .004, conf: 0 };
  // sharpest cluster within 12 ms wins; a mean over disagreeing bands would sit on neither attack
  let best = null, bw = 0; for (const a of c) { let w = 0, m = 0; for (const b of c) if (Math.abs(a.t - b.t) < .012) { w += b.w; m += b.w * b.t; } if (w > bw) { bw = w; best = m / w; } }
  return { t: best, conf: Math.min(1, bw) };
}

const sortBuf = new Float32Array(160);
/** Linear attack height and short-term decay on the three fine envelopes: [low, mid, high, midDecay]. */
function attackAmps(fx, t) {
  const o = [0, 0, 0, 0], R = fx.envRate, i = Math.round(t * R);
  for (let b = 0; b < 3; b++) {
    const e = fx.env[b].a, n = fx.env[b].n, w = b ? 3 : 8; let pre = 0, c = 0; for (let k = Math.max(0, i - 26); k < i - 2 && k < n; k++) { pre += e[k]; c++; } pre = c ? pre / c : 0;
    let best = 0, run = 0; const e1 = Math.min(n, i + (b ? 22 : 45)); for (let k = Math.max(0, i - 2), m = 0; k < e1; k++, m++) { run += e[k]; if (m >= w) run -= e[k - w]; if (m >= w - 1 && run / w > best) best = run / w; }
    o[b] = Math.max(0, best - pre); if (b === 1) { let s = 0, d = 0; for (let k = i + 85; k < Math.min(n, i + 120); k++) { s += e[k]; d++; } o[3] = d ? Math.max(0, Math.min(1, 1 - (s / d - pre) / (best - pre + 1e-6))) : 0; }
  }
  return o;
}
/** Drum scores need song-wide references for how hard this mix hits. */
export function scoreDrums(ev, refs) {
  const p = (b) => Math.max(1e-5, percentile(Float32Array.from(ev, e => e.amp[b]), .93)); refs ??= ev.length ? [p(0), p(1), p(2)] : [1, 1, 1];
  for (const e of ev) {
    const l = Math.min(1.4, e.amp[0] / refs[0]), m = Math.min(1.4, e.amp[1] / refs[1]), h = Math.min(1.4, e.amp[2] / refs[2]);
    e.kick = Math.min(1.3, Math.pow(l, .8) * Math.min(1, .3 + e.g[0] * 1.4)); e.snare = Math.min(1.3, Math.pow(m * h, .5) * Math.min(1, .25 + e.flat * 1.9) * (.45 + .55 * e.amp[3]) * 1.25); e.hat = Math.min(1.3, Math.max(0, Math.sqrt(h) - .75 * Math.sqrt(m) * Math.sqrt(Math.min(1, h * 1.5))) * Math.min(1, e.g[5] * 2.2) * 1.3);
  }
  return refs;
}
const D_ATT = new Float32Array(160), D_SUS = new Float32Array(160);
/** Describes the sound that starts at ev.t: drum type, pitch, tonalness. `next` = time of the following event (limits the look-ahead). */
export function describe(fx, ev, next) {
  const { nBands: B, bandGroup } = fx, spec = fx.spec.a, R = fx.specRate, nS = fx.spec.n / B, g = ev.g, t = ev.t;
  const cl = (i) => i < 0 ? 0 : i >= nS ? nS - 1 : i, a0 = cl(Math.round((t - .05) * R)), a1 = cl(Math.round((t - .015) * R)), p0 = cl(Math.round((t + .005) * R)), p1 = cl(Math.round((t + .035) * R));
  const end = Math.max(t + .085, Math.min(t + .16, next - .01)), s0 = cl(Math.round((t + .06) * R)), s1 = cl(Math.round(end * R));
  D_ATT.fill(0); D_SUS.fill(0); const ns = s1 - s0 + 1, na = a1 - a0 + 1;
  for (let i = a0; i <= a1; i++) for (let b = 0, o = i * B; b < B; b++) { D_ATT[b] -= spec[o + b] / na; }
  for (let b = 0; b < B; b++) D_SUS[b] = D_ATT[b];
  for (let b = 0; b < B; b++) { let m = 0; for (let i = p0; i <= p1; i++) { const v = spec[i * B + b]; if (v > m) m = v; } D_ATT[b] += m; } for (let i = s0; i <= s1; i++) for (let b = 0, o = i * B; b < B; b++) D_SUS[b] += spec[o + b] / ns;
  let att = 0, sus = 0, rough = 0; for (let b = 1; b < B - 1; b++) { if (bandGroup[b] < 1 || bandGroup[b] > 4) continue; const a = Math.max(0, D_ATT[b]), s = Math.max(0, D_SUS[b]); att += a; sus += s; rough += Math.max(0, D_SUS[b] - .5 * (Math.max(0, D_SUS[b - 1]) + Math.max(0, D_SUS[b + 1]))); }
  // pitched content: growth of harmonic salience after the attack compared to before it
  const P = fx.pitchRate, nP = fx.sal.n / PITCH_N, sal = fx.sal.a, q = (x) => Math.max(0, Math.min(nP - 1, Math.round(x * P))), b0 = q(t - .09), b1 = q(t - .045), c0 = q(t + .05), c1 = q(Math.max(t + .06, Math.min(t + .15, next)));
  const inc = ev.inc ??= new Float32Array(PITCH_N); inc.fill(0); const lev = new Float32Array(PITCH_N);
  if (nP) { for (let i = b0; i <= b1; i++) for (let s = 0; s < PITCH_N; s++) inc[s] -= sal[i * PITCH_N + s] / (b1 - b0 + 1); for (let i = c0; i <= c1; i++) for (let s = 0; s < PITCH_N; s++) { const v = sal[i * PITCH_N + s] / (c1 - c0 + 1); inc[s] += v; lev[s] += v; } }
  let bp = 0, bv = 0; for (let s = 0; s < PITCH_N; s++) { const v = (inc[s] * .7 + lev[s] * .3) * (s < 5 ? .8 : 1); if (v > bv && inc[s] > 4) { bv = v; bp = s; } }
  const tonalness = fx.tonal.a[q(t + .06)] || 0, sustain = att > 1 ? Math.min(1, sus / att) : 0, incBest = Math.max(0, inc[bp]);
  ev.tonal = Math.min(1, incBest / 55) * Math.min(1, sustain * 1.7) * Math.min(1, .35 + tonalness * 1.2 + rough / (sus + 30)); ev.pitch = bv > 8 ? PITCH_LO + bp : 0; ev.incBest = incBest; ev.sustain = sustain;
  // how evenly the attack fills 900 Hz - 6 kHz: noise bursts lift every band, notes and vowels only some
  let nb = 0; for (let b = 0; b < B; b++) if (bandGroup[b] === 3 || bandGroup[b] === 4) sortBuf[nb++] = Math.max(0, D_ATT[b]); const sb2 = sortBuf.subarray(0, nb).sort(); ev.flat = nb ? sb2[nb >> 2] / (sb2[(nb * 3) >> 2] + 12) : 0;
  ev.amp = attackAmps(fx, t);
  // bass note: low flux plus a stable low pitch that differs from, or re-attacks, the previous one
  const nB = fx.bassPitch.n, bq = (x) => Math.max(0, Math.min(nB - 1, Math.round(x * P))), B1 = bq(t + .09), B0 = bq(t - .06), pb = fx.bassPitch.a[B1] || 0, sb = fx.bassSal.a[B1] || 0, pa = fx.bassPitch.a[B0] || 0, sa = fx.bassSal.a[B0] || 0;
  ev.bpitch = pb; const change = pb && (Math.abs(pb - pa) > .7 || sb > sa + .12); ev.bass = pb && sb > .5 ? Math.min(1, (change ? .45 : .1) + .7 * Math.min(1, Math.max(g[0], g[1]))) * Math.min(1, sb / 1.1) : 0;
  return ev;
}

/** Peak picking + refinement + description. `minGap` seconds between events. */
export function detectEvents(fx, { minGap = .036, threshold = .2 } = {}) {
  const { x, refs } = normaliseFlux(fx), D = detectionCurve(x); if (!D.length) return { events: [], D, refs };
  const ev = pickEvents(fx, x, D, loudGate(fx), { minGap, threshold });
  for (let i = 0; i < ev.length; i++) describe(fx, ev[i], i + 1 < ev.length ? ev[i + 1].t : 1e9);
  const drumRefs = scoreDrums(ev); const s90 = percentile(Float32Array.from(ev, e => e.str), .85) || 1; for (const e of ev) e.str = Math.min(1.5, e.str / s90);
  return { events: ev, D, refs, s90, drumRefs };
}
/** Peaks of the detection curve as raw events {t, conf, str, g, f}. x, D cover flux frames lo.. ; only peaks from frame `from` on are returned. */
export function pickEvents(fx, x, D, gate, { minGap = .036, threshold = .2, lo = 0, from = 0 } = {}) {
  const rate = fx.fluxRate, n = D.length, ev = [], local = boxBlur(D, Math.round(rate * .35)), top = movingMax(D, 3), w = 5, spread = 5;
  for (let i = Math.max(2, from - lo); i < n - 2; i++) {
    const v = D[i]; if (v < threshold || v < top[i] || v < local[i] * 1.25 + .05 || v === D[i - 1]) continue;
    if (gate[Math.min(gate.length - 1, (lo + i) >> 1)] < 1) continue;
    let isMax = true; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (D[j] > v) { isMax = false; break; } if (!isMax) continue;
    const g = new Float32Array(GROUPS); for (let q = 0; q < GROUPS; q++) for (let j = Math.max(0, i - spread); j <= Math.min(n - 1, i + spread); j++) if (x[q][j] > g[q]) g[q] = x[q][j];
    const r = refineOnset(fx, (lo + i) / rate, g); push(ev, { t: r.t, conf: r.conf, str: v, g, f: lo + i, vox: 0, loop: 0 }, minGap);
  }
  return ev;
}
function push(ev, e, gap) { const p = ev[ev.length - 1]; if (p && e.t - p.t < gap) { if (e.str > p.str) { for (let q = 0; q < GROUPS; q++) e.g[q] = Math.max(e.g[q], p.g[q] * .8); ev[ev.length - 1] = e; if (ev.length > 1 && e.t - ev[ev.length - 2].t < gap) { ev.pop(); } } return; } ev.push(e); }
/** 1 where the music is audible relative to the song (about -46 dB of the loud parts), per spec frame. */
export function loudGate(fx) { const l = fx.loud.view(), m = movingMax(l, Math.round(fx.specRate * .1)), ref = Math.max(percentile(m, .9), 2e-3) * .006, o = new Uint8Array(Math.max(1, l.length)); for (let i = 0; i < l.length; i++) o[i] = m[i] > ref ? 1 : 0; return o; }
