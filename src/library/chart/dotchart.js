import { stripRich } from './ini.js';
const DIFF = { Expert: 'expert', Hard: 'hard', Medium: 'medium', Easy: 'easy', Beginner: 'beginner' }; // Beginner is our own section; other games ignore unknown sections
const INST = { Single: 'guitar', DoubleGuitar: 'coop', DoubleBass: 'bass', DoubleRhythm: 'rhythm', Keyboard: 'keys', SingleBass: 'bass' };
const unquote = (s) => { s = s.trim(); return s.length > 1 && s[0] === '"' && s.at(-1) === '"' ? s.slice(1, -1) : s; };

/**
 * notes.chart -> RawChart (ticks). Tolerates missing braces' whitespace, out-of-order events, quotes inside quotes and unknown sections.
 * @returns {import('./convert.js').RawChart}
 */
export function parseDotChart(text) {
  const raw = { format: 'chart', resolution: 192, tempos: [], sigs: [], sections: [], tracks: {}, song: {}, streams: {}, endTick: 0, offset: 0, events: [] };
  let name = null, track = null, body = false;
  for (let line of text.split(/\r\n|\r|\n/)) {
    line = line.trim(); if (!line) continue;
    if (line[0] === '[' && !body) { const m = /^\[(.+?)\]\s*(\{)?$/.exec(line); if (m) { name = m[1].trim(); track = null; body = !!m[2]; const t = /^(Expert|Hard|Medium|Easy|Beginner)(\w+)$/.exec(name); if (t && INST[t[2]]) track = (raw.tracks[INST[t[2]]] ??= {})[DIFF[t[1]]] ??= newTrack(); } continue; }
    if (line === '{') { body = true; continue; } if (line[0] === '}') { body = false; name = null; track = null; continue; }
    const eq = line.indexOf('='); if (eq < 1 || !name) continue; const key = line.slice(0, eq).trim(), val = line.slice(eq + 1).trim();
    if (name === 'Song') { const v = unquote(val); if (/Stream$/.test(key)) raw.streams[key.slice(0, -6).toLowerCase()] = v; else raw.song[key.toLowerCase()] = v; continue; }
    const tick = parseInt(key, 10); if (!Number.isFinite(tick) || tick < 0) continue; const sp = val.search(/\s/), code = sp < 0 ? val : val.slice(0, sp), rest = sp < 0 ? '' : val.slice(sp + 1).trim();
    if (name === 'SyncTrack') { if (code === 'B') { const b = parseInt(rest, 10) / 1000; if (b > 0) raw.tempos.push({ tick, bpm: b }); } else if (code === 'TS') { const [n, d] = rest.split(/\s+/).map(Number); if (n > 0) raw.sigs.push({ tick, num: n, den: 2 ** (Number.isFinite(d) ? d : 2) }); } else if (code === 'A') (raw.anchors ??= []).push({ tick, micros: +rest }); continue; }
    if (name === 'Events') { if (code !== 'E') continue; addGlobalEvent(raw, tick, unquote(rest)); continue; }
    if (!track) continue;
    if (code === 'N' || code === 'S') {
      const [type, len] = rest.split(/\s+/).map(Number); if (!Number.isFinite(type)) continue; const L = Math.max(0, len || 0); raw.endTick = Math.max(raw.endTick, tick + (code === 'N' ? L : 0));
      if (code === 'S') { if (type === 2) track.star.push({ tick, len: L }); continue; }
      const n = track.at(tick); if (type <= 4) { n.lanes |= 1 << type; n.lens.push(L); } else if (type === 7) { n.open = true; n.lens.push(L); } else if (type === 5) n.flip = true; else if (type === 6) n.tap = true;
    } else if (code === 'E') { const t = unquote(rest).toLowerCase(); if (t === 'solo') track.solo.push({ tick, len: 0 }); else if (t === 'soloend') { const s = track.solo.at(-1); if (s && !s.len) s.len = tick - s.tick + 1; } else if (t === 'gv_roll') track.at(tick).roll = true; }
  }
  raw.resolution = parseInt(raw.song.resolution, 10) || 192; raw.offset = parseFloat((raw.song.offset || '').replace(',', '.')) || 0;
  for (const inst of Object.values(raw.tracks)) for (const d of Object.keys(inst)) { inst[d] = inst[d].done(); if (!inst[d].notes.length) delete inst[d]; }
  for (const k of Object.keys(raw.tracks)) if (!Object.keys(raw.tracks[k]).length) delete raw.tracks[k];
  return raw;
}
/** Collects per-tick notes; shared with the MIDI reader. */
export function newTrack() {
  const map = new Map(), star = [], solo = [];
  return { star, solo, at(tick) { let n = map.get(tick); if (!n) map.set(tick, n = { tick, lanes: 0, lens: [], open: false, flip: false, tap: false }); return n; }, done: () => ({ star: star.sort((a, b) => a.tick - b.tick), solo: solo.filter(s => s.len > 0), notes: [...map.values()].filter(n => n.lens.length).sort((a, b) => a.tick - b.tick) }) };
}
export function addGlobalEvent(raw, tick, text) {
  const t = text.trim().replace(/^\[(.*)\]$/, '$1').trim(), s = /^(?:section|prc)[ _](.+)$/i.exec(t);
  if (s) raw.sections.push({ tick, name: prettySection(s[1]) }); else if (/^end$/i.test(t)) raw.end = tick; else { const c = /^gv_cue (\w+) ([\d.]+)$/.exec(t); if (c) (raw.cues ??= []).push({ tick, type: c[1], strength: +c[2] }); else raw.events.push({ tick, text: t }); }
}
/** "gtr_solo_1a" / "Verse 2B" -> readable */
function prettySection(s) { s = stripRich(s).replace(/_/g, ' ').trim(); return s === s.toLowerCase() ? s.replace(/\bgtr\b/g, 'guitar').replace(/(^|\s)\S/g, c => c.toUpperCase()) : s; }
