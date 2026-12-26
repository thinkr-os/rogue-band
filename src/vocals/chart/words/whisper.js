import { Program } from '../../../stems/gpu/engine.js';
import { GELU, attention, dense, layerNorm } from '../../../stems/gpu/kernels.js';
import { BANDS, FRAMES } from './mel.js';
/**
 * Whisper large-v3-turbo (OpenAI, MIT) on the game's own WebGPU runner: 32 layers that listen to 30 s, 4 layers that write. Several windows are written at
 * the same time, one word piece each per step. The pack holds 5-bit weights; the GPU unpacks them to half floats, 1.6 GB.
 */
const FAST = 'h', u32 = (buf, w) => ({ buf, type: 'u32', w });
/** A pack is: length of the JSON (u32), JSON, padding to 16, tensors. See recipe.mjs. */
export function openPack(buffer) { const n = new Uint32Array(buffer, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))); head.base = Math.ceil((4 + n) / 16) * 16; head.buffer = buffer; return head; }

/** One GPU buffer for several layers; a buffer may be 1 GB at most. Offsets are in vec4s of half floats. */
class Bank {
  constructor(gpu, name) { this.gpu = gpu; this.name = name; this.at = 0; this.fill = []; }
  room(n) { const o = this.at; this.at += n; return o; }
  make() { this.buf = this.gpu.buffer(this.at * 8); for (const f of this.fill.splice(0)) f(this); }
}
const UNPACK = `@compute @workgroup_size(64) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = ((w.y + P.b.x) * 256u + w.x) * 64u + l; let KB = P.a.y; if (b >= P.a.x * KB) { return; } let n = b / KB; let o = P.a.w + ((n >> 3u) * KB * 128u + (b % KB) * 128u + (n & 7u) * 2u); // u32s: one vec4 = 2
  let hi = raw[P.a.z + b]; let s = unpack2x16float(raw[P.b.y + (b >> 1u)])[b & 1u]; var v: array<f32, 32>;
  for (var j = 0u; j < 16u; j++) { let q = extractBits(raw[b * 4u + (j >> 2u)], (j & 3u) * 8u, 8u); v[j] = (f32((q & 15u) | (((hi >> j) & 1u) << 4u)) - 16.) * s; v[j + 16u] = (f32((q >> 4u) | (((hi >> (j + 16u)) & 1u) << 4u)) - 16.) * s; }
  for (var k = 0u; k < 8u; k++) { W[o + k * 16u] = pack2x16float(vec2f(v[k * 4u], v[k * 4u + 1u])); W[o + k * 16u + 1u] = pack2x16float(vec2f(v[k * 4u + 2u], v[k * 4u + 3u])); } }`;

