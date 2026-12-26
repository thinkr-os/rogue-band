// Rain: streaks near the lens, sheets further out, crowns where it lands.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cross, float, floor, fract, length, max, min, mix, normalize, positionGeometry, positionLocal, positionWorld, select, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { DropMaterial, EYE, camRight, inside, quads, swarm, toEye, wrap } from './swarm.js';
import { WEATHER, WIND, hash22, shelterHeight, skyExposure, tileTexture } from '../shared.js';

const FALL = 8.6, BOX = [17, 12, 17], OPEN = 1 / 55;   // m/s, metres, shutter seconds
export class Rain {
  constructor(atm, amount) {
    this.atm = atm; this.group = new THREE.Group(); this.group.name = 'Rain'; this.offset = uniform(new THREE.Vector3()); this.last = uniform(new THREE.Vector3()); this.vel = uniform(new THREE.Vector3(0, -FALL, 0)); this.ground = uniform(0);
    this.streaks = this.#streaks(Math.round(4400 * amount)); this.crowns = this.#crowns(Math.round(3600 * amount)); this.sheets = this.#sheets(amount > .3 ? 2 : 1); this.group.add(this.streaks, this.crowns, this.sheets);
  }
  /**
   * Drops near the lens, blended over the finished picture. They used to be solid, with motion of their own: every streak then punched a dark hole into the
   * light behind it and dragged its neighbours along through the temporal filter. That filter shows a thing seen for one frame at about a twentieth of its
   * light, so where it runs the drops are drawn that much brighter (`gain`).
   */
  #streaks(n) {
    const m = new DropMaterial('rain', { base: .05, flare: .9, power: 7, additive: true }), box = vec3(...BOX), s = attribute('seed', 'vec4'), k = varying(vec3(0), 'v_drop'); this.gain = uniform(1);
    m.positionNode = Fn(() => {
      const c = EYE.pos.add(EYE.fwd.mul(6)), f = mix(.86, 1.14, s.w), p = wrap(s.xyz.mul(box).add(vec3(this.offset).mul(f)), c, box).toVar(), v = vec3(this.vel).sub(EYE.vel).mul(OPEN).mul(s.w.mul(.6).add(.9)), up = positionGeometry.y.mul(.5).add(.5), q = p.sub(v.mul(up)).toVar();
      const near = length(p.sub(EYE.pos)), d = length(q.sub(EYE.pos)).toVar(), thin = s.w.mul(s.w).mul(.0011).add(.0009), w = max(thin, d.mul(EYE.pixel).mul(.8)).toVar(), seen = inside(p, c, box).mul(skyExposure(p)).mul(smoothstep(.9, 2.6, near)).mul(thin.div(w).pow(.6)).toVar();
      k.assign(vec3(positionGeometry.x, up, seen)); return p.add(q.add(normalize(cross(v, toEye(q))).mul(positionGeometry.x.mul(w))).sub(p).mul(seen.greaterThan(.01).select(1, 0)));
    })();
    m.colorNode = Fn(() => vec4(vec3(this.gain), k.x.mul(k.x).oneMinus().max(0).mul(smoothstep(0, .25, k.y)).mul(smoothstep(1, .45, k.y)).mul(k.z).mul(.55)))();
    return swarm('Rain streaks', quads(Math.max(8, n), 31), m, 14);
  }
  /** Two shells of falling sheets: the rain you cannot see drop by drop. */
  #sheets(n) {
    const R = [19, 46], pos = [], id = [], uvs = [], ix = [], seg = 40; for (let c = 0; c < n; c++) for (let i = 0; i <= seg; i++) for (let j = 0; j < 2; j++) { const t = i / seg * Math.PI * 2; pos.push(Math.cos(t) * R[c], (j - .42) * R[c] * 1.7, Math.sin(t) * R[c]); uvs.push(i / seg, j); id.push(c); if (i < seg && !j) { const b = c * (seg + 1) * 2 + i * 2; ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('shell', new THREE.Float32BufferAttribute(id, 1)); g.setIndex(ix); g.instanceCount = 1;
    const m = new DropMaterial('rain sheets', { base: .035, flare: .5, power: 5, additive: true }), sh = varying(attribute('shell', 'float'), 'v_shell'), T = tileTexture();
    m.positionNode = positionLocal.add(EYE.pos).sub(vec3(this.vel).mul(positionLocal.y.div(FALL)).mul(vec3(1, 0, 1)));
    // every shell shows streaks of the same few pixels, falling at the speed its distance implies
    m.colorNode = Fn(() => {
      const r = mix(float(R[0]), R[1], sh).toVar(), u = uv(), y = u.y.mul(r).mul(1.7), fall = WEATHER.time.mul(FALL);
      const streak = q => texture(T, q).a, a = smoothstep(.55, .74, streak(vec2(u.x.mul(233).add(sh.mul(.37)), y.add(fall).div(r.mul(.62))))), b = smoothstep(.56, .76, streak(vec2(u.x.mul(151).add(.37), y.add(fall.mul(.82)).div(r.mul(.41)))));
      const gust = texture(T, vec2(u.x.mul(3).add(WEATHER.time.mul(.05)), y.div(90).add(WEATHER.time.mul(.09)))).level(0).g, open = skyExposure(positionWorld);
      return vec4(vec3(.95), a.add(b.mul(.7)).mul(smoothstep(.12, .8, gust)).mul(.17).mul(WEATHER.rain).div(WEATHER.flash.mul(2.2).add(1)).mul(smoothstep(0, .3, u.y)).mul(smoothstep(1, .7, u.y)).mul(open));
    })();
    const mesh = swarm('Rain sheets', g, m, 13); mesh.show = k => { mesh.visible = k > .05; }; return mesh;
  }
  #crowns(n) {
    const m = new DropMaterial('splashes', { base: .05, flare: .6, power: 5 }), s = attribute('seed', 'vec4'), k = varying(vec4(0), 'v_splash');
    m.positionNode = Fn(() => {
      const span = 21, t = WEATHER.time.mul(s.w.mul(1.2).add(2.6)).add(s.z.mul(9)).toVar(), life = fract(t).toVar(), h = hash22(vec2(s.x.mul(917), floor(t).add(s.y.mul(331)))), box = vec3(span, 1, span), c = EYE.pos.add(EYE.fwd.mul(7));
      const w = wrap(vec3(h.x.mul(span), 0, h.y.mul(span)), vec3(c.x, 0, c.z), box).toVar(), top = shelterHeight(vec3(w.x, 0, w.z)), y = select(top.lessThan(-900), this.ground, top).toVar(), d = length(vec3(w.x, y, w.z).sub(EYE.pos)).toVar();
      const size = float(.02).add(life.mul(.045)).mul(s.w.mul(.6).add(.7)).mul(smoothstep(0, .5, w.y.add(1))), hw = max(size, d.mul(EYE.pixel).mul(1.1)); k.assign(vec4(positionGeometry.xy, life, size.div(hw).pow(1.4).mul(smoothstep(10.4, 8, max(w.x.sub(c.x).abs(), w.z.sub(c.z).abs())))));
      return vec3(w.x, y.add(.004), w.z).add(camRight().mul(positionGeometry.x.mul(hw))).add(vec3(0, 1, 0).mul(positionGeometry.y.mul(.5).add(.5).mul(hw).mul(1.1)));
    })();
    // a crown: two arcs thrown up and out, thinning as they fall back
    m.colorNode = Fn(() => { const x = k.x.abs(), y = k.y.mul(.5).add(.5), rise = k.z.mul(3.2).mul(k.z.oneMinus()).mul(1.15), arc = y.sub(x.mul(x).mul(rise).mul(1.6)).abs(), body = smoothstep(.2, .02, arc).mul(smoothstep(1, .35, x)), ring = smoothstep(.16, .02, y).mul(smoothstep(.18, 0, x.sub(k.z.mul(.9)).abs())); return vec4(vec3(1.05), min(1, body.add(ring)).mul(k.z.oneMinus().pow(1.5)).mul(k.w).mul(.6)); })();
    return swarm('Rain splashes', quads(Math.max(8, n), 37), m, 13);
  }
  update(show, dt) {
    const n = this.atm.weather.now, r = n.rain, W = WIND.dir.value, s = WIND.speed.value * (.7 + WIND.gust.value * .5); this.vel.value.set(W.x * s * .42, -FALL, W.y * s * .42); this.last.value.copy(this.offset.value); this.offset.value.addScaledVector(this.vel.value, dt);
    this.gain.value = this.atm.engine.taa ? 7 : .9; this.streaks.show(r); this.crowns.show(r); this.sheets.show(r);
  }
  dispose() { for (const m of [this.streaks, this.crowns, this.sheets]) { m.geometry.dispose(); m.material.dispose(); } }
}
