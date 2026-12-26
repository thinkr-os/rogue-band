/** From the recogniser's word pieces and its raw attention to words with times. */
const GLUED = new Set(['zh', 'ja', 'th', 'lo', 'my', 'yue']); // written without spaces: every character is a unit
const LETTER = /[\p{L}\p{N}]/u, STEPS = 50; // one listening step = 20 ms
const LAG = .065; // the net looks at a word this much before it starts: the median on separated voices with known word times (test/vocals-chart-songs.mjs)

/** The pieces as raw bytes: a piece may end in the middle of a letter. */
export function vocabulary(pack) { const { lengths, bytes, count } = pack.vocab, L = new Uint8Array(pack.buffer, pack.base + lengths, count), at = new Uint32Array(count + 1); for (let i = 0; i < count; i++) at[i + 1] = at[i] + L[i]; const B = new Uint8Array(pack.buffer.slice(pack.base + bytes, pack.base + bytes + at[count])); return { count, piece: (t) => t < count ? B.subarray(at[t], at[t + 1]) : new Uint8Array(0) }; }
const decode = (parts) => { let n = 0; for (const p of parts) n += p.length; const b = new Uint8Array(n); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; } return new TextDecoder().decode(b); };

/** Which pieces make a word: [{from, to, text}], to is exclusive. */
export function group(tokens, vocab, lang) {
  const G = []; if (GLUED.has(lang)) { let a = 0; for (let i = 0; i < tokens.length; i++) { const text = decode(tokens.slice(a, i + 1).map(vocab.piece)); if (text.includes('\ufffd') && i - a < 3 && i + 1 < tokens.length) continue; G.push({ from: a, to: i + 1, text }); a = i + 1; } }
  else tokens.forEach((t, i) => { const p = vocab.piece(t), g = G.at(-1); if (g && (p[0] !== 32 || !LETTER.test(g.text))) { g.to = i + 1; g.text = decode(tokens.slice(g.from, i + 1).map(vocab.piece)); } else G.push({ from: i, to: i + 1, text: decode([p]) }); }); // a lone quote or dash waits for its word
  return G.filter(g => LETTER.test(g.text));
}
/** What is shown under the lane. Sentence marks are kept only as the end of a line. */
const tidy = (s) => s.trim().replace(/^[^\p{L}\p{N}(¿¡$#'’]+/u, '').replace(/[^\p{L}\p{N})?!'’%-]+$/u, '').replace(/[-–]+$/, '');

/** Softmax over the heard part, 140 ms median along time, every step put on the same footing, mean of the heads. rows x T */
function attention(frames, rows, heads, stride, T) {
  const M = new Float32Array(rows * T), a = new Float32Array(T), w = new Float32Array(7), X = new Float32Array(rows * T);
  for (let h = 0; h < heads; h++) {
    for (let r = 0; r < rows; r++) { const o = (r * heads + h) * stride; let m = -1e9, s = 0; for (let t = 0; t < T; t++) { const v = a[t] = frames[o + t]; if (v > m) m = v; } for (let t = 0; t < T; t++) s += a[t] = Math.exp(a[t] - m); for (let t = 0; t < T; t++) { for (let k = 0; k < 7; k++) { let j = t + k - 3; if (j < 0) j = -j; if (j >= T) j = 2 * T - 2 - j; w[k] = a[Math.max(0, Math.min(T - 1, j))]; } for (let k = 1; k < 7; k++) { const v = w[k]; let j = k - 1; while (j >= 0 && w[j] > v) { w[j + 1] = w[j]; j--; } w[j + 1] = v; } X[r * T + t] = w[3] / s; } }
    for (let t = 0; t < T; t++) { let m = 0, q = 0; for (let r = 0; r < rows; r++) m += X[r * T + t]; m /= rows; for (let r = 0; r < rows; r++) q += (X[r * T + t] - m) ** 2; const k = 1 / (Math.sqrt(q / rows) + 1e-9) / heads; for (let r = 0; r < rows; r++) M[r * T + t] += (X[r * T + t] - m) * k; }
  } return M;
}
/** Best monotone path: the listening step at which each written step begins. */
function path(M, rows, T) {
  const D = new Float32Array((rows + 1) * (T + 1)).fill(1e30), B = new Uint8Array((rows + 1) * (T + 1)), W = T + 1; D[0] = 0;
  for (let r = 1; r <= rows; r++) for (let t = 1; t <= T; t++) { const a = D[(r - 1) * W + t - 1], b = D[(r - 1) * W + t], c = D[r * W + t - 1]; let v = c, k = 2; if (a < b && a < c) { v = a; k = 0; } else if (b < a && b < c) { v = b; k = 1; } D[r * W + t] = v - M[(r - 1) * T + t - 1]; B[r * W + t] = k; }
  const at = new Int32Array(rows); let r = rows, t = T; while (r > 0 && t > 0) { at[r - 1] = t - 1; const k = B[r * W + t]; if (k === 0) { r--; t--; } else if (k === 1) r--; else t--; } return at;
}
/**
 * @param r {tokens, logp, frames: raw scores [steps][heads][stride]}  @param {number} length seconds heard
 * @returns {{t, end, text, p, lineEnd?}[]} times in the window
 */
export function wordsOf(r, { length, vocab, lang, heads, stride = 1500 }) {
  const G = group(r.tokens, vocab, lang); if (!G.length || !r.frames) return []; const rows = r.tokens.length + 1, T = Math.max(2, Math.min(stride, Math.ceil(length * STEPS))), at = path(attention(r.frames, rows, heads, stride, T), rows, T);
  return G.map(g => { let s = 0; for (let i = g.from; i < g.to; i++) s += r.logp[i]; const end = /[.?!。？！…]["')\]]*\s*$/.test(g.text); const t = at[g.from] / STEPS + LAG; return { t, end: Math.max(at[g.to] / STEPS + LAG, t + .04), text: tidy(g.text), p: Math.round(Math.exp(s / (g.to - g.from)) * 1000) / 1000, ...(end && { lineEnd: true }) }; }).filter(w => w.text);
}
