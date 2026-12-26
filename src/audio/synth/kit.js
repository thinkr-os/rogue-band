// Offline synthesis toolbox. Plain arrays in, plain arrays out, so it runs in a worker, in Node and never touches the audio thread.
import { rng } from '../../core/rng.js';
export const SR = 48000, TAU = Math.PI * 2;
export const buf = (sec) => new Float32Array(Math.max(1, Math.round(sec * SR)));
export const fill = (sec, fn) => { const x = buf(sec); for (let i = 0; i < x.length; i++) x[i] = fn(i / SR, i); return x; };
export const midi = (m) => 440 * 2 ** ((m - 69) / 12);
export const db = (d) => 10 ** (d / 20);
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const ramp = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = (t, a, b) => { const u = ramp(t, a, b); return u * u * (3 - 2 * u); };
/** Attack/decay envelope: linear attack `a`, exponential decay with time constant `d`. */
export const ad = (t, a, d) => t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d);
/** Piecewise-linear curve through [t, v] points. */
export const curve = (pts) => (t) => { let i = 0; while (i < pts.length - 1 && pts[i + 1][0] <= t) i++; if (i >= pts.length - 1) return pts[pts.length - 1][1]; const [a, x] = pts[i], [b, y] = pts[i + 1]; return t <= a ? x : x + (y - x) * (t - a) / (b - a); };

/* ---- sources ---- */
export const white = (sec, r) => fill(sec, () => r() * 2 - 1);
export function pink(sec, r) { let a = 0, b = 0, c = 0; return fill(sec, () => { const w = r() * 2 - 1; a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; return (a + b + c + w * .1848) * .22; }); }
export function brown(sec, r) { let y = 0; return fill(sec, () => { y += (r() * 2 - 1) * .06; y *= .9985; return y; }); }
/** Sine with a frequency function. */
export function sine(sec, f, amp = () => 1, ph = 0) { let p = ph; const g = typeof f === 'function' ? f : () => f; return fill(sec, (t) => { p += g(t) / SR; return Math.sin(TAU * p) * amp(t); }); }
const blep = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0;
/** Band-limited saw or pulse. */
export function osc(sec, f, { shape = 'saw', pw = .5, amp = () => 1, ph = 0 } = {}) {
  let p = ph; const g = typeof f === 'function' ? f : () => f;
  return fill(sec, (t) => { const d = Math.min(.45, g(t) / SR); p += d; if (p >= 1) p -= 1; const w = typeof pw === 'function' ? pw(t) : pw; let y; if (shape === 'saw') y = 2 * p - 1 - blep(p, d); else { const q = (p - w + 1) % 1; y = (p < w ? 1 : -1) + blep(p, d) - blep(q, d); } return y * amp(t); });
}
/** Two-operator FM. ratio and index may vary over time. */
export function fm(sec, f, ratio, index, amp) { let a = 0, b = 0; return fill(sec, (t) => { const c = typeof f === 'function' ? f(t) : f; b += c * ratio / SR; a += c / SR; return Math.sin(TAU * a + index(t) * Math.sin(TAU * b)) * amp(t); }); }
/** Struck object: damped partials [freq, gain, decay seconds]. */
export function modal(sec, parts, r = null) {
  const x = buf(sec);
  for (const [f, g, d] of parts) { if (f > SR * .46) continue; const w = TAU * f / SR, k = Math.exp(-1 / (d * SR)), c = 2 * k * Math.cos(w), k2 = k * k; let y1 = 0, y2 = 0; const ph = r ? r() * TAU : 0; y1 = Math.sin(ph) * g; y2 = Math.sin(ph - w) * g / k; const n = Math.min(x.length, Math.ceil(d * SR * 9)); for (let i = 0; i < n; i++) { const y = c * y1 - k2 * y2; x[i] += y; y2 = y1; y1 = y; } }
  return x;
}
/**
 * Plucked string: tuned delay loop with a damping filter, pick position and pick noise.
 * t60 = ring time of the fundamental. bright 0..1. bend(t) multiplies pitch.
 */
