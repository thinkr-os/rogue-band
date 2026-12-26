import { NAME } from '../../core/brand.js';
import { bisect, popcount5 } from '../../core/math.js';
/** Audio time of tick 0. Whole milliseconds, because song.ini `delay` is an integer and overrides the chart's Offset. */
export const chartOffset = ({ tempo: { beats } }) => { const p = beats[1] - beats[0]; return Math.round((beats[0] - Math.max(0, Math.floor(beats[0] / p + 1e-6)) * p) * 1000) / 1000; };
const RES = 480, SECTION = { expert: 'Expert', hard: 'Hard', medium: 'Medium', easy: 'Easy', beginner: 'Beginner' }, q = (s) => '"' + String(s ?? '').replace(/"/g, "'").replace(/[\r\n]+/g, ' ') + '"';
/**
 * Chart -> .chart text that Clone Hero and Moonscraper accept. Every beat keeps its measured time: tempo markers carry the
 * rounding error forward, so notes land within half a tick (about 0.5 ms) even after thousands of beats.
 * ROLL notes export as sustains with a local "gv_roll" event; Beginner and cues use names other games ignore.
 * @param {import('../../core/types.js').Chart} chart @param {Partial<import('../../core/types.js').SongMeta>} [meta] @param {{musicStream?:string}} [opts]
 */
export function chartToText(chart, meta = {}, { musicStream = 'song.ogg' } = {}) {
  const { beats, beatsPerBar: bpb, firstDownbeat: fd } = chart.tempo, p0 = beats[1] - beats[0], lead = Math.max(0, Math.floor(beats[0] / p0 + 1e-6)), offset = chartOffset(chart);
  const B = []; // [tick, milli-bpm]; sim = time of the current beat as a reader of the file will compute it
  let last = Math.round(6e4 / p0), sim = lead * 60 / (last / 1000); B.push([0, last]);
  for (let i = 0; i + 1 < beats.length; i++) { const want = beats[i + 1] - offset, keep = sim + 60 / (last / 1000); if (Math.abs(keep - want) < 2.5e-4) { sim = keep; continue; } const m = Math.max(1000, Math.round(60 / Math.max(.02, want - sim) * 1000)); if (m !== last) B.push([(lead + i) * RES, m]); last = m; sim += 60 / (m / 1000); }
  // times as the reader sees them, to place notes against the written grid rather than the ideal one
  const grid = []; { let t = 0, bi = 0; const n = lead + beats.length; for (let i = 0; i < n; i++) { while (bi + 1 < B.length && B[bi + 1][0] <= i * RES) bi++; grid.push(t); t += 60 / (B[bi][1] / 1000); } grid.push(t); }
  const tick = (time) => { const x = time - offset, j = Math.max(0, Math.min(grid.length - 2, bisect(grid, x))); return Math.max(0, Math.round((j + (x - grid[j]) / (grid[j + 1] - grid[j])) * RES)); };
  const sync = [], rest = (lead + fd) % bpb; if (rest) sync.push([0, `TS ${rest}`]); sync.push([rest * RES, `TS ${bpb}`]); for (const [t, m] of B) sync.push([t, `B ${m}`]); sync.sort((a, b) => a[0] - b[0]);
  const out = [], sec = (name, lines) => { out.push(`[${name}]`, '{', ...lines.map(l => '  ' + l), '}'); }, year = meta.year ? `Year = ", ${meta.year}"` : null;
  sec('Song', [`Name = ${q(meta.title || 'Untitled')}`, `Artist = ${q(meta.artist || 'Unknown')}`, ...(meta.album ? [`Album = ${q(meta.album)}`] : []), ...(year ? [year] : []), `Charter = ${q(NAME)}`, `Offset = ${+offset.toFixed(6)}`, `Resolution = ${RES}`, 'Player2 = bass', `Difficulty = ${Math.round((chart.rating?.expert ?? 5) * .6)}`, `Length = ${+chart.duration.toFixed(3)}`, `PreviewStart = ${+(meta.previewAt ?? 0).toFixed(3)}`, 'PreviewEnd = 0', 'Genre = "rock"', 'MediaType = "cd"', `MusicStream = ${q(musicStream)}`]);
  sec('SyncTrack', sync.map(([t, v]) => `${t} = ${v}`));
  const ev = chart.sections.map(s => [tick(s.t), `E ${q('section ' + s.name)}`]); for (const c of chart.cues || []) ev.push([tick(c.t), `E ${q(`gv_cue ${c.type} ${+(c.strength ?? 1).toFixed(2)}`)}`]); ev.push([tick(chart.duration), 'E "end"']); sec('Events', ev.sort((a, b) => a[0] - b[0]).map(([t, v]) => `${t} = ${v}`));
  const thr = Math.floor(65 * RES / 192);
  for (const [inst, suffix] of [['guitar', 'Single'], ['bass', 'DoubleBass']]) for (const d of ['expert', 'hard', 'medium', 'easy', 'beginner']) {
    const notes = chart.tracks[inst]?.[d]; if (!notes?.length) continue; const lines = []; let prev = null, lastTick = -1;
    for (const p of chart.phrases || []) { const a = tick(p.t + 1e-3); lines.push([a, 0, `S 2 ${Math.max(1, tick(p.end) - a)}`]); }
    for (const s of chart.sections) if (s.kind === 'solo' && inst === 'guitar') lines.push([tick(s.t), 0, 'E solo'], [Math.max(tick(s.t), tick(s.end) - 1), 9, 'E soloend']);
    for (const n of notes) {
      const t = Math.max(lastTick + 1, tick(n.t)), len = n.dur > 0 ? Math.max(1, tick(n.t + n.dur) - t) : 0; lastTick = t; if (!n.lanes) lines.push([t, 1, `N 7 ${len}`]); else for (let l = 0; l < 5; l++) if (n.lanes >> l & 1) lines.push([t, 1, `N ${l} ${len}`]);
      const natural = !!prev && popcount5(n.lanes) <= 1 && t - prev.t <= thr && n.lanes !== prev.lanes; if (n.kind === 2) lines.push([t, 2, 'N 6 0']); else if ((n.kind === 1) !== natural) lines.push([t, 2, 'N 5 0']); if (n.kind === 3) lines.push([t, 3, 'E gv_roll']); prev = { t, lanes: n.lanes };
    }
    sec(SECTION[d] + suffix, lines.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([t, , v]) => `${t} = ${v}`));
  }
  return out.join('\r\n') + '\r\n';
}
export function iniText(meta = {}, chart) {
  const d = (x) => Math.max(0, Math.min(6, Math.round((x ?? 5) * .6))); return ['[song]', `name = ${meta.title || 'Untitled'}`, `artist = ${meta.artist || 'Unknown'}`, `album = ${meta.album || ''}`, `year = ${meta.year || ''}`, `charter = ${NAME}`, `song_length = ${Math.round((chart.duration || 0) * 1000)}`, `diff_guitar = ${d(chart.rating?.expert)}`, `diff_bass = ${chart.tracks.bass ? d(chart.rating?.expert) : -1}`, `preview_start_time = ${Math.round((meta.previewAt ?? 0) * 1000)}`, `delay = ${Math.round(chartOffset(chart) * 1000)}`, ''].join('\r\n');
}
