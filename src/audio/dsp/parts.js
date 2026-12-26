import { Bender } from './bender.js';
import { BAND, PARTS } from './compact.js';
const Q = 128, P = PARTS.length, arrays = () => PARTS.map(() => new Float32Array(Q));
/** Frames for a part to leave and to come back: 10 ms out, 6 ms in. A hit must bring the instrument back at once. */
export const DROP = 480, BACK = 288;
/** A value that gets to where it is sent on a smooth curve, from wherever it is. */
class Fade {
  constructor(v) { this.jump(v); }
  jump(b) { this.v = this.a = this.b = b; this.i = this.len = 0; }
  to(b, len) { if (b === this.b) return; this.a = this.v; this.b = b; this.i = 0; this.len = len; }
  get still() { return this.i >= this.len; }
  at(b) { return this.i >= this.len && this.b === b; }
  run(out, n) {
    const { a, b, len } = this; if (this.i >= len) { out.fill(b, 0, n); return; } let i = this.i, v = b;
    for (let j = 0; j < n; j++) { if (++i >= len) v = b; else { const t = i / len; v = a + (b - a) * t * t * (3 - 2 * t); } out[j] = v; } this.i = i; this.v = v;
  }
}
/**
 * Everything players can do to their instruments. The song is always the original mix; a part that is turned down is subtracted from it,
 * so with nothing turned down the output is the original, bit for bit.
 * A game part ("guitar") owns whatever the chart lets it follow at that moment: the guitar, a keyboard riff, the 808.
 */
