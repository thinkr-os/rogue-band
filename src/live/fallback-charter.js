import { Features, FM, HOP_S } from './fallback-features.js';
import { BeatTracker } from './fallback-beats.js';
import { clamp } from '../core/math.js';
/**
 * Small self-contained causal charter with the same API as the analysis module's StreamingCharter. It takes over when that one
 * is missing or throws. Everything is decided within LATENCY seconds of hearing it and never changes afterwards.
 *
 *   const c = new FallbackCharter({ difficulty: 'medium', sampleRate: 48000 }); c.push(mono); c.drain() → {notes, beats, phrases, energy, cues, upTo}
 */
export const LATENCY = 1.15;
const LEVEL = {   // nps: notes per second in a loud passage. grid: weights of beat, 8th, 16th, off-grid. gap: smallest spacing in beats / seconds
  beginner: { nps: 1.0, gap: .92, sec: .5, lanes: 3, chord: 0, grid: [1, .15, 0, 0], roll: false, hopo: 0 },
  easy: { nps: 1.6, gap: .46, sec: .34, lanes: 3, chord: .05, grid: [1, .55, .1, 0], roll: false, hopo: 0 },
  medium: { nps: 2.7, gap: .46, sec: .23, lanes: 4, chord: .13, grid: [1, .85, .4, .2], roll: true, hopo: 0 },
  hard: { nps: 4.2, gap: .23, sec: .125, lanes: 5, chord: .17, grid: [1, .92, .7, .45], roll: true, hopo: .3 },
  expert: { nps: 6.4, gap: .2, sec: .085, lanes: 5, chord: .2, grid: [1, .97, .88, .7], roll: true, hopo: .3 },
};
const SUSTAIN_MAX = LATENCY - .12;

