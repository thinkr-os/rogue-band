# Playing together

The wish: singing, guitar and drums together, every mode making use of whoever is connected, and acts made for several people.

## The room
One list of the people who are here, for the whole game: `app.room` (`src/modes/room.js`).
- A person sits down once, with a strum, a drum hit, a sung note or a key, on any menu. They stay until they leave, also across modes and after a restart of the app (as "last time", asked with one press).
- A person: `{id, name, colour, part: 'guitar'|'bass'|'drums'|'vocals', difficulty, frets, noFail, input, device, here}`. `here` is false while their device is gone; nobody is thrown out for a flat battery.
- One person alone sees the game exactly as before: no extra page, no extra button press.
- It never opens a camera or microphone by itself. Those open only when somebody chooses drums or singing.

## What every mode does with the room
| mode | one | two to four |
|---|---|---|
| Quick play, career | as today | a band; everybody on their part. A song without a chart for somebody's part says so before it starts and offers another part |
| Heist | as today | a crew, see below |
| Battle | against a rival | two: against each other. Three or four: teams, or all against a rival band |
| Sing | songbook | harmonies, or two voices against each other |
| Training | the coach | one at a time, the others are asked whose turn it is |

## A Heist with a crew (the player reads "Rogue Tour")
- Everybody picks their own character; no character twice. A trick works for its owner's notes, a trick about Cover works for everybody at a reduced rate. Perks belong to the crew.
- One Cover, one purse, one map. Any controller moves on the map; choices that cost something ask for a second press from anybody else, or a short wait.
- The riff score is asked of the crew: every player's share counts against what is fair for their own difficulty, so the weakest player cannot sink a good night and the best cannot carry it alone.
- **Stops made for several people** (they only appear with a crew, and only with parts the people here can play):
  - **Everybody**: the usual clip, all parts at once.
  - **Spotlight**: one person, named on the map, alone on stage; the others may cheer (one press each per phrase, small bonus). Never the same person twice in a row.
  - **Pair Up**: two people whose parts answer each other; unison and harmony pay double.
  - **Pass It On**: a set of three clips, somebody else leads each one.
  - **High Security**: the crew sends one champion against the guard, or everybody against two guards.
  - **Boss**: the whole song, everybody, against the boss and as many henchmen as it takes. If somebody goes down, the others can bring them back (rules in `src/game/band`).
- Every act has at least one stop for everybody and one that is not, and over an act each person is featured about equally often.
- Songs: a stop offers only songs that have a chart for the parts it needs (`Songbook` keeps deciding which songs are allowed at all). If too few songs have drums or a voice, guitars play guitar and bass, and the page says how many songs would become available by taking them apart.
- People may join or leave between stops. The map stays; stops for people who left turn into stops for those who are here. The run goes on with one person.
- Alone, nothing changes: same seeds, same maps, same balance.

## Not decided by the player yet
Numbers (how much Cover per head, how much a cheer pays) are ours to balance by simulation and can change.
