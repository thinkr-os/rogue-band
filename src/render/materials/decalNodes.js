import { attribute, uv, varying, mix, step, positionView, normalViewGeometry } from 'three/tsl';
/**
 * Atlas lookups shared by stand-alone decals and decals painted into a wall. `tex('texE'|'texS')` supplies a texture node.
 * Vertex attributes: rect (atlas u0 v0 u1 v1), look (seed, softness, opacity, wear), tint.
 */
export function decalNodes(tex) {
  const rect = varying(attribute('rect', 'vec4')), look = varying(attribute('look', 'vec4')), tint = varying(attribute('tint', 'vec3')), u = mix(rect.xy, rect.zw, uv().clamp(0, 1)).toVar(), sample = (n, at) => { const t = tex(n); return t.isTextureNode ? t.sample(at) : t.context({ getUV: () => at }); };
  const cov = sample('texE', u).toVar(), hgt = sample('texS', u).toVar(), enc = cov.rgb.div(cov.a.max(.004)).clamp(0, 1);
  // the atlas is premultiplied in encoded space, so it is decoded here rather than by the sampler; print never reaches paper white
  const color = mix(enc.div(12.92), enc.add(.055).div(1.055).pow(2.4), step(.04045, enc)).mul(tint).mul(.82).toVar();
  return { cov, hgt, look, u, color };
}
/** Relief from the height channel by screen derivatives: only the paper's wrinkles and torn edges need it. */
export function decalNormal(hgt, look) {
  const h = hgt.y.sub(.5).mul(.012), P = positionView, dx = P.dFdx(), dy = P.dFdy(), N = normalViewGeometry, r1 = dy.cross(N), r2 = N.cross(dx), det = dx.dot(r1), grad = r1.mul(h.dFdx()).add(r2.mul(h.dFdy())).mul(det.sign()); return det.abs().mul(N).sub(grad.mul(look.y.oneMinus().mul(.6).add(.4))).normalize();
}
