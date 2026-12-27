import { MODIFIERS, resolveModifiers } from '../modifiers.js';
import { POWERS } from '../powers.js';
import { AUTO_KICK, NET } from './tuning.js';
import { chaos, doubled, mirror, shuffle } from './notes.js';

/** Contracts that make no sense without strings: no hammer-ons, no open string, nothing to hold. */
export const LEFT_OUT = ['noHopo', 'openSeason', 'heldHostage'];
const TRANSFORMS = { mirror, shuffle, chaos, doubleNotes: doubled }, ORDER = ['mirror', 'shuffle', 'chaos', 'doubleNotes'];
/** Same shape as resolveModifiers(). Contracts drums cannot sign are reported in `dropped` with because: 'drums'. */
export function resolveDrumModifiers(ids = []) {
  const out = resolveModifiers(ids.filter(id => !LEFT_OUT.includes(id))); for (const id of ids) if (LEFT_OUT.includes(id)) out.dropped.push({ id, because: 'drums' });
  out.transforms = ORDER.filter(id => out.ids.includes(id)).map(id => TRANSFORMS[id]); if (out.rules.noNet) out.rules.slips = NET; if (out.ids.includes('allTaps')) out.rules.autoKick = true; return out;
}

const mod = {
  shuffle: { blurb: 'The pads trade places once, and stay that way all night. The kick stays put.' }, chaos: { blurb: 'The pads trade places at every section.' }, mirror: { blurb: 'Left is right and right is left. Muscle memory is a liability.' },
  allTaps: { name: 'Ghost Foot', blurb: 'The kick plays itself. Your foot gets the night off.' }, lefty: { blurb: 'The highway is flipped for a left-handed kit. Same pay.' }, overclock: { blurb: 'The song runs a quarter faster. Your arms do not get longer to react.' },
  looseStrings: { name: 'Loose Skins', blurb: 'A wider window for every hit. Nobody has to know.' }, noNet: { blurb: 'Miss three notes and the show is over.' }, doubleNotes: { blurb: 'A hit that stands alone arrives with a friend. Both hands stay busy.' },
  heavyHands: { blurb: 'Every hit in the air that no note asked for costs more than a missed one.' },
};
const power = {
  magnet: { blurb: 'The pads come to your sticks.', rules: 'For 8 s any pad counts for the note that is due, the window is 1.5x wide and stray hits are free.' },
  ironStreak: { rules: 'Absorbs the next 4 misses within 25 s: multiplier and meter do not move. Turns away a sabotage for 2 charges.' },
  overload: { rules: 'Every note on the highway is played at once at 60% pay. The streak is safe but does not grow. Counts for phrases and powers.' },
  doubleOrNothing: { rules: 'Everything pays double for 10 s. One slip is forgiven, one more for every 25 hits. After that you lose all of it. Needs 6 hits to pay out.' },
  laneSwap: { name: 'Pad Swap', blurb: 'Rearrange their kit.', rules: 'From 1 s ahead, 8 s of notes trade pads. The kick stays. The new order is visible all the way down.', counter: 'Read, do not remember. An 18-note streak puts the kit back.' },
  brokenString: { name: 'Torn Skin', blurb: 'Rip the pad they need most.', rules: 'One pad is dead. From 1 s ahead, 8 s of its notes move to the pads next to it, and everything stays playable.', counter: 'Follow the notes, or hit the torn pad 5 times to stretch a new skin on it.' },
  pileOn: { blurb: 'Give both hands something to do.', rules: 'From 1.5 s ahead, 8 s of lone hits bring a second pad along.', counter: 'Every added note pays. Land 12 of the doubled ones and the pile falls over.' },
  whammyBomb: { name: 'Kick Bomb', blurb: 'Strap a bomb to their kick pedal.', rules: 'Goes off after 7 s: the multiplier is gone and a bite out of the meter.', counter: 'Kick 10 times before the fuse runs out. The kicks in the song count.' },
  ampFire: { counter: 'Hits beat the flames down: 20 of them put it out, Perfects count twice.' }, stageFright: { counter: 'Hit 20 in a row and the nerves are gone.' },
  difficultyUp: { rules: 'From 1.5 s ahead, 8 s of their chart come from the next difficulty up. Experts get both hands full.' },
  earthquake: { counter: 'Land a Great or better on the downbeat and you keep your feet.' },
  rustyStrings: { name: 'Rusty Hinges', blurb: 'Their pads seize up.', rules: 'From 1 s ahead, 9 s of notes: aim has to be exact and the window is a fifth tighter.', counter: 'Hit them anyway: rusted notes pay 50% extra.' },
  tinnitus: { rules: 'Their music sounds muffled under a high whine for 7 s.' },
};
const dress = (table, over, skip = []) => Object.fromEntries(Object.values(table).filter(x => !skip.includes(x.id)).map(x => [x.id, Object.freeze({ ...x, ...over[x.id] })]));
/** The contracts and powers as a drummer reads them: same ids, prices and icons, drum words where the meaning differs. For menus and the HUD. */
export const DRUM_MODIFIERS = dress(MODIFIERS, mod, LEFT_OUT), DRUM_POWERS = dress(POWERS, power);
export { AUTO_KICK };
