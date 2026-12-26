import { bisect, clamp } from '../../core/math.js';
import { RNote } from '../notes.js';
import { ADLIB, FREESTYLE, SPOKEN, VOCAL_SCORE } from './tuning.js';

const REST = .8, MAX_VOICES = 3;   // a gap this long parts two lines when the chart names none (the lane does the same)
/** One syllable to sing or say. What the voice did with it is written here while the line runs. */
class Tone {
  constructor(n, voice) {
    this.t = n.t; this.dur = Math.max(.05, +n.dur || .12); this.end = n.t + this.dur; this.midi = +n.midi || 0; this.text = String(n.text ?? ''); this.join = !!n.join; this.voice = voice;
    this.spoken = n.kind === 'spoken' || !(n.midi > 0); this.curve = Array.isArray(n.curve) && n.curve.length ? n.curve : null; this.ci = 0; this.weight = 0; this.reset();
  }
  reset() { this.got = this.fine = this.liveFine = this.lean = this.held = this.air = this.cents = this.sung = this.high = this.base = this.live = 0; this.from = -1; this.share = 0; this.word = null; this.skip = false; }
  cut(e) { this.end = Math.max(this.t + .04, e); this.dur = this.end - this.t; }
  /** Pitch to sing at time t: the note with its slides. */
  pitchAt(t) {
    const c = this.curve; if (c === null) return this.midi; const dt = t - this.t, n = c.length; let i = this.ci; if (i >= n || c[i][0] > dt) i = 0; while (i + 1 < n && c[i + 1][0] <= dt) i++; this.ci = i;
    const a = c[i], b = c[i + 1]; if (dt <= a[0] || !b) return this.midi + a[1] / 100; return this.midi + (a[1] + (b[1] - a[1]) * (dt - a[0]) / Math.max(1e-4, b[0] - a[0])) / 100;
  }
}
/** A spoken word: its syllables, when it starts, and how far off it was said. */
class Word {
  constructor(tone) { this.t = tone.t; this.end = tone.end; this.tones = [tone]; this.weight = 0; this.dense = false; this.reset(); }
  reset() { this.off = NaN; this.near = 9; this.on = 0; this.share = 0; }
}

/**
 * One line of the song at run time. To the rest of the engine it is a note: it has a state, a phrase, a fever and a par, and it is hit or missed once,
 * when its last words can have arrived. `ways` are the tunes that count for it: the lead, and each harmony with the lead filling its rests.
 */
export class Line extends RNote {
  constructor(t, end, tones, index) {
    super(t, end - t, 0, 0); this.end = end; this.tones = tones; this.index = index; this.star = false; this.text = lineText(tones);
    this.ways = [{ voice: tones[0].voice, tones, i: 0 }]; this.words = []; this.size = 1; this.reset();
  }
  reset() { this.pct = 0; this.verdict = ''; this.way = 0; this.fills = [0]; this.open = false; this.fill = 0; this.attacks = []; this.points = 0; this.late = 0; this.first = -1; for (const w of this.ways) { w.i = 0; for (const x of w.tones) x.reset(); } for (const w of this.words) w.reset(); }
  get spoken() { return this.words.length > 0 && this.saidShare > .5; }
}
export const lineText = (tones) => tones.reduce((s, n) => { const t = n.text.replace(/^[\s-]+|[\s-]+$/g, ''); return !t ? s : n.join || !s ? s + t : `${s} ${t}`; }, '');

/** One voice of a chart, whatever state it is in: sorted, one note at a time, every note in a line. */
function readVoice(v, index) {
  const tones = (v?.notes || []).filter(n => Number.isFinite(n?.t)).map(n => new Tone(n, index)).sort((a, b) => a.t - b.t); for (let i = 0; i + 1 < tones.length; i++) if (tones[i].end > tones[i + 1].t) tones[i].cut(tones[i + 1].t);
  let ph = (v?.phrases || []).filter(p => p?.end > p?.t).map(p => ({ t: p.t, end: p.end, star: !!p.star, tones: [] })).sort((a, b) => a.t - b.t);
  if (!ph.length) for (const n of tones) { const p = ph[ph.length - 1]; if (p && n.t - p.end < REST) p.end = n.end; else ph.push({ t: n.t, end: n.end, star: false, tones: [] }); }
  for (const n of tones) { let k = Math.max(0, bisect(ph, n.t + .02, p => p.t)); if (ph[k + 1] && ph[k].end < n.t && ph[k + 1].t - n.t < n.t - ph[k].end) k++; ph[k].tones.push(n); }
  return ph.filter(p => p.tones.length).map(p => ({ t: p.tones[0].t, end: p.tones[p.tones.length - 1].end, star: p.star, tones: p.tones }));
}
/** True when somebody can sing this song. */
export const singable = (chart) => (chart?.vocals?.voices || []).some(v => v?.notes?.some(n => Number.isFinite(n?.t)));

/**
 * The lines of a song for one singer. `voice` 'any': the lead's lines, and whoever sings a harmony instead is just as right.
 * A number: that voice alone, for somebody who wants to sing backing vocals and nothing else.
 */
