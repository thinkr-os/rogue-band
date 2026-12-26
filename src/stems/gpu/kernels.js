/** WGSL kernels. Tensors are [rows][channels/4] of V (vec4 of half floats); channel counts are padded to multiples of 8. */
const seq = (n) => [...Array(n).keys()], ceil = (a, b) => Math.ceil(a / b);
export const GELU = `fn gelu(x: vec4f) -> vec4f { let a = abs(x) * .70710678; let t = 1. / (1. + .3275911 * a); let e = 1. - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * exp(-a * a); return .5 * x * (1. + sign(x) * e); }\n`;
export const SIGMOID = `fn sigmoid(x: vec4f) -> vec4f { return 1. / (1. + exp(-x)); }\n`;

/**
 * y = W x + b over many rows; the work of every net here. Each invocation holds 8 rows by 8 outputs in registers, which keeps memory traffic low.
 * at(r, tap): first vec4 of the input of row r (or NONE); convolutions are dense layers over `taps` neighbours. put(r, b, s, t): what to do with outputs 8b..8b+3 and 8b+4..8b+7.
 */
export function dense(p, name, { layer, rows, taps = 1, bind, at, rd = 'fn rd(i: u32, c: u32) -> V { return x[i + c]; }', put, u = [], extra = '' }) {
  const { n8, k4 } = layer, c4 = k4 / taps, wx = Math.min(8, 1 << Math.floor(Math.log2(n8))), wy = 64 / wx, R = seq(8), many = taps > 1;
  const code = `const NONE = 0xffffffffu; const N8 = ${n8}u; const K4 = ${k4}u; const C4 = ${c4}u;\n${extra}
fn at(r: u32, tap: u32) -> u32 { ${at} }
${rd}
fn put(r: u32, b: u32, s: vec4f, t: vec4f) { ${put} }
@compute @workgroup_size(${wx}, ${wy}) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let cb = g.x * ${wx}u + l.x; let r = ((g.y + P.a.z) * ${wy}u + l.y) * 8u; let rows = P.a.w; if (cb >= N8 || r >= rows) { return; }
  var w = P.a.x + cb * K4 * 8u; ${R.map(i => `var s${i} = vec4f(); var t${i} = vec4f();`).join(' ')}
  for (var tap = 0u; tap < ${taps}u; tap++) {
    ${R.map(i => `let i${i} = at(${i ? `min(r + ${i}u, rows - 1u)` : 'r'}, tap);`).join(' ')}
    for (var c = 0u; c < C4; c++) {
      let m = M4(W[w], W[w + 1u], W[w + 2u], W[w + 3u]); let n = M4(W[w + 4u], W[w + 5u], W[w + 6u], W[w + 7u]); w += 8u;
      ${R.map(i => many ? `let a${i} = select(V(), rd(i${i}, c), i${i} != NONE);` : `let a${i} = rd(i${i}, c);`).join(' ')}
      ${R.map(i => `s${i} += vec4f(a${i} * m); t${i} += vec4f(a${i} * n);`).join(' ')}
    }
  }
  let d = vec4f(W[P.a.y + cb * 2u]); let e = vec4f(W[P.a.y + cb * 2u + 1u]);
  ${R.map(i => `${i ? `if (r + ${i}u < rows) ` : ''}{ put(r + ${i}u, cb, s${i} + d, t${i} + e); }`).join('\n  ')}
}`;
  const gy = ceil(rows, wy * 8); p.op(name, code, { W: { buf: p.weights.buf ?? LATE(p), kind: 'h' }, ...bind }, { groups: [ceil(n8, wx), gy, 1], u: [layer.wo, layer.bo, 0, rows, ...u], cost: rows * n8 * 8 * k4 * 4, slice: { axis: 1, field: 2 } });
}
/** The weight buffer exists only after upload(); bind groups are made later, so a getter is enough. */
const LATE = (p) => { throw new Error('upload the weights before recording ' + p.constructor.name); };

