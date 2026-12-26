import { boxBlur, percentile } from './dsp.js';
import { TAUS, NT, autocorr, fitRigid, metre, pulseScore } from './tempo.js';
import { TPB } from './groove.js';

const near = (t, ref, len) => ref + Math.round((t - ref) / len) * len;
const NEUTRAL = 60 / 92;

/**
 * Causal beat grid. Evidence is gathered over the last seconds exactly as in the offline analysis (pulse autocorrelation, rigid fit on refined onsets,
 * metre vote), but the grid itself only ever moves forward: beats already given out stay, small errors are followed at once, and a different
 * octave or phase has to win repeatedly before the count changes.
 */
export class LiveBeat {
  constructor() { this.beats = []; this.first = 0; this.fresh = []; this.len = 0; this.ref = 0; this.down = -1; this.reset(); }
  /** A new song: tempo evidence starts over, beats already given out stay. */
  reset() { this.score = null; this.tau = 0; this.rival = 0; this.table = new Map(); this.votes = 0; this.seen = -1; this.metreAt = 0; this.since = -1; this.locked = false; this.conf = 0; this.coh = 0; this.miss = 0; this.loose = 0; }
  get bpm() { return this.len ? 60 / this.len : 0; }
  /** Index (0..3) of the beats that start a bar, counted from the first beat ever given out. */
  get downbeat() { return this.down < 0 ? 0 : this.down & 3; }
  shift(d) { this.beats = this.beats.map(t => t - d); this.ref -= d; this.metreAt -= d; if (this.seen >= 0) this.seen = Math.max(0, this.seen - d); this.since -= d; }

  /**
   * Weighs the last seconds. D: detection curve at 200/s starting at time t0. ev: recent events with a scalar weight w. fx: feature curves.
   */
  listen(now, D, t0, ev, fx, rate) {
    if (this.since < 0) this.since = Math.max(t0, now - 1); if (now - this.since < 3.2) return; const from = Math.max(t0, this.since);
    const a = Math.round((from - t0) * rate), n = (D.length - a) >> 1, O = new Float32Array(n); for (let i = 0; i < n; i++) O[i] = Math.max(D[a + 2 * i], D[a + 2 * i + 1]);
    const loc = boxBlur(O, 40); for (let i = 0; i < n; i++) O[i] = Math.max(0, O[i] - loc[i] * .8); const r2 = rate / 2, r = autocorr(O, Math.min(n - 2, Math.round(540 * r2 / 100)));
    const s = TAUS.map(t => pulseScore(r, t * r2)), base = percentile(Float32Array.from(s), .5); this.score = this.score ? this.score.map((v, i) => v * .8 + (s[i] - base) * .2) : s.map(v => (v - base) * .5);
    let b = 0; const own = (i) => this.tau && Math.abs(Math.log(TAUS[i] / this.tau)) < .025 ? .06 : 0; for (let i = 1; i < NT; i++) if (this.score[i] + own(i) > this.score[b] + own(b)) b = i;
    this.conf += (Math.min(1, Math.max(0, s[b] * 2.2)) - this.conf) * .3; this.steady = this.conf > (this.locked ? .16 : .27); if (!this.steady) { if (this.conf < .16) this.locked = false; return; }
    if (!this.tau || Math.abs(Math.log(TAUS[b] / this.tau)) > .03) { if (!this.tau || ++this.rival >= 4) { this.tau = TAUS[b]; this.rival = 0; this.metreAt = 0; if (this.len && ![1, 2, .5].some(m => Math.abs(this.len / (this.tau * m) - 1) < .06)) { this.locked = false; this.seen = -1; } } } else this.rival = 0;
    this.#fit(now, from, ev, fx);
  }
  #fit(now, from, ev, fx) {
    const f = fitRigid(ev, Math.max(from, now - (this.loose > .5 ? 6 : 9)), now, this.tau); if (!f) return; this.coh = f.coh; if (f.coh < .3) return; const q = f.T / f.h;
    if (!this.locked) { if (now >= this.metreAt) { this.metreAt = now + .9; this.#first(now, from, ev, fx, f); } if (!this.locked) return; }
    const mult = [1, 2, .5].find(m => Math.abs(this.len / (f.T * m) - 1) < .06);
    if (mult) {
      // Follow the lattice. Produced music is a flywheel: small steady corrections, so a vague passage cannot drag the count onto a neighbouring 16th.
      // A human drummer (loose: the fitted tempo keeps moving) is followed at once.
      const p = near(now, this.ref, this.len), on = near(p, f.a, q), e = on - p, age = now - this.seen, L = f.T * mult; if (f.coh > .5) this.loose += ((Math.abs(L / this.len - 1) > .0022 ? 1 : 0) - this.loose) * .15;
      const free = age < 4 || this.loose > .3 || this.miss >= 3, tol = free ? q * .51 : Math.min(q * .36, .04); if (Math.abs(e) > tol) { if (f.coh > .5) this.miss++; } else { if (Math.abs(e) < .025) this.miss = 0; const g = free ? 1 : f.coh > .5 ? .5 : .2, k = Math.round((p - this.ref) / this.len) & 3; this.len += (L - this.len) * (free ? 1 : g * .5); this.ref = p + e * g - k * this.len; }
    }
    if (now >= this.metreAt && this.beats.length > 8) { this.metreAt = now + 2; this.#review(now, from, ev, fx, f.h * (mult === 2 ? 2 : 1)); }
  }
  /** First decision: which lattice point is the beat, how many pulses make one, and which beat is "one". */
  #first(now, from, ev, fx, f) {
    let best = null; for (let k = 0; k < f.h; k++) { const p0 = f.a + k * f.T / f.h, ps = []; for (let i = Math.ceil((Math.max(from, now - 15) - p0) / f.T); p0 + i * f.T < now - .15; i++) ps.push(p0 + i * f.T); if (ps.length < 8) continue; for (const v of metre(fx, ev, ps).votes) if (!best || v.score > best.s) best = { len: f.T * v.mult, ref: ps[v.off], s: v.score }; }
    if (best) { this.#adopt(best, now); this.locked = true; }
  }
  /**
   * Is the count still right? Other readings of the same tracked beats (shifted by 16ths, half or double speed, another "one") keep a running score,
   * and take over only when clearly better for a while; the longer the count has held, the clearer. Using tracked beats makes this immune to tempo drift.
   */
  #review(now, from, ev, fx, div) {
    const t0 = Math.max(from, now - 18), idx = this.beats.findIndex(t => t >= t0), base = this.beats.slice(idx), k0 = this.first + idx - this.down; if (idx < 0) return; for (const t of this.ahead(6)) if (t < now - .15) base.push(t); if (base.length < 10) return;
    const seen = new Map(), at = (i, x) => i + 1 < base.length ? base[i] + (base[i + 1] - base[i]) * x : base[i] + this.len * x;
    const add = (ps, step, shift, mults) => { for (const force of mults) for (const v of metre(fx, ev, ps, { forceMult: force }).votes) { const m = step * v.mult, bar = 32 * m, o = (((Math.round((k0 + v.off * step + shift) * 8) % bar) + bar) % bar), k = m + ':' + o; let i = v.off; while (i + 4 * v.mult < ps.length) i += 4 * v.mult; if (!(seen.get(k)?.s >= v.score)) seen.set(k, { s: v.score, len: this.len * m, ref: ps[i] }); } };
    for (let j = 0; j < div; j++) add(base.map((_, i) => at(i, j / div)), 1, j / div, 60 / this.len > 118 ? [1, 2] : [1]); if (60 / this.len < 92) for (const j of [0, 1]) add(base.flatMap((_, i) => [at(i, j / 4), at(i, j / 4 + .5)]), .5, j / 4, [1]);
    const n = ++this.votes, a = Math.max(.1, 1 / n); for (const [k, v] of seen) { const o = this.table.get(k); this.table.set(k, o === undefined ? v.s : o + (v.s - o) * a); }
    const mine = this.table.get('1:0') ?? -9, age = Math.min(1, (now - this.seen) / 30); let top = null, tv = -9; for (const [k, v] of this.table) { if (k === '1:0' || !seen.has(k)) continue; const [m, o] = k.split(':'), x = v - (m !== '1' ? .08 : o & 7 ? .03 : 0); if (x > tv) { tv = x; top = k; } }
    if (top && tv > mine + .03 + .07 * age) this.#adopt(seen.get(top), now, top);
  }
  #adopt(v, now, key) {
    const old = this.table, [m, o] = (key || '0:0').split(':').map(Number); this.len = v.len; this.ref = v.ref; this.seen = now; this.table = new Map();
    // a shift keeps the scores (renamed), a new beat length starts over
    if (m === 1) for (const [k, s] of old) { const [q, p] = k.split(':').map(Number); this.table.set(q + ':' + (((p - o) % (32 * q)) + 32 * q) % (32 * q), s); } else this.votes = 0;
  }

