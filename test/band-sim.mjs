// Balance of the band, by simulation: robots with different skill on songs made of numbers. node test/band-sim.mjs [songs] prints the table; test/band-balance.test.mjs holds it to the targets.
import os from 'node:os'; import { play, song, ALL } from './band-lib.mjs';
export const SKILL = { ace: .95, good: .8, fair: .6, weak: .4, lost: .2 };
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
/** players: [[part, difficulty, skill name], …] → averages over `songs` songs. */
export function trial(players, { songs = 8, duration = 120, ...o } = {}) {
  const R = []; for (let k = 0; k < songs; k++) R.push(play({ chart: song({ duration, seed: 3 + k * 5, bpm: 96 + (k * 17) % 70, kind: k % 3 === 2 ? 'both' : 'sung' }), seed: 1 + k * 101, players: players.map(([part, difficulty, s]) => ({ part, difficulty, skill: SKILL[s] ?? s })), ...o }).res);
  const N = players.length, col = (f) => players.map((_, i) => mean(R.map(r => f(r.players[i], r)))); return { fails: R.filter(r => r.failed).length / songs, stars: mean(R.map(r => r.stars)), score: mean(R.map(r => r.score)), rock: mean(R.map(r => r.rock.end)), downs: col(p => p.downs), out: col(p => p.downSeconds), share: col(p => p.share), percent: col(p => p.percent), fair: 1 / N, results: R };
}
export const row = (name, t) => console.log(name.padEnd(34), `fail ${(t.fails * 100).toFixed(0).padStart(3)}%  stars ${t.stars.toFixed(1)}  crowd ${t.rock.toFixed(2)}  share ${t.share.map(x => (x * 100).toFixed(0).padStart(2)).join(' ')}  % ${t.percent.map(x => x.toFixed(0).padStart(3)).join(' ')}  downs ${t.downs.map(x => x.toFixed(1)).join(' ')}  out ${t.out.map(x => x.toFixed(0).padStart(2)).join(' ')} s`);
if (process.argv[1]?.endsWith('band-sim.mjs')) {
  os.setPriority(19); const songs = +process.argv[2] || 8, all = (d, ...s) => ALL.map((p, i) => [p, d, s[i % s.length]]), T = (n, p, o) => row(n, trial(p, { songs, ...o }));
  console.log('order: guitar, bass, drums, vocals'); for (const d of ['beginner', 'easy', 'medium', 'hard', 'expert']) for (const s of Object.keys(SKILL)) T(`all ${s}, ${d}`, all(d, s));
  for (const d of ['easy', 'medium', 'expert']) for (let i = 0; i < 4; i++) for (const s of ['weak', 'lost']) T(`three good, ${s} ${ALL[i]}, ${d}`, ALL.map((p, k) => [p, d, k === i ? s : 'good']));
  for (const d of ['medium', 'expert']) { T(`two good, two lost, ${d}`, all(d, 'good', 'lost')); T(`one ace, three weak, ${d}`, all(d, 'ace', 'weak', 'weak', 'weak')); T(`one ace, three lost, ${d}`, all(d, 'ace', 'lost', 'lost', 'lost')); }
  T('expert ace + beginner fair', [['guitar', 'expert', 'ace'], ['drums', 'beginner', 'fair']]); T('two good, medium', [['guitar', 'medium', 'good'], ['vocals', 'medium', 'good']]); T('one good one lost, medium', [['guitar', 'medium', 'good'], ['vocals', 'medium', 'lost']]); T('two lost, medium', [['guitar', 'medium', 'lost'], ['drums', 'medium', 'lost']]);
}
