/**
 * Mystery events. Pure data: a choice may have a `cost` or a `need`, and one or more outcomes with weights `p`.
 * An outcome marked `good` becomes likelier with luck (Loaded Dice). Every event has at least one choice that is always available.
 *
 * fx: swag, cover (negative hurts, never below 1), coverMax, rerolls, favours (paid out at the end of the run),
 *     perk (a rarity, or an id with a colon prefix ':glass_guitar'), pick (choose 1 of 3 of that rarity or better), lose ('random' | 'cursed'),
 *     contract (extra Contract on the next song, paying `pay` times), boon ({name, text, mods?, triggers?, songs}: rules for the next songs),
 *     boss (change to this act's Hero, negative = worse at guitar), reveal (show every mystery node on the map)
 */
export const EVENTS = [
  { id: 'crossroads', name: 'The Crossroads', acts: [1, 2, 3], art: 'road',
    text: 'Midnight. Two roads. A man in a good suit leans on a hatchback. "I hear you want to play better," he says. "Do you have a loyalty card?"',
    choices: [
      { text: 'Sign it', hint: 'Get the Deal at the Crossroads: +2 maximum multiplier, 25 less Morale for good', need: { noPerk: 'crossroads' }, outcomes: [{ p: 1, text: 'You sign. The pen is warm. He stamps your card: nine more souls and you get a coffee.', fx: { perk: ':crossroads' } }] },
      { text: 'Haggle', hint: 'Half the time he pays you to go away', outcomes: [{ p: .5, good: true, text: 'You haggle for two hours. He gives you his watch and asks you to stop talking.', fx: { swag: 90 } }, { p: .5, text: '"It is a fixed price business," he says, and something bites you on the ankle.', fx: { cover: -12 } }] },
      { text: 'Ask for directions', hint: 'He does know the area', outcomes: [{ p: 1, text: 'He draws you a very good map. Nobody ever asks.', fx: { reveal: true, cover: 5 } }] },
    ] },
  { id: 'lost_roadie', name: 'The Other Guy\'s Roadie', acts: [1, 2], art: 'van',
    text: 'A roadie in a spotless white polo is lost, carrying the Headliner\'s spare strings. "Excuse me, sir, is this the nice stage?"',
    choices: [
      { text: '"Yes. Leave those with me."', hint: 'The Headliner plays worse this act', outcomes: [{ p: 1, text: 'He thanks you. He means it. You feel nothing, which is the point of you.', fx: { boss: -.06 } }] },
      { text: 'Hire him', cost: { swag: 40 }, hint: 'A common perk or better', outcomes: [{ p: 1, text: 'Turns out nobody ever told him he was doing a good job. He would now die for you.', fx: { perk: 'uncommon' } }] },
      { text: 'Send him to Belgium', hint: 'Free, funny', outcomes: [{ p: 1, text: 'He packs for the weather. You keep the van.', fx: { swag: 35 } }] },
    ] },
  { id: 'open_mic', name: 'Open Mic Night', acts: [1, 2, 3], art: 'mic',
    text: 'A pub. A man is eleven minutes into a song about his kayak. The sign-up sheet has one empty line.',
    choices: [
      { text: 'Take the stage', hint: 'Usually good. They are easily impressed after the kayak', outcomes: [{ p: .7, good: true, text: 'You play one chord. A woman weeps with relief. They pass a hat around and forget to ask for it back.', fx: { swag: 70 } }, { p: .3, text: 'The kayak man heckles you. He is good at it. You leave by the window.', fx: { cover: -10 } }] },
      { text: 'Learn the kayak song', hint: 'Your next 2 songs pay more for held notes', outcomes: [{ p: 1, text: 'It is in 7/8. It is actually brilliant. You will never tell anyone.', fx: { boon: { name: 'The Kayak Song', text: 'Held notes pay double', mods: { sustainScore: 2 }, songs: 2 } } }] },
      { text: 'Pull the fire alarm', hint: 'Recover some Morale', outcomes: [{ p: 1, text: 'In the confusion you are just another concerned citizen.', fx: { cover: 14 } }] },
    ] },
  { id: 'pawn', name: 'Pawn Shop of Broken Dreams', acts: [1, 2, 3], art: 'pawn',
    text: 'Every guitar on the wall belonged to somebody who was going to make it. The owner looks you up and down. "Buying or giving up?"',
    choices: [
      { text: 'Pawn something you love', need: { perks: 1 }, hint: 'Lose a random perk, get 130 swag', outcomes: [{ p: 1, text: 'He pays well. He always pays well. That is how you know.', fx: { lose: 'random', swag: 130 } }] },
      { text: 'Buy the box marked DO NOT', cost: { swag: 60 }, hint: 'A rare perk, or a cursed one', outcomes: [{ p: .6, good: true, text: 'It hums. It is a good hum.', fx: { perk: 'rare' } }, { p: .4, text: 'It hums. It knows your middle name.', fx: { perk: 'cursed' } }] },
      { text: 'Just browsing', hint: 'Nothing happens', outcomes: [{ p: 1, text: 'You play the same riff on every guitar in the shop. Somebody pays you to go outside.', fx: { swag: 15 } }] },
    ] },
  { id: 'interview', name: 'Friendly Local Radio', acts: [1, 2], art: 'radio',
    text: 'Breakfast radio wants an interview. The host has a sound effect for "wacky" and his finger is on it.',
    choices: [
      { text: 'Be charming', hint: 'Recover Morale', outcomes: [{ p: 1, text: 'You mention a dog. You do not have a dog. The city would like to hear more about the dog.', fx: { cover: 18 } }] },
      { text: 'Tell the truth', hint: 'Swag now, Contract on your next song', outcomes: [{ p: 1, text: 'You announce that your next show will be your best one yet. Ticket sales triple. So do expectations.', fx: { swag: 80, contract: 1, pay: 1.5 } }] },
      { text: 'Pocket the wacky button', hint: 'A common perk', outcomes: [{ p: 1, text: 'Breakfast is saved. You press it whenever a solo goes on too long.', fx: { perk: 'common' } }] },
    ] },
  { id: 'sponsor', name: 'A Brand Reaches Out', acts: [2, 3], art: 'phone',
    text: '"We love your energy," says the yoghurt company. "Could the screaming be more probiotic?"',
    choices: [
      { text: 'Take the money', hint: '150 swag. You will wear the hat: 15 less Morale for good', outcomes: [{ p: 1, text: 'The hat is shaped like a spoon. There are photographs.', fx: { swag: 150, coverMax: -15 } }] },
      { text: 'Write them a jingle', hint: 'Two in three it works: a rare perk', outcomes: [{ p: .67, good: true, text: 'It is four minutes long and mostly feedback. Sales double. They send a hamper.', fx: { perk: 'rare' } }, { p: .33, text: 'They paid you in samples. You ate them all, including the one marked Not For Eating.', fx: { cover: -18 } }] },
      { text: 'Hang up', hint: 'A bit of dignity', outcomes: [{ p: 1, text: 'You keep your artistic integrity. It is worth, checking the market, eight Morale.', fx: { cover: 8 } }] },
    ] },
  { id: 'twin', name: 'Your Stunt Double', acts: [2, 3], art: 'mirror',
    text: 'There is somebody backstage who looks exactly like you, but worse. "Big fan," he says, in your voice, but worse.',
    choices: [
      { text: 'Send him to the meet and greet', hint: 'Recover lots of Morale, lose some swag', cost: { swag: 50 }, outcomes: [{ p: 1, text: 'He signs four hundred posters and hugs a councillor, living the dream. You sleep for eleven hours.', fx: { cover: 40 } }] },
      { text: 'Duel him', hint: 'Even odds: legendary perk, or a beating by yourself', outcomes: [{ p: .5, good: true, text: 'He goes for your weak spot. You do the same. It is the same spot. You were quicker.', fx: { perk: 'legendary' } }, { p: .5, text: 'You have never lost to yourself before. It is all you will talk about for weeks.', fx: { cover: -22 } }] },
      { text: 'Teach him the riff', hint: 'Your next 3 songs forgive 2 extra misses', outcomes: [{ p: 1, text: 'He covers for you whenever you slip. Finally, somebody who listens.', fx: { boon: { name: 'Stunt Double', text: 'Two extra misses forgiven', mods: { forgive: 2 }, songs: 3 } } }] },
    ] },
  { id: 'vault', name: 'The Wrong Venue', acts: [2, 3], art: 'door',
    text: 'You load in, set up the drums and soundcheck. Then somebody asks for two hundred grams of Cheddar. It is a very good cheese shop.',
    choices: [
      { text: 'Play the cheese shop', hint: '55 swag, guaranteed', outcomes: [{ p: 1, text: 'Three songs, nine people, one encore. They pay in Gruyere. You sell the Edam.', fx: { swag: 55 } }] },
      { text: 'Find the real venue', hint: 'Two in five: 220 swag. Otherwise it hurts', outcomes: [{ p: .4, good: true, text: 'Right next door, and sold out. You also smell incredible.', fx: { swag: 220 } }, { p: .6, text: 'You follow the map. Dave drew the map. You load in to a swimming pool, from the top.', fx: { cover: -16 } }] },
      { text: 'Eat until dawn', hint: 'Recover Morale', outcomes: [{ p: 1, text: 'You wake at noon under a wheel of Brie, at peace.', fx: { cover: 20 } }] },
    ] },
  { id: 'fan', name: 'Your Biggest Fan', acts: [1, 2, 3], art: 'fan',
    text: 'She is nine. She has made a cape. "My mum says you are a bad influence," she says. "Can you sign it?"',
    choices: [
      { text: 'Sign it "Be worse"', hint: 'Recover Morale', outcomes: [{ p: 1, text: 'Her mum is furious. Her mum also wants one.', fx: { cover: 15 } }] },
      { text: 'Hire her as your publicist', cost: { swag: 25 }, hint: 'The Headliner plays worse this act', outcomes: [{ p: 1, text: 'She asks the Headliner one simple question about why he needs everyone to like him. He has not slept since.', fx: { boss: -.07 } }] },
      { text: 'Trade her for the cape', hint: 'A common or uncommon perk', outcomes: [{ p: 1, text: 'She drives a hard bargain. The cape is 80% glitter and it is yours.', fx: { perk: 'uncommon', swag: -20 } }] },
    ] },
  { id: 'cop', name: 'Officer Haddock', acts: [1, 2, 3], art: 'badge',
    text: '"Is this your fog machine?" says Officer Haddock. It is. He knows it is. It has your face on it.',
    choices: [
      { text: 'Put him on the guest list', cost: { swag: 45 }, hint: 'Recover 25 Morale', outcomes: [{ p: 1, text: 'Plus one. He brings his mum. They stay for both encores and salute the fog machine.', fx: { cover: 25 } }] },
      { text: 'Let him have a go', hint: 'Better than even odds. He has always wanted to', outcomes: [{ p: .6, good: true, text: 'He plays it like a man reborn. A crowd gathers. The crowd tips.', fx: { swag: 50 } }, { p: .4, text: 'He finds the setting marked DO NOT. Nobody finds the van until morning.', fx: { cover: -14 } }] },
      { text: '"It belongs to him."', hint: 'Blame the Headliner, who plays worse, your next song has a Contract', outcomes: [{ p: 1, text: 'The Headliner spends six hours explaining fog. The council takes a closer interest in tonight.', fx: { boss: -.05, contract: 1, pay: 1.3 } }] },
    ] },
  { id: 'exorcist', name: 'The Exorcist (Also Does Boilers)', acts: [1, 2, 3], art: 'cross',
    text: 'A woman with a toolbox sniffs at your case. "You have got something in there," she says. "Could be a demon. Could be limescale."',
    choices: [
      { text: 'Have it removed', cost: { swag: 30 }, need: { cursed: true }, hint: 'Remove a cursed perk', outcomes: [{ p: 1, text: 'There is screaming. "That was the limescale," she says. "The demon was fine about it."', fx: { lose: 'cursed', cover: 8 } }] },
      { text: 'Ask for more demon', hint: 'Get a cursed perk and 60 swag', outcomes: [{ p: 1, text: '"Never had that one before." She gives you a discount, a leaflet and a demon.', fx: { perk: 'cursed', swag: 60 } }] },
      { text: 'Have the boiler looked at', hint: 'Recover a little Morale', outcomes: [{ p: 1, text: 'You have never been so warm. You nearly write a love song.', fx: { cover: 12 } }] },
    ] },
  { id: 'jam', name: 'Something In The Basement', acts: [2, 3], art: 'stairs',
    text: 'Below the venue somebody is playing along with you, half a beat early. The basement has been bricked up since 1974.',
    choices: [
      { text: 'Jam with it', hint: 'Choose 1 of 3 rare perks, lose 12 Morale', outcomes: [{ p: 1, text: 'It is the best session of your life, and the last one of his.', fx: { pick: 'rare', cover: -12 } }] },
      { text: 'Turn your amp up', hint: 'Your next 2 songs: more score, thinner skin', outcomes: [{ p: 1, text: 'It turns up too. You reach an understanding, at 120 decibels.', fx: { boon: { name: 'Basement Tape', text: 'All score +35%, misses hurt 25% more', mods: { scoreMult: 1.35, rockDrain: 1.25 }, songs: 2 } } }] },
      { text: 'Bill it for rent', hint: 'It pays', outcomes: [{ p: 1, text: 'In the morning there are 60 old coins on the stairs, stacked neatly, freezing cold.', fx: { swag: 60 } }] },
    ] },
  { id: 'union', name: 'The Roadies Want A Word', acts: [2, 3], art: 'sign',
    text: 'Your roadies have unionised. They have a banner, a kazoo and one very reasonable list of demands.',
    choices: [
      { text: 'Agree to everything', cost: { swag: 70 }, hint: 'Choose 1 of 3 uncommon perks, recover 15 Morale', outcomes: [{ p: 1, text: 'Dental. They wanted dental. You feel awful, then proud, then awful about that.', fx: { pick: 'uncommon', cover: 15 } }] },
      { text: 'Give a rousing speech', hint: 'Even odds', outcomes: [{ p: .5, good: true, text: 'You make up a word. They chant it. They carry you to the van.', fx: { cover: 20, rerolls: 2 } }, { p: .5, text: 'Somebody asks a follow-up question.', fx: { cover: -10, swag: -20 } }] },
      { text: 'Join the union', hint: 'Extra favours at the end of this tour', outcomes: [{ p: 1, text: 'You are now on strike against yourself. Solidarity.', fx: { favours: 4 } }] },
    ] },
  { id: 'critic', name: 'The Critic', acts: [1, 2, 3], art: 'quill',
    text: 'He gave your last show one star and the ice cream stand four. He is at the bar, alone, writing something down.',
    choices: [
      { text: 'Buy him a drink', cost: { swag: 20 }, hint: 'Recover Morale, and a reroll', outcomes: [{ p: 1, text: '"Two stars," he says, moved. He has not been bought a drink since 1998.', fx: { cover: 16, rerolls: 1 } }] },
      { text: 'Read what he wrote', hint: 'Your next song has a Contract that pays double', outcomes: [{ p: 1, text: '"Plays as if somebody is timing them." Fine. Tonight somebody is.', fx: { contract: 1, pay: 2 } }] },
      { text: 'Play a set for the ice cream stand', hint: '45 swag', outcomes: [{ p: 1, text: 'Four stars. He was right.', fx: { swag: 45 } }] },
    ] },
  { id: 'time_share', name: 'A Short Presentation', acts: [1, 2], art: 'chart',
    text: '"It is only ninety minutes and there is a free toaster," says a man blocking the exit. His smile has too many teeth and a laser pointer.',
    choices: [
      { text: 'Sit through it', hint: 'Choose a perk, lose some Morale', outcomes: [{ p: 1, text: 'Four hours. You own one ninth of a lake. The toaster is excellent.', fx: { pick: 'common', cover: -8 } }] },
      { text: 'Give a better presentation', hint: 'Two in three: 100 swag', outcomes: [{ p: .66, good: true, text: 'You sell him the lake.', fx: { swag: 100 } }, { p: .34, text: 'He has rebuttals. He has slides of rebuttals.', fx: { swag: -30 } }] },
      { text: 'Announce your farewell tour', hint: 'Recover Morale', outcomes: [{ p: 1, text: 'There is a cake, a speech and a raffle. You win the raffle. You are back by Thursday.', fx: { cover: 14 } }] },
    ] },
  { id: 'storm', name: 'Power Cut', acts: [2, 3], art: 'bulb',
    text: 'The whole district goes dark. In the silence you can hear forty thousand people about to get bored.',
    choices: [
      { text: 'Plug into the hospital', hint: 'Your next song starts with a full Rogue meter. Lose 10 Morale', outcomes: [{ p: 1, text: 'It is the vet, not the hospital, and only the fish tank. Still. The fish saw everything.', fx: { cover: -10, boon: { name: 'Borrowed Power', text: 'Start with a full Rogue meter', mods: { starStart: 1 }, songs: 1 } } }] },
      { text: 'Sell torches', hint: '75 swag', outcomes: [{ p: 1, text: 'One pound each, two for the ones that work. Somebody leaves a lovely review.', fx: { swag: 75 } }] },
      { text: 'Tell ghost stories', hint: 'Recover Morale', outcomes: [{ p: 1, text: 'Forty thousand phone torches come on at once. You swear you had something in your eye.', fx: { cover: 22 } }] },
    ] },
  { id: 'cat', name: 'A Cat On The Amp', acts: [1, 2, 3], art: 'cat',
    text: 'A cat has gone to sleep on your amp. The amp is worth more than your house. The cat knows this.',
    choices: [
      { text: 'Play around the cat', hint: 'Your next song has a gentler rock meter and a wider hit window', outcomes: [{ p: 1, text: 'You play softly, like someone with a heart. It must never get out.', fx: { boon: { name: 'Cat On The Amp', text: 'Misses hurt half as much, hit window 10% wider', mods: { rockDrain: .5, windowMult: 1.1 }, songs: 2 } } }] },
      { text: 'Adopt the cat', cost: { swag: 35 }, hint: 'An uncommon perk', outcomes: [{ p: 1, text: 'You name it Feedback. It is management now.', fx: { perk: 'uncommon' } }] },
      { text: 'Move the cat', hint: 'Do not', outcomes: [{ p: .85, text: 'You will be fine. You will need gloves for a while.', fx: { cover: -15 } }, { p: .15, good: true, text: 'It lets you. Under it: a winning lottery ticket. The cat looks you in the eye.', fx: { swag: 200 } }] },
    ] },
  { id: 'mole', name: 'The Mole', acts: [2, 3], art: 'mole',
    text: 'One of your crew is leaking the setlist to the Headliner. It is obviously Dave. Dave is writing it down, in the Headliner\'s own T-shirt.',
    choices: [
      { text: 'Feed Dave lies', hint: 'The Headliner plays much worse this act', outcomes: [{ p: 1, text: 'You tell Dave you are terrified of ukuleles. On the night, the Headliner brings nine.', fx: { boss: -.1, cover: -6 } }] },
      { text: 'Buy Dave lunch', cost: { swag: 55 }, hint: 'See the whole map, and a perk', outcomes: [{ p: 1, text: 'It was a good lunch. Dave tells you everything, including some things about Dave.', fx: { reveal: true, perk: 'uncommon' } }] },
      { text: 'Promote Dave', hint: 'Morale', outcomes: [{ p: 1, text: 'He is so moved that he forgets who he works for. So do they.', fx: { cover: 16 } }] },
    ] },
];
export const EVENT = Object.fromEntries(EVENTS.map(e => [e.id, e]));
