// What the lane really hands to the graphics card, over whole songs: no word may ever stand on another one, held words included, and the line to read ahead changes one after the other.
// The place of a word is worked out as the shader does it (shaders.js: textMaterial). node --test test/vocal-lane-drawn.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
const ctx = () => ({ font: '', measureText: (t) => ({ width: [...t].length * 43 }), clearRect() { }, fillText() { }, save() { }, restore() { }, translate() { }, scale() { }, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) });
globalThis.self ??= globalThis; globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: ctx }), fonts: { load: async () => [], check: () => true } };
const THREE = await import('three/webgpu'), { createVocalLane } = await import('../src/render/vocals/index.js'), { VocalSession } = await import('../src/game/vocals/index.js'), { ShowState } = await import('../src/core/show.js'), { settings } = await import('../src/core/settings.js'), { S } = await import('../src/render/vocals/gpu.js'), { TEXT } = await import('../src/render/vocals/shaders.js'), { makeSong } = await import('./vocal-lane-song.mjs');
for (const kind of ['show', 'rap', 'duet', 'scripts', 'nowords']) for (const boards of [0, 2]) test(`${kind}, ${boards} necks`, () => {
  const chart = makeSong(kind), engine = { overlay: { scene: new THREE.Scene() }, renderer: { domElement: { width: 3440, height: 1440 } }, on: () => () => { } }, lane = createVocalLane({ engine }), show = new ShowState(); show.setChart(chart); show.dt = 1 / 60;
  const Q = lane.P.text, glyph = [], text = []; let last = null, name = ''; const get = lane.atlas.get.bind(lane.atlas), next = Q.next.bind(Q); lane.atlas.get = (t) => { name = t; return last = get(t); }; Q.next = () => { const i = next(); if (i >= 0) { glyph[i / Q.stride] = last; text[i / Q.stride] = name; } return i; };
  lane.attach([new VocalSession({ chart, difficulty: 'medium', seed: 1, player: 0, assist: { noFail: true } })], { boards }); const bad = new Set(), at = (slot, k) => lane.st.data[slot * 4 + k]; let words = 0, double = 0;
  for (let t = 0; t < chart.duration; t += 1 / 60) {
    lane.update(show, t); const A = Q.array, now = at(S.SCROLL, 0), nl = lane.layout.now, rows = [];
    for (let i = 0; i < Q.n; i++) { const o = i * Q.stride; if (A[o + 10] !== TEXT.SONG) continue; const g = glyph[i], s = A[o + 3] / g.h, pad = g.pad * s, x = Math.max(A[o] - now + nl, nl - A[o + 2] - .006 - Math.max(0, now - A[o + 12])), a = x + pad, b = x + A[o + 2] - pad; if (b < lane.layout.fade[0] || a > lane.layout.aspect) continue; rows.push({ a, b, y: A[o + 1] + A[o + 3] / 2, s, t: text[i] }); words++; }
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { const p = rows[i], q = rows[j]; if (Math.abs(p.y - q.y) < Math.min(p.s, q.s) * .6 && Math.min(p.b, q.b) - Math.max(p.a, q.a) > .004) bad.add(`"${p.t}" on "${q.t}" at ${t.toFixed(1)} s`); }
    if (lane.next.ao > .1 && lane.next.bo > .1) double++;
  }
  assert.ok(kind === 'nowords' || words > 1000, 'nothing was looked at'); assert.deepEqual([...bad].slice(0, 6), [], bad.size + ' overlaps'); assert.equal(double, 0, 'two next lines at once'); lane.dispose();
});
test('switching the words off in the middle of a song', () => {
  const chart = makeSong('duet'), engine = { overlay: { scene: new THREE.Scene() }, renderer: { domElement: { width: 1920, height: 1080 } }, on: () => () => { } }, lane = createVocalLane({ engine }), show = new ShowState(); show.setChart(chart); show.dt = 1 / 60;
  lane.attach([0, 1].map(i => new VocalSession({ chart, difficulty: 'medium', seed: i, player: i, assist: { noFail: true } })), { boards: 1 }); const run = (a, b) => { for (let t = a; t < b; t += 1 / 60) lane.update(show, t); }; run(5, 10); const h = lane.box.h;
  try { settings.v.vocalWords = false; run(10, 20); assert.ok(lane.box.h < h - .08); assert.equal(lane.score.texts.length, 0); settings.v.vocalWords = true; run(20, 21); assert.equal(lane.box.h, h); } finally { settings.v.vocalWords = true; lane.dispose(); }
});
