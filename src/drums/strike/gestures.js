import { J } from '../joints.js';
/**
 * The two signs a drummer can give: `star` = both hands above the head, `power` = forearms crossed in an X, up in front of the chest. Plain geometry with patience, no training:
 * both must be held still for a moment, and after one has fired the arms have to come down before it can fire again. Drumming crosses the arms too (right hand on the hi-hat, left on the
 * snare), so the X counts only while both forearms point up and cross near their middles, and no hand is moving fast. And nobody gives a sign while hitting: a stroke starts the wait anew.
 * Limits chosen on simulated players of the validation split.
 */
const STAR = 300, POWER = 300, GAP = 110, REST = 350, QUIET = 380, side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
export class Gestures {
  constructor() { this.reset(); }
  reset() { this.since = [0, 0]; this.last = [-1e9, -1e9]; this.armed = [true, true]; this.t = 0; }
  /** b: features.js Body after push(frame), hit: time of the last stroke of a hand. → '' | 'star' | 'power' */
  push(f, b, hit = -1e9) {
    const k = f.kp, s = b.s, x = (i) => k[i * 3], y = (i) => k[i * 3 + 1], c = (i) => k[i * 3 + 2], wl = J.wristL, wr = J.wristR, el = J.elbowL, er = J.elbowR, v = b.v, calm = Math.max(Math.hypot(v[wl * 2], v[wl * 2 + 1]), Math.hypot(v[wr * 2], v[wr * 2 + 1])), sure = c(wl) > .1 && c(wr) > .1 && f.t - hit > QUIET;
    const up = sure && Math.max(y(wl), y(wr)) < y(J.nose) - .2 * s && calm < 6; let cross = false;
    if (sure && !up && c(el) > .1 && c(er) > .1 && calm < 3) {
      const a = side(x(el), y(el), x(wl), y(wl), x(er), y(er)), d = side(x(el), y(el), x(wl), y(wl), x(wr), y(wr)), e = side(x(er), y(er), x(wr), y(wr), x(el), y(el)), g = side(x(er), y(er), x(wr), y(wr), x(wl), y(wl));
      if (a * d < 0 && e * g < 0) { const p = e / (e - g), q = a / (a - d); cross = p > .15 && p < .95 && q > .15 && q < .95 && y(el) - y(wl) > .1 * s && y(er) - y(wr) > .1 * s && Math.abs(y(wl) - y(wr)) < .4 * s; }
    }
    this.t = f.t; return this.#hold(0, up, f.t, STAR) ? 'star' : this.#hold(1, cross, f.t, POWER) ? 'power' : '';
  }
  #hold(i, on, t, need) {
    if (on) { if (t - this.last[i] > GAP) this.since[i] = t; this.last[i] = t; if (this.armed[i] && t - this.since[i] >= need) { this.armed[i] = false; return true; } } else if (t - this.last[i] > REST) this.armed[i] = true; return false;
  }
}
