// The singing lane without a screen: engraving, layout, colours. node --test test/vocal-lane.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { LANE_HEX, LANE_HEX_CB, OPEN_HEX, BRAND } from '../src/core/palette.js';
import { SINGERS } from '../src/render/vocals/colours.js';
import { bandLayout, vocalLayout } from '../src/render/vocals/layout.js';
import { boardToScreen, highwayLayout } from '../src/render/highway/layout.js';
import { clean, engrave, layoutNeeds, spread, wordless } from '../src/render/vocals/score.js';
import { verdictOf } from '../src/render/vocals/singers.js';
import { makeSong } from './vocal-lane-song.mjs';

const measure = (t) => [...t].length * .43, SONGS = ['show', 'rap', 'scripts', 'nowords', 'duet', 'long'], ASPECTS = [1.6, 16 / 9, 2.0, 3440 / 1440, 32 / 9];
const make = (kind, aspect = 16 / 9, boards = 1) => { const c = makeSong(kind), n = layoutNeeds(c.vocals), layout = vocalLayout({ aspect, boards, words: n.words, upper: n.upper }); return { c, n, layout, E: engrave(c.vocals, { layout, measure }) }; };

test('words and bubbles never touch, and stay close to their moment', () => {
  for (const k of SONGS) for (const boards of [0, 2]) {
    const { E } = make(k, 16 / 9, boards), rows = {}; for (const o of [...E.texts, ...E.bubbles]) (rows[o.row + (o.spoken ? 'b' : 't')] ??= []).push(o); const off = [];
    for (const r of Object.values(rows)) { r.sort((a, b) => a.x - b.x); for (let i = 1; i < r.length; i++) assert.ok(r[i].x >= r[i - 1].x + r[i - 1].box - 1e-6, `${k}: "${r[i - 1].text}" runs into "${r[i].text}"`); for (const o of r) off.push(Math.abs(o.x - o.t0 * E.speed) / E.speed); }
    if (!off.length) continue; off.sort((a, b) => a - b); assert.ok(off[Math.floor(off.length * .9)] < .20, `${k}: 90% of the words within 0.2 s, got ${off[Math.floor(off.length * .9)].toFixed(3)}`); assert.ok(off.at(-1) < .45, `${k}: worst ${off.at(-1).toFixed(3)} s`);
  }
});
test('every tube starts and ends with its note and fits the pitch area', () => {
  for (const k of SONGS) { const { E, layout: L } = make(k); for (const u of E.tubes) { const a = (u.x0 - L.r) / E.speed, b = (u.x1 + L.r) / E.speed; assert.ok(Math.abs(a - u.t0) < .012 || u.t1 - u.t0 < 2 * L.r / E.speed, 'start'); assert.ok(b >= u.t1 - .012, 'end'); assert.ok(u.lo >= -L.pitch.usable / 2 - 1e-6 && u.hi <= L.pitch.usable / 2 + 1e-6); assert.ok(u.first + u.count <= E.points); } }
});
test('a slide is drawn as a slide, vibrato is calmed', () => {
  const note = (curve) => ({ voices: [{ notes: [{ t: 1, dur: 1, midi: 60, text: 'a', kind: 'sung', curve }], phrases: [] }] }), L = vocalLayout({}), of = (c) => { const E = engrave(note(c), { layout: L, measure }), u = E.tubes[0]; return { E, u, k: E.windows[0].k, ys: E.curve.slice(u.first, u.first + u.count) }; };
  const s = of([[0, 0], [.4, 0], [.6, 400], [1, 400]]); assert.ok(Math.abs((s.ys.at(-1) - s.ys[0]) / s.k - 4) < .1); const steps = [...s.ys].map((y, i) => i ? y - s.ys[i - 1] : 0); assert.ok(Math.min(...steps) > -1e-6 && Math.max(...steps) / s.k < .35, 'smooth and monotonic');
  const v = of(Array.from({ length: 101 }, (_, i) => [i / 100, 60 * Math.sin(i / 100 * 2 * Math.PI * 5.5)])), mid = v.ys.slice(20, 80); assert.ok((Math.max(...mid) - Math.min(...mid)) / v.k < .6, 'half of the 1.2 semitones at most');
});
test('a tube never changes height once it is on screen: neighbours share a window when they fit', () => { const { E } = make('show'), w = E.windows; assert.ok(w.length > 4); for (let i = 1; i < w.length; i++) assert.equal(w[i].t, w[i - 1].end); assert.equal(w[0].mid, w[1].mid); });
test('harmonies: the same words once, other words in a row of their own', () => {
  const { E, n } = make('show'), texts = E.texts.filter(o => o.voice > 0); assert.equal(n.upper, true); assert.deepEqual(texts.map(o => o.text), ['ooh', 'all', 'night']); assert.ok(texts.every(o => o.row === 'upper')); assert.equal(E.tubes.filter(u => u.voice === 1).length > 10, true);
  const d = make('duet'); assert.equal(d.n.upper, true); assert.ok(d.E.bubbles.every(b => b.row === 'upper'), 'bubbles do not cover the tubes of a singer'); assert.equal(make('scripts').n.upper, false);
});
test('text: syllables, held notes, joined writing, order of right-to-left lines', () => {
  assert.equal(clean(' -lu- '), 'lu'); assert.equal(clean('+'), ''); assert.equal(clean('<b>^né#'), 'bné'); assert.equal(clean('e\u0301'), '\u00e9');
  const { E } = make('show'), word = E.texts.filter(o => ['un', 'for', 'get', 'ta', 'ble'].includes(o.text)); assert.equal(word.length, 5); assert.ok(word.at(-1).t1 - word.at(-1).t0 > .9, 'the last syllable lasts through the notes that carry it on');
  const s = make('scripts').E, ar = s.texts.filter(o => /[\u0600-\u06ff]/.test(o.text)); assert.ok(ar.some(o => o.text === 'ليل') && ar.every(o => !o.dash)); const line = s.lines.find(l => l.parts.some(p => p.text === 'ليل')); assert.ok(line.parts[0].x > line.parts.at(-1).x, 'first word on the right');
  const de = s.lines.find(l => l.parts.length > 9); assert.ok(de.w <= 16 / 9 - .3, 'the longest word fits its line');
});
test('spread keeps order and moves things as little as it can', () => { const a = spread([{ want: 0, room: 2 }, { want: 1, room: 2 }, { want: 8, room: 1 }]); assert.ok(Math.abs(a[0].x + .5) < 1e-9 && Math.abs(a[1].x - 1.5) < 1e-9 && a[2].x === 8); });
test('broken charts are drawn as far as they make sense', () => { for (const v of [{ voices: [] }, { voices: [{}] }, { voices: [{ notes: [{ t: NaN }, { t: 2 }, { t: 1, midi: 60 }, { t: 1.05, dur: -1, midi: 1e9, text: null }] }] }, null]) { const n = layoutNeeds(v), E = engrave(v, { layout: vocalLayout({ words: n.words }), measure }); assert.ok(E.windows.length && Number.isFinite(E.speed)); } });
test('an 80-minute mix is engraved in the blink of an eye', () => { const c = makeSong('long'), L = vocalLayout({}); const t = performance.now(), E = engrave(c.vocals, { layout: L, measure }), ms = performance.now() - t; assert.ok(E.bubbles.length > 10000); assert.ok(ms < 400, ms + ' ms'); });

