import test from 'node:test'; import assert from 'node:assert/strict';
import { play, n, chartOf, autoplay, randomChart } from './game-lib.mjs';
import { fakeChart } from './lib/fakeChart.js';
import { GameSession, MODIFIERS, MODIFIER_LIST, resolveModifiers, modifiersClash } from '../src/game/index.js';
import * as T from '../src/game/transforms.js';
import { topLane } from '../src/game/notes.js';
import { rng } from '../src/core/rng.js';
import { KIND } from '../src/core/types.js';
const eq = assert.equal, ok = assert.ok, near = (a, b, e = 1e-6) => ok(Math.abs(a - b) <= e, `${a} vs ${b}`), span = (m) => m ? topLane(m) - topLane(m & -m) : 0;
const row = (k, gap = .5) => Array.from({ length: k }, (_, i) => n('R', 1 + i * gap)), build = (notes, modifiers, o = {}) => new GameSession({ chart: Array.isArray(notes) ? chartOf(notes) : notes, difficulty: 'expert', modifiers, loot: 'off', ...o });

test('modifier data is complete and frozen', () => {
  ok(MODIFIER_LIST.length >= 20); for (const id of ['hidden', 'fadeIn', 'mirror', 'noHopo', 'allTaps', 'overclock', 'perfectOnly', 'noNet', 'doubleNotes', 'shuffle', 'vampire', 'lefty']) ok(MODIFIERS[id], id);
  for (const m of MODIFIER_LIST) { ok(m.name && m.blurb && m.icon && m.mult > 0 && m.tone); ok(m.view || m.rules || m.transform, m.id + ' does nothing'); ok(m.excludes.every(x => MODIFIERS[x])); if (m.tone === 'mercy') ok(m.mult < 1); else ok(m.mult >= 1); }
});
test('clashes are symmetric, first come first served, and the bonus multiplies with a cap', () => {
  for (const a of MODIFIER_LIST) for (const b of MODIFIER_LIST) eq(modifiersClash(a.id, b.id), modifiersClash(b.id, a.id)); ok(modifiersClash('mirror', 'shuffle')); ok(modifiersClash('noHopo', 'allTaps')); ok(modifiersClash('noNet', 'glassJaw')); ok(!modifiersClash('mirror', 'mirror'));
  const r = resolveModifiers(['mirror', 'shuffle', 'overclock', 'nonsense', 'mirror']); assert.deepEqual(r.ids, ['mirror', 'overclock']); assert.deepEqual(r.dropped.map(d => d.because), ['mirror', 'unknown']); near(r.mult, Math.round(1.05 * 1.3 * 100) / 100); ok(resolveModifiers(MODIFIER_LIST.filter(m => m.tone !== 'mercy').map(m => m.id)).mult <= 4);
});
test('the bonus is paid live and shown in the breakdown', () => { const p = play(row(4), { modifiers: ['hidden'] }); p.fret('R', .5).strum(1.06); eq(p.st.score, 60); eq(p.st.view.hidden, true); eq(p.s.finish().breakdown.contracts, 10); });

test('mirror stays inside the lanes the chart uses', () => { const s = build([n('G', 1), n('GR', 2), n('Y', 3), n('open', 4)], ['mirror']); assert.deepEqual(s.notes.map(x => x.lanes), [4, 6, 1, 0]); eq(T.mirror(T.mirror(fakeChart().tracks.guitar.expert)).map(x => x.lanes).join(), fakeChart().tracks.guitar.expert.map(x => x.lanes).join()); });
test('shuffle is seeded, really different, playable, and keeps the lane set', () => {
  for (const d of ['beginner', 'medium', 'expert']) { const c = fakeChart(), src = c.tracks.guitar[d], a = build(c, ['shuffle'], { difficulty: d, seed: 1 }), b = build(c, ['shuffle'], { difficulty: d, seed: 1 }); eq(a.notes.map(x => x.lanes).join(), b.notes.map(x => x.lanes).join()); ok(a.notes.filter((x, i) => x.mask !== src[i].lanes).length > src.length * .3, d); eq(a.notes.reduce((m, x) => m | x.mask, 0), src.reduce((m, x) => m | x.lanes, 0)); const wide = (l) => l.filter(m => span(m) >= 4).length; ok(wide(a.notes.map(x => x.mask)) <= wide(src.map(x => x.lanes)) + src.length * .03); }
  const orders = new Set(); for (let s = 0; s < 30; s++) orders.add(T.shufflePerm(fakeChart().tracks.guitar.expert, rng(s)).join()); ok(orders.size > 8, 'variety'); ok(!orders.has('0,1,2,3,4'));
});
test('chaos rewires every section', () => { const c = fakeChart(), src = c.tracks.guitar.expert, s = build(c, ['chaos']); const maps = c.sections.map(sec => { const m = new Map(); s.notes.forEach((x, i) => { if (x.t >= sec.t - .01 && x.t < sec.end - .01) for (let l = 0; l < 5; l++) if (src[i].lanes === 1 << l) m.set(l, x.lanes); }); return JSON.stringify([...m].sort()); }); ok(new Set(maps).size >= 6); });
test('kinds: strum tax and ghost hands', () => { const c = fakeChart(), kinds = (id) => new Set(build(c, [id]).notes.map(x => x.kind)); assert.deepEqual([...kinds('noHopo')].sort(), [0, 3]); assert.deepEqual([...kinds('allTaps')].sort(), [2, 3]); });
test('double trouble leaves fast runs and opens alone', () => { const s = build([n('G', 1), n('R', 1.5), n('Y', 1.56), n('open', 2), n('O', 3)], ['doubleNotes']); assert.deepEqual(s.notes.map(x => x.count), [2, 2, 1, 1, 2]); ok(s.notes.every(x => span(x.mask) <= 1)); });
test('open season and held hostage', () => { const s = build([n('G', 1), n('R', 2), n('GR', 3)], ['openSeason']); assert.deepEqual(s.notes.map(x => x.lanes), [0, 2, 3]); const h = build([n('G', 1), n('R', 2), n('Y', 2.2)], ['heldHostage']); ok(h.notes[0].dur > .5 && h.notes[0].holdEnd < 2); eq(h.notes[1].dur, 0); });
test('transforms never touch the chart', () => { const c = fakeChart(), before = JSON.stringify(c); for (const m of MODIFIER_LIST) build(c, [m.id]); eq(JSON.stringify(c), before); });

