/** Offline DSP blocks. Everything works on whole Float32Array buffers in place; state lives in locals so V8 keeps it in registers. */
export const SR = 48000;
const PI2 = Math.PI * 2;
export const db = (d) => Math.pow(10, d / 20);
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
/** Pade tanh: within 2.5% and about 5x faster than Math.tanh. */
export const sat = (x) => x > 3 ? 1 : x < -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x);
export const noiseGen = (seed = 1) => { let s = seed | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };

/** RBJ cookbook biquads, normalised [b0,b1,b2,a1,a2]. */
export function coef(type, f, q = .7071, gain = 0) {
  const w = PI2 * Math.min(f, SR * .49) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = Math.pow(10, gain / 40); let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lp': b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
    case 'hp': b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
    case 'bp': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; break;
    case 'peak': b0 = 1 + al * A; b1 = a1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; break;
    case 'ls': { const s = 2 * Math.sqrt(A) * al; b0 = A * (A + 1 - (A - 1) * c + s); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - s); a0 = A + 1 + (A - 1) * c + s; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - s; break; }
    default: { const s = 2 * Math.sqrt(A) * al; b0 = A * (A + 1 + (A - 1) * c + s); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - s); a0 = A + 1 - (A - 1) * c + s; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - s; }
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
export function biquad(x, [b0, b1, b2, a1, a2]) { let z1 = 0, z2 = 0; for (let i = 0, n = x.length; i < n; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2 + 1e-20; z2 = b2 * v - a2 * y; x[i] = y; } return x; }
/** eq(buf, ['hp',80], ['peak',800,1,-4], ...) */
export const eq = (x, ...bands) => { for (const [t, f, q, g] of bands) biquad(x, coef(t, f, t === 'ls' || t === 'hs' ? .7071 : q ?? .7071, (t === 'ls' || t === 'hs') ? q : g)); return x; };
export const gain = (x, g) => { for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
/** dst += src * g at offset */
export function mixInto(dst, src, at = 0, g = 1) { const n = Math.min(src.length, dst.length - at); for (let i = Math.max(0, -at); i < n; i++) dst[at + i] += src[i] * g; }
export const pan = (p) => { const a = (p + 1) * Math.PI / 4; return [Math.cos(a) * Math.SQRT2 * .85 + .15, Math.sin(a) * Math.SQRT2 * .85 + .15].map(v => Math.min(1.25, v)); };

// ------------------------------------------------------------------ FFT convolution (two real channels per complex FFT)
class FFT {
  constructor(n) { this.n = n; const c = this.c = new Float64Array(n / 2), s = this.s = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(PI2 * i / n); s[i] = -Math.sin(PI2 * i / n); } const r = this.r = new Uint32Array(n), b = Math.log2(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < b; k++) v |= (i >> k & 1) << (b - 1 - k); r[i] = v; } }
  run(re, im, inverse = false) {
    const { n, c, s, r } = this, sg = inverse ? -1 : 1; for (let i = 0; i < n; i++) { const j = r[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let i = 0; i < n; i += 2) { const a = re[i], b = im[i], p = re[i + 1], q = im[i + 1]; re[i] = a + p; im[i] = b + q; re[i + 1] = a - p; im[i + 1] = b - q; }
    for (let size = 4; size <= n; size <<= 1) { const h = size >> 1, st = n / size; for (let k = 0, w = 0; k < h; k++, w += st) { const wr = c[w], wi = s[w] * sg; for (let i = k; i < n; i += size) { const j = i + h, xr = re[j], xi = im[j], tr = xr * wr - xi * wi, ti = xr * wi + xi * wr; re[j] = re[i] - tr; im[j] = im[i] - ti; re[i] += tr; im[i] += ti; } } }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}
const ffts = new Map(), fftOf = (n) => ffts.get(n) || ffts.set(n, new FFT(n)).get(n);
/** Overlap-add: l*hl and r*hr in place (tails beyond the buffer are dropped). */
export function convolve2(l, r, hl, hr = hl, n = 4096) {
  const f = fftOf(n), m = Math.max(hl.length, hr.length), B = n - m + 1, z = () => new Float64Array(n), ar = z(), ai = z(), H1r = z(), H1i = z(), H2r = z(), H2i = z(), tl = new Float64Array(m), tr = new Float64Array(m), N = l.length; H1r.set(hl); H2r.set(hr); f.run(H1r, H1i); f.run(H2r, H2i);
  for (let p = 0; p < N; p += B) {
    const c = Math.min(B, N - p); ar.fill(0); ai.fill(0); for (let i = 0; i < c; i++) { ar[i] = l[p + i]; ai[i] = r[p + i]; } f.run(ar, ai);
    for (let k = 0; k <= n / 2; k++) { // split the packed spectrum into L and R, filter each, pack again
      const j = (n - k) & (n - 1), a = ar[k], b = ai[k], u = ar[j], v = ai[j], Lr = (a + u) / 2, Li = (b - v) / 2, Rr = (b + v) / 2, Ri = (u - a) / 2;
      const yr = Lr * H1r[k] - Li * H1i[k], yi = Lr * H1i[k] + Li * H1r[k], zr = Rr * H2r[k] - Ri * H2i[k], zi = Rr * H2i[k] + Ri * H2r[k]; ar[k] = yr - zi; ai[k] = yi + zr; ar[j] = yr + zi; ai[j] = zr - yi;
    }
    f.run(ar, ai, true); for (let i = 0; i < c; i++) { l[p + i] = ar[i] + (i < m ? tl[i] : 0); r[p + i] = ai[i] + (i < m ? tr[i] : 0); } for (let i = 0; i < m - 1; i++) { tl[i] = ar[B + i]; tr[i] = ai[B + i]; }
  }
}
/** Minimum-phase FIR from a magnitude curve [[hz, dB], ...] (log-frequency interpolation) via the real cepstrum. */
export function minPhaseIR(curve, taps = 1024, ripple = 0, seed = 1) {
  const n = 8192, f = fftOf(n), re = new Float64Array(n), im = new Float64Array(n), rnd = noiseGen(seed * 7919 + 13), bumps = []; for (let i = 0; i < 26 && ripple; i++) bumps.push([Math.exp(Math.log(180) + (rnd() * .5 + .5) * Math.log(9000 / 180)), rnd() * ripple, 14 + 10 * rnd()]);
  for (let k = 0; k <= n / 2; k++) { const hz = Math.max(10, k * SR / n); let i = 0; while (i < curve.length - 2 && curve[i + 1][0] < hz) i++; const [f0, d0] = curve[i], [f1, d1] = curve[i + 1], t = Math.min(1, Math.max(0, Math.log(hz / f0) / Math.log(f1 / f0))); let d = d0 + (d1 - d0) * (t * t * (3 - 2 * t)); for (const [bf, bg, bw] of bumps) { const o = Math.log2(hz / bf) * bw; if (o > -4 && o < 4) d += bg * Math.exp(-o * o * .5); } re[k] = re[(n - k) & (n - 1)] = Math.max(-90, d) * Math.LN10 / 20; }
  f.run(re, im, true); for (let i = 1; i < n / 2; i++) { re[i] *= 2; im[i] = 0; } re[n / 2] *= 1; im.fill(0); for (let i = n / 2 + 1; i < n; i++) re[i] = 0; f.run(re, im);
  for (let i = 0; i < n; i++) { const a = Math.exp(re[i]), p = im[i]; re[i] = a * Math.cos(p); im[i] = a * Math.sin(p); } f.run(re, im, true);
  const h = new Float32Array(taps); for (let i = 0; i < taps; i++) h[i] = re[i] * (i > taps * .7 ? .5 + .5 * Math.cos(Math.PI * (i - taps * .7) / (taps * .3)) : 1); return h;
}

// ------------------------------------------------------------------ dynamics, space
/** Feed-forward compressor on a stereo pair, linked. */
export function compress(l, r, { thresh = -18, ratio = 3, attack = .008, release = .12, makeup = 0, knee = 6, sidechainOut = null } = {}) {
  const aA = 1 - Math.exp(-1 / (attack * SR / 16)), aR = 1 - Math.exp(-1 / (release * SR / 16)), mk = db(makeup), sl = 1 / ratio - 1; let env = -80, gPrev = mk;
  for (let i = 0; i < l.length; i += 16) { let p = 0; const e = Math.min(l.length, i + 16); for (let k = i; k < e; k++) { const a = Math.abs(l[k]), b = Math.abs(r[k]); if (a > p) p = a; if (b > p) p = b; } const lv = 20 * Math.log10(p + 1e-9); env += (lv - env) * (lv > env ? aA : aR); const o = env - thresh; const red = o <= -knee / 2 ? 0 : o >= knee / 2 ? o * sl : sl * (o + knee / 2) ** 2 / (2 * knee); const g = Math.pow(10, red / 20) * mk, st = (g - gPrev) / 16; for (let k = i; k < e; k++) { gPrev += st; l[k] *= gPrev; if (r !== l) r[k] *= gPrev; if (sidechainOut) sidechainOut[k] = gPrev; } gPrev = g; }
}
/** Stereo feedback delay, damped, cross-fed for ping-pong. Adds to l/r. */
export function echo(l, r, inL, inR, { time, fb = .35, mix = .3, damp = .35, cross = 1 }) {
  const n = Math.round(time * SR), dl = new Float32Array(n), dr = new Float32Array(n); let w = 0, a = 0, b = 0, ha = 0, hb = 0;
  for (let i = 0; i < l.length; i++) { const x = dl[w], y = dr[w]; a += (x - a) * (1 - damp); b += (y - b) * (1 - damp); ha += (a - ha) * .02; hb += (b - hb) * .02; const u = a - ha, v = b - hb; dl[w] = inL[i] + fb * (cross ? v : u); dr[w] = inR[i] * (cross ? .4 : 1) + fb * (cross ? u : v); l[i] += x * mix; r[i] += y * mix; if (++w === n) w = 0; }
}
/** 8-line feedback delay network at half rate (reverb has nothing useful above 10 kHz). Adds to outL/outR. */
export function reverb(outL, outR, inL, inR, { time = 1.6, mix = .2, pre = .02, damp = .35, size = 1, lowCut = 220, highCut = 6500, gate = 0 } = {}) {
  const fs = SR / 2, n = outL.length >> 1, len = [1123, 1301, 1531, 1709, 1949, 2179, 2437, 2663].map(v => Math.round(v * size)), D = len.map(v => new Float32Array(v)), g = len.map(v => Math.pow(10, -3 * v / fs / time)), P = new Int32Array(8), s = new Float64Array(8), pd = new Float32Array(Math.max(2, Math.round(pre * fs) * 2)); let pw = 0; const pn = pd.length >> 1;
  const [d0, d1, d2, d3, d4, d5, d6, d7] = D, ap = [142, 107, 379, 277].map(v => new Float32Array(v)), aw = [0, 0, 0, 0]; const hpC = 1 - Math.exp(-PI2 * lowCut / fs), lpC = 1 - Math.exp(-PI2 * highCut / fs), dc = 1 - damp; let hl = 0, hr = 0, ll = 0, lr = 0, ol = 0, or = 0, env = 0;
  const pass = (b, k, x) => { const w = aw[k], y = b[w], v = x - .62 * y; b[w] = v; aw[k] = w + 1 === b.length ? 0 : w + 1; return y + .62 * v; };
  for (let i = 0; i < n; i++) {
    let x = (inL[2 * i] + inL[2 * i + 1]) * .5, y = (inR[2 * i] + inR[2 * i + 1]) * .5; hl += (x - hl) * hpC; hr += (y - hr) * hpC; ll += (x - hl - ll) * lpC; lr += (y - hr - lr) * lpC; if (gate) { const a = Math.abs(ll) + Math.abs(lr); env = a > env ? a : env * (1 - 1 / (gate * fs)); }
    x = pd[2 * pw]; y = pd[2 * pw + 1]; pd[2 * pw] = ll; pd[2 * pw + 1] = lr; if (++pw === pn) pw = 0; x = pass(ap[1], 1, pass(ap[0], 0, x)); y = pass(ap[3], 3, pass(ap[2], 2, y));
    const a0 = d0[P[0]], a1 = d1[P[1]], a2 = d2[P[2]], a3 = d3[P[3]], a4 = d4[P[4]], a5 = d5[P[5]], a6 = d6[P[6]], a7 = d7[P[7]];
    const wl = a0 + a2 - a4 + a6, wr = a1 + a3 - a5 + a7; ol = wl; or = wr;
    const b0 = a0 + a1, b1 = a0 - a1, b2 = a2 + a3, b3 = a2 - a3, b4 = a4 + a5, b5 = a4 - a5, b6 = a6 + a7, b7 = a6 - a7, c0 = b0 + b2, c1 = b1 + b3, c2 = b0 - b2, c3 = b1 - b3, c4 = b4 + b6, c5 = b5 + b7, c6 = b4 - b6, c7 = b5 - b7, H = .35355339;
    s[0] += ((c0 + c4) * H - s[0]) * dc; s[1] += ((c1 + c5) * H - s[1]) * dc; s[2] += ((c2 + c6) * H - s[2]) * dc; s[3] += ((c3 + c7) * H - s[3]) * dc; s[4] += ((c0 - c4) * H - s[4]) * dc; s[5] += ((c1 - c5) * H - s[5]) * dc; s[6] += ((c2 - c6) * H - s[6]) * dc; s[7] += ((c3 - c7) * H - s[7]) * dc;
    d0[P[0]] = s[0] * g[0] + x; d1[P[1]] = s[1] * g[1] + y; d2[P[2]] = s[2] * g[2] - x; d3[P[3]] = s[3] * g[3] - y; d4[P[4]] = s[4] * g[4] + y; d5[P[5]] = s[5] * g[5] + x; d6[P[6]] = s[6] * g[6] + x; d7[P[7]] = s[7] * g[7] + y;
    for (let k = 0; k < 8; k++) if (++P[k] === len[k]) P[k] = 0;
    const m = gate ? mix * Math.min(1, env * 40) : mix, L = ol * m * .35, R = or * m * .35; outL[2 * i] += L; outL[2 * i + 1] += L; outR[2 * i] += R; outR[2 * i + 1] += R;
  }
}
