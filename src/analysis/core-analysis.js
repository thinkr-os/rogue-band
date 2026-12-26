import { FeatureExtractor, levelGain } from './features.js';
import { detectEvents } from './events.js';
import { analyseTempo } from './tempo.js';
import { barFeatures, barStats, classifySections, energyCurve, findCues, findSections, makeBars, plainSections, selfSimilarity, separate } from './structure.js';
import { annotate, findRolls } from './voices.js';
import { locate, quantise } from './groove.js';
import { buildTrack, planVoices, DIFFS } from './arrange.js';
import { choosePhrases, rate } from './phrases.js';

const r4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * Whole pipeline on raw PCM. Synchronous and DOM-free (worker or Node).
 * @param {{channels: Float32Array[], sampleRate: number, songId?: string}} input
 * @param {{onProgress?: (progress: number, phase: string) => void, debug?: object}} [opts] debug: filled with intermediate data
 */
export function analyzeCore({ channels, sampleRate, songId = 'song' }, { onProgress, debug } = {}) {
  const n = channels[0].length, duration = n / sampleRate, stereo = channels.length > 1, fx = new FeatureExtractor({ sampleRate, seconds: duration, gain: levelGain(channels) }), step = Math.max(1, Math.round(sampleRate * 8));
  for (let i = 0; i < n; i += step) { fx.push(channels[0], stereo ? channels[1] : null, i, Math.min(n, i + step)); onProgress?.(.6 * Math.min(1, (i + step) / n), 'listening'); }
  fx.finish(); return chartFromFeatures(fx, { songId, duration, onProgress, debug });
}

/** Everything after feature extraction. fx: a finished FeatureExtractor. */
export function chartFromFeatures(fx, { songId = 'song', source = 'auto', duration = fx.duration, onProgress, debug } = {}) {
  onProgress?.(.62, 'finding the hits'); const det = detectEvents(fx); onProgress?.(.68, 'finding the beat');
  const grid = analyseTempo(fx, det.events, det.D, duration); onProgress?.(.78, 'mapping the song');
  const bars = makeBars(grid, duration), bf = barFeatures(fx, bars), sim = selfSimilarity(bf), sep = grid.free ? null : separate(fx, bars, sim, grid.rigid); onProgress?.(.86, 'separating the parts');
  const events = annotate(fx, det.events, sep, det.drumRefs, det.s90 || 1), st = barStats(fx, bars, bf, events, sep), energy = energyCurve(fx, duration);
  const seams = grid.segments.slice(1).map(s => bars.findIndex(b => b.t0 >= s.t0 - .2)); const segs = findSections(bars, sim, bf, st, seams), sections = grid.free ? plainSections(segs, bars, energy) : classifySections(segs, bars, sim, st, energy, grid);
  onProgress?.(.9, 'writing the chart'); for (const e of events) e.w0 = Math.max(...e.w);
  locate(events, grid, bars); const groove = quantise(events, grid, bars, { free: grid.free }), rolls = grid.free ? [] : findRolls(events, grid);
  for (let b = 0, i = 0; b < bars.length; b++) { while (i < events.length && events[i].bar < b) i++; st[b].e0 = i; while (i < events.length && events[i].bar === b) i++; st[b].e1 = i; }
  const secE = new Float32Array(bars.length); for (const s of sections) for (let b = s.i0; b < s.i1; b++) secE[b] = s.energy; const barE = bars.map(b => { const a = Math.max(0, Math.floor(b.t0 / energy.hop)), z = Math.min(energy.values.length, Math.max(a + 1, Math.ceil(b.t1 / energy.hop))); let s = 0; for (let i = a; i < z; i++) s += energy.values[i]; return s / Math.max(1, z - a); }), energyAt = (b) => .5 * barE[b] + .5 * secE[b];
  const base = { fx, events, grid, groove, bars, sections, st, rolls, seed: songId, free: grid.free, energyAt, sim }, g = planVoices(events, bars, sections, st), guitar = buildTrack({ ...base, ...g });
  const p2 = planVoices(events, bars, sections, st, { avoid: g.plan, favour: [.45, .3, 2.4, .9] }), bass = buildTrack({ ...base, ...p2, seed: songId + 'b', solo: false }); onProgress?.(.97, 'tuning up');
  const cues = findCues(fx, sections, bars, st, events, grid).filter(c => !grid.free || c.type === 'hit'), phrases = choosePhrases(bars, guitar.notes, sections, duration), rating = {}; for (const d of DIFFS) rating[d] = rate(guitar.notes[d]);
  if (debug) Object.assign(debug, { fx, det, grid, bars, sep, events, st, sections, groove, rolls, plan: g.plan, plan2: p2.plan, guitar, bass, sim });
  onProgress?.(1, 'done');
  return {
    version: 1, songId, source, duration,
    tempo: { bpm: Math.round(grid.bpm * 1000) / 1000, beats: grid.beats.map(r4), beatsPerBar: grid.beatsPerBar, firstDownbeat: grid.firstDownbeat, downbeats: grid.downs, rigid: Math.round(grid.rigid * 100) / 100, free: grid.free },
    sections: tidySections(sections, duration), cues: cues.map(c => ({ ...c, t: r4(c.t) })), energy, phrases,
    tracks: { guitar: guitar.notes, bass: bass.notes }, rating,
  };
}
/** Contiguous from 0 to the end of the song. */
function tidySections(all, duration) { const s = all.filter((q, i) => !i || q.t < duration - .1); return s.map((q, i) => ({ t: i ? r4(q.t) : 0, end: i + 1 < s.length ? r4(s[i + 1].t) : duration, name: q.name, kind: q.kind, energy: Math.round(q.energy * 1000) / 1000 })); }
