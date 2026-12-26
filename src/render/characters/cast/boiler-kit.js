// What all of Boiler's clothes are made with: boiler plate, rust, rivets, ink.
import { V, JI, curve, tubeMesh, noise, fbm, ss, mix, clamp, dome, M, tint, lin, project2 } from './common.js';
const PI2 = Math.PI * 2;
/** Ink, paint or stitching: a flat ribbon laid on a surface, two triangles a step and sharp at any distance, where vertex paint would blur. */
export function ribbon(S, f, pts, w, mt, { sub = 3, lift = .0009, closed = false, rough = 0, taper = 0, ...o } = {}) {
  const L = S.lay(f, pts, { sub, closed }), n = L.length, pos = [], nrm = [], idx = [];
  L.forEach((q, i) => { const T = V.norm(V.sub(L[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p, L[closed ? (i + n - 1) % n : Math.max(0, i - 1)].p)), Q = V.cross(q.n, T), t = i / (n - 1), k = w * .5 * (1 - taper * Math.abs(t * 2 - 1) ** 3); for (const s of [1, -1]) { const e = project2(f, V.mad(q.p, Q, s * k * (1 + rough * noise(i * 1.7, s * 3.1, w * 900)))); pos.push(...V.mad(e.p, e.n, lift)); nrm.push(...e.n); } });
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = i * 2, b = (i + 1) % n * 2; idx.push(a, a + 1, b, a + 1, b + 1, b); } S.mesh({ pos, nrm, idx }, mt, o);
}
/** Hardware riveted to a simulated skirt: sits at (u,v) and swings with it. */
export function onSkirt(S, K, u, v, m, mt, lift = .004, o = {}) { const e = 1e-3, p = K.pos(u, v), n = V.norm(V.cross(V.sub(K.pos(u, v + e), K.pos(u, v - e)), V.sub(K.pos(u + e, v), K.pos(u - e, v)))); S.place(m, V.mad(p, n, lift), n, mt, { ...o, w: (x, y, z, out) => K.w(u, v, out) }); }
/** A strip around a simulated skirt between two heights, zigzag if asked. */
export function band(S, K, u0, u1, v, h, mt, n, zig = 0, lift = .0092) { const pos = [], nrm = [], idx = [], uv = [], e = 1e-3; for (let i = 0; i <= n; i++) for (const s of [0, 1]) { const u = mix(u0, u1, i / n), y = v + s * h + (i & 1 ? zig : 0), p = K.pos(u, y), N = V.norm(V.cross(V.sub(K.pos(u, y + e), K.pos(u, y - e)), V.sub(K.pos(Math.min(1, u + e), y), K.pos(Math.max(0, u - e), y)))); pos.push(...V.mad(p, N, lift)); nrm.push(...N); uv.push([u, y]); } for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } S.mesh({ pos, nrm, idx }, mt, { w: (x, y, z, out, i) => K.w(uv[i][0], uv[i][1], out) }); }
/** Webbing, reflective tape, a sash: a flat band laid on a surface, pressed into its folds. cross: how many quads wide. */
export function tape(S, f, pts, w, mt, { sub = 4, lift = .004, closed = false, cross = 2, ...o } = {}) {
  const L = S.lay(f, pts, { sub, closed }), n = L.length, pos = [], nrm = [], idx = [], row = cross + 3, dir = i => V.norm(V.sub(L[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p, L[closed ? (i + n - 1) % n : Math.max(0, i - 1)].p));
  L.forEach((q, i) => { const Q = V.cross(q.n, dir(i)); for (let k = 0; k < row; k++) { const rim = k === 0 || k === row - 1, x = 1 - 2 * clamp((k - 1) / cross), e = project2(f, V.mad(q.p, Q, x * w * .5), 4), N = rim ? V.norm(V.mad(e.n, Q, Math.sign(x) * 1.2)) : e.n; pos.push(...V.mad(e.p, e.n, rim ? -.003 : lift)); nrm.push(...N); } });
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k + 1 < row; k++) { const a = i * row + k, b = (i + 1) % n * row + k; idx.push(a, a + 1, b, a + 1, b + 1, b); } S.mesh({ pos, nrm, idx }, mt, o); return L;
}
/** A corrugated hose from somewhere on the clothes to a head: pts = five points, the first on joint `from`, the last on the head, swinging in between. */
export function hose(S, pts, r, mt, { from = 'spine1', name = 'hose', sub = 16, sides = 9 } = {}) {
  const c = S.chain(name, 'chest', pts.slice(1, 4), { stiff: .5, damp: .9, body: true }); let k = 0; S.mesh(tubeMesh(curve(pts, sub), () => k++ & 1 ? r * 1.18 : r, sides), mt, { w: (x, y, z, o, i, tb) => { o.fill(0); const t = tb.ts[i]; o[0] = JI[from]; o[1] = ss(.35, .0, t); o[2] = c.bone; o[3] = (1 - ss(.35, 0, t)) * (1 - ss(.45, .55, t)); o[4] = c.bone + 1; o[5] = ss(.45, .55, t) * (1 - ss(.6, 1, t)); o[6] = JI.head; o[7] = ss(.6, 1, t); } });
}
/** Capitals and digits as pen strokes in a box one high, for chalk, paint and tape. */
const PEN = { A: [[[0, 0], [.35, 1], [.7, 0]], [[.13, .36], [.57, .36]]], B: [[[0, 0], [0, 1], [.5, .95], [.55, .7], [.4, .53], [0, .53]], [[.4, .53], [.62, .35], [.5, .05], [0, 0]]], C: [[[.62, .85], [.35, 1], [.05, .75], [.05, .25], [.35, 0], [.62, .15]]], D: [[[0, 0], [0, 1], [.4, .95], [.64, .7], [.64, .3], [.4, .05], [0, 0]]], E: [[[.55, 1], [0, 1], [0, 0], [.55, 0]], [[0, .52], [.45, .52]]], F: [[[.55, 1], [0, 1], [0, 0]], [[0, .52], [.45, .52]]], H: [[[0, 0], [0, 1]], [[.6, 0], [.6, 1]], [[0, .52], [.6, .52]]], I: [[[.1, 0], [.1, 1]]], L: [[[0, 1], [0, 0], [.5, 0]]], N: [[[0, 0], [0, 1], [.6, 0], [.6, 1]]], O: [[[.33, 1], [.05, .75], [.05, .25], [.33, 0], [.62, .25], [.62, .75], [.33, 1]]], R: [[[0, 0], [0, 1], [.48, .96], [.58, .75], [.48, .53], [0, .5]], [[.3, .5], [.62, 0]]], S: [[[.6, .85], [.3, 1], [.04, .78], [.3, .53], [.6, .27], [.3, 0], [.02, .16]]], T: [[[0, 1], [.7, 1]], [[.35, 1], [.35, 0]]], Y: [[[0, 1], [.35, .5], [.7, 1]], [[.35, .5], [.35, 0]]] };
/** Writes a word on a surface. at(x, y) → a point near it, x and y in metres from the middle of the word. */
export function write(S, f, word, h, w, mt, at, o = {}) {
  const gap = .26, wide = [...word].map(c => c === ' ' ? .3 : c === 'I' ? .2 : .66), all = wide.reduce((a, b) => a + b + gap, -gap); let x = -all / 2;
  [...word].forEach((c, i) => { for (const line of PEN[c] || []) for (let k = 0; k + 1 < line.length; k++) { const [a, b] = [line[k], line[k + 1]], d = V.norm([b[0] - a[0], b[1] - a[1], 0]), e = w / h * .42; ribbon(S, f, [[a[0] - d[0] * e, a[1] - d[1] * e], [b[0] + d[0] * e, b[1] + d[1] * e]].map(p => at((x + p[0]) * h, (p[1] - .5) * h)), w, mt, { sub: 2, lift: .0022 + k * .0002, ...o }); } x += wide[i] + gap; });
}
/** Colours steel runs through when it has been too hot: straw, purple, blue, then black scale. t 0..1 */
const TEMPER = [[0, null], [.22, lin('#9a7436')], [.42, lin('#6b3550')], [.60, lin('#2f4a72')], [.85, lin('#0b0908')]];
const temper = (s, t) => { if (t <= 0) return; let i = 0; while (i < TEMPER.length - 2 && t > TEMPER[i + 1][0]) i++; const [a, A] = TEMPER[i], [b, B] = TEMPER[i + 1], f = clamp((t - a) / (b - a)); for (let k = 0; k < 3; k++) s.c[k] = mix(A ? A[k] : s.c[k], B[k], f); if (t > .7) { s.m = mix(s.m, .3, ss(.7, 1, t)); s.r = mix(s.r, .85, ss(.7, 1, t)); } };
const iron = tint(M.iron, { hex: '#5d5650', layer: 5, scale: 4.5, str: .15, r: .40, wear: lin('#b9aea0'), wearAmt: .85 }), dark = tint(iron, { hex: '#2c2826' }), rust = lin('#43190a'), soot = lin('#0a0807'), rivet = dome(.0074, .0052, 8, 2);
const plateP = (p, n, c, s) => { const v = fbm(p[0] * 13, p[1] * 13, p[2] * 13, 4), g = fbm(p[0] * 5 + 9, p[1] * 5, p[2] * 5, 3), r = ss(.10, .36, v) * .8, q = 1 + g * .55; for (let k = 0; k < 3; k++) s.c[k] = mix(s.c[k] * q, rust[k], r); s.m = 1 - r * .85; s.r = clamp(mix(s.r + g * .12, .85, r), .2, 1); };
/** The helm is his face: a dye leaves the plates of a head alone and only colours the fittings. */
const face = tint(iron, { role: 0 }), faceDark = tint(dark, { role: 0 });
export const ngon4 = (r, n) => [...Array(n)].map((_, i) => [Math.cos(i / n * PI2) * r, Math.sin(i / n * PI2) * r, 0]);
export { PI2, temper, iron, dark, rust, soot, rivet, plateP, face, faceDark };
