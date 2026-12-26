import { Rival } from '../../game/rival.js';
import { lowerBound } from '../../game/notes.js';
import { clamp } from '../../core/math.js';
import { rng } from '../../core/rng.js';
import { NS } from '../../core/types.js';
/**
 * Somebody with two hands and a pulse. The fingers are the Rival's (src/game/rival.js); everything that makes a person miss is here:
 *
 *   slips    the chance of botching an ordinary note. skill.js finds the value at which this person hits, say, 92% of an ordinary song
 *   hands    timing error in seconds, drifting from note to note instead of being drawn fresh every time
 *   form     good minutes and bad minutes
 *   fatigue  a passage denser than the song's own average tires the hands, and they stay tired for a while
 *   load     claws to read, sabotages to answer and a full room take attention away from the notes
 *   panic    after a hit lands the next two seconds go wrong more often, and strays creep in
 *   nerves   little Cover left makes everything a bit worse
 *
 * None of it knows the future, and all of it comes from a seed.
 */
export const HUMAN = { fatigue: 1.1, load: .1, crowd: .06, dark: .25, panic: 1.1, nerves: .2, streaky: .35, stray: .1 };

export class Human extends Rival {
  /** @param {{ session:object, raid?:object, slips?:number, hands?:number, seed?:number, brain?:object, show?:number }} o  brain: see brains.js */
  constructor({ session, raid = null, slips = .06, hands = .025, seed = 1, brain = null, show = .3 }) {
    super({ session, skill: .8, seed, personality: { streaky: 0, show, hoard: brain?.hoard ?? .3, star: brain?.star ?? 'smart' }, rollRate: 6 + 5 * clamp(1 - slips * 3) });
    this.raid = raid; this.brain = brain; this.slips = slips; this.hands = hands; this.dice = rng(`human:${seed}:${session.seed}`); this.mood = 0; this.moodT = 0; this.tired = 0; this.pace = 0; this.paceT = 0; this.hurtAt = -99; this.fright = 0; this.wobble = 0; this.asked = null; this.answer = -1; this.ampT = -1; this.dive = -9;
    const n = session.notes, a = n[0]?.t ?? 0, b = n[n.length - 1]?.t ?? 1; this.usual = Math.max(.5, n.length / Math.max(8, b - a));
    raid?.on('coverLost', (e) => { if (e.price) return; this.fright = Math.min(1, this.fright * this.calm(e.t) + e.amount / 10); this.hurtAt = e.t; });
  }
  calm(t) { return Math.exp(-Math.max(0, t - this.hurtAt) / 1.3); }
  /** Rival draws its timing error and its form from here. Ours drifts: half of the last error is still in the next one. */
  gauss() { this.wobble = this.wobble * .5 + super.gauss() * .866; return this.wobble * this.hands / .01105; }   // .01105: what the Rival's own hands do at skill .8
  /** Chance of botching this note, before skill: the notes themselves, times the state this person is in. */
  awkward(n, gap) {
    const t = n.t, d = super.awkward(n, gap), H = HUMAN, R = this.raid; while (this.moodT < t) { this.mood = clamp(this.mood * .88 + (this.dice() + this.dice() - 1) * .75, -1.2, 1.5); this.moodT += 2; }
    const dt = Math.max(0, t - this.paceT); this.paceT = t; this.pace = this.pace * Math.exp(-dt / 2.5) + 1 / 2.5; const over = Math.max(0, this.pace / this.usual - 1.25); this.tired = clamp(this.tired + (over * .5 - .12) * Math.min(1, dt), 0, 1);
    let k = Math.max(.25, 1 + this.mood * H.streaky) * (1 + H.fatigue * this.tired);
    if (R && !R.over) {
      const s = this.s, notes = s.notes; let claws = 0; for (let i = lowerBound(notes, t); i < notes.length && notes[i].t < t + 2.5; i++) if (notes[i].tag?.act && !notes[i].leader) claws++;
      k *= 1 + H.load * Math.min(4, claws) + H.crowd * Math.max(0, R.foes.length - 1) + (s.fx.sabotages > 0 ? H.dark : 0);
      k *= 1 + H.panic * this.fright * this.calm(t); if (R.state.cover < R.state.coverMax * .25) k *= 1 + H.nerves;
    }
    return d * k * this.slips / .0525;   // .0525: what the Rival multiplies this with at skill .8
  }
  plan(n, notes, now) {
    if (n.gem) { const c = n.tag?.choice; if (!c || c.over) return; if (c !== this.asked) { this.asked = c; this.answer = this.brain?.choose?.(c, this.raid, this.dice) ?? -1; } if (n.tag[c.kind] !== this.answer || n.state !== NS.PENDING) return; }
    super.plan(n, notes, now); const f = this.raid ? this.fright * this.calm(n.t) : 0; if (f > .3 && this.dice() < HUMAN.stray * f) this.push(n.t + .11, 1);
  }
  exec(o) { this.s.advance(o.t); super.exec(o); }   // whether a late strum still finds its note must not depend on the frame it falls into
  think(t) {
    super.think(t); const R = this.raid, b = this.brain; if (!R || !b || R.over) return; const a = R.state.amp; if (!a?.ready) this.ampT = -1; else { if (this.ampT < 0) this.ampT = t; if (b.amp?.(R, t - this.ampT, t)) { this.send('power', t); this.ampT = -1; } }
    // the bar needs the picking hand: it has to be free, and nothing may ring
    if (t > this.dive + .5 && b.slam?.(R, t)) { const next = this.s.peek(); if (!this.s.judge.holds.length && !this.held && (!next || next.t > t + .32)) { this.dive = t; this.push(t + .03, 3, 1); this.push(t + .16, 3, 0); } }
  }
}
