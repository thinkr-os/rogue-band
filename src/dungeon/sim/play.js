import { rng } from '../../core/rng.js';
import { GameSession } from '../../game/session.js';
import { attach } from '../../modes/attach.js';
import { Profile } from '../../modes/profile.js';
import { CLASSES, CLASS, buildFrom, makeRune, reactionsOf } from '../armoury/index.js';
import { Run } from '../run/run.js';
import { cutChart } from '../run/stops.js';
import { riffGoal } from '../../game/clip.js';
import { launch } from '../run/launch.js';
import { receive } from '../run/gear.js';
import { CRATES } from '../run/unlocks.js';
import { TUNE } from '../raid/tuning.js';
import { Human } from './human.js';
import { BRAINS } from './brains.js';
import { slipsFor, handsFor } from './skill.js';

/** Storage that forgets. Nothing in a simulation is worth keeping. */
const nowhere = () => ({ key: 'sim', rev: 0, failed: false, read: () => ({ data: null, rev: 0, at: 0, damaged: false }), peekRev: () => 0, write() { this.rev++; return true; }, readBackup: async () => null, stash() { }, readStash: async () => null, clear() { }, pending: Promise.resolve(false) });
/** Seconds a person spends on everything that is not the song. */
/** What the app does before a song begins: cut the clips, and find out what the riff score is. Songs here have no frets setting. */
export function prepareSong(library, request) {
  const whole = (request.clips || [request]).map(c => library.chart(c.songId)), chart = cutChart(whole, request.clips, { seed: request.seed, difficulty: request.difficulty }); if (request.goal?.percent) request.goal = { ...request.goal, ...riffGoal({ chart, difficulty: request.difficulty, percent: request.goal.percent, seed: request.seed, modifiers: request.modifiers }) }; return chart;
}
export const PAUSE = { song: 24, offer: 14, reward: 10, shop: 28, rest: 9, event: 14, map: 5, plan: 15 };
/** Frames per second of the simulation. Everything that matters happens on the session's own 200 Hz grid; this only decides how often we look. */
const HZ = 12;

/** Plays one PlayRequest with real everything: chart, GameSession, Raid and a person. */
export function playSong({ run, request, chart, slips, hands, brain, seed = request.seed, strict = true, hz = HZ, each = null, onRaid = null }) {
  if ((request.raid?.node === 'boss' || request.raid?.node === 'elite') && !request.raid.hero) throw new Error(`nobody owns the song at a ${request.raid.node} stop`); const session = new GameSession({ chart, difficulty: request.difficulty, modifiers: request.modifiers, loadout: request.loadout, seed: request.seed, tuning: request.tuning, perks: request.perks, mode: 'heist', assist: request.assist }); attach(session, request); let failed = false; session.on('fail', () => { failed = true; });
  const raid = launch({ run, request, session, chart, strict }), who = new Human({ session, raid, slips, hands, brain, seed, show: brain.show?.(raid.build) }); watch(raid); onRaid?.(raid, who); for (let t = -2, k = 0; t < chart.duration + 3 && !failed; t = -2 + ++k / hz) { who.update(t); session.update(t); raid.update(t); each?.(raid, t); }
  return { session, raid, failed, result: session.finish() };
}
/** The same person with the same song and nobody in the way. Returns the percentage. */
export function playPlain({ chart, difficulty, slips, hands, seed = 1, hz = HZ }) {
  const session = new GameSession({ chart, difficulty, seed, loot: 'off', assist: { noFail: true } }), who = new Human({ session, slips, hands, seed }); for (let t = -2; t < chart.duration + 3; t += 1 / hz) { who.update(t); session.update(t); } return session.finish().percent;
}

/**
 * One whole run through the public API of Run. Throws on every dead end, so a simulation is also a test.
 * @param {{ library:object, accuracy?:number, policy?:'random'|'sensible'|'strong', heat?:number, length?:'full'|'quick', difficulty?:string, classId?:string, variant?:string, seed?:string|number, grant?:object[], sockets?:string[], known?:boolean }} o
 *   accuracy: what this person hits in ordinary songs, .85 to .99. grant: items on top of the starting kit, sockets: runes that sit on red, yellow and blue from the start; both for measuring what they are worth. crates: true opens every crate of relics and parts, false none, null each with even odds. plan: the first decision, whatever was dealt. known: false starts with an empty history
 * @returns {object} plain JSON, see `log` below
 */