export class Whisper {
  /** @param {{batch?: number}} o batch: windows written together */
  constructor(gpu, pack, { batch = 8 } = {}) { this.gpu = gpu; this.pack = pack; this.cfg = pack.cfg; this.B = batch; }
  /** Uploads the weights and builds both programs. The pack's buffer is let go. */
  async load({ onProgress, gate } = {}) {
    const { gpu, pack } = this, T = pack.tensors, C = this.cfg.width, H = this.cfg.heads, bits = (n) => { const t = T[n]; return new Uint16Array(pack.buffer, pack.base + t.at, t.shape.reduce((a, b) => a * b, 1)); }, jobs = [];
    const row = (bank, n) => { const o = bank.room(C / 4); bank.fill.push(b => gpu.device.queue.writeBuffer(b.buf, o * 8, bits(n))); return o; };
    const lin = (bank, n, { bias = true } = {}) => { const t = T[n + '.weight'], [N, K] = t.shape, n8 = Math.ceil(N / 8), k4 = K / 4, wo = bank.room(n8 * k4 * 8), bo = bank.room(n8 * 2); jobs.push({ bank, t, wo, N, K }); if (bias) bank.fill.push(b => gpu.device.queue.writeBuffer(b.buf, bo * 8, bits(n + '.bias'))); return { wo, bo, N, K, n8, k4 }; };
    const conv = (bank, n) => { const [N, K, taps] = T[n + '.weight'].shape, q = bits(n + '.weight'), k4 = K * taps / 4, a = new Uint16Array(N * K * taps); for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) for (let t = 0; t < taps; t++) { const j = t * K + k; a[(i >> 3) * k4 * 32 + (j >> 2) * 32 + (i & 7) * 4 + (j & 3)] = q[(i * K + k) * taps + t]; } const wo = bank.room(a.length / 4), bo = bank.room(N / 4); bank.fill.push(b => { gpu.device.queue.writeBuffer(b.buf, wo * 8, a); gpu.device.queue.writeBuffer(b.buf, bo * 8, bits(n + '.bias')); }); return { wo, bo, N, K: K * taps, n8: N / 8, k4 }; };
    const norm = (bank, n) => [row(bank, n + '.weight'), row(bank, n + '.bias')], block = (bank, n, cross) => ({ bank, n1: norm(bank, n + '.attn_ln'), q: lin(bank, n + '.attn.query'), k: lin(bank, n + '.attn.key', { bias: false }), v: lin(bank, n + '.attn.value'), o: lin(bank, n + '.attn.out'), n3: norm(bank, n + '.mlp_ln'), up: lin(bank, n + '.mlp.0'), down: lin(bank, n + '.mlp.2'), ...(cross && { n2: norm(bank, n + '.cross_attn_ln'), cq: lin(bank, n + '.cross_attn.query'), ck: lin(bank, n + '.cross_attn.key', { bias: false }), cv: lin(bank, n + '.cross_attn.value'), co: lin(bank, n + '.cross_attn.out') }) });
    const banks = this.banks = [new Bank(gpu, 'a'), new Bank(gpu, 'b'), new Bank(gpu, 'c')], [a, b, c] = banks, half = this.cfg.layers >> 1, table = (n, len) => { const o = c.room(len * C / 4); c.fill.push(x => gpu.device.queue.writeBuffer(x.buf, o * 8, bits(n))); return o; };
    this.enc = Array.from({ length: this.cfg.layers }, (_, i) => block(i < half ? a : b, 'encoder.blocks.' + i)); this.dec = Array.from({ length: this.cfg.textLayers }, (_, i) => block(c, 'decoder.blocks.' + i, true)); this.conv1 = conv(c, 'encoder.conv1'); this.conv2 = conv(c, 'encoder.conv2'); this.endE = norm(c, 'encoder.ln_post'); this.endD = norm(c, 'decoder.ln');
    this.posE = table('encoder.positional_embedding', FRAMES / 2); this.posD = table('decoder.positional_embedding', this.cfg.context); this.words = lin(c, 'decoder.token_embedding', { bias: false }); for (const k of banks) k.make();
    // 5 bits → half floats, tensor by tensor through one transfer buffer
    const most = Math.max(...jobs.map(j => j.N * j.K / 32 * 22 + 4)), raw = gpu.buffer(most), un = new Program(gpu, a), at = []; for (const j of jobs) { const nb = j.N * j.K / 32, groups = Math.ceil(nb / 64); at.push(un.ops.length); un.op('unpack', UNPACK, { raw: u32(raw), W: u32(j.bank.buf, true) }, { groups: [Math.min(256, groups), Math.ceil(groups / 256), 1], u: [j.N, j.K / 32, nb * 4, j.wo * 2, 0, nb * 5], cost: 1 }); }
    await un.finish(); const ops = un.ops; for (let i = 0; i < jobs.length; i++) { const { t, N, K } = jobs[i]; await gate?.(); gpu.device.queue.writeBuffer(raw, 0, pack.buffer, pack.base + t.at, Math.ceil(N * K / 32 * 22 / 4) * 4); un.ops = [ops[i]]; await un.run(); onProgress?.((i + 1) / jobs.length); } un.close(); gpu.free(raw); pack.buffer = null; await this.#build(); return this;
  }

  async #build() {
    const { gpu, cfg, B } = this, C = cfg.width, C4 = C / 4, H = cfg.heads, D4 = C / H / 4, T = FRAMES / 2, X = cfg.context, [bankA, , bankC] = this.banks, d = gpu.device, big = (n) => gpu.buffer(n * 8), W = (bank) => ({ buf: bank.buf, kind: FAST });
    this.mel = big(FRAMES * BANDS / 4); this.slot = gpu.buffer(16); this.st = gpu.buffer(16); this.tok = gpu.buffer(B * X * 4); this.lp = gpu.buffer(B * X * 4); this.K = this.dec.map(() => [big(B * T * C4), big(B * T * C4), big(B * X * C4), big(B * X * C4)]); this.trace = cfg.align.length * T / 4; this.A = big(B * X * this.trace);
    { // listening
      const p = this.listen = new Program(gpu, bankC), pair = (y) => `let o = r * ${C4}u + b * 2u; ${y}[o] = V(s); ${y}[o + 1u] = V(t);`, soft = pair('y').replace('V(s)', 'V(gelu(s))').replace('V(t)', 'V(gelu(t))'), y = p.tensor(FRAMES * C4); const x = p.tensor(T * C4);
      dense(p, 'conv', { layer: this.conv1, rows: FRAMES, taps: 3, extra: GELU, bind: { x: { buf: this.mel, kind: FAST }, y: { ...y, w: true } }, at: `let t = i32(r) + i32(tap) - 1; if (t < 0 || t >= ${FRAMES}) { return NONE; } return u32(t) * ${BANDS / 4}u;`, put: soft });
      dense(p, 'conv', { layer: this.conv2, rows: T, taps: 3, extra: GELU, bind: { x: y, y: { ...x, w: true } }, at: `let t = i32(r) * 2 + i32(tap) - 1; if (t < 0 || t >= ${FRAMES}) { return NONE; } return u32(t) * ${C4}u;`, put: `let o = r * ${C4}u + b * 2u; y[o] = V(gelu(s) + vec4f(W[P.b.x + o])); y[o + 1u] = V(gelu(t) + vec4f(W[P.b.x + o + 1u]));`, u: [this.posE] }); p.drop(y);
      const n = p.tensor(T * C4), [q, k, v] = [0, 1, 2].map(() => p.tensor(T * C4)), split = `let c = b * 2u; let o = ((c / ${D4}u) * ${T}u + r) * ${D4}u + c % ${D4}u; y[o] = V(s); y[o + 1u] = V(t);`, row = `return r * ${C4}u;`, add = `let o = r * ${C4}u + b * 2u; y[o] += V(s); y[o + 1u] += V(t);`, wide = p.tensor(T * C4 * 4);
      for (const L of this.enc) {
        p.weights = L.bank; layerNorm(p, 'norm', { x, y: n, rows: T, c4: C4, w: L.n1[0], b: L.n1[1] }); for (const [l, o] of [[L.q, q], [L.k, k], [L.v, v]]) dense(p, 'attend', { layer: l, rows: T, bind: { x: n, y: { ...o, w: true } }, at: row, put: split });
        attention(p, 'attention', { q, k, v, batch: 1, heads: H, nq: T, nk: T, d4: D4, bind: { y: { ...n, w: true } }, put: `y[i * ${C4}u + h * ${D4}u + d] = V(v);` }); dense(p, 'attend', { layer: L.o, rows: T, bind: { x: n, y: { ...x, w: true } }, at: row, put: add });
        layerNorm(p, 'norm', { x, y: n, rows: T, c4: C4, w: L.n3[0], b: L.n3[1] }); dense(p, 'think', { layer: L.up, rows: T, extra: GELU, bind: { x: n, y: { ...wide, w: true } }, at: row, put: soft.replace(`${C4}u`, `${C4 * 4}u`) }); dense(p, 'think', { layer: L.down, rows: T, bind: { x: wide, y: { ...x, w: true } }, at: `return r * ${C4 * 4}u;`, put: add });
      } p.weights = bankC; layerNorm(p, 'norm', { x, y: n, rows: T, c4: C4, w: this.endE[0], b: this.endE[1] }); this.heard = n;
      this.dec.forEach((L, i) => { for (const [l, o] of [[L.ck, 0], [L.cv, 1]]) dense(p, 'remember', { layer: l, rows: T, bind: { x: n, slot: u32(this.slot), y: { buf: this.K[i][o], kind: FAST, w: true } }, at: row, put: `let c = b * 2u; let o = (((slot[0] * ${H}u + c / ${D4}u) * ${T}u) + r) * ${D4}u + c % ${D4}u; y[o] = V(s); y[o + 1u] = V(t);` }); }); await p.finish();
    }
    { // writing: one step for all windows
      const p = this.write = new Program(gpu, bankC), x = p.tensor(B * C4), n = p.tensor(B * C4), q = p.tensor(B * C4), wide = p.tensor(B * C4 * 4), st = u32(this.st), row = `return r * ${C4}u;`, pair = `let o = r * ${C4}u + b * 2u; y[o] = V(s); y[o + 1u] = V(t);`, add = pair.replaceAll('=', '+=').replace('let o +=', 'let o ='), E = this.words;
      p.op('embed', `@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { let i = g.x; if (i >= ${B * C4}u) { return; } let r = i / ${C4}u; let c = i % ${C4}u; let t = tok[r * ${X}u + st[0]]; y[i] = V(vec4f(W[${E.wo}u + (t >> 3u) * ${E.k4 * 8}u + c * 8u + (t & 7u)]) + vec4f(W[${this.posD}u + st[0] * ${C4}u + c])); }`, { W: W(bankC), tok: u32(this.tok), st, y: { ...x, w: true } }, { groups: [Math.ceil(B * C4 / 64), 1, 1], cost: B * C * 8 });
      this.dec.forEach((L, i) => {
        const [ck, cv, sk, sv] = this.K[i].map(buf => ({ buf, kind: FAST })), keep = `let c = b * 2u; let o = ((r * ${H}u + c / ${D4}u) * ${X}u + st[0]) * ${D4}u + c % ${D4}u; y[o] = V(s); y[o + 1u] = V(t);`; layerNorm(p, 'norm', { x, y: n, rows: B, c4: C4, w: L.n1[0], b: L.n1[1] });
        dense(p, 'w attend', { layer: L.q, rows: B, bind: { x: n, y: { ...q, w: true } }, at: row, put: pair }); for (const [l, o] of [[L.k, sk], [L.v, sv]]) dense(p, 'w attend', { layer: l, rows: B, bind: { x: n, st, y: { ...o, w: true } }, at: row, put: keep });
        this.#look(p, { q, k: sk, v: sv, st, y: n, nk: X, count: 'st[0] + 1u' }); dense(p, 'w attend', { layer: L.o, rows: B, bind: { x: n, y: { ...x, w: true } }, at: row, put: add });
        layerNorm(p, 'norm', { x, y: n, rows: B, c4: C4, w: L.n2[0], b: L.n2[1] }); dense(p, 'w attend', { layer: L.cq, rows: B, bind: { x: n, y: { ...q, w: true } }, at: row, put: pair }); this.#look(p, { q, k: ck, v: cv, st, y: n, nk: T, count: T + 'u', trace: cfg.align.flatMap(([l, h], s) => l === i ? [[h, s]] : []) }); dense(p, 'w attend', { layer: L.co, rows: B, bind: { x: n, y: { ...x, w: true } }, at: row, put: add });
        layerNorm(p, 'norm', { x, y: n, rows: B, c4: C4, w: L.n3[0], b: L.n3[1] }); dense(p, 'w think', { layer: L.up, rows: B, extra: GELU, bind: { x: n, y: { ...wide, w: true } }, at: row, put: `let o = r * ${C4 * 4}u + b * 2u; y[o] = V(gelu(s)); y[o + 1u] = V(gelu(t));` }); dense(p, 'w think', { layer: L.down, rows: B, bind: { x: wide, y: { ...x, w: true } }, at: `return r * ${C4 * 4}u;`, put: add });
      });
      layerNorm(p, 'norm', { x, y: n, rows: B, c4: C4, w: this.endD[0], b: this.endD[1] }); const NW = this.NW = E.n8 * 2, L = p.tensor(B * NW, 'f'); this.logits = L.buf; dense(p, 'w words', { layer: E, rows: B, bind: { x: n, y: { ...L, w: true } }, at: row, put: `let o = r * ${NW}u + b * 2u; y[o] = s; y[o + 1u] = t;` });
      const mute = new Float32Array(NW * 4); mute.fill(-1e9, cfg.end + 1); for (const t of cfg.mute) mute[t] = -1e9; this.mute = gpu.buffer(mute.byteLength); d.queue.writeBuffer(this.mute, 0, mute); const F = cfg.prompt; // the first piece of a window may be the end (nothing there), but not a bare space
      p.op('pick', `var<workgroup> Z: array<vec2f, 256>; var<workgroup> best: vec2f;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) { let b = g.x; let pos = st[0]; let o = b * ${NW}u; var m = vec2f(-1e30, 0.);
  for (var i = l; i < ${NW}u; i += 256u) { var v = L[o + i] + mute[i]; if (pos + 1u == ${F}u && i == 55u) { v.x -= 1e9; } for (var j = 0u; j < 4u; j++) { if (v[j] > m.x) { m = vec2f(v[j], f32(i * 4u + j)); } } } Z[l] = m; workgroupBarrier();
  if (l == 0u) { for (var j = 1u; j < 256u; j++) { if (Z[j].x > m.x) { m = Z[j]; } } best = m; } workgroupBarrier(); let top = best; var e = 0.;
  for (var i = l; i < ${NW}u; i += 256u) { let v = max(L[o + i] + mute[i] - top.x, vec4f(-60.)); e += dot(exp(v), vec4f(1.)); } Z[l] = vec2f(e, 0.); workgroupBarrier();
  if (l == 0u && pos + 1u < ${X}u && pos + 1u >= ${F}u) { var s = 0.; for (var j = 0u; j < 256u; j++) { s += Z[j].x; } let i = b * ${X}u + pos; if (pos >= ${F}u && tok[i] == ${cfg.end}u) { tok[i + 1u] = ${cfg.end}u; lp[i + 1u] = 0.; } else { tok[i + 1u] = u32(top.y); lp[i + 1u] = -log(s); } } }`, { L, mute: { buf: this.mute, kind: 'f' }, st, tok: u32(this.tok, true), lp: { buf: this.lp, type: 'f32', w: true } }, { groups: [B, 1, 1], cost: B * NW * 20 });
      p.op('next', `@compute @workgroup_size(1) fn main() { st[0] += 1u; }`, { st: u32(this.st, true) }, { groups: [1, 1, 1], cost: 1 }); await p.finish();
    }
  }
  /** One query per window looks at `nk` remembered places. trace: [[head, slot]] raw scores to keep, they show where in the sound the word is. */
  #look(p, { q, k, v, st, y, nk, count, trace = [] }) {
    const { cfg, B } = this, H = cfg.heads, C4 = cfg.width / 4, D4 = C4 / H, KB = Math.ceil(nk / 4), X = cfg.context, A = { buf: this.A, kind: FAST, w: true };
    p.op('look', `var<workgroup> S: array<vec4f, ${KB}>; var<workgroup> Z: array<f32, 64>; var<workgroup> R: array<vec4f, 64>; var<workgroup> one: f32;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) { let h = g.x; let b = g.y; let n = ${count}; let qi = b * ${C4}u + h * ${D4}u; let ki = (b * ${H}u + h) * ${nk * D4}u; var m = -1e30;
  ${trace.length ? `var slot = 99u; ${trace.map(([h, s]) => `if (h == ${h}u) { slot = ${s}u; }`).join(' ')} let ai = ((b * ${X}u + st[0]) * ${cfg.align.length}u + slot) * ${KB}u;` : ''}
  for (var j = l; j * 4u < n; j += 64u) { var s = vec4f(); let o = ki + j * ${4 * D4}u; for (var d = 0u; d < ${D4}u; d++) { s += vec4f(q[qi + d] * M4(k[o + d], k[o + ${D4}u + d], k[o + ${2 * D4}u + d], k[o + ${3 * D4}u + d])); } s *= ${1 / Math.sqrt(D4 * 4)}; ${trace.length ? 'if (slot < 99u) { A[ai + j] = V(s); }' : ''} s = select(vec4f(-1e30), s, vec4u(0u, 1u, 2u, 3u) + j * 4u < vec4u(n)); S[j] = s; m = max(m, max(max(s.x, s.y), max(s.z, s.w))); }
  Z[l] = m; workgroupBarrier(); if (l == 0u) { for (var j = 1u; j < 64u; j++) { m = max(m, Z[j]); } one = m; } workgroupBarrier(); let top = one; var e = 0.; workgroupBarrier();
  for (var j = l; j * 4u < n; j += 64u) { let a = exp(S[j] - top); S[j] = a; e += dot(a, vec4f(1.)); } Z[l] = e; workgroupBarrier(); if (l == 0u) { for (var j = 1u; j < 64u; j++) { e += Z[j]; } one = 1. / e; } workgroupBarrier();
  let d = l % ${D4}u; var s = vec4f(); for (var j = l / ${D4}u; j * 4u < n; j += ${64 / D4}u) { let o = ki + j * ${4 * D4}u + d; let a = S[j]; s += vec4f(v[o]) * a.x + vec4f(v[o + ${D4}u]) * a.y + vec4f(v[o + ${2 * D4}u]) * a.z + vec4f(v[o + ${3 * D4}u]) * a.w; } R[l] = s; workgroupBarrier();
  if (l < ${D4}u) { var s = vec4f(); for (var j = l; j < 64u; j += ${D4}u) { s += R[j]; } y[qi + l] = V(s * one); } }`, { q, k, v, st, y: { ...y, w: true }, ...(trace.length && { A }) }, { groups: [H, B, 1], cost: B * H * nk * D4 * 4 * 2.6 });
  }

  /** @param {Float32Array[]} mels one per window, at most `batch`  @returns {Promise<{tokens:number[], logp:number[], silence:number, frames: Float16Array}[]|null>} null when stopped. frames = raw scores [step][head][frame] */
  async hear(mels, { lang = null, run = {}, lengths, onStep } = {}) {
    const { gpu, cfg, B } = this, X = cfg.context, q = gpu.device.queue, n = mels.length, F = cfg.prompt, stop = run.stop; for (let i = 0; i < n; i++) { q.writeBuffer(this.mel, 0, new Float16Array(mels[i])); q.writeBuffer(this.slot, 0, new Uint32Array([i])); if (!await this.listen.run(run)) return null; onStep?.((i + 1) / n * .8); }
    const tok = new Uint32Array(B * X).fill(cfg.end); for (let b = 0; b < n; b++) tok.set([cfg.start, cfg.langs.en, cfg.transcribe, cfg.plain], b * X); q.writeBuffer(this.tok, 0, tok); q.writeBuffer(this.st, 0, new Uint32Array(4)); if (!await this.write.run(run)) return null;
    const first = new Float32Array(await this.#read(this.logits, 0, B * this.NW * 16)), silence = [], vote = {}; for (let b = 0; b < n; b++) { const L = first.subarray(b * this.NW * 4, b * this.NW * 4 + cfg.words); let m = -1e9, s = 0; for (const v of L) if (v > m) m = v; for (const v of L) s += Math.exp(v - m); silence.push(Math.exp(L[cfg.silence] - m) / s); let t = 0; for (const k in cfg.langs) t += Math.exp(L[cfg.langs[k]] - m); for (const k in cfg.langs) vote[k] = (vote[k] || 0) + Math.log(1e-6 + Math.exp(L[cfg.langs[k]] - m) / t) * (1 - silence[b]); }
    const guess = Object.keys(vote).reduce((a, b) => vote[b] > vote[a] ? b : a); this.lang = lang && cfg.langs[lang] ? lang : guess; for (let b = 0; b < n; b++) q.writeBuffer(this.tok, (b * X + 1) * 4, new Uint32Array([cfg.langs[this.lang]]));
    const most = Math.min(X - 1, F + Math.ceil(Math.max(...lengths) * 11) + 24); let pos = 1, got = null; while (pos < most) { const to = Math.min(most, pos + (pos === 1 ? F + 7 : 8)); for (; pos < to; pos++) if (!await this.write.run(run)) return null; got = new Uint32Array(await this.#read(this.tok, 0, B * X * 4)); let open = 0; for (let b = 0; b < n; b++) { const r = got.subarray(b * X, b * X + pos + 1); if (r.indexOf(cfg.end, F) >= 0) continue; if (looping(r.subarray(F))) { q.writeBuffer(this.tok, (b * X + pos) * 4, new Uint32Array([cfg.end])); continue; } open++; } onStep?.(.8 + .2 * pos / most); if (!open) break; if (stop?.()) return null; }
    got = new Uint32Array(await this.#read(this.tok, 0, B * X * 4)); const lp = new Float32Array(await this.#read(this.lp, 0, B * X * 4)), out = []; for (let b = 0; b < n; b++) { const r = got.subarray(b * X, (b + 1) * X); let e = r.indexOf(cfg.end, F); if (e < 0) e = pos; const rows = e - F + 1, a = this.trace * 8; out.push({ tokens: [...r.subarray(F, e)], logp: [...lp.subarray(b * X + F, b * X + e + 1)], silence: silence[b], frames: rows > 1 ? new Float16Array(await this.#read(this.A, (b * X + F - 1) * a, rows * a)) : null }); } return out;
  }
  async #read(buf, from, size) { const d = this.gpu.device, r = d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder(); e.copyBufferToBuffer(buf, from, r, 0, size); d.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); const o = r.getMappedRange().slice(0); r.destroy(); return o; }
}
/** The net sometimes gets stuck and writes the same few pieces for ever. */
export function looping(t) { const n = t.length; for (let p = 1; p <= 18; p++) { let k = 0; while (k + p < n && t[n - 1 - k] === t[n - 1 - k - p]) k++; if (k + p >= Math.max(24, p * 5)) return p; } return 0; }
