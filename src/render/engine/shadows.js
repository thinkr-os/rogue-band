import * as THREE from 'three/webgpu';
import { Fn, If, Loop, Break, uniform, renderGroup, texture, int, ivec2, vec3, vec4, float, dot, max, abs, vogelDiskSample } from 'three/tsl';
import { ROW } from './lightdata.js';
import { Casters } from './casters.js';
/**
 * Shadow maps for the rig. Spot lights share a depth array with a fixed number of slots; a moving head keeps its slot's map valid while it
 * pans because occlusion depends on where the lamp is, not where it points, so maps are drawn a little wider than the cone and refreshed
 * round-robin (`shadowUpdates` per frame). The sun gets texel-snapped cascades refreshed at 1/1, 1/2, 1/3, 1/4 rate.
 * Filters are PCSS: search blockers, estimate the penumbra from their distance, then filter with a rotated Vogel disk that TAA converges. Points
 * with no blocker or nothing but blockers stop after the search.
 */
const V3 = THREE.Vector3, BIAS = new THREE.Matrix4();
const _m = new THREE.Matrix4(), _t = new V3(), _c = new V3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _look = new THREE.Matrix4(), _up = new V3(0, 1, 0), _alt = new V3(0, 0, 1);

export class ShadowRenderer {
  constructor(renderer) {
    this.renderer = renderer; this.casters = new Casters(); this.useCasters = true; const m = this.material = new THREE.NodeMaterial(); m.colorNode = vec4(0, 0, 0, 1); m.isShadowPassMaterial = true; m.name = 'rig shadow'; m.blending = THREE.NoBlending; m.fog = false;
    this.fn = (object, scene, camera, geometry, material, group, lightsNode, clip, passId) => {
      if (object.castShadow !== true || (this.flat && this.casters.merged.has(object)) || (this.minSize > 0 && object.isInstancedMesh !== true && geometry.boundingSphere && geometry.boundingSphere.radius * object.matrixWorld.getMaxScaleOnAxis() < this.minSize)) return;
      object.onBeforeShadow(renderer, object, camera, camera, geometry, scene.overrideMaterial, group);
      renderer.renderObject(object, scene, camera, geometry, material, group, lightsNode, clip, passId);
      object.onAfterShadow(renderer, object, camera, camera, geometry, scene.overrideMaterial, group);
    };
    this.minSize = 0;
    const gl = renderer.coordinateSystem === THREE.WebGLCoordinateSystem;
    BIAS.set(.5, 0, 0, .5, 0, -.5, 0, .5, 0, 0, gl ? .5 : 1, gl ? .5 : 0, 0, 0, 0, 1);
  }
  depthArray(name, size, layers) {
    layers = Math.max(2, layers); // a one-layer array is bound as a plain 2D texture
    const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType, undefined, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter, undefined, THREE.DepthFormat, layers);
    d.name = name; d.compareFunction = THREE.LessEqualCompare; d.isArrayTexture = true;
    const t = new THREE.RenderTarget(size, size, { count: 0, depth: layers, depthTexture: d }); this.renderer.initRenderTarget(t); return t; // must exist before a material binds it, WebGL never re-reads the handle
  }
  draw(scene, camera, target, layer, minSize = 0) {
    this.flat = this.useCasters && this.casters.ready; if (this.flat) scene = this.casters.scene; const r = this.renderer, bg = scene.background, bn = scene.backgroundNode, ov = scene.overrideMaterial, au = scene.matrixWorldAutoUpdate, env = scene.environment, fog = scene.fog, mrt = r.getMRT();
    scene.background = null; scene.backgroundNode = null; scene.environment = null; scene.fog = null; scene.overrideMaterial = this.material; scene.matrixWorldAutoUpdate = false; this.minSize = minSize;
    const lit = r.lighting.enabled; r.lighting.enabled = false; const rf = r.getRenderObjectFunction();
    r.setMRT(null); r.setRenderObjectFunction(this.fn); r.setRenderTarget(target, layer);
    const b = this.bundles; if (b) b.on = this.flat; r.render(scene, camera); if (b) b.on = false;
    r.setRenderObjectFunction(rf); r.setMRT(mrt); r.lighting.enabled = lit;
    scene.background = bg; scene.backgroundNode = bn; scene.environment = env; scene.fog = fog; scene.overrideMaterial = ov; scene.matrixWorldAutoUpdate = au;
  }
  dispose() { this.material.dispose(); this.casters.dispose(); }
}

