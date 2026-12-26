import { rng } from '../core/rng.js';
import { clamp, lerp } from '../core/math.js';
import { KIND, NS } from '../core/types.js';
import { POWERS } from './powers.js';
import { topLane } from './notes.js';
import { bossById } from './bosses.js';

/**
 * How a rival plays, on top of raw skill. All fields are optional.
 * rush: seconds ahead of the beat when excited (negative drags) · sections: miss chance multiplier per section kind ·
 * nerves: extra misses on long streaks · clutch: miss multiplier when nearly beaten · streaky: how much form wanders ·
 * show: how much whammy and flourish · hoard: 0 fires powers at once, 1 sits on them until every pocket is full ·
 * star: 'instant' | 'smart' | 'late' · spite: seconds until a sabotage is answered
 */
export const PERSONALITIES = {
  steady:   { name: 'Session Player', blurb: 'No tricks, no smile, no mistakes worth mentioning.', streaky: .3, show: .3, hoard: .3, star: 'smart' },
  rusher:   { name: 'Rusher', blurb: 'Plays ahead of the beat the moment it gets loud.', rush: .016, sections: { drop: 1.5, build: 1.3 }, streaky: .6, show: .4, hoard: .1, star: 'instant' },
  dragger:  { name: 'Dragger', blurb: 'Always arrives. Never on time.', rush: -.014, sections: { solo: 1.3 }, streaky: .4, show: .2, hoard: .5, star: 'late' },
  choker:   { name: 'Choker', blurb: 'Flawless until somebody is looking.', sections: { solo: 3, drop: 1.6 }, nerves: 1.6, streaky: .8, show: .3, hoard: .4, star: 'late' },
  showboat: { name: 'Showboat', blurb: 'Would rather look good than hit the note.', sections: { chorus: 1.7, intro: 1.4, solo: .7 }, streaky: .5, show: 1, hoard: 0, star: 'instant', spite: 2 },
  hoarder:  { name: 'Hoarder', blurb: 'Saves everything for a moment that never comes.', streaky: .3, show: .2, hoard: 1, star: 'late' },
  clutch:   { name: 'Closer', blurb: 'The worse it looks, the better they play.', clutch: .35, sections: { intro: 1.4, outro: .5 }, streaky: .5, show: .5, hoard: .6, star: 'smart', spite: 1 },
  machine:  { name: 'Machine', blurb: 'Practised this song eleven hours a day since the age of four.', streaky: 0, show: 0, hoard: .2, star: 'smart', nerves: 0 },
};
const holdEndOf = (n) => { let e = n.holdEnd; if (n.mates) for (const m of n.mates) e = Math.max(e, m.holdEnd); return e; };
const LEAD = .22, THINK = 1 / 8;
/** Operations a robot drummer has to translate. */
export const OPS = { WHAMMY: 3, PRESS: 5 };
const FRET = 0, STRUM = 1, ENSURE = 2, WHAMMY = 3, LIFT = 4, PRESS = 5, UNPRESS = 6;

/**
 * Plays a GameSession through its public input(), the way a person would: fingers move first, then the pick. skill 1 is
 * flawless and exact to the sample. Drive it with update(songTime) before session.update(songTime); like the session, it
 * works on event times and does not care about the frame rate. `id` of a Hero fills in skill, personality and (in a Battle) attacks.
 */
export class Rival {
  constructor({ session, id, skill, personality, seed = 1, rollRate, target = null, guards = 0 }) {
    if (session.drums && new.target === Rival) return new session.drums.Robot(arguments[0]);   // same interface, other instrument
    const boss = this.boss = id ? bossById(id) : null; skill ??= boss?.skill ?? .7; personality ??= boss?.personality ?? 'steady'; session.rival = this; if (session.owner) session.owner.rivals[session.owner.sessions.indexOf(session)] = this;
    this.s = session; this.view = {}; this.skill = skill; this.guards = guards; this.p = typeof personality === 'string' ? PERSONALITIES[personality] || PERSONALITIES.steady : personality; this.target = target;
    this.r = rng(`rival:${seed}:${session.seed}`); this.rollRate = rollRate ?? lerp(5, 11, clamp(skill));
    this.reset();
  }
  reset() {
    this.q = []; this.i = this.s.front; this.held = 0; this.whammy = 0; this.lastStrumT = -9; this.strumDir = 1; this.prevT = -9; this.seq = 0; this.plannedMask = 0; this.sustained = []; this.form = 0; this.formT = 0;
    this.k = Math.ceil((this.s.now) / THINK); this.lootT = -1; this.starT = -1; this.hurtT = -1; this.busyUntil = -9; this.ev = { player: this.s.player, time: 0 };
  }
  update(T) {
    const s = this.s, q = this.q; if (s.owner && !s.owner.running) return;   // the pair moves its rivals itself
    for (;;) {
      let n = s.notes[this.i]; while (n && (n.leader || n.state !== NS.PENDING)) n = s.notes[++this.i];
      const tn = n ? n.t - LEAD : Infinity, tq = q.length ? q[0].t : Infinity, tk = this.k * THINK, t = Math.min(tn, tq, tk);
      if (!(t < T) || s.done || s.state.failed) return;
      if (tq === t) this.exec(q.shift());
      else if (tn === t) { s.advance(t); this.i++; if (n.state === NS.PENDING) this.plan(n, s.notes, t); }
      else { this.k++; s.advance(t); this.think(t); }
    }
  }

