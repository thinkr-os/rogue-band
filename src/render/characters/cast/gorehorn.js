// Gorehorn: a wall of muscle under a horned beast skull, fur mantle, war kilt. The teaspoons are his, thank you.
import { V, U, SU, cut, cone, ellipsoid, box, tube, grow, disp, symX, noise, fbm, ss, mix, clamp, rot, curve, plane, I, girth, torsoShape, legShape, hand, cuff, boots, trousers, belt, coatSkirt, links, lathe, dome, spike, plate, roundRect, tubeMesh, merge, moved, M, tint, RAD, project2 } from './common.js';
import { ROLE } from '../build/mats.js';
import { PI2, ribbon, onSkirt } from './boiler-kit.js';
import { ochre, umber, bone, agedAt, pelt, tip, lea, iron, fur, band, spoon } from './gorehorn-kit.js';
export { fur, band, spoon } from './gorehorn-kit.js';
export const prop = { leg: .97, torso: .62, neck: .045, shoulder: .255, arm: .335, fore: .30, hand: 1.24, foot: 1.18, hip: .108, armAngle: 46 };
export const tune = { arm: 1.35, leg: 1.15 };
/** head: horn(S, C, s) makes what grows on one side, h is how fine the skull is cut, on(S, C) what sits on top; hide(C) says what of the skull it covers. */
import { plaid, ironclad, cardigan } from './gorehorn-body.js';
import { antlers, crown, bobble, teaspoons } from './gorehorn-head.js';
const HEAD = { own: { horn: oxHorn }, 'antlers': antlers, 'crown': crown, 'bobble': bobble }, BODY = { own: warKilt, 'plaid': plaid, 'iron': ironclad, 'cardigan': cardigan }, EXTRA = { own: furMantle, 'teaspoons': teaspoons };
/** body(S, C) calls C.extra() as soon as the shoulders are there; C.puff is how much its clothes add to them. */
export function build(S) {
  S.scale = { head: 1.12 }; const { J } = S.rig, H = J.head, cy = H[1] + .075, A = J.armL; let sd = 1;
  const C = { J, H, cy, A, E: J.foreL, W: J.handL, X: S.rig.hand.X, Y: S.rig.hand.Y, Z: S.rig.hand.Z, rnd: () => (sd = (sd * 16807) % 2147483647) / 2147483647, many: Math.pow(S.detail, -1.1), fat: Math.pow(S.detail, .5), puff: 0, furred: S.wear.extra === 'own', extra: (f, lift = 0) => EXTRA[S.wear.extra]?.(S, C, f, lift) };
  C.base = SU(.05, symX(cone([.05, J.neck[1] + .02, -.05], [.262, A[1] + .024, -.022], .076, .092)), cone([-.09, J.neck[1] - .06, -.10], [.09, J.neck[1] - .06, -.10], .095), cone([0, J.neck[1] - .01, -.020], [0, cy - .040, -.018], .108, .093), symX(cone([0, J.neck[1] - .050, .050], [.10, J.neck[1] - .025, .020], .058, .064)));
  const head = HEAD[S.wear.head]; skull(S, C, head); head.on?.(S, C); BODY[S.wear.body](S, C);
}
/** Beast skull: long muzzle, deep sockets, cheek arches, teeth. The same one under everything he puts on it. */
function skull(S, C, head) {
  const { cy } = C, aged = agedAt(cy), o = head.hide ? { under: head.hide(C), depth: .004 } : {};
  let sk = SU(.022, ellipsoid([0, cy + .030, -.008], [.086, .080, .110]), ellipsoid([0, cy + .026, .072], [.060, .044, .052]), symX(I(.007, cone([.040, cy + .066, .012], [.092, cy + .084, .006], .046, .0445), plane([.102, cy + .085, .006], [1, .22, -.06]))),
    tube([[0, cy + .016, .085, .046], [0, cy - .030, .150, .034], [0, cy - .066, .200, .0285]], 4), symX(tube([[.018, cy + .034, .122, .0155], [.054, cy + .047, .104, .0200], [.088, cy + .044, .066, .0180], [.094, cy + .010, .030, .015]], 4)), symX(tube([[.032, cy - .050, .137, .0185], [.074, cy - .020, .092, .0190], [.092, cy - .004, .028, .013]], 5)), symX(ellipsoid([.029, cy - .078, .152], [.017, .020, .055], rot(24, 0, 0))));
  sk = cut(.007, sk, symX(ellipsoid([.050, cy + .012, .106], [.0275, .0225, .052], rot(0, 22, -20))), symX(ellipsoid([.080, cy - .010, .055], [.016, .017, .045])));
  sk = cut(.005, sk, symX(ellipsoid([.0125, cy - .042, .222], [.0088, .023, .036], rot(-28, 0, 12))), ellipsoid([0, cy - .125, .120], [.024, .042, .090]));
  sk = cut(.0025, sk, tube([[.012, cy + .112, .040, .0016], [.020, cy + .098, .078, .0030], [.014, cy + .076, .102, .0026], [.030, cy + .058, .118, .0012]], 3), tube([[-.030, cy - .020, .136, .0010], [-.024, cy - .036, .160, .0026], [-.030, cy - .058, .176, .0012]], 3)); // old wounds: one across the brow, one down the muzzle
  sk = disp(sk, (x, y, z) => .0018 * fbm(x * 40, y * 40, z * 40, 3) - .0026 * ss(.03, .0, Math.abs(noise(x * 13, y * 13 + 4, z * 13))) * ss(cy, cy + .05, y) + .0030 * ss(.055, .085, Math.abs(x)) * ss(cy + .04, cy + .06, y) * noise(x * 45, y * 45, z * 45), .006);
  S.part(sk, bone, { ...o, name: 'skull', h: head.h || .0051, w: 'head', box: [-.13, cy - .13, -.13, .13, cy + .135, .245], paint: (p, n, c, s) => { aged(p, n, c, s); const f = fbm(p[0] * 9, p[1] * 9 + 3, p[2] * 9, 3), so = Math.hypot(Math.abs(p[0]) - .050, (p[1] - cy - .012) * 1.2, (p[2] - .090) * .75), no = Math.hypot(Math.abs(p[0]) - .0125, (p[1] - cy + .044) * .5, (p[2] - .212) * .7), d = Math.max(ss(.037, .022, so), ss(.0125, .007, no)); for (let k = 0; k < 3; k++) s.c[k] *= 1 - d * .97; if (d > .5) s.coat = 0;
    const drag = noise(p[0] * 150, p[1] * 14, p[2] * 14), stripe = p[1] > cy - .035 && p[2] > -.05 ? ss(.0165 + .005 * f, .0125 + .005 * f, Math.abs(p[0])) * ss(-.62, -.25, drag + ss(cy - .035, cy + .02, p[1]) * .6 - .1) : 0; for (let k = 0; k < 3; k++) s.c[k] = mix(s.c[k], ochre[k], stripe * .94 * (1 - d)); } });
  // lower jaw: hangs on the jaw joint, so he bellows along
  const md = disp(SU(.012, symX(tube([[.0, cy - .131, .172, .0145], [.026, cy - .126, .150, .0155], [.050, cy - .108, .098, .0160], [.070, cy - .082, .040, .0170], [.082, cy - .040, .012, .0125]], 4))), (x, y, z) => .0014 * fbm(x * 40, y * 40, z * 40, 2), .003);
  S.part(md, bone, { name: 'jaw', h: .0062, w: 'jaw', paint: aged });
  const ivory = tint(M.bone, { hex: '#cdb98a', r: .34, coat: .35, str: .25 }), tooth = (a, b, c, r, w, sd = 6) => S.mesh(tubeMesh(curve([a, b, c], 3), t => r * (1 - t * .88), sd, { section: [1, .8] }), ivory, { w, paint: (q, n, cc, z) => { const d = ss(.55, .05, V.dist(q, a) / V.dist(a, c)); for (let k = 0; k < 3; k++) z.c[k] *= mix(1, [.42, .28, .15][k], d); } });
  for (const s of [1, -1]) {
    const eye = [.050 * s, cy + .009, .086], look = [.20 * s, -.04, 1]; S.place(lathe([[.0088, 0], [.0076, .003], [.004, .0052], [0, .006]], 12), eye, look, tint(M.glass, { emit: 1 }), { w: 'head' }); S.place(lathe([[.0165, -.004], [0, -.0035]], 14), eye, look, tint(M.glass, { emit: 2 }), { w: 'head' });
    for (let i = 0; i < 7; i++) { const t = i / 6, p = V.lerp([.015, cy - .092, .216], [.043, cy - .076, .105], t), big = i === 1 ? 2.5 : 1; tooth([p[0] * s, p[1] + .014, p[2]], [p[0] * s * 1.05, p[1] - .005 * big, p[2] + .003 * big], [p[0] * s * 1.02, p[1] - .015 * big, p[2] - .003], .0060 * (.8 + .2 * big), 'head'); }
    tooth([.024 * s, cy - .122, .160], [.050 * s, cy - .100, .182], [.056 * s, cy - .048, .180], .0105, 'jaw', 8); for (let i = 0; i < 4; i++) { const p = V.lerp([.034, cy - .110, .136], [.056, cy - .090, .080], i / 3); tooth([p[0] * s, p[1] - .006, p[2]], [p[0] * s, p[1] + .006, p[2]], [p[0] * s * .98, p[1] + .017, p[2]], .0052, 'jaw', 5); }
    head.horn?.(S, C, s);
  }
}
/** Horns sweep out, down, then up: growth rings stand proud at the root and wear away towards the point. */
export function oxHorn(S, { cy }, s) {
  const P = curve([[.070, cy + .074, .012, .0365], [.125, cy + .092, .004, .0355], [.200, cy + .080, -.012, .032], [.258, cy + .100, -.010, .0265], [.292, cy + .165, .018, .0195], [.288, cy + .240, .055, .0115], [.262, cy + .300, .088, .0008]], 12), N = P.length, rg = i => { const t = i / (N - 1); return t < .80 ? [.30, 1, .72, .12][(i + 2) % 4] * (1 - t * .85) : 0; }, R = P.map((p, i) => p[3] * (.965 + .085 * rg(i) + .025 * noise(i * .7, s * 3, 1)));
  const pts = P.map(p => [p[0] * s, p[1], p[2]]), h = tubeMesh(pts, t => R[Math.round(t * (N - 1))], 14, { section: [1, .86], cap: false }); for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), d = V.sub(pts[b], pts[a]), l = V.len(d), T = V.mul(d, 1 / l), k = (R[b] - R[a]) / l; for (let j = 0; j < 15; j++) { const o = (i * 15 + j) * 3, n = V.norm(V.mad([h.nrm[o], h.nrm[o + 1], h.nrm[o + 2]], T, -k)); for (let c = 0; c < 3; c++) h.nrm[o + c] = n[c]; } }
  S.mesh(h, tint(M.bone, { hex: '#33261a', layer: 9, r: .40, coat: .22, scale: 4, str: .32 }), { w: 'head', paint: (p, n, c, z, i) => { const q = Math.floor(i / 15), t = q / (N - 1), l = ss(.30, .85, t + .10 * noise(p[0] * 30, p[1] * 30, p[2] * 30)), g = t < .80 ? .42 + .75 * rg(q) / (1 - t * .85) : 1.05, e = 1 - .75 * ss(.90, 1, t); for (let k = 0; k < 3; k++) z.c[k] = mix(z.c[k], [.50, .385, .235][k], l) * mix(g, 1, ss(.6, .82, t)) * e; } });
  for (const [q, r2] of [[.130, .0405], [.156, .0395]]) S.place(tubeMesh([...Array(20)].map((_, i) => { const a = i / 20 * PI2; return [Math.cos(a) * r2, Math.sin(a) * r2 * .92, 0]; }), .0050, 6, { closed: true }), [q * s, cy + .0915, .001], [s, -.02, -.15], M.brass, { w: 'head' });
  if (s > 0) for (const [x, k, ro] of [[.130, 1.15, 5], [.157, .95, -7]]) S.place(moved(spoon(k), [0, -.034, .004]), [x, cy + .091, .004], [.25, 0, 1], M.steel, { w: 'head', roll: ro }); // two from a railway hotel
}
/** Neck, torso and arms: heavy anatomy. */
export function flesh(S, C, o = {}) {
  const { J, cy, A, E, W, X, base } = C, scars = o.scars !== false && !o.hide;
  const neck = cone([0, J.neck[1] - .06, -.03], [0, cy - .03, -.015], .098, .082);
  const mid = (a, b, t, o = [0, 0, 0]) => V.add(V.lerp(a, b, t), o), aR = rot(0, 0, -46 + 90);
  const armM = SU(.026, ellipsoid(V.add(A, [.020, -.004, 0]), [.090, .098, .088], rot(0, 0, -20)), cone(mid(A, E, .12), E, .070, .052), ellipsoid(mid(A, E, .52, [.006, .006, .030]), [.050, .092, .048], aR), ellipsoid(mid(A, E, .46, [0, 0, -.032]), [.047, .100, .046], aR), cone(E, mid(E, W, .30), .054, .0645), cone(mid(E, W, .30), mid(E, W, .98), .0645, .040), ellipsoid(mid(E, W, .24, [-.010, -.014, -.022]), [.032, .080, .034], aR), ellipsoid(mid(E, W, .22, [.012, .014, .012]), [.034, .082, .038], aR));
  let body = SU(.05, torsoShape(S.rig, { chest: [.205, .185, .135], belly: [.160, .135, .118], pelvis: [.168, .10, .125], trap: .082, sh: .078, k: .08, lat: .072 }), neck, symX(ellipsoid([.088, J.chest[1] + .052, .092], [.095, .070, .052], rot(8, 14, 8))), symX(armM));
  body = cut(.030, body, cone([0, J.chest[1] + .10, .165], [0, J.chest[1] + .01, .175], .010, .012), symX(tube([[.02, J.chest[1] - .028, .172, .010], [.10, J.chest[1] - .025, .150, .012], [.17, J.chest[1] + .02, .11, .012]], 4)));
  const abs = (x, y, z) => { if (z < .03) return 0; const ax = Math.abs(x), t = (y - J.spine1[1] + .03) / .062, r = t - Math.floor(t), m = ss(.085, .055, ax) * ss(J.chest[1] - .035, J.chest[1] - .07, y) * ss(J.hips[1] - .01, J.hips[1] + .05, y); return m * (.0095 * Math.pow(Math.sin(r * Math.PI), .5) - .006 * Math.exp(-ax * ax / .00012)) ; };
  const serr = (x, y, z) => { const ax = Math.abs(x); const m = ss(.12, .15, ax) * ss(.21, .185, ax) * ss(J.spine2[1] - .04, J.spine2[1] + .02, y) * ss(J.chest[1] + .03, J.chest[1] - .01, y) * ss(-.02, .02, z); return m * .006 * Math.sin((y * 1.0 + ax * .5 - z * .4) * 130); };
  const vein = (x, y, z) => { const n = Math.abs(noise(x * 11 + 3, y * 11, z * 11)); return .0022 * ss(.035, .0, n) * ss(.26, .34, Math.abs(x)); };
  body = disp(body, (x, y, z) => abs(x, y, z) + serr(x, y, z) + vein(x, y, z) + .0025 * fbm(x * 12, y * 12, z * 12, 2), .016);
  const tatt = (p, n, c, s) => { // weather, bruises and road dirt; the ink itself is laid on below, where it stays sharp
    const v = fbm(p[0] * 7, p[1] * 7, p[2] * 7, 3), ax = Math.abs(p[0]), red = ss(0, .35, fbm(p[0] * 11 + 5, p[1] * 11, p[2] * 11, 2)), up = ss(J.neck[1] - .06, J.neck[1] + .03, p[1]) * ss(.20, .10, ax), wst = ss(J.hips[1] + .11, J.hips[1] + .02, p[1]), k = clamp(ss(.05, .4, v) * .45 + up * .9 + wst * .4 + ss(.05, .30, V.dot(V.sub([ax, p[1], p[2]], E), X)) * .35); s.c[0] *= 1 + v * .22 + red * .14; s.c[1] *= 1 + v * .10 - red * .06; s.c[2] *= 1 + v * .06 - red * .08; for (let i = 0; i < 3; i++) s.c[i] = mix(s.c[i], umber[i] * .6, k); s.r = mix(s.r, .8, k); };
  const skin = tint(M.skin, { hex: '#6f4835', r: .52, scale: 9, str: .5, coat: .04 });
  let bodyC = I(.004, body, plane([0, J.hips[1] - .02, 0], [0, -1, 0])); bodyC = I(.003, bodyC, (x, y, z) => (Math.abs(x) - W[0]) * X[0] + (y - W[1]) * X[1] - .004);
  S.part(bodyC, skin, { name: 'body', h: .0110, box: [-.62, J.hips[1] - .04, -.22, .62, cy - .02, .23], paint: tatt, occ: body, ...(C.furred || o.hide ? { under: [C.furred && base, o.hide], depth: .012 } : {}) });
  if (o.ink !== false) { // ash and lampblack: armbands, and three claws' worth of somebody else's opinion across the ribs
    const ink = tint(M.skin, { hex: '#100e10', r: .7, str: .3, scale: 9 }), scar = tint(M.skin, { hex: '#9a6a58', r: .38, str: .2, scale: 9, coat: .15 }), Y = S.rig.hand.Y, Z = S.rig.hand.Z, ring = (t, n, zig = 0) => [...Array(n)].map((_, i) => { const a = i / n * PI2; return V.add(V.mad(A, X, t + (i & 1 ? zig : -zig)), V.add(V.mul(Y, Math.cos(a) * .12), V.mul(Z, Math.sin(a) * .12))); }), C = J.chest[1], o = { mirror: true };
    for (const [t, w] of [[.148, .013], [.238, .015], [.258, .005]]) ribbon(S, body, ring(t, 14), w, ink, { ...o, closed: true, rough: .2 }); ribbon(S, body, ring(.182, 18, .011), .0095, ink, { ...o, closed: true, sub: 2, rough: .15 }); ribbon(S, body, ring(.206, 18, .011), .0055, ink, { ...o, closed: true, sub: 2 });
    if (scars) for (let i = 0; i < 3; i++) ribbon(S, body, [[-.150 + i * .012, C - .075 - i * .034, .13], [-.105, C - .105 - i * .034, .16], [-.055 - i * .006, C - .150 - i * .034, .17]], .0085, scar, { sub: 6, taper: 1, lift: .0014 }); }
  if (o.hands === false) return { body, bodyC, skin, tatt };
  hand(S, tint(skin, {}), { fat: 1.12, h: .0050, paint: (p, n, c, s) => { tatt(p, n, c, s); const k = ss(-.1, .35, fbm(p[0] * 30, p[1] * 30, p[2] * 30, 3)) * .45; for (let i = 0; i < 3; i++) s.c[i] *= 1 - k; } });
  for (const f in S.rig.hand.fingers) { const g = S.rig.hand.fingers[f], a = V.mad(V.lerp(g.pts[2], g.pts[3], .50), S.rig.hand.Y, g.r * .55), d = V.norm(V.sub(g.pts[3], g.pts[2])); S.mesh(tubeMesh([a, V.mad(V.mad(a, d, g.r * 1.1), S.rig.hand.Y, g.r * .22), V.mad(a, d, g.r * 2.0)], t => g.r * mix(.72, .20, t * t), 7, { section: [1, .55], normals: Array(3).fill(S.rig.hand.Y) }), tint(M.bone, { hex: '#1d1510', layer: 9, r: .3, coat: .5, str: .2 }), { mirror: true, w: f + '3L' }); } // thick black nails
  return { body, bodyC, skin, tatt };
}
/** A dense coat over a dark hide, running up the neck to the skull and down to a point on the chest. */
function furMantle(S, { J, cy, base: b0, rnd, many, fat, puff }) {
  const base = puff ? grow(b0, puff) : b0;
  S.part(disp(base, (x, y, z) => .006 * fbm(x * 30, y * 14, z * 30, 2), .01), tint(M.hair, { hex: '#1c130d', r: .9 }), { name: 'furbase', h: .0175 });
  const spots = []; for (let i = 0, n = Math.round(1650 * many); i < 12000 && spots.length < n; i++) {
    const q = project2(base, [mix(-.38, .38, rnd()), mix(J.neck[1] - .19, cy - .03, rnd()), mix(-.24, .16, rnd())]); if (q.n[1] < -.45 || q.p[1] > cy - .045) continue; const nk = ss(J.neck[1] + .01, J.neck[1] + .06, q.p[1]) * ss(.17, .11, Math.abs(q.p[0])), fl = V.norm([q.p[0] * mix(2.4, 1.0, nk), -.75, (q.p[2] + .05) * mix(3.2, 1.6, nk)]), dir = V.norm(V.sub(fl, V.mul(q.n, V.dot(fl, q.n) * .92)));
    spots.push({ p: q.p, n: q.n, dir: V.norm(V.add(dir, [noise(i, 1, 2) * .32, 0, noise(i, 5, 2) * .32])), len: mix(.075, .140, rnd()) * (1 - .30 * nk), r: mix(.0058, .0105, rnd()) * fat, bend: (rnd() - .5) * .5, c: mix(.55, 1.45, rnd() * rnd()), g: rnd() < .22 ? .9 : .35 }); }
  fur(S, spots, pelt, tip); for (const q of spots) if (q.p[0] > .03 && q.p[0] < .24) S.over.push(V.mad(q.p, q.n, .012)); // the guitar strap rides on the coat, not in it
}
/** Leather round the forearms; with spikes, unless he is making an effort. */
export function bracers(S, { E, W }, spiked = true) {
  const br = cuff(S, tint(M.blackLeather, { scale: 11, str: .4 }), { t0: .38, t1: .94, r0: .076, r1: .054, thick: .009, amp: .001, h: .0075 });
  if (!spiked) { const Y = S.rig.hand.Y, Z = S.rig.hand.Z; for (const [t, r] of [[.385, .0865], [.93, .0645]]) S.mesh(tubeMesh([...Array(22)].map((_, i) => { const a = i / 22 * PI2; return V.add(V.lerp(E, W, t), V.add(V.mul(Y, Math.cos(a) * r), V.mul(Z, Math.sin(a) * r))); }), .0048, 6, { closed: true }), M.brass, { mirror: true }); }
  for (const t of spiked ? [.46, .63, .80] : [.63]) for (let k = 0; k < 9; k++) { const a = k / 9 * PI2, c = V.lerp(E, W, t), Y = S.rig.hand.Y, Z = S.rig.hand.Z, d = V.add(V.mul(Y, Math.cos(a)), V.mul(Z, Math.sin(a))); S.stamp(br, V.mad(c, d, .085), t === .63 ? spike(.0095, .034, 10) : dome(.0065, .0045, 10, 3), M.steel, { mirror: true }); }
}
/** Without the fur mantle: a mane down the neck, his own, thinning out between the shoulder blades. */
export function mane(S, { J, cy, rnd, many, fat }, f, far = 1) {
  const T = []; for (let i = 0, n = Math.round(230 * many * far); i < n; i++) { const t = rnd(), y = mix(cy + .030, mix(J.neck[1], J.chest[1] + .01, far), t), q = project2(f, [(rnd() * 2 - 1) * mix(.075, .022, t), y, -.30]); T.push({ p: q.p, n: q.n, dir: V.norm([q.p[0] * 3 + noise(i, 1, 2) * .4, -.9, -.55]), len: mix(.070, .125, rnd()) * mix(1, .6, t), r: mix(.0055, .0100, rnd()) * fat, bend: (rnd() - .5) * .6, c: mix(.55, 1.45, rnd() * rnd()), g: rnd() < .22 ? .9 : .35 }); } fur(S, T, pelt, tip);
}
/** War kilt over trousers, plated belt, harness, bracers with spikes. */
function warKilt(S, C) {
  const { J, cy, E, W, X, many, fat, rnd } = C, { body, bodyC } = flesh(S, C); C.extra(body);
  for (const s of [1, -1]) { const L = S.strap(body, [[.155 * s, J.neck[1] - .02, .06], [.10 * s, J.chest[1] + .06, .2], [.012 * s, J.chest[1] - .035, .2]], .040, .006, lea); for (let i = 5; i < L.length - 3; i += 4) S.place(spike(.0075, .020, 10), V.mad(L[i].p, L[i].n, .003), L[i].n, M.steel); S.strap(body, [[.012 * s, J.chest[1] - .035, .19], [.10 * s, J.chest[1] - .050, .17], [.19 * s, J.chest[1] - .052, .075], [.215 * s, J.chest[1] - .045, -.02], [.17 * s, J.chest[1] - .038, -.10], [.08 * s, J.chest[1] - .03, -.16], [0, J.chest[1] - .028, -.17]], .034, .006, lea, { sub: 5 }); }
  if (!C.furred) { mane(S, C, body); for (const s of [1, -1]) { const L = S.strap(body, [[.150 * s, J.neck[1] - .012, .07], [.158 * s, J.neck[1] + .03, -.02], [.125 * s, J.chest[1] + .09, -.16], [.030 * s, J.chest[1] - .028, -.18]], .040, .006, lea, { sub: 7 }); for (let i = 3; i < L.length - 2; i += 4) S.place(spike(.0085, .026, 10), V.mad(L[i].p, L[i].n, .003), L[i].n, M.steel); } }
  const ring = project2(body, [0, J.chest[1] - .035, .25]); S.place(tubeMesh([...Array(28)].map((_, i) => { const a = i / 28 * PI2; return [Math.cos(a) * .036, Math.sin(a) * .036, 0]; }), .0062, 8, { closed: true }), V.mad(ring.p, ring.n, .011), ring.n, M.steel);
  // bracers with spikes
  bracers(S, C);
  // ---- war kilt over trousers, plated belt
  const y0 = J.hips[1] + .035, gir = girth(body, y0, -.004, 48, .008);
  const gore = (p, n, c, s) => { const k = ss(.0, .4, fbm(p[0] * 6, p[1] * 6, p[2] * 6 + 2, 3)) * .6 + ss(.78, .52, p[1]) * .4, st = .5 + .5 * Math.sin(Math.atan2(p[0], p[2]) * 44); for (let i = 0; i < 3; i++) s.c[i] *= (1 - k * .8) * (1 - .32 * ss(.4, .8, st)); }, kl = coatSkirt(S, tint(M.burlap, { role: ROLE.main, hex: '#52281f', r: .92, scale: 11, str: .55 }), { paint: gore, name: 'kilt', hem: u => .50 + .02 * Math.sin(u * 40), a0: 34, a1: 326, y0, waist: gir, hemR: [.42, .40], collider: U(symX(legShape(S.rig, { thigh: .118, knee: .09, calf: .09, ankle: .08 })), ellipsoid([0, J.hips[1] - .02, -.004], [.175, .11, .135])), K: 9, seg: 4, tatter: .022, seed: 5, back: tint(M.burlap, { role: ROLE.second, hex: '#160b0a' }), nu: 88, nv: 19, thick: .008 });
  { const dye = tint(M.burlap, { role: ROLE.second, hex: '#a07a3e', r: .92, scale: 11, str: .4 }), blk = tint(dye, { role: 0, hex: '#140c0a' }); band(S, kl, .004, .996, .765, .034, dye, 80); band(S, kl, .004, .996, .815, .020, blk, 90, .040, .0096); band(S, kl, .004, .996, .885, .016, dye, 80);
    const hip = []; for (let i = 0, n = Math.round(380 * many); i < n; i++) { const u = mix(.015, .985, rnd()), v = .015 + .23 * rnd() * (.75 + .25 * Math.sin(u * 31)), e = 1e-3, p = kl.pos(u, v), dv = V.sub(kl.pos(u, v + e), kl.pos(u, v - e)), n2 = V.norm(V.cross(dv, V.sub(kl.pos(u + e, v), kl.pos(u - e, v)))); hip.push({ u, v, p, n: n2, dir: V.norm(V.add(V.norm(dv), [noise(i, 9, 2) * .3, 0, noise(i, 7, 2) * .3])), len: mix(.075, .125, rnd()), r: mix(.0070, .0125, rnd()) * fat, bend: (rnd() - .5) * .5, c: mix(.5, 1.3, rnd() * rnd()), g: rnd() < .2 ? .8 : .25 }); }
    fur(S, hip, pelt, tip, q => { const o = new Float64Array(8); kl.w(q.u, Math.min(1, q.v + .08), o); return (x, y, z, out) => out.set(o); }); } // a pelt around the hips, over the cloth

  const ln = coatSkirt(S, tint(M.brownLeather, { hex: '#38200f', scale: 9 }), { name: 'loin', hem: u => .56 - .05 * Math.sin(u * Math.PI), a0: -19, a1: 19, y0, waist: a => gir(a) + .022, hemR: [.20, .24], K: 3, seg: 4, seed: 9, nu: 26, nv: 26, nui: 14, nvi: 14, thick: .009, stiff: .25, pipe: { mat: M.brass, r: .003 }, collider: U(symX(legShape(S.rig, { thigh: .13, knee: .10, calf: .09, ankle: .08 })), ellipsoid([0, J.hips[1] - .02, .02], [.18, .11, .15])) });
  for (let i = 0; i < 5; i++) onSkirt(S, ln, .5, .17 + i * .165, merge(plate(roundRect(.088, .052, .010, 2), .006, .002), ...[-.032, .032].map(x => moved(dome(.0062, .0045, 7, 2), [x, 0, .006]))), iron, .005);
  const b = belt(S, bodyC, y0 + .012, .075, .010, tint(M.blackLeather, { hex: '#1a120d', scale: 11 }), { bk: null, off: .013 });
  for (let i = 0; i < 12; i++) { const q = b.at(30 + i * 27.3); S.place(merge(moved(plate(roundRect(.050, .058, .008), .006, .002), [0, 0, 0]), moved(dome(.010, .006, 9, 2), [0, 0, .006])), V.mad(q.p, q.n, .004), q.n, iron); }
  for (const [d, k, ro] of [[-34, 1.3, 6], [-43, 1.1, -5], [38, 1.2, 4]]) { const q = b.at(d); S.place(moved(spoon(k), [0, -.030, .014]), q.p, q.n, M.steel, { w: 'hips', roll: ro }); }
  const q = b.at(0); S.place(lathe([[.062, 0], [.062, .008], [.056, .012], [.050, .009], [.044, .011], [.030, .020], [0, .024]], 32), V.mad(q.p, q.n, .004), q.n, M.brass); S.place(spike(.016, .04, 14), V.mad(q.p, q.n, .022), q.n, M.steel);
  for (const [x, dy, nm] of [[.10, .10, 'ch1'], [-.12, .13, 'ch2']]) { const a = b.at(Math.atan2(x, .12) / RAD).p, z = Math.sign(x), c = S.chain(nm, 'hips', [[a[0], a[1] - .02, a[2] + .02], [a[0] + z * .025, a[1] - dy, a[2] + .035], [a[0] + z * .075, a[1] - dy * 1.15, a[2] + .01], [a[0] + z * .115, a[1] - dy * .9, a[2] - .05]], { stiff: .05, damp: .97, legs: true, pinEnd: true }); links(S, c.pts, .0095, M.steel, { chain: c, sub: 14 }); }
  trousers(S, tint(M.cloth, { role: ROLE.leather, hex: '#1d1816' }), { h: .0150, thigh: .112, knee: .076, calf: .078, ankle: .06, tuck: .34, amp: .011, hipW: .165, hipD: .122 });
  const bt = boots(S, tint(M.boot, { hex: '#1c130d' }), { top: .40, r: .082, plat: .034, toe: .066, ow: 1.26, strap: 3, wrinkles: .005, strapMat: M.steel });
  for (const [y, z, w2] of [[.33, .11, .075], [.255, .11, .068]]) S.stamp(bt, [J.footL[0], y, z], plate(roundRect(w2, .070, .014), .008, .003), iron, { mirror: true, lift: .002 });
  for (let i = 0; i < 5; i++) S.stamp(bt, [J.footL[0] + (i - 2) * .021, .07 + .012 * (2 - Math.abs(i - 2)), .25], spike(.008, .019, 9), M.steel, { mirror: true });
}
