/**
 * Words to sing along to, without a singer in the game. Pure: no DOM, no storage.
 *   Sheet = { v, source: 'tags'|'lrc'|'heard'|'none', lang, lines: [{ t, end, words: [{ t, end, text }] }] }     seconds of the song. No lines = nobody sings
 */
export const SHEET = 1; // raise it when stored sheets have to be made again
const clean = (s) => String(s ?? '').replace(/^[\s-]+|[\s-]+$/g, ''), sayable = (s) => /[\p{L}\p{N}]/u.test(s);
const pack = (lines, source, lang) => ({ v: SHEET, source: lines.length ? source || 'heard' : 'none', lang: lang || 'en', lines });

/** The lead voice of a VocalChart, its syllables put back together into words. Harmonies stay out: people on the sofa sing the tune. */
export function sheetOf(vocals) {
  const v = vocals?.voices?.[0], N = v?.notes || [], P = v?.phrases?.length ? v.phrases : N.length ? [{ first: 0, last: N.length - 1 }] : [], lines = [];
  for (const p of P) {
    const words = []; for (let i = Math.max(0, p.first); i <= p.last && i < N.length; i++) { const n = N[i], s = clean(n.text), w = words.at(-1), end = n.t + Math.max(.05, n.dur || 0); if (w && (n.join || !s)) { w.text += s; w.end = Math.max(w.end, end); } else if (s) words.push({ t: n.t, end, text: s }); }
    const W = words.filter(w => sayable(w.text)); if (W.length) lines.push({ t: W[0].t, end: W.at(-1).end, words: W });
  }
  return pack(lines, vocals?.lyrics, vocals?.lang);
}
/** Lyrics that came with the file (see vocals/chart/text/lrc.js). Lines without word times share their time out by length. null when the text has no times at all. */
export function sheetOfLyrics(L, source = 'tags') {
  if (!L?.lines?.length || L.timed === 'none') return null; const S = L.lines.filter(l => Number.isFinite(l.t)).sort((a, b) => a.t - b.t), lines = [];
  S.forEach((l, i) => {
    let W = []; const next = S.find((x, k) => k > i && x.t > l.t + .01)?.t ?? Infinity;
    if (l.words?.length) for (const w of l.words) { const s = clean(w.text), p = W.at(-1); if (w.join && p) { p.text += s; p.end = w.end ?? p.end; } else if (s) W.push({ t: w.t, end: w.end, text: s }); }
    else { const T = String(l.text || '').split(/\s+/).filter(sayable), size = (s) => s.length + 2, sum = T.reduce((a, s) => a + size(s), 0), len = Math.min((l.end ?? next) - l.t, sum * .085 + .6); let t = l.t; W = T.map(text => { const w = { t, text, end: t += len * size(text) / sum }; return w; }); }
    W = W.filter(w => sayable(w.text)); W.forEach((w, k) => { const lim = W[k + 1]?.t ?? next; w.end = Math.max(w.t + .05, Math.min(w.end ?? w.t + .12 + w.text.length * .07, lim)); }); if (W.length) lines.push({ t: W[0].t, end: W.at(-1).end, words: W });
  });
  return pack(lines, source, L.lang);
}

const HZ = 30, PIPS = 3, PIP = .55, REST = 4.5, GLIDE = 1.7, EASE = .42;
/**
 * One long line of text and the path the eye takes along it. Words keep their natural spacing, so fast parts stay readable; the strip runs faster instead.
 * @param {(text:string)=>number} measure width in the units of `em`   @returns {{lines, words, width, end, at(t): x, quiet(t): boolean}}
 *   lines: [{x, w, text, words}]  words: flat, in order [{t, end, x, w, text, line, pip?}]  at(t): the x that belongs at the "now" mark
 *   Before a line that follows a long rest stand three dots that light up one after the other: that is the count-in.
 */
export function engrave(sheet, { measure, em }) {
  const lines = [], words = [], S = sheet?.lines || []; let x = 0, before = -1e9;
  for (const l of S) {
    const rest = l.t - before > REST; x += lines.length ? em * (rest ? 3 : 1.3) : 0; const L = { x, w: 0, text: '', words: [], t: l.t, end: l.end }, k = lines.length, put = (w, o = {}) => { const a = L.text ? measure(L.text + ' ') : 0; L.text += (L.text ? ' ' : '') + w.text; const it = { t: w.t, end: w.end, text: w.text, x: x + a, w: measure(L.text) - a, line: k, ...o }; L.words.push(it); words.push(it); };
    if (rest) for (let i = PIPS; i > 0; i--) { const t = l.t - i * PIP; put({ t, end: t + PIP * .8, text: '•' }, { pip: true }); }
    for (const w of l.words) put(w); L.w = measure(L.text); x += L.w; lines.push(L); before = l.end;
  }
  if (!words.length) return { lines, words, width: 0, end: 0, at: () => 0, quiet: () => true };
  // Knots of the path: each word is passed while it is sung. In a rest the strip stands still, then moves up to the next words in time.
  const T = [], X = [], knot = (t, v) => { if (T.length && t <= T.at(-1)) { X[X.length - 1] = Math.max(X.at(-1), v); return; } T.push(t); X.push(v); };
  words.forEach((w, i) => { const p = words[i - 1]; if (p && w.t - p.end > GLIDE + .3) knot(w.t - GLIDE, p.x + p.w); knot(w.t, w.x); knot(Math.min(w.end, words[i + 1]?.t ?? w.end), w.x + w.w); });
  const from = T[0] - 1, n = Math.ceil((T.at(-1) + 1 - from) * HZ) + 1, raw = new Float64Array(n), sum = new Float64Array(n + 1), path = new Float32Array(n), r = Math.round(EASE * HZ);
  for (let i = 0, k = 0; i < n; i++) { const t = from + i / HZ; while (k < T.length - 1 && T[k + 1] <= t) k++; const a = T[k], b = T[k + 1]; raw[i] = t <= a || b === undefined ? X[k] : X[k] + (X[k + 1] - X[k]) * (t - a) / (b - a); sum[i + 1] = sum[i] + raw[i]; }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - r), b = Math.min(n - 1, i + r), e = Math.min(i - a, b - i); path[i] = (sum[i + e + 1] - sum[i - e]) / (2 * e + 1); } // evens out the pace without running late
  const at = (t) => { const f = (t - from) * HZ; if (f <= 0) return path[0]; if (f >= n - 1) return path[n - 1]; const i = f | 0; return path[i] + (path[i + 1] - path[i]) * (f - i); };
  /** Nothing to sing for a while: the strip may step aside. */
  const quiet = (t) => { let a = 0, b = lines.length; while (a < b) { const m = (a + b) >> 1; lines[m].t > t ? b = m : a = m + 1; } const last = lines[a - 1], next = lines[a]; return (!last || t > last.end + 1.5) && (!next || next.t - t > 5.5); };
  return { lines, words, width: x, end: words.at(-1).end, at, quiet };
}
