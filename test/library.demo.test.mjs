import test from 'node:test'; import assert from 'node:assert/strict';
import { SONGS } from '../src/library/demo/songs/index.js'; import { demoSongs, demoChart } from '../src/library/demo/index.js'; import { chartToText, iniText } from '../src/library/chart/export.js'; import { parseDotChart } from '../src/library/chart/dotchart.js'; import { rawToChart } from '../src/library/chart/convert.js'; import { parseIni } from '../src/library/chart/ini.js';
const D = ['beginner', 'easy', 'medium', 'hard', 'expert'];
test('setlist: five original songs of 1.5 to 3 minutes', () => { const L = demoSongs(); assert.ok(L.length >= 5); assert.equal(new Set(L.map(s => s.id)).size, L.length); for (const s of L) { assert.ok(s.duration >= 90 && s.duration <= 180, s.title + s.duration); assert.ok(s.artUrl.startsWith('data:image/svg')); assert.ok(s.previewAt > 5 && s.previewAt < s.duration); } });
for (const { meta } of SONGS) test(`charts: ${meta.title}`, () => {
  const c = demoChart(meta.id); let prev = 0;
  for (const inst of Object.keys(c.tracks)) { prev = 0; for (const d of D) {
    const n = c.tracks[inst][d], lim = { beginner: 3, easy: 4, medium: 6.2, hard: 10.5, expert: 16 }[d]; assert.ok(inst === 'guitar' ? n.length > prev : n.length >= prev, `${inst} ${d} count ${n.length} after ${prev}`); prev = n.length; let hold = 0;
    n.forEach((x, i) => { assert.ok(x.t >= 0 && x.t < c.duration && x.lanes >= 0 && x.lanes < 32 && x.kind >= 0 && x.kind <= 3 && x.dur >= 0); if (i) { const g = x.t - n[i - 1].t; assert.ok(g >= .055, `${d} gap ${g.toFixed(3)} at ${x.t}`); assert.ok(n[i - 1].t + n[i - 1].dur <= x.t + 1e-6, `${d} sustain overlap at ${x.t}`); if (x.kind === 1 || x.kind === 2) assert.notEqual(x.lanes, n[i - 1].lanes, `${d} repeated hopo at ${x.t}`); } let b = 0; for (let l = 0; l < 5; l++) b += x.lanes >> l & 1; assert.ok(b <= (d === 'beginner' ? 1 : d === 'easy' ? 2 : 3)); hold = Math.max(hold, x.dur); });
    let worst = 0; for (let i = 0, j = 0; i < n.length; i++) { while (n[i].t - n[j].t > 1) j++; worst = Math.max(worst, i - j + 1); } assert.ok(worst <= lim, `${inst} ${d} peak ${worst}/s`);
  } }
  for (const p of c.phrases) for (const d of D) assert.ok(c.tracks.guitar[d].filter(n => n.t >= p.t && n.t < p.end).length >= 2, `phrase at ${p.t} empty on ${d}`);
  for (let i = 1; i < c.phrases.length; i++) assert.ok(c.phrases[i].t >= c.phrases[i - 1].end, 'phrases overlap');
  let silent = 0; for (const s of c.sections) { assert.ok(s.end > s.t); if (!c.tracks.guitar.beginner.some(n => n.t >= s.t && n.t < s.end)) silent++; assert.ok(c.tracks.guitar.expert.some(n => n.t >= s.t - .01 && n.t < s.end), `${s.name} has no expert notes`); } assert.ok(silent <= 1, `${silent} sections empty on beginner`);
  for (const d of D) { const g = c.tracks.guitar[d]; let gap = 0; for (let i = 1; i < g.length; i++) gap = Math.max(gap, g[i].t - g[i - 1].t - g[i - 1].dur); assert.ok(gap < 10, `${d} waits ${gap.toFixed(1)} s`); }
  let r = 0; for (const d of D) { assert.ok(c.rating[d] > r); r = c.rating[d]; } assert.ok(c.sections.some(s => s.kind === 'solo') && c.sections.some(s => s.kind === 'chorus' || s.kind === 'drop') && c.cues.length > 4);
  assert.equal(c.sections[0].t, 0); for (let i = 1; i < c.sections.length; i++) assert.ok(Math.abs(c.sections[i].t - c.sections[i - 1].end) < .002);
  // every authored event is where the grid says it is
  const beat = 60 / meta.bpm; for (const n of c.tracks.guitar.expert) { const b = (n.t - .05) / beat * 24; assert.ok(Math.abs(b - Math.round(b)) < .02, `off grid at ${n.t}`); }
  const back = rawToChart(parseDotChart(chartToText(c, meta)), { songId: c.songId, ini: parseIni(iniText(meta, c)), duration: c.duration });
  for (const d of D) { const a = c.tracks.guitar[d], b = back.tracks.guitar[d]; assert.equal(b.length, a.length, d); a.forEach((n, i) => { assert.ok(Math.abs(n.t - b[i].t) < .0015); assert.equal(b[i].lanes, n.lanes); assert.equal(b[i].kind, n.kind); }); }
});
