import { DRUM_LANES, KICK, HAND_LANES } from '../lanes.js';
import { J } from '../joints.js';
import { Body, SHOULDER } from './features.js';
import { Heap, Net, unpack } from './net.js';
import { Gestures } from './gestures.js';
import * as TRAINED from './weights.js';
export { fitSoundcheck, asked } from './fit.js';
/**
 * The strike model: joints in, hits out. A small causal net per limb says in every picture how likely it is that a hit has happened since the last one, when exactly (between pictures),
 * on which pad and how hard. Trained by tools/drums/train on a simulated drummer; causal, so the same pictures always give the same hits.
 *
 *   const s = createStrike({ fit?, lefty?, double? })
 *   s.push(frame)      joints frame of the eyes → list of events, valid until the next push: {type:'hit', id, time, lane, velocity, limb, where, conf, source:'camera', at:[x, y]}, {type:'star'|'power', time, source}
 *   s.expect(f)        f(ms, kick) → 0..1: how much a hit around that moment is waited for (f or its answer null = nobody knows). Then a small stroke is enough where a note is due, and the stroke is reported while the hand is
 *                      still on its way down ({early: true}), so that the drum sounds in time. Its exact moment follows as {type:'settle', id, time, velocity}. Between the notes a hit has to be a little surer than when nobody knows (tune.on, tune.free).
 *                      f gets a third number, how many hits of this very picture have already gone out: with one note due and one hand on it, the other hand is not waited for
 *   s.learn(lane, at)  the song asked for this pad and the hand came down at `at` (of a hit): while expect() is on, the kit follows the hands, because a player looks at the song and not at the mirror.
 *                      Never further than half way to a neighbour, and without a song it hangs where it is drawn again
 *   s.setKick(mode)    'auto' | 'foot' | 'knee' | 'key' (= the camera reports no kicks) | 'self' (the game plays them, the same here).   s.kick = what is really used now: 'foot' | 'knee' | 'key'
 *   s.fit = fit        what fitSoundcheck() learned about this player, or null
 *   s.setLefty(on)     kick with the left foot, pads mirrored.   s.setDouble(on)  the other foot kicks as well
 *   s.reset()          forget what was seen (new camera, new song)
 */
const NONE = Object.freeze([]), LOST = 400, TAU = .12, GAP = 55, REST = 1.6, SEE = .35, HIT = 1, EARLY = 2, SETTLE = 3, SAME = 130, SLIP = .5, ODD = 1.05, TWIN = 90, SHY = .2, sig = (x) => 1 / (1 + Math.exp(-x)), unpacked = new WeakMap(), parts = (m) => { let u = unpacked.get(m); if (!u) unpacked.set(m, u = unpack(m)); return u; };
/** The pads where a player without a soundcheck is expected to have them, in s from the neck. */
export const homes = (lefty) => { const p = new Float64Array(10); for (let i = 0; i < HAND_LANES; i++) { p[i * 2] = DRUM_LANES[i].air[0] * SHOULDER * (lefty ? -1 : 1); p[i * 2 + 1] = DRUM_LANES[i].air[1] * SHOULDER; } return p; };
export const createStrike = (o) => new Strike(o);

/** One hand or one foot: its net and the count of what it still owes. */
class Limb {
  constructor(T, heap, tune, side, foot) { this.net = new Net(T, heap); this.on = tune.on; this.free = tune.free ?? tune.on; this.head = tune.head; this.soon = tune.soon || 0; this.lift = tune.lift || [0, 0]; this.side = side; this.foot = foot; this.shift = 0; this.name = foot ? 'kick' : side ? 'R' : 'L'; this.reset(); }
  reset() { this.net.reset(); this.sum = this.sum0 = 0; this.last = -1e12; this.told = 0; }
  /** How likely a hit is right now, for who goes first. */
  get eager() { const y = this.net.y; return Math.max(this.sum + sig(y[this.head]), this.sum0 + sig(y[0])); }
  /** Probabilities add up; at `on` (`free` while nobody knows what is asked for: on the practice pad every hit is meant) the hit goes out and one is taken off again, so a doubtful hit spread over two pictures is still one hit. more: extra certainty asked for because the player rests. want: see expect(). taken: hits of this picture so far. twin: when the other hand hit last; at the same moment and with no note left, this is most likely the same stroke of a player whose hands move together.
   * HIT (read .time and .sure), EARLY = one that is about to happen, SETTLE = now it has, or 0. */
  step(t, dt, more, want, taken = 0, twin = -1e12) {
    const y = this.net.y, fade = Math.exp(-dt / TAU), tb = t + Math.min(2, Math.max(-4, y[3])) * 50, know = want === null ? null : want(tb - this.shift, this.foot, taken), due = know || 0, on = Math.min(.95, (know === null ? this.free : this.on) + more * (1 - due) + (know === 0 && Math.abs(tb - twin) < TWIN ? SHY : 0)); this.sum = this.sum * fade + sig(y[this.head] + this.lift[1] * due); if (this.told && t - this.time > SAME) this.told = 0;
    if (this.sum >= on) {
      if (this.told && Math.abs(tb - this.time) < SAME) { this.told = 0; this.sum = this.sum0 = 0; this.time = this.last = tb; return SETTLE; }
      if (tb - this.last < GAP) { this.sum = Math.min(this.sum, on * .9); return 0; } this.time = tb; this.sure = Math.min(1, this.sum); this.sum = due > 0 ? 0 : this.sum - 1; this.sum0 = 0; this.last = tb; return HIT;
    }
    this.sum0 = due > 0 && this.soon ? this.sum0 * fade + due * sig(y[0] + this.lift[0]) : this.sum0 * fade; if (this.sum0 < this.soon || !this.soon || this.told || tb - this.last < GAP) return 0; this.time = this.last = tb; this.sure = Math.min(1, this.sum0); this.sum0 = 0; this.told = 1; return EARLY;
  }
}

