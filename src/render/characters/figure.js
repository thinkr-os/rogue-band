// A finished character in the scene: skinned mesh, animated skeleton, glow, visor display, chimney smoke.
import * as THREE from 'three/webgpu';
import { uniform, vec2, vec3, float, sin, abs, floor, fract, mix, saturate, smoothstep, step, instancedBufferAttribute, positionGeometry, cameraProjectionMatrix, cameraViewMatrix, modelWorldMatrix, vec4, uv, time as tslTime, mx_noise_float } from 'three/tsl';
import { run } from './build/pool.js';
import { figureMaterial, figureGeometry, loadDetail } from './material.js';
import { Body, RigSkeleton } from './anim/skeleton.js';
import { JI, HALVES } from './build/rig.js';
import { qrot } from './anim/quat.js';
import { dyed, sheened } from './build/dye.js';
import { patternFor } from './pattern.js';
import { DYES, fullWear, shapeKey } from './wardrobe/index.js';

const DETAIL = { ultra: 1, high: 1.12, medium: 1.45, low: 2 }, cache = new Map();
/** So many different figures are kept; the one nobody has asked for the longest goes first. Two bands and a good look round the wardrobe. */
const KEEP = 14;
const keyOf = (id, tier, wear) => `${id}:${DETAIL[tier] || 1}:${shapeKey(id, wear)}`, done = new WeakMap();
/** The figure if it is finished and still kept, at once; else null. Nothing is started. */
export const characterReady = (id, tier = 'high', wear = null) => done.get(cache.get(keyOf(id, tier, wear))) || null;
/** Sculpted once per character, tier and cut of the clothes, then shared by every scene. Colours and patterns are put on by the Figure. */
export function characterData(id, tier = 'high', wear = null) {
  const detail = DETAIL[tier] || 1, k = keyOf(id, tier, wear); let p = cache.get(k); if (p) cache.delete(k); else { p = Promise.all([run('character', id, { detail, wear }), loadDetail()]).then(([d]) => d); p.then(d => done.set(p, d), () => { if (cache.get(k) === p) cache.delete(k); }); }
  cache.set(k, p); if (cache.size > KEEP) cache.delete(cache.keys().next().value); return p;
}

export function skinned(data, material, bones = data.bones) {
  const g = data.isBufferGeometry ? data : figureGeometry(data), m = new THREE.SkinnedMesh(g, material), s = new RigSkeleton(bones);
  m.bindMode = THREE.DetachedBindMode; m.bind(s, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.2); m.userData.noGI = true; return m;
}
const EMBER = new THREE.Vector3(1, .16, .025), VENOM = new THREE.Vector3(.56, 1, .012), FIRE = new THREE.Vector3(1, .30, .045);

/** Turns the helper bones of every joint half way between its parent and itself, about the joint. */
function halfBones(body, first) {
  const n = HALVES.length, kid = HALVES.map(h => h[0]), dad = HALVES.map(h => h[1]), W = body.w, P = body.p, J = body.b, write = body.write;
  body.write = function () { // after the body has written its own bones, whoever asked it to
    write.call(this); const m = this.skel.next;
    for (let h = 0; h < n; h++) {
      const c = kid[h], a = W[dad[h]], b = W[c], s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, x = a[0] + b[0] * s, y = a[1] + b[1] * s, z = a[2] + b[2] * s, w = a[3] + b[3] * s, k = 2 / (x * x + y * y + z * z + w * w || 1), p = P[c], j = J[c], o = (first + h) * 16;
      const xx = x * x * k, yy = y * y * k, zz = z * z * k, xy = x * y * k, xz = x * z * k, yz = y * z * k, wx = w * x * k, wy = w * y * k, wz = w * z * k, a0 = 1 - yy - zz, a1 = xy + wz, a2 = xz - wy, b0 = xy - wz, b1 = 1 - xx - zz, b2 = yz + wx, c0 = xz + wy, c1 = yz - wx, c2 = 1 - xx - yy;
      m[o] = a0; m[o + 1] = a1; m[o + 2] = a2; m[o + 4] = b0; m[o + 5] = b1; m[o + 6] = b2; m[o + 8] = c0; m[o + 9] = c1; m[o + 10] = c2; m[o + 12] = p[0] - a0 * j[0] - b0 * j[1] - c0 * j[2]; m[o + 13] = p[1] - a1 * j[0] - b1 * j[1] - c1 * j[2]; m[o + 14] = p[2] - a2 * j[0] - b2 * j[1] - c2 * j[2];
    }
  };
}

