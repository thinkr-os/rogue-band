/** Every number that decides how hard a raid is, in one object so the simulation can turn the knobs. Times in seconds unless the name says beats. */
export const TUNE = {
  // your hands
  note: 10, acc: { perfect: 1.5, great: 1, good: .75 }, hold: .5, roll: .6, star: 2, combo: .5, auto: { clone: .5, overload: .6, lightning: 1, assist: 1 },
  refAcc: 1.22, refCombo: 2.1,                       // what an ordinary good player's average note is worth; foes are sized with it
  graze: .35,                                        // of a heavy claw parried with no more than a Good gets through
  riposte: .4,                                       // a parried claw strikes back for this many seconds of ordinary playing, whatever your combo
  // your skin
  coverMax: 100, guardShare: .5, guardFade: .5,      // Guard holds at most half your Cover and halves at every door
  burst: { share: .34, seconds: 8 },                 // no more than this part of your Cover can go in this long
  last: { cover: 1, seconds: 8 },                    // once a song: what the attack that should finish you leaves, and how long nothing else lands
  pride: { base: .6, step: .4 },                     // what a landed claw costs, by the multiplier you had when it came: x1 60%, x2 100%, x4 180%
  // foes, by act 1..3
  hp: [1.35, 2.5, 4], dmg: [.95, 1.3, 1.65], node: { gig: { hp: 1, dmg: 1 }, medley: { hp: 1, dmg: .62 }, elite: { hp: 1, dmg: 2 }, boss: { hp: 1, dmg: 2 } },
  par: { ref: .95, dmg: .6, hp: 2.2 },               // rules.par: how well this player usually does (0..1). Foes are sized to the person; playing better than usual pays in full
  heatHp: .02, heatDmg: .02,                         // per Heat level
  mix: .35,                                          // how much of a foe's size follows the room's own density instead of the song's average
  fill: { corridor: .72, ambush: .85, vault: .3, trap: .6, breather: .3, shrine: .4, showdown: .7, getaway: 0 },   // seconds of ordinary play that a room's foes soak up, per second of room
  straggle: { time: 5, anger: .4, rooms: ['corridor', 'ambush', 'trap', 'vault', 'showdown'], not: ['case', 'barrier', 'choir', 'cctv', 'superfan'] },   // a room cleared this long before its end draws one more foe
  /** Somebody with a job of their own. fill: seconds of ordinary play they soak up per second they are there, by job, and by act on top. rest: turns they take off on top of their own. weak: what they take in the parts of a song they cannot stand. crowd: how big a helper may be. */
  duel: { fill: { boss: .78, elite: .54 }, act: [1, .84, .72], rest: 0, weak: 1.4, crowd: .5 },
  room: { song: 14, clip: 11 },                      // how long a room would like to be
  maxFoes: 5, anger: .15, angerMax: .45,             // everybody who follows you hits this much harder, per room and at most
  // telegraphs
  lead: 1.64, near: 1.25, slots: [1, 1, 2], share: .55, refUnit: 2.2, clawMax: 5.5,
  // alarm: over a whole song, per event
  alarm: { song: 3.5, full: 200, stray: .1, follow: .1, followMax: .2, clean: -.2, cleared: -.05 },
  // loot
  drop: { ordinary: .16, elite: 1, boss: 1, minion: 0 }, looting: .12, swag: 1,
  breather: { perBeat: .9, cap: 9 }, need: .8,       // share of a vault's lock you have to hit
  doors: { odds: .74, lead: 1.6, air: .45, busy: 1.35 },
};
/** What every step of the Alarm does. They add up. `on` is read by the Raid. */
export const ALARM = [
  { level: 0, name: 'Nobody Suspects', text: 'All quiet.' },
  { level: 1, name: 'Murmurs', text: 'Every attack brings one more claw.' },
  { level: 2, name: 'Radio Chatter', text: 'One more foe can attack at the same time.' },
  { level: 3, name: 'Lockdown', text: 'Ambushes are played one difficulty higher.' },
  { level: 4, name: 'Reinforcements', text: 'A Security Guard joins every room.' },
  { level: 5, name: 'Manhunt', text: 'Yet another foe can attack at the same time, and everything hits 25% harder.' },
];
/** Rules that always hold, for the help screen. */
export const RULES_TEXT = [
  'Parrying a claw strikes back at the foe who threw it, hard, whatever your combo.',
  'A missed claw costs Cover. An ordinary miss only costs combo.',
  'Pride comes before the fall: the higher your multiplier stood, the more a missed claw costs. 60% at x1, all of it at x2, 180% at x4.',
  'A stray strum raises the Alarm.',
  'Guard goes before Cover. Half of it is gone after every door.',
  'However bad it gets, no more than a third of your Cover can go within eight seconds.',
  'Once per song, the attack that should finish you leaves you with 1 Cover. For eight seconds nothing else lands. Then everything does.',
  'A heavy claw wants a Great or better. A Good lets a third of it through.',
  'Hits strike whoever stands in front: ordinary people first, then elites, the boss last.',
  'A foe still standing when its room ends follows you, raises the Alarm and hits 15% harder, up to three times. A boss was coming with you anyway.',
  'A room with a boss in it is a round. Take more off them than they take off you and the round is yours, and so is what lies in that room.',
  'Drop a foe before its attack begins and the claws fall off. What has been thrown keeps flying.',
  'Clear a room early and somebody comes to look: annoyed (40% harder hits) and carrying double swag.',
  'Pick no door and the most dangerous one opens.',
];
