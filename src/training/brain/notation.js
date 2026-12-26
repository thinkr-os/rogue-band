import { KIND } from '../../core/types.js';
import { TempoMap } from '../../game/tempo.js';
import { gridClass, stepClass } from './log.js';
import { L, N_FACETS, FACETS, F_SLOTS, chartArrays, facetsOf, single, top } from './features.js';
import { midi, pitchName, tonicOf } from './theory.js';

/**
 * Riff notation, written by hand and printed for proofreading. Bars are split by "|", the number of tokens sets the grid of a bar (16 = sixteenths, 12 = triplets).
 *   .  rest    -  hold the note before    g r y b o  one fret, "gr" a chord    p  open strum
 * behind a note: ^ hammer-on or pull-off · * tap · ~ sing it (sustain, whammy) · % shred roll · m palm mute · ! accent · 5 sounds as a power chord · 8 sounds with its octave
 * A bar may start with "a:" to move the hand to position a. Positions are five rising pitches for the five frets ("E2 G2 A2 B2 D3", _ = not used).
 */
const LANE = { g: 1, r: 2, y: 4, b: 8, o: 16 }, TOKEN = /^([gryob]{1,5}|p)([\^*~%m!58x]*)$/;
export const swingShift = (beat, swing) => { if (!swing) return beat; const h = beat * 2, i = Math.floor(h + 1e-6), f = h - i, k = .5 + swing / 6; return (i + (f < .5 ? f / .5 * k : k + (f - .5) / .5 * (1 - k))) / 2; };   // sixteenths lean back towards a triplet

/** Text to note events in beats: {at, len, lanes, kind, pitch:number[], art}. */
export function parse({ riff, pos, open = null, chord = '5', beats = 4 }) {
  const P = typeof pos === 'string' ? { a: pos } : pos, hands = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v.trim().split(/\s+/).map(x => x === '_' ? null : midi(x))])); let hand = hands[Object.keys(hands)[0]]; const out = [], bars = riff.split('|'), low = open ? midi(open) : null; let cur = null;
  bars.forEach((bar, b) => {
    const tk = bar.trim().split(/\s+/); if (/^[a-z]:$/.test(tk[0])) { hand = hands[tk.shift()[0]]; if (!hand) throw new Error('no position'); } const st = beats / tk.length; if (![1, 2, 3, 4, 6, 8, 9, 12, 16, 18, 24, 32].includes(tk.length)) throw new Error(`bar ${b + 1} has ${tk.length} tokens`);
    tk.forEach((t, i) => {
      if (t === '-') { if (cur) cur.len += st; return; } if (t === '.') { cur = null; return; } const m = TOKEN.exec(t); if (!m) throw new Error(`bad token "${t}"`);
      const f = m[2]; let lanes = 0; if (m[1] !== 'p') for (const c of m[1]) lanes |= LANE[c]; const at = b * beats + i * st, got = []; for (let l = 0; l < 5; l++) if (lanes >> l & 1) { if (hand[l] == null) throw new Error(`fret ${L[l]} has no pitch in bar ${b + 1}`); got.push(hand[l]); }
      const root = got[0] ?? low ?? hand.find(x => x != null) - 0; let pitch = lanes ? got : [root]; if (got.length > 1 && chord === '5') pitch = [root, root + 7, root + 12]; else if (got.length > 1 && chord === '8') pitch = [root, root + 12]; if (f.includes('5')) pitch = [root, root + 7, root + 12]; if (f.includes('8')) pitch = [root, root + 12];
      out.push(cur = { at, len: st, lanes, kind: f.includes('^') ? KIND.HOPO : f.includes('*') ? KIND.TAP : f.includes('%') ? KIND.ROLL : KIND.STRUM, pitch, art: (f.includes('m') ? 'm' : '') + (f.includes('!') ? '!' : '') + (f.includes('~') ? 'v' : '') + (f.includes('x') ? 'x' : '') });
    });
  });
  return { events: out, bars: bars.length };
}

