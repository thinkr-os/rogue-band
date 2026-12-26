import { lowerBound } from '../../analysis/dsp.js';
import { steady } from './notes.js';
import { syllabify, spokenWeight } from './text/syllables.js';
import { layOut, pairWords, syllableList } from './text/align.js';
/**
 * Units = what one mouth movement makes: a syllable with a start, an end and maybe a text. {t, end, text, join, word, lineEnd, wordEnd, back}
 * They come from words with times, from lines with times, from words without times, or from the sound alone.
 */
const FR = 100;

/** Stretches where the voice is heard: [[from, to] seconds]. */
export function runsOf(talk, gap = 18, least = 7) { const R = []; for (let i = 0; i < talk.length;) { if (!talk[i]) { i++; continue; } let j = i; while (j < talk.length && talk[j]) j++; if (R.length && i - R.at(-1)[1] < gap) R.at(-1)[1] = j; else R.push([i, j]); i = j; } return R.filter(r => r[1] - r[0] >= least).map(([a, b]) => [a / FR, b / FR]); }
/** Syllables from the sound: one per onset, nothing shorter than a syllable can be. */
export function fromSound(H, from, to) {
  const O = H.onsets, U = []; let k = lowerBound(O, from - .05, o => o.t); const at = [from]; for (; k < O.length && O[k].t < to - .05; k++) { if (O[k].t - at.at(-1) < .075) { if (at.length === 1 && O[k].t - from < .075) at[0] = Math.max(from - .03, O[k].t); continue; } if (O[k].s > (holds(H.Q ??= steady(H.T.midi), O[k].i) ? .85 : .5)) at.push(O[k].t); }
  at.forEach((t, i) => { const end = soundEnd(H, t, at[i + 1] ?? to); if (end - t >= .05 && heard(H, t, end) > .35) U.push({ t, end, text: '', join: false, wordEnd: true }); }); return U;
}
/** The same pitch before and after, without a break: here only a clear attack is a new syllable, the rest is a held note that swells or shakes (measured on 10 songs with known word times: test/vocals-chart-quality.mjs none). */
function holds(Q, i) { const a = [], b = []; for (let k = Math.max(0, i - 12); k < i - 2; k++) if (Q[k]) a.push(Q[k]); for (let k = i + 4; k < i + 14; k++) if (Q[k]) b.push(Q[k]); return a.length > 5 && b.length > 5 && Math.abs(a.sort((x, y) => x - y)[a.length >> 1] - b.sort((x, y) => x - y)[b.length >> 1]) < .7; }
const heard = (H, a, b) => { let v = 0, n = 0; for (let i = Math.round(a * FR); i < b * FR; i++) { v += H.talk[i] || 0; n++; } return n ? v / n : 0; };
/** Where the sound that starts at t stops, at the latest at `to`; breaths of 90 ms do not end it. */
function soundEnd(H, t, to) { let q = 0, last = Math.round(t * FR) + 4; const z = Math.min(H.talk.length, Math.round(to * FR)); for (let i = Math.round(t * FR); i < z; i++) { if (H.talk[i]) { q = 0; last = i + 1; } else if (++q > 9) break; } return Math.min(to, last / FR); }

