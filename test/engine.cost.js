// Full stage on a fixed clock: the same frame of the same song every time, so two builds can be compared pass by pass and picture by picture.
// ?tier=&scale=   window.stage(venue), window.at(second, shot, frames) -> GPU ms per pass. Driven by engine.cost.mjs.
import { createEngine } from '../src/render/engine/index.js';
import { createMaterials } from '../src/render/materials/index.js';
import { createAtmosphere } from '../src/render/atmosphere/index.js';
import { createVenue } from '../src/render/venues/index.js';
import { createBand, createCrowd } from '../src/render/characters/index.js';
import { ShowState } from '../src/core/show.js';
import { fakeChart } from './lib/fakeChart.js';
import { settings } from '../src/core/settings.js';
const Q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [] }; addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.body.style.cssText = 'margin:0;height:100vh;background:#000;overflow:hidden'; const cerr = console.error; console.error = (...a) => { H.errs.push(a.map(String).join(' ').slice(0, 300)); cerr(...a); };
(async () => {
  let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tier = Q.get('tier') || 'high', e = window.E = await createEngine({ parent: document.body, tier, benchmark: false, webgl: Q.has('webgl') }), materials = createMaterials({ renderer: e.renderer, tier: e.tier }); await materials.ready();
  settings.v.renderScale = +(Q.get('scale') || e.T.scale); const chart = fakeChart(), raf = () => new Promise(requestAnimationFrame); let A, V, B, C, S, t = 0, nth = 0;
  window.stage = async (id) => {
    if (V) { e.setVenue(null); for (const x of [B, C, V, A]) x?.dispose(); } seed = 90001 * ++nth; S = window.S = new ShowState(); S.setChart(chart); const t0 = performance.now();
    A = createAtmosphere({ engine: e, tier: e.tier, venue: id }); V = window.V = createVenue(id, { engine: e, materials, atmosphere: A, tier: e.tier, seed: 5 }); const t1 = performance.now(); seed = 700001 * nth + 13; /* uuids are random too: never the same start twice, or three takes two textures for one */
    B = await createBand({ engine: e, materials, anchors: V.anchors }); C = await createCrowd({ engine: e, materials, areas: V.crowdAreas, tier: e.tier }); V.group.add(B.group, C.group); e.setVenue(V); const t2 = performance.now(); await e.compile(); e.renderer.setAnimationLoop(null);
    return { venueMs: Math.round(t1 - t0), castMs: Math.round(t2 - t1), compileMs: Math.round(performance.now() - t2) };
  };
  const step = (dt) => { t += dt; const k = Math.exp(-((t * 2) % 1) * 4); S.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4, high: .3, rms: .6 }, events: [] }); V.update(S); A.update(S); B.update(S); C.update(S); e.render(S); };
  /** Plays `warm` frames up to second `at`, then measures `frames` more. */
  window.at = async (at, shot, frames = 60, warm = 40) => {
    const dt = 1 / 120; t = at - (warm + frames) * dt; S.seek(t); e.cut(); for (let i = 0; i < warm; i++) { step(dt); if (i === 1 && shot) { V.director.pin(shot); e.cut(); } if (i % 2) await raf(); }
    e.profiler.passes = {}; e.profiler.samples.length = 0; for (let i = 0; i < frames; i++) { step(dt); await raf(); }
    const r = e.profiler.report(); return { gpu: r, draws: e.renderer.info.render.drawCalls, tris: e.renderer.info.render.triangles, lights: e.stats.lights, shot: V.director.shot?.id, size: [e.w, e.h] };
  };
  H.ready = true;
})();
