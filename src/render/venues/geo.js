import * as THREE from 'three/webgpu';
/**
 * Geometry toolkit for the venues. Every primitive is indexed, carries UVs in METRES (one texture repeat = whatever the material says a
 * metre is) and has chamfered hard edges whose normals are face weighted, so edges catch light like machined or worn real ones.
 */
const V = THREE.Vector3, TAU = Math.PI * 2;
const cache = new Map();
const memo = (key, make) => { let g = cache.get(key); if (!g) cache.set(key, g = make()); return g; };
/** Primitives are only templates that get copied into batches; drop them once a venue is built. */
export const clearGeoCache = () => cache.clear();

export function geoFrom(pos, nor, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos instanceof Float32Array ? pos : new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor instanceof Float32Array ? nor : new Float32Array(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv instanceof Float32Array ? uv : new Float32Array(uv), 2));
  g.setIndex(new THREE.BufferAttribute(idx instanceof Uint32Array ? idx : new Uint32Array(idx), 1));
  return g;
}

/** Box with its base centred on the origin (y 0..h). c = chamfer width. 44 triangles. */
export function chamferBox(w, h, d, c = .008) {
  c = Math.min(c, w * .49, h * .49, d * .49);
  return memo(`b${w.toFixed(4)},${h.toFixed(4)},${d.toFixed(4)},${c.toFixed(4)}`, () => {
    const P = [], N = [], U = [], I = [], H = [w / 2, h / 2, d / 2];
    const axes = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
    const put = (p, n, ax) => { // uv is projected along the axis `ax`
      P.push(p[0], p[1] + H[1], p[2]); N.push(n[0], n[1], n[2]);
      if (ax === 0) U.push(p[2], p[1] + H[1]); else if (ax === 1) U.push(p[0], p[2]); else U.push(p[0], p[1] + H[1]);
      return P.length / 3 - 1;
    };
    const unit = (a, s) => { const n = [0, 0, 0]; n[a] = s; return n; };
    const tri = (a, b, c2) => { // orient outward: compare with centroid
      const g = (i) => [P[i * 3], P[i * 3 + 1] - H[1], P[i * 3 + 2]], A = g(a), B = g(b), C = g(c2);
      const nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (nx * (A[0] + B[0] + C[0]) + ny * (A[1] + B[1] + C[1]) + nz * (A[2] + B[2] + C[2]) < 0) I.push(a, c2, b); else I.push(a, b, c2);
    };
    const quad = (a, b, c2, d2) => { tri(a, b, c2); tri(a, c2, d2); };
    for (const [a, b, e] of axes) for (const s of [-1, 1]) { // faces
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sb, se]) => { const p = [0, 0, 0]; p[a] = s * H[a]; p[b] = sb * (H[b] - c); p[e] = se * (H[e] - c); return put(p, unit(a, s), a); });
      quad(...q);
    }
    for (const [a, b, e] of axes) for (const sa of [-1, 1]) for (const sb of [-1, 1]) { // edge between faces a and b, running along e
      const mk = (onA, se) => { const p = [0, 0, 0]; p[a] = sa * (H[a] - (onA ? 0 : c)); p[b] = sb * (H[b] - (onA ? c : 0)); p[e] = se * (H[e] - c); return put(p, onA ? unit(a, sa) : unit(b, sb), a); };
      quad(mk(true, -1), mk(true, 1), mk(false, 1), mk(false, -1));
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { // corners
      const S = [sx, sy, sz], v = [0, 1, 2].map(a => { const p = [0, 1, 2].map(i => S[i] * (H[i] - (i === a ? 0 : c))); return put(p, unit(a, S[a]), 2); });
      tri(...v);
    }
    return geoFrom(P, N, U, I);
  });
}

/**
 * Surface of revolution around +Y. profile = [[r, y], ...] from bottom to top (outside on the right). Normals split where the profile turns
 * by more than `crease` degrees; chamfer the profile yourself or use cyl().
 */
