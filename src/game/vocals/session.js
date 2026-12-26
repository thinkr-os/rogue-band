import { clamp } from '../../core/math.js';
import { DIFFICULTIES, NS } from '../../core/types.js';
import { FEVER, SCORE, STAR, STEP } from '../constants.js';
import { GameSession } from '../session.js';
import { fold, buildLines, openWindows, singable } from './lines.js';
import { VoiceJudge } from './judge.js';
import { LinePar, LineRock, VocalEffects, VocalScore, canSuffer, resolveVocalModifiers } from './parts.js';
import { vocalResults } from './results.js';
import { FREESTYLE, VERDICT, VOCAL_RULES, VOCAL_SCORE, VOICE_GRACE, VOICE_GRACE_MAX } from './tuning.js';

/**
 * One singer and one song. Everything a GameSession has (state, events, Villainy, contracts, meters, results), only that a "note" is a whole line:
 * `notes` are Lines, `hits` and `streak` count lines, `percent` is how much of the singing was right.
 *
 *   new VocalSession({ chart, difficulty, modifiers, seed, player, assist: { noFail, shout: true }, tuning, voice: 'any'|0|1|2, key: semitones })
 *   session.frame(voiceFrame, songTime)   for every frame of the microphone. songTime = chart time at which it was SUNG, i.e. of voiceFrame.t
 *   session.shout(songTime)               for the ear's 'shout' event
 *   session.input(ev, songTime)           {type:'star'} fires Villainy; 'tilt' works too
 *   session.update(songTime)              once per screen frame
 *
 * More than GameSession: state.voice (live pointer: on, raw, pitch = nearest octave to the tune, cents, good 0..1 = counts, fine 0..1 = how close (1 spot on), level, tone, spoken), state.line {index, t, end,
 * fill 0..1, pass, spoken, star}, state.freestyle {on, kind, fill, t, end}, state.canShout, state.drone; `lines` (= notes), `windows` (freestyle and ad-lib, fixed).
 * More events: lineStart{line} verdict{line, verdict:'perfect'|'great'|'good'|'close'|'miss', pct, points, voice} shout{fired} freestyle{on, kind, fill, points} drone{on}.
 */
export class VocalSession extends GameSession {
  constructor(o) {
    const { chart, voice = 'any', key = 0, assist = {}, tuning = {}, loot, loadout, track, ...rest } = o; if (!singable(chart)) throw new Error('Nobody sings in this song');
    const raw = [{ t: 0, dur: 1, lanes: 0, kind: 0 }], base = { ...chart, tracks: { ...chart.tracks, vocals: Object.fromEntries(DIFFICULTIES.map(d => [d, raw])) } };
    super({ ...rest, chart: base, track: 'vocals', assist: { ...assist, autoStrum: false }, tuning, loot: 'off', loadout: [] });   // builds the machine; load() waits for the singer's parts below
    this.singer = true; this.voicePart = voice; this.key = key; this.shouts = assist.shout !== false; this.rules = VOCAL_RULES[this.difficulty]; this.grace = clamp(tuning.grace ?? VOICE_GRACE, 0, VOICE_GRACE_MAX);
    this.mods = resolveVocalModifiers(o.modifiers || []); this.modRules = this.mods.rules; this.noFail = !!assist.noFail && !this.modRules.noNet; this.rate = (this.modRules.rate || 1) * (o.rate ?? 1);
    this.modMult = Math.round(this.mods.mult * this.tuning.scoreMult * 100) / 100; this.tuning.streakStep = -9;   // the HUD reads the step of the multiplier from here
    this.free = null; this.voice = { t: 0, on: false, raw: 0, pitch: 0, cents: 0, good: 0, fine: 0, level: 0, tone: null, spoken: false, attack: -9, way: 0 };
    const st = this.state; st.mods = this.mods.ids; st.modMult = this.modMult; Object.assign(st.view, this.mods.view); st.voice = this.voice; st.line = { index: -1, t: 0, end: 0, fill: 0, pass: this.rules.pass, spoken: false, star: false, text: '' }; st.freestyle = { on: false, kind: '', fill: 0, t: 0, end: 0 }; st.canShout = false; st.drone = false; st.closes = 0;
    this.fx = new VocalEffects(this); this.score = new VocalScore(); this.rock = new LineRock(this); this.judge = new VoiceJudge(this); this.load(this.rangeFrom);
  }
  get lines() { return this.notes; }
  // load() makes a Par for guitars; the setter keeps the singer's own in place.
  get par() { return this.linePar; } set par(_) { this.linePar = new LinePar(); }
  get streakStep() { return VOCAL_SCORE.streakStep; }

