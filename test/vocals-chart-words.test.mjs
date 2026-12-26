// Lyrics that come with a song: LRC, enhanced LRC, SYLT, USLT, mp4, vorbis comments, end-of-file tags. node --test test/vocals-chart-words.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { parseLrc, parsePlain, parseSylt, readLyrics } from '../src/vocals/chart/text/lrc.js'; import { syllabify } from '../src/vocals/chart/text/syllables.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`), str = (s) => [...new TextEncoder().encode(s)], u32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255], sync = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const utf16 = (s) => [255, 254, ...[...s].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])];

test('plain LRC: repeats, offset, credits, empty line ends the one before', () => {
  const l = parseLrc('\uFEFF[ar:Somebody]\r\n[la:en]\r\n[offset:+500]\r\n[00:01.00]Lyrics by nobody\r\n[00:10.00][01:10.5]Hold the line\r\n[00:12.50]\r\n[00:14:25]Second line\r\n[2:05]Late one\r\nno stamp here');
  assert.equal(l.timed, 'lines'); assert.equal(l.lang, 'en'); assert.deepEqual(l.lines.map(x => x.text), ['Hold the line', 'Second line', 'Hold the line', 'Late one']); near(l.lines[0].t, 9.5); near(l.lines[0].end, 12); near(l.lines[1].t, 13.75); near(l.lines[2].t, 70); near(l.lines[3].t, 124.5);
});
test('enhanced LRC: words, syllables and the end stamp', () => {
  const l = parseLrc('[00:10.00] <00:10.00> Walk <00:10.40> a<00:10.60>way <00:11.20>\n[00:20.00]Run[00:20.50] now[00:21.00]\n[00:30.00]F: two <00:30.50>more words'); assert.equal(l.timed, 'words'); const [a, b, c] = l.lines;
  assert.equal(a.text, 'Walk away'.replace('away', 'a way')); assert.deepEqual(a.words.map(w => [w.text, !!w.join]), [['Walk', false], ['a', false], ['way', true]]); near(a.words[2].end, 11.2); assert.deepEqual(b.words.map(w => w.text), ['Run', 'now']); near(b.words[1].t, 20.5); near(b.words[1].end, 21); assert.equal(c.words.length, 3); near(c.words[1].t, 30.5); assert.ok(c.words[2].t > 30.5 && c.words[2].t < 32);
});
test('an LRC with hours, nothing, and garbage', () => { near(parseLrc('[01:02:03.50]x').lines[0].t, 3723.5); assert.equal(parseLrc('').timed, 'none'); assert.equal(parseLrc('hello\nworld').lines.length, 0); assert.equal(parseLrc('[99').lines.length, 0); });

