// The line-up from the join screen, handed to the real band rules, and what comes back for the results page. node --test test/ui-band-handover.test.mjs     The players are simulated.
import test from 'node:test'; import assert from 'node:assert/strict';
import { song } from './band-lib.mjs'; import { Band, robotFor } from '../src/game/index.js'; import { LineUp } from '../src/ui/band/lineup.js'; import { awardsOf, headline } from '../src/ui/band/awards.js';
const sit = (...who) => { const L = new LineUp({ you: 'Vane' }); for (const [kind, part, device] of who) { const r = L.sit({ kind, device: device || kind }); r.seat.part = part; } return L.players(); };
/** Everybody played by a machine for the first `end` seconds of the song. */
const night = (players, { fill = [], end = 1e9, skill = .9 } = {}) => { const chart = song(), b = Band.create({ chart, seed: 3, players, fill }); b.seats.forEach((x, i) => { b.rivals[i] ??= robotFor(x.session, { skill, seed: 5 + i }); }); for (let t = 0; t < Math.min(end, chart.duration + 2); t += 1 / 60) b.update(t); return b; };

test('a drummer first and a guitar second: the guitar\'s buttons reach the guitarist, drum hits the drummer', () => {
  const P = sit(['drums', 'drums'], ['strings', 'guitar', 'pad:1'], ['mic', 'vocals'], ['strings', 'bass', 'pad:2']), b = Band.create({ chart: song(), seed: 3, players: P }); assert.deepEqual(P.map(p => p.part), ['drums', 'guitar', 'vocals', 'bass']); assert.deepEqual(P.map(p => p.input), [-1, 0, -1, 1]);
  assert.deepEqual([{ type: 'strum', player: 0 }, { type: 'fret', player: 1 }, { type: 'hit', player: 0 }].map(e => b.whose(e)), [1, 3, 0]); assert.deepEqual(b.seats.map(s => s.name), P.map(p => p.name)); assert.equal(new Set(b.seats.map(s => s.name)).size, 4);
});
test('four people play to the end: every number the results page prints is there, and everybody gets an award', () => {
  const b = night(sit(['strings', 'guitar', 'pad:1'], ['strings', 'bass', 'pad:2'], ['drums', 'drums'], ['mic', 'vocals'])), w = b.finish(); assert.equal(w.players.length, 4); assert.ok(headline(w, 1)); for (const k of ['score', 'stars', 'unisons', 'lockedSeconds', 'harmonies', 'starUses', 'saves', 'downs']) assert.ok(Number.isFinite(w[k]), k);
  for (const p of w.players) assert.ok(p.percent > 60 && p.hits > 5, `${p.part} really played: ${p.percent}`); for (const p of w.players) for (const k of ['percent', 'hits', 'total', 'bestStreak', 'points', 'share', 'downs', 'saves']) assert.ok(Number.isFinite(p[k]), `${p.part} ${k}`); const A = awardsOf(w.players); assert.ok(A.every(a => a?.name && a.text && !/undefined|NaN/.test(a.text)), JSON.stringify(A));
});
for (const [fill, extra] of [['original', 0], ['robots', 3], [[], 0]]) test(`nobody there for the other parts: fill ${JSON.stringify(fill)}`, () => { const b = night(sit(['strings', 'guitar', 'pad:1']), { fill, end: 5 }), w = b.finish(); assert.equal(w.players.filter(p => p.ai).length, extra); assert.equal(awardsOf(w.players).filter(Boolean).length, 1); });
test('three microphones: three voices, each its own', () => { const b = Band.create({ chart: song(), seed: 3, players: sit(['mic', 'vocals', 'a'], ['mic', 'vocals', 'b'], ['mic', 'vocals', 'c']) }); assert.ok(b.sessions.every(s => s.frame)); assert.equal(new Set(b.sessions).size, 3); });
