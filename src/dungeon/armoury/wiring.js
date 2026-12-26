import { RUNE, laneDamage } from './runes.js';
import { REACTIONS, REACTION, pairId, TRIADS } from './reactions.js';
import { aim, dmg, foes, living, offBeat, st } from './kit.js';
import { BASE } from './contract.js';
import { KIND } from '../../core/types.js';
import { TempoMap } from '../../game/tempo.js';
import { POOLS } from '../../game/powers.js';

const HEAL_ROOM = 4, ECHO_GENS = 4, LEGATO = .55, TRIAD = 1.05, SPARE_CHARGE = .12, CLAW = 2, IN_TIME = .16;
/**
 * The guitar's wiring: what runes, reactions and echoes share during one song. One per build; reset by the first effect at raidStart.
 * Everything that could feed itself goes through here, and here is where it stops: healing from Blood is capped per room, echoes fade,
 * a reaction needs a beat before it can go again, and the amp takes only so much charge from anything that is not a note.
 */
export class Wiring {
  constructor(build) { this.build = build; this.perBar = 4; this.first = 0; this.reset(); }
  reset() {
    this.last = {}; this.used = {}; this.tallies = {}; this.recent = []; this.kept = new Map(); this.bled = 0; this.held = new Set(); this.lastPair = null; this.lastPerfect = -9; this.echoes = []; this.spare = 0; this.spareBeat = -1; this.room = 0; this.reactions = {}; this.heart = null; this.star = false; this.powered = -99; this.lens = null; this.done = -1e9;
  }
  /** Held notes right now. */
  get holding() { return this.held.size; }
  enterRoom() { this.room++; this.used = {}; this.bled = 0; }

  // ---- the song ----
  /** Beat grid, and what the other instrument plays. */
  tune({ chart, session } = {}) {
    this.map = new TempoMap(chart?.tempo); this.perBar = this.map.perBar; this.first = this.map.first;
    const d = session?.difficulty || this.build.difficulty || 'medium', other = session?.track === 'bass' ? 'guitar' : 'bass', line = chart?.tracks?.[other]?.[d] || chart?.tracks?.[other]?.medium || null; this.bass = null;
    if (line?.length) { this.bass = new Map(); for (const n of line) { const k = Math.floor(this.map.beatAt(n.t) + .02); this.bass.set(k, Math.min(2, (this.bass.get(k) || 0) + 1)); } }
  }
  /** Bass notes that start inside a beat, two at most. A song without a bass part gets one on every beat. */
  bassAt(beat) { return this.bass ? this.bass.get(beat) || 0 : 1; }
  inBar(beat) { const x = ((beat - this.first) % this.perBar + this.perBar) % this.perBar; return x > this.perBar - .05 ? 0 : x; }
  /** Rewriting relics change every room once, as soon as its notes are settled: the first at the start, the next when its door is chosen. */
  rewrite(api) {
    const list = this.build.rewriters, to = api.raid?.horizonBeat ?? Infinity; if (!list.length || !(to > this.done + .01)) return; const from = Math.max(this.done, api.beat); this.done = to; this.gems = (api.session?.notes || []).filter(n => n.gem && n.t > api.t).map(n => n.t);
    api.rewrite(from, to, (notes) => { let l = notes; for (const f of list) l = f(l, this.x); return l; });
  }
  /** What a rewriting relic may ask about a note. */
  get x() {
    const w = this, beat = (n) => n.beat ?? w.map.beatAt(n.t); return this.lens ??= { w, perBar: w.perBar, beat, /** Time of the next door gem, or Infinity: rewriting never sees gems, but may not hold a note into one. */ gemAfter: (t) => (w.gems || []).find(g => g > t) ?? Infinity, bar: (n) => Math.floor((beat(n) - w.first) / w.perBar + .05), inBar: (n) => w.inBar(beat(n)), beatsOf: (n) => w.map.beatAt(n.t + n.dur) - w.map.beatAt(n.t) };
  }
  /** Put a claw of `foe` on the first free note between two beats. Its parry can be told apart by `name` (see clawOf). */
  claw(api, from, to, foe, name) { return api.threat(from, to, { n: 1, dmg: CLAW * (api.raid?.scale?.dmg || 1), foe, name }) > 0; }
  clawOf(note, name) { return note?.tag?.act?.name === name; }
  /** The power button, pressed by somebody else. */
  fireAmp(api) { const a = api.state?.amp; if (a && a.charge >= 1 - 1e-6) api.raid?.fireAmp?.(api.t); }
  randomPower(api) { const p = POOLS.solo.filter(id => id !== 'doubleOrNothing'); return p[Math.floor(api.rand() * p.length)]; }
  tally(key, n) { const c = (this.tallies[key] || 0) + 1; this.tallies[key] = c >= n ? 0 : c; return c >= n; }

