import { RangeReader, ascii } from './reader.js';
import { readId3v1, readId3v2 } from './id3.js';
import { readAdts, readMpeg } from './mpeg.js';
import { readMp4 } from './mp4.js';
import { readFlac, readOgg, readWav } from './other.js';

/**
 * Reads tags + duration touching only the byte ranges needed. Format is sniffed, the extension is not trusted.
 * @param {Blob} blob @param {{wantArt?:boolean|((bytes:number)=>boolean)}} [opts]  false skips cover bytes (pictureSize is still reported)
 * @returns {Promise<{title?,artist?,album?,albumArtist?,year?,track?,disc?,genre?,bpm?,duration?,kbps?,sampleRate?,format:string,picture?:{mime:string,data:Uint8Array},pictureSize?:number,drm?:boolean,bytesRead:number,reads:number}>}
 */
export async function readTags(blob, { wantArt = true } = {}) {
  const rd = new RangeReader(blob); let out = null, format = 'unknown';
  const h = await rd.at(0, 16), sig = ascii(h, 0, 4), t48 = ascii(h, 4, 4);
  if (t48 === 'ftyp' || t48 === 'moov' || t48 === 'mdat' || t48 === 'wide' || t48 === 'free') { format = 'mp4'; out = await readMp4(rd, { wantArt }); }
  else if (sig === 'fLaC') { format = 'flac'; out = await readFlac(rd, 0, { wantArt }); }
  else if (sig === 'OggS') { out = await readOgg(rd, { wantArt }); format = out?.codec === 'opus' ? 'opus' : 'ogg'; }
  else if (sig === 'RIFF' && ascii(h, 8, 4) === 'WAVE') { format = 'wav'; out = await readWav(rd); }
  else if (h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3) format = 'webm';
  else {
    let start = 0; out = {};
    for (let i = 0; i < 3; i++) { const v2 = await readId3v2(rd, { base: start, wantArt: out.picture ? false : wantArt }); if (!v2) break; for (const k in v2) out[k] ??= v2[k]; start = v2.tagEnd; } // some rippers stack two tags
    delete out.tagEnd; delete out.version;
    const s = await rd.at(start, 4);
    if (ascii(s, 0, 4) === 'fLaC') { format = 'flac'; out = { ...out, ...await readFlac(rd, start, { wantArt }) }; }
    else {
      let end = rd.size; if (!out.title || !out.artist) { const v1 = await readId3v1(rd); if (v1) { end -= 128; for (const k in v1) if (v1[k]) out[k] ??= v1[k]; } }
      const adts = s[0] === 0xff && (s[1] & 0xf6) === 0xf0, m = adts ? await readAdts(rd, start) : await readMpeg(rd, start, end);
      if (m) { format = adts ? 'aac' : 'mp3'; Object.assign(out, m); } else if (out.lengthMs) out.duration = parseInt(out.lengthMs, 10) / 1000 || undefined;
      delete out.lengthMs;
    }
  }
  return { ...(out || {}), format, bytesRead: rd.bytesRead, reads: rd.reads };
}