export function lathe(profile, seg = 20, { crease = 35, arc = TAU, start = 0, wobble = null } = {}) {
  const n = profile.length, P = [], N = [], U = [], I = [], cr = Math.cos(crease * Math.PI / 180);
  const segN = []; for (let i = 0; i < n - 1; i++) { const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, dy) || 1; segN.push([dy / l, -dr / l]); }
  let len = 0;
  for (let i = 0; i < n - 1; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], L = Math.hypot(r1 - r0, y1 - y0); if (L < 1e-7) continue;
    const nn = (k, own) => { const o = segN[k]; if (!o) return own; const d = o[0] * own[0] + o[1] * own[1]; if (d < cr) return own; const a = o[0] + own[0], b = o[1] + own[1], l = Math.hypot(a, b); return [a / l, b / l]; };
    const na = nn(i - 1, segN[i]), nb = nn(i + 1, segN[i]), rm = Math.max(r0, r1), base = P.length / 3;
    for (let j = 0; j <= seg; j++) {
      const a = start + arc * j / seg, s = Math.sin(a), c = Math.cos(a), k = wobble ? wobble(a, y0) : 1, q = wobble ? wobble(a, y1) : 1;
      P.push(r0 * k * s, y0, r0 * k * c, r1 * q * s, y1, r1 * q * c); N.push(na[0] * s, na[1], na[0] * c, nb[0] * s, nb[1], nb[0] * c);
      U.push(a * rm, len, a * rm, len + L);
    }
    for (let j = 0; j < seg; j++) { const q = base + j * 2; if (r0 > 1e-6) I.push(q, q + 2, q + 1); if (r1 > 1e-6) I.push(q + 1, q + 2, q + 3); }
    len += L;
  }
  const g = geoFrom(P, N, U, I); return wobble ? creased(g, crease) : g;
}

/** Chamfered cylinder / cone frustum standing on y=0. */
export function cyl(r, h, seg = 16, { c = Math.min(.006, r * .3, h * .3), r2 = r, open = false } = {}) {
  return memo(`c${r},${h},${seg},${c},${r2},${open}`, () => lathe(open ? [[r, 0], [r2, h]] : c > 0 ? [[0, 0], [r - c, 0], [r, c], [r2, h - c], [r2 - c, h], [0, h]] : [[0, 0], [r, 0], [r2, h], [0, h]], seg));
}
/** Hollow ring / pipe collar. */
export const ring = (ro, ri, h, seg = 24, c = .004) => memo(`r${ro},${ri},${h},${seg},${c}`, () => lathe([[ri, h - c], [ri, c], [ri + c, 0], [ro - c, 0], [ro, c], [ro, h - c], [ro - c, h], [ri + c, h], [ri, h - c]], seg));
export function sphere(r, seg = 16, rows = 10, from = 0, to = 1) { return memo(`s${r},${seg},${rows},${from},${to}`, () => { const p = []; for (let i = 0; i <= rows; i++) { const a = -Math.PI / 2 + Math.PI * (from + (to - from) * i / rows); p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]); } return lathe(p, seg, { crease: 80 }); }); }

