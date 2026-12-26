// The whole band in Node, without a GPU: the real createBand() with sculpting done in place and canvases that swallow everything.
// Used by characters.motion.mjs (numbers) and characters.motion.test.mjs (limits).
import { build } from 'esbuild'; import path from 'node:path'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
import { HALVES } from '../src/render/characters/build/rig.js';
const root = path.resolve(import.meta.dirname, '..'), src = path.resolve(root, process.env.SRC || 'src').replaceAll('\\', '/'), out = path.join(root, 'test/out/chr_lab' + (process.env.SRC ? '_old' : '') + '_' + process.pid + '.mjs');
const swallow = () => new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'width' || k === 'height' ? 4 : k === 'data' ? new Uint8ClampedArray(4) : swallow(), set: () => true, apply: () => swallow() });
globalThis.self ??= globalThis; globalThis.document ??= { createElement: () => ({ width: 4, height: 4, style: {}, getContext: () => swallow(), addEventListener() { } }), createElementNS: () => ({ style: {} }) }; globalThis.OffscreenCanvas ??= class { getContext() { return swallow(); } };
fs.mkdirSync(path.dirname(out), { recursive: true });
await build({ stdin: { contents: `export { createBand, createVillain } from '${src}/render/characters/band.js'; export { JI, JOINTS, PARENT } from '${src}/render/characters/build/rig.js'; export { guitarParts } from '${src}/render/characters/guitar/build.js'; export { DRUMS, CYMBALS } from '${src}/render/characters/kit/kit.js'; export { VILLAINS } from '${src}/render/characters/roster.js'; export { STYLES } from '${src}/render/characters/anim/styles.js'; export { MOVES } from '${src}/render/characters/anim/pose.js'; export { ShowState } from '${root.replaceAll('\\', '/')}/src/core/show.js'; export { fakeChart } from '${root.replaceAll('\\', '/')}/test/lib/fakeChart.js'; export * as THREE from 'three/webgpu';`, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', plugins: [{ name: 'direct', setup(b) { b.onResolve({ filter: /^three$/ }, a => b.resolve('three/webgpu', { kind: a.kind, resolveDir: a.resolveDir })); b.onLoad({ filter: /build[\\/]pool\.js$/ }, () => ({ contents: `import { buildCharacter } from '../cast/index.js'; export const run = async (job, id, o = {}) => job === 'character' ? buildCharacter(id, { detail: +process.env.LAB_DETAIL || 5, wear: o.wear }) : { data: new Uint8Array(4) };`, loader: 'js', resolveDir: path.join(src, 'render/characters/build') })); } }] });
const L = await import(pathToFileURL(out).href); fs.unlinkSync(out); export default L; export const { createBand, JI, JOINTS, PARENT, guitarParts, DRUMS, CYMBALS, VILLAINS, STYLES, MOVES, ShowState, fakeChart, THREE } = L;
const A = (x, z, y = 1.2) => ({ position: new THREE.Vector3(x, y, z), rotationY: 0 });
export const ANCHORS = { lead: A(-1.6, -2), bass: A(3, -2.4), singer: A(.6, -1.6), drums: A(0, -5, 1.6) };
export const makeBand = (look = {}) => createBand({ anchors: ANCHORS, look, env: null, tier: 'medium', camera: null });
/** Plays the chart. each(show, t, dt) after every frame. sessions: what the players hold. events(t, dt) adds game events. */
export function play(band, { from = 0, to = 64, fps = 60, chart = fakeChart(), each = () => { }, events = () => [], sessions = null, edit = () => { } } = {}) {
  const s = new ShowState(), bpm = chart.tempo.bpm, dt = 1 / fps; s.setChart(chart); s.seek(from); s.sessions = sessions; s.crowd = .8; s.rock = .7; const n = Math.round((to - from) * fps); for (let i = 0; i <= n; i++) { const t = from + i * dt, ph = (((t * bpm / 60) % 1) + 1) % 1, k = Math.exp(-ph * 5); s.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .4 + .2 * Math.sin(t * 3), high: Math.exp(-((ph * 2) % 1) * 6) * .7, rms: .5 + k * .3 }, events: events(t, dt) }); edit(s, t); const a = performance.now(); band.update(s); each(s, t, dt, performance.now() - a, i); } return s;
}
/** How far the worst edge of anybody in the band stretches while they play, and how far a helper bone is off its joint. */
export function torn(band, { from = 8, to = 16, only = null } = {}) {
  let worst = 0, where = '', pivot = 0, frames = 0; const at = (m, b, x, y, z, k) => m[b * 16 + k] * x + m[b * 16 + 4 + k] * y + m[b * 16 + 8 + k] * z + m[b * 16 + 12 + k];
  play(band, { from, to, each: () => {
    if (frames++ % 60) return; for (const r in band.performers) {
      const { fig } = band.performers[r], d = fig.data, B = fig.body, m = B.skel.next, I = d.idx; if (only && fig.id !== only) continue;
      HALVES.forEach(([c], h) => { for (let k = 0; k < 3; k++) pivot = Math.max(pivot, Math.abs(at(m, d.half + h, ...B.b[c], k) - B.p[c][k])); });
      const skin = (i) => { const o = [0, 0, 0]; for (let j = 0; j < 4; j++) { const w = d.sw[i * 4 + j] / 255; if (w) for (let k = 0; k < 3; k++) o[k] += w * at(m, d.si[i * 4 + j], d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2], k); } return o; };
      for (let t = frames % 21; t < I.length; t += 21) { const i = I[t - t % 3], j = I[t - t % 3 + 1], a = skin(i), b = skin(j); let bind = 0, now = 0; for (let k = 0; k < 3; k++) { bind += (d.pos[i * 3 + k] - d.pos[j * 3 + k]) ** 2; now += (a[k] - b[k]) ** 2; } const s = Math.sqrt(now) - Math.sqrt(bind); if (s > worst) { worst = s; where = `${fig.id} ${r} ${[0, 1, 2].map(k => d.pos[i * 3 + k].toFixed(2))} ${[0, 1, 2, 3].filter(k => d.sw[i * 4 + k]).map(k => JOINTS[d.si[i * 4 + k]] || d.si[i * 4 + k])}`; } }
    } } });
  return { worst, where, pivot };
}
