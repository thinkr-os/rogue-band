import { ascii, decodeLatin, u16, u32, u64 } from './reader.js';
import { genreName, want } from './id3.js';
const utf8 = new TextDecoder();
const TEXT = { '\u00a9nam': 'title', '\u00a9ART': 'artist', '\u00a9alb': 'album', '\u00a9day': 'year', '\u00a9gen': 'genre', aART: 'albumArtist' };

async function* atoms(rd, pos, end) {
  let guard = 0;
  while (pos + 8 <= end && guard++ < 4000) {
    const h = await rd.at(pos, 16); if (h.length < 8) return;
    let size = u32(h, 0), head = 8; const type = ascii(h, 4, 4);
    if (size === 1) { if (h.length < 16) return; size = u64(h, 8); head = 16; } else if (size === 0) size = end - pos;
    if (size < head) return;
    yield { type, start: pos + head, end: Math.min(end, pos + size) }; pos += size;
  }
}
/** Walks only the headers it needs: moov may sit after a huge mdat, and stbl tables are never read. */
export async function readMp4(rd, { wantArt = true, maxArt = 16 << 20 } = {}) {
  const out = {}; let moov = null;
  for await (const a of atoms(rd, 0, rd.size)) if (a.type === 'moov') { moov = a; break; }
  if (!moov) return null;
  const ilst = async (a) => {
    for await (const it of atoms(rd, a.start, a.end)) {
      if (it.type === 'covr') { if (out.pictureSize === undefined) out.pictureSize = it.end - it.start; if (!want(wantArt, it.end - it.start) || it.end - it.start > maxArt || out.picture) continue; for await (const d of atoms(rd, it.start, it.end)) if (d.type === 'data') { const b = await rd.at(d.start, d.end - d.start, { exact: true }); const img = b.slice(8); if (img.length > 64) out.picture = { mime: img[0] === 0x89 ? 'image/png' : 'image/jpeg', data: img }; break; } continue; }
      const key = TEXT[it.type], num = it.type === 'trkn' || it.type === 'disk' || it.type === 'tmpo' || it.type === 'gnre', free = it.type === '----';
      if (!key && !num && !free) continue; if (it.end - it.start > 65536) continue;
      let name = ''; for await (const d of atoms(rd, it.start, it.end)) {
        if (d.type === 'name') { name = decodeLatin((await rd.at(d.start, d.end - d.start)).subarray(4)).toLowerCase(); continue; } if (d.type !== 'data') continue;
        const v = (await rd.at(d.start, d.end - d.start)).subarray(8); if (!v.length) continue;
        if (free) { if (/^(bpm|tempo)$/.test(name)) out.bpm ??= parseFloat(utf8.decode(v)) || undefined; continue; }
        if (key) out[key] ??= utf8.decode(v).trim(); else if (it.type === 'trkn') out.track = u16(v, 2) || undefined; else if (it.type === 'disk') out.disc = u16(v, 2) || undefined; else if (it.type === 'tmpo') { const t = v.length > 1 ? u16(v, 0) : v[0]; if (t > 30 && t < 400) out.bpm = t; } else out.genre ??= genreName(String(u16(v, 0) - 1)); break;
      }
    }
  };
  const meta = async (a) => { // 'meta' is a full box (4 bytes version/flags) in iTunes files but a plain box in QuickTime ones
    const p = await rd.at(a.start, 8), s = a.start + (ascii(p, 4, 4) === 'hdlr' ? 0 : 4);
    for await (const c of atoms(rd, s, a.end)) if (c.type === 'ilst') await ilst(c);
  };
  for await (const a of atoms(rd, moov.start, moov.end)) {
    if (a.type === 'mvhd') { const b = await rd.at(a.start, 32), v1 = b[0] === 1, ts = u32(b, v1 ? 20 : 12), d = v1 ? u64(b, 24) : u32(b, 16); if (ts && d && d !== 0xffffffff) out.duration = d / ts; }
    else if (a.type === 'udta') { for await (const c of atoms(rd, a.start, a.end)) if (c.type === 'meta') await meta(c); }
    else if (a.type === 'meta') await meta(a);
    else if (a.type === 'trak' && !out.codec) { const c = await findCodec(rd, a); if (c) Object.assign(out, c); }
  }
  if (typeof out.year === 'string') { const y = /\b(1[89]\d\d|20\d\d)\b/.exec(out.year); out.year = y ? +y[1] : undefined; }
  if (out.duration) out.kbps = Math.round(rd.size * 8 / out.duration / 1000);
  return out;
}
async function findCodec(rd, trak) {
  const dig = async (a, path) => { for await (const c of atoms(rd, a.start, a.end)) if (c.type === path[0]) return path.length > 1 ? dig(c, path.slice(1)) : c; return null; };
  const stsd = await dig(trak, ['mdia', 'minf', 'stbl', 'stsd']); if (!stsd) return null;
  const b = await rd.at(stsd.start, 44), codec = ascii(b, 12, 4); if (!/^(mp4a|alac|drms|ac-3|Opus|fLaC)$/.test(codec)) return null;
  return { codec, sampleRate: u16(b, 40), channels: u16(b, 32), drm: codec === 'drms' || undefined };
}
