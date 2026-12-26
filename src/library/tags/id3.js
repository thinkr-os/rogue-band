import { ascii, decodeLatin, decodeText, u24, u32 } from './reader.js';

const V1_GENRES = 'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,AlternRock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native American,Cabaret,New Wave,Psychadelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock'.split(',');
export const genreName = (g) => { if (!g) return ''; const m = /^\(?(\d{1,3})\)?(.*)$/.exec(g.trim()); if (!m) return g.trim(); return m[2].trim() || V1_GENRES[+m[1]] || ''; };

export const want = (w, size) => typeof w === 'function' ? w(size) : !!w;
const synchsafe = (b, o) => ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127);
function deunsync(b) { let n = 0; const o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) { o[n++] = b[i]; if (b[i] === 0xff && b[i + 1] === 0) i++; } return o.subarray(0, n); }

const TEXT = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album', TYER: 'year', TYE: 'year', TDRC: 'year', TDRL: 'year', TDOR: 'yearOrig', TRCK: 'track', TRK: 'track', TPOS: 'disc', TPA: 'disc', TBPM: 'bpm', TBP: 'bpm', TCON: 'genre', TCO: 'genre', TPE2: 'albumArtist', TP2: 'albumArtist', TLEN: 'lengthMs', TLE: 'lengthMs', TKEY: 'key', TKE: 'key' };

