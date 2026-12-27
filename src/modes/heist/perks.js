import { combineRules, describeRules } from '../rules.js';
/**
 * Heist perks. `mods` and `triggers` use the vocabulary in ../rules.js and reach GameSession through PlayRequest.perks.
 * `run` changes the run itself (cover, swag, shops) and is folded by runRules() below.
 *
 * Every perk belongs to one or two crews. Three members of a crew switch on its first bonus, five its second: that, plus the way
 * effects feed each other (sustains feed Villainy, Villainy feeds powers, powers feed Villainy), is what makes a build.
 */
export const RARITY = {
  common:    { name: 'Common', weight: 100, price: 70 },
  uncommon:  { name: 'Uncommon', weight: 48, price: 115 },
  rare:      { name: 'Rare', weight: 17, price: 185 },
  legendary: { name: 'Legendary', weight: 4, price: 320 },
  cursed:    { name: 'Cursed', weight: 7, price: 90 },
  rogue:     { name: 'Rogue', weight: 0, price: 600 }, // never sold and never drawn by weight: earned by hitting every note, or by being close (heist.js, #draw)
};
export const CREWS = {
  grip:    { name: 'The Vice', icon: 'fist', wants: 'long streaks',
    3: { text: 'Every song starts on a streak of 10 and forgives one miss', mods: { startStreak: 10, forgive: 1 } }, 5: { text: 'Maximum multiplier goes up by one', mods: { multCapAdd: 1 } } },
  venom:   { name: 'The Cult', icon: 'snake', wants: 'Rogue',
    3: { text: 'Every song starts with some Rogue in the meter', mods: { starStart: .15 } }, 5: { text: 'Going Rogue multiplies by one more', mods: { starMult: 1 } } },
  bend:    { name: 'The Bent', icon: 'whammy', wants: 'long notes and a sore wrist',
    3: { text: 'Held notes pay 30% more and fill the Rogue meter 25% faster', mods: { sustainScore: 1.3, whammyGain: 1.25 } }, 5: { text: 'Every sustain held to the end pays a bonus', triggers: [{ on: 'sustain', do: 'score', amount: 100 }] } },
  pockets: { name: 'The Roadies', icon: 'crate', wants: 'powers, constantly',
    3: { text: 'One extra power slot', mods: { slotsAdd: 1 } }, 5: { text: 'Powers last 25% longer, and one in four is not used up', mods: { powerTime: 1.25, powerSave: .25 } } },
  steady:  { name: 'The Watchmakers', icon: 'watch', wants: 'Perfect timing',
    3: { text: 'Perfect hits pay 20% more', mods: { perfectScore: 1.2 } }, 5: { text: 'The Perfect window is 25% wider, and Perfect hits pay 20% more again', mods: { perfectWindow: 1.25, perfectScore: 1.2 } } },
  thunder: { name: 'The Pyro Crew', icon: 'dynamite', wants: 'drops and rolls',
    3: { text: 'Drop Fever lasts 25% longer', mods: { feverTime: 1.25 } }, 5: { text: 'Every drop pays a fat bonus', triggers: [{ on: 'drop', do: 'score', amount: 3000 }] } },
  hide:    { name: 'The Fan Club', icon: 'crowd', wants: 'to keep the band together',
    3: { text: '15 more Morale', run: { coverMax: 15 } }, 5: { text: 'Once per song, when the rock meter hits red it jumps back to half', mods: { secondLife: 1 } } },
  greed:   { name: 'The Management', icon: 'ledger', wants: 'money',
    3: { text: '15% more swag', run: { swag: 1.15 } }, 5: { text: 'Shops knock off 15%, and one more reroll per act', run: { shop: .85, rerolls: 1 } } },
};

/** Run-level stats: [neutral value, how several combine]. */
export const RUN_RULES = {
  swag: [1, 'mul'], startSwag: [0, 'add'], coverMax: [0, 'add'], coverPerGig: [0, 'add'], damage: [1, 'mul'], parShift: [0, 'add'], shop: [1, 'mul'], choices: [0, 'add'], rerolls: [0, 'add'],
  interest: [0, 'add'], rest: [1, 'mul'], freeFails: [0, 'add'], elite: [1, 'mul'], contractPay: [1, 'mul'], boss: [0, 'add'], songs: [0, 'add'], luck: [0, 'add'], swagPerStreak: [0, 'add'], swagOnFC: [0, 'add'], bossLives: [0, 'add'],
};

