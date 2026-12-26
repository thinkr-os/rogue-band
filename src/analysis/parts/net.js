import { NF, NP, gather } from './front.js';
import WASM from './kernel.wasm.js';

/**
 * The note ears: a small convolutional network (32 channels, separable filters over time and pitch) that sees one stem next to the mix and says,
 * 80 times a second, which pitches start, which ones sound, and whether the instrument was struck at all. Trained by test/parts/train.py.
 * Runs frame by frame with ring buffers, so memory does not grow with the song. Two loops do nearly all the work: SIMD WebAssembly, or the same
 * loops in JavaScript (about five times slower) where that is missing.
 */
const ROW = 80, PAD = 4, bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
let mod; const simd = () => { if (mod === undefined) { try { mod = new WebAssembly.Module(bytes(WASM)); } catch { mod = null; } } return mod; };

function kernel(floats, plain) {
  const m = plain ? null : simd(); if (m) { const memory = new WebAssembly.Memory({ initial: Math.ceil(floats * 4 / 65536) }), { pw, dw } = new WebAssembly.Instance(m, { e: { m: memory } }).exports; return { heap: new Float32Array(memory.buffer), pw, dw, simd: true }; }
  const h = new Float32Array(floats); return {
    heap: h, simd: false,
    pw(out, w, b, x, C, F, res, relu) { out >>= 2; w >>= 2; b >>= 2; x >>= 2; const r0 = res >> 2; for (let c = 0; c < C; c++, out += ROW, w += F) { const v = h[b + c]; for (let p = 0; p < NP; p++) h[out + p] = v; for (let f = 0; f + 3 < F; f += 4) { const a0 = h[w + f], a1 = h[w + f + 1], a2 = h[w + f + 2], a3 = h[w + f + 3], o = x + f * ROW; for (let p = 0; p < NP; p++) h[out + p] += a0 * h[o + p] + a1 * h[o + ROW + p] + a2 * h[o + 2 * ROW + p] + a3 * h[o + 3 * ROW + p]; } if (relu) for (let p = 0; p < NP; p++) if (h[out + p] < 0) h[out + p] = 0; if (res) for (let p = 0, o = r0 + c * ROW; p < NP; p++) h[out + p] += h[o + p]; } },
    dw(out, t, x0, x1, x2, x3, x4, w, C) { out >>= 2; t >>= 2; x0 >>= 2; x1 >>= 2; x2 >>= 2; x3 >>= 2; x4 >>= 2; w >>= 2; for (let c = 0; c < C; c++, w += 14, out += ROW) { const o = c * ROW, a = h[w], b = h[w + 1], d = h[w + 2], e = h[w + 3], f = h[w + 4]; for (let p = 0; p < NP; p++) h[t + p] = a * h[x0 + o + p] + b * h[x1 + o + p] + d * h[x2 + o + p] + e * h[x3 + o + p] + f * h[x4 + o + p]; const k0 = h[w + 5], k1 = h[w + 6], k2 = h[w + 7], k3 = h[w + 8], k4 = h[w + 9], k5 = h[w + 10], k6 = h[w + 11], k7 = h[w + 12], k8 = h[w + 13]; for (let p = 0, q = t - 4; p < NP; p++, q++) h[out + p] = k0 * h[q] + k1 * h[q + 1] + k2 * h[q + 2] + k3 * h[q + 3] + k4 * h[q + 4] + k5 * h[q + 5] + k6 * h[q + 6] + k7 * h[q + 7] + k8 * h[q + 8]; } },
  };
}
const sig = (x) => 1 / (1 + Math.exp(-x));

