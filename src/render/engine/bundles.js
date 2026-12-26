import * as THREE from 'three/webgpu';
/**
 * Replays opaque draws from GPU render bundles. Between frames most draws use the same pipeline, bind groups, buffers and counts; only
 * buffer contents move on. Those draws are recorded once and replayed with one command, and the only per-object work left is the refresh
 * check in fastpath.js. Active for the passes the engine marks (`on = true`): G-buffer and shadow maps, where draw order does not matter.
 *   - a draw whose GPU objects or counts changed is drawn on its own and the bundle is recorded again; one that keeps changing stays out
 *   - an object that leaves the view may stay in the bundle (the GPU clips it), one that is hidden or removed never does
 *   - with `part` 0 or 1 only that half of the draws is made, so one long pass can be spread over two refreshes; an object keeps its half
 *   - three shares render objects and camera buffers between all cameras of a target format, so a replay sets the camera on every object and
 *     refreshes the camera buffer of every program in the bundle, also of those whose objects are all out of view
 */
const { FULL, SHARED } = THREE.RenderObjectRefreshType, noop = THREE.Object3D.prototype, CHURN = 4;
const top = (o) => { let p = o; while (true) { if (!p.visible) return null; if (!p.parent) return p; p = p.parent; } };

class Entry {
  constructor(item) { this.object = item.object; this.material = item.material; this.version = item.material.version; this.geometry = item.geometry; this.cast = item.object.castShadow; this.root = top(item.object); this.ro = null; this.groups = []; this.pipeline = null; this.count = this.first = this.instances = 0; this.recorded = false; this.seen = 0; this.churn = 0; this.age = 0; }
}
class DrawSet { constructor() { this.map = new Map(); this.programs = new Map(); this.bundle = {}; this.live = false; this.tick = 0; this.recorded = 0; this.at = 0; } }

