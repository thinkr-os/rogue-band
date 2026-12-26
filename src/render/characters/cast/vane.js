// Doctor Vane: plague doctor. Tall, narrow, all beak, brim and coat tails.
import { ROLE } from '../build/mats.js';
import { waistCut, V, U, SU, cut, cone, sphere, ellipsoid, box, cyl, torus, tube, disp, symX, squash, noise, fbm, ss, mix, clamp, rot, plane, I, shell, grow, folds, bodyFolds, mantle, girth, torsoShape, armShape, hand, cuff, boots, trousers, handShape, legShape, curve, hit, belt, coatSkirt, links, lathe, dome, plate, roundRect, buckle, tubeMesh, merge, moved, M, tint, lin, JI, RAD, crease } from './common.js';
import { PI2, grime, dust, steps, gloves, piping, BTN } from './vane-parts.js';
import { HATS } from './vane-head.js';
import { OUTFITS } from './vane-body.js';
import { bag } from './vane-extra.js';
export const prop = { leg: 1.04, torso: .56, neck: .085, shoulder: .205, arm: .325, fore: .295, hand: 1.1, foot: 1.08, hip: .080 };
export const tune = {};
/** C: what the pieces share. cy height of the eyes, cowl the shape under every hat, extra(f, y0) puts his own extra on the belt line of an outfit. */
export function build(S) {
  S.scale = { head: 1.13, handL: 1.08, handR: 1.08 };
  const C = { S, J: S.rig.J, H: S.rig.J.head, cy: S.rig.J.head[1] + .085, lite: S.detail > 1.4 }, x = S.wear.extra; C.extra = x === 'own' ? vials : () => { };
  mask(C); (HATS[S.wear.head] || hat)(C); (OUTFITS[S.wear.body] || coat)(C); if (x === 'bag') bag(C);
}
/** Cowl and beak: under every hat. */
function mask(C) {
  const { S, J, H, cy } = C, wool = tint(M.wool, { hex: '#121116' });
  // ---- cowl under the mask
  let cowl = SU(.03, ellipsoid([0, cy + .002, -.018], [.092, .122, .098]), cone([0, cy - .07, -.018], [0, J.neck[1] - .01, -.02], .074, .078));
  cowl = cut(.012, cowl, ellipsoid([0, cy - .005, .105], [.082, .105, .085]));
  cowl = disp(cowl, folds([{ c: [0, H[1] - .02, 0], r: .13, amp: .010, d: [1, .15, 0], f: 34, s: 3 }, { c: [0, cy, -.08], r: .15, amp: .006, d: [.4, 1, 0], f: 22, s: 6 }]), .012);
  // ---- beaked mask: keeled upper bill, a seam where the lower one meets it, heavy scowling brows
  const skull = ellipsoid([0, cy + .004, .004], [.079, .112, .099]);
  const beak = squash(tube([[0, cy - .012, .055, .054], [0, cy - .018, .125, .045], [0, cy - .034, .20, .033], [0, cy - .070, .275, .0205], [0, cy - .118, .335, .0085]], 4), [0, 0, 0], [1, 0, 0], .84);
  let mask = SU(.026, skull, beak, symX(ellipsoid([.047, cy - .046, .050], [.030, .036, .038])), ellipsoid([0, cy - .077, .045], [.043, .032, .045]));
  mask = SU(.015, mask, symX(tube([[.005, cy + .040, .112, .0085], [.030, cy + .052, .112, .0115], [.062, cy + .063, .084, .0118], [.076, cy + .056, .052, .005]], 3)), symX(torus([.0435, cy + .0195, .078], .036, .0065, rot(0, 13, 0))));
  mask = SU(.007, mask, tube([[0, cy + .038, .105, .0075], [0, cy + .026, .130, .0062], [0, cy + .000, .198, .0050], [0, cy - .046, .272, .0042]], 4)); const mass = mask; // enough for the shadows in the folds of everything around it
  mask = cut(.004, mask, symX(cone([.041, cy + .018, .13], [.047, cy + .021, .074], .031, .029)), symX(tube(LIPS.map(q => [q[0], cy + q[1], q[2], q[3]]), 3)), symX(tube([[.0290, cy + .006, .152, .0042], [.0275, cy - .001, .170, .0046], [.0245, cy - .012, .188, .0028]], 3)));
  mask = disp(mask, folds([{ c: [0, cy - .02, .085], r: .055, amp: .005, ax: [0, -.1, 1], f: 62, s: 2, ar: 7 }, { c: [.06, cy - .05, .04], r: .05, amp: .0024, d: [.3, 1, .4], f: 52, s: 4 }, { c: [-.06, cy - .05, .04], r: .05, amp: .0024, d: [-.3, 1, .4], f: 52, s: 5 }], .001), .005);
  const leather = tint(M.brownLeather, { hex: '#4a2a15', wear: lin('#c08d55'), wearAmt: .5, r: .46, coat: .22, scale: 11, str: .5, dirt: .9 });
  S.part(mask, tint(leather, { role: ROLE.none }), { name: 'mask', h: .0042, w: 'head', under: cowl, depth: .006, occ: mass, box: [-.1, cy - .14, -.05, .1, cy + .13, .36], paint: (p, n, c, s) => { const d = abs2(p, cy), g = fbm(p[0] * 26, p[1] * 26, p[2] * 26, 3), soot = ss(.16, .30, p[2]) * .35 + ss(cy - .05, cy - .12, p[1]) * ss(.12, .06, p[2]) * .4, k = (d || 1) * (1 + .9 * g) * (1 - soot); for (let i = 0; i < 3; i++) s.c[i] *= k; s.r = steps(clamp(s.r + g * .3, .3, .8)); } });
  // brass ferrule on the bill
  const tp = [[cy - .0905, .3015, .0168], [cy - .104, .3185, .0135], [cy - .118, .3350, .0094], [cy - .1275, .3445, .0050], [cy - .1310, .3475, .0010]], tq = curve(tp.map(q => [0, ...q]), 4), tarnish = (p, n, c, s) => { const g = ss(-.1, .35, fbm(p[0] * 60, p[1] * 60, p[2] * 60, 2)); for (let i = 0; i < 3; i++) s.c[i] *= mix(1, [.34, .30, .32][i], g); s.r = steps(mix(s.r, .55, g)); };
  S.mesh(tubeMesh(tq.map(q => q.slice(0, 3)), t => tq[Math.round(t * (tq.length - 1))][3], 14, { section: [.88, 1.02] }), tint(M.brass, { str: .15 }), { w: 'head', paint: tarnish });
  S.mesh(tubeMesh([...Array(18)].map((_, i) => { const a = i / 18 * PI2, u = Math.cos(a) * .0178; return [Math.sin(a) * .0156, tp[0][0] + u * .80, tp[0][1] + u * .60]; }), .0022, 5, { closed: true }), M.brass, { w: 'head', paint: tarnish });
  for (const s of [1, -1]) {
    const c = [.0435 * s, cy + .0195, .0855], n = V.norm([.24 * s, .06, 1]);
    S.place(lathe([[.0345, -.014], [.0345, -.006], [.0330, -.004], [.0330, .0075], [.0305, .0125], [.0255, .0135], [.0225, .010], [.0225, .004]], 32), c, n, M.brass, { w: 'head' });
    S.place(lathe([[.0235, .001], [.020, .0065], [.013, .0105], [.006, .0122], [0, .0126]], 28), c, n, M.glass, { w: 'head' });
    S.place(lathe([[.0085, 0], [.0078, .0022], [.0045, .0036], [0, .0041]], 18), V.mad(c, n, .0100), n, tint(M.glass, { emit: 1 }), { w: 'head' });
    S.place(lathe([[.0176, .0086], [.0160, .0099], [.0125, .0117], [.0108, .0122]], 24), c, n, tint(M.glass, { emit: 2 }), { w: 'head' });
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI2 + .2, X = V.norm(V.cross([0, 1, 0], n)), Y = V.cross(n, X); S.place(dome(.0024, .0018, 8, 3), V.add(V.mad(c, n, .0118), V.add(V.mul(X, Math.cos(a) * .0290), V.mul(Y, Math.sin(a) * .0290))), n, M.brass, { w: 'head' }); }
    S.stitches(mask, LIPS.slice(0, 4).map(q => [q[0] * s, cy + q[1], q[2]]), { len: .0125, gap: .0045, r: .0012, across: true }, tint(M.rope, { hex: '#c8ab78' }), { w: 'head' });
    S.stitches(mask, [[.062 * s, cy - .012, .09], [.05 * s, cy - .055, .10], [.028 * s, cy - .085, .10], [.004 * s, cy - .10, .09]], { len: .0065, gap: .006, r: .0012 }, tint(M.rope, { hex: '#c8ab78' }), { w: 'head' });
  }
  // ---- cowl, collar
  S.part(cowl, wool, { name: 'cowl', h: .0085 });
  for (const y of [.045, -.018]) { const L = S.strap(cowl, [[.09, cy + y, .03], [.11, cy + y + .004, -.03], [.07, cy + y + .008, -.10], [0, cy + y + .010, -.13], [-.07, cy + y + .008, -.10], [-.11, cy + y + .004, -.03], [-.09, cy + y, .03]], .016, .0035, leather, { w: 'head' }); for (const s of [1, -1]) S.stamp(cowl, [.11 * s, cy + y + .004, -.012], buckle(.02, .022, .0026), M.brass, { w: 'head', lift: .003 }); }
  C.cowl = cowl; C.leather = leather;
}
function hat({ S, cy }) {
  // ---- hat: wide drooping brim, dented crown
  const tilt = -7 * RAD, ch = Math.cos(tilt), sh = Math.sin(tilt), hy = cy + .072, felt = tint(M.wool, { hex: '#0f0e12', sheen: .3, scale: 13, str: .4 });
  const T = (p) => [p[0], hy + p[1] * ch - p[2] * sh, -.012 + p[1] * sh + p[2] * ch];
  S.sheet((u, v) => { const a = u * PI2, r = mix(.086, .245, v), c = Math.cos(a), s = Math.sin(a), w = v * v; return T([s * r * .96, .010 + w * (.012 * s * s - .046 * c * c * (c > 0 ? 1 : .8)) + .010 * w * Math.sin(a * 3 + .6) + .006 * w * Math.sin(a * 5 + 2) + .003 * v * noise(s * 4, c * 4, 2) + .004, c * r * 1.06]); }, 96, 16, felt, { thick: .0055, w: 'head', closedU: true, pipe: { mat: tint(M.brownLeather, { hex: '#2a180d' }), r: .0042 }, paint: dust(.5) });
  let crown = SU(.012, cone([0, 0, 0], [.004, .128, -.010], .094, .064), cyl([0, .02, 0], .092, .03, .006)); crown = I(.022, crown, plane([0, .146, 0], [.10, 1, -.12])); crown = cut(.03, crown, ellipsoid([.006, .164, 0], [.030, .030, .062]), ellipsoid([.082, .118, .055], [.022, .05, .034]));
  crown = disp(crown, (x, y, z) => .003 * fbm(x * 14, y * 14, z * 14, 2), .004);
  const Rt = rot(-7, 0, 0); let crownW = (x, y, z) => { const a = y - hy, b = z + .012; return crown(x, a * ch + b * sh, -a * sh + b * ch); }; crownW.b = [...T([0, .05, 0]), .15]; crownW = I(.003, crownW, plane(T([0, .013, 0]), [0, -ch, -sh]));
  S.part(crownW, felt, { name: 'crown', h: .0075, w: 'head', paint: dust(.5) });
  const band = [...Array(14)].map((_, i) => { const a = i / 14 * PI2; return T([Math.sin(a) * .13, .030, Math.cos(a) * .13]); }); S.strap(crownW, band, .026, .004, tint(M.brownLeather, { hex: '#22130b' }), { closed: true, w: 'head', sub: 5 }); S.stamp(crownW, T([.045, .030, .11]), buckle(.034, .036, .0036), M.brass, { w: 'head', lift: .004 });
}
function coat(C) {
  const { S, J, lite } = C, coat = tint(M.blackLeather, { role: ROLE.main, hex: '#130e0c', r: .60, coat: .06, scale: 11, str: .5 });
  // ---- coat body
  const y0 = J.hips[1] + .03, bulk = SU(.06, torsoShape(S.rig, { chest: [.158, .175, .110], belly: [.118, .12, .096], pelvis: [.130, .10, .104], sh: .066, trap: .05, k: .09 }), symX(armShape(S.rig, { del: .072, up: .068, elbow: .060, fore: .060, wrist: .060, k: .06 })));
  const E = J.foreL, W = J.handL, axL = S.rig.hand.X, fl = bodyFolds(S.rig, { amp: .0105, seed: 3, f: 30 }); for (const s of [1, -1]) fl.push({ c: V.mul(V.lerp(J.armL, E, .66), 1).map((v, i) => i ? v : v * s), r: .13, amp: .013, ax: [axL[0] * s, axL[1], axL[2]], f: 27, s: 31 + s, sl: .8 * s }, { c: V.lerp(E, W, .36).map((v, i) => i ? v : v * s), r: .11, amp: .012, ax: [axL[0] * s, axL[1], axL[2]], f: 29, s: 41 + s, sl: -.7 * s }); fl.push({ c: [0, J.chest[1], -.12], r: .2, amp: .010, d: [.15, 1, 0], f: 12, s: 20 });
  const body = disp(bulk, folds(fl, .003), .026);
  let coatB = waistCut(body, y0); coatB = I(.005, coatB, (x, y, z) => { const ax = Math.abs(x); return (ax - W[0]) * axL[0] + (y - W[1]) * axL[1] + .02; }); coatB = cut(.012, coatB, ellipsoid([0, J.neck[1] + .035, .055], [.058, .085, .07]));
  S.part(coatB, coat, { name: 'coat', h: lite ? .0104 : .0100, occ: bulk, box: [-.55, y0 - .02, -.2, .55, J.neck[1] + .06, .2], paint: (p, n, c, s) => { grime(p, n, c, s); const hw = vestW(p[1]), d = Math.abs(p[0] - .004) - hw; if (p[2] > .02 && d < .004) { const e = ss(-.004, .002, d), pat = .5 + .5 * Math.sin(p[1] * 260) * Math.sin(p[0] * 260); vest.forEach((v, k) => s.c[k] = mix(v * (.7 + .5 * pat), .012, e)); s.role = ROLE.second; s.base = VEST; s.layer = 13; s.sheen = .8; s.coat = 0; s.r = .7; s.str = .3; } } });
  // turned-back cuffs, taller on the outside, bound and buttoned
  const cA = V.lerp(E, W, .50), cB = V.lerp(E, W, .985), Yh = S.rig.hand.Y, Zh = S.rig.hand.Z, cuffAt = (u, v) => { const a = u * PI2, o = Math.cos(a), t = v * (1 - .16 * (1 - o) * .5) + .012 * Math.sin(a * 3 + 1) * v, r = mix(.068, .100, Math.pow(v, .8)) + .0025 * noise(o * 3, Math.sin(a) * 3, v * 4); return V.add(V.lerp(cB, cA, t), V.add(V.mul(Yh, o * r), V.mul(Zh, Math.sin(a) * r))); };
  S.sheet(cuffAt, 44, 7, tint(coat, { role: ROLE.leather, hex: '#38231a', r: .52, coat: .15, str: .55 }), { thick: .008, closedU: true, mirrorX: true, back: tint(M.velvet, { hex: '#4a0c0e', r: .8, sheen: .5 }), pipe: { mat: piping, r: .0034 }, paint: grime });
  for (let i = 0; i < 3; i++) { const p = cuffAt(.085 + i * .001, .22 + i * .27), q = cuffAt(.585, .22 + i * .27); S.place(BTN, p, V.sub(p, q), M.brass, { mirror: true, lift: .004, scale: 1.1 }); }
  // placket, buttons, lapels
  for (const s of [1, -1]) S.mesh(tubeMesh([...Array(22)].map((_, i) => { const y = mix(J.neck[1] - .085, y0 + .03, i / 21), q = hit(coatB, .004 + s * (vestW(y) + .002), y); return V.mad(q.p, q.n, .0010); }), .0036, 5), piping);
  // sleeve and back seams
  S.cord(coatB, [V.add(J.armL, [.05, -.02, -.12]), V.add(V.lerp(J.armL, E, .55), [0, 0, -.12]), V.add(E, [0, 0, -.12]), V.add(V.lerp(E, W, .5), [0, 0, -.12])], .0020, coat, { mirror: true, sub: 9, sides: 5 });
  S.cord(coatB, [[0, J.chest[1] + .02, -.25], [0, J.spine2[1], -.25], [0, y0 + .03, -.25]], .0020, coat, { sub: 9, sides: 5 });
  S.cord(coatB, [[.012, J.neck[1] - .06, .2], [.02, J.chest[1], .2], [.02, J.spine2[1], .2], [.018, y0 + .02, .2]], .0022, coat, { sub: 14 });
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) { const y = J.neck[1] - .16 - i * .056, q = hit(coatB, .006 + s * (vestW(y) - .017), y); S.place(BTN, q.p, V.norm([q.n[0] * .4, q.n[1] * .4, 1]), M.brass, { scale: 1.15 }); }
  // standing collar
  S.sheet((u, v) => { const a = mix(48, 312, u) * RAD, h = .105 * (1 - .35 * Math.pow(Math.abs(u - .5) * 2, 3)), r = mix(.078, .128, Math.pow(v, 1.3)); return [Math.sin(a) * r * 1.04, J.neck[1] - .012 + v * h - .012 * Math.cos(a), -.022 + Math.cos(a) * r * .98 - v * .010]; }, 60, 12, tint(M.velvet, { hex: '#4a0c0e', r: .8, sheen: .5 }), { thick: .008, w: (u, v, o) => { o.fill(0); o[0] = JI.chest; o[1] = 1 - v * .45; o[2] = JI.neck; o[3] = v * .45; }, back: coat, pipe: { mat: piping, r: .0026 }, paint: grime });
  // capelet: feathered points, draped over the shoulders in two tiers
  const cb = SU(.05, bulk, cone([0, J.neck[1] - .03, -.02], [0, J.neck[1] + .05, -.02], .088, .07)), feather = (n, d, sd) => u => { const q = Math.abs(((u * n) % 1) - .5) * 2, k = Math.floor(u * n - 1e-6); return 1 + .07 * noise(k * 1.7 + .5, sd, .5) - d * Math.pow(q, 1.35); };
  mantle(S, tint(M.wool, { hex: '#171311', scale: 9, str: .8, sheen: .08, r: .95 }), { r0: .078, r1: .400, y: J.neck[1] + .022, body: cb, a0: 26, a1: 334, steps: 96, shape: feather(13, .26, 2), mu: 117, mv: 12, seed: 2, fine: .005, paint: grime, pipe: { mat: piping, r: .0028 }, thick: .006 });
  mantle(S, tint(coat, { role: ROLE.leather, hex: '#17100d', r: .5, coat: .16 }), { r0: .078, r1: .275, y: J.neck[1] + .034, body: grow(cb, .012), a0: 30, a1: 330, steps: 96, shape: feather(11, .26, 6), mu: 99, mv: 9, seed: 6, fine: .004, paint: grime, pipe: { mat: piping, r: .0028 }, thick: .006, nv: 12 });
  S.stamp(coatB, [0, J.neck[1] - .045, .2], merge(lathe([[.020, 0], [.020, .003], [.017, .005], [.013, .004], [0, .006]], 24)), M.brass, { lift: .022 });
  links(S, [[-.085, J.neck[1] - .028, .088], [0, J.neck[1] - .062, .125], [.085, J.neck[1] - .028, .088]], .0042, M.brass);

  // ---- belts, vials
  const b1 = belt(S, coatB, y0 + .045, .050, .007, tint(M.brownLeather, { hex: '#26150c' }), { bk: [.058, .064], off: .012 });
  C.extra(C, coatB, y0);
  coatSkirt(S, coat, { hem: u => .36 - .10 * Math.pow(Math.abs(u - .5) * 2, 2) * -1 - .06 * ss(.38, .5, u) * (1 - ss(.5, .62, u)), a0: 20, a1: 340, y0: y0 + .035, waist: girth(coatB, y0 + .035, -.004, 48, .008), pipe: { mat: piping, r: .0032 }, nu: 108, nv: 22, hemR: [.40, .42], seed: 3, K: 12, seg: 5, steps: 92, fine: .009, paint: grime, collider: U(symX(legShape(S.rig, { thigh: .080, knee: .078, calf: .078, ankle: .07 })), ellipsoid([0, J.hips[1] - .02, -.004], [.126, .10, .106])), rad: .030, back: tint(M.velvet, { hex: '#4a0c0e', r: .8, sheen: .5 }), thick: .007 });
  trousers(S, tint(M.cloth, { hex: '#16151a' }), { thigh: .062, knee: .050, calf: .052, tuck: .36, amp: .007, hipW: .118, hipD: .092, depth: 0, under: (x, y, z) => Math.max(z + .016, .64 - y) });
  boots(S, M.boot, { top: .42, r: .056, plat: .016, toe: .046, point: .45, strap: 4, wrinkles: .005 });
  gloves(S);
}
/** His own extra: a second belt with four samples, and a watch that hangs where it hung. */
function vials({ S, J }, f, y0, watch = 0) {
  const b2 = belt(S, f, y0 + .03, .028, .005, tint(M.brownLeather, { hex: '#3a2112' }), { tilt: -.03, bk: [.036, .040], bkAt: 28, off: .02 });
  for (let i = 0; i < 4; i++) { const q = b2.at(-24 - i * 13), c = V.mad(q.p, q.n, .016); S.place(lathe([[0, -.034], [.009, -.032], [.0105, -.027]], 12), c, [0, 1, 0], M.glass); S.place(lathe([[.0100, -.027], [.0100, -.006 + (i * 7 % 4) * .005]], 12), c, [0, 1, 0], tint(M.glass, { emit: 2, hex: '#0a1204' })); S.place(lathe([[.0105, -.006 + (i * 7 % 4) * .005], [.0105, .016], [.006, .021], [.006, .027]], 12), c, [0, 1, 0], tint(M.glass, { hex: '#141a16', r: .12 })); S.place(lathe([[.0068, .024], [.0075, .026], [.0075, .036], [.006, .038], [0, .038]], 12), c, [0, 1, 0], tint(M.rope, { hex: '#7b5530' })); S.place(tubeMesh([...Array(12)].map((_, k) => { const a = k / 12 * PI2; return [Math.cos(a) * .0112, Math.sin(a) * .0112, 0]; }), .0022, 5, { closed: true }), c, [0, 1, 0], M.brass); }
  const far = f.at ? watch + f.at(.65) * .80 - .125 : 0, lk = S.chain('watch', 'hips', [[.10, J.hips[1] + .05, .125 + far], [.118, J.hips[1] - .01, .14 + far], [.125, J.hips[1] - .07, .142 + far], [.128, J.hips[1] - .13, .142 + far]], { stiff: .02, damp: .97, rad: .01, legs: true });
  links(S, lk.pts, .0052, M.steel, { chain: lk }); S.place(merge(lathe([[0, -.006], [.02, -.006], [.024, -.003], [.024, .003], [.02, .006], [0, .008]], 24)), V.add(lk.pts[3], [0, -.026, 0]), [0, .1, 1], M.brass, { w: (x, y, z, o) => { o.fill(0); o[0] = lk.bone + 2; o[1] = 1; } });
}
/** Side seam of the bill: x, y from the eye line, z, radius of the groove. */
const LIPS = [[.052, -.030, .085, .0022], [.0385, -.034, .125, .0032], [.0285, -.050, .20, .0030], [.0175, -.080, .268, .0024], [.0125, -.094, .290, .0016]];
const vestW = y => .062 - .02 * ss(1.60, 1.20, y);
const vest = lin('#5a0f14'), VEST = vest[0] * .2126 + vest[1] * .7152 + vest[2] * .0722;
const abs2 = (p, cy) => { const x = Math.abs(p[0]); const d = Math.hypot(x - .0435, p[1] - cy - .0195); return d < .040 && p[2] > .05 ? mix(.45, 1, ss(.030, .040, d)) : 0; };
