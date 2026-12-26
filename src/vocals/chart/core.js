import { ToRate } from './resample.js';
import { noiseFloor, trackPitch } from './pitch.js';
import { syllableOnsets, voiceFeatures } from './onsets.js';
import { curveOf, findKey, noteSpans, steady, tuning } from './notes.js';
import { cutPhrases, chooseStars, freestyle, rateVocals } from './phrases.js';
import { settle, speechFeatures, spokenness } from './speech.js';
import { secondVoices } from './harmony.js';
import { fromSound, fromWords, placeHeard, runsOf, wordsFromLines, wordsFromText } from './units.js';
/**
 * The voice of a song → a part to sing. No DOM: runs in a worker or in Node.
 *   const ear = new Ear({sampleRate}); ear.push(left, right)…; const H = ear.finish(); const vocals = writeVocals(H, {lyrics, heard, chart});
 * Everything runs on a 10 ms grid; frame i is centred on i * 10 ms of the song.
 */
export const VOCALS_VERSION = 4; // raise it when results change
const FR = 100, r3 = (x) => Math.round(x * 1000) / 1000, r2 = (x) => Math.round(x * 100) / 100;

/** Takes the voice in pieces, keeps it at 16 kHz mono (and the difference of the channels, where doubles and harmonies usually sit). */
export class Ear {
  constructor({ sampleRate, seconds = 60, stereo = true }) { this.mid = new ToRate(sampleRate, seconds); this.wide = stereo ? new ToRate(sampleRate, seconds) : null; this.sampleRate = sampleRate; this.n = 0; }
  push(l, r = null) { const n = l.length, m = new Float32Array(n); this.n += n; if (r) for (let i = 0; i < n; i++) m[i] = (l[i] + r[i]) * .5; else m.set(l); this.mid.push(m); if (this.wide) { const s = new Float32Array(n); if (r) for (let i = 0; i < n; i++) s[i] = (l[i] - r[i]) * .5; this.wide.push(s); } }
  /** mixLevel: loudness of the whole song (dB, one value per 100 ms), to tell a quiet voice from the leftovers of a loud band. */
  finish({ mixLevel = null, onProgress } = {}) { const x = this.mid.finish(), side = this.wide ? this.wide.finish() : null; this.mid = this.wide = null; return listen(x, { side, duration: this.n / this.sampleRate, mixLevel, onProgress }); }
}

/** x: 16 kHz mono. */
export function listen(x, { side = null, duration = x.length / 16000, mixLevel = null, onProgress } = {}) {
  const T = trackPitch(x, { onFrames: (p) => onProgress?.(p * .7, 'pitch') }), F = voiceFeatures(x, T.floor), n = Math.min(T.n, F.n), low = noiseFloor(F.loud), talk = new Uint8Array(n), push = new Float32Array(n); onProgress?.(.85, 'syllables');
  for (let i = 0; i < n; i++) { const l = F.loud[i], under = mixLevel && l < (mixLevel[Math.min(mixLevel.length - 1, Math.floor(i / 10))] ?? -90) - 30 ? 1 : 0; talk[i] = !under && l > low && (T.midi[i] > 0 || l > low + 7) ? 1 : 0; if (under) T.midi[i] = 0; }
  const runs = runsOf(talk); const on = new Uint8Array(n); for (const [a, b] of runs) on.fill(1, Math.round(a * FR), Math.round(b * FR)); for (let i = 0; i < n; i++) if (!on[i]) { talk[i] = 0; T.midi[i] = 0; } // clicks and crumbs are not a voice
  const onsets = syllableOnsets(F, T).filter(o => on[Math.min(n - 1, o.i + 3)]); let r = 0; for (const o of onsets) { while (r < runs.length && runs[r][1] < o.t) r++; o.fresh = r < runs.length && Math.abs(runs[r][0] - o.t) < .06; for (let k = -2; k <= 2; k++) if (push[o.i + k] !== undefined) push[o.i + k] = Math.max(push[o.i + k], Math.min(1.2, o.s) * (1 - Math.abs(k) * .22)); }
  for (const [a] of runs) { const i = Math.round(a * FR); if (push[i] < .7) push[i] = .7; } let voiced = 0; for (let i = 0; i < n; i++) if (T.midi[i]) voiced++;
  onProgress?.(1, 'heard'); return { x, side, duration, n, T, F, talk, push, runs, onsets, voiced: voiced / FR };
}

