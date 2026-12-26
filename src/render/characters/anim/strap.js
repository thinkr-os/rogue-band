// Guitar strap: a ribbon skinned to a dozen control frames that run from pin to pin around the torso.
import * as THREE from 'three/webgpu';
import { JI } from '../build/rig.js';
import { Sculpt, buckle, moved, plate, roundRect } from '../build/sculpt.js';
import { M, tint } from '../build/mats.js';
import { figureGeometry } from '../material.js';
import { skinned } from '../figure.js';
import { qpair, qid, vset, vsub, vnorm, vlerp } from './quat.js';
const NB = 24, W = .058, T = [0, 0, 0], T2 = [0, 0, 0], D = [0, 0, 0], N = [0, 0, 0], q = qid();
let geo = null;
function geometry() {
  if (geo) return geo; const S = new Sculpt({ J: {}, prop: {} }, () => { }); S.scale = {}; const wt = (x, y, z, o) => { const m = Math.max(0, Math.min(NB - 1.001, x / .1)), i = Math.floor(m), f = m - i; o.fill(0); o[0] = i; o[1] = 1 - f; o[2] = i + 1; o[3] = f; };
  const pos = [], nrm = [], idx = [], n = (NB - 1) * 3, prof = [[-1, -.0015, -1, 0], [-1, .0015, -1, .4], [-.93, .0028, -.3, 1], [.93, .0028, .3, 1], [1, .0015, 1, .4], [1, -.0015, 1, 0], [.93, -.0020, 0, -1], [-.93, -.0020, 0, -1]], K = prof.length;
  for (let i = 0; i <= n; i++) { const x = i / n * (NB - 1) * .1, e = Math.min(1, .35 + Math.min(i, n - i) * .14); for (const [y, z, a, c] of prof) { pos.push(x, y * W / 2 * e, z); nrm.push(0, a, c); } } for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K; idx.push(a, a + K, b, b, a + K, b + K); }
  S.mesh({ pos, nrm, idx }, tint(M.blackLeather, { hex: '#1c1412', scale: 10 }), { w: wt }); const st = tint(M.brass, { r: .3 });
  for (let i = 2; i < (NB - 1) * 2 - 1; i++) for (const s of [1, -1]) S.mesh(moved(plate(roundRect(.0085, .0085, .002, 2).map(p => [(p[0] + p[1]) * .7, (p[1] - p[0]) * .7]), .0045, .002), [i * .05, s * W * .30, .0024]), st, { w: wt }); S.mesh(moved(buckle(.05, .07, .0036), [.42, 0, .003]), M.steel, { w: wt }); S.mesh(moved(plate(roundRect(.02, .066, .004), .006, .002), [.50, 0, 0]), tint(M.blackLeather, { hex: '#120d0c' }), { w: wt });
  return geo = figureGeometry(S.finish());
}
export class Strap {
  constructor(solver, hold, material) { this.b = solver.b; this.hold = hold; this.mesh = skinned(geometry(), material, NB); this.pts = solver.fig.data.extra.strap; this.P = Array.from({ length: this.pts.length + 2 }, () => [0, 0, 0]); this.N = this.P.map(() => [0, 0, 1]); this.s = new Float64Array(this.P.length); }
  /** gp(o, p): guitar space to local. */
  update(gp, gq, rot) {
    const b = this.b, { P, N: Nn, s: L } = this, n = this.pts.length, m = n + 1; gp(P[0], this.hold.strapA); gp(P[m], this.hold.strapB);
    for (let i = 0; i < n; i++) { const y = this.pts[i], A = JI[y.a], B = JI[y.b], o = P[i + 1]; b.point(o, A, y.p); rot(Nn[i + 1], b.w[A], y.n); if (y.w) { b.point(T, B, y.p); vlerp(o, o, T, y.w); rot(T, b.w[B], y.n); vlerp(Nn[i + 1], Nn[i + 1], T, y.w); } vnorm(Nn[i + 1], Nn[i + 1]); } rot(Nn[0], gq, vset(N, 0, .5, .6)); rot(Nn[m], gq, vset(N, -1, .2, .2));
    L[0] = 0; for (let i = 1; i <= m; i++) L[i] = L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
    const s = this.mesh.skeleton.next, at = (o, A, d) => { let i = 0; while (i < m - 1 && L[i + 1] < d) i++; const h = L[i + 1] - L[i] || 1e-6, f = Math.max(0, Math.min(1, (d - L[i]) / h)), f2 = f * f, f3 = f2 * f, p1 = A[i], p2 = A[i + 1], p0 = A[Math.max(0, i - 1)], p3 = A[Math.min(m, i + 2)], h0 = i ? L[i + 1] - L[i - 1] : h, h1 = i < m - 1 ? L[i + 2] - L[i] : h; for (let k = 0; k < 3; k++) o[k] = (2 * f3 - 3 * f2 + 1) * p1[k] + (f3 - 2 * f2 + f) * h * (p2[k] - p0[k]) / h0 + (3 * f2 - 2 * f3) * p2[k] + (f3 - f2) * h * (p3[k] - p1[k]) / h1; return o; };
    for (let i = 0; i < NB; i++) { const d = i / (NB - 1) * L[m]; at(T, P, d); at(T2, P, Math.min(L[m], d + .03)); at(D, P, Math.max(0, d - .03)); vsub(D, T2, D); at(N, Nn, d); qpair(q, X, Z, D, N); mat(s, i, q, T, i * .1); }
  }
}
const X = [1, 0, 0], Z = [0, 0, 1];
export function mat(m, i, q, p, bx = 0, by = 0, bz = 0) { const o = i * 16, x = q[0], y = q[1], z = q[2], w = q[3], a = 1 - 2 * (y * y + z * z), d = 2 * (x * y - z * w), e = 2 * (x * z + y * w), f = 2 * (x * y + z * w), g = 1 - 2 * (x * x + z * z), h = 2 * (y * z - x * w), j = 2 * (x * z - y * w), k = 2 * (y * z + x * w), l = 1 - 2 * (x * x + y * y); m[o] = a; m[o + 1] = f; m[o + 2] = j; m[o + 3] = 0; m[o + 4] = d; m[o + 5] = g; m[o + 6] = k; m[o + 7] = 0; m[o + 8] = e; m[o + 9] = h; m[o + 10] = l; m[o + 11] = 0; m[o + 12] = p[0] - a * bx - d * by - e * bz; m[o + 13] = p[1] - f * bx - g * by - h * bz; m[o + 14] = p[2] - j * bx - k * by - l * bz; m[o + 15] = 1; }
