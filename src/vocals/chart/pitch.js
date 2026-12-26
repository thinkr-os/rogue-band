import { RATE } from './resample.js';
/**
 * Pitch of a sung or spoken line. Autocorrelation candidates per frame (corrected for the window, so 80 Hz and 900 Hz are judged alike), a harmonic
 * check against octave slips, then one best path through the whole song: the path may not jump about, and it leans towards the register the
 * singer uses around that moment.
 */
export const HOP = 160, FPS = RATE / HOP; // 10 ms
const N = 2048, W = 1024, H = N / 2, LO = 62, HI = 1180, TOP = Math.round(4200 / RATE * N), K = 7; // window 64 ms, candidates per frame
const LMIN = Math.floor(RATE / HI), LMAX = Math.ceil(RATE / LO);

/** In-place complex FFT, radix 2 with table lookups. */
class CFFT {
  constructor(n) { this.n = n; this.c = new Float64Array(n / 2); this.s = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { this.c[i] = Math.cos(2 * Math.PI * i / n); this.s[i] = -Math.sin(2 * Math.PI * i / n); } const b = Math.log2(n); this.rev = new Uint32Array(n); for (let i = 0; i < n; i++) { let r = 0; for (let k = 0; k < b; k++) r |= ((i >> k) & 1) << (b - 1 - k); this.rev[i] = r; } }
  run(re, im) {
    const { n, c, s, rev } = this; for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; } }
    for (let i = 0; i < n; i += 4) { const a = re[i] + re[i + 1], b = im[i] + im[i + 1], d = re[i] - re[i + 1], e = im[i] - im[i + 1], f = re[i + 2] + re[i + 3], g = im[i + 2] + im[i + 3], h = re[i + 2] - re[i + 3], k = im[i + 2] - im[i + 3]; re[i] = a + f; im[i] = b + g; re[i + 2] = a - f; im[i + 2] = b - g; re[i + 1] = d + k; im[i + 1] = e - h; re[i + 3] = d - k; im[i + 3] = e + h; }
    for (let half = 4; half < n; half <<= 1) { const st = n / half >> 1; for (let j = 0, q = 0; j < half; j++, q += st) { const wc = c[q], ws = s[q]; for (let a = j; a < n; a += half << 1) { const b = a + half, tr = re[b] * wc - im[b] * ws, ti = re[b] * ws + im[b] * wc; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } } }
  }
}
let kit = null;
function tools() {
  if (kit) return kit; const fft = new CFFT(N), win = new Float64Array(W); for (let i = 0; i < W; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * (i + .5) / W);
  const re = new Float64Array(N), im = new Float64Array(N); re.set(win); fft.run(re, im); for (let k = 0; k < N; k++) { re[k] = re[k] * re[k] + im[k] * im[k]; im[k] = 0; } fft.run(re, im); const norm = new Float64Array(LMAX * 2 + 4); for (let l = 0; l < norm.length; l++) norm[l] = re[0] / Math.max(re[l], re[0] * .02);
  const roll = new Float64Array(H + 1); for (let k = 0; k <= H; k++) { const f = k * RATE / N; roll[k] = (f < 90 ? Math.pow(f / 90, 2) : 1) * (f < 2600 ? 1 : f > 4200 ? 0 : .5 + .5 * Math.cos(Math.PI * (f - 2600) / 1600)); }
  return kit = { fft, win, norm, roll };
}