/**
 * @param H result of listen()  @param {{lyrics?: {source:'tags'|'lrc', data: import('./text/lrc.js').Lyrics}, heard?: {words:{t,end,text,p?}[], lang?:string}, chart?: object, lang?: string}} o
 * @returns {object|null} VocalChart (docs/BAND.md), null when nobody sings
 */
export function writeVocals(H, { lyrics = null, heard = null, chart = null, lang, debug } = {}) {
  const { duration } = H; if (H.voiced < 2.5 && !(H.runs.reduce((s, r) => s + r[1] - r[0], 0) > 6)) return null; const Q = H.Q ??= steady(H.T.midi), spoken = lang || lyrics?.data?.lang || heard?.lang || 'en';
  let words = null, source = 'none'; if (heard?.words?.length) heard = { ...heard, words: placeHeard(H, heard.words, duration, { lang: heard.lang || spoken }) }; if (lyrics?.data?.lines?.length) { const d = lyrics.data; words = d.timed === 'words' ? timedWords(d) : d.timed === 'lines' ? wordsFromLines(H, d, duration, { lang: spoken, heardWords: heard?.words }) : wordsFromText(H, d, duration, { lang: spoken, heardWords: heard?.words }); if (words?.length) source = lyrics.source; else words = null; }
  if (!words && heard?.words?.length) { words = heard.words; source = 'heard'; }
  const U = words ? withGaps(H, fromWords(H, words, { lang: spoken, reach: .1 })) : H.runs.flatMap(([a, b]) => fromSound(H, a, b)); if (!U.length) return null;
  const down = chart?.tempo?.beats?.filter((_, i) => i >= (chart.tempo.firstDownbeat || 0) && (i - (chart.tempo.firstDownbeat || 0)) % (chart.tempo.beatsPerBar || 4) === 0), cuts = cutPhrases(U, { bars: down });
  // pitch grid and key come from everything that is held; talk adds little to either
  const { tune, focus } = tuning(H.T.midi), rough = []; for (const [a, b] of cuts) rough.push(...sing(H, Q, U.slice(a, b + 1), { tune, key: null }).map(s => ({ ...s }))); const key = findKey(rough);
  const feats = cuts.map(([a, b]) => speechFeatures(Q, Math.round(U[a].t * FR), Math.round(U[b].end * FR), b - a + 1, { tune, key })), talks = settle(cuts.map(([a, b], i) => ({ p: spokenness(feats[i]), len: U[b].end - U[a].t, gap: i ? U[a].t - U[cuts[i - 1][1]].end : 9 })));
  const notes = [], phrases = []; cuts.forEach(([a, b], i) => { const list = U.slice(a, b + 1), N = talks[i] ? speak(H, Q, list) : voiceNotes(H, Q, list, { tune, key }); while (N.length > 1 && !N.at(-1).text && N.at(-1).dur < .1 && N.at(-1).kind === 'sung') N.pop(); /* a crumb at the end of a line */ if (!N.length) return; const first = notes.length; for (const q of N) { const p = notes.at(-1); if (p && q.t < p.t + p.dur) p.dur = r3(Math.max(.03, q.t - p.t)); notes.push(q); } const l = notes.at(-1); phrases.push({ t: r3(N[0].t), end: r3(l.t + l.dur), first, last: notes.length - 1, star: false }); }); if (!notes.length) return null; breathe(phrases, notes);
  chooseStars(phrases, notes, chart); const lead = { name: 'Lead', notes, phrases }, voices = [lead, ...secondVoices(H, lead, { tune, key })]; for (const v of voices.slice(1)) for (const p of v.phrases) p.star = false; const sung = notes.filter(q => q.kind === 'sung'), all = (sung.length ? voices.flatMap(v => v.notes.filter(q => q.kind === 'sung')) : notes).map(q => q.midi);
  if (debug) Object.assign(debug, { U, cuts, feats, talks, words, key, tune, focus, Q });
  return { version: VOCALS_VERSION, voices, lyrics: source, lang: words ? spoken : '', range: [Math.floor(Math.min(...all)), Math.ceil(Math.max(...all))], key: key.conf > .15 ? { root: key.root, mode: key.mode } : null, tune: r2(tune), spoken: r2(notes.filter(q => q.kind === 'spoken').length / notes.length), freestyle: freestyle(phrases, chart, duration), rating: rateVocals(phrases, notes) };
}
const timedWords = (d) => d.lines.flatMap(l => (l.words?.length ? l.words : [{ t: l.t, text: l.text }]).map((w, i, a) => ({ ...w, lineEnd: i === a.length - 1, whole: a.length > 1 && (!!w.join || !!a[i + 1]?.join), ...(l.back && { back: true }) })));

