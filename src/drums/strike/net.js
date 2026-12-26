import WASM from './kernel.wasm.js';
/** The strike net: causal dilated convolutions, one picture at a time, in SIMD WebAssembly, or in plain JavaScript where that is missing (test: `plain`). Every layer remembers just the pictures it still needs, and all memory is taken once. tools/drums/train/net.py is the same net in PyTorch. */
const bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
/** {shapes:[[name, count]], scale:{name}, data: base64 of 16-bit integers} → Float32Arrays, as written by tools/drums/train/export.py */
export function unpack({ cfg, shapes, scale, data }) { const u = bytes(data), v = new DataView(u.buffer), T = { cfg }; let o = 0; for (const [k, n] of shapes) { const a = T[k] = new Float32Array(n), s = scale[k]; for (let i = 0; i < n; i++, o += 2) a[i] = v.getInt16(o, true) * s; } return T; }

const four = (n) => n + 3 & ~3, state = ({ cfg: { n_in, n_out, c, dil } }) => four(n_in) + four(n_out) + 2 * c + dil.reduce((a, d) => a + (2 * d + 1) * c, 0), size = (T) => { const { n_in, c, dil } = T.cfg; return Object.keys(T).reduce((a, k) => a + four(T[k].length || 0), 0) + c * 4 + 64 * 4 + dil.length * 4 + n_in; };
let mod; const wasm = () => { if (mod === undefined) { try { mod = new WebAssembly.Module(bytes(WASM)); } catch { mod = null; } } return mod; };
/** One piece of memory for several nets and their weights. */
export class Heap {
  /** list: the unpacked weights of every Net that will live here, one entry per Net */
  constructor(list, plain = false) {
    const n = [...new Set(list)].reduce((a, T) => a + size(T), 0) + list.reduce((a, T) => a + state(T), 0) + 1024, m = plain ? null : wasm(); this.w = new Map(); this.at = 0;
    if (m) { const memory = new WebAssembly.Memory({ initial: Math.ceil((n * 4 + 65536) / 65536) + 1 }), e = new WebAssembly.Instance(m, { env: { memory } }).exports; this.f = new Float32Array(memory.buffer); this.at = Math.ceil(e.__heap_base.value / 16) * 4; this.dense = e.dense; this.layer = e.layer; this.simd = true; }
    else {
      const f = this.f = new Float32Array(n); this.simd = false; const dot = (w, x, k) => { let s = 0; for (let i = 0; i < k; i += 4) s += f[w + i] * f[x + i] + f[w + i + 1] * f[x + i + 1] + f[w + i + 2] * f[x + i + 2] + f[w + i + 3] * f[x + i + 3]; return s; };
      this.dense = (out, w, b, x, rows, cols, relu) => { out >>= 2; w >>= 2; b >>= 2; x >>= 2; for (let r = 0; r < rows; r++, w += cols) { const s = f[b + r] + dot(w, x, cols); f[out + r] = relu && !(s > 0) ? 0 : s; } };
      this.layer = (a, t, w, b, x0, x1, x2, c) => { a >>= 2; t >>= 2; w >>= 2; b >>= 2; x0 >>= 2; x1 >>= 2; x2 >>= 2; const cc = c * c; for (let r = 0; r < c; r++, w += c) f[t + r] = f[b + r] + dot(w, x0, c) + dot(w + cc, x1, c) + dot(w + 2 * cc, x2, c); for (let r = 0; r < c; r++) if (f[t + r] > 0) f[a + r] += f[t + r]; };
    }
  }
  /** Place for n numbers, as an index. */
  room(n) { const a = this.at; this.at += four(n); return a; }
  put(a) { const o = this.room(a.length); this.f.set(a, o); return o; }
  /** Weights go in once. PyTorch keeps a kernel as [out][in][time]; here every moment is a block [out][in] of its own, and rows are filled up to a multiple of four. */
  weights(T) {
    let w = this.w.get(T); if (w) return w; const { n_in, n_out, c, dil } = T.cfg, cols = four(n_in), wide = new Float32Array(c * cols); for (let r = 0; r < c; r++) wide.set(T.wi.subarray(r * n_in, r * n_in + n_in), r * cols);
    const turn = (v) => { const o = new Float32Array(v.length), cc = c * c; for (let i = 0; i < cc; i++) for (let t = 0; t < 3; t++) o[t * cc + i] = v[i * 3 + t]; return o; }; w = { cols, wi: this.put(wide), bi: this.put(T.bi), wo: this.put(T.wo), bo: this.put(T.bo), conv: dil.map((d, i) => ({ w: this.put(turn(T['w' + i])), b: this.put(T['b' + i]) })) }; this.w.set(T, w); return w;
  }
}
export class Net {
  /** T: from unpack(). Each Net only holds its own memory of what it saw. */
  constructor(T, heap = new Heap([T])) {
    const { n_in, n_out, c, dil } = T.cfg, h = this.h = heap, W = this.W = h.weights(T), part = (n) => { const o = h.room(n); return [o * 4, h.f.subarray(o, o + n)]; }; Object.assign(this, { n_in, n_out, c, mean: T.mean, gain: T.gain }); [this.px, this.x] = part(n_in); [this.py, this.y] = part(n_out); [this.pa, this.a] = part(c); [this.pt] = part(c);
    this.layers = dil.map((d, i) => { const len = 2 * d + 1, [p, ring] = part(len * c); return { d, len, p, ring, at: p >> 2, w: W.conv[i].w * 4, b: W.conv[i].b * 4 }; }); this.n = 0;
  }
  reset() { this.n = 0; for (const l of this.layers) l.ring.fill(0); }
  /** Reads this.x (and spoils it), writes this.y. */
  run() {
    const { h, W, x, a, c, n_in, mean, gain, layers } = this, n = this.n++, row = c * 4; for (let i = 0; i < n_in; i++) x[i] = (x[i] - mean[i]) * gain[i]; h.dense(this.pa, W.wi * 4, W.bi * 4, this.px, c, W.cols, 1);
    for (let k = 0; k < layers.length; k++) { const l = layers[k], L = l.len, now = n % L; l.ring.set(a, now * c); h.layer(this.pa, this.pt, l.w, l.b, l.p + (now + 1) % L * row, l.p + (now + 1 + l.d) % L * row, l.p + now * row, c); }      // 2d, d and 0 pictures ago
    h.dense(this.py, W.wo * 4, W.bo * 4, this.pa, this.n_out, c, 0); return this.y;
  }
}