/** y = x / |x| * gamma*sqrt(C), row by row. gamma = offset of C values in W, already multiplied. */
export function rmsNorm(p, name, { x, y, rows, c4, gamma }) {
  p.op(name, `@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { let r = g.x + P.a.y * 64u; if (r >= ${rows}u) { return; } let i = r * ${c4}u; var s = 0.; for (var c = 0u; c < ${c4}u; c++) { let v = vec4f(${x === y ? 'y' : 'x'}[i + c]); s += dot(v, v); } let k = 1. / max(sqrt(s), 1e-12); for (var c = 0u; c < ${c4}u; c++) { y[i + c] = V(vec4f(${x === y ? 'y' : 'x'}[i + c]) * k * vec4f(W[P.a.x + c])); } }`,
    { W: { buf: p.weights.buf, kind: 'h' }, ...(x === y ? {} : { x }), y: { ...y, w: true } }, { groups: [ceil(rows, 64), 1, 1], u: [gamma, 0], cost: rows * c4 * 4 * 60, slice: { axis: 0, field: 1 } });
}
/** LayerNorm over the channels of a row, w and b per channel; add(r, c) can put something on top (a position code). */
export function layerNorm(p, name, { x, y, rows, c4, w, b, add = '', extra = '', bind = {} }) {
  p.op(name, `${extra}@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { let r = g.x; if (r >= ${rows}u) { return; } let i = r * ${c4}u; var m = 0.; for (var c = 0u; c < ${c4}u; c++) { m += dot(vec4f(x[i + c]), vec4f(1.)); } m /= ${c4 * 4}.; var s = 0.; for (var c = 0u; c < ${c4}u; c++) { let v = vec4f(x[i + c]) - m; s += dot(v, v); } let k = 1. / sqrt(s / ${c4 * 4}. + 1e-5); for (var c = 0u; c < ${c4}u; c++) { y[i + c] = V((vec4f(x[i + c]) - m) * k * vec4f(W[P.a.x + c]) + vec4f(W[P.a.y + c])${add}); } }`,
    { W: { buf: p.weights.buf, kind: 'h' }, x, y: { ...y, w: true }, ...bind }, { groups: [ceil(rows, 64), 1, 1], u: [w, b], cost: rows * c4 * 4 * 80 });
}
/**
 * Mean and scale of groups of rows (GroupNorm with one group): out[g] = (mean, 1/sqrt(var + eps), std, 0). x is [groups][rows][c4]; count = how many channels are real (padding is zero).
 */
export function groupStats(p, name, { x, groups, rows, c4, count, eps = 1e-5, unbiased = false, load = 'vec4f(x[i])' }) {
  const R = 64 * Math.max(1, ceil(64, c4)), slabs = ceil(rows, R), part = p.tensor(groups * slabs, 'f'), out = p.tensor(groups, 'f'), per = R / 64, n = rows * count;
  p.op(name, `var<workgroup> m: array<vec2f, 64>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) { let gr = g.y + P.a.x; var a = vec2f(); for (var j = 0u; j < ${per}u; j++) { let r = g.x * ${R}u + l * ${per}u + j; if (r < ${rows}u) { let o = (gr * ${rows}u + r) * ${c4}u; for (var c = 0u; c < ${c4}u; c++) { let i = o + c; let v = ${load}; a += vec2f(dot(v, vec4f(1.)), dot(v, v)); } } } m[l] = a; workgroupBarrier(); if (l == 0u) { var s = m[0]; for (var j = 1u; j < 64u; j++) { s += m[j]; } y[gr * ${slabs}u + g.x] = vec4f(s, 0., 0.); } }`,
    { x, y: { ...part, w: true } }, { groups: [slabs, groups, 1], u: [0], cost: groups * rows * c4 * 4 * 20, slice: { axis: 1, field: 0 } });
  p.op(name + '+', `@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= ${groups}u) { return; } var s = vec2f(); for (var j = 0u; j < ${slabs}u; j++) { s += x[g.x * ${slabs}u + j].xy; } let m = s.x / ${n}.; let v = max(0., s.y / ${n}. - m * m)${unbiased ? ` * ${n / (n - 1)}` : ''}; y[g.x] = vec4f(m, 1. / sqrt(v + ${eps}), sqrt(v), 0.); }`,
    { x: part, y: { ...out, w: true } }, { groups: [ceil(groups, 64), 1, 1], cost: groups * slabs * 200 }); p.drop(part); return out;
}
/** Any per-element step. body sees r (row), c (channel vec4) and i = r * c4 + c. */
export function each(p, name, { rows, c4, bind, body, extra = '', u = [], per = 30 }) {
  p.op(name, `${extra}@compute @workgroup_size(64) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) { let i = ((w.y + P.d.w) * 256u + w.x) * 64u + l; if (i >= ${rows * c4}u) { return; } let r = i / ${c4}u; let c = i % ${c4}u; ${body} }`, bind, { groups: [Math.min(256, ceil(rows * c4, 64)), ceil(rows * c4, 64 * 256), 1], u: [...u, ...Array(15 - u.length).fill(0), 0], cost: rows * c4 * 4 * per, slice: { axis: 1, field: 15 } });
}

