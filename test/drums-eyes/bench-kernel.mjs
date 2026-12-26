import * as K from '../../src/drums/eyes/net/kernel.wasm.js';
for (const v of ['relaxed', 'simd']) {
  const memory = new WebAssembly.Memory({ initial: 512 }), { instance: { exports: x } } = await WebAssembly.instantiate(Buffer.from(K[v], 'base64'), { env: { memory } });
  let top = x.__heap_base.value + 15 & ~15; const f = new Float32Array(memory.buffer), al = (n) => { const p = top; top += (n * 4 + 63) & ~63; return p; };
  const ptr = al(4096), zero = al(1024), base = top;
  const t1 = (name, macs, fn) => { fn(); fn(); let best = 1e9; for (let r = 0; r < 12; r++) { const t = performance.now(); for (let i = 0; i < 8; i++) fn(); best = Math.min(best, (performance.now() - t) / 8); } console.log(v, name, best.toFixed(3), 'ms', (macs / best / 1e6).toFixed(1), 'GMAC/s'); };
  for (const [H, W, ci, co, k, s] of [[128, 96, 12, 24, 3, 1], [64, 48, 24, 24, 3, 1], [32, 24, 48, 48, 3, 1], [16, 12, 96, 96, 3, 1], [8, 6, 192, 192, 3, 1], [64, 48, 48, 24, 1, 1], [16, 12, 192, 192, 1, 1], [32, 24, 96, 192, 3, 2]]) {
    top = base; const i = al(H * W * ci), o = al(H * W * co), w = al((co + 8) * (1 + k * k * ci)); f.fill(.01, i >> 2, (i >> 2) + H * W * ci); f.fill(.01, w >> 2, (w >> 2) + (co + 8) * (1 + k * k * ci));
    t1(`conv${k}x${k}/${s} ${H}x${W} ${ci}>${co}`, H * W / s / s * ci * co * k * k, () => x.conv(i, o, w, H, W, ci, co, k, s, k >> 1, 0, ptr, zero));
  }
  for (const [H, W, C] of [[64, 48, 24], [16, 12, 96]]) { top = base; const i = al(H * W * C), o = al(H * W * C), w = al(C * 26); t1(`dw5 ${H}x${W}x${C}`, H * W * C * 25, () => x.dwconv(i, o, w, H, W, C, 5, 1, 2, 0, ptr, zero)); t1(`silu ${H}x${W}x${C}`, H * W * C, () => x.silu(i, H * W * C)); }
}
