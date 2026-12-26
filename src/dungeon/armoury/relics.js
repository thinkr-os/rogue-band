import { STATUS } from './contract.js';
import { KIND } from '../../core/types.js';
import { aim, alarm, attacked, big, boost, combo, cover, dmg, every, foes, frozen, has, isNote, living, noteBoost, nth, offBeat, others, pay, perfect, share, st, swag, weakest } from './kit.js';
/**
 * Relics change a rule. One of each, no slots, no fusion. make(w, mem) returns the hooks; `mem` is plain JSON that stays with the relic for the
 * whole run once `keep()` was called. `rewrite(notes, x)` changes notes long before they are in sight (x: {beat(n), bar(n), inBar(n), perBar, lanes, w}); it must give the
 * same answer when it is run again on its own result, and it never touches a tagged note. `stage`: frets change first (0), then lengths (1, 2), then hammer-ons (3). `flags` are read by wiring.js. `take` is paid out
 * once when the relic is picked up, `rules` hold for the whole run ({coverMax}). `frets`: only drops on difficulties that use that many.
 */
const R = (id, name, rarity, tags, text, flavor, make, extra = {}) => ({ kind: 'relic', id, name, rarity, tags, text, flavor, make: make || (() => ({})), ...extra });
const plain = (n) => !n.tag && !n.gem && !n.mate && !n.ref?.mates;
const single = (m) => m !== 0 && (m & (m - 1)) === 0;
/** Copies the notes, letting fn change those nobody else has plans for. */
const each = (notes, fn) => notes.map((n, i) => plain(n) ? fn({ ...n }, i, notes) : n);
/** Free of the note before it in the list: the next note that is not struck together with n. */
const nextOf = (notes, i) => { let j = i + 1; while (j < notes.length && notes[j].t - notes[i].t < .002) j++; return notes[j] || null; };

