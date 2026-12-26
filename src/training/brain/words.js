import { OUT } from './log.js';
import { L, letters, single, top } from './features.js';
/** Everything the training mode says about your hands, in one place. Plain, short, specific, and never cruel about it. */
export const LANE = ['green', 'red', 'yellow', 'blue', 'orange'];
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s; export { cap };
export const shapeName = (m) => m === 0 ? 'open' : LANE.filter((_, i) => m >> i & 1).join('+');
export const list = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
export const speedText = (v) => v >= 9.5 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toString();
const STEP_NAME = ['', 'a 32nd', 'a sextuplet', 'a sixteenth', 'a triplet', 'a dotted sixteenth', 'an eighth', 'a long triplet', 'a dotted eighth', 'a quarter', 'a dotted quarter', 'a half', 'a long wait'], STEP_BARE = STEP_NAME.map(s => s.replace(/^an? /, ''));
const EVEN = { 1: '32nds', 2: 'sextuplets', 3: 'sixteenths', 4: 'triplets', 6: 'eighths', 7: 'slow triplets', 9: 'quarters' }, KNOWN = { '6 3 3': 'the gallop (long, short, short)', '3 3 6': 'the reverse gallop (short, short, long)', '3 6 3': 'short, long, short (a gallop from the middle)', '8 3': 'long, short (dotted)', '3 8': 'short, long (the snap)', '7 4': 'the shuffle (long, short)', '4 7': 'the shuffle from its short note' };
/** A rhythm the way a player would say it: the gallop, three sixteenths, long-short-short. */
export const rhythmTitle = (steps) => { const n = rhythmName(steps); return /^(the|three|four|five|six) /.test(n) ? cap(n) : `The rhythm ${n}`; };
export const rhythmName = (steps) => { const k = KNOWN[steps.join(' ')]; if (k) return k; if (steps.every(s => s === steps[0]) && EVEN[steps[0]]) return `${['', '', 'three', 'four', 'five', 'six'][steps.length] || steps.length + 1} ${EVEN[steps[0]]} in a row`; const lo = Math.min(...steps), hi = Math.max(...steps); return `${steps.map(s => s === lo ? 'short' : s === hi ? 'long' : 'medium').join(', ')} (${list([...new Set(steps)].sort((a, b) => b - a).map(s => STEP_BARE[s] || 'rest'))})`; };

/** "green, blue, orange" / "red+yellow to yellow+blue" / "green, blue, orange hammered on" */
export function comboName(notes) {
  const kinds = notes.slice(1).map(n => n.kind), names = notes.map(n => shapeName(n.lanes)); if (notes.length === 1) return names[0];
  const legato = kinds.some(k => k === 1), tap = kinds.some(k => k === 2), all = kinds.every(k => k === 1 || k === 2); let s = notes.length === 2 ? `${names[0]} to ${names[1]}` : names.join(', ');
  if (all && legato) { const up = notes.slice(1).every((n, i) => top(n.lanes) > top(notes[i].lanes)), down = notes.slice(1).every((n, i) => top(n.lanes) < top(notes[i].lanes)); s += up ? ', hammered on' : down ? ', pulled off' : ', all legato'; } else if (all && tap) s += ', tapped'; else if (legato || tap) { const a = notes.findIndex((n, i) => i && n.kind); s += `, ${names[a]} ${notes[a].kind === 2 ? 'tapped' : top(notes[a].lanes) > top(notes[a - 1].lanes) ? 'hammered on' : 'pulled off'}`; }
  return s;
}

