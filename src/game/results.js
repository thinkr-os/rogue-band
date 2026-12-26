import { KIND, NS } from '../core/types.js';
import { MEDALS } from './medals.js';

const BIN = 5, SPAN = 100;
const pct = (a, b) => b ? a / b * 100 : 0;
/**
 * @typedef {Object} Results see buildResults. `completed` is false when the song was quit or failed: `percent` then only covers what was played.
 */
export function buildResults(s) {
  const st = s.state, sc = s.score, notes = s.notes, secs = s.sections.map((x, i) => ({ index: i, name: x.name, kind: x.kind, t: x.t, end: x.end, total: 0, hits: 0, perfects: 0, percent: 0, points: s.sectionPoints[i] || 0 }));
  let half = [0, 0, 0, 0], played = 0, fever = { notes: 0, hits: 0 }, rolls = { count: 0, strums: 0, seconds: 0 }, lanes = Array.from({ length: 5 }, () => ({ total: 0, hits: 0 })), sus = { total: 0, held: 0 };
  const judged = st.hits + st.misses, mid = Math.floor(st.total / 2); let k = 0;
  const missTimes = [];
  for (let i = s.startIndex; i < notes.length; i++) {
    const n = notes[i]; if (n.dur > 0 && n.kind !== KIND.ROLL && n.hitT >= 0) { sus.total++; if (n.state !== NS.DROPPED) sus.held++; }
    if (n.leader || n.state === NS.PENDING) continue; const hit = n.state !== NS.MISSED; if (!hit) missTimes.push(n.t); const sec = secs[n.section]; played++;
    sec.total++; if (hit) { sec.hits++; if (n.acc === 'perfect') sec.perfects++; }
    const h = k++ < mid ? 0 : 2; half[h]++; if (hit) half[h + 1]++;
    if (n.fever >= 0) { fever.notes++; if (hit) fever.hits++; }
    if (n.kind === KIND.ROLL && hit) { rolls.count++; rolls.strums += n.strums; rolls.seconds += n.dur; }
    for (let l = 0; l < 5; l++) if (n.mask >> l & 1) { lanes[l].total++; if (hit) lanes[l].hits++; }
  }
  for (const x of secs) x.percent = pct(x.hits, x.total);
  const v = s.villainy, contracts = st.score - sc.raw, ph = v.phrases.filter(p => p && p.total);
  const r = {
    songId: s.chart.songId, track: s.track, difficulty: s.countsAs, difficulties: s.played, seed: s.seed, player: s.player,
    completed: s.done, failed: st.failed, failedAt: s.failedAt, assisted: (s.noFail && s.wouldFail) || s.autoStrum, assists: [...(s.noFail && s.wouldFail ? ['noFail'] : []), ...(s.autoStrum ? ['autoStrum'] : [])],
    score: st.score, stars: st.stars, starProgress: st.starProgress, percent: pct(st.hits, judged), judged, total: st.total,
    hits: st.hits, misses: st.misses, perfects: st.perfects, greats: st.greats, goods: st.goods, autos: st.autos, overstrums: st.overstrums, noodles: st.noodles,
    bestStreak: st.bestStreak, fc: s.done && st.hits > 0 && s.fullCombo, gold: st.stars === 6,
    sections: secs, best: extreme(secs, 1), worst: extreme(secs, -1), halves: [pct(half[1], half[0]), pct(half[3], half[2])],
    timing: timing(s.offsets), breakdown: { ...sc.parts, contracts }, maxScore: s.par.total,
    fever, rolls, sustains: sus, lanes: lanes.map(l => ({ ...l, percent: pct(l.hits, l.total) })),
    villainy: { ok: v.ok, total: ph.length, deployed: v.deployed, seconds: v.time },
    rock: { end: s.rock.v, low: s.rock.low, lowAt: s.rock.lowT }, timeline: s.line,
    modifiers: [...st.mods], modMult: s.modMult, powersUsed: [...s.powersUsed], powersLooted: s.powersLooted.length, powersLeft: st.powers.filter(Boolean).length, sabotaged: [...s.sabotaged], gambles: { ...s.gambles },
    medals: [],
    // the same facts as plain numbers, for stats and achievements
    duration: s.chart.duration, starUses: v.deployed, phrasesHit: v.ok, phrasesTotal: ph.length, powersFired: s.powersUsed.length, lootBanked: s.powersLooted.length, rollsHit: rolls.count, drops: s.fever.windows.filter(w => w.mult).length, whammySeconds: v.whammied, lowRock: s.rock.low, endRock: s.rock.v, missTimes,
  };
  if (r.completed && !r.failed) r.medals = MEDALS.filter(m => m.test(r, s)).map(({ id, name, tier, blurb }) => ({ id, name, tier, blurb }));
  return r;
}
/** Index of the best (1) or worst (-1) section with enough notes to mean something, or -1. */
function extreme(secs, dir) { let b = -1; for (const x of secs) if (x.total >= 6 && (b < 0 || (x.percent - secs[b].percent) * dir > 0)) b = x.index; return b; }
/** Offsets in real milliseconds, + = late. `hint` is a suggested change of the audio offset setting, 0 when the spread is too wide to tell. */
function timing(off) {
  const n = off.length, counts = new Array(SPAN * 2 / BIN).fill(0); let sum = 0, early = 0, late = 0;
  for (const o of off) { sum += o; if (o < -HALF) early++; else if (o > HALF) late++; counts[Math.max(0, Math.min(counts.length - 1, Math.floor((o + SPAN) / BIN)))]++; }
  const mean = n ? sum / n : 0; let q = 0; for (const o of off) q += (o - mean) ** 2; const sd = n ? Math.sqrt(q / n) : 0;
  return { count: n, mean, sd, early, late, histogram: { binMs: BIN, from: -SPAN, counts }, hint: n >= 40 && sd < 35 && Math.abs(mean) >= 8 ? Math.round(mean) : 0 };
}
const HALF = 22;
