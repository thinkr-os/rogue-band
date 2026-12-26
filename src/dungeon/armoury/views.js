import { FRETS, LANES, RARITIES, STATUS } from './contract.js';
import { RUNES, RUNE } from './runes.js';
import { REACTIONS, REACTION, TRIADS, pairId } from './reactions.js';
import { PARTS, PART, SLOTS } from './parts.js';
import { RELICS } from './relics.js';
import { PROPS } from './props.js';
import { CLASSES, CLASS, classText, variantOf } from './classes.js';
import { ARCHETYPE, planOf } from './archetypes.js';
import { at, canFuse, defOf, fuse, itemCard, itemName, level, propText } from './items.js';
import { affinity, leaning } from './drops.js';
import { mergePairs } from './lanes.js';
import { buildFrom } from './build.js';
/** Everything here returns plain JSON with finished sentences: print it, never compute with ids. */

const cap = (s) => s[0].toUpperCase() + s.slice(1), list = (a) => a.length < 2 ? a[0] || '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
const runeOn = (b, l) => `${LANES[l]} ${RUNE[b.runes[l]].name}`;
/** Every reaction this neck can make: [{id, name, text, lanes:[a,b(,c)], level}], strongest first, triads on top. */
export function reactionsOf(build) {
  const out = [], live = [0, 1, 2, 3, 4].filter(l => build.runes[l]); const push = (id, lanes) => { const r = REACTION[id], k = r.power(lanes.map(l => build.levels[l])); out.push({ id, name: r.name, text: r.text(r.values(k)), flavor: r.flavor, lanes, laneNames: lanes.map(l => LANES[l]), triad: !!r.triad, power: k }); };
  for (const t of TRIADS) { const at = t.of.map(e => live.find(l => build.runes[l] === e)); if (at.every(l => l !== undefined)) push(t.id, at); }
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) { const id = pairId(build.runes[live[i]], build.runes[live[j]]); if (id) push(id, [live[i], live[j]]); }
  return out.sort((a, b) => b.triad - a.triad || b.power - a.power);
}

/**
 * The guitar screen.
 * @returns {{ name:string, line:string, frets:object[], slots:object[], relics:object[], villain:object|null, reactions:object[], plans:object[], notes:string[], fit:object|null }}
 *   name: what this build is ("Arson with a bit of Plague"). frets[5]: {lane, laneName, card|null, share|null, dead}. slots[5]: {slot, name, text, card|null}. plans: {id, name, strength 0..1, skill, songs}.
 *   notes: things worth saying out loud, most useful first. fit: see songFit, when `usage` (laneUsage) is given.
 */
