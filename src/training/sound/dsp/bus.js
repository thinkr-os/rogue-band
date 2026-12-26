import { SR } from '../../../audio/dsp/constants.js';
import { sat } from '../../../library/demo/dsp.js';
const B = 16, KNEE = .6, TOP = 1.12, SPAN = TOP - KNEE;
/**
 * The mix bus of the demo songs (slow 2.2:1 glue, then a rounding clip) as a running process, so riff after riff goes through one
 * unbroken compressor and nothing resets at a bar line. True peaks are left to the engine's limiter behind the volume controls.
 */
export class Bus {
  constructor({ thresh = -10, ratio = 2.2, attack = .02, release = .18, knee = 8, input = 1, drive = 2 } = {}) { this.th = thresh; this.sl = 1 / ratio - 1; this.kn = knee; this.aA = 1 - Math.exp(-1 / (attack * SR / B)); this.aR = 1 - Math.exp(-1 / (release * SR / B)); this.env = -60; this.g = 1; this.input = input; this.drive = drive; }
  run(l, r, n) {
    const { th, sl, kn, input, drive } = this;
    for (let i = 0; i < n; i += B) {
      let p = 0; for (let k = i; k < i + B; k++) { const a = Math.abs(l[k]), b = Math.abs(r[k]); if (a > p) p = a; if (b > p) p = b; } const lv = p > 1e-6 ? 20 * Math.log10(p * input) : -120; this.env += (lv - this.env) * (lv > this.env ? this.aA : this.aR);
      const o = this.env - th, red = o <= -kn / 2 ? 0 : o >= kn / 2 ? o * sl : sl * (o + kn / 2) ** 2 / (2 * kn), to = Math.pow(10, red / 20), st = (to - this.g) / B;
      for (let k = i; k < i + B; k++) { this.g += st; const g = this.g * input * drive; let x = l[k] * g, y = r[k] * g; const q = Math.max(x < 0 ? -x : x, y < 0 ? -y : y); if (q > KNEE) { const c = (KNEE + SPAN * sat((q - KNEE) / SPAN)) / q; x *= c; y *= c; } l[k] = x; r[k] = y; } this.g = to;
    }
  }
}
