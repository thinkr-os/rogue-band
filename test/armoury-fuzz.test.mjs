// Every pair of things that can be on a guitar, and thousands of full ones, played by a drunk: nothing crashes, nothing feeds itself, nothing explodes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Bench } from './armoury-lib.mjs';
import * as A from '../src/dungeon/armoury/index.js';
import { rng } from '../src/core/rng.js';

const LANES = [1, 2, 4, 8, 16, 3, 6, 12, 24, 5, 10, 7, 0], ACC = ['perfect', 'perfect', 'great', 'good'];
/** n random things a song can do to a guitar. The same seed does the same things, whatever is on it. */
function drunk(b, seed, n) {
  const r = rng(seed); for (let i = 0; i < n; i++) {
    const [x, y, z, u] = [r(), r(), r(), r()]; while (b.foes.length < 3) b.spawn({ hp: 600, max: 600, elite: i % 5 === 0 });
    if (x < .6) b.hit(LANES[Math.floor(y * LANES.length)], { acc: ACC[Math.floor(z * 4)], kind: u < .25 ? 1 : 0 }); else if (x < .68) b.parry(LANES[Math.floor(y * 5)], { acc: ACC[Math.floor(z * 4)], dmg: 4 }); else if (x < .72) b.land(4, b.foes[Math.floor(y * b.foes.length)]); else if (x < .75) b.miss(1); else if (x < .77) b.stray();
    else if (x < .83) b.hold(LANES[Math.floor(y * 5)], 1 + Math.floor(z * 4), { complete: u < .8 }); else if (x < .87) b.slam(); else if (x < .9) { if (b.state.amp?.ready) b.fire(); } else if (x < .92) b.power(); else if (x < .94) b.starOn(); else if (x < .95) b.starOff(); else if (x < .97) { b.clearRoom(); b.door(3); b.room({ followers: b.foes.slice(0, 1) }); } else b.roll(2, 4);
    b.go(u < .5 ? .5 : u < .75 ? .25 : 1); if (b.state.cover < 5) b.state.cover = 60;
    for (const k of ['cover', 'guard', 'swag', 'alarm', 'combo', 'starMeter']) assert.ok(Number.isFinite(b.state[k]) && b.state[k] >= 0, `${k} is ${b.state[k]}`); for (const f of b.foes) { assert.ok(Number.isFinite(f.hp), 'hp'); for (const s in f.status) assert.ok(f.status[s] >= 0 && f.status[s] <= 99, `${s} ${f.status[s]}`); }
  }
}
function play(items, seed, n) { const b = new Bench(items, { foes: [{ hp: 600 }, { hp: 600 }], swag: 100, mult: 2, seed }); let calls = 0; const each = b.each.bind(b); b.each = (...a) => { each(...a); calls = Math.max(calls, b.calls); }; try { drunk(b, seed, n); } catch (e) { e.message = `${items.map(i => i.id).join(' ')}: ${e.message}`; throw e; } return { b, calls }; }
const ALL = [...A.RUNES.map(d => ['rune', d.id]), ...A.PARTS.map(d => ['part', d.id]), ...A.RELICS.map(d => ['relic', d.id]), ...A.CLASSES.flatMap(c => c.variants.map(v => ['class', c.id, v.id]))];
const make = ([kind, id, v], lane, q = 'legendary') => kind === 'rune' ? A.makeRune(id, q, lane) : kind === 'part' ? A.makePart(id, q, { rand: rng(id) }) : kind === 'relic' ? A.makeRelic(id) : A.makeClass(id, v);
const guitar = (r) => [make(r.pick(ALL.filter(e => e[0] === 'class'))), ...[0, 1, 2, 3, 4].map(l => A.makeRune(r.pick(A.RUNES).id, 'legendary', l)), ...A.SLOTS.map(s => make(['part', r.pick(A.PARTS.filter(p => p.slot === s.id)).id])), ...r.shuffle(A.RELICS).slice(0, r.int(3, 14)).map(d => A.makeRelic(d.id))];

test('every pair of items plays together', () => {
  const plain = play([], 7, 40).b.dealt, out = []; let top = 0, cut = 0;
  for (let i = 0; i < ALL.length; i++) for (let j = i; j < ALL.length; j++) { const { b, calls } = play([make(ALL[i], 1), make(ALL[j], 2)], 7, 40); top = Math.max(top, calls); cut += b.cut; out.push([b.dealt / plain, `${ALL[i].slice(1).join('/')} + ${ALL[j].slice(1).join('/')}`]); }
  out.sort((a, b) => b[0] - a[0]); console.log(`# ${out.length} pairs, at most ${top} hook calls from one event, ${cut} cut short; strongest: ${out.slice(0, 4).map(x => `${x[1]} ${x[0].toFixed(1)}x`).join(', ')}`);
  assert.ok(top < 40, `${top} calls`); assert.equal(cut, 0); assert.ok(out[0][0] < 9, out[0].join(' '));
});
test('full legendary guitars with up to fourteen relics stay finite', () => {
  const r = rng(11), out = []; let top = 0, cut = 0; for (let k = 0; k < 700; k++) { const it = guitar(r), { b, calls } = play(it, k, 90); top = Math.max(top, calls); cut += b.cut; out.push([b.dealt / play([], k, 90).b.dealt, it.map(i => i.id).join(' ')]); }
  out.sort((a, b) => b[0] - a[0]); console.log(`# ${out.length} guitars, at most ${top} hook calls from one event, ${cut} cut short; median ${out[350][0].toFixed(1)}x, strongest ${out[0][0].toFixed(1)}x: ${out[0][1]}`);
  assert.ok(top < 260, `${top} calls`); assert.ok(cut <= 3, `${cut} cut`); assert.ok(out[0][0] < 30, out[0].join(' ')); assert.ok(out[350][0] > 2);
});
test('the same song on the same guitar is the same song', () => { const r = rng(5); for (let k = 0; k < 40; k++) { const it = guitar(r), copy = () => JSON.parse(JSON.stringify(it)), a = play(copy(), k, 80).b, b = play(copy(), k, 80).b; assert.equal(a.dealt, b.dealt); assert.deepEqual(a.state, b.state); assert.deepEqual(a.log, b.log); } });
test('the order in which things were put on only decides ties between relics', () => { const r = rng(9); for (let k = 0; k < 40; k++) { const it = guitar(r).filter(i => i.kind !== 'relic'), a = play(it, k, 60).b, b = play([...it].reverse(), k, 60).b; assert.ok(Math.abs(a.dealt - b.dealt) < 1e-6 * a.dealt); } });
