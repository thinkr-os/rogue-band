import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, float, uv, texture, materialReference, mix, smoothstep, normalView, positionViewDirection, sin, floor, fract, step, hash } from 'three/tsl';
import { weather, pulse } from '../globals.js';
import { linear } from '../color.js';
const live = () => materialReference('emissive', 'color').mul(materialReference('emissiveIntensity', 'float'));
const lum = c => c.dot(vec3(.2126, .7152, .0722));
/** Gas tube: saturated at the edge, nearly white in the core. opts: tint, glow, flicker 0..1. emissive / emissiveIntensity stay live. */
export function neon(lib, o) {
  const m = new THREE.MeshStandardNodeMaterial({ color: 0x2a2624, roughness: .12, metalness: 0 }), t = linear(o.tint, linear('#ff3019')); m.emissive = new THREE.Color(...t); m.emissiveIntensity = o.glow ?? 7; const E = live(), nv = normalView.dot(positionViewDirection).abs(), core = smoothstep(.45, 1, nv);
  let k = float(1); if (o.flicker) { const T = weather.z.mul(11), n = hash(floor(T)).mul(hash(floor(T.mul(3.1)).add(7))); k = mix(float(1), step(.12, n).mul(.85).add(.15), float(o.flicker)); }
  m.emissiveNode = mix(E.mul(.55), mix(E, vec3(lum(E)), .20).mul(1.5), core).mul(k); return m;
}
/**
 * LED wall. Diodes, louvres and cabinet seams up close, a clean picture from the pit.
 * opts: pitch metres (.0039), size [w, h] metres of the whole wall (uv in metres; or uvSize), glow (peak radiance), content: Texture | TSL (uv01) => vec3
 */
export function led(lib, o) {
  const m = new THREE.MeshStandardNodeMaterial({ color: 0x08080a, roughness: .55, metalness: 0 }), us = o.uvSize || [1, 1], size = o.size || [4, 2.25], pitch = o.pitch ?? .0039; m.emissive = new THREE.Color(...linear(o.tint)); m.emissiveIntensity = o.glow ?? 4;
  const p = uv().mul(vec2(...us)).toVar(), cell = p.div(pitch).toVar(), px = cell.dFdx().abs().add(cell.dFdy().abs()), w = px.x.max(px.y).toVar(), snapped = floor(cell).add(.5).mul(pitch), at = mix(snapped, p, smoothstep(.35, .9, w)).div(vec2(...size)).toVar();
  const picture = o.content?.isTexture ? texture(o.content, at).rgb : typeof o.content === 'function' ? vec3(o.content(at)) : idle(at, size[0] / size[1]);
  const led3 = Fn(() => { const f = fract(cell), d = c => { const q = f.sub(c).abs().div(vec2(.11, .20)); return smoothstep(1.15, .8, q.x.max(q.y)); }; return vec3(d(vec2(.27, .5)), d(vec2(.5, .5)), d(vec2(.73, .5))).mul(8.6); })(), near = smoothstep(.75, .30, w);
  // 500 mm cabinets, each calibrated a hair differently
  const cab = p.div(.5), cf = fract(cab).sub(.5).abs(), seam = smoothstep(.4985, .4965, cf.x.max(cf.y)).mul(near.mul(.6).add(.4)).add(near.mul(-.6).add(.6)).clamp(0, 1), cal = hash(floor(cab.x).add(floor(cab.y).mul(57))).mul(.05).add(.975), nv = normalView.dot(positionViewDirection).abs();
  m.emissiveNode = picture.max(0).mul(mix(vec3(1), led3, near)).mul(cal).mul(seam).mul(nv.mul(.55).add(.45)).mul(live());
  const f = fract(cell).sub(.5).abs(), body = smoothstep(.40, .36, f.x.max(f.y)).mul(near); m.colorNode = mix(vec3(.005), vec3(.018), body); m.roughnessNode = mix(float(.62), float(.30), body); m.userData.giEmissive = null; return m;
}
/** House loop when nobody supplies pictures: scrolling jagged bars and rings that breathe with the show pulse. */
const idle = (q, aspect) => {
  const T = weather.z, c = q.sub(.5).mul(vec2(aspect, 1)), r = c.length(), ring = smoothstep(.06, .0, r.sub(pulse.x.oneMinus().mul(.62).add(.08)).abs()).mul(pulse.x.mul(.8).add(.2)), col = floor(q.x.mul(48)), n = hash(col.add(floor(T.mul(6)).mul(3))).mul(.5).add(hash(col.add(floor(T.mul(1.7)).mul(97))).mul(.5)), bar = step(q.y.sub(.5).abs().mul(2), n.mul(pulse.y.mul(.8).add(.12))).mul(step(.18, fract(q.x.mul(48)))), sweep = smoothstep(.0, .5, sin(q.x.add(q.y.mul(.6)).mul(14).add(T.mul(1.6))).mul(.5).add(.5)).mul(.025);
  const blood = vec3(1, .035, .012), bone = vec3(.86, .74, .55); return blood.mul(bar.mul(.8).add(sweep)).add(bone.mul(ring)).add(blood.mul(pulse.z));
};
/** Fixture lens or lamp face: bright hot spot, dark reflector rings. opts: tint, glow */
export function lamp(lib, o) {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: 0x101012, roughness: .08, metalness: 0, clearcoat: 1, clearcoatRoughness: .03 }); m.emissive = new THREE.Color(...linear(o.tint, [1, .78, .52])); m.emissiveIntensity = o.glow ?? 20; const r = uv().sub(.5).length().mul(2), nv = normalView.dot(positionViewDirection).abs(), E = live();
  m.emissiveNode = E.mul(smoothstep(.55, 0, r).pow(2).mul(1.4).add(smoothstep(1, .2, r).mul(.22).mul(sin(r.mul(46)).mul(.3).add(.7)))).mul(nv.pow(1.5)); return m;
}
