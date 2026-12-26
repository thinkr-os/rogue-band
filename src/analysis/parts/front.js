import { hann } from '../../core/fft.js';
import { Biquad, Decimator, Grow } from '../dsp.js';
import { PowerFFT } from '../fastfft.js';

/**
 * What the note ears look at: 80 frames a second, a spectrum with three bins per semitone whose lows come from a long window (0.19 s) and whose
 * highs from a shorter one (0.09 s), and a coarse one from a 23 ms window that knows when things start. Bands are fixed in Hz, so 44.1 and 48 kHz
 * look alike. test/parts/front.py is the same thing in Python and test/parts.test.mjs compares the two: change both or neither, and retrain.
 */
export const FPS = 80, P0 = 24, NP = 72;                       // frames a second, lowest pitch (MIDI), pitches
const M0 = P0 - 12;                                            // the sub-octave of the lowest pitch is looked at too
export const FINE = 353, COARSE = 118, BINS = FINE + COARSE;   // third-semitones from M0 - 1/3, semitones from M0
const SPLIT = 520, TOP = 9500, LAMBDA = 1000;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Sparse band weights on a power spectrum: sums where a band spans bins, interpolates where it falls between two. */
function bank(centres, half, fs, N, lo, hi) {
  const bin = fs / N, K = N / 2; return centres.map(m => {
    const f = hz(m); if (f < lo || f >= hi || f > fs * .47) return null; const a = f * Math.pow(2, -half / 12) / bin, b = f * Math.pow(2, half / 12) / bin;
    if (b - a <= 1) { const c = f / bin, k = Math.min(K - 1, Math.floor(c)); return { k, w: [1 - (c - k), c - k] }; }
    const k = Math.max(0, Math.ceil(a - .5)), e = Math.min(K, Math.floor(b + .5)), w = []; for (let i = k; i <= e; i++) w.push(Math.max(0, Math.min(b, i + .5) - Math.max(a, i - .5))); return { k, w };
  });
}
/** Flat arrays of a bank, so that the inner loop stays free of objects. */
function flat(b) { const k = new Int32Array(b.length), n = new Int32Array(b.length), o = new Int32Array(b.length), w = []; b.forEach((x, i) => { k[i] = x ? x.k : 0; n[i] = x ? x.w.length : 0; o[i] = w.length; if (x) w.push(...x.w); }); return { k, n, o, w: Float32Array.from(w), size: b.length }; }
const unit = (w) => { let s = 0; for (const v of w) s += v; for (let i = 0; i < w.length; i++) w[i] *= 2 / s; return w; };
/** log10(1 + 1000 a) from a power value, by table on the float's own bits: within 0.001 and several times faster than Math.log10. */
const F = new Float32Array(1), I = new Uint32Array(F.buffer), LOG = new Float32Array(1 << 15); for (let i = 0; i < LOG.length; i++) { I[0] = (i << 16) | (1 << 15); LOG[i] = i < 128 ? 0 : Math.log10(1 + LAMBDA * Math.sqrt(F[0])); } LOG.fill(6, 255 << 7);

