import { BLOCK, SR } from './dsp/constants.js';
import { PARTS } from './dsp/compact.js';
const RATE = SR / 512;
/** Loudness of each separate part at the moment you hear it, read from curves made while loading: no messages, no analysers, in step with songTime. */
export class PartMeter {
  constructor() { this.v = Object.fromEntries(PARTS.map(p => [p, 0])); this.env = null; }
  /** env: {index: Float32Array} RMS every 512 samples. Each part is scaled by its own loud passages. */
  set(env, parts) {
    this.env = null; for (const p of PARTS) this.v[p] = 0; if (!env || !parts.length) return;
    this.env = PARTS.map((p, i) => { const e = parts.includes(p) && env[i]; if (!e) return null; const s = Array.from(e).filter(x => x > .001).sort((a, b) => a - b); return { e, top: Math.max(.01, s[Math.floor(s.length * .97)] || 1) }; });
  }
  /** Raw RMS (0..1) of a part at song second t, before gains. */
  rms(part, t) { const q = this.env?.[PARTS.indexOf(part)]; if (!q || !(t >= 0)) return 0; const x = t * RATE - .5, i = Math.floor(x), f = x - i, a = q.e[i] ?? 0, b = q.e[i + 1] ?? 0; return a + (b - a) * f; }
  read(t, gains, down) { const v = this.v; for (let i = 0; i < PARTS.length; i++) { const p = PARTS[i], q = this.env?.[i]; v[p] = q && !down[i] ? Math.min(1, (this.rms(p, t) * gains[i] / q.top) ** .8) : 0; } return v; }
}
export const ENV_PER_BLOCK = BLOCK / 512;
