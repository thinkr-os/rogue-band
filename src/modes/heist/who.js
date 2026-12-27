/**
 * Who does the job. Everybody brings a trick (`mods`, `run`: the vocabulary of ../rules.js and perks.js), a weakness, and one friend: a perk they
 * start with, which points at the crew they work best with. Ids are the villains of ../catalog.js, so owning one there opens them here;
 * the others also open by doing Heists (`open` reads the Heist part of the save).
 */
export const CAST = [
  { id: 'vane', trick: 'House Calls', text: 'Recovers 3 Morale after every song.', flaw: 'Bills late: 10% less swag.', perk: 'steady_hands', style: 'The careful one. Slip up a little, patch it up, carry on.', run: { coverPerGig: 3, swag: .9 } },
  { id: 'stitch', trick: 'Loose Stitching', text: 'A miss keeps a third of the streak, and one miss per song never happened.', flaw: 'Straw fingers: Perfect hits pay 10% less.', perk: 'running_start', style: 'The forgiving one. Good for songs you barely know.', mods: { streakKeep: .34, forgive: 1, perfectScore: .9 } },
  { id: 'boiler', trick: 'Full Pressure', text: 'Chords pay 30% more, and misses hurt the rock meter 15% less.', flaw: 'Heavy hands: HOPOs and taps pay 15% less.', perk: 'power_chords', style: 'The loud one. Wants big songs with fat chords.', mods: { chordScore: 1.3, rockDrain: .85, hopoScore: .85 } },
  { id: 'hollow', trick: 'Vow Of Silence', text: 'Every song starts with the Rogue meter at 20%, and it burns 15% slower.', flaw: 'Never talks it out: 10 less Morale.', perk: 'evil_eye', style: 'The patient one. Save it up, then let go.', mods: { starStart: .2, starDrain: .85 }, run: { coverMax: -10 }, open: m => m.bosses >= 1, lock: 'Beat a Headliner on tour' },
  { id: 'static', trick: 'Never Brakes', text: 'Every song starts on a streak of 10, the multiplier climbs 15% faster, and one more reroll in every act.', flaw: 'Always in a rush: shops charge 15% more.', perk: 'merch_table', style: 'The quick one. Lives on long streaks.', mods: { startStreak: 10, streakStep: .85 }, run: { rerolls: 1, shop: 1.15 }, open: m => m.bosses >= 3, lock: 'Beat 3 Headliners on tour' },
  { id: 'vesper', trick: 'No Strings', text: 'Held notes pay 30% more, and whammying them fills the Rogue meter 30% faster.', flaw: 'Sleeps badly: days off restore 20% less.', perk: 'long_arm', style: 'The elegant one. Hold everything, bend everything.', mods: { sustainScore: 1.3, whammyGain: 1.3 }, run: { rest: .8 }, open: m => m.wins >= 1, lock: 'Finish a Rogue Tour' },
  { id: 'gorehorn', trick: 'Uses The Front Door', text: '10 more Morale, and Rival Acts pay 40% more swag.', flaw: 'Reads the reviews: loses 10% more Morale.', perk: 'moustache', style: 'The brave one. Picks every fight on the map.', run: { coverMax: 10, elite: 1.4, damage: 1.1 }, open: m => m.wins >= 2, lock: 'Finish 2 Rogue Tours' },
];
export const MEMBER = Object.fromEntries(CAST.map(c => [c.id, c]));
/** The trick as a rule source, so it reaches the song and the run the same way perks do. */
export const trickOf = (id) => { const c = MEMBER[id]; return c ? { id: `who:${id}`, name: c.trick, text: c.text, stacks: 1, ...(c.mods ? { mods: c.mods } : {}), ...(c.run ? { run: c.run } : {}) } : null; };
/** @param {(item:string) => boolean} owns the shop's idea of what the player has */
export const isOpen = (id, m, owns) => { const c = MEMBER[id]; return !!c && (!c.open || c.open(m) || owns(`villain:${id}`)); };
