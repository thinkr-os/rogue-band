import { KIND } from '../../core/types.js';
import { rng } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { single, top } from './features.js';
import { HANDS, STYLES, cellOf, makeRiff, pulse, scaleOf, tempoFor, voice } from './generator.js';
import { buildRiff, facetShare } from './notation.js';
import { SCALE_NAME, tonicOf } from './theory.js';

/**
 * Turns a problem combination into something to play, stage by stage:
 *   alone    the pattern by itself with room to breathe   faster  the same, packed closer    joined  a note before and after, and a pulse underneath
 *   moved    on the neighbouring frets as well             riff    woven into a riff that is real music
 * Every call with another seed gives other company for the same fingers. The pace is that of the critical note, in notes a second.
 */
const room = (n, nL) => { let u = 0; for (const x of n) u |= x.lanes; if (!u) return { up: 0, down: 0 }; const hi = top(u), lo = Math.log2(u & -u); return { up: nL - 1 - hi, down: lo }; };
const slide = (c, by) => ({ ...c, notes: c.notes.map(x => ({ ...x, lanes: by > 0 ? x.lanes << by : x.lanes >> -by })) });
const near = (l, nL, r) => l <= 0 ? 1 : l >= nL - 1 ? nL - 2 : l + r.pick([1, -1]);
export const canMove = (combo, difficulty = 'hard') => { if (combo.scope !== 'combo') return false; const q = room(combo.notes, (HANDS[difficulty] || HANDS.hard).nL); return q.up + q.down > 0; };

