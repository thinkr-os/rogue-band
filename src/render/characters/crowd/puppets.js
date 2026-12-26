// A few dozen puppets dance on the CPU; every person in the crowd borrows one. Bones go into a small float texture as 3x4 matrices.
import * as THREE from 'three/webgpu';
import { crowdRig, BONES, BI, BPARENT } from './rig.js';
import { MOVES, Q, cl, mix, ss, pick, pickRail } from './moves.js';
import { qid, qmul, qrot, qaxis, qeuler, qpair, qconj, vset, vsub, vmad, vnorm, vlen, vdot, Spring } from '../anim/quat.js';
const { sin, cos, max, min, sqrt, atan2, PI, exp, floor, abs } = Math, NB = BONES.length;
export const ROW = NB * 3 + 1;
const h01 = (n) => { const s = sin(n * 127.1 + 74.7) * 43758.5453; return s - floor(s); };
const q0 = qid(), q1 = qid(), q2 = qid(), v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0], T = [0, 0, 0], X = [0, 0, 0], Y = [0, 0, 0], PO = [0, 0, 0], M = [0, 0, 0], U = [0, 0, 0], E = [0, 0, 0];
/** crowd row 0 carries surfers, rows 1..S are the surfers themselves, the rest is the crowd. */
export class Puppets {
  constructor(n, { zones = 6, seed = 1 } = {}) {
    const rig = crowdRig(); this.n = n; this.B = rig.bones; this.off = this.B.map((b, i) => BPARENT[i] < 0 ? b.slice() : b.map((v, k) => v - this.B[BPARENT[i]][k])); const B = this.B, d = (a, b) => vnorm([0, 0, 0], vsub([0, 0, 0], B[BI[b]], B[BI[a]])), l = (a, b) => vlen(vsub([0, 0, 0], B[BI[b]], B[BI[a]])), hand = rig.hand, mx = (v, m) => [v[0] * m, v[1], v[2]];
    this.arm = {}; this.leg = {}; for (const s of 'LR') { const m = s === 'L' ? 1 : -1; this.arm[s] = { m, c: BI['clav' + s], a: BI['arm' + s], b: BI['fore' + s], h: BI['hand' + s], la: l('arm' + s, 'fore' + s), lb: l('fore' + s, 'hand' + s), da: d('arm' + s, 'fore' + s), db: d('fore' + s, 'hand' + s), pole: [0, 0, -1], X: mx(hand.X, m), Y: mx(hand.Y, m), Z: mx(hand.Z, m), o: s === 'L' ? Q.L : Q.R }; this.leg[s] = { m, a: BI['thigh' + s], b: BI['shin' + s], h: BI['foot' + s], la: l('thigh' + s, 'shin' + s), lb: l('shin' + s, 'foot' + s), da: d('thigh' + s, 'shin' + s), db: d('shin' + s, 'foot' + s), pole: [0, 0, 1] }; const A = this.arm[s]; A.len = A.la + A.lb; }
    this.foot = B[BI.footL].slice(); this.w = Array.from({ length: NB }, qid); this.p = Array.from({ length: NB }, () => [0, 0, 0]); this.data = new Float32Array(ROW * n * 2 * 4); this.half = 0; const t = this.texture = new THREE.DataTexture(this.data, ROW, n * 2, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    this.S = 3; const edge = Math.max(5, Math.round(n * .11)); this.list = Array.from({ length: n }, (_, i) => { const r = Array.from({ length: 8 }, (_, k) => h01(i * 8.13 + k * 3.7 + seed)), z = (i - 1 - this.S) % zones, role = i === 0 ? 'carry' : i <= this.S ? 'surf' : i >= n - edge ? 'rail' : 'fan'; return { i, r, role, zone: z, delay: (role === 'rail' ? 0 : z / zones) * .13 + (r[3] - .35) * .10, prop: role === 'fan' ? (r[5] > .84 ? 'phone' : r[5] < .07 ? 'lighter' : null) : null, cur: role === 'fan' ? 'idle' : role === 'rail' ? 'lean' : role, next: null, k: 1, P: new Float32Array(Q.size), N: new Float32Array(Q.size), O: new Float32Array(Q.size), epoch: -99, switchAt: 0, hx: new Spring(1.25, .22), hz: new Spring(1.35, .24), amp: .6, root: [0, 0, 0], ry: 0, propAmt: 0, mood: '' }; });
    this.time = 0;
  }
  /** s: {beat, bpm, bar, crowd, energy, kind, build, mode, star, drop} */
  update(dt, s) {
    this.time += dt; this.half ^= 1; const f = 1 - exp(-dt * 3);
    for (const u of this.list) {
      const t = this.time + u.r[0] * 40, b = s.beat - u.delay * s.bpm / 60; u.amp += (cl(.45 + .45 * s.energy + .30 * s.crowd + s.star * .15 + .15 * (u.r[4] - .5), .35, 1.15) - u.amp) * f;
      if ((u.role === 'fan' || u.role === 'rail') && !u.fixed) { // people change what they do a little after the music does, never all at once
        const mood = s.mode + s.kind + (s.crowd < .2 ? 0 : s.crowd < .42 ? 1 : 2), ep = floor((s.bar + u.r[1] * 4) / 4); if (mood !== u.mood) { u.mood = mood; u.switchAt = this.time + (s.kind === 'drop' ? .08 : .25 + 1.6 * u.r[2]) * 60 / s.bpm; u.pend = true; } else if (ep !== u.epoch) { u.pend = true; u.switchAt = this.time; } u.epoch = ep;
        if (u.pend && this.time >= u.switchAt && u.k >= 1) { u.pend = false; const x = h01(u.i * 3.3 + ep * 7.7 + s.kind.length * 1.9), nx = u.role === 'rail' ? pickRail(s, u.r, x) : pick(s, u.r, x, u.prop); if (nx !== u.cur) { u.O.set(u.P); u.cur = nx; u.k = 0; } }
      }
      const N = u.N; N.fill(0); (MOVES[u.cur] || MOVES.idle)(N, b, u.cur === 'rise' ? .25 + s.build * .85 : u.amp, u.r, t); if (u.k < 1) { u.k = min(1, u.k + dt * s.bpm / 60 / .8); const e = ss(0, 1, u.k); for (let i = 0; i < Q.size; i++) u.P[i] = mix(u.O[i], N[i], e); if (u.k >= 1) u.P.set(N); } else u.P.set(N);
      u.propAmt += ((u.prop && u.P[Q.prop] > .55 ? 1 : 0) - u.propAmt) * (1 - exp(-dt * 10)); this.#pose(u, dt); this.#write(u);
    } this.texture.needsUpdate = true;
  }
  #fk(i) { const p = BPARENT[i]; qrot(v0, this.w[p], this.off[i]); vset(this.p[i], this.p[p][0] + v0[0], this.p[p][1] + v0[1], this.p[p][2] + v0[2]); }
  #limb(L, T, po, yaw) { // two-bone solve; L.a's position is final
    const A = this.p[L.a], { la, lb } = L; vsub(v1, T, A); let d = vlen(v1); d = max(min(d, (la + lb) * .992), abs(la - lb) + .02); vnorm(v1, v1); const x = (la * la - lb * lb + d * d) / (2 * d), h = sqrt(max(0, la * la - x * x)), k = vdot(po, v1); vmad(v2, po, v1, -k); vnorm(v2, v2); vset(M, A[0] + v1[0] * x + v2[0] * h, A[1] + v1[1] * x + v2[1] * h, A[2] + v1[2] * x + v2[2] * h); vset(E, A[0] + v1[0] * d, A[1] + v1[1] * d, A[2] + v1[2] * d);
    vsub(U, M, A); qpair(this.w[L.a], L.da, L.pole, U, v2); vsub(U, E, M); qpair(this.w[L.b], L.db, L.pole, U, v2); vset(this.p[L.b], M[0], M[1], M[2]); vset(this.p[L.h], E[0], E[1], E[2]); void yaw;
  }
  #pose(u, dt) {
    const { w, p, B } = this, P = u.P, lie = P[Q.lie], hy = B[0][1]; const R = u.root; if (lie > .5) { qeuler(q0, -PI / 2 + .12, 0, 0); qaxis(q1, 0, 1, 0, u.ry); qmul(w[0], q1, q0); vset(p[0], R[0], R[1], R[2]); } else { qeuler(w[0], P[Q.lean] * .35, P[Q.tw] * .35, P[Q.roll]); vset(p[0], P[Q.sx], hy - P[Q.dip] + P[Q.hop], P[Q.sz] - P[Q.lean] * .10); }
    qeuler(q0, P[Q.lean] * .30, P[Q.tw] * .30, -P[Q.roll] * .6); qmul(w[1], w[0], q0); this.#fk(1); qeuler(q0, P[Q.lean] * .35, P[Q.tw] * .35, -P[Q.roll] * .5); qmul(w[2], w[1], q0); this.#fk(2);
    const hd = BI.head, hr = BI.hair; if (lie > .5) { qeuler(q0, P[Q.hp], P[Q.hy], P[Q.hr]); qmul(w[hd], w[2], q0); } else { qeuler(q0, P[Q.hp] + P[Q.lean] * .3, P[Q.hy] + P[Q.tw] * .3, P[Q.hr]); w[hd][0] = q0[0]; w[hd][1] = q0[1]; w[hd][2] = q0[2]; w[hd][3] = q0[3]; } this.#fk(hd);
    // hair is a pendulum: it wants to hang, lags behind the head and cannot pass through the back
    const hp = P[Q.hp] + P[Q.lean] * .3; if (dt > 0) { const v = (hp - (u.hp0 ?? hp)) / dt; u.hp0 = hp; u.hx.v -= cl(v, -14, 14) * dt * 5.5; u.hz.v += cl((P[Q.sx] - (u.sx0 ?? 0)) / dt, -3, 3) * dt * 6; u.sx0 = P[Q.sx]; } let hx = u.hx.step(hp * .42, dt), hz = u.hz.step(P[Q.hr] * .5, dt); hx = max(hx, hp * .8 - .22); qeuler(q0, hx, P[Q.hy] * .8 + P[Q.tw] * .3, cl(hz, -.6, .6)); if (lie > .5) qmul(w[hr], w[2], q0); else for (let i = 0; i < 4; i++) w[hr][i] = q0[i]; this.#fk(hr);
    for (const s of 'LR') {
      const A = this.arm[s], o = A.o, m = A.m; const raise = ss(-.1, .95, P[o + 1]) * .52 + max(0, -P[o]) * .15; qaxis(q0, 0, 0, 1, m * raise); qmul(w[A.c], w[2], q0); this.#fk(A.c); this.#fk(A.a); const S = p[A.a], L = A.len; vset(T, P[o] * m * L, P[o + 1] * L, P[o + 2] * L); vset(PO, P[o + 3] * m, P[o + 4], P[o + 5]); vset(X, P[o + 6] * m, P[o + 7], P[o + 8]); vset(Y, P[o + 9] * m, P[o + 10], P[o + 11]);
      if (lie > .5) for (const v of [T, PO, X, Y]) qrot(v, w[2], vset(v2, v[0], v[1], v[2])); else { const k = P[Q.lean] * .5, c = cos(k), z = sin(k); if (P[o + 1] < .3) { const y = T[1]; T[1] = y * c - T[2] * z; T[2] = y * z * .6 + T[2] * c; } } vset(T, T[0] + S[0], T[1] + S[1], T[2] + S[2]); this.#limb(A, T, PO);
      qpair(w[A.h], A.X, A.Y, X, Y); { const F = w[A.b]; qrot(U, F, A.db); qconj(q1, F); qmul(q2, w[A.h], q1); const d = q2[0] * U[0] + q2[1] * U[1] + q2[2] * U[2]; let a = 2 * atan2(d, q2[3]); a = a > PI ? a - 2 * PI : a < -PI ? a + 2 * PI : a; qaxis(q1, U[0], U[1], U[2], cl(a, -2.2, 2.2) * .5); qmul(q2, q1, F); for (let i = 0; i < 4; i++) F[i] = q2[i]; }
      const h = A.h, Z = A.Z, a = P[o + 12], c = P[o + 13], t = P[o + 14], curl = (i, g) => { qaxis(q0, Z[0], Z[1], Z[2], -m * g); qmul(w[i], w[BPARENT[i]], q0); this.#fk(i); }; curl(h + 1, a * 1.32); curl(h + 2, a * 1.95); curl(h + 3, c * 1.18); curl(h + 4, c * 2.0); qaxis(q0, A.X[0], A.X[1], A.X[2], m * t * .9); qaxis(q1, A.Y[0], A.Y[1], A.Y[2], m * t * .55); qmul(q2, q1, q0); qmul(w[h + 5], w[h], q2); this.#fk(h + 5);
    }
    for (const s of 'LR') { const L = this.leg[s], m = L.m, F = this.foot; this.#fk(L.a); if (lie > .5) { const k = sin(this.time * 4.6 + m * 1.6 + u.r[3] * 6); vset(T, m * (.16 + .05 * k), -.80 + .10 * k, .06 + .22 * k); qrot(T, w[0], vset(v2, T[0], T[1], T[2])); vset(T, T[0] + p[0][0], T[1] + p[0][1], T[2] + p[0][2]); qrot(PO, w[0], vset(v2, m * .3, 0, 1)); this.#limb(L, T, PO); qeuler(q0, .5, 0, 0); qmul(w[L.h], w[L.b], q0); }
      else { const hop = P[Q.hop], wd = F[0] + .022 + P[Q.wide] + .02 * u.r[2]; vset(T, m * wd, F[1] + hop * .92, F[2] + (s === 'L' ? .05 : -.06) * (1 + P[Q.wide] * 6) * (u.r[6] > .5 ? 1 : -1)); vset(PO, m * .22, 0, 1); this.#limb(L, T, PO); qeuler(w[L.h], cl(hop * 3.4, 0, .6) + max(0, P[Q.dip] * .5), m * .26, 0); } }
  }
  #write(u) {
    const D = this.data, { w, p, B } = this; let o = (u.i + this.half * this.n) * ROW * 4; for (let i = 0; i < NB; i++, o += 12) { const q = w[i], x = q[0], y = q[1], z = q[2], k = q[3], b = B[i], t = p[i], a = 1 - 2 * (y * y + z * z), c = 2 * (x * y - z * k), d = 2 * (x * z + y * k), e = 2 * (x * y + z * k), f = 1 - 2 * (x * x + z * z), g = 2 * (y * z - x * k), h = 2 * (x * z - y * k), j = 2 * (y * z + x * k), l = 1 - 2 * (x * x + y * y); D[o] = a; D[o + 1] = c; D[o + 2] = d; D[o + 3] = t[0] - a * b[0] - c * b[1] - d * b[2]; D[o + 4] = e; D[o + 5] = f; D[o + 6] = g; D[o + 7] = t[1] - e * b[0] - f * b[1] - g * b[2]; D[o + 8] = h; D[o + 9] = j; D[o + 10] = l; D[o + 11] = t[2] - h * b[0] - j * b[1] - l * b[2]; } D[o] = u.propAmt;
  }
  dispose() { this.texture.dispose(); }
}
