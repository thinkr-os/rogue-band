import { DRUM_LANES } from '../../drums/lanes.js';
import { J, JOINT_COUNT } from '../../drums/joints.js';
import { Body as Feel } from '../../drums/strike/features.js';
/** Pure geometry: where the player is in the picture and where the kit hangs around them. Units are picture heights, x mirrored, y down (see docs/DRUMS.md). */
export const SEE = .35;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
/** The two joints that make one end of a limb; the better seen one wins, so a lost knuckle falls back to the wrist and a lost toe to the ankle. */
const ENDS = { handL: [J.handL, J.wristL], handR: [J.handR, J.wristR], footL: [J.toeL, J.ankleL], footR: [J.toeR, J.ankleR] };

/** 'foot' | 'knee' | 'key' | 'self' (to nothing, it plays itself): what the kick listens to, from the setting and what the camera has seen lately. */
export const kickMode = (setting, seen = {}) => setting && setting !== 'auto' ? setting : seen.feet ? 'foot' : seen.knees ? 'knee' : 'key';

/**
 * The player's body, steadied for drawing (never for judging). `places` = learned pad centres {lane: [x, y]} in shoulder widths from the point
 * between the shoulders, as in DRUM_LANES[].air; anything missing hangs there.
 */
export class Body {
  constructor({ lefty = false, places = null } = {}) { this.kp = new Float32Array(JOINT_COUNT * 3); this.lefty = lefty; this.places = places; this.neck = { x: .9, y: .32 }; this.sw = .2; this.aspect = 16 / 9; this.seen = false; this.t = 0; this.fresh = true; this.feel = new Feel(); this.off = new Float32Array(4); }
  /** Two jobs: joints follow fast moves at once and settle when they are slow; the kit only follows where the body has really gone. */
  update(f) {
    const dt = this.fresh ? 1 : clamp((f.t - this.t) / 1000, 0, .5); this.t = f.t; this.aspect = f.w && f.h ? f.w / f.h : this.aspect; this.seen = !!f.ok; const k = f.kp, o = this.kp; if (!f.ok) { for (let i = 0; i < JOINT_COUNT; i++) o[i * 3 + 2] *= .8; return this; }
    for (let i = 0; i < JOINT_COUNT; i++) { const a = i * 3, dx = k[a] - o[a], dy = k[a + 1] - o[a + 1], far = Math.hypot(dx, dy), m = this.fresh || o[a + 2] < .1 ? 1 : clamp(.35 + far * 14); o[a] += dx * m; o[a + 1] += dy * m; o[a + 2] = k[a + 2]; }
    const F = this.feel; if (F.n && f.t - F.t > 400) F.reset(); F.push(f); for (let q = 0; q < 2; q++) { const i = q * 2, tx = F.o[i] * F.s, ty = F.o[i + 1] * F.s, m = this.fresh ? 1 : clamp(.25 + Math.hypot(tx - this.off[i], ty - this.off[i + 1]) * 9); this.off[i] += (tx - this.off[i]) * m; this.off[i + 1] += (ty - this.off[i + 1]) * m; }
    const L = J.shoulderL * 3, R = J.shoulderR * 3; if (Math.min(k[L + 2], k[R + 2]) > SEE) {
      const w = Math.max(.03, Math.abs(k[R] - k[L]), Math.hypot(k[R] - k[L], k[R + 1] - k[L + 1]) * .9), s = this.fresh ? 1 : 1 - Math.exp(-dt / .3), q = this.fresh ? 1 : 1 - Math.exp(-dt / 1.1);
      this.neck.x += ((k[L] + k[R]) / 2 - this.neck.x) * s; this.neck.y += ((k[L + 1] + k[R + 1]) / 2 - this.neck.y) * s; this.sw += (w - this.sw) * q; this.fresh = false;
    }
    return this;
  }
  joint(i) { const a = i * 3; return { x: this.kp[a], y: this.kp[a + 1], c: this.kp[a + 2] }; }
  end(name) { const [a, b] = ENDS[name], p = this.joint(a), q = this.joint(b); return p.c >= Math.min(SEE, q.c) ? p : q; }
  /** The stick in hand q (0 left, 1 right): from the fist to the tip that has to land on the drum. held: a real one, seen by the camera; else the one that carries on from the arm, which is what counts then. */
  stick(q) { const h = this.end(q ? 'handR' : 'handL'); return { x: h.x, y: h.y, tx: h.x + this.off[q * 2], ty: h.y + this.off[q * 2 + 1], c: h.c, held: !!this.feel.held[q] }; }
  /** Centre and half size of a pad in the picture. */
  pad(lane) { const h = this.places?.[lane] || DRUM_LANES[lane].air, m = this.lefty && !this.places?.[lane] ? -1 : 1, cym = lane === 1 || lane === 3; return { x: this.neck.x + h[0] * m * this.sw, y: this.neck.y + h[1] * this.sw, rx: this.sw * (cym ? .56 : .5), ry: this.sw * (cym ? .15 : .2) }; }
  /** 0..1: how much a stick is over a pad, for lighting it. */
  over(lane) { const p = this.pad(lane); let best = 0; for (let q = 0; q < 2; q++) { const h = this.stick(q); if (h.c < SEE) continue; best = Math.max(best, clamp(1.45 - Math.hypot((h.tx - p.x) / (p.rx * 1.25), (h.ty - p.y) / (p.rx * 1.05)))); } return best; }
  /** Where the kick shows itself. */
  kick(mode) { const S = this.lefty ? 'L' : 'R', f = this.end('foot' + S), k = this.joint(J['knee' + S]); if (mode === 'foot' && f.c > SEE) return { x: f.x, y: Math.min(.985, f.y + this.sw * .1), rx: this.sw * .55, ok: true }; if (mode === 'knee' && k.c > SEE) return { x: k.x, y: k.y, rx: this.sw * .4, ok: true }; return { x: this.neck.x, y: .95, rx: this.sw * .6, ok: false }; }
}
