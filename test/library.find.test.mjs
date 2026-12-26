// Bands, albums and one search over both and the songs. Everything here is made up. node --test test/library.find.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { albumsOf, bandsOf, findAll, nameScore } from '../src/library/search.js'; import { LetterSearch } from '../src/ui/screens/letter-search.js';
let n = 0; const song = (artist, album, title, o = {}) => ({ id: 's' + n++, title, artist, album, folder: album, path: `M/${artist}/${album}/${title}.mp3`, kind: 'file', ...o });
const S = [
  song('AC/DC', 'High Wire', 'Low Voltage', { track: 2, year: 1979 }), song('AC/DC', 'High Wire', 'Gutter Ball', { track: 1, year: 1979 }), song('AC/DC', 'Black Hat', 'Bells', { year: 1980 }), song('AC/DC feat. Lou', '', 'One Off'),
  song('The Moth Parade', 'Greatest Hits', 'Lamp'), song('Velvet Crowbar', 'Greatest Hits', 'Dent'), song('Velvet Crowbar', "Don't Ask", 'Moth'), song('Dent', 'Moths', 'Quiet'),
  ...['Ann', 'Bob', 'Cy'].map((a, i) => song(a, 'Pier Party', 'Track ' + i, { path: `M/Pier Party/${i}.mp3`, track: 3 - i })), song('', '', 'Nameless')];
const names = (l) => l.map(x => x.label || x.title);
test('bands: once each, with how many albums, guests under the first name', () => {
  const b = bandsOf(S), a = b.find(x => x.label === 'AC/DC'); assert.equal(a.songs.length, 4); assert.equal(a.albums, 2); assert.equal(b.at(-1).label, 'Unknown artist'); assert.equal(b.reduce((n, x) => n + x.songs.length, 0), S.length);
});
test('albums: in playing order, a compilation whole, two bands with one title apart, nothing for songs without an album', () => {
  const a = albumsOf(S); assert.deepEqual(names(a.find(x => x.label === 'High Wire').songs), ['Gutter Ball', 'Low Voltage']); const p = a.filter(x => x.label === 'Pier Party'); assert.equal(p.length, 1); assert.equal(p[0].by, 'Various artists'); assert.equal(p[0].songs.length, 3);
  assert.deepEqual(a.filter(x => x.label === 'Greatest Hits').map(x => x.by).sort(), ['The Moth Parade', 'Velvet Crowbar']); assert.equal(new Set(a.map(x => x.key)).size, a.length); assert.ok(!a.some(x => !x.label));
});
test('a band that was meant comes first and brings its albums', () => {
  for (const q of ['acdc', 'ac dc', 'AC/DC']) { const f = findAll(S, q); assert.equal(f.first[0], 'bands', q); assert.deepEqual(names(f.bands), ['AC/DC']); assert.deepEqual(names(f.albums).sort(), ['Black Hat', 'High Wire']); assert.equal(f.songs.length, 4); }
  const m = findAll(S, 'moth parade'); assert.equal(m.bands[0].label, 'The Moth Parade'); assert.deepEqual(names(m.albums), ['Greatest Hits']);
});
test('albums and songs are found by their own names, and by band and album together', () => {
  assert.equal(findAll(S, 'black hat').first[0], 'albums'); assert.equal(names(findAll(S, 'dont ask').albums)[0], "Don't Ask"); assert.equal(findAll(S, 'velvet greatest').albums[0].by, 'Velvet Crowbar'); assert.equal(findAll(S, 'low voltage').first[0], 'songs');
  const none = findAll(S, 'zzzz'); assert.equal(none.bands.length + none.albums.length + none.songs.length, 0); assert.ok(!findAll(S, 'unknown').bands.length); assert.deepEqual([nameScore('The Moth Parade', 'moth parade'), nameScore('The Moth Parade', 'mot'), nameScore('The Moth Parade', 'par'), nameScore('The Moth Parade', 'arade')], [3, 2, 1, 0]);
});
test('a copy is not listed twice', () => { const c = { ...S[0], id: 'copy', dupeOf: S[0].id }; assert.equal(findAll([...S, c], 'acdc').songs.length, 4); assert.equal(findAll([...S, c], 'acdc').bands[0].songs.length, 4); });
test('every band and album can be spelled with a guitar', () => {
  const el = () => ({ classList: { toggle() { }, add() { }, remove() { } }, append() { }, replaceChildren() { }, setAttribute() { }, style: {}, children: [], dataset: {} }); globalThis.document ??= { createElement: el, createElementNS: el, createTextNode: () => ({}), createDocumentFragment: el }; globalThis.Node ??= class { };
  const L = new LetterSearch({ onText() { }, onClose() { }, sfx() { } }); L.open(S, { albums: true });
  for (const w of ['ac dc', 'dont ask', 'high wire', 'velvet crowbar', 'pier party']) { L.set(''); L.refresh(true); for (const c of w) { assert.ok(L.next.includes(c), `"${L.text}" offers "${c}" for ${w}`); L.set(L.text + c); L.refresh(true); } }
  L.open(S); L.set('high wir'); L.refresh(true); assert.equal(L.next.length, 0, 'no album letters where albums are not found');
});
test('fast with thousands of songs', () => {
  const B = Array.from({ length: 5000 }, (_, i) => song('Band ' + i % 400, `Album ${i % 1300}`, 'Song ' + i)); let best = 1e9; for (let i = 0; i < 4; i++) { const t = performance.now(); findAll(B, 'band 12'); best = Math.min(best, performance.now() - t); } console.log('  search over 5000 songs', best.toFixed(1), 'ms'); assert.ok(best < 120);
});
