import { Shop, Closet } from './shop.js';
import { Challenges } from './challenges.js';
import { Setlists } from './setlists.js';
import { Party } from './party.js';
import { Recommend } from './recommend.js';
const made = new WeakMap();
/** The smaller modes, one instance each per profile: { shop, closet, challenges, setlists, party, recommend }. */
export function extras({ profile, library = profile.library }) { let x = made.get(profile); if (!x) { const shop = new Shop({ profile }); made.set(profile, x = { shop, closet: new Closet({ profile, shop }), challenges: new Challenges({ profile, library }), setlists: new Setlists({ profile, library }), party: new Party({ profile, library }), recommend: new Recommend({ profile, library }) }); } return x; }
