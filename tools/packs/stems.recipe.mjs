// The two nets of src/stems (which one does what: src/stems/recipe.js). Laid out by the code the game's own download uses; weights.py does the same with torch, for cpu.py and experiments.
import fs from 'node:fs'; import { CONVERT } from '../../src/stems/get/convert.js';
const convert = (kind) => ({ files, out }) => { const fd = fs.openSync(out, 'w'); for (const p of CONVERT[kind](files.map(f => new Uint8Array(fs.readFileSync(f)))).pieces()) fs.writeSync(fd, p); fs.closeSync(fd); };
const demucs = { url: 'https://huggingface.co/adefossez/HTDemucs-6s/resolve/main/5c90dfd2.safetensors', to: 'demucs/5c90dfd2.safetensors', bytes: 54885744, sha256: 'd2a1745f0744721f6b8ca5bf469b67c651ea5ed1b52998cab033b2158609d411' };
export default [
  { name: 'stems-guitar', title: 'Mel-Band RoFormer that finds the guitar (22.4 million weights), trained by becruily. Architecture: Wang, Lu, Won 2023; the code in this game is written from the paper and the MIT reference by Phil Wang (lucidrains/BS-RoFormer).',
    files: [{ url: 'https://huggingface.co/becruily/mel-band-roformer-guitar/resolve/main/becruily_guitar.ckpt', to: 'becruily-guitar/becruily_guitar.ckpt', bytes: 45142183, sha256: '83472bbf125774af5282d2e0b86df89eaf2dd45e8a4ec8d68e820ebf3e42a83c' }], make: convert('melguitar'),
    info: { version: '1', source: 'https://huggingface.co/becruily/mel-band-roformer-guitar', licence: 'none stated by the author. Published for free use in separation tools; personal use only, do not pass on' } },
  { name: 'stems-band', title: 'Hybrid Transformer Demucs, six sources (htdemucs_6s, 27.4 million weights), by Simon Rouard, Francisco Massa and Alexandre Défossez (Meta AI): drums, bass, vocals, piano, other, guitar.',
    files: [demucs], make: convert('demucs'),
    info: { version: '1', source: 'https://huggingface.co/adefossez/HTDemucs-6s and https://github.com/adefossez/demucs', licence: 'code MIT (c) Meta Platforms, Inc. and affiliates. For the weights the author says that the licence is not clear and likely means CC BY-NC: personal, non-commercial use only' },
    notes: 'Please cite: Rouard, Massa, Défossez, "Hybrid Transformers for Music Source Separation", ICASSP 2023.' },
  { name: 'stems-cpu', title: 'For browsers without a graphics device: ONNX Runtime Web 1.31.1 (WASM) by Microsoft, and the graph of htdemucs_6s without weights (they come from stems-band).',
    files: [{ url: 'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz', to: 'ort/onnxruntime-web-1.31.1.tgz', bytes: 34586352, sha256: 'bdccdb9fbb9ab537247c0c734e9b1d2b1b338b4f2a09faa58f0dc1cfa27c312c' }, demucs], make: ({ files: [ort, f], out, python, root }) => python(`${root}/tools/packs/cpu.py`, ort, f, out),
    info: { version: '1', source: 'https://www.npmjs.com/package/onnxruntime-web', licence: 'ONNX Runtime: MIT (c) Microsoft Corporation. Graph: see stems-band' } },
];