  // ---- hands ----
  push(t, op, a = 0, note = null) { const q = this.q; let i = q.length; while (i > 0 && q[i - 1].t > t) i--; q.splice(i, 0, { t, op, a, note }); }
  send(type, t, props) { const e = this.ev; e.type = type; e.time = t * 1000; if (props) Object.assign(e, props); this.s.input(e, t); }
  setMask(m, t) {
    for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 5; l++) {   // new fingers land before old ones lift
      const want = m >> l & 1, has = this.held >> l & 1; if (want === has || (pass === 0) !== (want === 1)) continue;
      this.held ^= 1 << l; this.send('fret', t, { lane: l, down: want === 1, mask: this.held });
    }
  }
  pick(t) { this.strumDir = -this.strumDir; this.lastStrumT = t; this.send('strum', t, { dir: this.strumDir }); }
  exec(o) {
    const { t, op, a, note } = o;
    if (op === FRET) this.setMask(a, t);
    else if (op === STRUM) { if (!note || note.state === NS.PENDING || note.state === NS.HOLDING && note.kind === KIND.ROLL) this.pick(t); }
    else if (op === ENSURE) { if (note.state === NS.PENDING) this.pick(t); }
    else if (op === WHAMMY) { this.whammy = a; this.send('whammy', t, { value: a }); }
    else if (op === LIFT) { if (a === this.seq) this.setMask(0, t); }
    else if (op === PRESS) { if (this.held >> a & 1) { this.held ^= 1 << a; this.send('fret', t, { lane: a, down: false, mask: this.held }); } this.held |= 1 << a; this.send('fret', t, { lane: a, down: true, mask: this.held }); }
    else if (op === UNPRESS && this.held >> a & 1 && !(this.plannedMask >> a & 1)) { this.held ^= 1 << a; this.send('fret', t, { lane: a, down: false, mask: this.held }); }
  }

  // ---- head ----
  /** Chance of botching this note, before skill. 1 is an ordinary note. */
  awkward(n, gap) {
    const s = this.s, p = this.p, v = this.view, sec = s.sections[n.section]; let d = .55 + (n.count - 1) * .3;
    if (gap < .3) d += (.3 - gap) * 4; if (n.mask && this.plannedMask) d += Math.max(0, Math.abs(topLane(n.mask) - topLane(this.plannedMask)) - 1) * .2; if (n.mask & 16) d += .15;
    if (n.kind === KIND.HOPO || n.kind === KIND.TAP) d *= .8; if (n.kind === KIND.ROLL) d *= .4;
    d *= p.sections?.[sec?.kind] ?? 1; if (p.nerves && s.state.streak > 40) d *= 1 + p.nerves * Math.min(1, (s.state.streak - 40) / 80);
    if (p.clutch && s.state.rock < .3) d *= p.clutch;
    return d * (1 + v.blackout * .9 + v.quake * .5 + v.swap * .8 + v.fire * .15 + v.ringing * .25) * Math.max(.2, 1 + this.form * (p.streaky ?? .3));
  }
  gauss() { const r = this.r; return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
  plan(n, notes, now) {
    const s = this.s, r = this.r; s.fx.view(this.view, now);   // state.view belongs to the frame, this has to be the simulation's
    const t = n.t, gap = t - this.prevT, sure = this.skill >= 1; let off = 0, wrong = 0, skip = false;
    if (!sure) {
      while (this.formT < t) { this.form = clamp(this.form * .9 + this.gauss() * .35, -1, 1.6); this.formT += 2; }
      const w = 1 - this.skill, energy = s.sections[n.section]?.energy ?? .5, sd = (.004 + .03 * w ** .9) * (1 + this.view.blackout * .4 + this.view.quake * .4);
      off = this.gauss() * sd - (this.p.rush || 0) * (.4 + energy) * Math.min(1, w * 2.5);
      if (r() < Math.min(.9, .5 * w ** 1.4 * this.awkward(n, gap))) { const k = r(); if (k < .6) skip = true; else if (k < .85) wrong = 1; else off = s.win + r.range(.01, .04); }
    }
    this.prevT = t; const seq = ++this.seq;
    // sustains that are still ringing when this note arrives keep their fingers
    let keep = 0, free = -9; const sus = this.sustained; for (let i = sus.length - 1; i >= 0; i--) { if (sus[i].holdEnd > t + .004) keep |= sus[i].lanes; else { free = Math.max(free, sus[i].holdEnd); sus.splice(i, 1); } }
    let m = n.mask; if (wrong) m = m ? (m & 16 ? m >> 1 : m << 1) || 1 : 1 << r.int(0, 2); m |= keep;
    this.plannedMask = m; if (skip && r() < .5) return;   // froze
    const hit = Math.max(now, t + off), tapped = n.kind === KIND.HOPO || n.kind === KIND.TAP;
    if (tapped && (sure || r() < .8)) { this.push(hit, FRET, m, n); if (!skip) this.push(hit, ENSURE, 0, n); }
    else {
      let move = hit - Math.min(sure ? .045 : .03 + r() * .05, gap * .45); if (free > move) move = Math.min(free, hit - .002);
      this.push(Math.max(now, move), FRET, m, n); if (!skip) this.push(hit, STRUM, 0, n);
    }
    if (skip || wrong) return;
    let end = hit;
    if (n.kind === KIND.ROLL) { const step = 1 / this.rollRate; for (let x = hit + step; x < n.holdEnd - .012; x += sure ? step : step * r.range(.85, 1.2)) this.push(x, STRUM, 0, n); end = n.holdEnd; }
    else if ((end = holdEndOf(n)) > t) {
      const drop = !sure && r() < (1 - this.skill) * .22 * this.awkward(n, 1); if (drop) end = t + (end - t) * r.range(.35, .85);
      else { if (n.dur > 0) sus.push(n); if (n.mates) for (const x of n.mates) if (x.dur > 0) sus.push(x); }
      if ((n.ph >= 0 && (sure || r() < .35 + this.skill * .6)) || r() < (this.p.show || 0) * .6) { let up = true; for (let x = hit + .12; x < end - .06; x += .085) { this.push(x, WHAMMY, up ? .55 + .3 * r() : .1); up = !up; } this.push(end, WHAMMY, 0); }
    }
    for (const x of sus) end = Math.max(end, x.holdEnd);
    this.push(end + .03, LIFT, seq);
  }
  think(t) {
    this.s.sync(); const s = this.s, st = s.state, p = this.p, sec = s.sections[Math.max(0, s.peek()?.section ?? 0)], hot = sec && (sec.kind === 'chorus' || sec.kind === 'drop' || sec.kind === 'solo') || st.fever > 0;
    if (st.starReady) {
      if (this.starT < 0) this.starT = t; const wait = t - this.starT, cursed = s.fx.sabotages > 0;
      const go = p.star === 'instant' ? wait > .4 : p.star === 'late' ? st.starMeter > .97 || wait > 30 : (hot && wait > .3) || st.starMeter > .95 || wait > 22;
      if (go || st.rock < .22 || (cursed && this.skill > .6 && wait > .5)) this.send('star', t); 
    } else this.starT = -1;
    if (st.powers[0]) {
      if (this.lootT < 0) this.lootT = t; const id = st.powers[0].id, full = st.powers.every(Boolean), wait = t - this.lootT, hoard = p.hoard ?? .3;
      const revenge = this.hurtT >= 0 && p.spite && t - this.hurtT > p.spite;
      if (full || revenge || wait > 1 + hoard * 30 || (wait > .6 && hoard < .8 && this.wants(id, hot))) { this.send('power', t); this.lootT = -1; this.hurtT = -1; }
    } else this.lootT = -1;
    const o = s.fx.on, react = lerp(1.1, .35, clamp(this.skill));
    if (o.brokenString && t - o.brokenString.t > react) { this.push(t + .01, PRESS, o.brokenString.lane); this.push(t + .055, UNPRESS, o.brokenString.lane); }
    if (o.whammyBomb && t - o.whammyBomb.t > react && t >= this.busyUntil) { this.busyUntil = t + .24; this.push(t + .01, WHAMMY, .95); this.push(t + .12, WHAMMY, 0); }
    if (this.hurtT < 0 && s.fx.sabotages) this.hurtT = t;
  }
  /** Is this a good moment for that power? */
  wants(id, hot) {
    const st = this.s.state, foe = this.target?.state;
    if (POWERS[id].kind === 'battle') return hot || (foe && (foe.streak >= 25 || foe.starActive));
    if (id === 'bloodsucker' || id === 'ironStreak' || id === 'shadowClone') return st.rock < .45 || st.streak > 30;
    return hot;
  }
}
