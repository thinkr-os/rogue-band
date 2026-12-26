/** Decodes any run of packets of a PacketIndex on its own. Worker or window. */
const pcm = { 'pcm-s16': [2, (v, o) => v.getInt16(o, true) / 32768], 'pcm-s24': [3, (v, o) => (v.getUint8(o) | v.getUint8(o + 1) << 8 | v.getInt8(o + 2) << 16) / 8388608], 'pcm-s32': [4, (v, o) => v.getInt32(o, true) / 2147483648], 'pcm-f32': [4, (v, o) => v.getFloat32(o, true)] };
export class PacketDecoder {
  /** @param {(i:number)=>Uint8Array} packet */
  constructor(index, packet) { this.ix = index; this.packet = packet; this.rate = index.sampleRate; this.spf = index.spf; this.channels = Math.min(2, index.channels); this.probed = index.codec.startsWith('pcm-'); }
  /** Learn the real output format. HE-AAC doubles the rate it declares. */
  async probe() { if (this.probed) return this; this.probed = true; const n = Math.min(this.ix.count, 6); await this.#run(0, n, null, (a) => { this.rate = a.sampleRate; this.spf = Math.max(a.numberOfFrames, 1); this.channels = Math.min(2, a.numberOfChannels); }); return this; }
  /** PCM of packets [a, b): {ch:[left, right?], start: absolute first sample}. Damaged packets come back as silence. */
  async decode(a, b) {
    await this.probe(); a = Math.max(0, a); b = Math.min(this.ix.count, b); const n = Math.max(0, b - a), spf = this.spf, ch = Array.from({ length: this.channels }, () => new Float32Array(n * spf));
    if (n && this.ix.codec.startsWith('pcm-')) { this.#raw(a, b, ch); return { ch, start: a * spf }; }
    const from = Math.max(0, a - this.ix.warm);
    if (n) await this.#run(from, b, a, (d, i) => { const at = (i - a) * spf; for (let c = 0; c < ch.length; c++) { const k = Math.min(d.numberOfFrames, ch[c].length - at); if (k > 0) d.copyTo(ch[c].subarray(at, at + k), { planeIndex: Math.min(c, d.numberOfChannels - 1), frameCount: k, format: 'f32-planar' }); } });
    return { ch, start: a * spf };
  }
  #raw(a, b, ch) {
    const [w, get] = pcm[this.ix.codec], nc = this.ix.channels;
    for (let i = a, o = 0; i < b; i++) { const p = this.packet(i), v = new DataView(p.buffer, p.byteOffset, p.byteLength), n = Math.floor(p.byteLength / w / nc); for (let j = 0; j < n; j++, o++) for (let c = 0; c < ch.length; c++) ch[c][o] = get(v, (j * nc + c) * w); }
  }
  async #run(from, to, first, take) {
    const ix = this.ix; let i = from, tries = 0;
    while (i < to && tries++ < 40) {
      const base = i; let got = 0, failed = false;
      const dec = new AudioDecoder({ output: (d) => { const k = base + got++; try { if ((first === null || k >= first) && k < to) take(d, k); } finally { d.close(); } }, error: () => { failed = true; } });
      try {
        dec.configure({ codec: ix.codec, sampleRate: ix.sampleRate, numberOfChannels: ix.channels, description: ix.description });
        for (; i < to && !failed; i++) {
          dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(i * ix.spf / ix.sampleRate * 1e6), data: this.packet(i) }));
          if (dec.decodeQueueSize > 256) await new Promise(r => dec.addEventListener('dequeue', r, { once: true }));
        }
        await dec.flush();
      } catch { failed = true; }
      if (dec.state !== 'closed') dec.close();
      if (!failed) return; i = base + got + 1; // step over the packet that broke the decoder
    }
  }
}
export const webcodecs = async (ix) => { if (ix.codec.startsWith('pcm-')) return true; try { return typeof AudioDecoder !== 'undefined' && (await AudioDecoder.isConfigSupported({ codec: ix.codec, sampleRate: ix.sampleRate, numberOfChannels: ix.channels, description: ix.description })).supported; } catch { return false; } };
/** Contiguous copy of packets [a, b) with an index that addresses it, so a worker can hold just its share of a file. */
export function sliceIndex(ix, buffer, a, b) {
  a = Math.max(0, a); b = Math.min(ix.count, b); let lo = Infinity, hi = 0; for (let i = a; i < b; i++) { lo = Math.min(lo, ix.offset[i]); hi = Math.max(hi, ix.offset[i] + ix.size[i]); }
  return { first: a, count: b - a, bytes: buffer.slice(lo, hi), offset: ix.offset.slice(a, b).map(o => o - lo), size: ix.size.slice(a, b) };
}
