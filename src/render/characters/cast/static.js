// Miss Static: lacquered helmet with a living visor, cropped racing leathers, one armoured shoulder, cable ponytail, scarf tails.
import { V, SU, cut, cone, ellipsoid, box, tube, disp, symX, squash, noise, ss, mix, clamp, rot, curve, plane, I, shell, grow, folds, bodyFolds, girth, torsoShape, armShape, legShape, hand, cuff, boots, trousers, belt, links, lathe, dome, spike, plate, roundRect, buckle, tubeMesh, merge, moved, M, tint, lin, JI, RAD, project2, hit, Sculpt } from './common.js';
import { ROLE } from '../build/mats.js';
import { gradient } from '../build/mesher.js';
import { BODIES } from './static-bodies.js';
import { HEADS, jerrycan } from './static-heads.js';
import { outerFirst } from './hollow.js';
export const prop = { leg: .98, torso: .47, neck: .085, shoulder: .158, arm: .275, fore: .245, hand: .98, foot: .98, hip: .088, armAngle: 48 };
export const tune = { arm: .85 };
const PI2 = Math.PI * 2;
/** What every piece needs: where the head sits, the cloth she always comes in. */
export function kit(S) {
  const { J } = S.rig, H = J.head, cy = H[1] + .088, E = J.foreL, W = J.handL, X = S.rig.hand.X, lacq = tint(M.gloss, { hex: '#0c0c10' }), red = tint(M.gloss, { hex: '#8d0a10', r: .22 }), dark = tint(M.rubber, { hex: '#101114' });
  const jm = tint(M.oxblood, { hex: '#a89a80', role: ROLE.main, scale: 15, str: .30, r: .40, coat: .30, wear: lin('#5e4c3a'), wearAmt: .45, dirt: 1 }), jr = tint(jm, { hex: '#74090d', role: ROLE.second, wearAmt: .1 }), jk = tint(jm, { hex: '#17161a', role: ROLE.leather, wearAmt: .1 });
  return { J, H, cy, E, W, X, lacq, red, dark, jm, jr, jk };
}
export function build(S) {
  S.scale = { head: 1.13, handL: 1.05, handR: 1.05 }; const C = kit(S), { wear } = S;
  (HEADS[wear.head] || helmet)(S, C); const { bulk, glove, trim } = (BODIES[wear.body] || jacket)(S, C);
  if (wear.extra === 'own') scarf(S, C, bulk); else if (wear.extra === 'jerrycan') jerrycan(S, C);
  gloves(S, C, glove, trim); S.extra.visor ??= { c: [0, C.cy + .012, .10] };
  outerFirst(S);
}
/** The neck under every helmet, hat and television. */
export const neck = (S, { H, J }) => S.part(SU(.02, cone([0, H[1] - .02, -.004], [0, J.neck[1] - .03, -.018], .058, .066)), tint(M.rubber, { hex: '#0f0f12', layer: 12, str: .5, scale: 14 }), { name: 'neck', h: .009 });
/** o: leave the fin or the ponytail away, other lacquer for the shell and its stripes. Returns the bare shell. */
export function helmet(S, C, { fin = true, tail: pony = true, coat, stripe, pin } = {}) {
  const { J, H, cy, red } = C, lacq = coat || C.lacq;
  // ---- helmet: shell with cut visor opening, chin bar, cheek vents, crest fin
  const shellF = SU(.04, ellipsoid([0, cy + .012, -.008], [.108, .122, .132]), ellipsoid([0, cy - .062, .034], [.076, .058, .098]));
  const open = squash(ellipsoid([0, cy + .012, .118], [.104, .050, .10]), [0, cy, 0], [0, 1, 0], 1), slit = SU(.02, open, symX(ellipsoid([.078, cy + .022, .068], [.045, .036, .07])));
  let hel = cut(.006, shellF, slit);
  hel = cut(.0035, hel, box([0, cy - .078, .13], [.032, .0125, .034], .007), symX(tube([[.052, cy - .084, .118, .0030], [.074, cy - .078, .092, .0036], [.086, cy - .070, .066, .0026]], 5)), symX(tube([[.056, cy - .098, .104, .0026], [.074, cy - .092, .082, .0030], [.084, cy - .085, .060, .0022]], 5)), symX(tube([[.111, cy + .060, .05, .0028], [.113, cy + .035, -.03, .0028], [.092, cy - .02, -.09, .0028]], 6)));
  hel = I(.004, hel, plane([0, cy - .118, 0], [0, -1, .15]));
  S.part(hel, lacq, { name: 'helmet', h: .0050, w: 'head', occ: shellF, box: [-.13, cy - .13, -.16, .13, cy + .15, .15], paint: (p, n, c, s) => { const chip = noise(p[0] * 90, p[1] * 90, p[2] * 90) + .5 * noise(p[0] * 210, p[1] * 210, p[2] * 210); if (c > 150 && chip > .52) { s.c[0] = s.c[1] = s.c[2] = .20; s.m = 1; s.coat = 0; s.r = .35; } } });
  const grin = y => hit(shellF, 0, cy + y), gz = grin(-.078).p[2]; S.part(box([0, cy - .078, gz - .020], [.036, .016, .010], .004), tint(M.rubber, { hex: '#060607' }), { name: 'mouth', h: .009, w: 'head', occlude: false }); for (let i = 0; i < 3; i++) { const g = grin(-.0705 - i * .0075); S.place(plate(roundRect(.058 - i * .005, .0036, .0015, 2), .0060, .0012), V.mad(g.p, g.n, -.0085), g.n, M.steel, { w: 'head' }); }
  // racing stripes run on the bare shell, from the brow to the cable clamp; the fin stands between them
  const cream = tint(M.gloss, { hex: '#d8cdb4' });
  for (const s of [1, -1]) { const run = (x, w, m) => S.strap(shellF, [[x * s, cy + .080, .115], [x * s, cy + .116, .072], [x * s, cy + .134, .005], [x * s * .92, cy + .114, -.070], [x * s * .74, cy + .070, -.124]], w, .0022, m, { w: 'head', sub: 8, lift: .0002 }); run(.036, .022, stripe || red); run(.0530, .0042, pin || cream); }
  if (fin) { const th = u => mix(.66, -1.36, u), saw = u => { const f = (u * 5) % 1; return f < .84 ? f / .84 : (1 - f) / .16; }, tall = u => (.010 + .040 * Math.pow(Math.sin(Math.PI * clamp(u * .94 + .03)), .8)) * (.52 + .48 * saw(Math.min(u, .9999)));
    S.sheet((u, v) => { const a = th(u), h = tall(u) * v - .006 * (1 - v); return [0, cy + .012 + Math.cos(a - v * v * .26) * (.120 + h), -.008 + Math.sin(a - v * v * .26) * (.130 + h)]; }, 70, 5, red, { w: 'head', thick: (u, v) => mix(.0185, .0030, Math.pow(v, .8)), paint: (p, n, c, s, u, v) => { const q = mix(.35, 1.25, v); for (let k = 0; k < 3; k++) s.c[k] *= q; } }); }
  // rubber gasket and four screws where shell and visor meet
  { const ring = [...Array(56)].map((_, i) => { const a = i / 56 * PI2; let q = [Math.cos(a) * .112, cy + .014 + Math.sin(a) * .050, .100 - .082 * Math.pow(Math.cos(a), 6)]; for (let k = 0; k < 14; k++) { q = project2(slit, q, 2).p; q = project2(shellF, q, 2).p; } return { p: q, n: project2(shellF, q, 1).n }; }); S.mesh(tubeMesh(ring.map(q => V.mad(q.p, q.n, -.0008)), .0040, 6, { closed: true, normals: ring.map(q => q.n) }), tint(M.rubber, { hex: '#0b0b0d', r: .5 }), { w: 'head' });
    for (const [x, y, z] of [[.066, .088, .09], [.078, -.046, .10]]) for (const s of [1, -1]) S.stamp(shellF, [x * s, cy + y, z], lathe([[.0052, -.001], [.0050, .0012], [.0034, .0020], [.0010, .0016]], 10), M.chrome, { w: 'head' }); }
  S.part(I(.003, grow(shellF, -.007), grow(slit, .004)), tint(M.glass, { emit: 0 }), { name: 'visor', h: .0062, w: 'head', occlude: false, box: [-.12, cy - .06, .0, .12, cy + .08, .14], paint: (p, n, c, s) => { s.layer = 0; s.emit = 3; } });
  for (const s of [1, -1]) {
    S.place(lathe([[.030, -.006], [.030, .004], [.027, .009], [.020, .0095], [.018, .006], [.010, .006], [.008, .010], [0, .011]], 28), [.107 * s, cy + .002, -.018], [s, .02, -.06], tint(M.gunmetal, {}), { w: 'head' });
    S.place(tubeMesh([...Array(24)].map((_, i) => { const a = i / 24 * PI2; return [Math.cos(a) * .0235, Math.sin(a) * .0235, .0098]; }), .0016, 5, { closed: true }), [.107 * s, cy + .002, -.018], [s, .02, -.06], tint(M.gloss, { emit: 2 }), { w: 'head' });
  }
  S.mesh(tubeMesh(curve([[-.118, cy + .01, -.03], [-.128, cy + .09, -.05], [-.130, cy + .20, -.075]], 6), t => .0032 * (1 - t * .5), 6), M.chrome, { w: 'head' }); S.mesh(moved(dome(.006, .006, 8, 3), [-.130, cy + .20, -.075]), tint(M.gloss, { emit: 1 }), { w: 'head' });
  neck(S, C); if (!pony) return shellF;

  // ---- cable ponytail: bundle of cords from a chrome clamp, glowing tips
  const root = [0, cy + .070, -.135], P = [root, [0, cy + .085, -.20], [0, cy + .02, -.262], [0, cy - .10, -.282], [0, cy - .23, -.285], [0, cy - .36, -.285], [0, cy - .47, -.288]], tail = S.chain('tail', 'head', P, { stiff: .06, damp: .955, rad: .035, body: true });
  S.place(lathe([[.034, -.008], [.036, 0], [.036, .022], [.031, .028], [.026, .028]], 24), root, [0, .25, -1], M.chrome, { w: 'head' });
  for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = Math.sqrt((i + .5) / 26), L = .72 + .28 * ((i * 7) % 10) / 10, path = curve(P, 5), n = Math.floor(path.length * L), pts = []; for (let k = 0; k < n; k++) { const t = k / (path.length - 1), sp = (.020 + .034 * Math.sin(Math.min(1, t * 1.15) * Math.PI) + .010 * t) * r, w = a + .7 * Math.sin(t * 5 + i); pts.push(V.add(path[k], [Math.cos(w) * sp, Math.sin(w) * sp * .5 * (1 - t), Math.sin(w) * sp * (.35 + t * .6)])); }
    const col = i % 6 === 0 ? tint(M.gloss, { hex: '#8d0a10', coat: .5, r: .35 }) : i % 5 === 1 ? tint(M.gunmetal, { r: .3 }) : tint(M.rubber, { hex: '#0e0e12', r: .38, coat: .4 }), T = tubeMesh(pts, .0056 + .0015 * (i % 3), S.detail > 1.3 ? 5 : 6), W2 = (x, y, z, o, k) => { o.fill(0); Sculpt.along(tail, T.ts[k] === undefined ? L : T.ts[k] * L, o); };
    S.mesh(T, col, { w: W2 }); const e = pts.at(-1); S.place(dome(.0068, .013, 8, 3), e, V.sub(e, pts.at(-3)), tint(M.gloss, { emit: i % 3 ? 1 : 2 }), { w: (x, y, z, o) => { o.fill(0); Sculpt.along(tail, L, o); } }); }
}
function jacket(S, C) {
  const { J, W, X, red, jm, jr, jk } = C;
  // ---- body: cropped jacket over a ribbed catsuit
  const tShape = torsoShape(S.rig, { chest: [.126, .15, .092], belly: [.092, .11, .074], pelvis: [.142, .092, .104], trap: .036, neck: .046, sh: .052, k: .07, bust: .048 }), suit = tint(M.rubber, { hex: '#17171c', role: ROLE.second, layer: 12, str: .55, scale: 16, r: .52, sheen: .15 });
  S.part(I(.004, tShape, plane([0, J.hips[1] - .03, 0], [0, -1, 0])), suit, { name: 'torso', h: .0098, box: [-.2, J.hips[1] - .05, -.17, .2, J.neck[1] + .05, .2] });
  const jy = J.spine2[1] - .045, bulk = SU(.05, grow(torsoShape(S.rig, { chest: [.132, .15, .098], belly: [.105, .10, .086], pelvis: [.12, .02, .08], trap: .042, neck: .05, sh: .060, k: .07, bust: .052 }), .010), symX(armShape(S.rig, { del: .068, up: .058, elbow: .049, fore: .050, wrist: .045, k: .05 })));
  // the leather creases between the padded shoulders and the sewn-on bands, never under them: that is what used to tear the stripes
  const A0 = J.armL, along = (x, y) => (Math.abs(x) - A0[0]) * X[0] + (y - A0[1]) * X[1], BANDS = [.120, .149, .318], F0 = folds(bodyFolds(S.rig, { amp: .0092, seed: 31, waist: 0, f: 27 }), .0012), calm = (x, y, z) => { const t = along(x, y); let m = Math.abs(x) > .09 ? ss(.075, .165, t) : ss(.150, .100, y - J.chest[1] + .06) * ss(.02, -.02, z) + ss(-.02, .02, z) * .25; for (const b of BANDS) m = Math.min(m, ss(.016, .044, Math.abs(t - b))); return m; };
  let jac = disp(bulk, (x, y, z) => F0(x, y, z) * calm(x, y, z), .02);
  jac = cut(.006, jac, box([0, jy - .3, 0], [.215, .3, .3], .01, rot(0, 0, 4))); jac = I(.005, jac, (x, y, z) => (Math.abs(x) - W[0]) * X[0] + (y - W[1]) * X[1] + .018);
  const vline = (y) => .012 + .100 * ss(jy + .07, J.neck[1] + .01, y), open2 = (x, y, z) => { const d = Math.abs(x + .012) - vline(y); return z > -.01 ? d * .8 : .05; }; jac = cut(.007, jac, open2, ellipsoid([0, J.neck[1] + .035, .01], [.066, .08, .075]));
  S.part(jac, jm, { name: 'jacket', h: .0095, occ: bulk, box: [-W[0] - .05, W[1] - .04, -.18, W[0] + .05, J.neck[1] + .05, .22] });
  const ringAt = (t, R = .10) => [...Array(12)].map((_, i) => { const a = i / 12 * PI2, c = V.mad(J.armL, X, t); return V.add(c, V.add(V.mul(S.rig.hand.Y, Math.cos(a) * R), V.mul(S.rig.hand.Z, Math.sin(a) * R))); });
  for (const [t, w, m] of [[.120, .036, jr], [.149, .010, jk], [.318, .014, jr]]) S.strap(jac, ringAt(t), w, .0032, m, { closed: true, mirror: true, sub: 4, lift: .0014 });
  { const Yh = S.rig.hand.Y, Zh = S.rig.hand.Z, on = (t, a, R = .1) => { const c = V.mad(A0, X, t); return V.add(c, V.add(V.mul(Yh, Math.cos(a) * R), V.mul(Zh, Math.sin(a) * R))); }, seam = tint(jm, { hex: '#4a3f33', str: 0 }); // seams: outer sleeve, elbow patch
    for (const a of [.95, -.95]) S.cord(jac, [.168, .215, .262, .300].map(t => on(t, a * (1 + .25 * Math.sin((t - .168) * 24)))), .0014, seam, { mirror: true, sub: 6, sides: 5 }); for (const a of [.8, -.8]) S.cord(jac, [.336, .39, .44, .48].map(t => on(t, a)), .0014, seam, { mirror: true, sub: 6, sides: 5 });
    for (let i = 0; i < 4; i++) S.cord(jac, [-.85, -.42, 0, .42, .85].map(a => on(.345 + i * .017, a)), .0036, jm, { mirror: true, sub: 4, sides: 6, section: [1.5, .8] }); }
  S.strap(jac, [V.add(J.armL, [-.05, .08, .01]), V.add(J.armL, [.02, .07, .01]), V.mad(V.add(J.armL, [.05, .05, .008]), X, .05)], .034, .0034, jr, { sub: 6, lift: .0022 });
  for (const s of [1, -1]) { // zip, lapel, collar edge
    const zp = [...Array(9)].map((_, i) => { const y = mix(jy + .012, J.neck[1] + .012, i / 8); return [(vline(y) + .004) * s - .012, y, .2]; }), L = S.lay(jac, zp, { sub: 8 }); for (let i = 0; i < L.length; i++) S.place(plate(roundRect(.0065, .0028, .0008, 1), .0022, .0006), L[i].p, L[i].n, M.steel, { roll: (i & 1) * 4 });
    S.cord(jac, zp.map(p => [p[0] + s * .012, p[1], p[2]]), .0018, jk);
    S.sheet((u, v) => { const y = mix(J.neck[1] - .010, jy + .030, v), x = s * (vline(y) + .007 + u * mix(.040, .009, v)) - .012, q = project2(bulk, [x, y, .15], 10); return V.mad(q.p, q.n, .0135 + .008 * Math.sin(u * 2.8) * (1 - v * .7)); }, 8, 24, jr, { thick: .005 }); // a straight, narrow lapel, scarf to waistband
  }
  belt(S, jac, jy + .022, .030, .005, jr, { bk: null, off: .001, around: girth(I(.01, tShape, tShape), jy + .022, 0, 48, .02) });
  // armoured right shoulder: three lames and spikes; mirrored studs on the other
  for (let i = 0; i < 3; i++) { const A = [-J.armL[0], J.armL[1], J.armL[2]], D = [-X[0], X[1], X[2]], c = V.add(A, V.add(V.mul(D, .012 + i * .034), [0, .010 - i * .004, 0])), r = [.092 - i * .005, .090 - i * .006, .096 - i * .005]; let l = ellipsoid(c, r, rot(0, 0, 48)); l = I(.003, l, plane(V.mad(c, D, .030), D)); l = I(.003, l, plane(c, [.25, -.75, 0])); S.part(l, i ? tint(M.gunmetal, { hex: '#2a2b31' }) : tint(M.gloss, { hex: '#101014' }), { name: 'lame', h: .0068, w: (x, y, z, o) => { o.fill(0); o[0] = JI.clavR; o[1] = .75 - i * .3; o[2] = JI.armR; o[3] = .25 + i * .3; } }); for (let k = 0; k < 4; k++) { const an = (k - 1.5) * .52, p = V.add(c, V.add(V.mul(V.norm([-.62, .78, 0]), r[0] * Math.cos(an) * 1.0), [0, 0, r[2] * Math.sin(an)])); S.stamp(l, V.mad(p, [-.6, .8, 0], .02), i === 0 ? spike(.0095, .036, 12) : dome(.0055, .004, 10, 3), M.chrome, { w: 'clavR' }); } }
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6 - i; k++) S.stamp(jac, [J.armL[0] + .02 + i * .017, J.armL[1] + .1, -.055 + k * .019 + i * .010], spike(.0045, .009, 8), M.chrome);
  // ---- legs: armoured leggings, thigh holster strap, belts
  const legs = trousers(S, tint(M.blackLeather, { hex: '#121216', scale: 13, str: .28, r: .42, coat: .3 }), { thigh: .080, knee: .050, calf: .052, ankle: .036, tuck: .33, amp: .005, hipW: .142, hipD: .106, glute: .076 });
  for (let i = 0; i < 4; i++) S.cord(legs, [[J.thighL[0] + .02, J.shinL[1] + .14 + i * .020, .1], [J.thighL[0] + .055, J.shinL[1] + .145 + i * .020, .08], [J.thighL[0] + .09, J.shinL[1] + .150 + i * .020, .02]], .0045, tint(M.blackLeather, { hex: '#17171c', scale: 13, str: .2 }), { mirror: true, sides: 6 });
  let kn = SU(.02, ellipsoid(V.add(J.shinL, [0, .008, .012]), [.060, .070, .062]), ellipsoid(V.add(J.shinL, [0, -.085, .008]), [.047, .085, .056])); kn = I(.004, kn, plane(V.add(J.shinL, [0, 0, .020]), [0, 0, -1])); S.part(kn, tint(M.gloss, { hex: '#101014' }), { name: 'knee', h: .0068, mirror: true, w: 'shinL' });
  S.stamp(kn, V.add(J.shinL, [0, .012, .12]), plate([[0, .026], [-.018, 0], [0, -.030], [.018, 0]], .004, .0015), red, { mirror: true, w: 'shinL', lift: .001 });
  const hipB = belt(S, legs, J.hips[1] + .035, .034, .005, tint(M.blackLeather, { scale: 13, str: .3 }), { bk: [.046, .046], bkMat: M.chrome }); belt(S, legs, J.hips[1] + .004, .022, .0045, tint(M.brownLeather, { hex: '#6b3a1c', scale: 13 }), { tilt: .030, bk: [.03, .034], bkMat: M.chrome, bkAt: -30, off: .004 });
  for (let i = 0; i < 14; i++) { const q = hipB.at(24 + i * 24); S.place(spike(.0052, .009, 4), V.mad(q.p, q.n, .003), q.n, M.chrome, { roll: 45 }); }
  const ring = [...Array(12)].map((_, i) => { const a = i / 12 * PI2; return [J.thighL[0] + Math.cos(a) * .12, J.thighL[1] - .17 + .012 * Math.cos(a), Math.sin(a) * .12]; }); S.strap(legs, ring, .026, .005, tint(M.blackLeather, { scale: 13 }), { closed: true, sub: 4 }); S.stamp(legs, [J.thighL[0] + .12, J.thighL[1] - .16, .02], box2(), M.gunmetal, { lift: .004 });
  { const a = hipB.at(35).p, c = S.chain('chn', 'hips', [a, V.add(a, [.03, -.10, .02]), V.add(a, [.07, -.12, -.05]), V.add(a, [.075, -.02, -.13])], { stiff: .05, damp: .97, legs: true, pinEnd: true }); links(S, c.pts, .0055, M.chrome, { chain: c, sub: 14 }); }
  boots(S, tint(M.boot, { hex: '#111114', scale: 11, str: .3, coat: .5 }), { top: .40, r: .052, plat: .052, toe: .044, strap: 5, strapMat: M.chrome, wrinkles: .003 });
  return { bulk };
}
function scarf(S, { J, H }, bulk) {
  // ---- scarf: two long torn tails from a wrapped knot
  const sc = tint(M.cloth, { hex: '#7a0b0e', role: ROLE.second, layer: 2, scale: 9, str: .17, sheen: .06 }), bar = (s) => { s.c[0] = .50; s.c[1] = .42; s.c[2] = .29; s.role = 0; };
  { const g3 = [0, 0, 0], under = SU(.03, grow(bulk, .004), cone([0, J.neck[1] - .03, -.02], [0, H[1], -.006], .070, .056)), wrap = (u, v) => { const a = u * PI2, fr = .5 + .5 * Math.cos(a), ph = (v * 3.1 + u + .15 * Math.sin(a * 2 + 2) + .14 * noise(Math.sin(a) * 2, Math.cos(a) * 2, v * 2)) * PI2, roll = Math.pow(.5 + .5 * Math.sin(ph), .7), r = mix(.064, .112 + .030 * Math.pow(fr, 1.5), Math.pow(v, 1.1)) + .023 * (roll - .4) * ss(0, .12, v) * ss(1, .86, v), y = mix(H[1] + .012 - .010 * fr, J.neck[1] - .012 - .062 * Math.pow(fr, 2.6), Math.pow(v, 1.1)) + .013 * (roll - .5) + .0035 * noise(a * 5 + v * 5, v * 9, 3), p = [Math.sin(a) * r * 1.02, y, -.016 + Math.cos(a) * r * (.90 + .10 * fr)], need = .010 + .013 * roll; for (let i = 0; i < 4; i++) { const d = under(...p) - need; if (d > 0) break; gradient(under, p[0], p[1], p[2], .004, g3); const l = Math.max(.3, V.dot(g3, g3)); for (let e = 0; e < 3; e++) p[e] -= g3[e] * d / l; } return p; };
    for (let i = 0; i < 80; i++) for (let j = 3; j <= 16; j++) S.over.push(wrap(i / 80, j / 16));
    S.sheet(wrap, 74, 22, sc, { closedU: true, thick: .005, w: (u, v, o) => { o.fill(0); o[0] = JI.chest; o[1] = mix(.6, 1, ss(0, .5, v)); o[2] = JI.neck; o[3] = 1 - o[1]; } }); }
  for (const [x, L, sd] of [[.055, .74, 1], [-.02, .60, 2]]) { const p0 = [x, J.neck[1] - .005, -.088], pts = [p0]; for (let i = 1; i <= 6; i++) pts.push([x + .01 * i * (x > 0 ? 1 : -.6), p0[1] - .02 - L * i / 6, p0[2] - .035 - .004 * i]); const c = S.chain('scarf' + sd, 'chest', pts, { stiff: .01, damp: .965, grav: .75, rad: .02, body: true, wind: 1 }), cp = curve(pts, 8); S.sheet((u, v) => { const q = v * (cp.length - 1), i = Math.min(cp.length - 2, Math.floor(q)), p = V.lerp(cp[i], cp[i + 1], q - i), wd = mix(.035, .085, Math.min(1, v * 1.6)); return [p[0] + (u - .5) * -wd, p[1] - (v > .97 ? .02 * noise(u * 22, sd, 3) : 0), p[2] + .010 * Math.sin(u * 9 + v * 4 + sd) * ss(0, .2, v) + .003 * noise(u * 20, v * 6, sd)]; }, 14, 40, sc, { thick: .0035, w: (u, v, o) => { o.fill(0); Sculpt.along(c, v, o); }, paint: (p, n, cc, s, u, v) => { if (v > .84 && v < .87 || v > .885 && v < .90 || v > .915 && v < .945) bar(s); } }); }
}
export function gloves(S, { E, W, X, red, jr }, leather, trim = jr) {
  // ---- riding gloves: lacquered back plate, steel knuckles, finger guards and a strapped gauntlet
  const gl = leather || tint(M.blackLeather, { hex: '#121215', scale: 16, str: .35, r: .5, coat: .1, wearAmt: .3 }), gf = hand(S, gl, { style: 'glove', fat: .84, k: .006 }), { fingers, H: Hd, Y: hY } = S.rig.hand, pin = (q, m, mt, o) => { const a = project2(gf, V.mad(q, hY, .02)); S.place(m, V.mad(a.p, a.n, -.0006), a.n, mt, { mirror: true, up: X, ...o }); };
  pin(Hd([.046, 0, .001]), plate([[-.022, .020], [-.026, -.006], [-.016, -.024], [.016, -.024], [.024, -.006], [.021, .020]].map(q => [q[0], q[1]]).reverse(), .0052, .0022), red, { w: 'handL' });
  for (const f of ['in', 'mi', 'ri', 'pi']) { const g = fingers[f]; pin(g.pts[0], dome(.0088, .0062, 10, 3), M.chrome, { w: f + '1L' }); pin(V.lerp(g.pts[0], g.pts[1], .60), plate(roundRect(.0125, .019, .0035, 2), .0034, .0012), M.gunmetal, { w: f + '1L' }); pin(V.lerp(g.pts[1], g.pts[2], .55), plate(roundRect(.0110, .013, .003, 2), .0030, .0010), M.gunmetal, { w: f + '2L' }); }
  { const q = [...Array(6)].map((_, i) => V.lerp(E, W, mix(.86, 1.035, i / 5))); S.mesh(tubeMesh(q, t => mix(.0400, .0315, t) * S.rig.prop.hand, 16), gl, { mirror: true }); S.mesh(tubeMesh([...Array(18)].map((_, i) => { const a = i / 18 * PI2, c = V.lerp(E, W, .985); return V.add(c, V.add(V.mul(hY, Math.cos(a) * .0335), V.mul(S.rig.hand.Z, Math.sin(a) * .0335))); }), .0065, 6, { closed: true, section: [.35, 1.1] }), trim, { w: 'twistL', mirror: true }); }
  cuff(S, trim, { t0: .80, t1: .93, r0: .0505, r1: .0490, thick: .006, amp: .0008, h: .0052 });
}
const box2 = () => merge(plate(roundRect(.044, .075, .008), .018, .003), moved(plate(roundRect(.030, .012, .003), .006, .002), [0, .018, .018]));
