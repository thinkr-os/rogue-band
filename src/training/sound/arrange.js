import { hash, rng } from '../../core/rng.js';
import { FILLS, STYLES, styleOf } from './styles.js';
import { at, chordsOf, eventsOf, feelOf, keyOf, roleOf, slotBeat } from './theory.js';

const VEL = { X: 1, x: .86, o: .6, g: .42 }, FILL_DRUM = { s: ['snare', .84], S: ['snare', 1], g: ['ghost', .5], 1: ['tom1', .9], 2: ['tom2', .92], 3: ['tom3', .95], k: ['kick', .9], c: ['clap', .9], h: ['hat', .8], o: ['ohat', .8] };
/** Which beat of a 4/4 pattern each beat of another meter borrows. */
const METER = { 1: [0], 2: [0, 1], 3: [0, 2, 3], 4: [0, 1, 2, 3], 5: [0, 1, 2, 2, 3], 6: [0, 2, 3, 0, 2, 3], 7: [0, 1, 2, 3, 0, 2, 3] }, beatMap = (n) => METER[n] || Array.from({ length: n }, (_, i) => i % 4);
/** Energy of consecutive scenes. A scene is about eight bars; the band never sits still for longer than that. */
const ARC = [2, 3, 1, 2, 3, 2, 0, 3, 2, 1, 3, 2];

/**
 * Decides what the band does for each pass of a riff: groove, crash, fill, who plays. Remembers what it did, so repeats of the same riff keep
 * moving, fills come every four to eight bars and nothing comes twice in a row. Runs on the main thread; costs microseconds.
 */
