import { ascii, decodeLatin, u16, u24, u32 } from '../tags/reader.js';
import { addGlobalEvent, newTrack } from './dotchart.js';

/** Standard MIDI file -> {resolution, tracks:[{name, events:[{tick, type:'on'|'off'|'text'|'tempo'|'sig'|'sysex', ...}]}]} */
export function parseMidi(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let o = 0; if (ascii(b, 0, 4) === 'RIFF') o = 20; // RMID wrapper
  if (ascii(b, o, 4) !== 'MThd') throw new Error('not a MIDI file');
  const hl = u32(b, o + 4), division = u16(b, o + 12), out = { format: u16(b, o + 8), resolution: division & 0x8000 ? 480 : division || 480, tracks: [] }; o += 8 + hl;
  while (o + 8 <= b.length) {
    const id = ascii(b, o, 4), len = u32(b, o + 4), end = Math.min(b.length, o + 8 + len); let p = o + 8; o = end; if (id !== 'MTrk') continue;
    const tr = { name: '', events: [] }; let tick = 0, status = 0; const vlq = () => { let v = 0; for (let i = 0; i < 4; i++) { const c = b[p++]; v = (v << 7) | (c & 127); if (!(c & 128)) break; } return v; };
    while (p < end) {
      tick += vlq(); let s = b[p]; if (s & 128) p++; else s = status; if (!(s & 128)) { p++; continue; } // garbage: resync
      if (s === 0xff) { const type = b[p++], n = vlq(), d = b.subarray(p, p + n); p += n; if (type === 0x2f) break; if (type === 0x51 && n >= 3) tr.events.push({ tick, type: 'tempo', bpm: 6e7 / u24(d, 0) }); else if (type === 0x58 && n >= 2) tr.events.push({ tick, type: 'sig', num: d[0], den: 2 ** d[1] }); else if (type === 3 && !tr.name) tr.name = decodeLatin(d).trim(); else if (type >= 1 && type <= 15) tr.events.push({ tick, type: 'text', text: decodeLatin(d), meta: type }); continue; }
      if (s === 0xf0 || s === 0xf7) { const n = vlq(); tr.events.push({ tick, type: 'sysex', data: b.slice(p, p + n) }); p += n; continue; } // running status is kept on purpose: some editors rely on it
      status = s; const hi = s & 0xf0, d1 = b[p++]; if (hi === 0xc0 || hi === 0xd0) continue; const d2 = b[p++];
      if (hi === 0x90 && d2 > 0) tr.events.push({ tick, type: 'on', note: d1, vel: d2, ch: s & 15 }); else if (hi === 0x80 || hi === 0x90) tr.events.push({ tick, type: 'off', note: d1, ch: s & 15 });
    }
    out.tracks.push(tr);
  }
  return out;
}

const PARTS = { 'PART GUITAR': 'guitar', 'T1 GEMS': 'guitar', 'PART GUITAR COOP': 'coop', 'PART BASS': 'bass', 'PART RHYTHM': 'rhythm', 'PART KEYS': 'keys' };
const BASE = { easy: 60, medium: 72, hard: 84, expert: 96 }, SX = ['easy', 'medium', 'hard', 'expert'];

