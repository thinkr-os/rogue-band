// Recipe of the pack "words" for tools/packs/build.mjs: Whisper large-v3-turbo, 5-bit weights, laid out for whisper.js.
//   tools/packs/words.recipe.mjs only has to say:  export { default } from '../../src/vocals/chart/words/recipe.mjs';
// On its own: node src/vocals/chart/words/recipe.mjs <ggml-large-v3-turbo-q5_0.bin> <out.bin>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { CONVERT } from '../../../stems/get/convert.js';
const HF = 'https://huggingface.co/';
export { f16 } from '../../../stems/get/convert.js';
export function convert(ggml, generation, out) {
  const r = CONVERT.words([new Uint8Array(fs.readFileSync(ggml)), new Uint8Array(fs.readFileSync(generation))]), fd = fs.openSync(out, 'w'); for (const p of r.pieces()) fs.writeSync(fd, p); fs.closeSync(fd); return { cfg: r.cfg, tensors: r.tensors, bytes: r.bytes };
}
export default [{
  name: 'words', title: 'Whisper large-v3-turbo (809 million weights, 5 bits each), a speech recogniser by OpenAI, in the file made by the whisper.cpp project.',
  files: [{ url: HF + 'ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin', to: 'whisper-turbo/ggml-large-v3-turbo-q5_0.bin', bytes: 574041195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' }, { url: HF + 'openai/whisper-large-v3-turbo/resolve/main/generation_config.json', to: 'whisper-turbo/generation_config.json', bytes: 3772, sha256: 'cce11bfe3aaa6ae9e072ea2637caaec8795e68d9b67e655a5af16ee509681a4c' }],
  make: ({ files, out }) => convert(files[0], files[1], out), info: { version: '1', source: HF + 'openai/whisper-large-v3-turbo and ' + HF + 'ggerganov/whisper.cpp', licence: 'MIT (c) OpenAI; MIT (c) The ggml authors' },
  notes: 'Radford, Kim, Xu, Brockman, McLeavey, Sutskever, "Robust Speech Recognition via Large-Scale Weak Supervision", 2022.',
}];
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const [f, out] = process.argv.slice(2); if (!out) { console.error('node recipe.mjs <ggml file> <out.bin>'); process.exit(1); } const r = convert(f, path.join(path.dirname(f), 'generation_config.json'), out); console.log(JSON.stringify({ ...r, cfg: { ...r.cfg, langs: Object.keys(r.cfg.langs).length, mute: r.cfg.mute.length } })); }
