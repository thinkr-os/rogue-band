import { back, cut, halves, windows } from './chunks.js';
import { logMel } from './mel.js';
import { looping } from './whisper.js';
import { wordsOf } from './script.js';
/**
 * A whole voice → words with times. Every window is heard once; one that came out as nonsense (stuck in a loop, very unsure, or far too few words for so much
 * voice) is heard again in two halves, and dropped or kept as it was when that does not help. No words are better than wrong words.
 * @param net a loaded Whisper  @param {Float32Array} x the voice, 16 kHz mono  @param {[number, number][]} runs where somebody is heard, seconds
 * @returns {Promise<{words: {t, end, text, p, lineEnd?}[], lang: string}|null>} null when stopped
 */
export async function hearVoice(net, x, runs, { vocab, lang = null, run = {}, onProgress } = {}) {
  let todo = windows(x, runs).map(w => ({ w, again: 0 })), done = 0, all = todo.length; const words = [], notes = []; let tongue = lang;
  /** A finished window hands its words up. Halves wait for each other; they replace what was heard in one piece when they bring clearly more. */
  const give = (q, list) => { const p = q.parent; if (!p) { words.push(...list); return; } p.kids.push(...list); if (--p.open) return; give(p, p.loop ? (p.kids.length ? p.kids : p.first) : p.kids.length > p.first.length * 1.2 + 1 ? p.kids : p.first); };
  while (todo.length) {
    const now = todo.splice(0, net.B), mels = []; for (const { w } of now) { mels.push(logMel(cut(x, w))); await run.gate?.(); if (run.stop?.()) return null; }
    const got = await net.hear(mels, { lang: tongue, run, lengths: now.map(q => q.w.length), onStep: (p) => onProgress?.((done + p * now.length) / all) }); if (!got) return null; tongue ??= net.lang;
    got.forEach((r, i) => {
      const q = now[i], { w, again } = q, n = r.tokens.length, sure = r.logp.reduce((s, v) => s + v, 0) / Math.max(1, r.logp.length), stuck = looping(r.tokens), voice = voiced(w, runs), nothing = !n || r.silence > .6 && sure < -.6; notes.push({ pieces: w.pieces, length: w.length, tokens: r.tokens.slice(), sure, stuck, silence: r.silence, again });
      // six pieces for ten seconds of rap: the net gave up on a dense hook. Slow singing has more than one piece a second
      const thin = voice > 5 && (n < voice * 1.1 || sure < -.7), h = again < 2 && (stuck || sure < -1.1 || thin) ? halves(x, w) : [];
      if (stuck) r.tokens.length = Math.max(0, n - Math.max(24, stuck * 5) + stuck); const list = nothing || sure < -1.6 || !r.tokens.length ? [] : wordsOf(r, { length: w.length, vocab, lang: tongue, heads: net.cfg.align.length }).map(q => { const t = back(w, q.t); return { ...q, t, end: Math.max(t + .04, back(w, q.end)) }; });
      if (!h.length) return give(q, list); all += h.length; q.kids = []; q.open = h.length; q.first = sure < -1.1 ? [] : list; q.loop = !!stuck; todo.push(...h.map(w => ({ w, again: again + 1, parent: q })));
    }); done += now.length; onProgress?.(done / all);
  } words.sort((a, b) => a.t - b.t); return { words: invented(words, runs), lang: tongue || 'en', notes };
}
/** Seconds of voice in a window. */
const voiced = (w, runs) => { let s = 0; for (const p of w.pieces) for (const [a, b] of runs) s += Math.max(0, Math.min(b, p.to) - Math.max(a, p.from)); return s; };
/** Words where nobody is heard, and the polite phrases the net learned from subtitles of silent film ends. */
function invented(words, runs) {
  const near = (w) => runs.some(([a, b]) => w.t < b + .25 && w.end > a - .25), out = words.filter(near), line = (i, n) => out.slice(i, i + n).map(w => w.text.toLowerCase().replace(/[^\p{L} ]/gu, '')).join(' ');
  for (const s of ['thank you', 'thanks for watching', 'thank you for watching', 'please subscribe', 'subtitles by the amaraorg community', 'untertitel der amaraorgcommunity']) { const n = s.split(' ').length; for (let i = 0; i + n <= out.length; i++) if (line(i, n) === s && out.slice(i, i + n).reduce((q, w) => q + w.p, 0) / n < .6 && (out[i].t - (out[i - 1]?.end ?? -9) > 1 || !i) && ((out[i + n]?.t ?? 1e9) - out[i + n - 1].end > 1)) out.splice(i--, n); } return out;
}
