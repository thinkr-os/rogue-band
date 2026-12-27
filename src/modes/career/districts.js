/**
 * The Takeover: Goodwell, a city so wholesome that its graffiti says please. Seven districts, seven Heroes.
 * `gigs` are slots on the poster: `q` is where in the player's own library to look, 0 = their gentlest song, 1 = their nastiest.
 * `dressing` is what createVenue() takes: an id from DRESSINGS in src/render/venues plus this district's own hour, weather and wear.
 * `gate` = stars needed (of 25) before the encore opens. `edge` = how far above or below the player's own form the Hero plays,
 * set per Hero from simulated fights so that a first try wins about 92, 79, 73, 65, 62, 50 and 50 times in a hundred. `pay` = door money per gig.
 */
const slots = (lo, hi) => Array.from({ length: 5 }, (_, i) => +(lo + (hi - lo) * [0, .3, .15, .7, 1][i]).toFixed(3));
export const DISTRICTS = [
  {
    id: 'rustbucket', name: 'Rustbucket Row', venueName: 'The Slag Pit', venue: 'foundry', dressing: { id: 'foundry_pour', time: 21.5, weather: 'clear', damage: .25, banners: .1, pend: true, banner: 'RUSTBUCKET ROW' }, vibe: 'Clear night, 9:30 pm',
    blurb: 'A dead steelworks with live wiring. The fire inspector quit on the stairs.', q: slots(.02, .3), encoreQ: .28, bossQ: .3, gate: 6, edge: .06, pay: 200,
    gigNames: ['Doors At Nine', 'The Second Shift', 'Molten Support Act', 'Hard Hats Optional', 'Fire Exit Blocked'],
    hero: { id: 'wade', name: 'Wholesome Wade', title: 'The Nice Young Man', text: 'Acoustic guitar. Rolled sleeves. Thanks every single person by name.', taunt: '"Win or lose, you are all winners! Except, statistically, one of us."' },
    prize: 'Wade\'s sleeves. He never got to unroll them.', prizeItem: 'pose:sleeves',
    story: {
      intro: 'Goodwell. The graffiti says please and the pigeons have a publicist. Seven Headliners own the seven best stages in town, and there is not one decent riff between them. You have a guitar, a van and no bookings. Start where the streetlights are broken.',
      half: 'The welders have started turning up. Welders tip in cash and hug like a car crash.',
      encore: 'Nobody is leaving. Somebody has welded the doors shut, as a compliment.',
      boss: 'Wholesome Wade has heard there is some unpleasantness. He has brought muffins.',
      win: 'Wade shakes your hand and says it was an honour. It is the worst thing anybody has ever done to you. Rustbucket Row is yours.',
      lose: 'Wade dedicates his win to you. To YOU. He means it. Burn it all down.',
    },
  },
  {
    id: 'pallbearer', name: 'Pallbearer Hill', venueName: 'St Reverb\'s', venue: 'cathedral', dressing: { id: 'cathedral_vespers', time: 19.2, weather: 'fog', damage: .1, banners: .25, candles: 1, banner: 'ST REVERB\'S' }, vibe: 'Fog, last light',
    blurb: 'Eleven seconds of natural echo. Every mistake gets a second opinion.', q: slots(.1, .42), encoreQ: .4, bossQ: .42, gate: 8, edge: -.05, pay: 250,
    gigNames: ['Evensong, But Loud', 'The Bell Ringers\' Riot', 'Pews To The Wall', 'Organ Donors', 'Nine Lives Of The Choir'],
    hero: { id: 'grace', she: true, name: 'Grace Goodbar', title: 'Voice Of An Angel, Face Of A Yoghurt', text: 'Gospel pop. Eleven backing singers. One very binding endorsement deal.', taunt: '"I forgive you! In advance! For all of it!"' },
    prize: 'The keys to the bell tower, and the bats.', prizeItem: 'board:cathedral',
    story: {
      intro: 'St Reverb\'s only takes bookings for weddings, funerals and Grace Goodbar. You put yourself down as a funeral.',
      half: 'The vicar asked you to keep it down. Then he asked what tuning you were in.',
      encore: 'The bats have not left. The bats are nodding.',
      boss: 'Grace Goodbar arrives through the roof on a wire, in white, with a choir. You came in through the bins.',
      win: 'The last chord goes up, stays up and takes a window with it. Grace asks if you are hiring. The choir already swapped sides during the bridge.',
      lose: 'She forgave you on live television. There was a dove. You have to fix this.',
    },
  },
  {
    id: 'slacktide', name: 'Slack Tide Pier', venueName: 'The Drowned Bandstand', venue: 'coast', dressing: { id: 'coast_matinee', time: 20.1, weather: 'clear', damage: 0, banners: .4, banner: 'SLACK TIDE' }, vibe: 'Sunset, warm wind',
    blurb: 'Candyfloss, seagulls, sunset. It has had it too good for too long.', q: slots(.2, .55), encoreQ: .52, bossQ: .55, gate: 9, edge: -.075, pay: 310,
    gigNames: ['No Lifeguard On Duty', 'Seagull Hour', 'Haunted Waltzers', 'The Big Wheel Came Off', 'Undertow'],
    hero: { id: 'chip', name: 'Chip Sunderland', title: 'Lifeguard Of Rock', text: 'Surf licks, white teeth, a whistle. Has saved four hundred lives and mentions each one.', taunt: '"No running! No diving! No minor keys!"' },
    prize: 'The whistle. The gulls answer to it now.', prizeItem: 'gems:candy',
    story: {
      intro: 'The pier only books sunshine. Chip Sunderland signs the forms himself, with a little sun over the i. There is no i in his name.',
      half: 'The gulls have started handing out your flyers. You never asked. You are touched.',
      encore: 'The tide went out to give you more room.',
      boss: 'Chip has never lost on sand. You had them bring in concrete.',
      win: 'You blow his whistle. Four hundred people get out of the water and pick up lighters. Chip sits down in the surf and, for the first time in his life, frowns.',
      lose: 'He gave you mouth-to-mouth afterwards. You were not even unconscious.',
    },
  },
  {
    id: 'arcnine', name: 'Arc Furnace Nine', venueName: 'The Smelterdome', venue: 'foundry', dressing: { id: 'foundry_strike', time: 2, weather: 'storm', damage: .85, banners: .55, pend: false, banner: 'ARC NINE' }, vibe: 'Storm, 2 am',
    blurb: 'The furnace is back on. Officially, nobody knows why. Unofficially, tips.', q: slots(.32, .68), encoreQ: .66, bossQ: .68, gate: 10, edge: -.05, pay: 380,
    gigNames: ['Health And Safety Theatre', 'Crucible', 'Ladle Of The Damned', 'The Night Shift Never Left', 'Slag And Order'],
    hero: { id: 'dex', name: 'Dependable Dex', title: 'He Said He Would Be Here And Here He Is', text: 'Never late. Never flat. Plays every song exactly as rehearsed, which is a kind of violence.', taunt: '"I have allowed eleven minutes for this."' },
    prize: 'Dex\'s laminated schedule. You have already set fire to Tuesday.', prizeItem: 'board:foundry',
    story: {
      intro: 'Halfway through the city, and the Headliners have formed a committee. They sent Dependable Dex, because he was free, because he is always free, because he planned it.',
      half: 'Lightning hit the crane twice. Same bar both times. You are keeping that in.',
      encore: 'The night shift has not clocked off since Thursday. They would like one more.',
      boss: 'Dex starts on the dot. You start four minutes late, just to watch his eye twitch.',
      win: 'Dex drops a beat. One. He stares at his hands as if they had sworn at him. The furnace roars and the whole night shift roars back.',
      lose: 'He won with eleven seconds to spare, then used them to tidy your cables.',
    },
  },
  {
    id: 'widows', name: 'Widow\'s Point', venueName: 'The Wreckers\' Light', venue: 'coast', dressing: { id: 'coast_gale', time: 23.3, weather: 'storm', damage: .35, banners: .7, banner: 'WIDOW\'S POINT' }, vibe: 'Gale, 11 pm',
    blurb: 'A lighthouse, a cliff and weather that takes it personally.', q: slots(.45, .8), encoreQ: .78, bossQ: .8, gate: 11, edge: .035, pay: 460,
    gigNames: ['Small Craft Warning', 'All Hands Lost', 'Mutiny Rehearsal', 'The Lighthouse Is Off', 'Captain Goes Down First'],
    hero: { id: 'skip', name: 'Commodore Skip Halliday', title: 'Admiral Of Smooth', text: 'Yacht rock. Loafers, no socks. His solos have a wine pairing.', taunt: '"Easy does it, sport. Some of us have a regatta."' },
    prize: 'His yacht. It is on the rocks. So was he.', prizeItem: 'pose:shipwreck',
    story: {
      intro: 'The rich end of town. They dim the lighthouse so it will not wake the yachts. You are going to turn it back on, and point it at them.',
      half: 'A yacht has drifted in to listen. Nobody was sailing it.',
      encore: 'The storm asked for a request. You do not say no to a storm.',
      boss: 'The Commodore plays from the deck of the Second Mortgage. The anchor chain has been filed nearly through. Nearly.',
      win: 'Final chord, last link, goodnight. The Commodore sails off into the rocks, still smooth. Somebody on the cliff starts a slow clap, and it is the sea.',
      lose: 'He tipped you. He TIPPED you. In a currency you do not recognise.',
    },
  },
  {
    id: 'undercroft', name: 'The Undercroft', venueName: 'Our Lady Of Perpetual Feedback', venue: 'cathedral', dressing: { id: 'cathedral_blackmass', time: 0, weather: 'snow', damage: .9, banners: .85, candles: .7, banner: 'UNDERCROFT' }, vibe: 'Snow, midnight',
    blurb: 'Under the cathedral there is another cathedral. It was there first.', q: slots(.58, .92), encoreQ: .9, bossQ: .92, gate: 12, edge: -.02, pay: 550,
    gigNames: ['Bone Orchestra', 'Candles, Several Thousand', 'The Silent Order Breaks', 'Requiem For A Sound Check', 'Lower Than The Basement'],
    hero: { id: 'constance', she: true, name: 'Constance Virtue', title: 'The Last Clean Note', text: 'A prodigy. Practises nine hours a day and apologises to the metronome. Never played a wrong note. Never enjoyed a right one.', taunt: '"I have studied you. You drag on the choruses."' },
    prize: 'Her metronome. It ticks a little faster when you smile.', prizeItem: 'guitar:ribs',
    story: {
      intro: 'The Headliners have stopped laughing. They sent for Constance Virtue, who has not laughed since she was six. She has notes on you. They are correct.',
      half: 'The silent monks have started a mosh pit. It is very polite, and nobody has said a word.',
      encore: 'Eight thousand candles, and not one of them is facing the altar.',
      boss: 'Constance does not taunt you again. She simply tunes, perfectly, while looking at you.',
      win: 'She plays one wrong note, on purpose, at the very end, and it is the best note of the night. "Oh," she says. "That is what that is for." She leaves smiling. It is terrifying.',
      lose: 'She handed you a list of your mistakes. In order. With timestamps.',
    },
  },
  {
    id: 'halo', name: 'Halo Heights', venueName: 'The Pedestal', venue: 'coast', dressing: { id: 'coast_coronation', time: 5.6, weather: 'clear', damage: .1, banners: 1, banner: 'HALO HEIGHTS' }, vibe: 'First light',
    blurb: 'The highest stage in Goodwell. White marble, and a gift shop. For now.', q: slots(.7, 1), encoreQ: .97, bossQ: 1, gate: 13, edge: 0, pay: 660,
    gigNames: ['Trespassers Will Be Amplified', 'Statue Of Limitations', 'Gift Shop Of Horrors', 'The Marble Runs Red', 'No Refunds After Midnight'],
    hero: { id: 'max', name: 'Max Halcyon', title: 'The Headliner (He Trademarked It)', text: 'The jaw. The cape. The key to the city, worn as a necklace. Nobody has ever beaten him, because nobody has ever been rude enough to try.', taunt: '"Every headliner needs a support act, friend. That is how they know it is about me."' },
    prize: 'The city. All of it. Also the necklace.', prizeItem: 'guitar:moth',
    story: {
      intro: 'One district left. Max Halcyon lives at the top of it, in a house shaped like his own signature. From up here you can see every stage you have played. It is a lovely view. It needs a stage.',
      half: 'They are watching in all six districts. The welders, the monks, the gulls. Somebody has given the bats a flag.',
      encore: 'The sun is coming up and nobody has told it that it may.',
      boss: 'Max Halcyon steps out on to the marble. The crowd goes quiet out of habit. Then somebody at the back boos, and it is Wade.',
      win: 'The cape hits the floor first. Goodwell is yours: the lights, the noise, the pigeons. The graffiti still says please. Now it means it.',
      lose: 'He signed your guitar. In permanent marker. On the fretboard.',
    },
  },
];
export const DISTRICT = Object.fromEntries(DISTRICTS.map((d, i) => [d.id, Object.assign(d, { index: i })]));

