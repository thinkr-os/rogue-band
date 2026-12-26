import { DRUM_LANES, HAND_LANES, HAT, KICK, KICK_BIT, SNARE } from '../../drums/lanes.js';
import { rng } from '../../core/rng.js';
import { RNote } from '../notes.js';
import { ACCENT } from './tuning.js';

const HANDS = KICK_BIT - 1, SAME = .03;
export const laneOf = (n) => 31 - Math.clz32(n.mask);
const lanesOf = (m) => { const o = []; for (let l = 0; l <= KICK; l++) if (m >> l & 1) o.push(l); return o; };
/** Runtime drum note: an RNote with one bit, plus vel, accent and struck (song time of a strike that reached us but is not booked yet, -1 = none). */
function make(t, lane, vel) { const n = new RNote(t, 0, 1 << lane, 0); n.vel = vel; n.accent = vel >= ACCENT.note; n.struck = -1; n.shown = false; n.velocity = 0; n.limb = ''; return n; }
/** Chart notes to runtime notes: every pad on its own, sorted, the same pad twice within 30 ms merged into the louder one. */
export function buildDrumNotes(raw) {
  const all = []; for (const r of raw) if (r && Number.isFinite(r.t)) for (const l of lanesOf(r.lanes ?? 0)) all.push(make(r.t, l, Number.isFinite(r.vel) ? Math.max(0, Math.min(1, r.vel)) : .6));
  all.sort((a, b) => a.t - b.t || a.mask - b.mask); const last = [], out = [];
  for (const n of all) { const l = laneOf(n), p = last[l]; if (p && n.t - p.t < SAME) { if (n.vel > p.vel) { p.vel = n.vel; p.accent = n.accent; } continue; } last[l] = n; out.push(n); }
  return out;
}

/* ---- chart rewrites for contracts and sabotages. Plain notes in, plain notes out. The kick never moves: there is one foot. ---- */
const X = DRUM_LANES.map(l => l.home?.[0] ?? 0), Y = DRUM_LANES.map(l => l.home?.[1] ?? 0);
const reach = (a, b) => Math.hypot(X[a] - X[b], Y[a] - Y[b]);
export const repad = (m, perm) => { let o = m & ~HANDS; for (let l = 0; l < HAND_LANES; l++) if (m >> l & 1) o |= 1 << perm[l]; return o; };
const used = (notes) => { let m = 0; for (const n of notes) m |= n.lanes; return lanesOf(m & HANDS).sort((a, b) => X[a] - X[b]); };
const SAME_PADS = [0, 1, 2, 3, 4];
/** Left becomes right among the pads this chart uses. */
export function mirrorPads(notes) { const u = used(notes), perm = [...SAME_PADS]; u.forEach((l, i) => { perm[l] = u[u.length - 1 - i]; }); return perm; }
const permutations = (a) => a.length < 2 ? [a] : a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
/** How far the hands have to travel in fast passages. */
function travel(notes, perm) { let c = 0, p = -1, t = -9; for (const n of notes) { const m = n.lanes & HANDS; if (!m) continue; const l = perm[31 - Math.clz32(m)]; if (p >= 0 && n.t - t < .4 && n.t > t) c += reach(l, p) * (.4 - (n.t - t)); p = l; t = n.t; } return c; }
/** A seeded order of the pads that is really different, picked among the most comfortable third. */
export function shufflePads(notes, r, { avoid } = {}) {
  const u = used(notes); if (u.length < 2) return [...SAME_PADS]; const step = Math.max(1, Math.floor(notes.length / 500)), part = step === 1 ? notes : notes.filter((_, i) => Math.floor(i / 12) % step === 0);
  const all = permutations(u).map(p => { const o = [...SAME_PADS]; u.forEach((l, i) => { o[l] = p[i]; }); return o; }).filter(p => p.some((v, i) => v !== i) && (!avoid || p.join() !== avoid.join()));
  if (!all.length) return mirrorPads(notes); const moved = Math.min(3, u.length), far = all.filter(p => p.filter((v, i) => v !== i).length >= moved), pool = far.length ? far : all;
  const ranked = pool.map(p => ({ p, c: travel(part, p) })).sort((a, b) => a.c - b.c || (a.p.join() < b.p.join() ? -1 : 1)); return ranked[Math.floor(r() * Math.max(1, Math.ceil(ranked.length / 3)))].p;
}
const move = (notes, perm) => notes.map(n => ({ ...n, lanes: repad(n.lanes, perm) }));
export const mirror = (notes) => move(notes, mirrorPads(notes));
export const shuffle = (notes, { seed }) => move(notes, shufflePads(notes, rng(`pads${seed}`)));
/** New pads at every section. */
export function chaos(notes, { seed, sections }) {
  const secs = sections?.length ? sections : [{ t: 0, end: Infinity }], out = []; let i = 0, last;
  secs.forEach((s, k) => { const part = []; while (i < notes.length && (notes[i].t < s.end - .01 || k === secs.length - 1)) part.push(notes[i++]); if (!part.length) return; last = shufflePads(part, rng(`padchaos${seed}:${k}`), { avoid: last }); out.push(...move(part, last)); });
  return out;
}
const FRIEND = [[4, 2, 1, 3], [0, 3, 4, 2], [4, 0, 3, 1], [0, 4, 2, 1], [0, 2, 3, 1]];
/** The nearest pad in the mask `used` that is not `busy`, -1 = none. */
export function besidePad(lane, used, busy) { let best = -1, d = 9; for (let l = 0; l < HAND_LANES; l++) if (l !== lane && used >> l & 1 && !(busy >> l & 1) && reach(l, lane) < d) { d = reach(l, lane); best = l; } return best; }
/** A hand note that stands alone, with room for both hands before and after it, brings a second pad along. Never more than two hands. */
export function doubled(notes, { minGap = .24 } = {}) {
  const pads = used(notes), hands = notes.filter(n => n.lanes & HANDS), out = []; let k = 0; if (pads.length < 2) pads.push(SNARE, HAT);
  for (const n of notes) {
    out.push({ ...n }); if (!(n.lanes & HANDS)) continue; const i = k++, p = hands[i - 1], q = hands[i + 1]; if ((p && n.t - p.t < minGap) || (q && q.t - n.t < minGap)) continue;
    const f = FRIEND[31 - Math.clz32(n.lanes & HANDS)].find(l => pads.includes(l)); if (f !== undefined) out.push({ ...n, lanes: 1 << f });
  }
  return out;
}
