import { clamp } from '../../core/math.js';
import { NS } from '../../core/types.js';
import { STAR, STEP } from '../constants.js';
import { MODIFIERS } from '../modifiers.js';
import { starsFor } from '../scoring.js';
import { TempoMap } from '../tempo.js';
import { VERDICT } from '../vocals/index.js';
import { Ensemble, PARTS, partsOf, robotFor, sessionFor } from './ensemble.js';
import { bandResults } from './results.js';

export const BAND = {
  seats: 4,
  gain: [1, .7, .54, .45],          // what one player's phrase is worth to the shared tank, by number of players
  revives: 2, rescueRock: .5,       // rescues with Villainy or a power, per player
  sitOut: 14, returnRock: .4,       // nobody helps: this long, then the player walks back on by themselves, if the others have the crowd (goodwill)
  goodwill: .3, sitMax: 28,         // ... and after sitMax in any case
  drain: 1 / 26, floor: .16,        // while somebody is down the crowd cools for the others too. As long as most of the band stands, never enough to throw them out
  link: 1.1, inForm: 10, inFormLines: 2,
  unison: { star: .08, points: .008 }, harmony: { star: .03, points: .25 },
  carry: 1.5, carryAfter: .2,       // times a fair share, from this far into the song
  aiSkill: .93, aiRescue: 2,
  lead: 2.2, forgive: 2.5,
  /** What a point of each part is worth, measured so that equally good players bring equally much. A singer keeps the multiplier with lines that are only just right, so there it depends on how right the last few were. */
  worth: { drums: .87, vocals: 1.32 }, form: 3.5,
};
const FULL = () => ({ score: 0, stars: 0, starProgress: 0, rock: .5, zone: 'yellow', starMeter: 0, starActive: false, starReady: false, down: [], revives: [], markers: [], share: [], points: [], locked: false, bonus: 0, unisons: 0, carry: -1, failed: false, over: false, percent: 100, paused: null });

/**
 * One to four players, any mix of guitar, bass, second guitar, drums and voices, as one band.
 *
 * Score. Every part is worth the same: a player's points are scaled by what their own part could have earned (and BAND.worth), so an easy bass and an expert guitar
 * both can bring half, and who brings how much (state.share) says how well they played, not what they chose. The unit is the average part, so a harder band earns more.
 * Crowd. One needle (state.rock) is the average of everybody's own meter (state.markers). At zero a player goes down; the others open the shared Villainy tank or
 * fire a power to pull them up, twice at most, and otherwise they walk back on after a while. The band is thrown out only when nobody is left standing, which takes more than one weak player.
 * Together. All in one Villainy phrase right: unison. Everybody on a streak: locked in, 10% extra. Two voices on two different tunes: harmony.
 *
 *   const band = Band.create({ chart, seed, players: [{ part, difficulty, name, noFail, device, input, modifiers, assist, voice, key }], fill: ['drums'] | 'robots' | 'original', ai: { skill }, modifiers, tuning, handling })
 *   band.input(inputEvent, songTime)   band.frame(voiceFrame, songTimeOfTheFrame)   band.shout(player, songTime)   band.update(songTime)   band.finish()
 *   band.join(spec) → player | -1   band.leave(player)   band.back(player)   band.lost(player)   band.found(player)
 *
 * `input` is the number an instrument carries in its InputEvents (0 or 1, -1 = none), which is not the place of its player: a guitar behind a drummer is neck 0 in place 1.
 * Players made of numbers (`fill`, or `ai` on a player) keep the song full. They earn nothing, cannot fall and only touch the tank to pull somebody up.
 * Events: down{player, revives, backAt} revived{player, by, how:'villainy'|'power'|'time', left} starReady starOn{by} starOff lockedIn{on} unison{index, players, points}
 * harmony{players, voices, points} carry{player, share} joined{player, at, back} left{player} lost{player, name, part} found{player} pause resume empty fail end.
 */
