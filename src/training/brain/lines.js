import { cap, shapeName, speedText } from './words.js';
/**
 * What the coach says between bars. One short line, about what just happened or what comes now. Never a grade, never an insult, no exclamation marks, and nothing that
 * is not so: every line below is only used when the numbers of the last riff, and the tempo of the next, bear it out.
 */
const P = {
  hello: ['Straight in.', 'Hands warm first.', 'Nothing hard yet.'],
  warm: ['Easy one. Let the hands wake up.', 'Loose wrists. No hurry.', 'Still warming up.'],
  test: ['Play this one as it comes. We come back to it at the end.', 'Remember this one. It returns at the end.'],
  retest: ['The riff from the start again. See what changed.', 'Remember this one? From the start, same speed.'],
  // the last riff was the same kind of thing. fresh: other notes now. again: the very same riff
  upClean: ['Clean. A little quicker.', 'Not a note lost. Up a notch.', 'All of it. Up a notch.', 'Clean. The next one is quicker.', 'You have that. Faster.'], up: ['That holds. Up a notch.', 'Good. Faster.', 'Good enough to go up.', 'It sits. A bit quicker.', 'That works. A little more.', 'Holding. Up a little.'],
  bigUp: ['Too easy. Quite a bit faster.', 'You were bored. Faster.', 'No trouble at all. Much quicker now.'],
  cleanFresh: ['Clean. Same speed, new notes.', 'Nothing to add. Same speed, another tune.', 'Clean. Now in another tune.', 'All there. Same speed, other notes.'], cleanAgain: ['That is it. One more like that.', 'Clean. Once more, just like that.', 'Yes. Exactly that again.', 'Nothing to fix. Once more.'],
  sameFresh: ['Nearly there. Same speed, other company.', 'Right on the edge. Same speed.', 'Good place to be. Same speed, a little different.', 'Almost all of it. Same speed again.'], sameAgain: ['This is where it is learned. Once more.', 'Right on the edge. Once more.', 'Close. The same again.', 'Nearly. Once more.', 'One or two notes short. Again.', 'It is coming. Once more.'],
  stayFresh: ['Not quite. Same speed, other notes.', 'Only the beat matters. Same speed.', 'Stay with it. Loose hands.', 'Listen to the drums. Same speed.'], stayAgain: ['Not quite. Once more, same speed.', 'Again. Only the beat matters.', 'Stay with it. Loose hands.', 'Listen to the drums. Again.', 'Breathe out. Again.'],
  down: ['A touch slower. Make it clean.', 'Ease off a little. Clean beats quick.', 'Back a notch. It will come.', 'Slower. Let the fingers find it.', 'A little less speed. A little more care.'],
  bigDown: ['Much slower. No shame in it, that is how it is built.', 'Too fast, my mistake. Slower.'],
  half: ['The band drops to half. Your hands do not.', 'Half the tempo, twice the notes.'], double: ['The band doubles up. Your hands stay as they are.', 'Double time. Same fingers, same speed.'],
  mixed: ['Keep going.', 'On we go.', 'Next one.', 'Stay in it.', 'And on.', 'Straight on.'],
  back: ['Back to {x}.', '{x} again.', 'Now {x} once more.', 'And {x}.', 'Time for {x} again.', '{x}, from the top.'],
  breather: ['Shake it out. This one is for fun.', 'An easy one. Breathe.', 'Loosen up for a moment.'], other: ['Something else for a moment. Then back to it.', 'Other notes for a while. It sticks better that way.', 'A change for the fingers.'],
  reach: ['This one is just out of reach. Go for it anyway.', 'Over your head, on purpose. Hang on.'], dense: ['The busy one. Go for it.', 'A lot of notes in a row. Trust your hands.'],
  cool: ['Last few bars. Take it easy.', 'Cooling down.'],
  // riffs that have nothing to do with each other: how the last one went, then on
  all: ['Not a note lost. Next.', 'All of it. On we go.', 'Clean. Next one.', 'Every single note.', 'Nothing dropped. Next.', 'Clean from end to end. Another.', 'Perfect. And another.'], most: ['Good. Keep going.', 'That sat well. Next.', 'Good one. Another.', 'Nearly all of it. Next.', 'Solid. On we go.', 'Good hands. Next one.', 'One or two got away. No matter.'], some: ['On we go.', 'Keep going.', 'Nearly. Next one.', 'Most of it. Next.', 'A few got away. Next.', 'Good fight. Another.', 'Rough in places. On we go.'], few: ['Shake it off. Next one.', 'Let that one go. Next.', 'That one bit back. On we go.', 'Forget that one. Fresh start.'],
  free: ['Keep going.', 'Next.', 'And another.', 'On we go.'],
  // by ear
  echo: ['Listen first. Then you.', 'My turn, then yours.', 'Hear it, then play it back.', 'Ears first, hands after.', 'Listen. Then it is yours.'], blind: ['Same riff, no notes. Trust your ears.', 'Now without looking.', 'The notes are gone. You know this one.', 'By ear this time.', 'Same riff from memory.'], dark: ['Only the sound this time.', 'Nothing to see. Listen.', 'Ears only.', 'Eyes shut, if you like.', 'Just listen.'],
  heardAll: ['All of it, by ear. A new one.', 'Every note, without looking. Next.', 'You heard all of that. New one.', 'Nothing got past you. Next.', 'Note for note. Another.', 'Perfect by ear. Another.'], heard: ['Good ears. A new one.', 'Most of it, by ear. New one.', 'Close. A new one.', 'Your ears work. Next.', 'You had most of that. Another.'], lost: ['Not that one. Here is another.', 'That got away. Listen again, a new one.', 'Slippery one. Try this instead.'],
  // one riff, over and over
  book: ['Again.', 'Once more.', 'From the top.', 'And again.', 'Round it goes.', 'One more time.'], cousin: ['A cousin of it, to keep your hands honest.', 'The same riff in other clothes.'], stepBack: ['A step back. Clean first, then we push.', 'Slower for a moment. Make it easy.', 'Down a little, on purpose. No mistakes now.'], pushAgain: ['Clean. Now the fast one again.', 'That is how it goes. Back up.', 'Good. Now at the speed that hurt.'],
  strike: ['Strike one. Two left.', 'Strike two. Careful now.', 'Strike three. Good run.'], ends: ['Good run.'],
};
export class Voice {
  constructor(r) { this.r = r; this.used = new Map(); this.just = ''; }
/** One of the lines of a kind: the one heard least so far, never the one just said. */
  say(k, x = '') { const a = P[k] || P.free, n = (l) => (this.used.get(l) || 0) + (l === this.just ? 99 : 0), low = Math.min(...a.map(n)), l = this.r.pick(a.filter(l => n(l) === low)); this.used.set(l, (this.used.get(l) || 0) + 1); return x ? cap(l.replace('{x}', x)) : l; }
  /**
   * The same thing again, as another riff or as the very same one. k: the fingers' speed against the last time. band: the band's tempo against the last time. rate: how much of the last
   * one worked, critical notes first. all: every note of it. null when no line would be true.
   */
  moved(k, rate, { band = k, fresh = true, all = rate } = {}) {
    const clean = rate >= .96 && all >= .96, w = fresh ? 'Fresh' : 'Again'; if (k > .97 && band < .62) return this.say('half'); if (k > .97 && k < 1.06 && band > 1.6) return this.say('double');
    if (k > 1.02 && band > 1.01) return rate < .84 || all < .82 ? null : this.say(k > 1.15 && clean ? 'bigUp' : clean ? 'upClean' : 'up'); if (k < .98 && band < .99) return rate >= .9 && all >= .88 ? null : this.say(k > .85 ? 'down' : 'bigDown'); if (Math.abs(k - 1) > .03 || Math.abs(band - 1) > .03) return null;
    return this.say((clean ? 'clean' : rate >= .78 && all >= .78 ? 'same' : 'stay') + w);
  }
  /** Riff after riff, each a new one: a word about the last. */
  next(q) { return this.say(q >= .999 ? 'all' : q >= .9 ? 'most' : q >= .7 ? 'some' : 'few'); }
  strike(n) { return P.strike[Math.min(n, 3) - 1]; }
  /** First words about a combination: what it is, and what we do about it. */
  open(c, pace) { const tail = c.fails.how === 'wrong' && c.notes.some(n => n.lanes & (n.lanes - 1)) ? 'All fingers at once.' : `Starting at ${speedText(pace)} notes a second.`; return `${short(c)}. ${tail}`; }
  stage(c, stage) { return { joined: 'Now with a note before and after it.', moved: 'Same fingers, one fret along.', riff: `${short(c)}, hidden in a real riff.`, faster: 'Less air between them now.' }[stage] || `${short(c)}, on its own.`; }
  real(c, title) { return title ? `This is where ${title} asks for it.` : 'This is where your songs ask for it.'; }
  beaten(c) { return `${short(c)} is beaten.${c.before?.speed ? ` It broke at ${speedText(c.before.speed)}, now it holds at ${speedText(c.after?.speed || c.needed)}.` : ''}`; }
  rest(c, more) { return more ? `${short(c)} can rest.` : `Enough of ${short(c)[0].toLowerCase() + short(c).slice(1)} for today. It settles overnight.`; }
}
/** A combo in a few words: long ones lose their tail. */
export const short = (c) => { const n = c.notes || []; if (c.scope !== 'combo' || n.length > 3) return c.name.length <= 60 ? c.name : c.name.replace(/ \([^)]*\)$/, ''); const s = c.name; return s.length <= 44 ? s : cap(n.map(x => shapeName(x.lanes)).join(' ')); };
