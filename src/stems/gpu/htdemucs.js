import { half } from './engine.js';
import { GELU, SIGMOID, attention, dense, each, fftTable, groupStats, istft, layerNorm, stft } from './kernels.js';
/**
 * Hybrid Transformer Demucs (Rouard, Massa, Défossez 2022): a U-net over the spectrogram and one over the waveform, joined by a transformer in the middle.
 * Spectrogram tensors are [bin][frame][channels], waveform tensors [sample][channels].
 */
const NONE = 'return NONE;';
export class HTDemucs {
  /** cfg: {sources, chunk, channels, nfft, depth, heads, layers, bottom} */
  constructor(gpu, weights, t, cfg) {
    Object.assign(this, { gpu, weights, cfg }); const w = weights, D = (n) => t(n).data, S = cfg.sources.length, glu = (C) => (n) => (n >> 3) * 4 + (n & 3) + (n & 4 ? C : 0);
    /** Conv with any kernel as a dense layer over taps: k = tap * Cin + channel */
    const conv = (name, { order = (n) => n, scale } = {}) => { const W = t(name + '.weight'), [N, C, ...k] = W.shape, taps = k.reduce((a, b) => a * b, 1), w0 = W.data, b = D(name + '.bias'); return w.dense(N, C * taps, (n, i) => { const m = order(n); return w0[(m * C + i % C) * taps + Math.floor(i / C)] * (scale ? scale[m] : 1); }, (n) => b[order(n)] * (scale ? scale[order(n)] : 1)); };
    const row = (name, C, order = (n) => n) => { const d = D(name), o = half(Math.ceil(C / 8) * 8); for (let i = 0; i < C; i++) o[i] = d[order(i)]; return w.add(o); };
    const dconv = (pre, C) => [0, 1].map(d => { const k = `${pre}.dconv.layers.${d}.`, h = t(k + '0.weight').shape[0]; return { h, dil: 1 << d, squeeze: conv(k + '0'), n1: row(k + '1.weight', h), b1: row(k + '1.bias', h), grow: conv(k + '3', { order: glu(C) }), n2: row(k + '4.weight', 2 * C, glu(C)), b2: row(k + '4.bias', 2 * C, glu(C)), scale: row(k + '6.scale', C) }; });
    const enc = (pre, first) => { const [N] = t(pre + '.conv.weight').shape, W = D(pre + '.conv.weight'), b = D(pre + '.conv.bias'); return { C: N, conv: first ? w.dense(N, 16, (n, k) => W[(n * 2 + (k & 1)) * 8 + (k >> 1)], (n) => b[n]) : conv(pre + '.conv'), dconv: dconv(pre, N), rewrite: conv(pre + '.rewrite', { order: glu(N) }) }; };
    // transposed convolution, kernel 8, stride 4: one row makes 4 output samples from 2 neighbours
    const dec = (pre) => { const W = t(pre + '.conv_tr.weight'), [C, N] = W.shape, b = D(pre + '.conv_tr.bias'), d = W.data; return { C, N, rewrite: conv(pre + '.rewrite', { order: glu(C) }), dconv: dconv(pre, C), tr: w.dense(4 * N, 2 * C, (n, k) => d[((k % C) * N + n % N) * 8 + Math.floor(n / N) + (k >= C ? 4 : 0)], (n) => b[n % N]) }; };
    this.enc = [0, 1, 2, 3].map(i => enc('encoder.' + i)); this.tenc = [0, 1, 2, 3].map(i => enc('tencoder.' + i, i === 0)); this.dec = [0, 1, 2, 3].map(i => dec('decoder.' + i)); this.tdec = [0, 1, 2, 3].map(i => dec('tdecoder.' + i));
    { const e = t('freq_emb.embedding.weight'), o = half(e.data.length); for (let i = 0; i < o.length; i++) o[i] = e.data[i] * 2; this.emb = w.add(o); } // embedding scale 10, weight 0.2
    if (cfg.bottom) this.ends = ['channel_upsampler', 'channel_upsampler_t', 'channel_downsampler', 'channel_downsampler_t'].map(n => conv(n));
    const E = cfg.bottom || this.enc[3].C, tr = (pre, cross) => {
      const a = pre + (cross ? '.cross_attn' : '.self_attn'), W = D(a + '.in_proj_weight'), b = D(a + '.in_proj_bias'), lin = (n, g) => { const L = t(n + '.weight'), [N, K] = L.shape, q = L.data, c = D(n + '.bias'), s = g ? D(g) : null; return w.dense(N, K, (i, k) => q[i * K + k] * (s ? s[i] : 1), (i) => c[i] * (s ? s[i] : 1)); }, part = (from, n) => w.dense(n * E, E, (i, k) => W[(from * E + i) * E + k], (i) => b[from * E + i]), norm = (n) => [row(`${pre}.${n}.weight`, E), row(`${pre}.${n}.bias`, E)];
      return { cross, ...(cross ? { q: part(0, 1), kv: part(1, 2) } : { qkv: part(0, 3) }), out: lin(a + '.out_proj', pre + '.gamma_1.scale'), up: lin(pre + '.linear1'), down: lin(pre + '.linear2', pre + '.gamma_2.scale'), n1: norm('norm1'), n2: norm('norm2'), n3: cross ? norm('norm3') : null, end: norm('norm_out') };
    };
    this.normIn = ['norm_in', 'norm_in_t'].map(n => [row(`crosstransformer.${n}.weight`, E), row(`crosstransformer.${n}.bias`, E)]); this.blocks = ['layers', 'layers_t'].map(l => Array.from({ length: cfg.layers }, (_, i) => tr(`crosstransformer.${l}.${i}`, i % 2 === 1))); this.E = E; this.S = S;
  }
  record(p, sig, emit) {
    const { cfg, weights: w, S } = this, L0 = cfg.chunk, T = Math.ceil(L0 / 1024), nfft = 4096, BINS = 2048, tab = this.tab ??= fftTable(this.gpu, nfft), W = { buf: w.buf, kind: 'h' }, sg = { ...sig, type: 'vec2f' };
    const X = p.tensor(T * BINS, 'f'); stft(p, { sig: sg, tab, y: X, n: nfft, hop: 1024, centre: 512, len: L0, frames: T, bins: BINS, scale: 1 / 64 });
    const sx = groupStats(p, 'level', { x: X, groups: 1, rows: T, c4: BINS, count: 4 * BINS, unbiased: true, eps: 0 }), st = groupStats(p, 'level', { x: sg, groups: 1, rows: L0, c4: 1, count: 2, unbiased: true, eps: 0, load: 'vec4f(x[i], 0., 0.)' });

