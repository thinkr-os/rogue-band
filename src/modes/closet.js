import { PIECES, EXTRAS, DYES, PATTERNS, OWN, SLOTS, SHAPES, choices, fullWear, changed } from '../render/characters/wardrobe/index.js';
/**
 * Clothes: what each piece of the wardrobe costs or takes, and who has what on. The pieces themselves (names, words) come from src/render/characters/wardrobe.
 * An item id is "body:vane.surgeon" for a piece made for one character and "extra:scarf", "dye:oxblood", "pattern:tartan" for what fits everybody.
 * What somebody wears is kept per character in the save (v.wardrobe), also for the ones the machine plays: they come on stage in it.
 */
export const WEAR_KINDS = [
  { kind: 'body', name: 'Outfits', text: 'From the neck down.' },
  { kind: 'head', name: 'Heads', text: 'Whatever keeps the rain out.' },
  { kind: 'extra', name: 'Extras', text: 'One thing too many.' },
  { kind: 'dye', name: 'Colours', text: 'Washes out in about nine years.' },
  { kind: 'pattern', name: 'Patterns', text: 'For cloth that wants attention.' },
];
/** The slot's item id for a key on somebody. */
export const wearId = (who, kind, key) => PIECES[who]?.[kind]?.[key] ? `${kind}:${who}.${key}` : `${kind}:${key}`;

/** Never sold, handed over when the condition is met. */
const gift = { gift: true };
/** For sale from the start, and free for whoever does this. For things that ask for a microphone, a camera or the practice room, which not everybody has or wants. */
const orDo = (feat) => ({ earn: { feat } });

// What the save knows, in the words of the deeds below.
const S = (k) => (v) => v.stats[k];
const LABEL = { vane: 'Doctor Vane', stitch: 'Jack Stitch', static: 'Miss Static', vesper: 'Vesper' };
/** Getaways with a character: counted since the wardrobe opened (see Profile.recordResult), and whatever the old case files still show. */
const getaways = (who) => (v) => Math.max(v.counters['getaway:' + who] || 0, v.heist.records.filter(r => r.won && r.who === who).length);
/** Songs finished on one part, alone or in a band, from the records per part. */
const onPart = (part) => (v) => { let n = 0; const P = v.band?.parts; if (P && typeof P === 'object') for (const song of Object.values(P)) for (const k in song) if (k.startsWith(part + '|')) n += +song[k]?.runs || 0; return n; };
const hour = (...h) => (v) => h.reduce((s, x) => s + (v.stats.byHour[x] || 0), 0);
/** Things to do that only clothes ask for, in the shape of FEATS in catalog.js: read straight from the save, so what was played before counts. */
export const DEEDS = {
  songs3: { n: 3, text: 'Finish 3 songs', have: S('clears') }, songs8: { n: 8, text: 'Finish 8 songs', have: S('clears') }, songs15: { n: 15, text: 'Finish 15 songs', have: S('clears') }, october: { n: 31, text: 'Finish 31 songs, one for every day of October', have: S('clears') },
  hour1: { n: 60, text: 'Play for 60 minutes, all in all', have: v => v.stats.seconds / 60 }, days2: { n: 2, text: 'Play on 2 different days', have: S('days') }, days3: { n: 3, text: 'Play on 3 different days', have: S('days') }, days10: { n: 10, text: 'Play on 10 different days', have: S('days') },
  streak120: { n: 120, text: 'Keep a streak of 120', have: S('bestStreak') }, streak200: { n: 200, text: 'Keep a streak of 200', have: S('bestStreak') }, notes12k: { n: 12000, text: 'Hit 12,000 notes', have: S('hits') }, perfect4k: { n: 4000, text: 'Hit 4,000 notes Perfect', have: S('perfects') },
  stars60: { n: 60, text: 'Collect 60 stars', have: S('stars') }, stars150: { n: 150, text: 'Collect 150 stars', have: S('stars') }, five3: { n: 3, text: 'Get five stars 3 times', have: S('fiveStars') }, hard10: { n: 10, text: 'Finish 10 songs on Hard or Expert', have: v => (v.stats.byDifficulty.hard || 0) + (v.stats.byDifficulty.expert || 0) },
  villainy40: { n: 40, text: 'Go Rogue 40 times', have: S('villainy') }, villainy200: { n: 200, text: 'Go Rogue 200 times', have: S('villainy') }, powers50: { n: 50, text: 'Fire 50 powers', have: S('powers') }, rolls25: { n: 25, text: 'Finish 25 Shred Rolls', have: S('rolls') }, rolls60: { n: 60, text: 'Finish 60 Shred Rolls', have: S('rolls') },
  loot25: { n: 25, text: 'Catch 25 powers from the notes', have: S('loot') }, loot50: { n: 50, text: 'Catch 50 powers from the notes', have: S('loot') }, drops25: { n: 25, text: 'Be there for 25 drops', have: S('drops') }, drops50: { n: 50, text: 'Be there for 50 drops', have: S('drops') }, contracts5: { n: 5, text: 'Finish 5 songs under a Contract', have: S('contracts') },
  battles3: { n: 3, text: 'Win 3 battles', have: S('battlesWon') }, battles8: { n: 8, text: 'Win 8 battles', have: S('battlesWon') }, artists8: { n: 8, text: 'Finish songs by 8 different artists', have: v => Object.keys(v.artists).length }, bets40: { n: 40, text: 'Win 40 side bets on songs', have: v => Object.values(v.songs).reduce((n, s) => n + s.goals.length, 0) },
  jobs12: { n: 12, text: 'Finish 12 side gigs', have: v => v.challenges.jobsDone }, midnight3: { n: 3, text: 'Play 3 songs between midnight and four in the morning', have: hour(0, 1, 2, 3) }, bosses3: { n: 3, text: 'Beat 3 Headliners on tour', have: v => v.heist.bosses }, clean5: { n: 5, text: 'Play a practice section clean at full speed, 5 times', have: v => v.counters.practiceClean || 0 },
  sing3: { n: 3, text: 'Sing 3 songs', have: onPart('vocals') }, sing8: { n: 8, text: 'Sing 8 songs', have: onPart('vocals') }, drum5: { n: 5, text: 'Drum 5 songs', have: onPart('drums') },
  ...Object.fromEntries(Object.entries(LABEL).map(([who, name]) => [`as_${who}`, { n: 1, text: `Finish a Rogue Tour with ${name}`, have: getaways(who) }])),
};
/**
 * Item id → [price, unlock, extra], as on the shelves of catalog.js. Two thirds are earned and never sold. The keys are the fixed list in docs/WARDROBE.md, so there are
 * lines for pieces nobody has made yet; one that is not here goes on sale at a sensible price.
 */
