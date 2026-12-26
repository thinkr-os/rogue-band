// Weather as pure state: presets, transitions, soaking, drying, snowpack, gusts, lightning and the thunder that follows it. Runs in Node.
import { Emitter } from '../../core/events.js';
import { rng } from '../../core/rng.js';
import { clamp, damp, lerp, smoothstep } from '../../core/math.js';

// clouds: see CLOUD_PARAMS. gloom: how closed the deck is. light: share of daylight that still gets through it. fog: per metre, fogH: e-folding height in metres.
const base = { coverage: .36, type: .9, base: 1.05, thick: 1.5, density: 1, erode: .62, soak: 0, rag: 0, scale: 1, cirrus: .3, gloom: 0, light: 1, fog: .00022, fogH: 26, air: 1, rain: 0, snow: 0, storm: 0, wind: 4.2, gust: .42, swell: .45 };
export const PRESETS = {
  clear: { ...base },
  overcast: { ...base, coverage: .9, type: .38, base: 1.25, thick: 1.1, density: .85, erode: .45, soak: .3, rag: .12, cirrus: .1, gloom: .8, light: .4, fog: .0009, fogH: 40, air: 1.5, wind: 5.5, gust: .5, swell: .6 },
  rain: { ...base, coverage: .97, type: .42, base: .8, thick: 1.7, density: 1, erode: .4, soak: .6, rag: .2, cirrus: 0, gloom: .9, light: .24, fog: .0022, fogH: 40, air: 2, rain: .62, storm: .1, wind: 7.5, gust: .65, swell: .8 },
  storm: { ...base, coverage: 1, type: .72, base: .7, thick: 3.4, density: 1.25, erode: .5, soak: .9, rag: .3, cirrus: 0, gloom: .97, light: .16, fog: .0017, fogH: 34, air: 2, rain: 1, storm: 1, wind: 13, gust: 1, swell: 1 },
  snow: { ...base, coverage: .95, type: .3, base: .7, thick: 1.2, density: .8, erode: .4, soak: .2, rag: .1, cirrus: 0, gloom: .92, light: .5, fog: .0034, fogH: 60, air: 1.6, snow: .8, wind: 3.6, gust: .45, swell: .5 },
  fog: { ...base, coverage: .55, type: .3, base: .5, thick: .6, density: .7, erode: .5, soak: .1, rag: 0, cirrus: .2, gloom: .55, light: .62, fog: .015, fogH: 38, air: 2.5, wind: 1.6, gust: .2, swell: .25 },
};
export const WEATHERS = Object.keys(PRESETS);
const SOUND = 343;

export class Weather extends Emitter {
  constructor({ name = 'clear', seed = 77 } = {}) {
    super(); this.name = name; this.rand = rng(seed); this.now = { ...PRESETS[name] }; this.from = { ...this.now }; this.to = PRESETS[name]; this.t = 1; this.dur = 1;
    this.wetness = 0; this.puddles = 0; this.snowpack = 0; this.gust = this.now.gust; this.wind = this.now.wind;
    this.front = { r: -100, k: 0 }; this.flash = 0; this.strokes = []; this.nextStrike = 6; this.thunder = []; this.clock = 0; this.calmFlash = false;
    this.settle();
  }
  /** Change the weather over `transition` seconds. 0 snaps, ground and all. */
  set(name, { transition = 20 } = {}) {
    if (!PRESETS[name]) throw new Error(`Unknown weather "${name}". Known: ${WEATHERS.join(', ')}`);
    this.name = name; this.from = { ...this.now }; this.to = PRESETS[name]; this.dur = Math.max(1e-3, transition); this.t = transition > 0 ? 0 : 1;
    if (!(transition > 0)) { this.now = { ...this.to }; this.gust = this.now.gust; this.wind = this.now.wind; this.settle(); }
  }
  /** Put the ground where this weather would have left it after a while. */
  settle() { const n = this.now; this.wetness = clamp(n.rain * 1.6 + (n.fog > .01 ? .18 : 0)); this.puddles = clamp(n.rain * 1.05); this.snowpack = clamp(n.snow * 1.2); }

