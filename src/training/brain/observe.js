import { KIND } from '../../core/types.js';
import { OUT, FLAG, NO_ALT, gridClass, stepClass } from './log.js';

const RING = 64;
const fits = (need, m) => need === 0 ? m === 0 : (need & (need - 1)) === 0 ? (m & need) !== 0 && m < need << 1 : m === need;
const top = (m) => 31 - Math.clz32(m);

/** What the two hands did lately: every change of the held frets and every strum, with chart times. */
export class Hands {
  constructor() { this.t = new Float64Array(RING); this.m = new Uint8Array(RING); this.n = 0; this.st = new Float64Array(RING); this.s = 0; this.last = -1e9; }
  reset(mask = 0) { this.n = this.s = 0; this.last = -1e9; this.t[0] = -1e9; this.m[0] = mask; this.n = 1; }
  input(ev, t) {
    if (ev.type === 'fret') { const m = typeof ev.mask === 'number' ? ev.mask & 31 : ev.down ? this.mask | 1 << ev.lane : this.mask & ~(1 << ev.lane); if (m === this.mask) return; const k = this.n++ % RING; this.t[k] = t; this.m[k] = m; this.last = t; }
    else if (ev.type === 'strum') { this.st[this.s++ % RING] = t; this.last = t; }
  }
  get mask() { return this.n ? this.m[(this.n - 1) % RING] : 0; }
  /** Frets held at time t. */
  at(t) { for (let k = this.n - 1; k >= 0 && k > this.n - RING; k--) if (this.t[k % RING] <= t) return this.m[k % RING]; return this.n ? this.m[Math.max(0, this.n - RING + 1) % RING] : 0; }
  strumNear(t, a, b) { let best = NaN, d = 9; for (let k = this.s - 1; k >= 0 && k > this.s - RING; k--) { const x = this.st[k % RING]; if (x < a) break; if (x <= b && Math.abs(x - t) < d) { d = Math.abs(x - t); best = x; } } return best; }
  /** First moment in [a,b] at which `need` was held, NaN if never. */
  reach(need, a, b) { if (fits(need, this.at(a))) return a; for (let k = Math.max(0, this.n - RING + 1); k < this.n; k++) { const x = this.t[k % RING]; if (x > a && x <= b && fits(need, this.m[k % RING])) return x; } return NaN; }
  moved(a, b) { for (let k = this.n - 1; k >= 0 && k > this.n - RING; k--) { const x = this.t[k % RING]; if (x < a) return false; if (x <= b) return true; } return false; }
}

const WHY = { out: OUT.SKIP, alt: NO_ALT, off: 0, picked: false };
/**
 * Why a note was missed, from what the hands did around it. Everything is measured in chart time; `lim` is half the way to the neighbours,
 * so a strum meant for the next note is never blamed on this one.
 */
