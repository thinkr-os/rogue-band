import * as THREE from 'three/webgpu';
import { Fn, vec2, float, texture, mix, screenCoordinate, interleavedGradientNoise, frameId, step } from 'three/tsl';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { paintMarks, paintPosters, atlasSize, DECAL_NAMES } from './art/atlas.js';
import { MARKS } from './art/marks.js';
import { linear } from './color.js';
import { decalNodes, decalNormal } from './decalNodes.js';
import { EXTRAS } from './special/extras.js';
import { SurfaceMaterial } from './surfaceMaterial.js';
import { weather } from './globals.js';

/** Real-world widths in metres. */
const WIDTH = { poster: .61, sticker_skull: .10, sticker_watts: .12, sticker_eye: .09, sticker_pass: .085, sticker_neighbours: .15, sticker_fist: .09, sticker_moth: .11, sticker_fragile: .13, stencil_gv: .62, stencil_heavy: .5, stencil_foh: .8, stencil_backline: .55, stencil_skull: .4, stencil_clear: .9, graffiti_villain: 2.7, graffiti_riff: 2.2, graffiti_boo: 1.8, graffiti_crown: .8, graffiti_skull: 1.1, tape_black: .32, tape_white: .32, tape_red: .22, tape_glow: .10, tape_cross: .14, tape_residue: .34, crack_long: 1.7, crack_star: .8, chip_a: .16, chip_b: .20, chip_c: .11, spill_beer: .55, spill_ring: .085, scuffs: .9, bootprint: .115, soot: 1.3 };
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3();
const vec = (v, d) => v ? (Array.isArray(v) ? new THREE.Vector3(...v) : v.clone()) : d;

/**
 * Posters, stickers, stencils, graffiti, tape, cracks, chips, spills. All of them are opaque, alpha-tested geometry (soft marks dither their
 * coverage), so they take shadows, GI and reflections like the wall behind them. One draw call per atlas and batch.
 *   decals.batch({ max }) -> Group with .add(name, { position, normal, up, width, roll, tint, opacity, seed, lift })
 *   decals.place(name, opts) -> a batch of one      decals.project(mesh, name, opts) -> wraps a curved mesh
 */