  /** Gives out every beat up to `limit`; without a pulse (speech, ambience) a calm neutral count. */
  advance(limit, now) {
    if (!this.len) { if (limit < 5) return; this.len = NEUTRAL; this.ref = Math.max(0, limit - 3 * NEUTRAL); }
    if (!this.beats.length && this.locked | limit > 5) { const d = this.ref - Math.floor(this.ref / this.len) * this.len; for (let t = d; t <= limit; t += this.len) this.#give(t); }
    if (this.beats.length) for (let t = this.#next(this.beats.at(-1)); t <= limit; t = this.#next(t)) this.#give(t);
    if (this.beats.length > 160) { const k = this.beats.length - 100; this.beats.splice(0, k); this.first += k; }
  }
  #next(last) { let t = near(last + this.len, this.ref, this.len); if (t - last < .55 * this.len) t += this.len; return t; }
  #give(t) { this.beats.push(t); this.fresh.push(t); if ((Math.round((t - this.ref) / this.len) & 3) === 0) this.down = this.first + this.beats.length - 1; }
  /** Beat times from the last given one onwards, as currently predicted. */
  ahead(n) { const out = []; let t = this.beats.at(-1); for (let i = 0; i < n; i++) out.push(t = this.#next(t)); return out; }
  /** Position of time t: k absolute beat number, f phase 0..1, len, bar 0..3 position in the bar, tick = straight/triplet tick chosen by the caller. */
  locate(t) {
    const b = this.beats, n = b.length; if (n < 2) return null; if (t < b[0]) { const len = b[1] - b[0], q = Math.floor((t - b[0]) / len); return this.#pos(q, (t - b[0]) / len - q, len, b[0] + q * len); }
    if (t < b[n - 1]) { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= t) lo = m; else hi = m; } return this.#pos(lo, (t - b[lo]) / (b[hi] - b[lo]), b[hi] - b[lo], b[lo]); }
    let i = n - 1, a = b[i]; for (const z of this.ahead(12)) { if (t < z) return this.#pos(i, (t - a) / (z - a), z - a, a); a = z; i++; } return this.#pos(i, 0, this.len, a);
  }
  #pos(i, f, len, t) { const k = this.first + i; return { k, f, len, t, bar: (((k - Math.max(0, this.down)) % 4) + 4) % 4, tick0: k * TPB }; }
}
