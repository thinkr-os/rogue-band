import { KIND } from '../../core/types.js';
import { popcount5 } from '../../core/math.js';
import { laneRange, mirrorPerm, permuteMask } from '../../game/transforms.js';
import { single } from './surgery.js';
import { FRET } from './moves.js';
/**
 * HAZARDS: what is wrong with a whole room. Announced on the door and again at the threshold, and every one is one plain rule.
 * can(song): whether this stretch of song suits it. pick(notes, r, lanes): what it settles on when the dungeon is drawn (a fret, for example).
 * dress(raid, room): done to the notes well before you get there. tick(raid, room): on every turn line. hooks: like any effect, active in this room only.
 * danger: how much it adds to the sign on the door.
 */
const lanesOf = (l) => { const c = [0, 0, 0, 0, 0]; for (const n of l) for (let i = 0; i < 5; i++) if (n.lanes >> i & 1) c[i]++; return c; };
const h = (id, name, d) => ({ id, name, order: -30, danger: 1, ...d });
export const HAZARDS = [
  h('dark', 'Lights Out', { icon: 'bulb-off', text: 'The far end of the highway is dark in here.', counter: 'Every hit lights it up for a moment.', tick: (raid) => { if (!raid.session.fx.on.blackout) raid.sabotage('blackout', {}); } }),
  h('floor', 'Loose Floorboards', { icon: 'crack', text: 'Every downbeat shakes. Miss it, or hit it badly, and your multiplier drops a step.', counter: 'A Great or better on the one, or a held note across it.', tick: (raid) => { if (!raid.session.fx.on.earthquake) raid.sabotage('earthquake', {}); } }),
  h('livewire', 'Live Rail', { icon: 'bolt', danger: 2, text: 'One fret is live: its notes are clawed all through the room.', counter: 'It is one fret. Never miss it.', can: (s) => s.lanes.some(x => x >= s.count * .15),
    pick(notes, r) { const c = lanesOf(notes), ok = c.map((x, i) => [x, i]).filter(([x]) => x >= notes.length * .15 && x <= notes.length * .45); return { lane: (ok.length ? r.pick(ok) : [0, c.indexOf(Math.max(...c))])[1] }; },
    sign: (z) => `The ${FRET[z.lane]} fret is live: its notes are clawed all through the room.`,
    dress(raid, room) { raid.trap(room, n => n.mask >> room.hazard.lane & 1, { dmg: 1.3, share: .4, tag: { lane: room.hazard.lane } }); } }),
  h('boarded', 'Boarded Up', { icon: 'plank', text: 'One fret is nailed shut. Its notes have moved next door.', counter: 'One finger less to think about, one shape more.', can: (s) => s.used >= 3 && s.count > 5,
    pick(notes, r) { const [lo, hi] = laneRange(notes), c = lanesOf(notes), ok = []; for (let i = lo; i <= hi; i++) if (c[i] >= notes.length * .1) ok.push(i); return { lane: ok.length ? r.pick(ok) : lo }; }, sign: (z) => `The ${FRET[z.lane]} fret is nailed shut. Its notes have moved next door.`,
    dress(raid, room) { const l = room.hazard.lane, bit = 1 << l, top = raid.hands.lanes - 1; let flip = 0; raid.rewriteRoom(room, list => list.map(n => { if (!(n.lanes & bit)) return n; let m = n.lanes & ~bit; const a = l > 0 ? l - 1 : 1, b = l < top ? l + 1 : l - 1; let to = flip++ % 2 ? a : b; if (m >> to & 1) to = to === a ? b : a; m |= 1 << to; return { ...n, lanes: m, moved: true }; })); } }),
  h('tripwire', 'Tripwires', { icon: 'wire', text: 'Every stray strum costs 2 Cover in here.', counter: 'If in doubt, do not strum.', hooks: { overstrum(api) { api.raid.wound(2, api.raid.roomFoe, { why: 'tripwire' }); } } }),
  h('glass', 'Glass Floor', { icon: 'glass', danger: 2, text: 'Even an ordinary miss costs 1 Cover in here.', counter: 'Every note counts. All of them.', hooks: { miss(api, ctx) { if (!ctx.threat && !ctx.shielded && !ctx.muted) api.raid.wound(1, api.raid.roomFoe, { why: 'glass', note: ctx.note }); } } }),
  h('mirrors', 'Hall Of Mirrors', { icon: 'mirror', text: 'Left is right in here: the frets are mirrored.', counter: 'It is written on the board. Trust the board.', can: (s) => s.used >= 3, dress(raid, room) { raid.rewriteRoom(room, list => { const perm = mirrorPerm(laneRange(list)); return list.map(n => ({ ...n, lanes: permuteMask(n.lanes, perm), moved: true })); }); } }),
  h('echoes', 'Echo Chamber', { icon: 'rings', danger: 2, text: 'A note you miss comes back a turn later with a claw on it.', counter: 'You get one more chance. It bites.', hooks: { miss(api, ctx) { const { raid } = api; if (ctx.threat || ctx.shielded || ctx.muted) return; const g = raid.grid, at = Math.max(ctx.beat + g.unit, raid.grid.beatAt(raid.t + 1.35)); raid.threaten(at, at + g.unit, { n: 1, dmg: 2 * raid.scale.dmg, foe: raid.roomFoe, name: 'Echo' }); } } }),
  h('stampede', 'Stampede', { icon: 'boot', danger: 2, text: 'The first strong beat of every bar is clawed.', counter: 'Land on the one.', dress(raid, room) { const g = raid.grid, seen = new Set(); raid.trap(room, n => { const b = Math.floor((n.beat - g.first + .1) / g.perBar); if (seen.has(b) || g.weight(n.beat) < .6) return false; seen.add(b); return true; }, { dmg: 1.6, share: .5 }); } }),
  h('curfew', 'Noise Curfew', { icon: 'siren', text: 'The Alarm climbs three times as fast in here.', counter: 'Get out quickly, or leave nothing behind.', hooks: { modAlarm: (api, ctx) => ctx.n > 0 ? ctx.n * 3 : undefined } }),
  h('limelight', 'Limelight', { icon: 'spot', danger: 1, text: 'A light wanders over the frets. Under it notes do double damage, and two of them are clawed.', counter: 'Follow the light. Mind what is in it.', needsTurns: 2, tick(raid, room) { raid.limelight(room); }, hooks: { modDamage(api, ctx) { const l = api.raid.lit; if (l >= 0 && ctx.source === 'note' && ctx.lanes >> l & 1) return ctx.n * 2; } } }),
];
export const HAZARD = Object.fromEntries(HAZARDS.map(x => [x.id, x]));
/** What a stretch of song offers, for foes and hazards that need something in particular. */
export function songOf(notes) {
  const lanes = [0, 0, 0, 0, 0]; let chords = 0, legato = 0, holds = 0, rolls = 0;
  for (const n of notes) { for (let i = 0; i < 5; i++) if (n.lanes >> i & 1) lanes[i]++; if (popcount5(n.lanes) > 1) chords++; if (n.kind === KIND.HOPO || n.kind === KIND.TAP) legato++; if (n.kind === KIND.ROLL) rolls++; else if (n.dur > .4) holds++; }
  return { count: notes.length, lanes, used: lanes.filter(Boolean).length, chords, legato, holds, rolls, singles: notes.filter(n => single(n.lanes)).length };
}
