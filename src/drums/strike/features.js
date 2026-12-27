import { J } from '../joints.js';
/**
 * Joints → the numbers the net reads, one frame at a time and without making garbage. tools/drums/train/features.py is the same for whole clips: change both or neither
 * (test/drums-strike.test.mjs compares them). Lengths are measured in the player's own body: s = about shoulder to hip, seen from the neck. For the left hand x is turned round,
 * so one net serves both sides.
 *
 * A drummer means the tip of the stick, not the fist: `o` is where the tip is, seen from the knuckles. Of a real stick if the eyes see one (frame.tip = [x, y, sure] left, right), else of a stick that
 * carries on from the arm (GHOST), which is also the one the game draws. Pads are places for tips.
 */
export const NH = 40, NF = 42, NP = 11, SHOULDER = .77;   // hand, foot and pad inputs; one shoulder width is about .77 s
/** tip = knuckles + GHOST[0] x (wrist - elbow) + GHOST[1] x (knuckles - wrist), GHOST[2] s inwards. Fitted on simulated players with sticks (tools/drums/sim/drumsim/tip.py). A stick is held while its tip is seen surer than HELD on average; below SURE a tip is not looked at. */
const GHOST = [.4, 2.2, .19], HELD = .4, SURE = .25;
const EDGE = .985, LEGS = [J.hipL, J.hipR, J.kneeL, J.kneeR, J.ankleL, J.ankleR, J.toeL, J.toeR], cl = (v, a) => v < -a ? -a : v > a ? a : v;
/** Foot inputs that belong to ankle and toe, wiped when only the knees can be seen; GONE says "outside the picture". */
const FOOT = [4, 5, 6, 7, 12, 13, 14, 15, 18, 19, 20, 21, 23, 24, 29, 30, 31, 32, 34, 35], GONE = [26, 27];

