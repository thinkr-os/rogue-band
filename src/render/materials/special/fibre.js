import * as THREE from 'three/webgpu';
import { Fn, vec3, float, uv, uniform, mix, smoothstep, normalView, positionViewDirection, screenCoordinate, interleavedGradientNoise, frameId, instanceIndex, varying, bitangentViewFrame } from 'three/tsl';
import { linear } from '../color.js';
import { weather } from '../globals.js';
const V = /* glsl */`
// Strands along v (0 root, 1 tip). x: coverage, y: strand tone, z: strand depth, w: sideways slope
vec4 strands(vec2 u, float sd, float n, float dens, float fade, float wisp) {
  vec4 o = vec4(0.0);
  for (int l = 0; l < 3; l++) {
    float c = n * (0.6 + float(l) * 0.45); float bend = gn(vec2(u.x * 5.0 + float(l) * 7.0, u.y * 1.6), vec2(64.0), sd + float(l)) * 0.05 * (0.3 + u.y * 1.6); float x = (u.x + bend) * c; float i = floor(x); vec3 r = h3(vec2(i, float(l)), sd); float f = fract(x) - 0.5 - (r.x - 0.5) * 0.4;
    float len = 1.0 - r.y * r.y * wisp; float w = (0.24 + 0.24 * r.z) * sqrt(sat((len - u.y) * 5.0)); float k = (1.0 - ss(w * (1.0 - fade), w * (1.0 + fade) + 0.02, abs(f))) * step(r.x, dens); float z = 1.0 - float(l) * 0.3; if (k * z > o.x * o.z) { o = vec4(k, r.z, z, f / max(w, 0.05)); }
  }
  return o;
}
`;
/** Two shifted highlights along the strand (one the light's colour, one the hair's), wrapped diffuse and light glowing through the ends. */
class HairLighting extends THREE.PhysicalLightingModel {
  constructor(mat, n) { super(false, false, false, false, false, false); this.n = n; }
  direct({ lightDirection: L, lightColor, reflectedLight }) {
    const { tangent, tone, col, rough } = this.n, Vd = positionViewDirection, H = L.add(Vd).normalize(), N = normalView, shift = tone.sub(.5).mul(.16), lobe = (s, p) => { const T = tangent.add(N.mul(s)).normalize(), th = T.dot(H), sn = th.mul(th).oneMinus().max(0).sqrt(); return smoothstep(-1, 0, th).mul(sn.pow(p)); };
    const nl = N.dot(L), dif = nl.mul(.62).add(.38).clamp(0, 1), p = rough.mul(rough).oneMinus().mul(170).add(18), vis = nl.add(.35).div(.6).clamp(0, 1), back = Vd.dot(L.negate()).clamp(0, 1).pow(4).mul(nl.mul(-.5).add(.5));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(col).mul(dif.mul(1 / Math.PI).add(back.mul(.15)))); reflectedLight.directSpecular.addAssign(lightColor.mul(vis).mul(vec3(.03).mul(lobe(shift.sub(.07), p)).add(col.mul(1.1).add(.02).mul(lobe(shift.add(.10), p.mul(.28))).mul(.32))));
  }
}
class HairMaterial extends THREE.MeshPhysicalNodeMaterial {
  static get type() { return 'GVHairMaterial'; }
  constructor(n) { super(); this.hair = n; } customProgramCacheKey() { return super.customProgramCacheKey() + 'hair'; } setupLightingModel() { return new HairLighting(this, this.hair); } copy(s) { super.copy(s); this.hair = s.hair; return this; }
}
/**
 * Hair for cards or solid caps. Card uv: u across, v from root (0) to tip (1). Coverage is dithered, so cards sort by depth and shadow correctly.
 * opts: tint, tip (tint at the ends), density 0..1, strands (per card width), wisp 0..1 (uneven tips), cutout (false for a solid cap), roughness
 */
export function hair(lib, o) {
  lib.program.lib.add(V); const f = lib.program.lib.fn('strands', lib.webgl), root = linear(o.tint, linear('#1a1110')), tip = linear(o.tip ?? null, root.map(x => Math.min(1, x * 1.9 + .012))), u = uv(), sd = varying(Fn((_, b) => b.object.isInstancedMesh ? float(instanceIndex).mul(3).add(1) : uniform(0).onObjectUpdate(({ object }) => object.userData.seed ?? object.id % 977))(), 'vGvHair');
  const px = u.x.mul(o.strands ?? 46).fwidth().clamp(0, 1), s = f(u, sd, float(o.strands ?? 46), float(o.density ?? .86), px.mul(.8).add(.12), float(o.wisp ?? .8)).toVar(), wet = weather.x, tone = s.y;
  const col = mix(vec3(...root), vec3(...tip), smoothstep(.25, 1, u.y.add(tone.sub(.5).mul(.35)))).mul(tone.mul(.7).add(.62)).mul(s.z.mul(.65).add(.35)).mul(wet.mul(-.45).add(1)).toVar(), rough = float(o.roughness ?? .42).sub(wet.mul(.2)).toVar();
  const m = new HairMaterial({ tangent: bitangentViewFrame, tone, col, rough }); m.side = THREE.DoubleSide; m.colorNode = col; m.roughnessNode = rough.add(.15); m.metalnessNode = float(0); m.aoNode = s.z.mul(.6).add(.4).mul(smoothstep(0, .3, u.y).mul(.5).add(.5));
  if (o.cutout !== false) m.maskNode = s.x.greaterThan(interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))).mul(.9).add(.05));
  m.color.setRGB(...root.map((x, i) => (x + tip[i]) / 2)); m.roughness = .5; m.isMeshSSSNodeMaterial = true; return m;
}