/** Candidates of every frame: {n, f (midi), s (strength 0..1), level (dB)} flat arrays, K per frame. `mask(frame, power)` may remove energy first (used to hear a second voice under the first). */
export function candidates(x, { from = 0, to = Math.floor(x.length / HOP) + 1, mask = null, onFrames } = {}) {
  const { fft, win, norm, roll } = tools(), n = to - from, f = new Float32Array(n * K), s = new Float32Array(n * K), level = new Float32Array(n), re = new Float64Array(N), im = new Float64Array(N), PA = new Float64Array(H + 1), PB = new Float64Array(H + 1), ac = new Float64Array(LMAX * 2 + 4);
  const load = (buf, fr) => { const o = fr * HOP - W / 2; buf.fill(0); let e = 0; const a = Math.max(0, -o), z = Math.min(W, x.length - o); for (let i = a; i < z; i++) { const v = x[o + i]; buf[i] = v * win[i]; e += v * v * win[i]; } return 10 * Math.log10(e / (W * .5) + 1e-12); };
  for (let i = 0; i < n; i += 2) {
    const two = i + 1 < n; level[i] = load(re, from + i); if (two) level[i + 1] = load(im, from + i + 1); else im.fill(0); fft.run(re, im);
    for (let k = 0; k <= H; k++) { const m = (N - k) & (N - 1), a = re[k] + re[m], b = im[k] - im[m], c = im[k] + im[m], d = re[m] - re[k]; PA[k] = (a * a + b * b) * .25 * roll[k]; PB[k] = (c * c + d * d) * .25 * roll[k]; }
    if (mask) { mask(from + i, PA); if (two) mask(from + i + 1, PB); }
    for (let k = 0; k <= H; k++) { re[k] = PA[k]; im[k] = PB[k]; } for (let k = 1; k < H; k++) { re[N - k] = PA[k]; im[N - k] = PB[k]; } fft.run(re, im);
    pick(re, PA, i); if (two) pick(im, PB, i + 1); if (onFrames && (i & 1023) === 0) onFrames(i / n);
  }
  return { n, from, f, s, level };

  function pick(r, P, at) {
    const r0 = r[0]; if (!(r0 > 1e-9)) return; const L = LMAX * 2; for (let l = LMIN - 2; l <= L; l++) ac[l] = r[l] / r0 * norm[l]; const list = [];
    for (let l = LMIN; l < LMAX; l++) { const v = ac[l]; if (v < .22 || v < ac[l - 1] || v <= ac[l + 1]) continue; const a = ac[l - 1], b = ac[l + 1], d = .5 * (a - b) / (a - 2 * v + b || 1e-9), lag = l + d, top = Math.min(1.02, v - .25 * (a - b) * d); list.push([RATE / lag, top]); }
    for (const c of list) c[2] = comb(P, c[0]); const o = at * K; list.sort((a, b) => b[1] * .5 + b[2] * .5 - a[1] * .5 - a[2] * .5);
    for (let k = 0; k < Math.min(K, list.length); k++) { f[o + k] = 69 + 12 * Math.log2(list[k][0] / 440); s[o + k] = Math.max(.001, .55 * list[k][1] + .45 * list[k][2]); }
  }
}
/**
 * How well harmonics of f0 explain the spectrum: loudness-compressed energy on the harmonics against the energy half way between them. An octave too
 * low leaves every other harmonic empty, an octave too high leaves loud energy in the gaps, so both lose.
 */
function comb(P, f0) {
  const w = f0 * N / RATE; let on = 0, off = 0, g = 0; const m = Math.min(12, Math.floor(TOP / w)); if (m < 1) return 0;
  for (let h = 1; h <= m; h++) { const c = h * w, v = 1 / Math.sqrt(h); on += v * peak(P, c, w); off += v * gap(P, c - w / 2, w); g += v; }
  off += gap(P, (m + .5) * w, w) / Math.sqrt(m + 1); let all = 0; for (let k = 6; k < TOP; k++) all += Math.pow(P[k], .25); const base = all / (TOP - 6); return Math.max(0, Math.min(1, (on - off) / (on + off + base * g * .5)));
}
const peak = (P, c, w) => { const r = Math.max(1, Math.min(3, Math.round(w * .12))), i = Math.round(c); let m = 0; for (let k = i - r; k <= i + r; k++) if (P[k] > m) m = P[k]; return Math.pow(m, .25); };
const gap = (P, c, w) => { const r = Math.max(1, Math.min(3, Math.round(w * .1))), i = Math.round(c); let m = 0, n = 0; for (let k = Math.max(0, i - r); k <= i + r; k++) { m += P[k]; n++; } return Math.pow(m / n, .25); };

/**
 * Best path. Returns {midi, voiced (0..1)} per frame; midi is 0 where nobody is heard.
 * `floor` (dB) = below this level nothing counts; `centre(frame)` = register of the singer around that frame, or null.
 */
