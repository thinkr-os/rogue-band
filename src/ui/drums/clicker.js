import { OutputClock } from '../../audio/clock.js';
/**
 * The band for the soundcheck and the practice pad: a click you cannot miss and a bass line that makes hitting on it feel like something.
 * Everything is scheduled on the audio clock, for the moment it leaves the speakers, so a beat's `t` is when the player hears it.
 */
const RIFF = [0, 0, 3, 0, 5, 3, 0, -2], E1 = 41.2;
export class Clicker {
  constructor(app) { this.app = app; this.live = new Set(); this.clock = null; }
  get ctx() { return this.app.audio?.ctx || this.app.audio?.context || null; }
  open() { const c = this.ctx; if (!c) return false; if (this.bus?.context !== c) { this.clock = new OutputClock(c); this.bus = new GainNode(c, { gain: .5 * (this.app.settings.get('volMaster') ?? 1) + .12 }); this.low = new BiquadFilterNode(c, { type: 'lowpass', frequency: 620, Q: .8 }); this.low.connect(this.bus); this.bus.connect(c.destination); } this.bus.gain.setTargetAtTime(.5 * (this.app.settings.get('volMaster') ?? 1) + .12, c.currentTime, .01); this.poll(); return true; }
  poll() { this.clock?.poll(); }
  #osc(f, type, t, a, d, to) { const c = this.ctx, o = new OscillatorNode(c, { frequency: f, type }), e = new GainNode(c, { gain: 0 }); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a, t + .002); e.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(e).connect(to); o.start(t); o.stop(t + d + .03); this.live.add(o); o.onended = () => { this.live.delete(o); e.disconnect(); }; }
  /** clicks: [{t: performance.now() ms, n: beat number, negative while counting in}]. `n0` keeps the riff going from step to step. */
  play(clicks, { bass = true, soft = false, n0 = 0 } = {}) {
    if (!this.open()) return; for (let i = 0; i < 3; i++) this.poll(); const now = performance.now(), base = this.clock.at(now), c = this.ctx;
    clicks.forEach((k, i) => { const t = base + (k.t - now) / 1000; if (t < c.currentTime + .004) return; const one = (n0 + i) % 4 === 0, g = soft ? .12 : .42; this.#osc(one ? 2100 : 1500, 'square', t, g * .55, .03, this.bus); this.#osc(180, 'sine', t, g, .05, this.bus); if (bass) this.#osc(E1 * 2 * 2 ** (RIFF[(n0 + i) % 8] / 12), 'sawtooth', t, .3, .34, this.low); });
  }
  stop() { for (const o of this.live) try { o.onended = null; o.stop(); o.disconnect(); } catch { } this.live.clear(); if (this.bus) { const b = this.bus, c = this.ctx; b.gain.setTargetAtTime(0, c.currentTime, .008); } }
}
