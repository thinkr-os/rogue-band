import * as THREE from 'three/webgpu';
import { modelNormalMatrix, modelWorldMatrixInverse, renderGroup, objectGroup } from 'three/tsl';
/**
 * three r188 re-evaluates and re-uploads every uniform of every node material for every draw, and re-checks about forty pipeline fields:
 * about 20 µs per draw, most of a frame's main-thread time in a full venue. Nearly all of those objects have not changed.
 * This skips the work for a draw whose inputs are the same as when it was last refreshed: world matrix (and one settled frame, for motion
 * vectors), the material properties it references, its textures, small uniform arrays, attributes and instance data. Plain uniform()s that
 * did change are written on their own, and so are rewritten vertex and storage buffers. Skinned, morphed and batched meshes and nodes with
 * before/after hooks always take three's own path. Every material is refreshed at least once in PERIOD frames, which bounds the delay of the
 * rare unwatched input.
 */
const { NONE, SHARED, FULL } = THREE.RenderObjectRefreshType, STORAGE = 3, PERIOD = 12;
const known = new Set([modelNormalMatrix, modelWorldMatrixInverse]);
const same = (a, b) => typeof a !== 'object' || a === null ? a === b : Array.isArray(a) ? a.every((x, i) => same(x, b[i])) : a.isColor ? a.r === b[0] && a.g === b[1] && a.b === b[2] : a.elements ? a.elements.every((v, i) => v === b[i]) : a.x === b[0] && a.y === b[1] && a.z === b[2] && a.w === b[3];
const copy = (a) => typeof a !== 'object' || a === null ? a : Array.isArray(a) ? a.map(copy) : a.isColor ? [a.r, a.g, a.b] : a.elements ? [...a.elements] : [a.x, a.y, a.z, a.w];
/** Versions that change when the CPU rewrites vertex, instance or storage data. */
const versions = (list) => { let v = 0; for (let i = 0; i < list.length; i++) { const a = list[i]; v += a.isInterleavedBufferAttribute ? a.data.version : a.version; } return v; };