export const RELICS = [
  // ---- Burn
  R('open_flame', 'Open Flame', 'rare', ['burn', 'open', 'crowd'], 'The first note of every second bar becomes an open strum. Every open strum burns up half of the Burn in the room for 60 damage a point.', 'The fire exit is over there. It is also on fire.',
    (w) => ({ hit(api, c) { if (c.lanes) return; for (const f of foes(api)) { const n = w.spend(api, f, 'burn', Math.ceil(st(f, 'burn') / 2)); if (n) api.damage(f, dmg(60) * n, { source: 'open_flame', element: 'ember' }); } } }),
    { rewrite: (notes, x) => each(notes, n => (x.bar(n) & 1) === 0 && x.inBar(n) < .1 && n.kind !== KIND.ROLL ? { ...n, lanes: 0, kind: KIND.STRUM, dur: 0, moved: true } : n) }),
  R('controlled_burn', 'Controlled Burn', 'rare', ['burn'], 'Burn never goes out, but no foe can carry more than 8 of it. Attacks from burning foes do 30% more.', 'The council has been informed. By the smoke.',
    (w) => ({ beat(api) { for (const f of foes(api)) { const k = f.uid ?? f, n = st(f, 'burn'); let was = n; while (n && was - Math.ceil(was * STATUS.burn.fade) < n) was++; const peak = Math.min(8, Math.max(w.kept.get(k) || 0, was)); w.kept.set(k, peak); if (peak !== n) api.status(f, 'burn', peak - n); } }, modThreat: (api, c) => st(c.foe, 'burn') ? c.n * 1.3 : undefined })),
  R('next_of_kin', 'Next Of Kin', 'uncommon', ['burn', 'crowd'], 'When a burning foe dies, its Burn passes to the next foe in line. If nobody is left, it waits at the door for whoever comes in.', 'We are sorry for your loss. Here is some of it.',
    () => ({ kill(api, c, self) { const n = st(c.foe, 'burn'); if (!n) return; const f = weakest(others(api, c.foe)); if (f) api.status(f, 'burn', n); else self.wait = Math.min(30, (self.wait || 0) + n); }, foeSpawn(api, c, self) { if (self.wait && living(c.foe)) { const n = self.wait; self.wait = 0; api.status(c.foe, 'burn', n); } } })),
  // ---- Frost
  R('ice_pick', 'Ice Pick', 'rare', ['frost', 'perfect'], 'The first Perfect to hit a frozen foe does six times its damage.', 'Also good for drinks.',
    () => ({ modDamage(api, c, self) { if (!isNote(c) || !c.foe) return; const k = 'p' + c.foe.uid; if (!frozen(c.foe)) { self[k] = 0; return; } if (perfect(c) && !self[k]) { self[k] = 1; return c.n * 6; } } })),
  R('cold_shoulder', 'Cold Shoulder', 'uncommon', ['frost', 'parry'], 'Every Perfect parry adds 1 Frost to the foe that attacked.', 'You used to be friends. That was a lie too.',
    () => ({ parry(api, c) { if (living(c.foe) && perfect(c)) api.status(c.foe, 'frost', 1); } })),
  R('snowed_in', 'Snowed In', 'rare', ['frost', 'crowd'], 'A foe that dies frozen, or with 5 Frost or more, bursts: every other foe takes 6 Frost and 60 damage.', 'Everybody gets a bit of Gary.',
    () => ({ kill(api, c) { if (!frozen(c.foe) && st(c.foe, 'frost') < 5) return; for (const f of others(api, c.foe)) { api.status(f, 'frost', 6); api.damage(f, dmg(60), { source: 'snowed_in', element: 'frost' }); } } })),
  // ---- Rot
  R('patient_zero', 'Patient Zero', 'rare', ['rot', 'crowd'], 'When a foe follows you into a room, everybody in that room is brought up to its Rot.', 'You let him live. This is why.',
    () => ({ roomEnter(api, c, self) { self.top = Math.max(0, ...(c.followers || []).map(f => st(f, 'rot'))); for (const f of foes(api)) if (st(f, 'rot') < self.top) api.status(f, 'rot', self.top - st(f, 'rot')); }, foeSpawn(api, c, self) { if (!c.followed && self.top && living(c.foe) && st(c.foe, 'rot') < self.top) api.status(c.foe, 'rot', self.top - st(c.foe, 'rot')); } })),
  R('bedside_manner', 'Bedside Manner', 'uncommon', ['rot'], 'Rot hurts. At the start of every bar, each foe takes 3 damage for each Rot on it.', '"It is going to be fine," you say, and dim the lights.',
    () => ({ bar(api) { for (const f of foes(api)) if (st(f, 'rot')) api.damage(f, dmg(3) * st(f, 'rot'), { source: 'bedside_manner', element: 'rot' }); } })),
  R('mutiny', 'Mutiny', 'legendary', ['rot', 'crowd'], 'Attacks from foes with 15 Rot or more hit their friends instead of you, for 12 damage per point. Alone, they hit themselves.', 'Leadership is mostly making them somebody else\'s problem.',
    () => ({ modThreat(api, c) { if (!c.foe || st(c.foe, 'rot') < 15 || c.n <= 0) return; const l = others(api, c.foe), n = dmg(12) * c.n; for (const f of l.length ? l : [c.foe]) if (living(f)) api.damage(f, n, { source: 'mutiny', element: 'rot' }); return 0; } })),
  R('compost', 'Compost', 'uncommon', ['rot', 'blood'], 'When a foe dies, you heal 1 Cover for every 6 Rot on it, up to 3.', 'Nothing is wasted. Least of all Kevin.',
    () => ({ kill(api, c) { const n = Math.min(3, Math.floor(st(c.foe, 'rot') / 6)); if (n) api.heal(n); } })),
  // ---- Volt and crowds
  R('conductor', 'The Conductor', 'rare', ['volt', 'crowd', 'rune'], 'Every Volt jump takes the runes from the frets on both sides along with it.', 'First class. No ticket. No survivors.', null, { flags: { conductor: true } }),
  R('standing_room', 'Standing Room Only', 'uncommon', ['crowd'], 'You do 10% more damage for every foe beyond the first, and 15% less to a foe that is alone.', 'Fire regulations are a state of mind.',
    () => ({ modDamage(api, c) { const n = foes(api).length; return boost(c, n > 1 ? 1 + .1 * (n - 1) : .85); } })),
  R('pass_it_on', 'Pass It On', 'uncommon', ['crowd', 'solo'], 'Damage beyond what a kill needed hits the next foe, tripled.', 'He would have wanted you to have it.',
    () => ({ kill(api, c) { const n = Math.min(c.over || 0, c.foe?.max || 0) * 3; if (n >= 1 && c.source !== 'execute') domino(api, n, 'pass_it_on'); } })),
  R('ringleader', 'Ringleader', 'uncommon', ['crowd', 'gold', 'alarm'], 'Foes that follow you into a room take 30% more damage and drop 3 swag when they die.', 'Come along. Bring your wallets.',
    () => ({ foeSpawn(api, c, self) { if (c.followed && c.foe) self[c.foe.uid] = 1; }, roomEnter(api, c, self) { for (const f of c.followers || []) self[f.uid] = 1; }, modDamage: (api, c, self) => c.foe && self[c.foe.uid] ? boost(c, 1.3) : undefined, kill(api, c, self) { if (c.foe && self[c.foe.uid]) { delete self[c.foe.uid]; api.swag(3); } } })),
  // ---- Blood
  R('eternal_thirst', 'Eternal Thirst', 'legendary', ['blood', 'star'], 'Villainy never runs out once you turn it on, but it drinks 1 Cover every two bars. It only stops when you are down to 10.', 'It started as a lifestyle choice.',
    () => { const set = (api, self, k) => { self.undo?.(); self.undo = k === 1 ? null : api.tune({ starDrain: k }, Infinity); }; return { starOn(api, c, self) { self.on = true; self.n = 0; set(api, self, 0); }, bar(api, c, self) { if (!self.on || ++self.n < 2) return; self.n = 0; if (cover(api) <= 10) { self.on = false; set(api, self, 6); } else pay(api, 1, 10, 'Eternal Thirst'); }, starOff(api, c, self) { self.on = false; set(api, self, 1); } }; }),
  R('nothing_to_lose', 'Nothing To Lose', 'rare', ['blood'], 'Below 30 Cover you do 80% more damage and attacks do a third less. You can never heal above 50.', 'Freedom is just another word for bleeding on the carpet.',
    () => ({ modDamage: (api, c) => cover(api) < 30 ? boost(c, 1.8) : undefined, modThreat: (api, c) => cover(api) < 30 ? c.n * 2 / 3 : undefined, modHeal: (api, c) => c.n > 0 ? Math.max(0, Math.min(c.n, 50 - cover(api))) : undefined })),
  R('blood_bank', 'Blood Bank', 'uncommon', ['blood'], 'Healing you have no use for is not wasted: it hits the target for 90 damage per point.', 'Deposits only.',
    () => ({ heal(api, c) { if (c.over > 0) domino(api, dmg(90) * c.over, 'blood_bank', 'blood'); } })),
  R('grievance', 'Grievance', 'uncommon', ['blood'], 'Every attack that costs you Cover makes you do 20% more damage until the room ends, up to 100%.', 'You wrote their names down. In what you had to hand.',
    () => ({ roomEnter(api, c, self) { self.k = 0; }, coverLost(api, c, self) { if (attacked(c)) self.k = Math.min(1, (self.k || 0) + .2); }, modDamage: (api, c, self) => self.k ? boost(c, 1 + self.k) : undefined })),
  R('stitches', 'Stitches', 'uncommon', ['blood', 'guard'], 'Clear a room with nobody left standing and a third of the Cover you lost in it comes back.', 'Snitches get them. You get a discount.',
    () => ({ roomEnter(api, c, self) { self.lost = 0; }, coverLost(api, c, self) { if (attacked(c)) self.lost = (self.lost || 0) + c.amount; }, roomClear(api, c, self) { const n = Math.floor((self.lost || 0) / 3); self.lost = 0; if (c.cleared !== false && n) api.heal(n); } })),
  R('pound_of_flesh', 'Pound Of Flesh', 'cursed', ['blood', 'crowd'], 'Every kill heals 2 Cover. Nothing else ever heals you during a song.', 'Rare, please.',
    () => ({ kill(api, c, self) { self.ok = true; api.heal(2); self.ok = false; }, modHeal: (api, c, self) => c.n > 0 && !self.ok ? 0 : undefined })),
  // ---- Gold
  R('bulletproof_wallet', 'Bulletproof Wallet', 'rare', ['gold', 'guard'], 'Every 50 swag you hold takes 1 point off every attack, up to 4. Every attack that still lands costs you 2 swag.', 'Always kept over the heart. Where a heart would be.',
    () => ({ modThreat: (api, c) => c.n > 0 ? Math.max(0, c.n - Math.min(4, Math.floor(swag(api) / 50))) : undefined, threatLanded(api, c) { if (c.dmg > 0 && swag(api) > 0) api.swag(-Math.min(2, swag(api))); } })),
  R('no_refunds', 'No Refunds', 'rare', ['gold', 'doors'], 'Doors show no signs. A room you enter through a door you picked pays triple swag and gives you back 4 Cover.', 'All sales final. All of them.',
    () => ({ raidStart(api) { if (api.flags) api.flags.noSigns = true; }, roomEnter(api, c, self) { self.on = !!self.next; self.next = false; if (self.on) api.heal(4); }, door(api, c, self) { self.next = c.chosen !== false; }, modSwag: (api, c, self) => self.on && c.n > 0 ? c.n * 3 : undefined })),
  R('record_advance', 'Record Advance', 'cursed', ['gold'], 'You get 220 swag right now. Every song you finish costs you 25, or 8 Cover if you cannot pay.', '"Recoupable" means exactly what you are afraid it means.',
    () => ({ raidEnd(api, c) { if (c.result?.busted) return; if (swag(api) >= 25) api.swag(-25); else pay(api, 8, 1, 'Record Advance'); } }), { take: { swag: 220 } }),
  R('tip_jar', 'Tip Jar', 'uncommon', ['gold', 'combo'], 'Every 20 notes in a row drop 2 swag. The miss that ends such a run spills 1.', 'Somebody put a button in it.',
    () => ({ hit(api, c, self) { if ((self.n = (self.n || 0) + 1) % 20 === 0) api.swag(2); }, miss(api, c, self) { if (self.n >= 20 && swag(api) >= 1) api.swag(-1); self.n = 0; } })),
  R('bribe_season', 'Bribe Season', 'uncommon', ['gold', 'guard'], 'The first attack to land in each room costs half the Cover, and 15 swag, if you have it.', 'The going rate has gone up. So has the going.',
    () => ({ roomEnter(api, c, self) { self.done = false; }, modThreat(api, c, self) { if (self.done || c.n <= 0 || swag(api) < 15) return; self.done = true; api.swag(-15); return c.n / 2; } })),
  // ---- Echo
  R('groundhog', 'Groundhog Night', 'rare', ['echo'], 'Echoes echo. Each one comes back a beat later at half strength, four times at most.', 'Okay, campers. Again.', null, { flags: { groundhog: true } }),
  R('call_response', 'Call And Response', 'uncommon', ['echo', 'perfect', 'beat'], 'An echo does three times its damage if you play a Perfect on the very beat it lands.', 'You say hey. They say ow.', null, { flags: { callResponse: true } }),
  R('ghost_writer', 'Ghost Writer', 'rare', ['echo', 'parry'], 'A note you miss comes back two bars later as a claw from the foe in front. Parry it and that foe takes 100 damage.', 'The second draft bites.',
    (w) => ({ miss(api, c, self) { if (c.threat || c.note?.tag || !c.note || !living(api.target)) return; const b = Math.floor(c.note.beat ?? api.beat) + 2 * w.perBar; if (self.beat === b) return; self.beat = b; w.claw(api, b, b + 4, api.target, 'Ghost Writer'); },
      parry(api, c) { if (!w.clawOf(c.note, 'Ghost Writer')) return; const f = living(c.foe) ? c.foe : aim(api, {}); if (f) api.damage(f, dmg(100), { source: 'ghost_writer', element: 'echo' }); } })),
  // ---- Void
  R('small_print', 'Small Print', 'uncommon', ['void', 'crowd'], 'When Void finishes a foe, the health it had left is taken from another foe four times over.', 'Paragraph nine. Always read paragraph nine.',
    (w) => ({}), { onExecute: (api, foe, left) => { const f = weakest(others(api, foe)); if (f) api.damage(f, left * 4, { source: 'small_print', element: 'void' }); } }),
  R('collector', 'The Collector', 'legendary', ['void'], 'Every 5 foes finished by Void raise its limit by 1% of health for the rest of the run, up to 8%.', 'He has a drawer for each of them.',
    null, { flags: (mem) => ({ threshold: Math.min(8, Math.floor((mem.n || 0) / 5)) / 100 }), onExecute: (api, foe, left, w, mem, keep) => { mem.n = Math.min(40, (mem.n || 0) + 1); keep(); w.build.flags.threshold = Math.min(8, Math.floor(mem.n / 5)) / 100; } }),
  R('unfinished_business', 'Unfinished Business', 'rare', ['void', 'crowd', 'guard'], 'Attacks from a foe below a quarter of its health do nothing. Elites and bosses only do half.', 'Leave them there. They will think about it.',
    () => ({ modThreat: (api, c) => c.foe && share(c.foe) < .25 ? c.n * (big(c.foe) ? .5 : 0) : undefined })),
  // ---- Perfects
  R('glass_jaw', 'Glass Jaw', 'cursed', ['perfect'], 'Perfects do 60% more damage. Every attack that lands does 60% more too.', 'Do not touch the face.',
    () => ({ modDamage: (api, c) => perfect(c) ? noteBoost(c, 1.6) : undefined, modThreat: (api, c) => c.n * 1.6 })),
  R('ten_count', 'Ten Count', 'rare', ['perfect', 'frost'], 'Ten Perfects in a row add 10 Frost to the foe in front, enough to freeze most of them solid. Any other hit starts the count again.', 'Eight. Nine. Say goodnight.',
    () => ({ hit(api, c, self) { self.n = perfect(c) ? (self.n || 0) + 1 : 0; if (self.n < 10) return; self.n = 0; const f = aim(api, {}); if (f && !frozen(f)) api.status(f, 'frost', STATUS.frost.at); }, miss(api, c, self) { self.n = 0; } })),
  R('long_shot', 'Long Shot', 'uncommon', ['solo', 'sustain'], 'The first note after two beats without one does four times its damage.', 'You had all the time in the world. He did not.',
    () => ({ modDamage(api, c, self) { if (isNote(c) && (c.note?.beat ?? api.beat) - (self.last ?? -9) >= 1.98) return c.n * 4; }, hit(api, c, self) { self.last = c.note?.beat ?? api.beat; }, miss(api, c, self) { self.last = c.note?.beat ?? api.beat; } })),
  R('conductors_cane', 'Downbeat Cane', 'rare', ['perfect', 'beat'], 'A Perfect on the first beat of a bar makes the rest of that bar hit 45% harder. Anything less there makes it 15% softer.', 'Carved from the last man who came in early.',
    (w) => { const one = (n) => { const x = ((n.beat - w.first) % w.perBar + w.perBar) % w.perBar; return x < .12 || x > w.perBar - .12; }; return { bar(api, c, self) { self.k = 1; }, modDamage: (api, c, self) => self.k && self.k !== 1 ? noteBoost(c, self.k) : undefined, hit(api, c, self) { if (c.note && one(c.note)) self.k = perfect(c) ? 1.45 : .85; }, miss(api, c, self) { if (c.note && one(c.note)) self.k = .85; } }; }),
  // ---- Combo
  R('savings_account', 'Savings Account', 'rare', ['combo', 'amp'], 'A miss only takes half of your combo. Firing the amp takes half of it too, and hits the target for 20 damage per note taken.', 'Terms and conditions apply. To them.',
    () => ({ hit(api, c, self) { self.n = combo(api); }, miss(api, c, self) { const n = Math.floor((self.n || 0) / 2) - combo(api); if (n > 0 && !c.shielded) api.combo(n); self.n = combo(api); }, ampFire(api, c, self) { const n = Math.ceil(combo(api) / 2), f = aim(api, {}); if (n <= 0) return; api.combo(-n); self.n = combo(api); if (f) api.damage(f, dmg(20) * n, { source: 'savings_account' }); } })),
  R('house_of_cards', 'House Of Cards', 'legendary', ['combo'], 'Every note in your combo adds 1% damage, up to 200%. Drop it and you lose 1 Cover for every 25 notes, up to 8.', 'Nobody breathe.',
    () => ({ modDamage: (api, c, self) => self.n > 0 ? noteBoost(c, 1 + Math.min(200, self.n) / 100) : undefined, hit(api, c, self) { self.n = Math.max((self.n || 0) + 1, combo(api)); }, miss: fall, overstrum: fall })),
  R('half_century', 'Half Century', 'uncommon', ['combo', 'crowd'], 'Every 50th note in a row hits every foe for 250.', 'He raised his bat. You raised yours.',
    () => ({ hit(api, c, self) { if ((self.n = (self.n || 0) + 1) < 50) return; self.n = 0; for (const f of foes(api)) api.damage(f, dmg(250), { source: 'half_century' }); }, miss(api, c, self) { self.n = 0; } })),
  // ---- Held notes
  R('held_breath', 'Held Breath', 'uncommon', ['sustain', 'guard'], 'Attacks that land while you hold a note, or within a bar after you let go, do half.', 'If you do not breathe, they cannot smell you.',
    (w) => ({ sustainEnd(api, c, self) { self.until = api.beat + w.perBar; }, modThreat: (api, c, self) => w.holding > 0 || api.beat <= (self.until ?? -9) ? c.n * .5 : undefined })),
  R('pedal_point', 'Pedal Point', 'rare', ['sustain'], 'A note with a beat or more of silence after it becomes a held note. Every note you hold to its end hits the target for 25.', 'He just would not leave.',
    () => ({ sustainEnd(api, c) { const f = aim(api, c); if (c.complete && !c.roll && f) api.damage(f, dmg(25), { source: 'pedal_point' }); } }),
    { stage: 1, rewrite: (notes, x) => { const out = []; for (let i = 0; i < notes.length; i++) { const n = notes[i], nx = nextOf(notes, i); if (!plain(n) || n.dur > 0 || !nx || n.kind === KIND.ROLL || notes.some((o, j) => j !== i && o.t < n.t + .002 && o.t + (o.dur || 0) > n.t)) { out.push(n); continue; } const gap = x.beat(nx) - x.beat(n); out.push(gap < .98 || x.gemAfter(n.t) - n.t < .6 ? n : { ...n, dur: Math.min((nx.t - n.t) * (gap >= 2 ? Math.min(1, 2.5 / gap) * .8 : .62), x.gemAfter(n.t) - n.t - .3) }); } return out; } }),
  R('long_goodbye', 'Long Goodbye', 'uncommon', ['sustain'], 'Hold a note to its end and the target takes 14 damage times its length in beats, squared, up to 8 beats.', 'No, you hang up.',
    () => ({ sustainEnd(api, c) { const f = aim(api, c), b = Math.min(8, c.beats || 0); if (c.complete && !c.roll && f && b > 0) api.damage(f, dmg(14) * b * b, { source: 'long_goodbye' }); } })),
  // ---- Fast hands
  R('hammer_house', 'Hammer House', 'rare', ['shred'], 'Single notes less than half a beat after a different fret become hammer-ons. They still do full damage.', 'Mind your fingers. Mind theirs less.', null,
    { stage: 3, rewrite: (notes, x) => notes.map((n, i) => { const p = notes[i - 1]; return plain(n) && p && n.kind === KIND.STRUM && single(n.lanes) && single(p.lanes) && p.lanes !== n.lanes && p.kind !== KIND.ROLL && !p.gem && n.t - p.t > .01 && x.beat(n) - x.beat(p) < .55 && !(p.t + p.dur > n.t) ? { ...n, kind: KIND.HOPO } : n; }) }),
  R('drum_school', 'Drum School', 'rare', ['shred', 'roll'], 'Held notes of two beats or more become Shred Rolls. Every strum of a roll hits for 14 more.', 'Lesson one: louder. There is no lesson two.',
    () => ({ rollTick(api, c, self) { const f = aim(api, c); if (f && every(self, 'tick', api, .08)) api.damage(f, dmg(14), { source: 'drum_school' }); } }),
    { stage: 2, rewrite: (notes, x) => notes.map((n, i) => { const nx = nextOf(notes, i); return plain(n) && n.kind !== KIND.ROLL && n.lanes && n.dur > 0 && x.beatsOf(n) >= 1.95 && !(nx && nx.t < n.t + n.dur) && !notes.some(o => o !== n && Math.abs(o.t - n.t) < .002) ? { ...n, kind: KIND.ROLL } : n; }) }),
  R('whiplash', 'Whiplash', 'uncommon', ['shred', 'beat'], 'Notes less than half a beat after the last one do 35% more damage. All others do 10% less.', 'Your neck. Their problem.',
    () => ({ modDamage: (api, c, self) => noteBoost(c, (c.note?.beat ?? api.beat) - (self.last ?? -9) < .55 ? 1.35 : .9), hit(api, c, self) { self.last = c.note?.beat ?? api.beat; }, miss(api, c, self) { self.last = c.note?.beat ?? api.beat; } })),
  // ---- Claws
  R('return_to_sender', 'Return To Sender', 'uncommon', ['parry', 'perfect'], 'A Perfect parry sends the attack back: 5 damage for every point it would have cost you.', 'Not known at this address.',
    () => ({ parry(api, c) { const f = living(c.foe) ? c.foe : null; if (f && perfect(c)) api.damage(f, dmg(5) * (c.dmg || 4), { source: 'return_to_sender' }); } })),
  R('red_rag', 'Red Rag', 'cursed', ['parry', 'alarm'], 'The Alarm never drops below 2. Every parry hits for 20, and 10 more for each Alarm level.', 'Olé. Again. Again. Again.',
    () => ({ roomEnter: rag, bar: rag, parry(api, c) { const f = living(c.foe) ? c.foe : aim(api, {}); if (f) api.damage(f, dmg(20 + 10 * Math.floor(alarm(api))), { source: 'red_rag' }); } })),
  R('claws_out', 'Claws Out', 'rare', ['parry', 'guard'], 'The first note of every fourth bar becomes a claw from the foe in front. Parry it and it takes 90 damage and you get 2 Guard.', 'Poke the bear on a schedule.',
    (w) => ({ beat(api, c, self) { const f = api.target; if (!living(f)) return; const n = Math.ceil((api.beat - w.first + 4) / w.perBar / 4 - 1e-6) * 4, b = w.first + n * w.perBar; if (self.last === n || b - api.beat > 2.5 * w.perBar || api.raid?.horizonBeat <= b) return; if (w.claw(api, b, b + w.perBar, f, 'Claws Out')) self.last = n; }, parry(api, c) { if (!w.clawOf(c.note, 'Claws Out')) return; api.guard(2); const f = living(c.foe) ? c.foe : aim(api, {}); if (f) api.damage(f, dmg(90), { source: 'claws_out' }); } })),
  R('old_scars', 'Old Scars', 'uncommon', ['parry', 'guard'], 'Once you have parried a foe five times, its attacks do a third less for as long as it lives.', 'You have seen this one. It was better live.',
    () => ({ parry(api, c, self) { if (c.foe) self[c.foe.uid] = (self[c.foe.uid] || 0) + 1; }, modThreat: (api, c, self) => c.foe && self[c.foe.uid] >= 5 ? c.n * 2 / 3 : undefined })),
  // ---- Powers and the amp
  R('hot_swap', 'Hot Swap', 'rare', ['power', 'amp'], 'Firing a power fills a fifth of the amp. Firing the amp hands you a random power.', 'Plug it in while it is running. That is the fun part.',
    (w) => ({ power: (api) => w.powerCharge(api, .2), ampFire: (api) => api.bank(w.randomPower(api)) })),
  R('light_fingers', 'Light Fingers', 'uncommon', ['power', 'crowd'], 'Every third kill hands you a random power.', 'It was in his pocket. Now it is in yours. Everyone is in pockets.',
    (w) => ({ kill(api, c, self) { if (nth(self, 'kill', 3)) api.bank(w.randomPower(api)); } })),
  R('crossed_wires', 'Crossed Wires', 'rare', ['power', 'rune'], 'Firing a power sets off every rune on your guitar three times, each as strong as a Perfect.', 'Red to red, black to black, blue to the neighbour.',
    (w) => ({ power(api) { for (let l = 0; l < 5; l++) w.strike(api, l, { acc: 'perfect', lanes: 1 << l, count: 1, damage: dmg(30), foe: aim(api, {}) }, 3); } })),
  R('nervous_amp', 'Nervous Amp', 'uncommon', ['amp'], 'The amp fills a third faster, and fires by itself the moment it is full.', 'It has been through a lot. Mostly you.',
    (w) => ({ hit(api) { if ((api.state?.amp?.charge ?? 0) >= 1 - 1e-6) w.fireAmp(api); } }), { flags: { chargeRate: 4 / 3 } }),
  // ---- Villainy
  R('grand_entrance', 'Grand Entrance', 'rare', ['star', 'frost', 'crowd'], 'Turning on Villainy hits every foe for 120 and adds 10 Frost, which freezes most of them solid. It costs you 3 Cover.', 'Doors open. Music stops. Somebody drops a tray.',
    () => ({ starOn(api) { pay(api, 3, 1, 'Grand Entrance'); for (const f of foes(api)) { api.damage(f, dmg(120), { source: 'grand_entrance' }); if (living(f) && !frozen(f)) api.status(f, 'frost', STATUS.frost.at); } } })),
  R('open_bar', 'Open Bar', 'rare', ['star', 'crowd'], 'Every kill while Villainy burns gives 15% of it back and 2 Guard.', 'Nobody asked who was paying. That was their first mistake.',
    (w) => ({ kill(api) { if (w.star) { api.star(.15); api.guard(2); } } })),
  // ---- Doors and the Alarm
  R('fire_exit', 'Fire Exit Key', 'uncommon', ['doors', 'blood'], 'Playing the gem of a door marked with the highest danger heals 4 Cover.', 'This door is alarmed. It should be.',
    () => ({ door(api, c) { if (c.chosen !== false && (c.door?.sign?.danger || 0) >= 3) api.heal(4); } })),
  R('dinner_bell', 'Dinner Bell', 'rare', ['alarm'], 'At Alarm 3 or higher you do 35% more damage. Below that you do 10% less.', 'They come running. It saves so much walking.',
    () => ({ modDamage: (api, c) => boost(c, alarm(api) >= 3 ? 1.35 : .9) })),
  // ---- Helping hands
  R('green_hand', 'The Green Hand', 'rare', ['clone', 'rune'], 'The green fret plays itself: single green notes are hit for you, claws and all. They are never Perfects and never charge the amp.', 'It came with the guitar. It waves sometimes.',
    () => ({ raidStart: (api) => api.autoplay(1) })),
  R('hired_bassist', 'Hired Bassist', 'uncommon', ['clone', 'beat'], 'On every beat where you have nothing to play, a hired bassist hits the target for 18.', 'His name is Neil. Do not look at Neil.',
    () => ({ hit(api, c, self) { const b = c.note?.beat ?? api.beat; if (offBeat(b) < .13) self.last = Math.round(b); }, miss(api, c, self) { const b = c.note?.beat ?? api.beat; if (offBeat(b) < .13) self.last = Math.round(b); }, beat(api, c, self) { const b = Math.round(api.beat) - 1; if (self.seen !== undefined && self.last !== b) { const f = aim(api, {}); if (f) api.damage(f, dmg(18), { source: 'hired_bassist' }); } self.seen = b; } })),
  // ---- Runes and frets
  R('arpeggiator', 'Arpeggiator', 'rare', ['chord', 'rune'], 'Two different frets played within half a beat react as if they were a chord.', 'One finger at a time, like a pickpocket.', null, { flags: { arpeggio: true } }),
  R('chemistry_set', 'Chemistry Set', 'rare', ['chord', 'rune'], 'The first two times each reaction goes off in a room, it goes off twice.', 'Ages eight and up. Way up.', null, { flags: { chemistry: true } }),
  R('round_trip', 'Round Trip', 'rare', ['rune'], 'Green and orange share their runes: a hit on one also sets off the rune on the other.', 'Out through the green door, back through the orange one.',
    (w) => ({ hit(api, c) { if (has(c, 0) !== has(c, 4)) w.strike(api, has(c, 0) ? 4 : 0, c); } }), { frets: 5 }),
  R('monochrome', 'Monochrome', 'legendary', ['rune'], 'A rune that sits on two or more frets strikes twice.', 'Any colour you like, as long as it is this one.', null, { flags: { monochrome: true } }),
  R('full_spectrum', 'Full Spectrum', 'uncommon', ['rune', 'crowd'], 'Set off four different runes in a row without repeating one and every foe takes 150 damage.', 'Taste it. Actually, do not.',
    (w) => ({ hit(api, c, self) { const seq = self.seq ??= []; for (let l = 0; l < 5; l++) { const e = has(c, l) && w.build.runes[l]; if (!e) continue; const i = seq.indexOf(e); if (i >= 0) seq.splice(0, i + 1); seq.push(e); if (seq.length >= 4) { seq.length = 0; for (const f of foes(api)) api.damage(f, dmg(150), { source: 'full_spectrum' }); } } } })),
  R('four_fingers', 'Four-Fingered Discount', 'uncommon', ['lane'], 'Orange notes move to blue. Hits on blue do 10% less damage.', 'He never needed the little one. He kept it, though.',
    () => ({ modDamage: (api, c) => isNote(c) && has(c, 3) ? c.n * .9 : undefined }),
    { frets: 5, rewrite: (notes) => each(notes, n => n.lanes & 16 ? { ...n, lanes: n.lanes & 15 | 8, kind: n.kind === KIND.HOPO ? KIND.STRUM : n.kind, moved: true } : n) }),
  R('drop_d', 'Drop D', 'rare', ['open', 'crowd'], 'Single green notes on the beat become open strums. Open strums hit every foe and set off the green rune.', 'Tuned down. Way, way down.',
    (w) => ({ hit(api, c) { if (c.lanes) return; for (const f of others(api, c.foe)) api.damage(f, c.damage, { source: 'drop_d' }); w.strike(api, 0, { ...c, lanes: 1, count: 1 }); } }),
    { rewrite: (notes, x) => each(notes, (n, i) => n.lanes === 1 && n.kind !== KIND.ROLL && offBeat(x.beat(n)) < .1 ? { ...n, lanes: 0, kind: KIND.STRUM, moved: true } : n) }),
  // ---- Deals you will tell people about
  R('unpaid_electricity', 'Unpaid Electricity', 'cursed', ['dark'], 'Every room starts with the lights out for 8 seconds. Until they are back you do 60% more damage.', 'Final notice. Final, final notice.',
    () => ({ roomEnter(api, c, self) { self.until = api.t + 8; api.sabotageSelf('blackout'); }, modDamage: (api, c, self) => api.t < (self.until ?? -9) ? boost(c, 1.6) : undefined })),
  R('rushed_job', 'Rushed Job', 'cursed', ['perfect', 'rune'], 'Your hit window is 20% tighter. Every Perfect sets its runes off again and hits for another 30%.', 'Fast, cheap, good. Pick two. Not good.',
    (w) => ({ raidStart: (api) => api.tune({ window: .8 }, Infinity), hit(api, c) { if (!perfect(c) || !living(c.foe)) return; api.damage(c.foe, c.damage * .3, { source: 'rushed_job' }); for (let l = 0; l < 5; l++) if (has(c, l)) w.strike(api, l, c); } })),
];
/** What may knock over one foe after the other does so a moment apart: it reads better, and no chain is ever deeper than one step. */
function domino(api, n, source, element) { api.after(.1, () => { const f = source === 'pass_it_on' ? weakest(foes(api)) : aim(api, {}); if (f) api.damage(f, n, { source, element }); }); }
function rag(api) { const a = alarm(api); if (a < 2) api.alarm(2 - a); }
function fall(api, c, self) { const n = self.n || 0; if (n >= 25 && combo(api) < n && !c.shielded) pay(api, Math.min(8, Math.floor(n / 25)), 1, 'House Of Cards'); self.n = combo(api); }
export const RELIC = Object.fromEntries(RELICS.map(r => [r.id, r]));
