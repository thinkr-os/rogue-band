import { KIND, NS } from '../core/types.js';
import { clamp } from '../core/math.js';
import { HIT, HOLD } from './constants.js';
import { topLane, lowerBound } from './notes.js';

const { PENDING, HIT: DONE, MISSED, HOLDING, DROPPED } = NS;
const RING = 6;
/** strum, tap: played now. pre: fretted early, sounded on time. assist: auto-strum. Anything else was played by a power. */
const PLAYED = new Set(['strum', 'tap', 'pre', 'assist']);
/**
 * The two hands. Decides which note a strum or a fret belongs to, what is a mistake and what is forgiven, and keeps held
 * notes and rolls alive. It never scores: it reports to the session (onHit, onMiss, onOverstrum, onHold*, onRoll).
 */
export class Judge {
  constructor(session) { this.s = session; this.holds = []; this.ringMask = new Uint8Array(RING); this.ringFrom = new Float64Array(RING); this.ringTo = new Float64Array(RING); this.reset(); }
  reset({ keepMask = false } = {}) {
    if (!keepMask) this.mask = 0;
    this.maskSince = -99; this.ringTo.fill(-99); this.ringFrom.fill(-99); this.ringMask.fill(0); this.ringI = 0;
    this.pendT = -99; this.pending = this.pendSoft = false;   // a strum waiting for its frets
    this.nearC = 9;
    this.lastStrum = -99;
    this.tapNote = null; this.tapUntil = -99;     // last tapped note, still owed a strum
    this.topT = -99; this.anyT = -99;             // unspent fret action: new top fret / any change of shape
    this.bias = 0;                                // how late this player usually is; keeps dense streams from slipping by one
    this.holds.length = 0; this.holdMask = 0; this.roll = null; this.rollEnd = -99;
    this.prevHit = true; this.judged = false;
  }

  // ---- shapes ----
  /** Singles allow extra lower frets (anchoring), chords must be exact. Frets busy holding a sustain do not count against the next note. */
  match(n, mask) {
    if (this.shape(n.mask, mask)) return true;
    const h = this.holdMask & ~n.mask; return h !== 0 && (mask & h) !== 0 && this.shape(n.mask, mask & ~h);
  }
  shape(need, mask) {
    if (need === 0) return mask === 0;
    return (need & (need - 1)) === 0 ? (mask & need) !== 0 && mask < need << 1 : mask === need;
  }
  /** The right shape was gripped until a moment before t. */
  matchRecent(n, t) {
    const from = t - HIT.fretLag * this.s.rate;
    for (let i = 0; i < RING; i++) if (this.ringTo[i] >= from && this.ringTo[i] - this.ringFrom[i] >= HIT.gripMin && this.match(n, this.ringMask[i])) return true;
    return false;
  }
  canTap(n) { return n.kind === KIND.TAP || this.s.autoStrum || (n.kind === KIND.HOPO && (!this.judged || (this.prevHit && this.s.state.streak > 0))); }
  /** An unspent fret action that could sound this note. */
  tokenFor(n) { return n.mask & (n.mask - 1) ? this.anyT : this.topT; }

  // ---- which note? ----
  /**
   * Front to back: the oldest note that fits wins, unless a later one is clearly the one being played (measured against
   * this player's usual lateness). A strum aimed at the nearest note never leaks onto a later one that happens to match.
   */
  resolve(t, mask, recent, tapping) {
    const s = this.s, w = s.win, notes = s.notes; let best = null, bestC = 0, near = null, nearC = 9, first = true;
    for (let i = s.front; i < notes.length; i++) {
      const n = notes[i]; if (n.t - w > t) break;
      if (n.state !== PENDING || n.leader) continue;
      let off = t - n.t;
      if (n.kind === KIND.ROLL) { if (t > n.holdEnd) continue; if (off > 0) off = this.bias; } else if (off > w) continue;
      const c = Math.abs(off - this.bias), head = first; first = false;
      if (c < nearC) { nearC = c; near = n; }
      if (tapping && !(head ? this.canTap(n) && n.ghosts < HIT.ghosts && n.kind !== KIND.ROLL : n.kind === KIND.TAP && n.ghosts < HIT.ghosts)) continue;
      let pen = 0; if (!this.match(n, mask)) { if (!recent || !this.matchRecent(n, t)) continue; pen = .02; }
      if (!best || (best.t < t && c + pen + HIT.skipMargin < bestC)) { best = n; bestC = c + pen; }
    }
    this.nearC = nearC;   // 9 = nothing in the window
    return best && best !== near && near.t < best.t && bestC > nearC + .03 ? null : best;
  }

