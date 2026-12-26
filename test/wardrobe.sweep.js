// The bench for many sets of clothes in one page: whoever has been sculpted once stays, so a dye or a pattern takes a moment. Driven by test/wardrobe.sweep.mjs through H.wear("vane;boiler/dye:moss", {yaw, guitar, t}).
import { harness } from './lib/harness.js';
import { ShowState } from '../src/core/show.js';
import { characterData, Figure } from '../src/render/characters/figure.js';
import { Performer } from '../src/render/characters/anim/performer.js';
import { STYLES } from '../src/render/characters/anim/styles.js';
import { buildGuitar } from '../src/render/characters/guitar/build.js';
import { JI } from '../src/render/characters/build/rig.js';
import { figureMaterial, stageEnv, loadDetail } from '../src/render/characters/material.js';
import { parseFigures } from './lib/wear.js';
const q = new URLSearchParams(location.search), spec = (o, k, d) => o[k] ?? d;
harness(async (h) => {
  await loadDetail(); const tier = q.get('tier') || 'high', env = stageEnv(h.renderer), strapMaterial = figureMaterial({ env }), spb = 60 / h.chart.tempo.bpm; let now = [];
  h.lights[0].position.set(2, 6, 9); h.lights[0].angle = .8; h.lights[0].intensity = +(q.get('key') || 800); h.lights[0].color.set('#fff0de'); h.lights[0].target.position.set(0, 2, -2); for (const l of [h.lights[1], h.lights[2]]) { l.angle = .9; l.position.x *= .8; }
  window.H.wear = async (list, o = {}) => {
    const F = parseFigures(list), n = F.length, T = +spec(o, 't', 33), yaw = String(spec(o, 'yaw', 0)).split(',').map(Number), D = await Promise.all(F.map(f => characterData(f.who, tier, f.wear))); for (const x of now) x(); now = []; let first;
    F.forEach((f, i) => {
      const fig = new Figure(D[i], { env, tier, wear: f.wear }), g = spec(o, 'guitar', 1) == 0 ? null : buildGuitar('villain', { env, tier }), p = new Performer(fig, g ? 'lead' : 'singer', { ...STYLES[f.who], showman: 0 }, { guitar: g, strapMaterial, seed: 1.3, marks: [[0, 0]] }), s = new ShowState(); s.setChart(h.chart); s.seek(T - 3);
      for (let t = T - 3; t < T; t += 1 / 60) { const ph = (t / spb) % 1; s.update({ dt: 1 / 60, songTime: t, playing: true, bands: { bass: Math.exp(-ph * 5), mid: .4, high: .4, rms: .5 }, events: [] }); s.energy = +spec(o, 'energy', .35); p.update(s, 1 / 60); fig.update(1 / 60, s, 0); }
      const G = fig.group; G.position.set((i - (n - 1) / 2) * spec(o, 'gap', 1.15), 1.2, -2); G.rotation.y = (yaw[i] ?? yaw[yaw.length - 1]) * Math.PI / 180; h.scene.add(G); first ??= fig; now.push(() => { h.scene.remove(G); fig.dispose(); g?.userData.dispose(); p.strap?.mesh.skeleton.dispose(); });
    });
    const c = h.camera; c.fov = +spec(o, 'fov', 30); if (o.close) { first.group.updateMatrixWorld(true); const P = new h.THREE.Vector3(...first.body.p[JI[o.close]]).applyMatrix4(first.group.matrixWorld), v = String(o.off || '.35,.1,1.1').split(',').map(Number); c.position.set(P.x + v[0], P.y + v[1], P.z + v[2]); c.lookAt(P); } else { c.position.set(0, 2.5 + +spec(o, 'up', 0), 3.4 * spec(o, 'dist', 1)); c.lookAt(0, 2.15 + +spec(o, 'up', 0), -2); } c.updateProjectionMatrix();
    const f0 = window.H.frames; while (window.H.frames < f0 + 14) await new Promise(requestAnimationFrame); return D.map(d => d.idx.length / 3);
  };
}, { stage: true, cam: '0,2.5,3.4,0,2.15,-2', fov: 28 });
