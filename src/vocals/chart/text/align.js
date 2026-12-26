import { spokenWeight, syllabify } from './syllables.js';
/**
 * Lays known words over a voice without a speech recogniser: every syllable gets a stretch of sound that begins where a syllable begins, is long enough
 * to be sung, holds sound and not silence, and hisses where its spelling hisses (s, sh, ch, z). Lines end at breaths. One best path over all of it.
 */
const HISS_ON = /^(s(?!c?h?$)|sh|sch|ch|z|ts|x|ç|j|st|sp|sc|c(?=[eiy]))/i, SOFT_ON = /^(f|v|t|k|p|th|h|q|c)/i, HISS_OFF = /(s|z|x|ce|se|ze|sh|ch|tch|ss|ts|cks|ß)[^\p{L}]*$/iu;
/** words: [{text, line, …}] → syllable list with what the ear can check. */
export function syllableList(words, lang = 'en') {
  const S = []; words.forEach((w, k) => { const parts = syllabify(w.text, lang), last = words[k + 1]?.line !== w.line; parts.forEach((p, i) => { const s = p.replace(/^[^\p{L}\p{N}]+/u, ''), end = i === parts.length - 1, L = Math.max(1, s.replace(/[^\p{L}\p{N}]/gu, '').length); S.push({ word: k, i, n: parts.length, text: p, on: HISS_ON.test(s) ? 1 : SOFT_ON.test(s) ? .35 : 0, off: end && HISS_OFF.test(s) ? 1 : 0, len: (.105 + .018 * L) * (parts.length === 1 && /\d/.test(s) ? spokenWeight(s, lang) : 1) * (end && last ? 1.5 : 1), wordEnd: end, lineEnd: end && last }); }); }); return S;
}
/**
 * @param H {F: voiceFeatures, talk: Uint8Array voice heard, push: Float32Array onset strength per frame}  @param S syllableList()
 * @param {number} from,to seconds the words may use  @param {{anchors?: Map<number, {t:number, w?:number, soft?:number}>, about?: ArrayLike<number>, band?: number}} [o]
 *   anchors: syllable index → where it should start. w: how much a second off costs; soft: this many seconds off are nothing unusual, late: the same for a start after t.
 *   cap: the most an anchor can cost.
 *   bare: what 20 ms of voice without a word cost: much when the text is complete, little when it was only heard.
 *   about: expected start of every syllable, band: how far from it the search goes. Without `about` the words are spread evenly to begin with.
 * @returns {{t:number, end:number}[]} one per syllable; score = mean fit
 */
