// Shared helpers for the src/game tests.
import { GameSession, Rival } from '../src/game/index.js';
import { rng } from '../src/core/rng.js';
import { DIFFICULTIES } from '../src/core/types.js';

export const LANE = { G: 1, R: 2, Y: 4, B: 8, O: 16 };
export const mask = (s) => s === 'open' || s === '' ? 0 : [...s].reduce((m, c) => m | LANE[c], 0);
/** n('R', 1.5, {kind, dur}) */
export const n = (lanes, t, { kind = 0, dur = 0 } = {}) => ({ t, dur, lanes: typeof lanes === 'number' ? lanes : mask(lanes), kind });
export function chartOf(notes, { bpm = 120, duration, phrases = [], cues = [], sections, beatsPerBar = 4, extra = {} } = {}) {
  const end = duration ?? (notes.length ? notes.at(-1).t + notes.at(-1).dur + 5 : 10), beats = []; for (let i = 0; i * 60 / bpm <= end + 4; i++) beats.push(i * 60 / bpm);
  const guitar = Object.fromEntries(DIFFICULTIES.map(d => [d, notes])); Object.assign(guitar, extra);
  return { version: 1, songId: 'test', source: 'demo', duration: end, tempo: { bpm, beats, beatsPerBar, firstDownbeat: 0 }, sections: sections || [{ t: 0, end, name: 'Verse', kind: 'verse', energy: .6 }], cues, energy: { hop: .1, values: [] }, phrases, tracks: { guitar }, rating: {} };
}
/** A session plus a tiny player: p.fret('RY', t) sets the whole hand, p.strum(t), p.whammy(v,t)... */
export function play(notes, opts = {}, chartOpts = {}) {
  const chart = Array.isArray(notes) ? chartOf(notes, chartOpts) : notes;
  const s = new GameSession({ chart, difficulty: 'hard', loot: 'off', ...opts }); const log = []; s.on('*', (e) => log.push(e));
  let held = 0;
  const p = {
    s, log, st: s.state,
    fret(want, t) { const m = mask(want); for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 5; l++) { const w = m >> l & 1, h = held >> l & 1; if (w === h || (pass === 0) !== (w === 1)) continue; held ^= 1 << l; s.input({ type: 'fret', lane: l, down: w === 1, mask: held, player: 0, time: t * 1e3 }, t); } return p; },
    strum(t, dir = 1) { s.input({ type: 'strum', dir, player: 0, time: t * 1e3 }, t); return p; },
    whammy(value, t) { s.input({ type: 'whammy', value, player: 0, time: t * 1e3 }, t); return p; },
    send(type, t, extra) { s.input({ type, player: 0, time: t * 1e3, ...extra }, t); return p; },
    to(t) { s.update(t + .015); return p; },
    hit(want, t) { return p.fret(want, t - .02).strum(t); },
    types() { return log.map(e => e.type); }, of(type) { return log.filter(e => e.type === type); },
  };
  return p;
}
export function autoplay(chart, { skill = 1, personality, rivalSeed = 1, hz = 60, ...opts } = {}) {
  const s = new GameSession({ chart, ...opts }), log = []; s.on('*', e => log.push(e)); const r = new Rival({ session: s, skill, personality, seed: rivalSeed });
  const end = chart.duration + 2; for (let i = -hz; i / hz < end; i++) { r.update(i / hz); s.update(i / hz); }
  return { s, r, log, res: s.finish() };
}
/** Anything a chart might throw at us: jacks, trills, chords, opens, taps, rolls, extended and disjoint sustains, tempo changes. */
export function randomChart(seed, { duration = 40, minGap = .055 } = {}) {
  const r = rng(seed), beats = []; for (let t = 0, len = r.range(.3, .75); t < duration + 3; t += len) { beats.push(t); if (r() < .1) len = r.range(.3, .75); }
  const notes = []; let t = 1.5;
  while (t < duration - 2) {
    const burst = r() < .5, len = r.int(3, 14), gap = burst ? r.range(minGap, .16) : r.range(.16, .7);
    for (let i = 0; i < len && t < duration - 2; i++, t += gap) {
      const x = r(), lanes = x < .05 ? 0 : x < .75 ? 1 << r.int(0, 4) : x < .95 ? r.int(1, 31) : 31, prev = notes.at(-1); let kind = 0;
      if (r() < .25) kind = 1; else if (r() < .1) kind = 2; else if (!burst && r() < .06) kind = 3; if (kind === 1 && (!prev || prev.lanes === lanes)) kind = 0;
      const dur = kind === 3 ? Math.min(gap * .8, r.range(.2, 1.2)) : r() < .15 ? r.range(.1, 2.5) : 0;
      notes.push({ t, dur, lanes, kind }); if (r() < .04 && lanes && kind === 0) { const l2 = 1 << r.int(0, 4); if (!(l2 & lanes)) notes.push({ t, dur: r.range(.1, 1.5), lanes: l2, kind }); }
    }
    t += r.range(.1, 1);
  }
  const phrases = []; for (let p = 4; p < duration - 6; p += r.range(5, 9)) phrases.push({ t: p, end: p + r.range(1.5, 4) }); for (let i = 1; i < phrases.length; i++) phrases[i - 1].end = Math.min(phrases[i - 1].end, phrases[i].t);
  const kinds = ['intro', 'verse', 'build', 'drop', 'solo', 'outro'], L = duration / 6;
  return { version: 1, songId: 'rnd' + seed, source: 'demo', duration, tempo: { bpm: 60 / (beats[1] - beats[0]), beats, beatsPerBar: 4, firstDownbeat: r.int(0, 3) }, sections: kinds.map((k, i) => ({ t: i * L, end: (i + 1) * L, name: k, kind: k, energy: .5 })), cues: [{ t: 3 * L, type: 'drop', strength: 1 }], energy: { hop: .1, values: [] }, phrases, tracks: { guitar: Object.fromEntries(DIFFICULTIES.map(d => [d, notes])) }, rating: {} };
}