/**
 * Multi-head attention without storing the score matrix: a workgroup takes a few queries of one head, keeps their scores for all keys in shared memory,
 * and writes the finished rows. q, k, v are [batch * heads][n][d4]. put(b, i, h, d, v): batch, query, head, vec4 within the head.
 */
export function attention(p, name, { q, k, v, batch, heads, nq, nk, d4, put, bind, extra = '' }) {
  const word = p.gpu.word * 4, KB = ceil(nk, 8), DB = d4 / 2, SEG = Math.floor(64 / DB); let Q = 8; while (Q > 1 && KB * Q * 2 * word + SEG * DB * Q * 2 * word + 64 * Q * 4 + Q * 8 > 32700) Q /= 2; const qs = seq(Q);
  const code = `${extra}var<workgroup> S: array<V, ${KB * Q * 2}>; var<workgroup> R: array<V, ${SEG * DB * Q * 2}>; var<workgroup> Z: array<f32, ${64 * Q}>; var<workgroup> M: array<f32, ${Q}>; var<workgroup> I: array<f32, ${Q}>;
fn put(b: u32, i: u32, h: u32, d: u32, v: vec4f) { ${put} }
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let hb = g.y + P.a.x; let q0 = g.x * ${Q}u; let qi = (hb * ${nq}u + q0) * ${d4}u; let ki = hb * ${nk * d4}u;
  ${qs.map(i => `var m${i} = -1e30;`).join(' ')}
  for (var kb = l; kb < ${KB}u; kb += 64u) {
    ${qs.map(i => `var s${i} = vec4f(); var t${i} = vec4f();`).join(' ')} let o = ki + kb * ${8 * d4}u;
    for (var d = 0u; d < ${d4}u; d++) {
      let a = M4(${[0, 1, 2, 3].map(j => `k[o + ${j * d4}u + d]`).join(', ')}); let b = M4(${[4, 5, 6, 7].map(j => `k[o + ${j * d4}u + d]`).join(', ')});
      ${qs.map(i => `{ let q = q[qi + ${i * d4}u + d]; s${i} += vec4f(q * a); t${i} += vec4f(q * b); }`).join(' ')}
    }
    let n = vec4u(0u, 1u, 2u, 3u) + kb * 8u; let on = n < vec4u(${nk}u); let oo = n + 4u < vec4u(${nk}u);
    ${qs.map(i => `{ let a = select(vec4f(-1e4), s${i} * ${1 / Math.sqrt(d4 * 4)}, on); let b = select(vec4f(-1e4), t${i} * ${1 / Math.sqrt(d4 * 4)}, oo); S[(kb * ${Q}u + ${i}u) * 2u] = V(a); S[(kb * ${Q}u + ${i}u) * 2u + 1u] = V(b); let m = max(a, b); m${i} = max(m${i}, max(max(m.x, m.y), max(m.z, m.w))); }`).join('\n    ')}
  }
  ${qs.map(i => `Z[l * ${Q}u + ${i}u] = m${i};`).join(' ')} workgroupBarrier();
  if (l < ${Q}u) { var m = -1e30; for (var j = 0u; j < 64u; j++) { m = max(m, Z[j * ${Q}u + l]); } M[l] = m; } workgroupBarrier();
  ${qs.map(i => `var e${i} = 0.; let x${i} = M[${i}];`).join(' ')}
  for (var kb = l; kb < ${KB}u; kb += 64u) { ${qs.map(i => `{ let j = (kb * ${Q}u + ${i}u) * 2u; let a = exp(vec4f(S[j]) - x${i}); let b = exp(vec4f(S[j + 1u]) - x${i}); S[j] = V(a); S[j + 1u] = V(b); e${i} += dot(a + b, vec4f(1.)); }`).join(' ')} }
  workgroupBarrier(); ${qs.map(i => `Z[l * ${Q}u + ${i}u] = e${i};`).join(' ')} workgroupBarrier();
  if (l < ${Q}u) { var m = 0.; for (var j = 0u; j < 64u; j++) { m += Z[j * ${Q}u + l]; } I[l] = 1. / m; }
  let db = l % ${DB}u; let sg = l / ${DB}u;
  if (sg < ${SEG}u) {
    ${qs.map(i => `var o${i} = vec4f(); var u${i} = vec4f();`).join(' ')}
    for (var kb = sg; kb < ${KB}u; kb += ${SEG}u) {
      let o = ki + kb * ${8 * d4}u + db * 2u; let a0 = M4(${[0, 1, 2, 3].map(j => `v[o + ${j * d4}u]`).join(', ')}); let a1 = M4(${[4, 5, 6, 7].map(j => `v[o + ${j * d4}u]`).join(', ')}); let b0 = M4(${[0, 1, 2, 3].map(j => `v[o + ${j * d4 + 1}u]`).join(', ')}); let b1 = M4(${[4, 5, 6, 7].map(j => `v[o + ${j * d4 + 1}u]`).join(', ')});
      ${qs.map(i => `{ let j = (kb * ${Q}u + ${i}u) * 2u; let a = S[j]; let b = S[j + 1u]; o${i} += vec4f(a0 * a + a1 * b); u${i} += vec4f(b0 * a + b1 * b); }`).join('\n      ')}
    }
    ${qs.map(i => `{ let j = (l * ${Q}u + ${i}u) * 2u; R[j] = V(o${i} * ${1 / 16}); R[j + 1u] = V(u${i} * ${1 / 16}); }`).join(' ')}
  }
  workgroupBarrier();
  for (var j = l; j < ${Q * d4}u; j += 64u) { let qn = j / ${d4}u; let d = j % ${d4}u; if (q0 + qn < ${nq}u) { var s = vec4f(); for (var a = 0u; a < ${SEG}u; a++) { s += vec4f(R[((a * ${DB}u + d / 2u) * ${Q}u + qn) * 2u + (d & 1u)]); } put(hb / ${heads}u, q0 + qn, hb % ${heads}u, d, s * I[qn] * 16.); } }
}`;
  p.op(name, code, { q, k, v, ...bind }, { groups: [ceil(nq, Q), batch * heads, 1], u: [0], cost: batch * heads * nq * nk * d4 * 4 * 2.6, slice: { axis: 1, field: 0 } });
}

