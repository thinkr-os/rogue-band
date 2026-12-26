import { bisect } from '../core/math.js';
/**
 * A Chart (see core/types.js) that grows at the end while it is being played. Consumers keep the same object and arrays for the whole session.
 *   duration   chart time up to which everything is final. Always ahead of the play head.
 *   tracks     notes KEEP seconds behind the play head are freed. Their slots keep pointing at one shared GONE note, so the list stays
 *              sorted and every index a GameSession remembers stays valid. `trimmed[difficulty]` counts them.
 *   beats, sections, cues, phrases, energy keep their full history, because bar numbers, phrase numbers and energy lookups count from 0
 *              (about 0.4 MB per hour).
 */
const KEEP = 30;
export const GONE = Object.freeze({ t: -1000, dur: 0, lanes: 0, kind: 0 });
export class LiveChart {
  constructor(difficulties, id = 'live') {
    this.version = 1; this.songId = id; this.source = 'live'; this.duration = 0; this.title = 'Live'; this.live = true;
    this.tempo = { bpm: 120, beats: [], beatsPerBar: 4, firstDownbeat: 0 }; this.sections = [{ t: 0, end: 0, name: 'Intro', kind: 'intro', energy: .4 }]; this.cues = []; this.energy = { hop: .1, values: [] }; this.phrases = [];
    this.tracks = { guitar: {} }; this.rating = {}; this.trimmed = {}; for (const d of difficulties) { this.tracks.guitar[d] = []; this.rating[d] = 0; this.trimmed[d] = 0; }
    this.counts = {}; this.levelAt = 0; this.window = []; this.songBeats = 0; this.shift = 0;
  }
  /** Adds one batch from the worker. Returns what was really added (never anything out of order or already heard). */
  add(b, head) {
    const added = { difficulty: b.difficulty, notes: [], phrases: [], cues: [], beats: 0, late: 0 };
    const list = this.tracks.guitar[b.difficulty]; let last = list.at(-1)?.t ?? -1;
    for (const n of b.notes || []) { if (n.t < head + .12) { added.late++; continue; } if (n.t <= last + .001) continue; last = n.t; list.push(n); added.notes.push(n); }
    if (added.notes.length) { this.window.push(...added.notes.map(n => n.t)); while (this.window[0] < last - 20) this.window.shift(); this.rating[b.difficulty] = Math.min(10, +(this.window.length / Math.max(6, last - this.window[0]) * 1.35).toFixed(1)); }
    if (b.lead) {
      const bt = this.tempo.beats; for (const t of b.beats || []) if (t > (bt.at(-1) ?? -1) + .15) { bt.push(t); added.beats++; }
      if (b.bpm) this.tempo.bpm = +b.bpm.toFixed(2); this.#count(b.downAt, added.beats);
      for (const p of b.phrases || []) if (p.t > (this.phrases.at(-1)?.end ?? -1) && p.t > head) { this.phrases.push(p); added.phrases.push(p); }
      for (const v of b.energy || []) this.energy.values.push(v);
      for (const q of b.cues || []) if (q.t > head && q.t >= (this.cues.at(-1)?.t ?? -1)) { this.cues.push(q); added.cues.push(q); this.#cue(q); }
      if (b.upTo > this.duration) this.duration = b.upTo; this.#sections(head); this.sections.at(-1).end = this.duration;
    }
    return added;
  }
  /** Bar lines move only when the charter insists for two bars, except in the first bars of a song. */
  #count(downAt, fresh) {
    const bt = this.tempo.beats; this.songBeats += fresh; let i = bt.length - 1; while (i >= 0 && bt[i] > downAt + .08) i--; if (i < 0 || !(Math.abs(bt[i] - downAt) < .08)) return;
    const d = i & 3; if (d === this.tempo.firstDownbeat) { this.shift = 0; return; } this.shift += fresh; if (this.songBeats < 12 || this.shift >= 8) { this.tempo.firstDownbeat = d; this.shift = 0; }
  }
  #open(t, kind) { const s = this.sections.at(-1); if (t <= s.t + .5) { s.kind = kind; s.name = this.#name(kind); return; } s.end = t; this.sections.push({ t, end: Math.max(t, this.duration), name: this.#name(kind), kind, energy: .5 }); }
  #name(kind) { const n = this.counts[kind] = (this.counts[kind] || 0) + 1, w = kind[0].toUpperCase() + kind.slice(1); return n > 1 ? `${w} ${n}` : w; }
  #cue(q) { if (q.type === 'drop') this.#open(q.t, 'drop'); else if (q.type === 'break') this.#open(q.t, 'breakdown'); else if (q.type === 'build') this.#open(q.t, 'build'); }
  /** Between cues, sections follow the intensity in 8-bar steps: louder than usual reads as a chorus. */
  #sections(head) {
    const s = this.sections.at(-1), v = this.energy.values, bar = 60 / (this.tempo.bpm || 120) * 4, now = this.duration, e = v.length ? v.slice(-Math.round(Math.min(40, Math.max(10, bar * 20)))).reduce((a, b) => a + b, 0) / Math.min(v.length, Math.round(Math.min(40, Math.max(10, bar * 20)))) : 0;
    s.energy = +(s.energy * .9 + e * .1).toFixed(3); const age = now - s.t; if (now - this.levelAt < bar || now < head + .3) return; this.levelAt = now;
    if (age < bar * (s.kind === 'intro' ? 4 : 8) || s.kind === 'build') { if (s.kind === 'build' && age > 24) this.#open(now, 'verse'); return; }
    const high = e > .72; if (s.kind === 'intro' ? e > .35 : s.kind === 'chorus' ? !high : s.kind === 'verse' ? high : true) this.#open(now, high ? 'chorus' : 'verse');
  }
  /** Frees notes the play head has left far behind. */
  trim(head) { for (const d in this.tracks.guitar) { const l = this.tracks.guitar[d], k = bisect(l, head - KEEP, n => n.t) + 1; for (let i = this.trimmed[d]; i < k; i++) l[i] = GONE; if (k > this.trimmed[d]) this.trimmed[d] = k; } }
  /** A new song began: names count from one again. */
  newSong(t) { this.counts = {}; this.songBeats = 0; if (t > this.sections.at(-1).t + .5) this.#open(t, 'intro'); }
}