test('the band fits every screen: lane, cards and boards never overlap', () => {
  // two boards are the highway's own framing: on 16:10 at the flattest tilt the glow beside their rails may touch
  for (const aspect of ASPECTS) for (const boards of [0, 1, 2, 3]) for (const tilt of [0, .5, 1]) for (const upper of [false, true]) for (const textSize of [1, 1.25]) {
    const B = bandLayout({ aspect, boards, tilt, upper, textSize }), at = `${aspect.toFixed(2)} × ${boards} tilt ${tilt}${upper ? ' two rows' : ''} text ${textSize}`; assert.ok(B.lane.h <= (boards ? .32 : .52), `${at} lane ${B.lane.h}`); let edge = 0; assert.equal(B.boards.length, boards); assert.equal(B.keepOut.length, boards);
    for (const k of B.keepOut) { assert.ok(k[3] >= edge - (boards === 2 ? .022 : 1e-6), `${at} boards apart ${k[3] - edge}`); edge = k[4]; assert.ok(k[2] >= B.lane.h + .02, at + ' far end below the lane'); } if (boards !== 2) assert.ok(edge <= 1.0001, `${at} leaves the screen`);
    if (B.strip) assert.ok(B.strip.y > B.lane.h && B.strip.y + B.strip.h < B.cards[0].y, at + ' strip');
    B.cards.forEach((c, i) => { assert.ok(c.y >= B.lane.h && c.y + c.h <= B.keepOut[i][2] + 1e-6 && c.h > .055, at + ' card'); assert.ok(c.x >= 0 && c.x + c.w <= 1 && (!i || c.x >= B.cards[i - 1].x + B.cards[i - 1].w)); });
  }
});
test('the neck stays the original neck: one and two boards as the highway frames them, three the same shape in another size', () => {
  for (const aspect of ASPECTS) for (const tilt of [0, .5]) { for (const [n, mode] of [[1, 'solo'], [2, 'duo']]) { const B = bandLayout({ aspect, boards: n, tilt }), H = highwayLayout({ aspect, mode, tilt }); assert.equal(B.tilt, tilt); assert.deepEqual(B.boards, H.boards); B.keepOut.forEach((k, i) => k.forEach((v, q) => assert.ok(Math.abs(v - H.keepOut[i][q]) < 1e-9))); }
    const one = highwayLayout({ aspect: 3, mode: 'solo', tilt }).boards[0]; for (const v of bandLayout({ aspect, boards: 3, tilt }).boards) { assert.ok(v.strikeY >= one.strikeY && v.strikeY < one.strikeY + (aspect < 1.7 ? .08 : tilt ? .02 : .05), 'strike line ' + v.strikeY); assert.ok(boardToScreen(v, 0, 0, -2.2).y > 1, 'the neck runs out of the window'); // every point of the board is the solo point, scaled about the middle of the strike line
      for (const [x, y, d] of [[-2, 0, 0], [2, 0, 21], [1, .3, 8], [0, 0, -2]]) { const p = boardToScreen(v, x, y, d), q = boardToScreen(one, x, y, d); assert.ok(Math.abs((p.x - v.cx) * aspect - (q.x - .5) * 3 * v.scale) < 1e-9 && Math.abs(p.y - v.strikeY - (q.y - one.strikeY) * v.scale) < 1e-9); } } }
});
test('rows of the lane are stacked without gaps or overlaps', () => { for (const aspect of ASPECTS) for (const boards of [0, 3]) for (const upper of [false, true]) for (const textSize of [.8, 1, 1.25]) { const L = vocalLayout({ aspect, boards, upper, textSize }), rows = [L.upper, L.pitch, L.words, L.next].filter(Boolean); for (let i = 1; i < rows.length; i++) assert.ok(Math.abs(rows[i].y - rows[i - 1].y - rows[i - 1].h) < 1e-9); assert.ok(L.bottom > rows.at(-1).y + rows.at(-1).h - 1e-9 && L.now > L.fade[1] && L.ahead > 2.1); } });

