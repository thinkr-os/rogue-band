// "Play it in": raw frets and strums become the combination the player meant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Memory } from '../src/training/brain/memory.js';
import { Combos } from '../src/training/brain/combos.js';
import { notesFromInput } from '../src/training/brain/capture.js';
import { letters } from '../src/training/brain/features.js';
import { rng } from '../src/core/rng.js';

const M = (s) => [...s].reduce((m, c) => m | 1 << 'GRYBO'.indexOf(c), 0);
/** 'G@0 *' style script: [ms, 'GY'|'' (frets held from now on) or '!' (strum)]. Frets go out one event at a time with `roll` ms between them, like fingers do. */
export function script(list, { roll = 4, start = 1000 } = {}) { const ev = []; let held = 0; for (const [t, what] of list) { if (what === '!') { ev.push({ type: 'strum', dir: 1, player: 0, time: start + t }); continue; } const m = what === '-' ? 0 : M(what); let k = 0; for (const pass of [0, 1]) for (let l = 0; l < 5; l++) { const w = m >> l & 1; if (w === (held >> l & 1) || w !== pass) continue; held ^= 1 << l; ev.push({ type: 'fret', lane: l, down: !!w, mask: held, player: 0, time: start + t + roll * k++ }); } } return ev.sort((a, b) => a.time - b.time); }
const read = (list, o) => notesFromInput(script(list, o)).map(n => (letters(n.lanes) || 'open') + (n.kind ? 'h' : '')).join(' ');
const played = (names, gap = 150, { release = false, pre = 30, jitter = 0, seed = 1 } = {}) => { const r = rng(seed), s = []; names.forEach((n, i) => { const t = 200 + i * gap + (jitter ? r.range(-jitter, jitter) : 0), h = n.endsWith('h'), f = n.replace('h', ''); s.push([h ? t : t - pre, f === 'open' ? '-' : f]); if (!h) s.push([t, '!']); if (release) s.push([t + gap * .55, '-']); }); return s; };

test('strummed notes, chords and open strings', () => {
  assert.equal(read(played(['G', 'B', 'O'])), 'G B O'); assert.equal(read(played(['GR', 'YB', 'GR'])), 'GR YB GR'); assert.equal(read(played(['RY', 'YB'], 260)), 'RY YB'); assert.equal(read(played(['open', 'open', 'G', 'open'])), 'open open G open'); assert.equal(read(played(['GRY', 'RYB'], 300)), 'GRY RYB'); assert.equal(read(played(['G', 'G', 'R', 'R'], 110)), 'G G R R');
});
test('letting go between notes changes nothing', () => { assert.equal(read(played(['G', 'B', 'O'], 200, { release: true })), 'G B O'); assert.equal(read(played(['GR', 'YB'], 300, { release: true })), 'GR YB'); });
test('fingers left down underneath are an anchor, not a chord', () => { assert.equal(read([[0, 'G'], [30, '!'], [150, 'GB'], [180, '!'], [300, 'GBO'], [330, '!']]), 'G B O'); assert.equal(read([[0, 'G'], [30, '!'], [150, 'GY'], [180, '!'], [300, 'G'], [330, '!'], [450, 'GY'], [480, '!']]), 'G Y G Y'); });
test('hammer-ons and pull-offs', () => { assert.equal(read([[0, 'G'], [30, '!'], [180, 'GR'], [330, 'GRB']]), 'G Rh Bh'); assert.equal(read([[0, 'GRB'], [30, '!'], [180, 'GR'], [330, 'G']], { roll: 3 }), 'B Rh Gh'); assert.equal(read([[0, 'O'], [30, '!'], [180, 'B'], [330, 'O'], [480, 'B']], { roll: 2 }), 'O Bh Oh Bh'); });
test('the same again and again is one round of it, whatever the wobble', () => {
  let good = 0, all = 0; for (let seed = 1; seed <= 60; seed++) for (const g of [['G', 'B', 'O'], ['R', 'Y'], ['G', 'R', 'Y', 'B'], ['RY', 'YB', 'G']]) { const m = new Memory({ now: () => 2e12 }), c = new Combos(m), cap = c.capture({ timer: () => 0, clear() { } }); for (const e of script(played([...g, ...g, ...g], 160, { jitter: 14, seed }), { roll: 5 })) cap.input(e); const x = cap.finish(); all++; if (x && x.notes.map(n => letters(n.lanes)).join(' ') === g.join(' ')) good++; }
  assert.ok(good / all > .97, `${good} of ${all}`);
});
test('a capture becomes a combo on the list, with its rhythm and its speed', async () => {
  const m = new Memory({ now: () => 2e12 }), c = new Combos(m); let fire = null; const seen = [], cap = c.capture({ timer: (f) => { fire = f; return 1; }, clear() { fire = null; }, onNote: n => seen.push(n.length) }); for (const e of script(played(['G', 'B', 'O'], 125))) cap.input(e); assert.ok(fire, 'waits for the pause'); fire(); const x = await cap.done;
  assert.equal(x.name, 'Green, blue, orange'); assert.ok(x.asked); assert.ok(Math.abs(x.needed - 8) < .3, `needed ${x.needed}`); assert.deepEqual(seen, [1, 2, 3]); assert.equal(c.nemeses(5).length, 0, 'asked for is not the same as failed'); assert.equal(c.nemeses(5, { asked: true })[0].id, x.id); assert.equal(c.drill([x.id]).combos.length, 1);
  const y = c.adopt([{ lanes: 1, kind: 0, gapMs: 0 }, { lanes: 2, kind: 0, gapMs: 300 }, { lanes: 4, kind: 0, gapMs: 148 }]); assert.deepEqual(y.notes.map(n => n.gapMs), [0, 299, 149]);
});
test('one note is not a combination; the capture goes on listening; cancel gives null', async () => { const c = new Combos(new Memory({ now: () => 2e12 })), cap = c.capture({ timer: () => 0, clear() { } }); for (const e of script(played(['G']))) cap.input(e); assert.equal(cap.finish(), null); assert.equal(cap.state, 'waiting'); cap.cancel(); assert.equal(await cap.done, null); });
test('more than five notes: the busiest five', () => { const c = new Combos(new Memory({ now: () => 2e12 })), cap = c.capture({ timer: () => 0, clear() { } }); let t = 0; const s = []; for (const [n, g] of [['G', 400], ['R', 400], ['Y', 120], ['B', 120], ['O', 120], ['B', 120], ['G', 400], ['R', 400]]) { t += g; s.push([t - 25, n], [t, '!']); } for (const e of script(s, { roll: 2 })) cap.input(e); const x = cap.finish(); assert.equal(x.notes.length, 5); assert.equal(x.notes.map(n => letters(n.lanes)).join(''), 'RYBOB'); });
test('a chord let go a finger at a time stays one chord', () => { assert.equal(read([[0, 'RY'], [30, '!'], [230, 'R'], [285, '-'], [400, 'YB'], [430, '!'], [640, 'Y'], [700, '-']]), 'RY YB'); });
