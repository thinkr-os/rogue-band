import { parseMidi } from '../../library/chart/midi.js';
import { iniBool, iniNumber } from '../../library/chart/ini.js';
import { TempoMap } from '../../library/chart/tempo.js';
import { drumsFromHits } from './core.js';
/**
 * Drum tracks of .chart and .mid files. The hardest charted level is read as "what the drummer plays", and our own arranger writes the five
 * difficulties from it, because parts made for a plastic kit ask for things nobody can do in the air (double kicks, 16ths on two cymbals).
 */
const KICK = 0, SNARE = 1, HAT = 3, TOM = 5, FLOOR = 6, CRASH = 7, RIDE = 8, LEVELS = ['Expert', 'Hard', 'Medium', 'Easy'], BASE = [96, 84, 72, 60];

/** notes.chart → {resolution, tempos, offset, five, pro, notes: [{tick, pad 0..5, cymbal, vel}]} or null. Pads: 0 kick, 1 red, 2 yellow, 3 blue, 4 green (orange with five), 5 green of a five-lane kit. */
export function readDotDrums(text) {
  const parts = {}, tempos = []; let name = '', res = 192, offset = 0; for (let l of text.split(/\r\n|\r|\n/)) {
    l = l.trim(); const h = /^\[(.+?)\]/.exec(l); if (h) { name = h[1].trim(); continue; } const m = /^(\w+)\s*=\s*(.+)$/.exec(l); if (!m) continue; const [, k, v] = m;
    if (name === 'Song') { if (/^resolution$/i.test(k)) res = parseInt(v, 10) || 192; else if (/^offset$/i.test(k)) offset = parseFloat(v.replace(/["\s]/g, '').replace(',', '.')) || 0; }
    else if (name === 'SyncTrack') { const b = /^B\s+(\d+)/.exec(v); if (b && +b[1] > 0) tempos.push({ tick: +k, bpm: +b[1] / 1000 }); }
    else if (/^(Expert|Hard|Medium|Easy)Drums$/.test(name)) { const n = /^N\s+(\d+)/.exec(v); if (n && /^\d+$/.test(k)) (parts[name] ??= new Map()).set(+k, [...(parts[name].get(+k) || []), +n[1]]); }
  }
  const part = LEVELS.map(l => parts[l + 'Drums']).find(p => p?.size); if (!part) return null; const notes = []; let five = false, pro = false;
  for (const [tick, l] of part) for (const n of new Set(l)) { if (n === 5) five = true; if (n >= 66 && n <= 68) pro = true; const pad = n === 32 ? 0 : n; if (pad > 5 || (n === 32 && l.includes(0))) continue; notes.push({ tick, pad, cymbal: pad >= 2 && pad <= 4 && l.includes(64 + pad), vel: pad && l.includes(33 + pad) ? .95 : pad && l.includes(39 + pad) ? .25 : .7 }); }
  return { resolution: res, tempos, offset, five, pro, notes };
}
/** notes.mid → the same, or null. */
export function readMidiDrums(buf) {
  const m = parseMidi(buf), tr = m.tracks.find(t => /^PART DRUMS$/i.test(t.name)) || m.tracks.find(t => /^PART (REAL_)?DRUMS/i.test(t.name)); if (!tr) return null; const tempos = []; for (const t of m.tracks) for (const e of t.events) if (e.type === 'tempo') tempos.push({ tick: e.tick, bpm: e.bpm });
  const on = tr.events.filter(e => e.type === 'on'), base = BASE.find(b => on.some(e => e.note >= b && e.note <= b + 5)); if (!base) return null; const dyn = tr.events.some(e => e.type === 'text' && /ENABLE_CHART_DYNAMICS/i.test(e.text)), marks = { 110: [], 111: [], 112: [] }, open = {};
  for (const e of tr.events) if (marks[e.note]) { if (e.type === 'on') open[e.note] = e.tick; else if (open[e.note] !== undefined) { marks[e.note].push([open[e.note], e.tick]); open[e.note] = undefined; } }
  const pro = Object.values(marks).some(l => l.length), five = on.some(e => e.note === base + 5), notes = [], seen = new Set();
  for (const e of on) { const pad = base === 96 && e.note === 95 ? 0 : e.note - base; if (pad < 0 || pad > 5) continue; const k = e.tick + ':' + pad; if (seen.has(k)) continue; seen.add(k); notes.push({ tick: e.tick, pad, cymbal: pro && pad >= 2 && pad <= 4 && !marks[108 + pad].some(([a, b]) => e.tick >= a && e.tick < Math.max(b, a + 1)), vel: dyn && e.vel === 127 ? .95 : dyn && e.vel === 1 ? .25 : .7 }); }
  return { resolution: m.resolution, tempos, offset: 0, five, pro, notes: notes.sort((a, b) => a.tick - b.tick) };
}
/** Coloured pads → instruments. Without cymbal flags the colours are ambiguous, so what is played steadily is a cymbal and what comes in runs is a tom. */
export function hitsOfPart({ resolution, tempos, five, pro, notes }, { shift = 0, five: said } = {}) {
  const tm = new TempoMap(resolution, tempos), l = notes.map(n => ({ ...n, t: tm.time(n.tick) + shift })), lane = said ?? five, spans = {}; for (const p of [2, 3, 4]) spans[p] = l.filter(n => n.pad === p).map(n => n.t);
  const count = (p, t, w) => { let c = 0; for (const x of spans[p] || []) if (Math.abs(x - t) < w) c++; return c; };
  const what = (n) => {
    const p = n.pad; if (p === 0) return KICK; if (p === 1) return SNARE; if (lane) return p === 2 ? HAT : p === 3 ? TOM : p === 4 ? CRASH : FLOOR; if (pro) return p === 2 ? (n.cymbal ? HAT : TOM) : p === 3 ? (n.cymbal ? RIDE : TOM) : n.cymbal || p === 5 ? CRASH : FLOOR;
    if (p === 2) return count(3, n.t, .3) && count(4, n.t, .6) && count(2, n.t, 1.2) < 6 ? TOM : HAT; if (p === 3) return count(3, n.t, 1.5) >= 6 && count(2, n.t, 1.5) < 3 ? RIDE : TOM; return count(4, n.t, .35) === 1 && !count(3, n.t, .3) ? CRASH : FLOOR;
  };
  return l.filter(n => n.t >= 0).map(n => ({ t: n.t, c: what(n), p: 1, v: n.vel }));
}
/**
 * The hook for the library: a finished chart plus the file it came from → a chart with drums, or null when the file has no drum part (then addDrums() listens to the audio).
 * @param {object} chart what rawToChart() returned
 * @param {string | Uint8Array | ArrayBuffer} file text of notes.chart or bytes of notes.mid
 * @param {object} [ini] parsed song.ini
 */
export function drumsFromFile(chart, file, ini = {}) {
  const part = typeof file === 'string' ? readDotDrums(file) : readMidiDrums(file); if (!part || part.notes.length < 8) return null; const delay = iniNumber(ini, 'delay');
  return drumsFromHits(chart, hitsOfPart(part, { shift: delay ? delay / 1000 : part.offset, five: 'five_lane_drums' in ini ? iniBool(ini, 'five_lane_drums') : undefined }), { source: 'file' });
}
