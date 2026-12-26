import { clamp } from '../core/math.js';
import { Pair } from './pair.js';
import { POWERS } from './powers.js';
import { BossBrain, bossById } from './bosses.js';
import { guardState, raiseGuard } from './guard.js';

export const BATTLE = {
  pull: .34,          // how hard a rock meter move pulls the rope
  travel: 1.2,        // seconds a sabotage is in the air when no block note comes with it (guard.js)
  maxInFlight: 3, maxOn: 3,
  noKO: 25,           // seconds after the first note before anybody can be knocked out
  sudden: { frac: .12, min: 15, max: 40, pull: 2 },
  draw: .025,
};
/** -2 (nearly lost) .. 2 (nearly won) for player 0, with some stickiness at the borders. */
const zoneOf = (x, z) => { const e = (a, up) => x > a + (up ? -.02 : .02); return e(.8, z === 2) ? 2 : e(.6, z > 0) ? 1 : !e(.2, z > -2) ? -2 : !e(.4, z >= 0) ? -1 : 0; };
/**
 * Two players, one rope. state.tug is player 0's share of the crowd: 1 = player 0 has won, 0 = player 1 has. Every hit
 * pulls, every mistake gives way, sabotage loot does the rest. The last stretch is sudden death: everything pulls
 * twice as hard. Events: sabotageSent, sabotageLanded, suddenDeath, tug{zone}, ko, end, plus bossTell, taunt,
 * bossPhase and exposed when a Hero is playing.
 */
