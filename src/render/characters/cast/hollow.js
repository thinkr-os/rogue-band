// Brother Hollow: a hooded friar with nothing under the cowl but polished obsidian, skeleton hands and a lot of iron.
import { waistCut, V, U, SU, cut, cone, sphere, ellipsoid, tube, disp, symX, noise, fbm, ss, mix, clamp, rot, curve, plane, I, folds, bodyFolds, mantle, girth, torsoShape, armShape, legShape, hit, boots, trousers, belt, coatSkirt, links, lathe, dome, tubeMesh, merge, moved, M, tint, lin, JI, project2, Sculpt } from './common.js';
import { gradient } from '../build/mesher.js';
import { BODIES } from './hollow-bodies.js';
import { HEADS, bell } from './hollow-heads.js';
export const prop = { leg: 1.0, torso: .56, neck: .07, shoulder: .205, arm: .325, fore: .30, hand: 1.14, foot: 1.05, hip: .092, armAngle: 47 };
export const tune = { arm: 1.1 };
const PI2 = Math.PI * 2;
/** Triangles in four shells, outermost first, so whatever a cape, a coat or a lining hides fails the depth test instead of being shaded. Same triangles, only their order. */
export function outerFirst(S, B = 4, cell = 60, V = 8, cap = .05) {
  const { P, N, Ix } = S, n = P.length / 3, G = 160, Z = new Float32Array(G * G), at = new Uint16Array(n), D = new Float32Array(n), f = new Float32Array(n), w = new Float32Array(n), lim = (k) => k < 0 ? 0 : k > G - 1 ? G - 1 : k | 0;
  for (let v = 0; v < V; v++) { // from each side: how far behind the frontmost surface does a point lie?
    const s = Math.sin(v / V * PI2), c = Math.cos(v / V * PI2); Z.fill(-9);
    for (let i = 0, q = 0; i < n; i++, q += 3) { const k = at[i] = lim((P[q + 1] + .1) * cell) * G + lim((P[q] * c - P[q + 2] * s + 1.33) * cell), z = D[i] = P[q] * s + P[q + 2] * c; if (z > Z[k] && N[q] * s + N[q + 2] * c > .2) Z[k] = z; }
    for (let i = 0, q = 0; i < n; i++, q += 3) { const a = N[q] * s + N[q + 2] * c; if (a > .2) { f[i] += Math.min(cap, Math.max(0, Z[at[i]] - D[i])) * a; w[i] += a; } }
  }
  const shell = Array.from({ length: B }, () => []); for (let t = 0; t < Ix.length; t += 3) { const a = Ix[t], b = Ix[t + 1], c = Ix[t + 2], q = (f[a] + f[b] + f[c]) / ((w[a] + w[b] + w[c]) || 1); shell[Math.min(B - 1, Math.floor(Math.sqrt(q / cap) * B))].push(a, b, c); }
  S.Ix = shell.flat();
}
/** Weights for a cape: it rides on chest and shoulders, and the forearms move under it instead of dragging it along. */
export function capeWeights(S, drag = .72) {
  const w8 = new Float64Array(8), ARM = JI.armL, ARMR = JI.armR;
  return (u, v, o, x, y, z) => { S.w(x, y, z, w8); let cl = 0, cr = 0, ar = 0; const L = x > 0; for (let i = 0; i < 4; i++) { const b = w8[i * 2], q = w8[i * 2 + 1]; if (b === JI.clavL) cl += q; else if (b === JI.clavR) cr += q; else if (b === ARM || b === ARMR) ar += q * drag; else if (b > JI.jaw && b < JI.thighL) ar += q * .45; } o.fill(0); o[0] = L ? ARM : ARMR; o[1] = ar; o[2] = JI.clavL; o[3] = cl; o[4] = JI.clavR; o[5] = cr; o[6] = JI.chest; o[7] = Math.max(0, 1 - ar - cl - cr); };
}
/** What every piece needs: joints, the cloth he always comes in, and how old wool looks. */
export function kit(S) {
  const { J } = S.rig, H = J.head;
  const robe = tint(M.wool, { hex: '#4a0d09', scale: 11, str: .34, r: .88, sheen: .10 }), blk = tint(M.wool, { hex: '#0f0c0c', role: 2, scale: 11, str: .36, r: .93, sheen: .06 }), cord = tint(M.rope, { hex: '#a87a2c', sheen: 0, r: .6 }), gold = tint(M.brass, { hex: '#d9a441', r: .2, str: .15 }), DUST = lin('#6b5646'), braid = tint(M.rope, { hex: '#a4742a', layer: 3, scale: 16, str: .8, r: .5, sheen: 0 });
  /** Old wool: worn pale on the crests, sooty in patches, road dust along the hem. */
  const aged = (hem) => (p, n, c, s, u, v) => { const q = .86 + .30 * fbm(p[0] * 5 + 3, p[1] * 4, p[2] * 5, 2), d = hem * ss(.42, .06, p[1] + .05 * noise(p[0] * 9, p[1] * 5, p[2] * 9)); for (let k = 0; k < 3; k++) s.c[k] = mix(s.c[k] * q, DUST[k] * .5, d); };
  return { J, H, cy: H[1] + .078, E: J.foreL, W: J.handL, X: S.rig.hand.X, Y: S.rig.hand.Y, Z: S.rig.hand.Z, ny: J.neck[1], robe, blk, cord, gold, braid, DUST, aged };
}
const { sin, cos, abs, exp, PI } = Math;
/** A head returns { neck(cb) }: what lies round the neck, over a body as wide as cb. An outfit calls on.neck when its shoulders are done, on.chest with a way to lay things on the breast, on.belt with its belt. */
export function build(S) {
  S.scale = { head: 1.12, handL: 1.05, handR: 1.05 }; const C = kit(S), { wear } = S, none = () => { }, own = wear.extra === 'own';
  const head = (HEADS[wear.head] || hood)(S, C); (BODIES[wear.body] || habit)(S, C, { neck: head.neck || none, chest: own ? iron(S, C) : none, belt: own ? beads(S, C) : none });
  if (wear.extra === 'bell') bell(S, C); bones(S, C); outerFirst(S);
}
/** The face behind everything he puts on. */
export function visage(S, { cy, gold }, back = -.02) {
  // ---- obsidian face: knapped into broad planes that flash one after the other, seams mended with gold, mouth stapled shut (the vow)
  let face = SU(.03, ellipsoid([0, cy + .012, .010], [.068, .096, .076]), ellipsoid([0, cy - .050, .030], [.040, .048, .052])); face = SU(.014, face, cone([0, cy + .032, .078], [0, cy - .024, .101], .005, .0095), symX(ellipsoid([.030, cy + .037, .070], [.027, .009, .016], rot(0, 0, 18))), symX(ellipsoid([.043, cy - .014, .052], [.020, .011, .018], rot(0, 20, 24))));
  face = cut(.018, face, symX(ellipsoid([.055, cy - .050, .074], [.017, .030, .016], rot(0, 34, 14)))); face = SU(.010, face, ellipsoid([0, cy - .082, .068], [.018, .014, .016]));
  for (const [n, d] of [[[.93, .30, .30], .0030], [[.66, -.56, .50], .0024], [[.46, .74, .50], .0022]]) { const q = project2(face, V.mad([0, cy, .012], V.norm(n), .11)), pl = plane(V.mad(q.p, q.n, -d), q.n); face = I(.004, face, (x, y, z) => pl(abs(x), y, z)); }
  const slit = symX(tube([[.013, cy + .006, .11, .0030], [.030, cy + .015, .10, .0062], [.051, cy + .029, .08, .0026]], 5)); face = cut(.003, face, slit, tube([[-.020, cy - .054, .098, .0013], [0, cy - .0565, .104, .0017], [.020, cy - .054, .098, .0013]], 4));
  S.part(face, tint(M.glass, { hex: '#07060a', r: .07 }), { name: 'face', h: .0041, w: 'head', box: [-.09, cy - .12, back, .09, cy + .12, .13] });
  for (const s of [1, -1]) S.mesh(tubeMesh(curve([[.013 * s, cy + .0055, .0840], [.031 * s, cy + .0145, .0755], [.052 * s, cy + .0285, .0560]], 6), t => .0050 * sin((t * .86 + .07) * PI), 6, { section: [1, .6] }), tint(M.glass, { emit: 1 }), { w: 'head' });
  const seam = (pts, r = .0011) => S.cord(face, pts.map(([x, y]) => hit(face, x, cy + y).p), r, tint(gold, { role: 0 }), { w: 'head', sides: 5, sub: 4 });
  seam([[.006, .098], [.013, .078], [.002, .062], [.010, .046], [.003, .030]], .0014); seam([[.013, .078], [.026, .070], [.032, .056], [.046, .052]]); seam([[.002, .062], [-.012, .056], [-.017, .064]], .0009); seam([[-.058, .000], [-.046, -.010], [-.049, -.026], [-.036, -.040], [-.038, -.060], [-.026, -.080]], .0013); seam([[-.046, -.010], [-.033, -.013], [-.027, -.022]], .0009); seam([[.034, -.036], [.026, -.052], [.030, -.070]], .0009);
  for (const x of [-.0125, 0, .0125]) { const a = hit(face, x - .0012, cy - .0475), b = hit(face, x + .0012, cy - .0650); S.mesh(tubeMesh([V.mad(a.p, a.n, -.002), V.mad(a.p, a.n, .0026), V.mad(b.p, b.n, .0026), V.mad(b.p, b.n, -.002)], .0014, 5), M.steel, { w: 'head' }); }
}
function hood(S, C) {
  const { J, cy, ny, robe, blk, cord, braid, aged } = C; visage(S, C);
  // ---- deep cowl: one lofted piece of cloth from a point at the back to a rolled, corded lip, sinking into loose folds round the neck
  const prof = curve([[0, .004, .052, -.232], [.05, .030, .054, -.212], [.16, .072, .048, -.166], [.34, .108, .034, -.092], [.55, .121, .026, -.006], [.78, .113, .020, .072], [1, .101, .012, .117]], 8), at = v => { let i = 1; while (i < prof.length - 1 && prof[i][0] < v) i++; const a = prof[i - 1], b = prof[i], t = clamp((v - a[0]) / (b[0] - a[0])); return [1, 2, 3].map(k => mix(a[k], b[k], t)); };
  const hw = (u, v, o, x, y) => { o.fill(0); const t = ss(ny - .01, cy - .04, y); o[0] = JI.head; o[1] = t; o[2] = JI.neck; o[3] = (1 - t) * .5; o[4] = JI.chest; o[5] = (1 - t) * .5; };
  const cowl = (u, v) => { const A = mix(PI, 2.66, ss(.42, .80, v)), a = mix(-A, A, u), [r, yc, zc] = at(v), low = ss(1.0, 2.4, abs(a)), side = ss(.5, 1.5, abs(a)), front = ss(.62, 1, v), c = cos(a), wob = noise(v * 5 + 2, a * 1.3, 4) * .5;
    let R = 1 + .035 * front * exp(-a * a * 5), ph = v * 4.6 + .35 * abs(a) + wob + (a > 0 ? .37 : 0), f = Math.pow(.5 + .5 * sin(ph * PI2), 1.7) - .4; // folds fall from the crown to the neck
    let d = .0125 * f * side * ss(.06, .3, v) * ss(1, .80, v) + .008 * (Math.pow(.5 + .5 * sin(a * 6.5 + noise(v * 3, a, 9) * 2), 2) - .35) * ss(.52, .16, v) * ss(0, .07, v) + .0055 * exp(-(((1 - v) / .035) ** 2)) - .0040 * exp(-(((v - .885) / .045) ** 2)) + .004 * noise(a * 3, v * 9, 1) * ss(0, .2, v); const g = r * R + d;
    return [sin(a) * g * (1 - .10 * low * front), cy + yc + c * g * (c > 0 ? 1.13 + .10 * front : 1.18 + .42 * ss(.1, .5, v)), zc + .032 * front * ss(.5, 1, c) - .038 * front * side - .020 * low * front + .012 * sin(a * 2 + 1) * front * low]; };
  S.sheet((u, q) => cowl(u, 1 - (1 - q) * (.55 + .45 * (1 - q))),
    84, 40, robe, { thick: .0065, back: blk, w: hw, paint: (p, n, c, s, u, v, side) => { if (side < 0) for (let k = 0; k < 3; k++) s.c[k] *= .35; else { aged(0)(p, n, c, s); } }, pipe: { mat: cord, r: .0044, front: false } });
  S.sheet((u, q) => cowl(u, mix(.905, .955, q)), 84, 3, braid, { thick: .0098, w: hw });
  return { neck: cb => cowlNeck(S, C, cb, robe) };
}
/** Loose cloth lying in rolls round the neck; low: pushed down by something wide on the head. */
export function cowlNeck(S, { cy, ny, blk, aged }, cb, cloth, low = 0) {
  const PI2 = Math.PI * 2;
  // the loose neck of the cowl, lying in rolls on the cape
  { const g3 = [0, 0, 0], roll3 = (u, v) => { const a = u * PI2, fr = .5 + .5 * cos(a), b = 1 - fr, roll = sin((v * 2.6 + .12 * sin(a * 2 + 1) + .10 * noise(sin(a) * 2, cos(a) * 2, 5)) * PI2), r = mix(.094, .186, Math.pow(v, .85)) + .010 * roll * ss(0, .15, v) * ss(1, .8, v), y = mix(cy - .098 - .030 * fr - low, ny - low * .5 + .012 - .034 * fr, Math.pow(v, 1.25)) + .013 * roll * ss(1, .75, v) + .004 * noise(a * 3, v * 4, 2); const p = [sin(a) * r * 1.10, y, -.020 + cos(a) * r * (.92 + .12 * fr)], need = .021 + .010 * (.5 + .5 * roll); for (let i = 0; i < 4; i++) { const d = cb(...p) - need; if (d > 0) break; gradient(cb, p[0], p[1], p[2], .004, g3); const l = Math.max(.3, V.dot(g3, g3)); for (let e = 0; e < 3; e++) p[e] -= g3[e] * d / l; } return p; };
    for (let i = 0; i < 80; i++) for (let j = 4; j <= 16; j++) S.over.push(roll3(i / 80, j / 16)); // a guitar strap goes over it, not through it
    S.sheet(roll3, 62, 14, cloth, { thick: .008, closedU: true, back: blk, w: (u, v, o) => { o.fill(0); o[0] = JI.chest; o[1] = mix(.55, 1, v); o[2] = JI.neck; o[3] = mix(.45, 0, v); }, paint: aged(0) }); }
}
/** Lays things on the front of a cape: (x, y, lift) → a point on it. */
export function onCloth(cape, side = 1) {
  const front = []; for (let i = 0; i < 120; i++) for (let j = 1; j <= 40; j++) { const p = cape(i / 120, j / 40); if (p[2] * side > -.03) front.push(p); } return (x, y, lift) => { let z = 0, k = 0; for (const p of front) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2, w = exp(-d / .00022); z += p[2] * w; k += w; } return [x, y, (k > 1e-6 ? z / k : .1 * side) + lift * side]; };
}
const iron = (S, { J, ny, gold }) => (onCape) => {
  links(S, [[-.142, ny + .000], [-.135, J.chest[1] + .045], [-.085, J.chest[1] - .020], [-.028, J.chest[1] - .052], [.028, J.chest[1] - .052], [.085, J.chest[1] - .020], [.135, J.chest[1] + .045], [.142, ny + .000]].map(p => onCape(p[0], p[1], .016)), .0115, M.iron, { sub: 14, wire: .30 });
  const am = onCape(0, J.chest[1] - .098, .036), an = [0, -.12, 1], Q = i => { const a = i / 3 * PI2 + PI / 2; return [cos(a) * .050, sin(a) * .050, 0]; }; S.place(merge(tubeMesh([...Array(28)].map((_, i) => { const a = i / 28 * PI2; return [cos(a) * .050, sin(a) * .050, 0]; }), .0066, 7, { closed: true }), ...[0, 1, 2].map(i => tubeMesh([Q(i), Q(i + 1)], .0046, 6)), moved(torus3(.009, .0028), [0, .058, 0])), am, an, tint(gold, { r: .28, str: .4 })); S.place(dome(.0155, .010, 16, 4), am, an, tint(M.glass, { emit: 2 }));
};
const beads = (S) => (rb) => {
  for (const [deg, n, k] of [[-26, 13, 1], [-34, 9, 2]]) { const a = rb.at(deg).p, len = n * .024, c = S.chain('beads' + k, 'hips', [0, .34, .67, 1].map(t => V.add(a, [-.012 * t * k, -len * t, .030 + .01 * t])), { stiff: .02, damp: .965, legs: true }), w = (x, y, z, o) => { o.fill(0); Sculpt.along(c, (a[1] - y) / len, o); }; for (let i = 0; i < n; i++) { const p = curve(c.pts, 6)[Math.round(i / (n - 1) * 18)]; S.mesh(moved(lathe([[0, -.0095], [.0065, -.0072], [.0095, 0], [.0065, .0072], [0, .0095]], 10), p, 1, rot(90, 0, 0)), i % 4 === 3 ? M.brass : tint(M.bone, { hex: '#a8946a', scale: 10 }), { w }); } S.part(cut(.003, SU(.008, ellipsoid(V.add(c.pts[3], [0, -.012, 0]), [.015, .016, .017]), ellipsoid(V.add(c.pts[3], [0, -.027, .006]), [.009, .010, .010])), ...[1, -1].map(s => sphere(V.add(c.pts[3], [.006 * s, -.012, .016]), .0050))), tint(M.bone, { scale: 10 }), { name: 'charm', h: .0034, w, occlude: false }); }
};
function habit(S, C, on) {
  const { J, H, cy, E, W, X, Y, Z, ny, robe, blk, cord, braid, aged } = C;
  // ---- robe
  const y0 = J.hips[1] + .04, bulk = SU(.06, torsoShape(S.rig, { chest: [.165, .175, .118], belly: [.140, .13, .108], pelvis: [.150, .10, .115], sh: .070, trap: .055, k: .09 }), symX(armShape(S.rig, { del: .078, up: .072, elbow: .068, fore: .074, wrist: .080, k: .06, cut: .3 })));
  let body = disp(bulk, folds([...bodyFolds(S.rig, { amp: .014, seed: 71, f: 18, wristStack: 0 }), { c: [0, J.chest[1] - .02, .1], r: .22, amp: .014, d: [.2, 1, 0], f: 13, s: 30 }, { c: [0, J.chest[1] - .02, -.1], r: .22, amp: .014, d: [-.1, 1, 0], f: 13, s: 33 }], .002), .022); body = waistCut(body, y0);
  body = I(.004, body, (x, y, z) => (abs(x) - E[0]) * X[0] + (y - E[1]) * X[1] + .085); body = I(.004, body, plane([0, ny + .012, 0], [0, 1, .25])); const under = (p, n, c, s) => { for (let k = 0; k < 3; k++) s.c[k] = blk.col[k]; s.role = 2; s.base = blk.col[0] * .2126 + blk.col[1] * .7152 + blk.col[2] * .0722 + 1e-5; }; // what the cape hides is black, so nothing red shows through it when he moves
  S.part(body, robe, { name: 'robe', h: .0112, occ: bulk, paint: (p, n, c, s) => p[1] > J.chest[1] - .08 || abs(p[0]) > .20 ? under(p, n, c, s) : 0, box: [-.5, y0 - .02, -.2, .5, J.neck[1] + .05, .2] });
  // bell sleeves: one cut from the upper arm to the wrist, resting on top of the arm and hanging below it, so nothing overlaps at the elbow
  { const up = .16, sl = (u, v) => { const an = u * PI2, t = v * (up + S.rig.prop.fore * .97) - up, R = mix(.058, .150, Math.pow(v, 1.05)), rest = mix(.062, .044, ss(-.1, .28, t)), drop = Math.max(0, R - rest), un = .5 - .5 * cos(an), c = cos(an), d = .013 * v * un * (Math.pow(.5 + .5 * sin(an * 7 + 1.2 + noise(v * 2, an, 3)), 1.6) - .35) + .0062 * (Math.pow(.5 + .5 * sin(t * 88 + 1.6 * sin(an * 2 + 1) + noise(an * 1.5, t * 14, 7) * 3), 1.6) - .35) * ss(-.12, -.06, t) * ss(.15, .04, t);
      const o = V.mad(V.mad(E, X, t + drop * .55 * un + .004 * noise(an * 3, v * 5, 1)), Y, -drop); return V.add(o, V.add(V.mul(Y, c * (R + d)), V.mul(Z, -sin(an) * (R * mix(1, .74, v) + d)))); };
    const sw = (u, v, o, x, y, z) => { const t = (x - E[0]) * X[0] + (y - E[1]) * X[1] + (z - E[2]) * X[2], f = ss(-.085, .075, t), w = ss(.1, .6, t / S.rig.prop.fore); o.fill(0); o[0] = JI.armL; o[1] = 1 - f; o[2] = JI.foreL; o[3] = f * (1 - w); o[4] = JI.twistL; o[5] = f * w; };
    S.sheet(sl, 60, 24, robe, { closedU: true, thick: .007, back: blk, mirrorX: true, paint: (p, n, c, s, u, v) => v < .19 ? under(p, n, c, s) : aged(0)(p, n, c, s), pipe: { mat: cord, r: .0034 }, w: sw }); S.sheet((u, v) => sl(u, mix(.905, .955, v)), 60, 3, braid, { closedU: true, thick: .0098, mirrorX: true, w: sw }); }
  // ---- mantle, stole and iron
  const cb = SU(.05, bulk, cone([0, J.neck[1] - .05, -.02], [0, J.neck[1] + .05, -.02], .120, .105));
  // the cape rides on chest and shoulders; forearms move under it instead of dragging it along
  const capeW = capeWeights(S);
  const cape = mantle(S, blk, { r0: .100, r1: .43, y: J.neck[1] + .035, body: cb, seed: 3, nu: 72, nv: 18, mu: 124, mv: 18, thick: .008, back: robe, paint: aged(0), pipe: { mat: cord, r: .0038 }, w: capeW, shape: u => 1 + .05 * cos(u * PI2) });
  on.neck(cb); on.chest(onCloth(cape));
  const rb = belt(S, body, y0 + .018, .022, .020, tint(M.rope, { hex: '#8d6b3c', sheen: 0 }), { bk: null, off: .004 }); belt(S, body, y0 + .038, .020, .018, tint(M.rope, { hex: '#8d6b3c', sheen: 0 }), { bk: null, off: .004, tilt: -.006 });
  on.belt(rb);
  coatSkirt(S, robe, { hem: u => .10 + .015 * sin(u * 31), a0: 0, a1: 360, closed: true, y0: y0 + .02, waist: girth(body, y0 + .02, -.004, 48, .010), hemR: [.44, .44], K: 13, seg: 6, seed: 15, tatter: .034, thick: .008, nu: 142, nv: 30, nvi: 20, back: blk, fine: .006, bow: 1, stiff: .06, steps: 130, paint: aged(.75) });
  // front stole over the skirt
  coatSkirt(S, blk, { name: 'stole', hem: u => .30 - .03 * sin(u * PI), a0: -17, a1: 17, y0: y0 + .02, waist: a => girth(body, y0 + .02)(a) + .032, hemR: [.34, .50], K: 3, seg: 6, seed: 9, nu: 22, nv: 28, nui: 14, nvi: 18, thick: .008, stiff: .06, pipe: { mat: cord, r: .0032 }, collider: U(symX(legShape(S.rig, { thigh: .145, knee: .150, calf: .16, ankle: .17 })), ellipsoid([0, J.hips[1] - .02, .01], [.18, .12, .165]), cone([0, J.hips[1] - .05, .03], [0, .25, .10], .145, .17)), paint: (p, n, c, s, u, v) => { if (v > .84 && v < .87 || v > .885 && v < .945) { s.c[0] = .42; s.c[1] = .23; s.c[2] = .06; s.role = 0; } } });
  trousers(S, robe, { thigh: .080, knee: .056, calf: .056, tuck: .34, amp: .008 });
  boots(S, tint(M.boot, { hex: '#1d1511', scale: 11 }), { top: .38, r: .058, plat: .024, toe: .050, strap: 3, strapMat: M.iron });
}
/** What is left of his hands and forearms. */
function bones(S, { E, W, Y, Z, gold }) {
  // ---- skeleton hands, bone by bone: waisted shafts, knuckle heads, dark gaps between them; iron shackles on two bare forearm bones
  const bone = tint(M.bone, { hex: '#c4b186', scale: 14, str: .5, r: .46 }), { fingers, H: Hd } = S.rig.hand, k = S.rig.prop.hand;
  const shaft = (a, b, r0, r1, w, { waist = .52, sides = S.detail > 1.3 ? 5 : 8, up = Y, flat = .86 } = {}) => S.mesh(tubeMesh([...Array(9)].map((_, i) => { const t = [0, .05, .14, .30, .52, .74, .87, .955, 1][i]; return V.mad(V.lerp(a, b, t), up, .0016 * sin(t * PI)); }), t => { const i = t * 8, R = [.45, .88, 1, waist + .10, waist, waist + .06, .92, .84, .42], j = Math.min(7, Math.floor(i)); return mix(R[j], R[j + 1], i - j) * mix(r0, r1, t); }, sides, { section: [1, flat], normals: Array(9).fill(up) }), bone, { w, mirror: true, paint: (p, n, c, s, i, m) => { const e = abs(m.ts[i] * 2 - 1), d = .42 * ss(.62, 1, e) + .10 * (.5 + .5 * noise(p[0] * 160, p[1] * 160, p[2] * 160)); s.c[0] *= 1 - d; s.c[1] *= 1 - d * 1.15; s.c[2] *= 1 - d * 1.4; s.ao *= 1 - .4 * ss(.7, 1, e); } });
  for (const f in fingers) { const { pts, r } = fingers[f], th = f === 'th', q = r * (th ? .98 : .94); for (let i = 0; i < 3; i++) { const a = pts[i], b = pts[i + 1]; shaft(V.lerp(a, b, .05), V.lerp(a, b, i < 2 ? .96 : .94), q * (1 - i * .10), q * (i < 2 ? .86 - i * .10 : .52), f + (i + 1) + 'L', { waist: i < 2 ? .56 : .62 }); } if (!th) { const l = fingers[f].local[0]; shaft(Hd([.016, .004, l[2] * .60]), Hd([l[0] * .955, l[1], l[2] * .985]), q * .92, q * 1.06, 'handL', { waist: .50 }); } else shaft(Hd([.002, -.004, .017]), V.lerp(Hd([.002, -.004, .017]), pts[0], .95), q * .9, q, 'handL', { waist: .6 }); }
  S.mesh(merge(...[[.010, .003, .013, .0085], [.011, .005, .000, .0088], [.010, .004, -.012, .0082], [-.004, .003, .017, .0085], [-.005, .006, .006, .0092], [-.004, .005, -.007, .0090], [-.003, .002, -.018, .0080]].map(([x, y, z, r]) => moved(lathe([[0, -r], [r * .72, -r * .7], [r, 0], [r * .72, r * .7], [0, r]], 8), Hd([x, y, z]), k))), bone, { w: 'handL', mirror: true });
  shaft(Hd([-.013, .001, .012]), V.lerp(E, V.mad(W, Z, .012), .30), .0125 * k, .0095, 'twistL', { waist: .60 }); shaft(Hd([-.013, .001, -.013]), V.lerp(E, V.mad(W, Z, -.013), .30), .0090 * k, .0110, 'twistL', { waist: .62 });
  for (const [t, r] of [[.835, .0052], [.885, .0052]]) S.mesh(tubeMesh([...Array(18)].map((_, i) => { const a = i / 18 * PI2, c = V.lerp(E, W, t); return V.add(c, V.add(V.mul(Y, cos(a) * .029), V.mul(Z, sin(a) * .035))); }), r, 7, { closed: true }), M.iron, { w: 'twistL', mirror: true });
  S.mesh(tubeMesh([...Array(12)].map((_, i) => { const a = i / 12 * PI2, g = fingers.ri, c = V.lerp(g.pts[0], g.pts[1], .42); return V.add(c, V.add(V.mul(Y, cos(a) * g.r * .72), V.mul(Z, sin(a) * g.r * .74))); }), .0021, 6, { closed: true }), gold, { w: 'ri1L', mirror: true });
}
const torus3 = (R, r) => tubeMesh([...Array(12)].map((_, i) => { const a = i / 12 * PI2; return [Math.cos(a) * R, Math.sin(a) * R, 0]; }), r, 5, { closed: true });
