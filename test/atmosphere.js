// Cliff test scene on the real engine.
// ?hours=18.2&weather=clear&tier=ultra&cam=x,y,z,tx,ty,tz&fov=55&only=ocean,grass,stage,trees,particles &window &music=0..1 &wind=10 (seconds simulated first) &t=12 (frozen clock) &webgl &scale=1
import * as THREE from 'three/webgpu';
import { mix, step, vec3 } from 'three/tsl';
import { createEngine } from '../src/render/engine/index.js';
import { createAtmosphere, createHeadland } from '../src/render/atmosphere/index.js';
import { ShowState } from '../src/core/show.js';
import { settings } from '../src/core/settings.js';
import { fakeChart } from './lib/fakeChart.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], frames: 0, cpu: [], pool: [] }, num = (k, d) => q.has(k) ? +q.get(k) : d;
addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';
const has = k => !q.has('only') || q.get('only').split(',').includes(k);
const lap = (() => { let t = performance.now(); return n => { const u = performance.now(); (H.laps ||= {})[n] = Math.round(u - t); t = u; }; })();
async function main() {
  H.settings = settings; const t0 = performance.now(), engine = H.engine = await createEngine({ parent: document.body, tier: q.get('tier') || 'ultra', webgl: q.has('webgl'), benchmark: false }); if (q.has('scale')) engine.fixedScale = +q.get('scale'); settings.v.renderScale = 0; lap('engine'); engine.post.haze = num('haze', .001); if (q.has('view')) engine.debug.view = q.get('view');
  const camera = H.camera = engine.camera, c = (q.get('cam') || '26,7,30,-8,1,-30').split(',').map(Number); camera.fov = num('fov', 55); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]);
  const atm = window.A = createAtmosphere({ engine, tier: engine.tier, venue: q.get('venue') || (q.has('window') ? 'foundry' : 'coast'), hours: num('hours', 18), weather: q.get('weather') || 'clear' }); atm.music = num('music', 0); atm.autopilot = q.has('auto'); lap('createAtmosphere');
  const group = new THREE.Group(), add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat.isMaterial ? mat : new THREE.MeshStandardNodeMaterial(mat)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  if (q.has('window')) { // a dark hall with tall windows
    const wall = { color: 0x55504a, roughness: .9 }; add(new THREE.BoxGeometry(24, .3, 30), { color: 0x3a3632, roughness: .35 }, 0, -.15, 0); add(new THREE.BoxGeometry(24, .4, 30), wall, 0, 12, 0); add(new THREE.BoxGeometry(.4, 12, 30), wall, 12, 6, 0); for (const z of [-14.8, 14.8]) add(new THREE.BoxGeometry(24, 12, .4), wall, 0, 6, z);
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(.6, 12, 2.6), wall, -12, 6, -13.7 + i * 6.8); add(new THREE.BoxGeometry(.6, 3, 30), wall, -12, 1.5, 0); add(new THREE.BoxGeometry(.6, 2, 30), wall, -12, 11, 0); atm.attach(group); atm.placeMoon(-118, 34, .42);
  } else {
    const land = window.L = createHeadland({ tier: engine.tier }); group.add(land.group); lap('headland'); atm.attach(group); lap('attach');
    if (has('ocean')) atm.addOcean({ level: land.seaLevel, shore: land.shore }); lap('ocean');
    if (has('stage')) { const steel = { color: 0x888c90, roughness: .4, metalness: .9 }; add(new THREE.BoxGeometry(16, 1.2, 10), { color: 0x4a3a2c, roughness: .7 }, 0, .6, -5); for (const x of [-7.7, 7.7]) for (const z of [-.5, -9.5]) add(new THREE.BoxGeometry(.4, 8, .4), steel, x, 5, z); add(new THREE.BoxGeometry(17, .35, 11), { color: 0x2b2b2e, roughness: .8 }, 0, 9.1, -5); add(new THREE.CapsuleGeometry(.28, 1.25, 8, 16), { color: 0x7a1c16, roughness: .7 }, 0, 2.1, -2); }
    if (has('trees')) atm.addPlants(land.plants); lap('plants');
    if (has('flags')) atm.addFlags([-11, -13.5, 11, 13.5].map((x, i) => ({ x, y: 7.5, z: 2 + (i & 1) * 2, width: 2.6, height: 1.5, id: i })), { color: (uv, id) => mix(vec3(.012, .012, .014), vec3(.55, .36, .06), step(0, uv.y.sub(uv.x.mul(.8)).sub(.1)).mul(step(-1, id))) });
    if (q.has('pool')) atm.addPool({ centre: [4, 11], radius: 4.5, level: .06 });
    if (has('stage')) atm.bakeShelter(group, { min: [-40, -25], max: [40, 55] }); lap('shelter');
    if (has('particles')) atm.addParticles(); if (q.has('embers')) atm.addEmbers({ at: [-5, 1.3, -1] });
    if (has('grass')) atm.addGrass({ bounds: [-120, -30, 120, 150], height: land.height, mask: (x, z) => land.grassMask(x, z) * (Math.abs(x) < 8.6 && z > -10.6 && z < .6 ? 0 : 1) }); lap('grass');
  }
  const chart = fakeChart(), show = H.show = new ShowState(); show.setChart(chart);
  lap('rest'); engine.setVenue({ group, giBounds: new THREE.Box3(new THREE.Vector3(-14, -1, -14), new THREE.Vector3(14, 12, 18)) });
  for (let i = 0, n = num('wind', 4) * 60; i < n; i++) atm.simulate({ dt: 1 / 60, energy: .4, drop: 0 });
  lap('simulate'); await engine.compile(); lap('compile'); H.loadMs = Math.round(performance.now() - t0);
  let last = performance.now(), t = num('t', 0), f0 = 0; engine.profiler && (engine.profiler.detail = q.has('detail'));
  const loop = now => {
    requestAnimationFrame(loop); const dt = H.freeze ? 0 : Math.min(.1, Math.max(0, (now - last) / 1000)); last = now; if (!q.has('t')) t = (t + dt) % chart.duration; const p = (t * chart.tempo.bpm / 60) % 1, k = Math.exp(-p * 5);
    show.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4 + .2 * Math.sin(t * 3), high: .4, rms: .5 + k * .3 }, events: [] }); H.before?.(show, dt);
    const c0 = performance.now(), T = H.passes && (H.pool.pop() || new THREE.GPUTimer(engine.renderer)); T?.begin(); atm.update(show); T?.end().then(m => { H.pool.push(T); if (m) H.passes.push(m.delta); }, () => { }); const c1 = performance.now(); engine.render(show); H.cpu.push(c1 - c0); if (H.cpu.length > 200) H.cpu.shift();
    H.gpuMs = engine.stats.gpuMs; if (++H.frames === 30) f0 = now; if (H.frames > 30) H.fps = (H.frames - 30) / (now - f0) * 1000; if (H.frames === 6) H.ready = true;
  };
  requestAnimationFrame(loop);
}
main().catch(e => { H.errs.push('SETUP ' + e.stack); console.error(e); });
