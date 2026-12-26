// Words along the top of the screen: from a singing chart or tags to a sheet, and from a sheet to a path the strip follows.
import test from 'node:test'; import assert from 'node:assert/strict';
import { sheetOf, sheetOfLyrics, engrave, SHEET } from '../src/lyrics/sheet.js'; import { Lyrics } from '../src/lyrics/index.js'; import { parseLrc, parsePlain } from '../src/vocals/chart/text/lrc.js';
const EM = 60, measure = (s) => s.length * 26, note = (t, dur, text, join = false) => ({ t, dur, text, join, midi: 60, kind: 'sung' });
const sheet = (lines) => ({ v: SHEET, source: 'heard', lang: 'en', lines: lines.map(ws => { const words = ws.map(([t, end, text]) => ({ t, end, text })); return { t: words[0].t, end: words.at(-1).end, words }; }) });
/** n words from t0 on, each `each` seconds long, in lines of `per`. */
const run = (t0, n, each, per = 6) => { const L = []; for (let i = 0; i < n; i++) { if (i % per === 0) L.push([]); L.at(-1).push([t0 + i * each, t0 + (i + .9) * each, 'word' + i]); } return L; };

test('syllables become words again, a held note keeps its word, only the lead is shown', () => {
  const V = { lyrics: 'heard', lang: 'en', voices: [{ notes: [note(1, .2, 'som-'), note(1.2, .2, 'bre', true), note(1.4, .3, 'ro', true), note(2, .5, 'song'), note(2.5, .5, ''), note(5, .3, 'la')], phrases: [{ t: 1, end: 3, first: 0, last: 4 }, { t: 5, end: 5.3, first: 5, last: 5 }] }, { notes: [note(1, 1, 'ooh')], phrases: [{ t: 1, end: 2, first: 0, last: 0 }] }] };
  const s = sheetOf(V); assert.deepEqual(s.lines.map(l => l.words.map(w => w.text)), [['sombrero', 'song'], ['la']]); assert.equal(s.lines[0].words[0].end, 1.7); assert.equal(s.lines[0].words[1].end, 3); assert.equal(s.source, 'heard');
});
test('nobody sings, or sings without words: a sheet without lines, no crash', () => { for (const v of [null, undefined, {}, { voices: [] }, { voices: [{ notes: [note(1, 1, ''), note(2, 1, '-')], phrases: [{ first: 0, last: 1 }] }] }]) { const s = sheetOf(v); assert.equal(s.lines.length, 0); assert.equal(s.source, 'none'); assert.equal(engrave(s, { em: EM, measure }).at(5), 0); } });
test('timed lines in tags get word times that stay in order and inside the line; text without times says so', () => {
  const s = sheetOfLyrics(parseLrc('[00:10.00]Hold the line please\n[00:12.00]Now\n[01:00.00]Late one')); const W = s.lines.flatMap(l => l.words); assert.equal(s.lines.length, 3); for (let i = 1; i < W.length; i++) assert.ok(W[i].t >= W[i - 1].end - 1e-6, `${W[i].text} starts after ${W[i - 1].text}`); assert.ok(s.lines[0].end <= 12.001); assert.ok(s.lines[1].end < 14, 'one short word does not last until the next line');
  assert.equal(sheetOfLyrics(parsePlain('just words')), null); assert.equal(sheetOfLyrics(null), null);
});
test('the word that is sung stands at the mark, in slow songs and fast rap', () => {
  for (const [name, each, most] of [['slow', .7, 1.2], ['talk', .3, 1.6], ['rap', .14, 2.6]]) { const E = engrave(sheet(run(3, 120, each)), { em: EM, measure }); let worst = 0; for (const w of E.words) worst = Math.max(worst, Math.abs(E.at((w.t + w.end) / 2) - (w.x + w.w / 2))); assert.ok(worst < most * EM * 2, `${name}: ${(worst / EM).toFixed(1)} em off`); if (process.env.SHOW) console.log(name, (worst / EM).toFixed(2), 'em at worst'); }
});
test('the strip never runs backwards and never jumps', () => {
  const E = engrave(sheet([...run(5, 30, .16), ...run(25, 20, .6), ...run(70, 40, .3)]), { em: EM, measure }); let top = 0; for (let t = 0, p = E.at(0); t < 90; t += 1 / 175) { const x = E.at(t); assert.ok(x >= p - 1e-3, 'backwards at ' + t); top = Math.max(top, (x - p) * 175); p = x; } if (process.env.SHOW) console.log('fastest', (top / EM).toFixed(1), 'em a second'); assert.ok(top < 40 * EM);
});
test('a rest: the strip waits, steps aside, and three dots count the next line in', () => {
  const E = engrave(sheet([...run(5, 6, .4), ...run(40, 6, .4)]), { em: EM, measure }), pips = E.words.filter(w => w.pip); assert.equal(pips.length, 6); assert.ok(pips[3].t > 38 && pips.at(-1).t < 40); assert.equal(E.at(15), E.at(30)); assert.ok(E.quiet(20)); assert.ok(!E.quiet(6)); assert.ok(!E.quiet(36)); assert.ok(!E.quiet(40.5)); assert.ok(E.quiet(60)); assert.ok(E.words.every((w, i) => !i || w.t >= E.words[i - 1].t && w.x > E.words[i - 1].x));
});
test('words do not overlap and lines keep their distance', () => { const E = engrave(sheet(run(2, 200, .12)), { em: EM, measure }); E.words.forEach((w, i) => { const p = E.words[i - 1]; if (p) assert.ok(w.x >= p.x + p.w + 20, w.text); }); E.lines.forEach((l, i) => { const p = E.lines[i - 1]; if (p) assert.ok(l.x >= p.x + p.w + EM); }); });

