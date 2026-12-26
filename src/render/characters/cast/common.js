// Tailoring and anatomy shared by the cast. Everything is authored on the bind pose (A-pose, character faces +z).
import { V, U, SU, cut, cone, sphere, ellipsoid, box, cyl, torus, tube, disp, symX, squash, crease, ringCrease, noise, fbm, ss, mix, clamp, rot, curve, plane, I, shell, grow } from '../build/sdf.js';
import { drape } from '../build/cloth.js';
import { Sculpt, lathe, dome, spike, plate, roundRect, buckle, tubeMesh, merge, moved, ngon } from '../build/sculpt.js';
import { M, tint, lin } from '../build/mats.js';
import { JI } from '../build/rig.js';
const { sin, cos, PI, abs, sqrt, min, max, exp, floor } = Math, RAD = PI / 180;

/** Sum of local crease patches: [{c, r, amp, f (folds/m), s (seed)} + either d (straight fold direction) or ax (axis the folds wrap around), sl slant]. */
export function folds(list, base = 0) {
  const L = list.map(o => ({ ...o, d: V.norm(o.d || [1, 0, 0]), ax: o.ax && V.norm(o.ax), r2: o.r * o.r }));
  return (x, y, z) => { let h = 0; for (const o of L) { const a = x - o.c[0], b = y - o.c[1], c = z - o.c[2], q = (a * a + b * b + c * c) / o.r2; if (q > 1) continue; const w = (1 - q) * (1 - q); h += o.amp * w * (o.ax ? ringCrease(x, y, z, o.c, o.ax, o.f || 26, o.s || 0, o.sl || 0, o.ar) - .5 : ridge(x, y, z, o.d, o.f || 20, o.s || 0, o.st ?? .86) - .3); } return h + (base ? base * fbm(x * 9, y * 9, z * 9, 2) : 0); };
}
/** Tension folds: soft crests along d with broad troughs between. */
const ridge = (x, y, z, d, f, s, st) => { const c = 1 - crease(x, y, z, d, f, s, st); return c * (1.6 - .6 * c); };
/** Extruded footprint: union of 2D round cones in xz, y0..y1, edge radius r. */
export function slab(pts, y0, y1, r = .004) {
  const segs = []; for (let i = 0; i + 1 < pts.length; i++) segs.push(cone([pts[i][0], 0, pts[i][1]], [pts[i + 1][0], 0, pts[i + 1][1]], pts[i][2], pts[i + 1][2])); const cy = (y0 + y1) / 2, hh = (y1 - y0) / 2 - r; let c = U(...segs);
  const f = (x, y, z) => { let d = 1e9; for (const s of segs) d = min(d, s(x, 0, z)); d += r; const e = abs(y - cy) - hh, a = max(d, 0), b = max(e, 0); return min(max(d, e), 0) + sqrt(a * a + b * b) - r; }; f.b = [c.b[0], cy, c.b[2], c.b[3] + hh + r]; return f;
}

