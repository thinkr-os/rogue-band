// Singing charts and singers for the tests of src/game/vocals and src/game/band. Everything here is made of numbers: no microphone, no real voice, no real song.
import { RobotSinger, VocalSession } from '../src/game/vocals/index.js'; import { rng } from '../src/core/rng.js'; import { fakeChart } from './lib/fakeChart.js'; import { drumChart } from './drums-game-lib.mjs';
const SCALE = [0, 2, 4, 5, 7, 9, 11], WORDS = 'never gonna let the night go by without a fire in the hall come back and burn it down again tonight we run the town'.split(' ');
/** Vocals over any chart. kind: 'sung' | 'spoken' | 'both'. harmony: adds a second voice a third above in the choruses. */
export function addVoice(chart, { seed = 1, kind = 'sung', harmony = false, root = 57, dense = 1, starEvery = 4, gap = [.6, 2.4] } = {}) {
  const r = rng('voice' + seed), notes = [], phrases = [], h = [], hp = []; let t = 3, line = 0, deg = 2;
  while (t < chart.duration - 7) {
    const spoken = kind === 'spoken' || (kind === 'both' && line % 4 >= 2), first = notes.length, n = spoken ? r.int(6, 14) : r.int(4, 9), t0 = t;
    for (let i = 0; i < n; i++) { deg = Math.max(-3, Math.min(9, deg + r.pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]))); const midi = root + 12 * Math.floor(deg / 7) + SCALE[((deg % 7) + 7) % 7], dur = spoken ? r.range(.12, .3) / dense : r() < .2 ? r.range(.8, 1.8) : r.range(.18, .55), text = r.pick(WORDS); notes.push({ t: +t.toFixed(3), dur: +(dur * .92).toFixed(3), midi: spoken ? 0 : midi, text, kind: spoken ? 'spoken' : 'sung', join: i > 0 && r() < .15 }); t += dur + (r() < .12 ? .12 : 0); }
    const end = notes.at(-1).t + notes.at(-1).dur; phrases.push({ t: t0, end, first, last: notes.length - 1, star: line % starEvery === 1 });
    if (harmony && !spoken && line % 2) { const f = h.length; for (const x of notes.slice(first)) h.push({ ...x, midi: x.midi + 4 }); hp.push({ t: t0, end, first: f, last: h.length - 1, star: false }); }
    line++; t += r() < .18 ? r.range(5, 9) : r.range(...gap);
  }
  const voices = [{ name: 'Lead', notes, phrases }]; if (h.length) voices.push({ name: 'Harmony', notes: h, phrases: hp }); return { ...chart, vocals: { voices, lyrics: 'tags', lang: 'en', range: [50, 72] } };
}
/** One song with all four parts. */
export const bandChart = ({ duration = 120, seed = 7, bpm = 120, ...o } = {}) => addVoice(drumChart({ duration, seed, bpm }), { seed, ...o });
export const songOf = (o = {}) => addVoice(fakeChart({ duration: o.duration || 100, seed: o.seed || 7 }), o);

