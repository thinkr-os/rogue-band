import { Emitter } from '../../core/events.js';
import { rng, hash } from '../../core/rng.js';
import { bisect, clamp } from '../../core/math.js';
import { KIND, NS } from '../../core/types.js';
import { SCORE, TUNING } from '../../game/constants.js';
import { lowerBound, laneCount, topLane } from '../../game/notes.js';
import { rollPoints } from '../../game/scoring.js';
import { ALARM, TUNE } from './tuning.js';
import { HookRunner, ORDER } from './hooks.js';
import { Grid } from './grid.js';
import { Sources, Surgery, handsFor, neighbour } from './surgery.js';
import { SHIELDS, FRET, MOVES } from './moves.js';
import { STATUS, weakened } from './statuses.js';
import { HAZARD } from './hazards.js';
import { DEAL } from './deals.js';
import { ROOM_TYPES, REWARDS, gemSpot, doorLanes, worthOf } from './rooms.js';
import { Foe, Director, withEncore } from './crew.js';
import { allFoes, foeDef, defineFoe } from './foes.js';
import { Choices } from './choices.js';
import { Stash } from './stash.js';
import { providers, swagDrop, coverDrop, coolDrop, powerDrop } from './loot.js';
import { drawPower, POOLS } from '../../game/powers.js';
import { createApi } from './api.js';

const T = TUNE, { PENDING } = NS, r1 = (x) => Math.round(x * 10) / 10;
const LOG = 6;

/**
 * One song, played as a dungeon. Attach it to a fresh GameSession (noFail, before the first update) and call update(songTime) once per frame
 * after session.update(songTime). Everything it does happens in session events or on ticks of the session's own 200 Hz grid, so frames never matter:
 * the same session options, dungeon, run and inputs give the same raid.
 *
 * run: plain JSON of the run so far. Read here: cover, coverMax, swag, act, heat, build, deals (ids signed earlier), alarm. `build` goes through
 * providers.build (loot.js). `effects` are extra effects for this song only: Heat rules, stat perks, class rules.
 */
export class Raid {
  constructor({ session, dungeon, run = {}, effects = [], strict = false }) {
    this.session = session; this.chart = session.chart; this.dungeon = dungeon; this.run = run || {}; this.strict = strict; this.difficulty = session.difficulty; this.track = session.track; this.act = dungeon.act; this.scale = { ...dungeon.scale };
    this.grid = new Grid(this.chart.tempo); this.hands = handsFor(this.chart, this.track, this.difficulty); this.sources = new Sources(this.chart, { seed: session.seed, transforms: session.mods?.transforms || [] }); this.surgery = new Surgery(session, this.hands);
    const key = `raid:${session.seed}:${dungeon.seed}:${dungeon.act}`; this.rng = rng(key); this.lootRng = rng(key + ':loot'); this.fxRng = rng(key + ':fx');
    this.bus = new Emitter(); this.queue = []; this.spare = []; this.t = session.now; this.beat = this.grid.beatAt(this.t); this.k = Math.ceil(this.beat - 1e-6); this.later = []; this.jobs = []; this.seq = 0;
    this.foes = []; this.reserve = []; this.acts = []; this.uid = 0; this.output = Math.max(20, dungeon.output); this.taken = []; this.tunes = []; this.autos = []; this.flags = {}; this.lanes = [null, null, null, null, null]; this.lit = -1; this.bomb = null; this.missLanes = [0, 0, 0, 0, 0]; this.misses = []; this.wounds = []; this.dealt = 0; this.kills = []; this.cleanRooms = []; this.signed = []; this.spentDeals = []; this.track0 = this.track;
    this.rooms = dungeon.rooms; this.room = null; this.ri = -1; this.next = null; this.ready = false; this.over = false; this.busted = false; this.began = false; this.ended = false; this.bossDown = false; this.alarm = 0; this.purse = +this.run.swag || 0; this.purse0 = this.purse; this.moved = false; this.pride = 1; this.fell0 = 1; this.spared = false; this.mercy = -9; this.wv = 0; this.wAt = 0; this.up = false; this.upT = -9; this.res = null; this.roomLog = []; this.rounds = { won: 0, n: 0 };
    this.firstBeat = this.rooms[0]?.beat ?? 0; this.lastBeat = this.rooms.length ? this.rooms[this.rooms.length - 1].endBeat : 0; this.horizonBeat = this.firstBeat;
    this.noise = T.alarm.song * Math.min(1, (this.rooms.length ? this.rooms.at(-1).end - this.rooms[0].t : 240) / T.alarm.full) ** .5 / Math.max(48, this.lastBeat - this.firstBeat);   // per beat. A short clip has less time to get loud
    this.roomFoe = { uid: 0, id: 'room', name: 'The room', def: { id: 'room', name: 'The room' }, hazard: true, status: {}, gone: false, anger: 0, parts: [], memo: {} };
    const coverMax = this.run.coverMax ?? T.coverMax, cover = Math.min(this.run.cover ?? coverMax, coverMax);
    this.build = providers.build(this.run, { difficulty: this.difficulty, raid: this }) || {}; this.build.runes ||= [null, null, null, null, null];
    const amp = this.build.amp, g = this.build.gauge;
    this.state = {
      cover, coverMax, guard: 0, alarm: 0, alarmLevel: 0, combo: 0, mult: 1, room: { type: null, i: -1, n: this.rooms.length, progress: 0, name: '', hazard: null, reward: null, lock: null, cleared: false },
      next: { doors: null, inBeats: 0 }, choice: null, target: null, foes: this.foes, amp: amp ? { id: amp.id, name: amp.name, charge: 0, ready: false } : null, gauge: g && 'name' in g ? g : null,
      swag: Math.floor(this.purse), drops: [], lanes: this.lanes, lit: -1, bomb: null, lastChance: { ready: T.last.seconds > 0, left: 0 }, log: [], busted: false, cleared: false, over: false,
    };
    this.wire(); this.hooks = new HookRunner({ clock: this, strict }); this.api = this.hooks.api = createApi(this); this.choices = new Choices(this); this.stash = new Stash(this); this.director = new Director(this);
    for (const e of [...(this.build.effects || []), ...(Array.isArray(this.run.effects) ? this.run.effects : []), ...effects]) if (e?.hooks) this.hooks.add(e);
    for (const id of this.run.deals || []) if (DEAL[id] && !(DEAL[id].spent && (this.run.spentDeals || []).includes(id))) this.hooks.add(DEAL[id]);
  }

  // ---- wiring into the session ----
  wire() {
    const s = this.session, step = s.step, use = s.usePower, bend = s.onWhammy; s.raid = this;
    s.step = (t) => { step.call(s, t); this.tick(t); };
    s.usePower = (slot = 0, t = s.now) => { if (slot === 0 && !this.over && this.state.amp?.ready) { this.fireAmp(t); return true; } return use.call(s, slot, t); };
    s.onWhammy = (v, t) => { bend.call(s, v, t); this.onWhammy(v, t); };
    if (s.lootRuns) { for (const n of s.notes) { n.run = -1; n.loot = null; } s.lootRuns = null; }   // powers come out of foes and vaults here
    for (const n of s.notes) { n.tag = null; n.gem = false; n.passed = false; }
    const on = (type, fn) => s.on(type, e => { if (!this.over && this.began) { this.t = Math.max(this.t, e.t); this.beat = this.grid.beatAt(this.t); fn(e); } });
    on('hit', e => this.onHit(e)); on('miss', e => this.onMiss(e)); on('overstrum', () => { this.addAlarm(T.alarm.stray, 'stray'); this.hooks.run('overstrum', {}); });
    on('sustainEnd', e => this.onHoldEnd(e)); on('rollTick', e => this.onRollTick(e)); on('starOn', () => this.hooks.run('starOn', {})); on('starOff', () => this.hooks.run('starOff', {}));
    on('powerOn', e => { if (e.kind !== 'battle') this.hooks.run('power', { power: e.power }); });
    on('boom', e => { const a = this.bomb; this.bomb = null; if (a && a.boomAt > e.t + .05) { a.parried++; this.finishAct(a); } else if (a) {   // the song is over and takes the fuse with it
      a.landed++; this.wound(a.dmg, a.foe, { why: 'bomb' }); this.finishAct(a); } });
    on('sabotageOff', e => { if (e.id === 'whammyBomb' && this.bomb && e.why !== 'time') { const a = this.bomb; this.bomb = null; a.parried++; this.emit('threatParried', { uid: a.foe.uid, name: a.name, kind: 'bomb', dmg: 0 }); this.finishAct(a); } });
    on('fail', () => { this.state.cover = 0; this.bust(this.roomFoe); });
  }
  on(type, fn) { return this.bus.on(type, fn); }
  /** Events since the last call; the array is reused. */
  drainEvents() { const q = this.queue; this.queue = this.spare; this.queue.length = 0; this.spare = q; return q; }
  emit(type, e = {}) { e.type = type; e.t = this.t; if (this.queue.length > 4096) this.queue.length = 0; this.queue.push(e); this.bus.emit(type, e); return e; }
  say(text) { const l = this.state.log; l.push(text); if (l.length > LOG) l.shift(); this.emit('log', { text }); }
  sayTurn(foe, text) { foe.intent = { kind: 'wait', name: text, text, inBeats: 0, dmg: 0, beat: 0, counter: '' }; this.say(`${foe.name}: ${text}`); }
  get lastNoteT() { const l = this.session.notes; return l.length ? l[l.length - 1].t : 0; }
  get alarmLevel() { return Math.floor(this.alarm + 1e-9); }
  /** Notes up to here will not be replaced any more. */
  get horizon() { return this.grid.timeAt(this.horizonBeat) - .02; }

