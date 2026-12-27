import * as T from './transforms.js';
/**
 * Contracts: opt-in terms the player signs before a song.
 * `mult` multiplies the score. Modifiers that share a `group` exclude each other, `excludes` lists further clashes.
 * `view` flags are for the highway, `rules` for the engine, `transform(notes, {seed, sections, difficulty})` rewrites the chart.
 * @typedef {{id:string,name:string,blurb:string,mult:number,group?:string,excludes?:string[],icon:string,tone:'pain'|'twist'|'mercy',view?:object,rules?:object,transform?:Function}} Modifier
 */
const list = [
  { id: 'hidden', name: 'Blackout', icon: 'bulb-off', tone: 'pain', group: 'sight', mult: 1.2, view: { hidden: true }, blurb: 'Notes go dark halfway down. You play the last stretch from memory.' },
  { id: 'fadeIn', name: 'Ambush', icon: 'fog', tone: 'pain', group: 'sight', mult: 1.15, view: { fadeIn: true }, blurb: 'Notes step out of the dark right in front of you.' },
  { id: 'mirror', name: 'Mirror', icon: 'mirror', tone: 'twist', group: 'lanes', mult: 1.05, transform: T.mirror, blurb: 'Every line runs the other way. Muscle memory is a liability.' },
  { id: 'shuffle', name: 'Switchboard', icon: 'shuffle', tone: 'twist', group: 'lanes', mult: 1.1, transform: T.shuffle, blurb: 'The five lanes are rewired once, and stay that way all night.' },
  { id: 'chaos', name: 'Bad Wiring', icon: 'bolt', tone: 'twist', group: 'lanes', mult: 1.2, transform: T.chaos, blurb: 'The lanes are rewired again at every section.' },
  { id: 'lefty', name: 'Southpaw', icon: 'hand', tone: 'twist', mult: 1, view: { flip: true }, blurb: 'The highway is flipped for a left-handed grip. Same pay.' },
  { id: 'noHopo', name: 'Strum Tax', icon: 'pick', tone: 'pain', group: 'kind', mult: 1.2, transform: T.allStrums, blurb: 'No hammer-ons, no taps. Every note is paid for with a strum.' },
  { id: 'allTaps', name: 'Ghost Hands', icon: 'tap', tone: 'mercy', group: 'kind', mult: .85, transform: T.allTaps, blurb: 'Every note can be tapped. Your strumming hand gets the night off.' },
  { id: 'overclock', name: 'Overclock', icon: 'gauge', tone: 'pain', group: 'speed', mult: 1.3, rules: { rate: 1.25 }, blurb: 'The song runs a quarter faster. Your fingers do not get longer to react.' },
  { id: 'slowPoison', name: 'Slow Poison', icon: 'snail', tone: 'mercy', group: 'speed', mult: .65, rules: { rate: .8 }, blurb: 'A fifth slower. For learning a song you intend to make yours.' },
  { id: 'perfectOnly', name: 'Surgical', icon: 'scalpel', tone: 'pain', group: 'timing', mult: 1.8, rules: { window: 'perfect' }, blurb: 'Only Perfects count. Anything else is a miss.' },
  { id: 'noGoods', name: 'No Sloppy Seconds', icon: 'target', tone: 'pain', group: 'timing', mult: 1.3, rules: { window: 'great' }, blurb: 'Great or better. A Good is as bad as a miss.' },
  { id: 'looseStrings', name: 'Loose Strings', icon: 'wave', tone: 'mercy', group: 'timing', mult: .7, rules: { windowScale: 1.35 }, blurb: 'A wider window for every strum. Nobody has to know.' },
  { id: 'noNet', name: 'No Net', icon: 'skull', tone: 'pain', group: 'mercy', mult: 1.5, rules: { noNet: true }, blurb: 'Miss one note and the show is over.' },
  { id: 'doubleNotes', name: 'Double Trouble', icon: 'twins', tone: 'pain', mult: 1.25, transform: T.doubled, blurb: 'Single notes arrive with a friend. Almost everything is a chord.' },
  { id: 'openSeason', name: 'Open Season', icon: 'bar', tone: 'twist', mult: 1.1, transform: T.openSeason, blurb: 'The lowest lane is gone. Play those notes with no fret at all.' },
  { id: 'heldHostage', name: 'Held Over', icon: 'chain', tone: 'twist', mult: 1.05, transform: T.heldHostage, blurb: 'Every gap is filled with a held note. Nobody lets go until you say so.' },
  { id: 'vampire', name: 'Vampire Hours', icon: 'fangs', tone: 'pain', mult: 1.35, rules: { vampire: true }, blurb: 'The meter bleeds all night. Only clean hits feed it.' },
  { id: 'glassJaw', name: 'Glass Jaw', icon: 'glass', tone: 'pain', excludes: ['noNet'], mult: 1.2, rules: { rockLoss: 2 }, blurb: 'Every mistake hurts twice as much.' },
  { id: 'heavyHands', name: 'Heavy Hands', icon: 'fist', tone: 'pain', mult: 1.1, rules: { overstrum: 2.6 }, blurb: 'A stray strum costs more than a missed note.' },
  { id: 'cleanHands', name: 'Clean Hands', icon: 'soap', tone: 'pain', mult: 1.25, rules: { noVillainy: true }, blurb: 'No Rogue meter at all. Humiliating, but it pays.' },
  { id: 'emptyPockets', name: 'Empty Pockets', icon: 'pocket', tone: 'pain', mult: 1.1, rules: { noLoot: true }, blurb: 'No powers. No pedals. Just you and the song.' },
];
/** @type {Object<string, Modifier>} */
export const MODIFIERS = Object.fromEntries(list.map(m => [m.id, Object.freeze({ excludes: [], ...m })]));
export const MODIFIER_LIST = Object.values(MODIFIERS);
export const MOD_CAP = 4;

/** True when two contracts cannot be signed together. */
export function modifiersClash(a, b) {
  const x = MODIFIERS[a], y = MODIFIERS[b];
  return !!(x && y && a !== b && ((x.group && x.group === y.group) || x.excludes.includes(b) || y.excludes.includes(a)));
}
/** Lane rewrites run first, then shape changes, then kinds, whatever order they were picked in. */
const ORDER = ['heldHostage', 'mirror', 'shuffle', 'chaos', 'doubleNotes', 'openSeason', 'noHopo', 'allTaps'];
/** Turns a list of ids into one rule set. Unknown ids and clashes are dropped (first come, first served) and reported. */
export function resolveModifiers(ids = []) {
  const out = { ids: [], mult: 1, rules: {}, view: {}, transforms: [], dropped: [] };
  for (const id of ids) {
    const m = MODIFIERS[id], clash = m && out.ids.find(o => modifiersClash(o, id));
    if (!m || clash || out.ids.includes(id)) { if (!out.ids.includes(id)) out.dropped.push({ id, because: m ? clash : 'unknown' }); continue; }
    out.ids.push(id); out.mult *= m.mult; Object.assign(out.rules, m.rules); Object.assign(out.view, m.view);
  }
  out.mult = Math.min(MOD_CAP, Math.round(out.mult * 100) / 100);
  out.transforms = ORDER.filter(id => out.ids.includes(id)).map(id => MODIFIERS[id].transform);
  return out;
}