/** Chart with given notes: [[t, dur, midi | 'say'], ...] in lines. */
export function chartOf(lines, { duration, star = [], sections, phrases = [], harmony } = {}) {
  const read = (L) => { const notes = [], ph = []; L.forEach((l, k) => { const first = notes.length; for (const [t, dur, m, x] of l) notes.push({ t, dur, midi: m === 'say' ? 0 : m, text: 'la', kind: m === 'say' ? 'spoken' : 'sung', join: false, ...x }); ph.push({ t: l[0][0], end: l.at(-1)[0] + l.at(-1)[1], first, last: notes.length - 1, star: star.includes(k) }); }); return { notes, phrases: ph }; };
  const lead = read(lines), end = duration ?? lead.phrases.at(-1).end + 4, beats = []; for (let i = 0; i * .5 <= end + 2; i++) beats.push(i * .5);
  return { version: 1, songId: 'v', source: 'demo', duration: end, tempo: { bpm: 120, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections: sections || [{ t: 0, end, name: 'Verse', kind: 'verse', energy: .6 }], cues: [], energy: { hop: .1, values: [] }, phrases, tracks: { guitar: {} }, rating: {}, vocals: { voices: [{ name: 'Lead', ...lead }, ...(harmony ? [{ name: 'Harmony', ...read(harmony) }] : [])], lyrics: 'none', range: [50, 70] } };
}
/** A session with a hand on the microphone. voice(t) → {midi, level, onset, voiced} or null for silence, asked 100 times a second. */
export function sing(chart, voice, { hz = 60, delay = .06, until, fps = 100, ...o } = {}) {
  const s = new VocalSession({ chart, difficulty: 'medium', assist: { noFail: true }, ...o }), log = []; s.on('*', e => log.push(e)); const end = until ?? chart.duration + 1; let k = Math.ceil(-1 * fps);
  for (let i = -hz; i / hz < end; i++) { const w = i / hz; for (; k / fps <= w - delay; k++) { const t = k / fps, v = voice(t); s.frame({ t: t * 1000, player: 0, midi: 0, clarity: .9, level: .02, onset: 0, voiced: false, ...(v || {}) }, t); } s.update(w); }
  return { s, log, of: (type) => log.filter(e => e.type === type), res: s.finish() };
}
/** Sings the tune: f(tone, t) may bend it. */
export const tuneful = (chart, bend = (m) => m, { voice = 0, level = .5 } = {}) => { const N = chart.vocals.voices[voice].notes; let i = 0; return (t) => { while (i > 0 && N[i].t > t) i--; while (i + 1 < N.length && N[i + 1].t <= t) i++; const n = N[i]; if (t < n.t || t > n.t + n.dur) return null; const m = bend(n.midi || 52, t, n, i); return m === null ? null : { midi: m, level, onset: t - n.t < .012 ? .9 : 0, voiced: true }; }; };
export function robot(chart, { skill = 1, personality, singerSeed = 1, ear, shift, way, shouts, hz = 60, ...o } = {}) {
  const s = new VocalSession({ chart, ...o }), log = []; s.on('*', e => log.push(e)); const r = new RobotSinger({ session: s, skill, personality, seed: singerSeed, ear, shift, way, shouts });
  for (let i = -hz; i / hz < chart.duration + 1; i++) { r.update(i / hz); s.update(i / hz); } return { s, r, log, of: (type) => log.filter(e => e.type === type), res: s.finish() };
}
export const CHEATS = {
  silence: () => () => null,
  hum: (r) => { const m = r.range(45, 68); return () => ({ midi: m + .1 * Math.sin(m), level: .5, onset: 0, voiced: true }); },
  humBreathing: (r) => { const m = r.range(45, 68); return (t) => t % 4 < 3.5 ? { midi: m + .15 * Math.sin(t * 9), level: .5, onset: t % 4 < .012 ? .9 : 0, voiced: true } : null; },
  whistle: (r) => { const m = r.range(86, 98); return () => ({ midi: m, level: .4, onset: 0, voiced: true }); },
  shout: (r) => (t) => ({ midi: 64 + 1.2 * Math.sin(t * 2.1), level: .97, onset: 0, voiced: Math.sin(t * 13) > -.6 }),
  shoutPulsed: (r) => (t) => t % .9 < .6 ? { midi: 64 + r.range(-.4, .4), level: .97, onset: t % .9 < .012 ? 1 : 0, voiced: true } : null,
  siren: (r) => (t) => ({ midi: 57 + 12 * Math.abs((t * .9) % 2 - 1), level: .5, onset: 0, voiced: true }),
  noise: () => () => ({ midi: 0, level: .6, onset: 0, voiced: false }),
  babble: (r) => (t) => ({ midi: 55, level: .5 * (t % .09 < .06 ? 1 : .1), onset: t % .09 < .012 ? 1 : 0, voiced: t % .09 < .06 }),
  randomTune: (r) => { let m = 57, until = -9; return (t) => { if (t > until) { m = r.range(48, 66); until = t + r.range(.25, .7); } return { midi: m, level: .5, onset: 0, voiced: true }; }; },
};
export const flat = (e) => JSON.stringify(e, (k, v) => typeof v === 'number' ? +v.toPrecision(10) : v && typeof v === 'object' && v.ways ? 'line' + v.index : v && typeof v === 'object' && v.mask !== undefined && v.t !== undefined ? 'note@' + v.t : v);
