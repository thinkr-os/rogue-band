import { decodeText } from '../tags/reader.js';
/** Text files from chart packs come as UTF-8, UTF-16 with BOM or some ANSI codepage. */
export function decodeFile(buf) {
  let b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  return b[0] === 0xff && b[1] === 0xfe || b[0] === 0xfe && b[1] === 0xff ? decodeText(b, 1) : decodeText(b, 0);
}
/** Clone Hero strings may carry Unity rich text (<color=#FF0000>, <b>, <size=5>). */
export const stripRich = (s) => (s || '').replace(/<\/?(?:color|b|i|u|s|size|sprite|material|quad|style|align|alpha|font|mark|sup|sub|nobr|br|link|smallcaps|uppercase|lowercase)\b[^>]*>/gi, '').replace(/\s+/g, ' ').trim();

/** song.ini -> flat lower-case map ([song] section only; duplicate keys keep the first value). */
export function parseIni(text) {
  const out = {}; let sec = 'song';
  for (let line of text.split(/\r\n|\r|\n/)) { line = line.trim(); if (!line || line[0] === ';' || line[0] === '#' || line.startsWith('//')) continue; const h = /^\[(.+?)\]$/.exec(line); if (h) { sec = h[1].trim().toLowerCase(); continue; } if (sec !== 'song') continue; const i = line.indexOf('='); if (i < 1) continue; const k = line.slice(0, i).trim().toLowerCase(); if (!(k in out)) out[k] = line.slice(i + 1).trim(); }
  return out;
}
export const iniNumber = (ini, ...keys) => { for (const k of keys) { const v = parseFloat(ini?.[k]); if (Number.isFinite(v)) return v; } return undefined; };
export const iniBool = (ini, key) => /^(1|true|yes)$/i.test(ini?.[key] || '');
export function iniMeta(ini) {
  const y = /\b(1[89]\d\d|20\d\d)\b/.exec(ini.year || ''), pv = iniNumber(ini, 'preview_start_time'), len = iniNumber(ini, 'song_length');
  return { title: stripRich(ini.name), artist: stripRich(ini.artist), album: stripRich(ini.album), genre: stripRich(ini.genre), charter: stripRich(ini.charter || ini.frets), year: y ? +y[1] : undefined, previewAt: pv > 0 ? pv / 1000 : undefined, duration: len > 0 ? len / 1000 : undefined };
}
