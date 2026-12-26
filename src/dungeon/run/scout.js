import { ROOM_TYPES, REWARDS, LINES } from '../raid/rooms.js';
import { foeDef } from '../raid/foes.js';
import { dungeonOf } from './cast.js';
import { buildFrom, laneUsage, songFit } from './gear.js';
/**
 * SCOUTING: what the player sees of a song before betting the run on it. Built from the real chart with the very spec the raid will use, so every
 * room, foe and door in the report is what waits inside. Pure and synchronous; reading charts from the library is the run's job.
 */
const DANGER = ['', 'Quiet', 'Lively', 'Bad idea'], WAVE = 60, r3 = (x) => Math.round(x * 1000) / 1000;
const people = (refs) => { const m = new Map(); for (const ref of refs) { const d = foeDef(ref); if (!d || d.untouchable) continue; const k = `${d.id}${d.title || ''}`, o = m.get(k); if (o) o.n += d.pack || 1; else m.set(k, { id: d.id, name: d.name, n: d.pack || 1, elite: d.kind === 'elite', boss: d.kind === 'hero' || d.kind === 'headliner', traits: (d.traits || []).map(t => t.name), text: d.text, counter: d.counter || '' }); } return [...m.values()]; };
function roomView(room, t0, span) {
  return { type: room.type, name: ROOM_TYPES[room.type].name, text: ROOM_TYPES[room.type].text, at: r3((room.t - t0) / span), size: r3((room.end - room.t) / span), danger: room.danger, reward: REWARDS[room.reward]?.name || null, hazard: room.hazard ? { id: room.hazard.id, name: room.hazard.name, text: room.hazard.text } : null, foes: people(room.foes), notes: room.notes, line: LINES[room.notes] || null, wares: !!room.wares, section: room.section, duel: !!room.duel };
}
/** Loudness of the song in WAVE steps, 0..1, for drawing the rooms along it. */
export function waveOf(chart, n = WAVE) {
  const v = chart?.energy?.values, dur = chart?.duration || 1; if (v?.length) { const out = []; for (let i = 0; i < n; i++) { const a = Math.floor(i * v.length / n), b = Math.max(a + 1, Math.floor((i + 1) * v.length / n)); let s = 0; for (let k = a; k < b; k++) s += v[k] || 0; out.push(r3(Math.max(0, Math.min(1, s / (b - a))))); } return out; }
  return Array.from({ length: n }, (_, i) => { const t = (i + .5) / n * dur; let e = .5; for (const s of chart?.sections || []) if (s.t <= t) e = s.energy ?? .5; return r3(e); });
}
/**
 * @param {object} chart  @param {object} spec  PlayRequest.raid  @param {object[]} items  what is on the guitar
 * @returns {object} plain JSON for the scouting screen; `ok: false` when there is nothing to play
 */
export function scout(chart, spec, items) {
  // a clip is its own little song here: same cut, same rooms, same people as in the game
  const d = dungeonOf(chart, spec); if (!d.rooms.length) return { ok: false, text: 'There is nothing in there. Not even a chorus.' };
  const usage = laneUsage(chart, { difficulty: d.difficulty, track: d.track }), t0 = d.rooms[0].t, end = d.rooms[d.rooms.length - 1].end, span = Math.max(1, end - t0), rooms = d.rooms.map((r, i) => ({ ...roomView(r, t0, span), doors: r.doors ? r.doors.map(o => ({ type: o.sign.type, name: ROOM_TYPES[o.sign.type]?.name || '???', danger: o.sign.danger, reward: REWARDS[o.sign.reward]?.name || '???', notes: o.sign.notes, line: LINES[o.sign.notes] || '', hazard: o.to.hazard && o.sign.type !== 'unknown' ? o.to.hazard.name : null })) : null, last: i === d.rooms.length - 1 }));
  const all = d.rooms.flatMap(r => r.foes), count = (t) => d.rooms.filter(r => r.type === t).length, show = d.rooms.find(r => r.boss), boss = show ? foeDef(spec.hero || show.boss.id) : null, mean = d.rooms.reduce((s, r) => s + r.danger * (r.end - r.t), 0) / span, danger = mean < 1.55 ? 1 : mean < 2.2 ? 2 : 3;
  return { ok: true, difficulty: d.difficulty, seconds: Math.round(span), rooms, wave: waveOf(chart), foes: people(all).sort((a, b) => b.boss - a.boss || b.elite - a.elite), counts: { rooms: d.rooms.length, doors: d.rooms.filter(r => r.doors).length, vaults: count('vault'), ambushes: count('ambush'), traps: count('trap'), breathers: count('breather'), shrines: count('shrine') },
    showdown: boss ? { id: boss.id, name: boss.name, title: boss.title || '', traits: (boss.traits || []).map(t => t.name), text: boss.text, counter: boss.counter, hint: boss.hint || '', weak: boss.weak || [], at: r3((show.t - t0) / span), phases: (boss.phases?.length || 1) + (show.boss.encore ? 1 : 0) } : null,
    danger, dangerText: DANGER[danger], usage: { lanes: usage.lanes.map(r3), used: usage.used, text: usage.text, advice: usage.advice, held: r3(usage.held), density: usage.density, chords: r3(usage.chords), notes: usage.notes }, fit: songFit(buildFrom(items, { difficulty: d.difficulty }), usage) };
}
/** Only what a song asks of the guitar, for the bench and the reward screen. */
export const usageOf = (chart, difficulty) => laneUsage(chart, { difficulty });
