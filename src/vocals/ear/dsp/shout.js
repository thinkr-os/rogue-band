/**
 * The shout that fires Villainy: much louder than this singer sings, bright the way only a raised voice is, and held for a sixth of a second.
 * A pop on the microphone is loud but dark and short; a belted note is bright but near the singer's usual level.
 */
export class Shout {
  constructor() { this.usual = NaN; this.on = 0; this.rest = 0; this.value = 0; this.strength = 0; this.n = 0; this.armed = true; }
  /** db: loudness of the voice, tilt: dB of 1–4 kHz against 100–1000 Hz, over: dB above noise and bleed. Returns true once per shout. */
  step(db, tilt, over, voiced, clarity) {
    if (this.rest > 0) this.rest--; const usual = Number.isNaN(this.usual) ? -30 : this.usual, loud = db - usual, hit = over > 14 && loud > 8 && tilt > -7.5 && db > -34;
    // what is usual follows the singing, quickly at first, and never learns from a shout
    if (voiced && !hit && clarity > .5) { this.n++; const k = Math.max(.004, 1 / (this.n + 1)); this.usual = Number.isNaN(this.usual) ? db : this.usual + (db - this.usual) * (db > this.usual ? k * 2 : k); }
    this.on = hit ? Math.min(30, this.on + 1) : Math.max(0, this.on - 2); if (!this.on) this.armed = true; if (hit) this.strength = Math.max(this.strength, Math.min(1, (loud - 8) / 14 * .6 + .4)); else if (!this.on) this.strength = 0; this.value = this.on ? Math.min(1, this.on / 20) * this.strength : 0;
    if (this.on >= 20 && this.armed && !this.rest) { this.rest = 60; this.armed = false; return true; } return false;
  }
}