/** Round tube along points (array of Vector3 or [x,y,z]). Parallel transported frames, optional caps. */
export function tube(pts, r, seg = 8, { closed = false, caps = true } = {}) {
  const p = pts.map(q => q.isVector3 ? q : new V(...q)), n = p.length, P = [], N = [], U = [], I = [];
  const T = p.map((_, i) => { const a = p[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]; return b.clone().sub(a).normalize(); });
  let nrm = Math.abs(T[0].y) < .9 ? new V(0, 1, 0) : new V(1, 0, 0); nrm.addScaledVector(T[0], -nrm.dot(T[0])).normalize();
  const rad = typeof r === 'function' ? r : () => r; let len = 0; const rings = closed ? n + 1 : n, bin = new V(), o = new V();
  for (let i = 0; i < rings; i++) {
    const k = i % n; if (i) { len += p[k].distanceTo(p[(i - 1) % n]); nrm.addScaledVector(T[k], -nrm.dot(T[k])); if (nrm.lengthSq() < 1e-8) nrm.set(T[k].y, T[k].z, T[k].x); nrm.normalize(); }
    bin.crossVectors(T[k], nrm); const R = rad(i / (rings - 1));
    for (let j = 0; j <= seg; j++) { const a = TAU * j / seg; o.copy(nrm).multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a)); P.push(p[k].x + o.x * R, p[k].y + o.y * R, p[k].z + o.z * R); N.push(o.x, o.y, o.z); U.push(a * R, len); }
  }
  const s1 = seg + 1; for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) { const a = i * s1 + j; I.push(a, a + 1, a + s1, a + 1, a + s1 + 1, a + s1); }
  if (caps && !closed) for (const e of [0, 1]) {
    const i = e ? n - 1 : 0, t = T[i], s = e ? 1 : -1, b0 = P.length / 3; P.push(p[i].x, p[i].y, p[i].z); N.push(t.x * s, t.y * s, t.z * s); U.push(0, 0);
    for (let j = 0; j <= seg; j++) { const q = (e ? rings - 1 : 0) * s1 + j; P.push(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]); N.push(t.x * s, t.y * s, t.z * s); U.push(Math.cos(TAU * j / seg) * .02, Math.sin(TAU * j / seg) * .02); }
    for (let j = 0; j < seg; j++) e ? I.push(b0, b0 + 1 + j, b0 + 2 + j) : I.push(b0, b0 + 2 + j, b0 + 1 + j);
  }
  return geoFrom(P, N, U, I);
}
/** Straight bar between two points. */
export const bar = (a, b, r, seg = 8, caps = false) => tube([a, b], r, seg, { caps });
/** Polyline with rounded corners, for pipework and bent steel tube. */
export function rounded(pts, rad = .15, steps = 5) {
  const p = pts.map(q => q.isVector3 ? q : new V(...q)), out = [p[0].clone()];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1].clone().sub(p[i]), b = p[i + 1].clone().sub(p[i]), r = Math.min(rad, a.length() * .49, b.length() * .49); const s = p[i].clone().addScaledVector(a.normalize(), r), e = p[i].clone().addScaledVector(b.normalize(), r);
    for (let k = 0; k <= steps; k++) { const t = k / steps, u = 1 - t; out.push(new V(u * u * s.x + 2 * u * t * p[i].x + t * t * e.x, u * u * s.y + 2 * u * t * p[i].y + t * t * e.y, u * u * s.z + 2 * u * t * p[i].z + t * t * e.z)); }
  }
  out.push(p.at(-1).clone()); return out;
}
/** Hanging cable / rope between two points. */
export function sagPoints(a, b, sag, n = 12) { const A = new V(...a), B = new V(...b), out = []; for (let i = 0; i <= n; i++) { const t = i / n, p = A.clone().lerp(B, t); p.y -= sag * 4 * t * (1 - t); out.push(p); } return out; }
/** Smooth curve through points, resampled. */
export const spline = (pts, n = 32, tension = .5) => new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new V(...p)), false, 'catmullrom', tension).getPoints(n);

/** Extruded 2D shape (THREE.Shape, or [[x,y],...]) along +Z, centred in depth, with chamfered rims. Curved outlines get smooth normals. */
export function extrude(shape, depth, { bevel = .01, curve = 10, holes = [], crease = 30 } = {}) {
  const toShape = (s) => s instanceof THREE.Path ? s : new THREE.Shape(s.map(q => new THREE.Vector2(q[0], q[1])));
  const S = toShape(shape); for (const h of holes) S.holes.push(toShape(h));
  const b = Math.min(bevel, depth * .45), g = new THREE.ExtrudeGeometry(S, { depth: Math.max(1e-4, depth - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: curve, steps: 1 });
  g.translate(0, 0, -depth / 2 + b); return creased(g, crease);
}
/** Weld + crease normals + index. Side-wall UVs from ExtrudeGeometry are already metres. */
export function creased(g, deg = 30) {
  const p = g.attributes.position.array, u = g.attributes.uv.array, src = g.index?.array, n = src ? src.length : p.length / 3, at = src ? (i) => src[i] : (i) => i, cr = Math.cos(deg * Math.PI / 180), key = (i) => `${Math.round(p[i * 3] * 5e3)},${Math.round(p[i * 3 + 1] * 5e3)},${Math.round(p[i * 3 + 2] * 5e3)}`;
  const fn = new Float32Array(n), fa = new Float32Array(n / 3), at3 = new Map();
  for (let f = 0; f < n / 3; f++) {
    const a = at(f * 3) * 3, b = at(f * 3 + 1) * 3, c = at(f * 3 + 2) * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; fn[f * 3] = x / l; fn[f * 3 + 1] = y / l; fn[f * 3 + 2] = z / l; fa[f] = l;
    for (let k = 0; k < 3; k++) { const q = key(at(f * 3 + k)); let s = at3.get(q); if (!s) at3.set(q, s = []); s.push(f); }
  }
  const P = [], N = [], U = [], I = [], map = new Map();
  for (let f = 0; f < n / 3; f++) {
    if (fa[f] < 1e-12) continue;
    for (let k = 0; k < 3; k++) {
      const i = at(f * 3 + k), q = key(i); let x = 0, y = 0, z = 0; const fx = fn[f * 3], fy = fn[f * 3 + 1], fz = fn[f * 3 + 2];
      for (const o of at3.get(q)) { const d = fx * fn[o * 3] + fy * fn[o * 3 + 1] + fz * fn[o * 3 + 2]; if (d >= cr) { x += fn[o * 3] * fa[o]; y += fn[o * 3 + 1] * fa[o]; z += fn[o * 3 + 2] * fa[o]; } }
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const vk = `${q}|${Math.round(x * 200)},${Math.round(y * 200)},${Math.round(z * 200)}|${Math.round(u[i * 2] * 1e3)},${Math.round(u[i * 2 + 1] * 1e3)}`;
      let v = map.get(vk); if (v === undefined) { v = P.length / 3; map.set(vk, v); P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); N.push(x, y, z); U.push(u[i * 2], u[i * 2 + 1]); } I.push(v);
    }
  }
  return geoFrom(P, N, U, I);
}

