import { clamp } from '../core/math.js';
import { KICK_BIT } from '../drums/lanes.js';
import { KIND, NS } from '../core/types.js';
import { rng } from '../core/rng.js';
import { laneCount, lowerBound, RNote } from './notes.js';
import { laneRange } from './transforms.js';
import { buildDrumNotes } from './drums/notes.js';

/**
 * BLOCK NOTES. Whatever is thrown at somebody with a neck or a kit arrives as a note: an odd chord with a shield over it, in the song's own time, right where the attack
 * would land. Hit it and the attack is stopped, hit it perfectly and it goes back to whoever sent it, let it go and the attack lands. It is a bonus: missing it costs no streak.
 *
 * lead: seconds from the throw to the note, never shorter, and `reach` longer at most. room: free seconds kept on both sides of it, ordinary notes in there make way.
 * apart: seconds between two of them. pay: how much more than an ordinary note it is worth.
 */
export const GUARD_NOTE = { lead: 1.9, reach: 1.9, apart: 1, pay: 3, late: 1.5, room: { beginner: .5, easy: .42, medium: .34, hard: .28, expert: .22 } };
/** How many fingers, by difficulty. */
const FINGERS = { beginner: 2, easy: 2, medium: 2, hard: 3, expert: 3 };
const bits = (m) => laneCount(m), wide = (m) => 31 - Math.clz32(m) - (31 - Math.clz32(m & -m));

/** Every chord this difficulty may ask for, the odd ones: fingers with gaps between them wherever the neck is wide enough. */
export function oddShapes([lo, hi], difficulty, fewer = 0) {
  if (hi - lo < 1) { lo = Math.max(0, lo - 1); hi = Math.min(4, lo + 2); } const room = hi - lo + 1, n = clamp((FINGERS[difficulty] || 2) - fewer, 1, Math.max(1, room > 2 ? room - 1 : room)), all = [];
  for (let m = 1; m < 32; m++) if (!(m & ~(((1 << room) - 1) << lo)) && bits(m) === n) all.push(m);
  const gaps = all.filter(m => wide(m) >= n), easy = difficulty === 'beginner' || difficulty === 'easy', near = gaps.filter(m => wide(m) <= (easy ? 2 : 3)); return near.length ? near : gaps.length ? gaps : all;
}
/** Two pads that nobody hits together by accident. */
const PADS = { beginner: [[0, 4]], easy: [[0, 4], [2, 4]], medium: [[0, 4], [2, 3], [2, 4]], hard: [[2, 4], [2, 3], [1, 3], [3, 4]], expert: [[2, 4], [1, 3], [3, 4], [1, 2]] };

/** When to play it: in time with the song, where the fewest notes have to make way, never on top of hidden loot or a roll. Returns the time or -1. */
function spot(s, from, to, room) {
  const N = s.notes, last = N[N.length - 1]?.t ?? 0; to = Math.min(to, last - .1); if (to < from) return -1; const at = []; for (let b = Math.ceil(s.tempo.beatAt(from) * 2 - 1e-6) / 2, t; (t = s.tempo.timeAt(b)) <= to; b += .5) at.push([t, b % 1 ? .8 : 0]);
  for (let i = lowerBound(N, from); i < N.length && N[i].t <= to; i++) if (!N[i].leader && !N[i].guard) at.push([N[i].t, .5]);
  let best = -1, cost = 1e9;
  for (const [t, off] of at) {
    let c = off + (t - from) * .7, ok = true;
    for (let i = lowerBound(N, t - 8); ok && i < N.length && N[i].t < t + room; i++) {
      const n = N[i], d = Math.abs(n.t - t); if (n.guard) { if (d < GUARD_NOTE.apart) ok = false; continue; } if (n.kind === KIND.ROLL && n.t < t + room && n.holdEnd > t - room) ok = false;
      if (d < room) { if (n.run >= 0) ok = false; if (n.leader) continue; c += (d < .03 ? .3 : 1) + (n.ph >= 0 ? .6 : 0); } else if (n.t < t && n.holdEnd > t - .05) c += 1.2;   // a held note would have to end early
    }
    if (ok && c < cost) { cost = c; best = t; }
  }
  return best;
}
/**
 * Put a block note on somebody's neck for an attack thrown at t. Returns the group {id, t, notes, state} the fight waits for, or null when this one has no way to play it
 * (singers, robots that do not defend, the last seconds of a song): then the attack simply takes its time.
 */
export function raiseGuard(s, id, t, from) {
  if (s.singer || s.over || s.done || (s.rival && !s.rival.guards)) return null; const n = s.guards = (s.guards || 0) + 1, r = rng(`guard:${s.seed}:${n}`), room = (GUARD_NOTE.room[s.difficulty] || .34) * (s.drums ? 1.15 : 1), k = s.rate || 1, prev = s.lastGuardT ?? -9;
  const a = Math.max(t + GUARD_NOTE.lead * k + s.grace, prev + GUARD_NOTE.apart), at = spot(s, a, a + GUARD_NOTE.reach * k, room); if (at < 0) return null; const g = { id, from, t: at, notes: null, state: 'open' };
  if (s.drums) { let used = 0; for (const x of s.notes) used |= x.lanes0; const sets = PADS[s.difficulty] || PADS.medium, fit = sets.filter(p => p.every(l => used >> l & 1)), p = (fit.length ? fit : sets)[r.int(0, (fit.length ? fit : sets).length - 1)]; g.notes = buildDrumNotes([{ t: at, lanes: p.reduce((m, l) => m | 1 << l, 0) & (KICK_BIT - 1), vel: .7 }]); }
  else {
    const near = [], N = s.notes; for (let i = lowerBound(N, at - 3); i < N.length && N[i].t < at + 1.5; i++) near.push(N[i].mask); const all = oddShapes(laneRange(N, 'lanes0'), s.difficulty, s.tuning.guardEase || 0), fresh = all.filter(m => m !== s.lastGuard && !near.includes(m)), from2 = fresh.length ? fresh : all;
    const m = s.lastGuard = from2[r.int(0, from2.length - 1)], x = new RNote(at, 0, m, s.fx.on.magnet && at < s.fx.on.magnet.until ? KIND.TAP : KIND.STRUM); g.notes = [x];
  }
  for (const x of g.notes) x.guard = g; s.lastGuardT = at; s.replaceNotes(at - room, at + room, g.notes, t); for (const [i, p] of s.villainy.phrases.entries()) if (p?.total > 0 && p.left <= 0 && !p.done && !p.broken) s.villainy.finish(i, t);
  s.emit('guardNote', { id, note: g.notes[0], lanes: g.notes.reduce((m, x) => m | x.mask, 0), at }, t); return g;
}
/** Has it been decided? 'open' until every part of it is judged. A kit has two pads to hit: one Perfect among them is enough. */
export function guardState(g, t, grace = 0) {
  if (g.state !== 'open') return g.state; let open = false, lost = false, fine = false; for (const n of g.notes) { if (n.state === NS.PENDING) open = true; else if (n.state === NS.MISSED) lost = true; else if (n.acc === 'perfect' && (!n.auto || n.auto === 'assist')) fine = true; }
  if (lost || (open && t > g.t + GUARD_NOTE.late + grace)) g.state = 'missed'; else if (!open) g.state = fine ? 'perfect' : 'hit'; return g.state;
}
