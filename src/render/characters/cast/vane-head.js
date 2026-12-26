// What Doctor Vane can wear over the beak instead of the wide brim: a stovepipe, a sou'wester, a nightcap.
import { ROLE } from '../build/mats.js';
import { place, rotV } from '../build/sdf.js';
import { V, SU, cut, cone, sphere, ellipsoid, cyl, tube, disp, folds, noise, fbm, ss, mix, clamp, rot, curve, plane, I, dome, plate, buckle, lathe, tubeMesh, M, tint, lin, RAD, Sculpt } from './common.js';
import { PI2, dust, steps } from './vane-parts.js';
/** Where a hat sits: local coordinates (y up from the brim line) to the head, and shapes and points through it. */
const seat = (y, z, tilt, roll = 0) => { const R = rot(tilt, 0, roll), o = [0, y, z]; return { at: p => V.add(rotV(R, p), o), dir: d => rotV(R, d), put: f => place(f, o, R) }; };
const ring = (n, r, y, z = 0) => [...Array(n)].map((_, i) => { const a = i / n * PI2; return [Math.sin(a) * r, y, z + Math.cos(a) * r]; });
/** Cloth tails on a chain of their own: flat strips from p, falling. */
const tails = (S, name, p, d, len, wd, mt, n = 3) => { const c = S.chain(name, 'head', [...Array(n + 1)].map((_, i) => V.add(p, [d[0] * i / n, -len * i / n, d[1] * i / n])), { stiff: .10, damp: .93, rad: .012 }); S.sheet((u, v) => V.add(p, [d[0] * v + (u - .5) * wd * (1 + .35 * v), -len * v + (v > .93 ? (u - .5) * .022 : 0), d[1] * v + .007 * Math.sin(v * 7 + u * 3) - .006 * Math.cos((u - .5) * 5)]), 5, 12, mt, { thick: .0032, w: (u, v, o) => { o.fill(0); Sculpt.along(c, v, o); } }); };

