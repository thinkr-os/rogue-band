import { Gpu } from '../../../stems/gpu/engine.js';
import { Whisper, openPack } from './whisper.js';
import { hearVoice } from './hear.js';
import { vocabulary } from './script.js';
/** Holds the graphics device and the recogniser. The page side is index.js; it may throw this worker away at any moment. */
const PACE = { full: { batchMs: 10, idle: 0 }, quiet: { batchMs: 3, idle: .35 } }; // quiet: a menu frame never waits longer than 3 ms, and gets a free third of the GPU
let gpu = null, net = null, vocab = null, pace = PACE.quiet, held = null, release = null, dead = false; const gate = () => held;
const OPS = {
  async load({ buffer }) { gpu = await Gpu.open(); if (!gpu?.f16) throw Object.assign(new Error('No graphics device with half floats.'), { name: 'NoEngine' }); const pack = openPack(buffer); vocab = vocabulary(pack); net = await new Whisper(gpu, pack).load({ gate, onProgress: (p) => postMessage({ progress: p, phase: 'load' }) }); return { mb: Math.round(gpu.bytes / 1e6) }; },
  async hear({ x, runs, lang }) { const t = performance.now(), r = await hearVoice(net, x, runs, { vocab, lang, run: { stop: () => dead, gate, batchMs: () => pace.batchMs, idle: () => pace.idle }, onProgress: (p) => postMessage({ progress: p, phase: 'hear' }) }); return r && { ...r, stats: { ms: Math.round(performance.now() - t), peakMB: Math.round(gpu.peak / 1e6) } }; },
  pace: (p) => { pace = PACE[p] || PACE.quiet; }, hold: (on) => { if (on && !held) held = new Promise(r => { release = r; }); else if (!on && held) { held = null; release(); } },
  stop: () => { dead = true; OPS.hold(false); gpu?.close(); self.close(); },
};
self.onmessage = async ({ data: { id, op, arg } }) => { try { const ok = await OPS[op](arg); if (id) postMessage({ id, ok }); } catch (e) { if (id) postMessage({ id, err: e?.message || String(e), name: gpu?.lost ? 'DeviceLost' : e?.name }); } };
export default null;