/** Streaming: push any amount of audio; onFrame(Float32Array(BINS), index) as soon as a frame is complete. */
export class NoteFront {
  constructor({ sampleRate, gain = 1, onFrame, envelopes = false }) {
    if (!(sampleRate >= 15000)) throw new Error('parts: sample rate too low: ' + sampleRate);
    const M = Math.max(1, Math.floor(sampleRate / 22050 + 1e-6)), fs = this.fs = sampleRate / M; this.M = M; this.rate = sampleRate; this.gain = gain; this.onFrame = onFrame; this.dec = new Decimator(M); this.dec4 = new Decimator(4);
    const N = this.N = 1 << Math.round(Math.log2(fs * .088)), S = this.S = N / 4, NL = this.NL = N / 2, fine = Array.from({ length: FINE }, (_, j) => M0 + (j - 1) / 3), coarse = Array.from({ length: COARSE }, (_, j) => M0 + j);
    this.fH = new PowerFFT(N); this.fS = new PowerFFT(S); this.fL = new PowerFFT(NL); this.wH = unit(hann(N)); this.wS = unit(hann(S)); this.wL = unit(hann(NL)); this.pw = new Float32Array(N / 2 + 1);
    this.bL = flat(bank(fine, 1 / 6, fs / 4, NL, 20, SPLIT)); this.bH = flat(bank(fine, 1 / 6, fs, N, SPLIT, TOP)); this.bS = flat(bank(coarse, .5, fs, S, 30, TOP));
    this.half = Math.max(N / 2, NL * 2) + 8; this.buf = new Float32Array(1 << 15); this.have = this.half; this.base = -this.half; const hl = this.halfL = NL / 2 + 8; this.low = new Float32Array(1 << 14); this.haveL = hl; this.baseL = -hl;
    this.frame = 0; this.out = new Float32Array(BINS); this.m = new Float32Array(4096); this.d = new Float32Array(4200);
    this.env = null; if (envelopes) { const b = Math.max(1, Math.round(fs / 1000)), g = () => new Grow(Float32Array, 1 << 14); this.env = { block: b, rate: fs / b, acc: new Float64Array(3), c: 0, bands: [g(), g(), g()], f: [[new Biquad('lp', 160, fs), new Biquad('lp', 160, fs)], [new Biquad('hp', 250, fs), new Biquad('lp', 3000, fs)], [new Biquad('hp', 3000, fs), new Biquad('hp', 3000, fs)]], t: new Float32Array(4200) }; }
  }
  /** mono push(x) or stereo push(l, r); from..to in samples */
  push(l, r = null, from = 0, to = l.length) {
    const { m, d } = this; for (let i = from; i < to; i += 4096) {
      const n = Math.min(4096, to - i), g = r ? this.gain * .5 : this.gain; if (r) for (let j = 0; j < n; j++) m[j] = (l[i + j] + r[i + j]) * g; else for (let j = 0; j < n; j++) m[j] = l[i + j] * g; for (let j = 0; j < n; j++) if (!(m[j] < 64 && m[j] > -64)) m[j] = 0;
      const k = this.dec.process(m, 0, n, d, 0), at = this.frame * this.fs / FPS; if (this.env) this.#envelopes(d, k);
      if (this.have + k > this.buf.length) { const keep = Math.max(0, Math.round(at) - this.half - this.base); this.buf.copyWithin(0, keep, this.have); this.have -= keep; this.base += keep; } this.buf.set(d.subarray(0, k), this.have); this.have += k;
      if (this.haveL + k / 4 + 4 > this.low.length) { const keep = Math.max(0, Math.round(at / 4) - this.halfL - this.baseL); this.low.copyWithin(0, keep, this.haveL); this.haveL -= keep; this.baseL += keep; } this.haveL += this.dec4.process(d, 0, k, this.low, this.haveL); this.#frames();
    }
  }
  /** Lets the last frames out: every frame whose centre lies inside the audio. */
  finish(seconds) { const z = new Float32Array(4096), last = Math.floor(seconds * FPS); while (this.frame <= last) this.push(z); }
  #frames() {
    const { buf, low, N, S, NL, pw, out, bL, bH, bS, fs } = this;
    for (; ;) {
      const c = Math.round(this.frame * fs / FPS), a = c - this.base, b = Math.round(c / 4) - this.baseL; if (a + N / 2 > this.have || b + NL / 2 > this.haveL) return;
      this.fL.power(low, b - NL / 2, this.wL, pw); apply(bL, pw, out, 0, false); this.fH.power(buf, a - N / 2, this.wH, pw); apply(bH, pw, out, 0, true); this.fS.power(buf, a - S / 2, this.wS, pw); apply(bS, pw, out, FINE, false); this.onFrame(out, this.frame++);
    }
  }
  #envelopes(x, n) { const e = this.env, { block, acc, t, bands } = e, c0 = e.c; for (let b = 0; b < 3; b++) { e.f[b][0].process(x, t, n); e.f[b][1].process(t, t, n); let s = acc[b], c = c0; const o = bands[b]; for (let i = 0; i < n; i++) { const v = t[i]; s += v < 0 ? -v : v; if (++c === block) { o.push(s / block); s = 0; c = 0; } } acc[b] = s; if (b === 2) e.c = c; } }
}
function apply({ k, n, o, w, size }, pw, out, at, add) { for (let j = 0; j < size; j++) { const c = n[j]; if (!c) { if (!add) out[at + j] = 0; continue; } let s = 0; for (let i = 0, a = k[j], b = o[j]; i < c; i++) s += pw[a + i] * w[b + i]; F[0] = s; out[at + j] = LOG[I[0] >>> 16]; } }

/** Where the ears look for pitch p: every partial, a third of a semitone to either side, and the moment it starts. Offsets into a frame of BINS. */
const PARTIAL = [.5, 1, 2, 3, 4, 5, 6, 7], st = PARTIAL.map(h => 12 * Math.log2(h));
export const NF = 48;                                          // stem: 24 fine + 8 coarse; mix: 8 fine (widest of three) + 8 coarse
const fineAt = st.map(s => Math.round((s + 12) * 3) + 1), coarseAt = st.map(s => Math.round(s) + 12);
/** Fills x[NF][stride] (planar over pitch) from a frame of the stem and the same frame of the mix. */
export function gather(stem, mix, x, o, stride) {
  for (let h = 0; h < 8; h++) for (let q = -1; q <= 1; q++, o += stride) for (let p = 0, j = fineAt[h] + q; p < NP; p++, j += 3) x[o + p] = j < FINE ? stem[j] : 0;
  for (let h = 0; h < 8; h++, o += stride) for (let p = 0, j = FINE + coarseAt[h]; p < NP; p++, j++) x[o + p] = j < BINS ? stem[j] : 0;
  for (let h = 0; h < 8; h++, o += stride) for (let p = 0, j = fineAt[h]; p < NP; p++, j += 3) { if (j > FINE - 2) { x[o + p] = 0; continue; } const a = mix[j - 1], b = mix[j], c = mix[j + 1]; x[o + p] = a > b ? (a > c ? a : c) : b > c ? b : c; }
  for (let h = 0; h < 8; h++, o += stride) for (let p = 0, j = FINE + coarseAt[h]; p < NP; p++, j++) x[o + p] = j < BINS ? mix[j] : 0;
}