/** Sound the words do not cover: humming, ad-libs the recogniser missed. Loud and long enough to be meant, else left out. */
function withGaps(H, U) {
  const lv = H.F.loud, ref = []; for (const u of U) { let m = -99; for (let i = Math.round(u.t * FR); i < u.end * FR; i++) m = Math.max(m, lv[i] ?? -99); ref.push(m); } const s = ref.slice().sort((a, b) => a - b), usual = s[s.length >> 1] ?? -30, extra = [];
  const look = (a, b) => { for (const [x, y] of H.runs) { const p = Math.max(a, x), q = Math.min(b, y); if (q - p < .3) continue; let m = -99, v = 0; for (let i = Math.round(p * FR); i < q * FR; i++) { m = Math.max(m, lv[i]); if (H.T.midi[i]) v++; } if (m > usual - 9 && v / ((q - p) * FR) > .45) { const g = fromSound(H, p, q); if (g.length) g.at(-1).lineEnd = b - q > .4; extra.push(...g); } } };
  let at = 0; for (const u of U) { if (u.t - at > .34) look(at + .04, u.t - .05); at = Math.max(at, u.end); } look(at + .04, H.duration); return extra.length ? [...U, ...extra].sort((a, b) => a.t - b.t) : U;
}

/** Pitch spans of the units of one line. Every unit starts a note; a unit may hold several (a run on one vowel). */
function sing(H, Q, list, { tune, key }) {
  const a = Math.round(list[0].t * FR), b = Math.min(Q.length, Math.round(list.at(-1).end * FR) + 1), cuts = list.map(u => Math.round(u.t * FR)), out = []; const push = (i) => H.push[i] || 0;
  for (let i = a; i < b;) { if (!Q[i]) { i++; continue; } let j = i; while (j < b && Q[j]) j++; if (j - i >= 4) out.push(...noteSpans(Q, i, j, { tune, cuts: cuts.filter(c => c > i + 2 && c < j - 2), push, key, lam: 9 })); i = j; } return out;
}
function voiceNotes(H, Q, list, { tune, key }) {
  const S = sing(H, Q, list, { tune, key }), own = list.map(() => []); let k = 0; for (const s of S) { const mid = (s.a + Math.min(s.b, s.a + 12)) / 2 / FR; while (k + 1 < list.length && list[k + 1].t <= mid + .02) k++; own[k].push(s); }
  const out = []; list.forEach((u, i) => {
    const g = own[i]; if (!g.length) { const near = own[i + 1]?.[0] || own[i - 1]?.at(-1); if (!u.text) return; const pal = out.at(-1); if (u.end - u.t < .09 && pal && u.join) { pal.text += u.text; pal.dur = r3(u.end - pal.t); return; } out.push(note(u.t, u.end, near ? near.pitch : H.T.centre?.(Math.round(u.t * FR)) || 57, u.text, 'sung', u.join)); return; } // whispered: keep the word at its neighbour's pitch
    g.forEach((s, q) => { const late = s.a / FR - u.t, t = q ? s.a / FR : late > .06 ? s.a / FR - .06 : u.t, nx = g[q + 1], end = nx && nx.a - s.b < 8 ? nx.a / FR : Math.max(s.b / FR, Math.min(nx ? nx.a / FR : u.end, s.b / FR + .03)); /* from just before the vowel to where the voice stops */ if (end - t < .045) return; const semi = s.semi + tune, midi = Math.abs(s.pitch - semi) > .2 ? s.pitch : semi, c = curveOf(Q, { a: s.a, b: s.b }, midi), n = note(t, end, midi, q ? '' : u.text, 'sung', q ? true : u.join); if (c) { const d = s.a / FR - n.t; n.curve = c.map(([dt, v]) => [r3(dt + d), v]); } if (u.back) n.back = true; out.push(n); });
  }); return list.some(u => u.text) ? tails(out, Q) : crumbs(out);
}
/** With words, a note without text goes on with the vowel before it. It is a note of its own only when it moves to another pitch and stays there. */
function tails(N, Q) {
  const out = []; for (const n of N) { const p = out.at(-1); if (p && !n.text && n.t - p.t - p.dur < .06 && (Math.abs(n.midi - p.midi) < .6 || n.dur < .13)) { p.dur = r3(n.t + n.dur - p.t); const c = curveOf(Q, { a: Math.round(p.t * FR), b: Math.min(Q.length, Math.round((p.t + p.dur) * FR)) }, p.midi); if (c) p.curve = c; else delete p.curve; } else out.push(n); } return out;
}
/** Without words: a note too short to be sung at first sight goes to the neighbour it is closer to. */
function crumbs(N) {
  for (let i = 0; i < N.length; i++) { const n = N[i], p = N[i - 1], x = N[i + 1]; if (n.dur >= .12) continue; const a = p && n.t - p.t - p.dur < .04 ? Math.abs(p.midi - n.midi) : 99, b = x && x.t - n.t - n.dur < .04 ? Math.abs(x.midi - n.midi) : 99; if (Math.min(a, b) > 7) { if (n.dur < .07) N.splice(i--, 1); continue; } if (b <= a) { x.dur = r3(x.t + x.dur - n.t); if (x.curve) x.curve = x.curve.map(([d, v]) => [r3(d + x.t - n.t), v]); x.t = n.t; x.join = n.join; } else p.dur = r3(n.t + n.dur - p.t); N.splice(i--, 1); } return N;
}
/** Room to breathe and to look ahead: a line ends at least a fifth of a second before the next, but keeps most of its last note. */
function breathe(phrases, notes, gap = .2) { phrases.forEach((p, i) => { const l = notes[p.last], n = phrases[i + 1]; if (n) { const over = l.t + l.dur + gap - notes[n.first].t; if (over > 0) l.dur = r3(Math.max(Math.min(l.dur, .1), l.dur * .55, l.dur - over)); } p.end = r3(l.t + l.dur); if (l.curve) { l.curve = l.curve.filter(([d]) => d <= l.dur); if (l.curve.length < 2) delete l.curve; } }); }
/** Rap and talk: one bubble per word when the words are known, per syllable when not. Pitch only places the bubble. */
function speak(H, Q, list) {
  const g = []; for (const u of list) { if (u.join && u.text && g.length) { const w = g.at(-1); w.text += u.text; w.end = u.end; } else g.push({ ...u }); } const v = []; for (let i = Math.round(list[0].t * FR); i < list.at(-1).end * FR; i++) if (Q[i]) v.push(Q[i]); v.sort((a, b) => a - b); const mid = v[v.length >> 1] || H.T.centre?.(Math.round(list[0].t * FR)) || 52;
  return g.map(w => { let s = 0, n = 0; for (let i = Math.round(w.t * FR); i < w.end * FR; i++) if (Q[i]) { s += Q[i]; n++; } const q = note(w.t, Math.max(w.end, w.t + .06), Math.max(mid - 4, Math.min(mid + 4, n ? s / n : mid)), w.text, 'spoken', false); if (w.back) q.back = true; return q; });
}
const note = (t, end, midi, text, kind, join) => ({ t: r3(t), dur: r3(end - t), midi: r2(midi), text: text || '', kind, join: !!join });
