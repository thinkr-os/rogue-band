import * as THREE from 'three/webgpu';
import { Fn, If, Loop, storage, instanceIndex, textureStore, float, int, uint, uvec2, uvec3, vec3, vec4, dot, abs, max, select, normalize, uniform, PI, hash, mix } from 'three/tsl';
import { VXGIVolume } from 'three/addons/lighting/vxgi/VXGIVolume.js';
import { collectSceneTriangles, computeSolidVoxels, TRIANGLE_STRIDE } from 'three/addons/lighting/vxgi/VXGISceneCollector.js';
import { createConeTracer } from 'three/addons/lighting/vxgi/VXGIConeTracer.js';
import { ROW, MAX_LIGHTS } from '../lightdata.js';
/**
 * Live voxel lighting. Geometry is voxelised once per venue (three's VXGI voxeliser); every frame the occupied voxels are relit from the
 * rig's light texture and from last frame's own mip chain, which gives endless bounces without extra passes.
 * Differences from three's VXGINode: any number of lights without kernel rebuilds, live emissive surfaces, cached static visibility per light,
 * work only on occupied voxels, and stable textures so consumers never rebind.
 */
const V3 = THREE.Vector3, _box = new THREE.Box3(), _size = new V3();
const COORD = (i, gx, gy) => uvec3(i.mod(uint(gx)), i.div(uint(gx)).mod(uint(gy)), i.div(uint(gx * gy)));
/** Fast variant of the tracer with a coarser march. */
export const coarse = (volume, step = 1) => Object.assign(Object.create(volume), { stepScale: float(step) });

