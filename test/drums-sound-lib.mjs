// A plain drum part for the demo songs, until every chart brings its own. Beats come from the chart, the pattern is a backbeat with crashes on sections and a fill every eighth bar.
import { CRASH, FLOOR, HAT, KICK, SNARE, TOM } from '../src/drums/lanes.js';
export function chartDrums(chart) {
  const own = chart.tracks.drums?.expert; if (own?.length) return own.map(n => ({ t: n.t, lane: Math.log2(n.lanes), v: n.vel ?? .7 })); const b = chart.tempo.beats, o = chart.tempo.beats.findIndex(t => t >= chart.tempo.firstDownbeat - .01), out = [];
  for (let i = o; i + 1 < b.length; i++) { const k = (i - o) % 4, bar = Math.floor((i - o) / 4), d = b[i + 1] - b[i], put = (lane, at, v) => out.push({ t: b[i] + at * d, lane, v }), fill = bar % 8 === 7 && k >= 2; if (k % 2 === 0) put(KICK, 0, .85); else if (!fill) put(SNARE, 0, .85); if (k === 2 && bar % 2) put(KICK, .5, .7); if (bar % 8 === 0 && k === 0) put(CRASH, 0, .95); else if (!fill) put(HAT, 0, .65); if (!fill) put(HAT, .5, .45); if (fill) [k === 2 ? SNARE : TOM, k === 2 ? TOM : FLOOR, FLOOR].slice(0, k === 2 ? 2 : 3).forEach((l, j) => put(l, j / (k === 2 ? 2 : 3), .85)); }
  return out.sort((x, y) => x.t - y.t);
}
