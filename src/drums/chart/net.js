/**
 * Runs the drum network of tools/drums/charts/model.py: two small convolutions over the picture, then depthwise + pointwise blocks over time.
 * It is a stream: push any number of frames, results come out `lag` frames later, the same numbers whether a song arrives at once or piece by piece.
 * The four inner loops exist twice: as a 1 kB SIMD WebAssembly module (assembled by tools/drums/charts/wasm.mjs, no compiler involved) and in plain JS for anything without SIMD.
 */
const KERNEL = 'AGFzbQEAAAABJARgCH9/f39/f39/AGAHf39/f39/fwBgAn9/AGAGf39/f39/AAIIAQFlAW0CAAEDBQQAAQIDBxkEA21tYQAAAmR3AAEEcmVsdQACA2FkZAADCvEHBJYEAgd/BXsCQANAIAggAUhFDQEgBCELQQAhCSAAIANBAnRqIQ4CQANAIAlBEGogBUxFDQEgBiAJQQJ0aiEMIAz9AAIAIQ8gDP0AAhAhECAM/QACICERIAz9AAIwIRIgACENAkADQCANIA5IRQ0BIA39CQIAIRMgDyATIAv9AAIA/eYB/eQBIQ8gECATIAv9AAIQ/eYB/eQBIRAgESATIAv9AAIg/eYB/eQBIREgEiATIAv9AAIw/eYB/eQBIRIgC0HAAGohCyANQQRqIQ0MAAsLIAwgD/0LAgAgDCAQ/QsCECAMIBH9CwIgIAwgEv0LAjAgCUEQaiEJDAALCwJAA0AgCUEIaiAFTEUNASAGIAlBAnRqIQwgDP0AAgAhDyAM/QACECEQIAAhDQJAA0AgDSAOSEUNASAN/QkCACETIA8gEyAL/QACAP3mAf3kASEPIBAgEyAL/QACEP3mAf3kASEQIAtBIGohCyANQQRqIQ0MAAsLIAwgD/0LAgAgDCAQ/QsCECAJQQhqIQkMAAsLAkADQCAJQQRqIAVMRQ0BIAYgCUECdGohDCAM/QACACEPIAAhDQJAA0AgDSAOSEUNASAN/QkCACETIA8gEyAL/QACAP3mAf3kASEPIAtBEGohCyANQQRqIQ0MAAsLIAwgD/0LAgAgCUEEaiEJDAALCyAAIAJqIQAgBiAHaiEGIAhBAWohCAwACwsLrwICBX8BeyADQQJ0IQsCQANAIAcgBUhFDQFBACEIAkADQCAIIAtIRQ0BIAAgCGohCSACIAhqIQogCiALQQVsav0AAgAhDCAMIAn9AAIAIAr9AAIA/eYB/eQBIQwgCSABaiEJIAogC2ohCiAMIAn9AAIAIAr9AAIA/eYB/eQBIQwgCSABaiEJIAogC2ohCiAMIAn9AAIAIAr9AAIA/eYB/eQBIQwgCSABaiEJIAogC2ohCiAMIAn9AAIAIAr9AAIA/eYB/eQBIQwgCSABaiEJIAogC2ohCiAMIAn9AAIAIAr9AAIA/eYB/eQBIQwgBCAIaiAM/QwAAAAAAAAAAAAAAAAAAAAA/ekB/QsCACAIQRBqIQgMAAsLIAAgBmohACAEIAZqIQQgB0EBaiEHDAALCwtDAQF/AkADQCACIAFIRQ0BIAAgAP0AAgD9DAAAAAAAAAAAAAAAAAAAAAD96QH9CwIAIABBEGohACACQQRqIQIMAAsLC2IBAn8CQANAIAYgBUhFDQFBACEHAkADQCAHIARBAnRIRQ0BIAAgASAHav0AAgAgAyAHav0AAgD95AH9CwIAIABBEGohACAHQRBqIQcMAAsLIAEgAmohASAGQQFqIQYMAAsLCw==';
const bytes = (b64) => { const s = atob(b64), o = new Uint8Array(s.length); for (let i = 0; i < o.length; i++) o[i] = s.charCodeAt(i); return o; };