const two = (o, n, a, i, mx, top, my = 1) => { o[n] = cl(a[i * 2] * mx, top); o[n + 1] = cl(a[i * 2 + 1] * my, top); return n + 2; }, len = (x, y) => Math.sqrt(x * x + y * y);
export class Body {
  constructor() { this.xy = new Float64Array(34); this.was = new Float64Array(34); this.v = new Float64Array(34); this.p = new Float64Array(34); this.d = new Float64Array(16); this.leg = new Float64Array(16); this.c = new Float64Array(17); this.out = new Uint8Array(17);
    this.o = new Float64Array(4); this.ov = new Float64Array(4); this.oc = new Float64Array(2); this.held = new Uint8Array(2); this.last = new Float64Array(4); this.has = new Uint8Array(2); this.h = new Float64Array(2); this.reset(); }
  reset() { this.held.fill(0); this.has.fill(0); this.h.fill(0); this.last.fill(0); this.n = 0; this.s = 0; this.nx = this.ny = 0; this.t = 0; }
  /** The camera itself moved (frame.move = [dx, dy, dzoom] since the picture before): carry everything remembered along with the picture. Nothing happens while it stands still. */
  #carry(m, A) {
    const dx = m[0], dy = m[1], z = 1 + m[2], cx = A / 2, xy = this.xy, leg = this.leg; if (!dx && !dy && z === 1) return; for (let i = 0; i < 34; i += 2) { xy[i] = cx + (xy[i] - cx) * z + dx; xy[i + 1] = .5 + (xy[i + 1] - .5) * z + dy; }
    for (let i = 0; i < 16; i += 2) { leg[i] = cx + (leg[i] - cx) * z + dx; leg[i + 1] = .5 + (leg[i + 1] - .5) * z + dy; } this.nx = cx + (this.nx - cx) * z + dx; this.ny = .5 + (this.ny - .5) * z + dy; this.s *= z;
  }
  /** f: joints frame of the eyes; time in ms. */
  push(f) {
    const { xy, was, v, p, d, leg, c, out } = this, k = f.kp, A = f.w && f.h ? f.w / f.h : 16 / 9, dt = this.n ? cl((f.t - this.t) / 1000, .25) : 1 / 30, D = this.dt = dt < .004 ? .004 : dt; this.t = f.t; if (f.move && this.n) this.#carry(f.move, A);
    for (let i = 0; i < 17; i++) { const a = i * 2, x = k[i * 3], y = k[i * 3 + 1]; was[a] = this.n ? xy[a] : x; was[a + 1] = this.n ? xy[a + 1] : y; xy[a] = x; xy[a + 1] = y; c[i] = k[i * 3 + 2]; out[i] = y > EDGE || x < .01 || x > A - .01 ? 1 : 0; }
    const L = J.shoulderL * 2, R = J.shoulderR * 2, hl = J.hipL * 2, hr = J.hipR * 2, mx = (xy[L] + xy[R]) / 2, my = (xy[L + 1] + xy[R + 1]) / 2, sw = len(xy[R] - xy[L], xy[R + 1] - xy[L + 1]);
    const seen = xy[hl + 1] < EDGE && xy[hr + 1] < EDGE && c[J.hipL] > .2 && c[J.hipR] > .2, raw = Math.max(.03, seen ? .5 * (len(mx - (xy[hl] + xy[hr]) / 2, my - (xy[hl + 1] + xy[hr + 1]) / 2) + 1.3 * sw) : 1.3 * sw);
    const first = 1 / ++this.n; this.s += (raw - this.s) * Math.max(1 - Math.exp(-D), first); const a = Math.max(1 - Math.exp(-D / .25), first), b = Math.max(1 - Math.exp(-D / .8), first); this.nx += (mx - this.nx) * a; this.ny += (my - this.ny) * a;
    const s = this.s; for (let i = 0; i < 17; i++) { const q = i * 2; v[q] = (xy[q] - was[q]) / D / s; v[q + 1] = (xy[q + 1] - was[q + 1]) / D / s; p[q] = (xy[q] - this.nx) / s; p[q + 1] = (xy[q + 1] - this.ny) / s; }
    for (let i = 0; i < 8; i++) for (let e = 0; e < 2; e++) { const q = i * 2 + e, x = xy[LEGS[i] * 2 + e]; leg[q] += (x - leg[q]) * b; d[q] = (x - leg[q]) / s; }
    this.#tips(f.tip, D); this.step = Math.min(3, Math.max(-2, D * 30 - 1)); this.mvx = (v[L] + v[R]) / 2; this.mvy = (v[L + 1] + v[R + 1]) / 2;
  }
  /** Where the tips of the sticks are. */
  #tips(tip, D) {
    const { xy, p, o, ov, oc, held, last, has, h } = this, s = this.s, a = Math.max(1 - Math.exp(-D / .4), 1 / this.n);
    for (let q = 0; q < 2; q++) {
      const c = tip ? tip[q * 3 + 2] : 0, ok = c >= SURE, k = (7 + q) * 2, w = (5 + q) * 2, e = (3 + q) * 2, i = q * 2; h[q] += (c - h[q]) * a; const real = h[q] > HELD && (has[q] || ok); ov[i] = ov[i + 1] = 0;
      if (ok) { const x = (tip[q * 3] - xy[k]) / s, y = (tip[q * 3 + 1] - xy[k + 1]) / s; if (real && has[q]) { ov[i] = (x - last[i]) / D; ov[i + 1] = (y - last[i + 1]) / D; } last[i] = x; last[i + 1] = y; has[q] = 1; }
      held[q] = real ? 1 : 0; oc[q] = real ? c : 0; if (real) { o[i] = last[i]; o[i + 1] = last[i + 1]; } else { o[i] = GHOST[0] * (p[w] - p[e]) + GHOST[1] * (p[k] - p[w]) - (q ? GHOST[2] : -GHOST[2]); o[i + 1] = GHOST[0] * (p[w + 1] - p[e + 1]) + GHOST[1] * (p[k + 1] - p[w + 1]); }
    }
  }
  /** Inputs of hand q (0 left, 1 right) into o. pads: ten numbers, the places of the five pads in s from the neck; known: from a soundcheck. */
  hand(q, o, pads, known) {
    const { v, p, c, out } = this, m = q ? 1 : -1, h = 7 + q, w = 5 + q, e = 3 + q, u = 1 - q; let n = 0;
    n = two(o, n, p, h, m, 4); n = two(o, n, p, w, m, 4); n = two(o, n, p, e, m, 4); n = two(o, n, v, h, m / 4, 3, .25); n = two(o, n, v, w, m / 4, 3, .25); n = two(o, n, v, e, m / 4, 3, .25); o[n++] = c[h]; o[n++] = c[w]; o[n++] = c[e]; o[n++] = out[h]; n = two(o, n, p, 7 + u, m, 4); n = two(o, n, v, 7 + u, m / 4, 3, .25); n = two(o, n, v, 5 + u, m / 4, 3, .25); o[n++] = c[7 + u]; n = two(o, n, p, 0, m, 4); o[n++] = cl(v[1] / 4, 3); o[n++] = cl(this.mvx * m / 4, 3); o[n++] = cl(this.mvy / 4, 3); n = two(o, n, p, 1 + q, m, 4);
    const kn = 11 + q; o[n++] = cl((p[h * 2] - p[kn * 2]) * m, 4); o[n++] = cl(p[h * 2 + 1] - p[kn * 2 + 1], 4); o[n++] = cl(p[(9 + q) * 2 + 1], 4); o[n++] = this.step; n = two(o, n, this.o, q, m, 3); n = two(o, n, this.ov, q, m / 4, 3, .25); o[n++] = this.oc[q]; o[n++] = this.held[q]; const x = p[h * 2] + this.o[q * 2], y = p[h * 2 + 1] + this.o[q * 2 + 1];
    for (let i = 0; i < 5; i++) { o[n++] = cl((x - pads[i * 2]) * m, 4); o[n++] = cl(y - pads[i * 2 + 1], 4); } o[n] = known ? 1 : 0;
  }
  /** Inputs of leg q into o. knees: the feet are not to be looked at. */
  foot(q, o, knees) {
    const { v, p, d, c, out } = this, m = q ? 1 : -1, u = 1 - q, hip = 9 + q, kn = 11 + q, an = 13 + q, to = 15 + q; let n = 0;
    for (let i = 0; i < 4; i++) { o[n++] = cl(d[(i * 2 + q) * 2] * m * 8, 3); o[n++] = cl(d[(i * 2 + q) * 2 + 1] * 8, 3); } for (let i = 0; i < 4; i++) { const j = 9 + i * 2 + q; o[n++] = cl(v[j * 2] * m, 4); o[n++] = cl(v[j * 2 + 1], 4); }
    for (let i = 1; i < 4; i++) { const j = 9 + i * 2 + q; o[n++] = cl((p[j * 2] - p[hip * 2]) * m, 4); o[n++] = cl(p[j * 2 + 1] - p[hip * 2 + 1], 4); } o[n++] = c[kn]; o[n++] = c[an]; o[n++] = c[to]; o[n++] = out[kn]; o[n++] = out[an]; o[n++] = out[to];
    o[n++] = cl(v[(11 + u) * 2 + 1], 4); for (let i = 13; i < 16; i += 2) { o[n++] = cl(v[(i + u) * 2] * m, 4); o[n++] = cl(v[(i + u) * 2 + 1], 4); } for (let i = 1; i < 4; i++) o[n++] = cl(d[(i * 2 + u) * 2 + 1] * 8, 3);
    o[n++] = cl(v[(7 + q) * 2 + 1] / 4, 3); o[n++] = cl(v[(7 + u) * 2 + 1] / 4, 3); o[n++] = cl(this.mvx * m, 4); o[n++] = cl(this.mvy, 4); o[n++] = cl(v[1], 4); o[n++] = this.step;
    if (knees) { for (const i of FOOT) o[i] = 0; for (const i of GONE) o[i] = 1; }
  }
}
