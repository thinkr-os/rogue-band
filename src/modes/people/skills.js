import { rng } from '../../core/rng.js';
/**
 * The skill tree. Every character has one of their own, drawn from a seed: four sections, and in each of them three steps of small things that lead to two big ones.
 * One of the big ones opens the next section. A point per level buys one node, and nobody gets enough points for all of it.
 *
 * `mods` and `run` are the vocabulary of ../rules.js and ../heist/perks.js, so a character's skills reach a song the way perks do. Small means small: a whole tree is
 * worth about one good perk, because the notes should stay the reason somebody wins. The Heist ones may be bigger: they replace favours and never touch a note.
 *
 * The seed is all that is saved. Changing anything below draws other trees for everybody, so do that with a new VERSION and keep the old tables for the old ones.
 */
export const VERSION = 1, SECTIONS = 4, STEPS = 3, TOP = 30;
export const SECTION_NAME = ['The Garage', 'The Back Room', 'The Big Stage', 'The Legend'];
/** Families only decide colour and icon. `heist`: does nothing outside one. */
export const FAMILY = { hands: 'Hands', show: 'Showmanship', villainy: 'Rogue', nerve: 'Nerve', heist: 'On Tour' };
const s = (id, name, family, icon, text, fx) => ({ id, name, family, icon, text, ...fx });
export const SMALL = [
  s('steady', 'Steady Fingers', 'hands', 'scalpel', 'Perfect hits are 3% easier to land.', { mods: { perfectWindow: 1.03 } }),
  s('loose', 'Loose Collar', 'hands', 'strum', 'The hit window is 1.5% wider.', { mods: { windowMult: 1.015 } }),
  s('clean', 'Clean Habits', 'hands', 'star', 'Perfect hits pay 3% more.', { mods: { perfectScore: 1.03 } }),
  s('hammer', 'Quick Hammer', 'hands', 'bolt', 'HOPOs and taps pay 4% more.', { mods: { hopoScore: 1.04 } }),
  s('grip', 'Firm Grip', 'hands', 'keys', 'Chords pay 4% more.', { mods: { chordScore: 1.04 } }),
  s('guard', 'Thick Forearms', 'hands', 'shield', 'Shield chords are 6% easier to hit perfectly.', { mods: { guardWindow: 1.06 } }),
  s('linger', 'Long Goodbyes', 'show', 'note', 'Held notes pay 4% more.', { mods: { sustainScore: 1.04 } }),
  s('volume', 'One Louder', 'show', 'sound', 'All score +1%.', { mods: { scoreMult: 1.01 } }),
  s('shred', 'Blisters', 'show', 'amp_fire', 'Shred Rolls pay 6% more.', { mods: { rollScore: 1.06 } }),
  s('drop', 'Good Timing', 'show', 'metronome', 'A Fever pays 4% more.', { mods: { feverScore: 1.04 } }),
  s('intro', 'Strong Openings', 'show', 'flag', 'Songs start with a streak of 2 more.', { mods: { startStreak: 2 } }),
  s('grudge', 'Small Grudges', 'villainy', 'mask', 'The Rogue meter fills 3% faster.', { mods: { starGain: 1.03 } }),
  s('simmer', 'Slow Simmer', 'villainy', 'time_heist', 'The Rogue meter burns 3% slower.', { mods: { starDrain: .97 } }),
  s('bend', 'Bad Bends', 'villainy', 'signal', 'Whammying held notes fills the Rogue meter 6% faster.', { mods: { whammyGain: 1.06 } }),
  s('pockets', 'Deep Pockets', 'villainy', 'bag', 'Powers turn up 5% more often.', { mods: { lootOdds: 1.05 } }),
  s('battery', 'Spare Batteries', 'villainy', 'fuse', 'Powers last 4% longer.', { mods: { powerTime: 1.04 } }),
  s('skin', 'Thick Skin', 'nerve', 'heart', 'Misses cost 4% less of the rock meter.', { mods: { rockDrain: .96 } }),
  s('smile', 'Winning Smile', 'nerve', 'crowd', 'Hits fill the rock meter 4% faster.', { mods: { rockGain: 1.04 } }),
  s('cover', 'Comfy Shoes', 'heist', 'slipper', 'On tour: 6 more Morale.', { run: { coverMax: 6 } }),
  s('coins', 'Loose Change', 'heist', 'cash', 'On tour: start with 20 more swag.', { run: { startSwag: 20 } }),
  s('haggle', 'Haggling', 'heist', 'people', 'On tour: shops are 4% cheaper.', { run: { shop: .96 } }),
  s('nap', 'Short Naps', 'heist', 'moon', 'On tour: days off restore 6% more Morale.', { run: { rest: 1.06 } }),
  s('whispers', 'Whispers', 'heist', 'crown', 'On tour: Headliners play a little worse.', { run: { boss: -.015 } }),
];
/** The big ones, by section: later is better. The Heist's are the favours that used to be bought there. */
export const BIG = [
  [
    s('decaf', 'Decent Decaf', 'hands', 'pill', 'Perfect hits are 8% easier to land.', { mods: { perfectWindow: 1.08 } }),
    s('never', 'Never Happened', 'nerve', 'cross', 'One miss in every song is forgiven.', { mods: { forgive: 1 } }),
    s('ahead', 'Already Ahead', 'show', 'flag', 'Songs start with a streak of 10 more.', { mods: { startStreak: 10 } }),
    s('bail', 'Mum\'s Sandwiches', 'heist', 'cup', 'On tour: 18 more Morale at the start.', { run: { coverMax: 18 } }),
  ],
  [
    s('mood', 'Already In A Mood', 'villainy', 'mask', 'Songs start with the Rogue meter at 12%.', { mods: { starStart: .12 } }),
    s('climb', 'Fast Climber', 'show', 'ladder', 'The multiplier climbs one note sooner.', { mods: { streakStep: .9 } }),
    s('hide', 'Rhino Hide', 'nerve', 'heart', 'Misses cost 12% less of the rock meter.', { mods: { rockDrain: .88 } }),
    s('fund', 'Tour Fund', 'heist', 'cash', 'On tour: start with 120 more swag.', { run: { startSwag: 120 } }),
  ],
  [
    s('grudgekeep', 'Holds On To Things', 'show', 'lock', 'A miss keeps a fifth of the streak.', { mods: { streakKeep: .2 } }),
    s('ember', 'Banked Embers', 'villainy', 'time_heist', 'The Rogue meter burns 12% slower.', { mods: { starDrain: .88 } }),
    s('friends', 'Friends In Low Places', 'heist', 'people', 'On tour: shops are 18% cheaper.', { run: { shop: .82 } }),
    s('kettle', 'Decent Kettle', 'heist', 'furnace', 'On tour: days off restore 25% more Morale.', { run: { rest: 1.25 } }),
  ],
  [
    s('second', 'Second Wind', 'nerve', 'heart', 'Once a song, when the rock meter hits red, it jumps back to half.', { mods: { secondLife: 1 } }),
    s('surgeon', 'Surgeon\'s Hands', 'hands', 'scalpel', 'Perfect hits are 12% easier to land and pay 6% more.', { mods: { perfectWindow: 1.12, perfectScore: 1.06 } }),
    s('pocket', 'One More Pocket', 'villainy', 'bag', 'Room for one more power.', { mods: { slotsAdd: 1 } }),
    s('rumours', 'Nasty Rumours', 'heist', 'crown', 'On tour: Headliners play worse.', { run: { boss: -.05 } }),
  ],
];
const KIND = Object.fromEntries([...SMALL, ...BIG.flat()].map(x => [x.id, x]));

