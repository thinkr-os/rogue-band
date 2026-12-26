import { clamp } from '../core/math.js';
import { FEVER } from './constants.js';
/**
 * Drops. The bars before a drop charge the fever (how much of the build you nailed), the drop opens a window in which
 * everything pays 1.25x to 2x. Windows come from the chart's cues, so the engine and the visuals agree to the sample.
 */
export class Fever {
  constructor(s) { this.s = s; this.windows = []; this.cue = 0; this.reset(); }
  reset() { this.i = 0; this.live = null; for (const w of this.windows) { w.hits = w.seen = 0; w.mult = 0; } }
  /** Cues may arrive late (live mode); each is used once. */
  addCues(cues, tempo, sections) {
    for (; this.cue < cues.length; this.cue++) {
      const c = cues[this.cue]; if (c.type !== 'drop') continue;
      const last = this.windows[this.windows.length - 1], k = this.s.tuning.feverLength, len = clamp(tempo.timeAt(tempo.beatAt(c.t) + FEVER.beats) - c.t, FEVER.min, FEVER.max) * ((c.strength ?? 1) < .5 ? .6 : 1) * k;
      if (last && c.t < last.end) { last.end = Math.max(last.end, Math.min(c.t + len, last.t + FEVER.max * k * 1.5)); continue; }   // a drop inside a fever stretches it
      const build = sections.find(x => x.kind === 'build' && Math.abs(x.end - c.t) < 1.5), beats = tempo.timeAt(tempo.beatAt(c.t) - FEVER.chargeBeats);
      this.windows.push({ t: c.t, end: c.t + len, from: Math.max(build ? build.t : beats, last ? last.end : -1e9), strength: c.strength ?? 1, hits: 0, seen: 0, mult: 0 });
    }
  }
  /** Tag a note with the window it pays into and the one it charges. */
  tag(n) {
    n.fever = n.charge = -1;
    for (let i = this.windows.length - 1; i >= 0; i--) { const w = this.windows[i]; if (n.t >= w.t - .02 && n.t < w.end) n.fever = i; else if (n.t >= w.from && n.t < w.t - .02) n.charge = i; if (n.t >= w.end) break; }
  }
  chargeOf(w) { return w.seen < 3 ? .5 : w.hits / w.seen; }
  /** Fixed the moment the first note of the drop is played (or the drop itself, whichever comes first). */
  multOf(i) { const w = this.windows[i]; return w.mult ||= FEVER.lo + (FEVER.hi - FEVER.lo) * this.chargeOf(w) + this.s.tuning.feverBonus; }
  rockLoss() { return this.live ? FEVER.rockLoss : 1; }
  onNote(n, hit) { if (n.charge >= 0) { const w = this.windows[n.charge]; w.seen++; if (hit) w.hits++; } }
  tick(t) {
    const s = this.s, st = s.state;
    if (this.live && t >= this.live.end) { this.live = null; this.i++; st.fever = 0; st.feverMult = 1; s.emit('feverOff', {}, t); }
    const w = this.windows[this.i]; if (!w) { st.build = 0; return; }
    if (!this.live && t >= w.t) {
      if (t >= w.end) { this.i++; return; }
      this.live = w; const charge = this.chargeOf(w); st.build = 0; st.feverMult = this.multOf(this.i);
      s.emit('drop', { strength: w.strength, charge, mult: st.feverMult }, t); s.emit('fever', { dur: w.end - w.t, mult: st.feverMult, charge }, t);
    }
    if (this.live) st.fever = clamp((w.end - t) / (w.end - w.t)); else st.build = t >= w.from ? this.chargeOf(w) * clamp((t - w.from) / Math.max(.5, w.t - w.from)) : 0;
  }
}