export function pluck(sec, f, r, { t60 = 2.5, bright = .6, pos = .14, bend = null, dirt = .25, hard = 1 } = {}) {
  const x = buf(sec), period = SR / f, ring = new Float32Array(8192), M = 8191, damp = 1 - bright * .92, g0 = 10 ** (-3 / (f * t60));
  const n = Math.ceil(period), exc = new Float32Array(n); let lp = 0; const k = .15 + bright * .8; for (let i = 0; i < n; i++) { const s = (r() * 2 - 1) * dirt + (i < n * pos ? 1 - i / (n * pos) * .5 : -.5 * pos / (1 - pos)); lp += (s - lp) * k; exc[i] = lp * hard; }
  let w = 0, z = 0, ap = 0, y = 0;
  for (let i = 0; i < x.length; i++) {
    const P = period / (bend ? bend(i / SR) : 1) - damp * .5 - .5, D = Math.floor(P), fr = P - D, a = ring[(w - D) & M], b = ring[(w - D - 1) & M]; y = a + (b - a) * fr;
    z = y * (1 - damp * .5) + ap * damp * .5; ap = y; const e = i < n ? exc[i] : 0; ring[w & M] = z * g0 + e; x[i] = ring[w & M]; w++;
  }
  // body: remove DC build-up
  let px = 0, py = 0; for (let i = 0; i < x.length; i++) { const q = x[i] - px + .995 * py; px = x[i]; py = q; x[i] = q; } return x;
}

/* ---- filters ---- */
export function biquad(x, type, f, q = .707, gain = 0) {
  const w = TAU * Math.min(f, SR * .49) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (gain / 40), sq = 2 * Math.sqrt(A) * al; let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lp': b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
    case 'hp': b1 = -(1 + c); b0 = b2 = (1 + c) / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
    case 'bp': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
    case 'peak': b0 = 1 + al * A; b1 = a1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; break;
    case 'ls': b0 = A * (A + 1 - (A - 1) * c + sq); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - sq); a0 = A + 1 + (A - 1) * c + sq; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - sq; break;
    case 'hs': b0 = A * (A + 1 + (A - 1) * c + sq); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - sq); a0 = A + 1 - (A - 1) * c + sq; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - sq; break;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = Math.abs(y) < 1e-20 ? 0 : y; x[i] = y; } return x;
}
export const lp = (x, f, q) => biquad(x, 'lp', f, q), hp = (x, f, q) => biquad(x, 'hp', f, q), bp = (x, f, q) => biquad(x, 'bp', f, q), eq = (x, f, g, q = 1) => biquad(x, 'peak', f, q, g);
/** State-variable filter with a moving cutoff. */
export function sweep(x, type, f, q = 1) {
  let s1 = 0, s2 = 0; const k = 1 / q; let g = 0, a1 = 0;
  for (let i = 0; i < x.length; i++) { if ((i & 15) === 0) { g = Math.tan(Math.PI * clamp(f(i / SR), 15, SR * .45) / SR); a1 = 1 / (1 + g * (g + k)); } const v = x[i], b = a1 * (s1 + g * (v - s2)), l = s2 + g * b; s1 = 2 * b - s1; s2 = 2 * l - s2; x[i] = type === 'lp' ? l : type === 'bp' ? b * k : v - k * b - l; } return x;
}

/* ---- shaping ---- */
export const gain = (x, g) => { if (typeof g === 'function') for (let i = 0; i < x.length; i++) x[i] *= g(i / SR); else for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
/** Tube-ish drive, 2x oversampled so chords do not alias. */
export function drive(x, amt, asym = .15) { let p = 0, z = 0; const f = (v) => { v = v * amt + asym; return v / Math.sqrt(1 + v * v); }, dc = f(0); for (let i = 0; i < x.length; i++) { const a = f((p + x[i]) * .5) - dc, b = f(x[i]) - dc; p = x[i]; z = (a + b) * .5; x[i] = z; } return x; }
/** Guitar speaker: no sub, a snarl around 2.4 kHz and nothing above 5. */
export const cab = (x, { low = 95, top = 4800, bite = 5 } = {}) => lp(lp(eq(eq(hp(hp(x, low), low), 420, -3, .8), 2400, bite, .9), top, .8), top * 1.25, .7);
export const reverse = (x) => x.reverse();
export function fade(x, a = .002, b = .01) { const n = Math.min(x.length, Math.round(a * SR)), m = Math.min(x.length, Math.round(b * SR)); for (let i = 0; i < n; i++) x[i] *= i / n; for (let i = 0; i < m; i++) x[x.length - 1 - i] *= i / m; return x; }
export const peak = (x) => { let m = 0; for (const v of x) { const a = Math.abs(v); if (a > m) m = a; } return m; };
export const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
/** Loudest 50 ms, a fair stand-in for how loud a short sound feels. */
export function loudness(x) { const w = 2400; let s = 0, m = 0; for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= w) s -= x[i - w] * x[i - w]; if (s > m) m = s; } return Math.sqrt(m / w); }
/** Resampling read, for pitch variants. */
export function speed(x, k) { const y = new Float32Array(Math.floor(x.length / k)); for (let i = 0; i < y.length; i++) { const p = i * k, j = Math.floor(p), f = p - j; y[i] = x[j] + ((x[j + 1] || 0) - x[j]) * f; } return y; }

