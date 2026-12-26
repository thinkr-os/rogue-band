// Bands, karaoke and phrase practice driven the way src/app.js drives a song: requests in the shape src/ui/band sends, one look per screen frame, results fetched session by session and then from the band. node --test test/band-app.test.mjs     All players are simulated.
import test from 'node:test'; import assert from 'node:assert/strict'; import { song } from './band-lib.mjs'; import { CHEATS, flat, tuneful } from './vocals-game-lib.mjs'; import { rng } from '../src/core/rng.js'; import { Band, VocalSession, bookBand, bookPart, robotFor } from '../src/game/index.js';
const eq = assert.equal, ok = assert.ok, mic = (t, v) => ({ t: t * 1000, player: 0, midi: 0, clarity: .9, level: .02, onset: 0, voiced: false, ...(v || {}) });
/** Lineup.players() of src/ui/band/lineup.js. */
const lineup = (...L) => { let neck = 0; return L.map(([part, difficulty = 'medium'], k) => ({ seat: k, place: k, part, track: part, kind: part === 'vocals' ? 'mic' : part === 'drums' ? 'camera' : 'strings', device: 'd' + k, label: '', input: part === 'guitar' || part === 'bass' ? neck++ : -1, difficulty, name: 'P' + k, color: '#fff', hex: '#fff', noFail: false })); };
/** What #begin does for a band. */
const begin = (chart, req, seed = 5) => { const band = Band.create({ chart, seed, players: req.players, fill: req.fill, modifiers: req.modifiers || [] }); return { band, sessions: band.sessions }; };
/** What tick() does. */
const tick = ({ band, sessions }, t) => { for (const s of sessions) s.update(t); band.update(t); };

