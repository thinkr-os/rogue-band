// Shared helpers for the src/dungeon/raid tests: songs of every shape, a driver, and a referee that watches every tick of a raid.
import fs from 'node:fs';
import { GameSession, Rival } from '../src/game/index.js';
import { KIND, NS, DIFFICULTIES } from '../src/core/types.js';
import { rng } from '../src/core/rng.js';
import { Raid, buildDungeon, helpRaidBot, HANDS, handsFor } from '../src/dungeon/raid/index.js';
import { randomChart } from './game-lib.mjs';
import { fakeChart } from './lib/fakeChart.js';

const DIR = new URL('./out/charts/', import.meta.url);
export const realNames = () => { try { return fs.readdirSync(DIR).filter(f => f.endsWith('.json') && !f.startsWith('live_')).map(f => f.slice(0, -5)); } catch { return []; } };
const cache = new Map();
/** A chart made from real music, or null where there are none (they are built from the owner's library and not part of the repo). */
export function real(name) { if (!cache.has(name)) { try { cache.set(name, JSON.parse(fs.readFileSync(new URL(name + '.json', DIR), 'utf8'))); } catch { cache.set(name, null); } } return cache.get(name); }

/** A chart with a different line per difficulty and a bass part, in any tempo, length and metre; sections optional. */
export function song(seed, { bpm = 120, duration = 120, sections = 8, perBar = 4, swing = 0, first = 0, hold = .12 } = {}) {
  const r = rng(`song:${seed}`), b = 60 / bpm, beats = []; for (let t = first * b * .37, i = 0; t <= duration + 3; i++) { beats.push(t); t += b * (1 + (swing ? (r() - .5) * swing : 0)); }
  const kinds = ['intro', 'verse', 'chorus', 'verse', 'build', 'drop', 'breakdown', 'solo', 'chorus', 'outro'], secs = []; for (let i = 0; i < sections; i++) { const kind = kinds[Math.floor(i * kinds.length / sections)]; secs.push({ t: i * duration / sections, end: (i + 1) * duration / sections, name: kind, kind, energy: { intro: .3, verse: .5, chorus: .8, build: .7, drop: 1, breakdown: .25, solo: .9, outro: .35 }[kind] }); }
  const at = (x) => { const i = Math.min(beats.length - 2, Math.floor(x)); return beats[i] + (beats[i + 1] - beats[i]) * (x - i); }, en = (t) => secs[Math.min(sections - 1, Math.floor(t / duration * sections))].energy;
  const make = (step, lanes, chord, hopo, gap, density = 1) => {
    const out = []; let l = r.int(0, lanes - 1); for (let x = 2; at(x) < duration - 1.5 && x < beats.length - 3; x += step) {
      const t = at(x), prev = out[out.length - 1]; if (r() > (.3 + en(t) * .65) * density) continue; if (prev && t - prev.t < gap) continue; if (prev && prev.t + prev.dur > t - .06) prev.dur = Math.max(0, t - .06 - prev.t) > .2 ? t - .06 - prev.t : 0;
      l = Math.max(0, Math.min(lanes - 1, l + r.int(-1, 1))); let m = 1 << l; if (r() < chord) m |= 1 << (l + 1 < lanes ? l + 1 : l - 1); if (r() < .02 && lanes === 5) m = 0; const h = hopo && prev && t - prev.t < .3 && prev.lanes !== m && !(m & prev.lanes) && m && !(m & (m - 1)); out.push({ t, dur: r() < hold ? b * r.int(1, 3) : 0, lanes: m, kind: h ? 1 : 0 });
    } if (step <= .25 && lanes === 5) { const p = out.findIndex(n => n.t > duration * .55); if (p > 0 && out[p + 1] && out[p + 1].t - out[p].t < 1) { const t = out[p].t; const rest = out.filter(n => n.t < t || n.t > t + 1.2); rest.push({ t, dur: 1, lanes: 2, kind: 3 }); rest.sort((x, y) => x.t - y.t); return rest; } } return out;
  };
  const five = (d) => ({ beginner: make(2, 3, 0, false, .6, d), easy: make(1, 3, 0, false, .4, d), medium: make(.5, 4, .1, false, .24, d), hard: make(.5, 5, .2, true, .14, d), expert: make(.25, 5, .22, true, .085, d) });
  const phrases = []; for (let t = 5; t < duration - 6; t += r.range(9, 16)) phrases.push({ t, end: t + 3 });
  return { version: 1, songId: `song${seed}`, source: 'demo', duration, tempo: { bpm, beats, beatsPerBar: perBar, firstDownbeat: first }, sections: secs, cues: secs.filter(s => s.kind === 'drop').map(s => ({ t: s.t, type: 'drop', strength: 1 })), energy: { hop: .5, values: Array.from({ length: Math.ceil(duration / .5) }, (_, i) => en(i * .5)) }, phrases, tracks: { guitar: five(1), bass: five(.7) }, rating: {} };
}
/** The same little zoo of songs for every property test. */
export const ZOO = [
  ['70 BPM', () => song('slow', { bpm: 70, duration: 150 })], ['170 BPM', () => song('fast', { bpm: 170, duration: 150 })], ['skit', () => song('skit', { bpm: 95, duration: 55, sections: 2 })], ['one section', () => song('mono', { bpm: 128, duration: 180, sections: 1 })], ['eight minutes', () => song('long', { bpm: 100, duration: 480, sections: 20 })],
  ['waltz', () => song('waltz', { bpm: 140, duration: 120, perBar: 3 })], ['drifting tempo', () => song('drift', { bpm: 92, duration: 120, swing: .12, first: 2 })], ['twenty seconds', () => song('tiny', { bpm: 120, duration: 20, sections: 1 })], ['fake', () => fakeChart({ seed: 3 })], ['noise', () => randomChart(11, { duration: 90 })], ['noise 2', () => randomChart(12, { duration: 60 })], ['held notes', () => song('held', { bpm: 85, duration: 120, hold: .5 })],
];

