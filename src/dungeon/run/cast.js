import { hash } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { buildDungeon } from '../raid/rooms.js';
import { defineFoe, foeDef } from '../raid/foes.js';
import '../raid/heroes.js';
import { grudgeTraits } from './grudges.js';
import { dressDungeon, raidLaw } from './heat.js';
import { withTraits } from './traits.js';
/**
 * People with a history. A grudge and your ghost are foes like any other: defined on the spot from plain JSON, right before a dungeon is built,
 * so the scouting report, the sign on the map and the song itself all speak of the same person.
 */
export const grudgeFoeId = (g) => g.kind === 'hero' ? g.who : `grudge_${hash(g.id).toString(36)}`;
/** Defines it and returns the ref that brings it into a room: traits, stolen part and all. */
export function grudgeRef(g) {
  if (g.kind === 'hero') return withTraits(g.who, grudgeTraits(g));
  const base = foeDef(g.who) || foeDef('headsec'), id = grudgeFoeId(g), elite = base.kind === 'elite', up = 1 + .1 * (g.level - 1), seq = base.seq || base.phases?.[0].seq, rank = elite ? base.title || base.name : `Used to be a ${base.name}`;
  defineFoe({ ...base, id, name: g.name, title: rank, kind: 'elite', phases: undefined, encore: undefined, pack: 1, acts: [0, 0, 0], quiet: false, leaves: undefined, seq: seq?.some(s => s[0] !== 'idle') ? seq : [['jab', { pick: 'down', n: 4 }], ['slam', {}]], rest: Math.max(1, base.rest ?? 1), swag: Math.max(14, base.swag || 0),
    hp: (elite ? Math.max(9, base.hp * (base.pack || 1)) : clamp((base.hp || 5) * 1.8, 8.5, 11)) * up, power: Math.max(6, (base.power || 5) * (elite ? 1 : 1.25)) * (1 + .06 * (g.level - 1)), flavor: g.line, grudge: true });
  return withTraits(id, grudgeTraits(g));
}

