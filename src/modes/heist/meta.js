/**
 * What survives a run: favours buy permanent upgrades and new perks for the pool. Only what opens a door is still for sale here. Whatever just made a number bigger
 * (`moved`) is in the skill trees of the characters now, and paid back (people/roster.js); src/dungeon keeps the whole list.
 */
export const UPGRADES_ALL = [
  { id: 'bail', name: 'Mum\'s Sandwiches', text: '6 more Morale at the start of every tour.', max: 3, cost: [6, 14, 26], fx: { coverMax: 6 }, moved: true },
  { id: 'fund', name: 'Tour Fund', text: 'Start every tour with 50 more swag.', max: 3, cost: [5, 11, 20], fx: { swag: 50 }, moved: true },
  { id: 'inside', name: 'Local Contact', text: 'Pick a common perk before the first song.', max: 1, cost: [12], fx: { startPick: 1 } },
  { id: 'second', name: 'Second Opinion', text: 'One more reroll in every act.', max: 2, cost: [8, 18], fx: { rerolls: 1 } },
  { id: 'scanner', name: 'Advance Party', text: 'See what the mystery stops really are.', max: 1, cost: [14], fx: { reveal: 1 } },
  { id: 'friends', name: 'Friends In Low Places', text: 'Shops are 10% cheaper.', max: 2, cost: [9, 20], fx: { shop: .9 }, moved: true },
  { id: 'songbook', name: 'Thicker Songbook', text: 'One more song to choose from at every gig.', max: 1, cost: [16], fx: { songs: 1 } },
  { id: 'papers', name: 'Reunion Tour', text: 'Once per tour, running out of Morale leaves you with 15 instead. No use against a Headliner.', max: 1, cost: [30], fx: { papers: 1 } },
  { id: 'tea', name: 'Decent Kettle', text: 'Days off restore 12% more Morale.', max: 2, cost: [8, 17], fx: { rest: 1.12 }, moved: true },
  { id: 'rumours', name: 'Nasty Rumours', text: 'Headliners play slightly worse.', max: 2, cost: [12, 24], fx: { boss: -.015 }, moved: true },
];
export const UPGRADES = UPGRADES_ALL.filter(u => !u.moved), UPGRADES_MOVED = UPGRADES_ALL.filter(u => u.moved);
export const UPGRADE = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
/** Packs add perks to the pool. The names match `pack` in perks.js. */
export const PACKS = [
  { id: 'vice', name: 'Meet The Vice', text: 'Adds Surgeon, Dead Eye and Perpetual Motion to what you can find.', cost: 10 },
  { id: 'cult', name: 'Join The Cult', text: 'Adds Last Words, Overstayer, Cracked Crown and Absolute Power.', cost: 10 },
  { id: 'smugglers', name: 'Hire The Roadies', text: 'Adds Boomerang, Pedal Dealer and The Pedalboard.', cost: 10 },
  { id: 'demolition', name: 'Buy Some Pyro', text: 'Adds Bass Case and Earthmover.', cost: 8 },
  { id: 'accountants', name: 'Get A Manager', text: 'Adds Shark Of A Manager, Bootlegger, Technical Difficulties and Solid Gold Plectrum.', cost: 10 },
];
export function metaRules(upgrades) {
  const o = { startPick: 0, rerolls: 0, reveal: 0, songs: 0, papers: 0 };
  for (const u of UPGRADES) for (let i = 0; i < Math.min(u.max, upgrades[u.id] || 0); i++) for (const k in u.fx) o[k] += u.fx[k];
  return o;
}
