import { clamp } from '../core/math.js';
import { STEP, STAR } from './constants.js';
import { Pair } from './pair.js';
import { starsFor } from './scoring.js';

export const COOP = { revives: 2, rescueRock: .45, downDrain: 1 / 28, cost: .5, link: 1.1 };
/**
 * One band. Villainy is a shared tank that either player can open for both, score and stars are added up, and the crowd
 * meter is the average of the two. A player whose own meter runs out goes down: the crowd starts leaving, and the partner
 * has to deploy Villainy (each deploy pulls the fallen player back up, twice at most) or fire any power before it empties.
 * While both players hold a streak of 10 or more, the band is "locked in" and everything pays 10% extra.
 * Events: starReady, starOn, starOff, down{player}, revived{player}, lockedIn{on}, fail, end.
 */
export class Coop extends Pair {
  constructor(...args) {
    super(...args); this.state = { score: 0, stars: 0, starProgress: 0, rock: .5, starMeter: 0, starActive: false, starReady: false, down: [false, false], revives: [COOP.revives, COOP.revives], locked: false, bonus: 0, failed: false, over: false, percent: 100 }; this.beat = NaN; this.raw = [0, 0]; this.buf = [0, 0]; this.mods = this.sessions[0].modMult;
    const link = { starGain: (s, x, t) => this.gain(x, t), starDeploy: (s, t) => this.deploy(s, t), fail: (s, t) => this.fall(s, t) };
    for (const s of this.sessions) { s.link = link; s.on('powerOn', () => this.rescue(1 - s.player, 0)); }
  }
  static create({ chart, players = [{}, {}], seed = 1 }) { return new Coop(Pair.build({ chart, players, seed })); }
  tank(v, t) { const st = this.state; st.starMeter = clamp(v); const ready = !st.starActive && st.starMeter >= STAR.ready - 1e-9; if (ready && !st.starReady) this.emit('starReady', {}, t); st.starReady = ready; for (const s of this.sessions) { s.villainy.meter = st.starMeter; s.villainy.ready = ready; } }
  gain(x, t) { this.tank(this.state.starMeter + x * .7, t); }   // two people fill one tank
  deploy(s, t) {
    const st = this.state; if (st.starActive || !st.starReady || st.over) return false; st.starActive = true; this.tank(st.starMeter, t);
    for (const p of this.sessions) if (!p.state.down) p.villainy.begin(t); this.emit('starOn', { by: s.player }, t); this.rescue(1 - s.player, 0); return true;
  }
  fall(s, t) { const st = this.state, i = s.player; st.down[i] = true; this.emit('down', { player: i, revives: st.revives[i] }, t); if (st.down[1 - i]) this.lose(t); }
  rescue(i) {
    const st = this.state, s = this.sessions[i], t = this.now; if (!st.down[i] || st.over || st.revives[i] <= 0) return; st.revives[i]--; st.down[i] = false; s.revive(COOP.rescueRock, t); if (st.starActive) s.villainy.begin(t); this.emit('revived', { player: i, left: st.revives[i] }, t);
  }
  lose(t) { const st = this.state; if (st.over) return; st.failed = st.over = true; for (const s of this.sessions) { s.over = true; s.state.down = false; s.state.failed = true; } this.emit('fail', {}, t); }
  step(t) {
    const st = this.state, [a, b] = this.sessions; if (st.over) return;
    const beat = a.tempo.beatAt(t), db = beat - this.beat || 0; this.beat = beat;
    if (st.starActive) { this.tank(st.starMeter - db / (STAR.bars * a.tempo.perBar) * a.tuning.starDrain, t); if (st.starMeter <= 0) { st.starActive = false; for (const s of this.sessions) s.villainy.end(t); this.tank(0, t); this.emit('starOff', {}, t); } }
    for (let i = 0; i < 2; i++) { const s = this.sessions[i], d = s.score.raw - this.raw[i]; if (d > 0 && st.locked) st.bonus += d * (COOP.link - 1); this.raw[i] = s.score.raw; }
    const locked = a.state.streak >= 10 && b.state.streak >= 10; if (locked !== st.locked) { st.locked = locked; this.emit('lockedIn', { on: locked }, t); }
    if (st.down[0] || st.down[1]) { const up = this.sessions[st.down[0] ? 1 : 0]; up.rock.move(-STEP * COOP.downDrain, t); st.rock = up.rock.v; } else st.rock = (a.rock.v + b.rock.v) / 2;
    const raw = a.score.raw + b.score.raw + st.bonus; st.score = Math.round(a.score.raw * a.modMult + b.score.raw * b.modMult + st.bonus);
    const done = a.done || a.state.down && a.front >= a.notes.length, both = done && (b.done || b.state.down && b.front >= b.notes.length);
    starsFor(raw, a.par.total + b.par.total, this.buf); st.stars = this.buf[0] === 5 && both && a.fullCombo && b.fullCombo ? 6 : this.buf[0]; st.starProgress = this.buf[1];
    const hits = a.state.hits + b.state.hits, seen = hits + a.state.misses + b.state.misses; st.percent = seen ? hits / seen * 100 : 100;
    if (both) { st.over = true; this.emit('end', { score: st.score, stars: st.stars }, t); }
  }
  finish() { this.flush(); const st = this.state; return { mode: 'coop', score: st.score, stars: st.stars, percent: st.percent, bonus: Math.round(st.bonus), failed: st.failed, revivesUsed: st.revives.map(x => COOP.revives - x), players: this.sessions.map(s => s.finish()) }; }
}
