/** Text normalisation shared by search, sorting, duplicate detection and filename parsing. */
const MARKS = /[\u0300-\u036f]/g;
export const fold = (s) => (s || '').normalize('NFKD').replace(MARKS, '').toLowerCase().replace(/[\u2018\u2019\u02bc`']/g, '').replace(/\$/g, 's').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Sort key: ignores a leading article and pads numbers so "2 Phones" < "10 Bands". */
export const sortKey = (s) => { const f = fold(s).replace(/^(the|a|an) (?=.)/, '').replace(/\d+/g, d => d.padStart(6, '0')); return f || '\uffff'; };
/** Title without (feat. x), edition notes and punctuation: two uploads of the same song get the same key, a remix does not. */
export const titleKey = (s) => fold((s || '').replace(/[([][^)\]]*\b(feat|ft|featuring|explicit|clean|album version|bonus( track)?|prod|deluxe|remaster(ed)?|original mix)\b[^)\]]*[)\]]/gi, ' ').replace(/\b(feat|ft|featuring)\b\.? .*$/i, ' '));
/** Main artist only: "Mac Miller feat. X", "Drake, Future" and "Drake & Future" group under the first name for matching. */
export const artistKey = (s) => fold((s || '').replace(/\s*[([]?\b(feat|ft|featuring|with|vs)\b\.? .*$/i, '').split(/\s*[,;/]\s*|\s+(?:x|&)\s+(?!the\b)/i)[0]).replace(/\band\b ?/g, '');

/** 53-bit string hash (cyrb53) in base 36. */
export function hash53(str, seed = 0) {
  let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export const splitPath = (p) => p.replace(/\\/g, '/').split('/').filter(Boolean);
/**
 * Stable id from the file's own folder + name + size. Deliberately not the whole path: picking a music folder, dropping one album
 * out of it, or moving the library to another drive must all find the same charts and scores again.
 */
export const songId = (path, size) => { const s = splitPath(path.normalize('NFC')); return 's' + hash53(s.slice(-2).join('/').toLowerCase() + '|' + size); };
