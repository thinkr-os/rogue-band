import { J } from '../../drums/joints.js';
import { SEE } from './body.js';
/**
 * The setup checklist and the watchman in the song. Pure: feed them joints frames and a clock, read plain words. Ticks are slow to come off,
 * so the list does not flicker while the player shuffles about.
 */
const ON = 450, OFF = 1100, at = (f, i) => ({ x: f.kp[i * 3], y: f.kp[i * 3 + 1], c: f.kp[i * 3 + 2] }), sees = (p, m = 0) => p.c > SEE && p.y < 1 - m && p.y > m;
export const inShot = (f, p, m = .015) => p.c > SEE && p.x > m && p.x < f.w / f.h - m && p.y > m && p.y < 1 - m;

/** One look at one frame: every fact the checklist and the watchman need. */
export function look(f) {
  const n = at(f, J.nose), sl = at(f, J.shoulderL), sr = at(f, J.shoulderR), hl = at(f, J.hipL), hr = at(f, J.hipR), A = f.w / f.h, torso = sl.c > SEE && sr.c > SEE;
  const o = { person: !!f.ok && (torso || n.c > SEE), torso, aspect: A, sw: torso ? Math.max(Math.abs(sr.x - sl.x), Math.hypot(sr.x - sl.x, sr.y - sl.y) * .9) : 0, x: torso ? (sl.x + sr.x) / 2 : n.x, head: sees(n, .035), hips: hl.c > SEE && hr.c > SEE && Math.max(hl.y, hr.y) < 1.02 };
  o.handL = inShot(f, at(f, J.handL)) || inShot(f, at(f, J.wristL)); o.handR = inShot(f, at(f, J.handR)) || inShot(f, at(f, J.wristR)); o.kneeL = inShot(f, at(f, J.kneeL)); o.kneeR = inShot(f, at(f, J.kneeR)); o.footL = inShot(f, at(f, J.ankleL)) && at(f, J.toeL).c > SEE * .7; o.footR = inShot(f, at(f, J.ankleR)) && at(f, J.toeR).c > SEE * .7;
  o.up = torso && sees(n) && [J.wristL, J.wristR].every(i => { const w = at(f, i); return w.c > SEE && w.y < n.y - o.sw * .22; }); return o;
}

export const CHECKS = [['body', 'All of you'], ['hands', 'Both hands'], ['feet', 'The kick foot'], ['light', 'Enough light'], ['range', 'The right distance']];
/** kick: the setting. In 'key' and 'self' the foot does not matter. */
const footless = (kick) => kick === 'key' || kick === 'self';
export class Checklist {
  constructor({ kick = 'auto', lefty = false } = {}) { this.kick = kick; this.lefty = lefty; this.items = CHECKS.map(([id, name]) => ({ id, name, ok: false, part: false, text: '', since: 0, want: null })); this.person = false; this.advice = ''; this.goodSince = 0; this.seen = { hands: false, knees: false, feet: false }; this.gone = 0; }
  get(id) { return this.items.find(i => i.id === id); }
  /** Everything ticked, or good enough to play with: the knee or a key can stand in for the foot. */
  get ok() { return this.person && this.items.every(i => i.ok || i.part); }
  /** A fact has to hold for a moment before the list believes it, and much longer before a tick comes off again. */
  #set(id, now, good, text, part = false) {
    const i = this.get(id), k = good ? 'ok' : part ? 'part' : 'bad'; if (i.want !== k) { i.want = k; i.since = now; } if (now - i.since < (k !== 'bad' ? ON : i.settled ? OFF : ON * 2)) return;
    i.ok = good; i.part = !good && part; i.text = good ? '' : text; i.settled = true;
  }
  /** env: {light: 0..1 mean brightness or null, contrast, fps, busy: the camera is fast enough but the computer skips pictures, camo: the camera is a phone} */
  push(f, env = {}, now = f?.t ?? 0) {
    this.gone ||= now; const l = f ? look(f) : { person: false }; if (!l.person) { if (now - this.gone > 700) { this.person = false; for (const i of this.items) if (i.id !== 'light') { i.ok = i.part = i.settled = false; i.want = null; i.text = ''; } this.advice = now - this.gone > 5000 && this.gone && env.camo ? 'Nobody there. Is Camo on?' : 'Step into the picture'; } this.#light(env, now); return this; }
    this.gone = now; this.person = true; const near = l.sw > .34, far = l.sw > 0 && l.sw < .095, side = l.sw && l.x < l.sw * 1.75 ? 'right' : l.sw && l.x > l.aspect - l.sw * 1.75 ? 'left' : '';
    const foot = this.lefty ? l.footL : l.footR, knee = this.lefty ? l.kneeL : l.kneeR; this.seen = { hands: l.handL && l.handR, knees: knee, feet: foot };
    this.#set('range', now, !near && !far && l.sw > 0, near ? 'Step back' : 'Come closer');
    this.#set('body', now, l.head && l.torso && l.hips, !l.head ? 'Your head is cut off. Tilt the camera up' : 'Top half only. Step back or tilt it down');
    this.#set('hands', now, l.handL && l.handR && !side, side ? `Shuffle to your ${side}. No room for the ${(side === 'right') !== this.lefty ? 'hi-hat' : 'crash'}` : !l.handL && !l.handR ? 'Show me your hands' : `Where is your ${l.handL ? 'right' : 'left'} hand?`);
    if (footless(this.kick)) this.#set('feet', now, true, ''); else if (this.kick === 'knee') this.#set('feet', now, knee, 'I cannot see your knee'); else this.#set('feet', now, foot, foot || knee ? 'Using your knee. Tilt the camera down for feet' : 'Using a key. Tilt the camera down for feet', this.kick === 'auto');
    this.#light(env, now); const bad = ['range', 'body', 'hands', 'light', 'feet'].map(i => this.get(i)).find(i => i.settled && !i.ok && !i.part); this.advice = bad?.text || ''; if (!this.ok || this.advice) this.goodSince = 0; else this.goodSince ||= now; return this;
  }
  #light(e, now) { if (e.light === null || e.light === undefined) { const i = this.get('light'); if (!i.settled || i.guess) { i.ok = this.person; i.settled = this.person; i.guess = true; } return; } this.get('light').guess = false; const slow = e.fps > 0 && e.fps < 21; this.#set('light', now, e.light > .16 && e.contrast > .05 && !slow, e.light <= .16 ? 'Too dark. Put a light on' : slow ? e.busy ? 'This computer is too busy to keep up' : 'The camera is slow. More light wakes it up' : 'Flat picture. Turn off the light behind you'); }
}

