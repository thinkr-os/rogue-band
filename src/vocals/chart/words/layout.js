/** Whisper v3 as whisper.cpp publishes it (ggml) → the pack whisper.js reads. Pure: the player's download and tools/packs use the same code. */
/** The rules of the model: which piece ends a text, which must never be written, which heads look at the word being sung. From the model's own generation_config.json. */
function rules(g, vocabSize) { const langs = {}; for (const [k, v] of Object.entries(g.lang_to_id)) langs[k.slice(2, -2)] = v; return { start: g.decoder_start_token_id, end: g.eos_token_id, transcribe: g.task_to_id.transcribe, plain: g.no_timestamps_token_id, silence: g.no_timestamps_token_id - 1, prompt: 4, words: vocabSize, mute: g.suppress_tokens.filter(t => t < g.eos_token_id), align: g.alignment_heads, langs }; }
const up = (n) => Math.ceil(n / 16) * 16;

/** @param {Uint8Array} b the ggml file  @param {object} generation  @returns {{cfg, tensors:number, bytes:number, pieces():Iterable<Uint8Array>}} */
export function layOutWords(b, generation, { halves }) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), utf8 = new TextDecoder(); let p = 0; const i32 = () => { const x = v.getInt32(p, true); p += 4; return x; }; if (i32() !== 0x67676d6c) throw new Error('not a ggml file');
  const [nv, actx, width, heads, layers, tctx, , , textLayers, bands] = Array.from({ length: 11 }, i32), nm = i32(), nf = i32(); p += 4 * nm * nf; if (bands !== 128 || actx !== 1500) throw new Error('not Whisper v3'); // the mel bank is computed in mel.js
  const count = i32(), lengths = new Uint8Array(count), from = []; for (let i = 0; i < count; i++) { const L = i32(); if (L > 255) throw new Error('word piece too long'); lengths[i] = L; from.push(p); p += L; }
  const chars = new Uint8Array(lengths.reduce((a, n) => a + n, 0)); { let o = 0; from.forEach((q, i) => { chars.set(b.subarray(q, q + lengths[i]), o); o += lengths[i]; }); }
  const parts = [], tensors = {}; let at = 0; const add = (bytes, make) => { const o = at; parts.push({ bytes, make }); at += up(bytes); return o; }, vocab = { count, lengths: add(count, () => lengths), bytes: add(chars.length, () => chars) };
  while (p < b.length) {
    const nd = i32(), nl = i32(), type = i32(), shape = Array.from({ length: nd }, i32).reverse(), name = utf8.decode(b.subarray(p, p + nl)); p += nl; const n = shape.reduce((x, y) => x * y, 1), q0 = p;
    if (type === 6) { // q5_0: blocks of 32 = scale (f16), 32 high bits, 32 low nibbles → all nibbles, all high bits, all scales
      const nb = n / 32, bytes = nb * 22 + (nb & 1) * 2; tensors[name] = { at: add(bytes, () => { const o = new Uint8Array(bytes); for (let k = 0, q = q0, a = 0, h = nb * 16, s = nb * 20; k < nb; k++) { o[s++] = b[q++]; o[s++] = b[q++]; o[h++] = b[q++]; o[h++] = b[q++]; o[h++] = b[q++]; o[h++] = b[q++]; for (let j = 0; j < 16; j++) o[a++] = b[q++]; } return o; }), shape, bits: 5 }; p += nb * 22;
    } else if (type === 1) { tensors[name] = { at: add(n * 2, () => b.subarray(q0, q0 + n * 2)), shape }; p += n * 2; }
    else if (type === 0) { tensors[name] = { at: add(n * 2, () => halves(b.subarray(q0, q0 + n * 4), n)), shape }; p += n * 4; }
    else throw new Error(`${name}: weights of type ${type}`);
  }
  const cfg = { width, heads, layers, textLayers, context: tctx, ...rules(generation, nv) }, json = new TextEncoder().encode(JSON.stringify({ cfg, vocab, tensors })), head = new Uint8Array(up(4 + json.length)); new DataView(head.buffer).setUint32(0, json.length, true); head.set(json, 4);
  return { cfg, tensors: Object.keys(tensors).length, bytes: head.length + at, *pieces() { yield head; for (const { bytes, make } of parts) { yield make(); if (bytes % 16) yield new Uint8Array(16 - bytes % 16); } } };
}
