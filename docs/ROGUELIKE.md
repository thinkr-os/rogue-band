# HEIST — the roguelike at the heart of ROGUE BAND

> Written before the theme changed. The player reads "Rogue Tour", "Morale" and "Hype" now, see `docs/THEME.md`. The dungeon itself is only on with `?dungeon`.

Heist is the flagship mode, the biggest button in the menu.
Read `docs/ARCHITECTURE.md` first. This document adds `src/dungeon/` and overrides anything about Heist written elsewhere.

`src/modes/heist/` already has a branching act map, 60 stat perks in 8 crews, 10 Heat levels, events, shops and meta upgrades. That is the skeleton, and it stays.
What it lacks: all decisions happen between songs, and most rewards are percentages. The pillars below fix that.

## Pillars
1. **Every song is a dungeon.** Sections become rooms with foes, doors, vaults and traps. You make decisions with your hands, mid-song, by playing notes.
2. **Your guitar is your build.** Five frets are five sockets. What you put on green matters because of how this song uses green.
3. **Permadeath with one life bar.** Cover carries through the whole run, inside songs too. At zero the song tears apart and the run is over. No restarts, no save scumming.
4. **Hard, and always your fault.** Every hit you take was telegraphed on the highway in time to stop it. Difficulty comes from pressure and choices, never from unreadable charts or bad luck alone.
5. **Runs do not repeat.** The player's own library supplies the dungeons, so tempo, structure and energy of a song decide its layout.
6. **Rhythm stays king.** Every system pays for playing well. Nothing may make it optimal to stop playing, and no effect may cover, move or delay a note in a way the player cannot read.

## In the song: the Raid
**Cover** (life, base 100) replaces the rock meter in a Heist. The session runs with noFail; the Raid owns death.

**Notes have jobs.** Ordinary notes are attacks: a hit damages the current target. **Threat notes** (red claws, tagged with the foe that threw them) are incoming attacks: hit them to parry, miss them and that foe's damage lands on Cover. An ordinary miss costs combo, not Cover. So accuracy matters most exactly where the player can see that it matters. Stray strums anger the room (Alarm).

**Last chance.** Once per song, the attack that should finish you leaves you with 1 Cover, and for eight seconds nothing else lands. Then everything does. No more than a third of your Cover can go within any eight seconds. Together they are the promise of pillar 4: between "I am in trouble" and "busted" there are always at least eight seconds of music. The event is `lastChance`; HUD and sound should make it the loudest moment of the song.

**Damage** = note base × lanes × accuracy (perfect crits) × combo multiplier × build effects. Villainy doubles it, as it doubles score.

**Foes** (security, stagehands, tribute acts, Hero fans, drones, dogs, lawyers…) have HP, traits and an **Intent** shown ahead of time: what they will do, and on which bar. Moves are built from readable chart rewrites and the existing sabotages: a volley of threat notes on the next two bars, a shield that only breaks on chords, a lane lock, a drain while you are not holding a sustain, calling backup at the drop. A foe that is still alive when its room ends **follows you into the next room**. Unfinished business stacks up; that is the main way runs die.

**Rooms** come from the chart's sections, split or merged to 8–32 beats on bar lines, typed by energy, density and seed:
| room | when | what |
|---|---|---|
| Corridor | verse, intro | ordinary foes |
| Ambush | dense or loud sections | elite foe, better drop |
| Vault | solos, runs | the lock is a marked phrase; hit enough of it to crack it open for loot |
| Trap | any | a hazard for the whole room (blackout, quake, dead lane…), announced on the door |
| Breather | breakdown, quiet | few foes; sustains patch Cover; may hold a Fence: three wares hang over three gems |
| Shrine | rare | a deal: a strong gift with a permanent price |
| Showdown | guards and bosses only | a round with whoever owns the song |
| Getaway | outro | outrun the Alarm: everything still following you attacks at once |

