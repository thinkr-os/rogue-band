import { ascii, u32 } from './reader.js';
const BR = { // kbit/s, [version class][layer] : index 0..15
  '1,1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448], '1,2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384], '1,3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2,1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256], '2,2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], '2,3': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
};
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
export function parseFrameHeader(b, o) {
  if (o + 4 > b.length || b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) return null;
  const v = (b[o + 1] >> 3) & 3, layer = 4 - ((b[o + 1] >> 1) & 3); if (v === 1 || layer === 4) return null;
  const bi = b[o + 2] >> 4, si = (b[o + 2] >> 2) & 3; if (bi === 0 || bi === 15 || si === 3) return null;
  const cls = v === 3 ? 1 : 2, kbps = BR[cls + ',' + layer][bi], sampleRate = SR[v][si], pad = (b[o + 2] >> 1) & 1, mono = (b[o + 3] >> 6) === 3;
  const spf = layer === 1 ? 384 : layer === 3 && cls === 2 ? 576 : 1152;
  const size = layer === 1 ? (Math.floor(12000 * kbps / sampleRate) + pad) * 4 : Math.floor(spf / 8 * 1000 * kbps / sampleRate) + pad;
  return { v, layer, kbps, sampleRate, mono, spf, size };
}
/** First offset where two consecutive frame headers agree (a lone sync word is often noise or art data). */
export function findFrame(b, from = 0) {
  for (let i = from; i + 4 < b.length; i++) { if (b[i] !== 0xff) continue; const h = parseFrameHeader(b, i); if (!h) continue; const n = i + h.size; if (n + 4 > b.length) return { at: i, h, sure: false }; const h2 = parseFrameHeader(b, n); if (h2 && h2.sampleRate === h.sampleRate && h2.layer === h.layer && h2.v === h.v) return { at: i, h, sure: true }; }
  return null;
}
const avgKbps = (b, at) => { let n = 0, sum = 0, vary = false, first = 0; for (let o = at; ;) { const h = parseFrameHeader(b, o); if (!h) break; first ||= h.kbps; vary ||= h.kbps !== first; sum += h.kbps; n++; o += h.size; } return { n, kbps: n ? sum / n : 0, vary }; };

/** Duration from Xing/Info, VBRI, or frame walking. `start` = end of the ID3v2 tag, `end` = start of trailing tags. */
export async function readMpeg(rd, start = 0, end = rd.size) {
  let b = await rd.at(start, 16384), f = findFrame(b);
  if (!f) { b = await rd.at(start + 16380, 131072); f = findFrame(b); if (!f) return null; start += 16380; } // padding or a lying tag size
  const { h } = f, p = f.at, base = { sampleRate: h.sampleRate, channels: h.mono ? 1 : 2 };
  const side = h.v === 3 ? (h.mono ? 17 : 32) : (h.mono ? 9 : 17), x = p + 4 + side, tag = ascii(b, x, 4);
  const audioBytes = Math.max(0, end - (start + p));
  if (tag === 'Xing' || tag === 'Info') {
    const fl = u32(b, x + 4); let q = x + 8, frames = 0, bytes = 0;
    if (fl & 1) { frames = u32(b, q); q += 4; } if (fl & 2) { bytes = u32(b, q); q += 4; } if (fl & 4) q += 100; if (fl & 8) q += 4;
    if (frames > 1) {
      let samples = frames * h.spf; const lame = ascii(b, q, 4); if (/^(LAME|Lavc|Lavf|GOGO)/.test(lame) && b.length > q + 24) { const d = (b[q + 21] << 4) | (b[q + 22] >> 4), pd = ((b[q + 22] & 15) << 8) | b[q + 23]; if (d + pd < samples) samples -= d + pd; }
      const duration = samples / h.sampleRate; return { ...base, duration, kbps: Math.round((bytes || audioBytes) * 8 / duration / 1000), vbr: tag === 'Xing', how: tag.toLowerCase() };
    }
  }
  if (ascii(b, p + 36, 4) === 'VBRI') { const bytes = u32(b, p + 46), frames = u32(b, p + 50); if (frames > 1) { const duration = frames * h.spf / h.sampleRate; return { ...base, duration, kbps: Math.round(bytes * 8 / duration / 1000), vbr: true, how: 'vbri' }; } }
  let a = avgKbps(b, p);
  if (a.vary && audioBytes > 65536) { // headerless VBR: sample two more places instead of reading the file
    let sum = a.kbps, n = 1; for (const k of [.35, .7]) { const c = await rd.at(start + Math.floor(audioBytes * k), 16384), g = findFrame(c); if (g?.sure) { const m = avgKbps(c, g.at); if (m.n > 4) { sum += m.kbps; n++; } } } a = { kbps: sum / n, vary: true };
  }
  const kbps = a.kbps || h.kbps; return { ...base, duration: audioBytes * 8 / (kbps * 1000), kbps: Math.round(kbps), vbr: !!a.vary, how: a.vary ? 'vbr-estimate' : 'cbr' };
}
/** Raw AAC in ADTS frames: average a few hundred frames. */
export async function readAdts(rd, start = 0) {
  const b = await rd.at(start, 65536), rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]; let o = 0, n = 0, sr = 0;
  while (o + 7 < b.length && !(b[o] === 0xff && (b[o + 1] & 0xf6) === 0xf0)) o++;
  const first = o; while (o + 7 < b.length && b[o] === 0xff && (b[o + 1] & 0xf6) === 0xf0) { sr = rates[(b[o + 2] >> 2) & 15]; const len = ((b[o + 3] & 3) << 11) | (b[o + 4] << 3) | (b[o + 5] >> 5); if (len < 7) break; o += len; n++; }
  if (!n || !sr) return null; const bytesPer = (o - first) / n; return { sampleRate: sr, duration: (rd.size - start - first) / bytesPer * 1024 / sr, kbps: Math.round(bytesPer * 8 * sr / 1024 / 1000), how: 'adts' };
}