/** Subdivided sheet in XZ (facing +Y), or any surface via fn(u,v) -> [x,y,z]. u,v in 0..1; uv scaled to su, sv metres. */
export function surface(nu, nv, fn, su = 1, sv = 1, { flip = false } = {}) {
  const P = [], U = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i / nu, j / nv); P.push(p[0], p[1], p[2]); U.push(i / nu * su, j / nv * sv); }
  const s = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * s + i; flip ? I.push(a, a + s, a + 1, a + 1, a + s, a + s + 1) : I.push(a, a + 1, a + s, a + 1, a + s + 1, a + s); }
  const g = geoFrom(P, new Float32Array(P.length), U, I); g.computeVertexNormals(); return g;
}
export const floorPlane = (w, d, nu = 1, nv = 1) => surface(nu, nv, (u, v) => [(u - .5) * w, 0, (.5 - v) * d], w, d);
export const wallPlane = (w, h, nu = 1, nv = 1) => surface(nu, nv, (u, v) => [(u - .5) * w, v * h, 0], w, h);

/** Corrugated iron sheet, w along x, h along y, facing +z. */
export const corrugated = (w, h, pitch = .076, depth = .018, bend = 0) => { const n = Math.max(4, Math.round(w / pitch) * 4); return surface(n, bend ? 6 : 1, (u, v) => { const x = (u - .5) * w; return [x, v * h, Math.sin(x / pitch * TAU) * depth / 2 + bend * (v * v)]; }, w, h); };

/** I-beam along +X from 0..len, centred in y/z. */
export function ibeam(len, h = .3, b = .2, tw = .014, tf = .02) {
  return memo(`i${len},${h},${b},${tw},${tf}`, () => { const x = b / 2, y = h / 2, w = tw / 2, f = y - tf; const g = extrude([[-x, -y], [x, -y], [x, -f], [w, -f], [w, f], [x, f], [x, y], [-x, y], [-x, f], [-w, f], [-w, -f], [-x, -f]], len, { bevel: .003 }); g.rotateY(Math.PI / 2); g.translate(len / 2, 0, 0); return g; });
}

