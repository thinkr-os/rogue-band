// The Woodshed on the test page: the game's own App with the real trainer and riff player on a silent clock, and a player's history out of thin air.
import { App } from '../src/app.js';
import { createTrainer, createRiffPlayer } from '../src/training/index.js'; import { SaveStore, memoryStorage } from '../src/modes/storage.js';
import { SimPlayer, arraysOf, handsFor, perform } from './brain-sim.mjs'; import { chartArrays } from '../src/training/brain/features.js'; import { gridClass, stepClass } from '../src/training/brain/log.js'; import { TempoMap } from '../src/game/tempo.js';
const SR = 48000;
/** Sound card and worker in one, minus the sound. speed: how much faster than the wall the clock runs. */
class QuietHost {
  ready = false; latency = .03; stats = {}; constructor(speed) { this.speed = speed; }
  async open() { this.t0 = performance.now(); this.ready = true; }
  async run(job) { if (!job.riff) return {}; await new Promise(r => setTimeout(r, 30)); const n = Math.round(((job.bridge?.bars ?? job.riff.bars) * job.riff.beatsPerBar * 60 / job.bpm + (job.op === 'back' ? 2.1 : .3)) * SR); return { bytes: 0, end: n - 960, ms: 30, fx: { delay: .3, fb: .2, echo: .1, verb: .1, time: 1 } }; }
  post() { } poll() { } warm() { } close() { } now() { return performance.now(); } get frame() { return this.heard(performance.now()) + this.latency * SR; } heard(ms) { return (ms - (this.t0 || ms)) / 1000 * SR * this.speed - this.latency * SR; }
  every(ms, fn) { const id = setInterval(fn, ms); return () => clearInterval(id); }
}
const hands = () => new SimPlayer({ seed: 4, cap: 7.5, floor: .02, quirks: .3, problems: [{ gram: 'G B', v90: 3.2 }, { gram: 'RY YB', v90: 2.2, how: 1 }, { gram: 'B R Y', v90: 3 }, { gram: 'O B', v90: 3.4, how: 1 }, { gram: 'GR RY', v90: 2.6, how: 1 }] });
export function makeShed({ library, profile, audio, speed = 1, heard = 6 }) {
  const store = new SaveStore({ key: 'shed', local: memoryStorage(), backup: null }), trainer = createTrainer({ audio, library, profile, store, seed: 7, createPlayer: (o) => createRiffPlayer({ audio: o.audio, seed: o.seed, host: new QuietHost(speed) }) }), M = trainer.memory, p = hands();
  const songs = library.songs.filter(s => s.analyzed && s.duration < 300).slice(0, heard); songs.forEach((s, i) => { for (let k = 0; k < 3; k++) perform(p, arraysOf(library.chartOf(s), i % 2 ? 'hard' : 'medium'), { log: M.log, features: M.features, onNote: n => M.onNote.forEach(f => f(n, null)), songId: s.id, day: M.today - 3 + k }); }); return trainer;
}
/** The game's own App, training included, with a pair of hands that plays the riffs when `bot` is set. */
export class ShedApp extends App {
  async train(plan) { this.hit = null; await super.train(plan); if (this.bot && this.state === 'playing' && this.request.mode === 'training') this.#play({ clock: this.clock }, this.sessions[0]); }
  /** A pair of hands for screenshots and tests. */
  #play(go, s) { this.ev = []; this.k = 0; let held = 0; const p = hands(), off = go.clock.on('notes', e => { const A = chartArrays(e.notes, new TempoMap(go.clock.chart.tempo), 1, { gridClass, stepClass }); this.ev.push(...handsFor(e.notes, i => p.note(A, i), { win: .08 }).ev); }); this.hit = (t) => { if (this.sessions[0] !== s) { off(); this.hit = null; return; } for (; this.k < this.ev.length && this.ev[this.k].t <= t; this.k++) { const e = this.ev[this.k]; if (e.k) s.input({ type: 'strum', dir: 1, player: 0, time: 0 }, e.t); else for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 5; l++) { const w = e.m >> l & 1; if (w === (held >> l & 1) || (pass === 0) !== (w === 1)) continue; held ^= 1 << l; s.input({ type: 'fret', lane: l, down: w === 1, mask: held, player: 0, time: 0 }, e.t); } } }; }
  tick(dt, now) { if (this.state === 'playing' && this.request?.mode === 'training') this.hit?.(this.clock.songTime); super.tick(dt, now); }
}
