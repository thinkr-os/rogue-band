import { rng } from '../../src/core/rng.js';
/** Deterministic, musically shaped Chart for testing consumers without the analysis module. 120 BPM, 64 s, with a build and a drop. */
export function fakeChart({ bpm = 120, duration = 64, seed = 7 } = {}) {
  const r = rng(seed), b = 60 / bpm, beats = []; for (let t = 0; t <= duration; t += b) beats.push(+t.toFixed(4));
  const kinds = ['intro', 'verse', 'build', 'drop', 'breakdown', 'chorus', 'solo', 'outro'], L = duration / kinds.length, en = [.25, .5, .7, 1, .3, .8, .95, .4];
  const sections = kinds.map((kind, i) => ({ t: i * L, end: (i + 1) * L, name: kind[0].toUpperCase() + kind.slice(1), kind, energy: en[i] }));
  const make = (step, maxLanes, chord, hopo) => { const out = []; for (let t = 2 * b; t < duration - 2; t += step * b) { const s = Math.min(7, Math.floor(t / L)); if (r() > .35 + en[s] * .6) continue; const l = r.int(0, maxLanes - 1); let lanes = 1 << l; if (r() < chord) lanes |= 1 << ((l + r.int(1, 2)) % maxLanes); const prev = out.at(-1), long = r() < .12; const dur = long ? b * r.int(1, 3) : 0; if (prev && prev.t + prev.dur > t - b * .24) continue; const h = hopo && prev && t - prev.t < b * .4 && prev.lanes !== lanes && (lanes & (lanes - 1)) === 0; out.push({ t: +t.toFixed(4), dur, lanes: r() < .02 ? 0 : lanes, kind: h ? 1 : 0 }); } if (step <= .25) { out.push({ t: 3 * L - b, dur: b * .9, lanes: 2, kind: 3 }); out.sort((a, c) => a.t - c.t); } return out; };
  const guitar = { beginner: make(2, 3, 0, false), easy: make(1, 3, .08, false), medium: make(.5, 4, .15, false), hard: make(.5, 5, .22, true), expert: make(.25, 5, .25, true) };
  const values = []; for (let t = 0; t < duration; t += .1) values.push(en[Math.min(7, Math.floor(t / L))] * (.85 + .15 * Math.cos(t / b * 2 * Math.PI)));
  const phrases = [6, 18, 27, 38, 47, 55].map(t => ({ t, end: t + 3 }));
  return { version: 1, songId: 'fake', source: 'demo', duration, tempo: { bpm, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections, cues: [{ t: 2 * L, type: 'build', strength: .8 }, { t: 3 * L, type: 'drop', strength: 1 }, { t: 4 * L, type: 'break', strength: .7 }], energy: { hop: .1, values }, phrases, tracks: { guitar, bass: guitar }, rating: { beginner: 1, easy: 2, medium: 4, hard: 6, expert: 8 } };
}
