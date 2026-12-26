import * as THREE from 'three/webgpu';
import { texture, float } from 'three/tsl';
import { target } from './common.js';
import { Bloom } from './post/lens.js';
/**
 * The highway's own layer: separate scene and camera, MSAA, its own bloom and tone map. It is drawn at output resolution after everything
 * else and never sees exposure, fog, depth of field or temporal filtering. Colours are display-referred HDR: 1 = paper white, more blooms.
 */
export class Overlay {
  constructor(tier, W, H) {
    this.scene = new THREE.Scene(); this.scene.name = 'overlay'; this.camera = new THREE.PerspectiveCamera(50, W / H, .02, 200); this.camera.position.set(0, 2.2, 2.6); this.samples = tier.overlaySamples; this.#alloc(W, H);
  }
  #alloc(W, H) { this.target = target('overlay', W, H, { depth: true, samples: this.samples }); this.node = texture(this.target.texture); this.bloom = new Bloom('overlay bloom', this.node, float(1), 4, W, H, { threshold: 1.1, knee: .5 }); }
  /** { scene, camera } drawn instead of the highway while it is set: the wardrobe's own picture (render/closet), which covers the stage. */
  guest = null;
  get active() { return this.guest !== null || (this.scene.visible && this.scene.children.length > 0); }
  resize(W, H) { this.target.setSize(W, H); this.bloom.resize(W, H); if (this.autoAspect !== false) { this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); } }
  render(r) {
    const c = r.getClearColor(this._c ??= new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.setMRT(null); r.setRenderTarget(this.target); const ac = r.autoClear; r.autoClear = true; r.render(this.guest?.scene ?? this.scene, this.guest?.camera ?? this.camera); r.autoClear = ac; r.setClearColor(c, a); this.bloom.render(r);
  }
  dispose() { this.target.dispose(); this.bloom.dispose(); }
}
/** Makes a material add light in the overlay without covering the venue: colour is added, coverage stays. */
export function additive(material) {
  Object.assign(material, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); return material;
}
