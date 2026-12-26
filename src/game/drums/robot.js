import { clamp } from '../../core/math.js';
import { DRUM_LANES, HAND_LANES, KICK } from '../../drums/lanes.js';
import { OPS, Rival } from '../rival.js';
import { laneOf } from './notes.js';

const STRIKE = 9, REST = .16, SURE = .3;   // SURE: how blurred the camera's idea of the hand position is, in shoulder widths
/** How a webcam sees a drummer. delay, see: seconds until a strike has crossed the camera and the model. jitter: 1 sigma of the time it reports. lost, double: chance per hit. phantom: hits per minute that nobody played. aim: how far the hand strays from the middle of the pad, in shoulder widths. */
export const CAMERA = { delay: .12, see: .035, fps: 30, jitter: .015, kickLag: .03, lost: .04, kickLost: .06, double: .01, phantom: 1, aim: .2 };
/**
 * A drummer made of numbers. Same head as Rival (skill, personality, form, nerves, powers), other hands: two sticks that need time to travel, a foot,
 * accents, ghost notes, flourishes in the gaps. With `camera` (true or a partial CAMERA) its strikes are also seen the way a webcam sees them: late,
 * out of order between limbs, blurred, sometimes lost. skill 1 without a camera is flawless.
 */
export class RobotDrummer extends Rival {
  constructor(o) {
    super(o); const c = o.camera; this.cam = c ? { ...CAMERA, ...(c === true ? {} : c) } : null; const s = this.s;
    if (s.tuning.grace === undefined) s.setGrace(this.cam ? this.cam.delay + this.cam.see + this.cam.kickLag + 1 / this.cam.fps + .06 : .01);   // nobody has to wait for a robot that is not filmed
  }
  reset() { super.reset(); this.at = { L: -9, R: -9, kick: -9 }; this.drift = 0; this.hush = -9; this.ghostT = null; }