export function describe(build, { usage = null } = {}) {
  const b = build.effects ? build : buildFrom(build), byLane = [0, 1, 2, 3, 4].map(l => b.items.find(i => i.kind === 'rune' && i.lane === l) || null), cls = b.items.find(i => i.kind === 'class'), plans = leaning(b.items), reactions = reactionsOf(b);
  const names = plans.filter(([, w]) => w > .45).map(([id]) => ARCHETYPE[id].name), name = !names.length ? 'A guitar with ambitions' : names.length > 1 && plans[1][1] > .7 ? `${names[0]} and ${names[1]}` : names.length > 1 ? `${names[0]} with a bit of ${names[1]}` : names[0];
  return {
    name, line: plans.length ? ARCHETYPE[plans[0][0]].skill : 'Anything could happen. That is the problem.',
    frets: byLane.map((it, l) => ({ lane: l, laneName: cap(LANES[l]), card: it ? itemCard(it) : null, share: usage ? usage.lanes[l] : null, dead: usage ? !usage.used[l] : l >= (FRETS[b.difficulty] || 5), muted: false })),
    slots: SLOTS.map(s => ({ slot: s.id, name: s.name, text: s.text, card: b.parts[s.id] ? itemCard(b.parts[s.id]) : null })), relics: b.items.filter(i => i.kind === 'relic').map(itemCard),
    villain: cls ? { id: cls.id, name: CLASS[cls.id].name, title: variantOf(CLASS[cls.id], cls.variant).name, text: classText(CLASS[cls.id], cls.variant), gauge: { name: b.gauge.name, max: b.gauge.max } } : null,
    reactions, plans: plans.map(([id, strength]) => ({ id, name: ARCHETYPE[id].name, icon: ARCHETYPE[id].icon, strength: +strength.toFixed(2), skill: ARCHETYPE[id].skill, songs: ARCHETYPE[id].songs })), notes: remarks(b, reactions, usage), fit: usage ? songFit(b, usage) : null,
  };
}
/** What a good friend would point out. */
function remarks(b, reactions, usage) {
  const out = [], n = b.runes.filter(Boolean).length, lim = FRETS[b.difficulty] || 5;
  const lost = [0, 1, 2, 3, 4].filter(l => b.runes[l] && (usage ? !usage.used[l] : l >= lim)); if (lost.length && !(b.relics.includes('round_trip') && lost.length === 1 && (lost[0] === 4 || lost[0] === 0))) out.push(`The ${list(lost.map(l => runeOn(b, l)))} ${lost.length > 1 ? 'runes have' : 'rune has'} nothing to do ${usage ? 'in this song' : `on ${cap(b.difficulty)}`}.`);
  if (b.flags.monochrome) { if (![0, 1, 2, 3, 4].some(l => b.runes[l] && b.wiring.twins(b.runes[l]) > 1)) out.push('Monochrome does nothing until the same rune sits on two frets.'); }
  if (b.relics.includes('four_fingers') && b.runes[4]) out.push('Orange notes move to blue, so the orange rune never sounds.');
  if (b.relics.includes('green_hand') && b.runes[0]) out.push(`The Green Hand plays the ${runeOn(b, 0)} for you.`);
  if (reactions.length) out.push(`${reactions[0].name} on ${list(reactions[0].laneNames)}.`); else if (n > 1) out.push('No two of your runes react yet.');
  if (!b.amp) out.push('No amp. The power button does nothing.');
  if (b.parts.whammy && b.parts.whammy.id !== 'dive_bomb' && usage && usage.held < .06 && !b.relics.includes('pedal_point')) out.push(`${PART[b.parts.whammy.id].name} needs held notes, and this song has almost none.`);
  if (b.rules.coverMax) out.push(`${Math.abs(b.rules.coverMax)} ${b.rules.coverMax < 0 ? 'less' : 'more'} Cover than most.`); return out;
}

/**
 * How a song suits a build: {score 0..1, word, lines:[{text, good}]}. Counts real notes: how much of the song touches your runes and how
 * often your reactions would go off.
 */
export function songFit(build, usage) {
  const b = build.effects ? build : buildFrom(build), lines = [], live = [0, 1, 2, 3, 4].filter(l => b.runes[l]), touch = Math.min(1, live.reduce((s, l) => s + usage.lanes[l], 0)), pairs = mergePairs(usage); let score = .15, reacts = 0; const count = {};
  if (live.length) { score += .3 * touch; const best = live.slice().sort((a, c) => usage.used[c] - usage.used[a])[0]; if (usage.used[best]) lines.push({ text: `Your ${runeOn(b, best)} rune strikes about ${usage.used[best]} times.`, good: usage.lanes[best] >= .2 }); for (const l of live) if (!usage.used[l]) lines.push({ text: `Your ${runeOn(b, l)} rune never strikes.`, good: false }); }
  for (const k in pairs) { const [x, y] = k.split('+').map(Number); if (!live.includes(x) || !live.includes(y)) continue; const id = pairId(b.runes[x], b.runes[y]); if (id) { count[id] = (count[id] || 0) + pairs[k]; reacts += pairs[k]; } }
  const top = Object.entries(count).sort((a, c) => c[1] - a[1])[0]; if (top) { lines.push({ text: `${REACTION[top[0]].name} about ${top[1]} times.`, good: true }); score += Math.min(.25, reacts / Math.max(1, usage.notes) * .9); } else if (live.length > 1) lines.push({ text: 'None of your reactions fit its chords.', good: false });
  const w = b.parts.whammy, holds = b.relics.includes('pedal_point') || usage.held > .2; if (w && w.id !== 'dive_bomb') { score += holds ? .15 : usage.held > .06 ? .05 : -.05; if (!holds && usage.held < .06) lines.push({ text: 'Nothing to bend.', good: false }); else if (usage.held > .3) lines.push({ text: `${usage.heldBeats} beats to bend for your ${PART[w.id].name}.`, good: true }); }
  const tags = b.items.flatMap(i => defOf(i).tags || []), wants = (t) => tags.filter(x => x === t).length; if (wants('shred') > 1) { score += usage.legato > .12 ? .12 : -.08; lines.push({ text: usage.legato > .12 ? 'Plenty of hammer-ons.' : 'Few hammer-ons to feed on.', good: usage.legato > .12 }); } if (wants('sustain') > 1 && holds) score += .08; if (wants('open') && usage.open > .05) { score += .08; lines.push({ text: 'Open strums to ring.', good: true }); }
  score = Math.max(0, Math.min(1, score + .1)); return { score: +score.toFixed(2), word: score > .68 ? 'Made for you' : score > .5 ? 'Good fit' : score > .34 ? 'It will do' : 'Not your song', lines: lines.sort((a, c) => c.good - a.good).slice(0, 4) };
}