/** What your old runes teach your ghost to do. */
const MOVES = {
  ember: [['bomb', { name: 'Your Old Fire' }], 'throws a bomb you have to whammy away'], volt: [['cross', { name: 'Your Old Volt', n: 4 }], 'attacks from side to side'], frost: [['snap', { name: 'Your Old Frost', lane: 'weak' }], 'takes a string away'],
  rot: [['leak', { name: 'Your Old Rot' }], 'drains your Villainy'], blood: [['grab', { name: 'Your Old Thirst', beats: 2 }], 'grabs hold of you'], gold: [['steal', { name: 'Your Old Greed', n: 3, swag: 4 }], 'goes for your swag'], echo: [['copy', { name: 'Your Old Echo', n: 4 }], 'plays your last bar back at you'], void: [['slam', { name: 'Your Old Void', k: 1.1 }], 'throws one very heavy claw'],
};
export const GHOST_ID = 'your_ghost';
const form = (g, p) => { const l = g?.curve?.length ? g.curve : [.85]; return l[Math.min(l.length - 1, Math.floor(clamp(p) * l.length))]; };
/** How hard the ghost hits where you hit `x` of the notes: 70% → half, 85% → as it is, 97% → a quarter harder. */
export const ghostForce = (x) => clamp(1 + (x - .85) * (x < .85 ? 3.3 : 2.1), .4, 1.3);
/** Your last lost run, as an elite with its build and its accuracy, room by room. */
export function ghostRef(g) {
  const els = [...new Set((g.runes || []).filter(e => MOVES[e]))].slice(0, 3), moves = els.map(e => MOVES[e]);
  defineFoe({ id: GHOST_ID, name: g.name || 'Your Ghost', title: `Fell in act ${g.act}, ${Math.round(g.percent)}% clean`, kind: 'elite', icon: 'ghost', color: '#b9c6d6', acts: [0, 0, 0], hp: 11 * (1 + .03 * g.heat), power: 8, rest: 1, swag: 20, fixed: true,
    seq: [['replay', { name: 'Your Old Mistakes', max: 5 }], ...moves.map(m => m[0]), ['jab', { name: 'Your Old Style', pick: 'down', n: 4 }]],
    text: `Plays your last run at you: it hits hardest where you played well, and stumbles where you did.${moves.length ? ` It ${moves.map(m => m[1]).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : ''}`, counter: 'Watch the number over its head. When it drops, so does the ghost.', flavor: g.cause ? `Still cross about "${g.cause}".` : 'You have the same laugh.',
    hooks: {
      roomEnter(api, c, self) { self.now = form(g, (c.i ?? 0) / Math.max(1, api.raid?.rooms?.length || 8)); if (self.foe) self.foe.badge = `${Math.round(self.now * 100)}%`; }, foeSpawn(api, c, self) { if (c.foe !== self.foe || self.now !== undefined) return; self.now = form(g, (api.raid?.ri || 0) / Math.max(1, api.raid?.rooms?.length || 8)); self.foe.badge = `${Math.round(self.now * 100)}%`; },
      modThreat: (api, c, self) => c.foe === self.foe ? c.n * ghostForce(self.now ?? .85) : undefined,
    } });
  return GHOST_ID;
}
/** Everybody this stop brings along: refs for buildDungeon's `guests`. Bosses are not guests, they own the song. */
export const guestsOf = (cast = []) => cast.map(c => c.type === 'grudge' && c.who.kind !== 'hero' ? grudgeRef(c.who) : c.type === 'ghost' ? ghostRef(c.who) : null).filter(Boolean);
/**
 * What a run can afford to have lying around. A Relic in every song would make fifteen in a run and none of them special, so on the way it only ever
 * waits behind a door that says so: at most one a song, and you have to choose it. Heroes keep theirs in the stash that is opened afterwards, where
 * there are three to choose from; High Security offers one with its reward.
 * Changes rooms and signs together, before anybody sees them.
 */
const PARTS = { gig: 1, medley: 1, elite: 1, boss: 1 }, INSTEAD = ['power', 'swag', 'cover', 'cool'];
export function budget(dungeon, spec) {
  const optional = new Set(), swap = (room, to) => { room.reward = to; }, dull = (room) => INSTEAD[hash(`${spec.seed}:pay:${room.id}`) % INSTEAD.length]; for (const r of dungeon.rooms) for (const d of r.doors || []) optional.add(d.to);
  let door = spec.node === 'boss' ? 0 : 1, parts = PARTS[spec.node] ?? 1;
  for (const r of dungeon.rooms) { if (r.reward === 'relic' && !optional.has(r)) swap(r, 'part'); if (r.reward === 'part' && --parts < 0) swap(r, dull(r)); }
  const wants = [...optional].filter(r => r.reward === 'relic').sort((a, b) => b.danger - a.danger || (a.id < b.id ? -1 : 1)); for (const r of wants) if (door-- <= 0) swap(r, 'part');
  for (const r of dungeon.rooms) for (const d of r.doors || []) if (d.sign.type !== 'unknown') d.sign.reward = d.to.reward; return dungeon;
}
/** The map said who waits here, so no door leads around them. */
function meet(dungeon, guests) { if (guests.length) for (let i = 1; i < dungeon.rooms.length; i++) if (dungeon.rooms[i].foes.some(f => guests.includes(f))) dungeon.rooms[i - 1].doors = undefined; return dungeon; }
/** The one and only way a run builds a dungeon. `spec` is PlayRequest.raid: the scouting report and the song use the same one, so they cannot disagree. */
export function dungeonOf(chart, spec) {
  const guests = guestsOf(spec.cast); return budget(dressDungeon(meet(buildDungeon({ chart, difficulty: spec.difficulty, seed: spec.seed, act: spec.act, heat: spec.heat, node: spec.node, hero: spec.hero, track: spec.track || 'guitar', guests, rules: raidLaw(spec.heat, spec.act, { ...spec, seconds: chart.duration }) }), guests), spec.heat), spec);
}
