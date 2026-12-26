import { bisect } from '../core/math.js';
/** Beat positions on an irregular beat grid. Keeps a cursor, so monotonic queries are O(1). Reads the array live: a growing chart just works. */
export class TempoMap {
  #i = 0;
  constructor(tempo) {
    this.beats = tempo?.beats?.length > 1 ? tempo.beats : null; this.src = tempo;
    this.len = 60 / (tempo?.bpm > 0 ? tempo.bpm : 120);
    this.perBar = tempo?.beatsPerBar || 4; this.first = tempo?.firstDownbeat || 0;
  }
  refresh() { if (!this.beats && this.src?.beats?.length > 1) this.beats = this.src.beats; if (this.src) { this.perBar = this.src.beatsPerBar || 4; this.first = this.src.firstDownbeat || 0; } }
  /** Fractional beat index at time t, extrapolated past both ends. */
  beatAt(t) {
    const b = this.beats; if (!b) return t / this.len;
    const last = b.length - 2; let i = this.#i;
    if (i > last) i = last;
    if (!(b[i] <= t && t < b[i + 1])) {
      if (i < last && b[i + 1] <= t && t < b[i + 2]) i++;
      else { i = bisect(b, t); i = i < 0 ? 0 : i > last ? last : i; }
      this.#i = i;
    }
    return i + (t - b[i]) / (b[i + 1] - b[i] || this.len);
  }
  timeAt(beat) {
    const b = this.beats; if (!b) return beat * this.len;
    const last = b.length - 2; let i = Math.floor(beat); i = i < 0 ? 0 : i > last ? last : i;
    return b[i] + (beat - i) * (b[i + 1] - b[i]);
  }
  /** Fractional bar index at time t (bar 0 starts on the first downbeat). */
  barAt(t) { return (this.beatAt(t) - this.first) / this.perBar; }
  barTime(bar) { return this.timeAt(this.first + bar * this.perBar); }
}
