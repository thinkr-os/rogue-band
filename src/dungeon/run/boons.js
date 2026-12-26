/**
 * What the run brings into a song besides the guitar: favours from events, the angle of the job, contracts and a Hero who was softened up.
 * All of it becomes Effects for the Raid. Their memory (`self`) lasts for one song.
 */
const B = (id, name, text, hooks) => ({ id, name, text, order: 70, hooks });
export const RAID_BOONS = [
  B('umbrella', 'Bulletproof Umbrella', 'The first three attacks that land in a song cost no Cover.', { modThreat: (api, c, self) => (self.n || 0) < 3 ? 0 : undefined, threatLanded(api, c, self) { self.n = (self.n || 0) + 1; } }),
  B('charged', 'Live Outlet', 'Your amp starts the song charged.', { raidStart: (api) => api.charge(1) }),
  B('decoy', 'The Understudy', 'Attacks cost 25% less Cover.', { modThreat: (api, c) => c.n * .75 }),
  B('no_photos', 'No Photos, Please', 'The Alarm rises a third slower.', { modAlarm: (api, c) => c.n > 0 ? c.n * .67 : undefined }),
  B('old_advice', 'The Baron\'s Advice', 'You do 25% more damage to elites, guards and bosses.', { modDamage: (api, c) => c.foe && (c.foe.elite || c.foe.boss) ? c.n * 1.25 : undefined }),
  B('garys_brothers', 'Gary\'s Brothers', 'Attacks cost 15% more Cover.', { modThreat: (api, c) => c.n * 1.15 }),
  // the Daily's twists
  B('glass_day', 'Everybody Is Made Of Glass', 'You do 60% more damage, and so do they.', { modDamage: (api, c) => c.n * 1.6, modThreat: (api, c) => c.n * 1.6 }),
  B('payday', 'Payday', 'You find twice as much swag, but nothing heals you inside a song.', { modSwag: (api, c) => c.n > 0 ? c.n * 2 : undefined, modHeal: (api, c) => c.n > 0 ? 0 : undefined }),
  B('siren_day', 'Siren Test Day', 'Every song starts with the Alarm at 2, and every foe that falls calms it a little.', { raidStart: (api) => api.alarm(2), kill: (api) => api.alarm(-.15) }),
  B('vest_day', 'Free Vest With Every Ticket', 'Every room starts with 6 Guard. You do 10% less damage.', { roomEnter: (api) => api.guard(6), modDamage: (api, c) => c.n * .9 }),
  B('riposte_day', 'An Eye For An Eye', 'Every parry strikes back for 60. Your notes do 15% less.', { parry(api, c) { if (c.foe?.hp > 0) api.damage(c.foe, 60, { source: 'riposte_day' }); }, modDamage: (api, c) => c.source === 'note' ? c.n * .85 : undefined }),
  B('amp_day', 'High Voltage', 'Your amp charges twice as fast. The Alarm climbs a third faster.', { modCharge: (api, c) => c.n * 2, modAlarm: (api, c) => c.n > 0 ? c.n * 1.33 : undefined }),
  B('villain_day', 'National Villainy Day', 'You walk in with Villainy ready. While it is off, attacks cost 10% more.', { raidStart: (api) => api.star(1), starOn(api, c, self) { self.on = true; }, starOff(api, c, self) { self.on = false; }, modThreat: (api, c, self) => self.on ? undefined : c.n * 1.1 }),
];
export const RAID_BOON = Object.fromEntries(RAID_BOONS.map(b => [b.id, b]));

/**
 * Contracts for a song with foes in it. `mod` is a modifier of the game itself (src/game/modifiers.js), the others are Effects.
 * Only rules that still make sense when the dungeon rewrites the notes are here. `pay`: share of the job's price on top.
 */
