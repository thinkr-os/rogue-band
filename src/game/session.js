import { Emitter } from '../core/events.js';
import { bisect, clamp } from '../core/math.js';
import { DIFFICULTIES, KIND, NS } from '../core/types.js';
import { STEP, LATE, HIT, RULES, ROCK, SCORE, FEVER, FLAIL, TUNING } from './constants.js';
import { TempoMap } from './tempo.js';
import { buildNotes, lowerBound, trimSustains } from './notes.js';
import { resolveModifiers } from './modifiers.js';
import { Judge } from './judge.js';
import { Score, Par, rollPoints, sustainTicks, laneShare, starsFor } from './scoring.js';
import { Rock } from './rock.js';
import { Villainy } from './villainy.js';
import { Fever } from './fever.js';
import { Loot } from './loot.js';
import { Effects } from './effects.js';
import { POWERS } from './powers.js';
import { GUARD_NOTE } from './guard.js';
import { buildResults } from './results.js';
import { drumPart, clampGrace } from './drums/index.js';

const NO_LOOT = ['practice', 'tutorial'], AUTOSTRUM_MULT = .6, MILESTONES = [25, 50, 100];
/** A new difficulty starts this many seconds ahead of the clock, and no closer than GAP to the last old note. REWRITES: effects that changed notes which are about to be replaced. */
const SEAM = .1, GAP = .07, REWRITES = ['laneSwap', 'rustyStrings', 'difficultyUp', 'brokenString', 'pileOn'];
/**
 * In a fight an attack arrives as a block note (guard.js). A singer has no neck to put one on: a shout spends a charge on one attack while it is announced or in the air, and
 * within `parry` seconds of the impact it sends the attack back. `hits` clean hits earn the next charge, a Perfect counts for `perfect` of them.
 */
export const GUARD = { max: 2, start: 1, hits: 65, perfect: 1.5, parry: .45 };
/**
 * One player playing one chart. Pure and deterministic: the same options and the same (event, songTime) sequence give
 * the same result at any frame rate. Time never runs backwards except through seek().
 *
 * `link` (set by Battle and Coop) intercepts what is shared between players: rock(s,delta,t), starGain(s,x,t),
 * starDeploy(s,t), sabotage(s,id,t), stolen(s,loot,t), fail(s,t). threat(s), for singers, says when the next attack on this player arrives (Infinity = none is coming).
 *
 * track 'drums' swaps in the parts of ./drums (`this.drums`, null on strings): hits arrive late, so that session's clock runs `grace` behind the music.
 */
export class GameSession {
  constructor({ chart, track = 'guitar', difficulty = 'medium', modifiers = [], loadout = [], seed = 1, player = 0, assist = {}, tuning = {}, mode = '', loot, lootPool = null, range = null, rate = 1, live = chart.source === 'live', lookahead = 0, tiltDeploys = true, whammySlam = true, keep = null, link = null }) {
    this.chart = chart; this.player = player; this.seed = seed; this.live = live; this.lookahead = lookahead; this.link = link; this.keep = keep;
    this.track = chart.tracks[track] ? track : 'guitar'; const drums = this.drums = this.track === 'drums' ? drumPart(this, { assist, tuning }) : null; this.grace = drums ? drums.grace : 0; this.carry = 0;
    this.difficulty = this.findDifficulty(difficulty); this.rules = (drums?.rules ?? RULES)[this.difficulty]; this.timing = drums?.timing ?? HIT; this.buildNotes = drums?.buildNotes ?? buildNotes;
    this.mods = (drums?.resolveModifiers ?? resolveModifiers)(modifiers); this.modRules = this.mods.rules; this.tuning = { ...TUNING, ...tuning };
    this.noFail = !!assist.noFail && !this.modRules.noNet; this.autoStrum = !!assist.autoStrum && !drums; this.loadout = loadout.filter(id => POWERS[id]);
    this.rate = (this.modRules.rate || 1) * rate; this.rangeFrom = range?.from ?? 0; this.rangeTo = range?.to ?? Infinity;
    this.tiltDeploys = tiltDeploys; this.whammySlam = whammySlam; loot ??= mode === 'battle' ? 'battle' : NO_LOOT.includes(mode) ? 'off' : 'solo';
    this.lootOpts = { pool: lootPool, kind: loot === 'battle' ? 'battle' : 'solo' }; this.lootOff = loot === 'off';
    this.modMult = Math.round(this.mods.mult * (this.autoStrum ? AUTOSTRUM_MULT : 1) * (drums?.mult ?? 1) * this.tuning.scoreMult * 100) / 100;
    this.bus = new Emitter(); this.queue = []; this.spare = [];
    this.notes = []; this.notesVersion = 0;
    this.state = { time: 0, score: 0, streak: 0, bestStreak: 0, mult: 1, combo: 1, multCap: SCORE.cap + this.tuning.multCap, starMeter: 0, starActive: false, starReady: false, rock: .5, zone: 'yellow', stars: 0, starProgress: 0,
      hits: 0, misses: 0, perfects: 0, greats: 0, goods: 0, autos: 0, overstrums: 0, ghosts: 0, noodles: 0, rollStrums: 0, strays: 0, accents: 0, percent: 100, total: 0, powers: [], active: [], flailing: false, failed: false, down: false, done: false, sustaining: false,
      fever: 0, feverMult: 1, build: 0, mods: this.mods.ids, modMult: this.modMult,
      view: { hidden: false, fadeIn: false, flip: false, ...this.mods.view, blackout: 0, quake: 0, swap: 0, ringing: 0, fright: 0, leak: 0, fire: 0, fuse: 0, brokenLane: -1, brokenHp: 0, magnet: 0, clone: 0, lightning: 0, slow: 0 } };
    this.tempo = new TempoMap(chart.tempo); this.starBuf = [0, 0];
    this.fx = new (drums?.Effects ?? Effects)(this); this.score = new Score(); this.villainy = new (drums?.Villainy ?? Villainy)(this); this.fever = new Fever(this); this.rock = new Rock(this); this.judge = new (drums?.Judge ?? Judge)(this);
    this.load(this.rangeFrom);
  }

