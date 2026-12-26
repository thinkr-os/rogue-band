/**
 * Learning controls by watching what changes. Nothing here knows about any particular device: a control is whatever leaves its resting value when the
 * player is asked to use it, returns when they let go, and was not already claimed by another control.
 */
import { hatPos, hatSource, overlaps } from './sources.js';

const median = (a) => { const s = Float32Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };

/** Resting values and noise of every input while the player keeps their hands off. */
export class Baseline {
  constructor(layout) { this.layout = layout; this.rows = []; this.t0 = null; this.last = -1e9; }
  /** Samples at most every 8 ms; call it on every frame and tick. Returns elapsed ms. */
  add(f, t) {
    this.t0 ??= t; const { nb, na } = this.layout;
    if (t - this.last >= 8) { this.last = t; this.rows.push({ b: f.b.slice(0, nb), a: f.a.slice(0, na) }); if (this.rows.length > 400) this.rows.splice(1, 1); }
    return t - this.t0;
  }
  finish() {
    const { nb, na } = this.layout, R = this.rows, n = R.length;
    this.b = new Float32Array(nb); this.a = new Float32Array(na); this.busyB = new Uint8Array(nb); this.busyA = new Uint8Array(na); this.noise = new Float32Array(na);
    for (let i = 0; i < nb; i++) { let ch = 0; const v = R.map(r => r.b[i] ?? 0); for (let k = 1; k < n; k++) if ((v[k] >= .5) !== (v[k - 1] >= .5)) ch++; this.b[i] = median(v); this.busyB[i] = ch >= (this.layout.isRaw('b', i) ? 1 : 2) ? 1 : 0; }
    for (let i = 0; i < na; i++) { const v = R.map(r => r.a[i] ?? 0), s = Float32Array.from(v).sort(); this.a[i] = s[n >> 1]; this.noise[i] = n > 20 ? s[Math.floor(n * .97)] - s[Math.floor(n * .03)] : s[n - 1] - s[0]; this.busyA[i] = this.noise[i] > .12 ? 1 : 0; }
    this.glide = new Uint8Array(na); this.counter = new Uint8Array(na); this.prev = this.a.slice();
    this.#spreadBusy(R); this.rows = []; return this;
  }
  /** In undescribed bytes one flickering bit condemns the whole byte (counters, checksums, accelerometers); above a fast counter also the next byte, where its carry goes. */
  #spreadBusy(R) {
    const l = this.layout, bad = new Set(), counts = new Set(); if (!l.raw) return;
    for (let i = 0; i < l.nb; i++) if (this.busyB[i] && l.isRaw('b', i)) bad.add(l.buttons[i].region + ':' + (l.buttons[i].bit >> 3));
    for (let i = 0; i < l.na; i++) {
      const f = l.axes[i]; if (!f.raw || f.size !== 8 || f.signed) continue; let up = 0, down = 0;
      for (let k = 1; k < R.length; k++) { const d = (Math.round((R[k].a[i] - R[k - 1].a[i]) * 127.5) + 256) & 255; if (d) d <= 64 ? up++ : down++; }
      if (up >= 2 && up > down * 20) { const j = f.bit >> 3; counts.add(f.region + ':' + j); if (up > R.length / 2) { bad.add(f.region + ':' + (j + 1)); counts.add(f.region + ':' + (j + 1)); } }
    }
    for (let i = 0; i < l.nb; i++) { const f = l.buttons[i]; if (f.raw && bad.has(f.region + ':' + (f.bit >> 3))) this.busyB[i] = 1; }
    for (let i = 0; i < l.na; i++) { const f = l.axes[i]; const at = f.region + ':' + (f.bit >> 3); if (f.raw && f.size < 8 && bad.has(at)) this.busyA[i] = 1; if (f.raw && counts.has(at)) this.busyA[i] = this.counter[i] = 1; }
  }
  /** Something moved once or twice (a hand on the guitar) as opposed to all the time (a counter). Then it is worth measuring again. */
  get disturbed() {
    const { nb, na } = this.layout, R = this.rows, n = R.length; if (n < 8) return false;
    for (let i = 0; i < nb; i++) { let ch = 0; for (let k = 1; k < n; k++) if ((R[k].b[i] >= .5) !== (R[k - 1].b[i] >= .5)) ch++; if (ch === 1 || ch === 2) return true; }
    for (let i = 0; i < na; i++) { let jumps = 0, small = 0; for (let k = 1; k < n; k++) { const d = Math.abs(R[k].a[i] - R[k - 1].a[i]); if (d > .4) jumps++; else if (d > .004) small++; } if (jumps && jumps < 5 && small < n / 4) return true; }
    return false;
  }
  buttonOff(i, f) { return !this.busyB[i] && Math.abs(f.b[i] - this.b[i]) >= .5; }
  axisLimit(i) { return Math.max(.22, this.noise[i] * 5); }
  axisOff(i, f) { return !this.busyA[i] && this.glide[i] < 8 && Math.abs(f.a[i] - this.a[i]) >= this.axisLimit(i); }
  /** Follow slow drift of axes that are near rest. */
  settle(f, k = .01) { for (let i = 0; i < this.a.length; i++) { const d = f.a[i] - this.a[i]; if (Math.abs(d) < .11) this.a[i] += d * k; } }
  /** New inputs may appear while learning (a longer report, a key never pressed before); they rest where they are, keys rest up. */
  adoptSize(f) {
    const { nb, na } = this.layout, ext = (old, n, src) => { const x = new old.constructor(n); x.set(old); if (src) for (let i = old.length; i < n; i++) x[i] = src[i]; return x; };
    if (nb > this.b.length) { this.b = ext(this.b, nb, this.layout.keys ? null : f.b); this.busyB = ext(this.busyB, nb); } if (na > this.a.length) { this.a = ext(this.a, na, f.a); this.busyA = ext(this.busyA, na); this.noise = ext(this.noise, na); this.glide = ext(this.glide, na); this.counter = ext(this.counter, na); this.prev = ext(this.prev, na, f.a); }
  }
  /** Axes that creep through many small steps are sensors (tilt, whammy, stick); digital controls jump. Sensors must not hold up button learning. */
  watch(f) { for (let i = 0; i < this.a.length; i++) { if (Math.abs(this.a[i]) > 1.01 || this.layout.isHat(i)) continue; const d = Math.abs(f.a[i] - this.prev[i]); if (d > .006) { this.prev[i] = f.a[i]; if (d < .3 && this.glide[i] < 200) this.glide[i]++; } } }
  /** Chrome on macOS shows every axis as 0 until it changes, a hat too. A value beyond the ends is where a hat rests, so that is learned, not taken for a press. */
  hatRest(f) { for (let i = 0; i < this.a.length; i++) if (this.a[i] === 0 && Math.abs(f.a[i]) > 1.01) this.a[i] = this.prev[i] = f.a[i]; }
  rebase(f) { for (let i = 0; i < this.b.length; i++) this.b[i] = f.b[i]; for (let i = 0; i < this.a.length; i++) this.a[i] = f.a[i]; }
}

