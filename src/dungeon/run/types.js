/**
 * What the screens of a run get to see. Everything here is plain JSON with finished sentences: print it, never compute with it, never keep it.
 * A field that is `null` or '' is not there; hide its box. `why` and `lockText` say in words why something cannot be done.
 *
 * run.hub()        → Hub         the screen without a run (also fine while one is on)
 * run.view()       → RunView     the run on the table, or null
 * run.collection() → every stat perk    run.album() → [{ id, name, items }] villains, runes, reactions, parts, relics, people
 *
 * @typedef {{ kind:'rune'|'part'|'relic'|'perk', id:string, name:string, rarity:'common'|'uncommon'|'rare'|'legendary'|'cursed', icon:string, color:string|null, text:string, flavor:string, tags:string[],
 *   slot:string|null, slotName:string, lane:number|null, laneName:string|null, fitted:boolean, props:object[], hits:string|null, note:string|null, title:string|null, uid?:string }} ItemCard   from the armoury (itemCard)
 * @typedef {ItemCard & { key:string, cardId:string, rarityName:string, owned:number, max:number, crews:object[], fit:{ lines:string[], action:'fuse'|'fit'|'add'|'replace'|'keep', score:number, lane:number|null } }} PickCard
 *   A card on offer. Here `id` and `key` are both the key of the card, for take(); the thing itself is `cardId`. `fit.lines` is "how it fits your build", best news first.
 *
 * @typedef {{ hasRun:boolean, run:RunBrief|null, dailyRun:RunBrief|null, canStart:boolean, text:string, notice:string|null,
 *   classes:ClassView[], lengths:{ id:'full'|'quick', name:string, text:string, acts:number }[], last:{ classId:string, variant:string|null, heat:number, length:string },
 *   heats:{ level:number, name:string, text:string, unlocked:boolean, beaten:boolean, lockText:string|null, bonus:string }[], heatTop:number, heatNote:string, form:Record<string, Form>,
 *   favours:number, favoursText:string, upgrades:Favour[], packs:Favour[], crates:Crate[], crateCost:number, grudges:GrudgeView[], ghost:GhostView|null, daily:DailyView,
 *   records:Row[], encoreRecords:Row[], fresh:string[], stats:Record<string, number> }} Hub      buyUpgrade(id) takes the id of an upgrade, a pack or a crate; seenFresh() clears the NEW marks
 * @typedef {{ percent:number, known:boolean, text:string }} Form                                 how well this person usually plays a difficulty, which is what foes are sized to
 * @typedef {{ slot:'main'|'daily', act:number, actName:string, cover:number, coverMax:number, heat:number, songs:number, difficulty:string, swag:number, over:boolean, playing:boolean, villain:string, variant:string, classId:string, length:string, won:boolean, startedText:string }} RunBrief
 * @typedef {{ id:string, name:string, title:string, flavor:string, wants:string, tags:string[], gauge:string, open:boolean, lockText:string|null, progress:object|null, fresh:boolean, stats:object,
 *   variants:{ id:string, name:string, text:string, full:string, coverMax:number, open:boolean, lockText:string|null, fresh:boolean, kit:ItemCard[] }[] }} ClassView      start({ classId, variant, heat, difficulty, length })
 * @typedef {{ id:string, name:string, text:string, level:number, max:number, cost:number|null, can:boolean, done:boolean, crate?:boolean }} Favour
 * @typedef {{ id:string, name:string, text:string, count:number, open:boolean, deed:string, have:number, of:number, cost:number|null, can:boolean, fresh:boolean }} Crate   opened by a deed or with favours
 * @typedef {{ day:string, className:string, variantName:string, heat:number, length:string, rule:{ name:string, text:string }, state:'open'|'running'|'done', result:object|null, streak:number, best:number, board:Row[], minutesLeft:number, text:string }} DailyView   startDaily({ difficulty }), then open('daily')
 * @typedef {{ place:number, score:number, scoreText:string, text:string, at:number, heat:number, won:boolean, act:number }} Row
 *
 * @typedef {object} RunView   Everything that is true on every screen of a run, plus one field named after `phase`:
 * @property {'plan'|'map'|'offer'|'playing'|'reward'|'shop'|'rest'|'event'|'result'|'encore'|'over'} phase
 * @property {number} act  @property {number} acts  @property {string} actName  @property {number} encore  0, or how many acts past the end this is
 * @property {number} cover  @property {number} coverMax  @property {number} swag  @property {number} rerolls  @property {number} alarm  what the next song starts with  @property {number} heat  @property {string[]} heatRules
 * @property {{ id:string, name:string, title:string, text:string, taunt:string, soft:number, softText:string, traits:{ name:string, text:string }[], grudge:GrudgeView|null }} hero      who waits at the end of the act
 * @property {{ id:string, name:string, variant:string }} villain  @property {Form} form  @property {boolean} papers  one bust is covered  @property {boolean} alibi  leaving a song is free once
 * @property {object} gear     the guitar: frets [{ lane, laneName, card, share, dead, muted (always false now) }], slots [{ slot, name, text, card }], relics, case (spares), caseSize, reactions, plans (what the build could become), notes (warnings), fusions
 * @property {boolean} canArrange    arrange(uid, lane 0..4 | true: put it on | null: into the case)
 * @property {{ rows:number, cols:number, nodes:MapNode[] }} map  @property {object[]} perks  @property {object[]} crews  @property {object[]} boons  @property {object[]} deals  @property {string[]} effects
 * @property {string|null} toast     what the last step did, once  @property {string[]} warnings  @property {{ day:string }|null} daily
 *
 * @typedef {{ id:string, row:number, col:number, type:'gig'|'elite'|'shop'|'rest'|'mystery'|'boss', name:string, text:string, state:'here'|'done'|'open'|'ahead'|'missed', next:string[], mark:{ type:'grudge'|'ghost', name:string, text:string, level?:number }|null, peek?:string }} MapNode   choose(id) for the open ones
 *
 * plan    { title, text, choices:[{ index, id, kind:'safe'|'build'|'risk', name, text }], grudges:[{ name, act, level }] }                                              choosePlan(index)
 * offer   { node, title, text, songs:Offer[], contracts:Term[], contractText, canReroll, reroll:Reroll|null, guest:GrudgeView|GhostView|null, boss:{ id, name, title, taunt, rattled, soft, tries, triesText, last }|null, warn, deadly }
 *                                                                                                       prepare() (async: loads the reports), rerollSongs(), request(index, { sign, difficulty })
 * reward  { title, kind, round, rounds, picks:PickCard[], skip:{ swag, text }, reroll:Reroll, caseText, lines }                                                        take(key), take(null), rerollPerks()
 * shop    { name, text, items:[{ id, kind, name, text, price, can, why, sold, sale, again, card:PickCard|null }], reroll:{ price, can }, sell:[{ uid, name, swag, card }], fuse:[{ uid, name, from, to, text, price, can, why }] }
 *                                                                                                       buy(id), sell(uid), fuse(uid), rerollShop(), leave()
 * rest    { name, text, options:[{ id, name, text, can, why, pickText?, items?:[{ uid, name, rarity, to, text, then, fitted, card }] }] }                               rest(id) or, when it has items, rest(id, uid)
 * event   { id, name, art, text, choices:[{ index, text, hint, cost, can, why }] }                                                                                       decide(index)
 * result  { title, text, lines, pick }  `pick`: something to choose comes next                                                                                          next()
 * encore  { title, text, next, scoreText, encoreScoreText, rules:string[], bank:{ name, text }, goOn:{ name, text } }                                                   bank(), goOn()
 * playing { songId, title, text }                                                                                                                                       nothing to do but play, or walkOut()
 * over    Over                                                                                                                                                          close()
 *
 * @typedef {{ can:boolean, left:number, price:number|null, text:string }} Reroll     `text` is the label of the button
 * @typedef {{ index:number, card:object, tag:string, why:string, pay:{ lo:number, hi:number }, parText:string, scouted:boolean, unscoutedText:string|null, rider:(Term & { swag:number })|null, scouting:Scouting, picked:boolean }} Offer   `rider`: a Contract you may sign for this song, worth about `swag`
 * @typedef {{ id:string, name:string, text:string, icon:string, multText:string }} Term
 * @typedef {{ status:'scouted'|'loading'|'unscouted', text?:string, report?:Report }} Scouting
 * @typedef {{ ok:boolean, text?:string, seconds:number, difficulty:string, wave:number[], rooms:RoomView[], foes:object[], counts:Record<string, number>, showdown:{ name:string, title:string, traits:string[], text:string, counter:string, at:number, phases:number }|null,
 *   danger:1|2|3, dangerText:string, usage:{ lanes:number[], text:string, advice:string }, fit:object }} Report    `ok: false` has only a `text`. `wave`: 60 numbers 0..1, how loud the song is. `usage.lanes`: the share of notes on each fret. `fit`: what the song is worth to this build
 * @typedef {{ type:string, name:string, text:string, at:number, size:number, danger:1|2|3, reward:string|null, hazard:{ name:string, text:string }|null, foes:object[], notes:string, line:string|null, wares:boolean, section:string, last:boolean,
 *   doors:{ type:string, name:string, danger:number, reward:string, notes:string, line:string, hazard:string|null }[]|null }} RoomView    `at` and `size` are shares of the song's length, the same scale as `wave`. `doors` stand at the end of the room
 * @typedef {{ id:string, name:string, title:string, line:string, level:number, act:number, since:string, kills:number, traits:{ name:string, text:string }[], part:ItemCard|null, text:string }} GrudgeView
 * @typedef {{ name:string, villain:string, variant:string, act:number, percent:number, curve:number[], since:string, gear:ItemCard[], text:string }} GhostView
 *
 * @typedef {{ won:boolean, quit:boolean, banked:boolean, walked:boolean, outstayed:boolean, title:string, text:string, sting:string, scoreText:string, place:number, encorePlace:number, cashText:string, favours:number, seconds:number, seed:string,
 *   death:Death|null, best:{ text:string }|null, build:{ name:string, line:string, frets:object[], slots:object[], relics:ItemCard[], reactions:object[], items:ItemCard[], crews:object[], deals:object[] }, totals:Record<string, number>,
 *   songs:{ title:string, percent:number, ok:boolean, type:string, act:number, cover:number, kills:number }[], unlocks:string[], unlockViews:{ kind:string, id:string, name:string, text:string }[], grudge:{ name:string, line:string, text:string }|null, ghost:boolean, lines:{ label:string, value:string }[] }} Over   the summary
 * @typedef {{ by:string, move:string|null, amount:number, t:number, time:string, song:string, artist:string, section:string, room:string|null, coverIn:number, lost:number, line:string,
 *   last:{ by:string, amount:number, time:string }[], worst:{ by:string, amount:number, text:string }|null, advice:string }} Death     who, with what, when in the song, and what would have helped. `line` is the headline
 */
export {};
