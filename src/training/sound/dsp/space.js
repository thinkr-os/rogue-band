import { SR } from '../../../audio/dsp/constants.js';
const RING = 1 << 17, MASK = RING - 1, LEN = [1123, 1301, 1531, 1709, 1949, 2179, 2437, 2663], PRE = 1 << 11, H = .35355339, XF = 1440;
/**
 * Delay and plate for the player's guitar, fed after the gate, so a missed note leaves no echo and a bent note echoes bent.
 * The settings belong to the riff being played; a new delay time crossfades in instead of sliding the pitch.
 */
export class LeadSpace {
  constructor() {
    this.dl = new Float32Array(RING); this.dr = new Float32Array(RING); this.w = 0; this.d = this.was = 24000; this.xf = 0; this.hl = this.hr = this.ll = this.lr = this.ha = this.hb = 0; this.p = { fb: .3, echo: .15, verb: .15 }; this.echo = this.verb = 0;
    this.lines = LEN.map(n => new Float32Array(n)); this.at = new Int32Array(8); this.s = new Float64Array(8); this.g = new Float64Array(8); this.pl = new Float32Array(PRE); this.pr = new Float32Array(PRE); this.pw = 0; this.ap = [142, 107, 379, 277].map(n => new Float32Array(n)); this.aw = new Int32Array(4); this.ol = this.or = this.al = this.ar = 0; this.odd = 0; this.idle = 1e9; this.#decay(1.6);
  }
  #decay(t) { this.time = t; for (let k = 0; k < 8; k++) this.g[k] = Math.pow(10, -3 * LEN[k] / (SR / 2) / t); }
  set({ delay, fb, echo, verb, time }) { const d = Math.min(RING - 2, Math.max(480, Math.round(delay * SR))); if (d !== this.d) { this.was = this.d; this.d = d; this.xf = XF; } this.p = { fb, echo, verb }; if (time !== this.time) this.#decay(time); }
  #pass(b, k, x) { const w = this.aw[k], y = b[w], v = x - .62 * y; b[w] = v; this.aw[k] = w + 1 === b.length ? 0 : w + 1; return y + .62 * v; }
  /** Adds the wet signal of inL/inR to outL/outR. */
  run(inL, inR, outL, outR, n) {
    let loud = false; for (let i = 0; i < n; i++) if (inL[i] > 1e-6 || inL[i] < -1e-6) { loud = true; break; } this.idle = loud ? 0 : this.idle + n; if (this.idle > SR * 6) return; // asleep once everything has died away
    const { dl, dr, lines, at, s, g, ap, pl, pr } = this, { fb } = this.p, tE = this.p.echo, tV = this.p.verb;
    for (let i = 0; i < n; i++) {
      this.hl += (inL[i] - this.hl) * .0448; this.hr += (inR[i] - this.hr) * .0448; this.ll += (inL[i] - this.hl - this.ll) * .423; this.lr += (inR[i] - this.hr - this.lr) * .423; this.echo += (tE - this.echo) * .0004; this.verb += (tV - this.verb) * .0004;
      const w = this.w; let x = dl[(w - this.d) & MASK], y = dr[(w - this.d) & MASK]; if (this.xf > 0) { const k = this.xf-- / XF; x += (dl[(w - this.was) & MASK] - x) * k; y += (dr[(w - this.was) & MASK] - y) * k; }
      this.ha += (x - this.ha) * .02; this.hb += (y - this.hb) * .02; this.al += (x - this.ha - this.al) * .62; this.ar += (y - this.hb - this.ar) * .62; dl[w] = this.ll + fb * this.ar; dr[w] = this.lr * .4 + fb * this.al; this.w = (w + 1) & MASK; outL[i] += x * this.echo; outR[i] += y * this.echo;
      // plate at half rate: every second sample runs the network, the one between is interpolated
      if (this.odd ^= 1) {
        const pw = this.pw; let a = pl[(pw - 720) & (PRE - 1)], b = pr[(pw - 720) & (PRE - 1)]; pl[pw] = this.ll + 1e-18; pr[pw] = this.lr; this.pw = (pw + 1) & (PRE - 1); a = this.#pass(ap[1], 1, this.#pass(ap[0], 0, a)); b = this.#pass(ap[3], 3, this.#pass(ap[2], 2, b));
        const a0 = lines[0][at[0]], a1 = lines[1][at[1]], a2 = lines[2][at[2]], a3 = lines[3][at[3]], a4 = lines[4][at[4]], a5 = lines[5][at[5]], a6 = lines[6][at[6]], a7 = lines[7][at[7]], nl = (a0 + a2 - a4 + a6) * .35, nr = (a1 + a3 - a5 + a7) * .35;
        const b0 = a0 + a1, b1 = a0 - a1, b2 = a2 + a3, b3 = a2 - a3, b4 = a4 + a5, b5 = a4 - a5, b6 = a6 + a7, b7 = a6 - a7, c0 = b0 + b2, c1 = b1 + b3, c2 = b0 - b2, c3 = b1 - b3, c4 = b4 + b6, c5 = b5 + b7, c6 = b4 - b6, c7 = b5 - b7, dc = .66;
        s[0] += ((c0 + c4) * H - s[0]) * dc; s[1] += ((c1 + c5) * H - s[1]) * dc; s[2] += ((c2 + c6) * H - s[2]) * dc; s[3] += ((c3 + c7) * H - s[3]) * dc; s[4] += ((c0 - c4) * H - s[4]) * dc; s[5] += ((c1 - c5) * H - s[5]) * dc; s[6] += ((c2 - c6) * H - s[6]) * dc; s[7] += ((c3 - c7) * H - s[7]) * dc;
        lines[0][at[0]] = s[0] * g[0] + a; lines[1][at[1]] = s[1] * g[1] + b; lines[2][at[2]] = s[2] * g[2] - a; lines[3][at[3]] = s[3] * g[3] - b; lines[4][at[4]] = s[4] * g[4] + b; lines[5][at[5]] = s[5] * g[5] + a; lines[6][at[6]] = s[6] * g[6] + a; lines[7][at[7]] = s[7] * g[7] + b;
        for (let k = 0; k < 8; k++) if (++at[k] === LEN[k]) at[k] = 0; outL[i] += (this.ol + nl) * .5 * this.verb; outR[i] += (this.or + nr) * .5 * this.verb; this.ol = nl; this.or = nr;
      } else { outL[i] += this.ol * this.verb; outR[i] += this.or * this.verb; }
    }
  }
}
