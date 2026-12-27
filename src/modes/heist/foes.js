import { DISTRICT } from '../career/districts.js';
import { HEROES, rivalFor } from '../career/heroes.js';
/**
 * WHO STANDS IN THE WAY. The cast of the Heist: three bosses to choose from per act, each a whole song long, and guards with a guitar at the
 * high-security stops, who fight for the length of a clip. Fighting data has the shape of BOSSES in src/game/bosses.js. Faces are in src/ui/art/foes.js.
 * `edge` evens out how hard somebody's tricks are, measured with test/heist-foes.mjs: it comes on top of the player's own form (see fightSkill), `set` is the stage they fight on, `them` and `they` how the story speaks of them.
 */
const SOFT = { below: .32, skill: .05, cooldown: .8 };
const foe = (id, o) => ({ id, they: 'they', them: 'them', phases: [SOFT], edge: 0, color: '#cfc3a9', ...o });
export const BOSSES = [
  // ---- act one: the way in
  foe('mascot', { act: 1, edge: -.01, name: 'Riffy The Raccoon', title: 'Hugs Are Mandatory', skill: .42, personality: 'showboat', color: '#8c7a5c', they: 'he', them: 'him', set: 'coast',
    bio: 'The festival mascot. There is a man in there. He has been in there since 2009.',
    taunts: { intro: ['Riffy LOVES you! Riffy loves you SO MUCH!', 'Who wants a HUG? That was not a question.'], attack: ['Group photo!', 'Riffy brought a FRIEND!'], playerStreak: ['Riffy is happy for you. Riffy is FINE.'], playerMiss: ['Oopsie! Riffy saw that.'], hurt: ['Mind the HEAD!', 'It is so hot in here.'], phase: ['The head is coming off. Nobody is meant to see this.'], win: ['Hug?'], lose: ['Fifteen years. FIFTEEN YEARS IN THE SUIT.'] },
    attacks: [
      { id: 'hug', name: 'Compulsory Hug', use: 'stageFright', when: { streak: 25 }, cooldown: 30, tell: 1.9, line: 'Come HERE, you!' },
      { id: 'foam', name: 'Foam Finger', use: 'blackout', when: { section: ['chorus', 'drop'] }, cooldown: 28, tell: 1.8, line: 'Number one! Number ONE!' },
      { id: 'bins', name: 'Goes Through Your Bins', use: 'rustyStrings', when: { section: ['verse', 'solo', 'build'] }, cooldown: 34, tell: 1.8, line: 'Were you still eating this?' } ],
    weak: { sections: ['solo', 'breakdown'], skill: -.18, push: 1.4, hint: 'Paws. He cannot play solos in paws.' } }),
  foe('caretaker', { act: 1, edge: -.015, name: 'Mr Pickersgill', title: 'Caretaker, Forty-One Years', skill: .42, personality: 'steady', color: '#6f7d5a', they: 'he', them: 'him', set: 'foundry',
    bio: 'Locks up at ten. It is half nine. He has a brown coat, a flask, and a key for every door you propped open.',
    taunts: { intro: ['We close at ten.', 'You will be wiping your feet, I take it.'], attack: ['Lights out, please.', 'I have only just mopped that.'], playerStreak: ['Very clever. Is that how your mother holds a guitar?'], playerMiss: ['That will want reporting.'], hurt: ['Mind my FLOOR!', 'Forty-one years!'], phase: ['Right. I am putting the flask down.'], win: ['And take your rubbish with you.'], lose: ['Last one out does the alarm, then.'] },
    attacks: [
      { id: 'fuse', name: 'Lights Out At Ten', use: 'blackout', when: { section: ['chorus', 'drop', 'breakdown'] }, cooldown: 28, tell: 1.9, line: 'That is the fuse box, that is.' },
      { id: 'mop', name: 'Wet Floor', use: 'earthquake', when: { section: ['verse', 'build'] }, cooldown: 32, tell: 1.8, line: 'There is a SIGN.' },
      { id: 'confiscate', name: 'Confiscated', use: 'brokenString', aim: 'weakLane', when: { streak: 35 }, cooldown: 44, tell: 1.7, line: 'You will get that back at the end of term.' } ],
    weak: { sections: ['drop', 'chorus'], skill: -.17, push: 1.35, hint: 'He hates noise. Be loud in the choruses.' } }),
  foe('djwholesome', { act: 1, edge: -.05, name: 'DJ Wholesome', title: 'Clean Versions Only', skill: .45, personality: 'rusher', color: '#5a4aa0', they: 'he', them: 'him', set: 'foundry',
    bio: 'Presses play. Points at the ceiling. Presses play. Has a laptop, a scarf, and nothing whatsoever plugged in.',
    taunts: { intro: ['Make some APPROPRIATE noise!', 'This one goes out to safety!'], attack: ['Wait for it. Wait for it.', 'BWAAAP. BWAAAAP.'], playerStreak: ['Okay, live instruments. Respect. Boo.'], playerMiss: ['That is why I use the button.'], hurt: ['My USB stick!', 'Who touched the fader?'], phase: ['Dropping the bass. Respectfully.'], win: ['Shout out to my mum!'], lose: ['It was a playlist. It was always a playlist.'] },
    attacks: [
      { id: 'airhorn', name: 'Airhorn', use: 'tinnitus', when: { section: ['chorus', 'drop'] }, cooldown: 27, tell: 1.6, line: 'BWAAAAAAAP.' },
      { id: 'drop', name: 'The Clean Drop', use: 'earthquake', when: { section: ['build', 'solo'] }, cooldown: 32, tell: 2, line: 'Three! Two! ...Two!' },
      { id: 'sync', name: 'Sync Button', use: 'laneSwap', when: { streak: 40 }, cooldown: 34, tell: 1.7, line: 'I will just line that up for you.' } ],
    weak: { sections: ['verse', 'breakdown'], skill: -.18, push: 1.35, hint: 'Nothing for him to press in the quiet parts. Get him there.' } }),
  // ---- act two: the vault
  foe('algorithm', { act: 2, edge: .025, name: 'The Algorithm', title: 'Because You Listened To Nothing Like This', skill: .55, personality: 'machine', color: '#4a8a9a', they: 'it', them: 'it', set: 'foundry',
    bio: 'Runs the charts. Knows which fret you miss. Thinks you might also enjoy pain.',
    taunts: { intro: ['Welcome back, VALUED ARTIST.', 'We noticed you struggle with one fret in particular.'], attack: ['Recommended for you.', 'Your settings have been updated.'], playerStreak: ['Unusual activity detected.'], playerMiss: ['Saved to: Things You Are Bad At.'], hurt: ['Something went wrong.', 'Did you mean: lose?'], phase: ['Retraining. On you.'], win: ['Rate your defeat out of five.'], lose: ['Session expired.'] },
    attacks: [
      { id: 'targeted', name: 'Frequently Bought Together', use: 'pileOn', when: { section: ['chorus', 'verse'] }, cooldown: 32, tell: 1.7, line: 'People who played this note also played these.' },
      { id: 'shuffle', name: 'Shuffle Play', use: 'laneSwap', when: { section: ['verse', 'chorus', 'drop'] }, cooldown: 32, tell: 1.8, line: 'You did not ask for this.' },
      { id: 'more', name: 'More Like This', use: 'difficultyUp', when: { section: ['solo', 'build'] }, cooldown: 38, tell: 2, line: 'You might also like: more notes.' } ],
    weak: { sections: ['breakdown', 'solo'], skill: -.17, push: 1.4, hint: 'It has never understood a solo. Nobody ever explained them.' }, phases: [{ below: .36, skill: .05, cooldown: .75 }] }),
  foe('tributeking', { act: 2, edge: 0, name: 'The Tribute King', title: 'Better Than The Original (His Mother)', skill: .52, personality: 'showboat', color: '#b8892e', they: 'he', them: 'him', set: 'cathedral',
    bio: 'Forty songs, none of them his. The jacket has its own dressing room, and the dressing room has a rider.',
    taunts: { intro: ['This one is called whatever you just played!', 'Thank you, thank you, I wrote none of that.'], attack: ['Costume change!', 'Dancers! The GOOD jacket!'], playerStreak: ['I do that bit better on Thursdays.'], playerMiss: ['That is how the original does it. Badly.'], hurt: ['My SEQUINS!', 'They are STUCK ON BY HAND!'], phase: ['Medley. All of them. At once.'], win: ['I would like to thank whoever wrote that.'], lose: ['Do you... do requests?'] },
    attacks: [
      { id: 'sequins', name: 'Sequin Glare', use: 'blackout', when: { section: ['chorus', 'drop'] }, cooldown: 28, tell: 1.8, line: 'Spotlight! On me! In THEIR eyes!' },
      { id: 'keychange', name: 'Unearned Key Change', use: 'laneSwap', when: { section: ['verse', 'build'] }, cooldown: 32, tell: 1.8, line: 'And UP we go!' },
      { id: 'steal', name: 'He Does That One Too', use: 'venomLeak', when: { starReady: true }, cooldown: 32, tell: 1.7, line: 'Is that your big moment? It is mine now.' } ],
    weak: { sections: ['solo', 'intro'], skill: -.17, push: 1.4, hint: 'He mimes the solos. Play them at him.' }, phases: [{ below: .34, skill: .05, cooldown: .75 }] }),
  foe('nan', { act: 2, edge: -.075, name: 'Nan Corkum', title: 'Kitchen Party Enforcer, Cape Breton', skill: .54, personality: 'clutch', color: '#3f6f8a', they: 'she', them: 'her', set: 'coast',
    bio: 'Eighty-one. Plays the fiddle part on guitar because she lent out the fiddle. Nobody has ever left her kitchen early, or hungry, or a winner.',
    taunts: { intro: ['Shoes off, dear. You are stopping for your tea.', 'Whose boy are you, then?'], attack: ['Have another biscuit.', 'Up on your feet, the lot of you!'], playerStreak: ['Oh, he is some good. He is not good ENOUGH, mind.'], playerMiss: ['Bless your heart.'], hurt: ['Lord thunderin!', 'Mind the good china!'], phase: ['Right. Somebody hold my tea.'], win: ['Now take some oatcakes for the road.'], lose: ['Well. You had better come back Sunday.'] },
    attacks: [
      { id: 'reel', name: 'One More Reel', use: 'difficultyUp', when: { section: ['drop', 'solo', 'build'] }, cooldown: 38, tell: 2, line: 'Faster! My GRANDMOTHER played it faster!' },
      { id: 'stepdance', name: 'Step Dance', use: 'earthquake', when: { section: ['chorus', 'verse'] }, cooldown: 30, tell: 1.7, line: 'Mind the floorboards!' },
      { id: 'tea', name: 'Sit Down And Eat', use: 'venomLeak', when: { starReady: true }, cooldown: 32, tell: 1.7, line: 'You are skin and bone. Put that down and EAT.' } ],
    weak: { sections: ['breakdown', 'intro'], skill: -.18, push: 1.45, hint: 'She checks the oven when it goes quiet. Now.' }, phases: [{ below: .3, skill: .06, cooldown: .75 }] }),
  // ---- act three: the way out
  foe('sponsor', { act: 3, edge: .075, name: 'The Sponsor', title: 'Proud Partner Of Your Defeat', skill: .66, personality: 'hoarder', color: '#2f7a4f', they: 'he', them: 'him', set: 'cathedral',
    bio: 'Has never heard a song. Owns nine thousand. The van you came in is, as of this morning, his.',
    taunts: { intro: ['Let us circle back to you losing.', 'I have bought the exit.'], attack: ['A word from ME.', 'Read the small print.'], playerStreak: ['Great engagement. I will take ninety percent.'], playerMiss: ['That comes out of your deposit.'], hurt: ['Shareholders are WATCHING!', 'That is a taxable event!'], phase: ['Release the lawyers.'], win: ['We will be in touch. You will not like it.'], lose: ['How much? For the guitar. For all of you. HOW MUCH?'] },
    attacks: [
      { id: 'adbreak', name: 'Unskippable Advert', use: 'blackout', when: { section: ['chorus', 'drop'] }, cooldown: 27, tell: 1.7, line: 'You can play again in five. Four. Four.' },
      { id: 'cut', name: 'His Cut', use: 'venomLeak', when: { starReady: true }, cooldown: 29, tell: 1.6, line: 'Ninety percent. As agreed. By me.' },
      { id: 'terms', name: 'Terms And Conditions', use: 'laneSwap', when: { section: ['verse', 'build', 'breakdown'] }, cooldown: 31, tell: 1.7, line: 'Clause nine. Green is now orange.' },
      { id: 'recall', name: 'Product Recall', use: 'brokenString', aim: 'weakLane', when: { powers: 2 }, cooldown: 42, tell: 1.6, line: 'That string was always mine.' } ],
    weak: { sections: ['solo', 'drop'], skill: -.16, push: 1.4, hint: 'He takes calls during solos.' }, phases: [{ below: .42, skill: .03, cooldown: .85 }, { below: .2, skill: .06, cooldown: .65 }] }),
  foe('curator', { act: 3, edge: 0, name: 'Dame Philippa Hush', title: 'Curator. Do Not Touch The Exhibits', skill: .68, personality: 'machine', color: '#8a6fa3', they: 'she', them: 'her', set: 'cathedral',
    bio: 'Everything in the city worth hearing is behind glass, with a little card in her handwriting. She has written one for you.',
    taunts: { intro: ['Please do not lean on anything. Or live.', 'You are in the wrong century, darling.'], attack: ['No flash photography.', 'Voices DOWN.'], playerStreak: ['Hm. Competent. How vulgar.'], playerMiss: ['A cover version. I thought so.'], hurt: ['That is SIXTEENTH century!', 'Security? SECURITY!'], phase: ['The gloves are coming off. The white ones.'], win: ['I shall have you stuffed.'], lose: ['Mind the frame on your way out.'] },
    attacks: [
      { id: 'shush', name: 'The Shush', use: 'tinnitus', when: { section: ['chorus', 'drop'] }, cooldown: 27, tell: 1.6, line: 'Shhhhhhhhhhhh.' },
      { id: 'rope', name: 'Velvet Rope', use: 'stageFright', when: { streak: 45 }, cooldown: 31, tell: 1.6, line: 'Members only past this point.' },
      { id: 'restore', name: 'Restoration Work', use: 'rustyStrings', when: { section: ['verse', 'solo'] }, cooldown: 31, tell: 1.7, line: 'We are returning you to your original condition.' },
      { id: 'exam', name: 'Written In Latin', use: 'difficultyUp', when: { below: .4 }, cooldown: 38, tell: 2, line: 'Do keep up.' } ],
    weak: { sections: ['drop', 'build'], skill: -.17, push: 1.45, hint: 'She covers her ears in the loud bits.' }, phases: [{ below: .38, skill: .04, cooldown: .8 }, { below: .18, skill: .06, cooldown: .65 }] }),
  foe('mayor', { act: 3, edge: -.1, name: 'Mayor Goodwell', title: 'The City Is Named After Him. He Checked', skill: .7, personality: 'clutch', color: '#b3372a', they: 'he', them: 'him', set: 'foundry',
    bio: 'Sash, chain, scissors for the ribbon. He signs the permit for every stage in town. He has run out of ink, he says. Just for you.',
    taunts: { intro: ['I declare this concert CLOSED!', 'My fellow citizens! Look at THIS one!'], attack: ['All in favour?', 'Send in the marching band!'], playerStreak: ['I would like to take credit for that.'], playerMiss: ['This is what happens without me.'], hurt: ['Not the CHAIN!', 'Cut the cameras!'], phase: ['Emergency powers! I am giving myself EMERGENCY POWERS!'], win: ['And THAT is why you vote.'], lose: ['I have always said this city needed a change.'] },
    attacks: [
      { id: 'band', name: 'Marching Band', use: 'earthquake', when: { section: ['chorus', 'drop'] }, cooldown: 28, tell: 1.7, line: 'Left! Left! Left, right, ON them!' },
      { id: 'fireworks', name: 'Civic Fireworks', use: 'ampFire', when: { section: ['build', 'solo'] }, cooldown: 30, tell: 1.6, line: 'Paid for by YOU!' },
      { id: 'ribbon', name: 'Ribbon Cutting', use: 'brokenString', aim: 'weakLane', when: { streak: 40 }, cooldown: 42, tell: 1.6, line: 'Snip.' },
      { id: 'speech', name: 'A Short Speech', use: 'whammyBomb', when: { starReady: true }, cooldown: 32, tell: 1.6, line: 'I shall be brief! Firstly! In nineteen eighty-one!' } ],
    weak: { sections: ['verse', 'breakdown'], skill: -.15, push: 1.4, hint: 'He is waving at the crowd. Take the verses.' }, phases: [{ below: .45, skill: .02, cooldown: .85 }, { below: .22, skill: .05, cooldown: .6 }] }),
];
const guard = (id, o) => foe(id, { guard: true, phases: [], ...o });
export const GUARDS = [
  guard('usher', { act: 1, edge: .1, name: 'Kevin, Row F', title: 'Head Usher', skill: .36, personality: 'choker', color: '#a03a3a', they: 'he', them: 'him', set: 'cathedral', bio: 'Has a torch and a lanyard. Would very much like to see your ticket.',
    taunts: { intro: ['Ticket? TICKET?'], attack: ['Torch in the eyes!'], playerStreak: ['You are not in Row F!'], playerMiss: ['Excuse me. Excuse me.'], hurt: ['My lanyard!'], phase: ['I will fetch a supervisor!'], win: ['Please exit by the doors marked EXIT.'], lose: ['I am only here until August.'] },
    attacks: [{ id: 'torch', name: 'Torch', use: 'blackout', when: { streak: 15 }, cooldown: 22, tell: 1.9, line: 'Found you!' }, { id: 'row', name: 'Wrong Seat', use: 'laneSwap', when: { section: ['chorus', 'drop', 'solo'] }, cooldown: 28, tell: 1.9, line: 'You need to MOVE.' }], weak: { sections: ['breakdown', 'build', 'solo'], skill: -.15, push: 1.3, hint: 'Somebody else wants their seat. Go.' } }),
  guard('lollipop', { act: 1, edge: .03, name: 'Brenda', title: 'Lollipop Lady. Nobody Crosses Her', skill: .38, personality: 'steady', color: '#d8b400', they: 'she', them: 'her', set: 'coast', bio: 'High-vis coat, big round sign. She has stopped lorries. She has stopped a train.',
    taunts: { intro: ['And where do YOU think you are going?'], attack: ['STOP.'], playerStreak: ['Do not get clever, sunshine.'], playerMiss: ['Look both ways, love.'], hurt: ['Not the SIGN!'], phase: ['I know your mother!'], win: ['Off you pop.'], lose: ['Go on, then. Quickly.'] },
    attacks: [{ id: 'stop', name: 'STOP', use: 'stageFright', when: { streak: 20 }, cooldown: 24, tell: 1.8, line: 'STOP. Children.' }, { id: 'whistle', name: 'Whistle', use: 'tinnitus', when: { section: ['chorus', 'verse', 'drop'] }, cooldown: 28, tell: 1.7, line: '*PHEEEEP*' }], weak: { sections: ['breakdown', 'solo', 'intro'], skill: -.15, push: 1.3, hint: 'A real child is crossing. Now!' } }),
  guard('constable', { act: 2, edge: .095, name: 'Constable Sorry', title: 'The Politest Noise Complaint In Canada', skill: .48, personality: 'dragger', color: '#b01e1e', they: 'he', them: 'him', set: 'coast', bio: 'Red coat, big hat, bigger apology. The horse is outside and feels terrible about this too.',
    taunts: { intro: ['Sorry! It is about the noise, eh. Sorry.'], attack: ['Sorry about this one!'], playerStreak: ['Holy smokes, bud. Good for you.'], playerMiss: ['Aw. No, that was close.'], hurt: ['No, no, my fault!'], phase: ['Sorry. I am going to have to try now.'], win: ['Sorry. Coffee?'], lose: ['Fair enough. Sorry for your trouble.'] },
    attacks: [{ id: 'sorry', name: 'Heartfelt Apology', use: 'venomLeak', when: { streak: 18 }, cooldown: 24, tell: 1.8, line: 'Sorry! Just going to take that off you!' }, { id: 'horse', name: 'The Horse', use: 'earthquake', when: { section: ['chorus', 'drop', 'verse'] }, cooldown: 27, tell: 1.8, line: 'Easy, Gordon!' }], weak: { sections: ['build', 'solo', 'breakdown'], skill: -.15, push: 1.3, hint: 'He is holding a door open for somebody.' } }),
  guard('hortense', { act: 2, edge: .06, name: 'Tiny Hortense', title: 'Doors, Moncton', skill: .5, personality: 'rusher', color: '#3a4a7a', they: 'she', them: 'her', set: 'foundry', bio: 'Two metres in every direction. Has a list. You are on a different list.',
    taunts: { intro: ['Not in those shoes.'], attack: ['Out.'], playerStreak: ['Huh.'], playerMiss: ['Bye now.'], hurt: ['...Ow?'], phase: ['Taking my earpiece out.'], win: ['Coat check is that way.'], lose: ['You can come in. ONCE.'] },
    attacks: [{ id: 'shove', name: 'The Shove', use: 'earthquake', when: { section: ['chorus', 'drop', 'build'] }, cooldown: 25, tell: 1.6, line: 'Move.' }, { id: 'list', name: 'Plus Three', use: 'pileOn', when: { streak: 25 }, cooldown: 30, tell: 1.7, line: 'You are on the list. Plus three. All of them come in.' }], weak: { sections: ['verse', 'solo', 'breakdown'], skill: -.15, push: 1.3, hint: 'She is checking somebody\'s ID.' } }),
  guard('yeoman', { act: 3, edge: .04, name: 'Yeoman Barry', title: 'Guards The Crown Jewels. Moonlights', skill: .6, personality: 'steady', color: '#a3202a', they: 'he', them: 'him', set: 'cathedral', bio: 'Ruff, tights, eight ravens. If the ravens leave, the kingdom falls. One of them has your sandwich.',
    taunts: { intro: ['HALT! Who goes there? Seriously, I need a name.'], attack: ['Release the RAVENS!'], playerStreak: ['The ravens like you. I do not.'], playerMiss: ['Off with something of yours!'], hurt: ['Not the ruff!'], phase: ['For king and overtime!'], win: ['To the Tower. Mind the gift shop.'], lose: ['Take the encore. Leave the ravens.'] },
    attacks: [{ id: 'ravens', name: 'Eight Ravens', use: 'blackout', when: { section: ['chorus', 'drop', 'verse'] }, cooldown: 25, tell: 1.7, line: 'FLY, my pretties! Sorry. My colleagues.' }, { id: 'halberd', name: 'Halberd', use: 'brokenString', aim: 'weakLane', when: { streak: 25 }, cooldown: 40, tell: 1.6, line: 'It is not just for photographs.' }], weak: { sections: ['build', 'solo', 'breakdown'], skill: -.14, push: 1.3, hint: 'A tourist wants a photograph.' } }),
  guard('biscuit', { act: 3, edge: .08, name: 'Sergeant Biscuit', title: 'Good Boy. Best Boy. Armed', skill: .58, personality: 'rusher', color: '#a9743a', they: 'he', them: 'him', set: 'foundry', bio: 'Guard dog, decorated twice. Plays with his paws. It should not work, and yet.',
    taunts: { intro: ['Woof.'], attack: ['WOOF.'], playerStreak: ['Grrrrr.'], playerMiss: ['*tail wag*'], hurt: ['Yip!'], phase: ['*growls in D minor*'], win: ['*sits on you*'], lose: ['*rolls over*'] },
    attacks: [{ id: 'bark', name: 'Bark', use: 'tinnitus', when: { section: ['chorus', 'drop', 'build'] }, cooldown: 22, tell: 1.4, line: 'WOOF WOOF WOOF WOOF.' }, { id: 'lead', name: 'Eats Your Lead', use: 'rustyStrings', when: { streak: 25 }, cooldown: 26, tell: 1.6, line: '*chewing*' }], weak: { sections: ['verse', 'solo', 'breakdown'], skill: -.16, push: 1.35, hint: 'Squirrel. He has seen a squirrel.' } }),
];
const HOME = Object.values(DISTRICT), STAGE = { foundry: ['rustbucket', 'arcnine', 'arcnine'], coast: ['slacktide', 'widows', 'widows'], cathedral: ['pallbearer', 'pallbearer', 'undercroft'] }, stageOf = (b) => DISTRICT[STAGE[b.set][b.act - 1]];
/** id → { hero: {id, name, title, text, they, them}, venue, dressing, edge, skill }. The seven career Heroes are in here too: runs saved before this cast existed end with one of them. */
export const WHO = Object.fromEntries([
  ...HOME.map(d => [d.hero.id, { hero: { ...d.hero, they: d.hero.she ? 'she' : 'he', them: d.hero.she ? 'her' : 'him' }, venue: d.venue, dressing: d.dressing, edge: d.hero.edge, skill: HEROES[d.hero.id].skill }]),
  ...[...BOSSES, ...GUARDS].map(b => [b.id, { hero: { id: b.id, name: b.name, title: b.title, text: b.bio, they: b.they, them: b.them, taunt: `"${b.taunts.intro[0]}"` }, venue: stageOf(b).venue, dressing: stageOf(b).dressing, edge: b.edge, skill: b.skill }]),
]);
export const FOE = Object.fromEntries([...BOSSES, ...GUARDS].map(b => [b.id, b]));
export const bossesOf = (act) => BOSSES.filter(b => b.act === act).map(b => b.id);
export const guardsOf = (act) => GUARDS.filter(b => b.act === act).map(b => b.id);
/** The `rival` of a PlayRequest. */
export function rivalOf(id, skill, difficulty) { const f = FOE[id]; if (!f) return rivalFor(id, skill, difficulty); const { name, title, personality } = f; return { id, name, title, skill, difficulty, personality, boss: { ...f, skill } }; }