/** Aluminium box truss along +X from 0..len, centred. size = outer chord spacing. */
export function trussGeo(len, size = .4, { r = .025, bay = size * 1.25, seg = 8, plates = true, sides = 4 } = {}) {
  return memo(`t${len.toFixed(3)},${size},${r},${bay},${seg},${plates},${sides}`, () => {
    const b = new Merge(), s = size / 2, n = Math.max(1, Math.round(len / bay)), l = len / n; const C = sides === 3 ? [[-s * .8, -s], [-s * .8, s], [s * .8, 0]] : [[-s, -s], [-s, s], [s, s], [s, -s]];
    for (const [y, z] of C) b.add(bar([0, y, z], [len, y, z], r, seg));
    const lr = r * .5; for (let k = 0; k < C.length; k++) { const A = C[k], B = C[(k + 1) % C.length]; for (let i = 0; i < n; i++) { const f = i & 1; b.add(bar([i * l, ...(f ? A : B)], [(i + 1) * l, ...(f ? B : A)], lr, 6)); if (i) b.add(bar([i * l, ...A], [i * l, ...B], lr, 5)); } }
    if (plates) { const step = Math.max(1, Math.round(3 / l)); for (let i = 0; i <= n; i += step) for (let k = 0; k < C.length; k++) { const A = C[k], B = C[(k + 1) % C.length]; b.add(bar([i * l, ...A], [i * l, ...B], r * .85, 6)); b.add(bar([i * l - .03, ...A], [i * l + .03, ...A], r * 1.35, seg, true)); } }
    return b.build();
  });
}

/** Oval chain hanging between two points (merged links). */
export function chain(a, b, { link = .09, wire = .011, sag = 0, seg = 5 } = {}) {
  const A = new V(...a), B = new V(...b), L = A.distanceTo(B) + sag * 2, n = Math.max(2, Math.round(L / (link * .74))), pts = sagPoints(a, b, sag, n), out = new Merge(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), t = new V(), tw = new THREE.Quaternion();
  const one = memo(`l${link},${wire},${seg}`, () => { const h = link / 2 - wire, w = link * .28, o = []; for (let i = 0; i < 10; i++) { const x = TAU * i / 10; o.push([Math.cos(x) * w, Math.sin(x) * h * .55 + Math.sign(Math.sin(x)) * h * .45, 0]); } return tube(o, wire, seg, { closed: true }); });
  for (let i = 0; i < n; i++) { t.copy(pts[i + 1]).sub(pts[i]).normalize(); q.setFromUnitVectors(new V(0, 1, 0), t); tw.setFromAxisAngle(new V(0, 1, 0), (i & 1) * Math.PI / 2 + .12 * Math.sin(i * 1.7)); q.multiply(tw); m.compose(pts[i].clone().lerp(pts[i + 1], .5), q, new V(1, 1, 1)); out.add(one, m); }
  return out.build();
}

/** Irregular lump: rock, slag, rubble. */
export function lump(r, seed = 1, squash = .7, detail = 1) {
  return memo(`k${r},${seed},${squash},${detail}`, () => { const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 1 + .28 * Math.sin(x * 3.1 + seed * 7.3) * Math.cos(z * 2.7 + seed * 3.1) + .18 * Math.sin(y * 5.3 + x * 4.1 + seed); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * squash, p.getZ(i) * k); } for (let i = 0; i < p.count; i++) { g.attributes.uv.setXY(i, p.getX(i) + p.getY(i) * .5, p.getZ(i) + p.getY(i) * .5); } return creased(g, 22); });
}

