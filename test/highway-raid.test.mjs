// The raid layer of the neck without a browser: the real RaidView, driven by real raids on the demo songs. Run: node --test test/highway-raid.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as esbuild from 'esbuild'; import { fileURLToPath } from 'node:url';
import { demoChart, demoSongs } from '../src/library/demo/index.js';
import { NS } from '../src/core/types.js';
import { setup } from './raid-lib.mjs';
import { settings } from '../src/core/settings.js';

const out = new URL('./out/highway-raid-node.mjs', import.meta.url); fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
await esbuild.build({ stdin: { contents: `export { RaidView } from './src/render/highway/raid.js'; export { BoardState } from './src/render/highway/state.js'; export { createShade } from './src/render/highway/tsl.js'; export { highwayLayout, boardSpeed } from './src/render/highway/layout.js'; export { shapeCell, iconCell } from './src/render/highway/raid-art.js'; export * as THREE from 'three/webgpu';`, resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'browser', outfile: fileURLToPath(out), loader: { '.woff2': 'dataurl', '.css': 'text' }, logLevel: 'error' });
globalThis.self ??= globalThis; const K = await import(out.href), L = 21, X = [-2, -1, 0, 1, 2];

/** A board with everything the raid layer touches and nothing else. */
function board(session) {
  const tex = new K.THREE.Texture(), state = new K.BoardState(), calls = { text: 0, fx: 0 }, fx = new Proxy({}, { get: () => () => { calls.fx++; } });
  const b = { shade: K.createShade(state, tex), P: { text: { mesh: { material: new K.THREE.NodeMaterial() } } }, laneX: X, laneColor: X.map(() => ({ r: 1, g: .5, b: .2 })), open: { r: 1, g: 0, b: 1 }, hitAge: [9, 9, 9, 9, 9], fx, letters: { line: () => { calls.text++; } }, view: K.highwayLayout({ aspect: 16 / 9 }).boards[0], session, rival: false, flinch: 0, dropV: 0, pitchV: 0, rollAge: 9, calls };
  b.raid = new K.RaidView(b, { raid: tex }); return b;
}
const speed = K.boardSpeed(5);
/** What the board does around the raid layer: find the notes in view, ask about each, far to near, then let the layer draw. */
function frame(b, t, dt, seen) {
  const N = b.session.notes, R = b.raid; R.begin(b.session.raid || null, t, speed, dt); let lo = 0; while (lo < N.length && N[lo].holdEnd < t - .3 && N[lo].t < t - .3) lo++; let hi = lo; while (hi < N.length && N[hi].t <= t + (L + .4) / speed) hi++;
  for (let i = hi - 1; i >= lo; i--) if (!R.hides(N[i])) { const dx = R.slide(N[i]); assert.ok(Math.abs(dx) <= 4 && Number.isFinite(dx)); seen?.(N[i]); } R.frame(lo, hi, t, speed, dt, t, false); return [lo, hi];
}
const marksAt = (p, d, cells) => { let n = 0; for (let i = 0; i < p.n; i++) { const o = i * p.stride; if (Math.abs(p.array[o + 2] - d) < .35 && (!cells || cells.has(p.array[o + 3]))) n++; } return n; };

test('every attack in a real raid is on the neck at least 1.2 s before the frets, and nothing ever runs out of room', { timeout: 600000 }, () => {
  const kinds = {}; let worst = 9, frames = 0, max = {}, ms = 0; const songs = demoSongs().map(s => s.id);
  Array.from({ length: 30 }, (_, i) => songs[i % 5]).forEach((id, i) => {
    const g = setup(demoChart(id), { difficulty: ['beginner', 'easy', 'medium', 'hard', 'expert'][(i + (i / 5 | 0)) % 5], seed: 3 + i, act: 1 + i % 3, heat: i % 10, node: ['gig', 'elite'][i & 1], skill: .85, run: { cover: 400, coverMax: 400, swag: 60 } }); g.session.raid = g.raid;
    const b = board(g.session); b.raid.attach(g.session); g.session.on('notesChanged', e => { if (b.raid.live) b.raid.relaid(e); }); const first = new Map();
    for (let t = -2; t < Math.min(g.chart.duration, 110); t += 1 / 60) {
      g.rival.update(t); g.session.update(t); g.raid.update(t); const a = performance.now(), [lo, hi] = frame(b, t, 1 / 60); ms += performance.now() - a; frames++;
      for (const p of b.raid.pools) { max[p.mesh.name] = Math.max(max[p.mesh.name] || 0, p.n); assert.ok(p.n < p.cap, `${p.mesh.name} is full`); }
      for (let k = lo; k < hi; k++) { const n = g.session.notes[k], q = n.tag; if (!q || n.leader || n.state !== NS.PENDING || (n.t - t) * speed > L * .92 || n.t < t) continue; const key = q.act ? `${q.kind}${q.key !== undefined ? '+key' : ''}${q.bite ? '+bite' : ''}${q.room ? '+room' : ''}` : q.gem ? 'choice' : q.lock ? 'vault' : 'drop'; const d = (n.t - t) * speed; if (key !== 'drop') { assert.ok(marksAt(b.raid.P.mark, d) > 0, `${key} without a mark at ${t.toFixed(2)}`); } if (!first.has(q)) { first.set(q, 1); kinds[key] = (kinds[key] || 0) + 1; if (q.act) worst = Math.min(worst, n.t - t); } }
      if (g.raid.busted) break;
    }
  });
  console.log('   simulated players, real raids:', JSON.stringify(kinds), 'shortest notice', worst.toFixed(2), 's; most instances', JSON.stringify(max), `; ${(ms / frames * 1000).toFixed(0)} µs a frame in node`);
  assert.ok(worst >= 1.2, `an attack appeared ${worst.toFixed(2)} s before the frets`); assert.ok(Object.keys(kinds).length >= 7);
});

test('a choice nobody took is gone at once, the one that was taken stays the board\'s business', () => {
  const g = setup(demoChart('demo-debt-collector'), { difficulty: 'hard', seed: 5, choose: 'none', run: { cover: 400, coverMax: 400 } }); g.session.raid = g.raid; const b = board(g.session); b.raid.attach(g.session); let passed = 0;
  for (let t = -2; t < 90; t += 1 / 60) { g.rival.update(t); g.session.update(t); g.raid.update(t); frame(b, t, 1 / 60, n => assert.ok(!(n.gem && n.passed))); for (const n of g.session.notes) if (n.gem && n.passed) passed++; } assert.ok(passed > 0);
});

test('no raid, no lesson: the layer is asleep', () => {
  const g = setup(demoChart('demo-debt-collector'), { bot: false }); g.session.raid = null; const b = board(g.session); b.raid.attach(g.session); assert.equal(b.raid.live, false); b.raid.frame(0, 0, 0, speed, 1 / 60, 0, false); assert.equal(b.raid.group.visible, false); for (const p of b.raid.pools) assert.equal(p.geometry.instanceCount, 0);
});

test('lessons: outlines for the listen pass, nothing in rounds by ear, rings under the notes a riff is about', () => {
  const notes = [0, 1, 2, 3].map(i => ({ t: i * .5, dur: i === 3 ? .5 : 0, lanes: 1 << i, kind: 0 })), at = (t0) => notes.map(n => ({ ...n, t: n.t + t0 })), chart = { ghosts: at(2), riffs: [{ id: 1, kind: 'listen', t: 2, end: 4, hidden: false }, { id: 1, kind: 'play', t: 4, end: 6, hidden: false }, { id: 1, kind: 'play', t: 6, end: 8, hidden: true }] }; let fire;
  const N = [...at(4), ...at(6)].map(n => ({ ...n, mask: n.lanes, state: NS.PENDING, holdEnd: n.t + n.dur, leader: null, tag: null })), session = { chart, notes: N }, b = board(session); b.raid.attach(session, { on: (type, f) => { fire = f; return () => { fire = null; }; } }); assert.ok(b.raid.live);
  fire({ riff: { bpm: 100, notes }, bpm: 100, t: 2, end: 4, phase: 'listen', focus: [1, 3] }); let drawn = 0; frame(b, 1, 1 / 60, () => drawn++); const D = b.raid.P.decal, ghost = new Set([K.shapeCell('ghost')]), halo = new Set([K.shapeCell('halo')]);
  assert.equal(marksAt(D, 1 * speed, ghost), 1); assert.equal(D.n, 3); frame(b, 3.5, 1 / 60); assert.equal(marksAt(D, 1 * speed, halo), 1); assert.equal(marksAt(D, .5 * speed, halo), 0);
  drawn = 0; frame(b, 6.35, 1 / 60, () => drawn++); assert.equal(drawn, 0, 'a round by ear shows nothing'); b.raid.detach(); assert.equal(fire, null);
});

test('a note that moves to another fret slides, a note that only got a claw does not', () => {
  const n = (t, lanes) => ({ t, lanes, mask: lanes, state: NS.PENDING, holdEnd: t, leader: null, tag: null }), session = { chart: {}, notes: [n(1, 1), n(1.5, 2)], raid: { state: { foes: [], lanes: [], room: null }, on: () => () => { } } }, b = board(session); b.raid.attach(session); frame(b, 0, 1 / 60);
  session.notes[1] = n(1.5, 8); b.raid.relaid(); const R = b.raid; R.begin(session.raid, .016, speed, 1 / 60); const far = R.slide(session.notes[1]), near = R.slide(session.notes[0]); assert.ok(far < -1.5 && far >= -2); assert.equal(near, 0); for (let i = 0; i < 40; i++) frame(b, .03 + i / 60, 1 / 60); R.begin(session.raid, .8, speed, 1 / 60); assert.equal(R.slide(session.notes[1]), 0);
});