/** The same loops in JS. Addresses are byte offsets into the memory, as in the module. */
function plainLoops(M) {
  return {
    mma(IN, rows, IS, n, W, no, OUT, OS) {
      IN >>= 2; IS >>= 2; W >>= 2; OUT >>= 2; OS >>= 2; for (let r = 0; r < rows; r++, IN += IS, OUT += OS) for (let j = 0, w = W; j < no;) {
        const k = no - j >= 16 ? 16 : no - j >= 8 ? 8 : 4; for (let q = 0; q < k; q += 4, j += 4) { let a = M[OUT + j], b = M[OUT + j + 1], c = M[OUT + j + 2], d = M[OUT + j + 3]; for (let i = 0, z = w + q; i < n; i++, z += k) { const v = M[IN + i]; if (v !== 0) { a += v * M[z]; b += v * M[z + 1]; c += v * M[z + 2]; d += v * M[z + 3]; } } M[OUT + j] = a; M[OUT + j + 1] = b; M[OUT + j + 2] = c; M[OUT + j + 3] = d; } w += k * n;
      }
    },
    dw(IN, S, W, n, OUT, rows, RS) { IN >>= 2; S >>= 2; W >>= 2; OUT >>= 2; RS >>= 2; for (let r = 0; r < rows; r++, IN += RS, OUT += RS) for (let c = 0; c < n; c++) { const i = IN + c, w = W + c, v = M[w + 5 * n] + M[i] * M[w] + M[i + S] * M[w + n] + M[i + 2 * S] * M[w + 2 * n] + M[i + 3 * S] * M[w + 3 * n] + M[i + 4 * S] * M[w + 4 * n]; M[OUT + c] = v > 0 ? v : 0; } },
    relu(p, n) { p >>= 2; for (let i = p; i < p + n; i++) if (M[i] < 0) M[i] = 0; },
    add(OUT, IN, IS, B, n, rows) { OUT >>= 2; IN >>= 2; IS >>= 2; B >>= 2; for (let r = 0; r < rows; r++, OUT += n, IN += IS) for (let c = 0; c < n; c++) M[OUT + c] = M[IN + c] + M[B + c]; },
  };
}

