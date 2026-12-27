/**
 * View-models of src/modes (JSDoc only, no runtime). THIS FILE IS THE CONTRACT FOR THE UI. Everything returned by a view is plain JSON with
 * finished sentences in it: print it, never compute with ids. Call the view again after any action or after profile 'change'.
 *
 * WIRING  profile = createProfile() · career = new Career({profile, library}) · heist = new Heist({profile, library}) · practice = new Practice({profile, library})
 *         const x = extras({profile, library}) → { shop, closet, challenges, setlists, party, recommend } (same instances every call)
 * PLAYING every mode hands out a ready PlayRequest: app.play(career.request(gigId)). The app calls profile.recordResult(...) once and puts the
 *         returned Outcome in lastResults.rewards. Nothing else has to be reported back: context.kind routes it to career, heist, daily, party, setlist.
 *         A request may carry, besides the fields in app.js:
 *           tuning   numbers for `new GameSession({ ..., tuning })`: wider windows, softer meter and so on (Heist perks, house rules, handicaps)
 *           perks    the rules behind them. Right after creating a human player's session, before any other listener: attach(session, request, playerIndex).
 *                    It runs the perks that are more than a number and remembers where notes were missed, for the practice room. Call it for every song, perks or not.
 *           loadout  powers in hand at the start; perks can make that more than three
 *           rival    { id, name, skill, boss } for a Hero fight: Battle.create({ chart, players, boss: rival.boss, ... }) in src/game
 *           dressing { id, time:hour, weather, damage, banners, candles?, pend?, banner } for createVenue and the atmosphere
 *           context.noRestart  true in a Heist: no restart from the pause menu
 *         career.wishlist() and heist.wishlist() → songIds still guessed at that are about to matter: analyse those first in the background.
 *
 * profile: .v (the save) .ready (promise) .save() .flush() .look() .recordResult({request, meta, chart, results, failed, winner}) → Outcome
 *   .header() → Header · .statsView() → {title, rows:{label, value}[]}[] · .scores(songId, difficulty, mode?) → ScoreRow[≤5] · .best(songId, difficulty?) → ScoreRow|null
 *   .songView(songId, difficulty?) → {stars:{[difficulty]:number}, best:{[difficulty]:ScoreRow}, plays, lastPlayed, favourite, goals:GoalView[]}
 *   .historyView(n) · .toggleFavourite(id) → bool · .isFavourite(id) · .rename(name) · .setPref(key, value) for 'preferredVenue'|'lastVenue'
 *   .exportJSON() → string · .exportBlob() → Blob · .importJSON(text) → {ok, error?, summary?} · .undoImport() · .reset()
 *   .achievementsView() → {id, name, text, secret, done, at, have, need, progress 0..1, reward, icon}[]
 *   events: change · cash({delta, cash, why}) · levelUp({level, rank}) · unlock(UnlockView) · achievement({...}) · recovered({text}) · saveFailed({text})
 *
 * @typedef {Object} Header  @property {string} name @property {number} level @property {string} rank @property {number} into @property {number} need
 * @property {number} progress 0..1 to the next level @property {number} cash @property {string} cashText "$1,240" @property {string|null} nextUnlock "Level 6 unlocks: ..."
 *
 * @typedef {Object} ScoreRow @property {number} score @property {number} stars @property {number} percent 0..100 @property {boolean} fc @property {number} streak
 * @property {string[]} modifiers @property {string} difficulty @property {string} mode @property {number} at @property {string} [name] @property {string} when "2 days ago"
 *
 * @typedef {Object} SongCard  what a poster prints: @property {string} id @property {string} title @property {string} artist @property {string} length "3:42" or "~3:40" or "?:??"
 * @property {number} rating 0..10 @property {string} ratingText "Tricky" or "Tricky (guess)" @property {boolean} measured @property {string} tempo "Drive" @property {number} bpm @property {string|null} artUrl @property {boolean} missing
 *
 * @typedef {Object} Outcome  everything the results screen shows after a song
 * @property {string} headline @property {string} quip @property {boolean} failed
 * @property {{lines:{id:string,label:string,amount:number,text:string}[], total:number, text:string}} cash
 * @property {{lines:{label:string,amount:number}[], total:number, before:Header, after:Header, levelUps:{level:number,rank:string}[]}} xp
 * @property {{rank:number|null, isBest:boolean, first:boolean, previous:ScoreRow|null, gain:number, text:string}} highScore  (rank null: not on the board)
 * @property {UnlockView[]} unlocks @property {{id:string,name:string,text:string,reward:string}[]} achievements @property {{text:string,cash:number}[]} goals (song goals reached now)
 * @property {{kind:string, title:string, lines:string[], good:boolean, [key:string]:any}|null} mode  what it meant for the career / heist / daily / party / setlist
 * @property {{id:string,label:string,action:{type:'play'|'screen'|'replay'|'practice', request?:object, screen?:string, args?:any}}[]} next  suggested buttons, best first
 *
 * @typedef {Object} UnlockView @property {'item'|'district'|'heat'|'upgrade'|'feature'} kind @property {string} id @property {string} name @property {string} text
 *
 * career: .view() → {empty, text?, difficulty, difficulties, stars, starsMax, percent, taken, total, finished, districts:DistrictView[], current:districtId, next:GigView|null, epilogue?}
 *   .setDifficulty(d) · .request(gigId, {difficulty?, rider?:bool, track?}) → PlayRequest · .bribe(districtId) → {ok, text} · .swap(gigId) → {ok, text} (GigView.canSwap) · .district(id) → DistrictView
 *   .walkover(districtId) → {ok, text}: after five lost Hero fights he leaves town and the district is yours (hero.walkover says when)
 *   .story(districtId, beat) → string · .markSeen(districtId, beat) · .pendingStory() → {districtId, beat, title, text}|null · .restart()
 * @typedef {Object} DistrictView @property {string} id @property {number} index @property {string} name @property {string} venueName @property {{id:string, dressing:object}} venue
 * @property {'locked'|'open'|'taken'} state @property {string} [lockText] @property {string} blurb @property {string} vibe "Storm, 2 am" @property {{id:string,name:string,title:string,text:string,taunt:string,skill:number,rattled:number,walkover:boolean}} hero
 * @property {GigView[]} gigs @property {GigView} encore @property {GigView} boss @property {number} stars @property {number} starsMax
 * @property {{need:number, have:number, open:boolean, text:string, bribe:number|null}} gate  @property {string} prize @property {{id:string,name:string}|null} prizeItem
 * @typedef {Object} GigView @property {string} id @property {'gig'|'encore'|'boss'} kind @property {string} name "Doors at 9" @property {SongCard} song @property {'locked'|'open'|'cleared'} state
 * @property {string} [lockText] @property {number} stars @property {number} score @property {number} pay @property {string} payText "$300 and up" @property {{text:string, done:boolean, cash:number}} hustle  side objective
 * @property {{id:string,name:string,text:string,cash:number}|null} rider  optional Contract: pass {rider:true} to request() @property {{name:string,text:string}|null} twist  house rule, always on @property {string|null} note "This one turned out nastier..."
 *
 * heist: .hub() → {hasRun, run?:{act,actName,cover,coverMax,heat,songs}, heats:{level,name,text,contracts,unlocked,beaten}[], favours, upgrades:UpgradeView[], packs:UpgradeView[], records:{...}[], stats}
 *   .start({heat, difficulty, length:'quick'|'full', seed?}) · .view() → RunView|null · .abandon() → over view · .buyUpgrade(id) → {ok, text} · .collection() → (PerkCard & {found, locked, lockText})[]
 *   by phase: map → .choose(nodeId) · offer → .request(i, {difficulty?}) (PlayRequest) .rerollSongs() .back() · reward → .take(perkId|null) .rerollPerks() · shop → .buy(itemId) .rerollShop() .leave()
 *             rest → .rest(optionId) · event → .decide(i) · result → .next() · over → .close()     Every action returns the new RunView. A run saves itself after every step.
 *   a crew (docs/CREW.md): .start({..., crew: Person[]}) · .setCrew(Person[]) between stops · .crewCast(n) → who may come along · .setDifficulty(d, personId?). Only while two or more are in it:
 *     view().crew       {size, people: (CrewPerson & {difficulty, who, character, trick, text, flaw, featured:number})[], note}       CrewPerson = {id, name, colour, hex, part}
 *     map.nodes[].crew  {kind:'all'|'spot'|'pair'|'pass'|'champ'|'guards'|'boss', name, text, who:CrewPerson[] ([] = everybody), names}
 *     offer.crew        the same, and {play: (CrewPerson & {difficulty, asked:number[] per song, leads:number[]})[], cheer:CrewPerson[], out:{id,name,why}[], could:number, couldText, foes:{name,part,against}[]}
 *     request.players   as in castFor (src/modes/room.js), each with {id, frets?, villain, loadout, tuning}
 *     request.goal      {crew:true, kind, percent, need:number, title?, each:{id,name,part,difficulty,percent,weight?, points?,curve? or idle? (from the app)}[], leads?:personId[] per clip, foes?}     judged by judge() in heist/crew.js
 *     request.context.crew {kind, host: index of the owner in players or -1, on:personId[], cheer:personId[], out:personId[]}   request.cheers 0..1, set by the app before recordResult
 *     Outcome.mode.crew {percent (100 = what was asked), kind, each:{id,name,percent,asked,x,away?}[]}
 * @typedef {Object} RunView @property {'map'|'offer'|'reward'|'shop'|'rest'|'event'|'result'|'over'} phase @property {number} act 1..3 @property {string} actName @property {{id:string,name:string,title:string,taunt:string}} hero
 * @property {number} cover @property {number} coverMax @property {number} swag @property {number} rerolls @property {number} heat @property {string[]} heatRules @property {string} difficulty @property {number} songs
 * @property {PerkCard[]} perks @property {{id,name,icon,count,next,wants,bonuses:{at,on,text}[]}[]} crews @property {{name,text,songs}[]} boons @property {string[]} effects  plain-language total of everything active
 * @property {{rows:number, cols:number, nodes:{id,row,col,type,name,state:'done'|'here'|'open'|'ahead'|'missed',next:string[],contracts:{id,name,text}[],peek?:string}[]}} map
 * @property {string|null} toast  what just happened, one line @property {object} [offer] {node, title, text, songs:{index, card:SongCard, tag, why, angle, par:number, parText}[], contracts, contractText, canReroll, boss, warn}
 * @property {object} [reward] {title, picks:PerkCard[], skip:{swag,text}, reroll:{can,left}, lines:string[]} @property {object} [shop] {name, text, items:{id,kind,name,text,price,can,sold,perk?}[], reroll:{can,price}}
 * @property {object} [rest] {name, text, options:{id,name,text,can}[]} @property {object} [event] {id, name, art, text, choices:{index,text,hint,cost?,can,why?}[]} @property {object} [result] {title, text, lines:string[]}
 * @property {object} [over] {won, title, text, score, lines:{label,value}[], cash, favours, unlocks:string[], seed}
 * @typedef {Object} PerkCard @property {string} id @property {string} name @property {'common'|'uncommon'|'rare'|'legendary'|'cursed'|'rogue'} rarity @property {string} text @property {string} flavor @property {number} owned @property {number} max
 * @property {{id,name,icon,have:number,completes:3|5|null,bonusText:string}[]} crews
 *
 * practice: .open({meta, chart, difficulty, track}) → PracticeView · .view() · .select(from, to) section indexes · .setLoop(start, end) seconds, snaps to beats · .setSpeed(0.4..1) · .setAuto(bool, {step?, passes?})
 *   .drill() → build loops from the last results · .nextDrill() · .request() → PlayRequest with request.practice filled · .nextRate(pr, results) (called by the app after each pass; also records mastery) · .lastPass
 * @typedef {Object} PracticeView @property {{index,name,kind,start,end,length,notes,mastery 0..1,masteryText,best:number|null,bestSpeed:number,passes,trend:number[],selected:boolean}[]} sections
 * @property {{start,end,label}} loop @property {number} speed @property {{on:boolean, step:number, passes:number, clean:number, target:number, text:string}} auto @property {{index,label,start,end,misses,text}[]} drills @property {number} mastery @property {string} advice
 *
 * shop: .view() → {cash, cashText, shelves:{kind,name,text,items:ItemView[],owned,fresh}[], owned, total, tip, sets:SetView[]} · .buy(itemId) → {ok, text} · .equip(itemId) → {ok, text} · .equipSet(setId) → {ok, text} · .markSeen(kind?) · .item(itemId) → ItemView   itemId = "guitar:widow"
 *   SetView {id, name, text, items:[guitar, board, gems, flames] itemIds, owned, total, complete, worn}: each guitar and the three looks made for it, which go on sale once the guitar is owned
 * closet: .view(who) → {who, name, cash, cashText, wear:{body,head,extra,dye,pattern}, rails:{kind,name,text,items:ItemView[],owned,fresh}[], owned, total} · .wearing(who) → the same `wear` · .wear(who, itemId) → {ok, text} · .buy(itemId) → {ok, text} · .reset(who) · .markSeen(who, kind)
 *   itemId = "body:vane.surgeon" for one character's own pieces, "extra:none", "dye:oxblood", "pattern:plain" for what fits everybody. profile.look().wear carries it to the stage
 * @typedef {Object} ItemView @property {string} id @property {string} kind @property {string} key id without the kind @property {string} name @property {string} text @property {number} price @property {string} priceText
 * @property {'owned'|'equipped'|'buyable'|'poor'|'locked'} state @property {string|null} lockText "Beat Chip Sunderland on the pier" @property {boolean} fresh  unlocked since you last looked @property {string|null} set  name of the matching set it belongs to
 * @property {{have:number, of:number, unit?:string}|null} progress  how far along the player is with what it asks for (unit: 'districts', when the words do not say what is counted) @property {string|null} earnText  clothes that are for sale and also free for whoever does this: "Sing 3 songs (1 so far)"
 *
 * challenges: .daily() → {date, title, text, song:SongCard, difficulty, contracts, goals:{text,done,cash}[], done, best, streak, streakText, resetsIn} · .dailyRequest({difficulty?}) → PlayRequest · .jobs() → {id,text,have,need,progress,cash,done}[] · .calendar()
 * setlists: .all() → {id,name,count,length,songs:SongCard[]}[] · .create(name, songIds?) · .rename(id, name) · .remove(id) · .add(id, songId) · .drop(id, index) · .move(id, from, to) · .suggest(minutes) → songIds
 *   .play(setlistId|songIds, {difficulty, shuffle}) → PlayRequest of the first song · .queue() → {name, index, total, difficulty, song, upNext:SongCard[], done:{songId,score,stars,percent,failed,card}[], totals:{score,stars,percent,scoreText,text}, finished}|null · .nextRequest() → PlayRequest|null · .skip() · .stop()
 * party: .start({format:'versus'|'relay'|'setlist', players:{name, difficulty, handicap?}[], songIds?, rounds?, autoHandicap}) → PartyView · .view() · .request() → PlayRequest · .setPlayer(i, {difficulty?, handicap?}) · .skipTurn() · .end()
 *   PartyView {format, over, turn, turns, round, rounds, table:{index,name,difficulty,handicap:{level,name,text},points,score,scoreText,wins,played,percent}[] best first, pot, potText, autoHandicap,
 *     now:{player,name,difficulty,song}|null, results:{turn,player,name,round,score,adj,stars,percent,failed,skipped,handicap,difficulty,card}[], verdict, text, handicaps:{level,name,text}[]}
 *   A guest's turn never touches the owner's scores, practice book, side jobs or playing form.
 * recommend: .rows() → {id, title, text, songs:(SongCard & {why:string})[]}[] · .surprise() → songId · .because(songId) → SongCard[]
 */
export { };
