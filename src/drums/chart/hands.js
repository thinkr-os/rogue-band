import { DRUM_LANES, HAND_LANES, KICK } from '../lanes.js';

/**
 * What a body can do in the air. hand = shortest time between two strikes of one hand on one pad, travel = extra seconds per shoulder width of way
 * between two pads, kick = shortest time between two kicks of the one foot, both = two hands may strike together.
 */
export const LIMITS = {
  beginner: { hand: .5, travel: .16, kick: .6, both: false },
  easy: { hand: .38, travel: .13, kick: .42, both: false },
  medium: { hand: .29, travel: .1, kick: .31, both: true },
  hard: { hand: .225, travel: .08, kick: .25, both: true },
  expert: { hand: .19, travel: .065, kick: .225, both: true },
};
const HOME = DRUM_LANES.slice(0, HAND_LANES).map(l => l.home), X = HOME.map(h => h[0]);
export const DIST = HOME.map(a => HOME.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])));
/** Shortest time a hand needs from a strike on pad a to one on pad b. */
export const reach = (a, b, L) => L.hand + (a < 0 ? 0 : DIST[a][b] * L.travel);
//            snare hat  tom crash floor : how unnatural each pad is for each hand
const HABIT = [[.1, 0, .25, 1.1, .9], [.05, .5, .05, 0, 0]], FREE = -9, BEAM = 40, KEEP = 3;   // KEEP: what every note is worth on top, so that nothing is left out only because it is a strain

/**
 * Finds a sticking, and leaves out what no sticking can reach. Beam search over "where was each hand last, and when"; leaving a note out costs its
 * importance, so the search itself decides what gives way: a hat for a backbeat, never the other way round.
 * @param {{t:number, notes:{lane:number, imp:number}[]}[]} moments sorted by time, hand pads only
 * @returns {{hands: Int8Array[], cost: number, state: object}} per moment and note: -1 left out, 0 left hand, 1 right hand
 */
export function stick(moments, L, state = null) {
  let beam = [state ? { ...state, cost: 0, up: null, pick: null } : { t0: FREE, l0: -1, t1: FREE, l1: -1, cost: 0, up: null, pick: null }];
  for (const m of moments) {
    const next = new Map(), t = m.t, N = m.notes, all = N.reduce((s, n) => s + n.imp + KEEP, 0);
    const add = (s, i, j) => {   // left hand takes note i, right hand takes note j (-1 = rests)
      let c = s.cost + all, l0 = s.l0, t0 = s.t0, l1 = s.l1, t1 = s.t1;
      if (i >= 0) { const p = N[i].lane, dt = t - t0, need = reach(l0, p, L); if (dt < need - 1e-6) return; c += HABIT[0][p] + strain(dt, need) - N[i].imp - KEEP; l0 = p; t0 = t; }
      if (j >= 0) { const p = N[j].lane, dt = t - t1, need = reach(l1, p, L); if (dt < need - 1e-6) return; c += HABIT[1][p] + strain(dt, need) - N[j].imp - KEEP; l1 = p; t1 = t; }
      if (l0 >= 0 && l1 >= 0 && X[l0] > X[l1] + .3 && Math.abs(t0 - t1) < .4) { if (t0 === t1) return; c += 1.4; }
      if (l0 >= 0 && l0 === l1 && t0 === t1) return;
      const k = (t - t0 > 1.2 ? -1 : t0) + '|' + l0 + '|' + (t - t1 > 1.2 ? -1 : t1) + '|' + l1, o = next.get(k); if (!o || c < o.cost) next.set(k, { t0, l0, t1, l1, cost: c, up: s, pick: [i, j] });
    };
    for (const s of beam) { add(s, -1, -1); for (let i = 0; i < N.length; i++) { add(s, i, -1); add(s, -1, i); if (L.both) for (let j = 0; j < N.length; j++) if (j !== i) add(s, i, j); } }
    beam = [...next.values()].sort((a, b) => a.cost - b.cost); if (beam.length > BEAM) beam.length = BEAM;
  }
  let s = beam[0]; const cost = s.cost, end = { t0: s.t0, l0: s.l0, t1: s.t1, l1: s.l1 }, hands = new Array(moments.length);
  for (let i = moments.length - 1; i >= 0; i--) { const h = new Int8Array(moments[i].notes.length).fill(-1); if (s.pick[0] >= 0) h[s.pick[0]] = 0; if (s.pick[1] >= 0) h[s.pick[1]] = 1; hands[i] = h; s = s.up; } return { hands, cost, state: end };
}
const strain = (dt, need) => { const x = (1.7 * need - dt) / need; return x > 0 ? x * x * 1.6 : 0; };

/** Independent check of a finished drum track: can two hands and a foot play it? Returns every place where they cannot. */
export function checkPlayable(notes, difficulty, slack = .004) {
  const L = { ...LIMITS[difficulty] }; for (const k of ['hand', 'kick']) L[k] -= slack; const bad = [], by = new Map(); let kick = -9;
  for (const n of notes) { const lane = 31 - Math.clz32(n.lanes); if (lane === KICK) { if (n.t - kick < L.kick) bad.push({ t: n.t, why: 'kick', dt: n.t - kick }); kick = n.t; } else { const l = by.get(n.t) || by.set(n.t, []).get(n.t); if (l.some(x => x.lane === lane)) bad.push({ t: n.t, why: 'double' }); l.push({ lane, imp: 1000 }); } }
  const m = [...by].map(([t, notes]) => ({ t, notes })).sort((a, b) => a.t - b.t); for (const x of m) if (x.notes.length > (L.both ? 2 : 1)) bad.push({ t: x.t, why: 'chord', n: x.notes.length });
  const r = stick(m, L); m.forEach((x, i) => r.hands[i].forEach((h, k) => { if (h < 0) bad.push({ t: x.t, why: 'hands', lane: x.notes[k].lane }); })); return { bad, hands: m.map((x, i) => ({ t: x.t, lanes: x.notes.map(n => n.lane), hands: [...r.hands[i]] })) };
}
