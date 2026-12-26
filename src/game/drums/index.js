import { ACCENT, AIM, AUTO_KICK, DRUM_RULES, GRACE, GRACE_MAX, STRAY, TIMING } from './tuning.js';
import { buildDrumNotes, laneOf } from './notes.js';
import { DrumJudge } from './judge.js';
import { DrumEffects, DrumLoot, DrumVillainy } from './effects.js';
import { resolveDrumModifiers } from './mods.js';
import { drumResults } from './results.js';
import { RobotDrummer } from './robot.js';
/**
 * Drums inside GameSession. session.js asks `session.drums` for its parts when the track is 'drums' and leaves everything else alone:
 *   new GameSession({ chart, track: 'drums', difficulty, assist: { aim: 'loose'|'normal'|'strict', autoKick }, tuning: { grace: seconds } })
 * Feed it {type:'hit'} events with the song time of the strike itself, however late they arrive.
 */
class DrumPart {
  constructor(session, { assist, tuning }) { this.s = session; this.rules = DRUM_RULES; this.timing = TIMING; this.aim = AIM[assist.aim] || AIM.loose; this.kickHelp = !!assist.autoKick; this.grace = clampGrace(tuning.grace ?? GRACE); }
  resolveModifiers = resolveDrumModifiers; buildNotes = buildDrumNotes; Judge = DrumJudge; Effects = DrumEffects; Villainy = DrumVillainy; Loot = DrumLoot; Robot = RobotDrummer;
  flailPay = STRAY.pay;
  get autoKick() { return this.kickHelp || !!this.s.modRules.autoKick; }
  /** Score factor of the help the player asked for. (Ghost Foot already has its price.) */
  get mult() { return this.kickHelp && !this.s.modRules.autoKick ? AUTO_KICK : 1; }
  /** What a miss leaves of the multiplier: one step less, instead of nothing. A camera loses a hit now and then, and that must not cost the song. */
  carry(streak, carry, step, cap) { return Math.max(0, Math.min(cap - 1, Math.floor((streak + carry) / step)) - 1) * step; }
  /** Extra points for hard accents and measured aim. */
  bonus(n) {
    const h = this.s.judge.cur; n.rescued = n.paidAccent = false; if (n.how !== 'hit' || !h) return 0; let p = 0; if (n.accent && h.velocity >= ACCENT.hit) { p += ACCENT.bonus; n.paidAccent = true; this.s.state.accents++; }
    if (h.lane !== laneOf(n)) n.rescued = true; else if (h.aim) p += this.aim.bonus; return p;
  }
  /** Extra fields of the `hit` event. struck: a `strike` event for this note went out before. */
  extra(n) { return { lane: laneOf(n), velocity: n.velocity, limb: n.limb, accent: !!n.paidAccent, assisted: !!n.rescued, struck: n.shown }; }
  finish(r) { return drumResults(this.s, r); }
}
export const clampGrace = (g) => Math.min(GRACE_MAX, Math.max(0, +g || 0));
export const drumPart = (session, opts) => new DrumPart(session, opts);

export { AIM, ACCENT, DRUM_RULES, GRACE, TIMING, graceFor } from './tuning.js';
export { DRUM_MODIFIERS, DRUM_POWERS, LEFT_OUT, resolveDrumModifiers } from './mods.js';
export { buildDrumNotes, laneOf } from './notes.js';
export { DrumKeys, DRUM_KEYS } from './keys.js';
export { RobotDrummer, CAMERA } from './robot.js';
export { Late } from './late.js';
