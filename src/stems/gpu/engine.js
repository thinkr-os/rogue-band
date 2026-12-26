/**
 * A small WebGPU runner for neural nets of a fixed shape. A Program is a list of dispatches, recorded once and run for every chunk of a song.
 * Why not a general runtime: the player is browsing menus on the same GPU. Here every dispatch has a known cost, big ones are cut in slices,
 * and run() hands them over in batches of a few milliseconds and waits, so the menus' frames always fit in between.
 * All tensors are channel-last, in vec4s of half floats (or floats where the GPU has no half floats).
 */
export const UNIT = 16 << 20; // cost is counted in multiply-adds; reading or writing a byte counts as 8 of them
const now = (x) => typeof x === 'function' ? x() : x;
const PIECE = 2 << 20, SLOT = 256, up = (x, m) => Math.ceil(x / m) * m;
export const half = (n) => new Float16Array(n);

export class Gpu {
  static async open({ need = {} } = {}) {
    const adapter = await globalThis.navigator?.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!adapter) return null; const L = adapter.limits;
    if (adapter.info?.isFallbackAdapter || L.maxComputeWorkgroupStorageSize < (need.workgroupBytes || 32768)) return null; // a software GPU would be slower than WASM
    const f16 = adapter.features.has('shader-f16'), limits = { maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize, maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 2 ** 30), maxBufferSize: Math.min(L.maxBufferSize, 2 ** 30), maxComputeInvocationsPerWorkgroup: 256, maxComputeWorkgroupSizeX: 256 };
    const device = await adapter.requestDevice({ requiredFeatures: f16 ? ['shader-f16'] : [], requiredLimits: limits, label: 'stems' }); return new Gpu(device, f16);
  }
  constructor(device, f16) { this.device = device; this.f16 = f16; this.word = f16 ? 2 : 4; this.pipes = new Map(); this.layouts = new Map(); this.bytes = 0; this.peak = 0; this.rate = 1.2e9; /* multiply-adds per ms, learned while running */ this.lost = null; this.compiling = 0; this.line = []; device.lost.then(i => { this.lost = i; }); }
  buffer(size, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC) { size = up(Math.max(16, size), 16); this.bytes += size; this.peak = Math.max(this.peak, this.bytes); return this.device.createBuffer({ size, usage }); }
  free(b) { this.bytes -= b.size; b.destroy(); }
  /** Compiling a net's shaders all at once would take every core of the PC, and the menus stutter. So a few at a time. */
  async #turn(job) { if (this.compiling >= Gpu.parallel) await new Promise(r => this.line.push(r)); this.compiling++; try { return await job(); } finally { this.compiling--; this.line.shift()?.(); } }
  /** Same text, same pipeline. */
  pipeline(code, kinds) {
    const key = kinds + code; let p = this.pipes.get(key); if (p) return p; const d = this.device; let layout = this.layouts.get(kinds);
    if (!layout) { const g = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 64 } }, ...[...kinds].map((k, i) => ({ binding: i + 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: k === 'r' ? 'read-only-storage' : 'storage' } }))] }); this.layouts.set(kinds, layout = { g, p: d.createPipelineLayout({ bindGroupLayouts: [g] }) }); }
    const made = p = { layout }; p.ready = this.#turn(async () => {
      const module = d.createShaderModule({ code }); try { made.pipe = await d.createComputePipelineAsync({ layout: layout.p, compute: { module, entryPoint: 'main' } }); }
      catch (e) { const { messages } = await module.getCompilationInfo(); throw new Error(`shader: ${messages.map(m => `${m.lineNum}:${m.linePos} ${m.message}`).join('; ') || e.message}\n${code.split('\n').map((l, i) => `${i + 1} ${l}`).join('\n')}`); }
    }); p.ready.catch(() => { }); this.pipes.set(key, p); return p;
  }
  close() { this.device.destroy(); }
  static parallel = 3;
}

