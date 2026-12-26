/**
 * Raises quiet captures (site volume slider low, app turned down in the Windows mixer) to a normal playing level. Never lowers.
 * Works on 128-frame blocks measured seconds before they are heard, so the gain has settled by the time anything is audible.
 */
export class AutoGain {
  constructor(sampleRate, { targetDb = -17, maxDb = 42 } = {}) { this.perBlock = 128 / sampleRate; this.targetDb = targetDb; this.maxDb = maxDb; this.ms = 0; this.top = -120; this.wantDb = 0; this.outDb = 0; this.heard = 0; }
  /** Feeds one block's mean square (of un-gained input). */
  measure(ms) {
    this.ms += (ms - this.ms) * Math.min(1, this.perBlock / .3); const db = 10 * Math.log10(this.ms + 1e-12);
    if (db > -75) { this.heard += this.perBlock; this.top = db > this.top ? db : Math.max(db, this.top - this.perBlock * .5); }
    const need = this.top < -100 ? 0 : Math.max(0, Math.min(this.maxDb, this.targetDb - this.top));
    if (need < 5) this.wantDb = 0; else if (Math.abs(need - this.wantDb) > 2.5) this.wantDb = need;      // ordinary masters stay bit-exact, small wobbles never pump
  }
  /** Gain for the charter: applied at once. */
  get now() { return 10 ** (this.wantDb / 20); }
  /** Gain for the listener: 8 dB per second, call once per block. Unity until something was heard. */
  next() { const d = this.wantDb - this.outDb, m = this.perBlock * 8; this.outDb += d > m ? m : d < -m * 3 ? -m * 3 : d; return this.outDb === 0 ? 1 : 10 ** (this.outDb / 20); }
  settle() { this.outDb = this.wantDb; }
}
