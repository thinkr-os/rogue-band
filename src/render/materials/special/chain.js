import * as THREE from 'three/webgpu';
import { vec2, vec3, float, uv, texture, mix, screenCoordinate, interleavedGradientNoise, frameId, TBNViewMatrix } from 'three/tsl';
import { linear } from '../color.js';
import { weather } from '../globals.js';
const V = /* glsl */`
// Woven diamond mesh, wires running at 45 degrees in zigzags. x coverage, yz slope, w wire height
vec4 chainLink(vec2 p, float pitch, float rad, float px) {
  vec4 o = vec4(0.0); float cov = 0.0; vec2 q = p / pitch;
  for (int k = 0; k < 2; k++) {
    // zigzag wire k: x follows a triangle wave in y; neighbours hook round each other at the knuckles
    float s = 1.0 - 2.0 * float(k); float y = q.y; float tri = abs(fract(y) - 0.5) * 2.0; float cx = (tri - 0.5) * 0.5 * s; float x = fract(q.x + float(k) * 0.5 - cx + 0.5) - 0.5; float side = sign(fract(y) - 0.5) * s; float d = x * 0.7071 * pitch; float w = max(rad, px * 0.5); float c = (1.0 - ss(w - px * 0.5, w + px * 0.5, abs(d))) * min(1.0, rad / w); float over = 0.5 + 0.5 * cos(y * TAU) * s; float h = sqrt(sat(1.0 - d * d / (rad * rad))) * 0.6 + over * 0.4;
    float zz = c * (0.2 + h); if (zz > cov) { cov = zz; vec2 n = normalize(vec2(1.0, side)); o = vec4(c, n * clamp(d / rad, -1.0, 1.0), h); }
  }
  return o;
}
`;
/** Chain-link fence. uv in metres. opts: pitch (.055), wire radius (.0016), tint, rust 0..1, uvSize. Cut out of the shadow map as well. */
export function chainLink(lib, o) {
  lib.program.lib.add(V); const f = lib.program.lib.fn('chainLink', lib.webgl), us = o.uvSize || [1, 1], p = uv().mul(vec2(...us)), px = p.x.fwidth().max(p.y.fwidth()), c = f(p, float(o.pitch ?? .055), float(o.wire ?? .0016), px).toVar(), g = texture(lib.set('grunge', { seed: 1 }).albedoHeight, p.mul(.8)), t = linear(o.tint, [.56, .57, .58]), rust = g.w.mul(1.1).add(c.w.oneMinus().mul(.25)).sub(float(1.05).sub(float(o.rust ?? .35).mul(.6))).mul(5).clamp(0, 1).toVar();
  const m = new THREE.MeshStandardNodeMaterial({ metalness: .8, roughness: .45 }); m.side = THREE.DoubleSide; m.color.setRGB(...t.map(x => x * .8));
  m.maskNode = c.x.greaterThan(interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))).mul(.92).add(.04)); m.colorNode = mix(vec3(...t).mul(g.w.mul(.4).add(.8)), vec3(.20, .075, .03), rust).mul(c.w.mul(.5).add(.5)); m.metalnessNode = rust.oneMinus().mul(.95); m.roughnessNode = mix(float(.38), float(.92), rust).sub(weather.x.mul(.15)); const z = c.y.mul(c.y).add(c.z.mul(c.z)).oneMinus().max(.05).sqrt(); m.normalNode = TBNViewMatrix.mul(vec3(c.y, c.z, z)).normalize(); return m;
}
