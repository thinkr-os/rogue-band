import * as THREE from 'three/webgpu';
import { uv, vec2, vec4, uniform, uniformTexture, outputStruct, array, vertexIndex } from 'three/tsl';
import { VSL } from './vsl.js';
import { NOISE } from './noise.js';

/**
 * GPU texture synthesis. Every surface is two short fragment programs written in VSL:
 *   vec4 shape_<id>(vec2 uv, float sd)                       height 0..1 in x, three free masks in yzw
 *   mat4 shade_<id>(vec2 uv, vec4 s, vec4 c, float sd)        [0] linear albedo.rgb  [1] extra slope.xy, roughness, aux (< 0: store AO)
 *     c = ambient occlusion, convexity (fine), height above surroundings (broad), slope
 * The baker derives slope, occlusion and curvature from the height between the two, so dirt, wear and
 * lighting always agree with the relief.
 * Result: A = rgba8 srgb (albedo, height), B = rgba8 (normal.xy, roughness, aux). Both mipmapped. A flat normal is exactly 128: decode with n * 2.00787 - 1.00787.
 */
const BAKE = /* glsl */`
mat4 bakeOut(vec4 s, vec4 c, vec2 g, mat4 r) {
  vec2 sl = g + r[1].xy; vec3 n = normalize(vec3(-sl.x, -sl.y, 1.0)); float aux = r[1].w; if (aux < 0.0) { aux = c.x; }
  return mat4(vec4(sat3(r[0].xyz), sat(s.x)), vec4(n.x * 0.49804 + 0.50196, n.y * 0.49804 + 0.50196, sat(r[1].z), sat(aux)), vec4(0.0), vec4(0.0));
}
vec4 relief(tex2D tS, vec2 uv, vec2 px, vec2 k, vec4 s) {
  float occ = 0.0; float jit = h1(uv / px, 3.0);
  for (int d = 0; d < 8; d++) {
    float a = (float(d) + jit) * TAU / 8.0; vec2 dir = vec2(cos(a), sin(a)); float m = 0.0; float dist = 1.6;
    for (int j = 0; j < 5; j++) { float dh = (TEXL(tS, uv + dir * px * dist, float(j) * 0.8).x - s.x) * k.x / dist; m = max(m, dh); dist *= 2.1; }
    occ += m / sqrt(1.0 + m * m);
  }
  vec2 e = px * 2.5;
  float ring = 0.25 * (TEXL(tS, uv + vec2(e.x, e.y), 1.0).x + TEXL(tS, uv + vec2(-e.x, e.y), 1.0).x + TEXL(tS, uv + vec2(e.x, -e.y), 1.0).x + TEXL(tS, uv - e, 1.0).x);
  vec2 w = px * 14.0;
  float wide = 0.25 * (TEXL(tS, uv + vec2(w.x, 0.0), 4.0).x + TEXL(tS, uv - vec2(w.x, 0.0), 4.0).x + TEXL(tS, uv + vec2(0.0, w.y), 4.0).x + TEXL(tS, uv - vec2(0.0, w.y), 4.0).x);
  return vec4(sat(1.0 - occ / 8.0 * 1.15), (s.x - ring) * k.x * 0.4, s.x - wide, 0.0);
}
vec2 slope(tex2D tS, vec2 uv, vec2 px, vec2 k) {
  float r = TEXL(tS, uv + vec2(px.x, 0.0), 0.0).x; float l = TEXL(tS, uv - vec2(px.x, 0.0), 0.0).x;
  float u = TEXL(tS, uv + vec2(0.0, px.y), 0.0).x; float d = TEXL(tS, uv - vec2(0.0, px.y), 0.0).x;
  return vec2(r - l, u - d) * 0.5 * k;
}
`;
const mainFor = id => /* glsl */`
mat4 bake_${id}(tex2D tS, vec2 uv, vec2 px, vec2 k, float sd) {
  vec4 s = TEXL(tS, uv, 0.0); vec4 c = relief(tS, uv, px, k, s); vec2 g = slope(tS, uv, px, k); c.w = length(g);
  return bakeOut(s, c, g, shade_${id}(uv, s, c, sd));
}`;

const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, -1, 0, 1, 2, 1], 2));
const clip = vec4(array([-1, -1, 3]).element(vertexIndex), array([3, -1, -1]).element(vertexIndex), 0, 1);
const quad = mat => { mat.vertexNode = clip; mat.depthTest = mat.depthWrite = false; mat.fog = false; const m = new THREE.Mesh(tri, mat); m.frustumCulled = false; return m; };