/**
 * The watchman: during a song, who has gone missing and for how long.
 * state: 'here' | 'hand' | 'foot' | 'gone' | 'frozen'. `leave` turns true once when the song should pause.
 */
export class Watch {
  constructor({ warn = 900, pause = 2600, limb = 1600, frozen = 1200 } = {}) { this.o = { warn, pause, limb, frozen }; this.reset(0); }
  reset(now) { this.at = now; this.body = this.L = this.R = this.foot = now; this.state = 'here'; this.leave = false; this.fired = false; this.who = ''; this.hadFoot = false; }
  frame(f, now, { kick = 'auto', lefty = false } = {}) { this.at = now; const l = look(f); if (l.person) this.body = now; if (l.handL) this.L = now; if (l.handR) this.R = now; if (lefty ? l.footL : l.footR) { this.foot = now; this.hadFoot = true; } if (footless(kick) || kick === 'knee' || !this.hadFoot) this.foot = now; }
  tick(now) {
    const o = this.o, frozen = now - this.at, away = now - this.body; this.leave = false; let s = 'here', who = '';
    if (frozen > o.frozen) s = 'frozen'; else if (away > o.warn) s = 'gone'; else if (now - this.L > o.limb || now - this.R > o.limb) { s = 'hand'; who = now - this.L > o.limb && now - this.R > o.limb ? 'both' : now - this.L > o.limb ? 'left' : 'right'; } else if (now - this.foot > o.limb) s = 'foot';
    if ((s === 'gone' && away > o.pause) || (s === 'frozen' && frozen > o.pause)) { if (!this.fired) { this.fired = true; this.leave = true; } } else if (s !== 'gone' && s !== 'frozen') this.fired = false;
    this.state = s; this.who = who; return this;
  }
}
/** Brightness and contrast of a tiny copy of the picture. */
export class Light {
  light = null; contrast = 0;
  push(rgba) { const n = rgba.length / 4; let s = 0, q = 0; for (let i = 0; i < n; i++) { const v = (rgba[i * 4] * .299 + rgba[i * 4 + 1] * .587 + rgba[i * 4 + 2] * .114) / 255; s += v; q += v * v; } this.light = s / n; this.contrast = Math.sqrt(Math.max(0, q / n - this.light ** 2)); return this; }
}
/**
 * Is it a camera or a card? A program that has no phone to show sends the same picture bit for bit. A real sensor never does, not even in an empty room,
 * as long as you look at untouched pixels: shrinking the picture averages the noise away. So this one is fed a few patches cut out at full size.
 */
export class Still {
  was = null; since = 0; same = 0;
  push(rgba, now) { let d = 0; if (this.was?.length === rgba.length) for (let i = 0; i < rgba.length && d < 3; i++) if (rgba[i] !== this.was[i]) d++; if (!this.was || d >= 3) { this.since = now; this.same = 0; } else this.same++; this.was = Uint8ClampedArray.from(rgba); return this; }
  /** How long nothing has changed, once that has been seen often enough to mean something. */
  ms(now) { return this.same >= 5 ? now - this.since : 0; }
}
