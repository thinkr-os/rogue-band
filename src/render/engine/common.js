import * as THREE from 'three/webgpu';
import { Fn, uniform, renderGroup, vec2, vec3, vec4, float, uv, screenCoordinate, interleavedGradientNoise, fract, dot, max, exp, sin, struct, outputStruct } from 'three/tsl';
/**
 * Per-frame uniforms and coordinate helpers shared by every pass.
 * Internal targets are allocated once at the tier's largest scale and drawn through a viewport, so dynamic resolution never reallocates.
 * All of them share one uvScale because internal sizes are multiples of GRAIN.
 */
export const GRAIN = 12;
export class FrameUniforms {
  constructor() {
    const u = (v, t) => uniform(v, t).setGroup(renderGroup), M = THREE.Matrix4, V2 = THREE.Vector2, V3 = THREE.Vector3;
    this.proj = u(new M()); this.projInv = u(new M()); this.view = u(new M()); this.viewInv = u(new M()); this.camPos = u(new V3());
    this.viewProj = u(new M()); this.prevViewProj = u(new M());           // unjittered
    this.projInfo = u(new THREE.Vector4());                                // 1/P00, 1/P11, P02, P12 of the jittered projection
    this.projUnj = u(new THREE.Vector2());                                 // 1/P00, 1/P11
    this.jitter = u(new V2());                                             // in internal pixels
    this.near = u(.1); this.far = u(2000);
    this.size = u(new V2(1, 1)); this.uvScale = u(new V2(1, 1)); this.prevUvScale = u(new V2(1, 1)); this.outSize = u(new V2(1, 1));
    this.frame = u(0); this.time = u(0); this.dt = u(1 / 60);
    this.reset = u(1);                                                     // 1 on the first frame after a cut: histories are ignored
    this._vp = new M(); this._p = new M(); this._j = new M(); this.count = 0;
  }
  /** Sets the jittered projection on the camera; call restore(camera) after the scene passes. */
  begin(camera, w, h, W, H, ow, oh, jx, jy, dt, cut) {
    this.prevViewProj.value.copy(cut ? this._vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse) : this.viewProj.value);
    this._p.copy(camera.projectionMatrix);
    this.viewProj.value.multiplyMatrices(this._p, camera.matrixWorldInverse);
    const e0 = this._p.elements; this.projUnj.value.set(1 / e0[0], 1 / e0[5]);
    camera.projectionMatrix.premultiply(this._j.makeTranslation(-2 * jx / w, 2 * jy / h, 0)); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const e = camera.projectionMatrix.elements;
    this.proj.value.copy(camera.projectionMatrix); this.projInv.value.copy(camera.projectionMatrixInverse); this.view.value.copy(camera.matrixWorldInverse); this.viewInv.value.copy(camera.matrixWorld);
    this.camPos.value.setFromMatrixPosition(camera.matrixWorld); this.projInfo.value.set(1 / e[0], 1 / e[5], e[8], e[9]);
    this.near.value = camera.near; this.far.value = camera.far; this.jitter.value.set(jx, jy);
    this.prevUvScale.value.copy(this.uvScale.value); this.size.value.set(w, h); this.uvScale.value.set(w / W, h / H); this.outSize.value.set(ow, oh);
    this.count++; this.frame.value = this.count % 64; this.time.value += dt; this.dt.value = dt; this.reset.value = cut ? 1 : 0;
  }
  restore(camera) { camera.projectionMatrix.copy(this._p); camera.projectionMatrixInverse.copy(this._p).invert(); }

  // ---- TSL ----
  /** 0..1 screen uv -> uv inside an internal target; `margin` in texels of a target `div` times smaller than the internal size. */
  iuv(p, div = 1) { const m = vec2(.5 * div).div(this.size); return p.clamp(m, m.oneMinus()).mul(this.uvScale); }
  piuv(p, div = 1) { const m = vec2(.5 * div).div(this.size); return p.clamp(m, m.oneMinus()).mul(this.prevUvScale); }
  /** depth buffer value -> positive view distance along -z. */
  linear(d) { return this.near.mul(this.far).div(this.far.sub(d.mul(this.far.sub(this.near)))); }
  /** screen uv + positive linear depth -> view position. */
  viewPos(p, z) { const n = vec2(p.x.mul(2).sub(1), p.y.mul(-2).add(1)); return vec3(n.add(this.projInfo.zw).mul(this.projInfo.xy).mul(z), z.negate()); }
  worldPos(p, z) { return this.viewInv.mul(vec4(this.viewPos(p, z), 1)).xyz; }
  /** view position -> screen uv (jittered, matches the buffers). */
  project(v) { const n = v.xy.div(this.projInfo.xy).div(v.z.negate()).sub(this.projInfo.zw); return vec2(n.x.mul(.5).add(.5), n.y.mul(-.5).add(.5)); }
  /** world position -> last frame's unjittered screen uv in xy, clip w in z. */
  prevScreen(w) { const c = this.prevViewProj.mul(vec4(w, 1)).toVar(); return vec3(c.x.div(c.w).mul(.5).add(.5), c.y.div(c.w).mul(-.5).add(.5), c.w); }
  /** Per-pixel temporal noise with a 3x3-stratified spatial pattern. */
  ign(offset = 0) { return interleavedGradientNoise(screenCoordinate.xy.floor().add(this.frame.mul(5.588238).add(offset))); }
}
export const hash12 = /*@__PURE__*/ Fn(([p]) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453)), { p: 'vec2', return: 'float' });
export const luma = (c) => dot(c, vec3(.2126, .7152, .0722));
export const maxc = (c) => max(c.x, max(c.y, c.z));
export const saneColor = (c) => c.greaterThan(0).select(c.min(30000), 0);

