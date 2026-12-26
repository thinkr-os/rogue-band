// node --test test/venues.test.mjs   Every venue, dressing and tier without a GPU: builds, a whole song, every mode, swaps in any order, clean-up.
import test from 'node:test'; import assert from 'node:assert/strict';
import { VENUES, DRESSINGS, ShowState, fakeChart, settings, make, play, broken } from './venues-lib.mjs';
const IDS = Object.keys(VENUES), shown = (v) => Object.fromEntries(Object.entries(v.fx).map(([k, f]) => [k, f.mesh.visible]));
/** Everything of the venue's own that holds GPU memory, with a flag that flips when it is let go. */
function watch(v) {
  const seen = new Map(), add = (x, n) => { if (!x || seen.has(x)) return; seen.set(x, { n, gone: false }); x.addEventListener?.('dispose', () => { seen.get(x).gone = true; }); };
  v.group.traverse(o => { if (!o.isMesh) return; add(o.geometry, 'geometry ' + o.name); if (o.isInstancedMesh) add(o, 'instances ' + o.name); for (const m of [].concat(o.material)) if (/^venue\./.test(m.name)) add(m, 'material ' + m.name); }); return () => [...seen.values()].filter(s => !s.gone).map(s => s.n);
}

test('every dressing builds at every tier and stays inside its budget', (t) => {
  for (const d of DRESSINGS) for (const tier of ['low', 'medium', 'high', 'ultra']) {
    const { v, e } = make(d.venue, { tier, dressing: d.id }), s = v.stats; assert.ok(s.draws <= 300, `${d.id} ${tier}: ${s.draws} draws`); assert.ok(s.triangles <= 1.6e6, `${d.id} ${tier}: ${s.triangles} triangles`); assert.ok(v.lights.length <= 64, `${d.id}: ${v.lights.length} lights`); assert.deepEqual(broken(v, e.camera), []);
    if (tier === 'high') t.diagnostic(`${d.id}: ${s.draws} draws, ${(s.triangles / 1e6).toFixed(2)} M triangles, ${s.lights} lights, ${s.fixtures} fixtures, built in ${s.buildMs} ms`); v.dispose();
  }
});
test('odd requests: unknown dressing, bad numbers, dressing of another venue', () => {
  for (const dressing of [null, 'nope', 'coast_gale', { time: NaN, damage: 9, weather: 'frogs', banner: '' }, { banner: 'A VERY LONG NAME FOR A VERY LONG NIGHT' }]) { const { v, e } = make('foundry', { dressing }); v.update(Object.assign(new ShowState(), { dt: 1 / 60 })); assert.deepEqual(broken(v, e.camera), []); v.dispose(); } assert.throws(() => make('basement'), /unknown venue/);
});
for (const a of IDS) test(`swaps from ${a}, in any order: nothing stays behind and the next venue works`, () => {
  let old = null; for (const b of IDS) for (const id of [a, b]) { // with the other two groups: every ordered pair, itself included
    const n = make(id), left = watch(n.v); if (old) { old.v.dispose(); old.v.dispose(); assert.deepEqual(old.left(), [], old.v.id + ' keeps'); assert.equal(old.sky.listeners, 0); assert.equal(old.v.group.parent, null); } play(n.v, { to: 1 }); assert.deepEqual(broken(n.v, n.e.camera), []); old = { ...n, left };
  } old.v.dispose();
});
for (const id of IDS) test(`${id}: a whole song with star power, a collapse, a drop and a win`, (t) => {
  const { v, e } = make(id), bad = new Set(), looks = new Set(), shots = new Set(), modes = new Set(), ms = []; const run = v.update; v.update = (s) => { const a = performance.now(); run(s); ms.push(performance.now() - a); }; let low = 9;
  v.update(Object.assign(new ShowState(), { dt: 1 / 60 })); assert.equal(v.mode, 'menu');
  play(v, { before: (s, at, ev) => { s.star = at > 42 && at < 47; s.rock = at > 12 && at < 16 ? .05 : .7; if (at >= 63.99 && at < 64.005) ev.push({ type: 'win' }); }, after: (s, at, i) => { looks.add(v.lightShow.lookId); shots.add(v.director.shot?.id); modes.add(v.mode); low = Math.min(low, e.camera.position.y); if (i % 7 === 0) for (const b of broken(v, e.camera)) bad.add(b + ' @' + at.toFixed(1)); } });
  assert.deepEqual([...bad].slice(0, 5), []); assert.ok(looks.has('villainy') && looks.has('bows') && looks.size > 6, [...looks].join()); assert.deepEqual([...modes], ['intro', 'play', 'outro']); assert.ok(shots.size > 6, `${shots.size} shots`); assert.ok(low > .1, `camera ${low} m up`);
  const s = ms.slice(200).sort((a, b) => a - b); t.diagnostic(`update ${s[s.length >> 1].toFixed(3)} ms median, ${s[s.length * .99 | 0].toFixed(3)} ms p99, ${s.at(-1).toFixed(2)} ms worst`); v.dispose();
});
test('a failed player goes down, a rival does not take the room with them, a restart brings the lights back', () => {
  for (const id of IDS) {
    const { v, e } = make(id), show = new ShowState(), chart = fakeChart(); play(v, { show, chart, to: 10, before: (s, t, ev) => { if (t > 5 && t < 5.017) ev.push({ type: 'fail', player: 1 }); } }); assert.equal(v.mode, 'play');
    play(v, { show, chart, from: 10, to: 16, before: (s, t, ev) => { if (t < 10.01) ev.push({ type: 'fail', player: 0 }); } }); assert.equal(v.mode, 'fail'); assert.ok(v.rig.fixtures.filter(f => f.dim > .3).length <= 2, 'dark after a fail'); play(v, { show, chart, from: -3, to: 6 }); assert.equal(v.mode, 'play'); assert.ok(v.rig.fixtures.some(f => f.dim > .3)); assert.deepEqual(broken(v, e.camera), []); v.dispose();
  }
});
test('nothing that is not firing is drawn; what fires is drawn until its last spark', () => {
  for (const id of IDS) {
    const { v } = make(id), quiet = shown(v); for (const k of ['flame', 'co2', 'fountain', 'confetti']) assert.equal(quiet[k], false, k); const seen = new Set(); let after = null;
    play(v, { after: (s, t) => { for (const [k, on] of Object.entries(shown(v))) if (on) seen.add(k); if (t > 28 && !after) after = null; } }); for (const k of ['flame', 'co2', 'fountain']) assert.ok(seen.has(k), `${id} never fired ${k}`); v.fx.co2.fire(); assert.equal(v.fx.co2.mesh.visible, true); const s = Object.assign(new ShowState(), { dt: .1 }); for (let i = 0; i < 80; i++) v.update(s); assert.equal(v.fx.co2.mesh.visible, false); v.dispose();
  }
});
test('reduced flashing: no strobe, no full-frame flash, no hard blackout', () => {
  const was = settings.v.reduceFlashing, peak = (calm) => { settings.v.reduceFlashing = calm; const { v } = make('foundry'); let last = null, jump = 0, strobe = 0; play(v, { from: 0, after: () => { const g = v.rig.groups.strobe.reduce((a, f) => a + f.dim, 0); strobe = Math.max(strobe, last === null ? 0 : Math.abs(g - last)); last = g; jump = Math.max(jump, v.lightShow.flashOut); } }); v.dispose(); return [strobe, jump]; };
  try { const [s0, f0] = peak(false), [s1, f1] = peak(true); assert.ok(s1 < s0 * .35, `strobe steps ${s1} vs ${s0}`); assert.ok(f1 <= f0 * .35); } finally { settings.v.reduceFlashing = was; }
});
test('one lamp too many never reaches the engine: dark fixtures cost no light', () => {
  for (const id of IDS) { const { v } = make(id); let most = 0, sum = 0, n = 0; play(v, { from: 0, after: () => { const k = v.lights.filter(l => !l.isHemisphereLight && l.intensity * Math.max(l.color.r, l.color.g, l.color.b) >= .01).length; most = Math.max(most, k); sum += k; n++; } }); assert.ok(most <= 64); assert.ok(sum / n < v.lights.length, `${id} ${sum / n} of ${v.lights.length}`); v.dispose(); }
});