/**
 * What happens if you take this. `item` as in items.js, `items` the whole run's list. For a rune give `lane`, or leave it out and get the best fret.
 * @returns {{ card, lane:number|null, laneName:string|null, action:'fit'|'replace'|'fuse'|'keep'|'add', replaces:object|null, fusesInto:object|null, enables:object[], loses:object[], plans:string[], lines:string[], score:number }}
 *   lines: finished sentences, the most telling first: "Replaces your red Ember.", "Enables Shatter with your blue Frost."
 */
export function preview(item, items, { lane = null, difficulty = 'medium', usage = null, plain = false } = {}) {
  items = items.effects ? items.items : items; const base = buildFrom(items, { difficulty }), card = itemCard(item); if (!card) return null;
  if (item.kind === 'rune' && lane === null && !plain) { let best = null; const lim = FRETS[difficulty] || 5; for (let l = 0; l < lim; l++) { const p = preview(item, items, { lane: l, difficulty, usage }); if (!best || p.score > best.score + 1e-9) best = p; } return best; }
  const twin = items.find(o => canFuse(o, item) && (item.kind !== 'rune' || o.lane === lane || o.lane === null)), out = { card, lane: item.kind === 'rune' ? lane : null, laneName: item.kind === 'rune' && lane !== null ? LANES[lane] : null, action: 'add', replaces: null, fusesInto: null, enables: [], loses: [], plans: [], lines: [], score: 0 };
  let next = items.filter(i => i !== item), old = null;
  if (item.kind === 'relic') { if (base.relics.includes(item.id)) { out.action = 'keep'; out.lines.push('You already have one.'); return out; } next = [...next, item]; }
  else {
    old = item.kind === 'rune' ? items.find(i => i !== item && i.kind === 'rune' && i.lane === lane) : base.parts[PART[item.id].slot]; if (old === item) old = null;
    if (twin) { const f = fuse(twin, item); if (item.kind === 'rune') f.lane = lane; else f.on = true; out.action = 'fuse'; out.fusesInto = itemCard(f); next = [...next.filter(i => i !== twin && i !== old), f]; out.lines.push(`Fuses with your ${itemName(twin)} into ${level(f) === 1 ? 'an' : 'a'} ${RARITIES[level(f)]} one: ${itemCard(f).text}`); }
    else { const on = item.kind === 'rune' ? { ...item, lane } : { ...item, on: true }; next = [...next.filter(i => i !== old), on]; out.action = old ? 'replace' : 'fit'; }
    if (old && old !== twin) { out.replaces = itemCard(old); out.lines.push(`Replaces your ${item.kind === 'rune' ? `${LANES[lane]} ${RUNE[old.id].name}` : itemName(old)}.`); }
  }
  const after = buildFrom(next, { difficulty }), key = (r) => r.id, was = reactionsOf(base), now = reactionsOf(after), had = new Set(was.map(key)), has = new Set(now.map(key));
  out.enables = now.filter(r => !had.has(r.id)); out.loses = was.filter(r => !has.has(r.id)).filter((r, i, a) => a.findIndex(x => x.id === r.id) === i); out.enables = out.enables.filter((r, i, a) => a.findIndex(x => x.id === r.id) === i);
  for (const r of out.enables.slice(0, 3)) { const partner = r.lanes.filter(l => l !== lane); out.lines.push(`Enables ${r.name}${item.kind === 'rune' && partner.length ? ` with your ${list(partner.map(l => runeOn(after, l)))}` : ''}: ${r.text}`); }
  if (out.loses.length) out.lines.push(`Ends ${list(out.loses.slice(0, 3).map(r => r.name))}.`);
  if (item.kind === 'rune' && usage) { const n = usage.used[lane]; out.lines.push(n ? `This song hits ${LANES[lane]} ${n} times.` : `This song never touches ${LANES[lane]}.`); } else if (item.kind === 'rune' && lane >= (FRETS[difficulty] || 5)) out.lines.push(`${cap(difficulty)} never uses ${LANES[lane]}.`);
  const plans = leaning(items), a = affinity(defOf(item), plans), mine = plans.filter(([id]) => affinity(defOf(item), [[id, 1]]) > .5).slice(0, 2).map(([id]) => ARCHETYPE[id].name); out.plans = mine; if (mine.length) out.lines.push(`Fits your ${list(mine)} plan.`); else { const p = planOf([{ id: item.id, tags: defOf(item).tags }])[0]; if (p) out.lines.push(`Points toward ${ARCHETYPE[p.id].name}.`); else if (!out.lines.length) out.lines.push('Works with anything.'); }
  out.score = +(out.enables.length * 1.1 - out.loses.length * 1.2 + (old && old !== twin ? -1.2 - level(old) * .8 : 0) + (twin ? 1.6 : 0) + a * 1.2 + level(item) * .5 + (usage && item.kind === 'rune' ? usage.lanes[lane] * 3 : item.kind === 'rune' ? [.2, .3, .35, .25, .1][lane] : 0)).toFixed(3); return out;
}

