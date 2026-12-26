import { Bender, OctaveUp } from '../audio/dsp/bender.js';
/**
 * What the game does to the lead part, on the audio thread: drop it on a miss, bend it with the whammy bar, send its octave to the
 * Villainy shimmer. Mirrors the song player's chain in src/audio so live tabs and library songs feel the same.
 */
export class LeadChain {
  constructor(sampleRate, n = 128) { this.bend = new Bender(); this.oct = new OctaveUp(); this.wet = new Float32Array(n); this.mix = new Float32Array(n); this.gate = 1; this.to = 1; this.star = false; this.z = new Float64Array(4); this.dip = Math.tan(Math.PI * 1150 / sampleRate); }
  set muted(v) { this.to = v ? 0 : 1; }
  set whammy(v) { this.bend.target = v; }
  /** l, r: mix, changed in place. c: lead stem. lead, shim: optional effect sends. */
  run(l, r, c, lead, shim, n = 128) {
    const { wet, mix, z } = this, g = this.dip, kq = 1.9, a1 = 1 / (1 + g * (g + kq)); this.bend.run(c, wet, mix, n);
    if (this.gate === 1 && this.to === 1 && this.bend.wet === 0 && mix[0] === 0) { if (lead) for (let i = 0; i < n; i++) lead[i] = c[i]; }
    else for (let i = 0; i < n; i++) {
      this.gate = this.to > this.gate ? Math.min(this.to, this.gate + 1 / 160) : Math.max(this.to, this.gate - 1 / 260); const u = this.gate, gt = u >= 1 ? 1 : u * u * (3 - 2 * u), w = mix[i], d = 1 - gt;
      const cut = c[i] * (1 - gt * (1 - w)), add = gt * w * wet[i]; let x = l[i] - cut + add, y = r[i] - cut + add;
      const p = a1 * (z[0] + g * (x - z[1])); z[1] += 2 * g * p; z[0] = 2 * p - z[0]; const q = a1 * (z[2] + g * (y - z[3])); z[3] += 2 * g * q; z[2] = 2 * q - z[2];
      if (d > 0) { const e = 1 - .12 * d; x = (x - p * kq * .5 * d) * e; y = (y - q * kq * .5 * d) * e; }      // duck the mid band too, so a miss is heard where the lead is thin
      l[i] = x; r[i] = y; if (lead) lead[i] = (c[i] * (1 - w) + wet[i] * w) * gt;
    }
    if (shim && lead) { if (this.star) this.oct.run(lead, shim, n); else shim.fill(0); }
  }
}
