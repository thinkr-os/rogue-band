// Drum charts and players for the drum tests. Everything here is simulated: no camera, no real person.
import { GameSession, RobotDrummer } from '../src/game/index.js'; import { rng } from '../src/core/rng.js'; import { DRUM_PADS, KICK } from '../src/drums/lanes.js'; import { DIFFICULTIES } from '../src/core/types.js'; import { fakeChart } from './lib/fakeChart.js';
export const [S, H, T, C, F, K] = [0, 1, 2, 3, 4, 5];
/** d(S, 1.5, vel) */
export const d = (lane, t, vel = .6) => ({ t, dur: 0, lanes: 1 << lane, kind: 0, vel });
export function chartOf(notes, { bpm = 120, duration, phrases = [], cues = [], sections, extra = {} } = {}) {
  const end = duration ?? (notes.length ? notes.at(-1).t + 5 : 10), beats = []; for (let i = 0; i * 60 / bpm <= end + 4; i++) beats.push(i * 60 / bpm); const all = Object.fromEntries(DIFFICULTIES.map(x => [x, notes]));
  return { version: 1, songId: 'drums', source: 'demo', duration: end, tempo: { bpm, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections: sections || [{ t: 0, end, name: 'Verse', kind: 'verse', energy: .6 }], cues, energy: { hop: .1, values: [] }, phrases, tracks: { guitar: all, drums: { ...all, ...extra } }, rating: {} };
}
/** A playable drum part over fakeChart's song: backbeat, hats, crashes on section starts, fills. Hands never do more than two things at once. */
export function drumChart({ bpm = 120, duration = 64, seed = 7 } = {}) {
  const c = fakeChart({ bpm, duration, seed }), b = 60 / bpm, drums = {};
  for (const diff of DIFFICULTIES) {
    const r = rng(`${seed}${diff}`), pads = DRUM_PADS[diff], lv = DIFFICULTIES.indexOf(diff), out = [], put = (l, t, v) => { if (pads.includes(l)) out.push(d(l, +t.toFixed(4), +Math.min(1, Math.max(.2, v)).toFixed(2))); }, hatStep = [2, 1, 1, .5, b < .34 ? .5 : .25][lv];
    for (let bar = 1; bar * 4 * b < duration - 2; bar++) {
      const t0 = bar * 4 * b, sec = c.sections.find(s => t0 >= s.t && t0 < s.end) || c.sections.at(-1), fill = lv >= 2 && (bar % 8 === 7), first = Math.abs(t0 - sec.t) < 2 * b || bar % 8 === 0, busy = sec.energy;
      for (let q = 0; q < 4; q += hatStep) { if (q === 0 && first && lv >= 1) { put(C, t0, .95); continue; } if (fill && q >= 2) continue; if (hatStep === .25 && r() < .35 && q % .5) continue; put(H, t0 + q * b, q % 1 ? .45 : .65); }
      for (const q of [1, 3]) if (!(fill && q === 3)) put(S, t0 + q * b, .85); if (lv >= 3 && r() < busy * .4 && !fill && hatStep !== .25) put(S, t0 + 2.75 * b, .3);
      for (const q of lv < 1 ? [0] : lv < 2 ? [0, 2] : [0, 2, ...(r() < busy ? [2.5] : []), ...(lv >= 3 && r() < busy ? [1.5] : []), ...(lv >= 4 && r() < busy * .7 ? [3.75] : [])]) put(K, t0 + q * b, .8);
      if (fill) { const n = lv >= 4 && b > .4 ? 8 : 4; for (let i = 0; i < n; i++) put([S, T, F, F][Math.floor(i / n * 4)], t0 + (2 + i * 2 / n) * b, .7 + i / n * .25); }
    }
    drums[diff] = out.sort((x, y) => x.t - y.t || x.lanes - y.lanes);
  }
  return { ...c, songId: 'drumsong' + seed, tracks: { ...c.tracks, drums } };
}
export const session = (chart, o = {}) => new GameSession({ chart, track: 'drums', difficulty: 'hard', loot: 'off', ...o });
/** A session plus hands: p.hit(S, t), p.at(wall) moves the song on. */
export function play(notes, o = {}, co = {}) {
  const s = session(Array.isArray(notes) ? chartOf(notes, co) : notes, o), log = []; s.on('*', e => log.push(e));
  const p = { s, st: s.state, log, hit(lane, t, x = {}) { s.input({ type: 'hit', player: 0, time: t * 1e3, lane, velocity: .7, limb: lane === K ? 'kick' : lane === S ? 'L' : 'R', conf: 1, source: 'keys', ...x }, t); return p; }, send(type, t, x) { s.input({ type, player: 0, ...x }, t); return p; }, at(t) { s.update(t + .015); return p; }, end() { s.update(s.chart.duration + 2); return s.finish(); }, of(type) { return log.filter(e => e.type === type); }, types() { return log.map(e => e.type); } };
  return p;
}
export function robot(chart, { skill = 1, personality, camera, robotSeed = 1, hz = 60, ...o } = {}) {
  const s = new GameSession({ chart, track: 'drums', ...o }), log = []; s.on('*', e => log.push(e)); const r = new RobotDrummer({ session: s, skill, personality, camera, seed: robotSeed });
  for (let i = -hz; i / hz < chart.duration + 2; i++) { r.update(i / hz); s.update(i / hz); } return { s, r, log, res: s.finish() };
}
/** What a session has been told, as [event, song time of the strike, song time of its arrival]. */
export function tape(chart, { skill = .7, robotSeed = 1, camera = true, ...o } = {}) {
  const s = new GameSession({ chart, track: 'drums', ...o }), out = [], real = s.input.bind(s); let wall = 0; const r = new RobotDrummer({ session: s, skill, camera, seed: robotSeed, personality: 'showboat' }), exec = r.exec.bind(r);
  r.exec = (q) => { wall = q.t; exec(q); }; const think = r.think.bind(r); r.think = (t) => { wall = t; think(t); }; s.input = (e, t) => { out.push([{ ...e, where: e.where && [...e.where] }, t, Math.max(t, wall)]); real(e, t); };
  for (let i = -60; i / 60 < chart.duration + 2; i++) { r.update(i / 60); s.update(i / 60); } return out;
}
export const flat = (e) => JSON.stringify(e, (k, v) => typeof v === 'number' ? +v.toPrecision(11) : v && v.t !== undefined && v.lanes !== undefined && k !== '' ? `note@${v.t}/${v.lanes}` : v);
/** Delivers a tape. arrive(event, t, wall) may change when each event gets there. */
export function replay(chart, events, hz, { arrive = (e, t, w) => w, frames, ...o } = {}) {
  const s = new GameSession({ chart, track: 'drums', ...o }), log = []; s.on('*', e => { if (e.type !== 'strike') log.push(flat({ ...e, struck: 0 })); }); const q = events.map(([e, t, w], i) => [e, t, arrive(e, t, w, i), i]).sort((a, b) => a[2] - b[2] || a[3] - b[3]); let i = 0;
  const end = chart.duration + 3; for (let f = 0, t = -1; t < end; f++) { t = frames ? t + frames(f) : -1 + f / hz; while (i < q.length && q[i][2] <= t) { s.input(q[i][0], q[i][1]); i++; } s.update(t); } const res = s.finish(); delete res.drums.arrival; return { s, log, res: JSON.stringify(res, (k, v) => typeof v === 'number' ? +v.toPrecision(11) : v) };
}
