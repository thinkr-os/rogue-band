// Turns a Pose into joint rotations: feet that stay where they were put, balanced hips, layered spine, limbs by IK.
import { JI } from '../build/rig.js';
import { qcp, qid, qmul, qrot, qaxis, qeuler, qfrom, qslerp, qconj, vset, vcp, vadd, vsub, vmad, vlerp, vnorm, vlen, vdot, vcross } from './quat.js';
import { cl, mix, ss } from './pose.js';
const { sin, cos, min, max, sqrt, abs, acos, atan2, exp, PI } = Math;
const A0 = qid(), A1 = qid(), A2 = qid(), V0 = [0, 0, 0], V1 = [0, 0, 0], V2 = [0, 0, 0], V3 = [0, 0, 0], XA = [0, 0, 0], YA = [0, 0, 0], D = [0, 0, 0], E = [0, 0, 0], F0 = [0, 0, 0], C0 = [0, 0, 0], FW = [0, 0, 1];
const SIDE = { L: 1, R: -1 };

/** Two feet that are planted unless they are stepping, and that land on the beat. */
export class Feet {
  constructor(body, S) { this.b = body; this.S = S; this.half = body.b[JI.footL][0]; this.root = [0, 0]; this.goal = [0, 0]; this.yaw = 0; this.goalYaw = 0; this.f = {}; for (const s of 'LR') this.f[s] = { x: SIDE[s] * (this.half + S.stance), z: 0, yaw: SIDE[s] * .2, ax: 0, az: 0, ay: 0, bx: 0, bz: 0, by: 0, t: -1, dur: .3, h: 0, lift: 0, pitch: 0 }; this.lastLand = -1e9; this.moving = 0; }
  want(o, s, x, z, yaw, P) { const q = SIDE[s], w = this.half + this.S.stance + P.width * .5, st = q * (this.S.stag + P.stag) * .5, c = cos(yaw), n = sin(yaw); o[0] = x + q * w * c + st * n; o[2] = z - q * w * n + st * c; o[1] = yaw + q * (this.S.toe || .24); return o; }
  shift(dx, dz) { this.root[0] += dx; this.root[1] += dz; this.goal[0] += dx; this.goal[1] += dz; for (const s of 'LR') { const f = this.f[s]; f.x += dx; f.z += dz; f.ax += dx; f.az += dz; f.bx += dx; f.bz += dz; } }
  place(P) { for (const s of 'LR') { const f = this.f[s]; this.want(V0, s, this.root[0], this.root[1], this.yaw, P); f.x = V0[0]; f.z = V0[2]; f.yaw = V0[1]; f.t = -1; } }
  /** Quick recovery step, off the grid. */
  jolt(dx, dz) { this.goal[0] = this.root[0] + dx; this.goal[1] = this.root[1] + dz; this.rush = 2; }
  update(dt, beat, spb, P) {
    const unit = spb > .62 ? .5 : spb < .30 ? 2 : 1, dur = min(.36, unit * spb * .82), next = Math.ceil(beat / unit + 1e-4) * unit, left = (next - beat) * spb, busy = this.f.L.t >= 0 || this.f.R.t >= 0;
    const gx = this.goal[0] - this.root[0], gz = this.goal[1] - this.root[1], d = Math.hypot(gx, gz), stride = min(d, this.rush > 0 ? .5 : .34 * (this.S.stride || 1)), k = d > .001 ? stride / d : 0; let dy = this.goalYaw + P.turn - this.yaw; dy = cl(dy, -.55, .55);
    if (!busy && ((left <= dur && next !== this.lastLand) || this.rush > 0)) {
      let best = null, be = .075; for (const s of 'LR') { const f = this.f[s]; if (P['F' + s].w > .3) continue; this.want(V0, s, this.root[0] + gx * k * 1.15, this.root[1] + gz * k * 1.15, this.yaw + dy, P); const e = Math.hypot(V0[0] - f.x, V0[2] - f.z) + abs(V0[1] - f.yaw) * .16 + (this.last !== s ? .03 : 0); if (e > be) { be = e; best = s; vcp(V1, V0); } }
      if (best) { const f = this.f[best]; f.ax = f.x; f.az = f.z; f.ay = f.yaw; f.bx = V1[0]; f.bz = V1[2]; f.by = V1[1]; f.t = 0; f.dur = this.rush > 0 ? .17 : max(.16, left); this.last = best; if (this.rush > 0) this.rush--; else this.lastLand = next; f.h = min(.13, .045 + be * .16); }
    }
    let mx = 0, mz = 0, my = 0; for (const s of 'LR') { const f = this.f[s]; f.lift = 0; f.pitch = 0; if (f.t >= 0) { f.t += dt / f.dur; const u = min(1, f.t), e = u * u * (3 - 2 * u); f.x = mix(f.ax, f.bx, e); f.z = mix(f.az, f.bz, e); f.yaw = mix(f.ay, f.by, e); f.lift = f.h * sin(PI * pw(u, .85)); f.pitch = .55 * sin(PI * min(1, u * 1.7)) - .28 * sin(PI * cl(u * 1.8 - .8)); if (f.t >= 1) { f.t = -1; f.lift = f.pitch = 0; } } mx += f.x / 2; mz += f.z / 2; my += (f.yaw - SIDE[s] * (this.S.toe || .24)) / 2; }
    const r = 1 - Math.exp(-dt * 13); this.moving += ((busy && d > .1 ? 1 : 0) - this.moving) * (1 - Math.exp(-dt * 6)); this.root[0] += (mx - this.root[0]) * r; this.root[1] += (mz - this.root[1]) * r; this.yaw += (my - this.yaw) * r;
  }
}
const pw = Math.pow, wrap = a => a > PI ? a - 2 * PI : a < -PI ? a + 2 * PI : a;