const sylt = (enc, parts, unit = 2) => { const s = (t) => enc === 1 ? [...utf16(t), 0, 0] : [...str(t), 0]; return Uint8Array.from([enc, ...str('eng'), unit, 1, ...s('desc'), ...parts.flatMap(([t, ms]) => [...s(t), ...u32(ms)])]); };
test('SYLT by line, by word and by syllable, latin and UTF-16', () => {
  const lines = parseSylt(sylt(0, [['First line here', 1000], ['Second line here', 3000]])); assert.equal(lines.timed, 'lines'); near(lines.lines[1].t, 3);
  for (const enc of [0, 1, 3]) { const w = parseSylt(sylt(enc, [['\nHel', 1000], ['lo', 1200], [' big', 1500], [' world', 1900], ['\nBye', 4000], [' now', 4400]])); assert.equal(w.timed, 'words'); assert.equal(w.lines.length, 2); assert.equal(w.lines[0].text, 'Hello big world'); assert.deepEqual(w.lines[0].words.map(x => !!x.join), [false, true, false, false]); near(w.lines[1].words[1].t, 4.4); assert.equal(w.lang, 'en'); }
  const bare = parseSylt(sylt(3, [['one', 1000], ['two', 1300], ['three', 1600], ['four', 5000]])); assert.deepEqual(bare.lines.map(l => l.text), ['one two three', 'four']); assert.equal(parseSylt(new Uint8Array(5)).timed, 'none');
});
test('plain text: headings go, repeats are sung twice', () => {
  const l = parsePlain("[Verse 1: Me]\nI\u2019m here\n\n(oh yeah)\nChorus:\nCome on x2\nLyrics by me\nVerse of the day\n12Embed"); assert.deepEqual(l.lines.map(x => x.text), ["I'm here", '(oh yeah)', 'Come on', 'Come on', 'Verse of the day']); assert.equal(l.lines[1].back, true); assert.equal(parsePlain('[00:01.00]a b\n[00:02.00]c').timed, 'lines');
});
const id3 = (ver, frames) => { const f = frames.flatMap(([id, body]) => [...str(id), ...(ver === 4 ? sync(body.length) : u32(body.length)), 0, 0, ...body]); return [...str('ID3'), ver, 0, 0, ...sync(f.length), ...f]; };
test('lyrics straight from files', async () => {
  const uslt = [3, ...str('eng'), 0, ...str('Line one\nLine two')], mp3 = new Blob([Uint8Array.from([...id3(3, [['TIT2', [0, ...str('x')]], ['APIC', Array(70000).fill(1)], ['USLT', uslt], ['SYLT', [...sylt(0, [['Line one', 500], ['Line two', 2500]])]]]), 255, 251, 144, 0])]);
  let r = await readLyrics(mp3); assert.equal(r.plain.lines.length, 2); near(r.synced.lines[1].t, 2.5); r = await readLyrics(new Blob([Uint8Array.from(id3(4, [['USLT', [3, ...str('deu'), 0, ...str('[00:01.00]Eins\n[00:02.00]Zwei')]]]))])); assert.equal(r.synced.timed, 'lines');
  const atom = (t, b) => [...u32(b.length + 8), ...[...t].map(c => c.charCodeAt(0)), ...b], m4a = atom('ftyp', str('M4A 0000')).concat(atom('moov', atom('udta', atom('meta', [0, 0, 0, 0, ...atom('hdlr', Array(24).fill(0)), ...atom('ilst', atom('\u00a9lyr', atom('data', [0, 0, 0, 1, 0, 0, 0, 0, ...str('Apple words\nmore words')])))]))));
  r = await readLyrics(new Blob([Uint8Array.from(m4a)])); assert.equal(r.plain.lines[0].text, 'Apple words'); const le = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24], c = 'LYRICS=Flac words', vc = [...le(3), ...str('abc'), ...le(1), ...le(c.length), ...str(c)]; r = await readLyrics(new Blob([Uint8Array.from([...str('fLaC'), 132, 0, 0, vc.length, ...vc])])); assert.equal(r.plain.lines[0].text, 'Flac words');
  const lyr = 'LYRICSBEGINLYR00010Tail words', tail = [...Array(3000).fill(7), ...str(lyr), ...str(String(lyr.length).padStart(6, '0') + 'LYRICS200'), ...str('TAG'), ...Array(125).fill(0)]; r = await readLyrics(new Blob([Uint8Array.from(tail)])); assert.equal(r.plain.lines[0].text, 'Tail words'); assert.deepEqual(await readLyrics(new Blob([new Uint8Array(20)])), {});
});
test('syllables', () => {
  const s = (w, l) => syllabify(w, l).join('-'); for (const w of ['ev-ery-bod-y', 'love', 'fire', 'a-way', 'to-geth-er', "did-n't", 'beau-ti-ful', 'moth-er-fuck-er', 'run-nin', 'whisp-er', 'na-tion', 'played', 'want-ed', 'ta-ble', 'bare-ly', 'fa-ces', 'jumped', 'the', 'rhythm'.length ? 'mon-ey' : '']) assert.equal(s(w.replace(/-/g, '')), w); assert.equal(s('(Hello,'), '(Hel-lo,'); assert.equal(s('Liebe', 'de'), 'Lie-be'); assert.equal(s('corazón', 'es'), 'co-ra-zón'); assert.equal(s('forever'), 'for-ev-er'); assert.equal(s('...'), '...'); assert.equal(syllabify('24').length, 1); assert.equal(syllabify('さくら').length, 3);
});
