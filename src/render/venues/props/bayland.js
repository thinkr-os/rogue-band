import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, mx_worley_noise_float, cameraViewMatrix, float, length, mix, normalWorldGeometry, positionLocal, positionWorld, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { surface, healGeometry } from '../geo.js';
import { broadleaf, cards, spruce, treeMaterial } from './trees.js';
import { makePerlin } from '../../atmosphere/noise.js';
import { tileTexture, tuck, turfColor, weatherSurface } from '../../atmosphere/index.js';
import { groundMaterial } from '../../atmosphere/nature/headland.js';
import { rng } from '../../../core/rng.js';
/**
 * Bay d'Espoir, Newfoundland: the land both bay venues (cabin.js, lookout.js) stand in. Shingle shore, wooded islands, forested hills that
 * go blue with distance, dark cliffs, and water still enough to hold them upside down.
 */
export const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const n1 = makePerlin(31, 64), n2 = makePerlin(47, 64), n3 = makePerlin(59, 128), MIRROR = { ultra: .5, high: .4, medium: .3 };
const bumped = (m, ws) => { m.colorNode = ws.color; m.roughnessNode = ws.roughness; m.metalnessNode = float(0); m.normalNode = ws.normal.transformNormalByViewMatrix(cameraViewMatrix); return m; };

/** Shingle at the water, wrack and weed along the tide line, turf above. Reads the mesh's `worn` 0..1: where feet have been. */
function shoreMaterial(sea) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'venue.shore'; const T = tileTexture(), P = positionWorld, near = smoothstep(45, 6, length(P.sub(cameraPosition)));
  const a = texture(T, P.xz.div(8.3)).toVar(), b = texture(T, P.xz.div(1.45)).toVar(), c = texture(T, P.xz.div(.43)).toVar(), h = P.y.sub(sea).add(a.g.sub(.5).mul(.7)).toVar(), worn = varying(attribute('worn', 'float'), 'v_shoreWorn');
  const stones = mix(vec3(.085, .083, .078), vec3(.27, .262, .245), c.b.mul(.75).add(b.a.mul(.45)).sub(.1).clamp()).mul(mix(1, c.a.mul(.9).add(.55), near)), tide = smoothstep(.02, .14, h).mul(smoothstep(.75, .4, h));
  const weed = mix(vec3(.034, .027, .013), vec3(.15, .2, .026), smoothstep(.56, .66, a.r)).mul(b.g.add(.5)), beach = mix(stones, weed, tide.mul(smoothstep(.44, .6, b.g.mul(.6).add(a.a.mul(.4))))), wet = smoothstep(.22, .02, h);
  const grown = smoothstep(.85, 1.25, h).mul(smoothstep(.62, .34, worn.add(b.g.sub(.5).mul(.5)))).toVar(), trod = mix(vec3(.105, .086, .06), vec3(.2, .185, .16), c.b.mul(.6).add(b.a.mul(.4))), dry = mix(beach, trod, smoothstep(.85, 1.25, h));
  const pebble = mx_worley_noise_float(P.xz.mul(23).add(b.rg.mul(1.2))).toVar(), gap = mix(1, smoothstep(.62, .18, pebble).mul(.6).add(.55), near.mul(smoothstep(1.35, .8, h)));
  const color = mix(dry.mul(gap), turfColor(P.xz).mul(b.a.mul(.7).add(.6)), grown).mul(wet.mul(-.55).add(1)), tilt = vec3(b.g.sub(.5), 0, b.a.sub(.5)).mul(.5).add(vec3(c.g.sub(.5), 0, c.b.sub(.5)).mul(near).mul(smoothstep(.9, 1.3, h).mul(-1.35).add(1.8)));
  return bumped(m, weatherSurface({ color, roughness: mix(float(.92), float(.3), wet), normal: normalWorldGeometry.add(tilt.mul(mix(.9, .4, grown))).normalize(), position: P, porosity: .8, puddles: grown.mul(-.8).add(1), sheen: grown.mul(-.7).add(1) }));
}
/** Hills seen from across the water: spruce and fir, paler birch, open barrens on the tops, a line of bare rock at the tide. */
function forestMaterial(sea) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'venue.forest'; const T = tileTexture(), P = varying(positionLocal, 'v_hill'), geo = normalWorldGeometry, a = texture(T, P.xz.div(410)).toVar(), b = texture(T, P.xz.div(67)).toVar(), c = texture(T, vec2(P.x.add(P.z.mul(.6)), P.y.mul(1.7).add(P.z)).div(23)).toVar();
  const spruce = mix(vec3(.012, .026, .013), vec3(.026, .048, .02), b.g), birch = vec3(.046, .078, .022), crowns = smoothstep(.28, .72, c.b.mul(.6).add(c.g.mul(.4))).mul(1.35).add(.22), wood = mix(spruce, birch, smoothstep(.5, .68, a.g.mul(.55).add(b.a.mul(.45)))).mul(crowns);
  const barren = mix(wood, vec3(.075, .08, .036).mul(b.g.add(.5)), smoothstep(.62, .78, a.r.mul(.5).add(b.b.mul(.5)).add(smoothstep(60, 190, P.y.sub(sea)).mul(.16)))), rock = vec3(.13, .125, .115).mul(c.a.add(.35)), foot = smoothstep(3.4, 1.2, P.y.sub(sea).add(b.g.sub(.5).mul(4)));
  m.positionNode = tuck(positionLocal); return bumped(m, weatherSurface({ color: mix(barren, rock, foot), roughness: float(.96), normal: geo.add(vec3(c.g.sub(.5), c.b.sub(.5).mul(.4), c.a.sub(.5)).mul(1.9)).normalize(), position: P, porosity: .5, puddles: false, sheen: .2 }));
}
const GREENS = { spruce: [[.046, .078, .034], [.034, .062, .032], [.058, .088, .034], [.072, .082, .04]], bush: [[.07, .12, .03], [.09, .135, .035]], leaf: [[.06, .098, .032], [.075, .108, .034], [.05, .086, .03]], weed: [[.075, .115, .036], [.105, .125, .05], [.06, .1, .034]] };