export class Band extends Ensemble {
  static create(o) { return new Band(o); }
  constructor({ chart, players = [], seed = 1, mode = 'band', fill = [], ai = {}, tuning = {}, handling = {}, modifiers = [] }) {
    super(chart, seed); if (typeof fill === 'string') fill = fill === 'robots' ? PARTS : []; this.mode = mode; this.tune = tuning; this.handling = handling; this.seats = []; this.state = FULL(); this.waiting = new Set(); this.aiOpts = ai; this.tempo = new TempoMap(chart.tempo); this.buf = [0, 0]; this.beat = NaN; this.line = { hop: Math.max(.5, (chart.duration || 180) / 160), rock: [], score: [] }; this.sampleT = -1e9;
    if (!players.length) throw new Error('A band needs somebody in it'); if (players.length > BAND.seats) throw new Error('Four is a band. Five is a crowd.');
    const fast = players.map(p => [...modifiers, ...(p.modifiers || [])].find(id => MODIFIERS[id]?.rules?.rate)); this.pace = fast[0] && fast.every(id => id === fast[0]) ? fast[0] : null; this.contracts = modifiers; this.chords = 0; this.fired = 0; this.lockedFor = 0; this.low = .5; this.end = 0;
    players.forEach((p, i) => this.sit(i, p)); const can = partsOf(chart); for (const part of fill) if (can[part] && this.seats.length < BAND.seats && !this.seats.some(x => x.part === part)) this.sit(this.seats.length, { part, difficulty: ai.difficulty || players[0].difficulty, ai });
    const count = this.seats.filter(x => !x.ai), base = (count.length ? count : this.seats).map(x => x.base); this.unit = base.reduce((a, b) => a + b, 0) / base.length; for (const x of this.seats) x.scale = this.unit / x.base;
    this.phraseI = 0; this.choir = []; this.carryT = -99; let last = 0; for (const s of this.sessions) last = Math.max(last, s.notes[s.notes.length - 1]?.holdEnd ?? 0); this.end = last; this.sum(); this.needle();
  }

