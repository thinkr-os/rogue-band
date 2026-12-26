import { rng } from '../core/rng.js';
import { bisect } from '../core/math.js';
import { TempoMap } from './tempo.js';
import { Pair } from './pair.js';

const BOTH = 2;
/**
 * Cut a song into turns of 4 to 8 bars that follow its sections. Players alternate, the last stretch is for both.
 * Whoever is behind on notes gets the next turn when the difference grows, so both get a fair share of the song.
 */
export function planTurns(chart, { seed = 1, track = 'guitar', difficulty = 'medium', minBars = 4, maxBars = 8 } = {}) {
  const tempo = new TempoMap(chart.tempo), tr = chart.tracks[track] || chart.tracks.guitar, notes = tr[difficulty] || Object.values(tr)[0] || [], end = chart.duration || (notes[notes.length - 1]?.t ?? 0) + 2;
  const snap = (t) => tempo.barTime(Math.round(tempo.barAt(t))), cuts = [0], bars = (a, b) => tempo.barAt(b) - tempo.barAt(a);
  const add = (t) => { if (bars(cuts[cuts.length - 1], t) >= minBars - .01 && t < end) cuts.push(t); };
  for (const s of [...(chart.sections || []), { t: end }]) { const to = s.t >= end ? end : snap(s.t); while (bars(cuts[cuts.length - 1], to) > maxBars + minBars - .01) add(tempo.barTime(Math.round(tempo.barAt(cuts[cuts.length - 1])) + maxBars)); if (to < end) add(to); }
  if (cuts.length > 1 && bars(cuts[cuts.length - 1], end) < minBars) cuts.pop();
  const turns = cuts.map((t, i) => ({ t, end: cuts[i + 1] ?? end + 1, player: 0, notes: 0 })).filter(x => x.end > x.t); let k = 0; for (const x of turns) { while (k < notes.length && notes[k].t < x.end - .02) { k++; x.notes++; } }
  const live = turns.filter(x => x.notes); let p = rng(`duel${seed}`)() < .5 ? 0 : 1; const load = [0, 0];
  live.forEach((x, i) => {
    if (i === live.length - 1 && live.length > 2) { x.player = BOTH; return; }
    if (i && load[1 - p] - load[p] < -1.6 * (load[0] + load[1]) / (i + 1)) p = 1 - p;   // too far ahead: skip a turn
    x.player = p; load[p] += x.notes; p = 1 - p;
  });
  let prev = live[0]?.player ?? 0; for (const x of turns) { if (!x.notes) x.player = prev; prev = x.player; }
  const out = []; for (const x of turns) { const q = out[out.length - 1]; if (q && q.player === x.player) { q.end = x.end; q.notes += x.notes; } else out.push({ ...x }); } return out;
}
const keeper = (turns, p) => (n) => { const x = turns[Math.max(0, bisect(turns, n.t + .02, q => q.t))]; return x.player === BOTH || x.player === p; };
/**
 * Face-off. Players trade sections and the better performance wins. Scores are compared as a share of what each could
 * have earned, so an expert and a beginner can have a real duel.
 * Nobody can fail out of a duel, except under No Net. Events: turn{player,dur}, turnSoon{player,in}, lead{player,margin}, end{winner,reason:'score'|'fail'}.
 */
export class DuelScore extends Pair {
  constructor(...args) {
    super(...args); this.turns = this.opts.turns || planTurns(this.chart, { seed: this.seed, track: this.sessions[0].track, difficulty: this.sessions[0].difficulty });
    this.sessions.forEach((s, i) => { if (!s.keep) { s.keep = keeper(this.turns, i); s.reload(); } });
    for (const s of this.sessions) s.immortal = !s.modRules.noNet;
    this.i = -1; this.warned = -1; this.state = { turn: -1, turnEnd: 0, turnsLeft: this.turns.length, next: -1, nextIn: 0, share: [0, 0], perf: [0, 0], margin: 0, lead: -1, over: false, winner: -1, reason: null };
  }
  static create({ chart, players = [{}, {}], seed = 1, turns }) {
    const plan = turns || planTurns(chart, { seed, track: players[0]?.track, difficulty: players[0]?.difficulty });
    return new DuelScore({ ...Pair.build({ chart, players: players.map((p, i) => ({ keep: keeper(plan, i), ...p })), seed }), turns: plan });
  }
  step(t) {
    const st = this.state, turns = this.turns; if (st.over) return;
    while (this.i + 1 < turns.length && t >= turns[this.i + 1].t - .25) { const x = turns[++this.i]; st.turn = x.player; st.turnEnd = x.end; st.turnsLeft = turns.length - 1 - this.i; const y = turns[this.i + 1]; st.next = y ? y.player : -1; this.emit('turn', { player: x.player, dur: x.end - x.t, notes: x.notes }, t); }
    const nx = turns[this.i + 1]; st.nextIn = nx ? Math.max(0, nx.t - t) : 0; if (nx && st.nextIn < 2.5 && this.warned !== this.i) { this.warned = this.i; this.emit('turnSoon', { player: nx.player, in: st.nextIn }, t); }
    for (let i = 0; i < 2; i++) { const s = this.sessions[i]; st.share[i] = s.par.total ? s.score.raw / s.par.total : 0; st.perf[i] = s.parJudged ? s.score.raw / s.parJudged : 0; }
    st.margin = st.perf[0] - st.perf[1]; const lead = Math.abs(st.margin) < .01 ? st.lead : st.margin > 0 ? 0 : 1; if (lead !== st.lead && this.sessions[0].parJudged && this.sessions[1].parJudged) { st.lead = lead; this.emit('lead', { player: lead, margin: Math.abs(st.margin) }, t); }
    const [a, b] = this.sessions; if (!(a.over || b.over || (a.done && b.done))) return;
    const d = a.over || b.over ? (b.over ? 1 : 0) - (a.over ? 1 : 0) : st.share[0] - st.share[1]; st.over = true; st.reason = a.over || b.over ? 'fail' : 'score'; st.winner = Math.abs(d) < 1e-9 ? -1 : d > 0 ? 0 : 1; this.emit('end', { winner: st.winner, reason: st.reason, share: [...st.share] }, t);
  }
  finish() { this.flush(); const st = this.state; return { mode: 'duel', winner: st.winner, reason: st.reason, share: [...st.share], turns: this.turns, players: this.sessions.map(s => s.finish()) }; }
}
