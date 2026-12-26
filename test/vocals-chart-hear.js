// Page of vocals-chart-hear.mjs: the word recogniser and addVocals() on a file:// page. Sound comes in through a file input, so nothing is copied into the project.
import { addVocals, freeWords, readLyrics, wordsReady } from '../src/vocals/chart/index.js';
import { hearWords } from '../src/vocals/chart/words/index.js';
import { Ear } from '../src/vocals/chart/core.js';
import { setPackBase } from '../src/stems/packs.js';
setPackBase(new URLSearchParams(location.search).get('packs') || '../../../../packs/');
const input = document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file', id: 'f', multiple: true }));
async function wav(file) { const b = await file.arrayBuffer(), v = new DataView(b); let o = 12, ch = 1, rate = 0; for (; ;) { const id = v.getUint32(o), len = v.getUint32(o + 4, true); if (id === 0x666d7420) { ch = v.getUint16(o + 10, true); rate = v.getUint32(o + 12, true); if (v.getUint16(o + 22, true) !== 16) throw new Error('16-bit wav wanted'); } if (id === 0x64617461) { const s = new Int16Array(b.slice(o + 8, o + 8 + Math.min(len, b.byteLength - o - 8) / 2 / ch * 2 * ch)), n = s.length / ch; return { sampleRate: rate, channels: Array.from({ length: ch }, (_, c) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = s[i * ch + c] / 32768; return x; }) }; } o += 8 + len + (len & 1); } }
/** Longest time the page did not answer while fn ran. */
let where = ''; async function gaps(fn) { const from = performance.now(), late = [], tasks = [], see = new PerformanceObserver(l => { for (const e of l.getEntries()) tasks.push([Math.round(e.startTime - from), Math.round(e.duration)]); }); see.observe({ type: 'longtask' }); let last = from, worst = 0, on = true; const c = new MessageChannel(), tick = () => { const n = performance.now(); if (n - last > 8) late.push([Math.round(last - from), Math.round((n - last) * 10) / 10, where]); worst = Math.max(worst, n - last); last = n; if (on) setTimeout(() => c.port2.postMessage(0), 0); }; c.port1.onmessage = tick; tick(); try { return { value: await fn(), gap: Math.round(worst * 10) / 10, late, tasks }; } finally { on = false; } }
window.api = {
  ready: () => wordsReady(), free: () => freeWords(),
  /** Only the recogniser. The listening before it runs on the page here, which the game never does. */
  async hear(i, { pace = 'full', lang } = {}) { const w = await wav(input.files[i]), E = new Ear({ sampleRate: w.sampleRate, seconds: w.channels[0].length / w.sampleRate, stereo: false }), S = 1 << 17; for (let a = 0; a < w.channels[0].length; a += S) E.push(w.channels[0].subarray(a, a + S), w.channels[1]?.subarray(a, a + S)); const H = E.finish(), t = performance.now(), r = await hearWords({ x: H.x, runs: H.runs, lang }, { pace }); return { ...r, seconds: H.duration, ms: Math.round(performance.now() - t) }; },
  /** Everything, as the game calls it. */
  async whole(i, o = {}) { const w = await wav(input.files[i]), t = performance.now(), phases = new Set(), r = await gaps(() => addVocals({ version: 1 }, { vocals: w.channels, mix: w.channels, sampleRate: w.sampleRate, lrc: o.lrc }, { ...o, onProgress: (p) => phases.add(where = p.phase) })); return { vocals: r.value.vocals, gap: r.gap, late: r.late, tasks: r.tasks, ms: Math.round(performance.now() - t), seconds: w.channels[0].length / w.sampleRate, phases: [...phases] }; },
  /** Stopping at a few moments: how long until the promise is rejected. */
  async stop(i, after) { const w = await wav(input.files[i]), a = new AbortController(); let at = 0; setTimeout(() => { at = performance.now(); a.abort(); }, after); try { await addVocals({}, { vocals: w.channels, sampleRate: w.sampleRate }, { signal: a.signal, pace: 'full' }); return 'finished before'; } catch (e) { return { name: e.name, ms: Math.round(performance.now() - at) }; } },
  /** The same watch while nothing runs: what the computer itself costs just now. */
  async idle(ms) { const r = await gaps(() => new Promise(done => setTimeout(done, ms))); return { gap: r.gap, late: r.late.length, tasks: r.tasks.length }; },
  async tags(i) { return readLyrics(input.files[i]); },
};
window.isReady = true;
