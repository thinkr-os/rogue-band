/**
 * Ring buffer with one writer and one reader: stereo mix plus the lead stem that is filled in later. The reader copies samples
 * untouched at rate 1 and switches to WSOLA time-stretching (same pitch) when the game bends time, so "4 seconds behind" can
 * grow and shrink without a click. Positions are absolute frame counts since creation. No allocation after the constructor.
 */
const GRAIN = 2048, HALF = GRAIN / 2, SEEK = 480, BLOCK = 128;
export class DelayLine {
  constructor(capacityLog2 = 21) {
    this.cap = 2 ** capacityLog2; this.mask = this.cap - 1; this.ch = [0, 1, 2].map(() => new Float32Array(this.cap)); [this.L, this.R, this.C] = this.ch;
    this.w = 0; this.r = 0; this.rate = 1; this.target = 1; this.step = 0;
    this.win = new Float32Array(HALF); for (let i = 0; i < HALF; i++) this.win[i] = .5 - .5 * Math.cos(Math.PI * (i + .5) / HALF);   // rising half of a Hann window
    this.o = [0, 1, 2].map(() => new Float32Array(HALF)); this.idx = 0; this.stretching = false; this.leaving = false; this.start = 0;
  }
  /** Frames the writer may still add before it would overwrite unread sound (1 s safety for the stretcher's look-back). */
  get room() { return this.cap - 48000 - (this.w - this.r); }
  write(l, r, n = BLOCK) { const { L, R, C, mask, w } = this; for (let i = 0; i < n; i++) { const k = (w + i) & mask; L[k] = l[i]; R[k] = r[i]; C[k] = 0; } this.w += n; }
  /** Lead stem (Int16) for frames from absolute position `at`. Ignored where it has already been played. */
  writeLead(at, stem, scale) { const { C, mask } = this, k = 1 / scale, from = Math.max(0, Math.ceil(this.r) - at), to = Math.min(stem.length, this.w - at); for (let i = from; i < to; i++) C[(at + i) & mask] = stem[i] * k; }
  /** Rate changes take effect at the next 21 ms grain and glide there linearly over `seconds`. */
  setRate(rate, seconds, sampleRate) { this.target = rate; this.step = (rate - this.rate) / Math.max(1, Math.round(seconds * sampleRate / HALF)); if (rate !== 1 || this.stretching) this.#enter(); else this.rate = 1; }
  #enter() {
    if (this.stretching) return; const { ch, o, mask, win } = this, r = Math.round(this.r);
    // the tail of an imaginary previous grain that simply continues what is playing now
    for (let c = 0; c < 3; c++) for (let i = 0; i < HALF; i++) o[c][i] = ch[c][(r + i) & mask] * win[HALF - 1 - i];
    this.stretching = true; this.leaving = false; this.idx = HALF; this.start = r - HALF; this.r = r;
  }
  /** Best start for the next grain: near `ideal`, continuing the waveform of the previous one. */
  #align(ideal) {
    const { L, R, mask } = this, want = this.start + HALF; if (Math.abs(want - ideal) < 2) return want;
    const corr = (at, hop, len) => { let c = 0, e = 1e-6; for (let i = 0; i < len; i += hop) { const a = L[(want + i) & mask] + R[(want + i) & mask], b = L[(at + i) & mask] + R[(at + i) & mask]; c += a * b; e += b * b; } return c / Math.sqrt(e); };
    let best = -Infinity, at = ideal; for (let d = -SEEK; d <= SEEK; d += 6) { const c = corr(ideal + d, 6, HALF); if (c > best) { best = c; at = ideal + d; } }
    const mid = at; best = -Infinity; for (let d = -5; d <= 5; d++) { const c = corr(mid + d, 3, HALF); if (c > best) { best = c; at = mid + d; } } return at;
  }
  /** Call once nothing more will be written: the stretcher may look a little past the end and must find silence there. */
  seal() { for (let i = 0; i < GRAIN + SEEK * 2; i++) for (const c of this.ch) c[(this.w + i) & this.mask] = 0; }
  /** Fills l, r, c with n frames. Returns false when the reader has caught the writer (output is then silence and the clock holds). */
  read(l, r, c, n = BLOCK) {
    const { L, R, C, mask } = this;
    if (!this.stretching) {
      if (this.r + n > this.w) { l.fill(0); r.fill(0); c.fill(0); return false; }
      for (let i = 0; i < n; i++) { const k = (this.r + i) & mask; l[i] = L[k]; r[i] = R[k]; c[i] = C[k]; } this.r += n; return true;
    }
    if (Math.ceil(this.r) + GRAIN + SEEK > this.w) { if (this.target > 1) this.target = this.rate = 1; if (Math.ceil(this.r) + n > this.w) { l.fill(0); r.fill(0); c.fill(0); return false; } }
    const { win, ch, o } = this, [oL, oR, oC] = o;
    for (let i = 0; i < n; i++) {
      if (this.idx >= HALF) {
        if (this.rate !== this.target) this.rate = Math.abs(this.target - this.rate) <= Math.abs(this.step) + 1e-9 ? this.target : this.rate + this.step;
        const ideal = Math.round(this.r), leaving = this.rate === 1 && this.target === 1, s = this.start = leaving ? ideal : this.#align(ideal);
        for (let q = 0; q < 3; q++) for (let k = 0, a = ch[q], b = o[q]; k < HALF; k++) b[k] += a[(s + k) & mask] * win[k];
        this.idx = 0; this.leaving = leaving;
      }
      l[i] = oL[this.idx]; r[i] = oR[this.idx]; c[i] = oC[this.idx]; this.idx++; this.r += this.rate;
      if (this.idx >= HALF) {
        if (this.leaving) { this.stretching = false; this.r = this.start + HALF; for (let k = i + 1; k < n; k++) { const a = this.r++ & mask; l[k] = L[a]; r[k] = R[a]; c[k] = C[a]; } return true; }
        const s = this.start + HALF; for (let q = 0; q < 3; q++) for (let k = 0, a = ch[q], b = o[q]; k < HALF; k++) b[k] = a[(s + k) & mask] * win[HALF - 1 - k];
      }
    }
    return true;
  }
}