export class NoteNet {
  /** model: { c, dil, g, k, shapes, scale, data } as written by test/parts/export.py. onFrame(onset[72], sound[72], heads[k], index) */
  constructor(model, onFrame, { plain = false } = {}) {
    const C = this.C = model.c, B = model.dil.length, T = this.T = unpack(model), W = []; let need = 64; const at = (n) => { const o = need; need += Math.ceil(n / 4) * 4; return o; }; this.onFrame = onFrame;
    const put = (a) => { const o = at(a.length); W.push([o, a]); return o * 4; }, row = (n) => (at(n * ROW + 2 * PAD) + PAD) * 4;
    this.w0 = put(T.w0); this.b0 = put(T.b0); this.x = row(NF); this.tmp = row(1); this.mid = row(C); this.blocks = model.dil.map((d, i) => { const L = 4 * d + 1; return { d, L, n: 0, ring: Array.from({ length: L }, () => row(C)), dw: put(T['d' + i]), pw: put(T['p' + i]), b: put(T['q' + i]) }; });
    this.last = row(C); this.out = row(2); this.wh = put(T.wh); this.bh = put(T.bh); this.G = model.g; this.K = model.k; this.gr = Array.from({ length: 5 }, () => new Float32Array(model.g)); this.gn = 0; this.wait = [];
    const k = this.k = kernel(need + 64, plain); this.simd = k.simd; for (const [o, a] of W) k.heap.set(a, o); this.on = new Float32Array(NP); this.snd = new Float32Array(NP); this.heads = new Float32Array(this.K); this.pool = new Float32Array(2 * C); this.lag = model.dil.reduce((a, d) => a + 2 * d, 0) + 2; this.zero = new Float32Array(512); this.reset(0);
  }
  /** Forgets everything; the next frame pushed is number `at`. */
  reset(at) { const h = this.k.heap; for (const b of this.blocks) { b.n = 0; for (const r of b.ring) h.fill(0, r / 4 - PAD, r / 4 + this.C * ROW); } for (const g of this.gr) g.fill(0); this.gn = 0; this.wait.length = 0; this.index = at; }
  push(stem, mix) { gather(stem, mix, this.k.heap, this.x / 4, ROW); this.k.pw(this.blocks[0].ring[this.blocks[0].n % this.blocks[0].L], this.w0, this.b0, this.x, this.C, NF, 0, 1); this.#block(0); }
  /** Silence after the last frame, until every pushed frame has come out. */
  flush() { for (let i = 0; i < this.lag; i++) this.push(this.zero, this.zero); }
  /** Block i has a new input in its ring; its output belongs to the frame 2d earlier. */
  #block(i) {
    const { k, C, blocks } = this, b = blocks[i], n = b.n++, m = n - 2 * b.d; if (m < 0) return; const R = b.ring, q = (j) => R[(m + j * b.d + b.L * 4) % b.L], nx = blocks[i + 1], out = nx ? nx.ring[nx.n % nx.L] : this.last, x2 = q(0);
    k.dw(this.mid, this.tmp, q(-2), q(-1), x2, q(1), q(2), b.dw, C); k.pw(out, b.pw, b.b, this.mid, C, C, x2, 1); if (nx) this.#block(i + 1); else this.#heads();
  }
  #heads() {
    const { k, C, G, K, T, pool } = this, h = k.heap; k.pw(this.out, this.wh, this.bh, this.last, 2, C, 0, 0); const o = this.out / 4, on = new Float32Array(NP), snd = new Float32Array(NP); for (let p = 0; p < NP; p++) { on[p] = sig(h[o + p]); snd[p] = sig(h[o + ROW + p]); } this.wait.push([on, snd]);
    for (let c = 0, a = this.last / 4; c < C; c++, a += ROW) { let s = 0, m = h[a]; for (let p = 0; p < NP; p++) { const v = h[a + p]; s += v; if (v > m) m = v; } pool[c] = s / NP; pool[C + c] = m; }
    const n = this.gn++, r = this.gr[n % 5]; for (let g = 0, w = 0; g < G; g++) { let s = T.gb[g]; for (let c = 0; c < 2 * C; c++, w++) s += T.g0[w] * pool[c]; r[g] = s > 0 ? s : 0; } if (n < 2) return;
    const H = this.heads; for (let q = 0; q < K; q++) { let s = T.hb[q]; for (let j = 0; j < 5; j++) { const x = this.gr[(n - 4 + j + 5) % 5], w = (q * G) * 5; for (let g = 0; g < G; g++) s += T.h0[w + g * 5 + j] * x[g]; } H[q] = sig(s); } const [a, b] = this.wait.shift(); this.onFrame(a, b, H, this.index++);
  }
}
function unpack({ shapes, scale, data }) { const u = bytes(data), i16 = new Int16Array(u.buffer, 0, u.length >> 1), T = {}; let o = 0; for (const [k, n] of shapes) { const s = scale[k], a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i16[o + i] * s; T[k] = a; o += n; } return T; }
