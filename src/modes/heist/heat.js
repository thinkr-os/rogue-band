/**
 * Heat: win a Heist to unlock the next level. Levels add up, so Heat 6 has rules 1 to 6 in force.
 * `fx` is read by heist.js. Contracts come from src/game and are drawn per show.
 */
export const HEAT = [
  { level: 0, name: 'Cold Case', text: 'Nobody knows you are in town.', fx: {} },
  { level: 1, name: 'Somebody Talked', text: 'High-Security Gigs come with a Contract.', fx: { eliteContracts: 1 } },
  { level: 2, name: 'Undercover Fans', text: 'You lose 25% more Cover.', fx: { damage: 1.25 } },
  { level: 3, name: 'Price Of Fame', text: 'Shops charge 30% more.', fx: { shop: 1.3 } },
  { level: 4, name: 'On The Radar', text: 'From act two, one gig in two has a Contract. A clean getaway allows 6% fewer misses.', fx: { gigContracts: .5, tight: .94 } },
  { level: 5, name: 'Bosses Practise Too', text: 'Bosses play better, and fight you under a Contract.', fx: { boss: .05, bossContracts: 1 } },
  { level: 6, name: 'Thin Walls', text: 'You start with 20 less Cover.', fx: { coverMax: -20 } },
  { level: 7, name: 'Light Sleeper', text: 'Hideouts heal a third less.', fx: { rest: .67 } },
  { level: 8, name: 'Two-Factor Security', text: 'High-Security Gigs come with two Contracts, and you lose 15% more Cover.', fx: { eliteContracts: 1, damage: 1.15 } },
  { level: 9, name: 'Slim Pickings', text: 'One less perk to choose from.', fx: { choices: -1 } },
  { level: 10, name: 'Everyone Knows Your Name', text: 'Every gig has a Contract, bosses play better again, and you lose 15% more Cover.', fx: { gigContracts: 1, boss: .04, sting: 1, damage: 1.15 } },
];
export const MAX_HEAT = HEAT.length - 1;
export function heatRules(level) {
  const o = { eliteContracts: 0, gigContracts: 0, bossContracts: 0, damage: 1, shop: 1, boss: 0, coverMax: 0, rest: 1, choices: 0, sting: 0, tight: 1 };
  for (const h of HEAT.slice(1, level + 1)) for (const k in h.fx) o[k] = ['damage', 'shop', 'rest', 'tight'].includes(k) ? o[k] * h.fx[k] : k === 'gigContracts' ? Math.max(o[k], h.fx[k]) : o[k] + h.fx[k];
  return o;
}
/**
 * The three Heroes you meet, one per act. Every act is harder than the one before: `edge` comes on top of the Hero's or guard's own (districts.js, foes.js),
 * `hit` multiplies the Cover every slip costs, `slack` the misses a clean getaway allows (offers.js).
 * Career Heroes on their night off, and in a much worse mood. */
export const ACTS = [
  { name: 'The Way In', text: 'Side doors, fire escapes, a very long ventilation shaft.', q: [0, .5], venues: ['rustbucket', 'slacktide', 'pallbearer'], heroes: ['wade', 'grace', 'chip'], edge: -.06, hit: 1, slack: 1.04 },
  { name: 'The Vault', text: 'It is getting loud. That is mostly you.', q: [.2, .78], venues: ['arcnine', 'widows', 'pallbearer'], heroes: ['dex', 'skip', 'grace'], edge: -.03, hit: 1.12, slack: .93 },
  { name: 'The Way Out', text: 'Every siren in the city is in tune.', q: [.42, 1], venues: ['undercroft', 'halo', 'widows'], heroes: ['constance', 'max'], edge: .01, hit: 1.25, slack: .84 },
];
