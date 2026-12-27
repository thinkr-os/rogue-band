/**
 * The authors' own model files → the packs the game reads, so that nobody has to pass a model on: the player's browser fetches the original and lays it out here.
 * Pure, no DOM: the download worker and tools/packs run the same code. Every converter gives { bytes, pieces() }: how long the pack is, and its bytes in order,
 * a piece at a time, so that a model of half a gigabyte is never in memory twice.
 */
import { layOutWords } from '../../vocals/chart/words/layout.js';
const utf8 = new TextDecoder(), view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength), size = (shape) => shape.reduce((a, n) => a * n, 1);
const FIRST = { F16: 2, F32: 4 };

/** Number → bits of a half float, rounded to nearest, ties to even. */
export function f16(v) { const s = v < 0 || Object.is(v, -0) ? 0x8000 : 0, a = Math.abs(v); if (a !== a) return 0x7e00; if (a >= 65520) return s | 0x7c00; const even = (x) => { const f = Math.floor(x), d = x - f; return d > .5 || d === .5 && f & 1 ? f + 1 : f; }; if (a < 2 ** -14) return s | even(a * 2 ** 24); let e = Math.floor(Math.log2(a)); if (2 ** e > a) e--; else if (2 ** (e + 1) <= a) e++; return s | ((e + 15) << 10) + even((a / 2 ** e - 1) * 1024); }
/** Little-endian floats → half floats, as bytes. */
export function halves(b, n) { const o = new Uint8Array(n * 2), from = view(b), to = view(o); for (let i = 0; i < n; i++) to.setUint16(2 * i, f16(from.getFloat32(4 * i, true)), true); return o; }

/** Header length, JSON header {cfg, tensors: {name: [first number, shape]}} filled up to 16 bytes, then every number as a half float. tensors: [{name, shape, type, data}] */
function weights(cfg, tensors) {
  let at = 0; const where = {}; for (const t of tensors) { where[t.name] = [at, t.shape]; at += size(t.shape); }
  const json = new TextEncoder().encode(JSON.stringify({ cfg, tensors: where })), pad = (16 - (json.length + 4) % 16) % 16, head = new Uint8Array(4 + json.length + pad).fill(32); view(head).setUint32(0, json.length + pad, true); head.set(json, 4);
  return { bytes: head.length + 2 * at, *pieces() { yield head; for (const t of tensors) { const n = size(t.shape), b = t.data(); yield t.type === 'F16' ? b.subarray(0, 2 * n) : halves(b, n); } } };
}

/** .safetensors: length, JSON header, raw numbers. */
export function readSafetensors(b) {
  const n = Number(view(b).getBigUint64(0, true)); if (n > b.length - 8) throw new Error('not a safetensors file'); const { __metadata__: meta = {}, ...h } = JSON.parse(utf8.decode(b.subarray(8, 8 + n)));
  return { meta, tensors: Object.entries(h).map(([name, { dtype, shape, data_offsets: [from, to] }]) => { if (!FIRST[dtype]) throw new Error(`${name}: numbers of type ${dtype}`); if (to - from !== size(shape) * FIRST[dtype]) throw new Error(`${name}: wrong length`); return { name, shape, type: dtype, data: () => b.subarray(8 + n + from, 8 + n + to) }; }) };
}

/** The files of an uncompressed zip, which is what torch.save writes: name → bytes. */
function readZip(b) {
  const v = view(b), out = new Map(); let end = b.length - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--; if (end < 0) throw new Error('not a checkpoint'); let count = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true);
  if ((count === 0xffff || p === 0xffffffff) && v.getUint32(end - 20, true) === 0x07064b50) { const e = Number(v.getBigUint64(end - 12, true)); count = Number(v.getBigUint64(e + 32, true)); p = Number(v.getBigUint64(e + 48, true)); }
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('damaged checkpoint'); const method = v.getUint16(p + 10, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), name = utf8.decode(b.subarray(p + 46, p + 46 + nl)); let len = v.getUint32(p + 24, true), at = v.getUint32(p + 42, true); const packed = v.getUint32(p + 20, true) === 0xffffffff;
    for (let x = p + 46 + nl; x < p + 46 + nl + xl;) { const id = v.getUint16(x, true), l = v.getUint16(x + 2, true); let q = x + 4; if (id === 1) { if (len === 0xffffffff) { len = Number(v.getBigUint64(q, true)); q += 8; } if (packed) q += 8; if (at === 0xffffffff) at = Number(v.getBigUint64(q, true)); } x += 4 + l; }
    if (method) throw new Error('a compressed checkpoint'); const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true); out.set(name.replace(/^[^/]+\//, ''), b.subarray(from, from + len)); p += 46 + nl + xl + cl;
  }
  return out;
}

/**
 * A torch checkpoint read as plain tensors, never as code: the few pickle instructions a dictionary of tensors needs, and exactly the names that belong to one. Anything else is refused.
 */
