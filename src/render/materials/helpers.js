import { texture, vec2, vec3, float, mix } from 'three/tsl';
import { weather } from './globals.js';
/**
 * Read a baked set in your own node graph. `p` is a vec2 in metres.
 * Returns { albedo, height, normal (tangent space), roughness, aux }; aux is occlusion, metalness or paint mask, see the catalogue row.
 */
export function sampleSet(set, p) {
  // texture() turns render targets over on WebGL, the sets are already the right way up
  const q = p.div(vec2(...set.metres)).toVar(), at = set.flip ? vec2(q.x, q.y.oneMinus()) : q, a = texture(set.albedoHeight, at).toVar(), b = texture(set.normalRough, at).toVar(), n = b.xy.mul(2.00787).sub(1.00787);
  return { albedo: a.rgb, height: a.a, normal: vec3(n, n.dot(n).oneMinus().max(.04).sqrt()), roughness: b.z, aux: b.w };
}
/** The library's rain response for custom materials: darkens and tightens by the global wetness. porosity 0 (metal) .. 1 (dry stone). */
export function wetted(color, roughness, porosity = .5, amount = weather.x) {
  const k = float(amount).clamp(0, 1), l = color.dot(vec3(.2126, .7152, .0722)); return { color: mix(vec3(l), color, k.mul(.3 * porosity).add(1)).max(0).mul(mix(float(1), float(.92 - .5 * porosity), k)), roughness: mix(roughness, roughness.min(.18), k) };
}
