import { DIFFICULTIES } from '../core/types.js';
import { rng } from '../core/rng.js';
import { GameSession } from './session.js';
import { Rival } from './rival.js';

/**
 * CLIPS. A piece of a song as a song of its own, and several pieces one after the other. The result is an ordinary chart that starts at 0, so
 * sessions, highway, HUD and light show need to know nothing about it. The sound is cut to the same `parts` (src/audio/splice.js).
 */
const LOUD = { solo: 1.35, drop: 1.25, chorus: 1.2, build: 1, verse: .95, breakdown: .7, intro: .55, outro: .5 };
export const RUN_UP = 1.6, FADE = .9, GAP = 1.1;   // seconds heard before the first bar, dying away after the last one, and between two songs

const downbeats = (c) => { const { beats, beatsPerBar: n = 4, firstDownbeat: f = 0 } = c.tempo; return beats.filter((t, i) => i >= f && (i - f) % n === 0 && t <= c.duration); };
/** The `seconds` of a song most worth playing: whole bars, busy hands, rather a chorus or a solo than an intro. The same seed finds the same piece. */
export function pickClip(chart, { seconds = 45, difficulty = 'medium', track = 'guitar', seed = 1, sung = false } = {}) { // sung: somebody sings, so a piece without words is no good
  const words = sung ? chart.vocals?.voices?.[0]?.phrases || [] : [], notes = chart.tracks[track]?.[difficulty] || [], end = chart.duration; if (!notes.length || end <= seconds * 1.25) return { start: 0, end };
  const bars = downbeats(chart), r = rng(`clip:${seed}`), S = chart.sections || [], from = S.length ? S.map(s => bars.reduce((a, b) => Math.abs(b - s.t) < Math.abs(a - s.t) ? b : a, bars[0] ?? 0)) : [], starts = [...new Set([...from, ...bars.filter((_, i) => i % 4 === 0)])].filter(t => t + seconds <= end + 1);
  let best = null, bs = -1; for (const a of starts.length ? starts : [0]) {
    const b = bars.reduce((x, t) => Math.abs(t - a - seconds) < Math.abs(x - a - seconds) ? t : x, Math.min(end, a + seconds)); let n = 0, kind = 0; for (const x of notes) if (x.t >= a - .02 && x.t < b) n++;
    for (const s of S) kind += Math.max(0, Math.min(b, s.end) - Math.max(a, s.t)) / (b - a) * (LOUD[s.kind] ?? 1) * (.75 + .5 * (s.energy ?? .5)); let voice = 0; for (const p of words) voice += Math.max(0, Math.min(b, p.end) - Math.max(a, p.t)); const v = Math.sqrt(n) * (S.length ? kind : 1) * (words.length ? .15 + voice / (b - a) : 1) * (from.includes(a) ? 1.12 : 1) * r.range(.9, 1.1); if (v > bs) { bs = v; best = { start: a, end: b }; }
  }
  return best;
}
/** What is sung in the pieces. A line belongs to a piece with as many of its words as are in there whole; a word cut in half is left out altogether. */
function joinVocals(pieces, at) {
  const all = pieces.map(p => p.chart.vocals), first = all.find(v => v?.voices?.length); if (!first) return undefined; const voices = [], freestyle = [], lyrics = all.find(v => v?.lyrics && v.lyrics !== 'none')?.lyrics || 'none'; let lo = Infinity, hi = -Infinity, spoken = 0, count = 0;
  pieces.forEach(({ chart, start, end }, i) => {
    const V = chart.vocals, by = at[i]; if (!V) return; lo = Math.min(lo, V.range?.[0] ?? Infinity); hi = Math.max(hi, V.range?.[1] ?? -Infinity); spoken += V.spoken || 0; count++; for (const f of V.freestyle || []) { const t = Math.max(f.t, start), e = Math.min(f.end, end); if (e - t > 2) freestyle.push({ ...f, t: t + by, end: e + by }); }
    V.voices.forEach((voice, k) => {
      const out = voices[k] ??= { ...voice, notes: [], phrases: [] }, whole = (n) => n && n.t >= start - .02 && n.t + n.dur <= end + .05;
      for (const p of voice.phrases) {
        let a = p.first, b = p.last; while (a <= b && !whole(voice.notes[a])) a++; while (b >= a && !whole(voice.notes[b])) b--; if (a > p.first) while (a <= b && voice.notes[a].join) a++; if (b < p.last && voice.notes[b + 1]?.join) { while (b >= a && voice.notes[b].join) b--; b--; } if (a > b) continue;
        const from = out.notes.length; for (let n = a; n <= b; n++) out.notes.push({ ...voice.notes[n], t: voice.notes[n].t + by }); const cut = a > p.first || b < p.last, x = out.notes[from], y = out.notes.at(-1); out.phrases.push({ ...p, t: a > p.first ? x.t : p.t + by, end: b < p.last ? y.t + y.dur : p.end + by, first: from, last: out.notes.length - 1, star: p.star && !cut });
      }
    });
  });
  return { ...first, voices, lyrics, freestyle, range: Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : first.range, spoken: count ? spoken / count : 0 };
}
/**
 * @param {{chart, start:number, end:number, title?:string}[]} pieces
 * @returns {{chart, parts:{from:number, to:number, at:number, in:number, out:number}[]}} parts: seconds from..to of piece i are heard from `at`, fading in and out over `in` and `out`
 */
