// People in clothes, side by side on the test stage: ?f=vane;vane/dye:moss;vane/body:surgeon,head:nightcap &yaw=0 (or a list, one per figure: 0,180) &gap=1.35 &t=33 &guitar=villain|0 &tier=high &cam=x,y,z,tx,ty,tz &fov=36 &close=head|chest|hips (camera on that joint of the first figure) &off=x,y,z
import { harness } from './lib/harness.js';
import { ShowState } from '../src/core/show.js';
import { characterData, Figure } from '../src/render/characters/figure.js';
import { Performer } from '../src/render/characters/anim/performer.js';
import { STYLES } from '../src/render/characters/anim/styles.js';
import { buildGuitar } from '../src/render/characters/guitar/build.js';
import { JI } from '../src/render/characters/build/rig.js';
import { figureMaterial, stageEnv, loadDetail } from '../src/render/characters/material.js';
import { parseFigures } from './lib/wear.js';
const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d;
harness(async (h) => {
  await loadDetail(); const F = parseFigures(q.get('f') || 'vane'), n = F.length, tier = q.get('tier') || 'high', env = stageEnv(h.renderer), strapMaterial = figureMaterial({ env }), spb = 60 / h.chart.tempo.bpm, yaw = (q.get('yaw') || '0').split(',').map(Number), T = num('t', 33); H.info = [];
  const D = await Promise.all(F.map(f => characterData(f.who, tier, f.wear))); let first;
  F.forEach((f, i) => {
    const d = D[i], fig = new Figure(d, { env, tier, wear: f.wear }), g = q.get('guitar') === '0' ? null : buildGuitar(q.get('guitar') || 'villain', { env, tier }), p = new Performer(fig, g ? 'lead' : 'singer', { ...STYLES[f.who], showman: 0 }, { guitar: g, strapMaterial, seed: 1.3, marks: [[0, 0]] }), s = new ShowState(); s.setChart(h.chart); s.seek(T - 3);
    for (let t = T - 3; t < T; t += 1 / 60) { const ph = (t / spb) % 1; s.update({ dt: 1 / 60, songTime: t, playing: true, bands: { bass: Math.exp(-ph * 5), mid: .4, high: .4, rms: .5 }, events: [] }); s.energy = num('energy', .35); s.star = q.has('star'); p.update(s, 1 / 60); fig.update(1 / 60, s, s.star ? 1 : 0); }
    const G = fig.group; G.position.set((i - (n - 1) / 2) * num('gap', 1.35), 1.2, -2); G.rotation.y = (yaw[i] ?? yaw[yaw.length - 1]) * Math.PI / 180; h.scene.add(G); first ??= fig; H.info.push({ who: f.who, ms: Math.round(d.ms), tris: d.idx.length / 3 });
  });
  h.lights[0].position.set(2, 6, 9); h.lights[0].angle = .8; h.lights[0].intensity = num('key', 800); h.lights[0].color.set('#fff0de'); h.lights[0].target.position.set(0, 2, -2); for (const l of [h.lights[1], h.lights[2]]) { l.angle = .9; l.position.x *= .8; }
  const j = q.get('close'); if (j) { first.group.updateMatrixWorld(true); const P = new h.THREE.Vector3(...first.body.p[JI[j]]).applyMatrix4(first.group.matrixWorld), o = (q.get('off') || '.35,.1,1.1').split(',').map(Number); h.camera.position.set(P.x + o[0], P.y + o[1], P.z + o[2]); h.camera.lookAt(P); h.camera.updateProjectionMatrix(); }
}, { stage: true, cam: '0,2.5,3.4,0,2.15,-2', fov: 28 });
