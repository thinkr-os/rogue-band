import { KIND } from '../core/types.js';
import { rng } from '../core/rng.js';
import { laneCount, topLane } from './notes.js';
/** Chart rewrites used by modifiers and sabotages. All take and return plain notes {t,dur,lanes,kind} sorted by t and never mutate their input. */

export const permuteMask = (m, perm) => { let o = 0; for (let i = 0; i < 5; i++) if (m >> i & 1) o |= 1 << perm[i]; return o; };
const lowLane = (m) => topLane(m & -m);
/** [lowest, highest] lane the notes use, so easy charts stay inside their three frets. */
export function laneRange(notes, key = 'lanes') { let all = 0; for (const n of notes) all |= n[key]; return all ? [lowLane(all), topLane(all)] : [0, 4]; }
export function mirrorPerm([lo, hi]) { return [0, 1, 2, 3, 4].map(i => i < lo || i > hi ? i : lo + hi - i); }
export const relane = (notes, perm) => notes.map(n => ({ ...n, lanes: permuteMask(n.lanes, perm) }));

/** How awkward a lane order is for a human hand: wide chords and long jumps in fast passages. */
function awkward(notes, perm) {
  let cost = 0, prev = -1, pt = -9;
  for (const n of notes) {
    if (!n.lanes) continue; const m = permuteMask(n.lanes, perm), hi = topLane(m), lo = lowLane(m), span = hi - lo;
    if (span >= 4) cost += 9; else if (span === 3) cost += 3;
    if (prev >= 0 && n.t - pt < .3) { const jump = Math.abs(hi - prev); if (jump > 1) cost += (jump - 1) * (.3 - (n.t - pt)) * 6; }
    prev = hi; pt = n.t;
  }
  return cost;
}
const permutations = (a) => a.length < 2 ? [a] : a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
/** A seeded lane order that is really different from the original, picked among the most comfortable third. */
export function shufflePerm(notes, r, { avoid } = {}) {
  const [lo, hi] = laneRange(notes); if (hi - lo < 1) return [0, 1, 2, 3, 4];
  const step = Math.max(1, Math.floor(notes.length / 400)), sample = step === 1 ? notes : notes.filter((_, i) => Math.floor(i / 8) % step === 0);
  const lanes = []; for (let i = lo; i <= hi; i++) lanes.push(i);
  const all = permutations(lanes).map(p => [0, 1, 2, 3, 4].map(i => i < lo || i > hi ? i : p[i - lo]))
    .filter(p => p.filter((v, i) => v !== i).length > 1 && (!avoid || p.join() !== avoid.join()));
  if (!all.length) return mirrorPerm([lo, hi]);
  const ranked = all.map(p => ({ p, c: awkward(sample, p) })).sort((a, b) => a.c - b.c || (a.p.join() < b.p.join() ? -1 : 1));
  return ranked[Math.floor(r() * Math.max(1, Math.ceil(ranked.length / 3)))].p;
}

export const mirror = (notes) => relane(notes, mirrorPerm(laneRange(notes)));
export const shuffle = (notes, { seed }) => relane(notes, shufflePerm(notes, rng(`shuffle${seed}`)));
/** A new lane order per section; notes keep their shape within a section. */
export function chaos(notes, { seed, sections }) {
  const secs = sections?.length ? sections : [{ t: 0, end: Infinity }], out = []; let i = 0, last;
  secs.forEach((s, k) => {
    const part = []; while (i < notes.length && (notes[i].t < s.end - .01 || k === secs.length - 1)) part.push(notes[i++]);
    if (!part.length) return; last = shufflePerm(part, rng(`chaos${seed}:${k}`), { avoid: last }); out.push(...relane(part, last));
  });
  return repairKinds(out);
}
/** Two notes of one shape in a row cannot be hammered on; ask for a strum. */
export function repairKinds(notes) {
  let p = null;
  return notes.map(n => { const same = p && p.lanes === n.lanes && n.kind === KIND.HOPO; p = n; return same ? { ...n, kind: KIND.STRUM } : n; });
}
export const allStrums = (notes) => notes.map(n => n.kind === KIND.HOPO || n.kind === KIND.TAP ? { ...n, kind: KIND.STRUM } : n);
export const allTaps = (notes) => notes.map(n => n.kind === KIND.ROLL ? n : { ...n, kind: KIND.TAP });
/** Every single with room to breathe becomes a two-note chord leaning the way the line is moving. */
export function doubled(notes, { minGap = .13 } = {}) {
  const [lo, hi] = laneRange(notes); if (lo === hi) return notes.map(n => ({ ...n }));
  let p = null;
  return repairKinds(notes.map(n => {
    const q = p; p = n;
    if (!n.lanes || n.lanes & (n.lanes - 1) || n.kind === KIND.ROLL || (q && n.t - q.t < minGap)) return { ...n };
    const l = topLane(n.lanes), up = l >= hi ? false : l <= lo ? true : !q || topLane(q.lanes || 1) <= l;
    return { ...n, lanes: n.lanes | 1 << (up ? l + 1 : l - 1) };
  }));
}
/** The free lane next to a dead one, -1 = none. A lone note keeps clear of the shape before it, so a run does not turn into one repeated note. */
export function besideLane(mask, lane, [lo, hi], before = 0) {
  if (lo === hi) { lo = Math.max(0, lo - 1); hi = Math.min(4, hi + 1); } const rest = mask & ~(1 << lane); let best = -1, cost = 99;
  for (let l = lo; l <= hi; l++) { if (mask >> l & 1) continue; const c = Math.abs(l - lane) * 2 + ((rest | 1 << l) === before ? 3 : 0) + (l > 2 ? .5 : 0); if (c < cost) { cost = c; best = l; } } return best;
}
/** How many fingers a chord may take when somebody piles notes on, and how much room a lone note needs to become one. */
const FINGERS = { beginner: [2, .5], easy: [2, .4], medium: [3, .28], hard: [4, .22], expert: [4, .18] };
/** The same chord with more fingers: one more, two more where there is time to look. Added notes lie as close as they can. gap: seconds to the nearest neighbour. */
export function grownMask(mask, { range: [lo, hi], difficulty, gap }) {
  const [most, room] = FINGERS[difficulty] || FINGERS.medium, n = mask ? laneCount(mask) : 0; if (!n || (n === 1 && gap < room) || gap < .1) return mask;
  let m = mask, left = Math.min(Math.min(most, hi - lo + 1) - n, n > 1 && most > 3 && gap >= .4 ? 2 : 1);
  for (; left > 0; left--) { const a = lowLane(m), b = topLane(m); let best = -1, cost = 99; for (let l = lo; l <= hi; l++) { if (m >> l & 1) continue; const c = (l < a ? a - l : l > b ? l - b : 0) * 2 + Math.abs(l - (lo + hi) / 2) * .1; if (c < cost) { cost = c; best = l; } } if (best < 0) break; m |= 1 << best; }
  return m;
}
/** The lowest lane is played as open strums. */
export function openSeason(notes) {
  const low = 1 << laneRange(notes)[0];
  return repairKinds(notes.map(n => n.lanes === low && n.kind !== KIND.ROLL ? { ...n, lanes: 0 } : { ...n }));
}
/** Every gap of half a second or more is filled with a held note. */
export function heldHostage(notes) {
  return notes.map((n, i) => {
    const next = notes[i + 1]?.t ?? n.t + 1, gap = next - n.t;
    return n.kind === KIND.ROLL || n.dur > 0 || gap < .5 ? { ...n } : { ...n, dur: Math.min(3, gap - Math.min(.25, gap * .35)) };
  });
}
