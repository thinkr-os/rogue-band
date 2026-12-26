import { bisect } from '../../core/math.js';
import { castParts, DIFFS, writeLevel } from './arrange.js';
import { CLASSES, foldRolls, H, listen, TPB } from './listen.js';
import { vote } from './loops.js';
import { rateAll } from './rate.js';
export { DIFFS, CLASSES };
export { checkPlayable, LIMITS } from './hands.js';
export { rateDrums } from './rate.js';

/** Raise when charts change enough that stored ones should be written again. chart.drums.v holds the version a chart was made with. */
export const DRUMS_VERSION = 2;

/**
 * Hits → a copy of the chart with `tracks.drums` (five difficulties) and `drums` = {v, rating: {beginner..expert}, source, kit, loose}.
 * @param {object} chart any chart: tempo, sections, cues and energy are used, tracks.guitar carries passages without drums
 * @param {import('./listen.js').Hit[]} hits
 * @param {{source?: string, ask?: (t:number, voice:number)=>number}} [opts] ask: see loops.js. Leave it out when the hits are exact (a score, a MIDI file)
 */
export function drumsFromHits(chart, hits, { source = 'audio', ask = null, debug } = {}) {
  const duration = chart.duration, clean = hits.filter(h => h.t >= 0 && h.t < duration - .02).map(h => ({ ...h })), rolled = foldRolls(clean), heard = listen(rolled.hits, chart.tempo, duration), { bars, time, free, triplet } = heard; markRolls(heard.moments, rolled.rolls);
  const song = { ...vote(heard.moments, bars, time, free ? null : ask), bars, triplet }, parts = castParts(song, { sections: chart.sections, cues: chart.cues, energy: chart.energy, duration, ears: !!ask }), beats = chart.tempo.beats, beat = beats.length > 1 ? (beats.at(-1) - beats[0]) / (beats.length - 1) : .5;
  const drums = {}; for (const d of DIFFS) drums[d] = writeLevel(song, parts, d, { time: free ? null : time ?? ticker(beats), guitar: chart.tracks?.guitar, beat }).notes; fillPhrases(drums, chart, parts);
  if (debug) Object.assign(debug, { song, parts, hits: clean, rolls: rolled.rolls });
  return { ...chart, tracks: { ...chart.tracks, drums }, drums: { v: DRUMS_VERSION, source, kit: kitOf(clean), rating: rateAll(drums), hits: clean.length } };
}
const ticker = (b) => (k) => { const i = Math.max(0, Math.min(b.length - 2, Math.floor(k / TPB))); return b[i] + (k / TPB - i) * (b[i + 1] - b[i]); };
export function markRolls(moments, rolls) { for (const r of rolls) { const i = bisect(moments, r.t + .03, m => m.t); for (let k = Math.max(0, i - 1); k <= i && k < moments.length; k++) if (Math.abs(moments[k]?.t - r.t) < .035) moments[k].roll = r.n; } }

/** What kit this song is played on, so that the player's own drums can sound like it: 'acoustic', 'electronic' or '808'. */
function kitOf(hits) { const n = {}; for (const h of hits) n[CLASSES[h.c]] = (n[CLASSES[h.c]] || 0) + h.p; const s = (...k) => k.reduce((a, x) => a + (n[x] || 0), 0), all = s(...CLASSES) || 1; if (s('bass') / all > .1 && s('tom', 'floor', 'ride', 'crash') / all < .06) return '808'; return s('clap') > .35 * s('snare', 'clap') || s('tom', 'floor', 'ride', 'crash') / all < .03 ? 'electronic' : 'acoustic'; }

/** A star phrase without a drum note could never be won. Where one has fewer than two, the plainest thing that fits is added: the foot on the beat. */
function fillPhrases(drums, chart) {
  const beats = chart.tempo?.beats || []; for (const p of chart.phrases || []) for (const d of DIFFS) {
    const l = drums[d], a = l.findIndex(n => n.t >= p.t), inside = l.filter(n => n.t >= p.t && n.t < p.end); if (inside.length >= 2) continue; const room = { beginner: .62, easy: .5 }[d] ?? .4;
    const add = []; for (let i = bisect(beats, p.t) ; i < beats.length && beats[i] < p.end - .02; i++) { const t = beats[i]; if (t < p.t + .02 || [...inside, ...add, l[a - 1], l[a + inside.length]].some(n => n && Math.abs(n.t - t) < room)) continue; add.push({ t: Math.round(t * 1e4) / 1e4, dur: 0, lanes: 32, kind: 0, vel: .6 }); if (add.length + inside.length >= 4) break; } if (add.length) { l.push(...add); l.sort((x, y) => x.t - y.t || x.lanes - y.lanes); }
  }
}
const SCORE = { kick: 0, stomp: 0, snare: 1, ghost: 1, clap: 2, hat: 3, pedal: 3, shaker: 3, ohat: 4, tom1: 5, tom2: 5, tom3: 6, crash: 7, crash2: 7, china: 7, impact: 7, ride: 8, bell: 8, rim: 9 };
/** The demo songs carry their score: [{t, d: drum name, v}] → hits. */
export const hitsFromScore = (list) => list.filter(h => h.d in SCORE).map(h => ({ t: h.t, c: SCORE[h.d], p: h.d === 'ghost' ? .8 : 1, v: Math.min(1, h.v * (h.d === 'ghost' ? .45 : h.d === 'pedal' ? .6 : 1)) }));