export class Decals {
  constructor(lib) { this.lib = lib; this.names = DECAL_NAMES; this.materials = new Map(); this.rects = {}; this.waiting = []; this.quad = null; }
  static atlasOf(name) { return name.startsWith('poster_') ? 'posters' : 'marks'; }
  has(name) { return this.names.includes(name); }
  width(name) { return WIDTH[name] ?? (name.startsWith('poster_') ? WIDTH.poster : .3); }
  aspect(name) { return name.startsWith('poster_') ? 508 / 764 : MARKS[name] ? MARKS[name].w / MARKS[name].h : 1; }
  /** Names of one kind: "poster", "sticker", "stencil", "graffiti", "tape", "crack", "chip", "spill" */
  kind(prefix) { return this.names.filter(n => n.startsWith(prefix)); }
  /** Shared material of an atlas ('posters' | 'marks'). */
  material(kind) {
    let m = this.materials.get(kind); if (m) return m; const { lib } = this, [aw, ah] = atlasSize(kind, lib.q.art), blank = () => { const c = document.createElement('canvas'); c.width = aw; c.height = ah; const t = new THREE.CanvasTexture(c); t.anisotropy = lib.q.aniso; return t; }, A = blank(), B = blank(); A.premultiplyAlpha = true;
    m = new THREE.MeshStandardNodeMaterial({ color: 0x9a8f7c, roughness: .6, metalness: 0 }); m.name = 'decals.' + kind; m.side = THREE.FrontSide; m.polygonOffset = true; m.polygonOffsetFactor = -1.5; m.polygonOffsetUnits = -3; m.maps = [A, B]; lib.shared.set('decals:' + kind, { bytes: aw * ah * 8 * 4 / 3 });
    const { cov, hgt, look, u, color } = decalNodes(k => texture(k === 'texE' ? A : B));
    // coverage: hard edge for paper and vinyl, dithered for stains and spray; `wear` eats it along slow noise
    m.maskNode = Fn(() => {
      const g = texture(lib.set('grunge', { seed: 1 }).albedoHeight, u.mul(vec2(2.3, 2.9)).add(look.x)).toVar();
      const eaten = look.w.mul(1.3).sub(g.w.mul(.75).add(g.y.mul(.35))).mul(6).clamp(0, 1), n = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238))), al = cov.a.mul(eaten.oneMinus()).mul(look.z); return al.greaterThan(mix(.5, n.mul(.98).add(.01), look.y.max(step(look.z, .99))));
    })();
    const wet = weather.x;
    m.colorNode = color.mul(wet.mul(-.32).add(1)); m.roughnessNode = mix(hgt.x, hgt.x.min(.3), wet.mul(.75)); m.metalnessNode = hgt.z;
    m.normalNode = decalNormal(hgt, look);
    this.materials.set(kind, m); lib.owned.add(m);
    lib.task(async () => { const a = await (kind === 'posters' ? paintPosters : paintMarks)(lib.q.art, [A.image, B.image]); Object.assign(this.rects, a.rects); A.needsUpdate = B.needsUpdate = true; lib.renderer.initTexture?.(A); lib.renderer.initTexture?.(B); this.waiting.splice(0).filter(f => !f()).forEach(f => this.waiting.push(f)); });
    return m;
  }
  /** on: a library material with projection 'world'. The marks then follow that wall's relief exactly and blend without dither. */
  batch({ max = 128, on = null } = {}) { return new DecalBatch(this, max, on?.variant?.opts.proj === 'world' ? on : null); }
  /** The wall's own program with paint on top. */
  over(wall, kind) {
    const key = kind + wall.uuid; let m = this.materials.get(key); if (m) return m; const base = this.material(kind); m = new SurfaceMaterial(this.lib.program.variant({ ...wall.variant.opts, pdo: false, clip: false, extra: EXTRAS.paint })); for (let i = 0; i < 16; i++) m['gv' + i] = wall['gv' + i]; for (const k of ['texA', 'texB', 'texG', 'texM']) m[k] = wall[k];
    m.texE = base.maps[0]; m.texS = base.maps[1]; m.color.copy(wall.color); m.roughness = wall.roughness; m.metalness = wall.metalness; m.polygonOffset = true; m.polygonOffsetFactor = -1.5; m.polygonOffsetUnits = -3; m.maps = []; m.name = 'decals.' + kind + ' on ' + wall.name; this.materials.set(key, m); this.lib.owned.add(m); return m;
  }
  place(name, opts = {}) { const b = this.batch({ max: 1 }); b.add(name, opts); return b; }
  /** Rect of a mark once its atlas is painted; `then` runs now or as soon as it is known. */
  rect(name, then) { const run = () => { const r = this.rects[name]; if (r) then(r); return !!r; }; if (!run()) this.waiting.push(run); }
  /** Wrap a mark onto the triangles of a (possibly curved) mesh. Call after the mesh has its world matrix. */
  project(mesh, name, o = {}) {
    const w = o.width ?? this.width(name), h = o.height ?? w / this.aspect(name), n = vec(o.normal, new THREE.Vector3(0, 0, 1)).normalize(), at = vec(o.position, new THREE.Vector3()); basis(n, vec(o.up, null), o.roll || 0); _m.makeBasis(_x, _y, _z); mesh.updateWorldMatrix(true, false);
    const g = new DecalGeometry(mesh, at, new THREE.Euler().setFromRotationMatrix(_m), new THREE.Vector3(w, h, o.depth ?? Math.max(w, h) * .6)), k = g.attributes.position.count, rect = new Float32Array(k * 4), look = new Float32Array(k * 4), tint = new Float32Array(k * 3), t = linear(o.tint);
    const L = this.look(name, o); for (let i = 0; i < k; i++) { look.set(L, i * 4); tint.set(t, i * 3); } g.setAttribute('rect', new THREE.BufferAttribute(rect, 4)); g.setAttribute('look', new THREE.BufferAttribute(look, 4)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    this.rect(name, r => { for (let i = 0; i < k; i++) rect.set([r.u0, r.v0, r.u1, r.v1], i * 4); g.attributes.rect.needsUpdate = true; }); const m = new THREE.Mesh(g, this.material(Decals.atlasOf(name))); m.name = 'decal:' + name; m.receiveShadow = true; return m;
  }
  look(name, o) { const s = o.soft ?? (name.startsWith('poster_') ? 0 : MARKS[name]?.soft ?? 0); return [(o.seed ?? 0) * .37 % 1, s, o.opacity ?? 1, o.wear ?? 0]; }
  dispose() { for (const m of this.materials.values()) { m.maps.forEach(t => t.dispose()); m.dispose(); } this.materials.clear(); this.quad?.dispose(); }
}
function basis(n, up, roll) { _z.copy(n); _y.copy(up || (Math.abs(n.y) > .9 ? _p.set(0, 0, -1) : _p.set(0, 1, 0))); _x.crossVectors(_y, _z).normalize(); _y.crossVectors(_z, _x); if (roll) { const c = Math.cos(roll), s = Math.sin(roll), x = _x.clone(); _x.multiplyScalar(c).addScaledVector(_y, s); _y.multiplyScalar(c).addScaledVector(x, -s); } }

