/**
 * The seven Heroes as opponents. Same shape as BOSSES in src/game/bosses.js, so one of these objects can be handed to Battle.create({ boss }).
 * `skill` here is only a default: career and heist set it per fight (see fightSkill).
 *   attacks fire when `when` holds: section kinds, streak, starReady, powers held, below (boss share of the meter), accuracy under x%
 */
export const HEROES = {
  wade: {
    id: 'wade', name: 'Wholesome Wade', title: 'The Nice Young Man', skill: .4, personality: 'choker', color: '#d8b878', guitar: 'an acoustic with a name (it is Susan)', bio: 'Rolled sleeves, open heart, three chords. Learned the names of everyone in the front row.',
    taunts: {
      intro: ['Give it up for my opponent, everybody! They tried really hard to get here!', 'There are muffins backstage. For BOTH of us.'], attack: ['Group hug!', 'This one goes out to you, specifically!'], playerStreak: ['Hey, that was lovely! I mean it!'], playerMiss: ['Happens to me all the time, pal.'], hurt: ['Ow! That is all right, though!', 'Susan!'],
      phase: ['Okay. Rolling the sleeves up one more roll.'], win: ['You were GREAT. Muffin?'], lose: ['An honour. An actual honour. Take a muffin.'] },
    attacks: [
      { id: 'singalong', name: 'Singalong', use: 'tinnitus', when: { section: ['chorus', 'drop'] }, cooldown: 32, tell: 2, line: 'Everybody join in! Yes, you too, sir!' },
      { id: 'hug', name: 'Group Hug', use: 'stageFright', when: { streak: 40 }, cooldown: 36, tell: 2, line: 'Bring it in!' } ],
    weak: { sections: ['solo', 'drop'], skill: -.2, push: 1.5, hint: 'He gets shy when it gets loud. Hit him in the drops and solos.' }, phases: [{ below: .3, skill: .04, cooldown: .85 }],
  },
  grace: {
    id: 'grace', name: 'Grace Goodbar', title: 'Voice Of An Angel, Face Of A Yoghurt', skill: .48, personality: 'dragger', color: '#f3e6ff', guitar: 'strawberry, limited edition', bio: 'Eleven backing singers, one dove, and a contract that says she has to mention the live cultures.',
    taunts: {
      intro: ['I forgive you! In advance! For all of it!', 'This song is brought to you by breakfast.'], attack: ['Choir! Smite, please!', 'Let us all take a moment.'], playerStreak: ['You could have sung in my choir. At the back.'], playerMiss: ['That one is between you and the ceiling.'], hurt: ['The DOVE! Mind the DOVE!', 'I am still smiling. Contractually.'],
      phase: ['Modulate UP, everyone!'], win: ['Go in peace. Go now, though. We have the hall until ten.'], lose: ['Are you hiring?'] },
    attacks: [
      { id: 'keychange', name: 'Key Change', use: 'laneSwap', when: { section: ['chorus'] }, cooldown: 32, tell: 1.9, line: 'Up a semitone! And the rest of you, too!' },
      { id: 'candlelight', name: 'Candlelight Moment', use: 'blackout', when: { section: ['breakdown', 'build'] }, cooldown: 30, tell: 1.8, line: 'Lights down. Hands together. Not like that.' },
      { id: 'absolution', name: 'Absolution', use: 'venomLeak', when: { starReady: true }, cooldown: 34, tell: 1.7, line: 'Let that racket out, sweetheart.' } ],
    weak: { sections: ['verse', 'intro'], skill: -.16, push: 1.45, hint: 'She is waiting for the big chorus. Get ahead in the verses.' }, phases: [{ below: .32, skill: .05, cooldown: .8 }],
  },
  chip: {
    id: 'chip', name: 'Chip Sunderland', title: 'Lifeguard Of Rock', skill: .55, personality: 'showboat', color: '#ffd34d', guitar: 'waxed twice a day, in front of people', bio: 'Surf licks, white teeth, a whistle. Has saved four hundred lives and would like to tell you about number twelve.',
    taunts: {
      intro: ['No running! No diving! No minor keys!', 'Water is lovely. You will be under it.'], attack: ['*whistle* Out of the pool!', 'Big one coming in!'], playerStreak: ['Whoa. Somebody can swim.'], playerMiss: ['And THAT is why we wait an hour after eating!'], hurt: ['Salt! In the eyes!', 'Is my hair okay? Be honest.'],
      phase: ['Shirt is coming off. It is happening.'], win: ['Four hundred and one!'], lose: ['Is this... a frown? Is this what they feel like?'] },
    attacks: [
      { id: 'whistle', name: 'The Whistle', use: 'tinnitus', when: { streak: 30 }, cooldown: 26, tell: 1.6, line: '*wheeeet* No heavy petting!' },
      { id: 'wave', name: 'Rogue Wave', use: 'earthquake', when: { section: ['drop', 'chorus'] }, cooldown: 32, tell: 1.8, line: 'Surf is UP, new kid!' },
      { id: 'sunscreen', name: 'Factor Fifty', use: 'blackout', when: { below: .4 }, cooldown: 28, tell: 1.6, line: 'Hold still, you missed a bit!' } ],
    weak: { sections: ['breakdown', 'intro'], skill: -.2, push: 1.5, hint: 'He poses whenever it goes quiet. Punish the breakdowns.' }, phases: [{ below: .3, skill: .06, cooldown: .75 }],
  },
  dex: {
    id: 'dex', name: 'Dependable Dex', title: 'He Said He Would Be Here And Here He Is', skill: .63, personality: 'machine', color: '#8fa6b8', guitar: 'beige, serviced annually', bio: 'Never late, never flat. Has a laminated card for when things get spontaneous.',
    taunts: {
      intro: ['I have allowed eleven minutes for this.', 'Safety goggles are available at the side of the stage.'], attack: ['As per my previous riff.', 'Item four on the agenda.'], playerStreak: ['Noted. In pencil.'], playerMiss: ['I will need you to fill in a form about that.'], hurt: ['That was not on the schedule!', 'Whose cable is this? WHOSE CABLE IS THIS?'],
      phase: ['Overtime, then. Authorised.'], win: ['Eleven seconds to spare. I shall tidy up.'], lose: ['I dropped a beat. Me. I would like to sit down.'] },
    attacks: [
      { id: 'audit', name: 'Surprise Audit', use: 'pickpocket', when: { powers: 2 }, cooldown: 26, tell: 1.6, line: 'Do you have a receipt for those?' },
      { id: 'compliance', name: 'Compliance', use: 'rustyStrings', when: { section: ['verse', 'solo'] }, cooldown: 30, tell: 1.7, line: 'One strum per note. It is in the manual.' },
      { id: 'isolation', name: 'Lock Out, Tag Out', use: 'brokenString', aim: 'weakLane', when: { accuracy: 88 }, cooldown: 42, tell: 1.7, line: 'That fret has been taken out of service.' } ],
    weak: { sections: ['build', 'drop'], skill: -.17, push: 1.45, hint: 'He plays exactly what was planned. Drops were not planned.' }, phases: [{ below: .38, skill: .04, cooldown: .8 }, { below: .18, skill: .07, cooldown: .65 }],
  },
  skip: {
    id: 'skip', name: 'Commodore Skip Halliday', title: 'Admiral Of Smooth', skill: .7, personality: 'dragger', color: '#e9efe9', guitar: 'teak, with a cup holder', bio: 'Yacht rock. Loafers, no socks. Every solo comes with a wine pairing.',
    taunts: {
      intro: ['Easy does it, sport. Some of us have a regatta.', 'I do hope this will not go on past cocktails.'], attack: ['Coming about!', 'Do mind the boom.'], playerStreak: ['My word. Somebody took lessons.'], playerMiss: ['Overboard, are we?'], hurt: ['Not the loafers!', 'You are getting seaweed on the good chords!'],
      phase: ['Cufflinks off. Hold these.'], win: ['Here is a little something for your trouble. Buy yourself a tuner.'], lose: ['She is going down. Smoothly, mind you.'] },
    attacks: [
      { id: 'swell', name: 'Heavy Swell', use: 'earthquake', when: { section: ['chorus', 'drop'] }, cooldown: 30, tell: 1.7, line: 'Bit of weather, sport!' },
      { id: 'valet', name: 'The Valet', use: 'pickpocket', when: { powers: 2 }, cooldown: 24, tell: 1.5, line: 'Jenkins will take those for you.' },
      { id: 'flare', name: 'Distress Flare', use: 'ampFire', when: { below: .4 }, cooldown: 26, tell: 1.6, line: 'That is not a flare. Well. It is NOW.' },
      { id: 'shanty', name: 'Smooth Transition', use: 'laneSwap', when: { streak: 60 }, cooldown: 32, tell: 1.6, line: 'Seventh chord. You would not know it.' } ],
    weak: { sections: ['build', 'solo'], skill: -.15, push: 1.4, hint: 'He is always a touch behind. Rush him through builds and solos.' }, phases: [{ below: .4, skill: .04, cooldown: .8 }, { below: .2, skill: .08, cooldown: .65 }],
  },
  constance: {
    id: 'constance', name: 'Constance Virtue', title: 'The Last Clean Note', skill: .78, personality: 'machine', color: '#cfe0f5', guitar: 'white, and it stays white', bio: 'Practises nine hours a day and apologises to the metronome. Has never played a wrong note, or enjoyed a right one.',
    taunts: {
      intro: ['I have studied you. You drag on the choruses.', 'I will be finished in time for bed.'], attack: ['Correction.', 'Again. Properly.'], playerStreak: ['Unexpected. I will adjust.'], playerMiss: ['Yes. There. I knew it would be there.'], hurt: ['That is not how it is written!', 'My ears.'],
      phase: ['I have not needed this page before.'], win: ['Here is a list of your mistakes. It is alphabetical.'], lose: ['Oh. That is what that is for.'] },
    attacks: [
      { id: 'sight', name: 'Sight-Reading Exam', use: 'difficultyUp', when: { section: ['solo', 'drop'] }, cooldown: 38, tell: 2, line: 'Turn to page nine. No, the other page nine.' },
      { id: 'redpen', name: 'Fuller Voicing', use: 'pileOn', when: { accuracy: 90 }, cooldown: 32, tell: 1.6, line: 'These chords were missing a finger. I have written it in.' },
      { id: 'transpose', name: 'Transpose', use: 'laneSwap', when: { section: ['verse', 'chorus'] }, cooldown: 32, tell: 1.7, line: 'And now in a key you do not like.' },
      { id: 'silence', name: 'Rest, Eight Bars', use: 'venomLeak', when: { starReady: true }, cooldown: 32, tell: 1.6, line: 'Quiet, please.' } ],
    weak: { sections: ['drop'], skill: -.18, push: 1.45, hint: 'Nobody can write down a drop. She freezes in it.' }, phases: [{ below: .36, skill: .04, cooldown: .8 }, { below: .18, skill: .07, cooldown: .6 }],
  },
  max: {
    id: 'max', name: 'Max Halcyon', title: 'The Headliner (He Trademarked It)', skill: .85, personality: 'clutch', color: '#fff2cf', guitar: 'solid gold, purely for the photographs', bio: 'The jaw. The cape. The key to the city, worn as a necklace. Nobody has ever beaten him, because nobody was ever rude enough to try.',
    taunts: {
      intro: ['Every headliner needs a support act, friend. That is how they know it is about me.', 'I would like to thank my opponent for standing slightly to my left.'], attack: ['For Goodwell! And the merchandise!', 'Behold: consequences!'], playerStreak: ['They are cheering. At YOU. That is a mistake, surely.'], playerMiss: ['Stay down. It is a better picture.'], hurt: ['My cape is dry-clean only!', 'Who let him DO that?'],
      phase: ['Fine. No more Mister Extremely Nice Guy.', 'CUE THE EAGLE!'], win: ['And the city was saved! Autographs are to the left!'], lose: ['But I am... it says so on the mug...'] },
    attacks: [
      { id: 'anthem', name: 'City Anthem', use: 'ampFire', when: { section: ['chorus', 'drop'] }, cooldown: 28, tell: 1.6, line: 'Lighters up, Goodwell!' },
      { id: 'justice', name: 'Swift Exit', use: 'whammyBomb', when: { starReady: true }, cooldown: 32, tell: 1.6, line: 'Special delivery for the support act!' },
      { id: 'photo', name: 'Photo Opportunity', use: 'stageFright', when: { streak: 50 }, cooldown: 32, tell: 1.6, line: 'Look at the camera! No, the OTHER camera!' },
      { id: 'finale', name: 'Grand Finale', use: 'difficultyUp', when: { below: .3 }, cooldown: 38, tell: 2, line: 'This is the bit where I win!' } ],
    weak: { sections: ['solo', 'intro'], skill: -.13, push: 1.35, hint: 'He plays solos for the cameras. That is your opening.' }, phases: [{ below: .45, skill: .02, cooldown: .85 }, { below: .22, skill: .05, cooldown: .6 }],
  },
};