  // ---- input ----
  frame(f, t) { this.judge.receive(f, t); }
  input(ev, t) { if (ev.type !== 'nav' && ev.type !== 'pause') this.judge.act(ev, t); }
  /** The ear heard a shout (its event 'shout'). Fires Villainy if this is a gap. */
  shout(t) { this.judge.act({ type: 'shout' }, t); }
  /** Longest delay of a voice frame that still counts in full, seconds. */
  setGrace(sec) { this.grace = clamp(sec, 0, VOICE_GRACE_MAX); }
  /** The words and the tune are the same on every difficulty, only the ear gets stricter. */
  setDifficulty(want) {
    const was = this.difficulty; if (!VOCAL_RULES[want] || want === was || this.over || this.done) return was; const seen = this.state.hits + this.state.misses, L = this.levels; if (L.at(-1).at === seen) L.pop(); if (L.at(-1)?.d !== want) L.push({ d: want, at: seen });
    this.difficulty = want; this.rules = VOCAL_RULES[want]; this.rock.setDensity(); this.retune(this.now); this.syncScore(); this.sync(); this.emit('difficulty', { from: was, to: want }, this.now); return want;
  }
  /** Move the tune to where the singer is comfortable. Octaves are free anyway, so this follows the pitch shift of the music. */
  setKey(semitones) { if (semitones === this.key) return; this.key = semitones; this.reload(); }

  // ---- building ----
  load(at) { if (!this.singer) return; this.closing = false; this.lastShout = -9; this.freePaid = { freestyle: 0, adlib: 0, count: 0 }; this.free = null; this.windowI = 0; this.harmonies = 0; this.shoutsFired = 0; this.droneT = 0; this.pctSum = this.pctOf = 0; super.load(at); this.windows = openWindows(this.chart, this.notes, this.tempo).filter(w => w.t >= Math.max(at, this.rangeFrom) && w.t < this.rangeTo); const st = this.state; st.closes = 0; st.drone = false; st.freestyle.on = false; st.freestyle.fill = 0; }
  rawNotes(difficulty, from = 0) { if (from) return []; let L = buildLines(this.chart, { voice: this.voicePart }); if (this.key) for (const l of L) for (const w of new Set(l.ways.flatMap(w => w.tones))) w.midi += this.key; if (this.rangeFrom > 0 || this.rangeTo < Infinity) L = L.filter(n => n.t >= this.rangeFrom && n.t < this.rangeTo); return this.keep ? L.filter(this.keep) : L; }
  tagPhrase(l) { if (!l.star || this.modRules.noVillainy || l.ph >= 0) return; const i = this.villainy.phrases.length; l.ph = l.phrase = i; this.villainy.phrases.push({ left: 1, total: 1, broken: false, done: false }); }
  buildNotes = (raw) => raw;
  remeasure() { }
  extend() { }

  // ---- clock ----
  advance(T) { this.judge.wall = T; super.advance(T - this.grace); }
  step(t) { if (this.over || this.done) this.judge.skip(t); super.step(t); this.openTick(t); if (this.judge.drone && !this.done && !this.over) this.droneT += STEP; }
  /** Gold is for singing it, not for getting through it. */
  syncScore() { super.syncScore(); const st = this.state; if (st.stars === 6 && this.pctSum / Math.max(1e-6, this.pctOf) * 100 < VOCAL_SCORE.gold) st.stars = 5; }
  /** The last words are sung, but the song may still offer a window to go wild in. */
  complete(t) { if (this.windowI < this.windows.length && !this.closing) return; super.complete(t); }
  passBy(t) { const notes = this.notes; for (; this.front < notes.length && notes[this.front].end + this.rules.tail < t; this.front++) { const l = notes[this.front]; if (l.state !== NS.PENDING) continue; l.state = NS.MISSED; l.verdict = 'miss'; this.state.misses++; this.pctOf += l.weight; this.parJudged += l.par; if (l.ph >= 0) this.villainy.onMiss(l, t); } }
  retune(t) {
    const w = this.modRules.window, k = (this.modRules.windowScale || 1) * this.tuning.window * this.fx.windowScale(), r = this.rules; this.tol = Math.min(3, r.tol * k); this.soft = r.soft * k; this.spot = Math.min(this.tol, r.fine * k); this.win = r.window * Math.min(1.4, k) * this.rate;
    this.pass = w === 'perfect' ? VERDICT.perfect : w === 'great' ? VERDICT.great : r.pass; this.refreshMult(t);
  }
  present(songTime) {
    super.present(songTime); const st = this.state, v = this.voice, N = this.notes, L = st.line; let l = N[Math.min(this.front, N.length - 1)]; if (l && songTime > l.end + .05) l = N[this.front + 1] || l; if (songTime - v.t > .12) { v.on = false; v.raw = v.pitch = v.good = v.fine = v.level = 0; v.tone = null; }
    if (l) { L.index = l.index; L.t = l.t; L.end = l.end; L.fill = l.fill; L.spoken = l.spoken; L.star = l.phrase >= 0; L.text = l.text; L.pass = this.pass; }
    st.canShout = this.shouts && !this.over && !this.done && (this.link ? this.link.canDeploy?.(this) ?? st.starReady : st.starReady) && this.judge.gapAt(songTime);
  }
  sync() { super.sync(); const st = this.state; st.sustaining = this.voice.good > .5; st.drone = st.flailing = this.judge.drone; st.percent = this.pctOf ? Math.min(100, this.pctSum / this.pctOf * 100) : 100; }

