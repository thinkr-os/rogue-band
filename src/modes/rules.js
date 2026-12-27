import { SCORE, SLOTS, ROCK } from '../game/constants.js';
/**
 * RULES: the vocabulary perks, house rules, heat and party handicaps are written in.
 *
 * A source is { id, name, text, mods?, triggers?, stacks? }; combineRules() folds any number of them into one flat object. Neutral values are
 * the defaults below, so a missing key changes nothing. Part of it is plain GameSession `tuning` (toTuning), the rest is done by attach.js
 * through the session's events and public methods.
 *
 * op: 'mul' values multiply together, 'add' values add up, 'max' keeps the largest, 'list' concatenates.
 */
export const RULES = {
  // scoring
  scoreMult:      { op: 'mul', def: 1, text: 'all score' },
  perfectScore:   { op: 'mul', def: 1, text: 'score from Perfect hits' },
  chordScore:     { op: 'mul', def: 1, text: 'score from chords' },
  hopoScore:      { op: 'mul', def: 1, text: 'score from HOPOs and taps' },
  sustainScore:   { op: 'mul', def: 1, text: 'score from held notes' },
  rollScore:      { op: 'mul', def: 1, text: 'score from Shred Rolls' },
  feverScore:     { op: 'mul', def: 1, text: 'score during a drop Fever' },
  feverTime:      { op: 'mul', def: 1, text: 'length of a drop Fever' },
  // streak and multiplier
  multCapAdd:     { op: 'add', def: 0, text: 'maximum multiplier' },
  streakStep:     { op: 'mul', def: 1, text: 'notes needed per multiplier step' },
  startStreak:    { op: 'add', def: 0, text: 'streak at the start of the song' },
  streakKeep:     { op: 'max', def: 0, text: 'of the streak kept after a miss', pct: true },
  forgive:        { op: 'add', def: 0, text: 'misses forgiven per song' },
  // Villainy
  starStart:      { op: 'add', def: 0, text: 'Rogue meter at the start of the song', pct: true },
  starGain:       { op: 'mul', def: 1, text: 'Rogue from every source' },
  whammyGain:     { op: 'mul', def: 1, text: 'Rogue from whammying held notes' },
  starDrain:      { op: 'mul', def: 1, text: 'speed at which the Rogue meter burns' },
  starMult:       { op: 'add', def: 0, text: 'multiplier while you are Rogue' },
  // rock meter
  rockStart:      { op: 'add', def: 0, text: 'rock meter at the start', pct: true },
  rockGain:       { op: 'mul', def: 1, text: 'rock meter gained per hit' },
  rockDrain:      { op: 'mul', def: 1, text: 'rock meter lost per miss' },
  secondLife:     { op: 'add', def: 0, text: 'rescues when the rock meter hits red' },
  // timing
  windowMult:     { op: 'mul', def: 1, text: 'hit window' },
  perfectWindow:  { op: 'mul', def: 1, text: 'Perfect window' },
  // powers
  lootOdds:       { op: 'mul', def: 1, text: 'powers hidden in the notes' },
  slotsAdd:       { op: 'add', def: 0, text: 'power slots' },
  powerTime:      { op: 'mul', def: 1, text: 'length of powers' },
  powerSave:      { op: 'max', def: 0, text: 'chance that a fired power is not used up', pct: true },
  startPowers:    { op: 'list', def: [], text: 'powers in hand at the start' },
  sabotageResist: { op: 'max', def: 0, text: 'shorter sabotages', pct: true },
  sabotageProof:  { op: 'max', def: 0, text: 'immunity to attacks', pct: true },
  // block notes
  guardWindow:    { op: 'mul', def: 1, text: 'Perfect window on shield chords' },
  guardEase:      { op: 'add', def: 0, text: 'fingers fewer on shield chords' },
};
/**
 * Triggers: { on, every?, do, amount?, power? }
 *   on:  'streak' (each `every` notes of streak) | 'phrase' (phrase completed) | 'starOn' | 'starOff' | 'power' (a power was fired) |
 *        'drop' | 'perfects' (each `every` Perfects in a row) | 'sustain' (held to its end) | 'roll' (roll finished) | 'red' (rock meter enters the red) |
 *        'block' (an attack was stopped) | 'rebound' (it went back to whoever sent it; counts as a block too)
 *   do:  'score' (amount * current multiplier) | 'star' (meter +amount) | 'rock' (meter +amount) | 'power' (bank `power` or 'random') |
 *        'forgive' (+amount forgiven misses) | 'streak' (+amount)
 */