export class Solver {
  constructor(fig) { this.fig = fig; const b = this.b = fig.body, B = b.b; this.hipY = B[JI.hips][1]; this.root = [0, 0, 0]; this.rq = qid(); this.fq = qid(); this.hq = qid(); this.tq = qid(); this.reach = b.limb.armL.la + b.limb.armL.lb; this.legLen = b.limb.legL.la + b.limb.legL.lb; this.ankle = {}; for (const s of 'LR') { const a = B[JI['foot' + s]], t = B[JI['toe' + s]]; this.ankle[s] = { toe: [a[0] - t[0], a[1] - t[1], a[2] - t[2]], heel: [0, a[1], .045], ty: t[1] }; } this.tgt = { L: [0, 0, 0], R: [0, 0, 0] }; this.pole = [0, 0, 0]; this.dt = 0; this.elbow = { L: null, R: null }; }
  /** Root, pelvis, legs and torso. feet = Feet. */
  body(P, feet) {
    const b = this.b, S = this.S, R = this.root, w = b.w, H = this.hipY; vset(R, feet.root[0] + P.rx, P.air, feet.root[1] + P.rz); qaxis(this.rq, 0, 1, 0, feet.yaw + P.rw);
    qeuler(A0, P.rp, 0, P.rr); qmul(this.fq, this.rq, A0); const lying = abs(P.rp) + abs(P.rr) > .001;
    // ---- feet first: they decide how high the pelvis may be
    for (const s of 'LR') {
      const f = feet.f[s], q = SIDE[s], F = P['F' + s], a = this.ankle[s], t = this.tgt[s], tap = .62 * cl(P[s === 'L' ? 'tl' : 'tr']); let x = f.x + P.rx * 0, z = f.z, y = f.lift, yaw = f.yaw, pitch = f.pitch + tap;
      if (F.w > 0) { vset(V0, q * F.x, 0, F.z); qrot(V0, this.rq, V0); x = mix(x, R[0] + V0[0], F.w); z = mix(z, R[2] + V0[2], F.w); y = mix(y, F.y, F.w); yaw = mix(yaw, feet.yaw + P.rw + q * F.yaw, F.w); pitch = mix(pitch, F.pitch, F.w); }
      y += P.air; qeuler(A0, pitch, yaw, 0); const Q = this['fq' + s] ||= qid(); qcp(Q, A0);
      const hold = 1 - F.w; if (pitch > 0 && hold > 0) { vset(V0, a.toe[0], a.toe[1], a.toe[2]); qrot(V1, Q, V0); qaxis(A1, 0, 1, 0, yaw); qrot(V2, A1, vset(V3, -a.toe[0], 0, -a.toe[2])); vset(t, x + (V2[0] + V1[0]) * hold, y + mix(a.heel[1], a.ty + V1[1], hold), z + (V2[2] + V1[2]) * hold); } // the ball of the foot is the hinge, on the floor and in the air: no jump when a step begins or ends
      else vset(t, x, y + a.heel[1], z);
      if (lying) { vsub(V0, t, R); qmul(A1, this.fq, qconj(A2, this.rq)); qrot(V0, A1, V0); vadd(t, R, V0); t[1] = max(t[1], .07); qmul(A0, A1, Q); qcp(Q, A0); }
    }
    // ---- pelvis
    vset(V0, P.hx, 0, P.hz); qrot(V0, this.rq, V0); vset(V3, R[0] + V0[0], H + P.hy - (S.crouch || .02) + P.air, R[2] + V0[2]);
    if (lying) { vsub(V0, V3, R); qmul(A1, this.fq, qconj(A2, this.rq)); qrot(V0, A1, V0); vadd(V3, R, V0); V3[1] = max(V3[1], .16); }
    qeuler(A0, P.hp, P.hw, P.hr); qmul(this.hq, this.fq, A0); vcp(b.p[0], V3); qcp(b.l[0], this.hq); b.fk(0);
    for (let it = 0; it < 2; it++) for (const s of 'LR') { const th = JI['thigh' + s]; qrot(V0, w[0], b.off[th]); vadd(V0, V0, b.p[0]); const t = this.tgt[s], dx = V0[0] - t[0], dz = V0[2] - t[2], L = this.legLen * .988, m = sqrt(max(0, L * L - dx * dx - dz * dz)); if (V0[1] - t[1] > m && !lying) b.p[0][1] -= V0[1] - t[1] - m; }
    // ---- spine, neck, head: the head keeps its own horizon and trails the chest
    const L = b.l; qeuler(L[1], P.sp * .30, P.sw * .25, P.sr * .30); qeuler(L[2], P.sp * .38, P.sw * .35, P.sr * .38); qeuler(L[3], P.sp * .32, P.sw * .40, P.sr * .32); b.fkFrom(1, 4);
    const comp = .62 * (P.hp + P.sp) + (S.chin || 0), rc = .55 * (P.hr + P.sr); qeuler(L[4], (P.np - comp) * .42, (P.nw - P.sw * .5) * .4, (P.nr - rc) * .4); qeuler(L[5], (P.np - comp) * .58, (P.nw - P.sw * .5) * .6, (P.nr - rc) * .6); qaxis(L[6], 1, 0, 0, P.jaw * .42); b.fkFrom(4, 7);
    for (const s of 'LR') { const c = JI['clav' + s], q = SIDE[s]; qeuler(L[c], 0, 0, q * .42 * (P[s === 'L' ? 'sl' : 'sR'] + (S.shrug || 0))); b.fk(c); b.fk(c + 1); }
    // ---- legs
    for (const s of 'LR') { const th = JI['thigh' + s], q = SIDE[s]; b.fk(th); qrot(V1, this['fq' + s], vset(V0, 0, 0, 1)); V1[1] = 0; qrot(V2, this.hq, vset(V0, q * (.10 + P.kn), 0, 1)); vset(this.pole, V1[0] * .5 + V2[0], V2[1] * .4 - (P['F' + s].w > .5 ? .25 : 0), V1[2] * .5 + V2[2]); b.ik('leg' + s, this.tgt[s], this.pole, .995); b.setWorld(JI['foot' + s], this['fq' + s]); qaxis(L[JI['toe' + s]], 1, 0, 0, -max(0, feet.f[s].pitch + .62 * cl(P[s === 'L' ? 'tl' : 'tr'])) * (1 - P['F' + s].w)); b.fk(JI['toe' + s]); }
  }
  /** Move the shoulder blade towards a far target, then solve arm and hand. X fingers, Y back of hand (world). clear = guitar the forearm has to pass in front of. */
  arm(s, T, X, Y, pole, clear = null) {
    const b = this.b, c = JI['clav' + s], sh = b.p[c + 1]; vsub(V0, T, sh); const d = vlen(V0), r = d / this.reach; if (r > .84) { const k = cl((r - .84) * 1.9, 0, .55); vsub(V1, sh, b.p[c]); vnorm(V1, V1); vnorm(V0, V0); vmad(V2, V1, V0, k); vnorm(V2, V2); qfrom(A0, V1, V2); qmul(A1, A0, b.w[c]); b.setWorld(c, A1); b.fk(c + 1); }
    // where the elbow points: it turns around the line from shoulder to wrist and never jumps to the other side
    vsub(D, T, sh); const dist = vlen(D); vnorm(D, D); const k = vdot(pole, D), sure = vlen(vmad(E, pole, D, -k)) / (vlen(pole) || 1); vnorm(E, E); if (clear) this.#clear(clear, sh, T, dist, b.limb['arm' + s]);
    const q = b.w[JI.chest], m = this.elbow[s]; if (!m) this.elbow[s] = qrot([0, 0, 0], qconj(A2, q), E); else { qrot(F0, q, m); vmad(F0, F0, D, -vdot(F0, D)); if (vlen(F0) > .05) { vnorm(F0, F0); vcross(C0, F0, E); const a = atan2(vdot(C0, D), vdot(F0, E)), w = this.dt > 0 ? min(abs(a) * (1 - exp(-this.dt * 26 * min(1, .15 + sure))), 13 * this.dt) * (a < 0 ? -1 : 1) : a; qaxis(A0, D[0], D[1], D[2], w); qrot(E, A0, F0); } qrot(m, qconj(A2, q), E); }
    b.ik('arm' + s, T, E, .992); b.aimHand(s, X, Y);
  }
  /** Turn the elbow (E, square to D) just far enough that the forearm passes over the edge of the guitar instead of through it. */
  #clear(G, sh, T, dist, L) {
    const d = min(dist, (L.la + L.lb) * .992), x = (L.la * L.la - L.lb * L.lb + d * d) / (2 * d), h = sqrt(max(0, L.la * L.la - x * x)); if (h < .01) return; const gx = qrot(V0, G.q, vset(V1, 1, 0, 0)), gy = qrot(V1, G.q, vset(V2, 0, 1, 0)), gz = qrot(V2, G.q, FW), O = G.outline, n = O.length; vcross(C0, D, E);
    const mx = sh[0] + D[0] * x, my = sh[1] + D[1] * x, mz = sh[2] + D[2] * x, px = T[0] - G.p[0], py = T[1] - G.p[1], pz = T[2] - G.p[2], wx = px * gx[0] + py * gx[1] + pz * gx[2], wy = px * gy[0] + py * gy[1] + pz * gy[2], wz = px * gz[0] + py * gz[1] + pz * gz[2], qx = mx - G.p[0], qy = my - G.p[1], qz = mz - G.p[2], cz = qx * gz[0] + qy * gz[1] + qz * gz[2], az = vdot(E, gz) * h, bz = vdot(C0, gz) * h, R = Math.hypot(az, bz) || 1e-6, f0 = atan2(bz, az); let f = 0;
    for (let it = 0; it < 3; it++) { // the forearm leaves the outline a fraction u of the way from wrist to elbow; there it has to be in front of the wood
      const c = cos(f) * h, e = sin(f) * h, ex = qx + E[0] * c + C0[0] * e, ey = qy + E[1] * c + C0[1] * e, ez = qz + E[2] * c + C0[2] * e, dx = ex * gx[0] + ey * gx[1] + ez * gx[2] - wx, dy = ex * gy[0] + ey * gy[1] + ez * gy[2] - wy; let u = 0; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, ax = O[i] - wx, ay = O[i + 1] - wy, sx = O[j] - O[i], sy = O[j + 1] - O[i + 1], det = dx * sy - dy * sx; if (abs(det) < 1e-9) continue; const t = (ax * sy - ay * sx) / det, v = (ax * dy - ay * dx) / det; if (v >= 0 && v <= 1 && t > u) u = t; }
      if (u < .04) break; u = min(1, u); const need = (G.front - wz * (1 - u)) / u, k = (need - cz) / R; if (k <= cos(f0 - f)) { if (it) break; else return; } const w = acos(cl(k, -1, 1)), p = f0 + w, q = f0 - w; f = abs(wrap(p)) < abs(wrap(q)) ? wrap(p) : wrap(q);
    }
    const c = cos(f), e = sin(f); vset(E, E[0] * c + C0[0] * e, E[1] * c + C0[1] * e, E[2] * c + C0[2] * e); vnorm(E, E);
  }
  fingers(s, h) { const b = this.b; b.curl(s, 'th', h[0], 0); b.curl(s, 'in', h[1], h[5] * 1.0); b.curl(s, 'mi', h[2], h[5] * .25); b.curl(s, 'ri', h[3], -h[5] * .45); b.curl(s, 'pi', h[4], -h[5] * 1.2); }
  /** Free-arm targets in the root's yaw frame. Writes o (position), XA, YA. */
  gesture(s, A, o) { const b = this.b, q = SIDE[s], sh = b.p[JI['arm' + s]], L = this.reach; qrot(o, this.fq, vset(V0, q * A.t[0] * L, A.t[1] * L, A.t[2] * L)); vadd(o, o, sh); qrot(XA, this.fq, vset(V0, q * A.X[0], A.X[1], A.X[2])); qrot(YA, this.fq, vset(V0, q * A.Y[0], A.Y[1], A.Y[2])); return o; }
  poleFor(o, s, el, q = this.fq) { const k = SIDE[s]; return qrot(o, q, vset(V0, k * (.25 + .75 * el), -(1 - el) * .95 - .12, -.40)); }
}
export { XA, YA, SIDE };