  // ---- hands ----
  strum(t) {
    if (t - this.lastStrum < HIT.bounce) return; this.lastStrum = t;
    const s = this.s;
    if (this.pending) this.expirePending(t);
    const n = this.resolve(t, this.mask, true, false), r = this.roll;
    if (r && t < r.holdEnd - .01 && (!n || Math.abs(t - n.t - this.bias) > .03)) { if (this.match(r, this.mask)) this.rollStrum(t); return; }
    if (this.tapNote && t <= this.tapUntil) {   // strumming along with hammer-ons is style, not a mistake
      const c = Math.abs(t - this.tapNote.t - this.bias);
      if ((n ? Math.abs(t - n.t - this.bias) : this.nearC) >= c) { const own = this.tapNote; this.tapNote = null; return s.onStrumAlong(own, t - own.t, t); }
      if (!n) { this.wait(t, true); return; }
    }
    if (n) return this.take(n, t, t - n.t, 'strum');
    if (this.forgiven(t)) return;
    if (this.nearC < 9) this.wait(t, false); else this.overstrum(t, t);
  }
  /** Hold a strum until its frets arrive. A soft one costs nothing if they never do. */
  wait(t, soft) { this.pending = true; this.pendT = t; this.pendSoft = soft; }
  expirePending(t) { this.pending = false; if (!this.pendSoft) this.overstrum(t, this.pendT); }
  fret(t, mask, lane, down) {
    const old = this.mask; if (mask === old) return;
    const s = this.s, f = s.peek();
    // a pre-fretted note whose shape is let go inside the window was still played
    if (f && this.armed(f, t) && t >= f.t - s.win && this.match(f, old) && !this.match(f, mask)) this.take(f, t, clamp(this.tokenFor(f) - f.t, -s.win, s.win), 'pre');
    const k = this.ringI = (this.ringI + 1) % RING; this.ringMask[k] = old; this.ringFrom[k] = this.maskSince; this.ringTo[k] = t;
    this.mask = mask; this.maskSince = t; this.anyT = t; if (topLane(mask) !== topLane(old)) this.topT = t;
    for (const h of this.holds) { if (h.auto) continue; const held = this.holding(h); if (held) h.relT = -1; else if (h.relT < 0) h.relT = t; }
    s.fx.onFret(lane, down, t);
    if (this.pending) {
      const n = this.resolve(this.pendT, mask, false, false);
      if (n) { this.pending = false; return this.take(n, t, this.pendT - n.t, 'strum'); }
    }
    const n = this.resolve(t, mask, false, true);
    if (n && this.tokenFor(n) === t) {
      if (t - n.t < -HIT.great * s.rate && this.mayArm) return;   // well early: wait for the beat, or for the strum of somebody who strums everything
      return this.take(n, t, t - n.t, 'tap');
    }
    if (!down) return; const g = s.peek(); if (!g || t < g.t - HIT.noodle || g.kind === KIND.ROLL || g.mask >> lane & 1) return;
    if (this.canTap(g)) s.stray(t);
    if (t >= g.t - s.win && 1 << lane > g.mask) { g.ghosts++; s.state.ghosts++; }
  }
  /** Fretted ahead of time and not used for anything else since. */
  get mayArm() { return !this.s.modRules.window && !this.s.autoStrum; }
  armed(f, t) { const k = this.tokenFor(f); return !this.s.modRules.window && f.kind !== KIND.ROLL && k >= f.t - HIT.preFret * this.s.rate && k <= t && f.ghosts < HIT.ghosts && this.canTap(f); }