const p = (id, name, rarity, crews, text, flavor, fx) => ({ id, name, rarity, crews, text, flavor, max: 1, pack: null, ...fx });
export const PERKS = [
  // The Vice
  p('calluses', 'Calluses', 'common', ['grip'], 'Your multiplier climbs 15% faster.', 'Nature\'s gloves.', { mods: { streakStep: .85 }, max: 2 }),
  p('iron_grip', 'Iron Grip', 'common', ['grip'], 'One miss per song is forgiven: streak and rock meter do not notice.', 'You did not miss. The note missed you.', { mods: { forgive: 1 }, max: 3 }),
  p('running_start', 'Running Start', 'common', ['grip'], 'Songs start with a streak of 20.', 'Begin as you mean to go on: ahead.', { mods: { startStreak: 20 } }),
  p('grudge', 'Grudge Holder', 'uncommon', ['grip', 'hide'], 'A miss only costs you half your streak.', 'You remember every one of them by name.', { mods: { streakKeep: .5 } }),
  p('snowball', 'Snowball', 'rare', ['grip'], 'Every 50 notes in a row pays a bonus, multiplied by your multiplier.', 'With a rock in it.', { triggers: [{ on: 'streak', every: 50, do: 'score', amount: 600 }] }),
  p('no_witnesses', 'Clear The Room', 'rare', ['grip'], 'Maximum multiplier +1. Misses hurt the rock meter 25% more.', 'Mostly because they left.', { mods: { multCapAdd: 1, rockDrain: 1.25 } }),
  p('perpetual', 'Perpetual Motion', 'legendary', ['grip', 'pockets'], 'Every 100 notes in a row hands you a random power.', 'Physicists hate you. So does everybody else.', { triggers: [{ on: 'streak', every: 100, do: 'power', power: 'random' }], mods: { forgive: 1 }, pack: 'vice' }),
  // The Cult
  p('preloaded', 'Pre-Loaded', 'common', ['venom'], 'Songs start with the Rogue meter at 25%.', 'You woke up like this.', { mods: { starStart: .25 }, max: 2 }),
  p('slow_poison', 'Low Flame', 'common', ['venom'], 'The Rogue meter burns 20% slower.', 'No rush. The bar is open until two.', { mods: { starDrain: .8 }, max: 2 }),
  p('evil_eye', 'The Look', 'common', ['venom'], 'Phrases fill the Rogue meter 25% faster.', 'You practised it in a spoon.', { mods: { starGain: 1.25 }, max: 2 }),
  p('short_fuse', 'Short Fuse', 'uncommon', ['venom'], 'When you stop being Rogue you keep 15% of the meter.', 'What did you just say?', { triggers: [{ on: 'starOff', do: 'star', amount: .15 }] }),
  p('monologue', 'Monologue', 'uncommon', ['venom'], 'Going Rogue triples your multiplier instead of doubling it, but burns 20% faster.', 'You see, my dear audience...', { mods: { starMult: 1, starDrain: 1.2 } }),
  p('last_words', 'Last Words', 'rare', ['venom', 'pockets'], 'When you stop being Rogue you get a random power.', 'And another thing!', { triggers: [{ on: 'starOff', do: 'power', power: 'random' }], pack: 'cult' }),
  p('second_wind', 'Second Wind', 'uncommon', ['venom', 'hide'], 'Going Rogue refills 30% of the rock meter.', 'Nothing revives you like misbehaving.', { triggers: [{ on: 'starOn', do: 'rock', amount: .3 }] }),
  p('absolute_power', 'Absolute Power', 'legendary', ['venom'], 'Going Rogue multiplies by one more, and phrases fill the meter 25% faster.', 'Corrupts absolutely. Five stars.', { mods: { starMult: 1, starGain: 1.25 }, pack: 'cult' }),
  // The Bent
  p('long_arm', 'Long Arm', 'common', ['bend'], 'Whammying a held note fills the Rogue meter 50% faster.', 'Of the lead guitarist.', { mods: { whammyGain: 1.5 }, max: 2 }),
  p('screamer', 'Screamer', 'uncommon', ['bend'], 'Held notes pay 60% more.', 'Neighbours three streets away have opinions.', { mods: { sustainScore: 1.6 } }),
  p('seasick', 'Seasick', 'uncommon', ['bend', 'hide'], 'Finishing a held note refills some rock meter.', 'Whoever is steering, stop.', { triggers: [{ on: 'sustain', do: 'rock', amount: .05 }], mods: { whammyGain: 1.2 } }),
  p('hostage_note', 'Overstayer', 'rare', ['bend', 'venom'], 'Finishing any held note adds 3% to the Rogue meter.', 'It will leave when it is ready.', { triggers: [{ on: 'sustain', do: 'star', amount: .03 }], mods: { sustainScore: 1.2 }, pack: 'cult' }),
  p('rubber_wrist', 'Rubber Wrist', 'common', ['bend', 'steady'], 'Held notes pay 25% more, HOPOs and taps 15% more.', 'Do not look directly at it.', { mods: { sustainScore: 1.25, hopoScore: 1.15 } }),
  p('tremolo', 'Tremolo Tantrum', 'uncommon', ['bend', 'thunder'], 'Shred Rolls and held notes pay 35% more.', 'Put the arm down. No. Down.', { mods: { rollScore: 1.35, sustainScore: 1.35 } }),
  // The Roadies
  p('sticky_fingers', 'Sticky Fingers', 'common', ['pockets'], 'Powers turn up in the notes 35% more often.', 'It fell off the back of a song.', { mods: { lootOdds: 1.35 }, max: 3 }),
  p('concealed', 'Spare Plectrum', 'common', ['pockets'], 'Start every song holding a random power.', 'Always keep one behind the ear.', { mods: { startPowers: ['random'] }, max: 3 }),
  p('long_fuse', 'Long Fuse', 'common', ['pockets'], 'Powers last 30% longer.', 'Take your time. Enjoy it.', { mods: { powerTime: 1.3 }, max: 2 }),
  p('deep_pockets', 'Deep Pockets', 'uncommon', ['pockets'], 'One extra power slot.', 'Clown trousers, but make it leather.', { mods: { slotsAdd: 1 } }),
  p('chain_custody', 'Chain Reaction', 'uncommon', ['pockets', 'venom'], 'Firing a power adds 8% to the Rogue meter.', 'One thing led to another. Loudly.', { triggers: [{ on: 'power', do: 'star', amount: .08 }] }),
  p('boomerang', 'Boomerang', 'rare', ['pockets'], '40% chance that a fired power stays in its slot.', 'It keeps coming back. Like the drummer.', { mods: { powerSave: .4 }, pack: 'smugglers' }),
  p('arms_dealer', 'Pedal Dealer', 'rare', ['pockets', 'greed'], 'Firing a power pays a bonus, multiplied by your multiplier. Powers turn up 20% more often.', 'All sales final.', { triggers: [{ on: 'power', do: 'score', amount: 700 }], mods: { lootOdds: 1.2 }, pack: 'smugglers' }),
  p('armoury', 'The Pedalboard', 'legendary', ['pockets'], 'Start with two random powers and one extra slot.', 'It is a lifestyle.', { mods: { startPowers: ['random', 'random'], slotsAdd: 1 }, pack: 'smugglers' }),
  // The Watchmakers
  p('clean_cuts', 'Clean Cuts', 'common', ['steady'], 'Perfect hits pay 25% more.', 'Tidy noise is still noise.', { mods: { perfectScore: 1.25 }, max: 2 }),
  p('steady_hands', 'Steady Hands', 'common', ['steady'], 'The Perfect window is 20% wider, and Perfect hits pay 10% more.', 'Decaf.', { mods: { perfectWindow: 1.2, perfectScore: 1.1 }, max: 2 }),
  p('metronome', 'Metronome Heart', 'uncommon', ['steady', 'grip'], '40 Perfects in a row forgives one extra miss.', 'Tick. Tick. Tick. Tick.', { triggers: [{ on: 'perfects', every: 40, do: 'forgive', amount: 1 }] }),
  p('surgeon', 'Surgeon', 'rare', ['steady'], '25 Perfects in a row pays a bonus. The hit window is 10% tighter.', 'Licence pending.', { triggers: [{ on: 'perfects', every: 25, do: 'score', amount: 450 }], mods: { windowMult: .9 }, pack: 'vice' }),
  p('dead_eye', 'Dead Eye', 'legendary', ['steady'], 'Perfect hits pay double. The hit window is 15% tighter.', 'It winks at people.', { mods: { perfectScore: 2, windowMult: .85, perfectWindow: 1.15 }, pack: 'vice' }),
  // The Pyro Crew
  p('drum_roll', 'Drum Roll, Please', 'common', ['thunder', 'venom'], 'Shred Rolls pay double and add 10% to the Rogue meter.', 'Thank you.', { mods: { rollScore: 2 }, triggers: [{ on: 'roll', do: 'star', amount: .1 }] }),
  p('drop_dealer', 'Drop Dealer', 'uncommon', ['thunder'], 'Everything pays 50% more during a Fever.', 'First one is free.', { mods: { feverScore: 1.5 } }),
  p('afterparty', 'Afterparty', 'common', ['thunder'], 'Drop Fevers last 50% longer.', 'Nobody is going home.', { mods: { feverTime: 1.5 } }),
  p('bass_case', 'Bass Case', 'rare', ['thunder', 'pockets'], 'Every drop hands you a random power.', 'There was never a bass in it.', { triggers: [{ on: 'drop', do: 'power', power: 'random' }], mods: { feverScore: 1.2 }, pack: 'demolition' }),
  p('power_chords', 'Demolition Chords', 'common', ['thunder'], 'Chords pay 30% more.', 'Load-bearing notes only.', { mods: { chordScore: 1.3 }, max: 2 }),
  p('earthmover', 'Earthmover', 'legendary', ['thunder', 'venom'], 'Fevers pay double, and every drop fills half the Rogue meter.', 'Planning permission was not sought.', { mods: { feverScore: 2 }, triggers: [{ on: 'drop', do: 'star', amount: .5 }], pack: 'demolition' }),
  // The Fan Club
  p('thick_skin', 'Thick Skin', 'common', ['hide'], 'Misses hurt the rock meter 20% less.', 'You have read the reviews.', { mods: { rockDrain: .8 }, max: 2 }),
  p('moustache', 'Band Breakfast', 'common', ['hide'], '15 more Morale, right now and for good.', 'Nobody splits up on a full stomach, Gary.', { run: { coverMax: 15 }, max: 2 }),
  p('wide_load', 'Wide Load', 'common', ['hide', 'steady'], 'The hit window is 12% wider.', 'Close enough is a philosophy.', { mods: { windowMult: 1.12 } }),
  p('safe_house', 'Tour Bus', 'uncommon', ['hide'], 'Recover 3 Morale after every song you finish.', 'It has bunks, a kettle and one rule.', { run: { coverPerGig: 3 }, max: 2 }),
  p('teflon', 'Teflon Jacket', 'uncommon', ['hide'], 'Lose 20% less Morale.', 'Wipe clean only.', { run: { damage: .8 } }),
  p('back_door', 'Back Door', 'rare', ['hide'], 'Once per song, when the rock meter hits red it jumps back to half.', 'Always know where it is.', { mods: { secondLife: 1 } }),
  p('alibi', 'Technical Difficulties', 'rare', ['hide'], 'The first song you fail in each act costs no Morale.', 'It was the monitors. It is always the monitors.', { run: { freeFails: 1 }, pack: 'accountants' }),
  // Shield chords: what you do to whoever is trying to ruin your night
  p('bouncer', 'Bouncer', 'common', ['hide', 'steady'], 'Shield chords are far easier to hit perfectly, and Perfect sends the attack back.', 'Not tonight, mate.', { mods: { guardWindow: 1.5 }, max: 2 }),
  p('simple_answers', 'Simple Answers', 'common', ['hide', 'grip'], 'Shield chords need one finger fewer.', 'The simplest answer is one finger.', { mods: { guardEase: 1 } }),
  p('hecklers', 'Heckler Repellent', 'uncommon', ['hide', 'venom'], 'Every attack you block adds 15% to the Rogue meter.', 'Contains citrus. And a brick.', { triggers: [{ on: 'block', do: 'star', amount: .15 }] }),
  p('return_sender', 'Return To Sender', 'uncommon', ['pockets', 'steady'], 'Sending an attack back hands you a random power.', 'Postage paid by the recipient.', { triggers: [{ on: 'rebound', do: 'power', power: 'random' }] }),
  p('receipts', 'I Kept The Receipts', 'rare', ['grip', 'thunder'], 'Every attack you block pays a bonus, multiplied by your multiplier.', 'All of them. In a folder. By date.', { triggers: [{ on: 'block', do: 'score', amount: 900 }] }),
  // The Management
  p('skimming', 'Merch Markup', 'common', ['greed'], '20% more swag.', 'Rounding, but in your favour.', { run: { swag: 1.2 }, max: 2 }),
  p('fence', 'A Guy Called Discount', 'uncommon', ['greed'], 'Shops are 25% cheaper.', 'His real name is Discount.', { run: { shop: .75 } }),
  p('loan_shark', 'Shark Of A Manager', 'uncommon', ['greed'], 'Earn 10% interest on your swag after every song (up to 40).', 'He is an actual shark. It is very awkward.', { run: { interest: .1 }, pack: 'accountants' }),
  p('insider', 'Friend At The Label', 'uncommon', ['greed'], 'One more perk to choose from every time.', 'Works there. Hates it there.', { run: { choices: 1 } }),
  p('loaded_dice', 'Loaded Dice', 'uncommon', ['greed'], 'Two more rerolls per act, and gambles go your way more often.', 'Six. Six. Six. Six. Weird.', { run: { rerolls: 2, luck: .15 } }),
  p('bootlegger', 'Bootlegger', 'rare', ['greed', 'thunder'], 'Contracts pay 60% more swag.', 'Recorded live, in his coat.', { run: { contractPay: 1.6 }, pack: 'accountants' }),
  p('merch_table', 'Merch Table', 'common', ['greed', 'grip'], 'Earn 1 swag for every 10 notes in your best streak.', 'Shirts come in L and regret.', { run: { swagPerStreak: .1 } }),
  p('blood_pick', 'Solid Gold Plectrum', 'legendary', ['greed', 'steady'], '50% more swag, and a full combo pays 80 on top.', 'Tasteful? No.', { run: { swag: 1.5, swagOnFC: 80 }, pack: 'accountants' }),
  // Cursed: huge upside, real cost. They stick until you find somebody who removes things for a living.
  p('glass_guitar', 'Glass Guitar', 'cursed', ['grip'], 'All score +50%. Misses hurt the rock meter 60% more.', 'Gorgeous. Do not breathe near it.', { mods: { scoreMult: 1.5, rockDrain: 1.6 } }),
  p('crossroads', 'Deal at the Crossroads', 'cursed', ['venom'], 'Maximum multiplier +2. You lose 25 Morale for good.', 'He drives a very ordinary hatchback.', { mods: { multCapAdd: 2 }, run: { coverMax: -25 } }),
  p('caffeine', 'Caffeine Problem', 'cursed', ['steady'], 'All score +35%, Perfect window +20%. The hit window is 18% tighter.', 'It is only a problem if you stop.', { mods: { scoreMult: 1.35, windowMult: .82, perfectWindow: 1.2 } }),
  p('cracked_crown', 'Cracked Crown', 'cursed', ['venom'], 'Going Rogue multiplies by two more. Phrases fill the meter 35% slower.', 'Heavy is the head. Wobbly is the hat.', { mods: { starMult: 2, starGain: .65 }, pack: 'cult' }),
  p('haunted_amp', 'Haunted Amp', 'cursed', ['pockets', 'thunder'], 'Powers turn up twice as often. Hits refill the rock meter 35% less.', 'It hums when it is unplugged. In harmony.', { mods: { lootOdds: 2, rockGain: .65 } }),
  p('blood_money', 'Corporate Gig', 'cursed', ['greed'], '60% more swag. Lose 35% more Morale.', 'They clapped between courses.', { run: { swag: 1.6, damage: 1.35 } }),
  // Rogue: what a perfect song buys. No price, no catch, and each of them changes what can go wrong.
  p('one_take', 'One Take', 'rogue', ['grip', 'hide'], 'The first 10 misses of every song never happened: streak and rock meter do not notice.', 'The other forty takes were rehearsals.', { mods: { forgive: 10 } }),
  p('wall_of_sound', 'Wall Of Noise', 'rogue', ['grip'], 'Maximum multiplier +3, and it climbs twice as fast.', 'It is load-bearing now.', { mods: { multCapAdd: 3, streakStep: .5 } }),
  p('born_rogue', 'Born Rogue', 'rogue', ['venom'], 'Every song starts with a full Rogue meter, and it burns half as fast.', 'The midwife asked for an encore.', { mods: { starStart: 1, starDrain: .5 } }),
  p('no_off_switch', 'No Off Switch', 'rogue', ['venom'], 'Going Rogue multiplies by two more. When you stop, you keep 35% of the meter.', 'We looked. There is not even a plug.', { mods: { starMult: 2 }, triggers: [{ on: 'starOff', do: 'star', amount: .35 }] }),
  p('endless_note', 'The Endless Note', 'rogue', ['bend'], 'Held notes pay triple. Finishing one refills some rock meter and adds 5% to the Rogue meter.', 'The neighbours have moved. The note has not.', { mods: { sustainScore: 3 }, triggers: [{ on: 'sustain', do: 'rock', amount: .15 }, { on: 'sustain', do: 'star', amount: .05 }] }),
  p('unlimited_rider', 'Unlimited Rider', 'rogue', ['pockets'], 'Three powers in four are not used up when you fire them, and all of them last 50% longer.', 'Page nine is only about the crisps.', { mods: { powerSave: .75, powerTime: 1.5 } }),
  p('full_crew', 'A Full Crew', 'rogue', ['pockets', 'thunder'], 'Start every song with three random powers. Powers turn up in the notes twice as often.', 'Eleven people. One of them is only for the kettle.', { mods: { startPowers: ['random', 'random', 'random'], lootOdds: 2 } }),
  p('atomic_clock', 'Atomic Clock', 'rogue', ['steady'], 'The Perfect window is twice as wide, and Perfect hits pay double.', 'Loses one second every ice age.', { mods: { perfectWindow: 2, perfectScore: 2 } }),
  p('beat_follows', 'Always On Time', 'rogue', ['steady', 'bend'], 'The hit window is 30% wider.', 'You are not late. The song is early.', { mods: { windowMult: 1.3 } }),
  p('pyro_budget', 'No Pyro Budget', 'rogue', ['thunder', 'venom'], 'Drop Fevers pay triple and last twice as long, and every drop fills the Rogue meter.', 'As in: nobody told us there was one.', { mods: { feverScore: 3, feverTime: 2 }, triggers: [{ on: 'drop', do: 'star', amount: 1 }] }),
  p('untouchable', 'Untouchable', 'rogue', ['hide'], 'Immune: songs cannot cost you Morale any more. Only a Headliner can end this tour.', 'Reviews pass straight through you.', { run: { damage: 0 } }),
  p('too_loud', 'Too Loud To Fail', 'rogue', ['hide', 'thunder'], 'Immune: mistakes cannot touch the rock meter. Nobody can boo you off.', 'They are booing. You will have to take our word for it.', { mods: { rockDrain: 0 } }),
  p('bodyguard', 'The Quiet One', 'rogue', ['hide', 'steady'], 'Immune: attacks from a rival do nothing to you.', 'Has never said a word. Has never needed to.', { mods: { sabotageProof: 1 } }),
  p('one_more_time', 'One More Time', 'rogue', ['hide', 'grip'], 'The first time a Headliner beats you does not count. You go again.', 'Best of three. We decided that just now.', { run: { bossLives: 1 } }),
  p('gone_platinum', 'Gone Platinum', 'rogue', ['greed'], 'Two and a half times the swag, and shops are half price.', 'It is spray paint, but so is everybody else\'s.', { run: { swag: 2.5, shop: .5 } }),
  p('everybody_owes', 'Everybody Owes You', 'rogue', ['greed', 'pockets'], 'One more card to choose from every time, three more rerolls per act, and gambles go your way.', 'You have it in writing. On a beer mat.', { run: { choices: 1, rerolls: 3, luck: .5 } }),
];
export const PERK = Object.fromEntries(PERKS.map(x => [x.id, x]));

