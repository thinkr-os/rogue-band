import { hann } from '../core/fft.js';
import { PowerFFT } from './fastfft.js';
import { Biquad, Decimator, Grow, hz2midi, midi2hz } from './dsp.js';

/**
 * Streaming feature extraction. The same class feeds the offline analysis and the live charter: push() any chunk size, read the grown arrays.
 * PCM is never retained, so memory is a few MB per 10 minutes of music.
 *
 * Rates: flux 200/s (centre of frame k = k*hop/fs), spec and pitch frames below, env 1/ms-ish blocks.
 */
export const GROUPS = 6;               // onset bands: sub/kick, low, low-mid, mid, high-mid, high
const GROUP_HZ = [28, 110, 300, 900, 2800, 6000, 1e9];
export const SPEC_SCALE = 80;          // Uint8 spec value = log10(1 + LAMBDA*mag) * SPEC_SCALE
const LAMBDA = 1000;
export const PITCH_LO = 40, PITCH_N = 49;   // salience map: MIDI 40..88
export const BASS_LO = 23, BASS_N = 38;     // bass f0: MIDI 23..60
const FRAME = 1 << 15;

export class FeatureExtractor {
  /** gain: multiplies the input so that loudness-dependent compression behaves the same for quiet and loud masters. */
  constructor({ sampleRate, seconds = 60, gain = 1 }) {
    const M = this.M = Math.max(1, Math.floor(sampleRate / 22050 + 1e-6)), fs = this.fs = sampleRate / M;
    this.sampleRate = sampleRate; this.gain = gain; this.samplesIn = 0;
    this.hop = Math.max(16, Math.round(fs / 200)); this.fluxRate = fs / this.hop;
    this.specEvery = 2; this.specRate = this.fluxRate / 2; this.pitchEvery = 4; this.pitchRate = this.fluxRate / 4;
    const N = this.N = 1 << Math.round(Math.log2(fs * .043)), N2 = this.N2 = N * 2;
    this.fft = new PowerFFT(N); this.win = hann(N); this.fft2 = new PowerFFT(N2); this.win2 = hann(N2);
    let s = 0; for (const v of this.win) s += v; for (let i = 0; i < N; i++) this.win[i] *= 2 / s; s = 0; for (const v of this.win2) s += v; for (let i = 0; i < N2; i++) this.win2[i] *= 2 / s;
    this.pw = new Float32Array(N2 / 2 + 1); this.mag = new Float32Array(N2 / 2 + 1);
    this.#makeBands();
    const half = this.half = N2 / 2; // history before the first frame centre
    this.buf = new Float32Array(FRAME + N2 * 2); this.bn = half; this.b0 = -half; // buf[0] is decimated sample index b0
    this.sbuf = new Float32Array(FRAME + N2 * 2); this.hasSide = false;
    this.dec = new Decimator(M); this.decS = new Decimator(M); this.frame = 0;
    // bass path: decimated again to ~3 kHz so a short FFT resolves semitones at 40 Hz
    const M2 = this.M2 = Math.max(1, Math.round(fs / 3000)); this.fsB = fs / M2; this.decB = new Decimator(M2, 6); this.NB = 1 << Math.round(Math.log2(this.fsB * .17)); this.fftB = new PowerFFT(this.NB); this.winB = hann(this.NB); s = 0; for (const v of this.winB) s += v; for (let i = 0; i < this.NB; i++) this.winB[i] *= 2 / s;
    this.bbuf = new Float32Array(FRAME); this.bbn = this.NB / 2; this.bb0 = -this.NB / 2; this.mB = new Float32Array(this.NB / 2 + 1); this.bassFrame = 0;
    // fine envelopes
    this.envBlock = Math.max(1, Math.round(fs / 1000)); this.envRate = fs / this.envBlock;
    this.filters = [[new Biquad('lp', 140, fs), new Biquad('lp', 140, fs)], [new Biquad('hp', 250, fs), new Biquad('lp', 3200, fs)], [new Biquad('hp', Math.min(5000, fs * .3), fs), new Biquad('hp', Math.min(5000, fs * .3), fs)]];
    this.t1 = new Float32Array(FRAME); this.envAcc = new Float32Array(3); this.envC = 0;
    const sec = Math.max(10, seconds + 2), nf = Math.ceil(sec * this.fluxRate);
    this.flux = Array.from({ length: GROUPS }, () => new Grow(Float32Array, nf)); this.spec = new Grow(Uint8Array, nf / 2 * this.nBands); this.loud = new Grow(Float32Array, nf / 2);
    this.sal = new Grow(Uint8Array, nf / 4 * PITCH_N); this.chroma = new Grow(Uint8Array, nf / 4 * 12); this.bassPitch = new Grow(Float32Array, nf / 4); this.bassSal = new Grow(Float32Array, nf / 4); this.center = new Grow(Uint8Array, nf / 4); this.tonal = new Grow(Float32Array, nf / 4);
    this.env = Array.from({ length: 3 }, () => new Grow(Float32Array, Math.ceil(sec * this.envRate)));
    this.lag = 4; this.hist = Array.from({ length: this.lag + 1 }, () => new Float32Array(this.nBands)); this.cur = new Float32Array(this.nBands);
    this.salF = new Float32Array(PITCH_N * 3 + 6); this.peakF = new Float32Array(64); this.peakA = new Float32Array(64); this.floor = new Float32Array(N2 / 2 + 1);
    this.tmp = new Float32Array(FRAME); this.tmpS = new Float32Array(FRAME);
  }
  #makeBands() {
    const { fs, N } = this, bin = fs / N, top = Math.min(11500, fs * .48), lo = [], hi = [], hz = []; let k = Math.max(1, Math.ceil(28 / bin)); const r = Math.pow(2, 1 / 12);
    while (k * bin < top) { const e = Math.max(k + 1, Math.round(k * r)); lo.push(k); hi.push(Math.min(e, N / 2 + 1)); hz.push((k + e - 1) / 2 * bin); k = e; }
    this.nBands = lo.length; this.bandLo = Uint16Array.from(lo); this.bandHi = Uint16Array.from(hi); this.bandHz = Float32Array.from(hz);
    this.bandGroup = Uint8Array.from(hz, h => { let g = 0; while (h >= GROUP_HZ[g + 1]) g++; return g; }); this.groupN = new Float32Array(GROUPS); for (const g of this.bandGroup) this.groupN[g]++;
    // equal-loudness-ish weight per band for the loudness curve
    this.loudW = Float32Array.from(hz, h => { const f2 = h * h, a = 12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); return Math.pow(a * 1.26, .7); });
  }
  /** Drops all but the last ~keep seconds of every curve and returns how many seconds were removed (0 if little to gain). For endless live input. */
  trim(keep) {
    const unit = lcm(this.hop * this.pitchEvery, this.envBlock), frames = this.bassPitch.n * this.hop * this.pitchEvery, cut = Math.floor((frames - keep * this.fs) / unit) * unit; if (cut < this.fs * 5) return 0;
    const f = cut / this.hop, s = f / this.specEvery, p = f / this.pitchEvery, drop = (g, n) => { g.a.copyWithin(0, n, g.n); g.n -= n; };
    for (const g of this.flux) drop(g, f); drop(this.spec, s * this.nBands); drop(this.loud, s); drop(this.sal, p * PITCH_N); drop(this.chroma, p * 12); for (const g of [this.bassPitch, this.bassSal, this.center, this.tonal]) drop(g, p); for (const g of this.env) drop(g, cut / this.envBlock);
    return cut / this.fs;
  }
  get duration() { return this.samplesIn / this.sampleRate; }
  /** mono: push(x). stereo: push(left, right). */
  push(l, r = null, from = 0, to = l.length) {
    const g = this.gain; if (r) this.hasSide = true;
    this._m ??= new Float32Array(8192); this._s ??= new Float32Array(8192);
    for (let i = from; i < to; i += 8192) {
      const n = Math.min(8192, to - i), m = this._m, s = this._s;
      if (r) for (let j = 0; j < n; j++) { const a = l[i + j], b = r[i + j]; m[j] = (a + b) * .5 * g; s[j] = (a - b) * .5 * g; } else for (let j = 0; j < n; j++) m[j] = l[i + j] * g;
      for (let j = 0; j < n; j++) if (!(m[j] < 16 && m[j] > -16)) m[j] = 0; // NaN/garbage guard
      this.samplesIn += n; const k = this.dec.process(m, 0, n, this.tmp, 0), ks = r ? this.decS.process(s, 0, n, this.tmpS, 0) : 0;
      this.#append(this.tmp, k, r ? this.tmpS : null, ks);
    }
  }
  /** Flushes the tail so that frames cover the whole input. */
  finish() { const z = this._z ??= new Float32Array(4096), pad = Math.ceil((this.N2 + this.hop * 8) * this.M + this.NB * this.M2 * this.M * .5); const n0 = this.samplesIn; for (let i = 0; i < pad; i += 4096) this.push(z, this.hasSide ? z : null); this.samplesIn = n0; return this; }

  #append(m, n, s, ns) {
    if (this.bn + n > this.buf.length) { const keepFrom = this.frame * this.hop - this.half - this.b0, k = Math.max(0, Math.min(this.bn, keepFrom)); this.buf.copyWithin(0, k, this.bn); this.sbuf.copyWithin(0, k, this.bn); this.bn -= k; this.b0 += k; }
    this.buf.set(m.subarray(0, n), this.bn); if (s) this.sbuf.set(s.subarray(0, Math.min(n, ns)), this.bn); else this.sbuf.fill(0, this.bn, this.bn + n);
    this.bn += n; this.#envelopes(m, n); this.#bass(m, n);
    for (; ;) { const c = this.frame * this.hop - this.b0; const need = this.frame % this.pitchEvery === 0 ? this.half : this.N / 2; if (c + need > this.bn) break; this.#frameAt(c); this.frame++; }
  }
  #envelopes(m, n) {
    const { t1, envBlock, envAcc } = this; let c0 = this.envC;
    for (let b = 0; b < 3; b++) {
      const [f1, f2] = this.filters[b]; f1.process(m, t1, n); f2.process(t1, t1, n);
      const out = this.env[b]; out.reserve(Math.ceil(n / envBlock) + 1); let acc = envAcc[b], c = c0;
      for (let i = 0; i < n; i++) { const v = t1[i]; acc += v < 0 ? -v : v; if (++c === envBlock) { out.a[out.n++] = acc / envBlock; acc = 0; c = 0; } }
      envAcc[b] = acc; if (b === 2) this.envC = c;
    }
  }
  #frameAt(c) {
    const { N, win, pw, buf, bandLo, bandHi, nBands, cur, hist, bandGroup } = this, f = this.frame, h = N / 2;
    this.fft.power(buf, c - h, win, pw);
    const old = hist[f % hist.length]; // slot holding frame f-(lag+1); overwritten below
    const ref = hist[(f + 1) % hist.length]; // frame f-lag
    let loud = 0; const isSpec = f % this.specEvery === 0, spec = this.spec; if (isSpec) spec.reserve(nBands);
    for (let b = 0; b < nBands; b++) { let e = 0; for (let k = bandLo[b]; k < bandHi[b]; k++) e += pw[k]; loud += e * this.loudW[b] * this.loudW[b]; const v = Math.log10(1 + LAMBDA * Math.sqrt(e)); cur[b] = v; if (isSpec) spec.a[spec.n++] = Math.min(255, v * SPEC_SCALE + .5); }
    if (isSpec) this.loud.push(Math.sqrt(loud));
    const acc = this._acc ??= new Float32Array(GROUPS); acc.fill(0);
    if (f > this.lag) for (let b = 0; b < nBands; b++) { let m = ref[b]; if (b && ref[b - 1] > m) m = ref[b - 1]; if (b + 1 < nBands && ref[b + 1] > m) m = ref[b + 1]; const d = cur[b] - m; if (d > 0) acc[bandGroup[b]] += d; }
    for (let g = 0; g < GROUPS; g++) this.flux[g].push(this.groupN[g] ? acc[g] / this.groupN[g] : 0);
    old.set(cur);
    if (f % this.pitchEvery === 0) this.#pitch(c);
  }
  /** Spectral peaks -> harmonic-summation salience per semitone, chroma, tonalness and how centred the vocal range is. */
  #pitch(c) {
    const { N2, win2, pw, buf, mag, fs, salF, peakF, peakA, floor } = this, h = N2 / 2, bin = fs / N2, kTop = Math.min(h - 2, Math.floor(5200 / bin));
    this.fft2.power(buf, c - h, win2, pw); let vm = 0; const v0 = Math.floor(300 / bin), v1 = Math.floor(3400 / bin);
    for (let k = 0; k <= kTop + 1; k++) { const p = pw[k]; mag[k] = Math.sqrt(p); if (k >= v0 && k < v1) vm += p; }
    let run = 0; const R = 9; for (let k = 0; k <= R; k++) run += mag[k]; // local average = noise floor
    for (let k = 0; k <= kTop; k++) { floor[k] = run / (2 * R + 1); if (k + R + 1 <= kTop) run += mag[k + R + 1]; if (k - R >= 0) run -= mag[k - R]; }
    let np = 0, peakE = 0, allE = 1e-9; const lo = Math.max(2, Math.floor(75 / bin)), chroma = this._ch ??= new Float32Array(12); chroma.fill(0);
    for (let k = lo; k < kTop; k++) {
      const m = mag[k]; allE += m; if (m <= mag[k - 1] || m < mag[k + 1] || m < floor[k] * 1.7 || m < 2e-4) continue;
      const a = Math.log(mag[k - 1] + 1e-9), b = Math.log(m), d = Math.log(mag[k + 1] + 1e-9), den = a - 2 * b + d, off = den < 0 ? .5 * (a - d) / den : 0, amp = Math.log10(1 + LAMBDA * m) * Math.min(1, m / (floor[k] * 4));
      peakE += mag[k - 1] + m + mag[k + 1]; const fr = (k + off) * bin; if (fr < 2100) { const pc = hz2midi(fr) % 12; const i = Math.round(pc) % 12; chroma[i] += amp * amp; }
      if (np < 64) { peakF[np] = fr; peakA[np++] = amp; } else { let w = 0; for (let j = 1; j < 64; j++) if (peakA[j] < peakA[w]) w = j; if (amp > peakA[w]) { peakF[w] = fr; peakA[w] = amp; } }
    }
    salF.fill(0); const nF = PITCH_N * 3;
    for (let p = 0; p < np; p++) for (let hh = 1, w = 1; hh <= 8; hh++, w *= .82) { const u = (hz2midi(peakF[p] / hh) - PITCH_LO) * 3 + 1; if (u < -1) break; if (u > nF + 1) continue; const i = Math.round(u), a = peakA[p] * w; if (i >= 0 && i < nF) salF[i] += a; if (i > 0 && i - 1 < nF) salF[i - 1] += a * .5; if (i + 1 >= 0 && i + 1 < nF) salF[i + 1] += a * .5; }
    const sal = this.sal; sal.reserve(PITCH_N); for (let s = 0; s < PITCH_N; s++) sal.a[sal.n++] = Math.min(255, Math.max(salF[s * 3], salF[s * 3 + 1], salF[s * 3 + 2]) * 22);
    let cs = 1e-6; for (let i = 0; i < 12; i++) cs = Math.max(cs, chroma[i]); const ch = this.chroma; ch.reserve(12); for (let i = 0; i < 12; i++) ch.a[ch.n++] = np ? chroma[i] / cs * 255 : 0;
    this.tonal.push(Math.min(1, peakE / allE));
    if (this.hasSide) { this.fft2.power(this.sbuf, c - h, win2, pw); let vs = 0; for (let k = v0; k < v1; k++) vs += pw[k]; this.center.push(255 * vm / (vm + vs + 1e-12)); } else this.center.push(200);
  }
  #bass(m, n) {
    const { NB, bbuf, mB, winB, fsB } = this;
    if (this.bbn + n / this.M2 + 8 > bbuf.length) { const c = Math.round(this.bassFrame * this.hop * this.pitchEvery / this.M2) - this.bb0, k = Math.max(0, c - NB / 2); bbuf.copyWithin(0, k, this.bbn); this.bbn -= k; this.bb0 += k; }
    this.bbn += this.decB.process(m, 0, n, bbuf, this.bbn); const bin = fsB / NB;
    for (; ;) {
      const c = Math.round(this.bassFrame * this.hop * this.pitchEvery / this.M2) - this.bb0; if (c + NB / 2 > this.bbn) break;
      this.fftB.power(bbuf, c - NB / 2, winB, mB); for (let k = 0; k <= NB / 2; k++) mB[k] = Math.sqrt(mB[k]);
      let best = 0, bf = 0; const kHi = Math.min(NB / 2 - 1, Math.floor(270 / bin));
      for (let k = Math.max(2, Math.floor(28 / bin)); k <= kHi; k++) { const a = mB[k]; if (a <= mB[k - 1] || a < mB[k + 1] || a < 1e-3) continue; const la = Math.log(mB[k - 1] + 1e-9), lb = Math.log(a), lc = Math.log(mB[k + 1] + 1e-9), den = la - 2 * lb + lc, fr = (k + (den < 0 ? .5 * (la - lc) / den : 0)) * bin; let s = a; for (let q = 2; q <= 4; q++) { const kk = Math.round(fr * q / bin); if (kk < NB / 2) s += .5 * Math.max(mB[kk], mB[kk - 1], mB[kk + 1]); } s *= fr > 130 ? 130 / fr : 1; if (s > best) { best = s; bf = fr; } }
      const mid = bf ? hz2midi(bf) : 0; this.bassPitch.push(mid >= BASS_LO - .5 && mid <= BASS_LO + BASS_N ? mid : 0); this.bassSal.push(Math.log10(1 + LAMBDA * best)); this.bassFrame++;
    }
  }
}

const lcm = (a, b) => { let x = a, y = b; while (y) [x, y] = [y, x % y]; return a / x * b; };

/** RMS-based gain that brings any master to a common level (subsampled scan). */
export function levelGain(channels) {
  const x = channels[0], y = channels[1], n = x.length, blocks = Math.min(4000, Math.max(1, Math.floor(n / 512))), e = new Float32Array(blocks);
  for (let b = 0; b < blocks; b++) { const p = Math.floor(b * (n - 512) / blocks) | 0; let s = 0; for (let i = Math.max(0, p), k = 0; k < 512 && i < n; k += 2, i += 2) { const v = y ? (x[i] + y[i]) * .5 : x[i]; s += v * v; } e[b] = Math.sqrt(s / 256); }
  e.sort(); const r = e[Math.floor(blocks * .9)]; return r > 1e-5 ? Math.min(60, .2 / r) : 1;
}
export { midi2hz };