  // ---- outcomes ----
  /** Hit n; anything older that is still open has been skipped and is lost. */
  take(n, t, off, how) {
    const s = this.s, notes = s.notes;
    for (let i = s.front; i < notes.length && notes[i] !== n; i++) if (notes[i].state === PENDING && !notes[i].leader) this.lose(notes[i], t);
    if (!s.over) this.hit(n, t, off, how);
  }
  hit(n, t, off, how) {
    const s = this.s; n.hitT = t; n.relT = -1;
    if (how === 'tap' || how === 'pre') { this.tapNote = n; this.tapUntil = t + HIT.tapGrace * s.rate; } else if (how === 'strum') this.tapNote = null;
    const auto = !PLAYED.has(how);
    if (auto) n.auto = how; else { this.topT = this.anyT = -99; if (n.kind !== KIND.ROLL || off < s.win) this.bias = clamp(this.bias + (off - this.bias) * HIT.biasRate, -HIT.biasMax, HIT.biasMax); }
    this.prevHit = true; this.judged = true;
    if (n.kind === KIND.ROLL && !auto) { if (this.roll) this.endRoll(t); n.state = HOLDING; this.roll = n; }
    else { this.begin(n, t); if (n.mates) for (const m of n.mates) { m.hitT = t; m.auto = n.auto; this.begin(m, t); } }
    s.onHit(n, t, off, how, auto);
    if (n.kind === KIND.ROLL && !auto) this.rollStrum(t);
  }
  begin(n, t) {
    if (!(n.dur > 0) || n.kind === KIND.ROLL) { n.state = DONE; n.heldTo = n.holdEnd; return; }
    n.state = HOLDING; n.heldTo = Math.max(n.t, Math.min(t, n.holdEnd)); n.paid = 0; n.relT = n.auto || this.holding(n) ? -1 : t;
    this.holds.push(n); this.holdMask |= n.lanes; this.s.onHoldStart(n, t);
  }
  /** Too late for this note. A clone or a shield may still save the player. */
  lose(n, t) {
    const s = this.s; if (s.fx.catches(n, t)) { this.hit(n, t, 0, 'clone'); return; }
    n.state = MISSED; if (n.mates) for (const m of n.mates) m.state = MISSED;
    this.judged = true; this.prevHit = s.onMiss(n, t);
  }
  overstrum(t, at) {
    if (this.forgiven(at)) return;
    const s = this.s;
    if (!this.holds.some(h => !h.auto) && this.farFromNotes(at)) return s.onNoodle(t);
    if (!s.onOverstrum(t)) return;
    for (let i = this.holds.length - 1; i >= 0; i--) { const h = this.holds[i]; if (!h.auto) this.release(i, (h.relT < 0 ? t : h.relT) >= h.holdEnd - this.tail(h), t); }
  }
  /** Strums that cannot be mistakes: assisted play, the ends of a roll, notes something else already played for you. */
  forgiven(t) {
    const s = this.s, notes = s.notes; if (s.autoStrum || s.fx.on.magnet || this.roll) return true;
    if (t <= this.rollEnd + HIT.rollTail) return true;
    const reach = s.win + .03, i0 = lowerBound(notes, t - reach);
    for (let i = i0; i < notes.length && notes[i].t < t + Math.max(reach, HIT.rollHead); i++) {
      const n = notes[i];
      if (n.kind === KIND.ROLL && n.state === PENDING && this.match(n, this.mask)) return true;
      if (n.guard && Math.abs(n.t - t) <= reach && (n.state === PENDING || n.state === MISSED)) return true;   // groping for a block note is no mistake, the attack is punishment enough
      if (n.auto && !n.swallowed && Math.abs(n.t - t) <= reach) { n.swallowed = true; return true; }
    }
    return false;
  }
  farFromNotes(t) {
    const notes = this.s.notes, i = lowerBound(notes, t), a = notes[i - 1], b = notes[i];
    return !(a && t - Math.max(a.t, a.holdEnd) < HIT.noodle) && !(b && b.t - t < HIT.noodle);
  }

