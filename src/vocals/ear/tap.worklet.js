// Hands the microphones and what the speakers play to the ear's worker, on one clock, and does nothing else on the audio thread.
const N = 384;
class EarTap extends AudioWorkletProcessor {
  constructor() { super(); this.pool = []; this.n = 0; this.on = true; this.mics = 0; this.b = null; this.port.onmessage = ({ data: m }) => { if (m.port) { this.out = m.port; this.out.onmessage = (e) => { if (this.pool.length < 8) this.pool.push(e.data); }; } if (m.mics !== undefined) this.next = m.mics; if (m.stop) this.on = false; }; }
  /** Input 0 is the loudspeaker mix, inputs 1 to 4 are microphones or interfaces with up to two channels. */
  process(ins) {
    if (!this.on) return false; if (!this.out) return true; if (this.n === 0) { this.mics = this.next || 0; if (!this.mics) return true; const size = N * (2 + 2 * this.mics); let b = this.pool.pop(); if (!b || b.length !== size) { this.pool.length = 0; b = new Float32Array(size); } this.b = b; this.f = currentFrame; this.c = 0; }
    const { b, n } = this; for (let i = 0; i <= this.mics; i++) { const q = ins[i], l = q?.[0], r = q?.[1] || l, at = i * 2 * N + n; if (l) { b.set(l, at); b.set(r, at + N); if (q.length > 1) this.c |= 1 << i; } else { b.fill(0, at, at + 128); b.fill(0, at + N, at + N + 128); } }
    this.n += 128; if (this.n === N) { this.n = 0; this.out.postMessage({ f: this.f, b, c: this.c, mics: this.mics }, [b.buffer]); this.b = null; } return true;
  }
}
registerProcessor('gv-ear-tap', EarTap);
