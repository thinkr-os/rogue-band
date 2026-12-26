/** What the band needs to know about a riff before it can join in: key, feel, accents and chords. Pure functions. */
export const MODES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], phrygianDominant: [0, 1, 4, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10], locrian: [0, 1, 3, 5, 6, 8, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11] };
const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, mod12 = (x) => ((Math.round(x) % 12) + 12) % 12, EPS = .035;
const modeOf = (s) => { const t = String(s).toLowerCase().replace(/[^a-z]/g, ''); return !t ? null : t.includes('phryg') ? t.includes('dom') ? 'phrygianDominant' : 'phrygian' : t.includes('dor') ? 'dorian' : t.includes('mixo') ? 'mixolydian' : t.includes('lyd') ? 'lydian' : t.includes('loc') ? 'locrian' : t.includes('harm') ? 'harmonicMinor' : /^maj|^dur|major/.test(t) ? 'major' : /^m|min|moll|blues|pent/.test(t) ? 'minor' : null; };

/** The pitches that sound for note i. Riffs without pitches (or with holes) get plain ones from their lanes, so nothing is ever silent. */
export function pitchesOf(riff, i, key) {
  const p = riff.pitches?.[i], ok = (Array.isArray(p) ? p : p == null ? [] : [p]).filter(m => m > 20 && m < 110); if (ok.length) return ok.slice(0, 6).sort((a, b) => a - b);
  const k = key || { root: 4, scale: MODES.minor }, penta = [0, 2, 3, 4, 6].map(d => k.scale[d]), base = 40 + mod12(k.root - 4), lanes = riff.notes[i].lanes & 31, out = []; for (let l = 0; l < 5; l++) if (lanes >> l & 1) out.push(base + 12 + penta[l]); return out.length ? out : [base];
}

