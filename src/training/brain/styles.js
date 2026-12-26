/**
 * What each style plays: tempo, keys, scales, chord movement, feels, and how much of what. The band itself lives in training/sound.
 * feel weights pick rhythms from RHYTHM below, role weights pick what kind of riff it is.
 * low = the pitch the hand rests on (28 = low E of a detuned guitar). prog = scale steps the four bars lean on. legato, mute, chord: 0..1.
 */
const S = (o) => ({ swing: 0, legato: .25, mute: 0, voice: '5', ...o });
export const STYLES = {
  hardrock: S({ name: 'Hard rock', bpm: [88, 148], keys: ['E', 'A', 'D', 'G'], scales: ['pentMinor', 'pentMinor', 'mixolydian', 'minor'], low: 40, prog: [[0, 0, 3, 0], [0, 0, 6, 3], [0, 3, 4, 0], [0, 6, 3, 0]], feel: { straight: 4, sync: 4, rests: 2, bursts: 2, run: 1 }, role: { melody: 4, pedal: 3, chords: 3, thirds: 1, octave: 1 }, legato: .3 }),
  metal: S({ name: 'Metal', bpm: [92, 176], keys: ['E', 'D', 'B', 'F#'], scales: ['minor', 'minor', 'phrygian', 'harmonic'], low: 38, prog: [[0, 0, 5, 6], [0, 5, 6, 0], [0, 0, 1, 0], [0, 2, 5, 6]], feel: { gallop: 5, straight: 2, run: 3, bursts: 3, sync: 1 }, role: { pedal: 6, melody: 3, chords: 2, thirds: 1 }, mute: .9, legato: .15 }),
  thrash: S({ name: 'Thrash', bpm: [112, 200], keys: ['E', 'A', 'B'], scales: ['phrygian', 'minor', 'harmonic'], low: 40, prog: [[0, 0, 1, 0], [0, 0, 5, 1], [0, 2, 1, 0]], feel: { run: 4, gallop: 4, bursts: 3, straight: 2 }, role: { pedal: 5, melody: 4, chords: 1, thirds: 1 }, mute: .9, legato: .15 }),
  punk: S({ name: 'Punk', bpm: [140, 196], keys: ['A', 'D', 'E', 'G'], scales: ['major', 'mixolydian', 'major'], low: 45, prog: [[0, 3, 4, 3], [0, 4, 5, 3], [0, 0, 3, 4]], feel: { straight: 7, sync: 2, rests: 1 }, role: { chords: 6, melody: 3, octave: 1 }, legato: .1 }),
  blues: S({ name: 'Blues', bpm: [66, 128], keys: ['A', 'E', 'G', 'C'], scales: ['blues', 'pentMinor', 'mixolydian'], low: 45, prog: [[0, 0, 3, 0], [0, 3, 4, 0], [0, 0, 4, 0]], feel: { shuffle: 5, triplet: 2, straight: 2, rests: 2 }, role: { melody: 6, thirds: 1, chords: 1, octave: 1 }, legato: .4, voice: 'keys' }),
  funk: S({ name: 'Funk', bpm: [90, 118], keys: ['E', 'A', 'D', 'G'], scales: ['dorian', 'mixolydian', 'pentMinor'], low: 45, prog: [[0, 0, 0, 3], [0, 3, 0, 3], [0, 0, 6, 3]], feel: { funk: 6, sync: 3, offbeat: 2, rests: 1 }, role: { melody: 5, octave: 3, chords: 4 }, legato: .25, voice: 'keys' }),
  trapmetal: S({ name: 'Trap metal', bpm: [66, 150], keys: ['F#', 'F', 'E', 'D'], scales: ['phrygian', 'minor', 'phrygian'], low: 36, prog: [[0, 0, 1, 0], [0, 0, 5, 1], [0, 1, 0, 6]], feel: { trap: 6, bursts: 2, sync: 3, rests: 2 }, role: { pedal: 4, melody: 4, chords: 1 }, mute: .4, legato: .1 }),
  hiphop: S({ name: 'Hip-hop', bpm: [70, 100], keys: ['C', 'D', 'F', 'G'], scales: ['minor', 'dorian', 'pentMinor'], low: 48, prog: [[0, 0, 3, 0], [0, 5, 3, 4], [0, 0, 5, 4]], feel: { bounce: 6, sync: 3, offbeat: 2, rests: 2 }, role: { melody: 6, octave: 1, thirds: 2 }, swing: .35, legato: .2, voice: 'keys' }),
  synthwave: S({ name: 'Synthwave', bpm: [84, 128], keys: ['A', 'D', 'F', 'C'], scales: ['minor', 'minor', 'dorian'], low: 57, prog: [[0, 5, 2, 6], [0, 5, 6, 0], [0, 3, 5, 6]], feel: { straight: 4, run: 3, sync: 2 }, role: { arp: 6, melody: 3, octave: 3 }, legato: .4, voice: 'keys' }),
  stoner: S({ name: 'Stoner', bpm: [62, 104], keys: ['C', 'D', 'A', 'G'], scales: ['pentMinor', 'blues', 'dorian'], low: 36, prog: [[0, 0, 2, 0], [0, 0, 3, 2], [0, 6, 3, 0]], feel: { straight: 3, sync: 3, shuffle: 2, rests: 3 }, role: { melody: 4, chords: 4, pedal: 2 }, legato: .3, mute: .2 }),
  arena: S({ name: 'Arena rock', bpm: [84, 136], keys: ['D', 'G', 'A', 'E'], scales: ['major', 'mixolydian', 'minor', 'pentMajor'], low: 50, prog: [[0, 4, 5, 3], [0, 3, 4, 0], [0, 5, 3, 4]], feel: { straight: 5, sync: 3, rests: 2, run: 1 }, role: { melody: 6, arp: 2, chords: 4 }, legato: .3 }),
};
export const STYLE_IDS = Object.keys(STYLES);

