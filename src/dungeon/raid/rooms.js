import { rng } from '../../core/rng.js';
import { bisect, clamp } from '../../core/math.js';
import { DIFFICULTIES, KIND } from '../../core/types.js';
import { rollPoints } from '../../game/scoring.js';
import { popcount5 } from '../../core/math.js';
import { TUNE } from './tuning.js';
import { Grid, between } from './grid.js';
import { handsFor, neighbour, fold } from './surgery.js';
import { allFoes, foeDef } from './foes.js';
import { GUARDS } from './heroes.js';
import { HAZARDS, songOf } from './hazards.js';
import { DEALS } from './deals.js';

const T = TUNE;
export const ROOM_TYPES = {
  corridor: { name: 'Corridor', text: 'Ordinary foes between you and the next door.', names: ['Service Corridor', 'Loading Dock', 'Back Stairs', 'Catering', 'Cable Run', 'Wardrobe', 'The Long Hallway', 'Dressing Rooms'] },
  ambush: { name: 'Ambush', text: 'An elite and whatever it brought. Better loot.', names: ['The Wings', 'Under The Stage', 'Mixing Desk', 'Security Office', 'The Pit'] },
  vault: { name: 'Vault', text: 'The marked notes are the lock. Hit enough of them and it opens.', names: ['Box Office Safe', 'Merch Vault', 'The Royalties', 'Guitar Locker', 'The Master Tapes'] },
  trap: { name: 'Trap', text: 'Something is wrong with this room. The door says what.', names: ['Wrong Turn', 'Fuse Room', 'Old Wing', 'Prop Store', 'Under Construction'] },
  breather: { name: 'Breather', text: 'Hardly anybody here. Held notes patch your Cover.', names: ['Green Room', 'Smoking Area', 'Broom Cupboard', 'Tour Bus', 'The Roof'] },
  shrine: { name: 'Shrine', text: 'Somebody offers you a deal. It is for good.', names: ['Dressing Room 13', 'The Old Organ', 'Crossroads, Basement Level', 'A Phone That Rings'] },
  showdown: { name: 'Showdown', text: 'Nobody here but the two of you, and whoever they called.', names: ['Centre Stage', 'The Catwalk', 'Front Row', 'Under The Lights'] },
  getaway: { name: 'Getaway', text: 'Everything still following you attacks at once. Outrun it.', names: ['The Fire Exit', 'The Car Park', 'The Back Gate'] },
};
export const REWARDS = {
  swag: { name: 'Swag', text: 'A bag of money.' }, cover: { name: 'False Papers', text: 'Patches your Cover.' }, cool: { name: 'Wrong Number', text: 'The Alarm falls by one.' }, power: { name: 'Power', text: 'A villain power for your pocket.' },
  part: { name: 'Part', text: 'Something for your guitar.' }, relic: { name: 'Relic', text: 'Something that should not exist.' }, wares: { name: 'The Fence', text: 'Three things for sale, over three gems.' }, deal: { name: 'A Deal', text: 'A gift now, a price for good.' }, double: { name: '???', text: 'Whatever it is, twice of it.' },
};
export const LINES = { same: 'The song as it is', denser: 'More notes, more damage, more loot', sparser: 'Fewer notes, more of them clawed', bass: 'The bass line' };

/** Damage an ordinary good player does with these notes. */
export function outputOf(notes, grid) {
  let sum = 0; for (const n of notes) {
    const c = Math.max(1, popcount5(n.lanes)); sum += T.note * c * T.refAcc;
    if (n.kind === KIND.ROLL) { const k = Math.round(n.dur * 6); for (let i = 1; i <= k; i++) sum += T.note * T.roll * rollPoints(i, n.dur) / 30; } else if (n.dur > 0) sum += T.note * T.hold * c * Math.floor(grid.beatAt(n.t + n.dur) - grid.beatAt(n.t));
  } return sum * T.refCombo;
}
/** What a stretch of notes is worth in points, roughly: for telling a riff score that the notes have changed. */
export const worthOf = (notes, grid) => notes.reduce((s, n) => n.gem || n.mate ? s : s + Math.max(1, popcount5(n.lanes)) * (1 + (n.dur > 0 ? .5 * (grid.beatAt(n.t + n.dur) - grid.beatAt(n.t)) : 0)), 0);
/** Rules that Heat changes about the dungeon itself. Pass your own as `rules` to override any of them. */
export function raidRules(heat = 0, act = 1) {
  return { hp: 1 + T.heatHp * heat, dmg: 1 + T.heatDmg * heat, traits: heat < 4 ? 0 : heat < 9 ? .15 : heat < 15 ? .3 : .45, eliteTraits: (act >= 3 ? .3 : 0) + (heat >= 7 ? .4 : 0), encore: heat >= 12, extraFoes: heat >= 10 ? 1 : 0, alarm: heat >= 14 ? 1 : 0, doors: 1, traps: heat >= 6 ? 1.6 : 1, ambushes: heat >= 5 ? 1.35 : 1 };
}

