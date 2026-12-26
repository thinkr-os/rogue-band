// ?ids=villain,widow or all. &back=1
import { harness } from './lib/harness.js';
import { buildGuitar, guitarParts } from '../src/render/characters/guitar/build.js';
import { GUITAR_IDS } from '../src/render/characters/guitar/designs.js';
import { loadDetail } from '../src/render/characters/material.js';
const q = new URLSearchParams(location.search);
harness(async (h) => {
  const ids = q.get('ids') ? q.get('ids').split(',') : GUITAR_IDS, cols = +(q.get('cols') || 4); await loadDetail(); const t0 = performance.now(); H.info = {};
  ids.forEach((id, i) => { const a = performance.now(); guitarParts(id); H.shape = (H.shape || 0) + performance.now() - a; const g = buildGuitar(id, { renderer: h.renderer, tier: 'ultra' }); H.info[id] = Math.round(g.userData.tris); const w = new h.THREE.Group(); w.add(g); g.position.x = -.18; w.position.set((i % cols - (Math.min(cols, ids.length) - 1) / 2) * 1.12, 2.6 - Math.floor(i / cols) * .52 + (Math.ceil(ids.length / cols) - 1) * .26, -1); w.rotation.set(-.12, (q.get('back') ? Math.PI : 0) + +(q.get('yaw') || -.25), +(q.get('roll') || .12)); h.scene.add(w); }); H.info.ms = performance.now() - t0; H.info.shapeMs = H.shape;
  h.lights[0].position.set(2.5, 5, 6); h.lights[0].intensity = 420; h.lights[0].color.set('#fff2e2');
}, { stage: true, cam: '0,2.6,2.2,0,2.6,-1', fov: 36 });