  // ---- reports from the judge ----
  onLineStart(l, t) { this.emit('lineStart', { line: l, index: l.index, star: l.phrase >= 0, spoken: l.spoken }, t); }
  /** A line that began while this singer was down or away and has nothing left to judge. */
  onSkipped(l, t) { l.state = NS.MISSED; l.verdict = 'skip'; this.state.total--; this.linePar.total -= l.par; if (l.ph >= 0) { const p = this.villainy.phrases[l.ph]; p.total = 0; p.broken = true; l.phrase = -1; } }
  onLine(l, pct, t, how = 'sing') {
    const fx = this.fx, star = l.ph >= 0; let v = pct >= VERDICT.perfect ? 'perfect' : pct >= VERDICT.great ? 'great' : 'good';
    if (pct < this.pass - 1e-9) { if (how === 'sing' && fx.catches(l, t)) { how = 'clone'; v = 'good'; } else v = pct >= this.pass * VERDICT.close && !this.judge.drone ? 'close' : 'miss'; }
    if (how === 'sing' && (v === 'great' || v === 'good')) v = fx.acc(v); l.verdict = v; l.fill = Math.max(l.fill, Math.min(1, pct)); this.pctOf += l.weight; this.pctSum += l.weight * Math.min(1, pct / VERDICT.perfect); this.parJudged += l.par;
    if (v === 'miss') this.lineMissed(l, t); else if (v === 'close') this.lineClose(l, t); else this.lineGood(l, v, t, how, pct); if (star && v === 'close') this.villainy.onMiss(l, t);
    this.emit('verdict', { line: l, index: l.index, verdict: v, pct, points: l.points, voice: l.ways[l.way].voice, star, spoken: l.spoken }, t);
  }
  lineGood(l, v, t, how, pct) {
    const st = this.state, auto = how !== 'sing', fx = this.fx; this.judge.book(l, true, t); l.acc = v; l.how = how; if (auto) { l.auto = how; st.autos++; if (how === 'clone') this.saves++; } else st[v + 's']++; st.hits++;
    if (!auto) { const was = st.streak; st.streak += fx.streakStep(); if (st.streak > st.bestStreak) st.bestStreak = st.streak; this.refreshMult(t); this.milestone(was, st.streak, t); this.rock.hit(v, t, st.streak, l.size); this.earnGuard(v, t); }
    const fever = l.fever >= 0 ? this.fever.multOf(l.fever) : 1, pw = fx.pay(l, v); let pts = this.pay(Math.round(SCORE.note * l.count * Math.min(1, pct / VERDICT.perfect)), 'notes', t, fever, pw); if (!auto && SCORE[v]) pts += this.pay(Math.round(SCORE[v] * l.count * this.tuning.precision), 'precision', t, fever, pw);
    l.points = pts; this.sectionPoints[l.section] = (this.sectionPoints[l.section] || 0) + pts; this.fever.onNote(l, true); if (this.fever.live) this.villainy.gain(FEVER.starPerHit * 4, t);
    this.emit('hit', { note: l, acc: v, lanes: 0, offsetMs: 0, how, auto: auto ? how : null, points: pts, streak: st.streak, pct }, t); this.villainy.onHit(l, t); fx.onHit(l, t, v);
  }
  /** Not good enough to count, too good to lose the streak over. Pays a little. */
  lineClose(l, t) {
    const st = this.state, fever = l.fever >= 0 ? this.fever.multOf(l.fever) : 1; this.judge.book(l, false, t); st.misses++; st.closes++; l.points = this.pay(Math.round(SCORE.note * l.count * l.pct * .6), 'notes', t, fever, this.fx.pay(l, 'good')); this.sectionPoints[l.section] = (this.sectionPoints[l.section] || 0) + l.points;
    this.fever.onNote(l, false); this.rock.loss(.25 * l.size, t);
  }
  lineMissed(l, t) {
    const st = this.state; this.judge.book(l, false, t); st.misses++; const shield = this.fx.shield(t); if (l.ph >= 0) this.villainy.onMiss(l, t); this.fever.onNote(l, false); this.fx.onMiss(l, t); this.emit('miss', { note: l, lanes: 0, shielded: shield }, t);
    if (!shield) { this.breakStreak(t); this.rock.loss(l.size, t); this.fx.onMistake(t); if (this.modRules.noNet) this.goDown(t); }
  }
  breakStreak(t) { const st = this.state, n = st.streak; st.streak = 0; this.refreshMult(t); if (n >= 4) this.emit('streakLost', { n }, t); }
  milestone(a, b, t) { for (const m of VOCAL_SCORE.milestones) if (a < m && b >= m) this.emit('streak', { n: m, lines: true }, t); }
  /** A shout also stops an attack that is on its way, and that comes first. */
  onShout(t) { if (!this.shouts) return; if (this.defend(t)) { this.lastShout = t; this.emit('shout', { fired: false, guard: true }, t); return; } const ready = this.link?.canDeploy ? this.link.canDeploy(this) : this.villainy.meter >= STAR.ready - 1e-9 && !this.villainy.active, fired = ready && this.villainy.deploy(t) !== false; if (fired) this.shoutsFired++; else if (t - this.lastShout < 4) return; this.lastShout = t; this.emit('shout', { fired }, t); }

