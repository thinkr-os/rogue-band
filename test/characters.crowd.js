// Crowd bench on the plain harness. ?mode=bodies (8 bodies, front and back) | lods&v=0 | moves&list=fist,jump&n=8&v=1 | props
import { harness } from './lib/harness.js';
import { ShowState } from '../src/core/show.js';
import { createCrowd } from '../src/render/characters/crowd/crowd.js';
const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d;
harness(async (h) => {
  const mode = q.get('mode') || 'bodies', g = []; const spb = 60 / h.chart.tempo.bpm, beats = num('beats', 2), n = num('n', 8), yaw0 = num('yaw', 0) * Math.PI / 180;
  if (mode === 'bodies') for (let v = 0; v < 8; v++) for (const b of [0, 1]) g.push({ x: (v - 3.5) * .95, y: b ? 2.05 : 0, z: 0, d: .3, v, yaw: b ? Math.PI + .3 : .25, move: q.get('move') || 'idle', lod: num('lod', 0) });
  if (mode === 'lods') for (let l = 0; l < 4; l++) for (const b of [0, 1]) g.push({ x: (l * 2 + b - 3.5) * .95, y: 0, z: 0, d: .3, v: num('v', 0), yaw: b ? Math.PI : .2, move: q.get('move') || 'fist', lod: l });
  const crowds = []; const add = async (guests, t) => { const c = await createCrowd({ guests, areas: [], tier: q.get('tier') || 'ultra', camera: h.camera, renderer: h.renderer }); const s = new ShowState(); s.setChart(h.chart); s.crowd = .8; const run = (x) => { const ph = (x / spb) % 1; s.update({ dt: 1 / 60, songTime: x, playing: true, bands: { bass: Math.exp(-ph * 5), mid: .4, high: .3, rms: .5 }, events: [] }); s.energy = num('energy', .85); s.star = q.has('star'); c.update(s); }; for (let x = t - 2.5; x < t; x += 1 / 60) run(x); h.scene.add(c.group); crowds.push([c, s]); return c; };
  if (mode === 'moves') { const L = (q.get('list') || 'fist').split(','); for (let i = 0; i < n; i++) await add(L.map((m, r) => ({ x: (i - (n - 1) / 2) * .95, y: (L.length - 1 - r) * 2.3, z: 0, d: .3, v: num('v', (r * 3 + 1) % 8), yaw: yaw0, move: m, lod: 0 })), 33 * 1 + beats * spb * i / n); } else await add(g, 33.2);
  const [c, s] = crowds[0]; H.stats = c.stats(); H.info = { ms: Math.round(c.sculptMs), build: Math.round(c.buildMs) }; for (const l of h.lights) { l.angle = .9; l.intensity *= num('k', 1); } h.lights[0].position.set(3, 5, 7); h.lights[0].target.position.set(0, 1.5, 0); h.lights[1].target.position.set(0, 1.5, 0); h.lights[2].target.position.set(0, 1.5, 0); void s;
}, { cam: '0,2.0,8.6,0,1.95,0', fov: 32 });
