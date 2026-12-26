// Off-thread media work: lead/drum separation, streaming decode around the playhead, low-rate PCM for analysis.
import { BLOCK, SEP_MARGIN, SR } from '../dsp/constants.js';
import { Separator } from '../dsp/separate.js';
import { Resampler } from '../dsp/resample.js';
import { PacketDecoder } from './decode.js';
import { DRUMS, OTHER, PERC, packStereo } from '../dsp/compact.js';

const sep = new Separator(); let toPlayer = null, stream = null; const pool = [];
const grab = (n) => { for (let i = 0; i < pool.length; i++) if (pool[i].byteLength === n * 4) return new Float32Array(pool.splice(i, 1)[0]); return new Float32Array(n); };

/** L/R cover `count` blocks plus a margin on both sides. Sends the derived signals straight to the audio thread. */
function separate(first, count, L, R) {
  const s = sep.run(L, R, count * BLOCK);
  for (let k = 0; k < count; k++) {
    const a = k * BLOCK, cut = (x) => x.slice(a, a + BLOCK), PL = cut(s.percL), PR = cut(s.percR), C = cut(s.lead), hits = s.hits.filter(h => h >= a && h < a + BLOCK).map(h => h - a);
    toPlayer.postMessage({ t: 'side', i: first + k, PL, PR, C, hits }, [PL.buffer, PR.buffer, C.buffer]);
  }
}

/** `count` blocks of one part of the song, already cut out of the whole, in any sample rate: packed for the audio thread, loudness curve for the main thread. */
const ENV = 512, resamplers = new Map();
function part({ s, first, count, L, R, at, rate }) {
  const pad = s === DRUMS ? SEP_MARGIN : 0, n = count * BLOCK + 2 * pad, s0 = first * BLOCK - pad; let l = L, r = R;
  if (rate !== SR) { let rs = resamplers.get(rate); if (!rs) resamplers.set(rate, rs = new Resampler(rate, SR)); l = rs.run(L, at, new Float32Array(n), s0, n); r = R === L ? l : rs.run(R, at, new Float32Array(n), s0, n); }
  const env = new Float32Array(count * BLOCK / ENV); for (let i = 0; i < env.length; i++) { let e = 0; for (let j = pad + i * ENV, z = j + ENV; j < z; j++) e += l[j] * l[j] + r[j] * r[j]; env[i] = Math.sqrt(e / (2 * ENV)); }
  const send = (i, s, p, hits) => { const quiet = !p.M && !p.S, move = []; for (const q of [p.M, p.S]) if (q) move.push(q.d.buffer, q.k.buffer); toPlayer.postMessage({ t: 'part', i, s, part: quiet ? null : p, hits }, move); };
  if (s !== OTHER) for (let k = 0; k < count; k++) send(first + k, s, packStereo(l, r, pad + k * BLOCK));
  if (s === DRUMS) { const d = sep.drums(l, r, count * BLOCK); for (let k = 0; k < count; k++) { const a = k * BLOCK; send(first + k, PERC, packStereo(d.L, d.R, pad + a), d.hits.filter(h => h >= a && h < a + BLOCK).map(h => h - a)); } }
  postMessage({ t: 'separated', part: s, first, env }, [env.buffer]);
}

