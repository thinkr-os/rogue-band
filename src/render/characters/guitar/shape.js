// Lutherie toolkit: smooth outlines, bevelled extrusions with holes, lofted necks.
import { ShapeUtils, Vector2 } from 'three/webgpu';
import { V, mix, clamp } from '../build/sdf.js';
const { sqrt, sin, cos, PI, abs, max, min } = Math;

/** Closed outline. Points [x,y] are smooth, [x,y,1] are corners softened by a small radius. Returned CCW, evenly spaced. */
export function outline(pts, step = .0065, corner = .0045) {
  const P = [], n = pts.length;
  for (let i = 0; i < n; i++) { const p = pts[i]; if (!p[2]) { P.push(p); continue; } const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = (typeof p[2] === 'number' && p[2] !== 1 ? p[2] : corner), u = V.norm([a[0] - p[0], a[1] - p[1], 0]), v = V.norm([b[0] - p[0], b[1] - p[1], 0]); for (const [q, t] of [[u, 1.6], [u, .7]]) P.push([p[0] + q[0] * r * t, p[1] + q[1] * r * t]); P.push([p[0] + (u[0] + v[0]) * r * .33, p[1] + (u[1] + v[1]) * r * .33]); for (const t of [.7, 1.6]) P.push([p[0] + v[0] * r * t, p[1] + v[1] * r * t]); }
  const m = P.length, D = []; // centripetal Catmull-Rom keeps tight corners from overshooting
  for (let i = 0; i < m; i++) { const p0 = P[(i + m - 1) % m], p1 = P[i], p2 = P[(i + 1) % m], p3 = P[(i + 2) % m], d = (a, b) => max(1e-5, Math.pow((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2, .25)), t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), k = 14; for (let s = 0; s < k; s++) { const t = mix(t1, t2, s / k), q = [0, 1].map(e => { const a1 = (t1 - t) / t1 * p0[e] + t / t1 * p1[e], a2 = (t2 - t) / (t2 - t1) * p1[e] + (t - t1) / (t2 - t1) * p2[e], a3 = (t3 - t) / (t3 - t2) * p2[e] + (t - t2) / (t3 - t2) * p3[e], b1 = (t2 - t) / t2 * a1 + t / t2 * a2, b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3; return (t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2; }); D.push(q); } }
  const O = [D[0]]; let acc = 0; for (let i = 1; i < D.length; i++) { const a = D[i - 1], b = D[i], c = D[(i + 1) % D.length], l = sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2); acc += l; const u = V.norm([b[0] - a[0], b[1] - a[1], 0]), v = V.norm([c[0] - b[0], c[1] - b[1], 0]), turn = 1 - V.dot(u, v); if (acc > step || (acc > step * .22 && turn > .004)) { O.push(b); acc = 0; } }
  let A = 0; O.forEach((p, i) => { const q = O[(i + 1) % O.length]; A += p[0] * q[1] - q[0] * p[1]; }); return A < 0 ? O.reverse() : O;
}
const normals = (O) => O.map((p, i) => { const a = O[(i + O.length - 1) % O.length], b = O[(i + 1) % O.length], t = V.norm([b[0] - a[0], b[1] - a[1], 0]); return [t[1], -t[0]]; });
export const inset = (O, d) => { const N = normals(O); return O.map((p, i) => [p[0] - N[i][0] * d, p[1] - N[i][1] * d]); };
/** How deep inside the wood a point lies: distance to the nearest outline. Pass g to learn which way is deeper. */
export function depthOf(...outlines) {
  const S = []; for (const O of outlines) O.forEach((p, i) => { const q = O[(i + 1) % O.length], x = q[0] - p[0], y = q[1] - p[1]; S.push([p[0], p[1], x, y, 1 / (x * x + y * y || 1e-12)]); });
  return (x, y, g) => { let d = 1e9; for (const [a, b, u, v, k] of S) { const p = x - a, q = y - b, t = max(0, min(1, (p * u + q * v) * k)), m = p - u * t, n = q - v * t, e = m * m + n * n; if (e < d) { d = e; if (g) { g[0] = m; g[1] = n; } } } d = sqrt(d); if (g) { g[0] /= d || 1; g[1] /= d || 1; } return d; };
}
/**
 * A solid body from its outline, taken apart into the strips a luthier would finish separately.
 * front: [[inset, z, strip name of what follows, 1 = hard edge here], ...] from the waist up to where the top begins; back the same, with z counted downwards.
 * top(depth) → height of the carved top, rings: insets at which it is sampled. Insets stop where the wood runs out, so horns come to a ridge instead of folding over.
 * @returns {{[strip]: {pos, nrm, idx}}} 'top' and 'back' are the faces.
 */