  // ---- who is there ----
  sit(i, spec, at = null) {
    const ai = spec.ai ? { ...this.aiOpts, ...(spec.ai === true ? {} : spec.ai) } : null, mods = [...new Set([...this.contracts, ...(ai ? [] : spec.modifiers || [])])], signed = mods.filter(id => !MODIFIERS[id]?.rules?.rate); if (this.pace) signed.push(this.pace);
    const s = sessionFor(this.chart, { handling: this.handling, ...spec, modifiers: ai ? this.pace ? [this.pace] : [] : signed, tuning: { ...this.tune, ...spec.tuning }, ...(ai && { noFail: true, loadout: [] }) }, { player: i, seed: this.seed, mode: this.mode === 'practice' ? 'practice' : '', loot: ai ? 'off' : undefined });
    const seat = this.seats[i] = { player: i, part: spec.part || 'guitar', difficulty: s.difficulty, name: spec.name || '', device: spec.device, input: ai ? -1 : spec.input, ai, session: s, base: Math.max(1, s.par.total), scale: 1, status: 'up', raw: 0, revives: BAND.revives, saves: 0, downs: 0, downT: 0, backAt: 0, downFor: 0, awayT: 0, awayFor: 0, joinedAt: at, unisons: 0, harmonies: 0, lockedFor: 0, broke: null, rocks: [.5, .5, .5, .5, .5, .5], rockT: -9, saved: [], fired: 0, skipped: [], earned: 0, form: 1, k: BAND.worth[spec.part] || 1, dropped: mods.filter(id => !signed.includes(id)) };
    if (at !== null) { s.load(at); for (let k = 0; k < s.startIndex; k++) s.notes[k].state = NS.MISSED; } if (this.unit) seat.scale = this.unit / seat.base;
    s.link = { starGain: (p, x, t) => this.gain(seat, x, t), starDeploy: (p, t) => this.deploy(seat, t), canDeploy: () => this.state.starReady && !this.state.over, fail: (p, t) => this.fall(seat, t) };
    s.on('powerOn', () => { if (!ai) this.rescue(this.fallen(), seat, 'power'); }); s.on('streakLost', e => { seat.broke = { t: e.t, n: e.n }; }); if (s.singer) s.on('verdict', e => { seat.form += (Math.min(1, e.pct / VERDICT.perfect) - seat.form) * .3; seat.k = BAND.worth.vocals * seat.form ** BAND.form; this.sang(seat, e); });
    this.put(i, s, null); if (ai) this.rivals[i] = robotFor(s, { skill: ai.skill ?? BAND.aiSkill, personality: ai.personality || 'steady', seed: this.seed + i }); const st = this.state; st.down[i] = false; st.revives[i] = BAND.revives; st.points[i] = 0; st.share[i] = 0; st.markers[i] = s.rock.v; this.tank(st.starMeter, this.now); this.burn(seat); return seat;
  }
  /** People on stage: here, not made of numbers. */
  *people() { for (const x of this.seats) if (!x.ai && x.status !== 'away') yield x; }
  get humans() { let n = 0; for (const x of this.people()) n++; return n; }
  fallen() { let f = null; for (const x of this.people()) if (x.status === 'down' && x.revives > 0 && (f === null || x.downT < f.downT)) f = x; return f; }
  /** Hits are the drummer's, whoever they say they are from. Strums and frets belong to whoever holds that neck; a star button nobody holds is the band's, so anybody's. Without `input` in the line-up, ev.player is the place itself. */
  whose(ev) {
    const n = ev.player | 0, S = this.seats; if (!S.some(x => x.input !== undefined)) return n; if (ev.type === 'hit' || ev.type === 'settle') return S.findIndex(x => !x.ai && x.session.drums);
    const i = S.findIndex(x => !x.ai && x.input === n); return i >= 0 || ev.type !== 'star' ? i : S.findIndex(x => !x.ai && x.status === 'up');
  }
  hears(i) { return super.hears(i) && !this.frozen && this.seats[i].status !== 'away'; }

  /** Somebody walks on in the middle of a song. Takes back their own place, else the one of a bandmate made of numbers, else a free one. Returns the player number, or -1. */
  join(spec, t = this.now) {
    if (this.state.over) return -1; const own = this.seats.find(x => !x.ai && x.status === 'away' && x.part === (spec.part || 'guitar') && (!spec.name || !x.name || x.name === spec.name)); if (own) { this.back(own.player, t); return own.player; }
    let i = this.seats.findIndex(x => x.ai && x.part === spec.part); if (i < 0) i = this.seats.length < BAND.seats ? this.seats.length : this.seats.findIndex(x => x.ai); if (i < 0) return -1;
    const at = this.nextBar(t + BAND.lead), was = this.seats[i], drop = was?.session; if (!partsOf(this.chart)[spec.part === 'guitar2' ? 'guitar' : spec.part || 'guitar'] || at > this.end - 5) return -1;
    if (drop) { drop.owner = null; drop.link = null; } this.sit(i, { ...spec, ai: null }, at); this.sum(); this.emit('joined', { player: i, part: spec.part || 'guitar', name: spec.name || '', at, back: false, instead: !!was }, this.now); return i;
  }
  /** Gone for a drink, or for good. What they played stays, what comes now does not count against anybody. */
  leave(i, t = this.now) {
    const x = this.seats[i], s = x?.session; if (!x || x.ai || x.status === 'away' || this.state.over) return false; if (x.status === 'down') { this.up(x); s.state.down = false; }
    x.status = 'away'; x.awayT = this.now; s.over = true; s.state.away = true; s.state.sustaining = false; s.state.streak = 0; s.refreshMult(s.now); s.judge.reset({ keepMask: true }); this.emit('left', { player: i, name: x.name, part: x.part });
    if (this.waiting.delete(i)) this.wake(); let standing = 0, some = null; for (const p of this.people()) { if (p.status === 'up') standing++; else some ??= p; } if (!standing && some) this.rescue(some, null, 'time'); else if (!standing) this.emit('empty', {}); return true;
  }
  back(i, t = this.now) {
    const x = this.seats[i], s = x?.session; if (!x || x.status !== 'away' || this.state.over) return false; const at = this.nextBar(this.now + BAND.lead); x.status = 'up'; x.awayFor += this.now - x.awayT; x.returnAt = at; s.over = false; s.state.away = false; s.state.down = false; this.pass(x, at);
    s.rock.set(clamp(s.rock.v, BAND.returnRock, .6), s.now); this.burn(x); this.emit('joined', { player: i, part: x.part, name: x.name, at, back: true, instead: false }); return true;
  }
  nextBar(t) { return this.tempo.barTime(Math.ceil(this.tempo.barAt(t) - 1e-6)); }
  /** Notes that go by while a place is empty: not hit, not missed, not asked for. */
  pass(x, t) {
    const s = x.session, N = s.notes; let any = false; for (; s.front < N.length && N[s.front].t < t; s.front++) {
      const n = N[s.front]; if (n.state !== NS.PENDING) continue; any = true; if (s.singer) { s.onSkipped(n, t); continue; } n.state = NS.MISSED; x.skipped.push(n); if (n.leader) continue; s.par.total -= n.par; s.state.total--;
      if (n.ph >= 0) { const p = s.villainy.phrases[n.ph]; p.left--; p.total--; p.broken = true; n.phrase = -1; } if (n.run >= 0) { s.lootRuns.runs[n.run].broken = true; n.loot = null; }
    } if (any) s.syncScore();
  }
  /** The show is over: what went by without somebody goes back to "never asked", so that no results screen counts it as missed. */
  unskip() { for (const x of this.seats) { for (const n of x.skipped) n.state = NS.PENDING; x.skipped.length = 0; } }
  /** How fast the song runs because of what everybody signed. */
  get rate() { return this.sessions[0].rate; }

