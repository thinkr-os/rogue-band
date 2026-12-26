import { DIFFICULTIES, KIND, NS } from '../../core/types.js';
import { popcount5 } from '../../core/math.js';
import { buildNotes, lowerBound, topLane } from '../../game/notes.js';
import { doubled, laneRange } from '../../game/transforms.js';

/**
 * What a pair of hands can do on each difficulty: smallest gap for a note the dungeon adds, frets in use, how much room a chord needs
 * (0: no chords), strums per second asked for in a roll (0: no rolls), longest jump allowed in a quick passage.
 */
export const HANDS = {
  beginner: { gap: .6, lanes: 3, chord: 0, roll: 0, jump: 1 },
  easy: { gap: .42, lanes: 3, chord: 0, roll: 2.2, jump: 1 },
  medium: { gap: .25, lanes: 4, chord: .3, roll: 3, jump: 2 },
  hard: { gap: .15, lanes: 5, chord: .22, roll: 4, jump: 2 },
  expert: { gap: .085, lanes: 5, chord: .17, roll: 5, jump: 2 },
};
export const QUICK = .165;
const single = (m) => m !== 0 && (m & (m - 1)) === 0;
const lane1 = (m) => m ? topLane(m & -m) : 0;
const tapped = (k) => k === KIND.HOPO || k === KIND.TAP;

/** Hands for a chart: an imported chart may use more frets on Easy than ours does. */
export function handsFor(chart, track, difficulty) {
  const h = HANDS[difficulty] || HANDS.medium, notes = chart.tracks[track]?.[difficulty] || []; if (!notes.length) return { ...h };
  const top = laneRange(notes)[1] + 1, chords = notes.reduce((c, n) => c + (popcount5(n.lanes) > 1 ? 1 : 0), 0);
  return { ...h, lanes: Math.max(2, top), chord: h.chord || (chords > notes.length * .03 ? .45 : 0) };
}
/** Neighbouring difficulty that exists on this track, or null. */
export function neighbour(chart, track, difficulty, dir) { for (let i = DIFFICULTIES.indexOf(difficulty) + dir; i >= 0 && i < 5; i += dir) if (chart.tracks[track]?.[DIFFICULTIES[i]]?.length) return DIFFICULTIES[i]; return null; }
/** Orange notes for somebody who has never needed the fifth fret: they move to a neighbour, keeping the line in motion. */
export function fold(notes, lanes) {
  if (lanes >= 5) return notes; const lim = (1 << lanes) - 1; let prev = -1;
  return notes.map(n => {
    if (n.lanes <= lim) { prev = topLane(n.lanes); return n; }
    let m = n.lanes; while (m > lim) { const hi = topLane(m); m &= ~(1 << hi); let l = lanes - 1; if (single(n.lanes) && l === prev) l--; while (l > 0 && m >> l & 1) l--; m |= 1 << l; }
    prev = topLane(m); return { ...n, lanes: m };
  });
}

/**
 * Makes a list of plain notes legal: sorted, nothing the dungeon added (`fresh`) closer to its neighbours than the hands allow, frets in range,
 * quick leaps and quick chord changes eased wherever the dungeon had a finger in it, and no hammer-on that cannot be hammered.
 */
export function tidy(list, hands, before = null, after = null) {
  const src = list.filter(n => Number.isFinite(n.t)).sort((a, b) => a.t - b.t || (b.tag ? 1 : 0) - (a.tag ? 1 : 0)), lim = (1 << hands.lanes) - 1, out = [];
  for (const n of src) {
    if (n.fresh && n.lanes > lim) n.lanes = 1 << (hands.lanes - 1);
    if (n.fresh && ((before && n.t - before.t < hands.gap - .004) || (after && after.t - n.t < hands.gap - .004))) continue;
    const p = out[out.length - 1];
    if (p && n.t - p.t < .002 && !n.fresh && !p.fresh) { out.push(n); continue; }   // struck together, held for different lengths
    if (p && n.t - p.t < hands.gap - .004 && (n.fresh || p.fresh)) { if (n.fresh || p.tag) { if (n.fresh) continue; } else { out.pop(); } }
    out.push(n);
  }
  let p = before, pe = before ? before.t + (before.dur || 0) : -9;
  for (let i = 0; i < out.length; i++) {
    const n = out[i], together = p && n.t - p.t < .002; if (together) continue;
    const g = p ? n.t - p.t : 9, mine = n.fresh || n.moved || p?.fresh || p?.moved;
    if (mine && g < QUICK && p.lanes && n.lanes) {
      if (!single(n.lanes) && !single(p.lanes) && n.lanes !== p.lanes) n.lanes &= -n.lanes;
      const a = topLane(p.lanes), b = topLane(n.lanes); if (Math.abs(a - b) > hands.jump && single(n.lanes)) n.lanes = 1 << Math.max(0, Math.min(hands.lanes - 1, a + (b > a ? hands.jump : -hands.jump)));
    }
    if (tapped(n.kind) && (!p || n.lanes === p.lanes || (mine && ((n.lanes & p.lanes) || !n.lanes)) || p.kind === KIND.ROLL || g > .6 || (p.gem))) n.kind = KIND.STRUM;
    p = n; pe = n.t + n.dur;
  }
  return out;
}