const memory = () => { const m = new Map(); return { m, get: async (s, k) => m.get(k), put: async (s, k, v) => void m.set(k, v), keys: async () => [...m.keys()] }; };
const lib = (n, more = {}) => ({ songs: Array.from({ length: n }, (_, i) => ({ id: 's' + i, kind: 'file', analyzed: true, available: true, duration: 200, lastPlayed: i, ...more[i] })), get(id) { return this.songs.find(s => s.id === id); }, getBlob: async () => new Blob([new Uint8Array(64)]) });
const V = { lyrics: 'heard', voices: [{ notes: [note(1, 1, 'hey')], phrases: [{ first: 0, last: 0 }] }] };
test('songs are worked out one by one: asked for first, then the last played, each only once, and kept', async () => {
  const store = memory(), order = [], library = lib(5, { 4: { dupeOf: 's1' }, 3: { analyzed: false } }), L = new Lyrics({ library, store, finder: { ready: async () => true, find: async (id) => { order.push(id); if (id === 's2') throw new Error('unreadable'); return id === 's1' ? null : V; } } });
  assert.equal(await L.get('s0'), null); assert.ok(L.asked); const warn = console.warn; console.warn = () => { }; while (await L.next()); console.warn = warn; assert.deepEqual(order, ['s0', 's2', 's1']); assert.ok(!L.asked);
  assert.equal((await L.get('s0')).lines[0].words[0].text, 'hey'); assert.equal((await L.get('s1')).lines.length, 0, 'an instrumental is an answer too'); const again = new Lyrics({ library, store }); assert.equal((await again.get('s0')).lines.length, 1); assert.deepEqual(await again.vocals('s0'), V);
});
test('a song that starts stops the work at once and nothing half-done is kept', async () => {
  const store = memory(), L = new Lyrics({ library: lib(1), store, finder: { ready: async () => true, find: (id, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))) } }); const p = L.next(); setTimeout(() => L.stop(), 20); assert.equal(await p, null); assert.equal(store.m.size, 0); L.finder = { ready: async () => true, find: async () => V }; assert.equal(await L.next(), 's0', 'and it is tried again later');
});
test('without the packs nothing is attempted; a chart that has a voice needs no search', async () => { const L = new Lyrics({ library: lib(1), store: memory(), finder: { ready: async () => false } }); assert.equal(await L.next(), null); assert.equal((await L.get('zz', { vocals: V })).lines.length, 1); });
