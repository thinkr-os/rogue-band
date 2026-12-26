/**
 * Chart time of the sound leaving the speakers, for any performance.now() instant. Two mappings are chained:
 *   performance time → AudioContext time at the output   (the audio engine's OutputClock, so live and library songs share one calibration)
 *   AudioContext time → chart time                       (anchors posted by the worklet whenever playback starts, stops or changes speed)
 * Nothing here depends on frames, so input is judged on its own timestamp.
 * `after`: seconds the engine adds behind the worklet (its limiter looks ahead).
 */
export class LiveClock {
  constructor(output, { delay, sampleRate, after = 0 }) { this.output = output; this.sr = sampleRate; this.after = after; this.anchors = [{ time: -Infinity, pos: -delay, rate: 0 }]; this.last = -Infinity; }
  anchor({ frame, pos, rate }) {
    const a = this.anchors, time = frame / this.sr; while (a.length > 1 && a.at(-1).time >= time) a.pop();
    a.push({ time, pos, rate }); if (a.length > 64) { a.splice(0, 32); a[0] = { ...a[0], time: -Infinity, rate: 0 }; }
  }
  /** Chart time at a performance.now() timestamp. Works for past inputs and slightly into the future. */
  at(perfMs) { const t = this.output.at(perfMs) - this.after, a = this.anchors; let i = a.length - 1; while (i > 0 && a[i].time > t) i--; const k = a[i]; return k.rate ? k.pos + (t - k.time) * k.rate : k.pos; }
  /** Chart time now. Never runs backwards. */
  now() { const p = performance.now(); this.output.holdSnap = this.anchors.at(-1).rate > 0; this.output.poll(p); const v = this.at(p); return this.last = v > this.last || v < this.last - .5 ? v : this.last; }
  /** The next reading may be earlier than the last one (resume with a lead-in). */
  release() { this.last = -Infinity; }
}