    /** x [groups][rows][C] += two dilated bottleneck convolutions along the rows */
    const dconv = (x, layers, groups, rows, C) => { const C4 = C / 4, M = groups * rows; for (const d of layers) {
      const h4 = d.squeeze.n8 * 2, y = p.tensor(M * h4); dense(p, 'dconv', { layer: d.squeeze, rows: M, taps: 3, bind: { x, y: { ...y, w: true } }, at: `let g = r / ${rows}u; let t = i32(r % ${rows}u) + (i32(tap) - 1) * ${d.dil}; if (t < 0 || t >= ${rows}) { ${NONE} } return (g * ${rows}u + u32(t)) * ${C4}u;`, put: `let o = r * ${h4}u + b * 2u; y[o] = V(s); y[o + 1u] = V(t);` });
      const s1 = groupStats(p, 'group norm', { x: y, groups, rows, c4: h4, count: d.h }); each(p, 'group norm', { rows: M, c4: h4, extra: GELU, bind: { W, st: s1, y: { ...y, w: true } }, u: [d.n1, d.b1], body: `let s = st[r / ${rows}u]; y[i] = V(gelu((vec4f(y[i]) - s.x) * s.y * vec4f(W[P.a.x + c]) + vec4f(W[P.a.y + c])));` }); p.drop(s1);
      const z = p.tensor(M * C4 * 2); dense(p, 'dconv', { layer: d.grow, rows: M, bind: { x: y, y: { ...z, w: true } }, at: `return r * ${h4}u;`, put: `let o = r * ${2 * C4}u + b * 2u; y[o] = V(s); y[o + 1u] = V(t);` }); p.drop(y);
      const s2 = groupStats(p, 'group norm', { x: z, groups, rows, c4: 2 * C4, count: 2 * C }); each(p, 'group norm', { rows: M, c4: C4, extra: SIGMOID, bind: { W, st: s2, z, y: { ...x, w: true } }, u: [d.n2, d.b2, d.scale], body: `let s = st[r / ${rows}u]; let j = r * ${2 * C4}u + c * 2u; let k = c * 2u; let v = (vec4f(z[j]) - s.x) * s.y * vec4f(W[P.a.x + k]) + vec4f(W[P.a.y + k]); let g = (vec4f(z[j + 1u]) - s.x) * s.y * vec4f(W[P.a.x + k + 1u]) + vec4f(W[P.a.y + k + 1u]); y[i] += V(v * sigmoid(g) * vec4f(W[P.a.z + c]));` }); p.drop(z, s2);
    } };
    const gluPut = (C4, more = '') => `y[r * ${C4}u + b] = V(s * sigmoid(t)${more});`;