export const TERMS = [
  { id: 'hidden', name: 'Off The Books', icon: 'eye', text: 'Notes go dark halfway down the highway.', sting: 2, pay: .4, mod: 'hidden' },
  { id: 'fadeIn', name: 'Late Arrivals', icon: 'fog', text: 'Notes step out of the dark right in front of you.', sting: 1, pay: .3, mod: 'fadeIn' },
  { id: 'noGoods', name: 'Zero Tolerance', icon: 'target', text: 'Great or better. A Good is as bad as a miss.', sting: 3, pay: .5, mod: 'noGoods' },
  { id: 'cleanHands', name: 'Clean Hands', icon: 'hand', text: 'No Villainy in this song.', sting: 2, pay: .4, mod: 'cleanHands' },
  { id: 'emptyPockets', name: 'Empty Pockets', icon: 'pocket', text: 'No powers in this song.', sting: 1, pay: .25, mod: 'emptyPockets' },
  { id: 'mirror', name: 'Through The Looking Glass', icon: 'mirror', text: 'Every line runs the other way.', sting: 1, pay: .2, mod: 'mirror' },
  { id: 'noHopo', name: 'By Hand Only', icon: 'pick', text: 'No hammer-ons, no taps. Every note takes a strum.', sting: 2, pay: .35, mod: 'noHopo' },
  { id: 'doubleNotes', name: 'Buy One, Get One', icon: 'twin', text: 'Single notes arrive with a friend. Almost everything is a chord.', sting: 2, pay: .45, mod: 'doubleNotes' },
  { id: 'glassJaw', name: 'Glass Jaw', icon: 'glass', text: 'Attacks cost 35% more Cover.', sting: 2, pay: .45, hooks: { modThreat: (api, c) => c.n * 1.35 } },
  { id: 'heavyHands', name: 'Heavy Hands', icon: 'fist', text: 'Every stray strum costs 1 Cover, though never your last.', sting: 1, pay: .25, hooks: { overstrum: (api) => api.hurt(1, 'Heavy Hands') } },
  { id: 'announced', name: 'Announced In Advance', icon: 'siren', text: 'The song starts with the Alarm at 2.', sting: 1, pay: .35, hooks: { raidStart: (api) => api.alarm(2) } },
  { id: 'dry', name: 'Dry House', icon: 'drop', text: 'Nothing heals you in this song.', sting: 2, pay: .3, hooks: { modHeal: (api, c) => c.n > 0 ? 0 : undefined } },
  { id: 'unplugged', name: 'Unplugged', icon: 'plug', text: 'Your amp charges half as fast.', sting: 1, pay: .2, hooks: { modCharge: (api, c) => c.n > 0 ? c.n / 2 : undefined } },
  { id: 'reinforced', name: 'Union Security', icon: 'shield', text: 'Every foe has 20% more health.', sting: 2, pay: .4, hooks: { foeSpawn: (api, c) => { if (!c.followed && c.foe?.max) { c.foe.max *= 1.2; c.foe.hp *= 1.2; } } } },
];
export const TERM = Object.fromEntries(TERMS.map(t => [t.id, t]));
/** A rider as the UI prints every contract. */
export const termView = (id) => { const t = TERM[id]; return t ? { id, name: t.name, text: t.text, icon: t.icon, sting: t.sting, mult: 1 + t.pay, multText: `+${Math.round(t.pay * 100)}% swag` } : null; };
export const drawTerms = (r, n, { sting = 2, not = [] } = {}) => r.shuffle(TERMS.filter(t => t.sting <= sting && !not.includes(t.id))).slice(0, n).map(t => t.id);
export const termPay = (ids) => ids.reduce((s, id) => s + (TERM[id]?.pay || 0), 0);
export const termMods = (ids) => ids.map(id => TERM[id]?.mod).filter(Boolean);

/** Everything above for one song. `soft`: how much health the Hero is missing, 0..1. */
export function runEffects({ boons = [], terms = [], angle = null, soft = 0 }) {
  const out = boons.map(id => RAID_BOON[id]).filter(Boolean).map(b => ({ ...b, id: 'boon:' + b.id }));
  for (const id of terms) if (TERM[id]?.hooks) out.push({ id: 'term:' + id, name: TERM[id].name, text: TERM[id].text, order: 70, hooks: TERM[id].hooks });
  if (angle === 'quick') out.push(B('angle:quick', 'In And Out', 'Attacks cost 25% less Cover in this song.', { modThreat: (api, c) => c.n * .75 }));
  if (soft > 0) out.push(B('soft', 'Softened Up', `Whoever owns this song starts with ${Math.round(soft * 100)}% less health.`, { foeSpawn(api, c) { const f = c.foe; if (f?.boss && !c.followed && f.hp > 0) f.hp = f.max = Math.max(1, Math.round(f.max * (1 - soft))); } }));   // the whole bar shrinks: a Hero's phases begin at parts of it
  return out;
}