**Doors.** At most room boundaries the road forks. Two or three **door gems** arrive side by side, each with a sign over it (room type, danger, reward). *You choose by playing the gem of the door you want.* Play none and the most dangerous one opens. Behind the doors are different rooms, and different notes: the real-time charts hold five difficulties and a bass part for every second of every song, so a door can lead to the bassline, to a denser line for more loot, or to a sparse line full of threats. Doors never overlap a hard passage; leave a beat of air on both sides. The same trick (play the gem you want) runs every in-song choice: wares, shrine deals, mystery boxes.

**Alarm** (0–5) climbs with time, stray strums and unfinished foes, and falls when you clear a room clean. Each level is felt: more threats, faster intents, and at 3+ the charts themselves step up a difficulty in Ambush rooms (never against a boss: the player chose the difficulty).

**Loot in the song**: kills and vaults drop swag, powers and parts. Drops are visible and grabbed by hitting the marked run right after.

## On the guitar: the Build
Slots: **5 fret runes, pickup, whammy, strum bar, amp, strap**. Parts have a rarity and roll 1–2 properties from curated lists. Two copies fuse into a better one.

**Fret runes** (elements; every hit on that lane applies it):
Ember (burn over beats) · Volt (jumps to other foes) · Frost (stacks slow the foe's intents, then it freezes) · Rot (stacks weaken its attacks, grow by themselves) · Blood (heals a little on Perfects) · Gold (swag, and damage from swag held) · Echo (repeats the hit one beat later) · Void (executes foes under a threshold).
**Chords react.** Two runes hit together trigger a named reaction (Ember+Frost = Shatter, Volt+Frost = Superconduct, Rot+Ember = Plague Fire…). Author at least 16, and make the best ones change decisions, not just numbers. Triads and matching pairs count too.
**Pickup** rewrites how attacks work. **Whammy** decides what bending a sustain does (stokes burns, shields, charges a cannon…). **Strum bar** changes strums, rolls and HOPO chains. **Amp** is the active: a big effect charged by play and fired with the power button. **Strap** is defence and economy.
**Relics**: at least 45, and they must change the rules or how you play, not add 10%. Examples of the bar to clear: *notes you miss come back a bar later as threats worth triple; your Villainy never ends but drains Cover; open strums detonate every burn; the green lane plays itself, but green can never crit; doors show no signs and always pay double.* The 60 existing stat perks remain as the common filler tier.
**Classes**: each playable villain (ids from src/modes/catalog.js and src/render/characters) has a starting kit, a class mechanic with its own small gauge, and two starting variants to unlock. At least 5, with truly different play patterns (combo hoarder, sustain bender, glass cannon, summoner whose clones play the bass part, gambler…).

## Around the songs: the Run
The map is the same shape and has the same kinds of stops as the simple Heist (`run/map.js`, `run/stops.js`), so the neck maps draw it unchanged:
| stop | what is played | what it asks | what it pays |
|---|---|---|---|
| Riff Job (`gig`) | one clip, 70 s | beat the riff score | pick a card, swag |
| Smash And Grab (`medley`) | three clips in a row, 36 s each | one riff score for all three | a better card, more swag |
| High Security (`elite`) | one clip, 100 s | put the guard down | the good drawer |
| The Boss (`boss`) | a whole song | put the boss down, three nights at most | the stash, the next act |

Cover is still the only thing that ends a run. A missed riff score or a guard who is still standing costs the reward and half the money, and the map goes on. The acts are 5, 6 and 5 stops and a boss, an act of a quick job 3 and a boss. Every act has at least one of each kind of stop, and never the same special stop twice in a row. Clips are cut by the game itself (`PlayRequest.clips`, `src/game/clip.js`); `cutChart` cuts the very same ones for the scouting report.

**A riff score is a promise about the notes that are there.** `goalPercent` asks for what this person usually hits, with room for a third more misses in act 1 and next to none in act 3. A door that leads to a denser or sparser line changes how much there is to score, so the raid says `notesChanged` and `bendGoal` moves the score along, in the very object the screen reads.

**A boss owns the whole song.** Nine bosses run the acts, three to each (`raid/city.js`, the same people as `src/modes/heist/foes.js`), and six guards stand at High Security. They arrive in the second room and stay to the end. Every room is a round: whoever takes the bigger share off the other wins it and what lies in it. Ordinary people stand in front of a boss, so hits strike them first. A boss is never a follower: no anger, no extra Alarm. Each has one rule of their own and a kind of section they cannot stand. In a Riff Job nobody owns the song and there is no Showdown. The seven of the career wait in the encore.

**Relics are events.** A relic in every song made fourteen a run and none of them special. In a song a relic only ever waits behind a door that says so, at most one per song, or with a guard. Three to choose from lie in a boss's stash. A winning run ends with about seven.

**Foes are sized to the person** (`parOf`, `raidLaw` in `run/heat.js`). `par` is what this player usually hits on this difficulty: the average of the last twelve songs in any mode, with 78% assumed until there are enough. Somebody who misses a third as often meets foes that hit harder and last longer, more so in the later acts, where good players have built something. Playing better than your own average always pays in full. The offer screen says all this in one line.

**A boss is not a siege.** Whoever leaves a boss standing may come back: the boss keeps the wounds (at least 15% of the health each time, 80% at most), but hits 30% harder on every return, multiplied (`furyUp`), and gives you three nights in all (`NIGHTS`), walkouts included. Still standing after the third: the job is over. The offer screen says how many nights are left. Before there was an end to it, careful builds won Heat 20 by playing one boss up to a hundred times: blows are capped, so harder hits alone do not stop patience.

Add:
- **Scouting**: before picking a song the player sees its dungeon (room types along the waveform, foes, vaults, showdown), generated from the actual chart. Songs not analysed yet are "unscouted": pay more, reveal nothing. Song choice becomes route planning.
- **Heat 0–20**. Early levels add numbers sparingly; most add foe moves, room rules and boss phases. Each is one plain sentence. On top of that Heat makes all foes tougher and stronger: at Heat 20 they have 15%, 30% and 35% more health in the three acts and hit 90%, 160% and 160% harder, about 60% of that at Heat 10. The sentence on the Heat page is made of these numbers.
- **Grudges**: the boss or guard that ends a run keeps one of your parts, gains a trait and a line about you, and turns up in later runs wearing it. Beat them to get it back, improved. At most three grudges are alive.
- **Your ghost**: the last lost run can appear as an elite using its build and its recorded accuracy per section.
- **The Encore**: after the last boss, stop and bank the win, or keep going: endless, scaling, scored on a separate board.
- **Daily Heist**: one seed a day over the player's own library, one attempt, own board.
- **Meta**: unlocks widen the pool (classes, variants, parts, relics, foes) far more than they add power. Existing flat upgrades keep a low cap.
- Quitting or closing the tab mid-song counts as walking out of the job (a defined, survivable but painful price), so a crash is forgiven once per run.
- A run is 40–50 minutes in full length, 15–25 in quick length.

## Balance targets (measured by simulation, on real charts)
"Accuracy" is the player's normal percentage on the difficulty they chose. Policy = how well they choose doors, songs and parts.
| player | policy | Heat | wanted | measured, 25 Dec 2026 (95% interval, runs) |
|---|---|---|---|---|
| 85% | sensible | 0 | 3–8% | 3.9% (2.6–5.7, 643) |
| 92% | sensible | 0 | 15–25% | 21.5% (19–25, 772) |
| 92% | random | 0 | under a third of the sensible rate | 0.6% (0.2–1.7, 514) |
| 97% | strong | 0 | 45–60% | 58.6% (55–62, 900) |
| 97% | strong | 10 | 10–18% | 16.1% (14–18, 1548) |
| 99% | strong | 20 | 2–6% | 5.7% (4.6–7.0, 1547) |
Also: no single class, relic or reaction above 1.6× or below 0.6× the average win rate; the median lost run at 92% ends in act 2; a death is preceded by at least 8 s in which better play would have saved the run; at least 25% of the wins of the strong policy come from builds sharing no key relic.

All of this is simulated: bots with human timing errors play the real `Run`, `Raid` and `GameSession` on 64 charts (22 of real songs, 42 invented), on medium. No person has played a whole run yet. A won full run took 44 minutes (80% of them 37 to 51) and 13 stops, menus included; a lost one 26. A won quick run took 22 minutes. Quick runs have no targets: 92% sensible wins 26%, 97% strong 67%, at Heat 10 26%, and 99% at Heat 20 8%. The targets hold for medium only: on hard 92% sensible wins 36% and 97% strong 61%, on easy 28% and 69% (give or take 5 points), a little too kind.

**Measure it again** after every change to numbers, foes, relics or villains:
```
node src/dungeon/sim/cli.mjs                  the whole report in about a minute (some 400 runs: good for finding what is badly off)
node src/dungeon/sim/cli.mjs --seconds 500    enough runs for intervals like the ones above
```
Win rates at Heat 0 hang on `PRESSURE` in `run/heat.js`. `down` moves the 85% player, `up` the 97% player, `heat` Heat 20; the rules of Heat 1 to 10 decide Heat 10. The simulation runs on four threads at the most, one at a time on the whole machine, and refuses to be started from inside itself.

## Wiring: how the new Heist replaces the old one
`test/dungeonwire.test.mjs` does exactly this with the real `App` and plays, wins, gets busted, walks out and tries to restart.

`src/main.js` already has all of it, behind the address `?dungeon` (the constant `DUNGEON`). Going live is making that `true`:
```js
import { Run, wire } from './dungeon/index.js';
const heist = DUNGEON ? new Run({ profile, library }) : new modes.Heist({ profile, library });      // handed to new App({ …, heist })
app.modes = modes; app.game = game; if (DUNGEON) wire(app, heist, { auto: true });                  // before createUI and boot
```
There may only be one of them: both `Run` and `modes.Heist` register themselves as the profile's handler for `heist`, and the last one wins. The new one keeps its own file (`gv.heist.<profile id>`). A run of the simple Heist that is still open is closed politely, with 5 favours, the first time the new one starts. Songs switched off for Heists stay off: both read the same choice.

`src/app.js`: no change is needed. `wire` listens to three events the app already sends. `session` (sent by `#begin` after the highway has attached): a request with `raid` gets its `Raid`; it is put on `session.raid` and `app.raid`, and `session.update` drives it from then on, so nobody else may call `raid.update`. `state` → `menu` while a song runs is walking out. `loadFailed` costs nothing. Being busted arrives as the session's own `fail`. If these events are ever renamed or moved in front of `highway.attach`, the test above fails.

The UI: the screens (`ui/screens/heist*.js`), the HUD (`ui/hud/raid.js`), pause and results already speak the new API. The pause menu already hides Restart for a job (`request.context.noRestart`), and must keep doing so: restarting is walking out. The main menu's line "A run takes about 30 minutes" is wrong for a full job, see the lengths below.

**What the simple Heist has and this one does not:** playing it together (`setCrew`, `crewCast`, docs/CREW.md). The screens leave that out by themselves when the methods are missing. Whether the new Heist may replace the simple one before it has crews is a decision for the player.

**The highway must draw the raid before this goes live.** Without it an attack looks like any other note, and pillar 4 is broken. From `session.raid` and the tags on `session.notes` (complete list: header of `raid/index.js`): `tag.threat` (red, `heavy` clearly bigger), `tag.lock`, `tag.drop`, `tag.gem` with `door`, `ware` or `deal` (gone as soon as `note.passed`), chained frets (`state.lanes`) and the lit fret (`state.lit`). Changed notes are new objects, so notes are read from the session every frame and never kept.

## Contract
`src/dungeon/index.js` exports everything below. Pure logic: no DOM, runs in Node, deterministic from seed + inputs, frame-rate independent (act only in session events and on beat ticks from chart.tempo, never per frame). All state that survives a song is plain JSON.

```
buildDungeon({ chart, difficulty, seed, act, heat, node:'gig'|'elite'|'boss', hero? }) → Dungeon   // cheap: also used for scouting
Dungeon { rooms: Room[], total }    Room { id, i, t, end, type, foes:[foeId…], hazard?, wares?, lock?, difficulty, track, doors?: Door[] }   Door { lane, t, to: Room (alternative content for the next span), sign:{type, danger 1..3, reward, notes:'denser'|'sparser'|'bass'|'same'} }
new Raid({ session, dungeon, run }) → raid        // attaches to a GameSession, rewrites its notes through session.replaceNotes, call once per frame: raid.update(songTime)
raid.state { cover, coverMax, guard, alarm, lastChance:{ready, left}, combo, room:{type,i,n,progress,name}, next:{doors|null, inBeats}, target, foes:[{uid,id,name,hp,max,shield,intent:{kind,text,inBeats,dmg}|null,status:{burn,frost,rot,…},elite,boss,phase}], amp:{id,charge 0..1,ready}, gauge:{name,value,max}, swag, drops:[…], log:[last few lines] }
raid.on(type) / events in session bus style {type, t, …}: roomEnter doors doorChosen foeSpawn foeIntent foeAttack foeHurt foeStatus foeDown foeFollows threatParried threatLanded reaction crit guard heal drop vaultOpen vaultLost shrine ware alarm ampFired relic phase lastChance busted cleared
raid.finish() → RaidResult { cleared, busted, coverLeft, kills, drops, swag, clean:[rooms], damageDealt, damageTaken:[{by, amount, t}], ghost }
```
Runtime notes carry `note.tag`: `{ threat: foeUid }`, `{ door: k }`, `{ ware: k }`, `{ lock: true }`, `{ drop: id }`; and `note.runes`: the element per lane is read from `raid.build.runes[lane]`. The highway draws from these; it never decides anything.

**Effect hooks**: runes, reactions, parts, relics, classes, foes and heat rules are all the same thing: `{ id, name, text, …data, hooks: { [hookName]: (api, ctx, self) => void } }`, run in a fixed documented order.
Hooks: `raidStart roomEnter roomClear beat bar hit perfect miss overstrum parry threatLanded sustainTick sustainEnd rollTick whammy starOn starOff power ampFire reaction crit kill foeSpawn intent coverLost heal door drop raidEnd`, plus modifiers that return a changed number: `modDamage modThreat modHeal modSwag modAlarm modCombo`.
`api`: `damage(target, n, {element, source}) · splash(n, …) · status(target, id, stacks) · heal(n) · guard(n) · swag(n) · star(x) · bank(powerId) · charge(x) · alarm(x) · combo(n) · rewrite(fromBeat, toBeat, (notes, r) => notes) · tune(partialTuning, untilBeat) · sabotageSelf(id) · after(beats, fn) · emit(type, e) · rand() · foes · target · state · build · t · beat`.
`self` is that effect's own mutable per-raid memory. A loop guard caps chained triggers (depth 6) so builds can go infinite-looking without hanging the song.

Text for every item, foe and rule: one or two plain sentences that say exactly what happens, with a line of villain humour kept separate (`flavor`).

## Ownership inside src/dungeon/
`raid/` rooms, doors, foes, threats, statuses, bosses, the Raid class and the hook runner · `armoury/` runes, reactions, parts, relics, amps, classes, drops · `run/` run structure on top of `src/modes/heist`, scouting, heat, grudges, ghost, encore, daily, meta, saves · `sim/` people made of numbers, policies, the balance report (a tool: not part of the game and not re-exported) · `index.js` re-exports the rest.
