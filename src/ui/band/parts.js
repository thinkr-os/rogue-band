import { fold } from '../../library/text.js';
import { sortKey } from '../core/fmt.js';
import { FOLLOWS } from './words.js';
/**
 * What a song has to offer, worked out from its chart. Pure. The library keeps the short form in SongMeta.parts, so a list of a thousand songs never opens a chart.
 * @typedef {Object} PartSummary
 * @property {boolean} real      the parts were charted from the separated instruments, not from the mix
 * @property {Object<string, number>} guitar  what the guitar follows: {source: share of the followed time 0..1}, biggest first. {mix: 1} for the old way
 * @property {boolean} bass  @property {boolean} drums
 * @property {null|'sung'|'spoken'|'both'} vocals   null = nobody sings, undefined = nobody has listened yet
 * @property {number} spoken     share of the lines that are spoken, 0..1
 * @property {number[]|null} range  @property {string} lyrics  @property {number} voices  @property {number} lines
 */
export function partSummary(chart) {
  if (!chart) return null; const from = chart.parts?.guitar?.from || [], sum = {}; let all = 0; for (const s of from) { const d = Math.max(0, s.end - s.t); sum[s.source] = (sum[s.source] || 0) + d; all += d; }
  const real = from.some(s => s.source !== 'mix'), guitar = all ? Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, +(v / all).toFixed(3)]).sort((a, b) => b[1] - a[1])) : { mix: 1 }, some = (t) => !!t && Object.values(t).some(n => n?.length);
  const v = chart.vocals, out = { real, guitar, bass: some(chart.tracks?.bass), drums: some(chart.tracks?.drums) }; if (v === undefined) return out;
  const P = lines(chart), spoken = P.filter(p => p.spoken).length, n = P.length; return { ...out, vocals: !n ? null : spoken / n > .85 ? 'spoken' : spoken / n > .15 ? 'both' : 'sung', spoken: n ? +(spoken / n).toFixed(2) : 0, range: v?.range || null, lyrics: v?.lyrics || 'none', voices: v?.voices?.filter(x => x.notes?.length).length || 0, lines: n };
}
/** The lead's phrases as lines of text: {i, t, end, text, words, spoken, star, notes}. */
export function lines(chart) {
  const v = chart?.vocals?.voices?.[0]; if (!v) return []; return (v.phrases || []).map((p, i) => { const N = v.notes.slice(p.first, p.last + 1); return { i, t: p.t, end: p.end, star: !!p.star, notes: N, spoken: N.length > 0 && N.filter(x => x.kind === 'spoken').length > N.length / 2, text: lineText(N) }; }).filter(p => p.notes.length);
}
export const lineText = (notes) => notes.reduce((s, n) => { const t = (n.text || '').trim(); return !t ? s : n.join || !s ? s + t : `${s} ${t}`; }, '').replace(/-\s*$/, '');
/** Has the song been taken apart? 'real' (done) | 'mix' (has a chart, from the whole mix) | 'new' (nothing yet) | 'odd' (a chart somebody wrote by hand: nothing to take apart) */
export const partState = (meta, sum) => !meta ? 'new' : (sum || meta.parts)?.real ? 'real' : meta.kind === 'chartfolder' ? 'odd' : meta.analyzed ? 'mix' : 'new';
/** Which of the four can be played. true, false, or null while nobody knows. */
/** A song that is still in one piece may well have a bassline nobody has found yet: that is "unknown", not "no". */
export function playable(meta, sum = meta?.parts) { const no = sum?.real ? false : null; return { guitar: meta ? true : null, bass: sum?.bass || no, drums: sum?.drums || no, vocals: sum && sum.vocals !== undefined ? !!sum.vocals : null }; }
/** One line for a poster: "Guitar follows the keys, sometimes the bass." */
export function followText(sum) {
  if (!sum) return ''; const L = Object.entries(sum.guitar || {}).filter(([, v]) => v >= .08), name = (k) => k === 'guitar' ? 'the real guitar' : FOLLOWS[k] ? 'the ' + FOLLOWS[k].replace(/^The /, '').toLowerCase() : k; if (!sum.real || !L.length || (L.length === 1 && L[0][0] === 'mix')) return 'The guitar follows the whole mix.';
  const [a, b] = L; return `The guitar follows ${name(a[0])}${b ? `, ${b[1] > .3 ? 'then' : 'sometimes'} ${name(b[0])}` : ' all the way'}.`;
}
/** Can somebody sing this? 'sung' | 'both' | 'spoken' | 'maybe' (nobody has listened yet) | null */
export const singable = (meta) => { const p = meta?.parts; return !p || p.vocals === undefined ? 'maybe' : p.vocals; };
/**
 * Asks for summaries nobody has stored yet, one chart at a time, for the song somebody is looking at. Known answers are kept for the visit.
 */
