// Bind-pose sculpt review: ?who=vane&yaws=0,40,90,180&cam=... Static, no skeleton.
import { harness } from './lib/harness.js';
import { run } from '../src/render/characters/build/pool.js';
import { figureMaterial, figureGeometry, loadDetail, stageEnv } from '../src/render/characters/material.js';
const q = new URLSearchParams(location.search);
harness(async (h) => {
  const { THREE } = h, who = (q.get('who') || 'vane').split(','), yaws = (q.get('yaws') || '20').split(',').map(Number), gap = +(q.get('gap') || 1.3), t0 = performance.now();
  const [detail, ...ds] = await Promise.all([loadDetail(), ...who.map(w => run('character', w, { detail: +(q.get('detail') || 1) }))]);
  const glow = [[0, 0, 0], [3, 5, .5], [.12, .3, .02], [3, .2, .05]].map(c => new THREE.Vector3(...c)), mat = figureMaterial({ detail, env: stageEnv(h.renderer), tier: h.q.get('tier') || 'ultra', glow }); H.info = { wall: performance.now() - t0 };
  let i = 0; const n = ds.length * yaws.length; for (const d of ds) { H.info[d.id] = { prof: d.prof.map(p => p.join(' ')).join(' | '), ms: Math.round(d.ms), tris: d.idx.length / 3, verts: d.pos.length / 3, bones: d.bones }; const g = figureGeometry(d); for (const y of yaws) { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.position.set((i++ - (n - 1) / 2) * gap, 1.2, -2); m.rotation.y = y * Math.PI / 180; h.scene.add(m); } }
  if (q.has('key')) { h.lights[0].position.set(3, 5, 8); h.lights[0].intensity = +q.get('key') || 900; h.lights[0].color.set('#fff2e2'); }
}, { stage: true, cam: '0,2.3,4,0,2.2,-2', fov: 32 });
