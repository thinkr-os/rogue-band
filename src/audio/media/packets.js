/**
 * Compressed-audio indexing. Everything here turns a file into a PacketIndex so any stretch of it can be decoded
 * on its own, which is what lets an 80-minute mix stay compressed in memory.
 *
 * @typedef {Object} PacketIndex
 * @property {string} codec            WebCodecs codec string
 * @property {number} sampleRate       nominal; HE-AAC decodes to twice this, so trust the decoder's output
 * @property {number} channels
 * @property {number} spf              nominal samples per packet
 * @property {number} count
 * @property {Float64Array} offset     byte offset of each packet (doubles: files can pass 4 GB)
 * @property {Uint32Array} size
 * @property {Uint8Array} [description] codec private data
 * @property {number} warm             packets to decode and discard before the wanted one (bit reservoir, MDCT overlap)
 * @property {number} skip             encoder padding at the start, in samples; dropping it puts time zero where decodeAudioData puts it
 * @property {number} duration         seconds
 */
const str = (b, o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b[o + i]); return s; };

class IndexWriter {
  constructor(cap) { this.o = new Float64Array(cap); this.s = new Uint32Array(cap); this.n = 0; }
  push(o, s) {
    if (this.n === this.o.length) { const a = new Float64Array(this.n * 2); a.set(this.o); this.o = a; const b = new Uint32Array(this.n * 2); b.set(this.s); this.s = b; }
    this.o[this.n] = o; this.s[this.n++] = s;
  }
  done(extra) { return { offset: this.o.slice(0, this.n), size: this.s.slice(0, this.n), count: this.n, ...extra }; }
}

/* ---- MPEG audio layer III ---- */
const MP3_RATES = [44100, 48000, 32000], BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
/** Packs length | rateIndex | version | channels, or returns 0 when the four bytes are not a layer III header. */
function mp3Header(b, o) {
  if (b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) return null;
  const ver = (b[o + 1] >> 3) & 3, layer = (b[o + 1] >> 1) & 3, br = b[o + 2] >> 4, sr = (b[o + 2] >> 2) & 3;
  if (ver === 1 || layer !== 1 || br === 0 || br === 15 || sr === 3) return null;
  const v1 = ver === 3, rate = MP3_RATES[sr] >> (v1 ? 0 : ver === 2 ? 1 : 2), kbps = (v1 ? BR1 : BR2)[br], spf = v1 ? 1152 : 576;
  return { len: Math.floor(spf / 8 * kbps * 1000 / rate) + ((b[o + 2] >> 1) & 1), rate, spf, ch: (b[o + 3] >> 6) === 3 ? 1 : 2, v1 };
}
export const skipId3 = (b) => { let o = 0; while (b[o] === 0x49 && b[o + 1] === 0x44 && b[o + 2] === 0x33 && o + 10 < b.length) o += 10 + ((b[o + 6] & 127) << 21 | (b[o + 7] & 127) << 14 | (b[o + 8] & 127) << 7 | (b[o + 9] & 127)) + ((b[o + 5] & 16) ? 10 : 0); return o; };
export function indexMp3(b) {
  let o = skipId3(b), first = null, skip = 0; const w = new IndexWriter(1 << 14);
  const same = (h) => h && first && h.rate === first.rate && h.spf === first.spf;
  while (o + 4 <= b.length) {
    const h = mp3Header(b, o);
    if (h && (first ? same(h) : (o + h.len + 4 > b.length || mp3Header(b, o + h.len)))) {
      if (!first) {
        first = h;
        const x = o + 4 + (h.v1 ? (h.ch === 1 ? 17 : 32) : (h.ch === 1 ? 9 : 17)), tag = str(b, x, 4);
        if (tag === 'Xing' || tag === 'Info') {
          const f = b[x + 7], l = x + 8 + (f & 1 ? 4 : 0) + (f & 2 ? 4 : 0) + (f & 4 ? 100 : 0) + (f & 8 ? 4 : 0);
          if (b[l] >= 32 && b[l] < 127) skip = (b[l + 21] << 4 | b[l + 22] >> 4) + 529; // LAME/Lavc tag: encoder delay + decoder delay
          o += h.len; continue;
        }
        if (str(b, o + 36, 4) === 'VBRI') { o += h.len; continue; }
      }
      if (o + h.len > b.length) break;
      w.push(o, h.len); o += h.len;
    } else {
      // lost sync: garbage, APE/ID3v1 tags or a second ID3v2 in the middle of a joined file
      if (b[o] === 0x49 && b[o + 1] === 0x44 && b[o + 2] === 0x33) { o += skipId3(b.subarray(o)); continue; }
      o++; while (o < b.length && b[o] !== 0xff && b[o] !== 0x49) o++;
    }
  }
  if (!first || !w.n) return null;
  return w.done({ codec: 'mp3', sampleRate: first.rate, channels: first.ch, spf: first.spf, warm: 10, skip, duration: (w.n * first.spf - skip) / first.rate });
}

