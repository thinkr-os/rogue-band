// Vesper: porcelain marionette with a hinged jaw, a storm of silver hair and a velvet tailcoat. The voice.
import { waistCut, V, U, SU, cut, cone, ellipsoid, box, tube, disp, symX, noise, ss, mix, clamp, rot, curve, plane, I, shell, grow, folds, bodyFolds, girth, torsoShape, armShape, legShape, cuff, boots, trousers, belt, coatSkirt, lathe, dome, plate, tubeMesh, merge, moved, M, tint, JI, RAD, project2, hit, Sculpt } from './common.js';
import { outerFirst } from './hollow.js';
import { BODIES } from './vesper-bodies.js';
import { HEADS, key } from './vesper-heads.js';
import { ROLE } from '../build/mats.js';
export const prop = { leg: 1.02, torso: .53, neck: .105, shoulder: .182, arm: .305, fore: .275, hand: 1.06, foot: 1.02, hip: .088, armAngle: 48 };
export const tune = { arm: .95 };
const PI2 = Math.PI * 2; // dyes: the velvet is the big garment; lapels, lining, sash, shirt and trousers go with it, porcelain and hair stay what they are
/** Joints, the porcelain and the gold, the shape under the clothes, linen. */
export function kit(S) {
  const { J } = S.rig, H = J.head, cy = H[1] + .090, E = J.foreL, W = J.handL, X = S.rig.hand.X;
  const por = tint(M.ceramic, { hex: '#cfc6b5', scale: 7, str: .3, r: .2 }), gold = tint(M.brass, { hex: '#d2a24a', r: .18, str: .1 });
  const skin = tint(M.ceramic, { hex: '#c2b7a7', r: .34, coat: .4, scale: 7, str: .2 }), t0 = torsoShape(S.rig, { chest: [.140, .165, .100], belly: [.104, .12, .084], pelvis: [.130, .095, .098], sh: .055, trap: .040, neck: .045, k: .08, pec: .034 });
  const silk = tint(M.cloth, { role: ROLE.second, hex: '#141017', layer: 3, scale: 26, str: .10, r: .40, coat: .15, sheen: .05 });
  const ivory = tint(M.cloth, { role: ROLE.second, hex: '#c9bfa9', layer: 2, scale: 22, str: .16, r: .72, sheen: .05 });
  return { J, H, cy, E, W, X, por, gold, skin, silk, ivory, t0 };
}
/** A head: the mask is always there, with its jaw. HEADS choose what grows or stands on it. An outfit calls on.neck(sdf) when the shirt is done and on.breast(z(y)) when the front is. */
export function build(S) {
  S.scale = { head: 1.13, handL: 1.05, handR: 1.05 }; const C = kit(S), { wear } = S, none = () => { }, own = wear.extra === 'own';
  mask(S, C); (HEADS[wear.head] || hair)(S, C); (BODIES[wear.body] || tails)(S, C, { neck: own ? (f) => cravat(S, C, f) : none, breast: own ? (z) => jabot(S, C, z) : none });
  if (wear.extra === 'key') key(S, C); hands(S, C); outerFirst(S);
}
function mask(S, C) {
  const { cy, por, gold } = C;
  let f = SU(.030, ellipsoid([0, cy + .026, -.002], [.078, .096, .092]), ellipsoid([0, cy - .030, .022], [.058, .062, .068]), symX(ellipsoid([.043, cy - .010, .055], [.026, .017, .026], rot(0, 20, 16))), ellipsoid([0, cy - .082, .058], [.025, .021, .026]));
  f = SU(.012, f, symX(tube([[.010, cy + .035, .088, .008], [.034, cy + .043, .083, .0085], [.062, cy + .036, .058, .006]], 5)), tube([[0, cy + .034, .088, .0075], [0, cy + .010, .100, .0075], [0, cy - .012, .113, .0076]], 4), symX(ellipsoid([.0082, cy - .0155, .102], [.0050, .0046, .0068])));
  f = cut(.010, f, symX(ellipsoid([.031, cy + .015, .098], [.0205, .0125, .018], rot(0, 18, 7)))); f = SU(.004, f, symX(ellipsoid([.031, cy + .014, .070], [.0195, .013, .0155], rot(0, 18, 7))));
  f = SU(.005, f, symX(ellipsoid([.0085, cy - .0435, .0925], [.013, .0052, .010], rot(0, 14, -8))), ellipsoid([0, cy - .0575, .0900], [.017, .0062, .010]));
  C.f = f;
  // jaw: everything between the two marionette lines, below the lips
  const jawV = SU(.002, box([0, cy - .100, .07], [.0285, .0485, .09], .004), box([0, cy - .0535, .1], [.0285, .0022, .06], .001));
  const faceP = () => (p, n, c, s) => { const ax = Math.abs(p[0]), bl = p[2] > .03 ? Math.exp(-((ax - .052) ** 2 + (p[1] - cy + .014) ** 2) / .00020) * .30 : 0, sock = p[2] > .03 ? .30 * ss(1.9, .9, Math.hypot((ax - .031) / .023, (p[1] - cy - .0145) / .0125)) : 0; s.c[0] *= 1 - sock; s.c[1] *= (1 - bl) * (1 - sock); s.c[2] *= (1 - bl) * (1 - sock * .7); };
  const skull = cut(.0015, f, jawV); S.part(skull, por, { name: 'mask', h: .0040, w: 'head', box: [-.09, cy - .12, -.10, .09, cy + .135, .14], paint: faceP(), occ: f });
  S.part(I(.0015, grow(f, -.0006), grow(jawV, -.0012)), por, { name: 'jaw', h: .0036, w: 'jaw', box: [-.04, cy - .12, .0, .04, cy - .045, .14], paint: faceP(), occlude: false });
  S.part(I(.002, grow(f, -.010), box([0, cy - .06, .03], [.040, .05, .05], .004)), tint(M.gloss, { hex: '#1a0306', coat: 0, r: .8 }), { name: 'throat', h: .008, w: 'head', occlude: false });
  for (const s of [1, -1]) { S.place(dome(.0052, .0032, 12, 4), hit(f, .0325 * s, cy - .047).p, [s * .6, 0, 1], gold, { w: 'head' });
    S.cord(f, [[.0290 * s, cy - .052, .12], [.0300 * s, cy - .075, .10], [.0290 * s, cy - .100, .08]], .0009, tint(M.gloss, { hex: '#1b1012' }), { w: 'head', lift: .0001 }); }
  // stage paint: inlaid lacquer with razor edges, one patch of surface per shape. lo/hi(q) give the lower and upper outline over q = -1..1
  const inlay = (nu, nv, X, lo, hi, mt, w, lift = .0010) => { const pos = [], nrm = [], idx = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = i / nu * 2 - 1, a = lo(q), h = hit(f, X(q), cy + mix(a, hi(q), j / nv)); pos.push(...V.mad(h.p, h.n, lift)); nrm.push(...h.n); } const o = X(1) > X(-1); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; o ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1); } S.mesh({ pos, nrm, idx }, mt, { w }); };
  const inkM = tint(M.gloss, { hex: '#070507', coat: 1, r: .16 }), rouge = tint(M.gloss, { hex: '#5e060d', coat: 1, r: .16 }), plum = tint(M.gloss, { hex: '#3d0b36', coat: 1, r: .22 }), sg = q => Math.sign(q) * q * q;
  for (const s of [1, -1]) {
    const slant = q => .0145 + q * .0034, al = q => Math.pow(Math.max(0, 1 - q * q), .75), far = q => ss(.4, 1, q); // an almond with a long thorn above and below: the marionette lines
    inlay(34, 9, q => s * (.0318 + sg(q) * .0238 + .0060 * far(q)), q => slant(sg(q)) - .0118 * al(sg(q)) - .060 * Math.exp(-Math.abs(sg(q)) / .068) + .006 * far(q), q => slant(sg(q)) + .0122 * al(sg(q)) + .066 * Math.exp(-Math.abs(sg(q)) / .068) + .0066 * far(q), inkM, 'head');
    inlay(14, 2, q => s * mix(.0125, .0660, (q + 1) / 2), q => { const t = (q + 1) / 2; return .0375 + .0215 * Math.sin(t * 2.25) - .0044 * Math.sin(t * Math.PI) - .010 * t * t; }, q => { const t = (q + 1) / 2; return .0381 + .0215 * Math.sin(t * 2.25) + .0010 * Math.sin(t * Math.PI) - .010 * t * t; }, inkM, 'head', .0014);
    // glass eyes on a hinge: a burning ring in black glass under a lacquered lid
    const eh = hit(f, s * .0318, cy + .0140), ec = V.mad(eh.p, [s * .10, 0, 1], -.0066), er = .0128, gaze = V.norm([s * .10, -.02, 1]), sph = (el, az, r) => { const y = Math.sin(el), c = Math.cos(el), x = Math.sin(az) * c, z = Math.cos(az) * c, k = s * .24; return V.add(ec, V.mul(V.norm([x * Math.cos(k) - y * Math.sin(k), x * Math.sin(k) + y * Math.cos(k), z]), r)); };
    S.place(dome(er, er, 16, 6), ec, gaze, tint(M.glass, { hex: '#050305' }), { w: 'head' }); S.place(tubeMesh([...Array(16)].map((_, i) => { const a = i / 16 * PI2; return [Math.cos(a) * .0044, Math.sin(a) * .0044, er * .938]; }), .0017, 5, { closed: true, section: [1, .55], normals: Array(16).fill([0, 0, 1]) }), ec, gaze, tint(M.glass, { emit: 1 }), { w: 'head' });
    S.sheet((u, v) => sph(mix(1.6, .36 + .10 * Math.cos((u - .5) * 3), v), mix(-1.5, 1.5, u), er + .0010), 14, 5, plum, { w: 'head', thick: .0010, pipe: { mat: gold, r: .0009, front: false } });
  }
  const lip = q => 1 - Math.pow(Math.abs(q), 1.9);
  inlay(22, 4, q => -q * .0205, q => -.0520 + .0016 * q * q, q => -.0520 + .0016 * q * q + .0122 * lip(q) - .0030 * Math.exp(-((q / .15) ** 2)), rouge, 'head', .0012); inlay(20, 4, q => -q * .0180, q => -.0553 - .0096 * lip(q), () => -.0553, rouge, 'jaw', .0009);
  for (const c of [[[.022, cy + .118, .05], [.030, cy + .098, .08], [.020, cy + .082, .09], [.034, cy + .066, .09], [.044, cy + .052, .08]], [[.030, cy + .098, .08], [.048, cy + .092, .07], [.060, cy + .098, .05]], [[.034, cy + .066, .09], [.020, cy + .056, .10]], [[-.066, cy - .010, .05], [-.050, cy - .026, .08], [-.056, cy - .044, .06], [-.046, cy - .062, .06]], [[-.050, cy - .026, .08], [-.036, cy - .030, .09]]]) S.cord(f, c, .0011, gold, { w: 'head', lift: .0002, sides: 5 });
}
/** Silver: the hair, and the calmer top of it. */
export const silver = () => { const sil = tint(M.hair, { hex: '#8d8a95', r: .36, str: .55, scale: 12, sheen: .06 }), crown = tint(sil, { str: .10 }); return { sil, crown }; };
export function scalp(S, { cy }) { const { crown } = silver(); const scalp = SU(.03, ellipsoid([0, cy + .040, -.020], [.087, .098, .094]), ellipsoid([0, cy - .01, -.050], [.075, .085, .055])); S.part(cut(.01, scalp, ellipsoid([0, cy - .012, .075], [.082, .118, .080])), tint(crown, { hex: '#3a3740' }), { name: 'scalp', h: .010, w: 'head' }); }
/** Seeded chance and the locks made with it. */
export function comb(S) {
  let sd = 9; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, ri = (a, b) => mix(a, b, rnd());
  /** A lock as a flat, arched ribbon of strands: each strand keeps its own shade and tilt from root to tip, so light breaks up along the hair instead of rolling over a noodle. */
  const tress = (pts, mt, { normal, K = 6, sub = 2, arch = .42, tone = 1, under = .35, w }) => {
    const P = curve(pts, sub), n = P.length, pos = [], nrm = [], idx = [], ts = [], ks = [], tilt = [...Array(K + 1)].map(() => ri(-.75, .75)), sh = [...Array(K + 1)].map((_, k) => tone * (k === 0 || k === K ? .55 : ri(.62, 1.30))); let N = V.norm(normal);
    for (let i = 0; i < n; i++) { const T = V.norm(V.sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)])); N = V.norm(V.sub(N, V.mul(T, V.dot(N, T)))); const Q = V.cross(T, N), r = Math.max(P[i][3], .0002), t = i / (n - 1);
      for (let k = 0; k <= K; k++) { const x = k / K * 2 - 1, h = arch * (1 - x * x) + (k & 1 ? .07 : -.05); pos.push(...V.add(P[i], V.add(V.mul(Q, x * r), V.mul(N, h * r)))); nrm.push(...V.norm(V.add(N, V.mul(Q, x * .95 + tilt[k])))); ts.push(t); ks.push(k); }
      for (const x of [1, -1]) { pos.push(...V.add(P[i], V.mul(Q, x * r))); nrm.push(...V.norm(V.add(V.mul(N, -1), V.mul(Q, x * .5)))); ts.push(t); ks.push(-1); } }
    const row = K + 3; for (let i = 0; i + 1 < n; i++) { for (let k = 0; k < K; k++) { const a = i * row + k, b = a + row; idx.push(a, a + 1, b, a + 1, b + 1, b); } const a = i * row + K + 1, b = a + row; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    S.mesh({ pos, nrm, idx, ts }, mt, { w, paint: (p, nn, cc, z, i, m) => { const k = ks[i], t = m.ts[i], q = (k < 0 ? under * tone : sh[k]) * mix(.42, 1.08, ss(0, .42, t)); for (let e = 0; e < 3; e++) z.c[e] *= q; if (k < 0) z.ao *= .4 + .6 * under; } });
  };
  return { ri, tress };
}
export function hair(S, C, { n: many = 116 } = {}) {
  const { cy } = C, { sil, crown } = silver(), G = []; scalp(S, C); const { ri, tress } = comb(S);
  for (let k = 0; k < 9; k++) { const a = mix(-112, 112, k / 8) * RAD, back = [Math.sin(a), 0, -Math.cos(a)], r0 = [back[0] * .085, cy + .088 - .028 * Math.abs(k - 4) / 4, -.02 + back[2] * .080], L = .50 - .030 * Math.abs(k - 4), P = [r0]; for (let i = 1; i <= 5; i++) { const t = i / 5; P.push([r0[0] + back[0] * (.010 + .050 * Math.sin(t * 2.2)), r0[1] - L * t * (.80 + .20 * t) + .006 * Math.sin(t * Math.PI), r0[2] + back[2] * (.012 + .046 * Math.sin(t * 2.0)) - .020 * t]); } G.push(S.chain('hair' + k, 'head', P, { stiff: .045, damp: .95, grav: .8, rad: .035, body: true, wind: .6 })); }
  for (let i = 0; i < many; i++) { const u = ((i * .61803) % 1), q = u * 8, k = Math.min(7, Math.floor(q)), fr = q - k, a = G[k], b = G[k + 1], layer = i % 3, up = [0, .030 - layer * .022 + ri(-.01, .01), 0], L = ri(.62, 1.16), pts = [], sw = ri(-1.6, 1.6), wd = ri(.012, .024), out = ri(-.4, 1.3) * .026 * (1 - layer * .25); const g = (t) => { const m = clamp(t) * 5, j = Math.min(4, Math.floor(m)); return V.lerp(V.lerp(a.pts[j], a.pts[j + 1], m - j), V.lerp(b.pts[j], b.pts[j + 1], m - j), fr); };
    for (let j = 0; j <= 7; j++) { const t = j / 7 * L, p = g(Math.min(1, t)), rad = V.norm([p[0], 0, p[2] + .02]), wv = Math.sin(t * 7 + i) * .016 * t; pts.push([p[0] + rad[0] * (out * Math.min(1, t * 3)) + rad[2] * wv * sw, p[1] + up[1] * (1 - t * .5) + (t > 1 ? -(t - 1) * .45 : 0), p[2] + rad[2] * (out * Math.min(1, t * 3)) - rad[0] * wv * sw, wd * (j === 0 ? .5 : Math.pow(1 - j / 7.02, .62)) * (.95 + .2 * Math.sin(j * 1.7 + i))]); }
    const c = ri(.62, 1.2), gA = a, gB = b, nr = V.norm([g(.4)[0], .15, g(.4)[2] + .02]); tress(pts, sil, { normal: nr, tone: c, w: (x, y, z, o, vi, tb) => { const t = Math.min(1, tb.ts[vi] * L); const m = t * 5 - .5, j = Math.floor(m), ff = ss(0, 1, m - j), j0 = clamp(j, 0, 4), j1 = clamp(j + 1, 0, 4); o[0] = gA.bone + j0; o[1] = (1 - fr) * (1 - ff); o[2] = gA.bone + j1; o[3] = (1 - fr) * ff; o[4] = gB.bone + j0; o[5] = fr * (1 - ff); o[6] = gB.bone + j1; o[7] = fr * ff; } }); }
  // the crown sweeps back over the head and falls onto the long hair as an uneven top layer, handing over from the skull to the chains on the way
  for (let i = 0; i < 34; i++) { const under = i >= 26, a = under ? mix(-1.2, 1.2, (i - 25.5) / 8) : mix(-1.45, 1.45, (i + .5) / 26), r0 = [Math.sin(a) * .073, cy + .094 - .034 * a * a, .062 * Math.cos(a * .85) - .006], c = ri(.75, 1.2), q = clamp((Math.atan2(r0[0] * 1.6, .125) / (112 * RAD) + 1) * 4, 0, 7.99), k = Math.floor(q), fr = q - k, A = G[k], B = G[k + 1], end = under ? ri(.42, .60) : ri(.17, .44), dr = ri(-.006, .006);
    const g = (t, o, y) => { const m = t * 5, j = Math.min(4, Math.floor(m)), v = V.lerp(V.lerp(A.pts[j], A.pts[j + 1], m - j), V.lerp(B.pts[j], B.pts[j + 1], m - j), fr), n = V.norm([v[0], 0, v[2] + .02]); return [v[0] + n[0] * o + dr * t * 5, v[1] + y, v[2] + n[2] * o]; }, low = under ? -.006 : 0;
    const pts = [[...r0, .0015], [r0[0] * 1.08, r0[1] + .036 + low, r0[2] - .010, .013], [r0[0] * 1.22, r0[1] + .058 + low, r0[2] - .050, .017], [r0[0] * 1.38, r0[1] + .050 + low, r0[2] - .105, .017], [...g(0, .020 + low, .024), .017], [...g(end * .45, .030 + low, .004), .015], [...g(end * .8, .027 + low, 0), .010], [...g(end, .020 + low, 0), .0016]]; { const side = ss(.45, 1.0, Math.abs(a)), p3 = pts[3], p5 = pts[5]; for (let e = 0; e < 3; e++) pts[4][e] = mix(pts[4][e], (p3[e] + p5[e]) / 2 + (e === 1 ? .008 : 0), side); pts[2][1] -= .016 * side; pts[3][1] -= .020 * side; } // over the ears it goes straight back, not up and round
    const at = [0, 0, 0, 0, 0, end * .45, end * .8, end];
    tress(pts, crown, { normal: V.norm([Math.sin(a), .9, .25]), tone: c, w: (x, y, z, o, vi, tb) => { const pj = tb.ts[vi] * 7, j = Math.min(6, Math.floor(pj)), t = mix(at[j], at[j + 1], pj - j), f = ss(3.4, 4.8, pj), m = t * 5 - .5, e = Math.floor(m), ff = m < 0 ? 0 : ss(0, 1, m - e), e0 = clamp(e, 0, 4), e1 = clamp(e + 1, 0, 4); o.fill(0); o[0] = A.bone + e0; o[1] = (1 - fr) * (1 - ff) * f; o[2] = B.bone + e0; o[3] = fr * (1 - ff) * f; if (f < 1) { o[4] = JI.head; o[5] = 1 - f; } else { o[4] = A.bone + e1; o[5] = (1 - fr) * ff; o[6] = B.bone + e1; o[7] = fr * ff; } } }); }
  for (const [s, L, z] of [[1, .27, .058], [-1, .37, .052]]) { // two loose strands from the parting frame the mask
    const P = [[.012 * s, cy + .130, z - .040], [.054 * s, cy + .114, z + .004], [.092 * s, cy + .050, z + .016], [.093 * s, cy + .098 - L * .62, z + .018], [.082 * s, cy + .098 - L, z + .030]], c = S.chain('fr' + (s > 0 ? 'L' : 'R'), 'head', P, { stiff: .10, damp: .94, rad: .02, body: true });
    for (let i = 0; i < 4; i++) { const n = P.length - 1; tress(P.map((p, j) => [p[0] + s * ri(-.006, .006) * j * .6, p[1] + ri(-.004, .004) - (j === n ? ri(-.03, .05) : 0), p[2] + (i - 1.5) * .0065 * Math.min(1, j) + ri(-.003, .003), [.002, .0125, .0150, .0125, .0008][j] * ri(.8, 1.15)]), sil, { normal: [s, .15, .55], sub: 4, under: .85, tone: ri(.8, 1.25), w: (x, y, zz, o, vi, tb) => { const t = tb.ts[vi]; o.fill(0); Sculpt.along(c, t, o); if (t < .12) { const q = t / .12; o[1] *= q; o[3] *= q; o[4] = JI.head; o[5] = 1 - q; } } }); } }
}
/** Porcelain throat over a shirt. */
export function bust(S, { J, cy, t0, skin }, silk) {
  const neckF = I(.003, SU(.02, t0, cone([0, J.neck[1], -.018], [0, cy - .06, -.004], .047, .046)), plane([0, J.spine2[1], 0], [0, -1, 0])); S.part(neckF, silk, { paint: (p, n, c, s) => { if (p[1] > J.neck[1] + .020) { for (let k = 0; k < 3; k++) s.c[k] = skin.col[k]; s.r = skin.r; s.coat = skin.coat; s.str = 0; s.sheen = 0; s.role = 0; } }, name: 'chest', h: .0095, box: [-.2, J.spine2[1] - .02, -.15, .2, cy - .03, .17] });
  return neckF;
}
function cravat(S, { J, gold, ivory }, neckF) {
  { const top = J.neck[1] + .066, low = J.neck[1] - .004, rings = [...Array(7)].map((_, i) => girth(neckF, mix(top, low, i / 6), -.012, 40)); // the cravat, wound three times round the throat
    S.sheet((u, v) => { const a = u * PI2, fr = .5 + .5 * Math.cos(a), m = Math.min(5, Math.floor(v * 6)), g = mix(rings[m](a), rings[m + 1](a), v * 6 - m), roll = Math.pow(.5 + .5 * Math.sin((v * 2.9 + u + .08 * Math.sin(a * 3)) * PI2), .7), r = Math.min(g, .092) + .0040 + .0085 * roll * ss(0, .1, v) * ss(1, .9, v); return [Math.sin(a) * r, mix(top, low, v) - .010 * fr * v, -.012 + Math.cos(a) * r]; }, 44, 15, ivory, { closedU: true, thick: .004, w: (u, v, o) => { o.fill(0); o[0] = JI.neck; o[1] = 1 - v; o[2] = JI.chest; o[3] = v; } }); }
  const knot = hit(neckF, 0, J.neck[1] + .006).p; S.place(merge(lathe([[.0165, 0], [.0170, .003], [.0140, .0055], [.0120, .0045]], 18), ...[...Array(8)].map((_, i) => { const a = i / 8 * PI2; return moved(dome(.0030, .0026, 8, 2), [Math.cos(a) * .0150, Math.sin(a) * .0150, .0045]); })), V.mad(knot, [0, 0, 1], .0125), [0, .12, 1], gold, { w: 'chest' }); S.place(dome(.0118, .0080, 16, 4), V.mad(knot, [0, 0, 1], .0160), [0, .12, 1], tint(M.glass, { emit: 2 }), { w: 'chest' });
}
function jabot(S, { J, ivory }, z0) {
  for (let k = 0; k < 5; k++) { const y = J.neck[1] - .022 - k * .036, zt = Math.max(z0(y), .070) + .006 + (4 - k) * .0028, zb = Math.max(z0(y - .055), .070) + .012 + (4 - k) * .0028; // the cravat falls in five ruffles over the shirt front
    S.sheet((u, v) => { const q = u * 2 - 1, wd = (.030 + .004 * k) * mix(.62, 1.45, Math.pow(v, .8)), ph = q * 8.2 + k * 1.3; return [q * wd + .005 * v * Math.cos(ph * 1.02), y - v * .058 + .010 * q * q * v - .004 * v * Math.sin(ph), mix(zt, zb, v) + .0105 * Math.sin(ph) * Math.pow(v, .8) - .012 * q * q]; }, 34, 6, ivory, { thick: .0028, w: 'chest' }); }
}
/** Gold on the shoulder, with bullion fringe. */
export function epaulette(S, { J }, coat, s, gold) {
  const A = [J.armL[0] * s, J.armL[1], J.armL[2]], e0 = project2(coat, V.add(A, [s * .030, .10, 0])); e0.p = V.mad(e0.p, e0.n, -.007); S.place(merge(plate([...Array(20)].map((_, i) => { const a = i / 20 * PI2; return [Math.cos(a) * .050, Math.sin(a) * .058]; }), .008, .003), moved(dome(.030, .010, 16, 4), [0, 0, .008])), e0.p, e0.n, gold, { w: s > 0 ? 'clavL' : 'clavR', up: [0, 0, 1] });
  for (let i = 0; i < 22; i++) { const a = (i / 21 - .5) * 3.5, p = V.add(e0.p, V.add(V.mul(V.norm([s * e0.n[1], -Math.abs(e0.n[0]), 0]), Math.cos(a) * .048), [0, 0, Math.sin(a) * .056])), q = V.add(p, [s * .016, -.052, Math.sin(a) * .006]); S.mesh(tubeMesh([p, V.add(V.lerp(p, q, .5), [s * .008, .004, 0]), q], .0034, 5), gold, { w: s > 0 ? 'clavL' : 'clavR' }); }
}
/** Ruffled lace round the wrists. */
export function lace(S, { E, W, X }, ivory) {
  S.sheet((u, v) => { const a = u * PI2, r = mix(.040, .064, v) + .010 * v * Math.sin(a * 11), c = V.mad(V.lerp(E, W, .93), X, v * .058); return V.add(c, V.add(V.mul(S.rig.hand.Y, Math.cos(a) * r), V.mul(S.rig.hand.Z, -Math.sin(a) * r))); }, 110, 6, ivory, { closedU: true, thick: .003, mirrorX: true, w: 'twistL' });
}
function tails(S, C, on) {
  const { J, E, W, X, gold, ivory, silk, t0 } = C; on.neck(bust(S, C, silk));
  // ---- velvet tailcoat
  const y0 = J.hips[1] + .055, vel = tint(M.velvet, { hex: '#2f0729', role: ROLE.main, scale: 9, r: .80, str: .13, sheen: .34 }), lap = tint(M.velvet, { hex: '#0b080d', layer: 3, scale: 26, str: .05, r: .34, sheen: .05, coat: .3 }), bulk = SU(.045, grow(t0, .012), symX(armShape(S.rig, { del: .066, up: .058, elbow: .049, fore: .049, wrist: .044, k: .05 })), symX(ellipsoid(V.add(J.armL, [.014, .022, -.004]), [.062, .056, .066], rot(0, 0, -30))));
  let coat = disp(bulk, folds(bodyFolds(S.rig, { amp: .0082, seed: 91, f: 29, chest: .25, waist: .35 }), .0008), .016); coat = waistCut(coat, y0); coat = I(.004, coat, (x, y, z) => (Math.abs(x) - W[0]) * X[0] + (y - W[1]) * X[1] + .022);
  const vl = (y) => mix(.018, .092, ss(J.spine2[1] - .03, J.neck[1] + .01, y)); coat = cut(.006, coat, (x, y, z) => z > -.01 ? (Math.abs(x) - vl(y)) * .85 : .05, ellipsoid([0, J.neck[1] + .05, -.005], [.066, .085, .070]));
  S.part(coat, vel, { name: 'coat', h: .0100, occ: bulk, box: [-W[0] - .05, W[1] - .03, -.18, W[0] + .05, J.neck[1] + .06, .19] });
  { const nb = J.neck[1] + .015, sy = J.chest[1], z = -.4, seam = (p, r, m, o) => S.cord(coat, p.map(q => hit(coat, q[0], q[1], z, 1).p), r, m, { sub: 16, sides: 5, lift: .0004, ...o }), dk = tint(vel, { hex: '#1c0418' }); // tailoring: centre seam, princess seams, yoke, two waist buttons
    seam([[0, nb, z], [0, sy, z], [0, J.spine2[1], z], [0, y0 + .01, z]], .0016, dk); seam([[.150, J.armL[1] - .10, z], [.108, sy - .02, z], [.066, J.spine2[1] - .02, z], [.046, y0 + .012, z]], .0022, gold, { mirror: true }); seam([[0, J.armL[1] - .025, z], [.07, J.armL[1] - .035, z], [.135, J.armL[1] - .015, z]], .0016, dk, { mirror: true });
    for (const s of [1, -1]) { const q = hit(coat, s * .046, y0 + .034, -.4, 1); S.place(dome(.0125, .008, 16, 5), q.p, q.n, gold); } }
  for (const s of [1, -1]) {
    S.sheet((u, v) => { const y = mix(J.neck[1] + .035, J.spine2[1] - .035, v), w = .082 * Math.pow(Math.sin(Math.min(1, v * 1.15 + .12) * Math.PI), .75) + .004, x = s * (vl(y) - .004 + u * w * (v < .28 && u > .6 ? 1.12 : 1)), q = hit(bulk, x, y); return V.mad(q.p, q.n, .012 + .010 * Math.sin(u * 2.7) * (1 - v * .6)); }, 16, 34, lap, { thick: .006, pipe: { mat: gold, r: .0018 } });
    for (let i = 0; i < 6; i++) { const y = y0 + .012 + i * .034, a = hit(coat, s * (vl(y) + .012), y); S.place(dome(.0072, .005, 12, 4), a.p, a.n, gold); S.cord(coat, [[s * (vl(y) + .012), y, .2], [s * (vl(y) + .045), y + .006, .2], [s * (vl(y) + .066), y + .002, .18], [s * (vl(y) + .062), y - .008, .18]], .0021, gold, { sides: 5 }); }
    // epaulettes with bullion fringe
    epaulette(S, C, coat, s, gold);
  }
  const cu = cuff(S, lap, { t0: .60, t1: .96, r0: .066, r1: .055, thick: .008, amp: .001 }); for (let i = 0; i < 3; i++) S.stamp(cu, V.add(V.lerp(E, W, .68 + i * .085), [.05, .05, -.035]), dome(.006, .004, 10, 3), gold, { mirror: true });
  // ruffled wrist lace and collar
  lace(S, C, ivory);
  S.sheet((u, v) => { const a = mix(18, 342, u) * RAD, h = .120 * (1 - .25 * Math.pow(Math.abs(u - .5) * 2, 4)) * (1 - .62 * ss(.34, .12, Math.abs(u - .5))), r = mix(.074, .135, Math.pow(v, 1.2)) * (1 + .0 * v); return [Math.sin(a) * r * 1.05, J.neck[1] + .000 + v * h, -.026 + Math.cos(a) * r * .95 - v * .030]; }, 64, 12, vel, { thick: .008, back: lap, pipe: { mat: gold, r: .0024 }, w: (u, v, o) => { o.fill(0); o[0] = JI.chest; o[1] = 1; } });
  { const both = U(coat, t0); on.breast(y => hit(both, 0, y).p[2]); }
  const legs = trousers(S, tint(M.cloth, { role: ROLE.second, hex: '#17141a', layer: 3, scale: 20, str: .35, r: .84, sheen: .05 }), { thigh: .074, knee: .048, calf: .050, tuck: .30, amp: .005, hipW: .126, hipD: .094 });
  for (const s of [.004]) S.strap(legs, [[.2, J.thighL[1], 0], [.2, J.shinL[1] + .1, 0], [.18, J.shinL[1], 0], [.18, .32, 0]], .016, .002, lap, { mirror: true, sub: 9 });
  const gt = S.strap(U(coat, legs), [...Array(18)].map((_, i) => { const a = i / 18 * PI2, r = girth(U(grow(t0, .012), legs), y0 - .012)(a) + .01; return [Math.sin(a) * r, y0 - .012, Math.cos(a) * r]; }), .058, .010, tint(M.velvet, { hex: '#5c0910', layer: 3, scale: 24, str: .12, r: .40, sheen: .08 }), { closed: true, sub: 4, lift: .006 });
  coatSkirt(S, vel, { hem: u => .40 + .26 * Math.pow(Math.abs(u - .5) * 2, 3) + .05 * ss(.05, 0, Math.abs(u - .5)), a0: 62, a1: 298, y0: y0 + .012, waist: a => girth(grow(t0, .012), y0 + .012)(a) + .010, hemR: [.32, .40], K: 9, seg: 6, seed: 19, thick: .007, back: tint(M.velvet, { hex: '#6a0a12', r: .42, str: .08, sheen: .12 }), pipe: { mat: gold, r: .0026 }, nu: 100, nv: 32, bow: 1 });
  boots(S, tint(M.boot, { hex: '#0f0d10', scale: 11, str: .2, r: .22, coat: .9 }), { top: .40, r: .050, plat: .020, toe: .042, point: .8, wrinkles: .003, laces: 7, strapMat: gold, laceHex: '#1a1518' });
}
function hands(S, { skin, gold }) {
  // ---- doll hands: turned porcelain phalanges on brass ball joints, black lacquered nails
  const { fingers, H: Hd, Y: hY, Z: hZ } = S.rig.hand, hs = S.rig.prop.hand, c3 = (a, b, r1, r2) => cone(Hd(a), Hd(b), r1 * hs, r2 * hs), ball = (r) => lathe([[0, -r], [r * .75, -r * .66], [r, 0], [r * .75, r * .66], [0, r]], 9);
  const palm = SU(.013 * hs, ...['in', 'mi', 'ri', 'pi'].map(k => { const l = fingers[k].local[0]; return c3([.004, .001, l[2] * .60], [l[0] * .93, l[1] - .001, l[2]], .0140, .0098); }), c3([.012, -.008, .020], [.019, -.007, .027], .0150, .0125), c3([.012, -.007, -.018], [.055, -.007, -.026], .0130, .0100), c3([-.020, 0, 0], [.012, 0, 0], .0190, .0205)); S.part(palm, skin, { name: 'palm', h: .0050, mirror: true, w: 'handL' });
  for (const k in fingers) { const { pts, r } = fingers[k], q = r * (k === 'th' ? .98 : .94); for (let i = 0; i < 3; i++) { const a = V.lerp(pts[i], pts[i + 1], i ? .13 : .10), b = V.lerp(pts[i], pts[i + 1], i < 2 ? .88 : 1), z = 1 - i * .10; S.mesh(tubeMesh([0, .10, .32, .62, .86, 1].map(t => V.lerp(a, b, t)), t => q * z * [.72, 1, .96, .84, i < 2 ? .88 : .70, i < 2 ? .68 : .22][Math.round(t * 5)], 8, { section: [1, .92], normals: Array(6).fill(hY) }), skin, { w: k + (i + 1) + 'L', mirror: true, paint: i < 2 ? null : (p, n, c, s, vi, m) => { if (m.ts[vi] > .55 && V.dot(n, hY) > .1) { s.c[0] = .006; s.c[1] = .004; s.c[2] = .006; } } }); S.mesh(moved(ball(q * z * .82), pts[i]), gold, { w: k + (i + 1) + 'L', mirror: true }); } }
  S.mesh(moved(ball(.0215 * hs), Hd([-.026, 0, 0])), gold, { w: 'handL', mirror: true });
}
