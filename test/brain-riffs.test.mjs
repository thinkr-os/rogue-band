// Riffs: in key, on the grid, higher frets sound higher, playable for the level, about what was asked. The book, the generator, the drills, song passages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOK, BOOK_GROUPS, bookRiff } from '../src/training/brain/book.js';
import { HANDS, eventsOf, fit, makeRiff, paceAt, variations } from '../src/training/brain/generator.js';
import { STYLES, STYLE_IDS } from '../src/training/brain/styles.js';
import { facetShare, peakPace, print, riffArrays, shorthand } from '../src/training/brain/notation.js';
import { SCALES, inScale, tonicOf } from '../src/training/brain/theory.js';
import { single, top } from '../src/training/brain/features.js';
import { drill, canMove } from '../src/training/brain/drills.js';
import { passagesWith, songRiffs, steppingStones, widen } from '../src/training/brain/passages.js';
import { Memory } from '../src/training/brain/memory.js';
import { Combos, scan, STAGES } from '../src/training/brain/combos.js';
import { Skills } from '../src/training/brain/skills.js';
import { popcount5 } from '../src/core/math.js';
import { arraysOf, demoCharts, parseGram } from './brain-sim.mjs';

/** Everything any riff in the Woodshed has to satisfy. */
function sound(r, { hands = null, dense = 14, loose = 0 } = {}) {
  const who = `${r.id} ${r.name}`, len = r.bars * r.beatsPerBar * 60 / r.bpm; assert.ok(r.notes.length >= 2, `${who} has notes`); assert.equal(r.pitches.length, r.notes.length, who); assert.ok(r.name && r.key && r.bars >= 1 && r.bars <= 8 && r.bpm > 40 && r.bpm < 230, who);
  let last = -1; r.notes.forEach((n, i) => { assert.ok(n.t > last - 1e-9 && n.t < len - .01, `${who}: note ${i} at ${n.t}`); if (i) assert.ok(n.t - last > 1 / dense, `${who}: ${(n.t - last).toFixed(3)} s between notes ${i - 1} and ${i}`); last = n.t; assert.ok(n.lanes >= 0 && n.lanes < 32 && n.kind >= 0 && n.kind < 4 && n.dur >= 0 && n.t + n.dur < len + .02, `${who} note ${i}`); assert.ok(r.pitches[i].length && r.pitches[i].every(p => Number.isInteger(p) && p > 20 && p < 100), `${who} pitch ${r.pitches[i]}`); if (n.kind === 1) assert.ok(i && r.notes[i - 1].lanes !== n.lanes, `${who}: a hammer-on needs somewhere to come from (${i})`); if (hands) { assert.ok(!n.lanes || top(n.lanes) < hands.nL, `${who}: lane ${top(n.lanes)}`); assert.ok(popcount5(n.lanes) <= hands.chord, `${who}: chord`); assert.ok(hands.hopo || n.kind !== 1, `${who}: hopo`); } });
  // higher fret, higher note: neighbours in time never contradict each other more than a position change would explain
  let up = 0, wrong = 0; for (let i = 1; i < r.notes.length; i++) { const a = r.notes[i - 1].lanes, b = r.notes[i].lanes; if (!single(a) || !single(b) || a === b) continue; up++; const d = Math.sign(top(b) - top(a)), p = r.pitches[i], q = r.pitches[i - 1]; if (d !== Math.sign(p[0] - q[0]) && d !== Math.sign(p.at(-1) - q.at(-1))) wrong++; }   // on fewer frets a chord may still ring in full: then its top note counts assert.ok(wrong <= up * loose, `${who}: ${wrong} of ${up} moves go the wrong way`);
}
const offKey = (r) => { const t = tonicOf(r.key), s = r.scale in SCALES ? r.scale : 'minor'; let bad = 0; r.pitches.forEach(p => { if (!inScale(p[0], t, s)) bad++; }); return bad; };