/** Special versions for the way it breaks: practise what actually goes wrong. Returns {cell, say} or null. */
function remedy(combo, cell, how) {
  const k = combo.fails?.index ?? cell.notes.length - 1, n = cell.notes, a = n[k - 1], b = n[k]; if (!a || !b || cell.steps) return null;
  if (how === 'uncaught' && a.lanes && b.lanes && top(a.lanes) > top(b.lanes)) return { cell: { id: cell.id, notes: [{ lanes: b.lanes, kind: 0 }, { lanes: a.lanes, kind: 1 }, { lanes: b.lanes, kind: 1 }], units: [1, 1] }, say: 'The lower finger goes down first. Then pull.' };
  if (how === 'uncaught') return { cell: { id: cell.id, notes: [a, b, a, b].map((x, i) => ({ lanes: x.lanes, kind: i % 2 ? 1 : 0 })), units: [1, 2, 1] }, say: 'Hammer it down like you mean it.' };
  if (how === 'wrong' && (!single(b.lanes) || !single(a.lanes))) { const u = [...cell.units]; u[k - 1] = 2; return { cell: { ...cell, units: u }, say: 'Twice the time to change shape. Every finger at once.' }; }
  if (how === 'nostrum') return { cell: { id: cell.id, notes: n.map(() => ({ lanes: b.lanes || a.lanes, kind: 0 })), units: cell.units }, say: 'Only the strumming hand first. The fret stays put.' };
  if (how === 'stuck') { const u = [...cell.units]; u[k - 1] = Math.min(4, u[k - 1] + 1); return { cell: { ...cell, units: u }, say: 'Lift, then land. There is time for both.' }; }
  if (how === 'early') { const u = [...cell.units]; u[k - 1] = Math.min(4, u[k - 1] * 2); return { cell: { ...cell, units: u }, say: 'Wait for it. The gap before the last one is on purpose.' }; }
  return null;
}
const isBroad = (c) => c.scope === 'lane' || c.scope === 'technique' || c.scope === 'shape' || !!(c.facet && c.notes.length < 2);
/** The tempo a drill comes out at. A rhythm dictates it; for fingers there is a choice of step sizes (sub, notes to a beat), and the one nearest to the band wins. sub: stay with this one if the style can take it. */
export function drillTempo(combo, pace, style, { bpm = null, sub = null } = {}) {
  const st = STYLES[style] || STYLES.hardrock; if (isBroad(combo)) return pulse(Math.min(pace, 11), st, { near: bpm, bend: bpm ? 1.12 : 1 }); const c = cellOf(combo); if (c.steps) return { bpm: clamp(pace * (c.steps[combo.fails.index - 1] || Math.min(...c.steps)) * 60, 54, 190), sub: Math.round(1 / Math.min(...c.steps)) };
  if (sub) { const b = pace * 60 / sub; if (b >= Math.max(pace < 1.05 ? 48 : 60, st.bpm[0] * .78) && b <= st.bpm[1] * 1.12) return { sub, bpm: b }; } return tempoFor(pace, style, { bpm });
}
/** One drill riff. {combo, stage, pace, style, key, seed, bpm (keep near this), sub (keep these steps), difficulty, prep} */
export function drill(combo, { stage = 'alone', pace = 3, style = 'hardrock', key = null, seed = 1, bpm = null, sub: keep = null, difficulty = 'hard', prep = false } = {}) {
  const st = STYLES[style] || STYLES.hardrock, hands = HANDS[difficulty] || HANDS.hard, r = rng(seed * 7703 + 11), nL = Math.max(hands.nL, ...combo.notes.map(n => n.lanes ? top(n.lanes) + 1 : 1)); key ??= `${st.keys[0]} ${SCALE_NAME[st.scales[0]]}`; pace = clamp(pace, .8, 12);
  if (combo.scope === 'lane' || combo.scope === 'technique' || (combo.facet && combo.notes.length < 2) || stage === 'riff') return woven(combo, { pace, style, key, seed, bpm, keep, difficulty, r, stage });
  let c = cellOf(combo), say = '', trip = false; if (prep) { const m = remedy(combo, c, combo.fails?.how); if (m) { c = m.cell; say = m.say; } }
  const { sub, bpm: tempo } = drillTempo(combo, pace, style, { bpm, sub: keep }); if (c.steps) trip = c.steps.some(x => Math.abs(x * 4 - Math.round(x * 4)) > .02); else c.steps = c.units.map(u => u / sub);
  const u = c.rhythm ? (trip ? 1 / 3 : .5) : 1 / sub, ph = c.phase || 0, len = c.steps.reduce((a, b) => a + b, 0) + ph, moves = room(c.notes, nL), by = stage === 'moved' ? (moves.up && (!moves.down || r() < .5) ? 1 : moves.down ? -1 : 0) : 0, bars = len > 3 ? 4 : 2, end = bars * 4; let ev = []; const put = (cell, at, extra) => { let q = at; cell.notes.forEach((n, i) => { ev.push({ at: q, len: Math.min(1, cell.steps[i] ?? 1), lanes: n.lanes, kind: n.kind, hard: i === 0, hot: true, crit: i === (cell.crit ?? cell.notes.length - 1), last: i === cell.notes.length - 1, ...extra }); q += cell.steps[i] ?? 0; }); return q; };
  const lead = stage === 'joined' || stage === 'moved' ? 1 : 0, need = len + (lead ? 2 * u : 0) + u, slot = need <= 1.01 && (stage !== 'alone' || pace < 2.2) ? 1 : need <= 2.01 ? 2 : need <= 4.01 ? 4 : 8; const spots = [], tight = len + u, twin = stage !== 'alone' && !lead && !ph && tight * 2 <= 4 - (tight % 1 ? 0 : .01) && slot > tight + .01 && tight * 4 % 1 < .01; for (let b = 0; b + len < end - 1e-6; b += slot) spots.push(b); if (twin) { spots.length = 0; const wide = tight * 2 > 2 ? 4 : 2, alt = r() < .5; for (let b = 0; b < end; b += wide) { spots.push(b); if ((b / wide) % 2 || !alt || wide === 4) spots.push(b + tight); } } else if (slot > 1 && spots.length > 3 && r() < .5) spots.splice(spots.length - 1, 1);
  if (slot === 1) for (const drop of r.pick([[3], [7], [3, 7]])) spots.splice(spots.indexOf(drop), spots.includes(drop) ? 1 : 0); let k = 0; const beatUnder = st.mute > .5 || r() < .6;
  if (!twin && slot * 120 / tempo > 1.9) for (let b = 0; b + len < end - 1e-6; b += slot) if (!spots.includes(b)) spots.push(b);   // room to breathe, but nobody stands around
  for (const b of spots.sort((a, b) => a - b)) {
    const cell = by && k++ % 2 ? slide(c, by) : c, f = cell.notes[0], z = cell.notes[cell.notes.length - 1], lf = f.lanes ? top(f.lanes) : 0, lz = z.lanes ? top(z.lanes) : 0, off = lead ? Math.max(u, trip ? 1 / 3 : u) : 0, on = lead ? (off <= .5 && slot >= 2 ? Math.ceil(off) : off) : 0, at = b + ph + (lead ? (ph >= off ? 0 : Math.ceil(on)) : 0);
    if (lead) ev.push({ at: at - off, len: off, lanes: 1 << near(lf, nL, r), kind: 0, hard: Math.abs((at - off) % 1) < .01 }); const q = put(cell, at); if (lead && q + u < b + slot - .01) ev.push({ at: q + (sub > 2 && slot > 2 ? u * 2 : u), len: .5, lanes: 1 << near(lz, nL, r), kind: 0 });
    if (beatUnder && stage !== 'alone' && slot >= 2) for (let x = Math.ceil(q + u * 2.5); x < b + slot - Math.ceil(on) - .01; x++) ev.push({ at: x, len: .5, lanes: single(f.lanes) && lf ? 1 << (lf - 1) : 1, kind: 0, low: true });
  }
  const low = 1 << Math.max(0, Math.min(...c.notes.map(n => n.lanes ? Math.log2(n.lanes & -n.lanes) : 1)) - 1), out = finishDrill(fill(ev, end, tempo, low), { st, style, key, bars, bpm: tempo, combo, say, stage, end, r }); out.sub = sub; return out;
}
/** A slow pattern with a long wait after it is dead air: the resting hand keeps the beat until it comes round again. */
function fill(ev, end, tempo, lanes) {
  const beat = 60 / tempo; ev.sort((a, b) => a.at - b.at); const add = []; for (let i = 0; i < ev.length; i++) { const a = ev[i], next = ev[i + 1]?.at ?? end + ev[0].at, gap = next - a.at; if (gap * beat <= 2.3) continue; const step = beat < .7 ? 2 : 1; for (let x = Math.ceil(a.at + 1 - 1e-6); x <= next - 1 + 1e-6; x += step) if (x < end - .5) add.push({ at: x, len: .9, lanes, kind: 0, low: true }); } return ev.concat(add);
}

