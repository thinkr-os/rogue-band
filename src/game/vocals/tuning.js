/**
 * Every number that decides how singing feels. Times are chart seconds at rate 1, pitches are semitones, shares are 0..1.
 * People who sing for fun are about 60 to 100 cents off and 50 to 100 ms late; that has to feel good on medium. Expert is for people who really sing.
 */
/**
 * fine: this close is spot on. From there to tol a note still counts as sung, but is worth less and less (down to EDGE): a whole song a semitone beside is no gold record.
 * tol: this close is in tune. soft: beyond that, credit fades out over this much more. need: share of a note that must be in tune to get all of it.
 * free: seconds at the start of a note that ask for nothing (consonants, sliding up to the pitch). lead, tail: early and late by this much still counts.
 * luck: what somebody gets who sings something else entirely; a line is worth what it is better than that. pass: share of a line that makes it a good one. window: a spoken word may start this far from its time.
 * wary: in fast text any stream of syllables hits something; how much of that luck is taken off again. reads: how sharply the syllables must gather on the words for full pay (see READ). fail: seconds of singing everything wrong
 * that empty a half-full meter. even: share of lines at which the meter stands still.
 */
export const VOCAL_RULES = {
  beginner: { fine: 1.2, tol: 1.8, soft: .7, need: .54, free: .16, lead: .10, tail: .16, luck: .34, pass: .42, window: .34, wary: 0, reads: .09, fail: 30, even: .40 },
  easy:     { fine: .85, tol: 1.5, soft: .7, need: .58, free: .15, lead: .10, tail: .15, luck: .29, pass: .48, window: .29, wary: .1, reads: .10, fail: 25, even: .48 },
  medium:   { fine: .6, tol: 1.2, soft: .6, need: .62, free: .14, lead: .09, tail: .14, luck: .22, pass: .55, window: .24, wary: .3, reads: .12, fail: 21, even: .55 },
  hard:     { fine: .45, tol: .85, soft: .5, need: .68, free: .13, lead: .08, tail: .13, luck: .15, pass: .62, window: .185, wary: .6, reads: .16, fail: 17, even: .60 },
  expert:   { fine: .35, tol: .60, soft: .4, need: .75, free: .11, lead: .07, tail: .12, luck: .10, pass: .68, window: .155, wary: .85, reads: .20, fail: 14, even: .64 },
};
/** What a note is worth that was held at the very edge of its tolerance. */
export const EDGE = .68;
/** Shares of a line that make it great and perfect. close: this much of `pass` keeps the streak, without adding to it. */
export const VERDICT = { great: .80, perfect: .93, close: .66 };
/** Points like on a guitar: `worth` ordinary notes per second of singing. Every good line is a step up the multiplier. par: there are few lines and most of them land, so stars ask for a little more than plain points. gold: percent for the sixth star. */
export const VOCAL_SCORE = { worth: 3, par: 1.18, gold: 96, minCount: 2, streakStep: 1, milestones: [5, 10, 20, 40, 60, 80, 100], freestyle: 7, adlib: 3 };

/** Seconds a voice frame may take to reach the judge: the microphone, the pitch finder and a slow frame. Lines wait this long for their last frames. */
export const VOICE_GRACE = .13, VOICE_GRACE_MAX = .45;
export const VOICE = {
  frame: .03,        // a frame speaks for the time since the one before it, but never for more than this
  on: .15,           // level at which there is somebody
  clarity: .35,      // below this the pitch is a guess
  smooth: .19,       // one slow vibrato cycle: the average over it is the note that is meant
  glide: 7, glideMin: .22,   // semitones a second: faster than this in the middle of a held note is passing through, not singing it
  top: 84, above: 14,       // higher than this and this far above the tune: a whistle
  onset: .4, onsetGap: .07, // strength of a syllable's attack, and the shortest time between two
  rest: .06,                // a pause this long makes the next sound a new attack
};
/** A voice that does not go where the tune goes is humming, or singing another song. step..top: moves worth looking at. moved, share: what counts as following, miss: how far beside. */
export const DRONE = { step: 1.5, top: 5.3, moved: .55, share: .3, miss: 3.2, keep: .86, full: .55, none: .35 };
/** Spoken words. vowel: a syllable is only one when a voice follows this soon, or a whisper of this length; a pick on a string and a stamping foot have neither. on: what a word is worth that was spoken but not started in time. dense: words this close together melt into one for any ear. babble: attacks per syllable that are still speech, from there to nonsense it fades to nothing (a singer throws in words of their own, and a chart misses some: 1.7 a syllable is normal in rap). some..most: share of the words that must be started for the rest to count at all. */
export const SPOKEN = { vowel: .13, whisper: .08, on: .25, dense: .13, denseOn: .65, some: .3, most: .6, luck: .22, edge: .55, babble: 1.9, nonsense: 2.8, biasMax: .09, biasRate: .3 };
/** Following the text, over about `memory` words. Syllables count up to `width` beside a word; places are tried every `step`, `side` steps to either side. Up to `near` is in time (a delay nobody measured), beyond `far` is elsewhere. none: gathering that chance alone gives. beside, away: a clearly better fit elsewhere is somebody who is late. trust: words of credit at the start. */
export const READ = { memory: 60, width: .1, step: .04, side: 16, near: .12, far: .17, none: .03, beside: .05, away: .15, trust: 14 };
/** A shout fires Villainy, in a gap only. The real ear hears shouts itself and reports one after `known` seconds; for frames without that knowledge: much louder than this voice sings, out of silence. Seconds, and levels 0..1. */
export const SHOUT = { over: .28, min: .62, max: .9, hold: .11, quiet: .1, within: .4, after: .14, before: .42, again: 1, known: .16 };
/** Windows where anything goes. A gap needs `gap` seconds; from `after` the line before to `before` the next one. */
export const FREESTYLE = { gap: 4.4, after: .7, before: 1.1, max: 8, min: 2.6, every: 24, on: .45, move: .8 };
export const ADLIB = { gap: 1.7, after: .25, before: .55, max: 3 };