export class DecalBatch extends THREE.Group {
  constructor(decals, max, wall) { super(); this.wall = wall; this.decals = decals; this.max = max; this.parts = {}; this.name = 'decals'; this.count = 0; }
  #part(kind) {
    let p = this.parts[kind]; if (p) return p; const g = new THREE.PlaneGeometry(1, 1), inst = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * k), k); g.setAttribute(n, a); return a; };
    p = this.parts[kind] = new THREE.InstancedMesh(g, this.wall ? this.decals.over(this.wall, kind) : this.decals.material(kind), this.max); p.count = 0; p.rect = inst('rect', 4); p.look = inst('look', 4); p.tint = inst('tint', 3); p.receiveShadow = true; p.castShadow = false; p.name = 'decals:' + kind; p.userData.gi = false; this.add_(p); return p;
  }
  add_(o) { super.add(o); }
  add(name, o = {}) {
    if (name?.isObject3D) return super.add(name, ...[].slice.call(arguments, 1)); const D = this.decals; if (!D.has(name)) { console.warn('decals: no', name); return this; }
    const p = this.#part(Decals.atlasOf(name)), i = p.count; if (i >= this.max) { console.warn('decals: batch is full'); return this; }
    const w = o.width ?? (o.height ? o.height * D.aspect(name) : D.width(name)), h = o.height ?? w / D.aspect(name), n = vec(o.normal, new THREE.Vector3(0, 0, 1)).normalize(), at = vec(o.position, new THREE.Vector3()); basis(n, vec(o.up, null), o.roll || 0);
    _m.makeBasis(_x.multiplyScalar(w), _y.multiplyScalar(h), _z).setPosition(at.addScaledVector(n, (o.lift ?? .0015) + (i % 16) * .00012)); p.setMatrixAt(i, _m); p.look.setXYZW(i, ...D.look(name, o)); p.tint.setXYZ(i, ...linear(o.tint)); D.rect(name, r => { p.rect.setXYZW(i, r.u0, r.v0, r.u1, r.v1); p.rect.needsUpdate = true; });
    p.count = i + 1; this.count++; p.instanceMatrix.needsUpdate = p.look.needsUpdate = p.tint.needsUpdate = true; p.computeBoundingSphere(); p.computeBoundingBox(); return this;
  }
  dispose() { for (const p of Object.values(this.parts)) { p.geometry.dispose(); p.dispose(); } }
}
