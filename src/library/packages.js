import { ascii, decodeLatin, u32le } from './tags/reader.js';
/** Chart containers: .zip downloads and Clone Hero's .sng. Both open to [{name, path, size, getFile()}] without unpacking everything. */
const u16le = (b, o) => b[o] | (b[o + 1] << 8), u64le = (b, o) => u32le(b, o) + u32le(b, o + 4) * 4294967296, bytes = async (blob, a, n) => new Uint8Array(await blob.slice(a, a + n).arrayBuffer()), utf8 = new TextDecoder();
const once = (fn) => { let p; return () => p ??= fn(); };

export async function openZip(blob) {
  const tail = await bytes(blob, Math.max(0, blob.size - 66000), 66000); let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (u32le(tail, i) === 0x06054b50) { e = i; break; } if (e < 0) throw new Error('not a zip file');
  const n = u16le(tail, e + 10), size = u32le(tail, e + 12), off = u32le(tail, e + 16), cd = await bytes(blob, off, size), out = []; let o = 0;
  for (let i = 0; i < n && u32le(cd, o) === 0x02014b50; i++) {
    const flags = u16le(cd, o + 8), method = u16le(cd, o + 10), csize = u32le(cd, o + 20), usize = u32le(cd, o + 24), nl = u16le(cd, o + 28), at = u32le(cd, o + 42), raw = cd.subarray(o + 46, o + 46 + nl), path = (flags & 0x800 ? utf8.decode(raw) : decodeLatin(raw)).replace(/\\/g, '/'); o += 46 + nl + u16le(cd, o + 30) + u16le(cd, o + 32);
    if (path.endsWith('/') || flags & 1 || method !== 0 && method !== 8) continue;
    out.push({ name: path.split('/').pop(), path, size: usize, getFile: once(async () => { const h = await bytes(blob, at, 30), s = at + 30 + u16le(h, 26) + u16le(h, 28), part = blob.slice(s, s + csize); return method === 0 ? part : new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); }) });
  }
  return out;
}
/** .sng: plain header + metadata (the song.ini), then files masked with xor[i % 16] ^ (i & 255). */
export async function openSng(blob) {
  const h = await bytes(blob, 0, 42); if (ascii(h, 0, 6) !== 'SNGPKG') throw new Error('not an .sng file');
  const mask = h.slice(10, 26), ml = u64le(h, 26), count = u64le(h, 34), md = await bytes(blob, 42, Math.max(0, ml - 8)), ini = {}; let o = 0;
  for (let i = 0; i < count && o + 8 <= md.length; i++) { const kl = u32le(md, o); const k = utf8.decode(md.subarray(o + 4, o + 4 + kl)); o += 4 + kl; const vl = u32le(md, o); ini[k.toLowerCase()] = utf8.decode(md.subarray(o + 4, o + 4 + vl)); o += 4 + vl; }
  const at = 34 + ml, ih = await bytes(blob, at, 16), fc = u64le(ih, 8), fb = await bytes(blob, at + 16, Math.max(0, u64le(ih, 0) - 8)), files = []; o = 0;
  for (let i = 0; i < fc && o < fb.length; i++) { const nl = fb[o], name = utf8.decode(fb.subarray(o + 1, o + 1 + nl)); o += 1 + nl; const size = u64le(fb, o), pos = u64le(fb, o + 8); o += 16; files.push({ name, path: name, size, getFile: once(async () => { const d = await bytes(blob, pos, size); for (let k = 0; k < d.length; k++) d[k] ^= mask[k & 15] ^ (k & 255); return new Blob([d]); }) }); }
  return { ini, files };
}

const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
export function crc32(b, c = 0) { c = ~c; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
/** Uncompressed zip (audio does not compress anyway). files: [{path, data: Uint8Array}] */
export function makeZip(files) {
  const parts = [], cd = [], enc = new TextEncoder(); let off = 0; const le = (n, v) => { const a = []; for (let i = 0; i < n; i++) a.push(Math.floor(v / 2 ** (8 * i)) & 255); return a; };
  for (const { path, data } of files) { const nm = enc.encode(path), crc = crc32(data), common = [...le(2, 20), ...le(2, 0x800), ...le(2, 0), ...le(2, 0), ...le(2, 0x5a21), ...le(4, crc), ...le(4, data.length), ...le(4, data.length), ...le(2, nm.length), ...le(2, 0)]; const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...common]); parts.push(lh, nm, data); cd.push(new Uint8Array([0x50, 0x4b, 1, 2, ...le(2, 20), ...common, ...le(2, 0), ...le(2, 0), ...le(2, 0), ...le(4, 0), ...le(4, off)]), nm); off += lh.length + nm.length + data.length; }
  const size = cd.reduce((a, b) => a + b.length, 0); return new Blob([...parts, ...cd, new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...le(2, files.length), ...le(2, files.length), ...le(4, size), ...le(4, off), 0, 0])], { type: 'application/zip' });
}