/* ---- stereo canvas ---- */
export class Mix {
  constructor(sec) { this.L = buf(sec); this.R = buf(sec); }
  get n() { return this.L.length; }
  /** Add mono x at time `at`, pan -1..1 (constant power). */
  add(x, at = 0, g = 1, pan = 0) {
    const o = Math.round(at * SR), a = (pan + 1) * Math.PI / 4, l = Math.cos(a) * g * 1.2, r = Math.sin(a) * g * 1.2, n = this.n, z = x.length, tail = Math.min(1440, z >> 3);
    // sources may still be ringing where their buffer ends, so every one is eased out
    for (let i = Math.max(0, -o); i < z && i + o < n; i++) { const v = i > z - tail ? x[i] * (z - i) / tail : x[i]; this.L[i + o] += v * l; this.R[i + o] += v * r; } return this;
  }
  /** Same, wrapping around the end: for seamless loops. */
  loop(x, at = 0, g = 1, pan = 0) { const n = this.n, o = Math.round(at * SR), a = (pan + 1) * Math.PI / 4, l = Math.cos(a) * g * 1.2, r = Math.sin(a) * g * 1.2; for (let i = 0; i < x.length; i++) { const j = ((i + o) % n + n) % n; this.L[j] += x[i] * l; this.R[j] += x[i] * r; } return this; }
  stereo(m, at = 0, g = 1, wrap = false) { const n = this.n, o = Math.round(at * SR); for (let i = 0; i < m.L.length; i++) { let j = i + o; if (wrap) j = (j % n + n) % n; else if (j >= n || j < 0) continue; this.L[j] += m.L[i] * g; this.R[j] += m.R[i] * g; } return this; }
  each(f) { f(this.L); f(this.R); return this; }
  verb(opts) { return reverb(this, opts); }
  /** Bake in a little room. */
  room(opts) { const w = reverb(this, opts); return this.stereo(w, 0, opts.mix ?? .25); }
  /** Set the peak to `p`. */
  norm(p = .9) { const m = Math.max(peak(this.L), peak(this.R)); if (m > 0) { gain(this.L, p / m); gain(this.R, p / m); } return this; }
  end(a = .001, b = .02) { fade(this.L, a, b); fade(this.R, a, b); return this; }
}
export const mono = (x) => { const m = { L: x, R: x }; return m; };
/** 8-line feedback delay network with per-line damping. Returns the wet signal only. loop=true makes the tail wrap (two passes). */
export function reverb(src, { time = 1.2, damp = .4, size = 1, pre = .008, loop = false, low = 160 } = {}) {
  const n = src.L.length, L = new Float32Array(n), R = new Float32Array(n), ms = [23.1, 28.7, 31.9, 37.3, 41.9, 47.7, 53.3, 59.9], N = 8;
  const len = ms.map(m => Math.max(32, Math.round(m * size * SR / 1000) | 1)), d = len.map(l => new Float32Array(l)), p = new Int32Array(N), z = new Float64Array(N), g = len.map(l => 10 ** (-3 * l / (time * SR))), o = new Float64Array(N), po = Math.round(pre * SR);
  for (let pass = 0; pass < (loop ? 2 : 1); pass++) for (let i = 0; i < n; i++) {
    let s = 0; for (let k = 0; k < N; k++) { const v = d[k][p[k]]; z[k] += (v - z[k]) * (1 - damp * .85); o[k] = z[k] * g[k]; s += o[k]; } s *= 2 / N;
    const j = i - po, a = j >= 0 ? src.L[j] : loop ? src.L[j + n] : 0, b = j >= 0 ? src.R[j] : loop ? src.R[j + n] : 0;
    for (let k = 0; k < N; k++) { d[k][p[k]] = o[k] - s + (k & 1 ? b : a) * .5 + (k & 2 ? -1 : 1) * (a + b) * .08; if (++p[k] === len[k]) p[k] = 0; }
    if (pass === (loop ? 1 : 0)) { L[i] = (o[0] - o[2] + o[4] - o[6]) * .7; R[i] = (o[1] - o[3] + o[5] - o[7]) * .7; }
  }
  if (low) { hp(L, low, .6); hp(R, low, .6); } return { L, R };
}

