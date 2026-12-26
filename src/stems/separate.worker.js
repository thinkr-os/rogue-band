import { Gpu } from './gpu/engine.js';
import { makeNet } from './gpu/model.js';
import { Stage } from './gpu/stage.js';
import { CpuStage, openCpuPack } from './cpu/stage.js';
import { encodePart } from './opus.js';
import { frameEnergy, presence } from './presence.js';
import { resample } from './resample.js';
import { PARTS } from './parts.js';
/** The separation itself. Holds the GPU device, the nets and one song. The page side is separator.js; it may throw this worker away at any moment. */
/** batchMs: how long the GPU works at a stretch, idle: rest after it, as a share, compile: shaders at a time. Smaller batches do not make the menus smoother: measured beside the 3D menu, 3 ms ones cost it more frames than 10 ms ones, and three times as long. */
const PACE = { full: { batchMs: 10, idle: 0, compile: 6 }, quiet: { batchMs: 8, idle: .6, compile: 3 } };
let gpu = null, nets = new Map(), song = null, pace = PACE.full, held = null, release = null, dead = false;
/** The promise of a net that may still be on its way: a song starts with the first one while the others are loading. */
const net = (pack) => { let e = nets.get(pack); if (!e) { e = {}; e.ready = new Promise(r => { e.set = (x) => { Object.assign(e, x); r(e); }; }); nets.set(pack, e); } return e; };
const post = (m, move) => self.postMessage(m, move), gate = () => held;
const level = (c) => { const n = c[0].length; let s = 0, q = 0; for (let i = 0; i < n; i++) { const v = (c[0][i] + (c[1] || c[0])[i]) / 2; s += v; q += v * v; } return Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) + 1e-8; };