  // ---- devices ----
  /** A guitar or microphone is gone: the band waits. The slips of the last moments were the cable's, not the player's. The app stops the music on `pause` and starts it on `resume`. */
  lost(i) {
    const x = this.seats[i]; if (!x || x.ai || x.status === 'away' || this.state.over || this.waiting.has(i)) return false; const s = x.session, t = this.now;
    if (x.status === 'down' && t - x.downT < BAND.forgive) { x.downs--; this.up(x); s.revive(BAND.rescueRock); } if (x.broke && t - x.broke.t < BAND.forgive && x.broke.n > s.state.streak && x.status === 'up') { s.state.streak = x.broke.n; s.refreshMult(s.now); } if (x.status === 'up') s.rock.set(Math.max(s.rock.v, x.rocks[0]), s.now); x.broke = null;
    const first = !this.waiting.size; this.waiting.add(i); this.wait(); this.emit('lost', { player: i, name: x.name, part: x.part }); if (first) this.emit('pause', { ...this.state.paused }); return true;
  }
  found(i) { if (!this.waiting.delete(i)) return false; this.emit('found', { player: i, name: this.seats[i].name, part: this.seats[i].part }); this.wake(); return true; }
  wait() { const i = this.waiting.values().next().value, x = this.seats[i]; this.state.paused = x ? { reason: 'device', player: i, name: x.name, part: x.part, all: [...this.waiting] } : null; }
  wake() { this.wait(); if (!this.waiting.size) this.emit('resume', {}); }
  get frozen() { return this.waiting.size > 0; }