/**
 * One bar each. x note, X leaned on, - held, . rest. 16 letters: sixteenths, 12: triplets. sub = the finest step in it (notes a beat).
 * Written so that bars of one feel follow each other without a stumble; the last bar of a phrase prefers the ones that leave room.
 */
const B = (feel, sub, ...bars) => bars.map(s => ({ feel, sub, s, n: [...s].filter(c => c === 'x' || c === 'X').length }));
export const RHYTHM = [
  ...B('straight', 1, 'X---x---X---x---', 'X---x---X-------', 'X---....X---x---', 'X-------x---x---', 'X---x---x---....'),
  ...B('straight', 2, 'X.x.x.x.X.x.x.x.', 'X...x.x.X...x.x.', 'X.x.x...X.x.x...', 'X---x.x.X---x.x.', 'X.x.x.x.X---x---', 'X.x.x.x.X.x.x...', 'X---x.x.X.x.x.x.'),
  ...B('straight', 4, 'X.x.xxx.X.x.xxx.', 'X.xxx.x.X.xxx.x.', 'X.x.x.x.X.x.xxxx', 'X---x.xxX---x.xx'),
  ...B('run', 4, 'XxxxXxxxXxxxXxxx', 'XxxxXxxxXxxxX---', 'XxxxxxxxX---....', 'XxxxXxxxX.x.X.x.', 'X.xxxxxxX.xxxxxx'), ...B('run', 2, 'X.x.X.x.X.x.X.x.', 'X.x.X.x.X.x.X---'),
  ...B('gallop', 4, 'X.xxX.xxX.xxX.xx', 'X.xxX.xxX.x.X.x.', 'X---X.xxX---X.xx', 'xxX.xxX.xxX.xxX.', 'X.xxX.xxX---x---', 'X.xxX.x.X.xxX.x.'),
  ...B('bursts', 4, 'Xxxx....Xxxx....', 'XxxxX...XxxxX...', 'X...xxxxX...xxxx', 'XxxxX.x.XxxxX.x.', 'X.x.....Xxxxx...', 'Xxxxx.x.X---....'),
  ...B('sync', 2, 'X.....x...x.x...', 'X.x...x...x.x...', 'X...x.x...x.x.x.', '..x...x.X...x...', 'X.....X.....x...', 'X.x...X.x...X.x.'), ...B('sync', 4, 'X..x..x.x..x..x.', 'X..x..x...x.x.xx', 'X..xx.x.X..xx.x.', 'X..X..X.....x.x.', 'X..x....X..x..x.'),
  ...B('offbeat', 2, '..x...x...x...x.', '..x...x...x.x...', 'X.....x...x...x.', '..x.x.x...x...x.'), ...B('offbeat', 4, '..x..xx...x...xx', '..xx..x...xx..x.'),
  ...B('rests', 2, 'X.x.....X.x.....', 'X.......x.x.x...', 'X---........x.x.', 'X.x.x.......x.x.', '....x.x.X.......'), ...B('rests', 4, 'X.......xxxx....', 'X---........xxxx', 'Xxx.....Xxx.....'),
  ...B('funk', 4, 'X..x.xx...x.xx..', 'X.xx..x.X.xx..x.', 'X..x..x...xxx...', 'Xx.x..xx..x.x...', 'X..xx...xx..x.x.', 'X.x..xx.X..x....'), ...B('funk', 2, 'X.x...x...x.x...', 'X...x...x.x...x.', 'X.x...x.X.x...x.'),
  ...B('trap', 2, 'X.....x...x.....', 'X.....x.x...x...', 'X---..x.X...x.x.', 'X...x.x.....x...'), ...B('trap', 4, 'X..x..x.....x.x.', 'X..X..x.X.......', 'X..x..x.X..x..x.', 'Xx.....xX..x....', 'X..x..X.x.xxx...', 'X.x.xxx.....x.x.'),
  ...B('bounce', 2, 'X.....x.x...x...', 'X---..x...x.x...', 'X.x...x.....x.x.', 'X...x...X.x.x...'), ...B('bounce', 4, 'X..x..x...x.x...', 'X..xx.x...x..x..', 'X.xx..x.X.....xx', 'X..x....x.xx....', 'X---..xxx...x...', 'X..xx..x..x.x...'),
  ...B('triplet', 3, 'XxxXxxXxxXxx', 'XxxXxxXxxX--', 'XxxX--XxxX--', 'X--XxxX--Xxx', 'XxxX.....Xxx'), ...B('shuffle', 3, 'X.xx.xX.xx.x', 'X.xx..X.xx..', 'X--x.xX--x.x', 'X.xx.xX--...', '..xx.x..xx.x', 'X.xx.xX.xX--'),
];
export const FEELS = [...new Set(RHYTHM.map(r => r.feel))];