  // ---- public surface ----
  on(type, fn) { return this.bus.on(type, fn); }
  /** Events since the last call. The returned array is reused: read it before draining again. */
  drainEvents() { const q = this.queue; this.queue = this.spare; this.queue.length = 0; this.spare = q; return q; }
  get heldMask() { return this.judge.mask; }
  /** Index of the first note that is still to be judged. */
  get cursor() { return this.front; }

  /** Call once per frame. */
  update(songTime) {
    if (this.owner) { this.owner.update(songTime); return; }   // two players share one clock
    this.advance(songTime - LATE); this.present(songTime);
  }
  /** Refresh the public state for drawing at songTime without simulating. */
  present(songTime) {
    const st = this.state, t = st.time = songTime; for (const a of st.active) a.remaining = Math.max(0, Math.min(a.total, a.until - t));
    this.fx.view(st.view, t); this.sync();
  }
  /** Feed every InputEvent with the chart time it happened at. Routing by event.player is the caller's job. */
  input(ev, t) {
    const type = ev.type, j = this.judge;
    if (type === 'nav' || type === 'pause') return;
    if (this.drums) return j.receive(ev, t);   // waits until the clock gets there, never moves it
    this.owner?.advance(t); if (t > this.now) this.advance(t);
    if (this.over || this.done) { if (type === 'fret') j.mask = maskOf(ev, j.mask); return; }
    if (t >= this.now) { this.now = t; j.settle(t); if (this.over) { if (type === 'fret') j.mask = maskOf(ev, j.mask); return; } }
    if (type === 'fret') j.fret(t, maskOf(ev, j.mask), ev.lane, !!ev.down);
    else if (type === 'strum') j.strum(t);
    else if (type === 'whammy') this.onWhammy(ev.value, t);
    else if (type === 'star') this.villainy.deploy(t);
    else if (type === 'tilt') { const up = !!ev.active; if (up && !this.tilted && this.tiltDeploys) this.villainy.deploy(t); this.tilted = up; }
    else if (type === 'power') this.pressPower(ev.slot || 0, t);
    this.sync();
  }
  pressPower(slot, t) { return this.usePower(slot, t); }
  /** Singers: raise the guard against an attack that is on its way. Returns false when there is nothing to stop or no charge left. */
  defend(t = this.now) {
    const g = this.state.guard; if (!g || g.up || g.n < 1 || this.over || this.done || !((this.link?.threat?.(this) ?? Infinity) < Infinity)) return false;
    g.n--; g.up = true; this.guardT = t; this.emit('guardUp', { left: g.n }, t); return true;
  }
  /** Fights hand a singer a guard; everybody else has none (state.guard null) and plays block notes. */
  arms() { this.guarded = !!this.singer; this.newGuard(); }
  newGuard() { this.state.guard = this.guarded ? { n: GUARD.start, max: GUARD.max, fill: 0, up: false } : null; this.guardT = -9; }
  /** Clean playing earns the next charge. */
  earnGuard(acc, t) {
    const g = this.state.guard; if (!g || g.n >= g.max) return; g.fill += (acc === 'perfect' ? GUARD.perfect : 1) / (this.singer ? GUARD.hits / 12 : GUARD.hits); if (g.fill < 1) return;
    g.n++; g.fill = 0; this.emit('guardReady', { n: g.n }, t);
  }
  /** Fire a banked power. Returns false if the slot is empty or the power cannot be used right now (it stays banked). */
  usePower(slot = 0, t = this.now) {
    const st = this.state, id = st.powers[slot]?.id; if (!id || this.over || this.done) return false; const p = POWERS[id];
    const no = p.kind === 'battle' ? !!this.link?.sabotage && !this.link.sabotage(this, id, t, true) : !this.fx.can(id, t);
    if (no) { this.emit('powerDenied', { power: id, slot }, t); return false; }
    this.shiftPowers(slot); this.powersUsed.push(id); this.emit('powerOn', { power: id, slot, kind: p.kind, dur: p.duration }, t);
    if (p.kind === 'solo') this.fx.start(id, t); else if (this.link?.sabotage) this.link.sabotage(this, id, t, false); else { this.score.flat(300); this.syncScore(); }
    return true;
  }
  /** Bank a power (loot, thieves, bosses, cheats). With full pockets it melts into points and a little Villainy. */
  bank(id, t = this.now) {
    const pw = this.state.powers, slot = pw.indexOf(null); this.powersLooted.push(id); if (slot >= 0) { pw[slot] = { id }; this.emit('loot', { power: id, slot, melted: false }, t); return slot; }
    this.score.flat(500); this.syncScore(); this.villainy.gain(.08, t); this.emit('loot', { power: id, slot: -1, melted: true }, t); return -1;
  }
  /** Something nasty from the other side. `guard`: what became of its block note ('hit' or 'perfect'). Returns true, 'blocked', or 'parried' when it goes back. */
  sabotage(id, { from = -1, lane, guard = '' } = {}, t = this.now) {
    if (this.over || this.done || POWERS[id]?.kind !== 'battle') return false; const g = this.state.guard; if (guard === 'hit' || guard === 'perfect') { const parry = guard === 'perfect'; this.emit('sabotageBlocked', { id, by: 'guard', parry }, t); return parry ? 'parried' : 'blocked'; }
    if (g?.up) { g.up = false; const parry = t - this.guardT <= GUARD.parry; this.emit('sabotageBlocked', { id, by: 'guard', parry }, t); return parry ? 'parried' : 'blocked'; }
    if (this.tuning.proof) { this.emit('sabotageBlocked', { id, by: 'proof' }, t); return 'blocked'; }
    const shield = this.fx.on.ironStreak;
    if (shield && shield.charges >= 2) { shield.charges -= 2; this.emit('sabotageBlocked', { id, by: 'ironStreak' }, t); if (shield.charges <= 0) this.fx.stop('ironStreak', t, 'spent'); return 'blocked'; }
    this.sabotaged.push(id); const e = { id, from, dur: 0, lane: -1, counter: POWERS[id].counter }, ok = this.fx.start(id, t, { lane, from }), fx = this.fx.on[id];
    if (fx) { e.dur = fx.until - t; e.lane = fx.lane; } if (ok !== 'blocked') this.emit('sabotage', e, t); return ok;
  }
  /** Playback speed changed outside of a power (practice): keeps the hit windows the same length in real time. */
  setRate(rate) { this.rate = (this.modRules.rate || 1) * rate; this.retune(this.now); }
  /** Switch the kind of loot before the song starts (Battle does this for sessions made without `loot`). */
  arm(kind) { if (this.lootOff || this.lootOpts.pool || this.lootOpts.kind === kind) return; this.lootOpts = { ...this.lootOpts, kind }; this.reload(); }
  /** Drums: seconds a hit may take to reach us (camera delay plus detection, see graceFor). Longer is safer, shorter books misses sooner. */
  setGrace(sec) { if (this.drums) this.grace = clampGrace(sec); }
  reload() { this.seek(this.rangeFrom); }
  /** Drop all listeners. */
  clear() { this.bus.clear(); this.queue.length = this.spare.length = 0; }
  /** Practice loops: start over from t with a clean slate. */
  seek(t) { this.load(t); this.rival?.reset(); this.emit('seek', { to: t }, t); }
  /** Copy the meters into the public state. */
  sync() {
    const st = this.state, v = this.villainy;
    st.starMeter = v.meter; st.starActive = v.active; st.starReady = v.ready; st.zone = this.rock.zone; st.sustaining = this.judge.holds.length > 0; st.flailing = this.flailing(this.now);
    const seen = st.hits + st.misses; st.percent = seen ? st.hits / seen * 100 : 100;
  }
  finish() {
    this.owner?.flush(); const last = this.notes[this.notes.length - 1];
    if (!this.over && !this.done && (!last || last.t - this.now < 1 + this.grace)) this.advance(Math.max(this.now, (last?.holdEnd ?? 0)) + 1 + this.grace);
    this.sync(); const r = buildResults(this); return this.drums ? this.drums.finish(r) : r;
  }