export const TERMS = {
  // Doctor Vane: the first one everybody plays, so he gets something on the first evening.
  'body:vane.consultant': [0, { feat: 'songs3' }, gift], 'body:vane.oilskin': [1800, { district: 'slacktide' }], 'body:vane.surgeon': [0, { feat: 'perfect4k' }, gift],
  'head:vane.stovepipe': [900, { level: 5 }], 'head:vane.souwester': [0, { feat: 'loot25' }, gift], 'head:vane.nightcap': [0, { feat: 'midnight3' }, gift], 'extra:vane.bag': [0, { feat: 'as_vane' }, gift],
  // Jack Stitch
  'body:stitch.dungarees': [0, { feat: 'songs8' }, gift], 'body:stitch.guy': [0, { feat: 'powers50' }, gift], 'body:stitch.crowcoat': [0, { feat: 'as_stitch' }, gift],
  'head:stitch.bucket': [350], 'head:stitch.pumpkin': [0, { feat: 'october' }, gift], 'head:stitch.nest': [0, { feat: 'streak120' }, gift], 'extra:stitch.crow': [1200, { level: 8 }],
  // Boiler
  'body:boiler.hivis': [0, { feat: 'contracts5' }, gift], 'body:boiler.sunday': [1100, { level: 6 }], 'body:boiler.diver': [0, { district: 'widows' }, gift],
  'head:boiler.kettle': [0, { feat: 'hour1' }, gift], 'head:boiler.welder': [0, { district: 'arcnine' }, gift], 'head:boiler.copper': [0, { feat: 'drops50' }, gift], 'extra:boiler.coal': [1600, null, orDo('drum5')],
  // Gorehorn
  'body:gorehorn.cardigan': [0, { feat: 'days3' }, gift], 'body:gorehorn.plaid': [0, { feat: 'battles8' }, gift], 'body:gorehorn.iron': [3800, { heat: 2 }],
  'head:gorehorn.bobble': [450], 'head:gorehorn.antlers': [0, { feat: 'streak200' }, gift], 'head:gorehorn.crown': [0, { district: 'halo' }, gift], 'extra:gorehorn.teaspoons': [0, { feat: 'jobs12' }, gift],
  // Brother Hollow
  'body:hollow.pilgrim': [0, { feat: 'artists8' }, gift], 'body:hollow.cope': [2000, { district: 'pallbearer' }], 'body:hollow.keeper': [0, { district: 'widows' }, gift],
  'head:hollow.lantern': [750, { level: 5 }], 'head:hollow.bellhelm': [0, { district: 'undercroft' }, gift], 'head:hollow.mitre': [2400, null, orDo('sing8')], 'extra:hollow.bell': [0, { daily: 5 }, gift],
  // Miss Static
  'body:static.bomber': [850, { level: 5 }], 'body:static.racer': [0, { feat: 'notes12k' }, gift], 'body:static.duster': [2200, { level: 11 }],
  'head:static.aviator': [0, { feat: 'villainy40' }, gift], 'head:static.television': [0, { feat: 'hard10' }, gift], 'head:static.spikes': [1700, { heat: 1 }], 'extra:static.jerrycan': [0, { feat: 'as_static' }, gift],
  // Vesper
  'body:vesper.mourning': [1300, { level: 7 }], 'body:vesper.ringmaster': [0, { feat: 'bosses3' }, gift], 'body:vesper.harlequin': [0, { feat: 'stars150' }, gift],
  'head:vesper.candles': [0, { feat: 'days2' }, gift], 'head:vesper.tricorn': [1600, { district: 'slacktide' }], 'head:vesper.ship': [0, { feat: 'as_vesper' }, gift], 'extra:vesper.key': [1900, null, orDo('clean5')],
  // Fits everybody
  'extra:scarf': [250], 'extra:ruff': [1400, null, orDo('sing3')], 'extra:sash': [700, { level: 7 }], 'extra:lifebuoy': [0, { district: 'slacktide' }, gift], 'extra:lobsterpot': [0, { feat: 'loot50' }, gift], 'extra:amp': [0, { feat: 'villainy200' }, gift], 'extra:gull': [0, { feat: 'days10' }, gift], 'extra:chain': [0, { achievement: 'district4' }, gift],
  'dye:oxblood': [300], 'dye:soot': [400], 'dye:moss': [450, { level: 3 }], 'dye:mustard': [600, { level: 5 }], 'dye:plum': [900, { level: 9 }], 'dye:bone': [0, { feat: 'five3' }, gift], 'dye:rust': [0, { district: 'rustbucket' }, gift], 'dye:fog': [0, { district: 'pallbearer' }, gift], 'dye:harbour': [0, { district: 'widows' }, gift],
  'dye:royal': [0, { heist: 1 }, gift], 'dye:salmon': [0, { feat: 'rolls60' }, gift], 'dye:hivis': [0, { feat: 'rolls25' }, gift], 'dye:gold': [0, { achievement: 'five30' }, gift],
  'pattern:gingham': [500], 'pattern:pinstripe': [800, { level: 6 }], 'pattern:tartan': [0, { feat: 'songs15' }, gift], 'pattern:polka': [0, { feat: 'stars60' }, gift], 'pattern:hazard': [0, { feat: 'drops25' }, gift], 'pattern:houndstooth': [0, { feat: 'battles3' }, gift], 'pattern:argyle': [0, { feat: 'bets40' }, gift], 'pattern:deckchair': [0, { district: 'slacktide' }, gift],
};
const FREE = new Set(['own', 'plain', 'none']);
const one = (kind, who, list) => Object.entries(list).map(([key, p], n) => { const id = who ? `${kind}:${who}.${key}` : `${kind}:${key}`, [price, unlock = null, extra] = FREE.has(key) ? [0] : TERMS[id] || [600 + n * 350, { level: 3 + n * 3 }]; return { id, kind, key, who, name: p.name, price, text: p.text, unlock, ...extra }; });
export const CLOTHES = [...Object.keys(PIECES).flatMap(who => SHAPES.flatMap(kind => one(kind, who, PIECES[who][kind]))), ...one('extra', null, EXTRAS), ...one('dye', null, DYES), ...one('pattern', null, PATTERNS)];
export const isWear = (item) => SLOTS.includes(item?.kind);

/** What somebody has on, complete, made only of things that exist and are owned. @param {(id:string)=>boolean} has */
export function wearOf(v, who, has) { const w = fullWear(who, v.wardrobe?.[who]); for (const k of SLOTS) if (!has(wearId(who, k, w[k]))) w[k] = OWN[k]; return w; }
/** For the stage: {who: only what differs from the usual}, null when nobody has changed. */
export function wornBy(v, has) { const out = {}; let n = 0; for (const who in PIECES) if (v.wardrobe?.[who]) { const c = changed(who, wearOf(v, who, has)); if (c) { out[who] = c; n++; } } return n ? out : null; }
export { PIECES, OWN, SLOTS, SHAPES, choices };
