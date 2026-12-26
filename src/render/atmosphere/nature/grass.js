// Real blades, no cards. The ground is cut into 3 m patches; every patch of a level of detail is one instance of the same merged clump of blades,
// culled on the CPU, so WebGPU and WebGL2 take the same path. Blades are ordered: coarser levels draw a prefix of the same list with fewer
// vertices, and distance thins the list continuously while the survivors widen, so no level ever pops.
import * as THREE from 'three/webgpu';
import { Fn, atan, attribute, cameraPosition, cos, cross, dot, float, floor, fract, length, max, mix, normalize, positionGeometry, positionPrevious, positionWorld, pow, select, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { rng } from '../../../core/rng.js';
import { Pass, target } from '../pass.js';
import { SKY, tileTexture, WEATHER, WIND, windAt } from '../shared.js';
import { FoliageMaterial } from './foliage.js';

const S = 3, START = [0, 7, 12, 22, 45], SEGS = [4, 3, 2, 1, 1], BLOCK = 8, NEAR = 5, FALL = 1.8;
const keepAt = d => Math.min(1, Math.pow(NEAR / Math.max(d, NEAR), FALL));

/** Ground a plant can ask about in a shader: height, how much grows there, and the slope. */
export function bakeField({ bounds, height, mask, size = 512 }) {
  const [x0, z0, x1, z1] = bounds, h = new Float32Array(size * size), d = new Uint16Array(size * size * 4), H = THREE.DataUtils.toHalfFloat, sx = (x1 - x0) / size, sz = (z1 - z0) / size; let i = 0;
  const grow = new Float32Array(size * size); for (let j = 0; j < size; j++) for (let k = 0; k < size; k++) { const x = x0 + (k + .5) * sx, z = z0 + (j + .5) * sz; h[i] = height(x, z); grow[i++] = mask(x, z); }   // both of one spot in turn: the ground remembers where it was asked last
  for (let j = 0; j < size; j++) for (let k = 0; k < size; k++) { const q = j * size + k, a = h[j * size + Math.min(size - 1, k + 1)] - h[j * size + Math.max(0, k - 1)], b = h[Math.min(size - 1, j + 1) * size + k] - h[Math.max(0, j - 1) * size + k], dx = -a / (2 * sx), dz = -b / (2 * sz), l = Math.hypot(dx, 1, dz); d[q * 4] = H(h[q]); d[q * 4 + 1] = H(grow[q]); d[q * 4 + 2] = H(dx / l); d[q * 4 + 3] = H(dz / l); }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.name = 'Grass / field'; t.needsUpdate = true;
  return { texture: t, rect: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)), bounds, height, mask };
}