const QUIET_MS = 100, STABLE_MS = 45, MIN_MS = 12;

/**
 * One press-and-release of a digital control. feed() returns null or
 *   {type:'down', source, all} held steadily · {type:'done', source, all} released again · {type:'used', control} only claimed inputs moved · {type:'woke'} everything shifted: re-baseline
 */
export class PressDetector {
  /** used: () => [{control, source}] · twice: ask for a second identical press (raw bytes are full of coincidences) */
  constructor(layout, base, { used, twice = false }) { Object.assign(this, { layout, base, used, twice }); this.armed = false; this.quiet = null; this.first = null; this.stuck = null; this.flick = new Map(); this.#clear(); }
  #clear() { this.seen = new Map(); this.t0 = null; this.sig = ''; this.sigAt = 0; this.result = null; this.told = false; }
  get repeat() { return !!this.first; }

  feed(f, t) {
    const { base, layout } = this; if (layout.nb > base.b.length || layout.na > base.a.length) base.adoptSize(f);
    base.hatRest(f); base.watch(f); const fl = this.#flicks(f, t); if (fl) return this.#finish(fl);
    let sig = '', n = 0, axes = 0;
    for (let i = 0; i < base.b.length; i++) if (base.buttonOff(i, f)) { n++; sig += 'b' + i; this.#see('b', i, f.b[i], t); }
    for (let i = 0; i < base.a.length; i++) if (base.axisOff(i, f)) { n++; axes++; sig += 'a' + i + (Math.abs(f.a[i] - base.a[i]) > .5 ? '+' : ''); this.#see('a', i, f.a[i], t); }
    if (!this.armed) {
      this.seen.clear(); if (!n) { this.stuck = null; this.quiet ??= t; base.settle(f); if (t - this.quiet >= QUIET_MS) { this.armed = true; this.#clear(); } return null; }
      this.quiet = null; this.stuck ??= t; if (t - this.stuck > 2500) { base.rebase(f); this.stuck = null; } return null;                 // a latched switch, or the guitar woke up
    }
    if (!n) {
      if (!this.t0) { base.settle(f); return null; }
      const r = this.result || this.#evaluate(t); this.armed = false; this.quiet = t; if (!r) { this.#clear(); return null; }
      if (r.type === 'used') { const told = this.told; this.#clear(); return told ? null : r; }
      return this.#finish(r);
    }
    this.t0 ??= t; if (sig !== this.sig) { this.sig = sig; this.sigAt = t; }
    if (axes >= 3 && t - this.sigAt > 900) { base.rebase(f); this.#clear(); this.armed = false; this.quiet = null; return { type: 'woke' }; }
    // An axis that jumped and stays there (a pickup switch, a sensor falling asleep) is the new rest, not a press.
    if (n === axes && !this.result && t - this.sigAt > 2500) { base.rebase(f); this.#clear(); this.armed = false; this.quiet = null; return null; }
    if (this.result) { if (!this.#still(this.result.source, f)) { const r = this.result; this.armed = false; this.quiet = null; return this.#finish(r); } return null; }
    if (t - this.t0 >= STABLE_MS && t - this.sigAt >= STABLE_MS) {
      const r = this.#evaluate(t); if (!r || r.source?.t === 'x') return null;                                  // axes only count once they came back
      if (r.type === 'used') { if (this.told) return null; this.told = true; return r; }
      this.result = r; return { ...r, type: 'down' };
    }
    return null;
  }
  /** Springy analog controls (a hall-effect strum bar on an axis) glide instead of snapping: accept a clear stroke away from a steady rest and back. */
  #flicks(f, t) {
    const { base, layout } = this;
    for (let i = 0; i < base.a.length; i++) {
      if (base.glide[i] < 5 || base.busyA[i] || layout.isHat(i) || (layout.isRaw('a', i) && layout.axes[i].size < 8)) continue;
      const v = f.a[i]; let e = this.flick.get(i); if (!e) this.flick.set(i, e = { rest: v, at: v, since: t, peak: v, away: 0, done: 0 });
      if (Math.abs(v - e.at) > .03) { e.at = v; e.since = t; }
      if (!e.away) { if (t - e.since > 120) e.rest = v; if (Math.abs(v - e.rest) > .3) { e.away = t; e.peak = v; e.done = 0; e.mids = 0; } continue; }
      if (Math.abs(v - e.rest) > Math.abs(e.peak - e.rest)) e.peak = v; if (v !== e.was && Math.abs(v) < .8) e.mids++; e.was = v;
      if (Math.abs(v - e.rest) < .12) e.done ||= t; else if (t - e.away > 900) { e.away = 0; e.rest = v; continue; }
      if (!e.done || t - e.done < 70) continue;
      const ok = Math.abs(e.peak - e.rest) >= .45 && !this.t0 && (e.mids >= 2 || !layout.isRaw('a', i)); // raw sensor bytes wrap from end to end
      const s = { t: 'x', i: layout.axisId(i), rest: +e.rest.toFixed(4), on: +e.peak.toFixed(4) }; e.away = 0;
      if (ok && this.armed && !this.used().some(u => overlaps(u.source, s, layout))) return { type: 'press', source: s, all: [s] };
    }
    return null;
  }
  #finish(r) {
    this.#clear();
    if (!this.twice) return { ...r, type: 'done' };
    if (!this.first) { this.first = r; return { ...r, type: 'again' }; }
    const both = r.all.filter(c => this.first.all.some(d => c.t === d.t && overlaps(c, d, this.layout))); this.first = null;
    return both.length ? { type: 'done', source: both[0], all: both } : { type: 'differs' };
  }
  #still(s, f) { return s.t === 'b' ? this.base.buttonOff(this.layout.buttonIndex(s.i), f) : this.base.axisOff(this.layout.axisIndex(s.i), f); }
  #see(k, i, v, t) {
    const key = k + i; let e = this.seen.get(key); if (!e) this.seen.set(key, e = { k, i, t0: t, last: t, v, peak: v, lo: v, hi: v, settledAt: t, val: v, vAt: t, dwell: 0 });
    if (Math.abs(v - e.val) > .06) { e.val = v; e.vAt = t; } if (t - e.vAt >= e.dwell) { e.dwell = t - e.vAt; e.v = e.val; e.settledAt = e.vAt; }
    e.last = t; e.lo = Math.min(e.lo, v); e.hi = Math.max(e.hi, v);
  }
  #evaluate(t) {
    const c = []; for (const e of this.seen.values()) { if (t - e.t0 < MIN_MS) continue; const s = e.k === 'b' ? this.#button(e) : this.#axis(e); if (s) c.push({ ...s, t0: e.t0, i: e.i }); }
    if (!c.length) return null;
    c.sort((p, q) => q.score - p.score || p.t0 - q.t0 || p.i - q.i);
    const claimed = this.used(), free = [], owners = [];
    for (const x of c) { const o = claimed.find(u => overlaps(u.source, x.source, this.layout)); if (o) owners.push(o.control); else free.push(x); }
    if (!free.length) return { type: 'used', control: owners[0], sources: c.map(x => x.source) };
    // Leftovers of a claimed control (its pressure axis, its duplicate flag) are not a new control.
    if (owners.length && free[0].score < 70) return { type: 'used', control: owners[0], sources: c.map(x => x.source) };
    return { type: 'press', source: free[0].source, all: free.map(x => x.source) };
  }
  #button(e) {
    const rest = this.base.b[e.i], id = this.layout.buttonId(e.i), falling = rest >= .5; let score = falling ? 80 : 100;
    if (this.layout.isRaw('b', e.i)) {
      score -= 10; const f = this.layout.bitsOf(id), nibble = this.layout.byId.get(`${f.region}:${f.bit >> 2 << 2}:4h`), byte = f.bit >> 3; let together = 0;
      for (const o of this.seen.values()) if (o.k === 'b') { const g = this.layout.buttons[o.i]; if (g.region === f.region && g.bit >> 3 === byte) together++; }
      if (together > 1) score -= 50; if (nibble && this.#hatNibble(nibble)) score -= 60;
    }
    return { score, source: { t: 'b', i: id, ...(falling ? { inv: true } : {}) } };
  }
  /** Four undescribed bits behave like a hat when they rest at 8 or 15 and jump to 0..7 in a way no single active-low button would. A half byte that already holds a learned button is no hat. */
  #hatNibble(f) {
    if (this.used().some(u => u.source.t === 'b' && overlaps(u.source, { t: 'v', i: f.id }, this.layout))) return false;
    const n = (v) => Math.round((v + 1) * 3.5), rest = n(this.base.a[f.out]), e = this.seen.get('a' + f.out), v = e ? n(e.v) : -1;
    return v >= 0 && v <= 7 && (rest === 8 || (rest === 15 && v !== 7));
  }
  #axis(e) {
    const rest = this.base.a[e.i], id = this.layout.axisId(e.i), raw = this.layout.isRaw('a', e.i), f = raw ? this.layout.axes[e.i] : null, v = e.v;
    if (f?.size === 4) return this.#hatNibble(f) && hatPos(v) >= 0 ? { score: 88, source: hatSource(id, hatPos(v)) } : null;
    if (this.layout.isHat(e.i) || Math.abs(rest) > 1.01) return hatPos(v) >= 0 ? { score: 90, source: hatSource(id, hatPos(v)) } : { score: 70, source: { t: 'v', i: id, at: [v], tol: .1 } };
    // Digital things on an axis snap to a level and stay there; a sensor glides. A slow travel means whammy, stick or tilt.
    if (e.dwell < 20 || e.settledAt - e.t0 > 90) return null;
    return { score: raw ? 40 : 75 + (Math.abs(v) > .95 || Math.abs(v) < .02 ? 5 : 0), source: { t: 'x', i: id, rest: +rest.toFixed(4), on: +v.toFixed(4) } };
  }
}

/** Per-axis travel statistics shared by the whammy and tilt detectors. Analog buttons are appended after the axes. */
class Travel {
  constructor(layout, base, exclude) {
    this.layout = layout; this.base = base; this.na = base.a.length; this.n = this.na + base.b.length;
    this.skip = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) { const s = this.source(i); this.skip[i] = exclude.some(u => overlaps(u, s, layout)) || (i < this.na && (base.counter[i] || base.noise[i] > 1.1 || layout.isHat(i) || Math.abs(base.a[i]) > 1.01)) || (i >= this.na && (base.busyB[i - this.na] || layout.isRaw('b', i - this.na))) ? 1 : 0; }
  }
  source(i) { return i < this.na ? { t: 'a', i: this.layout.axisId(i) } : { t: 'ba', i: this.layout.buttonId(i - this.na) }; }
  value(i, f) { return i < this.na ? f.a[i] : f.b[i - this.na]; }
  rest(i) { return i < this.na ? this.base.a[i] : this.base.b[i - this.na]; }
  noise(i) { return i < this.na ? this.base.noise[i] : 0; }
}

/** Whammy bar: the input that travels furthest and most smoothly away from rest and back. */
export class SweepDetector extends Travel {
  constructor(layout, base, exclude) { super(layout, base, exclude); this.ax = Array.from({ length: this.n }, (_, i) => ({ lo: this.rest(i), hi: this.rest(i), prev: null, tv: 0, away: false, cycles: 0, backAt: 0, mid: 0, seen: 0, movedAt: 0, restsLow: true, endAt: null })); }
  /** Returns null, {type:'moving', value} or {type:'done', source}. */
  feed(f, t) {
    let best = -1, bs = 0, sure = false;
    for (let i = 0; i < this.n; i++) {
      if (this.skip[i]) continue; const e = this.ax[i], v = this.value(i, f), r = this.rest(i); if (e.prev === null) { e.prev = v; continue; }
      if (v !== e.prev) { e.tv += Math.abs(v - e.prev); e.prev = v; e.movedAt = t; if (v > .03 && v < .97) e.mid++; e.seen |= 1 << Math.max(0, Math.min(15, Math.floor((i < this.na ? (v + 1) / 2 : v) * 15.99))); } e.lo = Math.min(e.lo, v); e.hi = Math.max(e.hi, v);
      const exc = Math.max(r - e.lo, e.hi - r), span = e.hi - e.lo, lim = Math.max(.22, this.noise(i) * 5) * (i < this.na ? 1 : .8); if (span < lim) continue;
      const d = Math.abs(v - r);
      if (!e.away && d > exc * .5 && d > lim * .7) e.away = true; else if (e.away && d < exc * .3) { e.away = false; e.cycles++; e.backAt = t; }
      const lo = v - e.lo < span * .06, hi = e.hi - v < span * .06; if (lo || hi) { e.endAt ??= t; if (t - e.movedAt > 130) e.restsLow = lo; } else e.endAt = null;
      const clean = Math.min(1, (e.cycles + .6) * 2 * span / Math.max(e.tv, .001)), cover = this.#covered(e.seen, i < this.na ? span / 2 : span), score = span * clean ** 2 * cover * (i < this.na ? 1 : 1.9);
      if (score > bs) { bs = score; best = i; sure = span >= (i < this.na ? .9 : .45) && cover > .4; }
    }
    if (best < 0) return null; const e = this.ax[best];
    // Something small or jumpy (the guitar moving about, a two-level input) only wins when nothing better turns up for a while.
    if (best !== this.lead) { this.lead = best; this.leadAt = t; }
    if (!sure && (t - this.leadAt < 4000 || this.layout.isRaw('a', best))) return { type: 'moving', value: .1, cycles: e.cycles };
    const parked = this.#twoSided(best) && e.cycles >= 2 && e.endAt !== null && t - e.endAt > 600;
    if (parked || (!e.away && (e.cycles >= 2 || (e.cycles >= 1 && t - e.backAt > 900)) && t - e.backAt > 60)) return { type: 'done', source: this.#source(best) };
    return { type: 'moving', index: best, value: Math.min(1, Math.abs(this.value(best, f) - this.rest(best)) / Math.max(.01, e.hi - e.lo)), cycles: e.cycles };
  }
  /** A bar passes through its whole travel. A signed sensor byte read as unsigned only jumps between the two ends. */
  #covered(seen, part) { let n = 0; for (let b = seen; b; b &= b - 1) n++; return Math.min(1, n / Math.max(1, part * 8)) ** 2; }
  /** Rock Band whammies report 0x7F when untouched but really run 0..255: the rest value lies inside the travel. The true rest is the end where the bar was last parked. */
  #twoSided(i) { const e = this.ax[i], r = this.rest(i), span = e.hi - e.lo; return r - e.lo > span * .25 && e.hi - r > span * .25; }
  #source(i) {
    const e = this.ax[i], r = this.rest(i), s = this.source(i);
    if (i >= this.na && e.mid < 2) return { t: 'b', i: s.i };
    if (this.#twoSided(i)) { const low = e.restsLow; return { ...s, rest: +(low ? e.lo : e.hi).toFixed(4), max: +(low ? e.hi : e.lo).toFixed(4), idle: +r.toFixed(4) }; }
    return { ...s, rest: +r.toFixed(4), max: +(r + ((e.hi - r > r - e.lo ? e.hi : e.lo) - r) * .97).toFixed(4) };
  }
}

/** Tilt: learn the playing pose, then the raised pose, and keep the input that separates them best relative to its noise. */
export class TiltDetector extends Travel {
  constructor(layout, base, exclude) { super(layout, base, exclude); this.phase = 'level'; this.rows = []; this.last = -1e9; this.t0 = null; this.at = null; }
  #window(t, ms) { while (this.rows.length && t - this.rows[0].t > ms) this.rows.shift(); return this.rows; }
  #stats(i) { const v = Float32Array.from(this.rows, r => r.v[i]).sort(), n = v.length; return { med: v[n >> 1], noise: v[Math.floor(n * .9)] - v[Math.floor(n * .1)] }; }
  /** Returns null, {type:'level'} (now raise it), {type:'raising', value}, {type:'raised', source} (now lower it) or {type:'done', source}. */
  feed(f, t) {
    this.t0 ??= t;
    if (t - this.last >= 10) { this.last = t; const v = new Float32Array(this.n); for (let i = 0; i < this.n; i++) v[i] = this.skip[i] ? 0 : this.value(i, f); this.rows.push({ t, v }); }
    if (this.phase === 'level') {
      if (t - this.t0 < 800) return { type: 'leveling', value: (t - this.t0) / 800 };
      this.#window(t, 700); this.level = Array.from({ length: this.n }, (_, i) => this.skip[i] ? null : this.#stats(i)); this.phase = 'raise'; this.rows = []; this.t0 = t; return { type: 'level' };
    }
    if (this.phase === 'raise') {
      this.#window(t, 400); if (this.rows.length < 30 || t - this.t0 < 450) return null;
      let best = -1, bs = 0, bm = null, bd = 0;
      for (let i = 0; i < this.n; i++) { if (this.skip[i]) continue; const l = this.level[i], v = this.rows[this.rows.length - 1].v[i]; if (Math.abs(v - l.med) < .15) continue; const s = this.#stats(i), d = Math.abs(s.med - l.med); if (d < .18 || s.noise > .4 * d + .04) continue; 
        // A raw byte can be read signed or unsigned. Resting next to the rail means the next wobble may wrap around: prefer the other reading.
        const q = d / (l.noise + s.noise + .06) * (Math.abs(l.med) > .8 && i < this.na && this.layout.isRaw('a', i) ? .6 : 1); if (q > bs) { bs = q; best = i; bm = s; bd = d; } }
      if (best < 0 || bs < (bd > .4 ? .7 : t - this.t0 > 2500 ? .9 : 1.8)) { this.at = null; return best >= 0 ? { type: 'raising', value: .2 } : null; }
      if (!this.at || this.at.i !== best || Math.abs(this.at.med - bm.med) > .12) { this.at = { i: best, med: bm.med, t }; return { type: 'raising', value: .3 }; }
      if (t - this.at.t < 350) return { type: 'raising', value: .3 + .7 * (t - this.at.t) / 350 };
      const s = this.source(best), l = this.level[best], digital = best >= this.na;
      this.found = digital ? { t: 'b', i: s.i, ...(l.med > .5 ? { inv: true } : {}) } : { ...s, rest: +l.med.toFixed(4), max: +bm.med.toFixed(4), noise: +(l.noise + bm.noise).toFixed(4) };
      this.best = best; this.phase = 'lower'; this.t0 = t; return { type: 'raised', source: this.found };
    }
    const l = this.level[this.best].med, back = Math.abs(this.value(this.best, f) - l) < .45 * Math.abs(this.at.med - l) + .02;
    if (!back) this.backAt = null; else this.backAt ??= t;
    return (back && t - this.backAt > 150) || t - this.t0 > 5000 ? { type: 'done', source: this.found } : null;
  }
}

/** Controls sharing one side of one axis (a stepped axis): match exact levels instead of "past half way". Rewrites the sources in place. */
export function levels(sources) {
  const level = (s) => s.t === 'x' ? s.on : s.t === 'v' && s.at.length === 1 ? s.at[0] : null, turn = [];
  for (const s of sources) {
    if (s.t !== 'x') continue; const mates = sources.filter(o => o !== s && o.i === s.i && level(o) !== null && Math.sign(level(o) - s.rest) === Math.sign(s.on - s.rest));
    if (mates.length) turn.push([s, Math.min(Math.abs(s.on - s.rest), ...mates.map(o => Math.abs(level(o) - s.on))), mates]);
  }
  for (const [s, gap, mates] of turn) { const tol = +Math.max(.02, gap * .45).toFixed(3); for (const o of mates) if (o.t === 'v') o.tol = Math.min(o.tol, tol); s.t = 'v'; s.at = [s.on]; s.tol = tol; delete s.rest; delete s.on; }
}
