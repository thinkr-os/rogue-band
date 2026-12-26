// A sea cliff to stand a stage on: grassy top, layered rock face, stacks in the surf and far headlands that carry the aerial perspective.
// Optional. Venues with their own ground only need height(x, z) and a mask for the grass.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cameraViewMatrix, float, length, max, mix, normalWorldGeometry, positionLocal, positionWorld, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { makePerlin, tileTexture } from '../noise.js';
import { tuck, weatherSurface } from '../shared.js';
import { clamp, lerp, smoothstep as ss } from '../../../core/math.js';

const COAST = [[-420, 330], [-230, 190], [-112, 84], [-58, 26], [-37, -4], [-20, -20], [0, -24.5], [21, -20], [39, -3], [62, 30], [118, 92], [240, 200], [430, 330]];

/** seaLevel: metres below the stage ground (negative y). flat: radius around the stage kept level. worn(x, z): 0..1, where feet have turned the turf to mud. */
export function createHeadland({ seaLevel = -36, flat = 46, tier = 'ultra', worn = null } = {}) {
  const n1 = makePerlin(31, 64), n2 = makePerlin(47, 64), n3 = makePerlin(59, 128), fine = tier === 'low' ? .5 : 1;
  const curve = new THREE.CatmullRomCurve3(COAST.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), N = Math.round(420 * fine), pts = curve.getSpacedPoints(N);
  for (let i = 0; i <= N; i++) { const p = pts[i], q = pts[Math.min(N, i + 1)], o = pts[Math.max(0, i - 1)], tx = q.x - o.x, tz = q.z - o.z, l = Math.hypot(tx, tz) || 1; p.nx = tz / l; p.nz = -tx / l; }   // outward, toward the sea
  let arc = 0; for (let i = 0; i <= N; i++) { if (i) arc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); pts[i].s = arc; const far = ss(30, 120, Math.hypot(pts[i].x, pts[i].z)), w = n1(arc * .045 + 9, 3.3) * (2.2 + far * 9) + n2(arc * .16, 7.1) * (.7 + far); pts[i].ex = pts[i].x + pts[i].nx * w; pts[i].ez = pts[i].z + pts[i].nz * w; }
  /** Signed distance to the cliff edge, positive on land, plus the closest coast index. */
  const hit = { d: 0, i: 0 };
  function edge(x, z) {
    if (x === hit.qx && z === hit.qz) return hit; hit.qx = x; hit.qz = z;
    let best = 1e18, bi = 0; for (let i = 0; i <= N; i += 6) { const d = (x - pts[i].ex) ** 2 + (z - pts[i].ez) ** 2; if (d < best) { best = d; bi = i; } }
    best = 1e18; let px = 0, pz = 0, side = 1; for (let i = Math.max(0, bi - 7); i < Math.min(N, bi + 7); i++) { const a = pts[i], b = pts[i + 1], ux = b.ex - a.ex, uz = b.ez - a.ez, t = clamp(((x - a.ex) * ux + (z - a.ez) * uz) / (ux * ux + uz * uz)), qx = a.ex + ux * t, qz = a.ez + uz * t, d = (x - qx) ** 2 + (z - qz) ** 2; if (d < best) { best = d; px = qx; pz = qz; hit.i = i + t; side = (x - qx) * a.nx + (z - qz) * a.nz > 0 ? -1 : 1; } }
    hit.x = px; hit.z = pz; hit.d = Math.sqrt(best) * side; return hit;
  }
  const rise = (x, z) => { const r = Math.hypot(x, z - 8), away = ss(flat, flat + 70, r); return away * (4.5 + n1(x * .011 + 20, z * .011 + 20) * 9 + n2(x * .034, z * .034) * 2.2 + ss(60, 300, z) * 26) + n2(x * .07 + 5, z * .07 + 5) * .16 * ss(flat * .35, flat, r) + n3(x * .22, z * .22) * .05; };
  /** Ground height anywhere on the headland. Off the edge it returns sea level. */
  function height(x, z) { const e = edge(x, z); if (e.d < 0) return seaLevel; return rise(x, z) - 1.15 * Math.pow(1 - ss(0, 4.5, e.d), 2.2); }
  /** 0..1 where grass may grow: thins on the lip. */
  function grassMask(x, z) { const e = edge(x, z); return e.d < 0 ? 0 : ss(.15, 1.6, e.d) * (.78 + .22 * ss(-.35, .1, n2(x * .1, z * .1))); }

  // top: a grid whose outside vertices are pulled onto the cliff edge
  const xs = [], zs = [], G = Math.round(150 * fine); for (let i = 0; i <= G; i++) { const t = i / G * 2 - 1; xs.push(Math.sign(t) * (Math.abs(t) * 90 + Math.pow(Math.abs(t), 3) * 330)); } for (let j = 0; j <= G; j++) { const t = j / G; zs.push(-32 + t * 120 + Math.pow(t, 3) * 240); }
  const pos = [], idx = [], out = []; for (const z of zs) for (const x of xs) { const e = edge(x, z); if (e.d < 0) { pos.push(e.x, rise(e.x, e.z) - 1.15, e.z); out.push(1); } else { pos.push(x, height(x, z), z); out.push(0); } }
  const W = xs.length; for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if (out[a] + out[b] + out[c] < 3) idx.push(a, c, b); if (out[b] + out[c] + out[d] < 3) idx.push(b, c, d); }
  const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); top.setIndex(idx); top.computeVertexNormals(); if (worn) { const w = new Float32Array(pos.length / 3); for (let i = 0; i < w.length; i++) w[i] = worn(pos[i * 3], pos[i * 3 + 2]); top.setAttribute('worn', new THREE.BufferAttribute(w, 1)); }

  // face: rows of ledges and gullies hanging from the same edge
  const K = Math.round(46 * fine), fp = [], fi = [], S = N * 2, water = new Float32Array(S + 1);   // water: how far out from the edge the rock meets the sea
  for (let a = 0; a <= S; a++) {
    const f = a / 2, i = Math.min(N - 1, f | 0), t = f - i, A = pts[i], B = pts[i + 1], ex = lerp(A.ex, B.ex, t), ez = lerp(A.ez, B.ez, t), nx = lerp(A.nx, B.nx, t), nz = lerp(A.nz, B.nz, t), s = lerp(A.s, B.s, t), y0 = rise(ex, ez) - 1.15, H = y0 - seaLevel + 7;
    for (let k = 0; k <= K; k++) {
      const v = k / K, drop = H * v, y = y0 - drop, tilt = n1(s * .02, 5) * .5, beds = (y + s * tilt * .12) * .52, bed = Math.floor(beds), fb = beds - bed;
      const buttress = Math.abs(n1(s * .035 + 3, y * .008 + 2)) * 9 - 2.2, gully = Math.pow(Math.abs(n2(s * .12 + 1, y * .02 + 9)), .7) * 3.2, ledge = (n3(bed * 3.17 + 40, s * .05 + 8) * 1.5 + ss(.72, 1, fb) * .55), rough = n3(s * .55, y * .5 + 30) * .55 + n3(s * 1.3 + 7, y * 1.2 + 60) * .24;
      const grow = ss(0, .09, v), o = (Math.pow(v, 1.35) * 8 + buttress + gully * .8 + ledge + rough) * grow + v * .6; if (y > seaLevel) water[a] = o;
      fp.push(ex + nx * o, y + rough * .35 * grow, ez + nz * o);
    }
  }
  for (let a = 0; a < S; a++) for (let k = 0; k < K; k++) { const p = a * (K + 1) + k, q = p + K + 1; fi.push(p, q, p + 1, q, q + 1, p + 1); }
  const face = new THREE.BufferGeometry(); face.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); face.setIndex(fi); face.computeVertexNormals(); if (worn) face.setAttribute('worn', new THREE.BufferAttribute(new Float32Array(fp.length / 3), 1));
  {  // weld the shading across the lip so grass rolls into rock without a crease
    const n = face.attributes.normal; for (let a = 0; a <= S; a++) { const p = a * (K + 1); n.setXYZ(p, n.getX(p) * .5, Math.abs(n.getY(p)) * .5 + .6, n.getZ(p) * .5); }
  }

  // stacks and skerries
  const girth = (a, y, bed, seed) => { const c = Math.cos(a) * 2 + seed * 7, d = Math.sin(a) * 2 + seed * 3; return 1 + n1(c + 20, d + y * .02 + 20) * .55 + n3(bed * 2.7 + 10, a * 2 + 20) * .14 + n3(c * 3 + 30, y * .35 + 30) * .16; };
  const rocks = [], stacks = []; const rock = (x, z, r, h, seed) => {
    stacks.push([x, z, r * (1 - .45 * 6 / (h + 6)), seed]);
    const g = new THREE.CylinderGeometry(.55, 1, 1, Math.round(38 * fine), Math.round(26 * fine), false), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i) + .5, Z = p.getZ(i), a = Math.atan2(Z, X), rad = Math.hypot(X, Z), y = Y * (h + 6) - 6, k = girth(a, y, Math.floor(y * .5), seed); const top = ss(.72, 1, Y); p.setXYZ(i, X / (rad || 1) * rad * r * k * (1 - top * .25) + x, y + seaLevel + (n1(X * 1.6 + 20, Z * 1.6 + 20) * h * .1 * top), Z / (rad || 1) * rad * r * k * (1 - top * .25) + z); }
    g.computeVertexNormals(); g.deleteAttribute('uv'); rocks.push(g);
  };
  rock(-46, -92, 7, 31, 1); rock(-60, -108, 5, 17, 2); rock(64, -128, 10, 27, 3); rock(82, -112, 4.5, 10, 4); rock(-18, -66, 3.4, 5, 5); rock(26, -58, 4, 4, 6); rock(40, -72, 2.6, 7, 7); rock(-118, -210, 13, 40, 8); rock(12, -92, 2.2, 3, 9); rock(-82, -60, 3.6, 8, 10);
  // far coast: ridges at 1 to 9 km
  const ridge = (x0, z0, x1, z1, h, depth, seed) => {
    const g = new THREE.PlaneGeometry(1, 1, Math.round(190 * fine), 26), p = g.attributes.position, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), ox = -dz / l, oz = dx / l;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, v = p.getY(i) + .5, prof = Math.sin(v * Math.PI), ends = Math.pow(Math.sin(Math.min(1, u * 1.12) * Math.PI), .55) || 0, core = prof * ends, up = ss(.2, .3, core + n1(u * 9 + seed, 7) * .09 + n2(u * 31, seed) * .035), rib = n2(u * 27 + v * 6 + seed, v * 5) * .09 + n3(u * 70, v * 17 + seed) * .035,
        y = h * (.1 + ss(.2, 1, core) * (.5 + .55 * n1(u * 6 + seed, 3) + .24 * n2(u * 19 + seed, 5)) + rib * (.4 + prof)); p.setXYZ(i, x0 + dx * u + ox * depth * (v - .5), seaLevel - 14 + (y + 14) * up, z0 + dz * u + oz * depth * (v - .5)); }
    const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; } g.computeVertexNormals(); g.deleteAttribute('uv'); rocks.push(g);
  };
  ridge(-560, 150, -1250, -620, 95, 420, 3); ridge(-1150, -520, -2900, -1900, 190, 900, 11); ridge(-2500, -1700, -6800, -3700, 420, 2400, 23); ridge(620, 160, 1700, -240, 80, 500, 31); ridge(1800, -260, 5200, -900, 300, 1900, 43);
  // thorns and gorse, clear of the stage and of the view out to sea
  const spot = (type, x, z, size, seed, bloom) => ({ type, x, z, y: height(x, z), size, seed, bloom }), plants = [
    spot('tree', -31, 9, 4.6, 1), spot('tree', -37, 17, 5.4, 2), spot('tree', 34, 13, 4.2, 3), spot('tree', 45, 27, 5.6, 4), spot('tree', -52, 38, 5, 5), spot('tree', 58, 52, 6, 6),
    ...[[-26, 3, 1], [-28.5, 5.5, .8], [-34, 12, 1.2], [-41, 22, 1.4], [30, 7, .9], [32, 9.5, 1.2], [39, 20, 1.3], [48, 31, 1.5], [-23, -9, .6], [24, -8, .7], [-47, 33, 1.3], [52, 44, 1.6], [-20, 52, 1.2], [18, 58, 1.4], [27, 47, 1.1], [-33, 58, 1.5]].map(([x, z, r], i) => spot('bush', x, z, r, 20 + i, [.55, .15, .4][i % 3]))];
  /** Metres of open water around a point, 0 at the rock. Drives surf. */
  const shore = (x, z) => { const e = edge(x, z); let d = -e.d - water[Math.min(S, Math.round(e.i * 2))]; for (const [a, b, r, seed] of stacks) { const l = Math.hypot(x - a, z - b); if (l - r * 1.8 < d) d = Math.min(d, l - r * girth(Math.atan2(z - b, x - a), 0, 0, seed)); } return Math.max(0, d); };
  const far = mergeGeometries(rocks);

  const plain = tier === 'low' || tier === 'medium', mat = groundMaterial({ seaLevel, worn: !!worn, plain }), farMat = groundMaterial({ seaLevel, position: vec3(0), plain }), group = new THREE.Group(); group.name = 'Headland';
  const add = (g, name, cast, mt = mat) => { const m = new THREE.Mesh(g, mt); m.name = name; m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
  add(top, 'Cliff top', true); add(face, 'Cliff face', false);   // nothing a player sees lies in its shadow, and it was 77 thousand triangles in every cascade
  add(far, 'Stacks and far coast', false, farMat).frustumCulled = false;
  return { group, height, grassMask, edge: (x, z) => edge(x, z).d, shore, seaLevel, plants, material: mat, dispose() { top.dispose(); face.dispose(); far.dispose(); mat.dispose(); farMat.dispose(); } };
}
function mergeGeometries(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; } const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), ix = new Uint32Array(ni); let v = 0, i = 0;
  for (const g of list) { p.set(g.attributes.position.array, v * 3); n.set(g.attributes.normal.array, v * 3); const a = g.index.array; for (let k = 0; k < a.length; k++) ix[i++] = a[k] + v; v += g.attributes.position.count; g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}