/** Twiddles and Hann window for an FFT of n points, as vec2f: n/2 twiddles, then n window values (in .x). */
export function fftTable(gpu, n) { const a = new Float32Array(3 * n); for (let i = 0; i < n / 2; i++) { a[2 * i] = Math.cos(2 * Math.PI * i / n); a[2 * i + 1] = Math.sin(2 * Math.PI * i / n); } for (let i = 0; i < n; i++) a[n + 2 * i] = .5 - .5 * Math.cos(2 * Math.PI * i / n); const buf = gpu.buffer(a.byteLength); gpu.device.queue.writeBuffer(buf, 0, a); return { buf, type: 'vec2f' }; }
const FFT = (n, sign, load) => { const L = Math.log2(n); return `const N = ${n}u; var<workgroup> z: array<vec2f, ${n}>;
fn fft(l: u32) { for (var j = l; j < N; j += 256u) { z[j] = load(reverseBits(j) >> ${32 - L}u); }
  for (var s = 0u; s < ${L}u; s++) { workgroupBarrier(); let h = 1u << s; for (var b = l; b < N / 2u; b += 256u) { let k = b & (h - 1u); let i = ((b >> s) << (s + 1u)) | k; let w = tab[(k << ${L - 1}u) >> s] * vec2f(1., ${sign}.); let a = z[i + h]; let t = vec2f(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x); z[i + h] = z[i] - t; z[i] += t; } } workgroupBarrier(); }\n${load}\n`; };