/** Weights of all layers in one buffer, laid out the way the dense kernel reads them. */
export class Weights {
  constructor(gpu) { this.gpu = gpu; this.parts = []; this.at = 0; }
  /** @param {Float16Array} a length a multiple of 4  @returns {number} offset in vec4s */
  add(a) { const o = this.at; this.parts.push(a); this.at += a.length / 4; return o; }
  /** Dense layer y = W x + b. get(n, k) and bias(n) read the model's numbers; both are padded with zeros to N8 x K4. */
  dense(N, K, get, bias) {
    const nb = Math.ceil(N / 8), k4 = Math.ceil(K / 4), w = half(nb * k4 * 32), b = half(nb * 8); for (let n = 0; n < N; n++) { const o = (n >> 3) * k4 * 32 + (n & 7) * 4; for (let k = 0; k < K; k++) w[o + (k >> 2) * 32 + (k & 3)] = get(n, k); if (bias) b[n] = bias(n); }
    return { wo: this.add(w), bo: this.add(b), N, K, n8: nb, k4 };
  }
  /** In pieces of 2 MB, each waited for: one copy of 90 MB would hold up every other page's drawing. */
  async upload() {
    const { gpu } = this, d = gpu.device, b = this.buf = gpu.buffer(this.at * 4 * gpu.word), Words = gpu.f16 ? Uint16Array : Float32Array, piece = new Words(PIECE / gpu.word); let at = 0, n = 0;
    const flush = async () => { d.queue.writeBuffer(b, at, piece, 0, n); at += n * gpu.word; n = 0; await d.queue.onSubmittedWorkDone(); if (gpu.lost) throw Object.assign(new Error('The graphics device was lost.'), { name: 'DeviceLost' }); };
    for (const p of this.parts) { const v = gpu.f16 ? new Uint16Array(p.buffer, p.byteOffset, p.length) : p; for (let i = 0; i < v.length;) { const m = Math.min(v.length - i, piece.length - n); piece.set(v.subarray(i, i + m), n); i += m; n += m; if (n === piece.length) await flush(); } }
    if (n) await flush(); this.parts.length = 0;
  }
}

