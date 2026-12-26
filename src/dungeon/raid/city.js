import { WHO, FOE } from '../../modes/heist/foes.js';
import { defineFoe } from './foes.js';
/**
 * THE CITY. The people who were made for the Heist, as foes with health and claws: nine bosses, each a whole song long, and six guards, each a
 * long clip. Names, titles, taunts and faces are those of src/modes/heist/foes.js, so the map, the posters and the fight speak of one person.
 * What a phase may change is written down in heroes.js. `weak`: the parts of a song in which they take TUNE.duel.weak times the damage; `hint` says so.
 * Every one of them has one rule of their own (hooks, defend, restFor), and it is always in `text`.
 */
const played = (h) => h.source === 'note';
const who = (id, kind, d) => { const f = FOE[id], h = WHO[id].hero; return { id, kind, name: f.name, title: f.title, color: f.color, flavor: f.bio, taunts: f.taunts, icon: 'mask', weak: f.weak?.sections || [], hint: f.weak?.hint || '', acts: [0, 0, 0], order: -20, fixed: true, rest: 1, hp: 1, power: kind === 'hero' ? 7 : 6, swag: kind === 'hero' ? 45 : 22, seq: d.phases[0].seq, them: h.them, they: h.they, ...d }; };
const boss = (id, d) => who(id, 'hero', d), guard = (id, d) => who(id, 'headliner', d);