export function setup(chart, { difficulty = 'medium', seed = 1, act = 1, heat = 0, node = 'gig', hero = null, skill = .85, choose = 'sensible', run = {}, effects = [], strict = true, foes = null, rules = null, assist = {}, dungeon = null, bot = true, track } = {}) {
  const session = new GameSession({ chart, difficulty, seed, loot: 'off', assist: { noFail: true, ...assist } }); dungeon ||= buildDungeon({ chart, difficulty, seed, act, heat, node, hero, rules, ...(track ? { track } : {}) }); if (foes) for (const r of dungeon.rooms) { if (r.type !== 'getaway') { r.foes = [...foes]; r.type = 'corridor'; r.boss = r.hazard = r.wares = r.deal = r.lock = r.doors = undefined; } }
  const raid = new Raid({ session, dungeon, run, effects, strict }), rival = bot ? helpRaidBot(new Rival({ session, skill, seed }), raid, { choose, seed }) : null, events = []; raid.on('*', e => events.push(e)); return { chart, session, dungeon, raid, rival, events, skill };
}
/** Drive a raid to its end (or to `until`). hz may be a function of time for uneven frames. */
export function drive(g, { hz = 60, until = Infinity, stopWhenOver = true, each = null } = {}) {
  const { session, raid, rival, chart } = g, end = Math.min(until, chart.duration + 3); let T = g.T ?? -2; for (; T < end; T += 1 / (typeof hz === 'function' ? hz(T) : hz)) { rival?.update(T); session.update(T); raid.update(T); each?.(T); if (raid.busted && stopWhenOver) break; }
  g.T = T; if (until === Infinity) { if (!raid.busted) session.finish(); g.res = raid.finish(); g.ref?.check(); } return g;
}
export const playRaid = (chart, o = {}) => drive(setup(chart, o), o);
/** Everything that happened, in a form two runs can be compared by. */
export const transcript = (events) => events.map(e => JSON.stringify(e, (k, v) => k === 'note' ? v && [v.t, v.mask] : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v instanceof Object && v.notes && v.done ? 'choice' : v));

const sig = (n) => `${n.t.toFixed(4)}:${n.mask}:${n.kind0}:${n.gem ? 1 : 0}`;   // kind0: the game's own Tap power turns everything into taps for a while
/** Cover that is lost without a claw, by a rule the player has read on the door or on the foe. */
export const RULES = new Set(['tripwire', 'glass', 'fine']);
/**
 * Watches a raid tick by tick, before it starts: call before drive(). What it collects:
 *   late      notes that appeared, moved or vanished less than `near` seconds ahead
 *   unfair    Cover lost without a claw that had been on the highway for `near` seconds, or a stated rule
 *   clumsy    notes the dungeon wrote that hands cannot play
 *   empty     longest stretch of a fighting room with nobody to fight, in turns
 */