export class Baker {
  constructor(renderer, { anisotropy = 8 } = {}) {
    this.renderer = renderer; this.webgl = !renderer.backend.isWebGPUBackend; this.anisotropy = Math.min(anisotropy, renderer.getMaxAnisotropy?.() ?? 16);
    this.lib = new VSL(NOISE, BAKE); this.queue = []; this.temps = new Map(); this.programs = new Map(); this.running = null;
    this.stats = { sets: 0, bytes: 0, ms: 0, compileMs: 0 };
  }
  /** Program for one surface definition, compiled once and reused for other sizes and seeds. */
  #program(def) {
    let p = this.programs.get(def.id); if (p) return p;
    const { id } = def, lib = this.lib;
    if (def.lib) lib.add(def.lib);
    lib.add(`vec4 shape_${id}(vec2 uv, float sd) {${def.shape}}`).add(`mat4 shade_${id}(vec2 uv, vec4 s, vec4 c, float sd) {${def.shade}}`).add(mainFor(id));
    const seed = uniform(1), px = uniform(new THREE.Vector2()), k = uniform(new THREE.Vector2()), src = uniformTexture(new THREE.Texture());
    // both backends: texel (x, y) holds uv (x / w, y / h), so raw sampling in VSL needs no flip
    const st = this.webgl ? vec2(uv().x, uv().y.oneMinus()) : uv();
    const shape = new THREE.NodeMaterial(); shape.fragmentNode = lib.fn('shape_' + id, this.webgl)(st, seed); shape.name = 'bake.shape.' + id;
    const m = lib.fn('bake_' + id, this.webgl)(src, st, px, k, seed).toVar(), shade = new THREE.NodeMaterial();
    shade.fragmentNode = outputStruct(m.element(0), m.element(1)); shade.name = 'bake.shade.' + id;
    this.programs.set(id, p = { def, seed, px, k, src, shape: quad(shape), shade: quad(shade), ready: false }); return p;
  }
  #temp(n) {
    let t = this.temps.get(n);
    if (!t) this.temps.set(n, t = new THREE.RenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false }));
    return t;
  }
  #target(n, aniso) {
    const rt = new THREE.RenderTarget(n, n, { count: 2, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: aniso });
    rt.textures[0].colorSpace = THREE.SRGBColorSpace; rt.textures[0].name = 'albedo'; rt.textures[1].name = 'normal'; return rt;
  }
  /** Returns the texture set at once; pixels arrive when flush() has run. */
  request(def, size, seed = 1) {
    const rt = this.#target(size, def.aniso ?? this.anisotropy);
    const set = { id: def.id, size, seed, target: rt, albedoHeight: rt.textures[0], normalRough: rt.textures[1], metres: def.size, depth: def.depth, flip: this.webgl, bytes: Math.round(size * size * 8 * 4 / 3), ready: false };
    this.queue.push({ def, set }); this.stats.bytes += set.bytes; return set;
  }
  flush() { return this.running ??= this.#run().finally(() => { this.running = null; }); }
  async #run() {
    const r = this.renderer, t0 = performance.now();
    while (this.queue.length) {
      const jobs = this.queue.splice(0), fresh = [...new Set(jobs.map(j => j.def))].map(d => this.#program(d)).filter(p => !p.ready);
      if (fresh.length) {
        const t = performance.now(), dummy = this.#temp(4), out = this.#target(4, 1), a = new THREE.Group(), b = new THREE.Group();
        for (const p of fresh) { p.src.value = dummy.texture; a.add(p.shape); b.add(p.shade); }
        const prev = r.getRenderTarget(); r.setRenderTarget(dummy); const pa = r.compileAsync(a, cam); r.setRenderTarget(out); const pb = r.compileAsync(b, cam); r.setRenderTarget(prev);
        await Promise.all([pa, pb]); for (const p of fresh) { p.shape.removeFromParent(); p.shade.removeFromParent(); p.ready = true; }
        out.dispose(); this.stats.compileMs += performance.now() - t;
      }
      let done = 0;
      for (const { def, set } of jobs) { this.#bake(this.programs.get(def.id), set); if (++done % 8 === 0) await new Promise(f => setTimeout(f)); }
    }
    for (const t of this.temps.values()) t.dispose(); this.temps.clear();
    await r.backend.device?.queue.onSubmittedWorkDone(); this.stats.ms += performance.now() - t0;
  }
  #bake(p, set) {
    const r = this.renderer, n = set.size, tmp = this.#temp(n), prev = r.getRenderTarget(), mrt = r.getMRT(), ac = r.autoClear;
    p.seed.value = set.seed; p.px.value.set(1 / n, 1 / n); p.k.value.set(p.def.depth * n / p.def.size[0], p.def.depth * n / p.def.size[1]); p.src.value = tmp.texture;
    r.setMRT(null); r.autoClear = true; r.setRenderTarget(tmp); r.render(p.shape, cam); r.setRenderTarget(set.target); r.render(p.shade, cam);
    r.setRenderTarget(prev); r.setMRT(mrt); r.autoClear = ac; set.ready = true; this.stats.sets++;
  }
  release(set) { this.stats.bytes -= set.bytes; set.target.dispose(); }
  dispose() { for (const p of this.programs.values()) { p.shape.material.dispose(); p.shade.material.dispose(); } this.programs.clear(); }
}
