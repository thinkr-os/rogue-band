/**
 * Every number that decides how the game feels. Times are chart seconds at rate 1 (the session scales the human ones by
 * its base rate, so a 1.25x song keeps the same physical window).
 */
/** Simulation grid. All continuous rules run on ticks at k*STEP, never on frames: that is what makes the engine frame-rate independent. */
export const STEP = 1 / 200;
/** update(t) only simulates up to t-LATE, so an input that reaches us a few ms after the frame it belongs to is still judged fairly. */
export const LATE = .015;

export const HIT = {
  perfect: .022, great: .045,
  strumLead: .05,       // strum first, frets up to this much later
  fretLag: .05,         // frets left the right shape up to this long before the strum
  gripMin: .025,        // ... and only if that shape was a real grip, not a finger passing through
  tapGrace: .09,        // a strum this soon after a note was tapped belongs to that note
  bounce: .02,          // two strum contacts closer than this are one physical strum
  preFret: .35,         // a HOPO/tap fretted this early still sounds when its time comes
  armDelay: .02,        // pre-fretted notes wait this long after their time so a strummer keeps the exact timing
  ghosts: 4,            // wrong taps tolerated per HOPO/tap before it wants a strum
  skipMargin: .015, biasMax: .04, biasRate: .25,
  noodle: 1.1,          // strumming further than this from any note is free
  rollTail: .16, rollHead: .2,
};
export const HOLD = { refret: .12, endMin: .05, endMax: .12, endFrac: .3, openMax: .25 };

/** window: strum window. fail: seconds of missing everything that empties a half-full meter. even: accuracy at which the meter stands still. */
export const RULES = {
  beginner: { window: .085, fail: 16, even: .40, runLen: [3, 4], parRate: 5 },
  easy:     { window: .080, fail: 12, even: .52, runLen: [4, 5], parRate: 6 },
  medium:   { window: .075, fail: 9.5, even: .60, runLen: [4, 6], parRate: 7 },
  hard:     { window: .070, fail: 7.5, even: .66, runLen: [5, 8], parRate: 8 },
  expert:   { window: .066, fail: 6.5, even: .70, runLen: [6, 10], parRate: 9 },
};

export const SCORE = {
  note: 50, tick: 5, ticksPerBeat: 5,   // a held beat is worth half a note per lane
  perfect: 10, great: 5, good: 0,       // precision bonus per lane
  roll: 30, rollKnee: 6,                // points of the first strum, strums per second at which the value has halved
  step: 10, cap: 4,
  /** Star thresholds as fractions of a perfect run without Villainy, precision or powers. */
  stars: [.05, .13, .26, .48, .76],
};
export const STAR = { phrase: .25, ready: .5, bars: 8, whammyPerBeat: .045, whammyHold: .32, rockGain: 2.2, rockLoss: .6 };
export const FEVER = { beats: 16, min: 6, max: 14, chargeBeats: 8, lo: 1.25, hi: 2, par: 1.6, starPerHit: .004, rockLoss: .5 };
export const ROCK = { start: .5, overstrum: .45, red: .28, green: .66, hyst: .025, burst: 1.6, acc: { perfect: 1.15, great: 1, good: .8 } };
/** Mashing. Every stray strum or fret adds 1 heat, `cool` drains per second. At `at` the crowd stops paying: hits are worth half, no precision, no rock. */
export const FLAIL = { at: 6, cool: 4, cap: 8, pay: .5 };
export const SLOTS = 3;
/** Hooks for perks (Heist), shop gear and challenge modes. Pass any subset as `tuning` to GameSession. Multipliers default to 1, additions to 0. */
export const TUNING = {
  window: 1, scoreMult: 1, multCap: 0, streakStep: 0,      // multCap +1 => 5x; streakStep -2 => a new multiplier every 8 notes
  starGain: 1, starDrain: 1, starStart: 0, whammyGain: 1,
  rockGain: 1, rockLoss: 1, rockStart: null, overstrumLoss: 1,
  lootRate: 1, powerDuration: 1, slots: SLOTS, feverBonus: 0, feverLength: 1,
  sustain: 1, roll: 1, precision: 1, shields: 0,           // shields: misses forgiven outright, per song
  guardWindow: 1, guardEase: 0,                            // block notes: how much wider their Perfect is, how many fingers fewer
  sabotageResist: 0,                                       // 0..1 shortens sabotages on you
};
