// Does the profile name the planted weakness, and nothing innocent? How many notes does that take? node test/brain-skills-eval.mjs [players] [filter]
import { Memory, OUT } from '../src/training/brain/memory.js';
import { Combos } from '../src/training/brain/combos.js';
import { Skills } from '../src/training/brain/skills.js';
import { top, single } from '../src/training/brain/features.js';
import { SimPlayer, arraysOf, demoCharts, makeSong, perform } from './brain-sim.mjs';

const one = (A, i) => A.gap[i] && single(A.lanes[i]) && single(A.lanes[i - 1]);
export const WEAK = {
  'blue to orange': { p: { problems: [{ when: (A, i) => A.lanes[i] === 16 && A.lanes[i - 1] === 8 && A.gap[i] > 0, hi: .45 }] }, ids: ['move:BO', 'swap:BO'] },
  'pull-offs': { p: { problems: [{ when: (A, i) => A.kind[i] === 1 && A.gap[i] > 0 && top(A.lanes[i]) < top(A.lanes[i - 1]), hi: .35, how: OUT.UNCAUGHT }] }, ids: ['hopo:down'] },
  'drags on triplets': { p: { problems: [{ when: (A, i) => A.grid[i] === 3, hi: 0, late: 34 }] }, ids: ['rhythm:triplet', 'rhythm:swing'], timing: true },
  'fades on long streams': { p: { problems: [{ when: (A, i) => A.run[i] >= 14, hi: .3, how: OUT.NOSTRUM }] }, ids: ['stream:12', 'stream:24', 'stream:40'], song: { dense: .95, bpm: 126 } },
  'chords': { p: { problems: [{ when: (A, i) => A.lanes[i] && !single(A.lanes[i]), hi: .3, how: OUT.WRONG, instead: 2 }] }, ids: ['chord', 'chord:in', 'chord:change'], group: ['shape', 'chord'] },
  'the red fret': { p: { problems: [{ when: (A, i) => A.lanes[i] === 2, hi: .3 }] }, ids: ['lane:R'] },
  'big jumps': { p: { problems: [{ when: (A, i) => one(A, i) && Math.abs(top(A.lanes[i]) - top(A.lanes[i - 1])) >= 3, hi: .5 }] }, ids: ['jump:3', 'shift'] },
  'sixteenths above 7 a second': { p: { problems: [{ when: (A, i) => A.step[i] === 3 && A.grid[i] !== 3, hi: .8, v90: 7 }] }, ids: ['rhythm:16', 'strum'] },
  'nothing': { p: {}, ids: [] }, 'nothing, struggling': { p: { cap: 7.5, floor: .04, sd: 26 }, ids: [] }, 'nothing, a bit uneven': { p: { quirks: .25 }, ids: [] },
};
export function profileOf(name, seed, songs = 24) {
  const w = WEAK[name], lib = [...Array.from({ length: 8 }, (_, i) => arraysOf(makeSong(seed * 50 + i, { triplets: .3, hopo: .3, ...w.song }), 'expert')), ...demoCharts().slice(0, 3).map(c => arraysOf(c, 'hard'))]; let now = 20000 * 864e5 + 5e7; const m = new Memory({ now: () => now }), c = new Combos(m), s = new Skills(m, c), P = new SimPlayer({ seed, ...w.p }); let at = 0, notes = 0; const right = (f) => w.ids.includes(f.id) || w.group?.includes(f.group), wrong = new Set(); let last = null;
  for (let k = 0; k < songs; k++) { notes += perform(P, lib[(k * 5 + seed) % lib.length], { log: m.log, features: m.features, songId: 's' + k % 11, day: m.today }).notes; now += 24e4; last = s.profile(); const weak = last.groups.flatMap(g => g.facets).filter(f => f.state === 'weak' && !['recover', 'sustain'].includes(f.id)); if (!at && weak.some(right)) at = notes; for (const f of weak) if (!right(f)) wrong.add(f.id); }
  const weak = last.groups.flatMap(g => g.facets).filter(f => f.state === 'weak'); return { at, notes, end: weak.some(right), wrong: [...wrong], wrongNow: weak.filter(f => !right(f)).map(f => f.id), text: last.text, combos: c.nemeses(6, { scope: 'combo' }).map(x => x.name) };
}
if (process.argv[1]?.endsWith('brain-skills-eval.mjs')) { const n = +(process.argv[2] || 10); for (const name of Object.keys(WEAK)) { if (process.argv[3] && !name.includes(process.argv[3])) continue; const r = Array.from({ length: n }, (_, i) => profileOf(name, i + 1)), at = r.filter(x => x.at).map(x => x.at).sort((a, b) => a - b); console.log(`${name.padEnd(28)} named ${WEAK[name].ids.length ? `${at.length}/${n}, after ${at[at.length >> 1] || '-'} notes (slowest ${at.at(-1) || '-'})` : '-'}; innocent facets at the end ${r.reduce((s, x) => s + x.wrongNow.length, 0)}/${n} players, ever ${r.reduce((s, x) => s + x.wrong.length, 0)} ${[...new Set(r.flatMap(x => x.wrongNow))].join(',')}; combos besides ${r.reduce((s, x) => s + x.combos.length, 0)} | ${r[0].text}`); } }
