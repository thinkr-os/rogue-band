import { stainedGlass, glass } from './glass.js';
import { neon, led, lamp } from './emissive.js';
import { hair } from './fibre.js';
import { eye } from './eye.js';
import { chainLink } from './chain.js';
/** Materials with programs of their own. (library, options) => NodeMaterial */
export const SPECIAL = {
  stained_glass: stainedGlass, glass, glass_frosted: (lib, o) => glass(lib, { roughness: .5, opacity: .38, smudge: .2, tint: '#dfe6e2', ...o }), glass_smoked: (lib, o) => glass(lib, { opacity: .55, tint: '#15171a', ...o }),
  neon, led, lamp, hair, eye, chain_link: chainLink,
};