/** Foes sized to the person: factors for a player who usually hits `par` (0..1) of the notes on this difficulty. No par, no change. */
export function sizing(par) {
  if (!(par > 0)) return { hp: 1, dmg: 1 }; const { ref, dmg, hp } = T.par, x = clamp(par, .6, .995); return { hp: clamp(1 + (x - ref) * hp, .7, 1.12), dmg: clamp(((1 - ref) / (1 - x)) ** dmg, .4, 2.6) };
}

/** Where the rooms begin and end, in beats. */
function floorplan(chart, grid, notes, room) {
  const S = grid.step, F = grid.first, cell = (t, f) => F + f((grid.beatAt(t) - F) / S) * S, from = cell(notes[0].t + .04, Math.floor), lastN = notes[notes.length - 1]; let to = cell(lastN.t + Math.min(lastN.dur, 2) + .1, Math.ceil); if (to <= from) to = from + S;
  const up = (x) => Math.max(1, Math.ceil(x / S - 1e-6)) * S, max = Math.max(S, Math.floor(32 / S) * S), min = Math.min(max, up(Math.max(8, 8 / grid.beatSec))), want = clamp(Math.round(room / grid.beatSec / S) * S, min, max);
  const secs = chart.sections?.length ? chart.sections : [{ t: 0, end: chart.duration || 1e9, kind: 'verse', energy: .6 }], cuts = [from]; for (const s of secs) { const b = cell(s.t, Math.round); if (b > cuts[cuts.length - 1] && b < to) cuts.push(b); } cuts.push(to);
  let spans = []; for (let i = 0; i + 1 < cuts.length; i++) { const a = cuts[i], b = cuts[i + 1], s = secs[Math.max(0, bisect(secs, grid.timeAt((a + b) / 2), x => x.t))]; spans.push({ a, b, kind: s.kind, energy: s.energy ?? .5, name: s.name, starts: true }); }
  // too short: join the neighbour that sounds more alike, but never swallow the front of a drop
  for (;;) {
    const i = spans.findIndex(s => s.b - s.a < min); if (i < 0 || spans.length < 2) break; const s = spans[i], p = spans[i - 1], n = spans[i + 1], like = (o) => !o ? -9 : (o.kind === s.kind ? 1 : 0) - Math.abs(o.energy - s.energy) - (o.b - o.a) / 200, toNext = !p || (n && like(n) - (n.kind === 'drop' ? .8 : 0) > like(p)), o = toNext ? n : p, big = s.b - s.a >= o.b - o.a ? s : o;
    const m = { ...big, a: Math.min(s.a, o.a), b: Math.max(s.b, o.b) }; spans.splice(toNext ? i : i - 1, 2, m);
  }
  // too long: equal parts on the grid
  const out = []; for (const s of spans) {
    const len = s.b - s.a, k = Math.max(Math.ceil(len / max), Math.min(Math.floor(len / min), Math.round(len / want))) || 1, cells = len / S, base = Math.floor(cells / k); let extra = cells - base * k, a = s.a;
    for (let i = 0; i < k; i++) { const c = base + (extra-- > 0 ? 1 : 0); if (!c) continue; out.push({ ...s, a, b: a + c * S, part: i, parts: k }); a += c * S; }
  }
  return out;
}