// ---------- anatomy ----------
export function torsoShape({ J, prop }, o = {}) {
  const { chest = [.145, .17, .098], belly = [.118, .11, .088], pelvis = [.142, .10, .10], trap = .045, neck = .052, sh = .056, k = .07, bust = 0, lat = 0, pec = 0, gut = 0 } = o, c = J.chest;
  return SU(k, ellipsoid([0, c[1] + .035, c[2] - .002], chest), ellipsoid([0, J.spine2[1] - .03, J.spine2[2] + .004], belly), ellipsoid([0, J.hips[1] - .005, -.006], pelvis),
    symX(cone([.02, J.neck[1] + .015, -.03], [prop.shoulder - .01, J.armL[1] + .012, -.02], trap, sh)), cone([0, J.neck[1] - .04, -.02], [0, J.head[1] + .02, -.004], neck * 1.08, neck),
    bust && symX(ellipsoid([bust * .95, c[1] + .015, c[2] + chest[2] * .72], [bust, bust * .95, bust * .85])), pec && symX(ellipsoid([chest[0] * .46, c[1] + .07, c[2] + chest[2] * .6], [chest[0] * .56, .075, pec])),
    lat && symX(ellipsoid([chest[0] * .72, c[1] - .02, c[2] - .03], [lat, .15, .07])), gut && ellipsoid([0, J.spine1[1] + .05, .045], [gut, gut * .95, gut * .82]));
}
export function armShape({ J }, o = {}) {
  const { del = .062, up = .05, elbow = .038, fore = .044, wrist = .029, bi = 0, k = .035, cut: sleeve = 1 } = o, A = J.armL, E = J.foreL, W = J.handL, mid = V.lerp(E, W, .3);
  return SU(k, ellipsoid(V.mad(A, [.4, -.55, 0], .03), [del * 1.05, del * 1.12, del]), cone(V.lerp(A, E, .1), E, up * 1.08, elbow), bi && ellipsoid(V.add(V.lerp(A, E, .55), [0, 0, bi * .6]), [bi, bi * 1.5, bi], rot(0, 0, 42)), bi && ellipsoid(V.add(V.lerp(A, E, .45), [0, 0, -bi * .6]), [bi * .85, bi * 1.6, bi * .85], rot(0, 0, 42)), cone(E, mid, elbow, fore), cone(mid, V.lerp(E, W, sleeve), fore, mix(fore, wrist, sleeve)));
}
export function legShape({ J }, o = {}) {
  const { thigh = .082, knee = .054, calf = .056, ankle = .04, k = .05, end = 1, glute = 0 } = o, A = J.thighL, K = J.shinL, F = J.footL, m = V.add(V.lerp(K, F, .28), [0, 0, -.014]);
  return SU(k, cone(V.add(A, [.008, -.02, 0]), K, thigh, knee), ellipsoid(V.add(V.lerp(A, K, .35), [.006, 0, .018]), [thigh * .86, .15, thigh * .85]), glute && ellipsoid(V.add(A, [-.01, .02, -.05]), [glute, glute * 1.05, glute * .9]), cone(K, m, knee, calf), cone(m, V.lerp(K, F, end), calf, mix(calf, ankle, end)));
}
/** Left hand. style: 'skin' | 'glove' | 'bone'. fat scales finger thickness. */
export function handShape(rig, { style = 'skin', fat = 1, k = .009 } = {}) {
  const { H, fingers } = rig.hand, s = rig.prop.hand, c = (a, b, r1, r2 = r1) => cone(H(a), H(b), r1 * s, r2 * s), sp = (a, r) => sphere(H(a), r * s), fs = [];
  if (style === 'bone') {
    for (const f in fingers) { const { local: L, r } = fingers[f], q = r / s; for (let i = 0; i < 3; i++) { const a = L[i], b = L[i + 1], t = V.lerp(a, b, .5); fs.push(SU(.007 * s, sp(a, q * .92), c(V.lerp(a, b, .12), t, q * .62, q * .46), c(t, V.lerp(a, b, .86), q * .46, q * .6), i < 2 ? sp(V.lerp(a, b, .93), q * .74) : c(V.lerp(a, b, .8), b, q * .5, q * .2))); } if (f !== 'th') { const w = [.012, .004, L[0][2] * .55]; fs.push(SU(.006 * s, c(w, V.lerp(w, L[0], .5), q * .7, q * .5), c(V.lerp(w, L[0], .5), V.lerp(w, L[0], .92), q * .5, q * .8))); } }
    fs.push(SU(.006 * s, sp([-.004, 0, .014], .011), sp([0, .002, -.004], .012), sp([-.006, 0, -.018], .010), sp([.012, .003, .010], .009), sp([.012, .003, -.012], .009), c([-.05, 0, .012], [-.012, 0, .012], .0085, .012), c([-.05, 0, -.012], [-.012, 0, -.012], .0065, .009)));
    return U(...fs);
  }
  const g = fat * (style === 'glove' ? 1.12 : 1), glove = style === 'glove', at = (a, b, t, up) => V.mad(V.lerp(a, b, t), [0, 1, 0], up);
  for (const f in fingers) { // every bone waisted between its joints, a hard knuckle on the back, a soft pad on the inside, a tip that flattens under the nail
    const { local: L, r } = fingers[f], q = r / s * g, th = f === 'th', w = glove ? .95 : .87;
    fs.push(SU(.0045 * s, c(L[0], V.lerp(L[0], L[1], .5), q * (th ? 1.12 : 1.02), q * w * 1.03), c(V.lerp(L[0], L[1], .5), L[1], q * w * 1.03, q * .95), c(L[1], V.lerp(L[1], L[2], .5), q * .95, q * w * .96), c(V.lerp(L[1], L[2], .5), L[2], q * w * .96, q * .87), c(L[2], V.lerp(L[2], L[3], .80), q * .86, q * .70),
      sp(at(L[1], L[2], 0, q * .30), q * .80), sp(at(L[2], L[3], 0, q * .24), q * .72), c(at(L[0], L[1], .34, -q * .34), at(L[0], L[1], .62, -q * .34), q * .74), c(at(L[1], L[2], .36, -q * .30), at(L[1], L[2], .62, -q * .30), q * .70), sp(at(L[2], L[3], .56, -q * .26), q * .68)));
  }
  const heads = ['in', 'mi', 'ri', 'pi'].map(f => { const K = fingers[f].local[0], z = K[2] * .62; return SU(.007, c([.004, .001, z], V.mad(K, [0, 1, 0], -.0035), .0158 * g, .0108 * g), sp(V.mad(K, [0, 1, 0], .0050), .0090 * g), !glove && c([.012, .0125 * g, z * .9], V.mad(K, [0, 1, 0], .0068), .0052, .0050)); }); // metacarpals with their tendons
  const palm = SU(.0095 * s, ...heads, c([.006, -.009, .019], [.040, -.011, .031], .0185 * g, .0125 * g), c([.004, -.010, -.019], [.058, -.009, -.027], .0145 * g, .0105 * g), c([-.032, 0, 0], [.010, 0, 0], .0232 * g, .0235 * g));
  const all = SU(k * .7 * s, palm, ...fs), Z = rig.hand.Z, X = rig.hand.X, Y = rig.hand.Y, rows = []; // skin and leather crumple over the joints: three short grooves across the back of each, two inside
  for (const f in fingers) for (const i of [1, 2]) { const P = fingers[f].pts, d = V.norm(V.sub(P[i + 1], P[i - 1])); rows.push([P[i], d, fingers[f].r * g, i === 1 ? 1 : .75]); }
  const o = rig.J.handL, deep = (glove ? .00085 : .0006) * s;
  return disp(all, (x, y, z) => {
    let h = 0; for (const [p, d, r, a] of rows) { const px = x - p[0], py = y - p[1], pz = z - p[2], t = (px * d[0] + py * d[1] + pz * d[2]) / r; if (t > .95 || t < -.95 || px * px + py * py + pz * pz > r * r * 5) continue; const e = 1 - t * t / .9; h -= a * deep * max(0, e) * (.5 + .5 * cos(t * 9.4)); }
    if (glove) { const px = x - o[0], py = y - o[1], pz = z - o[2], u = (px * X[0] + py * X[1] + pz * X[2]) / s, v = (px * Z[0] + py * Z[1] + pz * Z[2]) / s, up = px * Y[0] + py * Y[1] + pz * Y[2]; if (up > 0 && u > .018 && u < .074) for (const l of [.0185, .0025, -.0135]) { const e = abs(v - l * (.55 + u * 5.2)) / .0022; if (e < 1) h -= .0011 * s * (1 - e * e) * ss(.018, .03, u) * (1 - ss(.062, .074, u)); } } // three points sewn into the back of a glove
    return h;
  }, .002 * s);
}
/** Fingers are nearly always closed around something: the flanks that meet a neighbour and the inside of the hand stay darker than the open bind pose would make them, so a fist still reads as fingers. */
const closed = (rig, next, bone) => {
  const { fingers, Y, Z } = rig.hand, F = ['in', 'mi', 'ri', 'pi'].map(f => fingers[f]);
  return (p, n, cur, s, i, m) => {
    next?.(p, n, cur, s, i, m); let b = 9, at = 0, k = 0; for (let q = 0; q < 4; q++) { const P = F[q].pts; for (let e = 0; e < 3; e++) { const A = P[e], B = P[e + 1], x = B[0] - A[0], y = B[1] - A[1], z = B[2] - A[2], t = clamp(((p[0] - A[0]) * x + (p[1] - A[1]) * y + (p[2] - A[2]) * z) / (x * x + y * y + z * z)), d = V.dist(p, [A[0] + x * t, A[1] + y * t, A[2] + z * t]) / F[q].r; if (d < b) { b = d; at = e + t; k = q; } } }
    if (b > 1.9) return; const z = V.dot(n, Z), y = V.dot(n, Y), side = (z > 0 ? k > 0 : k < 3) ? ss(.35, .95, abs(z)) : 0, inn = ss(.1, .9, -y), on = ss(.05, .5, at); s.ao *= (1 - side * on * (bone ? .35 : .62)) * (1 - inn * on * .4);
  };
};
/** One nail plate lying on the back of a fingertip: x across, y towards the tip. */
const nailPlate = (() => { const pos = [], nrm = [], idx = [], nx = 6, ny = 5; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1, v = j / ny * 2 - 1, w = v > .2 ? sqrt(max(0, 1 - ((v - .2) / .8) ** 2 * .55)) : 1 - .12 * ss(-.4, -1, v), x = u * w, rim = min(1, (1 - abs(u)) * 5, (1 - abs(v)) * 5); pos.push(x * .72, v * .95, -.42 * x * x - .10 * v * v + .07 * rim - .03); nrm.push(...V.norm([.84 * x + (rim < 1 ? u * .7 : 0), .2 * v + (rim < 1 ? v * .5 : 0), 1])); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); } return { pos, nrm, idx }; })();
/** Which side of the hand faces out: paints dark nails on skin hands. */
export const nails = (rig, col = lin('#0c0a0a')) => { const { H, fingers, Y } = rig.hand, N = Object.values(fingers).map(f => [V.mad(V.lerp(f.pts[2], f.pts[3], .62), Y, f.r * .8), f.r * .78]); return (p, n, cur, s) => { for (const [c, r] of N) { const d = V.dist(p, c); if (d < r && V.dot(n, Y) > .35) { s.c[0] = col[0]; s.c[1] = col[1]; s.c[2] = col[2]; s.r = .15; s.coat = 1; s.str = 0; } } }; };
export function hand(S, mt, o = {}) {
  const f = handShape(S.rig, o), skin = !o.style || o.style === 'skin'; S.part(f, mt, { name: 'hand', mirror: true, ...o, h: (o.h || .0042) * .9, paint: closed(S.rig, o.paint, o.style === 'bone') });
  if (skin && o.nail !== false) for (const { pts, r } of Object.values(S.rig.hand.fingers)) { const d = V.norm(V.sub(pts[3], pts[2])), q = r * (o.fat || 1), p = V.lerp(pts[2], pts[3], .60), Y = S.rig.hand.Y, s = project2(f, V.mad(p, Y, q * .8)); S.place(nailPlate, s.p, s.n, tint(mt, { r: .24, coat: .5, str: 0, sheen: 0, col: mt.col.map((c, i) => c * [.62, .50, .46][i]), ...o.nail }), { mirror: true, scale: q * .92, up: d, lift: q * .10 }); }
  return f;
}
/** Gauntlet cuff around the wrist, t0..t1 along the forearm, flaring to r1. */
export function cuff(S, mt0, { t0 = .55, t1 = 1.02, r0 = .05, r1 = .042, amp = .003, seed = 3, h, thick = .008 } = {}) { h ??= thick * .74; const mt = { ...mt0, dirt: 0 }, { J } = S.rig, a = V.lerp(J.foreL, J.handL, t0), b = V.lerp(J.foreL, J.handL, t1), ax = V.norm(V.sub(b, a)); let f = shell(cone(a, b, r0, r1), thick); f = I(.004, f, plane(b, ax)); f = I(.004, f, plane(a, V.mul(ax, -1))); f = disp(f, folds([{ c: V.lerp(a, b, .6), r: .12, amp, d: V.cross(ax, [0, 0, 1]), f: 40, s: seed }]), amp); f.b = [...V.lerp(a, b, .5), V.dist(a, b) / 2 + max(r0, r1) + .01]; S.part(f, mt, { name: 'cuff', h, mirror: true, paint: null }); return f; }