/* ---- ADTS AAC ---- */
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
export function indexAdts(b) {
  let o = skipId3(b), cfg = null; const w = new IndexWriter(1 << 14);
  while (o + 7 <= b.length) {
    const ok = b[o] === 0xff && (b[o + 1] & 0xf6) === 0xf0, len = ok ? (b[o + 3] & 3) << 11 | b[o + 4] << 3 | b[o + 5] >> 5 : 0;
    if (!ok || len < 7) { o++; continue; }
    const hdr = (b[o + 1] & 1) ? 7 : 9, sf = (b[o + 2] >> 2) & 15, ch = (b[o + 2] & 1) << 2 | b[o + 3] >> 6, ot = (b[o + 2] >> 6) + 1;
    cfg ??= { ot, sf, ch }; w.push(o + hdr, len - hdr); o += len;
  }
  if (!cfg || w.n < 4) return null;
  const rate = AAC_RATES[cfg.sf] || 44100;
  return w.done({ codec: 'mp4a.40.' + cfg.ot, sampleRate: rate, channels: cfg.ch || 2, spf: 1024, warm: 4, skip: 0, description: new Uint8Array([cfg.ot << 3 | cfg.sf >> 1, (cfg.sf & 1) << 7 | cfg.ch << 3]), duration: w.n * 1024 / rate });
}

