// Just enough of a browser to build venues in Node: canvases that swallow drawing calls, no GPU, fonts as empty strings.
import { registerHooks } from 'node:module';
registerHooks({ load: (url, c, next) => /\.(woff2|css)($|\?)|\?work(er|let)$/.test(url) ? { format: 'module', source: 'export default ""', shortCircuit: true } : next(url, c) });
const ctx2d = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 200 }) : k === 'getImageData' || k === 'createImageData' ? (a, b, w, h) => ({ data: new Uint8ClampedArray(4 * (w ?? a) * (h ?? b)) }) : /^create/.test(String(k)) ? () => ({ addColorStop() { } }) : () => { }, set: (t, k, v) => (t[k] = v, true) });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext() { return this.c ||= ctx2d(); } }), createElementNS: () => ({ style: {} }) };
export const { PerspectiveCamera } = await import('three/webgpu');
export const { VENUES, DRESSINGS, createVenue } = await import('../src/render/venues/index.js');
export const { ShowState } = await import('../src/core/show.js'); export const { Emitter } = await import('../src/core/events.js'); export const { fakeChart } = await import('./lib/fakeChart.js'); export const { settings } = await import('../src/core/settings.js');
/** The parts of the atmosphere a venue talks to while it is built. */
export class Sky extends Emitter { mode = 'window'; state = { sunDir: [0, .2, -1] }; setWeather() { return this; } setTime() { return this; } setCycle() { return this; } solveNow() { return this; } attach() { return this; } listeners = 0; on(t, f) { this.listeners++; const off = super.on(t, f); return () => { this.listeners--; off(); }; } }
export const engine = () => { const camera = new PerspectiveCamera(45, 3440 / 1440, .05, 2000); return { camera, rig: {}, scene: null, post: { flash: 0, haze: 0, dofFocus: 8, dofAperture: 0 }, cuts: 0, cut() { this.cuts++; } }; };
export const make = (id, o = {}) => { const e = o.engine || engine(), sky = new Sky(); const v = createVenue(id, { engine: e, atmosphere: sky, tier: 'high', seed: 5, ...o }); return { v, e, sky }; };
/** Steps a whole song. each(show, i) may add events or change the session before the venue sees them. */
export function play(v, { from = -4, to = 66, hz = 60, chart = fakeChart(), show = new ShowState(), before = () => { }, after = () => { } } = {}) {
  if (show.chart !== chart) show.setChart(chart); let i = 0; for (let t = from; t < to; t += 1 / hz, i++) { const k = Math.exp(-((t * 2) % 1 + 1) % 1 * 4), events = []; show.star = false; show.rock = .7; before(show, t, events); const { star, rock } = show; show.update({ dt: 1 / hz, songTime: t, playing: true, bands: { bass: k, mid: .4, high: .3, rms: .6 }, events }); show.star = star; show.rock = rock; v.update(show); after(show, t, i); } return show;
}
/** Every number a venue hands to the GPU or the camera must be finite. */
export function broken(v, cam) {
  const bad = [], ok = (n, ...x) => { for (const y of x) if (!Number.isFinite(y)) { bad.push(n); return; } }; ok('camera', ...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov);
  for (const l of v.lights) ok('light ' + l.name, l.intensity, l.angle ?? 0, l.color.r, l.color.g, l.color.b, ...l.position.toArray(), ...(l.target?.position.toArray() || []), l.userData.beam ?? 0);
  for (const f of v.rig.fixtures) ok('fixture ' + f.g, f.dim, f.pan, f.tilt, f.zoom, f.rot); for (const m of [v.rig.yoke, v.rig.head]) ok(m.name, ...m.instanceMatrix.array); for (const o of [v.rig.lamps.faces, v.rig.lamps.halo, v.rig.lasers?.mesh]) if (o) for (const [k, a] of Object.entries(o.geometry.attributes)) if (a.isInstancedBufferAttribute) for (const x of a.array) if (!Number.isFinite(x)) { bad.push(o.name + '.' + k); break; }
  for (const [k, u] of Object.entries(v.wall.U)) ok('wall ' + k, ...(u.value?.isColor ? u.value.toArray() : [u.value])); return bad;
}
