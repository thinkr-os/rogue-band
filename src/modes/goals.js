import { rng, hash } from '../core/rng.js';
import { MODIFIERS } from '../game/modifiers.js';
import { num, plural } from './text.js';

/**
 * Objectives judged from one finished song. A goal is plain data { type, n }, so it can sit in a save.
 * `n` scales with difficulty; a full combo always satisfies a streak goal, however few notes the song has.
 */
const T = {
  stars:    { text: n => `Finish with ${plural(n, 'star')}`, ok: (r, n) => r.stars >= n, value: n => n * 14 },
  percent:  { text: n => `Hit ${n}% of the notes`, ok: (r, n) => r.percent >= n, value: n => Math.max(20, (n - 60) * 2.6) },
  streak:   { text: n => `Keep a streak of ${n}`, ok: (r, n) => r.bestStreak >= Math.min(n, r.total), value: n => 40 + n * .25 },
  villainy: { text: n => n === 1 ? 'Deploy Villainy' : `Deploy Villainy ${n} times`, ok: (r, n) => r.villainy >= n, value: n => 20 + n * 18 },
  powers:   { text: n => n === 1 ? 'Fire a power' : `Fire ${n} powers`, ok: (r, n) => r.powers >= n, value: n => 20 + n * 14 },
  perfects: { text: n => `Make ${n}% of your hits Perfect`, ok: (r, n) => r.hits > 0 && r.perfects / r.hits * 100 >= n, value: n => 30 + Math.max(0, n - 40) * 2 },
  tidy:     { text: n => n === 0 ? 'No stray strums' : `No more than ${plural(n, 'stray strum')}`, ok: (r, n) => r.overstrums <= n && r.percent >= 50, value: n => 70 - n * 5 },
  misses:   { text: n => `Miss no more than ${plural(n, 'note')}`, ok: (r, n) => r.misses <= n, value: n => Math.max(40, 130 - n * 5) },
  nerve:    { text: () => 'Never let the rock meter hit red', ok: r => r.lowRock >= .28, value: () => 45 },
  fc:       { text: () => 'Full combo: miss nothing at all', ok: r => r.fc, value: () => 220 },
  loot:     { text: n => n === 1 ? 'Bank a power from the notes' : `Bank ${n} powers from the notes`, ok: (r, n) => r.loot >= n, value: n => 25 + n * 12 },
};
export const goalText = (g) => T[g?.type]?.text(g.n) ?? '';
export const goalMet = (g, r) => !r.failed && !!T[g?.type]?.ok(r, g.n);
export const goalValue = (g) => Math.round((T[g?.type]?.value(g.n) ?? 0) / 5) * 5;

const STREAK = { beginner: 25, easy: 40, medium: 60, hard: 90, expert: 130 };
/** Needs a mechanic that these contracts switch off? */
const blocked = (type, mods) => mods.some(id => { const x = MODIFIERS[id]?.rules || {}; return (x.noVillainy && type === 'villainy') || (x.noLoot && (type === 'powers' || type === 'loot')) || (x.noNet && ['misses', 'nerve'].includes(type)); });

/** One objective of a chosen toughness 0..1, reproducible from the seed. */
export function drawGoal(seed, difficulty, tough, { modifiers = [], not = [], types = ['streak', 'villainy', 'powers', 'perfects', 'tidy', 'misses', 'nerve', 'loot'] } = {}) {
  const r = rng(hash('goal' + seed)), pool = types.filter(t => !not.includes(t) && !blocked(t, modifiers)), type = r.pick(pool.length ? pool : ['percent']), k = Math.min(1, Math.max(0, tough + r.range(-.12, .12)));
  const n = { streak: Math.round(STREAK[difficulty] * (.6 + k * 1.1) / 5) * 5, villainy: 1 + Math.round(k * 2), powers: 1 + Math.round(k * 2), perfects: 5 * Math.round((35 + k * 35) / 5), tidy: Math.round(8 * (1 - k)), misses: Math.round(25 - k * 19), nerve: 0, loot: 1 + Math.round(k * 2), percent: Math.round(78 + k * 17), stars: 3 + Math.round(k * 2) }[type];
  return { type, n };
}

const PAY = { beginner: .5, easy: .7, medium: 1, hard: 1.4, expert: 1.9 };
/** Six standing goals per song and difficulty. Each pays once, ever. */
export function songGoals(songId, difficulty) {
  const seed = songId + difficulty, a = drawGoal(seed + 'a', difficulty, .35), b = drawGoal(seed + 'b', difficulty, .75, { not: [a.type] });
  return [{ key: 's3', type: 'stars', n: 3, cash: 30 }, { key: 's5', type: 'stars', n: 5, cash: 90 }, { key: 'a', ...a, cash: goalValue(a) }, { key: 'b', ...b, cash: goalValue(b) }, { key: 'p95', type: 'percent', n: 95, cash: 100 }, { key: 'fc', type: 'fc', n: 0, cash: 260 }]
    .map(g => ({ ...g, id: `${difficulty}.${g.key}`, cash: Math.round(g.cash * PAY[difficulty] / 5) * 5, text: goalText(g) }));
}

/** Side jobs run across songs: `add` is what one finished song contributes. */
export const JOBS = {
  notes:     { n: [700, 1100, 1600, 2300, 3200], text: n => `Hit ${num(n)} notes`, add: r => r.hits, cash: 160 },
  finish:    { n: [3, 3, 4, 4, 5], text: n => `Finish ${n} songs`, add: r => r.failed ? 0 : 1, cash: 130 },
  artists:   { n: [3, 3, 3, 4, 4], text: n => `Finish songs by ${n} different artists`, set: (r, c) => r.failed ? null : c.artist, cash: 170 },
  five:      { n: [1, 1, 2, 2, 2], text: n => n === 1 ? 'Get five stars on any song' : `Get five stars on ${n} songs`, add: r => r.stars >= 5 ? 1 : 0, cash: 190 },
  villainy:  { n: [4, 6, 7, 8, 9], text: n => `Deploy Villainy ${n} times`, add: r => r.villainy, cash: 140 },
  powers:    { n: [4, 6, 7, 8, 9], text: n => `Fire ${n} powers`, add: r => r.powers, cash: 140 },
  fresh:     { n: [2, 2, 2, 3, 3], text: n => `Finish ${n} songs you have never played before`, add: (r, c) => !r.failed && c.firstPlay ? 1 : 0, cash: 180 },
  contract:  { n: [1, 1, 1, 2, 2], text: n => n === 1 ? 'Finish a song under a Contract' : `Finish ${n} songs under a Contract`, add: (r, c) => !r.failed && c.contracts ? 1 : 0, cash: 200 },
  best:      { n: [1, 1, 1, 1, 1], text: () => 'Beat one of your own high scores', add: (r, c) => c.beatBest ? 1 : 0, cash: 170 },
  perfects:  { n: [200, 350, 500, 750, 1000], text: n => `Land ${num(n)} Perfects`, add: r => r.perfects, cash: 160 },
};
