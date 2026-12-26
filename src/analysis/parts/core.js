import { DIFFS } from '../arrange.js';
import { at, bisectL, clampInt, lowerBound } from '../dsp.js';
import { TPB, locate, quantise } from '../groove.js';
import { levelGain } from '../features.js';
import { choosePhrases, rate } from '../phrases.js';
import { makeBars } from '../structure.js';
import { findTremolo, foreground, writeTrack } from './arrange.js';
import { MODEL } from './model.js';
import { planSources, spans } from './sources.js';
import { PartEars, hint } from './transcribe.js';

/** Version of the analyser behind chart.analyser: 1 is the chart of the mix, 2 and up the notes of the instruments. Raise it when charts change. */
export const ANALYSER = 3;
/** Stems worth listening to, in the order they are preferred. Drums have ears of their own, voices too. */
export const LISTEN = ['guitar', 'keys', 'other', 'bass'];
/** When strokes in "other" are taken for the guitar's: how sure they are, how many sound together with it at least, and the share of those that have its pitch. */
const STRAY = { conf: .4, least: 24, alike: .18 };
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** Which of a Stems object's parts are there at all. */
export const audible = (stems) => LISTEN.filter(k => { const p = stems.parts[k]; return p && p.channels?.[0]?.length && (p.present ?? 1) > .02 && (p.level ?? 1) > 0; });
/** How the mix has to be scaled, from the stems alone. In small helpings, so that a page can breathe in between: call until done. */
export function* gainSteps(stems) {
  const all = Object.values(stems.parts).filter(p => p?.channels?.[0]?.length), n = all[0]?.channels[0].length ?? 0, block = 512, B = Math.min(1200, Math.max(1, Math.floor(n / block))), x = new Float32Array(B * block);
  for (let b = 0; b < B; b++) { const o = Math.floor(b * Math.max(0, n - block) / B); for (const p of all) { const l = p.channels[0], r = p.channels[1] ?? l; for (let i = 0; i < block && o + i < n; i += 2) x[b * block + i] += (l[o + i] + r[o + i]) * .5; } if (b % 60 === 59) yield; } return levelGain([x]);
}
export function gainOf(stems) { const g = gainSteps(stems); for (;;) { const r = g.next(); if (r.done) return r.value; } }

/**
 * Whole job on whole arrays, synchronous, no DOM (worker or Node).
 * @param {{stems: object, base: import('../../core/types.js').Chart}} input
 */
export function chartFromStemsCore({ stems, base }, { onProgress, debug, plain = false, model = MODEL } = {}) {
  const names = audible(stems), sr = stems.sampleRate, all = Object.values(stems.parts).filter(p => p?.channels?.[0]), n = all[0]?.channels[0].length ?? 0; if (!names.length || !n) return withParts(base);
  const ears = new PartEars({ sampleRate: sr, gain: gainOf(stems), seconds: n / sr, names, model, plain }), step = Math.round(sr * 3); for (let i = 0; i < n; i += step) { const p = piece(stems, names, i, Math.min(n, i + step)); ears.push(p.mix, p.stems); onProgress?.(.9 * Math.min(1, (i + step) / n), 'listening to each instrument'); }
  const heard = ears.finish(); if (debug) debug.ears = ears; return chartFromHeard({ heard, base, ears, duration: base.duration ?? n / sr }, { onProgress, debug });
}
/** Mono pieces of the mix and of the stems that are listened to. */
export function piece(stems, names, a, z) {
  const mix = new Float32Array(z - a), out = names.map(() => new Float32Array(z - a)); for (const [k, p] of Object.entries(stems.parts)) { const l = p?.channels?.[0]; if (!l) continue; const r = p.channels[1] ?? l, o = out[names.indexOf(k)], e = Math.min(z, l.length); if (o) for (let i = a, j = 0; i < e; i++, j++) { const v = (l[i] + r[i]) * .5; o[j] = v; mix[j] += v; } else for (let i = a, j = 0; i < e; i++, j++) mix[j] += (l[i] + r[i]) * .5; } return { mix, stems: out };
}
/** The chart of the mix, said to be one. */
export const withParts = (base) => ({ ...base, analyser: ANALYSER, parts: { guitar: { from: [{ t: 0, end: base.duration, source: 'mix' }], conf: 0 }, bass: { from: [{ t: 0, end: base.duration, source: 'mix' }], conf: 0 } } });