/** Names for the broad skills. [title, what it is like when it costs you, what it is like when it is fine] */
export const FACET_TEXT = {
  open: ['Open strums', 'Open strums trip you up: a finger is still down.', 'Open strums are clean.'],
  repeat: ['Repeated notes', 'The same note several times in a row gets away from you.', 'Repeated notes sit where they should.'],
  'jump:2': ['Skipping a fret', 'Skipping over a fret costs you.', 'Skipping a fret is no trouble.'], 'jump:3': ['Wide jumps', 'Wide jumps across the neck cost you.', 'Wide jumps land.'], shift: ['Hand shifts', 'When green and orange are close together, the hand has to move, and that costs you.', 'Your hand moves along the neck without fuss.'],
  chord: ['Chords', 'Chords cost you more than single notes should.', 'Chords land.'], 'chord:wide': ['Stretched chords', 'Chords with a gap in the middle cost you.', 'Stretched chords land.'], 'chord:three': ['Three-note chords', 'Three-note chords cost you.', 'Three-note chords land.'], 'chord:change': ['Chord changes', 'Going from one chord to the next costs you.', 'Chord changes are quick and clean.'], 'chord:in': ['Single note into chord', 'A chord right after a single note catches you out.', 'You drop into chords cleanly.'], 'chord:out': ['Chord into single note', 'Getting out of a chord and onto a single note costs you.', 'You leave chords cleanly.'],
  strum: ['Strumming speed', 'Your strumming hand is the limit.', 'Your strumming hand keeps up.'], 'hopo:up': ['Hammer-ons', 'Hammer-ons do not always land.', 'Hammer-ons land.'], 'hopo:down': ['Pull-offs', 'Pull-offs are not caught: the finger underneath has to be down already.', 'Pull-offs ring clean.'], trill: ['Trills', 'Trills fall apart after the first few notes.', 'Trills hold together.'], tap: ['Taps', 'Taps go missing.', 'Taps land.'], roll: ['Shred rolls', 'Rolls run out of steam.', 'Rolls stay fast.'],
  'rhythm:8': ['Eighth notes', 'Plain eighth notes cost you.', 'Eighth notes are steady.'], 'rhythm:16': ['Sixteenth notes', 'Sixteenth notes cost you, whatever the frets.', 'Sixteenths are steady.'], 'rhythm:triplet': ['Triplets', 'Triplets cost you.', 'Triplets sit right.'], 'rhythm:swing': ['Shuffle and swing', 'Shuffle feel costs you.', 'You shuffle well.'], 'rhythm:offbeat': ['Off-beats', 'Notes between the beats cost you.', 'Off-beats sit right.'], 'rhythm:sync': ['Syncopation', 'Syncopated sixteenths catch you out.', 'Syncopation sits right.'], 'rhythm:rest': ['Coming in after a rest', 'The first note after a rest catches you asleep.', 'You come back in on time.'],
  'stream:12': ['Staying power', 'After a dozen quick notes in a row you start to fade.', 'You last through long runs.'], 'stream:24': ['Staying power', 'After about two dozen quick notes in a row you start to fade.', 'You last through long runs.'], 'stream:40': ['Staying power', 'On very long runs you fade.', 'You last through long runs.'], 'hold:under': ['Playing under a held note', 'Playing on while another note is held costs you.', 'You can hold one note and play others.'],
  sustain: ['Holding notes', 'Held notes are let go too early.', 'You hold notes to the end.'], recover: ['Getting back in', 'One miss turns into three.', 'After a miss you are straight back in.'], whammy: ['Whammy', 'Held notes go by without any whammy.', 'You work the bar.'], timing: ['Timing', 'Your timing wanders.', 'Your timing is tight.'],
};
export function facetName(id) {
  const [a, b] = id.split(':'); if (a === 'lane') return cap(LANE[L.indexOf(b)]); if (a === 'move') return `${cap(LANE[L.indexOf(b[0])])} to ${LANE[L.indexOf(b[1])]}`; if (a === 'swap') return `Between ${LANE[L.indexOf(b[0])]} and ${LANE[L.indexOf(b[1])]}`;
  if (a === 'chord' && /^[GRYBO]{2,}$/.test(b || '')) return cap(shapeName([...b].reduce((m, c) => m | 1 << L.indexOf(c), 0))); return FACET_TEXT[id]?.[0] || cap(id);
}
export const oneIn = (p) => p > .85 ? 'nearly every time' : p > .6 ? 'two times out of three' : p > .42 ? 'every other time' : p > .28 ? 'one time in three' : p > .22 ? 'one time in four' : p > .17 ? 'one time in five' : 'now and then';

/** How a combination breaks, for a player. c: {notes, index, how, instead, breaksAt, low, needed, actual, scope, facet, shift, fresh} */
export function comboText(c) {
  const { notes, index } = c, n = notes[index] || notes[notes.length - 1], p = notes[index - 1], me = shapeName(n.lanes), before = p ? shapeName(p.lanes) : '', speed = c.low || !c.breaksAt ? '' : `above ${speedText(c.breaksAt)} notes a second`, more = speed ? `, ${speed}` : ''; let s;
  if (c.scope === 'lane') return `${cap(me)} itself is the trouble, not what comes before it: it goes wrong ${oneIn(c.actual)}${more}.`;
  if (c.scope === 'shape') return `The ${me} chord goes wrong ${oneIn(c.actual)}, wherever it turns up${more}.`;
  if (c.scope === 'technique') { const t = FACET_TEXT[c.facet]?.[1] || `${facetName(c.facet)} cost you.`; if (c.timing) return `${facetName(c.facet)}: you ${c.shift > 0 ? 'drag' : 'rush'} by about ${Math.round(Math.abs(c.shift))} ms.`; return speed ? t.replace(/\.$/, `${more}.`) : t; }
  if (c.scope === 'rhythm' && c.timing) return `In this rhythm you ${c.shift > 0 ? 'drag' : 'rush'} by about ${Math.round(Math.abs(c.shift))} ms: ${rhythmName(c.steps)}.`;
  if (c.scope === 'rhythm') return `${cap(rhythmName(c.steps))}: this rhythm throws you, whatever the frets${more}.`;
  if (c.timing) return `${cap(me)} comes ${c.shift > 0 ? 'late' : 'early'} after ${before}, by about ${Math.round(Math.abs(c.shift))} ms${more}.`;
  switch (c.how) {
    case 'wrong': s = c.instead != null && c.instead !== n.lanes ? (c.instead === 0 ? `Nothing is held when ${me} comes` : (c.instead & n.lanes) === n.lanes && single(n.lanes) ? `An extra finger is down when ${me} comes (${shapeName(c.instead)})` : `You hold ${shapeName(c.instead)} where it wants ${me}`) : `The wrong fret is down when ${me} comes`; break;
    case 'late': s = p ? `You catch ${before} but ${me} arrives late` : `${cap(me)} arrives late`; break; case 'early': s = `You rush from ${before || 'there'} to ${me}`; break;
    case 'nostrum': s = `Your fingers reach ${me} but the strum is missing`; break;
    case 'uncaught': s = p && top(p.lanes) > top(n.lanes) ? `The pull-off from ${before} to ${me} is not caught` : `The hammer-on to ${me} does not land`; break;
    case 'stuck': s = `${cap(before)} stays down when ${me} comes`; break; case 'fumble': s = `You strum ${me} before the fingers are there`; break; default: s = `${cap(me)} gets skipped`;
  }
  if (c.scope === 'combo' && notes.length > 2 && !speed) s += `, although each step on its own is fine`; return s + more + '.';
}
export const trendText = (t) => t > .25 ? 'Getting better' : t < -.25 ? 'Slipping' : 'No change yet';
export { letters, OUT };
