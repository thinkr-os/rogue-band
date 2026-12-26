import { makeFFT } from './fft.js';
import { resample } from '../resample.js';
import { readWeights } from '../gpu/model.js';
/**
 * The way out for a browser without WebGPU: the same Demucs weights in onnxruntime-web on one WASM thread. Slow (the time of the song or more), but the same answer.
 * The pack stems-cpu holds the runtime and the graph; the weights come from the pack the GPU uses. Same shape as gpu/stage.js: count(), run(), close().
 */
const N = 4096, HOP = 1024, BINS = 2048;
/** Opens the pack stems-cpu (written by tools/packs/cpu.py) and the weight pack, whose half floats become floats here. */
export function openCpuPack(runtime, weights) {
  const n = new DataView(runtime).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(runtime, 4, n))), files = {}; for (const k in h) files[k] = new Uint8Array(runtime, 4 + n + h[k][0], h[k][1]);
  const { cfg, numbers } = readWeights(weights); return { files, net: { cfg, floats: new Uint8Array(new Float32Array(numbers()).buffer) } };
}
export class CpuStage {
  constructor(files, { cfg, floats }, { want, overlap }) { Object.assign(this, { files, cfg, floats, want, C: cfg.chunk, overlap, step: cfg.chunk - overlap, T: Math.ceil(cfg.chunk / HOP), S: cfg.sources.length }); this.program = { cost: 1 }; }
  async build() {
    // the runtime looks for its files beside its own address, which a blob does not have; everything is handed over instead
    const js = new TextDecoder().decode(this.files['ort.mjs']).replaceAll('import.meta.url', '"http://localhost/ort.mjs"'), url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' })), ort = this.ort = await import(url); URL.revokeObjectURL(url); ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmBinary = this.files['ort.wasm'];
    this.session = await ort.InferenceSession.create(this.files['graph.onnx'], { executionProviders: ['wasm'], externalData: [{ path: 'weights', data: this.floats }], graphOptimizationLevel: 'all' }); this.files = this.floats = null; this.fft = makeFFT(N); this.win = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)); this.S48 = this.step / 147 * 160; return this;
  }
  count(n) { return Math.ceil(Math.round(n * 147 / 160) / this.step); }
  async run(mix, { level = 1, take, onChunk, stop, gate }) {
    const { C, S, want, step, overlap } = this, n = mix[0].length, x = mix.map(c => resample(c, 48000, 44100)), m = x[0].length, L = x[0], R = x[1] || x[0], acc = want.map(() => [new Float32Array(m), new Float32Array(m)]);
    for (let c = 0; c * step < m; c++) {
      await gate?.(); if (stop?.()) return false; const a = c * step, ch = [L, R].map(v => { const o = new Float32Array(C), s = v.subarray(a, a + C); for (let i = 0; i < s.length; i++) o[i] = s[i] / level; return o; }), y = await this.#net(ch);
      want.forEach((s, k) => { for (let i = 0, e = Math.min(C, m - a); i < e; i++) { let q = c && i < overlap ? (i + .5) / overlap : 1; if (i >= step) q *= 1 - (i - step + .5) / overlap; acc[k][0][a + i] += y[s][0][i] * q * level; acc[k][1][a + i] += y[s][1][i] * q * level; } }); onChunk?.(); await new Promise(r => setTimeout(r));
    }
    want.forEach((s, k) => { const [l, r] = acc[k].map(c => resample(c, 44100, 48000, n)), o = new Float32Array(2 * n); for (let i = 0; i < n; i++) { o[2 * i] = l[i]; o[2 * i + 1] = r[i]; } acc[k] = null; take(s, 0, o); }); return true;
  }
  async #net([l, r]) {
    const { C, T, S, fft, win, ort } = this, X = new Float32Array(4 * BINS * T), re = new Float64Array(N), im = new Float64Array(N), stat = (a, eps) => { let s = 0, q = 0; for (const v of a) s += v; s /= a.length; for (const v of a) q += (v - s) ** 2; return [s, Math.sqrt(q / (a.length - 1)), eps]; };
    for (let f = 0; f < T; f++) { // left in the real part, right in the imaginary one
      const at = f * HOP + 512 - N / 2; for (let i = 0; i < N; i++) { let j = at + i; if (j < 0) j = -j; if (j >= C) j = 2 * C - 2 - j; re[i] = l[j] * win[i]; im[i] = r[j] * win[i]; } fft(re, im, -1);
      for (let k = 0; k < BINS; k++) { const q = (N - k) & (N - 1), h = .5 / 64, o = k * T + f, P = BINS * T; X[o] = (re[k] + re[q]) * h; X[o + P] = (im[k] - im[q]) * h; X[o + 2 * P] = (im[k] + im[q]) * h; X[o + 3 * P] = (re[q] - re[k]) * h; }
    }
    const xt = new Float32Array(2 * C); xt.set(l); xt.set(r, C); const [mx, sx] = stat(X), [mt, st] = stat(xt); for (let i = 0; i < X.length; i++) X[i] = (X[i] - mx) / (1e-5 + sx); for (let i = 0; i < xt.length; i++) xt[i] = (xt[i] - mt) / (1e-5 + st);
    const out = await this.session.run({ x: new ort.Tensor('float32', X, [1, 4, BINS, T]), xt: new ort.Tensor('float32', xt, [1, 2, C]) }), y = out.y.data, yt = out.yt.data, res = Array(S).fill(null), P = BINS * T, get = (s, c, k, f) => k >= BINS ? 0 : y[(s * 4 + c) * P + k * T + f] * sx + mx;
    for (const s of this.want) {
      const o = [new Float32Array(C), new Float32Array(C)], w = this.sum ??= (() => { const w = new Float64Array(C); for (let f = -3; f < T + 3; f++) for (let i = 0, at = f * HOP + 512 - N / 2; i < N; i++) if (at + i >= 0 && at + i < C) w[at + i] += win[i] ** 2; return w; })();
      for (let f = 0; f < T; f++) {
        for (let i = 0; i < N; i++) { const k = i <= N / 2 ? i : N - i, lr = get(s, 0, k, f), rr = get(s, 2, k, f); if (i === 0 || i === N / 2) { re[i] = lr; im[i] = rr; continue; } const li = get(s, 1, k, f), ri = get(s, 3, k, f); if (i < N / 2) { re[i] = lr - ri; im[i] = li + rr; } else { re[i] = lr + ri; im[i] = rr - li; } }
        fft(re, im, 1); for (let i = 0, at = f * HOP + 512 - N / 2; i < N; i++) { const j = at + i; if (j >= 0 && j < C) { o[0][j] += re[i] * win[i] * 64 / N; o[1][j] += im[i] * win[i] * 64 / N; } }
      }
      for (let c = 0; c < 2; c++) for (let i = 0, at = (s * 2 + c) * C; i < C; i++) o[c][i] = o[c][i] / Math.max(w[i], 1e-8) + yt[at + i] * st + mt; res[s] = o;
    }
    for (const t of Object.values(out)) t.dispose?.(); return res;
  }
  close() { this.session?.release?.(); }
}
