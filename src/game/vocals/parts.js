import { clamp } from '../../core/math.js';
import { FEVER, SCORE } from '../constants.js';
import { Effects } from '../effects.js';
import { MODIFIERS, resolveModifiers } from '../modifiers.js';
import { POWERS } from '../powers.js';
import { Rock } from '../rock.js';
import { Score } from '../scoring.js';
import { VOCAL_SCORE } from './tuning.js';

/** What a flawless singer earns with no Villainy and no bonus: the yardstick for stars, like Par on strings. The multiplier climbs with every line. */
export class LinePar {
  constructor() { this.total = 0; this.streak = 0; }
  add(l) { this.streak++; l.par = Math.round(VOCAL_SCORE.par * SCORE.note * l.count * Math.min(SCORE.cap, 1 + Math.floor(this.streak / VOCAL_SCORE.streakStep)) * (l.fever >= 0 ? FEVER.par : 1)); this.total += l.par; }
}
export class VocalScore extends Score { reset() { super.reset(); this.parts.freestyle = 0; } }
/** The crowd counts seconds of singing, not lines: a long line weighs more than a short one. */
export class LineRock extends Rock {
  setDensity() {
    const s = this.s, r = s.rules; let sec = 0; for (const l of s.notes) sec += l.end - l.t; const mean = clamp(sec / Math.max(1, s.notes.length), 1, 8);
    this.density = 1 / mean; this.perMiss = clamp(.5 * mean / r.fail, .02, .2); this.perHit = this.perMiss * (1 - r.even) / r.even; this.cap = .1; this.budgetMax = this.budget = this.perMiss * 2.4;
  }
  hit(acc, t, streak, size = 1) { const was = this.perHit; this.perHit = was * size; super.hit(acc, t, Math.min(30, streak * 4)); this.perHit = was; }
}

/** Sabotages that mean something to a singer. Hits are lines here, so two good ones do what fourteen notes do on a neck. */
const HP = { ampFire: 2, stageFright: 2 }, NOT_HERE = new Set(['laneSwap', 'brokenString', 'pileOn', 'whammyBomb', 'difficultyUp', 'earthquake', 'rustyStrings', 'timeHeist', 'chainLightning', 'overload', 'magnet']);
export const canSuffer = (id) => POWERS[id]?.kind === 'battle' && !NOT_HERE.has(id);
export class VocalEffects extends Effects {
  can(id, t) { return !NOT_HERE.has(id) && super.can(id, t); }
  start(id, t, o) { const ok = super.start(id, t, o), fx = this.on[id]; if (ok && fx && HP[id]) fx.hp = fx.hpMax = HP[id]; return ok; }
  /** A bet of ten seconds is a line or two. */
  off_doubleOrNothing(fx, t, why) { if (why !== 'lost' && fx.hits >= 1) fx.hits = Math.max(6, fx.hits); super.off_doubleOrNothing(fx, t, why); }
}

/** Contracts a singer can sign, in a singer's words. Anything about lanes, frets and strumming is left out. */
export const VOCAL_LEFT_OUT = ['mirror', 'shuffle', 'chaos', 'lefty', 'noHopo', 'allTaps', 'doubleNotes', 'openSeason', 'heldHostage', 'heavyHands', 'emptyPockets', 'fadeIn'];
const words = {
  hidden: { blurb: 'The words go dark before you have to sing them. Know your lines.' }, overclock: { blurb: 'The song runs a quarter faster. Breathe when you can.' }, slowPoison: { blurb: 'A fifth slower. For learning a song you intend to make yours.' },
  perfectOnly: { name: 'Pitch Police', blurb: 'Only perfect lines count. Anything else is a miss.' }, noGoods: { blurb: 'Great lines or better. A good one is as bad as a miss.' }, looseStrings: { name: 'Shower Acoustics', blurb: 'Close to the note is close enough. Nobody has to know.' },
  noNet: { blurb: 'Miss one line and the show is over.' }, vampire: { blurb: 'The meter bleeds all night. Only good lines feed it.' }, glassJaw: { blurb: 'Every missed line hurts twice as much.' }, cleanHands: { blurb: 'No Rogue meter at all. Humiliating, but it pays.' },
};
/** Same ids, prices and icons as MODIFIERS, for menus that show a singer's choices. */
export const VOCAL_MODIFIERS = Object.fromEntries(Object.values(MODIFIERS).filter(m => !VOCAL_LEFT_OUT.includes(m.id)).map(m => [m.id, Object.freeze({ ...m, ...words[m.id] })]));
/** Same shape as resolveModifiers(). What a singer cannot sign is reported in `dropped` with because: 'vocals'. */
export function resolveVocalModifiers(ids = []) { const out = resolveModifiers(ids.filter(id => !VOCAL_LEFT_OUT.includes(id))); for (const id of ids) if (VOCAL_LEFT_OUT.includes(id)) out.dropped.push({ id, because: 'vocals' }); return out; }
