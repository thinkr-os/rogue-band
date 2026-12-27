# Characters and their skill trees

The player's own words: "The user needs to be able to create a character and save it, then able to pick from a list of characters similar to the mii system on wii when you join the band you join as the character you chose [...] moving some bonuses to a skill tree which has small impact on the game but allows the user to feel like they are leveling their character [...] make the tree randomized as well such that the small bonuses work up to sections in the tree with more important bonuses."

A character is a name, a body (one of the seven), the clothes on it, a level and a skill tree. Up to 24 of them live in the save.

## How it fits together
| what | where |
|---|---|
| The tree: tables, drawing it from a seed, points, levels. Pure | `src/modes/people/skills.js` |
| The list: make, change, copy, retire, play as, learn, and what of it reaches a song | `src/modes/people/roster.js` (`profile.roster`) |
| In the save | `v.roster = {n, active, list: [{id, name, base, wear: {<body>: clothes}, xp, seed, picks, draws, songs, made}]}` |
| Pages | `src/ui/people/` (`list`, `person`, `skills`, `names`), css in `src/ui/css/people.css`; the wardrobe opens for one of them with `params.char` |
| Who is who in the room | `char` on a place of `src/modes/room.js`; the row "Who" and the list "Who are you?" in `src/ui/band/join.js` |
| On stage | `look.cast[role] = {who, wear}` instead of an id: two characters may share a body (`render/characters/roster.js`) |

- `profile.people()` is called once by the game. A save that has been played and has no character gets one: name, body and clothes as they were, and a head start of at most level 10 for the songs so far.
- **The active character** is whoever owns the save plays as: the menu's stage, everything for one person, the first place of a band. `profile.look()` answers for them. Without any character everything is as it was before there were any.
- Clothes belong to the save, wearing them to a character. `v.wardrobe` is only what the seven have on when the machine plays them.
- `app.play()` sends every request through `roster.prepare()`: skills become one more perk (`skills:<id>`) and tuning per player, and everybody stands on stage as themselves. It keeps what the mode asked for in `bare`, so a restart starts from there. A Heist adds the skills itself, because some are about the run (`run`, see `RUN_RULES`).
- After a song `roster.award()` gives everybody who played their own experience. A new level is a line on the results page.

## The tree
- Four sections of three small steps, then two big ones next to each other. Any one node leads on to what it is connected to; one of the two big ones opens the next section. Nothing twice in a section, lines never cross, everything can be reached.
- A point per level, 30 levels, about 40 nodes: nobody gets all of it. The last section takes at least 13 points.
- Only the seed is saved. **Changing a table draws other trees for everybody**: raise `VERSION` and keep the old tables for old seeds.
- Taking points back is free. A new tree costs $500, and $500 more each time up to $3,000.
- Small means small. `node test/people-worth.mjs` prints what a tree is worth: typically 11% easier Perfects at the end, 32% for the luckiest tree played for nothing else. The hit window itself moves by 1 to 6%.
- **Fair**: skills are off in practice, lessons, duels, party games and wherever people play against each other (`fair()`).

## What moved
The tour's favours Mum's Sandwiches (`bail`), Tour Fund (`fund`), Local Contact (`friends`), Decent Kettle and Nasty Rumours only made a number bigger. They are big nodes now, and what was paid for them came back as favours (once, when the save is opened). What opens a door is still for sale in the Heist. `src/dungeon` keeps the whole list (`UPGRADES_ALL`).

The Heist nodes are stronger than the others, because they never touch the notes and a tree only holds about half of them. `node test/people-heist.mjs 5 200 [level]` plays made-up Heists at heat 5 with every other upgrade bought: 16% won without a character, 22% at level 10, 25% at 20, 29% at 30 (real hands also get the note skills, which that measure hardly sees). With the old favours it was 25% with one of each and 34% with all of them. `boss` is worth most by far: change it in small steps.

## Tests and pictures
- `node --test test/people.test.mjs test/people-screens.test.mjs`
- `node tools/build.mjs --entry=test/ui-people.js --out=test/out/ui-people.html`, then `node test/ui-people-shots.mjs 3440x1440 "skills?at=skills&heist=old"`
- `node test/people-live.mjs <built game> 3440x1440`: the real engine, two people in one body on one stage.
