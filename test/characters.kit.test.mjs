// The drum kit without a browser: what it costs, where it stands, and what happens when somebody hits it.
import test from 'node:test'; import assert from 'node:assert/strict'; import './venues-lib.mjs';
const { Kit, DRUMS, CYMBALS } = await import('../src/render/characters/kit/kit.js'), { buildMic } = await import('../src/render/characters/kit/mic.js'), { qpair, qid } = await import('../src/render/characters/anim/quat.js');
await (await import('../src/render/characters/material.js')).loadDetail().catch(e => assert.match(e.message, /makeWorker/)); // no workers in Node: the surface detail stays flat here
const at = (kit, bone, p) => { const m = kit.mesh.skeleton.next, o = bone * 16; return [0, 1, 2].map(i => m[o + i] * p[0] + m[o + 4 + i] * p[1] + m[o + 8 + i] * p[2] + m[o + 12 + i]); }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), finite = (kit) => kit.mesh.skeleton.next.every(Number.isFinite);
/** Holds the left stick with its tip h above a head. */
const hold = (kit, d, h) => { const s = kit.stick.L, n = d.n; qpair(s.q, [1, 0, 0], [0, 1, 0], [0, -.1, 1], [0, 1, .1]); const L = Math.hypot(.1, 1), t = [0, -.1 / L * .346, .346 / L]; for (let i = 0; i < 3; i++) s.p[i] = d.p[i] + n[i] * h - t[i]; };
test('one draw, inside its budget, every vertex sound', (t) => {
  for (const [tier, most] of [['ultra', 44688], ['high', 44688], ['medium', 34000], ['low', 24000]]) {
    const kit = new Kit({ tier }), g = kit.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array; let draws = 0; kit.group.traverse(o => { if (o.isMesh) draws++; }); t.diagnostic(`${tier}: ${kit.tris} triangles, ${P.length / 3} vertices`); assert.equal(draws, 1); assert.ok(kit.tris <= most, `${tier}: ${kit.tris}`); assert.ok(Object.keys(g.attributes).length <= 8, 'more vertex buffers than a graphics card has to offer');
    let bad = 0, low = 1; for (let i = 0; i < P.length; i += 3) { if (![P[i], P[i + 1], P[i + 2]].every(Number.isFinite) || Math.abs(Math.hypot(N[i], N[i + 1], N[i + 2]) - 1) > .02) bad++; low = Math.min(low, P[i + 1]); } assert.equal(bad, 0); const stick = .02; assert.ok(low > -stick, `something is under the floor: ${low}`); kit.dispose();
  } const m = buildMic(null); assert.ok(m.geometry.index.count / 3 < 6210); });
test('the marks the drummer aims at have not moved', () => { assert.deepEqual(DRUMS.snare.p, [.15, .665, .06]); assert.deepEqual(CYMBALS.ride.p, [-.93, 1.02, .10]); assert.deepEqual([DRUMS.tom1.r, DRUMS.kick.len, CYMBALS.hat.r], [.150, .46, .178]); });
test('a stick on a head moves that head, once, and it comes to rest', () => {
  for (const hz of [30, 60, 175]) for (const k of ['snare', 'tom1', 'tom2', 'floorR', 'floorL']) {
    const kit = new Kit({ tier: 'low' }), d = DRUMS[k], i = kit.d.findIndex(x => x.k === k), b = kit.d[i].b + 1, dt = 1 / hz; hold(kit, kit.d[0].D, .5); kit.stick.R.p[1] = 3; for (let j = 0; j < 5; j++) kit.update(dt, 0, 0); let far = 0; const T = .10; // a tenth of a second down, a tenth up
    for (let t = -T; t < 2.5; t += dt) { hold(kit, d, Math.min(.25, Math.abs(t) * 2.5)); kit.update(dt, 0, 0); far = Math.max(far, dist(at(kit, b, d.p), d.p)); assert.ok(finite(kit)); } assert.equal(kit.struck, 1, `${k} at ${hz} Hz struck ${kit.struck}`); assert.ok(far > .001 && far < .02, `${k} at ${hz} Hz moved ${far}`); assert.ok(dist(at(kit, b, d.p), d.p) < 2e-4, 'still ringing'); kit.dispose();
  } });
test('the beater booms, cymbals swing, a stall does no harm', () => {
  const kit = new Kit({ tier: 'low' }); kit.stick.L.p[1] = kit.stick.R.p[1] = 3; for (let i = 0; i < 60; i++) kit.update(1 / 60, i % 30 < 4 ? 1 : 0, 0); assert.equal(kit.struck, 2); kit.hit('crashR', 1, 1, 1); let most = 0; for (let i = 0; i < 400; i++) { kit.update(i === 50 ? 5 : 1 / 60, 0, i & 1); most = Math.max(most, Math.abs(kit.c.crashR.a)); assert.ok(finite(kit)); } assert.ok(most > .1); kit.update(0, 0, 0); assert.ok(finite(kit)); kit.dispose(); });
