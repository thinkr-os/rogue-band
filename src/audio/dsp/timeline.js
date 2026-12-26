/**
 * The song clock. A list of segments mapping output frames (AudioContext frame count) to song position (samples).
 * The main thread writes segments slightly in the future and hands copies to the audio thread; both evaluate the same
 * maths, so what is judged and what is heard cannot drift apart, whatever the message latency was.
 *
 * Segment: {id, f0, p0, r0, r1, glide, loop:[a,b]|null, fade:[p,q]|null, jump:boolean, on:boolean}
 *   position runs from p0 at frame f0; rate goes linearly from r0 to r1 over `glide` frames and then holds.
 *   on = audible. jump = position is discontinuous at f0. fade = song-position range over which the music fades in (lead-in).
 */
export class Timeline {
  constructor() { this.clear(); }
  clear() { this.segs = [{ id: 0, f0: -Infinity, p0: 0, r0: 0, r1: 0, glide: 0, loop: null, fade: null, jump: true, on: false }]; }
  push(s) { const a = this.segs; while (a.length && a[a.length - 1].f0 >= s.f0) a.pop(); a.push(s); return s; }
  /** Forget segments that ended before frame f. */
  prune(f) { while (this.segs.length > 1 && this.segs[1].f0 <= f) this.segs.shift(); }
  at(f) { const a = this.segs; let i = a.length - 1; while (i > 0 && a[i].f0 > f) i--; return a[i]; }
  get last() { return this.segs[this.segs.length - 1]; }
  static raw(s, f) { const x = f - s.f0; if (!(x > 0) || x === Infinity) return s.p0; return x < s.glide ? s.p0 + s.r0 * x + (s.r1 - s.r0) * x * x / (2 * s.glide) : s.p0 + (s.r0 + s.r1) * .5 * s.glide + s.r1 * (x - s.glide); }
  static wrap(s, p) { const l = s.loop; return l && p >= l[1] && s.p0 < l[1] ? l[0] + (p - l[0]) % (l[1] - l[0]) : p; }
  pos(f) { const s = this.at(f); return Timeline.wrap(s, Timeline.raw(s, f)); }
  rate(f) { const s = this.at(f), x = f - s.f0; return x < 0 ? s.r0 : x < s.glide ? s.r0 + (s.r1 - s.r0) * x / s.glide : s.r1; }
  /** Completed loop passes at frame f. */
  laps(f) { const s = this.at(f), l = s.loop, p = Timeline.raw(s, f); return l && p >= l[1] && s.p0 < l[1] ? Math.floor((p - l[0]) / (l[1] - l[0])) : 0; }
}
