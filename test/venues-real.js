// Same page on the real engine. Same query as venues.js plus ?scale=
import { createEngine } from '../src/render/engine/index.js';
import { settings } from '../src/core/settings.js';
import { stage, hud } from './venues-stage.js';
const Q = new URLSearchParams(location.search);
async function real() {
  const H = window.H = { ready: false, errs: [], frames: 0 }; addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason))); document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';
  if (Q.has('scale')) settings.v.renderScale = +Q.get('scale'); const e = window.E = await createEngine({ parent: document.body, tier: Q.get('tier') || 'high', benchmark: false, webgl: Q.has('webgl') }), t0 = performance.now(), frame = await stage({ q: Q, scene: e.scene, camera: e.camera, renderer: e.renderer }, e); e.setVenue(V); const t1 = performance.now(); await e.compile(); H.compileMs = performance.now() - t1; H.setupMs = t1 - t0;
  if (Q.has('hud')) hud(Q.get('hud') === '1' ? 'solo' : Q.get('hud')); let last = performance.now(); e.renderer.setAnimationLoop(now => { const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now; frame(dt); e.render(T.frozen !== null ? Object.create(T.state, { dt: { value: 1 / 60 } }) : T.state); if (Q.has('nohaze')) e.debug.haze = false; H.gpuMs = e.stats.gpuMs; H.fps = e.stats.fps; if (H.frames % 30 === 1) H.info = { draws: e.renderer.info.render.drawCalls, tris: e.renderer.info.render.triangles, ...e.stats, marks: e.profiler?.ms ? { ...e.profiler.ms } : undefined }; if (++H.frames === 5) H.ready = true; });
}
real();