export class FallbackCharter {
  constructor({ difficulty = 'medium', sampleRate = 48000, frets = 0 } = {}) {
    this.cfg = { ...(LEVEL[difficulty] || LEVEL.medium) }; if (frets) this.cfg.lanes = frets; this.difficulty = difficulty;
    this.f = new Features(sampleRate); this.b = new BeatTracker(this.f); this.onsets = []; this.hats = []; this.ranks = []; this.heights = [];
    this.out = { notes: [], phrases: [], energy: [], cues: [] }; this.last = null; this.thr = .45; this.recent = []; this.busyUntil = -1; this.bar = new Map(); this.repeat = 0;
    this.energyAt = 0; this.refDb = -60; this.e1 = 0; this.phraseAt = 24; this.lastDrop = -99; this.lastBreak = -99; this.buildFrom = -1; this.downVotes = new Float32Array(4); this.beatSeen = 0; this.past = [];
  }
  push(pcm) { this.f.push(pcm, (n) => this.#frame(n)); }
  /** Everything finished since the last call. `energy` is a list of values continuing the 0.1 s curve. */
  drain() {
    const o = this.out, r = { notes: o.notes, beats: this.b.fresh, phrases: o.phrases, energy: { hop: .1, values: o.energy }, cues: o.cues, upTo: Math.max(0, this.f.time(this.f.n) - LATENCY), bpm: this.b.bpm, downbeat: this.downbeat };
    this.out = { notes: [], phrases: [], energy: [], cues: [] }; this.b.fresh = []; this.beatSeen = 0; return r;
  }
  /** The stream moved on to another song. */
  newSong() { this.b.reset(); this.bar.clear(); this.downVotes.fill(0); this.bMax *= .5; this.thr = .45; }
  get downbeat() { let m = 0; for (let i = 1; i < 4; i++) if (this.downVotes[i] > this.downVotes[m]) m = i; return m; }

  #frame(n) {
    if (n < 6) return;
    this.b.frame(n); this.#pick(n - 5); this.#anchorBeats(); this.#hat(n - 2); this.#energy(n);
    const lim = this.f.time(n) - LATENCY; while (this.onsets.length && this.onsets[0].t <= lim) { const o = this.onsets.shift(); this.past.push(o); if (this.past.length > 24) this.past.shift(); this.#decide(o); }
  }
  #pick(m) {
    const f = this.f, v = f.odf[m & FM]; if (v < .05) return;
    for (let k = -4; k <= 4; k++) { const o = f.odf[(m + k) & FM]; if (o > v || (o === v && k < 0)) return; }
    if (v < f.mean(f.odf, m - 26, m + 5) * 1.3 + f.odfMean * .55) return;
    const i = m & FM, low = f.low[i], mid = f.mid[i], high = f.high[i], lowDom = low > mid * 1.2 && low > high; const t = f.refine(f.time(m), lowDom ? 0 : high > mid * 1.6 ? 2 : 1);
    const p = this.onsets.at(-1); if (p && t - p.t < .045) { if (v <= p.v) return; this.onsets.pop(); }
    this.ranks.push(v); if (this.ranks.length > 72) this.ranks.shift(); let r = 0; for (const x of this.ranks) if (x < v) r++;
    let h = 0, hs = 0; for (let k = -1; k <= 1; k++) { h += f.height[(m + k) & FM] * f.odf[(m + k) & FM]; hs += f.odf[(m + k) & FM]; }
    this.onsets.push({ t, m, v, low, mid, high, rank: r / Math.max(1, this.ranks.length - 1), h: h / hs, lowDom });
    const g = this.b.locate(t); if (g && (g.phase < .1 || g.phase > .9)) { const j = (g.i + (g.phase > .5 ? 1 : 0)) & 3; for (let q = 0; q < 4; q++) this.downVotes[q] *= .985; this.downVotes[j] += low + v * .3; }
  }
  #hat(m) { const f = this.f, a = f.high, v = a[m & FM]; if (v > .12 && v >= a[(m - 1) & FM] && v > a[(m + 1) & FM] && v > f.mean(a, m - 24, m + 2) * 1.05) { const l = this.hats.at(-1); if (l && m - l.m < 3) { if (v > l.v) { l.m = m; l.v = v; } } else { this.hats.push({ m, v }); if (this.hats.length > 90) this.hats.shift(); } } }

  /** A beat that has an attack right next to it sits exactly on that attack. */
  #anchorBeats() {
    for (; this.beatSeen < this.b.fresh.length; this.beatSeen++) {
      const t = this.b.fresh[this.beatSeen]; let best = .036, at = t; for (const list of [this.past, this.onsets]) for (const o of list) { const d = Math.abs(o.t - t); if (d < best) { best = d; at = o.t; } }
      const v = +(at === t ? t - .006 : t * .25 + at * .75).toFixed(4), i = this.b.beats.lastIndexOf(t); this.b.fresh[this.beatSeen] = v; if (i >= 0) this.b.beats[i] = v;
    }
  }

