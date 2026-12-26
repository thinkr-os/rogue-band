import { STATUS } from './contract.js';
import { KIND } from '../../core/types.js';
import { aim, attacked, count, cover, dmg, every, foes, frozen, isNote, living, noteBoost, nth, offBeat, others, pct, perfect, slammed, st, swag, weakest } from './kit.js';
/**
 * Parts: pickup (how attacks work), whammy (what bending a held note does), strum bar (strums, rolls, hammer-ons), amp (the big red button),
 * strap (defence and economy). `v` holds numbers for common → legendary. make(v, w) returns the hooks. Amps have `hits`: how many notes fill them.
 */
const p = (slot, id, name, icon, tags, v, text, flavor, make, extra = {}) => ({ kind: 'part', slot, id, name, icon, tags, v, text, flavor, make, ...extra });

const PICKUPS = [
  p('pickup', 'single_coil', 'Single Coil', 'coil', ['solo'], { up: [.3, .42, .56, .75], down: .35 }, v => `Single notes do ${pct(v.up)} more damage, chords ${pct(v.down)} less.`, 'One wire. One note. One victim at a time.',
    v => ({ modDamage: (api, c) => noteBoost(c, count(c) > 1 ? 1 - v.down : 1 + v.up) })),
  p('pickup', 'humbucker', 'Humbucker', 'twin', ['chord', 'crowd'], { k: [.6, .75, .9, 1.2], down: .15 }, v => `Chords also hit every other foe for ${pct(v.k)} of their damage. Single notes do ${pct(v.down)} less.`, 'Twice the coil, half the apology.',
    v => ({ modDamage: (api, c) => count(c) > 1 ? undefined : noteBoost(c, 1 - v.down), hit: (api, c) => { if (count(c) > 1) for (const f of others(api, c.foe)) api.damage(f, c.damage * v.k, { source: 'humbucker' }); } })),
  p('pickup', 'splitter', 'Coil Splitter', 'fork', ['crowd'], { k: [.3, .4, .52, .7] }, v => `Every hit also strikes the weakest other foe for ${pct(v.k)} of its damage.`, 'Sharing is caring. Caring is a weakness. Share anyway.',
    v => ({ hit: (api, c) => { const o = weakest(others(api, c.foe)); if (o) api.damage(o, c.damage * v.k, { source: 'splitter' }); } })),
  p('pickup', 'needle', 'Needle Drop', 'needle', ['perfect'], { up: [.4, .52, .68, .9], down: .4 }, v => `Perfects do ${pct(v.up)} more damage. Everything else does ${pct(v.down)} less.`, 'It only skips if you do.',
    v => ({ modDamage: (api, c) => noteBoost(c, perfect(c) ? 1 + v.up : 1 - v.down) })),
  p('pickup', 'kick_drum', 'Kick Drum Pickup', 'drum', ['beat'], { up: [.4, .52, .68, .9], down: .15 }, v => `Notes on the beat do ${pct(v.up)} more damage, notes off the beat ${pct(v.down)} less.`, 'Wired straight into the floor. And your neighbour.',
    v => ({ modDamage: (api, c) => noteBoost(c, offBeat(c.note?.beat ?? api.beat) < .12 ? 1 + v.up : 1 - v.down) })),
  p('pickup', 'syncopator', 'Syncopator', 'skip', ['beat', 'shred'], { up: [.55, .72, .95, 1.3], down: .15 }, v => `Notes between the beats do ${pct(v.up)} more damage, notes on the beat ${pct(v.down)} less.`, 'Late is a lifestyle.',
    v => ({ modDamage: (api, c) => noteBoost(c, offBeat(c.note?.beat ?? api.beat) < .12 ? 1 - v.down : 1 + v.up) })),
  p('pickup', 'ghost_coil', 'Ghost Coil', 'ghost', ['echo'], { k: [.18, .24, .32, .42] }, v => `At the start of every bar, ${pct(v.k)} of the damage your notes did in the last bar is done again to whoever is in front.`, 'It remembers the last owner. Fondly.',
    v => ({ hit(api, c, self) { self.sum = (self.sum || 0) + (c.damage || 0); }, bar(api, c, self) { const n = (self.sum || 0) * v.k; self.sum = 0; const f = aim(api, {}); if (f && n >= 1) api.damage(f, n, { source: 'ghost_coil', element: 'echo' }); } })),
  p('pickup', 'contact_mic', 'Contact Mic', 'mic', ['rune'], { n: [4, 3, 3, 2], x: [1, 1, 2, 2] }, v => `Every ${ord(v.n)} hit also sets off the rune one fret lower${v.x > 2 ? `, ${v.x} times` : v.x > 1 ? ', twice' : ''}. From green it reaches round to orange.`, 'Tape it to anything. Tape it to him.',
    (v, w) => ({ hit(api, c, self) { if (!c.lanes || !nth(self, 'hit', v.n)) return; const top = 31 - Math.clz32(c.lanes); w.strike(api, (top + 4) % 5, c, v.x); } })),
];