/** Notes that were heard + the chart of the mix (tempo, sections, cues, energy) → the finished chart. */
export function chartFromHeard({ heard, base, ears = null, duration = base.duration }, { onProgress, debug } = {}) {
  const T = base.tempo, beats = T?.beats ?? []; if (beats.length < 4 || !Object.values(heard).some(l => l.length)) return withParts(base);
  const bpb = T.beatsPerBar || 4, downs = T.downbeats ?? (() => { const o = []; for (let i = T.firstDownbeat || 0; i < beats.length; i += bpb) o.push(i); return o; })(), grid = { beats, downs, bpm: T.bpm, free: !!T.free, rigid: T.rigid ?? 1 }, bars = makeBars(grid, duration), nB = bars.length;
  const sections = (base.sections?.length ? base.sections : [{ t: 0, end: duration, kind: 'verse', energy: .5 }]).map(s => ({ ...s })), starts = bars.map(b => b.t0); { let i = 0; for (const s of sections) { s.i0 = i; const z = lowerBound(starts, s.end - .2); s.i1 = s === sections.at(-1) ? nB : clampInt(Math.max(z, i), i, nB); i = s.i1; } sections.at(-1).i1 = nB; }
  const E = base.energy, energyAt = (b) => { const s = sections.find(q => b >= q.i0 && b < q.i1), v = E?.values?.length ? at(E.values, (bars[b].t0 + bars[b].t1) / 2 / E.hop) : .5; return .5 * v + .5 * (s?.energy ?? .5); };
  // everybody plays to the same groove, so it is learned from all of them together
  const names = Object.keys(heard), every = []; for (const k of names) for (const e of heard[k]) { e.w0 = Math.min(1, .2 + e.str * e.conf); e.soft = false; every.push(e); } every.sort((a, b) => a.t - b.t); locate(every, grid, bars); const groove = quantise(every, grid, bars, { free: grid.free });
  for (const e of every) { e.k = clampInt(e.k - bars[e.bar].b0 * TPB, 0, bars[e.bar].n * TPB - 1); if (grid.free) e.gt = e.t; const far = e.conf > .6 ? .011 : .02; e.gt = Math.max(e.t - far, Math.min(e.t + far, e.gt)); }
  const lists = {}; for (const k of names) { foreground(heard[k], bars, k); if (k === 'guitar' || k === 'bass') findTremolo(heard[k]); lists[k] = Array.from({ length: nB }, () => []); let q = null; for (const e of heard[k]) { if (q && e.gt - q.gt < .03) { if (e.conf <= q.conf) continue; lists[k][q.bar].pop(); } lists[k][e.bar].push(e); q = e; } }
  // loudness of each stem next to the loudest one, over a stretch
  const lev = {}; if (ears) ears.ears.forEach((e, i) => { const x = e.front.env.bands[1].view(), y = e.front.env.bands[0].view(), c = [0]; for (let j = 0, s = 0; j < x.length; j += 100) { let v = 0; for (let q = j; q < Math.min(x.length, j + 100); q++) v += x[q] + .4 * y[q]; c.push(s += v); } lev[ears.names[i]] = { c, r: e.front.env.rate / 100 }; });
  const mean = (k, a, z) => { const l = lev[k]; if (!l) return 1; const i = clampInt(Math.floor(a * l.r), 0, l.c.length - 2), j = clampInt(Math.ceil(z * l.r), i + 1, l.c.length - 1); return (l.c[j] - l.c[i]) / (j - i); }, levels = (k, a, z) => { const top = Math.max(1e-6, ...names.map(q => mean(q, a, z))); return Math.min(1, .3 + 1.6 * mean(k, a, z) / top); };
  const listen = (k, t) => ears ? hint(ears.ears[ears.names.indexOf(k)], t) : 0, common = { lists, bars, sections, grid, energyAt, hint: listen, time: groove.time }; onProgress?.(.93, 'choosing your part');
  const g = planSources(lists, bars, sections, levels); strayed(lists, g.plan, base.tracks.guitar?.expert ?? []); const guitar = writeTrack({ ...common, plan: g.plan, rank: g.rank, fallback: base.tracks.guitar, seed: base.songId, topUp: true }); onProgress?.(.96, 'writing the notes');
  const tracks = { ...base.tracks, guitar: guitar.notes }, parts = { guitar: { from: spans(g.plan, bars, duration), conf: sure(guitar.notes.expert, g.plan, lists) } };
  let bass = null; if (lists.bass) { const plan = Array.from({ length: nB }, () => 'bass'), low = base.tracks.bass; quietBars(plan, lists.bass, bars, lists, g.plan); bass = writeTrack({ ...common, plan, rank: plan.map(() => []), fallback: low, seed: base.songId + 'b', solo: false }); tracks.bass = bass.notes; parts.bass = { from: spans(plan, bars, duration), conf: sure(bass.notes.expert, plan, lists) }; } else parts.bass = { from: [{ t: 0, end: duration, source: 'mix' }], conf: 0 };
  const rating = { ...base.rating }; for (const d of DIFFS) rating[d] = rate(guitar.notes[d]); const phrases = keepPhrases(base.phrases ?? [], guitar.notes, bars, base.sections, duration); if (debug) Object.assign(debug, { heard, bars, lists, plan: g, guitar, bass, groove, grid, sections }); onProgress?.(1, 'done');
  return { ...base, analyser: ANALYSER, tracks, rating, phrases, parts };
}
/**
 * A separator that cannot make up its mind leaves strokes of the guitar in "other". It shows: what sounds there together with the guitar has the guitar's
 * own pitches, which a real other instrument seldom does. Then a stroke that "other" and the chart of the mix agree on, and the guitar lacks, is given back to it.
 */
