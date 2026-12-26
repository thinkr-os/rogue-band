import { ascii, decodeLatin, u24, u32, u32le } from './reader.js';
import { want } from './id3.js';
const utf8 = new TextDecoder();
const num = (s) => { const n = parseInt(s, 10); return n > 0 ? n : undefined; };

function vorbisComments(b, o, out) {
  const n = u32le(b, o); o += 4 + n; let c = u32le(b, o); o += 4; if (c > 4096) return;
  const map = { title: 'title', artist: 'artist', album: 'album', albumartist: 'albumArtist', genre: 'genre' };
  while (c-- > 0 && o + 4 <= b.length) {
    const len = u32le(b, o); o += 4; if (len > b.length - o) break; const eq = b.indexOf(61, o); const k = ascii(b, o, eq - o).toLowerCase();
    if (k === 'metadata_block_picture' && !out.picture) { try { const s = atob(ascii(b, eq + 1, o + len - eq - 1)), p = Uint8Array.from(s, ch => ch.charCodeAt(0)); out.picture = flacPicture(p); } catch { } }
    else { const v = utf8.decode(b.subarray(eq + 1, o + len)).trim(); if (map[k]) out[map[k]] = out[map[k]] ? (k === 'artist' ? out[map[k]] + ', ' + v : out[map[k]]) : v; else if (k === 'date' || k === 'year') { const y = /\d{4}/.exec(v); if (y) out.year = +y[0]; } else if (k === 'tracknumber') out.track = num(v); else if (k === 'bpm' || k === 'tempo') out.bpm = parseFloat(v) || undefined; }
    o += len;
  }
}
function flacPicture(b) { let o = 4; const ml = u32(b, o); const mime = ascii(b, o + 4, ml); o += 4 + ml; o += 4 + u32(b, o) + 16; const n = u32(b, o); return n > 64 ? { mime: mime || 'image/jpeg', data: b.slice(o + 4, o + 4 + n) } : undefined; }

export async function readFlac(rd, start = 0, { wantArt = true } = {}) {
  const out = {}; let o = start + 4;
  for (let g = 0; g < 128; g++) {
    const h = await rd.at(o, 4); if (h.length < 4) break; const type = h[0] & 127, last = h[0] & 128, len = u24(h, 1); o += 4;
    if (type === 0) { const b = await rd.at(o, 34); out.sampleRate = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4); out.channels = ((b[12] >> 1) & 7) + 1; const total = (b[13] & 15) * 4294967296 + u32(b, 14); if (out.sampleRate) out.duration = total / out.sampleRate; }
    else if (type === 4 && len < 4 << 20) vorbisComments(await rd.at(o, len), 0, out);
    else if (type === 6) { out.pictureSize = len; if (len < 16 << 20 && !out.picture && want(wantArt, len)) out.picture = flacPicture(await rd.at(o, len, { exact: true })); }
    o += len; if (last) break;
  }
  if (out.duration) out.kbps = Math.round(rd.size * 8 / out.duration / 1000); return out;
}
/** Ogg Vorbis / Opus: comments from the second packet, duration from the last page's granule position. */
export async function readOgg(rd, { wantArt = true } = {}) {
  const out = {}, head = await rd.at(0, 65536); let pkt = [], packets = [], o = 0;
  while (o + 27 < head.length && ascii(head, o, 4) === 'OggS' && packets.length < 2) { const segs = head[o + 26]; let p = o + 27 + segs; for (let i = 0; i < segs; i++) { const l = head[o + 27 + i]; pkt.push(head.subarray(p, p + l)); p += l; if (l < 255) { packets.push(pkt); pkt = []; } } o = p; }
  if (packets.length < 2 && pkt.length) packets.push(pkt); // comment packet longer than we read (embedded art): parse what is there
  const join = (a) => { const n = a.reduce((s, x) => s + x.length, 0), r = new Uint8Array(n); let q = 0; for (const x of a) { r.set(x, q); q += x.length; } return r; };
  if (!packets[0]) return null; const id = join(packets[0]); let pre = 0;
  if (ascii(id, 1, 6) === 'vorbis') { out.codec = 'vorbis'; out.channels = id[11]; out.sampleRate = u32le(id, 12); } else if (ascii(id, 0, 8) === 'OpusHead') { out.codec = 'opus'; out.channels = id[9]; pre = id[10] | (id[11] << 8); out.sampleRate = 48000; } else return null;
  if (packets[1]) { const c = join(packets[1]), at = out.codec === 'opus' ? 8 : 7; try { vorbisComments(c, at, out); } catch { } } if (!wantArt) delete out.picture;
  const tail = await rd.at(Math.max(0, rd.size - 65536), 65536);
  for (let i = tail.length - 27; i >= 0; i--) if (tail[i] === 79 && tail[i + 1] === 103 && tail[i + 2] === 103 && tail[i + 3] === 83) { const g = u32le(tail, i + 6) + u32le(tail, i + 10) * 4294967296; if (g > 0 && g < 2 ** 52) { out.duration = Math.max(0, g - pre) / out.sampleRate; break; } }
  if (out.duration) out.kbps = Math.round(rd.size * 8 / out.duration / 1000); return out;
}
export async function readWav(rd) {
  const out = {}; let o = 12, rate = 0;
  for (let g = 0; g < 64 && o + 8 <= rd.size; g++) {
    const h = await rd.at(o, 8); if (h.length < 8) break; const id = ascii(h, 0, 4), len = u32le(h, 4); o += 8;
    if (id === 'fmt ') { const b = await rd.at(o, 16); out.channels = b[2] | (b[3] << 8); out.sampleRate = u32le(b, 4); rate = u32le(b, 8); }
    else if (id === 'data' && rate) { out.duration = Math.min(len, rd.size - o) / rate; out.kbps = Math.round(rate * 8 / 1000); }
    else if (id === 'LIST' && len < 65536) { const b = await rd.at(o, len); if (ascii(b, 0, 4) === 'INFO') { const m = { INAM: 'title', IART: 'artist', IPRD: 'album' }; for (let p = 4; p + 8 <= b.length;) { const k = ascii(b, p, 4), n = u32le(b, p + 4); if (m[k]) out[m[k]] = decodeLatin(b.subarray(p + 8, p + 8 + n)).replace(/\0+$/, '').trim(); p += 8 + n + (n & 1); } } }
    o += len + (len & 1);
  }
  return out;
}