  // ---- clock ----
  update(songTime) { if (!this.began && this.session.now >= this.t) this.begin(); this.present(songTime); }
  tick(t) {
    if (this.ended) return; this.t = t; if (!this.began) this.begin(); if (this.over) return; this.beat = this.grid.beatAt(t);
    if (this.jobs.length) { const j = this.jobs; this.jobs = []; for (const f of j) f(); }
    while (this.later.length && this.later[0].t <= t && !this.over) { const l = this.later.shift(); l.fn(); }
    while (!this.over && this.grid.timeAt(this.k) <= t) this.onBeat(this.k++);
    if (this.autos.length) this.autoplay(t); if (this.choices.open.length) this.choices.tick(t);
  }
  /** Run fn `beats` from now, on the tick grid. */
  after(beats, fn) { return this.at(this.grid.timeAt(this.beat + Math.max(0, beats)), fn); }
  at(t, fn) { const l = { t, fn, seq: this.seq++ }; let i = this.later.length; while (i > 0 && this.later[i - 1].t > t) i--; this.later.splice(i, 0, l); return () => { const x = this.later.indexOf(l); if (x >= 0) this.later.splice(x, 1); }; }
  /** Changes to the notes asked for by an effect wait for the end of the tick, out of the judge's way. */
  defer(fn) { this.jobs.push(fn); }
  begin() {
    if (this.began) return; this.began = true; if (!this.rooms.length) { this.complete(); return; } if (this.dungeon.rules?.alarm) this.setAlarm(this.dungeon.rules.alarm); if (this.run.alarm) this.setAlarm(this.alarm + this.run.alarm);
    this.hooks.run('raidStart', { chart: this.chart, session: this.session, dungeon: this.dungeon }); this.install(this.rooms[0], 0);
  }
  onBeat(k) {
    this.beat = k; const g = this.grid, last = this.rooms.length - 1; if (k < this.firstBeat) return;
    if (this.ri < 0) this.enter(0); else if (k >= this.room.endBeat) { this.leave(); if (this.ri >= last) { this.complete(); return; } if (!this.ready) this.decide(null); this.enter(this.ri + 1); }
    const bar = Math.abs(g.inBar(k)) < 1e-6; for (const f of [...this.foes]) { if (f.gone) continue; for (const id in f.status) { const n = f.status[id], s = STATUS[id]; if (!n || !s) continue; if (s.beat) f.status[id] = clamp(s.beat(this, f, n), 0, s.max); if (f.gone) break; if (bar && s.bar && !(id === 'frozen' && k < f.memo.thaw)) f.status[id] = clamp(s.bar(this, f, n), 0, s.max); } }
    if (this.over) return; this.holdTick(); this.addAlarm(this.noise, 'time'); this.hooks.run('beat', { index: k, inBar: g.inBar(k), playing: this.session.busy(this.t) }); if (bar) this.hooks.run('bar', { bar: Math.round((k - g.first) / g.perBar) }); if (this.over) return;
    for (const a of [...this.acts]) { if (!a.started && !a.done && k >= a.b0) this.startAct(a); if (!a.done && !a.manual && k >= a.b1 && a.left <= 0) this.finishAct(a); }
    if (g.isUnit(k)) { HAZARD[this.room.hazard?.id]?.tick?.(this, this.room); this.callReserve(); this.straggle(k); this.director.turn(k); } this.stash.beat(); for (const f of this.foes) this.weigh(f);
    if (this.ri < last && !this.ready && !this.choices.open.some(c => c.kind === 'door') && g.timeAt(this.room.endBeat) - g.timeAt(k + 1) < T.doors.lead) this.decide(this.rooms[this.ri + 1]);
  }