test('the choice "Empty places" means what it says', () => { const c = song(), p = lineup(['guitar'], ['vocals']); eq(begin(c, { players: p, fill: 'original' }).band.seats.length, 2); const b = begin(c, { players: p, fill: 'robots' }).band; eq(b.seats.map(x => x.part + (x.ai ? '*' : '')).join(), 'guitar,vocals,bass*,drums*'); });
test('an instrument finds its player, wherever they sit', () => {
  const c = song(), { band: b } = begin(c, { players: lineup(['drums'], ['vocals'], ['guitar'], ['bass']) }), got = [[], [], [], []]; b.sessions.forEach((s, i) => { const f = s.input.bind(s); s.input = (e, t) => { got[i].push(e.type); f(e, t); }; }); b.update(1);
  b.input({ type: 'strum', player: 0, dir: 1 }, 1.1); b.input({ type: 'strum', player: 1, dir: 1 }, 1.1); b.input({ type: 'hit', player: 0, lane: 1, velocity: .8, limb: 'L', conf: 1 }, 1.1); b.input({ type: 'hit', player: 1, lane: 1, velocity: .8, limb: 'L', conf: 1 }, 1.2); assert.deepEqual(got, [['hit', 'hit'], [], ['strum'], ['strum']]);
  const two = begin(c, { players: lineup(['drums'], ['vocals']) }).band; two.update(1); for (let i = 0; i < 4; i++) two.sessions[1].villainy.gain(.25, two.sessions[1].now); ok(two.state.starReady); two.input({ type: 'strum', player: 0, dir: 1 }, 1.1); two.input({ type: 'star', player: 0 }, 1.1); two.update(2); ok(two.state.starActive, 'the star key of a keyboard nobody plays opens the tank');
  two.lost(1); two.input({ type: 'fret', player: 0, mask: 3 }, 2); two.input({ type: 'fret', player: 7, mask: 3 }, 2);   // nobody's, while everything stands still
});
test('how somebody likes to play comes along: tilt, whammy slam, how far they look ahead', () => {
  const c = song(), handling = { tiltDeploys: false, whammySlam: false, lookahead: 2 }, b = Band.create({ chart: c, players: lineup(['guitar'], ['vocals']), handling }), free = Band.create({ chart: c, players: lineup(['guitar'], ['vocals']) }); for (const x of [b, free]) { x.update(1); for (let i = 0; i < 4; i++) x.sessions[1].villainy.gain(.25, x.sessions[1].now); x.input({ type: 'tilt', player: 0, active: true, value: 1 }, 1.1); x.update(1.5); }
  eq(b.sessions[0].whammySlam, false); eq(b.sessions[0].lookahead, 2); ok(!b.state.starActive); ok(free.state.starActive);
});
test('a whole night: results asked for twice are the same results, and the books take them', () => {
  const c = song(), A = begin(c, { players: lineup(['guitar'], ['drums', 'easy'], ['vocals']), fill: 'robots' }), B = begin(c, { players: lineup(['guitar'], ['drums', 'easy'], ['vocals']), fill: 'robots' }), T = [];
  for (const x of [A, B]) { x.band.seats.forEach((s, i) => { if (!s.ai) robotFor(x.sessions[i], { skill: .85, seed: 9 + i }); }); for (let i = -192; i / 60 < c.duration + .5; i++) { const t = performance.now(); if (x === A) tick(x, i / 60); else x.band.update(i / 60); if (x === A && i > 0) T.push(performance.now() - t); } }
  const each = A.sessions.map(s => s.finish()), r = A.band.finish(), q = B.band.finish(); eq(each.length, 4); ok(r.completed && r.stars >= 3); eq(flat(r), flat(q), 'looking more often changes nothing'); r.players.forEach((p, i) => { eq(p.score, each[i].score); eq(p.hits, each[i].hits); eq(p.percent, each[i].percent); ok(p.ai ? p.award === null : p.award?.text); });
  const book = {}, news = bookBand(book, r, { at: 1 }); eq(news.players.length, 4); ok(news.players.slice(0, 3).every(n => n[0].text)); eq(news.players[3].length, 0); ok(news.band[0].text); eq(JSON.stringify(JSON.parse(JSON.stringify(book))), JSON.stringify(book)); T.sort((a, b) => a - b); const mean = T.reduce((a, b) => a + b) / T.length; console.log(`# the way app.js looks at a band (every session, then the band): mean ${mean.toFixed(3)} ms, 99% ${T[Math.floor(T.length * .99)].toFixed(3)} ms a frame`); ok(mean < 1);
});
test('a band thrown out: one fail from the band, none from its players, and the results say when', () => {
  const c = song(), x = begin(c, { players: lineup(['guitar', 'expert'], ['vocals', 'expert']) }); let fails = 0, own = 0, at = 0; x.band.on('fail', e => { fails++; at = e.at; }); for (const s of x.sessions) s.on('fail', () => own++); for (let i = -60; i / 60 < c.duration && !fails; i++) tick(x, i / 60); eq(fails, 1); eq(own, 0); x.sessions.map(s => s.finish()); const r = x.band.finish(); ok(r.failed && !r.completed); eq(r.failedAt, at); ok(r.players.every(p => p.failed)); const book = {}; bookBand(book, r); ok(!Object.keys(book.parts || {}).length && !Object.keys(book.bands || {}).length);
});
test('karaoke: one voice alone, with career records', () => {
  const c = song(), p = { seat: 0, part: 'vocals', track: 'vocals', difficulty: 'medium', voice: 'any', key: 0, noFail: false, name: 'You' }, s = new VocalSession({ chart: c, difficulty: p.difficulty, voice: p.voice, key: p.key, mode: 'karaoke', assist: { noFail: p.noFail }, seed: 4 }), v = tuneful(c); let k = -100;
  for (let i = -60; i / 60 < c.duration + .5; i++) { for (; k / 100 < i / 60 - .06; k++) s.frame(mic(k / 100, v(k / 100)), k / 100); s.update(i / 60); } const r = s.finish(); ok(r.completed && r.percent > 95 && r.vocals, r.percent); ok(bookPart({}, r)[0].text.includes('vocals'));
});
/** The span src/ui/band/phrase.js asks for, and what #seek and tick() do with it. */
test('rehearsing a line: round and round, every pass counted on its own', () => {
  const c = song(), L = c.vocals.voices[0].phrases[2], good = tuneful(c), bad = CHEATS.silence(rng('x'));
  for (const after of [.1, .3, .7]) for (const ranged of [false, true]) {   // the next line may follow closely
    const pr = { start: Math.max(0, L.t - 1), end: L.end + after }, range = ranged ? { from: pr.start, to: pr.end } : null;
    const s = new VocalSession({ chart: c, difficulty: 'medium', mode: 'practice', range, assist: { noFail: true } }), got = [];
    for (const v of [good, bad, good]) { s.seek(pr.start); let k = Math.floor((pr.start - .5) * 100); for (let i = 0; ; i++) { const t = pr.start - .5 + i / 60; if (t >= pr.end) break; for (; k / 100 < t - .06; k++) s.frame(mic(k / 100, v(k / 100)), k / 100); s.update(t); } got.push(s.finish()); }
    eq(got.map(r => r.percent > 90 ? 'good' : r.percent < 5 ? 'bad' : r.percent).join(), 'good,bad,good', `${after} ${ranged}`); eq(got.map(r => r.judged).join(), '1,1,1'); if (range) eq(got[0].total, 1);
  }
});
