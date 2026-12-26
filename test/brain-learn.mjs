// Simulated learners, and the evenings they spend. The law of learning is an assumption, written down here so that it can be argued with:
//  - trying a pattern teaches most when it works about 85% of the time, little when it is trivial, little when it is hopeless
//  - the tenth repetition in a row teaches less than the first; other notes in between bring that back
//  - a night keeps most of what the day gave, not all of it
import { rng } from '../src/core/rng.js';
import { Memory } from '../src/training/brain/memory.js';
import { Combos } from '../src/training/brain/combos.js';
import { Skills } from '../src/training/brain/skills.js';
import { Coach } from '../src/training/brain/coach.js';
import { FLAG, OUT } from '../src/training/brain/log.js';
import { looped, riffArrays } from '../src/training/brain/notation.js';
import { makeRiff } from '../src/training/brain/generator.js';
import { SimPlayer, arraysOf, makeSong, perform } from './brain-sim.mjs';

/** LAW=flat: every try teaches the same, whether it works or not. LAW=hard: the more it fails the more it teaches (up to a half). MASS: how many repetitions in a row halve the gain. To see whether a result hangs on the assumption. */
const LAW = globalThis.process?.env.LAW || '', teach = (s) => { if (LAW === 'flat') return .7; if (LAW === 'hard') return Math.min(1, (1 - s) * 2); const x = (1 - s) / .16; return x * Math.exp(1 - x); };
export class Learner extends SimPlayer {
  constructor(o = {}) { super(o); this.rate = o.rate ?? .016; this.mass = o.mass ?? +(globalThis.process?.env.MASS || 20); this.genRate = o.genRate ?? .00012; this.crowd = new Map(); this.day0 = this.problems.map(p => p.v90); this.cap0 = this.cap; this.limit = this.problems.map(p => (p.v90 || 1) * 2.4); this.capLimit = this.cap * 1.35; }
  note(A, i) {
    const x = super.note(A, i), pace = A.gap[i] ? 1000 / A.gap[i] : .7;
    this.problems.forEach((q, k) => { const c = this.crowd.get(k) || 0; if (!q.when(A, i)) { this.crowd.set(k, c * .985); return; } if (!q.v90) return; const s = 1 - q.prob(pace), g = this.rate * teach(s) / (1 + c / this.mass); this.crowd.set(k, c + 1); q.v90 = Math.min(this.limit[k], q.v90 * 2 ** g); });
    const s = 1 - this.basic(A, i); this.cap = Math.min(this.capLimit, this.cap * 2 ** (this.genRate * teach(s))); return x;
  }
  sleep(keep = .8) { this.problems.forEach((q, k) => { q.v90 = this.day0[k] * 2 ** (Math.log2(q.v90 / this.day0[k]) * keep); this.day0[k] = q.v90; }); this.cap = this.cap0 * 2 ** (Math.log2(this.cap / this.cap0) * keep); this.cap0 = this.cap; this.crowd.clear(); }
}
export class Room {
  constructor(player, { day = 20000, seed = 1 } = {}) { this.day = day; this.player = player; this.mem = new Memory({ now: () => this.day * 864e5 + 12 * 36e5 }); this.combos = new Combos(this.mem); this.skills = new Skills(this.mem, this.combos); this.coach = new Coach({ skills: this.skills, seed }); this.combos.onBeaten = (c) => { this.beaten = [...(this.beaten || []), { ...c, day: this.day }]; this.coach.beaten(c); }; }
  play(A, songId, { mode = 'quickplay', flags = 0 } = {}) { const { mem } = this, outs = [], on = (i, x) => { for (const f of mem.onNote) f(i, null); outs.push(x); }; const r = perform(this.player, A, { log: mem.log, features: mem.features, onNote: on, songId, mode, day: mem.today, flags }); return { ...r, outs }; }
  song(chart, difficulty = 'hard') { return this.play(arraysOf(chart, difficulty), chart.songId); }
  /** Plays one step of the coach and says how it went. */
  step(s) { const R = looped(s.riff, s.rounds), A = riffArrays(R, s.bpm), r = this.play(A, 'training', { mode: 'training', flags: s.drill ? FLAG.DRILL : 0 }), per = s.riff.notes.length, F = new Set(s.riff.crit || []), bad = (x) => x.out !== OUT.HIT && x.out !== OUT.FUMBLE; const tried = new Array(per).fill(0), missed = new Array(per).fill(0); let ok = 0, fn = 0, fo = 0; r.outs.forEach((x, i) => { const b = bad(x); tried[i % per]++; if (!b) ok++; else missed[i % per]++; if (F.has(i % per)) { fn++; if (!b) fo++; } }); return { step: s.id, notes: r.outs.length, ok, critNotes: fn, critOk: fo, tried, missed, percent: ok / r.outs.length * 100 }; }
  session(plan, watch = null) { let s = this.coach.start(plan), res = null, n = 0; while (s && n++ < 400) { res = this.step(s); watch?.(s, res); s = this.coach.next(res); } return this.coach.finish(); }
  /** The same minutes of ordinary practice: riffs at a tempo where about 85% works, no aim. */
  general(minutes, seed = 1) { let t = 0, pace = this.skills.pace * .95 || 3, n = 0; const r = rng(seed * 77 + this.day); while (t < minutes * 60) { const f = makeRiff({ pace, style: ['hardrock', 'metal', 'funk', 'punk', 'arena'][r.int(0, 4)], seed: r.int(1, 1e6), difficulty: 'hard', tries: 8 }), A = riffArrays(f), q = this.play(A, 'training', { mode: 'training' }); pace *= q.percent > 92 ? 1.05 : q.percent > 82 ? 1.01 : .94; t += f.bars * 240 / f.bpm; n++; } return n; }
  /** Share of the planted patterns that goes wrong in a set of songs, without learning or being watched. */
  truth(charts, difficulty = 'hard') { let n = 0, f = 0, all = 0, m = 0; for (const c of charts) { const A = arraysOf(c, difficulty); for (let i = 0; i < A.n; i++) { const p = this.player.risk(A, i); all += p; m++; const pace = A.gap[i] ? 1000 / A.gap[i] : .7; for (const q of this.player.problems) if (q.when(A, i)) { n++; f += q.prob(pace); } } } return { pattern: n ? f / n : 0, miss: all / m, n }; }
}
export const shelfOf = (seed, grams, n = 5, { rate = .22, ...o } = {}) => Array.from({ length: n }, (_, i) => makeSong(seed * 100 + i, { nL: 5, plant: grams, plantRate: rate, bars: 64, bpm: [92, 104, 116, 124, 132][i % 5], songId: `song${i}`, ...o }));