/** Boots on the left foot; mirrored. style: {h shaft height, r shaft radius, plat platform height, heel, toe bulk, point} */
export function boots(S, mt, o = {}) {
  const { J, prop } = S.rig, q = prop.foot, F = J.footL, { top = .34, r = .062, plat = .02, heel = .035, toe = .05, point = 0, flare = 0, sole = M.sole, wrinkles = .004, ow = 1, strap = 0, strapMat = M.brass, laces = 0 } = o;
  const x = F[0], ank = [x, F[1] + .005, F[2]], K = V.lerp(F, J.shinL, (top - .1) / (J.shinL[1] - F[1])), tz = .195 * q + point * .05, w = ow;
  const ball = [x + .012, .042 + plat, .115 * q], tip = [x + .010 - point * .006, .034 + plat, tz - .045];
  const hr = min(r * .84, .034 + r * .36); let f = SU(.035, cone(V.add(ank, [0, .030, .004]), K, hr, r + flare), ellipsoid([x, .058 + plat, F[2] - .018], [.042 * w, .060, .050]), cone([x + .002, .075 + plat, .02], ball, .050 * w, .046 * w), squash(cone(ball, tip, .049 * w, toe * w * (1 - point * .45)), ball, [0, 1, 0], .8), point && ellipsoid([x + .006, .026 + plat, tz - .005], [.022, .017, .055]));
  f = I(.004, f, plane([0, plat + .006, 0], [0, -1, 0])); f = I(.006, f, plane([0, K[1], 0], [0, 1, 0]));
  f = disp(f, folds([{ c: [x, .115, .02], r: .11, amp: wrinkles, d: [1, .25, 0], f: 34, s: 2 }, { c: [x, K[1] * .62, 0], r: .13, amp: wrinkles * 1.3, d: [1, -.3, .2], f: 22, s: 8 }, { c: ball, r: .06, amp: wrinkles * .7, d: [1, 0, 0], f: 42, s: 5 }]), wrinkles * 1.5);
  const bx = [x - .09, plat * .5, -.13, x + .10, K[1] + .02, tz + .05]; S.part(f, mt, { name: 'boot', h: .0085, box: bx, mirror: true });
  { const t = .100 + plat, zb = -.3, q = .3; for (const l of [[[x - q, plat + .02, .045], [x - q, t * .62, .02], [x - .06, t, -.10], [x, t + .010, zb], [x + .06, t, -.10], [x + q, t * .62, .02], [x + q, plat + .02, .045]], [[x, t + .012, zb], [x, (t + K[1]) / 2, zb], [x, K[1] - .012, zb]]]) S.cord(f, l, .0015, tint(M.rope, { hex: '#5a4c3c' }), { mirror: true, sub: 9, sides: 5 }); }
  const pts = [[x, F[2] - .030, .047 * w], [x + .004, .05, .042 * w], [x + .012, ball[2], .053 * w], [x + .010 - point * .006, tz - .045, (toe + .004) * w * (1 - point * .5)]]; if (point) pts.push([x + .006, tz + .02, .014]);
  S.part(U(slab(pts, max(0, plat - .004), plat + .012, .003), plat > .012 && slab(pts.slice(1), 0, plat, .004), slab([[x, F[2] - .034, .046 * w], [x + .001, F[2] - .002, .045 * w]], 0, plat + .004, .003)), sole, { name: 'sole', h: .0085, mirror: true });
  S.cord(f, [[x + .056 * w, plat + .016, .02], [x + .066 * w, plat + .016, .11 * q], [x + .01, plat + .016, tz + .05], [x - .05 * w, plat + .016, .11 * q], [x - .05 * w, plat + .016, .02]], .0016, tint(M.rope, { hex: '#6d6254' }), { mirror: true, sub: 10, sides: 5 });
  for (let i = 0; i < strap; i++) { const y = .125 + i * (K[1] - .19) / max(1, strap - .5), c = [x, y, F[2] + (y < .16 ? .02 : .004)], ring = [...Array(12)].map((_, k) => { const a = k / 12 * PI * 2; return V.add(c, [cos(a) * .1, (sin(a) > 0 ? -.012 : .006) * (y < .16 ? 1 : 0), sin(a) * .1]); }); S.strap(f, ring, .02, .0045, tint(mt, { r: mt.r * .9 }), { closed: true, mirror: true, sub: 4 }); S.stamp(f, V.add(c, [.09, 0, .035]), buckle(.026, .028, .0035), strapMat, { mirror: true, lift: .003, roll: 0 }); }
  if (laces) for (let i = 0; i < laces; i++) { const y = .118 + plat + i * .023, z = .1; for (const s of [1, -1]) { const a = project2(f, [x + .016 * s, y, z]), b = project2(f, [x - .014 * s, y + .02, z]); S.mesh(tubeMesh(curve([V.mad(a.p, a.n, .001), V.mad(V.lerp(a.p, b.p, .5), a.n, .004), V.mad(b.p, b.n, .001)], 4), .0022, 5), tint(M.rope, { hex: o.laceHex || '#b8b0a2' }), { mirror: true }); S.stamp(f, [x + .019 * s, y, z], lathe([[.0044, 0], [.0042, .0012], [.0024, .0016], [.0018, .0006]], 8), strapMat, { mirror: true }); } }
  return f;
}
import { project as project2 } from '../build/mesher.js';

