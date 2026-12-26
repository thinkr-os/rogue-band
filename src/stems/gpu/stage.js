import { Program } from './engine.js';
import { HT, sincTable } from '../resample.js';
/**
 * Runs one net over a whole song: cuts it into overlapping chunks, brings them to 44.1 kHz, cross-fades the answers and brings them back to 48 kHz,
 * all on the GPU. Chunks start on multiples of 147 samples, which are multiples of 160 at 48 kHz, so everything stays on the same sample grid:
 * what comes out for sample n belongs to sample n.
 */
const H = 72, HU = 40; // samples of finished sound kept in front of a chunk (44.1 kHz), and how far the output runs behind it (48 kHz), so the filter always has both sides
export class Stage {
  /** net: Roformer | HTDemucs. want: which outputs of the net to deliver, in order. fade: length of the cross-fade, edge: samples thrown away at each end of a chunk (its worst part) */
  constructor(net, { want, overlap, edge = 0 }) {
    const C = net.cfg.chunk; this.net = net; this.gpu = net.gpu; this.want = want; this.C = C; this.overlap = Math.ceil(overlap / 147) * 147; this.step = C - this.overlap; this.edge = edge; this.S48 = this.step / 147 * 160; this.C48 = C / 147 * 160;
    if (C % 147 || this.step % 147) throw new Error('chunks must be multiples of 147');
  }
  async build() {
    const { gpu, net, C, step, want } = this, d = gpu.device, p = this.program = new Program(gpu, net.weights), A = H + C, n = want.length, make = (a) => { const b = gpu.buffer(a.byteLength); d.queue.writeBuffer(b, 0, a); return b; };
    const down = sincTable(false), up = sincTable(true); this.own = [this.inBuf = gpu.buffer((this.C48 + 2 * HT) * 8), this.sig = gpu.buffer(C * 8), this.acc = gpu.buffer(A * n * 8), this.out = gpu.buffer(this.S48 * n * 8), make(down.T), make(up.T)]; const [, , , , dt, ut] = this.own;
    const tmp = p.tensor(Math.ceil(A * n / 2), 'f'), keep = A - step, v2 = 'vec2f', grid = (len) => [256, Math.ceil(len / 65536), 1], main = (len, body) => `@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32) { let g = (w.y * 256u + w.x) * 256u + l; if (g >= ${len}u) { return; } ${body} }`;
    // the previous chunks move left by one step; the new one fades in on top
    p.op('move', main(keep * n, `let k = g / ${keep}u; let i = g % ${keep}u; t[g] = a[k * ${A}u + i + ${step}u];`), { a: { buf: this.acc, type: v2 }, t: { ...tmp, type: v2, w: true } }, { groups: grid(keep * n), cost: keep * n * 40 });
    p.op('move', main(A * n, `let k = g / ${A}u; let i = g % ${A}u; if (i < ${keep}u) { a[g] = t[k * ${keep}u + i]; } else { a[g] = vec2f(); }`), { t: { ...tmp, type: v2 }, a: { buf: this.acc, type: v2, w: true } }, { groups: grid(A * n), cost: A * n * 40 }); p.drop(tmp);
    this.first = p.ops.length; const lvl = 'bitcast<f32>(P.a.x)';
    p.op('to 44.1', main(C, `let u = g * 160u; let k = u / 147u; let o = (u % 147u) * ${2 * HT}u; var s = vec2f(); for (var j = 0u; j < ${2 * HT}u; j++) { s += m[k + j + 1u] * f[o + j]; } y[g] = s * ${lvl};`), { m: { buf: this.inBuf, type: v2 }, f: { buf: dt, type: 'f32' }, y: { buf: this.sig, type: v2, w: true } }, { groups: grid(C), cost: C * 2 * HT * 4 });
    const O = this.overlap, E = this.edge, F = O - 2 * E;
    net.record(p, { buf: this.sig }, (s) => { const k = want.indexOf(s); if (k < 0) return null; return { out: { buf: this.acc }, bind: {}, u: [0, 0, 0, 0], mix: `var q = 1.; let z = f32(i); if (i < ${O}u && P.a.y == 0u) { q = clamp((z - ${E}. + .5) / ${F}., 0., 1.); } if (i >= ${step}u) { q *= 1. - clamp((z - ${step}. - ${E}. + .5) / ${F}., 0., 1.); } out[${H + k * A}u + i] += v * q * ${lvl};` }; });
    p.op('to 48', main(this.S48 * n, `let k = g / ${this.S48}u; let m = (g % ${this.S48}u + ${160 - HU}u) * 147u; let c = m / 160u; let o = (m % 160u) * ${2 * HT}u; var s = vec2f(); for (var j = 0u; j < ${2 * HT}u; j++) { s += a[k * ${A}u + c + j - ${147 + HT - 1 - H}u] * f[o + j]; } y[g] = s;`), { a: { buf: this.acc, type: v2 }, f: { buf: ut, type: 'f32' }, y: { buf: this.out, type: v2, w: true } }, { groups: grid(this.S48 * n), cost: this.S48 * n * 2 * HT * 4 });
    await p.finish(); this.overlaps = p.ops.map((o, i) => o.name === 'overlap' ? i : -1).filter(i => i >= 0); return this;
  }
  /** Chunks needed for n samples at 48 kHz. */
  count(n) { return Math.ceil((n + HU) / this.S48); }
  /**
   * mix: [left, right] at 48 kHz; level: its standard deviation (nets that want a normalised input get mix / level). take(k, at, planar) receives finished sound:
   * for output k, 48 kHz sample `at` on, one Float32Array of interleaved stereo, valid only during the call.
   */
  async run(mix, { level = 1, take, onChunk, ...pace }) {
    const { gpu, S48, want } = this, d = gpu.device, q = d.queue, n = mix[0].length, total = this.count(n), size = S48 * want.length * 8, input = new Float32Array((this.C48 + 2 * HT) * 2), zero = d.createCommandEncoder(); zero.clearBuffer(this.acc); q.submit([zero.finish()]);
    const spare = [], open = [], stage = () => spare.pop() || d.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), f = new Float32Array(2), u = new Uint32Array(f.buffer);
    const word = (x) => { f[0] = x; return u[0]; }; this.program.set(this.first, [word(1 / level)]); let last = null;
    try {
      for (let c = 0; c < total; c++) {
        const b0 = c * S48 - HT, L = mix[0], R = mix[1] || mix[0]; for (let i = 0, m = input.length / 2; i < m; i++) { const j = b0 + i; if (j >= 0 && j < n) { input[2 * i] = L[j]; input[2 * i + 1] = R[j]; } else input[2 * i] = input[2 * i + 1] = 0; }
        q.writeBuffer(this.inBuf, 0, input); for (const i of this.overlaps) this.program.set(i, [word(level), c === 0 ? 1 : 0]);
        const s = stage(); if (!await this.program.run({ ...pace, extra: (enc) => enc.copyBufferToBuffer(this.out, 0, s, 0, size) })) { s.destroy(); return false; }
        const job = s.mapAsync(GPUMapMode.READ).then(() => { const r = new Float32Array(s.getMappedRange()); for (let k = 0; k < want.length; k++) take(want[k], c * S48 - HU, r.subarray(k * S48 * 2, (k + 1) * S48 * 2)); s.unmap(); spare.push(s); }); open.push(job); last = job; if (open.length > 1) await open.shift(); onChunk?.((c + 1) / total);
      }
      await last; return true;
    } finally { await Promise.allSettled(open); for (const s of spare) s.destroy(); }
  }
  close() { this.program.close(); for (const b of this.own) this.gpu.free(b); }
}
