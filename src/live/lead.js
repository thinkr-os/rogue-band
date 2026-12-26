import { Separator } from '../audio/dsp/separate.js';
import { SEP_MARGIN, SR } from '../audio/dsp/constants.js';
/**
 * The song's lead part ("your guitar"), split off with the audio engine's own separator while the sound sits in the delay line,
 * so misses, whammy and Villainy treat a live tab exactly like a library song. Costs about 0.7 s of the 4 s lookahead.
 */
const N = 24 * 512, M = SEP_MARGIN, SPAN = N + 2 * M;
export class LeadSplitter {
  constructor(sampleRate, onStem) { if (sampleRate !== SR) throw new Error('lead split needs 48 kHz'); this.sep = new Separator(); this.on = onStem; this.L = new Float32Array(SPAN + 16384); this.R = new Float32Array(SPAN + 16384); this.fill = M; this.at = 0; this.total = 0; }
  /** buf: planar stereo, n frames valid per half. */
  push(buf, n) {
    const half = buf.length / 2; if (this.fill + n > this.L.length) this.#run(); this.L.set(buf.subarray(0, n), this.fill); this.R.set(buf.subarray(half, half + n), this.fill); this.fill += n; this.total += n; while (this.fill >= SPAN) this.#run();
  }
  #run() { const { lead } = this.sep.run(this.L.subarray(0, SPAN), this.R.subarray(0, SPAN), N); this.on(this.at, lead); this.at += N; this.L.copyWithin(0, N, this.fill); this.R.copyWithin(0, N, this.fill); this.fill -= N; }
  /** No more input: finish the tail against silence. */
  end() { while (this.at < this.total) { this.L.fill(0, this.fill, SPAN); this.R.fill(0, this.fill, SPAN); this.fill = Math.max(this.fill, SPAN); this.#run(); } }
}
