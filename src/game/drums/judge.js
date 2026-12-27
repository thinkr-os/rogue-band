import { NS } from '../../core/types.js';
import { clamp } from '../../core/math.js';
import { HAND_LANES, KICK } from '../../drums/lanes.js';
import { lowerBound } from '../notes.js';
import { ROCK } from '../constants.js';
import { AIM, RUST_WINDOW, STRAY, TIMING } from './tuning.js';
import { laneOf } from './notes.js';

const { PENDING, HIT: DONE, MISSED } = NS, LIMB = { L: 0, R: 1, kick: 2 }, PLAYED = new Set(['hit', 'assist']);
/**
 * Two hands and a foot in the air. Strikes arrive late and out of order, so the session's clock runs `grace` seconds behind the music and every
 * event waits in a queue until the clock reaches the moment it really happened. Whatever arrives within the grace gives the same result, in any
 * order and at any frame rate. The player does not wait: receive() answers at once with a `strike` event for the flame on the highway.
 * Same surface as the guitar Judge (take, lose, hit, match, overstrum, holds, mask), because powers and dungeons talk to it.
 */
export class DrumJudge {
  constructor(session) { this.s = session; this.holds = []; this.holdMask = this.mask = 0; this.roll = null; this.pending = false; this.heard = -1; this.queue = []; this.last = [-9, -9, -9]; this.bias = [0, 0]; this.took = new Set(); this.reset(); }
  reset() { this.queue.length = 0; this.last.fill(-9); this.bias.fill(0); this.cur = null; this.heard = -1; this.tilted = false; this.wall = -Infinity; this.seen = { hits: 0, sum: 0, worst: 0, lost: 0 }; }

  // ---- arrival ----
  /** An InputEvent and the chart time of the physical action, which may lie in the past (seen late) or a little ahead (predicted). `heard` is then the drum that should sound: the one of the note it is for, -1 for none. */
  receive(ev, t) {
    const s = this.s, type = ev.type, hit = type === 'hit'; this.heard = -1; if (s.done || s.state.failed || !Number.isFinite(t)) return; if (type === 'settle') return this.correct(ev, t);
    if (hit ? !(ev.lane >= 0 && ev.lane <= KICK) : type !== 'star' && type !== 'power' && type !== 'tilt') return;   // a guitar lying around may send anything
    const h = { type, t, lane: ev.lane | 0, velocity: clamp(ev.velocity ?? .7), limb: ev.limb || (ev.lane === KICK ? 'kick' : 'R'), keys: ev.source === 'keys', aim: null, slot: ev.slot || 0, active: !!ev.active, claim: null, rank: 0, id: ev.source === 'camera' ? ev.id || 0 : 0 };
    if (hit && ev.where && h.lane < HAND_LANES) h.aim = Array.from(ev.where);   // the sender may reuse its array
    h.rank = hit ? h.lane * 3 + LIMB[h.limb] : 20;
    if (hit) { const late = Math.max(0, this.wall - t), q = this.seen; q.hits++; q.sum += late; q.worst = Math.max(q.worst, late); }
    if (t <= s.now) { this.seen.lost++; if (hit && !this.echo(h, [...this.last])) this.show(h, this.pick(h)); this.play(h); return; }   // later than the grace: judged by its own time all the same, if its note is still there
    const q = this.queue; let i = q.length; while (i > 0 && (q[i - 1].t > t || (q[i - 1].t === t && q[i - 1].rank > h.rank))) i--; q.splice(i, 0, h);
    if (hit) this.preview(h);
  }
  /** A hit that was foreseen has now happened: its real moment. What it was meant for has been seen and heard already and stays, unless the moment says otherwise. */
  correct(ev, t) {
    const q = this.queue, i = q.findIndex(h => h.id && h.id === ev.id); if (i < 0 || t <= this.s.now) return; const h = q.splice(i, 1)[0], n = h.claim; h.t = t; if (ev.velocity > 0) h.velocity = clamp(ev.velocity);
    let k = q.length; while (k > 0 && (q[k - 1].t > t || (q[k - 1].t === t && q[k - 1].rank > h.rank))) k--; q.splice(k, 0, h); if (n) n.struck = t;
  }
  /** 0..1: how much a hit at this moment is waited for, by a pad or by the kick. Notes that already have their hit wait for nobody. taken: so many hits have just gone out and are not here yet, so the best notes are theirs. */
  due(t, kick, taken = 0) {
    const s = this.s, notes = s.notes; let best = 0, next = 0; if (s.done || s.over || taken > 1) return 0;
    for (let i = s.front; i < notes.length; i++) { const n = notes[i], d = Math.abs(t - n.t); if (n.t - s.win > t) break; if (n.state !== PENDING || n.leader || n.struck >= 0 || d >= s.win || (laneOf(n) === KICK) !== !!kick) continue; const v = Math.min(1, 2 - 2 * d / s.win); if (v > best) { next = best; best = v; } else next = Math.max(next, v); if (next === 1 || (best === 1 && !taken)) break; }
    return taken ? next : best;
  }
  /** The pad a hand was sent to around this moment, whatever it hit: the only one the song asks for there, else -1. */
  meant(t) {
    const s = this.s, notes = s.notes, w = s.win * 1.4; let lane = -1, d = 1e9; for (let i = lowerBound(notes, t - w); i < notes.length && notes[i].t <= t + w; i++) { const l = laneOf(notes[i]), e = Math.abs(notes[i].t - t); if (l === KICK || notes[i].leader) continue; if (lane >= 0 && l !== lane) return -1; lane = l; d = Math.min(d, e); }
    return d < s.win ? lane : -1;
  }
  /** Dry run over everything that waits, so the flame goes to the note that will be booked. */
  preview(h) {
    const last = [...this.last], took = this.took; let echo = false; took.clear(); for (const q of this.queue) if (q.claim) { q.claim.struck = -1; q.claim = null; }
    for (const q of this.queue) {
      if (q.type !== 'hit') continue; if (this.echo(q, last)) { if (q === h) echo = true; continue; }
      const n = q.claim = this.pick(q, took); if (n) { took.add(n); n.struck = q.t; }
    }
    if (echo) return;   // not worth a flame
    this.show(h, h.claim);
  }
  show(h, n) {
    const s = this.s, off = n ? h.t - n.t : 0; this.heard = n ? laneOf(n) : h.lane; if (n) { n.struck = h.t; n.shown = true; }
    s.emit('strike', { note: n, lane: n ? laneOf(n) : h.lane, pad: h.lane, acc: n ? s.fx.acc(s.grade(off)) : null, offsetMs: off / s.rate * 1000, velocity: h.velocity, limb: h.limb }, h.t);
  }

