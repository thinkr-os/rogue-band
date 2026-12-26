// Bakes every set small and prints its average colour, roughness, metalness and normal variance (src/render/materials/averages.js).
import * as THREE from 'three/webgpu';
import { Baker } from '../src/render/materials/bake.js';
import { SURFACES } from '../src/render/materials/surfaces/index.js';
const H = window.H = { ready: false, errs: [] };
addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
(async () => {
  const r = new THREE.WebGPURenderer(); r.setSize(64, 64); document.body.append(r.domElement); await r.init();
  const b = new Baker(r), N = 512, out = {}, s2l = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  for (const [id, d] of Object.entries(SURFACES)) {
    const s = b.request(d, N, 1); await b.flush(); const A = await r.readRenderTargetPixelsAsync(s.target, 0, 0, N, N, 0), B = await r.readRenderTargetPixelsAsync(s.target, 0, 0, N, N, 1), srgb = A.length === N * N * 4, stride = A.length / N;
    let c = [0, 0, 0], ro = 0, au = 0, v = 0, h = 0; const n = N * N; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * stride + x * 4; for (let k = 0; k < 3; k++) c[k] += s2l(A[i + k] / 255); h += A[i + 3] / 255; ro += B[i + 2] / 255; au += B[i + 3] / 255; const nx = (B[i] - 128) / 127, ny = (B[i + 1] - 128) / 127; v += Math.min(1, (nx * nx + ny * ny)); }
    const f = x => +(x / n).toFixed(3); out[id] = { rgb: c.map(f), rough: f(ro), metal: d.metal ? f(au) : 0, var: f(v), height: f(h) }; b.release(s);
  }
  H.out = out; H.ready = true;
})();
