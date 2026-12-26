/**
 * Strum switch cleanup with zero added latency: a press is accepted at once and only impossible follow-ups are dropped.
 * 14 strums a second is one press every 71 ms (142 ms per direction), so the limits below are far from real playing.
 */
export class StrumGate {
  constructor({ same = 40, gap = 16, opposite = 26 } = {}) {
    Object.assign(this, { same, gap, opposite }); this.down = [-1e9, -1e9]; this.up = [-1e9, -1e9]; this.level = [false, false]; this.bounces = 0;
    this.guard = false; this.blips = 0; this.recoil = null;
  }
  /** dir -1 up / +1 down. Returns true if this press is a real strum now. */
  press(dir, t) {
    const d = dir > 0 ? 1 : 0, o = 1 - d; this.level[d] = true;
    if (t - this.down[d] < this.same || t - this.up[d] < this.gap || t - this.down[o] < this.opposite) { this.bounces++; return false; }
    this.down[d] = t; if (t - this.up[o] >= 30) return true;
    this.recoil = { dir, d, t, held: this.guard }; return !this.guard;
  }
  release(dir, t) { const d = dir > 0 ? 1 : 0; this.level[d] = false; this.up[d] = t; }
  /**
   * A bar that springs past its centre taps the other switch for a few ms after every stroke. Presses that follow a release of the other side closely are
   * looked at again after 18 ms; once several turned out to be such taps, new ones are held back until they have lasted. Returns a held press that proved real, with its original time.
   */
  due(now) {
    const r = this.recoil; if (!r || now - r.t < 18) return null; this.recoil = null; const real = this.level[r.d];
    this.blips = Math.max(0, Math.min(8, this.blips + (real ? -1 : 1))); if (this.blips >= 4) this.guard = true; else if (!this.blips) this.guard = false;
    if (!real) { this.bounces++; return null; } return r.held ? r : null;
  }
}

/** Contact chatter lockout for buttons: the first edge passes immediately, then the button is deaf for a few ms and re-synced after. */
export class EdgeLock {
  constructor(n, ms = 5) { this.at = new Float64Array(n).fill(-1e9); this.ms = ms; }
  accept(i, t) { if (t - this.at[i] < this.ms) return false; this.at[i] = t; return true; }
}