function stovepipe({ S, cy }) {
  const K = seat(cy + .072, -.012, -5, -2.5), silk = tint(M.wool, { hex: '#1b1820', r: .62, sheen: .9, scale: 16, str: .22, coat: .04, wear: lin('#5a5058'), wearAmt: .5 }), crape = tint(M.wool, { role: ROLE.second, hex: '#4b1015', r: .95, sheen: .4, scale: 9 }), X = .46;
  S.sheet((u, v) => { const a = u * PI2, s = Math.sin(a), c = Math.cos(a), r = mix(.086, .172, v), w = v * v; return K.at([s * r * .96, .004 + w * (.052 * s * s - .020 * c * c) + .003 * w * Math.sin(a * 5 + 1) + (v > .9 ? .005 : 0), c * r * 1.05]); }, 66, 6, silk, { thick: .006, w: 'head', closedU: true, pipe: { mat: silk, r: .0046 }, paint: dust(.6) });
  // tall, a little waisted, wider at the top, and somebody has sat on it twice
  let f = SU(.02, cone([0, 0, 0], [.004, .17, -.002], .0935, .0850), cone([.004, .17, -.002], [.002, X - .015, .004], .0850, .1010)); f = I(.004, f, plane([0, X, 0], [.05, 1, -.07])); f = cut(.03, f, ellipsoid([.112, .315, .055], [.030, .055, .05]), ellipsoid([-.10, .20, -.075], [.022, .05, .05]));
  f = disp(f, folds([{ c: [0, .235, 0], r: .135, amp: .030, ax: [.22, 1, .08], f: 21, s: 4, sl: .16, ar: 6 }, { c: [0, .40, 0], r: .10, amp: .012, ax: [-.1, 1, 0], f: 24, s: 9, sl: .2 }], .003), .02); f = I(.002, f, plane([0, .010, 0], [0, -1, 0])); const F = K.put(f); F.b = [...K.at([0, X / 2, 0]), X / 2 + .06];
  S.part(F, silk, { name: 'stovepipe', h: .0118, w: 'head', box: [-.16, cy + .06, -.17, .16, cy + .56, .15], paint: (p, n, c, s) => { dust(.7)(p, n, c, s); const k = .5 + .5 * noise(p[0] * 9, p[1] * 30, p[2] * 9); s.r = steps(clamp(s.r - .16 * k, .3, 1)); } });
  S.cord(F, ring(14, .13, X - .012).map(p => K.at([p[0], p[1] - p[0] * .05 + p[2] * .07, p[2]])), .0036, silk, { closed: true, w: 'head', sub: 4, sides: 5 });
  S.strap(F, ring(14, .13, .047).map(K.at), .070, .0045, crape, { closed: true, w: 'head', sub: 3 }); for (const y of [.012, .083]) S.cord(F, ring(14, .13, y).map(K.at), .0030, tint(crape, { hex: '#2c0a0d' }), { closed: true, w: 'head', sub: 3, sides: 5, lift: .004 });
  // the bow at the back, and what is left of the ribbon
  const b = K.at([.030, .047, -.099]); for (const s of [1, -1]) S.sheet((u, v) => { const t = Math.sin(v * Math.PI * .5), h = mix(.012, .034, t); return V.add(b, [s * v * .060, (u - .5) * 2 * h * .8 - .010 * v, -.010 - .016 * Math.sin(v * Math.PI) + .004 * Math.cos(u * 9)]); }, 6, 6, crape, { thick: .008, w: 'head' });
  S.mesh(tubeMesh([V.add(b, [0, .015, -.008]), V.add(b, [0, 0, -.017]), V.add(b, [0, -.015, -.008])], .0105, 8), crape, { w: 'head' }); tails(S, 'crapeA', V.add(b, [.010, -.012, -.012]), [.035, -.045], .26, .036, crape); tails(S, 'crapeB', V.add(b, [-.012, -.012, -.010]), [-.025, -.035], .20, .034, crape);
  // the last bill, unpaid, under the band
  const paper = tint(M.cloth, { role: 0, hex: '#b9a988', sheen: 0, str: .2, scale: 12 }), q = S.stamp(F, K.at([-.066, .088, .11]), plate([[-.026, -.036], [.026, -.036], [.026, .036], [-.018, .036], [-.026, .028]], .0022, .0006), paper, { w: 'head', roll: 14, lift: .004 });
  const Xx = V.norm(V.cross([0, 1, 0], q.n)), Yy = V.cross(q.n, Xx), c = Math.cos(14 * RAD), s = Math.sin(14 * RAD), on = (x, y) => V.mad(V.add(q.p, V.add(V.mul(Xx, x * c - y * s), V.mul(Yy, x * s + y * c))), q.n, .0064), ink = tint(M.gloss, { hex: '#1a1210', coat: 0, r: .8 });
  for (const [y, a, e] of [[.022, -.018, .006], [.013, -.018, .018], [.005, -.018, .012]]) S.mesh(tubeMesh([on(a, y), on((a + e) / 2, y + .0008), on(e, y)], .0009, 3), ink, { w: 'head' });
}

