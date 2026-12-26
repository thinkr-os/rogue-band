import * as THREE from 'three/webgpu';
import { Fn, If, Loop, uniform, renderGroup, texture, int, uint, ivec2, uvec2, vec2, vec3, float, dot, cross, smoothstep, countTrailingZeros, screenCoordinate } from 'three/tsl';
import { Pass, goboAtlas } from './common.js';
/**
 * Rows: POS xyz range | COLOR candela rgb, lamp radius | DIR xyz, cos outer | CONE 1/(cos inner - cos outer), 1 = spot, shadow slot or -1, gobo |
 * RIGHT xyz, gobo | BEAM gain, gobo scale, tan(half), length | SLOT world>shadow matrix rows | SLOTP near, far, tan(half), fade |
 * SUN cascade matrix rows | SUNP texel, depth range, width | EXTRA bounce gain, visibility bit | EMIT rgb.
 *
 * Every rig light, shadow matrix and cascade lives in one small float texture. Forward materials, the beam pass, the GI injection and the
 * light grid all read it, so moving, recolouring or re-prioritising lights never touches a pipeline or a bind group.
 *
 * columns = light index (rows 0-5), shadow slot (rows 6-10) or cascade (rows 11-14), row 16 = live emissive colours for GI
 */
export const MAX_LIGHTS = 64, ROWS = 17, GRID = [48, 12, 48];
export const ROW = { POS: 0, COLOR: 1, DIR: 2, CONE: 3, RIGHT: 4, BEAM: 5, SLOT: 6, SLOTP: 10, SUN: 11, SUNP: 14, EXTRA: 15, EMIT: 16 };
export class LightData {
  constructor() {
    this.data = new Float32Array(MAX_LIGHTS * ROWS * 4);
    const t = this.texture = new THREE.DataTexture(this.data, MAX_LIGHTS, ROWS, THREE.RGBAFormat, THREE.FloatType); t.name = 'light data'; t.engineManaged = true; t.needsUpdate = true;
    this.node = texture(t); this.gobos = goboAtlas(); this.goboNode = texture(this.gobos);
    const u = (v, ty) => uniform(v, ty).setGroup(renderGroup);
    this.count = u(0, 'int'); this.gridMin = u(new THREE.Vector3(-1, -1, -1)); this.cell = u(new THREE.Vector3(1, 1, 1));
    const g = this.gridTarget = new THREE.RenderTarget(GRID[0] * GRID[1], GRID[2], { type: THREE.UnsignedIntType, format: THREE.RGIntegerFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    g.texture.name = 'light grid'; this.gridNode = texture(g.texture); this.gridPass = new Pass('light grid', this.#gridNode());
  }
  set(row, col, x, y, z, w) { const i = (row * MAX_LIGHTS + col) * 4, d = this.data; d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = w; }
  /** Stores a matrix as rows so the shader needs dot products only. */
  setMatrix(row, col, m, rows = 4) { const e = m.elements; for (let r = 0; r < rows; r++) this.set(row + r, col, e[r], e[r + 4], e[r + 8], e[r + 12]); }
  upload(renderer) { this.texture.needsUpdate = true; renderer.initTexture(this.texture); }
  setGrid(box) { const s = box.getSize(this._s ??= new THREE.Vector3()); this.gridMin.value.copy(box.min); this.cell.value.set(s.x / GRID[0], s.y / GRID[1], s.z / GRID[2]).clampScalar(.05, 1e4); }
  renderGrid(renderer) { this.gridPass.render(renderer, this.gridTarget, 0, 0, false); } // no clear: WebGL cannot clear an integer target with floats

  // ---- TSL ----
  row(r, i) { return this.node.load(ivec2(int(i), int(r))); }
  /** World position -> bitmask of the lights that can reach it. */
  mask(p) {
    const c = p.sub(this.gridMin).div(this.cell).floor().toVar(), lim = vec3(...GRID);
    const ok = c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.z.greaterThanEqual(0)).and(c.x.lessThan(lim.x)).and(c.y.lessThan(lim.y)).and(c.z.lessThan(lim.z));
    const q = c.clamp(vec3(0), lim.sub(1));
    return ok.select(this.gridNode.load(ivec2(int(q.x.add(q.y.mul(GRID[0]))), int(q.z))).xy, uvec2(0));
  }
  /** Runs body(index) for every set bit. Call inside an Fn. One flat loop: ANGLE's D3D compiler shades lights twice with a nested one. */
  forEach(mask, body) {
    const m = uvec2(mask).toVar(), bits = m.x.toVar(), hi = m.y.toVar(), base = int(0).toVar();
    Loop(bits.bitOr(hi).notEqual(uint(0)), () => {
      If(bits.equal(uint(0)), () => { bits.assign(hi); hi.assign(uint(0)); base.assign(32); });
      const idx = int(countTrailingZeros(bits)).add(base).toVar(); bits.assign(bits.bitAnd(bits.sub(uint(1)))); body(idx);
    });
  }
  /** Direction, distance and unshadowed attenuation of light i at p. `att` already contains 1/d², range window, cone and gobo. */
  eval(i, p, { gobo = true } = {}) {
    const pos = this.row(ROW.POS, i).toVar(), dir = this.row(ROW.DIR, i).toVar(), cone = this.row(ROW.CONE, i).toVar();
    const v = pos.xyz.sub(p).toVar(), d2 = dot(v, v).max(1e-4).toVar(), d = d2.sqrt().toVar(), L = v.div(d).toVar();
    const win = d2.div(pos.w.mul(pos.w)).pow2().oneMinus().clamp().pow2();
    const s = smoothstep(0, 1, dot(L.negate(), dir.xyz).sub(dir.w).mul(cone.x));
    const att = win.div(d2.max(.01)).mul(cone.y.greaterThan(.5).select(s, 1)).toVar();
    if (gobo) If(att.greaterThan(0).and(cone.w.greaterThan(.5)), () => { att.mulAssign(this.gobo(i, L.negate(), dir.xyz)); });
    return { pos, dir, cone, L, d, att };
  }
  /** Gobo transmission along `ray` (unit, away from the lamp). */
  gobo(i, ray, axis) {
    const rt = this.row(ROW.RIGHT, i).toVar(), bm = this.row(ROW.BEAM, i).toVar(), up = cross(axis, rt.xyz);
    const k = dot(ray, axis).max(.01).mul(bm.z), q = vec2(dot(ray, rt.xyz), dot(ray, up)).div(k).mul(bm.y).mul(.5).add(.5).clamp(.01, .99);
    return this.goboNode.sample(vec2(q.x.add(rt.w).div(8), q.y)).level(0).r;
  }
  #gridNode() {
    return Fn(() => {
      const px = ivec2(screenCoordinate.xy.floor()).toVar(), c = vec3(float(px.x.mod(GRID[0])), float(px.x.div(GRID[0])), float(px.y)).toVar();
      const center = this.gridMin.add(c.add(.5).mul(this.cell)).toVar(), r = this.cell.length().mul(.5).toVar(), m = uvec2(0).toVar();
      Loop({ start: int(0), end: this.count, type: 'int', condition: '<' }, ({ i }) => {
        const pos = this.row(ROW.POS, i).toVar(), dir = this.row(ROW.DIR, i).toVar(), cone = this.row(ROW.CONE, i).toVar();
        const v = center.sub(pos.xyz).toVar(), d2 = dot(v, v).toVar(), v1 = dot(v, dir.xyz).toVar(), reach = pos.w.add(r);
        const closest = dir.w.mul(d2.sub(v1.mul(v1)).max(0).sqrt()).sub(v1.mul(dir.w.mul(dir.w).oneMinus().max(0).sqrt()));
        const inCone = closest.lessThanEqual(r).and(v1.greaterThanEqual(r.negate())).and(v1.lessThanEqual(reach));
        If(d2.lessThan(reach.mul(reach)).and(cone.y.lessThan(.5).or(inCone)), () => {
          If(i.lessThan(32), () => { m.x.assign(m.x.bitOr(uint(1).shiftLeft(uint(i)))); }).Else(() => { m.y.assign(m.y.bitOr(uint(1).shiftLeft(uint(i.sub(32))))); });
        });
      });
      return m;
    })();
  }
  dispose() { this.texture.dispose(); this.gobos.dispose(); this.gridTarget.dispose(); this.gridPass.dispose(); }
}
