import { KIND, NS } from '../../core/types.js';
import { clamp, popcount5 } from '../../core/math.js';
import { lowerBound, topLane } from '../../game/notes.js';
import { shufflePerm, permuteMask, laneRange } from '../../game/transforms.js';
import { POWERS } from '../../game/powers.js';
import { TUNE } from './tuning.js';
import { fold, neighbour, single, widen } from './surgery.js';

const T = TUNE, frac = (x) => x - Math.floor(x + 1e-6);
/** A turn of one foe: the stretch of song an attack is written into. Moves only ever see untagged notes that are still far away. */
export class Window {
  constructor(raid, foe, b0, b1, opts = {}) {
    this.raid = raid; this.foe = foe; this.b0 = b0; this.b1 = b1; this.opts = opts; this.t0 = raid.grid.timeAt(b0) - .02; this.t1 = raid.grid.timeAt(b1) - .02; this.units = (b1 - b0) / raid.grid.unit; this.r = raid.rng;
    this.t0 = Math.max(this.t0, raid.t + T.near); this.power = raid.powerOf(foe) * (opts.power ?? 1) * clamp(raid.grid.unitSec / T.refUnit, .75, 1.6) * Math.max(.6, Math.min(1.6, this.units));
    this.cap = T.clawMax * raid.scale.dmg ** .7 * clamp(raid.grid.unitSec / T.refUnit, 1, 1.3);
  }
  /** Notes nobody has claimed, soonest first. */
  get free() {
    const { notes, front } = this.raid.session, out = []; for (let i = Math.max(front, lowerBound(notes, this.t0)); i < notes.length && notes[i].t < this.t1; i++) { const n = notes[i]; if (n.state === NS.PENDING && !n.leader && !n.tag && !n.gem) out.push(n); } return out;
  }
  get all() { return this.raid.surgery.read(this.t0, this.t1); }
  /** How many claws a turn may hold: what the move wants, one more on a raised Alarm, never most of what there is to play. */
  room(want, free) { const extra = this.raid.alarmLevel >= 1 && !this.opts.exact ? 1 : 0, all = this.all.filter(n => !n.mate).length, taken = all - free.length; return Math.max(0, Math.min(Math.round(want * Math.max(1, this.units)) + extra, free.length, Math.max(1, Math.floor(all * T.share) - taken + 1))); }
  /** Quarter notes where the chart is silent, so that a foe always finds something to swing at. */
  fill(n) {
    const { raid } = this, g = raid.grid, step = Math.max(1, Math.ceil(raid.hands.gap * 1.6 / g.beatSec)), add = [], lanes = raid.hands.lanes, have = this.all; let l = this.r.int(0, lanes - 1);
    for (let b = Math.ceil(this.b0 - 1e-6); b < this.b1 - .01 && add.length < n; b += step) { const t = g.timeAt(b); if (t < this.t0 || have.some(o => Math.abs(o.t - t) < Math.max(raid.hands.gap, g.beatSec * .45) || (o.t < t && o.t + o.dur > t - .05))) continue; l = clamp(l + this.r.pick([-1, 1]), 0, lanes - 1); add.push({ t, dur: 0, lanes: 1 << l, kind: KIND.STRUM, fresh: true }); }
    if (add.length) raid.surgery.commit(this.t0, this.t1, [...have, ...add], raid.t); return add.length;
  }
  edit(fn) { return this.raid.surgery.edit(this.t0, this.t1, this.raid.t, fn); }
  act(move, extra) { return this.raid.newAct(this.foe, move, this, extra); }
  /** Spread `total` over the notes and hand them their claws. */
  claw(act, notes, total, tag = {}) {
    const each = Math.min(this.cap * (tag.heavy ? 1.7 : tag.hold || tag.roll ? 1.4 : 1), total / notes.length); for (const n of notes) this.raid.claw(n, act, { dmg: each, ...tag });
    this.raid.surgery.retag(this.t0, this.t1, this.raid.t); return each * notes.length;
  }
}