  // ---- one tank ----
  tank(v, t) { const st = this.state; st.starMeter = clamp(v); const ready = !st.starActive && st.starMeter >= STAR.ready - 1e-9; if (ready && !st.starReady) this.emit('starReady', {}, t); st.starReady = ready; for (const s of this.sessions) if (s) { s.villainy.meter = st.starMeter; s.villainy.ready = ready; } }
  gain(x, v, t) { if (!x.ai && x.status !== 'away') this.tank(this.state.starMeter + v * BAND.gain[Math.min(4, this.humans) - 1], t); }
  /** Villainy burns for everybody on stage, except for those who signed never to touch it. */
  burn(x) { if (this.state.starActive && x.status === 'up' && !x.session.modRules.noVillainy) x.session.villainy.begin(x.session.now); }   // drummers and singers live a moment behind
  deploy(x, t) {
    const st = this.state; if (st.starActive || !st.starReady || st.over || (x.ai && !this.fallen())) return false; st.starActive = true; this.starBy = x; x.fired++; this.fired++; this.tank(st.starMeter, t);
    for (const p of this.seats) this.burn(p); this.emit('starOn', { by: x.player }, t); for (const p of this.people()) if (p.status === 'down') this.rescue(p, x, 'villainy'); return true;
  }

  // ---- down and up ----
  fall(x, t) {
    const st = this.state; x.status = 'down'; x.downs++; x.downT = t; x.backAt = Math.max(t + 6, this.nextBar(t + BAND.sitOut)); st.down[x.player] = true; this.needle(); this.emit('down', { player: x.player, name: x.name, part: x.part, revives: x.revives, backAt: x.backAt }, t);
    if (st.starActive && x.revives > 0) { this.rescue(x, this.starBy, 'villainy'); return; }   // nobody falls for long while the venom flows
    let standing = false, real = false; for (const p of this.people()) if (p.status === 'up') { standing = true; if (!p.session.noFail) real = true; } if (!real) this.saved ||= standing;   // only somebody on No Fail is left: the song goes on, and the results say so
    if (standing) return; const ai = this.seats.find(p => p.ai); if (ai && st.starReady && x.revives > 0) this.deploy(ai, t); else this.lose(t);
  }
  up(x) { x.status = 'up'; x.downFor += this.now - x.downT; this.state.down[x.player] = false; }
  rescue(x, by, how) {
    const st = this.state, t = this.now; if (!x || x.status !== 'down' || st.over || (how !== 'time' && x.revives <= 0)) return; if (how !== 'time') { x.revives--; if (by && by !== x) { by.saves++; by.saved.push(x.name); } } this.up(x); st.revives[x.player] = x.revives;
    x.session.revive(how === 'time' ? BAND.returnRock : BAND.rescueRock); this.burn(x); this.emit('revived', { player: x.player, name: x.name, part: x.part, by: by?.player ?? -1, how, left: x.revives }, t);
  }
  lose(t) { const st = this.state; if (st.over) return; st.failed = st.over = true; this.failedAt = t; for (const x of this.seats) { const s = x.session; s.over = true; s.state.down = false; s.state.failed = !x.ai && x.status !== 'away'; } this.emit('fail', { at: t }, t); }

