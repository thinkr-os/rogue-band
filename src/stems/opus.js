/**
 * Opus through WebCodecs, aligned to the sample. Opus always works at 48 kHz and answers late by its look-ahead (312 samples), and whether the
 * browser's decoder already takes that off has changed between versions. So nothing is assumed: `lag()` sends a known noise burst through
 * encoder and decoder once per session and measures what comes back. Works in workers and windows.
 */
export const RATE = 48000, FRAME = 960; const PAD = 2 * FRAME;
const encCfg = (channels, bitrate) => ({ codec: 'opus', sampleRate: RATE, numberOfChannels: channels, bitrate, bitrateMode: 'variable', opus: { application: 'audio', signal: 'music', frameDuration: 20000, complexity: 8 } });
const decCfg = (channels, description) => ({ codec: 'opus', sampleRate: RATE, numberOfChannels: channels, ...(description && { description }) });
export async function opusSupported() { try { return typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(encCfg(2, 96000))).supported && (await AudioDecoder.isConfigSupported(decCfg(2))).supported; } catch { return false; } }
/** OpusHead (RFC 7845). The decoder wants it to know the pre-skip. */
export const opusHead = (channels, preskip) => { const b = new Uint8Array(19), v = new DataView(b.buffer); b.set([79, 112, 117, 115, 72, 101, 97, 100, 1, channels]); v.setUint16(10, preskip, true); v.setUint32(12, RATE, true); return b; };
const room = async (codec, key, max) => { while (codec[key] > max && codec.state === 'configured') await new Promise(r => codec.addEventListener('dequeue', r, { once: true })); };

/**
 * @param {Float32Array[]} channels 48 kHz, 1 or 2  @returns {Promise<{bytes:Uint8Array, sizes:Uint16Array, preskip:number, channels:number, length:number}>}
 * `wait` resolves whenever the caller wants the encoder to pause (nothing heavy during a song).
 */
export async function encodeOpus(channels, { bitrate = 96000, wait, signal } = {}) {
  const nc = channels.length, n = channels[0].length, chunks = []; let total = 0, preskip = 312, fail = null, step = RATE;
  const enc = new AudioEncoder({ error: (e) => { fail = e; }, output: (c, meta) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); chunks.push(b); total += b.length; const d = meta?.decoderConfig?.description; if (d) { const v = ArrayBuffer.isView(d) ? new DataView(d.buffer, d.byteOffset, d.byteLength) : new DataView(d); if (v.byteLength >= 19 && v.getUint32(0) === 0x4f707573) preskip = v.getUint16(10, true); } } });
  enc.configure(encCfg(nc, bitrate)); const end = Math.ceil((n + PAD) / FRAME) * FRAME, buf = new Float32Array(step * nc);
  try {
    for (let o = 0; o < end; o += step) {
      if (fail) throw fail; if (signal?.aborted) throw new DOMException('Stopped.', 'AbortError'); const m = Math.min(step, end - o); buf.fill(0);
      for (let c = 0; c < nc; c++) { const s = channels[c].subarray(Math.min(o, n), Math.min(o + m, n)); buf.set(s, c * m); if (s.length < m) buf.fill(0, c * m + s.length, (c + 1) * m); }
      const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: m, numberOfChannels: nc, timestamp: Math.round(o / RATE * 1e6), data: buf.subarray(0, m * nc) }); enc.encode(a); a.close(); await room(enc, 'encodeQueueSize', 6); if (wait) await wait();
    }
    await enc.flush(); if (fail) throw fail;
  } finally { if (enc.state !== 'closed') enc.close(); }
  const bytes = new Uint8Array(total), sizes = new Uint16Array(chunks.length); let at = 0; chunks.forEach((c, i) => { bytes.set(c, at); sizes[i] = c.length; at += c.length; }); return { bytes, sizes, preskip, channels: nc, length: n };
}
const KBPS = { guitar: 112, drums: 112, vocals: 96, keys: 96, other: 96, bass: 72 };
/** Stereo that is really mono costs half. */
export const isMono = ([l, r]) => { if (!r) return true; let s = 0, m = 0; for (let i = 0; i < l.length; i += 7) { const a = l[i] + r[i], b = l[i] - r[i]; m += a * a; s += b * b; } return s < m * 1e-5; };
export async function encodePart(name, channels, opts) { const mono = isMono(channels); return encodeOpus(mono ? [channels[0]] : channels, { bitrate: (KBPS[name] || 96) * (mono ? 600 : 1000), ...opts }); }
/** Raw decoder output from packet 0 on, without any trimming of ours, written so that decoded sample `skip` lands at out[0]. */
async function decodeRaw({ bytes, sizes, preskip, channels }, out, skip, signal) {
  let at = 0, fail = null; const n = out[0].length;
  const dec = new AudioDecoder({ error: (e) => { fail = e; }, output: (d) => { const m = d.numberOfFrames, o = at - skip; at += m; if (o + m > 0 && o < n) { const from = Math.max(0, -o), k = Math.min(m, n - o) - from; for (let c = 0; c < out.length; c++) d.copyTo(out[c].subarray(o + from, o + from + k), { planeIndex: Math.min(c, d.numberOfChannels - 1), frameOffset: from, frameCount: k, format: 'f32-planar' }); } d.close(); } });
  dec.configure(decCfg(channels, opusHead(channels, preskip)));
  try { for (let i = 0, p = 0; i < sizes.length; i++) { if (fail) throw fail; if (signal?.aborted) throw new DOMException('Stopped.', 'AbortError'); dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: i * 20000, duration: 20000, data: bytes.subarray(p, p + sizes[i]) })); p += sizes[i]; if (dec.decodeQueueSize > 200) await room(dec, 'decodeQueueSize', 100); } await dec.flush(); if (fail) throw fail; } finally { if (dec.state !== 'closed') dec.close(); }
  return at;
}
let measured = null;
/** {lag, preskip}: decoded sample index at which encoded sample 0 comes out, on this browser, for a stream with that pre-skip. */
export const lag = () => measured ??= (async () => {
  const N = 9600, x = new Float32Array(N); let s = 7; for (let i = 2400; i < 7200; i++) { s = Math.imul(s, 1103515245) + 12345 | 0; x[i] = s / 2 ** 31 * .5 * Math.sin(Math.PI * (i - 2400) / 4800); } for (let k = 0; k < 2; k++) for (let i = N - 1; i > 0; i--) x[i] = (x[i] + x[i - 1]) / 2; // gentle low-pass: Opus keeps the phase of what it codes well
  const e = await encodeOpus([x], { bitrate: 128000 }), y = [new Float32Array(N + 2000)]; await decodeRaw(e, y, 0); let best = -1, at = 0;
  for (let d = 0; d < 1500; d++) { let c = 0; for (let i = 2400; i < 7200; i++) c += x[i] * y[0][i + d]; if (c > best) { best = c; at = d; } } return { lag: at, preskip: e.preskip };
})().catch(err => { measured = null; throw err; });
/** @returns {Promise<Float32Array[]>} `length` samples per channel, lined up with what went in. outChannels 2 spreads a mono stream (same array twice). */
export async function decodeOpus(stream, { signal } = {}) {
  const l = await lag(), skip = l.lag + (l.lag > 0 ? stream.preskip - l.preskip : 0), out = Array.from({ length: stream.channels }, () => new Float32Array(stream.length)); await decodeRaw(stream, out, skip, signal); return out;
}
