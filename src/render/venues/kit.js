import * as THREE from 'three/webgpu';
import { Merge, chamferBox, cyl, bar, tube } from './geo.js';
import { rng } from '../../core/rng.js';
const LOD = { low: 0, medium: 1, high: 2, ultra: 3 };
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/**
 * Set builder. Everything static is poured into one mesh per (chunk, material): a venue is a few dozen draw calls whatever its clutter.
 * Chunks split the set where culling, shadow casting or GI voxelisation should differ.
 */
export class Kit {
  constructor({ mats, tier = 'high', seed = 1 }) { this.mats = mats; this.tier = tier; this.lod = LOD[tier] ?? 2; this.r = rng(seed); this.batches = new Map(); this.stack = [new THREE.Matrix4()]; this.insts = new Map(); this.chunk('stage'); this.extra = []; }
  get m() { return this.stack[this.stack.length - 1]; }
  /** cast: static shadow caster. gi: contributes to voxel GI (use for big shapes only). */
  chunk(name, { cast = true, receive = true, gi = false } = {}) { this.cur = { name, cast, receive, gi }; return this; }
  /** Run fn in a local frame. */
  at(x, y, z, ry, fn, s = 1, rx = 0, rz = 0) { const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.setScalar(s)); this.stack.push(this.m.clone().multiply(m)); fn(this); this.stack.pop(); return this; }
  mirror(fn) { fn(1); this.stack.push(this.m.clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1))); fn(-1); this.stack.pop(); }
  /** World position of a local point. */
  world(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.m); }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    const c = this.cur, material = typeof mat === 'string' ? this.mats.get(mat) : mat, key = c.name + '|' + material.uuid + (c.gi ? '|g' : '') + (c.cast ? '' : '|n'); let b = this.batches.get(key);
    if (!b) this.batches.set(key, b = { merge: new Merge(2048), material, ...c });
    const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), typeof s === 'number' ? _s.setScalar(s) : _s.set(...s)).premultiply(this.m);
    const fix = material.userData.exactUV; b.merge.add(geo, m, 1, fix ? 0 : this.r() * 3, fix ? 0 : this.r() * 3); return this; // tiling surfaces get a random phase, artwork must not
  }
  /** Base-centred chamfered box. */
  box(mat, w, h, d, x = 0, y = 0, z = 0, { c, rx = 0, ry = 0, rz = 0 } = {}) { return this.add(mat, chamferBox(w, h, d, c ?? Math.min(.012, Math.min(w, h, d) * .12)), x, y, z, rx, ry, rz); }
  cyl(mat, r, h, x = 0, y = 0, z = 0, o = {}) { return this.add(mat, cyl(r, h, o.seg ?? (this.lod > 1 ? 20 : 12), o), x, y, z, o.rx || 0, o.ry || 0, o.rz || 0); }
  bar(mat, a, b, r, seg = 8, caps = false) { return this.add(mat, bar(a, b, r, seg, caps)); }
  tube(mat, pts, r, seg = 8, o) { return this.add(mat, tube(pts, r, seg, o)); }
  /** Repeated detailed prop: real GPU instancing. */
  inst(key, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
    const c = this.cur, k = c.name + '#' + key; let i = this.insts.get(k); if (!i) this.insts.set(k, i = { geo: typeof geo === 'function' ? geo() : geo, material: typeof mat === 'string' ? this.mats.get(mat) : mat, list: [], ...c });
    i.list.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), typeof s === 'number' ? _s.setScalar(s) : _s.set(...s)).premultiply(this.m)); return this;
  }
  finish(group) {
    const flag = (o, b) => { o.castShadow = b.cast; o.receiveShadow = b.receive; o.matrixAutoUpdate = false; o.updateMatrix(); o.userData.static = true; o.userData.gi = !!b.gi; o.userData.noGI = !b.gi; };
    for (const b of this.batches.values()) { if (!b.merge.vc) continue; const o = new THREE.Mesh(b.merge.build(), b.material); o.name = `${b.name}:${b.material.name || b.material.type}`; o.geometry.computeBoundingSphere(); flag(o, b); group.add(o); b.merge = null; }
    for (const [k, i] of this.insts) { const o = new THREE.InstancedMesh(i.geo, i.material, i.list.length); i.list.forEach((m, n) => o.setMatrixAt(n, m)); o.computeBoundingSphere(); o.name = k; flag(o, i); group.add(o); }
    this.batches.clear(); this.insts.clear(); return group;
  }
}