  // ---- runes ----
  /** Monochrome: a rune that sits on more than one fret counts twice. */
  twins(id) { return this.build.flags.monochrome && this.build.runes.filter(r => r === id).length > 1 ? 2 : 1; }
  /** The rune on `lane` strikes `times` times. */
  strike(api, lane, ctx, times = 1) {
    const id = this.build.runes[lane], foe = aim(api, ctx); if (!id || !foe) return; const n = Math.min(6, times * this.twins(id)), h = { foe, lane, v: this.build.runeV[lane], perfect: ctx.acc === 'perfect', dmg: laneDamage(ctx) };
    for (let i = 0; i < n; i++) { if (!living(h.foe)) { h.foe = aim(api, {}); if (!h.foe) return; } RUNE[id].strike(api, h, this); }
  }
  /** Conductor: what a Volt jump takes along. */
  carry(api, lane, foe, h) {
    if (!this.build.flags.conductor) return;
    for (const l of [lane - 1, lane + 1]) { const id = this.build.runes[l]; if (id && id !== 'volt' && living(foe)) RUNE[id].strike(api, { ...h, foe, lane: l, v: this.build.runeV[l] }, this); }
  }
  /** Heals from Blood and its reactions share one allowance per room. */
  bleed(api, n) { const k = Math.min(n, HEAL_ROOM - this.bled); if (k <= 0) return 0; this.bled += k; api.heal(k); return k; }
  threshold(at) { return at + (this.build.flags.threshold || 0); }
  /** Finish a foe whatever its health. */
  execute(api, foe) {
    if (!living(foe)) return false; const left = foe.hp;
    for (let i = 0; i < 4 && living(foe); i++) api.damage(foe, (foe.hp + (foe.shield > 0 ? foe.shield : 0)) * 1.01 + 1, { source: 'execute', element: 'void' });
    if (living(foe)) return false; for (const f of this.build.onExecute) f(api, foe, left); return true;
  }
  echo(api, foe, n, gen = 0) {
    if (!(n >= 1)) return;
    api.after(1, () => {
      const f = living(foe) ? foe : aim(api, {}); if (!f) return; let k = 1;
      if (this.build.flags.callResponse) { if (Math.abs(api.beat - this.lastPerfect) < IN_TIME) k = 3; else this.echoes.push({ beat: api.beat, n, foe: f }); }
      api.damage(f, n * k, { source: 'echo', element: 'echo' });
      if (this.build.flags.groundhog && gen < ECHO_GENS) this.echo(api, f, n * .5, gen + 1);
    });
  }
  /** Call And Response: a Perfect a hair after the echo still answers it. */
  answer(api, beat) {
    this.lastPerfect = beat; if (!this.echoes.length) return; const l = this.echoes; this.echoes = [];
    for (const e of l) if (Math.abs(beat - e.beat) < IN_TIME) { const f = living(e.foe) ? e.foe : aim(api, {}); if (f) api.damage(f, e.n * 2, { source: 'echo', element: 'echo' }); }
  }
  /** Take marks off a foe. "Controlled Burn" keeps score of these, so spent Burn stays spent. */
  spend(api, foe, id, n) { n = Math.min(n, st(foe, id)); if (n <= 0) return 0; api.status(foe, id, -n); if (id === 'burn') this.kept.set(foe.uid ?? foe, Math.max(0, (this.kept.get(foe.uid ?? foe) || 0) - n)); return n; }

