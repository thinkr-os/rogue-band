import { half } from './engine.js';
import { GELU, SIGMOID, attention, dense, each, fftTable, istft, rmsNorm, stft } from './kernels.js';
/**
 * Band-split RoFormers (BS and Mel): every STFT frame is cut into bands, attention runs along time within a band and along the bands within a frame,
 * and a small net per band turns the result into a complex mask. One token = one band in one frame. Tokens stay in [band][frame] order throughout.
 */
export class Roformer {
  /** t(name) -> {data: Float16Array, shape}. cfg: {bands: [[first bin, how many], …], hop, nfft, stems, zeroDc, chunk, depth, dim, heads, dimHead} */
  constructor(gpu, weights, t, cfg) {
    Object.assign(this, { gpu, weights, cfg }); const { bands, dim } = cfg, get = (n) => t(n).data, C = dim, lin = (name, o = {}) => { const W = t(name + '.weight'), [N, K] = W.shape, w = W.data, b = o.bias === false ? null : t(name + '.bias').data; return weights.dense(N, K, (n, k) => w[n * K + k], b && ((n) => b[n])); };
    const gamma = (name) => { const g = get(name), o = half(g.length), k = Math.sqrt(g.length); for (let i = 0; i < g.length; i++) o[i] = g[i] * k; return weights.add(o); };
    this.split = bands.map(([, m], i) => { const g = get(`band_split.to_features.${i}.0.gamma`), W = t(`band_split.to_features.${i}.1.weight`).data, b = get(`band_split.to_features.${i}.1.bias`), K = 4 * m, s = Math.sqrt(K); return weights.dense(C, K, (n, k) => W[n * K + k] * g[k] * s, (n) => b[n]); });
    this.layers = Array.from({ length: cfg.depth }, (_, l) => [0, 1].map(a => { const k = `layers.${l}.${a}`, at = k + '.layers.0.0', ff = k + '.layers.0.1.net'; return { norm: gamma(at + '.norm.gamma'), qkv: lin(at + '.to_qkv', { bias: false }), gate: lin(at + '.to_gates'), out: lin(at + '.to_out.0', { bias: false }), ffNorm: gamma(ff + '.0.gamma'), up: lin(ff + '.1'), down: lin(ff + '.4'), last: gamma(k + '.norm.gamma') }; }));
    // The last layer answers with all values, then all gates; the kernel wants the 4 values and 4 gates of a bin side by side
    this.masks = Array.from({ length: cfg.stems }, (_, s) => bands.map(([, m], i) => { const k = `mask_estimators.${s}.to_freqs.${i}.0`, deep = cfg.maskDepth === 2, end = k + (deep ? '.4' : '.2'), W = t(end + '.weight').data, b = get(end + '.bias'), src = (n) => (n >> 3) * 4 + (n & 3) + (n & 4 ? 4 * m : 0); return [lin(k + '.0'), ...(deep ? [lin(k + '.2')] : []), weights.dense(8 * m, C, (n, q) => W[src(n) * C + q], (n) => b[src(n)])]; }));
  }
  /** Records the net into p. sig: vec2f[chunk]. emit(stem) -> {out, mix, u} says where sound goes. */
  record(p, sig, emit) {
    const { cfg, weights: w } = this, { bands, hop, nfft, chunk, stems, dim, heads, dimHead } = cfg, B = bands.length, T = chunk / hop + 1, BINS = nfft / 2 + 1, M = B * T, C4 = dim / 4, H = heads, D4 = dimHead / 4, tab = this.tab ??= fftTable(this.gpu, nfft), tables = this.#tables();
    const X = p.tensor(T * BINS, 'f'); stft(p, { sig: { ...sig, type: 'vec2f' }, tab, y: X, n: nfft, hop, len: chunk, frames: T, bins: BINS });
    // one scale per frame and band: sqrt(size) and gamma are already inside the weights
    const N = { ...p.tensor(Math.ceil(M / 4), 'f'), type: 'f32' }; p.op('band norm', `@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= ${T}u) { return; } let b = bd[g.y]; var s = 0.; for (var k = 0u; k < b.y; k++) { let v = x[g.x * ${BINS}u + b.x + k]; s += dot(v, v); } y[g.y * ${T}u + g.x] = 1. / max(sqrt(s), 1e-12); }`, { x: X, bd: tables.bands, y: { ...N, w: true } }, { groups: [Math.ceil(T / 64), B, 1], cost: T * BINS * 40 });
    let h = p.tensor(M * C4); bands.forEach(([lo], b) => dense(p, 'band split', { layer: this.split[b], rows: T, bind: { x: X, nm: N, y: { ...h, w: true } }, at: 'return r;', rd: `fn rd(r: u32, c: u32) -> V { return V(x[r * ${BINS}u + P.b.x + c] * nm[P.b.y + r]); }`, put: `let o = (P.b.y + r) * ${C4}u + b * 2u; y[o] = V(s); y[o + 1u] = V(t);`, u: [lo, b * T] })); p.drop(N);
    // rotary position code: (cos, sin) pairs per position
    for (const pair of this.layers) for (let axis = 0; axis < 2; axis++) {
      const L = pair[axis], n = p.tensor(M * C4), batch = axis ? T : B, seq = axis ? B : T; rmsNorm(p, 'norm', { x: h, y: n, rows: M, c4: C4, gamma: L.norm });
      const q = p.tensor(M * H * D4), k = p.tensor(M * H * D4), v = p.tensor(M * H * D4), g = p.tensor(M * 2), split = axis ? `let ba = r % ${T}u; let i = r / ${T}u;` : `let ba = r / ${T}u; let i = r % ${T}u;`;
      dense(p, 'qkv', { layer: L.qkv, rows: M, bind: { x: n, rt: tables.rotary, q: { ...q, w: true }, k: { ...k, w: true }, v: { ...v, w: true } }, at: `return r * ${C4}u;`, extra: `fn rot(v: vec4f, i: u32, d: u32) -> V { let w = rt[i * ${D4}u + d]; return V(vec4f(v.x * w.x - v.y * w.y, v.y * w.x + v.x * w.y, v.z * w.z - v.w * w.w, v.w * w.z + v.z * w.w)); }`,
        put: `${split} let c = b * 2u; let part = c / ${H * D4}u; let hc = c % ${H * D4}u; let d = hc % ${D4}u; let o = ((ba * ${H}u + hc / ${D4}u) * ${seq}u + i) * ${D4}u + d; if (part == 0u) { q[o] = rot(s, i, d); q[o + 1u] = rot(t, i, d + 1u); } else if (part == 1u) { k[o] = rot(s, i, d); k[o + 1u] = rot(t, i, d + 1u); } else { v[o] = V(s); v[o + 1u] = V(t); }` });
      dense(p, 'gates', { layer: L.gate, rows: M, bind: { x: n, y: { ...g, w: true } }, at: `return r * ${C4}u;`, extra: SIGMOID, put: 'y[r * 2u] = V(sigmoid(s)); y[r * 2u + 1u] = V(sigmoid(t));' });
      const o = p.tensor(M * H * D4), row = axis ? `(i * ${T}u + b)` : `(b * ${T}u + i)`; attention(p, axis ? 'attention bands' : 'attention time', { q, k, v, batch, heads: H, nq: seq, nk: seq, d4: D4, bind: { g, o: { ...o, w: true } }, put: `let r = ${row}; o[(r * ${H}u + h) * ${D4}u + d] = V(v * f32(g[r * 2u + h / 4u][h % 4u]));` }); p.drop(q, k, v, g);
      dense(p, 'attention out', { layer: L.out, rows: M, bind: { x: o, y: { ...h, w: true } }, at: `return r * ${H * D4}u;`, put: `let o = r * ${C4}u + b * 2u; y[o] += V(s); y[o + 1u] += V(t);` }); p.drop(o);
      rmsNorm(p, 'norm', { x: h, y: n, rows: M, c4: C4, gamma: L.ffNorm }); const f = p.tensor(M * L.up.n8 * 2), F4 = L.up.n8 * 2;
      dense(p, 'feed forward', { layer: L.up, rows: M, bind: { x: n, y: { ...f, w: true } }, at: `return r * ${C4}u;`, extra: GELU, put: `let o = r * ${F4}u + b * 2u; y[o] = V(gelu(s)); y[o + 1u] = V(gelu(t));` }); p.drop(n);
      dense(p, 'feed forward', { layer: L.down, rows: M, bind: { x: f, y: { ...h, w: true } }, at: `return r * ${F4}u;`, put: `let o = r * ${C4}u + b * 2u; y[o] += V(s); y[o + 1u] += V(t);` }); p.drop(f);
      rmsNorm(p, 'norm', { x: h, y: h, rows: M, c4: C4, gamma: L.last });
    }
    const slots = bands.reduce((s, b) => s + b[1], 0), a = p.tensor(M * C4), a2 = p.tensor(M * C4), m = p.tensor(slots * T), Y = p.tensor(T * BINS, 'f');
    for (let s = 0; s < stems; s++) {
      let slot = 0; bands.forEach(([, n], b) => {
        const ls = this.masks[s][b], u = [b * T, slot]; ls.slice(0, -1).forEach((layer, i) => dense(p, 'mask', { layer, rows: T, bind: { x: i ? a : h, y: { ...(i ? a2 : a), w: true } }, at: `return (P.b.x + r) * ${C4}u;`, put: `let o = (P.b.x + r) * ${C4}u + b * 2u; y[o] = V(tanh(clamp(s, vec4f(-20.), vec4f(20.)))); y[o + 1u] = V(tanh(clamp(t, vec4f(-20.), vec4f(20.))));`, u }));
        dense(p, 'mask', { layer: ls.at(-1), rows: T, bind: { x: ls.length > 2 ? a2 : a, y: { ...m, w: true } }, at: `return (P.b.x + r) * ${C4}u;`, extra: SIGMOID, put: `y[(P.b.y + b) * ${T}u + r] = V(s * sigmoid(t));`, u }); slot += n;
      });
      each(p, 'apply mask', { rows: T, c4: BINS, bind: { x: X, m, sl: tables.slots, y: { ...Y, w: true } }, body: `let at = sl[c]; var k = vec4f(); var n = 0.; for (var j = 0u; j < 4u; j++) { if (at[j] != 0xffffffffu) { k += vec4f(m[at[j] * ${T}u + r]); n += 1.; } } k /= n; let v = x[i]; y[i] = vec4f(v.x * k.x - v.y * k.y, v.x * k.y + v.y * k.x, v.z * k.z - v.w * k.w, v.z * k.w + v.w * k.z)${cfg.zeroDc ? ' * select(1., 0., c == 0u)' : ''};` });
      const e = emit(s); if (e) istft(p, { x: Y, tab, out: e.out, mix: e.mix, u: e.u, after: e.bind, n: nfft, hop, len: chunk, frames: T, bins: BINS });
    }
    p.drop(X, h, a, a2, m, Y);
  }
  #tables() {
    if (this.tables) return this.tables; const { bands, nfft, chunk, hop, dimHead } = this.cfg, d = this.gpu.device, BINS = nfft / 2 + 1, T = chunk / hop + 1, make = (arr, type) => { const buf = this.gpu.buffer(arr.byteLength); d.queue.writeBuffer(buf, 0, arr); return { buf, type }; };
    const bd = new Uint32Array(bands.length * 4); bands.forEach(([lo, n], i) => { bd[4 * i] = lo; bd[4 * i + 1] = n; });
    const sl = new Uint32Array(BINS * 4).fill(0xffffffff), used = new Uint8Array(BINS); let slot = 0; for (const [lo, n] of bands) for (let k = 0; k < n; k++, slot++) sl[(lo + k) * 4 + used[lo + k]++] = slot;
    const n = Math.max(T, bands.length), rt = new Float32Array(n * dimHead); for (let i = 0; i < n; i++) for (let k = 0; k < dimHead / 2; k++) { const a = i / 10000 ** (2 * k / dimHead); rt[i * dimHead + 2 * k] = Math.cos(a); rt[i * dimHead + 2 * k + 1] = Math.sin(a); }
    return this.tables = { bands: make(bd, 'vec4u'), slots: make(sl, 'vec4u'), rotary: make(rt, 'vec4f') };
  }
}
