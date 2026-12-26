import { Stage } from './dsp/stage.js';
import { SR } from '../../audio/dsp/constants.js';
/** Let the JIT see every path before the first riff: a bent, retriggered, overlapping mess that nobody hears. */
function warm() {
  const s = new Stage(), n = SR, x = new Float32Array(n), regions = []; for (let i = 0; i < n; i++) x[i] = Math.sin(i * .05) * .4; for (let k = 0; k < 8; k++) regions.push({ i: k, a: k * 5000, b: k * 5000 + 5000, e: k * 5000 + 4800, hold: k % 3 === 0, roll: k === 5 });
  s.on({ t: 'buf', id: 1, L: x, R: x }); s.on({ t: 'buf', id: 2, voices: [{ L: x, R: x, at: 0, regions }] }); s.on({ t: 'clip', c: { id: 1, seq: 0, buf: 1, at: 0, from: 0, to: n, out: 480 } }); s.on({ t: 'clip', c: { id: 2, seq: 1, buf: 2, at: 0, from: 0, to: n, lead: true, notes: 8, fx: { delay: .3, fb: .3, echo: .2, verb: .2, time: 1.5 } } }); s.on({ t: 'judged', v: true }); s.on({ t: 'seg', s: { id: 1, f0: 0, p0: 0, r0: 1, r1: 1, glide: 0, loop: null, fade: null, jump: true, on: true } }); s.fx = true;
  const a = new Float32Array(128), b = new Float32Array(128), c = new Float32Array(128), d = new Float32Array(128); for (let f = 0; f < 44000; f += 128) { if (f % 5120 === 0) { s.on({ t: 'whammy', v: f % 10240 ? .8 : 0 }); s.on({ t: 'note', clip: 2, i: f / 5120 | 0, how: 1 + (f / 5120 | 0) % 3 }); } s.process(f, a, b, c, d); }
}
class RiffNode extends AudioWorkletProcessor {
  constructor() { super(); warm(); this.s = new Stage(); this.s.onfree = (ids) => this.free(ids); this.none = [new Float32Array(128), new Float32Array(128)]; this.ports = []; this.told = 0; this.port.onmessage = (e) => this.on(e.data); }
  /** Buffers go back to the main thread, so that nothing is ever collected on this one. */
  free(ids) { const back = []; for (const id of ids) { const b = this.s.drop(id); if (b) for (const v of b.voices || [b]) { back.push(v.L.buffer); if (v.R !== v.L) back.push(v.R.buffer); } } if (back.length) this.port.postMessage({ t: 'free', back }, back); }
  on(m) {
    if (m.t === 'port') { m.port.onmessage = (e) => { this.s.on(e.data); this.port.postMessage({ t: 'have', id: e.data.id }); }; this.ports.push(m.port); }
    else if (m.t === 'seg') { const by = currentFrame - m.s.f0; if (by > 0) this.port.postMessage({ t: 'late', frames: by }); this.s.on(m); }
    else if (m.t === 'drop') this.free(m.ids);
    else if (m.t === 'stat') { let bytes = 0; for (const b of this.s.bufs.values()) for (const v of b.voices || [b]) bytes += v.L.byteLength + (v.R === v.L ? 0 : v.R.byteLength); this.port.postMessage({ t: 'stat', bufs: this.s.bufs.size, bytes, clips: this.s.clips.length, lost: this.s.lost }); }
    else if (m.t === 'close') { for (const p of this.ports) p.close(); this.closed = true; } else this.s.on(m);
  }
  process(_, outs) {
    const [a, b] = outs[0], fx = outs[1], s = this.s; if (this.closed) return false; if (!a || a.length !== 128) return true;
    s.process(currentFrame, a, b ?? this.none[0], fx?.[0] ?? this.none[0], fx?.[1] ?? this.none[1]);
    if (currentFrame % 12800 === 0) { s.prune(currentFrame); if (s.lost !== this.told) { this.port.postMessage({ t: 'lost', quanta: s.lost - this.told }); this.told = s.lost; } } return true;
  }
}
registerProcessor('gv-riffs', RiffNode);
