/** Notoriety: the player's level. Early levels come every song or two; later ones settle at roughly one per four or five songs. */
const RANKS = [[1, 'Noise Complaint'], [3, 'Open Mic Regular'], [6, 'Pub Favourite'], [9, 'Local Legend'], [12, 'Support Act'], [16, 'One To Watch'], [20, 'On The Radio'], [25, 'Selling Out'], [30, 'Household Name'], [36, 'Headliner'], [42, 'Living Legend'], [50, 'Rogue']];
export const rankOf = (level) => { let r = RANKS[0][1]; for (const [l, n] of RANKS) if (level >= l) r = n; return level > 50 ? `Rogue, ${level - 50} Encores` : r; };
/** Notoriety needed to go from `level` to the next one. */
export const xpFor = (level) => level >= 50 ? 5000 : Math.round((250 + 95 * (level - 1)) / 10) * 10;
const CUM = [0]; for (let l = 1; l < 50; l++) CUM.push(CUM[l - 1] + xpFor(l));
export function levelOf(xp) {
  if (xp >= CUM[49]) { const extra = xp - CUM[49], l = 50 + Math.floor(extra / 5000); return { level: l, into: extra % 5000, need: 5000 }; }
  let l = 1; while (l < 50 && xp >= CUM[l]) l++; return { level: l, into: xp - CUM[l - 1], need: xpFor(l) };
}
export const xpAt = (level) => level <= 50 ? CUM[level - 1] : CUM[49] + (level - 50) * 5000;
