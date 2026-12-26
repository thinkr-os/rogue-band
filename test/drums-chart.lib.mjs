// Helpers for looking at drum charts: tabs in text, statistics, playability.
import { SONGS } from '../src/library/demo/songs/index.js';
import { demoChart } from '../src/library/demo/index.js';
import { barsOf } from '../src/drums/chart/listen.js';
import { checkPlayable, DIFFS, drumsFromHits, hitsFromScore } from '../src/drums/chart/core.js';
import { DRUM_PADS } from '../src/drums/lanes.js';
export const demos = () => SONGS.map(({ meta, build }) => { const S = build(), hits = hitsFromScore(S.drums.map(h => ({ t: S.time(h.beat), d: h.d, v: h.v }))); return { id: meta.id, title: meta.title, chart: demoChart(meta.id), hits, score: S }; });
/** Text tab: one line per pad, 16 columns per 4/4 bar (24 with trip). */
export function tab(notes, chart, a, z, res = 4) {
  const bars = barsOf(chart.tempo, chart.duration).slice(a, z), names = ['crash', 'tom', 'floor', 'hat', 'snare', 'kick'], lane = { snare: 0, hat: 1, tom: 2, crash: 3, floor: 4, kick: 5 }, o = [];
  for (const n of names) { let s = n.padEnd(6); for (const b of bars) { const c = Array(b.n * res).fill('.'); for (const x of notes) if (x.lanes === 1 << lane[n] && x.t >= b.t0 - .03 && x.t < b.t1 - .03) { const i = Math.max(0, Math.min(c.length - 1, Math.round((x.t - b.t0) / (b.t1 - b.t0) * c.length))); c[i] = x.vel >= .8 ? 'X' : x.vel < .45 ? 'o' : 'x'; } s += '|' + c.join(''); } if (/[xXo]/.test(s.slice(6)) || n === 'snare' || n === 'kick') o.push(s + '|'); } return o.join('\n');
}
export function stats(chart) {
  const o = {}; for (const d of DIFFS) { const l = chart.tracks.drums[d], sp = l.length ? l.at(-1).t - l[0].t : 1, n = Array(6).fill(0); for (const x of l) n[31 - Math.clz32(x.lanes)]++; const c = checkPlayable(l, d); let pk = 0, a = 0; for (let i = 0; i < l.length; i++) { while (l[i].t - l[a].t > 4) a++; pk = Math.max(pk, (i - a + 1) / 4); } o[d] = { n: l.length, nps: +(l.length / Math.max(1, sp)).toFixed(2), peak: pk, lanes: n, bad: c.bad.length, wrongPad: l.filter(x => !DRUM_PADS[d].includes(31 - Math.clz32(x.lanes))).length, rate: chart.drums.rating[d] }; } return o;
}
export { drumsFromHits, DIFFS };