    // ---- down
    let x = X, F = BINS; const skips = [], tskips = []; let xt = null, L = L0; const lengths = [];
    for (let i = 0; i < 4; i++) {
      const e = this.enc[i], C4 = e.C / 4, Fo = F / 4, M = Fo * T, y = p.tensor(M * C4), in4 = i ? this.enc[i - 1].C / 4 : 1;
      dense(p, 'encoder', { layer: e.conv, rows: M, taps: 8, bind: { x, ...(i ? {} : { st: sx }), y: { ...y, w: true } }, extra: GELU, at: `let f = i32(r / ${T}u) * 4 + i32(tap) - 2; if (f < 0 || f >= ${F}) { ${NONE} } return ${i ? `(u32(f) * ${T}u + r % ${T}u) * ${in4}u` : `(r % ${T}u) * ${BINS}u + u32(f)`};`, ...(i ? {} : { rd: 'fn rd(i: u32, c: u32) -> V { return V((x[i] - st[0].x) / (1e-5 + st[0].z)); }' }), put: `let o = r * ${C4}u + b * 2u; y[o] = V(gelu(s)); y[o + 1u] = V(gelu(t));` });
      dconv(y, e.dconv, Fo, T, e.C); const z = p.tensor(M * C4); dense(p, 'encoder', { layer: e.rewrite, rows: M, bind: { x: y, y: { ...z, w: true } }, at: `return r * ${C4}u;`, extra: SIGMOID, put: gluPut(C4, i ? '' : ` + vec4f(W[P.b.x + (r / ${T}u) * ${C4}u + b])`), u: [this.emb] }); p.drop(y); skips.push(z); if (!i) p.drop(X); x = z; F = Fo;
      const te = this.tenc[i], Lo = Math.ceil(L / 4), a = p.tensor(Lo * C4); lengths.push(L);
      dense(p, 'encoder wave', { layer: te.conv, rows: Lo, taps: i ? 8 : 1, extra: GELU, put: `let o = r * ${C4}u + b * 2u; y[o] = V(gelu(s)); y[o + 1u] = V(gelu(t));`, ...(i ? { bind: { x: xt, y: { ...a, w: true } }, at: `let q = i32(r) * 4 + i32(tap) - 2; if (q < 0 || q >= ${L}) { ${NONE} } return u32(q) * ${in4}u;` } : { bind: { x: sg, st, y: { ...a, w: true } }, at: 'return r;', rd: `fn one(q: i32) -> vec2f { if (q < 0 || q >= ${L}) { return vec2f(); } return (x[q] - st[0].x) / (1e-5 + st[0].z); }\nfn rd(r: u32, c: u32) -> V { let q = i32(r * 4u + c * 2u) - 2; return V(vec4f(one(q), one(q + 1))); }` }) });
      dconv(a, te.dconv, 1, Lo, te.C); const b = p.tensor(Lo * C4); dense(p, 'encoder wave', { layer: te.rewrite, rows: Lo, bind: { x: a, y: { ...b, w: true } }, at: `return r * ${C4}u;`, extra: SIGMOID, put: gluPut(C4) }); p.drop(a); tskips.push(b); xt = b; L = Lo;
    }