/** Merged clump: position = (side, t, part), blade = (x, z, random, order). */
function clump(count, total, segs, seed) {
  const r = rng(seed), per = segs * 2 + 1, pos = new Float32Array(count * per * 3), bl = new Float32Array(count * per * 4), ix = []; let v = 0;
  for (let i = 0; i < count; i++) {
    const g = i * .754877666, h = i * .569840291, x = (g % 1 + r() * .035) % 1, z = (h % 1 + r() * .035) % 1, q = r(), o = (i + .5) / total, b = v;   // R2 sequence: every prefix is evenly spread
    for (let k = 0; k <= segs; k++) for (const s of k === segs ? [0] : [-1, 1]) { pos.set([s, k / segs, 0], v * 3); bl.set([x, z, q, o], v * 4); v++; }
    for (let k = 0; k < segs; k++) { const a = b + k * 2; if (k === segs - 1) ix.push(a, a + 1, a + 2); else ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  return make(pos, bl, ix);
}
/** Flowers: a stem and a head. part: 0 stem, 1 petal, 2 heart. */
function posy(count, seed) {
  const r = rng(seed), pos = [], bl = [], ix = [];
  for (let i = 0; i < count; i++) {
    const w = [r(), r(), r(), (i + .5) / count], add = (a, b, c) => { pos.push(a, b, c); bl.push(...w); return pos.length / 3 - 1; };
    const a = add(-1, 0, 0), b = add(1, 0, 0), c = add(0, 1, 0); ix.push(a, b, c);
    const n = 7, hub = add(0, 0, 1); let prev = -1; for (let k = 0; k <= n; k++) { const t = k / n * 6.28318, p = add(Math.cos(t), Math.sin(t), 1); if (k) ix.push(hub, prev, p); prev = p; }
    const h2 = add(0, 0, 2); prev = -1; for (let k = 0; k <= 5; k++) { const t = k / 5 * 6.28318, p = add(Math.cos(t) * .34, Math.sin(t) * .34, 2); if (k) ix.push(h2, prev, p); prev = p; }
  }
  return make(new Float32Array(pos), new Float32Array(bl), ix);
}
function make(pos, bl, ix) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('blade', new THREE.BufferAttribute(bl, 4)); g.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; }

export class Grass {
  /**
   * bounds [minX, minZ, maxX, maxZ]; height(x, z) metres; mask(x, z) 0..1 how tall it may grow; color: TSL (xz) => ground colour;
   * tall: metres; density: blades per square metre underfoot; reach: metres; flowers 0..1.
   */
  constructor(atm, { bounds = [-90, -40, 90, 120], height = () => 0, mask = () => 1, color, tall = .42, density = 380, reach = 135, flowers = .5, size = 512 } = {}) {
    this.atm = atm; this.tall = tall; this.reach = reach; const q = atm.tier.grass, n0 = Math.round(S * S * density * q); this.group = new THREE.Group(); this.group.name = 'Grass';
    this.field = bakeField({ bounds, height, mask, size }); this.eye = uniform(new THREE.Vector3()); this.pixel = uniform(.001); this.height = uniform(tall); this.far = uniform(reach); this.wide = 1 / Math.sqrt(q);
    // the colour of the turf and the shape of its tussocks, drawn once so blades need a single lookup
    this.tint = target(1024, 1024, { name: 'Grass / tint', mips: true }); this.paint = new Pass('grass tint', Fn(() => { const xz = vec2(bounds[0], bounds[1]).add(uv().flipY().mul(vec2(bounds[2] - bounds[0], bounds[3] - bounds[1]))).toVar(), T = tileTexture(); return vec4(color(xz), smoothstep(.3, .72, texture(T, xz.div(13)).b.mul(.55).add(texture(T, xz.div(5.3)).g.mul(.45)))); })()); this.paint.render(atm.renderer, this.tint);
    this.f = { field: texture(this.field.texture), tint: texture(this.tint.texture), rect: uniform(this.field.rect) };
    this.levels = START.map((d, i) => { const n = Math.max(8, Math.ceil(n0 * keepAt(d))); return this.#mesh(clump(n, n0, SEGS[i], 5), this.#blades(i), i, 1800); });
    if (flowers > 0 && q > .2) { this.flowers = this.#mesh(posy(Math.round(60 * flowers * Math.min(1, q + .3)), 23), this.#blossom(), 6, 260); this.bloom = 34; }
    this.all = this.flowers ? [...this.levels, this.flowers] : this.levels; this.#cells();
  }
  #mesh(g, material, order, max) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('plot', a); g.instanceCount = 0;
    const m = new THREE.Mesh(g, material); m.name = 'Grass ' + order; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.renderOrder = -10 + order; m.userData.noGI = m.userData.fx = true; this.group.add(m); return { mesh: m, patch: a, max, n: 0 };
  }
  /** Cells that grow anything, in blocks for culling. */
  #cells() {
    const [x0, z0, x1, z1] = this.field.bounds, r = rng(9); this.blocks = []; const step = S * BLOCK;
    for (let bz = z0; bz < z1; bz += step) for (let bx = x0; bx < x1; bx += step) {
      const c = []; let y = 0; for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) { const x = bx + i * S, z = bz + j * S; if (x >= x1 || z >= z1) continue; let any = 0; for (const [a, b] of [[.1, .1], [.9, .1], [.5, .5], [.1, .9], [.9, .9]]) any = Math.max(any, this.field.mask(x + a * S, z + b * S)); if (any > .03) { const h = this.field.height(x + S / 2, z + S / 2); c.push(x, z, h, r()); y += h; } }
      if (c.length) this.blocks.push({ x: bx + step / 2, z: bz + step / 2, y: y / (c.length / 4), c: new Float32Array(c) });
    }
  }

  /** Where the blade is rooted and how the wind bends it. Shared by blades and flowers. */
  #root() {
    const b = attribute('blade', 'vec4'), p = attribute('plot', 'vec4'), flip = vec2(floor(p.w.mul(4)).mod(2), floor(p.w.mul(2))), l = mix(b.xy, b.xy.oneMinus(), flip), xz = p.xy.add(l.mul(S)).toVar(), rnd = fract(b.z.add(p.w.mul(7.31))).toVar();
    const q = xz.sub(this.f.rect.xy).mul(this.f.rect.zw), fld = this.f.field.sample(q).level(0).toVar(), tint = this.f.tint.sample(q).level(0).toVar(), dist = length(vec3(xz.x, fld.x, xz.y).sub(this.eye)).toVar();
    return { order: b.w, xz, rnd, rnd2: fract(rnd.mul(37.7)), rnd3: fract(rnd.mul(173.3)), fld, tint, dist };
  }
  /** Bend as a vector in radians: resting lean, wind and flutter, limited so nothing lies through the ground. */
  static bend = (r, tall, prev) => {
    const w = windAt(r.xz, prev).toVar(), t = prev ? WEATHER.prevTime : WEATHER.time, speed = length(w.xy).toVar(), a = r.rnd.mul(6.2832), rest = vec2(cos(a), sin(a)).mul(r.rnd2.mul(.5).add(.22)).add(WIND.dir.mul(.12));
    const phase = t.mul(r.rnd2.mul(5).add(5.5)).add(r.rnd3.mul(6.2832)).sub(dot(r.xz, WIND.dir).mul(1.1)), shake = sin(phase).mul(speed.mul(.011).add(.012)), sway = sin(phase.mul(.61).add(1.7)).mul(speed.mul(.009));
    const v = rest.add(w.xy.mul(.075).mul(tall.mul(.8).add(.6))).add(w.xy.div(speed.add(.2)).mul(shake)).add(vec2(w.y.negate(), w.x).div(speed.add(.2)).mul(sway)).toVar(), A = length(v).toVar();
    return vec4(v.div(max(A, 1e-3)), float(1.46).mul(A.div(A.add(.95)).mul(1.35)).min(1.5).max(.02), w.z);
  };

  #blades(level) {
    const col = varying(vec4(0), 'v_grass'), info = varying(vec4(0), 'v_grassInfo'), nrm = varying(vec3(0), 'v_grassN');
    const position = Fn(() => {
      const r = this.#root(), side = positionGeometry.x, t = positionGeometry.y, keep = pow(float(NEAR).div(max(r.dist, NEAR)), FALL).toVar(), alive = smoothstep(keep, keep.mul(.72), r.order);
      const h = this.height.mul(r.rnd.mul(.62).add(.55)).mul(r.tint.w.mul(.75).add(.5)).mul(r.fld.y).mul(alive).mul(smoothstep(this.far, this.far.mul(.72), r.dist)).mul(WEATHER.snow.mul(-.72).add(1)).toVar();
      const wide = max(float(.0034).mul(this.wide).div(pow(keep, .55)).mul(r.rnd3.mul(.6).add(.7)), r.dist.mul(this.pixel).mul(.62)).mul(smoothstep(0, .06, h)), hw = wide.mul(pow(t, 1.7).oneMinus()).toVar();
      const at = prev => {
        const b = Grass.bend(r, h.div(this.height), prev).toVar(), th = b.z.mul(t).toVar(), hor = h.mul(cos(th).oneMinus()).div(b.z), ver = h.mul(sin(th)).div(b.z), T = vec3(b.x.mul(sin(th)), cos(th), b.y.mul(sin(th))).toVar();
        const f = r.rnd2.mul(6.2832), s0 = vec3(cos(f), 0, sin(f)), s = normalize(s0.sub(T.mul(dot(s0, T)))).toVar(), p = vec3(r.xz.x.add(b.x.mul(hor)), r.fld.x.add(ver).sub(.015), r.xz.y.add(b.y.mul(hor))).add(s.mul(side.mul(hw)));
        return { p, T, s, gust: b.w };
      };
      const now = at(false); positionPrevious.assign(level < 3 ? at(true).p : now.p);
      // rounded across, softened toward the ground's own normal with distance so far grass shades like a field and not like glitter
      const n = normalize(cross(now.s, now.T).add(now.s.mul(side.mul(.55))));
      nrm.assign(n); info.assign(vec4(t, r.rnd3, now.gust, smoothstep(6, 60, r.dist))); col.assign(vec4(r.tint.rgb, r.rnd));
      return now.p;
    })();
    const t = info.x, wet = WEATHER.wetness, dry = smoothstep(.72, .95, info.y).toVar();
    const base = mix(col.rgb, vec3(.24, .19, .085), dry.mul(.6)).mul(col.w.mul(.5).add(.78)).toVar(), lit = base.mul(mix(mix(float(.42), float(.86), info.w), mix(float(1.45), float(1.12), info.w), t)).mul(mix(1, .62, wet)).add(vec3(.05, .055, .02).mul(smoothstep(.6, 1, t)).mul(info.z.min(1)));
    const frost = WEATHER.snow.mul(smoothstep(mix(float(.2), float(-.4), WEATHER.snow), .7, t.add(info.y.sub(.5).mul(.5)))).mul(.92), color = mix(lit, vec3(.8, .84, .9), frost);
    const N = normalize(mix(vec3(nrm).mul(select(dot(nrm, cameraPosition.sub(positionWorld)).greaterThan(0), 1, -1)), vec3(0, 1, 0), info.w.mul(.4).add(.35)));
    const m = new FoliageMaterial({ name: 'Grass blades', position, color, normal: N, flip: false, through: base.mul(vec3(2.1, 1.9, .5)).mul(t.mul(.8).add(.2)).mul(frost.mul(-.7).add(1)), roughness: mix(float(.56), float(.3), wet), ao: mix(t.mul(.55).add(.45), float(1), max(info.w.mul(.7), WEATHER.snow.mul(.8))) });
    m.emissiveNode = m.throughNode.mul(SKY.ambient).mul(t.mul(.3));   // sky light that comes through from behind
    return m;
  }

  #blossom() {
    const info = varying(vec4(0), 'v_bloom'), nrm = varying(vec3(0), 'v_bloomN'), tint = varying(vec3(0), 'v_bloomTint');
    const position = Fn(() => {
      const r = this.#root(), part = positionGeometry.z, T = tileTexture(), drift = texture(T, r.xz.div(31)).level(0).toVar(), here = smoothstep(.5, .62, texture(T, r.xz.div(19).add(.31)).level(0).g.add(r.rnd3.mul(.1))), kind = drift.b.add(r.rnd2.mul(.22)).toVar();
      const live = here.mul(smoothstep(.3, .6, r.fld.y)).mul(smoothstep(34, 26, r.dist)).mul(WEATHER.snow.mul(3).oneMinus().clamp()).toVar(), h = this.height.mul(r.rnd.mul(.35).add(.85)).mul(r.tint.w.mul(.4).add(.72)).mul(live).toVar();
      const b = Grass.bend(r, h.div(this.height).mul(.6), false).toVar(), at = (b, t) => { const th = b.z.mul(t); return vec3(r.xz.x.add(b.x.mul(h).mul(cos(th).oneMinus()).div(b.z)), r.fld.x.add(h.mul(sin(th)).div(b.z)), r.xz.y.add(b.y.mul(h).mul(cos(th).oneMinus()).div(b.z))); };
      const thrift = smoothstep(.5, .47, kind), size = mix(float(.021), float(.017), thrift).mul(r.rnd3.mul(.5).add(.8)).mul(live), dirT = normalize(vec3(b.x.mul(sin(b.z)).mul(.8), cos(b.z).add(.35), b.y.mul(sin(b.z)).mul(.8))).toVar();
      const X = normalize(cross(dirT, vec3(.31, .2, .93))).toVar(), Y = cross(X, dirT), head = X.mul(positionGeometry.x).add(Y.mul(positionGeometry.y)).mul(size).add(dirT.mul(part.sub(1).mul(.003).add(float(.004).mul(length(positionGeometry.xy)).mul(select(part.lessThan(1.5), 1, 0)))));
      const stem = at(b, positionGeometry.y).add(X.mul(positionGeometry.x.mul(max(.0011, r.dist.mul(this.pixel).mul(.4))))), p = select(part.lessThan(.5), stem, at(b, 1).add(head)).toVar();
      const bp = Grass.bend(r, h.div(this.height).mul(.6), true).toVar(); positionPrevious.assign(select(part.lessThan(.5), at(bp, positionGeometry.y), at(bp, 1)).add(p.sub(select(part.lessThan(.5), at(b, positionGeometry.y), at(b, 1)))));
      nrm.assign(select(part.lessThan(.5), vec3(b.x, .3, b.y), dirT)); info.assign(vec4(part, positionGeometry.xy, r.rnd3));
      const pink = vec3(.78, .2, .42), white = vec3(.82, .82, .78), gold = vec3(.86, .56, .02); tint.assign(mix(mix(gold, white, smoothstep(.55, .57, kind)), pink, thrift)); return p;
    })();
    const rim = length(info.yz), notch = cos(atan(info.z, info.y).mul(9).add(info.w.mul(6))).mul(.5).add(.5), petal = mix(tint.mul(.6), tint, smoothstep(.1, .7, rim)).mul(mix(1, smoothstep(.0, .55, notch).mul(.75).add(.25), smoothstep(.35, .7, rim))), color = select(info.x.lessThan(.5), vec3(.07, .11, .03), select(info.x.lessThan(1.5), petal, vec3(.72, .42, .03)));
    return new FoliageMaterial({ name: 'Wildflowers', position, color, normal: normalize(nrm.add(vec3(0, .35, 0))), through: color.mul(.7), roughness: float(.62) });
  }

  update(show, dt, camera) {
    if (!camera) return; const w = camera.matrixWorld.elements, o = this.seen; const e = this.eye.value.setFromMatrixPosition(camera.matrixWorld), H = this.atm.engine.stats?.height || innerHeight; this.pixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / H; camera.updateMatrixWorld?.();
    // The same plots do until the camera has moved a hand's breadth or turned a degree; the margins below cover that much.
    if (o && o.fov === camera.fov && o.aspect === camera.aspect && Math.hypot(w[12] - o.x, w[13] - o.y, w[14] - o.z) < .3 && w[8] * o.a + w[9] * o.b + w[10] * o.c > .99985 && w[4] * o.d + w[5] * o.e + w[6] * o.f > .99985) return; const q = this.seen ||= {}; q.fov = camera.fov; q.aspect = camera.aspect; q.x = w[12]; q.y = w[13]; q.z = w[14]; q.a = w[8]; q.b = w[9]; q.c = w[10]; q.d = w[4]; q.e = w[5]; q.f = w[6];
    _m.multiplyMatrices(camera.projectionMatrix, _i.copy(camera.matrixWorld).invert()); _f.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth); for (const l of this.levels) l.n = 0; if (this.flowers) this.flowers.n = 0;
    const R = this.reach, hb = S * BLOCK * .72, P = _f.planes;
    for (const b of this.blocks) {
      const dx = b.x - e.x, dz = b.z - e.z, d = Math.hypot(dx, dz); if (d - hb > R) continue; _s.center.set(b.x, b.y, b.z); _s.radius = hb + 5; if (!_f.intersectsSphere(_s)) continue; const c = b.c, far = d * .018;
      for (let i = 0; i < c.length; i += 4) {
        const x = c[i] + S / 2, z = c[i + 1] + S / 2, y = c[i + 2]; let out = false; for (let k = 0; k < 4; k++) { const n = P[k].normal; if (n.x * x + n.y * y + n.z * z + P[k].constant < -(3.1 + far)) { out = true; break; } } if (out) continue;
        const D = Math.max(0, Math.hypot(x - e.x, y - e.y, z - e.z) - S * .75 - .3); if (D > R) continue; let l = 4; while (l > 0 && D < START[l]) l--; const L = this.levels[l]; if (L.n < L.max) put(L, c, i); const F = this.flowers; if (F && D < this.bloom && F.n < F.max) put(F, c, i);
      }
    }
    for (const l of this.all) { l.mesh.geometry.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) { l.patch.clearUpdateRanges(); l.patch.addUpdateRange(0, l.n * 4); l.patch.needsUpdate = true; } }
  }
  get stats() { return this.levels.map(l => l.n * l.mesh.geometry.attributes.position.count); }
  dispose() { for (const l of this.all) { l.mesh.geometry.dispose(); l.mesh.material.dispose(); } this.field.texture.dispose(); this.tint.dispose(); this.paint.dispose(); }
}
const put = (l, c, i) => { const a = l.patch.array, k = l.n++ * 4; a[k] = c[i]; a[k + 1] = c[i + 1]; a[k + 3] = c[i + 3]; };
const _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere();
