const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const CENTRE = .06; // seconds from the start of a clap buffer to the middle of the clap
/**
 * The people. They stand in five places in the audience and are heard when something happens: cheers, boos, gasps, chants, and claps on the beat.
 * There is no murmur underneath and nobody shouts for no reason: a loop of it under a whole song was a whoosh and a gurgle.
 */
export class Crowd {
  constructor(ctx, sounds, space, { out, send, clock }) {
    Object.assign(this, { ctx, sounds, space, clock }); this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(out); this.wet = ctx.createGain(); this.wet.gain.value = .3; this.bus.connect(this.wet).connect(send);
    this.mood = .5; this.shown = .5; this.excite = 0; this.anger = 0; this.clapping = false; this.want = 0; this.lastMood = -1e9; this.level = 0; this.beats = null; this.next = 0; this.pulses = []; this.spots = [];
    this.#build(); space.listeners.push(() => this.#build());
  }
  #build() {
    const at = this.space.crowdAt.slice(0, 6), key = at.join('|') + this.space.hrtf; if (key === this.key) return; this.key = key; const t = this.ctx.currentTime;
    for (const s of this.spots) { s.sum.gain.setTargetAtTime(0, t, .15); setTimeout(() => s.sum.disconnect(), 1300); }
    this.spots = at.map((pos) => { const sum = this.ctx.createGain(), lp = this.ctx.createBiquadFilter(), p = this.space.panner(pos, { ref: 7, rolloff: .65 }); lp.type = 'lowpass'; lp.frequency.value = 14000; lp.Q.value = .5; sum.gain.value = 1.5 / Math.sqrt(at.length); sum.connect(lp).connect(p).connect(this.bus); return { pos, sum, lp, p }; });
  }
  /** The contract's crowd(): mood 0..1, cheer/boo = strength of a one-shot, clap = true/false to clap along, or a number for one clap. */
  set({ mood, cheer, boo, clap, chant, gasp } = {}) {
    const now = performance.now();
    if (mood !== undefined) { this.mood = clamp(mood); if (now - this.lastMood < 1500 && now - this.lastMood > 180) this.pulses.push(now); else this.pulses.length = 0; if (this.pulses.length > 9) this.pulses.shift(); this.lastMood = now; }
    if (cheer) { const s = cheer === true ? 1 : clamp(cheer); this.excite = Math.max(this.excite, s * .45); this.#say(s > .6 ? 'cheer' : 'cheerSmall', .45 + .55 * s, 2); }
    if (boo) { const s = boo === true ? 1 : clamp(boo); this.anger = Math.max(this.anger, s * .4); this.#say('boo', .45 + .55 * s, 2); }
    if (gasp) this.#say('gasp', gasp === true ? .8 : gasp, 1); if (chant) this.#say(typeof chant === 'string' ? chant : 'hey', .9, 2);
    if (typeof clap === 'number') this.#say('claps', clap, 2); else if (clap !== undefined) { this.clapping = !!clap; this.next = 0; }
  }
  /** Fire a group sound from n spots. `when` is context time. */
  #say(name, gain, n = 1, when = 0) { const s = [...this.spots].sort(() => Math.random() - .5).slice(0, n); for (const x of s) this.sounds.play(name, { gain: gain * (n > 1 ? .75 : 1), when: when && when + Math.random() * .008, out: x.sum, wet: 0 }); }
  setBeats(beats, per = 4, first = 0) { this.beats = beats?.length > 1 ? beats : null; this.per = per; this.first = first; this.next = 0; }
  /** Every 40 ms. song = {playing, pos, rate, lead(songTime) -> context time} */
  tick(dt, song) {
    const now = performance.now(), t = this.ctx.currentTime, alive = song.playing || now - this.lastMood < 3500, target = alive ? 1 : song.paused ? .35 : 0;
    this.level += (target - this.level) * (1 - Math.exp(-dt / (alive ? .7 : .5))); if (this.level < .002 && !alive) this.level = 0; this.excite *= Math.exp(-dt / 3.2); this.anger *= Math.exp(-dt / 3.5); this.shown += (clamp(this.mood + this.excite - this.anger) - this.shown) * (1 - Math.exp(-dt / .5));
    this.bus.gain.setTargetAtTime(this.level, t, .06); if (this.level === 0) return;
    for (const s of this.spots) s.lp.frequency.setTargetAtTime(this.space.cutoff(s.pos), t, .08);
    this.#rhythm(t, song);
  }
  #rhythm(t, song) {
    const auto = this.shown > .9, on = this.clapping || auto; if (!on) return; const g = this.clapping ? .9 : .5;
    if (this.beats && song.playing) {
      const b = this.beats; let lo = 0, hi = b.length; while (lo < hi) { const k = (lo + hi) >> 1; if (b[k] < song.pos) lo = k + 1; else hi = k; }
      for (let i = lo; i < b.length && i < lo + 4; i++) { const when = song.lead(b[i]) - CENTRE; if (when > t + .25) break; if (i < this.next || when < t - .01) continue; this.next = i + 1; this.#hit((((i - this.first) % this.per) + this.per) % this.per, (b[i + 1] ?? b[i] + .5) - b[i], g, when); }
    } else if (this.pulses.length > 3) {
      // no chart: the app reports mood on every beat, which is a pulse we can extrapolate
      const p = this.pulses, gaps = p.slice(1).map((v, i) => v - p[i]).sort((a, b) => a - b), gap = gaps[gaps.length >> 1], at = p[p.length - 1] + gap, when = this.clock.at(at) - CENTRE; if (when - t < .25 && when > t && at - this.next > gap * .5) { this.next = at; this.beat = (this.beat || 0) + 1; this.#hit(this.beat % 4, gap / 1000, g, when); }
    }
  }
  /** Fast songs get claps on two and four, slow ones on every beat. The odd bar gets a shout. */
  #hit(inBar, gap, g, when) { if (gap > .42 || inBar % 2 === 1) this.#say('claps', g * (inBar % 2 ? 1 : .8), 2, when); if (inBar === 0 && this.clapping && this.shown > .75 && Math.random() < .3) this.#say('hey', .7, 2, when + CENTRE - .04); }
}
