import { PACKS, UPGRADES_ALL as OLD } from '../../modes/heist/meta.js';
/**
 * What favours buy. The list, prices and what the player already owns come from the old Heist; the numbers are lower here and the words fit a mode
 * with one life bar, because permanent gifts should open doors and not win runs.
 */
const NOW = {
  bail: { text: '5 more Cover at the start of every run.', fx: { coverMax: 5 } }, fund: { text: 'Start every run with 30 more swag.', fx: { swag: 30 } }, inside: { text: 'Pick a common perk before the first song.' },
  papers: { text: 'Once per run, being busted leaves you with 25 Cover instead.' }, rumours: { text: 'Every boss starts with 4% less health.', fx: { boss: -.016 } },
};
export const UPGRADES = OLD.map(({ moved, ...u }) => ({ ...u, ...NOW[u.id] })), UPGRADE = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
export function metaRules(upgrades = {}) {
  const o = { coverMax: 0, swag: 0, startPick: 0, rerolls: 0, reveal: 0, shop: 1, songs: 0, papers: 0, rest: 1, boss: 0 };
  for (const u of UPGRADES) for (let i = 0; i < Math.min(u.max, upgrades[u.id] || 0); i++) for (const k in u.fx) o[k] = k === 'shop' || k === 'rest' ? o[k] * u.fx[k] : o[k] + u.fx[k]; return o;
}
export { PACKS };
