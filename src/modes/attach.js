import { rng } from '../core/rng.js';
import { POOLS, POWERS } from '../game/powers.js';
import { HIT, SCORE } from '../game/constants.js';
import { combineRules, toTuning } from './rules.js';

const RESCUE = .5, logs = new WeakMap();
let latest = null;

/**
 * Connects one GameSession to the modes: runs the perks that are more than a number, and remembers where notes were missed so Practice can
 * drill them. Call it right after creating the session and before the first update, for the human players only:
 *     modes.attach(session, request, playerIndex)
 * Deterministic: everything is driven by the session's own events, and random powers come from its seed.
 */
export function attach(session, request = {}, player = 0) {
  const perks = request.players?.[player]?.perks || request.perks || [], log = { songId: request.songId, difficulty: session.difficulty, misses: [], drops: 0, whammy: 0 }; logs.set(session, log); if (player === 0) latest = log;
  session.on('miss', e => { if (e.t !== undefined) log.misses.push(e.note?.t ?? e.t); }); session.on('drop', () => { log.drops++; }); session.on('difficulty', e => { log.difficulty = e.to; }); session.on('seek', () => { log.misses = []; log.drops = 0; });
  if (perks.length) new PerkRunner(session, combineRules(perks)); return log;
}
/** The log of player 1's most recent session. */
export const latestLog = () => latest;
export const logOf = (session) => logs.get(session) || null;

/** Villainy doubles the multiplier; with `extra` it triples it, and so on. Done where points and the multiplier are made, so score, HUD and events agree. */
function deepenVillainy(session, extra) {
  const plain = session.refreshMult, payDeep = () => { const add = session.score.add; if (!add.deep) (session.score.add = function (pts, part, combo, star, ...rest) { return add.call(this, pts, part, combo, star > 1 ? star + extra : star, ...rest); }).deep = true; };
  session.refreshMult = function (t) {
    const st = this.state, was = st.mult; this.emit = () => { }; plain.call(this, t); delete this.emit; if (this.villainy.active) st.mult = st.combo * (2 + extra);
    if (st.mult !== was) this.emit('mult', { mult: st.mult, combo: st.combo, from: was, up: st.mult > was }, t);
  };
  payDeep(); session.on('seek', payDeep);
}

class PerkRunner {
  constructor(session, rules) {
    this.s = session; this.r = rules; this.by = {}; if (rules.starMult) deepenVillainy(session, rules.starMult); for (const t of rules.triggers) (this.by[t.on] ??= []).push(t); this.busy = false;
    this.reset(); const on = (type, fn) => session.on(type, fn);
    on('hit', e => this.hit(e)); on('miss', () => { this.perfects = 0; }); on('overstrum', () => { this.perfects = 0; });
    on('streakLost', e => this.streakLost(e)); on('rock', e => { if (e.zone === 'red') this.red(e.t); });
    on('phrase', e => { if (e.ok) this.fire('phrase', e.t); }); on('starOn', e => this.fire('starOn', e.t)); on('starOff', e => this.fire('starOff', e.t)); on('drop', e => this.fire('drop', e.t));
    on('powerOn', e => { this.fire('power', e.t); this.boomerang(e); });
    on('sustainEnd', e => { if (e.roll) { if (e.strums > 1) this.fire('roll', e.t); } else if (e.complete) this.fire('sustain', e.t); });
    on('sabotageBlocked', e => { this.fire('block', e.t); if (e.parry) this.fire('rebound', e.t); }); on('seek', () => this.reset());
  }
  reset() { this.perfects = 0; this.lives = this.r.secondLife; this.draws = 0; this.stepped = 0; this.rand = rng(`perks${this.s.seed}`); if (this.r.startStreak) { this.s.state.streak = this.r.startStreak; this.stepped = this.r.startStreak; this.s.refreshMult(this.s.now); } }
  score(points) { const p = Math.round(points); if (!p) return; this.s.score.flat(p); this.s.syncScore(); }
  hit(e) {
    if (e.guard) return; const { r, s } = this, n = e.note, st = s.state; let acc = e.acc;
    if (r.perfectWindow > 1 && acc === 'great' && !e.auto && Math.abs(e.offsetMs) <= HIT.perfect * 1000 * r.perfectWindow) { // a wider Perfect: promote before the HUD sees it
      acc = e.acc = n.acc = 'perfect'; st.greats--; st.perfects++; const up = (SCORE.perfect - SCORE.great) * n.count * st.mult; this.score(up); e.points += up;
    }
    let k = 1; if (acc === 'perfect') k *= r.perfectScore; if (n.count > 1) k *= r.chordScore; if (n.kind === 1 || n.kind === 2) k *= r.hopoScore; if (n.fever >= 0) k *= r.feverScore;
    if (k > 1) { const extra = Math.round(e.points * (k - 1)); this.score(extra); e.points += extra; }
    if (!e.auto) { this.perfects = acc === 'perfect' ? this.perfects + 1 : 0; for (const t of this.by.perfects || []) if (this.perfects && this.perfects % t.every === 0) this.run(t, e.t); }
    const step = this.by.streak; if (step && (!e.auto || e.how === 'lightning')) { const was = this.stepped > e.streak ? 0 : this.stepped; for (const t of step) if (Math.floor(e.streak / t.every) > Math.floor(was / t.every)) this.run(t, e.t); } this.stepped = st.streak;
  }
  streakLost(e) { this.stepped = 0; if (this.r.streakKeep > 0) { this.s.state.streak = Math.floor(e.n * this.r.streakKeep); this.stepped = this.s.state.streak; this.s.refreshMult(e.t); } }
  red(t) { this.fire('red', t); if (this.lives > 0 && !this.s.link?.rock) { this.lives--; this.s.rock.set(RESCUE, t); this.s.emit('perk', { id: 'secondLife', text: 'Back from the red' }, t); } }
  fire(on, t) { for (const x of this.by[on] || []) this.run(x, t); }
  boomerang(e) { if (this.r.powerSave > 0 && !this.busy && this.rand() < this.r.powerSave) { this.busy = true; this.s.bank(e.power, e.t); this.busy = false; } }
  run(t, at) {
    const s = this.s; if (s.over || s.done) return;
    switch (t.do) {
      case 'score': this.score(t.amount * s.state.mult); break;
      case 'star': s.villainy.gain(t.amount, at); break;
      case 'rock': s.rock.move(t.amount, at); break;
      case 'forgive': s.shields += t.amount; break;
      case 'streak': s.state.streak += t.amount; s.refreshMult(at); break;
      case 'power': { const pool = POOLS[s.lootOpts?.kind === 'battle' ? 'battle' : 'solo'], id = POWERS[t.power] ? t.power : pool[Math.floor(this.rand() * pool.length)]; s.bank(id, at); break; }
    }
    s.emit('perk', { do: t.do }, at);
  }
}
/** The rule-carrying part of a PlayRequest: `tuning` for GameSession, `perks` for attach(), and random starting powers made concrete. */
export function equip(sources, seed, battle = false) {
  const rules = combineRules(sources), slots = 3 + rules.slotsAdd, r = rng(`loadout${seed}`), pool = r.shuffle(POOLS[battle ? 'battle' : 'solo'].filter(id => id !== 'doubleOrNothing'));
  return { perks: sources.map(({ id, name, text, mods, triggers, stacks }) => ({ id, name, text, mods, triggers, stacks })), tuning: toTuning(rules), loadout: rules.startPowers.slice(0, slots).map((id, i) => POWERS[id] ? id : pool[i % pool.length]) };
}