/** notes.mid -> RawChart. `ini` supplies star_power_note / multiplier_note. */
export function parseChartMidi(buf, ini = {}) {
  const m = parseMidi(buf), raw = { format: 'mid', resolution: m.resolution, tempos: [], sigs: [], sections: [], tracks: {}, song: {}, streams: {}, endTick: 0, offset: 0, events: [] };
  const forced = parseInt(ini.star_power_note ?? ini.multiplier_note, 10), snap = Math.floor(m.resolution / 48);
  m.tracks.forEach((tr, i) => {
    for (const e of tr.events) if (e.type === 'tempo') raw.tempos.push({ tick: e.tick, bpm: e.bpm }); else if (e.type === 'sig') raw.sigs.push({ tick: e.tick, num: e.num, den: e.den });
    const nm = tr.name.toUpperCase(); if (nm === 'EVENTS' || i === 0 && !PARTS[nm]) for (const e of tr.events) if (e.type === 'text' && (nm === 'EVENTS' || e.meta === 6 || /^\[?(section|prc)[ _]/i.test(e.text))) addGlobalEvent(raw, e.tick, e.text);
    const inst = PARTS[nm]; if (inst && !raw.tracks[inst]) { const t = readPart(tr, raw, forced, snap); if (Object.keys(t).length) raw.tracks[inst] = t; }
  });
  if (!raw.tracks.guitar && m.tracks.length <= 2) for (const tr of m.tracks) if (tr.events.some(e => e.type === 'on' && e.note >= 96 && e.note <= 100)) { const t = readPart(tr, raw, forced, snap); if (Object.keys(t).length) { raw.tracks.guitar = t; break; } } // unnamed single track (format 0)
  return raw;
}
function readPart(tr, raw, forcedStar, snap) {
  const enhanced = tr.events.some(e => e.type === 'text' && /^\[?ENHANCED_OPENS\]?$/i.test(e.text.trim())), open = new Map(), spans = [], sys = [], live = new Map();
  for (const e of tr.events) {
    if (e.type === 'on') { if (open.has(e.note)) spans.push({ note: e.note, tick: open.get(e.note), end: e.tick }); open.set(e.note, e.tick); }
    else if (e.type === 'off') { const s = open.get(e.note); if (s !== undefined) { spans.push({ note: e.note, tick: s, end: e.tick }); open.delete(e.note); } }
    else if (e.type === 'sysex') { const d = e.data; if (d[0] === 0x50 && d[1] === 0x53 && d[2] === 0 && d[3] === 0) for (const df of d[4] === 0xff ? SX : [SX[d[4]]]) { const k = df + d[5]; if (d[6]) live.set(k, e.tick); else if (live.has(k)) { sys.push({ diff: df, mod: d[5], tick: live.get(k), end: e.tick }); live.delete(k); } } }
  }
  const by = (n) => spans.filter(s => s.note === n), star116 = by(116), star103 = by(103), taps = by(104);
  const starSrc = forcedStar === 103 ? star103 : star116.length || forcedStar === 116 ? star116 : star103, solos = starSrc === star103 ? [] : star103, out = {};
  for (const [diff, base] of Object.entries(BASE)) {
    const t = newTrack(), notes = spans.filter(s => s.note >= base - (enhanced ? 1 : 0) && s.note <= base + 4).sort((a, b) => a.tick - b.tick); if (!notes.length) continue;
    let at = -1e9; for (const s of notes) { if (s.tick - at > snap) at = s.tick; const n = t.at(at); n.lens.push(s.end - s.tick); if (s.note === base - 1) n.open = true; else n.lanes |= 1 << (s.note - base); raw.endTick = Math.max(raw.endTick, s.end); }
    for (const s of starSrc) t.star.push({ tick: s.tick, len: s.end - s.tick }); for (const s of solos) t.solo.push({ tick: s.tick, len: s.end - s.tick });
    const d = t.done(), mark = (list, fn, incl) => { for (const s of list) for (const n of d.notes) { if (n.tick < s.tick) continue; if (n.tick > s.end || (n.tick === s.end && !incl && s.end > s.tick)) break; fn(n); } };
    mark(by(base + 5), n => { n.hopo = true; }); mark(by(base + 6), n => { n.strum = true; }); mark(taps, n => { n.tap = true; });
    mark(sys.filter(s => s.diff === diff && s.mod === 4), n => { n.tap = true; }, true); mark(sys.filter(s => s.diff === diff && s.mod === 1), n => { n.open = true; n.lanes = 0; });
    out[diff] = d;
  }
  return out;
}
