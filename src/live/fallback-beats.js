import { FM, HOP_S } from './fallback-features.js';
/**
 * Causal beat tracker for the fallback charter. Tempo: comb-filtered autocorrelation with a memory of ~10 s. Phase: at every beat the
 * last dozen beats vote on where the pulse sits; small errors are followed, a different phase must win clearly and repeatedly.
 * Beats are final ~0.6 s after they sound.
 */
const WINDOW = 940, COMMIT = Math.round(.62 / HOP_S), VOTES = 12;
export class BeatTracker {
  constructor(f) { this.f = f; this.period = 0; this.conf = 0; this.beats = []; this.fresh = []; this.removed = 0; this.ac = new Float32Array(240); this.mem = new Float32Array(320); this.x = new Float32Array(WINDOW); this.last = -1; this.lastTempoAt = 0; this.votes = 0; this.looks = 0; this.off = 0; }
  get bpm() { return this.period ? 60 / (this.period * HOP_S) : 0; }
  /** A new song: tempo evidence starts over, beats already given out stay. */
  reset() { this.looks = 0; this.votes = 3; this.off = 2; this.conf *= .5; }
  #flux(k, low = 1.2) { const f = this.f, i = k & FM; return k < 0 || k >= f.n ? 0 : f.low[i] * low + f.mid[i] + f.high[i] * .35; }
  frame(n) { if (n - this.lastTempoAt >= 46 && n > 260) { this.lastTempoAt = n; this.#tempo(n); } if (this.period && n % 4 === 0) this.#commit(n); }
  #tempo(n) {
    const W = Math.min(WINDOW, n - 8), ac = this.ac, s = n - W, x = this.x; let mean = 0, e0 = 0; for (let k = 0; k < W; k++) mean += x[k] = this.#flux(s + k); mean /= W; for (let k = 0; k < W; k++) { x[k] -= mean; e0 += x[k] * x[k]; }
    if (e0 < 1e-6) { this.conf *= .8; return; }
    for (let lag = 20; lag < 240; lag++) { let a = 0; for (let k = lag; k < W; k++) a += x[k] * x[k - lag]; ac[lag] = a / e0 * W / (W - lag); }
    const at = (l) => { const j = Math.floor(l); return l >= 238 ? 0 : ac[j] + (ac[j + 1] - ac[j]) * (l - j); }, mem = this.mem, near = (l) => this.period && Math.abs(l / this.period - 1) < .045; let bl = 0, bs = -1, j = 0;
    for (let l = 26.5; l < 104; l += .25, j++) { const o = Math.log2(60 / (l * HOP_S) / 118) / .75; let v = (at(l) + at(l * 2) * .7 + at(l / 2) * .25 + (l * 4 < 238 ? at(l * 4) * .5 : 0)) * Math.exp(-.5 * o * o); v = mem[j] += (v - mem[j]) * Math.max(.06, 1 / (1 + this.looks)); if (near(l)) v *= 1.22; if (v > bs) { bs = v; bl = l; } }
    this.looks++; if (bs <= 0) { this.conf *= .8; return; } this.conf += (Math.min(1, bs * .55) - this.conf) * .4;
    if (near(bl)) { this.period += (bl - this.period) * .18; this.votes = 0; } else if (!this.period || ++this.votes >= (Math.abs(Math.abs(Math.log2(bl / this.period)) - 1) < .08 ? 16 : 4)) { this.period = bl; this.votes = 0; }        // a new tempo must win for ~2 s, double or half time for ~8 s
  }
  /** A drop lands on a beat: put the pulse there if it is clearly somewhere else. */
  align(frame) { const p = this.period; if (!p || this.last < 0) return; let d = (frame - this.last) % p; if (d < 0) d += p; if (d > p / 2) d -= p; if (Math.abs(d) > p * .12) this.last += d; this.off = 0; }
  /** How strongly the last beats support a pulse at frame c. */
  #support(c) { let s = 0, w = 1; for (let k = -1; k < VOTES; k++) { const q = Math.round(c - k * this.period); s += w * Math.max(this.#flux(q, 3.2), this.#flux(q - 1, 3.2) * .9, this.#flux(q + 1, 3.2) * .9); if (k >= 0) w *= .93; } return s; }
  #commit(n) {
    const p = this.period, lim = n - COMMIT;
    if (this.last < 0) { let b = -1, at = 0; for (let c = lim - Math.ceil(p); c < lim; c++) { const s = this.#support(c); if (s > b) { b = s; at = c; } } while (at - p > 0) at -= p; this.last = at - p; }
    while (this.last + p <= lim) {
      const want = this.last + p, h = Math.round(p / 2); let here = -1, dh = 0, best = -1, db = 0;
      for (let d = -h; d < h; d++) { const s = this.#support(want + d); if (Math.abs(d) <= p * .09 && s > here) { here = s; dh = d; } if (s > best) { best = s; db = d; } }
      let next = want + dh * .45; if (best > here * 1.13) { if (++this.off >= 3) { next = want + db + (p + db < p * .6 ? p : 0); this.off = 0; } } else this.off = 0;
      if (next > lim) break; this.last = next; const t = Math.max(0, this.f.time(next)); this.beats.push(t); this.fresh.push(t); if (this.beats.length > 256) { this.beats.splice(0, 64); this.removed += 64; }
    }
  }
  /** Position of t on the grid: {beat phase 0..1, index, len}. Extrapolates past the last committed beat. */
  locate(t) {
    const b = this.beats, n = b.length, len = this.period * HOP_S; if (n < 2 || !len) return null;
    let i = n - 1; while (i > 0 && b[i] > t) i--; const L = i < n - 1 ? b[i + 1] - b[i] : len, q = (t - b[i]) / L; return { i: this.removed + i + Math.floor(q), phase: q - Math.floor(q), len: L, start: b[i] + Math.floor(q) * L };
  }
}
