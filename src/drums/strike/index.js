import { DRUM_LANES, KICK, HAND_LANES } from '../lanes.js';
import { J } from '../joints.js';
import { Body, SHOULDER } from './features.js';
import { Heap, Net, unpack } from './net.js';
import { Gestures } from './gestures.js';
import * as TRAINED from './weights.js';
export { fitSoundcheck } from './fit.js';
/**
 * The strike model: joints in, hits out. A small causal net per limb says in every picture how likely it is that a hit has happened since the last one, when exactly (between pictures),
 * on which pad and how hard. Trained by tools/drums/train on a simulated drummer; causal, so the same pictures always give the same hits.
 *
 *   const s = createStrike({ fit?, lefty?, double? })
 *   s.push(frame)      joints frame of the eyes → list of events, valid until the next push: {type:'hit', time, lane, velocity, limb, where, conf, source:'camera', at:[x, y]}, {type:'star'|'power', time, source}
 *   s.setKick(mode)    'auto' | 'foot' | 'knee' | 'key' (= the camera reports no kicks).   s.kick = what is really used now: 'foot' | 'knee' | 'key'
 *   s.fit = fit        what fitSoundcheck() learned about this player, or null
 *   s.setLefty(on)     kick with the left foot, pads mirrored.   s.setDouble(on)  the other foot kicks as well
 *   s.reset()          forget what was seen (new camera, new song)
 */
const NONE = Object.freeze([]), LOST = 400, TAU = .12, GAP = 55, REST = 1.6, SEE = .35, unpacked = new WeakMap(), parts = (m) => { let u = unpacked.get(m); if (!u) unpacked.set(m, u = unpack(m)); return u; };
/** The pads where a player without a soundcheck is expected to have them, in s from the neck. */
export const homes = (lefty) => { const p = new Float64Array(10); for (let i = 0; i < HAND_LANES; i++) { p[i * 2] = DRUM_LANES[i].air[0] * SHOULDER * (lefty ? -1 : 1); p[i * 2 + 1] = DRUM_LANES[i].air[1] * SHOULDER; } return p; };
export const createStrike = (o) => new Strike(o);

/** One hand or one foot: its net and the count of what it still owes. */
class Limb {
  constructor(T, heap, tune, side, foot) { this.net = new Net(T, heap); this.on = tune.on; this.head = tune.head; this.side = side; this.foot = foot; this.name = foot ? 'kick' : side ? 'R' : 'L'; this.reset(); }
  reset() { this.net.reset(); this.sum = 0; this.last = -1e12; }
  /** Probabilities add up; at `on` the hit goes out and one is taken off again, so a doubtful hit spread over two pictures is still one hit. more: extra certainty asked for because the player rests. True when there is one: read .time and .sure. */
  step(t, dt, more) {
    const y = this.net.run(), p = 1 / (1 + Math.exp(-y[this.head])); this.sum = this.sum * Math.exp(-dt / TAU) + p; const on = Math.min(.95, this.on + more); if (this.sum < on) return false; const tb = t + Math.min(1.5, Math.max(-4, y[3])) * 50;
    if (tb - this.last < GAP) { this.sum = Math.min(this.sum, on * .9); return false; } this.time = tb; this.sure = Math.min(1, this.sum); this.sum -= 1; this.last = tb; return true;
  }
}

