// The kit and the backline on the real stage, frozen: H.at(t) plays up to a second of the song, H.look({cam, fov} | {shot, u}) moves the camera, H.cost() returns the profiler. ?v=foundry&tier=high&webgl&crowd=0&scale=.5&flat (work lights: the show's light held at one bright look)
import { createEngine } from '../src/render/engine/index.js';
import { createMaterials } from '../src/render/materials/index.js';
import { createAtmosphere } from '../src/render/atmosphere/index.js';
import { createVenue } from '../src/render/venues/index.js';
import { createBand, createCrowd } from '../src/render/characters/index.js';
import { ShowState } from '../src/core/show.js';
import { settings } from '../src/core/settings.js';
import { fakeChart } from './lib/fakeChart.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0 }; addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same picture every time
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden'; const er = console.error; console.error = (...a) => { H.errs.push(a.map(String).join(' ').slice(0, 900)); er(...a); };
(async () => {
  if (q.has('scale')) settings.v.renderScale = +q.get('scale'); const e = H.engine = await createEngine({ parent: document.body, tier: q.get('tier') || 'high', benchmark: false, webgl: q.has('webgl') }), tier = e.tier, id = q.get('v') || 'foundry', materials = createMaterials({ renderer: e.renderer, tier }), atm = createAtmosphere({ engine: e, tier, venue: id }), V = H.venue = createVenue(id, { engine: e, materials, atmosphere: atm, tier, seed: 5 }); await materials.ready?.();
  let a = performance.now(); const band = H.band = await createBand({ engine: e, materials, anchors: V.anchors, look: { villain: 'vane', guitar: 'villain' } }); H.bandMs = performance.now() - a; const crowd = q.get('crowd') === '0' ? null : await createCrowd({ engine: e, materials, areas: V.crowdAreas, tier }); V.group.add(band.group); if (crowd) V.group.add(crowd.group); e.setVenue(V); a = performance.now(); await e.compile(); H.compileMs = performance.now() - a;
  const chart = fakeChart(), s = H.show = new ShowState(); s.setChart(chart); s.crowd = .8; s.rock = .7; let t = 0, still = null; const bpm = chart.tempo.bpm, cpu = [];
  const step = (dt) => { t += dt; const ph = (t * bpm / 60) % 1, k = Math.exp(-ph * 5); s.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4 + .2 * Math.sin(t * 3), high: Math.exp(-((ph * 2) % 1) * 6) * .7, rms: .5 + k * .3 }, events: [] }); const a = performance.now(); band.update(s); cpu.push(performance.now() - a); crowd?.update(s); V.update(s); atm.update?.(s); };
  H.at = (at, pre = 6) => { s.seek(Math.max(-3, at - pre)); t = Math.max(-3, at - pre); while (t < at - 1e-6) step(1 / 60); }; H.look = (o) => { still = o; if (o.shot) { V.autoCamera = true; V.director.pin(o.shot, o.u ?? .5); } else V.autoCamera = false; e.cut?.(); };
  H.cost = () => ({ gpu: e.profiler?.report(), draws: e.renderer.info.render.drawCalls, tris: e.renderer.info.render.triangles }); H.reset = () => { e.profiler.passes = {}; if (e.profiler.samples) e.profiler.samples.length = 0; cpu.length = 0; }; H.cpu = () => { const c = [...cpu].sort((a, b) => a - b); return +(c[c.length >> 1] || 0).toFixed(3); };
  H.stats = () => { let k = 0, kd = 0, g = 0, gd = 0; band.performers.drums.kit.group.traverse(o => { if (o.isMesh) { kd++; k += o.geometry.index.count / 3; } }); V.group.traverse(o => { if (o.isMesh && /^gear/.test(o.name)) { gd++; g += o.geometry.index.count / 3; } }); return { kitTris: k, kitDraws: kd, gearTris: g, gearDraws: gd, mic: band.performers.singer.micMesh.geometry.index.count / 3, bandMs: Math.round(H.bandMs), compileMs: Math.round(H.compileMs), tier, webgl: !!e.renderer.backend.isWebGLBackend }; };
  H.at(+(q.get('t') || 33)); H.look({ shot: 'master' }); H.live = q.has('live');
  e.renderer.setAnimationLoop(() => { step(H.live ? 1 / 60 : 1e-6); const c = e.camera; if (still?.cam) { c.position.set(...still.cam.slice(0, 3)); c.fov = still.fov || 40; c.lookAt(...still.cam.slice(3)); c.updateProjectionMatrix(); c.updateMatrixWorld(); if (e.post) { e.post.dofAperture = still.dof || 0; } } e.render(s); if (++H.frames === 30) H.ready = true; });
})().catch(e => H.errs.push(String(e.stack || e)));