export function layOut(H, S, from, to, { anchors = null, about = null, band = 0, bare = 1.6 } = {}) {
  const G = 2, a = Math.max(0, Math.round(from * 100)), z = Math.min(H.F.n, Math.round(to * 100)), T = Math.max(2, Math.floor((z - a) / G)), n = S.length; if (!n) return []; if (T < n + 2) return S.map((_, i) => ({ t: from + (to - from) * i / n, end: from + (to - from) * (i + 1) / n }));
  const { hiss } = H.F, talk = H.talk, on = new Float32Array(T + 1), cv = new Float64Array(T + 1), ch = new Float64Array(T + 1); let voiced = 0;
  for (let i = 0; i < T; i++) { const f = a + i * G; let m = 0; for (let k = -1; k <= 2; k++) m = Math.max(m, H.push[f + k] || 0); on[i] = Math.min(1.3, m); const v = (talk[f] + (talk[f + 1] ?? 0)) / 2; voiced += v; cv[i + 1] = cv[i] + v; ch[i + 1] = ch[i] + Math.min(1, ((hiss[f] || 0) + (hiss[f + 1] || 0)) * .9); }
  let need = 0; const pre = [0]; for (const s of S) pre.push(need += s.len); const usual = Math.max(.45, Math.min(2.6, voiced * G * .01 / need)), minD = Math.max(2, Math.round(.05 / (G * .01))), W = band ? Math.round(band / (G * .01)) : T, NEG = -1e18;
  const lo = new Int32Array(n + 1), hi = new Int32Array(n + 1); for (let k = 0; k < n; k++) { const m = about ? (about[k] * 100 - a) / G : pre[k] / need * T; lo[k] = Math.max(k * minD, Math.floor(m - W), k ? lo[k - 1] + minD : 0); hi[k] = Math.max(k ? hi[k - 1] + minD : 0, Math.ceil(m + W)); } for (let k = n - 1; k >= 0; k--) { hi[k] = Math.min(hi[k], T - (n - k) * minD, k < n - 1 ? hi[k + 1] - minD : T); if (lo[k] > hi[k]) lo[k] = Math.max(0, hi[k]); }
  const sil = (i, j) => -((cv[j] - cv[i]) * bare), start = (k, i) => { let v = on[i] * 1.5; const s = S[k], h = (ch[Math.min(T, i + 4)] - ch[i]) / 4; v += s.on === 1 ? (h - .3) * 2.2 : s.on ? h * .5 : -h * .9; const q = anchors?.get(k); if (q) { const e = (a + i * G) * .01 - q.t, d = Math.abs(e); v -= Math.min(q.cap ?? 6, q.soft ? .8 * (d / (e > 0 && q.late || q.soft)) ** 2 : d * q.w); } return v; };
  // D[i - lo[k]]: best score with syllable k starting at i. bE: where the syllable that ends at j began. bP: where the one before the syllable that starts at j ended
  let D = new Float64Array(hi[0] - lo[0] + 1); for (let i = lo[0]; i <= hi[0]; i++) D[i - lo[0]] = start(0, i) + sil(0, i) * .5; const back = []; let score = 0;
  for (let k = 0; k < n; k++) {
    const s = S[k], rate = s.rate || usual, want = s.len * rate / (G * .01), maxD = Math.round(2.6 * Math.max(1, rate) / (G * .01)), l0 = lo[k], h0 = hi[k], e0 = l0 + minD, e1 = Math.min(T, h0 + maxD), E = new Float64Array(e1 - e0 + 1).fill(NEG), bE = new Int32Array(e1 - e0 + 1), cost = new Float64Array(maxD + 1); // E[j - e0]: best score with syllable k ending at j
    for (let d = minD; d <= maxD; d++) { const r = Math.log(d / want); cost[d] = (r > 0 ? (s.lineEnd ? .5 : s.wordEnd ? 1 : 1.5) : 2.2) * r * r - Math.min(d, 14) / 14 * -.55 * 2.4; }
    for (let i = l0; i <= h0; i++) { const base = D[i - l0]; if (base <= NEG / 2) continue; for (let d = minD, zd = Math.min(maxD, T - i); d <= zd; d++) { const j = i + d, v = cv[j] - cv[i]; let q = base - cost[d] + Math.min(d, 14) / 14 * (v / d) * 2.4 - (d - v) * .11; if (s.off) q += ((ch[j] - ch[Math.max(i, j - 4)]) / 4 - .25) * 1.2; if (q > E[j - e0]) { E[j - e0] = q; bE[j - e0] = i; } } }
    if (k === n - 1) { let best = e0, b = NEG; for (let j = e0; j <= e1; j++) { const q = E[j - e0] + sil(j, T) * .5; if (q > b) { b = q; best = j; } } score = b / n; back.push({ bE, e0, best }); break; }
    // a pause may follow a word, wants to follow a line
    const l1 = lo[k + 1], h1 = hi[k + 1], N = new Float64Array(h1 - l1 + 1).fill(NEG), bP = new Int32Array(h1 - l1 + 1), pay = s.lineEnd ? 0 : s.wordEnd ? 1.1 : 6, none = s.lineEnd ? .7 : 0; let run = NEG, at = e0; for (let j = e0; j <= h1; j++) { const e = j <= e1 ? E[j - e0] : NEG; if (j > e0) run += sil(j - 1, j); if (e - pay > run) { run = e - pay; at = j; } let q = e - none, w = j; if (run > q && at < j) { q = run; w = at; } if (j >= l1 && q > NEG / 2) { N[j - l1] = q + start(k + 1, j); bP[j - l1] = w; } }
    back.push({ bE, e0, bP, l1 }); D = N;
  }
  const out = new Array(n); let j = back[n - 1].best; for (let k = n - 1; k >= 0; k--) { const b = back[k], i = b.bE[j - b.e0]; out[k] = { t: (a + i * G) * .01, end: (a + j * G) * .01 }; if (k) { const p = back[k - 1]; j = p.bP[i - p.l1]; } } out.score = score; return out;
}

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, ''), SAME = { gonna: 'goingto', gon: 'gonna', em: 'them', cause: 'because', cuz: 'because', coz: 'because', til: 'until', ya: 'you', u: 'you', ur: 'your', yall: 'yall', n: 'and', da: 'the', dat: 'that', tha: 'the', imma: 'ima', nigga: 'nigga', niggas: 'niggas', aint: 'aint', whatchu: 'whatyou', okay: 'ok', yo: 'yo', wanna: 'wantto', gotta: 'gotto' };
const key = (s) => { const n = norm(s); return SAME[n] || n.replace(/ing$/, 'in'); };
/** 0 same word .. 1 nothing alike. */
export function unlike(a, b) { a = key(a); b = key(b); if (a === b) return 0; if (!a || !b) return 1; const m = a.length, n = b.length; if (Math.min(m, n) < 3 && a[0] !== b[0]) return 1; let p = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return Math.min(1, p[n] / Math.max(m, n) * 1.15); }
/**
 * Which heard word is which written word. Repeats and missing verses are normal, so gaps are cheap and only alike words pair up.
 * @returns {Int32Array} for each written word the index of the heard one, or -1
 */
export function pairWords(written, heard) {
  const n = written.length, m = heard.length, W = m + 1, D = new Float32Array((n + 1) * W), B = new Uint8Array((n + 1) * W), memo = new Map(), u = (a, b) => { const k = a + '\u0001' + b; let v = memo.get(k); if (v === undefined) memo.set(k, v = unlike(a, b)); return v; };
  for (let i = 1; i <= n; i++) { D[i * W] = i * .55; B[i * W] = 1; } for (let j = 1; j <= m; j++) { D[j] = j * .5; B[j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) { const c = u(written[i - 1], heard[j - 1]), a = D[(i - 1) * W + j - 1] + c * 1.25, b = D[(i - 1) * W + j] + .55, d = D[i * W + j - 1] + .5; const v = Math.min(a, b, d); D[i * W + j] = v; B[i * W + j] = v === a ? 0 : v === b ? 1 : 2; }
  const out = new Int32Array(n).fill(-1); for (let i = n, j = m; i > 0 || j > 0;) { const b = i && j ? B[i * W + j] : i ? 1 : 2; if (b === 0) { i--; j--; if (u(written[i], heard[j]) < .5) out[i] = j; } else if (b === 1) i--; else j--; } return out;
}
