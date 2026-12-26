/**
 * Byte-range reader over anything Blob-shaped ({size, slice(a,b).arrayBuffer()}).
 * One seek on a hard disk costs as much as reading ~1 MB, so small requests are widened and kept.
 */
export class RangeReader {
  constructor(blob, { chunk = 32768 } = {}) { this.blob = blob; this.size = blob.size; this.chunk = chunk; this.parts = []; this.bytesRead = 0; this.reads = 0; }
  /** Returns up to `len` bytes at `off` (shorter at end of file). */
  async at(off, len, { exact = false } = {}) {
    off = Math.max(0, off); const end = Math.min(this.size, off + len);
    if (end <= off) return new Uint8Array(0);
    for (const p of this.parts) if (off >= p.off && end <= p.off + p.data.length) return p.data.subarray(off - p.off, end - p.off);
    const stop = exact ? end : Math.min(this.size, Math.max(end, off + this.chunk));
    const data = new Uint8Array(await this.blob.slice(off, stop).arrayBuffer());
    this.bytesRead += data.length; this.reads++;
    if (data.length < 4 << 20) { this.parts.push({ off, data }); if (this.parts.length > 6) this.parts.shift(); }
    return data.subarray(0, end - off);
  }
}
export const u16 = (b, o) => (b[o] << 8) | b[o + 1];
export const u24 = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
export const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
export const u64 = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);
export const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
export const ascii = (b, o, n) => { let s = ''; for (let i = o; i < o + n && i < b.length; i++) s += String.fromCharCode(b[i]); return s; };

const utf8Strict = new TextDecoder('utf-8', { fatal: true }), cp1252 = new TextDecoder('windows-1252'), utf8 = new TextDecoder('utf-8');
const utf16le = new TextDecoder('utf-16le'), utf16be = new TextDecoder('utf-16be');
/** "Latin-1" in the wild is often really UTF-8, so valid multi-byte UTF-8 wins. */
export function decodeLatin(b) { let hi = false; for (let i = 0; i < b.length; i++) if (b[i] > 127) { hi = true; break; } if (!hi) return ascii(b, 0, b.length); try { return utf8Strict.decode(b); } catch { return cp1252.decode(b); } }
/** ID3v2 text encodings: 0 latin-1, 1 UTF-16 with BOM, 2 UTF-16BE, 3 UTF-8. */
export function decodeText(b, enc) {
  if (enc === 0) return decodeLatin(b);
  if (enc === 3) return utf8.decode(b);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return utf16le.decode(b.subarray(2));
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return utf16be.decode(b.subarray(2));
  if (enc === 2) return utf16be.decode(b);
  if (enc === 1) { let ev = 0, od = 0; for (let i = 0; i + 1 < Math.min(b.length, 64); i += 2) { ev += b[i] === 0; od += b[i + 1] === 0; } return (ev > od ? utf16be : utf16le).decode(b); }
  return decodeLatin(b);
}