export function trousers(S, mt, o = {}) {
  const { J } = S.rig, { amp = .008, tuck = .3, ...q } = o, K = J.shinL, A = J.thighL, F = J.footL, endT = clamp((K[1] - tuck) / (K[1] - F[1]));
  const leg = legShape(S.rig, { ...q, end: endT });
  let f = SU(.06, symX(leg), ellipsoid([0, J.hips[1] - .02, -.004], [(q.hipW || .138), .095, q.hipD || .098]));
  const L = [];
  for (const [i, s] of [1, -1].entries()) L.push({ c: [K[0] * s, K[1] - .01, 0], r: .15, amp: amp * 1.2, ax: [0, 1, .1], f: 26, s: 1 + i, sl: .3 }, { c: [K[0] * s, mix(K[1], F[1], endT) + .05, 0], r: .17, amp: amp * 1.5, ax: [0, 1, 0], f: 24, s: 7 + i, sl: .4 * s }, { c: [A[0] * s, A[1] - .05, .07], r: .18, amp: amp * 1.3, d: [1, .6 * s, 0], f: 17, s: 5 + i }, { c: [A[0] * s, A[1] - .2, 0], r: .22, amp, d: [.3 * s, 1, .1], f: 12, s: 9 + i });
  f = disp(f, folds(L), amp * 1.6); const y = mix(K[1], F[1], endT);
  f = I(.005, f, plane([0, y, 0], [0, -1, 0])); f = I(.005, f, plane([0, J.hips[1] + (q.rise || .06), 0], [0, 1, 0]));
  S.part(f, mt, { name: 'trousers', h: .0125, box: [-A[0] - .13, y - .01, -.17, A[0] + .13, J.hips[1] + .08, .17], ...o }); 
  if (o.seam !== false) S.cord(f, [[A[0] + .1, A[1], 0], [A[0] + .1, A[1] - .2, 0], [K[0] + .08, K[1], 0], [K[0] + .08, y + .02, 0]], .0014, tint(mt, { str: 0 }), { mirror: true, sub: 10, sides: 5 });
  return f;
}
/** Cut a garment at the waist without touching the sleeves that hang past it. */
export const waistCut = (f, y, half = .27, k = .005) => cut(k, f, box([0, y - .5, 0], [half, .5, .4], .002));
/** First surface point seen from the front (or back) at x,y: use for faces, where nearest-point projection drifts. */
export function hit(f, x, y, from = .4, dir = -1) { let z = from; for (let i = 0; i < 90; i++) { const d = f(x, y, z); if (d < .0004) break; z += dir * max(d * .8, .0004); if (abs(z) > abs(from) + .05) return project2(f, [x, y, .06], 14); } return project2(f, [x, y, z], 3); }
/** Radius of a body cross-section at height y as a function of the angle (radians from the front). */
export function girth(f, y, cz = 0, n = 48, add = 0) { const R = []; for (let i = 0; i < n; i++) { const a = i / n * PI * 2, c = sin(a), d = cos(a); let r = .26; for (let k = 0; k < 40; k++) { const q = f(c * r, y, cz + d * r); if (q < .0006) break; r -= max(q * .7, .0005); if (r < .02) break; } R.push(r + add); } return a => { const x = ((a / (PI * 2)) % 1 + 1) % 1 * n, i = floor(x), t = x - i; return mix(R[i % n], R[(i + 1) % n], t); }; }
/** Belt around the torso at height y. Returns the laid loop. */
export function belt(S, f, y, w, t, mt, { tilt = 0, dz = 0, bk = [.05, .055], bkMat = M.brass, bkAt = 0, holes = 5, off = 0, sag = 0, w: wfn, around } = {}) {
  const gr = around || girth(f, y), loop = [...Array(20)].map((_, i) => { const a = i / 20 * PI * 2, R = gr(a) + .006; return [sin(a) * R, y + sin(a) * tilt - (1 - cos(a - PI)) * .5 * dz + cos(a) * sag, cos(a) * R]; });
  const L = S.strap(f, loop, w, t, mt, { closed: true, sub: 4, lift: t * .5 + off, w: wfn });
  const at = (deg) => { let b = L[0], m = 9; for (const q of L) { const a = Math.atan2(q.p[0], q.p[2]) / RAD, d = abs(((a - deg + 540) % 360) - 180); if (d < m) { m = d; b = q; } } return b; };
  if (bk) { const q = at(bkAt); S.place(buckle(...bk, .0045), V.mad(q.p, q.n, t * .5 + .001), q.n, bkMat, { w: wfn }); for (let i = 1; i <= holes; i++) { const h = at(bkAt - 7 - i * 6); S.place(lathe([[.0038, -.001], [.0036, .0008], [.0022, .001], [.0012, .0004]], 8), V.mad(h.p, h.n, t * .5), h.n, bkMat, { w: wfn }); } }
  return Object.assign(L, { at });
}
/**
 * Coat skirt: a pleated sheet on a ring of simulated chains hanging from the hips.
 * a0/a1 opening edges in degrees from the front (+ = character left), hem(u) → height of the hem.
 */
