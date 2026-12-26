import { clamp } from '../../core/math.js';
import { BATTLE } from '../battle.js';
import { POWERS } from '../powers.js';
import { guardState, raiseGuard } from '../guard.js';
import { canSuffer } from '../vocals/index.js';
import { bandAwards } from './awards.js';
import { Ensemble, robotFor, sessionFor } from './ensemble.js';
import { playerResults } from './results.js';

const zoneOf = (x, z) => { const e = (a, up) => x > a + (up ? -.02 : .02); return e(.8, z === 2) ? 2 : e(.6, z > 0) ? 1 : !e(.2, z > -2) ? -2 : !e(.4, z >= 0) ? -1 : 0; };
/**
 * Two against two on one rope, by the rules of Battle: any parts, any mix, also one against two. A team pulls as hard as its average member, so numbers do not win.
 * What somebody sends goes to the opponent who has the most to lose and can feel it (nobody swaps the lanes of a singer). Singers pull and suffer, but carry no powers.
 * players[i] = {part, difficulty, name, team: 0|1, ai, modifiers, loadout, …}; without teams the first half plays the second half.
 * state: tug (1 = team 0 has won), zone, suddenDeath, teams [[0,1],[2,3]], pulls [per player, share of their team's work], incoming, sent, landed, over, winner (a team), reason.
 * Events: sabotageSent{id, from, to, eta} sabotageLanded{…, blocked} suddenDeath tug{zone} ko{winner} end{winner, reason, tug}.
 */
