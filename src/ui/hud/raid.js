import { h, text, css, toggle, replay, fill } from '../core/dom.js';
import { Digits } from '../core/digits.js';
import { ic, icf } from '../screens/common.js';
import { num } from '../core/fmt.js';
import { ROOM_ICON } from '../screens/heist-offer.js';
import { ROOM_TYPES, REWARDS, HAZARDS, ALARM } from '../../dungeon/raid/index.js';
import { Mult, Tube, Slots } from './gauges.js';
import { Streak } from './players.js';
import { Status } from './status.js';
/**
 * The instruments of a Heist song. The highway shows the foes, their health, their next move and the signs over the gems; this shows what can be lost and what is
 * being decided, in words: Cover, the Alarm, the amp, the class gauge, the room, whoever is being hit, things on the floor, and every choice spelled out.
 * Same shape as PlayerHud. The raid is attached to the session after the HUD is built, so it is picked up on the first frame that has one.
 */
const LINE = { denser: 'more notes, more prizes', sparser: 'fewer notes, more claws', bass: 'the bass line' }, HAZ = Object.fromEntries(HAZARDS.map(z => [z.id, z.name])), FRETS = ['g', 'r', 'y', 'b', 'o'], LANES = ['Green', 'Red', 'Yellow', 'Blue', 'Orange'], pct = (x) => (Math.round(Math.max(0, Math.min(1, x)) * 200) / 200).toFixed(3);
const HEAD = { door: 'Pick a door', ware: 'Buy something', deal: 'Take the deal?' }, SMALL = new Set(['swag', 'cover', 'cool', 'guard', 'charge', 'star', 'power']), isBad = (fx) => fx.bad;

