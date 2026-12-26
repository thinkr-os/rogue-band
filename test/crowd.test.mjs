import test from 'node:test'; import assert from 'node:assert/strict';
import { MOVES, Q, pick, pickRail } from '../src/render/characters/crowd/moves.js';
import { Puppets, ROW } from '../src/render/characters/crowd/puppets.js';
import { buildCrowdBody, BODY_IDS, BODIES, VARIANT } from '../src/render/characters/crowd/bodies.js';
const S = (o) => ({ beat: 8, bpm: 124, bar: 2, crowd: .7, energy: .8, kind: 'chorus', build: 0, mode: 'play', star: 0, drop: 0, ...o }), KINDS = ['menu', 'intro', 'verse', 'chorus', 'build', 'drop', 'breakdown', 'solo', 'outro'];
test('every dance writes a finite pose for anybody at any moment', () => {
  for (const m in MOVES) for (let i = 0; i < 40; i++) { const P = new Float32Array(Q.size), r = Array.from({ length: 8 }, (_, k) => (i * .37 + k * .61) % 1); MOVES[m](P, i * .271, .35 + i / 50, r, i * .7); assert.ok(P.every(Number.isFinite), m); }
});
test('everybody, at the barrier too, only does what exists, in every mood', () => {
  for (const kind of KINDS) for (const crowd of [0, .1, .3, .6, 1]) for (const mode of ['play', 'win', 'lose']) for (let i = 0; i < 30; i++) { const r = Array.from({ length: 8 }, (_, k) => (i * .37 + k * .61) % 1), s = S({ kind, crowd, mode }); assert.ok(MOVES[pick(s, r, i / 30, ['phone', 'lighter', null][i % 3])]); assert.ok(MOVES[pickRail(s, r, i / 30)]); }
});
test('hands go up with the mood: few when bored, most on a drop', () => {
  const up = (o) => { const p = new Puppets(88, { seed: 11 }); for (let i = 0; i < 600; i++) p.update(1 / 60, S({ beat: i / 60 * 2.07, bar: Math.floor(i / 60 * 2.07 / 4), ...o })); return p.list.filter(u => u.role !== 'surf' && u.role !== 'carry' && Math.max(u.P[Q.L + 1], u.P[Q.R + 1]) > .3).length / 84; };
  const bored = up({ crowd: .1, energy: .3, kind: 'verse' }), warm = up({ crowd: .55, energy: .5, kind: 'verse' }), mad = up({ crowd: 1, energy: 1, kind: 'drop' }); console.log('hands up: bored', bored.toFixed(2), 'warm', warm.toFixed(2), 'mad', mad.toFixed(2)); assert.ok(bored < .3 && warm > bored && mad > .55 && mad > warm);
});
test('a barrier row exists, and no bone matrix breaks', () => { const p = new Puppets(32, { seed: 3 }); assert.ok(p.list.filter(u => u.role === 'rail').length >= 5); for (let i = 0; i < 300; i++) p.update(1 / 60, S({ beat: i / 30, kind: KINDS[(i / 34) | 0] })); assert.ok(p.data.every(Number.isFinite)); assert.equal(p.data.length, ROW * 32 * 2 * 4); });
test('every body has two heads, and stays within its budget of triangles', () => {
  const most = [17720, 9920, 3490, 1360, 760]; for (const id of BODY_IDS) { assert.equal(BODIES[id].hair.length, 2); const b = buildCrowdBody(id); b.lods.forEach((l, k) => { assert.ok(l.idx.length / 3 <= most[k], `${id} level ${k}: ${l.idx.length / 3}`); const n = l.pos.length / 3; assert.ok(l.idx.every(i => i < n)); assert.ok(l.pos.every(Number.isFinite)); const tags = new Set(); for (let i = 0; i < n; i++) tags.add(l.skin[i * 4 + 3] >> 3); assert.deepEqual([...tags].sort(), [0, 1, 2], `${id} level ${k}`); }); } assert.equal(VARIANT, 8);
});