/** Which notes a volley takes. Every one of them is something the ear or the eye can group. */
export const PICKS = {
  down: { text: 'on the strong beats', w: (n, g) => g.weight(n.beat) },
  back: { text: 'on the backbeat', w: (n, g) => { const x = Math.round(g.inBar(n.beat)) % g.perBar, on = Math.abs(n.beat - Math.round(n.beat)) < .1; return on && x % 2 === 1 ? 1 : on ? .5 : .2; } },
  off: { text: 'between the beats', w: (n) => { const f = frac(n.beat); return f > .1 && f < .9 ? 1 - Math.abs(f - .5) * .5 : .2; } },
  high: { text: 'on the highest frets', w: (n) => topLane(n.mask) / 5 },
  low: { text: 'on the lowest frets', w: (n) => 1 - topLane(n.mask) / 5 },
  chord: { text: 'on chords', w: (n, g) => (n.count > 1 ? 2 : 0) + g.weight(n.beat) * .5 },
  legato: { text: 'on hammer-ons', w: (n, g) => (n.kind === KIND.HOPO || n.kind === KIND.TAP ? 2 : 0) + (1 - g.weight(n.beat)) * .5 },
  strum: { text: 'on strummed notes', w: (n, g) => (n.kind === KIND.STRUM ? 1 : 0) + g.weight(n.beat) * .5 },
  /** contiguous ones */
  tail: { text: 'at the end of the bar', run: (l, n) => l.slice(-n) },
  head: { text: 'right at the start', run: (l, n) => l.slice(0, n) },
  rush: { text: 'in the quickest run', run: (l, n) => { let b = 0, bw = 1e9; for (let i = 0; i + n <= l.length; i++) { const w = l[i + n - 1].t - l[i].t; if (w < bw - 1e-6) { bw = w; b = i; } } return l.slice(b, b + n); } },
  every: { text: 'evenly spread', run: (l, n) => { const out = []; for (let i = 0; i < n; i++) out.push(l[Math.floor(i * l.length / n)]); return out; } },
};
export function pick(name, notes, n, grid) {
  const p = PICKS[name] || PICKS.down; if (n >= notes.length) return notes; if (p.run) return p.run(notes, n);
  return notes.map((x, i) => [p.w(x, grid) - i * 1e-4, x]).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]).sort((a, b) => a.t - b.t);
}
const s = (n, w) => `${n} ${n === 1 ? w : w.endsWith('s') ? w + 'es' : w + 's'}`;
export const FRET = ['green', 'red', 'yellow', 'blue', 'orange'];

function busiest(notes, skip = -1) { const c = [0, 0, 0, 0, 0]; for (const n of notes) for (let l = 0; l < 5; l++) if (n.mask >> l & 1 && l !== skip) c[l]++; const m = Math.max(...c); return m ? c.indexOf(m) : -1; }

/**
 * MOVES. plan(win, opts) writes the attack into the notes and returns its act, or null when this stretch of song has nothing to write on
 * (the foe then tries something else). start(raid, act) runs when its first beat arrives, end(raid, act) after its last.
 * `kind` is the icon, `tell` how it is announced on the highway, `counter` what to do about it.
 */
