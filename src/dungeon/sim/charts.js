import { rng } from '../../core/rng.js';
import { DIFFICULTIES } from '../../core/types.js';
/**
 * Something to play on. Real charts are handed in (tools read them from test/out/charts, the game has a library); shorter songs are cut out of the long
 * ones at a section, and a few invented ones cover tempos and shapes the real ones do not have.
 */
const shift = (l, a, b, more) => l.filter(x => x.t >= a - 1e-6 && x.t < b - .05).map(x => ({ ...x, t: x.t - a, ...more?.(x) }));
/** `seconds` of a chart, from the section that starts nearest to `from`. */
export function excerpt(chart, from, seconds, id = `${chart.songId}@${Math.round(from)}`) {
  const bar = chart.tempo.beatsPerBar || 4, first = chart.tempo.firstDownbeat || 0, starts = chart.sections.map(s => s.t).filter(t => t + seconds <= chart.duration + 1), near = starts.length ? starts.reduce((m, t) => Math.abs(t - from) < Math.abs(m - from) ? t : m) : 0;
  const beats = chart.tempo.beats, k = beats.reduce((b, t, i) => (i - first) % bar === 0 && Math.abs(t - near) < Math.abs(beats[b] - near) ? i : b, Math.min(first, beats.length - 1)), a = k <= first ? 0 : beats[k] - .5, b = Math.min(chart.duration, a + seconds), cut = (n) => ({ dur: Math.max(0, Math.min(n.dur || 0, b - n.t - .1)) }), hop = chart.energy?.hop || .5;
  const kept = beats.map((t, i) => [t, i]).filter(([t]) => t >= a && t < b + 4), i0 = kept[0][1], tracks = {}; for (const tr in chart.tracks) { tracks[tr] = {}; for (const d in chart.tracks[tr]) tracks[tr][d] = shift(chart.tracks[tr][d], a, b, cut); }
  const sections = chart.sections.filter(s => s.end > a + 1 && s.t < b - 1).map(s => ({ ...s, t: Math.max(0, s.t - a), end: Math.min(b, s.end) - a }));
  return { ...chart, songId: id, duration: b - a, tempo: { ...chart.tempo, beats: kept.map(([t]) => t - a), firstDownbeat: ((first - i0) % bar + bar) % bar }, sections, cues: shift(chart.cues || [], a, b), energy: { hop, values: (chart.energy?.values || []).slice(Math.floor(a / hop), Math.ceil(b / hop)) }, phrases: (chart.phrases || []).filter(p => p.t >= a && p.end < b).map(p => ({ ...p, t: p.t - a, end: p.end - a })), tracks };
}

