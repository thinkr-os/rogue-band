// Bands for the tests of src/game/band. Players are robots with a skill, songs are made of numbers: nothing here is a real person or a real song.
import { Band, robotFor } from '../src/game/band/index.js'; import { bandChart } from './vocals-game-lib.mjs';
const charts = new Map();
export const song = (o = {}) => { const k = JSON.stringify(o); if (!charts.has(k)) charts.set(k, bandChart({ duration: 100, seed: 7, harmony: true, ...o })); return charts.get(k); };
export const ALL = ['guitar', 'bass', 'drums', 'vocals'];
/** players: [{part, difficulty, skill, …}]. Everybody with a skill is played by a robot that counts as a person. */
export function band({ chart = song(), players, seed = 1, personality, ...o } = {}) {
  const b = Band.create({ chart, players: players.map((p, i) => ({ name: 'P' + i, ...p })), seed, ...o }), log = []; b.on('*', e => log.push(e));
  players.forEach((p, i) => { if (p.skill !== undefined) robotFor(b.sessions[i], { skill: p.skill, personality: p.personality || personality || 'steady', seed: seed * 31 + i, ...p.robot }); }); return { b, log, of: (t) => log.filter(e => e.type === t) };
}
/** Plays it to the end (or until). at = {seconds: fn(band)}: things that happen on the way. */
export function play(o) {
  const x = band(o), { b } = x, hz = o.hz || 60, end = o.until ?? b.end + 3, at = Object.entries(o.at || {}).map(([t, f]) => [+t, f]).sort((p, q) => p[0] - q[0]); let i = -hz;
  for (; i / hz < end; i++) { const t = i / hz; while (at.length && at[0][0] <= t) at.shift()[1](b, t); b.update(t); o.each?.(b, t); if (b.state.failed) break; } if (o.until === undefined || b.state.failed) x.res = b.finish(); return x;
}