  // ---- rooms ----
  /** The next room is settled: write it into the chart, well ahead. */
  decide(room, chosen = false) { if (this.ready) return; const i = this.ri + 1; if (i >= this.rooms.length) return; room ||= this.rooms[i]; this.next = room; this.ready = true; this.install(room, i); this.chosen = chosen; }
  install(room, i) {
    const g = this.grid, a = g.timeAt(room.beat) - .02, b = g.timeAt(room.endBeat) - .02, hot = room.type === 'ambush', up = hot && this.alarmLevel >= 3, was = worthOf(this.surgery.read(a, b), this.grid); let d = room.difficulty, plus = false;
    if (up) { const n = neighbour(this.chart, room.track, d, 1); if (n) d = n; else plus = true; } this.horizonBeat = room.endBeat; const line = { track: room.track, difficulty: d, plus };
    if (room.track !== this.track0 || d !== this.difficulty || plus) this.surgery.relay(Math.max(a, this.t + T.near), b, this.sources.cut(line, a, b, this.hands), this.t);
    room = this.live = { ...room, line, stepped: up, landed: 0, lockRun: null, swept: false, paid: 0, spawned: 0, lost: false }; this.fresh = room;
    if (room.type === 'breather') this.relax(room);
    const own = this.surgery.read(a, b).filter(n => !n.mate), nps = Math.max(.4, own.length / Math.max(4, b - a)), len = room.endBeat - room.beat; if (room.hazard) this.asRoom(room, () => HAZARD[room.hazard.id]?.dress?.(this, room));
    const opts = { hands: this.hands, nps }, doors = this.rooms[i]?.doors; let from = room.beat + 4, door = null;
    if (doors && i + 1 < this.rooms.length) { const lim = g.beatAt(g.timeAt(room.endBeat) - T.doors.lead); door = gemSpot(own, g, Math.max(room.beat + 4, lim - 8), Math.floor(lim + 1e-6), opts); }
    if (room.wares || room.deal) { const spot = gemSpot(own, g, Math.max(from, g.beatAt(g.timeAt(room.beat) + 2.2)), Math.max(room.beat + Math.floor(len * .6), from + 1), opts) ?? null; if (spot !== null && (door === null || g.timeAt(door) - g.timeAt(spot) > 2.6)) room.wares ? this.fence(room, spot) : this.shrine(room, spot); }
    if (door !== null) this.placeDoors(room, doors, door); if (room.type === 'vault') this.placeLock(room, door);
    const by = was > 0 ? worthOf(this.surgery.read(a, b), this.grid) / was : 1; if (Math.abs(by - 1) > .02) this.emit('notesChanged', { from: a, to: b, by });   // whoever keeps score has to know
  }
  asRoom(room, fn) { this.roomFoe.name = room.hazard?.name || room.name; this.roomFoe.id = room.hazard?.id || 'room'; fn(); }
  enter(i) {
    const s = this.state; this.ri = i; const room = this.room = this.fresh; this.ready = false; this.next = null; this.lit = s.lit = -1; if (this.hazardItem) { this.hooks.remove(this.hazardItem); this.hazardItem = null; }
    if (i > 0) { s.guard = r1(s.guard * T.guardFade); if (s.guard < .5) s.guard = 0; } for (const f of [...this.foes]) if (f.untouchable) this.remove(f); const followers = this.foes.filter(f => !f.gone && !f.boss);   // a boss does not follow you. You came here for each other
    const z = HAZARD[room.hazard?.id]; if (z) { this.asRoom(room, () => { }); if (z.hooks) this.hazardItem = this.hooks.add(z, { order: ORDER.hazard }); }
    Object.assign(s.room, { type: room.type, i, n: this.rooms.length, progress: 0, name: room.name, text: ROOM_TYPES[room.type].text, hazard: room.hazard || null, reward: room.reward, danger: room.danger, notes: room.notes, cleared: false, stepped: room.stepped, duel: null, section: room.section, lock: room.lockRun ? { need: room.lockRun.need, hit: 0, total: room.lockRun.total, open: false, lost: false } : null });
    this.roomStart = { hits: 0, misses: 0, perfects: 0, dealt: this.dealt, cover: s.cover, boss: this.boss()?.hp ?? null, lost: 0 }; this.emit('roomEnter', { i, id: room.id, room: room.type, name: room.name, hazard: room.hazard || null, reward: room.reward, danger: room.danger, notes: room.notes, stepped: room.stepped }); this.say(room.hazard ? `${room.name}: ${room.hazard.text}` : room.name);
    this.hooks.run('roomEnter', { room, i, followers }); if (this.over) return;
    for (const f of followers) { f.followed++; f.anger += f.followed <= T.angerMax / T.anger + 1e-6 ? T.anger : 0; f.next = Math.min(f.next, this.k); this.emit('foeFollows', { uid: f.uid, id: f.id, name: f.name }); this.say(`${f.name} followed you`); this.hooks.run('foeSpawn', { foe: f, followed: true }); }
    if (room.type === 'getaway') { if (this.alarm >= 1) this.spawn('sirens', { force: true }); } else { for (const ref of room.foes) for (let k = foeDef(ref)?.pack || 1; k > 0; k--) this.spawn(ref, { force: ['elite', 'headliner', 'hero'].includes(foeDef(ref)?.kind) }); if (this.alarmLevel >= 4 && room.type !== 'shrine') this.spawn('guard'); }
    s.room.duel = null; room.hadFoes = this.foes.length > 0; for (const f of this.foes) f.next = Math.min(f.next, this.k); if (!this.foes.some(f => !f.gone) && room.type !== 'getaway' && room.type !== 'vault') { room.swept = true; room.sweptAt = this.k; }
  }
  leave() {
    const room = this.room, left = this.foes.filter(f => !f.gone && !f.untouchable && !f.boss), round = this.round(), cleared = room.swept || (!left.length && !this.reserve.length && (!round || round.won)), clean = cleared && !room.landed, s = this.state; this.reserve.length = 0;
    if (room.lockRun && !room.lockRun.over) this.lockFails(room.lockRun); const x = this.roomStart, all = x.hits + x.misses; this.roomLog.push({ type: room.type, notes: room.notes, accuracy: all ? r1(x.hits / all * 100) : 100, perfect: all ? r1(x.perfects / all * 100) : 0, dealt: Math.round(this.dealt - x.dealt), cover: r1(s.cover), cleared, clean, sec: r1(room.end - room.t) });
    if (left.length && this.ri + 1 < this.rooms.length) this.addAlarm(Math.min(T.alarm.followMax, T.alarm.follow * left.length), 'followed'); if (cleared) { this.addAlarm(clean ? T.alarm.clean : T.alarm.cleared, 'cleared'); if (clean) this.cleanRooms.push(room.id); if (!room.paid && room.type !== 'vault') this.reward(room); }
    if (round) { this.emit('round', { i: this.ri, won: round.won, theirs: round.theirs, yours: round.yours, name: round.name }); this.say(round.won ? 'This round is yours' : `This round goes to ${round.name}`); if (round.won) this.rounds.won++; this.rounds.n++; }
    this.emit('roomClear', { i: this.ri, id: room.id, cleared, clean, left: left.length }); this.hooks.run('roomClear', { room, cleared, clean, left: left.length });
  }
  /** Whoever this song belongs to, while they stand. */
  boss() { return this.foes.find(f => f.boss && !f.gone) || null; }
  /** A room with a boss in it: who took more off whom, in percent of everything the other one has. Null when there is nobody to win against. */
  round(o = {}) { const f = this.boss(), x = this.roomStart; if (!f || !x || this.room.type === 'getaway') return null; const theirs = r1(Math.max(0, (x.boss ?? f.max) - f.hp) / f.max * 100), yours = r1(x.lost / this.state.coverMax * 100); o.name = f.name; o.theirs = theirs; o.yours = yours; o.won = theirs > yours; return o; }
  /** Nobody left standing before the room is over. */
  sweep() { const room = this.room; if (!room || room.swept || this.foes.some(f => !f.gone && !f.untouchable) || this.reserve.length) return; room.swept = true; room.sweptAt = this.beat; this.state.room.cleared = true; if (room.type !== 'vault') this.reward(room); this.say('Room cleared. Help yourself.'); this.emit('roomSwept', { i: this.ri }); }
  /** Noise carries: a room that falls silent early draws somebody who came to look, with double swag on them. They come one at a time, and only if there is time left to deal with them. */
  straggle(k) {
    const room = this.room, g = this.grid; if (!room.swept || !T.straggle.rooms.includes(room.type) || k <= room.sweptAt + g.unit * .4 || this.foes.some(f => !f.gone && !f.untouchable)) return; const left = g.timeAt(room.endBeat) - this.t, secs = (left - 1) / this.scale.hp;
    const pool = allFoes().filter(d => d.kind === 'ordinary' && d.acts[this.act - 1] > 0 && !(d.pack > 1) && !T.straggle.not.includes(d.id) && d.hp <= secs); if (left < T.straggle.time) return; const f = this.spawn(pool.length ? this.rng.pick(pool).id : 'intern', { late: true }); if (f) { f.next = k; f.anger += T.straggle.anger; room.late = (room.late || 0) + 1; }
  }
  reward(room) {
    if (room.paid) return; room.paid = 1; const tier = clamp(room.danger - 1 + (room.type === 'ambush' ? .5 : 0), 0, 3); for (let k = room.double ? 2 : 1; k > 0; k--) { const d = this.prize(room.reward, tier); if (d) this.stash.add(d, room.type); }
  }
  prize(kind, tier) {
    const k = 1 + (this.act - 1) * .3; switch (kind) {
      case 'swag': return swagDrop(Math.round((9 + tier * 7) * k)); case 'cover': return coverDrop(5 + tier * 2); case 'cool': return coolDrop(1); case 'power': return powerDrop(drawPower(POOLS.solo.filter(id => id !== 'doubleOrNothing'), this.lootRng));
      case 'part': return this.stash.roll(1 + tier * .4, 'part'); case 'relic': return this.stash.roll(3, 'relic'); default: return null;
    }
  }
  /** Rewrite the open notes of a room before anybody has claimed them. */
  rewriteRoom(room, fn) { const g = this.grid; this.surgery.edit(Math.max(g.timeAt(room.beat) - .02, this.t + T.near), g.timeAt(room.endBeat) - .02, this.t, fn); }
  /** Breathers breathe: in every other bar the first strong note rings, and what was under it goes. */
  relax(room) {
    const g = this.grid; let bar = -9, until = -9; this.rewriteRoom(room, list => { const out = []; for (const n of list) { if (n.t < until && !n.tag) continue; const b = Math.floor((n.beat - g.first + .05) / g.perBar), len = Math.min(g.beatSec * 2, 1.8); if (!n.mate && n.lanes && !n.tag && n.kind !== KIND.ROLL && b > bar + 1 && g.weight(n.beat) >= .7) { bar = b; until = n.t + len + .16; out.push({ ...n, dur: Math.max(n.dur, len), lanes: 1 << topLane(n.lanes), kind: KIND.STRUM, moved: true }); } else out.push(n); } return out; });
  }
  placeLock(room, door) {
    const g = this.grid, s = this.session, a = Math.max(g.timeAt(room.beat) + .1, this.t + T.near), b = g.timeAt(room.endBeat) - .1, max = { beginner: 8, easy: 12, medium: 18, hard: 24, expert: 32 }[this.difficulty] || 18, free = []; for (let i = Math.max(s.front, lowerBound(s.notes, a)); i < s.notes.length && s.notes[i].t < b; i++) { const n = s.notes[i]; if (n.state === PENDING && !n.leader && !n.tag && !n.gem) free.push(n); }
    if (free.length < 4) return; const n = Math.min(max, free.length); let at = 0, best = 1e9; for (let i = 0; i + n <= free.length; i++) { const w = free[i + n - 1].t - free[i].t + i * .05; if (w < best) { best = w; at = i; } } const run = { total: n, need: Math.max(3, Math.ceil(n * (room.lock?.need ?? T.need))), hit: 0, left: n, over: false, room };
    for (const x of free.slice(at, at + n)) { x.tag = { lock: true, run }; if (x.mates) for (const m of x.mates) m.tag = x.tag; } room.lockRun = run; this.surgery.retag(a, b, this.t);
  }
  lockNote(run, hit) {
    if (run.over) return; run.left--; const v = this.state.room.lock; if (hit) run.hit++; if (v && run.room === this.room) v.hit = run.hit; if (run.hit >= run.need && !run.open) { run.open = true; if (v) v.open = true; }
    if (run.left <= 0 && run.open) { run.over = true; const all = run.hit === run.total, tier = clamp((run.room.reward === 'relic' ? 2.4 : 1.2) + (all ? .8 : 0), 0, 3); this.say(all ? 'The vault never heard you' : 'The vault is open'); this.emit('vaultOpen', { hit: run.hit, total: run.total, perfect: all }); this.stash.give(run.room.reward === 'relic' ? this.stash.roll(3, 'relic') : this.stash.roll(tier, 'vault'), 'vault'); this.gain(Math.round((all ? 14 : 8) * (1 + (this.act - 1) * .3)), 'vault'); run.room.paid = 1; }
    else if (run.hit + run.left < run.need) this.lockFails(run);
  }
  lockFails(run) { run.over = true; const v = this.state.room.lock; if (v) v.lost = true; for (const n of this.session.notes.slice(this.session.front, this.session.front + 80)) if (n.tag?.run === run && n.state === PENDING) this.untag(n); this.surgery.retag(this.t, this.t + 12, this.t); if (run.open) return; this.say('The lock jams'); this.emit('vaultLost', { hit: run.hit, total: run.total }); }