const Pair = struct({ a: 'vec4', b: 'vec4' }, 'Pair');
/** Fragment output for a two-attachment target. body returns [vec4, vec4]. */
export const pair = (body) => { const r = Fn(() => Pair(...body()))().toVar(); return outputStruct(r.get('a'), r.get('b')); };
/** Adds rgb and leaves the target's alpha alone (three's premultipliedAlpha flag would multiply rgb by the shader's alpha). */
export const addOnly = (m) => Object.assign(m, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
const quad = new THREE.QuadMesh();
/** One fullscreen draw. `node` is a vec4 or an outputStruct. */
export class Pass {
  constructor(name, node, { add = false } = {}) {
    const m = this.material = new THREE.NodeMaterial(); m.name = name; m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending; if (add) addOnly(m); m.fog = false; m.lights = false; this.name = name;
  }
  /** w,h limit the viewport for internal targets. target null = canvas. */
  render(renderer, target, w, h, clear = true) {
    if (target) { if (w) { target.viewport.set(0, 0, w, h); } else target.viewport.set(0, 0, target.width, target.height); }
    renderer.setRenderTarget(target); const ac = renderer.autoClear; renderer.autoClear = clear; quad.material = this.material; quad.name = this.name; quad.render(renderer); renderer.autoClear = ac;
  }
  dispose() { this.material.dispose(); }
}
export function target(name, w, h, { type = THREE.HalfFloatType, format = THREE.RGBAFormat, count = 1, depth = false, filter = THREE.LinearFilter, samples = 0 } = {}) {
  const t = new THREE.RenderTarget(Math.max(1, w), Math.max(1, h), { type, format, count, depthBuffer: depth, minFilter: filter, magFilter: filter, samples });
  t.textures.forEach((x, i) => { x.name = count > 1 ? `${name}${i}` : name; x.generateMipmaps = false; }); return t;
}
/** Two targets that swap every frame; `node`/`prev` are texture nodes that follow the swap. */
export class PingPong {
  constructor(make, tex) { this.a = make('A'); this.b = make('B'); this.node = tex(this.a.texture); this.prev = tex(this.b.texture); this.extra = this.a.textures.slice(1).map((t, i) => ({ i: i + 1, node: tex(t), prev: tex(this.b.textures[i + 1]) })); }
  swap() { const t = this.a; this.a = this.b; this.b = t; this.node.value = this.a.texture; this.prev.value = this.b.texture; for (const e of this.extra) { e.node.value = this.a.textures[e.i]; e.prev.value = this.b.textures[e.i]; } return this.a; }
  dispose() { this.a.dispose(); this.b.dispose(); }
}
/** Tileable value-noise volume (R8), used for haze structure. */
export function noise3D(n = 48, seed = 7) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, data = new Uint8Array(n * n * n), acc = new Float32Array(n * n * n);
  let amp = 1, tot = 0;
  for (const c of [4, 8, 16]) {
    const g = new Float32Array(c * c * c).map(rnd), at = (x, y, z) => g[(x % c) + c * ((y % c) + c * (z % c))], f = c / n, sm = (t) => t * t * (3 - 2 * t);
    for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const X = x * f, Y = y * f, Z = z * f, a = X | 0, b = Y | 0, d = Z | 0, u = sm(X - a), v = sm(Y - b), w = sm(Z - d), L = (p, q, t) => p + (q - p) * t;
      acc[i] += amp * L(L(L(at(a, b, d), at(a + 1, b, d), u), L(at(a, b + 1, d), at(a + 1, b + 1, d), u), v), L(L(at(a, b, d + 1), at(a + 1, b, d + 1), u), L(at(a, b + 1, d + 1), at(a + 1, b + 1, d + 1), u), v), w);
    }
    tot += amp; amp *= .5;
  }
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, 255 * (acc[i] / tot - .5) * 1.5 + 127.5));
  const t = new THREE.Data3DTexture(data, n, n, n); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.name = 'haze noise'; t.needsUpdate = true; return t;
}
/** Gobo atlas: 8 tiles of 128² in a row (R8). 0 open, 1 dot ring, 2 breakup, 3 blades, 4 bars, 5 star, 6 rings, 7 window. */
export function goboAtlas() {
  const S = 128, N = 8, d = new Uint8Array(S * S * N); const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const pts = []; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 46; i++) pts.push([r() * 2 - 1, r() * 2 - 1, .05 + r() * .13]);
  const fn = [() => 1,
    (x, y, l, a) => { const k = Math.round(a / (Math.PI / 4)) * Math.PI / 4; return Math.max(1 - sm(.15, .19, Math.hypot(x - Math.cos(k) * .62, y - Math.sin(k) * .62)), 1 - sm(.2, .24, l)); },
    (x, y) => { let v = 0; for (const p of pts) v = Math.max(v, 1 - sm(p[2] * .7, p[2], Math.hypot(x - p[0], (y - p[1]) * 1.4))); return v; },
    (x, y, l, a) => sm(-.1, .1, Math.sin(a * 5 + l * 2.5)) * sm(.05, .15, l),
    (x) => sm(-.15, .15, Math.sin(x * 14)),
    (x, y, l, a) => 1 - sm(0, .06, l - (.35 + .5 * Math.pow(Math.abs(Math.cos(a * 2.5)), 6))),
    (x, y, l) => sm(-.2, .2, Math.sin(l * 20)),
    (x, y) => sm(.03, .06, Math.abs(x)) * sm(.03, .06, Math.abs(y)) * sm(0, .04, .72 - Math.abs(x)) * sm(0, .04, .72 - Math.abs(y))];
  for (let k = 0; k < N; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = (i + .5) / S * 2 - 1, y = (j + .5) / S * 2 - 1; d[j * S * N + k * S + i] = 255 * fn[k](x, y, Math.hypot(x, y), Math.atan2(y, x)); }
  const t = new THREE.DataTexture(d, S * N, S, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.name = 'gobos'; t.needsUpdate = true; return t;
}
export const expDecay = (x) => exp(x.negate());