const WHAMMIES = [
  p('whammy', 'bellows', 'Bellows', 'bellows', ['sustain', 'burn'], { n: [1, 2, 3, 4] }, v => `Every beat you bend a held note adds ${v.n} Burn to the target, and to every foe already burning.`, 'Blow gently. That was a joke.',
    v => ({ sustainTick(api, c) { if (!c.whammy) return; const t = aim(api, c); for (const f of foes(api)) if (f === t || st(f, 'burn')) api.status(f, 'burn', v.n); } })),
  p('whammy', 'riot_bar', 'Riot Bar', 'shield', ['sustain', 'guard'], { n: [1, 1, 1, 2], max: [3, 4, 6, 8] }, v => `Every beat you bend a held note gives ${v.n} Guard, until you have ${v.max}.`, 'Property of the police. Was.',
    v => ({ sustainTick(api, c) { const g = +api.state?.guard || 0; if (c.whammy && g < v.max) api.guard(Math.min(v.n, v.max - g)); } })),
  p('whammy', 'slow_cannon', 'Slow Cannon', 'cannon', ['sustain'], { dmg: [55, 75, 100, 140] }, v => `Every beat you bend a held note loads a shell. Hold it to the end and they all go off for ${v.dmg} each. Let go early and they are wasted.`, 'Patience, with a fuse.',
    v => ({ sustainTick(api, c, self) { if (c.whammy) self.shells = Math.min(12, (self.shells || 0) + 1); }, sustainEnd(api, c, self) { const n = self.shells || 0; self.shells = 0; const f = aim(api, c); if (c.complete && n && f) api.damage(f, dmg(v.dmg) * n, { source: 'slow_cannon' }); } })),
  p('whammy', 'siphon', 'Siphon', 'straw', ['sustain', 'blood'], { every: [4, 3, 3, 2], max: [2, 2, 3, 3] }, v => `Every ${ord(v.every)} beat you bend a held note heals 1 Cover, up to ${v.max} per room.`, 'With a little umbrella in it.',
    v => ({ roomEnter(api, c, self) { self.got = 0; }, sustainTick(api, c, self) { if (c.whammy && (self.got || 0) < v.max && cover(api) < (api.state?.coverMax ?? 100) && nth(self, 'bend', v.every)) { self.got = (self.got || 0) + 1; api.heal(1); } } })),
  p('whammy', 'detuner', 'Detuner', 'spiral', ['sustain', 'frost', 'crowd'], { every: [4, 3, 2, 1], n: 1 }, v => `Every ${v.every > 1 ? ord(v.every) + ' ' : ''}beat you bend a held note adds ${v.n} Frost to every foe.`, 'Down, down, down. Colder.',
    v => ({ sustainTick(api, c, self) { if (c.whammy && nth(self, 'bend', v.every)) for (const f of foes(api)) api.status(f, 'frost', v.n); } })),
  p('whammy', 'dive_bomb', 'Dive Bomb', 'bomb', ['crowd'], { dmg: [45, 60, 80, 120], bars: 2 }, v => `Slam the bar while no note is held and every foe takes ${v.dmg} damage, once every ${v.bars} bars.`, 'Wheeeeeee.',
    v => ({ whammy(api, c, self) { if (slammed(self, api, c) && foes(api).length && every(self, 'dive', api, v.bars * (api.build?.wiring?.perBar || 4))) for (const f of foes(api)) api.damage(f, dmg(v.dmg), { source: 'dive_bomb' }); } })),
  p('whammy', 'snake_charmer', 'Snake Charmer', 'snake', ['sustain', 'star'], { x: [.02, .028, .036, .05] }, v => `Every beat you bend a held note gives ${+(v.x * 100).toFixed(1)}% Villainy, inside a phrase or not.`, 'It comes out of the basket when you are at your worst.',
    v => ({ sustainTick(api, c) { if (c.whammy) api.star(v.x); } })),
];