  // ---- building ----
  findDifficulty(d) {
    const tr = this.chart.tracks[this.track], i = DIFFICULTIES.indexOf(d); if (tr[d]) return d;
    for (let k = 1; k < 5; k++) { if (tr[DIFFICULTIES[i - k]]) return DIFFICULTIES[i - k]; if (tr[DIFFICULTIES[i + k]]) return DIFFICULTIES[i + k]; } throw new Error('chart has no notes');
  }
  /** Chart notes of a difficulty after this session's contracts, range and turn filter. */
  rawNotes(difficulty, from = 0) {
    let raw = this.chart.tracks[this.track][difficulty] || []; if (from) raw = raw.slice(from);
    if (this.rangeFrom > 0 || this.rangeTo < Infinity) raw = raw.filter(n => n.t >= this.rangeFrom && n.t < this.rangeTo);
    const ctx = { seed: this.seed, sections: this.chart.sections, difficulty };
    for (const f of this.mods.transforms) raw = f(raw, ctx);
    return this.keep ? raw.filter(this.keep) : raw;
  }
  load(at) {
    const c = this.chart, st = this.state;
    this.sections = c.sections?.length ? c.sections : [{ t: 0, end: c.duration || 1e9, name: 'The Song', kind: 'verse', energy: .6 }];
    this.over = this.done = this.tilted = false; this.failedAt = -1; this.beat = NaN; this.loadedAt = at; this.shields = this.tuning.shields; this.saves = 0; this.wouldFail = false; this.heat = 0; this.heatT = at - 9; this.flail = false; this.carry = this.slips = 0;
    this.whammyV = 0; this.whammyUpT = -9; this.slamReady = this.pumpReady = true; this.lastHoldT = -9;
    this.powersUsed = []; this.powersLooted = []; this.gambles = { won: 0, lost: 0 }; this.sabotaged = []; this.sectionPoints = []; this.offsets = []; this.line = { hop: Math.max(.5, (c.duration || 180) / 160), rock: [], score: [], streak: [] }; this.sampleT = -1e9;
    Object.assign(st, { score: 0, streak: 0, bestStreak: 0, mult: 1, combo: 1, hits: 0, misses: 0, perfects: 0, greats: 0, goods: 0, autos: 0, overstrums: 0, ghosts: 0, noodles: 0, rollStrums: 0, strays: 0, accents: 0, total: 0, stars: 0, starProgress: 0, failed: false, down: false, done: false, fever: 0, feverMult: 1, build: 0 });
    st.powers = Array.from({ length: this.tuning.slots }, (_, i) => this.loadout[i] ? { id: this.loadout[i] } : null);
    this.newGuard(); this.guards = 0; this.lastGuardT = -9; this.lastGuard = -1; this.fx.reset(); this.score.reset(); this.judge.reset({ keepMask: true }); this.villainy.phrases.length = 0; this.villainy.reset(); this.rock.reset(); st.rock = this.rock.v;
    this.levels = [{ d: this.difficulty, at: 0 }]; this.seam = false;
    this.fever.windows.length = 0; this.fever.cue = 0; this.fever.reset(); this.par = new Par(this.rules.parRate); this.parJudged = 0;
    this.notes.length = 0; this.rawCount = this.phraseCount = this.strikes = this.active = 0; this.lastNoteT = -9; this.notesVersion++;
    this.lootRuns = this.lootOff ? null : new (this.drums?.Loot ?? Loot)(this, this.lootOpts);
    this.append(); this.front = lowerBound(this.notes, at - .001); this.startIndex = this.front;
    if (at > this.rangeFrom) { this.par = new Par(this.rules.parRate); for (let i = this.front; i < this.notes.length; i++) if (!this.notes[i].leader) this.par.add(this.notes[i]); for (const p of this.villainy.phrases) if (p) p.left = 0; for (let i = this.front; i < this.notes.length; i++) { const n = this.notes[i]; if (n.ph >= 0 && !n.leader) this.villainy.phrases[n.ph].left++; } }
    this.count(); this.retune(at); this.now = at - 5; this.tickI = Math.floor(this.now / STEP); this.syncScore(); this.sync();
  }
  /** Live mode: call after the chart grew. Notes already on the highway are never touched. */
  extend() { const n = this.notes.length; this.append(); this.count(); this.done = false; if (this.notes.length > n) this.emit('notesChanged', { from: this.notes[n].t, to: this.notes[this.notes.length - 1].holdEnd, appended: true }, this.now); }
  appendNotes() { this.extend(); }
  append() {
    const c = this.chart, src = c.tracks[this.track][this.difficulty], fresh = this.buildNotes(this.seam ? this.rawNotes(this.difficulty, this.rawCount).filter(n => n.t > this.lastNoteT + GAP) : this.rawNotes(this.difficulty, this.rawCount)); this.rawCount = src.length; if (fresh.length) this.seam = false;
    const cues = this.fever.cue, late = (c.phrases || []).length > this.phraseCount; this.phraseCount = (c.phrases || []).length;
    this.tempo.refresh(); this.sections = c.sections?.length ? c.sections : this.sections; this.fever.addCues(c.cues || [], this.tempo, this.sections);
    if (late || this.fever.cue > cues) for (let i = this.front || 0; i < this.notes.length; i++) { const n = this.notes[i]; if (n.state === NS.PENDING) { this.fever.tag(n); if (n.ph < 0) this.tagPhrase(n); } }
    const i0 = this.notes.length; for (const n of fresh) { this.annotate(n); this.notes.push(n); if (!n.leader) { this.strikes++; this.active += clamp(n.t - this.lastNoteT, .02, 2); this.lastNoteT = n.t; } }
    this.remeasure(i0, this.notes.length); for (const n of fresh) if (!n.leader) this.par.add(n);
    this.rock.setDensity(this.strikes > 8 ? this.strikes / this.active : 2);
    const last = this.notes[this.notes.length - 1]; if (this.lootRuns && last) this.live ? this.lootRuns.placeAhead(this.now ?? 0) : this.lootRuns.place(last.t);
  }
  annotate(n) {
    n.beat = this.tempo.beatAt(n.t); n.section = Math.max(0, bisect(this.sections, n.t + .01, s => s.t)); if (n.guard) return;
    this.tagPhrase(n); this.fever.tag(n);
  }
  tagPhrase(n) {
    if (n.guard) return;
    const ph = this.chart.phrases || [], i = bisect(ph, n.t + .005, p => p.t);
    if (i >= 0 && n.t < ph[i].end && !this.modRules.noVillainy) { n.ph = n.phrase = i; this.villainy.addPhrase(i); if (!n.leader) { const p = this.villainy.phrases[i]; p.left++; p.total++; } }
  }
  remeasure(a, b) { for (let i = a; i < b; i++) { const n = this.notes[i]; n.ticks = n.dur > 0 && n.kind !== KIND.ROLL ? sustainTicks(this.tempo.beatAt(n.holdEnd) - n.beat) : 0; } }
  count() { if (this.live) { this.state.total = this.strikes; return; } let k = 0; for (let i = this.startIndex ?? 0; i < this.notes.length; i++) if (!this.notes[i].leader && !this.notes[i].guard) k++; this.state.total = k; }
  /** Swap the notes in [a,b) for others while the song runs (Difficulty Up). */
  replaceNotes(a, b, fresh, t) {
    const notes = this.notes, i0 = Math.max(this.front, lowerBound(notes, a)), i1 = Math.max(i0, lowerBound(notes, b));
    const kept = notes.slice(i0, i1).filter(n => n.guard || (n.leader || n).state !== NS.PENDING), floor = i0 ? notes[i0 - 1].t + .002 : -Infinity;   // Overload and Chain Lightning play notes ahead of time
    fresh = fresh.filter(n => n.t > floor && !kept.some(k => Math.abs(k.t - n.t) < (k.guard && !n.guard ? .16 : .03)));
    for (let i = i0; i < i1; i++) { const n = notes[i]; if (n.leader || n.guard || n.state !== NS.PENDING) continue; if (n.run >= 0) this.lootRuns.breakRun(n.run, t); if (n.ph >= 0) { const p = this.villainy.phrases[n.ph]; p.left--; p.total--; } }
    for (const n of fresh) { this.annotate(n); const p = this.villainy.phrases[n.ph]; if (p && (p.broken || p.done)) n.phrase = -1; }
    const next = kept.length ? [...kept, ...fresh].sort((x, y) => x.t - y.t) : fresh; notes.splice(i0, i1 - i0, ...next); const j = i0 + next.length; trimSustains(notes, Math.max(0, i0 - 12), j); this.remeasure(Math.max(0, i0 - 12), j); this.count(); this.changed(a, b, t);
  }
  /** More notes on top of what is there (Pile On behind a kit), and taking them off again. */
  addNotes(fresh, t) {
    if (!fresh.length) return; for (const n of fresh) { this.annotate(n); const p = this.villainy.phrases[n.ph]; if (p && (p.broken || p.done)) n.phrase = -1; this.notes.push(n); }
    this.notes.sort((a, b) => a.t - b.t); this.count(); this.changed(fresh[0].t, fresh[fresh.length - 1].t, t);
  }
  dropNotes(gone, t) {
    if (!gone.length) return; const set = new Set(gone); let k = 0; for (const n of this.notes) if (!set.has(n)) this.notes[k++] = n; this.notes.length = k;
    for (const n of gone) { const p = this.villainy.phrases[n.ph]; if (!p) continue; p.left--; p.total--; if (p.left <= 0 && p.total > 0 && !p.broken && !p.done) this.villainy.finish(n.ph, t); } this.count(); this.changed(gone[0].t, gone[gone.length - 1].t, t);
  }
  /**
   * Another difficulty from here on, while the song runs. What was played stays as it was, and so do score, streak, meters and powers; everything still ahead is
   * written anew. Hidden loot moves to the new notes. A live chart changes with its next notes. Returns the difficulty it is now.
   */
  setDifficulty(want) {
    const d = this.findDifficulty(want), was = this.difficulty; if (d === was || this.over || this.done) return was; const t = this.now, fx = this.fx, notes = this.notes;
    for (const id of REWRITES) if (fx.on[id]) fx.stop(id, t, 'time');
    const seen = this.state.hits + this.state.misses, L = this.levels; if (L.at(-1).at === seen) L.pop(); if (L.at(-1)?.d !== d) L.push({ d, at: seen });
    this.relevel(d); const raw = this.chart.tracks[this.track][d]; this.rawCount = raw.length;
    if (this.live) this.seam = true;
    else {
      let a = Math.max(t + this.grace + SEAM, this.rangeFrom); const at = notes[lowerBound(notes, a)]; if (at?.leader && at.leader.t < a) a = at.t + .003;   // never between the notes of one chord
      const before = notes[Math.max(this.front, lowerBound(notes, a)) - 1], fresh = this.buildNotes(this.rawNotes(d).filter(n => n.t >= a && !(before && n.t < before.t + GAP))), end = Math.max(notes.at(-1)?.t ?? a, fresh.at(-1)?.t ?? a) + 1;
      this.lootRuns?.lift(a); for (const h of this.judge.holds) this.letGo(h, fresh); this.replaceNotes(a, end, fresh, t);
      this.villainy.phrases.forEach((p, i) => { if (p?.total > 0 && p.left <= 0) this.villainy.finish(i, t); }); const last = notes.at(-1); if (last) this.lootRuns?.place(last.t);
    }
    this.repar(); if (fx.on.magnet) fx.on_magnet?.(fx.on.magnet, t); this.rival?.reset(); this.retune(t); this.syncScore(); this.sync(); this.emit('difficulty', { from: was, to: d }, t); return d;
  }
  relevel(d) { this.difficulty = d; this.rules = (this.drums?.rules ?? RULES)[d]; }
  /** The difficulties something was really played on, in order. */
  get played() { const L = this.levels, seen = this.state.hits + this.state.misses, l = L.filter((x, i) => (L[i + 1]?.at ?? seen) > x.at); return [...new Set((l.length ? l : L.slice(-1)).map(x => x.d))]; }
  /** What the song counts as: the easiest of them. */
  get countsAs() { return this.played.reduce((a, b) => DIFFICULTIES.indexOf(b) < DIFFICULTIES.indexOf(a) ? b : a); }
  /** A held note ends before the first new note that needs its finger. */
  letGo(h, fresh) {
    const o = fresh.find(n => n.t > h.t + .002 && (!n.lanes || n.lanes & h.lanes || n.kind === KIND.ROLL)); if (!o || o.t >= h.holdEnd + .03) return;
    h.setDur(Math.max(.03, o.t - Math.min(.06, (o.t - h.t) * .3) - h.t)); h.ticks = Math.max(h.paid, sustainTicks(this.tempo.beatAt(h.holdEnd) - h.beat));
  }
  /** Yardstick and rock meter for notes that changed: what was judged keeps its worth, the rest is measured again. */
  repar() {
    const par = this.par = new Par(this.rules.parRate); let last = -9, n = 0, active = 0; this.strikes = this.active = 0;
    for (let i = 0; i < this.notes.length; i++) {
      const x = this.notes[i]; if (x.leader || x.guard) continue; const gap = clamp(x.t - last, .02, 2); last = x.t; this.strikes++; this.active += gap; if (i < this.startIndex) continue;
      if (x.state !== NS.PENDING) { par.total += x.par; par.streak++; } else { par.add(x); n++; active += gap; }
    }
    this.lastNoteT = last; this.rock.setDensity(n > 8 ? n / active : this.strikes > 8 ? this.strikes / this.active : 2);
  }
  /** Notes in [from,to] look different now; the highway should re-read them. */
  changed(from, to, t) { this.notesVersion++; this.emit('notesChanged', { from, to, appended: false }, t); }

