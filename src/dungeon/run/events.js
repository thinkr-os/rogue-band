import { EVENTS as OLD } from '../../modes/heist/events.js';
/**
 * Mystery events of the dungeon runs: the eighteen from the first Heist plus these, which use the guitar, relics, the Alarm, grudges and ghosts.
 * Same shape as before. A choice may have `cost`, `need` and one or more outcomes with weights `p` (`good` ones get likelier with luck).
 * Every event has at least one choice that is always open.
 *
 * need: swag via cost · part (at least n parts) · rune (a rune on the guitar) · relic · grudge · ghost · room (space in the case) · noPapers
 * fx, on top of the old vocabulary (swag cover coverMax rerolls favours perk pick lose contract pay boon boss reveal):
 *   part      a rarity: one part of it, into the case                     relic     a rarity: one relic of it, or the nearest one left
 *   pickPart, pickRelic   choose 1 of 3 of that rarity or better          losePart  'random' | 'worst'      loseRelic 'random'
 *   upgrade   n random parts on the guitar go up a grade                  recut     n random parts on the guitar get new properties
 *   copyRune  a second copy of the best rune on the guitar                rewire    every rune moves to another fret
 *   alarm     the next song starts with this much more (or less) Alarm    heat      this run is played hotter by this much
 *   papers    forged papers: getting busted once leaves you standing      grudge    'call' | 'soften'       ghost 'call'
 *   raidBoon  an id from boons.js, for `songs` songs
 */
