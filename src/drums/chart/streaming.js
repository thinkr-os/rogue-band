import { StreamingCharter } from '../../analysis/streaming.js';
import { castParts, DIFFS, writeLevel } from './arrange.js';
import { markRolls } from './core.js';
import { DrumEars, tidy } from './ears.js';
import { LIMITS, stick } from './hands.js';
import { foldRolls, listen } from './listen.js';
import { vote } from './loops.js';

const BLOCK = 512, STEP = .2, BACK = 48, lane = (n) => 31 - Math.clz32(n.lanes), r4 = (x) => Math.round(x * 1e4) / 1e4;
const blank = () => ({ notes: [], beats: [], phrases: [], energy: { hop: .1, values: [] }, cues: [] });

/**
 * Drum charts for live audio. Same use and same answers as StreamingCharter (src/analysis/streaming.js), so src/live can run either:
 *
 *   const c = new StreamingDrums({ difficulty: 'expert', sampleRate: 48000 }); c.push(mono); c.drain()
 *     → { notes, beats, phrases, energy: {hop, values}, cues, bpm, downbeat, upTo }
 *
 * The beat, the energy and the cues come from a StreamingCharter inside, which also supplies the rhythm for passages without drums. The drum ears hear
 * a stroke .75 s after it sounded; the arranger plans everything heard so far over the last twelve bars, and gives out what is `latency` old.
 */