export function readCheckpoint(b) {
  const files = readZip(b), pkl = files.get('data.pkl'); if (!pkl) throw new Error('not a checkpoint'); const v = view(pkl), stack = [], marks = [], memo = new Map(); let p = 0;
  const line = () => { const from = p; while (pkl[p] !== 10) p++; return utf8.decode(pkl.subarray(from, p++)); }, mark = () => stack.splice(marks.pop()), fill = (d, kv) => { for (let i = 0; i < kv.length; i += 2) d.set(kv[i], kv[i + 1]); };
  const NAMES = { 'collections OrderedDict': () => new Map(), 'torch._utils _rebuild_tensor_v2': (s, offset, shape, stride) => { let want = 1; for (let i = shape.length - 1; i >= 0; i--) { if (shape[i] !== 1 && stride[i] !== want) throw new Error('a tensor in another order'); want *= shape[i]; } return { shape, type: s.type, data: () => files.get('data/' + s.key).subarray(offset * FIRST[s.type], (offset + size(shape)) * FIRST[s.type]) }; }, 'torch HalfStorage': 'F16', 'torch FloatStorage': 'F32' };
  for (; ;) {
    const op = pkl[p++]; switch (op) {
      case 0x80: p++; break; case 0x7d: stack.push(new Map()); break; case 0x5d: stack.push([]); break; case 0x29: stack.push([]); break; case 0x4e: stack.push(null); break; case 0x88: stack.push(true); break; case 0x89: stack.push(false); break;
      case 0x28: marks.push(stack.length); break; case 0x58: { const n = v.getUint32(p, true); stack.push(utf8.decode(pkl.subarray(p + 4, p + 4 + n))); p += 4 + n; break; }
      case 0x4b: stack.push(pkl[p++]); break; case 0x4d: stack.push(v.getUint16(p, true)); p += 2; break; case 0x4a: stack.push(v.getInt32(p, true)); p += 4; break; case 0x47: stack.push(v.getFloat64(p)); p += 8; break;
      case 0x71: memo.set(pkl[p++], stack.at(-1)); break; case 0x72: memo.set(v.getUint32(p, true), stack.at(-1)); p += 4; break; case 0x68: stack.push(memo.get(pkl[p++])); break; case 0x6a: stack.push(memo.get(v.getUint32(p, true))); p += 4; break;
      case 0x74: stack.push(mark()); break; case 0x85: case 0x86: case 0x87: stack.push(stack.splice(0x84 - op)); break;
      case 0x63: { const name = `${line()} ${line()}`; if (!Object.hasOwn(NAMES, name)) throw new Error(`the checkpoint asks for ${name}`); stack.push(NAMES[name]); break; }
      case 0x51: { const [, type, key] = stack.pop(); if (!FIRST[type]) throw new Error('numbers of another type'); stack.push({ type, key }); break; }
      case 0x52: { const args = stack.pop(), f = stack.pop(); if (typeof f !== 'function') throw new Error('the checkpoint is not only tensors'); stack.push(f(...args)); break; }
      case 0x73: { const x = stack.pop(), k = stack.pop(); stack.at(-1).set(k, x); break; } case 0x75: { const kv = mark(); fill(stack.at(-1), kv); break; } case 0x65: { const l = mark(); stack.at(-1).push(...l); break; } case 0x61: { const x = stack.pop(); stack.at(-1).push(x); break; }
      case 0x62: stack.pop(); break; // state of a dictionary: notes of torch, not needed
      case 0x2e: { const top = stack.pop(), d = top.get('state_dict') || top; return [...d].map(([name, t]) => ({ name, ...t })); }
      default: throw new Error(`the checkpoint is not only tensors (${op})`);
    }
  }
}

/** Which bins each band of the guitar net reads: the support of Slaney's mel triangles, first and last bin forced in. The same sums in the same order as roformer.py, so that every rounding is the same. → [[first bin, count]] */
export function melBands(sr = 44100, fft = 2048, mels = 60) {
  const sp = 200 / 3, mls = 1000 / sp, step = Math.log(6.4) / 27, hz = (m) => m < mls ? sp * m : 1000 * Math.exp(step * (m - mls)), top = mls + Math.log(sr / 2 / 1000) / step, edges = Array.from({ length: mels + 2 }, (_, i) => hz(top * i / (mels + 1))), last = fft / 2;
  return Array.from({ length: mels }, (_, b) => { const [lo, , hi] = edges.slice(b, b + 3), on = []; for (let i = 0; i <= last; i++) { const f = i * sr / fft; if (f > lo && f < hi || b === 0 && i === 0 || b === mels - 1 && i === last) on.push(i); } if (on.at(-1) - on[0] !== on.length - 1) throw new Error('a band with a hole'); return [on[0], on.length]; });
}

export const CONVERT = {
  /** Hybrid Transformer Demucs, .safetensors */
  demucs([file]) {
    const { meta, tensors } = readSafetensors(file), k = JSON.parse(meta.kwargs); if (k.channels !== 48 || k.nfft !== 4096 || k.depth !== 4 || k.t_layers !== 5 || k.t_heads !== 8) throw new Error('another Demucs');
    return weights({ kind: 'htdemucs', sources: k.sources.map(s => s === 'piano' ? 'keys' : s), chunk: 343980, channels: 48, nfft: 4096, depth: 4, heads: 8, layers: 5, bottom: k.bottom_channels || 0 }, tensors);
  },
  /** Mel-Band RoFormer for the guitar, a torch checkpoint */
  melguitar([file]) {
    const sd = readCheckpoint(file), names = new Set(sd.map(t => t.name)); return weights({ kind: 'roformer', sources: ['guitar'], bands: melBands(), hop: 441, nfft: 2048, stems: 1, zeroDc: false, chunk: 485100, depth: 1 + Math.max(...sd.filter(t => t.name.startsWith('layers.')).map(t => +t.name.split('.')[1])), dim: 256, heads: 8, dimHead: 64, maskDepth: names.has('mask_estimators.0.to_freqs.0.0.4.weight') ? 2 : 1 }, sd.filter(t => !t.name.includes('rotary')));
  },
  /** Whisper, a ggml file and its generation_config.json */
  words: ([ggml, generation]) => layOutWords(ggml, JSON.parse(utf8.decode(generation)), { halves }),
};
