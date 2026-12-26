import { clamp } from '../core/math.js';
const DEAD = .04;

/**
 * Whammy bar on any axis: any rest value, either direction. Learned rest/max come from the wizard; with nulls it learns as you play.
 * `idle`: some guitars report a third value when the bar has not been touched for a second or two (Rock Band: 0x7F while the bar really runs 0..255).
 */
export class WhammyAxis {
  constructor({ rest = null, max = null, idle = null } = {}) {
    this.auto = rest == null; this.rest = rest; this.far = max; this.dir = max != null && rest != null ? Math.sign(max - rest) : 0; this.idle = idle;
    this.value = 0; this.first = null; this.alive = false; this.prev = null; this.stillAt = null; this.stillSince = 0; this.restDwell = 0; this.idling = false;
  }
  update(v, t) {
    if (this.first === null) { this.first = v; this.stillAt = v; this.stillSince = t; if (this.auto) this.#adopt(v); }
    if (Math.abs(v - this.first) > .004) this.alive = true;
    if (Math.abs(v - this.stillAt) > .02) { this.stillAt = v; this.stillSince = t; }
    const still = t - this.stillSince;
    if (this.auto) this.#learnRest(v, still);
    if (this.idle != null && Math.abs(v - this.idle) < .012) {
      // A real bend passes through this value; a reset jumps to it or parks on it.
      if (this.idling || still > 120 || (this.prev != null && Math.abs(v - this.prev) > .25 * Math.abs((this.far ?? 1) - this.rest))) { this.idling = true; this.prev = v; return this.value = 0; }
    } else this.idling = false;
    this.prev = v;
    if (!this.dir && Math.abs(v - this.rest) > .14) { this.dir = Math.sign(v - this.rest); this.far = this.rest + this.dir * .65; }
    // A dongle whose guitar is still asleep reports constant zeros. That is not a bent whammy bar.
    if (!this.dir || !this.alive) return this.value = 0;
    if ((v - this.far) * this.dir > 0) this.far = v;
    const x = (v - this.rest) / (this.far - this.rest);
    if (still > 1000 && Math.abs(x) < .12) this.rest += (v - this.rest) * .02;
    return this.value = clamp((x - DEAD) / (1 - 2 * DEAD));
  }
  #adopt(v) { this.rest = v; this.restDwell = 0; this.dir = v < -.5 ? 1 : v > .5 ? -1 : 0; this.far = this.dir ? v + this.dir * 1.3 : null; }
  #learnRest(v, still) {
    if (Math.abs(v - this.rest) < .06) this.restDwell = Math.max(this.restDwell, still);
    else if (still > 700 && still > this.restDwell) { const f = v; this.#adopt(f); this.restDwell = still; }
  }
}

/**
 * Tilt sensor: accelerometer axis (noisy, drifting, either polarity) or a plain switch. Low-passed so strumming hard or bumping the guitar does nothing;
 * raising the neck and holding it for a moment activates. 0 = playing position, 1 = learned raised pose.
 */
export class TiltTracker {
  constructor({ rest = null, max = null, noise = 0 } = {}) {
    this.rest0 = rest; this.rest = rest; this.span = max != null ? max - (rest ?? 0) : null; this.noise = noise;
    this.tau = clamp(40 + noise * 120, 40, 110);
    this.raw = null; this.y = null; this.t = null; this.value = 0; this.active = false; this.since = null; this.boot = [];
  }
  /** New sensor value. Returns true on the activation edge, like step(). */
  push(v, t, threshold) { let edge = false; if (this.raw === null) { this.y = v; this.t = t; } else edge = this.step(t, threshold); this.raw = v; return edge; }
  /** Advance the filter to time t. Call on every tick as well: a steady axis sends no new frames. Returns true on the activation edge. */
  step(t, threshold = .6) {
    if (this.raw === null || t <= this.t) return false;
    const dt = Math.min(200, t - this.t); this.t = t;
    if (this.rest === null) { this.boot.push(this.raw); this.bootT = (this.bootT ?? 0) + dt; if (this.bootT < 500) return false; this.boot.sort((a, b) => a - b); this.rest = this.rest0 = this.y = this.boot[this.boot.length >> 1]; this.boot = null; }
    const span = this.span ?? .8, norm = (v) => this.span === null ? Math.abs(v - this.rest) / span : (v - this.rest) / span;
    // Clip before filtering: some sensors flip to the opposite rail when raised past their range.
    const lo = Math.min(this.rest - .5 * span, this.rest + 1.25 * span), hi = Math.max(this.rest - .5 * span, this.rest + 1.25 * span);
    this.y += (clamp(this.raw, lo, hi) - this.y) * (1 - Math.exp(-dt / this.tau));
    const n = this.value = norm(this.y); this.value = clamp(n);
    if (!this.active && Math.abs(n) < .3) { const lim = .25 * Math.abs(span); this.rest = clamp(this.rest + (this.y - this.rest) * (1 - Math.exp(-dt / 20000)), this.rest0 - lim, this.rest0 + lim); }
    const want = this.active ? n > threshold - .22 : n >= threshold;
    if (want === this.active) { this.since = null; return false; }
    this.since ??= t;
    if (t - this.since < (this.active ? 140 : 60)) return false;
    this.active = want; this.since = null; return want;
  }
}
