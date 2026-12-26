// One uber-material for every sculpted figure and prop. Surface parameters arrive per vertex, micro detail
// comes from a tileable array sampled triplanar in bind space, so nothing needs UVs and nothing swims.
import * as THREE from 'three/webgpu';
import { Fn, attribute, positionGeometry, normalGeometry, normalView, tangentView, texture, vec2, vec3, vec4, float, int, mix, uniform, uniformArray, cross, saturate, positionViewDirection, dot, smoothstep } from 'three/tsl';
import { SIZE, LAYERS } from './build/detail.js';
import { run } from './build/pool.js';

let tex = null, ready = null;
/** Shared detail array. Usable immediately (flat), filled in once the worker has generated it. */
export function detailTexture() {
  if (tex) return tex; const flat = new Uint8Array(SIZE * SIZE * 4 * LAYERS).fill(127), t = tex = new THREE.DataArrayTexture(flat, SIZE, SIZE, LAYERS); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  ready = run('detail').then(({ data }) => { flat.set(data); t.needsUpdate = true; return t; }); return t;
}
export const loadDetail = () => (detailTexture(), ready);

/** Dim stage-shaped environment so metal, glass and lacquer always have something to reflect, whatever the venue provides. */
let envs = new WeakMap();
export function stageEnv(renderer) {
  if (envs.has(renderer)) return envs.get(renderer);
  const s = new THREE.Scene(), box = (w, h, x, y, z, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })); m.material.color.set(c).multiplyScalar(i); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide })); const y = positionGeometry.y.div(30); dome.material.colorNode = mix(vec3(.018, .014, .014), vec3(.05, .055, .075), smoothstep(-.3, .9, y)); s.add(dome);
  for (let i = -3; i <= 3; i++) { box(1.6, 1.6, i * 4, 11, 9, i & 1 ? '#ffd2a0' : '#fff0dd', 9); box(1.3, 1.3, i * 4, 12, -8, i & 1 ? '#ff6a4a' : '#6d8cff', 7); }
  box(16, 1.1, 0, 4, 18, '#ffcf9a', 1.6); box(1, 9, -17, 5, 4, '#7a93ff', 2.2); box(1, 9, 17, 5, 4, '#ff5a3a', 2); box(26, 9, 0, -9, 10, '#40302a', .5);
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, .02, .1, 100); p.dispose(); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  envs.set(renderer, rt.texture); return rt.texture;
}

export const surfaceAttrs = { aCol: 'vec4', aMat: 'vec4', aFx: 'vec4' };
/** @param o {detail texture, env, tier, glow: Color[4] uniforms, physical, tintNode, pattern: from patternFor() in pattern.js; without one the shader is exactly what it is for everybody} */
export function figureMaterial({ detail = detailTexture(), env, tier = 'high', glow, fuzz = 1, colorNode = null, emissiveNode = null, pattern = null }) {
  const phys = tier !== 'low', m = phys ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
  const col = attribute('aCol', 'vec4').toVarying('vCol'), mt = attribute('aMat', 'vec4').toVarying('vMat'), fx = attribute('aFx', 'vec4').toVarying('vFx');
  const pB = positionGeometry.toVarying('vPB'), nB = normalGeometry.toVarying('vNB'), tan = pattern && attribute('tangent', 'vec4').toVarying('vTB'), tB = pattern ? tan.xyz : attribute('tangent', 'vec4').xyz.toVarying('vTB');
  const D = Fn(() => {
    const w = nB.abs().pow(4).toVar(); w.divAssign(w.x.add(w.y).add(w.z)); const p = pB.mul(fx.w.mul(32)).toVar(), L = int(mt.z.mul(16).add(.5)).toVar(), t = texture(detail);
    const x = t.sample(p.zy).depth(L).toVar(), y = t.sample(p.xz).depth(L).toVar(), z = t.sample(p.xy).depth(L).toVar(), a = x.xy.sub(.5), b = y.xy.sub(.5), c = z.xy.sub(.5);
    const g = vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z)).toVar(), n = nB.normalize(), T = tB.normalize(), B = cross(n, T);
    return vec4(dot(g, T), dot(g, B), dot(vec3(x.z, y.z, z.z), w).sub(.5), dot(vec3(x.w, y.w, z.w), w).sub(.5));
  })().toVar('vDetail');
  const N = normalView, k = mt.w.mul(2);
  const nrm = Fn(() => { const T = tangentView.sub(N.mul(dot(tangentView, N))).normalize(), B = cross(N, T); return N.add(T.mul(D.x).add(B.mul(D.y)).mul(k.mul(2))).normalize(); })();
  const plain = col.rgb.mul(col.rgb), base = pattern ? pattern.color({ base: plain, pB, tan, mt, fx }).toVar('vCloth') : plain, ao = col.a, kept = ao.mul(.62).add(.38);
  m.colorNode = (colorNode ? colorNode({ base, pB, D, k }) : base).mul(D.z.mul(k).mul(.9).add(1)).mul(kept.div(base.mul(kept.oneMinus()).oneMinus())); // what a crease keeps of the light bounces again in its own colour: skin goes warm, not grey
  m.roughnessNode = saturate(mt.x.add(D.w.mul(k).mul(.6))).max(.04); m.metalnessNode = mt.y; m.aoNode = ao; m.normalNode = nrm;
  if (phys) {
    m.sheenNode = base.sqrt().mul(.6).add(.06).mul(fx.x).mul(fuzz); m.sheenRoughnessNode = float(.45);
    if (tier !== 'medium') { const coat = pattern ? pattern.coat({ tan, fx }) : fx.y; m.clearcoatNode = coat; m.clearcoatRoughnessNode = mix(float(.28), float(.05), coat); m.clearcoatNormalNode = N.add(nrm.sub(N).mul(.35)).normalize(); }
  }
  if (glow) { const g = uniformArray(glow, 'vec3'), i = int(fx.z.mul(4).add(.5)); const e = g.element(i).mul(fx.z.greaterThan(.1).select(1, 0)); m.emissiveNode = emissiveNode ? emissiveNode({ e, i, pB, fx }) : e; }
  if (env) { m.envMap = env; m.envMapIntensity = 1.25; }
  return m;
}
/** Buffers from Sculpt.finish() → BufferGeometry. */
export function figureGeometry(d) {
  const g = new THREE.BufferGeometry(), u8 = (a) => new THREE.BufferAttribute(a, 4, true);
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(d.nrm, 3)); g.setAttribute('tangent', new THREE.BufferAttribute(d.tan, 4, true));
  g.setAttribute('aCol', u8(d.col)); g.setAttribute('aMat', u8(d.mt)); g.setAttribute('aFx', u8(d.fx));
  if (d.si) { /* as wide as WebGPU wants it: three would widen it at the first upload, and a shader made before that would no longer fit */ g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint32Array.from(d.si), 4)); g.setAttribute('skinWeight', u8(d.sw)); }
  g.setIndex(new THREE.BufferAttribute(d.idx, 1)); return g;
}
