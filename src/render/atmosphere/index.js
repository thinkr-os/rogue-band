// createAtmosphere: sky, light, clouds, weather, wind and nature behind one update(show).
import * as THREE from 'three/webgpu';
import { positionWorld, uniform } from 'three/tsl';
import { Emitter } from '../../core/events.js';
import { settings } from '../../core/settings.js';
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { TIERS, WINDOW } from './tiers.js';
import { WEATHER, SKY, WIND, SHELTER, FAR } from './shared.js';
import { solve, starRotation, dayLength } from './sky/ephemeris.js';
import { luminance } from './sky/physics.js';
import { SkyLUT } from './sky/lut.js';
import { Clouds } from './sky/clouds.js';
import { createSkyModel, createSkyUniforms } from './sky/dome.js';
import { createStars } from './sky/stars.js';
import { SkyEnv } from './sky/env.js';
import { Fog } from './fog.js';
import { Weather, WEATHERS } from './weather.js';
import { Ocean } from './nature/ocean.js';
import { createHeadland, turfColor, groundMaterial } from './nature/headland.js';
import { Grass } from './nature/grass.js';
import { Plants } from './nature/plants.js';
import { Flags } from './nature/flags.js';
import { Pool } from './nature/pool.js';
import { bakeShelter } from './shelter.js';
import { EYE } from './fx/swarm.js';
import { Rain } from './fx/rain.js';
import { Snowfall, Motes, Mist, Litter, Fireflies, Embers } from './fx/drift.js';
import { Lightning } from './sky/lightning.js';
import { setWeather as tellMaterials } from '../materials/globals.js';

export { WEATHERS, WEATHER, SKY, WIND, SHELTER, createHeadland, turfColor, groundMaterial };
export * from './shared.js';
const V3 = THREE.Vector3;
/** Venues under the open sky. Everything else only has windows. */
export const OUTDOORS = new Set(['coast', 'cabin', 'lookout']);

export function createAtmosphere(opts) { return new Atmosphere(opts); }

export class Atmosphere extends Emitter {
  /**
   * engine: {renderer, camera}. venue: its id; those in OUTDOORS have sky, sea and weather, anything else gets mode 'window' (dome and moonlight, nothing more).
   * hours, weather: starting state. reach: metres the key light's shadows should cover. Costs nothing on the GPU until attach().
   */
  constructor({ engine, tier = engine.tier || 'high', venue = 'coast', mode = OUTDOORS.has(venue) ? 'outdoor' : 'window', hours = mode === 'window' ? 23 : 17.6, weather = 'clear', reach = 70, seed = 77, moonPhase = .36 }) {
    super(); this.engine = engine; this.renderer = engine.renderer; this.mode = mode; this.tierName = typeof tier === 'string' ? tier : tier?.name || 'high';
    const T = this.tier = mode === 'window' ? WINDOW : TIERS[this.tierName] || TIERS.high;
    this.group = new THREE.Group(); this.group.name = 'Atmosphere'; this.scene = null; this.parts = [];
    this.weather = new Weather({ name: weather, seed }); this.weather.on('lightning', b => { this.#aim(b); this.emit('lightning', b); }); this.weather.on('thunder', t => this.emit('thunder', t));
    this.plan = { hours: null, sweep: 0, weather }; this.autopilot = true;
    this.hours = hours; this.timeTarget = null; this.moonPhase = moonPhase; this.placed = { sun: null, moon: null }; this.music = 1; this.clock = 0; this.amb = [0, 0, 0]; this.state = null; this.cloudWind = new THREE.Vector2(40, 17); this.cloudSpeed = 1;
    const u = this.u = createSkyUniforms();
    this.sky = new SkyLUT(this.renderer, { steps: T.skySteps });
    this.clouds = new Clouds(this.renderer, { ...T.clouds, tile: Math.min(256, T.clouds.size / 4) });
    this.model = createSkyModel({ renderer: this.renderer, sky: this.sky, clouds: this.clouds, u });
    this.fog = new Fog({ sky: this.sky, u });
    this.dome = this.model.createDome(mode === 'window' ? null : this.fog); this.group.add(this.dome);
    this.stars = createStars({ count: T.stars, rotation: u.starRot, brightness: u.starE.mul(150), time: WEATHER.time, twinkle: uniform(.55), occlusion: d => this.clouds.sample(d).T.mul(u.gloom.oneMinus()) }); this.group.add(this.stars);
    this.model.ground = () => u.ground.add(0);
    this.env = new SkyEnv(this.renderer, this.model, { samples: T.env });

    // One light plays both parts: the sun until dusk, the moon after. They hand over while neither lights anything, so no material
    // ever recompiles and there is one set of cascades to pay for.
    const key = this.keyLight = new THREE.DirectionalLight(0xffffff, 3); key.name = 'Sun / Moon'; key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .04;
    Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 420 }); key.userData = { isSun: true, csm: { maxFar: reach * 2.4, cascades: 4 }, reach };
    this.keyColor = uniform(new V3(5, 5, 5)); if (mode !== 'window') { key.userData.cloudShadow = p => this.clouds.shadowAt(p); key.colorNode = this.keyColor.mul(this.clouds.shadowAt(positionWorld)); }
    this.group.add(key, key.target); this.sun = this.moon = key; this.bolt = null; this.lightning = this.#add(new Lightning(this));
    this.solveNow();
  }

