// What all of Gorehorn's clothes are made with: bone, fur, spoons and the odd strip of leather.
import { V, fbm, ss, mix, dome, tubeMesh, merge, moved, M, tint, lin } from './common.js';
const ochre = lin('#7a0f08'), umber = lin('#2a1a0e');
/** Fur: each tuft is an open keeled blade of ten triangles, shaded with the hide's own normal so a coat reads as one soft thing. spots: [{p, n, dir, len, r, c}], w(spot) → weight function. */
export function fur(S, spots, mt, tip, w) {
  const pos = [], nrm = [], idx = [], T = [], K = [], own = [], ts = [0, .34, .72, 1], wd = [.85, 1, .62, 0];
  spots.forEach((q, k) => { const D = V.norm(q.dir), Q = V.norm(V.cross(D, q.n)), o = pos.length / 3; ts.forEach((t, i) => { const c = V.add(V.add(V.mad(q.p, q.n, -.006 + q.len * (.55 * t - .52 * t * t)), V.mul(D, q.len * t)), V.add([0, -q.len * .16 * t * t, 0], V.mul(Q, q.bend * q.len * t * t))), a = q.r * wd[i], N = V.norm(V.add(q.n, V.mul(D, .30 * t))); if (i === 3) { pos.push(...c); nrm.push(...N); T.push(1); own.push(k); return; } for (const [s, h] of [[-1, 0], [0, .55], [1, 0]]) { pos.push(...V.add(V.mad(c, Q, s * a), V.mul(q.n, h * a))); nrm.push(...V.norm(V.mad(N, Q, s * .75))); T.push(t); own.push(k); } });
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const a = o + i * 3 + j, b = a + 3; idx.push(a, a + 1, b, a + 1, b + 1, b); } idx.push(o + 6, o + 7, o + 9, o + 7, o + 8, o + 9); });
  const f = w && spots.map(w); S.mesh({ pos, nrm, idx }, mt, { w: f && ((x, y, z, out, i) => f[own[i]](x, y, z, out)), paint: (p, n, c, s, i) => { const q = spots[own[i]], t = T[i], k = (.34 + .95 * t) * q.c, g = ss(.45, 1, t) * q.g; for (let j = 0; j < 3; j++) s.c[j] = mix(s.c[j], tip[j], g) * k; s.ao *= .45 + .55 * ss(0, .55, t); } });
}
export { band } from './boiler-kit.js';
/** One of the collection. Hangs from its handle at the origin. */
export const spoon = (k = 1) => { const b = moved(dome(.0150 * k, .0068 * k, 12, 3), [0, -.082 * k, 0], 1, [.80, 0, 0, 0, 1.25, 0, 0, 0, -1].map((v, i) => i === 0 ? -v : v)), hollow = { pos: b.pos.map((v, i) => i % 3 === 2 ? v + .0012 : v), nrm: b.nrm.map(v => -v), idx: b.idx.map((_, i, a) => a[i - i % 3 + [0, 2, 1][i % 3]]) }; return merge(tubeMesh([[0, 0, 0], [0, -.034 * k, .003], [0, -.066 * k, 0]], t => (.0040 - .0020 * Math.sin(t * Math.PI)) * k, 5, { section: [1, .55] }), b, hollow); };
/** The skull is his face, no dye gets near it. */
const bone = tint(M.bone, { hex: '#8f7951', scale: 9, str: .55, coat: .05, r: .56, wear: lin('#dccaa0'), wearAmt: .45 }), agedAt = (cy) => (p, n, c, s) => { const f = fbm(p[0] * 9, p[1] * 9 + 3, p[2] * 9, 3), low = ss(cy + .02, cy - .09, p[1]) * .5 + ss(-.05, .4, f) * .5 + .35 * ss(-.02, -.09, p[2]); for (let k = 0; k < 3; k++) s.c[k] *= mix(1, [.50, .36, .22][k], Math.min(1, low)); };
const pelt = tint(M.hair, { hex: '#36261a', r: .78, scale: 9, str: .35, sheen: .3, dirt: 0 }), tip = lin('#7d6549'), lea = tint(M.brownLeather, { hex: '#2b170d', scale: 11 }), iron = tint(M.iron, { hex: '#6a625a', layer: 5, scale: 5, str: .2, r: .42, wear: lin('#b9aea0'), wearAmt: .85 });
export { ochre, umber, bone, agedAt, pelt, tip, lea, iron };