  // ---- together ----
  /** Has this player done their share of the phrase? true, false, null = not yet, undefined = nothing to do in it. */
  didPhrase(x, i, w) {
    const s = x.session; if (x.joinedAt > w.t || x.returnAt > w.t || (x.status === 'away')) return undefined;
    if (!s.singer) { const p = s.villainy.phrases[i]; return !p?.total ? undefined : p.broken ? false : p.done ? true : p.left > 0 ? null : undefined; }
    let any; for (const l of s.notes) { if (l.t >= w.end) break; const both = Math.min(l.end, w.end) - Math.max(l.t, w.t); if (both < .5 * Math.min(l.end - l.t, w.end - w.t)) continue; if (l.state === NS.PENDING) return null; if (l.state === NS.MISSED) return false; any = true; } return any;
  }
  unison(t) {
    const P = this.chart.phrases || []; for (; this.phraseI < P.length; this.phraseI++) {
      const w = P[this.phraseI]; if (t < w.end + .05) return; const who = []; let ok = true, wait = false; for (const x of this.people()) { const d = this.didPhrase(x, this.phraseI, w); if (d === null) wait = true; else if (d === false) ok = false; else if (d) who.push(x); } if (wait && ok && t < w.end + 9) return;
      if (!ok || wait || who.length < 2) continue; const pts = this.extra(BAND.unison.points * this.unit * who.length); this.state.unisons++; for (const x of who) x.unisons++; this.tank(this.state.starMeter + BAND.unison.star, t); this.emit('unison', { index: this.phraseI, players: who.map(x => x.player), points: pts }, t);
    }
  }
  extra(pts) { pts = Math.round(pts * (this.state.starActive ? 2 : 1)); this.state.bonus += pts; return pts; }
  /** Two singers in one line: whoever sings what, two different tunes make a harmony. */
  sang(x, e) {
    if (x.ai) return; let n = 0; for (const p of this.people()) if (p.session.singer && p.status === 'up') n++; if (n < 2) return; let c = this.choir.find(c => e.line.t < c.end && e.line.end > c.t); if (!c) this.choir.push(c = { t: e.line.t, end: e.line.end, by: this.now + 1.2, list: [] }); c.list.push({ x, l: e.line }); if (c.list.length >= n) this.chord(c, e.t);
  }
  chord(c, t) {
    this.choir.splice(this.choir.indexOf(c), 1); const L = c.list.filter(q => q.l.state === NS.HIT); let best = [], pick = []; const used = new Set();
    const walk = (i) => { if (pick.length > best.length) best = [...pick]; if (i >= L.length) return; const { x, l } = L[i]; l.ways.forEach((w, k) => { if (used.has(w.voice) || l.fills[k] < x.session.pass) return; used.add(w.voice); pick.push({ x, l, voice: w.voice }); walk(i + 1); pick.pop(); used.delete(w.voice); }); walk(i + 1); }; walk(0);
    if (best.length < 2) return; const pts = this.extra(best.reduce((s, q) => s + q.l.points * q.x.scale * q.x.k, 0) / best.length * BAND.harmony.points * (best.length - 1) / (this.state.starActive ? 2 : 1)); this.chords++; for (const q of best) q.x.harmonies++; this.tank(this.state.starMeter + BAND.harmony.star * (best.length - 1), t);
    this.emit('harmony', { players: best.map(q => q.x.player), voices: best.map(q => q.voice), points: pts }, t);
  }