/** Rival skill is not a hit rate: .5 hits about 83% of the notes and .8 about 96%. These tables convert (measured with src/game, medium). */
const CURVE = [[45, .1], [60, .2], [70, .3], [77, .4], [83, .5], [88, .6], [92, .7], [95.5, .8], [98, .9], [100, .97]];
export function skillFromPercent(p) { if (p <= CURVE[0][0]) return CURVE[0][1]; for (let i = 1; i < CURVE.length; i++) if (p <= CURVE[i][0]) { const [a, x] = CURVE[i - 1], [b, y] = CURVE[i]; return x + (y - x) * (p - a) / (b - a); } return .97; }
/** How well the player has been playing on this difficulty lately, as rival skill, or null without enough songs to judge. */
export function playerForm(history, difficulty) { const h = history.filter(x => x.difficulty === difficulty && x.mode !== 'party').slice(0, 12); return h.length >= 3 ? skillFromPercent(h.reduce((s, x) => s + x.percent, 0) / h.length) : null; }
/**
 * A Hero is a match for whoever turns up: the player's own form plus `edge` (above + or below - the player), or `base` for a stranger.
 * Every defeat makes the next one easier. Measured with src/game (two AI players): at equal skill the Hero wins more often than not, because
 * his attacks are free, so most edges are negative.
 */
export function fightSkill({ base, form, edge = 0, losses = 0, step = .07 }) { return +Math.min(.96, Math.max(.06, (form === null ? base + edge * .5 : form + edge) - losses * step)).toFixed(3); }
export function rivalFor(id, skill, difficulty) { const h = HEROES[id]; return { id, name: h.name, title: h.title, skill, difficulty, personality: h.personality, boss: { ...h, skill } }; }
