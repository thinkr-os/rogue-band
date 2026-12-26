// The app's own build / tear-down order, over and over: finds leaks and stale state. window.swap(id, dressing) and window.mem()
import { createEngine } from '../src/render/engine/index.js';
import { createMaterials } from '../src/render/materials/index.js';
import { createAtmosphere } from '../src/render/atmosphere/index.js';
import { createVenue } from '../src/render/venues/index.js';
import { createBand, createCrowd } from '../src/render/characters/index.js';
import { ShowState } from '../src/core/show.js';
import { fakeChart } from './lib/fakeChart.js';
import { settings } from '../src/core/settings.js';
const Q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0 }; addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.body.style.cssText = 'margin:0;height:100vh;background:#000;overflow:hidden'; const cerr = console.error; console.error = (...a) => { H.errs.push(a.map(String).join(' ').slice(0, 300)); cerr(...a); };
(async () => {
if (Q.has('scale')) settings.v.renderScale = +Q.get('scale');
const e = window.E = await createEngine({ parent: document.body, tier: Q.get('tier') || 'high', benchmark: false, webgl: Q.has('webgl') }), tier = e.tier, materials = createMaterials({ renderer: e.renderer, tier }); await materials.ready(); const show = window.S = new ShowState(), chart = fakeChart(); let A, V, B, C, on = false, t = -3;
window.swap = async (id, dressing, cast = true) => {
  on = false; if (V) { e.setVenue(null); for (const x of [B, C, V, A]) x?.dispose(); A = V = B = C = null; } const t0 = performance.now(); A = window.A = createAtmosphere({ engine: e, tier, venue: id }); if (window.CLOUDFIX && A.clouds) for (const n of [A.clouds.shA, A.clouds.shB]) { /* trial: the cloud shadow keeps one texture for good and new maps are copied into it, so the bindings of outdoor objects never change */ const now = n.value, rt = A.clouds.a.shadow.clone(); rt.texture.name = 'Clouds / shadow fixed'; e.renderer.initRenderTarget(rt); const copy = (t) => e.renderer.copyTextureToTexture(t, rt.texture); copy(now); Object.defineProperty(n, 'value', { get: () => rt.texture, set: copy }); } V = window.V = createVenue(id, { engine: e, materials, atmosphere: A, tier, dressing, seed: 5 }); const t1 = performance.now();
  if (cast) { B = await createBand({ engine: e, materials, anchors: V.anchors }); C = await createCrowd({ engine: e, materials, areas: V.crowdAreas, tier }); V.group.add(B.group, C.group); } e.setVenue(V); if (Q.has('hazefix')) e.haze?.base.material.dispose(); /* the fix the engine needs: the haze pass must be built again for the new stage's cloud shadow */ const t2 = performance.now(); await e.compile(); show.setChart(chart); t = -3; on = true; return JSON.stringify({ id, venueMs: Math.round(t1 - t0), castMs: Math.round(t2 - t1), compileMs: Math.round(performance.now() - t2), stats: V.stats });
};
/** Jump to a second of the song and forget the timings so far. */ window.jump = (at, shot) => { t = at; show.seek(at); window.FT = []; e.profiler.passes = {}; e.profiler.samples.length = 0; if (shot) V.director.pin(shot); };
window.mem = () => { const m = e.renderer.info.memory; return JSON.stringify({ geo: m.geometries, tex: m.textures, total: m.total && Math.round(m.total / 1e6), js: performance.memory && Math.round(performance.memory.usedJSHeapSize / 1e6), mode: V.mode, shot: V.director.shot?.id, look: V.lightShow.lookId, gpu: e.stats.gpuMs, d: e.renderer.info.render.drawCalls, scene: e.scene.children.length }); };
let last = performance.now(); e.renderer.setAnimationLoop(now => { const dt = Math.min(.1, (now - last) / 1000); last = now; if (!on) return; const w0 = performance.now(), ft = window.FT ||= []; t += dt; show.update({ dt, songTime: t, playing: true, bands: { bass: .5, mid: .4, high: .3, rms: .6 }, events: [] }); const p = [performance.now()], lap = () => p.push(performance.now()); V.update(show); lap(); A.update(show); lap(); B?.update(show); lap(); C?.update(show); lap(); e.render(show); lap(); H.frames++; ft.push([dt * 1000, p[5] - w0, ...p.slice(1).map((v, i) => v - p[i])].map(v => +v.toFixed(1))); });
await swap(Q.get('v') || 'foundry'); H.ready = true;
})();