/** Colour of the turf itself, shared by the ground and the blades growing from it. */
export const turfColor = /*@__PURE__*/ Fn(([xz]) => {
  const a = texture(tileTexture(), xz.div(53)).g, b = texture(tileTexture(), xz.div(11)).g, c = texture(tileTexture(), xz.div(23).add(.37)).r;
  const dry = smoothstep(.42, .7, a.mul(.6).add(b.mul(.4))), lush = vec3(.078, .125, .03), straw = vec3(.235, .195, .08);
  return mix(mix(lush, vec3(.118, .152, .04), c), straw, dry.mul(.72));
}, { xz: 'vec2', return: 'vec3' });

/** Turf on the flat, layered rock where it is steep, dark and glossy where the sea reaches. plain: a third fewer texture lookups, for weak cards: one set of joints, no lichen, no streaks. */
export function groundMaterial({ seaLevel = -36, position = null, worn = false, plain = false } = {}) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'Headland ground'; const T = tileTexture();
  const P = position ? varying(positionLocal, 'v_rock') : positionWorld, geo = normalWorldGeometry, dist = length(P.sub(cameraPosition)), near = smoothstep(60, 12, dist), mid = smoothstep(420, 90, dist);
  // rock is read from the two upright planes, turf from above
  const w = smoothstep(.35, .65, abs(geo.x).div(max(abs(geo.x).add(abs(geo.z)), .01))), side = mix(P.x, P.z, w), wall = (sx, sy, o = 0) => texture(T, vec2(side.div(sx).add(o), P.y.div(sy))), above = s => texture(T, P.xz.div(s));
  const slope = geo.y, flat = smoothstep(.55, .8, slope), big = mix(wall(41, 33), above(37), flat).toVar(), med = mix(wall(8.3, 7.1, .3), above(7.7), flat).toVar(), small = mix(wall(1.9, 1.6, .6), above(1.7), flat).toVar();
  const turf = smoothstep(.62, .82, slope.add(big.g.sub(.5).mul(.35)).add(med.a.sub(.5).mul(.3))).toVar();
  // beds of differing hardness, split by upright joints; both are thin dark lines where noise crosses its middle
  const lift = P.y.add(big.g.mul(5)).add(med.g.mul(.9)).toVar(), bed = texture(T, vec2(lift.div(23), .37)).toVar(), thin = texture(T, vec2(lift.div(4.1), side.div(190))).a, line = (v, k) => smoothstep(k, 0, abs(v.sub(.5)));
  const joint = (plain ? line(wall(13, 46, .13).g, .028) : max(line(wall(13, 46, .13).g, .028), line(wall(5.2, 17, .71).g, .03).mul(.8))).mul(mid.mul(.7).add(.3)).toVar(), seam = plain ? float(0) : line(texture(T, vec2(lift.div(9.5), side.div(420).add(.2))).a, .05).mul(.75), crack = max(joint, seam).toVar();
  const tone = mix(vec3(.105, .098, .09), vec3(.255, .232, .195), mix(float(.5), smoothstep(.32, .68, bed.g.mul(.6).add(thin.mul(.4))), smoothstep(900, 220, dist).mul(.85).add(.15))), warm = mix(tone, vec3(.2, .148, .1), smoothstep(.55, .72, big.r).mul(.45));
  const stone = warm.mul(med.a.mul(.5).add(.75)).mul(small.g.mul(.55).add(.72)).mul(crack.mul(-.62).add(1)).toVar();
  const lichen = smoothstep(.52, .68, med.g).mul(smoothstep(.15, .6, slope)), streak = plain ? null : smoothstep(.62, .78, wall(3.1, 40, .4).a).mul(smoothstep(.3, .0, slope)).mul(.35), rockCol = plain ? stone : mix(mix(stone, vec3(.2, .205, .12), lichen.mul(.55)), vec3(.42, .41, .37), streak.mul(smoothstep(.5, .7, big.b)));
  const tide = smoothstep(seaLevel + 6.5, seaLevel + 1.5, P.y.add(big.g.mul(3.5))).toVar();
  const mud = worn ? smoothstep(.3, .62, varying(attribute('worn', 'float'), 'v_worn').mul(.75).add(med.g.mul(.35)).add(small.a.mul(.25)).sub(.12)).toVar() : float(0);
  const grown = mix(turfColor(P.xz).mul(.78), vec3(.075, .055, .036), smoothstep(.55, .72, med.g.mul(.6).add(small.a.mul(.4))).mul(.8)).mul(mix(1, small.a.mul(.8).add(.6), near)), straw = smoothstep(.5, .72, med.g.mul(.55).add(small.a.mul(.3)).add(big.a.mul(.2))), soil = worn ? mix(grown, mix(vec3(.066, .047, .031), vec3(.2, .155, .078), straw.mul(.7)).mul(small.g.mul(.7).add(.6)), mud.mul(.88)) : grown;
  const base = mix(mix(rockCol, rockCol.mul(vec3(.26, .27, .24)), tide), soil, turf);
  const tilt = vec3(med.g.sub(.5), thin.sub(.5).mul(1.4), med.a.sub(.5)).mul(mid).add(vec3(small.g.sub(.5), small.b.sub(.4).mul(.6), small.a.sub(.5)).mul(near.mul(.9))), bump = tilt.mul(mix(1.25, .45, turf));
  const ws = weatherSurface({ color: base, roughness: mix(mix(float(.9), float(.38), tide), float(.96), turf), normal: geo.add(bump).normalize(), position: P, porosity: .9, puddles: turf.mul(-.75).add(1), sheen: turf.mul(-.7).add(1) });
  m.colorNode = ws.color; m.roughnessNode = ws.roughness; m.metalnessNode = float(0); m.normalNode = ws.normal.transformNormalByViewMatrix(cameraViewMatrix); m.aoNode = mix(crack.mul(-.55).add(1), float(1), turf);
  if (position) m.positionNode = tuck(positionLocal);
  return m;
}
