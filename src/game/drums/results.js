import { DRUM_LANES, KICK } from '../../drums/lanes.js';
import { NS } from '../../core/types.js';
import { laneOf } from './notes.js';

/** Adds the sixth lane and what only a drummer wants to know to an ordinary Results object. */
export function drumResults(s, r) {
  const lanes = DRUM_LANES.map(() => ({ total: 0, hits: 0, percent: 0, offsetMs: 0 })), limbs = { L: 0, R: 0, kick: 0 }, acc = { total: 0, hard: 0 }, off = lanes.map(() => []); let saved = 0;
  for (let i = s.startIndex; i < s.notes.length; i++) {
    const n = s.notes[i]; if (n.leader || n.state === NS.PENDING) continue; const l = laneOf(n), x = lanes[l], hit = n.state === NS.HIT; x.total++; if (hit) x.hits++; if (n.accent) acc.total++; if (!hit || n.auto) continue;
    if (n.limb) limbs[n.limb]++; if (n.how === 'hit') off[l].push(n.offsetMs); if (n.rescued) saved++; if (n.paidAccent) acc.hard++;
  }
  lanes.forEach((x, i) => { x.percent = x.total ? x.hits / x.total * 100 : 0; x.offsetMs = off[i].length ? off[i].reduce((a, b) => a + b, 0) / off[i].length : 0; });
  const q = s.judge.seen; if (s.drums.autoKick) { r.assisted = true; r.assists.push('autoKick'); }
  r.lanes = lanes; r.drums = { aim: s.drums.aim.id, aimSaves: saved, strays: s.state.strays, accents: acc, limbs, kickOffsetMs: lanes[KICK].offsetMs, arrival: { hits: q.hits, meanMs: q.hits ? q.sum / q.hits * 1000 : 0, worstMs: q.worst * 1000, tooLate: q.lost, graceMs: s.grace * 1000 } };
  return r;
}