export class SpotShadows {
  constructor(sr, data, tier) {
    this.sr = sr; this.data = data; this.n = tier.spotShadows; this.size = tier.spotShadowSize; this.updates = tier.shadowUpdates; this.taps = tier.spotTaps; this.blockers = tier.spotBlockers;
    this.target = sr.depthArray('spot shadows', this.size, this.n); this.node = texture(this.target.depthTexture);
    this.slots = Array.from({ length: this.n }, () => { const cam = new THREE.PerspectiveCamera(50, 1, .1, 50); cam.coordinateSystem = sr.renderer.coordinateSystem; cam.matrixAutoUpdate = false; return { light: null, cam, half: 0, dir: new V3(), pos: new V3(), far: 0, age: 1e9, valid: false }; });
  }
  slotOf(light) { return this.slots.findIndex(s => s.light === light); }
  /** wanted: rig entries sorted by importance. Returns nothing; writes slot indices into entry.slot. */
  assign(wanted) {
    const top = wanted.slice(0, this.n), keep = new Set();
    for (const s of this.slots) if (s.light) { const e = wanted.find(w => w.light === s.light); if (!e) { s.light = null; s.valid = false; } }
    for (const e of top) { const i = this.slotOf(e.light); if (i >= 0) keep.add(i); }
    for (const e of top) if (this.slotOf(e.light) < 0) {
      let i = this.slots.findIndex(s => !s.light);
      if (i < 0) { // replace the weakest holder, but only for a clearly more important light
        let worst = 1e30; this.slots.forEach((s, k) => { if (keep.has(k)) return; const w = wanted.find(x => x.light === s.light); if (w && w.importance < worst) { worst = w.importance; i = k; } });
        if (i < 0 || worst * 1.4 > e.importance) continue;
      }
      this.slots[i].light = e.light; this.slots[i].valid = false; this.slots[i].age = 1e9; keep.add(i);
    }
    for (const e of wanted) e.slot = this.slotOf(e.light);
  }
  render(scene, entries, dt) {
    const due = [], updates = dt > .0095 ? this.updates : Math.max(1, this.updates - 1); // same refresh rate per second, fewer maps per frame at high frame rates
    for (const e of entries) {
      if (e.slot < 0) continue; const s = this.slots[e.slot]; s.age++;
      const covered = s.valid && s.pos.distanceToSquared(e.pos) < 1e-4 && Math.acos(Math.min(1, s.dir.dot(e.dir))) + e.half <= s.half + .02 && s.far >= e.range * .98;
      due.push({ e, s, score: covered ? s.age * (e.light.userData.staticShadow ? .1 : 1) * (.2 + e.importance / (entries[0].importance || 1)) : 1e6 + e.importance });
    }
    due.sort((a, b) => b.score - a.score);
    let k = 0; const urgent = due.filter(d => d.score >= 1e6).length, max = Math.min(due.length, updates + (urgent > updates ? 1 : 0));
    for (; k < max; k++) {
      const { e, s } = due[k];
      s.half = Math.min(1.25, e.half * 1.12 + .1); s.pos.copy(e.pos); s.dir.copy(e.dir); s.far = e.range; s.age = 0;
      const c = s.cam; c.fov = THREE.MathUtils.radToDeg(s.half * 2); c.near = e.light.shadow?.camera?.near && e.light.shadow.camera.near !== .5 ? e.light.shadow.camera.near : .25; c.far = e.range; c.updateProjectionMatrix();
      c.position.copy(e.pos); c.up = Math.abs(e.dir.y) > .98 ? _alt : _up; c.lookAt(_t.copy(e.pos).add(e.dir)); c.updateMatrix(); c.updateMatrixWorld(true);
      this.sr.draw(scene, c, this.target, e.slot, .035); s.valid = true;
      _m.multiplyMatrices(BIAS, c.projectionMatrix).multiply(c.matrixWorldInverse);
      this.data.setMatrix(ROW.SLOT, e.slot, _m); this.data.set(ROW.SLOTP, e.slot, c.near, c.far, Math.tan(s.half), 1);
    }
    return k;
  }
  invalidate() { for (const s of this.slots) s.valid = false; }
  // ---- TSL ----
  #coord(p, slot) { const D = this.data, v = vec4(p, 1), w = dot(D.row(ROW.SLOT + 3, slot), v).toVar(); return vec3(dot(D.row(ROW.SLOT, slot), v), dot(D.row(ROW.SLOT + 1, slot), v), dot(D.row(ROW.SLOT + 2, slot), v)).div(w); }
  /** One hardware-filtered tap, for beams. */
  tap(p, slot) { const c = this.#coord(p, slot).toVar(), inside = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(c.z.lessThan(1)); return inside.select(this.node.sample(c.xy.clamp()).depth(slot).compare(c.z).oneMinus().mul(this.data.row(ROW.SLOTP, slot).w).oneMinus(), 1); }
  /** Unfiltered lookup that also works in compute shaders. */
  load(p, slot, bias = .002) { const c = this.#coord(p, slot).toVar(), inside = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(c.z.lessThan(1)); return inside.select(this.node.load(ivec2(c.xy.clamp(0, .9999).mul(this.size))).depth(slot).greaterThan(c.z.sub(bias)).select(1, 0), 1); }
  /** Soft shadow at a surface. dist = distance to the lamp, radius = lamp radius in metres, ndl = N.L, which widens the offset where light grazes. */
  soft(p, n, slot, dist, radius, noise, ndl) {
    return Fn(() => {
      const par = this.data.row(ROW.SLOTP, slot).toVar(), texel = dist.mul(par.z).mul(2 / this.size).toVar();
      const c = this.#coord(p.add(n.mul(texel.mul(ndl.abs().oneMinus().mul(3.5).add(1)).add(.004))), slot).toVar(), phi = noise.mul(6.2832), out = float(1).toVar();
      If(c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(c.z.lessThan(1)), () => {
        const z = c.z.sub(texel.mul(.6).mul(par.x).div(dist.mul(dist)).min(.002)).toVar(), lin = (d) => par.x.mul(par.y).div(par.y.sub(d.mul(par.y.sub(par.x))));
        const r = float(1.5 / this.size).toVar();
        if (this.blockers > 0) {
          const search = radius.div(dist.mul(par.z)).clamp(2 / this.size, .06).toVar(), sum = float(0).toVar(), cnt = float(0).toVar();
          Loop(this.blockers, ({ i }) => {
            const q = c.xy.add(vogelDiskSample(i, int(this.blockers), phi).mul(search)).clamp(0, .9999), d = this.node.load(ivec2(q.mul(this.size))).depth(slot).toVar();
            If(d.lessThan(z), () => { sum.addAssign(lin(d)); cnt.addAssign(1); });
          });
          If(cnt.lessThan(.5), () => { r.assign(0); }).ElseIf(cnt.greaterThan(this.blockers - .5), () => { r.assign(0); out.assign(par.w.oneMinus()); }).Else(() => { const b = sum.div(cnt), zr = lin(c.z); r.assign(radius.mul(zr.sub(b).max(0)).div(b.max(.05)).div(zr.mul(par.z)).mul(.5).clamp(1.2 / this.size, .05)); });
        } else r.assign(radius.mul(.35).div(dist.mul(par.z)).clamp(1.6 / this.size, .012));
        If(r.greaterThan(0), () => {
          const s = float(0).toVar();
          Loop(this.taps, ({ i }) => { s.addAssign(this.node.sample(c.xy.add(vogelDiskSample(i, int(this.taps), phi).mul(r))).depth(slot).compare(z)); });
          out.assign(s.div(this.taps).oneMinus().mul(par.w).oneMinus());
        });
      });
      return out;
    })();
  }
  dispose() { this.target.dispose(); }
}

export class SunShadows {
  constructor(sr, data, tier) {
    this.sr = sr; this.data = data; this.n = tier.cascades; this.size = tier.cascadeSize; this.taps = tier.sunTaps; this.blockers = tier.sunBlockers;
    this.target = sr.depthArray('sun cascades', this.size, this.n); this.node = texture(this.target.depthTexture);
    this.cams = Array.from({ length: this.n }, () => { const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 100); c.coordinateSystem = sr.renderer.coordinateSystem; c.matrixAutoUpdate = false; return c; });
    this.frame = 0; this.distance = 120; this.margin = 90; this.tan = uniform(.006).setGroup(renderGroup); this.valid = false; this._dir = new V3();
  }
  /** dir points from the scene to the sun. */
  render(scene, camera, dir, { distance = this.distance, margin = this.margin, dt = 1 } = {}) {
    const f = this.frame++, near = Math.max(camera.near, .1), tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), tanX = tanY * camera.aspect, k2 = tanX * tanX + tanY * tanY;
    const force = !this.valid || this._dir.dot(dir) < .99999; if (force) this._dir.copy(dir);
    _look.lookAt(dir, _t.set(0, 0, 0), Math.abs(dir.y) > .99 ? _alt : _up); _q.setFromRotationMatrix(_look); _qi.copy(_q).invert();
    let a = near, drawn = 0; const lazy = dt < .0125 ? 1 : 0; // above 80 pictures a second the nearest cascade waits one, and the others one more
    for (let i = 0; i < this.n; i++) {
      const t = (i + 1) / this.n, b = .78 * near * Math.pow(distance / near, t) * (i === this.n - 1 ? 1 / .78 : 1) + .22 * distance * t * (i === this.n - 1 ? 0 : 1);
      if (force || f % (i + 1 + lazy) === (i ? 1 : 0) || f < this.n) {
        // bounding sphere of the frustum slice: rotation invariant, so texel snapping kills shimmer
        const zc = Math.min(b, (a + b) / 2 * (1 + k2)), r = Math.ceil(Math.hypot(b - zc, b * Math.sqrt(k2)) * (i ? 1.12 : 1.02) * 16) / 16, texel = 2 * r / this.size;
        camera.getWorldDirection(_t); _c.setFromMatrixPosition(camera.matrixWorld).addScaledVector(_t, zc).applyQuaternion(_qi);
        _c.x = Math.round(_c.x / texel) * texel; _c.y = Math.round(_c.y / texel) * texel; _c.applyQuaternion(_q).addScaledVector(dir, margin);
        const cam = this.cams[i]; cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0; cam.far = margin + r + 60; cam.updateProjectionMatrix(); cam.position.copy(_c); cam.quaternion.copy(_q); cam.updateMatrix(); cam.updateMatrixWorld(true);
        this.sr.draw(scene, cam, this.target, i, texel * 1.5); drawn++;
        _m.multiplyMatrices(BIAS, cam.projectionMatrix).multiply(cam.matrixWorldInverse); this.data.setMatrix(ROW.SUN, i, _m, 3); this.data.set(ROW.SUNP, i, texel, cam.far, 2 * r, 1);
      }
      a = b;
    }
    this.valid = true; return drawn;
  }
  // ---- TSL ----
  #pick(p, n, noise) {
    const c = int(-1).toVar(), q = vec3(0).toVar(), par = vec4(0).toVar(), v = vec4(0).toVar();
    Loop({ start: int(0), end: int(this.n), type: 'int', condition: '<' }, ({ i }) => {
      const pr = this.data.row(ROW.SUNP, i).toVar(); v.assign(vec4(n ? p.add(n.mul(pr.x.mul(1.8))) : p, 1));
      const s = vec3(dot(this.data.row(ROW.SUN, i), v), dot(this.data.row(ROW.SUN + 1, i), v), dot(this.data.row(ROW.SUN + 2, i), v)).toVar();
      If(max(abs(s.x.sub(.5)), abs(s.y.sub(.5))).lessThan(float(.49).sub(noise ? noise.mul(.05) : 0)).and(s.z.lessThan(1)).and(s.z.greaterThan(0)), () => { c.assign(i); q.assign(s); par.assign(pr); Break(); });
    });
    return { c, q, par };
  }
  tap(p) { return Fn(() => { const { c, q } = this.#pick(p); const o = float(1).toVar(); If(c.greaterThanEqual(0), () => { o.assign(this.node.sample(q.xy).depth(c).compare(q.z.sub(.0004))); }); return o; })(); }
  load(p) { return Fn(() => { const { c, q } = this.#pick(p); const o = float(1).toVar(); If(c.greaterThanEqual(0), () => { o.assign(this.node.load(ivec2(q.xy.mul(this.size))).depth(c).greaterThan(q.z.sub(.002)).select(1, 0)); }); return o; })(); }
  soft(p, n, noise) {
    return Fn(() => {
      const { c, q, par } = this.#pick(p, n, noise), out = float(1).toVar(), phi = noise.mul(6.2832), px = 1 / this.size;
      If(c.greaterThanEqual(0), () => {
        const z = q.z.sub(par.x.mul(.9).div(par.y)).toVar(), r = float(1.6 * px).toVar();
        if (this.blockers > 0) {
          const search = this.tan.mul(12).div(par.z).clamp(2.5 * px, .04).toVar(), sum = float(0).toVar(), cnt = float(0).toVar();
          Loop(this.blockers, ({ i }) => {
            const s = q.xy.add(vogelDiskSample(i, int(this.blockers), phi).mul(search)).clamp(0, .9999), d = this.node.load(ivec2(s.mul(this.size))).depth(c).toVar();
            If(d.lessThan(z), () => { sum.addAssign(d); cnt.addAssign(1); });
          });
          If(cnt.lessThan(.5), () => { r.assign(0); }).ElseIf(cnt.greaterThan(this.blockers - .5), () => { r.assign(0); out.assign(0); }).Else(() => { r.assign(q.z.sub(sum.div(cnt)).max(0).mul(par.y).mul(this.tan).div(par.z).clamp(1.3 * px, .04)); });
        }
        If(r.greaterThan(0), () => { const s = float(0).toVar(); Loop(this.taps, ({ i }) => { s.addAssign(this.node.sample(q.xy.add(vogelDiskSample(i, int(this.taps), phi).mul(r))).depth(c).compare(z)); }); out.assign(s.div(this.taps)); });
      });
      return out;
    })();
  }
  dispose() { this.target.dispose(); }
}