/**
 * Note events (beats) to a Riff. Extra fields beyond the contract: `at` (beat of every note), `art` (m mute, v vibrato, ! accent, x dead; one string per note),
 * `scale`, `tonic` (pitch class), `chords` (root pitch per bar, for the bass and the pads).
 */
export function buildRiff({ id, name, bpm, bars, beatsPerBar = 4, swing = 0, key, scale = 'minor', style, techniques = [], level = 0, source = 'generated', song, events, roots = null, lead = false }) {
  const beat = 60 / bpm, ev = [...events].sort((a, b) => a.at - b.at), tonic = tonicOf(key), T = (x) => swingShift(x, swing) * beat, notes = [], end = bars * beatsPerBar;
  ev.forEach((e, i) => {
    const nx = ev[i + 1]?.at ?? end, t = T(e.at), stop = Math.min(e.at + e.len, end), secs = T(stop) - t; let dur = 0; if (e.kind === KIND.ROLL) dur = secs - .03; else if (!/[mx]/.test(e.art || '') && (/v/.test(e.art || '') ? secs > .24 : e.len >= 1 - 1e-6 && secs >= .4)) { dur = secs - Math.min(.12, Math.max(.05, secs * .15)); if (stop > nx + 1e-6 && !e.under) dur = T(nx) - t - .06; }
    notes.push({ t: +t.toFixed(5), dur: dur > .1 ? +dur.toFixed(4) : 0, lanes: e.lanes, kind: e.kind });
  });
  return { id, name, bpm, bars, beatsPerBar, swing, key, scale, tonic, style, techniques, level, source, ...(song ? { song } : {}), notes, pitches: ev.map(e => e.pitch), at: ev.map(e => +e.at.toFixed(4)), art: ev.map(e => e.art || ''), chords: roots || rootsOf(ev, bars, beatsPerBar), lead };
}
/** The lowest pitch leaned on in each bar: what the bass should do. */
function rootsOf(ev, bars, per) { const out = []; for (let b = 0; b < bars; b++) { const w = new Map(); for (const e of ev) if (e.at >= b * per - 1e-6 && e.at < (b + 1) * per - 1e-6) { const p = e.pitch[0], k = Math.min(e.len, 2) + (Math.abs(e.at - Math.round(e.at)) < .01 ? .5 : 0) + (e.at - b * per < .01 ? 1 : 0); w.set(p, (w.get(p) || 0) + k * (1 + (60 - p) * .01)); } const best = [...w].sort((a, z) => z[1] - a[1])[0]; out.push(best ? best[0] : out[b - 1] ?? null); } return out.map(p => p ?? out.find(x => x != null) ?? 40); }

/** Riff as arrays (at a given tempo), for measuring it. */
export function riffArrays(riff, bpm = riff.bpm) { const b = 60 / riff.bpm, beats = Array.from({ length: riff.bars * riff.beatsPerBar + 2 }, (_, i) => i * b); return chartArrays(riff.notes, new TempoMap({ bpm: riff.bpm, beats, beatsPerBar: riff.beatsPerBar, firstDownbeat: 0 }), bpm / riff.bpm, { gridClass, stepClass }); }
/** Two rounds of the riff, so that the join counts as well. */
export function looped(riff, times = 2) { const len = riff.bars * riff.beatsPerBar * 60 / riff.bpm; return { ...riff, bars: riff.bars * times, notes: Array.from({ length: times }, (_, k) => riff.notes.map(n => ({ ...n, t: n.t + k * len }))).flat() }; }
/** Share of the riff's notes that exercise each facet. */
export function facetShare(riff, bpm = riff.bpm) { const A = riffArrays(looped(riff), bpm), c = new Float64Array(N_FACETS), buf = new Int32Array(F_SLOTS), out = {}; for (let i = 0; i < A.n; i++) { const n = facetsOf(A, i, buf, 0); for (let q = 0; q < n; q++) c[buf[q]]++; } for (let f = 0; f < N_FACETS; f++) if (c[f]) out[FACETS[f].id] = c[f] / A.n; return out; }
/** Fastest pace a riff really asks for (notes a second): the third quickest gap of every bar or so, so one flourish does not set the number. */
export function peakPace(riff, bpm = riff.bpm) { const A = riffArrays(looped(riff), bpm), g = []; for (let i = 0; i < A.n; i++) if (A.gap[i]) g.push(A.gap[i]); g.sort((a, b) => a - b); return g.length ? 1000 / g[Math.min(g.length - 1, Math.max(1, Math.floor(g.length * .12)))] : 1; }

