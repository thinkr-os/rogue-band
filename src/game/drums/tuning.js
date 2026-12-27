/**
 * Every number that decides how drums feel. Times are chart seconds at rate 1, like src/game/constants.js.
 * Nothing is touched in the air: a camera places a strike to about 15 ms (1 sigma), a person to about 25, together about 29. So Perfect is a little
 * more than one sigma, Great two, and the window three.
 */
export const TIMING = {
  perfect: .034, great: .062,
  bounce: .045,                    // a limb seen by a camera cannot strike twice within this: the second one is an echo
  skip: .015,                      // a later note has to fit this much better than an older one that still waits
  biasRate: .12, biasMax: .03,     // how late this player usually is. Only used to tell neighbouring notes apart, never to grade
  near: .06,                       // a stray hit this close to somebody's window is part of the playing
  noodle: 1.1,                     // further than this from any note: showing off
};
/** Same meaning as RULES in ../constants.js. `even` is a little lower and runs are longer, because every pad is a note of its own. */
export const DRUM_RULES = {
  beginner: { window: .125, fail: 18, even: .38, runLen: [4, 5], parRate: 5 },
  easy:     { window: .115, fail: 14, even: .48, runLen: [5, 7], parRate: 6 },
  medium:   { window: .105, fail: 11, even: .55, runLen: [6, 9], parRate: 7 },
  hard:     { window: .095, fail: 9,  even: .60, runLen: [7, 11], parRate: 8 },
  expert:   { window: .088, fail: 8,  even: .64, runLen: [8, 13], parRate: 9 },
};
/**
 * Aim assist. min: how sure the camera must be that the hand was over the pad that is due (0..1). doubt: seconds of timing a completely wrong pad
 * weighs when two notes compete for a hit. bonus: points for a hit that landed on its own pad, per note, only where aim is really measured.
 */
export const AIM = {
  loose:  { id: 'loose',  min: .005, doubt: .05, bonus: 0, name: 'Loose', blurb: 'Close counts. A hit near the pad that is due goes to that pad.' },
  normal: { id: 'normal', min: .28, doubt: .05, bonus: 3, name: 'Normal', blurb: 'Helps with real doubt only. A clean hit pays 6% extra.' },
  strict: { id: 'strict', min: 2,   doubt: 0,   bonus: 6, name: 'Strict', blurb: 'The pad you hit is the pad you get. A clean hit pays 12% extra.' },
};
/** Accents: a note this loud, struck at least this hard, pays extra. A soft hit still pays in full. */
export const ACCENT = { note: .8, hit: .6, bonus: 15 };
/**
 * Heat of a stray hit (FLAIL in ../constants.js: 6 is flailing, 4 a second drains). Four or five a second for a while is flailing; an honest beginner
 * makes about one in two seconds. pay: what a hit is worth while flailing: hitting everything all the time fails the song, and with no-fail it is worth a quarter of par and three stars at the very most.
 */
export const STRAY = { near: .9, far: 1.5, loss: .25, pay: .25 };
/** Seconds a strike may take to reach the judge. The soundcheck knows better; this fits a phone camera over Wi-Fi. */
export const GRACE = .25, GRACE_MAX = .6;
/** One slip per this many notes does not break a Villainy phrase or a loot run: a camera is not a button. */
export const SLACK = { phrase: 10, loot: 7, bet: 25 };
/** Sabotages count hits, and drums have more of them. */
export const HP = { laneSwap: 18, ampFire: 20, stageFright: 20, whammyBomb: 10, brokenString: 5, pileOn: 12 };
export const RUST_WINDOW = .8, AUTO_KICK = .85, NET = 3;
/** Grace for a source: keys are there at once, a camera needs its own delay plus the time to see the hit. `offsetMs` is the drumOffsetMs of the soundcheck. */
export const graceFor = ({ source = 'camera', offsetMs = 0 } = {}) => source === 'keys' ? .03 : Math.min(GRACE_MAX, Math.max(.16, Math.max(0, offsetMs) / 1000 + .11));
