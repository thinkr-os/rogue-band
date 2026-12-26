// The fixed list of pieces from docs/WARDROBE.md, with a stand-in for every one that is not in src/render/characters/wardrobe yet, so prices, pace and the screen can be tried with a
// full wardrobe while the shapes are still being made. Import it BEFORE anything from src/modes. Once a piece exists for real, its own name and words win and the stand-in is gone.
import { PIECES, EXTRAS, DYES, PATTERNS } from '../src/render/characters/wardrobe/index.js';
export const LIST = {
  vane: { body: ['surgeon', 'oilskin', 'consultant'], head: ['stovepipe', 'souwester', 'nightcap'], extra: ['bag'] },
  stitch: { body: ['guy', 'dungarees', 'crowcoat'], head: ['pumpkin', 'nest', 'bucket'], extra: ['crow'] },
  boiler: { body: ['diver', 'hivis', 'sunday'], head: ['copper', 'kettle', 'welder'], extra: ['coal'] },
  gorehorn: { body: ['plaid', 'iron', 'cardigan'], head: ['antlers', 'crown', 'bobble'], extra: ['teaspoons'] },
  hollow: { body: ['cope', 'keeper', 'pilgrim'], head: ['mitre', 'bellhelm', 'lantern'], extra: ['bell'] },
  static: { body: ['duster', 'racer', 'bomber'], head: ['television', 'aviator', 'spikes'], extra: ['jerrycan'] },
  vesper: { body: ['mourning', 'ringmaster', 'harlequin'], head: ['ship', 'tricorn', 'candles'], extra: ['key'] },
};
export const SHARED = {
  extra: ['scarf', 'chain', 'ruff', 'sash', 'lifebuoy', 'lobsterpot', 'amp', 'gull'], dye: ['oxblood', 'moss', 'royal', 'bone', 'soot', 'mustard', 'rust', 'harbour', 'plum', 'salmon', 'fog', 'hivis', 'gold'],
  pattern: ['tartan', 'pinstripe', 'houndstooth', 'gingham', 'argyle', 'hazard', 'deckchair', 'polka'],
};
/** Every item id on the list. */
export const IDS = [...Object.entries(LIST).flatMap(([who, s]) => Object.entries(s).flatMap(([kind, l]) => l.map(k => `${kind}:${who}.${k}`))), ...Object.entries(SHARED).flatMap(([kind, l]) => l.map(k => `${kind}:${k}`))];
const NAME = { guy: 'The Guy', crowcoat: 'Coat Of Crows', hivis: 'High Visibility', sunday: 'Sunday Best', iron: 'Black Iron', cardigan: 'His Nan\'s Cardigan', antlers: 'Moose Antlers', cope: 'Bone And Gold Cope', keeper: 'Lighthouse Keeper', bellhelm: 'Bell With Slits', racer: 'White Racing Leathers', ship: 'Wig With A Ship In It', candles: 'Crown Of Candles', key: 'Wind-Up Key', bag: 'Doctor\'s Bag', souwester: 'Sou\'wester', stovepipe: 'Unreasonable Stovepipe', coal: 'Sack Of Coal', teaspoons: 'Teaspoon Bandolier', scarf: 'Nobody\'s Football Scarf', chain: 'Mayor\'s Chain', lobsterpot: 'Occupied Lobster Pot', gull: 'Gull With Intentions' };
const cap = (k) => NAME[k] || k[0].toUpperCase() + k.slice(1), INK = { bone: ['#d9cbaa', '#5a4a36', '#3a2c20'], soot: ['#1b1a1d', '#3b383d', '#121113'], mustard: ['#b8861f', '#4a3416', '#2f2212'], rust: ['#8a3d18', '#3b2a22', '#2a1a12'], harbour: ['#14565c', '#c9b98d', '#10262a'], plum: ['#4a1f4e', '#a08a5a', '#22121f'], salmon: ['#d0705c', '#4d5a5e', '#3a221e'], fog: ['#7f8a90', '#3d454b', '#2a2f33'], hivis: ['#d8ee1a', '#e8621a', '#26282a'], gold: ['#c69a34', '#1b1613', '#2b1d10'] };
const put = (rail, key, more = {}) => { if (!rail[key]) rail[key] = { name: cap(key), text: 'A stand-in. The real one is still being sewn, by somebody with opinions about sleeves.', ...more }; };
for (const [who, slots] of Object.entries(LIST)) for (const [slot, keys] of Object.entries(slots)) for (const k of keys) put(PIECES[who][slot], k);
for (const k of SHARED.extra) put(EXTRAS, k); for (const k of SHARED.pattern) put(PATTERNS, k); for (const k of SHARED.dye) { const c = INK[k]; put(DYES, k, c && { main: c[0], second: c[1], leather: c[2] }); }