/** Moves a start to the nearest audible syllable start. Far or faint ones count less. */
function snap(H, t, lo, hi, reach) {
  const O = H.onsets; let best = t, v = .32; for (let k = lowerBound(O, Math.max(lo, t - reach), o => o.t); k < O.length && O[k].t <= Math.min(hi, t + reach); k++) { const s = Math.min(1.1, O[k].s) - Math.abs(O[k].t - t) / reach * .75 + (O[k].fresh ? .35 : 0); if (s > v) { v = s; best = O[k].t; } } return best;
}
/** Words with times → units. reach: how far a start may be off (seconds). */
export function fromWords(H, words, { lang = 'en', reach = .12 } = {}) {
  const W = words.filter(w => w.text && /[\p{L}\p{N}]/u.test(w.text)).map(w => ({ ...w })).sort((a, b) => a.t - b.t), U = [];
  for (let i = 0; i < W.length; i++) { const w = W[i], p = W[i - 1], n = W[i + 1]; w.t = snap(H, w.t, p ? p.t + .05 : 0, n ? n.t - .04 : 1e9, reach); if (p && w.t < p.t + .05) w.t = p.t + .05; }
  for (let i = 0; i < W.length; i++) {
    const w = W[i], n = W[i + 1], stop = Math.min(n ? n.t : 1e9, w.t + 8), least = Math.min(stop, w.t + .07 * spokenWeight(w.text, lang)); let end = soundEnd(H, w.t, stop); if (w.end && !w.join) { const lim = Math.max(w.end + (n && n.t - w.end < .12 ? .12 : .6), least); if (end > lim && soundEnd(H, w.end, stop) > lim && valley(H, w.end, lim)) end = Math.min(end, valley(H, w.end, lim)); } end = Math.max(end, least); w.end = end;
    const parts = w.whole ? [w.text] : syllabify(w.text, lang), K = parts.length, cuts = inner(H, w.t, end, parts); for (let k = 0; k < K; k++) U.push({ t: cuts[k], end: k + 1 < K ? cuts[k + 1] : end, text: parts[k], join: k > 0 || !!w.join, word: i, wordEnd: k === K - 1 && !n?.join, lineEnd: k === K - 1 && !!w.lineEnd, ...(w.back && { back: true }), ...(w.p !== undefined && { p: w.p }) });
  } return U;
}
/** First clear dip in loudness in [a, b], where a new sound without words may begin. */
function valley(H, a, b) { const s = H.F.sonor; let lo = 9, at = 0; for (let i = Math.round(a * FR); i < b * FR; i++) { if (s[i] < lo) { lo = s[i]; at = i; } if (lo < .5 && s[i] > lo + .45) return at / FR; } return 0; }
/** Starts of the syllables inside one word: detected onsets matched to where they should be by length. */
function inner(H, a, b, parts) {
  const K = parts.length, L = b - a, out = [a]; if (K === 1) return out; const w = parts.map(p => .6 + .16 * p.replace(/[^\p{L}]/gu, '').length), all = w.reduce((s, x) => s + x, 0) + .0, O = H.onsets, C = []; for (let k = lowerBound(O, a + .045, o => o.t); k < O.length && O[k].t < b - .045; k++) C.push(O[k]); let acc = 0; const want = w.slice(0, -1).map(x => a + L * Math.min(.92, (acc += x) / all));
  const m = C.length, D = Array.from({ length: K }, () => new Float64Array(m + 1).fill(1e9)), B = Array.from({ length: K }, () => new Int32Array(m + 1)); D[0][0] = 0; const unit = Math.max(.05, L / K); for (let k = 1; k < K; k++) for (let j = 0; j <= m; j++) { let v = 1e9, f = 0; const skip = D[k - 1][j] + 1.05; if (skip < v) { v = skip; f = -1 - j; } for (let i = 0; i < j; i++) { const q = D[k - 1][i] + Math.abs(C[j - 1].t - want[k - 1]) / unit * 1.1 - Math.min(.6, C[j - 1].s * .5) + .3; if (q < v) { v = q; f = i; } } D[k][j] = v; B[k][j] = f; }
  let j = 0; for (let i = 1; i <= m; i++) if (D[K - 1][i] < D[K - 1][j]) j = i; const cut = new Array(K).fill(0); for (let k = K - 1; k > 0; k--) { const f = B[k][j]; if (f < 0) { cut[k] = 0; j = -1 - f; } else { cut[k] = C[j - 1].t; j = f; } }
  for (let k = 1; k < K; k++) if (!cut[k]) { let z = k; while (z < K && !cut[z]) z++; const t0 = out[k - 1], t1 = z < K ? cut[z] : b, s = w.slice(k - 1, z).reduce((q, x) => q + x, 0); cut[k] = t0 + (t1 - t0) * w[k - 1] / s; out[k] = cut[k]; } else out[k] = Math.max(cut[k], out[k - 1] + .03); return out;
}

/**
 * Words the recogniser heard, put where the sound is. It names the words well but not their place: the first word after a breath is often reported right
 * before the breath, and a word may start in silence. So all words are laid over the voice again, each held near its reported time, and a line may only
 * go on after a breath. Lines are seen by full stops and capital letters.
 */