class Stream {
  constructor({ index, buffer, blocks }) {
    this.bytes = new Uint8Array(buffer); this.ix = index; this.blocks = blocks; this.have = new Set(); this.pins = []; this.at = 0; this.busy = false; this.epoch = 0;
    this.dec = new PacketDecoder(index, i => this.bytes.subarray(index.offset[i], index.offset[i] + index.size[i]));
  }
  /** Blocks wanted, most urgent first: the playhead, what follows it, then pinned spots (loop starts). */
  #next() {
    const c = Math.max(0, Math.floor(this.at / BLOCK)), want = [];
    for (let i = Math.max(0, c - 1); i <= c + 18 && i < this.blocks; i++) want.push(i);
    for (const p of this.pins) for (let k = -1; k < 4; k++) { const i = Math.floor(p / BLOCK) + k; if (i >= 0 && i < this.blocks) want.push(i); }
    this.keep = new Set(want); for (let i = c - 4; i < c; i++) this.keep.add(i);
    const urgent = want.find(i => i >= c && !this.have.has(i)) ?? want.find(i => !this.have.has(i)); if (urgent === undefined) return null;
    let n = 1; while (n < (urgent - c < 3 ? 2 : 4) && want.includes(urgent + n) && !this.have.has(urgent + n)) n++; return [urgent, n];
  }
  async pump() {
    if (this.busy) return; this.busy = true;
    try {
      for (let job; (job = this.#next()) && stream === this;) { await this.#make(job[0], job[1]); const old = [...this.have].filter(i => !this.keep.has(i)); if (old.length) { for (const i of old) this.have.delete(i); toPlayer.postMessage({ t: 'drop', list: old }); } }
    } catch (e) { postMessage({ t: 'error', message: String(e?.message || e) }); } finally { this.busy = false; }
  }
  async #make(first, count) {
    await this.dec.probe(); const { rate, spf } = this.dec, rs = this.rs ??= new Resampler(rate, SR), s0 = first * BLOCK - SEP_MARGIN, n = count * BLOCK + 2 * SEP_MARGIN, skip = Math.round(this.ix.skip * rate / this.ix.sampleRate);
    const [a, b] = rs.need(s0, n), { ch, start } = await this.dec.decode(Math.floor((a + skip) / spf), Math.ceil((b + skip) / spf)); if (stream !== this) return;
    const L = rs.run(ch[0], start - skip, new Float32Array(n), s0, n), R = ch[1] ? rs.run(ch[1], start - skip, new Float32Array(n), s0, n) : L;
    for (let k = 0; k < count; k++) {
      const o = SEP_MARGIN + k * BLOCK, l = grab(BLOCK), r = grab(BLOCK); l.set(L.subarray(o, o + BLOCK)); r.set(R.subarray(o, o + BLOCK));
      toPlayer.postMessage({ t: 'block', i: first + k, L: l, R: r }, [l.buffer, r.buffer]); this.have.add(first + k);
    }
    postMessage({ t: 'ready', first, count }); separate(first, count, L, R);
  }
}

/** Mono, low-rate PCM of output samples [from, from+n) out of a slice of the file. */
async function mono({ index, slice, from, n, rate, id }) {
  const bytes = new Uint8Array(slice.bytes), dec = new PacketDecoder({ ...index, offset: slice.offset, size: slice.size, count: slice.count }, i => bytes.subarray(slice.offset[i], slice.offset[i] + slice.size[i]));
  await dec.probe(); const rs = new Resampler(dec.rate, rate, { zeros: 12, beta: 6, rolloff: .9 }), skip = Math.round(index.skip * dec.rate / index.sampleRate), out = new Float32Array(n), step = rate * 20;
  for (let o = 0; o < n; o += step) {
    const m = Math.min(step, n - o), [a, b] = rs.need(from + o, m), pa = Math.floor((a + skip) / dec.spf) - slice.first, pb = Math.ceil((b + skip) / dec.spf) - slice.first, { ch, start } = await dec.decode(pa, pb), x = ch[0];
    if (ch[1]) for (let i = 0, y = ch[1]; i < x.length; i++) x[i] = (x[i] + y[i]) * .5;
    rs.run(x, start + slice.first * dec.spf - skip, out.subarray(o, o + m), from + o, m); postMessage({ t: 'progress', id, seconds: m / rate });
  }
  postMessage({ t: 'mono', id, from, pcm: out }, [out.buffer]);
}

const handle = async (m) => {
  switch (m.t) {
    case 'port': toPlayer = m.port; toPlayer.onmessage = (e) => { const d = e.data; if (d.t === 'at') { if (stream) { stream.at = d.pos; stream.pump(); } } else if (d.t === 'free' && pool.length < 48) pool.push(...d.back.filter(b => b.byteLength === BLOCK * 4)); }; break;
    case 'separate': separate(m.first, m.count, m.L, m.R); postMessage({ t: 'separated', first: m.first, count: m.count }); break;
    case 'part': part(m); break;
    case 'probe': { const d = new PacketDecoder({ ...m.index, offset: m.slice.offset, size: m.slice.size, count: m.slice.count }, i => new Uint8Array(m.slice.bytes, m.slice.offset[i], m.slice.size[i])); await d.probe(); postMessage({ t: 'probed', rate: d.rate, spf: d.spf, channels: d.channels }); break; }
    case 'stream': stream = new Stream(m); break;
    case 'focus': if (stream) { stream.at = m.pos; if (m.pins) stream.pins = m.pins; const c = Math.floor(Math.max(0, m.pos) / BLOCK); if (stream.have.has(c)) postMessage({ t: 'ready', first: c, count: stream.have.has(c + 1) ? 2 : 1 }); stream.pump(); } break;
    case 'mono': await mono(m); break;
  }
};
onmessage = (e) => handle(e.data).catch(err => postMessage({ t: 'error', id: e.data.id, message: String(err?.message || err) }));