export class Summaries {
  constructor(library) { this.lib = library; this.known = new Map(); this.charts = new Map(); }
  of(meta) { return meta ? meta.parts || this.known.get(meta.id) || null : null; }
  async chart(meta) { if (!meta) return null; const k = this.charts.get(meta.id); if (k) return k; let c = null; try { c = await this.lib.getChart?.(meta.id); } catch { } if (c) { this.charts.set(meta.id, c); if (this.charts.size > 4) this.charts.delete(this.charts.keys().next().value); } return c || null; }
  async ask(meta) { const have = this.of(meta); if (have) return have; const s = partSummary(await this.chart(meta)); if (s) { this.known.set(meta.id, s); if (this.known.size > 400) this.known.delete(this.known.keys().next().value); } return s; }
  forget(id) { this.known.delete(id); this.charts.delete(id); }
}

const width = (m) => { const r = m.parts?.range; return r ? r[1] - r[0] : 99; }, known = (m) => { const v = singable(m); return v && v !== 'maybe'; };
/** Ways to look at it. Songs without a voice are in none of them; songs nobody has listened to are at the end of the first. */
export const SHELVES = [
  { id: 'all', label: 'Everything', of: (m) => singable(m) }, { id: 'sung', label: 'Sung', of: (m) => ['sung', 'both'].includes(singable(m)) }, { id: 'spoken', label: 'Rap and spoken', of: (m) => ['spoken', 'both'].includes(singable(m)) },
  { id: 'easy', label: 'Stays within an octave', note: 'kind to your voice', of: (m) => known(m) && singable(m) !== 'spoken' && width(m) <= 12, sort: (a, b) => width(a) - width(b) }, { id: 'duo', label: 'Two voices', note: 'bring somebody', of: (m) => known(m) && m.parts?.voices > 1 },
  { id: 'new', label: 'Never sung', of: (m, best) => known(m) && !best(m) }, { id: 'maybe', label: 'Not listened to yet', note: 'somebody might sing', of: (m) => singable(m) === 'maybe' },
];
/** Songs of a shelf in groups: [{hdr, n} | {s}]. Pure, for the tests. */
export function shelve(songs, shelf, { find = '', best = () => 0 } = {}) {
  const t = fold(find), by = (a, b) => { const x = sortKey(a.artist) + '\0' + sortKey(a.title), y = sortKey(b.artist) + '\0' + sortKey(b.title); return x < y ? -1 : x > y ? 1 : 0; }, L = songs.filter(s => !s.problem && (t ? singable(s) && fold(`${s.title} ${s.artist} ${s.title}`).includes(t) : shelf.of(s, best))).sort(shelf.sort || by);
  const G = [['Sing', L.filter(s => ['sung', 'both'].includes(singable(s)))], ['Say it fast', L.filter(s => singable(s) === 'spoken')], ['Nobody has listened yet', L.filter(s => singable(s) === 'maybe')]].filter(g => g[1].length), rows = []; for (const [hdr, l] of G) { if (G.length > 1) rows.push({ hdr, n: l.length }); for (const s of l) rows.push({ s }); } return { rows, count: L.length, waiting: G.find(g => g[0].startsWith('Nobody'))?.[1].length || 0 };
}
/** Where a loop over some lines starts and ends: a breath before, a moment after, and never into somebody else's line. Pure. */
export function span(L, i, n) { const a = L[i], b = L[Math.min(L.length - 1, i + n - 1)], prev = L[i - 1], next = L[i + n]; return { start: Math.max(0, prev ? Math.max(a.t - 1.6, prev.end - .2) : a.t - 1.6), end: next ? Math.min(b.end + .7, Math.max(b.end + .1, next.t - .05)) : b.end + .7, from: a.t, to: b.end }; }
/** How much is going on per slice of the song, 0..1, from note times. Pure. */
export function density(times, dur, n = 160) { const b = new Float32Array(n); for (const t of times) { const i = Math.floor(t / dur * n); if (i >= 0 && i < n) b[i]++; } const top = Math.max(1, ...b); return Array.from(b, v => v ? .3 + .7 * Math.sqrt(v / top) : 0); }
/** The twelve seconds where a part is loudest, on a quarter second grid. Pure. */
export function loudest(ch, rate, len = 12) { const hop = Math.round(rate / 4), n = Math.floor(ch.length / hop), e = new Float64Array(n + 1); for (let i = 0; i < n; i++) { let s = 0; for (let k = i * hop, z = k + hop; k < z; k += 16) s += ch[k] * ch[k]; e[i + 1] = e[i] + s; } const w = Math.min(n, len * 4); let at = 0, top = -1; for (let i = 0; i + w <= n; i++) { const v = e[i + w] - e[i]; if (v > top) { top = v; at = i; } } return at / 4; }
