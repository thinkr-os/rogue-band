import { bisect, clamp } from '../../core/math.js';
import { rateTracks } from '../chart/rating.js';
import { fillDifficulties, reduceNotes, trimSustains } from '../chart/reduce.js';
/**
 * Score notation. A line is bars separated by "|"; the number of tokens in a bar sets its grid (4 = quarters, 12 = triplets,
 * 16 = sixteenths...). Tokens:
 *   .            silence            -            hold the previous note
 *   PITCH[:flags][/LANES[level][~ or %]]
 * PITCH  E2, F#3, Bb4 or stacked E3+G3+B3.  flags: 5 power chord, f root+fifth, o octave, M/n major/minor triad, m palm mute,
 *   h hammer-on/pull-off, t tap, s slide in, b1..b3 bend up by n semitones, v vibrato, p pinch harmonic, x dead, z tremolo, ! accent, w weak
 * LANES  what the player sees on Expert (G R Y B O, several = chord, P = open). level 1..5 = easiest difficulty that still has the
 *   note (1 beginner .. 5 expert only, default 5). ~ forces a sustain, % makes a Shred Roll. No LANES = not charted.
 * So the rhythm of all five charts is authored by hand next to the performance, and can never drift from it.
 */
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, LANE = { G: 1, R: 2, Y: 4, B: 8, O: 16, P: 0 };
export const pitch = (s) => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw new Error('bad pitch ' + s); return STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; };
const TOKEN = /^([A-G][#b]?\d(?:\+[A-G][#b]?\d)*)(?::([a-zA-Z0-9!]+))?(?:\/([GRYBOP]+)([1-5])?([~%])?)?$/;
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], phrygianDominant: [0, 1, 4, 5, 7, 8, 10] }, NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** A second guitar: moves every pitch of a line by diatonic steps and drops the lanes. */
export const harmony = (line, tonic, scale, steps) => line.replace(/\/[GRYBOP]+[1-5]?[~%]?/g, '').replace(/[A-G][#b]?\d/g, (p) => { const root = pitch(tonic + '0') % 12, sc = SCALES[scale], m = pitch(p) - root; let o = Math.floor(m / 12), k = sc.findIndex((x, i) => m - o * 12 < (sc[i + 1] ?? 12)); const off = m - o * 12 - sc[k]; k += steps; o += Math.floor(k / 7); k = ((k % 7) + 7) % 7; const n = root + o * 12 + sc[k] + off; return NAMES[n % 12] + (Math.floor(n / 12) - 1); });
export const rep = (s, n) => Array(n).fill(s).join(' | ');

export class Score {
  constructor({ bpm, bpb = 4, t0 = .05, trem = 6 }) { Object.assign(this, { bpm, bpb, t0, trem }); this.parts = {}; this.drums = []; this.marks = []; this.cues = []; this.phraseList = []; this.chart = []; this.shouts = []; this.bars = 0; }
  time(beat) { return this.t0 + beat * 60 / this.bpm; }
  beat(bar, b = 0) { return bar * this.bpb + b; }
  /** Appends a section; returns its first bar. */
  section(name, kind, bars, energy) { const at = this.bars; this.marks.push({ bar: at, bars, name, kind, energy }); this.bars += bars; return at; }
  cue(bar, type, strength = 1, b = 0) { this.cues.push({ beat: this.beat(bar, b), type, strength }); return this; }
  star(...spans) { for (const [bar, bars] of spans) this.phraseList.push({ a: this.beat(bar), b: this.beat(bar + bars) }); return this; }
  #tokens(line, bar, fn) {
    line.trim().split('|').forEach((seg, i) => { const tk = seg.trim().split(/\s+/).filter(Boolean), n = tk.length || 1, st = this.bpb / n; if (![1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48].includes(n)) throw new Error(`bar ${i + 1} has ${n} tokens: ${seg}`); tk.forEach((t, k) => fn(t, this.beat(bar + i) + k * st, st)); });
  }
  /** Writes a line for a part. opts: tr transpose, vel, charted=false to hide lanes, legatoGap */
  play(part, bar, line, { tr = 0, vel = 1, charted = true } = {}) {
    const ev = this.parts[part] ??= []; let cur = null;
    this.#tokens(line, bar, (t, beat, st) => {
      if (t === '-') { if (cur) cur.len += st; return; } if (t === '.') { cur = null; return; }
      const m = TOKEN.exec(t); if (!m) throw new Error(`bad token "${t}" in ${part}`); const f = new Set((m[2] || '').match(/b\d|./g) || []), base = m[1].split('+').map(p => pitch(p) + tr); let notes = base; const r = base[0];
      if (f.has('5')) notes = [r, r + 7, r + 12]; else if (f.has('f')) notes = [r, r + 7]; else if (f.has('o')) notes = [r, r + 12]; else if (f.has('M')) notes = [r, r + 4, r + 7]; else if (f.has('n')) notes = [r, r + 3, r + 7];
      const bend = [...f].find(x => /^b\d/.test(x)); cur = { beat, len: st, notes, f, bend: bend ? +bend[1] : 0, vel: vel * (f.has('!') ? 1.15 : f.has('w') ? .7 : 1) }; ev.push(cur);
      if (m[3] && charted) { let lanes = 0; for (const c of m[3]) lanes |= LANE[c]; this.chart.push({ ev: cur, lanes, level: +(m[4] || 5), force: m[5] || '' }); }
    }); return this;
  }
  /** Moves held notes of a harmony line that sit a semitone from a chord tone onto that tone. */
  fit(part, by) {
    const chords = by.flatMap(k => this.parts[k] || []); for (const e of this.parts[part] || []) { if (e.len < .9) continue; const pcs = new Set(chords.filter(c => c.beat < e.beat + e.len * .6 && c.beat + c.len > e.beat + .01).flatMap(c => c.f.has('5') ? c.notes.slice(0, 2) : c.notes).map(n => n % 12)); e.notes = e.notes.map(n => pcs.has(n % 12) ? n : pcs.has((n + 11) % 12) ? n - 1 : pcs.has((n + 1) % 12) ? n + 1 : n); } return this;
  }
  /** rows: {kick:'x..|x..', snare:...}; x normal, X accent, o soft, g ghost; bars separated by |, any grid per bar */
  beatLine(bar, rows, times = 1, vel = 1) {
    const V = { x: .86, X: 1, o: .6, g: .42 }; for (let k = 0; k < times; k++) for (const [d, row] of Object.entries(rows)) { const segs = row.replace(/\s+/g, '').split('|'); segs.forEach((s, i) => { for (let j = 0; j < s.length; j++) if (V[s[j]]) this.drums.push({ beat: this.beat(bar + k * segs.length + i, j * this.bpb / s.length), d, v: V[s[j]] * vel }); }); } return this;
  }
  hit(bar, b, d, v = 1, len) { this.drums.push({ beat: this.beat(bar, b), d, v, len }); return this; }
  shout(bar, line) { this.#tokens(line, bar, (t, beat) => { if (t !== '.' && t !== '-') this.shouts.push({ beat, v: t === 'x' ? .8 : 1 }); }); return this; }
  get duration() { return this.time(this.beat(this.bars)) + 2.6; }

  /** The Chart for the player: five difficulties from the authored levels, plus a bass chart. */
  toChart(songId) {
    const beats = []; for (let i = 0; ; i++) { const t = this.time(i); if (t > this.duration) break; beats.push(+t.toFixed(5)); }
    const all = this.chart.slice().sort((a, b) => a.ev.beat - b.ev.beat || a.level - b.level).filter((c, i, l) => !i || c.ev.beat - l[i - 1].ev.beat > 1e-6), guitar = {}, r4 = (x) => +x.toFixed(4); this.#fillHoles(all);
    ['beginner', 'easy', 'medium', 'hard', 'expert'].forEach((d, i) => { guitar[d] = this.#level(all.filter(c => c.level <= i + 1), i, r4); });
    const sections = this.marks.map(m => ({ t: r4(m.bar ? this.time(this.beat(m.bar)) : 0), end: r4(this.time(this.beat(m.bar + m.bars))), name: m.name, kind: m.kind, energy: m.energy })); sections.at(-1).end = r4(this.duration);
    const hop = .1, values = []; const onset = new Float32Array(Math.ceil(this.duration / hop) + 1); for (const h of this.drums) onset[Math.min(onset.length - 1, Math.floor(this.time(h.beat) / hop))] += h.v;
    for (let i = 0; i * hop < this.duration; i++) { const t = i * hop, j = Math.max(0, bisect(sections, t, s => s.t)), s = sections[j], nx = sections[j + 1], k = s.kind === 'build' ? (t - s.t) / (s.end - s.t) : 0; let e = s.energy + k * ((nx?.energy ?? s.energy) - s.energy) * .8; const b = (t - this.t0) * this.bpm / 60, ph = b - Math.floor(b); e *= .86 + .14 * Math.exp(-ph * 4) + .05 * Math.min(1, onset[i]); if (t > this.time(this.beat(this.bars))) e *= Math.exp(-(t - this.time(this.beat(this.bars))) * 1.6); values.push(+clamp(e).toFixed(3)); }
    const phrases = this.phraseList.sort((a, b) => a.a - b.a).map(p => ({ t: r4(this.time(p.a) - .02), end: r4(this.time(p.b) - .03) })), cues = this.cues.sort((a, b) => a.beat - b.beat).map(c => ({ t: r4(this.time(c.beat)), type: c.type, strength: c.strength }));
    const tracks = { guitar }, bass = this.parts.bass || this.parts.sub; if (bass) tracks.bass = this.#bassChart(bass, beats, r4);
    return { version: 1, songId, source: 'demo', duration: r4(this.duration), tempo: { bpm: this.bpm, beats, beatsPerBar: this.bpb, firstDownbeat: 0 }, sections, cues, energy: { hop, values }, phrases, tracks, rating: rateTracks(guitar) };
  }
  /** Where a passage was only written for the harder levels, the notes on its strong beats are lent to the easier ones. */
  #fillHoles(all) {
    [[4, 2], [4, 1], [3, 1], [2, .5]].forEach(([hole, space], i) => {
      let a = -1, k = 0; const fill = (from, to) => { if (to - from <= hole) return; let best = null, score = 0; for (const c of all) { const b = c.ev.beat; if (c.level <= i + 1 || b < from + space - 1e-6 || b > to - space + 1e-6) continue; const on = (g) => Math.abs(b / g - Math.round(b / g)) < 1e-6, v = (on(4) ? 3 : on(2) ? 2 : on(1) ? 1 : on(.5) && i > 1 ? .4 : 0); if (!v) continue; const w = v + Math.min(1, c.ev.len / 4) - Math.abs(b - (from + to) / 2) / (to - from); if (w > score || !best) { best = c; score = w; } } if (!best) return; best.level = i + 1; fill(from, best.ev.beat); fill(best.ev.beat, to); };
      const own = all.filter(c => c.level <= i + 1).map(c => c.ev.beat); for (; k < own.length; k++) { fill(a, own[k]); a = own[k]; } fill(a, this.beat(this.bars));
    });
  }
  #level(list, i, r4) {
    const top = [2, 2, 3, 4, 4][i], out = []; let pHi = -1, pD = -1;
    for (const c of list) {
      const { ev } = c, t = this.time(ev.beat), secs = ev.len * 60 / this.bpm; let lanes = c.lanes; const b = []; for (let l = 0; l < 5; l++) if (lanes >> l & 1) b.push(l);
      if (i < 3) { // fewer lanes: squeeze, but keep every melodic step visible as a step
        if (!b.length) lanes = i < 2 ? 1 : 0; else { const lead = b[0]; let d = Math.min(top, i === 2 ? (lead === 4 ? 3 : lead === 3 && b.length === 1 ? 3 : lead) : [0, 1, 1, 2, 2][lead]); if (pHi >= 0 && lead !== pHi && d === pD) d = Math.max(0, Math.min(top, d + Math.sign(lead - pHi))); lanes = 1 << d; if (b.length > 1 && i > 0 && (i === 2 || c.level <= 1)) { const e = d < top ? d + 1 : d - 1; lanes |= 1 << e; } pHi = lead; pD = d; }
      }
      const sus = c.force === '~' || secs >= .42 && ev.len >= 1 && !ev.f.has('m'); let kind = c.force === '%' ? 3 : 0, dur = sus || kind === 3 ? secs - Math.min(.1, secs * .2) : 0; const p = out.at(-1), gap = p ? t - p.t : 9, single = !(lanes & (lanes - 1));
      if (!kind && i >= 3 && p && gap < .3 && lanes !== p.lanes && single && p.kind !== 3) kind = ev.f.has('t') ? 2 : ev.f.has('h') ? 1 : 0; if (kind === 3 && i < 2) { kind = 0; }
      out.push({ t: r4(t), dur: r4(dur), lanes, kind });
    }
    return trimSustains(out, .045, .12);
  }
  /** Bass follows the bass line: lanes track the contour inside each two-bar window. */
  #bassChart(ev, beats, r4) {
    const src = ev.filter(e => !e.f.has('w')).sort((a, b) => a.beat - b.beat), out = []; const win = (b) => Math.floor(b / (this.bpb * 2)); let w = -1, map = null;
    src.forEach((e, i) => { if (win(e.beat) !== w) { w = win(e.beat); const u = [...new Set(src.filter(x => win(x.beat) === w).map(x => x.notes[0]))].sort((a, b) => a - b); map = new Map(u.map((n, k) => [n, u.length <= 5 ? k + (u.length <= 2 ? 1 : u.length === 3 ? 1 : 0) : Math.round(k * 4 / (u.length - 1))])); } const t = this.time(e.beat), secs = e.len * 60 / this.bpm; if (i && t - out.at(-1).t < .09) return; out.push({ t: r4(t), dur: secs > .5 ? r4(secs - .1) : 0, lanes: 1 << map.get(e.notes[0]), kind: 0 }); });
    const g = { expert: trimSustains(out, .045, .12) }; for (const d of ['hard', 'medium', 'easy', 'beginner']) g[d] = reduceNotes(g.expert, beats, d, 'expert'); return fillDifficulties(g, beats);
  }
}
