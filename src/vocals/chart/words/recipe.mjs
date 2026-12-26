// Recipe of the pack "words" for tools/packs/build.mjs: Whisper large-v3-turbo, 5-bit weights, laid out for whisper.js.
//   tools/packs/words.recipe.mjs only has to say:  export { default } from '../../src/vocals/chart/words/recipe.mjs';
// On its own: node src/vocals/chart/words/recipe.mjs <ggml-large-v3-turbo-q5_0.bin> <out.bin>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const HF = 'https://huggingface.co/';
/** Number → bits of a half float, rounded to nearest, ties to even (Node 22 has no Float16Array). */
export function f16(v) { const s = v < 0 || Object.is(v, -0) ? 0x8000 : 0, a = Math.abs(v); if (a !== a) return 0x7e00; if (a >= 65520) return s | 0x7c00; const even = (x) => { const f = Math.floor(x), d = x - f; return d > .5 || d === .5 && f & 1 ? f + 1 : f; }; if (a < 2 ** -14) return s | even(a * 2 ** 24); let e = Math.floor(Math.log2(a)); if (2 ** e > a) e--; else if (2 ** (e + 1) <= a) e++; return s | ((e + 15) << 10) + even((a / 2 ** e - 1) * 1024); }

/** The rules of the model: which piece ends a text, which must never be written, which heads look at the word being sung. From the model's own generation_config.json. */
function rules(g, vocabSize) { const langs = {}; for (const [k, v] of Object.entries(g.lang_to_id)) langs[k.slice(2, -2)] = v; return { start: g.decoder_start_token_id, end: g.eos_token_id, transcribe: g.task_to_id.transcribe, plain: g.no_timestamps_token_id, silence: g.no_timestamps_token_id - 1, prompt: 4, words: vocabSize, mute: g.suppress_tokens.filter(t => t < g.eos_token_id), align: g.alignment_heads, langs }; }

export function convert(ggml, generation, out) {
  const b = fs.readFileSync(ggml); let p = 0; const i32 = () => { const v = b.readInt32LE(p); p += 4; return v; }; if (i32() !== 0x67676d6c) throw new Error(`${ggml} is not a ggml file`);
  const [nv, actx, width, heads, layers, tctx, , , textLayers, bands] = Array.from({ length: 11 }, i32), nm = i32(), nf = i32(); p += 4 * nm * nf; if (bands !== 128 || actx !== 1500) throw new Error('not Whisper v3'); // the mel bank is computed in mel.js
  const count = i32(), lengths = new Uint8Array(count), words = []; for (let i = 0; i < count; i++) { const L = i32(); if (L > 255) throw new Error('word piece too long'); lengths[i] = L; words.push(b.subarray(p, p + L)); p += L; }
  const chunks = [], tensors = {}; let at = 0; const add = (buf) => { const o = at; chunks.push(buf); at += buf.length; const pad = (16 - at % 16) % 16; if (pad) { chunks.push(Buffer.alloc(pad)); at += pad; } return o; };
  const vocab = { count, lengths: add(Buffer.from(lengths)), bytes: add(Buffer.concat(words)) };
  while (p < b.length) {
    const nd = i32(), nl = i32(), type = i32(), shape = Array.from({ length: nd }, i32).reverse(), name = b.toString('utf8', p, p + nl); p += nl; const n = shape.reduce((x, y) => x * y, 1);
    if (type === 6) { // q5_0: blocks of 32 = scale (f16), 32 high bits, 32 low nibbles → all nibbles, all high bits, all scales
      const nb = n / 32, o = Buffer.alloc(nb * 22 + (nb & 1) * 2); for (let k = 0; k < nb; k++) { const q = p + k * 22; b.copy(o, k * 16, q + 6, q + 22); b.copy(o, nb * 16 + k * 4, q + 2, q + 6); b.copy(o, nb * 20 + k * 2, q, q + 2); } tensors[name] = { at: add(o), shape, bits: 5 }; p += nb * 22;
    } else if (type === 1) { tensors[name] = { at: add(b.subarray(p, p + n * 2)), shape }; p += n * 2; }
    else if (type === 0) { const o = Buffer.alloc(n * 2); for (let k = 0; k < n; k++) o.writeUInt16LE(f16(b.readFloatLE(p + 4 * k)), 2 * k); tensors[name] = { at: add(o), shape }; p += n * 4; }
    else throw new Error(`${name}: weights of type ${type}`);
  }
  const cfg = { width, heads, layers, textLayers, context: tctx, ...rules(JSON.parse(fs.readFileSync(generation, 'utf8')), nv) }; let head = Buffer.from(JSON.stringify({ cfg, vocab, tensors })); const l = Buffer.alloc(4); l.writeUInt32LE(head.length); head = Buffer.concat([l, head]);
  const fd = fs.openSync(out, 'w'); for (const c of [head, Buffer.alloc(Math.ceil(head.length / 16) * 16 - head.length), ...chunks]) fs.writeSync(fd, c); fs.closeSync(fd); return { cfg, tensors: Object.keys(tensors).length, bytes: Math.ceil(head.length / 16) * 16 + at };
}
export default [{
  name: 'words', title: 'Whisper large-v3-turbo (809 million weights, 5 bits each), a speech recogniser by OpenAI, in the file made by the whisper.cpp project.',
  files: [{ url: HF + 'ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin', to: 'whisper-turbo/ggml-large-v3-turbo-q5_0.bin', bytes: 574041195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' }, { url: HF + 'openai/whisper-large-v3-turbo/resolve/main/generation_config.json', to: 'whisper-turbo/generation_config.json', bytes: 3772, sha256: 'cce11bfe3aaa6ae9e072ea2637caaec8795e68d9b67e655a5af16ee509681a4c' }],
  make: ({ files, out }) => convert(files[0], files[1], out), info: { version: '1', source: HF + 'openai/whisper-large-v3-turbo and ' + HF + 'ggerganov/whisper.cpp', licence: 'MIT (c) OpenAI; MIT (c) The ggml authors' },
  notes: 'Radford, Kim, Xu, Brockman, McLeavey, Sutskever, "Robust Speech Recognition via Large-Scale Weak Supervision", 2022.',
}];
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const [f, out] = process.argv.slice(2); if (!out) { console.error('node recipe.mjs <ggml file> <out.bin>'); process.exit(1); } const r = convert(f, path.join(path.dirname(f), 'generation_config.json'), out); console.log(JSON.stringify({ ...r, cfg: { ...r.cfg, langs: Object.keys(r.cfg.langs).length, mute: r.cfg.mute.length } })); }