/** Where a gem to choose with can stand: on a beat with air around it, away from anything busy. Returns the beat or null. */
export function gemSpot(notes, grid, from, to, { hands, nps }) {
  const air = Math.max(grid.beatSec, T.doors.air) + .02; let best = null, bs = 1e9; const limit = Math.ceil(air * 2 * nps * 1.2) + 1;
  for (let b = Math.ceil(from - 1e-6); b <= to + 1e-6; b++) {
    const t = grid.timeAt(b), near = between(notes, t - air, t + air); if (near.length > limit || near.some(n => n.kind === KIND.ROLL)) continue; const wide = between(notes, t - air * 2, t + air * 2); if (wide.length > T.doors.busy * Math.max(1.2, nps) * air * 4 + 1) continue;
    let run = 0; for (let i = 1; i < near.length; i++) if (near[i].t - near[i - 1].t < .15) run++; if (run >= 3) continue;
    const score = near.length + run * 2 + (to - b) * .2 - grid.weight(b) * .5; if (score < bs - 1e-9) { bs = score; best = b; }
  }
  return best;
}
const DOOR_LANES = { 3: [[0, 2], [0, 1, 2]], 4: [[0, 2], [0, 1, 3]], 5: [[1, 3], [0, 2, 4]] };
export const doorLanes = (n, lanes) => DOOR_LANES[clamp(lanes, 3, 5)][n - 2];

const weighted = (r, list, w) => { let sum = 0; for (const x of list) sum += Math.max(0, w(x)); if (!(sum > 0)) return null; let x = r() * sum; for (const i of list) { x -= Math.max(0, w(i)); if (x < 0) return i; } return list[list.length - 1]; };
const HELPERS = new Set(['stagehand', 'choir', 'lawyer', 'selfie', 'cctv', 'case', 'thief']);

/**
 * The dungeon hidden in a song. Same arguments, same dungeon. Plain JSON, and cheap enough to scout a shelf of songs with.
 * rooms[i] is what waits if nobody chooses; rooms[i].doors are the doors at the END of room i, whatever room i turned out to be, and each door
 * leads to other content for the span of room i+1.
 * node: gig, medley (rooms and a getaway) · elite, boss (a duel: whoever owns the job, `hero`, comes in with the second room and goes with you from room to
 * room until the last note; every room with them in it is a round that can be won, see Raid.leave).
 * guests: foe refs that must turn up (grudges, a ghost). rules: see raidRules(), plus `par`: how well the player usually does on this difficulty (0..1).
 */