  // ---- doors and other choices ----
  placeDoors(room, doors, beat) {
    const lanes = doorLanes(doors.length, this.hands.lanes), opts = doors.map((d, k) => ({ ...d, lane: lanes[k], sign: this.flags.noSigns ? { type: 'unknown', danger: 0, reward: 'unknown', notes: 'unknown' } : d.sign }));
    room.gems = this.choices.place('door', beat, opts, (k, t) => this.throughDoor(opts, k)); if (room.gems) { room.doorsAt = opts; this.emit('doors', { doors: opts.map(o => ({ k: o.k, lane: o.lane, sign: o.sign })), at: room.gems.t }); }
  }
  throughDoor(opts, k) {
    const chosen = k >= 0; if (!chosen) k = opts.reduce((b, o, j) => o.to.danger > opts[b].to.danger ? j : b, 0); const d = opts[k], room = { ...d.to, double: d.sign.reward === 'double' || !!this.flags.doubleDoors }; this.say(chosen ? `${ROOM_TYPES[room.type].name} it is` : 'The worst door swings open'); this.emit('doorChosen', { k, lane: d.lane, chosen, room: room.type, danger: room.danger, reward: room.reward, sign: d.sign });
    this.decide(room, chosen); this.hooks.run('door', { door: d, room: this.fresh, chosen });
  }
  fence(room, beat) {
    const lanes = doorLanes(3, this.hands.lanes), wares = providers.wares({ raid: this, r: this.lootRng, n: 3, run: this.run }).slice(0, 3); if (wares.length < 2) return; const opts = wares.map((w, k) => ({ ...w, k, price: Math.max(1, Math.round(this.hooks.mod('modPrice', w.price, { ware: w }))), lane: (wares.length === 3 ? lanes : doorLanes(2, this.hands.lanes))[k] }));
    this.choices.place('ware', beat, opts, (k) => { const w = opts[k]; if (!w) return this.say('The Fence shrugs'); if (this.purse < w.price) { this.say(`${w.name} costs ${w.price}. You have ${this.state.swag}`); this.emit('ware', { ware: w, bought: false, why: 'swag' }); return; } this.gain(-w.price, 'ware'); this.emit('ware', { ware: w, bought: true }); this.stash.give(w, 'fence'); });
  }
  shrine(room, beat) {
    const ids = (room.deal || []).filter(id => DEAL[id] && !(this.run.deals || []).includes(id) && !this.signed.includes(id)).slice(0, 2); if (!ids.length) return; const lanes = doorLanes(2, this.hands.lanes), opts = ids.map((id, k) => ({ ...DEAL[id], k, lane: ids.length === 1 ? 1 : lanes[k] }));
    this.choices.place('deal', beat, opts, (k) => { const d = opts[k]; if (!d) { this.say('You walk away. It waves'); this.emit('shrine', { deal: null }); return; } this.sign(d.id); });
  }
  sign(id) { const d = DEAL[id], s = this.state; if (!d) return; this.signed.push(id); if (d.cover) { s.coverMax = Math.max(10, s.coverMax + d.cover); s.cover = Math.min(s.cover, s.coverMax); } d.now?.(this.api); this.hooks.add(d); this.say(`Signed: ${d.name}`); this.emit('shrine', { deal: id, name: d.name, gift: d.gift, price: d.price }); }
  dealSpent(id) { this.spentDeals.push(id); this.say(`${DEAL[id].name} is used up`); }

  // ---- foes ----
  crowded() { return this.foes.filter(f => !f.gone).length + this.reserve.length >= T.maxFoes; }
  callReserve() { while (this.reserve.length && this.foes.filter(f => !f.gone).length < T.maxFoes) this.spawn(this.reserve.shift()); }
  sizeOf(def) {
    const room = this.room || this.rooms[0], out = T.mix * room.output + (1 - T.mix) * this.output; if (def.phases) { const sec = room.boss?.seconds ?? (room.end - room.t) * T.fill.showdown; return def.hp * Math.max(6, sec) * this.output * this.scale.hp; } return def.hp * Math.max(out, this.output * .4) * this.scale.hp;
  }
  spawn(ref, { from = null, force = false, late = false } = {}) {
    if (this.over || !foeDef(ref)) return null; if (!force && this.foes.filter(f => !f.gone).length >= T.maxFoes) { if (this.reserve.length < 4) this.reserve.push(ref); return null; }
    const f = new Foe(++this.uid, ref); if (f.boss && this.room?.boss?.encore) { f.def = withEncore(ref); f.phases = f.def.phases.length; } f.hp = f.max = Math.max(1, Math.round(this.sizeOf(f.def))); f.born = this.k; f.next = this.k; f.late = late; if (late) f.badge = '2x'; this.foes.push(f);
    for (const p of f.parts) if (p.hooks) f.items.push(this.hooks.add(p, { order: ORDER.foe, self: { foe: f } })); this.phaseHooks(f); this.emit('foeSpawn', { uid: f.uid, id: f.id, name: f.name, hp: f.hp, elite: f.elite, boss: f.boss, by: from?.uid ?? null, untouchable: f.untouchable, late }); if (!f.untouchable) this.say(late ? `Somebody heard that. ${f.name}` : f.boss ? `${f.name}. ${f.now.line || ''}` : from ? `${from.name} brings ${f.name}` : f.name); if (f.boss) this.emit('phase', { uid: f.uid, id: f.id, phase: 0, of: f.phases, name: f.now.name, line: f.now.line, text: f.now.text || f.text });
    f.each('onSpawn', this, f); this.hooks.run('foeSpawn', { foe: f, followed: false }); for (const x of f.now.enter || []) if (f.boss) this.spawn(x, { from: f }); this.retarget(); return f;
  }
  phaseHooks(f) { if (f.phaseItem) { this.hooks.remove(f.phaseItem); f.phaseItem = null; } if (f.def.phases && f.now.hooks) f.phaseItem = this.hooks.add(f.now, { order: ORDER.foe, self: { foe: f } }); }
  remove(f) { f.gone = true; this.dropActs(f, 'gone'); for (const it of f.items) this.hooks.remove(it); if (f.phaseItem) this.hooks.remove(f.phaseItem); for (let l = 0; l < 5; l++) if (this.lanes[l]?.uid === f.uid) this.uncuff(l); const i = this.foes.indexOf(f); if (i >= 0) this.foes.splice(i, 1); this.retarget(); }
  /** Out of the back door with whatever it is carrying. */
  leaves(f) { this.emit('foeGone', { uid: f.uid, name: f.name, loot: f.loot }); this.say(f.loot ? `${f.name} is gone, and so are ${f.loot} swag` : `${f.name} slips out`); this.remove(f); this.sweep(); }
  /** Who ordinary notes hit: somebody who stands in the way, else the ordinary people in order of arrival, then elites, the boss last: big people stand behind small ones. */
  front() { let first = null, best = 9; for (const f of this.foes) { if (f.gone || f.untouchable) continue; if (f.front) return f; const k = f.boss ? 2 : f.elite ? 1 : 0; if (k < best) { best = k; first = f; } } return first; }
  retarget() { this.state.target = this.front()?.uid ?? null; }
  find(x) { if (!x || x === 'target') return this.front(); if (typeof x === 'object') return x.gone || x.hazard ? null : x; return this.foes.find(f => f.uid === x && !f.gone) || null; }
  stun(f, turns = 1, text = 'Reeling') { if (!f || f.gone) return; f.stunned = Math.max(f.stunned, turns); this.emit('foeStatus', { uid: f.uid, status: 'stun', n: turns, text }); }
  expose(f, beats) { if (f && !f.gone) { f.openUntil = Math.max(f.openUntil, this.beat + beats); this.emit('foeStatus', { uid: f.uid, status: 'open', n: beats }); } }
  mend(f, n, by, quiet = false) { if (!f || f.gone || !(n > 0)) return; const was = f.hp; f.hp = Math.min(f.max, f.hp + n); if (f.hp > was) { this.emit('foeHeal', { uid: f.uid, n: Math.round(f.hp - was), by: by?.uid ?? null, quiet }); } }
  rob(f, n) { const k = Math.min(n, Math.floor(this.purse)); if (k > 0) { this.gain(-k, 'stolen'); f.loot += k; } return k; }
  shieldKind(by, beat) { const l = this.surgery.read(this.t + T.near, this.grid.timeAt(beat + this.grid.unit * 3)).filter(n => !n.mate); if (by && SHIELDS[by]?.have(l)) return by; for (const k of ['chord', 'legato', 'beat']) if (k !== by && SHIELDS[k].have(l)) return k; return 'streak'; }
  shieldUp(f, k, by) { if (!f || f.gone) return; f.shield = f.shieldMax = Math.round(k * this.output * this.scale.hp); f.shieldBy = by; f.shieldText = SHIELDS[by].text; this.emit('foeShield', { uid: f.uid, shield: f.shield, by, text: SHIELDS[by].text }); }
  rally(by) { this.emit('rally', { uid: by?.uid ?? null }); this.say(`${by?.name || 'Somebody'}: now!`); for (const f of [...this.foes]) if (f !== by && !f.gone && !f.stunned && !f.status.frozen && !(f.act && !f.act.started && !f.act.done)) this.director.speak(f, this.k - 1 >= this.beat ? this.beat : Math.round(this.beat), true); }
  weakLane() { let b = -1, m = 1; for (let l = 0; l < 5; l++) if (this.missLanes[l] > m) { m = this.missLanes[l]; b = l; } return b; }
  missedSince(beat) { let c = 0; for (let i = this.misses.length - 1; i >= 0 && this.misses[i] >= beat; i--) c++; return c; }
  /** Shapes that were really played between two beats. */
  played(b0, b1) { const { notes } = this.session, out = []; for (let i = lowerBound(notes, this.grid.timeAt(b0) - .01); i < notes.length && notes[i].t < this.grid.timeAt(b1) - .01; i++) { const n = notes[i]; if (!n.leader && !n.gem && n.state !== PENDING && n.state !== NS.MISSED) out.push(n.mask); } return out; }

