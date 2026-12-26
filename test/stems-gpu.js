// Part of the page of test/stems-song.js: one chunk through our WGSL nets, compared with PyTorch (test/stems-ref.py).
import { Gpu, Program } from '../src/stems/gpu/engine.js'; import { makeNet } from '../src/stems/gpu/model.js'; import { loadPack, setPackBase } from '../src/stems/index.js';

const db = (a, b) => 10 * Math.log10(a / Math.max(b, 1e-30));
export async function parity(name, { profile = false, runs = 3 } = {}) {
  setPackBase('../../packs-test-gpu/'); const [net0, ref0] = await Promise.all([loadPack('net-' + name), loadPack('ref-' + name)]), t0 = performance.now(), gpu = await Gpu.open(); if (!gpu) return { error: 'no gpu' }; const errors = []; gpu.device.onuncapturederror = (e) => errors.push(e.error.message.slice(0, 1500));
  const net = await makeNet(gpu, net0), C = net.cfg.chunk, S = net.cfg.sources.length, ref = new Float32Array(ref0), t1 = performance.now(), d = gpu.device, sig = gpu.buffer(C * 8), inp = new Float32Array(C * 2); for (let i = 0; i < C; i++) { inp[2 * i] = ref[i]; inp[2 * i + 1] = ref[C + i]; } d.queue.writeBuffer(sig, 0, inp);
  const p = new Program(gpu, net.weights), outs = Array.from({ length: S }, () => gpu.buffer(C * 8)); net.record(p, { buf: sig }, (s) => ({ out: { buf: outs[s] } })); const r = { name, f16: gpu.f16, build: Math.round(t1 - t0) };
  try { await p.finish(); } catch (e) { return { ...r, error: e.message.slice(0, 6000) }; } r.compile = Math.round(performance.now() - t1); r.ops = p.ops.length; r.gmac = +(p.cost / 1e9).toFixed(1); r.MB = Math.round(gpu.bytes / 1e6);
  const read = d.createBuffer({ size: C * 8 * S, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); r.ms = [];
  for (let k = 0; k < runs; k++) { const t = performance.now(); await p.run({ batchMs: 30, extra: (e) => outs.forEach((o, i) => e.copyBufferToBuffer(o, 0, read, i * C * 8, C * 8)) }); r.ms.push(Math.round(performance.now() - t)); }
  await read.mapAsync(GPUMapMode.READ); const y = new Float32Array(read.getMappedRange()); r.snr = {}; for (let s = 0; s < S; s++) { let a = 0, e = 0; for (let i = 0; i < C; i++) for (let c = 0; c < 2; c++) { const w = ref[(s + 1) * 2 * C + c * C + i], q = y[s * 2 * C + 2 * i + c] - w; a += w * w; e += q * q; } r.snr[net.cfg.sources[s]] = [+db(a, e).toFixed(1), +Math.sqrt(a / C / 2).toFixed(5)]; }
  if (profile) r.profile = await p.profile(); r.errors = errors.slice(0, 5); r.rate = gpu.rate; gpu.close(); return r;
}