  // ---- time ----
  /** Play and settle everything up to t. */
  settle(t) {
    const s = this.s, q = this.queue;
    while (q.length && q[0].t <= t && !s.over) { const h = q.shift(); s.now = h.t; this.expire(h.t); if (!s.over) this.play(h); }
    s.now = t; if (!s.over) this.expire(t);
  }
  /** The player is down: what the hands do meanwhile does not count. */
  skip(t) { const q = this.queue; while (q.length && q[0].t <= t) q.shift(); }
  expire(t) {
    const s = this.s, notes = s.notes;
    while (s.front < notes.length && !s.over) { const n = notes[s.front]; if (n.leader || n.state !== PENDING) { s.front++; continue; } if (t <= n.t + this.window(n)) return; s.front++; this.lose(n, t); }
  }
  tick(t) {   // the foot has the night off
    const s = this.s; if (!s.drums.autoKick) return;
    for (let i = s.front; i < s.notes.length && s.notes[i].t <= t; i++) { const n = s.notes[i]; if (n.state === PENDING && laneOf(n) === KICK) this.take(n, t, 0, 'assist'); }
  }

  // ---- which note? ----
  window(n) { return n.rusted ? this.s.win * RUST_WINDOW : this.s.win; }
  /** A camera sometimes sees one strike twice. Keys do not bounce, and one hand can press two of them. */
  echo(h, last) { const i = LIMB[h.limb]; if (!h.keys && h.t - last[i] < TIMING.bounce * this.s.rate) return true; last[i] = h.t; return false; }
  /** Seconds of doubt between where the hand was and this pad, or -1 when it was clearly somewhere else. */
  doubt(h, lane, rusted) {
    if (h.lane === lane) return 0; if (h.lane === KICK || lane === KICK) return -1; if (this.s.fx.on.magnet) return .03; if (!h.aim) return -1;
    const a = rusted ? AIM.strict : this.s.drums.aim, p = h.aim[lane]; return p >= a.min ? a.doubt * (1 - Math.min(1, p / Math.max(1e-6, h.aim[h.lane]))) : -1;
  }
  /** The note this strike was meant for: best sum of timing and aim, the older one when it is close. Everything is measured against this player's usual lateness. */
  pick(h, took = null) {
    const s = this.s, notes = s.notes, t = h.t, bias = this.bias[h.lane === KICK ? 1 : 0]; let best = null, cost = 0;
    for (let i = s.front; i < notes.length; i++) {
      const n = notes[i]; if (n.t - s.win > t) break; if (n.state !== PENDING || n.leader || (took !== null && took.has(n)) || Math.abs(t - n.t) > this.window(n) + 1e-9) continue;
      const d = this.doubt(h, laneOf(n), n.rusted); if (d < 0) continue; const c = Math.abs(t - n.t - bias) + d;
      if (best === null || c < cost - (n.t > best.t ? TIMING.skip : 0)) { best = n; cost = c; }
    }
    return best;
  }