  // ---- threats ----
  powerOf(f) { return (f.def.power || 0) * this.scale.dmg * (f.untouchable ? .45 + .16 * this.alarm : 1); }
  /** What a claw of this foe would cost right now, before effects. */
  bite(f, dmg) { return dmg * (T.pride.base + T.pride.step * (this.pride - 1)) * (1 + (f?.anger || 0)) * weakened(f) * (this.alarmLevel >= 5 ? 1.25 : 1); }
  newAct(foe, move, win, o = {}) { const a = { id: ++this.seq, foe, move, name: o.name || MOVES[move]?.name || 'Attack', kind: MOVES[move]?.kind || 'claws', b0: win.b0, b1: win.b1, n: 0, left: 0, landed: 0, parried: 0, dmg: 0, text: '', lane: -1, o, started: false, done: false }; this.acts.push(a); return a; }
  claw(n, act, tag) { n.tag = { threat: act.foe.uid, act, kind: act.kind, ...tag }; if (n.mates) for (const m of n.mates) m.tag = n.tag; act.n++; act.left++; }
  untag(n) { n.tag = null; if (n.mates) for (const m of n.mates) m.tag = null; }
  /** The dungeon itself removes a note that somebody had plans for. */
  dropTag(n) { const g = n.tag; if (!g) return; if (g.act) g.act.left--; else if (g.lock) { g.run.left--; g.run.total--; g.run.need = Math.min(g.run.need, Math.ceil(g.run.total * T.need)); } else if (g.drop) this.stash.forget(g); this.untag(n); }
  startAct(a) { a.started = true; if (a.foe.gone) return; if (a.calm || a.manual || MOVES[a.move]?.start) this.emit('foeActs', { uid: a.foe.uid, name: a.name, kind: a.kind, lane: a.lane }); MOVES[a.move]?.start?.(this, a); }
  finishAct(a) { if (a.done) return; a.done = true; const i = this.acts.indexOf(a); if (i >= 0) this.acts.splice(i, 1); if (a.foe.act === a) { a.foe.act = null; a.foe.intent = null; } if (a.foe.gone || a.foe.hazard) return; MOVES[a.move]?.end?.(this, a); if (a.n && !a.landed) a.foe.each?.('onParried', this, a.foe, a); }
  /** Take back everything a foe has announced: it is dead, frozen or lost its nerve. An attack that has begun when its foe dies is played to the end. */
  dropActs(f, why) { let any = false; for (const a of [...this.acts]) { if (a.foe !== f || a.done || (why === 'gone' && a.started && a.left > 0 && !a.manual)) continue; any = this.wipe(a) || any; if (this.bomb === a) continue; a.done = true; this.acts.splice(this.acts.indexOf(a), 1); } f.act = null; f.intent = null; if (any) this.surgery.retag(this.t, this.t + 12, this.t); if (why === 'frozen') for (let l = 0; l < 5; l++) if (this.lanes[l]?.uid === f.uid) this.uncuff(l); }
  wipe(a) { const { notes, front } = this.session; let any = false; for (let i = Math.max(0, front - 40); i < notes.length && notes[i].t < this.t + 16; i++) { const n = notes[i]; if (n.tag?.act === a && !n.leader && (n.state === PENDING || n.state === NS.HOLDING)) { this.untag(n); any = true; } } a.left = 0; return any; }
  fizzle(a, why) { this.emit('foeFizzle', { uid: a.foe.uid, name: a.name, text: why }); this.say(`${a.name} ${why}`); this.wipe(a); this.finishAct(a); }
  weigh(f) {
    const it = f.intent, a = f.act; if (!it || !a || it.act !== a.id) return; let sum = a.kind === 'review' || a.manual ? a.dmg : 0; if (a.left && a.kind !== 'review') { const { notes, front } = this.session; for (let i = front; i < notes.length && notes[i].t < this.t + 14; i++) { const g = notes[i].tag; if (g?.act === a && !notes[i].leader) sum += g.dmg || 0; } } it.dmg = r1(this.bite(f, sum) * this.lift(a)); if (a.weigh) it.text = `Winds up: ${Math.round(this.lift(a) * 100)}% of its weight left`;
  }
  /** How much of a wind-up is left after what was done to the foe since. */
  lift(a) { return a.weigh ? clamp(1 - .8 * (a.foe.taken - a.from) / a.weigh, .2, 1) : 1; }
  cuff(l, act) { this.lanes[l] = { uid: act.foe.uid, name: act.foe.name, keys: act.keys }; this.emit('laneLock', { lane: l, uid: act.foe.uid, keys: act.keys }); this.say(`${FRET[l][0].toUpperCase() + FRET[l].slice(1)} is chained`); }
  uncuff(l) { if (!this.lanes[l]) return; this.lanes[l] = null; this.emit('laneFree', { lane: l }); }
  /** Claws of the room itself. */
  trap(room, pred, { dmg, share = .4, tag = {} }) {
    const g = this.grid, s = this.session, list = [], a = Math.max(g.timeAt(room.beat) + g.beatSec * .9, this.t + T.near), b = g.timeAt(room.endBeat) - .02; let all = 0; for (let i = Math.max(s.front, lowerBound(s.notes, a)); i < s.notes.length && s.notes[i].t < b; i++) { const n = s.notes[i]; if (n.state !== PENDING || n.leader || n.gem) continue; all++; if (!n.tag && pred(n)) list.push(n); } if (!list.length) return;
    const most = Math.max(1, Math.floor(all * share)), keep = list.length > most ? list.filter((n, i) => Math.floor(i * most / list.length) !== Math.floor((i - 1) * most / list.length)) : list, act = this.newAct(this.roomFoe, 'jab', { b0: room.beat, b1: room.endBeat }, { name: room.hazard.name }); act.ambient = true; for (const n of keep) this.claw(n, act, { dmg: dmg * this.scale.dmg, room: true, ...tag }); this.surgery.retag(a, b, this.t);
  }
  limelight(room) {
    const g = this.grid, b0 = this.director.lead(this.beat), b1 = Math.min(b0 + g.unit, room.endBeat); if (b0 >= room.endBeat) return; const l = this.surgery.read(g.timeAt(b0) - .02, g.timeAt(b1) - .02), c = [0, 0, 0, 0, 0]; for (const n of l) for (let i = 0; i < 5; i++) if (n.lanes >> i & 1 && i !== this.lit) c[i]++; const lane = c.indexOf(Math.max(...c)); if (!c[lane]) return;
    this.at(g.timeAt(b0) - .05, () => { if (this.room === room) { this.lit = this.state.lit = lane; this.emit('limelight', { lane }); } }); this.emit('limelightNext', { lane, beat: b0 }); this.threaten(b0, b1, { n: 2, dmg: 1.8 * this.scale.dmg, lanes: 1 << lane, name: 'Limelight' });
  }
  /** Put n claws on the first free notes between two beats. Returns how many found a place. */
  threaten(from, to, { n = 1, dmg = 2, foe = null, name = 'Echo', lanes = 31 } = {}) {
    const g = this.grid, s = this.session, a = Math.max(g.timeAt(from) - .02, this.t + T.near), b = Math.min(g.timeAt(to) - .02, this.horizon), f = this.find(foe) || this.roomFoe, out = []; for (let i = Math.max(s.front, lowerBound(s.notes, a)); i < s.notes.length && s.notes[i].t < b && out.length < n; i++) { const x = s.notes[i]; if (x.state === PENDING && !x.leader && !x.tag && !x.gem && (x.mask & lanes || (lanes === 31 && !x.mask))) out.push(x); } if (!out.length) return 0;
    const act = this.newAct(f, 'jab', { b0: from, b1: to }, { name }); act.ambient = true; for (const x of out) this.claw(x, act, { dmg }); this.surgery.retag(a, b, this.t); return out.length;
  }