  // ---- control ----
  /** Hours 0..24. transition in seconds sweeps the sky there the short way round. A number in settings.timeOfDay outranks this. */
  setTime(hours, { transition = 0 } = {}) { this.plan.hours = hours; this.plan.sweep = 0; this.#goTo(hours, transition); return this; }
  /** Let the day pass during the song: `from` at the first note, `from + sweep` hours at the last. */
  setCycle(from, sweep = 3.2) { this.plan.hours = from; this.plan.sweep = sweep; this.#goTo(from, 0); return this; }
  /** One of WEATHERS. settings.weather outranks this. */
  setWeather(name, { transition = 20 } = {}) { this.plan.weather = name; this.#turn(name, transition); return this; }
  #goTo(hours, transition) { if (transition > 0) { const d = ((hours - this.hours) % 24 + 36) % 24 - 12; this.timeTarget = { from: this.hours, to: this.hours + d, t: 0, dur: transition }; } else { this.timeTarget = null; this.hours = hours; this.hard = true; } }
  #turn(name, transition) { if (name === this.weather.name && this.weather.t >= 1) return; this.weather.set(name, { transition }); if (!(transition > 0)) this.hard = true; }
  /** Player settings and the song's own clock. */
  #direct(show, dt) {
    if (!this.autopilot) return; const T = settings.get('timeOfDay'), W = settings.get('weather'), p = this.plan, first = this.asked === undefined;
    if (W !== this.askedWeather) { this.askedWeather = W; const name = WEATHERS.includes(W) ? W : p.weather; if (name && !(first && !WEATHERS.includes(W))) this.#turn(name, first || !this.attached ? 0 : 8); }
    const fixed = T !== 'auto' && T !== null && Number.isFinite(+T); let want = fixed ? +T : p.hours;
    if (!fixed && p.hours !== null && p.sweep) want += p.sweep * clamp(show.chart?.duration ? show.songTime / show.chart.duration : 0);
    if (want !== null && !this.timeTarget) { const d = ((want - this.hours) % 24 + 36) % 24 - 12; if (Math.abs(d) > .12) this.#goTo(want, first ? 0 : 2 + Math.min(4, Math.abs(d))); else if (d) this.hours = want; } this.asked = T;
  }
  #aim(b) { const up = Math.atan2(.85, b.km), c = Math.cos(up); this.u.flashDir.value.set(b.dir[0] * c, Math.sin(up), b.dir[2] * c); (this.bolt ||= new V3()).set(b.dir[0], .55, b.dir[2]).normalize(); this.lightning.strike(b); }
  /** Put the moon (or sun) somewhere by hand, for a window. azimuth 0 = -z, 90 = +x, degrees. null returns it to the real sky. */
  placeMoon(azimuth, elevation, phase = this.moonPhase) { this.placed.moon = azimuth == null ? null : { azimuth, elevation }; this.moonPhase = phase; this.hard = true; return this; }
  placeSun(azimuth, elevation) { this.placed.sun = azimuth == null ? null : { azimuth, elevation }; this.hard = true; return this; }

  solveNow() {
    const w = this.weather.now, s = this.state = solve(this.hours, { phase: this.moonPhase, ...this.placed, gloom: w.gloom }), u = this.u;
    u.sunDir.value.fromArray(s.sunDir); u.moonDir.value.fromArray(s.moonDir); SKY.sunDir.value.copy(u.sunDir.value); SKY.moonDir.value.copy(u.moonDir.value);
    u.sunE.value.setScalar(s.sunE); u.moonE.value.set(.62, .86, 1.3).multiplyScalar(s.moonE); u.starE.value = s.starE * 5; u.night.value = SKY.night.value = s.night; u.galaxy.value = smoothstep(-.21, -.3, s.sunDir[1]); SKY.exposure.value = s.unit;
    const e = this.moonPhase * Math.PI * 2, m = u.moonDir.value, perp = _a.copy(u.sunDir.value).addScaledVector(m, -m.dot(u.sunDir.value)); if (perp.lengthSq() < 1e-6) perp.set(1, 0, 0); perp.normalize(); u.moonLight.value.copy(m).multiplyScalar(Math.cos(e)).addScaledVector(perp, Math.abs(Math.sin(e))).normalize();
    const rows = starRotation(s.lst); u.starRot.value.set(rows[0][0], rows[1][0], rows[2][0], rows[0][1], rows[1][1], rows[2][1], rows[0][2], rows[1][2], rows[2][2]); u.starInv.value.copy(u.starRot.value).transpose();
    const L = this.sky.u, glow = s.starE; L.sunDir.value.copy(u.sunDir.value); L.moonDir.value.copy(u.moonDir.value); L.sunE.value.copy(u.sunE.value); L.moonE.value.copy(u.moonE.value); L.glow.value.set(.75, .95, 1.35).multiplyScalar(glow / Math.PI); this.sky.dirty = true;
    // the ground's light
    const key = u.keyDir.value.fromArray(s.keyDir); SKY.keyDir.value.copy(key); this.fog.beam.value.fromArray(s.key);
    const cl = s.cloudSun ? { dir: u.sunDir.value, e: u.sunE.value } : { dir: u.moonDir.value, e: u.moonE.value }; this.cloudLight = { dir: _cd.copy(cl.dir), color: _cc.copy(cl.e).multiplyScalar(1 - .88 * smoothstep(.8, .97, w.gloom)) };   // no sunlit scraps under a closed deck
    u.cloudDir.value.copy(cl.dir); if (_cd.y < .02) { _cd.y = .02; _cd.normalize(); }
    this.solvedHours = this.hours; this.solvedGloom = w.gloom;
  }

  /** Call once per frame before rendering. */
  update(show) { this.simulate(show); if (this.attached) this.#draw(show, Math.min(.1, show.dt || 0)); }
  /** Weather, wind, clock and light without touching the GPU. */
  simulate(show) {
    const dt = Math.min(.1, show.dt || 0), camera = this.engine.camera, u = this.u, W = this.weather; this.#direct(show, dt); this.clock += dt; if (camera) FAR.set(camera.far); WEATHER.prevTime.value = WEATHER.time.value; WEATHER.time.value += dt;
    const tt = this.timeTarget; if (tt) { tt.t = Math.min(1, tt.t + dt / tt.dur); this.hours = lerp(tt.from, tt.to, tt.t * tt.t * (3 - 2 * tt.t)); if (tt.t >= 1) { this.timeTarget = null; this.hours = (this.hours % 24 + 24) % 24; } }
    const dropped = show.drop > .5 && !(this.wasDrop > .5); this.wasDrop = show.drop; W.calmFlash = !!settings.get('reduceFlashing');
    W.update(dt, { energy: show.energy ?? .35, bass: show.bass ?? 0, dropped, soft: this.music });
    const n = W.now;
    // wind
    WIND.prevOffset.value.copy(WIND.offset.value); WIND.prevFront.value.copy(WIND.front.value); WIND.speed.value = W.wind; WIND.gust.value = W.gust; WIND.offset.value.addScaledVector(WIND.dir.value, dt * (W.wind * .9 + 2)); WIND.front.value.set(0, 0, W.front.r, W.front.k);
    this.cloudWind.addScaledVector(WIND.dir.value, dt * (W.wind * 1.6 + 6) * .001 * this.cloudSpeed); u.cirrusWind.value.addScaledVector(WIND.dir.value, dt * .03 * this.cloudSpeed);
    // surfaces
    const out = this.mode === 'window' ? 0 : 1;   // it stays outside
    WEATHER.wetness.value = W.wetness * out; WEATHER.puddles.value = W.puddles * out; WEATHER.rain.value = n.rain * out; WEATHER.snowfall.value = n.snow * out; WEATHER.snow.value = W.snowpack * out; WEATHER.storm.value = n.storm; WEATHER.fog.value = clamp(n.fog / .015); WEATHER.flash.value = W.flash;
    if (this.hard || Math.abs(this.hours - this.solvedHours) > .001 || Math.abs(n.gloom - this.solvedGloom) > .002) this.solveNow();
    const s = this.state, g = n.gloom, P = this.clouds.params; for (const k in P) if (k in n) P[k] = n[k]; u.cirrus.value = n.cirrus; u.gloom.value = g;
    // under a closed deck the light left over is grey and comes from everywhere
    const kl = luminance(s.sunKey) * Math.max(0, s.sunDir[1]) + luminance(s.moonKey) * Math.max(0, s.moonDir[1]), al = luminance(s.ambient), left = (kl / Math.PI + al) * Math.pow(n.light, .66 + .22 * n.storm), dim = Math.hypot(left, .12 * g);   // eyes open up a little under a dark sky, and never lose it altogether
    const amb = this.amb; for (let c = 0; c < 3; c++) amb[c] = lerp(s.ambient[c], dim * GREY[c], g); u.ambient.value.fromArray(amb); SKY.ambient.value.fromArray(amb).addScalar(W.flash * .35); u.gloomColor.value.fromArray(amb).multiplyScalar(1.1 - .4 * n.storm - .15 * n.rain); SKY.horizon.value.setRGB(lerp(s.horizon[0], amb[0], g), lerp(s.horizon[1], amb[1], g), lerp(s.horizon[2], amb[2], g), THREE.LinearSRGBColorSpace);
    // a white ground hands most of its light back to the cloud, which hands it down again
    const white = W.snowpack; u.ground.value.copy(u.ambient.value).multiplyScalar(.12 + .62 * white).addScalar(kl / Math.PI * (.09 + .55 * white) * (1 - g)); this.env.intensity.value = 1.35 + .75 * white;
    this.fog.u.density.value = n.fog; this.fog.u.height.value = n.fogH; this.fog.u.air.value = n.air;
    // key light: aimed at the venue, takes over the bolt while lightning burns
    const key = this.keyLight, beam = 1 - .975 * smoothstep(0, 1, g), flash = W.flash; this.beam = beam; _d.copy(u.keyDir.value);
    if (flash > .02 && this.bolt && g > .5 && !W.calmFlash) _d.copy(this.bolt); this.keyColor.value.set(s.key[0], s.key[1], s.key[2]).multiplyScalar(beam).add(_b.set(.75, .85, 1.2).multiplyScalar(flash * 3.4));
    const c = this.keyColor.value, m = Math.max(c.x, c.y, c.z, 1e-4); key.color.setRGB(c.x / m, c.y / m, c.z / m, THREE.LinearSRGBColorSpace); key.intensity = m; SKY.keyColor.value.setRGB(c.x, c.y, c.z, THREE.LinearSRGBColorSpace);
    key.position.copy(key.target.position).addScaledVector(_d, 200); this.clouds.u.shadow.value = .8 * (1 - g * .9) * smoothstep(.01, .08, u.keyDir.value.y);
    tellMaterials({ wetness: W.wetness * out, rain: n.rain * out, snow: W.snowpack * out });
  }
  #draw(show, dt) {
    const camera = this.engine.camera; this.renderer = this.engine.renderer;
    this.sky.update(); if (this.hard) { this.clouds.wind.copy(this.cloudWind); this.clouds.prime(this.cloudLight); }
    this.clouds.update(this.cloudLight, this.cloudWind, dt, this.tier.clouds.seconds); if (this.useEnv) { if (this.hard) this.env.primed = false; this.env.update(); } this.hard = false;
    if (camera) {
      camera.updateMatrixWorld(); _p.setFromMatrixPosition(camera.matrixWorld); this.dome.position.copy(_p); const v = EYE.vel.value; if (dt > 0) { v.subVectors(_p, EYE.pos.value).divideScalar(dt); if (v.length() > 25) v.setScalar(0); } EYE.pos.value.copy(_p); camera.getWorldDirection(EYE.fwd.value);
      EYE.phase.value = (EYE.phase.value + .6180339887) % 1; EYE.pixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / (this.engine.stats?.height || this.renderer.domElement.height || 1080);
    }
    for (const p of this.parts) p.update?.(show, dt, camera);
  }

  #add(part, object = part.group || part.mesh) { this.parts.push(part); if (object) this.group.add(object); if (this.attached) part.update?.(STILL, 0, this.engine.camera); return part; }
  /** Open sea to the horizon. level: metres (negative, below the stage). shore(x, z): metres to the nearest rock, for surf. */
  addOcean(o = {}) { return this.tier.ocean ? this.ocean = this.#add(new Ocean(this, { ...this.tier.ocean, ...o })) : null; }

  /** Rain, snow, dust, mist, loose leaves and fireflies, each waking only when the weather calls for it. ground: metres, where splashes land outside the shelter map. */
  addParticles({ ground = 0, fireflies = {} } = {}) {
    const k = this.tier.particles; if (!k) return null; this.rain = this.#add(new Rain(this, k)); this.rain.ground.value = ground; this.snowfall = this.#add(new Snowfall(this, k)); this.dust = this.#add(new Motes(this, k)); this.leaves = this.#add(new Litter(this, k));
    if (k > .3) { this.mist = this.#add(new Mist(this, k, { floor: ground })); this.fireflies = this.#add(new Fireflies(this, k, { floor: ground, ...fireflies })); } return this;
  }
  /** Thorn trees and gorse: [{type: 'tree'|'bush', x, y, z, size, seed, bloom}]. */
  addPlants(list) { return this.#add(new Plants(this, list)); }
  /** Flags on poles: [{x, y, z (top of the hoist), width, height, id}], {color(uv, id)}. */
  addFlags(list, o) { return this.#add(new Flags(this, list, o)); }
  /** Pond or flooded ground with a planar mirror. See Pool. */
  addPool(o) { return this.#add(new Pool(this, o)); }
  /** Draw what is above every spot between min [x, z] and max [x, z] once, so weather respects roofs. Call after the set is built. */
  bakeShelter(root, { min = [-40, -20], max = [40, 60], size = 512 } = {}) { this.shelter?.dispose(); const g = this.group, p = g.parent; g.removeFromParent(); try { this.shelter = bakeShelter(this.renderer, root, { min, max, size }); } finally { p?.add(g); } return this; }
  /** Sparks over a fire: {at, radius, height, count}. Returned object has a live `.level` uniform. */
  addEmbers(o) { return this.#add(new Embers(this, o)); }
  /** Living turf over a height field. See Grass for options; colour defaults to turfColor so it matches groundMaterial. */
  addGrass(o = {}) { return this.tier.grass ? this.grass = this.#add(new Grass(this, { color: turfColor, ...o })) : null; }

  /**
   * Put sky, light and everything added so far into a scene or venue group. Fog and image based light go on the scene itself
   * (`scene`, by default the engine's). Renders every pass once, so nothing compiles later.
   */
  attach(parent, { scene = this.engine.scene || parent, fog = this.mode !== 'window', environment = this.mode !== 'window' } = {}) {
    this.scene = scene; parent.add(this.group); this.useEnv = environment; if (fog) scene.fogNode = this.fog.node; if (environment) scene.environmentNode = this.env.node;
    this.attached = true; this.hard = true; this.update({ dt: 0 }); return this;
  }
  dispose() { this.attached = false; this.shelter?.dispose(); for (const p of this.parts) p.dispose?.(); this.group.removeFromParent(); if (this.scene) { if (this.scene.fogNode === this.fog.node) this.scene.fogNode = null; if (this.scene.environmentNode === this.env.node) this.scene.environmentNode = null; } this.sky.dispose(); this.clouds.dispose(); this.env.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); this.stars.geometry.dispose(); this.stars.material.dispose(); this.keyLight.dispose(); this.clear(); }
}
const GREY = [.97, 1, 1.05], STILL = { dt: 0, energy: .35, bass: 0, drop: 0 }, _a = new V3(), _b = new V3(), _d = new V3(), _p = new V3(), _cd = new V3(), _cc = new V3();
export { dayLength };