  // ---- anything goes ----
  openTick(t) {
    const w = this.windows[this.windowI], f = this.state.freestyle; if (!w) return; if (this.free === null) { if (t < w.t) return; if (t >= w.end || this.over) { this.windowI++; return; } this.free = { w, on: 0, moves: 0, at: 0, held: 0, from: -1 }; f.on = true; f.kind = w.kind; f.t = w.t; f.end = w.end; f.fill = 0; this.emit('freestyle', { on: true, kind: w.kind, end: w.end }, t); }
    if (t < w.end && !this.over) return; const F = this.free, fill = this.freeFill(F); this.free = null; f.on = false; this.windowI++; let pts = 0;
    if (fill > .08 && !this.over && !this.done) { const liked = clamp(this.state.percent / 60); pts = this.pay(Math.round(SCORE.note * liked * (w.kind === 'freestyle' ? VOCAL_SCORE.freestyle : VOCAL_SCORE.adlib) * fill), 'freestyle', t, this.fever.live ? this.fever.multOf(this.fever.i) : 1, 1); this.freePaid[w.kind] += pts; this.freePaid.count++; this.rock.move(this.rock.perHit * .5 * fill, t); }
    this.emit('freestyle', { on: false, kind: w.kind, fill, points: pts }, t);
  }
  /** Being loud is half of it. (And nobody indulges a singer who cannot be bothered with the song.) The other half is doing something: a steady noise earns nothing. */
  freeFill(F) { const len = F.w.end - F.w.t; return clamp(F.on / (len * FREESTYLE.on)) * clamp((F.moves - .5) / (len * FREESTYLE.move)); }
  open(f, t, dt, on, attack, mean) {
    const F = this.free; if (F === null || t < F.w.t || !on) return; F.on += dt; if (attack) F.moves += .6;
    if (f.voiced) { if (F.from < 0) { F.at = mean; F.from = t; } else if (Math.abs(mean - F.at) < .5) F.from = t; else if (t - F.from > .06) { F.moves += Math.abs(fold(mean - F.at)) > .7 ? 1 : 0; F.at = mean; F.from = t; } } this.state.freestyle.fill = this.freeFill(F);
  }

  // ---- shared with other players ----
  sabotage(id, o, t = this.now) { return canSuffer(id) ? super.sabotage(id, o, t) : false; }
  /** A singer has no hand free for powers: what would be banked melts into points. */
  bank(id, t = this.now) { this.score.flat(500); this.syncScore(); this.villainy.gain(.08, t); this.emit('loot', { power: id, slot: -1, melted: true }, t); return -1; }
  revive(rock, t = this.now) { super.revive(rock, t); this.forget(t); }
  /** Whatever began before t was not this singer's to sing. */
  forget(t) { for (let i = this.front; i < this.notes.length && this.notes[i].t < t + .4; i++) for (const w of this.notes[i].ways) for (const x of w.tones) if (x.t < t + .4) x.skip = true; }
  /** The judge waits for late frames, a rehearsal loop does not: a line that was sung to its end counts, even if the next pass begins right behind it. */
  settleSung() { const l = this.notes[this.front], sung = this.judge.wall; if (l && !this.over && !this.done && l.end <= sung + .05) { this.advance(Math.max(sung, l.end + this.rules.tail + this.grace + 3 * STEP)); this.judge.wall = sung; } }
  finish() { this.closing = true; if (this.owner) this.owner.flush(); else this.settleSung(); for (let i = this.startIndex; i < this.front; i++) if (this.notes[i].verdict === 'skip') this.notes[i].state = NS.PENDING; return vocalResults(this, super.finish()); }   // what nobody had to sing is not in the books
}
