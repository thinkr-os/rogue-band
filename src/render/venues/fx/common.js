import * as THREE from 'three/webgpu';
import { Fn, vec2, vec4, float, mrt, viewportDepthTexture, depthToViewZ, cameraNear, cameraFar, uniform, attribute } from 'three/tsl';
/** G-buffer writes of transparent effects: zero with zero alpha, so any blend state that honours alpha leaves the attachment alone. */
const gbufferSafe = () => mrt({ normal: vec4(0), diffuseColor: vec4(0), velocity: vec2(0), metalrough: vec2(0), albedo: vec4(0) });
let depthTex = null;
/** One framebuffer depth copy shared by every effect in the pass. */
export const sceneDepth = () => depthTex ??= viewportDepthTexture();
/** View-space Z (negative) of the opaque scene behind this fragment. */
export const sceneViewZ = (uvNode = null) => Fn(({ camera }) => depthToViewZ(uvNode ? sceneDepth().sample(uvNode) : sceneDepth(), cameraNear, cameraFar, camera))();
export const fxTime = uniform(0);
export const fxWind = uniform(new THREE.Vector3(.12, .02, .05));
export function fxMaterial(name, { side = THREE.DoubleSide, blending = THREE.AdditiveBlending, depthTest = true, depthWrite = false } = {}) {
  const m = new THREE.MeshBasicNodeMaterial(); m.name = 'venue.fx.' + name; m.transparent = true; m.blending = blending; m.depthTest = depthTest; m.depthWrite = depthWrite; m.side = side; m.fog = false; m.toneMapped = false; m.mrtNode = gbufferSafe(); return m;
}
/** Instanced quad/hull buffers: spec = {name: itemSize}. Returned arrays are written by the CPU, then touch() uploads. */
export function instanced(base, count, spec, usage = THREE.DynamicDrawUsage) {
  const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k of ['position', 'normal', 'uv']) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]);
  const arr = {}, attrs = []; for (const k in spec) { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * spec[k]), spec[k]); a.setUsage(usage); g.setAttribute(k, a); arr[k] = a.array; attrs.push(a); }
  g.instanceCount = count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return { geometry: g, arr, touch() { for (const a of attrs) a.needsUpdate = true; } };
}
export const iattr = (name, type) => attribute(name, type);
export function fxMesh(geometry, material, order = 10) { const m = new THREE.Mesh(geometry, material); m.name = material.name; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.renderOrder = order; m.matrixAutoUpdate = false; m.userData.fx = true; m.userData.gi = false; return m; }
export const sat = (x) => float(x).clamp(0, 1);