const STRUMS = [
  p('strum', 'ratchet', 'Ratchet', 'ratchet', ['combo'], { n: [8, 7, 6, 5], k: [2, 2.2, 2.4, 2.8] }, v => `Every ${ord(v.n)} note in a row hits for ${v.k} times its damage. A miss starts the count again.`, 'Click. Click. Click. Regret.',
    v => ({ modDamage(api, c, self) { if (isNote(c) && ((self.n || 0) + 1) % v.n === 0) return c.n * v.k; }, hit(api, c, self) { self.n = (self.n || 0) + 1; }, miss(api, c, self) { self.n = 0; } })),
  p('strum', 'butter', 'Buttered Bar', 'butter', ['shred'], { up: [.2, .25, .32, .42], max: [1.2, 1.5, 1.9, 2.5] }, v => `Each hammer-on or tap in a row does ${pct(v.up)} more than the one before, up to ${pct(v.max)}. The next strummed note gets the whole bonus, then it starts over.`, 'Salted.',
    v => ({ modDamage(api, c, self) { if (isNote(c) && self.k) return c.n * (1 + self.k); }, hit(api, c, self) { const k = c.note?.kind; self.k = k === KIND.HOPO || k === KIND.TAP ? Math.min(v.max, (self.k || 0) + v.up) : 0; }, miss(api, c, self) { self.k = 0; } })),
  p('strum', 'jackhammer', 'Jackhammer', 'hammer', ['shred', 'roll'], { dmg: [14, 19, 26, 36] }, v => `Every strum of a Shred Roll hits the target for ${v.dmg}. Every ${ord(4)} one sets off the runes on that fret.`, 'Road works. All night. Your road.',
    (v, w) => ({ rollTick(api, c, self) { const f = aim(api, c); if (!f || !every(self, 'tick', api, .08)) return; api.damage(f, dmg(v.dmg), { source: 'jackhammer' }); if (nth(self, 'roll', 4) && c.note) for (let l = 0; l < 5; l++) if (c.note.lanes >> l & 1) w.strike(api, l, { ...c, lanes: c.note.lanes, damage: dmg(v.dmg), count: 1, foe: aim(api, c) }); } })),
  p('strum', 'crowbar', 'Crowbar', 'crowbar', ['open', 'chord'], { k: [1.4, 1.8, 2.3, 3] }, v => `The first note after a beat and a half of rest, and every open strum, does ${pct(v.k)} more damage.`, 'Opens doors, cases and conversations.',
    v => ({ modDamage(api, c, self) { const b = c.note?.beat ?? api.beat; if (isNote(c) && (!c.lanes || b - (self.last ?? -9) >= 1.48)) return c.n * (1 + v.k); }, hit(api, c, self) { self.last = c.note?.beat ?? api.beat; }, miss(api, c, self) { self.last = c.note?.beat ?? api.beat; } })),
  p('strum', 'felt_bar', 'Felt Bar', 'slipper', ['alarm', 'guard'], { n: [3, 5, 8, 14], g: [1, 1, 2, 2] }, v => `The first ${v.n} stray strums in each room do not raise the Alarm, and a room without any gives ${v.g} Guard at the end.`, 'For burglars with rhythm.',
    v => ({ roomEnter(api, c, self) { self.stray = 0; }, overstrum(api, c, self) { self.stray = (self.stray || 0) + 1; }, modAlarm: (api, c, self) => c.why === 'stray' && c.n > 0 && (self.stray || 0) < v.n ? 0 : undefined, roomClear(api, c, self) { if (!self.stray) api.guard(v.g); } })),
  p('strum', 'metronome', 'Metronome Bar', 'metronome', ['perfect', 'combo'], { up: [.03, .04, .05, .07], max: [.45, .6, .8, 1.1] }, v => `Each Perfect in a row adds ${pct(v.up)} damage, up to ${pct(v.max)}. Any other hit halves the bonus, a miss ends it.`, 'Tick. Tock. Tick. Threat.',
    v => ({ modDamage: (api, c, self) => self.k ? noteBoost(c, 1 + self.k) : undefined, hit(api, c, self) { self.k = perfect(c) ? Math.min(v.max, (self.k || 0) + v.up) : (self.k || 0) / 2; }, miss(api, c, self) { self.k = 0; } })),
  p('strum', 'double_pick', 'Double Pick', 'picks', ['rune'], { n: [5, 4, 3, 2] }, v => `Every ${ord(v.n)} strummed note sets its runes off a second time. Hammer-ons and taps do not count.`, 'One for each face.',
    (v, w) => ({ hit(api, c, self) { const k = c.note?.kind; if (!c.lanes || k === KIND.HOPO || k === KIND.TAP || !nth(self, 'pick', v.n)) return; for (let l = 0; l < 5; l++) if (c.lanes >> l & 1) w.strike(api, l, c); } })),
];

