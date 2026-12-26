// Drummer sheet: ?n=8&from=0&beats=2&t0=33&who=boiler   or ?only=1 for the bare kit
import { harness } from './lib/harness.js';
import { ShowState } from '../src/core/show.js';
import { characterData, Figure } from '../src/render/characters/figure.js';
import { Drummer } from '../src/render/characters/anim/drummer.js';
import { Kit } from '../src/render/characters/kit/kit.js';
import { STYLES } from '../src/render/characters/anim/styles.js';
import { figureMaterial, stageEnv, loadDetail } from '../src/render/characters/material.js';
const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d;
harness(async (h) => {
  await loadDetail(); const who = q.get('who') || 'boiler', n = num('n', 8), beats = num('beats', 2), from = num('from', 0), gap = num('gap', 2.4), t0 = num('t0', 33), spb = 60 / h.chart.tempo.bpm, env = stageEnv(h.renderer), material = figureMaterial({ env }), d = await characterData(who, q.get('tier') || 'medium'); let ms = 0, cnt = 0; const cols = num('cols', 4);
  for (let i = 0; i < n; i++) {
    const fig = new Figure(d, { env }), kit = new Kit({ env, tier: 'ultra', material }), p = new Drummer(fig, STYLES[who], kit); const s = new ShowState(); s.setChart(h.chart); const T = t0 + (from + beats * (n > 1 ? i / (n - 1) : 0)) * spb; let t = t0 - 10 * spb; H.info = { kit: kit.tris, ...H.info };
    if (q.has('drums')) { const B = h.chart.tempo.beats, N = []; const at = (b) => { const k = Math.floor(b); return B[k] + (B[k + 1] - B[k]) * (b - k); }; for (let bar = 0; bar < 30; bar++) for (const [b, l, v] of bar % 4 === 3 ? [[0, 5], [0, 3, 1], [.5, 1], [1, 0], [1, 1], [1.5, 5], [2, 2], [2.25, 2], [2.5, 0], [2.75, 0], [3, 4], [3.25, 4], [3.5, 2], [3.75, 4]] : [[0, 5], [0, 1], [.5, 1], [1, 0], [1, 1], [1.5, 1], [2, 5], [2, 1], [2.5, 5], [2.5, 1], [3, 0], [3, 1], [3.5, 1]]) N.push({ t: at(bar * 4 + b), lanes: 1 << l, dur: 0, kind: 0, vel: v || .8 }); N.sort((a, b) => a.t - b.t); h.chart.tracks.drums = { expert: N }; h.chart.version = 'drums'; H.sheet = N; H.log ||= []; }
    while (t < T - 1e-6) { const dt = Math.min(1 / 60, T - t); t += dt; const ph = (t / spb) % 1; s.update({ dt, songTime: t, playing: true, bands: { bass: Math.exp(-ph * 5), mid: .4, high: .4 * Math.exp(-((ph * 2) % 1) * 6), rms: .5 }, events: [] }); if (q.has('mode') && t > t0) p.setMode(q.get('mode')); const a = performance.now(); const pv = { ...p.prev }; p.update(s, dt); if (q.has('drums') && i === n - 1) for (const k of 'LRK') if (p.prev[k] && p.prev[k] !== pv[k]) H.log.push([k, +p.prev[k].b.toFixed(2), p.prev[k].d, +(s.beat - p.prev[k].b).toFixed(2)]); ms += performance.now() - a; cnt++; fig.update(dt, s, 0); }
    const G = new h.THREE.Group(); G.add(fig.group, kit.group); if (q.has('only')) fig.group.visible = false; G.position.set((i % cols - (Math.min(n, cols) - 1) / 2) * gap, 1.2 + (Math.ceil(n / cols) - 1 - Math.floor(i / cols)) * 2.35, -2.2); G.rotation.y = num('yaw', 0) * Math.PI / 180; h.scene.add(G);
  } H.info.ms = +(ms / cnt).toFixed(3); if (H.log) H.info.log = H.log.map(x => x.join(' ')).join(' | ');
  h.lights[0].position.set(2, 7, 9); h.lights[0].angle = .8; h.lights[0].intensity = num('key', 900); h.lights[0].color.set('#fff0de'); h.lights[0].target.position.set(0, 2.5, -2);
}, { stage: true, cam: '0,4.2,7.6,0,3.2,-2', fov: 36 });
