import * as THREE from 'three/webgpu';
import { Fn, If, output, positionWorld, positionView, positionViewDirection, cameraPosition, normalize, overrideNodes, uv, vec2, vec3, vec4, float, max, mix, dot, exp, texture, length, uniform, renderGroup } from 'three/tsl';
import { Pass, target } from '../common.js';
/** Exponential height fog for venues that bring no fogNode of their own. Set density 0 to switch it off; colours may be driven every frame. */
export class HeightFog {
  constructor() {
    const u = (v) => uniform(v).setGroup(renderGroup); this.density = u(0); this.falloff = u(.12); this.base = u(0); this.color = u(new THREE.Color(.02, .025, .035)); this.sunColor = u(new THREE.Color(0, 0, 0)); this.sunDir = u(new THREE.Vector3(0, 1, 0)); this.gain = u(1); this.inscatter = null;
    this.node = Fn(() => { const v = positionWorld.sub(cameraPosition).toVar(), d = length(v).max(1e-4).toVar(); return vec4(this.apply(output.rgb, v.div(d), d), output.a); })();
  }
  /** TSL (dir, distance) => vec3 radiance the air scatters towards the eye. Replaces the flat colour. */
  setInscatter(fn) { this.inscatter = fn; }
  transmittance(dir, dist) { const k = this.falloff, a = dir.y.mul(k).toVar(), x = a.mul(dist).clamp(-40, 40).toVar(), i = x.abs().lessThan(1e-3).select(dist, exp(x.negate()).oneMinus().div(a.abs().lessThan(1e-6).select(1e-6, a))); return exp(this.density.mul(this.gain).mul(exp(cameraPosition.y.sub(this.base).mul(k).negate().min(8))).mul(i).negate()); }
  apply(rgb, dir, dist) { const c = this.inscatter ? this.inscatter(dir, dist) : this.color.add(this.sunColor.mul(max(dot(dir, this.sunDir), 0).pow(8))); return mix(c, rgb, this.transmittance(dir, dist)); }
}
/** Karis' environment BRDF fit: scale and bias for F0. */
export const envBRDF = (rough, nv) => { const r = rough.mul(vec4(-1, -.0275, -.572, .022)).add(vec4(1, .0425, 1.04, -.04)).toVar(), a = r.x.mul(r.x).min(exp(nv.mul(-9.28).mul(.6931472))).mul(r.x).add(r.y); return vec2(-1.04, 1.04).mul(a).add(r.zw); };
/** Adds indirect light, reflections, fog and haze to the G-buffer's direct light. */
export class Composite {
  constructor(src, tier, W, H) {
    this.src = src; this.tier = tier; const t = this.target = target('output', W, H); this.color = texture(t.texture);
    // same colour texture with the scene's depth attached, for the transparent pass (the composite itself has to read that depth)
    const f = this.forward = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType }); f.texture = t.texture; f.depthTexture = src.gbuffer.target.depthTexture; this.debug = null; this.build(null);
  }
  resize(W, H) { this.target.setSize(W, H); this.forward.setSize(W, H); this.primed = false; }
  /**
   * three recreates a target's textures the first time it sees the target at a new size. The G-buffer, `forward` and `target` share textures, so the
   * last one it meets would destroy an attachment the others have already cached (every later frame then fails to submit). Introduce all three before any draws.
   */
  prime(r, ...more) { if (this.primed) return; this.primed = true; for (const t of [this.src.gbuffer.target, this.forward, this.target, ...more]) if (t) r.initRenderTarget(t); }
  /** fogNode: the venue scene's own fog node, evaluated here with reconstructed positions. */
  build(fogNode, debug = '') {
    this.pass?.dispose(); const { U, gbuffer: g, indirect, haze } = this.src;
    this.pass = new Pass('composite', Fn(() => {
      const p = uv().toVar(), d = g.depthAt(p).toVar(), col = g.color.load(g.texel(p)).toVar(), z = U.linear(d).toVar(), hit = d.lessThan(1), Pv = U.viewPos(p, z).toVar(), Pw = U.viewInv.mul(vec4(Pv, 1)).xyz.toVar();
      If(hit, () => {
        const m = g.materialT.load(g.texel(p)).toVar(), al = g.albedoT.load(g.texel(p)).toVar(), N = g.normalAt(p).toVar(), alb = al.rgb.mul(al.rgb).toVar(), V = normalize(vec3(U.camPos).sub(Pw)).toVar(), nv = max(dot(N, V), 1e-3).toVar(), ao = float(1).toVar();
        If(m.z.greaterThan(.1), () => {
          const { E, S } = indirect.upsample(p, z, N), e = E.toVar(), F0 = mix(vec3(.04), alb, m.x), ab = envBRDF(m.y.max(.03), nv).toVar(); ao.assign(e.a.mul(al.a));
          const occ = nv.add(ao).pow(exp(m.y.mul(-11.1).sub(.7))).sub(1).add(ao).clamp().toVar(), spec = F0.mul(ab.x).add(ab.y);
          if (debug === 'gi') col.assign(vec4(e.rgb.div(Math.PI), 1)); else if (debug === 'ao') col.assign(vec4(vec3(ao), 1)); else if (debug === 'refl') col.assign(vec4(S.rgb, 1)); else if (debug === 'direct') { /* as is */ }
          else col.rgb.addAssign(alb.mul(m.x.oneMinus()).mul(spec.oneMinus()).mul(e.rgb).mul(al.a).div(Math.PI).mul(m.z).add(S.rgb.mul(spec).mul(occ).mul(m.w)));
        });
        if (debug === 'normal') col.assign(vec4(N.mul(.5).add(.5), 1)); if (debug === 'albedo') col.assign(vec4(alb, 1));
        if (fogNode && !debug) {
          output.assign(vec4(col.rgb, 1)); col.assign(fogNode.overrideNodes([[positionWorld, () => Pw], [positionView, () => Pv], [positionViewDirection, () => normalize(Pv.negate())], [cameraPosition, () => vec3(U.camPos)]]));
        }
      });
      if (haze && debug === 'haze') col.assign(vec4(haze.upsample(p, hit.select(z, 1e5)).rgb.mul(4), 1));
      if (haze && !debug) { const h = haze.upsample(p, hit.select(z, 1e5)).toVar(); col.assign(vec4(col.rgb.mul(h.a).add(h.rgb), 1)); }
      return vec4(max(col.rgb, 0).min(3e4), 1);
    })());
  }
  render(r) { const s = this.src.U.size.value; this.pass.render(r, this.target, s.x, s.y, false); }
  dispose() { this.pass.dispose(); this.forward.dispose(); this.target.dispose(); }
}