/** Splits on the encoding's NUL terminator; returns [head, rest]. */
function cutString(b, enc) {
  if (enc === 1 || enc === 2) { for (let i = 0; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return [b.subarray(0, i), b.subarray(i + 2)]; return [b, b.subarray(b.length)]; }
  const i = b.indexOf(0); return i < 0 ? [b, b.subarray(b.length)] : [b.subarray(0, i), b.subarray(i + 1)];
}
function parsePicture(d, v22) {
  const enc = d[0]; let mime, p;
  if (v22) { const f = ascii(d, 1, 3).toUpperCase(); mime = f === 'PNG' ? 'image/png' : 'image/jpeg'; p = 4; }
  else { const z = d.indexOf(0, 1); if (z < 0) return null; mime = ascii(d, 1, z - 1).toLowerCase(); p = z + 1; }
  if (mime === '-->') return null;
  const type = d[p++]; const [, img] = cutString(d.subarray(p), enc);
  if (img.length < 64) return null;
  if (!mime.includes('/')) mime = 'image/' + (mime || 'jpeg').replace('jpg', 'jpeg');
  if (img[0] === 0xff && img[1] === 0xd8) mime = 'image/jpeg'; else if (img[0] === 0x89 && img[1] === 0x50) mime = 'image/png';
  return { type, mime, data: img };
}

/**
 * Reads an ID3v2 tag at `base`. Frames are walked with range reads, so a 5 MB cover is skipped (not read) unless wanted.
 * @returns {Promise<null|{tagEnd:number, version:number, title?, artist?, album?, year?, track?, bpm?, picture?:{mime,data}, pictureSize?:number}>}
 */
export async function readId3v2(rd, { base = 0, wantArt = true, maxArt = 16 << 20 } = {}) {
  const h = await rd.at(base, 10);
  if (h.length < 10 || h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33 || h[3] === 0xff) return null;
  const ver = h[3], flags = h[5], size = synchsafe(h, 6), out = { version: ver, tagEnd: base + 10 + size + (flags & 0x10 ? 10 : 0) };
  if (ver < 2 || ver > 4) return out;
  const unsyncAll = !!(flags & 0x80), v22 = ver === 2, headLen = v22 ? 6 : 10, end = Math.min(rd.size, base + 10 + size);
  let get, pos, stop;
  if (unsyncAll && ver < 4) { // frame sizes are only valid after removing the 00 stuffing of the whole tag
    const whole = deunsync(await rd.at(base + 10, Math.min(size, maxArt), { exact: true }));
    get = async (o, n) => whole.subarray(o, o + n); pos = 0; stop = whole.length;
  } else { get = (o, n, opt) => rd.at(o, n, opt); pos = base + 10; stop = end; }
  if (flags & 0x40 && !v22) { const e = await get(pos, 4); pos += ver === 4 ? synchsafe(e, 0) : u32(e, 0) + 4; }
  let pic = null, guard = 0;
  while (pos + headLen <= stop && guard++ < 400) {
    const f = await get(pos, headLen); if (f.length < headLen || f[0] === 0) break;
    const id = ascii(f, 0, v22 ? 3 : 4); if (!/^[A-Z0-9 ]+$/.test(id)) break;
    let len, ff = 0;
    if (v22) len = u24(f, 3);
    else {
      len = ver === 4 ? synchsafe(f, 4) : u32(f, 4); ff = f[9];
      if (ver === 4) { // iTunes wrote plain sizes into v2.4 tags: pick whichever reading lands on a frame header
        const plain = u32(f, 4);
        if (plain !== len) { const ok = async (L) => { if (pos + headLen + L > stop) return false; if (pos + headLen + L === stop) return true; const n = await get(pos + headLen + L, 4); return n[0] === 0 || /^[A-Z0-9]{4}$/.test(ascii(n, 0, 4)); }; if ((plain & 0x80808080) !== 0 ? pos + headLen + plain <= stop : !(await ok(len)) && await ok(plain)) len = plain; }
      }
    }
    const body = pos + headLen; pos = body + len;
    if (len <= 0) continue; if (body + len > stop + 1) len = stop - body;
    const isPic = id === 'APIC' || id === 'PIC', key = TEXT[id], isTxxx = id === 'TXXX' || id === 'TXX';
    if (!key && !isPic && !isTxxx) continue;
    if (isPic) { out.pictureSize = len; if (!want(wantArt, len) || len > maxArt || (pic && pic.type === 3)) continue; }
    else if (len > 65536) continue;
    let d = await get(body, len, { exact: len > 65536 });
    if (ver === 4) { if (ff & 1) d = d.subarray(4); if (ff & 2 || unsyncAll) d = deunsync(d); if (ff & 12) continue; } // compressed or encrypted frames: skip
    else if (ver === 3) { if (ff & 0xc0) continue; if (ff & 0x20) d = d.subarray(1); }
    if (isPic) { const p = parsePicture(d, v22); if (p && (!pic || p.type === 3)) pic = p; continue; }
    if (isTxxx) { const [k, v] = cutString(d.subarray(1), d[0]); const name = decodeText(k, d[0]).toLowerCase(); if (/^(bpm|tempo|fbpm)$/.test(name) && !out.bpm) out.bpm = decodeText(v, d[0]); continue; }
    // v2.4 separates multiple values with NUL
    const txt = decodeText(d.subarray(1), d[0]).split('\0').map(s => s.trim()).filter(Boolean); if (!txt.length) continue;
    if (out[key] === undefined || key === 'year' && id === 'TDRC') out[key] = key === 'artist' ? txt.join(', ') : txt[0];
  }
  if (pic) out.picture = { mime: pic.mime, data: pic.data.slice() };
  if (out.genre) out.genre = genreName(out.genre);
  if (out.year) { const y = /\b(1[89]\d\d|20\d\d)\b/.exec(out.year); out.year = y ? +y[1] : undefined; }
  if (out.track) { const t = parseInt(out.track, 10); out.track = t > 0 ? t : undefined; }
  if (out.disc) { const t = parseInt(out.disc, 10); out.disc = t > 0 ? t : undefined; }
  if (out.bpm) { const t = parseFloat(String(out.bpm).replace(',', '.')); out.bpm = t > 30 && t < 400 ? t : undefined; }
  return out;
}

/** ID3v1/1.1 from the last 128 bytes, or null. */
export async function readId3v1(rd) {
  if (rd.size < 128) return null; const b = await rd.at(rd.size - 128, 128);
  if (b.length < 128 || b[0] !== 0x54 || b[1] !== 0x41 || b[2] !== 0x47) return null;
  const s = (o, n) => { let d = b.subarray(o, o + n); const z = d.indexOf(0); if (z >= 0) d = d.subarray(0, z); return decodeLatin(d).trim(); };
  const y = parseInt(s(93, 4), 10);
  return { title: s(3, 30), artist: s(33, 30), album: s(63, 30), year: y > 1800 ? y : undefined, track: b[125] === 0 && b[126] ? b[126] : undefined, genre: V1_GENRES[b[127]] || '' };
}