/** Cover, big. Damage leaves a pale trail behind, Guard lies on top in brass. */
class Cover {
  constructor() {
    this.n = new Digits(3, 'sten'); this.of = h('span'); this.word = h('span.sten', null, 'Morale'); this.shield = h('b.rc-shield', null, ic('iron_streak'), h('span')); this.pop = h('b.rc-pop.sten'); this.bar = h('i.rc-fill'); this.lag = h('i.rc-lag'); this.guard = h('i.rc-guard');
    this.el = h('div.rc.paper', null, h('div.rc-top', null, h('div.rc-w', null, this.word, this.of), this.shield, this.n.el), h('div.rc-bar', null, this.lag, this.bar, this.guard), this.pop); this.v = this.g = this.m = -1; this.k = 0;
  }
  set(cover, max, guard, safe = 0) {
    const c = Math.ceil(cover - .001), g = Math.round(guard), k = Math.ceil(safe);
    if (c !== this.v || max !== this.m) { this.v = c; this.m = max; this.n.set(c); text(this.of, `of ${Math.round(max)}`); const s = `scaleX(${pct(cover / max)})`, low = c < max * .3; css(this.bar, 'transform', s); css(this.lag, 'transform', s); toggle(this.el, 'low', low); this.rest = c <= 0 ? 'Morale is gone' : low ? 'Morale is low' : 'Morale'; if (!k) text(this.word, this.rest); }
    if (k !== this.k) { this.k = k; text(this.word, k > 0 ? `Safe for ${k}` : this.rest); toggle(this.el, 'safe', k > 0); }
    if (g !== this.g) { this.g = g; css(this.guard, 'transform', `scaleX(${pct(guard / max)})`); toggle(this.shield, 'on', g > 0); if (g > 0) text(this.shield.lastChild, g); }
  }
  say(n) { const k = Math.round(Math.abs(n)); if (!k) return; text(this.pop, (n < 0 ? '-' : '+') + k); toggle(this.pop, 'bad', n < 0); replay(this.pop, 'go'); if (n < 0) replay(this.el, 'hit'); }
}
/** Five lamps. Each one that lights is a rule that just got worse. */
class Alarm {
  constructor() { this.lamps = Array.from({ length: 5 }, () => h('i')); this.name = h('span.nowrap'); this.el = h('div.ralarm', null, ic('siren'), h('div.ral', null, this.lamps), this.name); this.v = -1; }
  set(level) { if (level === this.v) return; this.v = level; const name = ALARM[level]?.name || ''; text(this.name, name); toggle(this.name, 'long', name.length > 11); this.lamps.forEach((l, i) => toggle(l, 'on', i < level)); toggle(this.el, 'up', level > 0); if (level > 0) replay(this.lamps[level - 1], 'pop'); }
}
/** The amp fires with the power button before any power does, so it sits first and biggest. */
class Amp {
  constructor() { this.fill = h('i'); this.pic = h('span.ra-ic'); this.box = h('div.ra', null, this.fill, this.pic); this.name = h('b.nowrap'); this.id = null; }
  set(a, icon) {
    toggle(this.box, 'none', !a); if (!a) { text(this.name, ''); return; } if (a.id !== this.id) { this.id = a.id; fill(this.pic, icf(icon, 'stack')); }
    const v = pct(a.ready ? 1 : a.charge); if (v !== this.v) { this.v = v; css(this.fill, 'transform', `scaleY(${v})`); } toggle(this.box, 'ready', a.ready); toggle(this.name, 'ready', a.ready); text(this.name, a.ready ? 'Power button!' : a.name);
  }
}
/** How it ended, stamped over the neck once no note matters any more: the arrest or the getaway. */
class Shout {
  constructor() { this.big = h('div.disp'); this.small = h('div.rs-s'); this.el = h('div.hb.rshout', { hidden: true }, this.big, this.small); }
  say(big, small, cls, hold) { text(this.big, big); text(this.small, small || ''); this.el.className = `hb rshout ${cls} ${hold ? 'hold' : ''}`; this.el.hidden = false; replay(this.el, 'go'); }
}
/** Seconds in which nothing can land: two bars down the edges of the screen, seen without looking away from the notes. */
class Mercy {
  constructor() { this.a = h('i'); this.b = h('i'); this.el = h('div.hb.rmercy', { hidden: true }, this.a, this.b); this.full = 8; this.v = ''; }
  start(seconds) { this.full = Math.max(1, seconds); }
  set(left) { const on = left > 0; if (this.el.hidden === on) this.el.hidden = !on; if (!on) return; const v = `scaleY(${pct(left / this.full)})`; if (v !== this.v) { this.v = v; css(this.a, 'transform', v); css(this.b, 'transform', v); } }
}
/** Doors, wares and deals as sentences, in fret order, for as long as the question is open. */
class Choice {
  constructor() { this.title = h('b.sten'); this.left = h('span'); this.list = h('div.rq-list'); this.el = h('div.rq', { hidden: true }, h('div.rq-h', null, this.title, this.left), this.list); this.o = null; }
  set(c, swag) {
    if ((c?.options || null) !== this.o) { this.o = c?.options || null; this.el.hidden = !c; if (c) { text(this.title, HEAD[c.kind]); this.rows = c.options.map(o => ({ o, el: this.#row(c.kind, o) })); fill(this.list, this.rows.map(r => r.el)); replay(this.el, 'in'); } }
    if (!c) return; text(this.left, c.inBeats > 1.2 ? `in ${Math.ceil(c.inBeats)} beats` : 'now'); if (c.kind === 'ware') for (const r of this.rows) toggle(r.el, 'poor', r.o.price > swag);
  }
  #row(kind, o) {
    const s = o.sign, chip = h('i.rq-fret', { style: `--c:var(--${FRETS[o.lane]})` });
    if (kind === 'door') { const sub = [REWARDS[s.reward]?.name, s.hazard && HAZ[s.hazard], LINE[s.notes]].filter(Boolean).join(', '); return h('div.rq-o', null, chip, ic(ROOM_ICON[s.type] || 'question'), h('div.rq-t', null, h('b.nowrap', null, ROOM_TYPES[s.type]?.name || 'No idea'), h('span', null, sub)), h('span.dng', null, [1, 2, 3].map(i => ic('skull', i <= s.danger ? 'on' : '')))); }
    return h('div.rq-o', null, chip, icf(o.icon, kind === 'deal' ? 'contract' : 'bag'), h('div.rq-t', null, h('b.nowrap', null, o.name), h('span', null, kind === 'deal' ? `${o.gift} ${o.price}` : o.text)), kind === 'ware' ? h('b.rq-p', null, o.price) : null);
  }
}
/** Where you are, who you are hitting, what is falling. */
class Room {
  constructor() {
    this.pic = h('span.rr-ic'); this.name = h('b.sten.nowrap'); this.n = h('span.dim'); this.note = h('p'); this.lockFill = h('i'); this.lockText = h('span'); this.lock = h('div.rr-lock', { hidden: true }, h('div.rr-bar', null, this.lockFill), this.lockText); this.card = h('div.rr', { hidden: true }, h('div.rr-h', null, this.pic, h('div', null, this.name, this.n)), this.note, this.lock);
    this.who = h('b.nowrap'); this.what = h('p'); this.foe = h('div.rf', { hidden: true }, this.who, this.what); this.drops = Array.from({ length: 2 }, () => { const d = { ic: h('span.rd-ic'), name: h('b.nowrap'), left: h('span'), id: null }; d.el = h('div.rd', { hidden: true }, d.ic, d.name, d.left); return d; }); this.i = -9; this.t = undefined;
  }
  set(st, foe) {
    const r = st.room, l = r.lock;
    if (r.i !== this.i || r.name !== this.nm) { this.i = r.i; this.nm = r.name; this.card.hidden = r.i < 0 || !r.type; if (r.type) { const T = ROOM_TYPES[r.type]; fill(this.pic, ic(ROOM_ICON[r.type] || 'door')); text(this.name, r.name); text(this.n, `${T.name}, ${r.i + 1} of ${r.n}`); toggle(this.card, 'haz', !!r.hazard); text(this.note, r.hazard ? `${r.hazard.name}. ${r.hazard.text}` : r.type === 'corridor' ? '' : T.text); replay(this.card, 'in'); } }
    if (!!l !== this.has) { this.has = !!l; this.lock.hidden = !l; toggle(this.card, 'locked', !!l); }
    if (l && (l.hit !== this.hit || l.open !== this.open || l.lost !== this.lost || l.need !== this.need)) { this.hit = l.hit; this.open = l.open; this.lost = l.lost; this.need = l.need; css(this.lockFill, 'transform', `scaleX(${pct(l.hit / Math.max(1, l.need))})`); text(this.lockText, l.open ? 'It is open' : l.lost ? 'It stays shut' : `${Math.max(0, l.need - l.hit)} more to crack it`); }
    if ((foe?.uid ?? null) !== this.uid) { this.uid = foe?.uid ?? null; this.foe.hidden = !foe; if (foe) { text(this.who, foe.name); text(this.what, foe.counter || foe.text || ''); toggle(this.foe, 'big', !!(foe.elite || foe.boss)); } } // who, and how to beat them; the medal on the neck has the rest
    for (let i = 0; i < 2; i++) { const d = st.drops[i], e = this.drops[i]; if ((d?.id ?? null) !== e.id) { e.id = d?.id ?? null; e.el.hidden = !d; if (d) { fill(e.ic, icf(d.icon, 'bag')); text(e.name, d.name); replay(e.el, 'in'); } } if (d) text(e.left, d.left === 1 ? 'one more note' : `${d.left} notes`); }
  }
}

export class RaidHud {
  constructor(session, { powers, hint, say, hush, told }) {
    this.s = session; this.say = say; this.hush = hush; this.told = told; this.noFail = true; this.raid = null; this.off = null; this.shown = -1; this.warned = -99; this.t = 0;
    this.mult = new Mult(); this.streak = new Streak(); this.swag = new Digits(6, 'sten'); this.tube = new Tube(hint); this.slots = new Slots(powers); this.cover = new Cover(); this.alarm = new Alarm(); this.amp = new Amp(); this.room = new Room(); this.choice = new Choice(); this.shout = new Shout(); this.mercy = new Mercy(); this.met = new Set(); this.bad = new Status(powers, { rows: 2, filter: isBad }); this.good = new Status(powers, { rows: 2, filter: fx => !fx.bad });
    this.gName = h('span.nowrap'); this.gVal = h('b'); this.gFill = h('i'); this.gauge = h('div.rg', { hidden: true }, this.gName, h('div.rg-bar', null, this.gFill), this.gVal);
    this.main = h('div.hb.hleft', null, h('div.hl-top', null, h('div.hl-side', null, this.streak.el), this.mult.el), h('div.hl-score.rswag', null, ic('bag'), this.swag.el), this.gauge);
    this.kit = h('div.hb.hright.rkit', null, h('div.rk-row', null, this.amp.box, h('div.rk-pow', null, this.amp.name, this.slots.el)), this.tube.el, this.alarm.el, this.cover.el);
    this.info = h('div.hb.rinfo', null, this.room.card, this.room.foe, this.room.drops.map(d => d.el), h('i.grow'), this.bad.el); this.ask = h('div.hb.rask', null, this.choice.el, h('i.grow'), this.good.el); this.boxes = [this.main, this.kit, this.info, this.ask, this.mercy.el, this.shout.el];
  }
  #bind(raid) {
    this.raid = raid; const a = raid.state.amp; this.ampIcon = a && (raid.run?.items?.find?.(i => i.id === a.id)?.icon || a.icon || a.id); this.off = raid.on('*', (e, type) => this.#on[type || e.type]?.(e));
  }
  /** What gets shouted, one line at a time, over the foes. */
  #on = {
    roomEnter: (e) => { const T = ROOM_TYPES[e.room]; if (e.hazard) this.say({ big: e.hazard.name, small: e.hazard.text, icon: 'trap', cls: 'red', rank: 3, key: 'room', dur: 2.6 }); else if (e.room !== 'corridor') this.say({ big: T.name, small: T.text, icon: ROOM_ICON[e.room], rank: 2, key: 'room', dur: 2.2 }); },
    doors: () => { if (this.told.doors++ < 3) this.say({ big: 'Doors ahead', small: 'Hold the fret of the one you want and strum', icon: 'door', rank: 2, key: 'ask', dur: 2.4 }); },
    foeSpawn: (e) => { if (e.elite || e.boss) { const f = this.raid.foes.find(x => x.uid === e.uid); this.say({ big: e.name, small: f?.counter || f?.text || '', cls: 'red', rank: 4, key: 'foe', dur: 2.6 }); } else if (this.told.claw++ < 1) this.say({ big: 'Company', small: 'Marked notes are attacks. Play them to hit back', cls: 'red', rank: 3, key: 'foe', dur: 3 }); },
    phase: (e) => { if (e.phase > 0 || e.revived) this.say({ big: e.name, small: e.line || '', cls: 'red', rank: 5, key: 'foe', dur: 2.2 }); },
    foeDown: (e) => { if (e.elite || e.boss) this.say({ big: `${e.name}: down`, cls: 'brass', icon: 'skull', rank: 4, key: 'foe', dur: 1.8 }); },
    vaultOpen: (e) => this.say({ big: e.perfect ? 'Cracked, every note' : 'Cracked', icon: 'vault', cls: 'brass', rank: 4, key: 'room', dur: 1.7 }),
    vaultLost: () => this.say({ big: 'It stays shut', cls: 'quiet', icon: 'lock', key: 'room', dur: 1.3 }),
    dropFalls: (e) => { if (this.told.drop++ < 3) this.say({ big: e.drop.name, small: 'Hit the marked notes and it is yours', icon: e.drop.icon, cls: 'brass', rank: 2, key: 'drop', dur: 2 }); },
    drop: (e) => { if (!e.grabbed) this.say({ big: `${e.drop.name} slips away`, cls: 'quiet', key: 'drop', dur: 1.2 }); else if (!SMALL.has(e.drop.kind)) this.say({ big: `Got ${e.drop.name}`, icon: e.drop.icon, cls: 'brass', rank: 3, key: 'drop', dur: 1.7 }); },
    ampReady: (e) => { if (this.told.amp++ < 4) this.say({ big: `${e.name} is ready`, small: 'Power button', cls: 'brass', rank: 3, key: 'amp', dur: 1.8 }); },
    ampFired: (e) => this.say({ big: e.name, cls: 'brass', rank: 3, key: 'amp', dur: 1 }),
    alarm: (e) => { if (e.up) this.say({ big: e.name, small: e.text, icon: 'siren', cls: 'red', rank: 4, key: 'alarm', dur: 2.6 }); },
    limelight: (e) => { if (e.lane >= 0 && this.told.lit++ < 2) this.say({ big: 'Limelight', small: 'Stay on the lit fret', rank: 3, key: 'lit' }); },
    shrine: (e) => { if (e.deal) this.say({ big: `Signed: ${e.name}`, small: e.price, icon: 'contract', cls: 'red', rank: 3, key: 'ask', dur: 2.4 }); },
    ware: (e) => this.say(e.bought ? { big: `Bought ${e.ware.name}`, icon: e.ware.icon, cls: 'brass', rank: 3, key: 'ask' } : { big: 'Not enough swag', cls: 'quiet', key: 'ask' }),
    coverLost: (e) => { this.cover.say(-e.amount); const s = this.raid.state; if (e.lethal || s.cover <= 0 || s.cover > s.coverMax * .25 || this.t - this.warned < 14) return; this.warned = this.t; this.say({ big: 'Morale is almost gone', small: 'Play the marked ones, let the others go', cls: 'red', rank: 4, key: 'cover', dur: 2.2 }); },
    lastChance: (e) => { this.hush(); this.mercy.start(e.seconds); this.safe = true; this.say({ big: 'Last chance', small: `Nothing can hurt you for ${e.seconds} seconds`, cls: 'red loud', face: 'disp', rank: 8, key: 'cover', dur: 2.8 }); },
    foeFollows: (e) => { if (this.told.follow++ < 3) this.say({ big: `${e.name} followed you`, small: 'Leave nobody standing', icon: 'door', cls: 'red', rank: 2, key: 'follow', dur: 2 }); },
    doorChosen: (e) => { if (!e.chosen) this.say({ big: 'The worst door opens', small: 'Nobody picked one', icon: 'door', cls: 'red', rank: 3, key: 'ask', dur: 1.8 }); },
    reaction: (e) => { if (!e.name || this.met.has(e.id)) return; this.met.add(e.id); this.say({ big: e.name, icon: 'flask', cls: 'brass', rank: 1, key: 'react', dur: 1.1 }); },
    roomClear: (e) => { if (e.clean && this.told.clean++ < 3) this.say({ big: 'Not a scratch', small: 'A clean room calms the Alarm', cls: 'quiet', rank: 1, key: 'clean', dur: 1.4 }); },
    laneLock: (e) => { if (this.told.lock++ < 2) this.say({ big: `${LANES[e.lane]} is chained`, small: 'Play the marked notes on that fret to break it', icon: 'lock', cls: 'red', rank: 3, key: 'lock', dur: 2 }); },
    heal: (e) => { if (e.amount >= 1) this.cover.say(e.amount); },
    busted: (e) => { this.hush(); this.shout.say('Split up', e.by ? `by ${e.by.replace(': ', ', with ')}` : '', 'red', true); },
    cleared: (e) => { if (e.cleared) { this.hush(); this.shout.say('Clean away', '', 'brass'); } },
  };
  update(dt, t) {
    const s = this.s.state; this.t = t; this.mult.set(s, this.s); this.streak.set(s.streak); this.tube.set(s); this.slots.set(s.powers); this.bad.set(s.active, null, 0, t); this.good.set(s.active, null, 0, t);
    if (!this.raid) { if (!this.s.raid) return; this.#bind(this.s.raid); }
    const st = this.raid.state, w = Math.max(0, Math.floor(st.swag)), g = st.gauge; let foe = null;
    if (w !== this.shown) { const gap = w - this.shown; this.shown = this.shown < 0 || Math.abs(gap) < 4 ? w : this.shown + Math.sign(gap) * Math.ceil(Math.abs(gap) * Math.min(1, dt * 12)); this.swag.set(num(this.shown)); }
    const left = st.lastChance?.left || 0; this.mercy.set(left); if (this.safe && !left) { this.safe = false; if (st.cover > 0 && !st.over) this.say({ big: 'They can hit you again', small: 'Every marked one counts now', cls: 'red', rank: 5, key: 'cover', dur: 1.8 }); }
    this.cover.set(st.cover, st.coverMax, st.guard, left); this.alarm.set(st.alarmLevel ?? Math.floor(st.alarm)); this.amp.set(st.amp, this.ampIcon); this.choice.set(st.choice, st.swag); for (const f of this.raid.foes) if (f.uid === st.target && !f.gone) foe = f; this.room.set(st, foe); toggle(this.info, 'busy', s.active.some(isBad));
    if (g) { if (this.gauge.hidden) { this.gauge.hidden = false; text(this.gName, g.name); } css(this.gFill, 'transform', `scaleX(${pct(g.value / g.max)})`); text(this.gVal, Math.round(g.value)); toggle(this.gauge, 'full', g.value >= g.max); }
  }
  lost() { replay(this.main, 'jolt'); }
  dispose() { this.off?.(); this.off = null; }
}