export const MOVES = {
  jab: { name: 'Volley', kind: 'claws', tell: 'Red claws on the marked notes.', counter: 'Hit every clawed note.',
    plan(w, o) {
      let free = w.free, want = o.n ?? 3; if (free.length < 2 && w.fill(want)) free = w.free; const n = w.room(want, free); if (!n) return null;
      const list = pick(o.pick || 'down', free, n, w.raid.grid), act = w.act('jab', o); act.dmg = w.claw(act, list, w.power, o.bite ? { bite: o.bite } : {}); act.text = `${s(list.length, 'claw')} ${PICKS[o.pick || 'down'].text}`; return act;
    } },
  slam: { name: 'Haymaker', kind: 'heavy', tell: 'One big claw on a strong beat.', counter: 'Land that one note. A Great or better leaves the foe reeling, a Good lets a third of it through.',
    plan(w, o) {
      let free = w.free; if (!free.length && w.fill(1)) free = w.free; if (!free.length) return null; const g = w.raid.grid, h = w.raid.hands;
      let best = null, bs = -9; free.forEach((n, i) => { const a = i ? n.t - free[i - 1].t : 1, b = i + 1 < free.length ? free[i + 1].t - n.t : 1, v = g.weight(n.beat) * 2 + Math.min(.5, a) + Math.min(.4, b) * .5 + (n.beat - w.b0) / g.unit * .4 - (n.kind === KIND.ROLL ? 5 : 0); if (v > bs) { bs = v; best = n; } });
      const t = best.t; if (h.chord && !o.single && single(best.mask) && !best.mates && best.dur === 0) { const near = free.filter(n => n !== best && Math.abs(n.t - t) < h.chord).length; if (!near) { w.raid.surgery.edit(t - .001, t + .001, w.raid.t, l => l.map(n => ({ ...n, lanes: widen(n.lanes, h.lanes), kind: KIND.STRUM, moved: true }))); best = w.free.find(n => Math.abs(n.t - t) < .002) || best; } }
      const act = w.act('slam', o); act.dmg = w.claw(act, [best], w.power * (o.k ?? 1), { heavy: true }); act.text = o.text || 'One big one'; act.stagger = true; return act;
    } },
  sweep: { name: 'Sweep', kind: 'lane', tell: 'Every note on one fret grows a claw.', counter: 'Watch that fret, and nothing else about it changes.',
    plan(w, o) {
      const free = w.free; let l = o.lane === 'weak' ? w.raid.weakLane() : -1; if (l < 0 || !free.some(n => n.mask >> l & 1)) l = busiest(free); if (l < 0) return null;
      const on = free.filter(n => n.mask >> l & 1), n = Math.max(1, Math.min(on.length, w.room((o.n ?? 4) + 1, free))), act = w.act('sweep', { ...o, lane: l }); act.dmg = w.claw(act, pick('every', on, n, w.raid.grid), w.power, { lane: l }); act.lane = l; act.text = `Everything on ${FRET[l]}`; return act;
    } },
  cross: { name: 'Crossfire', kind: 'claws', tell: 'Claws jump between the low and the high frets.', counter: 'Move early. The next one is on the other side.',
    plan(w, o) {
      const free = w.free, n = w.room(o.n ?? 4, free); if (n < 2) return null; const mid = laneRange(free.map(x => ({ lanes: x.mask }))), m = (mid[0] + mid[1]) / 2, out = []; let side = 0, last = -9;
      for (const x of free) { const l = topLane(x.mask); if (out.length >= n || x.t - last < .18 || l < 0) continue; const k = l > m ? 1 : l < m ? -1 : 0; if (!k || k === side) continue; out.push(x); side = k; last = x.t; }
      if (out.length < 2) return null; const act = w.act('cross', o); act.dmg = w.claw(act, out, w.power); act.text = `${s(out.length, 'claw')}, low and high in turn`; return act;
    } },
  grab: { name: 'Grab', kind: 'hold', tell: 'A clawed note with a long tail.', counter: 'Hit it and hold it to the very end. Letting go early costs what is left of it.',
    plan(w, o) {
      const { raid } = w, g = raid.grid, h = raid.hands; let best = w.free.filter(n => n.dur >= Math.max(.6, g.beatSec * .9) && n.kind !== KIND.ROLL && !n.mates && n.lanes).sort((a, b) => b.dur - a.dur)[0];
      if (!best) {
        const len = Math.max(.9, Math.min(1.9, (o.beats ?? 2) * g.beatSec)), free = w.free.filter(n => n.lanes && n.kind !== KIND.ROLL && n.t + len < w.t1 + .3); if (!free.length) return null;
        const all = w.all, ok = free.filter(n => !all.some(x => x.tag && x.t > n.t && x.t < n.t + len + .12)); if (!ok.length) return null; const at = pick('down', ok, 1, g)[0], t = at.t, l = 1 << topLane(at.mask);
        raid.surgery.edit(t - .001, t + len + .12, raid.t, list => list.filter(n => Math.abs(n.t - t) < .002 && !n.mate).map(n => ({ ...n, lanes: l, dur: len, moved: true }))); best = w.free.find(n => Math.abs(n.t - t) < .002); if (!best || !(best.dur > .3)) return null;
      }
      const act = w.act('grab', o); act.dmg = w.claw(act, [best], w.power * (o.k ?? 1), { hold: true }); act.text = o.text || 'Hold on to the long one'; return act;
    } },
  drum: { name: 'Drum Fill', kind: 'roll', tell: 'A clawed Shred Roll with a number of strums on it.', counter: 'Hold the fret and strum it that often before it ends.',
    plan(w, o) {
      const { raid } = w, g = raid.grid, h = raid.hands; if (!h.roll) return null; const natural = w.free.find(n => n.kind === KIND.ROLL && n.dur > .35); let roll = natural;
      if (!roll) {
        const len = clamp((o.beats ?? 1) * g.beatSec, .65, 1.5); let beats = [...new Set(w.free.filter(n => g.weight(n.beat) >= .7).map(n => n.t))].filter(t => t + len < w.t1 + .05); const all = w.all; beats = beats.filter(t => !all.some(x => x.tag && x.t > t - .01 && x.t < t + len + h.gap)); if (!beats.length) return null;
        const t = beats[beats.length - 1], at = all.find(n => Math.abs(n.t - t) < .002), l = at.lanes ? at.lanes & -at.lanes : 1 << (h.lanes >> 1); raid.surgery.edit(t - .001, t + len + Math.max(.12, h.gap * .7), raid.t, () => [{ t, dur: len, lanes: l, kind: KIND.ROLL, moved: true }]); roll = w.free.find(n => Math.abs(n.t - t) < .002 && n.kind === KIND.ROLL); if (!roll) return null;
      }
      const need = Math.max(2, Math.round(roll.dur * h.roll)), act = w.act('drum', o); act.dmg = w.claw(act, [roll], w.power, { roll: need }); act.text = `Strum it ${need} times`; return act;
    } },
  cuffs: { name: 'Fret Cuffs', kind: 'lock', tell: 'One fret is chained. Its next claws are the keys.', counter: 'Hit the clawed notes on that fret. Until then notes there do no damage.',
    plan(w, o) {
      const { raid } = w; if (raid.lanes.some(l => l)) return null; const all = w.free, late = all.filter(n => n.beat > w.b0 + .1), free = late.length ? late : all, l = busiest(free);   // a key right on the bar would open the chain before anybody saw it
      if (l < 0) return null; const on = free.filter(n => n.mask >> l & 1); if (!on.length) return null;
      const list = on.slice(0, Math.min(o.n ?? 2, on.length)), act = w.act('cuffs', o); act.lane = l; act.keys = list.length; act.dmg = w.claw(act, list, w.power * .8, { key: l }); act.text = `Chains ${FRET[l]}. ${s(list.length, 'key')}`; return act;
    },
    start(raid, a) { if (a.left > 0) raid.cuff(a.lane, a); }, parry(raid, a) { if (--a.keys <= 0) raid.uncuff(a.lane); }, end(raid, a) { if (a.landed) a.foe.memo.retry = 'cuffs'; else raid.uncuff(a.lane); } },
  shield: { name: 'Shield', kind: 'shield', tell: 'A shield goes up on the bar line, with what breaks it written on it.', counter: 'Only the right kind of note bites into it. Everything else does a quarter.', calm: true,
    plan(w, o) { if (w.foe.shield > 0) return null; const kind = w.raid.shieldKind(o.by, w.b0), act = w.act('shield', o); act.by = kind; act.dmg = 0; act.text = `Shield up: ${SHIELDS[kind].text}`; return act; },
    start(raid, a) { raid.shieldUp(a.foe, a.o.k ?? 2, a.by); } },
  call: { name: 'Calls Backup', kind: 'call', tell: 'A countdown over the foe.', counter: 'Hurt it enough before the count runs out and nobody comes.', calm: true,
    plan(w, o) { const { raid } = w; if (raid.crowded()) return null; const act = w.act('call', o); act.stop = raid.output * (o.stop ?? 1.6) * raid.scale.hp; act.from = w.foe.taken; act.dmg = 0; act.text = o.text || 'Calls backup'; return act; },
    start(raid, a) { if (a.foe.taken - a.from >= a.stop) return raid.fizzle(a, 'never got through'); raid.spawn(a.o.foe || 'intern', { from: a.foe }); } },
  steal: { name: 'Pickpocket', kind: 'steal', tell: 'Claws with fingers. Swag goes, not Cover.', counter: 'Hit them. Whatever is taken falls out when the thief does.',
    plan(w, o) { const free = w.free, n = w.room(o.n ?? 3, free); if (!n) return null; const act = w.act('steal', o); w.claw(act, pick(o.pick || 'off', free, n, w.raid.grid), n * .01, { steal: o.swag ?? 3 }); act.dmg = 0; act.text = `${s(n, 'hand')} in your pocket`; return act; } },
  dim: { name: 'Lights Out', kind: 'dark', tell: 'Announced a turn ahead. Then the far end of the highway goes dark.', counter: 'Every hit lights the board for a moment, every Perfect brings the end closer.', calm: true,
    plan(w, o) { const act = w.act('dim', o); act.dmg = 0; act.text = 'The lights go at the bar'; return act; }, start(raid, a) { raid.sabotage('blackout', { from: a.foe }); } },
  quake: { name: 'Earthquake', kind: 'quake', tell: 'Announced a turn ahead. Then every downbeat shakes.', counter: 'Land a Great or better on the downbeat and your multiplier stays up.', calm: true,
    plan(w, o) { const act = w.act('quake', o); act.dmg = 0; act.text = 'The floor goes at the bar'; return act; }, start(raid, a) { raid.sabotage('earthquake', { from: a.foe }); } },
  fright: { name: 'Stage Fright', kind: 'fright', tell: 'Announced a turn ahead. Then your multiplier sticks at two.', counter: 'Fourteen hits in a row and it is over.', calm: true,
    plan(w, o) { const act = w.act('fright', o); act.dmg = 0; act.text = 'Everybody stares at you'; return act; }, start(raid, a) { raid.sabotage('stageFright', { from: a.foe }); } },
  leak: { name: 'Leak', kind: 'leak', tell: 'Announced a turn ahead. Then your Villainy drips away.', counter: 'Spend it before the bar, or plug the hole with Perfects.', calm: true,
    plan(w, o) { if (w.raid.session.villainy.meter < .2) return null; const act = w.act('leak', o); act.dmg = 0; act.text = 'Drills into your Villainy'; return act; }, start(raid, a) { raid.sabotage('venomLeak', { from: a.foe }); } },
  bomb: { name: 'Whammy Bomb', kind: 'bomb', tell: 'Announced a turn ahead, then a burning fuse on the whammy bar.', counter: 'Pump the bar six times before the fuse is gone.',
    plan(w, o) { const { raid } = w; if (raid.session.fx.on.whammyBomb || raid.bomb || w.t0 + POWERS.whammyBomb.duration + 1 > raid.lastNoteT) return null;   // the fuse is always given in full
      const act = w.act('bomb', o); act.dmg = w.power * (o.k ?? 1); act.text = 'A bomb for your whammy bar'; act.manual = true; return act; },
    start(raid, a) { if (raid.sabotage('whammyBomb', { from: a.foe }) !== true) return raid.fizzle(a, 'fizzled out'); a.boomAt = raid.session.fx.on.whammyBomb?.until ?? 0; raid.bomb = a; } },
  patch: { name: 'Gaffer Tape', kind: 'patch', tell: 'One small claw, and a line to whoever is being patched up.', counter: 'Hit the claw and the tape snaps.',
    plan(w, o) {
      const { raid } = w, hurt = raid.foes.filter(f => !f.gone && f.hp < f.max * .85).sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; if (!hurt) return null; const free = w.free, n = Math.min(o.n ?? 1, free.length); if (!n) return null;
      const act = w.act('patch', o); act.dmg = w.claw(act, pick('down', free, n, raid.grid), w.power * .5); act.target = hurt; act.text = `Patches up ${hurt === w.foe ? 'itself' : hurt.name}`; return act;
    },
    end(raid, a) { if (a.landed && !a.target.gone) raid.mend(a.target, a.target.max * (a.o.heal ?? .2), a.foe); } },
  review: { name: 'Review', kind: 'review', tell: 'A bracket over a whole passage, with the number of misses it forgives.', counter: 'Stay under that number and it never gets printed.',
    plan(w, o) {
      const { raid } = w; let free = w.free.filter(n => n.kind !== KIND.ROLL); if (free.length < 3) return null; free = free.slice(0, 14); const act = w.act('review', o); act.allow = Math.max(o.allow ?? 0, Math.floor(free.length * (o.slack ?? .1))); act.missed = 0;
      for (const n of free) raid.claw(n, act, { dmg: 0, review: true }); act.dmg = Math.min(w.power * (o.k ?? 1.2), w.cap * 1.7); act.text = act.allow ? `Forgives ${s(act.allow, 'miss')}` : 'Forgives nothing'; raid.surgery.retag(w.t0, w.t1, raid.t); return act;
    } },
  replay: { name: 'Playback', kind: 'echo', tell: 'One claw, plus one for each note you missed in the last two turns.', counter: 'The cleaner you played, the less there is to throw back at you.',
    plan(w, o) { const { raid } = w, free = w.free, m = Math.min(o.max ?? 5, raid.missedSince(w.raid.beat - raid.grid.unit * 2)), n = Math.min(free.length, 1 + m); if (!n) return null; const act = w.act('replay', o); act.dmg = w.claw(act, pick('every', free, n, raid.grid), w.power * (.34 * n)); act.text = m ? `Plays back your ${s(m, 'miss')}` : 'Has almost nothing on you'; return act; } },
  gaps: { name: 'Fills The Gaps', kind: 'claws', tell: 'New clawed notes on the beat wherever the song leaves room.', counter: 'They are always on the beat. Keep your foot tapping.',
    plan(w, o) {
      const { raid } = w, before = new Set(w.free.map(n => n.t.toFixed(3))), want = w.room(o.n ?? 3, w.free) || o.n || 3; w.fill(want); let list = w.free.filter(n => !before.has(n.t.toFixed(3))); if (list.length < 2) list = pick('off', w.free, Math.min(want, w.free.length), raid.grid); if (!list.length) return null;
      const act = w.act('gaps', o); act.dmg = w.claw(act, list, w.power); act.text = 'Fills every silence'; return act;
    } },
  copy: { name: 'Copycat', kind: 'copy', tell: 'Your last bar comes back, moved one fret over. The claws sit on its strong beats.', counter: 'Play what you just played, one fret along.',
    plan(w, o) {
      const { raid } = w, g = raid.grid, past = raid.played(raid.beat - g.unit, raid.beat).filter(m => single(m)); if (past.length < 3) return null; const n = raid.hands.lanes, dir = past.some(m => m >> (n - 1) & 1) ? -1 : 1; let i = 0;
      const line = past.map(m => { const l = topLane(m) + dir; return 1 << (l < 0 ? 1 : l >= n ? n - 2 : l); });
      w.edit(list => list.map(x => { if (x.tag || x.mate || x.kind === KIND.ROLL || !single(x.lanes) || list.some(y => y.mate && y.t === x.t)) return x; return { ...x, lanes: line[i++ % line.length], moved: true }; })); const free = w.free, k = w.room(o.n ?? 3, free); if (!k) return null;
      const act = w.act('copy', o); act.dmg = w.claw(act, pick('down', free, k, g), w.power); act.text = 'Your last bar, one fret over'; return act;
    } },
  rewire: { name: 'Rewired', kind: 'rewire', tell: 'From the announced bar on the frets trade places, visible all the way down.', counter: 'Read, do not remember.',
    plan(w, o) {
      const { raid } = w, part = w.all.filter(n => !n.mate); if (part.length < 3) return null; const perm = shufflePerm(part.map(n => ({ t: n.t, lanes: n.lanes })), w.r); w.edit(list => list.map(n => ({ ...n, lanes: permuteMask(n.lanes, perm), moved: true }))); const free = w.free, k = w.room(o.n ?? 2, free); if (!k) return null;
      const act = w.act('rewire', o); act.dmg = w.claw(act, pick('down', free, k, raid.grid), w.power * .8); act.text = 'Your frets trade places'; return act;
    } },
  extra: { name: 'Overtime', kind: 'denser', tell: 'More notes than the song asked for. The new ones have claws.', counter: 'The old line is still in there. The extras are damage for you, too.',
    plan(w, o) {
      const { raid } = w, up = neighbour(raid.chart, raid.track, raid.difficulty, 1), have = w.all; if (have.length < 2) return null; const lim = (1 << raid.hands.lanes) - 1; let add;
      if (up) add = fold(raid.sources.cut({ track: raid.track, difficulty: up }, w.t0, w.t1, raid.hands), raid.hands.lanes).filter(n => n.kind !== KIND.ROLL && have.every(h => Math.abs(h.t - n.t) > raid.hands.gap * .95 && !(h.t < n.t && h.t + h.dur > n.t - .02)));
      else add = raid.surgery.read(w.t0, w.t1).filter(n => single(n.lanes) && !n.tag && !n.mate && n.dur === 0 && n.kind !== KIND.ROLL).filter((n, i) => i % 2 === 0).map(n => ({ ...n, lanes: widen(n.lanes, raid.hands.lanes) & lim, kind: KIND.STRUM, moved: true }));
      const k = Math.min(add.length, Math.round((o.n ?? 4) * w.units)); if (!k) return null; add = pick('every', add, k, raid.grid).map(n => ({ ...n, dur: 0, kind: KIND.STRUM, fresh: up ? true : undefined, moved: true })); const at = new Set(add.map(n => n.t));
      w.edit(l => [...l.filter(n => up || !at.has(n.t)), ...add]); const list = w.free.filter(n => at.has(n.t)); if (!list.length) return null; const act = w.act('extra', o); act.dmg = w.claw(act, list, w.power); act.text = `${s(list.length, 'extra note')}`; return act;
    } },
  charge: { name: 'Wind-Up', kind: 'heavy', tell: 'One huge claw, two turns out, with its weight written on it.', counter: 'Everything you do to the foe in the meantime takes weight off. Then hit it.', far: 1,
    plan(w, o) { const a = MOVES.slam.plan(w, { ...o, k: o.k ?? 1.7 }); if (!a) return null; a.move = 'charge'; a.name = o.name || 'Wind-Up'; a.kind = 'heavy'; a.text = 'Winds up. Hit him to take weight off'; a.weigh = w.raid.output * 5 * w.raid.scale.hp; a.from = w.foe.taken; return a; } },
  sand: { name: 'Sand In The Strings', kind: 'rust', tell: 'From the announced bar on hammer-ons turn into plain gems.', counter: 'Strum all of them.',
    plan(w, o) {
      const { raid } = w, l = w.all, soft = l.filter(n => n.kind === KIND.HOPO || n.kind === KIND.TAP); if (soft.length < 3) return null; w.edit(list => list.map(n => n.kind === KIND.HOPO || n.kind === KIND.TAP ? { ...n, kind: KIND.STRUM } : n)); const at = new Set(soft.map(n => n.t)), free = w.free, k = w.room(o.n ?? 3, free); if (!k) return null;
      const list = free.filter(n => at.has(n.t)), act = w.act('sand', o); act.dmg = w.claw(act, pick('every', list.length ? list : free, Math.min(k, list.length || free.length), raid.grid), w.power * .9); act.text = 'Hammer-ons stop working'; return act;
    } },
  snap: { name: 'Snapped String', kind: 'snap', tell: 'Announced a turn ahead. Then one fret goes dead and its notes move to the frets beside it.', counter: 'Follow the notes, or hammer that fret five times to tie the string back on.', calm: true,
    plan(w, o) { const { raid } = w, l = o.lane === 'weak' ? raid.weakLane() : busiest(w.free), lane = l >= 0 ? l : busiest(w.free); if (lane < 0) return null; const act = w.act('snap', o); act.lane = lane; act.dmg = 0; act.text = `Cuts the ${FRET[lane]} string`; return act; }, start(raid, a) { raid.sabotage('brokenString', { from: a.foe, lane: a.lane }); } },
  order: { name: 'All Together Now', kind: 'order', tell: 'A baton over the foe: on the bar everybody attacks at once.', counter: 'Thin them out before it falls, then be ready.', calm: true,
    plan(w, o) { if (w.raid.foes.filter(f => !f.gone && f !== w.foe).length < 1) return null; const act = w.act('order', o); act.dmg = 0; act.text = 'Everybody, on my mark'; return act; }, start(raid, a) { raid.rally(a.foe); } },
  mark: { name: 'Spotlight', kind: 'spot', tell: 'A cone of light on a single fret, with claws under it.', counter: 'A Perfect inside the light blinds the one behind it: it takes 50% more for a turn.',
    plan(w, o) { const a = MOVES.sweep.plan(w, { ...o, n: 2 }); if (!a) return null; a.move = 'mark'; a.kind = 'spot'; a.name = o.name || 'Spotlight'; a.blind = true; a.text = `Lights up ${FRET[a.lane]}`; return a; } },
  flash: { name: 'Flash', kind: 'flash', tell: 'One small bright claw.', counter: 'Hit it, or the far end of the highway goes dark for a while.',
    plan(w, o) { const free = w.free; if (!free.length) return null; const act = w.act('flash', o); act.dmg = w.claw(act, pick(o.pick || 'back', free, 1, w.raid.grid), w.power * .45); act.text = 'Say cheese'; act.onLand = 'blackout'; return act; } },
  bribe: { name: 'Buys A Friend', kind: 'patch', tell: 'A countdown and a price.', counter: 'Hurt it enough before the bar and the money stays where it is.', calm: true,
    plan(w, o) { const { raid } = w, other = raid.foes.find(f => !f.gone && f !== w.foe); if (!other) return null; const act = w.act('bribe', o); act.stop = raid.output * 1.6 * raid.scale.hp; act.from = w.foe.taken; act.target = other; act.dmg = 0; act.text = `Pays for ${other.name}`; return act; },
    start(raid, a) { if (a.foe.taken - a.from >= a.stop) return raid.fizzle(a, 'ran out of change'); if (!a.target.gone) { raid.mend(a.target, a.target.max * .3, a.foe); a.target.anger = (a.target.anger || 0) + .2; } } },
};
for (const id in MOVES) MOVES[id].id = id;

/** What a shield gives way to. `ok(note, hit)` says whether a played note bites, `have(notes)` whether the song offers enough of it. */
export const SHIELDS = {
  chord: { text: 'chords break it', ok: (n) => n.count > 1, have: (l) => l.filter(n => popcount5(n.lanes) > 1).length >= 3 },
  legato: { text: 'hammer-ons break it', ok: (n) => n.kind === KIND.HOPO || n.kind === KIND.TAP, have: (l) => l.filter(n => n.kind === KIND.HOPO || n.kind === KIND.TAP).length >= 5 },
  perfect: { text: 'Perfects break it', ok: (n, h) => h.acc === 'perfect', have: () => true },
  streak: { text: 'a run of eight hits breaks it', ok: (n, h) => h.streak >= 8, have: () => true },
  beat: { text: 'notes on the beat break it', ok: (n) => Math.abs(n.beat - Math.round(n.beat)) < .08, have: (l) => l.filter(n => Math.abs(n.beat - Math.round(n.beat)) < .08).length >= 4 },
};