/** Pixels per metre below which each coarser level takes over: a cell of the coming level is never wider than a pixel and a half. */
const LEVELS = [235, 130, 66];
/** Casts the shadow from a coarse level and never touches the picture. */
const SHADE = new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: false }); SHADE.name = 'figure shade';
export class Figure {
  constructor(data, { env = null, tier = 'high', glow = 1, wear = null } = {}) {
    const w = this.wear = fullWear(data.id, wear), dye = DYES[w.dye], col = dyed(data, dye), mt = sheened(data, dye), pattern = patternFor(data, col, mt, w);
    this.data = data; this.id = data.id; this.group = new THREE.Group(); this.group.name = 'figure:' + data.id; this.glowScale = glow; this.star = 0; this.heat = 0; this.blink = 1;
    this.glow = [0, 1, 2, 3].map(() => new THREE.Vector3()); const v = data.extra.visor; this.u = { t: uniform(0), open: uniform(1), bass: uniform(0), mid: uniform(0), mood: uniform(0), wave: uniform(0) };
    let emissiveNode = null; if (v) { const h = data.rig.J.head, c = v.c.map((x, i) => h[i] + (x - h[i]) * 1.13); emissiveNode = ({ e, i, pB }) => i.equal(3).select(visor(e, pB, c, this.u), e); }
    this.material = figureMaterial({ env, tier, glow: this.glow, emissiveNode, pattern }); this.mesh = skinned(pattern ? { ...data, col, tan: pattern.tan, fx: pattern.fx, mt: pattern.mt } : col === data.col ? data : { ...data, col, mt }, this.material); this.group.add(this.mesh);
    const g = this.mesh.geometry, on = (idx) => { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(new THREE.BufferAttribute(idx, 1)); q.boundingSphere = g.boundingSphere; return q; }; this.geos = [g, ...(data.lod || []).map(on)]; this.level = 0;
    if (data.shadow) { const s = this.shade = new THREE.SkinnedMesh(on(data.shadow), SHADE); s.bindMode = THREE.DetachedBindMode; s.bind(this.mesh.skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = true; s.receiveShadow = false; s.boundingSphere = this.mesh.boundingSphere; s.userData.noGI = true; s.name = 'shade'; this.mesh.castShadow = false; this.group.add(s); }
    this.body = new Body(data); if (data.half >= 0) halfBones(this.body, data.half); this.body.skel = this.mesh.skeleton; this.body.settle(); this.body.write(); this.mesh.skeleton.update(); if (data.extra.smoke && tier !== 'low') this.smoke = new Smoke(data, this);
    this.group.userData.noGI = true;
  }
  /** pxm: pixels per metre at the figure's distance. */
  lod(pxm) { const n = this.geos.length - 1, w = LEVELS, up = 1.12; let l = this.level; while (l < n && pxm < w[l]) l++; while (l > 0 && pxm > w[l - 1] * up) l--; if (l !== this.level) { this.level = l; this.mesh.geometry = this.geos[l]; } }
  /** star 0..1 turns every glow venom green; heat drives the furnace. */
  update(dt, show, star) {
    this.star += (star - this.star) * (1 - Math.exp(-dt * 7)); const s = this.star, g = this.glowScale, b = 1 - show.beatPhase, k = (.75 + .5 * b * b * (show.bass || 0) + s * .8) * this.blink, set = (o, c, i) => o.copy(c).lerp(VENOM, c === FIRE ? s * .85 : s).multiplyScalar(i * g);
    set(this.glow[1], EMBER, 7 * k); set(this.glow[2], EMBER, 1.5 + 1.8 * (show.bass || 0) + s * 2.5); set(this.glow[3], FIRE, (this.data.extra.visor ? 5 : 3.2 + 4 * (show.bass || 0) + 1.2 * Math.sin(show.time * 17) * Math.sin(show.time * 7.3) + this.heat * 3));
    const u = this.u; u.t.value = show.time; u.bass.value = show.bass || 0; u.mid.value = show.mid || 0; u.open.value = this.blink; u.wave.value += ((show.energy > .7 || show.build > .4 ? 1 : 0) - u.wave.value) * (1 - Math.exp(-dt * 4)); this.smoke?.update(dt, show);
  }
  dispose() { for (const g of this.geos) g.dispose(); this.shade?.geometry.dispose(); this.material.dispose(); this.mesh.skeleton.dispose(); this.smoke?.dispose(); }
}
/** Miss Static's face: a coarse LED matrix with two mean eyes that squash on the kick and turn into an oscilloscope when it gets loud. */
function visor(e, pB, c, u) {
  const N = float(.0036), q = pB.xy.sub(vec2(c[0], c[1])), cell = q.div(N), id = floor(cell).add(.5).mul(N), dot = fract(cell).sub(.5).length(), led = smoothstep(.52, .30, dot), x = id.x, y = id.y;
  const ax = abs(x).sub(.043), slant = ax.mul(.55), open = float(.020).mul(u.open).mul(u.bass.mul(-.55).add(1.1)), top = y.sub(slant.add(open)), bot = y.sub(slant.mul(-.15).sub(open.mul(.75))), eye = step(abs(ax), .027).mul(step(top, 0)).mul(step(0, bot)), hole = step(vec2(ax.add(.004), y).length(), .0075).mul(.92);
  const w = sin(x.mul(90).add(u.t.mul(19))).mul(.6).add(sin(x.mul(210).sub(u.t.mul(31))).mul(.4)).mul(smoothstep(.095, .02, abs(x))).mul(u.mid.mul(.030).add(.006)), wave = smoothstep(.0044, .0012, abs(y.add(.004).sub(w)));
  const on = mix(eye.mul(hole.oneMinus()), wave, u.wave), scan = sin(y.mul(900).sub(u.t.mul(26))).mul(.12).add(.88), roll = smoothstep(.02, 0, abs(fract(u.t.mul(.31)).sub(.5).mul(.3).sub(y))).mul(.05);
  return e.mul(on.mul(led).mul(scan).mul(1.3).add(roll.mul(led)).add(.006));
}
class Smoke {
  constructor(data, fig) {
    const n = this.n = 18; this.fig = fig; this.s = data.extra.smoke; const h = data.rig.J.head; this.p = this.s.p.map((v, i) => h[i] + (v - h[i]) * 1.13); this.age = Array.from({ length: n }, (_, i) => 2 + i); this.life = Array(n).fill(1); this.pos = Array.from({ length: n }, () => [0, 0, 0]); this.vel = Array.from({ length: n }, () => [0, 0, 0]); this.next = 0; this.head = 0; this.acc = 0;
    const g = new THREE.PlaneGeometry(1, 1), a = this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPuff', a); g.setAttribute('aHeat', b); // part of the geometry, or nobody would ever free them
    const A = instancedBufferAttribute(a), B = instancedBufferAttribute(b), m = this.m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(A.xyz, 1)).add(vec4(positionGeometry.xy.mul(A.w), 0, 0)));
    const q = uv().sub(.5), r = q.length().mul(2), nz = mx_noise_float(vec3(uv().mul(2.6), B.y.mul(9).add(tslTime.mul(.5)))).mul(.5).add(.5); m.colorNode = mix(vec3(.16, .13, .115), vec3(.5, .13, .03), saturate(B.x.mul(2.2).sub(1.25))); m.opacityNode = smoothstep(1, .1, r).mul(nz).mul(B.x).mul(.55);
    this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.userData.noGI = this.mesh.userData.fx = true; const I = new THREE.Matrix4(); for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, I); fig.group.add(this.mesh);
  }
  update(dt, show) {
    this.acc += dt * (4 + show.energy * 7) + (show.onBeat ? .8 : 0); if (this.acc > 1) { this.acc = Math.min(1, this.acc - 1); const i = this.head = (this.head + 1) % this.n, b = this.fig.body; b.point(this.pos[i], JI[this.s.joint], this.p); const U = qrot([0, 0, 0], b.w[JI.head], [0, 1, 0]), f = show.onBeat ? 1.5 : .8; this.vel[i] = [U[0] * f + (Math.random() - .5) * .12, U[1] * f, U[2] * f + (Math.random() - .5) * .12]; this.age[i] = 0; this.life[i] = 1.3 + Math.random() * .8; }
    for (let i = 0; i < this.n; i++) { const t = this.age[i] += dt, u = t / this.life[i], p = this.pos[i], v = this.vel[i]; if (u < 1) { const d = Math.exp(-dt * 2.2); v[0] *= d; v[2] *= d; v[1] = v[1] * d + dt * .55; p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; } const o = u < 1 ? Math.min(1, u * 9) * (1 - u) : 0; this.a.setXYZW(i, p[0], p[1], p[2], o ? .07 + .42 * Math.sqrt(u) : 0); this.b.setXY(i, o, (i * .618) % 1 + t * .1); } this.a.needsUpdate = this.b.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.m.dispose(); this.mesh.dispose(); }
}