  // ---- playing ----
  play(h) {
    const s = this.s, t = h.t, c = h.claim; if (c) { c.struck = -1; h.claim = null; }
    if (h.type === 'star') s.villainy.deploy(t);
    else if (h.type === 'tilt') { if (h.active && !this.tilted && s.tiltDeploys) s.villainy.deploy(t); this.tilted = h.active; }
    else if (h.type === 'power') s.pressPower(h.slot, t);
    else {
      if (this.echo(h, this.last)) return; const on = s.fx.on, busy = on.brokenString?.lane === h.lane || (h.lane === KICK && on.whammyBomb !== null);   // mending a skin or pumping a bomb is not flailing
      s.fx.onFret(h.lane, true, t); if (h.lane === KICK) s.fx.onPump(t);
      this.cur = h; const n = this.pick(h); if (c && c !== n) c.shown = false; if (n) this.take(n, t, t - n.t, 'hit'); else if (!busy) this.stray(h); this.cur = null;
    }
  }
  take(n, t, off, how) { if (!this.s.over) this.hit(n, t, off, how); }
  hit(n, t, off, how) {
    const auto = !PLAYED.has(how), h = how === 'hit' ? this.cur : null; n.hitT = t; n.state = DONE; n.heldTo = n.holdEnd; if (auto) n.auto = how;
    if (h) { const k = h.lane === KICK ? 1 : 0; n.velocity = h.velocity; n.limb = h.limb; this.bias[k] = clamp(this.bias[k] + (off - this.bias[k]) * TIMING.biasRate, -TIMING.biasMax, TIMING.biasMax); }
    this.s.onHit(n, t, off, how, auto);
  }
  /** Too late for this note. A clone or a shield may still save the player. */
  lose(n, t) { const s = this.s; if (s.fx.catches(n, t)) { this.hit(n, t, 0, 'clone'); return; } n.state = MISSED; s.onMiss(n, t); }

  // ---- hits in the air ----
  /** Nothing was due where the stick went. Near a note that is part of playing; a flood of them is flailing and costs a little. The streak is safe. */
  stray(h) {
    const s = this.s, t = h.t, st = s.state, notes = s.notes, reach = s.win + TIMING.near, i0 = lowerBound(notes, t - reach); let near = false;
    if (s.fx.on.magnet) return;
    for (let i = i0; i < notes.length && notes[i].t <= t + reach; i++) { if (notes[i].auto || notes[i].how === 'assist') return; near = true; }   // somebody else already played it for you
    if (!near) { const a = notes[i0 - 1], b = notes[i0]; if (!(a && t - a.t < TIMING.noodle) && !(b && b.t - t < TIMING.noodle)) return s.onNoodle(t); }
    st.strays++; s.stray(t, near ? STRAY.near : STRAY.far); s.emit('stray', { lane: h.lane, near, flailing: s.flail }, t); this.overstrum(t, t);
  }
  /** What a stray costs: nothing, unless the player is flailing or has signed Heavy Hands. */
  overstrum(t) {
    const s = this.s, heavy = s.modRules.overstrum; if (!s.flail && !heavy) return; s.state.overstrums++; if (s.fx.shield(t)) return;
    s.emit('overstrum', { flailing: s.flail }, t); s.rock.loss((heavy ? ROCK.overstrum * heavy : STRAY.loss) * s.tuning.overstrumLoss, t); s.fx.onMistake(t);
  }
  /** For code that thinks in frets: is this note's pad in the mask? */
  match(n, mask) { return (mask & n.mask) !== 0; }
}