/** The cloth an outer skirt lies on: the nearest chain of an earlier ring within 20 degrees, and how far this point is outside it. Layers keep that distance from the legs and swing alike, so the lower one never comes through. */
const below = (chains, name, p, th, cz) => { let best = null, near = .35; for (const c of chains) if (c.ring && c.legs && c.ring !== name) { const q = c.pts[1], d = Math.abs(Math.atan2(Math.sin(Math.atan2(q[0], q[2] - cz) - th), Math.cos(Math.atan2(q[0], q[2] - cz) - th))); if (d < near) { near = d; best = { rad: c.rad, gap: Math.hypot(p[0], p[2] - cz) - Math.hypot(q[0], q[2] - cz) }; } } return best; };
export function coatSkirt(S, mt, o) {
  const { J } = S.rig, { name = 'skirt', y0 = J.hips[1] + .05, top = [.15, .115], hemR = [.33, .32], hem = .32, a0 = 16, a1 = 344, K = 11, M: seg = 5, waist, nui = 64, nvi = 16, edge, pipe, fine = .004, bend = .12, steps = 110, wind, collider, seed = 1, hide = mt.layer === 1 || mt.layer === 10, stiff = hide ? .1 : .07, damp = hide ? .915 : .942, thick = .006, tatter = 0, back, closed = false, rad = .036, grav = 1, trim, nu = 116, nv = 28, attach = 'hips', cz = -.004, bow = .9, paint } = o;
  const hy = typeof hem === 'function' ? hem : () => hem, ang = u => mix(a0, a1, u) * RAD;
  const flat = (u, v) => { const a = ang(u), y1 = hy(u), e = Math.pow(v, bow), A = mix(waist ? waist(a) : top[0], hemR[0], e), B = mix(waist ? waist(a) : top[1], hemR[1], e); return [sin(a) * A, mix(y0, y1, v), cz + cos(a) * B]; };
  const cloth = drape({ nu: closed ? nui + 8 : nui, nv: nvi, init: flat, pin: (u, v) => v < .001, body: collider || U(symX(legShape(S.rig, { thigh: .092, knee: .07, calf: .075, ankle: .07 })), ellipsoid([0, J.hips[1] - .02, -.004], [.15, .11, .115])), gap: .012, closedU: closed, bend: bend, steps, wind });
  const tat = (u, v) => tatter && v > .72 ? tatter * (noise(u * 38, 0, seed + 9) + .6 * noise(u * 90, 1, seed)) * ss(.72, 1, v) : 0;
  const base = cloth, pos = (u, v) => { const p = cloth(u, v), k = fine * ss(.05, .5, v); if (k) { const q = k * noise(u * 34, v * 3 + 5, seed); p[0] += sin(ang(u)) * q; p[2] += cos(ang(u)) * q; } p[1] += tat(u, v); return p; };
  const cs = []; for (let k = 0; k < K; k++) { const u = closed ? k / K : k / (K - 1), pts = []; for (let i = 0; i <= seg; i++) pts.push(base(u, i / seg)); const th = Math.atan2(pts[1][0], pts[1][2] - cz), under = below(S.chains, name, pts[1], th, cz); cs.push(S.chain(`${name}${k}`, attach, pts, { stiff: stiff * (1 + .18 * Math.cos(th * 3)), damp, rad: under ? under.rad + Math.min(.035, Math.max(.014, under.gap)) : rad, grav, ring: name, order: k, closed, legs: true, drag: o.drag })); }
  const h = JI[attach];
  const w = (u, v, out) => { out.fill(0); const q = closed ? u * K : u * (K - 1), k = min(Math.floor(q), closed ? K - 1 : K - 2), f = q - k, A = cs[k], B = cs[(k + 1) % K], m = clamp(v) * seg - .5, i = Math.floor(m), t = ss(0, 1, m - i), i0 = clamp(i, 0, seg - 1), i1 = clamp(i + 1, 0, seg - 1); out[0] = A.bone + i0; out[1] = (1 - f) * (1 - t); out[2] = A.bone + i1; out[3] = (1 - f) * t; out[4] = B.bone + i0; out[5] = f * (1 - t); out[6] = B.bone + i1; out[7] = f * t; };
  S.sheet(pos, nu, nv, mt, { thick, w, back, pipe, closedU: closed, paint: edge ? hemPaint(edge, paint) : paint, trim }); return { pos, w, cs, ang };
}
/**
 * Mantle, capelet or poncho: an open or closed ring of cloth dropped over the body and draped.
 * r0 neck radius, r1 outer radius, y start height, body collider. shape(u) scales the outer radius (points, scallops).
 */
