import { Weights } from './engine.js';
import { Roformer } from './roformer.js';
import { HTDemucs } from './htdemucs.js';
/** A weight pack (written by tools/packs/weights.py): uint32 header length, JSON {cfg, tensors: {name: [first number, shape]}}, half floats. */
export function readWeights(buffer) {
  const n = new DataView(buffer).getUint32(0, true), { cfg, tensors } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), base = 4 + n;
  return { cfg, numbers: () => new Float16Array(buffer, base, (buffer.byteLength - base) >> 1), t: (name) => { const e = tensors[name]; if (!e) throw new Error('weight pack has no ' + name); return { shape: e[1], data: new Float16Array(buffer, base + e[0] * 2, e[1].reduce((a, b) => a * b, 1)) }; } };
}
export async function makeNet(gpu, buffer) { const { cfg, t } = readWeights(buffer), w = new Weights(gpu), net = new ({ roformer: Roformer, htdemucs: HTDemucs })[cfg.kind](gpu, w, t, cfg); await w.upload(); return net; }
