// Shared by the modes*.test.mjs files: made-up libraries and made-up players, so whole careers run in seconds.
import { rng, hash } from '../src/core/rng.js';
import { DIFFICULTIES } from '../src/core/types.js';
import { Profile } from '../src/modes/profile.js';
import { SaveStore, memoryStorage } from '../src/modes/storage.js';
import { Career } from '../src/modes/career/career.js';
import { Heist } from '../src/modes/heist/heist.js';
import { Practice } from '../src/modes/practice.js';
import { extras } from '../src/modes/extras.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const OFFSET = { beginner: -2.6, easy: -1.5, medium: 0, hard: 1.9, expert: 3.4 };
/** A library shaped like the real one: mostly 65..160 bpm rap and trap, a few skits, copies, hour-long mixes and files without tags. */
export function makeLibrary(n, { seed = 1, analyzed = 0, plain = false } = {}) {
  const r = rng(seed), songs = [], artists = Array.from({ length: Math.max(3, Math.round(n / 9)) }, (_, i) => `Artist ${i + 1}`);
  for (let i = 0; i < n; i++) {
    const odd = plain ? 1 : r(), long = odd < .012, skit = odd >= .012 && odd < .045, bare = odd >= .045 && odd < .09, dur = long ? r.range(1800, 5200) : skit ? r.range(18, 70) : r.range(135, 290), bpm = Math.round(r.pick([r.range(66, 92), r.range(92, 118), r.range(118, 150), r.range(150, 176)]));
    songs.push({ id: `song${seed}-${i}`, title: bare ? '' : skit ? `Talking (Skit) ${i}` : `Track ${i}`, artist: bare ? '' : r.pick(artists), album: '', duration: 0, size: Math.round(dur * 32000), kind: 'file', addedAt: 0, analyzed: false, truth: { dur, bpm, hard: r.range(-1, 1) + (bpm - 115) / 70 + (skit ? -.5 : 0) } });
  }
  if (!plain && n > 40) songs.push({ ...structuredClone(songs[3]), id: songs[3].id + 'copy' });
  const lib = {
    songs, listeners: [], on(t, f) { this.listeners.push(f); }, count: 0,
    /** What opening a song for the first time does: length, tempo and the real rating become known. */
    analyze(id) { const m = songs.find(s => s.id === id); if (!m || m.analyzed) return; this.count++; m.analyzed = true; m.duration = m.truth.dur; m.bpm = m.truth.bpm; m.rating = Object.fromEntries(DIFFICULTIES.map(d => [d, +clamp(4 + OFFSET[d] + m.truth.hard, .4, 10).toFixed(2)])); for (const f of this.listeners) f(); },
  };
  for (let i = 0; i < songs.length * analyzed; i++) lib.analyze(songs[i].id); lib.count = 0; return lib;
}

/** Hit rate of a skill 0..1 on an average song: the curve measured with src/game's own Rival. */
const CURVE = [[0, 40], [.1, 45], [.2, 60], [.3, 70], [.4, 77], [.5, 83], [.6, 88], [.7, 92], [.8, 95.5], [.9, 98], [1, 99.6]];
const hitRate = (s) => { const x = clamp(s); for (let i = 1; i < CURVE.length; i++) if (x <= CURVE[i][0]) { const [a, p] = CURVE[i - 1], [b, q] = CURVE[i]; return p + (q - p) * (x - a) / (b - a); } return 99.6; };
/** How far a level of play carries on each difficulty. */
const DIFF = { beginner: -.34, easy: -.17, medium: 0, hard: .16, expert: .3 };
/**
 * What GameSession.finish() would have said. `skill` is measured on medium. Perks count only where they keep somebody alive:
 * `tuning` (forgiven misses, softer meter) lowers the odds of failing.
 */
