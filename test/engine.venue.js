// The engine under a real load: venue + atmosphere + band + crowd + highway, every module the app uses, on a fixed clock.
//   ?v=foundry|cathedral|coast &dress= &tier= &t=40 (freeze) &shot=<id>&u=.5 &cam=x,y,z,tx,ty,tz&fov= &scale= &off= &view= &profile &nohw &noband &nocrowd &noatm
import * as THREE from 'three/webgpu';
import { createEngine, clearTierCache, TIERS } from '../src/render/engine/index.js';
import { createMaterials } from '../src/render/materials/index.js';
import { createAtmosphere } from '../src/render/atmosphere/index.js';
import { createVenue } from '../src/render/venues/index.js';
import { createBand, createCrowd } from '../src/render/characters/index.js';
import { createHighway } from './out/engine.hw.js';
import { ShowState } from '../src/core/show.js';
import * as game from '../src/game/index.js';
import { fakeChart } from './lib/fakeChart.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0, THREE, t: +(q.get('t') || 0), marks: {} }, num = (k, d) => q.has(k) ? +q.get(k) : d;
addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden'; const stage = document.createElement('div'); stage.style.cssText = 'position:absolute;inset:0'; document.body.append(stage);
for (const [k, v] of new URLSearchParams(location.search)) if (k.startsWith('T.')) TIERS[new URLSearchParams(location.search).get('tier') || 'high'][k.slice(2)] = JSON.parse(v); // ?T.spotTaps=7 overrides a tier value
(async () => {
  if (q.has('fresh')) clearTierCache(); const t0 = performance.now(), e = H.engine = await createEngine({ parent: stage, tier: q.get('tier') || undefined, webgl: q.has('webgl') }), tier = e.tier; H.boot = performance.now() - t0;
  const chart = fakeChart(), show = H.show = new ShowState(); let materials = createMaterials({ renderer: e.renderer, tier }); await materials.ready?.(); let cur = null, hw = null, sess = null;
  H.load = async (id, dressing) => {
    if (cur) { e.setVenue(null); cur.band?.dispose(); cur.crowd?.dispose(); cur.v.dispose(); cur.atm?.dispose(); cur = null; } if (!id) return; const t1 = performance.now(), atm = q.has('noatm') ? null : await createAtmosphere({ engine: e, tier, venue: id }), v = await createVenue(id, { engine: e, materials, atmosphere: atm, tier, dressing });
    const band = q.has('noband') ? null : await createBand({ engine: e, materials, anchors: v.anchors, look: {} }), crowd = q.has('nocrowd') ? null : await createCrowd({ engine: e, materials, areas: v.crowdAreas, tier }); if (band) v.group.add(band.group); if (crowd) v.group.add(crowd.group);
    v.lightShow?.program?.({ ...chart, songId: 'fake' }); e.setVenue(v); if (!hw && createHighway && !q.has('nohw')) { hw = H.highway = await createHighway({ engine: e, playerCount: 1 }); sess = new game.GameSession({ chart, track: 'guitar', difficulty: 'hard', modifiers: [], loadout: [], mode: 'demo', seed: 1, player: 0, assist: { noFail: true } }); hw.attach(0, sess, { look: {} }); }
    H.setupMs = performance.now() - t1; const t2 = performance.now(); await e.compile(); H.compileMs = performance.now() - t2; H.gi = e.gi?.info; cur = H.cur = { v, atm, band, crowd };
  };
  show.setChart(chart); await H.load(q.get('v') || 'foundry', q.get('dress') || undefined); const { v } = cur; if (q.has('shot')) v.director.pin(q.get('shot'), num('u', .5));
  if (q.has('scale')) e.fixedScale = num('scale', .75); for (const k of (q.get('off') || '').split(',')) if (k in e.debug) e.debug[k] = false; e.debug.view = q.get('view') || '';
  const step = H.tick = (t, dt, render = true) => {
    const p = (t * 2) % 1, k = Math.exp(-p * 5); show.crowd = .8; show.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4 + .2 * Math.sin(t * 3), high: Math.exp(-((p * 2) % 1) * 6) * .7, rms: .5 + k * .3 }, events: [] }); show.dt = dt; const m = H.marks, T = (n, f) => { const a = performance.now(); f(); m[n] = (m[n] || 0) * .95 + (performance.now() - a) * .05; };
    T('venue', () => cur.v.update(show)); T('atmosphere', () => render ? cur.atm?.update(show) : cur.atm?.simulate?.(show)); if (!render) return; T('band', () => cur.band?.update(show)); T('crowd', () => cur.crowd?.update(show)); if (hw) T('highway', () => { sess.update?.(t); hw.update(show, t, null); });
    if (q.has('cam')) { const c = q.get('cam').split(',').map(Number); e.camera.position.set(...c.slice(0, 3)); e.camera.up.set(0, 1, 0); e.camera.lookAt(...c.slice(3)); e.camera.fov = num('fov', 46); } T('engine', () => e.render(show));
  };
  const frozen = q.has('t'); if (frozen) for (let x = Math.max(0, H.t - 5); x < H.t; x += 1 / 60) step(x, 1 / 60, false); let last = performance.now(); H.dts = []; H.step = null;
  e.renderer.setAnimationLoop(now => { const raw = (now - last) / 1000; last = now; H.dts.push(raw * 1000); if (H.dts.length > 900) H.dts.shift(); if (H.paused || !cur) return; const dt = H.step ?? (frozen && !H.run ? 0 : Math.min(.1, Math.max(0, raw))); H.t = (H.t + dt) % chart.duration; step(H.t, dt); if (++H.frames === 12) H.ready = true; });
})().catch(e => { H.errs.push('BOOT ' + (e.stack || e)); console.error(e); });
