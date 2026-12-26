import { HIGHWAY_LOOKS } from '../render/highway/looks.js';
import { RIGS } from './rigs.js';
import { DESIGNS } from '../render/characters/guitar/designs.js';
import { CLOTHES } from './closet.js';
/**
 * Everything that can be worn, held or set on fire. Item ids are "kind:key"; `key` is what src/render receives through profile.look():
 * villain → VILLAINS[key], guitar → buildGuitar(key), board/gems/flames → highway.setLook, pose → the band's victory animation.
 * Guitars, boards, notes and flames take their names from src/render; only prices and unlock rules live here.
 */
export const SHOP_KINDS = [
  { kind: 'villain', name: 'Villains', text: 'Who they will describe to the police.' },
  { kind: 'guitar', name: 'Guitars', text: 'All legally acquired. Mostly.' },
  { kind: 'board', name: 'Necks', text: 'What the notes run on. The new ones are not for sale: you earn them.' },
  { kind: 'gems', name: 'Notes', text: 'What you hit.' },
  { kind: 'flames', name: 'Flames', text: 'What happens when you hit it.' },
  { kind: 'pose', name: 'Victory poses', text: 'For the photographs.' },
];
const i = (kind, key, name, price, text, unlock = null, extra = {}) => ({ id: `${kind}:${key}`, kind, key, name, price, text, unlock, ...extra });
/** Trophies: never sold, handed over when their condition is met. */
const gift = { gift: true };
/** The basses belong to the band's bassist. */
const GUITARS = Object.fromEntries(Object.entries(DESIGNS).filter(([, d]) => !d.bass).map(([key, d]) => [key, { name: d.name, text: d.blurb }]));
const AXES = {
  villain: [0], widow: [800, { level: 2 }], coffin: [1500, { level: 6 }], thorn: [2400, { district: 'rustbucket', level: 9 }], anvil: [3400, { district: 'widows' }], raven: [4600, { heist: 2 }], guillotine: [6200, { level: 26 }],
  ribs: [0, { district: 'undercroft' }, gift], moth: [0, { district: 'halo' }, gift],
};
/**
 * Necks that are earned by playing, like camouflage on a rifle: key → how many, of what, and the words for it. All of it is read straight from the save,
 * so everything played before counts. `after` is a neck that has to be earned first.
 */
export const FEATS = {
  kitchenparty: { n: 10, text: 'Finish 10 songs', have: v => v.stats.clears }, nstartan: { n: 25, text: 'Finish 25 songs', have: v => v.stats.clears }, woodland: { n: 60, text: 'Finish 60 songs', have: v => v.stats.clears },
  jellybean: { n: 5000, text: 'Hit 5,000 notes', have: v => v.stats.hits }, hotrod: { n: 10000, text: 'Hit 10,000 notes Perfect', have: v => v.stats.perfects }, moose: { n: 250, text: 'Keep a streak of 250', have: v => v.stats.bestStreak },
  screech: { n: 40, text: 'Finish 40 Shred Rolls', have: v => v.stats.rolls }, fogsignal: { n: 75, text: 'Deploy Villainy 75 times', have: v => v.stats.villainy }, lobster: { n: 60, text: 'Pull in 60 loads of loot', have: v => v.stats.loot },
  donair: { n: 5, text: 'Play 5 songs between midnight and four in the morning', have: v => [0, 1, 2, 3].reduce((s, h) => s + (v.stats.byHour[h] || 0), 0) }, bluenose: { n: 10, text: 'Full combo 10 songs', have: v => v.stats.fcs },
  chipsupper: { n: 5, text: 'Play on 5 different days', have: v => v.stats.days }, phonebox: { n: 10, text: 'Get five stars 10 times', have: v => v.stats.fiveStars }, safetypin: { n: 40, text: 'Be there for 40 drops', have: v => v.stats.drops },
  localpub: { n: 5, text: 'Win 5 battles', have: v => v.stats.battlesWon }, twotone: { n: 15, text: 'Win 15 battles', have: v => v.stats.battlesWon }, mindthegap: { n: 60, text: 'Fire 60 powers', have: v => v.stats.powers },
  blackwatch: { n: 20, text: 'Finish 20 songs on Hard or Expert', have: v => (v.stats.byDifficulty.hard || 0) + (v.stats.byDifficulty.expert || 0) }, crownjewels: { n: 3, text: 'Pull off 3 Heists', have: v => v.heist.wins },
  gold: { n: 50, text: 'Get five stars 50 times', have: v => v.stats.fiveStars }, diamond: { n: 25, text: 'Full combo 25 songs', after: 'gold', have: v => v.stats.fcs }, blackopal: { n: 700, text: 'Keep a streak of 700', after: 'diamond', have: v => v.stats.bestStreak },
};
/** "kind:key" → the guitar it was made to match. */
const MADE_FOR = Object.fromEntries(Object.entries(RIGS).flatMap(([g, r]) => ['board', 'gems', 'flames'].map(k => [`${k}:${r[k]}`, g])));
/** Pieces of a matching set go on sale, cheaply, once the guitar is yours. The two basses are never sold, so their sets go by level. */
function matching(id) {
  const g = MADE_FOR[id]; if (!g) return null; if (AXES[g]) return [AXES[g][0] ? Math.round((250 + AXES[g][0] * .08) / 50) * 50 : 800, { owns: `guitar:${g}` }];
  return g === 'gravedigger' ? [700, { level: 10 }] : [1100, { level: 18 }];
}
/** One shelf of things src/render defines. Something added over there without a price here still turns up, at a sensible one. */
const shelf = (kind, looks, terms) => Object.entries(looks).map(([key, l], n) => { const id = `${kind}:${key}`, [price, unlock, extra] = terms[key] || matching(id) || [900 + n * 150, { level: 4 + n * 2 }]; return i(kind, key, l.name, price, l.text, unlock, { ...extra, set: kind === 'guitar' ? key : MADE_FOR[id] || null }); }).sort((a, b) => a.price - b.price);

