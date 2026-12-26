import { Score } from '../score.js';
/** Hard rock shuffle in A, 132 BPM. Twelve steps per bar. */
export const meta = { id: 'demo-devil-takes-the-wheel', title: 'Devil Takes the Wheel', artist: 'Colt Malice & the Getaway', album: 'Dead Man Driving', year: 1979, genre: 'Hard Rock', bpm: 132, art: { a: '#ff3019', b: '#0b0a0c', c: '#efe6d2', motif: 'wheel' } };
export function build() {
  const S = new Score({ bpm: 132, trem: 6 }), g = (bar, l, o) => { S.play('gtr', bar, l, o); S.play('bass', bar, l, { tr: -12, charted: false }); }, L = (bar, l, o) => S.play('lead', bar, l, o);
  const R1 = 'A2:5/GR1 - A2:m/G5 C3:5/RY3 - A2:m/G5 D3:5/YB1 - D#3:5/BO4 D3:5/YB2 - C3:5/RY4', R2 = 'A2:5/GR1 - - . . G2:5/G4 A2:5/GR2 - . . E2:m/G5 G2:m/R5', R2b = 'A2:5/GR1 - - . . . . . . . . .', CLIMB = 'A2:5/GR1 - A2:5/GR4 C3:5/RY2 - C3:5/RY4 D3:5/YB1 - D3:5/YB4 D#3:5/BO2 - E3:5/BO5';
  const fillA = '. . . . . . E4:s/Y3 - D4/R4 C4:h/G5 - A3/G3', fillB = '. . . E4/Y3 G4:h/B5 A4:v/O2 - - G4/B4 - E4/Y3 D4/R4';
  const DR = { kick: 'X....xX.....', snare: '...X.....X..', hat: 'x.xx.xx.xx.x' }, DC = { kick: 'X.x..xX.x...', snare: '...X.....X..', crash: 'o.....o.....', ride: 'x.xx.xx.xx.x' }, FILL = { kick: 'X.....X.....', snare: 'X.xX.x......', tom1: '......XxX...', tom3: '.........XxX' };
  const groove = (bar, n, d = DR) => { S.hit(bar, 0, 'crash', .9); S.beatLine(bar, d, n - 1); S.beatLine(bar + n - 1, FILL); };

  // ---- intro: the riff alone, then everyone
  const I = S.section('Hot-Wired', 'intro', 8, .5); for (const b of [0, 2, 4, 6]) S.play('gtr', I + b, `${R1} | ${b % 4 === 2 ? R2b : R2}`); L(I + 3, fillA); L(I + 7, fillB); S.play('bass', I + 4, [R1, R2, R1, R2b].join(' | '), { tr: -12, charted: false });
  S.beatLine(I, { hat: 'x..x..x..x..' }, 3); S.beatLine(I + 3, { hat: 'x..x..', snare: '......X.xX.x' }); groove(I + 4, 4); S.star([I + 4, 2]);

  // ---- verse: stabs answered by a slide lick
  const V = ['A2:5/GR1 - - . A2:m/G5 A2:m/G4 A2:m/G3 - A2:m/G5 C3:5/RY2 - A2:5/GR3', '- - - . . . . . . . . .', 'A2:5/GR1 - - . A2:m/G5 A2:m/G4 A2:m/G3 - A2:m/G5 C3:5/RY2 - D3:5/YB3', '- - - . . . . . . . . .', 'D3:5/YB1 - - . D3:m/Y5 D3:m/Y4 D3:m/Y3 - D3:m/Y5 F3:5/BO2 - D3:5/YB3', '- - - . . . . . . . . .', 'E3:5/YB1 - - . E3:m/Y5 E3:m/Y4 G3:5/BO1 - - . G3:m/B5 G3:m/B4', CLIMB];
  const verse = (at, busy) => { g(at, V.join(' | ')); L(at + 1, '. . . G4:s/O2 - E4:h/B4 D4/Y3 - C4:h/R5 A3:v/G2 - -'); L(at + 3, busy ? '. . . A4/O3 G4:h/B5 E4:h/Y4 G4/B2 E4:h/Y5 D4:h/R4 E4:v/Y3 - -' : '. . . A3/G3 C4:h/R5 D4/Y3 D#4:h/B5 E4:v/O2 - - - -'); L(at + 5, '. . . C5:s/O2 - A4:h/B4 G4/Y3 - F4:h/R5 D4:v/G2 - -'); groove(at, 8); S.star([at + (busy ? 4 : 2), 2]); };
  // ---- chorus: the hook sings over open chords
  const H = ['E5:v/O1 - - - - D5/B3 C5/Y2 - D5/B4 C5:h/Y4 - A4/R3', 'G4/G2 - A4/R4 B4/Y1 - - - - - . . G4/G4', 'A4/G1 - C5/R4 D5/Y2 - - - - - F5/O3 - E5/B4', 'D5/Y1 - C5:h/R4 A4:v/G2 - - - - - . . .', 'E5:v/O1 - - - - D5/B3 C5/Y2 - D5/B4 C5:h/Y4 - A4/R3', 'G4/G2 - B4/R4 D5/Y1 - - - - - . . E5/B4', 'F5/O1 - E5:h/B4 D5/Y2 - - F5/O2 - E5:h/B4 D5/Y3 - C5/R4', 'B4/G1 - D5/Y4 E5:v/B1 - - - - - . . .'];
  const ST = (c) => `${c}:5 - - - - ${c}:5 ${c}:5 - ${c}:5 ${c}:5 - -`, chorus = (at, last) => { const ch = ['A2', 'G2', 'D3', 'A2', 'A2', 'G2', 'D3']; g(at, ch.map(ST).join(' | '), { charted: false }); g(at + 7, last ? 'E2:5 - - - - - E2:5 - - - - -' : 'E2:5 - - - - - E3:5/YB3 - E3:5/YB5 D3:5/RY3 - B2:5/GR4', { charted: !last }); L(at, H.join(' | ')); S.play('organ', at, ['A3+C4+E4', 'G3+B3+D4', 'A3+D4+F4', 'A3+C4+E4', 'A3+C4+E4', 'G3+B3+D4', 'A3+D4+F4', 'G#3+B3+E4'].join(' | ')); groove(at, 8, DC); S.beatLine(at, { shaker: 'x.xx.xx.xx.x' }, 8, .8); S.star([at, 2], ...(last ? [] : [[at + 4, 2]])).cue(at, 'hit', .8); };

  verse(S.section('Verse 1', 'verse', 8, .55), false); chorus(S.section('Chorus 1', 'chorus', 8, .82));
  const J = S.section('Pit Stop', 'verse', 4, .6); g(J, [R1, R2, R1, R2b].join(' | ')); L(J + 3, fillB); groove(J, 4);
  verse(S.section('Verse 2', 'verse', 8, .6), true); chorus(S.section('Chorus 2', 'chorus', 8, .85));

  // ---- bridge: half time, then the climb
  const B = S.section('Bridge', 'breakdown', 6, .48), heavy = (c, a, m) => `${c}:5/${a}1 - - - - - ${c}:m/${m}5 ${c}:m/${m}4 ${c}:m/${m}5 ${c}:m/${m}3 ${c}:m/${m}5 ${c}:m/${m}4`;
  g(B, [heavy('F2', 'GR', 'G'), heavy('G2', 'RY', 'R'), 'A2:5/YB1 - - - - - A2:m/Y5 A2:m/Y4 A2:m/Y5 C3:5/BO2 - -', '- - - . . . E3:5/BO2 - D3:5/YB4 C3:5/RY2 - A2:5/GR4', heavy('F2', 'GR', 'G'), heavy('G2', 'RY', 'R')].join(' | ')); S.play('organ', B, 'F3+A3+C4 | G3+B3+D4 | A3+C4+E4 | - | F3+A3+C4 | G3+B3+D4'); S.beatLine(B, { kick: 'X.....x...x.|X.....x...x.|X....x......|x...........', snare: '......X.....|......X.....|......X.....|......X..X.x', hat: 'o..o..o..o..|o..o..o..o..|o..o..o..o..|o..o..o..o..' }); S.beatLine(B + 4, { kick: 'X.....x...x.', snare: '......X.....', hat: 'o..o..o..o..' }, 2); S.hit(B, 0, 'crash').cue(B, 'break', .7).star([B + 1, 3]);
  const U = S.section('Redline', 'build', 2, .7); g(U, 'E2:mz/G1% - - - - - - - - - - - | E2:mz/R1% - - - - - - - . E3:5/BO1 - .'); S.beatLine(U, { snare: 'o..o..o..o..|x.xx.xxxxX..', kick: 'x.....x.....|x..x..x..X..' }).hit(U, 0, 'riser', 1, 3.4).cue(U, 'build', .9);

  // ---- solo
  const Z = S.section('Solo', 'solo', 16, .95); S.cue(Z, 'drop', 1).star([Z, 2], [Z + 6, 2], [Z + 12, 2]);
  L(Z, ['E5:b2/B1 - - - - - D5/Y3 - C5:h/R4 A4/G2 - C5/R5', 'D5:v/Y1 - - - - - . . . A4/G3 C5:h/R5 D5:h/Y4', 'E5/O2 D5:h/B5 C5:h/Y4 D5/B3 C5:h/Y5 A4:h/R4 C5/Y2 A4:h/R5 G4:h/G4 A4/Y3 G4:h/R5 E4:h/G4', 'A4:s/R1 - - - - - - - . . E4/G4 G4:h/R5',
    'A4/R2 C5:h/Y5 D5:h/B4 C5/R3 D5:h/Y5 F5:h/B4 D5/Y2 F5:h/B5 A5:h/O4 F5/Y3 A5:h/B5 C6:h/O4', 'D6:b2/O1 - - - - - C6/B3 - A5:h/Y4 F5/R2 - D5/G4', 'A5/O2 E5:h/Y5 C5:h/G4 A5/O3 E5:h/Y5 C5:h/G4 A5/O2 F5:h/B5 C5:h/G4 A5/O3 F5:h/B5 C5:h/G4', 'A5/O2 E5:h/Y5 C5:h/G4 A5/O3 E5:h/Y5 C5:h/G4 G5/B2 E5:h/Y5 B4:h/G4 G5/B3 E5:h/Y5 B4:h/G4',
    'E5:t/B2 B4:t/R5 G#4:t/G4 E5:t/B3 B4:t/R5 G#4:t/G4 G#5:t/O2 E5:t/B5 B4:t/R4 G#5:t/O3 E5:t/B5 B4:t/R4', 'F5:t/O2 D5:t/Y5 A4:t/G4 F5:t/O3 D5:t/Y5 A4:t/G4 A5:t/O2 F5:t/B5 D5:t/Y4 A5:t/O3 F5:t/B5 D5:t/Y4', 'A4+D5/YB1 - A4+C5/RY3 . . A4+D5/YB4 - A4+C5/RY2 . A4+D5/YB3 - A4+C5/RY4', 'A5:v/O1 - - - - - G5/B3 - E5:h/Y4 D5/R2 - C5/G4',
    'A5/O2 G5:h/B5 E5:h/Y5 G5/B4 E5:h/Y5 D5:h/R5 E5/B3 D5:h/Y5 C5:h/R5 D5/Y4 C5:h/R5 A4:h/G5 C5/B2 A4:h/Y5 G4:h/R5 A4/Y4 G4:h/R5 E4:h/G5 G4/B3 E4:h/Y5 D4:h/R5 E4/Y4 D4:h/R5 C4:h/G5', 'D4/G2 E4:h/R5 G4:h/Y4 A4/R3 C5:h/Y5 D5:h/B4 E5/Y2 G5:h/B5 A5:h/O4 C6/B3 - D6/O3', 'E6:b2/O1 - - - - - - - - - - -', '- - - - - - D6/B2 - C6:h/Y4 A5:v/R2 - -'].join(' | '));
  const shuf = (c) => `${c}:5 - ${c}:m ${c}:5 - ${c}:m ${c}:5 - ${c}:m ${c}:5 - ${c}:m`; g(Z, [R1, R2, R1, R2, shuf('D3'), shuf('D3'), shuf('A2'), shuf('A2'), shuf('E2'), shuf('D3'), R1, R2, shuf('D3'), shuf('E2'), R1, CLIMB].join(' | '), { charted: false, vel: .9 }); groove(Z, 8, DC); groove(Z + 8, 8, DC);

  chorus(S.section('Final Chorus', 'chorus', 8, 1), true);
  const O = S.section('Skid Marks', 'outro', 5, .75); g(O, [R1, R2, R1, CLIMB, 'A2:5/GR1 - - - - - - - - - - -'].join(' | ')); L(O + 1, fillB); groove(O, 4); S.hit(O + 4, 0, 'crash').hit(O + 4, 0, 'crash2').hit(O + 4, 0, 'kick').hit(O + 4, 0, 'impact', .5).cue(O + 4, 'hit', 1); L(O + 4, 'A5:v/YO1 - - - - - - - - - - -');
  return S;
}
export const mix = { target: -9.5, previewBar: 16, tone: [['peak', 950, 1, -2.2], ['hs', 7000, .7, 1]], stems: [
  { name: 'drums', gain: 1, tracks: [{ kind: 'drums', kit: 'rock', crush: 2, eq: [['hs', 8000, 1.5]] }, { kind: 'bass', part: 'bass', gain: .5, grit: .5 }] },
  { name: 'rhythm', gain: .62, lead: true, tracks: [{ kind: 'rhythm', part: 'gtr', preset: 'crunch', seed: 3 }] },
  { name: 'lead', gain: .7, lead: true, tracks: [{ kind: 'lead', part: 'lead', delay: 1, wet: .2 }] },
  { name: 'keys', gain: .5, tracks: [{ kind: 'synths', layers: [{ part: 'organ', osc: 'square', voices: 2, spread: .06, cut: 1400, res: .1, a: .02, s: .9, r: .12, level: .16, verb: .25, vib: 1 }] }] }
] };