export function explain(h, { t, need, kind, prev = 0, tPrev = -1e9, tNext = 1e9, win = .075, rate = 1, legato = true, now = 1e9 }) {
  const reachBack = Math.max(win, .13 * rate), reachOn = Math.max(win, .2 * rate), a = Math.max(t - reachBack, tPrev > -1e8 ? tPrev + Math.min(.04 * rate, (t - tPrev) * .35) : -1e9, (t + tPrev) / 2 - .02), b = Math.min(t + reachOn, (t + tNext) / 2 + .02, now);
  const w = WHY; w.alt = NO_ALT; w.off = 0; w.picked = false; const s = h.strumNear(t, a, b), taps = kind === KIND.HOPO || kind === KIND.TAP;
  if (s === s) {
    w.picked = true; const m0 = h.at(s), m1 = h.at(Math.min(s + .045 * rate, b));
    if (fits(need, m0) || fits(need, m1)) { w.off = (s - t) / rate * 1000; w.out = s < t ? OUT.EARLY : OUT.LATE; return w; }
    const r = h.reach(need, s, b); w.alt = m1; if (r === r) { w.out = OUT.LATE; w.off = (r - t) / rate * 1000; w.alt = m0; return w; }   // the pick was there, the fretting hand was not yet
    // the finger of the note before is still down, or the new one never landed on top of it
    if (m1 && need && prev && (m1 & prev & ~need) && top(m1 & prev & ~need) > top(need) && (m1 & need) === need) { w.out = OUT.STUCK; return w; }
    if (taps && need && m1 === 0) { w.out = OUT.UNCAUGHT; return w; }
    w.out = OUT.WRONG; return w;
  }
  const r = h.reach(need, a, b);
  if (taps) {
    if (r === r) { if (!legato || (r > a && Math.abs(r - t) <= win)) { w.out = OUT.NOSTRUM; return w; } if (r > t + win) { w.out = OUT.LATE; w.off = (r - t) / rate * 1000; return w; } if (r <= a) { w.out = OUT.NOSTRUM; return w; } w.out = OUT.EARLY; w.off = (r - t) / rate * 1000; return w; }
    if (!h.moved(a, b)) { const m = h.at(b); if (prev && need && top(prev) > top(need) && m & prev & ~need) { w.out = OUT.UNCAUGHT; w.alt = m; return w; } if (prev && top(prev) < top(need) && m) { w.out = OUT.UNCAUGHT; w.alt = m; return w; } w.out = OUT.SKIP; w.alt = m; return w; }
    const m = h.at(b); w.alt = m; w.out = m === 0 || (need && m < need) ? OUT.UNCAUGHT : (m & need) === need && (m & prev & ~need) ? OUT.STUCK : OUT.WRONG; return w;
  }
  if (r === r) { w.out = OUT.NOSTRUM; return w; }
  w.out = OUT.SKIP; const m = h.at(t); if (m) w.alt = m; return w;
}

/**
 * Listens to one GameSession and writes one record per judged note. It taps session.input itself, so the app only has to create it.
 * Costs about a microsecond per note and per input, and never changes what the session does.
 */
export class Observer {
  /** sink: {open(ctx), note(i), sustain(note, ok), roll(rate), whammy(note, used)} · ctx: {songId, mode, day, flags?():number} */
  constructor(session, log, ctx, sink = {}) {
    this.s = session; this.log = log; this.ctx = ctx; this.sink = sink; this.h = new Hands(); this.h.reset(session.heldMask || 0); this.held = []; this.off = [];
    const raw = session.input, me = this; this.raw = raw; this.own = Object.prototype.hasOwnProperty.call(session, 'input'); this.tap = function (ev, t) { if (me.live) me.input(ev, t); return raw.call(this, ev, t); }; session.input = this.tap; this.live = true;
    const on = (type, fn) => this.off.push(session.on(type, fn));
    on('hit', e => this.hit(e)); on('miss', e => this.miss(e)); on('overstrum', e => { this.overT = this.lastStrum; this.overM = this.h.mask; this.overs++; }); on('sustainEnd', e => this.sustainEnd(e)); on('seek', () => this.start());
    on('timeWarp', e => { this.warp = e.rate || 1; this.warpEnd = (e.t ?? this.s.now) + (e.dur || 0); }); on('fail', () => this.flush(1e9)); on('end', () => this.flush(1e9));
    this.start();
  }
  start() { this.pend = null; this.prev = null; this.overT = -9; this.overM = 0; this.overs = 0; this.lastStrum = -9; this.warp = 1; this.warpEnd = -9; this.quiet = 0; this.quietFrom = -1; this.lastInput = -1e9; this.held.length = 0; this.lastOut = OUT.HIT; this.log.open({ songId: this.ctx.songId, mode: this.ctx.mode, day: this.ctx.day ?? 0, rate: this.s.rate || 1, difficulty: this.s.difficulty || '' }); this.sink.open?.(this.ctx); }
  detach() { if (!this.live) return; this.flush(1e9); this.live = false; for (const f of this.off) f(); this.off.length = 0; if (this.s.input === this.tap) { if (this.own) this.s.input = this.raw; else delete this.s.input; } }

