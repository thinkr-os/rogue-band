import { Player } from './dsp/player.js';
import { Limiter } from './dsp/limiter.js';
import { BLOCK, SR } from './dsp/constants.js';
import { bytesOf } from './dsp/compact.js';

/** Let the JIT see the stretcher before it matters: the first slow-motion power must not cost a dropout. */
function warm() {
  const p = new Player(); let s = 1; const noise = () => { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1; };
  for (let i = 0; i < 2; i++) { const L = new Float32Array(BLOCK), R = new Float32Array(BLOCK), c = new Int16Array(BLOCK); for (let j = 0; j < BLOCK; j++) { L[j] = Math.sin(j * .05) * .3 + noise() * .1; R[j] = L[j]; c[j] = L[j] * 9000; } p.setBlock(i, L, R); p.setSide(i, c, c, c, Int32Array.of(9000, 30000)); }
  p.map.push({ id: 1, f0: 0, p0: 0, r0: 1, r1: .5, glide: 8192, loop: null, fade: null, jump: true, on: true }); p.fx = true; const a = new Float32Array(128), b = new Float32Array(128), l = new Limiter(.95);
  for (let f = 0; f < 60000; f += 128) { if (f === 20480) p.bend.target = 1; if (f === 25600) p.gateTo = 0; p.process(f, a, b, a, b); l.process(a, b, a, b, 128); }
  // and the same for a song that came in parts
  const q = new Player(), d = new Int8Array(BLOCK).fill(40), k = new Uint8Array(BLOCK / 32).fill(180), part = { M: { d, k }, S: { d, k } }; for (let i = 0; i < 2; i++) { q.setBlock(i, new Float32Array(BLOCK).fill(.1), new Float32Array(BLOCK).fill(.1)); q.setHits(i, Int32Array.of(9000, 30000)); for (const s of [0, 1, 2, 3, 6]) q.setPart(i, s, part); }
  q.expect(15, 10); q.fx = true; q.map.push({ id: 1, f0: 0, p0: 0, r0: 1, r1: .5, glide: 8192, loop: null, fade: null, jump: true, on: true });
  for (let f = 0; f < 50000; f += 128) { if (f === 128) for (let s = 0; s < 4; s++) { q.parts.gate(s, 0); q.parts.gain(s, .5); } if (f === 20480) q.parts.bend(0, 1); q.process(f, a, b, a, b); }
}

class PlayerNode extends AudioWorkletProcessor {
  constructor() {
    super(); warm(); this.p = new Player(); this.scratch = [new Float32Array(128), new Float32Array(128)]; this.ports = []; this.at = -1; this.lateBy = 0; this.told = 0;
    this.port.onmessage = (e) => this.on(e.data);
  }
  on(m, via) {
    const p = this.p;
    switch (m.t) {
      case 'seg': { const by = currentFrame - m.s.f0; if (by > 0) this.port.postMessage({ t: 'late', frames: by }); p.map.push(m.s); this.at = -1; break; }
      case 'gate': if (!m.part) p.gateTo = m.v; p.parts.gate(m.part || 0, m.v); break;
      case 'whammy': if (!m.part) p.bend.target = m.v; p.parts.bend(m.part || 0, m.v); break;
      case 'gain': p.parts.gain(m.part, m.v); break;
      case 'arm': p.parts.arm(m.part); break;
      case 'follow': p.parts.follow(m.part, m.list); break;
      case 'part': p.setPart(m.i, m.s, m.part); if (m.hits) p.setHits(m.i, m.hits); break;
      case 'forget': p.forget(); break;
      case 'expect': p.expect(m.present, m.count); break;
      case 'fx': p.fx = m.v; break;
      case 'key': p.setKey(m.v); break;
      case 'block': p.setBlock(m.i, m.L, m.R); break;
      case 'side': p.setSide(m.i, m.PL, m.PR, m.C, m.hits); break;
      case 'length': p.length = m.v; break;
      case 'drop': { const back = []; for (const i of m.list) { const b = p.blocks.get(i); if (b) { p.blocks.delete(i); for (const k of ['L', 'R', 'PL', 'PR', 'C']) if (b[k]) back.push(b[k].buffer); } } if (back.length && via) via.postMessage({ t: 'free', back }, back); break; }
      case 'clear': p.clear(); p.gateTo = p.gate = p.gateU = 1; p.bend.target = 0; for (const q of this.ports) q.close(); this.ports.length = 0; this.stream = null; break;
      case 'stat': { let side = 0, hits = 0; for (const b of p.blocks.values()) if (b.C) { side++; hits += b.hits.length; } let bytes = 0; for (const b of p.blocks.values()) { for (const k of ['L', 'R', 'PL', 'PR', 'C']) if (b[k] && !(k === 'R' && b.R === b.L)) bytes += b[k].byteLength; for (const s of b.parts || []) bytes += bytesOf(s); } this.port.postMessage({ t: 'stat', blocks: p.blocks.size, side, hits, stretching: p.stretching, parts: p.split ? p.want : 0, bytes }); break; }
      case 'port': m.port.onmessage = (e) => this.on(e.data, m.port); this.ports.push(m.port); if (m.stream) this.stream = m.port; break;
    }
  }
  process(_, outs) {
    const [a, b] = outs[0], fx = outs[1], p = this.p; if (!a || a.length !== 128) return true;
    p.process(currentFrame, a, b ?? this.scratch[0], fx?.[0] ?? this.scratch[0], fx?.[1] ?? this.scratch[1]);
    // the stream decoder keeps a window around the playhead; tell it when the playhead enters another half block
    if (this.stream) { const h = Math.floor(p.map.pos(currentFrame) / (BLOCK / 2)); if (h !== this.at) { this.at = h; this.stream.postMessage({ t: 'at', pos: h * BLOCK / 2 }); } }
    if (p.starved !== this.told && currentFrame % 4096 === 0) { this.port.postMessage({ t: 'starved', quanta: p.starved - this.told }); this.told = p.starved; }
    return true;
  }
}
registerProcessor('gv-player', PlayerNode);

class LimiterNode extends AudioWorkletProcessor {
  constructor() { super(); this.l = new Limiter(.95); this.z = new Float32Array(128); this.low = 1; }
  process(ins, outs) {
    const i = ins[0], o = outs[0]; this.low = Math.min(this.low, this.l.process(i[0] ?? this.z, i[1] ?? i[0] ?? this.z, o[0], o[1], 128));
    if (currentFrame % 12800 === 0 && (this.low < .999 || this.was)) { this.port.postMessage(this.low); this.was = this.low < .999; this.low = 1; }
    return true;
  }
}
registerProcessor('gv-limiter', LimiterNode);
if (sampleRate !== SR) console.warn('Audio context is not at 48 kHz');
