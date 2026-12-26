// Stateless particles: every one is a function of its seed and the clock, wrapped around the viewer, so there is nothing to simulate or upload.
import * as THREE from 'three/webgpu';
import { cameraPosition, cameraWorldMatrix, diffuseColor, dot, floor, fract, max, normalize, positionViewDirection, pow, uniform, vec3, vec4 } from 'three/tsl';
import { rng } from '../../../core/rng.js';
import { SKY, WEATHER } from '../shared.js';

/** Light on something tiny: no normal, a little of every lamp, much more when it hangs between you and the lamp. */
class DropLight extends THREE.LightingModel {
  constructor(base, flare, power) { super(); Object.assign(this, { base, flare, power }); }
  direct({ lightDirection, lightColor, reflectedLight }) { reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(pow(max(dot(positionViewDirection.negate(), lightDirection), 0), this.power).mul(this.flare).add(this.base))); }
  indirect(builder) { const { irradiance, reflectedLight } = builder.context; reflectedLight.indirectDiffuse.addAssign(diffuseColor.rgb.mul(vec3(SKY.ambient).add(vec3(.75, .85, 1.25).mul(WEATHER.flash).mul(.35)).add(irradiance.div(Math.PI)))); }
}
export class DropMaterial extends THREE.NodeMaterial {
  static get type() { return 'DropMaterial'; }
  constructor(name, { base = .06, flare = .5, power = 8, additive = false, lit = true, solid = false } = {}) {
    super(); this.name = 'Atmosphere / ' + name; this.transparent = true; this.depthWrite = false; this.side = THREE.DoubleSide; this.lights = lit; this.light = { base, flare, power }; this.normalNode = vec3(0, 0, 1);
    this.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending; this.fog = !additive; this.userData.fx = true;
    // Fast specks drawn as transparents vanish in temporal antialiasing: history knows nothing of them. Solid ones go into the G-buffer with
    // their own motion, so they stay crisp; how transparent one is decides in how many frames it appears (see `appears`).
    if (solid) { this.transparent = false; this.depthWrite = true; this.blending = THREE.NoBlending; this.userData.unlit = this.userData.noReflections = true; }
  }
  /** 1 in a share `a` of all frames, 0 in the rest: transparency for a solid particle, decided for the whole of it so it never breaks into dots. */
  static appears(seed, a) { return fract(dot(seed, vec4(31.7, 57.3, 91.1, 17.9)).add(EYE.phase)).lessThan(a).select(1, 0); }
  setupLightingModel() { const l = this.light; return new DropLight(l.base, l.flare, l.power); }
}

/** count instanced quads: position.xy in -1..1, attribute 'seed' vec4 in 0..1. */
export function quads(count, seed = 1) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(seed), s = new Float32Array(count * 4); for (let i = 0; i < s.length; i++) s[i] = r();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g;
}
export function swarm(name, geometry, material, order = 12) {
  const m = new THREE.Mesh(geometry, material); m.name = name; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.renderOrder = order; m.userData.fx = m.userData.noGI = m.userData.noShelter = true; m.visible = false; m.total = geometry.instanceCount;
  /** 0..1 of the particles, hidden at 0 */
  m.show = k => { const n = Math.round(m.total * Math.min(1, k)); m.visible = n > 0; geometry.instanceCount = Math.max(1, n); }; return m;
}
/** Where the box of particles sits: around the eye, pushed forward so most of it is in view. Set once per frame. */
export const EYE = { pos: uniform(new THREE.Vector3()), fwd: uniform(new THREE.Vector3(0, 0, -1)), pixel: uniform(.001), vel: uniform(new THREE.Vector3()), phase: uniform(0) };
/** Repeats a point drifting through the world inside a box centred on c. */
export const wrap = (p, c, box) => { const q = p.sub(c).div(box).add(.5); return q.sub(floor(q)).sub(.5).mul(box).add(c); };
/** Fades the faces of the wrap box so nothing pops in: 1 inside, 0 on the shell. */
export const inside = (p, c, box) => { const q = p.sub(c).div(box).abs(); return max(max(q.x, q.y), q.z).smoothstep(.5, .38); };
export const camRight = () => normalize(cameraWorldMatrix.element(0).xyz), camUp = () => normalize(cameraWorldMatrix.element(1).xyz), toEye = p => normalize(cameraPosition.sub(p));