export function solid(O, { holes = [], front, back, top, rings = [] }) {
  const out = {}, depth = depthOf(O, ...holes), M = (t) => out[t] || (out[t] = { pos: [], nrm: [], idx: [] }), prof = (rows, d, z) => { for (let i = 1; i < rows.length; i++) if (rows[i][0] > d) { const [a, y] = rows[i - 1], [b, w] = rows[i]; return min(z, mix(y, w, (d - a) / (b - a || 1))); } return z; };
  const loops = [O, ...holes].map((P, h) => {
    const s = h ? -1 : 1, N = normals(P).map(n => [n[0] * s, n[1] * s]), n = P.length, far = rings.at(-1) || front.at(-1)[0], cap = P.map((p, i) => { let c = .0005; while (c < far * 1.2 && depth(p[0] - N[i][0] * c, p[1] - N[i][1] * c) > c * .93) c += .0015; return min(c, far * 1.2); });
    for (let k = 0; k < 2; k++) for (const dir of [1, -1]) for (let i = 0; i < n; i++) { const a = (i * dir + n * 2) % n, b = (a - dir + n) % n; cap[a] = min(cap[a], cap[b] + Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]) * 1.2); }
    const mid = cap.slice(); for (let k = 0; k < 8; k++) { const q = mid.slice(); for (let i = 0; i < n; i++) mid[i] = (q[(i + n - 1) % n] + q[i] * 2 + q[(i + 1) % n]) / 4; } for (let i = 0; i < n; i++) cap[i] = min(far, cap[i] * .86); // two sides never quite meet: the last cut between them stays a clean polygon
    return { P, N, n, s, cap, mid, at: (d) => P.map((p, i) => { const c = min(d, cap[i]); return [p[0] - N[i][0] * c, p[1] - N[i][1] * c, c]; }) };
  });
  const G = [0, 0], crown = (x, y, room) => { const d = depth(x, y, G), k = (top(d + .001) - top(max(0, d - .001))) / .002 * clamp((room - d) / .010); return [-G[0] * k, -G[1] * k, 1]; }; // flattens out towards the ridge in the middle
  for (const [rows, sgn] of [[front, 1], [back, -1]]) {
    const face = sgn > 0 ? 'top' : 'back', carve = sgn > 0 && top ? rings.filter(d => d > rows.at(-1)[0]) : [], all = [...rows.map(r => [...r]), ...carve.map(d => [d, null, face])]; all[rows.length - 1][2] = face; all[rows.length - 1][3] = 1;
    const slope = all.map((r, i) => { const q = all[i + 1]; return q && r[1] !== null && q[1] !== null ? V.norm([q[1] - r[1], q[0] - r[0], 0]) : null; }), caps = [];
    for (const L of loops) {
      let prev = null; const ring = (k, sl) => { const [d, z, , ] = all[k], m = M(ring.tag), o = m.pos.length / 3; L.at(d).forEach(([x, y, c], i) => { const h = z === null ? top(depth(x, y)) : k >= rows.length - 1 && carve.length ? min(z, top(depth(x, y))) : c < d - 1e-6 ? prof(rows, c, z) : z; m.pos.push(x, y, h * sgn); m.nrm.push(...(sl ? V.norm([L.N[i][0] * sl[0], L.N[i][1] * sl[0], sl[1] * sgn]) : sgn > 0 && carve.length ? V.norm(crown(x, y, L.mid[i])) : [0, 0, sgn])); }); return o; };
      for (let k = 0; k + 1 < all.length; k++) {
        const tag = ring.tag = all[k][2], joined = prev && prev.tag === tag && !all[k][3], here = slope[k], next = slope[k + 1] && !all[k + 1][3] && all[k + 1][2] === tag ? V.norm(V.add(here || [0, 0, 0], slope[k + 1])) : here;
        const a0 = joined ? prev.o : ring(k, here), b0 = ring(k + 1, next), idx = M(tag).idx; for (let i = 0; i < L.n; i++) { const j = (i + 1) % L.n, a = a0 + i, b = a0 + j, c = b0 + i, e = b0 + j; (sgn > 0) !== (L.s < 0) ? idx.push(a, b, c, b, e, c) : idx.push(a, c, b, b, c, e); } prev = { tag, o: b0 };
      }
      ring.tag = face; const m = M(face), o = ring(all.length - 1, null); caps.push({ o, p: Array.from({ length: L.n }, (_, i) => new Vector2(m.pos[(o + i) * 3], m.pos[(o + i) * 3 + 1])) });
    }
    const id = caps.flatMap(c => c.p.map((_, i) => c.o + i)), I = M(face).idx; for (const [a, b, c] of ShapeUtils.triangulateShape(caps[0].p, caps.slice(1).map(c => c.p))) sgn > 0 ? I.push(id[a], id[b], id[c]) : I.push(id[a], id[c], id[b]);
  }
  return out;
}
/** Quarter round from the side (inset 0, z - r) to the face (inset r, z). */
export const round = (z, r, k, tag) => [...Array(k + 1)].map((_, i) => { const a = i / k * PI / 2; return [r * (1 - cos(a)), z - r + r * sin(a), tag]; });
/** Bar across the strings: a convex section [x, z] (counterclockwise, x to the right, z up) from y0 to y1 with bevelled ends. Soft corners are shaded round. */
export function prism(sec, y0, y1, b = .0008) {
  const pos = [], nrm = [], idx = [], n = sec.length, E = sec.map((p, i) => { const q = sec[(i + 1) % n]; return V.norm([q[1] - p[1], p[0] - q[0], 0]); }), soft = (a, c) => V.dot(a, c) > .72 ? V.norm(V.add(a, c)) : a; let cx = 0, cz = 0; for (const p of sec) { cx += p[0] / n; cz += p[1] / n; }
  const S = sec.map((p, i) => { const e = E[(i + n - 1) % n], f = E[i], d = V.norm(V.add(e, f)); return [p[0] - d[0] * b, p[1] - d[1] * b]; });
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, A = soft(E[i], E[(i + n - 1) % n]), B = soft(E[i], E[j]); let o = pos.length / 3;
    for (const y of [y0 + b, y1 - b]) { pos.push(sec[i][0], y, sec[i][1], sec[j][0], y, sec[j][1]); nrm.push(A[0], 0, A[1], B[0], 0, B[1]); } idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    if (b) for (const [s, y] of [[-1, y0], [1, y1]]) { o = pos.length / 3; const m = V.norm([E[i][0], s, E[i][1]]); pos.push(sec[i][0], y - s * b, sec[i][1], sec[j][0], y - s * b, sec[j][1], S[i][0], y, S[i][1], S[j][0], y, S[j][1]); for (let k = 0; k < 4; k++) nrm.push(...m); s > 0 ? idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3) : idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
  for (const [s, y] of [[-1, y0], [1, y1]]) { const o = pos.length / 3; for (const p of b ? S : sec) { pos.push(p[0], y, p[1]); nrm.push(0, s, 0); } for (let i = 1; i + 1 < n; i++) s > 0 ? idx.push(o, o + i + 1, o + i) : idx.push(o, o + i, o + i + 1); }
  return { pos, nrm, idx };
}
/** Knurled cylinder around z: n flat-shaded ribs, a bevel and a slightly domed cap. */
export function knurl(r, h, n = 18, { deep = .10, skirt = 0, cap = .82 } = {}) {
  const pos = [], nrm = [], idx = [], m = n * 2, P = (i, q) => { const a = i / m * PI * 2, k = q * (i & 1 ? 1 - deep : 1); return [cos(a) * k, sin(a) * k]; }, z0 = skirt, z1 = h - r * .16;
  for (let i = 0; i < m; i++) { const [a, b] = P(i, r), [c, d] = P(i + 1, r), [e, f] = P(i, r * cap), [g, q] = P(i + 1, r * cap), N = V.norm([d - b, a - c, 0]), B = V.norm([N[0], N[1], 1]); let o = pos.length / 3; pos.push(a, b, z0, c, d, z0, a, b, z1, c, d, z1); for (let k = 0; k < 4; k++) nrm.push(...N); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); o += 4; pos.push(a, b, z1, c, d, z1, e, f, h, g, q, h); for (let k = 0; k < 4; k++) nrm.push(...B); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const o = pos.length / 3; pos.push(0, 0, h + r * .05); nrm.push(0, 0, 1); for (let i = 0; i < m; i++) { const [x, y] = P(i, r * cap); pos.push(x, y, h); nrm.push(...V.norm([x / r * .22, y / r * .22, 1])); } for (let i = 0; i < m; i++) idx.push(o, o + 1 + i, o + 1 + (i + 1) % m);
  return { pos, nrm, idx };
}
/** Flat patch, for screw slots and seams. */
export const patch = (w, h, z = 0) => ({ pos: [-w / 2, -h / 2, z, w / 2, -h / 2, z, w / 2, h / 2, z, -w / 2, h / 2, z], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 2, 0, 2, 3] });
/** Loft along x: sections [{x, w, t, z}] D-profile neck, flat side up at z, thickness t. */
export function neckLoft(sec, k = 14) {
  const pos = [], nrm = [], idx = []; sec.forEach(({ x, w, t, z }, i) => { const b = sec[min(sec.length - 1, i + 1)], a = sec[max(0, i - 1)], dw = (b.w - a.w) / (b.x - a.x || 1); for (let s = 0; s <= k; s++) { const q = PI * s / k, y = cos(q) * w / 2, d = Math.pow(sin(q), .82) * t; pos.push(x, y, z - d); const n = V.norm([-dw * .5, cos(q) / w, -sin(q) / t / 2]); nrm.push(...n); } });
  const R = k + 1; for (let i = 0; i + 1 < sec.length; i++) for (let s = 0; s < k; s++) { const a = i * R + s, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); } return { pos, nrm, idx };
}
