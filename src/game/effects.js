import { KIND, NS } from '../core/types.js';
import { rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { POWERS, POWER_LIST } from './powers.js';
import { laneCount, lowerBound, trimSustains, buildNotes } from './notes.js';
import { besideLane, grownMask, laneRange, shufflePerm, permuteMask, doubled } from './transforms.js';
import { SCORE } from './constants.js';

const { PENDING, HIT, HOLDING } = NS;
const SWAP_LEAD = 1, UP_LEAD = 1.5, RUST_LEAD = 1, SNAP_LEAD = 1.3, PILE_LEAD = 1.5, FIX_LEAD = 1.25, ARCS = 2, SCREEN = 1.7;
export const TIME_HEIST_RATE = .78;
const NEXT = { beginner: 'easy', easy: 'medium', medium: 'hard', hard: 'expert' };

/** What the powers do. One instance per session; `on[id]` is the running effect or null. */
export class Effects {
  constructor(s) { this.s = s; this.on = Object.fromEntries(POWER_LIST.map(p => [p.id, null])); this.reset(); }
  reset() { for (const id in this.on) this.on[id] = null; this.s.state.active.length = 0; this.ownStops = 0; this.r = rng(`${this.s.seed}:fx`); }
  get sabotages() { let c = 0; for (const a of this.s.state.active) if (a.bad) c++; return c; }

  can(id, t) {
    if (id === 'overload') { const s = this.s, n = s.peek(); return n !== null && n.t <= t + (s.lookahead || SCREEN); }
    return !(this.on[id] && POWERS[id].stack === 'blocked');
  }
  /** Start a power. Returns false when it cannot be used right now. */
  start(id, t, { lane, from } = {}) {
    const s = this.s, p = POWERS[id], bad = p.kind === 'battle', cur = this.on[id];
    if (s.over || s.done || !this.can(id, t)) return false;
    const total = p.duration * (bad ? 1 - .6 * clamp(s.tuning.sabotageResist) : s.tuning.powerDuration);
    if (!p.duration) return this['do_' + id](t, from);
    const fx = cur || { id, bad, t, remaining: 0, total, until: t, hp: 0, hpMax: 0, charges: 0, lane: -1, run: 0, hits: 0, seen: 0, earned: 0, from: t, bar: 0 };
    fx.total = cur && p.stack === 'extend' ? Math.min(total * 2, Math.max(0, fx.until - t) + total) : total;
    fx.until = t + fx.total; fx.remaining = fx.total; fx.hp = fx.hpMax = p.hp || 0; fx.charges = p.charges || 0; if (lane !== undefined) fx.want = lane; else fx.want = -1;
    if (!cur) { this.on[id] = fx; s.state.active.push(fx); }
    this['on_' + id]?.(fx, t); fx.total = Math.max(fx.total, fx.until - t); s.retune(t); return true;
  }
  /** why: 'time' | 'fixed' (the victim fought it off) | 'purged' (Villainy) | 'spent' | 'lost' | 'boom' */
  stop(id, t, why = 'time') {
    const s = this.s, fx = this.on[id]; if (!fx) return; this.on[id] = null;
    const a = s.state.active; a.splice(a.indexOf(fx), 1); fx.remaining = 0;
    this['off_' + id]?.(fx, t, why); s.retune(t);
    if (fx.bad) s.emit('sabotageOff', { id, why }, t); else s.emit('powerOff', { power: id, why }, t);
  }
  purge(t) { for (const a of [...this.s.state.active]) if (a.bad) this.stop(a.id, t, 'purged'); }
  hurt(id, by, t) { const fx = this.on[id]; if (!fx) return; fx.hp -= by; if (fx.hp <= 0) this.stop(id, t, 'fixed'); }

  tick(t, dt) {
    const s = this.s, act = s.state.active; if (!act.length) return;
    for (let i = act.length - 1; i >= 0; i--) { const fx = act[i]; if (!fx) continue; if (t >= fx.until) this.stop(fx.id, t); }
    if (this.on.ampFire) s.rock.move(-dt * .021 * s.tuning.rockLoss, t);
    if (this.on.venomLeak && !s.link?.starGain) { s.villainy.setMeter(s.villainy.meter - .04 * dt, t); if (s.villainy.active && s.villainy.meter <= 0) s.villainy.end(t); }
    if (this.on.earthquake) this.quake(this.on.earthquake, t);
  }
  /** Current intensities for the highway. */
  view(v, t) {
    const o = this.on, k = (fx, f = .3) => fx ? clamp(Math.min((t - fx.t) / f, (fx.until - t) / f)) : 0;
    v.blackout = k(o.blackout) * (1 - clamp(1 - (t - this.flashT) / .35) * .7); v.quake = k(o.earthquake); v.swap = k(o.laneSwap); v.ringing = k(o.tinnitus); v.fright = k(o.stageFright); v.leak = k(o.venomLeak);
    v.fire = o.ampFire ? o.ampFire.hp / o.ampFire.hpMax : 0; v.fuse = o.whammyBomb ? clamp(1 - (o.whammyBomb.until - t) / o.whammyBomb.total) : 0;
    v.brokenLane = o.brokenString ? o.brokenString.lane : -1; v.brokenHp = o.brokenString ? o.brokenString.hp / o.brokenString.hpMax : 0;
    v.magnet = k(o.magnet); v.clone = k(o.shadowClone); v.lightning = o.chainLightning ? 1 : 0; v.slow = k(o.timeHeist);
  }
  flashT = -9;

  // ---- questions the rest of the engine asks ----
  catches(n) { return this.on.shadowClone !== null; }
  windowScale() { return this.on.magnet ? 1.5 : 1; }
  comboCap() { return this.on.stageFright ? 2 : 99; }
  streakStep() { return this.on.moshPit ? 2 : 1; }
  acc(a) { return this.on.bribedJudge ? 'perfect' : a; }
  pay(n, acc) {
    let k = 1; const o = this.on;
    if (o.headsman) k *= acc === 'perfect' ? 2 : acc === 'good' ? .5 : 1;
    if (o.doubleOrNothing) k *= 2;
    if (n.rusted) k *= 1.5;
    return n.auto === 'clone' ? k * .5 : n.auto === 'overload' ? k * .6 : k;
  }
  /** Called with what a payment earned, so a lost bet can take it back. */
  onPaid(pts) { const g = this.on.doubleOrNothing; if (g) g.earned += pts; }
  /** A miss or stray strum. True if a shield took it. */
  shield(t) {
    const s = this.s, i = this.on.ironStreak;
    if (i) { s.emit('shield', { left: i.charges - 1 }, t); if (--i.charges <= 0) this.stop('ironStreak', t, 'spent'); return true; }
    if (s.shields > 0) { s.shields--; s.emit('shield', { left: s.shields, perk: true }, t); return true; }
    return false;
  }

  // ---- reactions ----
  onHit(n, t, acc) {
    const s = this.s, o = this.on; this.flashT = t; if (!s.state.active.length) return;
    const fine = acc === 'perfect', played = !n.auto;
    if (o.bloodsucker) s.rock.move(s.rock.perHit * 2.1 * (fine ? 1.3 : 1), t);
    if (o.venomDrip) s.villainy.gain(fine ? .015 : .01, t);
    if (o.doubleOrNothing) o.doubleOrNothing.hits++;
    if (!played) return;
    if (o.laneSwap && t >= o.laneSwap.from - s.win) this.hurt('laneSwap', 1, t);
    if (o.stageFright) this.hurt('stageFright', 1, t);
    if (o.ampFire) this.hurt('ampFire', fine ? 2 : 1, t);
    if (o.pileOn && n.grown) this.hurt('pileOn', 1, t);
    if (fine) { this.shorten('blackout', .4); this.shorten('venomLeak', .6); this.shorten('tinnitus', .5); }
    if (o.difficultyUp && n.t >= o.difficultyUp.from) { o.difficultyUp.hits++; o.difficultyUp.seen++; }
    if (o.chainLightning) this.arc(n, t);
  }
  shorten(id, sec) { const fx = this.on[id]; if (fx) fx.until -= sec; }
  onMiss(n, t) {
    const o = this.on;
    if (o.difficultyUp && n.t >= o.difficultyUp.from) o.difficultyUp.seen++;
    if (o.stageFright) o.stageFright.hp = o.stageFright.hpMax; if (o.laneSwap) o.laneSwap.hp = o.laneSwap.hpMax;
  }
  /** After an unshielded mistake. */
  onMistake(t) { if (this.on.doubleOrNothing) this.stop('doubleOrNothing', t, 'lost'); }
  onFret(lane, down, t) { const b = this.on.brokenString; if (b && down && lane === b.lane) { this.s.emit('mash', { lane, left: b.hp - 1 }, t); this.hurt('brokenString', 1, t); } }
  onPump(t) { const b = this.on.whammyBomb; if (b) { this.s.emit('pump', { left: b.hp - 1 }, t); this.hurt('whammyBomb', 1, t); } }

  // ---- solo powers ----
  on_timeHeist(fx, t) { const s = this.s, rate = s.rate * TIME_HEIST_RATE; s.emit('timeWarp', { rate, dur: fx.total, realDur: fx.total / rate }, t); }
  off_timeHeist(fx, t) { this.s.emit('timeWarp', { rate: this.s.rate, dur: 0, realDur: 0 }, t); }
  on_magnet(fx, t) {
    const s = this.s; for (let i = s.front; i < s.notes.length && s.notes[i].t < fx.until; i++) { const n = s.notes[i]; if (n.state === PENDING && n.kind !== KIND.ROLL) n.kind = KIND.TAP; }
    s.changed(t, fx.until, t);
  }
  arc(from, t) {
    const s = this.s, fx = this.on.chainLightning; let k = 0;
    for (let i = s.front; i < s.notes.length && k < ARCS && s.notes[i].t < t + 2.5; i++) {
      const n = s.notes[i]; if (n === from || n.leader || n.state !== PENDING || n.t <= from.t || n.kind === KIND.ROLL || n.dur > 0) continue;
      k++; s.emit('arc', { from, note: n }, t); s.judge.hit(n, t, 0, 'lightning');
    }
    if (k && --fx.charges <= 0) this.stop('chainLightning', t, 'spent');
  }
  do_overload(t) {
    const s = this.s, end = t + (s.lookahead || SCREEN), hit = [];
    for (let i = s.front; i < s.notes.length && s.notes[i].t <= end; i++) { const n = s.notes[i]; if (n.state === PENDING && !n.leader) hit.push(n); }
    if (!hit.length) return false;
    s.emit('overload', { count: hit.length, notes: hit }, t); for (const n of hit) if (n.state === PENDING) s.judge.hit(n, t, 0, 'overload'); return true;
  }
  off_doubleOrNothing(fx, t, why) {
    const s = this.s, won = why !== 'lost' && fx.hits >= 6;
    if (why === 'lost') { s.score.flat(-fx.earned); s.syncScore(); }
    else if (!won) { s.score.flat(-fx.earned / 2); s.syncScore(); }   // too quiet to be a bet: only the doubled half goes back
    if (won) s.gambles.won++; else if (why === 'lost') s.gambles.lost++;
    s.emit('gamble', { won, lost: why === 'lost', points: Math.round(why === 'lost' ? fx.earned : won ? fx.earned / 2 : 0) }, t);
  }

  // ---- sabotages, seen from the victim ----
  span(a, b) { const { notes } = this.s; return [Math.max(this.s.front, lowerBound(notes, a)), lowerBound(notes, b)]; }
  on_laneSwap(fx, t) {
    const s = this.s; fx.from = t + SWAP_LEAD; fx.until = fx.from + fx.total; const [i0, i1] = this.span(fx.from, fx.until), part = s.notes.slice(i0, i1); fx.perm = null; if (!part.length) return;
    fx.perm = shufflePerm(part.filter(n => !n.leader).map(n => ({ t: n.t, lanes: n.mask })), this.r); this.lay(fx.from, fx.until, t);
  }
  off_laneSwap(fx, t, why) { this.unlay(fx, t, why); }
  /** Once the victim has fought it off, the notes that are not at hand yet go back to where they were. When the time is up there is nothing left to move. */
  unlay(fx, t, why) { if (why !== 'time') this.lay(t + FIX_LEAD, fx.until + .01, t); }
  /**
   * Where the notes of [a,b) lie, from the chart up: first swapped lanes, then piled-on notes, then the broken string. Whatever starts or ends only has to
   * call this again, so two of them at once never undo each other. Phrases and loot stay on their notes wherever those go.
   */
  lay(a, b, t) {
    const s = this.s, o = this.on, [i0, i1] = this.span(a, b), range = laneRange(s.notes, 'lanes0'), due = (fx, n) => fx !== null && n.t >= fx.from && n.t < fx.until; let prev = i0 ? s.notes[i0 - 1] : null; prev = prev?.leader || prev;
    for (let i = i0; i < i1; i++) {
      const n = s.notes[i]; if (n.leader || n.guard) continue; const all = n.mates ? [n, ...n.mates] : [n], before = prev; prev = n; if (n.state !== PENDING) continue;
      const set = (f) => { for (const x of all) x.lanes = f(x.lanes); n.mask = all.reduce((m, x) => m | x.lanes, 0); }, mask0 = all.reduce((m, x) => m | x.lanes0, 0); for (const x of all) x.lanes = x.lanes0; n.mask = mask0; n.grown = false;
      if (due(o.laneSwap, n) && o.laneSwap.perm) set(l => permuteMask(l, o.laneSwap.perm));
      if (due(o.pileOn, n) && n.kind !== KIND.ROLL) { const next = s.notes[i + all.length], big = grownMask(n.mask, { range, difficulty: s.difficulty, gap: Math.min(before ? n.t - before.t : 9, next ? next.t - n.t : 9) }); if (big !== n.mask) { n.lanes |= big & ~n.mask; n.mask = big; n.grown = true; } }
      if (due(o.brokenString, n) && n.mask >> o.brokenString.lane & 1) {
        const dead = 1 << o.brokenString.lane, to = besideLane(n.mask, o.brokenString.lane, range, before?.mask ?? 0);
        if (to >= 0) set(l => l & dead ? l & ~dead | 1 << to : l); else { const x = all.find(x => x.lanes & dead); if (x.lanes !== dead) set(l => l & ~dead); }   // a chord over the whole neck loses that finger
      }
      n.count = laneCount(n.mask); if (n.kind0 === KIND.HOPO && !n.rusted && !o.magnet) n.kind = n.mask !== mask0 && before && before.mask === n.mask ? KIND.STRUM : KIND.HOPO;   // the same shape twice cannot be hammered on
    }
    const after = s.notes[i1]; if (after && prev && after.kind === KIND.HOPO && after.state === PENDING && after.mask === prev.mask) after.kind = KIND.STRUM;
    this.relaid(a, b, t);
  }
  /** Lanes moved: keep held notes playable and tell the highway. */
  relaid(a, b, t) { const s = this.s, i0 = Math.max(0, lowerBound(s.notes, a - 8)), i1 = lowerBound(s.notes, b + .01); trimSustains(s.notes, i0, i1); s.remeasure(i0, i1); s.changed(a, b, t); }
  on_rustyStrings(fx, t) {
    const s = this.s; fx.from = t + RUST_LEAD; fx.until = fx.from + fx.total; const [i0, i1] = this.span(fx.from, fx.until);
    for (let i = i0; i < i1; i++) { const n = s.notes[i]; if (n.kind === KIND.HOPO || n.kind === KIND.TAP) { n.kind = KIND.STRUM; n.rusted = true; } } s.changed(fx.from, fx.until, t);
  }
  off_rustyStrings(fx, t, why) {
    if (why === 'time') return; const [i0, i1] = this.span(t + .3, fx.until + .01);
    for (let i = i0; i < i1; i++) { const n = this.s.notes[i]; if (n.rusted) { n.kind = n.kind0; n.rusted = false; } } this.s.changed(t, fx.until, t);
  }
  /** The string goes at once, but notes within a second stay where the eyes already have them, and still count. */
  on_brokenString(fx, t) {
    const s = this.s, c = [0, 0, 0, 0, 0]; fx.from = t + SNAP_LEAD; fx.until = fx.from + fx.total; const [i0, i1] = this.span(fx.from, fx.until);
    for (let i = i0; i < i1; i++) for (let l = 0; l < 5; l++) if (s.notes[i].lanes >> l & 1) c[l]++;
    fx.lane = fx.want >= 0 && c[fx.want] ? fx.want : c.indexOf(Math.max(...c)); this.lay(fx.from, fx.until, t);
  }
  off_brokenString(fx, t, why) { this.unlay(fx, t, why); }
  on_pileOn(fx, t) { fx.from = t + PILE_LEAD; fx.until = fx.from + fx.total; this.lay(fx.from, fx.until, t); }
  off_pileOn(fx, t, why) { this.unlay(fx, t, why); }
  on_whammyBomb(fx) { fx.boom = false; }
  off_whammyBomb(fx, t, why) {
    const s = this.s; if (why !== 'time') return;
    s.emit('boom', {}, t); s.breakStreak(t); s.rock.move(-.13, t);
  }
  on_earthquake(fx, t) { const tp = this.s.tempo; fx.bar = Math.ceil(tp.barAt(t + .5)); fx.last = fx.bar + 4; fx.until = clamp(tp.barTime(fx.last - 1) + .2, t + 4, t + 14); fx.total = fx.until - t; }
  quake(fx, t) {
    const s = this.s, d = s.tempo.barTime(fx.bar); if (t < d + .11 || fx.bar >= fx.last) return; fx.bar++;
    let any = false, stood = s.judge.holds.some(h => h.t < d - .05 && h.relT < 0);
    for (let i = lowerBound(s.notes, d - .09); i < s.notes.length && s.notes[i].t <= d + .09; i++) { const n = s.notes[i]; if (n.leader) continue; any = true; if ((n.state === HIT || n.state === HOLDING) && n.acc !== 'good') stood = true; }
    if (!any && !stood) return s.emit('aftershock', { slip: false, stood: false }, t);
    if (!stood) { s.state.streak = Math.max(0, s.state.streak - SCORE.step); s.refreshMult(t); }
    s.emit('aftershock', { slip: !stood, stood }, t);
  }
  on_difficultyUp(fx, t) {
    const s = this.s; fx.from = t + UP_LEAD; fx.until = fx.from + fx.total; fx.hits = fx.seen = 0;
    const next = NEXT[s.difficulty], pool = next && s.rawNotes(next), here = s.rawNotes(s.difficulty), cut = (a) => a.filter(n => n.t >= fx.from && n.t < fx.until);
    let raw = pool ? cut(pool) : []; const old = cut(here); if (raw.length <= old.length) raw = doubled(old, { minGap: .1 });
    if (raw.length) { s.replaceNotes(fx.from, fx.until, buildNotes(raw), t); if (this.on.laneSwap || this.on.brokenString || this.on.pileOn) this.lay(fx.from, fx.until, t); }
  }
  off_difficultyUp(fx, t) { if (fx.seen >= 4 && fx.hits / fx.seen >= .8) { this.s.rock.move(.12, t); this.s.emit('counter', { id: 'difficultyUp' }, t); } }
  do_pickpocket(t) {
    const s = this.s, st = s.state;
    if (st.streak >= 50) { s.emit('sabotageBlocked', { id: 'pickpocket', by: 'streak' }, t); return 'blocked'; }
    const id = st.powers[0]?.id; let loot;
    if (id) { s.shiftPowers(0); loot = { power: id }; }
    else if (s.villainy.meter >= .1 && !s.villainy.active && !s.link?.starGain) { const x = Math.min(.25, s.villainy.meter); s.villainy.setMeter(s.villainy.meter - x, t); loot = { star: x }; }
    else { const pts = -s.score.flat(-Math.min(2500, s.score.raw * .02)); s.syncScore(); loot = { points: pts }; }
    s.emit('stolen', loot, t); s.link?.stolen?.(s, loot, t); return true;
  }
}