  // ---- clock ----
  advance(T) { if (this.drums) { this.judge.wall = T; T -= this.grace; } for (let t; (t = this.tickI * STEP) < T; this.tickI++) this.step(t); }
  step(t) {
    this.now = t; const beat = this.tempo.beatAt(t), db = beat - this.beat || 0; this.beat = beat;
    if (this.over || this.done) { if (this.drums) this.judge.skip(t); if (this.state.down) this.passBy(t); else if (this.done) { this.villainy.tick(t, db, STEP); this.fever.tick(t); } return; }   // what still burns burns out
    const j = this.judge; j.settle(t); if (this.over) return;
    j.tick(t); this.villainy.tick(t, db, STEP); this.fever.tick(t); this.fx.tick(t, STEP); this.rock.tick(STEP, t);
    const g = this.state.guard; if (g?.up && t - this.guardT > .3 && !(this.link?.threat?.(this) < Infinity)) { g.up = false; g.n = Math.min(g.max, g.n + 1); }   // whatever it was, it is not coming: the charge comes back
    if (t >= this.sampleT) { this.sampleT = (this.sampleT < -1e8 ? t : this.sampleT) + this.line.hop; if (t >= this.loadedAt) { const l = this.line; l.rock.push(this.rock.v); l.score.push(this.state.score); l.streak.push(this.state.streak); } }
    if (!this.over && this.front >= this.notes.length && !this.live && !j.holds.length && !j.roll && !j.pending && this.notes.length) this.complete(t);
  }
  complete(t) {
    const st = this.state; this.done = st.done = true;
    for (const a of [...st.active]) this.fx.stop(a.id, t, 'time');
    if (st.hits && this.fullCombo) { this.syncScore(); this.emit('fc', { pure: !st.autos }, t); } this.emit('end', { score: st.score }, t);
  }
  /** Down in co-op: the song goes on without you. */
  passBy(t) { const st = this.state, notes = this.notes; for (; this.front < notes.length && notes[this.front].t + this.win < t; this.front++) { const n = notes[this.front]; if (n.state !== NS.PENDING) continue; n.state = NS.MISSED; if (!n.leader && !n.guard) { st.misses++; this.parJudged += n.par; if (n.ph >= 0) this.villainy.onMiss(n, t); } } }
  peek() { const notes = this.notes; for (; this.front < notes.length; this.front++) { const n = notes[this.front]; if (n.state === NS.PENDING && !n.leader) return n; } return null; }
  /** There is something to play about now. */
  busy(t) { const n = this.peek(); return (n !== null && n.t - t < 1.2) || this.judge.holds.length > 0; }

