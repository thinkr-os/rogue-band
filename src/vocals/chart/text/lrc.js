import { RangeReader, ascii, decodeLatin, decodeText, u32, u32le } from '../../../library/tags/reader.js';
/**
 * Words that come with the song. Everything becomes the same shape:
 * @typedef {{t:number, end?:number, text:string, back?:boolean}} TimedWord   seconds. A word without a leading space in the source joins the one before (join:true)
 * @typedef {{t:number, end?:number, text:string, words?:(TimedWord & {join?:boolean})[], back?:boolean}} LyricLine
 * @typedef {{lines:LyricLine[], timed:'words'|'lines'|'none', lang?:string}} Lyrics
 */
const STAMP = '(\\d{1,3}):(\\d{1,2})(?:[.:](\\d{1,3}))?(?:[.:](\\d{1,3}))?', LINE = new RegExp(`^\\s*\\[${STAMP}\\]`), INNER = new RegExp(`[<\\[]${STAMP}[>\\]]`, 'g'), CREDIT = /^\s*(作词|作曲|编曲|制作人|lyrics?\s*(by|:)|composed by|written by|music by|produced by|by:|transcribed|synced by|subtitles? by|www\.|https?:)/i;
/** mm:ss.xx, mm:ss:xx, mm:ss.xxx, and hh:mm:ss.xx when a fourth number is there. */
function seconds(a, b, c, d) { if (d !== undefined) return +a * 3600 + +b * 60 + +c + +('0.' + d); return +a * 60 + +b + (c === undefined ? 0 : +c / 10 ** c.length); }

