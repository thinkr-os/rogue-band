import { hash } from '../core/rng.js';
import { D as LIMITS, PRIOR, metrical } from './arrange.js';
import { clampInt, lowerBound, movingMax, percentile } from './dsp.js';
import { describe, detectionCurve, loudGate, normaliseFlux, pickEvents, scoreDrums } from './events.js';
import { FeatureExtractor } from './features.js';
import { TPB } from './groove.js';
import { assignLanes, chordMask, laneOf, pitchMap, popc } from './lanes.js';
import { LiveBeat } from './live-beat.js';
import { BASS, DRUM, RIFF, VOX, annotate, findRolls, holdEnd } from './voices.js';

const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x, r4 = (x) => Math.round(x * 1e4) / 1e4;
const STEP = .1, WINDOW = 10, KEEP = 26, KNOWN = .24;       // seconds: decision cadence, detection context, curves kept, an attack needs this much after it to be described
const BLOCK = 512, BAR = 4 * TPB, MEMORY = 17 * BAR;                     // ticks remembered for "this bar was here before"

/**
 * Causal charter for live audio: push PCM as it arrives, drain what has become final. Shares the ears of the offline analysis and decides on a rolling
 * horizon: everything heard so far is planned, but only notes older than `latency` are given out, and those never change.
 *
 *   const c = new StreamingCharter({ difficulty: 'expert', sampleRate: 48000 }); c.push(mono); c.drain()
 *     → { notes, beats, phrases, energy: {hop, values}, cues, bpm, downbeat, upTo }
 */
