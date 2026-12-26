// Material gallery. ?m=brick,cobble | ?page=walls  &view=balls|wall|floor|mix  &light=neutral|stage|sun  &tier=  &wet= &rain= &snow=  &opts={json} &cam= &gi= &webgl
import * as THREE from 'three/webgpu';
import { harness } from './lib/harness.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createMaterials, setWeather, MATERIAL_NAMES } from '../src/render/materials/index.js';
const q = new URLSearchParams(location.search), names = q.get('m') === '*' ? MATERIAL_NAMES.filter(n => !['stained_glass', 'led', 'lamp', 'hair', 'eye', 'chain_link'].includes(n)) : (q.get('m') || 'brick').split(','), view = q.get('view') || 'balls', light = q.get('light') || 'neutral', O = JSON.parse(q.get('opts') || '{}');
const n = names.length, cols = +(q.get('cols') || Math.min(n, 5)), rows = Math.ceil(n / cols);
const CAM = { balls: `0,${1.1 + rows * .55},${Math.max(3.4, cols * 1.32, rows * 3)},0,${rows * .62 + .1},0`, wall: '0,1.7,3.4,0,1.5,0', floor: '0,1.7,3.6,0,0,-1.6', far: '0,5,22,0,2,0', mix: '2.4,1.7,3.6,0,1,0' };
harness(async h => {
  const { scene, renderer } = h, t0 = performance.now(), M = window.M = createMaterials({ renderer, tier: q.get('tier') || 'ultra' });
  const get = (nm, o = {}) => nm === 'std' ? new THREE.MeshStandardNodeMaterial({ color: 0x777777, roughness: .6 }) : M.get(nm, { ...o, ...O });
  setWeather({ wetness: +(q.get('wet') || 0), rain: +(q.get('rain') || 0), snow: +(q.get('snow') || 0) });
  const add = (g, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  if (light !== 'stage' && !q.has('noenv')) { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .02).texture; scene.environmentIntensity = light === 'sun' ? .15 : .28; }
  if (light === 'neutral') { const k = new THREE.SpotLight(0xfff4e6, 260, 60, .6, .5, 2); k.position.set(-6, 9, 7); k.target.position.set(0, 1, 0); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.bias = -.0004; k.shadow.normalBias = .02; scene.add(k, k.target); const f = new THREE.SpotLight(0xbfd4ff, 60, 60, .7, .8, 2); f.position.set(8, 5, 6); scene.add(f, f.target); const b = new THREE.SpotLight(0xffffff, 120, 60, .7, .8, 2); b.position.set(2, 7, -8); scene.add(b, b.target); scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x55504a, .3)); }
  else if (light === 'sun') { const s = new THREE.DirectionalLight(0xfff0dc, 5); s.position.set(-7, 6, 5); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); Object.assign(s.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 }); s.shadow.bias = -.0004; s.shadow.normalBias = .03; scene.add(s, s.target, new THREE.HemisphereLight(0x9fc0ee, 0x6a5f50, 1.4)); }
  if (view === 'balls') {
    const grey = new THREE.MeshStandardNodeMaterial({ color: 0x4a4a4c, roughness: .7 }); add(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), grey, 0, 0, 0);
    const ball = new THREE.SphereGeometry(.62, 96, 64), uvb = ball.attributes.uv; for (let i = 0; i < uvb.count; i++) uvb.setXY(i, uvb.getX(i) * 3.9, uvb.getY(i) * 1.95); const plinth = new THREE.CylinderGeometry(.36, .42, .22, 48);
    names.forEach((nm, i) => { const x = (i % cols - (cols - 1) / 2) * 1.55, r = rows - 1 - Math.floor(i / cols), z = -(r) * 1.1, y = r * 1.25, m = get(nm, { projection: 'triplanar' }); add(ball, m, x, y + .84, z); add(plinth, m, x, y + .11, z); if (r) add(new THREE.BoxGeometry(1.5, y, .9), grey, x, y / 2, z); });
  } else if (view === 'wall' || view === 'far') {
    const w = view === 'far' ? 14 : 4, tall = view === 'far' ? 9 : 3.4; names.forEach((nm, i) => { const g = new THREE.PlaneGeometry(w / 1, tall), u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * w, u.getY(k) * tall); add(g, get(nm), (i - (n - 1) / 2) * (w + .1), tall / 2, 0); });
    add(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0x3a3a3c, roughness: .8 }), 0, 0, 0);
  } else if (view === 'floor') { const w = q.get('w') ? +q.get('w') : 60 / n; names.forEach((nm, i) => { const g = new THREE.PlaneGeometry(w, 60).rotateX(-Math.PI / 2), u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * w, u.getY(k) * 60); add(g, get(nm, { projection: 'world' }), (i - (n - 1) / 2) * w, 0, 0); }); const c = get('steel_painted', { projection: 'triplanar' }); add(new THREE.BoxGeometry(.6, .6, .6), c, -1.1, .3, -2.4, .5); }
  else if (view === 'mix') { const X = await import('./materials_mix.js'); await X.build({ h, M, add, q, THREE }); }
  await M.ready(); window.H.genMs = performance.now() - t0; window.H.stats = M.stats();
  h.onFrame(show => M.update?.(show));
}, { stage: false, lights: light === 'stage', gi: q.get('gi') || 'none', cam: q.get('cam') || CAM[view], fov: +(q.get('fov') || 40) });