/** Chart notes for any track and difficulty, after the session's own contracts (mirror, chaos…). Cached. */
export class Sources {
  constructor(chart, { seed = 1, transforms = [] } = {}) { this.chart = chart; this.seed = seed; this.fx = transforms; this.cache = new Map(); }
  get(track, difficulty) {
    const key = track + ':' + difficulty; let l = this.cache.get(key); if (l) return l; l = this.chart.tracks[track]?.[difficulty] || [];
    for (const f of this.fx) l = f(l, { seed: this.seed, sections: this.chart.sections, difficulty }); this.cache.set(key, l); return l;
  }
  /** Notes of a room's line within [a,b), folded to the player's frets. `plus` doubles an Expert line that has nowhere left to go. */
  cut({ track, difficulty, plus = false }, a, b, hands) {
    const l = this.get(track, difficulty), i0 = lowerBound(l, a), i1 = lowerBound(l, b); let part = l.slice(i0, i1); if (plus) part = doubled(part, { minGap: hands.chord || .2 });
    const min = Math.max(.084, hands.gap * .55); let last = -9; part = part.filter(n => { if (n.t - last > .002 && n.t - last < min) return false; last = n.t; return true; });   // somebody else's line, at a speed your hands know
    return fold(part, hands.lanes).map(n => ({ t: n.t, dur: n.dur, lanes: n.lanes, kind: n.kind }));
  }
}

