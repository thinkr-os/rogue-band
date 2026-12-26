import { PERKS, PERK, CREWS, crewCount, perkCard as oldCard } from '../../modes/heist/perks.js';
/**
 * The sixty stat perks in a world with Cover instead of a rock meter and foes instead of a score.
 *
 * Everything a perk does to the session itself (combo, Villainy, powers, timing) keeps working through PlayRequest.perks and `tuning`, untouched.
 * What used to touch the score or the rock meter gets a second life here as one Effect for the Raid, and a text that says so. This table lists
 * only those perks and crew bonuses; the rest are printed as they are.
 *   dmg: share added to damage, by kind of note · threat: factor on what attacks cost · heal: factor on healing
 *   on: { streak|perfects: [every, do, n], sustain|drop|power|starOn: [do, n], low: [do, n] }   do: 'all' | 'target' damage, 'guard', 'heal'
 */
export const RAID_PERKS = {
  snowball: { text: 'Every 50 notes in a row hit every foe for 120 damage.', on: { streak: [50, 'all', 120] } },
  no_witnesses: { text: 'Maximum multiplier +1. Attacks cost 15% more Cover.', threat: 1.15 },
  iron_grip: { text: 'One missed note per song is forgiven, claw or not: combo and Cover do not notice.' },
  second_wind: { text: 'Deploying Villainy gives you 5 Guard.', on: { starOn: ['guard', 5] } },
  monologue: { text: 'Villainy triples your damage instead of doubling it, but burns 20% faster.' },
  absolute_power: { text: 'Villainy multiplies your damage by one more, and phrases give 25% more of it.' },
  cracked_crown: { text: 'Villainy multiplies your damage by two more. Phrases give 35% less of it.' },
  screamer: { text: 'Held notes do 60% more damage.', dmg: { hold: .6 } },
  seasick: { text: 'Finishing a held note gives you 1 Guard, up to 6 per room.', on: { sustain: ['guard', 1, 6] } },
  hostage_note: { text: 'Finishing any held note gives 3% Villainy, and held notes do 20% more damage.', dmg: { hold: .2 } },
  rubber_wrist: { text: 'Held notes do 25% more damage, hammer-ons and taps 12% more.', dmg: { hold: .25, hopo: .12 } },
  arms_dealer: { text: 'Firing a power hits every foe for 90 damage. Powers turn up 20% more often.', on: { power: ['all', 90] } },
  clean_cuts: { text: 'Perfects do 10% more damage.', dmg: { perfect: .1 } },
  surgeon: { text: '25 Perfects in a row hit the target for 220 damage. The hit window is 10% tighter.', on: { perfects: [25, 'target', 220] } },
  dead_eye: { text: 'Perfects do 35% more damage. The hit window is 15% tighter.', dmg: { perfect: .35 } },
  drum_roll: { text: 'Shred Rolls do double damage and give 10% Villainy.', dmg: { roll: 1 } },
  drop_dealer: { text: 'Everything you play does 25% more damage during a drop Fever.', dmg: { fever: .25 } },
  afterparty: { text: 'Drop Fevers last 50% longer, and you do 10% more damage in them.', dmg: { fever: .1 } },
  bass_case: { text: 'Every drop hands you a random power, and you do 10% more damage during a Fever.', dmg: { fever: .1 } },
  power_chords: { text: 'Chords do 15% more damage.', dmg: { chord: .15 } },
  earthmover: { text: 'You do 50% more damage during a Fever, and every drop gives 50% Villainy.', dmg: { fever: .5 } },
  thick_skin: { text: 'Attacks cost 9% less Cover.', threat: .91 },
  teflon: { text: 'Attacks cost 16% less Cover.', threat: .84 },
  back_door: { text: 'Once per song, when Cover falls below 25, you get 15 Guard.', on: { low: ['guard', 15] } },
  alibi: { text: 'The first song you walk out of in each act costs you nothing.' },
  glass_guitar: { text: 'All damage +30%. Attacks cost 35% more Cover.', dmg: { all: .3 }, threat: 1.35 },
  caffeine: { text: 'All damage +22%, Perfect window +20%. The hit window is 18% tighter.', dmg: { all: .22 } },
  haunted_amp: { text: 'Powers turn up twice as often. Everything that heals you heals a third less.', heal: .67 },
  blood_money: { text: '60% more swag. Attacks cost 25% more Cover.', threat: 1.25 },
};
export const RAID_CREWS = {
  venom: { 5: { text: 'Villainy multiplies your damage by one more' } },
  bend: { 3: { text: 'Held notes do 30% more damage and feed Villainy 25% faster', dmg: { hold: .3 } }, 5: { text: 'Every note held to the end hits the target for 40', on: { sustain: ['target', 40] } } },
  steady: { 3: { text: 'Perfects do 8% more damage', dmg: { perfect: .08 } } },
  thunder: { 3: { text: 'Drop Fever lasts 25% longer, and you do 10% more damage in it', dmg: { fever: .1 } }, 5: { text: 'Every drop hits every foe for 300', on: { drop: ['all', 300] } } },
  hide: { 5: { text: 'Once per song, when Cover falls below 25, you get 15 Guard', on: { low: ['guard', 15] } } },
};
/** Run stats that used to work through the end-of-song hit, now on every claw. The run no longer applies `damage` itself. */
const seen = new Set(['blood_money', 'teflon']);
export const perkText = (id) => RAID_PERKS[id]?.text ?? PERK[id]?.text ?? '';
export const perkText2 = (crew, at) => RAID_CREWS[crew]?.[at]?.text ?? CREWS[crew][at].text;