test('the book: at least sixty riffs, each named, sound and different', () => {
  assert.ok(BOOK.length >= 60, `${BOOK.length}`); assert.equal(new Set(BOOK.map(b => b.id)).size, BOOK.length); assert.equal(new Set(BOOK.map(b => b.name)).size, BOOK.length); const seen = new Set(); for (const b of BOOK) { const r = bookRiff(b.id); sound(r, { loose: r.loose ? .25 : .1 }); assert.equal(r.source, 'book'); assert.ok(b.blurb.length > 15 && b.technique && STYLES[b.style], b.id); const sig = shorthand(r); assert.ok(!seen.has(sig)); seen.add(sig); const off = offKey(r); assert.ok(off <= r.notes.length * .12, `${b.name}: ${off} of ${r.notes.length} outside the key`); assert.ok(print(r).length > 100); }
  assert.ok(BOOK_GROUPS.length >= 15, BOOK_GROUPS.join()); assert.ok(new Set(BOOK.map(b => b.style)).size >= 9); assert.ok(STYLE_IDS.length >= 9); assert.equal(bookRiff('nope'), null);
});
test('book riffs are about their technique', () => { const need = { trill: ['trill', .2], 'pull-off': ['hopo:down', .2], 'hammer-on': ['hopo:up', .2], chug: ['repeat', .35] }; for (const [k, [f, share]] of Object.entries(need)) { const g = BOOK.filter(b => b.technique === k), s = g.map(b => bookRiff(b.id).share[f] || 0); assert.ok(g.length >= 2, k); assert.ok(s.reduce((a, b) => a + b, 0) / s.length >= share, `${k}: ${s.map(x => x.toFixed(2))}`); } for (const b of BOOK) assert.ok(b.techniques.length, b.name); });
test('book riffs fit every difficulty', () => { for (const d of Object.keys(HANDS)) for (const b of BOOK) sound(fit(bookRiff(b.id), d), { hands: HANDS[d], loose: .34 }); });

test('generated riffs: every style, level and difficulty is playable and in key', () => {
  let n = 0, off = 0, all = 0, fast = 0; for (const style of STYLE_IDS) for (const d of Object.keys(HANDS)) for (const level of [.15, .45, .75]) { const r = makeRiff({ style, difficulty: d, level, seed: ++n * 31, tries: 10 }); sound(r, { hands: HANDS[d], loose: .2 }); off += offKey(r); all += r.notes.length; if (peakPace(r) > Math.max(paceAt(level), 2.4) * 1.12) fast++; } assert.ok(off / all < .04, `${off} of ${all} outside the key`); assert.ok(fast <= n * .04, `${fast} of ${n} faster than asked`);
});
test('the same seed gives the same riff, another seed another one', () => { const o = { facets: ['hopo:down'], level: .5, style: 'metal', seed: 7 }, a = makeRiff(o), b = makeRiff(o), c = makeRiff({ ...o, seed: 8 }); assert.deepEqual(a.notes, b.notes); assert.deepEqual(a.pitches, b.pitches); assert.notDeepEqual(a.notes, c.notes); });
test('riffs are about what was asked', () => {
  const want = { 'lane:O': .3, 'move:BO': .14, 'swap:RY': .3, 'jump:3': .22, 'chord': .4, 'chord:change': .2, 'hopo:up': .25, 'hopo:down': .25, 'trill': .3, 'repeat': .4, 'rhythm:triplet': .4, 'rhythm:16': .3, 'rhythm:offbeat': .2, 'rhythm:sync': .15, 'open': .2, 'stream:12': .4 };
  for (const [f, share] of Object.entries(want)) { let s = 0, base = 0; const N = 6; for (let i = 0; i < N; i++) { s += (makeRiff({ facets: [f], level: .55, seed: 11 * i + 3, style: STYLE_IDS[i % STYLE_IDS.length] }).share[f] || 0) / N; base += (makeRiff({ level: .55, seed: 11 * i + 3, style: STYLE_IDS[i % STYLE_IDS.length] }).share[f] || 0) / N; } assert.ok(s >= share * .8, `${f}: ${s.toFixed(2)} of the notes, wanted ${share}`); assert.ok(s > base * 1.25, `${f}: ${s.toFixed(2)} against ${base.toFixed(2)} in riffs about nothing`); }
});
test('riffs have a shape: something comes back, not everything, and they end at home', () => {
  let again = 0, same = 0, home = 0, n = 0; for (let seed = 1; seed <= 40; seed++) { const r = makeRiff({ level: .5, seed, style: STYLE_IDS[seed % STYLE_IDS.length], bars: 4 }), bars = Array.from({ length: 4 }, (_, b) => shorthand(r).split(' | ')[b]), head = bars.map(b => b.slice(0, Math.floor(b.length / 2))); n++; if (new Set(head).size < 4) again++; if (new Set(bars).size === 1) same++; const t = tonicOf(r.key), first = r.pitches[0][0]; if ((r.pitches.at(-1)[0] - t) % 12 === 0 || (first - t) % 12 === 0) home++; } assert.ok(again / n > .6, `${again} of ${n} bring something back`); assert.ok(same / n < .15, `${same} of ${n} are one bar four times`); assert.ok(home / n > .85, `${home} of ${n} start or end at home`);
});
test('variations are relatives, not copies', () => { for (const seed of [1, 2, 3, 4, 5, 6]) { const r = makeRiff({ level: .5, seed, style: STYLE_IDS[seed] }), v = variations(r, 3, { seed }); assert.ok(v.length >= 2); const sigs = new Set([shorthand(r), ...v.map(shorthand)]); assert.equal(sigs.size, v.length + 1); for (const x of v) { sound(x, { hands: HANDS.hard }); const A = new Set(r.at.map(a => a.toFixed(2))), k = x.at.filter(a => A.has(a.toFixed(2))).length; assert.ok(k / x.at.length > .5, `shares ${k} of ${x.at.length} places`); } } });