export function buildDungeon({ chart, difficulty = 'medium', seed = 1, act = 1, heat = 0, node = 'gig', hero = null, track = 'guitar', guests = [], rules = null }) {
  act = clamp(act | 0, 1, 3); track = chart.tracks[track] ? track : 'guitar'; const tr = chart.tracks[track] || {}, di = DIFFICULTIES.indexOf(difficulty);
  if (!tr[difficulty]?.length) difficulty = [...DIFFICULTIES].filter(d => tr[d]?.length).sort((a, b) => Math.abs(DIFFICULTIES.indexOf(a) - di) - Math.abs(DIFFICULTIES.indexOf(b) - di))[0] || difficulty;
  const base = tr[difficulty] || [], law = { ...raidRules(heat, act), ...rules }, nt = T.node[node] || T.node.gig, sz = sizing(law.par), head = { v: 1, songId: chart.songId, difficulty, track, seed, act, heat, node, hero: hero || null, rules: law, scale: { hp: T.hp[act - 1] * law.hp * nt.hp * sz.hp, dmg: T.dmg[act - 1] * law.dmg * nt.dmg * sz.dmg } };
  if (!base.length) return { ...head, output: 0, nps: 0, rooms: [], total: 0 };
  const grid = new Grid(chart.tempo), hands = handsFor(chart, track, difficulty), key = `${seed}:${chart.songId}:${act}:${node}`, duel = node === 'boss' || node === 'elite', plan = floorplan(chart, grid, base, chart.clip ? T.room.clip : T.room.song), n = plan.length;
  const cut = (tk, d, a, b) => between(chart.tracks[tk]?.[d] || [], grid.timeAt(a) - .02, grid.timeAt(b) - .02), total = outputOf(base, grid), t0 = grid.timeAt(plan[0].a), t1 = grid.timeAt(plan[n - 1].b), avg = total / Math.max(5, t1 - t0), nps = base.length / Math.max(5, t1 - t0);
  const curve = chart.energy?.values?.length ? chart.energy : null;
  for (const s of plan) {
    s.t = grid.timeAt(s.a); s.end = grid.timeAt(s.b); s.sec = s.end - s.t; s.notes = cut(track, difficulty, s.a, s.b); s.song = songOf(s.notes); s.nps = s.notes.length / s.sec; s.out = outputOf(s.notes, grid) / s.sec;
    if (curve) { const i0 = clamp(Math.floor(s.t / curve.hop), 0, curve.values.length - 1), i1 = clamp(Math.ceil(s.end / curve.hop), i0 + 1, curve.values.length); let e = 0; for (let i = i0; i < i1; i++) e += curve.values[i]; s.loud = .6 * e / (i1 - i0) + .4 * s.energy; } else s.loud = s.energy;
    let runs = 0; for (let i = 1; i < s.notes.length; i++) if (s.notes[i].t - s.notes[i - 1].t < Math.max(.2, .6 / Math.max(1, nps))) runs++; s.runs = s.notes.length > 3 ? runs / s.notes.length : 0; s.dropCue = (chart.cues || []).reduce((m, c) => c.type === 'drop' && c.t >= s.t - .6 && c.t < s.t + Math.min(6, s.sec / 2) ? Math.max(m, c.strength ?? 1) : m, 0);
  }
  const rank = (k) => { const o = plan.map((s, i) => [s[k], i]).sort((a, b) => a[0] - b[0]); o.forEach(([v, i], j) => { plan[i][k + 'R'] = n > 1 ? .7 * j / (n - 1) + .3 * clamp(v / (o[n - 1][0] || 1)) : .6; }); }; rank('loud'); rank('nps');

  // the bones: a first room to find your feet, then either the way to the back door, or somebody who will not leave
  const types = new Array(n).fill(null), r = rng(key + ':plan'), show = duel ? Math.min(1, n - 1) : -1; if (n > 1) types[0] = 'corridor'; if (duel) { types[show] = 'showdown'; types[n - 1] = 'showdown'; } else if (n > 2) types[n - 1] = 'getaway';
  let shrined = false; const deal = (i, not, rr, alt = false) => {
    const s = plan[i], quiet = s.kind === 'breakdown' || s.loudR < .28, hot = s.loudR > .6 || s.npsR > .7, near = [types[i - 1], types[i + 1]], long = s.sec >= 9 && s.b - s.a >= 12;
    const w = { corridor: 1 + (s.kind === 'verse' || s.kind === 'intro' ? .6 : 0), ambush: i < 2 || s.notes.length < 6 ? 0 : (hot ? 1.5 : .2) * law.ambushes, vault: s.notes.length < 8 ? 0 : (s.kind === 'solo' ? 2 : 0) + (s.runs > .45 ? 1.1 : .3) + s.song.legato / s.notes.length, trap: s.notes.length < 6 ? 0 : .55 * law.traps * (.6 + act * .2), breather: quiet ? 2.4 : alt ? .45 : .05, shrine: shrined || !long || i < 2 || duel ? 0 : alt ? .3 : .07, showdown: 0 };
    if (duel) { w.showdown = 1.1 + (hot ? 1 : 0); w.corridor = 0; w.ambush = 0; w.trap *= .8; w.vault *= .5; w.breather *= .6; }   // with somebody like that in the room there is no room for a crowd
    for (const k of near) if (k && k !== 'corridor' && k !== 'showdown') w[k] = (w[k] || 0) * .12; for (const k of not) w[k] = 0; const t = weighted(rr, Object.keys(w), k => w[k]) || (duel ? 'showdown' : 'corridor'); if (t === 'shrine') shrined = true; return t;
  };
  for (let i = 0; i < n; i++) types[i] ??= deal(i, [], r);
  // a loud song is not one long ambush: the loudest keep it, the rest get a corridor
  const most = Math.max(1, Math.round(n / 8 * law.ambushes)), am = types.map((t, i) => t === 'ambush' ? i : -1).filter(i => i >= 0).sort((a, b) => plan[b].loudR + plan[b].npsR * .5 - plan[a].loudR - plan[a].npsR * .5 || a - b); for (const i of am.slice(most)) types[i] = r() < .22 * law.traps && plan[i].notes.length >= 6 && types[i - 1] !== 'trap' ? 'trap' : 'corridor';
  // every song of some length has something to crack and somewhere to breathe
  const put = (t, score) => { if (types.includes(t)) return; let b = -1, v = -1; for (let i = duel ? 2 : 1; i < (duel ? n - 1 : n); i++) if (types[i] === 'corridor' || types[i] === 'trap' || types[i] === 'showdown') { const x = score(plan[i], i); if (x > v) { v = x; b = i; } } if (b >= 0) types[b] = t; };
  const homes = [...guests]; if (duel) { if (n >= 7) put('breather', (s, i) => 1.5 - s.loudR + (i > n * .3 && i < n * .8 ? .3 : 0)); }
  else { if (n >= 5) put('vault', s => s.notes.length < 8 ? -1 : s.runs + s.npsR * .5); if (n >= 7) put('breather', (s, i) => 1.5 - s.loudR + (i > n * .3 && i < n * .8 ? .2 : 0)); if (n >= 5) put('ambush', (s, i) => i < 2 || s.notes.length < 6 ? -1 : s.loudR); if (homes.length) put('ambush', (s, i) => i); }
  const host = duel && homes.length ? Math.min(n - 1, Math.max(show, Math.round(n * .55))) : -1;   // an old friend joins a duel half way

  const owner = duel ? hero && foeDef(hero) ? hero : r.pick(GUARDS).id : null, used = { last: [], elites: [], hazards: [], names: {} };
  const line = (i, how) => {
    if (how === 'bass') return { track: 'bass', difficulty, notes: 'bass' }; if (how === 'denser') return { track, difficulty: neighbour(chart, track, difficulty, 1), notes: 'denser' }; if (how === 'sparser') return { track, difficulty: neighbour(chart, track, difficulty, -1), notes: 'sparser' }; return { track, difficulty, notes: 'same' };
  };
  const make = (i, type, how, alt) => {
    const s = plan[i], rr = rng(`${key}:room:${i}:${alt}`), l = line(i, how), notes = l.notes === 'same' ? s.notes : fold(cut(l.track, l.difficulty, s.a, s.b), hands.lanes), song = l.notes === 'same' ? s.song : songOf(notes), out = l.notes === 'same' ? s.out : outputOf(notes, grid) / s.sec, cap = s.sec * out / Math.max(1e-6, T.mix * out + (1 - T.mix) * avg);
    const nm = ROOM_TYPES[type].names, room = { id: `r${i}${alt ? 'abc'[alt - 1] : ''}`, i, t: s.t, end: s.end, beat: s.a, endBeat: s.b, type, name: '', foes: [], difficulty: l.difficulty, track: l.track, notes: l.notes, reward: 'swag', danger: 1, energy: Math.round(s.loud * 1000) / 1000, section: s.kind, output: Math.round(out * 10) / 10 };
    room.name = nm[Math.floor(rr() * nm.length)]; let budget = cap * T.fill[type] * (l.notes === 'sparser' ? 1.15 : 1) * (n < 4 ? 1 : i === 0 ? .65 : i === 1 ? .85 : 1), hz = 0;   // the first rooms let you find your feet
    if (type === 'trap') { const z = weighted(rr, HAZARDS, h => (!h.can || h.can(song)) && !(h.needsTurns > (s.b - s.a) / grid.unit) ? used.hazards.includes(h.id) ? .15 : 1 : 0); if (z) { room.hazard = { id: z.id, name: z.name, ...(z.pick ? z.pick(notes, rr) : {}) }; room.hazard.text = z.sign ? z.sign(room.hazard) : z.text; hz = z.danger; if (!alt) used.hazards.push(z.id); } }
    if (type === 'vault') { room.lock = { need: T.need }; }
    if (type === 'breather' && s.sec >= 9 && rr() < (alt ? .7 : .5)) room.wares = 3; if (type === 'shrine') room.deal = rr.shuffle(DEALS).slice(0, 2).map(d => d.id);
    if (type === 'getaway') room.foes = ['sirens'];
    else if (duel && i >= show) {
      room.duel = true; room.foes = i === host && !alt ? [homes.shift()] : type !== 'breather' && i > show && rr() < (alt ? .6 : .34) ? cast(i, 'duel', budget * T.duel.crowd, song, rr, alt).slice(0, 1) : [];
      if (i === show) { let sec = 0; for (let k = show; k < n; k++) sec += plan[k].sec * clamp(plan[k].out / avg, .5, 1.4); room.boss = { id: owner, seconds: Math.round(sec * (T.duel.fill[node] ?? .7) * T.duel.act[act - 1] * 10) / 10, encore: !!law.encore }; room.foes = [owner]; }
    }
    else room.foes = cast(i, type, budget, song, rr, alt);
    let load = hz * .8 + (type === 'ambush' ? .8 : 0) + (l.notes === 'sparser' ? .5 : 0) + (l.notes === 'denser' ? .4 : 0); for (const f of room.foes) { const d = foeDef(f); load += d.power * (d.pack || 1) / (1 + d.rest); if (d.kind === 'elite') load += 1; if (HELPERS.has(d.id)) load += .5; } if (room.duel) load += type === 'breather' ? 1 : room.boss ? 9 : 4.6;
    room.danger = type === 'getaway' ? 2 : load < 4.4 ? 1 : load < 7.2 ? 2 : 3;
    // a long song has more rooms, not more treasure: what is really worth having gets rarer with their number
    const k = clamp(8 / n, .22, 1), pay = { vault: { part: 6 * k, relic: k, swag: 3, power: 2 }, breather: { cover: 1 }, shrine: { deal: 1 }, showdown: { swag: 2, power: 1.5, cover: 1.5, cool: 1, part: alt ? 1.5 * k : .5 * k }, getaway: { swag: 1 }, ambush: { part: 5 * k, relic: 1.2 * k, power: 1.6, swag: 1.2 } }[type] || [null, { swag: 4, cover: 2, cool: 1.5, power: 1.5 }, { power: 3, part: 2.6 * k, swag: 3, cover: 1.2, cool: 1 }, { part: 5 * k, relic: .7 * k, power: 2, swag: 2.4, cover: .8 }][room.danger]; room.reward = room.wares ? 'wares' : weighted(rr, Object.keys(pay), k => pay[k]);
    return room;
  };
  const cast = (i, type, budget, song, rr, alt) => {
    const out = [], fit = (d) => (d.id === 'drone' && song.singles < song.count * .6 ? 0 : 1) * (d.id === 'drummer' && !hands.roll ? .3 : 1) * ((d.id === 'tech' || d.id === 'rigger') && song.used < 3 ? 0 : 1) * (used.last.includes(d.id) ? .15 : 1);
    if (type === 'ambush') {
      let ref = homes.length && !alt ? homes.shift() : null; if (!ref) { const e = weighted(rr, allFoes().filter(d => d.kind === 'elite'), d => d.acts[act - 1] * (used.elites.includes(d.id) ? .1 : 1) * (d.hp * (d.pack || 1) > budget * 1.5 ? .3 : 1)); ref = e?.id; if (ref && rr() < law.eliteTraits) ref += '+' + rr.pick(['quick', 'brutal', 'armoured', 'stubborn', 'thirsty', 'shielded']); }
      if (ref) { const d = foeDef(ref); out.push(ref); if (!alt) used.elites.push(d.id); budget -= d.hp * (d.pack || 1); if (d.brings) { out.push(d.brings, d.brings); budget -= 2; } }
    }
    const most = type === 'vault' || type === 'breather' || type === 'shrine' || type === 'duel' ? 1 : act === 1 && i < 3 ? 2 : 3, pool = allFoes().filter(d => d.kind === 'ordinary' && d.acts[act - 1] > 0); let extra = law.extraFoes && (type === 'corridor' || type === 'trap') ? 1 : 0;
    for (let k = 0; k < 4 && out.length < most + extra && (budget > 1.6 || !out.length); k++) {
      const helped = out.some(x => HELPERS.has(foeDef(x).id)), d = weighted(rr, pool, x => (x.hp * (x.pack || 1) > Math.max(2.6, budget * 1.35) || out.includes(x.id) || (HELPERS.has(x.id) && (helped || !out.length || type === 'vault'))) ? 0 : x.acts[act - 1] * fit(x));
      if (!d) { if (!out.length || budget > 1.2) out.push('intern'); budget -= 1.8; continue; } out.push(rr() < law.traits ? `${d.id}+${rr.pick(['armoured', 'quick', 'brutal', 'greedy', 'shielded', 'thirsty', 'stubborn', 'grounded', 'noisy', 'loaded'])}` : d.id); budget -= d.hp * (d.pack || 1);
    }
    if (type === 'breather' && rr() < .35) out.length = 0; if (type !== 'duel' && !alt) used.last = out.map(x => foeDef(x).id); return out;
  };
  const rooms = []; for (let i = 0; i < n; i++) rooms.push(make(i, types[i], types[i] === 'breather' && neighbour(chart, track, difficulty, -1) && rng(`${key}:sp:${i}`)() < .4 ? 'sparser' : 'same', 0));

  // doors
  const ways = ['same', 'same', ...(neighbour(chart, track, difficulty, 1) ? ['denser', 'denser'] : []), ...(neighbour(chart, track, difficulty, -1) ? ['sparser'] : []), ...(track !== 'bass' && chart.tracks.bass?.[difficulty]?.length ? ['bass', 'bass'] : [])]; let dry = 0;
  for (let i = 0; i + 1 < n; i++) {
    const next = rooms[i + 1], s = plan[i], q = plan[i + 1], rd = rng(`${key}:door:${i}`); if (next.boss || i + 1 === host || next.type === 'getaway' || s.sec < 6) continue; if (rd() > T.doors.odds * law.doors + dry * .3) { dry++; continue; }
    const last = grid.beatAt(s.end - T.doors.lead), spot = gemSpot(s.notes, grid, Math.max(s.a + 4, last - 8), Math.floor(last + 1e-6), { hands, nps }); if (spot === null) { dry++; continue; } dry = 0;
    const opts = [next], count = rd() < .42 && hands.lanes >= 3 ? 3 : 2;
    for (let k = 1; k < count; k++) {
      const type = deal(i + 1, opts.map(o => o.type).filter(t => t !== 'corridor' && t !== 'showdown'), rd, true), fits = ways.filter(w => { if (w === 'same') return true; const l = line(i + 1, w), c = cut(l.track, l.difficulty, q.a, q.b).length; return w === 'denser' ? c > q.notes.length * 1.15 : w === 'sparser' ? c >= Math.max(3, q.notes.length * .3) : c >= Math.max(4, q.notes.length * .55); });
      const how = type === 'breather' || type === 'shrine' ? (fits.includes('sparser') && rd() < .5 ? 'sparser' : 'same') : rd.pick(fits.filter(w => !opts.some(o => o.type === type && o.notes === w)).concat(type === next.type ? [] : ['same'])) || 'bass'; if (how === 'bass' && !fits.includes('bass')) continue; opts.push(make(i + 1, type, how, k));
    }
    if (opts.length < 2) continue; const order = rd.shuffle(opts), lanes = doorLanes(opts.length, hands.lanes), t = grid.timeAt(spot);
    s.doors = rooms[i].doors = order.map((to, k) => { const blind = opts.length > 2 && to !== next && rd() < .16; return { k, lane: lanes[k], t, beat: spot, to, sign: blind ? { type: 'unknown', danger: to.danger, reward: 'double', notes: to.notes } : { type: to.type, danger: to.danger, reward: to.reward, notes: to.notes, ...(to.hazard ? { hazard: to.hazard.id } : {}) } }; });
  }
  return { ...head, output: Math.round(avg * 10) / 10, nps: Math.round(nps * 100) / 100, rooms, total: n, showdown: show, duel };
}
export { foeDef };