export function placeHeard(H, words, duration, { lang = 'en', soft = .12, band = 3.2, lead = .2, hold = .7, bare = .02 } = {}) {
  const W = words.filter(w => w.text && /[\p{L}\p{N}]/u.test(w.text)).map(w => ({ ...w })).sort((a, b) => a.t - b.t); if (W.length < 2) return W; let line = 0;
  W.forEach((w, i) => { const p = W[i - 1]; if (p && (p.lineEnd || startsLine(w.text, p.text, lang))) { line++; p.lineEnd = true; } w.line = line; });
  // the held end of the line before is often counted to the first word of the next, or to a little word before it: those start a word's length before the word that follows.
  // Where the voice rests between the two, the sound after the rest tells: with room before the second word somebody sings there, without it the word was the end of its line
  const T = W.map(w => w.t), long = (w) => .18 * (syllabify(w.text, lang).length - 1), little = (w) => LITTLE.has(w.text.toLowerCase().replace(/[^\p{L}]/gu, ''));
  for (let i = W.length - 2; i >= 0; i--) {
    const w = W[i], n = W[i + 1]; if (n.line !== w.line) continue; const opens = W[i - 1]?.line !== w.line, back = resumes(H, w.t + .1, T[i + 1]), room = T[i + 1] - back;
    if (T[i + 1] > n.t + .4 && !(back && opens && !(room > .15 && n.t - w.t < .6))) { if (back && room > .15 && n.t - w.t < .6 && (opens || little(w))) T[i] = Math.max(w.t, back, T[i + 1] - lead - long(w)); } // the next word went over the rest: so does what belongs to it
    else if (opens || n.t - w.t > hold && (!back ? little(w) : little(w) ? room > .12 : room > .25 && soundEnd(H, w.t, back) - w.t < .3)) T[i] = Math.max(w.t, n.t - lead - long(w));
  }
  const S = syllableList(W, lang), about = new Float64Array(S.length), anchors = new Map(); S.forEach((s, i) => { const w = { ...W[s.word], t: T[s.word] }, n = W[s.word + 1], L = Math.min(Math.max(.08 * s.n, (n ? n.t : w.end) - w.t), .45 * s.n); about[i] = w.t + L * s.i / s.n; if (!s.i) anchors.set(i, { t: w.t, soft, late: soft, cap: w.t === W[s.word].t && n && n.t - w.t < hold ? 9 : 2.5 }); });
  const P = layOut(H, S, 0, duration, { anchors, about, band, bare }), at = []; S.forEach((s, i) => { if (!s.i) at[s.word] = P[i].t; }); return stranded(H, W.map((w, i) => ({ ...w, t: at[i], end: Math.max(at[i] + .04, w.end + at[i] - w.t) })));
}
/** When the voice comes back after its last rest in [a, b], 0 = it does not rest. */
function resumes(H, a, b) { let t = 0; for (let k = 1; k < H.runs.length && H.runs[k][0] < b; k++) if (H.runs[k][0] > a && H.runs[k - 1][1] > a - .3) t = H.runs[k][0]; return t; }
/** Words that open a line or lean on the next word, and are hardly ever held at the end of one. */
const LITTLE = new Set(("i a an and the but or so to in on of at if as we he she it its my your our his her for with from that this than then when where what who how there im ive ill id youre were theyre dont cant oh yeah just not no is was be are can could would should will do did have has had " +
  "ich und der die das den dem ein eine einen er sie es wir ihr du mein dein sein in im am an auf aus zu zum von mit für wie was wenn dass doch aber so ist bin hab war nicht kein " + "yo y el la los las un una de del en con por para que qué si mi tu su se me te le lo no es a al o pero como cuando " +
  "je tu il elle on nous vous le la les un une des de du et mais ou à au en dans sur pour par que qui si mon ma mes ton ta tes son sa ses jai cest quand comme pas ne est").split(' '));