export class Bandleader {
  /** One more bar of what is going on, for when the next riff is not here yet. */
  vamp(riff, { bpm, bare = false }) { const style = styleOf(riff.style), grid = feelOf(riff).trip ? 12 : 16; if (!this.scene || this.scene.style !== style || this.scene.grid !== grid) this.#newScene(style, grid, bpm, 1); return { style, groove: bare ? this.#quiet(style, grid, bpm) : this.scene.groove, e: Math.max(1, Math.min(2, this.scene.e)), crash: null, fill: null, bass: this.scene.bass, comp: this.scene.comp, extras: [], seed: 7, call: false }; }
  constructor(seed = 1) { this.r = rng(seed); this.last = null; this.scene = null; this.arc = this.r.int(0, 2); this.sinceFill = 0; this.used = []; this.seen = {}; }
  #fresh(n, slot) { const was = this.seen[slot]; let k = this.r.int(0, n - 1); if (n > 1 && k === was) k = (k + 1 + this.r.int(0, n - 2)) % n; return this.seen[slot] = k; }
  #groove(style, grid, bpm, want) { const all = STYLES[style].grooves.map((g, i) => ({ ...g, i })).filter(g => g.g === grid && (!g.bpm || bpm >= g.bpm[0] && bpm <= g.bpm[1])), best = Math.min(...all.map(g => Math.abs(g.e - want))), pool = all.filter(g => Math.abs(g.e - want) === best), rest = pool.filter(g => !this.used.includes(style + g.i)); const g = this.r.pick(rest.length ? rest : pool); this.used.push(style + g.i); if (this.used.length > 3) this.used.shift(); return g.i; }
  #newScene(style, grid, bpm, e) { const st = STYLES[style]; this.scene = { style, grid, bpm, e, groove: this.#groove(style, grid, bpm, e), bars: 0, len: this.r.pick([8, 8, 8, 12]), bass: this.#fresh(3, 'bass'), comp: this.#fresh(3, 'comp'), extras: (st.extras || []).map((x, i) => e >= x.from && this.r() < x.chance ? i : -1).filter(i => i >= 0) }; }
  /**
   * @param {object} riff  @param {{bpm:number, kind:'listen'|'play'|'song', last?:boolean}} o  last = another riff or another round follows, so a fill is welcome
   * @returns {{bridge:null|{kind:'count'|'turn', bars:number}, dir:object}}
   */
  direct(riff, { bpm, kind = 'play' }) {
    const song = kind === 'song', style = song ? this.last?.style || styleOf(riff.style) : styleOf(riff.style), feel = feelOf(riff), grid = feel.trip ? 12 : 16, L = this.last, jump = L && Math.abs(bpm / L.bpm - 1) > (style === L.style && !song ? .145 : .07), r = this.r;   // a step up in the same groove just happens on the bar line; a new tempo or another band gets a bar to announce itself
    const changed = !L || jump || !song && !L.song && riff.key !== L.key || style !== L.style || grid !== L.grid || song !== L.song || riff.beatsPerBar !== L.bpb, bar = riff.beatsPerBar * 60 / bpm;
    const bridge = !L ? { kind: 'count', bars: bar < 1.7 ? 2 : 1 } : changed && !(song && L.song && !jump) ? { kind: 'turn', bars: 1 } : null;
    if (!this.scene || this.scene.style !== style || this.scene.grid !== grid) this.#newScene(style, grid, bpm, 2); else if (this.scene.bars >= this.scene.len || STYLES[style].grooves[this.scene.groove].bpm && changed) { let e = ARC[this.arc = (this.arc + 1) % ARC.length]; if (e === this.scene.e) e = ARC[this.arc = (this.arc + 1) % ARC.length]; this.#newScene(style, grid, bpm, e); }
    const s = this.scene, e = kind === 'listen' ? Math.min(1, s.e) : s.e, groove = kind === 'listen' ? this.#quiet(style, grid, bpm) : s.groove, since = this.sinceFill + riff.bars; let fill = null;
    if (since >= 4 || kind === 'listen') { const size = kind === 'listen' ? 1 : riff.bars === 1 ? 1 : since >= 8 ? r.pick([2, 2, 4]) : r.pick([1, 1, 2]), beats = Math.min(size, riff.beatsPerBar), fam = FILLS[STYLES[style].fills][grid], n = fam[beats] ? beats : beats === 3 ? 2 : 1; fill = { beats: n, line: this.#fresh(fam[n].length, 'fill' + style + grid + n) }; }
    const crash = !L || this.fillWas || changed ? r.pick(['crash', 'crash', 'crash2']) : s.bars === 0 && e >= 2 ? 'crash2' : null;
    if (!song) s.bars += riff.bars; this.sinceFill = fill ? 0 : since; this.fillWas = !!fill; this.last = { style, grid, bpm, song, key: riff.key, bpb: riff.beatsPerBar };
    return { bridge: bridge && { ...bridge, line: this.#fresh(3, 'pick') }, dir: { style, groove, e, crash: e === 0 && !this.fillWas ? null : crash, fill, bass: s.bass, comp: s.comp, extras: kind === 'listen' ? [] : s.extras, seed: r.int(1, 1e6), call: kind === 'listen' } };
  }
  #quiet(style, grid, bpm) { const key = 'q' + style + grid; if (this.scene.quiet !== undefined && this.scene.quietKey === key) return this.scene.quiet; this.scene.quietKey = key; return this.scene.quiet = this.#groove(style, grid, bpm, 1); }
}

/** Lines a pattern letter by letter over the bars of any meter. fn(char, beat, slotLength in beats, bar, slot) */
function each(row, bars, bpb, feel, fn) {
  const segs = row.split('|'), map = beatMap(bpb); for (let b = 0; b < bars; b++) { const s = segs[b % segs.length], per = s.length / 4; for (let k = 0; k < bpb; k++) for (let j = 0; j < per; j++) { const c = s[map[k] * per + j], beat = b * bpb + k + (per === 4 ? slotBeat(j, 4, feel) : j / per), next = per === 4 ? j === 3 ? 1 : slotBeat(j + 1, 4, feel) : (j + 1) / per; fn(c, beat, b * bpb + k + next - beat, b, (b * bpb + k) * per + j); } }
}

function drums(job, ev, feel, role) {
  const { riff, bpm, dir } = job, st = STYLES[dir.style], groove = st.grooves[dir.groove] || st.grooves[0], per = feel.trip ? 3 : 4, bpb = riff.beatsPerBar, bars = riff.bars, total = bars * bpb, rnd = rng(dir.seed), hits = [], r = { ...groove.r }, rows = groove.g === 12 !== feel.trip ? (feel.trip ? st.grooves.find(g => g.g === 12) : st.grooves.find(g => g.g === 16)).r : r;
  const stop = dir.fill ? total - dir.fill.beats : total, add = (beat, d, v) => hits.push({ beat, d, v });
  // where the riff leans, on the grid of the drums
  const lean = new Map(); for (const e of ev) { const s = Math.round(e.beat * per - 1e-6), slot = Math.max(0, Math.abs(slotBeat(s, per === 3 ? 3 : 4, feel) - e.beat) < .12 ? s : Math.floor(e.beat * per)); lean.set(slot, Math.max(lean.get(slot) || 0, e.accent)); }
  const busy = (s) => { for (let k = -2; k <= 2; k++) if (lean.has(s + k)) return true; return false; }, snare = new Set(); for (const k of ['snare', 'rim', 'clap']) if (rows[k]) each(rows[k], bars, bpb, feel, (c, b, l, n, s) => { if (VEL[c] && rows[k].split('|')[0].length === per * 4) snare.add(s); });
  for (const [d, row] of Object.entries(rows)) if (d !== 'kick') each(row, bars, bpb, feel, (c, beat) => { if (VEL[c] && beat < stop - 1e-6) add(beat, d, VEL[c] * (d === 'hat' || d === 'shaker' ? .9 + .18 * rnd() : 1)); });
  // kick: the pattern is the skeleton, the riff decides the rest. It never fights a busy riff and lands with every hard accent.
  const kick = new Map(), skel = rows.kick || '.'.repeat(per * 4); each(skel, bars, bpb, feel, (c, beat, l, b, s) => { if (skel.split('|')[0].length !== per * 4) { if (VEL[c]) kick.set(beat, VEL[c]); return; } const v = VEL[c] || 0, a = lean.get(s) || 0; if (s % per === 0 ? v : v && (a > 0 || !busy(s) || st.lock > 1 || rnd() < .15)) kick.set(beat, v); else if (!v && a >= st.lock && dir.e > 0 && !snare.has(s)) kick.set(beat, .8 + .15 * a); });
  const beats = [...kick.keys()].sort((a, b) => a - b), tight = st.dense ? .07 : .13; let prev = -9; for (const b of beats) { if (b >= stop - 1e-6 && b - Math.floor(b) > 1e-6) continue; if ((b - prev) * 60 / bpm < tight) continue; prev = b; add(b, 'kick', kick.get(b)); }
  // one or two big stabs with the riff: a hard off-beat accent with air behind it
  if (dir.e >= 2 && !st.fills.startsWith('hip')) for (const e of ev) if (e.accent >= .72 && e.gap >= .99 && Math.abs(e.beat - Math.round(e.beat)) > .1 && e.beat < stop) { add(e.beat, dir.style === 'thrash' || dir.style === 'metal' || dir.style === 'trapmetal' ? 'china' : 'crash2', .7); if (![...kick.keys()].some(k => Math.abs(k - e.beat) < .1)) add(e.beat, 'kick', .9); }
  if (dir.crash) { add(0, dir.crash, .95); if (!kick.has(0)) add(0, 'kick', 1); }
  if (dir.fill) { const line = FILLS[st.fills][feel.trip ? 12 : 16][dir.fill.beats][dir.fill.line] || ''; fillLine(line, stop, dir.fill.beats, feel, rnd, hits); }
  return hits;
}
function fillLine(line, from, beats, feel, rnd, hits) {
  const per = line.length / beats; for (let j = 0; j < line.length; j++) { const c = line[j], k = Math.floor(j / per), beat = from + k + (per === 4 ? slotBeat(j % 4, 4, feel) : (j % per) / per), ramp = .82 + .18 * j / line.length; if (c === 'b') { hits.push({ beat, d: 'kick', v: .95 }, { beat, d: 'snare', v: .95 }); } else if (c === 'x') hits.push({ beat, d: 'kick', v: 1 }, { beat, d: 'crash', v: .8 }); else if (FILL_DRUM[c]) hits.push({ beat, d: FILL_DRUM[c][0], v: FILL_DRUM[c][1] * ramp * (.94 + .1 * rnd()) }); }
}

const F = { m: new Set(['m']), none: new Set(), x: new Set(['x']) }, scaleStep = (key, root, up) => { const i = key.scale.indexOf(((root - key.root) % 12 + 12) % 12), j = (i < 0 ? 0 : i) + up; return ((key.scale[j % 7] + key.root - root) % 12 + 12) % 12; };
/** Reads a bass or guitar line over the chords. pick(letter, chord) -> {notes, f, vel} */
function line(row, riff, feel, chords, pick) {
  const out = []; let cur = null; const bpb = riff.beatsPerBar; each(row, riff.bars, bpb, feel, (c, beat, len, b) => { if (c === '-') { if (cur) cur.len += len; return; } cur = null; if (c === '.') return; const n = pick(c, chords[b], b); if (n) out.push(cur = { beat, len, bend: 0, vel: 1, f: F.none, ...n }); }); return out;
}
const triad = (c, lo) => [0, c.minor ? 3 : 4, 7].map(i => at(c.root + i, lo)).sort((a, b) => a - b);

function bass(job, S, ev, feel, chords, role, key) {
  const { riff, dir } = job, st = STYLES[dir.style], B = st.bass, total = riff.bars * riff.beatsPerBar, stop = dir.fill && dir.fill.beats > 1 ? total - dir.fill.beats + .5 : total, fold = (m) => { while (m > 45) m -= 12; while (m < 28) m += 12; return m; };
  const at0 = (beat) => { let e = null; for (const x of ev) if (x.beat <= beat + .03 && x.p[0] < 57 && beat - x.beat < 1.5) e = x; return e && role === 'riff' ? fold(e.p[0] - 12) : at(chords[Math.min(chords.length - 1, Math.floor(beat / riff.beatsPerBar))].root, 28); };
  if (B.follow === 'kick') { // 808: rings from kick to kick, on the riff's own root
    const ks = [...new Set([...S.drums.filter(h => h.d === 'kick' && h.beat < stop).map(h => h.beat), ...(role === 'riff' ? ev.filter(e => e.accent >= .5 && e.gap >= .4 && e.beat < stop).map(e => e.beat) : [])])].sort((a, b) => a - b).filter((b, i, l) => !i || b - l[i - 1] > .12), out = []; let was = -9;
    for (let i = 0; i < ks.length; i++) { const b = ks[i], n = at0(b), next = ks[i + 1] ?? total; if (b - was < .23) continue; was = b; const len = Math.min(next - b, 2.2) * (next - b > .6 ? .94 : .9), slide = i % 5 === 3 && len > .9 ? at0(next) : 0; out.push({ beat: b, len, notes: slide && slide !== n ? [n, slide] : [n], vel: b % 1 < .01 ? 1 : .9, f: F.none }); } return out;
  }
  if (role === 'riff' && !B.always && ev.length) { // the bass doubles the riff an octave down; very dense runs are thinned so the low end stays readable
    const out = [], q = 60 / job.bpm; let was = -9; for (const e of ev) { if ((e.beat - was) * q < .1 && e.accent < .55) continue; was = e.beat; const ring = e.dur || Math.min(e.gap, .9 / q); out.push({ beat: e.beat, len: Math.max(.05 / q, ring * .94), notes: [fold(e.p[0] - 12)], vel: .82 + .25 * e.accent, f: e.gap * q < .2 && e.p.length === 1 ? F.m : F.none, bend: 0 }); }
    if (out.length > 2 || riff.bars < 2) return out;
  }
  const rows = B.lines[feel.trip ? 12 : 16], out = line(rows[(dir.call ? 0 : dir.bass) % rows.length], riff, feel, chords, (c, ch, b) => { const lo = 28, r = at(ch.root, lo), nx = chords[b + 1] || chords[0]; return c === 'R' ? { notes: [r] } : c === 'r' ? { notes: [r], vel: .72 } : c === 'o' ? { notes: [r + 12], vel: .85 } : c === 'O' ? { notes: [r + 12] } : c === '5' ? { notes: [nx.root === ch.root ? r + 7 : r + 7], vel: .9 } : c === '7' ? { notes: [r + scaleStep(key, ch.root, 6)], vel: .9 } : c === 'm' ? { notes: [r], vel: .6, f: F.m } : null; }).filter(e => e.beat < stop);
  // lean on the melody's accents where the line leaves room
  if (st.lock < 1) for (const e of ev) if (e.accent > .7 && e.beat < stop && !out.some(o => o.beat <= e.beat + .05 && o.beat + o.len > e.beat - .05)) { const r = at(chords[Math.min(chords.length - 1, Math.floor(e.beat / riff.beatsPerBar))].root, 28), next = out.find(o => o.beat > e.beat); out.push({ beat: e.beat, len: Math.min(.5, (next?.beat ?? total) - e.beat) * .9, notes: [r], vel: .95, f: F.none, bend: 0 }); }
  return out.sort((a, b) => a.beat - b.beat);
}

function players(job, S, ev, feel, chords, role, key, tracks) {
  const { riff, dir } = job, st = STYLES[dir.style], C = st.comp, total = riff.bars * riff.beatsPerBar, stop = dir.fill?.beats > 1 ? total - dir.fill.beats + (dir.fill.beats > 2 ? 0 : .5) : total, rnd = rng(dir.seed + 7), g = feel.trip ? 12 : 16;
  if (C && !dir.call && (C.role === role || C.role === 'both' && dir.e >= 2) && dir.e >= 1) {
    const row = C.lines[g][dir.comp % C.lines[g].length]; S.parts.comp = line(row, riff, feel, chords, (c, ch) => { if (C.chord === 'high') { const v = triad(ch, 58), p = c === 'm' ? { vel: .4, len: .09 } : { vel: .85 }; return { notes: v, ...p }; } const r = at(ch.root, 40), p = [r, r + 7, r + 12]; return c === 'R' ? { notes: p } : c === 'r' ? { notes: p, vel: .84 } : c === 'm' ? { notes: [r, r + 7], f: F.m, vel: .85 } : null; }).filter(e => e.beat < stop).map(e => C.chord === 'high' ? { ...e, len: Math.min(e.len, .22) } : { ...e, len: Math.min(e.len, e.f.has('m') ? .3 : 9) });
    if (S.parts.comp.length) tracks.push({ kind: C.track.kind, part: 'comp', ...C.track });
  }
  for (const i of dir.extras) {
    const x = st.extras[i]; if (!x) continue; let ns = [];
    if (x.part === 'pad' && x.stabs) for (let b = 0; b < riff.bars; b++) for (const k of [.5, 1.5, 2.5, 3.5]) { if (k < riff.beatsPerBar && rnd() < .7) ns.push({ beat: b * riff.beatsPerBar + k, len: .2, notes: triad(chords[b], 57), vel: .9, f: F.none }); }
    else if (x.part === 'pad') for (let b = 0; b < riff.bars; b++) { const l = ns.at(-1), v = triad(chords[b], 53), bpb = riff.beatsPerBar; if (l && l.notes.join() === v.join()) l.len += bpb; else ns.push({ beat: b * bpb, len: bpb, notes: v, vel: 1, f: F.none }); }
    else if (x.part === 'arp') { const per = g === 12 ? 3 : 4, up = [0, 1, 2, 3, 2, 1]; for (let j = 0; j < total * per; j++) { const c = chords[Math.floor(j / per / riff.beatsPerBar)], v = [...triad(c, 60), at(c.root, 60) + 12].sort((a, b) => a - b); ns.push({ beat: slotBeat(j, per, feel), len: .8 / per, notes: [v[up[j % 6]] + 12 * (j % 8 === 7 ? 1 : 0)], vel: j % per ? .75 : 1, f: F.none }); } }
    else if (x.part === 'bell') { const pat = rnd() < .5 ? '1.2.3.2.4.3.2.1.' : '4...3...2...3.1.'; each(g === 12 ? '1.2.3.2.3.1.' : pat, riff.bars, riff.beatsPerBar, feel, (c, beat, len, b) => { const k = +c; if (k) { const v = [...triad(chords[b], 72), at(chords[b].root, 72) + 12]; ns.push({ beat, len: len * 1.8, notes: [v[k - 1]], vel: beat % 1 < .01 ? .9 : .7, f: F.none }); } }); }
    if (!ns.length) continue; S.parts[x.part] = ns.filter(n => n.beat < total); tracks.push(x.track);
  }
}

/** Bars without the player: the count at the start, the turn into another tempo or style, the last chord. */
function bridge(job, S, tracks) {
  const { bpm, dir, bridge: b } = job, st = STYLES[dir.style], bars = b.bars, bpb = job.riff.beatsPerBar, total = bars * bpb, feel = feelOf(job.riff), rnd = rng(dir.seed), key = keyOf(job.riff), pick = FILLS[st.fills][feel.trip ? 12 : 16][1].filter(l => l.replaceAll('.', '').length > 1), ln = pick[b.line % pick.length], loud = b.kind === 'count' ? 2.1 : 1.6, click = (beat, v = 1) => S.drums.push({ beat, d: 'rim', v: v * loud }, { beat, d: 'pedal', v: v * loud * .7 });
  if (b.kind === 'count') { for (let i = 0; i < total; i++) if (i >= total - bpb || i % 2 === 0) click(i, i >= total - bpb ? 1 : .9); if (!job.bare) fillLine(ln, total - 1, 1, feel, rnd, S.drums); return; }
  const end = b.kind === 'end'; S.drums.push({ beat: 0, d: 'crash', v: .9 }, { beat: 0, d: 'kick', v: 1 }); if (end) S.drums.push({ beat: 0, d: 'crash2', v: .8 }, { beat: 0, d: 'tom3', v: .8 }); else { for (let i = 1; i < total; i++) click(i, .95); for (let i = 0; i < total - 1; i++) S.drums.push({ beat: i + (feel.trip ? 2 / 3 : feel.swing8), d: 'hat', v: .55 }); fillLine(ln, total - 1, 1, feel, rnd, S.drums); } // the pulse of the new tempo is always there to hear
  if (job.bare) return;
  const r = at(key.root, 28), rest = end ? .2 : 1.1; S.parts.bass = [{ beat: 0, len: total - rest, notes: [r], vel: 1, f: F.none }]; tracks.push(st.bass.track.kind === 'bass' ? { ...st.bass.track, part: 'bass' } : st.bass.track); const g = at(key.root, 40); if (st.comp && st.comp.chord === 'power') { S.parts.comp = [{ beat: 0, len: total - rest - .1, notes: [g, g + 7, g + 12], vel: .95, f: F.none }]; tracks.push({ kind: st.comp.track.kind, part: 'comp', ...st.comp.track }); }
}

/**
 * Writes the backing for one pass of a riff.
 * job = {riff, bpm, dir, bridge?, bare?}, bare = drums alone, for joining on to a recording in whatever key that is. Returns what library/demo/band.js calls a Score (parts, drums, time) plus the tracks to render.
 */
export function arrange(job, { pre, tail }) {
  const { riff, bpm, dir } = job, st = STYLES[dir.style], bars = job.bridge ? job.bridge.bars : riff.bars, S = { bpm, trem: 4, parts: {}, drums: [], shouts: [], time: (beat) => pre + beat * 60 / bpm, duration: pre + bars * riff.beatsPerBar * 60 / bpm + tail }, tracks = [];
  if (job.bridge) bridge(job, S, tracks);
  else {
    const key = keyOf(riff), ev = eventsOf(riff, key), feel = feelOf(riff), role = roleOf(ev), chords = chordsOf(riff, ev, key, role); S.drums = drums(job, ev, feel, role); if (!job.bare) { S.parts.bass = bass(job, S, ev, feel, chords, role, key); tracks.push(st.bass.track.kind === 'bass' ? { ...st.bass.track, part: 'bass' } : st.bass.track); players(job, S, ev, feel, chords, role, key, tracks); } Object.assign(S, { key, ev, feel, role, chords });
  }
  // hands are not machines, but this band is tight: about a millisecond and a half
  const rnd = rng(dir.seed + 99), loose = { kick: .0012, snare: .0014, hat: .0022, ohat: .002, ride: .002, shaker: .003, ghost: .003 }; for (const h of S.drums) { h.t = S.time(h.beat) + (rnd() + rnd() - 1) * (loose[h.d] ?? .002); } S.drums.sort((a, b) => a.t - b.t);
  return { S, tracks, style: st };
}
export const riffKey = (riff) => hash(JSON.stringify([riff.bpm, riff.bars, riff.beatsPerBar, riff.swing, riff.key, riff.style, riff.notes.map(n => [Math.round(n.t * 1e4), Math.round(n.dur * 1e3), n.lanes, n.kind]), riff.pitches, riff.art])).toString(36);