/* ---- voices ---- */
/** Formants in Hz for an adult male tract. */
export const VOWEL = { a: [760, 1180, 2550, 3450], ae: [690, 1700, 2450, 3400], eh: [560, 1820, 2500, 3400], ee: [300, 2250, 2950, 3500], oh: [540, 880, 2450, 3300], oo: [330, 820, 2250, 3200], uh: [640, 1190, 2400, 3300], er: [490, 1350, 1700, 3200] };
/**
 * One human voice: glottal pulses with jitter and breath through a chain of moving resonators.
 * path = [[time 0..1, vowel], ...]; f0(t) in Hz; amp(t); tract > 1 = smaller person; strain 0..1 = how hard they shout.
 */
export function voice(sec, r, { f0, amp, path, tract = 1, strain = .6, breath = .12, rough = .3 }) {
  const n = Math.round(sec * SR), x = new Float32Array(n), NF = 6, bw = [90, 110, 160, 240, 420, 700], high = [4600, 6100], F = path.map(([t, v]) => [t, VOWEL[v]]), y1 = new Float64Array(6), y2 = new Float64Array(6), A = new Float64Array(6), B = new Float64Array(6), C = new Float64Array(6);
  let ph = r(), jit = 0, tilt = 0, prev = 0, sub = 1, seg = 0; const open = .62 - .2 * strain, kt = .1 + .55 * strain, wob = r() * TAU, wobF = 4.5 + r() * 2;
  let seen = false; const set = (k, f) => { const w = bw[k] * (1 + .5 * strain); C[k] = -Math.exp(-TAU * w / SR); B[k] = 2 * Math.exp(-Math.PI * w / SR) * Math.cos(TAU * f / SR); A[k] = 1 - B[k] - C[k]; };
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 63) === 0) {
      const u = t / sec; while (seg < F.length - 2 && F[seg + 1][0] <= u) seg++; const a = F[seg], b = F[Math.min(seg + 1, F.length - 1)], m = b[0] > a[0] ? clamp((u - a[0]) / (b[0] - a[0])) : 0;
      for (let k = seen ? 0 : -2; k < 4; k++) { if (k < 0) { set(k + 6, high[k + 2] * tract); continue; } const f = Math.min(9000, (a[1][k] + (b[1][k] - a[1][k]) * m) * tract * (k === 0 ? 1 + .25 * strain : 1)); set(k, f); } seen = true;
    }
    const f = f0(t) * (1 + .012 * Math.sin(TAU * wobF * t + wob) + jit); ph += f / SR; if (ph >= 1) { ph -= 1; jit = (r() - .5) * .05 * rough; sub = 1 - r() * rough * .6; }
    // flow pulse: slow opening, abrupt closing; its derivative carries the buzz
    const flow = ph < open ? .5 - .5 * Math.cos(Math.PI * ph / open) : ph < open + .12 ? Math.cos(Math.PI * .5 * (ph - open) / .12) : 0, noise = r() * 2 - 1; let s = (flow - prev) * 14 * sub + noise * breath * (.35 + flow); prev = flow; tilt += (s - tilt) * kt; s = tilt;
    for (let k = 0; k < NF; k++) { const y = A[k] * s + B[k] * y1[k] + C[k] * y2[k]; y2[k] = y1[k]; y1[k] = y; s = y; }
    x[i] = s * amp(t);
  }
  let px = 0; for (let i = 0; i < n; i++) { const d = x[i] - px * .92; px = x[i]; x[i] = d; } return x;
}
export { rng };
