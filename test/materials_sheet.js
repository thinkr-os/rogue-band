// Contact sheet of baked sets: ?set=brick,cobble &size=1024 &seed=1 &webgl
import * as THREE from 'three/webgpu';
import { texture, uv, vec3, vec4, uniform, float, select } from 'three/tsl';
import { Baker } from '../src/render/materials/bake.js';
import { SURFACES } from '../src/render/materials/surfaces/index.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [] };
addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.body.style.cssText = 'margin:0;background:#111';
(async () => {
  const r = new THREE.WebGPURenderer({ forceWebGL: q.has('webgl') }); r.setSize(innerWidth, innerHeight); r.outputColorSpace = THREE.SRGBColorSpace; document.body.append(r.domElement); await r.init();
  const names = (q.get('set') || Object.keys(SURFACES).join(',')).split(','), b = new Baker(r), size = +(q.get('size') || 1024), reps = +(q.get('rep') || 1);
  const sets = names.map(n => b.request(SURFACES[n], size, +(q.get('seed') || 1))); await b.flush(); H.stats = b.stats;
  const mode = q.get('mode') || 'all', cols = mode === 'all' ? 5 : +(q.get('cols') || Math.ceil(Math.sqrt(names.length * innerWidth / innerHeight))), rows = mode === 'all' ? names.length : Math.ceil(names.length / cols);
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, innerWidth, innerHeight, 0, -1, 1), s = Math.min(innerWidth / cols, innerHeight / rows);
  const put = (node, c, w) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = node; const o = new THREE.Mesh(new THREE.PlaneGeometry(s - 3, s - 3), m); o.position.set((c + .5) * s, innerHeight - (w + .5) * s, 0); scene.add(o); };
  sets.forEach((S, i) => {
    const t = uv().mul(reps), A = texture(S.albedoHeight, t), B = texture(S.normalRough, t), nx = B.x.mul(2).sub(1), ny = B.y.mul(2).sub(1), n = vec3(nx, ny, nx.mul(nx).add(ny.mul(ny)).oneMinus().max(0).sqrt());
    const L = vec3(-.5, .55, .67).normalize(), lit = A.rgb.mul(n.dot(L).max(0).mul(1.5).add(.25)).add(n.dot(L.add(vec3(0, 0, 1)).normalize()).max(0).pow(float(2).div(B.z.pow(4).max(.001)).sub(2).clamp(1, 500)).mul(B.z.oneMinus()).mul(.5));
    if (mode === 'all') [A.rgb, vec3(B.xy, 1), vec3(B.z), vec3(B.w), vec3(A.w)].forEach((x, c) => put(x, c, i)); else put(mode === 'lit' ? lit : A.rgb, i % cols, Math.floor(i / cols));
  });
  r.render(scene, cam); H.ready = true;
})();
