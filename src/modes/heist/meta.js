/** What survives a run: favours buy permanent upgrades and new perks for the pool. */
export const UPGRADES = [
  { id: 'bail', name: 'Bail Money', text: '6 more Cover at the start of every run.', max: 3, cost: [6, 14, 26], fx: { coverMax: 6 } },
  { id: 'fund', name: 'Getaway Fund', text: 'Start every run with 50 more swag.', max: 3, cost: [5, 11, 20], fx: { swag: 50 } },
  { id: 'inside', name: 'Inside Man', text: 'Pick a common perk before the first song.', max: 1, cost: [12], fx: { startPick: 1 } },
  { id: 'second', name: 'Second Opinion', text: 'One more reroll in every act.', max: 2, cost: [8, 18], fx: { rerolls: 1 } },
  { id: 'scanner', name: 'Police Scanner', text: 'See what the mystery stops really are.', max: 1, cost: [14], fx: { reveal: 1 } },
  { id: 'friends', name: 'Friends In Low Places', text: 'Shops are 10% cheaper.', max: 2, cost: [9, 20], fx: { shop: .9 } },
  { id: 'songbook', name: 'Thicker Songbook', text: 'One more song to choose from at every gig.', max: 1, cost: [16], fx: { songs: 1 } },
  { id: 'papers', name: 'Forged Papers', text: 'Once per run, running out of Cover leaves you with 15 instead. No use against a boss.', max: 1, cost: [30], fx: { papers: 1 } },
  { id: 'tea', name: 'Decent Kettle', text: 'Hideouts heal 12% more.', max: 2, cost: [8, 17], fx: { rest: 1.12 } },
  { id: 'rumours', name: 'Nasty Rumours', text: 'Bosses play slightly worse.', max: 2, cost: [12, 24], fx: { boss: -.015 } },
];
export const UPGRADE = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
/** Packs add perks to the pool. The names match `pack` in perks.js. */
export const PACKS = [
  { id: 'vice', name: 'Meet The Vice', text: 'Adds Surgeon, Dead Eye and Perpetual Motion to what you can find.', cost: 10 },
  { id: 'cult', name: 'Join The Cult', text: 'Adds Last Words, Hostage Note, Cracked Crown and Absolute Power.', cost: 10 },
  { id: 'smugglers', name: 'Know A Smuggler', text: 'Adds Boomerang, Arms Dealer and The Armoury.', cost: 10 },
  { id: 'demolition', name: 'Hire Demolition', text: 'Adds Bass Case and Earthmover.', cost: 8 },
  { id: 'accountants', name: 'Get An Accountant', text: 'Adds Loan Shark, Bootlegger, Airtight Alibi and Blood Diamond Pick.', cost: 10 },
];
export function metaRules(upgrades) {
  const o = { coverMax: 0, swag: 0, startPick: 0, rerolls: 0, reveal: 0, shop: 1, songs: 0, papers: 0, rest: 1, boss: 0 };
  for (const u of UPGRADES) for (let i = 0; i < Math.min(u.max, upgrades[u.id] || 0); i++) for (const k in u.fx) o[k] = k === 'shop' || k === 'rest' ? o[k] * u.fx[k] : o[k] + u.fx[k];
  return o;
}
