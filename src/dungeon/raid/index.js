/**
 * THE IN-SONG DUNGEON. Rules and balance: docs/ROGUELIKE.md. Hooks and their ctx: hooks.js. The api effects get: api.js. Numbers: tuning.js.
 *
 *   const session = new GameSession({ chart, difficulty, seed, loot: 'off', assist: { noFail: true } });
 *   const raid = new Raid({ session, dungeon: buildDungeon({ chart, difficulty, seed, act, heat, node, hero }), run });
 *   every frame:  session.update(songTime); raid.update(songTime); draw(raid.state);
 *   at the end:   session.finish(); const result = raid.finish();
 *   raid.on(type | '*', fn), or raid.drainEvents() once a frame. Bots need helpRaidBot(rival, raid, { choose }) to pick doors.
 *
 * STATE raid.state { cover, coverMax, guard, alarm 0..5, alarmLevel, combo, mult, room { type, i, n, progress 0..1, name, text, hazard, reward, danger,
 *   notes, cleared, stepped, duel { name, theirs, yours, won } | null (who is ahead in this round, in % of a whole bar), lock { need, hit, total, open, lost } | null }, next { doors: options | null, inBeats }, choice { kind: 'door' | 'ware' |
 *   'deal', options, t, inBeats } | null, target: uid, foes: Foe[], amp { id, name, charge 0..1, ready } | null, gauge { name, value, max } | null, swag,
 *   drops [{ id, name, icon, rarity, kind, left, total }], lanes [5: null | { uid, keys }] (chained frets), lit: lane | -1 (limelight),
 *   bomb { name, dmg } | null, lastChance { ready: it has not been used, left: seconds in which nothing can land }, activeLanes (bits that play themselves), log [6 lines], busted, cleared, over }
 *   Foe { uid, id, name, title, kind, icon, color, text, counter, hp, max, shield, shieldMax, shieldBy, shieldText ('chords break it'), status { burn, frost, rot, shock, frozen, … },
 *   elite, boss, phase, phases, traits, anger, followed, late, badge, untouchable, intent { kind, name, text, dmg, inBeats, beat, until, lane } | null }
 *   Options carry k and lane. A door: sign { type, danger, reward, notes, … }. A ware: name, text, price, icon, rarity. A deal: name, gift, price, text. Read, never write.
 *
 * TAGS on runtime notes (note.tag). A changed note is a new object: look at session.notes, or at the session's own replace event.
 *   threat: uid, kind, dmg      a claw. kind: claws heavy lane hold roll lock steal echo copy denser rewire flash patch review spot quake rust …
 *     heavy  wants a Great      hold  hold to the end      roll: n  strum n times      lane  that fret      key  unlocks a chained fret
 *     steal  takes swag         bite  heals the foe        review  counted together, no single one costs anything      room  the room did it, no foe
 *   lock: true                  a vault note             drop: id   a note of the run a drop hangs on
 *   gem: true + door: k | ware: k | deal: k              a choice. No miss, no combo, no score. note.passed: it went by unplayed, take it off the board
 *
 * EVENTS { type, t, … }
 *   round i won theirs yours (a room with a boss in it is over) · notesChanged from to by (a door changed how much there is to play)
 *   roomEnter i id room name hazard reward danger notes stepped · roomClear i clean left · roomSwept i (nobody left standing)
 *   doors doors at · doorChosen k lane chosen room danger reward sign · ware ware bought · shrine deal name gift price
 *   foeSpawn uid id name hp elite boss late · foeFollows uid · foeIntent uid kind name text dmg inBeats beat until lane · foeActs uid kind name (it begins)
 *   foeAttack uid (a claw got you) · foeHurt uid n source element crit hp max shield dodged · foeStatus uid status n · foeHeal uid n by · foeShield uid shield by text
 *   shieldBroken uid · foeFizzle uid (its plan failed) · foeDown uid elite boss over · foeGone uid · phase uid phase of name line text · rally uid
 *   threatParried uid note acc kind heavy grazed · threatLanded uid note dmg guarded lost why spared (last chance: it did nothing) · review uid missed allow
 *   lastChance by uid seconds until: once a song, instead of busted. 1 Cover is left and nothing lands until then: make it the biggest moment of the song
 *   coverLost amount by uid cover lethal price · heal amount cover · guard · alarm level up name text · swag amount why swag · crit uid n lanes · reaction id …
 *   laneLock lane uid keys · laneFree lane · cuffed lanes · limelightNext lane beat · limelight lane · vaultOpen hit total perfect · vaultLost
 *   dropFalls id drop count at · drop drop grabbed · ampReady · ampFired id · relic (from relics) · log text · cleared cover kills clean · busted
 *
 * RESULT raid.finish() → { cleared, busted, walked, coverLeft, coverMax, alarm, kills [{ id, name, kind, … }], drops [the ones to keep: rune, part, relic],
 *   swag (this song), purse (all of it), clean [room ids], rooms [{ type, accuracy, perfect, … }], damageDealt, damageTaken [{ by, id, amount, t, price? }],
 *   deals [ids signed], spentDeals, boss { id, down } | null, killer | null, ghost { accuracy, perfect, dps, rooms, runes, difficulty, songId } }
 *   All of it is plain JSON. Carry coverLeft, coverMax, purse, deals and spentDeals over into the next `run`.
 */
export { Raid } from './raid.js';
export { buildDungeon, raidRules, sizing, ROOM_TYPES, REWARDS, LINES } from './rooms.js';
export { HOOKS, MOD_HOOKS, ORDER, HookRunner } from './hooks.js';
export { FOES, TRAITS, SIRENS, foeDef, defineFoe, allFoes } from './foes.js';
export { CITY, GUARDS, BOSS_IDS, HEROES as HERO_FOES } from './heroes.js';
export { MOVES, SHIELDS } from './moves.js';
export { HAZARDS } from './hazards.js';
export { DEALS, DEAL } from './deals.js';
export { STATUS as RAID_STATUS } from './statuses.js';
export { TUNE, ALARM, RULES_TEXT } from './tuning.js';
export { provide, providers, powerDrop, swagDrop, coverDrop, coolDrop } from './loot.js';
export { Grid } from './grid.js';
export { HANDS, handsFor } from './surgery.js';
export { helpRaidBot, POLICIES } from './bot.js';