function strayed(lists, plan, mix) {
  if (!lists.guitar || !lists.other) return 0; const near = (l, t, w) => { let k = lowerBound(l, t - w, e => e.t); const o = []; for (; k < l.length && l[k].t <= t + w; k++) o.push(l[k]); return o; }, own = lists.guitar.flat(), add = []; let both = 0, shared = 0;
  plan.forEach((s, b) => { if (s !== 'guitar') return; for (const e of lists.other[b]) { if (e.conf < STRAY.conf) continue; const g = near(own, e.t, .035); if (g.length) { both++; if (g.some(x => x.ps.some(p => e.ps.includes(p)))) shared++; } else if (!near(own, e.t, .068).length && near(mix, e.t, .035).length) add.push([b, e]); } });
  if (both < STRAY.least || shared / both < STRAY.alike) return 0; for (const [b, e] of add) { const l = lists.guitar[b]; l.splice(lowerBound(l, e.gt, x => x.gt), 0, { ...e, key: e.ps[0] || 0, sing: e.ps, back: false, roll: null, src: 'other' }); } return add.length;
}
/** How far the notes can be trusted: the share that sits on something the ears were sure of. */
function sure(notes, plan, lists) { let s = 0, n = 0; for (const x of notes) { n++; if (x.src !== 'mix') s++; } let c = 0, m = 0; plan.forEach((k, b) => { for (const e of lists[k]?.[b] ?? []) { c += e.conf; m++; } }); return n && m ? Math.round(s / n * c / m * 100) / 100 : 0; }
/** Where the bass player really rests for more than two bars the part follows the song instead, so that nobody stands around. */
function quietBars(plan, list, bars, lists, lead) { for (let b = 0; b < bars.length;) { let z = b; while (z < bars.length && !list[z].some(e => e.conf > .45)) z++; if (z - b >= 3) for (let i = b; i < z; i++) plan[i] = 'mix'; b = Math.max(z, b + 1); } }

/** The star phrases of the song stay where they are as long as they can be won on every difficulty and do not cut a note in two. */
function keepPhrases(old, notes, bars, sections, duration) {
  const t = Object.fromEntries(DIFFS.map(d => [d, notes[d].map(n => n.t)])), count = (d, a, z) => lowerBound(t[d], z) - lowerBound(t[d], a), good = (p) => count('beginner', p.t, p.end) >= 1 && count('medium', p.t, p.end) >= 3 && count('expert', p.t, p.end) >= 4;
  const fresh = choosePhrases(bars, notes, sections, duration), out = []; for (const p of old) if (good(p)) out.push({ ...p }); for (const p of fresh) if (out.every(q => p.t > q.end + 8 || p.end < q.t - 8)) out.push(p); out.sort((a, b) => a.t - b.t);
  for (const p of out) { const X = notes.expert, i = bisectL(t.expert, p.end); if (i >= 0 && X[i].t >= p.t) p.end = Math.max(p.end, Math.min(X[i].t + X[i].dur + .02, (t.expert[i + 1] ?? duration + 1) - .02, duration)); } return out.filter((p, i) => !i || p.t >= out[i - 1].end).map(p => ({ t: r4(p.t), end: r4(p.end) }));
}