export function mantle(S, mt, { r0 = .08, r1 = .34, y, cz = -.02, body, a0 = 0, a1 = 360, shape = () => 1, squashZ = .92, rise = .05, gap = .009, nu = 64, nv = 16, mu = 104, mv = 16, steps = 120, thick = .006, back, paint, w, bend = .1, pinV = .03, wind, fine = .003, seed = 1, edge, pipe } = {}) {
  const closed = a1 - a0 >= 360, ang = u => mix(a0, a1, u) * RAD;
  const cloth = drape({ nu, nv, closedU: closed, body, gap, bend, steps, wind, init: (u, v) => { const a = ang(u), r = mix(r0, r1 * shape(u), v); return [sin(a) * r, y + rise * v * (1 - v) * 2, cz + cos(a) * r * squashZ]; }, pin: (u, v) => v < pinV });
  const pos = (u, v) => { const p = cloth(u, v); if (fine) { const q = fine * ss(.1, .6, v) * noise(u * 40, v * 5, seed); p[1] += q; p[0] += q * sin(ang(u)); p[2] += q * cos(ang(u)); } return p; };
  for (let i = 0; i < 90; i++) for (let j = 2; j <= 16; j++) S.over.push(V.add(pos(i / 90, j / 16), [0, 0, 0]));
  S.sheet(pos, mu, mv, mt, { thick, back, pipe, closedU: closed, paint: edge ? hemPaint(edge, paint) : paint, w }); return pos;
}
/** Worn or piped border on a sheet. edge: {col, w (v units), wu (u units), r} */
const hemPaint = (e, next) => (p, n, c, s, u, v, side) => { next?.(p, n, c, s, u, v, side); const t = max(ss(1 - e.w, 1 - e.w * .55, v), e.wu ? max(ss(1 - e.wu, 1 - e.wu * .5, u), ss(e.wu, e.wu * .5, u)) : 0) * (e.amt ?? 1); if (t > 0) { for (let k = 0; k < 3; k++) s.c[k] = mix(s.c[k], e.col[k], t); s.r = mix(s.r, e.r ?? s.r, t); s.m = mix(s.m, e.m ?? s.m, t); } };
/** Sleeve and waist creases for an upper-body garment on both arms. */
export function bodyFolds({ J, hand }, { amp = .009, elbow = 1, wristStack = 1, chest = 1, waist = 1, seed = 0, f = 26 } = {}) {
  const E = J.foreL, W = J.handL, L = [];
  for (const s of [1, -1]) { const m = (p) => [p[0] * s, p[1], p[2]], ax = m(hand.X); L.push({ c: m(E), r: .14, amp: amp * 1.5 * elbow, ax, f, s: seed + 1 + s, sl: .35 }, { c: m(V.lerp(E, W, .72)), r: .13, amp: amp * 1.25 * wristStack, ax, f: f * 1.1, s: seed + 4 + s, sl: -.3 }, { c: m(V.add(V.lerp(J.armL, E, .3), [0, 0, .02])), r: .15, amp: amp * 1.1, d: m([.35, -.9, .2]), f: 15, s: seed + 7 + s }, { c: m([.11, J.armL[1] - .09, .06]), r: .17, amp: amp * 1.2 * chest, d: m([.8, .6, 0]), f: 15, s: seed + 10 + s }, { c: m([.12, J.armL[1] - .10, -.08]), r: .17, amp: amp * 1.1 * chest, d: m([.75, .65, 0]), f: 15, s: seed + 13 + s }); }
  if (waist) L.push({ c: [0, J.spine1[1] + .02, 0], r: .23, amp: amp * waist, ax: [0, 1, 0], f: 24, s: seed + 20, sl: .15, ar: 14 }); return L;
}
/** Sculpted lock of hair along points [x,y,z,r], grooved, tapering; weights follow a chain or a joint. */
export function lock(S, pts, mt, { flat = .55, chain, w, ridges = 7, amt = .22, sides = 12, sub = 5, normal = [0, 0, 1], t0 = 0, t1 = 1, blend = 0, paint } = {}) {
  const P = curve(pts, sub), R = P.map(p => p[3]), T = tubeMesh(P.map(p => p.slice(0, 3)), t => { const q = t * (R.length - 1), i = Math.floor(q); return mix(R[i], R[min(i + 1, R.length - 1)], q - i); }, sides, { section: [1, flat], normals: P.map(() => normal), ridges, ridgeAmt: amt });
  S.mesh(T, mt, { w: chain ? (x, y, z, out, i) => { out.fill(0); const t = mix(t0, t1, T.ts[i]); Sculpt.along(chain, t, out); if (blend && t < blend) { const f = t / blend; out[1] *= f; out[3] *= f; out[4] = chain.attach; out[5] = 1 - f; } } : w, paint: (p, n, c, s, i) => { s.c[0] *= .55 + .6 * T.ts[i]; s.c[1] *= .55 + .6 * T.ts[i]; s.c[2] *= .55 + .6 * T.ts[i]; paint?.(p, n, c, s, i); } });
}
/** Chain links along points (rigid per link, on a sim chain or by position). */
export function links(S, pts, r, mt, { sub = 10, w, chain, wire = .28 } = {}) {
  const P = curve(pts, sub), len = r * 2.9; let acc = len, k = 0, tot = 0, run = 0; for (let i = 1; i < P.length; i++) tot += V.dist(P[i - 1], P[i]);
  for (let i = 1; i < P.length; i++) { const d = V.dist(P[i - 1], P[i]); acc += d; run += d; if (acc < len) continue; acc = 0; const T = V.norm(V.sub(P[i], P[i - 1])), side = V.norm(V.cross(T, [.3, .2, 1])), up = V.cross(side, T), N = k++ & 1 ? side : up, Q = V.cross(N, T), loop = [...Array(12)].map((_, j) => { const a = j / 12 * PI * 2; return V.add(P[i].slice(0, 3), V.add(V.mul(T, cos(a) * r * 1.75), V.mul(Q, sin(a) * r))); }), t = run / tot; S.mesh(tubeMesh(loop, r * wire, 5, { closed: true, normals: loop.map(() => N) }), mt, { w: chain ? (x, y, z, o) => { o.fill(0); Sculpt.along(chain, t, o); } : w }); }
}
export { drape, project2, ringCrease, V, U, SU, cut, cone, sphere, ellipsoid, box, cyl, torus, tube, disp, symX, squash, crease, noise, fbm, ss, mix, clamp, rot, curve, plane, I, shell, grow, lathe, dome, spike, plate, roundRect, buckle, tubeMesh, merge, moved, ngon, M, tint, lin, JI, RAD, Sculpt };