export class Bundles {
  constructor(renderer, fast) {
    this.renderer = renderer; this.on = false; this.enabled = true; this.part = null; this.halves = new WeakMap(); this.turn = [0, 0]; this.sets = new Map(); this.records = 0; this.replayed = 0; this.loose = 0; const r = renderer;
    this.supported = renderer.backend.isWebGPUBackend === true && ['_renderObjects', '_renderTransparents'].every(k => typeof r[k] === 'function') && ['beginBundle', 'finishBundle', 'addBundle'].every(k => typeof r.backend[k] === 'function') && typeof fast.refresh === 'function';
    if (!this.supported) return; this.fast = fast; const plain = this.plain = r._renderObjects.bind(r);
    r._renderObjects = (items, camera, scene, lights, pass = null) => { if (this.on && this.part !== null) items = items.filter(i => this.#half(i) === this.part); if (this.on && this.enabled && pass === null && r._currentRenderBundle === null && items.length > 12) this.#draw(items, camera, scene, lights); else plain(items, camera, scene, lights, pass); };
    const sorted = r._renderTransparents.bind(r); r._renderTransparents = (...a) => { const on = this.on; this.on = false; sorted(...a); this.on = on; };
  }
  /** Forget everything. Call when targets are resized, the tier or the venue changes. */
  flush() { this.sets.clear(); }
  begin() { this.records = this.replayed = this.loose = 0; }
  #set(camera, context) { let m = this.sets.get(camera); if (!m) this.sets.set(camera, m = new Map()); const k = this.part === 1 ? 'second' : 'first'; let q = m.get(context); if (!q) m.set(context, q = {}); return q[k] ??= new DrawSet(); }
  /** Dear draws (skinned, rewritten every frame) and cheap ones are dealt out in turn. What has to come first or last by order or depth state stays there. */
  #half({ object: o, material: m }) {
    if (o.renderOrder !== 0) return o.renderOrder < 0 ? 0 : 1; if (m.depthTest === false || m.depthWrite === false) return 0;
    let h = this.halves.get(o); if (h === undefined) { const t = o.isSkinnedMesh || o.isInstancedMesh ? 0 : 1; this.halves.set(o, h = this.turn[t]++ & 1); } return h;
  }
  /** The GPU side of a draw. False when it differs from what the bundle holds. */
  #same(e, gpu) {
    const { ro } = e, b = this.renderer.backend, p = ro.getDrawParameters(); if (p === null ? e.instances !== 0 : p.instanceCount !== e.instances || p.vertexCount !== e.count || p.firstVertex !== e.first) return false; if (!gpu) return true;
    if (ro.pipeline !== e.pipeline || ro.needsGeometryUpdate) return false; const g = ro.getBindings(); for (let i = 0; i < g.length; i++) if (b.get(g[i]).group !== e.groups[i]) return false; return true;
  }
  #capture(e) { const { ro } = e, b = this.renderer.backend, p = ro.getDrawParameters(); e.instances = p ? p.instanceCount : 0; e.count = p ? p.vertexCount : 0; e.first = p ? p.firstVertex : 0; e.pipeline = ro.pipeline; e.groups = ro.getBindings().map(g => b.get(g).group); }
  /** three's own refresh of one object, without the draw. */
  #refresh(e, camera, override) {
    const { ro } = e, r = this.renderer, n = r._nodes, m = e.material; if (override) { override._alphaTest = m.alphaTest; override.alphaMap = m.alphaMap; override.displacementMap = m.displacementMap; override.displacementScale = m.displacementScale; override.displacementBias = m.displacementBias; }
    ro.camera = camera; ro.drawRange = e.geometry.drawRange; const type = n.needsRefresh(ro);
    if (type === FULL) { n.updateBefore(ro); r._geometries.updateForRender(ro); n.updateForRender(ro); r._bindings.updateForRender(ro); n.updateAfter(ro); } else if (type === SHARED) { n.updateBefore(ro); n.updateForRender(ro); r._bindings.updateSharedForRender(ro); n.updateAfter(ro); }
    return type;
  }
  #cameras(S, camera) {
    const n = this.renderer._nodes, id = n.nodeFrame.renderId; for (const [monitor, { ro }] of S.programs) if (monitor.sharedId !== id) { ro.camera = camera; n.updateForRender(ro); this.renderer._bindings.updateSharedForRender(ro); monitor.sharedId = id; }
  }
  #draw(items, camera, scene, lights) {
    const r = this.renderer, context = r._currentRenderContext, S = this.#set(camera, context), t = ++S.tick, override = scene.overrideMaterial, one = (i) => this.plain([i], camera, scene, lights), loose = []; let fresh = 0, seen = 0, stale = !S.live;
    for (const i of items) {
      const o = i.object; let e = i.group === null ? S.map.get(o) : undefined;
      if (e !== undefined && (e.material !== i.material || e.version !== i.material.version || e.geometry !== i.geometry || e.cast !== o.castShadow)) { if (e.recorded) stale = true; S.map.delete(o); e = undefined; }
      if (e === undefined || !e.recorded) { loose.push(i); if (e === undefined || e.churn < CHURN) fresh++; continue; }
      e.seen = t; seen++; if (e.ro === null) continue; if (o.onBeforeRender !== noop.onBeforeRender) o.onBeforeRender(r, scene, camera, i.geometry, i.material, null);
      const type = this.#refresh(e, camera, override); if (!this.#same(e, type === FULL)) { e.recorded = false; e.churn++; e.age = t; stale = true; loose.push(i); if (e.churn < CHURN) fresh++; } else this.replayed++;
    }
    if (!stale && seen < S.recorded) { let away = 0; for (const e of S.map.values()) if (e.recorded && e.seen !== t) { away++; if (top(e.object) !== e.root) { stale = true; break; } } if (t - S.at > 240 && away > S.recorded * .3) stale = true; }
    if (!stale && fresh <= Math.max(6, items.length * .08)) { for (const i of loose) one(i); this.loose += loose.length; if (S.recorded) { this.#cameras(S, camera); r.backend.addBundle(context, S.bundle); } return; }
    // ---- record again: first what stays outside, then everything else into a new bundle
    const keep = []; for (const i of items) { const e = i.group === null ? S.map.get(i.object) : undefined, o = i.object; if (i.group !== null || (e !== undefined && e.churn >= CHURN && t - e.age < 900) || o.onAfterRender !== noop.onAfterRender || o.occlusionTest === true || o.isBatchedMesh || i.material.stencilWrite) { one(i); this.loose++; } else keep.push(i); }
    for (const [o, e] of S.map) { e.recorded = false; if (e.churn === 0 && e.seen !== t) S.map.delete(o); }
    S.programs.clear(); r.backend.beginBundle(context); let n = 0; const wait = [];
    try { for (const i of keep) { let e = S.map.get(i.object); if (e === undefined) S.map.set(i.object, e = new Entry(i)); this.fast.last = null; one(i); e.ro = this.fast.last; e.seen = t; if (e.ro !== null) { if (!r._pipelines.isReady(e.ro)) { wait.push(e); continue; } this.#capture(e); S.programs.set(e.ro.getMonitor(), e); } e.recorded = true; n++; } } finally { r.backend.finishBundle(context, S.bundle); }
    S.live = wait.length === 0; S.recorded = n; S.at = t; this.records++; if (n) r.backend.addBundle(context, S.bundle);
  }
}
