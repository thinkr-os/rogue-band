// What the sky can see: a height map drawn once from straight above, so rain, splashes, puddles and snow stop at roofs and land on whatever is under them.
import * as THREE from 'three/webgpu';
import { Fn, positionWorld, uniform, varying, vec4 } from 'three/tsl';
import { SHELTER } from './shared.js';
import { target } from './pass.js';

export function bakeShelter(renderer, root, { min, max, size = 512 }) {
  const rt = target(size, size, { type: THREE.HalfFloatType, name: 'Shelter' }); rt.depthBuffer = true; rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
  const rect = uniform(new THREE.Vector4(min[0], min[1], 1 / (max[0] - min[0]), 1 / (max[1] - min[1]))), y0 = -60, y1 = 60, gl = renderer.coordinateSystem === THREE.WebGLCoordinateSystem, y = varying(positionWorld.y, 'v_shelterY');
  const m = new THREE.NodeMaterial(); m.name = 'Shelter'; m.side = THREE.DoubleSide; m.fog = false; m.lights = false; m.blending = THREE.NoBlending; m.fragmentNode = vec4(y, 0, 0, 1);
  // drawn straight into texture space: u along x, v along z, highest surface wins
  m.vertexNode = Fn(() => { const p = positionWorld, q = p.xz.sub(rect.xy).mul(rect.zw), z = p.y.sub(y0).div(y1 - y0).oneMinus(); return vec4(q.x.mul(2).sub(1), q.y.mul(2).sub(1).mul(-1), gl ? z.mul(2).sub(1) : z, 1); })();
  const hidden = [], scene = new THREE.Scene(), home = root.parent, cam = new THREE.OrthographicCamera(); root.updateMatrixWorld(true);
  root.traverse(o => { const s = o.material && (Array.isArray(o.material) ? o.material[0] : o.material); if (o.visible && ((o.isMesh && (s.transparent || s.lights === false || s.userData?.isSky || o.userData.fx || o.userData.noShelter || o.isSkinnedMesh)) || o.isLight || o.isSprite || o.isPoints || o.isLine)) { o.visible = false; hidden.push(o); } });
  const culled = []; root.traverse(o => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } }); const at = home ? home.children.indexOf(root) : -1;
  let st = null; try {
    scene.add(root); scene.overrideMaterial = m; st = THREE.RendererUtils.resetRendererState(renderer, {}); renderer.setClearColor(new THREE.Color(-1e4, 0, 0), 1); renderer.setRenderTarget(rt); renderer.autoClear = true; renderer.render(scene, cam);
  } finally { if (st) THREE.RendererUtils.restoreRendererState(renderer, st); scene.remove(root); if (home) { home.add(root); if (at >= 0) { home.children.pop(); home.children.splice(at, 0, root); } } for (const o of hidden) o.visible = true; for (const o of culled) o.frustumCulled = true; m.dispose(); }
  SHELTER.map.value = rt.texture; SHELTER.rect.value.copy(rect.value); SHELTER.on.value = 1;
  return { dispose() { SHELTER.on.value = 0; SHELTER.map.value = SHELTER.open; rt.dispose(); }, target: rt };
}