  // ---- derived values ----
  retune(t) {
    const w = this.modRules.window, base = w === 'perfect' ? this.timing.perfect : w === 'great' ? this.timing.great : this.rules.window * (this.modRules.windowScale || 1);
    this.win = base * this.rate * this.tuning.window * this.fx.windowScale(); this.refreshMult(t);
  }
  refreshMult(t) {
    const st = this.state, combo = Math.min(st.multCap, this.fx.comboCap(), 1 + Math.floor((st.streak + this.carry) / this.streakStep)), mult = combo * (this.villainy.active ? 2 : 1);
    st.combo = combo; if (mult === st.mult) return; const was = st.mult; st.mult = mult; this.emit('mult', { mult, combo, from: was, up: mult > was }, t);
  }
  get streakStep() { return Math.max(3, SCORE.step + this.tuning.streakStep); }
  get fullCombo() { const st = this.state; return st.misses === 0 && st.overstrums === 0 && !this.saves; }
  syncScore() {
    const st = this.state, b = this.starBuf; st.score = Math.round(this.score.raw * this.modMult);
    starsFor(this.score.raw, this.live ? Math.max(this.parJudged, 25000) : this.par.total, b); st.stars = b[0] === 5 && this.done && this.fullCombo ? 6 : b[0]; st.starProgress = b[1];
  }
  pay(pts, part, t, fever, power) {
    const v = this.score.add(pts, part, this.state.combo, this.villainy.active ? 2 : 1, fever, power); this.fx.onPaid(v); this.syncScore(); return v;
  }