/* ---- MP4 / M4A, progressive and fragmented ---- */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'moof', 'traf', 'mvex']);
function* boxes(v, o, end) {
  while (o + 8 <= end) {
    let n = v.getUint32(o), h = 8; const type = String.fromCharCode(v.getUint8(o + 4), v.getUint8(o + 5), v.getUint8(o + 6), v.getUint8(o + 7));
    if (n === 1) { n = Number(v.getBigUint64(o + 8)); h = 16; } else if (n === 0) n = end - o;
    if (n < h) return;
    yield { type, start: o, body: o + h, end: Math.min(end, o + n) }; o += n;
  }
}
const tree = (v, o, end) => { const m = {}; for (const b of boxes(v, o, end)) { if (CONTAINERS.has(b.type)) b.kids = tree(v, b.body, b.end); (m[b.type] ??= []).push(b); } return m; };
/** AudioSpecificConfig out of an esds box, wherever its descriptors sit. */
function readEsds(v, o, end) {
  const len = () => { let n = 0, c; do { c = v.getUint8(o++); n = n << 7 | c & 127; } while (c & 128 && o < end); return n; };
  let ot = 0x40;
  while (o < end) {
    const tag = v.getUint8(o++), n = len();
    if (tag === 3) { const f = v.getUint8(o + 2); o += 3 + (f & 128 ? 2 : 0) + (f & 64 ? 1 + v.getUint8(o + 3) : 0) + (f & 32 ? 2 : 0); }
    else if (tag === 4) { ot = v.getUint8(o); o += 13; }
    else if (tag === 5) return { ot, asc: new Uint8Array(v.buffer.slice(v.byteOffset + o, v.byteOffset + o + n)) };
    else o += n;
  }
  return { ot, asc: null };
}
export function indexMp4(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), top = tree(v, 0, b.byteLength);
  const trak = top.moov?.[0].kids.trak?.find(t => t.kids.mdia?.[0].kids.minf?.[0].kids.smhd); if (!trak) return null;
  const mdia = trak.kids.mdia[0].kids, stbl = mdia.minf[0].kids.stbl[0].kids, sd = stbl.stsd[0].body + 8, fmt = str(b, sd + 4, 4);
  const mdhd = mdia.mdhd[0].body, v1 = v.getUint8(mdhd) === 1, scale = v.getUint32(mdhd + (v1 ? 20 : 12));
  let channels = v.getUint16(sd + 8 + 16), sampleRate = v.getUint16(sd + 8 + 24), codec = null, asc = null;
  const entEnd = sd + v.getUint32(sd), qt = v.getUint16(sd + 16), kid0 = sd + 36 + (qt === 1 ? 16 : qt === 2 ? 36 : 0);
  const kids = (o, e) => { const m = {}; for (const x of boxes(v, o, e)) { m[x.type] = x; if (x.type === 'wave') Object.assign(m, kids(x.body, x.end)); } return m; }, k = kids(kid0, entEnd);
  if (fmt === 'mp4a' && k.esds) {
    const e = readEsds(v, k.esds.body + 4, k.esds.end);
    if (e.ot === 0x6b || e.ot === 0x69) codec = 'mp3';
    else { asc = e.asc; let ot = asc ? asc[0] >> 3 : 2; codec = 'mp4a.40.' + ot; if (asc) { const sf = (asc[0] & 7) << 1 | asc[1] >> 7; sampleRate = AAC_RATES[sf] || sampleRate; channels = ((asc[1] >> 3) & 15) || channels; } }
  } else if (fmt === 'Opus') { codec = 'opus'; sampleRate = 48000; } else if (fmt === 'fLaC' && k.dfLa) { codec = 'flac'; asc = new Uint8Array(4 + k.dfLa.end - k.dfLa.body - 4); asc.set([0x66, 0x4c, 0x61, 0x43]); asc.set(b.subarray(k.dfLa.body + 4, k.dfLa.end), 4); }
  if (!codec) return { unsupported: fmt.trim() };
  const w = new IndexWriter(1 << 14); let ticks = 0;
  if (stbl.stsz && v.getUint32(stbl.stsz[0].body + 8)) {
    const sz = stbl.stsz[0].body, fixed = v.getUint32(sz + 4), n = v.getUint32(sz + 8), co = stbl.stco?.[0].body, co64 = stbl.co64?.[0].body, nc = v.getUint32((co ?? co64) + 4), sc = stbl.stsc[0].body, ns = v.getUint32(sc + 4);
    for (let c = 0, r = 0, i = 0; c < nc && i < n; c++) {
      while (r + 1 < ns && v.getUint32(sc + 8 + (r + 1) * 12) <= c + 1) r++;
      let o = co !== undefined ? v.getUint32(co + 8 + c * 4) : Number(v.getBigUint64(co64 + 8 + c * 8));
      for (let q = v.getUint32(sc + 8 + r * 12 + 4); q > 0 && i < n; q--, i++) { const s = fixed || v.getUint32(sz + 12 + i * 4); if (o + s <= b.length) w.push(o, s); o += s; }
    }
    const ts = stbl.stts[0].body; for (let i = 0, e = v.getUint32(ts + 4); i < e; i++) ticks += v.getUint32(ts + 8 + i * 8) * v.getUint32(ts + 12 + i * 8);
  }
  const trex = top.moov[0].kids.mvex?.[0].kids.trex?.[0], trexDur = trex ? v.getUint32(trex.body + 12) : 0, trexSize = trex ? v.getUint32(trex.body + 16) : 0;
  for (const moof of top.moof || []) for (const traf of moof.kids.traf || []) {
    const h = traf.kids.tfhd[0].body, f = v.getUint32(h) & 0xffffff; let p = h + 8, base = moof.start, dSize = trexSize, dDur = trexDur;
    if (f & 1) { base = Number(v.getBigUint64(p)); p += 8; } if (f & 2) p += 4; if (f & 8) { dDur = v.getUint32(p); p += 4; } if (f & 16) { dSize = v.getUint32(p); p += 4; }
    let o = base;
    for (const run of traf.kids.trun || []) {
      const r = run.body, rf = v.getUint32(r) & 0xffffff, n = v.getUint32(r + 4); let q = r + 8;
      if (rf & 1) { o = base + v.getInt32(q); q += 4; } if (rf & 4) q += 4;
      for (let i = 0; i < n; i++) { let d = dDur, s = dSize; if (rf & 0x100) { d = v.getUint32(q); q += 4; } if (rf & 0x200) { s = v.getUint32(q); q += 4; } if (rf & 0x400) q += 4; if (rf & 0x800) q += 4; if (o + s <= b.length) w.push(o, s); o += s; ticks += d; }
    }
  }
  if (!w.n) return null;
  const el = trak.kids.edts?.[0].kids.elst?.[0].body; let skip = 0;
  if (el && v.getUint32(el + 4) > 0) { const mt = v.getUint8(el) === 1 ? Number(v.getBigInt64(el + 16)) : v.getInt32(el + 12); if (mt > 0 && mt < scale) { skip = Math.round(mt / scale * sampleRate); ticks -= mt; } }
  return w.done({ codec, sampleRate, channels, spf: codec === 'mp3' ? 1152 : 1024, warm: codec === 'mp3' ? 10 : codec === 'opus' ? 8 : 4, skip, description: asc || undefined, duration: ticks / scale });
}

