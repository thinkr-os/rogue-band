import * as THREE from 'three/webgpu';
import { Fn, If, all, subBuild, positionLocal, positionPrevious, texture, mrt, output, velocity, normalWorld, vec2, vec4, float, ivec2, metalness, roughness, diffuseColor, ambientOcclusion, screenCoordinate, packNormalToOctahedral, unpackOctahedralToNormal } from 'three/tsl';
import { Pass, pair } from '../common.js';
/**
 * 32 bytes per pixel, WebGPU's guaranteed limit:
 *   output    RGBA16F  direct light + emission
 *   normal    RG16F    world normal, octahedral
 *   albedo    RGBA8    sqrt(base colour), material occlusion
 *   velocity  RG16F    ndc motion without jitter
 *   material  RGBA8    metalness, roughness, indirect mask (0 = unlit), reflection mask (0 = surface brings its own mirror)
 * Material authors: userData.noReflections = true clears the reflection mask, userData.unlit = true the indirect mask.
 */
export class GBuffer {
  constructor(U, w, h) {
    patchMotion(); this.U = U; const t = this.target = new THREE.RenderTarget(w, h, { count: 5, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: 0 });
    ['output', 'normal', 'albedo', 'velocity', 'material'].forEach((n, i) => { t.textures[i].name = n; t.textures[i].generateMipmaps = false; });
    t.textures[1].format = t.textures[3].format = THREE.RGFormat; t.textures[2].type = t.textures[4].type = THREE.UnsignedByteType; t.textures[0].minFilter = t.textures[0].magFilter = THREE.LinearFilter;
    const d = t.depthTexture = new THREE.DepthTexture(w, h); d.name = 'depth'; d.isRenderTargetTexture = true;
    this.color = texture(t.textures[0]); this.normalT = texture(t.textures[1]); this.albedoT = texture(t.textures[2]); this.velocityT = texture(t.textures[3]); this.materialT = texture(t.textures[4]); this.depth = texture(d);
    const mask = Fn((_, b) => float(b.material.lights === false || b.material.isMeshBasicMaterial || b.material.isMeshBasicNodeMaterial || b.material.userData.unlit || b.material.userData.isSky ? 0 : 1))();
    const refl = Fn((_, b) => float(b.material.userData.noReflections ? 0 : 1))();
    const lit = (n, other) => Fn((_, b) => b.material.lights === false || b.material.isMeshBasicNodeMaterial || b.material.isMeshBasicMaterial ? other : n)();
    this.mrt = mrt({ output, normal: packNormalToOctahedral(normalWorld), albedo: vec4(diffuseColor.rgb.clamp().sqrt(), ambientOcclusion), velocity, material: vec4(lit(metalness, float(0)), lit(roughness, float(1)), mask, refl) });
  }
  resize(w, h) { this.target.setSize(w, h); }
  // ---- TSL, p = 0..1 screen uv ----
  /** texel of the full-resolution internal buffers under screen uv p */
  texel(p) { return ivec2(p.mul(this.U.size).floor().clamp(vec2(0), this.U.size.sub(1))); }
  depthAt(p) { return this.depth.load(this.texel(p)).r; }
  normalAt(p) { return unpackOctahedralToNormal(this.normalT.load(this.texel(p)).xy); }
  dispose() { this.target.dispose(); }
}
/**
 * A material with its own positionNode has to write positionPrevious too, or three derives its motion from the untouched vertex: the history of
 * that surface is thrown away every frame and it flickers. Where the material left positionPrevious alone, treat the vertex as standing still
 * within its object.
 */
let patched = false;
function patchMotion() {
  if (patched) return; patched = true; const P = THREE.NodeMaterial.prototype, setup = P.setupPosition;
  P.setupPosition = function (builder) {
    const node = this.positionNode; if (!node || !builder.renderer.getMRT()?.has('velocity')) return setup.call(this, builder);
    this.positionNode = null; try { setup.call(this, builder); } finally { this.positionNode = node; }
    const before = positionPrevious.toVar(); positionLocal.assign(subBuild(node, 'POSITION', 'vec3')); If(all(positionPrevious.equal(before)), () => { positionPrevious.assign(positionLocal); }); return positionLocal;
  };
}
/** Half-resolution linear depth (r) and octahedral world normal (g,b packed) for the screen-space passes. */
export class Prep {
  constructor(U, g, W, H) {
    this.U = U; this.w = W >> 1; this.h = H >> 1;
    const t = this.target = new THREE.RenderTarget(this.w, this.h, { count: 2, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType });
    t.textures[0].name = 'half depth'; t.textures[0].type = THREE.FloatType; t.textures[0].format = THREE.RedFormat; t.textures[1].name = 'half normal'; t.textures[1].format = THREE.RGBAFormat;
    this.depthT = texture(t.textures[0]); this.normalT = texture(t.textures[1]);
    if (g.forward) { this.pass = new Pass('half prep', pair(() => { const d = g.depth.load(ivec2(screenCoordinate.xy.floor()).mul(2)).r.toVar(); return [vec4(d.greaterThanEqual(1).select(1e6, U.linear(d)), 0, 0, 1), vec4(0)]; })); return; }
    this.pass = new Pass('half prep', pair(() => {
      const c = ivec2(screenCoordinate.xy.floor()).mul(2).toVar(), d = g.depth.load(c).r.toVar(), m = g.materialT.load(c), z = d.greaterThanEqual(1).select(1e6, U.linear(d));
      return [vec4(z, 0, 0, 1), vec4(g.normalT.load(c).xy, m.y, m.z)];
    }));
  }
  render(r) { const w = this.U.size.value.x >> 1, h = this.U.size.value.y >> 1; this.pass.render(r, this.target, w, h); }
  resize(W, H) { this.w = W >> 1; this.h = H >> 1; this.target.setSize(this.w, this.h); }
  // ---- TSL ----
  texel(p) { const s = this.U.size.mul(.5); return ivec2(p.mul(s).floor().clamp(vec2(0), s.sub(1))); }
  z(p) { return this.depthT.load(this.texel(p)).r; }
  nr(p) { return this.normalT.load(this.texel(p)); }
  n(p) { return unpackOctahedralToNormal(this.nr(p).xy); }
  dispose() { this.target.dispose(); this.pass.dispose(); }
}