const always = { p: 1 };
const o = (text, fx, extra = {}) => ({ ...always, text, fx, ...extra });
export const NEW_EVENTS = [
  { id: 'luthier', name: 'The Last Honest Luthier', acts: [1, 2, 3], art: 'pawn',
    text: 'A workshop the size of a wardrobe. An old man looks at your wiring and has to sit down.',
    choices: [
      { text: 'Let him fix it', cost: { swag: 55 }, need: { part: 1 }, hint: 'One part on your guitar goes up a grade', outcomes: [o('He works all night and charges you for the biscuits. It has never sounded this guilty.', { upgrade: 1 })] },
      { text: 'Ask for something illegal', hint: 'A rare part. 12 less Cover for good', outcomes: [o('He takes it out of a locked box, and the box out of another locked box. "You were never here," he says, and writes down that you were.', { part: 'rare', coverMax: -12 })] },
      { text: 'Hold the lamp for him', hint: 'Recover 14 Cover', outcomes: [o('You hold a lamp for three hours. Nobody has ever thanked you so quietly.', { cover: 14 })] },
    ] },
  { id: 'intern', name: 'The Intern Tidied Up', acts: [1, 2, 3], art: 'bulb',
    text: 'An intern has tidied your guitar. Every rune is on a different fret. He has labelled them. He is so proud.',
    choices: [
      { text: 'Leave it like that', need: { rune: 2 }, hint: 'Your runes trade frets at random, and one part goes up a grade', outcomes: [o('Fine. It is alphabetical now. One of the labels has a smiley on it and that rune works better. Do not tell him.', { rewire: true, upgrade: 1 })] },
      { text: 'Put him on commission', cost: { swag: 30 }, hint: 'A common part, and a reroll', outcomes: [o('He comes back with a part, a receipt, and a second intern.', { part: 'common', rerolls: 1 })] },
      { text: 'Explain, gently', hint: 'Lose 8 Cover. 50 swag fall out of it', outcomes: [o('You are gentle for almost a minute. In the end you give him the tambourine and fifty swag falls out of it.', { cover: -8, swag: 50 })] },
    ] },
  { id: 'copy_shop', name: 'Copy Shop, Open Late', acts: [1, 2, 3], art: 'chart',
    text: 'The new machine copies in three dimensions. A sign says NO GUITARS. The sign has been photocopied.',
    choices: [
      { text: 'Copy your best rune', cost: { swag: 65 }, need: { rune: 1, room: 1 }, hint: 'A second copy, ready to fuse', outcomes: [o('It comes out warm and slightly crooked. So does the first one, now that you look.', { copyRune: true })] },
      { text: 'Copy some money', hint: '55%: 100 swag. Otherwise the next song starts with 2 Alarm', outcomes: [{ p: .55, good: true, text: 'You only have to do one side. Nobody ever checks the other side.', fx: { swag: 100 } }, { p: .45, text: 'Your face is on every note. It is a good photo. That is the problem.', fx: { alarm: 2 } }] },
      { text: 'Copy your face', hint: 'Recover 12 Cover', outcomes: [o('Four hundred suspects now match the description. One of them is a lampshade.', { cover: 12 })] },
    ] },
  { id: 'lost_property', name: 'Lost Property', acts: [1, 2], art: 'vault',
    text: 'A cupboard of things important people left behind: capes, a conscience, eleven umbrellas.',
    choices: [
      { text: 'Take the box at the back', hint: 'An uncommon relic. The next song starts with 2 Alarm', outcomes: [o('It was locked, taped, and marked DEFINITELY NOTHING. The alarm agrees that it was something.', { relic: 'uncommon', alarm: 2 })] },
      { text: 'Take an umbrella', hint: 'For 2 songs, the first three attacks do nothing', outcomes: [o('It is bulletproof. Of course it is. Who loses eleven of these?', { raidBoon: 'umbrella', songs: 2 })] },
      { text: 'Hand something in', need: { part: 1 }, hint: 'Lose your worst part, recover 28 Cover', outcomes: [o('You hand in a part of your own guitar. The clerk calls you a good citizen. You have to lie down.', { losePart: 'worst', cover: 28 })] },
    ] },
  { id: 'overdrive', name: 'Madame Overdrive', acts: [1, 2, 3], art: 'fan',
    text: 'She reads palms, cards and guitar tabs. "I see a B flat," she says, and shivers.',
    choices: [
      { text: 'Have it read', cost: { swag: 25 }, hint: 'See what waits at every stop, and the boss of this act starts with 13% less health', outcomes: [o('"Tall. Handsome. Insured." She has described the boss, the route and the allergy.', { reveal: true, boss: -.05 })] },
      { text: 'Trade fates', need: { relic: 1 }, hint: 'Lose a random relic, get a rare one', outcomes: [o('She swaps two cards and something in your case changes its mind about what it is.', { loseRelic: 'random', relic: 'rare' })] },
      { text: 'Read her palm instead', hint: 'Even odds: 60 swag, or lose 10 Cover', outcomes: [{ p: .5, good: true, text: '"You will give a stranger sixty swag." She has never been so impressed.', fx: { swag: 60 } }, { p: .5, text: 'It says SLAP. You did not see it coming, which rather proves her point.', fx: { cover: -10 } }] },
    ] },
  { id: 'insurance', name: 'Comprehensive Cover', acts: [2, 3], art: 'phone',
    text: '"And would you describe yourself as a careful villain?" asks the woman from the insurance.',
    choices: [
      { text: 'Yes', cost: { swag: 90 }, need: { noPapers: true }, hint: 'Forged Papers: getting busted once leaves you with 25 Cover', outcomes: [o('She laughs until she has to put the phone down. Then she sends the papers.', { papers: true })] },
      { text: 'Make a claim', hint: '60%: 90 swag. Otherwise lose 30 swag', outcomes: [{ p: .6, good: true, text: 'One grand piano, thrown by persons unknown, from a height unknown, at a mime. Paid in full.', fx: { swag: 90 } }, { p: .4, text: 'They sent an assessor. He assessed you.', fx: { swag: -30 } }] },
      { text: 'Hang up and go to bed', hint: 'Recover 10 Cover', outcomes: [o('Eight hours. No witnesses. That is all insurance ever was.', { cover: 10 })] },
    ] },
  { id: 'choir', name: 'Double Booking', acts: [1, 2, 3], art: 'mic',
    text: 'Your rehearsal room is full of a children\'s choir. Thirty children, one triangle, no mercy.',
    choices: [
      { text: 'Fight for the room', hint: 'Lose 14 Cover, choose 1 of 3 relics', outcomes: [o('You win, but nobody looking at you would say so. They left something behind in the cloakroom.', { cover: -14, pickRelic: 'common' })] },
      { text: 'Let them go first', hint: 'Recover 20 Cover', outcomes: [o('They sing the one about the lamb. You were not crying. It is the dust in here.', { cover: 20 })] },
      { text: 'Hire the triangle', cost: { swag: 40 }, hint: 'An uncommon part', outcomes: [o('She is six. She negotiates like a harbour. You get the part and she gets your parking space.', { part: 'uncommon' })] },
    ] },
  { id: 'troll', name: 'The Toll', acts: [1, 2, 3], art: 'road',
    text: 'There is a troll under the ring road. "Contactless only," says the troll.',
    choices: [
      { text: 'Pay', cost: { swag: 30 }, hint: 'Recover 10 Cover, and a reroll', outcomes: [o('Beep. "Have a nice crime." It has a loyalty scheme. You are now silver.', { cover: 10, rerolls: 1 })] },
      { text: 'Play it something', hint: 'Your next song has a Contract that pays double', outcomes: [o('It wants the difficult one, played its way, on its bridge. It will pay. It has nothing but change.', { contract: 1, pay: 2 })] },
      { text: 'Go through it', hint: 'Lose 16 Cover, gain an uncommon relic', outcomes: [o('You go in at one end and come out at the other holding something. It would be rude to ask what.', { cover: -16, relic: 'uncommon' })] },
    ] },
  { id: 'auction', name: 'Lot Fourteen', acts: [2, 3], art: 'pawn',
    text: 'Lot fourteen is your own guitar. The bidding starts at an insulting number.',
    choices: [
      { text: 'Buy something else', cost: { swag: 110 }, hint: 'Choose 1 of 3 rare parts', outcomes: [o('You raise your paddle at the right moment and your eyebrow at the wrong one.', { pickPart: 'rare' })] },
      { text: 'Drive up the price', hint: '60%: 85 swag. Otherwise you win it: lose 60 swag and get an uncommon part', outcomes: [{ p: .6, good: true, text: 'A man in a cravat buys it for a fortune. He gets the case. Just the case.', fx: { swag: 85 } }, { p: .4, text: 'Going, going, yours. You already owned it. At least they threw in a pickup.', fx: { swag: -60, part: 'uncommon' } }] },
      { text: 'Steal lot fifteen', hint: 'A rare part. The next song starts with 3 Alarm', outcomes: [o('You walk out with it under your coat. The whole room is still holding up paddles. Somebody bid on you leaving.', { part: 'rare', alarm: 3 })] },
    ] },
  { id: 'mum', name: 'Somebody\'s Mum', acts: [1, 2, 3], art: 'fan', when: { grudge: 1 },
    text: 'She raised the one who ended your last job. She has brought sandwiches and a photo album.',
    choices: [
      { text: 'Look at the photos', need: { grudge: 1 }, hint: 'Your worst grudge loses a grade', outcomes: [o('The bath one. The bowl-cut one. The recorder recital. You will never be afraid of anybody again.', { grudge: 'soften' })] },
      { text: 'Give her an invitation', need: { grudge: 1 }, hint: 'Your worst grudge turns up in this act. 5 favours if this run ends', outcomes: [o('"Oh, that is so SWEET," she says. The invitation has already been forwarded. With a photo of you.', { grudge: 'call', favours: 5 })] },
      { text: 'Eat the sandwiches', hint: 'Recover 18 Cover', outcomes: [o('Egg and cress, crusts off. For ten minutes nobody is a villain.', { cover: 18 })] },
    ] },
  { id: 'obituary', name: 'Your Obituary', acts: [1, 2, 3], art: 'quill', when: { ghost: 1 },
    text: 'The paper has printed your obituary. Your last run gets two columns. The crossword gets a page.',
    choices: [
      { text: 'Visit the grave', need: { ghost: 1 }, hint: 'Recover 6 Cover. Your ghost turns up in this act, with your old guitar', outcomes: [o('There are fresh flowers and somebody practising scales six feet down. You know that wrist.', { ghost: 'call', cover: 6 })] },
      { text: 'Complain to the editor', hint: '3 favours when this run ends', outcomes: [o('They print a correction. It says you are "regrettably" alive. Several people owe you an apology.', { favours: 3 })] },
      { text: 'Sell the flowers', hint: '45 swag', outcomes: [o('They were nice flowers. You keep the ribbon: LOVED BY SOME.', { swag: 45 })] },
    ] },
  { id: 'substation', name: 'The Substation Is Humming', acts: [2, 3], art: 'bulb',
    text: 'It is humming your song. The right key, slightly flat. The fence says DANGER OF DEATH, in a font you respect.',
    choices: [
      { text: 'Plug the guitar in', need: { part: 2 }, hint: 'Two parts go up a grade. Lose 20 Cover', outcomes: [o('Every light in the district goes out and every string on your guitar lights up. Fair trade. Your eyebrows were getting long.', { upgrade: 2, cover: -20 })] },
      { text: 'Plug the amp in', hint: 'For 3 songs your amp starts charged', outcomes: [o('The amp purrs. It has never purred. You decide not to ask.', { raidBoon: 'charged', songs: 3 })] },
      { text: 'Pull the big switch', hint: 'See what waits at every stop in this act', outcomes: [o('In the dark every guard turns on a torch. Very kind of them. You make a map.', { reveal: true })] },
    ] },
  { id: 'understudy', name: 'The Understudy', acts: [1, 2, 3], art: 'mirror',
    text: 'Somebody has learned all your parts. The parts, on the guitar. She has brought a screwdriver.',
    choices: [
      { text: 'Let her loose', need: { part: 2 }, hint: 'Two parts on your guitar get new properties', outcomes: [o('"This one was on upside down." It was. It has been upside down for the whole career.', { recut: 2 })] },
      { text: 'Send her on tonight', hint: 'For 2 songs, everything that hits you hits a quarter softer', outcomes: [o('Half the guards chase her. She has better legs than you and she knows it.', { raidBoon: 'decoy', songs: 2 })] },
      { text: 'Buy her a drink', cost: { swag: 20 }, hint: 'A common part. Recover 6 Cover', outcomes: [o('She tells you what the last villain paid. You laugh. She does not. You tip.', { part: 'common', cover: 6 })] },
    ] },
  { id: 'organs', name: 'Organs, Reasonable Prices', acts: [2, 3], art: 'cross',
    text: 'Not that kind. Hammond. Well. Mostly Hammond.',
    choices: [
      { text: 'Buy one', cost: { swag: 95 }, hint: 'An uncommon relic', outcomes: [o('It wheezes when you walk past. You name it Uncle.', { relic: 'uncommon' })] },
      { text: 'Sell one', hint: '130 swag. 12 less Cover for good', outcomes: [o('"You have two of those," he says, and he is right, and now he is not.', { swag: 130, coverMax: -12 })] },
      { text: 'Play one', hint: 'Recover 13 Cover', outcomes: [o('One chord. Six pedals. A hearse outside switches off its engine to listen.', { cover: 13 })] },
    ] },
  { id: 'speed_camera', name: 'The Camera Got Your Good Side', acts: [1, 2, 3], art: 'phone',
    text: 'Forty over the limit, one hand on the wheel, solo face. It is honestly your best photo.',
    choices: [
      { text: 'Burn the evidence', cost: { swag: 35 }, hint: 'For 3 songs the Alarm rises a third slower', outcomes: [o('You burn the film, the camera and the pole. The pole takes a while.', { raidBoon: 'no_photos', songs: 3 })] },
      { text: 'Order prints', hint: '90 swag. The next song starts with 2 Alarm', outcomes: [o('They sell out in an hour. The police buy eleven. Signed.', { swag: 90, alarm: 2 })] },
      { text: 'Frame it for the van', hint: 'Recover 9 Cover', outcomes: [o('Morale improves. Dave says you look tired. Dave is walking home.', { cover: 9 })] },
    ] },
  { id: 'roulette', name: 'Five Colours, One Wheel', acts: [1, 2, 3], art: 'mole',
    text: 'The roulette wheel has five colours: green, red, yellow, blue, orange. You know these colours. They know you.',
    choices: [
      { text: 'Bet the swag', cost: { swag: 40 }, hint: '45%: 120 swag. Otherwise nothing', outcomes: [{ p: .45, good: true, text: 'Green. It is always green. How has nobody else worked this out?', fx: { swag: 120 } }, { p: .55, text: 'Purple. There is no purple. The house apologises and keeps the money.', fx: {} }] },
      { text: 'Bet a part', need: { part: 1 }, hint: 'Even odds: a part goes up two grades, or you lose your worst part', outcomes: [{ p: .5, good: true, text: 'The ball lands, bounces and stays. The croupier hands your part back, wearing gloves.', fx: { upgrade: 2, same: true } }, { p: .5, text: 'The ball rolls out of the wheel, across the floor and into a drain. They count that.', fx: { losePart: 'worst' } }] },
      { text: 'Rob the table', hint: '80 swag. Lose 10 Cover', outcomes: [o('You take the chips. They are chips. You go back and take the money.', { swag: 80, cover: -10 })] },
    ] },
  { id: 'tabloid', name: 'Front Page', acts: [1, 2], art: 'quill',
    text: 'A man from the tabloids offers to make you famous. Famous is the opposite of Cover.',
    choices: [
      { text: 'Give him everything', hint: 'Heat goes up by 2 for this run. Choose 1 of 3 rare relics', outcomes: [o('MY SHAME, BY VILLAIN, 41. You are not 41. Somebody sends flowers and somebody else sends a very interesting box.', { heat: 2, pickRelic: 'rare' })] },
      { text: 'Give him Dave', hint: '50 swag', outcomes: [o('"The Dave Tapes" run for a week. Dave is delighted. Dave has an agent.', { swag: 50 })] },
      { text: 'Eat his notebook', hint: 'Recover 12 Cover', outcomes: [o('Spiral bound. You have made worse decisions, but not lately.', { cover: 12 })] },
    ] },
  { id: 'vending', name: 'E9 To E12', acts: [1, 2, 3], art: 'vault',
    text: 'A vending machine that sells guitar parts. E10 is hanging by one corner. It has been hanging there since March.',
    choices: [
      { text: 'Pay for it', cost: { swag: 45 }, need: { room: 1 }, hint: 'Choose 1 of 3 parts', outcomes: [o('It drops. It DROPS. Strangers hug you.', { pickPart: 'common' })] },
      { text: 'Kick it', hint: 'Even odds: an uncommon part, or lose 9 Cover', outcomes: [{ p: .5, good: true, text: 'One kick. The good kind. Something falls, and it is not you.', fx: { part: 'uncommon' } }, { p: .5, text: 'It kicks back. They put something in the new ones.', fx: { cover: -9 } }] },
      { text: 'Tip it over', hint: 'Two common parts. The next song starts with 1 Alarm', outcomes: [o('Everything comes out at once: parts, crisps, a man named Colin who has been fixing it.', { part: 'common', part2: 'common', alarm: 1 })] },
    ] },
  { id: 'retirement', name: 'Home For Retired Villains', acts: [2, 3], art: 'stairs',
    text: 'Baron Fretless is ninety-one. He wants to show you something in the shed. "Bring a torch," he says, "and somebody you do not like."',
    choices: [
      { text: 'Look in the shed', hint: 'Choose 1 of 3 uncommon relics. Lose 10 Cover', outcomes: [o('It takes four hours to walk there and it bites when you arrive. "Still works, then," says the Baron.', { pickRelic: 'uncommon', cover: -10 })] },
      { text: 'Ask what went wrong', hint: 'For 3 songs you do a quarter more damage to elites, guards and bosses', outcomes: [o('"I let him finish his speech." You write it down. Then you underline it.', { raidBoon: 'old_advice', songs: 3 })] },
      { text: 'Stay for bingo', hint: 'Recover 16 Cover', outcomes: [o('You lose to a woman who once stole Belgium. It is an honour.', { cover: 16 })] },
    ] },
  { id: 'swap_meet', name: 'Swap Meet', acts: [1, 2, 3], art: 'van',
    text: 'A car park at dawn. Boots open, engines running, nobody using real names. "Gary" is selling a door.',
    choices: [
      { text: 'Swap a part', need: { part: 1 }, hint: 'Lose your worst part, choose 1 of 3 uncommon ones', outcomes: [o('He sniffs it, bites it and puts it in his hat. "Pick one," he says. "Not that one."', { losePart: 'worst', pickPart: 'uncommon' })] },
      { text: 'Sell the door back to Gary', hint: '60 swag. For 2 songs attacks cost 15% more Cover', outcomes: [o('It takes him an hour to notice. It takes his brothers rather less.', { swag: 60, raidBoon: 'garys_brothers', songs: 2 })] },
      { text: 'Have a bacon roll', hint: 'Recover 11 Cover', outcomes: [o('Brown sauce. No questions. This is the best morning you will have this month.', { cover: 11 })] },
    ] },
];
/** How much of a boss's health one point of the old `boss` stat is worth now that bosses have some. */
export const bossShare = (x) => Math.max(0, Math.min(.4, -x * 2.5));
/** The old events in a world with foes: same choices, same prices, new words where they spoke of the rock meter or of a boss's playing. */
const BOON = {
  'The Kayak Song': 'held notes do 60% more damage', 'Stunt Double': 'two misses are forgiven, claws included', 'Basement Tape': 'you do 21% more damage and attacks cost 15% more Cover',
  'Borrowed Power': 'you start with a full Rogue meter', 'Cat On The Amp': 'attacks cost 30% less Cover and the hit window is 10% wider',
};
const cap = (s) => s[0].toUpperCase() + s.slice(1), lost = (n, what) => n < 0 ? `lose ${-n} ${what}` : `${n} ${what}`, one = (r) => `${/^[aeiou]/.test(r) ? 'an' : 'a'} ${r}`;
/** Everything `fx` does, in words. The old hints left out what was bad about a choice, or how likely it was; these are made of the effects themselves. */
function tell(fx) {
  const o = [], n = fx.boon?.songs; if (fx.perk) o.push(fx.perk === ':crossroads' ? 'the Deal at the Crossroads: +2 maximum multiplier, 25 less Cover for good' : `${one(fx.perk)} perk`); if (fx.pick) o.push(`choose 1 of 3 perks, ${fx.pick} or better`); if (fx.lose) o.push(fx.lose === 'cursed' ? 'remove a cursed perk' : 'lose a random perk');
  if (fx.swag) o.push(lost(fx.swag, 'swag')); if (fx.cover) o.push(fx.cover > 0 ? `recover ${fx.cover} Cover` : `lose ${-fx.cover} Cover`); if (fx.coverMax) o.push(`${Math.abs(fx.coverMax)} ${fx.coverMax > 0 ? 'more' : 'less'} Cover for good`); if (fx.reveal) o.push('see what waits at every stop in this act'); if (fx.rerolls) o.push(fx.rerolls > 1 ? `${fx.rerolls} rerolls` : 'a reroll');
  if (fx.favours) o.push(`${fx.favours} favours when this run ends`); if (fx.boss) o.push(`the boss of this act starts with ${Math.round(bossShare(fx.boss) * 100)}% less health`); if (fx.contract) o.push(`your next song has a Contract${fx.pay > 1 ? fx.pay === 2 ? ' and pays double' : ` and pays ${Math.round((fx.pay - 1) * 100)}% more` : ''}`); if (n) o.push(`${n > 1 ? `for ${n} songs` : 'in your next song'} ${BOON[fx.boon.name]}`);
  return o.length ? cap(o.join(', ')) : 'Nothing happens';
}
/** One outcome: what it does. Several: how likely the first is, and what happens otherwise. */
export const hintFor = (outs) => outs.length < 2 ? tell(outs[0].fx || {}) : `${Math.round(outs[0].p / outs.reduce((s, x) => s + x.p, 0) * 100)}%: ${tell(outs[0].fx || {})}. Otherwise ${outs.slice(1).map(x => { const t = tell(x.fx || {}); return t[0].toLowerCase() + t.slice(1); }).join(' or ')}`;
const reword = (e) => ({ ...e, choices: e.choices.map(c => ({ ...c, hint: hintFor(c.outcomes), outcomes: c.outcomes.map(x => BOON[x.fx?.boon?.name] ? { ...x, fx: { ...x.fx, boon: { ...x.fx.boon, text: cap(BOON[x.fx.boon.name]) } } } : x) })) });
export const EVENTS = [...OLD.map(reword), ...NEW_EVENTS];
export const EVENT = Object.fromEntries(EVENTS.map(e => [e.id, e]));