export function playRun({ library, accuracy = .92, policy = 'sensible', heat = 0, length = 'full', difficulty = 'medium', classId, variant, seed = 1, grant = null, sockets = null, crates = null, plan = null, known = true, strict = true, onSong = null }) {
  const r = rng(`run:${seed}`), brain = BRAINS[policy], clock = { t: 1.8e12 }, profile = new Profile({ store: nowhere(), now: () => clock.t }), run = new Run({ profile, library, open: nowhere, tab: 'sim' }), slips = slipsFor(accuracy, difficulty), hands = handsFor(accuracy);
  if (known) for (let i = 0; i < 12; i++) profile.v.history.push({ songId: library.songs[i % library.songs.length].id, title: '', artist: '', difficulty, mode: 'quickplay', score: 1, stars: 4, percent: Math.min(100, accuracy * 100 + r.range(-2, 2)), fc: false, failed: false, at: clock.t - i * 1e6, cash: 0 });
  const v0 = run.v; v0.heat = 20; classId ??= r.pick(CLASSES).id; variant ??= r.pick(CLASS[classId].variants).id; for (const c of CRATES) if (crates === true || (crates === null && r() < .5)) v0.open.push(c.id); for (const c of CLASSES) { v0.open.push(`class:${c.id}`); for (const x of c.variants) v0.open.push(`variant:${c.id}:${x.id}`); }
  let v = run.start({ classId, variant, heat, length, difficulty, seed: `sim${seed}` }), steps = 0, shops = 0, music = 0, pause = 0; if (grant) for (const it of grant) receive(run.run, structuredClone(it));
  if (sockets) sockets.forEach((id, i) => { const l = i + 1, R = run.run, old = R.items.find(x => x.kind === 'rune' && x.lane === l); if (old) R.items.splice(R.items.indexOf(old), 1); R.items.push({ ...makeRune(id, 'uncommon', l), uid: `i${++R.seq}` }); });
  const log = { seed, accuracy, policy, heat, length, difficulty, classId, variant, won: false, act: 1, songs: 0, music: 0, minutes: 0, played: [], kits: {}, reactions: {}, foes: {}, doors: {}, rooms: {}, chances: 0, relics: [], items: 0, perks: 0, swag: 0, death: null };
  const kit = () => { const R = run.run; if (log.kits[R.act]) return; const b = buildFrom(R.items, { difficulty }); log.kits[R.act] = { relics: b.relics.slice(), reactions: [...new Set(reactionsOf(b).map(x => x.id))], runes: b.runes.filter(Boolean), parts: Object.values(b.parts).filter(Boolean).map(p => p.id), items: R.items.length, perks: R.perks.reduce((n, p) => n + p.n, 0), cover: R.cover, swag: R.swag }; };
  while (v.phase !== 'over') {
    kit();
    if (++steps > 700) throw new Error(`run ${seed} never ends: ${v.phase}`); if (v.canArrange && v.phase !== 'plan') for (let i = 0; i < 6; i++) { const m = brain.tinker(v, r, run.run); if (!m) break; v = run.arrange(...m); }
    switch (v.phase) {
      case 'plan': pause += PAUSE.plan; if (plan) run.run.node.plans[0] = plan; v = run.choosePlan(plan ? 0 : brain.plan(v, r)); break;
      case 'map': pause += PAUSE.map; v = run.choose(brain.node(v, r)); shops = 0; break;
      case 'offer': {
        for (const o of run.run.node.offers) for (const id of [o.songId, ...(o.more || [])]) if (o.scouted && !run.charts.has(id)) run.charts.set(id, library.chart(id)); v = run.view(); const d = brain.offer(v, r); if (d.reroll) { v = run.rerollSongs(); break; }
        const request = run.request(d.index, { sign: !!d.sign }), chart = prepareSong(library, request), before = v.cover, x = playSong({ run, request, chart, slips, hands, brain, strict }); music += x.failed ? x.raid.t : chart.duration; pause += PAUSE.song + PAUSE.offer;
        profile.recordResult({ request, meta: library.songs.find(s => s.id === request.songId), chart, results: [x.result], failed: x.failed, winner: null }); x.points = Math.round(x.result.score); clock.t += (chart.duration + 60) * 1000; note(log, request, x, before); onSong?.(x, request, run); v = run.view(); break;
      }
      case 'reward': { pause += PAUSE.reward; const c = brain.card(v, r); v = c === 'reroll' ? run.rerollPerks() : run.take(c); break; }
      case 'shop': { const [what, id] = shops++ > 8 ? ['leave'] : brain.shop(v, r); if (what === 'leave') pause += PAUSE.shop; v = what === 'buy' ? run.buy(id) : what === 'fuse' ? run.fuse(id) : run.leave(); break; }
      case 'rest': pause += PAUSE.rest; v = run.rest(...brain.rest(v, r)); break;
      case 'event': pause += PAUSE.event; v = run.decide(brain.event(v, r)); break;
      case 'result': v = run.next(); break;
      case 'encore': v = run.bank(); break;
      default: throw new Error(`unknown phase ${v.phase}`);
    }
  }
  const R = run.run; Object.assign(log, { won: !!v.over.won, outstayed: !!v.over.outstayed, act: R.act, songs: log.played.length, music: music / 60, minutes: (music + pause) / 60, relics: R.items.filter(i => i.kind === 'relic').map(i => i.id), runes: R.items.filter(i => i.kind === 'rune' && i.lane !== null).map(i => i.id), parts: R.items.filter(i => i.kind === 'part' && i.on !== false).map(i => i.id), items: R.items.length, perks: R.perks.map(p => p.id), swag: R.swag, earned: R.tally.earned, cause: v.over.cause || null }); return log;
}
const add = (o, k, x) => { const e = o[k] ||= {}; for (const i in x) e[i] = (e[i] || 0) + x[i]; };
/** Everything worth counting about one song. */
function note(log, request, { raid, session, failed, result }, before) {
  const spec = request.raid, res = raid.finish(), hits = res.damageTaken, lost = hits.filter(h => !h.price).reduce((s, h) => s + h.amount, 0); log.played.push({ act: spec.act, node: spec.node, hero: spec.hero?.split('+')[0] || null, percent: Math.round(result.percent * 10) / 10, before, after: res.coverLeft, lost: Math.round(lost), sec: Math.round(session.chart.duration), failed, down: res.boss ? res.boss.down : null, rounds: res.boss?.rounds || null, goal: request.goal ? { percent: request.goal.percent, points: request.goal.points, score: Math.round(result.score) } : null, alarm: res.alarm, kills: res.kills.length, dps: res.ghost.dps, terms: spec.terms.length });
  for (const id in raid.sim.reactions) log.reactions[id] = (log.reactions[id] || 0) + raid.sim.reactions[id];
  const S = raid.sim; log.chances += (S.chance !== null); { for (const id in S.met) add(log.foes, id, { met: S.met[id], lost: 0 }); for (const h of hits) if (!h.price && h.id) add(log.foes, h.id, { met: 0, lost: h.amount }); for (const d of S.doors) add(log.doors, d.type, { n: 1, lost: d.lost, died: d.died, clean: d.clean }); for (const d of S.rooms) add(log.rooms, d.type, { n: 1, lost: d.lost, died: d.died, clean: d.clean, swept: d.swept }); }
  if (failed) { const last = hits.filter(h => !h.price), end = last[last.length - 1] || { t: raid.t, id: '?', by: '?' }, first = savedBy(S.tape, before, spec.coverMax), by = {}; for (const h of last) by[h.id] = (by[h.id] || 0) + h.amount; add(log.foes, end.id, { met: 0, lost: 0, killed: 1 }); log.death = { act: log.act = spec.act, node: spec.node, id: end.id, by: end.by, room: raid.room?.type, before, hits: last.length, window: first === null ? null : Math.round((raid.t - first) * 10) / 10, warned: S.chance === null ? null : Math.round((raid.t - S.chance) * 10) / 10, followers: S.followers / Math.max(1, S.taken), last8: Math.round(last.filter(h => h.t > end.t - 8).reduce((s, h) => s + h.amount, 0) * 10) / 10, alarm: res.alarm, worst: Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0] || end.id }; }
}
/** The first attack in the song that, parried, would have left somebody standing at the moment they went down. Everything else stays as it was. */
function savedBy(tape, before, max) {
  const lives = (skip) => { let c = before, spare = TUNE.last.seconds > 0, mercy = -9; for (const x of tape) { if (x === skip) continue; if (x.heal) { c = Math.min(max, c + x.heal); continue; } if (x.t < mercy) continue; if (x.n < c) c -= x.n; else if (spare) { spare = false; c = Math.min(c, TUNE.last.cover); mercy = x.t + TUNE.last.seconds; } else return false; } return true; };
  return tape.find(x => x.n && lives(x))?.t ?? null;
}
/** Listens to a raid for the tables of the report. */
export function watch(raid) {
  const S = raid.sim = { reactions: {}, met: {}, doors: [], rooms: [], tape: [], chance: null, followers: 0, taken: 0 }; let room = null, chosen = false; const close = (died) => { if (!room) return; const c = raid.state.cover, x = { type: room.type, lost: Math.max(0, room.taken), died: died ? 1 : 0, clean: room.clean ? 1 : 0, swept: room.swept ? 1 : 0 }; S.rooms.push(x); if (room.chosen) S.doors.push(x); room = null; return c; };
  raid.on('reaction', e => { if (e.id) S.reactions[e.id] = (S.reactions[e.id] || 0) + 1; }); raid.on('foeSpawn', e => { const id = e.id; S.met[id] = (S.met[id] || 0) + 1; }); raid.on('doorChosen', e => { chosen = e.chosen; });
  raid.on('roomEnter', e => { close(false); room = { type: e.room, taken: 0, chosen, clean: false }; chosen = false; }); raid.on('roomClear', e => { if (room) { room.clean = e.clean; room.swept = e.cleared; } }); raid.on('coverLost', e => { if (room && !e.price) room.taken += e.amount; }); raid.on('threatLanded', e => { const n = e.dmg - (e.guarded || 0); if (!(n > 0)) return; S.tape.push({ t: e.t, n }); S.taken += n; if (raid.foes.find(f => f.uid === e.uid)?.followed) S.followers += n; }); raid.on('heal', e => { if (e.amount > 0) S.tape.push({ t: e.t, heal: e.amount }); }); raid.on('lastChance', e => { S.chance = e.t; }); raid.on('busted', () => close(true)); raid.on('cleared', () => close(false)); return S;
}