/* ---- FLAC ---- */
const crc8 = (b, o, n) => { let c = 0; for (let i = 0; i < n; i++) { c ^= b[o + i]; for (let k = 0; k < 8; k++) c = c & 128 ? (c << 1 ^ 7) & 255 : c << 1 & 255; } return c; };
export function indexFlac(b) {
  const p = skipId3(b); if (str(b, p, 4) !== 'fLaC') return null;
  let o = p + 4, last = false; while (!last) { last = !!(b[o] & 128); o += 4 + (b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]); }
  const s = p + 8, block = b[s + 2] << 8 | b[s + 3], rate = b[s + 10] << 12 | b[s + 11] << 4 | b[s + 12] >> 4, ch = ((b[s + 12] >> 1) & 7) + 1, total = (b[s + 13] & 15) * 2 ** 32 + (b[s + 14] << 24 >>> 0) + (b[s + 15] << 16 | b[s + 16] << 8 | b[s + 17]);
  if ((b[s] << 8 | b[s + 1]) !== block) return null; // variable block size: seeking by packet number would be wrong
  const desc = new Uint8Array(42); desc.set(b.subarray(p, p + 42)); desc[4] |= 128;
  const w = new IndexWriter(1 << 14); let prev = -1;
  const head = (i) => { if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf8 || (b[i + 2] & 15) === 15 || (b[i + 3] & 1) || (b[i + 3] >> 4) > 10) return -1; const c = b[i + 4]; let n = 0; while (n < 7 && c & 128 >> n) n++; const len = n || 1; let v = n ? c & 127 >> n : c; for (let k = 1; k < len; k++) v = v * 64 + (b[i + 4 + k] & 63); let h = 4 + len; const bs = b[i + 2] >> 4, sr = b[i + 2] & 15; h += bs === 6 ? 1 : bs === 7 ? 2 : 0; h += sr === 12 ? 1 : sr === 13 || sr === 14 ? 2 : 0; return crc8(b, i, h) === b[i + h] ? v : -1; };
  // Audio data can imitate a header, checksum included, so the frame number has to be the next one as well. A small gap is damage and becomes silence.
  let want = -1;
  for (let i = o; i >= 0 && i < b.length - 6; i = b.indexOf(0xff, i + 1)) {
    const v = head(i); if (v < 0 || (want >= 0 && (v < want || v > want + 8))) continue;
    if (prev >= 0) { w.push(prev, i - prev); for (; want < v; want++) w.push(i, 0); } prev = i; want = v + 1;
  }
  if (prev >= 0) w.push(prev, b.length - prev);
  return w.n ? w.done({ codec: 'flac', sampleRate: rate, channels: ch, spf: block, warm: 0, skip: 0, description: desc, duration: (total || w.n * block) / rate }) : null;
}

/* ---- WAV ---- */
export function indexWav(b) {
  if (str(b, 0, 4) !== 'RIFF' || str(b, 8, 4) !== 'WAVE') return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let o = 12, f = null;
  while (o + 8 <= b.length) {
    const id = str(b, o, 4); let n = v.getUint32(o + 4, true);
    if (id === 'fmt ') { let tag = v.getUint16(o + 8, true); if (tag === 0xfffe) tag = v.getUint16(o + 32, true); f = { tag, ch: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), align: v.getUint16(o + 20, true), bits: v.getUint16(o + 22, true) }; }
    if (id === 'data' && f) {
      n = Math.min(n, b.length - o - 8); const kind = f.tag === 3 && f.bits === 32 ? 'f32' : f.tag === 1 && (f.bits === 16 || f.bits === 24 || f.bits === 32) ? 's' + f.bits : null; if (!kind) return { unsupported: 'WAV format ' + f.tag };
      const spf = 4096, size = spf * f.align, count = Math.ceil(n / size), w = new IndexWriter(count); for (let i = 0; i < count; i++) w.push(o + 8 + i * size, Math.min(size, n - i * size));
      return w.done({ codec: 'pcm-' + kind, sampleRate: f.rate, channels: f.ch, spf, warm: 0, skip: 0, duration: n / f.align / f.rate });
    }
    o += 8 + n + (n & 1);
  }
  return null;
}

/** Container by content, never by extension. */
export function sniff(b) {
  const o = skipId3(b), t = str(b, o, 4);
  if (t === 'fLaC') return 'flac'; if (t === 'OggS') return 'ogg'; if (t === 'RIFF') return 'wav'; if (str(b, 4, 4) === 'ftyp') return 'mp4';
  if (b[0] === 0x1a && b[1] === 0x45) return 'webm';
  for (let i = o; i < Math.min(b.length - 4, o + 65536); i++) if (b[i] === 0xff) { const h = mp3Header(b, i); if (h && (i + h.len + 4 > b.length || mp3Header(b, i + h.len))) return 'mp3'; if ((b[i + 1] & 0xf6) === 0xf0) return 'adts'; }
  return 'unknown';
}
/** @returns {PacketIndex|{unsupported:string}|null} null = no packet-level support, decode it whole */
export function indexPackets(b) {
  const k = sniff(b);
  try { return k === 'mp3' ? indexMp3(b) : k === 'mp4' ? indexMp4(b) : k === 'adts' ? indexAdts(b) : k === 'flac' ? indexFlac(b) : k === 'wav' ? indexWav(b) : null; } catch { return null; }
}