const OPS = {
  async open() { gpu = await Gpu.open(); if (!gpu) throw Object.assign(new Error('No usable graphics device.'), { name: 'NoEngine' }); return { f16: gpu.f16 }; },
  /** One net: uploads its weights and compiles its shaders. */
  async net({ pass, buffer }) { const t = performance.now(), model = await makeNet(gpu, buffer), t1 = performance.now(), names = model.cfg.sources, stage = new Stage(model, { want: pass.want.map(w => names.indexOf(w)), overlap: pass.overlap, edge: pass.edge }); await stage.build(); net(pass.pack).set({ stage, names, normalise: model.cfg.kind === 'htdemucs' }); return { weightsMs: Math.round(t1 - t), shadersMs: Math.round(performance.now() - t1) }; },
  /** The way without a graphics device. */
  async cpu({ pass, runtime, weights }) { const { files, net: model } = openCpuPack(runtime, weights), names = model.cfg.sources, stage = await new CpuStage(files, model, { want: pass.want.map(w => names.indexOf(w)), overlap: pass.overlap }).build(); net(pass.pack).set({ stage, names, normalise: true }); },
  piece({ at, data, length, sampleRate }) { if (!song) song = { mix: data.map(() => new Float32Array(length)), rate: sampleRate }; data.forEach((d, i) => song.mix[i].set(d, at)); },
  async run({ encode, passes }) {
    const S = song; song = null; const t0 = performance.now(), mix = S.rate === 48000 ? S.mix : S.mix.map(c => resample(c, S.rate, 48000)), n = mix[0].length, nc = mix.length, out = {}, packed = {}, coding = [], total = passes.reduce((s, p) => s + p.share, 0); let done = 0; const times = {};
    const energyOfMix = frameEnergy(mix), stop = () => dead, code = (name) => { if (encode) { const job = encodePart(name, out[name], { wait: gate }).then(e => { packed[name] = e; }); job.catch(() => { }); coding.push(job); } }, info = {};
    const heard = {}, left = {}, rest = mix.map(c => c.slice()); for (const pass of passes) for (const w of pass.want) left[w] = (left[w] || 0) + 1; // how many nets still have to say something about a part
    const without = (parts) => mix.map((m, c) => { const o = m.slice(); for (const p of parts) { const x = heard[p].ch[c]; for (let j = 0; j < n; j++) o[j] -= x[j]; } return o; });
    for (const pass of passes) {
      const { stage, names, normalise } = await net(pass.pack).ready, t = performance.now(), input = pass.less ? without(pass.less) : mix, got = pass.want.map(() => mix.map(() => new Float32Array(n)));
      const ok = await stage.run(input, { level: normalise ? level(input) : 1, stop, gate, batchMs: () => pace.batchMs, idle: () => pace.idle, onChunk: () => { done += pass.share / stage.count(n); post({ progress: Math.min(1, done / total) }); },
        take: (k, at, s) => { const o = got[pass.want.indexOf(names[k])]; if (!o) return; const from = Math.max(0, -at), m = Math.min(s.length / 2, n - at), [l, r] = o; if (r) for (let i = from; i < m; i++) { l[at + i] = s[2 * i]; r[at + i] = s[2 * i + 1]; } else for (let i = from; i < m; i++) l[at + i] = (s[2 * i] + s[2 * i + 1]) / 2; } });
      if (!ok) return null;
      pass.want.forEach((name, i) => {
        const h = heard[name]; if (!h) heard[name] = { ch: got[i], k: 1 }; else { h.k++; for (let c = 0; c < nc; c++) { const x = h.ch[c], y = got[i][c]; for (let j = 0; j < n; j++) x[j] += (y[j] - x[j]) / h.k; } } got[i] = null; if (--left[name]) return; // the mean of all nets that know this part
        const { ch } = heard[name]; info[name] = presence(ch, energyOfMix); if (info[name].present < .1) { out[name] = packed[name] = null; return; } out[name] = ch; for (let c = 0; c < nc; c++) { const x = rest[c], y = ch[c]; for (let j = 0; j < n; j++) x[j] -= y[j]; } code(name);
      }); times[pass.pack] = (times[pass.pack] || 0) + Math.round(performance.now() - t);
    }
    out.other = rest; info.other = presence(rest, energyOfMix); info.other.present = Math.max(info.other.present, 0); code('other'); const t = performance.now(); await Promise.all(coding); times.encode = Math.round(performance.now() - t); times.all = Math.round(performance.now() - t0);
    const parts = Object.fromEntries(PARTS.map(p => [p, out[p] ? { channels: out[p], level: info[p].level, present: info[p].present } : null])), move = Object.values(out).filter(Boolean).flatMap(c => c.map(x => x.buffer)); if (encode) for (const p in packed) if (packed[p]) move.push(packed[p].bytes.buffer, packed[p].sizes.buffer);
    return [{ stems: { sampleRate: 48000, duration: n / 48000, parts }, packed: encode ? packed : null, stats: { times, info, engine: gpu ? 'webgpu' : 'wasm', ...(gpu && { peakMB: Math.round(gpu.peak / 1e6), nowMB: Math.round(gpu.bytes / 1e6), rate: gpu.rate }) } }, move];
  },
  pace: (p) => { pace = PACE[p] || PACE.full; Gpu.parallel = pace.compile; }, hold: (on) => { if (on && !held) held = new Promise(r => { release = r; }); else if (!on && held) { held = null; release(); } },
  stop: () => { dead = true; OPS.hold(false); for (const { stage } of nets.values()) stage?.close(); gpu?.close(); self.close(); },
  crash: () => { gpu.device.destroy(); }, // for the test of a lost device
};
self.onmessage = async ({ data: { id, op, arg } }) => {
  try { const r = await OPS[op](arg), [ok, move] = Array.isArray(r) ? r : [r, []]; if (id) post({ id, ok }, move); } catch (e) { if (id) post({ id, err: e?.message || String(e), name: gpu?.lost ? 'DeviceLost' : e?.name }); }
};
export default null;
