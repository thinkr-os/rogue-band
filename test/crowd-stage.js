// The audience in the real engine with the full cast, made for comparing: a moment of the song is simulated in fixed steps and then stands still.
// window.go(t, shot, u) → resolves when the picture has settled | window.live(true) lets it run | window.cost(show) GPU ms per pass | ?v=foundry&tier=high&scale=1&webgl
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
  const e = window.E = await createEngine({ parent: document.body, tier: Q.get('tier') || 'high', benchmark: false, webgl: Q.has('webgl') }), tier = e.tier, materials = createMaterials({ renderer: e.renderer, tier }); await materials.ready(); const show = window.S = new ShowState(), chart = fakeChart(); let A, V, B, C, on = false, t = 0, live = false, pin = null, steps = 0; H.cpu = [];
  window.swap = async (id) => { on = false; if (V) { e.setVenue(null); for (const x of [B, C, V, A]) x?.dispose(); } A = createAtmosphere({ engine: e, tier, venue: id }); V = window.V = createVenue(id, { engine: e, materials, atmosphere: A, tier, seed: 5 }); B = await createBand({ engine: e, materials, anchors: V.anchors }); const t0 = performance.now(); C = window.C = await createCrowd({ engine: e, materials, areas: V.crowdAreas, tier }); H.crowdMs = Math.round(performance.now() - t0); V.group.add(B.group, C.group); e.setVenue(V); await e.compile(); show.setChart(chart); on = true; };
  const step = (dt) => { t += dt; const p = (t * chart.tempo.bpm / 60) % 1, k = Math.exp(-Math.max(0, p) * 5); show.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4, high: .3, rms: .5 + .3 * k }, events: [] }); if (H.mood !== undefined) show.crowd = H.mood; if (pin && V.director.shot?.id !== pin[0]) V.director.pin(...pin); V.update(show); A.update(show); B.update(show); const w = performance.now(); C.update(show); if (live) { H.cpu.push(performance.now() - w); if (H.cpu.length > 400) H.cpu.shift(); } };
  window.go = async (at, shot, u = .5) => { live = false; t = at - 4; show.seek(t); show.crowd = .8; pin = shot && shot !== '-' ? [shot, u] : null; if (pin) V.director.pin(...pin); steps = 240; while (steps > 0) await new Promise(f => setTimeout(f, 20)); if (pin) V.director.pin(...pin); const f = H.frames + 45; while (H.frames < f) await new Promise(f => setTimeout(f, 20)); };
  window.live = (x) => { live = x; H.cpu = []; };
  /** Medians over `n` frames of standing picture. */ window.cost = async (seen = true, n = 60) => { C.group.visible = seen; const w = H.frames + 12; while (H.frames < w) await new Promise(f => setTimeout(f, 10)); e.profiler.passes = {}; e.profiler.samples.length = 0; const f = H.frames + n; while (H.frames < f) await new Promise(f => setTimeout(f, 10)); const r = e.profiler.report(); C.group.visible = true; return r; };
  e.renderer.setAnimationLoop(() => { if (!on) return; if (steps > 0) { for (let i = 0; i < 4 && steps > 0; i++, steps--) step(1 / 60); } else step(live ? 1 / 60 : 0); e.render(show); H.frames++; });
  await swap(Q.get('v') || 'foundry'); H.ready = true;
})();