/** Accepts 'E minor', 'F#m', 'Bb phrygian dominant', a pitch class, a MIDI note or {root|tonic, mode|scale}. Falls back to the notes. */
export function keyOf(riff) {
  let k = riff.key, root = null, mode = null; const letter = (s) => { const m = /^\s*([A-Ga-g])([#b♯♭]?)(.*)$/.exec(String(s)); if (!m) return; root = mod12(LETTER[m[1].toUpperCase()] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0)); return m[3]; };
  if (k && typeof k === 'object') { const r = k.root ?? k.tonic ?? k.note; if (typeof r === 'number') root = mod12(r); else if (r) letter(r); const s = k.mode ?? k.scale ?? k.name; if (Array.isArray(s) && s.length > 4) return { root: root ?? 4, mode: 'custom', scale: s.length === 7 ? s.map(mod12) : MODES[s.includes(3) || !s.includes(4) ? 'minor' : 'major'] }; mode = modeOf(s ?? ''); }
  else if (typeof k === 'number') root = mod12(k); else if (k) mode = modeOf(letter(k) ?? '');
  const h = new Float64Array(12), ns = riff.notes || []; let low = 999;
  ns.forEach((n, i) => { const p = riff.pitches?.[i]; if (!p?.length) return; const w = Math.min(1, Math.max(n.dur || 0, (ns[i + 1]?.t ?? n.t + .5) - n.t)) + .15; for (const m of p) { h[mod12(m)] += w; low = Math.min(low, m); } });
  if (root === null) { let best = -1; for (let r = 0; r < 12; r++) for (const m of ['minor', 'major']) { let s = h[r] * .8 + h[mod12(r + 7)] * .25; for (const d of MODES[m]) s += h[mod12(r + d)]; if (low < 999 && mod12(low) === r) s += .8; const f = riff.pitches?.[0]?.[0], l = riff.pitches?.at?.(-1)?.[0]; if (f && mod12(f) === r) s += .6; if (l && mod12(l) === r) s += .4; if (mode ? m === mode && s > best : s > best) { best = s; root = r; mode ??= null; k = m; } } if (!mode) mode = k; }
  if (!mode) { const third = h[mod12(root + 4)] - h[mod12(root + 3)]; mode = third > .1 ? h[mod12(root + 1)] > h[mod12(root + 2)] ? 'phrygianDominant' : h[mod12(root + 10)] > h[mod12(root + 11)] ? 'mixolydian' : 'major' : h[mod12(root + 1)] > h[mod12(root + 2)] + .05 ? 'phrygian' : 'minor'; }
  return { root, mode, scale: MODES[mode] || MODES.minor };
}

/**
 * How the riff subdivides the beat: {trip, swing8, swing16}. trip = triplet or shuffle grid; swing8/16 = where the second eighth (or sixteenth)
 * of a pair falls, .5 = straight. A riff that knows the beats of its notes (`at`, before the swing) is taken at its word: there swing leans the sixteenths. Otherwise measured from the notes; riff.swing decides only when they do not say. swing may be a share (0..1) or a ratio (.5 to .75).
 */
export function feelOf(riff) {
  if (riff.at?.length && riff.at.length === riff.notes.length) { let t = 0, e = 0; for (const b of riff.at) { const f = b - Math.floor(b + .01), n = (x) => Math.abs(f - x) < .012; if (n(1 / 3) || n(2 / 3)) t++; else if (n(.5) || n(.25) || n(.75)) e++; } return t > e ? { trip: true, swing8: 2 / 3, swing16: 2 / 3 } : { trip: false, swing8: .5, swing16: .5 + Math.min(1, Math.max(0, +riff.swing || 0)) / 6 }; }
  const q = 60 / riff.bpm; let third = 0, sixth = 0, half = 0, quarter = 0, late = 0; for (const n of riff.notes) { const b = n.t / q, f = b - Math.floor(b + .02), near = (x) => Math.abs(f - x) < EPS; if (near(1 / 3) || near(2 / 3)) third++; else if (near(1 / 6) || near(5 / 6)) sixth++; else if (near(.5)) half++; else if (near(.25) || near(.75)) quarter++; else if (f > .52 && f < .64) late++; }
  const s = +riff.swing || 0, ratio = s <= 0 ? .5 : s > .5 && s <= .75 ? s : .5 + Math.min(1, s) / 6;
  if (half > 0 && third + sixth > 0 && quarter === 0 && sixth + third <= half * 2 && third * 2 <= half * 3 && sixth >= third * .4 && sixth > 0) return { trip: false, swing8: .5, swing16: 2 / 3 }; // straight eighths with swung sixteenths
  if (third > half + quarter) return { trip: true, swing8: 2 / 3, swing16: 2 / 3 };
  if (half || quarter) return { trip: false, swing8: .5, swing16: quarter ? .5 : Math.min(.62, ratio) };
  if (late) return { trip: false, swing8: Math.max(.52, ratio), swing16: .5 };
  return ratio > .63 ? { trip: true, swing8: 2 / 3, swing16: 2 / 3 } : { trip: false, swing8: ratio, swing16: .5 };
}

/** Beat position of slot j on a straight 16 grid or a 12 grid, moved by the feel. */
export function slotBeat(j, per, feel) { const b = Math.floor(j / per), k = j - b * per; if (per === 3) return b + k / 3; const s8 = feel.swing8, s16 = feel.swing16; return b + (k === 0 ? 0 : k === 1 ? s8 * s16 : k === 2 ? s8 : s8 + (1 - s8) * s16); }

/** One entry per note: when it starts and rings in beats, how hard the band should lean on it (0..1), its pitches. */
export function eventsOf(riff, key = keyOf(riff)) {
  const q = 60 / riff.bpm, end = riff.bars * riff.beatsPerBar, ns = riff.notes, out = [];
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i], beat = n.t / q; let j = i + 1; while (j < ns.length && ns[j].t - n.t < .002) j++; const gap = (j < ns.length ? ns[j].t / q : Math.max(end, beat + .25)) - beat, before = i ? beat - ns[i - 1].t / q : 4, p = pitchesOf(riff, i, key), on = Math.abs(beat - Math.round(beat)) < .03;
    let a = .3 + (p.length > 1 ? .28 : 0) + (n.dur > 0 ? .2 : 0) + Math.min(.2, gap * .1) + (on ? .12 : 0) + (before >= 1 ? .08 : 0); if (n.kind === 1 || n.kind === 2) a -= .3; if (n.kind === 3) a += .1; const last = out.at(-1); if (last && last.p[0] === p[0] && before <= .26 && p.length === 1) a -= .15; const art = riff.art?.[i] || ''; if (art.includes('!')) a += .22; if (art.includes('m') || art.includes('x')) a -= .1;
    out.push({ i, beat, gap, dur: (n.dur || 0) / q, p, kind: n.kind, art, accent: Math.max(0, Math.min(1, a)) });
  }
  return out;
}

/** 'riff' when the player carries the bottom end (chugs, power chords, low lines), 'lead' when the part sings above it. */
export function roleOf(ev) { if (!ev.length) return 'lead'; const low = ev.map(e => e.p[0]).sort((a, b) => a - b); return low[low.length >> 1] < 57 ? 'riff' : 'lead'; }

const FIT = { major: [[0, 'M', .35], [5, 'M', .22], [7, 'M', .2], [9, 'm', .15], [2, 'm', .05], [10, 'M', 0]], minor: [[0, 'm', .35], [8, 'M', .2], [10, 'M', .2], [5, 'm', .15], [3, 'M', .12], [7, 'm', .08]], phrygian: [[0, 'm', .4], [1, 'M', .22], [10, 'm', .1], [8, 'M', .1], [3, 'M', .05]], phrygianDominant: [[0, 'M', .4], [1, 'M', .25], [10, 'm', .12], [5, 'm', .1]] };
/**
 * One chord per bar: {root: pitch class, minor}. Low riffs name their own roots; over a melody the band picks the diatonic chord that fits
 * the notes, starting at home and preferring to move.
 */
export function chordsOf(riff, ev, key, role = roleOf(ev)) {
  const bpb = riff.beatsPerBar, out = [], fam = FIT[key.mode] || FIT[key.scale[2] === 4 ? 'major' : 'minor']; let prev = -1;
  for (let b = 0; b < riff.bars; b++) {
    const w = new Float64Array(12), bass = new Float64Array(12); for (const e of ev) { const a = Math.max(e.beat, b * bpb), z = Math.min(e.beat + Math.max(.2, Math.min(e.gap, 2)), (b + 1) * bpb); if (z <= a) continue; const v = (z - a) * (e.beat - b * bpb < .05 ? 1.6 : 1); for (const m of e.p) w[mod12(m)] += v; if (e.p[0] < 57) bass[mod12(e.p[0])] += v; }
    let root = key.root, minor = key.scale[2] === 3, best = -1e9;
    if (role === 'riff' && bass.some(x => x > 0)) { bass.forEach((x, pc) => { const s = x + (pc === key.root ? .5 : 0); if (x > 0 && s > best) { best = s; root = pc; } }); minor = w[mod12(root + 3)] > w[mod12(root + 4)] || (w[mod12(root + 4)] === 0 && key.scale.includes(mod12(root + 3 - key.root))); }
    else fam.forEach(([d, q, prior]) => { const r = mod12(key.root + d), tones = [0, q === 'm' ? 3 : 4, 7]; let s = prior * 1.6; for (let pc = 0; pc < 12; pc++) if (w[pc]) { const iv = mod12(pc - r); s += w[pc] * (iv === 0 ? 1.1 : tones.includes(iv) ? 1 : iv === 10 || iv === 2 ? .25 : iv === 1 || iv === 6 ? -.7 : -.15); } if (b === 0 && d === 0) s += 1.2; if (r === prev) s -= .35; if (s > best) { best = s; root = r; minor = q === 'm'; } });
    out.push({ root, minor }); prev = root;
  }
  return out;
}
/** Nearest octave of a pitch class at or above `lo`. */
export const at = (pc, lo) => lo + mod12(pc - lo);
