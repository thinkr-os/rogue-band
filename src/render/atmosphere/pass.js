// Small off-screen fragment passes. Fragment shaders rather than compute, so WebGPU and the WebGL2 fallback run the same code.
import * as THREE from 'three/webgpu';

let state = {}, depth = 0;
/** Run fn with a clean renderer state and put everything back, whoever called. */
export function offscreen(renderer, fn) {
  if (depth++ === 0) state = THREE.RendererUtils.resetRendererState(renderer, state);
  try { fn(); } finally { if (--depth === 0) THREE.RendererUtils.restoreRendererState(renderer, state); }
}

export function target(width, height, { count = 1, type = THREE.HalfFloatType, format = THREE.RGBAFormat, wrap = THREE.ClampToEdgeWrapping, wrapT = wrap, mips = false, filter = THREE.LinearFilter, name = 'Atmosphere' } = {}) {
  const rt = new THREE.RenderTarget(width, height, { count, type, format, depthBuffer: false, generateMipmaps: mips, magFilter: filter, minFilter: mips ? THREE.LinearMipmapLinearFilter : filter, wrapS: wrap, wrapT });
  rt.textures.forEach((t, i) => { t.name = `${name}${count > 1 ? ' ' + i : ''}`; t.colorSpace = THREE.NoColorSpace; });
  return rt;
}

export class Pass {
  constructor(name, node) {
    this.material = new THREE.NodeMaterial(); this.material.name = 'Atmosphere / ' + name; this.material.fragmentNode = node;
    this.material.depthTest = this.material.depthWrite = false; this.material.blending = THREE.NoBlending; this.material.fog = false;
    this.quad = new THREE.QuadMesh(this.material); this.quad.name = this.material.name;
  }
  /** rect [x, y, w, h] in texels renders only that part and keeps the rest of the target. */
  render(renderer, rt, { rect = null, layer = 0, clear = !rect } = {}) {
    offscreen(renderer, () => {
      if (rect) { rt.scissor.set(rect[0], rect[1], rect[2], rect[3]); rt.scissorTest = true; } else rt.scissorTest = false;
      renderer.autoClear = clear; renderer.setRenderTarget(rt, layer); this.quad.render(renderer);
    });
  }
  dispose() { this.material.dispose(); }
}
