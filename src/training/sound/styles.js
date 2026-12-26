/**
 * The bands. Each style names a kit, the player's guitar tones, grooves, fills, bass lines and the extra players that drop in and out.
 * Pattern letters: X accent, x normal, o soft, g ghost. Rows are one or more bars separated by "|", any grid per row (16 straight, 12 triplet, 32 rolls).
 * e = energy: 0 bare, 1 held back, 2 the normal groove, 3 wide open. bpm = where it sits well.
 * Bass and guitar letters: R root, r soft root, o octave, 5 fifth, 7 seventh, m muted root, - hold.
 */
const BACK = '....X.......X...', HALF = '........X.......', E8 = 'x.x.x.x.x.x.x.x.', Q4 = 'x...x...x...x...';
const T_BACK = '...X.....X..', T_HALF = '......X.....', T_SH = 'x.xx.xx.xx.x', T_Q = 'x..x..x..x..';
const organ = (level = .16) => ({ kind: 'synths', layers: [{ part: 'pad', osc: 'square', voices: 2, spread: .06, cut: 1400, res: .1, a: .02, s: .9, r: .12, level, verb: .25, vib: 1 }] });
const strings = (level, cut = 900) => ({ kind: 'synths', layers: [{ part: 'pad', osc: 'saw', voices: 4, spread: .2, width: .95, cut, env: 500, decay: 1.6, res: .12, a: .1, d: 1, s: .85, r: .3, level, verb: .4 }] });

