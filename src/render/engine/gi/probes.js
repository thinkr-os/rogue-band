import * as THREE from 'three/webgpu';
import { Fn, Loop, instanceIndex, texture3D, textureStore, uniform, array, uint, int, uvec3, vec3, vec4, float, dot, max, PI } from 'three/tsl';
import { createConeTracer } from 'three/addons/lighting/vxgi/VXGIConeTracer.js';
import { coarse } from './volume.js';
/**
 * Directional probe grid (first-order SH) refilled from the radiance volume every frame with twelve fixed wide cones per probe: no noise and
 * no lag, so it can light transparent things, haze and the crowd while the stage colours change. Used as the diffuse GI of high and medium.
 */
const f = (1 + Math.sqrt(5)) / 2, DIRS = [[0, 1, f], [0, 1, -f], [0, -1, f], [0, -1, -f], [1, f, 0], [1, -f, 0], [-1, f, 0], [-1, -f, 0], [f, 0, 1], [f, 0, -1], [-f, 0, 1], [-f, 0, -1]].map(d => new THREE.Vector3(...d).normalize());
export class ProbeGrid {
  constructor(renderer, volume, dims) {
    this.renderer = renderer; this.volume = volume; this.dims = dims; const u = (v) => uniform(v); this.min = u(new THREE.Vector3()); this.cell = u(new THREE.Vector3(1, 1, 1)); this.on = u(0);
    const mk = (n) => { const t = new THREE.Storage3DTexture(...dims); t.name = 'probe ' + n; t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
    this.tex = ['r', 'g', 'b', 'open'].map(mk); this.nodes = this.tex.map(t => texture3D(t, null, 0)); this.build();
  }
  build() {
    this.kernel?.dispose(); const [nx, ny, nz] = this.dims, V = this.volume;
    this.kernel = Fn(() => {
      const c = uvec3(instanceIndex.mod(uint(nx)), instanceIndex.div(uint(nx)).mod(uint(ny)), instanceIndex.div(uint(nx * ny))).toConst(), p = this.min.add(vec3(c).add(.5).mul(this.cell)).toConst();
      const trace = createConeTracer(coarse(V, 1), { radianceNode: V.radianceNode, maxSteps: 24 }), dirs = array(DIRS.map(d => vec3(d.x, d.y, d.z)));
      const R = vec4(0).toVar(), G = vec4(0).toVar(), B = vec4(0).toVar(), open = vec4(0).toVar();
      Loop({ start: int(0), end: int(12), type: 'int', condition: '<', name: 'k' }, ({ k }) => {
        const d = dirs.element(k).toVar(), t = trace(p, d, float(.55), float(80)), L = t.color.add(V.sky(d).mul(t.alpha.oneMinus())).toVar(), y = vec4(1, d).toVar(); R.addAssign(y.mul(L.r)); G.addAssign(y.mul(L.g)); B.addAssign(y.mul(L.b)); open.x.addAssign(t.alpha.oneMinus());
      });
      const inside = V.opacityNode.sample(p.sub(V.boundsMinNode).div(V.volumeSizeNode)).level(float(0)).toVar(), ok = max(inside.x, max(inside.y, inside.z)).greaterThan(.5).select(.02, 1).toVar(), k = ok.div(12);
      textureStore(this.tex[0], c, R.mul(k)); textureStore(this.tex[1], c, G.mul(k)); textureStore(this.tex[2], c, B.mul(k)); textureStore(this.tex[3], c, vec4(open.x.mul(k), ok, 0, 1));
    })().compute(nx * ny * nz).setName('GI probes');
  }
  update() {
    const V = this.volume; if (!V.ready) { this.on.value = 0; return; } this.on.value = 1;
    this.min.value.copy(V.boundsMinNode.value); this.cell.value.set(...this.dims.map((n, i) => V.volumeSizeNode.value.getComponent(i) / n)); this.renderer.compute(this.kernel);
  }
  #uvw(p) { return p.sub(this.min).div(this.cell).div(vec3(...this.dims)).clamp(vec3(...this.dims.map(n => .5 / n)), vec3(...this.dims.map(n => 1 - .5 / n))); }
  #sh(p) { const q = this.#uvw(p).toVar(), w = this.nodes[3].sample(q).level(0).toVar(); return { r: this.nodes[0].sample(q).level(0).div(w.y).toVar(), g: this.nodes[1].sample(q).level(0).div(w.y).toVar(), b: this.nodes[2].sample(q).level(0).div(w.y).toVar(), open: w.x.div(w.y) }; }
  /** Irradiance on a surface at p facing n. */
  irradiance(p, n) { return Fn(() => { const s = this.#sh(p.add(n.mul(this.cell.mul(.45)))), e = (c) => max(c.x.mul(PI).add(dot(c.yzw, n).mul(PI.mul(2))), c.x.mul(.35)); return vec3(e(s.r), e(s.g), e(s.b)).mul(this.on); })(); }
  /** Blurry radiance arriving at p from direction d. */
  radiance(p, d) { return Fn(() => { const s = this.#sh(p), e = (c) => max(c.x.add(dot(c.yzw, d).mul(3)), c.x.mul(.1)); return vec3(e(s.r), e(s.g), e(s.b)).mul(this.on); })(); }
  /** Mean radiance at p, for haze. */
  mean(p) { const q = this.#uvw(p).toVar(), w = this.nodes[3].sample(q).level(0).y; return vec3(this.nodes[0].sample(q).level(0).x, this.nodes[1].sample(q).level(0).x, this.nodes[2].sample(q).level(0).x).div(w).mul(this.on); }
  /** 0..1 how much sky the probe sees. */
  open(p) { const w = this.nodes[3].sample(this.#uvw(p)).level(0).toVar(); return w.x.div(w.y).mul(this.on).add(this.on.oneMinus()); }
  dispose() { this.kernel.dispose(); for (const t of this.tex) t.dispose(); }
}