  // ---- mashing ----
  /** A strum or fret that belongs to nothing. A few are clumsy, a flood is mashing. */
  stray(t, heat = 1) {
    this.flailing(t); this.heat = Math.min(FLAIL.cap, this.heatAt(t) + heat); this.heatT = Math.max(this.heatT, t); if (this.heat < FLAIL.at) return;
    if (!this.flail) { this.flail = true; this.emit('flail', {}, t); }
  }
  heatAt(t) { return Math.max(0, this.heat - Math.max(0, t - this.heatT) * FLAIL.cool / this.rate); }
  /** Once flailing, it takes a calm moment to be taken seriously again. */
  flailing(t) { if (this.flail && this.heatAt(t) < FLAIL.at / 2) this.flail = false; return this.flail; }

  // ---- reports from the judge ----
  onHit(n, t, off, how, auto) {
    const st = this.state, fx = this.fx, real = Math.abs(off), k = this.rate, drums = this.drums, flail = !auto && this.flailing(t);
    let acc = how === 'clone' ? 'good' : auto || how === 'assist' ? 'great' : this.grade(off); if (!auto) acc = fx.acc(acc);
    n.acc = acc; n.how = how; n.offsetMs = auto ? 0 : off / k * 1000; if (n.guard) return this.onGuard(n, t, acc, how, auto); if (n.mates) for (const m of n.mates) m.acc = acc;
    if ((how === 'strum' || how === 'tap' || how === 'hit') && real <= this.win) this.offsets.push(n.offsetMs);
    if (auto) { st.autos++; if (how === 'clone') this.saves++; } else st[acc === 'perfect' ? 'perfects' : acc === 'great' ? 'greats' : 'goods']++;
    st.hits++; this.parJudged += n.par;
    if (!auto || how === 'lightning') { const was = st.streak; st.streak += auto ? 1 : fx.streakStep(); if (st.streak > st.bestStreak) st.bestStreak = st.streak; this.refreshMult(t); this.milestone(was, st.streak, t); if (!flail) { this.rock.hit(acc, t, st.streak); if (!auto) this.earnGuard(acc, t); } }
    const fever = n.fever >= 0 ? this.fever.multOf(n.fever) : 1, pw = fx.pay(n, acc); let pts = this.pay(SCORE.note * n.count * (flail ? drums?.flailPay ?? FLAIL.pay : 1), 'notes', t, fever, pw);
    if (!auto && !flail && SCORE[acc]) pts += this.pay(Math.round(SCORE[acc] * n.count * this.tuning.precision), 'precision', t, fever, pw);
    if (drums && !flail) { const extra = drums.bonus(n); if (extra) pts += this.pay(Math.round(extra * this.tuning.precision), 'precision', t, fever, pw); }
    this.sectionPoints[n.section] = (this.sectionPoints[n.section] || 0) + pts; this.fever.onNote(n, true); if (this.fever.live) this.villainy.gain(FEVER.starPerHit, t);
    this.emit('hit', { note: n, acc, lanes: n.mask, offsetMs: n.offsetMs, how, auto: auto ? how : null, points: pts, streak: st.streak, ...(drums && drums.extra(n)) }, t);
    this.villainy.onHit(n, t); this.lootRuns?.onHit(n, t); fx.onHit(n, t, acc);
  }
  /** A block note was played. It pays, and that is all it does to the books: the fight decides what became of the attack. */
  onGuard(n, t, acc, how, auto) {
    if (!auto && acc !== 'perfect' && Math.abs(n.offsetMs) / 1000 <= this.timing.perfect * this.tuning.guardWindow) n.acc = acc = 'perfect'; if (!auto) this.rock.hit(acc, t, this.state.streak);
    const pts = this.pay(SCORE.note * GUARD_NOTE.pay * n.count, 'notes', t, 1, 1); this.emit('hit', { note: n, acc, lanes: n.mask, offsetMs: n.offsetMs, how, auto: auto ? how : null, points: pts, streak: this.state.streak, guard: true, ...(this.drums && this.drums.extra(n)) }, t);
  }
  grade(off) { const real = Math.abs(off), k = this.rate; return real <= this.timing.perfect * k + 1e-9 ? 'perfect' : real <= this.timing.great * k + 1e-9 ? 'great' : 'good'; }
  /** Somebody strummed a note they had already tapped: the better timing of the two counts. */
  onStrumAlong(n, off, t) {
    const st = this.state, k = this.rate, real = Math.abs(off), acc = this.fx.acc(real <= HIT.perfect * k ? 'perfect' : real <= HIT.great * k ? 'great' : 'good'), old = n.acc; if (SCORE[acc] <= SCORE[old] || this.flailing(t)) return;
    st[old + 's']--; st[acc + 's']++; n.acc = acc; n.offsetMs = off / k * 1000; if (this.offsets.length && n.how === 'tap') this.offsets.pop(); this.offsets.push(n.offsetMs);
    const pts = this.pay(Math.round((SCORE[acc] - SCORE[old]) * n.count * this.tuning.precision), 'precision', t, n.fever >= 0 ? this.fever.multOf(n.fever) : 1, this.fx.pay(n, acc)); this.emit('regrade', { note: n, acc, offsetMs: n.offsetMs, points: pts }, t);
  }
  milestone(a, b, t) { for (const m of MILESTONES) if (a < m && b >= m) this.emit('streak', { n: m }, t); if (b >= 200 && Math.floor(b / 100) > Math.floor(a / 100)) this.emit('streak', { n: Math.floor(b / 100) * 100 }, t); }
  /** Returns true when a shield kept the streak alive. */
  onMiss(n, t) {
    if (n.guard) { this.emit('guardMissed', { id: n.guard.id, note: n }, t); return true; }
    const st = this.state; st.misses++; this.parJudged += n.par;
    const shield = this.fx.shield(t); this.villainy.onMiss(n, t); this.lootRuns?.onMiss(n, t); this.fever.onNote(n, false); this.fx.onMiss(n, t);
    this.emit('miss', { note: n, lanes: n.mask, shielded: shield }, t);
    if (!shield) { this.breakStreak(t); this.rock.loss(1, t); this.fx.onMistake(t); if (this.modRules.noNet && this.tuning.rockLoss && ++this.slips >= (this.modRules.slips || 1)) this.goDown(t); } return shield;
  }
  breakStreak(t) { const st = this.state, n = st.streak; if (this.drums) this.carry = this.drums.carry(n, this.carry, this.streakStep, st.multCap); st.streak = 0; this.refreshMult(t); if (n >= 10) this.emit('streakLost', { n }, t); }
  /** Returns true when it counted (held notes are dropped). */
  onOverstrum(t) {
    const st = this.state; st.overstrums++; this.stray(t); if (this.fx.shield(t)) return false;
    this.emit('overstrum', {}, t); this.breakStreak(t); this.rock.loss(ROCK.overstrum * (this.modRules.overstrum || 1) * this.tuning.overstrumLoss, t); this.fx.onMistake(t); return true;
  }
  /** Strumming where there is nothing to play is just showing off. */
  onNoodle(t) { this.state.noodles++; this.emit('noodle', {}, t); }
  onHoldStart(h, t) { this.emit('sustainStart', { note: h }, t); }
  onHold(h, t) { this.payHold(h, h.heldTo === t ? this.beat : this.tempo.beatAt(h.heldTo), t); }
  payHold(h, beat, t) {
    const due = Math.min(h.ticks, Math.floor((beat - h.beat) * SCORE.ticksPerBeat + 1e-6)), k = due - h.paid; if (k <= 0) return; h.paid = due;
    this.pay(Math.round(k * SCORE.tick * laneShare(h) * this.tuning.sustain), 'sustains', t, this.fever.live ? this.fever.multOf(this.fever.i) : 1, (this.fx.on.doubleOrNothing ? 2 : 1) * (h.auto === 'clone' ? .5 : 1));
  }
  onHoldEnd(h, complete, t) { this.payHold(h, complete ? h.beat + h.ticks : this.tempo.beatAt(h.heldTo), t); this.lastHoldT = t; this.emit('sustainEnd', { note: h, complete, roll: false }, t); }
  onRoll(r, t) {
    const st = this.state; st.rollStrums++; const v = this.pay(Math.round(rollPoints(r.strums, r.dur) * this.tuning.roll), 'rolls', t, r.fever >= 0 ? this.fever.multOf(r.fever) : 1, this.fx.on.doubleOrNothing ? 2 : 1);
    this.rock.move(this.rock.perHit * .12, t); this.emit('rollTick', { note: r, n: r.strums, points: v, rate: r.strums / Math.max(.1, t - r.hitT + .1) }, t);
  }
  onRollEnd(r, t) { this.emit('sustainEnd', { note: r, complete: true, roll: true, strums: r.strums }, t); }

