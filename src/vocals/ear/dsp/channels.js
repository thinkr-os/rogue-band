import { HOP48 } from './constants.js';
const CLEARER = 2.5, PATIENCE = 60;
/**
 * One voice out of the two channels of a microphone. Both sides of a Yeti hear the same person, and their sum has less hiss than either. But a plug may carry the voice
 * on one side only, and some cheap microphones turn one side upside down, so that the sum cancels. So: whichever of left, sum and right stands clearest above its own
 * noise, the sum when in doubt, and a change only when another one was 4 dB clearer for half a second, because the music canceller has to learn each of them anew.
 * side 0 or 1: the player said which input is theirs, and nothing else is listened to.
 */
export class Channels {
  constructor(side = null) { this.side = side; this.top = new Float64Array(3); this.low = new Float64Array(3).fill(1); this.want = 1; this.wait = 0; this.pan = .5; this.out = new Float32Array(HOP48); }
  pick(l, r, stereo) {
    if (!stereo || this.side === 0) return l; if (this.side === 1) return r; const { top, low, out } = this; let a = 0, b = 0, c = 0; for (let i = 0; i < HOP48; i += 3) { const m = (l[i] + r[i]) * .5; a += l[i] * l[i]; b += m * m; c += r[i] * r[i]; }
    for (let k = 0; k < 3; k++) { const e = k === 0 ? a : k === 1 ? b : c; top[k] = Math.max(e, top[k] * .9985); low[k] = e < low[k] ? low[k] + (e - low[k]) * .2 : low[k] * 1.002 + 1e-12; }
    const clear = (k) => top[k] / (low[k] + 1e-9); let best = 1; for (const k of [0, 2]) if (clear(k) > clear(best)) best = k;
    if (best !== this.want && clear(best) > clear(this.want) * (best === 1 ? 1 : CLEARER)) { if (top[this.want] < top[best] * .05 || ++this.wait > PATIENCE) { this.want = best; this.wait = 0; } } else this.wait = 0;
    this.pan += (this.want / 2 - this.pan) * .05; for (let i = 0; i < HOP48; i++) out[i] = l[i] * (1 - this.pan) + r[i] * this.pan; return out;
  }
}
