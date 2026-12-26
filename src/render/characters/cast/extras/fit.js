// How an extra finds the body: rays from inside the torso out to whatever hangs furthest out, sheets included, so the same scarf fits a thin doctor in a capelet and a bull in fur.
import { V, U, mix, clamp, ss, curve, tubeMesh, buckle, JI, Sculpt, M, tint } from '../common.js';
const { sin, cos, PI, abs, max, min, hypot } = Math, TAU = PI * 2;
/** Joints whose clothes something can lie on. Arms are left out: they move underneath. */
const TORSO = ['hips', 'spine1', 'spine2', 'chest', 'neck', 'clavL', 'clavR'];
/**
 * All triangles that belong to the torso (and the head up to `head` metres above the neck, for helmets and hoods that sit on the shoulders).
 * @returns {out(o, d, far) → distance along d to the furthest cloth, or 0}
 */
export function cloth(S, { head = 0, arms = 0 } = {}) {
  const on = new Float32Array(256), ny = S.rig.J.neck[1], P = S.P, I = S.Ix, { Si, Sw } = S; for (const j of TORSO) on[JI[j]] = 1; on[JI.armL] = on[JI.armR] = arms; for (const c of S.chains) if (on[c.attach] === 1) for (let k = 0; k + 1 < c.pts.length; k++) on[c.bone + k] = 1;
  const ok = new Uint8Array(P.length / 3); for (let i = 0; i < ok.length; i++) { let w = 0, h = 0; for (let k = 0; k < 4; k++) { const b = Si[i * 4 + k], q = Sw[i * 4 + k]; w += on[b] * q; if (b === JI.head || b === JI.jaw) h += q; } if (head && P[i * 3 + 1] < ny + head) w += h; ok[i] = w > .55 ? 1 : 0; }
  const T = []; for (let t = 0; t < I.length; t += 3) if (ok[I[t]] && ok[I[t + 1]] && ok[I[t + 2]]) T.push(I[t] * 3, I[t + 1] * 3, I[t + 2] * 3);
  const n = T.length / 3, C = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2]; let r = 0; for (let k = 0; k < 3; k++) C[i * 4 + k] = (P[a + k] + P[b + k] + P[c + k]) / 3; for (const q of [a, b, c]) r = max(r, hypot(P[q] - C[i * 4], P[q + 1] - C[i * 4 + 1], P[q + 2] - C[i * 4 + 2])); C[i * 4 + 3] = r + .001; }
  const out = (o, d, far = .5) => {
    let best = 0; const [ox, oy, oz] = o, [dx, dy, dz] = d; for (let i = 0; i < n; i++) {
      const q = i * 4, x = C[q] - ox, y = C[q + 1] - oy, z = C[q + 2] - oz, t = x * dx + y * dy + z * dz, r = C[q + 3]; if (t < best - r || t > far + r || x * x + y * y + z * z - t * t > r * r) continue;
      const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2], e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (abs(det) < 1e-12) continue;
      const s = 1 / det, tx = ox - P[a], ty = oy - P[a + 1], tz = oz - P[a + 2], u = (tx * px + ty * py + tz * pz) * s; if (u < -.02 || u > 1.02) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * s; if (v < -.02 || u + v > 1.02) continue; const h = (e2x * qx + e2y * qy + e2z * qz) * s; if (h > best && h <= far) best = h;
    } return best;
  };
  return { out };
}
/** Distances round a path, tidied: gaps filled, a single button or tuft of fur widened to a gentle rise, then smoothed. */
export function tidy(D, closed = true, passes = 2) {
  let A = D.slice(); const n = A.length, at = (i) => closed ? (i + n) % n : clamp(i, 0, n - 1); for (let g = 0; g < n && A.some(v => !v); g++) { const O = A.slice(); for (let i = 0; i < n; i++) if (!O[i]) { const a = O[at(i - 1)], b = O[at(i + 1)]; A[i] = a && b ? (a + b) / 2 : a || b; } }
  A = A.map((v, i) => max(v, mix(v, max(A[at(i - 1)], A[at(i + 1)]), .7))); for (let p = 0; p < passes; p++) A = A.map((v, i) => max(v * .5 + (A[at(i - 1)] + A[at(i + 1)]) * .25, v - .004)); return A;
}
/** Weights of whatever is tied round the torso: the skin's own, but an arm only pulls as far as the collar bone. */
export function onTorso(S) { const w = new Float64Array(8), W = new Float64Array(6), ids = [JI.hips, JI.spine1, JI.spine2, JI.chest, JI.clavL, JI.clavR]; return (x, y, z, o) => { S.w(x * .82, y, z, w); W.fill(0); for (let k = 0; k < 4; k++) { const b = w[k * 2], q = w[k * 2 + 1], i = ids.indexOf(b); if (i >= 0) W[i] += q; else if (b === JI.neck || b === JI.head) W[3] += q; else if (b >= JI.thighL) W[0] += q; else { W[b < JI.clavR ? 4 : 5] += q * .45; W[3] += q * .55; } } o.fill(0); for (let k = 0; k < 4; k++) { let b = 0; for (let i = 1; i < 6; i++) if (W[i] > W[b]) b = i; o[k * 2] = ids[b]; o[k * 2 + 1] = W[b]; W[b] = 0; } const s = o[1] + o[3] + o[5] + o[7]; for (let k = 0; k < 4; k++) o[k * 2 + 1] /= s; }; }
/** The new part takes part in the shadows on the clothes, but a guitar still hangs on the body and not on what is on its back. Call before the first S.part of an extra. */
export const aside = (S) => { S.collider ??= U(...S.solids); };
/** Something for the shadows only. */
export const shade = (S, f) => { aside(S); S.solids.push(f); };
/** A guitar strap goes over these points instead of through them. */
export const under = (S, pts) => { for (const p of pts) S.over.push(p); };
/** The strap is taut: between the front and the back of something round the neck it runs straight across instead of dipping into the middle. */
export function taut(S, pts) { const sx = S.rig.prop.shoulder * .62, top = (x, back) => pts.reduce((b, p) => abs(p[0] - x) < .024 && (back ? p[2] < -.03 : p[2] > -.01) && p[1] > b[1] ? p : b, [0, -9, 0]); for (let x = sx * .55; x < sx * 1.2; x += .018) { const a = top(x, false), b = top(x, true); if (a[1] > 0 && b[1] > 0) for (let i = 0; i <= 8; i++) S.over.push([x, mix(a[1], b[1], i / 8) + .012 * Math.sin(i / 8 * PI), mix(a[2], b[2], i / 8)]); } }
/** Long hair falls over what is round the neck instead of growing through it. */
export const hairOver = (S, d) => { const y = S.rig.J.neck[1]; for (const c of S.chains) if (c.attach === JI.head && c.body && c.pts[c.pts.length - 1][1] < y) c.rad += d; };
/** Tightest plane for something worn on the back: how far out the clothes reach in the box |x| < w, y0..y1, and how much it has to lean. @returns {at(x, y, dz) → point, n (outwards), up, w} */
export function back(S, { w = .15, y0, y1, gap = .032 } = {}) {
  const C = cloth(S, { head: .02 }), H = []; for (let j = 0; j <= 6; j++) for (let i = -3; i <= 3; i++) { const y = mix(y0, y1, j / 6), x = i / 3 * w, d = C.out([x, y, .02], [0, 0, -1], .45); if (d) H.push([y, d - .02]); }
  let lean = 0, best = 9, off = 0; for (let k = -12; k <= 6; k++) { const m = k * .025, ym = (y0 + y1) / 2; let hi = 0, sum = 0; for (const [y, z] of H) hi = max(hi, z - m * (y - ym)); for (const [y, z] of H) sum += hi - (z - m * (y - ym)); sum = sum / H.length + abs(m) * .03; if (sum < best) { best = sum; lean = m; off = hi; } } // a slope that wastes the least room
  const ym = (y0 + y1) / 2, up = V.norm([0, 1, -lean]), n = V.norm([0, -lean, -1]), o = [0, ym, -off - gap]; return { C, o, up, n, x: V.cross(up, n), at: (x, y, z = 0) => V.add(o, V.add(V.mul(V.cross(up, n), x), V.add(V.mul(up, y), V.mul(n, z)))), R: ((X) => [X[0], up[0], n[0], X[1], up[1], n[1], X[2], up[2], n[2]])(V.cross(up, n)) };
}
/** Rigid with the rib cage. */
export const CHEST = (x, y, z, o) => { o.fill(0); o[0] = JI.chest; o[1] = 1; };
/** Two shoulder loops that hold a load on the back, from `top` over the shoulder, down the front and under the arm to `bottom` (heights on the load, x = half the distance between them). */
export function harness(S, B, { top, bottom, x = .10, mt, w = .024, t = .005, rope = false }) {
  const { J } = S.rig, C = B.C, wt = onTorso(S), sx = max(.085, S.rig.prop.shoulder * .60), cy = J.chest[1] + .035, N = 30;
  for (const s of [1, -1]) {
    const o = [sx * s, cy, -.01], raw = [], dirs = [];
    for (let i = 0; i <= N; i++) { const a = mix(40, 262, i / N) * PI / 180, low = ss(.70, 1, i / N), d = V.norm([s * .7 * low, sin(a), -cos(a)]); dirs[i] = d; raw.push(C.out(o, d, .34)); }
    const D = tidy(raw, false, 3), L = D.map((r, i) => V.mad(o, dirs[i], (r || .1) + t * .5 + .002)), P = [B.at(x * s, top, -.004), ...L, B.at((x + .035) * s, bottom, -.004)]; const Q = P, NN = Q.map((p, i) => { const T = V.norm(V.sub(Q[min(Q.length - 1, i + 1)], Q[max(0, i - 1)])), d = V.sub(p, [o[0], cy, -.01]); return V.norm(V.sub(d, V.mul(T, V.dot(d, T)))); });
    if (s > 0) under(S, Q.slice(1, -3).map((p, i) => V.mad(p, NN[i + 1], t * .5)));
    S.mesh(rope ? tubeMesh(Q, w * .5, 6, { normals: NN }) : tubeMesh(Q, 1, 6, { normals: NN, section: [w * .5, t * .62] }), mt, { w: wt }); if (!rope) { const k = Math.round(Q.length * .50); S.place(buckle(w * 1.35, w * 1.35, .003), V.mad(Q[k], NN[k], t * .7), NN[k], tint(M.brass, { role: 4 }), { up: V.norm(V.sub(Q[k - 1], Q[k + 1])), w: wt }); }
  }
}
/** A cloth end hanging from a chain. path: points, width(v), returns the chain. */
export function hanging(S, name, path, mt, { width = () => .1, nu = 8, nv = 36, thick = .012, wave = .008, seed = 1, paint, face = [0, 0, -1], joint = 'chest', ...chain }) {
  const c = S.chain(name, joint, path, { stiff: .015, damp: .955, rad: .02, body: true, legs: false, ...chain }), P = curve(path, 8), side = V.norm(V.cross([0, 1, 0], face)), at = (v) => { const q = clamp(v) * (P.length - 1), i = min(P.length - 2, Math.floor(q)); return V.lerp(P[i], P[i + 1], q - i); };
  const pos = (u, v) => V.add(at(v), V.add(V.mul(side, -(u - .5) * width(v)), V.mul(face, wave * sin(u * 7 + v * 6 + seed) * ss(0, .25, v))));
  S.sheet(pos, nu, nv, mt, { thick, paint, w: (u, v, o) => { o.fill(0); Sculpt.along(c, v, o); } }); return { c, pos };
}
export { TAU };
