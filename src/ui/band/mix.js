/**
 * The singer's side of the sound while a song runs: how loud the original singer stays, how much further they go down while a microphone hears them out of
 * the speakers, the key, and hearing yourself. Everything goes through app.audio and app.ear; what a song or an ear cannot do is left alone.
 * Setting the same values from somewhere else does no harm, both sides only remember the last one.
 */
export class SingMix {
  #g = -1; /** last value handed over */ #sent = -1; #seats = []; #mon = new Map();
  constructor(ctx, rig) { this.app = ctx.app; this.S = ctx.S; this.rig = rig; }
  /** singers: player numbers with a microphone. key: semitones. Without singers the recording gets its voice back. */
  start(singers, key = 0) { this.#seats = singers; this.#g = this.#sent = -1; if (!singers.length) return this.stop(); const a = this.app.audio; if (a?.key !== undefined && a.key !== key) a.setKey?.(key); this.update(1); }
  /** Down quickly, up slowly, so a wobbling estimate is never heard as one. */
  update(dt) {
    if (!this.#seats.length) return; const want = Math.max(0, this.S.get('vocalGuide') ?? 1) * (this.S.get('vocalAutoDuck') !== false ? this.rig.duck(this.#seats) : 1), was = this.#g < 0 ? want : this.#g, g = want < was ? Math.max(want, was - dt * 1.6) : Math.min(want, was + dt * .4);
    this.#g = g; if (Math.abs(g - this.#sent) > .008 || (g === want && g !== this.#sent)) { this.#sent = g; this.app.audio?.setPartGain?.('vocals', g); }
    for (const p of this.#seats) { const on = !!this.S.get('vocalMonitor') && !!this.rig.seats.get(p)?.running; if (on !== !!this.#mon.get(p)) { this.#mon.set(p, on); this.rig.ear?.monitor?.(p, on ? .8 : 0); } }
  }
  stop() { this.#seats = []; this.#g = this.#sent = -1; for (const [p, on] of this.#mon) if (on) this.rig.ear?.monitor?.(p, 0); this.#mon.clear(); this.app.audio?.setPartGain?.('vocals', 1); }
  get gain() { return this.#g; }
}
