/**
 * Calls fn about every 2 ms without hogging the main thread. Nested setTimeout is clamped to 4-5 ms, but a timeout started from a MessageChannel task is not,
 * and unlike a pure MessageChannel loop the thread is idle in between. (scheduler.postTask with user-blocking priority starves the page.)
 */
export class Ticker {
  constructor(fn) { this.fn = fn; this.running = false; this.fast = false; this.timer = 0; this.stats = { ticks: 0, costMs: 0, maxMs: 0, since: 0 }; }
  start() {
    if (this.running) return; this.running = true; this.stats.since = performance.now();
    if (typeof MessageChannel !== 'undefined') { this.ch = new MessageChannel(); this.ch.port1.onmessage = () => { if (this.running) this.timer = setTimeout(this.tick, 2); }; this.ch.port1.unref?.(); this.ch.port2.unref?.(); }
    this.tick();
  }
  stop() { this.running = false; clearTimeout(this.timer); this.ch?.port1.close(); this.ch = null; }
  /** Fast while a controller is present, slow (8 Hz) when there is nothing to poll. */
  setFast(on) { if (on === this.fast) return; this.fast = on; if (on && this.running) { clearTimeout(this.timer); this.next(); } }
  next() { if (this.fast && this.ch) this.ch.port2.postMessage(0); else this.timer = setTimeout(this.tick, this.fast ? 1 : 120); }
  tick = () => {
    if (!this.running) return;
    const t0 = performance.now();
    try { this.fn(t0); } catch (e) { console.error('[input]', e); }
    const c = performance.now() - t0, s = this.stats; s.ticks++; s.costMs += c; if (c > s.maxMs) s.maxMs = c;
    if (this.running) this.next();
  };
  /** {hz, avgUs, cpuPercent, maxMs} since the last reset. */
  report(reset = false) { const s = this.stats, el = performance.now() - s.since, r = { hz: s.ticks / el * 1000, avgUs: s.costMs / Math.max(1, s.ticks) * 1000, cpuPercent: s.costMs / el * 100, maxMs: s.maxMs }; if (reset) this.stats = { ticks: 0, costMs: 0, maxMs: 0, since: performance.now() }; return r; }
}

/**
 * When did this HID report really arrive? Chrome stamps it when the page gets to it, so a long frame makes it late.
 * `lastIdle` is the last moment the main thread was known to be free. Devices that stream at a steady rate can be placed exactly.
 */
export class ReportClock {
  constructor() { this.prev = -1; this.gaps = new Float32Array(32); this.n = 0; this.period = 0; this.draining = false; this.lastArrival = -1; }
  stamp(arrival, lastIdle) {
    if (this.prev < 0) { this.prev = this.lastArrival = arrival; return arrival; }
    const P = this.period, gap = arrival - this.lastArrival, next = this.prev + P; let t = arrival;
    if (this.draining && gap < Math.max(1, P * .7)) t = P ? Math.min(arrival, next) : (this.prev + arrival) / 2;       // still working through the queue
    else if (arrival - lastIdle > 3.5) {
      // Somewhere between lastIdle and now. A steady stream says exactly where, unless it had already skipped a beat.
      this.draining = true; t = P && next > lastIdle - P * .5 ? Math.min(arrival, Math.max(next, lastIdle)) : (Math.max(lastIdle, this.prev) + arrival) / 2;
    } else { this.draining = false; this.#gap(gap); }
    if (P && arrival - t < P * .5) this.draining = false;
    this.lastArrival = arrival; return this.prev = Math.max(t, this.prev);
  }
  #gap(g) {
    this.gaps[this.n++ & 31] = g; if (this.n < 24 || this.n & 15) return;
    const s = Float32Array.from(this.gaps.subarray(0, Math.min(32, this.n))).sort(), m = s[s.length >> 1];
    this.period = m > .4 && m < 40 && s[Math.floor(s.length * .85)] < m * 1.6 ? m : 0;
  }
}