export class RadianceVolume extends VXGIVolume {
  constructor(renderer, rig, resolution) {
    super(resolution); this.renderer = renderer; this.rig = rig; this.ready = false; this.channels = []; this.minOpacity = .35; this.emitters = [];
    const u = (v, t) => uniform(v, t); /* own group: these change between dispatches of one frame */ this.frame = u(0, 'uint'); this.visLight = u(-1, 'int'); this.visGid = u(0, 'uint'); this.intensity = u(1); this.n = 0; this.f = 0; this._gids = new Map(); this._freeGids = Array.from({ length: 63 }, (_, i) => 62 - i); this._queue = [];
  }
  _createTexture(name, type, mip, x, y, z) { return /PingPong|Direct$/.test(name) ? super._createTexture(name, type, false, 1, 1, 1) : super._createTexture(name, type, mip, x, y, z); }
  /**
   * Mesh hints: userData.noGI skips a subtree; userData.giEmissive = Color (live, nits) for surfaces whose glow comes from TSL.
   * Skinned, vertex-animated and tiny meshes are skipped; they still receive bounce light.
   */
  async build(scene, bounds) {
    this.ready = false; const t0 = performance.now(), r = this.renderer; scene.updateMatrixWorld();
    const size = bounds.getSize(_size), res = this.resolution, voxel = Math.max(size.x, size.y, size.z) / res;
    let levels = THREE.MathUtils.clamp(Math.floor(Math.log2(res)) - 2, 1, 6); const mult = 2 ** (levels - 1), g = new V3(...['x', 'y', 'z'].map(k => Math.ceil((Math.ceil(size[k] / voxel) + 2) / mult) * mult));
    this.boundsMinNode.value.copy(bounds.min).subScalar(voxel); this.volumeSizeNode.value.copy(g).multiplyScalar(voxel); this.worldBounds.min.copy(this.boundsMinNode.value); this.worldBounds.max.copy(this.worldBounds.min).add(this.volumeSizeNode.value); this.voxelSizeNode.value = voxel; this.maxLevelNode.value = levels - 1;
    if (!this._allocated || !g.equals(this._gridSize) || levels !== this._levels) this._allocateGrid(g, levels);
    const { data, count, solidScene, exclude } = this.#collect(scene, voxel); this._triangleCount = count; this._triangleCountNode.value = count; this._triangleAttribute?.dispose();
    this._triangleAttribute = new THREE.StorageBufferAttribute(count ? data : new Float32Array(TRIANGLE_STRIDE), 4); this._trianglesNode = storage(this._triangleAttribute, 'vec4').toReadOnly();
    const solid = this._solidAttribute.array; solid.fill(0); computeSolidVoxels(solidScene, { boundsMin: this.boundsMinNode.value, voxelSize: voxel, gridSize: g, layers: this.layers, exclude }, new Uint8Array(solid.buffer)); this._solidAttribute.needsUpdate = true;
    this._disposeKernels(); this.#disposeLight(); const k = this._getKernels(); r.compute(k.clear); if (count) r.compute(k.voxelize); r.compute(k.resolve); r.compute(k.opacityMips);
    const occ = new Uint32Array(await r.getArrayBufferAsync(this._occupancyAttribute)), ids = new Uint32Array(await r.getArrayBufferAsync(this._triangleIdAttribute));
    let n = 0; for (let i = 0; i < this._voxelCount; i++) if (occ[i]) n++;
    const list = new Uint32Array(Math.max(1, n) * 4); let j = 0; for (let i = 0; i < this._voxelCount; i++) if (occ[i]) { let b = occ[i] & 255, c = 0; while (b) { c += b & 1; b >>= 1; } list[j++] = i; list[j++] = (ids[i] & (2 ** 26 - 1)) - 1; list[j++] = c; list[j++] = 0; }
    this.n = n; this.#createLight(list); this._occupancyAttribute.dispose(); this._triangleIdAttribute.dispose();
    this._gids.clear(); this._freeGids = Array.from({ length: 63 }, (_, i) => 62 - i); this._queue.length = 0; this.ready = n > 0; this.info = { triangles: count, voxels: n, grid: g.toArray(), voxel, ms: performance.now() - t0 }; return this.info;
  }
  #collect(scene, voxel) {
    const exclude = new Set(), glow = [], bounds = _box.copy(this.worldBounds);
    const walk = (o, skip) => {
      if (!o.visible) return; skip ||= o.userData.noGI === true || o.userData.gi === false || o.userData.fx === true;
      if (o.isMesh) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material, geo = o.geometry, tris = (geo?.index?.count ?? geo?.attributes.position?.count ?? 0) / 3; if (geo && !geo.boundingSphere && geo.attributes.position) geo.computeBoundingSphere();
        const small = !o.isInstancedMesh && geo?.boundingSphere && geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < voxel * .45, em = o.userData.giEmissive || (m?.isMeshBasicMaterial || m?.isMeshBasicNodeMaterial ? m.color : m?.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b > 0) ? m : null);
        if (skip || o.isSkinnedMesh || !geo?.attributes.position || !m || (m.positionNode && !o.userData.giStatic) || (o.isInstancedMesh && tris * o.count > 4e5) || (small && !em) || (m.transparent && !em) || m.side === THREE.BackSide || m.userData.isSky) exclude.add(o);
        else if (em && !(m.transparent && m.opacity < .1)) { exclude.add(o); glow.push({ o, m, em }); }
      }
      for (const c of o.children) walk(c, skip);
    };
    walk(scene, false);
    const opts = { bounds, layers: this.layers, exclude, subVoxelSize: voxel * .5, maxEdge: 16, minOpacity: this.minOpacity }, parts = [collectSceneTriangles(scene, opts).data]; this.channels = [null]; const white = new THREE.Color(1, 1, 1);
    const channel = (src) => { let i = this.channels.indexOf(src); if (i < 0 && this.channels.length < MAX_LIGHTS) { i = this.channels.length; this.channels.push(src); } return Math.max(i, 0); };
    for (const { o, m, em } of glow) {
      const basic = m.isMeshBasicMaterial || m.isMeshBasicNodeMaterial, key = basic ? 'color' : 'emissive', old = m[key], oi = m.emissiveIntensity, ot = m.transparent, kids = o.children; if (old) m[key] = white; m.emissiveIntensity = 1; m.transparent = false; o.children = [];
      const d = collectSceneTriangles(o, { ...opts, exclude: new Set() }).data; if (old) m[key] = old; m.emissiveIntensity = oi; m.transparent = ot; o.children = kids; const c = channel(em);
      for (let i = 0; i < d.length; i += TRIANGLE_STRIDE) { if (o.userData.giEmissive && !m.emissiveMap) d[i + 16] = d[i + 17] = d[i + 18] = 1; d[i + 19] = c; } parts.push(d);
    }
    for (const e of this.emitters) { // invisible light panels, see Engine.addEmitter()
      const c = channel(e.color), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new V3(x * e.width / 2, y * e.height / 2, 0).applyMatrix4(e.matrix)), d = new Float32Array(TRIANGLE_STRIDE * 2);
      [[0, 1, 2], [0, 2, 3]].forEach((t, k) => { const b = k * TRIANGLE_STRIDE; t.forEach((q, v) => P[q].toArray(d, b + v * 4)); d[b + 12] = d[b + 13] = d[b + 14] = .1; d[b + 15] = 2; d[b + 16] = d[b + 17] = d[b + 18] = 1; d[b + 19] = c; }); parts.push(d);
    }
    let len = parts.reduce((a, p) => a + p.length, 0); const cap = Math.floor(120e6 / 4 / TRIANGLE_STRIDE) * TRIANGLE_STRIDE; len = Math.min(len, cap); const data = new Float32Array(len); let at = 0; for (const p of parts) { const q = at + p.length > len ? p.subarray(0, len - at) : p; data.set(q, at); at += q.length; }
    return { data, count: len / TRIANGLE_STRIDE, solidScene: scene, exclude };
  }

  #createLight(list) {
    const n = Math.max(1, this.n), [gx, gy] = [this._gridSize.x, this._gridSize.y], D = this.rig.data, rig = this.rig;
    this._list = new THREE.StorageBufferAttribute(list, 4, Uint32Array); this._out = new THREE.StorageBufferAttribute(n, 4); this._ind = new THREE.StorageBufferAttribute(n, 4); this._vis = new THREE.StorageBufferAttribute(new Uint32Array(n * 2).fill(0xffffffff), 2, Uint32Array);
    const L = storage(this._list, 'uvec4').toReadOnly(), out = storage(this._out, 'vec4'), ind = storage(this._ind, 'vec4'), vis = storage(this._vis, 'uvec2'), tri = this._trianglesNode;
    const surf = (e) => {
      const b = e.y.mul(5).toConst(), a = tri.element(b).xyz.toConst(), p1 = tri.element(b.add(1)).xyz.toConst(), p2 = tri.element(b.add(2)).xyz.toConst(), al = tri.element(b.add(3)).toConst(), em = tri.element(b.add(4)).toConst();
      const nn = normalize(p1.sub(a).cross(p2.sub(a))).toVar(); nn.assign(select(al.w.equal(1), nn.negate(), nn)); const c = COORD(e.x, gx, gy).toConst();
      return { n: nn, albedo: al.xyz, two: al.w.equal(2), em, coord: c, p: this.boundsMinNode.add(vec3(c).add(.5).mul(this.voxelSizeNode)).toConst() };
    };
    const occl = createConeTracer(coarse(this, .8), { maxSteps: 96 }), look = createConeTracer(coarse(this, 1), { radianceNode: this.radianceNode, maxSteps: 40 }), vs = this.voxelSizeNode;
    // one light per dispatch: can this voxel see the lamp past static geometry?
    this.kVis = Fn(() => {
      const e = L.element(instanceIndex).toConst(), s = surf(e), sun = this.visLight.lessThan(0), lp = D.row(ROW.POS, this.visLight.max(0)).xyz, v = select(sun, rig.sunDir.mul(1e4), lp.sub(s.p)).toConst(), d = v.length().toConst(), dir = v.div(d).toConst();
      const side = select(s.two.and(dot(s.n, dir).lessThan(0)), s.n.negate(), s.n), o = s.p.add(side.mul(vs.mul(1.6))).toConst(), t = occl(o, dir, float(.04), d.sub(vs.mul(2.5)));
      const word = this.visGid.div(uint(32)), bit = uint(1).shiftLeft(this.visGid.mod(uint(32))).toConst(), old = vis.element(instanceIndex).toVar(), open = t.alpha.lessThan(.5).toConst();
      If(word.equal(uint(0)), () => { old.x.assign(select(open, old.x.bitOr(bit), old.x.bitAnd(bit.bitNot()))); }).Else(() => { old.y.assign(select(open, old.y.bitOr(bit), old.y.bitAnd(bit.bitNot()))); }); vis.element(instanceIndex).assign(old);
    })().compute(n).setName('GI visibility');
    this.kLight = Fn(() => {
      const e = L.element(instanceIndex).toConst(), s = surf(e), E = vec3(0).toVar(), seen = vis.element(instanceIndex).toVar();
      const facing = (dir) => { const c = dot(s.n, dir); return select(s.two, abs(c), max(c, 0)); };
      E.addAssign(rig.sunColor.mul(facing(rig.sunDir)).mul(select(seen.y.shiftRight(uint(31)).equal(uint(1)), 1, 0)).mul(rig.cloudShadow ? rig.cloudShadow(s.p) : 1));
      D.forEach(D.mask(s.p), (i) => {
        const l = D.eval(i, s.p, { gobo: false }); If(l.att.greaterThan(0), () => {
          const x = D.row(ROW.EXTRA, i).toConst(), g = uint(x.y), w = select(g.lessThan(uint(32)), seen.x, seen.y); If(w.shiftRight(g.mod(uint(32))).bitAnd(uint(1)).equal(uint(1)), () => { E.addAssign(D.row(ROW.COLOR, i).xyz.mul(l.att.mul(x.x).mul(facing(l.L)))); });
        });
      });
      // a quarter of the voxels refresh their indirect light each frame
      const I = ind.element(instanceIndex).toVar();
      If(instanceIndex.add(this.frame).mod(uint(4)).equal(uint(0)), () => {
        const o = s.p.add(s.n.mul(vs.mul(1.6))).toConst(), up = select(abs(s.n.y).lessThan(.99), vec3(0, 1, 0), vec3(1, 0, 0)), T = normalize(s.n.cross(up)).toConst(), B = s.n.cross(T).toConst(), sum = vec3(0).toVar(), rot = hash(instanceIndex).mul(6.2832).toConst();
        Loop({ start: int(0), end: int(4), type: 'int', condition: '<', name: 'k' }, ({ k }) => {
          const a = float(k).mul(2.0944).add(rot), st = select(k.equal(3), 0, .8), d = normalize(T.mul(a.cos().mul(st)).add(B.mul(a.sin().mul(st))).add(s.n.mul(select(k.equal(3), 1, .6)))).toConst(), c = look(o, d, float(.7), float(60)); sum.addAssign(c.color.add(this.sky(d).mul(c.alpha.oneMinus())));
        });
        I.assign(vec4(mix(I.rgb, sum.div(4), select(I.w.lessThan(.5), 1, .6)), 1)); ind.element(instanceIndex).assign(I);
      });
      const rad = s.albedo.min(.85).mul(E.add(rig.ambient(s.n)).div(PI).add(I.rgb)).add(s.em.rgb.mul(D.row(ROW.EMIT, int(s.em.w)).rgb)), o = float(e.z).div(8);
      out.element(instanceIndex).assign(vec4(rad.min(2e4).mul(o), o));
    })().compute(n).setName('GI light');
    this.kStore = Fn(() => { textureStore(this.radianceTexture, COORD(L.element(instanceIndex).x, gx, gy), out.element(instanceIndex)); })().compute(n).setName('GI store');
    this._perFrame = [this.kLight, this.kStore, ...this._getKernels().radianceMips[0]];
  }
  #disposeLight() { for (const k of [this.kVis, this.kLight, this.kStore]) k?.dispose(); for (const a of [this._list, this._out, this._ind, this._vis]) a?.dispose(); this.kLight = null; }
  /** Radiance of whatever lies outside the volume. */
  sky(dir) { return this.rig.sky(dir, 1); }

  // ---- TSL for the screen passes ----
  /** Mean radiance over the hemisphere above n (multiply by PI for irradiance). Escaping cones see the sky. */
  diffuse(o, n, cones, rot, elev, steps = 26) {
    return Fn(() => {
      const trace = createConeTracer(coarse(this, 1), { radianceNode: this.radianceNode, maxSteps: steps }), up = select(abs(n.y).lessThan(.99), vec3(0, 1, 0), vec3(1, 0, 0)), T = normalize(n.cross(up)).toVar(), B = n.cross(T).toVar(), sum = vec3(0).toVar();
      Loop({ start: int(0), end: int(cones), type: 'int', condition: '<', name: 'cn' }, ({ cn }) => {
        const u = float(cn).add(elev).div(cones), a = float(cn).mul(2.399963).add(rot.mul(6.2832)), st = u.sqrt(), ct = u.oneMinus().sqrt(), d = normalize(T.mul(a.cos().mul(st)).add(B.mul(a.sin().mul(st))).add(n.mul(ct.max(.12)))).toVar(), c = trace(o, d, float(cones > 3 ? .5 : .62), float(80)); sum.addAssign(c.color.add(this.sky(d).mul(c.alpha.oneMinus())));
      });
      return sum.div(cones);
    })();
  }
  specular(o, d, tan, sky, steps = 40) { return Fn(() => { const c = createConeTracer(coarse(this, .85), { radianceNode: this.radianceNode, maxSteps: steps })(o, d, tan.max(.05), float(90)); return c.color.add(sky.mul(c.alpha.oneMinus())); })(); }

  /** Keeps ids stable per light and refreshes emissive colours. Runs before the light texture is uploaded. */
  prepare(entries) {
    const D = this.rig.data; this.f++; const t = this.f;
    entries.forEach((e, i) => {
      let g = this._gids.get(e.light);
      if (!g) { if (!this._freeGids.length) { let old = null; for (const [l, v] of this._gids) if (!old || v.used < old[1].used) old = [l, v]; if (old && old[1].used < t) { this._gids.delete(old[0]); this._freeGids.push(old[1].id); } } const id = this._freeGids.pop(); if (id === undefined) { D.set(ROW.EXTRA, i, 0, 0, 0, 0); return; } this._gids.set(e.light, g = { id, pos: new V3(1e9, 0, 0), used: t, at: 0 }); }
      g.used = t; g.index = i; const h = e.light.userData.gi ?? 1, moved = g.pos.distanceToSquared(e.pos) > .04; if (moved) g.dirty = true; g.cur = e.pos; D.set(ROW.EXTRA, i, h, g.id, 0, 0);
    });
    this.channels.forEach((c, i) => { if (!c) return D.set(ROW.EMIT, i, 0, 0, 0, 0); const q = c.isMaterial ? c.emissive : c, k = c.isMaterial ? c.emissiveIntensity : 1; D.set(ROW.EMIT, i, q.r * k, q.g * k, q.b * k, 0); });
  }
  update(warm = false) {
    if (!this.ready) return; const r = this.renderer, jobs = warm ? 64 : 1; this.frame.value = this.f >>> 0;
    const live = [...this._gids.values()].filter(g => g.used === this.f).sort((a, b) => (b.dirty ? 1e9 : 0) - (a.dirty ? 1e9 : 0) || a.at - b.at);
    for (let k = 0; k < Math.min(jobs, live.length); k++) { const g = live[k]; this.visLight.value = g.index; this.visGid.value = g.id; r.compute(this.kVis); g.pos.copy(g.cur); g.dirty = false; g.at = this.f; }
    if (this.rig.sun && (warm || this.f % 16 === 0)) { this.visLight.value = -1; this.visGid.value = 63; r.compute(this.kVis); }
    r.compute(this._perFrame);
  }
  dispose() { this.#disposeLight(); super.dispose(); this.ready = false; }
}
