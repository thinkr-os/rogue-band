// Woody plants grown in code: thorn trees combed by the prevailing wind, and gorse. All plants of a scene are two meshes, wood and leaves.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, cos, cross, dot, float, length, max, mix, normalLocal, normalize, positionGeometry, positionPrevious, positionWorld, sin, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { rng } from '../../../core/rng.js';
import { WEATHER, WIND, tileTexture, weatherSurface, windAt } from '../shared.js';
import { FoliageMaterial } from './foliage.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
class Soup {
  constructor() { this.p = []; this.n = []; this.a = []; this.b = []; this.c = []; this.i = []; }   // a: root x, root z, reach 0..1, phase  b: pivot xyz, along
  v(p, n, a, b, c) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.a.push(...a); if (b) this.b.push(...b); if (c) this.c.push(...c); return this.p.length / 3 - 1; }
  geometry() { const g = new THREE.BufferGeometry(), f = (k, a, n) => a.length && g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); f('position', this.p, 3); f('normal', this.n, 3); f('sway', this.a, 4); f('pivot', this.b, 4); f('tint', this.c, 3); g.setIndex(this.i.length && this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); g.boundingSphere.radius += 1; return g; }
}
function limb(w, path, radii, sides, root, reach, phase) {
  let prev = -1, X = V(1, 0, 0); for (let k = 0; k < path.length; k++) {
    const d = path[Math.min(path.length - 1, k + 1)].clone().sub(path[Math.max(0, k - 1)]).normalize(); X.addScaledVector(d, -X.dot(d)); if (X.lengthSq() < 1e-4) X.set(0, 0, 1).cross(d); X.normalize(); const Y = d.clone().cross(X), base = w.p.length / 3;
    for (let s = 0; s <= sides; s++) { const a = s / sides * 6.28318, n = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(Y, Math.sin(a)); w.v(path[k].clone().addScaledVector(n, radii[k]), n, [root.x, root.z, reach[k], phase]); }
    if (prev >= 0) for (let s = 0; s < sides; s++) w.i.push(prev + s, base + s, prev + s + 1, prev + s + 1, base + s, base + s + 1); prev = base;
  }
}
/** One leaf: a folded diamond hanging from its pivot. n0: the crown's own outward normal, which makes a mass of leaves shade like a volume. */
function leaf(L, r, at, dir, n0, size, root, reach, tint) {
  const side = dir.clone().cross(V(r() - .5, r() - .5, r() - .5)).normalize(), n = dir.clone().cross(side).normalize(); if (n.dot(n0) < 0) n.negate(); const N = n.clone().multiplyScalar(.55).add(n0).normalize(), ph = r() * 6.283, w = size * r.range(.3, .42), tip = at.clone().addScaledVector(dir, size), mid = at.clone().addScaledVector(dir, size * .42), fold = n.clone().multiplyScalar(size * .1);
  const c = tint.map(x => x * r.range(.78, 1.2)), A = [root.x, root.z, reach, ph], P = t => [at.x, at.y, at.z, t], i0 = L.v(at, N, A, P(0), c), i1 = L.v(mid.clone().addScaledVector(side, w).add(fold), N, A, P(.5), c), i2 = L.v(mid.clone().addScaledVector(side, -w).add(fold), N, A, P(.5), c), i3 = L.v(tip, N, A, P(1), c); L.i.push(i0, i1, i3, i0, i3, i2);
}
function tree(W, L, o, r, wind, q) {
  const root = V(o.x, o.y, o.z), H = o.size || 4.2, crown = V(o.x + wind.x * H * .62, o.y + H * .78, o.z + wind.z * H * .62), tips = [];
  const grow = (p, d, len, rad, lvl, reach, phase) => {
    const n = lvl === 0 ? 7 : lvl === 1 ? 5 : 4, path = [p.clone()], radii = [rad], sway = [reach], q0 = p.clone(), dir = d.clone(); let a = reach;
    for (let k = 1; k <= n; k++) { // wind pushes every shoot the same way, light pulls it up
      dir.add(V(r.range(-.26, .26), r.range(-.16, .2) + (lvl ? .05 : .1), r.range(-.26, .26)).multiplyScalar(lvl ? 1 : .8)).addScaledVector(wind, lvl === 0 ? .17 : .24).normalize(); q0.addScaledVector(dir, len / n); a = Math.min(1, reach + (k / n) * [.3, .32, .28, .2][lvl]); path.push(q0.clone()); radii.push(rad * (1 - k / n * (lvl < 2 ? .55 : .8))); sway.push(a);
      if (lvl < 3 && k > (lvl === 0 ? 2 : 0)) { const kids = lvl === 0 ? 2 : lvl === 1 ? 2 : 1; for (let c = 0; c < kids; c++) if (r() < .86) { const t = r() * 6.283, out = V(Math.cos(t), r.range(.05, .6), Math.sin(t)).addScaledVector(wind, .55).normalize(); grow(q0, dir.clone().multiplyScalar(.45).add(out).normalize(), len * r.range(.42, .66), radii[k] * r.range(.5, .68), lvl + 1, a, phase + r() * 2); } }
      if (lvl >= 2 && k > 1) tips.push([q0.clone(), dir.clone(), a]);
    }
    limb(W, path, radii, [8, 6, 4, 3][lvl], root, sway, phase); tips.push([q0.clone(), dir.clone(), a]);
  };
  grow(root.clone().add(V(0, -.25, 0)), V(r.range(-.1, .1), 1, r.range(-.1, .1)).addScaledVector(wind, .18).normalize(), H * .62, H * .034, 0, 0, r() * 6);
  const per = Math.max(2, Math.round(12 * q)); for (const [p, d, a] of tips) for (let k = 0; k < per; k++) { const dir = d.clone().multiplyScalar(.5).add(V(r.range(-1, 1), r.range(-.7, .8), r.range(-1, 1))).addScaledVector(wind, .3).normalize(), at = p.clone().add(V(r.range(-.19, .19), r.range(-.13, .16), r.range(-.19, .19))), n0 = at.clone().sub(crown).multiply(V(1, 1.5, 1)).normalize(); leaf(L, r, at, dir, n0, r.range(.07, .12) / Math.sqrt(q), root, a, [.066, .105, .024]); }
}
function bush(W, L, o, r, wind, q) {
  const root = V(o.x, o.y, o.z), R = o.size || 1.1, n = Math.round(1500 * q * Math.min(2, R)), bloom = o.bloom ?? .4; for (let k = 0; k < 9; k++) { const t = r() * 6.283, d = V(Math.cos(t) * .8, r.range(.5, 1), Math.sin(t) * .8).normalize(), p = root.clone(); limb(W, [p.clone().add(V(0, -.1, 0)), p.clone().addScaledVector(d, R * .4), p.clone().addScaledVector(d, R * .75).addScaledVector(wind, R * .1)], [.022, .014, .006], 4, root, [0, .2, .4], t); }
  for (let k = 0; k < n; k++) { const t = r() * 6.283, u = Math.pow(r(), .75), h = Math.sqrt(1 - u * u) * r.range(.72, 1), lump = 1 + .22 * Math.sin(t * 3 + o.x) + .16 * Math.sin(t * 5 + o.z), at = root.clone().add(V(Math.cos(t) * u * R * lump, h * R * .82 * lump, Math.sin(t) * u * R * lump)).addScaledVector(wind, h * R * .28), n0 = V(Math.cos(t) * u, h + .25, Math.sin(t) * u).normalize(), dir = n0.clone().add(V(r.range(-.8, .8), r.range(-.3, .9), r.range(-.8, .8))).normalize(), gold = r() < bloom * (.35 + h); leaf(L, r, at, dir, n0, gold ? r.range(.03, .05) : r.range(.06, .12), root, .18 + h * .22, gold ? [.62, .4, .012] : [.045, .075, .026]); }
}