export const SHOP = [
  i('villain', 'vane', 'Doctor Vane', 0, 'Plague doctor. Cures nothing. Bills for all of it.'),
  i('villain', 'stitch', 'Jack Stitch', 1200, 'Scarecrow. Scares crows, critics and people called Crow.', { level: 3 }),
  i('villain', 'hollow', 'Brother Hollow', 2200, 'Took a vow of silence. Look how that turned out.', { district: 'pallbearer' }),
  i('villain', 'boiler', 'Boiler', 3000, 'A furnace that learned to play. Union member since 1911.', { district: 'arcnine' }),
  i('villain', 'static', 'Miss Static', 3800, 'Has never once stopped at a red light. Or for one.', { level: 14 }),
  i('villain', 'vesper', 'Vesper', 4800, 'Porcelain face, hinged jaw, no strings. Do not ask about the strings.', { heist: 1 }),
  i('villain', 'gorehorn', 'Gorehorn', 6000, 'Seven feet of skull and fur. Collects teaspoons.', { level: 22 }),

  ...shelf('guitar', GUITARS, AXES),

  ...shelf('board', HIGHWAY_LOOKS.board, {
    rosewood: [0], ebony: [0, null, gift], ...Object.fromEntries(Object.keys(FEATS).map(key => [key, [0, { feat: key }, gift]])), arterial: [900, { level: 4 }], gigposter: [1300, { level: 8 }], serpent: [1900, { level: 12 }], ossuary: [2600, { heist: 1 }], tarot: [3600, { heat: 2 }],
    cathedral: [0, { district: 'pallbearer' }, gift], foundry: [0, { district: 'arcnine' }, gift],
  }),
  ...shelf('gems', HIGHWAY_LOOKS.gems, { steel: [0], brass: [600, { level: 3 }], bone: [1100, { level: 7 }], obsidian: [1900, { achievement: 'swiss' }], blood: [2600, { heat: 3 }], candy: [0, { district: 'slacktide' }, gift] }),
  ...shelf('flames', HIGHWAY_LOOKS.flames, { hellfire: [0], lanes: [450], arterial: [1000, { level: 5 }], ink: [1800, { level: 11 }], ghost: [2600, { daily: 3 }], gold: [4500, { achievement: 'spend' }] }),

  i('pose', 'bow', 'The Bow', 0, 'Low, slow and completely insincere.'),
  i('pose', 'point', 'You, In The Third Row', 350, 'They will tell their grandchildren. The grandchildren will cry.', { level: 2 }),
  i('pose', 'slide', 'Knee Slide', 900, 'Trousers sold separately. Knees also.', { level: 6 }),
  i('pose', 'windmill', 'The Windmill', 1500, 'One arm, one chord, one injured bassist.', { level: 10 }),
  i('pose', 'smash', 'Insurance Claim', 2400, 'You will want it back tomorrow. That is what makes it art.', { achievement: 'fc1' }),
  i('pose', 'sleeves', 'Rolled Sleeves', 0, 'You roll them up, one careful turn at a time, while looking at Wade.', { district: 'rustbucket' }, gift),
  i('pose', 'shipwreck', 'Going Down With It', 0, 'Backwards, arms out, no hurry. The crowd is legally the sea.', { district: 'widows' }, gift),
];
/** A guitar and the three looks made for it. */
export const SETS = Object.entries(RIGS).filter(([g]) => GUITARS[g]).map(([id, r]) => ({ id, name: r.name, text: r.text, items: [`guitar:${id}`, `board:${r.board}`, `gems:${r.gems}`, `flames:${r.flames}`] }));
/** The goods of the Black Market and the wardrobe together: whatever can be owned. */
export const ALL = [...SHOP, ...CLOTHES];
export const ITEM = Object.fromEntries(ALL.map(x => [x.id, x]));
export const STARTER_LOOK = Object.fromEntries(SHOP_KINDS.map(k => [k.kind, SHOP.find(x => x.kind === k.kind && x.price === 0 && !x.gift).key]));