export function joinClips(pieces, { songId = 'clip' } = {}) {
  const parts = [], first = pieces[0].chart, per = first.tempo.beatsPerBar || 4, beats = [], sections = [], cues = [], phrases = [], hop = first.energy?.hop || .1, values = [], tracks = {}, r4 = (x) => Math.round(x * 1e4) / 1e4; let at = 0;
  const ids = Object.keys(first.tracks).filter(id => pieces.every(p => p.chart.tracks[id])); for (const id of ids) tracks[id] = Object.fromEntries(DIFFICULTIES.map(d => [d, []]));
  pieces.forEach(({ chart: c, start, end, title }, i) => {
    const run = Math.min(RUN_UP, start), last = i === pieces.length - 1, tail = Math.min(FADE, c.duration - end), body = at + run, by = body - start, stop = body + (end - start), next = stop + tail + (last ? 0 : GAP); parts.push({ from: start - run, to: end + tail, at: r4(at), in: run ? Math.min(run, .8) : 0, out: tail });
    // Bars go on through the gap: as many beats as it takes for the next song to begin on a one.
    const mine = c.tempo.beats.filter(t => t >= start - .02 && t < end - .02).map(t => t + by), fill = []; const from = beats.length ? beats.at(-1) : Math.max(0, body - run), room = (mine[0] ?? body) - from;
    if (beats.length) { const step = room / Math.max(1, Math.round(room / (60 / (c.tempo.bpm || 120)))), have = beats.length; let n = Math.round(room / step) - 1; while ((have + n) % per) n++; for (let k = 1; k <= n; k++) fill.push(from + room * k / (n + 1)); }
    beats.push(...fill, ...mine);
    for (const id of ids) for (const d of DIFFICULTIES) for (const x of c.tracks[id][d] || []) if (x.t >= start - .02 && x.t < end - .03) tracks[id][d].push({ ...x, t: x.t + by, dur: Math.min(x.dur, Math.max(0, end - .02 - x.t)) });
    const near = (c.sections || []).filter(s => s.end > start + .5 && s.t < end - .5), list = near.length ? near : [{ t: start, end, name: 'Riff', kind: 'verse', energy: .6 }];
    list.forEach((s, k) => sections.push({ ...s, name: title && k === 0 ? title : s.name, t: k ? s.t + by : at, end: k === list.length - 1 ? next : s.end + by }));
    for (const q of c.cues || []) if (q.t >= start && q.t < end) cues.push({ ...q, t: q.t + by }); for (const p of c.phrases || []) if (p.t >= start - .02 && p.end <= end + .02) phrases.push({ ...p, t: p.t + by, end: p.end + by });
    const E = c.energy; for (let t = at; t < next - 1e-6; t += hop) values.push(t < stop + tail && E?.values?.length ? E.values[Math.max(0, Math.min(E.values.length - 1, Math.floor((t - by) / E.hop)))] ?? 0 : .1); at = next;
  });
  const vocals = joinVocals(pieces, pieces.map((p, i) => parts[i].at - parts[i].from));
  const duration = at, step = beats.length > 1 ? beats.at(-1) - beats.at(-2) : .5; for (let t = (beats.at(-1) ?? 0) + step; t < duration + 4; t += step) beats.push(t);
  return { parts, chart: { ...first, songId, duration, tempo: { ...first.tempo, beats, firstDownbeat: 0, downbeats: undefined }, sections, cues, energy: { hop, values }, phrases, tracks, vocals, clip: true } };
}

const HZ = 60;
const ghost = (o, skill, seed) => {
  const s = new GameSession({ chart: o.chart, difficulty: o.difficulty, track: o.track || 'guitar', modifiers: o.modifiers || [], mode: 'heist', seed, loot: 'off', assist: { noFail: true } }), r = new Rival({ session: s, skill, seed }), n = Math.ceil((o.chart.duration + 1) * 2), curve = new Float64Array(n);
  for (let i = -HZ; i <= n * HZ / 2; i++) { const t = i / HZ; r.update(t); s.update(t); if (i >= 0 && i % (HZ / 2) === 0 && i / (HZ / 2) < n) curve[i / (HZ / 2)] = s.state.score; } const f = s.finish(); return { percent: f.percent, points: f.score, curve };
};
/**
 * The riff score to beat: what somebody hitting `percent` of these very notes makes, without crew, powers or luck. Found by letting a player made of
 * numbers play it a few times. `curve` is how that score grew, every half second, so the HUD can say who is ahead right now.
 */
export function riffGoal(o) {
  const want = Math.max(35, Math.min(99, o.percent)), got = []; let lo = .02, hi = 1; for (let k = 0; k < 6; k++) { const skill = (lo + hi) / 2, g = ghost(o, skill, 7 + (o.seed || 0) % 1000 + k); got.push(g); if (g.percent < want) lo = skill; else hi = skill; }
  got.sort((a, b) => Math.abs(a.percent - want) - Math.abs(b.percent - want)); const near = got.slice(0, 3), n = near[0].curve.length, curve = Array.from({ length: n }, (_, i) => near.reduce((s, g) => s + g.curve[i], 0) / near.length), top = Math.max(50, Math.round(near.reduce((s, g) => s + g.points, 0) / near.length / 50) * 50);
  return { points: top, percent: want, curve };
}
export const goalAt = (goal, t) => { const c = goal.curve, x = Math.max(0, Math.min(c.length - 1, t * 2)), i = Math.floor(x); return c[i] + ((c[i + 1] ?? c[i]) - c[i]) * (x - i); };
/** Another difficulty from second t on: what was behind stays behind, the rest is asked at the new one. */
export function blendGoal(old, now, t) { const by = goalAt(old, t) - goalAt(now, t), curve = now.curve.map((v, i) => i / 2 <= t ? old.curve[i] ?? v : v + by); return { ...now, points: Math.max(50, Math.round((now.points + by) / 50) * 50), curve }; }
