// The library inside the real engine: VXGI, SSR, its own shadow pass and G-buffer. ?scene=<materials_mix scene>|inst|props  &tier=&webgl&view=gi|normal|albedo&wet=&rain=&snow=&scale=&cam=&fov=&exposure=&dim
import * as THREE from 'three/webgpu';
import { createEngine, fixture } from '../src/render/engine/index.js';
import { ShowState } from '../src/core/show.js';
import { createMaterials, setWeather } from '../src/render/materials/index.js';
import { build } from './materials_mix.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0 }, num = (k, d) => q.has(k) ? +q.get(k) : d;
addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';
(async () => {
  const e = await createEngine({ parent: document.body, tier: q.get('tier') || 'ultra', webgl: q.has('webgl'), benchmark: false }), t0 = performance.now(), M = window.M = createMaterials({ renderer: e.renderer, tier: q.get('tier') || 'ultra' });
  setWeather({ wetness: num('wet', 0), rain: num('rain', 0), snow: num('snow', 0) }); if (q.has('scale')) e.fixedScale = num('scale', 1); e.debug.view = q.get('view') || ''; e.post.exposure = num('exposure', 1);
  const group = new THREE.Group(), lights = [], add = (g, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; group.add(o); return o; };
  const lamp = (o) => { const l = fixture({ penumbra: .6, castShadow: true, hero: 6, beam: .05, radius: .12, ...o }); group.add(l, l.target); lights.push(l); return l; }, k = q.has('dim') ? .25 : 1;
  lamp({ candela: 900 * k, kelvin: 3600, angle: .5, position: [-4.5, 5.5, 5.5], target: [0, 1, 0] }); lamp({ candela: 500 * k, color: 0x5a8cff, angle: .5, position: [5.5, 5, 3.5], target: [0, 1, 0] }); lamp({ candela: 500 * k, color: 0xff5a30, angle: .5, position: [3, 6, -1.8], target: [0, .5, 1.5], castShadow: false });
  group.add(new THREE.HemisphereLight(0x8899bb, 0x443830, num('amb', .5)));
  const s = q.get('scene') || 'props', cam = (q.get('cam') || '2.4,1.7,4.6,0,1,0').split(',').map(Number); e.camera.fov = num('fov', 42); e.camera.position.set(cam[0], cam[1], cam[2]); e.camera.lookAt(cam[3], cam[4], cam[5]);
  const box = (w, h, d) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < u.count; i++) { const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)); u.setXY(i, u.getX(i) * (nx > .5 ? d : w), u.getY(i) * (ny > .5 ? d : h)); } return g; };
  if (s === 'props' || s === 'inst') {
    add(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), M.get(q.get('ground') || 'stage', { projection: 'world', ...JSON.parse(q.get('go') || '{}') }), 0, 0, 0); const wall = new THREE.PlaneGeometry(14, 6), u = wall.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 14, u.getY(i) * 6); add(wall, M.get(q.get('wall') || 'brick', JSON.parse(q.get('wo') || '{}')), 0, 3, -2.6);
    if (s === 'props') {
      for (let i = 0; i < 2; i++) { add(box(.76, .76, .36), M.get('tolex'), -1.6 + i * .8, .38, -1.4); const g = add(new THREE.PlaneGeometry(.68, .66), M.get('grille', { uvSize: [.68, .66] }), -1.6 + i * .8, .38, -1.4 + .1805); g.castShadow = false; }
      const curtain = new THREE.PlaneGeometry(2.4, 4, 240, 4), p = curtain.attributes.position, cu = curtain.attributes.uv; for (let i = 0; i < p.count; i++) { p.setZ(i, Math.sin(p.getX(i) * 19) * .07 + Math.sin(p.getX(i) * 7.3) * .04); cu.setXY(i, cu.getX(i) * 3, cu.getY(i) * 4); } curtain.computeVertexNormals(); add(curtain, M.get('velvet', { side: THREE.DoubleSide }), 2.3, 2, -1.7);
      ['nitro', 'metal_flake', 'burst_maple', 'chrome', 'brass', 'skin', 'wax', 'leather'].forEach((m, i) => add(new THREE.SphereGeometry(.2, 64, 48), M.get(m, { projection: 'triplanar' }), -1.6 + (i % 4) * .62, .2, .1 + Math.floor(i / 4) * .8));
      add(box(1.2, .9, .9), M.get('steel_painted', { wear: .4, dirt: .3 }), 1.5, .45, -.6, .5); add(new THREE.CylinderGeometry(.29, .29, .88, 64), M.get('steel_rusted', { projection: 'triplanar' }), 2.6, .44, .4);
    } else {
      const N = 60, m4 = new THREE.Matrix4(), put = (geo, mat, y, z) => { const I = new THREE.InstancedMesh(geo, mat, N); for (let i = 0; i < N; i++) I.setMatrixAt(i, m4.makeTranslation(-3 + (i % 10) * .66, y + Math.floor(i / 10) * .33, z)); I.castShadow = I.receiveShadow = true; group.add(I); return I; };
      put(box(.6, .3, .4), M.get('wood_rough'), .15, -1.6); put(new THREE.SphereGeometry(.13, 32, 24), M.get('rock', { projection: 'triplanar', scale: .12 }), .13, .3).count = 10; put(box(.3, .3, .3), M.get('steel_painted', { projection: 'triplanar', vary: .8 }), .15, 1.2).count = 10;
      for (let i = 0; i < 5; i++) { const b = add(box(.3, .3, .3), M.get('leather', { projection: 'triplanar', vary: 1 }), -3 + i * .66, .15, 2); b.userData.seed = i * .37; }
    }
  } else await build({ h: { scene: group }, M, add, q, THREE });
  await M.ready(); H.genMs = performance.now() - t0; H.stats = M.stats();
  const venue = { id: 'materials', group, lights, giBounds: new THREE.Box3(new THREE.Vector3(-7, -.2, -3), new THREE.Vector3(7, 6, 7)), update() {}, dispose() {} }; e.setVenue(venue); const show = H.show = new ShowState(), t1 = performance.now(); await e.compile(); H.compileMs = Math.round(performance.now() - t1); let last = performance.now();
  e.renderer.setAnimationLoop(now => { const dt = Math.min(.1, (now - last) / 1000); last = now; show.update({ dt }); M.update(show); e.render(show); H.gpuMs = e.stats.gpuMs; H.extra = { compile: H.compileMs, gi: e.gi?.info }; if (++H.frames === 40) H.ready = true; });
})().catch(e => { H.errs.push('BOOT ' + (e.stack || e)); console.error(e); });
