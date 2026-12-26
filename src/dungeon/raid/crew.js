import { TUNE } from './tuning.js';
import { foeDef } from './foes.js';
import { MOVES, Window } from './moves.js';
import { freezeAt } from './statuses.js';

const T = TUNE;
/** One foe on the floor. The first block is what the HUD and the armoury read. */
export class Foe {
  constructor(uid, ref) {
    const d = foeDef(ref); this.uid = uid; this.id = d.id; this.name = d.name; this.hp = this.max = 1; this.shield = 0; this.intent = null; this.status = { burn: 0, frost: 0, rot: 0 }; this.elite = d.kind === 'elite'; this.boss = d.kind === 'headliner' || d.kind === 'hero'; this.phase = 0;
    this.title = d.title || ''; this.kind = d.kind; this.icon = d.icon; this.color = d.color; this.text = d.text; this.counter = d.counter; this.badge = ''; this.phases = this.boss ? d.phases.length : 1; this.shieldMax = 0; this.shieldBy = null; this.followed = 0; this.untouchable = !!d.untouchable; this.traits = (d.traits || []).map(t => t.name); this.front = !!d.front;
    this.ref = ref; this.def = d; this.parts = [d, ...(d.traits || [])]; this.memo = {}; this.anger = 0; this.next = 0; this.i = 0; this.taken = 0; this.gone = false; this.openUntil = -9; this.stunned = 0; this.items = []; this.born = 0; this.loot = 0; this.lives = 0; this.spoke = -1;
  }
  /** The phase being played, or the foe itself. */
  get now() { return this.def.phases ? this.def.phases[this.phase] : this.def; }
  each(fn, ...a) { for (const p of this.parts) p[fn]?.(...a); if (this.def.phases) this.now[fn]?.(...a); }
}
/** A boss of the encore kind gets one phase more. */
export function withEncore(ref) { const d = foeDef(ref); return d?.encore ? { ...d, phases: [...d.phases, d.encore] } : d; }

/**
 * THE DIRECTOR. On every turn line it lets the foes speak in order of arrival. Whoever may act picks the next move in its list and writes it
 * into the bars a turn (never less than TUNE.lead seconds) ahead; at most one attack (two in act 3) is written into the same bars, one more from Alarm 2 and another at 5. A foe that finds no
 * opening says so and waits. What was announced is what happens: claws never move, never grow, and only ever fall off.
 */