const _m = new THREE.Matrix4(), _nm = new THREE.Matrix3();
/** Append-only vertex store; the single place where geometry is transformed and concatenated. */
export class Merge {
  constructor(cap = 512) { this.p = new Float32Array(cap * 3); this.n = new Float32Array(cap * 3); this.u = new Float32Array(cap * 2); this.i = new Uint32Array(cap * 3); this.vc = 0; this.ic = 0; }
  #grow(v, i) {
    const up = (a, need) => { if (need <= a.length) return a; let l = a.length; while (l < need) l *= 2; const b = new a.constructor(l); b.set(a); return b; };
    this.p = up(this.p, (this.vc + v) * 3); this.n = up(this.n, (this.vc + v) * 3); this.u = up(this.u, (this.vc + v) * 2); this.i = up(this.i, this.ic + i);
  }
  add(g, m = null, uvScale = 1, uo = 0, vo = 0) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv?.array, ix = g.index?.array, v = p.length / 3, k = ix ? ix.length : v; this.#grow(v, k);
    const P = this.p, N = this.n, U = this.u, I = this.i, b = this.vc;
    if (m) {
      const e = m.elements; _nm.getNormalMatrix(m); const q = _nm.elements;
      for (let i = 0; i < v; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], o = (b + i) * 3; P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; const a = n[i * 3], c = n[i * 3 + 1], d = n[i * 3 + 2], nx = q[0] * a + q[3] * c + q[6] * d, ny = q[1] * a + q[4] * c + q[7] * d, nz = q[2] * a + q[5] * c + q[8] * d, l = Math.hypot(nx, ny, nz) || 1; N[o] = nx / l; N[o + 1] = ny / l; N[o + 2] = nz / l; }
    } else { P.set(p, b * 3); N.set(n, b * 3); }
    if (u) for (let i = 0; i < v; i++) { U[(b + i) * 2] = u[i * 2] * uvScale + uo; U[(b + i) * 2 + 1] = u[i * 2 + 1] * uvScale + vo; }
    const flip = m && m.determinant() < 0; if (ix) for (let i = 0; i < k; i += 3) { I[this.ic + i] = ix[i] + b; I[this.ic + i + 1] = ix[flip ? i + 2 : i + 1] + b; I[this.ic + i + 2] = ix[flip ? i + 1 : i + 2] + b; } else for (let i = 0; i < k; i++) I[this.ic + i] = b + i;
    this.vc += v; this.ic += k; return this;
  }
  build() { const g = geoFrom(this.p.slice(0, this.vc * 3), this.n.slice(0, this.vc * 3), this.u.slice(0, this.vc * 2), this.vc < 65535 ? new Uint16Array(this.i.subarray(0, this.ic)) : this.i.slice(0, this.ic)); if (this.vc < 65535) g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.i.subarray(0, this.ic)), 1)); return g; }
}
/** Merge several [geo, x,y,z, rx,ry,rz] tuples into one geometry. */
export function merged(list) { const b = new Merge(), e = new THREE.Euler(), q = new THREE.Quaternion(); for (const [g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of list) b.add(g, _m.compose(new V(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new V(1, 1, 1))); return b.build(); }

/** Pointed (equilateral-ish) gothic arch outline as points from left springing over the crown to the right springing. sharp 1 = equilateral. */
export function gothicArc(half, spring, rise, n = 14) {
  // two circle arcs through (±half, spring) meeting at (0, spring+rise)
  const R = (half * half + rise * rise) / (2 * half), out = [], cx = R - half, a1 = Math.asin(Math.min(1, rise / R));
  for (let i = 0; i <= n; i++) { const a = a1 * i / n; out.push([cx - R * Math.cos(a), spring + R * Math.sin(a)]); }
  for (let i = n - 1; i >= 0; i--) { const a = a1 * i / n; out.push([-(cx - R * Math.cos(a)), spring + R * Math.sin(a)]); }
  return out;
}
/** Closed outline of a gothic opening from sill to crown. */
export const gothicOpening = (cx, half, sill, spring, rise, n = 12) => { const a = gothicArc(half, spring, rise, n).map(([x, y]) => [x + cx, y]); return [[cx + half, sill], [cx - half, sill], ...a]; };
/**
 * Makes geometry safe for the voxel light and the temporal passes: a zero normal or a triangle without area normalises to NaN on the GPU,
 * and one NaN lights a whole aisle. Drops slivers, points stray normals up.
 */
export function healGeometry(geometry) {
  const p = geometry.attributes.position, n = geometry.attributes.normal, ix = geometry.index; if (!p) return geometry; let bad = 0;
  if (n) { for (let i = 0; i < n.count; i++) { const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)); if (!(l > 1e-3)) { n.setXYZ(i, 0, 1, 0); bad++; } } if (bad) n.needsUpdate = true; }
  if (ix && p.itemSize === 3 && !p.isInterleavedBufferAttribute) {
    const a = ix.array, P = p.array; let k = 0, cut = false;
    for (let i = 0; i + 2 < a.length; i += 3) {
      const A = a[i] * 3, B = a[i + 1] * 3, C = a[i + 2] * 3, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (x * x + y * y + z * z > 1e-15) { if (cut) { a[k] = a[i]; a[k + 1] = a[i + 1]; a[k + 2] = a[i + 2]; } k += 3; } else cut = true;
    }
    if (cut) { geometry.setIndex(new THREE.BufferAttribute(a.slice(0, k), 1)); }
  }
  return geometry;
}
