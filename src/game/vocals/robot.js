import { clamp } from '../../core/math.js';
import { rng } from '../../core/rng.js';
import { NS } from '../../core/types.js';
import { PERSONALITIES } from '../rival.js';

const HZ = 100, VIBRATO = 5.4;
/**
 * A singer made of numbers: sends the frames a microphone would, through session.frame(). Same handles as Rival (update, skill, personality, s), so a band can
 * put one behind any empty microphone, and the tests can sing with it. skill 1 is flawless. `ear` = {delay, jitter}: how late the frames arrive, in seconds;
 * `shift`: semitones this voice sits above or below the tune (12 = an octave up); `shouts`: fires Villainy by shouting instead of pressing a button.
 */
export class RobotSinger {
  constructor({ session, skill = .8, personality = 'steady', seed = 1, ear = null, shift = 0, way = 0, shouts = false }) {
    this.s = session; this.skill = skill; this.p = typeof personality === 'string' ? PERSONALITIES[personality] || PERSONALITIES.steady : personality; this.r = rng(`singer:${seed}:${session.seed}`); this.ear = ear; this.shift = shift; this.wayI = way; this.shouts = shouts; this.boss = null; session.rival = this;
    if (session.owner?.rivals) session.owner.rivals[session.owner.sessions.indexOf(session)] = this; this.reset();
  }
  reset() { this.k = Math.ceil(this.s.now * HZ); this.i = this.s.front; this.line = null; this.toneI = 0; this.starT = -1; this.shoutAt = -9; this.wob = 0; this.mail = []; this.air = 0; this.form = 0; this.f = { t: 0, player: this.s.player, midi: 0, clarity: .95, level: 0, onset: 0, voiced: false }; }
  gauss() { const r = this.r; return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
  update(T) { const s = this.s; if (s.owner && !s.owner.running) return; for (; this.k / HZ < T; this.k++) { const t = this.k / HZ; if (this.k % 25 === 0) this.think(t); this.sing(t); this.deliver(t); } }
  deliver(t) { const M = this.mail; while (M.length && M[0].at <= t) { const m = M.shift(); this.s.frame(m.f, m.f.t0); } }
  send(t) {
    const f = this.f; if (!this.ear) { f.t = t * 1000; this.s.frame(f, t); return; }
    const at = t + this.ear.delay + this.r() * (this.ear.jitter || 0), M = this.mail; let i = M.length; while (i > 0 && M[i - 1].at > at) i--; M.splice(i, 0, { at, f: { ...f, t: t * 1000, t0: t } });
  }
  /** How this line will go: late or early, sharp or flat, forgotten or not. */
  prepare(l) {
    const w = 1 - this.skill, r = this.r, way = l.ways[Math.min(this.wayI, l.ways.length - 1)], sec = this.s.sections[l.section], hard = (this.p.sections?.[sec?.kind] ?? 1) * (this.p.nerves && this.s.state.streak > 8 ? 1 + this.p.nerves * .4 : 1);
    this.form = clamp(this.form * .7 + this.gauss() * .4, -1, 1.5); const wk = w * hard * Math.max(.4, 1 + this.form * (this.p.streaky ?? .3)), sung = way.tones.filter(x => !x.spoken), mean = sung.reduce((a, x) => a + x.midi, 0) / Math.max(1, sung.length);
    const off = w > 0 ? this.gauss() * (.04 + 1.7 * wk ** 1.4) : 0, late = w > 0 ? wk * .07 + this.gauss() * .06 * wk - (this.p.rush || 0) * wk * 2 : 0, gone = w > 0 && r() < .35 * wk ** 2.4;
    return { l, gone, tones: way.tones.map((x, i) => { const skip = gone || (w > 0 && r() < .28 * wk ** 1.8), a = x.t + late + (w > 0 ? this.gauss() * (.008 + .05 * wk) : 0); return { x, skip, a: i ? a : Math.max(x.t - .1, a), b: x.end + late * .6 - .01, off: x.spoken ? this.gauss() * 2 : off + (w > 0 ? this.gauss() * (.05 + 1.15 * wk ** 1.15) : 0) - (x.midi - mean) * .35 * wk ** 2, scoop: w > 0 && r() < .45 ? -r.range(.6, 2.2) : 0, buzz: w > 0 && x.dur > .12 ? r.range(.01, .05) : 0, vib: x.dur > .45 ? r.range(.15, .55) : 0, loud: .42 + .12 * r() }; }) };
  }
  sing(t) {
    const s = this.s, L = s.notes, f = this.f; while (this.i < L.length && (L[this.i].end + .25 < t || (L[this.i].state !== NS.PENDING && !L[this.i].auto))) this.i++;
    if (this.line === null || this.line.l !== L[this.i]) { const l = L[this.i]; if (l && t > l.t - .35) { this.line = this.prepare(l); this.toneI = 0; } else if (!l || this.line === null || this.line.l.end + .25 < t) this.line = null; }
    f.voiced = false; f.midi = 0; f.level = .02; f.onset = 0; f.clarity = .2; const T = this.line?.tones;
    if (t < this.shoutAt + .32 && t >= this.shoutAt) { f.level = .98; f.onset = t - this.shoutAt < .02 ? 1 : 0; f.voiced = true; f.clarity = .6; f.midi = 66 + this.shift; this.send(t); return; }
    if (T) {
      while (this.toneI + 1 < T.length && T[this.toneI + 1].a <= t) this.toneI++; const q = T[this.toneI], dt = t - q.a;
      if (dt >= 0 && t < q.b && !q.skip) {
        f.level = q.loud; f.onset = dt < .015 && !(q.x.join && !q.x.spoken) ? .9 : 0; this.wob = this.wob * .92 + (this.skill < 1 ? this.gauss() * .03 : 0);
        if (dt >= q.buzz) { f.voiced = true; f.clarity = .93; f.midi = q.x.spoken ? 52 + this.shift + q.off + Math.sin(t * 3) * 2 : q.x.pitchAt(Math.min(q.x.end, Math.max(q.x.t, t))) + this.shift + q.off + q.scoop * Math.exp(-dt / .07) + this.wob + (this.skill < 1 && dt > .25 ? q.vib * Math.sin(2 * Math.PI * VIBRATO * t) : 0); if (this.skill < 1 && this.r() < .012) { f.midi += this.r() < .5 ? 12 : -12; f.clarity = .5; } }
      }
    }
    this.send(t);
  }
  think(t) {
    const s = this.s, st = s.state, sec = s.sections[Math.max(0, s.peek()?.section ?? 0)], hot = sec && (sec.kind === 'chorus' || sec.kind === 'drop') || st.fever > 0; s.sync(); if (!st.starReady) { this.starT = -1; return; }
    if (this.starT < 0) this.starT = t; const wait = t - this.starT, go = this.p.star === 'instant' ? wait > .4 : this.p.star === 'late' ? st.starMeter > .97 || wait > 30 : (hot && wait > .3) || st.starMeter > .95 || wait > 20; if (!go && st.rock > .25) return;
    if (!this.shouts) s.input({ type: 'star', player: s.player, time: t * 1000 }, t); else if (t > this.shoutAt + 1.5 && s.judge.gapAt(t + .1) && s.judge.gapAt(t + .35)) this.shoutAt = t + .1;
  }
}