/** Prints a riff like a tab: frets on top, pitches below. */
export function print(riff) {
  const per = riff.beatsPerBar, rows = [], at = riff.at || riff.notes.map(n => n.t * riff.bpm / 60);
  for (let b = 0; b < riff.bars; b++) {
    const ev = at.map((x, i) => ({ x: x - b * per, i })).filter(e => e.x >= -1e-6 && e.x < per - 1e-6), trip = ev.some(e => { const q = e.x * 4; return Math.abs(q - Math.round(q)) > .02; }), fine = trip && ev.some(e => { const q = e.x * 3; return Math.abs(q - Math.round(q)) > .02; }), res = fine ? (ev.every(e => Math.abs(e.x * 6 - Math.round(e.x * 6)) < .02) ? 6 : 8) : trip ? 3 : 4, n = per * res, lane = Array.from({ length: 5 }, () => Array(n).fill('·')), lab = Array(n).fill('');
    for (const { x, i } of ev) { const s = Math.min(n - 1, Math.round(x * res)), o = riff.notes[i], a = riff.art?.[i] || '', mark = ['●', '◦', '×', '≡'][o.kind]; const len = o.dur ? Math.max(1, Math.round(o.dur * riff.bpm / 60 * res)) : 1; for (let l = 0; l < 5; l++) if (!o.lanes || o.lanes >> l & 1) { lane[l][s] = o.lanes ? mark : '|'; for (let q = 1; q < len && s + q < n; q++) if (lane[l][s + q] === '·') lane[l][s + q] = '─'; } lab[s] = (riff.pitches?.[i] || []).slice(0, 1).map(pitchName).join('') + (riff.pitches?.[i]?.length > 1 ? '+' : '') + (a.includes('m') ? 'm' : ''); }
    rows.push({ lane, lab, n, res });
  }
  const w = 4, cell = (s) => String(s).padEnd(w), beats = rows.map(r => Array.from({ length: r.n }, (_, i) => cell(i % r.res === 0 ? 1 + i / r.res : ' ')).join('')).join('|');
  return [`${riff.name}  [${riff.style}, ${riff.key}, ${Math.round(riff.bpm)} bpm, ${riff.techniques.join(' ')}] peak ${peakPace(riff).toFixed(1)}/s`, '  ' + beats, ...[4, 3, 2, 1, 0].map(l => L[l] + ' ' + rows.map(r => r.lane[l].map(cell).join('')).join('|')), '  ' + rows.map(r => r.lab.map(cell).join('')).join('|')].join('\n');
}
export { single, top };
/** The same riff as one line of notation per bar, as it is written in the book. */
export function shorthand(riff) { const per = riff.beatsPerBar, at = riff.at || riff.notes.map(n => n.t * riff.bpm / 60), out = []; for (let b = 0; b < riff.bars; b++) { const ev = at.map((x, i) => ({ x: x - b * per, i })).filter(e => e.x >= -1e-6 && e.x < per - 1e-6), tol = riff.song ? .3 : .03, g = [4, 3, 8, 6, 12].find(r => ev.every(e => Math.abs(e.x * r - Math.round(e.x * r)) < tol)) || (riff.song ? 4 : 24), s = Array(per * g).fill('.'); for (const { x, i } of ev) { const n = riff.notes[i], k = Math.round(x * g); s[k] = (n.lanes ? [...L].filter((_, l) => n.lanes >> l & 1).join('').toLowerCase() : 'p') + ['', '^', '*', '%'][n.kind] + (riff.art?.[i] || '').replace('v', '~').replace('!', ''); const len = Math.round((riff.notes[i].dur || 0) * riff.bpm / 60 * g); for (let q = 1; q < len; q++) if (s[k + q] === '.') s[k + q] = '-'; } out.push(s.join(' ')); } return out.join(' | '); }
