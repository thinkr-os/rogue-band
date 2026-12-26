// What Vane's clothes have in common, whatever he has on: dirt, dust, gloves, seams, brass buttons.
import { V, noise, fbm, ss, mix, clamp, lathe, merge, handShape, buckle, M, tint, lin, RAD } from './common.js';
export const PI2 = Math.PI * 2;
/** Darts between the knuckles and creases over every finger joint, laid on a hand from handShape(). */
export function gloveSeams(S, f, dart, crease, { r = .0015, joints = [1, 2] } = {}) {
  const { H, fingers } = S.rig.hand, o = { mirror: true, sides: 4 };
  for (const z of [.0175, -.002, -.0215]) S.cord(f, [[.016, .045, z * .55], [.044, .045, z * .85], [.074, .045, z]].map(H), r, dart, { ...o, sub: 4 });
  if (S.detail < 1.4) for (const k in fingers) { const { local: L, r: R } = fingers[k], q = R / S.rig.prop.hand * 2; for (const i of joints) { const d = V.norm(V.sub(L[i + 1], L[i - 1])), z = V.norm(V.cross(d, [0, 1, 0])), y = V.cross(z, d); for (const e of [-.0028, .0028]) S.cord(f, [-70, -25, 25, 70].map(a => H(V.add(V.mad(L[i], d, e * (1 + .6 * Math.cos(a * RAD))), V.add(V.mul(y, Math.cos(a * RAD) * q), V.mul(z, Math.sin(a * RAD) * q))))), .0009, crease, { ...o, sub: 2, sides: 3 }); } }
}
/** Coarse roughness steps: the distant levels merge vertices of equal surface, so a fine gradient would cost triangles far away. */
export const steps = (r) => Math.round(r * 6) / 6;
const DUST = lin('#6b5a44');
/** Years on the road: blotched dye, dull and greasy patches, dust climbing from the hem. */
export const grime = (p, n, c, s) => { const g = fbm(p[0] * 7, p[1] * 7, p[2] * 7 + 3, 3), k = fbm(p[0] * 24, p[1] * 15, p[2] * 24, 2), d = clamp(ss(.62, .30, p[1] + k * .16) * .26 + ss(.55, 1, n[1]) * .05 * (1 + 2 * k)); s.r = steps(clamp(s.r + g * .42 + d * .8, .34, .95)); s.coat *= clamp(.6 - g * 2); for (let i = 0; i < 3; i++) s.c[i] = mix(s.c[i] * clamp(1 + 1.3 * g + .5 * k, .4, 2), DUST[i], d); };
export const dust = (a) => (p, n, c, s) => { const k = fbm(p[0] * 18, p[1] * 18, p[2] * 18, 3), d = clamp(ss(.2, 1, n[1]) * a * .22 * (1 + 3 * k)); for (let i = 0; i < 3; i++) s.c[i] = mix(s.c[i] * (1 + .8 * k), DUST[i], d); };
export const piping = tint(M.brownLeather, { hex: '#7d5a2e', r: .45, str: .1 }), BTN = merge(lathe([[.0092, -.002], [.0098, .0015], [.0085, .0035], [.0060, .0028], [.0045, .0040], [0, .0046]], 16));
/** Long surgeon's gloves: three darts on the back, creased joints, a strap at the wrist. */
export function gloves(S, { hex = '#241711', dart = '#5e4026', strap = true, ...o } = {}) {
  const glove = tint(M.blackLeather, { hex, wear: lin('#8a6240'), wearAmt: .9, scale: 9, str: .32, r: .48, ...o }), gl = handShape(S.rig, { style: 'glove', fat: .90, k: .005 });
  S.part(gl, glove, { name: 'hand', h: .0041, mirror: true, paint: (p, n, c, s) => { const g = fbm(p[0] * 30, p[1] * 30, p[2] * 30, 2); s.r = steps(clamp(s.r + g * .4, .25, .8)); for (let i = 0; i < 3; i++) s.c[i] *= 1 + .8 * g; } });
  gloveSeams(S, gl, tint(glove, { hex: dart, r: .7, coat: 0 }), tint(glove, { hex: '#120b08' }));
  if (!strap) return gl; const wr = S.rig.hand.H, wl = [...Array(10)].map((_, i) => { const a = i / 10 * PI2; return wr([.004, Math.cos(a) * .05, Math.sin(a) * .05]); }); S.strap(gl, wl, .013, .003, tint(M.brownLeather, { hex: '#4a2a15' }), { closed: true, sub: 3, mirror: true }); S.stamp(gl, wr([.004, .05, .008]), buckle(.016, .018, .0020), M.brass, { mirror: true, lift: .003 });
}
/** A round wall as far out as everything made so far at height y: something for a belt to lie on when the clothes are sheets. */
export function wall(S, y, h = .025) {
  const cz = -.004, o = S.outline(y, { h, cz }), n = 48, R = [...Array(n)].map((_, i) => o(i / n * PI2)), B = R.map((_, i) => Math.max(R[(i + n - 1) % n], R[i], R[(i + 1) % n])), C = B.map((_, i) => (B[(i + n - 1) % n] + 2 * B[i] + B[(i + 1) % n]) / 4);
  const at = a => { const x = ((a / PI2) % 1 + 1) % 1 * n, i = Math.floor(x) % n; return mix(C[i], C[(i + 1) % n], x - Math.floor(x)); }, f = (x, _, z) => Math.hypot(x, z - cz) - at(Math.atan2(x, z - cz)); f.at = at; f.cz = cz; return f;
}
/** Something that lies on a skirt or a mantle: point, outward normal and the bones of the cloth below, at (u, v) of that sheet. */
export const ride = ({ pos, w }, u, v, lift = 0) => { const e = .006, a = V.sub(pos(u + e, v), pos(u - e, v)), b = V.sub(pos(u, Math.min(1, v + e)), pos(u, v - e)), p = pos(u, v); let n = V.norm(V.cross(b, a)); if (n[0] * p[0] + n[2] * (p[2] + .004) < 0) n = V.mul(n, -1); return { p: V.mad(p, n, lift), n, w: w && ((x, y, z, o) => w(u, v, o)) }; };
/** A piece of cloth sewn on a sheet: centre u0, v0, size a, b in metres. Its own lower edge can sag. */
export const applied = (sk, u0, v0, a, b, lift = .006, sag = 0) => { const e = .01, pu = V.dist(sk.pos(u0 + e, v0), sk.pos(u0 - e, v0)) / (2 * e), pv = V.dist(sk.pos(u0, v0 + e), sk.pos(u0, v0 - e)) / (2 * e), uv = (s, t) => [u0 + (s - .5) * a / pu, Math.min(.995, v0 + (t - .5) * b / pv)]; return { pos: (s, t) => { const [u, v] = uv(s, t), k = Math.sin(Math.PI * clamp(s)); return ride(sk, u, v, lift + sag * k * t).p; }, w: sk.w && ((s, t, o) => sk.w(...uv(s, t), o)), uv }; };
/** Bandages, aprons and linen that have seen a doctor. a: how much of it is blood, at(p) 0..1 where it ended up. */
const BLOOD = lin('#3d0806'), OLD = lin('#4f2413'), TEA = lin('#6b5636');
export const linen = (a = .5, at = () => .5) => (p, n, c, s) => {
  const g = fbm(p[0] * 8, p[1] * 8, p[2] * 8 + 9, 3), k = fbm(p[0] * 30, p[1] * 12, p[2] * 30, 2), q = fbm(p[0] * 15 + 4, p[1] * 11, p[2] * 15, 3) + .35 * noise(p[0] * 70, p[1] * 46, p[2] * 70), w = at(p), m = a * ss(.30, .46, q + .42 * w), r = a * ss(.18, .32, q + .42 * w) * (1 - m), mud = ss(.60, .22, p[1] + g * .3) * .55, tea = ss(.0, .5, g + .4 * k) * .30;
  for (let i = 0; i < 3; i++) s.c[i] = mix(mix(mix(mix(s.c[i] * clamp(1 + .5 * g + .35 * k, .5, 1.4), TEA[i], tea), DUST[i] * .7, mud), OLD[i], r * .75), BLOOD[i], m); if (m > .5) s.r = .55;
};