  // ---- what your hands do ----
  /** What the combo does to damage: every step of the multiplier adds half a hit (x4 hits two and a half times as hard). */
  comboMult() { return 1 + (this.hooks.mod('modCombo', this.session.state.combo, {}) - 1) * T.combo; }
  onHit(e) {
    const n = e.note, st = this.session.state; if (n.gem) return; const tag = n.tag, how = e.auto, x = this.roomStart; if (x) { x.hits++; if (e.acc === 'perfect') x.perfects++; } this.state.combo = st.streak; this.pride = this.fell0 = st.combo;
    const thrower = tag?.threat ? this.find(tag.threat) : null, foe = thrower && !thrower.untouchable ? thrower : this.front(), cuffed = this.lanes.reduce((m, l, i) => l ? m | 1 << i : m, 0), open = n.mask & ~cuffed, count = laneCount(n.mask), worth = n.mask ? (open ? laneCount(open) : 0) : 1;
    const mult = this.comboMult(), star = this.session.villainy.active ? T.star : 1, ctx = { note: n, lanes: n.mask, count, acc: e.acc, auto: !!how, how: how || e.how, offsetMs: e.offsetMs, streak: e.streak, combo: mult * star, foe, threat: thrower, source: 'note', element: null, damage: 0 };
    if (this.room && foe && worth) ctx.damage = this.hurtFoe(foe, T.note * worth * (T.acc[e.acc] || 1) * (how ? T.auto[how] ?? 1 : 1) * mult * star, ctx); else if (this.room && !foe && !(this.room.type === 'breather' || this.room.type === 'shrine')) this.gain(T.looting * count * (1 + (this.act - 1) * .25) * (e.acc === 'perfect' ? 1.5 : 1), 'looting');
    if (cuffed && !worth) this.emit('cuffed', { lanes: n.mask }); const cx = { ...ctx, foe: foe && !foe.gone ? foe : ctx.foe }; this.hooks.run('hit', cx); if (e.acc === 'perfect') { this.hooks.run('perfect', cx); if (foe) { this.emit('crit', { uid: foe.uid, n: Math.round(ctx.damage), lanes: n.mask }); this.hooks.run('crit', cx); } }
    if (!tag) return; if (tag.act) { if ((tag.hold || tag.roll) && !how && n.state === NS.HOLDING) return; this.parry(n, tag, e.acc); } else if (tag.lock) this.lockNote(tag.run, true); else if (tag.drop) this.stash.hit(tag);
  }
  onMiss(e) {
    const n = e.note, tag = n.tag, thrower = tag?.threat !== undefined ? this.find(tag.threat) || (tag.threat === 0 ? this.roomFoe : null) : null, x = this.roomStart; if (x) x.misses++; this.pride = this.fell0; this.fell0 = 1; this.state.combo = 0;
    if (!e.shielded) { this.misses.push(n.beat); if (this.misses.length > 64) this.misses.shift(); for (let l = 0; l < 5; l++) if (n.mask >> l & 1) this.missLanes[l]++; }
    this.hooks.run('miss', { note: n, lanes: n.mask, threat: thrower, shielded: !!e.shielded, muted: false }); if (!tag || this.over) return;
    if (tag.act) { if (e.shielded) this.settle(tag.act); else this.land(n, tag, 1); } else if (tag.lock) this.lockNote(tag.run, false); else if (tag.drop) this.stash.miss(tag);
  }
  onHoldEnd(e) {
    const n = e.note, tag = n.tag; if (!n.leader) { const beats = this.grid.beatAt(n.heldTo) - n.beat; this.hooks.run('sustainEnd', { note: n, lanes: n.lanes, complete: e.complete, beats, roll: e.roll }); }
    if (!tag?.act || n.leader || !(tag.hold || tag.roll)) return; if (tag.roll) { const k = e.strums / tag.roll; k >= 1 ? this.parry(n, tag, n.acc) : this.land(n, tag, clamp(1 - k, .15, 1)); } else if (e.complete) this.parry(n, tag, n.acc); else this.land(n, tag, clamp((n.holdEnd - n.heldTo) / Math.max(.1, n.dur), .1, 1));
  }
  onRollTick(e) {
    const n = e.note, tag = n.tag, thrower = tag?.threat ? this.find(tag.threat) : null, foe = thrower && !thrower.untouchable ? thrower : this.front(), mult = this.comboMult() * (this.session.villainy.active ? T.star : 1); if (foe) this.hurtFoe(foe, T.note * T.roll * rollPoints(n.strums, n.dur) / SCORE.roll * mult, { note: n, lanes: n.mask, count: 1, acc: 'great', auto: false, source: 'roll', element: null, combo: mult });
    if (tag?.roll) tag.done = e.n; this.hooks.run('rollTick', { note: n, n: e.n, rate: e.rate });
  }
  /** Once a beat: what rings keeps working. */
  holdTick() {
    const holds = this.session.judge.holds.filter(h => h.relT < 0 || h.auto); if (!holds.length) { this.moved = false; return; } let lanes = 0; for (const h of holds) lanes |= h.lanes; const mult = this.comboMult() * (this.session.villainy.active ? T.star : 1), foe = this.front(), count = laneCount(lanes);
    if (foe) this.hurtFoe(foe, T.note * T.hold * count * mult, { note: null, lanes, count, acc: 'great', auto: false, source: 'hold', element: null, combo: mult }); if (this.room?.type === 'breather') { const left = T.breather.cap - (this.room.patched || 0); if (left > 0 && this.state.cover < this.state.coverMax) { const n = Math.min(left, T.breather.perBeat); this.room.patched = (this.room.patched || 0) + n; this.heal(n, 'breather'); } }
    this.hooks.run('sustainTick', { lanes, notes: holds, whammy: this.moved, count }); this.moved = false;
  }
  onWhammy(v, t) {
    if (!this.began || this.over) return; const held = this.session.judge.holds, was = this.wAt; if (v <= .3) this.up = false; else if (this.wv <= .3) this.upT = t; let slam = false; if (v >= .85 && !this.up) { this.up = true; slam = t - this.upT <= .12 && !held.length; } this.wv = v; if (Math.abs(v - was) < .05 && !slam) return; this.wAt = v; if (held.length) this.moved = true;
    let lanes = 0; for (const h of held) lanes |= h.lanes; this.hooks.run('whammy', { value: v, slam, holding: held.length > 0, lanes });
  }
  parry(n, tag, acc) {
    const a = tag.act, f = a.foe; if (a.done && !a.n) return; a.parried++; const dmg = tag.review ? 0 : r1(this.bite(f, tag.dmg) * this.lift(a)); MOVES[a.move]?.parry?.(this, a);
    if (!f.gone && !f.hazard) { if (tag.heavy && acc !== 'good') this.stun(f, 1); if (a.blind && acc === 'perfect') this.expose(f, this.grid.unit); if (!tag.review && !f.untouchable) this.hurtFoe(f, T.riposte * this.output, { note: null, lanes: n.mask, count: 1, acc, auto: false, source: 'riposte', element: null, combo: 1 }); }
    if (!tag.review) { this.emit('threatParried', { uid: f.uid, note: n, lanes: n.mask, acc, dmg, kind: a.kind, name: a.name, heavy: !!tag.heavy, grazed: !!tag.heavy && acc === 'good' }); if (tag.heavy && acc === 'good') this.wound(dmg * T.graze, f, { note: n, name: a.name, why: 'graze' }); this.hooks.run('parry', { note: n, foe: f.hazard ? this.roomFoe : f, acc, dmg, heavy: !!tag.heavy }); } this.settle(a);
  }
  /** A claw got through. part: how much of it (held notes and rolls can be half done). */
  land(n, tag, part) {
    const a = tag.act, f = a.foe; a.landed++; if (tag.review) { a.missed++; if (a.missed === a.allow + 1) { a.printed = true; this.emit('foeAttack', { uid: f.uid, name: a.name, kind: a.kind }); this.wound(this.bite(f, a.dmg), f, { note: n, name: a.name }); } else if (a.missed <= a.allow) { a.landed--; this.emit('review', { uid: f.uid, missed: a.missed, allow: a.allow }); } return this.settle(a); }
    this.emit('foeAttack', { uid: f.uid, name: a.name, kind: a.kind }); let lost = 0; if (tag.steal) { const k = this.rob(f, tag.steal); this.emit('threatLanded', { uid: f.uid, note: n, lanes: n.mask, dmg: 0, stolen: k, name: a.name }); if (!k) lost = this.wound(1.2 * this.scale.dmg, f, { note: n, name: a.name, quiet: true }); } else lost = this.wound(this.bite(f, tag.dmg) * part * this.lift(a), f, { note: n, name: a.name });
    if (tag.bite) { const st = this.session.state; if (st.streak > 0) { st.streak = Math.max(0, st.streak - tag.bite); this.session.refreshMult(this.t); } } if (a.onLand) this.sabotage(a.onLand, { from: f }); if (a.o.ring) this.sabotage('tinnitus', { from: f }); if (!f.gone && !f.hazard) f.each('onLanded', this, f, a); this.settle(a); return lost;
  }
  settle(a) { a.left--; if (a.left <= 0 && a.started && !a.manual && (this.beat >= a.b1 - 1 || a.ambient)) this.finishAct(a); }

