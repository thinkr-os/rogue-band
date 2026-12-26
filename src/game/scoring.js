import { KIND } from '../core/types.js';
import { SCORE, FEVER } from './constants.js';

/** Points for the k-th strum (1-based) of a roll. Halves once you pass the knee, so frantic beats lazy but never by much. */
export const rollPoints = (k, dur) => Math.max(1, Math.round(SCORE.roll / (1 + (k - 1) / Math.max(2, SCORE.rollKnee * dur))));
/** Sustain ticks in a hold of `beats` beats. */
export const sustainTicks = (beats) => Math.max(1, Math.round(beats * SCORE.ticksPerBeat));

/**
 * The yardstick: what a flawless player earns with no Villainy, precision bonus or powers. Star thresholds are fractions
 * of it. Fed note by note, so a chart that grows (live mode) keeps a valid yardstick.
 */
export class Par {
  constructor(rollRate) { this.total = 0; this.streak = 0; this.rollRate = rollRate; }
  add(n) {
    this.streak++;
    const mult = Math.min(SCORE.cap, 1 + Math.floor(this.streak / SCORE.step));
    let pts = SCORE.note * n.count;
    if (n.kind === KIND.ROLL) { const k = Math.max(1, Math.round(n.dur * this.rollRate)); for (let i = 1; i <= k; i++) pts += rollPoints(i, n.dur); }
    else { pts += n.ticks * SCORE.tick * laneShare(n); if (n.mates) for (const m of n.mates) pts += m.ticks * SCORE.tick * laneShare(m); }
    n.par = Math.round(pts * mult * (n.fever >= 0 ? FEVER.par : 1)); this.total += n.par;
  }
}
export const laneShare = (n) => { let m = n.lanes, c = 0; while (m) { c++; m &= m - 1; } return c || 1; };

/** Running score with an exact account of where every point came from. */
export class Score {
  constructor() { this.reset(); }
  reset() { this.raw = 0; this.parts = { notes: 0, precision: 0, sustains: 0, rolls: 0, multiplier: 0, villainy: 0, fever: 0, powers: 0 }; }
  /** pts at 1x, then combo, Villainy, fever and power factors. Returns what was really paid (before contract multipliers). */
  add(pts, part, combo, star, fever, power) {
    const a = pts, b = a * combo, c = b * star, d = Math.round(c * fever), e = Math.round(d * power), p = this.parts;
    p[part] += a; p.multiplier += b - a; p.villainy += c - b; p.fever += d - c; p.powers += e - d; this.raw += e; return e;
  }
  /** Flat bonus or penalty that no multiplier touches. */
  flat(pts) { const v = Math.max(-this.raw, Math.round(pts)); this.raw += v; this.parts.powers += v; return v; }
}

/** [whole stars 0..5, progress 0..1 to the next one]. The sixth, gold, is decided by the session: it needs a full combo. */
export function starsFor(raw, par, out) {
  const th = SCORE.stars, r = par > 0 ? raw / par : 0; let i = 0; while (i < 5 && r >= th[i]) i++;
  const lo = i ? th[i - 1] : 0; out[0] = i; out[1] = i >= 5 ? 1 : (r - lo) / (th[i] - lo); return out;
}
