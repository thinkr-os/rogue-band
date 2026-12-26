import { planTurns } from '../duel.js';
import { buildLines } from '../vocals/index.js';
import { Ensemble, robotFor, sessionFor } from './ensemble.js';
import { bandAwards } from './awards.js';
import { playerResults } from './results.js';

const BOTH = 2, CLOSE = .03;
/**
 * Two singers, one song, the same lines. Line by line somebody wins the round, and whoever made more of what they could have earned wins the night, so a beginner and
 * an expert can sing against each other. `trade: true` cuts the song into turns like DuelScore does, with the end for both.
 * `state` has the shape of DuelScore's, so the same card on the HUD shows it, plus rounds [a, b, drawn] and round {index, pct, winner, text}.
 * players[i] = {difficulty, name, voice, key, modifiers, assist, ai: true|{skill, personality}}. Nobody can be thrown out, except under No Net.
 * Events: turn, turnSoon, round{index, pct, winner, line}, lead{player, margin}, end{winner, reason, share, rounds}.
 */
export class VocalDuel extends Ensemble {
  static create(o) { return new VocalDuel(o); }
  constructor({ chart, players = [{}, {}], seed = 1, trade = false, turns = null }) {
    super(chart, seed); const L = buildLines(chart, { voice: 'any' }), end = chart.duration || (L[L.length - 1]?.end ?? 0) + 2;
    this.turns = turns || (trade ? planTurns({ ...chart, tracks: { guitar: { medium: L.map(l => ({ t: l.t })) } } }, { seed }) : [{ t: L[0]?.t ?? 0, end, player: BOTH, notes: L.length }]);
    this.seats = [0, 1].map(i => { const p = players[i] || {}, s = sessionFor(chart, { ...p, part: 'vocals', loadout: [] }, { player: i, seed, mode: 'duel' }); return { player: i, part: 'vocals', name: p.name || '', ai: p.ai ? { ...(p.ai === true ? {} : p.ai) } : null, session: s, status: 'up' }; });
    for (const x of this.seats) { const i = x.player, s = x.session; s.immortal = !s.modRules.noNet; if (this.turns.length > 1) { s.keep = (l) => { const u = this.turnAt(l.t); return u.player === BOTH || u.player === i; }; s.reload(); } this.put(i, s); if (x.ai) this.rivals[i] = robotFor(s, { skill: .8, seed: seed + i, ...x.ai }); s.on('verdict', e => this.sung(i, e)); s.on('starOn', () => { x.fired = (x.fired || 0) + 1; }); }
    this.i = -1; this.warned = -1; this.marks = new Map(); this.state = { turn: -1, turnEnd: 0, turnsLeft: this.turns.length, next: -1, nextIn: 0, share: [0, 0], perf: [0, 0], margin: 0, lead: -1, rounds: [0, 0, 0], round: null, over: false, winner: -1, reason: null };
  }
  turnAt(t) { let x = this.turns[0]; for (const u of this.turns) if (u.t <= t + .02) x = u; return x; }
  sung(i, e) {
    const k = Math.round(e.line.t * 1000), m = this.marks.get(k), st = this.state; if (!m) { this.marks.set(k, { i, pct: e.pct }); return; } if (m.i === i) return; this.marks.delete(k);
    const pct = i ? [m.pct, e.pct] : [e.pct, m.pct], d = Math.min(1, pct[0]) - Math.min(1, pct[1]), winner = Math.abs(d) < CLOSE ? -1 : d > 0 ? 0 : 1; st.rounds[winner < 0 ? 2 : winner]++; st.round = { index: e.index, pct, winner, text: e.line.text }; this.emit('round', { index: e.index, pct, winner, line: e.line }, e.t);
  }
  step(t) {
    const st = this.state, T = this.turns, [a, b] = this.sessions; if (st.over) return;
    while (this.i + 1 < T.length && t >= T[this.i + 1].t - .25) { const x = T[++this.i], y = T[this.i + 1]; st.turn = x.player; st.turnEnd = x.end; st.turnsLeft = T.length - 1 - this.i; st.next = y ? y.player : -1; this.emit('turn', { player: x.player, dur: x.end - x.t, notes: x.notes }, t); }
    const nx = T[this.i + 1]; st.nextIn = nx ? Math.max(0, nx.t - t) : 0; if (nx && this.i >= 0 && st.nextIn < 2.5 && this.warned !== this.i) { this.warned = this.i; this.emit('turnSoon', { player: nx.player, in: st.nextIn }, t); }
    for (let i = 0; i < 2; i++) { const s = this.sessions[i]; st.share[i] = s.par.total ? s.score.raw / s.par.total : 0; st.perf[i] = s.parJudged ? s.score.raw / s.parJudged : 0; }
    st.margin = st.perf[0] - st.perf[1]; const lead = Math.abs(st.margin) < .01 ? st.lead : st.margin > 0 ? 0 : 1; if (lead !== st.lead && a.parJudged && b.parJudged) { st.lead = lead; this.emit('lead', { player: lead, margin: Math.abs(st.margin) }, t); }
    if (!(a.over || b.over || (a.done && b.done))) return; const out = a.over || b.over, d = out ? (b.over ? 1 : 0) - (a.over ? 1 : 0) : st.share[0] - st.share[1]; st.over = true; st.reason = out ? 'fail' : 'score'; st.winner = Math.abs(d) < 1e-9 ? -1 : d > 0 ? 0 : 1; this.emit('end', { winner: st.winner, reason: st.reason, share: [...st.share], rounds: [...st.rounds] }, t);
  }
  finish() {
    this.flush(); const st = this.state, players = this.seats.map(x => playerResults(x)), sum = Math.max(1, players[0].score + players[1].score); for (const p of players) { p.points = p.score; p.share = p.score / sum; } bandAwards(players).forEach((a, i) => { players[i].award = a; });
    return { mode: 'duel', kind: 'vocals', songId: this.chart.songId, seed: this.seed, winner: st.winner, reason: st.reason, share: [...st.share], rounds: [...st.rounds], turns: this.turns, players };
  }
}