function souwester({ S, cy }) {
  const K = seat(cy + .070, -.012, -9), oil = tint(M.rubber, { role: ROLE.main, hex: '#c98f12', r: .36, coat: .55, scale: 7, str: .35, dirt: .9, wear: lin('#ecc65a'), wearAmt: .5 }), under = tint(M.cloth, { role: ROLE.second, hex: '#3a3326', scale: 12 }), seamC = tint(oil, { hex: '#8a5f0c', coat: .1, r: .6 });
  // six gores, a button on top
  let f = SU(.03, ellipsoid([0, .002, -.004], [.108, .094, .116]), cone([0, .050, -.004], [0, .078, -.012], .050, .016)); f = disp(f, (x, y, z) => { const a = Math.atan2(x, z + .004) * 3; return -.0045 * Math.pow(Math.abs(Math.cos(a)), 7) * ss(.02, .06, Math.hypot(x, z)) + .0035 * fbm(x * 13, y * 13, z * 13, 2) + .003 * noise(x * 30, y * 9, z * 30); }, .010); f = I(.003, f, plane([0, -.012, 0], [0, -1, 0]));
  const F = K.put(f); F.b = [...K.at([0, .04, 0]), .17]; S.part(F, oil, { name: 'souwester', h: .0086, w: 'head', paint: salt });
  for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * PI2; S.cord(F, [[.13, -.004], [.13, .04], [.075, .09], [.012, .12]].map(([r, y]) => K.at([Math.sin(a) * r, y, Math.cos(a) * r - .004])), .0026, seamC, { w: 'head', sub: 5, sides: 4 }); } S.stamp(F, K.at([0, .2, -.010]), dome(.013, .008, 14, 4), seamC, { w: 'head' });
  // the brim: short and turned up in front, a gutter down the back
  const brim = (u, v) => { const a = u * PI2, s = Math.sin(a), c = Math.cos(a), b = ss(.45, -1, c), L = mix(.050, .200, Math.pow(b, 1.5)), e = v * L, dr = mix(-1.15, 1.12, Math.pow(b, .62)) * (.40 + .8 * v), wob = .006 * v * v * Math.sin(a * 6 + 1) + .004 * v * noise(s * 5, c * 5, 3); return K.at([s * (.103 + e * Math.cos(dr) * .96), -.004 - e * Math.sin(dr) + wob - .008 * s * s * v, -.004 + c * (.111 + e * Math.cos(dr))]); };
  S.sheet(brim, 80, 12, oil, { thick: .006, w: 'head', closedU: true, back: under, pipe: { mat: seamC, r: .0034 }, paint: (p, n, c, s, u, v, side) => { if (side >= 0) salt(p, n, c, s); } }); for (const v of [.42, .72]) { const o = [...Array(56)].map((_, i) => V.add(brim(i / 56, v), [0, .0042, 0])); S.mesh(tubeMesh(o, .0013, 3, { closed: true }), seamC, { w: 'head' }); }
  // ear flaps with tapes nobody ties
  for (const s of [1, -1]) { const q = K.at([.106 * s, -.004, -.008]), fl = (u, v) => V.add(q, [s * (.008 + .012 * v - .010 * v * v), -.100 * v, (u - .5) * mix(.090, .040, v * v) - .006 * v]); S.sheet(fl, 8, 8, oil, { thick: .005, w: 'head', back: under, pipe: { mat: seamC, r: .0026 }, paint: salt }); tails(S, 'tape' + (s > 0 ? 'L' : 'R'), fl(.5, .97), [s * .020, .010], .13, .012, tint(M.rope, { hex: '#b3a27c' }), 2); }
}
/** Oilcloth at sea: dried salt in streaks, tar where hands have been, dull where it is worn. */
export const salt = (p, n, c, s) => { const g = fbm(p[0] * 9, p[1] * 6, p[2] * 9 + 2, 3), k = fbm(p[0] * 42, p[1] * 8, p[2] * 42, 2), t = ss(.12, .42, g + .3 * k) * .55, w = ss(.05, .35, k - g * .4) * .22; for (let i = 0; i < 3; i++) s.c[i] = mix(s.c[i] * (1 - t) * clamp(1 + .5 * g, .6, 1.3), SALT[i], w); s.r = steps(clamp(s.r + .5 * w + .35 * t, .3, .95)); s.coat *= clamp(1 - 2 * w - t); };
const SALT = lin('#d8c79a');