/** Half a bar to a bar of melody, as steps on the neck from wherever it starts. The contour is stretched over the notes of the rhythm. */
export const CONTOUR = {
  climb: [0, 1, 2, 3, 4, 3, 4, 2], fall: [4, 3, 2, 1, 0, 1, 0, 0], arch: [0, 1, 2, 3, 2, 1, 0, 0], valley: [3, 2, 1, 0, 1, 2, 3, 2], turn: [1, 2, 1, 0, 1, 2, 3, 1], thirds: [0, 2, 1, 3, 2, 4, 3, 1], thirdsDown: [4, 2, 3, 1, 2, 0, 1, 0], lean: [0, 0, 1, 0, 2, 0, 1, 0], leap: [0, 3, 2, 1, 0, 3, 2, 0], sigh: [2, 1, 0, 2, 1, 0, 3, 0], answer: [3, 3, 2, 1, 2, 1, 0, 0], call: [0, 0, 2, 3, 2, 3, 4, 3], blues: [0, 2, 3, 2, 0, 2, 0, 0], hook: [3, 4, 3, 1, 2, 1, 0, 1],
};
/** Quick figures of 3 and 4 that shredders are made of. */
export const FIGURE = { four: [0, 1, 2, 3], back: [0, 1, 2, 1], down: [3, 2, 1, 0], zig: [0, 2, 1, 3], tri: [0, 1, 2], triDown: [2, 1, 0], rock: [0, 1, 0, 2], under: [1, 0, 1, 2], fallBack: [2, 1, 0, 1] };
