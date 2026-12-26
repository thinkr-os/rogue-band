import * as THREE from 'three/webgpu';
/**
 * Shadow casters that stand still, merged into position-only chunks: a shadow map then costs a handful of draws instead of one per prop.
 * Nothing has to be declared. Everything opaque and rigid is merged first; whatever moves, changes or hides later drops out of its chunk by
 * itself and is drawn on its own from then on. Skinned, vertex-animated and alpha-tested casters are always drawn on their own.
 */
const CHUNK = 24000, INSTANCED = 40000, _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _v = new THREE.Vector3(), _box = new THREE.Box3();
const first = (o) => Array.isArray(o.material) ? o.material[0] : o.material;
const trisOf = (g) => { const n = g.index ? g.index.count : g.attributes.position.count, s = g.drawRange.start, c = Math.min(n - s, g.drawRange.count); return Math.max(0, Math.floor(c / 3)); };
const shown = (o, root) => { for (let p = o; p; p = p.parent) { if (!p.visible) return false; if (p === root) return true; } return false; };
const mergeable = (o) => {
  const g = o.geometry, mats = Array.isArray(o.material) ? o.material : [o.material]; if (!o.castShadow || o.isSkinnedMesh || o.isBatchedMesh || o.userData.dynamic === true || !g?.attributes?.position || g.isInstancedBufferGeometry || g.morphAttributes?.position || Object.hasOwn(o, 'onBeforeShadow')) return false;
  for (const m of mats) if (!m || m.positionNode || m.castShadowPositionNode || m.castShadowNode || m.maskNode || m.maskShadowNode || m.depthNode || m.alphaTest > 0 || m.alphaHash || m.alphaMap || m.transparent || m.displacementMap || m.wireframe || m.visible === false) return false;
  return o.isInstancedMesh ? !o.morphTexture && o.instanceMatrix.usage !== THREE.DynamicDrawUsage && trisOf(g) * o.count <= INSTANCED : trisOf(g) > 0;
};
export class Casters {
  constructor() {
    this.scene = new THREE.Scene(); this.scene.name = 'casters'; this.scene.matrixWorldAutoUpdate = false; this.ready = false; this.items = []; this.dynamic = []; this.chunks = []; this.merged = new WeakSet(); this.tick = 0; this.stats = { chunks: 0, triangles: 0, own: 0 };
    this.materials = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map(side => new THREE.MeshBasicNodeMaterial({ side }));
  }
  clear() { for (const c of this.chunks) c.geometry.dispose(); this.chunks = []; this.items = []; this.dynamic = []; this.merged = new WeakSet(); this.scene.children = []; this.ready = false; }
  build(root) {
    this.clear(); this.root = root; const sides = new Map();
    root.traverse(o => { if (!o.isMesh || !shown(o, root) || !mergeable(o)) return; const m = first(o), side = m.shadowSide ?? m.side, solid = [o.material].flat().every(x => x.side === side && x.colorWrite && x.depthWrite && x.depthTest && !x.polygonOffset), key = side + (solid ? 8 : 0); /* solid: what casts the shadow is exactly what the camera sees */ _box.setFromObject(o); if (_box.isEmpty()) return; if (!sides.has(key)) sides.set(key, []); sides.get(key).push({ o, n: trisOf(o.geometry) * (o.isInstancedMesh ? o.count : 1), c: _box.getCenter(new THREE.Vector3()) }); });
    for (const [key, list] of sides) {
      const split = (a) => { const n = a.reduce((s, x) => s + x.n, 0); if (n <= CHUNK || a.length === 1) return this.#chunk(a, n, key & 7, key > 7); _box.makeEmpty(); for (const x of a) _box.expandByPoint(x.c); _box.getSize(_v); const k = _v.x >= _v.y && _v.x >= _v.z ? 'x' : _v.y >= _v.z ? 'y' : 'z'; a.sort((p, q) => p.c[k] - q.c[k]); let i = 0, s = 0; while (i < a.length - 1 && s + a[i].n <= n / 2) s += a[i++].n; i = Math.max(1, i); split(a.slice(0, i)); split(a.slice(i)); };
      if (list.length) split(list);
    }
    this.scan(); this.ready = true; this.stats.chunks = this.chunks.length; this.stats.triangles = this.items.reduce((a, i) => a + i.count / 3, 0) | 0;
  }
  #chunk(list, tris, side, solid) {
    let verts = 0; for (const { o } of list) verts += o.geometry.attributes.position.count * (o.isInstancedMesh ? o.count : 1); const P = new Float32Array(verts * 3), I = new Uint32Array(tris * 3); let v = 0, i = 0;
    for (const { o } of list) {
      const g = o.geometry, p = g.attributes.position, idx = g.index, start = g.drawRange.start, n = trisOf(g) * 3, from = i;
      for (let k = 0, c = o.isInstancedMesh ? o.count : 1; k < c; k++) {
        const M = o.isInstancedMesh ? _m.multiplyMatrices(o.matrixWorld, (o.getMatrixAt(k, _n), _n)) : o.matrixWorld, flip = M.determinant() < 0 ? 1 : 0, base = v / 3;
        for (let j = 0; j < p.count; j++, v += 3) { _v.fromBufferAttribute(p, j).applyMatrix4(M); P[v] = _v.x; P[v + 1] = _v.y; P[v + 2] = _v.z; }
        for (let j = 0; j < n; j += 3, i += 3) { const a = start + j, q = (x) => base + (idx ? idx.getX(x) : x); I[i] = q(a); I[i + 1 + flip] = q(a + 1); I[i + 2 - flip] = q(a + 2); }
      }
      this.merged.add(o); this.items.push({ o, at: from, count: i - from, chunk: this.chunks.length, matrix: o.matrixWorld.elements.slice(), geometry: g, material: o.material, version: p.version + (o.instanceMatrix?.version || 0), instances: o.count });
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1)); geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, this.materials[side === THREE.FrontSide ? 0 : side === THREE.BackSide ? 1 : 2]); mesh.name = 'static casters'; mesh.castShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.side = side; mesh.userData.solid = solid; this.chunks.push(mesh);
  }
  /** Finds the topmost casters that are not merged; their children come along when they are drawn. */
  scan() { const out = []; const walk = (o) => { if (o.isMesh && o.castShadow && !this.merged.has(o)) { out.push(o); return; } for (const c of o.children) walk(c); }; walk(this.root); this.dynamic = out; }
  #changed(i) {
    const o = i.o; if (o.geometry !== i.geometry || o.material !== i.material || o.count !== i.instances || o.castShadow !== true || o.geometry.attributes.position.version + (o.instanceMatrix?.version || 0) !== i.version || !shown(o, this.root)) return true;
    const a = o.matrixWorld.elements, b = i.matrix; for (let k = 0; k < 16; k++) if (a[k] !== b[k]) return true; return false;
  }
  update() {
    if (!this.ready) return; let out = 0;
    for (let k = this.items.length; k--;) { const i = this.items[k]; if (!this.#changed(i)) continue; const x = this.chunks[i.chunk].geometry.index; x.array.fill(0, i.at, i.at + i.count); x.addUpdateRange(i.at, i.count); x.needsUpdate = true; this.merged.delete(i.o); this.items[k] = this.items[this.items.length - 1]; this.items.pop(); out++; }
    if (out || ++this.tick % 24 === 0) this.scan(); const c = this.scene.children = this.chunks.slice(); for (const o of this.dynamic) if (shown(o, this.root)) c.push(o); this.stats.own = c.length - this.chunks.length;
  }
  dispose() { this.clear(); for (const m of this.materials) m.dispose(); }
}
