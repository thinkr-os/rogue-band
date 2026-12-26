/**
 * THE ARMOURY: everything that can be on the guitar. Pure data and logic, no DOM. contract.js says what it expects from the Raid.
 *
 *   buildFrom(items, {difficulty}) → build       describe(build|items, {usage}) → the guitar screen       preview(item, items, {lane, usage}) → "what if"
 *   laneUsage(chart, {difficulty, track}) → what a song asks for       songFit(build, usage) → how well they suit each other
 *   startingKit(classId, variant, {rand}) → items       rollItem / rollOffer / rollRarity → drops       fuse, upgrade, recut → the workbench
 *   itemCard(item) → a card       collection(seen) → every item with its text       GLOSSARY, ARCHETYPES, CRATES → help and unlocks
 */
export { BASE, STATUS, ORDER, RARITIES, LANES, FRETS } from './contract.js';
export { RUNES, RUNE, ELEMENTS } from './runes.js';
export { REACTIONS, REACTION, TRIADS, pairId } from './reactions.js';
export { PARTS, PART, SLOTS } from './parts.js';
export { PROPS, PROP, rollProps } from './props.js';
export { RELICS, RELIC } from './relics.js';
export { CLASSES, CLASS, classText, variantOf } from './classes.js';
export { ARCHETYPES, ARCHETYPE, planOf } from './archetypes.js';
export { makeRune, makePart, makeRelic, makeClass, startingKit, validItem, canFuse, fuse, canUpgrade, upgrade, recut, worth, level, fitted, defOf, itemName, itemText, itemCard, propText } from './items.js';
export { buildFrom } from './build.js';
export { CRATES, TIERS, PRICE, priceOf, rollRarity, rollItem, rollOffer, leaning, asDrop } from './drops.js';
export { laneUsage, mergePairs } from './lanes.js';
export { describe, preview, songFit, reactionsOf, collection, GLOSSARY } from './views.js';
