// Contact sheet: one performer at n moments. ?who=vane&move=jump&from=0&beats=2&n=8&groove=bang&t0=20&guitar=villain&role=lead&yaw=0
import { harness } from './lib/harness.js';
import { ShowState } from '../src/core/show.js';
import { characterData, Figure } from '../src/render/characters/figure.js';
import { Performer } from '../src/render/characters/anim/performer.js';
import { STYLES } from '../src/render/characters/anim/styles.js';
import { buildGuitar } from '../src/render/characters/guitar/build.js';
import { JI } from '../src/render/characters/build/rig.js';
import { figureMaterial, stageEnv, loadDetail } from '../src/render/characters/material.js';
const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d;
harness(async (h) => {
  await loadDetail(); const who = (q.get('who') || 'vane').split(','), n = num('n', 8), beats = num('beats', 2), from = num('from', 0), role = q.get('role') || 'lead', gap = num('gap', 1.25), t0 = num('t0', 33), spb = 60 / h.chart.tempo.bpm, env = stageEnv(h.renderer), strapMaterial = figureMaterial({ env }), rows = who.length; H.info = {};
  for (let r = 0; r < rows; r++) {
    const d = await characterData(who[r], q.get('tier') || 'medium'); let ms = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      const fig = new Figure(d, { env }), g = role === 'singer' ? null : buildGuitar(q.get('guitar') || (role === 'bass' ? 'gravedigger' : 'villain'), { env }), p = new Performer(fig, role, { ...STYLES[who[r]], ...(q.has('move') || q.has('groove') || q.has('still') ? { showman: 0 } : {}) }, { guitar: g, strapMaterial, seed: 1.3, marks: q.has('walk') ? [[1.2, .3], [-1.2, .2]] : [[0, 0]] });
      const s = new ShowState(); s.setChart(h.chart); const T = t0 + (from + beats * (n > 1 ? i / (n - 1) : 0)) * spb; let t = t0 - 6 * spb, started = false; const b0 = t0 / spb;
      while (t < T - 1e-6) { const dt = Math.min(1 / 60, T - t); t += dt; const ev = []; if (q.get('ev') && !started && t >= t0) { started = true; for (const e of q.get('ev').split(',')) ev.push({ type: e }); } const ph = (t / spb) % 1; s.update({ dt, songTime: t, playing: true, bands: { bass: Math.exp(-ph * 5), mid: .4 + .3 * Math.sin(t * 9), high: .4, rms: .5 }, events: ev }); if (q.has('energy')) s.energy = num('energy'); if (q.has('section')) s.section = { kind: q.get('section') }; if (q.has('move') && !started && t / spb >= b0 - .001) { started = true; p.start(q.get('move'), b0, { dir: 1, style: num('style', 0) }); } if (q.has('mode') && t >= t0) p.setMode(q.get('mode'), q.get('pose')); if (q.has('groove')) for (const k in p.w) p.w[k] = k === q.get('groove') ? 1 : 0; const a = performance.now(); p.update(s, dt); ms += performance.now() - a; cnt++; fig.update(dt, s, s.star ? 1 : q.has('star') ? 1 : 0); }
      (H.perf ||= []).push(p); const G = fig.group; G.position.set((i - (n - 1) / 2) * gap, 1.2, -2 - r * num('dz', 0)); if (r && !num('dz', 0)) G.position.y += 0; G.rotation.y = num('yaw', 0) * Math.PI / 180; h.scene.add(G); if (rows > 1) G.position.z = -1 - r * 2.2;
    } H.info[who[r]] = { ms: +(ms / cnt).toFixed(3) };
  }
  if (q.has('hand')) { const p = H.perf[0], b = p.fig.body, s = q.get('hand'), o = [0, 1, 2].map(k => (b.p[JI['mi1' + s]][k] + b.p[JI['hand' + s]][k]) / 2), P = new h.THREE.Vector3(...o).applyMatrix4((p.fig.group.updateMatrixWorld(true), p.fig.group.matrixWorld)), f = (q.get('from3') || (s === 'L' ? '.16,.16,.42' : '-.12,.14,.42')).split(',').map(Number); h.camera.position.set(P.x + f[0], P.y + f[1], P.z + f[2]); h.camera.fov = num('hfov', 34); h.camera.lookAt(P); h.camera.updateProjectionMatrix(); }
  h.lights[0].position.set(2, 6, 9); h.lights[0].angle = .8; h.lights[0].intensity = num('key', 800); h.lights[0].color.set('#fff0de'); h.lights[0].target.position.set(0, 2, -2); for (const l of [h.lights[1], h.lights[2]]) { l.angle = .9; l.position.x *= .8; }
}, { stage: true, cam: '0,2.6,7.4,0,2.15,-2', fov: 36 });