  input(ev, t) { if (ev.type === 'strum') this.lastStrum = t; else if (ev.type === 'whammy') { if (ev.value > .3) for (const h of this.held) h.bent = true; return; } else if (ev.type !== 'fret') return; this.h.input(ev, t); this.lastInput = t; if (this.pend && t > this.pend.t + .26 * this.rate) this.flush(t); }
  get rate() { return (this.s.rate || 1) * (this.s.now < this.warpEnd ? this.warp : 1); }
  /** Base record of a note. */
  put(n, out, alt, off, extra) {
    const p = this.prev, k = this.rate, gapMs = p ? (n.t - p.t) / k * 1000 : 0, fx = this.s.fx, shaky = fx && (fx.sabotages > 0 || fx.on?.magnet) || this.s.state.flailing;
    const i = this.log.push(n.mask, n.kind, out, { alt, off, gapMs, hold: (this.s.judge?.holdMask ?? 0) & ~n.mask, grid: gridClass(n.beat || 0), step: p ? stepClass(n.beat - p.beat) : 0, durMs: n.dur / k * 1000, flags: extra | (shaky ? FLAG.SHAKY : 0) | (this.ctx.flags?.(n) || 0) });
    this.prev = n; this.lastOut = out; return i;
  }
  hit(e) {
    this.flush(e.note.t + 1e-6); const n = e.note; if (n.leader) return; const power = !!e.auto && e.how !== 'assist', p = this.prev; let out = OUT.HIT, alt = NO_ALT;
    if (this.overT > n.t - .17 * this.rate && this.overT < n.t + this.s.win && (!p || this.overT > p.hitT + .02) && !power) { if (!(p && fits(p.mask, this.overM) && !fits(n.mask, this.overM) && this.overT < (p.t + n.t) / 2)) { out = OUT.FUMBLE; alt = this.overM; } this.overT = -9; }
    const i = this.put(n, out, alt, power ? 0 : e.offsetMs, (e.how === 'tap' || e.how === 'pre' ? FLAG.TAPPED : 0) | (power ? FLAG.MUTE : 0));
    this.quiet = 0; if (n.dur > .15 && n.kind !== KIND.ROLL) this.held.push({ n, i: i + this.log.dropped, bent: false }); this.sink.note?.(i, n);
  }
  miss(e) {
    this.flush(e.note.t + 1e-6); const n = e.note, p = this.prev;
    this.pend = { n, t: n.t, need: n.mask, kind: n.kind, prev: p?.mask || 0, tPrev: p?.t ?? -1e9, tNext: this.after(n), win: this.s.win, rate: this.rate, legato: this.lastOut === OUT.HIT || !p };
  }
  /** Time of the note after n. */
  after(n) { const notes = this.s.notes; for (let i = Math.max(0, this.s.front - 2); i < notes.length; i++) if (notes[i].t > n.t + .001 && !notes[i].leader) return notes[i].t; return 1e9; }
  /** The miss is only explained once the late hand has had its chance to arrive. */
  flush(now) {
    const q = this.pend; if (!q) return; this.pend = null; q.now = now > q.t + .3 ? 1e9 : Math.max(now, this.s.now); const w = explain(this.h, q), i = this.put(q.n, w.out, w.alt, w.off, w.picked ? 0 : FLAG.TAPPED);
    // nobody is playing: silence says nothing about skill
    if (w.out === OUT.SKIP && this.lastInput < q.t - 1.2) { const d = this.log.dropped; if (!this.quiet++) this.quietFrom = i + d; if (this.quiet >= 4 && q.t - this.lastInput > 2.6) for (let k = Math.max(this.quietFrom + 1 - d, 0); k <= i; k++) this.log.flags[k] |= FLAG.MUTE; } else this.quiet = 0;
    this.sink.note?.(i, q.n);
  }
  sustainEnd(e) {
    const n = e.note; if (e.roll) { this.sink.roll?.(e.strums / Math.max(.15, n.dur / this.rate), n); return; }
    const k = this.held.findIndex(h => h.n === n); if (k < 0) return; const h = this.held[k]; this.held.splice(k, 1); const got = (n.heldTo - n.t) / n.dur, i = h.i - this.log.dropped; if (i < 0) return;
    if (!e.complete && got < .85) this.log.flags[i] |= FLAG.CUT; if (h.bent) this.log.flags[i] |= FLAG.WHAMMY; this.sink.sustain?.(i, n, e.complete);
  }
  /** Call now and then (a frame, a bar) so that the last miss does not wait for the next note. */
  tick(t) { if (this.pend && t > this.pend.t + .28 * this.rate) this.flush(t); }
}
