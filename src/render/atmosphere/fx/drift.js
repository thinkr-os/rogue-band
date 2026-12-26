// Everything light enough to ride the wind: snow, dust, mist, torn leaves, fireflies.
import * as THREE from 'three/webgpu';
import { Discard, Fn, attribute, cos, cross, dot, exp, float, fract, length, max, mix, normalize, positionGeometry, positionPrevious, positionWorld, pow, screenCoordinate, sin, smoothstep, sqrt, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { DropMaterial, EYE, camRight, camUp, inside, quads, swarm, wrap } from './swarm.js';
import { FoliageMaterial } from '../nature/foliage.js';
import { WEATHER, WIND, shelterHeight, skyExposure, tileTexture, windAt } from '../shared.js';
import { clamp, smoothstep as ss } from '../../../core/math.js';

const TAU = 6.2832;
class Drift {
  constructor(atm, name) { this.atm = atm; this.offset = uniform(new THREE.Vector3()); this.last = uniform(new THREE.Vector3()); this.name = name; }
  move(dt, ride, sink) { this.last.value.copy(this.offset.value); const W = WIND.dir.value, s = WIND.speed.value * ride; this.offset.value.x += W.x * s * dt; this.offset.value.z += W.y * s * dt; this.offset.value.y -= sink * dt; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Flakes near the lens are solid, with motion of their own. Beyond them hang many more, drawn as a soft veil: slow and small enough for temporal
 * antialiasing to keep, and without thousands of moving specks tearing at every edge behind them. */
export class Snowfall extends Drift {
  constructor(atm, amount) {
    super(atm, 'Snow'); this.mesh = new THREE.Group(); this.mesh.name = 'Snow';
    this.near = this.#flakes({ count: 5200 * amount, box: [9, 7, 9], ahead: 3.6, solid: true, seed: 41, from: [.35, 1.1] }); this.far = this.#flakes({ count: 30000 * amount, box: [40, 17, 40], ahead: 17, solid: false, seed: 43, from: [2.6, 5] }); this.mesh.add(this.near, this.far);
  }
  #flakes({ count, box: B, ahead, solid, seed, from }) {
    const m = new DropMaterial(solid ? 'snow' : 'snow veil', { base: .12, flare: .5, power: 6, solid }), s = attribute('seed', 'vec4'), k = varying(vec3(0), solid ? 'v_flake' : 'v_flakeFar'), box = vec3(...B);
    const curl = time => { const t = time.mul(s.w.mul(.9).add(.5)).add(s.x.mul(TAU)); return vec3(sin(t), sin(t.mul(1.7).add(s.z.mul(TAU))).mul(.35), cos(t.mul(.83).add(s.y.mul(TAU)))).mul(s.z.mul(.34).add(.1)); };
    m.positionNode = Fn(() => {
      const c = EYE.pos.add(EYE.fwd.mul(ahead)), f = mix(.75, 1.25, s.w), now = curl(WEATHER.time).toVar(), p = wrap(s.xyz.mul(box).add(vec3(this.offset).mul(f)).add(now), c, box).toVar(), d = length(p.sub(EYE.pos)).toVar(), r = float(.0036).add(pow(s.w, 4).mul(.0055)), w = max(r, d.mul(EYE.pixel).mul(solid ? .75 : .95)).toVar(), seen = inside(p, c, box).mul(skyExposure(p)).mul(smoothstep(...from, d)).mul(r.div(w).pow(.7)).toVar(), show = solid ? DropMaterial.appears(s, seen) : seen.greaterThan(.01).select(1, 0);
      const o = camRight().mul(positionGeometry.x.mul(w)).add(camUp().mul(positionGeometry.y.mul(w))).toVar(); k.assign(vec3(positionGeometry.xy, seen)); if (solid) positionPrevious.assign(p.sub(vec3(this.offset).sub(this.last).mul(f)).sub(now.sub(curl(WEATHER.prevTime))).add(o)); return p.add(o.mul(show));
    })();
    m.colorNode = solid ? Fn(() => { Discard(length(k.xy).greaterThan(.9)); return vec4(vec3(1.35), 1); })() : vec4(vec3(1.35), smoothstep(1, .2, length(k.xy)).mul(k.z)); return swarm(m.name, quads(Math.max(8, Math.round(count)), seed), m, solid ? 2 : 12);
  }
  update(show, dt) { this.move(dt, .55, 1.15); const n = this.atm.weather.now.snow; this.near.show(n); this.far.show(n); }
  dispose() { for (const m of [this.near, this.far]) { m.geometry.dispose(); m.material.dispose(); } }
}

/** Pollen and dust that only show against the light. */
export class Motes extends Drift {
  constructor(atm, amount) {
    super(atm, 'Dust'); const m = new DropMaterial('dust', { base: .012, flare: 1.6, power: 18 }), s = attribute('seed', 'vec4'), k = varying(vec3(0), 'v_mote'), box = vec3(13, 6, 13); this.gain = uniform(0);
    m.positionNode = Fn(() => {
      const c = EYE.pos.add(EYE.fwd.mul(4.5)), t = WEATHER.time.mul(.35).add(s.w.mul(TAU)), p = wrap(s.xyz.mul(box).add(vec3(this.offset)).add(vec3(sin(t), sin(t.mul(1.31).add(s.x.mul(9))), cos(t.mul(.77).add(s.y.mul(9)))).mul(.4)), c, box).toVar(), d = length(p.sub(EYE.pos)).toVar(), r = float(.0011).add(pow(s.w, 6).mul(.003)), w = max(r, d.mul(EYE.pixel).mul(.8)).toVar();
      k.assign(vec3(positionGeometry.xy, inside(p, c, box).mul(r.div(w).pow(1.1)).mul(smoothstep(.25, .8, d)).mul(sin(t.mul(3.1)).mul(.3).add(.7)))); return p.add(camRight().mul(positionGeometry.x.mul(w))).add(camUp().mul(positionGeometry.y.mul(w)));
    })();
    m.colorNode = vec4(vec3(1, .95, .85), smoothstep(1, .1, length(k.xy)).mul(k.z).mul(this.gain)); this.mesh = swarm('Dust motes', quads(Math.max(8, Math.round(1500 * amount)), 43), m, 15);
  }
  update(show, dt) { const w = this.atm.weather, n = w.now, a = clamp((1 - n.gloom) * (1 - w.wetness)) * .8; this.move(dt, .22, -.02); this.gain.value = a; this.mesh.show(a > .03 ? 1 : 0); }
}

/** Low banks of mist, torn by noise and pulled along by the wind. */
export class Mist extends Drift {
  constructor(atm, amount, { floor = 0 } = {}) {
    super(atm, 'Mist'); const m = new DropMaterial('mist', { base: .055, flare: .35, power: 4 }), s = attribute('seed', 'vec4'), k = varying(vec4(0), 'v_mist'), h = varying(vec3(0), 'v_mistSeed'), box = vec3(80, 1, 80), T = tileTexture(); this.gain = uniform(0); this.floor = uniform(floor);
    m.positionNode = Fn(() => {
      const c = EYE.pos.add(EYE.fwd.mul(24)), flat = vec3(c.x, 0, c.z), p = wrap(vec3(s.x.mul(80), 0, s.z.mul(80)).add(vec3(this.offset).mul(mix(.6, 1.2, s.w))), flat, box).toVar(), W = s.y.mul(9).add(9), H = s.w.mul(1.6).add(1.7), d = length(p.sub(EYE.pos)), up = positionGeometry.y.mul(.5).add(.5);
      k.assign(vec4(positionGeometry.x, up, smoothstep(.5, .36, max(p.x.sub(c.x).div(80).abs(), p.z.sub(c.z).div(80).abs())).mul(smoothstep(4, 14, d)).mul(skyExposure(vec3(p.x, this.floor.add(1), p.z))), H)); h.assign(vec3(s.x, s.z, s.w)); return vec3(p.x, this.floor.add(up.mul(H)).sub(.25), p.z).add(normalize(camRight().mul(vec3(1, 0, 1))).mul(positionGeometry.x.mul(W)));
    })();
    // banks thin out before they meet a stage or a tent, so no card is ever seen slicing through one
    const clear = () => { // six looks around the spot, turned a little differently in every pixel and frame
      const n = fract(fract(dot(screenCoordinate.xy, vec2(.06711056, .00583715))).mul(52.9829189).add(EYE.phase)).toVar(); let s = float(0);
      for (let i = 0; i < 6; i++) { const a = n.add(i).mul(TAU / 6), r = sqrt(fract(n.mul(7.31).add(i * .618))).mul(2.6); s = s.add(smoothstep(.7, .25, shelterHeight(positionWorld.add(vec3(cos(a).mul(r), 0, sin(a).mul(r)))).sub(this.floor))); }
      return s.div(6).pow(2);
    };
    m.colorNode = Fn(() => { const q = vec2(k.x.mul(.09).add(h.x.mul(7)).add(WEATHER.time.mul(.006)), k.y.mul(.055).add(h.y.mul(5))), a = texture(T, q).g.mul(.65).add(texture(T, q.mul(2.7).add(WEATHER.time.mul(.004))).a.mul(.35)); return vec4(vec3(1), smoothstep(.36, .74, a).mul(k.x.mul(k.x).oneMinus().max(0)).mul(smoothstep(.02, 1.1, k.y.mul(k.w).sub(.25))).mul(smoothstep(1, .4, k.y)).mul(k.z).mul(clear()).mul(this.gain)); })();
    this.mesh = swarm('Mist', quads(Math.max(4, Math.round(56 * amount)), 47), m, 11);
  }
  /** Thickest in fog, on wet ground, and around dawn. */
  update(show, dt) { const w = this.atm.weather, n = w.now, hr = this.atm.hours, dawn = ss(3.5, 5.5, hr) * (1 - ss(6.8, 8.5, hr)) * (1 - n.gloom) * .6, a = clamp(ss(.002, .014, n.fog) * .75 + dawn + n.rain * .16) * (1 - ss(7, 14, w.wind) * .6); this.move(dt, .3, 0); this.gain.value = a * .3; this.mesh.show(a > .02 ? 1 : 0); }
}

/** Leaves torn loose when it blows. */
export class Litter extends Drift {
  constructor(atm, amount) {
    super(atm, 'Leaves'); const s = attribute('seed', 'vec4'), n = varying(vec3(0), 'v_leafN'), k = varying(vec3(0), 'v_leaf'), box = vec3(44, 9, 44);
    const place = (off, time) => { const t = time.mul(s.w.mul(3).add(2.2)).add(s.x.mul(TAU)), a = t.mul(1.3), b = t.mul(.9).add(s.y.mul(TAU)), c = EYE.pos.add(EYE.fwd.mul(14)).mul(vec3(1, 0, 1)).add(vec3(0, 4, 0)); const X = normalize(vec3(cos(a), sin(b).mul(.7), sin(a))), Y = normalize(cross(X, vec3(sin(b), cos(a), .4))), p = wrap(s.xyz.mul(box).add(vec3(off).mul(mix(.7, 1.3, s.w))).add(vec3(sin(t.mul(.4)), sin(t.mul(.7)).mul(.6), cos(t.mul(.5)))), c, box); return { X, Y, p, c }; };
    const position = Fn(() => { const a = place(this.offset, WEATHER.time), b = place(this.last, WEATHER.prevTime), p = a.p.toVar(), size = s.z.mul(.018).add(.016).mul(inside(p, a.c, box)), q = positionGeometry, curl = q.x.mul(q.x).mul(.25), v = (o) => o.X.mul(q.x.mul(q.y.mul(q.y).oneMinus().mul(.55).add(.08))).add(o.Y.mul(q.y)).add(cross(o.X, o.Y).mul(curl)).mul(size); n.assign(cross(a.X, a.Y)); k.assign(vec3(q.xy, s.w)); positionPrevious.assign(p.add(b.p.sub(a.p)).add(v(b))); return p.add(v(a)); })();
    const color = mix(vec3(.24, .13, .03), vec3(.12, .15, .035), smoothstep(.3, .8, k.z)); const m = new FoliageMaterial({ name: 'Loose leaves', position, color, normal: normalize(n), through: color.mul(vec3(1.9, 1.5, .6)), roughness: float(.55) });
    this.mesh = swarm('Loose leaves', leafGeometry(Math.max(6, Math.round(170 * amount))), m, 0); this.amount = 0;
  }
  update(show, dt) { const w = this.atm.weather, f = w.front.k; this.move(dt, .75, .35 - f * .4); this.amount += (clamp(ss(5, 11, w.wind) + f * .8) * (1 - w.snowpack) - this.amount) * Math.min(1, dt * .7); this.mesh.show(this.amount > .04 ? this.amount : 0); }
}
/** A leaf outline with enough vertices to curl. */
function leafGeometry(count) { const g = quads(count, 53), p = [], ix = [], N = 5; for (let j = 0; j <= N; j++) for (let i = 0; i < 3; i++) p.push(i - 1, j / N * 2 - 1, 0); for (let j = 0; j < N; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; ix.push(a, a + 1, a + 3, a + 3, a + 1, a + 4); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; }

export class Fireflies extends Drift {
  constructor(atm, amount, { floor = 0, area = [44, 44], centre = [0, 20] } = {}) {
    super(atm, 'Fireflies'); const m = new DropMaterial('fireflies', { additive: true, lit: false }), s = attribute('seed', 'vec4'), k = varying(vec3(0), 'v_fly'); this.gain = uniform(0);
    m.positionNode = Fn(() => {
      const t = WEATHER.time.mul(s.w.mul(.25).add(.22)), a = s.x.mul(TAU), wander = vec3(sin(t.mul(1.7).add(a)).add(sin(t.mul(2.9).add(a.mul(3))).mul(.4)), sin(t.mul(2.3).add(a.mul(5))).mul(.35), cos(t.mul(1.3).add(a.mul(2))).add(sin(t.mul(3.7).add(a)).mul(.3))).mul(1.5);
      const p = vec3(s.x.sub(.5).mul(area[0]).add(centre[0]), s.y.mul(s.y).mul(1.7).add(.45 + floor), s.z.sub(.5).mul(area[1]).add(centre[1])).add(wander).toVar(), d = length(p.sub(EYE.pos)), w = max(float(.02), d.mul(EYE.pixel).mul(2.6));
      const cycle = fract(WEATHER.time.mul(s.w.mul(.12).add(.2)).add(s.z)), blink = smoothstep(0, .06, cycle).mul(exp(cycle.mul(-7))).mul(1.5); k.assign(vec3(positionGeometry.xy, blink.mul(float(.02).div(w).pow(.8)))); return p.add(camRight().mul(positionGeometry.x.mul(w))).add(camUp().mul(positionGeometry.y.mul(w)));
    })();
    m.colorNode = Fn(() => { const r = length(k.xy), g = exp(r.mul(r).mul(-26)).mul(5).add(exp(r.mul(-4.5)).mul(.42)).mul(r.oneMinus().max(0)); return vec4(vec3(.62, 1, .12).mul(g).mul(k.z).mul(this.gain), 1); })();
    this.mesh = swarm('Fireflies', quads(Math.max(6, Math.round(150 * amount)), 59), m, 16);
  }
  /** Out between sunset and the middle of the night, when it is calm and dry. */
  update() { const w = this.atm.weather, y = this.atm.state.sunDir[1], a = ss(-.02, -.09, y) * (1 - ss(.34, .5, -y) * .7) * (1 - ss(6, 10, w.wind)) * (1 - clamp(w.now.rain * 4 + w.now.snow * 9 + w.snowpack * 3)); this.gain.value = a; this.mesh.show(a > .02 ? 1 : 0); }
}

/** Sparks climbing from a fire. at [x, y, z], radius and height in metres, rate 0..1 live through .level. */
export class Embers {
  constructor(atm, { at = [0, 0, 0], radius = .4, height = 7, count = 220, size = .006, life = 3.2 } = {}) {
    this.atm = atm; const m = new DropMaterial('embers', { additive: true, lit: false }), s = attribute('seed', 'vec4'), k = varying(vec4(0), 'v_ember'); this.level = uniform(1); this.at = uniform(new THREE.Vector3(...at));
    m.positionNode = Fn(() => {
      const t = WEATHER.time.div(s.w.mul(.7).add(.65).mul(life)).add(s.z).toVar(), u = fract(t).toVar(), cyc = t.sub(u), h = fract(sin(cyc.mul(12.9898).add(s.x.mul(78.233))).mul(43758.5453)).toVar(), a = s.x.add(h).mul(TAU), W = windAt(this.at.xz, false), curl = vec3(sin(u.mul(9).add(a)), 0, cos(u.mul(11).add(a.mul(2)))).mul(u.mul(.55));
      const p = vec3(this.at).add(vec3(cos(a), 0, sin(a)).mul(radius).mul(s.y.sqrt())).add(vec3(0, height, 0).mul(u.mul(1.5).sub(u.mul(u).mul(.5))).mul(h.mul(.7).add(.4))).add(vec3(W.x, 0, W.y).mul(u.mul(u).mul(life * .5))).add(curl).toVar(), d = length(p.sub(EYE.pos)), w = max(float(size), d.mul(EYE.pixel).mul(.8)).mul(u.oneMinus().mul(.6).add(.4));
      const v = normalize(vec3(W.x, 3, W.y)); k.assign(vec4(positionGeometry.xy, u, float(size).div(max(float(size), d.mul(EYE.pixel).mul(.8))).mul(smoothstep(this.level, this.level.sub(.02), s.y.mul(.98).add(.01))).mul(sin(WEATHER.time.mul(31).add(a.mul(7))).mul(.3).add(.7)))); return p.add(camRight().mul(positionGeometry.x.mul(w))).add(mix(camUp(), v, .7).mul(positionGeometry.y.mul(w).mul(1.9)));
    })();
    m.colorNode = Fn(() => { const heat = k.z.oneMinus(), g = smoothstep(1, .1, length(k.xy)); return vec4(vec3(1, heat.mul(.42).add(.1), heat.mul(heat).mul(.12)).mul(g.mul(heat.mul(9).add(.6))).mul(k.w).mul(smoothstep(1, .75, k.z)).mul(1.8), 1); })();
    this.mesh = swarm('Embers', quads(count, 61), m, 16); this.mesh.show(1);
  }
  update() { this.mesh.visible = this.level.value > .01; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
