// The lane must not feed the garbage collector. It makes no objects, arrays or strings while it runs; what is left are numbers V8 puts in a box when they pass between functions
// (measured 0.5 to 0.9 kB a frame, most of it in the refill every 0.4 s: one small young-generation collection in well over a minute). node --expose-gc --test test/vocal-lane-garbage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
const ctx = () => ({ font: '', measureText: (t) => ({ width: [...t].length * 43 }), clearRect() { }, fillText() { }, save() { }, restore() { }, translate() { }, scale() { }, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) });
globalThis.self ??= globalThis; globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: ctx }), fonts: { load: async () => [], check: () => true } };
const THREE = await import('three/webgpu'), { createVocalLane } = await import('../src/render/vocals/index.js'), { VocalSession } = await import('../src/game/vocals/index.js'), { ShowState } = await import('../src/core/show.js'), { makeSong } = await import('./vocal-lane-song.mjs');
for (const [kind, from] of [['rap', 6], ['show', 30]]) test(kind, { skip: !globalThis.gc && 'needs --expose-gc' }, () => {
  const chart = makeSong(kind), engine = { overlay: { scene: new THREE.Scene() }, renderer: { domElement: { width: 3440, height: 1440 } }, on: () => () => { } }, lane = createVocalLane({ engine, layout: { boards: 2 } }), show = new ShowState(); show.setChart(chart); show.dt = 1 / 175; let refills = 0; const c = lane.P.back.commit; lane.P.back.commit = function () { refills++; return c.call(this); };
  lane.attach(Array.from({ length: 3 }, (_, i) => new VocalSession({ chart, difficulty: 'medium', seed: i, player: i, assist: { noFail: true } })), { boards: 2 }); let t = from; const run = (sec) => { const n = Math.round(sec * 175); for (let i = 0; i < n; i++) { lane.update(show, t); t += 1 / 175; } return n; };
  run(2); lane.last = -1e9; t = from; for (let k = 0; k < 40; k++) { run(6); t = from; } gc(); refills = 0; const m = process.memoryUsage().heapUsed, n = run(12), used = (process.memoryUsage().heapUsed - m) / n; console.log(`${kind}: ${used.toFixed(0)} bytes a frame, ${refills} refills in ${n} frames`); assert.ok(used < 1500, used + ' bytes a frame');
});