  // ---- amp ----
  /** Charge from a played note. */
  charge(api, x) { if (this.build.amp) api.charge(x * this.build.flags.chargeRate); }
  /** Charge from anything else: a little per beat, whatever happens. */
  sideCharge(api, x) { const b = Math.floor(api.beat); if (b !== this.spareBeat) { this.spareBeat = b; this.spare = SPARE_CHARGE; } const k = Math.min(x, this.spare); if (k <= 0 || !this.build.amp) return; this.spare -= k; api.charge(k); }
  /** Firing a power may fill the amp faster than the trickle above, but not twice within two bars. */
  powerCharge(api, x) { if (!this.build.amp || api.beat - this.powered < 2 * this.perBar) return; this.powered = api.beat; api.charge(x); }

  // ---- reactions ----
  /**
   * A chord sets off one reaction: a triad if one is complete, else the pair that has waited longest. Two notes joined by a hammer-on count as a
   * chord. Three runes within a beat, two of them struck together, make a triad.
   */
  chord(api, ctx) {
    const b = this.build, now = ctx.note?.beat ?? api.beat, mask = ctx.lanes || 0, live = [0, 1, 2, 3, 4].filter(l => mask >> l & 1 && b.runes[l]), prev = this.recent[this.recent.length - 1], kind = ctx.note?.kind;
    const pairs = []; for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) pairs.push([live[i], live[j]]);
    let joined = live.length > 1;
    if (!joined && live.length === 1 && prev && now - prev.beat <= LEGATO && (kind === KIND.HOPO || kind === KIND.TAP || b.flags.arpeggio)) for (const l of prev.live) if (l !== live[0]) { pairs.push([l, live[0]]); joined = true; }
    this.recent.push({ beat: now, live, joined }); while (this.recent[0].beat < now - TRIAD || this.recent.length > 12) this.recent.shift();
    if (!live.length) return null;
    const cx = { ...ctx, foe: aim(api, ctx), twice: false };
    if (this.recent.some(r => r.joined)) {
      const lanes = [...new Set(this.recent.flatMap(r => r.live))], have = lanes.map(l => b.runes[l]);
      for (const t of TRIADS) if (live.some(l => t.of.includes(b.runes[l])) && t.of.every(e => have.includes(e)) && this.ready(t, now)) return this.react(api, t.id, cx, t.of.map(e => lanes[have.indexOf(e)]));
    }
    let best = null, wait = -1; for (const p of pairs) { const id = pairId(b.runes[p[0]], b.runes[p[1]]), r = REACTION[id]; if (!r || !this.ready(r, now)) continue; const w = now - (this.last[id] ?? -1e6 + REACTIONS.indexOf(r)); if (w > wait) { wait = w; best = [id, p]; } }
    return best ? this.react(api, best[0], cx, best[1]) : null;
  }
  ready(r, now) { return now - (this.last[r.id] ?? -99) >= (r.limit === 'bar' ? this.perBar : .95) && !(r.limit === 'room' && this.used[r.id]); }
  /** Set a reaction off. Its strength follows the better half of the runes in it. */
  react(api, id, ctx, lanes, again = false) {
    const r = REACTION[id], b = this.build, foe = aim(api, ctx); if (!r || !foe) return null; const now = ctx.note?.beat ?? api.beat;
    const k = r.power(lanes.map(l => b.levels[l] || 0)), fresh = (this.used[id] || 0) < 2; this.last[id] = now; this.used[id] = (this.used[id] || 0) + 1; this.reactions[id] = (this.reactions[id] || 0) + 1; if (id !== 'deja_vu' && !r.triad) this.lastPair = { id, lanes };
    api.emit('reaction', { id, name: r.name, lanes: lanes.reduce((m, l) => m | 1 << l, 0), foe: foe.uid });
    r.run(api, { ...ctx, foe }, { w: this, k, v: r.values(k), lanes });
    if (b.flags.chemistry && fresh && !again && id !== 'deja_vu' && foes(api).length) r.run(api, { ...ctx, foe: aim(api, { foe }) }, { w: this, k, v: r.values(k), lanes });
    return id;
  }
  /** Marks a foe once per key; false if it already was. */
  mark(foe, key) { const k = `${key}:${foe.uid}`; if (this.used[k]) return false; this.used[k] = 1; return true; }
}