  /** Length of a regular run of very fast hi-hat or snare hits starting at frame m, else 0. */
  #roll(m) {
    const h = this.hats; let i = h.findIndex(x => x.m >= m - 2); if (i < 0 || h[i].m > m + 3) return 0; let k = i, step = 0;
    while (k + 1 < h.length) { const d = h[k + 1].m - h[k].m; if (d > 9.2) break; if (step && Math.abs(d - step) > 1.6 + step * .15) break; step = step ? step * .7 + d * .3 : d; k++; }
    return k - i >= 5 ? (h[k].m - h[i].m + step * .5) * HOP_S : 0;
  }

  #decide(o) {
    const c = this.cfg, f = this.f, g = this.b.locate(o.t), last = this.last, beat = g?.len || .5; if (o.t < this.busyUntil) return;
    if (c.roll && beat > .3) { const d = this.#roll(o.m); if (d > .33 && (!last || o.t - last.t > c.sec)) { this.busyUntil = o.t + d + .08; return this.#emit({ t: o.t, dur: +Math.min(d, 1.05).toFixed(3), lanes: 1 << this.#lane(o, g, true), kind: 3 }, o); } }
    let w = .55, dev = 0; if (g) { const q = g.phase * 4, j = Math.round(q); dev = (j - q) * .25 * g.len; const cls = j % 4 === 0 ? 0 : j % 4 === 2 ? 1 : 2, on = Math.abs(dev) < .032 ? 1 : 0; w = (on ? c.grid[cls] : c.grid[3]) * this.b.conf + .6 * (1 - this.b.conf); }
    const sal = (x, ww) => .58 * x.rank + .42 * ww + .08 * Math.min(1, x.low), s = sal(o, w), gap = Math.max(c.sec, c.gap * beat);
    // density follows the music: a controller nudges the threshold towards the target rate for the current intensity
    while (this.recent.length && this.recent[0] < o.t - 6) this.recent.shift(); const span = clamp(o.t, 2, 6), want = c.nps * (.45 + .75 * this.e1), rate = this.recent.length / span; this.thr = clamp(this.thr + (rate - want) / c.nps * .03, .22, .8);
    if (s < this.thr || (last && o.t - last.t < gap * .93)) return;
    for (const x of this.onsets) { if (x.t - o.t > gap * .9) break; const gx = this.b.locate(x.t); let wx = w; if (gx) { const q = Math.round(gx.phase * 4) % 4; wx = c.grid[q === 0 ? 0 : q === 2 ? 1 : 2] * this.b.conf + .6 * (1 - this.b.conf); } if (sal(x, wx) > s + .1) return; }
    const lane = this.#lane(o, g), n = { t: o.t, dur: this.#sustain(o, beat), lanes: 1 << lane, kind: 0 };
    if (g && Math.abs(dev) < .02) n.t += dev * .35 * this.b.conf;
    if (c.chord && o.rank > 1 - c.chord * 1.4 && w > .7 && (!last || o.t - last.t > gap * 1.6)) { const step = o.mid > o.low ? 2 : 1, k = lane + step < c.lanes ? lane + step : lane - step; if (k >= 0) n.lanes |= 1 << k; }
    if (c.hopo && last && last.kind !== 3 && o.t - last.t < Math.min(.2, c.hopo * beat) && last.lanes !== n.lanes && !(n.lanes & (n.lanes - 1)) && !(last.lanes & (last.lanes - 1))) n.kind = 1;
    this.#emit(n, o);
  }
  #emit(n, o) {
    const p = this.last; if (p && p.kind !== 3 && p.dur && p.t + p.dur > n.t - .06) { p.dur = n.t - p.t - .06; if (p.dur < .2) p.dur = 0; }
    n.t = +n.t.toFixed(4); this.last = n; this.recent.push(n.t); this.out.notes.push(n);
    const g = this.b.locate(n.t); if (g && g.i >= this.phraseAt && this.recent.length > 3) { const end = g.start + 8 * g.len - .03; this.out.phrases.push({ t: +(n.t - .03).toFixed(3), end: +end.toFixed(3) }); this.phraseAt = g.i + 32; }
  }
  /** Lane from register: where this attack sits among recent ones, following the contour, repeating last bar's shape when the bar repeats. */
  #lane(o, g, low = false) {
    const c = this.cfg, hs = this.heights; hs.push(o.h); if (hs.length > 28) hs.shift(); let below = 0; for (const x of hs) if (x < o.h - .02) below++;
    let lane = clamp(Math.floor((hs.length < 5 ? (o.h - 6) / 5 : below / (hs.length - 1 || 1)) * c.lanes * .999), 0, c.lanes - 1); const p = this.lastLane;
    const key = g ? (((g.i - this.downbeat) & 3) * 4 + Math.round(g.phase * 4)) & 15 : -1, mem = this.bar.get(key);
    if (mem && Math.abs(mem.h - o.h) < .28 && o.t - mem.t < g.len * 9) lane = mem.lane;
    else if (p && o.t - p.t < 1.2) { const d = o.h - p.h; if (Math.abs(d) < .1) lane = this.repeat < 3 ? p.lane : clamp(p.lane + (p.lane >= c.lanes - 1 ? -1 : 1), 0, c.lanes - 1); else if (lane === p.lane) lane = clamp(p.lane + Math.sign(d), 0, c.lanes - 1); }
    this.repeat = p && p.lane === lane ? this.repeat + 1 : 0; if (this.repeat > 5 && !low) { lane = lane ? lane - 1 : 1; this.repeat = 0; }
    this.lastLane = { t: o.t, h: o.h, lane }; if (key >= 0) this.bar.set(key, { t: o.t, h: o.h, lane }); return lane;
  }
  #sustain(o, beat) {
    const f = this.f, pre = f.mean(f.tonal, o.m - 9, o.m - 2), at = f.mean(f.tonal, o.m + 3, o.m + 11); if (at < pre * 1.35 || at < 1e-5) return 0;
    const floor = pre + (at - pre) * .5; let k = o.m + 10, under = 0; const end = Math.min(f.n, o.m + Math.round(SUSTAIN_MAX / HOP_S)); for (; k < end; k++) { under = f.tonal[k & FM] < floor ? under + 1 : 0; if (under > 4) break; }
    const d = (k - under - o.m) * HOP_S; return d < Math.max(.3, beat * .7) ? 0 : +(Math.max(beat * .5, Math.round(d / (beat * .25)) * beat * .25) * .92).toFixed(3);
  }
  #energy(n) {
    const f = this.f, t = f.time(n); this.bl = (this.bl ?? 0) + (f.bass[n - 1 & FM] - (this.bl ?? 0)) * .06; this.bMax = Math.max(this.bl, (this.bMax ?? 0) * .9999, 1e-5); this.hl = (this.hl ?? 0) + (f.high[n - 1 & FM] + f.mid[n - 1 & FM] - (this.hl ?? 0)) * .01;
    while (this.energyAt * .1 + .05 < t - .15) {
      const c = f.frameAt(this.energyAt * .1 + .05), a = f.mean(f.loud, c - 9, c + 10), db = 20 * Math.log10(a + 1e-7); this.refDb = Math.max(db, this.refDb - .004); const v = clamp((db - this.refDb + 24) / 24) ** 1.4;
      this.e1 += (v - this.e1) * .12; this.out.energy.push(+(v * .5 + this.e1 * .5).toFixed(3)); this.energyAt++;
      this.#cues(this.energyAt * .1, c);
    }
  }
  #cues(t, c) {
    if (t < 7) return; const f = this.f, s = (sec) => Math.round(sec / HOP_S), now = f.mean(f.bass, c - s(.5), c), before = f.mean(f.bass, c - s(4), c - s(.6)), full = f.mean(f.loud, c - s(.5), c), fullB = f.mean(f.loud, c - s(4), c - s(.6)), hush = before < this.bMax * .3, gone = clamp((this.b.period * HOP_S || .5) * 3.2, 1, 1.9), hole = f.mean(f.bass, c - s(gone), c);
    if (now > before * 2.6 && now > this.bMax * .55 && full > fullB * 1.1 && t - this.lastDrop > 10) { const at = this.#attack(c); this.b.align(f.frameAt(at)); this.out.cues.push({ t: at, type: 'drop', strength: +clamp(.35 + now / (this.bMax * 1.6) * .5 + (this.buildFrom > 0 ? .2 : 0)).toFixed(2) }); this.lastDrop = t; this.buildFrom = -1; }
    else if (now < before * .3 && hole < f.mean(f.bass, c - s(gone + 4), c - s(gone)) * .22 && hole < this.bMax * .12 && t - this.lastBreak > 8 && t - this.lastDrop > 4) { this.out.cues.push({ t: +(t - gone).toFixed(2), type: 'break', strength: +clamp(1 - full / (fullB + 1e-9), .3, 1).toFixed(2) }); this.lastBreak = t; }
    else if (hush && this.buildFrom < 0 && t - this.lastBreak > 3 && t - this.lastDrop > 8) { const a = f.mean(f.high, c - s(2), c), b = f.mean(f.high, c - s(5), c - s(3)), l2 = f.mean(f.loud, c - s(5), c - s(3)); if (a > b * 1.35 && full > l2 * 1.2) { this.out.cues.push({ t: +(t - 1).toFixed(2), type: 'build', strength: .7 }); this.buildFrom = t; } }
    if (this.buildFrom > 0 && t - this.buildFrom > 16) this.buildFrom = -1;
  }
  /** A drop lands on the first strong bass attack in the last second. */
  #attack(c) { const f = this.f; let best = 0, at = c; for (let k = c - Math.round(1 / HOP_S); k <= c; k++) { const v = f.low[k & FM]; if (v > best * 1.02) { best = v; at = k; } } return +f.refine(f.time(at), 0).toFixed(3); }
}