  // ---- whammy ----
  onWhammy(v, t) {
    const was = this.whammyV; this.whammyV = v; this.villainy.whammy(v, t);
    if (v <= .3) { this.slamReady = this.pumpReady = true; return; }
    if (was <= .3) this.whammyUpT = t;   // a resting bar sends nothing, so the dive starts with its first event
    if (v >= .7 && this.pumpReady) { this.pumpReady = false; this.fx.onPump(t); }
    if (v < .85 || !this.slamReady) return; this.slamReady = false; const dive = t - this.whammyUpT <= .12;
    const busy = this.judge.holds.length > 0 || t - this.lastHoldT < .3 || this.fx.on.whammyBomb;
    if (this.whammySlam && !busy && dive) this.usePower(0, t);
  }

  // ---- life and death ----
  goDown(t) {
    if (this.over) return; const st = this.state;
    if (this.noFail || this.immortal) { this.wouldFail = true; return; }
    this.failedAt = t; if (this.link?.fail) { this.over = true; this.judge.reset({ keepMask: true }); st.down = true; this.link.fail(this, t); return; }
    this.over = st.failed = true; st.streak = 0; this.emit('fail', { at: t }, t);
  }
  revive(rock, t = this.now) { if (!this.state.down) return; this.over = this.state.down = false; this.failedAt = -1; this.state.streak = 0; this.refreshMult(t); this.rock.set(rock, t); this.emit('revived', { rock }, t); }
  shiftPowers(slot) { const p = this.state.powers; p.splice(slot, 1); p.push(null); }

  emit(type, e, t) { e.type = type; e.t = t; e.player = this.player; if (this.queue.length > 8192) this.queue.length = 0; this.queue.push(e); this.bus.emit(type, e); }
}
const maskOf = (ev, m) => (typeof ev.mask === 'number' ? ev.mask & 31 : ev.down ? m | 1 << ev.lane : m & ~(1 << ev.lane));