const CHUNK = 128;   // frames per step
export class DrumNet {
  /** @param {{cfg: {w:number,c1:number,c2:number,dil:number[],bands:number,out:number}, data: string}} model  @param {{plain?: boolean, onFrames: (out: Float32Array, stride: number, n: number, first: number) => void}} o */
  constructor(model, { plain = false, onFrames }) {
    const { w, c1, c2, dil, bands, out } = this.cfg = model.cfg, f1 = bands >> 1, f2 = bands >> 2, ho = this.ho = Math.ceil(out / 4) * 4; this.onFrames = onFrames; this.f1 = f1; this.f2 = f2;
    let at = 16; const take = (n) => { const a = at; at += Math.ceil(n / 4) * 16; return a; }, layers = [];
    // weights: per output a scale and a bias (float32), then int8 [inputs][outputs]
    const raw = bytes(model.data), dv = new DataView(raw.buffer); let p = 0; const read = (n, no, pad = no) => { const sc = [], bi = new Float32Array(pad); for (let i = 0; i < no; i++, p += 4) sc.push(dv.getFloat32(p, true)); for (let i = 0; i < no; i++, p += 4) bi[i] = dv.getFloat32(p, true); const W = new Float32Array(n * pad); for (let i = 0; i < n; i++) for (let j = 0; j < no; j++) W[i * pad + j] = dv.getInt8(p++) * sc[j]; return { W, bi, n, no: pad }; };
    const pack = ({ W, n, no }) => { const o = new Float32Array(n * no); let z = 0; for (let j = 0; j < no;) { const k = no - j >= 16 ? 16 : no - j >= 8 ? 8 : 4; for (let i = 0; i < n; i++) for (let q = 0; q < k; q++) o[z++] = W[i * no + j + q]; j += k; } return o; };
    const put = (l) => { const a = take(l.length); layers.push([a, l]); return a; }, dense = (l) => ({ w: put(pack(l)), b: put(l.bi), n: l.n, no: l.no });
    const split = (l, k) => Array.from({ length: k }, (_, i) => { const n = l.n / k; return { W: l.W.subarray(i * n * l.no, (i + 1) * n * l.no), n, no: l.no, bi: l.bi }; });
    const A = read(15, c1), B = read(9 * c1, c2), C = read(f2 * c2, w); this.A = split(A, 3).map(dense); this.B = split(B, 3).map(dense); this.C = dense(C);
    this.T = dil.map(d => { const a = read(5, w), l = new Float32Array(6 * w); l.set(a.W); l.set(a.bi, 5 * w); return { d, dw: put(l), pw: dense(read(w, w)), need: 4 * d }; }); this.H = dense(read(w, out, ho));
    // one buffer per stage: the rows it still needs, then the new ones. Rows of zeros stand for the time before the start.
    const buf = (row, need, pre) => ({ a: take((need + CHUNK) * row), row, need, have: pre, pre });
    this.x = buf(bands + 4, 2, 1); this.y = buf((f1 + 2) * c1, 2, 1); this.t = this.T.map(b => buf(w, b.need, b.need / 2)); this.z = take(CHUNK * Math.max(f2 * c2, w)); this.h = take(CHUNK * w); this.o = take(CHUNK * ho); this.zero = take(Math.max(w, c1, c2, ho));
    const mem = new WebAssembly.Memory({ initial: Math.ceil(at / 65536) + 1 }); this.M = new Float32Array(mem.buffer); for (const [a, l] of layers) this.M.set(l, a >> 2);
    this.k = plainLoops(this.M); this.simd = false; if (!plain) try { this.k = new WebAssembly.Instance(new WebAssembly.Module(bytes(KERNEL)), { e: { m: mem } }).exports; this.simd = true; } catch { /* no SIMD: the plain loops give the same numbers */ }
    this.lag = 2 + dil.reduce((a, d) => a + 2 * d, 0); this.done = 0; this.reset();
  }
  /** Back to silence. Frame numbers start at 0 again. */
  reset() { for (const b of [this.x, this.y, ...this.t]) { this.M.fill(0, b.a >> 2, (b.a >> 2) + b.pre * b.row); b.have = b.pre; } this.done = 0; }
  /** frames: n rows of `bands` log values, as DrumFront gives them. */
  push(frames, n = frames.length / this.cfg.bands) {
    const { bands } = this.cfg, { x, M } = this; for (let i = 0; i < n;) { const k = Math.min(CHUNK, n - i); for (let r = 0; r < k; r++) { let o = (x.a >> 2) + (x.have + r) * x.row; M[o] = M[o + 1] = 0; for (let b = 0; b < bands; b++) M[o + 2 + b] = frames[(i + r) * bands + b] - 1; M[o + 2 + bands] = M[o + 3 + bands] = 0; } x.have += k; i += k; this.#first(); }
  }
  /** The end of the recording: silence follows, everything still inside comes out. */
  finish() { const still = (b, n) => { this.M.fill(0, (b.a >> 2) + b.have * b.row, (b.a >> 2) + (b.have + n) * b.row); b.have += n; }; still(this.x, 1); this.#first(); still(this.y, 1); this.#second(); this.t.forEach((b, i) => { still(b, b.need / 2); this.#block(i); }); }
  #keep(b, used) { const { M } = this, a = b.a >> 2; M.copyWithin(a, a + used * b.row, a + b.have * b.row); b.have -= used; }
  #first() {
    const { x, y, k, A, f1 } = this, { c1 } = this.cfg, n = x.have - 2; if (n <= 0) return;
    for (let r = 0; r < n; r++) { const o = y.a + (y.have + r) * y.row * 4; this.M.fill(0, o >> 2, (o >> 2) + c1); this.M.fill(0, (o >> 2) + (f1 + 1) * c1, (o >> 2) + (f1 + 2) * c1); k.add(o + c1 * 4, this.zero, 0, A[0].b, c1, f1); for (let q = 0; q < 3; q++) k.mma(x.a + (r + q) * x.row * 4, f1, 8, 5, A[q].w, c1, o + c1 * 4, c1 * 4); k.relu(o + c1 * 4, f1 * c1); }
    this.#keep(x, n); y.have += n; this.#second();
  }
  #second() {
    const { y, z, k, B, C, f2, t } = this, { c1, c2, w } = this.cfg, n = y.have - 2; if (n <= 0) return; const S = f2 * c2 * 4, b = t[0];
    k.add(z, this.zero, 0, B[0].b, c2, f2 * n); for (let r = 0; r < n; r++) for (let q = 0; q < 3; q++) k.mma(y.a + (r + q) * y.row * 4, f2, 2 * c1 * 4, 3 * c1, B[q].w, c2, z + r * S, c2 * 4); k.relu(z, n * f2 * c2);
    const o = b.a + b.have * w * 4; k.add(o, this.zero, 0, C.b, w, n); k.mma(z, n, S, f2 * c2, C.w, w, o, w * 4); this.#keep(y, n); b.have += n; this.#block(0);
  }
  #block(i) {
    const b = this.t[i], L = this.T[i], { k, h } = this, { w } = this.cfg, n = b.have - b.need; if (n <= 0) return; const R = w * 4, next = this.t[i + 1];
    k.dw(b.a, L.d * R, L.dw, w, h, n, R); const o = next ? next.a + next.have * R : b.a, mid = b.a + 2 * L.d * R;
    if (next) { k.add(o, mid, R, L.pw.b, w, n); k.mma(h, n, R, w, L.pw.w, w, o, R); next.have += n; this.#keep(b, n); this.#block(i + 1); return; }
    k.add(this.z, mid, R, L.pw.b, w, n); k.mma(h, n, R, w, L.pw.w, w, this.z, R); k.relu(this.z, n * w); k.add(this.o, this.zero, 0, this.H.b, this.ho, n); k.mma(this.z, n, R, w, this.H.w, this.ho, this.o, this.ho * 4); this.#keep(b, n);
    const first = this.done; this.done += n; this.onFrames(this.M.subarray(this.o >> 2, (this.o >> 2) + n * this.ho), this.ho, n, first);
  }
}
