import { CFFT } from './fft.js';
import { SR, SIDE_SCALE, SEP_MARGIN } from './constants.js';
const N = 2048, HOP = 512, B = N / 2 + 1, CTX = 8, REACH = 16;
const mn = Math.min, mx = Math.max;
const med3 = (a, b, c) => mx(mn(a, b), mn(mx(a, b), c));
const ss = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
/**
 * Splits a stretch of stereo audio into what the player needs besides the mix itself:
 *   percL/percR  drum hits (harmonic/percussive median split). The time-stretcher treats them separately so they stay sharp.
 *   lead         mono "your guitar": tonal, centre-panned, vocal/lead range. Subtracting it from both channels drops the part.
 * Where a song has little in the centre the lead mask widens, so a miss is audible on every kind of mix.
 * The STFT grid is absolute and every decision looks at a bounded neighbourhood (SEP_MARGIN), so separately processed blocks join exactly.
 */
export class Separator {
  constructor() {
    this.fft = new CFFT(N); this.re = new Float32Array(N); this.im = new Float32Array(N); this.cap = 0;
    this.win = new Float32Array(N); for (let i = 0; i < N; i++) this.win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
    this.band = new Float32Array(B); for (let k = 0; k < B; k++) { const f = k * SR / N; this.band[k] = ss(150, 330, f) * (1 - ss(9000, 13000, f)); }
    this.k0 = Math.round(250 * N / SR); this.k1 = Math.round(5000 * N / SR);
    this.fmed = new Float32Array(B); this.num = new Float32Array(B + 2); this.den = new Float32Array(B + 2);
  }
  #grow(T) {
    if (T <= this.cap) return; this.cap = T; const n = T * B;
    for (const k of ['lr', 'li', 'rr', 'ri', 'pw', 'cr', 'mp']) this[k] = new Float32Array(n);
    this.eLead = new Float32Array(T); this.eBand = new Float32Array(T); this.relax = new Float32Array(T);
  }
  /** Only the hits of a drum part, as float, still with its margins. */
  drums(L, R, n) { return this.run(L, R, n, true); }
  /** L, R: SEP_MARGIN + n + SEP_MARGIN samples. n must be a multiple of 512. R may equal L for mono. */
  run(L, R, n, drumsOnly = false) {
    const total = n + 2 * SEP_MARGIN, T = total / HOP - 3; this.#grow(T);
    const { fft, re, im, win, lr, li, rr, ri, pw, cr, mp, band, fmed, num, den, eLead, eBand, relax, k0, k1 } = this;
    for (let t = 0; t < T; t++) {
      const o = t * HOP, b = t * B; for (let i = 0; i < N; i++) { re[i] = L[o + i] * win[i]; im[i] = R[o + i] * win[i]; }
      fft.forward(re, im);
      for (let k = 0; k < B; k++) {
        const j = (N - k) & (N - 1), a = (re[k] + re[j]) * .5, c = (im[k] - im[j]) * .5, d = (im[k] + im[j]) * .5, e = (re[j] - re[k]) * .5;
        lr[b + k] = a; li[b + k] = c; rr[b + k] = d; ri[b + k] = e; pw[b + k] = a * a + c * c + d * d + e * e + 1e-12; cr[b + k] = 2 * (a * d + c * e);
      }
    }
    const t0 = CTX, t1 = T - CTX;
    for (let t = t0; t < t1; t++) {
      const b = t * B, r = (d) => b + d * B, a0 = r(-8), a1 = r(-6), a2 = r(-4), a3 = r(-2), a5 = r(2), a6 = r(4), a7 = r(6), a8 = r(8);
      for (let k = 12, j = b; k < B - 12; k++, j++) fmed[k] = med3(med3(pw[j], pw[j + 9], pw[j + 18]), med3(pw[j + 3], pw[j + 12], pw[j + 21]), med3(pw[j + 6], pw[j + 15], pw[j + 24]));
      fmed.fill(fmed[12], 0, 12); fmed.fill(fmed[B - 13], B - 12);
      let el = 0, eb = 0;
      for (let k = 0; k < B; k++) {
        const h = med3(med3(pw[a0 + k], pw[a3 + k], pw[a6 + k]), med3(pw[a1 + k], pw[b + k], pw[a7 + k]), med3(pw[a2 + k], pw[a5 + k], pw[a8 + k])), p = fmed[k], p2 = p * p;
        mp[b + k] = p2 / (p2 + h * h + 1e-30);
      }
      for (let k = k0; k < k1; k++) { const p = pw[b + k], c = cr[b + k] / p; eb += p; if (c > .6) el += p * (1 - mp[b + k]) * mn(1, (c - .6) * 3.3); }
      eLead[t] = el; eBand[t] = eb;
    }
    const s0 = t0 + REACH, s1 = t1 - REACH;
    for (let t = s0; t < s1; t++) { let a = 0, b = 0; for (let j = t - REACH; j <= t + REACH; j++) { a += eLead[j]; b += eBand[j]; } relax[t] = 1 - ss(.12, .42, a / (b + 1e-9)); }
    const PL = new Float32Array(total), PR = new Float32Array(total), C = new Float32Array(total), g = 1 / (N * 1.5);
    const lo = new Float32Array(B), loI = new Float32Array(B); let have = false;
    for (let t = s0; t < s1; t++) {
      const b = t * B, o = t * HOP, rx = relax[t], c0 = .3 - .7 * rx, c1 = .7 - .5 * rx, keep = .92 - .5 * rx;
      for (let k = 0; k < B; k++) {
        const m = mp[b + k], a = lr[b + k] * m, c = li[b + k] * m, d = rr[b + k] * m, e = ri[b + k] * m;
        re[k] = a - e; im[k] = c + d; if (k > 0 && k < N / 2) { re[N - k] = a + e; im[N - k] = d - c; }
      }
      fft.inverse(re, im);
      for (let i = 0; i < N; i++) { const w = win[i] * g; PL[o + i] += re[i] * w; PR[o + i] += im[i] * w; } if (drumsOnly) continue;
      for (let k = 0; k < B; k++) { const u = b + k; num[k + 1] = cr[u - B] + 2 * cr[u] + cr[u + B]; den[k + 1] = pw[u - B] + 2 * pw[u] + pw[u + B]; }
      num[0] = num[2]; den[0] = den[2]; num[B + 1] = num[B - 1]; den[B + 1] = den[B - 1];
      // two consecutive real frames share one complex inverse
      const odd = (t - s0) & 1;
      if (!odd) { lo.fill(0); loI.fill(0); have = true; }
      for (let k = 0; k < B; k++) {
        const w = band[k]; let a = 0, c = 0;
        if (w > 0) { const ph = (num[k] + 2 * num[k + 1] + num[k + 2]) / (den[k] + 2 * den[k + 1] + den[k + 2]), m = w * ss(c0, c1, ph) * (1 - mp[b + k] * keep) * .5; a = (lr[b + k] + rr[b + k]) * m; c = (li[b + k] + ri[b + k]) * m; }
        if (!odd) { lo[k] = a; loI[k] = c; } else { re[k] = lo[k] - c; im[k] = loI[k] + a; if (k > 0 && k < N / 2) { re[N - k] = lo[k] + c; im[N - k] = a - loI[k]; } }
      }
      if (odd || t === s1 - 1) {
        if (!odd) for (let k = 0; k < B; k++) { re[k] = lo[k]; im[k] = loI[k]; if (k > 0 && k < N / 2) { re[N - k] = lo[k]; im[N - k] = -loI[k]; } }
        fft.inverse(re, im); const q = odd ? o - HOP : o;
        for (let i = 0; i < N; i++) { const w = win[i] * g; C[q + i] += re[i] * w; if (odd) C[o + i] += im[i] * w; }
        have = false;
      }
    }
    if (drumsOnly) return { L: PL, R: PR, hits: this.#hits(PL, PR, n) };
    const q = (x) => { const y = new Int16Array(n); for (let i = 0; i < n; i++) { const v = Math.round(x[i + SEP_MARGIN] * SIDE_SCALE); y[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; } return y; };
    return { percL: q(PL), percR: q(PR), lead: q(C), hits: this.#hits(PL, PR, n) };
  }
  /** Drum attacks inside the block, as sample offsets, so the stretcher can anchor each hit instead of smearing it. */
  #hits(PL, PR, n) {
    const S = 64, a = SEP_MARGIN - 4096, m = (n + 4096 + 2048) / S, e = new Float32Array(m), out = [];
    for (let i = 0; i < m; i++) { let s = 0; for (let j = a + i * S, z = j + S; j < z; j++) s += PL[j] * PL[j] + PR[j] * PR[j]; e[i] = Math.sqrt(s / S); }
    let last = -99;
    for (let i = 16; i < m - 16; i++) {
      const was = Math.max(e[i - 2], e[i - 3], e[i - 4]), now = Math.max(e[i], e[i + 1]); if (now < .012 || now < 2.2 * was + .004 || i - last < 28) continue;
      let floor = 0; for (let j = i - 16; j < i - 1; j++) floor += e[j]; if (now < 2 * floor / 15) continue;
      const thr = .18 * now; let j = a + (i - 1) * S; const z = j + 3 * S; while (j < z && Math.abs(PL[j]) + Math.abs(PR[j]) < thr) j++;
      const o = j - 12 - SEP_MARGIN; last = i; if (o >= 0 && o < n) out.push(o);
    }
    return Int32Array.from(out);
  }
}
