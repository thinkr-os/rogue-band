import { fold, splitPath } from './text.js';

/** Bracket contents that describe the upload, not the song. */
const JUNK = new RegExp('^(?:' + [
  '(?:the )?(?:official|offical|oficial|original)?\\s*(?:hd|hq|4k|uhd|1080p?|720p?)?\\s*(?:music|lyrics?|audio|video|visuali[sz]er|lyrics? video|music video|video clip|videoclip|clip|audio video|version)(?: (?:hd|hq|4k|video|oficial|official))*',
  'official(?: [a-z]+)*', 'with lyrics?', 'w/ ?lyrics?', 'lyrics?(?: (?:in|on) (?:the )?(?:description|screen))?', '(?:hd|hq|4k|uhd|1080p?|720p?|cd ?q(?:uality)?|full hd|high quality|best quality)(?: (?:audio|video|sound))?', 'full (?:song|version|track|audio)', 'cdq', 'no ?tags?', '(?:new|latest)(?: song| music)?(?: 20\\d\\d)?', 'free (?:download|dl)', '(?:ncs|monstercat|trap nation|trap city)(?: release)?', 'copyright free', 'copy(?: \\d+)?', '\\d', '(?:mp3|m4a|flac|aac|wav)?[ -]?\\d{2,3} ?k(?:bps|bit(?:/s)?|b)?(?: (?:mp3|cbr|vbr))?', '(?:mp3|flac|m4a)(?: ?\\d{2,3} ?kbps)?', 'v0|v2|vbr|cbr|320', '(?:https?://)?(?:www[ .])?[a-z0-9-]+\\.(?:com|net|org|info|co|me|ru|to|fm|cc|biz|us|co\\.uk|pl|in|io)(?:/\\S*)?', '[a-z0-9-]+ (?:com|net|org) exclusive', '(?:datpiff|livemixtapes|spinrilla)(?:\\.com)?(?: exclusive)?', '(?:dirty|explicit|clean)(?: version)?', '(?:hunter|rarbg|nimitmak|silverrg)', '\\{?\\d+[a-z]{2}\\}?'
].join('|') + ')$', 'i');
const FEAT = /^(?:feat(?:uring)?|ft|with|w\/)\b[. _]*\s*(.+)$/i;
const PROD = /^prod(?:uced)?\b\.?\s*(?:by\b)?[_:. ]*/i;
const YT_ID = /[-_ ](?:\[([\w-]{11})\]|(?=[\w-]*[A-Z])(?=[\w-]*[a-z])(?=[\w-]*\d)([\w-]{11}))$/;
export const AUDIO_EXT = /\.(mp3|m4a|mp4|aac|flac|ogg|oga|opus|wav|webm|m4b)$/i;
export const isAudioName = (n) => AUDIO_EXT.test(n) && !n.startsWith('._');

/** Walks (..), [..], {..} groups; `fn(inner, open)` returns replacement text ('' removes the group). */
const mapBrackets = (s, fn) => s.replace(/([([{])([^()[\]{}]*)[)\]}]/g, (m, o, inner) => { const r = fn(inner.trim(), o); return r === undefined ? m : r; });
const ENT = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
export const unescapeHtml = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|quot|apos|lt|gt|nbsp));/gi, (m, d, h, n) => n ? ENT[n.toLowerCase()] : String.fromCodePoint(d ? +d : parseInt(h, 16)));
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.!?)\]])/g, '$1').replace(/^[\s\-\u2013\u2014_.,|~]+(?=\S)|[\s\-\u2013\u2014_,|~]+$/g, '').replace(/\(\s*\)|\[\s*\]/g, '').trim();
const isUnderscored = (s) => (s.match(/_/g)?.length || 0) >= 2 && !/\S \S/.test(s.replace(/^\d+\s*[-._]?\s*/, '')) || (!s.includes(' ') && s.includes('_'));