/** @typedef {{ id:string, kind:string, big:boolean, section:number, step:number, y:number, from:string[], name:string, text:string, family:string, icon:string, mods?:object, run?:object }} Node   step 0..3 (3 is where the big ones are), y 0..1 across the section, from: any one of these opens it; empty: open from the start */
const made = new Map();
/** The tree of a seed. The same object every time, so do not change it. @returns {Node[]} in reading order */
export function treeOf(seed) {
  const key = String(seed); if (made.has(key)) return made.get(key); const r = rng(`tree${VERSION}:${key}`), all = []; let gate = [];
  for (let sec = 0; sec < SECTIONS; sec++) {
    // Nothing twice within a section. The first one always has a steadier hand in it: that is what most people come for.
    const bag = r.shuffle(SMALL), deal = () => bag.pop() || r.pick(SMALL), rows = []; if (sec === 0) { const k = bag.findIndex(x => x.id === 'steady'); bag.push(...bag.splice(k, 1)); }
    for (let step = 0; step < STEPS; step++) { const n = r.int(step === 0 ? 2 : 3, step === 0 ? 3 : 4), row = []; for (let i = 0; i < n; i++) row.push({ ...deal(), y: (i + .5 + r.range(-.12, .12)) / n }); rows.push(step === 0 && sec === 0 ? r.shuffle(row).map((x, i) => ({ ...x, y: row[i].y })) : row); }
    rows.push(r.shuffle(BIG[sec]).slice(0, 2).map((x, i) => ({ ...x, y: i ? .74 : .26 })));
    rows.forEach((row, step) => row.forEach((x, i) => { const { id: kind, ...rest } = x; row[i] = { ...rest, kind, id: `${sec}.${step}.${i}`, big: step === STEPS, section: sec, step, from: step ? [] : gate }; all.push(row[i]); }));
    for (let step = 1; step < rows.length; step++) join(rows[step - 1], rows[step], r);
    gate = rows[STEPS].map(x => x.id);
  }
  if (made.size > 60) made.clear(); made.set(key, all); return all;
}
/** Lines between two steps: everybody leads somewhere, everybody is led to, and no two lines cross. */
function join(a, b, r) {
  let i = 0, j = 0; const add = () => b[j].from.push(a[i].id); add();
  while (i < a.length - 1 || j < b.length - 1) { if (i === a.length - 1) j++; else if (j === b.length - 1) i++; else { const both = Math.abs(a[i + 1].y - b[j + 1].y) < .14 && r() < .75, down = a[i + 1].y < b[j + 1].y; if (both) { i++; j++; } else if (down) i++; else j++; } add(); }
}
/** Only what really hangs together: picks from a damaged save fall off where the chain breaks, and nobody has more than their points. */
export function validPicks(seed, picks, points = Infinity) {
  const T = treeOf(seed), want = new Set(picks), have = new Set(); let grew = true;
  while (grew) { grew = false; for (const n of T) if (want.has(n.id) && !have.has(n.id) && have.size < points && isOpen(n, have)) { have.add(n.id); grew = true; } } return T.filter(n => have.has(n.id)).map(n => n.id);
}
export const isOpen = (node, have) => !node.from.length || node.from.some(id => have.has(id));
/** What the picks do, folded into one rule source. Null for nobody in particular. */
export function sourceOf(seed, picks) {
  const have = new Set(picks), got = treeOf(seed).filter(n => have.has(n.id)); if (!got.length) return null; const mods = {}, run = {};
  for (const n of got) { for (const k in n.mods) mods[k] = fold(k, mods[k], n.mods[k]); for (const k in n.run) run[k] = fold(k, run[k], n.run[k]); }
  return { ...(Object.keys(mods).length ? { mods } : {}), ...(Object.keys(run).length ? { run } : {}) };
}
const ADD = new Set(['startStreak', 'forgive', 'starStart', 'secondLife', 'slotsAdd', 'coverMax', 'startSwag', 'boss']), MAX = new Set(['streakKeep']);
const fold = (k, a, b) => a === undefined ? b : +(ADD.has(k) ? a + b : MAX.has(k) ? Math.max(a, b) : a * b).toFixed(4);
export { KIND };

// ---------- getting there
/** Seconds of a song played clean are worth half a point each, so an ordinary song is about a hundred, whatever the mode. */
export const xpOf = (seconds, percent) => Math.round(Math.max(0, seconds) / 2 * (.5 + Math.min(100, Math.max(0, percent)) / 200));
const need = (level) => 60 + 20 * level, SUM = [0]; for (let l = 1; l < TOP; l++) SUM.push(SUM[l - 1] + need(l));
/** Experience for being at this level. */
export const xpFor = (level) => SUM[Math.min(TOP, Math.max(1, level)) - 1];
export function levelOf(xp) { let l = 1; while (l < TOP && xp >= SUM[l]) l++; return l >= TOP ? { level: TOP, into: 0, need: 0, full: true } : { level: l, into: Math.floor(xp - SUM[l - 1]), need: need(l), full: false }; }