  // ---- held notes ----
  holding(h) { return h.lanes ? (this.mask & h.lanes) === h.lanes : this.mask === 0; }
  /** Letting go this long before the end still counts as holding to the end. */
  tail(h) { return clamp(h.dur * HOLD.endFrac, HOLD.endMin, h.lanes ? HOLD.endMax : HOLD.openMax); }
  release(i, complete, t) {
    const h = this.holds[i], s = this.s; this.holds.splice(i, 1);
    this.holdMask = 0; for (const o of this.holds) this.holdMask |= o.lanes;
    if (complete) h.heldTo = h.holdEnd; else h.heldTo = Math.max(h.t, Math.min(h.holdEnd, h.relT >= 0 ? h.relT : t));
    h.state = complete ? DONE : DROPPED; s.onHoldEnd(h, complete, t);
  }

  // ---- rolls ----
  rollStrum(t) { const r = this.roll; r.strums++; r.heldTo = Math.min(r.holdEnd, Math.max(r.t, t)); this.s.onRoll(r, t); }
  endRoll(t) { const r = this.roll; this.roll = null; this.rollEnd = r.holdEnd; r.state = DONE; this.s.onRollEnd(r, t); }

  // ---- time ----
  /** Everything whose deadline lies before t. Called before each input and on each tick, so it never depends on frames. */
  settle(t) {
    const s = this.s, notes = s.notes;
    if (this.pending && t > this.pendT + HIT.strumLead * s.rate) this.expirePending(t);
    if (this.roll && t > this.roll.holdEnd) this.endRoll(t);
    for (let i = this.holds.length - 1; i >= 0; i--) {
      const h = this.holds[i];
      if (h.relT >= 0) { if (h.relT >= h.holdEnd - this.tail(h)) this.release(i, true, t); else if (t > h.relT + HOLD.refret * s.rate || t >= h.holdEnd) this.release(i, false, t); }
      else if (t >= h.holdEnd) this.release(i, true, t);
    }
    while (s.front < notes.length) {
      const n = notes[s.front]; if (n.leader || n.state !== PENDING) { s.front++; continue; }
      const end = n.kind === KIND.ROLL ? n.holdEnd : n.t + s.win;
      if (t <= end || (this.pending && this.pendT <= end)) break;   // a strum that is still waiting for its frets keeps the note alive
      s.front++; this.lose(n, t);
      if (s.over) return;
    }
  }
  tick(t) {
    const s = this.s, f = s.peek();
    if (f && t >= f.t) {
      if (s.autoStrum && f.kind === KIND.ROLL) { if (!this.roll && this.match(f, this.mask)) this.take(f, t, 0, 'assist'); }
      else if (t >= f.t + (s.autoStrum ? 0 : HIT.armDelay) && this.match(f, this.mask)) {
        if (this.armed(f, t)) this.take(f, t, s.autoStrum ? 0 : clamp(this.tokenFor(f) - f.t, -s.win, s.win), s.autoStrum ? 'assist' : 'pre');
        else if (s.autoStrum) this.take(f, t, 0, 'assist');
      }
    }
    if (s.autoStrum && this.roll && t - this.roll.heldTo >= .125 && this.match(this.roll, this.mask)) this.rollStrum(t);
    for (const h of this.holds) if (h.relT < 0) { h.heldTo = Math.max(h.heldTo, Math.min(t, h.holdEnd)); s.onHold(h, t); }
  }
}
