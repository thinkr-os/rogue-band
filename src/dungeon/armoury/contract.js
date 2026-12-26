/**
 * What the armoury expects from the Raid, in one place. Items are data plus hooks; the Raid owns foes, statuses, Cover and the hook runner.
 *
 * BUILD   buildFrom(items, {difficulty}) → { runes:[elementId|null ×5], effects:[Effect…], gauge:{name,value,max}|null, amp:{id,name,…}|null, … }
 *         The Raid runs build.effects in the order given, hook by hook. Nothing else is needed: runes check their own fret, chords find their own
 *         reactions (and call api.emit('reaction', …)), the amp charges itself through api.charge and only waits for `ampFire`.
 *         An Effect is { id, name, text, order, hooks, item? }. `self` starts as {} for each effect and each raid.
 *
 * ORDER   class 0 · runes, green to orange 10–14 · reactions 20 · pickup 30 · whammy 31 · strum bar 32 · amp 33 · strap 34 · part properties 35 ·
 *         relics 40, oldest first. Foes and Heat rules run before all of it, stat perks after.
 *
 * HOOKS   (api, ctx, self). Everything in ctx is optional reading: a missing field never breaks an item, it only makes it duller.
 *   raidStart {chart, session}      roomEnter {room, followers}      roomClear {room, clean}      raidEnd {result}
 *   beat {index}                    bar {bar}                         one call per beat / bar of chart.tempo
 *   hit {note, lanes, count, acc, auto, damage, foe}                  after its damage was dealt. `damage` = what it did, `foe` = who took it
 *   perfect, crit                   same ctx as hit, right after it. A crit is a Perfect.
 *   miss {note, lanes}   overstrum {}   rollTick {note, n}   parry {note, foe, acc, dmg}   threatLanded {note, foe, dmg}
 *   sustainTick {lanes, whammy}     on each beat while a note is held. whammy: the bar was moved since the last tick
 *   sustainEnd {note, complete, beats, roll}
 *   whammy {value, slam}   starOn {}   starOff {}   power {power}   ampFire {}   reaction {id, lanes, foe}
 *   kill {foe, over, source}        `over` = damage beyond what was needed      foeSpawn {foe, followed}   intent {foe, intent}
 *   coverLost {amount, foe}         heal {amount, over}               door {door, room, chosen}   drop {drop}
 *   modDamage {n, note, lanes, count, acc, source, element, foe}      source 'note' for played notes, else the effect id (statuses: 'burn')
 *   modThreat {n, foe}   modHeal {n}   modSwag {n}   modAlarm {n}     modCombo {n}          return the new number, or nothing to leave it
 *   guard {amount}   modGuard {n}   modCharge {n}   modStatus {n, id, foe}                     the Raid has these too; no item needs them yet
 *
 * API     as in docs/ROGUELIKE.md. Used here on top of the plain reading of it:
 *   api.damage(foe, n, {source, element}) → what it really did. Not multiplied by combo or Villainy, but it does pass modDamage.
 *   api.status(foe, id, n)  n may be negative. foe.status[id] is a plain number.
 *   api.hurt(n, why)        a price in Cover, not an attack: Guard does not help, it never kills, and coverLost then has no `foe`.
 *   api.threat(from, to, {n, dmg, foe, name}) → how many claws found a note. The name comes back in note.tag.act.name.
 *   api.autoplay(lanes)     notes on these frets play themselves.     api.flags.noSigns   blank door signs.
 *   api.raid.fireAmp(t), api.raid.horizonBeat (notes up to there are settled), api.raid.scale.dmg.
 *   api.beat and the beats of api.rewrite(from, to, fn) are absolute, fractional beats of chart.tempo. Notes in fn are {t, dur, lanes, kind, tag?}.
 */

/** A plain note on one fret, before accuracy, combo and Villainy. All damage in the armoury is written against this and scales with it. */
export const BASE = { note: 10, perfect: 1.5, good: .75 };

/** The three marks a foe can carry. The numbers items are balanced against. */
export const STATUS = {
  burn: { id: 'burn', name: 'Burn', color: '#ff5a1f', per: 4, fade: .2, max: 60, text: 'Every beat, each point of Burn deals 4 damage. Then a fifth of the Burn goes out.' },
  frost: { id: 'frost', name: 'Frost', color: '#7fd4ff', at: 10, text: 'Slows the foe down. At 10 Frost it freezes solid for a bar, then thaws. Elites and bosses need 5 more every time.' },
  rot: { id: 'rot', name: 'Rot', color: '#8a9a3a', weak: .03, floor: .4, grow: 1, max: 30, text: 'Each point of Rot makes the foe\'s attacks 3% weaker, down to 40%. It grows by one every bar.' },
};

export const ORDER = { class: 0, rune: 10, reaction: 20, pickup: 30, whammy: 31, strum: 32, amp: 33, strap: 34, prop: 35, relic: 40, perk: 90 };
export const HOOKS = ['raidStart', 'roomEnter', 'roomClear', 'beat', 'bar', 'hit', 'perfect', 'miss', 'overstrum', 'parry', 'threatLanded', 'sustainTick', 'sustainEnd', 'rollTick', 'whammy', 'starOn', 'starOff', 'power', 'ampFire', 'reaction', 'crit', 'kill', 'foeSpawn', 'intent', 'coverLost', 'heal', 'guard', 'door', 'drop', 'raidEnd'];
export const MOD_HOOKS = ['modDamage', 'modThreat', 'modHeal', 'modSwag', 'modAlarm', 'modCombo', 'modGuard', 'modCharge', 'modStatus'];

export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'];
export const LANES = ['green', 'red', 'yellow', 'blue', 'orange'];
/** How many frets a difficulty really uses. A rune beyond that would never sound. */
export { FRETS } from '../../core/frets.js'; // by difficulty, unless the player asked for another number