/** Stereo STFT in one complex FFT per frame. sig: vec2f[len]. Frame f is centred on sample f * hop + centre, edges reflected. y[f][bin] = (Lre, Lim, Rre, Rim). */
export function stft(p, { sig, tab, y, n, hop, centre = 0, len, frames, bins, scale = 1 }) {
  p.op('stft', FFT(n, -1, `var<private> f0: i32; fn load(i: u32) -> vec2f { var j = f0 + i32(i); if (j < 0) { j = -j; } if (j >= ${len}) { j = ${2 * len - 2} - j; } return sig[j] * tab[N / 2u + i].x; }`) + `
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) { f0 = i32(g.x) * ${hop} + ${centre - n / 2}; fft(l);
  for (var k = l; k < ${bins}u; k += 256u) { let a = z[k]; let b = z[(N - k) & (N - 1u)]; y[g.x * ${bins}u + k] = vec4f(a.x + b.x, a.y - b.y, a.y + b.y, b.x - a.x) * ${scale / 2}; } }`, { sig, tab, y: { ...y, w: true } }, { groups: [frames, 1, 1], cost: frames * n * 200 });
}
/** Back to sound: x[f][bin] spectrum -> frames[f][n] windowed; then overlap-add into out: vec2f[len]. ghost: frames just outside count in the window sum, as in demucs. */
export function istft(p, { x, tab, out, n, hop, centre = 0, len, frames, bins, scale = 1, ghost = false, after = {}, u = [], load = 'x[f1 * BINS + k]', bind = {}, extra = '', mix = 'out[i] = v;' }) {
  const fr = { ...p.tensor(frames * n / 2, 'f'), type: 'vec2f' };
  p.op('istft', `const BINS = ${bins}u; var<private> f1: u32; ${extra} fn bin(k: u32) -> vec4f { if (k >= BINS) { return vec4f(); } return ${load}; }` + FFT(n, 1, `fn load(i: u32) -> vec2f { if (i == 0u || i == N / 2u) { return bin(i).xz; } if (i < N / 2u) { let v = bin(i); return vec2f(v.x - v.w, v.y + v.z); } let v = bin(N - i); return vec2f(v.x + v.w, v.z - v.y); }`) + `
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) { f1 = g.x; fft(l); for (var k = l; k < N; k += 256u) { fr[g.x * N + k] = z[k] * tab[N / 2u + k].x * ${scale / n}; } }`, { ...(x ? { x } : {}), tab, fr: { ...fr, w: true }, ...bind }, { groups: [frames, 1, 1], cost: frames * n * 200 });
  const reach = ceil(n, hop) + 1; // frames that can touch one sample
  p.op('overlap', `@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) { let i = (w.y * 256u + w.x) * 256u + l; if (i >= ${len}u) { return; } let c = i32(i) + ${n / 2 - centre}; let last = c / ${hop}; var v = vec2f(); var e = 0.; for (var j = 0; j < ${reach}; j++) { let f = last - j; let o = c - f * ${hop}; if (o >= ${n}) { break; } let h = tab[${n / 2} + o].x; if (f >= 0 && f < ${frames}) { v += fr[f * ${n} + o]; e += h * h; }${ghost ? ' else { e += h * h; }' : ''} } v /= max(e, 1e-8); ${mix} }`, { tab, fr, out: { ...out, type: 'vec2f', w: true }, ...after }, { groups: [256, ceil(len, 65536), 1], u, cost: len * 60 }); p.drop(fr);
}
