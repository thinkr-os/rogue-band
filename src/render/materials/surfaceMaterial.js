import * as THREE from 'three/webgpu';
import { Fn, If, vec2, vec3, vec4, float, property, varying, uniform, Discard, cameraProjectionMatrix, positionView, materialReference, referenceAttribute, instanceIndex, modelWorldMatrix, positionWorld, positionGeometry, normalGeometry, normalWorldGeometry, negateOnBackSide, cameraPosition, cameraViewMatrix, cameraWorldMatrix, uv, normalView, normalViewGeometry, positionViewDirection, diffuseContribution, mix, int, anisotropyT, anisotropyB, attribute, emissive as emissiveProp } from 'three/tsl';
import { VSL } from './vsl.js';
import { NOISE } from './noise.js';
import { COMMON, surfaceSource } from './surface.vsl.js';
import { weather } from './globals.js';

const N_PACKS = 16;
const NODE_KEYS = ['colorNode', 'normalNode', 'roughnessNode', 'metalnessNode', 'aoNode', 'emissiveNode', 'opacityNode', 'maskNode', 'positionNode', 'clearcoatNode', 'clearcoatRoughnessNode', 'clearcoatNormalNode', 'sheenNode', 'sheenRoughnessNode', 'anisotropyNode', 'iridescenceNode', 'iridescenceThicknessNode', 'iridescenceIORNode', 'depthNode', 'mrtNode', 'outputNode', 'envNode', 'alphaTestNode', 'castShadowNode', 'receivedShadowNode', 'castShadowPositionNode', 'vertexNode', 'backdropNode', 'transmissionNode', 'thicknessNode', 'specularColorNode', 'specularIntensityNode', 'iorNode'];

/** Physical lighting plus relief self-shadowing and wrapped / back-lit scattering, all per light. */
class SurfaceLighting extends THREE.PhysicalLightingModel {
  constructor(mat, v) { super(mat.useClearcoat, mat.useSheen, mat.useIridescence, mat.useAnisotropy, false, false, false, mat.useDiffuseRoughness); this.v = v; this.count = 0; }
  direct(data, builder) {
    const { v } = this, L = data.lightDirection; let { lightColor } = data;
    const light = data.lightNode?.light, casts = !light || light.castShadow || light.isDirectionalLight;
    if (v.shadowNode && casts && this.count++ < v.shadowLights) lightColor = lightColor.mul(v.shadowNode(L)).toVar();
    super.direct({ ...data, lightColor }, builder);
    if (v.sss) {
      // energy that enters lit skin and leaves past the terminator (per channel), plus light through thin parts
      const { radius, through, power, ambient } = v.sss, nl = normalView.dot(L), w = radius, wrapped = nl.add(w).div(w.add(1)).clamp(0, 1).mul(nl.add(w).div(w.add(1)).clamp(0, 1)).div(w.add(1).mul(.5).add(.5));
      const bleed = wrapped.sub(nl.clamp(0, 1)).max(0), back = positionViewDirection.dot(L.add(normalView.mul(.25)).normalize().negate()).clamp(0, 1).pow(power).add(ambient).mul(nl.negate().mul(.5).add(.5).clamp(0, 1));
      data.reflectedLight.directDiffuse.addAssign(data.lightColor.mul(diffuseContribution).mul(bleed.add(vec3(through).mul(back))).mul(1 / Math.PI));
    }
  }
}

/**
 * All library surfaces are this one class. Materials that share a `variant` share node objects, hence one pipeline;
 * what differs lives in per-material uniforms (gv0..gv12, texA..texM) read through materialReference().
 * Node slots stay assignable: replacing one gives that material a program of its own.
 */
export class SurfaceMaterial extends THREE.MeshPhysicalNodeMaterial {
  static get type() { return 'GVSurfaceMaterial'; }
  constructor(variant = null) {
    super(); this.variant = null; this.layer = null; this.texA = this.texB = this.texG = this.texM = this.texE = this.texS = null;
    for (let i = 0; i < N_PACKS; i++) this['gv' + i] = new THREE.Vector4();
    if (variant) this.setVariant(variant);
  }
  setVariant(v) { this.variant = v; for (const k in v.nodes) this[k] = v.nodes[k]; return this; }
  customProgramCacheKey() { const v = this.variant; return v && NODE_KEYS.every(k => (this[k] ?? null) === (v.nodes[k] ?? null)) ? 'gv:' + v.id : super.customProgramCacheKey(); }
  setupLightingModel() { return this.variant ? new SurfaceLighting(this, this.variant) : super.setupLightingModel(); }
  setupVariants(builder) {
    super.setupVariants(builder);
    // brushed grain follows the projection, not the mesh tangents
    if (this.useAnisotropy && this.variant?.tangentView) { const t = this.variant.tangentView; anisotropyT.assign(t); anisotropyB.assign(normalView.cross(t).normalize()); }
  }
  copy(src) { super.copy(src); this.variant = src.variant; this.layer = src.layer; for (const k of ['texA', 'texB', 'texG', 'texM', 'texE', 'texS']) this[k] = src[k]; return this; }
  // readable aliases for the packs a venue may want to animate
  get wear() { return this.gv3.x; } set wear(x) { this.gv3.x = x; }
  get dirt() { return this.gv3.y; } set dirt(x) { this.gv3.y = x; }
  get wet() { return this.gv7.x; } set wet(x) { this.gv7.x = x; }
}

