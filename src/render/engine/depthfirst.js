import * as THREE from 'three/webgpu';
import { vec4 } from 'three/tsl';
/**
 * Depth of everything that stands still, drawn before the G-buffer. Surfaces are lit while the G-buffer is drawn, by every lamp that reaches them, so a
 * wall behind a wall costs as much as the one in front. The merged shadow casters (casters.js) already hold the whole static set as a few position-only
 * draws; with their depth in place a hidden pixel is thrown away before it is lit. They are pushed back a hair: the real surface always passes, and
 * writes its own depth.
 * Tile renderers (Apple) sort that out by themselves and would only pay for the extra pass.
 */
export class DepthFirst {
  constructor(target) {
    this.on = true; this.scene = new THREE.Scene(); this.scene.name = 'depth first'; this.scene.matrixWorldAutoUpdate = false; this.meshes = new WeakMap(); const t = this.target = new THREE.RenderTarget(target.width, target.height, { count: 0 }); t.depthTexture = target.depthTexture;
    this.materials = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map(side => { const m = new THREE.NodeMaterial(); m.name = 'depth first'; m.side = side; m.colorNode = vec4(0, 0, 0, 1); m.lights = m.fog = false; m.blending = THREE.NoBlending; m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 16; return m; });
  }
  setSize(w, h) { this.target.setSize(w, h); }
  #mesh(chunk) { let m = this.meshes.get(chunk); if (!m) { m = new THREE.Mesh(chunk.geometry, this.materials[chunk.userData.side === THREE.FrontSide ? 0 : chunk.userData.side === THREE.BackSide ? 1 : 2]); m.name = 'depth first'; m.matrixAutoUpdate = false; this.meshes.set(chunk, m); } return m; }
  /** One triangle for every kind of pipeline, while a stage is being prepared: the merged set does not exist yet. */
  warm() { this._warm ||= this.materials.map(mat => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array([0, 1, 2]), 1)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m; }); return this._warm; }
  /** True when the depth buffer holds the set and must not be cleared again. */
  render(r, camera, casters, w, h, warming = false) {
    if (!this.on || !(warming || casters.ready)) return false;
    if (warming) this.scene.children = this.warm(); else if (this.from !== casters.chunks || this.scene.children !== this.list) { this.from = casters.chunks; this.scene.children = this.list = this.from.filter(c => c.userData.solid).map(c => this.#mesh(c)); } // a new set only after a stage was built
    if (!this.scene.children.length) return false;
    this.target.viewport.set(0, 0, w, h); r.setMRT(null); r.setRenderTarget(this.target); r.render(this.scene, camera); return true;
  }
  dispose() { this.target.dispose(); for (const m of this.materials) m.dispose(); for (const m of this._warm || []) m.geometry.dispose(); this.scene.children = []; }
}