/** "… you were gone And | it's": the first word of a line, still sitting on the held end of the line before. It moves over the breath to its own line; where that begins with one long sound the two words share it, and without any sound for it the word goes. */
function stranded(H, W) {
  const out = []; W.forEach((w, i) => {
    const p = W[i - 1], n = W[i + 1]; if (!p || !n || p.line === w.line || n.line !== w.line || w.lineEnd) return out.push(w); const stop = soundEnd(H, w.t, n.t); if (n.t - stop < .45 || w.t - soundEnd(H, p.t, w.t) > .1) return out.push(w);
    const run = H.runs.find(r => r[0] <= n.t + .05 && r[1] > n.t); if (!run) return; const from = Math.max(run[0], stop), nn = W[i + 2]; if (n.t - from >= .09) return out.push({ ...w, t: from, end: n.t }); const room = Math.min(nn ? nn.t : n.end, soundEnd(H, n.t, nn ? nn.t : n.end)) - n.t, need = .2 * spokenWeight(n.text); if (room < need + .14) return; const cut = Math.min(.22, room * .4); out.push({ ...w, t: n.t, end: n.t + cut }); n.t += cut;
  }); return out;
}
/** A capital letter in the middle of the text begins a new line. Not in German, where every noun has one, and not for "I". */
const startsLine = (s, before, lang) => lang !== 'de' && /^\p{Lu}/u.test(s) && !/^(I|I['’]\w+)$/.test(s) && /^\p{Ll}/u.test(before);

const plain = (lines) => { const W = []; lines.forEach((l, k) => { const g = l.text.split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)); g.forEach((text, i) => W.push({ text, line: k, lineEnd: i === g.length - 1, ...(l.back && { back: true }) })); }); return W; };
const toWords = (W, S, at) => { const out = W.map(w => ({ ...w })); S.forEach((s, i) => { const w = out[s.word]; if (!s.i) w.t = at[i].t; w.end = at[i].end; (w.syl ??= []).push(at[i].t); }); return out.filter(w => w.t !== undefined); };

/**
 * Lines with times (an ordinary .lrc) → words with times. The stamps of such files are up to half a second off, each line by itself and often the whole
 * file. So all words are laid over the voice at once, with the stamps only as a hint; how far the lines then moved in general is the error of the file,
 * and a second pass with the corrected hints settles the words. null: these are not the words of this recording.
 */
export function wordsFromLines(H, lyrics, duration, { lang = 'en', heardWords = null } = {}) {
  const lines = lyrics.lines.filter(l => l.t < duration && /[\p{L}\p{N}]/u.test(l.text)); if (!lines.length || !belongs(H, lines)) return null; let shift = 0, words = null;
  const W = plain(lines), S = syllableList(W, lang), first = new Map(), pairs = heardWords?.length ? anchorsFrom(W, heardWords, (w) => lines[w.line].t) : null; S.forEach((s, i) => { if (!s.i && !first.has(W[s.word].line)) first.set(W[s.word].line, i); });
  const need = lines.map(() => 0), talk = (a, b) => { let v = 0; for (let i = Math.max(0, Math.round(a * FR)); i < b * FR && i < H.talk.length; i++) v += H.talk[i]; return v / FR; }; S.forEach(s => { need[W[s.word].line] += s.len; });
  for (const [soft, band] of pairs ? [[.35, 1.6]] : [[.5, 1.8], [.3, 1.2]]) {
    const about = new Float64Array(S.length), anchors = new Map(); let line = -1, acc = 0, L = 1; S.forEach((s, i) => { const k = W[s.word].line; if (k !== line) { line = k; acc = 0; const a = lines[k].t + shift, b = (lines[k + 1]?.t ?? lines[k].end ?? a + need[k] * 2) + shift; L = Math.min(Math.max(.3, b - a), need[k] * 2.4, Math.max(need[k] * .5, talk(a, b) * 1.15)); } about[i] = lines[k].t + shift + L * acc / need[k]; acc += s.len; s.rate = Math.max(.45, Math.min(2.6, L / need[k])); });
    for (const [k, i] of first) anchors.set(i, { t: lines[k].t + shift, soft }); if (pairs) S.forEach((s, i) => { const h = !s.i && pairs.get(s.word); if (h) { anchors.set(i, { t: h.t, w: 14 }); about[i] = h.t; } });
    const P = layOut(H, S, 0, duration, { anchors, about, band }); if (!pairs) { const off = [...first].map(([k, i]) => P[i].t - lines[k].t).sort((x, y) => x - y), m = off[off.length >> 1]; shift = off.length > 5 ? Math.max(-1.5, Math.min(1.5, m)) : 0; } words = toWords(W, S, P);
  } return words;
}
/** Is there a voice where the lines are? */
function belongs(H, lines) { const end = H.talk.length / FR; let q = 0; for (const l of lines) q += l.t < end && Math.max(heard(H, l.t - .4, l.t + .8), heard(H, l.t, l.t + 1.6)) > .3 ? 1 : 0; return q / lines.length > .6; }
/** Written words that the recogniser also heard: word index → {t}. */
function anchorsFrom(W, heard, about = null) { const at = pairWords(W.map(w => w.text), heard.map(h => h.text)), M = new Map(); at.forEach((h, i) => { if (h < 0) return; const x = heard[h]; if (about && Math.abs(x.t - about(W[i])) > 12) return; M.set(i, x); }); return M; }
/**
 * Words without any times. With a recogniser its words are the anchors and the text corrects its spelling; without one the whole song is laid out at once,
 * verse by verse between the long breaks. null when the text does not fit the song.
 */