  // ---- clock ----
  step(t) {
    const st = this.state; if (st.over) return; const beat = this.tempo.beatAt(t), db = beat - this.beat || 0; this.beat = beat;
    if (st.starActive) { this.tank(st.starMeter - db / (STAR.bars * this.tempo.perBar) * (this.tune.starDrain ?? 1), t); if (st.starMeter <= 0) { st.starActive = false; for (const s of this.sessions) s?.villainy.end(s.now); this.tank(0, t); this.emit('starOff', {}, t); } }
    let humans = 0, down = 0, form = 0, up = 0, mood = 0; for (const x of this.seats) if (!x.ai && x.status === 'up') { up++; mood += x.session.rock.v; } this.mood = up ? mood / up : 0;
    for (const x of this.seats) {
      const s = x.session; if (x.status === 'away') { this.pass(x, t); continue; } if (x.ai) continue; humans++; if (x.status === 'down') { down++; if (t >= x.backAt && (this.mood >= BAND.goodwill || t - x.downT >= BAND.sitMax)) this.rescue(x, null, 'time'); else if (st.starReady && x.revives > 0 && t - x.downT > BAND.aiRescue) { const ai = this.seats.find(p => p.ai); if (ai) this.deploy(ai, t); } } else if (s.singer ? s.state.streak >= BAND.inFormLines : s.state.streak >= BAND.inForm) form++;
      this.earn(x); if (t - x.rockT >= .5) { x.rockT = t; x.rocks.shift(); x.rocks.push(s.rock.v); }
    }
    const locked = humans > 1 && form === humans; if (locked !== st.locked) { st.locked = locked; this.emit('lockedIn', { on: locked }, t); } if (locked) { this.lockedFor += STEP; for (const x of this.people()) x.lockedFor += STEP; }
    if (down) for (const x of this.people()) if (x.status === 'up' && !x.session.done && (down * 2 >= humans || x.session.rock.v > BAND.floor)) x.session.rock.move(-STEP * BAND.drain * down / humans, x.session.now);
    if (this.choir.length) for (const c of [...this.choir]) if (t > c.by) this.chord(c, t); this.unison(t); if (st.over) return;
    if (this.tickI % 4 === 0) { this.sum(); this.needle(); this.whoCarries(t); } if (t >= this.sampleT) { this.sampleT = (this.sampleT < -1e8 ? t : this.sampleT) + this.line.hop; if (t >= 0) { this.line.rock.push(st.rock); this.line.score.push(st.score); } }
    for (const x of this.seats) { const s = x.session; if (!(s.done || (x.status !== 'up' && s.front >= s.notes.length))) return; }
    this.sum(); this.needle(); st.over = true; this.emit('end', { score: st.score, stars: st.stars }, t);
  }
  /** What came in since last time, in the band's money. */
  /** One player wants it harder or easier. Their part stays worth as much as everybody else's. */
  setDifficulty(i, d) { const x = this.seats[i]; if (!x) return null; this.earn(x); x.difficulty = x.session.setDifficulty(d); x.base = Math.max(1, x.session.par.total); x.scale = this.unit / x.base; this.sum(); return x.difficulty; }
  earn(x) { const raw = x.session.score.raw, d = (raw - x.raw) * x.scale * x.k; if (!d) return; x.raw = raw; x.earned = Math.max(0, x.earned + d); if (d > 0 && this.state.locked) this.state.bonus += d * (BAND.link - 1); }
  /** The band's score, everybody's share of it, and the stars. */
  sum() {
    const st = this.state; let raw = 0, par = 0, score = 0, all = 0, pc = 0, n = 0, clean = true, done = true;
    for (const x of this.seats) { const s = x.session, i = x.player; if (x.ai) { st.points[i] = st.share[i] = 0; continue; } this.earn(x); raw += s.score.raw * x.scale; par += s.par.total * x.scale; score += st.points[i] = x.earned * s.modMult; all += Math.max(0, st.points[i]); if (s.state.hits + s.state.misses) { pc += s.state.percent; n++; } if (!s.fullCombo || x.downs) clean = false; if (!s.done) done = false; }
    for (const x of this.seats) if (!x.ai) st.share[x.player] = all > 0 ? Math.max(0, st.points[x.player]) / all : 0;
    st.score = Math.round(score + st.bonus); starsFor(raw + st.bonus, par, this.buf); st.stars = this.buf[0] === 5 && done && clean ? 6 : this.buf[0]; st.starProgress = this.buf[1]; st.percent = n ? pc / n : 100;
  }
  needle() { const st = this.state; let v = 0, n = 0; for (const x of this.seats) { const r = x.status === 'down' ? 0 : x.session.rock.v; st.markers[x.player] = r; if (!x.ai && x.status !== 'away') { v += r; n++; } } if (n) st.rock = v / n; if (this.now > 0) this.low = Math.min(this.low, st.rock); st.zone = st.rock < .28 ? 'red' : st.rock > .66 ? 'green' : 'yellow'; }
  /** Somebody who brings half as much again as their fair share is carrying the others, and everybody may know. */
  whoCarries(t) {
    const st = this.state; if (t < this.end * BAND.carryAfter || t - this.carryT < 12) return; let best = -1, n = 0; for (const x of this.people()) { n++; if (best < 0 || st.share[x.player] > st.share[best]) best = x.player; } const who = n > 1 && st.share[best] * n >= BAND.carry ? best : -1; if (who === st.carry) return;
    st.carry = who; this.carryT = t; if (who >= 0) this.emit('carry', { player: who, share: st.share[who] }, t);
  }
  flush() { this.waiting.clear(); this.state.paused = null; if (!this.state.over) super.flush(); this.unskip(); }
  finish() { this.flush(); this.sum(); this.needle(); return bandResults(this); }
}
