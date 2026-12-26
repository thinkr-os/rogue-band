// Lit test stage for visual modules. Usage:
//   import { harness } from './lib/harness.js';
//   harness(async (h) => { h.scene.add(thing); h.onFrame(show => thing.update(show)); }, { stage: true });
// URL: ?cam=x,y,z,tx,ty,tz&fov=50&gi=vxgi|ssgi|none&tier=ultra&t=12.5 (freeze show time) &webgl &noroom &exposure=1
// window.H = { ready, errs, gpuMs, fps, frames, renderer, scene, camera, show }
import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView, velocity, metalness, roughness, vec2, vec4, diffuseColor, packNormalToRGB, unpackRGBToNormal, sample } from 'three/tsl';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { vxgi } from 'three/addons/lighting/vxgi/VXGINode.js';
import { ShowState } from '../../src/core/show.js';
import { fakeChart } from './fakeChart.js';
export async function harness(setup, opts = {}) {
  const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0 };
  addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
  document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';
  const renderer = H.renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: q.has('webgl') });
  renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = +(q.get('exposure') || 1); renderer.shadowMap.enabled = true;
  document.body.append(renderer.domElement); await renderer.init();
  const scene = H.scene = new THREE.Scene(), c = (q.get('cam') || opts.cam || '0,3,11,0,1.8,0').split(',').map(Number);
  const camera = H.camera = new THREE.PerspectiveCamera(+(q.get('fov') || opts.fov || 50), innerWidth / innerHeight, .05, 2000); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]);
  const lights = [];
  if (opts.stage && !q.has('noroom')) {
    const m = (col, r) => new THREE.MeshStandardNodeMaterial({ color: col, roughness: r }), add = (g, mt, x, y, z) => { const o = new THREE.Mesh(g, mt); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
    add(new THREE.BoxGeometry(40, .2, 40), m(0x2c2c30, .35), 0, -.1, 0); add(new THREE.BoxGeometry(14, 1.2, 8), m(0x3a2f28, .55), 0, .6, -4); add(new THREE.BoxGeometry(24, 9, .3), m(0x6b6660, .9), 0, 4.5, -9);
  }
  if (opts.lights !== false) {
    const key = new THREE.SpotLight(0xffd9b0, 700, 40, .5, .6, 2); key.position.set(5, 8, 7); const rim = new THREE.SpotLight(0x5a8cff, 900, 40, .6, .6, 2); rim.position.set(-6, 7, -7); const red = new THREE.SpotLight(0xff3019, 700, 40, .5, .6, 2); red.position.set(6, 7, -7);
    for (const l of [key, rim, red]) { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.0005; l.target.position.set(0, 1.4, -2); scene.add(l, l.target); lights.push(l); }
    scene.add(new THREE.HemisphereLight(0x8899bb, 0x332211, .35));
  }
  const show = H.show = new ShowState(), chart = opts.chart || fakeChart(); show.setChart(chart);
  const frameFns = [], h = { THREE, renderer, scene, camera, lights, show, chart, q, overlay: null, onFrame: f => frameFns.push(f) };
  try { await setup(h); } catch (e) { H.errs.push('SETUP ' + e.stack); console.error(e); return; }
  let pp = null;
  if (!opts.raw) {
    const gi = q.get('gi') || opts.gi || 'ssgi', sp = pass(scene, camera);
    sp.setMRT(mrt({ output, normal: packNormalToRGB(normalView), diffuseColor, velocity, metalrough: vec2(metalness, roughness) }));
    for (const k of ['normal', 'diffuseColor', 'metalrough']) sp.getTexture(k).type = THREE.UnsignedByteType; sp.getTexture('velocity').format = THREE.RGFormat; sp.getTexture('metalrough').format = THREE.RGFormat;
    const col = sp.getTextureNode('output'), dep = sp.getTextureNode('depth'), nt = sp.getTextureNode('normal'), dif = sp.getTextureNode('diffuseColor'), mr = sp.getTextureNode('metalrough'), nrm = sample(uv => unpackRGBToNormal(nt.sample(uv)));
    let o = col;
    if (gi === 'ssgi') { const g = ssgi(col, dep, nrm, camera); g.sliceCount.value = 2; g.stepCount.value = 8; o = vec4(col.rgb.mul(g.getAONode().r).add(dif.rgb.mul(g.getGINode().rgb)), 1); }
    else if (gi === 'vxgi' && renderer.backend.isWebGPUBackend) { const g = vxgi(dep, nrm, scene, camera, 128); o = vec4(col.rgb.mul(g.getAONode().r).add(dif.rgb.mul(g.getGINode().rgb)), 1); }
    if (gi !== 'none') { const s = ssr(col, dep, nrm, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: true, camera }); o = vec4(o.rgb.add(s.rgb.mul(.4)), 1); }
    o = traa(o, dep, sp.getTextureNode('velocity'), camera); o = o.add(bloom(o, .2, .4, 1));
    pp = new THREE.RenderPipeline(renderer); pp.outputNode = o;
  }
  h.pipeline = pp;
  const timer = new THREE.GPUTimer(renderer), g = []; let busy = false, last = performance.now(), t = q.has('t') ? +q.get('t') : 0, t0 = 0;
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now; if (!q.has('t')) t = (t + dt) % chart.duration;
    const p = ((t * chart.tempo.bpm / 60) % 1), k = Math.exp(-p * 5);
    show.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4 + .2 * Math.sin(t * 3), high: Math.exp(-((p * 2) % 1) * 6) * .7, rms: .5 + k * .3 }, session: h.session, events: [] });
    for (const f of frameFns) f(show, dt);
    const tm = !busy; if (tm) { busy = true; timer.begin(); }
    if (h.render) h.render(show); else if (pp) pp.render(); else renderer.render(scene, camera);
    if (tm) timer.end().then(v => { busy = false; if (v && H.frames > 40) { g.push(v.delta); if (g.length > 200) g.shift(); H.gpuMs = [...g].sort((a, b) => a - b)[g.length >> 1]; } });
    if (++H.frames === 20) t0 = now; if (H.frames > 20) H.fps = (H.frames - 20) / (now - t0) * 1000; if (H.frames === 5) H.ready = true;
  });
}
