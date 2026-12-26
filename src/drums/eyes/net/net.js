import { relaxed, simd } from './kernel.wasm.js';
/**
 * A tiny neural network runner for the drum camera: one WASM SIMD module (kernel.c), one thread, no dependencies. The same code runs in the page's worker and in Node,
 * so the training videos see exactly the tracker the player gets. Networks come from test/drums-eyes/export.py: 'EYE1', header length, JSON header, weights (int8 or int16, one step per output channel).
 */
const bytesOf = (b64) => Uint8Array.fromBase64 ? Uint8Array.fromBase64(b64) : Uint8Array.from(atob(b64), c => c.charCodeAt(0));
export { bytesOf };
export class Kernel {
  /** force: 'simd' | 'relaxed' for tests. */
  static async create(force) {
    const memory = new WebAssembly.Memory({ initial: 64, maximum: 4096 }); let mod, kind = force || 'relaxed';
    try { mod = await WebAssembly.compile(bytesOf(kind === 'relaxed' ? relaxed : simd)); } catch (e) { if (force) throw e; kind = 'simd'; mod = await WebAssembly.compile(bytesOf(simd)); }
    return new Kernel(await WebAssembly.instantiate(mod, { env: { memory } }), memory, kind);
  }
  constructor(inst, memory, kind) { this.x = inst.exports; this.memory = memory; this.kind = kind; this.top = this.x.__heap_base.value + 63 & ~63; this.ptr = this.alloc(49 * 260 * 4); this.zero = this.alloc(4096 * 4); this.f32 = new Float32Array(memory.buffer); this.f32.fill(0, this.zero >> 2, (this.zero >> 2) + 4096); }
  /** Permanent memory, 64-byte aligned. Views made before a call may be stale after it: use f(ptr, n). */
  alloc(bytes) { const p = this.top; this.top = p + bytes + 63 & ~63; const need = this.top - this.memory.buffer.byteLength; if (need > 0) { this.memory.grow(Math.ceil(need / 65536) + 16); } return p; }
  f(p, n) { return new Float32Array(this.memory.buffer, p, n); }
  u8(p, n) { return new Uint8Array(this.memory.buffer, p, n); }
}
export class Net {
  /** @param {Kernel} k @param {Uint8Array} file */
  constructor(k, file) {
    this.k = k; const dv = new DataView(file.buffer, file.byteOffset, file.byteLength); if (dv.getUint32(0, true) !== 0x31455945) throw new Error('not an eyes network');
    const n = dv.getUint32(4, true), h = this.header = JSON.parse(new TextDecoder().decode(file.subarray(8, 8 + n))), base = 8 + n, x = k.x;
    // weights: copy to a scratch area, unpack into float panels, scratch is reused by the tensors afterwards
    const pan = (o) => (o.co + 7 & ~7) * (1 + o.ci * o.n) * 4; let total = 0; for (const o of h.ops) if (o.w !== undefined) o.W = total, total += (o.dw ? o.co * (1 + o.n) * 4 : pan(o)) + 63 & ~63;
    const W = k.alloc(total); for (const o of h.ops) if (o.w !== undefined) o.W += W;
    // tensor memory: first fit over lifetimes
    const last = h.shapes.map(() => -1); h.ops.forEach((o, i) => { for (const t of o.i) last[t] = i; last[o.o] = Math.max(last[o.o], i); }); for (const t of h.out) last[t] = 1e9;
    const size = h.shapes.map(s => (s[0] * s[1] * s[2] * 4 + 127) & ~63), at = [], live = []; let peak = 0;
    const place = (t) => { let p = 0; for (const u of live.filter(u => u !== t).sort((a, b) => at[a] - at[b])) { if (at[u] - p >= size[t]) break; p = Math.max(p, at[u] + size[u]); } at[t] = p; live.push(t); peak = Math.max(peak, p + size[t]); };
    place(0); h.ops.forEach((o, i) => { if (at[o.o] === undefined) place(o.o); for (let j = live.length; j--;) if (last[live[j]] <= i) live.splice(j, 1); });
    let scratch = 65536; for (const o of h.ops) if (o.op === 'max5') scratch = Math.max(scratch, size[o.o]); const biggest = Math.max(0, ...h.ops.filter(o => o.w !== undefined).map(o => o.co * o.n * o.ci * 2 + o.co * 8 + 64));
    const arena = k.arena?.size >= peak ? k.arena : (k.arena = { size: peak, p: k.alloc(peak) }); this.scratch = k.scratchSize >= Math.max(scratch, biggest) ? k.scratchP : (k.scratchSize = Math.max(scratch, biggest), k.scratchP = k.alloc(k.scratchSize));
    this.t = at.map(a => a + arena.p); const S = this.scratch;
    for (const o of h.ops) if (o.w !== undefined) {
      const nw = o.co * o.n * o.ci, by = o.i16 ? 2 : 1, q = S + o.co * 8 + 63 & ~63; k.u8(q, nw * by).set(file.subarray(base + o.w, base + o.w + nw * by)); k.u8(S, o.co * 4).set(file.subarray(base + o.st, base + o.st + o.co * 4));
      if (o.b !== undefined) k.u8(S + o.co * 4, o.co * 4).set(file.subarray(base + o.b, base + o.b + o.co * 4)); else k.f(S + o.co * 4, o.co).fill(0);
      if (o.dw) { const s = new (o.i16 ? Int16Array : Int8Array)(k.memory.buffer, q, nw), st = k.f(S, o.co), b = k.f(S + o.co * 4, o.co), d = k.f(o.W, o.co * (1 + o.n)); for (let c = 0; c < o.co; c++) { d[c] = b[c]; for (let t = 0; t < o.n; t++) d[(t + 1) * o.co + c] = s[c * o.n + t] * st[c]; } } else x[o.i16 ? 'unpack16' : 'unpack'](q, S, S + o.co * 4, o.W, o.co, o.ci * o.n);
    }
    for (const o of h.ops) if (o.v) { o.V = k.alloc(o.v.length * 4); k.f(o.V, o.v.length).set(o.v); }
    this.input = this.t[0]; this.shape = h.shapes[0];
  }
  run() {
    const { x, ptr, zero } = this.k, { ops, shapes } = this.header, T = this.t, S = this.scratch;
    for (const o of ops) {
      const a = T[o.i[0]], s = shapes[o.i[0]], z = T[o.o], n = s[0] * s[1];
      switch (o.op) {
        case 'conv': (o.dw ? x.dwconv(a, z, o.W, s[0], s[1], s[2], o.k, o.s, o.k >> 1, o.a, ptr, zero) : x.conv(a, z, o.W, s[0], s[1], s[2], o.co, o.k, o.s, o.k >> 1, o.a, ptr, zero)); break;
        case 'add': x.add(a, T[o.i[1]], z, n * s[2]); break;
        case 'cat': { let at = 0; const C = shapes[o.o][2]; for (const t of o.i) { const c = shapes[t][2]; x.put(T[t], c, z, at, C, n); at += c; } break; }
        case 'attn': x.attn(a, o.W, n, s[2], S, ptr, zero); break;
        case 'max5': x.max5(a, z, s[0], s[1], s[2], S); break;
        case 'up': x.up2(a, z, s[0], s[1], s[2]); break;
        case 'turn': x.transpose(a, z, n, s[2]); break;
        case 'norm': if (z !== a) x.put(a, s[2], z, 0, s[2], n); x.scalenorm(z, n, s[2], o.g); break;
        case 'gate': x.gate(a, o.V, z, n, o.d, o.q, S); break;
        case 'scaleadd': x.scaleadd(a, o.V, T[o.i[1]], n, s[2]); break;
      }
    }
  }
  output(i) { const t = this.header.out[i], s = this.header.shapes[t]; return this.k.f(this.t[t], s[0] * s[1] * s[2]); }
}