/** An invented song: riffs that come back, sections with a shape, hammer-ons, chords, held notes, a bass line. */
export function invent(seed, { bpm, seconds = 200, dense = 1, chords = .16, hold = .16 } = {}) {
  const r = rng(`sim:${seed}`); bpm ??= r.int(72, 165); const b = 60 / bpm, bars = Math.max(16, Math.round(seconds / b / 4)), form = ['intro', 'verse', 'build', 'chorus', 'verse', 'breakdown', 'solo', 'drop', 'chorus', 'outro'], E = { intro: .35, verse: .5, build: .65, chorus: .85, breakdown: .28, solo: .8, drop: 1, outro: .4 };
  const beats = Array.from({ length: bars * 4 + 8 }, (_, i) => .4 + i * b), at = (x) => .4 + x * b, len = Math.max(4, Math.round(bars / form.length / 2) * 2), secs = []; for (let i = 0, k = 0; k < bars; i++) { const kind = form[Math.min(form.length - 1, i % form.length)], e = Math.min(bars, k + len); secs.push({ t: k ? at(k * 4) : 0, end: at(e * 4), name: kind, kind, energy: E[kind], a: k, b: e }); k = e; }
  const LINES = { beginner: [3, 1, .55], easy: [3, 1, .85], medium: [4, .5, .62], hard: [5, .5, .85], expert: [5, .25, .6] }, tracks = {}; for (const tr of ['guitar', 'bass']) {
    tracks[tr] = {}; for (const d of DIFFICULTIES) {
      const [lanes, step, fill] = LINES[d], riffs = new Map(), x = rng(`sim:${seed}:${tr}:${d}`), riff = (kind) => { if (riffs.has(kind)) return riffs.get(kind); const out = []; let l = x.int(0, lanes - 1); for (let i = 0; i < 8 / step; i++) { const p = i * step, strong = p % 1 === 0; if (x() > (strong ? .9 : fill) * dense * (.45 + E[kind] * .7) * (tr === 'bass' ? .75 : 1)) continue; l = Math.max(0, Math.min(lanes - 1, l + x.pick([-2, -1, -1, 0, 1, 1, 2]))); out.push([p, 1 << l | (strong && tr === 'guitar' && lanes > 3 && x() < chords ? 1 << (l + 1 < lanes ? l + 1 : l - 1) : 0), strong && x() < hold ? x.int(1, 2) : 0]); } riffs.set(kind, out); return out; };
      const out = []; for (const s of secs) for (let bar = s.a; bar < s.b; bar += 2) for (const [p, m, h] of riff(s.kind)) { if (bar + p / 4 >= s.b) continue; const t = at(bar * 4 + p), q = out[out.length - 1]; if (q && q.t + q.dur > t - .08) q.dur = t - .1 - q.t > .25 ? t - .1 - q.t : 0; const near = q && t - q.t < .3 && q.lanes !== m && !(q.lanes & m) && !(m & (m - 1)); out.push({ t, dur: h * b, lanes: m, kind: near && lanes === 5 && x() < .5 ? 1 : 0 }); } tracks[tr][d] = out;
    }
  }
  const duration = at(bars * 4) + 1, hop = .5; return { version: 1, songId: `invented-${seed}`, source: 'auto', duration, tempo: { bpm, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections: secs.map(({ a, b: e, ...s }) => s), cues: secs.filter(s => s.kind === 'drop').map(s => ({ t: s.t, type: 'drop', strength: 1 })), energy: { hop, values: Array.from({ length: Math.ceil(duration / hop) }, (_, i) => (secs.find(s => i * hop < s.end) || secs[secs.length - 1]).energy) }, phrases: secs.filter(s => s.b - s.a >= 4).map(s => ({ t: at(s.a * 4 + 4) - .05, end: at(s.a * 4 + 8) - .05 })), tracks, rating: { beginner: 1.2, easy: 2.2, medium: 3 + dense, hard: 4.8 + dense * .6, expert: 6 + dense * .6 } };
}

/**
 * A shelf like the owner's: 40 to 60 songs of two and a half to six minutes, most of them around four.
 * @param {object[]} real  analysed charts
 */
export function shelf(real = [], { seed = 1, difficulties = null, invented = 16 } = {}) {
  const r = rng(`shelf:${seed}`), out = []; for (const c of real) { if (c.duration <= 300) out.push(c); else out.push(excerpt(c, 0, r.range(230, 300), `${c.songId}@short`)); if (c.duration > 340) out.push(c); if (c.duration > 200) { const n = r.range(140, Math.min(235, c.duration - 30)); out.push(excerpt(c, r.range(20, c.duration - n), n)); } }
  for (let i = 0; i < invented; i++) out.push(invent(`${seed}-${i}`, { bpm: 72 + (i * 37) % 96, seconds: r.range(150, 280), dense: r.range(.8, 1.15), chords: r.range(.05, .3), hold: r.range(.05, .35) }));
  return difficulties ? out.map(c => ({ ...c, tracks: Object.fromEntries(Object.entries(c.tracks).map(([k, t]) => [k, Object.fromEntries(Object.entries(t).filter(([d]) => difficulties.includes(d)))])) })) : out;
}
/** The library those charts would live in. */
export function libraryOf(charts) {
  const by = new Map(charts.map(c => [c.songId, c])), songs = charts.map((c, i) => ({ id: c.songId, title: c.songId.replace(/[_@-]/g, ' '), artist: `Artist ${i % 17}`, album: '', duration: c.duration, bpm: c.tempo.bpm, rating: c.rating, analyzed: true, kind: 'file', addedAt: 0, size: 1 }));
  return { songs, on() { }, chart: (id) => by.get(id) || null, getChart: async (id) => by.get(id) || null };
}