function nightcap({ S, cy }) {
  const K = seat(cy + .060, -.014, -14, 3), knit = tint(M.cloth, { hex: '#b7ab90', layer: 12, scale: 15, str: .8, sheen: .5, r: .95, dirt: .8 }), INK = lin('#26314f'), inkL = INK[0] * .2126 + INK[1] * .7152 + INK[2] * .0722, ink = tint(knit, { role: ROLE.second, hex: '#26314f' });
  // a long sock: up, over, and down the back of the right shoulder
  const P = curve([[0, -.030, 0, .107], [0, .040, -.004, .104], [-.006, .100, -.018, .085], [-.036, .150, -.052, .062], [-.092, .152, -.098, .049], [-.134, .085, -.132, .042], [-.150, -.015, -.146, .036], [-.158, -.125, -.150, .029], [-.166, -.235, -.152, .020], [-.170, -.300, -.153, .012]], 8), at = v => { const q = clamp(v) * (P.length - 1), i = Math.min(Math.floor(q), P.length - 2), f = q - i; return P[i].map((x, k) => mix(x, P[i + 1][k], f)); }, v0 = 4 / 9;
  const chain = S.chain('nightcap', 'head', [0, .2, .4, .6, .8, 1].map(t => K.at(at(mix(v0, 1, t)))), { stiff: .055, damp: .93, rad: .035, body: true }), w = (u, v, o) => { o.fill(0); const t = (v - v0) / (1 - v0); if (t <= 0) { o[0] = HEAD; o[1] = 1; return; } Sculpt.along(chain, t, o); const k = ss(0, .12, t); o[1] *= k; o[3] *= k; o[4] = HEAD; o[5] = 1 - k; };
  const pos = (u, v) => { const q = at(v), T = V.norm(V.sub(at(v + .012), at(v - .012))), N = V.norm(V.sub([0, 0, 1], V.mul(T, T[2]))), B = V.cross(N, T), a = u * PI2, s = Math.sin(a), c = Math.cos(a), e = ss(.10, .30, v), r = q[3] * (1 + e * (.16 * noise(s * 1.6 + 4, c * 1.6, v * 15) + .10 * noise(s * 3, c * 3, v * 34)) - .10 * e * Math.pow(Math.abs(Math.sin(v * 46 + s * 1.2)), 5)); return K.at([0, 1, 2].map(k => q[k] + (B[k] * s + N[k] * c * (v < .2 ? 1.04 : 1)) * r)); };
  S.sheet(pos, 34, 58, knit, { thick: .004, closedU: true, w, paint: (p, n, c, s, u, v) => { const L = v * 13.5 + .06 * noise(u * 6, v * 20, 1), on = ss(.42, .50, Math.abs((L % 1) - .5) * 2 * .5 + .25) * ss(.09, .11, v); for (let i = 0; i < 3; i++) s.c[i] = mix(s.c[i], INK[i] * (.8 + .5 * fbm(p[0] * 20, p[1] * 20, p[2] * 20, 2)), on); if (on > .5) { s.role = ROLE.second; s.base = inkL; } dust(.4)(p, n, c, s); } });
  // the turned-up edge and the bobble
  S.sheet((u, v) => { const a = u * PI2, t = v * PI2 * .5 - .2, s = Math.sin(a), c = Math.cos(a), r = .112 + .010 * Math.sin(t * 1.05 + .3) + .0022 * Math.sin(a * 44) + .003 * noise(s * 3, c * 3, 1); return K.at([s * r, mix(-.044, .008, v) + .004 * Math.sin(a * 3), c * r * 1.05]); }, 108, 6, ink, { thick: .008, closedU: true, w: 'head', paint: dust(.4) });
  const e = K.at(at(1)), bob = V.add(e, [0, -.026, 0]); const bf = disp(sphere(bob, .040), (x, y, z) => .010 * noise(x * 75, y * 75, z * 75) + .006 * noise(x * 160, y * 160, z * 160), .015); S.part(bf, ink, { name: 'bobble', h: .0078, w: (x, y, z, o) => { o.fill(0); o[0] = chain.bone + 4; o[1] = 1; }, paint: (p, n, c, s) => { const k = 1 + 2.2 * noise(p[0] * 75, p[1] * 75, p[2] * 75); for (let i = 0; i < 3; i++) s.c[i] *= clamp(k, .4, 2.4); } });
}
import { JI } from '../build/rig.js'; const HEAD = JI.head;
export const HATS = { 'stovepipe': stovepipe, 'souwester': souwester, 'nightcap': nightcap };
