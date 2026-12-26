import { TUNE } from './tuning.js';
/**
 * What every effect gets as its first argument. Contract: docs/ROGUELIKE.md; the ctx of each hook is described in hooks.js.
 * Beats are absolute and fractional (chart.tempo). A target is a foe, a uid, or nothing for whoever stands in front.
 */
export function createApi(raid) {
  const s = raid.session, live = () => raid.foes.filter(f => !f.gone && !f.untouchable);
  return {
    raid, session: s, run: raid.run,
    get foes() { return live(); }, get target() { return raid.front(); }, get state() { return raid.state; }, get build() { return raid.build; }, get room() { return raid.room; }, get t() { return raid.t; }, get beat() { return raid.beat; }, get beatsPerBar() { return raid.grid.perBar; }, get flags() { return raid.flags; },
    /** Damage that passes modDamage but not combo or Villainy. Returns what it did. target 'all' hits everybody for n. */
    damage(target, n, { element = null, source = 'effect', crit = false } = {}) { if (target === 'all') { let sum = 0; for (const f of live()) sum += raid.hurtFoe(f, n, { element, source, note: null, lanes: 0, count: 1, crit, combo: 1 }); return sum; } const f = raid.find(target); return f ? raid.hurtFoe(f, n, { element, source, note: null, lanes: 0, count: 1, crit, combo: 1 }) : 0; },
    /** Everybody except `except` (default: the foe in front). */
    splash(n, { element = null, source = 'effect', except } = {}) { const skip = except === undefined ? raid.front() : raid.find(except); let sum = 0; for (const f of live()) if (f !== skip) sum += raid.hurtFoe(f, n, { element, source, note: null, lanes: 0, count: 1, combo: 1 }); return sum; },
    status: (target, id, stacks = 1) => raid.status(target, id, stacks),
    /** Negative numbers are a price, like hurt(). */
    heal: (n, source) => n < 0 ? -raid.hurt(-n, source || 'price') : raid.heal(n, source || 'effect'),
    hurt: (n, by) => raid.hurt(n, by), guard: (n) => n < 0 ? (raid.state.guard = Math.max(0, raid.state.guard + n), n) : raid.addGuard(n), swag: (n, why) => raid.gain(n, why || 'effect'),
    star(x) { const v = s.villainy; if (x > 0) v.gain(x, raid.t); else { v.setMeter(v.meter + x, raid.t); if (v.active && v.meter <= 0) v.end(raid.t); } },
    bank: (id) => s.bank(id, raid.t), charge: (x) => raid.charge(x), alarm: (x, why) => raid.addAlarm(x, why || 'effect'),
    /** Streak up or down. */
    combo(n) { const st = s.state; st.streak = Math.max(0, st.streak + n); if (st.streak > st.bestStreak) st.bestStreak = st.streak; s.refreshMult(raid.t); raid.state.combo = st.streak; },
    /**
     * Rewrite pending notes between two beats. fn(notes, r) gets plain { t, dur, lanes, kind, tag, beat } and returns the new list; mark notes you add
     * with fresh: true. Never touches the next 1.25 s, keeps claws, locks, drops and door gems, and drops what a hand cannot play.
     * Rooms are laid out one at a time, when their door is chosen: a rewrite ends at raid.horizonBeat, so ask again on `door` for the next room.
     */
    rewrite(from, to, fn) { raid.defer(() => { const g = raid.grid, a = Math.max(g.timeAt(from) - .01, raid.t + TUNE.near), b = Math.min(g.timeAt(to) - .01, raid.horizon); if (b > a) raid.surgery.edit(a, b, raid.t, l => fn(l.filter(n => !n.gem), raid.fxRng)); }); },
    /** Put claws on existing notes. { n, dmg, foe, lanes, name } */
    threat(from, to, o) { return raid.threaten(from, to, o); },
    /** GameSession tuning for a while (until a beat) or for the rest of the song. Returns an undo function. */
    tune: (partial, until) => raid.tune(partial, until), sabotageSelf: (id, o) => raid.sabotage(id, o),
    /** Notes that need nothing but these frets play themselves, as Greats. */
    autoplay(lanes, until = Infinity) { const a = { lanes, until }; raid.autos.push(a); return () => { const i = raid.autos.indexOf(a); if (i >= 0) raid.autos.splice(i, 1); }; },
    after: (beats, fn) => raid.after(beats, fn),
    /** Tell the HUD. 'reaction' also runs the reaction hooks. */
    emit(type, e = {}) { raid.emit(type, { ...e }); if (type === 'reaction') raid.hooks.run('reaction', { ...e }); },
    spawn: (ref) => raid.spawn(ref), stun: (target, turns, text) => raid.stun(raid.find(target), turns, text), expose: (target, beats) => raid.expose(raid.find(target), beats), drop: (item, source) => raid.stash.add(item, source || 'effect'), log: (text) => raid.say(text), rand: () => raid.fxRng(),
  };
}
