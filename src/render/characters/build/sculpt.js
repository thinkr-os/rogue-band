// Collects SDF parts, lofted cloth, trims and hardware into one skinned vertex soup with per-vertex surface parameters.
import { V, clamp, mix, ss, curve, U, noise } from './sdf.js';
import { polygonize, project, gradient } from './mesher.js';
import { FINER, lin } from './mats.js';
import { packShade } from './dye.js';
import { JOINTS, JI, PARENT, HALVES, halve, mirrorJoint } from './rig.js';
const { sin, cos, PI, sqrt, abs, max, min, hypot } = Math, TAU = PI * 2;

/** Lathe around Z. profile: [[r,z],...] walks from the outer bottom edge up and in towards the axis (surface on the right); creases sharper than ~40 degrees get split normals. */
export function lathe(prof, seg = 16) {
  const pos = [], nrm = [], idx = [], n = prof.length, sn = []; for (let i = 0; i + 1 < n; i++) { const dr = prof[i + 1][0] - prof[i][0], dz = prof[i + 1][1] - prof[i][1], l = sqrt(dr * dr + dz * dz) || 1; sn.push([dz / l, -dr / l]); }
  for (let i = 0; i + 1 < n; i++) {
    const blend = (a, b) => { if (!b || a[0] * b[0] + a[1] * b[1] < .76) return a; const x = a[0] + b[0], y = a[1] + b[1], l = sqrt(x * x + y * y); return [x / l, y / l]; }, A = blend(sn[i], sn[i - 1]), C = blend(sn[i], sn[i + 1]), o = pos.length / 3;
    for (let s = 0; s <= seg; s++) { const a = s / seg * TAU, c = cos(a), d = sin(a); pos.push(prof[i][0] * c, prof[i][0] * d, prof[i][1], prof[i + 1][0] * c, prof[i + 1][0] * d, prof[i + 1][1]); nrm.push(A[0] * c, A[0] * d, A[1], C[0] * c, C[0] * d, C[1]); }
    for (let s = 0; s < seg; s++) { const a = o + s * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  return { pos, nrm, idx };
}
export const dome = (r, h, seg = 10, k = 4) => lathe([...Array(k + 1)].map((_, i) => { const a = i / k * PI / 2; return [r * cos(a), h * sin(a)]; }), seg);
export const spike = (r, h, seg = 10) => lathe([[r * 1.15, -.002], [r * 1.15, .0015], [r, .003], [r * .82, h * .25], [r * .45, h * .62], [r * .1, h * .97], [0, h]], seg);
/** Tube along a path of points. r: number or fn(t). squash: section [w,h]. frames follow parallel transport or supplied normals. */
export function tubeMesh(path, r, sides = 6, { closed = false, section = [1, 1], normals = null, cap = true, ridges = 0, ridgeAmt = 0 } = {}) {
  const n = path.length, pos = [], nrm = [], idx = [], R = typeof r === 'function' ? r : () => r, at = i => closed ? path[(i + n) % n] : path[clamp(i, 0, n - 1)]; let N = null; const ts = [];
  for (let i = 0; i < n; i++) {
    const T = V.norm(V.sub(at(i + 1), at(i - 1))); if (normals) N = normals[i]; else if (!N) N = abs(T[1]) < .9 ? [0, 1, 0] : [1, 0, 0]; N = V.norm(V.sub(N, V.mul(T, V.dot(N, T)))); const Q = V.cross(T, N), t = n > 1 ? i / (n - 1) : 0, rad = R(t);
    for (let s = 0; s <= sides; s++) { const a = s / sides * TAU, w = 1 + (ridges ? ridgeAmt * (abs(cos(a * ridges * .5)) - .5) : 0), c = cos(a) * section[0] * w, d = sin(a) * section[1] * w; const p = V.add(path[i], V.add(V.mul(Q, c * rad), V.mul(N, d * rad))); pos.push(...p); const nn = V.norm(V.add(V.mul(Q, cos(a) / section[0]), V.mul(N, sin(a) / section[1]))); nrm.push(...nn); ts.push(t); }
  }
  const row = sides + 1, segs = closed ? n : n - 1; for (let i = 0; i < segs; i++) for (let s = 0; s < sides; s++) { const a = i * row + s, b = ((i + 1) % n) * row + s; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  if (cap && !closed) for (const e of [0, n - 1]) { const o = pos.length / 3, T = V.norm(V.sub(at(e + (e ? 0 : 1)), at(e + (e ? -1 : 0)))), d = e ? 1 : -1; pos.push(...path[e]); nrm.push(...V.mul(T, d)); ts.push(e ? 1 : 0); for (let s = 0; s <= sides; s++) { const q = (e * row + s) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); nrm.push(...V.mul(T, d)); ts.push(e ? 1 : 0); } for (let s = 0; s < sides; s++) e ? idx.push(o, o + 2 + s, o + 1 + s) : idx.push(o, o + 1 + s, o + 2 + s); }
  return { pos, nrm, idx, ts };
}
/** Bevelled plate from a convex outline (CCW, xy), z from 0 to h. */
export function plate(out, h, bev = .001) {
  const pos = [], nrm = [], idx = [], n = out.length; let cx = 0, cy = 0; for (const p of out) { cx += p[0] / n; cy += p[1] / n; }
  const inset = out.map((p, i) => { const a = out[(i + n - 1) % n], b = out[(i + 1) % n], d = V.norm([b[1] - a[1], a[0] - b[0], 0]); return [p[0] - d[0] * bev, p[1] - d[1] * bev, d]; });
  const ring = (P, z, f) => { const o = pos.length / 3; P.forEach((p, i) => { pos.push(p[0], p[1], z); nrm.push(...f(i)); }); return o; };
  const band = (a, b) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(a + i, a + j, b + i, a + j, b + j, b + i); } };
  const side = i => inset[i][2], tilt = i => V.norm([side(i)[0], side(i)[1], .8]);
  band(ring(out, 0, side), ring(out, h - bev, side)); band(ring(out, h - bev, tilt), ring(inset, h, tilt)); const c = pos.length / 3; pos.push(cx, cy, h); nrm.push(0, 0, 1); const t = ring(inset, h, () => [0, 0, 1]); for (let i = 0; i < n; i++) idx.push(c, t + i, t + (i + 1) % n);
  return { pos, nrm, idx };
}
export const roundRect = (w, h, r = .002, k = 3) => { const o = []; for (const [x, y, a] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]]) for (let i = 0; i <= k; i++) { const q = (a + 90 * i / k) * PI / 180; o.push([x * (w / 2 - r) + cos(q) * r, y * (h / 2 - r) + sin(q) * r]); } return o; };
export const ngon = (n, r, ph = 0) => [...Array(n)].map((_, i) => [cos(i / n * TAU + ph) * r, sin(i / n * TAU + ph) * r]);
export const merge = (...ms) => { const pos = [], nrm = [], idx = []; for (const m of ms) { const o = pos.length / 3; for (const v of m.pos) pos.push(v); for (const v of m.nrm) nrm.push(v); for (const i of m.idx) idx.push(i + o); } return { pos, nrm, idx }; };
export const moved = (m, t = [0, 0, 0], s = 1, R) => { const pos = m.pos.slice(), nrm = m.nrm.slice(); for (let i = 0; i < pos.length; i += 3) { let x = pos[i] * s, y = pos[i + 1] * s, z = pos[i + 2] * s, a = nrm[i], b = nrm[i + 1], c = nrm[i + 2]; if (R) { [x, y, z] = [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];[a, b, c] = [R[0] * a + R[1] * b + R[2] * c, R[3] * a + R[4] * b + R[5] * c, R[6] * a + R[7] * b + R[8] * c]; } pos[i] = x + t[0]; pos[i + 1] = y + t[1]; pos[i + 2] = z + t[2]; nrm[i] = a; nrm[i + 1] = b; nrm[i + 2] = c; } return { ...m, pos, nrm }; };
/** Belt buckle in stamp space: frame, bar and prong. */
export const buckle = (w, h, t = .004) => { const q = roundRect(w, h, min(w, h) * .22, 3).map(p => [p[0], p[1], t * .6]); return merge(tubeMesh(q, t, 6, { closed: true, section: [1, .7], normals: q.map(() => [0, 0, 1]) }), tubeMesh([[0, h / 2, t], [0, -h / 2, t]], t * .55, 5), tubeMesh([[0, 0, t * 1.5], [w * .3, 0, t * 2], [w * .55, 0, t * 1.2]], t * .5, 5)); };

