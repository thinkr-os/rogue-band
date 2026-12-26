import * as THREE from 'three/webgpu';
import { vec2, vec3, float, uv, uniform, texture, materialReference, mix, smoothstep, positionWorld, normalView, positionViewDirection, TBNViewMatrix, cameraPosition } from 'three/tsl';
import { weather } from '../globals.js';
import { linear } from '../color.js';
import { GLASS_RATIO } from '../art/glass.js';
const V = /* glsl */`
// Leaded light. c0: glass colour, lead   c1: slope of the came and of the hand-blown sheet, thickness, seed bubbles
mat4 leaded(tex2D tE, tex2D tG, vec2 u, vec2 dx, vec2 dy, vec2 m, vec2 mx, vec2 my) {
  vec4 t = TEXG(tE, u, dx, dy); vec2 s = TEXS(tE); vec2 e = 2.0 / s; float lead = 1.0 - t.w;
  float r = TEXG(tE, u + vec2(e.x, 0.0), dx, dy).w - TEXG(tE, u - vec2(e.x, 0.0), dx, dy).w; float q = TEXG(tE, u + vec2(0.0, e.y), dx, dy).w - TEXG(tE, u - vec2(0.0, e.y), dx, dy).w;
  vec4 g = TEXG(tG, m * 1.3, mx * 1.3, my * 1.3); vec4 g2 = TEXG(tG, m * vec2(4.0, 1.4) + 0.4, mx * vec2(4.0, 1.4), my * vec2(4.0, 1.4)); float h = 0.012;
  float a = TEXG(tG, m * vec2(4.0, 1.4) + 0.4 + vec2(h, 0.0), mx * 4.0, my * 1.4).y - g2.y; float b = TEXG(tG, m * vec2(4.0, 1.4) + 0.4 + vec2(0.0, h), mx * 4.0, my * 1.4).y - g2.y;
  vec2 sd = vor1(m * 70.0, vec2(4096.0), 5.0, 1.0); float bub = (1.0 - ss(0.06, 0.13, sd.x)) * step(0.80, sd.y); vec3 col = t.xyz / max(t.w, 0.02);
  return mat4(vec4(col, ss(0.30, 0.62, lead)), vec4(vec2(r, q) * 1.5 * lead + vec2(a, b) * 1.6 * (1.0 - lead), g.w * 0.55 + g2.y * 0.45, bub), vec4(g.x, g2.w, 0.0, 0.0), vec4(0.0));
}
`;
/**
 * Leaded window lit from behind. opts: design 'rose' | 'reaper' | 'raven' | 'quarry', glow (radiance of white glass), tint, artSize [w, h] in uv units,
 * sun [x, y, z] (direction the light comes from: panes seen against it burn hotter). material.emissiveIntensity stays live and drives the glow.
 */
export function stainedGlass(lib, o) {
  const design = GLASS_RATIO[o.design] ? o.design : 'rose', art = lib.art('glass_' + design), size = o.artSize || [1, 1], m = new THREE.MeshStandardNodeMaterial({ color: 0x1a1614, roughness: .16, metalness: 0 });
  lib.program.lib.add(V); const f = lib.program.lib.fn('leaded', lib.webgl), t = linear(o.tint), G = lib.set('grunge', { seed: 1 }).albedoHeight;
  m.emissiveMap = art; m.emissive = new THREE.Color(...t); m.emissiveIntensity = o.glow ?? 3;
  const metres = o.metres || [size[0] === 1 ? 1.6 : size[0], size[1] === 1 ? 1.6 * GLASS_RATIO[design] : size[1]], u = uv().div(vec2(...size)).toVar(), k = u.mul(vec2(...metres)).toVar(), q = f(texture(art), texture(G), u, u.dFdx(), u.dFdy(), k, k.dFdx(), k.dFdy()).toVar(), c = q.element(0), s = q.element(1), z = q.element(2);
  const E = materialReference('emissive', 'color').mul(materialReference('emissiveIntensity', 'float')), clear = c.w.oneMinus(), sun = vec3(...(o.sun || [0, .5, 1])).normalize(), look = positionWorld.sub(cameraPosition).normalize(), hot = look.dot(sun).clamp(0, 1).pow(6).mul(.9).add(.72);
  // thicker ream transmits less of everything but its own hue
  const thick = s.z.mul(1.2).add(.35), pane = c.rgb.max(.002).pow(vec3(thick.mul(.5).add(.75))).mul(mix(1.12, .72, s.z)).mul(z.x.mul(-.45).add(1));
  m.colorNode = mix(c.rgb.mul(.10), vec3(.036, .034, .033).mul(s.z.add(.5)), c.w); m.metalnessNode = c.w.mul(.55); m.roughnessNode = mix(float(.07).add(z.x.mul(.25)).add(weather.x.mul(-.03)), float(.58), c.w); m.emissiveNode = pane.mul(s.w.mul(.35).add(1)).mul(E).mul(hot).mul(clear);
  m.normalNode = TBNViewMatrix.mul(vec3(s.xy.mul(-1), 1).normalize()).normalize(); m.side = THREE.DoubleSide; m.userData.art = art; m.userData.averageGlow = .22; return m;
}
/** Clear or tinted sheet: Fresnel mirror over smudges, dust and fingerprints. opts: tint, smudge 0..1, dirt 0..1, opacity, roughness, uvSize */
export function glass(lib, o) {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: o.roughness ?? .04, metalness: 0, transparent: true, depthWrite: false, side: o.side ?? THREE.DoubleSide }), G = lib.set('grunge', { seed: 1 }).albedoHeight, t = linear(o.tint, [.55, .6, .58]), us = o.uvSize || [1, 1], k = uv().mul(vec2(...us)), g = texture(G, k.mul(.9)), g2 = texture(G, k.mul(2.7).add(.3));
  const sm = uniform(o.smudge ?? .35), di = uniform(o.dirt ?? .1), film = smoothstep(.35, .85, g.y.mul(.6).add(g2.w.mul(.5))).mul(.55).add(g2.z.mul(1.3)).mul(sm).clamp(0, 1), dust = smoothstep(.35, 1.05, g.w.mul(.55).add(g2.w.mul(.35)).add(g2.x.mul(.25))).mul(di), F = normalView.dot(positionViewDirection).abs().oneMinus().pow(5).mul(.96).add(.04), a = F.max(float(o.opacity ?? .06)).add(film.mul(.05)).add(dust.mul(.55)).clamp(0, 1);
  // colour is premultiplied so highlights stay at full strength over the clear parts
  m.colorNode = vec3(...t).mul(.08).add(mix(vec3(0), vec3(.42, .40, .36), film.mul(.10).add(dust.mul(.8)))); m.opacityNode = a; m.roughnessNode = mix(float(o.roughness ?? .04), float(.42), film.mul(.8).add(dust).clamp(0, 1)); m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.color.setRGB(...t); m.opacity = .15; m.smudge = sm; m.dirt = di; return m;
}