class Strike {
  #fit = null; #mode = 'auto'; #feet = 0; #knees = 0; #seen = 0; #lefty = false; #double = false; #out = []; #ring = { t: new Float64Array(16), p: new Float64Array(64), n: 0 }; #t = 0; #hit = -1e12; #want = null; #id = 0; #base = null; #slip = new Float64Array(15);
  constructor({ weights = TRAINED, fit = null, lefty = false, double = false, plain = false } = {}) {
    this.body = new Body(); this.signs = new Gestures(); const H = parts(weights.HAND), F = parts(weights.FOOT), { hand, foot } = weights.TUNE; const heap = new Heap([H, H, F, F], plain); this.simd = heap.simd; this.hands = [new Limb(H, heap, hand, 0, false), new Limb(H, heap, hand, 1, false)]; this.feet = [new Limb(F, heap, foot, 0, true), new Limb(F, heap, foot, 1, true)];
    this.#lefty = lefty; this.#double = double; this.pads = homes(lefty); this.fit = fit; this.trained = weights.TUNE; this.calm = weights.TUNE.calm || 0;
  }
  get fit() { return this.#fit; }
  /** An older fit (2: the kit was meant for fists, 1: it hung closer together) still knows the player's loudness, but not where the pads hang now. */
  set fit(f) { if (f && !(f.version >= 3)) f = { ...f, places: null, pads: null }; const p = f?.places; this.#fit = f || null; this.known = p?.length === 10 && !!f.lefty === this.#lefty; this.#base = this.known ? Float64Array.from(p) : homes(this.#lefty); this.pads = Float64Array.from(this.#base); this.#slip.fill(0); this.gain = f?.gain > 0 ? f.gain : 1; this.kickMs = Number.isFinite(f?.kickMs) ? f.kickMs : 0; for (const l of this.feet) l.shift = this.kickMs; }
  /** What the kick listens to now. */
  get kick() { return this.#mode !== 'auto' ? this.#mode : this.#feet > .5 ? 'foot' : this.#knees > .5 ? 'knee' : this.#seen ? 'key' : 'foot'; }
  setKick(mode) { this.#mode = mode === 'self' ? 'key' : ['foot', 'knee', 'key'].includes(mode) ? mode : 'auto'; }
  setLefty(on) { if (!!on === this.#lefty) return; this.#lefty = !!on; this.fit = this.#fit; for (const f of this.feet) f.reset(); }
  setDouble(on) { this.#double = !!on; }
  expect(f) { this.#want = f || null; this.#hang(); }
  learn(lane, at) {
    if (!at || !(lane >= 0 && lane < HAND_LANES)) return; const m = this.#slip, i = lane * 3, x = at[0] - this.#base[lane * 2], y = at[1] - this.#base[lane * 2 + 1]; if (!(Math.hypot(x, y) < ODD)) return;
    const w = Math.max(.09, 1 / (m[i + 2] + 1)); m[i] += (x - m[i]) * w; m[i + 1] += (y - m[i + 1]) * w; m[i + 2]++; this.#hang();
  }
  /** Pads = where they are drawn + how far this player's hands are off, pad by pad; one that was seldom asked for goes with the others. */
  #hang() {
    const m = this.#slip, b = this.#base, p = this.pads; let n = 0, gx = 0, gy = 0; for (let l = 0; l < HAND_LANES; l++) { const k = Math.min(12, m[l * 3 + 2]); n += k; gx += m[l * 3] * k; gy += m[l * 3 + 1] * k; } this.near = this.#want !== null && n >= 12; gx /= n + 6; gy /= n + 6;
    for (let l = 0; l < HAND_LANES; l++) { const k = m[l * 3 + 2] / (m[l * 3 + 2] + 3), x = m[l * 3] * k + gx * (1 - k), y = m[l * 3 + 1] * k + gy * (1 - k), far = this.#want === null ? 0 : Math.min(1, SLIP / (Math.hypot(x, y) || 1)); p[l * 2] = b[l * 2] + x * far; p[l * 2 + 1] = b[l * 2 + 1] + y * far; }
  }
  reset() { this.body.reset(); this.signs.reset(); for (const l of this.hands) l.reset(); for (const l of this.feet) l.reset(); this.#ring.n = 0; this.#t = 0; this.#seen = 0; this.#hit = -1e12; }
  push(f) {
    if (!f.ok) { if (this.#t && f.t - this.#t > LOST) this.reset(); return NONE; } if (this.#t && f.t - this.#t > LOST) this.reset(); if (this.#t && f.t <= this.#t) return NONE; this.#t = f.t;
    const b = this.body, out = this.#out, r = this.#ring; out.length = 0; b.push(f); const dt = b.dt, k = r.n++ & 15; r.t[k] = f.t; for (let q = 0; q < 2; q++) { r.p[k * 4 + q * 2] = b.p[(7 + q) * 2] + b.o[q * 2]; r.p[k * 4 + q * 2 + 1] = b.p[(7 + q) * 2 + 1] + b.o[q * 2 + 1]; }
    const more = this.calm * (1 - Math.exp(Math.min(0, this.#hit - f.t) / 1000 / REST));      // who has not hit anything for a while probably talks or scratches: be surer about the first hit
    this.#look(f, dt); for (const h of this.hands) { b.hand(h.side, h.net.x, this.pads, this.known || this.near); h.net.run(); }
    const first = this.hands[1].eager > this.hands[0].eager ? 1 : 0; for (let i = 0, n = 0; i < 2; i++) { const h = this.hands[i ? 1 - first : first], k = h.step(f.t, dt, more, this.#want, n, this.hands[1 - h.side].last); if (k === SETTLE) out.push(this.#settle(h)); else if (k) { n++; out.push(this.#hand(h, k)); } }
    const mode = this.kick; if (mode !== 'key') for (const l of this.feet) { if (!this.#double && l.side === (this.#lefty ? 1 : 0)) continue; b.foot(l.side, l.net.x, mode === 'knee'); l.net.run(); const k = l.step(f.t, dt, more, this.#want); if (k) out.push(k === SETTLE ? this.#settle(l) : this.#foot(l, k)); }
    if (out.length) this.#hit = f.t;
    const g = this.signs.push(f, b, Math.max(this.hands[0].last, this.hands[1].last)); if (g) out.push({ type: g, time: f.t, source: 'camera' }); return out.length ? out : NONE;
  }
  /** Which joints of the kicking leg the camera has seen lately. */
  #look(f, dt) { const q = this.#lefty ? 0 : 1, k = f.kp, A = f.w && f.h ? f.w / f.h : 16 / 9, a = 1 - Math.exp(-dt / .8), see = (i) => k[i * 3 + 2] > SEE && k[i * 3 + 1] < .985 && k[i * 3] > .01 && k[i * 3] < A - .01 ? 1 : 0, foot = see(J.ankleL + q), knee = see(J.kneeL + q); if (!this.#seen++) { this.#feet = foot; this.#knees = knee; } this.#feet += (foot - this.#feet) * a; this.#knees += (knee - this.#knees) * a; }
  /** Where the tip of the stick was at that moment, in s from the neck. */
  #at(h) { const r = this.#ring; let best = 0, d = 1e12; for (let i = Math.max(0, r.n - 16); i < r.n; i++) { const e = Math.abs(r.t[i & 15] - h.time); if (e < d) { d = e; best = i & 15; } } return [r.p[best * 4 + h.side * 2], r.p[best * 4 + h.side * 2 + 1]]; }
  #settle(l) { return { type: 'settle', id: l.id, time: l.time - (l.foot ? this.kickMs : 0), lane: l.lane, velocity: Math.min(1, Math.max(.05, l.foot ? l.net.y[5] : l.net.y[10] * this.gain)), source: 'camera', at: l.foot ? null : this.#at(l) }; }
  #hand(h, k) {
    const y = h.net.y, where = new Float32Array(HAND_LANES); let top = -1e9, sum = 0, lane = 0; for (let i = 0; i < HAND_LANES; i++) if (y[5 + i] > top) { top = y[5 + i]; lane = i; } for (let i = 0; i < HAND_LANES; i++) sum += where[i] = Math.exp(y[5 + i] - top); for (let i = 0; i < HAND_LANES; i++) where[i] /= sum;
    h.lane = lane; return { type: 'hit', id: h.id = ++this.#id, early: k === EARLY, time: h.time, lane, velocity: Math.min(1, Math.max(.05, y[10] * this.gain)), limb: h.name, where, conf: h.sure, source: 'camera', at: this.#at(h) };
  }
  #foot(l, k) { l.lane = KICK; return { type: 'hit', id: l.id = ++this.#id, early: k === EARLY, time: l.time - this.kickMs, lane: KICK, velocity: Math.min(1, Math.max(.05, l.net.y[5])), limb: 'kick', conf: l.sure, source: 'camera' }; }
}
