import { BOSSES } from '../../game/bosses.js';
import { defineFoe } from './foes.js';
import { CITY, GUARDS } from './city.js';
/**
 * BOSSES. A boss is there from the second room to the last note. It has phases: phase k begins when its health falls to `at` of the full bar. No hit ever skips a phase, all claws on the
 * highway fall off when one begins, and the boss needs a turn to collect itself (it takes half again as much damage meanwhile).
 * A phase may change moves, tempo of attack (rest), weight (power) and what it is made of (defend, hooks, aura). hp is relative: 1 fills the usual Showdown.
 * `encore` is one phase more, for high Heat.
 */
const played = (h) => h.source === 'note';
const boss = (id, name, kind, d) => ({ id, name, kind, swag: kind === 'hero' ? 45 : 22, rest: 1, order: -20, fixed: true, hp: 1, power: 7, seq: d.phases[0].seq, ...d });

const hero = (id, d) => { const b = BOSSES.find(x => x.id === id) || {}; return boss(id, b.name || id, 'hero', { title: b.title || '', color: b.color || '#ffe9a8', flavor: b.bio || '', taunts: b.taunts || {}, icon: 'hero_' + id, acts: [0, 0, 0], ...d }); };
/** The seven Heroes of the career, as something you fight with a whole song instead of a tug of war. */
export const HEROES = [
  hero('wade', { hp: .92, power: 6, text: 'Asks for quiet, asks for a hug, and thanks everybody by name. Once he believes in himself, every miss of yours makes him stronger.', counter: 'Hold the hugs, and do not give him anything to be kind about.',
    phases: [
      { at: 1, name: 'So Glad You Came', seq: [['jab', { name: 'Clap Along', pick: 'back', n: 3 }], ['grab', { name: 'Group Hug', beats: 2, text: 'Hug back until he lets go' }], ['dim', { name: 'Candlelight Vigil' }]], line: 'Can we get the lights down low for this one?' },
      { at: .45, name: 'Believes In Himself', seq: [['fright', { name: 'Thanking Everyone By Name' }], ['review', { name: 'Constructive Feedback', slack: .1 }], ['grab', { name: 'Bigger Hug', beats: 3, k: 1.2 }]], line: 'Okay, I am going to believe in myself now.', text: 'Every miss of yours heals him by 1%.', hooks: { miss(api, ctx, self) { api.raid.mend(self.foe, self.foe.max * .01, self.foe, true); } } } ],
    encore: { at: .2, name: 'One More Muffin', rest: 0, seq: [['jab', { pick: 'back', n: 4 }], ['slam', { name: 'The Muffin Tray', k: 1.3 }]], line: 'I baked these in ANGER.' } }),
  hero('grace', { hp: .7, power: 6.5, text: 'Her choir makes her hard to hurt. The High C has to be held. In full robes she stops counting anything but clean runs.', counter: 'Drop the singers first. Hold every High C.',
    phases: [
      { at: 1, name: 'First Hymn', enter: ['choir'], seq: [['grab', { name: 'The High C', beats: 2, ring: true, text: 'Hold it as long as she does' }], ['jab', { name: 'Smite', pick: 'down', n: 3 }], ['leak', { name: 'Absolution' }]], line: 'Sing it, sisters!' },
      { at: .55, name: 'Full Robes', enter: ['choir'], seq: [['shield', { by: 'streak', k: 1.7, name: 'Halo' }], ['fright', { name: 'Eleven Disappointed Faces' }], ['jab', { name: 'Smite', pick: 'down', n: 4 }]], line: 'Choir! Full robes!' },
      { at: .22, name: 'The Face Of A Yoghurt', rest: 0, power: .85, seq: [['grab', { name: 'The High C', beats: 2.5, ring: true }], ['cross', { name: 'Zero Percent Fat', n: 4 }]], line: 'My sponsors are WATCHING!' } ],
    encore: { at: .1, name: 'Ascension', rest: 0, seq: [['order', { name: 'Everybody Sing' }], ['slam', { k: 1.3 }]], line: 'I forgive you. NOT.' } }),
  hero('chip', { hp: .97, power: 7, text: 'Rip currents pull along one fret, sand kills your hammer-ons, and he whistles at every stray strum.', counter: 'Quiet right hand. When the shirt comes off, keep the downbeats.',
    phases: [
      { at: 1, name: 'On Duty', seq: [['sweep', { name: 'Rip Current', n: 5 }], ['sand', { name: 'Sand In The Strings', n: 3 }], ['jab', { name: 'Splash', pick: 'every', n: 3 }]], line: 'No running! No diving!', text: 'Every stray strum gets the whistle: it raises the Alarm by an extra fifth of a step.', hooks: { overstrum: (api) => api.alarm(.2) } },
      { at: .5, name: 'Shirt Off, Tastefully', seq: [['quake', { name: 'Big Surf' }], ['jab', { name: 'Undertow', pick: 'rush', n: 4 }], ['call', { foe: 'guard', text: 'Whistles for a Lifeguard' }], ['slam', { name: 'Cannonball', k: 1.2 }]], line: 'Okay. Shirt is coming off. Tastefully.', hooks: { overstrum: (api) => api.alarm(.2) } } ],
    encore: { at: .2, name: 'Rescue Attempt', rest: 0, seq: [['grab', { name: 'Rescue', beats: 2 }], ['jab', { pick: 'rush', n: 5 }]], line: 'Four hundred and ONE!' } }),
  hero('dex', { hp: 1, power: 7, text: 'Attacks to the minute. He never rests and never improvises, so you always know what comes next.', counter: 'The schedule repeats exactly. Learn it, then be early.',
    phases: [
      { at: 1, name: 'Items One To Three', rest: 0, power: .8, seq: [['jab', { name: 'Item One', pick: 'back', n: 3 }], ['rewire', { name: 'Rescheduled', n: 2 }], ['slam', { name: 'Item Three', k: 1 }]], line: 'I have allowed eleven minutes for this.' },
      { at: .6, name: 'Planned Maintenance', rest: 0, power: .85, seq: [['snap', { name: 'Planned Maintenance', lane: 'weak' }], ['jab', { name: 'Item Four', pick: 'down', n: 4 }], ['cuffs', { name: 'Labelled And Filed', n: 3 }]], line: 'This string was due for replacement.' },
      { at: .28, name: 'Overtime', rest: 0, seq: [['extra', { name: 'Overtime', n: 4 }], ['charge', { name: 'The Deadline' }], ['jab', { name: 'Any Other Business', pick: 'every', n: 4 }]], line: 'We are now running behind. Unacceptable.' } ],
    encore: { at: .12, name: 'He Moved It Forward', rest: 0, seq: [['bomb', { name: 'The Alarm Clock' }], ['jab', { pick: 'down', n: 5 }]], line: 'Who MOVED that?' } }),
  hero('skip', { hp: 1.03, power: 7.5, text: 'His valet takes your swag, the boom swings from side to side, and the bottle in the water is ticking.', counter: 'Watch your pockets early, your whammy bar later.',
    phases: [
      { at: 1, name: 'Smooth Sailing', enter: ['thief'], seq: [['cross', { name: 'Hard To Port', n: 4 }], ['steal', { name: 'Valet Service', n: 3, swag: 4 }], ['jab', { name: 'A Little Chop', pick: 'off', n: 3 }]], line: 'Steward? Handle this.' },
      { at: .6, name: 'Distress Signals', seq: [['bomb', { name: 'Message In A Bottle' }], ['cross', { name: 'Mind The Boom', n: 5 }], ['slam', { name: 'Flare Gun', k: 1.1 }]], line: 'Do open it. It is ticking.' },
      { at: .28, name: 'The Loafers Come Off', rest: 0, power: .9, seq: [['quake', { name: 'Taking On Water' }], ['jab', { name: 'Barefoot', pick: 'rush', n: 5 }], ['cross', { n: 5 }]], line: 'Right. The loafers come off.' } ],
    encore: { at: .12, name: 'Down With The Ship', rest: 0, seq: [['grab', { name: 'The Anchor', beats: 3, k: 1.4 }], ['bomb', {}]], line: 'Smoothly. We go down smoothly.' } }),
  hero('constance', { hp: 1.05, power: 8, text: 'Only a Perfect really hurts her: Greats do 30% less. She crosses out the fret you miss most, transposes you, and in the end reads your mistakes back in order.', counter: 'Precision. She has nothing against a player who gives her nothing.',
    defend: (raid, foe, n, h) => played(h) && h.acc !== 'perfect' ? n * .7 : n,
    phases: [
      { at: 1, name: 'Page One', seq: [['review', { name: 'Examination', slack: .07 }], ['sweep', { name: 'Red Pen', lane: 'weak', n: 5 }], ['jab', { name: 'In Time, Please', pick: 'down', n: 4 }]], line: 'I have studied you.' },
      { at: .62, name: 'In Another Key', seq: [['rewire', { name: 'Transposed', n: 3 }], ['extra', { name: 'Advanced Class', n: 4 }], ['fright', { name: 'Everyone Is Watching' }]], line: 'I took the liberty of upgrading your part.' },
      { at: .3, name: 'From Memory', rest: 0, power: .9, seq: [['shield', { by: 'perfect', k: 1.5, name: 'Composure' }], ['replay', { name: 'Your Mistakes, In Order', max: 7 }], ['jab', { pick: 'down', n: 5 }]], line: 'Fine. From memory, then.' } ],
    encore: { at: .12, name: 'A Wrong Note', rest: 0, seq: [['cross', { n: 6 }], ['slam', { k: 1.4 }]], line: 'That is not in the score.' } }),
  hero('max', { hp: 1, power: 8.5, text: 'Opens with an anthem, lands from the rafters, brings the fans. And at the end he gets up once more, because of course he does.', counter: 'Everything he does is announced, loudly. Keep a full amp for the second time he stands up.',
    phases: [
      { at: 1, name: 'The Anthem', seq: [['jab', { name: 'Anthem', pick: 'down', n: 4 }], ['charge', { name: 'Hero Landing' }], ['sweep', { name: 'Expose The Flaw', lane: 'weak', n: 4 }]], line: 'Every story needs a villain, friend.' },
      { at: .66, name: 'For The Fans', enter: ['superfan'], seq: [['order', { name: 'Sing It With Me' }], ['bomb', { name: 'Swift Justice' }], ['jab', { name: 'Anthem', pick: 'down', n: 5 }], ['quake', { name: 'Three. Point. Landing.' }]], line: 'Enough. Everybody: sing it with me!' },
      { at: .33, name: 'One. Last. Chorus.', rest: 0, power: .9, seq: [['extra', { name: 'Grand Finale', n: 5 }], ['cross', { name: 'Key Change', n: 5 }], ['slam', { name: 'The Cape', k: 1.3 }]], line: 'ONE. LAST. CHORUS.', revive: .18, reviveLine: 'You did not think it would be that easy. Did you? DID YOU?' } ],
    encore: { at: .12, name: 'The Sequel', rest: 0, seq: [['charge', { name: 'Trademark' }], ['jab', { pick: 'rush', n: 6 }]], line: 'They already sold the sequel.' } }),
];
export const HERO_IDS = HEROES.map(h => h.id);
for (const b of HEROES) defineFoe(b);
/** Everybody who can own a whole song: the nine who were made for this, and the seven from the career, who come to the encores. */
export const BOSS_IDS = [...CITY.map(b => b.id), ...HERO_IDS];
export { CITY, GUARDS };
