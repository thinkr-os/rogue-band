# Theme: coming up as a band

The game was called Guitar Villain once. It is Rogue Band now, and the story is a band on its way up: from nobody, through pubs and theatres, to the top of the poster. Nobody steals, robs or gets arrested. What makes you Rogue is how you play: too loud, one song too long, and never the set you were booked for.

The tone has not changed. Plain, dry, short, a bit rude, British and East Coast Canadian. No em dashes. The joke is on the band, the promoter, the van or the sandwiches.

## Words

| Was | Is now | What it is |
| --- | --- | --- |
| Villainy, deploy | the Rogue meter, go Rogue | star power |
| Heist | Rogue Tour | the run through your own library |
| Takeover | The Come Up | the career |
| Cover | Morale | lose it all and the band splits up |
| Heat | Hype | the difficulty steps of a tour |
| Heroes, bosses | Headliners | whoever owns the stage at the end of an act |
| Guards, High Security | Rival Act | the short duel in between |
| Hideout | Day Off | rest |
| The Fence | The Swap Meet | the shop on tour |
| Riff Job, Smash And Grab | Riff Gig, Medley | one clip, three clips |
| Villains | Rogues | the seven people you can be. Names and looks stay |
| Black Market, Rap Sheet | Gear Shop, Track Record | menu pages |
| Tonight's Job, side jobs | Tonight's Gig, side gigs | daily things |
| Notoriety | fame | the level |
| Wanted posters | Tonight, On Tour | |
| Busted, Clean Away | The Band Split Up, Sold Out | the two ways a tour ends |

Swag (it is merch), favours, Contracts, perks and crews kept their names.

**Rogue cards** are the rarity above Legendary. Every note of a song on tour hit (stray strums do not matter; in a crew nobody may miss) and the whole table is Rogue, rerolls included. The last three songs also tilt every other table: from 80% of the notes upwards the rare cards turn up more, and from about 92% a Rogue one can. They are never sold and never come out of an event. The numbers are in `#draw` and `#form` in `src/modes/heist/heist.js`, the cards at the end of `perks.js`.

## The code keeps the old words

Ids are not renamed: `villainy`, `heist`, `cover`, `heat`, `takeover`, `heroes`, `villains`, perk ids such as `alibi`, the database name and `app: 'guitar-villain'` in a save file. Saves depend on them. Only text a player can read follows this page, so a new feature is `heist.something` in code and "on tour" on the screen.

`src/dungeon/` (only with `?dungeon`) has texts of its own that still use the old words. If it ever comes back, they have to follow.