export const CITY = [
  // act one
  boss('mascot', { icon: 'raccoon', power: 6.5, text: 'Hugs you until you hold on. Every hug you hold to the end makes him sit out a turn. When the head comes off he bites.', counter: 'Hold the hugs. Once the head is off, everything comes in quick runs.',
    onParried: (raid, foe, act) => { if (act.move === 'grab') raid.stun(foe, 1, 'Hugged out'); },
    phases: [
      { at: 1, name: 'In Character', seq: [['jab', { name: 'Paw Print', pick: 'head', n: 3 }], ['grab', { name: 'Compulsory Hug', beats: 2, text: 'Hug him back until he lets go' }], ['jab', { name: 'Foam Finger', pick: 'back', n: 3 }]], line: 'Riffy LOVES you! Riffy loves you SO MUCH!' },
      { at: .62, name: 'Goes Through Your Bins', enter: ['superfan'], seq: [['sand', { name: 'Bin Juice In The Strings', n: 3 }], ['grab', { name: 'Group Photo', beats: 2 }], ['steal', { name: 'Rummages', n: 3, swag: 3 }]], line: 'Riffy brought a FRIEND!' },
      { at: .3, name: 'Head Off', rest: .5, power: .9, seq: [['jab', { name: 'Bite', pick: 'rush', n: 4, bite: 6 }], ['slam', { name: 'Throws The Head', k: 1.1 }], ['grab', { name: 'One Last Hug', beats: 2 }]], line: 'Fifteen years. FIFTEEN YEARS IN THE SUIT.' } ],
    encore: { at: .14, name: 'Rabid', rest: 0, seq: [['jab', { pick: 'rush', n: 5, bite: 10 }], ['order', {}]], line: 'Hsssss.' } }),
  boss('caretaker', { icon: 'badge', power: 6.5, text: 'Locks frets, one key at a time. Every lock you open makes him look for the key: he is wide open for a turn.', counter: 'The clawed notes on the chained fret are the keys. Then hit him while he searches.',
    onParried: (raid, foe, act) => { if (act.move === 'cuffs') raid.expose(foe, raid.grid.unit); },
    phases: [
      { at: 1, name: 'We Close At Ten', seq: [['cuffs', { name: 'Locks The Side Door', n: 2 }], ['jab', { name: 'Mop Handle', pick: 'down', n: 3 }]], line: 'You will be wiping your feet, I take it.' },
      { at: .64, name: 'Lights Out', seq: [['dim', { name: 'Lights Out At Ten' }], ['cuffs', { name: 'Locks The Stage Door', n: 3 }], ['jab', { name: 'Bucket', pick: 'back', n: 3 }]], line: 'It is ten.' },
      { at: .3, name: 'The Flask Is Down', rest: .5, seq: [['quake', { name: 'Wet Floor' }], ['cuffs', { name: 'Confiscated', n: 3 }], ['slam', { name: 'The Big Broom', k: 1.2 }]], line: 'Right. I am putting the flask down.' } ],
    encore: { at: .14, name: 'Overtime, Unpaid', rest: 0, seq: [['cuffs', { n: 3 }], ['jab', { pick: 'down', n: 5 }]], line: 'Forty-one YEARS.' } }),
  boss('djwholesome', { icon: 'deck', power: 6.5, text: 'Fills every silence with claws, always on the beat. Eight Perfects in a row and the laptop freezes: he loses a turn.', counter: 'Keep the downbeats, and count to eight.',
    hooks: { perfect(api, c, self) { self.n = (self.n || 0) + 1; if (self.n >= 8 && self.foe && !self.foe.gone) { self.n = 0; api.raid.stun(self.foe, 1, 'Laptop frozen'); } }, hit(api, c, self) { if (c.acc !== 'perfect') self.n = 0; }, miss(api, c, self) { self.n = 0; } },
    phases: [
      { at: 1, name: 'Warm-Up Set', seq: [['gaps', { name: 'Sync Button', n: 3 }], ['jab', { name: 'Points At The Ceiling', pick: 'back', n: 3 }]], line: 'Make some appropriate noise!' },
      { at: .64, name: 'Requests', seq: [['drum', { name: 'Snare Rush', beats: 2 }], ['gaps', { n: 3 }], ['rewire', { name: 'Wrong Cable', n: 2 }]], line: 'This one goes out to safety!' },
      { at: .3, name: 'The Clean Drop', rest: .5, seq: [['quake', { name: 'The Drop' }], ['slam', { name: 'Respectful Bass', k: 1.2 }], ['extra', { name: 'Extended Mix', n: 4 }]], line: 'Dropping the bass. Respectfully.' } ],
    encore: { at: .14, name: 'Airhorn', rest: 0, seq: [['drum', { beats: 2 }], ['jab', { pick: 'down', n: 5 }]], line: 'BWAAAAP. BWAAAAP.' } }),
  // act two
  boss('algorithm', { icon: 'grid', text: 'Learns which fret you miss most and sends everything there. While you are on a streak of 30 it has no data and hits 25% softer.', counter: 'Your worst fret is the whole fight. Take care of that one.',
    hooks: { modThreat: (api, c, self) => c.foe === self.foe && api.state.combo >= 30 ? c.n * .75 : undefined },
    phases: [
      { at: 1, name: 'Learning', seq: [['sweep', { name: 'Targeted Content', lane: 'weak', n: 4 }], ['review', { name: 'Engagement Report', slack: .1 }], ['jab', { name: 'Push Notification', pick: 'off', n: 3 }]], line: 'We noticed you struggle with one fret in particular.' },
      { at: .64, name: 'Shuffle Play', seq: [['rewire', { name: 'Shuffle Play', n: 3 }], ['sweep', { name: 'Targeted Content', lane: 'weak', n: 5 }], ['snap', { name: 'Unavailable In Your Region', lane: 'weak' }]], line: 'Welcome back, VALUED VILLAIN.' },
      { at: .3, name: 'Optimised', rest: .5, seq: [['shield', { by: 'perfect', k: 1.6 }], ['extra', { name: 'More Like This', n: 4 }], ['sweep', { lane: 'weak', n: 5 }]], line: 'Retraining. On you.' } ],
    encore: { at: .14, name: 'Viral', rest: 0, seq: [['replay', { max: 7 }], ['extra', { n: 4 }]], line: 'Trending: you, losing.' } }),
  boss('tributeking', { icon: 'crown', text: 'Copies your last bar and plays your misses back at you. Parry a copy completely and he forgets the words: he takes half as much again for a turn.', counter: 'Clean bars make boring copies.',
    onParried: (raid, foe, act) => { if (act.move === 'copy' || act.move === 'replay') raid.expose(foe, raid.grid.unit); },
    phases: [
      { at: 1, name: 'The Hits', seq: [['copy', { n: 4 }], ['replay', { max: 5 }], ['jab', { name: 'Hip Thrust', pick: 'back', n: 3 }]], line: 'This one is called whatever you just played!' },
      { at: .62, name: 'Costume Change', enter: ['dancer'], seq: [['flash', { name: 'Sequin Glare' }], ['cross', { name: 'Choreography', n: 5 }], ['copy', { n: 4 }]], line: 'Dancers! The good jacket!' },
      { at: .3, name: 'Medley', rest: .5, seq: [['copy', { n: 5 }], ['rewire', { name: 'Unearned Key Change', n: 3 }], ['replay', { max: 6 }]], line: 'Medley. All of them. At once.' } ],
    encore: { at: .14, name: 'Farewell Tour', rest: 0, seq: [['copy', { n: 5 }], ['cross', { n: 5 }]], line: 'This is the last time! Again!' } }),
  boss('nan', { icon: 'heart', text: 'Feeds you while she beats you: every room you walk into brings 2 Cover. Everything she plays gets faster, and she will not let you sit down.', counter: 'Take the Cover, mind the reels. Extra notes are damage for you, too.',
    hooks: { roomEnter: (api) => api.heal(2) },
    phases: [
      { at: 1, name: 'Tea First', seq: [['jab', { name: 'Step Dance', pick: 'down', n: 4 }], ['extra', { name: 'One More Reel', n: 3 }]], line: 'Shoes off, dear. You are stopping for your tea.' },
      { at: .64, name: 'Sit Down And Eat', enter: ['choir'], seq: [['grab', { name: 'Holds Your Hand', beats: 2 }], ['leak', { name: 'Second Helping' }], ['extra', { name: 'One More Reel', n: 4 }]], line: 'Whose boy are you, then?' },
      { at: .3, name: 'Somebody Holds Her Tea', rest: .5, seq: [['quake', { name: 'Kitchen Floor' }], ['extra', { name: 'The Fast One', n: 5 }], ['cross', { name: 'Both Feet', n: 5 }]], line: 'Right. Somebody hold my tea.' } ],
    encore: { at: .14, name: 'All Forty Verses', rest: 0, seq: [['extra', { n: 5 }], ['drum', { beats: 2 }]], line: 'You are not leaving before the last verse.' } }),
  // act three
  boss('sponsor', { icon: 'coin', power: 7.5, text: 'Takes your swag and pays people with it. For every 40 swag in your pocket he hits 4% harder, up to 20%.', counter: 'Hurt him before the bar and no money changes hands. Being poor helps.',
    hooks: { modThreat: (api, c, self) => c.foe === self.foe ? c.n * (1 + Math.min(.2, Math.floor((+api.state.swag || 0) / 40) * .04)) : undefined },
    phases: [
      { at: 1, name: 'Soft Launch', enter: ['intern'], seq: [['bribe', { name: 'Seed Money' }], ['jab', { name: 'Unskippable Advert', pick: 'back', n: 4 }], ['steal', { name: 'His Cut', n: 3, swag: 4 }]], line: 'Let us circle back to you losing.' },
      { at: .64, name: 'Hostile Takeover', enter: ['lawyer'], seq: [['review', { name: 'Terms And Conditions', slack: .1 }], ['snap', { name: 'Product Recall' }], ['slam', { name: 'Final Notice', k: 1.2 }]], line: 'Release the lawyers.' },
      { at: .3, name: 'Restructuring', rest: .5, seq: [['call', { foe: 'guard', text: 'Hires a Guard' }], ['shield', { by: 'streak', k: 1.6 }], ['jab', { name: 'Hidden Fees', pick: 'every', n: 5 }]], line: 'I have bought the exit.' } ],
    encore: { at: .14, name: 'Bailout', rest: 0, seq: [['cross', { n: 5 }], ['call', { foe: 'intern' }]], line: 'Too big to fail, sweetheart.' } }),
  boss('curator', { icon: 'quill', power: 7.5, text: 'Cannot stand noise. Every stray strum heals her by 1%. Every note you hold to the end costs her 1.5%.', counter: 'Quiet right hand, long notes.',
    hooks: { overstrum(api, c, self) { const f = self.foe; if (f && !f.gone) api.raid.mend(f, f.max * .01, f, true); }, sustainEnd(api, c, self) { const f = self.foe; if (c.complete && !c.roll && f && !f.gone) api.damage(f, f.max * .015, { source: 'quiet' }); } },
    phases: [
      { at: 1, name: 'Do Not Touch', seq: [['fright', { name: 'Velvet Rope' }], ['jab', { name: 'Little Card', pick: 'tail', n: 3 }], ['grab', { name: 'White Gloves', beats: 2 }]], line: 'Please do not lean on anything. Or live.' },
      { at: .64, name: 'Restoration Work', seq: [['sand', { name: 'Restoration Work', n: 4 }], ['sweep', { name: 'Red Dot', n: 5 }], ['shield', { name: 'Glass Case', by: 'beat', k: 1.6 }]], line: 'You are in the wrong century, darling.' },
      { at: .3, name: 'The Gloves Come Off', rest: .5, seq: [['extra', { name: 'Written In Latin', n: 4 }], ['grab', { name: 'The Shush', beats: 2, ring: true }], ['charge', { name: 'The Heavy Frame' }]], line: 'The gloves are coming off. The white ones.' } ],
    encore: { at: .14, name: 'Private View', rest: 0, seq: [['review', { slack: .06 }], ['cross', { n: 5 }]], line: 'You will look wonderful behind glass.' } }),
  boss('mayor', { icon: 'star', power: 7.5, text: 'Every siren is his. While the Alarm is at 2 or higher he takes 20% less damage and calls people by name.', counter: 'Keep it quiet and he is only a man with scissors.',
    defend: (raid, foe, n) => raid.alarmLevel >= 2 ? n * .8 : n,
    phases: [
      { at: 1, name: 'Ribbon Cutting', enter: ['superfan'], seq: [['snap', { name: 'Ribbon Cutting' }], ['jab', { name: 'Marching Band', pick: 'down', n: 4 }], ['slam', { name: 'The Big Scissors', k: 1 }]], line: 'I declare this villain CLOSED!' },
      { at: .64, name: 'A Short Speech', enter: ['guard'], seq: [['bomb', { name: 'Civic Fireworks' }], ['review', { name: 'A Short Speech', slack: .1 }], ['order', { name: 'All In Favour' }], ['jab', { name: 'Marching Band', pick: 'down', n: 4 }]], line: 'My fellow citizens! Look at THIS one!' },
      { at: .3, name: 'Emergency Powers', rest: .5, seq: [['quake', { name: 'Demolition Order' }], ['cross', { name: 'Both Sides Of The Argument', n: 5 }], ['charge', { name: 'The Chain Of Office' }]], line: 'Emergency powers! I am giving myself EMERGENCY POWERS!' } ],
    encore: { at: .14, name: 'Recount', rest: 0, seq: [['call', { foe: 'guard' }], ['jab', { pick: 'down', n: 6 }]], line: 'I demand a recount!' } }),
];
export const GUARDS = [
  guard('usher', { act: 1, icon: 'badge', text: 'Claws on the notes at the start of every bar, and a torch in your eyes if you miss the bright one.', counter: 'Be early. He is always at the door when the bar begins.',
    phases: [
      { at: 1, name: 'Tickets, Please', seq: [['jab', { name: 'Ticket?', pick: 'head', n: 3 }], ['flash', { name: 'Torch' }], ['jab', { name: 'TICKET?', pick: 'head', n: 3 }]], line: 'Ticket? TICKET?' },
      { at: .45, name: 'Wrong Seat', seq: [['rewire', { name: 'Wrong Seat', n: 2 }], ['jab', { name: 'Excuse Me', pick: 'head', n: 4 }]], line: 'I will fetch a supervisor!' } ],
    encore: { at: .2, name: 'The Supervisor', rest: 0, seq: [['call', { foe: 'guard', text: 'Fetches a supervisor' }], ['jab', { pick: 'head', n: 4 }]], line: 'Told you.' } }),
  guard('lollipop', { act: 1, icon: 'shield', text: 'STOP means stop: her sign is a shield, and only notes on the beat bite into it. When it breaks she needs a moment.', counter: 'Play on the beat until the sign is gone.',
    phases: [
      { at: 1, name: 'Look Left, Look Right', seq: [['cross', { name: 'Look Left, Look Right', n: 3 }], ['shield', { name: 'STOP', by: 'beat', k: 1.1 }], ['jab', { name: 'Tuts', pick: 'back', n: 3 }]], line: 'And where do YOU think you are going?' },
      { at: .45, name: 'She Knows Your Mother', seq: [['slam', { name: 'The Big Round Sign' }], ['cross', { n: 4 }], ['fright', { name: 'Everybody Is Waiting' }]], line: 'I know your mother!' } ],
    encore: { at: .2, name: 'She Has Stopped A Train', rest: 0, seq: [['slam', { k: 1.3 }], ['jab', { pick: 'down', n: 4 }]], line: 'I have stopped a TRAIN.' } }),
  guard('constable', { act: 2, icon: 'star', text: 'Apologises before every blow, so all of it comes with plenty of warning. All of it is heavy.', counter: 'A Great or better on the big ones. A Good lets a third through.',
    phases: [
      { at: 1, name: 'Sorry In Advance', seq: [['charge', { name: 'Sorry About This' }], ['jab', { name: 'Paperwork', pick: 'back', n: 3 }], ['slam', { name: 'So Sorry' }]], line: 'Sorry! You are under arrest, eh. Sorry.' },
      { at: .45, name: 'The Horse', seq: [['quake', { name: 'The Horse' }], ['jab', { name: 'Hooves', pick: 'down', n: 4 }], ['slam', { name: 'Very Sorry', k: 1.2 }]], line: 'Sorry. I am going to have to try now.' } ],
    encore: { at: .2, name: 'Not Sorry', rest: 0, seq: [['charge', {}], ['jab', { pick: 'down', n: 5 }]], line: 'You know what? NOT sorry.' } }),
  guard('hortense', { act: 2, icon: 'fist', text: 'Two metres in every direction: every played note loses 5 damage on its way in. Chains the fret you are not on the list for.', counter: 'Combo first, then chords. Small change bounces off.',
    defend: (raid, foe, n, h) => played(h) ? Math.max(n * .35, n - 5) : n,
    phases: [
      { at: 1, name: 'Not In Those Shoes', seq: [['cuffs', { name: 'Not On The List', n: 2 }], ['slam', { name: 'The Shove' }]], line: 'Not in those shoes.' },
      { at: .45, name: 'Earpiece Out', seq: [['jab', { name: 'Elbows', pick: 'low', n: 4 }], ['cuffs', { name: 'Different List', n: 3 }], ['slam', { name: 'The Shove', k: 1.2 }]], line: 'Taking my earpiece out.' } ],
    encore: { at: .2, name: 'Everybody Out', rest: 0, seq: [['order', {}], ['slam', { k: 1.4 }]], line: 'Everybody OUT.' } }),
  guard('yeoman', { act: 3, icon: 'crown', power: 6.5, text: 'Eight ravens. Whenever he is hurt badly, two of them come down, and he takes 35% less damage while they are up.', counter: 'Shoo the ravens first. Single notes hit them, chords go past.',
    defend: (raid, foe, n) => raid.foes.some(o => !o.gone && o.id === 'raven') ? n * .65 : n,
    phases: [
      { at: 1, name: 'Halt', enter: ['raven', 'raven'], seq: [['jab', { name: 'Halberd', pick: 'down', n: 4 }], ['sweep', { name: 'Halt!', n: 4 }]], line: 'HALT! Who goes there? Seriously, I need a name.' },
      { at: .45, name: 'King And Overtime', enter: ['raven', 'raven'], seq: [['dim', { name: 'Eight Ravens' }], ['charge', { name: 'The Long Halberd' }], ['jab', { name: 'Halberd', pick: 'down', n: 4 }]], line: 'For king and overtime!' } ],
    encore: { at: .2, name: 'Unkindness', rest: 0, enter: ['raven', 'raven'], seq: [['order', { name: 'Fly, My Lovelies' }], ['jab', { n: 5 }]], line: 'Do you know what a group of them is CALLED?' } }),
  guard('biscuit', { act: 3, icon: 'dog', power: 6.5, text: 'Bites the quick runs, and every bite takes 6 off your streak. Eats your lead: hammer-ons stop working for a while.', counter: 'The bites are always in the fastest run. Slow notes are safe.',
    phases: [
      { at: 1, name: 'Woof', seq: [['jab', { name: 'Bite', pick: 'rush', n: 3, bite: 6 }], ['sand', { name: 'Eats Your Lead', n: 3 }], ['jab', { name: 'Bite', pick: 'rush', n: 4, bite: 6 }]], line: 'Woof.' },
      { at: .45, name: 'D Minor', seq: [['jab', { name: 'Zoomies', pick: 'rush', n: 5, bite: 6 }], ['grab', { name: 'Will Not Let Go', beats: 2 }]], line: '*growls in D minor*' } ],
    encore: { at: .2, name: 'Decorated Twice', rest: 0, seq: [['jab', { pick: 'rush', n: 5, bite: 8 }], ['call', { foe: 'dog', text: 'Howls for a friend' }]], line: '*salutes*' } }),
];
export const RAVEN = defineFoe({ id: 'raven', name: 'Raven', kind: 'minion', icon: 'mask', color: '#23232b', hp: 1.6, power: 2.5, swag: 1, seq: [['jab', { name: 'Peck', pick: 'off', n: 1 }]], text: 'One claw between the beats. Chords go right past it.', counter: 'Single notes.', flavor: 'Has your sandwich.', defend: (raid, foe, n, h) => played(h) && h.count > 1 ? 0 : n });
for (const b of [...CITY, ...GUARDS]) defineFoe(b);
export const CITY_IDS = CITY.map(b => b.id), GUARD_IDS = GUARDS.map(g => g.id);