export function wordsFromText(H, lyrics, duration, { lang = 'en', heardWords = null } = {}) {
  const W = plain(lyrics.lines); if (W.length < 3) return null; const S = syllableList(W, lang), need = S.reduce((s, x) => s + x.len, 0), R = H.runs; if (!R.length) return null; let talk = 0; for (const [a, b] of R) talk += b - a;
  if (heardWords?.length) {
    const M = anchorsFrom(W, heardWords); if (M.size < Math.min(W.length, heardWords.length) * .3) return null; const out = [], first = []; S.forEach((s, i) => { if (!s.i) first[s.word] = i; });
    // between two anchors the unheard words share the time; a stretch with nothing to hold on to is left out rather than guessed
    let prev = -1; const idx = [...M.keys()].sort((a, b) => a - b); const span = (a, b, t0, t1) => { if (a >= b) return; const list = W.slice(a, b), s = syllableList(list, lang), n = s.reduce((q, x) => q + x.len, 0); let v = 0; for (const [x, y] of R) v += Math.max(0, Math.min(y, t1) - Math.max(x, t0)); if (v < n * .3 || (b - a > 24 && v > n * 3)) return; const p = layOut(H, s, t0, Math.min(t1, t0 + Math.max(n * 3 + 2, 4))); out.push(...toWords(list, s, p)); };
    for (const i of idx) { const h = M.get(i), p = prev >= 0 ? M.get(prev) : null; if (p && h.t <= p.t) { M.delete(i); continue; } if (p) span(prev + 1, i, p.end, h.t); else span(0, i, Math.max(0, h.t - need / S.length * 1.6 * syllableList(W.slice(0, i), lang).length - 1), h.t); out.push({ ...W[i], t: h.t, end: h.end, p: h.p }); prev = i; } if (prev >= 0) { const p = M.get(prev); span(prev + 1, W.length, p.end, Math.min(duration, p.end + need / S.length * 2.2 * syllableList(W.slice(prev + 1), lang).length + 3)); } return out;
  }
  if (talk < need * .4 || talk > need * 4.5) return null; const to = R.at(-1)[1] + .2, at = layOut(squeeze(H, R), S, 0, squeezed(R), { band: Math.max(12, squeezed(R) * .16) }); if (!at.length || at.score < -.2) return null; const un = unsqueeze(R); return toWords(W, S, at.map(s => ({ t: un(s.t), end: Math.min(to, un(s.end - .005) + .005) }))); 
}
/** The song without its long breaks, so a two-minute solo does not pull the words out of place. Up to 0.7 s of each break stays, to show that there was one. */
const KEEP = .7; const pieces = (R) => { const P = []; let o = 0; for (let i = 0; i < R.length; i++) { const a = i ? Math.max(R[i][0] - KEEP / 2, (R[i - 1][1] + R[i][0]) / 2) : Math.max(0, R[i][0] - KEEP / 2), b = i + 1 < R.length ? Math.min(R[i][1] + KEEP / 2, (R[i][1] + R[i + 1][0]) / 2) : R[i][1] + KEEP / 2, A = Math.round(a * FR), B = Math.round(b * FR); P.push([A, B, o]); o += B - A; } P.total = o; return P; };
const squeezed = (R) => pieces(R).total / FR;
function squeeze(H, R) { const P = pieces(R), n = P.total, cut = (x, T = Float32Array) => { const o = new T(n + 1); for (const [a, b, at] of P) o.set(x.subarray(a, Math.min(b, x.length)), at); return o; }; return { talk: cut(H.talk, Uint8Array), push: cut(H.push), F: { n, hiss: cut(H.F.hiss), sonor: cut(H.F.sonor) } }; }
function unsqueeze(R) { const P = pieces(R); return (t) => { const f = t * FR; let k = 0; while (k + 1 < P.length && P[k + 1][2] <= f) k++; return (P[k][0] + f - P[k][2]) / FR; }; }
