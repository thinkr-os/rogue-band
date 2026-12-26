import makeWorker from './media.worker.js?worker';
import { BLOCK, SEP_MARGIN, SR } from '../dsp/constants.js';
import { indexPackets, sniff } from './packets.js';
import { DRUMS, OTHER, PARTS } from '../dsp/compact.js';
import { Resampler } from '../dsp/resample.js';
import { sliceIndex, webcodecs } from './decode.js';
/** Longer songs stay compressed in memory and are decoded around the playhead. */
export const STREAM_OVER = 12 * 60;
const JOB = 4, PIECE = 180;
const pause = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const NAMES = { ogg: 'Ogg', webm: 'WebM', flac: 'FLAC', wav: 'WAV', mp4: 'MP4', mp3: 'MP3', adts: 'AAC', unknown: 'this file' };

/** Turns a file into blocks inside the player worklet, using a small pool of workers. One song at a time. */
export class SongLoader {
  constructor(ctx, port, { onError } = {}) {
    this.ctx = ctx; this.port = port; this.onError = onError || (() => { }); this.token = 0; this.waits = new Set(); this.ready = new Set();
    this.workers = []; this.size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)); this.queue = [];
  }
  /** Workers live only as long as there is work: each one holds tens of MB of spectra. */
  #hire() { while (this.workers.length < this.size) { const w = makeWorker(); w.jobs = 0; w.onmessage = (e) => this.#on(w, e.data); this.workers.push(w); } }
  #dismiss(keep = 0) { for (const w of this.workers.splice(keep)) w.terminate(); }
  #on(w, m) {
    if (m.t === 'separated') { if (m.env) { this.#env(m); this.partsLeft--; } w.jobs--; this.#feed(); for (const f of this.waits) f(); if (!this.streaming && !this.queue.length && this.workers.every(x => !x.jobs)) this.#dismiss(); }
    else if (m.t === 'ready') { for (let i = 0; i < m.count; i++) this.ready.add(m.first + i); for (const f of this.waits) f(); }
    else if (m.t === 'error' && m.id === undefined) this.onError(new Error(m.message)); else w.reply?.(m);
  }
  reset() {
    this.token++; this.queue = []; this.partsLeft = 0; for (const f of [...this.waits]) f(); this.ready.clear(); this.streaming = false; this.release = null; this.probe = null; this.env = null; this.port.postMessage({ t: 'clear' }); this.#dismiss();
  }
  #open() {
    this.#hire(); for (const w of this.workers) { const c = new MessageChannel(); w.postMessage({ t: 'port', port: c.port1 }, [c.port1]); this.port.postMessage({ t: 'port', port: c.port2, stream: w === this.workers[0] }, [c.port2]); }
  }
  /** @param {ArrayBuffer} buffer consumed: its memory moves into the decoder */
  async load(buffer, { onProgress = () => { }, analysis = true, stems = null } = {}) {
    this.reset(); this.#open(); const token = this.token, live = () => { if (token !== this.token) throw new DOMException('Another song was loaded', 'AbortError'); };
    const bytes = new Uint8Array(buffer), kind = sniff(bytes), ix = indexPackets(bytes); onProgress(.03);
    if (ix?.unsupported) throw new Error(`This file is ${ix.unsupported} inside ${NAMES[kind]}, which the browser cannot decode. Convert it to MP3 or AAC.`);
    if (ix && ix.duration > STREAM_OVER && await webcodecs(ix)) return this.#stream(buffer, ix, onProgress, analysis, live);
    if (!ix && buffer.byteLength > 64e6) throw new Error(`Very long ${NAMES[kind]} files cannot be streamed. Convert it to MP3 or M4A and it will work.`);
    return this.#whole(buffer, kind, onProgress, live, stems);
  }
  async #whole(buffer, kind, onProgress, live, stems) {
    let ab; try { ab = await this.ctx.decodeAudioData(buffer); } catch { throw new Error(`The browser could not decode ${NAMES[kind]}. The file may be damaged or copy-protected.`); }
    live(); onProgress(.7); const n = ab.length, blocks = Math.ceil(n / BLOCK); let L = ab.getChannelData(0), R = ab.numberOfChannels > 1 ? ab.getChannelData(1) : L; ab = null;
    this.port.postMessage({ t: 'length', v: n });
    for (let i = 0; i < blocks; i++) {
      const cut = (x) => { const y = new Float32Array(BLOCK); y.set(x.subarray(i * BLOCK, (i + 1) * BLOCK)); return y; }, l = cut(L), r = R === L ? l : cut(R);
      this.port.postMessage({ t: 'block', i, L: l, R: r }, l === r ? [l.buffer] : [l.buffer, r.buffer]); if (i % 16 === 15) { await pause(); live(); onProgress(.7 + .2 * i / blocks); }
    }
    this.#keep(L, R, blocks); const split = stems ? await this.setStems(stems, { onProgress: p => onProgress(.9 + .1 * p) }) : null; live(); if (split?.ok) { onProgress(1); return { duration: n / SR, kind: 'buffer', parts: split.parts, analysis: { channels: R === L ? [L] : [L, R], sampleRate: SR } }; }
    const jobs = []; for (let i = 0; i < blocks; i += JOB) jobs.push(i);
    const make = (first) => { const count = Math.min(JOB, blocks - first), a = first * BLOCK - SEP_MARGIN, m = count * BLOCK + 2 * SEP_MARGIN, cut = (x) => { const y = new Float32Array(m), s = Math.max(0, a); y.set(x.subarray(s, Math.min(n, a + m)), s - a); return y; }, l = cut(L), r = R === L ? l : cut(R); return { t: 'separate', first, count, L: l, R: r }; };
    this.queue = jobs.map(first => Object.assign(() => make(first), { separate: true })); const queue = this.queue; this.#feed(); onProgress(1);
    // The analyser may take ownership of these arrays, so whatever separation still needs is copied out first.
    return { duration: n / SR, kind: 'buffer', parts: [], stemsProblem: split?.problem, get analysis() { for (let i = 0; i < queue.length; i++) if (!queue[i].made) { const j = queue[i](); queue[i] = Object.assign(() => j, { made: true, separate: true }); } return { channels: R === L ? [L] : [L, R], sampleRate: SR }; } };
  }
  /** A few loud seconds of the mix, to check that stems which arrive later really are this song. */
  #keep(L, R, blocks) {
    this.blocks = blocks; const loud = []; for (let i = 0; i < blocks; i++) { let e = 0; for (let j = i * BLOCK, z = Math.min(L.length, j + BLOCK); j < z; j += 97) e += L[j] * L[j] + R[j] * R[j]; loud.push([e, i]); }
    loud.sort((a, b) => b[0] - a[0]); this.probe = [0, .3, .6].map(q => loud[Math.min(loud.length - 1, Math.floor(q * loud.length))][1]).filter((x, i, a) => a.indexOf(x) === i).map(i => { const x = new Float32Array(BLOCK); for (let j = 0, o = i * BLOCK; j < BLOCK && o + j < L.length; j++) x[j] = (L[o + j] + R[o + j]) * .5; return { i, x, sum: new Float32Array(BLOCK) }; });
  }
  #env({ part, first, env }) { (this.env ??= {}); const e = this.env[part] ??= new Float32Array(this.blocks * (BLOCK / 512)); e.set(env.subarray(0, e.length - first * (BLOCK / 512)), first * (BLOCK / 512)); }
  /**
   * Hands the separate parts of the loaded song to the audio thread, packed to a quarter of their size, by the same workers that prepare the mix.
   * stems: Stems, or anything that yields Stems with a few parts each (so a caller can read them from disk one by one). Nothing is taken over, the arrays stay the caller's.
   * @returns {Promise<{ok:boolean, parts:string[], problem?:string}>}
   */
  async setStems(stems, { onProgress = () => { } } = {}) {
    if (!this.probe || this.streaming) return { ok: false, parts: [], problem: 'long' }; const token = this.token, blocks = this.blocks, list = stems[Symbol.asyncIterator] || stems[Symbol.iterator] ? stems : [stems]; let present = 0, count = 0; this.env = null; this.partsLeft = 0; for (const q of this.probe) q.sum.fill(0);
    for await (const some of list) {
      if (token !== this.token) throw new DOMException('Another song was loaded', 'AbortError'); if (!some) continue; const rate = some.sampleRate, rs = rate === SR ? null : new Resampler(rate, SR), jobs = [];
      for (const [s, name] of PARTS.entries()) {
        const p = some.parts?.[name]; if (!p?.channels?.length) continue; const L = p.channels[0], R = p.channels[1] || L; present |= 1 << s; if (s !== OTHER) count += blocks * (s === DRUMS ? 2 : 1);
        for (const q of this.probe) { const a = q.i * BLOCK, [lo, hi] = rs ? rs.need(a, BLOCK) : [a, a + BLOCK], cut = (x) => { const y = new Float32Array(hi - lo), f = Math.max(0, lo); y.set(x.subarray(f, Math.max(f, hi)), f - lo); return rs ? rs.run(y, lo, new Float32Array(BLOCK), a, BLOCK) : y; }, l = cut(L), r = R === L ? l : cut(R); for (let i = 0; i < BLOCK; i++) q.sum[i] += (l[i] + r[i]) * .5; }
        for (let first = 0; first < blocks; first += JOB) jobs.push(() => {
          const n = Math.min(JOB, blocks - first), pad = s === DRUMS ? SEP_MARGIN : 0, a = first * BLOCK - pad, m = n * BLOCK + 2 * pad, [lo, hi] = rs ? rs.need(a, m) : [a, a + m], cut = (x) => { const y = new Float32Array(hi - lo), f = Math.max(0, lo); y.set(x.subarray(f, Math.max(f, hi)), f - lo); return y; }, l = cut(L), r = R === L ? l : cut(R);
          return { t: 'part', s, first, count: n, L: l, R: r, at: lo, rate };
        });
      }
      const total = jobs.length; if (!total) continue; this.partsLeft += total; this.queue.unshift(...jobs); if (!this.workers.length) this.#open(); this.#feed();
      await new Promise((res) => { const f = () => { onProgress(1 - this.partsLeft / total); if (token !== this.token || !this.partsLeft) { this.waits.delete(f); res(); } }; this.waits.add(f); f(); }); if (token !== this.token) throw new DOMException('Another song was loaded', 'AbortError');
    }
    // parts of another recording, or shifted by a few samples, would add a second voice instead of taking one away
    let e = 0, d = 0; for (const { x, sum } of this.probe) for (let i = 0; i < BLOCK; i++) { e += x[i] * x[i]; d += (x[i] - sum[i]) ** 2; } if (!present || (present >> OTHER & 1 && d > .2 * e)) { this.env = null; this.port.postMessage({ t: 'forget' }); return { ok: false, parts: [], problem: present ? 'mismatch' : 'empty' }; }
    this.fit = e ? 10 * Math.log10(d / e + 1e-12) : 0; this.port.postMessage({ t: 'expect', present, count }); const old = this.queue; this.queue = old.filter(j => !j.separate); old.length = 0; return { ok: true, parts: PARTS.filter((_, s) => present >> s & 1) };
  }
  #feed() { for (const w of this.workers) while (w.jobs < 2 && this.queue.length) { const m = this.queue.shift()(); w.jobs++; w.postMessage(m, m.L === m.R ? [m.L.buffer] : [m.L.buffer, m.R.buffer]); } }
  async #ask(w, msg, transfer, want, onProgress) { return new Promise((res, rej) => { w.reply = (m) => { if (m.t === want) { w.reply = null; res(m); } else if (m.t === 'error') { w.reply = null; rej(new Error(m.message)); } else if (m.t === 'progress') onProgress?.(m); }; w.postMessage(msg, transfer); }); }
  async #stream(buffer, ix, onProgress, analysis, live) {
    const info = { ...ix, offset: null, size: null }, blocks = Math.ceil(ix.duration * SR / BLOCK); let pcm = null; this.port.postMessage({ t: 'length', v: Math.round(ix.duration * SR) });
    const rate = ix.duration > 45 * 60 ? 16000 : 22050;
    if (analysis) {
      pcm = new Float32Array(Math.floor(ix.duration * rate)); const pieces = []; for (let a = 0; a < pcm.length; a += PIECE * rate) pieces.push(a); let done = 0, next = 0;
      await Promise.all(this.workers.map(async (w) => {
        while (next < pieces.length) {
          const id = next++, from = pieces[id], n = Math.min(PIECE * rate, pcm.length - from), sec = (s) => (s * ix.sampleRate + ix.skip) / ix.spf, slice = sliceIndex(ix, buffer, Math.floor(sec(from / rate)) - ix.warm - 4, Math.ceil(sec((from + n) / rate)) + 5);
          const m = await this.#ask(w, { t: 'mono', id, index: info, slice, from, n, rate }, [slice.bytes, slice.offset.buffer, slice.size.buffer], 'mono', p => onProgress(.05 + .9 * Math.min(1, (done += p.seconds) / ix.duration))); live(); pcm.set(m.pcm, m.from);
        }
      }));
    }
    live(); this.streaming = true; this.#dismiss(1); this.blocks = blocks; this.workers[0].postMessage({ t: 'stream', index: ix, buffer, blocks }, [buffer, ix.offset.buffer, ix.size.buffer]); await this.ensure(0); live(); onProgress(1);
    return { duration: ix.duration, kind: 'stream', analysis: pcm && { channels: [pcm], sampleRate: rate } };
  }
  /** Resolves once the audio thread holds the audio at song position `pos` (samples). */
  async ensure(pos, pins) {
    if (!this.streaming) return; const c = Math.min(this.blocks - 1, Math.max(0, Math.floor(pos / BLOCK))), token = this.token; this.ready.clear(); this.workers[0].postMessage({ t: 'focus', pos: Math.max(0, pos), pins });
    const ok = () => token !== this.token || (this.ready.has(c) && (c + 1 >= this.blocks || this.ready.has(c + 1))); if (ok()) return;
    await new Promise((res) => { const f = () => { if (ok()) { this.waits.delete(f); clearTimeout(t); res(); } }, t = setTimeout(() => { this.waits.delete(f); res(); }, 4000); this.waits.add(f); });
  }
}