/** list: [{ type: 'tree'|'bush', x, y, z, size (m), seed, bloom }] */
export class Plants {
  constructor(atm, list) {
    const q = { ultra: 1, high: .75, medium: .5, low: .3 }[atm.tierName] || .75, W = new Soup(), L = new Soup(), d = WIND.dir.value, wind = V(d.x, 0, d.y); for (const o of list) { const r = rng((o.seed ?? 1) * 7919 + Math.round(o.x * 31 + o.z * 17)); (o.type === 'bush' ? bush : tree)(W, L, { y: 0, ...o }, r, wind, q); }
    this.group = new THREE.Group(); this.group.name = 'Plants'; const a = attribute('sway', 'vec4');
    const bend = prev => { const w = windAt(a.xy, prev).toVar(), t = prev ? WEATHER.prevTime : WEATHER.time, s = length(w.xy).toVar(), k = a.z.mul(a.z), slow = sin(t.mul(1.5).add(a.w).add(dot(a.xy, vec2(.31, .27)))), quick = sin(t.mul(4.3).add(a.w.mul(5))); return vec3(w.x, 0, w.y).mul(k.mul(slow.mul(.22).add(1)).mul(.017)).add(vec3(w.y.negate(), quick.mul(.4).mul(s), w.x).mul(k.mul(quick).mul(.0035))).sub(vec3(0, s.mul(s).mul(k).mul(.0009), 0)); };
    // wood
    const wm = new THREE.MeshStandardNodeMaterial(); wm.name = 'Bark'; wm.positionNode = Fn(() => { const p = positionGeometry; positionPrevious.assign(p.add(bend(true))); return p.add(bend(false)); })();
    const T = tileTexture(), P = positionWorld, bark = texture(T, vec2(P.x.add(P.z).mul(1.9), P.y.mul(.42))), ws = weatherSurface({ color: mix(vec3(.055, .045, .036), vec3(.17, .155, .13), smoothstep(.35, .68, bark.g.mul(.6).add(bark.a.mul(.4)))), roughness: float(.9), normal: normalize(normalLocal.add(vec3(bark.r.sub(.5), 0, bark.a.sub(.5)).mul(.9))), porosity: .7, puddles: false }); wm.colorNode = ws.color; wm.roughnessNode = ws.roughness; wm.normalNode = ws.normal.transformNormalByViewMatrix(cameraViewMatrix);
    // leaves
    const pv = attribute('pivot', 'vec4'), tint = varying(attribute('tint', 'vec3'), 'v_leafTint');
    const flutter = prev => { const w = length(windAt(a.xy, prev).xy), t = prev ? WEATHER.prevTime : WEATHER.time, n = normalLocal, arm = positionGeometry.sub(pv.xyz), s = sin(t.mul(w.mul(.35).add(5)).add(a.w.mul(3))), amp = w.mul(.03).add(.05).min(.75); return arm.add(n.mul(length(arm)).mul(s).mul(amp)).add(cross(vec3(0, 1, 0), arm).mul(cos(t.mul(6.1).add(a.w)).mul(amp).mul(.6))); };
    const position = Fn(() => { positionPrevious.assign(pv.xyz.add(bend(true)).add(flutter(true))); return pv.xyz.add(bend(false)).add(flutter(false)); })();
    const wet = WEATHER.wetness, snow = smoothstep(.1, .8, WEATHER.snow.mul(1.5).sub(normalLocal.y.oneMinus().mul(.68)).add(sin(a.w.mul(7)).mul(.2))), color = mix(tint.mul(mix(1, .7, max(wet, WEATHER.snow))), vec3(.8, .84, .9), snow);
    const lm = new FoliageMaterial({ name: 'Leaves', position, color, normal: normalLocal, flip: false, through: tint.mul(vec3(2, 1.8, .55)).mul(snow.oneMinus()), roughness: mix(float(.48), float(.25), wet), wrap: .5 });
    for (const [g, m, n] of [[W, wm, 'Wood'], [L, lm, 'Leaves']]) if (g.p.length) { const mesh = new THREE.Mesh(g.geometry(), m); mesh.name = n; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noGI = true; this.group.add(mesh); }
  }
  dispose() { for (const m of this.group.children) { m.geometry.dispose(); m.material.dispose(); } }
}