function normFeat(s) { // "(Featuring X)" / "ft. X" / "[feat X]" -> "(feat. X)" at the end, once
  let feat = '';
  s = mapBrackets(s, (inner) => { const m = FEAT.exec(inner); if (!m || /^with lyrics/i.test(inner)) return undefined; feat ||= m[1].trim(); return ' '; });
  const open = /[([](?:feat(?:uring)?|ft)\b[. ]*\s*([^)\]]+)$/i.exec(s); if (open) { feat ||= open[1].trim(); s = s.slice(0, open.index); } // name truncated by the ripper
  const m = /\s(?:feat(?:uring)?|ft)\b[. ]*\s*(.+)$/i.exec(s);
  if (m) { let rest = m[1], keep = ''; const br = rest.search(/\s[([]/); if (br > 0) { keep = rest.slice(br); rest = rest.slice(0, br); } feat ||= rest.trim(); s = s.slice(0, m.index) + keep; }
  return { text: tidy(s), feat };
}
function stripJunk(s) {
  for (let i = 0; i < 3; i++) { // nested or repeated groups
    const n = mapBrackets(s, (inner) => { if (!inner || JUNK.test(inner) || PROD.test(inner)) return ' '; const parts = inner.split(/\s*[-|,]\s*/); return parts.length > 1 && parts.every(p => JUNK.test(p)) ? ' ' : undefined; });
    if (n === s) break; s = n;
  }
  return tidy(s.replace(/\s-(?:lyrics?|hd|hq|official video)-(?=\s|$)/gi, ' ').replace(/\s+(?:HQ|HD|\(?lyrics\)?)$/, '').replace(/\s[-|]\s*(?:official (?:music )?(?:video|audio)|lyrics?(?: video)?|hd|hq|copy(?: \(\d+\))?)$/i, '').replace(/[-_ ]+(?:www\.)?[a-z0-9-]+\.(?:com|net|org)$/i, '').replace(/\s+\d{3} ?kbps$/i, ''));
}
/** Cleans a tag value; returns '' for placeholders like "Track 01", "Unknown Artist" or a bare website. */
export function cleanTag(s, kind = 'title') {
  s = unescapeHtml(s || '').replace(/[\u0000-\u001f\ufeff\ufffd]+/g, ' ').trim(); if (!s) return '';
  if (/^(unknown( artist| album| title)?|untitled|no (artist|title)|<unknown>|various|n\/?a|artist|album|title|track ?\d*|audio ?track ?\d*|\?+|-+)$/i.test(s)) return '';
  if (/^(https?:\/\/|www\.)\S+$/i.test(s) || /^[\w-]+\.(com|net|org|ru|info)$/i.test(s)) return '';
  if (kind === 'title') { const { text, feat } = normFeat(stripJunk(s)); return (text || s) + (feat ? ` (feat. ${feat})` : ''); }
  const t = tidy(mapBrackets(s, (i) => JUNK.test(i) && !/^\d$/.test(i) ? ' ' : undefined)); return t || s;
}

/** "Mac Miller - Blue Slide Park [Official Retail][2011]" -> {artist, album, year}; generic folders give {}. */
export function parseFolder(name, known) {
  let s = name.replace(/\s+-\s+copy(?:\s*\(\d+\))?$/i, ''), year; if (isUnderscored(s)) s = s.replace(/_/g, ' ');
  const y = /[([{ ]\s*(19[5-9]\d|20[0-4]\d)(?:-album)?\s*(?:[)\]}]|$)/i.exec(s); if (y) { year = +y[1]; s = s.replace(y[0], ' '); }
  s = s.replace(/\s+(?:itunes|web|cd|vinyl)?\s*(?:deluxe )?(?:nimitmak|silverrg|rarbg|mixtape)\b.*$/i, '');
  s = tidy(stripJunk(mapBrackets(s, (i) => /retail|web|cdrip|album\b|itunes|mixtape|\d{3} ?kbps/i.test(i) && !/deluxe|edition/i.test(i) ? ' ' : undefined))).replace(/\s+\d{3}$/, m => year ? '' : m);
  let m = /^(.+?)\s+[-\u2013\u2014]\s+(.+)$/.exec(s);
  if (!m) { const h = /^([^-]+)-([^-]+)$/.exec(s); if (h && known?.has(fold(h[1]))) m = h; }
  if (m && !/discography|collection|greatest hits of/i.test(m[2])) return { artist: tidy(m[1]), album: tidy(m[2]), year };
  const d = /^(.+?)\s+(?:discography|collection)\b/i.exec(s); if (d) return { artist: tidy(d[1]) };
  return year && s ? { album: s, year } : {};
}

/**
 * Best-effort metadata from a path. `known` (Set of folded artist names seen elsewhere in the library) settles "A - B" order.
 * @returns {{title:string, artist:string, album:string, track?:number, year?:number, confident:boolean}}
 */
export function parseFilename(path, known) {
  const segs = splitPath(path), file = segs.pop() || ''; let s = file.replace(/\.[a-z0-9]{2,5}$/i, ''); s = unescapeHtml(s.normalize('NFC'));
  let folder = {}; for (let i = segs.length - 1; i >= Math.max(0, segs.length - 3); i--) { const f = parseFolder(segs[i], known); folder = { artist: folder.artist || f.artist, album: folder.album || f.album, year: folder.year || f.year }; if (folder.artist && folder.album) break; }
  let track; const scene = /^(\d{1,3})-([^-\s]+)-([^\s]+)$/.exec(s); // 04-machine_gun_kelly-black_tuxedo_feat_x_prod_by_y
  if (scene && s.includes('_')) { track = +scene[1]; s = scene[2].replace(/_/g, ' ') + ' - ' + scene[3].replace(/_\d$/, '').replace(/_/g, ' ').replace(/\s+prod by .*$/i, ''); }
  else {
    s = s.replace(YT_ID, '');
    if (isUnderscored(s)) s = s.replace(/_/g, ' ');
    // "03 - ", "03. ", "03_", "1-03 ", "[03]", "03 Title" (only two digits or a zero, so "50 Cent" and "21 Guns" survive unless a separator follows)
    const m = /^\s*(?:(\d)[-.](\d\d)(?=[\s._-])|[[(]?(\d{1,3})[\])]?\s*(?=[-._)]\s*\D|[-._]\s+\d)|(0\d)(?=\s*\D)|(\d{2})(?=\s+\D))[\s\-._)]*/.exec(s);
    if (m && s.length > m[0].length) { const n = +(m[2] ?? m[3] ?? m[4] ?? m[5]), bare = m[5] !== undefined; const album = folder.album || folder.artist; if (!bare || album) { track = n || undefined; s = s.slice(m[0].length); } }
    s = s.replace(/_(?=[\s[(])|(?<=[\s\])])_/g, ' ');
  }
  s = s.replace(/^\s*\[([^\]]+)\]\s*-?\s*(?=\S)/, (m, i) => JUNK.test(i) || /^(trap|dubstep|house|electro|drum ?&? ?bass|dnb|hip ?hop|edm|glitch hop)$/i.test(i) ? '' : m);
  s = stripJunk(s);
  let parts = s.split(/\s+[-\u2013\u2014]{1,2}\s+|\s*\u2014\s*|\s--\s?/).map(tidy).filter(Boolean), confident = true;
  if (parts.length === 1) { const q = /^(.+?)\s*["\u201c]([^"\u201d]+)["\u201d](.*)$/.exec(s); if (q && q[1].length > 1) parts = [q[1], q[2] + q[3]].map(tidy); }
  if (parts.length === 1) { const h = /^([^-]+?)(?:-\s|\s-)([^-]+)$/.exec(s); if (h) parts = [tidy(h[1]), tidy(h[2])]; }
  if (parts.length === 1 && known) { const h = /^(.+?)\s+by\s+(.+)$/i.exec(s); if (h && known.has(fold(h[2]))) parts = [tidy(h[2]), tidy(h[1])]; }
  if (parts.length >= 3 && /^\d{1,3}$/.test(parts[1])) { track ??= +parts[1]; parts.splice(1, 1); } // Artist - 03 - Title
  if (parts.length >= 3 && folder.album && fold(parts[1]) === fold(folder.album)) parts.splice(1, 1); // Artist - Album - Title
  if (parts.length > 2) parts = [parts[0], parts.slice(1).join(' - ')];
  let artist = '', title = parts[0] || file;
  if (parts.length === 2) {
    let [a, b] = parts; const bare = (x) => fold(normFeat(x).text), fa = fold(folder.artist);
    const is = (x) => { const k = bare(x); return !!k && (k === fa || known?.has(k) || false); };
    const swap = bare(b) === fa && fa && bare(a) !== fa || !is(a) && is(b);
    if (swap) [a, b] = [b, a]; confident = swap || is(a); artist = a; title = b;
  }
  const fa = normFeat(artist), ft = normFeat(title), feat = [fa.feat, ft.feat].filter(Boolean).join(', ');
  artist = fa.text || folder.artist || ''; title = ft.text || title;
  if (/^(sir|dr|mr|mrs|ms)$/i.test(title)) title = tidy(s);
  return { title: tidy(title) + (feat ? ` (feat. ${feat})` : ''), artist, album: folder.album || '', track, year: folder.year, confident };
}
/** Collects likely artist names across a listing; feed the result back into parseFilename. */
export function collectArtists(paths) {
  const left = new Map(), right = new Map(), known = new Set();
  const add = (m, k) => k && k.length > 1 && m.set(k, (m.get(k) || 0) + 1);
  const seen = new Set();
  for (const p of paths) {
    const segs = splitPath(p), base = segs.pop(); for (const f of segs) { const a = parseFolder(f).artist; if (a) known.add(fold(a)); }
    if (seen.has(base.toLowerCase())) continue; seen.add(base.toLowerCase()); // copies must not vote twice
    const s = unescapeHtml(base).replace(AUDIO_EXT, '').replace(/^\d{1,3}(?:\s*[-._)]+\s*|(?<=0\d)\s+)/, ''), q = s.split(/\s+-{1,2}\s+/); if (q.length === 2) { add(left, fold(normFeat(stripJunk(q[0])).text)); add(right, fold(normFeat(stripJunk(q[1])).text)); }
  }
  for (const [k, n] of left) { const r = right.get(k) || 0; if (n >= 2 && n >= r) known.add(k); }
  for (const [k, n] of right) if (n >= 2 && n > (left.get(k) || 0)) known.add(k);
  return known;
}
