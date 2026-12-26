import { MODIFIERS, modifiersClash } from '../game/modifiers.js';
/**
 * Contracts, as the modes hand them out. The list itself belongs to src/game; here we decide which ones are fair to impose on somebody
 * who did not ask (a rider on a career gig, heat in a Heist, the daily), and what they pay.
 * `sting` 1 = a nuisance, 2 = a real problem, 3 = only for people with something to prove.
 */
const STING = { mirror: 1, heldHostage: 1, openSeason: 1, heavyHands: 1, shuffle: 1, glassJaw: 1, emptyPockets: 1, fadeIn: 1, hidden: 2, noHopo: 2, doubleNotes: 2, chaos: 2, vampire: 2, cleanHands: 2, overclock: 2, noGoods: 3, perfectOnly: 3, noNet: 3 };
export const contractsOf = (maxSting) => Object.keys(STING).filter(id => MODIFIERS[id] && STING[id] <= maxSting);
export const stingOf = (id) => STING[id] || 0;
export const contractInfo = (id) => { const m = MODIFIERS[id]; return m ? { id, name: m.name, text: m.blurb, mult: m.mult, icon: m.icon || 'pen', sting: stingOf(id), multText: `x${m.mult.toFixed(2)} score` } : { id, name: id, text: '', mult: 1, icon: 'pen', sting: 0, multText: '' }; };
/** `n` contracts that can be signed together. `avoid`: ids already in force. */
export function drawContracts(r, n, { sting = 2, avoid = [] } = {}) {
  const out = []; for (const id of r.shuffle(contractsOf(sting))) { if (out.length >= n) break; if (avoid.includes(id) || [...avoid, ...out].some(o => modifiersClash(o, id))) continue; out.push(id); }
  return out;
}
/** Extra pay for playing under these terms: harder contracts pay more, mercies pay nothing. */
export const contractBonus = (ids = []) => ids.reduce((s, id) => s + (MODIFIERS[id]?.tone === 'mercy' ? 0 : Math.max(0, (MODIFIERS[id]?.mult || 1) - 1)), 0);