  // ---- your skin ----
  /** An attack or a stated rule hurts. Every point of Cover lost goes through here (or through hurt(), for prices), with a name on it. */
  wound(n, by, { note = null, name = null, why = null } = {}) {
    const s = this.state; if (this.over || !(n > 0)) return 0; const f = by || this.roomFoe; if (this.t < this.mercy) { if (this.room) this.room.landed++; this.emit('threatLanded', { uid: f.uid, note, lanes: note?.mask || 0, dmg: 0, guarded: 0, lost: 0, name: name || f.name, why, spared: true }); return 0; } n = Math.max(0, this.hooks.mod('modThreat', n, { foe: f, note, by: name || f.name })); while (this.wounds.length && this.wounds[0].t < this.t - T.burst.seconds) this.wounds.shift(); const room = Math.max(0, T.burst.share * s.coverMax - this.wounds.reduce((x, w) => x + w.n, 0)); n = r1(Math.min(n, room)); const g = Math.min(s.guard, n), last = !this.spared && T.last.seconds > 0 && n - g >= s.cover, lost = last ? Math.max(0, r1(s.cover - T.last.cover)) : r1(n - g); if (g) { s.guard = r1(s.guard - g); }
    this.emit('threatLanded', { uid: f.uid, note, lanes: note?.mask || 0, dmg: n, guarded: r1(g), lost, name: name || f.name, why }); if (this.room) this.room.landed++; this.hooks.run('threatLanded', { note, foe: f, dmg: n, lost }); if (lost > 0) this.loseCover(lost, name ? `${f.name}: ${name}` : f.name, f, why); if (last && !this.over) this.lastChance(f, name); return lost;
  }
  /** The attack that should have been the end. Once a song it is not: one point of Cover is left, and for a moment nothing can take it. */
  lastChance(f, name) { this.spared = true; this.mercy = this.t + T.last.seconds; this.emit('lastChance', { by: name ? `${f.name}: ${name}` : f.name, uid: f.uid, seconds: T.last.seconds, until: this.mercy }); this.say(`Last chance. ${T.last.seconds} seconds`); }
  loseCover(n, by, f, why) {
    const s = this.state; n = Math.min(n, s.cover); this.wounds.push({ t: this.t, n }); s.cover = r1(Math.max(0, s.cover - n)); if (this.roomStart) this.roomStart.lost += n; this.taken.push({ by, id: f?.id || by, amount: n, t: r1(this.t), ...(why ? { why } : {}) }); const lethal = s.cover <= 0; this.emit('coverLost', { amount: n, by, uid: f?.uid ?? null, cover: s.cover, lethal }); this.hooks.run('coverLost', { amount: n, by, foe: f, lethal }); if (s.cover <= 0) this.bust(f, by);
  }
  /** A price you agreed to. Guard does not help, it never takes the last point, and it is not an attack. */
  hurt(n, by = 'price') { const s = this.state, k = r1(Math.min(n, Math.max(0, s.cover - 1))); if (this.over || !(k > 0)) return 0; s.cover = r1(s.cover - k); this.taken.push({ by, id: by, amount: k, t: r1(this.t), price: true }); this.emit('coverLost', { amount: k, by, uid: null, cover: s.cover, price: true }); this.hooks.run('coverLost', { amount: k, by, foe: null, lethal: false, price: true }); return k; }
  heal(n, source = '') { const s = this.state; if (this.over || !(n > 0)) return 0; n = this.hooks.mod('modHeal', n, { source }); const k = r1(Math.min(n, s.coverMax - s.cover)), over = r1(Math.max(0, n - k)); if (k > 0) { s.cover = r1(s.cover + k); this.emit('heal', { amount: k, source, cover: s.cover }); } if (n > 0) this.hooks.run('heal', { amount: Math.max(0, k), over, source }); return Math.max(0, k); }
  setCover(n) { this.state.cover = clamp(n, 1, this.state.coverMax); }
  addGuard(n) { const s = this.state; if (this.over || !(n > 0)) return 0; n = this.hooks.mod('modGuard', n, {}); const k = r1(Math.min(n, s.coverMax * T.guardShare - s.guard)); if (k <= 0) return 0; s.guard = r1(s.guard + k); this.emit('guard', { amount: k, guard: s.guard }); this.hooks.run('guard', { amount: k }); return k; }
  gain(n, why = '') { if (!n) return 0; if (n > 0) n = this.hooks.mod('modSwag', n, { why }); n = Math.max(-this.purse, n); this.purse += n; this.state.swag = Math.floor(this.purse + 1e-6); if (why !== 'looting' || this.purse % 1 < n) this.emit('swag', { amount: Math.round(n * 10) / 10, why, swag: this.state.swag }); return n; }
  addAlarm(x, why = '') { if (!x || this.over) return; if (this.room?.type === 'getaway' && x > 0 && why === 'time') return; x = this.hooks.mod('modAlarm', x, { why }); this.setAlarm(this.alarm + x); }
  setAlarm(v) { const was = this.alarmLevel; this.alarm = clamp(v, 0, 5); const now = this.alarmLevel; this.state.alarm = Math.round(this.alarm * 100) / 100; this.state.alarmLevel = now; if (now !== was) { this.emit('alarm', { level: now, up: now > was, name: ALARM[now].name, text: ALARM[now].text }); if (now > was) this.say(`Alarm ${now}: ${ALARM[now].name}`); } }
  charge(x) { const a = this.state.amp; if (!a || this.over) return; if (x > 0) x = this.hooks.mod('modCharge', x, {}); a.charge = clamp(a.charge + x, 0, 1); const r = a.charge >= 1 - 1e-6; if (r && !a.ready) this.emit('ampReady', { amp: a.id, name: a.name }); a.ready = r; }
  fireAmp(t) { const a = this.state.amp; this.t = Math.max(this.t, t); this.beat = this.grid.beatAt(this.t); a.charge = 0; a.ready = false; this.emit('ampFired', { amp: a.id, name: a.name }); this.hooks.run('ampFire', { amp: a.id }); }
  bust(f, by) { if (this.over) return; const s = this.state; this.over = this.busted = true; s.busted = s.over = true; s.cover = 0; this.emit('busted', { by: by || f?.name || '', uid: f?.uid ?? null, id: f?.id ?? null, room: this.room?.type, at: this.t }); this.close(); }