export const STYLES = {
  hardrock: {
    name: 'Hard rock', kit: 'rock', crush: 2, drumEq: [['hs', 8000, 1.5]], lock: .62, trim: 0, tone: [['peak', 950, 1, -1.5], ['hs', 2000, 2.5]],
    lead: { riff: { preset: 'crunch', drive: 2, bright: .58, gain: 1.05 }, lead: { preset: 'lead', drive: 0, bright: .75, gain: .8 } }, fx: { delay: .75, fb: .3, echo: .1, echoLead: .2, verb: .1, verbLead: .2, time: 1.5 },
    grooves: [
      { g: 16, e: 1, r: { kick: 'X.....x.X.......', snare: BACK, hat: E8 } }, { g: 16, e: 2, r: { kick: 'X..x..x.X.x.....', snare: BACK, ghost: '.......g.g......', hat: E8 } }, { g: 16, e: 2, r: { kick: 'X.....x.X.x.....|X..x....X.....x.', snare: BACK, hat: E8, ohat: '................|..............x.' } },
      { g: 16, e: 3, r: { kick: 'X.x...x.X.x...x.', snare: BACK, ride: E8, bell: 'x...x...x...x...' } }, { g: 16, e: 3, r: { kick: 'X.....x.X.x.....|X.x...x.X.x...x.', snare: BACK, ohat: Q4, crash2: '........o.......|................' } }, { g: 16, e: 1, bpm: [96, 400], r: { kick: 'X.....x.......x.', snare: HALF, ohat: Q4 } }, { g: 16, e: 0, r: { kick: 'X.......X.......', rim: BACK, hat: Q4 } }, { g: 16, e: 0, r: { kick: 'X.....x.........', pedal: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' } },
      { g: 12, e: 2, r: { kick: 'X....xX.....', snare: T_BACK, hat: T_SH } }, { g: 12, e: 2, r: { kick: 'X.x..xX.x...', snare: T_BACK, ghost: '....g..g....', hat: T_SH } }, { g: 12, e: 3, r: { kick: 'X.x..xX.x..x', snare: T_BACK, ride: T_SH, crash2: 'o...........' } }, { g: 12, e: 1, r: { kick: 'X.....x...x.', snare: T_HALF, ghost: '..g..g...g.g', hat: T_SH } }, { g: 12, e: 0, r: { kick: 'X.....X.....', rim: T_BACK, hat: T_Q } }],
    fills: 'rock', bass: { track: { kind: 'bass', gain: .5, grit: .5 }, lines: { 16: ['R.r.R.r.R.r.R.r.', 'R..rR.r.R..rR.5.', 'R---R-r-R---5-7-'], 12: ['R.rR.rR.rR.r', 'R--R.rR--5.7'] } },
    comp: { role: 'lead', track: { kind: 'rhythm', preset: 'crunch', gain: .4, seed: 3 }, chord: 'power', lines: { 16: ['R-----r-R---r-r-', 'R---r-r-----r-r-', 'R-------R-----r-'], 12: ['R----rr-rr--', 'R--R-rR--R-r'] } }, extras: [{ part: 'pad', from: 2, chance: .5, track: organ(.15) }, { part: 'pad', from: 3, chance: .8, track: organ(.17) }]
  },
  thrash: {
    name: 'Thrash', kit: 'metal', crush: 2, drumEq: [['hs', 7000, 2]], lock: .4, dense: true, trim: -.5, tone: [['peak', 330, .9, -1.5], ['peak', 1700, .5, 4.5], ['hs', 5000, 1]],
    lead: { riff: { preset: 'highgain', drive: 0, bright: .6, gain: .9 }, lead: { preset: 'lead', drive: 2, bright: .85, gain: .76 } }, fx: { delay: 1.5, fb: .28, echo: .03, echoLead: .15, verb: .07, verbLead: .16, time: 1.3 },
    grooves: [
      { g: 16, e: 3, bpm: [120, 400], r: { kick: 'X...X...X...X...', snare: '..X...X...X...X.', hat: E8 } }, { g: 16, e: 2, r: { kick: 'X.xxX.xxX.xxX.xx', snare: BACK, hat: Q4 } }, { g: 16, e: 3, bpm: [0, 190], r: { kick: 'xxxxxxxxxxxxxxxx', snare: BACK, ride: Q4, bell: '........x.......' } }, { g: 16, e: 2, r: { kick: 'X..X..X.X..X..X.', snare: BACK, hat: E8 } },
      { g: 16, e: 1, r: { kick: 'X...xx.x..x.X...', snare: HALF, china: Q4 } }, { g: 16, e: 1, r: { kick: 'X.....x.X.....x.', snare: BACK, ohat: Q4 } }, { g: 16, e: 0, r: { kick: 'X.......X.......', hat: Q4, pedal: '..x...x...x...x.' } },
      { g: 12, e: 2, r: { kick: 'X.xX.xX.xX.x', snare: T_BACK, hat: T_Q } }, { g: 12, e: 3, bpm: [0, 200], r: { kick: 'xxxxxxxxxxxx', snare: T_BACK, ride: T_Q } }, { g: 12, e: 1, r: { kick: 'X....xX..x..', snare: T_HALF, china: T_Q } }, { g: 12, e: 0, r: { kick: 'X.....X.....', hat: T_Q } }],
    fills: 'metal', bass: { track: { kind: 'bass', gain: .46, grit: .7 }, lines: { 16: ['R.rrR.rrR.rrR.rr', 'R.r.R.r.R.r.R.r.', 'RrRrRrRrRrRrRrRr'], 12: ['R.rR.rR.rR.r', 'RrrRrrRrrRrr'] } },
    comp: { role: 'lead', track: { kind: 'rhythm', preset: 'highgain', gain: .38, seed: 13 }, chord: 'power', lines: { 16: ['R-m.mmm.R-m.mmm.', 'R---R-r-R---r-r-', 'R-mmR-mmR-mmr-r-'], 12: ['R-mR-mR-mR-m', 'R--mmmR--mmm'] } }, extras: [{ part: 'pad', from: 3, chance: .45, track: strings(.14, 1100) }]
  },
  stoner: {
    name: 'Stoner', kit: 'arena', crush: 2.5, drumEq: [['ls', 90, 1.5]], lock: .5, trim: 0, tone: [['ls', 110, 1], ['peak', 700, .9, -1.5], ['hs', 1500, 2.5]],
    lead: { riff: { preset: 'crunch', drive: 11, bright: .42, gain: .95, eq: [['ls', 160, 3], ['lp', 5200, .6]] }, lead: { preset: 'crunch', drive: 9, bright: .6, gain: 1.05, eq: [['hp', 170, .6], ['peak', 1100, .8, 3]] } }, fx: { delay: 1, fb: .36, echo: .08, echoLead: .2, verb: .16, verbLead: .24, time: 2.1 },
    grooves: [
      { g: 16, e: 2, r: { kick: 'X.....x...x.....|X......xX.x.....', snare: BACK, ohat: Q4 } }, { g: 16, e: 3, r: { kick: 'X..x..x.X.x.....', snare: BACK, crash: 'x.......x.......', crash2: '....o.......o...', ride: '..x...x...x...x.' } }, { g: 16, e: 2, r: { kick: 'X.....xx..x.....', snare: BACK, ghost: '.g.....g.g.....g', ride: E8 } }, { g: 16, e: 1, r: { kick: 'X.....x.....x...', snare: HALF, ride: Q4, bell: 'x.......x.......' } }, { g: 16, e: 1, r: { kick: 'X.........x.....|X.....x...x.....', snare: HALF, ohat: 'x.......x.......' } }, { g: 16, e: 0, r: { kick: 'X.........x.....', ride: Q4 } },
      { g: 12, e: 2, r: { kick: 'X....xX.x...', snare: T_BACK, ride: T_SH } }, { g: 12, e: 3, r: { kick: 'X.x..xX.x...', snare: T_BACK, ohat: T_Q, crash2: 'o.....o.....' } }, { g: 12, e: 1, r: { kick: 'X.....x...x.', snare: T_HALF, ride: T_SH } }, { g: 12, e: 0, r: { kick: 'X.......x...', ride: T_Q } }],
    fills: 'rock', bass: { track: { kind: 'bass', gain: .56, grit: 1.05, bright: .4 }, lines: { 16: ['R-----r-R---5-7-', 'R---R---R-r-7-5-', 'R-------R-r-r---'], 12: ['R--R-rR--5-7', 'R-----R-rr--'] } },
    comp: { role: 'lead', track: { kind: 'rhythm', preset: 'crunch', gain: .4, seed: 29, drive: 9, bright: .42 }, chord: 'power', lines: { 16: ['R-------------r-', 'R-----r-R-------', 'R-----------r-r-'], 12: ['R-----R-r---', 'R--------r--'] } }, extras: [{ part: 'pad', from: 2, chance: .35, track: organ(.17) }]
  },
  funk: {
    name: 'Funk', kit: 'rock', crush: 2.5, drumEq: [['ls', 90, -1], ['hs', 7500, 2]], roomScale: .5, lock: .5, trim: 1.3, tone: [['peak', 350, .9, -1.5], ['hs', 6000, 1]],
    lead: { riff: { preset: 'clean', drive: 13, bright: .85, gain: 1.75, short: true }, lead: { preset: 'crunch', drive: -9, bright: .85, gain: .95, eq: [['hp', 150, .7]] } }, fx: { delay: .5, fb: .2, echo: .04, echoLead: .12, verb: .12, verbLead: .17, time: 1.1 },
    grooves: [
      { g: 16, e: 2, r: { kick: 'X..x..x...x..x..', snare: BACK, ghost: '.......g.g.....g', hat: 'x.xxx.xxx.xxx.xx', ohat: '..............x.' } }, { g: 16, e: 2, r: { kick: 'X.x.......xx....', snare: BACK, ghost: '.......g.g....g.', hat: 'xoxoxoxoxoxoxoxo' } }, { g: 16, e: 3, r: { kick: 'X..x..x.x.x..x..', snare: BACK, clap: BACK, ghost: '.g.....g.g......', hat: 'x.x.x.x.x.x.x.x.', ohat: '..x...x...x...x.', shaker: 'xoxoxoxoxoxoxoxo' } }, { g: 16, e: 3, r: { kick: 'X..x....x.x.....|X.x....x..x..x..', snare: BACK, ghost: '.......g.g.....g', ride: E8, bell: '..x...x...x...x.' } }, { g: 16, e: 1, r: { kick: 'X.........x.....', snare: BACK, hat: E8 } }, { g: 16, e: 0, r: { kick: 'X.........x.....', rim: BACK, shaker: 'xoxoxoxoxoxoxoxo' } },
      { g: 12, e: 2, r: { kick: 'X....x..x...', snare: T_BACK, ghost: '..g..g.g....', hat: T_SH } }, { g: 12, e: 3, r: { kick: 'X.x..x..x..x', snare: T_BACK, ghost: '..g..g......', ride: T_SH } }, { g: 12, e: 1, r: { kick: 'X.......x...', snare: T_BACK, hat: T_Q } }, { g: 12, e: 0, r: { kick: 'X.......x...', rim: T_BACK, hat: T_SH } }],
    fills: 'funk', bass: { track: { kind: 'bass', gain: .56, grit: .22, bright: .85 }, lines: { 16: ['R..o..7.R.mo..57', 'R.mR..o...R.7.o.', 'R...mR.o..m5.7o.'], 12: ['R.oR.mR.57.o', 'R..m.RR.o7.5'] } },
    comp: { role: 'both', track: { kind: 'clean', gain: .3, level: .8, wet: .04, verb: .12, bright: .9 }, chord: 'high', lines: { 16: ['..m.r.mm..m.r.m.', '....r..m....r.mr', '.mr.m..r.m..m.r.'], 12: ['..mr.m..mr.m', '...r.....r.m'] } }, extras: [{ part: 'pad', from: 2, chance: .5, track: organ(.17), stabs: true }]
  },
  trapmetal: {
    name: 'Trap metal', kit: 'trap', crush: 2, drumEq: [], lock: .55, trim: 0, tone: [['peak', 300, .9, -1.5], ['peak', 1700, .5, 4], ['hs', 4500, 2.5]],
    lead: { riff: { preset: 'highgain', drive: 2, bright: .55, gain: 1.1, eq: [['hp', 95, .7]] }, lead: { preset: 'lead', drive: 1, bright: .8, gain: .7 } }, fx: { delay: .75, fb: .34, echo: .06, echoLead: .2, verb: .1, verbLead: .22, time: 1.8 },
    grooves: [
      { g: 16, e: 3, r: { kick: 'X..x..X.....x...|X..x....X.......', snare: HALF, clap: HALF, hat: 'x.x.x.x.x.x.x.x.|x.x.x.x.xxxxx.x.' } }, { g: 16, e: 3, r: { kick: 'X..x..X.....x...|X.....X...x..x..', snare: HALF, clap: HALF, hat: 'x...x...x...x.x.x...x...xxxxx...|x...x...x...x...x...xxxxx.x.xxxx', ohat: '..............x.|................' } }, { g: 16, e: 2, r: { kick: 'X.........x.....|X.......x.......', snare: HALF, hat: 'x.x.x.x.x.x.x.x.|x.x.x.x...x.x.x.', rim: '................|......x.........' } }, { g: 16, e: 2, r: { kick: 'X.....x...x.....', snare: HALF, clap: HALF, hat: 'x.x.x.x.x.x.x.x.x.xxx.x.' } }, { g: 16, e: 1, r: { kick: 'X.........x.....', snare: HALF, hat: Q4 } }, { g: 16, e: 0, r: { rim: HALF, hat: 'x...x...x...x...|x...x...x.x.x...', kick: 'X...............' } },
      { g: 12, e: 3, r: { kick: 'X.x..xX..x..', snare: T_HALF, clap: T_HALF, hat: 'xxxxxxxxxxxx' } }, { g: 12, e: 2, r: { kick: 'X....x...x..', snare: T_HALF, hat: T_SH } }, { g: 12, e: 1, r: { kick: 'X........x..', snare: T_HALF, hat: T_Q } }],
    fills: 'trap', bass: { follow: 'kick', track: { kind: 'synths', gain: .48, layers: [{ part: 'bass', kind: '808', drive: 2.6 }] } },
    comp: { role: 'lead', track: { kind: 'rhythm', preset: 'highgain', gain: .34, seed: 23, drive: 2, eq: [['hp', 110, .7]] }, chord: 'power', lines: { 16: ['R--r--R-----r---', 'R-----------r-r-', 'R--R--R---------'], 12: ['R-r--rR-----', 'R-----R--r--'] } }, extras: [{ part: 'pad', from: 2, chance: .55, track: strings(.17, 700) }, { part: 'bell', from: 1, chance: .4, track: { kind: 'synths', layers: [{ part: 'bell', osc: 'square', cut: 1500, env: 4200, decay: .5, res: .2, a: .002, d: .5, s: .12, r: .3, level: .16, delay: 1.5, wet: .3, verb: .6 }] } }]
  },
  hiphop: {
    name: 'Hip-hop bounce', kit: 'trap', crush: 1.5, drumEq: [['hs', 9000, -1]], lock: .66, trim: 0, tone: [['peak', 300, .9, -1.5], ['hs', 1800, 1.5], ['hs', 5000, 2]],
    lead: { riff: { preset: 'crunch', drive: -5, bright: .62, gain: 1.2, eq: [['hp', 95, .7]] }, lead: { preset: 'crunch', drive: -6, bright: .72, gain: 1.35, eq: [['hp', 170, .7], ['peak', 1500, .8, 2]] } }, fx: { delay: .75, fb: .3, echo: .1, echoLead: .2, verb: .14, verbLead: .22, time: 1.6 },
    grooves: [
      { g: 16, e: 2, r: { kick: 'X..x..X...x.....', snare: BACK, clap: BACK, hat: E8 } }, { g: 16, e: 2, r: { kick: 'X......xX.x.....|X......x..x..x..', snare: BACK, ghost: '.......g.g......', hat: E8, ohat: '..............x.|................' } }, { g: 16, e: 3, r: { kick: 'X..X..X..x..X...', clap: '....X..o....X...', snare: BACK, hat: 'x.xxx.x.x.xxx.x.', shaker: 'xoxoxoxoxoxoxoxo' } }, { g: 16, e: 3, r: { kick: 'X..x..X...x.....|X..x..x..x..x...', snare: BACK, clap: BACK, hat: 'x...x...x.x.x...x...x...xxxxx...|x...x.x.x...x...x.x.x...x...x.x.', ohat: '..x.............|..x.............' } }, { g: 16, e: 1, r: { kick: 'X..x......x.....', rim: BACK, hat: E8 } }, { g: 16, e: 0, r: { kick: 'X...............', clap: BACK, shaker: 'xoxoxoxoxoxoxoxo' } },
      { g: 12, e: 2, r: { kick: 'X....xX.x...', snare: T_BACK, clap: T_BACK, hat: T_SH } }, { g: 12, e: 3, r: { kick: 'X.x..x..x..x', snare: T_BACK, clap: T_BACK, hat: 'xxxxxxxxxxxx' } }, { g: 12, e: 1, r: { kick: 'X.......x...', rim: T_BACK, hat: T_SH } }],
    fills: 'hiphop', bass: { follow: 'kick', track: { kind: 'synths', gain: .46, layers: [{ part: 'bass', kind: '808', drive: 1.8 }] } },
    comp: null, extras: [{ part: 'pad', from: 1, chance: .5, track: strings(.13, 800) }, { part: 'bell', from: 2, chance: .55, track: { kind: 'synths', layers: [{ part: 'bell', osc: 'pulse', cut: 1300, env: 3200, decay: .35, res: .2, a: .002, d: .4, s: .1, r: .25, level: .17, delay: .75, wet: .28, verb: .4 }] } }]
  },
  synthwave: {
    name: 'Synthwave', kit: 'retro', crush: 1.5, drumEq: [], lock: 9, trim: 0, tone: [['peak', 420, .9, -2], ['hs', 2500, 1.5], ['hs', 5000, 2]],
    lead: { riff: { preset: 'crunch', drive: 0, bright: .7, gain: .95, eq: [['hp', 110, .7]] }, lead: { preset: 'lead', drive: -3, bright: .8, gain: .92 } }, fx: { delay: .75, fb: .38, echo: .14, echoLead: .26, verb: .18, verbLead: .28, time: 2.2 },
    grooves: [
      { g: 16, e: 2, r: { kick: 'X...X...X...X...', snare: BACK, hat: '..x...x...x...x.' } }, { g: 16, e: 3, r: { kick: 'X...X...X...X...', snare: BACK, clap: BACK, hat: 'x.xxx.xxx.xxx.xx', ohat: '..x...x...x...x.' } }, { g: 16, e: 2, r: { kick: 'X.......X.x.....', snare: BACK, hat: 'x.x.x.x.x.x.x.x.', tom3: '..............x.|................' } }, { g: 16, e: 1, r: { kick: 'X.....x.X.......', snare: BACK, hat: Q4 } }, { g: 16, e: 0, r: { kick: 'X...X...X...X...', hat: '..x...x...x...x.' } },
      { g: 12, e: 2, r: { kick: 'X..X..X..X..', snare: T_BACK, hat: '..x..x..x..x' } }, { g: 12, e: 3, r: { kick: 'X..X..X..X..', snare: T_BACK, hat: T_SH, ohat: '..x..x..x..x' } }, { g: 12, e: 1, r: { kick: 'X.....X.....', snare: T_BACK, hat: T_Q } }],
    fills: 'synth', bass: { always: true, track: { kind: 'synths', gain: .62, layers: [{ part: 'bass', osc: 'saw', voices: 2, spread: .07, width: .1, sub: .8, cut: 420, env: 2100, decay: .16, res: .45, a: .002, d: .2, s: .55, r: .03, gate: .82, level: .75, pump: .55 }] }, lines: { 16: ['RrorRrOrRrorROro', 'R.rrR.rrR.rrR.oo', 'RroRroRrRroRroRo'], 12: ['RroRroRroRro', 'R.oR.oR.oR.5'] } },
    comp: null, extras: [{ part: 'pad', from: 0, chance: .85, track: { kind: 'synths', gain: .4, layers: [{ part: 'pad', osc: 'saw', voices: 5, spread: .22, width: 1, cut: 950, env: 900, decay: 1.6, res: .12, a: .06, d: 1, s: .85, r: .3, level: .5, verb: .4, pump: .5 }] } }, { part: 'arp', from: 2, chance: .5, track: { kind: 'synths', gain: .4, layers: [{ part: 'arp', osc: 'pulse', voices: 2, spread: .08, width: .8, cut: 1400, env: 3600, decay: .2, res: .3, a: .002, d: .16, s: .3, r: .08, level: .34, delay: .75, wet: .26, verb: .3, pump: .4 }] } }]
  }
};
// variations on the bands above, so more names than these find a home
const like = (base, o) => ({ ...STYLES[base], ...o });
STYLES.arena = like('hardrock', { name: 'Arena rock', kit: 'arena', grooves: [{ g: 16, e: 1, r: { stomp: 'X.....X.X.......', clap: '............X...' } }, { g: 16, e: 0, r: { stomp: 'X.....X.X.......', clap: '............X...' } }, { g: 16, e: 3, r: { kick: 'X.....x.X.x...x.', snare: BACK, ride: Q4, crash2: 'o.......o.......', clap: '....x.......x...' } }, ...STYLES.hardrock.grooves.filter(g => g.e >= 2 || g.g === 12)], fx: { ...STYLES.hardrock.fx, verb: .14, verbLead: .26, time: 2.2 } });
STYLES.metal = like('thrash', { name: 'Metal', grooves: STYLES.thrash.grooves.filter(g => !(g.r.snare || '').startsWith('..X')) });
STYLES.blues = like('hardrock', { name: 'Blues rock', lead: { riff: { preset: 'crunch', drive: -7, bright: .62, gain: 1.05 }, lead: { preset: 'crunch', drive: -4, bright: .72, gain: .95, eq: [['hp', 150, .7], ['peak', 1300, .8, 2]] } } });
STYLES.punk = like('hardrock', { name: 'Punk', kit: 'metal', grooves: [{ g: 16, e: 3, r: { kick: 'X.....x.X.x.....', snare: BACK, ohat: Q4 } }, { g: 16, e: 3, bpm: [140, 400], r: { kick: 'X...X...X...X...', snare: '..X...X...X...X.', hat: E8 } }, ...STYLES.hardrock.grooves.filter(g => g.e < 3 || g.g === 12)] });

const ALIAS = [[/trap.?metal|phonk|rage|numetal|industrial/, 'trapmetal'], [/trap|hip|hop|rap|bounce|boom|drill|lofi|rnb|soul/, 'hiphop'], [/synth|retro|outrun|electro|edm|house|techno|pop|disco/, 'synthwave'], [/thrash|speed/, 'thrash'], [/stoner|doom|sludge|desert|fuzz|grunge/, 'stoner'], [/metal|djent|core/, 'metal'], [/funk|groove|reggae/, 'funk'], [/punk|garage/, 'punk'], [/arena|stadium|anthem|glam/, 'arena'], [/blues|shuffle|country/, 'blues']];
/** Any style name to one of ours. Unknown names get hard rock. */
export function styleOf(name) { const s = String(name || '').toLowerCase().replace(/[^a-z]/g, ''); if (STYLES[s]) return s; for (const [re, id] of ALIAS) if (re.test(s)) return id; return 'hardrock'; }
export const STYLE_NAMES = Object.keys(STYLES);

/** Fill lines by family, grid and length in beats. s snare, S loud, g ghost, 1 2 3 toms, k kick, b kick+snare, c clap, h hat, o open hat, x crash+kick, "." rest. Two slots per letter when the line is twice as long. */
export const FILLS = {
  rock: { 16: { 1: ['s.ss', '.sss', '1.23', 'ss13', 's123', 'S.k3'], 2: ['S.ss1123', 'ss112233', 's.s.1.3.', 'S..S..33', 'skkskks3', '....s123'], 4: ['S...S.s.ss112233', 's.sss.ss11122333', 'b.b.s.s.ssss1133', 'S..S..S.ss112233'] }, 12: { 1: ['sss', 's13', 's.3', '.ss'], 2: ['sss123', 's.s1.3', 'S..ss3', 's11233'], 4: ['S.sS.ss11233', 'sss111222333', 'S..S..s.s1.3'] } },
  metal: { 16: { 1: ['ssss', 'bkbk', 's1k3', 'ss13'], 2: ['ssss1133', 's1kks3kk', 'bkkbkkb3', 'sskkssk3'], 4: ['b.b.b.b.ssss1133', 'sskksskkssss1133', 's1kk23kks1kk2333', 'x..x..x.ssss1123'] }, 12: { 1: ['sss', 'skk', 's13'], 2: ['ssssss', 'sss123', 'skkskk'], 4: ['b..b..ssssss', 'sss111222333', 'skkskksss123'] } },
  funk: { 16: { 1: ['sg.s', 's..3', 's.gs', '.gss'], 2: ['sggsg.ss', 's.gs.s13', '..s.gss.', 'S.gk.s1.'], 4: ['s..s..s.g.gs1.3.', 'k.sg.ks.s.gs1123', 'S.......s.gsg.ss'] }, 12: { 1: ['sgs', 's.3', '.gs'], 2: ['s.sg.s', 'sgs1.3'], 4: ['s.gs.gs.s1.3', 'S.....s.s1.3'] } },
  trap: { 16: { 1: ['ssss', 'c.cc', '.sss', 'ssssssss'], 2: ['s.s.ssss', '........', 'c.c.cccc', 's.s.s.s.ssssssss'], 4: ['x...............', 's...s...s.s.ssss', 'x.......s.s.ssss'] }, 12: { 1: ['sss', '.ss'], 2: ['s.ssss', '......'], 4: ['x...........', 's..s..s.ssss'] } },
  hiphop: { 16: { 1: ['..ss', 's..s', '....', '.k.s'], 2: ['....s.ss', 'k..ks..s', '........', 'c..c..cc'], 4: ['x...............', 'k..ks..k..s.s.ss', 'x.......k..ks.ss'] }, 12: { 1: ['.ss', 's.s'], 2: ['s..s.s', '......'], 4: ['x...........', 'k..s..k.ss.s'] } },
  synth: { 16: { 1: ['1123', '.1.3', 's.23'], 2: ['1.1.2.33', 's.s.1.23', '11.22.33'], 4: ['s...s.s.11.22.33', '1.1.1.1.2.2.33.3', 's.s.s.s.ssss1233'] }, 12: { 1: ['123', '1.3'], 2: ['112233', 's.s123'], 4: ['s..s..112233', '111222333sss'] } }
};