export const TRIGGER_ON = ['streak', 'phrase', 'starOn', 'starOff', 'power', 'drop', 'perfects', 'sustain', 'roll', 'red', 'block', 'rebound'];
export const TRIGGER_DO = ['score', 'star', 'rock', 'power', 'forgive', 'streak'];

export const neutralRules = () => { const o = { triggers: [] }; for (const k in RULES) o[k] = RULES[k].op === 'list' ? [] : RULES[k].def; return o; };

export function combineRules(sources = []) {
  const out = neutralRules();
  for (const s of sources) {
    if (!s) continue; const n = s.stacks || 1;
    for (let i = 0; i < n; i++) {
      for (const k in s.mods || {}) {
        const r = RULES[k], v = s.mods[k]; if (!r) continue;
        out[k] = r.op === 'mul' ? out[k] * v : r.op === 'add' ? out[k] + v : r.op === 'max' ? Math.max(out[k], v) : out[k].concat(v);
      }
      for (const t of s.triggers || []) out.triggers.push(t);
    }
  }
  for (const k in RULES) if (typeof out[k] === 'number') out[k] = +out[k].toFixed(4);
  return out;
}

/** The part GameSession understands by itself: pass the result as `tuning`. */
export function toTuning(r) {
  return {
    window: r.windowMult, scoreMult: r.scoreMult, multCap: r.multCapAdd, streakStep: Math.max(3, Math.round(SCORE.step * r.streakStep - 1e-6)) - SCORE.step,
    starGain: r.starGain, starDrain: r.starDrain, starStart: Math.min(1, r.starStart), whammyGain: r.whammyGain, rockGain: r.rockGain, rockLoss: r.rockDrain, rockStart: r.rockStart ? Math.min(.95, Math.max(.2, ROCK.start + r.rockStart)) : null,
    lootRate: r.lootOdds, powerDuration: r.powerTime, slots: SLOTS + r.slotsAdd, feverLength: r.feverTime, sustain: r.sustainScore, roll: r.rollScore, shields: r.forgive, sabotageResist: r.sabotageResist, guardWindow: r.guardWindow * Math.max(1, r.perfectWindow), guardEase: r.guardEase, ...(r.sabotageProof ? { proof: true } : {}),
  };
}

const pct = (v) => `${v > 1 ? '+' : '-'}${Math.round(Math.abs(v - 1) * 100)}%`;
/** "+20% all score", "+1 maximum multiplier": for tooltips and the summary before a song. */
export function describeRules(rules) {
  const out = [];
  for (const k in RULES) {
    const r = RULES[k], v = rules[k]; if (v === undefined || (r.op === 'list' ? !v.length : Math.abs(v - r.def) < 1e-6)) continue;
    if (r.op === 'mul') out.push(`${pct(v)} ${r.text}`);
    else if (r.op === 'list') out.push(`${v.length} ${v.length > 1 ? r.text : r.text.replace('powers', 'power')}`);
    else if (r.pct) out.push(`${v < 0 ? '-' : r.op === 'max' ? '' : '+'}${Math.round(Math.abs(v) * 100)}% ${r.text}`);
    else out.push(`${v > 0 ? '+' : '-'}${+Math.abs(v).toFixed(2)} ${r.text}`);
  }
  return out;
}
