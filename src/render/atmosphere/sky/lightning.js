// The bolt itself: one ribbon buffer, rewritten when lightning strikes and drawn for a few tenths of a second. The light it throws on clouds,
// fog and stage comes from WEATHER.flash; this is only the thing you look at.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cross, exp, float, max, normalize, positionLocal, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { rng } from '../../../core/rng.js';
import { tuck } from '../shared.js';

const MAX = 420;   // segments
export class Lightning {
  constructor(atm) {
    this.atm = atm; const g = this.geometry = new THREE.BufferGeometry(), v = MAX * 4; this.pos = new Float32Array(v * 3); this.dir = new Float32Array(v * 3); this.info = new Float32Array(v * 3);   // info: side, half width, brightness
    const ix = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('along', new THREE.BufferAttribute(this.dir, 3)); g.setAttribute('info', new THREE.BufferAttribute(this.info, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.glow = uniform(0); const m = this.material = new THREE.NodeMaterial(); m.name = 'Atmosphere / bolt'; m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.lights = false; m.fog = false; m.side = THREE.DoubleSide;
    const info = attribute('info', 'vec3'), across = varying(info.x, 'v_boltAcross'), power = varying(info.z, 'v_boltPower');
    // a bolt is centimetres wide and photographs as a few pixels whatever the lens: width follows distance
    m.positionNode = Fn(() => { const p = positionLocal, view = normalize(cameraPosition.sub(p)), side = normalize(cross(attribute('along', 'vec3'), view)), d = p.sub(cameraPosition).length(); return tuck(p.add(side.mul(info.x.mul(info.y).mul(d).mul(.0052)))); })();
    m.colorNode = Fn(() => { const a = across.abs(), core = smoothstep(.2, .05, a).mul(26), halo = exp(a.mul(-5)).mul(1.5).mul(a.oneMinus().max(0)); return vec4(vec3(.72, .82, 1.25).mul(core.add(halo)).mul(power).mul(this.glow).mul(max(float(0), 1)), 1); })();
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'Lightning'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.castShadow = false; this.mesh.userData.noGI = this.mesh.userData.fx = true; this.life = 0; this.count = 0; g.setDrawRange(0, 6); this.mesh.visible = false;
    this.origin = new THREE.Vector3();
  }
  #segment(a, b, w, k) {
    if (this.count >= MAX) return; const i = this.count++ * 4, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
    for (let c = 0; c < 4; c++) { const p = c < 2 ? a : b, o = (i + c) * 3; this.pos[o] = p[0]; this.pos[o + 1] = p[1]; this.pos[o + 2] = p[2]; this.dir[o] = dx / l; this.dir[o + 1] = dy / l; this.dir[o + 2] = dz / l; this.info[o] = c & 1 ? 1 : -1; this.info[o + 1] = w; this.info[o + 2] = k; }
  }
  /** Midpoint-displaced channel from a to b, forking downward. */
  #channel(r, a, b, w, k, depth) {
    let pts = [a, b], amp = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * .16; const levels = depth ? 4 : 6;
    for (let n = 0; n < levels; n++) { const q = [pts[0]]; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], e = pts[i]; q.push([(p[0] + e[0]) / 2 + (r() - .5) * amp, (p[1] + e[1]) / 2 + (r() - .5) * amp * .45, (p[2] + e[2]) / 2 + (r() - .5) * amp], e); } pts = q; amp *= .56; }
    const n = pts.length - 1; for (let i = 0; i < n; i++) {
      this.#segment(pts[i], pts[i + 1], w * (depth ? 1 - i / n * .7 : 1), k * (depth ? 1 - i / n * .85 : 1));
      if (depth < 2 && i > n * .12 && r() < (depth ? .1 : .16)) { const p = pts[i], left = (b[1] - p[1]) * r.range(.25, .7), s = Math.abs(left) * r.range(.35, .9), t = r() * 6.283; this.#channel(r, p, [p[0] + Math.cos(t) * s, p[1] + left, p[2] + Math.sin(t) * s], w * .55, k * r.range(.18, .42), depth + 1); }
    }
  }
  /** bolt: what Weather.strike() decided. */
  strike(b) {
    const cam = this.atm.engine.camera; if (cam) this.origin.setFromMatrixPosition(cam.matrixWorld); const r = rng(b.seed), d = b.km * 1000, x = this.origin.x + b.dir[0] * d, z = this.origin.z + b.dir[2] * d, top = this.atm.weather.now.base * 1000 + 120, lean = d * .12;
    this.count = 0; this.#channel(r, [x + r.range(-lean, lean), top, z + r.range(-lean, lean) * .4], [x, -45, z], .8 + b.near * .7, 1, 0);
    for (const k of ['position', 'along', 'info']) this.geometry.attributes[k].needsUpdate = true; this.geometry.setDrawRange(0, this.count * 6); this.mesh.visible = true; this.life = b.life; this.age = 0; this.near = b.near;
  }
  update(show, dt) {
    if (this.life <= 0) { this.glow.value = 0; this.mesh.visible = false; return; }
    this.age += dt; this.life -= dt; const f = this.atm.weather.flash; this.glow.value = this.life <= 0 ? 0 : (this.atm.weather.calmFlash ? .35 : 1) * Math.min(1.3, f * 1.4 + .16 * Math.min(1, this.life * 6)) * (.6 + this.near * .6);
  }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}