export function follow(C, { floor = -60, centre = null, on = .46, jump = .5, flip = .16 } = {}) {
  const { n, f, s, level } = C, S = K + 1, cost = new Float64Array(S), prev = new Float64Array(S).fill(0), back = new Uint8Array(n * S), midi = new Float32Array(n), voiced = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const quiet = Math.max(0, Math.min(1, (floor + 8 - level[i]) / 8)); let best0 = 0; for (let k = 1; k < S; k++) if (prev[k] > prev[best0]) best0 = k;
    { let b = 0, v = prev[0]; for (let k = 1; k < S; k++) { const u = prev[k] - flip; if (u > v) { v = u; b = k; } } cost[0] = v + on + quiet * .6; back[i * S] = b; } // state 0: silence, breath or a consonant
    const o = i * K, p = (i - 1) * K, mid = centre ? centre(i) : 0;
    for (let k = 0; k < K; k++) {
      const m = f[o + k], st = s[o + k]; if (!st) { cost[k + 1] = -1e9; continue; } let e = st - quiet * .8 + (m - 57) * .0016; if (mid) { const d = Math.abs(m - mid); if (d > 7) e -= Math.min(.3, (d - 7) * .022); }
      let v = prev[0] - flip, b = 0; if (i) for (let j = 0; j < K; j++) { if (!s[p + j]) continue; const d = Math.abs(f[p + j] - m), u = prev[j + 1] - (d < .6 ? d * .02 : Math.min(1.1, .012 + (d - .6) * jump * .16)); if (u > v) { v = u; b = j + 1; } } cost[k + 1] = v + e; back[i * S + k + 1] = b;
    }
    let m = -1e18; for (let k = 0; k < S; k++) if (cost[k] > m) m = cost[k]; for (let k = 0; k < S; k++) prev[k] = cost[k] - m;
  }
  let k = 0; for (let j = 1; j < S; j++) if (prev[j] > prev[k]) k = j; for (let i = n - 1; i >= 0; i--) { if (k) { midi[i] = f[i * K + k - 1]; voiced[i] = s[i * K + k - 1]; } k = back[i * S + k]; }
  return { n, midi, voiced, level };
}
/** Register of the singer: weighted median pitch over about 8 s, so a verse in the chest and a chorus in the head each get their own. */
export function register(T, reach = 400) {
  const step = 50, m = Math.ceil(T.n / step) + 1, c = new Float32Array(m), all = new Float64Array(128); for (let i = 0; i < T.n; i++) if (T.midi[i]) all[Math.round(T.midi[i])] += T.voiced[i]; const med = (h) => { let t = 0; for (const v of h) t += v; if (t < 20) return 0; let a = 0; for (let k = 0; k < 128; k++) { a += h[k]; if (a >= t / 2) return k; } }; const whole = med(all); if (!whole) return null;
  for (let j = 0; j < m; j++) { const h = new Float64Array(128); for (let i = Math.max(0, j * step - reach); i < Math.min(T.n, j * step + reach); i++) if (T.midi[i]) h[Math.round(T.midi[i])] += T.voiced[i]; let t = 0; for (const v of h) t += v; const local = med(h) || whole, a = Math.min(1, t / 250); c[j] = whole + (local - whole) * a; }
  return (i) => { const u = i / step, k = Math.floor(u); return c[k] + (c[Math.min(m - 1, k + 1)] - c[k]) * (u - k); };
}
/** Level below which the stem only holds leftovers of the band: well under the loud parts of the voice. */
export function noiseFloor(level) { const a = Float32Array.from(level).sort(), hi = a[Math.floor(a.length * .97)] ?? -90; return Math.max(-72, hi - 34); }

/**
 * A last look at octaves: a voice that truly sings the low note has energy on its odd harmonics. Where a stretch has none, the note is an octave higher.
 * (On two true vocal stems such stretches had 0.02 to 0.03 of the energy there, voices with a real low double 0.15 and more.)
 */
const HANN = Float64Array.from({ length: W }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * (i + .5) / W));
function amp(x, at, f) { const c = 2 * Math.cos(2 * Math.PI * f / RATE); let a = 0, b = 0; for (let i = 0; i < W; i++) { const v = (x[at + i] || 0) * HANN[i] + c * a - b; b = a; a = v; } return Math.sqrt(Math.max(0, a * a + b * b - c * a * b)); }
export function octaves(x, T, least = .06) {
  const { n, midi } = T; for (let i = 0; i < n;) { if (!midi[i]) { i++; continue; } let j = i + 1; while (j < n && midi[j] && Math.abs(midi[j] - midi[j - 1]) < 1.5) j++; const q = [];
    if (j - i >= 4) for (let k = i + 1; k < j; k += Math.max(2, Math.floor((j - i) / 12))) { const f = 440 * 2 ** ((midi[k] - 69) / 12), at = k * HOP - W / 2; if (f > HI / 2) continue; const even = amp(x, at, f * 2) + amp(x, at, f * 4) + amp(x, at, f * 6); if (even > 0) q.push((amp(x, at, f) + amp(x, at, f * 3) + amp(x, at, f * 5)) / even); }
    if (q.length > 1 && q.sort((a, b) => a - b)[q.length >> 1] < least) for (let k = i; k < j; k++) midi[k] += 12; i = j; } return T;
}

/** x at 16 kHz → pitch path. */
export function trackPitch(x, opts = {}) {
  const C = candidates(x, opts), floor = opts.floor ?? noiseFloor(C.level), a = follow(C, { ...opts, floor }), centre = register(a), b = centre ? follow(C, { ...opts, floor, centre }) : a;
  return { ...octaves(x, b), C, floor, centre };
}