/** The collection screen: every single thing with its text. `seen` (Set or array of ids) marks what the player has met. */
export function collection(seen = null) {
  const s = seen && (seen.has ? seen : new Set(seen)), known = (id) => !s || s.has(id), grades = (d, extra = () => ({})) => RARITIES.map((rarity, l) => ({ rarity, text: d.text(at(d.v, l)), ...extra(l) }));
  const row = (d, more) => ({ id: d.id, name: d.name, flavor: d.flavor || '', icon: d.icon || null, tags: d.tags || [], known: known(d.id), ...more });
  return [
    { id: 'villains', name: 'Villains', items: CLASSES.map(c => row(c, { title: c.title, wants: c.wants, gauge: c.gauge.name, unlock: c.unlock?.text || null, variants: c.variants.map(v => ({ id: v.id, name: v.name, text: v.text, full: classText(c, v.id), unlock: v.unlock?.text || null })) })) },
    { id: 'runes', name: 'Fret runes', items: RUNES.map(r => row(r, { color: r.color, grades: grades(r) })) },
    { id: 'reactions', name: 'Reactions', items: REACTIONS.map(r => row(r, { of: r.of.map(e => RUNE[e]?.name || 'Any rune'), triad: !!r.triad, text: r.text(r.values(1)) })) },
    ...SLOTS.map(sl => ({ id: sl.id, name: sl.name, items: PARTS.filter(p => p.slot === sl.id).map(p => row(p, { grades: grades(p, l => p.hits ? { hits: p.hits[l] } : {}) })) })),
    { id: 'properties', name: 'Properties', items: PROPS.map(p => row({ ...p, name: propText({ id: p.id, lane: 0 }, 0) }, { grades: RARITIES.map((rarity, l) => ({ rarity, text: propText({ id: p.id, lane: 0 }, l) })), slots: p.slots || SLOTS.map(x => x.id) })) },
    { id: 'relics', name: 'Relics', items: RELICS.map(r => row(r, { rarity: r.rarity, text: r.text })) },
  ];
}
/** Words the texts use. */
export const GLOSSARY = [
  ...Object.values(STATUS).map(s => ({ id: s.id, name: s.name, color: s.color, text: s.text })),
  { id: 'reaction', name: 'Reaction', text: 'Two runes react when you play their frets as a chord, or hammer from one to the other. One reaction per chord: the pair that has waited longest.' },
  { id: 'triad', name: 'Triad', text: 'Three runes within one beat, two of them struck together. A triad goes before any pair.' },
  { id: 'guard', name: 'Guard', text: 'Takes the damage before your Cover does. Half of it is gone after every door.' },
  { id: 'parry', name: 'Parry', text: 'Hitting a clawed note. The attack behind it never lands.' },
  { id: 'bend', name: 'Bend', text: 'Moving the whammy bar while a note is held. Every beat counts on its own.' },
  { id: 'slam', name: 'Slam', text: 'One fast dive of the whammy bar while no note is held.' },
  { id: 'fuse', name: 'Fuse', text: 'Two of the same thing in the same grade become one of the next grade. Parts keep a property from each.' },
];

