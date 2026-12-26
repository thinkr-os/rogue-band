// Extras that fit everybody. key → (S) => sculpts it onto whoever stands there; called after the character is finished, instead of their own extra.
// Nothing in here knows who wears it: fit.js measures how far out the clothes reach (outfits that do not exist yet included), S.rig.J says where the joints are.
import { scarf, chain, ruff } from './neck.js';
import { sash } from './sash.js';
import { lifebuoy, lobsterpot, amp } from './back.js';
import { gull } from './gull.js';
export const EXTRAS = { none() { }, scarf, chain, ruff, sash, lifebuoy, lobsterpot, amp, gull };
