import { Emitter } from './events.js';
import { bisect, clamp, damp } from './math.js';
/**
 * ShowState: the one per-frame object every visual module receives in update(show).
 * Built by the app from chart + clock + audio bands + session(s). Treat it as read-only.
 */
export class ShowState {
  dt = 0; time = 0;                 // seconds; time is wall clock since boot
  songTime = 0; playing = false;    // chart seconds
  beat = 0; beatIndex = 0; beatPhase = 0; bar = 0; beatInBar = 0; bpm = 120;  // beat = index + phase (keeps running from time when no chart)
  onBeat = false; onBar = false;    // true only on the frame the beat/bar starts
  bass = 0; mid = 0; high = 0; rms = 0;   // 0..1 smoothed live bands of what is audible now
  energy = 0; section = null; sectionIndex = -1;  // chart energy 0..1, current section
  star = false; starMeter = 0; rock = .5; streak = 0; mult = 1; // player 1
  crowd = .5;                       // 0 booing .. 1 euphoric
  drop = 0;                         // 1 on a drop cue, decays to 0 over ~2 s
  build = 0;                        // 0..1 ramps up through a 'build' section
  events = [];                      // [{type, ...}] game + chart events that happened this frame
  bus = new Emitter();
  #cue = 0; #lastBeat = -1;
  setChart(chart) { this.chart = chart; this.#cue = 0; this.#lastBeat = -1; this.sectionIndex = -1; this.section = null; this.drop = this.build = 0; }
  update({ dt, songTime = 0, playing = false, bands, session, events = [] }) {
    this.dt = dt; this.time += dt; this.songTime = songTime; this.playing = playing; this.events = events;
    const c = this.chart;
    if (c && c.tempo?.beats?.length > 1) {
      const b = c.tempo.beats, n = b.length; let i = bisect(b, songTime);
      const j = clamp(i, 0, n - 2), len = b[j + 1] - b[j]; this.bpm = 60 / len;
      this.beat = i < 0 ? (songTime - b[0]) / len : j + (songTime - b[j]) / len;
      const per = c.tempo.beatsPerBar || 4, first = c.tempo.firstDownbeat || 0; const bi = Math.floor(this.beat);
      this.beatPhase = this.beat - bi; this.beatIndex = bi; this.bar = Math.floor((bi - first) / per); this.beatInBar = (((bi - first) % per) + per) % per;
      const s = c.sections?.length ? bisect(c.sections, songTime, x => x.t) : -1;
      if (s !== this.sectionIndex) { this.sectionIndex = s; this.section = c.sections?.[s] || null; if (this.section) events.push({ type: 'section', section: this.section, index: s }); }
      if (c.energy) this.energy = c.energy.values[clamp(Math.floor(songTime / c.energy.hop), 0, c.energy.values.length - 1)] ?? 0;
      while (c.cues && this.#cue < c.cues.length && c.cues[this.#cue].t <= songTime) { const q = c.cues[this.#cue++]; if (songTime - q.t < .25) { events.push({ type: 'cue', cue: q }); if (q.type === 'drop') this.drop = Math.max(this.drop, q.strength ?? 1); } }
      this.build = this.section?.kind === 'build' ? clamp((songTime - this.section.t) / Math.max(.1, this.section.end - this.section.t)) : damp(this.build, 0, 4, dt);
    } else { this.bpm = 96; this.beat = this.time * 1.6; this.beatIndex = Math.floor(this.beat); this.beatPhase = this.beat - this.beatIndex; this.bar = Math.floor(this.beatIndex / 4); this.beatInBar = this.beatIndex % 4; this.energy = .35; }
    this.onBeat = this.beatIndex !== this.#lastBeat; this.onBar = this.onBeat && this.beatInBar === 0; this.#lastBeat = this.beatIndex;
    if (bands) { this.bass = bands.bass; this.mid = bands.mid; this.high = bands.high; this.rms = bands.rms; }
    this.drop = Math.max(0, this.drop - dt / 2);
    if (session) { const s = session.state; this.star = s.starActive; this.starMeter = s.starMeter; this.rock = s.rock; this.streak = s.streak; this.mult = s.mult; this.crowd = damp(this.crowd, clamp(s.rock * .7 + Math.min(s.streak, 100) / 100 * .3 + (s.starActive ? .2 : 0)), 1.2, dt); }
    for (const e of events) this.bus.emit(e.type, e);
    return this;
  }
  /** Call when seeking (practice loops). */
  seek(t) { this.#cue = this.chart?.cues ? this.chart.cues.findIndex(q => q.t > t) : 0; if (this.#cue < 0) this.#cue = this.chart.cues.length; this.#lastBeat = -1; }
}