export class Director {
  constructor(raid) { this.raid = raid; }
  /** First turn line at which something announced now may begin. */
  lead(k) { const { grid, t } = this.raid; let b = k + grid.unit; while (grid.timeAt(b) - t < T.lead) b += grid.unit; return b; }
  slots() { const { raid } = this; return raid.room?.type === 'getaway' ? 5 : T.slots[raid.act - 1] + (raid.alarmLevel >= 2 ? 1 : 0) + (raid.alarmLevel >= 5 ? 1 : 0); }
  busy(b0, b1) { let c = 0; for (const a of this.raid.acts) if (!a.done && !a.calm && !a.ambient && a.b0 < b1 && a.b1 > b0) c++; return c; }
  turn(k) {
    const { raid } = this;
    for (const f of [...raid.foes].sort((a, b) => (b.boss - a.boss) || a.spoke - b.spoke || a.uid - b.uid)) {   // whoever has waited longest goes first; a boss does not wait
      if (f.gone || k < f.next || (f.act && !f.act.started && !f.act.done)) continue;
      if (f.boss && raid.room?.type === 'breather' && raid.beat < raid.room.endBeat - raid.grid.unit) { f.next = k + raid.grid.unit; this.idle(f, 'wait', 'Needs a minute, too'); continue; }   // quiet parts are quiet for everybody
      if (f.stunned > 0) { f.stunned--; f.next = k + raid.grid.unit; this.idle(f, 'stun', 'Reeling'); continue; } if (f.status.frozen > 0) { f.next = k + raid.grid.unit; this.idle(f, 'frozen', 'Frozen solid'); continue; }
      if (f.status.frost > 0) { f.memo.chill = (f.memo.chill || 0) + f.status.frost * .09; if (f.memo.chill >= 1) { f.memo.chill -= 1; f.next = k + raid.grid.unit; this.idle(f, 'wait', 'Shivering'); continue; } }
      this.speak(f, k);
    }
  }
  idle(f, kind, text) { f.intent = { kind, name: text, text, inBeats: 0, dmg: 0, beat: 0, counter: '' }; }
  speak(f, k, rallied = false) {
    const { raid } = this, g = raid.grid, d = f.def, now = f.now, seq = now.seq || d.seq; if (now.quiet || d.quiet) { this.idle(f, 'idle', seq[0][1].text); f.next = k + g.unit * 4; return false; }
    if (d.leaves && k - f.born >= d.leaves * g.unit) { raid.leaves(f); return false; }
    const b0 = this.lead(k), end = raid.horizonBeat; if (b0 >= end) { f.next = k + g.unit; if (b0 < raid.lastBeat) this.idle(f, 'wait', 'Waiting at the door'); else f.intent = null; return false; }
    if (!f.memo.set) { f.memo.set = true; f.i = d.fixed || d.phases ? 0 : raid.rng.int(0, seq.length - 1); }
    for (let tries = 0; tries <= seq.length; tries++) {
      const last = tries === seq.length, [id, o] = last ? ['jab', { n: 2, pick: 'down' }] : f.memo.retry ? [f.memo.retry, seq.find(s => s[0] === f.memo.retry)?.[1] || {}] : seq[f.i % seq.length], m = MOVES[id]; if (!f.memo.retry) f.i++; else f.memo.retry = null; if (!m || (last && d.power === 0)) continue;
      let s = b0 + (m.far || 0) * g.unit, e = s + (o.units || 1) * g.unit; if (s >= end) { s = b0; e = s + g.unit; } e = Math.min(e, end);
      if (!m.calm && !rallied && this.busy(s, e) >= this.slots()) { f.i--; f.next = k + g.unit; this.idle(f, 'wait', 'Looking for an opening'); return false; }
      const a = m.plan(new Window(raid, f, s, e, { ...o, power: (o.power ?? 1) * (now.power && d.phases ? now.power : 1) }), o); if (!a) continue;
      a.name = o.name || a.name; a.kind = m.kind === 'heavy' || m.kind === 'spot' ? m.kind : a.kind; a.calm = !!m.calm; this.announce(f, a, k); return true;
    }
    f.next = k + g.unit; this.idle(f, 'wait', 'Looking for an opening'); return false;
  }
  announce(f, a, k) {
    const { raid } = this, now = f.now, m = MOVES[a.move], own = f.def.phases ? (now.rest ?? f.def.rest) + (raid.dungeon.duel ? T.duel.rest : 0) : f.def.rest, more = f.parts.reduce((s, p) => s + (p.restFor?.(raid, f) || 0), 0); f.act = a; if (!a.calm) f.spoke = k;
    const alone = !f.boss && !raid.foes.some(o => o !== f && !o.gone && !o.untouchable && !(o.now.quiet || o.def.quiet)), sum = (f.memo.rest || 0) + (alone ? 0 : Math.max(0, (own ?? 1) + more)), rest = Math.floor(sum + 1e-6); f.memo.rest = sum - rest;   // rest .5: every other time. Nobody rests when nobody else is there to take over
    f.next = Math.max(k + raid.grid.unit, a.b1 + (rest - 1) * raid.grid.unit);
    f.intent = { kind: a.kind, move: a.move, name: a.name, text: a.text, tell: m.tell, counter: m.counter, dmg: 0, beat: a.b0, until: a.b1, inBeats: a.b0 - raid.beat, notes: a.n, lane: a.lane ?? -1, act: a.id }; raid.weigh(f);
    raid.emit('foeIntent', { uid: f.uid, id: f.id, name: a.name, kind: a.kind, text: a.text, dmg: f.intent.dmg, inBeats: f.intent.inBeats, beat: a.b0, until: a.b1, lane: f.intent.lane }); raid.hooks.run('intent', { foe: f, intent: f.intent });
  }
  /** Frost does its work. */
  freeze(f) { const { raid } = this; if (f.gone || f.status.frost < freezeAt(f)) return; f.status.frost = 0; f.memo.frozen = (f.memo.frozen || 0) + 1; f.status.frozen = 1; f.memo.thaw = raid.beat + raid.grid.perBar; raid.dropActs(f, 'frozen'); this.idle(f, 'frozen', 'Frozen solid'); f.next = raid.grid.nextUnit(raid.beat + raid.grid.perBar); raid.emit('foeStatus', { uid: f.uid, status: 'frozen', n: 1 }); }
}