/** fire(api, v, w, self) is what the power button does. */
const amp = (id, name, icon, tags, hits, v, text, flavor, fire, more = {}) => p('amp', id, name, icon, tags, v, text, flavor, null, { hits, fire, more });
const span = (api, self, bars) => { self.until = api.beat + bars * (api.build?.wiring?.perBar || 4); };
const AMPS = [
  amp('blast_furnace', 'Blast Furnace', 'furnace', ['burn', 'crowd'], [64, 60, 56, 50], { k: [18, 22, 27, 34], n: [6, 7, 8, 10] }, v => `Every foe takes ${v.k} damage for each point of Burn on it, and half of the Burn goes out. Foes that are not burning take ${v.n} Burn.`, 'Rated for pizza and arson.',
    (api, v, w) => { for (const f of foes(api)) { const b = st(f, 'burn'); if (!b) { api.status(f, 'burn', v.n); continue; } w.spend(api, f, 'burn', Math.ceil(b / 2)); api.damage(f, dmg(v.k) * b, { source: 'blast_furnace', element: 'ember' }); } }),
  amp('walk_in_freezer', 'Walk-In Freezer', 'freezer', ['frost', 'crowd'], [72, 66, 60, 52], { n: STATUS.frost.at, dmg: [90, 120, 160, 220] }, v => `Adds ${v.n} Frost to every foe, which freezes most of them solid. Foes that were already frozen take ${v.dmg} damage instead.`, 'Walk in. Good. Now look behind you.',
    (api, v) => { for (const f of foes(api)) if (frozen(f)) api.damage(f, dmg(v.dmg), { source: 'walk_in_freezer', element: 'frost' }); else api.status(f, 'frost', v.n); }),
  amp('panic_button', 'Panic Button', 'button', ['parry', 'guard'], [100, 90, 78, 70], { bars: [2, 2, 2, 3] }, v => `For ${v.bars} bars, attacks that land do nothing at all.`, 'Behind glass. The glass is also for hitting people.',
    (api, v, w, self) => span(api, self, v.bars), { modThreat: (api, c, self) => api.beat < (self.until ?? -1) ? 0 : undefined }),
  amp('last_word', 'The Last Word', 'skull', ['void', 'solo'], [64, 60, 55, 48], { dmg: [320, 420, 560, 760], back: .4 }, v => `Hits the target for ${v.dmg}. If that kills it, the amp keeps ${pct(v.back)} of its charge.`, 'And another thing.',
    (api, v, w, self) => { const f = aim(api, {}); if (!f) return; api.damage(f, dmg(v.dmg), { source: 'last_word', element: 'void' }); if (!living(f)) api.after(.01, () => api.charge(v.back)); }),
  amp('tape_loop', 'Tape Loop', 'tape', ['echo', 'combo'], [64, 60, 56, 50], { k: [.7, .85, 1.05, 1.4], bars: 2 }, v => `Plays back the last ${v.bars} bars: ${pct(v.k)} of the damage your notes did in them, all at once, to whoever is in front.`, 'Previously, on you.',
    (api, v, w, self) => { const from = api.beat - v.bars * (w.perBar || 4), n = (self.log || []).reduce((s, x) => x[0] >= from ? s + x[1] : s, 0), f = aim(api, {}); if (f && n) api.damage(f, n * v.k, { source: 'loop', element: 'echo' }); },
    { hit(api, c, self) { const l = self.log ??= []; l.push([api.beat, c.damage || 0]); while (l.length && l[0][0] < api.beat - 16) l.shift(); } }),
  amp('bribe_machine', 'Bribe Machine', 'atm', ['gold', 'solo'], [56, 52, 48, 42], { max: [6, 7, 8, 10], dmg: [60, 75, 95, 120] }, v => `Spends up to ${v.max} swag. The target takes ${v.dmg} damage for each.`, 'Insert coin. Remove obstacle.',
    (api, v) => { const f = aim(api, {}), n = Math.min(v.max, Math.floor(swag(api))); if (!f || n <= 0) return; api.swag(-n); api.damage(f, dmg(v.dmg) * n, { source: 'bribe_machine', element: 'gold' }); }),
  amp('wall_of_noise', 'Wall Of Noise', 'stack', ['crowd', 'chord'], [72, 68, 62, 54], { bars: [2, 2, 3, 3], k: [.6, .75, .85, 1] }, v => `For ${v.bars} bars, every note you hit also hits every other foe for ${pct(v.k)} of its damage.`, 'It goes to twelve. Do not tell anyone.',
    (api, v, w, self) => span(api, self, v.bars), { hit(api, c, self, v) { if (api.beat < (self.until ?? -1)) for (const f of others(api, c.foe)) api.damage(f, c.damage * v.k, { source: 'mosh' }); } }),
  amp('stolen_ambulance', 'Stolen Ambulance', 'ambulance', ['blood', 'alarm'], [90, 84, 78, 68], { heal: [6, 7, 9, 12], a: 1 }, v => `Heals ${v.heal} Cover and raises the Alarm by ${v.a}.`, 'The siren is the best bit.',
    (api, v) => { api.heal(v.heal); api.alarm(v.a); }),
  amp('venom_pump', 'Venom Pump', 'pump', ['star'], [72, 68, 62, 54], { x: [.35, .42, .5, .65] }, v => `Gives ${pct(v.x)} Villainy. If Villainy is already burning, every foe takes 10 Rot too.`, 'Two pumps. Never three. Once, three.',
    (api, v, w) => { api.star(v.x); if (w.star) for (const f of foes(api)) api.status(f, 'rot', 10); }),
  amp('fuse_box', 'Fuse Box', 'fuse', ['rune', 'chord'], [60, 56, 52, 46], { n: [2, 2, 3, 4] }, v => `Sets off every rune on your guitar ${v.n} times on the target, each as strong as a Perfect.`, 'Somebody labelled them all "no".',
    (api, v, w) => { for (let l = 0; l < 5; l++) w.strike(api, l, { acc: 'perfect', lanes: 1 << l, count: 1, damage: dmg(30), foe: aim(api, {}) }, v.n); }),
];