/** What one render object depends on, and what that looked like when it was last refreshed. */
class Watch {
  constructor(ro) {
    this.skip = false; this.at = -1; this.still = 0; this.geometry = null; this.matrix = new Float64Array(16); this.data = []; this.dataVersion = 0; this.instances = null; this.instanceVersion = 0; this.storage = []; this.groups = []; this.arrays = []; this.lastArrays = []; this.refs = []; this.lastRefs = []; this.computed = []; this.textures = []; this.lastTextures = []; this.lastVersions = []; this.lastSizes = [];
    const o = ro.object, m = ro.material, s = ro.getNodeBuilderState(), owned = new Set(), computed = new Set(), hooks = s.updateBeforeNodes.length + s.updateAfterNodes.filter(n => !(n.constructor.type === 'EventNode' && o.isInstancedMesh)).length; // instancing's own hook only records last frame's matrices
    this.ok = !(o.isSkinnedMesh || o.isBatchedMesh || o.morphTargetInfluences?.length || hooks || ro.camera.isArrayCamera || (o.instanceMatrix && o.instanceMatrix.usage === THREE.DynamicDrawUsage)); if (!this.ok) return;
    for (const n of s.updateNodes) {
      if (n.isUniformNode) { if (n.updateType === 'object' && !known.has(n) && !n.value?.isMatrix3) computed.add(n); continue; } // a Matrix3 is a texture transform
      for (const k of Object.keys(n)) if (n[k]?.isUniformNode) owned.add(n[k]); // own fields only: every node inherits some 900 chainable functions, and for...in walks them all. Reference nodes write these per object, so between draws they hold somebody else's value
      if (n.isMaterialReferenceNode) this.refs.push(n);
    }
    for (const g of ro.getBindings()) for (const b of g.bindings) {
      if (b.isUniformsGroup) { if (b.groupNode?.shared !== true) { const own = b.uniforms.filter(u => u.nodeUniform?.node && (computed.has(u.nodeUniform.node) || (u.nodeUniform.node.updateType !== 'object' && !owned.has(u.nodeUniform.node)))); if (own.length) this.groups.push({ b, own }); } }
      else if (b.isSampledTexture) { if (b.textureNode && !b.store && !owned.has(b.textureNode)) this.textures.push(b.textureNode); }
      else if (b.isStorageBuffer) { if (b.attribute && b.attribute !== o.instanceMatrix) this.storage.push(b.attribute); }
      else if (b.isUniformBuffer && b.groupNode?.shared !== true) { const a = b.nodeUniform?.node ?? b.nodeUniform; if (Array.isArray(a?.array) && a.array.length <= 16) this.arrays.push(a); else this.ok = false; }
    }
    this.computed = [...computed];
  }
  unchanged(ro, tick, renderer) {
    if (this.still < 1 || ro.geometry !== this.geometry || (this.at !== tick && (tick + ro.material.id) % PERIOD === 0)) return false;
    const a = ro.object.matrixWorld.elements, b = this.matrix; for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false;
    if (this.instances !== null && this.instances.version !== this.instanceVersion) return false;
    const u = this.arrays, lu = this.lastArrays; for (let i = 0; i < u.length; i++) if (!same(u[i].array, lu[i])) return false;
    const m = ro.material, p = this.refs, lp = this.lastRefs; for (let i = 0; i < p.length; i++) { const v = p[i].getValueFromReference(m); if (v?.isTexture ? v !== lp[i][0] || v.version !== lp[i][1] || v.image?.width !== lp[i][2] : !same(v, lp[i])) return false; }
    const t = this.textures, lt = this.lastTextures, lv = this.lastVersions, ls = this.lastSizes; for (let i = 0; i < t.length; i++) { const x = t[i].value; if (x !== lt[i] || (x.version !== lv[i] && x.engineManaged !== true) || x.image?.width !== ls[i]) return false; }
    if (this.computed.length) { const f = renderer._nodes.getNodeFrameForRender(ro); for (const n of this.computed) n.update(f); }
    const g = this.groups, { backend } = renderer; for (let i = 0; i < g.length; i++) { const { b, own } = g[i]; let hit = false; for (let k = 0; k < own.length; k++) if (b.updateByType(own[k])) hit = true; if (hit) { backend.updateBinding(b); b.clearUpdateRanges(); } }
    const v = versions(this.data); if (v !== this.dataVersion) { this.dataVersion = v; renderer._geometries.updateForRender(ro); for (const s of this.storage) renderer._attributes.update(s, STORAGE); }
    return true;
  }
  capture(ro, tick) {
    const a = ro.object.matrixWorld.elements, b = this.matrix; let moved = false; for (let i = 0; i < 16; i++) if (a[i] !== b[i]) { b[i] = a[i]; moved = true; }
    if (ro.geometry !== this.geometry) { const g = this.geometry = ro.geometry, o = ro.object; this.instances = o.instanceMatrix ?? null; this.data = [...this.storage, ...Object.values(g.attributes)]; for (const x of [g.index, o.instanceColor]) if (x) this.data.push(x); moved = true; }
    const v = this.instances ? this.instances.version : 0; if (moved || v !== this.instanceVersion) this.still = 0; else if (this.at !== tick) this.still++; this.at = tick; this.instanceVersion = v; this.dataVersion = versions(this.data);
    const m = ro.material; for (let i = 0; i < this.arrays.length; i++) this.lastArrays[i] = copy(this.arrays[i].array); for (let i = 0; i < this.refs.length; i++) { const x = this.refs[i].getValueFromReference(m); this.lastRefs[i] = x?.isTexture ? [x, x.version, x.image?.width] : copy(x); }
    for (let i = 0; i < this.textures.length; i++) { const x = this.lastTextures[i] = this.textures[i].value; this.lastVersions[i] = x?.version; this.lastSizes[i] = x?.image?.width; }
  }
}
export class FastPath {
  constructor(renderer) {
    this.enabled = true; this.tick = 0; this.skipped = 0; this.refreshed = 0; FastPath.#shareGlobals(); const nodes = renderer._nodes, pipes = renderer._pipelines;
    if (typeof nodes?.needsRefresh !== 'function' || typeof pipes?.updateForRender !== 'function') return;
    const refresh = this.refresh = nodes.needsRefresh.bind(nodes), pipeline = pipes.updateForRender.bind(pipes);
    nodes.needsRefresh = (ro) => {
      this.last = ro; let w = ro.watch; const id = nodes.nodeFrame.renderId, m = ro.getMonitor();
      if (w !== undefined && w.ok && this.enabled && w.unchanged(ro, this.tick, renderer)) { w.skip = true; this.skipped++; if (m.sharedId === id) return NONE; m.sharedId = id; return SHARED; }
      const type = refresh(ro); if (w === undefined) w = ro.watch = new Watch(ro); w.skip = false; this.refreshed++; if (type === FULL) m.sharedId = id; if (w.ok) w.capture(ro, this.tick); return type;
    };
    pipes.updateForRender = (ro) => { if (ro.watch?.skip !== true) pipeline(ro); };
  }
  begin() { this.tick++; this.skipped = this.refreshed = 0; }
  /** A uniform that updates once per frame has one value for everything, so it belongs in the group that is uploaded once, not in every object's. */
  static #shareGlobals() {
    if (FastPath.shared) return; FastPath.shared = true; const P = THREE.NodeBuilder.prototype, get = P.getUniformFromNode;
    P.getUniformFromNode = function (node, type, stage, name) { if (stage !== 'compute' && node.isUniformNode && node.updateType === 'frame' && node.groupNode === objectGroup) node.setGroup(renderGroup); return get.call(this, node, type, stage, name); };
  }
}