const DUST = lin('#4a3f34'), lum = (c) => c[0] * .2126 + c[1] * .7152 + c[2] * .0722 + 1e-5;
const RIGID = (j) => { const i = typeof j === 'string' ? JI[j] : j; return (x, y, z, o) => { o.fill(0); o[0] = i; o[1] = 1; }; };

export class Sculpt {
  constructor(rig, weights, { detail = 1 } = {}) {
    this.rig = rig; this.w = weights; this.detail = detail; this.solids = []; this.bones = JOINTS.length; this.chains = []; this.sockets = {}; this.extra = {}; this.over = [];
    this.P = []; this.N = []; this.C = []; this.Mt = []; this.Fx = []; this.Si = []; this.Sw = []; this.Ix = []; this.Ao = []; this.jobs = []; this.Part = []; this.parts = 0; this.scale = {}; this.prof = []; this.Ro = []; this.Sh = []; this.wear = {};
  }
  get count() { return this.P.length / 3; }
  weightFn(w) { return !w ? this.w : typeof w === 'function' ? w : RIGID(w); }
  /** Append raw geometry. o: {w, paint(p,n,cur,out), mirror, ao} */
  mesh(m, mt, o = {}) {
    const n = m.pos.length / 3, W = this.weightFn(o.w), wt = new Float64Array(8), lived = this.rig.J.hips && !this.regions && !mt.m && !mt.emit && o.lived !== false ? min(1, mt.dirt * 1.8) : 0, grain = min(1, mt.scale * (FINER[mt.layer] || 1) / 32), s = { c: [0, 0, 0], r: 0, m: 0, str: 0, emit: 0, sheen: 0, coat: 0, layer: 0, ao: 1, role: 0, base: 1 }, own = lum(mt.col), p = [0, 0, 0], nn = [0, 0, 0];
    this.parts++; for (const sg of o.mirror ? [1, -1] : [1]) {
      const base = this.count;
      for (let i = 0; i < n; i++) {
        const q = i * 3; p[0] = m.pos[q]; p[1] = m.pos[q + 1]; p[2] = m.pos[q + 2]; nn[0] = m.nrm[q]; nn[1] = m.nrm[q + 1]; nn[2] = m.nrm[q + 2]; const cur = m.cur ? m.cur[i] : 0;
        s.c[0] = mt.col[0]; s.c[1] = mt.col[1]; s.c[2] = mt.col[2]; s.r = mt.r; s.m = mt.m; s.str = mt.str; s.emit = mt.emit; s.sheen = mt.sheen; s.coat = mt.coat; s.layer = mt.layer; s.ao = 1; s.role = mt.role || 0; s.base = own;
        if (m.cur) {
          const g = noise(p[0] * 31, p[1] * 31, p[2] * 31) * .5 + noise(p[0] * 80, p[1] * 80, p[2] * 80) * .3;
          if (mt.wear) { const e = ss(70, 330, cur + g * 160) * mt.wearAmt; for (let t = 0; t < 3; t++) s.c[t] = mix(s.c[t], mt.wear[t], e); s.r = mix(s.r, s.r * (mt.m ? .7 : 1.15), e); }
          const d = ss(-60, -320, cur + max(0, g) * 60) * mt.dirt; for (let t = 0; t < 3; t++) s.c[t] *= 1 - d * .8; s.r = min(1, s.r + d * .2); s.ao *= 1 - d * .35;
        }
        if (m.bow) { // folds of a sheet: light settles on the crests, never at the bottom of a valley
          const k = m.bow[i], q = k / (abs(k) + 20), f = 1 + (q > 0 ? .20 : .46) * q; for (let t = 0; t < 3; t++) s.c[t] *= f; if (q < 0) s.ao *= 1 + q * .34; else if (mt.wear) { const e = ss(.25, .8, q + .3 * noise(p[0] * 23, p[1] * 23, p[2] * 23)) * mt.wearAmt * .3; for (let t = 0; t < 3; t++) s.c[t] = mix(s.c[t], mt.wear[t], e); }
        } else if (lived && m.cur) { const q = cur / (abs(cur) + 70), f = 1 + (q > 0 ? .08 : .20) * q * lived; for (let t = 0; t < 3; t++) s.c[t] *= f; }
        if (lived) { // nothing on tour stays one colour: patches of wear and grease, street dust from the hem down
          const a = noise(p[0] * 3.3 + 7, p[1] * 3.3, p[2] * 3.3), b = noise(p[0] * 12, p[1] * 12 + 3, p[2] * 12), f = 1 + lived * (.15 * a + .10 * b), d = lived * .30 * ss(.52, .04, p[1] + .16 * a + .05 * b); for (let t = 0; t < 3; t++) s.c[t] = mix(s.c[t] * f, DUST[t] * .5, d); s.r = clamp(s.r + lived * (.07 * b + .05 * a) + d * .25, .03, 1); s.coat *= 1 - d;
        }
        o.paint?.(p, nn, cur, s, i, m);
        W(p[0], p[1], p[2], wt, i, m);
        this.P.push(p[0] * sg, p[1], p[2]); this.N.push(nn[0] * sg, nn[1], nn[2]); this.C.push(s.c[0], s.c[1], s.c[2]); this.Ao.push(s.ao * (o.ao ?? 1)); this.Part.push(this.parts); this.Ro.push(s.role); this.Sh.push(packShade(lum(s.c) / s.base)); this.Mt.push(s.r, s.m, s.layer / 16, s.str); this.Fx.push(s.sheen, s.coat, s.emit / 4, grain);
        for (let k = 0; k < 4; k++) { const b = wt[k * 2]; this.Si.push(sg < 0 && b < JOINTS.length ? mirrorJoint[b] : b); this.Sw.push(wt[k * 2 + 1]); }
      }
      for (let i = 0; i < m.idx.length; i += 3) sg > 0 ? this.Ix.push(base + m.idx[i], base + m.idx[i + 1], base + m.idx[i + 2]) : this.Ix.push(base + m.idx[i], base + m.idx[i + 2], base + m.idx[i + 1]);
    }
  }
  /** SDF part. o: {h voxel, box, w, paint, mirror (model x>0 side only), occlude (default true), under: [sdf] hides what lies beneath} */
  part(f, mt, o = {}) {
    const T0 = performance.now(), h = (o.h || .008) * this.detail, b = o.box || (f.b && [f.b[0] - f.b[3], f.b[1] - f.b[3], f.b[2] - f.b[3], f.b[0] + f.b[3], f.b[1] + f.b[3], f.b[2] + f.b[3]]); if (!b) throw new Error('part needs a box');
    const m = polygonize(f, b.map((v, i) => i < 3 ? v - h * 2 : v + h * 2), h, { smooth: o.smooth ?? 1 });
    if (o.under) { const u = U(...[].concat(o.under)), d = o.depth ?? .014, hid = new Uint8Array(m.n); for (let i = 0; i < m.n; i++) hid[i] = u(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]) < -d ? 1 : 0; m.idx = m.idx.filter((_, i) => { const t = i - i % 3; return !(hid[m.idx[t]] && hid[m.idx[t + 1]] && hid[m.idx[t + 2]]); }); compact(m); }
    if (o.occlude !== false) { const q = o.occ || f, g = o.mirror ? Object.assign((x, y, z) => q(abs(x), y, z), q.b ? { b: [0, q.b[1], q.b[2], abs(q.b[0]) + q.b[3]] } : {}) : q; this.solids.push(g); }
    this.mesh(m, mt, o); this.prof.push([o.name || this.prof.length, Math.round(performance.now() - T0), m.idx.length / 3]); return f;
  }
  /** How far out everything made so far reaches at height y, seen from above: (angle, 0 = front, + = their left) → radius around (0, cz). Counts what hangs on the torso, sheets included, and leaves the arms out: made for whatever goes on over the clothes. */
  outline(y, { h = .02, cz = 0, n = 48, joints = ['hips', 'spine1', 'spine2', 'chest', 'neck', 'clavL', 'clavR'], min: low = .04 } = {}) {
    const R = new Float64Array(n), on = new Uint8Array(256); for (const j of joints) on[JI[j]] = 1; for (const c of this.chains) if (on[c.attach]) for (let k = 0; k + 1 < c.pts.length; k++) on[c.bone + k] = 1;
    for (let i = 0; i < this.count; i++) { if (abs(this.P[i * 3 + 1] - y) > h) continue; let w = 0; for (let k = 0; k < 4; k++) if (on[this.Si[i * 4 + k]]) w += this.Sw[i * 4 + k]; if (w < .6) continue; const x = this.P[i * 3], z = this.P[i * 3 + 2] - cz, r = hypot(x, z), a = Math.round((Math.atan2(x, z) / TAU + 1) * n) % n; if (r > R[a]) R[a] = r; }
    for (let q = 0; q < n && R.some(r => !r); q++) { const O = R.slice(); for (let i = 0; i < n; i++) if (!O[i]) { const a = O[(i + n - 1) % n], b = O[(i + 1) % n]; R[i] = a && b ? (a + b) / 2 : a || b; } } for (let i = 0; i < n; i++) R[i] = max(R[i], low);
    return (a) => { const x = ((a / TAU) % 1 + 1) % 1 * n, i = Math.floor(x) % n, t = x - Math.floor(x); return mix(R[i], R[(i + 1) % n], t); };
  }
  /** Points along a curve laid on a surface, with normals. */
  lay(f, pts, { sub = 6, lift = 0, closed = false } = {}) { return curve(pts, sub, closed).map(p => { const s = project(f, p); return { p: V.mad(s.p, s.n, lift), n: s.n }; }); }
  /** Piping, cords, zips, veins: round tube laid on a surface. */
  cord(f, pts, r, mt, o = {}) { const L = this.lay(f, pts, { lift: r * .4, ...o }); this.mesh(tubeMesh(L.map(q => q.p), o.radius || r, o.sides || 6, { closed: o.closed, normals: L.map(q => q.n), section: o.section }), mt, o); return L; }
  /** Where a guitar strap lies: rays from inside the torso out to the clothes, over the left shoulder and down across the back. */
  strapPath(body) {
    const J = this.rig.J, sx = this.rig.prop.shoulder * .62, sh = [sx, J.armL[1] - .055, -.018], out = [], g = [0, 0, 0], C = J.chest[1], M = J.spine2[1];
    const cast = (o, d, far, lift, a, b = a, w = 0) => { d = V.norm(d); let s = far; for (let i = 0; i < 80 && s > 0; i++) { const q = body(o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s); if (q < .001) break; s -= max(q * .8, .001); } s += lift; for (const c of this.over) { const e = V.sub(c, o), t = V.dot(e, d); if (t > s - .012 && V.dist(e, V.mul(d, t)) < .045) s = max(s, t + .014); } const p = V.mad(o, d, s); gradient(body, p[0], p[1], p[2], .035, g); out.push({ p, n: V.norm(V.add(V.norm(g), d)), a, b, w }); }, arc = (deg, a, b, w, x = 1) => cast([sx * x, sh[1], sh[2]], [0, sin(deg * PI / 180), cos(deg * PI / 180)], .17, .012, a, b, w);
    cast([sx * 1.12, C - .01, 0], [0, 0, 1], .5, .018, 'chest'); cast([sx * 1.08, C + .065, 0], [0, 0, 1], .5, .016, 'chest'); arc(38, 'chest', 'clavL', .3); arc(68, 'chest', 'clavL', .5); arc(98, 'chest', 'clavL', .5, .98); arc(126, 'chest', 'clavL', .4, .88); arc(154, 'chest', 'clavL', .2, .70);
    cast([sx * .42, C + .045, 0], [0, 0, -1], .5, .012, 'chest'); cast([-sx * .06, (C + M) / 2 + .015, 0], [0, 0, -1], .5, .012, 'chest', 'spine2', .4); cast([-sx * .56, M, 0], [0, 0, -1], .5, .012, 'spine2'); cast([-sx * .3, M - .06, 0], [-1, 0, -.75], .42, .012, 'spine2', 'spine1', .5); cast([0, J.spine1[1] + .03, 0], [-1, 0, .10], .30, .012, 'spine1'); return out;
  }
  /** Flat strap/belt with rounded edges following a surface. */
  strap(f, pts, w, t, mt, o = {}) {
    const L = this.lay(f, pts, { sub: 8, lift: t * .5, ...o }), n = L.length, sec = roundRect(w, t, t * .45, 2), pos = [], nrm = [], idx = [], K = sec.length, cl = o.closed;
    for (let i = 0; i < n; i++) { const a = L[cl ? (i + n - 1) % n : max(0, i - 1)].p, b = L[cl ? (i + 1) % n : min(n - 1, i + 1)].p, T = V.norm(V.sub(b, a)); let N = L[i].n; N = V.norm(V.sub(N, V.mul(T, V.dot(N, T)))); const Q = V.cross(N, T); sec.forEach((s, k) => { pos.push(...V.add(L[i].p, V.add(V.mul(Q, s[0]), V.mul(N, s[1])))); const a = sec[(k + K - 1) % K], c = sec[(k + 1) % K], d = V.norm([c[1] - a[1], a[0] - c[0], 0]); nrm.push(...V.norm(V.add(V.mul(Q, d[0]), V.mul(N, d[1])))); }); }
    for (let i = 0; i < (cl ? n : n - 1); i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K, c = ((i + 1) % n) * K + k, d = ((i + 1) % n) * K + (k + 1) % K; idx.push(a, b, c, b, d, c); }
    if (!cl) for (const e of [0, n - 1]) for (let k = 1; k < K - 1; k++) e ? idx.push(e * K, e * K + k, e * K + k + 1) : idx.push(0, k + 1, k);
    this.mesh({ pos, nrm, idx }, mt, o); return L;
  }
  /** Rigid hardware on a surface: local +Z = normal, +Y = up. */
  stamp(f, at, m, mt, o = {}) {
    const s = o.raw ? { p: at, n: o.n || [0, 0, 1] } : project(f, at); this.place(m, s.p, s.n, mt, o); return s;
  }
  place(m, p, n, mt, o = {}) {
    let up = o.up || [0, 1, 0]; const Z = V.norm(n); let X = V.cross(up, Z); if (V.len(X) < .01) X = V.cross([0, 0, 1], Z); X = V.norm(X); let Y = V.cross(Z, X); if (o.roll) { const c = cos(o.roll * PI / 180), d = sin(o.roll * PI / 180);[X, Y] = [V.add(V.mul(X, c), V.mul(Y, d)), V.add(V.mul(X, -d), V.mul(Y, c))]; }
    const R = [X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]], W = this.weightFn(o.w), wt = new Float64Array(8); W(p[0], p[1], p[2], wt, 0, m); this.mesh(moved(m, V.mad(p, Z, o.lift || 0), o.scale || 1, R), mt, { ...o, w: (x, y, z, out) => out.set(wt) });
  }
  /** Row of stitches along a laid curve. */
  stitches(f, pts, { len = .008, gap = .007, r = .0014, sub = 8, closed, across = false } = {}, mt, o = {}) {
    const L = this.lay(f, pts, { sub, closed, lift: r * .3 }); let acc = 0; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], d = V.dist(a.p, b.p); acc += d; if (acc < len + gap) continue; acc = 0; let T = V.norm(V.sub(b.p, a.p)); if (across) T = V.norm(V.cross(T, b.n)); const e = V.mul(T, len / 2); this.mesh(tubeMesh([V.sub(b.p, e), V.mad(b.p, b.n, r * .8), V.add(b.p, e)], r, 5, { normals: [b.n, b.n, b.n] }), mt, o); }
  }
  /** Two-sided cloth sheet from pos(u,v). weights via (u,v). Rims are closed. */
  sheet(fn, nu, nv, mt, { thick = .005, w, paint, closedU = false, ao, back = null, pipe = null, mirrorX = false } = {}) {
    nu = max(4, Math.round(nu / this.detail)); nv = max(3, Math.round(nv / this.detail)); const row = nu + 1, A = [], NN = [], uv = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) A.push(fn(i / nu, j / nv));
    const e = 1e-3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, a = fn(closedU ? u - e : max(0, u - e), v), b = fn(closedU ? u + e : min(1, u + e), v), c = fn(u, max(0, v - e)), d = fn(u, min(1, v + e)); NN.push(V.norm(V.cross(V.sub(d, c), V.sub(b, a)))); }
    const pos = [], nrm = [], idx = [], n = A.length, UV = [], tk = typeof thick === 'function' ? thick : () => thick;
    for (const s of [1, -1]) for (let i = 0; i < n; i++) { const u = (i % row) / nu, v = Math.floor(i / row) / nv; pos.push(...V.mad(A[i], NN[i], s * tk(u, v) / 2)); nrm.push(...V.mul(NN[i], s)); UV.push([u, v, s]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; idx.push(a, c, b, b, c, d, a + n, b + n, c + n, b + n, d + n, c + n); }
    const rim = (list, dir) => { const o = pos.length / 3; list.forEach(i => { for (const s of [1, -1]) { const q = (s > 0 ? i : i + n) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); nrm.push(...dir(i)); UV.push([...UV[i].slice(0, 2), 0]); } }); for (let k = 0; k + 1 < list.length; k++) { const a = o + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } };
    const along = (di) => (i) => V.norm(V.sub(A[i], A[clamp(i + di, 0, n - 1)])), rows = (j) => [...Array(row).keys()].map(i => j * row + i), cols = (i) => [...Array(nv + 1).keys()].map(j => j * row + i);
    rim(rows(nv), along(-row)); rim(rows(0), along(row)); if (!closedU) { rim(cols(0), along(1)); rim(cols(nu), along(-1)); }
    const at = (i, j) => (j < 0 || j > nv) ? -1 : closedU ? j * row + ((i % nu) + nu) % nu : i < 0 || i > nu ? -1 : j * row + i, bend = (i, a, b) => { if (a < 0 || b < 0) return 0; const n = NN[i], p = A[i], x = A[a], y = A[b]; let d = 0, h = 0; for (let t = 0; t < 3; t++) { d += ((x[t] + y[t]) / 2 - p[t]) * n[t]; h += (x[t] - y[t]) ** 2; } return -8 * d / max(h, 1e-6); };
    const bow = new Float32Array(pos.length / 3); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = j * row + i, k = bend(q, at(i - 1, j), at(i + 1, j)) * .5 + bend(q, at(i - 2, j), at(i + 2, j)) * .5 + bend(q, at(i, j - 1), at(i, j + 1)) * .7; bow[q] = k; bow[q + n] = -k; }
    const p2 = (p, q, c, s, i) => { if (UV[i][2] < 0) { s.ao *= .55; if (back) { s.c[0] = back.col[0]; s.c[1] = back.col[1]; s.c[2] = back.col[2]; s.r = back.r; s.layer = back.layer; s.sheen = back.sheen; s.coat = back.coat; s.role = back.role || 0; s.base = lum(back.col); } } paint?.(p, q, c, s, UV[i][0], UV[i][1], UV[i][2]); };
    this.mesh({ pos, nrm, idx, cur: null, bow }, mt, { w: typeof w === 'function' ? (x, y, z, out, i) => w(UV[i][0], UV[i][1], out, x, y, z) : w, paint: p2, ao, mirror: mirrorX });
    if (pipe) { const run = (n, uv, closed) => { const Q = [...Array(n + (closed ? 0 : 1))].map((_, i) => uv(i / n)), T = tubeMesh(Q.map(q => fn(q[0], q[1])), pipe.r || .003, 5, { closed }); this.mesh(T, pipe.mat, { w: typeof w === 'function' ? (x, y, z, out, i, tb) => { const q = Q[Math.round(tb.ts[i] * (Q.length - 1))]; // by position, not by index: the caps come after the rings
        w(q[0], q[1], out, x, y, z); } : w, ao: .9, mirror: mirrorX }); }; run(nu, t => [t, 1], closedU); if (!closedU && pipe.front !== false) { run(Math.round(nv * 1.5), t => [0, t]); run(Math.round(nv * 1.5), t => [1, t]); } }
  }
  /** Simulated chain. pts: bind points. Returns first bone index; bone k spans pts[k]..pts[k+1]. */
  chain(name, attach, pts, o = {}) { const c = { name, attach: JI[attach] ?? attach, bone: this.bones, pts: pts.map(p => p.slice()), stiff: .2, damp: .92, grav: 1, rad: .012, ...o }; this.bones += pts.length - 1; this.chains.push(c); return c; }
  /** Weights along one chain by parameter t in 0..1. */
  static along(c, t, out, k = 0, w = 1) { const M = c.pts.length - 1, m = clamp(t) * M - .5, i = Math.floor(m), f = ss(0, 1, m - i), a = clamp(i, 0, M - 1), b = clamp(i + 1, 0, M - 1); out[k * 2] = c.bone + a; out[k * 2 + 1] = w * (1 - f); out[k * 2 + 2] = c.bone + b; out[k * 2 + 3] = w * f; }
  /** Enlarge everything bound to a joint about its pivot (stylised heads and hands without re-authoring). */
  enlarge() {
    const { J } = this.rig, P = this.P; for (const n in this.scale) {
      const s = this.scale[n], o = J[n], ids = new Set([JI[n]]); let grew = true; while (grew) { grew = false; for (let i = 0; i < JOINTS.length; i++) if (!ids.has(i) && ids.has(PARENT[i])) { ids.add(i); grew = true; } }
      for (const c of this.chains) if (ids.has(c.attach)) for (let k = 0; k + 1 < c.pts.length; k++) ids.add(c.bone + k);
      for (let i = 0; i < P.length / 3; i++) { let w = 0; for (let k = 0; k < 4; k++) if (ids.has(this.Si[i * 4 + k])) w += this.Sw[i * 4 + k]; if (w > 0) for (let t = 0; t < 3; t++) P[i * 3 + t] += (P[i * 3 + t] - o[t]) * (s - 1) * w; }
      for (const c of this.chains) if (ids.has(c.attach)) c.pts = c.pts.map(p => p.map((v, t) => o[t] + (v - o[t]) * s));
      for (const i of ids) { const q = J[JOINTS[i]]; if (q) J[JOINTS[i]] = q.map((v, t) => o[t] + (v - o[t]) * s); } if (n === 'handL') for (const f of Object.values(this.rig.hand.fingers)) { f.pts = f.pts.map(p => p.map((v, t) => o[t] + (v - o[t]) * s)); f.r *= s; }
      for (const k in this.sockets) if (ids.has(JI[this.sockets[k].joint])) this.sockets[k].p = this.sockets[k].p.map((v, t) => o[t] + (v - o[t]) * s);
    }
  }
  /** o.halves: bend the joints over helper bones (data.half = index of the first one; whoever poses the skeleton has to turn them). */
  finish({ halves = false } = {}) {
    const T0 = performance.now(), n = this.count, P = this.P, N = this.N, world = U(...this.solids), ao = this.Ao, col = new Uint8Array(n * 4), mt = new Uint8Array(n * 4), fx = new Uint8Array(n * 4), half = halves ? this.bones : -1, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), tan = new Int8Array(n * 4), worn = !!this.rig.J.hips;
    if (this.chains.some(c => c.ring && c.legs)) for (const c of this.chains) if (c.legs && !c.ring) c.rad += .020; // what dangles over a skirt lies on the cloth, not under it
    const vi = new Int32Array(4), vw = new Float64Array(4); if (halves && (this.bones += HALVES.length) > 256) throw new Error('more bones than a byte can count');
    const H = [[.13, .24], [.045, .35], [.014, .55]], b8 = (v) => clamp(Math.round(v * 255), 0, 255);
    for (let i = 0; i < n; i++) {
      const q = i * 3, x = P[q], y = P[q + 1], z = P[q + 2], a = N[q], b = N[q + 1], c = N[q + 2]; let o = 0; /* widest first: with that much air nothing nearer can be in the way */ for (const [h, w] of H) { const d = world(x + a * h, y + b * h, z + c * h); if (d >= h) break; o += w * clamp(1 - d / h); } const A = clamp(ao[i] * (1 - o * .92), .04, 1), e = this.Fx[i * 4 + 2] > 0 && !this.regions;
      for (let k = 0; k < 3; k++) col[i * 4 + k] = b8(sqrt(clamp(this.C[q + k]))); col[i * 4 + 3] = b8(e ? 1 : A);
      for (let k = 0; k < 4; k++) { mt[i * 4 + k] = b8(this.Mt[i * 4 + k]); fx[i * 4 + k] = b8(this.Fx[i * 4 + k]); vi[k] = this.Si[i * 4 + k]; vw[k] = this.Sw[i * 4 + k]; } if (halves) halve(vi, vw, half); for (let k = 0; k < 4; k++) si[i * 4 + k] = vi[k];
      let left = 255; for (let k = 3; k > 0; k--) { const w = b8(vw[k]); sw[i * 4 + k] = w; left -= w; } sw[i * 4] = max(0, left);
      const flat = abs(b) > .8, e2 = flat ? -a : b, tx = (flat ? 1 : 0) + a * e2, ty = (flat ? 0 : -1) + b * e2, tz = c * e2, tl = 127 / (sqrt(tx * tx + ty * ty + tz * tz) || 1); tan[i * 4] = Math.round(tx * tl); tan[i * 4 + 1] = Math.round(ty * tl); tan[i * 4 + 2] = Math.round(tz * tl); tan[i * 4 + 3] = worn && this.Ro[i] ? this.Ro[i] * 16 : 127; // the fourth number of a tangent is free: 16 per role, 127 = none, for patterns drawn by the material
    }
    if (this.rig.J.hips) { // how far the clothes stand off the spine, for hanging a guitar, and the strap's way around the torso
      const J = this.rig.J, body = this.collider || world, ray = (x, y, d) => { let z = .5 * d; for (let i = 0; i < 60 && z * d > -.1; i++) { const q = body(x, y, z); if (q < .001) break; z -= max(q * .8, .001) * d; } return z; };
      let f = 0; for (const x of [-.14, -.07, 0, .07, .14]) for (const y of [J.hips[1] + .02, J.spine1[1], J.spine2[1]]) f = max(f, ray(x, y, 1)); let up = 0; for (const x of [-.1, 0, .1]) up = max(up, ray(x, J.chest[1] + .05, 1)); this.extra.front = f; this.extra.chest = up;
      this.extra.strap = this.strapPath(body);
    }
    this.prof.push(['sheets+trim', 0, this.Ix.length / 3 - this.prof.reduce((a, p) => a + p[2], 0)], ['finish', Math.round(performance.now() - T0), n]); this.enlarge();
    return { prof: this.prof, pos: new Float32Array(P), nrm: new Float32Array(N), tan, col, mt, fx, si, sw, idx: new Uint32Array(this.Ix), bones: this.bones, half, part: new Uint16Array(this.Part), ...(worn ? { role: new Uint8Array(this.Ro), shade: new Uint8Array(this.Sh) } : {}), chains: this.chains, sockets: this.sockets, extra: this.extra };
  }
}
function compact(m) { const map = new Int32Array(m.n).fill(-1); let n = 0; const pos = [], nrm = [], cur = []; for (let i = 0; i < m.idx.length; i++) { const v = m.idx[i]; if (map[v] < 0) { map[v] = n++; pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); nrm.push(m.nrm[v * 3], m.nrm[v * 3 + 1], m.nrm[v * 3 + 2]); cur.push(m.cur[v]); } m.idx[i] = map[v]; } m.pos = pos; m.nrm = nrm; m.cur = cur; m.n = n; }
export { project, gradient, JI };
