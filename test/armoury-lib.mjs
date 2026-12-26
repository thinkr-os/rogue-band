// A small reference Raid for the armoury: the api of docs/ROGUELIKE.md with nothing else around it, so that every item can be poked by hand.
import { buildFrom, makePart, makeRelic, makeRune, makeClass, RELIC, PART, RUNE, CLASS } from '../src/dungeon/armoury/index.js';
import { rng } from '../src/core/rng.js';
export const LANE = { G: 1, R: 2, Y: 4, B: 8, O: 16 };
export const mask = (s) => typeof s === 'number' ? s : [...s].reduce((m, c) => m | (LANE[c] || 0), 0);
const bits = (m) => { let c = 0; for (; m; m &= m - 1) c++; return c; };
const ACC = { perfect: 1.5, great: 1, good: .75 };
/** 'ember@G:rare', 'bellows:rare', 'open_flame', 'vane/apothecary', or a ready item. */
export function spec(s, i = 0) {
  if (typeof s !== 'string') return s; const [head, rarity = 'common'] = s.split(':'), [id, lane] = head.split('@'), [cls, variant] = id.split('/');
  if (CLASS[cls]) return makeClass(cls, variant); if (RUNE[id]) return makeRune(id, rarity, lane ? 'GRYBO'.indexOf(lane) : i); if (PART[id]) return makePart(id, rarity); if (RELIC[id]) return makeRelic(id); throw new Error('no such item: ' + s);
}
export class Bench {
  constructor(items = [], { foes = [{}], cover = 80, coverMax = 100, swag = 0, combo = 0, mult = 1, difficulty = 'hard', perBar = 4, bass = null, seed = 1, notes = [], strict = true, alarm = 0, session = null, bpm = 120 } = {}) {
    this.items = items.map(spec); this.build = buildFrom(this.items, { difficulty }); this.r = rng(seed); this.strict = strict; this.beat = 0; this.t = 0; this.perBar = perBar; this.bpm = bpm; this.mult = mult; this.star = false; this.depth = 0; this.maxDepth = 0; this.calls = 0; this.cut = 0; this.queue = []; this.log = []; this.dealt = 0; this.by = {}; this.notes = notes.map(n => ({ dur: 0, kind: 0, ...n, lanes: mask(n.lanes) })); this.uid = 0; this.tuning = {}; this.tunes = []; this.autos = 0; this.flags = {}; this.banked = []; this.sabotaged = []; this.claws = [];
    this.state = { cover, coverMax, guard: 0, alarm, combo, swag, amp: this.build.amp ? { id: this.build.amp.id, charge: 0, ready: false } : null, starMeter: 0 }; this.foes = []; this.selves = this.build.effects.map(() => ({}));
    const beats = Array.from({ length: 800 }, (_, i) => i * 60 / bpm), at = (l) => l.map(n => ({ t: n.beat * 60 / bpm, dur: 0, lanes: 1, kind: 0, ...n })); this.chart = { tempo: { bpm, beats, beatsPerBar: perBar, firstDownbeat: 0 }, tracks: { guitar: { hard: at(this.notes) }, ...(bass ? { bass: { hard: at(bass.map(b => ({ beat: b }))) } } : {}) } };
    const me = this; this.api = {
      damage: (f, n, o = {}) => me.hurt(f, n, { source: o.source, element: o.element }), splash: (n, o) => { for (const f of [...me.foes]) me.hurt(f, n, o); }, status: (f, id, n) => me.mark(f, id, n), heal: (n) => me.heal(n), hurt: (n, why = 'price') => { const k = Math.min(n, Math.max(0, me.state.cover - 1)); me.state.cover -= k; if (k) me.run('coverLost', { amount: k, by: why }); return k; },
      guard: (n) => { me.state.guard = Math.min(me.state.coverMax / 2, me.state.guard + n); me.run('guard', { amount: n }); }, swag: (n) => { if (n > 0) n = me.mod('modSwag', n, {}); me.state.swag = Math.max(0, me.state.swag + n); }, star: (x) => { me.state.starMeter = Math.max(0, Math.min(1, me.state.starMeter + x)); }, bank: (id) => { me.banked.push(id); }, charge: (x) => { const a = me.state.amp; if (a) { if (x > 0) x = me.mod('modCharge', x, {}); a.charge = Math.max(0, Math.min(1, a.charge + x)); a.ready = a.charge >= 1 - 1e-9; } },
      alarm: (x, why = 'item') => { const n = me.mod('modAlarm', x, { why }); me.state.alarm = Math.max(0, Math.min(5, me.state.alarm + n)); }, combo: (n) => { me.state.combo = Math.max(0, me.state.combo + n); }, tune: (p) => { const e = { ...p }; me.tunes.push(e); me.retune(); return () => { const i = me.tunes.indexOf(e); if (i >= 0) me.tunes.splice(i, 1); me.retune(); }; }, autoplay: (l) => { me.autos |= l; }, get flags() { return me.flags; },
      threat: (from, to, o) => { const n = me.notes.find(x => !x.tag && x.beat >= from - .01 && x.beat < to && x.beat > me.beat); if (!n) return 0; n.tag = { threat: o.foe.uid, act: { name: o.name }, dmg: o.dmg }; me.claws.push({ from, to, ...o, note: n }); return 1; }, sabotageSelf: (id) => { me.sabotaged.push(id); }, after: (b, fn) => { me.queue.push({ at: me.beat + b, fn, seq: me.queue.length }); },
      rewrite: (a, b, fn) => { const here = me.notes.filter(n => n.beat >= a - 1e-6 && n.beat < b), rest = me.notes.filter(n => !here.includes(n)), out = fn(here.map(n => ({ ...n })), me.r); for (const n of out) n.beat ??= n.t * bpm / 60; me.notes = [...rest, ...out].sort((x, y) => x.beat - y.beat); for (const n of me.notes) n.t ??= n.beat * 60 / bpm; },
      emit: (type, e) => { me.log.push({ type, ...e }); }, rand: () => me.r(), get foes() { return me.foes; }, get target() { return me.target; }, state: this.state, build: this.build, get t() { return me.t; }, get beat() { return me.beat; }, raid: { fireAmp: () => me.fire(), scale: { dmg: 1 }, horizonBeat: 1e4 },
    };
    for (const n of this.notes) n.t ??= n.beat * 60 / bpm;
    for (const f of foes) this.spawn(f, false); this.run('raidStart', { chart: this.chart, session: session || { difficulty: 'hard', track: 'guitar' } }); this.room();
  }
  get target() { return this.foes.find(f => f.hp > 0) || null; }
  retune() { this.tuning = {}; for (const e of this.tunes) for (const k in e) this.tuning[k] = (this.tuning[k] ?? 1) * e[k]; }
  get foe() { return this.target; }
  self(id) { return this.selves[this.build.effects.findIndex(e => e.id === id)]; }
  // ---- the runner ----
  each(hook, ctx, mod) {
    if (this.depth === 0) this.calls = 0; if (this.depth >= 6) { this.cut++; return; } this.depth++; this.maxDepth = Math.max(this.maxDepth, this.depth);
    try { this.build.effects.forEach((e, i) => { const h = e.hooks[hook]; if (!h) return; if (++this.calls > 600) { this.cut++; return; } const v = h(this.api, ctx, this.selves[i]); if (mod && typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`${e.id}.${hook} returned ${v}`); ctx.n = v; } }); } finally { this.depth--; }
  }
  run(hook, ctx = {}) { ctx.t ??= this.t; ctx.beat ??= this.beat; this.each(hook, ctx, false); return ctx; }
  mod(hook, n, ctx = {}) { ctx.n = n; ctx.t ??= this.t; ctx.beat ??= this.beat; this.each(hook, ctx, true); return ctx.n; }
  // ---- foes ----
  spawn(o = {}, hook = true, followed = false) { const f = { uid: ++this.uid, name: 'Foe ' + this.uid, hp: 1000, max: o.hp || 1000, shield: 0, status: {}, memo: {}, elite: false, boss: false, ...o }; f.status = { ...o.status }; this.foes.push(f); if (hook) this.run('foeSpawn', { foe: f, followed }); return f; }
  hurt(f, n, h = {}) {
    if (!f || !(f.hp > 0) || !(n > 0)) return 0; n = this.mod('modDamage', n, { ...h, foe: f }); if (!Number.isFinite(n)) throw new Error('damage is ' + n); const k = Math.min(f.hp, n), over = n - k; f.hp -= n; this.dealt += k; const s = h.source || 'note'; this.by[s] = (this.by[s] || 0) + k; this.log.push({ type: 'foeHurt', source: s, n, foe: f.uid });
    if (f.hp <= 1e-9) { f.hp = 0; this.run('kill', { foe: f, over, source: s, element: h.element }); this.foes = this.foes.filter(x => x !== f); this.log.push({ type: 'foeDown', foe: f.uid, source: s }); } return n;
  }
  mark(f, id, n) { if (!f || !(f.hp > 0) || !Number.isFinite(n)) { if (!Number.isFinite(n)) throw new Error(`${id} ${n}`); return; } if (n > 0 && f.status.immune) return; const max = { burn: 60, frost: 99, rot: 30, frozen: 9 }[id] || 99; if (id === 'frost' && n > 0 && f.status.frozen) return; f.status[id] = Math.max(0, Math.min(max, (f.status[id] || 0) + n)); if (id === 'frost' && f.status.frost >= 10 + (f.elite || f.boss ? 5 * (f.memo.frozen || 0) : 0)) { f.status.frost = 0; f.status.frozen = 1; f.memo.frozen = (f.memo.frozen || 0) + 1; this.log.push({ type: 'frozen', foe: f.uid }); } }
  heal(n) { if (n < 0) return this.api.hurt(-n); n = this.mod('modHeal', n, {}); const room = this.state.coverMax - this.state.cover, k = Math.max(0, Math.min(room, n)), over = n - k; this.state.cover += k; if (n > 0) this.run('heal', { amount: k, over }); }
  // ---- hands ----
  note(lanes, o = {}) { const m = mask(lanes), beat = o.beat ?? this.beat; return { t: beat * 60 / this.bpm, beat, dur: o.dur || 0, kind: o.kind || 0, lanes: m, mask: m, count: bits(m) || 1, tag: o.tag || null }; }
  /** Play a note right now. {acc, kind, dur, auto} */
  hit(lanes = 'G', o = {}) {
    const note = o.note || this.note(lanes, o), acc = o.acc || 'great', foe = o.foe || this.target; this.state.combo++; const ctx = { note, lanes: note.lanes, count: note.count, acc, auto: !!o.auto, how: 'strum', foe, streak: this.state.combo };
    ctx.damage = foe ? this.hurt(foe, 10 * note.count * ACC[acc] * this.mod('modCombo', this.mult, {}) * (this.star ? 2 : 1), { ...ctx, source: 'note' }) : 0; this.run('hit', ctx); if (acc === 'perfect') { this.run('perfect', ctx); if (foe) this.run('crit', ctx); } return ctx;
  }
  parry(lanes = 'G', { acc = 'great', dmg = 5, foe = this.target, note, ...o } = {}) { note ??= this.note(lanes, { ...o, tag: { threat: foe?.uid } }); this.run('parry', { note, foe, acc, dmg, heavy: false }); return this.hit(lanes, { note, acc, foe }); }
  miss(lanes = 'G', o = {}) { const note = o.note || this.note(lanes, o), had = this.state.combo; this.state.combo = 0; this.run('miss', { note, lanes: note.lanes, threat: o.threat || null, shielded: false }); return had; }
  stray() { this.state.combo = 0; this.api.alarm(.1, 'stray'); this.run('overstrum'); }
  /** An attack lands. */
  land(n = 5, foe = this.target) { let d = this.mod('modThreat', n * Math.max(.4, 1 - .03 * (foe?.status?.rot || 0)), { foe, note: null }); const blocked = Math.min(this.state.guard, d); this.state.guard -= blocked; const lost = d - blocked; this.run('threatLanded', { foe, dmg: d, lost, note: null }); if (lost > 0) { this.state.cover -= lost; this.run('coverLost', { amount: lost, by: foe?.name, foe, lethal: this.state.cover <= 0 }); } return lost; }
  /** Hold a note for some beats. */
  hold(lanes, beats, { whammy = true, complete = true, acc = 'great' } = {}) { const c = this.hit(lanes, { dur: beats * 60 / this.bpm, acc }); this.held = { lanes: c.note.lanes, whammy, note: c.note }; this.go(beats); this.held = null; this.run('sustainEnd', { note: c.note, lanes: c.note.lanes, complete, beats }); return c; }
  roll(lanes, n) { const c = this.hit(lanes, { kind: 3, dur: 1 }); for (let i = 1; i <= n; i++) { this.go(.25); this.run('rollTick', { note: c.note, n: i, rate: 8 }); } }
  slam() { this.t += .01; this.run('whammy', { value: 0, slam: false, holding: false, lanes: 0 }); this.run('whammy', { value: 1, slam: true, holding: false, lanes: 0 }); this.run('whammy', { value: 0, slam: false, holding: false, lanes: 0 }); }
  fire() { const a = this.state.amp; if (!a) return false; a.charge = 0; a.ready = false; this.run('ampFire', { amp: a.id }); return true; }
  starOn() { this.star = true; this.run('starOn'); } starOff() { this.star = false; this.run('starOff'); }
  power(id = 'magnet') { this.run('power', { power: id }); }
  // ---- time ----
  go(beats) {
    const end = this.beat + beats; for (;;) {
      const nb = Math.floor(this.beat + 1e-6) + 1; let q = null; for (const e of this.queue) if (!q || e.at < q.at || (e.at === q.at && e.seq < q.seq)) q = e; const next = Math.min(nb, q ? q.at : Infinity); if (next > end + 1e-9) break;
      this.beat = Math.max(this.beat, next); this.t = this.beat * 60 / this.bpm; if (q && q.at <= nb) { this.queue.splice(this.queue.indexOf(q), 1); q.fn(); } else this.tick(nb);
    } this.beat = end; this.t = end * 60 / this.bpm;
  }
  tick(b) {
    for (const f of [...this.foes]) { const n = f.status.burn; if (n) { this.hurt(f, n * 4, { source: 'burn', element: 'ember' }); f.status.burn -= Math.ceil(n * .2); } }
    if (this.held) this.run('sustainTick', { lanes: this.held.lanes, notes: [this.held.note], whammy: this.held.whammy }); this.run('beat', { index: b, inBar: b % this.perBar, playing: true });
    if (b % this.perBar === 0) { for (const f of this.foes) { if (f.status.rot) f.status.rot = Math.min(30, f.status.rot + 1); if (f.status.frozen) f.status.frozen--; } this.run('bar', { bar: b / this.perBar }); }
  }
  room({ followers = [], foes = [], doors = null } = {}) { this.roomObj = { id: 'r', type: 'corridor', doors }; this.run('roomEnter', { room: this.roomObj, i: 0, followers }); for (const f of followers) this.run('foeSpawn', { foe: f, followed: true }); for (const f of foes) this.spawn(f); return this.roomObj; }
  clearRoom({ cleared = true, clean = true } = {}) { this.run('roomClear', { room: this.roomObj, cleared, clean }); }
  door(danger = 1, chosen = true) { this.run('door', { door: { lane: 0, sign: { danger, type: 'corridor', reward: 'swag' } }, chosen, room: this.roomObj }); }
  end(result = { cleared: true, busted: false }) { this.run('raidEnd', { result }); }
  /** One item versus none under the same script: ratio of damage. */
  static compare(items, script, o) { const a = new Bench([], o), b = new Bench(items, o); script(a); script(b); return { plain: a.dealt, with: b.dealt, k: b.dealt / Math.max(1, a.dealt), a, b }; }
}
export const ids = { PART, RELIC, RUNE, CLASS };