test('overclock keeps the window the same for the hands', () => { const s = build(row(3), ['overclock']); near(s.rate, 1.25); near(s.win, .066 * 1.25); });
test('surgical and no sloppy seconds', () => { const hit = (id, ms) => { const p = play(row(2, 2), { modifiers: [id] }); p.fret('R', .5).strum(1 + ms / 1000).to(1.5); return p.st.hits; }; eq(hit('perfectOnly', 21), 1); eq(hit('perfectOnly', 24), 0); eq(hit('noGoods', 44), 1); eq(hit('noGoods', 47), 0); eq(hit('looseStrings', 90), 1); });
test('no net: the first miss ends it, a stray strum does not, and noFail cannot save you', () => { const p = play(row(10), { modifiers: ['noNet'], assist: { noFail: true } }); p.fret('R', .5).strum(1).strum(1.2).to(1.4); eq(p.st.overstrums, 1); eq(p.st.failed, false); p.to(1.7); eq(p.st.failed, true); near(p.of('fail')[0].t, 1.57, .02); });
test('vampire hours: bleeds while there are notes, clean play survives, sloppy play does not', () => {
  const run = (acc) => { const p = play(row(240, .25), { modifiers: ['vampire'], difficulty: 'hard' }); p.fret('R', .5); let e = 0; for (let i = 0; i < 240; i++) { e += acc; if (e >= 1) { e--; p.strum(1 + i * .25 + .01); } } return p.to(62); }; ok(run(1).st.rock > .6); ok(!run(.97).st.failed); ok(run(.8).st.failed);
  const gap = play([n('R', 1), n('R', 30)], { modifiers: ['vampire'] }); gap.fret('R', .5).strum(1).to(2); const r = gap.st.rock; gap.to(28); near(gap.st.rock, r, .02);
});
test('glass jaw, heavy hands, clean hands, empty pockets', () => {
  const loss = (mods, f) => { const p = play(row(20, 1), { modifiers: mods }); f(p); return .5 - p.st.rock; }, miss = p => p.to(1.2), stray = p => p.fret('R', .1).strum(.5).to(.6); near(loss(['glassJaw'], miss) / loss([], miss), 1.6, .41); ok(loss(['heavyHands'], stray) > loss([], miss)); ok(loss([], stray) < loss([], miss));
  const c = fakeChart(), clean = autoplay(c, { difficulty: 'expert', modifiers: ['cleanHands'] }); eq(clean.res.villainy.deployed, 0); ok(clean.s.notes.every(x => x.phrase < 0)); eq(build(c, ['emptyPockets'], { loot: 'solo' }).notes.some(x => x.loot), false);
});

test('every contract, alone and in random combinations, is playable to the last note', () => {
  const c = fakeChart(), r = rng(11); const check = (mods, chart, d) => { const { res, log } = autoplay(chart, { difficulty: d, modifiers: mods, loot: 'off' }); const bad = log.find(e => e.type === 'miss' || e.type === 'overstrum'); ok(!bad, `${mods} ${d} ${chart.songId} ${bad?.type} at ${bad?.t}`); eq(res.fc, true); eq(res.perfects, res.hits); eq(res.sustains.held, res.sustains.total); };
  for (const m of MODIFIER_LIST) for (const d of ['easy', 'expert']) check([m.id], c, d);
  for (let i = 0; i < 60; i++) check(r.shuffle(MODIFIER_LIST).slice(0, r.int(2, 6)).map(m => m.id), i % 2 ? c : randomChart(i, { duration: 25 }), r.pick(['beginner', 'medium', 'hard', 'expert']));
});
