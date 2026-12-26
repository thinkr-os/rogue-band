import { DelayLine } from './delay-line.js';
import { AutoGain } from './auto-gain.js';
import { LeadChain } from './lead-chain.js';
import { LEAD_SCALE } from './lead-scale.js';
/**
 * Capture tap and delay in ONE node, so what the charter hears and what the player hears share a sample clock by construction.
 * In: captured stereo. Out 0: the same sound `delay` seconds later. Out 1, 2 (mono): lead line and its octave, for reverb sends.
 * PCM goes straight to the charter worker through a MessagePort; the lead stem comes back the same way.
 *
 * Chart time 0 = PREROLL before the first audible sample after arm(). Recorded frames are chart time: when input is
 * discarded (ring full during a long pause, or catching up through silence) the splice moves nothing on the chart.
 */
const PREROLL = .12, B = 128;
class LiveTap extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super();
    this.delay = Math.round(o.delay * sampleRate / B) * B; this.gate = o.gate ?? 2e-4; this.chunk = o.chunk ?? 1024; this.line = new DelayLine(o.capacityLog2 ?? 21); this.agc = new AutoGain(sampleRate); this.useGain = o.autoGain !== false;
    this.base = 0; this.mode = 'hold'; this.playing = false; this.fade = 0; this.fadeTo = 0; this.rise = 1 / 256; this.dead = false; this.ended = false; this.loud = 0;
    this.pcm = null; this.fill = 0; this.pool = []; this.at = 0; this.quiet = 0; this.zeros = 0; this.tail = 0; this.skipping = false; this.hold = 0;
    this.stat = { type: 'stat', w: 0, r: 0, level: 0, peak: 0, gain: 1, dropouts: 0, dropMs: 0, starved: 0, trimmed: 0, lost: 0, mode: '', delay: 0 }; this.peak = 0; this.sum = 0; this.count = 0;
    this.fx = new LeadChain(sampleRate); this.c = new Float32Array(B); this.probe = null; this.zero = new Float32Array(B); this.minBehind = Math.min(o.minBehind ?? 2.6, o.delay - .4) * sampleRate; this.port.onmessage = (e) => this.command(e.data);
  }
  command(m) {
    const l = this.line;
    if (m.type === 'port') { this.out = m.port; this.out.onmessage = ({ data: d }) => { if (d.type === 'lead') l.writeLead(this.base + d.at, d.stem, LEAD_SCALE); else if (this.pool.length < 32) this.pool.push(d); }; }
    else if (m.type === 'arm') { if (this.mode === 'hold') { this.mode = 'armed'; this.forceAt = m.force ? currentFrame : Infinity; } }
    else if (m.type === 'force') this.forceAt = currentFrame;
    else if (m.type === 'pause') { if (this.playing) { this.playing = false; this.fadeTo = 0; } }
    else if (m.type === 'resume') { if (!this.playing && this.mode !== 'hold' && this.mode !== 'armed') { this.rewind(m.leadIn || 0); this.playing = true; this.fadeTo = 1; this.wantAnchor = true; } }
    else if (m.type === 'rate') { l.setRate(m.rate, m.glide ?? 0, sampleRate); this.rateDirty = true; }
    else if (m.type === 'end') { this.ended = true; if (this.mode === 'hold' || this.mode === 'armed') this.finish(); else { this.flush(true); l.seal(); } }
    else if (m.type === 'fx') { const f = this.fx; if ('muted' in m) f.muted = m.muted; if ('whammy' in m) f.whammy = m.whammy; if ('star' in m) f.star = m.star; }
    else if (m.type === 'probe') this.startProbe();
    else if (m.type === 'kill') this.dead = true;
  }
  anchor() { this.port.postMessage({ type: 'anchor', frame: currentFrame, pos: (this.line.r - this.base) / sampleRate, rate: this.playing ? this.line.rate : 0 }); this.lastRate = this.line.rate; }
  /** Resume a little earlier, fading in, so the player sees the notes come before having to hit them. */
  rewind(sec) {
    const l = this.line, from = Math.max(this.base - this.delay, l.w - l.cap + 96000, Math.round((l.r - sec * sampleRate) / B) * B); this.rise = 1 / 256; if (!(sec > 0) || from >= l.r) return;
    this.rise = 1 / Math.max(256, l.r - from); this.fade = 0; l.r = from; if (l.stretching) { l.stretching = false; const t = l.target; l.rate = t; if (t !== 1) l.setRate(t, 0, sampleRate); }
  }
  finish() { if (this.done) return; this.done = true; this.port.postMessage({ type: 'drained', pos: (this.line.r - this.base) / sampleRate }); }

  /** Two short chirps, as loud as the current input needs: if they come back through the capture, playing the delayed music would feed itself. */
  startProbe() { const n = Math.round(.14 * sampleRate), c = new Float32Array(n), amp = Math.max(.05, Math.min(.22, Math.sqrt(this.agc.ms) * .7)); for (let i = 0; i < n; i++) { const t = i / sampleRate; c[i] = Math.sin(2 * Math.PI * (700 * t + 3200 * t * t / .28)) * Math.sin(Math.PI * i / n) ** .5 * amp; } this.probe = { c, i: 0, rec: new Float32Array(Math.round(1.1 * sampleRate)), gap: Math.round(.41 * sampleRate) }; }
  runProbe(iL, iR, oL, oR) {
    const p = this.probe, n = p.c.length; for (let i = 0; i < B; i++) { const t = p.i + i; if (t < p.rec.length) p.rec[t] = (iL[i] + iR[i]) * .5; const v = (t < n ? p.c[t] : t >= p.gap && t < p.gap + n ? p.c[t - p.gap] : 0); oL[i] += v; oR[i] += v; }
    p.i += B; if (p.i >= p.rec.length) { this.port.postMessage({ type: 'probe', rec: p.rec, chirp: p.c, gap: p.gap }, [p.rec.buffer, p.c.buffer]); this.probe = null; }
  }

  send(iL, iR, g) {
    if (!this.pcm) { this.pcm = this.pool.pop() || new Float32Array(this.chunk * 2); this.at = this.line.w - this.base; }
    const p = this.pcm, a = this.fill, b = a + this.chunk; for (let i = 0; i < B; i++) { p[a + i] = iL[i] * g; p[b + i] = iR[i] * g; } this.fill += B; if (this.fill >= this.chunk) this.flush();
  }
  flush(last) { if (this.pcm && this.fill) this.out?.postMessage({ at: this.at, n: this.fill, pcm: this.pcm, last: !!last }, [this.pcm.buffer]); else if (last) this.out?.postMessage({ at: this.line.w - this.base, n: 0, last: true }); this.pcm = null; this.fill = 0; }

  begin() {
    const pre = Math.min(this.line.w, Math.round(PREROLL * sampleRate / B) * B); this.base = this.line.w - pre; this.line.r = this.base - this.delay; this.mode = 'live'; this.playing = true; this.fade = this.fadeTo = 1; this.quiet = 0;
    const { L, R, mask } = this.line, w = this.line.w, a = new Float32Array(B), b = new Float32Array(B); for (let k = this.base; k < w; k += B) { for (let i = 0; i < B; i++) { a[i] = L[(k + i) & mask]; b[i] = R[(k + i) & mask]; } this.line.w = k; this.send(a, b, this.agc.now); } this.line.w = w;
    this.port.postMessage({ type: 'begin' }); this.anchor();
  }
  record(iL, iR) {
    const l = this.line; let sq = 0, pk = 0; for (let i = 0; i < B; i++) { const a = iL[i], b = iR[i]; sq += a * a + b * b; const m = a > 0 ? a : -a, k = b > 0 ? b : -b; if (m > pk) pk = m; if (k > pk) pk = k; } sq /= B * 2;
    this.sum += sq; this.count++; if (pk > this.peak) this.peak = pk; if (!this.ended) this.agc.measure(sq);
    if (this.mode === 'hold') { l.write(iL, iR); return; }
    if (this.mode === 'armed') { this.loud = pk > this.gate ? this.loud + 1 : Math.max(0, this.loud - .25); l.write(iL, iR); if (this.loud >= 5 || currentFrame >= this.forceAt) this.begin(); return; }
    if (this.ended) return;
    // exact zeros that start and stop in mid-waveform are a capture glitch, not music
    if (pk === 0) this.zeros++; else { const tail = Math.abs(iL[B - 1]) + Math.abs(iR[B - 1]); if (this.zeros && this.zeros < 40 && this.tail > .004 && Math.abs(iL[0]) + Math.abs(iR[0]) > .004) { this.stat.dropouts++; this.stat.dropMs += this.zeros * B / sampleRate * 1000; } this.zeros = 0; this.tail = tail; }
    this.quiet = pk < Math.max(this.gate, 1e-4) ? this.quiet + B : 0;
    const behind = l.w - l.r;
    if (this.quiet > 1.6 * sampleRate && behind > this.delay + B && this.playing) { this.stat.trimmed += B; return; }        // silence between songs: win back delay lost to pauses and slow motion
    if (l.room < B) { this.stat.lost += B; if (!this.skipping) { this.skipping = true; this.port.postMessage({ type: 'full' }); } return; }
    this.skipping = false; this.send(iL, iR, this.useGain ? this.agc.now : 1); l.write(iL, iR);
  }
  process([input], [output, out1, out2]) {
    if (this.dead) return false;
    const iL = input[0] || this.zero, iR = input[1] || iL, oL = output[0], oR = output[1] || output[0], l = this.line; this.record(iL, iR);
    const g = this.useGain ? this.agc.next() : 1;
    if (this.mode === 'live' && (this.playing || this.fade > 0)) {
      const before = l.rate; if (this.wantAnchor) { this.wantAnchor = false; this.anchor(); }
      if (l.target > 1 && !this.ended && l.w - l.r < this.minBehind) { l.setRate(1, .25, sampleRate); this.port.postMessage({ type: 'rate-limit' }); }     // speeding up eats the lookahead
      if (l.r < this.base) { oL.fill(0); oR.fill(0); l.rate = l.target; l.stretching = false; l.r += B * l.rate; if (l.r >= this.base) { l.r = this.base; if (l.rate !== 1) l.setRate(l.rate, 0, sampleRate); } if (!this.playing) this.fade = 0; }
      else {
        const ok = l.read(oL, oR, this.c); this.fx.run(oL, oR, this.c, out1?.[0], out2?.[0]);
        if (!ok) { if (this.ended) this.finish(); else { this.stat.starved++; if (!this.anchorHold) { this.anchorHold = true; this.port.postMessage({ type: 'anchor', frame: currentFrame, pos: (l.r - this.base) / sampleRate, rate: 0 }); } } }
        else if (this.anchorHold) { this.anchorHold = false; this.anchor(); }
        if (this.fade !== this.fadeTo || g !== 1) for (let i = 0; i < B; i++) { this.fade = this.fadeTo > this.fade ? Math.min(1, this.fade + this.rise) : Math.max(this.fadeTo, this.fade - 1 / 384); let a = oL[i] * g * this.fade, b = oR[i] * g * this.fade; if (g !== 1) { a = a / (1 + Math.max(0, Math.abs(a) - .85)); b = b / (1 + Math.max(0, Math.abs(b) - .85)); } oL[i] = a; oR[i] = b; }
      }
      if (this.playing && (l.rate !== this.lastRate || before !== l.rate || this.rateDirty)) { this.rateDirty = false; this.lastRate = l.rate; this.port.postMessage({ type: 'anchor', frame: currentFrame + B, pos: (l.r - this.base) / sampleRate, rate: l.rate }); }
      if (!this.playing && this.fade <= 0) { this.fade = 0; this.port.postMessage({ type: 'anchor', frame: currentFrame + B, pos: (l.r - this.base) / sampleRate, rate: 0 }); }
    }
    if (this.probe) this.runProbe(iL, iR, oL, oR);
    if (currentFrame - this.hold >= 4096) {
      this.hold = currentFrame; const s = this.stat; s.w = (l.w - this.base) / sampleRate; s.r = (l.r - this.base) / sampleRate; s.delay = (l.w - l.r) / sampleRate; s.level = Math.sqrt(this.sum / Math.max(1, this.count)); s.peak = this.peak; s.gain = g; s.mode = this.mode; s.quiet = this.quiet / sampleRate;
      this.sum = this.count = this.peak = 0; this.port.postMessage(s);
    }
    return true;
  }
}
registerProcessor('gv-live-tap', LiveTap);
