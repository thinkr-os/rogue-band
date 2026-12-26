/**
 * The display's refresh rate from the timestamps of its frames. A missed refresh shows up as an interval twice or three times as long, and on a
 * machine that is busy with something else most of them can be missed for a while. That must never pass for a slower display: every budget hangs on this rate.
 */
const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 175, 180, 200, 240, 280, 300, 360];
export const nearRate = (hz) => RATES.reduce((b, v) => Math.abs(v - hz) < Math.abs(b - hz) ? v : b, 60);
/** The shortest interval that keeps coming back, in the unit given. A few early or odd ones do not count. */
export function beat(list) { const a = [...list].sort((x, y) => x - y), q = a[Math.floor(a.length * .2)]; let n = 0, sum = 0; for (const v of a) if (v > q * .8 && v < q * 1.25) { sum += v; n++; } return n ? sum / n : q; }
export class RefreshMeter {
  constructor(hz = 60, window = 90) { this.hz = hz; this.window = window; this.a = []; this.seen = 0; this.runs = 0; this.fps = 0; }
  /** raw: seconds since the last frame, busyMs: what a frame costs the busier of CPU and GPU. Returns the display's rate. */
  add(raw, busyMs = 0) {
    const a = this.a; a.push(raw); if (a.length < this.window) return this.hz; const n = a.length, iv = beat(a); this.fps = n / a.reduce((x, y) => x + y); const rate = nearRate(1 / iv); let early = 0, odd = 0; for (const v of a) { if (v < iv * .8) early++; if (v > iv * 1.1) odd++; } a.length = 0;
    if (rate === this.hz) { this.runs = 0; return this.hz; } if (rate !== this.seen) { this.seen = rate; this.runs = 0; } this.runs++;
    if (rate > this.hz) { if (this.runs >= 2) this.#set(rate); return this.hz; } // nothing makes a display look faster than it is
    const times = iv * this.hz, whole = Math.abs(times - Math.round(times)) < .015 * Math.round(times), calm = early <= n * .02 && odd <= n * .08 && busyMs < iv * 400; // evenly slow, and not for want of time
    if (!calm) this.runs = 0; else if (this.runs >= (whole ? 16 : 3)) this.#set(rate); return this.hz; // an exact half or third of the known rate is far more likely a missed refresh
  }
  #set(rate) { this.hz = rate; this.seen = this.runs = 0; }
}
