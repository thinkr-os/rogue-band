import { Grow, lowerBound, percentile } from '../dsp.js';
import { refineOnset } from '../events.js';
import { BINS, FINE, FPS, NP, NoteFront, P0 } from './front.js';
import { NoteNet } from './net.js';

/**
 * One struck, strummed, slid or hammered moment of an instrument, as it was really played.
 * @typedef {Object} Heard
 * @property {number} t     attack in seconds, found on the 1 ms envelopes of the stem
 * @property {number} end   when the last of its pitches falls silent or is struck again
 * @property {number[]} ps  sounding pitches (MIDI), lowest first; empty for a dead or purely percussive stroke
 * @property {number} conf  0..1 how sure we are that this instrument did this   @property {number} str 0..1.5 how hard, next to its own loud strokes
 * @property {number} slur  0..1 hammered, pulled or slid instead of picked       @property {number} mute 0..1 palm-muted or dead
 */
const LAG = 40, HUSH = .34;   // frames of quiet before the ears rest; feature level that counts as quiet (about -47 dB under the loud parts of the song)
const u8 = (x) => x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + .5) | 0;

/** Listens to one stem: sound in, probabilities per frame out, all of it streaming. */
class Ear {
  constructor({ sampleRate, gain, model, seconds, plain }, mixAt) {
    const n = Math.ceil((seconds + 2) * FPS); this.on = new Grow(Uint8Array, n * NP); this.snd = new Grow(Uint8Array, n * NP); this.heads = new Grow(Uint8Array, n * 3); this.loud = new Grow(Uint8Array, n); this.quiet = 1e9; this.open = false; this.heard = 0;
    this.net = new NoteNet(model, (on, snd, h, i) => this.#store(on, snd, h, i), { plain }); this.front = new NoteFront({ sampleRate, gain, envelopes: true, onFrame: (x, i) => this.#frame(x, mixAt(i), i) });
  }
  push(x) { this.front.push(x); }
  finish(seconds) { this.front.finish(seconds); if (this.open) this.net.flush(); this.#pad(this.front.frame); }
  #frame(x, mix, i) {
    let m = 0; for (let k = 0; k < FINE; k++) if (x[k] > m) m = x[k]; this.loud.push(Math.min(255, m * 80)); this.quiet = m > HUSH ? 0 : this.quiet + 1;
    if (this.quiet === 0 && !this.open) { this.net.reset(i); this.open = true; } if (!this.open) return; this.heard++; this.net.push(x, mix); if (this.quiet > LAG) { this.net.flush(); this.open = false; }
  }
  #pad(frames) { for (const [g, w] of [[this.on, NP], [this.snd, NP], [this.heads, 3]]) { const need = frames * w - g.n; if (need > 0) { g.reserve(need); g.a.fill(0, g.n, g.n + need); g.n += need; } } }
  #store(on, snd, h, i) { this.#pad(i); if (this.on.n > i * NP) return; const { on: a, snd: b, heads: c } = this; a.reserve(NP); b.reserve(NP); c.reserve(3); for (let p = 0; p < NP; p++) { a.a[a.n++] = u8(on[p]); b.a[b.n++] = u8(snd[p]); } for (let k = 0; k < 3; k++) c.a[c.n++] = u8(h[k]); }
}

/** Listens to several stems and their mix at once. Everything is mono and may come in pieces of any size, the same size for all. */
export class PartEars {
  /** gain: what brings the mix to the usual level (levelGain in ../features.js). names: the stems that will be pushed. */
  constructor({ sampleRate, gain = 1, seconds = 60, names, model, plain = false }) {
    this.mixes = []; this.first = 0; this.names = names; this.seconds = seconds; this.mix = new NoteFront({ sampleRate, gain, onFrame: (x) => this.mixes.push(x.slice()) });
    const none = new Float32Array(BINS), at = (i) => this.mixes[i - this.first] ?? none; this.ears = names.map(() => new Ear({ sampleRate, gain, model, seconds, plain }, at));
  }
  push(mix, stems) { this.mix.push(mix); stems.forEach((x, i) => this.ears[i].push(x)); this.#drop(); }
  #drop() { const n = Math.min(...this.ears.map(e => e.front.frame)) - this.first; if (n > 0 && this.ears.length) { this.mixes.splice(0, n); this.first += n; } if (!this.ears.length) this.mixes.length = 0; }
  /** → { guitar: Heard[], ... } */
  finish() { this.mix.finish(this.seconds); const out = {}; this.ears.forEach((e, i) => { e.finish(this.seconds); out[this.names[i]] = decode(e, this.seconds); }); return out; }
}

/** Probabilities → notes. Peaks of "struck" and of the single pitches are gathered into moments; the exact time comes from the sound itself. */
export function decode(ear, seconds, { strike = .34, pitch = .36 } = {}) {
  const F = Math.min(ear.on.n / NP, Math.ceil(seconds * FPS)), on = ear.on.a, snd = ear.snd.a, H = ear.heads.a, env = ear.front.env, fx = { env: env.bands, envRate: env.rate }, S = strike * 255, Q = pitch * 255; if (F < 4) return [];
  const best = new Uint8Array(F); for (let f = 0; f < F; f++) { let m = 0; for (let p = f * NP, e = p + NP; p < e; p++) if (on[p] > m) m = on[p]; best[f] = m; }
  // 1. moments: the "struck" curve first, then pitches that start without a stroke anybody noticed
  const at = [], att = (f) => f < 0 || f >= F ? 0 : H[f * 3], near = (f, r) => { const i = lowerBound(at, f - r); return i < at.length && at[i] <= f + r; };
  const peak = (g, f, w) => { const v = g(f); if (!v) return false; for (let k = 1; k <= w; k++) if (g(f - k) >= v || g(f + k) > v) return false; return true; };
  for (let f = 0; f < F; f++) if (att(f) >= S && peak(att, f, 2)) at.push(f);
  const solo = [], bst = (f) => f < 0 || f >= F ? 0 : best[f]; for (let f = 0; f < F; f++) if (best[f] >= Q * 1.25 && peak(bst, f, 2) && !near(f, 3)) solo.push(f); if (solo.length) { at.push(...solo); at.sort((a, b) => a - b); }
  // 2. which pitches belong to each moment
  const out = []; for (let k = 0; k < at.length; k++) {
    const f = at[k], a = Math.max(0, f - 3, k ? Math.ceil((at[k - 1] + f) / 2) : 0), z = Math.min(F - 1, f + 4, k + 1 < at.length ? Math.floor((at[k + 1] + f) / 2) : F); let top = 0; const v = new Uint8Array(NP); for (let i = a; i <= z; i++) for (let p = 0, o = i * NP; p < NP; p++) if (on[o + p] > v[p]) v[p] = on[o + p]; for (let p = 0; p < NP; p++) if (v[p] > top) top = v[p];
    const ps = []; for (let p = 0; p < NP; p++) if (v[p] >= Q && v[p] >= .42 * top) ps.push(p); const s0 = Math.min(F - 1, f + 2), s1 = Math.min(F - 1, f + 5, k + 1 < at.length ? at[k + 1] - 1 : F); let again = false;
    // struck again while ringing: the pitches that go on sounding are the ones that were struck
    if (!ps.length && s1 >= s0) { const w = []; for (let p = 0; p < NP; p++) { let m = 0; for (let i = s0; i <= s1; i++) m += snd[i * NP + p]; w.push(m / (s1 - s0 + 1)); } const m = Math.max(...w); if (m > 115) { for (let p = 0; p < NP; p++) if (w[p] > .6 * m && w[p] > 95 && v[p] > 12) ps.push(p); if (!ps.length) ps.push(w.indexOf(m)); again = true; } }
    const h = (c) => { let m = 0; for (let i = Math.max(0, f - 1); i <= Math.min(F - 1, f + 1); i++) m = Math.max(m, H[i * 3 + c]); return m / 255; };
    // parabola through the peak, then the attack itself where there is one
    const cur = att(f) >= S ? att : bst, y0 = cur(f - 1), y1 = cur(f), y2 = cur(f + 1), den = y0 - 2 * y1 + y2, t0 = (f + (den < 0 ? Math.max(-.5, Math.min(.5, .5 * (y0 - y2) / den)) : 0)) / FPS, r = refineOnset(fx, t0, G, .03, .026), slur = h(1), t = r.conf > .16 && Math.abs(r.t - t0) < .03 ? (r.conf > .45 || slur < .5 ? r.t : (r.t + t0) / 2) : t0;
    out.push({ t: Math.max(0, t), f, ps, v, end: t, conf: Math.max(att(f), top * (again ? 0 : .95)) / 255, str: 0, slur, mute: h(2), again });
  }
  // 3. how long each pitch sounds, and how hard the stroke was
  const amp = (t) => { const e = env.bands[1].a, h = env.bands[2].a, n = env.bands[1].n, i = Math.round(t * env.rate); let m = 0; for (let k = Math.max(0, i - 2); k < Math.min(n, i + 40); k += 6) { let s = 0; for (let j = k; j < Math.min(n, k + 12); j++) s += e[j] + .5 * h[j]; if (s > m) m = s; } return m / 12; };
  const nextOf = new Int32Array(NP).fill(-1); for (let k = out.length - 1; k >= 0; k--) {
    const n = out[k], ends = []; for (const p of n.ps) { const lim = nextOf[p] < 0 ? F : out[nextOf[p]].f; let bad = 0, i = Math.min(F - 1, n.f + 2), ref = 0; for (let j = i; j < Math.min(lim, i + 5); j++) ref = Math.max(ref, snd[j * NP + p]); const th = Math.min(92, ref * .45); for (; i < lim && bad < 5; i++) bad = snd[i * NP + p] < th ? bad + 1 : 0; ends.push((i - bad) / FPS); nextOf[p] = k; }
    ends.sort((a, b) => a - b); n.end = Math.max(n.t + .03, ends.length ? ends[ends.length >> 1] : n.t); n.str = amp(n.t); }
  const loud = percentile(Float32Array.from(out, n => n.str), .85) || 1; for (const n of out) { n.str = Math.min(1.5, n.str / loud); n.ps = n.ps.map(p => p + P0); }
  return tidy(out);
}
const G = [.35, .5, 1, 1, .7, .7];
/** Two moments that turned out to be the same attack become one. */
function tidy(l) { l.sort((a, b) => a.t - b.t); const o = []; for (const n of l) { const p = o.at(-1); if (p && n.t - p.t < .036) { if (n.conf > p.conf) { n.ps = [...new Set([...p.ps, ...n.ps])].sort((a, b) => a - b); n.end = Math.max(n.end, p.end); o[o.length - 1] = n; } else { p.ps = [...new Set([...p.ps, ...n.ps])].sort((a, b) => a - b); p.end = Math.max(p.end, n.end); } } else o.push(n); } return o; }
/** How strongly the ears felt a stroke near time t, 0..1, even if it was too faint to be called one. For repeats: "was there really nothing here?" */
export function hint(ear, t, r = 3) { const f = Math.round(t * FPS); let m = 0; for (let i = Math.max(0, f - r); i <= Math.min(ear.heads.n / 3 - 1, f + r); i++) { m = Math.max(m, ear.heads.a[i * 3]); for (let p = i * NP, e = p + NP; p < e; p++) if (ear.on.a[p] > m) m = ear.on.a[p]; } return m / 255; }