  /** Left or right stick: crossed over for the hi-hat like most people, the other one when this one is still on its way back. */
  hand(n, notes) {
    const lane = laneOf(n), x = DRUM_LANES[lane].home[0]; let i = this.i - 1; if (notes[i] !== n) i = notes.indexOf(n);
    for (const d of [-1, 1]) for (let k = i + d; notes[k] && Math.abs(notes[k].t - n.t) < .012; k += d) { const o = laneOf(notes[k]); if (o < HAND_LANES) return DRUM_LANES[o].home[0] > x ? 'L' : 'R'; }
    const want = lane === 0 ? 'L' : 'R', other = want === 'L' ? 'R' : 'L'; return n.t - this.at[want] < REST && this.at[other] < this.at[want] ? other : want;
  }
  plan(n, notes, now) {
    const s = this.s, r = this.r, lane = laneOf(n), kick = lane === KICK, limb = kick ? 'kick' : this.hand(n, notes), t = n.t, gap = t - this.at[limb], w = 1 - this.skill; this.at[limb] = t; if (kick && s.drums.autoKick) return;
    if (w <= 0) return this.strike(Math.max(now, t), lane, limb, clamp(n.vel, .2, 1));
    s.fx.view(this.view, now); while (this.formT < t) { this.form = clamp(this.form * .9 + this.gauss() * .35, -1, 1.6); this.drift = this.drift * .85 + this.gauss() * .012 * w; this.formT += 2; }
    const energy = s.sections[n.section]?.energy ?? .5, sd = (.006 + .045 * w ** .8) * (kick ? 1.1 : 1) * (1 + this.view.blackout * .4 + this.view.quake * .4), tired = gap < REST ? (REST - gap) / REST : 0;
    let off = this.drift + this.gauss() * sd - (this.p.rush || 0) * (.4 + energy) * Math.min(1, w * 2.5) + (kick ? .004 : 0), to = lane; const hard = this.awkward(n, gap); this.plannedMask = kick ? this.plannedMask : n.mask;
    if (r() < Math.min(.9, .5 * w ** 1.4 * hard)) { const k = r(); if (k < .7 || kick) return; if (k < .88) to = near(lane, r); else off += s.win * r.range(.9, 1.4); }
    const at = Math.max(now, t + off), v = clamp(.28 + .62 * n.vel + this.gauss() * .08 - tired * .25, .08, 1); this.strike(at, to, limb, v);
    if (!kick && r() < .05 * w) this.strike(at + r.range(.09, .15), to, limb, .3);   // the stick bounced
    if (!kick && r() < (this.p.show || 0) * .12 * w + .01) { const next = notes.slice(this.i, this.i + 6).find(x => laneOf(x) < HAND_LANES && x.t > t + .01); if (!next || next.t - t > .9) for (let k = 1; k <= 3; k++) this.strike(at + k * .2, k & 1 ? 1 : 4, k & 1 ? 'L' : 'R', .5); }   // showing off in the gap
  }
  /** One movement of the body at time t, as the game gets to hear of it. */
  strike(t, lane, limb, velocity) {
    const c = this.cam, r = this.r; if (!c) return this.push(t, STRIKE, { t, lane, limb, velocity, where: undefined });
    const kick = lane === KICK; if (r() < (kick ? c.kickLost : c.lost)) return; const see = (x) => Math.max(0, x + c.delay + c.see + r() / c.fps + (kick ? c.kickLag : 0)); let where;
    if (!kick) { const [x, y] = DRUM_LANES[lane].home, at = [x + this.gauss() * c.aim, y + this.gauss() * c.aim]; where = padsAt(at[0], at[1]); lane = where.indexOf(Math.max(...where)); }
    const seen = t + this.gauss() * c.jitter; this.push(Math.max(seen, see(t)), STRIKE, { t: seen, lane, limb, velocity: clamp(velocity + this.gauss() * .06, .05, 1), where });
    if (r() < c.double) this.push(see(t + .05), STRIKE, { t: seen + .05, lane, limb, velocity: .3, where });
  }
  exec(o) {
    const { op, a, t } = o; if (op === STRIKE) return this.send('hit', a.t, { lane: a.lane, velocity: a.velocity, limb: a.limb, where: a.where, conf: this.cam ? .85 : 1, source: this.cam ? 'camera' : 'keys' });
    if (op === OPS.PRESS) { const l = this.at.L < this.at.R ? 'L' : 'R'; this.at[l] = t; this.strike(t, a, l, .8); }   // hammering a dead pad
    else if (op === OPS.WHAMMY && a > .8) this.strike(t, KICK, 'kick', .9);   // stamping on a bomb
  }
  /** Gestures are booked `grace` later, so do not repeat them in the meantime. */
  send(type, t, props) { if (type !== 'hit') { if (t < this.hush) return; this.hush = t + this.s.grace + .15; } super.send(type, t, props); }
  think(t) {
    super.think(t); const c = this.cam; if (!c?.phantom) return; const r = this.r; if (r() < c.phantom / 60 / 8) { const lane = r.int(0, KICK); this.push(t + .1, STRIKE, { t: t - .05, lane, limb: lane === KICK ? 'kick' : r.pick(['L', 'R']), velocity: r.range(.2, .7), where: undefined }); }
  }
}
const near = (lane, r) => { const [x, y] = DRUM_LANES[lane].home, o = [0, 1, 2, 3, 4].filter(l => l !== lane).sort((a, b) => dist(a, x, y) - dist(b, x, y)); return o[r() < .75 ? 0 : 1]; };
const dist = (l, x, y) => Math.hypot(DRUM_LANES[l].home[0] - x, DRUM_LANES[l].home[1] - y);
/** Probability per hand pad for a hand at (x, y). */
export function padsAt(x, y, sure = SURE) { const p = []; let s = 0; for (let l = 0; l < HAND_LANES; l++) { const d = dist(l, x, y); s += p[l] = Math.exp(-d * d / (2 * sure * sure)); } return p.map(v => s > 0 ? v / s : .2); }
