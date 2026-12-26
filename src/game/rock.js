import { clamp } from '../core/math.js';
import { ROCK } from './constants.js';
/**
 * The rock meter. Costs are scaled to how busy the chart is, so missing everything empties half a meter in the same
 * number of seconds on a sparse beginner chart and a dense expert one, and a burst cap keeps one fast solo from killing you outright.
 */
export class Rock {
  constructor(s) { this.s = s; this.reset(); }
  reset() { const t = this.s.tuning; this.v = clamp(t.rockStart ?? ROCK.start, .05, 1); this.zone = zoneOf(this.v); this.budget = 1; this.low = this.v; this.lowT = 0; this.perHit = this.perMiss = .02; }
  /** density = strikes per second while there is something to play. */
  setDensity(density) {
    const r = this.s.rules, d = clamp(density || 2, .4, 14);
    this.perMiss = clamp(.5 / (r.fail * d), .004, .075); this.perHit = this.perMiss * (1 - r.even) / r.even;
    this.cap = ROCK.burst * .5 / r.fail; this.budgetMax = Math.max(this.perMiss * 1.6, this.cap * .6); this.budget = this.budgetMax; this.density = d;
  }
  hit(acc, t, streak) {
    const s = this.s, k = s.modRules;
    this.move(this.perHit * ROCK.acc[acc] * (1 + Math.min(streak, 30) / 60) * s.villainy.rockGain() * s.tuning.rockGain * (k.vampire ? 1.15 : 1), t);
  }
  /** size: 1 for a missed note, less for a stray strum. */
  loss(size, t) {
    const s = this.s, k = s.modRules;
    const want = this.perMiss * size * s.villainy.rockLoss() * s.fever.rockLoss() * s.tuning.rockLoss * (k.rockLoss || 1);
    const pay = Math.min(want, this.budget); this.budget -= pay; this.move(-pay, t);
  }
  move(d, t) {
    const s = this.s; if (!d || s.over) return;
    if (s.link?.rock) { s.link.rock(s, d, t); return; }
    this.set(this.v + d, t);
  }
  set(v, t) {
    const s = this.s; this.v = clamp(v); if (this.v < this.low) { this.low = this.v; this.lowT = t; }
    const z = zoneOf(this.v, this.zone); if (z !== this.zone) { this.zone = z; s.emit('rock', { zone: z, value: this.v }, t); }
    s.state.rock = this.v;
    if (this.v <= 0 && !s.link?.rock) s.goDown(t);
  }
  tick(dt, t) {
    this.budget = Math.min(this.budgetMax, this.budget + this.cap * dt);
    if (this.s.modRules.vampire && this.s.busy(t)) this.move(-dt * this.perHit * this.density, t);
  }
}
function zoneOf(v, prev) {
  const h = ROCK.hyst, r = ROCK.red + (prev === 'red' ? h : prev ? -h : 0), g = ROCK.green + (prev === 'green' ? -h : prev ? h : 0);
  return v < r ? 'red' : v < g ? 'yellow' : 'green';
}
