// node test/brain-coach-eval.mjs [learners] [filter]   Does training with the coach beat other ways to spend the same minutes? Simulated learners (brain-learn.mjs).
import { Learner, Room, shelfOf } from './brain-learn.mjs';
import { arraysOf, makeSong } from './brain-sim.mjs';
import { OUT } from '../src/training/brain/log.js';
import { rng } from '../src/core/rng.js';
const N = +(process.argv[2] || 8), only = process.argv[3] || '', mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), pc = (x) => (x * 100).toFixed(1) + '%';
const PAIRS = [['G B O', 'B Yh'], ['R Y G', 'Y O'], ['GR RY', 'O B Yh'], ['Y R B', 'G Rh Yh'], ['RY YB', 'B R'], ['O Y B', 'Y Rh'], ['G Y R B', 'B O'], ['R O', 'YB RY']];
export const learner = (seed, o = {}) => { const g = PAIRS[seed % PAIRS.length], r = rng(seed * 17 + 3); return { grams: g, player: new Learner({ seed, cap: r.range(8.5, 12), problems: g.map(gram => ({ gram, v90: r.range(3.6, 5), how: / \S*h$/.test(gram) ? OUT.UNCAUGHT : /^[A-Z]{2} [A-Z]{2}$/.test(gram) ? OUT.WRONG : OUT.LATE })), ...o }) }; };
const start = (seed) => { const { grams, player } = learner(seed), songs = shelfOf(seed, grams), room = new Room(player, { seed }); for (let k = 0; k < 4; k++) for (const s of songs) room.song(s); room.day++; return { room, songs, charts: songs.map(chart => ({ chart, difficulty: 'hard' })), grams }; };

/** One evening after another, minutes each, spent in different ways by identical twins. Songs are played once a day by everybody (that is what the game is for). */
function twins(name, ways, { days = 3, minutes = 10, target = null } = {}) {
  if (only && !name.includes(only)) return; const rows = Object.fromEntries(Object.keys(ways).map(k => [k, { pat: [], miss: [], ok: [], crit: [], rep: [] }])), base = { pat: [], miss: [] };
  for (let s = 1; s <= N; s++) for (const [k, way] of Object.entries(ways)) {
    const S = start(s), focus = target ? target(S) : S.songs, t0 = S.room.truth(focus); if (k === Object.keys(ways)[0]) { base.pat.push(t0.pattern); base.miss.push(t0.miss); } const log = { ok: 0, n: 0, co: 0, cn: 0, rep: 0 }, watch = (x, r) => { if (x.phase === 'work') { log.ok += r.ok; log.n += r.notes; if (x.combo) { log.co += r.critOk; log.cn += r.critNotes; } } log.rep = Math.max(log.rep, x.repeat); };
    for (let d = 0; d < days; d++) { S.room.song(S.songs[d % 5]); way(S, minutes, d, watch); S.room.player.sleep(); S.room.day++; } const t1 = S.room.truth(focus); rows[k].pat.push(t1.pattern); rows[k].miss.push(t1.miss); if (log.n) { rows[k].ok.push(log.ok / log.n); if (log.cn) rows[k].crit.push(log.co / log.cn); rows[k].rep.push(log.rep); }
  }
  console.log(`\n${name}: ${N} learners, ${days} evenings of ${minutes} min. At the start the patterns fail ${pc(mean(base.pat))} of the time inside songs, ${pc(mean(base.miss))} of all notes are missed.`); for (const [k, r] of Object.entries(rows)) console.log(`  ${k.padEnd(26)} patterns fail ${pc(mean(r.pat)).padStart(6)}   notes missed ${pc(mean(r.miss)).padStart(6)}${r.ok.length ? `   success ${pc(mean(r.ok))}${r.crit.length ? `, critical notes ${pc(mean(r.crit))}` : ''}, most repeats ${Math.max(...r.rep)}` : ''}`); return { rows, base };
}
const main = process.argv[1]?.endsWith('brain-coach-eval.mjs');
const wholeSong = (S, minutes, chart) => { for (let t = 0; t < minutes * 60; t += chart.duration) S.room.song(chart); };
if (main) twins('combos', { 'fix my worst': (S, m, d, w) => S.room.session({ kind: 'combos', minutes: m, difficulty: 'hard', charts: S.charts }, w), 'general practice': (S, m, d) => S.room.general(m, d + 1), 'playing songs': (S, m, d) => { for (let t = 0, i = d; t < m * 60; i++) { const c = S.songs[i % 5]; S.room.song(c); t += c.duration; } } });
if (main) twins('set', { "Tonight's Set": (S, m, d, w) => S.room.session({ kind: 'set', minutes: m, difficulty: 'hard', charts: S.charts }, w), 'random riffs at the edge': (S, m, d) => S.room.general(m, d + 1) });
if (main) twins('song', { 'train for the song': (S, m, d, w) => S.room.session({ kind: 'song', minutes: m, difficulty: 'hard', chart: S.songs[2] }, w), 'the whole song again': (S, m) => wholeSong(S, m, S.songs[2]), 'random riffs at the edge': (S, m, d) => S.room.general(m, d + 1) }, { target: (S) => [S.songs[2]] });