export function referee(g, { near = 1.2 } = {}) {
  const { session, raid } = g, seen = new Map(), out = { late: [], unfair: [], clumsy: [], empty: 0, claws: 0, rules: 0 }, original = new Set(session.notes), step = session.step; let ring = new Map(), void0 = null, bomb = -9;
  session.on('sabotage', e => { if (e.id === 'whammyBomb') bomb = e.t; });
  session.step = (t) => {
    step.call(session, t); if (session.over || raid.over) { return; }
    const { notes } = session, lim = t + near, now = new Map(); for (let i = Math.max(0, session.front - 6); i < notes.length && notes[i].t <= t + 14; i++) {
      const n = notes[i]; if (n.tag?.act && !seen.has(n.tag)) { seen.set(n.tag, t); out.claws++; } if (n.tag?.gem && !seen.has(n.tag)) seen.set(n.tag, t); if (n.t >= t && n.t < lim && !n.leader) { now.set(sig(n), n); }
    }
    if (t > -1) { for (const [k, n] of now) if (!ring.has(k) && n.t < lim - .02) out.late.push(`${t.toFixed(2)} new ${k}`); for (const [k, n] of ring) if (n.t > t + .02 && !now.has(k) && n.state === NS.PENDING && !n.leader) out.late.push(`${t.toFixed(2)} gone ${k}`); }
    ring = now; const room = raid.room, fight = room && raid.began && !['breather', 'shrine', 'getaway'].includes(room.type) && raid.grid.timeAt(room.endBeat) - t > 5; if (fight && !raid.foes.some(f => !f.untouchable)) { void0 ??= t; out.empty = Math.max(out.empty, (t - void0) / raid.grid.unitSec); } else void0 = null;
  };
  const struck = new Set(); session.on('hit', e => { if (e.note.t - e.t > .3) struck.add(e.note); });   // Lightning and its kin take notes off the board long before their time
  raid.on('coverLost', e => { if (e.price) return; const w = [...g.events].reverse().find(x => x.type === 'threatLanded' && x.t === e.t); if (RULES.has(w?.why)) { out.rules++; return; } const tag = w?.note?.tag, at = tag && seen.get(tag); if (w?.why === 'bomb') { if (bomb < 0 || e.t - bomb < 2.5) out.unfair.push(`bomb after ${e.t - bomb}`); return; } if (at === undefined || w.note.t - at < near - 1e-6) out.unfair.push(`${e.t.toFixed(2)} ${e.by} ${e.amount} seen ${at === undefined ? 'never' : (w.note.t - at).toFixed(2)}`); });
  // once the song is over: every note that is not from the chart, against the one before it
  const hands = g.hands = handsFor(g.chart, raid.track, raid.difficulty), lines = Object.values(g.chart.tracks).flatMap(t => Object.values(t)).map(l => new Set(l.map(n => n.t))), own = new Set((g.chart.tracks[raid.track]?.[raid.difficulty] || []).map(n => n.t));
  const written = (a, b) => !lines.some(l => l.has(a.t) && l.has(b.t)), borrowed = Math.max(.084, hands.gap * .55) - .001; out.foreign = 0;
  out.check = () => {
    let p = null, last = null; for (const n of session.notes) {
      if (n.leader || n.passed) continue; const from = last; last = n; if (struck.has(n)) continue; const q = p; p = n; if (n.gem) continue; const gap = n.t - (q?.t ?? -9), bad = (why) => out.clumsy.push(`${n.t.toFixed(2)} ${why} ${n.mask}/${q?.mask} gap ${gap.toFixed(3)} kind ${n.kind0} ${n.tag?.act?.move || ''}`);
      if (n.mask >= 1 << hands.lanes) bad('fret out of reach'); if (original.has(n)) { if (!q || original.has(q)) continue; } else out.foreign++; if (!q) continue;
      if (q.gem) { if (gap < Math.max(raid.grid.beatSec, .45) - .03) bad('too close to a door'); } else if (!(own.has(n.t) && own.has(q.t)) && gap < (written(q, n) ? hands.gap - .005 : borrowed)) bad('too fast');
      if ((n.kind0 === KIND.HOPO || n.kind0 === KIND.TAP) && from && (n.mask === from.mask || from.gem || from.kind === KIND.ROLL) && !(original.has(n) && original.has(from))) bad('impossible hammer-on'); if (q.kind === KIND.ROLL && q.holdEnd > n.t + .001) bad('inside a roll');
    } return out;
  };
  g.ref = out; return g;
}
export { DIFFICULTIES, HANDS, NS, KIND };