export class StreamingDrums {
  constructor({ difficulty = 'medium', sampleRate = 48000, latency = 1.5, plain = false } = {}) {
    this.difficulty = DIFFS.includes(difficulty) ? difficulty : 'medium'; this.tuneAt = DIFFS[Math.max(0, DIFFS.indexOf(this.difficulty) - 1)]; this.latency = Math.min(2.5, Math.max(1.3, latency)); this.sr = sampleRate;
    this.guide = new StreamingCharter({ difficulty: this.tuneAt, sampleRate, latency: Math.max(1.2, this.latency - .2) }); this.ears = new DrumEars({ sampleRate, keep: 40, plain });
    this.block = new Float32Array(BLOCK); this.fill = 0; this.now = 0; this.due = STEP; this.beats = []; this.first = 0; this.down = 0; this.hits = []; this.tune = []; this.cues = []; this.values = []; this.phrases = []; this.past = []; this.state = null; this.done = -1; this.limit = 0; this.since = 0; this.bpm = 0; this.out = blank();
  }
  /** Mono audio, any chunk size. */
  push(pcm) { for (let i = 0; i < pcm.length;) { const n = Math.min(pcm.length - i, BLOCK - this.fill); this.block.set(pcm.subarray(i, i + n), this.fill); this.fill += n; i += n; if (this.fill === BLOCK) { this.fill = 0; this.guide.push(this.block); this.ears.gain = this.guide.fx.gain; this.ears.push(this.block); this.now += BLOCK / this.sr; if (this.now >= this.due) { this.due += STEP; this.#step(); } } } }
  /** Everything that became final since the last call. Times are seconds since the first pushed sample. */
  drain() { const o = this.out; this.out = blank(); return { ...o, bpm: this.bpm, downbeat: this.down, upTo: r4(Math.max(0, this.limit)) }; }
  /** The stream moved on to another song. */
  newSong() { this.guide.newSong(); this.since = this.ears.upTo; }
  /** End of the stream: makes the last notes final. */
  finish() { this.push(new Float32Array(Math.ceil((this.latency + .3) * this.sr))); }

  #step() {
    const { guide, ears, out } = this, g = guide.drain(), heard = ears.upTo, limit = this.limit = this.now - (this.latency - STEP);
    this.beats.push(...g.beats); this.tune.push(...g.notes); this.cues.push(...g.cues); this.values.push(...g.energy.values); this.phrases.push(...g.phrases); this.bpm = g.bpm; this.down = g.downbeat; out.beats.push(...g.beats); out.phrases.push(...g.phrases); out.cues.push(...g.cues); out.energy.values.push(...g.energy.values); this.hits.push(...ears.drain());
    if (limit <= 0 || !this.beats.length) return; const notes = this.beats.length > 2 ? this.#arrange(heard, limit) : []; this.#fillPhrase(notes, limit);
    for (const n of notes) { this.past.push(n); out.notes.push(n); } this.done = limit;
    if (this.beats.length > 400) { this.beats.splice(0, 200); this.first += 200; } for (const l of [this.hits, this.tune, this.past, this.cues]) { let k = 0; while (k < l.length && l[k].t < limit - 60) k++; if (k > 200) l.splice(0, k); }
  }
  /** Writes the drum part for all that is known and returns what is old enough to be final. */
  #arrange(heard, limit) {
    const { beats, first, guide, difficulty } = this, L = { ...LIMITS[difficulty] }, ahead = guide.beat.beats.length ? guide.beat.ahead(6).map(t => t + guide.base) : [], cur = first + beats.length, free = !guide.beat.locked;
    // the window starts on a bar, four bars at a time, so that passages do not shift under the feet
    let i0 = cur - BACK; i0 -= (((i0 - this.down) % 16) + 16) % 16; i0 = Math.max(first, i0); while (i0 < cur - 8 && beats[i0 - first] < this.since - .1) i0++; const b = beats.slice(i0 - first); for (const t of ahead) if (t > b.at(-1) + .15) b.push(t); if (b.length < 4) return [];
    const fd = (((this.down - i0) % 4) + 4) % 4, downs = []; for (let i = fd; i < b.length; i += 4) downs.push(i); const tempo = { bpm: this.bpm || 92, beats: b, beatsPerBar: 4, firstDownbeat: fd, downbeats: downs, free }, end = b.at(-1), from = Math.max(this.done - .03, this.since, limit - STEP - .1);   // what became known too late (the beat needs some seconds to lock at the start) cannot be played any more
    const raw = tidy(this.hits.filter(h => h.t >= b[0] - .05 && h.t <= heard).map(h => ({ ...h }))), { hits, rolls } = foldRolls(raw); if (!hits.length && !this.tune.length) return []; const h = listen(hits, tempo, end); markRolls(h.moments, rolls);
    const song = { ...vote(h.moments, h.bars, h.time, free ? null : this.ears.ask, { from, upTo: heard }), bars: h.bars, triplet: h.triplet }, parts = castParts(song, { cues: this.cues, energy: { hop: .1, values: this.values }, live: heard, ears: true });
    const beat = (b.at(-1) - b[0]) / (b.length - 1), tick = (k) => { const i = Math.max(0, Math.min(b.length - 2, Math.floor(k / 24))); return b[i] + (k / 24 - i) * (b[i + 1] - b[i]); };
    const { notes } = writeLevel(song, parts, difficulty, { time: free ? null : h.time ?? tick, guitar: { [this.tuneAt]: this.tune }, from, to: heard, past: this.past, state: this.state, beat });
    // a stroke whose place on the grid moved by a hair between two looks is still the same stroke
    const last = this.past.at(-1)?.t ?? -1, given = notes.filter(n => n.t <= limit && (n.t > last + .06 || (n.t === last && !this.past.some(p => p.t === n.t && p.lanes === n.lanes)))), ms = []; for (const n of given) if (lane(n) < 5) { if (ms.at(-1)?.t === n.t) ms.at(-1).notes.push({ lane: lane(n), imp: 1e3 }); else ms.push({ t: n.t, notes: [{ lane: lane(n), imp: 1e3 }] }); }
    if (ms.length) { const r = stick(ms, L, this.state); this.state = r.state; } return given;
  }
  /** A star phrase that has given the player nothing to hit by its last beats gets the foot on the beat. */
  #fillPhrase(notes, limit) {
    while (this.phrases.length && this.phrases[0].end < this.done) this.phrases.shift(); const p = this.phrases[0]; if (!p || p.t > limit) return; const inside = this.past.concat(notes).filter(n => n.t >= p.t); if (inside.length >= 2) return;
    for (const t of this.beats) if (t > Math.max(this.done, p.t + .02) && t <= limit && t < p.end - .02 && t > p.t + .35 * (p.end - p.t) && !this.past.concat(notes).some(n => Math.abs(n.t - t) < .62)) { notes.push({ t: r4(t), dur: 0, lanes: 32, kind: 0, vel: .6 }); notes.sort((a, z) => a.t - z.t || a.lanes - z.lanes); }
  }
}