export function buildLines(chart, { voice = 'any' } = {}) {
  const all = (chart.vocals?.voices || []).slice(0, MAX_VOICES).map(readVoice), first = all.findIndex(v => v.length); if (first < 0) return [];
  const own = voice === 'any' || !all[voice]?.length ? first : voice, lines = all[own].map((p, i) => { const l = new Line(p.t, p.end, p.tones, i); l.star = p.star; return l; });
  if (!lines.some(l => l.star)) for (const w of chart.phrases || []) { const l = lines.find(l => overlap(l, w) > .5 * Math.min(l.end - l.t, w.end - w.t)); if (l) l.star = true; }   // a tune nobody marked shares the band's Villainy phrases
  if (voice === 'any') for (let v = 0; v < all.length; v++) if (v !== own) for (const l of lines) addHarmony(l, all[v], v);
  let sum = 0; for (const l of lines) {
    for (const w of l.ways) for (const x of w.tones) x.weight = .06 + Math.min(x.dur, 1.6);
    makeWords(l); const sung = l.tones.reduce((s, x) => s + (x.spoken ? 0 : x.weight), 0), said = l.words.reduce((s, w) => s + w.weight, 0); l.saidShare = said / Math.max(1e-6, said + sung); l.weight = sung + said; sum += l.weight;
    l.count = Math.max(VOCAL_SCORE.minCount, Math.round(l.weight * VOCAL_SCORE.worth));
  }
  const mean = sum / Math.max(1, lines.length); for (const l of lines) l.size = clamp(l.weight / mean, .25, 2.2); return lines;
}
const overlap = (a, b) => Math.min(a.end, b.end) - Math.max(a.t, b.t);
/** The harmony's notes during this line, with the lead where the harmony rests. Not worth offering when it sings less than a third of it or the same notes. */
function addHarmony(line, phrases, voice) {
  const h = []; for (const p of phrases) if (p.end > line.t - .3 && p.t < line.end + .3) for (const n of p.tones) if (!n.spoken && n.end > line.t - .3 && n.t < line.end + .3) h.push(new Tone(n, voice));
  const sung = line.tones.filter(n => !n.spoken), own = h.reduce((s, n) => s + n.dur, 0), lead = sung.reduce((s, n) => s + n.dur, 0); if (!h.length || own < lead * .34) return;
  if (h.every(n => sung.some(x => overlap(x, n) > n.dur * .5 && Math.abs(fold(x.midi - n.midi)) < .5))) return;
  const rest = line.tones.filter(n => n.spoken || !h.some(x => overlap(x, n) > n.dur * .4)).map(n => n.spoken ? n : new Tone(n, n.voice));
  line.ways.push({ voice, tones: [...h, ...rest].sort((a, b) => a.t - b.t), i: 0 });
}
/** Spoken syllables that belong together become one word. Words that follow each other too fast for any ear are marked. */
function makeWords(line) {
  let w = null; for (const x of line.tones) { if (!x.spoken) { w = null; continue; } if (w && x.join) { w.end = x.end; w.tones.push(x); } else line.words.push(w = new Word(x)); x.word = w; }
  line.words.forEach((x, i) => { x.weight = .1 + Math.min(.6, x.end - x.t); const a = line.words[i - 1], b = line.words[i + 1]; x.dense = (a && x.t - a.t < SPOKEN.dense) || (b && b.t - x.t < SPOKEN.dense) || false; });
}
/** Distance to the nearest octave, -6 to 6 semitones. */
export const fold = (d) => d - 12 * Math.round(d / 12);

const HOT = { chorus: 1, drop: 1.1, solo: 1.2, outro: .9, breakdown: .8, build: .6, verse: .45, intro: .2 };
/**
 * Where the singer may do anything they like, for a bonus: [{t, end, kind: 'freestyle'|'adlib', section}]. Long gaps make a freestyle, the short ones after a
 * line in a loud part an ad-lib. Backing vocals in the gaps are a hint, not an order. Fixed by the chart, so the lane can draw them from the start.
 */
export function openWindows(chart, lines, tempo) {
  const out = [], secs = chart.sections || [], at = (t) => secs[Math.max(0, bisect(secs, t + .01, s => s.t))], end = chart.duration || 0; let last = -99;
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i].end, b = i + 1 < lines.length ? lines[i + 1].t : Math.max(a, end - 1), gap = b - a, sec = at(a + gap / 2), hot = HOT[sec?.kind] ?? .5;
    if (gap >= FREESTYLE.gap && a - last > FREESTYLE.every * (hot >= .8 ? .5 : 1.6)) {
      let t = a + FREESTYLE.after; const bar = tempo.barTime(Math.ceil(tempo.barAt(t) - .02)); if (bar - t < Math.min(2, gap - FREESTYLE.min - FREESTYLE.before - FREESTYLE.after)) t = bar;
      const e = Math.min(t + FREESTYLE.max, b - FREESTYLE.before); if (e - t >= FREESTYLE.min) { out.push({ t, end: e, kind: 'freestyle' }); last = e; continue; }
    }
    if (gap >= ADLIB.gap && hot >= .8) out.push({ t: a + ADLIB.after, end: Math.min(b - ADLIB.before, a + ADLIB.after + ADLIB.max), kind: 'adlib' });
  }
  return out.filter(w => w.end - w.t > .8);
}