export const EPILOGUE = 'The city is yours and there is nobody left to upset. Then a letter arrives, on nice paper, from the next city along. "We hear you are very loud," it says. "How is Friday?" You pack the van. (Replay any gig for a better show, raise the difficulty, or go on a Rogue Tour.)';

/** House rules: when a small library makes a song come round again, the poster at least changes the terms. Never harder to pass, only different. */
export const TWISTS = [
  { id: 'open_bar', name: 'Open Bar', text: 'Powers turn up three times as often', mods: { lootOdds: 3 } },
  { id: 'cult_night', name: 'Cult Night', text: 'Phrases fill the Rogue meter twice as fast', mods: { starGain: 2 } },
  { id: 'encore_crowd', name: 'Rowdy Crowd', text: 'Every 50 notes in a row pays a bonus', triggers: [{ on: 'streak', every: 50, do: 'score', amount: 600 }] },
  { id: 'watchmaker', name: 'Watchmakers\' Convention', text: 'Perfect hits pay 50% more', mods: { perfectScore: 1.5 } },
  { id: 'loaded', name: 'Come Heavy', text: 'Walk on with two random powers', mods: { startPowers: ['random', 'random'] } },
  { id: 'long_goodbye', name: 'The Long Goodbye', text: 'Held notes pay double', mods: { sustainScore: 2 } },
  { id: 'demolition', name: 'Condemned Building', text: 'Drop Fevers pay 50% more and last longer', mods: { feverScore: 1.5, feverTime: 1.4 } },
];
export const TWIST = Object.fromEntries(TWISTS.map(t => [t.id, t]));
