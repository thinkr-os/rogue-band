// Loading cost of the atmosphere, step by step. After every step the page waits until the graphics process and the card are done with it, so the time belongs to that step alone.
import * as THREE from 'three/webgpu';
import { createEngine } from '../src/render/engine/index.js';
import { cloudVolumes, Clouds } from '../src/render/atmosphere/sky/clouds.js';
import { milkyWay, moonTexture } from '../src/render/atmosphere/sky/stars.js';
import { SkyLUT } from '../src/render/atmosphere/sky/lut.js';
import { tileTexture } from '../src/render/atmosphere/noise.js';
import { TIERS } from '../src/render/atmosphere/tiers.js';
import { createAtmosphere, createHeadland } from '../src/render/atmosphere/index.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [], log: {} };
(async () => {
  const engine = await createEngine({ parent: document.body, tier: q.get('tier') || 'high', webgl: q.has('webgl'), benchmark: false }), r = engine.renderer, D = r.backend.device, T = TIERS[engine.tier];
  const drain = async () => { if (D) { D.pushErrorScope('validation'); await D.popErrorScope(); await D.queue.onSubmittedWorkDone(); } else { const g = r.backend.gl; g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); } };
  const step = async (n, f) => { await drain(); const a = performance.now(), v = f(), b = performance.now(); await drain(); H.log[n] = [Math.round(b - a), Math.round(performance.now() - a)]; return v; };
  await step('noise tile', () => tileTexture()); await step('cloud volumes', () => cloudVolumes(r, { base: T.clouds.volume })); await step('milky way', () => milkyWay(r)); await step('moon', () => moonTexture());
  await step('sky table', () => { const s = new SkyLUT(r, { steps: T.skySteps }); s.update(); }); const c = await step('clouds object', () => new Clouds(r, { ...T.clouds, tile: Math.min(256, T.clouds.size / 4) })); await step('clouds prime', () => c.prime({ dir: new THREE.Vector3(.3, .5, .2).normalize(), color: new THREE.Vector3(5, 5, 5) }));
  const atm = await step('createAtmosphere', () => createAtmosphere({ engine, tier: engine.tier, venue: 'coast' })), group = new THREE.Group(), land = await step('headland', () => createHeadland({ tier: engine.tier })); group.add(land.group);
  await step('ocean', () => atm.addOcean({ level: land.seaLevel, shore: land.shore })); await step('grass', () => atm.addGrass({ bounds: [-110, -30, 110, 130], height: land.height, mask: land.grassMask })); await step('particles', () => atm.addParticles({ ground: 0 })); await step('plants', () => atm.addPlants(land.plants)); await step('attach', () => atm.attach(group)); await step('shelter', () => atm.bakeShelter(group, { min: [-34, -24], max: [34, 44] }));
  engine.setVenue({ group, giBounds: new THREE.Box3(new THREE.Vector3(-14, -1, -14), new THREE.Vector3(14, 12, 18)) }); const t = performance.now(); await engine.compile(); H.log.compile = [0, Math.round(performance.now() - t)]; H.ready = true;
})().catch(e => H.errs.push(e.stack));