export function perform(lib, request, skill, r) {
  for (const c of request.clips || []) lib.analyze(c.songId); lib.analyze(request.songId); const song = lib.songs.find(s => s.id === request.songId), m = request.clips ? { ...song, truth: { ...song.truth, dur: Math.min(song.truth.dur, request.clips.reduce((n, c) => n + c.seconds, 0)) } } : song, d = request.difficulty, t = request.tuning || {}, sting = (request.modifiers || []).length * .035, dens = { beginner: .65, easy: 1.15, medium: 1.96, hard: 3.05, expert: 4 }[d]; // notes per second of 14 analysed songs
  const eff = clamp(skill - DIFF[d] - m.truth.hard * .06 - sting + r.range(-.06, .06), .02, 1), total = Math.max(12, Math.round(Math.min(m.truth.dur, 900) * dens)), percent = clamp(hitRate(eff) / 100 + r.range(-.015, .015)), missed = percent > .995 && r() < (eff - .8) * 3 ? 0 : Math.max(1, Math.round(total * (1 - percent))), hits = total - missed;
  const soft = (t.rockLoss ?? 1) * (1 - Math.min(.4, (t.shields || 0) * .03)), failed = !(request.mode === 'battle') && r() < clamp((.66 - percent) * 6 * soft + .02 * soft, 0, .95), end = failed ? r.range(.2, .9) : 1, p = hits / total * 100, stars = failed ? 0 : p >= 99.9 ? 5 + (r() < .4 ? 1 : 0) : p > 95 ? 5 : p > 88 ? 4 : p > 76 ? 3 : p > 62 ? 2 : 1;
  const V = Math.round(end * Math.min(9, m.truth.dur / 35) * percent), out = { songId: request.songId, track: 'guitar', difficulty: d, completed: !failed, failed, failedAt: failed ? m.truth.dur * end : -1, assisted: false, score: Math.round(total * end * 74 * Math.exp(3.5 * (percent - .79) + 19 * Math.max(0, percent - .79) ** 2) * (t.scoreMult || 1)), stars, percent: p, total, hits: Math.round(hits * end), misses: Math.round(missed * end), perfects: Math.round(hits * end * clamp(.3 + eff * .55)), overstrums: Math.round(r.range(0, 14) * (1 - percent)), bestStreak: missed ? Math.round(Math.min(hits, total / (missed + 1) * 3.2)) : total, fc: !failed && missed === 0,
    starUses: V, powersFired: r.int(0, 5), lootBanked: r.int(0, 6), rollsHit: r.int(0, 6), drops: r.int(0, 3), phrasesHit: Math.round(8 * percent), phrasesTotal: 8, whammySeconds: 20 * percent, lowRock: failed ? 0 : clamp(percent - .55 + r.range(-.1, .1), .02, .7), endRock: failed ? 0 : .7, duration: m.truth.dur, modifiers: request.modifiers || [], sections: [], missTimes: Array.from({ length: Math.min(missed, 60) }, () => r.range(2, m.truth.dur * end)) };
  return out;
}
/** Odds of beating a Hero, fitted to a sweep of real src/game Battles between two of its own Rivals: logit = 17 * (player - hero + bias). */
const BIAS = { wade: .23, grace: .01, chip: 0, dex: -.01, skip: .07, constance: .005, max: .02, mascot: .056, caretaker: .048, djwholesome: .011, algorithm: .064, tributeking: .041, nan: -.034, sponsor: .092, curator: .017, mayor: -.082, usher: .187, lollipop: .117, constable: .169, hortense: .134, yeoman: .104, biscuit: .144 };
export const winOdds = (skill, d, rival) => 1 / (1 + Math.exp(-(clamp(skill - DIFF[d], .02, .97) - rival.skill + BIAS[rival.id]) * 17));

/** Player, clock, save and modes in one object. `days` moves the clock on after every song. */
export function newGame({ lib, skill = .55, seed = 1, songsPerDay = 8, storage = memoryStorage(), learn = 0, clock = { t: new Date(2026, 11, 24, 18).getTime() }, r = rng(hash('player' + seed)) }) {
  const fresh = !storage.size, store = new SaveStore({ local: storage, backup: null }), profile = new Profile({ store, now: () => clock.t }); if (fresh) { profile.v.career.seed = hash('career' + seed); profile.v.id = 'gv-test-' + seed; }
  const g = {
    lib, clock, store, storage, profile, skill, r, played: 0, log: [],
    career: new Career({ profile, library: lib }), heist: new Heist({ profile, library: lib }), practice: new Practice({ profile, library: lib }), x: extras({ profile, library: lib }),
    /** Play one request to the end and hand the result in, like the app does. */
    play(request, { result } = {}) {
      const raw = { ...perform(lib, request, g.skill, g.r), ...result }, d = request.difficulty, winner = request.mode === 'battle' ? { mode: 'battle', winner: g.r() < winOdds(g.skill, d, request.rival) ? 0 : 1 } : null, meta = lib.songs.find(s => s.id === request.songId);
      const out = profile.recordResult({ request, meta, chart: { duration: meta.duration, phrases: [] }, results: [raw], failed: raw.failed, winner }); g.played++; g.skill = Math.min(.95, g.skill + learn); clock.t += Math.max(120, Math.min(900, raw.duration)) * 1000 + 45000; if (g.played % songsPerDay === 0) clock.t += 86400000 - songsPerDay * 260000; g.log.push({ raw, out, winner }); return out;
    },
  }; return g;
}
/** Plain JSON, no undefined, no NaN, no half-finished sentences: what every view must be. */
export function checkView(v, path = 'view') {
  if (v === undefined) return; if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`${path} is ${v}`); return; }
  if (typeof v === 'string') { if (/undefined|NaN|\[object|null\b/.test(v)) throw new Error(`${path}: "${v}"`); return; } if (typeof v === 'function') throw new Error(`${path} is a function`);
  if (v && typeof v === 'object') for (const k of Object.keys(v)) checkView(v[k], `${path}.${k}`);
}