// ---- colours. OKLab distance; colour blindness after Machado et al. 2009, severity 1
const lin = (v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, rgb = (h) => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const EYES = { normal: null, protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998], deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.011820, .042940, .968881], tritan: [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .303900] };
const lab = (c, m) => { const [r, g, b] = m ? [0, 3, 6].map(i => Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])) : c, l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), q = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * q - .0040720468 * s, 1.9779984951 * l - 2.428592205 * q + .4505937099 * s, .0259040371 * l + .7827717662 * q - .808675766 * s]; };
const far = (a, b, m) => { const x = lab(rgb(a), m), y = lab(rgb(b), m); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
test('singers can be told apart by everybody, and from frets, open notes and Villainy', () => {
  for (const [k, m] of Object.entries(EYES)) for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(far(SINGERS[i].hex, SINGERS[j].hex, m) > .12, `${SINGERS[i].id}/${SINGERS[j].id} ${k} ${far(SINGERS[i].hex, SINGERS[j].hex, m).toFixed(3)}`);
  for (const s of SINGERS) for (const h of [...LANE_HEX, ...LANE_HEX_CB, OPEN_HEX, BRAND.venom]) assert.ok(far(s.hex, h) > .09, `${s.id} ${h} ${far(s.hex, h).toFixed(3)}`); assert.equal(new Set(SINGERS.map(s => s.shape)).size, 3);
});
test('verdicts', () => { assert.equal(verdictOf({ verdict: 'perfect' }), 'Perfect'); assert.equal(verdictOf({ verdict: 'miss' }), 'Missed'); assert.equal(verdictOf({ pct: .85 }), 'Great'); assert.equal(verdictOf({}), null); });
test('words switched off: no word is laid out, the tubes stay where they were, the lane is lower', () => {
  for (const k of ['show', 'duet', 'rap', 'scripts']) {
    const { c, E, layout } = make(k), L = vocalLayout({ aspect: 16 / 9, boards: 1, words: false }), Q = engrave(wordless(c.vocals), { layout: L, measure });
    assert.equal(Q.texts.length, 0, k); assert.equal(Q.lines.length, 0, k); assert.ok(Q.bubbles.every(b => !b.text), k); assert.equal(Q.tubes.length, E.tubes.length, k); assert.ok(L.bottom < layout.bottom - .08, k); assert.equal(Q.hasWords, false, k);
  }
});
