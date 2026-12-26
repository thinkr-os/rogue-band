// The wardrobe as data: which pieces exist for whom. No geometry and no three in here, so the shop, the save and the workers can all read it.
import vane from './vane.js';
import stitch from './stitch.js';
import hollow from './hollow.js';
import boiler from './boiler.js';
import miss from './static.js';
import vesper from './vesper.js';
import gorehorn from './gorehorn.js';
import EXTRAS from './extras.js';
import { DYES, PATTERNS } from './dyes.js';
export { EXTRAS, DYES, PATTERNS };
/** who → slot → key → {name, text}. `own` is what they have always worn. */
export const PIECES = { vane, stitch, hollow, boiler, static: miss, vesper, gorehorn };
/** Slots that change the shape: every new combination is sculpted once. */
export const SHAPES = ['body', 'head', 'extra'];
/** What an untouched character has on. */
export const OWN = Object.freeze({ body: 'own', head: 'own', extra: 'own', dye: 'own', pattern: 'plain' });
export const SLOTS = Object.keys(OWN);
/** What there is to choose from in a slot: the character's own pieces, and for the rest what fits everybody. */
export const choices = (who, slot) => slot === 'dye' ? DYES : slot === 'pattern' ? PATTERNS : slot === 'extra' ? { ...PIECES[who]?.extra, ...EXTRAS } : PIECES[who]?.[slot] || {};
/** Anything in, a complete set of clothes out. What does not exist becomes what they always wore. */
export const fullWear = (who, wear) => { const out = {}; for (const s in OWN) out[s] = wear && typeof wear[s] === 'string' && Object.hasOwn(choices(who, s), wear[s]) ? wear[s] : OWN[s]; return out; };
/** Only what differs from the usual, or null: short enough to save, send and use as a key. */
export const changed = (who, wear) => { const f = fullWear(who, wear), out = {}; let n = 0; for (const s in OWN) if (f[s] !== OWN[s]) { out[s] = f[s]; n++; } return n ? out : null; };
/** The part of a cache key that decides the shape. Colour and pattern are put on afterwards. */
export const shapeKey = (who, wear) => { const f = fullWear(who, wear); return SHAPES.map(s => f[s]).join(','); };