const comboOf = (s, gap, extra = {}) => { const c = new Combos(new Memory({ now: () => 2e12 })); const v = c.adopt(parseGram(s).map((n, i) => ({ lanes: n.lanes, kind: n.kind, gapMs: i ? gap : 0 }))); return { ...v, ...extra, key: c.records[0].key }; };
test('drills contain the very pattern, at the pace asked for, at every stage', () => {
  for (const g of ['G B O', 'Y R', 'RY YB', 'O Bh Yh', 'G Rh G', 'B Y R G', 'open R Y']) for (const how of ['late', 'uncaught', 'wrong', 'nostrum', 'stuck', 'early']) for (const stage of STAGES.slice(0, 5)) for (const pace of [2.2, 4.5, 7]) {
    const c = comboOf(g, 150, { fails: { index: parseGram(g).length - 1, how, instead: null, share: 1 } }); if (stage === 'moved' && !canMove(c)) continue; const r = drill(c, { stage, pace, seed: 5, style: STYLE_IDS[(g.length + stage.length) % STYLE_IDS.length] }); sound(r, { loose: .4 }); const A = riffArrays(r); let n = 0, k = 0, sum = 0; scan(A, new Map([[c.key, 1]]), (_, i) => { n++; if (A.gap[i]) { sum += 1000 / A.gap[i]; k++; } }); assert.ok(n >= 1, `${g} ${stage} ${pace}: not in ${shorthand(r)}`); assert.ok(Math.abs(Math.log2(sum / k / pace)) < .42, `${g} ${stage}: ${(sum / k).toFixed(1)} instead of ${pace}`); assert.ok(r.crit.length >= 1 && r.crit.every(i => i < r.notes.length), `${g} ${stage} knows which notes count`);
  }
});
test('song passages: whole bars of the real thing, the deciding ones first, repeats counted once', () => {
  const m = new Memory({ now: () => 2e12 }), c = new Combos(m), s = new Skills(m, c); let odd = 0, twins = 0; for (const chart of demoCharts()) for (const d of ['easy', 'hard', 'expert']) {
    const A = arraysOf(chart, d), R = songRiffs(chart, d, s, { arrays: A }); assert.ok(R.length >= 2, `${chart.songId} ${d}`); let w = 0, prev = 2; for (const r of R) { assert.equal(r.source, 'song'); assert.equal(r.song.songId, chart.songId); assert.ok(r.song.end > r.song.start && r.song.end <= chart.duration + .1); assert.ok(r.bars >= 1 && r.bars <= 4 && r.name); r.index.forEach((i, k) => assert.ok(Math.abs(A.notes[i].t - r.song.start - r.notes[k].t) < .012 && A.notes[i].lanes === r.notes[k].lanes, 'aligned with the recording')); w += r.weight; assert.ok(r.weight <= prev * 1.6); prev = r.weight; } assert.ok(w <= 1.001); assert.equal(new Set(R.map(r => r.id)).size, R.length);
    const wide = widen(R[0], chart, { arrays: A }); assert.ok(wide.bars > R[0].bars && wide.notes.length > R[0].notes.length); for (const q of steppingStones(R[0], s, { difficulty: d })) { sound(q, { loose: .4 }); assert.equal(q.source, 'generated'); }
    const twin = steppingStones(R[0], s, { difficulty: d }).find(q => q.stone === 'twin'); assert.ok(twin); const a = twin.notes.map(n => n.lanes).join(), b = R[0].notes.map(n => n.lanes).join(); if (a !== b) odd++; assert.ok(twin.notes.length >= R[0].notes.length * .8); twins++;
  }
  assert.ok(odd <= twins * .3, `${odd} of ${twins} twins are not note for note`);
});
test('passages with a combination in them', () => { const m = new Memory({ now: () => 2e12 }), c = new Combos(m), chart = demoCharts()[0], A = arraysOf(chart, 'hard'); let g = null; for (let i = 2; i < A.n && !g; i++) if (A.gap[i] && A.gap[i - 1] && A.gap[i] < 500 && single(A.lanes[i]) && A.lanes[i] !== A.lanes[i - 1]) g = [A.lanes[i - 1], A.lanes[i]]; c.adopt(g.map((lanes, i) => ({ lanes, kind: 0, gapMs: i ? 200 : 0 }))); const h = c.inChart(chart, 'hard')[0]; assert.ok(h?.count > 0); const P = passagesWith(chart, h.at, { arrays: A, n: 2 }); assert.ok(P.length); for (const p of P) { assert.ok(p.crit.length); assert.ok(p.focus.length >= 2); } });
