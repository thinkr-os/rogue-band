import { KIND, NS } from '../core/types.js';
import { popcount5 } from '../core/math.js';

/** Lanes a note pays for: an open strum counts as one. Bit 5 is the kick drum. */
export const laneCount = (m) => m ? popcount5(m) + (m >> 5 & 1) : 1;
/** Index of the highest fret in a mask, -1 for none. */
export const topLane = (m) => 31 - Math.clz32(m);

/**
 * Runtime note. The first block is the public contract (highway, HUD); the rest is engine bookkeeping.
 * Notes struck together but held for different lengths (disjoint sustains) stay separate objects: the first is the
 * leader and carries the whole shape in `mask`, the others point at it through `leader` and are never judged themselves.
 */
export class RNote {
  constructor(t, dur, lanes, kind) {
    this.t = t; this.dur = dur; this.lanes = lanes; this.kind = kind;
    this.state = NS.PENDING; this.holdEnd = t + dur; this.heldTo = t;
    this.phrase = -1; this.loot = null; this.acc = null;
    this.mask = lanes; this.count = laneCount(lanes); this.leader = null; this.mates = null;
    this.hitT = -1; this.offsetMs = 0; this.how = ''; this.auto = null; this.swallowed = false; this.strums = 0; this.ghosts = 0;
    this.ph = -1; this.run = -1; this.section = -1; this.fever = -1; this.charge = -1; this.par = 0;
    this.beat = 0; this.ticks = 0; this.paid = 0; this.relT = -1;
    this.kind0 = kind; this.lanes0 = lanes; this.rusted = false; this.grown = false; this.guard = null;
  }
  setLanes(l) { this.lanes = l; if (!this.mates && !this.leader) { this.mask = l; this.count = laneCount(l); } }
  setDur(d) { this.dur = d; this.holdEnd = this.t + d; }
}

const usable = (n) => n && Number.isFinite(n.t);
/** Defensive copy of chart notes: sorted, masked to five lanes, simultaneous notes merged or linked. */
export function buildNotes(raw) {
  const src = []; let sorted = true;
  for (const n of raw) if (usable(n)) { if (src.length && n.t < src[src.length - 1].t) sorted = false; src.push(n); }
  if (!sorted) src.sort((a, b) => a.t - b.t);
  const out = [];
  for (let i = 0; i < src.length;) {
    let j = i + 1; while (j < src.length && src[j].t - src[i].t < .002) j++;
    if (j === i + 1) out.push(make(src[i])); else group(src.slice(i, j), out);
    i = j;
  }
  trimSustains(out, 0, out.length);
  return out;
}
const make = (n) => new RNote(n.t, n.dur > .02 ? n.dur : n.kind === KIND.ROLL ? .25 : 0, (n.lanes ?? 0) & 31, n.kind >= 0 && n.kind <= 3 ? n.kind : 0);
function group(g, out) {
  const roll = g.find(n => n.kind === KIND.ROLL); if (roll) { out.push(make(roll)); return; }
  const byDur = new Map(); let all = 0;
  for (const n of g) {
    const lanes = (n.lanes ?? 0) & 31 & ~all; if (!lanes && (all || g.some(o => o.lanes & 31))) continue;   // an open strum cannot join a chord
    all |= lanes; const d = n.dur > .02 ? n.dur : 0, key = d.toFixed(3), e = byDur.get(key);
    if (e) e.lanes |= lanes; else byDur.set(key, { t: g[0].t, dur: d, lanes, kind: g[0].kind });
  }
  const parts = [...byDur.values()].map(make), lead = parts[0];
  if (parts.length > 1) { lead.mask = all; lead.count = laneCount(all); lead.mates = parts.slice(1); for (const p of lead.mates) p.leader = lead; }
  out.push(...parts);
}

const MIN_HOLD = .08;
/**
 * A held note may run under later notes (extended sustain) only while the fretting hand can do both. Anything that needs
 * the same lane, an open strum or a roll ends it a little earlier, leaving room to move.
 */
export function trimSustains(notes, from, to) {
  for (let i = from; i < to; i++) {
    const n = notes[i]; if (!(n.dur > 0) || n.state === NS.HIT || n.state === NS.MISSED || n.state === NS.DROPPED) continue;
    for (let j = i + 1; j < notes.length && notes[j].t < n.holdEnd + .03; j++) {
      const o = notes[j]; if (o.t - n.t < .002) continue;
      const roll = n.kind === KIND.ROLL || o.kind === KIND.ROLL;
      if (!(roll || !o.lanes || !n.lanes || (o.lanes & n.lanes))) continue;
      const gap = Math.min(.06, (o.t - n.t) * .3), end = o.t - gap;
      if (end < n.holdEnd) n.setDur(n.kind === KIND.ROLL ? Math.max(.03, end - n.t) : end - n.t < MIN_HOLD ? 0 : end - n.t);
      break;
    }
  }
}
/** First index with notes[i].t >= t. */
export function lowerBound(notes, t) { let lo = 0, hi = notes.length; while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m].t < t) lo = m + 1; else hi = m; } return lo; }
