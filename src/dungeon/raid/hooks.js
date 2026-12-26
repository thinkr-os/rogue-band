/**
 * THE HOOK RUNNER. Runes, parts, relics, classes, deals, foes, room hazards and Heat rules are all the same thing:
 *
 *   Effect { id, name, text, order?, hooks: { [hookName]: (api, ctx, self) => void | number }, …data }
 *
 * ORDER, lowest first, ties in the order they were added:
 *   hazard of the room -30 · foes -20 · Heat rules -10 · class 0 · runes, green to orange 10–14 · reactions 20 · pickup 30 · whammy 31 ·
 *   strum bar 32 · amp 33 · strap 34 · part properties 35 · relics 40, oldest first · shrine deals 60 · stat perks 90. Default 50.
 *
 * `self` is that effect's own memory: a plain object, {} at the start of each raid (foes: one per foe, with self.foe already in it).
 *
 * HOOKS and what ctx carries. All of them also get ctx.t (chart seconds) and ctx.beat (absolute, fractional beat of chart.tempo).
 *   raidStart    { chart, session, dungeon }
 *   roomEnter    { room, i, followers }                                   followers: foes that came along
 *   roomClear    { room, cleared, clean }                                 cleared: nobody left standing · clean: and nothing landed on you
 *   beat         { index, inBar, playing }                                on every beat. playing: there is something to play within about a second
 *   bar          { bar }
 *   hit          { note, lanes, count, acc, auto, how, damage, foe, threat, streak }   after its damage was dealt. threat: the foe whose claw it was
 *   perfect      same ctx as hit, right after it, for a Perfect
 *   crit         same ctx again. Every Perfect that finds a foe is a crit
 *   miss         { note, lanes, threat, shielded }
 *   overstrum    {}
 *   parry        { note, foe, acc, dmg, heavy }                            a claw was hit; dmg is what it would have cost
 *   threatLanded { note, foe, dmg, lost }                                  dmg after modThreat, lost: what Guard let through
 *   sustainTick  { lanes, notes, whammy }                                  on every beat while a note is held. whammy: the bar moved since the last tick
 *   sustainEnd   { note, lanes, complete, beats }
 *   rollTick     { note, n, rate }
 *   whammy       { value, slam, holding, lanes }                           whenever the bar has moved a twentieth of its way
 *   starOn starOff {}      power { power }      ampFire { amp }
 *   reaction     whatever api.emit('reaction', …) was given
 *   kill         { foe, over, source, element }                            over: damage beyond what was needed
 *   foeSpawn     { foe, followed }                                         also fired for every follower at a room's start
 *   intent       { foe, intent }
 *   coverLost    { amount, by, foe, lethal }                               heal in here and you are not dead
 *   heal         { amount, over }
 *   guard        { amount }
 *   door         { door, room, chosen }                                    chosen: false when nobody picked
 *   drop         { drop, grabbed }
 *   raidEnd      { result }
 * MODIFIERS return the new number, or nothing to leave it alone. ctx.n is the number so far.
 *   modDamage { n, foe, note, lanes, count, acc, auto, source, element }   source 'note' (played), 'hold', 'roll', else an effect id or a status id
 *   modThreat { n, foe, note, by }      modHeal { n, source }     modSwag { n, why }     modAlarm { n, why }
 *   modCombo  { n }                     the combo multiplier your notes are worth right now
 *   modGuard { n }     modCharge { n }     modStatus { n, id, foe }
 *
 * LOOP GUARD: a hook may cause events that run more hooks, six deep; and one thing that happens in the song may run at most 600 hooks. Past
 * either limit the chain simply ends, so builds may look infinite without hanging the song.
 */
export const HOOKS = ['raidStart', 'roomEnter', 'roomClear', 'beat', 'bar', 'hit', 'perfect', 'crit', 'miss', 'overstrum', 'parry', 'threatLanded', 'sustainTick', 'sustainEnd', 'rollTick', 'whammy', 'starOn', 'starOff', 'power', 'ampFire', 'reaction', 'kill', 'foeSpawn', 'intent', 'coverLost', 'heal', 'guard', 'door', 'drop', 'raidEnd'];
export const MOD_HOOKS = ['modDamage', 'modThreat', 'modHeal', 'modSwag', 'modAlarm', 'modCombo', 'modGuard', 'modCharge', 'modStatus'];
export const ORDER = { hazard: -30, foe: -20, heat: -10, class: 0, rune: 10, reaction: 20, pickup: 30, whammy: 31, strum: 32, amp: 33, strap: 34, prop: 35, relic: 40, other: 50, deal: 60, perk: 90 };
export const LIMIT = { depth: 6, calls: 600 };

export class HookRunner {
  constructor({ clock, strict = false } = {}) { this.clock = clock || { t: 0, beat: 0 }; this.strict = strict; this.api = null; this.items = []; this.by = new Map(); this.depth = 0; this.calls = 0; this.cut = 0; this.seq = 0; this.errors = []; }
  /** Returns the running item; hand it back to remove(). */
  add(effect, { order, self = {} } = {}) {
    const it = { fx: effect, order: order ?? effect.order ?? ORDER.other, seq: this.seq++, self, off: false };
    this.items.push(it); this.items.sort((a, b) => a.order - b.order || a.seq - b.seq); this.by.clear(); return it;
  }
  remove(it) { if (!it || it.off) return; it.off = true; this.items = this.items.filter(x => x !== it); this.by.clear(); }
  list(hook) { let l = this.by.get(hook); if (!l) this.by.set(hook, l = this.items.filter(it => typeof it.fx.hooks?.[hook] === 'function')); return l; }
  enter() { if (this.depth === 0) this.calls = 0; if (this.depth >= LIMIT.depth) { this.cut++; return false; } this.depth++; return true; }
  call(it, hook, ctx) {
    if (it.off) return undefined; if (++this.calls > LIMIT.calls) { this.cut++; return undefined; }
    try { return it.fx.hooks[hook](this.api, ctx, it.self); } catch (e) {   // one broken item must not end the song
      if (this.strict) throw e; if (this.errors.length < 20) { this.errors.push({ id: it.fx.id, hook, message: e.message }); console.error(`raid: ${it.fx.id}.${hook}`, e); } return undefined;
    }
  }
  run(hook, ctx = {}) {
    const l = this.list(hook); if (!l.length || !this.enter()) return ctx; ctx.t ??= this.clock.t; ctx.beat ??= this.clock.beat;
    try { for (let i = 0; i < l.length; i++) this.call(l[i], hook, ctx); } finally { this.depth--; } return ctx;
  }
  /** Fold a number through every modifier. */
  mod(hook, n, ctx = {}) {
    const l = this.list(hook); if (!l.length || !this.enter()) return n; ctx.t ??= this.clock.t; ctx.beat ??= this.clock.beat; ctx.n = n;
    try { for (let i = 0; i < l.length; i++) { const v = this.call(l[i], hook, ctx); if (typeof v === 'number' && Number.isFinite(v)) ctx.n = v; } } finally { this.depth--; } return ctx.n;
  }
}