export class TeamBattle extends Ensemble {
  static create(o) { return new TeamBattle(o); }
  constructor({ chart, players, seed = 1 }) {
    super(chart, seed); const N = players?.length || 0; if (N < 2 || N > 4) throw new Error('A fight takes two to four'); const own = players.every(p => p.team === 0 || p.team === 1); this.team = players.map((p, i) => own ? p.team : i < N / 2 ? 0 : 1); const teams = [[], []]; this.team.forEach((k, i) => teams[k].push(i)); if (!teams[0].length || !teams[1].length) throw new Error('A fight needs two sides');
    this.state = { tug: .5, zone: 0, suddenDeath: false, over: false, winner: -1, reason: null, incoming: [], sent: players.map(() => 0), landed: players.map(() => 0), low: [.5, .5], teams, pulls: players.map(() => 0) }; this.work = players.map(() => 0); this.lastFrom = players.map(() => -1);
    const link = { rock: (s, d, t) => this.pull(s.player, d, t), sabotage: (s, id, t, dry) => dry ? this.canSend(s.player, id) : this.send(s.player, id, t), threat: (s) => { let e = Infinity; for (const x of this.state.incoming) if (x.to === s.player) e = Math.min(e, x.eta); return e; }, stolen: (s, loot, t) => this.give(this.lastFrom[s.player], loot, t) };
    this.seats = players.map((p, i) => { const s = sessionFor(chart, p, { player: i, seed, mode: 'battle', loot: 'battle' }), x = { player: i, part: p.part || 'guitar', name: p.name || '', ai: p.ai ? { ...(p.ai === true ? {} : p.ai) } : null, session: s, status: 'up' }; s.link = link; s.arms(); this.put(i, s); s.on('starOn', () => { x.fired = (x.fired || 0) + 1; }); return x; });
    for (const x of this.seats) if (x.ai) this.rivals[x.player] = robotFor(x.session, { skill: .8, seed: seed + x.player, target: this.sessions[teams[1 - this.team[x.player]][0]], ...x.ai });
    this.first = Math.min(...this.sessions.map(s => s.notes[0]?.t ?? 0)); this.last = Math.max(...this.sessions.map(s => s.notes[s.notes.length - 1]?.holdEnd ?? 0)); const len = this.last - this.first; this.suddenT = this.last - clamp(len * BATTLE.sudden.frac, Math.min(BATTLE.sudden.min, len / 4), BATTLE.sudden.max); this.share();
  }
  share() { for (let i = 0; i < this.sessions.length; i++) { const r = this.sessions[i].rock, x = this.team[i] ? 1 - this.state.tug : this.state.tug; r.v = this.sessions[i].state.rock = x; if (x < r.low) r.low = x; } }
  pull(i, d, t) {
    const st = this.state, k0 = this.team[i]; if (st.over) return; let k = BATTLE.pull * (st.suddenDeath ? BATTLE.sudden.pull : 1) / st.teams[k0].length; const dir = k0 ? -d : d; if ((st.tug - .5) * dir > 0 && !st.suddenDeath) k *= 1 - 1.1 * Math.abs(st.tug - .5); if (d > 0) this.work[i] += d;
    st.tug = clamp(st.tug + dir * k); this.share(); const z = zoneOf(st.tug, st.zone); if (z !== st.zone) { st.zone = z; this.emit('tug', { zone: z, tug: st.tug }, t); }
    if (st.tug > 0 && st.tug < 1) return; if (t < this.first + BATTLE.noKO) { st.tug = clamp(st.tug, .03, .97); this.share(); return; } const w = st.tug >= 1 ? 0 : 1; this.emit('ko', { winner: w }, t); this.decide(w, 'ko', t);
  }
  /** The opponent this one hurts: fewest troubles first, then the longest streak. */
  victim(from, id) { let best = -1, v = -1e9; for (const i of this.state.teams[1 - this.team[from]]) { const s = this.sessions[i]; if (s.done || (s.singer && !canSuffer(id))) continue; let c = s.fx.sabotages; for (const x of this.state.incoming) if (x.to === i) c++; const q = s.state.streak * (s.singer ? 8 : 1) - c * 1000; if (q > v) { v = q; best = i; } } return best; }
  canSend(from, id) { let c = 0; for (const x of this.state.incoming) if (x.from === from) c++; return !this.state.over && c < BATTLE.maxInFlight && this.victim(from, id) >= 0; }
  send(from, id, t, back = -1) {
    const to = POWERS[id]?.kind === 'battle' && !this.state.over ? back >= 0 ? (this.sessions[back].singer && !canSuffer(id) ? -1 : back) : this.victim(from, id) : -1; if (to < 0) return false; const guard = raiseGuard(this.sessions[to], id, t, from), x = { id, from, to, t, eta: guard ? guard.t : t + BATTLE.travel, back: back >= 0, guard }; this.state.incoming.push(x); this.state.sent[from]++;
    this.emit('sabotageSent', { id, from, to, eta: x.eta, free: false }, t); this.sessions[to].emit('incoming', { id, from, eta: x.eta, counter: POWERS[id].counter, guard: !!guard }, t); return true;
  }
  give(to, loot, t) { const s = this.sessions[to]; if (!s) return; if (loot.power) s.bank(loot.power, t); else if (loot.star) s.villainy.gain(loot.star, t); else if (loot.points) { s.score.flat(loot.points); s.syncScore(); } this.emit('stolen', { to, ...loot }, t); }
  step(t) {
    const st = this.state, inc = st.incoming; if (st.over) return;
    for (let i = 0; i < inc.length; i++) { const x = inc[i], v = this.sessions[x.to], g = x.guard ? guardState(x.guard, t, v.grace) : ''; if (g ? g === 'open' || (g === 'missed' && t < x.eta) : t < x.eta + (v.grace || 0)) continue; if (g !== 'hit' && g !== 'perfect' && !v.fx.on[x.id] && v.fx.sabotages >= BATTLE.maxOn) { x.eta = t + .5; continue; } inc.splice(i--, 1); if (v.done) continue; this.lastFrom[x.to] = x.from; const r = v.sabotage(x.id, { from: x.from, guard: g }, t); if (r === true) st.landed[x.from]++; this.emit('sabotageLanded', { id: x.id, from: x.from, to: x.to, blocked: r === 'blocked' || r === 'parried', parried: r === 'parried' }, t); if (r === 'parried' && !x.back) this.send(x.to, x.id, t, x.from); }
    if (!st.suddenDeath && t >= this.suddenT) { st.suddenDeath = true; this.emit('suddenDeath', { left: this.last - t, tug: st.tug }, t); } st.low[0] = Math.min(st.low[0], st.tug); st.low[1] = Math.min(st.low[1], 1 - st.tug);
    for (const T of st.teams) { let all = 0; for (const i of T) all += this.work[i]; for (const i of T) st.pulls[i] = all ? this.work[i] / all : 0; } for (const s of this.sessions) if (!s.done) return;
    if (Math.abs(st.tug - .5) > BATTLE.draw) { this.decide(st.tug > .5 ? 0 : 1, 'crowd', t); return; } const q = st.teams.map(T => T.reduce((a, i) => a + this.sessions[i].score.raw / Math.max(1, this.sessions[i].par.total), 0) / T.length); this.decide(Math.abs(q[0] - q[1]) < 1e-9 ? -1 : q[0] > q[1] ? 0 : 1, 'score', t);
  }
  decide(winner, reason, t = this.now) { const st = this.state; if (st.over) return; st.over = true; st.winner = winner; st.reason = reason; this.emit('end', { winner, reason, tug: st.tug }, t); }
  finish() {
    this.flush(); const st = this.state, players = this.seats.map(x => playerResults(x)); for (const T of st.teams) for (const i of T) { players[i].team = this.team[i]; players[i].share = st.pulls[i]; players[i].fair = 1 / T.length; players[i].points = players[i].score; } const people = players.filter(p => !p.ai); bandAwards(people).forEach((a, i) => { people[i].award = a; });
    const side = st.teams[st.winner] || []; return { mode: 'teams', songId: this.chart.songId, seed: this.seed, winner: st.winner, reason: st.reason, tug: st.tug, teams: st.teams, mvp: side.length ? side.reduce((a, i) => st.pulls[i] > st.pulls[a] ? i : a, side[0]) : -1, sent: [...st.sent], landed: [...st.landed], closest: [...st.low], players };
  }
}
