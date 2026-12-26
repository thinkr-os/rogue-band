import { aim, attacked, boost, count, dmg, foes, living, noteBoost, nth, others, pay, perfect, slammed } from './kit.js';
/**
 * Villains. The id is the one from src/modes/catalog.js and src/render/characters. Each has one gauge, one habit it rewards and one way to
 * get it wrong. `x` holds the numbers, a variant overrides some of them. variants[0] is open from the start, the other two are unlocked.
 * kit entries are specs for items.js: {rune, lane} | {part} | {relic}, common unless `rarity` says otherwise.
 * `rules` ({coverMax}) hold for the whole run. The gauge is a plain object on the build; the Raid copies it into raid.state.gauge.
 */
const ordinal = (n) => ['', '', 'second', 'third', 'fourth', 'fifth', 'sixth'][n] || `${n}th`;
const bump = (g, n) => { g.value = Math.max(0, Math.min(g.max, g.value + n)); };
const C = (id, name, title, tags, gauge, x, text, flavor, wants, make, variants, more = {}) => ({ kind: 'class', id, name, title, tags, gauge, x, text, flavor, wants, make, variants, rules: {}, ...more });

export const CLASSES = [
  C('vane', 'Doctor Vane', 'The Physician', ['parry', 'rot'], { name: 'Syringe', max: 40 }, { per: 14, rot: 5, heal: 0, start: 0, fill: 6 },
    x => `Every attack you parry goes into the syringe, up to ${x.fill} points each. Slam the whammy bar, or fire the amp, to inject the target: ${x.per} damage per point, ${x.heal ? `1 Cover for every ${x.heal} points` : `1 Rot for every ${x.rot} points`}. A full syringe does double damage. An attack that lands breaks it.`,
    'Cures nothing. Bills for all of it.', 'Claws. The more they throw, the better the medicine.',
    (w, mem, x, g) => {
      const inject = (api) => { const f = aim(api, {}), n = g.value; if (!f || n < 1) return; g.value = 0; api.emit('gauge', { id: 'vane', value: n }); api.damage(f, dmg(x.per) * n * (n >= g.max ? 2 : 1), { source: 'vane', element: 'rot' }); if (x.heal) api.heal(Math.floor(n / x.heal)); else if (living(f) && n >= x.rot) api.status(f, 'rot', Math.floor(n / x.rot)); };
      return { raidStart() { g.value = x.start; }, parry(api, c) { bump(g, Math.max(2, Math.min(x.fill, Math.round(c.dmg || 0)))); }, threatLanded(api, c) { if (c.dmg > 0) g.value = 0; }, whammy(api, c, self) { if (slammed(self, api, c)) inject(api); }, ampFire: inject };
    }, [
      { id: 'physician', name: 'The Physician', text: 'Rot, Frost and a strap full of sharp things.', kit: [{ rune: 'rot', lane: 1 }, { rune: 'frost', lane: 2 }, { part: 'panic_button' }, { part: 'bandolier' }] },
      { id: 'apothecary', name: 'The Apothecary', text: 'The syringe is for you: it heals 1 Cover for every 14 points, and only does 7 damage per point.', x: { heal: 14, per: 7 }, kit: [{ rune: 'blood', lane: 1 }, { rune: 'rot', lane: 2 }, { part: 'last_word' }, { part: 'siphon' }], unlock: { win: 1, text: 'Win a Heist as Doctor Vane.' } },
      { id: 'anatomist', name: 'The Anatomist', text: 'The syringe holds 80 and starts every song with 20 in it. You have 20 less Cover.', x: { start: 20 }, max: 80, rules: { coverMax: -20 }, kit: [{ rune: 'void', lane: 1 }, { rune: 'ember', lane: 2 }, { part: 'last_word' }, { part: 'needle' }], unlock: { heat: 5, text: 'Win a Heist as Doctor Vane at Heat 5.' } },
    ]),
  C('stitch', 'Jack Stitch', 'The Gambler', ['gold', 'crowd'], { name: 'Count', max: 21 }, { floor: 0, k: 2, bust: 1, only: false },
    x => `${x.only ? 'Every Perfect counts one' : 'Every note counts one'}, a chord one per fret. Slam the whammy bar, or fire the amp, to cash in: the target takes the count times itself${x.k > 1 ? `, times ${x.k}` : ''}. ${x.floor ? `Below ${x.floor} it pays nothing. ` : ''}Exactly 21 pays double and 3 swag. Go over and you lose the count and ${x.bust} Cover.`,
    'Plays with a full deck. Yours.', 'Chords you can count, and nerves.',
    (w, mem, x, g) => {
      const cash = (api) => { const n = g.value; if (!n || !foes(api).length) return; g.value = 0; api.emit('gauge', { id: 'stitch', value: n }); if (n < x.floor) return; const top = n === 21; api.damage(aim(api, {}), dmg(n * n * x.k * (top ? 2 : 1)), { source: 'stitch' }); if (top) api.swag(3); };
      return { raidStart() { g.value = 0; }, hit(api, c) { if (c.auto || (x.only && !perfect(c))) return; const n = g.value + count(c); if (n > 21) { g.value = 0; api.emit('gauge', { id: 'stitch', bust: true }); pay(api, x.bust, 1, 'Jack Stitch went bust'); } else g.value = n; }, whammy(api, c, self) { if (slammed(self, api, c)) cash(api); }, ampFire: cash };
    }, [
      { id: 'gambler', name: 'The Gambler', text: 'Gold, Volt and a machine that takes bribes.', kit: [{ rune: 'gold', lane: 1 }, { rune: 'volt', lane: 2 }, { part: 'bribe_machine' }, { part: 'money_belt' }] },
      { id: 'card_counter', name: 'The Card Counter', text: 'Only Perfects count, so you decide what a note is worth by how well you play it. The count pays a quarter more.', x: { only: true, k: 2.5 }, kit: [{ rune: 'void', lane: 1 }, { rune: 'gold', lane: 2 }, { part: 'bribe_machine' }, { part: 'metronome' }], unlock: { win: 1, text: 'Win a Heist as Jack Stitch.' } },
      { id: 'high_roller', name: 'The High Roller', text: 'Below 17 the count pays nothing. From 17 up it pays half as much again.', x: { floor: 17, k: 3 }, kit: [{ rune: 'gold', lane: 0 }, { rune: 'ember', lane: 2 }, { part: 'wall_of_noise' }, { part: 'dive_bomb' }], unlock: { heat: 5, text: 'Win a Heist as Jack Stitch at Heat 5.' } },
    ], { unlock: { act: 2, text: 'Reach the second act of a Heist.' } }),
  C('hollow', 'Brother Hollow', 'The Penitent', ['sustain', 'solo'], { name: 'Silence', max: 8 }, { k: .72, guard: .25, all: false, bend: 1, toll: 0 },
    x => `Every beat in which you hold a note or play nothing adds a point of Silence${x.bend > 1 ? `, ${x.bend} if you bend the note` : ''}. The next note you hit uses it up: ${Math.round(x.k * 100)}% more damage per point${x.all ? ', against every foe' : ''}${x.guard ? `, and 1 Guard for every ${1 / x.guard} points` : ''}. A miss or a stray strum wastes it.${x.toll ? ' A full gauge costs 1 Cover to use.' : ''}`,
    'Took a vow. Look how that turned out.', 'Long notes, slow songs and the nerve to wait.',
    (w, mem, x, g) => ({
      raidStart() { g.value = 0; }, beat(api, c, self) { if (w.holding > 0 || !self.played) bump(g, w.holding > 0 && self.bent ? x.bend : 1); self.played = self.bent = false; }, sustainTick(api, c, self) { if (c.whammy) self.bent = true; },
      modDamage: (api, c) => g.value > 0 ? noteBoost(c, 1 + x.k * g.value) : undefined,
      hit(api, c, self) { self.played = true; const n = g.value; if (!n || c.auto) return; g.value = 0; if (x.all) for (const f of others(api, c.foe)) api.damage(f, c.damage, { source: 'mosh' }); if (x.guard) api.guard(Math.floor(n * x.guard)); if (x.toll && n >= g.max) pay(api, x.toll, 1, 'The Flagellant'); }, miss() { g.value = 0; }, overstrum() { g.value = 0; },
    }), [
      { id: 'penitent', name: 'The Penitent', text: 'Frost, Echo and a bar that makes Guard.', kit: [{ rune: 'frost', lane: 0 }, { rune: 'echo', lane: 2 }, { part: 'walk_in_freezer' }, { part: 'riot_bar' }] },
      { id: 'bell_ringer', name: 'The Bell-Ringer', text: 'The note that breaks the Silence hits every foe, but it gives no Guard.', x: { all: true, guard: 0, k: .18 }, kit: [{ rune: 'echo', lane: 0 }, { rune: 'volt', lane: 2 }, { part: 'tape_loop' }, { part: 'crowbar' }], unlock: { win: 1, text: 'Win a Heist as Brother Hollow.' } },
      { id: 'flagellant', name: 'The Flagellant', text: 'Bending a held note builds Silence twice as fast, up to 12. A full gauge costs 1 Cover to use.', x: { bend: 2, toll: 1 }, max: 12, kit: [{ rune: 'blood', lane: 0 }, { rune: 'void', lane: 2 }, { part: 'last_word' }, { part: 'slow_cannon' }], unlock: { heat: 5, text: 'Win a Heist as Brother Hollow at Heat 5.' } },
    ], { unlock: { win: 1, text: 'Win a Heist.' } }),
  C('boiler', 'Boiler', 'The Furnace', ['burn', 'amp'], { name: 'Pressure', max: 100 }, { up: 4, down: 6, min: 0, burst: 220, cost: 6, vent: true },
    x => `Every beat with a hit in it adds ${x.up} Pressure, every beat without one takes ${x.down} away${x.min ? `, but never below ${x.min}` : ''}. You do 1% more damage for every 2 Pressure. At 100 the boiler bursts: ${x.burst} damage to every foe and ${x.cost} Cover from you.${x.vent ? ' Slam the whammy bar to vent it: every foe takes 1 Burn for every 8 Pressure.' : ''}`,
    'Union member since 1911.', 'Dense songs, and letting off steam one beat before it is too late.',
    (w, mem, x, g) => ({
      raidStart() { g.value = x.min; },
      beat(api, c, self) { const on = self.hot; self.hot = false; g.value = Math.max(x.min, Math.min(100, g.value + (on ? x.up : -x.down))); if (g.value < 100) return; g.value = x.min; api.emit('gauge', { id: 'boiler', bust: true }); for (const f of foes(api)) api.damage(f, dmg(x.burst), { source: 'boiler', element: 'ember' }); pay(api, x.cost, 1, 'The boiler burst'); },
      hit(api, c, self) { self.hot = true; }, modDamage: (api, c) => g.value > 1 ? boost(c, 1 + g.value / 200) : undefined,
      whammy(api, c, self) { if (!x.vent || !slammed(self, api, c)) return; const n = Math.floor((g.value - x.min) / 8); if (n < 1) return; g.value = x.min; api.emit('gauge', { id: 'boiler', value: n * 8 }); for (const f of foes(api)) api.status(f, 'burn', n); },
    }), [
      { id: 'furnace', name: 'The Furnace', text: 'Ember twice, and something to blow on it with.', kit: [{ rune: 'ember', lane: 0 }, { rune: 'ember', lane: 2 }, { part: 'blast_furnace' }, { part: 'bellows' }] },
      { id: 'union_rules', name: 'Union Rules', text: 'You cannot vent. The boiler bursts for 360 damage and only costs 3 Cover.', x: { vent: false, burst: 360, cost: 3 }, kit: [{ rune: 'ember', lane: 1 }, { rune: 'blood', lane: 2 }, { part: 'stolen_ambulance' }, { part: 'studded' }], unlock: { win: 1, text: 'Win a Heist as Boiler.' } },
      { id: 'pilot_light', name: 'The Pilot Light', text: 'Pressure never drops below 40, and a burst costs 7 Cover.', x: { min: 40, cost: 7 }, kit: [{ rune: 'ember', lane: 0 }, { rune: 'frost', lane: 1 }, { part: 'blast_furnace' }, { part: 'humbucker' }], unlock: { heat: 5, text: 'Win a Heist as Boiler at Heat 5.' } },
    ], { unlock: { kills: 60, text: 'Take down 60 foes.' } }),
  C('static', 'Miss Static', 'The Runner', ['combo', 'volt'], { name: 'Speed', max: 80 }, { up: 3, keep: .5, per: 4, guard: 0 },
    x => `Every beat with a hit in it adds ${x.up} Speed. Each point is 1% more damage from your notes${x.guard ? `, and every room starts with 1 Guard for every ${x.guard} points` : ''}. A miss or an attack that lands ${x.keep ? 'halves it' : 'stops you dead'}. Turning on Villainy spends half of it: ${x.per} damage per point to every foe.`,
    'Has never once stopped at a red light. Or for one.', 'Fast, steady songs and not a single mistake.',
    (w, mem, x, g) => {
      const brake = (self, note) => { if (note && self.braked === note) return; self.braked = note; g.value = Math.floor(g.value * x.keep); };   // a claw that lands is also a miss: one mistake, one brake
      return { raidStart() { g.value = 0; }, roomEnter(api) { const n = x.guard ? Math.floor(g.value / x.guard) : 0; if (n) api.guard(n); }, beat(api, c, self) { if (self.hot) bump(g, x.up); self.hot = false; }, hit(api, c, self) { self.hot = true; }, miss(api, c, self) { if (!c.shielded) brake(self, c.note); }, threatLanded(api, c, self) { if (c.dmg > 0) brake(self, c.note); }, modDamage: (api, c) => g.value ? noteBoost(c, 1 + g.value / 100) : undefined,
        starOn(api) { const n = Math.floor(g.value / 2); if (!n) return; g.value -= n; for (const f of foes(api)) api.damage(f, dmg(x.per) * n, { source: 'static', element: 'volt' }); } };
    }, [
      { id: 'runner', name: 'The Runner', text: 'Volt, a Ratchet and a wall of noise.', kit: [{ rune: 'volt', lane: 1 }, { rune: 'echo', lane: 2 }, { part: 'wall_of_noise' }, { part: 'ratchet' }] },
      { id: 'no_brakes', name: 'No Brakes', text: 'Speed climbs by 5 a beat, up to 180, but any mistake stops you dead.', x: { keep: 0, up: 5 }, max: 180, kit: [{ rune: 'volt', lane: 0 }, { rune: 'void', lane: 2 }, { part: 'tape_loop' }, { part: 'metronome' }], unlock: { win: 1, text: 'Win a Heist as Miss Static.' } },
      { id: 'getaway_driver', name: 'The Getaway Driver', text: 'Speed only goes up to 60, but every room starts with 1 Guard for every 15 points.', x: { guard: 15 }, max: 60, kit: [{ rune: 'gold', lane: 1 }, { rune: 'volt', lane: 2 }, { part: 'bribe_machine' }, { part: 'hi_vis' }], unlock: { heat: 5, text: 'Win a Heist as Miss Static at Heat 5.' } },
    ], { unlock: { streak: 150, text: 'Hit 150 notes in a row during a Heist.' } }),
  C('vesper', 'Vesper', 'The Puppeteer', ['clone', 'echo'], { name: 'Puppets', max: 3 }, { need: 16, hit: 9, rune: false, block: 0 },
    x => `Every ${x.need} notes in a row string up a puppet, up to ${x.max}. Puppets play the other instrument: every bass note in the song hits the target for ${x.hit} per puppet${x.rune ? ', and on the first beat of a bar they set off your green rune' : ''}. ${x.block ? `An attack that lands cuts one down, and the puppet takes ${Math.round(x.block * 100)}% of it.` : 'An attack that lands cuts one down.'}`,
    'Do not ask about the strings.', 'Busy basslines under songs you can play in your sleep.',
    (w, mem, x, g) => ({
      raidStart() { g.value = 0; }, hit(api, c, self) { if (c.auto) return; if ((self.n = (self.n || 0) + 1) >= x.need) { self.n = 0; bump(g, 1); } }, miss(api, c, self) { if (!c.shielded) self.n = 0; },
      beat(api, c) { if (!g.value) return; const n = w.bassAt(Math.round(api.beat)), f = aim(api, {}); if (!f) return; if (n) api.damage(f, dmg(x.hit) * n * g.value, { source: 'vesper', element: 'echo' }); if (x.rune && w.inBar(api.beat) < .1) w.strike(api, 0, { acc: 'great', lanes: 1, count: 1, damage: dmg(x.hit * 2), foe: living(f) ? f : null }, g.value); },
      modThreat(api, c) { if (!x.block || !g.value || c.n <= 0) return; bump(g, -1); return c.n * (1 - x.block); }, threatLanded(api, c) { if (!x.block && c.dmg > 0) bump(g, -1); },
    }), [
      { id: 'puppeteer', name: 'The Puppeteer', text: 'Echo, Gold and a pickup that remembers.', kit: [{ rune: 'echo', lane: 1 }, { rune: 'gold', lane: 2 }, { part: 'tape_loop' }, { part: 'ghost_coil' }] },
      { id: 'ventriloquist', name: 'The Ventriloquist', text: 'A puppet needs only 12 notes, and on every first beat they set off your green rune, once each.', x: { rune: true, need: 12 }, kit: [{ rune: 'rot', lane: 0 }, { rune: 'echo', lane: 1 }, { part: 'fuse_box' }, { part: 'contact_mic' }], unlock: { win: 1, text: 'Win a Heist as Vesper.' } },
      { id: 'understudies', name: 'The Understudies', text: 'When an attack lands, a puppet throws itself in front and takes 40% of it. Each puppet needs 24 notes.', x: { block: .4, need: 24, hit: 10 }, kit: [{ rune: 'frost', lane: 1 }, { rune: 'echo', lane: 2 }, { part: 'walk_in_freezer' }, { part: 'felt_bar' }], unlock: { heat: 5, text: 'Win a Heist as Vesper at Heat 5.' } },
    ], { unlock: { win: 3, text: 'Win three Heists.' } }),
  C('gorehorn', 'Gorehorn', 'The Berserker', ['blood', 'void'], { name: 'Fury', max: 30 }, { k: .03, cool: 1, spoon: 0, heal: 2, at: 15 },
    x => `You have ${-x.cover} less Cover. Every point of Cover an attack takes becomes a point of Fury: ${Math.round(x.k * 100)}% more damage each, up to ${x.max}. ${x.cool ? 'It cools by one every bar.' : 'It never cools.'}${x.heal ? ` A kill at ${x.at} Fury or more heals ${x.heal} Cover.` : ''}${x.spoon ? ` Every ${ordinal(x.per)} kill is a teaspoon, and every teaspoon is ${x.spoon}% more damage for the rest of the run, up to 40.` : ''}`,
    'Collects teaspoons. Nobody has asked twice.', 'Trouble. Preferably at the end of a corridor.',
    (w, mem, x, g, keep) => ({
      raidStart() { g.value = 0; }, coverLost(api, c) { if (attacked(c)) bump(g, Math.round(c.amount)); }, bar() { if (x.cool) bump(g, -x.cool); },
      modDamage: (api, c) => { const k = 1 + g.value * x.k + (x.spoon ? Math.min(40, mem.spoons || 0) * x.spoon / 100 : 0); return k > 1 ? boost(c, k) : undefined; },
      kill(api, c, self) { if (x.spoon && nth(self, 'kill', x.per)) { mem.spoons = Math.min(40, (mem.spoons || 0) + 1); keep(); } if (x.heal && g.value >= x.at) api.heal(x.heal); },
    }), [
      { id: 'berserker', name: 'The Berserker', text: 'Blood, Void and spikes.', rules: { coverMax: -20 }, x: { cover: -20 }, kit: [{ rune: 'blood', lane: 1 }, { rune: 'void', lane: 2 }, { part: 'last_word' }, { part: 'studded' }] },
      { id: 'collector', name: 'The Teaspoon Collector', text: 'Every fourth kill is a teaspoon: 1% more damage each for the rest of the run, up to 40. You start with 35 less Cover.', rules: { coverMax: -35 }, x: { cover: -35, spoon: 1, per: 4, heal: 0 }, kit: [{ rune: 'void', lane: 1 }, { rune: 'volt', lane: 2 }, { part: 'last_word' }, { part: 'splitter' }], unlock: { win: 1, text: 'Win a Heist as Gorehorn.' } },
      { id: 'fasting', name: 'The Fasting', text: 'Fury never cools, but it is only 2% each and kills do not heal you.', rules: { coverMax: -20 }, x: { cover: -20, cool: 0, k: .02, heal: 0 }, kit: [{ rune: 'blood', lane: 0 }, { rune: 'ember', lane: 2 }, { part: 'blast_furnace' }, { part: 'tightrope' }], unlock: { heat: 5, text: 'Win a Heist as Gorehorn at Heat 5.' } },
    ], { unlock: { deaths: 5, text: 'Get busted five times.' } }),
];
export const CLASS = Object.fromEntries(CLASSES.map(c => [c.id, c]));
export const variantOf = (c, id) => c.variants.find(v => v.id === id) || c.variants[0];
/** The numbers of one variant, with everything its sentence needs. */
export function classNumbers(c, variantId) { const v = variantOf(c, variantId); return { ...c.x, max: v.max ?? c.gauge.max, ...v.x }; }
export const classText = (c, variantId) => c.text(classNumbers(c, variantId));