  // ---- their skin ----
  /** All damage to foes. ctx.source says where it came from. Returns what it really did. */
  hurtFoe(f, n, ctx) {
    if (!f || f.gone || f.untouchable || this.over || !(n > 0)) return 0; ctx.foe = f; n = this.hooks.mod('modDamage', n, ctx); if (!(n > 0) || f.gone) return 0; if (f.openUntil > this.beat) n *= 1.5; if (f.def.weak && this.sore(f)) n *= T.duel.weak; for (const p of f.parts) if (p.defend) n = p.defend(this, f, n, ctx); if (f.def.phases && f.now.defend) n = f.now.defend(this, f, n, ctx); for (const o of this.foes) if (o !== f && !o.gone && o.def.aura) { n *= o.def.aura; break; }
    if (!(n > 0)) { this.emit('foeHurt', { uid: f.uid, n: 0, source: ctx.source, element: ctx.element || null, dodged: true, hp: f.hp }); return 0; }
    if (f.shield > 0) { const ok = ctx.source !== 'note' || !ctx.note ? 1 : SHIELDS[f.shieldBy]?.ok(ctx.note, ctx) ? 2.5 : .25, bite = Math.min(f.shield, n * ok); f.shield = Math.max(0, f.shield - bite); if (f.shield < 1) { f.shield = 0; this.emit('shieldBroken', { uid: f.uid }); this.say(`${f.name}'s shield breaks`); this.expose(f, 2); } n = Math.max(0, n - bite / ok); if (n <= 0) { this.emit('foeHurt', { uid: f.uid, n: 0, source: ctx.source, element: ctx.element || null, shield: f.shield, hp: f.hp }); return bite; } }
    const gate = f.def.phases && f.phase + 1 < f.def.phases.length ? f.def.phases[f.phase + 1].at * f.max : 0, was = f.hp; f.hp = Math.max(gate, f.hp - n); const did = was - f.hp; f.taken += did; this.dealt += did; this.emit('foeHurt', { uid: f.uid, n: r1(did), source: ctx.source, element: ctx.element || null, crit: ctx.acc === 'perfect' && ctx.source === 'note', hp: f.hp, max: f.max });
    if (gate && f.hp <= gate + 1e-6) this.nextPhase(f); else if (f.hp <= 0) this.fell(f, n - did, ctx); return did;
  }
  /** A part of the song this one cannot stand. */
  sore(f) { return !!this.room && !!f.def.weak?.includes(this.room.section); }
  nextPhase(f) {
    f.phase++; this.dropActs(f, 'phase'); f.shield = 0; const p = f.now, g = this.grid; this.phaseHooks(f); f.i = 0; f.memo.retry = null; f.next = g.nextUnit(this.beat + g.unit * .6); this.expose(f, g.unit); this.emit('phase', { uid: f.uid, id: f.id, phase: f.phase, of: f.phases, name: p.name, line: p.line, text: p.text || f.text }); this.say(`${f.name}: ${p.line || p.name}`); for (const x of p.enter || []) this.spawn(x, { from: f });
  }
  fell(f, over, ctx) {
    const up = f.def.phases ? f.now.revive : f.parts.some(p => p.once) ? .34 : 0; if (up && !f.lives) { f.lives = 1; f.hp = f.max * up; this.dropActs(f, 'phase'); this.stun(f, 1); this.emit('phase', { uid: f.uid, id: f.id, phase: f.phase, of: f.phases, name: 'Gets Up Again', line: f.now.reviveLine || '', revived: true }); this.say(`${f.name} gets up again`); return; }
    f.hp = 0; this.remove(f); this.kills.push({ id: f.id, name: f.name, kind: f.kind, t: r1(this.t), by: ctx?.source || '' }); this.emit('foeDown', { uid: f.uid, id: f.id, name: f.name, elite: f.elite, boss: f.boss, by: ctx?.source || '', over: Math.round(over) }); this.say(`${f.name} is down`); if (f.boss) this.bossDown = true;
    this.gain((f.def.swag || 0) * (f.late ? 2 : 1) * T.swag * (1 + (this.act - 1) * .3) + f.loot * 1.5, 'kill'); const odds = Math.max(...f.parts.map(p => p.drop || 0), T.drop[f.boss ? 'boss' : f.elite ? 'elite' : f.kind] ?? T.drop.ordinary) * (f.elite || f.boss ? 1 : this.session.tuning.lootRate || 1); if (this.lootRng() < odds && f.kind !== 'minion' && !(f.def.pack > 1 && this.foes.some(o => o.id === f.id))) this.stash.add(f.kind === 'ordinary' ? this.prize(this.lootRng() < .6 ? 'power' : 'cover', 0) : this.stash.roll(f.boss ? 2 : 1, f.kind), f.name);
    f.each('onDeath', this, f); this.hooks.run('kill', { foe: f, over, source: ctx?.source, element: ctx?.element }); this.retarget(); this.sweep();
  }
  status(x, id, n) {
    const f = this.find(x); if (!f || !n || f.untouchable) return 0; const s = STATUS[id], was = f.status[id] || 0; if (n > 0) { if (f.status.immune) return 0; n = this.hooks.mod('modStatus', n, { id, foe: f }); for (const p of f.parts) if (p.status) n *= p.status; } f.status[id] = clamp(was + n, 0, s?.max ?? 999); if (f.status[id] !== was) this.emit('foeStatus', { uid: f.uid, status: id, n: f.status[id] }); if (id === 'frost' && n > 0) this.director.freeze(f); return f.status[id];
  }
  /** One of the game's own sabotages, aimed at you. Difficulty Up would tear out the claws, so it becomes the dungeon's own Overtime. */
  sabotage(id, { from = null, lane } = {}) { const s = this.session; if (s.over || s.done) return false; if (id === 'difficultyUp') { const f = from && !from.gone ? from : this.front(); if (f) { f.memo.retry = 'extra'; f.next = this.k; } return true; } if (id === 'whammyBomb' && !from) this.bomb = { foe: this.roomFoe, name: 'Whammy Bomb', dmg: 6 * this.scale.dmg, landed: 0, parried: 0, manual: true, done: true, o: {}, move: 'bomb' }; const ok = s.sabotage(id, { from: -2, lane }, this.t); if (id === 'whammyBomb' && !from) { if (ok !== true) this.bomb = null; else this.bomb.boomAt = s.fx.on.whammyBomb?.until ?? 0; } return ok; }
  tune(partial, until) { const e = { partial, off: false }; this.tunes.push(e); this.retune(); const undo = () => { if (e.off) return; e.off = true; this.tunes.splice(this.tunes.indexOf(e), 1); this.retune(); }; if (Number.isFinite(until)) this.at(this.grid.timeAt(until), undo); return undo; }
  retune() { const s = this.session, base = this.tuning0 ||= { ...s.tuning }, out = { ...base }; for (const { partial } of this.tunes) for (const k in partial) { if (!(k in TUNING) || typeof partial[k] !== 'number') continue; out[k] = TUNING[k] === 1 ? (out[k] ?? 1) * partial[k] : (out[k] || 0) + partial[k]; } Object.assign(s.tuning, out); s.state.multCap = SCORE.cap + s.tuning.multCap; s.retune(Math.max(s.now, this.t)); }
  autoplay(t) { const s = this.session; for (let i = 0; i < this.autos.length; i++) if (this.beat >= this.autos[i].until) this.autos.splice(i--, 1); let mask = 0; for (const a of this.autos) mask |= a.lanes; for (let g = 0; g < 4 && mask; g++) { const n = s.peek(); if (!n || n.gem || n.t > t || !n.mask || n.mask & ~mask || n.kind === KIND.ROLL) return; s.judge.hit(n, t, 0, 'lightning'); if (n.state === PENDING) return; } }

  // ---- the end ----
  complete() {
    if (this.over) return; this.stash.end(); const boss = this.rooms.find(r => r.boss)?.boss, cleared = !boss || this.bossDown; this.over = true; const s = this.state; s.over = true; s.cleared = cleared; this.cleared = cleared; if (boss && !cleared) this.say(`${foeDef(boss.id)?.name || 'The boss'} is still standing`); this.close(); this.emit('cleared', { cleared, cover: s.cover, kills: this.kills.length, clean: this.cleanRooms.length });
  }
  close() { this.ended = true; for (const a of this.acts) if (!a.done) this.wipe(a); this.acts.length = 0; this.later.length = 0; this.jobs.length = 0; for (const f of this.foes) { f.intent = null; f.act = null; } const res = this.result(); this.over = false; this.hooks.run('raidEnd', { result: res, cleared: res.cleared }); this.over = true; this.res = this.result(); }
  /** @returns {{cleared, busted, walked, coverLeft, coverMax, kills, drops, swag, clean, damageDealt, damageTaken, deals, boss, ghost}} see index.js */
  result() {
    const s = this.state, k = this.session.state, seen = k.hits + k.misses, boss = this.rooms.find(r => r.boss)?.boss;
    return { cleared: !!this.cleared && !this.busted, busted: this.busted, walked: !this.busted && !this.over, coverLeft: s.cover, coverMax: s.coverMax, alarm: s.alarm, kills: this.kills.slice(), drops: this.stash.taken.slice(), swag: Math.floor(this.purse + 1e-6) - Math.floor(this.purse0), purse: Math.floor(this.purse + 1e-6), clean: this.cleanRooms.slice(), rooms: this.roomLog.slice(), damageDealt: Math.round(this.dealt), damageTaken: this.taken.slice(), deals: this.signed.slice(), spentDeals: this.spentDeals.slice(), boss: boss ? { id: boss.id, down: this.bossDown, rounds: { ...this.rounds } } : null, killer: this.busted ? this.taken[this.taken.length - 1] || null : null,
      ghost: { accuracy: seen ? r1(k.hits / seen * 100) : 100, perfect: seen ? r1(k.perfects / seen * 100) : 0, dps: Math.round(this.dealt / Math.max(10, this.t - this.grid.timeAt(this.firstBeat))), rooms: this.roomLog.map(r => [r.type, r.accuracy, r.perfect]), runes: [...(this.build.runes || [])], difficulty: this.difficulty, songId: this.chart.songId } };
  }
  /** Call after session.finish(). Before the last note has been judged this is walking out: neither cleared nor busted. */
  finish() { if (this.res) return this.res; if (this.session.done && this.began) { while (!this.over && this.k <= this.lastBeat) { this.t = Math.max(this.t, this.grid.timeAt(this.k)); this.onBeat(this.k++); } if (this.res) return this.res; } return this.result(); }

  /** Counters for the HUD at songTime. Simulates nothing. */
  present(songTime) {
    const s = this.state, g = this.grid, b = g.beatAt(songTime), room = this.room; s.combo = this.session.state.streak; s.mult = Math.round((1 + (this.session.state.combo - 1) * T.combo) * (this.session.villainy.active ? T.star : 1) * 100) / 100; if (room) { s.room.progress = clamp((b - room.beat) / (room.endBeat - room.beat)); s.room.duel = this.over ? null : this.round(this.score ||= {}); if (s.room.duel) s.room.duel.weak = this.sore(this.boss()); } for (const f of this.foes) if (f.intent?.beat) f.intent.inBeats = Math.max(0, f.intent.beat - b);
    const c = this.choices.open[0], doors = this.choices.open.find(x => x.kind === 'door'); s.next.doors = doors ? doors.options : null; s.next.inBeats = doors ? Math.max(0, doors.beat - b) : room ? Math.max(0, room.endBeat - b) : 0; if (doors) for (const o of doors.options) o.lane = this.choices.lane(doors, o.k); if (c) { const q = this.asked ||= { kind: '', options: null, t: 0, inBeats: 0 }; q.kind = c.kind; q.options = c.options; q.t = c.t; q.inBeats = Math.max(0, c.beat - b); s.choice = q; } else s.choice = null; s.bomb = this.bomb ? { name: this.bomb.name, dmg: r1(this.bomb.dmg) } : null; s.lastChance.ready = !this.spared && T.last.seconds > 0; s.lastChance.left = Math.max(0, this.mercy - songTime); s.activeLanes = this.autos.reduce((m, a) => m | a.lanes, 0);
  }
}
export { REWARDS, hash, bisect, defineFoe };
