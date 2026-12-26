// Page for test/drums-chart.browser.mjs: the drum charter as the game uses it, on file://, in a worker.
import { addDrums, checkPlayable, StreamingDrums } from '../src/drums/chart/index.js';
import { drumsFromAudio } from '../src/drums/chart/audio.js';
import { demoChart, renderDemo } from '../src/library/demo/index.js'; import { decodeWav16 } from '../src/library/wav.js';
const cache = new Map(); async function audio(id) { if (!cache.has(id)) cache.set(id, decodeWav16((await renderDemo(id)).mix)); return cache.get(id); }
window.T = {
  /** In the worker: time, progress, and whether the page stayed alive meanwhile. */
  async add(id) { const a = await audio(id), chart = demoChart(id), ps = []; let gap = 0, last = performance.now(), on = true; const tick = () => { const n = performance.now(); gap = Math.max(gap, n - last); last = n; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); const len = a.channels[0].length, t = performance.now(), c = await addDrums(chart, a, { onProgress: (p) => ps.push(p.progress) }), ms = performance.now() - t; on = false;
    window.last = { c, a }; return { ms: Math.round(ms), seconds: Math.round(chart.duration), progress: ps.length, rising: ps.every((p, i) => !i || p >= ps[i - 1]), end: ps.at(-1), longestFrame: Math.round(gap), kept: a.channels[0].length === len && a.channels[0].buffer.byteLength > 0, untouched: chart.tracks.drums !== c.tracks.drums, info: c.drums, notes: Object.fromEntries(Object.entries(c.tracks.drums).map(([d, l]) => [d, l.length])), bad: Object.entries(c.tracks.drums).map(([d, l]) => checkPlayable(l, d).bad.length) }; },
  /** The same song on this thread must give the same notes. */
  async same(id) { const a = await audio(id), b = drumsFromAudio(demoChart(id), a); return JSON.stringify(b.tracks.drums) === JSON.stringify(window.last.c.tracks.drums); },
  async abort(id) { const a = await audio(id), k = new AbortController(); setTimeout(() => k.abort(), 30); try { await addDrums(demoChart(id), a, { signal: k.signal }); return 'finished'; } catch (e) { return e.name; } },
  async noWorker(id) { const W = window.Worker; window.Worker = class { constructor() { throw new Error('blocked'); } }; try { const a = await audio(id), c = await addDrums(demoChart(id), a); return JSON.stringify(c.tracks.drums) === JSON.stringify(window.last.c.tracks.drums); } finally { window.Worker = W; } },
  async live(id, difficulty) { const a = await audio(id), [l, r] = a.channels, x = l.map((v, i) => (v + (r?.[i] ?? v)) * .5), c = new StreamingDrums({ difficulty, sampleRate: a.sampleRate }); let worst = 0, late = 0, n = 0; const t = performance.now(); for (let i = 0; i < x.length; i += 1024) { const t0 = performance.now(); c.push(x.subarray(i, i + 1024)); const o = c.drain(); worst = Math.max(worst, performance.now() - t0); for (const q of o.notes) { late = Math.max(late, (i + 1024) / a.sampleRate - q.t); n++; } } return { load: +((performance.now() - t) / (x.length / a.sampleRate * 1000)).toFixed(3), worstPushMs: Math.round(worst), latest: +late.toFixed(2), notes: n }; },

}; window.ready = true;