/**
 * spec: { sea: water level (m, negative), line(x): z of the shoreline (land toward +z), profile(d, x, z): ground height d metres inland (d < 0: under water or down the bank),
 *   worn(x, z), area: [x0, z0, x1, z1] of the detailed ground,
 *   weeds: [{at, n, size, free(x, z), grass, bush}] waist-high growth, islands: [{x, z, r, h, trees, seed, squash, free(x, z)}], hills: [{from: [x, z], to: [x, z], h, depth, seed, trees}], cliffs: [same as hills], woods: [{at: [x0, z0, x1, z1], n, leaf, size, free(x, z)}],
 *   reflect: names of set chunks the water shows as well, grass: { bounds, mask(x, z) } }
 * Returns { group, height(x, z), water, update(), dispose() }.
 */
export function bayland(k, ctx, spec) {
  const { atmosphere: atm, engine } = ctx, { sea, line, profile, worn = () => 0, area } = spec, tier = k.tier, lod = k.lod, fine = [.45, .7, 1, 1][lod], group = new THREE.Group(); group.name = 'Bay';
  const mats = { shore: shoreMaterial(sea), forest: forestMaterial(sea), trees: treeMaterial() }; k.mats.own.push(...Object.values(mats));
  const height = (x, z) => profile(z - line(x), x, z), put = (g, m, name, { cast = false, receive = true } = {}) => { healGeometry(g); const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = receive; o.userData.static = o.userData.noGI = true; group.add(o); return o; };
  const feet = (g) => { const p = g.attributes.position, w = new Float32Array(p.count); for (let i = 0; i < w.length; i++) w[i] = worn(p.getX(i), p.getZ(i)); g.setAttribute('worn', new THREE.BufferAttribute(w, 1)); return g; };
  // ---- the ground underfoot: finest round the stage
  { const [x0, z0, x1, z1] = area, N = Math.round(150 * fine), ease = (t) => { const q = t * 2 - 1; return (q * .42 + q * q * q * .58) * .5 + .5; }; put(feet(surface(N, N, (u, v) => { const x = x0 + (x1 - x0) * ease(u), z = z1 + (z0 - z1) * v ** .8; return [x, height(x, z), z]; }, 1, 1)), mats.shore, 'bay:shore', { cast: true }); }
  // ---- woods: two shapes of spruce and one of birch, near ones finer and casting shadows
  const stands = new Map(), plant = (kind, far, x, y, z, s, r) => { const key = kind + (far ? ':far' : ''); let q = stands.get(key); if (!q) stands.set(key, q = { kind: kind.slice(0, -1), n: +kind.slice(-1), far, list: [] }); const w = r.range(.8, 1.25); q.list.push([x, y, z, r() * 6.283, s, w, r.pick(GREENS[kind.slice(0, -1)]), r.range(.72, 1.2)]); };
  const grow = (x, y, z, r, { leaf = .25, size = 7, far = false } = {}) => r() < leaf ? plant('leaf0', far, x, y - .25, z, size * r.range(.45, .8), r) : plant('spruce' + (r() * 2.6 | 0), far, x, y - .15, z, size * r.range(.55, 1.25), r), some = [.35, .6, 1, 1.15][lod];
  for (const w of spec.woods || []) { const r = rng(w.seed ?? 5), [x0, z0, x1, z1] = w.at, n = Math.round(w.n * some); for (let i = 0, t = 0; i < n && t < n * 8; t++) { const x = r.range(x0, x1), z = r.range(z0, z1), y = height(x, z); if (y < sea + 1.1 || (w.free && !w.free(x, z))) continue; grow(x, y, z, r, w); i++; } }
  for (const w of spec.weeds || []) { const r = rng(w.seed ?? 9), [x0, z0, x1, z1] = w.at, n = Math.round(w.n * [.3, .6, 1, 1.2][lod]); for (let i = 0, t = 0; i < n && t < n * 12; t++) { const x = r.range(x0, x1), z = r.range(z0, z1); if (!w.free(x, z)) continue; const y = height(x, z); if (r() < (w.bush ?? .04)) plant('bush0', false, x, y - .06, z, w.size * r.range(1.1, 2), r); else plant(r() < (w.grass ?? .5) ? 'weed1' : 'weed0', false, x, y - .04, z, w.size * r.range(.6, 1.25), r); i++; } }
  // ---- islands: a shingle skirt, a bank, trees to the edge
  for (const s of spec.islands || []) {
    const r = rng(s.seed), q = s.squash ?? .7, at = (a, t) => { const edge = 1 + .16 * n1(Math.cos(a) * 1.6 + s.seed + 9, Math.sin(a) * 1.6 + 9) + .07 * n2(Math.cos(a) * 5 + s.seed + 9, Math.sin(a) * 5 + 9), R = s.r * edge * t; return [s.x + Math.cos(a) * R, sea - 1.4 + 1.95 * step(1.25, .96, t) + (s.h - .5) * step(.97, .3, t) ** .8 + n2(Math.cos(a) * t * 4 + s.seed, Math.sin(a) * t * 4) * .5 * step(1, .8, t), s.z + Math.sin(a) * R * q]; };
    const g = surface(Math.round(72 * fine), Math.round(22 * fine), (u, v) => at(u * Math.PI * 2, v * 1.25), 1, 1); g.setAttribute('worn', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); put(g, mats.shore, 'bay:island');
    for (let i = 0, n = Math.round(s.trees * some); i < n; i++) { const a = r() * 6.283, t = Math.sqrt(r()) * .84, q = at(a, t); if (s.free && !s.free(q[0], q[2])) continue; grow(...q, r, { leaf: s.leaf ?? (t > .6 ? .5 : .14), size: s.size ?? 8, far: s.far }); }
  }
  // ---- hills and cliffs: ridges along a line, `depth` wide
  const ridge = (s, cliff) => {
    const [ax, az] = s.from, [bx, bz] = s.to, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L; return (u, v) => {
      const ends = Math.min(1, Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * (cliff ? 4.5 : 1.9)) ** .7 || 0, across = Math.sin(v * Math.PI), wob = n1(u * 7 + s.seed, 4.2) * .5, X = ax + (bx - ax) * u, Z = az + (bz - az) * u;
      const prof = cliff ? step(.1, .3, across * ends + n2(u * 26 + s.seed, 3) * .06) : step(0, 1, across) ** .85 * ends, big = .74 + .42 * n1(u * L / 420 + s.seed, 2.5) + .16 * n2(u * L / 120 + s.seed, v * 3 + 5), bed = cliff ? n3(u * L * .22 + s.seed, v * 23) * .16 + n3(u * L * .7, v * 41 + 7) * .07 : n3(u * L / 15, v * s.depth / 15 + s.seed) * Math.min(.06, 4.5 / s.h);
      const o = s.depth * (v - .5 + (cliff ? n2(u * L * .09 + s.seed, v * 4) * .1 : wob * .12)); return [X + tz * o, sea - 2.5 + (2.5 + s.h * (cliff ? big * .55 + .5 : big)) * prof + s.h * bed * Math.min(1, prof * 1.6), Z - tx * o];
    };
  };
  for (const s of spec.hills || []) { const f = ridge(s, false), r = rng(s.seed * 13), g = surface(Math.round(170 * fine), Math.round(30 * fine), f, 1, 1); put(g, mats.forest, 'bay:hills').frustumCulled = false; // the forest: evenly sown, thinner on the tops, birch in drifts
    for (let i = 0, n = Math.round((s.trees || 0) * some); i < n; i++) { const u = .02 + .96 * (i * .754877666 % 1), v = .06 + .72 * (i * .569840291 % 1), [x, y, z] = f(u + r.range(-.004, .004), v + r.range(-.01, .01)), d = n2(x / 60 + 40, z / 60 + 40); if (y < sea + 1.5 || Math.hypot(x, z) > 1750 || d - (y - sea) / s.h * .25 < -.42) continue; grow(x, y, z, r, { leaf: n1(x / 95 + 20, z / 95 + 20) > .2 ? .5 : .08, size: s.size ?? 12.5, far: true }); } }
  if (spec.cliffs?.length) {
    const m = groundMaterial({ seaLevel: sea - 5, plain: lod < 2 }); m.name = 'venue.cliff'; const T = tileTexture(), P = positionWorld, side = P.x.add(P.z.mul(.7)), slab = texture(T, vec2(side.add(P.y.mul(1.5)).div(27), P.y.sub(side.mul(.55)).div(9))).g, steep = smoothstep(.72, .4, normalWorldGeometry.y); // slate, nearly black, with tilted beds of pale quartz that catch the light
    m.colorNode = vec3(m.colorNode).mul(mix(1, .42, steep)).mul(smoothstep(sea - .1, sea + .9, P.y).mul(.6).add(.4)).add(vec3(.4, .39, .37).mul(smoothstep(.57, .64, slab)).mul(steep).mul(smoothstep(sea + .5, sea + 1.6, P.y)).mul(texture(T, P.xz.add(P.y).div(2.7)).a.add(.2))); k.mats.own.push(m);
    for (const s of spec.cliffs) { const f = ridge(s, true), r = rng(s.seed * 17); put(surface(Math.round(190 * fine), Math.round(54 * fine), f, 1, 1), m, 'bay:cliffs'); for (let i = 0, n = Math.round((s.trees || 0) * some); i < n; i++) { const [x, y, z] = f(r.range(.08, .92), r.range(.35, .65)); if (y > sea + s.h * .7) grow(x, y, z, r, { leaf: .3, size: 4.2 }); } }
  }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const s of stands.values()) {
    const fir = s.kind === 'spruce', g = s.kind === 'weed' ? cards(2 + s.n, 1, 3, .8) : s.far ? cards(fir ? s.n : 3, 0, 2) : fir ? spruce(11 + s.n * 7, { tiers: [8, 11, 17, 19][lod], boughs: [4, 5, 6, 7][lod], cross: lod > 1, thin: s.n * .16 }) : s.kind === 'bush' ? broadleaf(29, { cards: [30, 50, 90, 110][lod], low: true }) : broadleaf(3 + s.n, { cards: [44, 80, 170, 210][lod] }), o = new THREE.InstancedMesh(g, mats.trees, s.list.length), tone = new Float32Array(s.list.length * 4);
    s.list.forEach(([x, y, z, a, h, w, c, b], i) => { const wide = h * w * (s.far && !fir ? 1.5 : 1); o.setMatrixAt(i, M4.compose(p.set(x, y, z), Q.setFromAxisAngle(UP, a), sc.set(wide, h, wide))); const deep = b * (s.far ? .58 : 1); tone.set([c[0] * deep, c[1] * deep, c[2] * deep, s.far ? .1 : 1], i * 4); }); g.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 4)); o.name = `bay:${s.kind}${s.far ? ' far' : ''}`; o.computeBoundingSphere(); o.castShadow = !s.far && lod > 1 && s.kind !== 'weed'; o.receiveShadow = !s.far; o.userData.static = o.userData.noGI = true; group.add(o);
  }
  ctx.group.add(group);
  // ---- the water, and what it mirrors: land, sky and the named parts of the set. The people and the rig stay out of it.
  let water = null, mirror = null; if (atm?.mode === 'outdoor') {
    if (MIRROR[tier] && engine?.mirrors) mirror = engine.mirrors.add({ point: [0, sea, 0], normal: [0, 1, 0], size: MIRROR[tier] });
    water = atm.addOcean({ level: sea, still: true, mirror }); atm.addParticles?.({ ground: 0 }); if (spec.grass) atm.addGrass({ bounds: spec.grass.bounds, height, mask: spec.grass.mask, tall: spec.grass.tall ?? .42, density: spec.grass.density ?? 380, flowers: spec.grass.flowers ?? .6 });
  } else { const m = k.mats.get('glass_dirty', { roughness: .12 }), o = put(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), m, 'bay:water'); o.position.set(0, sea, -500); }
  // the list of what to leave out makes itself when the mirror is first drawn, which is while the venue still warms up, and again now and then; the water is always on it, for a mirror cannot be drawn into itself
  const keep = new RegExp(`^(bay:|(${(spec.reflect || ['-']).join('|')}):)`); let look = 0, hidden = [];
  if (mirror) Object.defineProperty(mirror, 'hide', { configurable: true, get() { if (look <= 0) { look = 40; hidden = water?.mesh ? [water.mesh] : []; let root = ctx.group; while (root.parent) root = root.parent; root.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o !== water?.mesh && o !== atm.dome && o !== atm.stars && !keep.test(o.name)) hidden.push(o); }); } return hidden; } });
  return { group, height, water, mirror, trees: [...stands.values()].reduce((a, s) => a + s.list.length, 0), update() { look--; }, dispose() { mirror?.remove(); } };
}