/** @param {string} text an .lrc file: plain, several stamps per line, word stamps in <> or [] (enhanced LRC), [offset:±ms] @returns {Lyrics} */
export function parseLrc(text) {
  const lines = []; let offset = 0, lang; if (!text) return { lines, timed: 'none' };
  for (const raw of String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const tag = /^\s*\[\s*([a-z_#]+)\s*:\s*(.*?)\s*\]\s*$/i.exec(raw); if (tag && !LINE.test(raw)) { const k = tag[1].toLowerCase(); if (k === 'offset') offset = (parseFloat(tag[2]) || 0) / 1000; else if (k === 'la' || k === 'lang' || k === 'language') lang = tag[2].slice(0, 2).toLowerCase(); continue; }
    let rest = raw, m; const at = []; while ((m = LINE.exec(rest))) { at.push(seconds(m[1], m[2], m[3], m[4])); rest = rest.slice(m[0].length); } if (!at.length) continue;
    const body = rest.replace(/^\s*[FMD]:\s*/, ''); if (CREDIT.test(body)) continue; const words = inner(body, at[0]), plain = body.replace(INNER, ' ').replace(/\s+/g, ' ').trim();
    for (const t of at) lines.push({ t, text: plain, words: words && words.map(w => ({ ...w, t: w.t + t - at[0], ...(w.end !== undefined && { end: w.end + t - at[0] }) })) });
  }
  return finish(lines, offset, lang);
}
/** Word stamps inside a line. A stamp starts the word after it; a last stamp with nothing after it ends the word before. */
function inner(body, t0) {
  INNER.lastIndex = 0; if (!INNER.test(body)) return null; INNER.lastIndex = 0; const out = []; let m, at = t0, from = 0; const add = (s) => { const g = s.split(/(\s+)/).filter(Boolean), k = g.filter(x => x.trim()); if (!k.length) { if (out.length && out.at(-1).end === undefined) out.at(-1).end = at; return; } let lead = /^\s/.test(s) || !out.length || out.at(-1).space; k.forEach((w, i) => out.push({ t: at, text: w, join: !(i || lead), i, n: k.length })); out.at(-1).space = /\s$/.test(s); };
  while ((m = INNER.exec(body))) { const s = body.slice(from, m.index); if (s.trim()) add(s); at = seconds(m[1], m[2], m[3], m[4]); from = INNER.lastIndex; } const tail = body.slice(from); if (tail.trim()) add(tail); else if (out.length) out.at(-1).end = at;
  for (let i = 0; i < out.length; i++) if (out[i].i) { let j = i; while (j < out.length && out[j].i) j++; const a = out[i].t, z = out[j]?.t ?? a + .35 * out[i].n; for (let k = i; k < j; k++) out[k].t = a + (z - a) * out[k].i / out[k].n; i = j - 1; } // several words behind one stamp share its time
  for (const w of out) { delete w.space; delete w.i; delete w.n; if (!w.join) delete w.join; } return out.length ? out : null;
}
function finish(lines, offset, lang) {
  lines.sort((a, b) => a.t - b.t); const out = []; for (let i = 0; i < lines.length; i++) { const l = lines[i], shift = (x) => Math.max(0, x - offset); if (!l.text && !l.words) { if (out.length && out.at(-1).end === undefined) out.at(-1).end = shift(l.t); continue; } const q = { t: shift(l.t), text: l.text }; if (l.words) q.words = l.words.map(w => ({ ...w, t: shift(w.t), ...(w.end !== undefined && { end: shift(w.end) }) })); if (/^\(.*\)$/.test(l.text)) q.back = true; out.push(q); }
  for (let i = 0; i + 1 < out.length; i++) if (out[i].end === undefined || out[i].end > out[i + 1].t) out[i].end = out[i + 1].t; const w = out.filter(l => l.words?.length).length; return { lines: out, timed: !out.length ? 'none' : w > out.length * .5 ? 'words' : 'lines', ...(lang && { lang }) };
}

const cut = (b, enc) => { if (enc === 1 || enc === 2) { for (let i = 0; i + 1 < b.length; i += 2) if (!b[i] && !b[i + 1]) return [b.subarray(0, i), b.subarray(i + 2)]; return [b, b.subarray(b.length)]; } const i = b.indexOf(0); return i < 0 ? [b, b.subarray(b.length)] : [b.subarray(0, i), b.subarray(i + 1)]; };
/**
 * ID3v2 SYLT frame body (or an array of them: the best one wins). Text pieces may be lines, words or syllables; a new line in front of a piece starts a line.
 * @param {Uint8Array|Uint8Array[]} data @param {{frameSeconds?:number}} [o] length of an MPEG frame, needed only for tags that count frames @returns {Lyrics}
 */
export function parseSylt(data, { frameSeconds = 1152 / 44100 } = {}) {
  if (Array.isArray(data)) return data.map(d => parseSylt(d, { frameSeconds })).sort((a, b) => count(b) - count(a))[0] || { lines: [], timed: 'none' };
  if (!(data?.length > 8)) return { lines: [], timed: 'none' }; const enc = data[0], lang = ascii(data, 1, 3).toLowerCase(), unit = data[4] === 1 ? frameSeconds : .001, type = data[5]; if (type > 2) return { lines: [], timed: 'none' }; // chords, events, trivia
  let rest = cut(data.subarray(6), enc)[1]; const raw = []; while (rest.length > 4) { const [s, r] = cut(rest, enc); if (r.length < 4) break; raw.push({ t: u32(r, 0) * unit, text: decodeText(s, enc).replace(/\uFEFF/g, '') }); rest = r.subarray(4); }
  if (!raw.length) return { lines: [], timed: 'none' }; const nl = raw.filter(p => /^[\r\n]/.test(p.text) || /[\r\n]$/.test(p.text)).length, wordy = raw.filter(p => /\S\s+\S/.test(p.text.trim())).length > raw.length * .5, lines = []; const code = lang2(lang);
  if (wordy) for (const p of raw) lines.push({ t: p.t, text: p.text.replace(/\s+/g, ' ').trim() });
  else {
    let cur = null, brk = true, prev = null; for (const p of raw) {
      const s = p.text.replace(/[\r\n]+/g, ' '), pause = prev && p.t - prev.t > (nl ? 1e9 : 1.4), start = brk || pause || /^[\r\n]/.test(p.text); brk = /[\r\n]$/.test(p.text); if (!s.trim()) { if (cur?.words.length) cur.words.at(-1).end = p.t; prev = p; continue; }
      if (start || !cur) lines.push(cur = { t: p.t, words: [], text: '' }); const join = cur.words.length > 0 && !/^\s/.test(s) && !/\s$/.test(prev?.text || ''); cur.words.push({ t: p.t, text: s.trim(), ...(join && { join: true }) }); prev = p;
    }
    const spaces = raw.some(p => /^\s|\s$/.test(p.text.replace(/[\r\n]/g, ''))); for (const l of lines) { if (!spaces) for (const w of l.words) delete w.join; l.text = l.words.reduce((s, w) => s + (w.join || !s ? '' : ' ') + w.text, ''); } // taggers that write bare words
  }
  return finish(lines, 0, code);
}
const count = (l) => l.lines.reduce((s, x) => s + (x.words?.length || 1), 0) + (l.timed === 'words' ? 1e4 : 0);
const L3 = { eng: 'en', deu: 'de', ger: 'de', fra: 'fr', fre: 'fr', spa: 'es', ita: 'it', por: 'pt', nld: 'nl', dut: 'nl', swe: 'sv', dan: 'da', nor: 'no', pol: 'pl', jpn: 'ja', kor: 'ko', zho: 'zh', chi: 'zh', rus: 'ru' }; const lang2 = (s) => L3[s] || undefined;

/** Lyrics without times (USLT and friends, pasted text): one line per line, headings and site junk removed, "(x2)" sung twice. @returns {Lyrics} */
export function parsePlain(text, lang) {
  const s = String(text || '').replace(/^\uFEFF/, ''); if (LINE.test(s) || /\n\s*\[\d{1,3}:\d\d/.test(s)) return parseLrc(s); const lines = [];
  for (let l of s.split(/\r\n|\r|\n/)) {
    l = l.replace(/[\u2018\u2019\u00b4`]/g, "'").replace(/\s+/g, ' ').trim(); if (!l || CREDIT.test(l)) continue; if (/^[\[{<].*[\]}>]:?$/.test(l) || /^\W*(verse|chorus|hook|bridge|intro|outro|refrain|pre-?chorus|interlude|instrumental|strophe)\b[\s\d:.()x-]*$/i.test(l) || /^\W*$/.test(l) || /^\d*embed$/i.test(l)) continue; // headings, not words
    l = l.replace(/[\[{][^\]}]*[\]}]/g, ' ').trim(); let n = 1; const m = /\s*[(\[]?\s*(?:x\s*(\d)|(\d)\s*x)\s*[)\]]?\s*$/i.exec(l); if (m && l.length > m[0].length) { n = Math.min(8, +(m[1] || m[2])); l = l.slice(0, m.index).trim(); } if (!l) continue; for (let k = 0; k < n; k++) lines.push({ t: 0, text: l, ...(/^\(.*\)$/.test(l) && { back: true }) });
  } return { lines, timed: 'none', ...(lang && { lang }) };
}

/**
 * Reads only the lyric fields of a music file, touching only the bytes needed (covers are skipped).
 * @param {Blob} blob mp3, m4a, flac, ogg, opus @returns {Promise<{synced?:Lyrics, plain?:Lyrics}>} hand it to addVocals as `tags`
 */
export async function readLyrics(blob) {
  const rd = new RangeReader(blob), found = { sylt: [], text: [] }, h = await rd.at(0, 16), t48 = ascii(h, 4, 4); try {
    if (/^(ftyp|moov|mdat|wide|free)$/.test(t48)) await fromMp4(rd, found); else { let at = 0; for (let i = 0; i < 3; i++) { const e = await fromId3(rd, at, found); if (!e) break; at = e; } const s = ascii(await rd.at(at, 4), 0, 4); if (s === 'fLaC') await fromFlac(rd, at, found); else if (s === 'OggS') await fromOgg(rd, found); else await fromTail(rd, found); }
  } catch (e) { console.warn('lyrics tag unreadable', e); }
  const out = {}, sy = found.sylt.length ? parseSylt(found.sylt, { frameSeconds: found.frameSeconds }) : null; if (sy?.lines.length) out.synced = sy;
  for (const { text, lang } of found.text.sort((a, b) => b.text.length - a.text.length)) { const l = parsePlain(text, lang); if (!l.lines.length) continue; if (l.timed !== 'none') { if (!out.synced || (l.timed === 'words' && out.synced.timed !== 'words')) out.synced = l; } else out.plain ??= l; } return out;
}
const syncsafe = (b, o) => ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127), unstuff = (b) => { const o = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { o[n++] = b[i]; if (b[i] === 255 && b[i + 1] === 0) i++; } return o.subarray(0, n); };
async function fromId3(rd, base, found) {
  const h = await rd.at(base, 10); if (h.length < 10 || ascii(h, 0, 3) !== 'ID3') return 0; const v = h[3], all = !!(h[5] & 128), size = syncsafe(h, 6), next = base + 10 + size + (h[5] & 16 ? 10 : 0), head = v === 2 ? 6 : 10; if (v < 2 || v > 4) return next;
  const whole = all && v < 4 ? unstuff(await rd.at(base + 10, Math.min(size, 24 << 20), { exact: true })) : null, get = whole ? async (o, n) => whole.subarray(o, o + n) : (o, n, x) => rd.at(base + 10 + o, n, x), stop = whole ? whole.length : Math.min(size, rd.size - base - 10); let p = 0; if (h[5] & 64 && v > 2) { const e = await get(0, 4); p = v === 4 ? syncsafe(e, 0) : u32(e, 0) + 4; }
  for (let g = 0; g < 500 && p + head <= stop; g++) {
    const f = await get(p, head); if (f.length < head || !f[0]) break; const id = ascii(f, 0, v === 2 ? 3 : 4); if (!/^[A-Z0-9 ]+$/.test(id)) break; let len = v === 2 ? (f[3] << 16) | (f[4] << 8) | f[5] : v === 4 ? syncsafe(f, 4) : u32(f, 4); const flag = v === 2 ? 0 : f[9];
    if (v === 4 && u32(f, 4) !== len) { const n = await get(p + head + len, 4); if (!(p + head + len >= stop || n[0] === 0 || /^[A-Z0-9]{4}$/.test(ascii(n, 0, 4)))) len = u32(f, 4); } // iTunes wrote plain sizes into v2.4
    if (/^(USLT|ULT|SYLT|SLT|TXXX|TXX)$/.test(id) && len > 1 && len < 4 << 20) {
      let d = (await get(p + head, Math.min(len, stop - p - head), { exact: true })).slice(); if (v === 4) { if (flag & 1) d = d.subarray(4); if (flag & 2) d = unstuff(d); } if ((v === 4 && flag & 12) || (v === 3 && flag & 192)) d = null; // packed or encrypted
      if (d && /^S/.test(id)) found.sylt.push(d); else if (d && /^U/.test(id)) { const [, body] = cut(d.subarray(4), d[0]); found.text.push({ text: decodeText(body, d[0]).replace(/\0+$/, ''), lang: lang2(ascii(d, 1, 3).toLowerCase()) }); } else if (d) { const [k, body] = cut(d.subarray(1), d[0]); if (/lyric/i.test(decodeText(k, d[0]))) found.text.push({ text: decodeText(body, d[0]).replace(/\0+$/, '') }); }
    } p += head + len;
  } return next;
}
async function fromMp4(rd, found) {
  const atoms = async (s, e) => { const o = []; for (let g = 0; s + 8 <= e && g < 2000; g++) { const h = await rd.at(s, 16); if (h.length < 8) break; let n = u32(h, 0), k = 8; if (n === 1) { n = u32(h, 8) * 4294967296 + u32(h, 12); k = 16; } else if (!n) n = e - s; if (n < k) break; o.push({ type: ascii(h, 4, 4), s: s + k, e: Math.min(e, s + n) }); s += n; } return o; }, find = async (s, e, t) => (await atoms(s, e)).find(a => a.type === t);
  const moov = await find(0, rd.size, 'moov'), udta = moov && await find(moov.s, moov.e, 'udta'), meta = (udta && await find(udta.s, udta.e, 'meta')) || (moov && await find(moov.s, moov.e, 'meta')); if (!meta) return; const box = ascii(await rd.at(meta.s, 8), 4, 4) === 'hdlr' ? 0 : 4, ilst = await find(meta.s + box, meta.e, 'ilst'); if (!ilst) return;
  for (const it of await atoms(ilst.s, ilst.e)) { if (it.type !== '\u00a9lyr' && it.type !== '----') continue; if (it.e - it.s > 4 << 20) continue; let name = ''; for (const d of await atoms(it.s, it.e)) { if (d.type === 'name') name = decodeLatin((await rd.at(d.s, d.e - d.s)).subarray(4)); else if (d.type === 'data' && (it.type !== '----' || /lyric/i.test(name))) found.text.push({ text: new TextDecoder().decode((await rd.at(d.s, d.e - d.s, { exact: true })).subarray(8)) }); } }
}
function vorbis(b, o, found) { o += 4 + u32le(b, o); let c = u32le(b, o); o += 4; if (c > 4096) return; while (c-- > 0 && o + 4 <= b.length) { const n = u32le(b, o); o += 4; if (n > b.length - o) break; const e = b.indexOf(61, o); if (e > 0 && e < o + n && /lyric/i.test(ascii(b, o, e - o))) found.text.push({ text: new TextDecoder().decode(b.subarray(e + 1, o + n)) }); o += n; } }
async function fromFlac(rd, at, found) { let o = at + 4; for (let g = 0; g < 128; g++) { const h = await rd.at(o, 4); if (h.length < 4) break; const n = (h[1] << 16) | (h[2] << 8) | h[3]; o += 4; if ((h[0] & 127) === 4 && n < 8 << 20) vorbis(await rd.at(o, n, { exact: true }), 0, found); o += n; if (h[0] & 128) break; } }
async function fromOgg(rd, found) { const b = await rd.at(0, 1 << 20, { exact: true }), pk = []; let cur = [], o = 0; while (o + 27 < b.length && ascii(b, o, 4) === 'OggS' && pk.length < 2) { const n = b[o + 26]; let p = o + 27 + n; for (let i = 0; i < n; i++) { const l = b[o + 27 + i]; cur.push(b.subarray(p, p + l)); p += l; if (l < 255) { pk.push(cur); cur = []; } } o = p; } if (!pk[1]) return; const n = pk[1].reduce((s, x) => s + x.length, 0), all = new Uint8Array(n); let q = 0; for (const x of pk[1]) { all.set(x, q); q += x.length; } vorbis(all, ascii(all, 0, 8) === 'OpusTags' ? 8 : 7, found); }
/** Lyrics3 v2 and APEv2 live at the end of old mp3 files. */
async function fromTail(rd, found) {
  let end = rd.size; const t = await rd.at(Math.max(0, end - 160), 160); if (ascii(t, t.length - 128, 3) === 'TAG') end -= 128; const f = await rd.at(end - 15, 15);
  if (ascii(f, 6, 9) === 'LYRICS200') { const n = parseInt(ascii(f, 0, 6), 10), b = await rd.at(end - 15 - n, n, { exact: true }); let p = 11; while (p + 8 <= b.length) { const id = ascii(b, p, 3), l = parseInt(ascii(b, p + 3, 5), 10); if (!(l >= 0)) break; if (id === 'LYR') found.text.push({ text: decodeLatin(b.subarray(p + 8, p + 8 + l)) }); p += 8 + l; } end -= 15 + n; }
  const a = await rd.at(end - 32, 32); if (ascii(a, 0, 8) === 'APETAGEX') { const n = u32le(a, 12), c = u32le(a, 16); if (n < 4 << 20) { const b = await rd.at(end - n, n, { exact: true }); let p = 0; for (let i = 0; i < c && p + 9 < b.length; i++) { const l = u32le(b, p); let q = p + 8; while (q < b.length && b[q]) q++; if (/lyric/i.test(ascii(b, p + 8, q - p - 8))) found.text.push({ text: new TextDecoder().decode(b.subarray(q + 1, q + 1 + l)) }); p = q + 1 + l; } } }
}