function finishDrill(ev, { st, style, key, bars, bpm, combo, say, stage, end, r }) {
  ev = ev.filter(e => e.at < end - .02 && e.at >= 0).sort((a, b) => a.at - b.at).filter((e, i, a) => !i || e.at - a[i - 1].at > .05 || e.hot); for (let i = ev.length - 1; i > 0; i--) if (ev[i].at - ev[i - 1].at < .05) ev.splice(ev[i].hot ? i - 1 : i, 1);
  ev.forEach((e, i) => { const nx = ev[i + 1]?.at ?? end; e.len = Math.min(e.last && stage === 'alone' ? Math.min(1.5, 1.1 * bpm / 60) : e.len, nx - e.at); if (e.kind === KIND.HOPO && (!i || ev[i - 1].lanes === e.lanes)) e.kind = 0; if (e.last && nx - e.at > 1.2) e.art = 'v'; }); const z = ev.filter(e => e.last && e.lanes), home = z.length ? Math.min(2, Math.log2(z[z.length - 1].lanes & -z[z.length - 1].lanes)) : 0;
  ev.role = ev.some(e => e.lanes & (e.lanes - 1)) && ev.filter(e => e.lanes & (e.lanes - 1)).length > ev.length * .4 ? 'chords' : 'melody'; ev.feel = 'drill'; const scale = scaleOf(key), v = voice(ev, { st, tonic: tonicOf(key), scale, bars, prog: r.pick(st.prog), home, style }); const riff = buildRiff({ id: `drill-${combo.id}-${stage}-${Math.round(r() * 1e6).toString(36)}`, name: combo.name, bpm: +bpm.toFixed(2), bars, key, scale, style, techniques: [], level: 0, source: 'generated', events: ev, roots: v.roots, lead: v.lead });
  riff.share = facetShare(riff); riff.focus = ev.map((e, i) => e.hot ? i : -1).filter(i => i >= 0); riff.crit = ev.map((e, i) => e.crit ? i : -1).filter(i => i >= 0); riff.stage = stage; riff.combo = combo.id; riff.say = say; return riff;
}
/** Broad troubles, and the last stage of every combination: a whole riff around it. */
function woven(combo, { pace, style, key, seed, bpm, keep, difficulty, r, stage }) {
  const broad = isBroad(combo), c = broad ? null : cellOf(combo), t = broad ? null : drillTempo(combo, pace, style, { bpm, sub: keep }); let o;
  if (broad) o = { facets: [combo.facet || 'strum'], pace: Math.min(pace, 11), near: bpm }; else if (c.steps) { const cr = c.steps[combo.fails.index - 1] || .25; o = { cells: [c], bpm: t.bpm, pace: pace * cr / Math.min(...c.steps) }; } else { c.steps = c.units.map(u => u / t.sub); o = { cells: [{ ...c, st: 1 / t.sub }], bpm: t.bpm, pace: t.sub * t.bpm / 60 }; }
  const slow = 960 / (t?.bpm || 100) > 11, riff = makeRiff({ ...o, style, key, seed: r.int(1, 1e6), difficulty, bars: o.cells && o.cells[0].steps.reduce((a, b) => a + b, 0) > 3 ? 4 : slow ? 2 : r.pick([2, 4]) }); riff.stage = stage; riff.combo = combo.id; riff.id = `drill-${combo.id}-${stage}-${seed}`; if (broad) riff.crit = riff.focus = focusOf(riff, combo.facet); return riff;
}
/** The notes of a riff that exercise a facet. */
import { FACETS, F_SLOTS, facetIndex, facetsOf } from './features.js';
import { riffArrays } from './notation.js';
export function focusOf(riff, facet) { const want = facetIndex(facet); if (want < 0) return []; const A = riffArrays(riff), buf = new Int32Array(F_SLOTS), out = []; for (let i = 0; i < A.n; i++) { const n = facetsOf(A, i, buf, 0); for (let q = 0; q < n; q++) if (buf[q] === want) { out.push(i); break; } } return out; }
export { FACETS };
