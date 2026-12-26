/**
 * compile() builds every pipeline before a song. If something new turns up during play all the same, its pipeline is built in the background and the
 * object appears a few frames later; three would stop the whole page for it. Full-screen passes are left alone: a picture without one would be wrong. The engine sets `on`
 * only while it draws its own frames; anything else that renders (texture bakes) needs its result at once.
 */
export class LatePipelines {
  constructor(renderer) {
    this.on = false; this.count = 0; this.names = []; const p = renderer._pipelines; if (!renderer.backend.isWebGPUBackend || typeof p?.getForRender !== 'function' || typeof p.isReady !== 'function') return;
    const get = p.getForRender.bind(p); p.getForRender = (ro, promises = null) => { if (promises !== null || !this.on || ro.object.isQuadMesh) return get(ro, promises); const wait = [], r = get(ro, wait); if (wait.length) this.#note(ro); return r; };
  }
  #note(ro) { this.count++; if (this.names.length < 40) this.names.push(`${ro.object.name || ro.object.type} / ${ro.material.name || ro.material.type}${ro.passId ? ' / ' + ro.passId : ''}`); }
}
