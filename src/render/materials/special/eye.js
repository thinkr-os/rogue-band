import * as THREE from 'three/webgpu';
import { vec3, vec4, float, uniform, positionLocal, normalLocal, cameraPosition, modelWorldMatrixInverse, transformNormalToView, mix, smoothstep } from 'three/tsl';
import { linear } from '../color.js';
const V = /* glsl */`
// Eyeball looking along +z, unit radius. n: surface direction, v: towards the eye of the viewer. c0 colour, wetness mask   c1 normal, roughness   c2 glow mask
mat4 eyeball(vec3 n, vec3 v, vec3 ca, vec3 cb, float pupil, float slit, float blood) {
  float r = length(n.xy); float front = step(0.0, n.z); float ir = 0.46; float cornea = front * (1.0 - ss(ir * 0.96, ir * 1.06, r));
  // refract through the cornea and land on a flat iris set back from the bulge
  vec3 d = -v; float eta = 0.75; float ci = dot(n, v); float k = 1.0 - eta * eta * (1.0 - ci * ci); vec3 t = eta * d + (eta * ci - sqrt(max(k, 0.0))) * n; float depth = (n.z - 0.80) / max(-t.z, 0.25); vec2 p = n.xy + t.xy * max(depth, 0.0) * 0.9; float q = length(p) / ir; float a = atan2(p.y, p.x);
  float pr = mix(length(p), length(vec2(p.x * 3.4, p.y * 0.72)), slit) / ir; float fib = fb(vec2(a / TAU * 60.0, q * 4.0), vec2(60.0, 64.0), 3.0, 4); float fib2 = gn(vec2(a / TAU * 150.0, q * 3.0), vec2(150.0, 64.0), 5.0); float cry = vor1(vec2(a / TAU * 18.0, q * 5.0), vec2(18.0, 64.0), 6.0, 1.0).x;
  vec3 iris = mix(cb, ca, ss(0.25, 0.95, q + fib * 0.22)); iris = iris * (0.70 + fib * 0.55 + fib2 * 0.35) * (0.75 + 0.5 * ss(0.05, 0.5, cry)); iris = mix(iris, cb * 1.5, (1.0 - ss(0.0, 0.10, abs(q - pupil - 0.17 + fib * 0.05))) * 0.45); iris = iris * (1.0 - ss(0.80, 1.0, q) * 0.86); float pu = 1.0 - ss(pupil - 0.03, pupil + 0.03, pr + fib * 0.02); iris = mix(iris, vec3(0.002), pu);
  float back = sat(0.5 + dot(p, -v.xy) * 1.1); iris = iris * mix(0.7, 1.55, back);
  float az = atan2(n.y, n.x); float ang = acos(clamp(n.z, -1.0, 1.0)); vec2 vq = vec2(az / TAU * 9.0, ang * 2.2); vec2 vw = vq + vec2(gn(vq * 2.0, vec2(18.0, 64.0), 8.0), gn(vq * 2.0, vec2(18.0, 64.0), 9.0)) * 0.35; float vein = pow(1.0 - abs(gn(vw * vec2(2.0, 1.0), vec2(18.0, 64.0), 10.0)), 16.0) * ss(0.55, 1.35, ang) + pow(1.0 - abs(gn(vw * vec2(5.0, 2.0), vec2(45.0, 64.0), 11.0)), 24.0) * 0.6 * ss(0.65, 1.4, ang);
  vec3 scl = mix(vec3(0.74, 0.70, 0.66), vec3(0.66, 0.40, 0.34), ss(0.75, 1.5, ang) * (0.3 + blood * 0.7)); scl = mix(scl, vec3(0.42, 0.045, 0.03), sat(vein) * (0.25 + blood * 0.75)); scl = scl * (1.0 - (1.0 - ss(0.0, 0.12, r - ir)) * 0.42 * front);
  vec3 bulge = normalize(vec3(n.xy * mix(1.0, 1.42, cornea), n.z)); float bump = gn(n.xy * 26.0, vec2(4096.0), 12.0) * 0.02 * (1.0 - cornea);
  return mat4(vec4(mix(scl, iris, cornea), cornea), vec4(normalize(bulge + bump), mix(0.30, 0.10, cornea)), vec4(cornea * (1.0 - pu) * (1.0 - ss(0.6, 1.0, q)), 0.0, 0.0, 0.0), vec4(0.0));
}
`;
/**
 * Wet, refracting eyeball for a sphere that looks along its local +z.
 * opts: tint (iris rim), inner (iris centre), pupil 0..1, slit 0..1 (goat to cat), blood 0..1, glow (iris glow radiance). material.eye = { pupil, blood, glow } are live uniforms.
 */
export function eye(lib, o) {
  lib.program.lib.add(V); const f = lib.program.lib.fn('eyeball', lib.webgl), pu = uniform(o.pupil ?? .36), bl = uniform(o.blood ?? .35), gl = uniform(o.glow ?? 0), a = linear(o.tint, linear('#3b5a4c')), b = linear(o.inner, linear('#b98a3c'));
  const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xb7aaa0, roughness: .2, clearcoat: 1, clearcoatRoughness: .02 }), n = normalLocal.normalize(), vl = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(positionLocal).normalize(), e = f(n, vl, vec3(...a), vec3(...b), pu, float(o.slit ?? 0), bl).toVar(), N = transformNormalToView(e.element(1).xyz).normalize();
  m.colorNode = e.element(0).xyz; m.roughnessNode = float(.42); m.normalNode = N; m.clearcoatNode = float(1); m.clearcoatRoughnessNode = mix(float(.10), float(.025), e.element(0).w); m.clearcoatNormalNode = N; m.emissiveNode = vec3(...b).mul(1.4).mul(e.element(2).x).mul(gl); m.aoNode = smoothstep(-.2, .7, n.z).mul(.55).add(.45);
  m.eye = { pupil: pu, blood: bl, glow: gl }; return m;
}