const pN = property('vec3', 'gvNormalW'), pC = property('vec4', 'gvC'), pU = property('vec4', 'gvU'), pR = property('float', 'gvR'), pO = property('float', 'gvAO');
export const surfaceOut = { normalWorld: pN, metal: pC.x, height: pC.y, wet: pC.z, lod: pC.w, uv: pU.xy, roughness: pR, ao: pO };

export class SurfaceProgram {
  constructor({ webgl, shadowLights = 4 }) { this.webgl = webgl; this.shadowLights = shadowLights; this.lib = new VSL(NOISE, COMMON); this.variants = new Map(); }
  /** Nodes that run one surface program. `at` prefixes the pack names, so a second surface can live in material.layer. */
  #surface(o, id, at = '') {
    const src = surfaceSource({ ...o, id }); this.lib.add(src.source); const surf = this.lib.fn(src.surf, this.webgl), ref = (n, t) => materialReference(at + n, t), g = Array.from({ length: N_PACKS }, (_, i) => ref('gv' + i, 'vec4')), [tA, tB, tG, tM] = ['texA', 'texB', 'texG', 'texM'].map(n => ref(n, 'texture'));
    const h3 = this.lib.fn('h3', this.webgl), W = positionWorld, V = cameraPosition.sub(W), dist = V.length(), tag = at ? 'L' : '';
    // per-instance variation without extra attributes; a plain mesh may set userData.seed
    const inst = varying(Fn((_, b) => {
      const own = uniform(0).onObjectUpdate(({ object }) => object.userData.seed || 0); if (!b.object.isInstancedMesh) return o.proj === 'world' ? vec4(0, 0, .5, .5) : vec4(own.mul(vec2(31, 17)).floor().div(g[1].xy), own.mul(12.9898).add(.5).fract(), own.mul(4.1414).add(.5).fract());
      const r = h3(vec2(float(instanceIndex), own), float(3)), shift = o.tile === 'none' ? r.xy.mul(7) : r.xy.mul(48).floor().div(g[1].xy); return vec4(o.proj === 'world' ? vec2(0) : shift, r.z, r.x.add(r.y).fract());
    }, 'vec4')(), 'vGvInst' + tag);
    let P, Np;
    if (o.proj === 'world') { P = W; Np = normalWorldGeometry; }
    else if (o.proj === 'uv') { P = vec3(uv().mul(g[11].xy), 0); Np = vec3(0, 0, 1); }
    else {
      P = varying(Fn((_, b) => {
        const len = m => vec3(m.element(0).xyz.length(), m.element(1).xyz.length(), m.element(2).xyz.length()); let s = len(modelWorldMatrix);
        if (b.object.isInstancedMesh && Object.keys(b.geometry.attributes).length <= 4) s = s.mul(len(referenceAttribute('instanceMatrix', 'mat4')));
        return positionGeometry.mul(s);
      }, 'vec3')(), 'vGvP' + tag); Np = varying(normalGeometry, 'vGvN' + tag).normalize();
    }
    const N = negateOnBackSide(normalWorldGeometry);
    const run = () => { const n = N.toVar(), p = P.toVar(), w = W.toVar(), d = dist.toVar(), D = [p, w, n].map(x => [x.dFdx().toVar(), x.dFdy().toVar()]); return () => surf(tA, tB, tG, tM, p, Np, ...D[0], w, ...D[1], n, ...D[2], V.div(d), d, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7], g[8], g[9], g[10], g[11], o.clip ? g[14] : vec4(0), weather, inst).toVar(); };
    return { src, run, g, ref, tA, N, W, V, P, dist, inst };
  }
  /** opts: proj, tile, pom, weather, wear, micro, lobe ('std'|'coat'|'cloth'|'aniso'|'sss'), pdo, clip, extra: {id, build(ctx)}, over: another variant's opts to lay on top, mask: { id, node(ctx) } */
  variant(o) {
    const idOf = o => [o.proj, o.tile, 'p' + (o.pom | 0), o.weather ? 'w' : '', o.wear ? 'd' : '', o.micro ? 'm' : '', o.traffic ? 't' : '', o.lobe, o.pdo ? 'z' : '', o.clip ? 'c' : '', o.extra?.id || ''].join('_').replace(/\W/g, '').replace(/_+/g, '_').replace(/_$/, '');
    const id = idOf(o) + (o.over ? '__' + idOf(o.over) + '_' + o.mask.id : ''); let v = this.variants.get(id); if (v) return v;
    const { src, run, g, ref, tA, N, W, V, P, dist, inst } = this.#surface(o, idOf(o)), top = o.over ? this.#surface(o.over, idOf(o.over) + '_L', 'layer.') : null, toView = x => cameraViewMatrix.mul(vec4(x, 0)).xyz;
    const evaluate = Fn(() => {
      const m = run()(), c0 = m.element(0), c1 = m.element(1); pN.assign(c1.xyz); pR.assign(c1.w); pO.assign(c0.w); pC.assign(m.element(2)); pU.assign(m.element(3)); if (o.clip) If(pC.w.lessThan(0), () => { Discard(); }); const col = c0.xyz.toVar();
      if (top) {
        // the upper layer settles into the hollows of the lower one first
        const lay = top.run(), mask = o.mask.node({ g, N, W, height: pC.y, noise: (p, oct) => this.lib.fn('fb', this.webgl)(p, vec2(4096), float(3), int(oct)) }).toVar(), q = g[15];
        If(mask.greaterThan(.004), () => {
          const u = lay(), u0 = u.element(0), u1 = u.element(1), u2 = u.element(2), k = mask.mul(q.y.add(1)).sub(q.y.mul(pC.y.mul(.75).add(u2.y.oneMinus().mul(.25)))).mul(q.z).clamp(0, 1).toVar();
          col.assign(mix(col, u0.xyz, k)); pO.assign(mix(pO, u0.w, k)); pN.assign(mix(pN, u1.xyz, k).normalize()); pR.assign(mix(pR, u1.w, k)); pC.xz.assign(mix(pC.xz, u2.xz, k));
        });
      }
      return vec4(col, 1);
    }, 'vec4');
    const octDec = this.lib.fn('octDec', this.webgl), Tw = octDec(pU.zw);
    const base = evaluate().toVar('gvBase'), nodes = { colorNode: base, normalNode: toView(pN).normalize(), roughnessNode: pR, metalnessNode: pC.x, aoNode: pO };
    v = { id, opts: o, nodes, shadowLights: this.shadowLights };
    if (src.shad) {
      const shad = this.lib.fn(src.shad, this.webgl), gn = N;
      v.shadowNode = Lv => mix(shad(tA, pU, pC.y, pC.w.floor().div(64), gn, cameraWorldMatrix.mul(vec4(Lv, 0)).xyz, dist, g[1], g[8]), 1, pC.z.mul(.6));
    }
    if (o.pdo) nodes.depthNode = Fn((_, b) => {
      const eye = positionView.toVar(); if (!b.material.isShadowPassMaterial) { base.toStack?.(); const c = base.x; eye.assign(positionView.sub(toView(V.div(dist)).mul(pC.w.fract().mul(g[1].z).div(N.dot(V).div(dist).max(.12)))).add(vec3(0, 0, c.mul(0)))); }
      const clip = cameraProjectionMatrix.mul(vec4(eye, 1)), z = clip.z.div(clip.w); return this.webgl ? z.mul(.5).add(.5) : z;
    })();
    const ctx = { o, base, g, nodes, v, out: surfaceOut, inst, toView, lib: this.lib, webgl: this.webgl, tangentWorld: Tw, ref, N, dist, P, W };
    if (o.lobe === 'coat') { nodes.clearcoatNode = g[10].y.mul(pC.z.mul(.0).add(1)); nodes.clearcoatRoughnessNode = pR.mul(g[10].z); nodes.clearcoatNormalNode = toView(pN).normalize(); nodes.normalNode = normalViewGeometry; nodes.roughnessNode = g[12].w; }
    if (o.lobe === 'cloth') { nodes.sheenNode = g[12].xyz.mul(pC.y.mul(.6).add(.5)).mul(pC.z.oneMinus()); nodes.sheenRoughnessNode = g[10].w; }
    if (o.lobe === 'aniso') { nodes.anisotropyNode = vec2(g[12].w, 0); v.tangentView = toView(Tw); }
    if (o.lobe === 'sss') v.sss = { radius: g[12].xyz, through: g[4].xyz, power: g[5].x, ambient: g[5].y };
    o.extra?.build(ctx);
    this.variants.set(id, v); return v;
  }
}
