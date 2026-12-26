// Runs materials_mix.lifecycle on a real device. window.H.extra = failures
import * as THREE from 'three/webgpu';
import { createMaterials, sampleSet, wetted } from '../src/render/materials/index.js';
import { lifecycle } from './materials_mix.js';
import { uv, vec4 } from 'three/tsl';
const H = window.H = { ready: false, errs: [], frames: 0 }; addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
(async () => {
  const r = new THREE.WebGPURenderer({ forceWebGL: location.search.includes('webgl') }); r.setSize(innerWidth, innerHeight); document.body.style.margin = 0; document.body.append(r.domElement); await r.init();
  const M = createMaterials({ renderer: r, tier: 'high' }); H.extra = await lifecycle(M, THREE, r);
  // the helpers in somebody else's material, next to the tier-switched library
  const own = new THREE.MeshBasicNodeMaterial(), s = M.sample('brick', uv().mul(3)), w = wetted(s.albedo, s.roughness, .8, uv().x), fb = M.fn('fb'); own.fragmentNode = vec4(w.color.mul(fb(uv().mul(8), uv().mul(0).add(8), 1, 4).mul(.3).add(1)), 1); void sampleSet;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, .1, 100); cam.position.z = 4; scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 3)); const a = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), own); a.position.x = -1.1; const b = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), M.get('brick')); b.position.x = 1.1; scene.add(a, b);
  await M.ready(); r.setAnimationLoop(() => { r.render(scene, cam); H.frames++; H.ready = true; H.stats = M.stats(); });
})().catch(e => H.errs.push(String(e.stack || e)));