export class Parts {
  constructor() {
    this.sl = arrays(); this.sr = arrays(); this.G = arrays(); this.cut = arrays(); this.W = arrays();
    for (const k of ['g', 'mix', 'xl', 'xr', 'yl', 'yr', 'wetL', 'wetR', 'tmp', 'dip']) this[k] = new Float32Array(Q);
    this.gains = PARTS.map(() => new Fade(1)); this.heard = PARTS.map(() => new Fade(1));
    this.owners = PARTS.map((_, i) => ({ i, gate: new Fade(1), w: PARTS.map((_, s) => new Fade(+(s === i))), list: null, at: 0, bend: null, used: i === 0, mask: 1 << i, wide: false })); this.has = 0; this.dipping = false;
  }
  /** Bits of the stems that exist. */
  setPresent(mask) { this.has = mask; for (const o of this.owners) { o.at = 0; this.#aim(o, 0); for (let s = 0; s < P; s++) o.w[s].jump(o.mask >> s & 1); } }
  reset() { for (const g of this.gains) g.jump(1); for (const h of this.heard) h.jump(1); for (const o of this.owners) { o.gate.jump(1); o.list = null; o.bend = null; o.used = o.i === 0; } this.setPresent(0); }
  /** list = [from, mask, from, mask, …] in song samples, ascending. null = its own stem from start to end. */
  follow(i, list) { const o = this.owners[i]; o.list = list?.length ? list : null; o.at = 0; }
  arm(i) { this.owners[i].used = true; }
  gate(i, v) { const g = this.owners[i].gate; this.arm(i); g.to(v, v < g.v ? DROP : BACK); }
  gain(i, v) { this.gains[i].to(v, DROP); }
  bend(i, v) { const o = this.owners[i]; if (!o.bend && !v) return; this.arm(i); (o.bend ??= new Bender(true)).target = v; }
  /** Stems that may be needed at a moment's notice, as bits, so the time-stretcher keeps them ready. */
  get armed() {
    let m = 0; for (const o of this.owners) if (o.used) { if (o.list) for (let k = 1; k < o.list.length; k += 2) m |= this.#real(o.list[k]); else m |= this.#real(1 << o.i); }
    for (let s = 0; s < P; s++) if (!this.gains[s].at(1)) m |= 1 << s; return m & this.has;
  }
  /** A melodic part that has no stem of its own stands on the band, or else on the bass, so a miss is always heard. */
  #real(mask) { return mask & this.has || (mask & BAND ? BAND & this.has || 2 & this.has : 0); }
  #aim(o, p) {
    let m = 1 << o.i; const a = o.list; if (a) { let k = o.at; if (p < a[k]) k = 0; while (k + 2 < a.length && p >= a[k + 2]) k += 2; o.at = k; m = a[k + 1]; }
    o.mask = this.#real(m); o.wide = o.mask !== m || (m & BAND) === BAND;
  }
  /**
   * Applies gates, gains and whammies to n frames of the mix at song position p, in place. fetch(s, sl[s], sr[s]) delivers a stem, or false while it cannot.
   * `lead` receives the guitar player's line for the Villainy effects.
   */
  run(p, n, l, r, lead, fetch) {
    const { sl, sr, G, cut, W, g, mix, xl, xr, yl, yr, wetL, wetR, tmp, dip, gains, heard, has } = this; let got = 0, bad = 0, scaled = 0, touched = 0, bent = false; this.dipping = false;
    const need = (s) => { const b = 1 << s; if (!(got & b)) { got |= b; if (fetch(s, sl[s], sr[s])) heard[s].to(1, DROP); else { bad |= b; heard[s].jump(0); } } return !(bad & b); };
    for (let s = 0; s < P; s++) if (has >> s & 1 && !gains[s].at(1)) { gains[s].run(G[s], n); cut[s].set(G[s]); scaled |= 1 << s; touched |= 1 << s; }
    for (const o of this.owners) {
      if (!o.used) continue; this.#aim(o, p); let on = 0; for (let s = 0; s < P; s++) { const w = o.w[s]; w.to(o.mask >> s & 1, DROP); if (!w.at(0)) { if (has >> s & 1) on |= 1 << s; w.run(W[s], n); } }
      const down = !o.gate.at(1), B = o.bend, line = o.i === 0; if (down) o.gate.run(g, n); else g.fill(1); if (!down && !B && !line) continue;
      let wet = false;
      if (B || line) {
        xl.fill(0); xr.fill(0);
        for (let s = 0; s < P; s++) if (on >> s & 1 && need(s)) { const a = sl[s], b = sr[s], w = W[s]; if (scaled >> s & 1) { const k = G[s]; for (let i = 0; i < n; i++) { const v = w[i] * k[i]; xl[i] += a[i] * v; xr[i] += b[i] * v; } } else for (let i = 0; i < n; i++) { xl[i] += a[i] * w[i]; xr[i] += b[i] * w[i]; } }
        if (B) { wet = B.wet > 0 || B.target > 0; B.run(xl, yl, mix, n, xr, yr); if (wet) { if (!bent) { bent = true; wetL.fill(0); wetR.fill(0); } for (let i = 0; i < n; i++) { const v = g[i] * mix[i]; wetL[i] += yl[i] * v; wetR[i] += yr[i] * v; } } }
        if (line) for (let i = 0; i < n; i++) { const m = wet ? mix[i] : 0; lead[i] = .5 * g[i] * ((xl[i] + xr[i]) * (1 - m) + (wet ? (yl[i] + yr[i]) * m : 0)); }
      }
      if (down || wet) for (let s = 0; s < P; s++) if (on >> s & 1) { const c = cut[s], w = W[s]; if (!(touched >> s & 1)) { touched |= 1 << s; c.fill(1); } if (wet) for (let i = 0; i < n; i++) c[i] *= 1 - w[i] * (1 - g[i] * (1 - mix[i])); else for (let i = 0; i < n; i++) c[i] *= 1 - w[i] * (1 - g[i]); }
      if (down && o.wide) { if (!this.dipping) { dip.fill(1); this.dipping = true; } for (let i = 0; i < n; i++) dip[i] = Math.min(dip[i], g[i]); }
    }
    for (let s = 0; s < P; s++) if (touched >> s & 1 && need(s)) {
      const c = cut[s], a = sl[s], b = sr[s], h = heard[s]; if (!h.at(1)) { h.run(tmp, n); for (let i = 0; i < n; i++) c[i] = 1 + (c[i] - 1) * tmp[i]; }
      for (let i = 0; i < n; i++) { const v = c[i] - 1; l[i] += a[i] * v; r[i] += b[i] * v; }
    }
    if (bent) for (let i = 0; i < n; i++) { l[i] += wetL[i]; r[i] += wetR[i]; }
  }
}