  /** music: {energy, drop, dropped (true on the frame a drop lands), bass}. `soft` 0..1 scales how much of it the weather feels. */
  update(dt, { energy = .35, dropped = false, bass = 0, soft = 1 } = {}) {
    this.clock += dt;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.dur); const f = this.t * this.t * (3 - 2 * this.t);
      // rain and snow start only when the deck has closed, and stop before it opens
      const wet = this.to.rain + this.to.snow > this.from.rain + this.from.snow ? smoothstep(.6, 1, f) : smoothstep(0, .5, f);
      for (const k in this.to) this.now[k] = lerp(this.from[k], this.to[k], k === 'rain' || k === 'snow' || k === 'storm' ? wet : f);
    }
    const n = this.now, lift = (energy - .4) * soft;
    this.gust = damp(this.gust, clamp(n.gust * (1 + lift * .9) + bass * .05 * soft, 0, 1.3), 1.1, dt); this.wind = damp(this.wind, n.wind * (1 + lift * .35), .5, dt);
    if (n.rain > .02) { this.wetness = Math.min(1, this.wetness + dt * n.rain / 16); if (this.wetness > .55) this.puddles = Math.min(clamp(n.rain * 1.05), this.puddles + dt * n.rain / 38); }
    else { this.wetness = damp(this.wetness, n.fog > .01 ? .18 : 0, .016, dt); this.puddles = damp(this.puddles, 0, .011, dt); }
    if (n.snow > .02) this.snowpack = Math.min(1, this.snowpack + dt * n.snow / 60); else this.snowpack = damp(this.snowpack, 0, n.rain > .1 ? .08 : .012, dt);
    if (dropped && soft > 0) this.gustFront(.55 + n.gust * .5);
    this.front.r += dt * (17 + this.front.k * 10); this.front.k = damp(this.front.k, 0, .75, dt);
    this.#lightning(dt, energy, dropped);
    return this;
  }
  /** A visible ring of wind rolling outward from the stage. */
  gustFront(strength = 1) { this.front.r = -4; this.front.k = strength; }

  /** One bolt. Everything about it is decided here, so sky, scene and speakers agree. */
  strike({ azimuth = this.rand.range(-1.9, 1.9), km = this.rand.range(.9, 5.5), power = this.rand.range(.6, 1) } = {}) {
    const dir = [Math.sin(azimuth), 0, -Math.cos(azimuth)], n = this.calmFlash ? 1 : this.rand.int(2, 4), near = clamp(1.25 - km / 7, .22, 1); let t = 0; this.strokes.length = 0;
    for (let i = 0; i < n; i++) { this.strokes.push({ t, k: power * near * (i ? this.rand.range(.35, .9) : 1) * (this.calmFlash ? .22 : 1.35), tau: this.calmFlash ? .5 : this.rand.range(.045, .09) }); t += this.rand.range(.05, .16); }
    this.strokeClock = 0; const delay = km * 1000 / SOUND, bolt = { azimuth, dir, km, power, strength: power * near, near, seed: this.rand.int(1, 1e6), delay, life: t + .28 };
    this.thunder.push({ at: this.clock + delay, km, gain: clamp(1.15 - km / 6.5, .18, 1), pan: clamp(Math.sin(azimuth), -1, 1), azimuth });
    this.emit('lightning', bolt); return bolt;
  }
  #lightning(dt, energy, dropped) {
    const s = this.now.storm;
    if (s > .5) { this.nextStrike -= dt * (.55 + energy * .95) * s; if (this.nextStrike <= 0 || (dropped && this.nextStrike < 90)) { this.strike(dropped ? { km: this.rand.range(.9, 1.7), power: 1, azimuth: this.rand.range(-.7, .7) } : {}); this.nextStrike = this.calmFlash ? this.rand.range(12, 26) : this.rand.range(3.5, 13); } }
    this.strokeClock = (this.strokeClock ?? 1e3) + dt; let f = 0;
    for (const k of this.strokes) { const a = this.strokeClock - k.t; if (a >= 0) f += k.k * (this.calmFlash ? Math.min(1, a / .12) : 1) * Math.exp(-a / k.tau); }
    this.flash = f < .002 ? 0 : f;
    for (let i = this.thunder.length - 1; i >= 0; i--) if (this.thunder[i].at <= this.clock) this.emit('thunder', this.thunder.splice(i, 1)[0]);
  }
}