const STRAPS = [
  p('strap', 'bandolier', 'Bandolier', 'bandolier', ['parry', 'guard'], { every: [11, 9, 8, 7], g: 1, p: [1, 1, 1, 2] }, v => `Every ${ord(v.every)} parry gives ${v.g} Guard, or ${v.g + v.p} if it was a Perfect.`, 'Holds eleven picks and one grudge.',
    v => ({ parry(api, c, self) { if (nth(self, 'parry', v.every)) api.guard(v.g + (perfect(c) ? v.p : 0)); } })),
  p('strap', 'back_brace', 'Back Brace', 'brace', ['guard'], { k: [.25, .4, .55, .7] }, v => `The first attack to land in each room does ${pct(v.k)} less.`, 'Villainy is mostly lifting.',
    v => ({ roomEnter(api, c, self) { self.n = 0; }, modThreat(api, c, self) { if (self.n || c.n <= 0) return; self.n = 1; return c.n * (1 - v.k); } })),
  p('strap', 'studded', 'Studded Strap', 'spikes', ['blood', 'parry'], { k: [16, 22, 29, 40] }, v => `When an attack lands, whoever threw it takes ${v.k} damage for every point it did.`, 'Hug me. Go on.',
    v => ({ threatLanded(api, c) { const f = living(c.foe) ? c.foe : aim(api, {}); if (f && c.dmg > 0) api.damage(f, dmg(v.k) * c.dmg, { source: 'studded' }); } })),
  p('strap', 'field_dressing', 'Field Dressing', 'bandage', ['blood', 'guard'], { k: [.2, .28, .36, .48] }, v => `${pct(v.k)} of what an attack takes can be won back: every bar without a mistake heals 1 of it.`, 'Sterile when you bought it.',
    v => ({ coverLost(api, c, self) { if (attacked(c)) { self.owed = Math.min(20, (self.owed || 0) + c.amount * v.k); self.dirty = true; } }, miss(api, c, self) { self.dirty = true; }, bar(api, c, self) { if (!self.dirty && (self.owed || 0) >= 1 && cover(api) < (api.state?.coverMax ?? 100)) { self.owed--; api.heal(1); } self.dirty = false; } })),
  p('strap', 'hi_vis', 'Hi-Vis Vest', 'vest', ['alarm'], { k: [.2, .3, .4, .55] }, v => `The Alarm climbs ${pct(v.k)} slower.`, 'Nobody questions the vest.',
    v => ({ modAlarm: (api, c) => c.n > 0 ? c.n * (1 - v.k) : undefined })),
  p('strap', 'dog_lead', 'Dog Lead', 'lead', ['crowd', 'rot'], { k: [.1, .14, .18, .25], n: [2, 3, 4, 6] }, v => `Foes that follow you into a room lose ${pct(v.k)} of the health they had left and take ${v.n} Rot.`, 'Heel. HEEL.',
    v => ({ foeSpawn(api, c) { if (c.followed && living(c.foe)) leash(api, c.foe, v); }, roomEnter(api, c, self) { for (const f of c.followers || []) if (living(f)) leash(api, f, v); } })),
  p('strap', 'tightrope', 'Tightrope', 'rope', ['blood'], { at: [30, 35, 40, 50], k: [.3, .36, .42, .5] }, v => `Below ${v.at} Cover, attacks do ${pct(v.k)} less.`, 'Do not look down. They are all down there.',
    v => ({ modThreat: (api, c) => cover(api) < v.at ? c.n * (1 - v.k) : undefined })),
  p('strap', 'money_belt', 'Money Belt', 'belt', ['gold'], { n: [2, 3, 4, 6] }, v => `Every room you clear without letting an attack land pays ${v.n} swag, and ${v.n + 2} if you missed nothing at all.`, 'Chafes. Worth it.',
    v => ({ roomEnter(api, c, self) { self.hurt = self.miss = 0; }, coverLost(api, c, self) { if (attacked(c)) self.hurt = 1; }, miss(api, c, self) { self.miss = 1; }, roomClear(api, c, self) { if (!self.hurt) api.swag(v.n + (self.miss ? 0 : 2)); } })),
];
function leash(api, foe, v) { const m = api.build.wiring; if (!m.mark(foe, 'lead')) return; api.damage(foe, foe.hp * v.k, { source: 'dog_lead' }); if (living(foe)) api.status(foe, 'rot', v.n); }

export const PARTS = [...PICKUPS, ...WHAMMIES, ...STRUMS, ...AMPS, ...STRAPS];
export const PART = Object.fromEntries(PARTS.map(x => [x.id, x]));
export const SLOTS = [
  { id: 'pickup', name: 'Pickup', text: 'Decides how your notes attack.' }, { id: 'whammy', name: 'Whammy bar', text: 'Decides what bending a held note does.' }, { id: 'strum', name: 'Strum bar', text: 'Changes strums, rolls and hammer-ons.' },
  { id: 'amp', name: 'Amp', text: 'Fills up as you play. The power button lets it out.' }, { id: 'strap', name: 'Strap', text: 'Keeps you upright and paid.' },
];
export function ord(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] || n + (s[(v - 20) % 10] || s[v] || s[0]); }
