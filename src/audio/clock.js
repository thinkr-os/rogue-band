const RING = 64, AWAY = .02, AGREE = 10;
/**
 * performance.now() -> the AudioContext time leaving the speakers at that instant.
 * The browser reports (context time, wall time) pairs that already include device latency but wander by a fraction of a millisecond
 * per callback. The offset between the two clocks is nearly constant, so: median of recent offsets, then a slow slew towards it.
 * A suspended context shows up as a large lasting error and is followed quickly. When the sound has moved to another output, a run of readings agrees with each other and
 * not with the past: what is heard has jumped, so this jumps with it. One odd reading never does that.
 */
export class OutputClock {
  constructor(ctx) { this.ctx = ctx; this.ring = new Float64Array(RING); this.sort = new Float64Array(RING); this.n = 0; this.last = 0; this.off = NaN; this.t = 0; this.holdSnap = this.real = false; this.apart = 0; this.lo = this.hi = 0; ctx.addEventListener?.('statechange', () => { this.n = 0; }); }
  /** Best single estimate right now, without history. */
  #sample() {
    const ctx = this.ctx, now = performance.now(); let ts = null; try { ts = ctx.getOutputTimestamp?.(); } catch { }
    if (ts && ts.performanceTime > 0 && ts.contextTime > 0) { const o = ts.contextTime - ts.performanceTime / 1000, lag = ctx.currentTime - (o + now / 1000); if (lag > -.03 && lag < 1) { this.real = true; return [o, ts.performanceTime]; } }
    return [ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || .02) - now / 1000, now];
  }
  poll(now = performance.now()) {
    if (this.ctx.state !== 'running') return;
    const had = this.real, [o, at] = this.#sample(); if (this.real && !had) { this.n = 0; } // the estimates before the first true reading are worth nothing
    if (at !== this.last) {
      this.last = at; this.ring[this.n++ % RING] = o; const far = Math.abs(o - this.off) > AWAY; if (!far) this.apart = 0; else if (!this.apart++) this.lo = this.hi = o; else { this.lo = Math.min(this.lo, o); this.hi = Math.max(this.hi, o); if (this.hi - this.lo > AWAY / 2) { this.apart = 1; this.lo = this.hi = o; } }
      if (this.apart >= AGREE) { const l = []; for (let i = 1; i <= AGREE; i++) l.push(this.ring[(this.n - i) % RING]); this.ring.set(l); this.n = AGREE; this.apart = 0; this.off = l.sort((a, b) => a - b)[AGREE >> 1]; this.moves = (this.moves || 0) + 1; }
    } if (!this.n) return;
    const k = Math.min(this.n, RING), s = this.sort.subarray(0, k); s.set(this.ring.subarray(0, k)); s.sort(); const m = k & 1 ? s[k >> 1] : (s[k / 2 - 1] + s[k / 2]) / 2, dt = Math.min(.25, (now - this.t) / 1000); this.t = now;
    if (!(Math.abs(m - this.off) < .25) || ((!this.holdSnap || this.n < 6) && (this.n < 40 || Math.abs(m - this.off) > .004))) { this.off = m; return; }
    const e = m - this.off, lim = Math.abs(e) > .008 ? .04 : .001; this.off += Math.max(-lim * dt, Math.min(lim * dt, e * (1 - Math.exp(-dt * 2))));
  }
  /** Context seconds audible at wall time `ms`. */
  at(ms) { if (this.off !== this.off) { const [o] = this.#sample(); return Math.max(0, Math.min(this.ctx.currentTime, o + ms / 1000)); } return Math.min(this.ctx.currentTime + .02, this.off + ms / 1000); }
}
