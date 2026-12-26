import { artistKey, fold, sortKey, titleKey } from './text.js';
/** Search, sorting, grouping and duplicate marking. Normalised strings are cached per song and refreshed only when its text changes. */
const cache = new WeakMap();
const keys = (s) => { let k = cache.get(s); const sig = s.title + '\0' + s.artist + '\0' + s.album + '\0' + s.path; if (!k || k.sig !== sig) { k = { sig, title: sortKey(s.title), artist: sortKey(s.artist), album: sortKey(s.album), folder: sortKey(s.folder), ft: fold(s.title), fa: fold(s.artist), rest: '' }; k.rest = ` ${k.ft} ${k.fa} ${fold(s.album)} ${fold(s.folder)} ${fold(s.genre)} ${fold(s.charter)} ${s.year || ''}`; k.tight = k.rest.replace(/ /g, ''); cache.set(s, k); } return k; };
const RATE_ORDER = ['expert', 'hard', 'medium', 'easy', 'beginner'];
export const songRating = (s, difficulty) => s.rating ? s.rating[difficulty] ?? s.rating[RATE_ORDER.find(d => s.rating[d] !== undefined)] : undefined;

const SORTS = {
  title: (s, k) => k.title, artist: (s, k) => k.artist, album: (s, k) => k.album, folder: (s, k) => k.folder, duration: (s) => s.duration || null, bpm: (s) => s.bpm || null, rating: (s, k, o) => songRating(s, o.difficulty) ?? null,
  added: (s) => -(s.addedAt || 0), year: (s) => s.year || null, played: (s) => -(s.lastPlayed || 0)
};
export const SORT_KEYS = Object.keys(SORTS);
/** Ties fall back to artist > album > track > title, so an album always plays in order. */
export function sortSongs(songs, by = 'artist', { desc = false, difficulty } = {}) {
  const f = SORTS[by] || SORTS.artist, o = { difficulty }, a = songs.map(s => { const k = keys(s); return { s, v: f(s, k, o), k, t: (s.disc || 1) * 1000 + (s.track || 999) }; }), cmp = (x, y) => x < y ? -1 : x > y ? 1 : 0, dir = desc ? -1 : 1;
  a.sort((x, y) => (x.v === null) - (y.v === null) || dir * cmp(x.v, y.v) || (by === 'title' ? 0 : cmp(x.k.artist, y.k.artist) || cmp(x.k.album, y.k.album) || x.t - y.t) || cmp(x.k.title, y.k.title) || cmp(x.s.id, y.s.id)); return a.map(x => x.s);
}
/** Every word must match somewhere. Score: title start > word start in title or artist > anywhere. "acdc" finds "AC/DC". */
export function searchSongs(songs, text) {
  const q = fold(text); if (!q) return songs; const words = q.split(' '), tight = q.replace(/ /g, ''), out = [];
  for (const s of songs) { const k = keys(s); let score = 0; for (const w of words) { const i = k.rest.indexOf(w); if (i < 0) { score = -1; break; } if (k.rest.includes(' ' + w)) score += 2; else score += 1; if ((' ' + k.ft).includes(' ' + w)) score += 3; if ((' ' + k.fa).includes(' ' + w)) score += 2; } if (score < 0) { if (tight.length > 2 && k.tight.includes(tight)) score = 1; else continue; } if (k.ft === q) score += 30; else if (k.ft.startsWith(q)) score += 15; else if (k.fa.startsWith(q)) score += 10; out.push({ s, score }); }
  return out.sort((a, b) => b.score - a.score || (keys(a.s).title < keys(b.s).title ? -1 : 1)).map(x => x.s);
}
const BPM = [[0, 80], [80, 95], [95, 110], [110, 125], [125, 140], [140, 160], [160, 999]], DUR = [[0, 60, 'Under a minute'], [60, 150, '1 to 2:30'], [150, 210, '2:30 to 3:30'], [210, 270, '3:30 to 4:30'], [270, 420, '4:30 to 7'], [420, 1200, '7 to 20 min'], [1200, 1e9, 'Long mixes']], TIERS = ['Petty Crime', 'Misdemeanor', 'Felony', 'Grand Larceny', 'Most Wanted'];
const GROUPS = {
  artist: (s) => [artistKey(s.artist) || '\uffff', s.artist ? s.artist.replace(/\s*[([]?\b(feat|ft)\b\.? .*$/i, '') : 'Unknown artist'], album: (s) => [(s.album ? sortKey(s.album) : '\uffff') + '|' + (s.album ? artistKey(s.albumArtist || s.artist) : ''), s.album || 'No album'], folder: (s) => [sortKey(s.folder), s.folder || 'Songs'],
  bpm: (s) => { const i = BPM.findIndex(([a, b]) => s.bpm >= a && s.bpm < b); return i < 0 ? ['9', 'BPM not measured yet'] : [String(i), i === 0 ? 'Under 80 BPM' : i === 6 ? '160 BPM and up' : `${BPM[i][0]} to ${BPM[i][1]} BPM`]; }, duration: (s) => { const i = s.duration ? DUR.findIndex(([a, b]) => s.duration >= a && s.duration < b) : -1; return i < 0 ? ['9', 'Length unknown'] : [String(i), DUR[i][2]]; },
  rating: (s, o) => { const r = songRating(s, o.difficulty); if (r === undefined) return ['9', 'Not analysed yet']; const i = Math.min(4, Math.floor(r / 2)); return [String(i), TIERS[i]]; }, letter: (s) => { const c = keys(s).title[0]?.toUpperCase(); return /[A-Z]/.test(c || '') ? [c, c] : ['0', '#']; }, year: (s) => s.year ? [String(9999 - s.year), String(s.year)] : ['z', 'Year unknown'], kind: (s) => ({ demo: ['0', 'House band'], chartfolder: ['1', 'Charted by humans'], file: ['2', 'Your library'] })[s.kind]
};
export const GROUP_KEYS = Object.keys(GROUPS);
export function groupSongs(songs, by, o = {}) {
  const g = GROUPS[by]; if (!g) return [{ key: '', label: '', songs }]; const m = new Map(); for (const s of songs) { const [key, label] = g(s, o); let x = m.get(key); if (!x) m.set(key, x = { key, label, songs: [], names: new Map() }); x.songs.push(s); x.names.set(label, (x.names.get(label) || 0) + 1); }
  return [...m.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0).map(({ key, songs, names }) => ({ key, label: [...names].sort((a, b) => b[1] - a[1])[0][0], songs })); // the most common spelling names the group
}
/** @param {{text?:string, sort?:string, desc?:boolean, group?:string, difficulty?:string, kinds?:string[], duplicates?:boolean, availableOnly?:boolean, analyzedOnly?:boolean, where?:(s)=>boolean}} q */
export function query(songs, q = {}) {
  let list = songs.filter(s => (q.duplicates || !s.dupeOf) && (!q.kinds || q.kinds.includes(s.kind)) && (!q.availableOnly || s.available) && (!q.analyzedOnly || s.analyzed) && (!q.where || q.where(s))); const found = searchSongs(list, q.text || ''), searching = found !== list;
  list = searching && !q.sort ? found : sortSongs(found, q.sort || 'artist', q); return { songs: list, groups: groupSongs(list, q.group, q), total: songs.length };
}

/** Everybody in the library once: [{key, label, songs, albums: how many}], A to Z. Guests and "X & Y" count under the first name. */
export const bandsOf = (songs) => groupSongs(songs, 'artist').map(g => ({ ...g, albums: new Set(g.songs.filter(s => s.album).map(s => keys(s).album)).size }));
const most = (l) => { const m = new Map(); for (const x of l) if (x) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0]; };
/** Every album once, in playing order: [{key, label, by, songs, year}], A to Z. One title is one album when the band or the folder is the same, so a compilation stays whole and two bands' "Greatest Hits" stay apart. */
export function albumsOf(songs) {
  const titles = new Map(), all = []; for (const s of songs) {
    if (!s.album) continue; const k = keys(s).album, who = artistKey(s.albumArtist || s.artist), dir = (s.path || '').replace(/[\\/][^\\/]*$/, '').toLowerCase(); let l = titles.get(k); if (!l) titles.set(k, l = []);
    let a = l.find(a => a.who.has(who) || (dir && a.dirs.has(dir))); if (!a) { l.push(a = { k, who: new Set(), dirs: new Set(), songs: [] }); all.push(a); } a.who.add(who); a.dirs.add(dir); a.songs.push(s);
  }
  return all.map(a => {
    const main = most(a.songs.map(s => artistKey(s.albumArtist || s.artist))), one = main && main[1] >= a.songs.length * .6, by = one ? most(a.songs.filter(s => artistKey(s.albumArtist || s.artist) === main[0]).map(s => GROUPS.artist({ artist: s.albumArtist || s.artist })[1]))[0] : main ? 'Various artists' : '';
    return { key: a.k + '|' + [...a.who].sort()[0], label: most(a.songs.map(s => s.album))[0], by, who: one ? main[0] : '', year: most(a.songs.map(s => s.year))?.[0], songs: a.songs.sort((x, y) => (x.disc || 1) - (y.disc || 1) || (x.track || 999) - (y.track || 999) || (keys(x).title < keys(y).title ? -1 : 1)) };
  }).sort((x, y) => x.key < y.key ? -1 : 1);
}
/** How well a name answers what was typed: 3 it is the name, 2 the name begins with it, 1 every word begins one of its words, 0 no. "acdc" finds "AC/DC". */
export function nameScore(name, text) {
  const q = fold(text), n = fold(name); if (!q || !n) return 0; const bare = n.replace(/^(the|a|an) (?=.)/, ''), tight = q.replace(/ /g, ''), t = n.replace(/ /g, ''); if (n === q || bare === q || (tight.length > 2 && t === tight)) return 3;
  if (n.startsWith(q) || bare.startsWith(q) || (tight.length > 2 && t.startsWith(tight))) return 2; return q.split(' ').every(w => (' ' + n).includes(' ' + w)) ? 1 : 0;
}
/**
 * One search over everything: bands, albums and songs. A band that was clearly meant brings all its albums. first: the shelves, best answer first.
 * @returns {{bands:object[], albums:object[], songs:object[], first:('bands'|'albums'|'songs')[]}}
 */
export function findAll(songs, text) {
  const list = songs.filter(s => !s.dupeOf), rank = (l, f) => l.map(x => ({ x, v: f(x) })).filter(o => o.v > 0).sort((a, b) => b.v - a.v || b.x.songs.length - a.x.songs.length), named = rank(bandsOf(list).filter(b => b.key !== '\uffff'), b => nameScore(b.label, text));
  const top = named.filter(b => b.v === named[0].v && b.v > 1), meant = new Set(top.length <= 3 ? top.map(b => b.x.key) : []), words = fold(text).split(' '), has = (n, w) => (' ' + fold(n)).includes(' ' + w);
  const albums = rank(albumsOf(list), a => nameScore(a.label, text) || (meant.has(a.who) ? .5 : 0) || (words.length > 1 && words.some(w => has(a.label, w)) && words.every(w => has(a.label, w) || has(a.by, w)) ? 2 : 0)), found = searchSongs(list, text), song = found.reduce((v, s) => Math.max(v, nameScore(s.title, text)), 0);
  const best = { bands: named[0]?.v || 0, albums: albums[0]?.v || 0, songs: song }; return { bands: named.map(o => o.x), albums: albums.map(o => o.x), songs: found, meant, first: ['bands', 'albums', 'songs'].sort((a, b) => best[b] - best[a]) };
}

const COPY = /\s-\scopy(?:\s*\(\d+\))?(?=\/|\.|$)|\s\(\d+\)(?=\.[a-z0-9]+$)/i;
/**
 * Sets `dupeOf` on every song that is the same recording as a better one. Same file name + size is certain; same title and
 * main artist within 1.5 s counts once the length is known. Remixes, live cuts and instrumentals keep their own titles, so they stay.
 */
export function markDuplicates(songs) {
  const better = (a, b) => (b.available === a.available ? 0 : a.available ? -1 : 1) || COPY.test(a.path || '') - COPY.test(b.path || '') || (b.kbps || 0) - (a.kbps || 0) || (b.album ? 1 : 0) - (a.album ? 1 : 0) || (a.path || '').length - (b.path || '').length || (a.id < b.id ? -1 : 1);
  const parent = new Map(), find = (id) => { while (parent.has(id) && parent.get(id) !== id) id = parent.get(id); return id; }, link = (a, b) => { const x = find(a), y = find(b); if (x !== y) parent.set(y, x); }, pool = songs.filter(s => s.kind === 'file'), exact = new Map(), title = new Map();
  for (const s of pool) { const e = (s.path || '').split('/').pop().toLowerCase().replace(COPY, '') + '|' + s.size; if (exact.has(e)) link(exact.get(e), s.id); else exact.set(e, s.id); const t = titleKey(s.title), a = artistKey(s.artist); if (t && a && s.duration > 20) { const k = t + '|' + a; (title.get(k) || title.set(k, []).get(k)).push(s); } }
  for (const l of title.values()) if (l.length > 1) { l.sort((a, b) => a.duration - b.duration); for (let i = 1; i < l.length; i++) if (l[i].duration - l[i - 1].duration < 1.5) link(l[i - 1].id, l[i].id); }
  const groups = new Map(); for (const s of pool) { const r = find(s.id); (groups.get(r) || groups.set(r, []).get(r)).push(s); } const changed = []; const set = (s, v) => { if (s.dupeOf !== v) { if (v) s.dupeOf = v; else delete s.dupeOf; changed.push(s); } };
  for (const g of groups.values()) { if (g.length > 1) g.sort(better); g.forEach((s, i) => set(s, i ? g[0].id : undefined)); } return changed;
}