export class Program {
  constructor(gpu, weights) { this.gpu = gpu; this.weights = weights; this.ops = []; this.pool = []; this.own = []; this.params = []; }
  /** Scratch tensor of n vec4s. kind 'h' = half floats, 'f' = floats. */
  tensor(n, kind = 'h') { const size = up(n * (kind === 'h' ? 4 * this.gpu.word : 16), 256); let best = -1; this.pool.forEach((t, i) => { if (t.size >= size && t.size < size * 1.6 && (best < 0 || t.size < this.pool[best].size)) best = i; }); if (best >= 0) { const [t] = this.pool.splice(best, 1); return { ...t, n, kind }; } const buf = this.gpu.buffer(size); this.own.push(buf); return { buf, size, n, kind }; }
  /** Hand a tensor back; the next one may reuse its memory, because dispatches always run in recorded order. */
  drop(...ts) { for (const t of ts) if (t) this.pool.push({ buf: t.buf, size: t.size }); }
  /**
   * @param {string} code WGSL with fn main and the names in `bind` as storage arrays
   * @param {Object<string, {buf, kind, w?:boolean, type?:string}>} bind   w: written to
   * @param {{groups: [number, number, number], u?: number[], cost: number, slice?: {axis:number, field:number, per:number}}} o   u = the 16 words of P. slice: how to cut a large dispatch: groups[axis] in pieces, each told its first group in u[field]
   */
  op(name, code, bind, { groups, u = [], cost, slice }) {
    const names = Object.keys(bind), F = this.gpu.f16 ? 'f16' : 'f32', kinds = names.map(n => bind[n].w ? 'w' : 'r').join('');
    const head = `${this.gpu.f16 ? 'enable f16;\n' : ''}alias F = ${F}; alias V = vec4<${F}>; alias M4 = mat4x4<${F}>;\nstruct Params { a: vec4u, b: vec4u, c: vec4u, d: vec4u }\n@group(0) @binding(0) var<uniform> P: Params;\n` + names.map((n, i) => `@group(0) @binding(${i + 1}) var<storage, ${bind[n].w ? 'read_write' : 'read'}> ${n}: array<${bind[n].type || (bind[n].kind === 'f' ? 'vec4f' : 'V')}>;`).join('\n') + '\n';
    const p = this.gpu.pipeline(head + code, kinds), bg = () => this.gpu.device.createBindGroup({ layout: p.layout.g, entries: [{ binding: 0, resource: { buffer: this.ubuf, size: 64 } }, ...names.map((n, i) => ({ binding: i + 1, resource: { buffer: bind[n].buf } }))] }); let group = null; const lazy = () => group ??= bg();
    const most = 2.5e9, pieces = slice ? Math.max(1, Math.min(groups[slice.axis], Math.ceil(cost / most))) : 1, all = groups[slice?.axis ?? 0];
    for (let i = 0; i < pieces; i++) { const from = Math.floor(all * i / pieces), to = Math.floor(all * (i + 1) / pieces), g = [...groups], w = [...u]; while (w.length < 16) w.push(0); if (slice) { g[slice.axis] = to - from; w[slice.field] = from; } this.params.push(w); this.ops.push({ name, p, bg: lazy, slot: (this.params.length - 1) * SLOT, g, cost: cost / pieces }); }
  }
  async finish() {
    const d = this.gpu.device; this.ubuf = this.gpu.buffer(this.params.length * SLOT, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST); this.own.push(this.ubuf); const u = new Uint32Array(this.params.length * SLOT / 4); this.params.forEach((w, i) => u.set(w, i * SLOT / 4)); d.queue.writeBuffer(this.ubuf, 0, u);
    await Promise.all([...new Set(this.ops.map(o => o.p))].map(p => p.ready)); this.cost = this.ops.reduce((s, o) => s + o.cost, 0); this.pool.length = 0; return this;
  }
  /** Changes the parameters of an op between runs. */
  set(index, u) { this.gpu.device.queue.writeBuffer(this.ubuf, index * SLOT, new Uint32Array(u)); }
  /**
   * Runs everything. batchMs: how long the GPU may be busy at a stretch. idle: rest between batches, as a share of the batch. stop() is asked before every batch.
   * gate(): awaited before every batch, so the owner can hold everything for a while. Called again each time: batchMs and idle may be functions too.
   * extra(encoder): copies to add at the very end. @returns {Promise<boolean>} false when stopped
   */
  async run({ batchMs = 12, idle = 0, stop, gate, extra } = {}) {
    const { gpu } = this, d = gpu.device, q = d.queue, n = this.ops.length; let i = 0; const flying = [];
    while (i < n) {
      await gate?.(); if (stop?.()) return false; if (gpu.lost) throw Object.assign(new Error('The graphics device was lost.'), { name: 'DeviceLost' }); const enc = d.createCommandEncoder(), pass = enc.beginComputePass(); let c = 0; const room = gpu.rate * now(batchMs), rest = now(idle); let last = null;
      while (i < n && (c === 0 || c + this.ops[i].cost <= room)) { const o = this.ops[i++]; if (last !== o.p) { pass.setPipeline(o.p.pipe); last = o.p; } pass.setBindGroup(0, o.bg(), [o.slot]); pass.dispatchWorkgroups(...o.g); c += o.cost; }
      pass.end(); if (i >= n) extra?.(enc); const t = performance.now(); q.submit([enc.finish()]); const alone = flying.length === 0;
      const done = q.onSubmittedWorkDone().then(() => { const ms = performance.now() - t; if (alone && c > 2e8) { const r = c / Math.max(.3, ms); gpu.rate = Math.min(6e9, Math.max(1e8, gpu.rate * .85 + r * .15)); } return ms; }); flying.push(done);
      if (rest > 0) { while (flying.length > 1) await flying.shift(); const ms = await flying.shift(); await new Promise(r => setTimeout(r, Math.min(30, ms * rest))); } else if (flying.length > 1) await flying.shift(); // one batch waits behind the running one, never more
    }
    await Promise.all(flying); return !stop?.();
  }
  /** Milliseconds per kind of op, for tuning: one submit per op. */
  async profile() { const q = this.gpu.device.queue, by = {}; for (const o of this.ops) { const enc = this.gpu.device.createCommandEncoder(), pass = enc.beginComputePass(); pass.setPipeline(o.p.pipe); pass.setBindGroup(0, o.bg(), [o.slot]); pass.dispatchWorkgroups(...o.g); pass.end(); const t = performance.now(); q.submit([enc.finish()]); await q.onSubmittedWorkDone(); const b = by[o.name] ??= { n: 0, ms: 0, cost: 0 }; b.n++; b.ms += performance.now() - t; b.cost += o.cost; } for (const k in by) by[k] = { n: by[k].n, ms: +by[k].ms.toFixed(1), gmacPerMs: +(by[k].cost / by[k].ms / 1e9).toFixed(2) }; return by; }
  close() { for (const b of this.own) this.gpu.free(b); this.own.length = 0; }
}
