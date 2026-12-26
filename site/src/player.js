// The sound of the playable riff, and the clock everything else follows.

export class Player {
  /** Browsers only allow sound after a click, so this is called from one. */
  async open() {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.ctx;
  }

  /**
   * @param {{ tracks: { buffer: AudioBuffer, at: number, guitar?: boolean }[], from: number, to: number, lead: number }} song
   *   at = the song time of the buffer's first sample; lead = seconds of run-up before `from`
   */
  play({ tracks, from, to, lead }) {
    this.stop();
    const { ctx } = this, start = ctx.currentTime + 0.15;
    this.zero = start - (from - lead);
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
    this.out.gain.setValueAtTime(0.85, start);
    this.out.gain.setValueAtTime(0.85, this.zero + to);
    this.out.gain.linearRampToValueAtTime(0, this.zero + to + 1);
    // With the guitar on a track of its own a miss silences just the guitar. In somebody's own MP3 it is part of the mix, so there the whole song goes dull instead.
    const apart = tracks.some((t) => t.guitar);
    this.guitar = ctx.createGain();
    this.guitar.connect(this.out);
    this.dull = ctx.createBiquadFilter();
    this.dull.type = 'lowpass';
    this.dull.frequency.value = 20000;
    this.dull.connect(this.out);
    this.apart = apart;
    this.sources = tracks.map(({ buffer, at, guitar }) => {
      const s = ctx.createBufferSource(), skip = from - lead - at;
      s.buffer = buffer;
      if (apart) s.connect(guitar ? this.guitar : this.out);
      else {
        const rise = ctx.createGain();
        rise.gain.setValueAtTime(0, start);
        rise.gain.linearRampToValueAtTime(1, start + lead);
        s.connect(rise).connect(this.dull);
      }
      s.start(start + Math.max(0, -skip), Math.max(0, skip));
      s.stop(this.zero + to + 1.1);
      return s;
    });
  }

  /** What is heard right now, in seconds of the song. */
  get time() {
    if (!this.sources) return 0;
    return this.ctx.currentTime - this.zero - Math.min(0.25, this.ctx.outputLatency || this.ctx.baseLatency || 0);
  }

  hit() {
    const t = this.ctx.currentTime;
    this.guitar.gain.setTargetAtTime(1, t, 0.004);
    this.dull.frequency.setTargetAtTime(20000, t, 0.02);
  }

  miss() {
    const t = this.ctx.currentTime;
    this.guitar.gain.setTargetAtTime(0, t, 0.012);
    this.dull.frequency.setTargetAtTime(700, t, 0.03);
  }

  /** A muted string: something was played, but nothing was there to play. */
  clank() {
    const { ctx } = this, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'square'; o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.05);
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(f).connect(g).connect(this.out); o.start(t); o.stop(t + 0.08);
  }

  stop() {
    if (!this.sources) return;
    for (const s of this.sources) try { s.stop(); } catch { /* it had ended by itself */ }
    this.out.disconnect();
    this.sources = null;
  }
}

/**
 * The riff's m4a files begin with a click, because every browser puts a different few milliseconds in front of them.
 * @returns the song time of the buffer's first sample
 */
export function startOf(buffer, riff) {
  const x = buffer.getChannelData(0), end = Math.min(x.length, buffer.sampleRate * 0.25);
  let best = 0;
  for (let i = 0; i < end; i++) if (Math.abs(x[i]) > Math.abs(x[best])) best = i;
  return riff.audioFrom - best / buffer.sampleRate - riff.clickToMusic;
}