    // ---- transformer
    { const C4 = this.enc[3].C / 4, E4 = this.E / 4, n = [F * T, L], src = [x, xt], pos = this.#positions(F, T, L), h = n.map(k => p.tensor(k * E4)), lin = (layer, rows, a, y, i4, o4, name = 'transformer', add = false, act = '') => dense(p, name, { layer, rows, bind: { x: a, y: { ...y, w: true } }, at: `return r * ${i4}u;`, extra: act ? GELU : '', put: `let o = r * ${o4}u + b * 2u; y[o] ${add ? '+=' : '='} V(${act}(s)); y[o + 1u] ${add ? '+=' : '='} V(${act}(t));` });
      for (const k of [0, 1]) { let a = src[k]; if (this.ends) { a = p.tensor(n[k] * E4); lin(this.ends[k], n[k], src[k], a, C4, E4); } layerNorm(p, 'layer norm', { x: a, y: h[k], rows: n[k], c4: E4, w: this.normIn[k][0], b: this.normIn[k][1], bind: { ps: pos[k] }, add: k ? ` + ps[r * ${E4}u + c]` : ` + ps[select(${T * E4 / 2}u + (r / ${T}u) * ${E4 / 2}u + c - ${E4 / 2}u, (r % ${T}u) * ${E4 / 2}u + c, c < ${E4 / 2}u)]` }); if (this.ends) p.drop(a); }
      const norm = (from, rows, [a, b]) => { const y = p.tensor(rows * E4); layerNorm(p, 'layer norm', { x: from, y, rows, c4: E4, w: a, b }); return y; }, H = cfg.heads, D4 = E4 / H;
      for (let l = 0; l < cfg.layers; l++) {
        const bl = [this.blocks[0][l], this.blocks[1][l]], qn = [0, 1].map(k => norm(h[k], n[k], bl[k].n1)), kn = bl[0].cross ? [0, 1].map(k => norm(h[1 - k], n[1 - k], bl[k].n2)) : null; // keys come from the other side as it was before this layer
        for (const k of [0, 1]) {
          const B = bl[k], nq = n[k], nk = B.cross ? n[1 - k] : nq, q = p.tensor(nq * E4), ke = p.tensor(nk * E4), v = p.tensor(nk * E4), cut = (rows, first, names) => `let c = b * 2u; let part = c / ${E4}u; let hc = c % ${E4}u; let o = ((hc / ${D4}u) * ${rows}u + r) * ${D4}u + hc % ${D4}u; ${names.map((a, i) => `${i ? 'else ' : ''}if (part == ${i}u) { ${a}[o] = V(s); ${a}[o + 1u] = V(t); }`).join(' ')}`, at = `return r * ${E4}u;`, wr = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, { ...b, w: true }]));
          if (B.cross) { dense(p, 'transformer', { layer: B.q, rows: nq, bind: { x: qn[k], ...wr({ q }) }, at, put: cut(nq, 0, ['q']) }); dense(p, 'transformer', { layer: B.kv, rows: nk, bind: { x: kn[k], ...wr({ k: ke, v }) }, at, put: cut(nk, 1, ['k', 'v']) }); }
          else dense(p, 'transformer', { layer: B.qkv, rows: nq, bind: { x: qn[k], ...wr({ q, k: ke, v }) }, at, put: cut(nq, 0, ['q', 'k', 'v']) });
          const o = p.tensor(nq * E4); attention(p, 'attention', { q, k: ke, v, batch: 1, heads: H, nq, nk, d4: D4, bind: wr({ o }), put: `o[(i * ${H}u + h) * ${D4}u + d] = V(v);` }); p.drop(q, ke, v); lin(B.out, nq, o, h[k], E4, E4, 'transformer', true); p.drop(o);
          const f = norm(h[k], nq, B.cross ? B.n3 : B.n2), g = p.tensor(nq * B.up.n8 * 2); lin(B.up, nq, f, g, E4, B.up.n8 * 2, 'transformer', false, 'gelu'); p.drop(f); lin(B.down, nq, g, h[k], B.up.n8 * 2, E4, 'transformer', true); p.drop(g);
          const s = groupStats(p, 'group norm', { x: h[k], groups: 1, rows: nq, c4: E4, count: this.E }); each(p, 'group norm', { rows: nq, c4: E4, bind: { W, st: s, y: { ...h[k], w: true } }, u: B.end, body: 'y[i] = V((vec4f(y[i]) - st[0].x) * st[0].y * vec4f(W[P.a.x + c]) + vec4f(W[P.a.y + c]));' }); p.drop(s);
        }
        p.drop(...qn, ...(kn || []));
      }
      if (this.ends) { x = p.tensor(n[0] * C4); xt = p.tensor(n[1] * C4); lin(this.ends[2], n[0], h[0], x, E4, C4); lin(this.ends[3], n[1], h[1], xt, E4, C4); p.drop(...h); } else [x, xt] = h;
    }

    // ---- up
    for (let i = 0; i < 4; i++) {
      const last = i === 3, out = last ? ['', ''] : ['gelu(', ')'];
      { const d = this.dec[i], C4 = d.C / 4, N4 = d.N / 4, M = F * T, sk = skips.pop(), y = p.tensor(M * C4); dense(p, 'decoder', { layer: d.rewrite, rows: M, taps: 9, bind: { x, sk, y: { ...y, w: true } }, at: `let f = i32(r / ${T}u) + i32(tap / 3u) - 1; let t = i32(r % ${T}u) + i32(tap % 3u) - 1; if (f < 0 || f >= ${F} || t < 0 || t >= ${T}) { ${NONE} } return u32(f * ${T} + t) * ${C4}u;`, rd: 'fn rd(i: u32, c: u32) -> V { return x[i + c] + sk[i + c]; }', extra: SIGMOID, put: gluPut(C4) }); p.drop(x, sk); dconv(y, d.dconv, F, T, d.C);
        const z = p.tensor(4 * M * N4); dense(p, 'decoder', { layer: d.tr, rows: M + T, taps: 2, bind: { x: y, y: { ...z, w: true } }, extra: GELU + `fn place(r: u32, c: u32, v: vec4f) { let q = i32(r / ${T}u * 4u + c / ${N4}u) - 2; if (q >= 0 && q < ${4 * F}) { y[(u32(q) * ${T}u + r % ${T}u) * ${N4}u + c % ${N4}u] = V(${out[0]}v${out[1]}); } }`, at: `let f = i32(r / ${T}u) - i32(tap); if (f < 0 || f >= ${F}) { ${NONE} } return (u32(f) * ${T}u + r % ${T}u) * ${C4}u;`, put: 'place(r, b * 2u, s); place(r, b * 2u + 1u, t);' }); p.drop(y); x = z; F *= 4; }
      { const d = this.tdec[i], C4 = d.C / 4, N4 = d.N / 4, Lo = lengths.pop(), sk = tskips.pop(), y = p.tensor(L * C4); dense(p, 'decoder wave', { layer: d.rewrite, rows: L, taps: 3, bind: { x: xt, sk, y: { ...y, w: true } }, at: `let q = i32(r) + i32(tap) - 1; if (q < 0 || q >= ${L}) { ${NONE} } return u32(q) * ${C4}u;`, rd: 'fn rd(i: u32, c: u32) -> V { return x[i + c] + sk[i + c]; }', extra: SIGMOID, put: gluPut(C4) }); p.drop(xt, sk); dconv(y, d.dconv, 1, L, d.C);
        const z = p.tensor(Lo * N4); dense(p, 'decoder wave', { layer: d.tr, rows: L + 1, taps: 2, bind: { x: y, y: { ...z, w: true } }, extra: GELU + `fn place(r: u32, c: u32, v: vec4f) { let q = i32(r * 4u + c / ${N4}u) - 2; if (q >= 0 && q < ${Lo}) { y[u32(q) * ${N4}u + c % ${N4}u] = V(${out[0]}v${out[1]}); } }`, at: `let q = i32(r) - i32(tap); if (q < 0 || q >= ${L}) { ${NONE} } return u32(q) * ${C4}u;`, put: 'place(r, b * 2u, s); place(r, b * 2u + 1u, t);' }); p.drop(y); xt = z; L = Lo; }
    }
    // ---- both answers added, back at the level of the input
    for (let j = 0; j < S; j++) { const e = emit(j); if (e) istft(p, { x, tab, out: e.out, u: e.u, ghost: true, n: nfft, hop: 1024, centre: 512, len: L0, frames: T, bins: BINS, scale: 64, bind: { st: sx }, load: `vec4f(x[(k * ${T}u + f1) * ${S}u + ${j}u]) * st[0].z + st[0].x`, after: { ...e.bind, xt, st }, mix: `v += vec2f(xt[i * ${S / 2}u + ${j >> 1}u].${j & 1 ? 'zw' : 'xy'}) * st[0].z + st[0].x; ${e.mix || 'out[i] = v;'}` }); }
    p.drop(x, xt, sx, st);
  }
  /** Sine position codes: over frames and bins for the spectrogram side, over time for the waveform side. */
  #positions(F, T, L) {
    if (this.pos) return this.pos; const E = this.E, H = E / 2, make = (a) => { const buf = this.gpu.buffer(a.byteLength); this.gpu.device.queue.writeBuffer(buf, 0, a); return { buf, type: 'vec4f' }; };
    const two = new Float32Array((T + F) * H), fill = (n, at) => { for (let i = 0; i < n; i++) for (let k = 0; k < H; k += 2) { const a = i * Math.exp(-k * Math.log(10000) / H); two[at + i * H + k] = Math.sin(a); two[at + i * H + k + 1] = Math.cos(a); } }; fill(T, 0); fill(F, T * H);
    const one = new Float32Array(L * E); for (let i = 0; i < L; i++) for (let k = 0; k < H; k++) { const a = i / 10000 ** (k / (H - 1)); one[i * E + k] = Math.cos(a); one[i * E + H + k] = Math.sin(a); } return this.pos = [make(two), make(one)];
  }
}