/** How many members of each crew a set of owned perks [{id, n}] holds, and which bonuses that switches on. */
export function crewCount(owned) { const c = {}; for (const { id, n } of owned) for (const k of PERK[id]?.crews || []) c[k] = (c[k] || 0) + n; return c; }
export function crewView(owned) {
  const c = crewCount(owned);
  return Object.entries(CREWS).map(([id, d]) => { const n = c[id] || 0; return { id, name: d.name, icon: d.icon, wants: d.wants, count: n, next: n < 3 ? 3 : n < 5 ? 5 : null, bonuses: [3, 5].map(k => ({ at: k, on: n >= k, text: d[k].text })) }; }).filter(x => x.count).sort((a, b) => b.count - a.count);
}
/** Everything owned, as rule sources: perks with their stacks, then active crew bonuses. */
export function perkSources(owned) {
  const c = crewCount(owned), out = owned.filter(o => PERK[o.id]).map(o => ({ ...PERK[o.id], stacks: o.n }));
  for (const k in CREWS) for (const at of [3, 5]) if ((c[k] || 0) >= at) out.push({ id: `crew:${k}:${at}`, name: `${CREWS[k].name} (${at})`, text: CREWS[k][at].text, stacks: 1, ...CREWS[k][at] });
  return out;
}
export function runRules(sources) {
  const o = {}; for (const k in RUN_RULES) o[k] = RUN_RULES[k][0];
  for (const s of sources) for (let i = 0; i < (s?.stacks || 1); i++) for (const k in s?.run || {}) if (k in o) o[k] = RUN_RULES[k][1] === 'mul' ? o[k] * s.run[k] : o[k] + s.run[k];
  return o;
}
const RUN_TEXT = { coverMax: v => `+${v} Morale`, coverPerGig: v => `${v} Morale after every song`, swag: v => `+${Math.round((v - 1) * 100)}% swag` };
/** What a second (or third) copy makes of it: "+56% score from Perfect hits". */
export function copiesText(x, n) { const s = [{ ...x, stacks: n }], r = runRules(s); return [...describeRules(combineRules(s)), ...Object.keys(x.run || {}).filter(k => RUN_TEXT[k]).map(k => RUN_TEXT[k](+r[k].toFixed(2)))].join(', '); }
export const perkCard = (id, owned = []) => { const x = PERK[id]; if (!x) return null; const n = owned.find(o => o.id === id)?.n || 0, c = crewCount(owned); return { id, name: x.name, rarity: x.rarity, rarityName: RARITY[x.rarity].name, text: x.text, flavor: x.flavor, owned: n, max: x.max, upgrade: n > 0 && n < x.max ? { from: copiesText(x, n), to: copiesText(x, n + 1) } : null, crews: x.crews.map(k => ({ id: k, name: CREWS[k].name, icon: CREWS[k].icon, have: c[k] || 0, completes: [3, 5].find(t => (c[k] || 0) + 1 === t) || null, next: (c[k] || 0) < 3 ? 3 : (c[k] || 0) < 5 ? 5 : null, bonusText: CREWS[k][(c[k] || 0) + 1 >= 5 ? 5 : 3].text })) }; };
