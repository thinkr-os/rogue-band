import { levelGain } from '../../analysis/features.js';
import { DrumFront, FPS } from './front.js';
import { CLASSES } from './listen.js';
import { DrumNet } from './net.js';
import MODEL from './weights.js';

const N = CLASSES.length, sig = (x) => 1 / (1 + Math.exp(-x)), clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
/** The probability at which each sound counts, as measured on held-out music (tools/drums/charts/train.py). */
export const THRESHOLDS = CLASSES.map(c => MODEL.th[c] ?? .4);
/** Certainty 0..1 that means the same for every sound: .5 = exactly at its threshold. */
export const certainty = (p, c) => { const th = THRESHOLDS[c]; return p < th ? .5 * p / th : .5 + .5 * (p - th) / (1 - th); };
/** Voice numbers of listen.js → classes, for ask(). */
const OF = [[0], [1, 2], [3, 4, 8], [5], [6], [7], [9], [10]];

/**
 * Hears drums in a stream of audio. Hits come out about .75 s after their sound (`delay`), and are the same however the audio is cut up.
 */
export class DrumEars {
  /** gain: brings the music to a level of about .2 RMS in loud passages; may be changed while running (see set gain). keep: seconds of curves to remember, Infinity for a whole song. */
  constructor({ sampleRate, gain = 1, keep = Infinity, plain = false }) {
    this.keep = keep === Infinity ? 0 : Math.ceil(keep * FPS); this.n = 0; this.base = 0; this.cap = this.keep ? this.keep * 2 : 1 << 14; this.P = CLASSES.map(() => new Float32Array(this.cap)); this.V = CLASSES.map(() => new Float32Array(this.cap)); this.O = CLASSES.map(() => new Float32Array(this.cap)); this.seen = 2; this.hits = [];
    this.net = new DrumNet(MODEL, { plain, onFrames: (o, s, n) => this.#take(o, s, n) }); const B = MODEL.cfg.bands, batch = new Float32Array(B * 64); let k = 0; this.flush = () => { if (k) this.net.push(batch, k); k = 0; };
    this.front = new DrumFront({ sampleRate, gain, onFrame: (v) => { batch.set(v, k * B); if (++k === 64) this.flush(); } }); this.delay = (this.net.lag + 3) / FPS + .03;
  }
  set gain(g) { this.front.gain = g; } get gain() { return this.front.gain; }
  push(l, r = null, from = 0, to = l.length) { this.front.push(l, r, from, to); if (this.keep) this.flush(); }
  finish() { this.front.finish(); this.flush(); this.net.finish(); this.#pick(this.base + this.n); return this; }
  /** Hits found since the last call: [{t, c, p, v}] in seconds. */
  drain() { const h = this.hits; this.hits = []; return h; }
  /** Everything before this time (seconds) has been decided. */
  get upTo() { return Math.max(0, this.seen - 2) / FPS; }
  #take(o, stride, n) {
    if (this.n + n > this.cap) { if (this.keep) { const cut = this.n - this.keep; for (const l of [this.P, this.V, this.O]) for (const a of l) a.copyWithin(0, cut, this.n); this.n -= cut; this.base += cut; } else { this.cap = Math.max(this.cap * 2, this.n + n); for (const k of ['P', 'V', 'O']) this[k] = this[k].map(a => { const b = new Float32Array(this.cap); b.set(a); return b; }); } }
    for (let c = 0; c < N; c++) { const P = this.P[c], V = this.V[c], O = this.O[c]; for (let i = 0, q = c; i < n; i++, q += stride) { P[this.n + i] = sig(o[q]); V[this.n + i] = o[q + N]; O[this.n + i] = o[q + 2 * N]; } } this.n += n; this.#pick(this.base + this.n - 2);
  }
  /** A hit is a peak over its threshold, two frames to either side. The same rule as pick() in tools/drums/charts/score.py. */
  #pick(to) {
    const out = []; for (let c = 0; c < N; c++) { const P = this.P[c], th = THRESHOLDS[c]; for (let f = this.seen; f < to; f++) { const i = f - this.base, p = P[i], at = (k) => k < 0 || k >= this.n ? 0 : P[k]; if (p >= th && p >= at(i - 1) && p > at(i + 1) && p >= at(i - 2) && p >= at(i + 2)) out.push({ t: Math.max(0, (f + Math.max(-1.5, Math.min(1.5, this.O[c][i]))) / FPS), c, p: certainty(p, c), v: clamp01(this.V[c][i]) }); } }
    if (to > this.seen) this.seen = to; if (out.length) { out.sort((a, b) => a.t - b.t); this.hits.push(...out); }
  }
  /** How sure the ears are (0..1, .5 = threshold) that `voice` sounds at second t, whether or not it was picked. */
  ask = (t, voice) => { const m = Math.round(t * FPS) - this.base; let b = 0; for (const c of OF[voice]) for (let i = Math.max(0, m - 3); i <= m + 3 && i < this.n; i++) b = Math.max(b, certainty(this.P[c][i], c)); return b; };
}

/** Two names for one stroke: the surer one stays. Hits of one class closer than 25 ms are one hit. */
export function tidy(hits) {
  const rivals = [[1, 2], [3, 4, 8], [5, 6], [7, 4]], l = hits.slice().sort((a, b) => a.t - b.t), gone = new Set();
  for (const set of rivals) { const q = l.filter(h => set.includes(h.c)); for (let i = 1; i < q.length; i++) { let j = i - 1; while (j >= 0 && gone.has(q[j])) j--; if (j < 0 || q[i].t - q[j].t > .025) continue; const a = q[j], b = q[i]; if (a.c === 7 || b.c === 7) continue; if (b.p > a.p) { b.v = Math.max(a.v, b.v); gone.add(a); } else { a.v = Math.max(a.v, b.v); gone.add(b); } } }
  return l.filter(h => !gone.has(h));
}

/** A whole recording at once → {hits, ask}. onProgress(0..1). */
export function hearDrums({ channels, sampleRate }, { onProgress, plain, pieces = 8 } = {}) {
  const L = channels[0], R = channels.length > 1 && channels[1] !== L ? channels[1] : null, ears = new DrumEars({ sampleRate, gain: levelGain(R ? [L, R] : [L]), plain }), step = Math.max(4096, Math.round(sampleRate * pieces));
  for (let i = 0; i < L.length; i += step) { ears.push(L, R, i, Math.min(L.length, i + step)); onProgress?.(Math.min(1, (i + step) / L.length)); } ears.finish(); const end = L.length / sampleRate; return { hits: tidy(ears.drain().filter(h => h.t < end)), ask: ears.ask, ears };
}