export class StreamingCharter {
  /** latency: seconds between a sound being pushed and its note being final (1.2..2.5). Longer allows longer sustains. */
  constructor({ difficulty = 'medium', sampleRate = 48000, latency = 1.4, frets = 0 } = {}) {
    this.difficulty = LIMITS[difficulty] ? difficulty : 'medium'; this.X = frets ? { ...LIMITS[this.difficulty], n: frets } : LIMITS[this.difficulty]; this.latency = Math.min(2.5, Math.max(1.2, latency)); this.sr = sampleRate;
    this.fx = new FeatureExtractor({ sampleRate, seconds: KEEP + 75 }); this.beat = new LiveBeat(); this.base = 0; this.pushed = 0; this.block = new Float32Array(BLOCK); this.fill = 0; this.due = STEP; this.ticks = 0; this.level = 0; this.heard = 0;
    this.past = []; this.done = 0; this.refs = null; this.strRef = 0; this.seen = 0; this.out = blank(); this.last = null; this.busy = -1; this.run = 0; this.recent = []; this.pats = new Map(); this.hist = new Map(); this.patRef = 0; this.patBeat = -1; this.tri = 0;
    this.voice = RIFF; this.second = BASS; this.castAt = -1; this.streak = 0; this.map = {}; this.mapAt = 0; this.tones = []; this.mid = .5; this.wide = .3; this.avg = .5; this.chords = .12;
    this.db = []; this.low = []; this.high = []; this.eN = 0; this.e = .5; this.eRef = { hi: -30, lo: -56 }; this.cueAt = { drop: -99, break: -99, build: -99, hit: -99 }; this.phraseAt = -1; this.phraseEnd = -1; this.limit = 0;
  }
  /** Any chunk size; heard in fixed blocks, so the result does not depend on how the audio was cut. */
  push(pcm) { for (let i = 0; i < pcm.length;) { const n = Math.min(pcm.length - i, BLOCK - this.fill); this.block.set(pcm.subarray(i, i + n), this.fill); this.fill += n; i += n; if (this.fill === BLOCK) { this.fill = 0; this.#hear(this.block); } } }
  #hear(x) {
    const n = BLOCK; let s = 0; for (let k = 0; k < n; k++) s += x[k] * x[k]; const rms = Math.sqrt(s / n) || 0, dt = n / this.sr;
    // slow automatic level, so that a quiet tab and a loud one read the same
    this.level = Math.max(rms, this.level * Math.exp(-dt / 25)); if (rms > 1e-4) this.heard += dt; const want = this.level > 2e-4 ? Math.min(60, .24 / this.level) : 1; this.fx.gain += (want - this.fx.gain) * (this.heard < 1 ? .5 : 1 - Math.exp(-dt / (want < this.fx.gain ? .15 : 6)));
    this.fx.push(x); this.pushed += dt; while (this.pushed - this.base >= this.due) { this.#step(); this.due += STEP; }
  }
  /** Everything that became final since the last call. Times are seconds since the first pushed sample. */
  drain() { const o = this.out; this.out = blank(); return { ...o, bpm: this.beat.bpm, downbeat: this.beat.downbeat, upTo: r4(this.limit + this.base) }; }
  /** The stream moved on to another song: tempo, levels and patterns are learned anew. */
  newSong() { this.beat.reset(); this.seen = 0; this.pats.clear(); this.hist.clear(); this.tri = 0; this.map = {}; this.mapAt = 0; this.tones = []; this.phraseAt = -1; }
  /** End of the stream: makes the last notes final. */
  finish() { this.push(new Float32Array(Math.ceil((this.latency + .3) * this.sr))); }

  #step() {
    const { fx, beat } = this; this.ticks++; const F = fx.fluxRate, hi = fx.flux[0].n, now = hi / F; if (now < .6) return; const limit = Math.max(0, now - (this.latency - STEP - .07));
    // 1. hear: detect attacks that are not final yet
    const lo = Math.max(0, hi - Math.round(WINDOW * F)), t0 = lo / F, { x } = normaliseFlux(fx, lo, hi), D = detectionCurve(x), fresh = pickEvents(fx, x, D, loudGate(fx), { lo, from: Math.round((this.done - .02) * F) });
    const lastPast = this.past.at(-1)?.t ?? -1, ev = fresh.filter(e => e.t > lastPast + .036 && e.t > this.done - .02 && e.t < now - KNOWN); for (let i = 0; i < ev.length; i++) describe(fx, ev[i], ev[i + 1]?.t ?? 1e9);
    const near = this.past.slice(lowerBound(this.past, now - 8, e => e.t)), all = [...near, ...ev];
    if (!this.refs || this.ticks % 5 === 0) { if (all.length > 1) { const p = [0, 1, 2].map(b => Math.max(1e-5, percentile(Float32Array.from(all, e => e.amp[b]), .93))), s = percentile(Float32Array.from(all, e => e.raw ?? e.str), .85) || 1, k = Math.max(.2, 1 / ++this.seen); this.refs = p.map((v, b) => (this.refs?.[b] ?? v) * (1 - k) + v * k); this.strRef = (this.strRef || s) * (1 - k) + s * k; } }
    this.#energy(now - .25); if (!this.refs) { this.limit = this.done = limit; return; }
    for (const e of ev) { e.raw = e.str; e.str = Math.min(1.5, e.str / this.strRef); } scoreDrums(ev, this.refs);
    // 2. count
    if (this.ticks % 5 === 0) { const tev = [...this.past, ...ev].map(e => ({ t: e.t, str: e.str, kick: e.kick, snare: e.snare, hat: e.hat, bass: e.bass, g: e.g, w: e.str * (.3 + .7 * e.conf) * (.6 + .5 * Math.max(e.kick, e.snare) + .15 * e.hat) })); beat.listen(now, D, t0, tev, fx, F); }
    beat.advance(limit, now); if (beat.fresh.length) { for (const t of beat.fresh) this.out.beats.push(r4(t + this.base)); beat.fresh.length = 0; }
    // 3. arrange and commit
    if (all.length) annotate(fx, all, null, null, 1); this.#arrange(ev, all, now, limit);
    let k = 0; while (k < ev.length && ev[k].t <= limit) { const e = ev[k++], g = beat.locate(e.t); e.abs = g ? this.#tick(e, g) : null; this.past.push(e); if (e.abs != null) this.hist.set(e.abs, Math.max(this.hist.get(e.abs) || 0, e.W)); }
    this.done = this.limit = limit; const old = lowerBound(this.past, now - 22, e => e.t); if (old > 40) this.past.splice(0, old);
    if (now > KEEP + 40) this.#rebase(fx.trim(KEEP));
  }
  /** Forgets old curves; every remembered time moves with them. */
  #rebase(d) {
    if (!d) return; this.base += d; this.due -= d; this.done -= d; this.limit -= d; this.busy -= d; this.mapAt -= d; this.phraseEnd -= d; for (const e of this.past) e.t -= d; this.recent = this.recent.map(t => t - d); if (this.last) this.last.t -= d; for (const k in this.cueAt) this.cueAt[k] -= d; this.beat.shift(d);
    const old = (this.beat.first + this.beat.beats.length) * TPB - MEMORY; for (const m of [this.pats, this.hist]) for (const k of m.keys()) if (k < old) m.delete(k);
  }

  /** Nearest 16th, or triplet once the song has shown that it swings that way. */
  #tick(e, g) { const s = Math.round(g.f * 4) * 6, t = Math.round(g.f * 3) * 8, ds = Math.abs(g.f - s / TPB) * g.len, dt = Math.abs(g.f - t / TPB) * g.len, tri = t % TPB && this.tri > .15 && dt < ds - .006; e.dev = tri ? dt : ds; e.on = e.dev < .02 ? 1 : e.dev < .035 ? .6 : 0; e.ideal = g.t + (tri ? t : s) / TPB * g.len; return g.tick0 + (tri ? t : s); }

  /** Which part is being played: re-decided every two bars, with a preference for staying and for handing over after eight. */
  #cast(all, now, k) {
    if (k < this.castAt) return; this.castAt = k + 8; const pr = PRIOR.verse, sc = [0, 0, 0, 0], len = Math.max(2, now - Math.max(0, now - 6)); let from = lowerBound(all, now - 6, e => e.t);
    for (let v = 0; v < 4; v++) { let c = 0, w = 0; for (let i = from; i < all.length; i++) { const x = all[i].w[v]; if (x < .33) continue; c++; w += Math.min(1, x); } const r = c / len; sc[v] = c ? w / c * (r < 1.4 ? .35 + .65 * r / 1.4 : 1) * pr[v] : 0; }
    const o = [0, 1, 2, 3].sort((a, b) => sc[b] - sc[a]); let p = sc[o[0]] > sc[this.voice] * 1.25 + .02 ? o[0] : this.voice; if (p === this.voice && this.streak >= 32) { const alt = o.find(v => v !== p); if (sc[alt] > .72 * sc[p]) p = alt; } this.streak = p === this.voice ? this.streak + 8 : 8; this.voice = p; this.second = o.find(v => v !== p);
  }
  /** How many bars back did the last beats sound the same? Their frets are then used again. */
  #recall(k) {
    if (k === this.patBeat) return; this.patBeat = k; const end = k * TPB, from = end - BAR; let best = 0, bv = .72;
    for (const bars of [1, 2, 4, 8, 16]) { const o = bars * BAR; let ab = 0, aa = 1e-6, bb = 1e-6; for (let t = from; t < end; t += 2) { const a = this.#mem(t), b = this.#mem(t - o); ab += a * b; aa += a * a; bb += b * b; } if (aa < .5 || bb < .5) continue; const s = ab / Math.sqrt(aa * bb) + (bars === this.patRef ? .06 : 0) - (bars === 1 ? .03 : 0); if (s > bv) { bv = s; best = bars; } } this.patRef = best;
  }
  #mem(t) { const h = this.hist; return Math.max(h.get(t) || 0, h.get(t + 1) || 0, .5 * (h.get(t + 2) || 0), .5 * (h.get(t - 1) || 0)); }

  #arrange(ev, all, now, limit) {
    if (!ev.length) return; const { X, beat, fx } = this, d = this.difficulty, expert = d === 'expert', here = beat.locate(limit), conf = beat.locked ? 1 : .2, len = here?.len || .6; if (here) { this.#cast(all, now, here.k); this.#recall(here.k); } this.#learnMap(all, now);
    const p = this.voice, q = this.second, gap = Math.max(X.gap, X.gapB * len) - .004, back = this.patRef * BAR;
    for (const e of ev) {
      const w = e.w, g = beat.locate(e.t); let o = 0, sum = 0; for (let v = 0; v < 4; v++) if (v !== p) { o = Math.max(o, w[v] * (v === q ? .7 : .58)); sum += Math.min(1, w[v]); } const k = g ? this.#tick(e, g) : 0; if (!g) e.on = .5;
      e.W = (Math.max(w[p], o) + .13 * sum) * (.72 + .28 * (beat.locked ? e.on : .7)); e.v = w[p] >= o * .8 ? p : w.indexOf(Math.max(...w)); e.k = k; e.bar = g ? g.bar * TPB + (k - g.tick0) : 0;
      const hv = e.v === DRUM ? (w[RIFF] > .4 ? RIFF : w[BASS] > .6 ? BASS : -1) : e.v; e.hold = e.W > .3 && hv >= 0 ? holdEnd(fx, e, hv, now - .1) - e.t : 0; e.under = 0; e.ref = back && g ? this.#pattern(k - back) : null;
      if (g && k % TPB) { const f = g.f, off3 = Math.min(Math.abs(f - 1 / 3), Math.abs(f - 2 / 3)) * g.len, off4 = Math.min(Math.abs(f - .25), Math.abs(f - .5), Math.abs(f - .75)) * g.len; if (e.t <= limit) this.tri = clamp01(this.tri + (Math.min(1, off4 / .03) - Math.min(1, off3 / .03)) * .035 * Math.min(1, e.W)); }
    }
    for (const e of ev) if (e.hold > .36 && e.W > .5) for (const o of ev) if (o.t > e.t + .05 && o.t < e.t + Math.min(e.hold, 2 * len) - .06 && o.W < 1.1 * e.W && (o.v !== e.v || o.W < .6 * e.W)) o.under = Math.max(o.under, Math.min(1, e.W));
    // 2. plan the whole horizon greedily, best first, under the spacing and density limits
    const peak = percentile(Float32Array.from(all, e => e.W ?? 0), .9) || .8, mw = { expert: .1, hard: .38, medium: .8, easy: 1.25, beginner: 1.6 }[d] * conf, floor = expert ? Math.min(.36, .42 * peak) : .2, rate = X.lo + (X.hi - X.lo) * this.e;
    const rolls = d === 'beginner' || !beat.locked ? [] : findRolls(all, { bpm: beat.bpm }).filter(r => r.t > Math.max(this.busy, this.done - .02) && r.end - r.t > (d === 'easy' ? .6 : .26)); const inRoll = (t) => rolls.some(r => t > r.t - .02 && t < r.end + .02);
    const score = (e) => (e.W - .6 * e.under) / peak + (e.hold > .36 ? .14 : 0) + mw * metrical(e.bar) + (X.grid > 1 && e.k % X.grid ? (e.k % 8 === 0 && d !== 'beginner' ? -.12 : -1.2) * conf : 0) + (back ? (e.ref ? .3 : -.12) : 0);
    const c = ev.filter(e => e.t > this.busy && e.W - (expert ? .42 : .15) * e.under >= floor && !inRoll(e.t)).map(e => [score(e), e]).sort((a, b) => b[0] - a[0]), plan = []; const lastT = this.last?.t ?? -9; while (this.recent.length && this.recent[0] < limit - 4) this.recent.shift();
    const hole = limit - Math.max(lastT + (this.last?.dur || 0), 0) > X.hole * .6; let room = Math.max(1, Math.round(rate * (now - limit + 4) * 1.05) - this.recent.length);
    for (const [v, e] of c) { if (!room) break; if (!expert && v < (hole ? 0 : .18)) continue; if (e.t - lastT < gap || plan.some(o => Math.abs(o.t - e.t) < gap)) continue; plan.push(e); room--; } plan.sort((a, b) => a.t - b.t);
    // 3. give out what is old enough
    const due = [...plan.filter(e => e.t <= limit).map(e => ({ t: e.t, e })), ...rolls.filter(r => r.t <= limit).map(r => ({ t: r.t, r }))].sort((a, b) => a.t - b.t);
    for (const n of due) { if (n.t <= this.busy || (this.last && n.t - this.last.t < gap)) continue; if (n.r) this.#roll(n.r); else { const i = plan.indexOf(n.e); this.#note(n.e, plan.slice(i, i + 6), plan[i - 1], now, len, gap); } }
  }
  #pattern(k) { for (const j of [0, 1, -1, 2, -2]) { const p = this.pats.get(k + j); if (p) return p; } return null; }
  /** Pitch-to-neck map of the last seconds. Slow to change, so that a riff keeps its frets. */
  #learnMap(all, now) {
    if (now < this.mapAt) return; this.mapAt = now + (this.tones.length < 24 ? 1.5 : 5); const src = this.tones.length > 9 ? this.tones : [...this.past, ...all.filter(e => !this.past.includes(e))].filter(e => e.w?.length); for (const low of [0, 1]) { const l = src.filter(e => (low ? e.bpitch && e.w[BASS] > .35 : e.pitch && e.tonal > .2)); const m = l.length > 4 ? pitchMap(l.map(e => low ? Math.round(e.bpitch) : e.pitch), l.map(e => low ? e.w[BASS] : e.tonal)) : null; if (m || !this.map[low]) this.map[low] = m; }
  }
  #height(e) {
    const low = e.v === BASS || (e.v === DRUM && (e.tonal < .3 || !e.pitch) && e.ring > .5 && e.bass > .5), p = low ? Math.round(e.bpitch) : e.v === DRUM && e.tonal < .3 ? 0 : e.pitch, f = p && this.map[low ? 1 : 0]; e.p = f ? p : 0; e.wx = f ? (e.v === DRUM ? 1.3 : 2.2) : 1;
    // centre and stretch the part over the neck: a riff on two high notes should still use the hand
    return f ? clamp01(.5 + (f(p) - this.mid) * Math.min(1.5, .3 / this.wide)) : e.v === DRUM || e.kick > .75 || e.snare > .6 ? (e.snare >= e.kick * .8 ? .7 : e.kick > .3 ? .18 : .85) : .2 + .6 * clamp01(e.W);
  }
  /** Height plus balance: the hand drifts back when it has been at one end for long, and with few notes the contour also walks with the bar. */
  #place(e) { const h = this.#height(e), few = this.X.n < 4 ? .45 : this.X.n < 5 ? .2 : 0, walk = [.1, .65, .3, 1][Math.floor(e.bar / TPB) & 3], x = h * (1 - few) + walk * few; return clamp01(.5 + (x - .5) * [0, 0, 0, 1.9, 1.5, 1.35][this.X.n] + (.46 - this.avg) * .6); }
  #note(e, ahead, before, now, len, gap) {
    const { X, last, difficulty: d } = this, nL = X.n, expert = d === 'expert', next = ahead[1], g0 = last ? e.t - last.t : 9, g1 = next ? next.t - e.t : 9, close = g0 < .17;
    // frets: what was played when this bar was last heard, else the contour with the coming notes in view
    let lane, mask = 0; const ref = e.ref, prev = last ? Math.max(0, laneOf(last.lanes)) : -1;
    this.tones.push(e); if (this.tones.length > 60) this.tones.shift(); if (ref && !(close && Math.abs(ref.lane - prev) > 2)) { lane = ref.lane; e.p = ref.p; } else lane = assignLanes(ahead.map(a => ({ x: this.#place(a) * (nL - 1), wx: a.wx * 16 / ((nL - 1) * (nL - 1)) * .55, p: a.p, t: a.t })), nL, last && last.t > e.t - 2 ? { lane: Math.max(0, prev), t: last.t, p: last.p } : null)[0];
    if (last && last.kind !== 3 && last.lanes === 1 << lane && g0 < .45) { if (++this.run >= (e.p && e.p === last.p ? 5 : 3)) { lane += lane < nL - 1 && (lane === 0 || hash(Math.round(e.t * 10)) & 1) ? 1 : -1; this.run = 0; } } else this.run = 0;
    if (close && last && last.lanes > 0 && Math.abs(lane - prev) > 2) lane = prev + (lane > prev ? 2 : -2); lane = clampInt(lane, 0, nL - 1); mask = 1 << lane;
    // accents become chords, at a steady share
    const accent = e.str * .7 + .5 * Math.max(e.kick, e.snare) + (e.v !== DRUM ? .25 : 0) + .35 * metrical(e.bar) + .2 * Math.min(1, g1); let chord = false;
    if (X.chord && Math.min(g0, g1) >= .15 && (d !== 'medium' || metrical(e.bar) > .7) && accent > (ref?.chord ? 1.05 : 1.72 - .25 * this.e + (this.chords - .15) * 4)) { mask = chordMask(lane, 2, e.p ? e.p % 12 : 0, nL); chord = true; } this.chords += ((chord ? 1 : 0) - this.chords) * .04;
    this.avg += (lane / (nL - 1) - this.avg) * .05; const n = { t: e.t, dur: 0, lanes: mask, kind: 0, p: e.p }, off = e.ideal - e.t; if (this.beat.locked && Math.abs(off) < .014) n.t += off * .5;
    // sustains: as long as the sound is known to ring and the next planned note allows
    const lift = Math.max(.085, Math.min(.16, len * .22)), room = Math.min(next ? next.t - e.t - lift : 9, now - .12 - e.t); if (e.hold >= X.sus * (e.v === DRUM ? 1.35 : 1) && room >= X.sus) { const u = len / 4; let q = Math.min(e.hold, room); const r = Math.round(q / u) * u; if (r <= room && Math.abs(r - q) < .08) q = r; n.dur = q; }
    if (last && last.kind !== 3 && (d === 'hard' || expert) && g0 < Math.min(.205, Math.max(.125, len * .36)) && popc(mask) === 1 && mask !== last.lanes && !(mask & last.lanes) && !(e.v === DRUM && Math.max(e.kick, e.snare) > .8 && g0 > .11)) n.kind = 1;
    if (e.k && this.tones.length > 14) this.pats.set(e.k, { lane, p: e.p, chord });
    if (e.p) { const f = this.map[e.p === Math.round(e.bpitch) ? 1 : 0]?.(e.p); if (f != null) { this.mid += (f - this.mid) * .05; this.wide += (Math.max(.12, Math.abs(f - this.mid) * 1.25) - this.wide) * .05; } } this.#give(n);
  }
  #roll(r) { const nL = this.X.n, a = this.last ? Math.max(0, laneOf(this.last.lanes)) : 1; this.#give({ t: r.t, dur: r.end - r.t, lanes: 1 << (this.last && r.t - this.last.t < .4 ? a : clampInt(a + 1, 1, nL - 2)), kind: 3, p: 0 }); }
  #give(n) {
    const b = this.base; this.last = n; this.busy = n.t + (n.dur ? n.dur + (n.kind === 3 ? .03 : .06) : 0); this.recent.push(n.t); this.out.notes.push({ t: r4(n.t + b), dur: r4(n.dur), lanes: n.lanes, kind: n.kind }); this.#phrase(n);
  }
  /** Star phrases: about every 25 s, one or two bars from a strong beat on, announced together with their first note. */
  #phrase(n) {
    const g = this.beat.locate(n.t); if (!g) return; if (this.phraseAt < 0) this.phraseAt = g.k + Math.round(12 / g.len); if (g.k < this.phraseAt || n.t < this.phraseEnd) return; const late = g.k > this.phraseAt + 12; if (!late && (g.bar !== 0 || g.f > .3)) return; if (this.recent.filter(t => t > n.t - 4).length < Math.min(5, this.X.lo * 2.4) || this.e < .25) return;
    const beats = (g.len * 4 > 2.4 ? 4 : 8) - (late ? g.bar : 0), end = g.t + Math.max(3, beats) * g.len - .04; this.out.phrases.push({ t: r4(n.t - .03 + this.base), end: r4(end + this.base) }); this.phraseEnd = end; this.phraseAt = g.k + Math.round(25 / g.len);
  }

  /** Continues the 10 Hz intensity curve up to `limit` and looks for drops, breaks and builds in it. */
  #energy(limit) {
    const { fx } = this, R = fx.specRate, B = fx.nBands, sp = fx.spec.a, nS = fx.loud.n, nl = fx.bandHz.findIndex(h => h > 120), nh = fx.bandHz.findIndex(h => h > 4500), w = Math.round(R * .2);
    while ((this.eN + 1) * .1 - this.base <= limit) {
      const c = Math.round(((this.eN + .5) * .1 - this.base) * R); let s = 0, k = 0, lo = 0, hi = 0; for (let f = Math.max(0, c - w); f <= Math.min(nS - 1, c + w); f++) { s += fx.loud.a[f] ** 2; k++; } const f0 = clampInt(c - 5, 0, nS - 1), f1 = Math.min(nS, f0 + 10); for (let f = f0; f < f1; f++) { for (let b = 0; b < nl; b++) lo += sp[f * B + b]; for (let b = nh; b < B; b++) hi += sp[f * B + b]; } const m = Math.max(1, f1 - f0);
      this.db.push(10 * Math.log10((k ? s / k : 0) / (fx.gain * fx.gain) + 1e-9)); this.low.push(lo / m / Math.max(1, nl)); this.high.push(hi / m / Math.max(1, B - nh)); for (const a of [this.db, this.low, this.high]) if (a.length > 900) a.splice(0, 300); this.eN++;
      if (this.eN % 5 === 0 || this.db.length < 30) { const v = Float32Array.from(this.db.slice(-600)), h = percentile(v, .95); this.eRef = { hi: Math.max(h, -62), lo: Math.max(percentile(v, .08), h - 26) }; }
      const span = Math.max(9, this.eRef.hi - this.eRef.lo), x = Math.pow(clamp01((this.db.at(-1) - this.eRef.hi + span) / span), 1.25); this.e += (x - this.e) * .12; this.out.energy.values.push(Math.round(x * 1000) / 1000); this.#cues();
    }
  }
  /** Looks 1 s back from the newest value, so a change is judged by what came after it. */
  #cues() {
    const n = this.db.length, at = this.eN * .1 - this.base - 1; if (n < 45 || at < 4 || !this.beat.locked) return; const m = (a, i, j) => { let s = 0; for (let k = n + i; k < n + j; k++) s += a[k]; return s / (j - i); }, dl = m(this.db, -10, 0) - m(this.db, -32, -12), lw = m(this.low, -10, 0) - m(this.low, -32, -12), hi = this.eRef.hi, cue = (type, t, strength) => { this.cueAt[type] = t; this.out.cues.push({ t: r4(t + this.base), type, strength: Math.round(clamp01(strength) * 100) / 100 }); };
    if (lw > 26 && dl > 2.5 && m(this.db, -10, 0) > hi - 5 && at - this.cueAt.drop > 14) return cue('drop', this.#hit(at), .45 + lw / 160 + dl / 30);
    if ((dl < -7 || (dl < -3.5 && lw < -40)) && m(this.db, -32, -12) > hi - 7 && at - this.cueAt.break > 10) return cue('break', at, .4 - dl / 30);
    // build: no low end, highs and level climbing for four seconds
    if (n > 80 && at - this.cueAt.build > 20 && at - this.cueAt.drop > 8) { const l = percentile(Float32Array.from(this.low.slice(-400)), .7); if (m(this.low, -40, 0) < l - 30 && m(this.high, -15, 0) - m(this.high, -50, -35) > 14 && m(this.db, -15, 0) - m(this.db, -50, -35) > 2) cue('build', at, .7); }
  }
  /** The strongest attack around t. */
  #hit(t) { let b = null; for (const e of this.past) if (Math.abs(e.t - t) < .35 && (!b || e.str + e.kick > b.str + b.kick)) b = e; return b ? b.t : t; }
}
const blank = () => ({ notes: [], beats: [], phrases: [], energy: { hop: .1, values: [] }, cues: [] });