class Strike {
  #fit = null; #mode = 'auto'; #feet = 0; #knees = 0; #seen = 0; #lefty = false; #double = false; #out = []; #ring = { t: new Float64Array(16), p: new Float64Array(64), n: 0 }; #t = 0; #hit = -1e12;
  constructor({ weights = TRAINED, fit = null, lefty = false, double = false, plain = false } = {}) {
    this.body = new Body(); this.signs = new Gestures(); const H = parts(weights.HAND), F = parts(weights.FOOT), { hand, foot } = weights.TUNE; const heap = new Heap([H, H, F, F], plain); this.simd = heap.simd; this.hands = [new Limb(H, heap, hand, 0, false), new Limb(H, heap, hand, 1, false)]; this.feet = [new Limb(F, heap, foot, 0, true), new Limb(F, heap, foot, 1, true)];
    this.#lefty = lefty; this.#double = double; this.pads = homes(lefty); this.fit = fit; this.trained = weights.TUNE; this.calm = weights.TUNE.calm || 0;
  }
  get fit() { return this.#fit; }
  /** A fit from before the kit was spread out (version 1) still knows the player's loudness, but not where the pads hang now. */
  set fit(f) { if (f && !(f.version >= 2)) f = { ...f, places: null, pads: null }; const p = f?.places; this.#fit = f || null; this.known = p?.length === 10 && !!f.lefty === this.#lefty; this.pads = this.known ? Float64Array.from(p) : homes(this.#lefty); this.gain = f?.gain > 0 ? f.gain : 1; this.kickMs = Number.isFinite(f?.kickMs) ? f.kickMs : 0; }
  /** What the kick listens to now. */
  get kick() { return this.#mode !== 'auto' ? this.#mode : this.#feet > .5 ? 'foot' : this.#knees > .5 ? 'knee' : this.#seen ? 'key' : 'foot'; }
  setKick(mode) { this.#mode = ['foot', 'knee', 'key'].includes(mode) ? mode : 'auto'; }
  setLefty(on) { if (!!on === this.#lefty) return; this.#lefty = !!on; this.fit = this.#fit; for (const f of this.feet) f.reset(); }
  setDouble(on) { this.#double = !!on; }
  reset() { this.body.reset(); this.signs.reset(); for (const l of this.hands) l.reset(); for (const l of this.feet) l.reset(); this.#ring.n = 0; this.#t = 0; this.#seen = 0; this.#hit = -1e12; }
  push(f) {
    if (!f.ok) { if (this.#t && f.t - this.#t > LOST) this.reset(); return NONE; } if (this.#t && f.t - this.#t > LOST) this.reset(); if (this.#t && f.t <= this.#t) return NONE; this.#t = f.t;
    const b = this.body, out = this.#out, r = this.#ring; out.length = 0; b.push(f); const dt = b.dt, k = r.n++ & 15; r.t[k] = f.t; for (let q = 0; q < 2; q++) { r.p[k * 4 + q * 2] = b.p[(7 + q) * 2]; r.p[k * 4 + q * 2 + 1] = b.p[(7 + q) * 2 + 1]; }
    const more = this.calm * (1 - Math.exp(Math.min(0, this.#hit - f.t) / 1000 / REST));      // who has not hit anything for a while probably talks or scratches: be surer about the first hit
    this.#look(f, dt); for (const h of this.hands) { b.hand(h.side, h.net.x, this.pads, this.known); if (h.step(f.t, dt, more)) out.push(this.#hand(h)); }
    const mode = this.kick; if (mode !== 'key') for (const l of this.feet) { if (!this.#double && l.side === (this.#lefty ? 1 : 0)) continue; b.foot(l.side, l.net.x, mode === 'knee'); if (l.step(f.t, dt, more)) out.push(this.#foot(l)); }
    if (out.length) this.#hit = f.t;
    const g = this.signs.push(f, b, Math.max(this.hands[0].last, this.hands[1].last)); if (g) out.push({ type: g, time: f.t, source: 'camera' }); return out.length ? out : NONE;
  }
  /** Which joints of the kicking leg the camera has seen lately. */
  #look(f, dt) { const q = this.#lefty ? 0 : 1, k = f.kp, A = f.w && f.h ? f.w / f.h : 16 / 9, a = 1 - Math.exp(-dt / .8), see = (i) => k[i * 3 + 2] > SEE && k[i * 3 + 1] < .985 && k[i * 3] > .01 && k[i * 3] < A - .01 ? 1 : 0, foot = see(J.ankleL + q), knee = see(J.kneeL + q); if (!this.#seen++) { this.#feet = foot; this.#knees = knee; } this.#feet += (foot - this.#feet) * a; this.#knees += (knee - this.#knees) * a; }
  #hand(h) {
    const y = h.net.y, where = new Float32Array(HAND_LANES), r = this.#ring; let top = -1e9, sum = 0, lane = 0; for (let i = 0; i < HAND_LANES; i++) if (y[5 + i] > top) { top = y[5 + i]; lane = i; } for (let i = 0; i < HAND_LANES; i++) sum += where[i] = Math.exp(y[5 + i] - top); for (let i = 0; i < HAND_LANES; i++) where[i] /= sum;
    let best = 0, d = 1e12; for (let i = Math.max(0, r.n - 16); i < r.n; i++) { const e = Math.abs(r.t[i & 15] - h.time); if (e < d) { d = e; best = i & 15; } } return { type: 'hit', time: h.time, lane, velocity: Math.min(1, Math.max(.05, y[10] * this.gain)), limb: h.name, where, conf: h.sure, source: 'camera', at: [r.p[best * 4 + h.side * 2], r.p[best * 4 + h.side * 2 + 1]] };
  }
  #foot(l) { return { type: 'hit', time: l.time - this.kickMs, lane: KICK, velocity: Math.min(1, Math.max(.05, l.net.y[5])), limb: 'kick', conf: l.sure, source: 'camera' }; }
}
