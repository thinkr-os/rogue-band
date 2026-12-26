// Runtime skeleton: flat arrays, FK in bind axes, analytic limb and finger IK, verlet chains, skin matrices.
import * as THREE from 'three/webgpu';
import { JOINTS, JI, PARENT } from '../build/rig.js';
import { qmul, qrot, qconj, qaxis, qfrom, qpair, qslerp, qid, qset, qcp, vset, vcp, vadd, vsub, vmad, vnorm, vlen, vdot, vcross, vlerp } from './quat.js';
const { sqrt, max, min, abs, cos, sin, atan2, PI } = Math, N = JOINTS.length;
const cl = (x, a, b) => x < a ? a : x > b ? b : x;

/** Skeleton whose matrices are written by us. Staged so last frame's matrices survive for motion vectors. */
export class RigSkeleton extends THREE.Skeleton {
  constructor(n) { const I = new THREE.Matrix4(); super(Array.from({ length: n }, () => ({ matrixWorld: I })), Array.from({ length: n }, () => I)); this.next = new Float32Array(n * 16); for (let i = 0; i < n; i++) this.next[i * 16] = this.next[i * 16 + 5] = this.next[i * 16 + 10] = this.next[i * 16 + 15] = 1; this.boneMatrices.set(this.next); }
  update() { this.boneMatrices.set(this.next); if (this.boneTexture) this.boneTexture.needsUpdate = true; }
}
const FINGERS = ['th', 'in', 'mi', 'ri', 'pi'];
export class Body {
  constructor(data) {
    const { J, prop, hand } = data.rig; this.data = data; this.prop = prop; this.J = J; this.n = data.bones; this.skel = new RigSkeleton(data.bones);
    this.b = JOINTS.map(n => J[n]); this.off = JOINTS.map((n, i) => PARENT[i] < 0 ? J[n].slice() : J[n].map((v, k) => v - J[JOINTS[PARENT[i]]][k]));
    this.l = JOINTS.map(qid); this.w = JOINTS.map(qid); this.p = JOINTS.map(n => J[n].slice());
    const d = (a, b) => vnorm([0, 0, 0], vsub([0, 0, 0], J[b], J[a])), L = (a, b) => vlen(vsub([0, 0, 0], J[b], J[a]));
    this.limb = {}; for (const s of 'LR') {
      const m = s === 'L' ? 1 : -1; this.limb['arm' + s] = { a: JI['arm' + s], b: JI['fore' + s], c: JI['hand' + s], la: L('arm' + s, 'fore' + s), lb: L('fore' + s, 'hand' + s), da: d('arm' + s, 'fore' + s), db: d('fore' + s, 'hand' + s), pole: [0, 0, -1] };
      this.limb['leg' + s] = { a: JI['thigh' + s], b: JI['shin' + s], c: JI['foot' + s], la: L('thigh' + s, 'shin' + s), lb: L('shin' + s, 'foot' + s), da: d('thigh' + s, 'shin' + s), db: d('shin' + s, 'foot' + s), pole: [0, 0, 1] };
      const mx = v => [v[0] * m, v[1], v[2]], H = { X: mx(hand.X), Y: mx(hand.Y), Z: mx(hand.Z), f: {} }; for (const f of FINGERS) {
        const P = [1, 2, 3].map(i => J[f + i + s]), e = mx(hand.fingers[f].pts[3]), sc = data.handScale || 1, dir = vnorm([0, 0, 0], vsub([0, 0, 0], P[1], P[0])), l3 = vlen(vsub([0, 0, 0], hand.fingers[f].pts[3], hand.fingers[f].pts[2])) * sc, len = [vlen(vsub([0, 0, 0], P[1], P[0])), vlen(vsub([0, 0, 0], P[2], P[1])), l3];
        const palm = vsub([0, 0, 0], [0, 0, 0], H.Y), ax = vnorm([0, 0, 0], vcross([0, 0, 0], dir, palm)), inn = vnorm([0, 0, 0], vcross([0, 0, 0], ax, dir)), tab = []; for (let i = 0; i <= 24; i++) { const c = i / 24 * 1.9, x = len[0] + len[1] * cos(c) + len[2] * cos(c * 1.62), y = len[1] * sin(c) + len[2] * sin(c * 1.62); tab.push([c, sqrt(x * x + y * y), atan2(y, x)]); }
        H.f[f] = { j: [1, 2, 3].map(i => JI[f + i + s]), dir, ax, inn, side: vcross([0, 0, 0], ax, [0, 0, 0]), len, tab };
      } this['hand' + s] = H;
    }
    const legR = prop.leg * .085 * max(1, prop.hip / .092); this.legR = legR; this.chains = data.chains.map(c => new Chain(c, this)); this.rings = {}; for (const c of this.chains) if (c.o.ring) (this.rings[c.o.ring] ??= []).push(c);
    for (const r of Object.values(this.rings)) { r.sort((a, b) => a.o.order - b.o.order); const n = r.length, cs = r[0].o.closed; r.links = []; for (let i = 0; i < (cs ? n : n - 1); i++) { const a = r[i], b = r[(i + 1) % n], R = a.o.pts.map((p, k) => vlen(vsub([0, 0, 0], p, b.o.pts[k]))); r.links.push([a, b, R]); } }
    this.robe = this.chains.some(c => c.o.legs && c.o.pts.at(-1)[1] < .2); this.caps = []; this.ground = 0; const P = this.p, r = legR, W = prop.shoulder; // capsules the cloth slides on: they hold the live joint positions, so nothing is built per frame
    for (const q of 'LR') this.caps.push([P[JI['thigh' + q]], P[JI['shin' + q]], r * 1.20, r * 1.20], [P[JI['shin' + q]], P[JI['foot' + q]], r * 1.20, this.robe ? r * 1.42 : r * 1.08]); this.torso = [[P[JI.hips], P[JI.chest], W * .66, W * .72], [P[JI.chest], P[JI.neck], W * .62, .075], [P[JI.armL], P[JI.armR], .085, .085], [P[JI.neck], P[JI.head], .07, .10]]; this.ringList = Object.values(this.rings);
    this.t = [0, 0, 0]; this.fkFrom(0);
  }
  /** World matrices of joint i from its parent. */
  fk(i) { const p = PARENT[i]; if (p < 0) { qmul(this.w[i], ID, this.l[i]); return; } qmul(this.w[i], this.w[p], this.l[i]); qrot(T0, this.w[p], this.off[i]); vadd(this.p[i], this.p[p], T0); }
  fkFrom(i0, i1 = N) { for (let i = i0; i < i1; i++) this.fk(i); }
  /** Set the world orientation of joint i (parent must be final) and refresh it. */
  setWorld(i, q) { const p = PARENT[i]; if (p < 0) { qcp(this.l[i], q); } else { qconj(Q0, this.w[p]); qmul(this.l[i], Q0, q); } this.fk(i); }
  /** World point from a bind-space point rigid to joint i. */
  point(o, i, b) { vsub(T0, b, this.b[i]); qrot(o, this.w[i], T0); return vadd(o, o, this.p[i]); }
  /** Two-bone IK with a pole direction. Returns how stretched the limb is (1 = straight). */
  ik(name, target, pole, soft = .985) {
    const L = this.limb[name], { a, b, c, la, lb } = L, S = this.p[a]; vsub(D0, target, S); let d = vlen(D0); const mx = (la + lb) * soft, raw = d; if (d > mx) d = mx; d = max(d, abs(la - lb) + .02); vnorm(D0, D0);
    const x = (la * la - lb * lb + d * d) / (2 * d), h = sqrt(max(0, la * la - x * x)), k = vdot(pole, D0); vmad(P0, pole, D0, -k); vnorm(P0, P0);
    vset(M0, S[0] + D0[0] * x + P0[0] * h, S[1] + D0[1] * x + P0[1] * h, S[2] + D0[2] * x + P0[2] * h); vset(E0, S[0] + D0[0] * d, S[1] + D0[1] * d, S[2] + D0[2] * d);
    vsub(U0, M0, S); qpair(Q1, L.da, L.pole, U0, h > .004 ? P0 : pole); this.setWorld(a, Q1); vsub(U0, E0, M0); qpair(Q1, L.db, L.pole, U0, P0); this.setWorld(b, Q1);
    if (name[0] === 'l') this.fk(c); else { qset(this.l[b + 1], 0, 0, 0, 1); this.fk(b + 1); this.fk(c); } return raw / (la + lb);
  }
  /** Hand orientation: X = towards the fingers, Y = back of the hand, both world. Half the wrist twist goes to the forearm. */
  aimHand(s, X, Y) { const H = this['hand' + s], h = JI['hand' + s], tw = h - 1, f = tw - 1; qpair(Q2, H.X, H.Y, X, Y); const lf = this.limb['arm' + s]; qrot(U0, this.w[f], lf.db); qconj(Q0, this.w[f]); qmul(Q1, Q2, Q0); const d = Q1[0] * U0[0] + Q1[1] * U0[1] + Q1[2] * U0[2], a = 2 * atan2(d, Q1[3]), t = a > PI ? a - 2 * PI : a < -PI ? a + 2 * PI : a; qaxis(Q0, U0[0], U0[1], U0[2], cl(t, -2.4, 2.4) * .55); qmul(Q1, Q0, this.w[f]); this.setWorld(tw, Q1); this.setWorld(h, Q2); }
  /** Finger curl 0..1 and spread in radians. */
  curl(s, f, c, spread = 0, first = c) { const F = this['hand' + s].f[f], H = this['hand' + s], th = f === 'th'; qaxis(Q0, F.ax[0], F.ax[1], F.ax[2], first * (th ? .5 : 1.45)); if (spread) { qaxis(Q1, H.Y[0], H.Y[1], H.Y[2], (s === 'L' ? 1 : -1) * spread); qmul(Q2, Q1, Q0); qcp(this.l[F.j[0]], Q2); } else qcp(this.l[F.j[0]], Q0); qaxis(this.l[F.j[1]], F.ax[0], F.ax[1], F.ax[2], c * (th ? .75 : 1.65)); qaxis(this.l[F.j[2]], F.ax[0], F.ax[1], F.ax[2], c * (th ? .9 : 1.05)); }
  /** Put a fingertip on a world point (exact when in reach). w blends from the current curl pose. */
  touch(s, f, tip, w = 1) {
    const F = this['hand' + s].f[f], h = JI['hand' + s], [a, b, c] = F.j; qconj(Q0, this.w[h]); this.fk(a); vsub(T1, tip, this.p[a]); qrot(T1, Q0, T1);
    const lat = vdot(T1, F.ax), x = vdot(T1, F.dir), y = vdot(T1, F.inn), r = vlen(T1), tab = F.tab; let i = 0; while (i < 23 && tab[i + 1][1] > r) i++; const u = cl((tab[i][1] - r) / (tab[i][1] - tab[i + 1][1] || 1), 0, 1), cr = tab[i][0] + (tab[i + 1][0] - tab[i][0]) * u, th = tab[i][2] + (tab[i + 1][2] - tab[i][2]) * u;
    qaxis(Q1, F.ax[0], F.ax[1], F.ax[2], cl(atan2(y, x) - th, -.7, 1.75)); qaxis(Q2, F.inn[0], F.inn[1], F.inn[2], -cl(atan2(lat, sqrt(x * x + y * y)), -.42, .42)); qmul(Q3, Q2, Q1); qslerp(this.l[a], this.l[a], Q3, w); qaxis(Q1, F.ax[0], F.ax[1], F.ax[2], cr); qslerp(this.l[b], this.l[b], Q1, w); qaxis(Q1, F.ax[0], F.ax[1], F.ax[2], cr * .62); qslerp(this.l[c], this.l[c], Q1, w); this.fk(a); this.fk(b); this.fk(c);
  }
  hands() { const a = JI.th1L, b = JI.th1R; for (let i = a; i < a + 15; i++) this.fk(i); for (let i = b; i < b + 15; i++) this.fk(i); }
  simulate(dt, time, wind = 0) {
    this.debt = (this.debt || 0) + dt; if (!this.chains.length || this.debt < .003) return; const h = min(this.debt, 1 / 24), n = max(1, Math.ceil(h * 75)), s = h / n; this.debt = 0; this.pace = cl(s / (this.last || s), .4, 2.5); this.last = s;
    for (const c of this.chains) c.begin(this);
    for (let k = 0; k < n; k++) { for (const c of this.chains) c.step(s, (k + 1) / n, time, wind, this); this.pace = 1; for (const g of this.ringList) for (const L of g.links) for (let i = 1, a = L[0], b = L[1], R = L[2]; i < R.length; i++) { const x = a.x[i], y = b.x[i], dx = y[0] - x[0], dy = y[1] - x[1], dz = y[2] - x[2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, hi = R[i] * 1.22, lo = R[i] * .55; const f = l > hi ? (l - hi) / l * .42 : l < lo ? (l - lo) / l * .3 : 0; if (f) { x[0] += dx * f; x[1] += dy * f; x[2] += dz * f; y[0] -= dx * f; y[1] -= dy * f; y[2] -= dz * f; } } }
    for (const c of this.chains) c.pose(this);
  }
  /** Snap chains to rest (teleports, first frame). */
  settle() { for (const c of this.chains) c.reset(this); }
  write() {
    const m = this.skel.next;
    for (let i = 0; i < N; i++) put(m, i, this.w[i], this.p[i], this.b[i]); for (const c of this.chains) for (let k = 0; k < c.q.length; k++) put(m, c.o.bone + k, c.q[k], c.x[k], c.o.pts[k]);
  }
}
const ID = [0, 0, 0, 1], T0 = [0, 0, 0], T1 = [0, 0, 0], T2 = [0, 0, 0], D0 = [0, 0, 0], P0 = [0, 0, 0], M0 = [0, 0, 0], E0 = [0, 0, 0], U0 = [0, 0, 0], Q0 = qid(), Q1 = qid(), Q2 = qid(), Q3 = qid(), TL = JI.thighL, TR = JI.thighR, HIPS = JI.hips;

/** Joint i: T(p) R(q) T(-b) into the matrix array. */
function put(m, i, q, p, b) { const o = i * 16, x = q[0], y = q[1], z = q[2], w = q[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2, a = 1 - yy - zz, d = xy - wz, e = xz + wy, f = xy + wz, g = 1 - xx - zz, h = yz - wx, j = xz - wy, k = yz + wx, l = 1 - xx - yy; m[o] = a; m[o + 1] = f; m[o + 2] = j; m[o + 3] = 0; m[o + 4] = d; m[o + 5] = g; m[o + 6] = k; m[o + 7] = 0; m[o + 8] = e; m[o + 9] = h; m[o + 10] = l; m[o + 11] = 0; m[o + 12] = p[0] - a * b[0] - d * b[1] - e * b[2]; m[o + 13] = p[1] - f * b[0] - g * b[1] - h * b[2]; m[o + 14] = p[2] - j * b[0] - k * b[1] - l * b[2]; m[o + 15] = 1; }

class Chain {
  constructor(o, body) { this.o = o; const n = o.pts.length; this.x = o.pts.map(p => p.slice()); this.v = o.pts.map(p => p.slice()); this.rest = o.pts.map(p => p.slice()); this.old = o.pts.map(p => p.slice()); this.len = []; this.dir = []; for (let i = 0; i + 1 < n; i++) { const d = vsub([0, 0, 0], o.pts[i + 1], o.pts[i]); this.len.push(vlen(d)); this.dir.push(vnorm([0, 0, 0], d)); } this.q = this.len.map(qid); this.live = false; this.seed = o.bone * 1.7; }
  reset(b) { this.o.pts.forEach((p, i) => { this.target(this.rest[i], b, i); vcp(this.x[i], this.rest[i]); vcp(this.v[i], this.rest[i]); vcp(this.old[i], this.rest[i]); }); this.live = true; this.pose(b); }
  target(o, b, i) { const { attach, pts, legs } = this.o; b.point(o, attach, pts[i]); if (legs && i) { const x = pts[i][0], L = cl(x * 5 + .5, 0, 1), k = min(1, i / (pts.length - 1) * 1.6) * .72; b.point(T1, TL, pts[i]); b.point(T2, TR, pts[i]); vlerp(T1, T2, T1, L); vlerp(o, o, T1, k); } return o; }
  begin(b) { if (!this.live) this.reset(b); for (let i = 0; i < this.x.length; i++) { vcp(this.old[i], this.rest[i]); this.target(this.rest[i], b, i); } }
  step(dt, f, time, wind, b) {
    const { o, x, v, rest, len } = this, n = x.length, k60 = dt * 60;
    const damp = Math.pow(o.damp, k60) * b.pace,  g = -9.8 * o.grav * dt * dt, W = (wind + (o.wind || 0) * .6) * dt * dt, last = o.pinEnd ? n - 1 : n; vlerp(x[0], this.old[0], rest[0], f); vcp(v[0], x[0]);
    if (o.pinEnd) { vlerp(x[n - 1], this.old[n - 1], rest[n - 1], f); }
    for (let i = 1; i < last; i++) { const p = x[i], q = v[i], t = i / (n - 1), s = 1 - Math.pow(1 - o.stiff * (1 - .55 * t), k60); for (let k = 0; k < 3; k++) { const a = p[k], d = (a - q[k]) * damp; q[k] = a; p[k] = a + cl(d, -.09, .09); } p[1] += g; if (W) { const a = time * 1.7 + this.seed + i * .5; p[0] += W * sin(a) * 1.6; p[2] += W * (cos(a * .73) - .7); } p[0] += (rest[i][0] - p[0]) * s; p[1] += (rest[i][1] - p[1]) * s; p[2] += (rest[i][2] - p[2]) * s; }
    for (let r = 0; r < 2; r++) { for (let i = 1; i < n; i++) { const a = x[i - 1], c = x[i], dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, e = (l - len[i - 1]) / l, ha = i === 1 ? 0 : .35, hc = i === n - 1 && o.pinEnd ? 0 : 1 - ha; a[0] += dx * e * ha; a[1] += dy * e * ha; a[2] += dz * e * ha; c[0] -= dx * e * hc; c[1] -= dy * e * hc; c[2] -= dz * e * hc; }
      if (o.legs) this.collide(b.caps, last, b.ground); if (o.body) this.collide(b.torso, last, b.ground); }
    if (o.ring) { const c = x[0], h = b.p[HIPS]; let ux = c[0] - h[0], uz = c[2] - h[2]; const l = sqrt(ux * ux + uz * uz) || 1; ux /= l; uz /= l; for (let i = last - 2; i > 0; i--) { const p = x[i], a = x[i - 1], d = x[i + 1], e = ((a[0] + d[0]) / 2 - p[0]) * ux + ((a[2] + d[2]) / 2 - p[2]) * uz - .004; if (e > 0) { p[0] += ux * e * .7; p[2] += uz * e * .7; v[i][0] += ux * e * .7; v[i][2] += uz * e * .7; } } } // cloth hangs taut from the waist over a knee, never hollow
  }
  /** Push the points out of a list of capsules and off the floor. */
  collide(C, last, ground) { const { o, x, v } = this; for (let i = 1; i < last; i++) { const p = x[i]; for (let j = 0; j < C.length; j++) { const Q = C[j], A = Q[0], B = Q[1], ra = Q[2], rb = Q[3], bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2], t = cl(((p[0] - A[0]) * bx + (p[1] - A[1]) * by + (p[2] - A[2]) * bz) / (bx * bx + by * by + bz * bz), 0, 1), dx = p[0] - A[0] - bx * t, dy = p[1] - A[1] - by * t, dz = p[2] - A[2] - bz * t, R = ra + (rb - ra) * t + o.rad, d2 = dx * dx + dy * dy + dz * dz; if (d2 < R * R) { const d = sqrt(d2) || 1e-5, m = (R - d) / d; p[0] += dx * m; p[1] += dy * m; p[2] += dz * m; v[i][0] += dx * m * .6; v[i][1] += dy * m * .6; v[i][2] += dz * m * .6; } } if (p[1] < ground + .012) { p[1] = ground + .012; v[i][0] += (p[0] - v[i][0]) * .4; v[i][2] += (p[2] - v[i][2]) * .4; } }  }
  pose(b) { let q = b.w[this.o.attach]; for (let k = 0; k < this.q.length; k++) { qrot(T1, q, this.dir[k]); vsub(T2, this.x[k + 1], this.x[k]); vnorm(T2, T2); qfrom(Q0, T1, T2); qmul(this.q[k], Q0, q); q = this.q[k]; } }
}