/** The only door through which the dungeon changes a running session's notes. */
export class Surgery {
  constructor(session, hands) { this.s = session; this.hands = hands; this.air = []; this.edits = 0; }
  /** Keep [a,b] free of anything new (the air around door gems). */
  reserve(a, b) { this.air.push([a, b]); }
  /** Pending notes in [a,b) as plain objects. `ref` is the runtime note. */
  read(a, b) {
    const { notes, front } = this.s, out = []; for (let i = Math.max(front, lowerBound(notes, a)); i < notes.length && notes[i].t < b; i++) { const n = notes[i]; if ((n.leader || n).state !== NS.PENDING) continue; out.push({ t: n.t, dur: n.dur, lanes: n.lanes, kind: n.kind, tag: n.tag || null, beat: n.beat, gem: !!n.gem, ref: n, mate: !!n.leader }); }
    return out;
  }
  /**
   * Replace [a,b) by `list`. Tagged notes are promises to the player: whatever the caller does, they stay, and the newcomer next to them goes.
   * Returns the new runtime notes.
   */
  commit(a, b, list, t) {
    const s = this.s, was = this.read(a, b), kept = new Set(list.map(n => n.tag).filter(Boolean)), lost = was.filter(n => n.tag && !kept.has(n.tag));
    let next = list.filter(n => n.t >= a - 1e-6 && n.t < b - 1e-9 && !(n.fresh && !n.tag?.gem && this.air.some(([x, y]) => n.t > x && n.t < y)));
    if (lost.length) next = next.filter(n => n.tag || lost.every(o => Math.abs(o.t - n.t) >= this.hands.gap - .004 && !(n.t < o.t + o.dur && n.t > o.t))).concat(lost);
    const gems = next.filter(n => n.gem), rest = next.filter(n => !n.gem), i = lowerBound(s.notes, a) - 1, p = i >= 0 ? s.notes[i] : null;
    const done = tidy(rest, this.hands, p && { t: p.t, dur: p.dur, lanes: p.mask, kind: p.kind, gem: p.gem }, s.notes[lowerBound(s.notes, b)] || null), fresh = [];
    // a note that did not change stays the very same object: choices, drops, bots and the highway hold on to it
    for (let k = 0; k < done.length;) {
      let j = k + 1; while (j < done.length && done[j].t - done[k].t < .002) j++; const g = done.slice(k, j), tag = g.find(n => n.tag)?.tag || null, same = untouched(g); k = j;
      for (const n of same || buildNotes(g)) { n.tag = tag; n.gem = false; fresh.push(n); }
    }
    for (const g of gems) { if (g.ref) { fresh.push(g.ref); continue; } const [n] = buildNotes([{ ...g, kind: KIND.STRUM, dur: 0 }]); n.tag = g.tag; n.gem = true; fresh.push(n); }
    fresh.sort((x, y) => x.t - y.t);
    let i0 = 0, i1 = fresh.length, j1 = was.length; while (i0 < i1 && i0 < j1 && fresh[i0] === was[i0].ref) i0++; while (i1 > i0 && j1 > i0 && fresh[i1 - 1] === was[j1 - 1].ref) i1--, j1--;
    if (i0 === i1 && i0 === j1) return fresh;
    const from = Math.max(a, Math.min(fresh[i0]?.t ?? b, was[i0]?.t ?? b) - .001), to = Math.min(b, Math.max(i1 > i0 ? fresh[i1 - 1].t : a, j1 > i0 ? was[j1 - 1].t : a) + .003); this.edits++;
    s.replaceNotes(from, to, fresh.filter(n => n.t >= from && n.t < to), t); this.phrases(t);
    for (const n of fresh) if (n.gem && n.ph >= 0) { const ph = s.villainy.phrases[n.ph]; if (ph) { ph.left--; ph.total--; } n.ph = n.phrase = -1; }
    this.seam(to, t); return fresh;
  }
  /** Lay another line into [a,b), with room to breathe where it meets the song on either side. */
  relay(a, b, list, t) {
    const { notes } = this.s, i = lowerBound(notes, a) - 1, j = lowerBound(notes, b), g = this.hands.gap - .004, lo = i >= 0 ? notes[i].t + g : -9, hi = j < notes.length ? notes[j].t - g : 1e9; return this.commit(a, b, list.filter(n => n.t >= lo && n.t <= hi), t);
  }
  /** fn gets the plain notes of [a,b) and returns what should be there instead. */
  edit(a, b, t, fn) { const l = this.read(a, b), out = fn(l); return out ? this.commit(a, b, out, t) : null; }
  /** The first note after an edit may have lost the note it was hammered on from. */
  seam(b, t) {
    const { notes, front } = this.s, i = lowerBound(notes, b), n = notes[i], p = notes[i - 1]; if (!n || i < front || n.state !== NS.PENDING || !tapped(n.kind)) return;
    if (!p || p.gem || p.mask === n.mask || (p.mask & n.mask) || n.t - p.t > .6 || p.kind === KIND.ROLL) { n.kind = n.kind0 = KIND.STRUM; this.s.changed(n.t, n.t, t); }
  }
  /** A Villainy phrase whose last open notes were taken away is complete if nothing in it was missed. */
  phrases(t) { const v = this.s.villainy; for (let i = 0; i < v.phrases.length; i++) { const p = v.phrases[i]; if (p && p.left <= 0 && p.total > 0 && !p.done && !p.broken) v.finish(i, t); } }
  /** Different look, same note. */
  retag(from, to, t) { this.s.changed(from, to, t); }
}
const alike = (n) => n.ref && n.ref.t === n.t && n.ref.dur === n.dur && n.ref.lanes === n.lanes && n.ref.kind === n.kind;
/** The runtime notes behind a group of plain ones, if nobody laid a finger on them. */
function untouched(g) { if (!g.every(alike)) return null; const lead = g[0].ref.leader || g[0].ref; if (g.length !== 1 + (lead.mates?.length || 0) || !g.every(n => (n.ref.leader || n.ref) === lead)) return null; return g.map(n => n.ref); }
/** Widen a single into a two-note chord that leans into the hand. */
export function widen(m, lanes) { if (!single(m)) return m; const l = lane1(m); return m | 1 << (l + 1 < lanes ? l + 1 : l - 1); }
export { single };