/** A perk as every card in the game looks: the old view-model with this mode's words in it. */
export function perkCard(id, owned = []) {
  const c = oldCard(id, owned); if (!c) return null; c.text = perkText(id); c.kind = 'perk'; c.icon = c.crews[0]?.icon || 'mask';
  for (const k of c.crews) k.bonusText = perkText2(k.id, k.have + 1 >= 5 ? 5 : 3); return c;
}

const KINDS = ['all', 'perfect', 'chord', 'hopo', 'hold', 'roll', 'fever'];
/** Everything owned that matters inside a raid, folded together: [{id, n}] and boons (which may carry `mods` of the old vocabulary). */
export function foldPerks(owned, boons = []) {
  const o = { dmg: Object.fromEntries(KINDS.map(k => [k, 0])), threat: 1, heal: 1, star: 0, on: [], any: false }, add = (x, n = 1) => { if (!x) return; o.any = true; for (let i = 0; i < n; i++) { for (const k in x.dmg || {}) o.dmg[k] += x.dmg[k]; if (x.threat) o.threat *= x.threat; if (x.heal) o.heal *= x.heal; for (const k in x.on || {}) o.on.push([k, ...x.on[k]]); } };
  for (const { id, n } of owned) { add(RAID_PERKS[id], n); const m = PERK[id]?.mods?.starMult; if (m) { o.star += m * n; o.any = true; } if (!RAID_PERKS[id] && PERK[id]?.run?.damage && !seen.has(id)) o.threat *= PERK[id].run.damage ** n; }
  const c = crewCount(owned); for (const k in c) for (const at of [3, 5]) if (c[k] >= at) { add(RAID_CREWS[k]?.[at]); const m = CREWS[k][at].mods?.starMult; if (m) { o.star += m; o.any = true; } }
  for (const b of boons) { const m = b.mods; if (!m) continue; o.any = true; if (m.scoreMult) o.dmg.all += (m.scoreMult - 1) * .6; if (m.sustainScore) o.dmg.hold += (m.sustainScore - 1) * .6; if (m.rockDrain) o.threat *= 1 + (m.rockDrain - 1) * .6; }
  return o;
}
/** ... as one Effect. Stat perks run last. */
export function perkEffect(owned, boons = []) {
  const p = foldPerks(owned, boons); if (!p.any) return null; const by = (k) => p.on.filter(x => x[0] === k);
  const go = (api, act, n, foe) => { if (act === 'guard') api.guard(n); else if (act === 'heal') api.heal(n); else if (act === 'all') { for (const f of [...(api.foes || [])]) if (f.hp > 0) api.damage(f, n, { source: 'perk' }); } else { const f = foe?.hp > 0 ? foe : api.target; if (f) api.damage(f, n, { source: 'perk' }); } };
  const hooks = {}, d = p.dmg, note = d.perfect || d.chord || d.hopo || d.fever || d.hold || d.roll, streak = by('streak'), perfects = by('perfects'), sustain = by('sustain'), low = by('low'), drop = by('drop');
  if (d.all || note || p.star) hooks.modDamage = (api, c, self) => {
    if (c.source === 'perk') return; let k = 1 + d.all; const played = c.source === 'note';
    if (played) { if (c.acc === 'perfect') k += d.perfect; if ((c.count || 1) > 1) k += d.chord; const kind = c.note?.kind; if (kind === 1 || kind === 2) k += d.hopo; if (c.note?.fever >= 0) k += d.fever; } else if (c.source === 'hold') k += d.hold; else if (c.source === 'roll') k += d.roll;
    if (p.star && self.star && (played || c.source === 'hold' || c.source === 'roll')) k *= 1 + p.star / 2; return k === 1 ? undefined : c.n * k;
  };
  if (p.star || by('starOn').length) { hooks.starOn = (api, c, self) => { self.star = true; for (const [, act, n] of by('starOn')) go(api, act, n); }; hooks.starOff = (api, c, self) => { self.star = false; }; }
  if (p.threat !== 1) hooks.modThreat = (api, c) => c.n * p.threat; if (p.heal !== 1) hooks.modHeal = (api, c) => c.n > 0 ? c.n * p.heal : undefined;
  if (streak.length || perfects.length || drop.length) {
    hooks.hit = (api, c, self) => {
      const f = c.note?.fever ?? -1; if (f >= 0 && self.drop !== f) { self.drop = f; for (const [, act, n] of drop) go(api, act, n, c.foe); }   // the first note you land in a Fever is the drop
      if (c.auto) return; self.n = (self.n || 0) + 1; self.p = c.acc === 'perfect' ? (self.p || 0) + 1 : 0; for (const [, every, act, n] of streak) if (self.n % every === 0) go(api, act, n, c.foe); for (const [, every, act, n] of perfects) if (self.p && self.p % every === 0) go(api, act, n, c.foe);
    };
    hooks.miss = (api, c, self) => { if (!c.shielded) self.n = self.p = 0; }; hooks.overstrum = (api, c, self) => { self.n = self.p = 0; };
  }
  if (sustain.length) { hooks.roomEnter = (api, c, self) => { self.held = 0; }; hooks.sustainEnd = (api, c, self) => { if (!c.complete) return; for (const [, act, n, max] of sustain) { if (max && (self.held = (self.held || 0) + 1) > max) continue; go(api, act, n); } }; }
  if (by('power').length) hooks.power = (api) => { for (const [, act, n] of by('power')) go(api, act, n); };
  if (low.length) hooks.coverLost = (api, c, self) => { const cover = api.state?.cover ?? 100; if (self.low || cover >= 25 || cover <= 0) return; self.low = true; for (const [, act, n] of low) go(api, act, n); };
  return { id: 'perks', name: 'Your crew', text: 'What the people you hired do.', order: 90, hooks };
}
export { PERKS, PERK, CREWS };