export class Battle extends Pair {
  constructor(...args) {
    super(...args); const o = this.opts, [a, b] = this.sessions; this.travel = BATTLE.travel; for (const s of this.sessions) { s.arm('battle'); s.arms(); }
    this.first = Math.min(a.notes[0]?.t ?? 0, b.notes[0]?.t ?? 0); this.last = Math.max(a.notes[a.notes.length - 1]?.t ?? 0, b.notes[b.notes.length - 1]?.t ?? 0);
    const len = this.last - this.first; this.suddenT = this.last - clamp(len * BATTLE.sudden.frac, Math.min(BATTLE.sudden.min, len / 4), BATTLE.sudden.max);
    this.state = { tug: .5, zone: 0, suddenDeath: false, over: false, winner: -1, reason: null, incoming: [], sent: [0, 0], landed: [0, 0], low: [.5, .5], boss: null };
    const link = { rock: (s, d, t) => this.pull(s.player, d, t), sabotage: (s, id, t, dry) => dry ? this.canSend(s.player) : this.send(s.player, id, t), threat: (s) => this.threat(s.player), stolen: (s, loot, t) => this.give(1 - s.player, loot, t) };
    for (const s of this.sessions) s.link = link;
    this.boss = typeof o.boss === 'string' ? bossById(o.boss) : o.boss || this.rivals[1]?.boss || null; this.brain = this.boss ? new BossBrain(this, this.boss) : null;
    if (this.boss) this.state.boss = { id: this.boss.id, phase: 0, exposed: false, tell: null };
    this.share();
  }
  /** players[i] as in Pair.build; `boss` (id or object) puts a Hero in seat 1. `ease` -1..1 shifts the boss's skill. */
  static create({ chart, players = [{}, {}], seed = 1, boss = null, ease = 0 }) {
    const hero = typeof boss === 'string' ? bossById(boss) : boss, p = [players[0] || {}, { ...(players[1] || {}) }];
    if (hero) p[1] = { difficulty: p[0].difficulty, ...p[1], rival: { skill: clamp(hero.skill - ease * .15, .1, .98), personality: hero.personality } };
    return new Battle({ ...Pair.build({ chart, players: p, seed, session: { loot: 'battle' } }), boss: hero });
  }
  share() { const [a, b] = this.sessions, x = this.state.tug; a.rock.v = a.state.rock = x; b.rock.v = b.state.rock = 1 - x; a.rock.low = Math.min(a.rock.low, x); b.rock.low = Math.min(b.rock.low, 1 - x); }
  pull(player, d, t) {
    const st = this.state; if (st.over) return; let k = BATTLE.pull * (st.suddenDeath ? BATTLE.sudden.pull : 1);
    if (this.brain?.exposed && player === 0 && d > 0) k *= this.boss.weak.push;
    const dir = player === 0 ? d : -d, out = (st.tug - .5) * dir > 0; if (out && !st.suddenDeath) k *= 1 - 1.1 * Math.abs(st.tug - .5);   // the last bit of rope is the heaviest
    st.tug = clamp(st.tug + dir * k); this.share();
    const z = zoneOf(st.tug, st.zone); if (z !== st.zone) { st.zone = z; this.emit('tug', { zone: z, tug: st.tug }, t); }
    if (st.tug <= 0 || st.tug >= 1) { if (t < this.first + BATTLE.noKO) { st.tug = clamp(st.tug, .03, .97); this.share(); } else { this.emit('ko', { winner: st.tug >= 1 ? 0 : 1 }, t); this.decide(st.tug >= 1 ? 0 : 1, 'ko', t); } }
  }
  /** When the next attack on this player arrives: one in the air, or one a boss has announced. */
  threat(to) { let e = Infinity; for (const x of this.state.incoming) if (x.to === to) e = Math.min(e, x.eta); const b = this.brain; return b?.tell && b.side !== to ? Math.min(e, b.tell.at + this.travel) : e; }
  canSend(from) { let c = 0; for (const x of this.state.incoming) if (x.from === from) c++; return !this.state.over && c < BATTLE.maxInFlight; }
  /** Put a sabotage in the air. The victim's session announces it with `incoming`. */
  send(from, id, t, { lane, free = false, back = false } = {}) {
    if (POWERS[id]?.kind !== 'battle' || this.state.over) return false; const to = 1 - from, guard = raiseGuard(this.sessions[to], id, t, from), x = { id, from, to, t, eta: guard ? guard.t : t + this.travel, lane, back, guard };
    this.state.incoming.push(x); this.state.sent[from]++; this.emit('sabotageSent', { id, from, to, eta: x.eta, free, back }, t); this.sessions[to].emit('incoming', { id, from, eta: x.eta, counter: POWERS[id].counter, guard: !!guard }, t); return true;
  }
  give(to, loot, t) { const s = this.sessions[to]; if (loot.power) s.bank(loot.power, t); else if (loot.star) s.villainy.gain(loot.star, t); else if (loot.points) { s.score.flat(loot.points); s.syncScore(); } this.emit('stolen', { to, ...loot }, t); }
  step(t) {
    const st = this.state, inc = st.incoming; if (st.over) return;
    for (let i = 0; i < inc.length; i++) {
      const x = inc[i], v = this.sessions[x.to], g = x.guard ? guardState(x.guard, t, v.grace) : ''; if (g ? g === 'open' || (g === 'missed' && t < x.eta) : t < x.eta) continue; if (g !== 'hit' && g !== 'perfect' && !v.fx.on[x.id] && v.fx.sabotages >= BATTLE.maxOn) { x.eta = t + .5; continue; }
      inc.splice(i--, 1); if (v.done) continue; const r = v.sabotage(x.id, { from: x.from, lane: x.lane, guard: g }, t); if (r === true) st.landed[x.from]++; this.emit('sabotageLanded', { id: x.id, from: x.from, to: x.to, blocked: r === 'blocked' || r === 'parried', parried: r === 'parried' }, t);
      if (r === 'parried' && !x.back) this.send(x.to, x.id, t, { free: true, back: true });   // once: what comes back is only blocked
      if (this.brain && x.to === this.brain.side && r === true) this.brain.say('hurt', t);
    }
    if (!st.suddenDeath && t >= this.suddenT) { st.suddenDeath = true; this.emit('suddenDeath', { left: this.last - t, tug: st.tug }, t); }
    if (this.brain) { this.brain.step(t); const b = st.boss; b.phase = this.brain.phase; b.exposed = this.brain.exposed; b.tell = this.brain.tell?.use ?? null; }
    st.low[0] = Math.min(st.low[0], st.tug); st.low[1] = Math.min(st.low[1], 1 - st.tug);
    if (!st.over && this.sessions[0].done && this.sessions[1].done) {
      if (Math.abs(st.tug - .5) > BATTLE.draw) this.decide(st.tug > .5 ? 0 : 1, 'crowd', t);
      else { const q = this.sessions.map(s => s.score.raw / Math.max(1, s.par.total)); this.decide(Math.abs(q[0] - q[1]) < 1e-9 ? -1 : q[0] > q[1] ? 0 : 1, 'score', t); }
    }
  }
  /** reason: 'ko' | 'crowd' (ahead at the end) | 'score' (dead even, decided on points) | 'forfeit' */
  decide(winner, reason, t = this.now) {
    const st = this.state; if (st.over) return; st.over = true; st.winner = winner; st.reason = reason;
    if (this.brain) this.brain.say(winner === this.brain.side ? 'win' : 'lose', t, 0); this.emit('end', { winner, reason, tug: st.tug }, t);
  }
  finish() { this.flush(); const st = this.state; return { mode: 'battle', winner: st.winner, reason: st.reason, tug: st.tug, sent: [...st.sent], landed: [...st.landed], closest: [...st.low], boss: this.boss?.id ?? null, players: this.sessions.map(s => s.finish()) }; }
}
